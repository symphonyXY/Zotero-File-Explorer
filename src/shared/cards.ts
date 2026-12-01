// 速览卡必须是被明确标记的个人库 Markdown 子附件。
import type { RecordItem, Paper } from "./models";
import { extension } from "./classification";
export const CARD_TAG = "zfe-paper-card",
  CARD_FILENAME = "PaperCard.md",
  PREVIEW_LIMIT = 256 * 1024;
export const isCard = (r: RecordItem) =>
  r.kind === "attachment" &&
  !!r.parent &&
  r.linkMode === "imported_file" &&
  extension(r.filename) === ".md" &&
  (r.cardMarker ||
    r.tags.some((t) => [CARD_TAG, "zfe-paper-card-phase1"].includes(t)));
export const mayHaveMarker = (r: RecordItem) =>
  r.kind === "attachment" &&
  !!r.parent &&
  r.linkMode === "imported_file" &&
  r.filename.toLowerCase() === "papercard.md";
export function hasMarker(header: string) {
  const lines = header.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.indexOf("---", 1);
  return (
    lines[0] === "---" &&
    end > 0 &&
    lines.slice(1, end).includes("card_type: explorer-paper-card") &&
    lines.slice(1, end).includes("schema_version: 1")
  );
}
const templates: [string, string] = [
  "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# 一句话概括\n\n这篇论文研究了什么问题？最重要的贡献是什么？\n\n# 研究问题\n\n作者试图解决什么问题？\n\n# 核心方法\n\n- 主要方法：\n- 核心创新：\n- 技术路线：\n\n# 主要发现\n\n- 发现 1：\n- 发现 2：\n- 发现 3：\n\n# 关键细节\n\n- 研究对象 / 数据集：\n- 重要实验条件：\n- 核心参数：\n- 关键图表与页码：\n\n# 与其他论文的区别\n\n这篇论文最独特的地方是什么？\n\n# 局限性\n\n方法在哪些条件下存在限制？\n\n# 我的思考\n\n这篇论文与我的研究有什么关系？\n\n# 记忆线索\n\n最能帮助我迅速想起这篇论文的关键词、图片或概念。\n",
  "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# In one sentence\n\nWhat is the main contribution?\n\n# Research question\n\n\n\n# Core method\n\n- Method\n- Innovation\n- Approach\n\n# Main findings\n\n- \n\n# Key details\n\n- Dataset or participants\n- Conditions and parameters\n- Figures and pages\n\n# Compared with other papers\n\n\n\n# Limitations\n\n\n\n# My reflections\n\n\n\n# Recall cues\n",
];
export function cardTemplate(english = false) {
  return templates[english ? 1 : 0];
}

export const CARD_FRONTMATTER =
  "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n";
