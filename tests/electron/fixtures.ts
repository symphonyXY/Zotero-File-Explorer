// 只创建合成文献与明确测试文件，绝不读取真实 Zotero。
import fs from "node:fs/promises";
import path from "node:path";
import { defaults, parseRecord, type Snapshot } from "../../src/shared/models";
import { cardTemplate } from "../../src/shared/cards";
export async function seed(
  directory: string,
  count = 36,
  apiUrl = defaults.apiUrl,
) {
  await fs.mkdir(directory, { recursive: true });
  const files = path.join(directory, "synthetic-files");
  await fs.mkdir(files, { recursive: true });
  const original = path.join(files, "原始 paper # 100%.pdf"),
    translation = path.join(files, "paper.dual.pdf"),
    card = path.join(files, "PaperCard.md");
  await fs.writeFile(original, "%PDF-1.4\nSynthetic test paper only\n%%EOF");
  await fs.writeFile(
    translation,
    "%PDF-1.4\nSynthetic translation only\n%%EOF",
  );
  await fs.writeFile(
    card,
    cardTemplate() +
      "\n安全预览：<script>window.__unsafe=true</script>\n\n![remote](https://example.com/tracker.png)\n",
  );
  const titles = [
    "Attention Is All You Need",
    "Deep Residual Learning for Image Recognition",
    "A Survey of Large Language Models",
    "Causal Inference in Complex Systems",
    "Interpretable Machine Learning for Scientific Discovery",
    "Learning Representations from Molecular Graphs",
  ];
  const records = [];
  for (let i = 0; i < count; i++) {
    const key = "P" + String(i).padStart(7, "0"),
      attachment = "F" + String(i).padStart(7, "0");
    records.push(
      parseRecord({
        key,
        itemType: "journalArticle",
        title:
          titles[i % titles.length] +
          (i >= titles.length ? " · " + (i + 1) : ""),
        creators: [
          {
            firstName: i % 2 ? "José" : "Ashish",
            lastName: i % 2 ? "García" : "Vaswani",
          },
        ],
        date: String(2017 + (i % 9)),
        DOI: "10.1234/synthetic." + i,
        tags: [
          { tag: i % 2 ? "Machine learning" : "Natural language processing" },
        ],
        collections: [i % 2 ? "COLLECT2" : "COLLECT1"],
      }),
      parseRecord({
        key: attachment,
        itemType: "attachment",
        parentItem: key,
        filename: "paper.pdf",
        path: original,
        linkMode: "imported_file",
      }),
    );
    if (i === 0)
      records.push(
        parseRecord({
          key: "TRANS001",
          itemType: "attachment",
          parentItem: key,
          filename: "paper.dual.pdf",
          path: translation,
          linkMode: "imported_file",
        }),
        parseRecord({
          key: "CARD0001",
          itemType: "attachment",
          parentItem: key,
          filename: "PaperCard.md",
          path: card,
          linkMode: "imported_file",
          tags: [{ tag: "zfe-paper-card" }],
        }),
      );
  }
  const snapshot: Snapshot = {
    instance: "synthetic-instance",
    lastSync: new Date().toISOString(),
    libraries: [
      { id: "user:0", name: "personal", prefix: "users/0", version: 10 },
    ],
    collections: [
      {
        key: "COLLECT1",
        name: "Natural language processing",
        parent: "",
        library: "user:0",
      },
      {
        key: "COLLECT2",
        name: "Deep learning",
        parent: "COLLECT1",
        library: "user:0",
      },
    ],
    records: { "user:0": records },
  };
  await fs.writeFile(
    path.join(directory, "index.json"),
    JSON.stringify(snapshot),
  );
  await fs.writeFile(
    path.join(directory, "settings.json"),
    JSON.stringify({
      ...defaults,
      apiUrl,
      closeToTray: false,
      pollSeconds: 86400,
      windowBounds: { width: 1440, height: 900 },
    }),
  );
  await fs.writeFile(
    path.join(directory, "local-stars.json"),
    JSON.stringify([
      JSON.stringify(["synthetic-instance", "user:0", "P0000000"]),
    ]),
  );
  return { snapshot, original, translation, card };
}
