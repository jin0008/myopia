import { useContext } from "react";
import { useNavigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";

import { UserContext } from "../../App";
import { listPrescriptions } from "../../api/prescription";
import { RxRows } from "../prescription/rows";
import { TreatmentListHeader } from "./styles";

/** 이 병원에서 발행한 안경처방전. 보호자 입력(PrescriptionList)과 따로 보인다 - 출처가 다르다. */
export function HospitalRxList({ regNo }: { regNo?: string }) {
  const { user } = useContext(UserContext);
  const { patientId } = useParams();
  const navigate = useNavigate();
  const can = !!user?.rx_pilot && !!user?.healthcare_professional?.approved;
  const q = useQuery({
    queryKey: ["prescriptions", "patient", patientId],
    queryFn: () => listPrescriptions(patientId!),
    enabled: can && !!patientId,
  });
  if (!can) return null;
  return (
    <div style={{ marginBottom: 24 }}>
      <TreatmentListHeader>
        <h1 style={{ fontWeight: "normal" }}>안경처방전 (병원 발행)</h1>
        <button
          type="button"
          onClick={() => navigate("/prescription", { state: { regNo } })}
          style={{ padding: "8px 16px", borderRadius: 20, border: 0, background: "#1f5f8b", color: "white", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
        >
          새 처방 발행
        </button>
      </TreatmentListHeader>
      {q.data?.length ? (
        <div style={{ background: "white", borderRadius: 12, overflow: "hidden" }}>
          <RxRows rows={q.data} onPrint={(id) => navigate(`/prescription/${id}/print`)} compact />
        </div>
      ) : (
        "No Data"
      )}
    </div>
  );
}
