import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sql = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations/0042_integration_keys.sql"),
  "utf8",
);

describe("0042 integration_keys", () => {
  it("평문 키 컬럼이 없고 해시는 sha256 hex로 강제한다", () => {
    expect(sql).not.toMatch(/\bkey_plain|\bplaintext\b\s+text|\bsecret\s+text/);
    expect(sql).toMatch(/key_hash text not null unique check \(key_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
  });
  it("RLS를 켜고 본인 행만 select·insert·update, delete 정책은 없다", () => {
    expect(sql).toMatch(/alter table public\.integration_keys enable row level security/);
    for (const op of ["select", "insert", "update"]) {
      expect(sql).toMatch(new RegExp(`integration_keys_${op}_own[\\s\\S]*?auth\\.uid\\(\\)\\) = user_id`));
    }
    expect(sql).not.toMatch(/for delete/);
  });
  it("사용자 세션은 해시를 읽지 못하고, update는 revoked_at만", () => {
    expect(sql).toMatch(/revoke all on public\.integration_keys from anon, authenticated/);
    const selectGrant = sql.match(/grant select \(([^)]*)\) on public\.integration_keys to authenticated/);
    expect(selectGrant?.[1]).not.toContain("key_hash");
    expect(sql).toMatch(/grant insert \(user_id, name, key_prefix, key_hash\) on public\.integration_keys to authenticated/);
    expect(sql).toMatch(/grant update \(revoked_at\) on public\.integration_keys to authenticated/);
  });
  it("폐기를 되돌리지 못하게 트리거로 막는다", () => {
    expect(sql).toMatch(/old\.revoked_at is not null and new\.revoked_at is distinct from old\.revoked_at/);
    expect(sql).toMatch(/before update on public\.integration_keys/);
  });
});
