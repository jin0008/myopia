// 실행: node scripts/axial_parse.test.ts  (Node 23.6+ 는 TS 타입을 그냥 벗겨 실행한다)
// 결과지 텍스트는 공개된 장비 출력물 형식을 흉내 낸 것. 실제 샘플이 오면 여기에 추가한다.
import assert from "node:assert/strict";
import { dupAction } from "../src/lib/axial_import/dup.ts";
import { findProfile, foldCandidates, foldRegNo, instrumentMatcher, normalizeRegNo, parseAxialReport, pickRegNo } from "../src/lib/axial_import/parse.ts";

const cases: [string, string, ReturnType<typeof parseAxialReport>][] = [
  [
    "IOLMaster 700 (두 칸, 한 줄에 우/좌)",
    `ZEISS IOLMaster 700  Biometry
Patient ID: 00123456   Last name: HONG   Date of birth: 2015-03-02
Exam date: 2026-12-20
OD right                         OS left
AL: 24.31 mm  SD: 9 µm           AL: 24.12 mm  SD: 8 µm
ACD: 3.41 mm                     ACD: 3.38 mm
K1: 42.10 D @ 10°                K1: 42.30 D @ 175°`,
    { regNo: "00123456", date: "2026-12-20", od: 24.31, os: 24.12 },
  ],
  [
    "IOLMaster 500 (눈별 구역)",
    `IOLMaster 500  Composite
ID 7788990
Measurement date 20.12.2026
Right eye OD
AL: 23.51mm SNR = 150.0
Left eye OS
AL: 23.40mm SNR = 132.4`,
    { regNo: "7788990", date: "2026-12-20", od: 23.51, os: 23.4 },
  ],
  [
    "Lenstar (표, OD OS 순서)",
    `LENSTAR LS 900   Patient: KIM   PID: A-102938
Date: 2026/12/19
                OD        OS
AL [mm]       25.02     24.88
CCT [um]      541       538
K1 [D]        43.12     43.01`,
    { regNo: "A-102938", date: "2026-12-19", od: 25.02, os: 24.88 },
  ],
  [
    "Myah (라벨 뒤에 눈)",
    `Topcon MYAH   Patient ID 5551234
Exam 2026.12.18
Axial length (mm) OD 22,87 OS 22,95`,
    { regNo: "5551234", date: "2026-12-18", od: 22.87, os: 22.95 },
  ],
  [
    "한글 결과지, 날짜 모호 → null",
    `병록번호: 1234
검사일 03/04/2026
우안 안축장 23.10 mm
좌안 안축장 23.20 mm`,
    { regNo: "1234", date: null, od: 23.1, os: 23.2 },
  ],
];

for (const [name, text, want] of cases) {
  assert.deepEqual(parseAxialReport(text), want, name);
}

// tesseract 는 OD 를 0D 로 읽기도 한다(그림으로 찍은 IOLMaster 700 시험에서 확인).
assert.deepEqual(
  parseAxialReport(`Patient ID: 00123456 Last name: HONG Date of birth: 2015-03-02
Exam date: 2026-12-20
Right eye 0D
AL: 24.31 mm SD: 9 um
Left eye 0S
AL: 24.12 mm SD: 8 um`),
  { regNo: "00123456", date: "2026-12-20", od: 24.31, os: 24.12 },
);

// 안축장이 없는 다른 검사 결과지는 건너뛴다.
assert.equal(
  parseAxialReport(`Auto Refractometer  ID 1234\nR S -1.25 C -0.50 A 180\nL S -1.00 C -0.25 A 5`),
  null,
);
// 한쪽 눈만 읽혀도 결과는 낸다(사람이 마저 채운다).
assert.deepEqual(parseAxialReport("Patient ID 99\nOD AL: 24.00 mm"), {
  regNo: "99",
  date: null,
  od: 24,
  os: null,
});

