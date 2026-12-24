// 차트에서 바로 다른 환자 차트로 - 목록(근시성장곡선)으로 돌아가지 않게(김응수 교수 요청).
// 검색 규칙은 환자 목록과 같다(그대로 포함, 또는 앞자리 0·하이픈·대소문자 무시).
import { useState } from "react";
import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import styled from "styled-components";
import { getPatients } from "../../api/patient";
import { normalizeRegNo } from "../../lib/axial_import/parse";
import { useLanguage } from "../../lib/language_context";

type P = { id: string; registration_number: string };

export function PatientJump() {
  const { language } = useLanguage();
  const ko = language === "ko";
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  // 목록은 칸을 눌렀을 때 받고 5분은 다시 받지 않는다(환자 목록 조회는 감사 로그가 남는다).
  const { data, isLoading } = useQuery<P[]>({
    queryKey: ["patient", "created_at", "desc"],
    queryFn: () => getPatients("created_at", "desc"),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const text = q.trim();
  const n = normalizeRegNo(text);
  const hits = text
    ? (data ?? []).filter((p) => p.registration_number.includes(text) || normalizeRegNo(p.registration_number).includes(n)).slice(0, 8)
    : [];

  function go(p: P) {
    setQ("");
    setOpen(false);
    navigate(`/chart/${p.id}?edit=true`);
  }
  // Enter: 번호가 똑같은 한 명, 아니면 후보가 한 명일 때만 바로 간다.
  function enter() {
    const exact = hits.filter((p) => normalizeRegNo(p.registration_number) === n);
    if (exact.length === 1) go(exact[0]);
    else if (hits.length === 1) go(hits[0]);
  }

  return (
    <Wrap>
      <input
        value={q}
        placeholder={ko ? "병록번호 찾기" : "Find registration #"}
        aria-label={ko ? "병록번호 찾기" : "Find registration #"}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") enter();
          if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && text && (
        <List>
          {isLoading ? (
            <li><span>…</span></li>
          ) : hits.length ? (
            hits.map((p) => (
              <li key={p.id}>
                {/* mousedown 을 막아 blur 로 목록이 먼저 닫히지 않게 */}
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(p)}>
                  {p.registration_number}
                </button>
              </li>
            ))
          ) : (
            <li><span>{ko ? "일치하는 환자가 없습니다" : "No matching patient"}</span></li>
          )}
        </List>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`
  position: relative;
  flex: 0 0 220px;
  input {
    width: 100%;
    height: 100%;
    min-height: 36px;
    padding: 0 16px;
    border: 1px solid #d0d0d5;
    border-radius: 24px;
    font-size: 14px;
    box-sizing: border-box;
  }
`;
const List = styled.ul`
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 20;
  margin: 0;
  padding: 4px 0;
  list-style: none;
  background: white;
  border: 1px solid #d0d0d5;
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1);
  button, span {
    display: block;
    width: 100%;
    padding: 8px 16px;
    text-align: left;
    font-size: 14px;
    background: none;
    border: 0;
  }
  button { cursor: pointer; }
  button:hover { background: #f5f5f7; }
  span { color: #6e6e73; }
`;
