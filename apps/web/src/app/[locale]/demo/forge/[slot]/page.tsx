import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { setRequestLocale } from "next-intl/server";
import { isFixed, isValidSlot } from "@/lib/demo/forgeSlots";
import { forgeDemoMetadata } from "@/lib/demo/forgeMetadata";

/**
 * 재검사 데모 대상 페이지 — 심사자가 이 URL을 검사하고, 제어 페이지에서 "고침"을 누른 뒤 같은 URL을 다시 검사한다.
 * URL은 상태와 무관하게 같고(쿼리·슬래시 없음) 본문만 달라진다. 이 페이지는 아무것도 쓰지 않는다.
 *
 * 오류 상태는 검사기가 실제로 보고하는 위반 네 가지다: 대체 텍스트 없는 이미지(image-alt), 레이블 없는 입력(label),
 * 낮은 글자 대비(color-contrast), 이름 없는 링크(link-name). 고침 상태는 같은 레이아웃에서 이 넷만 고친 것이다.
 * 카드는 테마와 무관하게 밝은 바탕·고정 색을 쓴다 — 다크 모드에서 대비 위반이 사라지지 않게.
 */
export const metadata = forgeDemoMetadata("Forge demo page");

export default async function ForgeDemoTargetPage({ params }: { params: Promise<{ locale: string; slot: string }> }) {
  const { locale, slot } = await params;
  setRequestLocale(locale);
  if (locale !== "en" || !isValidSlot(slot)) notFound();
  await connection(); // 요청마다 렌더 — 정적·캐시된 HTML이 옛 상태를 돌려주면 안 된다
  const fixed = await isFixed(slot);

  // 오류 상태에서는 속성 자체를 빼야 한다(alt=""는 장식 이미지로 통과한다) — 스프레드로 넘겨 lint도 의도를 안다
  const imgAlt = fixed ? { alt: "A11y Check logo" } : {};
  const inputLabel = "Email address for the report";
  const linkLabel = fixed ? { "aria-label": "Read the accessibility guide" } : {};

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10">
      <h1 className="font-display text-3xl font-extrabold">Forge demo page</h1>
      <p className="mt-3 text-[var(--color-ink-soft)]">
        This page exists to demonstrate a rescan. It has four known accessibility problems until its fixes are applied.
      </p>
      <p className="mt-2 text-sm text-[var(--color-ink-soft)]">Current state: {fixed ? "fixed" : "broken"}</p>

      <section aria-labelledby="sample-heading" className="mt-8 rounded border-[1.5px] border-[#1c2422] bg-white p-6 text-[#1c2422]">
        <h2 id="sample-heading" className="text-xl font-bold">
          Sample signup card
        </h2>

        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src="/icon.svg" width={64} height={64} className="mt-4 h-16 w-16" {...imgAlt} />

        <div className="mt-4">
          {fixed ? (
            <label htmlFor="demo-email" className="block text-sm font-semibold">
              {inputLabel}
            </label>
          ) : (
            <span className="block text-sm font-semibold">{inputLabel}</span>
          )}
          <input
            id="demo-email"
            type="text"
            autoComplete="off"
            className="mt-1 w-full rounded border-[1.5px] border-[#1c2422] bg-white px-3 py-2"
          />
        </div>

        <p className={`mt-4 text-base ${fixed ? "text-[#4a4a4a]" : "text-[#b3b3b3]"}`}>
          We only use your address to send the scan report once.
        </p>

        <Link href="/en/accessibility" className="mt-4 inline-flex h-10 w-10 items-center justify-center rounded border-[1.5px] border-[#1c2422]" {...linkLabel}>
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#1c2422" strokeWidth="2">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </Link>
      </section>
    </div>
  );
}
