// 같은 날 측정이 이미 있을 때 무엇을 할지. 시험: scripts/axial_parse.test.ts

type Al = { od: number | null; os: number | null };

// DB 가 real(float32)이라 23.66 이 23.659999 로 온다.
export const sameAl = (a: number | null, b: number) => a != null && Math.abs(a - b) < 0.005;

/**
 * save: 새 줄 · skip: 저장 안 함 · replace: 기존 줄을 이 값으로 · ask: 기존 값을 보여 주고 사람이 고름.
 * manual = 확인 버튼, replace = "기존 값 바꾸기" 버튼, auto = 자동 저장(dupMode 대로).
 */
export function dupAction(
  existing: Al | undefined,
  value: { od: number; os: number },
  how: "manual" | "auto" | "replace",
  dupMode: "skip" | "replace",
): "save" | "skip" | "replace" | "ask" {
  if (!existing) return "save";
  if (sameAl(existing.od, value.od) && sameAl(existing.os, value.os)) return "skip";
  if (how === "replace") return "replace";
  if (how === "auto") return dupMode;
  return "ask";
}
