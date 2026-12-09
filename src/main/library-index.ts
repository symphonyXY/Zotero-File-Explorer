// 工作线程内存投影：聚合附件、Zotero 摘要/高亮线索与本机记忆卡，纳入全文检索并支持单篇增量刷新。
import fs from "node:fs/promises";
import type {
  Paper,
  Attachment,
  RecordItem,
  ZoteroClue,
  Identity,
} from "../shared/models";
import { identity } from "../shared/models";
import {
  classify,
  basename,
  extension,
  sortAttachments,
} from "../shared/classification";
import { normalize } from "../shared/search";
import {
  isCard,
  mayHaveMarker,
  extractCardMeta,
  PREVIEW_LIMIT,
  type CardMeta,
} from "../shared/cards";
import { fileStatus, readBounded } from "./paths";
import { Store } from "./store";

const cardDiskCache = new Map<
  string,
  { mtimeMs: number; size: number; meta: CardMeta; snippet: string }
>();

/** 失效单条或全部磁盘速览卡缓存（保存或删除 Zotero MD 附件后立即刷新）。 */
export function invalidateCardDiskCache(filePath?: string) {
  if (filePath) cardDiskCache.delete(filePath);
  else cardDiskCache.clear();
}

async function readCachedZoteroCard(filePath: string) {
  if (!filePath) return null;
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return null;
    const cached = cardDiskCache.get(filePath);
    if (
      cached &&
      cached.mtimeMs === stat.mtimeMs &&
      cached.size === stat.size
    )
      return cached;
    const bytes = await readBounded(filePath, PREVIEW_LIMIT);
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    const entry = {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      meta: extractCardMeta(text),
      snippet: text.slice(0, 6000),
    };
    cardDiskCache.set(filePath, entry);
    return entry;
  } catch {
    return null;
  }
}

/** 构造单篇论文的内存检索索引文本（涵盖标题、作者、期刊、摘要、标签、记忆卡正文与原件名）。 */
export function buildPaperSearch(
  p: Pick<
    Paper,
    | "title"
    | "authors"
    | "year"
    | "doi"
    | "venue"
    | "abstract"
    | "tags"
    | "tldr"
    | "cardKeywords"
    | "attachments"
  >,
  cardBodySnippet = "",
) {
  return normalize(
    [
      p.title,
      p.authors,
      p.year,
      p.doi,
      p.venue ?? "",
      (p.abstract ?? "").slice(0, 2000),
      ...p.tags,
      p.tldr ?? "",
      ...(p.cardKeywords ?? []),
      cardBodySnippet.slice(0, 6000),
      ...p.attachments
        .filter((a) => a.state === "original")
        .map((a) => a.filename),
    ].join(" "),
  );
}

/** 原地刷新单篇论文的本机卡片/草稿状态与全文索引，避免全库重投影。 */
export function applyLocalCardToPaper(
  paper: Paper,
  store: Store,
  zoteroSnippet = "",
): Paper {
  const id = identity(paper);
  const localCard = store.cards[id];
  const localDraft = store.drafts[id];
  const sourceText = localDraft?.text ?? localCard?.text ?? zoteroSnippet;
  const meta = localCard
    ? {
        tldr: localCard.tldr,
        readingStatus: localCard.readingStatus,
        importance: localCard.importance,
        keywords: localCard.keywords,
      }
    : sourceText
      ? extractCardMeta(sourceText)
      : null;

  let cardState = paper.cardState;
  if (paper.cards.length > 1) cardState = "card_multiple";
  else if (paper.cards.length === 1 && cardState !== "card_unavailable")
    cardState = "card_exists";
  else if (localCard && (cardState === "card_none" || cardState === "card_na"))
    cardState = "card_local";

  const next: Paper = {
    ...paper,
    cardState,
    tldr: meta?.tldr ?? "",
    readingStatus: meta?.readingStatus ?? "unread",
    importance: meta?.importance ?? 0,
    cardKeywords: meta?.keywords ?? [],
    cardUpdatedAt: localCard?.updatedAt ?? paper.cardUpdatedAt ?? "",
    cardSynced: paper.cards.length > 0,
    hasLocalCard: Boolean(localCard),
    hasLocalDraft: Boolean(localDraft),
  };
  next.search = buildPaperSearch(next, sourceText);
  return next;
}

