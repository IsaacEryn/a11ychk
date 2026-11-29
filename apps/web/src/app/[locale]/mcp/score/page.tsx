import { setRequestLocale } from "next-intl/server";
import { CopyBlock } from "./CopyBlock";
import { CONTENT, type Block, type CopyLabels } from "./content";
import { Inline } from "./Inline";
import { scoreGuideMetadata } from "./metadata";

/**
 * 수치 검사 안내 — @a11ychk/mcp의 수치 도구(score_pages·score_dir·score 명령)로 화면을 재는 방법.
 *
 * 주소를 받은 사람만 여는 페이지다. 사이트맵(app/sitemap.ts)·사람이 읽는 사이트맵·헤더·푸터 어디에도
 * 링크하지 않고 색인도 거부한다(metadata.ts). 다른 곳에서 이 주소를 적으면 tests/scoreGuidePage.test.ts가 막는다.
 * 요청 정보와 DB를 읽지 않아 빌드 때 HTML로 만들어진다(cspPolicy.mjs의 STATIC_PAGE_PATHS에 등록).
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return scoreGuideMetadata(locale);
}

const TEXT = "leading-relaxed text-[var(--color-ink-soft)]";
const CELL = "py-2.5 pr-4 align-top [overflow-wrap:anywhere]";

function Blocks({ blocks, copy }: { blocks: Block[]; copy: CopyLabels }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "p") {
          return (
            <p key={i} className={`mt-3 ${TEXT}`}>
              <Inline text={b.text} />
            </p>
          );
        }
        if (b.type === "list") {
          return (
            <ul key={i} className={`mt-3 list-disc space-y-2.5 pl-5 ${TEXT}`}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Inline text={item} />
                </li>
              ))}
            </ul>
          );
        }
        if (b.type === "code") {
          if (b.copy) return <CopyBlock key={i} label={b.label} code={b.code} labels={copy} />;
          // 출력 예시는 줄 모양을 지켜야 읽힌다. 접지 않고 가로로 넘기되 키보드로 밀어 볼 수 있게 초점을 받는다
          return (
            <div key={i} className="mt-3">
              <p className="text-xs font-semibold text-[var(--color-ink-soft)]">{b.label}</p>
              <pre
                tabIndex={0}
                className="mt-1.5 overflow-x-auto rounded border-[1.5px] border-[var(--color-line)] bg-[var(--color-paper-warm)] p-3 text-sm leading-normal"
              >
                <code>{b.code}</code>
              </pre>
            </div>
          );
        }
        // 두 칸짜리 표라 좁은 화면에서도 칸 안에서 줄을 바꿔 가로 스크롤 없이 보인다
        return (
          <table key={i} className="mt-4 w-full border-collapse border-y-[1.5px] border-[var(--color-ink)] text-sm">
            <caption className="sr-only">{b.caption}</caption>
            <thead>
              <tr className="border-b-[1.5px] border-[var(--color-ink)] text-left">
                {b.head.map((h, j) => (
                  <th key={j} scope="col" className={`${CELL} font-bold ${j === 0 ? "w-2/5" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, r) => (
                <tr key={r} className="border-b border-[var(--color-line)] last:border-b-0">
                  {row.map((cell, j) =>
                    j === 0 ? (
                      <th key={j} scope="row" className={`${CELL} text-left font-semibold`}>
                        <Inline text={cell} />
                      </th>
                    ) : (
                      <td key={j} className={`${CELL} text-[var(--color-ink-soft)]`}>
                        <Inline text={cell} />
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </>
  );
}

export default async function ScoreGuidePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = CONTENT[locale === "en" ? "en" : "ko"];

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-bold">{c.title}</h1>
      <p className={`mt-4 ${TEXT}`}>
        <Inline text={c.lead} />
      </p>
      {c.sections.map((s) => (
        <section key={s.id} className="mt-10">
          <h2 id={s.id} className="font-display text-xl font-bold">
            {s.heading}
          </h2>
          <Blocks blocks={s.blocks} copy={c.copy} />
          {s.subsections?.map((sub) => (
            <section key={sub.id} className="mt-6">
              <h3 id={sub.id} className="font-display text-lg font-bold">
                {sub.heading}
              </h3>
              <Blocks blocks={sub.blocks} copy={c.copy} />
            </section>
          ))}
        </section>
      ))}
    </div>
  );
}
