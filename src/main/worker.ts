// 后台工作线程：双队列分离慢同步与快操作，实现 Zotero 直连速览卡、单篇增量更新与无副作用静默轮询。
import { parentPort, workerData } from "node:worker_threads";
import { Store, validateSettings } from "./store";
import { validateDraft } from "./storage-schema";
import {
  project,
  applyLocalCardToPaper,
  invalidateCardDiskCache,
  reprojectSinglePaper,
} from "./library-index";
import { verifyFileBatch } from "./file-batch";
import { SearchPages } from "./search-pages";
import {
  identity,
  type Paper,
  type Identity,
  type Draft,
  type Settings,
  type RecordItem,
} from "../shared/models";
import { LocalApi, validateApiUrl } from "./local-api";
import { synchronize, hasLibraryChanges } from "./sync";
import { detectDirectories, validPaths, readBounded } from "./paths";
import { PaperCards, newDraft } from "./paper-cards";
import {
  resolveCardTemplate,
  applyCardMeta,
  normalizeCardTemplate,
  prepareNewCardText,
  CARD_FILENAME,
  CARD_TAG,
  PREVIEW_LIMIT,
} from "../shared/cards";
import { wirePaper } from "../shared/search";

interface SavedAuthRecord {
  apiUrl: string;
  instance: string;
  key: string;
}

const port = parentPort!,
  store = new Store(workerData.directory);
let papers: Paper[] = [],
  fastChain = Promise.resolve(),
  syncChain = Promise.resolve(),
  cards: PaperCards | undefined,
  savedAuth: SavedAuthRecord | null =
    workerData.initialAuth &&
    typeof workerData.initialAuth.apiUrl === "string" &&
    typeof workerData.initialAuth.instance === "string" &&
    typeof workerData.initialAuth.key === "string" &&
    workerData.initialAuth.key
      ? workerData.initialAuth
      : null;
let paperLookup = new Map<string, Paper>();
const pages = new SearchPages();
const openDrafts = new Set<string>();

const event = (type: string, data: any) =>
  port.postMessage({ event: type, data });

function paper(target: Identity) {
  if (
    !target ||
    typeof target !== "object" ||
    typeof target.instance !== "string" ||
    typeof target.library !== "string" ||
    typeof target.key !== "string"
  )
    throw Error("selection_changed");
  const p = paperLookup.get(identity(target));
  if (!p) throw Error("selection_changed");
  return p;
}

function persistAuth(record: SavedAuthRecord | null) {
  savedAuth = record;
  port.postMessage({ authPersist: record });
}

function resetCardsService(clearPersisted = false) {
  cards?.api.close();
  cards = undefined;
  if (clearPersisted && savedAuth) persistAuth(null);
}

function service(target: Identity) {
  if (target.instance !== store.snapshot.instance)
    throw Error("instance_changed");
  const normalizedBase = validateApiUrl(store.settings.apiUrl);
  if (
    !cards ||
    cards.api.base !== normalizedBase ||
    cards.api.serverId !== target.instance
  ) {
    resetCardsService();
    const api = new LocalApi(normalizedBase);
    api.serverId = target.instance;
    cards = new PaperCards(
      api,
      () =>
        event("feedback", {
          kind: "busy",
          message: "card_authorization_notice",
        }),
      (key) => {
        if (key) {
          persistAuth({
            apiUrl: normalizedBase,
            instance: target.instance,
            key,
          });
        } else {
          persistAuth(null);
        }
      },
    );
    if (
      savedAuth &&
      savedAuth.apiUrl === normalizedBase &&
      savedAuth.instance === target.instance &&
      savedAuth.key
    ) {
      cards.transfer.seedRememberedKey(savedAuth.key);
    }
  }
  return cards;
}

async function refresh() {
  papers = await project(store);
  paperLookup = new Map(papers.map((p) => [identity(p), p]));
  pages.invalidate();
  event("changed", meta());
}

