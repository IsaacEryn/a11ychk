"use client";

import { useActionState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { issueIntegrationKey, type IssueKeyState } from "@/lib/actions";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

/**
 * 연동 키 발급 폼. 발급하면 원문을 한 번만 보여 준다(새로고침하면 사라진다).
 * 제출 버튼은 끄지 않는다 — 처리 중에는 문구만 바꾸고 중복 제출은 onSubmit에서 거른다.
 */
export function IssueKeyForm({ max }: { max: number }) {
  const t = useTranslations("mypage.integrations.issue");
  const [state, formAction, pending] = useActionState<IssueKeyState, FormData>(issueIntegrationKey, {});
  const { status: copyStatus, copy } = useCopyToClipboard(4000);
  const issuedRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // 발급 직후 결과 상자로 초점을 옮겨 키가 한 번만 보인다는 안내부터 읽히게 한다
  useEffect(() => {
    if (state.ok && state.key) {
      issuedRef.current?.focus();
      formRef.current?.reset();
    }
  }, [state]);

  const errorText =
    state.error === "limit"
      ? t("error.limit", { max })
      : state.error === "invalid"
        ? t("error.invalid")
        : state.error
          ? t("error.failed")
          : null;

  return (
    <>
      <form
        ref={formRef}
        action={formAction}
        onSubmit={(e) => {
          if (pending) e.preventDefault();
        }}
        className="mt-4"
        noValidate
      >
        <label htmlFor="integration-key-name" className="mb-1 block text-sm font-semibold">
          {t("nameLabel")}
        </label>
        <p id="integration-key-name-hint" className="mb-2 text-sm text-[var(--color-ink-soft)]">
          {t("nameHint")}
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            id="integration-key-name"
            name="name"
            type="text"
            maxLength={60}
            autoComplete="off"
            aria-describedby={errorText ? "integration-key-name-hint integration-key-error" : "integration-key-name-hint"}
            aria-invalid={state.error === "invalid" ? true : undefined}
            className="min-w-0 flex-1 rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2"
          />
          <button
            type="submit"
            className="rounded border-[1.5px] border-[var(--color-seal)] bg-[var(--color-seal)] px-4 py-2 font-semibold text-[var(--color-paper)] hover:bg-[var(--color-seal-deep)]"
          >
            {pending ? t("pending") : t("submit")}
          </button>
        </div>
        <div aria-live="polite">
          {errorText && (
            <p id="integration-key-error" className="mt-2 text-sm font-medium text-[var(--color-crit)]">
              {errorText}
            </p>
          )}
        </div>
      </form>

      {state.ok && state.key && (
        <div className="mt-6 border-[1.5px] border-[var(--color-seal)] p-4">
          <h3 ref={issuedRef} tabIndex={-1} className="font-bold">
            {t("issuedTitle", { name: state.name ?? "" })}
          </h3>
          <p className="mt-2 text-sm">{t("issuedBody")}</p>
          <label htmlFor="integration-key-value" className="mt-3 mb-1 block text-sm font-semibold">
            {t("keyLabel")}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="integration-key-value"
              type="text"
              readOnly
              value={state.key}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded border-[1.5px] border-[var(--color-ink)] bg-[var(--color-paper)] px-3 py-2 font-mono text-sm"
            />
            <button
              type="button"
              onClick={() => copy(state.key!)}
              className="rounded border-[1.5px] border-[var(--color-ink)] px-4 py-2 font-semibold hover:bg-[var(--color-seal-tint)]"
            >
              {t("copy")}
            </button>
          </div>
          <p role="status" className="mt-2 min-h-5 text-sm font-medium">
            {copyStatus === "copied" ? t("copied") : copyStatus === "failed" ? t("copyFailed") : ""}
          </p>
        </div>
      )}
    </>
  );
}
