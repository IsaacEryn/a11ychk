import { notFound } from "next/navigation";
import { connection } from "next/server";
import { setRequestLocale } from "next-intl/server";
import { demoUrl, isFixed, isValidSlot } from "@/lib/demo/forgeSlots";
import { forgeDemoMetadata } from "@/lib/demo/forgeMetadata";
import { ForgeControls } from "./ForgeControls";

/** 재검사 데모 제어 페이지 — 대상 URL을 보여 주고 "고침"·"되돌리기"를 저장한다. 이 페이지의 GET은 쓰지 않는다. */
export const metadata = forgeDemoMetadata("Forge demo controls");

export default async function ForgeDemoControlPage({ params }: { params: Promise<{ locale: string; slot: string }> }) {
  const { locale, slot } = await params;
  setRequestLocale(locale);
  if (locale !== "en" || !isValidSlot(slot)) notFound();
  await connection();
  const fixed = await isFixed(slot);
  const target = demoUrl(slot);

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10">
      <h1 className="font-display text-3xl font-extrabold">Forge demo controls</h1>
      <p className="mt-3 text-[var(--color-ink-soft)]">
        This is your own demo page. Scan the URL below, create the Jira issues, then press Apply fixes and scan the same URL again. Other
        visitors have their own pages and cannot change this one.
      </p>

      <h2 className="mt-8 text-xl font-bold">Your scan URL</h2>
      <p className="mt-2">
        <code className="block rounded border-[1.5px] border-[var(--color-line)] bg-[var(--color-paper-warm)] px-3 py-2 text-sm [overflow-wrap:anywhere] select-all">
          {target}
        </code>
      </p>
      <p className="mt-2 text-sm text-[var(--color-ink-soft)]">
        The URL stays the same in both states. Bookmark this controls page to come back to it.
      </p>

      <h2 className="mt-8 text-xl font-bold">State</h2>
      <ForgeControls slot={slot} initialFixed={fixed} />

      <p className="mt-6 text-sm text-[var(--color-ink-soft)]">
        The fixed state is kept for 24 hours after you apply it, then the page goes back to broken. <a href={`/en/demo/forge/${slot}`} className="font-medium text-[var(--color-seal)] underline">Open the demo page</a> to look at it.
      </p>
    </div>
  );
}