function replacePaperInMemory(updated: Paper) {
  const id = identity(updated);
  const idx = papers.findIndex((p) => identity(p) === id);
  if (idx >= 0) papers[idx] = updated;
  paperLookup.set(id, updated);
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

function zoteroCardEligibility(target: Identity): {
  canSync: boolean;
  reason?: string;
} {
  if (target.library !== "user:0")
    return { canSync: false, reason: "card_personal" };
  if (
    !target.instance ||
    target.instance.startsWith("legacy:") ||
    target.instance !== store.snapshot.instance
  )
    return { canSync: false, reason: "card_version" };
  return { canSync: true };
}

async function readZoteroCardFromDisk(owner: Paper): Promise<string | null> {
  if (owner.cards.length !== 1 || !owner.cards[0].path) return null;
  try {
    const bytes = await readBounded(owner.cards[0].path, 4 * 1024 * 1024);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** 将写入成功的 Zotero 速览卡立即反映到内存索引与快照，并清理旧草稿/旧本地副本。 */
async function commitSavedZoteroCard(
  owner: Paper,
  svc: PaperCards,
  saved: Draft,
  expectedDraftText?: string,
) {
  const id = identity(owner);
  await store.setDraft(id, null, expectedDraftText);
  if (store.cards[id]) await store.setLocalCard(id, null);
  const savedPath = await svc.file(saved.attachment).catch(() => "");
  invalidateCardDiskCache(savedPath || undefined);
  const records = store.snapshot.records[owner.library] ?? [];
  const existing = records.find((r) => r.key === saved.attachment);
  if (existing) {
    if (savedPath) existing.path = savedPath;
  } else {
    const newRec: RecordItem = {
      key: saved.attachment,
      kind: "attachment",
      parent: owner.key,
      title: "Paper Card",
      authors: "",
      year: "",
      doi: "",
      tags: [CARD_TAG],
      collections: [],
      filename: CARD_FILENAME,
      path: savedPath,
      pathError: "",
      linkMode: "imported_file",
      contentType: "text/markdown",
      version: 0,
      cardMarker: true,
    };
    records.push(newRec);
    owner = { ...owner, cards: [...owner.cards, newRec] };
  }
  await store.save("index", store.snapshot).catch(() => {});
  const updated = applyLocalCardToPaper(
    {
      ...owner,
      cardState: owner.cards.length > 1 ? "card_multiple" : "card_exists",
      cardUpdatedAt: new Date().toISOString(),
    },
    store,
    saved.text,
  );
  replacePaperInMemory(updated);
  return updated;
}

async function run(command: string, p: any): Promise<any> {
  switch (command) {
    case "boot-settings":
      await settingsReady;
      return { settings: store.settings };
    case "validate-settings":
      return validateSettings(p);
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
      const prevApi = validateApiUrl(store.settings.apiUrl);
      const nextClean = validateSettings(p as Settings);
      const reclassify =
        JSON.stringify(store.settings.rules) !== JSON.stringify(nextClean.rules);
      await store.setSettings(nextClean);
      // 仅当 API 地址真正变更时才重置卡片授权与加密凭据，调列宽/侧栏/主题绝不清空已记住授权。
      if (nextClean.apiUrl !== prevApi) resetCardsService(true);
      if (reclassify) await refresh();
      return store.settings;
    }
    case "detect":
      return detectDirectories();
    case "probe": {
      const api = new LocalApi(p?.apiUrl ?? store.settings.apiUrl);
      try {
        await api.probe();
        return { instance: api.serverId };
      } finally {
        api.close();
      }
    }
    case "poll-sync": {
      const changed = await hasLibraryChanges(store.settings, store.snapshot);
      if (!changed) return { skipped: true, meta: meta() };
      return { skipped: false, meta: await run("sync", p) };
    }
    case "sync":
    case "rebuild": {
      event("feedback", { kind: "busy", message: "syncing" });
      let snapshot;
      let forceFull = command === "rebuild";
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          snapshot = await synchronize(
            store.settings,
            forceFull ? { ...store.snapshot, records: {} } : store.snapshot,
            (message) =>
              event("feedback", {
                kind: "busy",
                message: "syncing",
                detail: message,
              }),
            forceFull,
          );
          break;
        } catch (e: any) {
          if (attempt) throw e;
          if (e.message === "incomplete_inventory") {
            forceFull = true;
            continue;
          }
          if (
            !["instance_changed", "library_changed_during_sync"].includes(
              e.message,
            )
          )
            throw e;
        }
      }
      const instanceChanged = store.snapshot.instance !== snapshot!.instance;
      await store.save("index", snapshot);
      store.snapshot = snapshot!;
      // 实例未变化时保留 Zotero 10 写入授权，避免每 60 秒轮询反复弹窗。
      if (instanceChanged) resetCardsService(true);
      await refresh();
      event("feedback", {
        kind: "success",
        message: "online",
        detail: String(papers.length),
      });
      return meta();
    }
    case "star": {
      const item = paper(p?.target),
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
      const owner = paper(p?.paper);
      if (
        !p?.target ||
        typeof p.target !== "object" ||
        typeof p.target.instance !== "string" ||
        typeof p.target.library !== "string" ||
        typeof p.target.key !== "string"
      )
        throw Error("selection_changed");
      const a = owner.attachments.find((att) => att.key === p.target.key);
      if (
        p.target.instance !== owner.instance ||
        p.target.library !== owner.library ||
        (!a && p.target.key !== owner.key)
      )
        throw Error("selection_changed");
      const values = p.values;
      if (
        !values ||
        typeof values !== "object" ||
        Array.isArray(values) ||
        Object.keys(values).some(
          (k) => !["state", "path", "primary"].includes(k),
        )
      )
        throw Error("invalid_override");
      // 严格校验所有字段类型，封堵传入 null/false/0 绕过校验导致 overrides.json 损坏。
      const cleanValues: { state?: any; path?: string; primary?: string } = {};
      if (Object.hasOwn(values, "state")) {
        if (
          typeof values.state !== "string" ||
          (values.state !== "" &&
            !["original", "translated", "review"].includes(values.state))
        )
          throw Error("invalid_override");
        cleanValues.state = values.state || undefined;
      }
      if (Object.hasOwn(values, "path")) {
        if (typeof values.path !== "string" || !values.path)
          throw Error("invalid_override");
        // 重定位路径必须经 realpath 解析、非 UNC 且真实后缀属于白名单文档类型。
        const verified = await validPaths([values.path], {
          requireSupported: true,
        });
        if (!a || !verified.length) throw Error("no_available_files");
        cleanValues.path = verified[0];
      }
      if (Object.hasOwn(values, "primary")) {
        if (typeof values.primary !== "string") throw Error("invalid_override");
        if (
          values.primary &&
          !owner.attachments.some(
            (att) => att.key === values.primary && att.state === "original",
          )
        )
          throw Error("primary_original_only");
        cleanValues.primary = values.primary || undefined;
      }
      const id = identity(p.target);
      const merged = { ...store.override(p.target), ...cleanValues };
      for (const k of Object.keys(merged) as (keyof typeof merged)[]) {
        if (merged[k] === undefined) delete merged[k];
      }
      const next = { ...store.overrides };
      if (Object.keys(merged).length) next[id] = merged;
      else delete next[id];
      await store.save("overrides", next);
      store.overrides = next;
      // 单篇 O(1) 重投影，避免改一条分类重扫 2 万篇全盘文件。
      const updated = await reprojectSinglePaper(store, owner);
      if (updated) replacePaperInMemory(updated);
      else await refresh();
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
      const id = identity(owner);
      const localDraft = store.drafts[id];
      if (localDraft?.text) return localDraft.text;
      const localCard = store.cards[id];
      if (localCard?.text) return localCard.text;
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
    case "card-peek": {
      const owner = paper(p?.target);
      const id = identity(owner);
      const localDraft = store.drafts[id] ?? null;
      const legacyCard = store.cards[id] ?? null;
      const zoteroText = await readZoteroCardFromDisk(owner);
      const elig = zoteroCardEligibility(owner);
      return {
        draftText: localDraft?.text ?? null,
        zoteroText,
        localCardText: legacyCard?.text ?? null,
        hasLegacyLocal: Boolean(legacyCard),
        hasZoteroCard: owner.cards.length > 0,
        zoteroCardKey: owner.cards.length === 1 ? owner.cards[0].key : "",
        canSyncZotero: elig.canSync,
        zoteroReason: elig.reason ?? "",
        multipleCards: owner.cards.length > 1,
        paper: wirePaper(owner),
      };
    }
    case "card-quick-save": {
      const owner = paper(p?.target);
      const id = identity(owner);
      const svc = service(p.target);
      const candidates = await svc.candidates(p.target);
      if (candidates.length > 1) throw Error("card_multiple");
      const baseDraft =
        candidates.length === 1
          ? await svc.read(p.target, candidates[0].key)
          : newDraft(
              store.cards[id]?.text ||
                prepareNewCardText(
                  resolveCardTemplate(
                    store.settings.defaultCardTemplate,
                    store.settings.customCardTemplates,
                    store.settings.language === "en",
                  ),
                ),
            );
      let text = typeof p?.text === "string" ? p.text : baseDraft.text;
      if (Buffer.byteLength(text) > 4 * 1024 * 1024)
        throw Error("invalid_draft");
      text = normalizeCardTemplate(text);
      const patch = p?.meta && typeof p.meta === "object" ? p.meta : {};
      if (Object.keys(patch).length) text = applyCardMeta(text, patch);
      const saved = await svc.save(p.target, { ...baseDraft, text });
      const updated = await commitSavedZoteroCard(owner, svc, saved);
      event("feedback", { kind: "success", message: "card_saved" });
      return { text: saved.text, key: saved.attachment, paper: wirePaper(updated) };
    }
    case "card-delete": {
      const owner = paper(p?.target);
      const id = identity(owner);
      const key =
        typeof p?.key === "string" && p.key
          ? p.key
          : owner.cards.length === 1
            ? owner.cards[0].key
            : "";
      // 若仅存在早期测试版遗留的本机 cards.json 条目，可直接清理旧缓存。
      if (!key && owner.cards.length === 0 && store.cards[id]) {
        await store.setLocalCard(id, null);
        await store.setDraft(id, null);
        openDrafts.delete(id);
        const updated = applyLocalCardToPaper(
          { ...owner, cardState: "card_none", cardUpdatedAt: "" },
          store,
          "",
        );
        replacePaperInMemory(updated);
        event("feedback", { kind: "success", message: "card_deleted" });
        return { deleted: true, key: "", paper: wirePaper(updated) };
      }
      if (!key) throw Error("card_none");
      const svc = service(p.target);
      await svc.trash(p.target, key);
      const removedPath = owner.cards.find((c) => c.key === key)?.path;
      invalidateCardDiskCache(removedPath || undefined);
      const records = store.snapshot.records[owner.library] ?? [];
      store.snapshot.records[owner.library] = records.filter(
        (r) => r.key !== key,
      );
      await store.save("index", store.snapshot).catch(() => {});
      await store.setDraft(id, null);
      if (store.cards[id]) await store.setLocalCard(id, null);
      openDrafts.delete(id);
      const remainingCards = owner.cards.filter((c) => c.key !== key);
      const remainingOwner: Paper = {
        ...owner,
        cards: remainingCards,
        cardState:
          remainingCards.length > 1
            ? "card_multiple"
            : remainingCards.length === 1
              ? "card_exists"
              : "card_none",
        cardUpdatedAt: "",
      };
      const remainingText =
        remainingCards.length === 1
          ? (await readZoteroCardFromDisk(remainingOwner)) ?? ""
          : "";
      const updated = applyLocalCardToPaper(
        remainingOwner,
        store,
        remainingText,
      );
      replacePaperInMemory(updated);
      event("feedback", { kind: "success", message: "card_deleted" });
      return { deleted: true, key, paper: wirePaper(updated) };
    }
    case "card-export-data": {
      if (p?.all) {
        const items: { title: string; key: string; text: string }[] = [];
        for (const item of papers) {
          const id = identity(item);
          const local = store.cards[id]?.text ?? store.drafts[id]?.text;
          const disk = local ?? (await readZoteroCardFromDisk(item));
          if (disk) items.push({ title: item.title, key: item.key, text: disk });
        }
        return items;
      }
      const owner = paper(p?.target);
      const id = identity(owner);
      const text =
        store.drafts[id]?.text ??
        store.cards[id]?.text ??
        (await readZoteroCardFromDisk(owner));
      if (!text) throw Error("card_none");
      return [{ title: owner.title, key: owner.key, text }];
    }
    case "card-auth-status": {
      const normalizedBase = validateApiUrl(store.settings.apiUrl);
      const cachedMatch = Boolean(
        savedAuth &&
          savedAuth.apiUrl === normalizedBase &&
          savedAuth.instance === store.snapshot.instance &&
          savedAuth.key,
      );
      return {
        authorized: Boolean(cards?.transfer.hasKey() || cachedMatch),
        remembered: Boolean(cards?.transfer.remember || cachedMatch),
      };
    }
    case "card-auth-revoke":
      if (cards) cards.transfer.revoke();
      else if (savedAuth) persistAuth(null);
      return { authorized: false };
    case "card-open": {
      const owner = paper(p?.target);
      const id = identity(owner),
        savedDraft = store.drafts[id];
      const elig = zoteroCardEligibility(owner);
      if (savedDraft && !p.reload) {
        openDrafts.add(id);
        return {
          target: p.target,
          draft: savedDraft,
          candidates: [],
          restored: true,
          canSyncZotero: elig.canSync,
          zoteroReason: elig.reason ?? "",
        };
      }
      // 直接从 Zotero 10 个人库读取最新 PaperCard.md；离线或无卡时基于磁盘原文件或默认模板进入编辑。
      if (elig.canSync) {
        try {
          const svc = service(p.target);
          const candidates = await svc.candidates(p.target);
          const draft =
            candidates.length === 1
              ? await svc.read(p.target, candidates[0].key)
              : candidates.length > 1
                ? null
                : newDraft(
                    store.cards[id]?.text ||
                      prepareNewCardText(
                        resolveCardTemplate(
                          store.settings.defaultCardTemplate,
                          store.settings.customCardTemplates,
                          store.settings.language === "en",
                        ),
                      ),
                  );
          if (p.reload) await store.setDraft(id, null);
          openDrafts.add(id);
          return {
            target: p.target,
            draft,
            candidates,
            restored: false,
            canSyncZotero: true,
          };
        } catch (e: any) {
          if (p.reload && p.strictZotero) throw e;
        }
      }
      const diskText = await readZoteroCardFromDisk(owner);
      const fallbackText =
        diskText ||
        store.cards[id]?.text ||
        prepareNewCardText(
          resolveCardTemplate(
            store.settings.defaultCardTemplate,
            store.settings.customCardTemplates,
            store.settings.language === "en",
          ),
        );
      const draft = newDraft(fallbackText);
      if (owner.cards[0]?.key) {
        draft.attachment = owner.cards[0].key;
        draft.creating = false;
      }
      if (p.reload) await store.setDraft(id, null);
      openDrafts.add(id);
      return {
        target: p.target,
        draft,
        candidates: [],
        restored: false,
        canSyncZotero: elig.canSync,
        zoteroReason: elig.reason ?? "offline",
      };
    }
    case "card-close":
      if (p?.target) openDrafts.delete(identity(p.target));
      return true;
    case "card-read": {
      paper(p?.target);
      const svc = service(p.target),
        draft = await svc.read(p.target, p.key),
        all = await svc.candidates(p.target);
      draft.confirmedKeys = all.map((c) => c.key);
      return draft;
    }
    case "draft": {
      // 同步移除文献后，仍允许正在编辑的已打开标签完成落盘。
      const id = identity(p?.target);
      if (!openDrafts.has(id)) paper(p?.target);
      const draft = p.draft as Draft;
      validateDraft(draft);
      await store.setDraft(id, draft);
      const owner = paperLookup.get(id);
      if (owner) {
        const updated = applyLocalCardToPaper(owner, store);
        replacePaperInMemory(updated);
      }
      return true;
    }
    case "card-save": {
      const owner = paper(p?.target);
      const draft = p.draft as Draft;
      await run("draft", p);
      const svc = service(p.target);
      const saved = await svc.save(p.target, draft);
      await commitSavedZoteroCard(owner, svc, saved, draft.text);
      event("feedback", { kind: "success", message: "card_saved" });
      return saved;
    }
    default:
      throw Error("invalid_command");
  }
}

const readOnly = new Set([
  "boot-settings",
  "boot",
  "search",
  "search-selection",
  "detect",
  "probe",
  "files",
  "preview",
  "card-peek",
  "card-export-data",
  "card-auth-status",
  "draft",
]);
const syncCommands = new Set(["sync", "rebuild", "poll-sync"]);

// 启动分两级：先毫秒级读出 settings 供主进程立即建窗，再后台完成完整快照投影。
const settingsReady = store.loadSettingsOnly().catch(() => {});
const ready = settingsReady
  .then(() => store.load())
  .then(async () => {
    papers = await project(store);
    paperLookup = new Map(papers.map((p) => [identity(p), p]));
  })
  .catch(() => {
    /* 防止启动阶段异常成为未捕获拒绝导致工作线程静默崩溃。 */
  });

port.on("message", async ({ id, command, payload }) => {
  const work = async () => {
    try {
      if (command !== "boot-settings") await ready;
      const value = await run(command, payload);
      port.postMessage({ id, ok: true, value });
    } catch (e: any) {
      if (["sync", "rebuild"].includes(command))
        event("feedback", {
          kind: "error",
          message: e.message || "api_error",
          retry: "sync",
        });
      port.postMessage({ id, ok: false, error: e.message || "api_error" });
    }
  };
  if (readOnly.has(command)) await work();
  else if (syncCommands.has(command)) syncChain = syncChain.then(work, work);
  else fastChain = fastChain.then(work, work);
});
