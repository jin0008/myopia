// 실행: node scripts/axial_parse.test.ts  (Node 23.6+ 는 TS 타입을 그냥 벗겨 실행한다)
// 결과지 텍스트는 공개된 장비 출력물 형식을 흉내 낸 것. 실제 샘플이 오면 여기에 추가한다.
import assert from "node:assert/strict";
import { foldRegNo, normalizeRegNo, parseAxialReport } from "../src/lib/axial_import/parse.ts";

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

console.log("axial_parse: ok");