assert.equal(normalizeRegNo(" 00123 456 "), "123456");
assert.equal(normalizeRegNo("a-0102"), "A0102");
assert.equal(normalizeRegNo("0000"), "0");
// 실제 tesseract 가 TEST0001 을 TEST0QO1·TESTO0O1 로 읽었다 - 추천(fold)으로는 맞고, 자동(normalize)으론 안 맞는다.
assert.equal(foldRegNo("TEST0QO1"), foldRegNo("TEST0001"));
assert.equal(foldRegNo("TESTO0O1"), foldRegNo("TEST0001"));
assert.equal(foldRegNo("O0123"), foldRegNo("123"));
assert.notEqual(normalizeRegNo("TEST0QO1"), normalizeRegNo("TEST0001"));
assert.notEqual(normalizeRegNo("S1234"), normalizeRegNo("51234"));

// 안축장 줄의 날짜(20.12.2026)를 값으로 읽지 않는다.
assert.deepEqual(parseAxialReport("ID 1\nAxial length 20.12.2026 OD 22.87 OS 22.95"), {
  regNo: "1", date: "2026-12-20", od: 22.87, os: 22.95,
});
// 다른 줄의 홑글자 R(각막 곡률) 때문에 좌안 구역이 우안으로 바뀌지 않는다.
assert.deepEqual(parseAxialReport("ID 1\nRight eye OD\nAL: 23.51 mm\nLeft eye OS\nR: 7.85 mm\nAL: 23.40 mm"), {
  regNo: "1", date: null, od: 23.51, os: 23.4,
});
// 안축장 줄 안의 홑글자 R·L 은 눈으로 본다(AL-Scan 형식).
assert.deepEqual(parseAxialReport("ID 1\nR AL 23.51 mm  L AL 23.62 mm"), {
  regNo: "1", date: null, od: 23.51, os: 23.62,
});

// 실제 Topcon MYAH(한글판) 결과지를 tesseract(eng)로 읽은 텍스트의 모양. 환자 정보와 측정값은 가짜로 바꾸고
// 필요한 줄만 남겼다. 안축장은 "AL (mm) | AL (mm)" 라벨 아래 줄에 있고, 한글 라벨은 깨져 읽히며,
// 번호 칸 테두리가 "1" 로 읽혀 100012345 가 된다. 그림 속 "(AL" 조각처럼 값 없는 AL 줄도 섞인다.
const MYAH_MAP = String.raw`£2 TOPCON Ran
A MYAH TOPCONMYAH ye FdUuiz
BRE Hong Gil dong [CE] M !
Ext ID 100012345 HA 12024/03/11 10:00:00 hl
Aaa [2018/01/01 (yyyy/mm/dd)
Te (AL \
7150 | PAL
w Yi | :
D Absolute - Axial D Absolute - Axial
42.00 @ 170° 4400 @80° | -2.00Dax170° 41.50 @2° 4350 @92° |  -2.00Dax2°
=F 12.00 mm | 3 | 12.00 mm
Photopic pupil diameter | 3.50 mm | Photopic pupil diameter | 3.70 mm |
| ot Zo]
AL (mm) | AL (mm)
24.10 mm (0.01) | L 24.30 mm (0.02) |
MYAH - KR V1.0.22 SN: 100000000 2024/03/12 10:05:00 i`;
assert.deepEqual(parseAxialReport(MYAH_MAP), { regNo: "100012345", date: "2024-03-11", od: 24.1, os: 24.3 });
assert.ok(foldCandidates("100012345").includes(foldRegNo("00012345")), "테두리 1 은 추천으로 맞는다");
assert.equal(normalizeRegNo("100012345") === normalizeRegNo("00012345"), false, "자동 선택은 하지 않는다");
// 같은 폴더의 MYAH 다른 장(수차 지도)과 장비 화면 캡처(RX/AL 글자 + 그래프 눈금 26.00)는 건너뛴다.
assert.equal(parseAxialReport(String.raw`TOPCON MYAH po fg" 59M ioI5E
EHR ID 00012345 HA 2024/03/11 10:00:00
3 eH 7.0 mm 53 4 7.0 mm
RMS = 2.00 ym RMS = 1.90 ym
-2.00 D ax 170° RMS = 0.30 um -1.80D ax 179° RMS = 0.50 ym`), null);
assert.equal(parseAxialReport(String.raw`Ql <Q | |~* RX/AL Trends | _ XX
fot (ID: 00012345) Hong Gil dong 2018/01/01 [L+0] [years]: 8y 3m] | =}ok
COMP [J 1
pot ater a7 zo
© 29.00
- 28.00 : Le
E == Sd
27.00 Ea a
RX/AL i i
26.00 - 100% a | CL —
Be" 100%__ —
RX T 5% _— am _— _— os 100% +
E 2500 8% 9% om XE
5 Y 7 88% = % .`), null);

