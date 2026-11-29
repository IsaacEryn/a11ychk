/**
 * 게시 버전 — 빌드 시 esbuild가 package.json의 version을 주입한다(build 스크립트의
 * --define). 상수로 적어 두면 릴리스마다 갱신을 잊어 serverInfo와 수치 출력의 도구 버전이
 * 실제 배포본과 어긋난다. 주입이 없는 환경(타입체크·직접 실행)에서는 dev로 보고한다.
 */
declare const __PACKAGE_VERSION__: string | undefined;
export const VERSION = typeof __PACKAGE_VERSION__ === "string" ? __PACKAGE_VERSION__ : "dev";
