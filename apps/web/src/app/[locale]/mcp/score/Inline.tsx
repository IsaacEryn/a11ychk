import { Fragment } from "react";

/**
 * 안내 글 한 줄 안의 서식 — `코드`, **굵게**, [링크](주소).
 * React 텍스트 노드로만 그린다. 글은 content.ts에 적어 둔 것만 들어온다.
 */
const TOKEN = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g;
const LINK = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/;

export function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(TOKEN).map((part, i) => {
        if (part.startsWith("`") && part.endsWith("`")) {
          return (
            <code key={i} className="rounded bg-[var(--color-paper-warm)] px-1 py-0.5 text-[0.88em] [overflow-wrap:anywhere]">
              {part.slice(1, -1)}
            </code>
          );
        }
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} className="text-[var(--color-ink)]">
              {part.slice(2, -2)}
            </strong>
          );
        }
        const link = LINK.exec(part);
        if (link) {
          return (
            <a key={i} href={link[2]} className="font-medium text-[var(--color-seal)] underline underline-offset-4">
              {link[1]}
            </a>
          );
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}
