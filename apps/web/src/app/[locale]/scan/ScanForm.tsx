"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { appFetch } from "@/lib/serviceStatus";
import { deletePreset, savePreset, type ScanPreset, type SaveState } from "@/lib/actions";
import { FormFeedback } from "@/components/FormFeedback";

export interface ScanFormLabels {
  label: string;
  placeholder: string;
  submit: string;
  submitting: string;
  advanced: string;
  target: string;
  targetHint: string;
  notes: string;
  notesPlaceholder: string;
  modeLegend: string;
  modeAuto: string;
  modeAutoDesc: string;
  modeManual: string;
  modeManualDesc: string;
  manualLabel: string;
  manualPlaceholder: string;
  autoPagesLabel: string;
  autoPagesMax: string; // "{max}"
  manualCount: string; // "{count} / {max}"
  manualOriginHint: string;
  manualOverLimit: string; // "{max}"
  manualVerifyHint: string; // "{verified}"
  manualHostMismatch: string; // "{host}"
  excludeTitle: string; // "{count}"
  excludeLabel: string;
  excludePlaceholder: string;
  excludeHint: string;
  presetTitle: string;
  presetLoadLabel: string;
  presetLoadPlaceholder: string;
  presetNamePlaceholder: string;
  presetSave: string;
  presetDelete: string;
  presetDeleteConfirm: string;
  presetOverwriteConfirm: string;
  manualEmptyHint: string;
  presetSaved: string;
  presetHint: string;
  /** 프리셋 저장 에러 코드 → 문구 (invalid/limit/failed) */
  presetErrors: Record<string, string>;
  presetNameRequired: string;
  /** 서버 에러 코드 → 번역 템플릿 ({limit} {count} {url} 플레이스홀더) */
  errors: Record<string, string>;
  /** concurrent 오류 옆 "진행 중인 검사 보기" */
  viewRunning: string;
}

/** 메시지 템플릿의 {key} 플레이스홀더를 모두 치환 (replace는 첫 항목만 바꿔 버그가 됐었음) */
function fill(template: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), template);
}

