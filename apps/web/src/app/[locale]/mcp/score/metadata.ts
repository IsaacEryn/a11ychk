import type { Metadata } from "next";
import { SITE_NAME, socialMetadata } from "@/lib/seo/pageMetadata";
import { CONTENT, SCORE_GUIDE_PATH } from "./content";

/**
 * 수치 검사 안내의 메타데이터 — 주소를 받은 사람만 여는 페이지라 색인을 거부한다.
 *
 * publicMetadata를 쓰지 않는 까닭: 그쪽은 canonical·hreflang을 함께 내는데, 색인하지 말라면서 정본 주소를
 * 알리면 신호가 충돌한다(요금제·로그인과 같은 규칙). robots.txt로 막지도 않는다. 막으면 크롤러가 이 noindex를
 * 못 읽고, 공개 파일에 주소를 적는 셈이 된다.
 * 공유 카드는 채운다. 주소를 메신저로 건넬 때 뜨는 미리보기가 홈 제목이 아니라 이 페이지의 제목이어야 한다.
 */
export function scoreGuideMetadata(locale: string): Metadata {
  const c = CONTENT[locale === "en" ? "en" : "ko"];
  return {
    title: c.title,
    description: c.metaDescription,
    robots: { index: false },
    ...socialMetadata(locale, {
      title: `${c.title} — ${SITE_NAME}`,
      description: c.metaDescription,
      url: `/${locale}${SCORE_GUIDE_PATH}`,
    }),
  };
}
