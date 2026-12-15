"use client";

import { useRef, useState } from "react";

type Msg = { kind: "status" | "error"; text: string };

const ERRORS: Record<string, string> = {
  rate_limited: "Too many changes from your network. Wait a few minutes and try again.",
  save_failed: "The state could not be saved. Try again in a moment.",
  invalid_slot: "This demo address is not valid. Open the demo entry page for a new one.",
};

/**
 * 고침·되돌리기 버튼. 버튼은 끄지 않는다 — 저장 중에는 문구만 바꾸고 겹친 요청은 거른다.
 * 결과는 status 영역(aria-live)에 글로, 실패는 같은 자리의 alert 영역에 글로 알린다.
 */
export function ForgeControls({ slot, initialFixed }: { slot: string; initialFixed: boolean }) {
  const [fixed, setFixed] = useState(initialFixed);
  const [pending, setPending] = useState<"fixed" | "broken" | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  const busy = useRef(false);

  async function save(state: "fixed" | "broken") {
    if (busy.current) return;
    busy.current = true;
    setPending(state);
    setMsg({ kind: "status", text: "Saving…" });
    try {
      const res = await fetch(`/api/demo/forge/${slot}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        setFixed(state === "fixed");
        setMsg({
          kind: "status",
          text:
            state === "fixed"
              ? "Saved: the demo page is now fixed. Scan the same URL again."
              : "Saved: the demo page is back to broken. Scan the same URL again.",
        });
      } else {
        setMsg({ kind: "error", text: ERRORS[body.error ?? ""] ?? ERRORS.save_failed });
      }
    } catch {
      setMsg({ kind: "error", text: "The request failed. Check your connection and try again." });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  const btn =
    "rounded border-[1.5px] border-[var(--color-seal)] px-4 py-2 font-semibold";
  return (
    <div>
      <p className="mt-2">
        The demo page is currently <strong>{fixed ? "fixed" : "broken"}</strong>.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={() => save("fixed")} className={`${btn} bg-[var(--color-seal)] text-[var(--color-paper)] hover:bg-[var(--color-seal-deep)]`}>
          {pending === "fixed" ? "Applying…" : "Apply fixes"}
        </button>
        <button type="button" onClick={() => save("broken")} className={`${btn} hover:bg-[var(--color-seal-tint)]`}>
          {pending === "broken" ? "Resetting…" : "Reset"}
        </button>
      </div>
      <p role="status" aria-live="polite" className="mt-3 min-h-6 text-sm font-medium">
        {msg?.kind === "status" ? msg.text : ""}
      </p>
      <p role="alert" className="min-h-6 text-sm font-medium text-[var(--color-crit)]">
        {msg?.kind === "error" ? msg.text : ""}
      </p>
    </div>
  );
}
