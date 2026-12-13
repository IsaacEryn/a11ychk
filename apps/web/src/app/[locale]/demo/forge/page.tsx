import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { setRequestLocale } from "next-intl/server";
import { newSlot } from "@/lib/demo/forgeSlots";
import { forgeDemoMetadata } from "@/lib/demo/forgeMetadata";

/**
 * 재검사 데모 진입 — 새 슬롯을 만들어 그 슬롯의 제어 페이지로 보낸다. 슬롯은 URL에만 있어 새로 고쳐도 같은 슬롯이
 * 유지되고, 이 요청은 아무것도 저장하지 않는다(상태는 제어 페이지에서 버튼을 눌러야 생긴다).
 */
export const metadata = forgeDemoMetadata("Forge demo");

export default async function ForgeDemoEntryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (locale !== "en") notFound();
  await connection(); // 정적으로 구워지면 모든 사람이 같은 슬롯을 받는다
  redirect(`/en/demo/forge/${newSlot()}/control`);
}