export interface CardTemplate {
  id: string;
  name: string;
  content: string;
}
export const BUILTIN_TEMPLATE_IDS = [
  "quick",
  "deep",
  "survey",
  "blank",
] as const;
export type BuiltinTemplateId = (typeof BUILTIN_TEMPLATE_IDS)[number];
const moduleNames: [string, string, string][] = [
  ["summary", "一句话概括", "In one sentence"],
  ["question", "研究问题", "Research question"],
  ["method", "核心方法", "Core method"],
  ["findings", "主要发现", "Main findings"],
  ["data", "实验与数据集", "Experiments and datasets"],
  ["limits", "局限性", "Limitations"],
  ["compare", "对比分析", "Comparative analysis"],
  ["thoughts", "我的思考", "My reflections"],
  ["quotes", "关键引用", "Key citations"],
  ["todo", "待办与延伸阅读", "Tasks and further reading"],
];
export function cardModules(english = false) {
  return moduleNames.map(([id, zh, en]) => ({
    id,
    name: english ? en : zh,
    content: `# ${english ? en : zh}\n\n`,
  }));
}
export function builtinCardTemplates(english = false): CardTemplate[] {
  const sections = english
    ? [
        ["One-sentence summary", "Key highlights", "My thoughts"],
        [
          "In one sentence",
          "Research question",
          "Core method",
          "Main findings",
          "Key details",
          "Limitations",
          "My reflections",
        ],
        [
          "Background and positioning",
          "Main arguments and themes",
          "Comparison with related research",
          "Ideas to cite",
        ],
        ["Free note"],
      ]
    : [
        ["一句话总结", "核心亮点", "我的想法"],
        [
          "一句话概括",
          "研究问题",
          "核心方法",
          "主要发现",
          "关键细节",
          "局限性",
          "我的思考",
        ],
        ["研究背景与定位", "主要观点与脉络", "与同类研究对比", "可引用观点"],
        ["自由笔记"],
      ];
  const names = english
    ? ["Quick Summary", "Deep Reading", "Literature Review", "Blank Note"]
    : ["极简速记", "深度精读", "综述整理", "空白自由"];
  return BUILTIN_TEMPLATE_IDS.map((id, i) => ({
    id,
    name: names[i],
    content:
      CARD_FRONTMATTER + sections[i].map((title) => `# ${title}\n\n`).join(""),
  }));
}
export function resolveCardTemplate(
  id: string,
  custom: CardTemplate[],
  english = false,
): string {
  return (
    [...builtinCardTemplates(english), ...custom].find((t) => t.id === id)
      ?.content ?? builtinCardTemplates(english)[0].content
  );
}
export function validateCardTemplates(
  value: unknown,
): asserts value is CardTemplate[] {
  if (!Array.isArray(value) || value.length > 30)
    throw Error("invalid_card_templates");
  const ids = new Set<string>();
  for (const t of value) {
    if (
      !t ||
      typeof t !== "object" ||
      typeof t.id !== "string" ||
      !/^custom-[a-zA-Z0-9-]{1,80}$/.test(t.id) ||
      ids.has(t.id) ||
      typeof t.name !== "string" ||
      !t.name.trim() ||
      t.name.length > 60 ||
      typeof t.content !== "string" ||
      new TextEncoder().encode(t.content).length > 256 * 1024 ||
      !hasMarker(t.content)
    )
      throw Error("invalid_card_templates");
    ids.add(t.id);
  }
}
export interface CardBlock {
  id: string;
  title: string;
  body: string;
  level: number;
  // Preserve the original heading spelling, whitespace and line endings until edited.
  source?: { title: string; level: number; heading: string };
}
export function parseCardBlocks(markdown: string): {
  frontmatter: string;
  blocks: CardBlock[];
} {
  const frontmatter =
    markdown.match(
      /^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)(?:[ \t]*\r?\n)*/,
    )?.[0] ?? "";
  const content = markdown.slice(frontmatter.length);
  const headings: {
    start: number;
    end: number;
    title: string;
    level: number;
    heading: string;
  }[] = [];
  let offset = 0,
    fence = "",
    fenceLength = 0;
  for (const line of content.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const delimiter = line.match(/^ {0,3}(`{3,}|~{3,})(.*?)(?:\r?\n)?$/);
    if (delimiter) {
      if (!fence) {
        fence = delimiter[1][0];
        fenceLength = delimiter[1].length;
      } else if (
        delimiter[1][0] === fence &&
        delimiter[1].length >= fenceLength &&
        !delimiter[2].trim()
      )
        fence = "";
    } else if (!fence) {
      const heading = line
        .replace(/\r?\n$/, "")
        .match(/^ {0,3}(#{1,2})[ \t]+(.*?)(?:[ \t]+#+[ \t]*)?$/);
      if (heading)
        headings.push({
          start: offset,
          end: offset + line.length,
          title: heading[2],
          level: heading[1].length,
          heading: line,
        });
    }
    offset += line.length;
  }
  const level = headings.some((h) => h.level === 1) ? 1 : 2;
  const selected = headings.filter((h) => h.level === level);
  const blocks: CardBlock[] = [];
  const addPlain = (body: string) =>
    blocks.push({ id: `block-${blocks.length}`, title: "", body, level: 0 });
  if (!selected.length) addPlain(content);
  else {
    if (selected[0].start) addPlain(content.slice(0, selected[0].start));
    selected.forEach((h, i) =>
      blocks.push({
        id: `block-${blocks.length}`,
        title: h.title,
        level: h.level,
        body: content.slice(h.end, selected[i + 1]?.start ?? content.length),
        source: { title: h.title, level: h.level, heading: h.heading },
      }),
    );
  }
  return { frontmatter, blocks };
}
export function serializeCardBlocks(
  frontmatter: string,
  blocks: CardBlock[],
): string {
  let result = frontmatter;
  for (const block of blocks) {
    const heading =
      block.level === 0 && !block.title
        ? ""
        : block.source?.title === block.title &&
            block.source.level === block.level
          ? block.source.heading
          : `${"#".repeat(block.level === 2 ? 2 : 1)} ${block.title.replace(/[\r\n]/g, " ")}\n`;
    if ((heading || block.body) && result && !result.endsWith("\n"))
      result += "\n\n";
    result +=
      heading +
      (heading && block.body && !heading.endsWith("\n") ? "\n" : "") +
      block.body;
  }
  return result;
}
export function normalizeCardTemplate(markdown: string): string {
  const { frontmatter, blocks } = parseCardBlocks(markdown);
  return hasMarker(frontmatter)
    ? markdown
    : serializeCardBlocks(CARD_FRONTMATTER, blocks);
}
export function appendCardSection(markdown: string, section: string): string {
  return (
    markdown +
    (markdown.endsWith("\n\n") || !markdown
      ? ""
      : markdown.endsWith("\n")
        ? "\n"
        : "\n\n") +
    section
  );
}
export function hasCardContent(
  markdown: string,
  templates: CardTemplate[],
): boolean {
  if (templates.some((t) => t.content.trim() === markdown.trim())) return false;
  return parseCardBlocks(markdown).blocks.some(
    (b) => b.title.trim().length > 0 || b.body.trim().length > 0,
  );
}
export function formatPaperMetadataBlock(
  paper: Paper,
  english = false,
): string {
  const escape = (s: string) =>
    s.replace(/[\r\n]+/g, " ").replace(/[\\`*_[\]<>|]/g, "\\$&");
  return (
    `# ${english ? "Paper details" : "文献基础信息"}\n\n` +
    [
      [english ? "Title" : "标题", paper.title],
      [english ? "Authors" : "作者", paper.authors],
      [english ? "Year" : "年份", paper.year],
      ...(paper.doi ? [["DOI", paper.doi]] : []),
    ]
      .map(([label, value]) => `- **${label}**：${escape(value)}\n`)
      .join("") +
    "\n"
  );
}
