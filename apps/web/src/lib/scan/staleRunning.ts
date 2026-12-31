import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 실행 시작(started_at) 후 이 시간이 지나도 running이면 함수 타임아웃·인스턴스 회수로 죽은 것이다
 * (maxDuration 300s + 여유).
 */
export const STALE_RUNNING_MINUTES = 10;

const STALE_RUNNING_ERROR =
  "검사가 제한 시간 내 완료되지 않아 자동 중단되었습니다. 페이지가 많은 사이트일 수 있어요. 다시 시도해 주세요.";

/**
 * 1차 회수 때 error에 남기는 재시도 마커.
 * 서버리스 콜드스타트에서 러너가 간헐적으로 즉사하는 사례(2026-07-22 새벽 정기검사 등)가
 * 확인되어, 첫 번째 회수는 실패 처리 대신 재큐잉으로 1회 자동 재시도한다.
 * 마커는 성공 시 runScan이 error: null로 지우고, 같은 검사가 또 멈추면(마커 존재) 그때 실패로
 * 확정한다. 별도 컬럼 없이 error 필드로 추적(마이그레이션 불요).
 */
const RETRY_MARKER = "auto-retry:1";

/**
 * running에 멈춘 검사를 모두 회수한다. 처음이면 대기열로 되돌리고, 두 번째면 실패로 확정한다.
 *
 * 누구의 검사인지 가리지 않는다. 동시 실행 수는 전체가 함께 쓰므로 한 사람의 멈춘 검사가 남의 대기열을
 * 막는데, 주인이 다시 접속할 때까지 기다리면 그동안 아무 검사도 시작하지 못한다.
 * @returns 회수한 검사 수
 */
export async function reclaimStaleRunning(admin: SupabaseClient): Promise<number> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - STALE_RUNNING_MINUTES * 60_000).toISOString();
  // started_at 없으면 created_at 폴백(구형 행 방어)
  const stale = `started_at.lt.${cutoff},and(started_at.is.null,created_at.lt.${cutoff})`;

  const { data: dead } = await admin
    .from("scans")
    .update({ status: "failed", error: STALE_RUNNING_ERROR, finished_at: now.toISOString() })
    .eq("status", "running")
    .eq("error", RETRY_MARKER)
    .or(stale)
    .select("id")
    .then((r) => r, () => ({ data: null }));

  // started_at에 되돌린 시각을 남긴다 — 대기 시간을 만든 시각부터 재면 되돌리자마자 대기 초과로 취소된다.
  // 드레인이 claim하면서 실행 시작 시각으로 덮어쓴다.
  const { data: retried } = await admin
    .from("scans")
    .update({ status: "queued", started_at: now.toISOString(), error: RETRY_MARKER })
    .eq("status", "running")
    .or(`error.is.null,error.neq.${RETRY_MARKER}`)
    .or(stale)
    .select("id")
    .then((r) => r, () => ({ data: null }));

  return (dead?.length ?? 0) + (retried?.length ?? 0);
}