// MYAH 파일 이름의 번호가 OCR 번호(테두리 1 붙음)와 맞으면 파일 이름 번호를 쓴다 → 자동 선택 가능.
const MYAH_FILE = "00012345_Hong_Gil dong____01_01_2018_우안_좌안___03_11_2024__10_00___CORNEAL_MAP_Page_0.Jpeg";
assert.equal(pickRegNo("100012345", MYAH_FILE), "00012345");
assert.equal(pickRegNo("00012345", MYAH_FILE), "00012345");
// 서로 다르면 OCR 그대로, OCR 이 없으면 파일 이름만으로 고르지 않는다.
assert.equal(pickRegNo("5551234", MYAH_FILE), "5551234");
assert.equal(pickRegNo(null, MYAH_FILE), null);
assert.equal(pickRegNo("20261223", "IMG_0001.jpg"), "20261223");

// 결과지 글자로 장비를 알아본다: MYAH → 목록의 "MYAH or Aladdin". 모르는 장비는 null(기본 장비 그대로).
assert.ok(instrumentMatcher(MYAH_MAP)?.test("MYAH or Aladdin"));
assert.equal(instrumentMatcher(MYAH_MAP)?.test("IOL-Master 700"), false);
// 장비 알아보기: 결과지 글자 → 운영 장비 목록에서 정확히 하나
{
  const NAMES = ["IOL-Master 500", "IOL-Master 700", "AL-scan", "MYAH or Aladdin", "Myopia Master", "Lenstar Myopia", "ARGOS", "HBM-1", "A-scan"];
  const pick = (text: string) => {
    const m = instrumentMatcher(text);
    const hits = m ? NAMES.filter((n) => m.test(n)) : [];
    assert.ok(hits.length <= 1, text);
    return hits[0] ?? null;
  };
  assert.equal(pick("ZEISS IOLMaster 700  Biometry\nAL: 24.31 mm"), "IOL-Master 700");
  assert.equal(pick("IOL Master 7OO"), "IOL-Master 700");
  assert.equal(pick("I0LMaster 500 Composite"), "IOL-Master 500"); // 03번 실제 OCR 결과
  assert.equal(pick("lOLMaster 700"), "IOL-Master 700");
  assert.equal(pick("Carl Zeiss IOLMaster 500 V.7.7"), "IOL-Master 500");
  assert.equal(pick("IOLMaster Advanced Technology"), null);
  assert.equal(pick("HAAG-STREIT LENSTAR LS 900"), "Lenstar Myopia");
  assert.equal(pick("ALCON ARGOS Biometer"), "ARGOS");
  assert.equal(pick("NIDEK AL-Scan"), "AL-scan");
  assert.equal(pick("AL scan result"), null);
  assert.equal(pick("OCULUS Myopia Master"), "Myopia Master");
  assert.equal(pick("Topcon Aladdin"), "MYAH or Aladdin");
  assert.equal(pick("Axial length\nOD AL 24.31"), null);
}

// 리뷰 반영: 라벨과 값 사이 빈 줄, 이미 찬 눈의 두 번째 AL 줄 다음 줄, 붙어 읽힌 TOPCONMYAH.
assert.deepEqual(parseAxialReport("ID 1\nAL (mm) | AL (mm)\n\n24.10 mm (0.01) | 24.30 mm (0.02)"), {
  regNo: "1", date: null, od: 24.1, os: 24.3,
});
assert.deepEqual(parseAxialReport("ID 1\nRight eye OD\nAL 23.51 mm\nAL 23.53 mm\nMean 23.52 mm\nLeft eye OS\nAL 23.40 mm"), {
  regNo: "1", date: null, od: 23.51, os: 23.4,
});
assert.ok(instrumentMatcher("A MYAH TOPCONMYAH ye")?.test("MYAH or Aladdin"));
assert.ok(instrumentMatcher("TOPCONMYAH")?.test("MYAH or Aladdin"));

