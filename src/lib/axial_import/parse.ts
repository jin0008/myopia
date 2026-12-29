// 안축장 결과지 텍스트(PDF 글자층이나 OCR 결과)에서 병록번호·검사일·양안 안축장을 뽑는다.
// 장비별 좌표가 아니라 라벨 글자로 찾는다 - 샘플 없이 흔한 장비를 한 규칙으로 덮기 위해.
// ponytail: 라벨 규칙 하나. 실제 결과지가 이 규칙을 벗어나면 scripts/axial_parse.test.ts 에
// 그 텍스트를 넣고 규칙을 넓힌다.
// 이 파일은 다른 모듈을 가져오지 않는다(node 로 바로 시험하기 위해).

export type AxialReport = {
  regNo: string | null;
  /** YYYY-MM-DD. 모호하면(03/04/2026) null - 파일 날짜로 대신한다. */
  date: string | null;
  od: number | null;
  os: number | null;
};

const AL_RANGE = [15, 40] as const; // 백엔드 measurement 검증과 같다

// 한 줄 안의 토큰(OCR 이 OD 를 0D 로 읽기도 한다):
// 1 안축장 라벨 | 2 다른 측정 라벨(여기서 값 읽기를 멈춤) | 3 우안 | 4 좌안 | 5 홑글자 R | 6 홑글자 L | 7 숫자
// 홑글자 R·L 은 안축장 줄 안에서만 눈으로 본다 - 다른 줄의 "R: 7.85"(각막 곡률) 같은 데 끌려가지 않게.
// 숫자 뒤에 [.,/-]숫자 가 붙으면 날짜(20.12.2026)의 일부라 뺀다.
const TOKEN =
  /(\bAL\b|\bAxial\s*Length\b|안축장)|\b(ACD|AQD|LT|WTW|CCT|K1|K2|SD|SNR|SE|TK1|TK2|CW)\b|(\b[O0]D\b|\bRight\b|우안)|(\b[O0]S\b|\bLeft\b|좌안)|(\bR\b)|(\bL\b)|((?<![\d.,/-])\d{2}[.,]\d{1,3}(?!\d|[.,/-]\d))/gi;
const HAS_AL = /\bAL\b|\bAxial\s*Length\b|안축장/i;
// 라벨 아래 줄의 값(Topcon MYAH 한글판: "AL (mm) | AL (mm)" 다음 줄에 "24.10 mm (0.01) | 24.30 mm (0.02)").
// 아래 줄은 "mm" 가 붙은 숫자만 받는다 - 그래프 눈금(26.00) 같은 데 끌려가지 않게.
const MM_VALUE = /(?<![\d.,/-])(\d{2}[.,]\d{1,3})\s*mm\b/gi;

export function parseAxialReport(text: string): AxialReport | null {
  const lines = text.split(/\r?\n/);
  if (!lines.some((l) => HAS_AL.test(l))) return null;

  let od: number | null = null;
  let os: number | null = null;
  // "Right eye OD" 같은 구역 머리말이 정한 눈. "OD right  OS left" 처럼 둘 다면 칸 순서로.
  let sectionEye: "od" | "os" | null = null;
  // 바로 앞 줄이 값 없는 안축장 라벨 줄이었나
  let labelAbove = false;

  for (const line of lines) {
    if (!line.trim()) continue; // OCR 은 구역 사이에 빈 줄을 넣는다 - 라벨과 값 사이여도 이어 본다
    const tokens = [...line.matchAll(TOKEN)];
    if (!HAS_AL.test(line)) {
      if (labelAbove) {
        // 칸 순서대로 우안·좌안(결과지는 왼쪽 칸이 우안)
        for (const m of line.matchAll(MM_VALUE)) {
          const v = Number(m[1].replace(",", "."));
          if (v < AL_RANGE[0] || v > AL_RANGE[1]) continue;
          if (od == null) od = v;
          else if (os == null) os = v;
        }
        labelAbove = false;
      }
      // 홑글자 R·L(5·6)은 머리말로 치지 않는다.
      const eyes = new Set(tokens.flatMap((t) => (t[3] ? ["od"] : t[4] ? ["os"] : [])));
      if (eyes.size === 1) sectionEye = [...eyes][0] as "od" | "os";
      else if (eyes.size === 2) sectionEye = null;
      continue;
    }
    let active = false;
    let pending: "od" | "os" | null = null;
    for (const t of tokens) {
      if (t[1]) active = true;
      else if (t[2]) active = false;
      else if (t[3] || t[5]) pending = "od";
      else if (t[4] || t[6]) pending = "os";
      else if (t[7] && active) {
        const v = Number(t[7].replace(",", "."));
        if (v < AL_RANGE[0] || v > AL_RANGE[1]) continue;
        const eye = pending ?? sectionEye ?? (od == null ? "od" : "os");
        if (eye === "od" && od == null) od = v;
        else if (eye === "os" && os == null) os = v;
        pending = null;
      }
    }
    // 숫자가 하나도 없는 라벨 줄일 때만(값이 이미 찬 눈으로 가서 버려진 경우는 아니다)
    labelAbove = !tokens.some((t) => t[7]);
  }
  if (od == null && os == null) return null;
  return { regNo: findRegNo(text), date: findDate(lines), od, os };
}

