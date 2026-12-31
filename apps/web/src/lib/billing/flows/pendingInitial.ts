import "server-only";
import { errorText } from "@/lib/billing/errorText";
import { reconcileDone } from "@/lib/billing/flows/renew";
import { iso } from "@/lib/billing/period";
import type { BillingDeps } from "@/lib/billing/types";

/** 콜백이 아직 처리 중일 수 있는 결제는 건드리지 않는다 — 토스 요청·조회 시간 제한(각 15초)을 합친 것보다 길게 */
const SETTLE_AFTER_MS = 60_000;
const LIMIT = 3;

/**
 * 결과를 모르는 첫 결제를 결제 관리 화면을 열 때 다시 조회한다 — 돈을 낸 사람이 다음 날 크론까지 기다리지 않게.
 * 승인(DONE)일 때만 확정한다: 없음·취소·실패는 아직 처리 중일 수 있고 되돌리기 어려워 크론의 대사에 맡긴다.
 * 크론·다른 창과 겹쳐도 구독은 하나만 생긴다(activateInitialPayment). 구독이 생겼으면 true, 오류는 기록하고 false.
 */
export async function settlePendingInitial(deps: BillingDeps, userId: string, livemode: boolean): Promise<boolean> {
  let settled = false;
  try {
    for (const p of await deps.store.listPendingInitialPayments(userId, livemode, iso(deps.now() - SETTLE_AFTER_MS), LIMIT)) {
      const found = await deps.toss.getPaymentByOrderId(p.order_id);
      if (found?.status === "DONE" && (await reconcileDone(deps, p, found)) === "paid") settled = true;
    }
  } catch (e) {
    await deps.log(`billing pending payment lookup failed for user ${userId}: ${errorText(e)}`);
  }
  return settled;
}
