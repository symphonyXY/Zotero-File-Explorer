// 速览卡领域逻辑：识别标准卡片标记、结构化 3 秒记忆元信息、模板分块与离线 AI 协作模板。
import type { RecordItem, Paper, ReadingStatus } from "./models";
import { extension } from "./classification";

export const CARD_TAG = "zfe-paper-card",
  CARD_FILENAME = "PaperCard.md",
  PREVIEW_LIMIT = 256 * 1024;

export interface CardMeta {
  tldr: string;
  readingStatus: ReadingStatus;
  importance: number;
  keywords: string[];
}

/** 判断记录是否为已标记的 Zotero 速览卡 Markdown 子附件。 */
export const isCard = (r: RecordItem) =>
  r.kind === "attachment" &&
  !!r.parent &&
  r.linkMode === "imported_file" &&
  extension(r.filename) === ".md" &&
  (r.cardMarker ||
    r.tags.some((t) => [CARD_TAG, "zfe-paper-card-phase1"].includes(t)));

/** 判断附件名是否可能为尚未打标签的 PaperCard.md 候选。 */
export const mayHaveMarker = (r: RecordItem) =>
  r.kind === "attachment" &&
  !!r.parent &&
  r.linkMode === "imported_file" &&
  r.filename.toLowerCase() === "papercard.md";

/** 检查文档头部 YAML frontmatter 是否包含合法的速览卡身份与版本标记（兼容 v1/v2）。 */
export function hasMarker(header: string) {
  const lines = header.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end <= 0) return false;
  const fm = lines.slice(1, end).map((line) => line.trim());
  const hasType = fm.some((line) =>
    /^card_type:\s*explorer-paper-card$/.test(line),
  );
  const hasVersion = fm.some((line) => /^schema_version:\s*[12]$/.test(line));
  return hasType && hasVersion;
}

const templates: [string, string] = [
  "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# 一句话概括\n\n这篇论文研究了什么问题？最重要的贡献是什么？\n\n# 研究问题\n\n作者试图解决什么问题？\n\n# 核心方法\n\n- 主要方法：\n- 核心创新：\n- 技术路线：\n\n# 主要发现\n\n- 发现 1：\n- 发现 2：\n- 发现 3：\n\n# 关键细节\n\n- 研究对象 / 数据集：\n- 重要实验条件：\n- 核心参数：\n- 关键图表与页码：\n\n# 与其他论文的区别\n\n这篇论文最独特的地方是什么？\n\n# 局限性\n\n方法在哪些条件下存在限制？\n\n# 我的思考\n\n这篇论文与我的研究有什么关系？\n\n# 记忆线索\n\n最能帮助我迅速想起这篇论文的关键词、图片或概念。\n",
  "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# In one sentence\n\nWhat is the main contribution?\n\n# Research question\n\n\n\n# Core method\n\n- Method\n- Innovation\n- Approach\n\n# Main findings\n\n- \n\n# Key details\n\n- Dataset or participants\n- Conditions and parameters\n- Figures and pages\n\n# Compared with other papers\n\n\n\n# Limitations\n\n\n\n# My reflections\n\n\n\n# Recall cues\n",
];

/** 返回向后兼容的经典完整速览卡模板。 */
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

/** 返回十个常用笔记小节模块，方便按需插入。 */
export function cardModules(english = false) {
  return moduleNames.map(([id, zh, en]) => ({
    id,
    name: english ? en : zh,
    content: `# ${english ? en : zh}\n\n`,
  }));
}

