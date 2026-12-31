import { NextResponse } from "next/server";
import { allowRate } from "@/lib/rateLimit";
import { isValidSlot, setFixed } from "@/lib/demo/forgeSlots";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WRITE_LIMIT = 60;
const WRITE_WINDOW_MS = 10 * 60 * 1000;

/**
 * 재검사 데모 상태 저장 — 제어 페이지의 "Apply fixes"·"Reset"이 부른다.
 * 쓰는 곳은 여기뿐이다(페이지 GET은 쓰지 않는다). IP당 10분에 60회까지.
 * 본문: {"state":"fixed"|"broken"}.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slot: string }> }) {
  const { slot } = await params;
  const json = (body: Record<string, unknown>, status: number, extra: Record<string, string> = {}) =>
    NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...extra } });

  if (!isValidSlot(slot)) return json({ ok: false, error: "invalid_slot" }, 404);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await allowRate(`demo-forge:${ip}`, WRITE_LIMIT, WRITE_WINDOW_MS))) {
    return json({ ok: false, error: "rate_limited" }, 429, { "retry-after": String(WRITE_WINDOW_MS / 1000) });
  }

  let state: unknown;
  try {
    state = ((await req.json()) as { state?: unknown })?.state;
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }
  if (state !== "fixed" && state !== "broken") return json({ ok: false, error: "invalid_body" }, 400);

  try {
    await setFixed(slot, state === "fixed");
  } catch {
    return json({ ok: false, error: "save_failed" }, 500);
  }
  return json({ ok: true, state }, 200);
}