/** 投影整库快照为内存 Paper 列表；跳过已排除附件的磁盘 stat 以显著提速大库启动。 */
export async function project(
  store: Store,
  options: { skipDiskCheck?: boolean } = {},
): Promise<Paper[]> {
  const { snapshot } = store,
    papers: Paper[] = [],
    statuses = new Map<string, ReturnType<typeof fileStatus>>();
  const status = (raw: string) => {
    if (options.skipDiskCheck) {
      return Promise.resolve({
        status: raw ? "available" : "not_downloaded",
        size: 0,
      });
    }
    if (!statuses.has(raw)) statuses.set(raw, fileStatus(raw));
    return statuses.get(raw)!;
  };
  for (const library of snapshot.libraries) {
    const records = snapshot.records[library.id] ?? [],
      byKey = new Map(records.map((r) => [r.key, r])),
      children = new Map<string, RecordItem[]>(),
      cluesByParent = new Map<string, ZoteroClue[]>(),
      parents = new Map<string, RecordItem>();

    // 第一遍归类父文献、附件，以及直接挂在论文或 PDF 附件下的笔记与高亮批注。
    for (const r of records) {
      if (r.kind === "attachment") {
        const parent = byKey.has(r.parent) ? r.parent : r.key;
        const list = children.get(parent) ?? [];
        list.push(r);
        children.set(parent, list);
        if (parent === r.key) parents.set(parent, r);
      } else if (r.kind === "note" || r.kind === "annotation") {
        let ownerKey = r.parent;
        const direct = byKey.get(ownerKey);
        if (direct?.kind === "attachment" && direct.parent && byKey.has(direct.parent))
          ownerKey = direct.parent;
        if (ownerKey && byKey.has(ownerKey)) {
          const text = r.kind === "note" ? r.noteText ?? "" : r.annotationText ?? "";
          const comment = r.annotationComment ?? "";
          if (text || comment) {
            const list = cluesByParent.get(ownerKey) ?? [];
            list.push({
              kind: r.kind,
              key: r.key,
              text,
              ...(comment ? { comment } : {}),
              ...(r.annotationColor ? { color: r.annotationColor } : {}),
              ...(r.annotationPage ? { page: r.annotationPage } : {}),
            });
            cluesByParent.set(ownerKey, list);
          }
        }
      } else {
        parents.set(r.key, r);
      }
    }

    const entries = [...parents.entries()];
    for (let offset = 0; offset < entries.length; offset += 32) {
      const batch = await Promise.all(
        entries.slice(offset, offset + 32).map(async ([key, r]) => {
          const ident: Identity = {
              instance: snapshot.instance,
              library: library.id,
              key,
            },
            attachments: Attachment[] = [],
            cards: RecordItem[] = [];
          let unchecked = false;
          const siblings = children.get(key) ?? [];
          for (const c of siblings) {
            if (isCard(c)) {
              cards.push(c);
              continue;
            }
            if (mayHaveMarker(c) && c.pathError === "card_download")
              unchecked = true;
            const aid = { ...ident, key: c.key },
              override = store.override(aid),
              actual = override.path || c.path,
              filename = actual ? basename(actual) : c.filename;
            const [state, reason] = classify(
              { ...c, path: actual, filename },
              siblings,
              store.settings.rules,
              override.state,
            );
            // 已排除的非支持附件不再触碰磁盘 stat/open，减少大库冷启 I/O。
            const checked =
              state === "excluded"
                ? { status: "not_downloaded", size: 0 }
                : await status(actual);
            attachments.push({
              ...aid,
              parent: key,
              filename,
              title: c.title,
              path: actual,
              state,
              reason,
              ...checked,
            });
          }
          const preferred = store.override(ident).primary;
          const primary = attachments
            .filter((a) => a.state === "original")
            .sort(
              (a, b) =>
                Number(b.key === preferred) - Number(a.key === preferred) ||
                Number(extension(a.filename) !== ".pdf") -
                  Number(extension(b.filename) !== ".pdf") ||
                normalize(a.filename).localeCompare(normalize(b.filename)) ||
                a.key.localeCompare(b.key),
            )[0];
          const orderedAttachments = sortAttachments(
            attachments,
            primary?.key ?? "",
          );

          const id = identity(ident);
          const localCard = store.cards[id];
          const localDraft = store.drafts[id];
          let cardState = "card_none";
          let zoteroSnippet = "";
          let zoteroMeta: CardMeta | null = null;

          if (cards.length > 1) cardState = "card_multiple";
          else if (cards.length === 1) {
            const avail = (await status(cards[0].path)).status === "available";
            cardState = avail ? "card_exists" : "card_unavailable";
            if (avail && !options.skipDiskCheck && !localCard) {
              const disk = await readCachedZoteroCard(cards[0].path);
              if (disk) {
                zoteroSnippet = disk.snippet;
                zoteroMeta = disk.meta;
              }
            }
          } else if (unchecked) cardState = "card_unknown";
          else if (r.kind === "attachment") cardState = "card_na";

          if (localCard) {
            if (cardState === "card_none" || cardState === "card_na")
              cardState = "card_local";
          }

          const draftMeta =
            !localCard && localDraft ? extractCardMeta(localDraft.text) : null;
          const meta = localCard
            ? {
                tldr: localCard.tldr,
                readingStatus: localCard.readingStatus,
                importance: localCard.importance,
                keywords: localCard.keywords,
              }
            : (draftMeta ?? zoteroMeta);

          const paper: Paper = {
            ...ident,
            title: r.title,
            authors: r.authors,
            year: r.year,
            doi: r.doi,
            tags: r.tags,
            collections: r.collections,
            attachments: orderedAttachments,
            cards,
            primary: primary?.key ?? "",
            status: primary?.status ?? "no_original",
            filename: primary?.filename ?? "",
            size: primary?.size ?? 0,
            type: extension(primary?.filename ?? ""),
            cardState,
            starred: store.stars.has(id),
            itemType: r.kind,
            ...(r.abstract ? { abstract: r.abstract } : {}),
            ...(r.venue ? { venue: r.venue } : {}),
            ...(r.dateAdded ? { dateAdded: r.dateAdded } : {}),
            ...(r.dateModified ? { dateModified: r.dateModified } : {}),
            clues: (cluesByParent.get(key) ?? []).slice(0, 40),
            tldr: meta?.tldr ?? "",
            readingStatus: meta?.readingStatus ?? "unread",
            importance: meta?.importance ?? 0,
            cardKeywords: meta?.keywords ?? [],
            cardUpdatedAt: localCard?.updatedAt ?? "",
            cardSynced: localCard
              ? Boolean(localCard.syncedAt)
              : cards.length > 0 && cardState === "card_exists",
            hasLocalCard: Boolean(localCard),
            hasLocalDraft: Boolean(localDraft),
            search: "",
          };
          paper.search = buildPaperSearch(
            paper,
            localDraft?.text ?? localCard?.text ?? zoteroSnippet,
          );
          return paper;
        }),
      );
      papers.push(...batch);
    }
  }
  return papers;
}

/** 仅重投影单篇文献（用于单条手动覆盖，避免重扫 2 万篇全盘文件）。 */
export async function reprojectSinglePaper(
  store: Store,
  target: Identity,
): Promise<Paper | null> {
  const { snapshot } = store;
  if (snapshot.instance !== target.instance) return null;
  const lib = snapshot.libraries.find((l) => l.id === target.library);
  if (!lib) return null;
  const records = snapshot.records[lib.id] ?? [];
  const owner = records.find((r) => r.key === target.key);
  if (!owner) return null;
  const related = records.filter(
    (r) =>
      r.key === target.key ||
      r.parent === target.key ||
      (r.kind === "annotation" &&
        records.some((a) => a.key === r.parent && a.parent === target.key)),
  );
  const miniStore = Object.create(store) as Store;
  miniStore.snapshot = {
    ...snapshot,
    libraries: [lib],
    records: { [lib.id]: related },
  };
  const projected = await project(miniStore);
  return projected.find((p) => p.key === target.key) ?? null;
}
