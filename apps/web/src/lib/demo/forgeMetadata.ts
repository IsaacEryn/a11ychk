import type { Metadata } from "next";

/** 재검사 데모 페이지 공통 — 색인 거부(robots.txt로는 막지 않는다: 검사기가 robots.txt를 따른다), 공유 카드 없음 */
export function forgeDemoMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: false } };
}