// 신규 환자 등록 창 채우기: MYAH 는 "(yyyy/mm/dd)" 줄의 생년월일, 병록번호 윗줄 끝의 홑글자 성별.
assert.deepEqual(findProfile(MYAH_MAP), { dob: "2018-01-01", sex: "male" });
assert.deepEqual(findProfile("Patient ID: 7\nSex: F\nDate of birth: 2015-03-02\nExam date: 2026-12-20"), {
  dob: "2015-03-02", sex: "female",
});
assert.deepEqual(findProfile("병록번호: 7\n성별 남  생년월일 2016.05.04"), { dob: "2016-05-04", sex: "male" });
// 못 읽으면 비운다(성별은 '없음'으로 등록). 검사일을 생년월일로 쓰지 않는다.
assert.deepEqual(findProfile("ID 7\nExam date: 2026-12-20\nAL: 24.00 mm"), { dob: null, sex: null });

// 리뷰 반영: 짧은 번호가 날짜 줄에 걸리지 않고, 첫 줄의 번호 줄 끝 성별도 본다.
assert.equal(findProfile("Exam 2026-12-07 M\nAL: 24.00 mm\nID 7").sex, null);
assert.equal(findProfile("ID 12345 F\nAL: 24.00 mm").sex, "female");

// 번호 칸 테두리가 "[" 로 읽혀도 번호를 찾고, 그 윗줄 끝 성별도 읽는다(MYAH 실제 OCR 모양).
const MYAH_BRACKET = "=a |Hong Gil dong [EE] M\nERE ID [00012345 AA [2026/12/23 10:30:00 ]\nAEay [2018/01/01 (yyyy/mm/dd)\nAL (mm) | AL (mm) |\n23.55mm (0.01) ool 23.80mm (0.02)";
assert.deepEqual(parseAxialReport(MYAH_BRACKET), { regNo: "00012345", date: "2026-12-23", od: 23.55, os: 23.8 });
assert.deepEqual(findProfile(MYAH_BRACKET), { dob: "2018-01-01", sex: "male" });

// 리뷰 반영: 띄어진 표 칸 경계 너머의 날짜를 번호로 잡지 않는다.
assert.equal(parseAxialReport("ID | 2026/12/23\nAL: 24.00 mm")?.regNo, null);
assert.equal(parseAxialReport("ID: 2026/12/23\nAL: 24.00 mm")?.regNo, null);
assert.equal(parseAxialReport("ID (A-102938)\nAL: 24.00 mm")?.regNo, "A-102938");

// 같은 날 측정 처리
{
  const had = { od: 24.309999465942383, os: 24.1200008392334 }; // float32 로 돌아온 값
  const diff = { od: 24.3, os: 24.11 };
  assert.equal(dupAction(undefined, diff, "auto", "skip"), "save");
  assert.equal(dupAction(had, { od: 24.31, os: 24.12 }, "auto", "replace"), "skip"); // 같은 값은 설정과 상관없이
  assert.equal(dupAction(had, { od: 24.31, os: 24.12 }, "manual", "skip"), "skip");
  assert.equal(dupAction(had, diff, "auto", "skip"), "skip"); // 건너뛰기: 기존 값 유지
  assert.equal(dupAction(had, diff, "auto", "replace"), "replace");
  assert.equal(dupAction(had, diff, "manual", "replace"), "ask"); // 손으로는 늘 묻는다
  assert.equal(dupAction(had, diff, "replace", "skip"), "replace");
  assert.equal(dupAction({ od: null, os: 24.12 }, { od: 24.31, os: 24.12 }, "auto", "skip"), "skip"); // 한쪽만 있던 줄
  assert.equal(dupAction({ od: null, os: 24.12 }, { od: 24.31, os: 24.12 }, "manual", "skip"), "ask");
}

console.log("axial_parse: ok");
