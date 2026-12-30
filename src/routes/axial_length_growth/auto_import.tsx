// 안축장 결과 자동 입력 - 환자 목록 화면 위 패널.
// 결과 폴더(또는 끌어다 놓은 파일)를 읽어 대기 목록에 올리고, 의사가 확인하면
// 기존 POST /measurement 로 저장한다. 설계: docs/superpowers/specs/2026-12-22-axial-length-auto-import-design.md
import { useContext, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import styled, { css } from "styled-components";
import { Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { UserContext } from "../../App";
import { getPatientDetail, getPatients, registerPatient } from "../../api/patient";
import { getEthnicityList, getInstrumentList } from "../../api/static";
import { registerMeasurement, updateMeasurement } from "../../api/measurement";
import { PrimaryButton } from "../../components/button";
import { useLanguage } from "../../lib/language_context";
import { findProfile, foldCandidates, foldRegNo, instrumentMatcher, normalizeRegNo, parseAxialReport, pickRegNo } from "../../lib/axial_import/parse";
import {
  fileKey,
  folderSupported,
  forgetFolder,
  listNewFiles,
  loadFolder,
  markDone,
  pickFolder,
  requestFolderPermission,
  stillGranted,
  type DirHandle,
} from "../../lib/axial_import/folder";
import { dupAction } from "../../lib/axial_import/dup";

const SCAN_MS = 10_000;

type Patient = { id: string; registration_number: string };
type Item = {
  key: string;
  file: File;
  url: string;
  fromFolder: boolean;
  /** other: 안축장 결과지로 읽히지 않음 - 접힌 묶음에 따로 보인다. */
  status: "reading" | "ready" | "saving" | "error" | "other";
  error?: string;
  regNo: string | null;
  patientId: string;
  /** 병록번호가 OCR 혼동 글자만 다른 환자 - 자동으로 고르지 않고 추천만 한다. */
  suggestId?: string;
  date: string;
  od: string;
  os: string;
  instrumentId: string;
  /** 신규 환자 등록 창을 채울 값(결과지에서 읽음, 못 읽으면 ""). */
  dob: string;
  sex: "male" | "female" | "";
  /** 결과지에서 장비를 못 알아봐 기본 장비를 채웠다 - 자동 저장 안 하고 확인을 기다린다. */
  guessedDevice?: boolean;
  /** 같은 날 이미 있는 측정(값이 다름) - 바꿀지 건너뛸지 고른다. */
  existing?: { id: string; od: number | null; os: number | null };
};

function localDate(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// 정확히(대소문자·공백·앞자리 0 무시) 한 명이면 고른다. 아니면 OCR 혼동 글자만 다른
// 한 명을 추천만 한다 - S1234 와 51234 처럼 다른 아이일 수 있어서.
function matchPatient(patients: Patient[], regNo: string | null): { patientId: string; suggestId?: string } {
  if (!regNo) return { patientId: "" };
  const n = normalizeRegNo(regNo);
  const exact = patients.filter((p) => normalizeRegNo(p.registration_number) === n);
  if (exact.length === 1) return { patientId: exact[0].id };
  if (exact.length > 1) return { patientId: "" };
  let near: Patient[] = [];
  for (const f of foldCandidates(regNo)) {
    near = patients.filter((p) => foldRegNo(p.registration_number) === f);
    if (near.length) break;
  }
  return { patientId: "", suggestId: near.length === 1 ? near[0].id : undefined };
}

// 자동 저장은 이 컴퓨터(브라우저)의 설정 - 폴더 연결도 브라우저마다 따로라서 같은 곳에 둔다.
const AUTO_KEY = "axial_auto_save";
function loadAuto() {
  try { return localStorage.getItem(AUTO_KEY) === "1"; } catch { return false; }
}
// 불러올 기간(recent: 최상위 최근 7일, all: 하위 폴더까지 전부)과 자동 저장 중 같은 날 값이 다를 때(skip/replace).
const RANGE_KEY = "axial_range";
const DUP_KEY = "axial_dup";
function loadPref<T extends string>(k: string, d: T, other: T): T {
  try { return localStorage.getItem(k) === other ? other : d; } catch { return d; }
}
function savePref(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch { /* 저장 못 해도 이번 화면에선 적용 */ }
}

// 크롬(메모리 절약)이 안 보던 탭을 버렸다가 다시 연 페이지. 그동안 폴더를 못 읽었으니 설정 안내를 한 번 띄운다.
const wasDiscarded = !!(document as Document & { wasDiscarded?: boolean }).wasDiscarded;
const HINT_OFF_KEY = "axial_discard_hint_off";

type Outcome = "saved" | "replaced" | "skipped";
type SavedLog = { key: string; reg: string; date: string; od: string; os: string; at: Date; what: Outcome };


function canSave(x: Item) {
  return x.status === "ready" && !!x.patientId && !!x.date && !!x.instrumentId && validAl(x.od) && validAl(x.os);
}

function validAl(s: string) {
  const v = Number(s);
  return s.trim() !== "" && v >= 15 && v <= 40;
}

export default function AutoImportPanel({ slot }: {
  /** 환자 목록 화면의 자리. 다른 화면이면 null - 그래도 훑기·자동 저장은 계속하고, 확인할 게 있으면 알림만 띄운다. */
  slot: HTMLElement | null;
}) {
  const { user } = useContext(UserContext);
  const { language } = useLanguage();
  const t = (ko: string, en: string) => (language === "ko" ? ko : en);
  const queryClient = useQueryClient();

  const instrumentQuery = useQuery({
    queryKey: ["instrument"],
    queryFn: getInstrumentList,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const instruments: { id: string; name: string }[] = instrumentQuery.data ?? [];
  const defaultInstrument =
    user?.healthcare_professional?.default_instrument_id ?? instruments[0]?.id ?? "";

  const [items, setItems] = useState<Item[]>([]);
  const [folder, setFolder] = useState<{ handle: DirHandle; granted: boolean } | null>(null);
  // 패널이 모든 화면에 붙어 있으므로 목록(서버가 번호를 하나씩 풀고 감사 로그를 남긴다)은 필요할 때만 받는다.
  // 창을 다시 볼 때는 받지 않고, 폴더에 새 파일이 들어오면 훑기에서 새로 받는다.
  const patientQuery = useQuery({
    queryKey: ["patient", "created_at", "desc"],
    queryFn: () => getPatients("created_at", "desc"),
    enabled: !!slot || !!folder?.granted || items.length > 0,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const patients: Patient[] = patientQuery.data ?? [];
  const [lastScan, setLastScan] = useState<Date | null>(null);
  const [dragOver, setDragOver] = useState(false);
  /** 신규 환자 등록 창을 연 줄 */
  const [newFor, setNewFor] = useState<Item | null>(null);
  const [autoSave, setAutoSave] = useState(loadAuto);
  const [range, setRange] = useState(() => loadPref(RANGE_KEY, "recent", "all"));
  const [hint, setHint] = useState(() => wasDiscarded && loadPref(HINT_OFF_KEY, "0", "1") === "0");
  const [dupMode, setDupMode] = useState(() => loadPref(DUP_KEY, "skip", "replace"));
  /** 자동 저장한 것 - 줄이 바로 사라지니 무엇이 들어갔는지 여기서 확인한다. */
  const [savedLog, setSavedLog] = useState<SavedLog[]>([]);
  const autoChain = useRef<Promise<void>>(Promise.resolve());
  const inProgress = useRef(new Set<string>());
  const latest = useRef({ patients, defaultInstrument, instruments, items, autoSave, dupMode });
  latest.current = { patients, defaultInstrument, instruments, items, autoSave, dupMode };
  const supported = folderSupported();

  const update = (key: string, patch: Partial<Item>) =>
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const remove = (key: string) =>
    setItems((xs) => {
      const gone = xs.find((x) => x.key === key);
      if (gone) URL.revokeObjectURL(gone.url);
      inProgress.current.delete(key);
      return xs.filter((x) => x.key !== key);
    });

  async function processFile(file: File, fromFolder: boolean) {
    const key = fileKey(file);
    if (inProgress.current.has(key)) return;
    inProgress.current.add(key);
    const item: Item = {
      key, file, fromFolder, url: URL.createObjectURL(file), status: "reading",
      regNo: null, patientId: "", date: localDate(file.lastModified), od: "", os: "", dob: "", sex: "",
      instrumentId: latest.current.defaultInstrument,
    };
    setItems((xs) => [...xs, item]);
    try {
      const { extractText } = await import("../../lib/axial_import/extract");
      const text = await extractText(file);
      // 로컬에서만: 같은 파일이 다르게 읽힐 때 원문을 비교하려고. 운영에선 환자 정보라 남기지 않는다.
      if (import.meta.env.DEV) console.info("axial OCR", file.name, "\n" + text);
      const report = parseAxialReport(text);
      if (report == null) {
        // 같은 폴더에 다른 검사 결과도 떨어진다. 다시 OCR 하지 않게 끝낸 것으로 기억하되,
        // 안축장인데 못 읽은 것일 수 있으니 접힌 묶음에 남겨 직접 입력할 수 있게 한다.
        if (fromFolder) await markDone(key);
        update(key, { status: "other" });
        return;
      }
      const regNo = pickRegNo(report.regNo, file.name);
      const profile = findProfile(text);
      const device = instrumentMatcher(text);
      const instrument = device && latest.current.instruments.find((i) => device.test(i.name));
      const ready: Partial<Item> = {
        status: "ready",
        regNo,
        dob: profile.dob ?? "",
        sex: profile.sex ?? "",
        ...(instrument ? { instrumentId: instrument.id } : {}),
        guessedDevice: !instrument,
        ...matchPatient(latest.current.patients, regNo),
        date: report.date ?? item.date,
        od: report.od?.toString() ?? "",
        os: report.os?.toString() ?? "",
      };
      update(key, ready);
      // 자동 저장: 병록번호가 정확히 한 명과 맞고(추천은 아님) 값이 다 정상일 때만.
      // 같은 날 측정이 이미 있으면 값이 같을 땐 건너뛰고, 다르면 설정(건너뛰기/바꾸기)대로 한다.
      // 검사일이나 장비를 결과지에서 못 읽어 짐작으로 채운 경우는 사람이 확인한다.
      const next = { ...item, ...ready } as Item;
      if (latest.current.autoSave && report.date && instrument && canSave(next)) {
        // 한꺼번에 들어온 파일(같은 검사의 PDF·JPG 등)이 동시에 '같은 날 측정 없음'을 보고 두 번 저장하지 않게
        // 자동 저장은 하나씩 차례로 한다.
        const run = autoChain.current.then(() => confirm(next, "auto"));
        autoChain.current = run.then(() => undefined, () => undefined);
        const what = await run;
        if (what) {
          setSavedLog((xs) => [{ key, reg: regNo ?? "", date: next.date, od: next.od, os: next.os, at: new Date(), what }, ...xs].slice(0, 10));
        }
      }
    } catch (e) {
      console.error(e);
      update(key, { status: "error", error: t("파일을 읽지 못했습니다", "Could not read the file") });
    }
  }

  // 저장해 둔 폴더 불러오기
  useEffect(() => {
    if (!supported) return;
    loadFolder()
      .then((f) => f && setFolder({ handle: f.handle, granted: f.permission === "granted" }))
      .catch(console.error);
  }, [supported]);

  // 10초마다 + 탭을 다시 볼 때 훑기 (환자 목록이 있어야 매칭이 된다)
  const patientsReady = patientQuery.isSuccess && instrumentQuery.isSuccess;
  useEffect(() => {
    if (!folder?.granted || !patientsReady) return;
    let running = false;
    const scan = async () => {
      if (running) return;
      running = true;
      try {
        // 확인을 기다리는 줄의 파일도 다시 나오므로 이미 올라온 것은 뺀다.
        const files = (await listNewFiles(folder.handle, range === "all")).filter((f) => !inProgress.current.has(fileKey(f)));
        // 다른 PC 에서 방금 등록한 환자도 맞추도록, 새 파일이 있을 때만 목록을 새로 받는다
        // (한 검사의 여러 파일이 한꺼번에 와도 30초 안에는 한 번만).
        if (files.length) {
          latest.current.patients = await queryClient.fetchQuery({
            queryKey: ["patient", "created_at", "desc"],
            queryFn: () => getPatients("created_at", "desc"),
            staleTime: 30_000,
          });
        }
        for (const f of files) await processFile(f, true);
        setLastScan(new Date());
      } catch (e) {
        // 권한이 정말 풀렸을 때만 멈추고 다시 허용을 받는다. 아니면 다음 훑기에 다시.
        console.error(e);
        if (!(await stillGranted(folder.handle)))
          setFolder((cur) => (cur ? { ...cur, granted: false } : cur));
      } finally {
        running = false;
      }
    };
    scan();
    const id = setInterval(scan, SCAN_MS);
    // 뒤에 있던 탭은 크롬이 타이머를 1분 정도로 늦추니, 다시 보는 순간 바로 한 번 읽는다.
    const onShow = () => { if (document.visibilityState === "visible") scan(); };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, patientsReady, range]);

  // 환자를 새로 등록하면 못 찾았던 줄을 다시 맞춰 본다.
  useEffect(() => {
    setItems((xs) =>
      xs.map((x) => (x.status === "ready" && !x.patientId && x.regNo
        ? { ...x, ...matchPatient(patients, x.regNo) }
        : x)),
    );
  }, [patientQuery.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // 장비 목록·내 기본 장비가 늦게 오면 그 전에 올라온 줄의 빈 장비를 채운다.
  useEffect(() => {
    if (!defaultInstrument) return;
    setItems((xs) => xs.map((x) => (x.instrumentId ? x : { ...x, instrumentId: defaultInstrument })));
  }, [defaultInstrument]);

  async function connect() {
    try {
      const handle = await pickFolder();
      setFolder({ handle, granted: true });
    } catch {
      // 선택 창을 닫았다
    }
  }

  async function regrant() {
    if (folder && (await requestFolderPermission(folder.handle))) setFolder({ ...folder, granted: true });
  }

  async function disconnect() {
    await forgetFolder();
    setFolder(null);
    setLastScan(null);
  }

  /**
   * 저장·바꿈·건너뜀이면 그 결과, 사람이 골라야 하거나 실패하면 null.
   * manual: 같은 날 값이 다르면 기존 값을 보여 주고 멈춘다. auto: 설정대로 처리. replace: 보여 준 기존 값을 바꾼다.
   */
  async function confirm(x: Item, how: "manual" | "auto" | "replace" = "manual"): Promise<Outcome | null> {
    update(x.key, { status: "saving" });
    const finish = async (what: Outcome) => {
      if (x.fromFolder) await markDone(x.key);
      remove(x.key);
      if (what !== "skipped") queryClient.invalidateQueries({ queryKey: ["patient", x.patientId] });
      return what;
    };
    try {
      const body = { date: x.date, instrument_id: x.instrumentId, od: Number(x.od), os: Number(x.os) };
      let existing = how === "replace" ? x.existing : undefined;
      if (!existing) {
        const detail = await getPatientDetail(x.patientId);
        existing = (detail?.measurement ?? []).find(
          (v: { date: string }) => String(v.date).slice(0, 10) === x.date,
        ) as Item["existing"];
      }
      const act = dupAction(existing, body, how, latest.current.dupMode);
      if (act === "skip") return await finish("skipped");
      if (act === "ask") {
        update(x.key, { status: "ready", existing: { id: existing!.id, od: existing!.od, os: existing!.os } });
        return null;
      }
      if (act === "replace") {
        await updateMeasurement(existing!.id, body);
        return await finish("replaced");
      }
      await registerMeasurement({ patient_id: x.patientId, ...body });
      return await finish("saved");
    } catch (e) {
      console.error(e);
      update(x.key, { status: "ready", error: t("저장하지 못했습니다", "Could not save") });
      return null;
    }
  }

  function pickRange(v: "recent" | "all") { setRange(v); savePref(RANGE_KEY, v); }
  function pickDup(v: "skip" | "replace") { setDupMode(v); savePref(DUP_KEY, v); }

  function toggleAuto(on: boolean) {
    setAutoSave(on);
    try { localStorage.setItem(AUTO_KEY, on ? "1" : "0"); } catch { /* 저장 못 해도 이번 화면에선 켜짐 */ }
  }

  // 새 환자 등록 직후: 방금 만든 환자를 골라 두고, 값이 다 맞으면 바로 저장까지 한다.
  async function onPatientCreated(key: string, reg: string) {
    let list: Patient[];
    try {
      list = await queryClient.fetchQuery({
        queryKey: ["patient", "created_at", "desc"],
        queryFn: () => getPatients("created_at", "desc"),
        staleTime: 0,
      });
    } catch (e) {
      console.error(e);
      // 환자는 만들어졌다. 목록이 다시 오면 위 매칭 효과가 고르니, 줄에 번호만 맞춰 두고 알린다.
      update(key, {
        regNo: reg,
        error: t("환자는 등록됐습니다. 잠시 뒤 환자를 골라 저장해 주세요", "Patient registered. Select it and save."),
      });
      return;
    }
    const p = list.find((q) => normalizeRegNo(q.registration_number) === normalizeRegNo(reg));
    // 네트워크를 기다리는 사이 줄이 바뀌었을 수 있어 최신 줄로 판단한다.
    const cur = latest.current.items.find((i) => i.key === key);
    if (!cur) return;
    const next = { ...cur, regNo: reg, patientId: p?.id ?? "", existing: undefined, error: undefined };
    update(key, { regNo: reg, patientId: next.patientId, existing: undefined, error: undefined });
    if (canSave(next) && !next.guessedDevice) await confirm(next);
  }

  async function skip(x: Item) {
    if (x.fromFolder) await markDone(x.key);
    remove(x.key);
  }

  function onDrop(files: FileList | null) {
    for (const f of Array.from(files ?? [])) {
      if (/\.(jpe?g|png|pdf)$/i.test(f.name)) processFile(f, false);
    }
  }

  const rows = items.filter((x) => x.status !== "other");
  const others = items.filter((x) => x.status === "other");
  const regOf = (id?: string) => patients.find((p) => p.id === id)?.registration_number;

  // 폴더를 연결한 사람에게만(다른 의사에겐 상관없는 안내).
  const discardHint = (
    <Dialog open={hint && !!folder} onClose={() => setHint(false)} fullWidth maxWidth="xs">
      <DialogTitle>{t("결과 읽기가 멈춰 있었습니다", "Result reading was paused")}</DialogTitle>
      <DialogContent>
        <p>{t("크롬이 한동안 안 본 이 탭을 잠재워서, 그동안 결과 폴더를 읽지 못했습니다. 지금은 다시 읽고 있습니다.",
          "Chrome put this tab to sleep, so the results folder was not read meanwhile. It is reading again now.")}</p>
        <p>{t("다른 창을 보고 있어도 계속 읽게 하려면:", "To keep reading in the background:")}<br />
          <b>{t("크롬 설정 → 성능 → \"항상 활성 상태로 유지할 사이트\"", "Chrome Settings → Performance → \"Always keep these sites active\"")}</b>
          {t(`에 ${window.location.host} 추가`, ` → add ${window.location.host}`)}</p>
      </DialogContent>
      <DialogActions>
        <GhostButton onClick={() => { savePref(HINT_OFF_KEY, "1"); setHint(false); }}>{t("다시 보지 않기", "Don't show again")}</GhostButton>
        <SmallButton onClick={() => setHint(false)}>{t("확인", "OK")}</SmallButton>
      </DialogActions>
    </Dialog>
  );

  if (!slot) {
    // 크롬을 다시 켜면 폴더 권한을 다시 물어야 한다. 환자 목록이 아닌 화면에서도 알아야 읽기가 멈춘 줄 안다.
    if (folder && !folder.granted) {
      return (
        <>
          {discardHint}
          <AlertBadge type="button" onClick={regrant}>
            {t("안축장 결과 폴더를 다시 허용해 주세요", "Allow the axial results folder again")}
          </AlertBadge>
        </>
      );
    }
    const waiting = items.filter((x) => x.status === "ready" || x.status === "error").length;
    return (
      <>
        {discardHint}
        {waiting > 0 && (
          <Badge to="/axial_length_growth/healthcare_professional">
            {t(`안축장 결과 확인 대기 ${waiting}건`, `${waiting} axial result(s) to review`)} →
          </Badge>
        )}
      </>
    );
  }

  return createPortal(
    <Panel
      $over={dragOver}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); onDrop(e.dataTransfer.files); }}
    >
      <Head>
        <strong>{t("안축장 결과 자동 입력", "Axial length auto import")}</strong>
        <Row>
          {!supported ? (
            <Muted>{t("이 브라우저는 폴더 연결을 지원하지 않습니다 (크롬·엣지 사용). 파일을 끌어다 놓아 주세요.",
              "Folder connection needs Chrome or Edge. Drop files here instead.")}</Muted>
          ) : folder == null ? (
            <SmallButton onClick={connect}>{t("결과 폴더 연결", "Connect results folder")}</SmallButton>
          ) : !folder.granted ? (
            <>
              <Muted>{t(`'${folder.handle.name}' 폴더를 다시 허용해 주세요`, `Allow '${folder.handle.name}' again`)}</Muted>
              <SmallButton onClick={regrant}>{t("다시 허용", "Allow")}</SmallButton>
              <GhostButton onClick={disconnect}>{t("연결 해제", "Disconnect")}</GhostButton>
            </>
          ) : (
            <>
              <Muted>
                {t("연결됨", "Connected")}: <b>{folder.handle.name}</b>
                {lastScan && ` · ${t("마지막 확인", "last checked")} ${lastScan.toLocaleTimeString()}`}
              </Muted>
              <GhostButton onClick={disconnect}>{t("연결 해제", "Disconnect")}</GhostButton>
            </>
          )}
          <AutoLabel title={t("병록번호가 정확히 맞는 기존 환자는 확인 없이 바로 저장합니다. 번호가 애매하거나, 값이 이상하거나, 장비를 결과지에서 못 읽으면 확인을 기다립니다.",
            "Saves without confirmation when the registration # matches exactly one patient and values look valid.")}>
            <input type="checkbox" checked={autoSave} onChange={(e) => toggleAuto(e.target.checked)} />
            {t("자동 저장", "Auto-save")}
          </AutoLabel>
          {autoSave && (
            <AutoLabel title={t("자동 저장 중 같은 날 측정이 이미 있고 값이 다를 때. 값이 같으면 늘 건너뜁니다.",
              "When auto-saving and a different value already exists on that date. Identical values are always skipped.")}>
              {t("같은 날 값이 있으면", "If date exists")}
              <select value={dupMode} onChange={(e) => pickDup(e.target.value as "skip" | "replace")}>
                <option value="skip">{t("건너뛰기", "Skip")}</option>
                <option value="replace">{t("새 값으로 바꾸기", "Replace")}</option>
              </select>
            </AutoLabel>
          )}
          {folder && (
            <AutoLabel title={t("과거 전체: 날짜 제한 없이 하위 폴더까지 읽습니다. 처음 한 번은 오래 걸립니다.",
              "All past: reads every file including subfolders. The first pass takes a while.")}>
              {t("불러올 기간", "Range")}
              <select value={range} onChange={(e) => pickRange(e.target.value as "recent" | "all")}>
                <option value="recent">{t("최근 7일", "Last 7 days")}</option>
                <option value="all">{t("과거 전체 (하위 폴더 포함)", "All past (with subfolders)")}</option>
              </select>
            </AutoLabel>
          )}
          <label>
            <PickLink>{t("파일 선택", "Choose files")}</PickLink>
            <input type="file" multiple accept=".jpg,.jpeg,.png,.pdf" hidden
              onChange={(e) => { onDrop(e.target.files); e.target.value = ""; }} />
          </label>
        </Row>
      </Head>

      {savedLog.length > 0 && (
        <SavedList>
          {savedLog.map((l) => (
            <li key={l.key + l.at.getTime()}>
              {l.what === "saved" ? t("자동 저장", "Auto-saved")
                : l.what === "replaced" ? t("기존 값 바꿈", "Replaced")
                : t("이미 있어 건너뜀", "Skipped (exists)")} {l.at.toLocaleTimeString()} · {l.reg} · {l.date} · OD {l.od} / OS {l.os}
            </li>
          ))}
        </SavedList>
      )}

      {rows.length === 0 ? (
        <Muted>{t("결과 파일(JPG·PNG·PDF)을 여기에 끌어다 놓아도 됩니다.", "You can also drop result files (JPG, PNG, PDF) here.")}</Muted>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("결과지", "Report")}</th>
              <th>{t("환자", "Patient")}</th>
              <th>{t("검사일", "Date")}</th>
              <th>OD</th>
              <th>OS</th>
              <th>{t("장비", "Instrument")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => {
              const busy = x.status === "reading" || x.status === "saving";
              return (
                <tr key={x.key}>
                  <td>
                    <a href={x.url} target="_blank" rel="noreferrer" title={x.file.name}>
                      {/\.pdf$/i.test(x.file.name) ? <PdfBadge>PDF</PdfBadge> : <Thumb src={x.url} alt="" />}
                    </a>
                    <FileName>{x.file.name}</FileName>
                  </td>
                  {x.status === "reading" ? (
                    <td colSpan={5}><Muted>{t("읽는 중…", "Reading…")}</Muted></td>
                  ) : x.status === "error" && !x.regNo && !x.od ? (
                    <td colSpan={5}><Warn>{x.error}</Warn></td>
                  ) : (
                    <>
                      <td>
                        <select value={x.patientId} disabled={busy}
                          onChange={(e) => update(x.key, { patientId: e.target.value, existing: undefined })}>
                          <option value="">{t("환자 선택", "Select patient")}{x.regNo ? ` (${x.regNo})` : ""}</option>
                          {patients.map((p) => <option key={p.id} value={p.id}>{p.registration_number}</option>)}
                        </select>
                        {/* 고른 환자와 결과지 번호가 다를 수 있으니 읽은 번호를 늘 보인다. */}
                        <Muted style={{ display: "block", fontSize: 12 }}>
                          {t("결과지 번호", "Read ID")}: {x.regNo ?? "-"}
                        </Muted>
                        {!x.patientId && x.suggestId ? (
                          <SuggestBtn type="button" disabled={busy}
                            onClick={() => update(x.key, { patientId: x.suggestId!, existing: undefined })}>
                            {t(`비슷한 번호: ${regOf(x.suggestId)} 선택`, `Similar: ${regOf(x.suggestId)} — select`)}
                          </SuggestBtn>
                        ) : !x.patientId && (
                          <>
                            <Warn>{t("병록번호와 일치하는 환자가 없습니다", "No matching patient")}</Warn>
                            <SuggestBtn type="button" disabled={busy} onClick={() => setNewFor(x)}>
                              {t("새 환자로 등록", "Register as new patient")}
                            </SuggestBtn>
                          </>
                        )}
                      </td>
                      <td>
                        <input type="date" value={x.date} disabled={busy}
                          onChange={(e) => update(x.key, { date: e.target.value, existing: undefined })} />
                      </td>
                      <td>
                        <NumIn value={x.od} disabled={busy} $bad={!validAl(x.od)}
                          onChange={(e) => update(x.key, { od: e.target.value })} />
                      </td>
                      <td>
                        <NumIn value={x.os} disabled={busy} $bad={!validAl(x.os)}
                          onChange={(e) => update(x.key, { os: e.target.value })} />
                      </td>
                      <td>
                        <select value={x.instrumentId} disabled={busy}
                          onChange={(e) => update(x.key, { instrumentId: e.target.value, guessedDevice: false })}>
                          <option value="">{t("장비 선택", "Select")}</option>
                          {instruments.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                        </select>
                        {x.guessedDevice && (
                          <Muted style={{ display: "block", fontSize: 12 }}>
                            {t("결과지에서 장비를 못 읽어 기본 장비를 넣었습니다", "Device not read; default filled in")}
                          </Muted>
                        )}
                      </td>
                    </>
                  )}
                  <td>
                    <Actions>
                      {x.status !== "reading" && x.status !== "error" && (
                        <SmallButton disabled={!canSave(x)} onClick={() => confirm(x, x.existing ? "replace" : "manual")}>
                          {x.status === "saving" ? "…" : x.existing ? t("기존 값 바꾸기", "Replace") : t("확인", "Confirm")}
                        </SmallButton>
                      )}
                      <GhostButton disabled={busy} onClick={() => skip(x)}>
                        {t("건너뛰기", "Skip")}
                      </GhostButton>
                    </Actions>
                    {x.existing && (
                      <Warn>
                        {t("이 날짜에 이미 있음", "Already on this date")}: OD {x.existing.od?.toFixed(2) ?? "-"} / OS {x.existing.os?.toFixed(2) ?? "-"}
                      </Warn>
                    )}
                    {x.status === "ready" && x.error && <Warn>{x.error}</Warn>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      {discardHint}
      {newFor && (
        <NewPatientDialog
          item={newFor}
          onClose={() => setNewFor(null)}
          saveAfter={canSave({ ...newFor, patientId: "-" }) && !newFor.guessedDevice}
          onCreated={async (reg) => { const key = newFor.key; setNewFor(null); await onPatientCreated(key, reg); }}
        />
      )}

      {others.length > 0 && (
        <details>
          <summary><Muted>{t(`안축장 결과로 읽히지 않은 파일 ${others.length}개`, `${others.length} file(s) not read as axial length`)}</Muted></summary>
          {others.map((x) => (
            <Row key={x.key} style={{ marginTop: 8 }}>
              <a href={x.url} target="_blank" rel="noreferrer">{x.file.name}</a>
              <SuggestBtn type="button" onClick={() => update(x.key, { status: "ready" })}>
                {t("직접 입력", "Enter manually")}
              </SuggestBtn>
              <SuggestBtn type="button" onClick={() => remove(x.key)}>{t("숨기기", "Hide")}</SuggestBtn>
            </Row>
          ))}
        </details>
      )}
    </Panel>,
    slot,
  );
}

// 결과지에서 읽은 병록번호·생년월일·성별을 채운 등록 창. 직원이 보고 고친 뒤 등록한다
// (생년월일이 틀리면 백분위가 다 틀어지므로 자동으로 만들지 않는다).
function NewPatientDialog({ item, saveAfter, onClose, onCreated }: {
  item: Item;
  /** 줄의 검사일·안축장·장비가 다 맞아 등록 뒤 바로 저장할 수 있나 */
  saveAfter: boolean;
  onClose: () => void;
  onCreated: (registrationNumber: string) => Promise<void>;
}) {
  const { user } = useContext(UserContext);
  const { language } = useLanguage();
  const t = (ko: string, en: string) => (language === "ko" ? ko : en);
  const ethnicityQuery = useQuery({ queryKey: ["ethnicity"], queryFn: getEthnicityList, staleTime: Infinity });
  const ethnicities: { id: string; name: string }[] = ethnicityQuery.data ?? [];
  const [reg, setReg] = useState(item.regNo ?? "");
  const [dob, setDob] = useState(item.dob);
  const [sex, setSex] = useState(item.sex);
  const [ethnicity, setEthnicity] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const ethnicityId = ethnicity || user?.healthcare_professional?.default_ethnicity_id || ethnicities[0]?.id || "";

  async function submit() {
    if (!reg.trim() || !dob || !ethnicityId) {
      setError(t("병록번호와 생년월일을 입력해 주세요", "Enter registration # and date of birth"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      await registerPatient({
        registration_number: reg.trim(), date_of_birth: dob, ethnicity_id: ethnicityId, sex: sex || undefined,
      });
      await onCreated(reg.trim());
    } catch (e) {
      const code = (e as { code?: number }).code;
      // 같은 병원 같은 번호는 DB 유니크에 걸려 400 으로 온다(입력칸은 위에서 이미 확인).
      setError(code === 400 || code === 409
        ? t("같은 병록번호 환자가 이미 있는지 확인해 주세요", "A patient with this registration # may already exist")
        : t("등록하지 못했습니다", "Could not register"));
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{t("새 환자 등록", "Register patient")}</DialogTitle>
      <DialogContent>
        <Form>
          <label>{t("병록번호", "Registration #")}<input value={reg} onChange={(e) => setReg(e.target.value)} /></label>
          <label>{t("생년월일", "Date of birth")}<input type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></label>
          <label>{t("성별", "Sex")}
            <select value={sex} onChange={(e) => setSex(e.target.value as Item["sex"])}>
              <option value="male">{t("남", "Male")}</option>
              <option value="female">{t("여", "Female")}</option>
              <option value="">{t("없음", "N/A")}</option>
            </select>
          </label>
          {!sex && <Muted style={{ fontSize: 12 }}>
            {t("성별이 없으면 성장 곡선·백분위가 표시되지 않습니다. 나중에 환자 정보에서 채울 수 있습니다.",
              "Without sex, growth curves and percentiles are hidden until it is filled in.")}
          </Muted>}
          <label>{t("인종", "Ethnicity")}
            <select value={ethnicityId} onChange={(e) => setEthnicity(e.target.value)}>
              {ethnicities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
          {error && <Warn>{error}</Warn>}
        </Form>
      </DialogContent>
      <DialogActions>
        <GhostButton onClick={onClose} disabled={saving}>{t("취소", "Cancel")}</GhostButton>
        <SmallButton onClick={submit} disabled={saving}>{saving ? "…" : saveAfter ? t("등록하고 저장", "Register & save") : t("등록", "Register")}</SmallButton>
      </DialogActions>
    </Dialog>
  );
}

const Form = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: #6e6e73; }
  input, select { height: 40px; padding: 0 10px; font-size: 16px; border: 1px solid #d0d0d5; border-radius: 8px; color: #1d1d1f; }
`;

const badgeCss = css`
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 1000;
  padding: 12px 18px;
  border-radius: 999px;
  background: #00B167;
  color: white;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
`;
const Badge = styled(Link)`${badgeCss}`;
const AlertBadge = styled.button`
  ${badgeCss}
  border: 0;
  cursor: pointer;
  background: #d93025;
`;

const Panel = styled.div<{ $over: boolean }>`
  border: 1px dashed ${(p) => (p.$over ? "#00B167" : "#d0d0d5")};
  background: ${(p) => (p.$over ? "#f0faf5" : "white")};
  border-radius: 16px;
  padding: 16px 20px;
  margin-bottom: 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
`;
const Head = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
`;
const Row = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;
const Muted = styled.span`
  color: #6e6e73;
  font-size: 14px;
`;
const Warn = styled.div`
  color: #d93025;
  font-size: 12px;
  margin-top: 4px;
`;
const SmallButton = styled(PrimaryButton)`
  height: 36px;
  padding: 0 16px;
  white-space: nowrap;
`;
const GhostButton = styled(SmallButton)`
  background: white;
  color: #1d1d1f;
  border: 1px solid #d0d0d5;
  &:hover { background: #f5f5f7; opacity: 1; }
`;
const Actions = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: nowrap;
`;
const SuggestBtn = styled.button`
  background: none;
  border: none;
  padding: 0;
  margin-top: 4px;
  color: #00B167;
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
`;
const AutoLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: #1d1d1f;
  cursor: pointer;
  input { width: 18px; height: 18px; accent-color: #00B167; }
  select { height: 32px; border-radius: 6px; }
`;
const SavedList = styled.ul`
  margin: 0 0 12px;
  padding: 8px 12px;
  list-style: none;
  background: #f0faf5;
  border-radius: 8px;
  font-size: 13px;
  color: #1d1d1f;
  li + li { margin-top: 2px; }
`;
const PickLink = styled.span`
  color: #00B167;
  font-size: 14px;
  cursor: pointer;
  text-decoration: underline;
`;
const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  th { text-align: left; color: #6e6e73; font-weight: 500; padding: 6px 8px; }
  td { padding: 10px 8px; border-top: 1px solid #f0f0f0; vertical-align: top; }
  /* 입력칸·버튼 높이를 36px 로 맞춰 한 줄에 나란히 선다 */
  select, input { height: 36px; box-sizing: border-box; padding: 0 8px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; }
  select { max-width: 200px; }
`;
const NumIn = styled.input.attrs({ inputMode: "decimal" })<{ $bad: boolean }>`
  width: 72px;
  border-color: ${(p) => (p.$bad ? "#d93025" : "#e0e0e0")} !important;
`;
// 결과지는 글자가 위쪽에 몰려 있어 가운데를 자르면 하얗게만 보인다 - 왼쪽 위를 보인다.
const Thumb = styled.img`
  width: 64px;
  height: 48px;
  object-fit: cover;
  object-position: top left;
  border-radius: 6px;
  border: 1px solid #e0e0e0;
`;
const PdfBadge = styled.span`
  display: inline-flex;
  width: 64px;
  height: 48px;
  align-items: center;
  justify-content: center;
  background: #f5f5f7;
  border-radius: 6px;
  font-weight: 700;
  color: #6e6e73;
`;
const FileName = styled.div`
  font-size: 11px;
  color: #86868b;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;
