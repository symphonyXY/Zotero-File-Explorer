// 工作线程投影：查询仅内存运算，文件检查在投影/实际操作时执行。
import type { Paper, Attachment, RecordItem } from "../shared/models";
import { identity } from "../shared/models";
import { classify, basename, extension } from "../shared/classification";
import { normalize } from "../shared/search";
import { isCard, mayHaveMarker } from "../shared/cards";
import { fileStatus } from "./paths";
import { Store } from "./store";
export async function project(store: Store): Promise<Paper[]> {
  const { snapshot } = store,
    papers: Paper[] = [],
    statuses = new Map<string, ReturnType<typeof fileStatus>>();
  const status = (raw: string) => {
    if (!statuses.has(raw)) statuses.set(raw, fileStatus(raw));
    return statuses.get(raw)!;
  };
  for (const library of snapshot.libraries) {
    const records = snapshot.records[library.id] ?? [],
      byKey = new Map(records.map((r) => [r.key, r])),
      children = new Map<string, RecordItem[]>(),
      parents = new Map<string, RecordItem>();
    for (const r of records) {
      if (r.kind === "attachment") {
        const parent = byKey.has(r.parent) ? r.parent : r.key;
        children.set(parent, [...(children.get(parent) ?? []), r]);
        if (parent === r.key) parents.set(parent, r);
      } else if (!["note", "annotation"].includes(r.kind))
        parents.set(r.key, r);
    }
    const entries = [...parents.entries()];
    for (let offset = 0; offset < entries.length; offset += 32) {
      const batch = await Promise.all(
        entries.slice(offset, offset + 32).map(async ([key, r]) => {
          const ident = {
              instance: snapshot.instance,
              library: library.id,
              key,
            },
            attachments: Attachment[] = [],
            cards: RecordItem[] = [];
          let unchecked = false;
          for (const c of children.get(key) ?? []) {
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
                children.get(key),
                store.settings.rules,
                override.state,
              ),
              checked = await status(actual);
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
          let cardState = "card_none";
          if (r.kind === "attachment" || library.id !== "user:0")
            cardState = "card_na";
          else if (cards.length > 1) cardState = "card_multiple";
          else if (cards.length)
            cardState =
              (await status(cards[0].path)).status === "available"
                ? "card_exists"
                : "card_unavailable";
          else if (unchecked) cardState = "card_unknown";
          return {
            ...ident,
            title: r.title,
            authors: r.authors,
            year: r.year,
            doi: r.doi,
            tags: r.tags,
            collections: r.collections,
            attachments,
            cards,
            primary: primary?.key ?? "",
            status: primary?.status ?? "no_original",
            filename: primary?.filename ?? "",
            size: primary?.size ?? 0,
            type: extension(primary?.filename ?? ""),
            cardState,
            starred: store.stars.has(identity(ident)),
            search: normalize(
              [
                r.title,
                r.authors,
                r.year,
                r.doi,
                ...r.tags,
                ...attachments
                  .filter((a) => a.state === "original")
                  .map((a) => a.filename),
              ].join(" "),
            ),
          };
        }),
      );
      papers.push(...batch);
    }
  }
  return papers;
}