export function ScanForm({
  initialUrl,
  recentUrls = [],
  verifiedSize,
  unverifiedSize,
  verifiedHostnames,
  presets = [],
  labels,
}: {
  /** 딥링크(?url=) 프리필 — 서버가 sanitizePrefillUrl로 거른 값만 온다 */
  initialUrl?: string;
  /** 최근 검사한 URL — 입력 자동완성(datalist) */
  recentUrls?: string[];
  verifiedSize: number;
  unverifiedSize: number;
  verifiedHostnames: string[];
  /** 저장된 검사 옵션 프리셋 */
  presets?: ScanPreset[];
  labels: ScanFormLabels;
}) {
  const router = useRouter();
  const locale = useLocale();
  const [url, setUrl] = useState(initialUrl ?? "");
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [pagesText, setPagesText] = useState("");
  const [excludeText, setExcludeText] = useState("");
  // AAA는 고르지 않는다 — 카탈로그에 AAA 기준이 없어 A+AA로 검사되는데 보고서엔 AAA 목표로 찍혔다
  const [target, setTarget] = useState<"A" | "AA">("AA");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // concurrent 오류일 때 진행 중 검사 id — "진행 중인 검사 보기" 링크용
  const [errorScanId, setErrorScanId] = useState<string | null>(null);
  const [presetName, setPresetName] = useState("");
  const [presetNameMissing, setPresetNameMissing] = useState(false);
  // 직접 입력 목록의 문제 — 쓰는 동안에는 글로만 보이고, 검사를 시작하려 할 때 알린다
  const [pagesError, setPagesError] = useState<string | null>(null);
  const pagesRef = useRef<HTMLTextAreaElement>(null);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [saveState, saveAction] = useActionState<SaveState, FormData>(savePreset, {});

  const manualPages = useMemo(
    () =>
      pagesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    [pagesText],
  );

  // 자동 수집에서 제외할 URL/경로 패턴 (최대 30개, 서버 Zod와 동일)
  const excludePatterns = useMemo(
    () =>
      excludeText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30),
    [excludeText],
  );

  // 검사 주소의 호스트 (미입력·잘못된 URL이면 null)
  const rootHost = useMemo(() => {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return null;
    }
  }, [url]);

  // 입력한 URL의 도메인이 소유 확인된 도메인이면 더 큰 한도 적용
  const maxPages = useMemo(
    () => (rootHost && verifiedHostnames.includes(rootHost) ? verifiedSize : unverifiedSize),
    [rootHost, verifiedHostnames, verifiedSize, unverifiedSize],
  );

  // 자동 수집 시 검사할 페이지 수 — 미선택이면 min(한도, 15), 한도 변동 시 자동 클램프
  const [autoPagesChoice, setAutoPagesChoice] = useState<number | null>(null);
  const autoPages = Math.max(1, Math.min(autoPagesChoice ?? 15, maxPages));

  // 직접 입력 페이지 중 검사 주소와 호스트가 다르거나 URL이 아닌 줄 (서버도 거부하므로 폼에서 미리 알림)
  const invalidLines = useMemo(() => {
    if (mode !== "manual" || !rootHost) return [];
    return manualPages.filter((line) => {
      try {
        return new URL(line).hostname.toLowerCase() !== rootHost;
      } catch {
        return true;
      }
    });
  }, [mode, manualPages, rootHost]);

  // 현재 폼 상태를 프리셋 옵션으로 직렬화 (저장용)
  const currentOptions = useMemo(
    () => ({
      url: url || undefined,
      mode,
      conformanceTarget: target,
      pageCount: mode === "auto" ? autoPages : undefined,
      manualPages: mode === "manual" && manualPages.length > 0 ? manualPages : undefined,
      excludePatterns: mode === "auto" && excludePatterns.length > 0 ? excludePatterns : undefined,
      notes: notes.trim() || undefined,
    }),
    [url, mode, target, autoPages, manualPages, excludePatterns, notes],
  );

  // 프리셋 불러오기 — 폼 상태만 채우고 제출은 명시적 버튼(WCAG 3.2.2).
  // 작성 중인 값이 있으면 덮어쓰기 전에 확인 — 실수 선택으로 입력이 사라지는 것 방지
  function loadPreset(id: string) {
    const p = presets.find((x) => x.id === id);
    if (!p) {
      setSelectedPresetId(id);
      return;
    }
    const dirty = url.trim() !== "" || pagesText.trim() !== "" || excludeText.trim() !== "" || notes.trim() !== "";
    if (dirty && !window.confirm(labels.presetOverwriteConfirm)) return;
    setSelectedPresetId(id);
    const o = p.options;
    setUrl(o.url ?? "");
    setMode(o.mode ?? "auto");
    setTarget(o.conformanceTarget === "A" ? "A" : "AA"); // 예전 프리셋의 AAA는 AA로
    setAutoPagesChoice(o.pageCount ?? null);
    setPagesText(o.manualPages?.join("\n") ?? "");
    setExcludeText(o.excludePatterns?.join("\n") ?? "");
    setNotes(o.notes ?? "");
    setPresetName(p.name);
  }

  const overLimit = mode === "manual" && manualPages.length > maxPages;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const problem =
      mode !== "manual"
        ? null
        : manualPages.length === 0
          ? labels.manualEmptyHint
          : invalidLines.length > 0
            ? fill(labels.manualHostMismatch, { host: rootHost ?? "" })
            : overLimit
              ? fill(labels.manualOverLimit, { max: maxPages })
              : null;
    setPagesError(problem);
    if (problem) {
      pagesRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      // appFetch: 5xx·네트워크 실패 시 전역 장애 배너 신호 자동 발사.
      // ?lang= — 화면 언어를 서버에 알린다(보조기술 조합 기본값·오류 문구). 브라우저 Accept-Language는
      // 화면 언어와 다를 수 있다(영어 브라우저로 /ko를 보는 경우 등).
      const res = await appFetch(`/api/scans?lang=${locale}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          pages: mode === "manual" ? manualPages.slice(0, maxPages) : undefined,
          pageCount: mode === "auto" ? autoPages : undefined,
          scope: {
            conformanceTarget: target,
            notes: notes.trim() || undefined,
            excludePatterns: mode === "auto" && excludePatterns.length > 0 ? excludePatterns : undefined,
          },
        }),
      });
      const data = (await res.json()) as {
        id?: string;
        error?: string;
        code?: string;
        params?: Record<string, string | number>;
        scanId?: string;
      };
      if (!res.ok || !data.id) {
        // 코드가 있으면 로케일 번역 템플릿 사용, 없으면 서버 문자열 폴백
        const template = data.code ? labels.errors[data.code] : undefined;
        setError(template ? fill(template, data.params ?? {}) : (data.error ?? labels.errors.generic));
        // concurrent — 진행 중 검사로 바로 가는 링크를 함께 보여준다
        setErrorScanId(data.code === "concurrent" ? (data.scanId ?? null) : null);
        setSubmitting(false);
        return;
      }
      router.push(`/scans/${data.id}`);
    } catch {
      // fetch 자체가 실패(네트워크 단절·서버 도달 불가) — 배너 신호는 appFetch가 발사
      setError(labels.errors.network);
      setSubmitting(false);
    }
  }

  return (
    <>
      {/* 검사 옵션 프리셋 — 불러오기(select) + 이름 저장 + 삭제. 폼 밖에 둬 중첩 폼을 피한다.
          항상 기본 접힘 — 반복 사용자의 첫 시야는 URL 입력이어야 한다 (프리셋이 있으면 개수만 표시) */}
      <details className="mt-4 rounded border-[1.5px] border-[var(--color-line)] bg-[var(--color-paper-warm)] p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          {labels.presetTitle} {presets.length > 0 ? `(${presets.length})` : ""}
        </summary>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1">
            <label htmlFor="preset-load" className="mb-1 block text-sm font-semibold">
              {labels.presetLoadLabel}
            </label>
            <select
              id="preset-load"
              value={selectedPresetId}
              onChange={(e) => loadPreset(e.target.value)}
              className="w-full rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2 text-sm"
            >
              <option value="">{labels.presetLoadPlaceholder}</option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {selectedPresetId && (
            <form
              action={deletePreset}
              onSubmit={(e) => {
                // 파괴적 삭제 — 도메인 삭제와 같은 확인 단계
                if (!window.confirm(labels.presetDeleteConfirm)) e.preventDefault();
              }}
            >
              <input type="hidden" name="id" value={selectedPresetId} />
              <button
                type="submit"
                className="rounded border-[1.5px] border-[var(--color-line)] px-3 py-2 text-sm font-semibold hover:border-[var(--color-crit)] hover:text-[var(--color-crit)]"
              >
                {labels.presetDelete}
              </button>
            </form>
          )}
        </div>
        <form
          action={saveAction}
          onSubmit={(e) => {
            const missing = !presetName.trim();
            setPresetNameMissing(missing);
            if (missing) e.preventDefault();
          }}
          className="mt-2 flex flex-wrap items-center gap-2"
        >
          <label htmlFor="preset-name" className="sr-only">
            {labels.presetNamePlaceholder}
          </label>
          <input
            id="preset-name"
            name="name"
            type="text"
            maxLength={60}
            value={presetName}
            onChange={(e) => {
              setPresetName(e.target.value);
              setPresetNameMissing(false);
            }}
            aria-invalid={presetNameMissing || undefined}
            aria-describedby={presetNameMissing ? "preset-name-error" : undefined}
            placeholder={labels.presetNamePlaceholder}
            className="min-w-40 flex-1 rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2 text-sm"
          />
          <input type="hidden" name="options" value={JSON.stringify(currentOptions)} />
          <button
            type="submit"
            className="rounded border-[1.5px] border-[var(--color-seal)] px-3 py-2 text-sm font-semibold text-[var(--color-seal)] hover:bg-[var(--color-seal-tint)]"
          >
            {labels.presetSave}
          </button>
          {presetNameMissing ? (
            <span id="preset-name-error" role="alert" className="text-xs font-bold text-[var(--color-crit)]">
              {labels.presetNameRequired}
            </span>
          ) : (
            <FormFeedback state={saveState} okLabel={labels.presetSaved} errors={labels.presetErrors} fallback={labels.presetErrors.failed} />
          )}
        </form>
        <p className="mt-2 text-xs text-[var(--color-ink-faint)]">{labels.presetHint}</p>
      </details>

      <form onSubmit={onSubmit} className="mt-4">
        <label htmlFor="scan-url" className="mb-1 block text-sm font-semibold">
          {labels.label}
        </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="scan-url"
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={labels.placeholder}
          autoComplete="url"
          list={recentUrls.length > 0 ? "scan-url-recent" : undefined}
          aria-describedby={error ? "scan-url-error" : undefined}
          className="min-w-60 flex-1 rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2.5"
        />
        {recentUrls.length > 0 && (
          <datalist id="scan-url-recent">
            {recentUrls.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        )}
        <button
          type="submit"
          className="rounded border-[1.5px] border-[var(--color-seal)] bg-[var(--color-seal)] px-5 py-2.5 font-bold text-[var(--color-paper)] hover:bg-[var(--color-seal-deep)]"
        >
          {submitting ? labels.submitting : labels.submit}
        </button>
      </div>
      {error && (
        <p id="scan-url-error" role="alert" className="mt-2 text-sm font-medium text-[var(--color-crit)]">
          {error}
          {errorScanId && (
            <Link
              href={`/scans/${errorScanId}`}
              className="ml-2 font-bold text-[var(--color-seal)] underline underline-offset-2"
            >
              {labels.viewRunning}
            </Link>
          )}
        </p>
      )}

      {/* 표본 수집 방식 */}
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-semibold">{labels.modeLegend}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              { id: "auto", label: labels.modeAuto, desc: labels.modeAutoDesc },
              { id: "manual", label: labels.modeManual, desc: labels.modeManualDesc },
            ] as const
          ).map((opt) => (
            <label
              key={opt.id}
              className={`flex cursor-pointer items-start gap-2.5 rounded border-[1.5px] p-3 ${
                mode === opt.id ? "border-[var(--color-seal)] bg-[var(--color-seal-tint)]" : "border-[var(--color-line)]"
              }`}
            >
              <input
                type="radio"
                name="sample-mode"
                value={opt.id}
                checked={mode === opt.id}
                onChange={() => setMode(opt.id)}
                className="mt-1 h-4 w-4 accent-[var(--color-seal)]"
              />
              <span>
                <span className="block text-sm font-bold">{opt.label}</span>
                <span className="block text-xs text-[var(--color-ink-soft)]">{opt.desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {mode === "auto" && (
        <div className="mt-3">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <label htmlFor="auto-pages" className="text-sm font-semibold">
              {labels.autoPagesLabel}
            </label>
            <span className="text-xs font-bold tabular-nums text-[var(--color-ink-faint)]" aria-live="polite">
              {fill(labels.autoPagesMax, { max: maxPages })}
            </span>
          </div>
          <select
            id="auto-pages"
            value={autoPages}
            onChange={(e) => setAutoPagesChoice(Number(e.target.value))}
            className="w-full rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2 text-sm sm:w-40"
          >
            {Array.from({ length: maxPages }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>

          {/* 검사 제외 페이지 — 기본 닫힘 아코디언 */}
          <details className="mt-3 border-[1.5px] border-dashed border-[var(--color-line)] p-3">
            <summary className="cursor-pointer text-sm font-semibold">
              {fill(labels.excludeTitle, { count: excludePatterns.length })}
            </summary>
            <div className="mt-3">
              <label htmlFor="exclude-pages" className="mb-1 block text-sm font-semibold">
                {labels.excludeLabel}
              </label>
              <textarea
                id="exclude-pages"
                value={excludeText}
                onChange={(e) => setExcludeText(e.target.value)}
                rows={4}
                placeholder={labels.excludePlaceholder}
                aria-describedby="exclude-pages-hint"
                className="w-full rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2 font-mono text-sm"
              />
              <p id="exclude-pages-hint" className="mt-1 text-xs text-[var(--color-ink-faint)]">
                {labels.excludeHint}
              </p>
            </div>
          </details>
        </div>
      )}

      {mode === "manual" && (
        <div className="mt-3">
          <div className="mb-1 flex items-baseline justify-between">
            <label htmlFor="manual-pages" className="text-sm font-semibold">
              {labels.manualLabel}
            </label>
            <span
              className={`text-xs font-bold tabular-nums ${overLimit ? "text-[var(--color-crit)]" : "text-[var(--color-ink-faint)]"}`}
              aria-live="polite"
            >
              {fill(labels.manualCount, { count: manualPages.length, max: maxPages })}
            </span>
          </div>
          <textarea
            id="manual-pages"
            ref={pagesRef}
            value={pagesText}
            onChange={(e) => {
              setPagesText(e.target.value);
              setPagesError(null);
            }}
            aria-invalid={overLimit || invalidLines.length > 0 || pagesError !== null || undefined}
            rows={6}
            placeholder={labels.manualPlaceholder}
            aria-describedby={`manual-pages-hint${invalidLines.length > 0 ? " manual-pages-host-error" : ""}${overLimit ? " manual-pages-limit-error" : ""}`}
            className={`w-full rounded border-[1.5px] bg-[var(--color-paper)] px-3 py-2 font-mono text-sm ${
              overLimit || invalidLines.length > 0 ? "border-[var(--color-crit)]" : "border-[var(--color-ink)]"
            }`}
          />
          <p id="manual-pages-hint" className="mt-1 text-xs text-[var(--color-ink-faint)]">
            {labels.manualOriginHint}
          </p>
          <p role="alert" className="sr-only">
            {pagesError}
          </p>
          {/* 비어 있으면 무엇을 넣어야 하는지 미리 알린다 */}
          {manualPages.length === 0 && (
            <p className="mt-1.5 text-xs font-semibold text-[var(--color-ink-soft)]">{labels.manualEmptyHint}</p>
          )}
          {invalidLines.length > 0 && (
            <div
              id="manual-pages-host-error"
              className="mt-1.5 text-xs font-semibold text-[var(--color-crit)]"
            >
              <p>{fill(labels.manualHostMismatch, { host: rootHost ?? "" })}</p>
              <ul className="mt-1 list-disc pl-5 font-mono font-normal">
                {invalidLines.map((line) => (
                  <li key={line} className="break-all">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {overLimit && (
            <p id="manual-pages-limit-error" className="mt-1.5 text-xs font-semibold text-[var(--color-crit)]">
              {fill(labels.manualOverLimit, { max: maxPages })}
              {maxPages < verifiedSize && ` ${fill(labels.manualVerifyHint, { verified: verifiedSize })}`}
            </p>
          )}
        </div>
      )}

      {/* WCAG-EM 2.0 Step 1 — 평가 범위 (고급, 접기형) */}
      <details className="mt-3 border-[1.5px] border-dashed border-[var(--color-line)] p-3">
        <summary className="cursor-pointer text-sm font-semibold">{labels.advanced}</summary>
        <div className="mt-3 space-y-3">
          <div>
            <label htmlFor="scan-target" className="mb-1 block text-sm font-semibold">
              {labels.target}
            </label>
            <select
              id="scan-target"
              value={target}
              onChange={(e) => setTarget(e.target.value as "A" | "AA")}
              className="rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2 text-sm"
            >
              <option value="A">WCAG 2.2 A</option>
              <option value="AA">WCAG 2.2 AA</option>
            </select>
            <p className="mt-1 text-xs text-[var(--color-ink-faint)]">{labels.targetHint}</p>
          </div>
          <div>
            <label htmlFor="scan-notes" className="mb-1 block text-sm font-semibold">
              {labels.notes}
            </label>
            <textarea
              id="scan-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={2000}
              placeholder={labels.notesPlaceholder}
              className="w-full rounded border-[1.5px] border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </details>
      </form>
    </>
  );
}
