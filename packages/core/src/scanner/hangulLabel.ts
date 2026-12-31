/**
 * label-content-name-mismatch(WCAG 2.5.3 · KWCAG 「레이블과 네임」)의 한글 보정.
 *
 * axe 4.14는 보이는 레이블과 접근 가능한 이름을 단어 단위로 맞춰 본다. 영어에서는 "Sign"과 "Signature"를
 * 가르는 좋은 기준이지만, 한국어는 조사·어미·합성어가 띄어쓰기 없이 붙어서 보이는 글자가 「검색」이고
 * 이름이 「검색하기」인 정상 버튼까지 위반이 된다. 지침이 요구하는 것은 이름이 보이는 글자를 포함하는
 * 것이므로, axe가 위반으로 본 것 가운데 한글이 든 것만 다시 본다.
 *
 * - 이름이 레이블을 그대로 포함하면 통과. 단, 맞닿은 두 글자가 모두 한글이 아니면(EN / English) 단어가
 *   잘린 것이라 포함으로 치지 않는다.
 * - 띄어쓰기를 지워야 포함되면(자주 묻는 질문 / 자주묻는질문) 확인 필요.
 * - 그 밖에는 axe의 판정(위반)을 그대로 둔다.
 *
 * 두 실행 환경이 같은 보정을 쓴다: 서버(웹·Action·MCP)는 아래 문자열을, 문자열을 평가할 수 없는 크롬
 * 확장은 patchHangulLabelInName 함수를 axe 주입 직후에 돌린다. collectSignature.ts와 같은 이유로 문자열을
 * 함수의 toString()으로 만들지 않는다. 한쪽을 고치면 다른 쪽도 고칠 것 — tests/hangulLabel.test.ts가 견준다.
 */

/** 크롬 확장용 — 소스가 직렬화돼 페이지에서 돌므로 자기 완결이어야 한다 */
export function patchHangulLabelInName(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const axe = (window as any).axe;
    const check = axe._audit.checks["label-content-name-mismatch"];
    if (!check || check.a11ychkHangul) return;
    const original = check.evaluate;
    check.a11ychkHangul = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    check.evaluate = function (this: unknown, node: any, options: any, virtualNode: any) {
      // eslint-disable-next-line prefer-rest-params
      const result = original.apply(this, arguments);
      if (result !== false) return result;
      const normalize = (text: string) => {
        let t = text.normalize("NFKC").toLowerCase();
        for (let prev = ""; prev !== t; ) {
          prev = t;
          t = t.replace(/\([^()]*\)/g, "");
        }
        return t.replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
      };
      const hangul = /\p{Script=Hangul}/u;
      const contains = (name: string, label: string) => {
        for (let at = name.indexOf(label); at >= 0; at = name.indexOf(label, at + 1)) {
          const before = name.charAt(at - 1).trim();
          const after = name.charAt(at + label.length).trim();
          if (
            (!before || hangul.test(before) || hangul.test(label.charAt(0))) &&
            (!after || hangul.test(after) || hangul.test(label.charAt(label.length - 1)))
          )
            return true;
        }
        return false;
      };
      const text = axe.commons.text;
      const label = normalize(
        text.visibleVirtual(virtualNode, false, false, {
          ignoreIconLigature: true,
          pixelThreshold: options?.pixelThreshold,
          occurrenceThreshold: options?.occurrenceThreshold,
        }),
      );
      const name = normalize(text.accessibleText(node));
      if (!label || !hangul.test(label + name)) return false;
      if (contains(name, label)) return true;
      return contains(name.replace(/ /g, ""), label.replace(/ /g, "")) ? undefined : false;
    };
  } catch {
    /* axe 내부 구조가 다르면 axe의 판정을 그대로 쓴다 */
  }
}

/** 서버용 — 위 함수와 같은 내용 */
export const HANGUL_LABEL_SCRIPT = String.raw`(function () {
  try {
    var axe = window.axe;
    var check = axe._audit.checks["label-content-name-mismatch"];
    if (!check || check.a11ychkHangul) return;
    var original = check.evaluate;
    check.a11ychkHangul = true;
    check.evaluate = function (node, options, virtualNode) {
      var result = original.apply(this, arguments);
      if (result !== false) return result;
      var normalize = function (text) {
        var t = text.normalize("NFKC").toLowerCase();
        for (var prev = ""; prev !== t; ) {
          prev = t;
          t = t.replace(/\([^()]*\)/g, "");
        }
        return t.replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
      };
      var hangul = /\p{Script=Hangul}/u;
      var contains = function (name, label) {
        for (var at = name.indexOf(label); at >= 0; at = name.indexOf(label, at + 1)) {
          var before = name.charAt(at - 1).trim();
          var after = name.charAt(at + label.length).trim();
          if (
            (!before || hangul.test(before) || hangul.test(label.charAt(0))) &&
            (!after || hangul.test(after) || hangul.test(label.charAt(label.length - 1)))
          )
            return true;
        }
        return false;
      };
      var text = axe.commons.text;
      var label = normalize(
        text.visibleVirtual(virtualNode, false, false, {
          ignoreIconLigature: true,
          pixelThreshold: options && options.pixelThreshold,
          occurrenceThreshold: options && options.occurrenceThreshold,
        }),
      );
      var name = normalize(text.accessibleText(node));
      if (!label || !hangul.test(label + name)) return false;
      if (contains(name, label)) return true;
      return contains(name.replace(/ /g, ""), label.replace(/ /g, "")) ? undefined : false;
    };
  } catch (e) {}
})()`;
