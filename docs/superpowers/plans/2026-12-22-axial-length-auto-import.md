# 안축장 결과 자동 입력 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 결과 폴더(또는 끌어다 놓은 파일)의 안축장 결과지를 읽어, 확인 후 환자 차트에 저장한다.

**Architecture:** 웹(myopia)만. 파일 → 텍스트(pdfjs-dist / tesseract.js, 브라우저 안) → `parseAxialReport` → 환자 목록에서 병록번호 매칭 → 대기 목록 → 기존 `registerMeasurement`.

**Tech Stack:** React 19, react-query, styled-components, pdfjs-dist, tesseract.js, File System Access API, IndexedDB.

**Spec:** `docs/superpowers/specs/2026-12-22-axial-length-auto-import-design.md`

## Global Constraints
- 이미지·OCR 텍스트는 서버로 보내지 않는다. 숫자만 기존 `POST /measurement`.
- 값 범위 15~40(백엔드 zod 와 같음), od·os 둘 다 있어야 저장(백엔드가 둘 다 필수).
- OCR 언어 eng, worker·core·언어 데이터는 `public/ocr/` 에서(외부 CDN 금지).
- 감지 주기 10초, 첫 연결 시 최근 7일, 하위 폴더 미탐색, 확장자 jpg/jpeg/png/pdf.
- 보조 매칭(이름·생년월일) 없음.

## Review Focus
- 병록번호 앞자리 0·공백 차이 → 같은 환자로 매칭(테스트: parse 스크립트의 `normalizeRegNo`).
- 안축장 아닌 검사 결과지(굴절·각막지형) → null, 대기 목록에 안 올라감(테스트 케이스 포함).
- 같은 환자·같은 날짜 측정 존재 → 저장 전 경고.
- 폴더 권한 풀림(브라우저 재시작) → "다시 허용" 버튼, 에러로 죽지 않음.
- 크롬·엣지 외 → 폴더 버튼 숨기고 끌어다 놓기만.

---

### Task 1: 결과지 해석기

**Files:** Create `src/lib/axial_import/parse.ts`, `scripts/axial_parse.test.ts`

**Interfaces — Produces:**
- `type AxialReport = { regNo: string | null; date: string | null /* YYYY-MM-DD */; od: number | null; os: number | null }`
- `parseAxialReport(text: string): AxialReport | null` — 안축장 결과지가 아니면 null
- `normalizeRegNo(s: string): string` — 공백 제거, 앞자리 0 제거

- [ ] 테스트 작성: IOLMaster 700·500, Lenstar, Myah, AL-Scan 형식 텍스트, 굴절검사 텍스트(null), 숫자 OCR 잡음(`24,31`→24.31), 날짜 3형식.
- [ ] `node scripts/axial_parse.test.ts` 실패 확인 → 구현 → 통과.

### Task 2: 파일 → 텍스트

**Files:** Create `src/lib/axial_import/extract.ts`; `public/ocr/*` 복사; `package.json`

**Interfaces — Produces:** `extractText(file: File): Promise<string>` — pdf 는 pdfjs 글자층(비면 첫 페이지를 그려 OCR), 이미지는 tesseract(eng). 둘 다 동적 import.

- [ ] `npm i pdfjs-dist tesseract.js`, worker·core·eng.traineddata 를 `public/ocr/` 로.
- [ ] `npm run build` 통과.

### Task 3: 폴더 감시·기억

**Files:** Create `src/lib/axial_import/folder.ts`

**Interfaces — Produces:**
- `folderSupported(): boolean`
- `pickFolder(): Promise<FileSystemDirectoryHandle>` (IndexedDB 저장)
- `loadFolder(): Promise<{ handle; permission: "granted" | "prompt" | "denied" } | null>`
- `requestFolderPermission(handle): Promise<boolean>`
- `scanNewFiles(handle): Promise<File[]>` — 처리한 키(`name|size|lastModified`) 기억, 첫 스캔은 7일 이내만

### Task 4: 대기 목록 화면

**Files:** Create `src/routes/axial_length_growth/auto_import.tsx`; Modify `healthcare_professional.tsx` (PatientManage 헤더 아래에 `<AutoImportPanel />`)

**Interfaces — Consumes:** Task 1~3, `getPatients`, `getPatientDetail`(중복 확인), `getInstrumentList`, `registerMeasurement`.

- [ ] 폴더 연결/다시 허용/상태, 10초 스캔, 드롭 영역.
- [ ] 줄: 썸네일, 환자 선택(매칭 기본값), 날짜·OD·OS·장비 편집, 확인/건너뛰기, 같은 날짜 경고.
- [ ] `npm run build`, `npm run lint`, 로컬 `npm run dev` 로 샘플 파일 끌어다 놓기 확인.
