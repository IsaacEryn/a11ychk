import "server-only";
import { randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 재검사 데모(/en/demo/forge) 슬롯 저장소.
 *
 * 슬롯 하나 = 심사자 한 명의 페이지 하나. 슬롯은 16자리 hex(64비트, 추측 불가)이고 URL 경로에만 들어간다.
 * 상태는 "행이 있고 TTL 안이면 고침, 아니면 오류" 둘뿐이다. 읽기는 아무것도 쓰지 않고, 모르는 슬롯은 오류 상태다.
 * 만료는 읽을 때 updated_at으로 판정하고, 낡은 행은 쓰기 때마다 함께 지운다(크론 없음).
 */
export const SLOT_PATTERN = /^[0-9a-f]{16}$/;
export const SLOT_TTL_MS = 24 * 60 * 60 * 1000;

export function isValidSlot(slot: string): boolean {
  return SLOT_PATTERN.test(slot);
}

export function newSlot(): string {
  return randomBytes(8).toString("hex");
}

/** 전체 주소(로케일 포함) — Jira 쪽은 쿼리·끝 슬래시까지 다른 URL로 보므로 항상 이 꼴로만 보여 준다 */
export function demoUrl(slot: string, suffix = ""): string {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.a11ychk.com").replace(/\/+$/, "");
  return `${site}/en/demo/forge/${slot}${suffix}`;
}

// 로컬 검증 전용 메모리 저장소 — DEMO_FORGE_STORE=memory를 명시하고 Vercel이 아닐 때만 켜진다(DB 없이 next start로 확인하는 용도).
const globalForMemory = globalThis as unknown as { __demoForgeMemory?: Map<string, number> };
function memoryStore(): Map<string, number> | null {
  if (process.env.VERCEL || process.env.DEMO_FORGE_STORE !== "memory") return null;
  return (globalForMemory.__demoForgeMemory ??= new Map());
}

/** 고침 상태인지. 저장소 오류·미설정이면 오류 상태로 본다(읽기 경로는 던지지 않는다) */
export async function isFixed(slot: string, now = Date.now()): Promise<boolean> {
  if (!isValidSlot(slot)) return false;
  const mem = memoryStore();
  if (mem) {
    const at = mem.get(slot);
    return at !== undefined && now - at < SLOT_TTL_MS;
  }
  try {
    const { data, error } = await createAdminClient()
      .from("demo_slots")
      .select("slot")
      .eq("slot", slot)
      .gte("updated_at", new Date(now - SLOT_TTL_MS).toISOString())
      .maybeSingle();
    return !error && !!data;
  } catch {
    return false;
  }
}

/** 고침(true)·되돌리기(false)를 저장한다. 실패하면 던진다 — 호출부가 글로 알린다 */
export async function setFixed(slot: string, fixed: boolean, now = Date.now()): Promise<void> {
  if (!isValidSlot(slot)) throw new Error("invalid slot");
  const mem = memoryStore();
  if (mem) {
    for (const [k, at] of mem) if (now - at >= SLOT_TTL_MS) mem.delete(k);
    if (fixed) mem.set(slot, now);
    else mem.delete(slot);
    return;
  }
  const db = createAdminClient();
  // 낡은 행 정리는 실패해도 본 작업을 막지 않는다
  await db
    .from("demo_slots")
    .delete()
    .lt("updated_at", new Date(now - SLOT_TTL_MS).toISOString())
    .then(undefined, () => undefined);
  const res = fixed
    ? await db.from("demo_slots").upsert({ slot, updated_at: new Date(now).toISOString() }, { onConflict: "slot" })
    : await db.from("demo_slots").delete().eq("slot", slot);
  if (res.error) throw new Error(res.error.message);
}
