"use client";

import { useCopyToClipboard } from "@/lib/useCopyToClipboard";
import type { CopyLabels } from "./content";

/**
 * 붙여 넣어 쓰는 명령·문장 — 위에 무엇인지 적고 복사 버튼을 단다.
 *
 * 줄은 화면 너비에 맞춰 접는다. 가로로 넘치게 두면 좁은 화면에서 명령 끝이 가려지고, 넘치는 영역을
 * 키보드로 밀어 보게 하려면 탭 정지가 하나씩 더 생긴다. 접혀도 복사되는 글은 원문 그대로다.
 * 버튼 이름은 보이는 글자(복사)에 무엇을 복사하는지를 숨은 글로 이어 붙인다 — 한 페이지에 복사 버튼이 여럿이다.
 */
export function CopyBlock({ label, code, labels }: { label: string; code: string; labels: CopyLabels }) {
  const { status, copy } = useCopyToClipboard();
  const text = status === "copied" ? labels.copied : status === "failed" ? labels.failed : labels.idle;

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-[var(--color-ink-soft)]">{label}</p>
        <button
          type="button"
          onClick={() => copy(code)}
          className="shrink-0 rounded border-[1.5px] border-[var(--color-seal)] px-3 py-1 text-xs font-bold text-[var(--color-seal)] hover:bg-[var(--color-seal-tint)]"
        >
          {text}
          <span className="sr-only">: {label}</span>
        </button>
      </div>
      <pre className="mt-1.5 whitespace-pre-wrap rounded border-[1.5px] border-[var(--color-line)] bg-[var(--color-paper-warm)] p-3 text-sm leading-normal [overflow-wrap:anywhere]">
        <code>{code}</code>
      </pre>
      {/* 버튼 글자가 바뀌는 것만으로는 스크린 리더에 전해지지 않아 결과를 상태 메시지로 알린다 */}
      <span role="status" className="sr-only">
        {status === "copied" ? labels.copiedStatus : status === "failed" ? labels.failedStatus : ""}
      </span>
    </div>
  );
}
