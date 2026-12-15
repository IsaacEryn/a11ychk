"use server";

import { z } from "zod";
import { generateKey } from "@/lib/integration/keys";
import { MAX_ACTIVE_INTEGRATION_KEYS } from "@/lib/integration/limits";
import { requireUser, revalidateLocalized } from "./shared";

/** 연동 키 발급 결과 — plaintext는 이 응답에서 한 번만 내려가고 어디에도 저장하지 않는다 */
export interface IssueKeyState {
  ok?: boolean;
  /** 발급된 키 원문 (성공 때만) */
  key?: string;
  name?: string;
  /** "invalid" | "limit" | "failed" */
  error?: string;
}

/** 키 폐기 결과. error: "invalid" | "failed" */
export interface RevokeKeyState {
  ok?: boolean;
  error?: string;
  /** 폐기한 키 이름 — 상태 메시지용 */
  name?: string;
}

const NameSchema = z.string().trim().min(1).max(60);

/**
 * 연동 키 발급 — 이름을 받아 새 키를 만든다. 원문은 응답으로 한 번만 돌려주고 DB에는 해시·앞부분만 넣는다.
 * 사용자 세션(RLS insert_own + 0042 컬럼 grant)으로 넣는다. 활성 키는 MAX_ACTIVE_INTEGRATION_KEYS개까지.
 */
export async function issueIntegrationKey(_prev: IssueKeyState, formData: FormData): Promise<IssueKeyState> {
  const { supabase, user } = await requireUser();
  const parsed = NameSchema.safeParse(formData.get("name"));
  if (!parsed.success) return { error: "invalid" };

  const { count, error: countErr } = await supabase
    .from("integration_keys")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("revoked_at", null);
  if (countErr) return { error: "failed" };
  if ((count ?? 0) >= MAX_ACTIVE_INTEGRATION_KEYS) return { error: "limit" };

  const key = generateKey();
  // insert 뒤 select를 붙이지 않는다 — returning이 key_hash까지 읽으려 해 컬럼 grant(0042)에 막힌다
  const { error } = await supabase
    .from("integration_keys")
    .insert({ user_id: user.id, name: parsed.data, key_prefix: key.prefix, key_hash: key.hash });
  if (error) return { error: "failed" };

  revalidateLocalized("/mypage/integrations");
  return { ok: true, key: key.plaintext, name: parsed.data };
}

/** 연동 키 폐기 — revoked_at 기록(되돌릴 수 없음, 0042 트리거). RLS로 본인 키만 */
export async function revokeIntegrationKey(_prev: RevokeKeyState, formData: FormData): Promise<RevokeKeyState> {
  const { supabase, user } = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "invalid" };

  const { data, error } = await supabase
    .from("integration_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .select("name")
    .maybeSingle();
  if (error) return { error: "failed" };
  if (!data) return { error: "invalid" };

  revalidateLocalized("/mypage/integrations");
  return { ok: true, name: data.name as string };
}
