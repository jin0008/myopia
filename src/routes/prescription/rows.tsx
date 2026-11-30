import { fmtD } from "../../lib/rx";
import type { PrescriptionListItem } from "../../api/prescription";

/* 처방 목록 줄 - 발행 화면(지난 처방·최근 발행)과 환자 차트가 같이 쓴다. */

/** 표 위·목록의 작은 보조 버튼(직접 입력, ±Cyl 변환, 불러오기). */
export const miniBtn: React.CSSProperties = {
  fontSize: 12, fontWeight: 600, padding: "4px 10px", borderRadius: 14, cursor: "pointer",
  border: "1px solid #d5dce4", background: "white", color: "#1f5f8b", fontFamily: "inherit",
};

/** 목록 한 줄 요약: "OD -2.25 -0.50×180 / OS -2.00". */
export function rxSummary(r: PrescriptionListItem): string {
  const one = (eye: "od" | "os") => {
    const sph = fmtD(r.far[`sph_${eye}`]);
    const cyl = fmtD(r.far[`cyl_${eye}`]);
    const axis = r.far[`axis_${eye}`];
    return [sph || "-", cyl && `${cyl}${axis != null ? `×${axis}` : ""}`].filter(Boolean).join(" ");
  };
  return `OD ${one("od")} / OS ${one("os")}${r.add_od != null ? ` · ADD ${fmtD(r.add_od)}` : ""}`;
}

/** 처방 목록 줄. [불러오기] 는 지난 도수를 입력칸에 채운다. */
export function RxRows({ rows, onLoad, onPrint, compact }: { rows: PrescriptionListItem[]; onLoad?: (r: PrescriptionListItem) => void; onPrint: (id: string) => void; compact?: boolean }) {
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {rows.map((r) => (
        <li key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: compact ? "7px 10px" : "10px 14px", borderTop: "1px solid #eee", gap: 10, fontSize: compact ? 13 : 14 }}>
          <span style={{ minWidth: 0 }}>
            {!compact && <><b>{r.registration_number}</b> · </>}
            {r.prescribed_on} · {r.prescriber_name}
            <span style={{ color: "#5d6b7a", fontSize: compact ? 12.5 : 13 }}> · {rxSummary(r)}{r.remark_tags.length ? ` · ${r.remark_tags.join(", ")}` : ""}</span>
          </span>
          <span style={{ display: "flex", gap: 6, flex: "none" }}>
            {onLoad && <button type="button" style={miniBtn} onClick={() => onLoad(r)}>불러오기</button>}
            <button type="button" style={{ ...miniBtn, color: "#1b2430" }} onClick={() => onPrint(r.id)}>다시 인쇄</button>
          </span>
        </li>
      ))}
    </ul>
  );
}

