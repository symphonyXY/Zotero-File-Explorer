// 全库增量同步引擎：轻量版本预检避免无变更空转，有界并发解析路径并在版本围栏后原子提交。
import { createHash } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { ApiError, LocalApi } from "./local-api";
import {
  parseRecord,
  type Library,
  type Snapshot,
  type Settings,
  type RecordItem,
} from "../shared/models";
import { supported } from "../shared/classification";
import { isCard, mayHaveMarker, hasMarker } from "../shared/cards";
import {
  detectDirectories,
  fallbackPath,
  localFilePath,
  fileStatus,
} from "./paths";

const ATTACHMENT_CONCURRENCY = 8;

async function mapConcurrent<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
) {
  let cursor = 0;
  let failure: unknown;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length && !failure) {
        const item = items[cursor++];
        try {
          await worker(item);
        } catch (err) {
          failure = err;
          return;
        }
      }
    },
  );
  await Promise.all(runners);
  if (failure) throw failure;
}

/** 轻量级轮询预检：若实例、库列表与各库版本号均未变化则 0 磁盘开销直接跳过同步。 */
export async function hasLibraryChanges(
  settings: Settings,
  old: Snapshot,
): Promise<boolean> {
  if (!old.instance || !old.libraries.length) return true;
  const api = new LocalApi(settings.apiUrl);
  try {
    await api.probe();
    const instance =
      api.serverId ||
      "legacy:" +
        createHash("sha256")
          .update(settings.dataDirectory || api.base)
          .digest("hex")
          .slice(0, 24);
    if (instance !== old.instance) return true;
    // 旧版无 serverId 时不做轻量跳过，走完整同步保证一致性。
    if (!api.serverId) return true;
    const groups = await api.listAll("users/0/groups");
    const expectedIds = ["user:0"];
    for (const raw of groups.items) {
      const d = raw.data ?? raw,
        id = String(raw.id ?? d.id ?? "");
      if (!/^\d+$/.test(id)) return true;
      expectedIds.push("group:" + id);
    }
    if (
      expectedIds.length !== old.libraries.length ||
      expectedIds.some((id, i) => old.libraries[i].id !== id)
    )
      return true;
    for (const lib of old.libraries) {
      const inv = await api.get(lib.prefix + "/items", { format: "versions" });
      if (inv.version !== lib.version) return true;
      const versions = JSON.parse(inv.body.toString("utf8"));
      if (
        !versions ||
        typeof versions !== "object" ||
        Array.isArray(versions) ||
        Object.keys(versions).length !== (old.records[lib.id]?.length ?? 0)
      )
        return true;
    }
    return false;
  } finally {
    api.close();
  }
}