/** 返回四套内置双语模板；默认「极简速记」采用 3 块精简记忆主干。 */
export function builtinCardTemplates(english = false): CardTemplate[] {
  const sections = english
    ? [
        ["Problem addressed", "Core method & conclusions", "Takeaways & limitations"],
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
        ["解决什么问题", "核心做法与结论", "对我的启发与局限"],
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

/** 按模板 ID 解析正文内容，缺失时安全回退到默认模板。 */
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

/** 校验用户自定义模板集合的数量、名称、大小和标准卡片标记。 */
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
  // 在未修改标题前保留原始标题写法、空白与换行，确保无损往返。
  source?: { title: string; level: number; heading: string };
}

/** 解析速览卡 Markdown 为 frontmatter 与独立小节块，忽略代码围栏内的伪标题。 */
export function parseCardBlocks(markdown: string): {
  frontmatter: string;
  blocks: CardBlock[];
} {
  const fmMatch = markdown.match(
    /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)(?:[ \t]*\r?\n)*/,
  );
  // 仅当开头块确实像 YAML frontmatter（含 key: value 行）时才当作 frontmatter 剥离。
  const isYamlFrontmatter =
    !!fmMatch &&
    fmMatch[1]
      .split(/\r?\n/)
      .some((line) => /^[a-zA-Z_][a-zA-Z0-9_-]*\s*:/.test(line.trim()));
  const frontmatter = isYamlFrontmatter ? fmMatch[0] : "";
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

/** 将 frontmatter 与小节块无损序列化回 Markdown 字符串。 */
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

/** 补齐卡片标准 frontmatter 标记，确保自定义模板可被安全识别。 */
export function normalizeCardTemplate(markdown: string): string {
  const { frontmatter, blocks } = parseCardBlocks(markdown);
  return hasMarker(frontmatter)
    ? markdown
    : serializeCardBlocks(CARD_FRONTMATTER, blocks);
}

/** 仅保留卡片章节骨架（清空具体文章正文），便于存为干净的复用模板。 */
export function extractTemplateStructure(markdown: string): string {
  const { blocks } = parseCardBlocks(markdown);
  const named = blocks.filter((b) => b.title.trim().length > 0);
  if (!named.length) return normalizeCardTemplate(markdown);
  return (
    CARD_FRONTMATTER +
    named
      .map((b) => `${"#".repeat(b.level === 2 ? 2 : 1)} ${b.title.trim()}\n\n`)
      .join("")
  );
}

/** 在卡片末尾以规范空行追加一个小节。 */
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

/** 判断用户是否已经写下了区别于空白模板的实际内容（忽略空 tldr 元信息字段）。 */
export function hasCardContent(
  markdown: string,
  templates: CardTemplate[],
): boolean {
  if (templates.some((t) => t.content.trim() === markdown.trim())) return false;
  const explicit = extractCardMeta(markdown, { fallbackBody: false });
  if (
    !explicit.tldr.trim() &&
    explicit.readingStatus === "unread" &&
    explicit.importance === 0 &&
    explicit.keywords.length === 0
  ) {
    const body = serializeCardBlocks("", parseCardBlocks(markdown).blocks).trim();
    if (
      templates.some(
        (t) =>
          serializeCardBlocks("", parseCardBlocks(t.content).blocks).trim() ===
          body,
      )
    )
      return false;
  }
  return parseCardBlocks(markdown).blocks.some(
    (b) => b.title.trim().length > 0 || b.body.trim().length > 0,
  );
}

/** 为新建速览卡或模板替换显式声明空 tldr，避免在笔记模块输入正文时自动复制到「一句话总结」。 */
export function prepareNewCardText(templateMarkdown: string): string {
  const explicit = extractCardMeta(templateMarkdown, { fallbackBody: false });
  return explicit.tldr
    ? templateMarkdown
    : applyCardMeta(templateMarkdown, { tldr: "" });
}

/** 解析单行 YAML 值（支持简单字符串、引号包裹与 JSON 字符串）。 */
function parseYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    try {
      return trimmed.startsWith('"')
        ? String(JSON.parse(trimmed))
        : trimmed.slice(1, -1).replace(/''/g, "'");
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

/** 安全编码单行 YAML 标量，避免冒号、引号或空格破坏 frontmatter。 */
function formatYamlScalar(value: string): string {
  const single = value.replace(/[\r\n]+/g, " ");
  return JSON.stringify(single);
}

const TLDR_HEADINGS = new Set([
  "一句话概括",
  "一句话总结",
  "核心概括",
  "tldr",
  "tl;dr",
  "in one sentence",
  "one-sentence summary",
  "summary",
]);

/** 从任意 v1/v2 速览卡 Markdown 提取「一句话总结、阅读状态、重要度与记忆关键词」。 */
export function extractCardMeta(
  markdown: string,
  options: { fallbackBody?: boolean } = {},
): CardMeta {
  const { frontmatter, blocks } = parseCardBlocks(markdown);
  let tldr = "";
  let hasExplicitTldr = false;
  let readingStatus: ReadingStatus = "unread";
  let importance = 0;
  let keywords: string[] = [];

  if (frontmatter) {
    const body = frontmatter
      .replace(/^\uFEFF?---\r?\n/, "")
      .replace(/\r?\n---[\s\S]*$/, "");
    for (const line of body.split(/\r?\n/)) {
      const m = line.match(/^([a-zA-Z_][a-zA-Z0-9_-]*)\s*:\s*(.*)$/);
      if (!m) continue;
      const key = m[1].trim().toLowerCase();
      const val = m[2].trim();
      if (key === "tldr") {
        hasExplicitTldr = true;
        tldr = parseYamlScalar(val).slice(0, 400);
      } else if (key === "reading_status") {
        const s = parseYamlScalar(val);
        if (s === "unread" || s === "skimmed" || s === "deep")
          readingStatus = s;
      } else if (key === "importance") {
        const n = Number(val);
        if (Number.isInteger(n) && n >= 0 && n <= 5) importance = n;
      } else if (key === "keywords") {
        if (val.startsWith("[") && val.endsWith("]")) {
          try {
            const parsed = JSON.parse(val);
            if (Array.isArray(parsed))
              keywords = parsed
                .filter((x): x is string => typeof x === "string")
                .map((x) => x.trim())
                .filter(Boolean)
                .slice(0, 12);
          } catch {
            keywords = val
              .slice(1, -1)
              .split(",")
              .map((s) => parseYamlScalar(s))
              .filter(Boolean)
              .slice(0, 12);
          }
        } else if (val) {
          keywords = parseYamlScalar(val)
            .split(/[,，、;；]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 12);
        }
      }
    }
  }

  // 向下兼容旧版 v1 卡片：仅在允许回退且 frontmatter 从未声明过 tldr 时，自动提取「一句话概括」或首段有效正文。
  if (options.fallbackBody !== false && !hasExplicitTldr && !tldr) {
    const tldrBlock = blocks.find((b) =>
      TLDR_HEADINGS.has(b.title.trim().toLowerCase()),
    );
    const candidate = tldrBlock ?? blocks.find((b) => b.body.trim().length > 0);
    if (candidate) {
      const firstLine = candidate.body
        .split(/\r?\n/)
        .map((line) => line.replace(/^[-*•>\s#]+/, "").trim())
        .find(
          (line) =>
            line.length > 0 &&
            !/^(?:这篇论文研究了什么问题|What is the main contribution)/i.test(
              line,
            ),
        );
      if (firstLine) tldr = firstLine.slice(0, 260);
    }
  }

  // 若已有实质笔记且状态未显式设置，保持 unread 让用户自主标记或显示内容。
  return { tldr, readingStatus, importance, keywords };
}

/** 将结构化记忆元信息安全写回 Markdown frontmatter，保留所有自定义字段与正文。 */
export function applyCardMeta(
  markdown: string,
  patch: Partial<CardMeta>,
): string {
  const current = extractCardMeta(markdown);
  const next: CardMeta = {
    tldr:
      patch.tldr !== undefined
        ? patch.tldr.replace(/[\r\n]+/g, " ").slice(0, 400)
        : current.tldr,
    readingStatus: patch.readingStatus ?? current.readingStatus,
    importance:
      patch.importance !== undefined
        ? Math.max(0, Math.min(5, Math.round(patch.importance)))
        : current.importance,
    keywords:
      patch.keywords !== undefined
        ? [...new Set(patch.keywords.map((k) => k.trim()).filter(Boolean))].slice(
            0,
            12,
          )
        : current.keywords,
  };
  const { frontmatter, blocks } = parseCardBlocks(markdown);
  const preservedLines: string[] = [];
  let hasCardType = false;
  let hasSchemaVersion = false;
  let hadExplicitTldr = false;
  if (frontmatter) {
    const fmBody = frontmatter
      .replace(/^\uFEFF?---\r?\n/, "")
      .replace(/\r?\n---[\s\S]*$/, "");
    for (const line of fmBody.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^card_type\s*:/i.test(trimmed)) {
        hasCardType = true;
        preservedLines.push(trimmed);
      } else if (/^schema_version\s*:/i.test(trimmed)) {
        hasSchemaVersion = true;
        preservedLines.push(trimmed);
      } else if (/^tldr\s*:/i.test(trimmed)) {
        hadExplicitTldr = true;
      } else if (
        !/^(?:reading_status|importance|keywords)\s*:/i.test(trimmed)
      ) {
        preservedLines.push(line);
      }
    }
  }
  if (!hasCardType) preservedLines.unshift("card_type: explorer-paper-card");
  if (!hasSchemaVersion) preservedLines.splice(1, 0, "schema_version: 1");
  if (next.tldr) {
    preservedLines.push(`tldr: ${formatYamlScalar(next.tldr)}`);
  } else if (patch.tldr !== undefined || hadExplicitTldr) {
    // 显式保留空 tldr，防止用户全选清空后被旧版兜底逻辑重新抓回正文第一行。
    preservedLines.push('tldr: ""');
  }
  if (next.readingStatus !== "unread")
    preservedLines.push(`reading_status: ${next.readingStatus}`);
  if (next.importance > 0)
    preservedLines.push(`importance: ${next.importance}`);
  if (next.keywords.length)
    preservedLines.push(`keywords: ${JSON.stringify(next.keywords)}`);

  const nextFrontmatter = `---\n${preservedLines.join("\n")}\n---\n\n`;
  return serializeCardBlocks(nextFrontmatter, blocks);
}

/** 生成转义后的论文基础信息块，便于一键插入卡片。 */
export function formatPaperMetadataBlock(
  paper: Paper,
  english = false,
): string {
  const escape = (s: string) =>
    s.replace(/[\r\n]+/g, " ").replace(/[\\`*_[\]<>|]/g, "\\$&");
  const rows: [string, string][] = [
    [english ? "Title" : "标题", paper.title],
    [english ? "Authors" : "作者", paper.authors],
    [english ? "Year" : "年份", paper.year],
    ...(paper.venue ? [[english ? "Venue" : "期刊 / 会议", paper.venue] as [string, string]] : []),
    ...(paper.doi ? [["DOI", paper.doi] as [string, string]] : []),
    ...(paper.tags?.length
      ? [[english ? "Tags" : "标签", paper.tags.join(", ")] as [string, string]]
      : []),
  ];
  return (
    `# ${english ? "Paper details" : "文献基础信息"}\n\n` +
    rows
      .map(([label, value]) => `- **${label}**：${escape(value)}\n`)
      .join("") +
    "\n"
  );
}

/** 将 Zotero 已有摘要与 PDF 高亮/笔记整理为可一键导入卡片的 Markdown 线索小节。 */
export function formatZoteroCluesSection(
  paper: Paper,
  english = false,
): string {
  const lines: string[] = [
    `# ${english ? "Zotero clues (Abstract & Highlights)" : "Zotero 摘要与高亮线索"}`,
    "",
  ];
  if (paper.abstract) {
    lines.push(
      `> **${english ? "Abstract" : "摘要"}**：${paper.abstract.replace(/\r?\n+/g, " ")}`,
      "",
    );
  }
  const clues = paper.clues ?? [];
  for (const clue of clues.slice(0, 30)) {
    const page = clue.page ? ` (p.${clue.page})` : "";
    if (clue.kind === "annotation") {
      if (clue.text) lines.push(`- 「${clue.text.replace(/\r?\n+/g, " ")}」${page}`);
      if (clue.comment)
        lines.push(`  - ${english ? "Note" : "批注"}：${clue.comment.replace(/\r?\n+/g, " ")}`);
    } else if (clue.text) {
      lines.push(`- ${clue.text.replace(/\r?\n+/g, " ")}`);
    }
  }
  if (lines.length === 2) {
    lines.push(
      english
        ? "_No abstract or Zotero highlights found yet._"
        : "_当前文献在 Zotero 中暂无摘要或高亮批注。_",
    );
  }
  lines.push("");
  return lines.join("\n");
}

/** 生成 100% 离线可用的外部 AI 速览提炼提示词（用户可复制到任意外部 AI 并粘贴回填）。 */
export function buildAiRecallPrompt(paper: Paper, english = false): string {
  const clues = (paper.clues ?? [])
    .slice(0, 15)
    .map((c) => {
      const p = c.page ? ` [p.${c.page}]` : "";
      return `- ${c.text}${c.comment ? ` (${c.comment})` : ""}${p}`;
    })
    .join("\n");

  if (english) {
    return [
      "Please turn the following paper metadata and clues into a concise 3-second recall Paper Card in Markdown.",
      "Output ONLY the Markdown card in this exact format:",
      "```markdown",
      "---",
      "card_type: explorer-paper-card",
      "schema_version: 1",
      'tldr: "One crisp sentence capturing the core problem + method + key result"',
      "reading_status: skimmed",
      "importance: 3",
      'keywords: ["keyword1", "keyword2", "keyword3"]',
      "---",
      "",
      "# Problem addressed",
      "",
      "- ...",
      "",
      "# Core method & conclusions",
      "",
      "- ...",
      "",
      "# Takeaways & limitations",
      "",
      "- ...",
      "```",
      "",
      `Title: ${paper.title}`,
      `Authors: ${paper.authors}`,
      `Year: ${paper.year}${paper.venue ? ` | Venue: ${paper.venue}` : ""}`,
      paper.abstract ? `Abstract:\n${paper.abstract}` : "",
      clues ? `Zotero Highlights & Notes:\n${clues}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  return [
    "请根据下面的论文信息与线索，帮我提炼一张「3 秒唤起记忆」的极简论文速览卡，语言简练直白，避免空话。",
    "请严格按以下 Markdown 格式输出（便于我直接粘贴回软件自动填入）：",
    "```markdown",
    "---",
    "card_type: explorer-paper-card",
    "schema_version: 1",
    'tldr: "用一句话说清这篇论文解决什么痛点、用了什么关键做法、取得了什么核心效果"',
    "reading_status: skimmed",
    "importance: 3",
    'keywords: ["关键词1", "关键词2", "关键词3"]',
    "---",
    "",
    "# 解决什么问题",
    "",
    "- ...",
    "",
    "# 核心做法与结论",
    "",
    "- ...",
    "",
    "# 对我的启发与局限",
    "",
    "- ...",
    "```",
    "",
    `标题：${paper.title}`,
    `作者：${paper.authors}`,
    `年份：${paper.year}${paper.venue ? ` ｜ 期刊/会议：${paper.venue}` : ""}`,
    paper.abstract ? `摘要：\n${paper.abstract}` : "",
    clues ? `Zotero 已有高亮与笔记：\n${clues}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** 解析从外部 AI 复制回来的提炼文本，剥离外层代码围栏并补齐标准卡片头。 */
export function parseAiRecallPaste(raw: string): { text: string; meta: CardMeta } {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:markdown|md)?\r?\n([\s\S]*?)\r?\n```$/i);
  const unwrapped = (fenced ? fenced[1] : trimmed).trim();
  const normalized = normalizeCardTemplate(unwrapped + "\n");
  const meta = extractCardMeta(normalized);
  const finalText = applyCardMeta(normalized, meta);
  return { text: finalText, meta };
}
