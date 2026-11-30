import { useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { UserContext } from "../App";
import { jsonFetchWithSession } from "../lib/fetch";
import { API_ROOT } from "../api/root";

/**
 * 새 기능 안내(팝업·화살표)를 계정마다 한 번만 띄운다. 본 것은 서버(user.seen_tips)에
 * 적는다 - 의사들은 진료실·집 PC 를 오가서 브라우저에 적으면 PC 마다 또 뜬다.
 * 닫는 순간 화면에서는 바로 지우고, 서버 기록이 실패해도 막지 않는다(다음에 한 번 더 뜰 뿐).
 */
export function useTip(key: string, enabled = true): [boolean, () => void] {
  const { user } = useContext(UserContext);
  const qc = useQueryClient();
  const [closed, setClosed] = useState(false);
  const seen: string[] = user?.seen_tips ?? [];
  const show = enabled && !!user && !closed && !seen.includes(key);
  const dismiss = () => {
    setClosed(true);
    qc.setQueryData(["currentUser"], (u: any) => (u ? { ...u, seen_tips: [...(u.seen_tips ?? []), key] } : u));
    jsonFetchWithSession(API_ROOT + `/auth/tips/${key}`, { method: "POST" }, undefined, false).catch(() => {});
  };
  return [show, dismiss];
}

/** 화면 가운데 안내 창. Esc·바깥 누르기·닫기로 닫힌다. */
export function TipModal({ title, children, actions, onClose }: { title: string; children: ReactNode; actions: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      role="presentation"
      onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        style={{ background: "white", borderRadius: 20, width: "min(760px, 100%)", maxHeight: "90vh", overflow: "auto", padding: "28px 28px 22px", boxShadow: "0 20px 60px rgba(0,0,0,.25)" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18 }}>
          <span style={{ background: "#F97316", color: "white", fontSize: 12, fontWeight: 800, borderRadius: 10, padding: "2px 8px" }}>NEW</span>
          <h2 style={{ margin: 0, fontSize: 21 }}>{title}</h2>
        </div>
        {children}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 22, flexWrap: "wrap" }}>{actions}</div>
      </div>
    </div>
  );
}

/**
 * 버튼 바로 아래에 붙는 말풍선과 위쪽 화살표. 감싼 요소 기준으로 자리를 잡는다.
 * 말풍선 오른쪽 끝을 버튼 오른쪽에 맞춘다 - 버튼이 제목 줄 끝 쪽이라 왼쪽으로 펼쳐야 화면 안에 든다.
 */
export function TipBubble({ show, children, onClose, target }: { show: boolean; children: ReactNode; onClose: () => void; target: ReactNode }) {
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      {target}
      {show && (
        <span
          role="status"
          style={{ position: "absolute", top: "calc(100% + 14px)", left: 0, zIndex: 20, width: 300, background: "#1f2937", color: "white", borderRadius: 12, padding: "12px 14px", fontSize: 13.5, lineHeight: 1.55, boxShadow: "0 8px 24px rgba(0,0,0,.2)" }}
        >
          <style>{"@keyframes tipBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}"}</style>
          <span aria-hidden style={{ position: "absolute", top: -8, left: 40, width: 0, height: 0, borderLeft: "8px solid transparent", borderRight: "8px solid transparent", borderBottom: "8px solid #1f2937", animation: "tipBob 1.2s ease-in-out infinite" }} />
          {children}
          <span style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <button type="button" onClick={onClose} style={{ background: "#F97316", color: "white", border: 0, borderRadius: 8, padding: "5px 12px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
              확인
            </button>
          </span>
        </span>
      )}
    </span>
  );
}