/** 从本机 Zotero HTTP API 拉取全库或增量快照，解析附件路径并在版本围栏通过后返回。 */
export async function synchronize(
  settings: Settings,
  old: Snapshot,
  progress: (message: string) => void,
  force = false,
) {
  const api = new LocalApi(settings.apiUrl);
  try {
    await api.probe();
    const instance =
      api.serverId ||
      "legacy:" +
        createHash("sha256")
          .update(settings.dataDirectory || api.base)
          .digest("hex")
          .slice(0, 24);
    const groups = await api.listAll("users/0/groups");
    const libraries: Library[] = [
      { id: "user:0", name: "personal", prefix: "users/0", version: 0 },
    ];
    for (const raw of groups.items) {
      const d = raw.data ?? raw,
        id = String(raw.id ?? d.id ?? "");
      if (!/^\d+$/.test(id)) throw Error("invalid_group");
      libraries.push({
        id: "group:" + id,
        name: d.name ?? id,
        prefix: "groups/" + id,
        version: 0,
      });
    }
    const detected =
      !settings.dataDirectory || !settings.attachmentBase
        ? await detectDirectories()
        : { directories: [], base: "" };
    const data = settings.dataDirectory || detected.directories[0] || "",
      base = settings.attachmentBase || detected.base;
    const snapshot: Snapshot = {
      instance,
      libraries,
      collections: [],
      records: {},
      lastSync: new Date().toISOString(),
    };
    for (const library of libraries) {
      progress(library.name);
      const inventory = await api.get(library.prefix + "/items", {
          format: "versions",
        }),
        versions = JSON.parse(inventory.body.toString("utf8"));
      if (!versions || typeof versions !== "object" || Array.isArray(versions))
        throw Error("invalid_inventory");
      const previous =
          old.instance === instance ? (old.records[library.id] ?? []) : [],
        last = old.libraries.find((l) => l.id === library.id)?.version ?? 0;
      const incremental =
        !force &&
        !!api.serverId &&
        previous.length > 0 &&
        last > 0 &&
        last <= inventory.version;
      const { items, version } = await api.listAll(
          library.prefix + "/items",
          incremental ? { since: last } : {},
        ),
        collections = await api.listAll(library.prefix + "/collections");
      if (inventory.version !== version || version !== collections.version)
        throw Error("library_changed_during_sync");
      const records = new Map<string, RecordItem>(
          incremental
            ? structuredClone(previous)
                .filter((r) => Object.hasOwn(versions, r.key))
                .map((r) => [r.key, r] as const)
            : [],
        ),
        changed = new Set<string>();
      for (const raw of items) {
        const r = parseRecord(raw);
        if (Object.hasOwn(versions, r.key) && !raw.data?.deleted) {
          records.set(r.key, r);
          changed.add(r.key);
        }
      }
      if (
        records.size !== Object.keys(versions).length ||
        Object.keys(versions).some((k) => !records.has(k))
      )
        throw Error("incomplete_inventory");
      const previousByKey = new Map(previous.map((r) => [r.key, r]));
      const attachmentsToResolve: RecordItem[] = [];
      for (const r of records.values()) {
        if (r.kind !== "attachment" || r.linkMode === "linked_url") continue;
        const cardFile = isCard(r) || mayHaveMarker(r);
        if (!supported(r.filename || r.path) && !cardFile) continue;
        attachmentsToResolve.push(r);
      }
      let resolved = 0;
      await mapConcurrent(
        attachmentsToResolve,
        ATTACHMENT_CONCURRENCY,
        async (r) => {
          const cardFile = isCard(r) || mayHaveMarker(r);
          if (
            force ||
            changed.has(r.key) ||
            (await fileStatus(r.path)).status !== "available"
          ) {
            const oldPath = previousByKey.get(r.key)?.path;
            try {
              r.path = localFilePath(await api.fileUrl(library.prefix, r.key));
              r.pathError = "";
            } catch (e: any) {
              // 离线/网络中断（code === 0）与权限错误必须立即中止，绝不吞掉空打全库。
              if (e instanceof ApiError && ![400, 404, 501].includes(e.code))
                throw e;
              r.path =
                (await fallbackPath(r, data, base)) ||
                (!changed.has(r.key) ? (oldPath ?? "") : "");
              r.pathError = e?.message || "api_error";
            }
            if (r.path && !cardFile) r.filename = path.basename(r.path);
          }
          if (mayHaveMarker(r) && !isCard(r) && r.path) {
            try {
              const f = await fs.open(r.path, "r");
              try {
                const b = Buffer.alloc(8192),
                  n = await f.read(b, 0, b.length, 0);
                r.cardMarker = hasMarker(
                  b.subarray(0, n.bytesRead).toString("utf8"),
                );
                r.pathError = "";
              } finally {
                await f.close();
              }
            } catch {
              r.pathError = "card_download";
            }
          }
          if (++resolved % 100 === 0)
            progress(
              `${library.name} · ${resolved}/${attachmentsToResolve.length}`,
            );
        },
      );
      const fence = await api.get(library.prefix + "/items", {
        format: "versions",
      });
      if (
        fence.version !== version ||
        JSON.stringify(JSON.parse(fence.body.toString("utf8"))) !==
          JSON.stringify(versions)
      )
        throw Error("library_changed_during_sync");
      library.version = version;
      snapshot.records[library.id] = [...records.values()];
      snapshot.collections.push(
        ...collections.items.map((raw) => {
          const d = raw.data ?? raw;
          return {
            key: d.key,
            name: d.name ?? "",
            parent: d.parentCollection || "",
            library: library.id,
          };
        }),
      );
    }
    return snapshot;
  } finally {
    api.close();
  }
}
