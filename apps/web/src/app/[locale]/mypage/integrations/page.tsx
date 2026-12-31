import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { MAX_ACTIVE_INTEGRATION_KEYS } from "@/lib/integration/limits";
import { IssueKeyForm } from "./IssueKeyForm";
import { KeyList, type KeyRow } from "./KeyList";

const DOCS_URL = "https://github.com/IsaacEryn/a11ychk/blob/main/docs/integration-api.md";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "mypage.integrations" });
  return { title: t("title"), robots: { index: false } };
}

/**
 * 연동 키 관리 — 외부 앱(/api/v1)용 키 발급·목록·폐기. 로그인 필수.
 * 목록은 사용자 세션(RLS — 자기 행, 0042 컬럼 grant라 key_hash는 읽지 않는다)으로 읽는다.
 */
export default async function IntegrationKeysPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("mypage.integrations");
  const format = await getFormatter();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/mypage/integrations`)}`);

  // 0042 미적용 환경은 빈 목록(발급은 "failed"로 알린다)
  const { data } = await supabase
    .from("integration_keys")
    .select("id, name, key_prefix, created_at, last_used_at, revoked_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });
  const dateTime = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const rows: KeyRow[] = (data ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    prefix: r.key_prefix as string,
    created: date(r.created_at as string),
    lastUsed: r.last_used_at ? dateTime(r.last_used_at as string) : null,
    revoked: r.revoked_at ? date(r.revoked_at as string) : null,
  }));

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-sm">
        <Link href="/mypage" className="font-semibold text-[var(--color-seal)] underline underline-offset-2">
          {t("backToMypage")}
        </Link>
      </p>
      <h1 className="mt-4 font-display text-3xl font-bold">{t("title")}</h1>
      <p className="mt-4 max-w-2xl text-[var(--color-ink-soft)]">{t("intro")}</p>
      <p className="mt-2 text-sm">
        <a
          href={DOCS_URL}
          className="font-semibold text-[var(--color-seal)] underline underline-offset-2"
          rel="noopener noreferrer"
        >
          {t("docsLink")}
        </a>
      </p>

      <section aria-labelledby="issue-heading" className="doc-card mt-8 p-6">
        <h2 id="issue-heading" className="font-display text-xl font-bold">
          {t("issue.title")}
        </h2>
        <IssueKeyForm max={MAX_ACTIVE_INTEGRATION_KEYS} />
      </section>

      <section aria-labelledby="keys-heading" className="mt-10">
        <h2 id="keys-heading" className="font-display text-2xl font-bold">
          {t("list.title")}
        </h2>
        <KeyList rows={rows} />
      </section>
    </div>
  );
}
