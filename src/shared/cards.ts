// 速览卡必须是被明确标记的个人库 Markdown 子附件。
import type { RecordItem } from "./models";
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
const templates: [string,string] = ["---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# 一句话概括\n\n这篇论文研究了什么问题？最重要的贡献是什么？\n\n# 研究问题\n\n作者试图解决什么问题？\n\n# 核心方法\n\n- 主要方法：\n- 核心创新：\n- 技术路线：\n\n# 主要发现\n\n- 发现 1：\n- 发现 2：\n- 发现 3：\n\n# 关键细节\n\n- 研究对象 / 数据集：\n- 重要实验条件：\n- 核心参数：\n- 关键图表与页码：\n\n# 与其他论文的区别\n\n这篇论文最独特的地方是什么？\n\n# 局限性\n\n方法在哪些条件下存在限制？\n\n# 我的思考\n\n这篇论文与我的研究有什么关系？\n\n# 记忆线索\n\n最能帮助我迅速想起这篇论文的关键词、图片或概念。\n", "---\ncard_type: explorer-paper-card\nschema_version: 1\n---\n\n# In one sentence\n\nWhat is the main contribution?\n\n# Research question\n\n\n\n# Core method\n\n- Method\n- Innovation\n- Approach\n\n# Main findings\n\n- \n\n# Key details\n\n- Dataset or participants\n- Conditions and parameters\n- Figures and pages\n\n# Compared with other papers\n\n\n\n# Limitations\n\n\n\n# My reflections\n\n\n\n# Recall cues\n"];
export function cardTemplate(english=false){return templates[english?1:0];}