function findRegNo(text: string): string | null {
  const strong =
    /(?:\bPatient\s*ID\b|\bPID\b|환자\s*번호|등록\s*번호|병록\s*번호|차트\s*번호)\s*[:#]?\s*(?:[[(|](?=[A-Za-z0-9]))?([A-Za-z0-9][A-Za-z0-9-]{0,19})(?![A-Za-z0-9-]|[./:]\d)/i;
  // 번호 칸 테두리를 OCR 이 "[" "|" "(" 로 읽기도 한다(MYAH: "ID [00012345"). 번호에 바로 붙은 것만 건너뛴다 -
  // "ID | 2026/12/23" 처럼 띄어진 표 칸 경계 너머의 값(날짜)을 번호로 잡지 않게. 날짜 조각에서 끊긴 값도 받지 않는다.
  const weak = /\bID\b\s*[:#]?\s*(?:[[(|](?=[A-Za-z0-9]))?([A-Za-z0-9][A-Za-z0-9-]{0,19})(?![A-Za-z0-9-]|[./:]\d)/i;
  for (const re of [strong, weak]) {
    const m = text.match(re);
    if (m && /\d/.test(m[1])) return m[1];
  }
  return null;
}

function findDate(lines: string[]): string | null {
  // MYAH 는 생년월일 뒤에만 "(yyyy/mm/dd)" 를 붙인다 - OCR 이 한글 "생년월일" 을 못 읽어도 거른다.
  const usable = lines.filter((l) => !BIRTH.test(l));
  const labeled = usable.filter((l) => /exam|measure|date|검사|측정/i.test(l));
  for (const line of [...labeled, ...usable]) {
    const d = dateIn(line);
    if (d !== undefined) return d;
  }
  return null;
}

const BIRTH = /birth|\bDOB\b|생년|yyyy/i;

/** 줄 안의 첫 날짜. 날짜가 없으면 undefined, 있는데 월·일이 모호하면(03/04/2026) null. */
function dateIn(line: string): string | null | undefined {
  const ymd = line.match(/((?:19|20)\d{2})[-./](\d{1,2})[-./](\d{1,2})/);
  if (ymd) return toIso(+ymd[1], +ymd[2], +ymd[3]);
  const xy = line.match(/(\d{1,2})([-./])(\d{1,2})\2((?:19|20)\d{2})/);
  if (!xy) return undefined;
  const [a, b, y] = [+xy[1], +xy[3], +xy[4]];
  // 20.12.2026 처럼 점이면 유럽식 일.월. 빗금·하이픈은 12 를 넘는 쪽으로만 판단.
  if (xy[2] === "." || a > 12) return toIso(y, b, a);
  if (b > 12) return toIso(y, a, b);
  return null;
}

export type AxialProfile = { dob: string | null; sex: "male" | "female" | null };

/** 신규 환자 등록 창을 채울 생년월일·성별. 못 읽으면 null(직원이 채우거나 성별은 '없음'으로 둔다). */
export function findProfile(text: string): AxialProfile {
  const lines = text.split(/\r?\n/);
  let dob: string | null = null;
  for (const l of lines.filter((l) => BIRTH.test(l))) {
    const d = dateIn(l);
    if (d) { dob = d; break; }
  }
  // "Sex: M" 같은 라벨. 없으면(MYAH 는 한글 "성별" 이 깨져 읽힌다) 병록번호 줄과 그 윗줄 끝의 홑글자 M·F.
  let sex: AxialProfile["sex"] = null;
  const label = text.match(/(?:\b(?:Sex|Gender)\b|성별)\s*[:]?\s*(Male|Female|M|F|남|여)(?![A-Za-z])/i);
  const v = label?.[1];
  if (v) sex = /^(m|남)/i.test(v) ? "male" : "female";
  else {
    const reg = findRegNo(text);
    // 번호가 앞뒤 영숫자 없이 홀로 있는 줄(짧은 번호 "7" 이 날짜 07 같은 데 걸리지 않게)
    const own = reg ? new RegExp(`(?<![A-Za-z0-9])${reg}(?![A-Za-z0-9])`) : null;
    const i = own ? lines.findIndex((l) => own.test(l)) : -1;
    for (const l of i >= 0 ? [lines[i - 1], lines[i]].filter((x) => x != null) : []) {
      const m = l.match(/\b([MF])\b[^A-Za-z0-9]*$/);
      if (m) { sex = m[1] === "M" ? "male" : "female"; break; }
    }
  }
  return { dob, sex };
}

function toIso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 병록번호 비교용: 대문자, 영숫자만, 앞자리 0 제거. 이게 같을 때만 환자를 자동으로 고른다. */
export function normalizeRegNo(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+(?=.)/, "");
}

// OCR 이 헷갈리는 글자를 숫자로 접는다(TEST0001 → TEST0QO1 로 읽힌 적 있음).
// 서로 다른 번호(S1234·51234)도 같아지므로 자동 선택엔 쓰지 않고 "추천"으로만 보인다.
const OCR_FOLD: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", S: "5", B: "8", Z: "2" };

/** 추천용 느슨한 비교 값. */
export function foldRegNo(s: string): string {
  return normalizeRegNo(s).replace(/[OQDILSBZ]/g, (c) => OCR_FOLD[c]).replace(/^0+(?=.)/, "");
}

/** 추천 후보 값들. 번호 칸 왼쪽 테두리를 OCR 이 "1" 로 읽기도 해서(MYAH: 00012345 → 100012345)
 * 앞 글자 1·I·L 을 뗀 값도 함께 본다. */
export function foldCandidates(s: string): string[] {
  // 매칭 쪽은 앞 값으로 아무도 없을 때만 뒤 값을 쓴다(진짜 1 로 시작하는 번호가 다른 환자와 겹치지 않게).
  const t = s.trim();
  return /^[1IL]/i.test(t) && t.length > 1 ? [foldRegNo(t), foldRegNo(t.slice(1))] : [foldRegNo(t)];
}

/** 파일 이름 앞의 번호(MYAH: "00012345_Hong_Gil dong_..._CORNEAL_MAP_Page_0.Jpeg"). 숫자가 없으면 null. */
export function regNoFromFileName(name: string): string | null {
  const m = name.match(/^([A-Za-z0-9-]{3,20})_/);
  return m && /\d/.test(m[1]) ? m[1] : null;
}

/** 쓸 병록번호. 파일 이름 번호가 OCR 번호와 (혼동 글자·테두리 1 까지 봐서) 맞으면 파일 이름 쪽을 믿는다.
 * 파일 이름만으로는 고르지 않는다 - 다른 장비의 "20261223_..." 같은 날짜를 번호로 볼 수 있어서. */
export function pickRegNo(ocr: string | null, fileName: string): string | null {
  const f = regNoFromFileName(fileName);
  return f && ocr && foldCandidates(ocr).includes(foldRegNo(f)) ? f : ocr;
}

// 결과지 글자 → 장비 목록 이름. 알아보면 그 장비를 고르고, 모르면 null(자동 저장 안 하고 확인을 기다린다).
// 이름 규칙은 장비 목록(/static/instrument)에서 정확히 하나만 맞아야 한다 - 시험에 있음.
// ponytail: 결과지에 모델명이 찍히는 장비만. HBM-1·A-scan 은 결과지 모양을 몰라 뺐다, 샘플이 오면 한 줄씩.
const DEVICES: [text: RegExp, name: RegExp][] = [
  [/MYAH|Aladdin/i, /myah/i], // OCR 이 TOPCONMYAH 처럼 붙여 읽기도 한다
  // OCR 이 IOL 을 I0L·lOL 로 읽는다(시험 이미지 03번)
  [/[I1l][O0]L\s*-?\s*Master\s*-?\s*7[0O]{2}/i, /^iol-master 700$/i],
  [/[I1l][O0]L\s*-?\s*Master\s*-?\s*5[0O]{2}/i, /^iol-master 500$/i], // 숫자 없는 "IOLMaster" 는 모름
  [/Lenstar/i, /^lenstar/i],
  [/ARGOS/i, /^argos$/i],
  [/\bAL\s*-\s*Scan\b|NIDEK/i, /^al-scan$/i], // 하이픈 없는 "AL scan" 은 다른 결과지 머리말일 수 있다
  [/Myopia\s*Master/i, /^myopia master$/i],
];

/** 결과지 텍스트에서 알아본 장비의 이름 규칙. 모르면 null. */
export function instrumentMatcher(text: string): RegExp | null {
  return DEVICES.find(([t]) => t.test(text))?.[1] ?? null;
}
