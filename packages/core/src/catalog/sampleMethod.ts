/**
 * 표본 방법 문장 — 구조화 값(SampleMethodSpec)에서 언어별 문장을 만든다.
 *
 * 한국어 문장은 예전 buildSample·runScan이 만들던 것과 글자 하나 다르지 않아야 한다
 * (저장된 옛 검사와 한국어 사용자 출력이 바뀌지 않게 — 시험이 고정한다).
 * 옛 검사(scans.summary.sample에 methodSpec이 없음)는 localizeSampleSummaryMethod가
 * 한국어 문장과 표본 수로 구조화 값을 되살려 영어 문장을 만든다.
 *
 * 순수 함수 — 클라이언트 안전 엔트리(@a11ychk/core/catalog)에서 내보낸다.
 */
import type { RepeatingCluster, SampleMethodSpec, SampleSummary } from "../types";

/** 영어 수 표기 — 1이면 단수 */
function pages(n: number, adjective = ""): string {
  return `${n} ${adjective}${n === 1 ? "page" : "pages"}`;
}

function clusterNote(clusters: RepeatingCluster[] | undefined, locale: string): string {
  if (!clusters || clusters.length === 0) return "";
  const list = clusters.map((c) => `${c.templateKey} ${c.sampled}/${c.total}`).join(", ");
  return locale === "en"
    ? ` — ${clusters.length} repeating content ${clusters.length === 1 ? "type" : "types"} (${list})`
    : ` — 반복 콘텐츠 ${clusters.length}종(${list})`;
}

/** 표본 방법 문장. locale이 en이 아니면 한국어(저장·기존 출력과 같은 문장). */
export function formatSampleMethod(spec: SampleMethodSpec, locale: string): string {
  const en = locale === "en";
  switch (spec.kind) {
    case "crawl": {
      const note = clusterNote(spec.clusters, locale);
      if (spec.random > 0) {
        return en
          ? `${pages(spec.structured, "structured ")} (common pages and one representative per page type, plus repeating content in proportion to the cap) + ${pages(spec.random, "random ")} (seeded random selection from all candidates, WCAG-EM 2.0 Step 3.2 — 10% of the structured sample)${note}`
          : `구조 표본 ${spec.structured}개(공통 페이지·유형별 대표 + 반복 콘텐츠 한도 비례) + 무작위 표본 ${spec.random}개(전체 후보에서 시드 기반 무작위 선정, WCAG-EM 2.0 Step 3.2 — 구조 표본의 10%)${note}`;
      }
      return en
        ? `${pages(spec.structured, "structured ")} (too few candidates for a random sample)${note}`
        : `구조 표본 ${spec.structured}개(후보가 적어 무작위 표본 없음)${note}`;
    }
    case "manual": {
      if (en) {
        return (
          `${pages(spec.count)} entered by the evaluator (WCAG-EM 2.0 Step 3.1 structured sample)` +
          (spec.robotsSkipped > 0 ? ` — ${spec.robotsSkipped} excluded because robots.txt disallows ${spec.robotsSkipped === 1 ? "it" : "them"}` : "")
        );
      }
      return (
        `점검자 직접 입력 표본 ${spec.count}개 (WCAG-EM 2.0 Step 3.1 구조 표본)` +
        (spec.robotsSkipped > 0 ? ` — robots.txt가 허용하지 않은 ${spec.robotsSkipped}개 제외` : "")
      );
    }
    case "timeout":
      return en
        ? "Page collection took too long, so only the root page was scanned (partial result)."
        : "페이지 수집이 지연되어 루트 페이지만 검사했습니다(부분 결과).";
  }
}

const HANGUL = /[ㄱ-ㆎ가-힣]/;

/** 옛 한국어 표본 방법 문장 + 저장된 표본 수에서 구조화 값을 되살린다. 알 수 없으면 null. */
export function specFromLegacySample(
  sample: Pick<SampleSummary, "method" | "structuredCount" | "randomCount" | "repeatingClusters">,
): SampleMethodSpec | null {
  const method = sample.method ?? "";
  if (method.startsWith("페이지 수집이 지연")) return { kind: "timeout" };
  const manual = /^점검자 직접 입력 표본 (\d+)개/.exec(method);
  if (manual) {
    const skipped = /robots\.txt가 허용하지 않은 (\d+)개 제외/.exec(method);
    return { kind: "manual", count: Number(manual[1]), robotsSkipped: skipped ? Number(skipped[1]) : 0 };
  }
  if (method.startsWith("구조 표본")) {
    return {
      kind: "crawl",
      structured: sample.structuredCount,
      random: sample.randomCount,
      ...(sample.repeatingClusters && sample.repeatingClusters.length > 0 ? { clusters: sample.repeatingClusters } : {}),
    };
  }
  return null;
}

/**
 * 저장된 표본 요약의 방법 문장을 보여 줄 언어로.
 * ko: 저장된 문장 그대로. en: methodSpec(없으면 옛 문장에서 되살린 값)으로 만든 영어 문장,
 * 그것도 안 되면 표본 수만 적은 영어 문장 — 영어 경로에 한글을 내보내지 않는다.
 */
export function localizeSampleSummaryMethod(
  sample: Pick<SampleSummary, "method" | "structuredCount" | "randomCount" | "repeatingClusters" | "methodSpec">,
  locale: string,
): string {
  if (locale !== "en") return sample.method;
  if (sample.method && !HANGUL.test(sample.method)) return sample.method;
  const spec = sample.methodSpec ?? specFromLegacySample(sample);
  if (spec) return formatSampleMethod(spec, "en");
  return `${pages(sample.structuredCount, "structured ")} + ${pages(sample.randomCount, "random ")}`;
}
