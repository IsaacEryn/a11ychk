/**
 * robots.txt 존중 — 도메인 소유 확인 없이 공개 페이지를 수집하는 서비스이므로
 * 크롤링 전 반드시 허용 여부를 확인한다.
 */
import { guardedFetch } from "./urlGuard";
import { readBodyText } from "../util/bodyText";

export interface RobotsRules {
  /** 그룹별 (Disallow/Allow) 규칙. 우리 UA에 가장 구체적으로 매칭된 그룹만 보관 */
  disallow: string[];
  allow: string[];
}

const OUR_AGENT = "a11ychk-bot";

const ROBOTS_MAX_BYTES = 500_000;
/** 한 그룹에서 읽는 규칙 수의 상한 — 후보 주소마다 모든 규칙과 견주므로 끝없이 늘어나지 않게 한다 */
const MAX_RULES = 5_000;

/** robots.txt 본문을 파싱해 우리 UA에 적용되는 규칙을 추출 */
export function parseRobots(body: string): RobotsRules {
  const groups: { agents: string[]; disallow: string[]; allow: string[] }[] = [];
  let current: { agents: string[]; disallow: string[]; allow: string[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (field === "user-agent") {
      if (!lastWasAgent || !current) {
        current = { agents: [], disallow: [], allow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (field === "disallow" && value && current.disallow.length < MAX_RULES) current.disallow.push(value);
      if (field === "allow" && value && current.allow.length < MAX_RULES) current.allow.push(value);
    }
  }

  // 우리 UA 전용 그룹 > 와일드카드 그룹
  const specific = groups.find((g) => g.agents.some((a) => OUR_AGENT.includes(a) || a.includes(OUR_AGENT)));
  const wildcard = groups.find((g) => g.agents.includes("*"));
  const chosen = specific ?? wildcard;
  return { disallow: chosen?.disallow ?? [], allow: chosen?.allow ?? [] };
}

/**
 * robots 패턴(* 와일드카드, 끝의 $ 앵커)이 경로에 맞으면 패턴 길이, 아니면 -1.
 * 정규식으로 옮기지 않는다 — robots.txt는 남이 쓴 글이라 `*`를 늘어놓으면 되짚기가 끝없이 길어진다.
 * 조각을 앞에서부터 가장 먼저 나오는 곳에 맞추면 되짚지 않아도 답이 같다.
 */
function matchLength(pattern: string, path: string): number {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  const first = parts[0]!;
  if (!path.startsWith(first)) return -1;
  if (parts.length === 1) return anchored && path !== first ? -1 : pattern.length;

  const last = anchored ? parts.pop()! : "";
  let pos = first.length;
  for (const part of parts.slice(1)) {
    const at = path.indexOf(part, pos);
    if (at === -1) return -1;
    pos = at + part.length;
  }
  return path.length - last.length >= pos && path.endsWith(last) ? pattern.length : -1;
}

/** 해당 경로가 크롤링 허용인지 판정 (가장 긴 매칭 규칙 우선, 동률이면 Allow 우선) */
export function isPathAllowed(rules: RobotsRules, path: string): boolean {
  let bestAllow = -1;
  let bestDisallow = -1;
  for (const p of rules.allow) bestAllow = Math.max(bestAllow, matchLength(p, path));
  for (const p of rules.disallow) bestDisallow = Math.max(bestDisallow, matchLength(p, path));
  return bestAllow >= bestDisallow;
}

/** origin의 robots.txt를 가져와 규칙 반환. 없거나 실패하면 전체 허용으로 간주 */
export async function fetchRobots(origin: string): Promise<RobotsRules> {
  try {
    const res = await guardedFetch(new URL("/robots.txt", origin).toString());
    if (!res.ok) return { disallow: [], allow: [] };
    return parseRobots(await readBodyText(res, ROBOTS_MAX_BYTES));
  } catch {
    return { disallow: [], allow: [] };
  }
}
