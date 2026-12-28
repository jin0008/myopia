import { useEffect, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router";

import { partnerLogin, partnerSignup } from "../../api/partner";
import { PREFILL_KEY } from "../../components/partner_invite";

export default function PartnerSignup() {
  const nav = useNavigate();
  // 병원인지 안경원인지 먼저 고른다. 뒤에 나오는 말이 전부 여기서 갈린다 -
  // 안경점 사장에게 "병원명"을 묻거나 병원 프로필 이야기를 하면, 잘못
  // 들어온 줄 알고 나간다.
  const [kind, setKind] = useState<"hospital" | "optical">("hospital");
  // myopia 의사 계정의 '파트너 가입' 버튼이 병원명·이름·이메일을 남겨 둔다
  // (components/partner_invite). 고칠 수 있는 초깃값일 뿐이고, 읽으면 지운다.
  // 지우는 것은 effect 에서 - 개발 모드(StrictMode)는 초깃값 함수를 두 번 불러,
  // 읽으면서 지우면 두 번째가 빈 값을 받는다.
  const [form, setForm] = useState(() => ({ ...readPrefill(), password: "" }));
  useEffect(() => {
    try {
      localStorage.removeItem(PREFILL_KEY);
    } catch {
      // 저장소가 막혀 있으면 애초에 남은 것도 없다.
    }
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const set = (k: keyof typeof form) => (e: any) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const canSubmit =
    form.hospital_name.trim() &&
    form.contact_name.trim() &&
    form.email.trim() &&
    form.password.length >= 8;

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      await partnerSignup({
        email: form.email.trim(),
        password: form.password,
        contact_name: form.contact_name.trim(),
        hospital_name: form.hospital_name.trim(),
        business_kind: kind,
      });
    } catch (e: any) {
      setError(e?.message ?? "가입 실패");
      setBusy(false);
      return;
    }
    // 가입하고 나가면 인증 신청까지 오지 않는다. 다시 로그인해야 안내가
    // 보였기 때문이다. 방금 넣은 비밀번호로 바로 들어가 인증 화면을 연다.
    // 로그인이 막히면(서버 사정) 가입은 됐으니 완료 화면에서 안내한다.
    try {
      await partnerLogin(form.email.trim(), form.password);
      nav("/partner/verification", { replace: true, state: { justSignedUp: true } });
    } catch {
      setDone(true);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div style={wrap}>
        <div style={card}>
          <h1 style={{ marginTop: 0 }}>가입 신청 완료</h1>
          {/* 예전 문구("승인 과정에서 연락드립니다")는 서류 인증이 생기기 전
              것이었다. 업체는 연락을 기다리고 운영자에게는 신청이 없어, 둘 다
              멈춰 있었다. 업체가 할 일을 여기서 말한다. */}
          <p style={{ color: "#374151" }}>
            <b>다음 단계: 업체 인증을 신청해 주세요.</b>
            <br />
            로그인한 뒤 '업체 인증하러 가기'에서{" "}
            {kind === "hospital"
              ? "의료기관 개설신고증명서(또는 사업자등록증)"
              : "안경업소 개설등록증(또는 사업자등록증)"}
            를 올려 주시면, 확인 후 승인해 드립니다.
          </p>
          <p style={{ color: "#6b7280", fontSize: 14 }}>
            {kind === "hospital"
              ? "인증이 끝나야 병원 프로필이 앱에 노출됩니다. 프로필은 인증 전에도 미리 작성해 둘 수 있어요."
              : "인증이 끝나야 프리미엄 노출을 신청하실 수 있습니다."}
          </p>
          <button style={btn} onClick={() => nav("/partner/login")}>
            로그인하고 업체 인증하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={wrap}>
      <div style={card}>
        <h1 style={{ marginTop: 0 }}>파트너 가입</h1>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {(["hospital", "optical"] as const).map((k) => (
            <button
              key={k}
              type="button"
              style={kindBtn(kind === k)}
              onClick={() => setKind(k)}
            >
              {k === "hospital" ? "병원" : "안경원"}
            </button>
          ))}
        </div>
        {/* 이름표를 단다. 안내 문구만 있으면 값이 미리 채워졌을 때(의사 계정의
            '파트너 가입' 버튼) 칸마다 무엇인지 보이지 않는다. */}
        <label style={field}>
          <span style={lbl}>{kind === "hospital" ? "병원명" : "안경원 이름"}</span>
          <input
            style={inp}
            placeholder={kind === "hospital" ? "예: 밝은눈안과" : "예: 밝은눈안경"}
            value={form.hospital_name}
            onChange={set("hospital_name")}
          />
        </label>
        <label style={field}>
          <span style={lbl}>담당자 이름</span>
          <input style={inp} placeholder="담당자 이름" value={form.contact_name} onChange={set("contact_name")} />
        </label>
        <label style={field}>
          <span style={lbl}>이메일 (로그인 아이디)</span>
          <input style={inp} type="email" placeholder="이메일" value={form.email} onChange={set("email")} />
        </label>
        <label style={field}>
          <span style={lbl}>비밀번호</span>
          <input
            style={inp}
            type="password"
            placeholder="8자 이상"
            value={form.password}
            onChange={set("password")}
          />
        </label>
        {error && <p style={{ color: "#b3261e", fontSize: 13 }}>{error}</p>}
        <button style={{ ...btn, opacity: canSubmit && !busy ? 1 : 0.5 }} disabled={!canSubmit || busy} onClick={submit}>
          {busy ? "가입 중…" : "가입 신청"}
        </button>
        <p style={{ fontSize: 13, textAlign: "center", marginBottom: 0 }}>
          이미 계정이 있으신가요?{" "}
          <a href="/partner/login" style={{ color: "#0d47a1" }}>
            로그인
          </a>
        </p>
      </div>
    </div>
  );
}

function kindBtn(active: boolean): CSSProperties {
  return {
    flex: 1,
    border: active ? 0 : "1px solid #d1d5db",
    background: active ? "#1a73e8" : "#fff",
    color: active ? "#fff" : "#374151",
    borderRadius: 8,
    padding: "10px 0",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
  };
}

const wrap: CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#f6f7fb",
  padding: 16,
};
const card: CSSProperties = {
  width: "100%",
  maxWidth: 380,
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 12,
  padding: 28,
  display: "flex",
  flexDirection: "column",
  gap: 10,
};
const field: CSSProperties = { display: "flex", flexDirection: "column", gap: 4 };
const lbl: CSSProperties = { fontSize: 13, fontWeight: 600, color: "#374151" };
const inp: CSSProperties = {
  padding: 11,
  border: "1px solid #ccc",
  borderRadius: 8,
  fontSize: 15,
  boxSizing: "border-box",
};
const btn: CSSProperties = {
  padding: 12,
  border: "none",
  borderRadius: 8,
  background: "#0d47a1",
  color: "#fff",
  fontSize: 15,
  fontWeight: 700,
  cursor: "pointer",
  marginTop: 4,
};

function readPrefill(): { hospital_name: string; contact_name: string; email: string } {
  const empty = { hospital_name: "", contact_name: "", email: "" };
  try {
    const raw = localStorage.getItem(PREFILL_KEY);
    if (!raw) return empty;
    const v = JSON.parse(raw);
    const str = (x: unknown) => (typeof x === "string" ? x : "");
    return { hospital_name: str(v?.hospital_name), contact_name: str(v?.contact_name), email: str(v?.email) };
  } catch {
    return empty;
  }
}
