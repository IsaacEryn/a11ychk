import { expect, it, vi } from "vitest";
import type { PageScanResult } from "@a11ychk/core";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/logs", () => ({ logAppError: async () => undefined }));

import { applyDisabledRules } from "@/lib/scan/runScan";
import { classifyScanError } from "@/lib/scanError";

it("제외한 규칙은 위반·통과·확인 필요 어디에도 남지 않는다", () => {
  const page = {
    violations: [{ ruleId: "color-contrast" }, { ruleId: "image-alt" }],
    passes: ["color-contrast", "label"],
    incomplete: ["color-contrast", "video-caption"],
  } as unknown as PageScanResult;
  applyDisabledRules(page, new Set(["color-contrast"]));
  expect(page.violations.map((v) => v.ruleId)).toEqual(["image-alt"]);
  expect(page.passes).toEqual(["label"]);
  expect(page.incomplete).toEqual(["video-caption"]);
});

it("사이트가 접근을 막은 것과 페이지가 없거나 고장 난 것을 가른다", () => {
  const text = (status: number) => `페이지가 오류 응답(HTTP ${status})을 돌려줘 검사하지 않았습니다.`;
  for (const s of [401, 403, 429, 503]) expect(classifyScanError(text(s))).toBe("refused");
  for (const s of [404, 410, 500, 502]) expect(classifyScanError(text(s))).toBe("httpError");
});
