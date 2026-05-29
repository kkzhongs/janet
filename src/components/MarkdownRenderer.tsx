import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { open } from "@tauri-apps/plugin-shell";

interface MarkdownRendererProps {
  content: string;
}

function LinkRenderer({ href, children }: { href?: string; children?: React.ReactNode }) {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (href) {
      open(href).catch((err) => {
        console.error("[MarkdownRenderer] 打开链接失败:", err);
        window.open(href, "_blank");
      });
    }
  };

  return (
    <a
      href={href}
      onClick={handleClick}
      className="text-janet-600 hover:underline cursor-pointer"
      title={href}
    >
      {children}
    </a>
  );
}

export default function MarkdownRenderer({ content }: MarkdownRendererProps) {
  return (
    <div className="prose prose-sm max-w-none prose-pre:bg-gray-900 prose-pre:text-gray-100">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: LinkRenderer as any,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
