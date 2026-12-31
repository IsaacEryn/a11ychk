"use client";

import type { MouseEvent, SyntheticEvent } from "react";
import { useLocale } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

const LOCALE_LABEL: Record<string, string> = { ko: "한국어", en: "English" };

/** 지금 주소의 쿼리·해시를 링크 주소에 옮긴다 — 새 탭으로 열어도 공유 보고서의 token 같은 값이 남게 */
function keepQuery(e: SyntheticEvent<HTMLAnchorElement>) {
  e.currentTarget.search = window.location.search;
  e.currentTarget.hash = window.location.hash;
}

/**
 * 다른 언어의 같은 화면으로 가는 링크. 값이 바뀌는 순간 이동하던 선택 상자는 키보드로 훑기만 해도 화면이 바뀌어 쓰지 않는다
 * (WCAG 3.2.2). 정적 화면을 유지하려고 쿼리는 렌더할 때가 아니라 누를 때 읽는다.
 */
export function LocaleSwitcher({ label }: { label: string }) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const go = (e: MouseEvent<HTMLAnchorElement>, to: (typeof routing.locales)[number]) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.replace(`${pathname}${window.location.search}${window.location.hash}`, { locale: to });
  };

  return (
    <span className="flex items-center gap-1.5 text-sm">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="10" />
        <path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20" />
      </svg>
      {routing.locales
        .filter((l) => l !== locale)
        .map((l) => (
          <Link
            key={l}
            href={pathname}
            locale={l}
            hrefLang={l}
            onFocus={keepQuery}
            onPointerDown={keepQuery}
            onClick={(e) => go(e, l)}
            className="rounded border-[1.5px] border-[var(--color-line)] bg-[var(--color-paper)] px-2 py-1 font-semibold hover:border-[var(--color-seal)]"
          >
            <span className="sr-only">{label}: </span>
            <span lang={l}>{LOCALE_LABEL[l] ?? l}</span>
          </Link>
        ))}
    </span>
  );
}
