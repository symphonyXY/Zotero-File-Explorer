// 不执行 HTML、脚本、远端图片或本地文件链接，预览只作装饰。
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
export function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: () => null,
          a: ({ children }) => <span className="md-link">{children}</span>,
          input: ({ checked }) => (
            <input type="checkbox" checked={checked} readOnly tabIndex={-1} />
          ),
        }}
      >
        {text
          .replace(/^\uFEFF/, "")
          .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "")}
      </ReactMarkdown>
    </div>
  );
}
