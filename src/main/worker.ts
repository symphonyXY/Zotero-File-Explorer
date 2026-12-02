// 所有索引、网络和磁盘工作串行写入；搜索不等待正在联网的同步。
import { parentPort, workerData } from "node:worker_threads";
import { Store, validateSettings } from "./store";
import { validateDraft } from "./storage-schema";
import { project } from "./library-index";
import { verifyFileBatch } from "./file-batch";
import { SearchPages } from "./search-pages";
import {
  identity,
  type Paper,
  type Identity,
  type Draft,
  type Settings,
} from "../shared/models";
import { LocalApi } from "./local-api";
import { synchronize } from "./sync";
import { detectDirectories, validPaths, readBounded } from "./paths";
import { PaperCards, newDraft } from "./paper-cards";
import { resolveCardTemplate, PREVIEW_LIMIT } from "../shared/cards";
const port = parentPort!,
  store = new Store(workerData.directory);
let papers: Paper[] = [],
  chain = Promise.resolve(),
  cards: PaperCards | undefined;
let paperLookup = new Map<string, Paper>();
const pages = new SearchPages();
const openDrafts = new Set<string>();
const event = (type: string, data: any) =>
  port.postMessage({ event: type, data });
function paper(target: Identity) {
  const p = paperLookup.get(identity(target));
  if (!p) throw Error("selection_changed");
  return p;
}
function service(target: Identity) {
  if (target.instance !== store.snapshot.instance)
    throw Error("instance_changed");
  if (
    !cards ||
    cards.api.base !== store.settings.apiUrl ||
    cards.api.serverId !== target.instance
  ) {
    const api = new LocalApi(store.settings.apiUrl);
    api.serverId = target.instance;
    cards = new PaperCards(api, () =>
      event("feedback", { kind: "busy", message: "card_authorization_notice" }),
    );
  }
  return cards;
}
async function refresh() {
  papers = await project(store);
  paperLookup = new Map(papers.map((p) => [identity(p), p]));
  pages.invalidate();
  event("changed", meta());
}
function meta() {
  return {
    instance: store.snapshot.instance,
    libraries: store.snapshot.libraries,
    collections: store.snapshot.collections,
    count: papers.length,
    lastSync: store.snapshot.lastSync,
    warning: store.warning,
  };
}
async function run(command: string, p: any) {
  switch (command) {
    case "validate-settings":
      validateSettings(p);
      return true;
    case "flush":
      await store.flushDrafts();
      return true;
    case "boot":
      return { settings: store.settings, meta: meta() };
    case "search":
      return pages.page(p.scope, papers, p.request);
    case "search-selection":
      return pages.selection(p.scope, p.request);
    case "settings": {
      const reclassify =
        JSON.stringify(store.settings.rules) !== JSON.stringify(p.rules);
      await store.setSettings(p as Settings);
      cards = undefined;
      if (reclassify) await refresh();
      return store.settings;
    }
    case "detect":
      return detectDirectories();
    case "probe": {
      const api = new LocalApi(p?.apiUrl ?? store.settings.apiUrl);
      await api.probe();
      return { instance: api.serverId };
    }
    case "sync":
    case "rebuild": {
      event("feedback", { kind: "busy", message: "syncing" });
      let snapshot;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          snapshot = await synchronize(
            store.settings,
            command === "rebuild"
              ? { ...store.snapshot, records: {} }
              : store.snapshot,
            (message) =>
              event("feedback", {
                kind: "busy",
                message: "syncing",
                detail: message,
              }),
            command === "rebuild",
          );
          break;
        } catch (e: any) {
          if (
            attempt ||
            !["instance_changed", "library_changed_during_sync"].includes(
              e.message,
            )
          )
            throw e;
        }
      }
      await store.save("index", snapshot);
      store.snapshot = snapshot!;
      cards = undefined;
      await refresh();
      event("feedback", {
        kind: "success",
        message: "online",
        detail: String(papers.length),
      });
      return meta();
    }
    case "star": {
      const item = paper(p.target),
        id = identity(item);
      const next = new Set(store.stars);
      p.starred ? next.add(id) : next.delete(id);
      await store.save("local-stars", [...next]);
      store.stars = next;
      item.starred = !!p.starred;
      pages.invalidate();
      event("changed", meta());
      return item.starred;
    }
    case "override": {
      const owner = paper(p.paper),
        a = owner.attachments.find((a) => a.key === p.target.key);
      if (
        p.target.instance !== owner.instance ||
        p.target.library !== owner.library ||
        (!a && p.target.key !== owner.key)
      )
        throw Error("selection_changed");
      const values = p.values;
      if (
        !values ||
        Object.keys(values).some(
          (k) => !["state", "path", "primary"].includes(k),
        )
      )
        throw Error("invalid_override");
      if (
        values.state &&
        !["original", "translated", "review"].includes(values.state)
      )
        throw Error("invalid_override");
      if (values.path && (!a || !(await validPaths([values.path])).length))
        throw Error("no_available_files");
      if (
        values.primary &&
        !owner.attachments.some(
          (a) => a.key === values.primary && a.state === "original",
        )
      )
        throw Error("primary_original_only");
      const id = identity(p.target),
        next = {
          ...store.overrides,
          [id]: { ...store.override(p.target), ...values },
        };
      await store.save("overrides", next);
      store.overrides = next;
      await refresh();
      return true;
    }
    case "files": {
      const lookup = paperLookup,
        snapshot = store.snapshot;
      return verifyFileBatch(
        p,
        lookup,
        () => lookup === paperLookup && snapshot === store.snapshot,
      );
    }
    case "preview": {
      const owner = paper(p);
      if (owner.cards.length > 1) throw Error("card_multiple");
      if (!owner.cards.length) throw Error("card_none");
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(
          await readBounded(owner.cards[0].path, PREVIEW_LIMIT),
        );
      } catch (e: any) {
        if (e.message === "preview_too_large") throw e;
        throw Error(e.code ? "card_download" : "card_encoding");
      }
    }
    case "card-open": {
      paper(p.target);
      const id = identity(p.target),
        saved = store.drafts[id],
        svc = service(p.target);
      if (saved && !p.reload) {
        openDrafts.add(id);
        return {
          target: p.target,
          draft: saved,
          candidates: [],
          restored: true,
        };
      }
      const candidates = await svc.candidates(p.target);
      const draft =
        candidates.length === 1
          ? await svc.read(p.target, candidates[0].key)
          : candidates.length > 1
            ? null
            : newDraft(
                resolveCardTemplate(
                  store.settings.defaultCardTemplate,
                  store.settings.customCardTemplates,
                  store.settings.language === "en",
                ),
              );
      if (p.reload) await store.setDraft(id, null);
      openDrafts.add(id);
      return { target: p.target, draft, candidates, restored: false };
    }
    case "card-close":
      openDrafts.delete(identity(p.target));
      return true;
    case "card-read": {
      paper(p.target);
      const svc = service(p.target),
        draft = await svc.read(p.target, p.key),
        all = await svc.candidates(p.target);
      draft.confirmedKeys = all.map((c) => c.key);
      return draft;
    }
    case "draft": {
      // A sync may remove the paper while its tab still has edits to flush.
      const id = identity(p.target);
      if (!openDrafts.has(id)) paper(p.target);
      const draft = p.draft as Draft;
      validateDraft(draft);
      await store.setDraft(id, draft);
      return true;
    }
    case "card-save": {
      paper(p.target);
      const draft = p.draft as Draft;
      await run("draft", p);
      const saved = await service(p.target).save(p.target, draft);
      await store.setDraft(identity(p.target), null, draft.text);
      event("feedback", { kind: "success", message: "card_saved" });
      return saved;
    }
    default:
      throw Error("invalid_command");
  }
}
const readOnly = new Set([
  "boot",
  "search",
  "search-selection",
  "detect",
  "probe",
  "files",
  "preview",
  "draft",
]);
const ready = store.load().then(async () => {
  papers = await project(store);
  paperLookup = new Map(papers.map((p) => [identity(p), p]));
});
port.on("message", async ({ id, command, payload }) => {
  const work = async () => {
    try {
      await ready;
      const value = await run(command, payload);
      port.postMessage({ id, ok: true, value });
    } catch (e: any) {
      if (["sync", "rebuild"].includes(command))
        event("feedback", {
          kind: "error",
          message: e.message,
          retry: "sync",
        });
      port.postMessage({ id, ok: false, error: e.message || "api_error" });
    }
  };
  if (readOnly.has(command)) await work();
  else chain = chain.then(work, work);
});
