// 安全 Markdown 渲染：禁止 HTML、脚本、远端图片与任意 URL 导航，仅剥离真实 YAML frontmatter。
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const PREVIEW_CHAR_CAP = 300_000;

function stripSafeFrontmatter(raw: string): string {
  const noBom = raw.replace(/^\uFEFF/, "");
  const m = noBom.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (
    m &&
    m[1]
      .split(/\r?\n/)
      .some((line) => /^[a-zA-Z_][a-zA-Z0-9_-]*\s*:/.test(line.trim()))
  ) {
    return noBom.slice(m[0].length);
  }
  return noBom;
}

export function Markdown({ text }: { text: string }) {
  const bounded =
    text.length > PREVIEW_CHAR_CAP
      ? text.slice(0, PREVIEW_CHAR_CAP) + "\n\n…"
      : text;
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={() => ""}
        components={{
          img: () => null,
          a: ({ children }) => <span className="md-link">{children}</span>,
          input: ({ checked }) => (
            <input type="checkbox" checked={checked} readOnly tabIndex={-1} />
          ),
        }}
      >
        {stripSafeFrontmatter(bounded)}
      </ReactMarkdown>
    </div>
  );
}
