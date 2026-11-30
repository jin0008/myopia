import { adminResetTwoFactor } from "../api/auth";
import { askDownloadReason, logDownload } from "../api/audit_log";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getHospitalList,
  getMembersByHospital,
  updateHospitalNameKo,
} from "../api/hospital";
import {
  hospitalDisplayName,
  hospitalMatches,
  hospitalOriginalNameIfDifferent,
} from "../lib/hospitalName";
import HospitalNameKoEditor from "../components/hospital_name_ko_editor";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import {
  deleteProfessional,
  updateProfessionalStatus,
} from "../api/healthcare_professional";
import { PrimaryButton, PrimaryNagativeButton } from "../components/button";
import { TopDiv } from "../components/div";
import { SearchInput, TextInput } from "../components/input";
import { UserContext } from "../App";

import downloadIcon from "../assets/download.svg";
import { getMeasurementsByHospital } from "../api/measurement";
import ExcelJS from "exceljs";
import { getEthnicityList, getInstrumentList } from "../api/static";
import AdminAuditLog from "./admin_audit_log";
import StudyAuditLog from "./study_audit_log";
import {
  AlertSetting,
  AlertSettingInput,
  getAlertSetting,
  updateAlertSetting,
} from "../api/alert_setting";
import {
  getSecuritySetting,
  updateSecuritySetting,
} from "../api/security_setting";
import {
  createStudy,
  deleteStudy,
  getStudies,
  getStudyHospitals,
  setStudyHospitals,
  updateStudy,
  type Study,
} from "../api/study";

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  & th,
  & td {
    padding: 10px 12px;
    text-align: center;
    white-space: nowrap;
  }
  & thead th {
    background: #f3f4f6;
    color: #374151;
    font-weight: 600;
    border-bottom: 1px solid #e5e7eb;
  }
  & tbody tr:nth-child(even) {
    background: #fafafa;
  }
  & tbody tr:hover {
    background: #f0f9ff;
  }
  & tbody td {
    border-bottom: 1px solid #f0f0f0;
    color: #374151;
  }
`;

const Card = styled.div`
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
  padding: 20px;
`;

const SectionTitle = styled.h2`
  margin: 0 0 16px 0;
`;

// Full-width-ish section container that widens on smaller screens so content
// isn't cramped into 80% on narrow viewports.
const AdminSection = styled.div`
  width: 80%;
  @media (max-width: 1100px) {
    width: 94%;
  }
`;

// Top row (hospital list + member list) wraps to a single column when narrow.
const TopRow = styled.div`
  display: flex;
  width: 80%;
  gap: 24px;
  align-items: flex-start;
  flex-wrap: wrap;
  @media (max-width: 1100px) {
    width: 94%;
  }
`;

const TableScroll = styled.div`
  overflow-x: auto;
`;

export default function AdminMyopia() {
  const { user } = useContext(UserContext);
  const [selectedHospitalId, setSelectedHospitalId] = useState("");

  const hospitalListQuery = useQuery({
    queryKey: ["hospital"],
    queryFn: getHospitalList,
  });
  const selectedHospital = (hospitalListQuery.data ?? []).find(
    (h: any) => h.id === selectedHospitalId,
  );

  const memberListQuery = useQuery({
    queryKey: ["hospital", selectedHospitalId, "member"],
    queryFn: () => getMembersByHospital(selectedHospitalId),
    enabled: !!selectedHospitalId,
  });
  const queryClient = useQueryClient();
  const editMutation = useMutation({
    mutationFn: ({
      userId,
      data,
    }: {
      userId: string;
      data: {
        approved?: boolean;
        is_admin?: boolean;
      };
    }) => {
      return updateProfessionalStatus(userId, data);
    },
    onSuccess: () => {
      // 직원 목록과 병원 목록(승인 대기 뱃지)을 같이 새로 받는다.
      queryClient.invalidateQueries({ queryKey: ["hospital"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (userId: string) => deleteProfessional(userId),
    onSuccess: () => {
      // 직원 목록과 병원 목록(승인 대기 뱃지)을 같이 새로 받는다.
      queryClient.invalidateQueries({ queryKey: ["hospital"] });
    },
  });

  if (!user?.is_site_admin) {
    return <div>Not authorized</div>;
  }

  return (
    <TopDiv>
      <a href="/admin" style={{ display: "inline-block", marginBottom: 12, color: "#6b7280" }}>← 관리자 홈</a>
      <h1>myopia 관리</h1>
      <TopRow>
        <HospitalList onSelect={setSelectedHospitalId} />
        <Card style={{ flex: 1, minWidth: 0 }}>
          {selectedHospital && (
            <HospitalNameKoEditor
              hospital={selectedHospital}
              onSave={(nameKo) =>
                updateHospitalNameKo(selectedHospital.id, nameKo)
              }
            />
          )}
          <SectionTitle>Member List</SectionTitle>
          <TableScroll>
          <Table>
            <thead>
              <tr>
                <th>User ID</th>
                <th>name</th>
                <th>email</th>
                <th>approve</th>
                <th>reject/kick</th>
                <th>admin</th>
                <th>2FA</th>
              </tr>
            </thead>
            <tbody>
              {memberListQuery.data?.map((e: any) => (
                <tr key={e.user_id}>
                  <td>{e.user_id}</td>
                  <td>{e.name}</td>
                  <td>
                    {e.email ? (
                      <a href={`mailto:${e.email}`}>{e.email}</a>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td>
                    {e.approved ? (
                      "Approved"
                    ) : (
                      <PrimaryButton
                        onClick={() =>
                          editMutation.mutate({
                            userId: e.user_id,
                            data: { approved: true },
                          })
                        }
                      >
                        Approve
                      </PrimaryButton>
                    )}
                  </td>
                  <td>
                    {
                      <PrimaryButton
                        onClick={() => deleteMutation.mutate(e.user_id)}
                      >
                        {e.approved ? "Kick" : "Reject"}
                      </PrimaryButton>
                    }
                  </td>
                  <td>
                    {e.is_admin ? (
                      <PrimaryNagativeButton
                        onClick={() =>
                          editMutation.mutate({
                            userId: e.user_id,
                            data: { is_admin: false },
                          })
                        }
                      >
                        Set as not admin
                      </PrimaryNagativeButton>
                    ) : e.approved ? (
                      <PrimaryButton
                        onClick={() =>
                          editMutation.mutate({
                            userId: e.user_id,
                            data: { is_admin: true },
                          })
                        }
                      >
                        Set as admin
                      </PrimaryButton>
                    ) : (
                      <></>
                    )}
                  </td>
                  <td>
                    {/* 폰과 백업 코드를 모두 잃은 사람. 다음 로그인 때 다시 등록한다. */}
                    <PrimaryNagativeButton
                      onClick={() => {
                        if (!confirm(`${e.name}의 2단계 인증을 초기화할까요? 그 사람의 로그인도 모두 끊깁니다.`)) return;
                        adminResetTwoFactor(e.user_id)
                          .then(() => alert("초기화했습니다. 다음 로그인 때 다시 등록합니다."))
                          .catch((err) => alert("초기화하지 못했습니다: " + err.message));
                      }}
                    >
                      Reset 2FA
                    </PrimaryNagativeButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          </TableScroll>
        </Card>
      </TopRow>
      <AdminSection style={{ marginTop: 32 }}>
        <SecuritySettingManagement />
      </AdminSection>
      <AdminSection style={{ marginTop: 32 }}>
        <AlertSettingManagement />
      </AdminSection>
      <AdminSection style={{ marginTop: 32 }}>
        <StudyManagement />
      </AdminSection>
      <AdminSection style={{ marginTop: 32 }}>
        <StudyAuditLog />
      </AdminSection>
      <AdminSection style={{ marginTop: 32 }}>
        <AdminAuditLog />
      </AdminSection>
    </TopDiv>
  );
}

const HospitalCardDiv = styled.div`
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px;
  border: 1px solid #e5e7eb;
  cursor: pointer;
  border-radius: 10px;
  margin-bottom: 8px;
  transition: background 0.15s, border-color 0.15s;
  &:hover {
    background-color: #f0f9ff;
    border-color: #bae6fd;
  }
`;

function HospitalCard({
  hospital,
  onSelect,
}: {
  hospital: any;
  onSelect: () => void;
}) {
  const queryClient = useQueryClient();

  const handleDownload = useCallback(async () => {
    try {
      const reason = askDownloadReason();
      if (!reason) return;
      const data = await getMeasurementsByHospital(hospital.id);
      await logDownload({
        reason,
        kind: "hospital_measurements",
        hospital_id: hospital.id,
        count: data.length,
      });
      const instrumentList = await queryClient.fetchQuery({
        queryKey: ["instrument"],
        queryFn: () => getInstrumentList(),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      const ethnicityList = await queryClient.fetchQuery({
        queryKey: ["ethnicity"],
        queryFn: () => getEthnicityList(),
        staleTime: Infinity,
        gcTime: Infinity,
      });
      const instrumentIdToName: Map<string, string> = new Map(
        instrumentList.map((instrument: any) => [
          instrument.id,
          instrument.name,
        ]),
      );
      const ethnicityIdToName: Map<string, string> = new Map(
        ethnicityList.map((ethnicity: any) => [ethnicity.id, ethnicity.name]),
      );

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("Measurements");
      worksheet.columns = [
        { header: "hospital", key: "hospital" },
        { header: "registration_number", key: "registration_number" },
        { header: "date_of_birth", key: "date_of_birth" },
        { header: "sex", key: "sex" },
        { header: "ethnicity", key: "ethnicity" },
        { header: "date", key: "date" },
        { header: "instrument", key: "instrument" },
        { header: "OD", key: "od" },
        { header: "OS", key: "os" },
      ];
      const hospitalName = hospital.name + " (" + hospital.code + ")";
      data.forEach((patient: any) => {
        const registrationNumber = patient.registration_number;
        const dateOfBirth = (patient.date_of_birth ?? "").split("T")[0];
        const sex = patient.sex;
        const ethnicity =
          ethnicityIdToName.get(patient.ethnicity_id) || "Unknown";
        patient.measurement.forEach((measurement: any) => {
          const date = measurement.date.split("T")[0];
          const instrument =
            instrumentIdToName.get(measurement.instrument_id) || "Unknown";
          const od = measurement.od;
          const os = measurement.os;
          worksheet.addRow({
            hospital: hospitalName,
            registration_number: registrationNumber,
            date_of_birth: dateOfBirth,
            sex: sex,
            ethnicity: ethnicity,
            date: date,
            instrument: instrument,
            od: od,
            os: os,
          });
        });
      });
      const buffer = await workbook.xlsx.writeBuffer();
      const url = URL.createObjectURL(
        new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `${hospital.name}(${hospital.code}).xlsx`;
      a.click();
    } catch (error) {
      alert("Error downloading measurements");
      console.error(error);
    }
  }, [hospital, queryClient]);

  return (
    <HospitalCardDiv onClick={onSelect}>
      <div>
        <p>
          {hospitalDisplayName(hospital)}({hospital.country.code})
        </p>
        {hospitalOriginalNameIfDifferent(hospital) && (
          <p style={{ fontSize: 12, color: "#6b7280" }}>
            {hospitalOriginalNameIfDifferent(hospital)}
          </p>
        )}
        <p>Code: {hospital.code}</p>
        {(hospital.admins ?? []).length > 0 ? (
          (hospital.admins as { name: string; email: string | null }[]).map(
            (admin, i) => (
              <p key={i} style={{ fontSize: 13, color: "#374151" }}>
                Admin: {admin.name}
                {" · "}
                {admin.email ? (
                  <a
                    href={`mailto:${admin.email}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {admin.email}
                  </a>
                ) : (
                  "이메일 없음"
                )}
              </p>
            ),
          )
        ) : (
          <p style={{ fontSize: 13, color: "#9ca3af" }}>Admin 없음</p>
        )}
        {hospital.pendingCount > 0 && (
          <span
            style={{
              display: "inline-block",
              marginTop: 4,
              padding: "2px 8px",
              borderRadius: 999,
              background: "#fef3c7",
              color: "#92400e",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            승인 대기 {hospital.pendingCount}명
          </span>
        )}
      </div>
      <img
        src={downloadIcon}
        style={{ width: "24px", height: "24px" }}
        alt="download"
        onClick={(e) => {
          e.stopPropagation();
          handleDownload();
        }}
      />
    </HospitalCardDiv>
  );
}

const StudyLayout = styled.div`
  display: flex;
  flex-direction: row;
  gap: 24px;
  align-items: flex-start;
  @media (max-width: 900px) {
    flex-direction: column;
    align-items: stretch;
    & > div {
      flex: none;
      width: 100%;
    }
  }
`;

const StudyCardDiv = styled.div<{ $selected: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid ${(p) => (p.$selected ? "#0284c7" : "#e5e7eb")};
  background-color: ${(p) => (p.$selected ? "#f0f9ff" : "#fff")};
  cursor: pointer;
  border-radius: 10px;
  margin-bottom: 8px;
  transition: background 0.15s, border-color 0.15s;
  &:hover {
    border-color: #bae6fd;
  }
`;

const HospitalCheckRow = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  cursor: pointer;
  color: #374151;
`;

const ALERT_FIELDS: {
  key: keyof AlertSettingInput;
  label: string;
  step: string;
}[] = [
  { key: "axial_min", label: "안축장 정상범위 하한 (mm)", step: "0.1" },
  { key: "axial_max", label: "안축장 정상범위 상한 (mm)", step: "0.1" },
  { key: "axial_decrease_mm", label: "안축장 직전대비 감소 경고 (mm)", step: "0.1" },
  {
    key: "axial_increase_mm_per_year",
    label: "안축장 증가속도 경고 (mm/year)",
    step: "0.1",
  },
  { key: "se_min", label: "SE 고도근시 임계 (D, 음수)", step: "0.25" },
  {
    key: "se_progression_d_per_year",
    label: "SE 진행속도 경고 (D/year)",
    step: "0.25",
  },
];

/** 사이트 전체 웹 로그인 2단계 인증 켜기·끄기. 다음 로그인부터 바로 적용된다. */
function SecuritySettingManagement() {
  const queryClient = useQueryClient();
  const settingQuery = useQuery({
    queryKey: ["security_setting"],
    queryFn: getSecuritySetting,
  });
  const mutation = useMutation({
    mutationFn: (enabled: boolean) =>
      updateSecuritySetting({ web_2fa_enabled: enabled }),
    onSuccess: (s) => {
      queryClient.setQueryData(["security_setting"], s);
      alert(
        s.web_2fa_enabled
          ? "2단계 인증을 켰습니다. 다음 로그인부터 인증 코드를 묻습니다."
          : "2단계 인증을 껐습니다. 다음 로그인부터 비밀번호만으로 들어옵니다.",
      );
    },
    onError: (e: any) => alert(e?.message ?? "저장 실패"),
  });

  const enabled = settingQuery.data?.web_2fa_enabled;

  const toggle = () => {
    if (enabled == null) return;
    const msg = enabled
      ? "웹 로그인 2단계 인증을 끌까요?\n모든 계정이 비밀번호(또는 Google)만으로 로그인하게 됩니다."
      : "웹 로그인 2단계 인증을 켤까요?\n등록하지 않은 계정은 다음 로그인 때 인증 앱을 등록해야 합니다.";
    if (!confirm(msg)) return;
    mutation.mutate(!enabled);
  };

  return (
    <Card>
      <SectionTitle>2단계 인증 (웹 로그인)</SectionTitle>
      <p style={{ color: "#6b7280", marginTop: 0 }}>
        사이트 전체에 적용됩니다. 끄더라도 이미 등록한 인증 앱과 백업 코드는
        지워지지 않아, 다시 켜면 그대로 쓸 수 있습니다.
      </p>
      {enabled == null ? (
        <p>{settingQuery.isError ? "불러오지 못했습니다." : "불러오는 중…"}</p>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="2단계 인증"
            disabled={mutation.isPending}
            onClick={toggle}
            style={{
              position: "relative",
              width: 52,
              height: 28,
              borderRadius: 14,
              border: "none",
              padding: 0,
              cursor: mutation.isPending ? "wait" : "pointer",
              background: enabled ? "#2563eb" : "#d1d5db",
              transition: "background 0.15s",
            }}
          >
            <span
              style={{
                position: "absolute",
                top: 3,
                left: enabled ? 27 : 3,
                width: 22,
                height: 22,
                borderRadius: "50%",
                background: "#fff",
                boxShadow: "0 1px 2px rgba(0,0,0,0.25)",
                transition: "left 0.15s",
              }}
            />
          </button>
          <span style={{ fontWeight: 600, color: enabled ? "#1f2937" : "#b91c1c" }}>
            {enabled ? "켜짐 — 로그인 시 인증 코드 필요" : "꺼짐 — 비밀번호만으로 로그인"}
          </span>
        </div>
      )}
    </Card>
  );
}

function AlertSettingManagement() {
  const queryClient = useQueryClient();
  const settingQuery = useQuery({
    queryKey: ["alert_setting"],
    queryFn: getAlertSetting,
  });

  // Form holds raw strings (not numbers) so that intermediate entries like
  // "-", "-6", or "6." are preserved while typing — Number()-ing on every
  // keystroke would turn "-" into NaN and block negative/decimal input.
  type FormState = Record<keyof AlertSettingInput, string>;
  const toFormState = (s: AlertSetting): FormState => ({
    axial_min: String(s.axial_min),
    axial_max: String(s.axial_max),
    axial_decrease_mm: String(s.axial_decrease_mm),
    axial_increase_mm_per_year: String(s.axial_increase_mm_per_year),
    se_min: String(s.se_min),
    se_progression_d_per_year: String(s.se_progression_d_per_year),
  });

  const [form, setForm] = useState<FormState | null>(null);

  // Seed the editable form once the current setting loads.
  useEffect(() => {
    if (settingQuery.data) setForm(toFormState(settingQuery.data));
  }, [settingQuery.data]);

  const mutation = useMutation({
    mutationFn: (data: AlertSettingInput) => updateAlertSetting(data),
    onSuccess: () => {
      alert("알림 기준이 저장되었습니다.");
      queryClient.invalidateQueries({ queryKey: ["alert_setting"] });
    },
    onError: (e: any) => alert(e?.message ?? "저장 실패"),
  });

  return (
    <Card>
      <SectionTitle>Alert Threshold (알림 기준 설정)</SectionTitle>
      <p style={{ color: "#6b7280", marginTop: 0 }}>
        측정값 저장 시 이메일 알림과 차트 입력 경고 팝업이 아래 기준을 따릅니다.
        (전역 공통 설정)
      </p>
      {form == null ? (
        <p>불러오는 중…</p>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 12,
            maxWidth: 720,
          }}
        >
          {ALERT_FIELDS.map(({ key, label, step }) => (
            <label
              key={key}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
                fontSize: 13,
                fontWeight: 600,
                color: "#374151",
              }}
            >
              {label}
              <TextInput
                type="number"
                step={step}
                inputMode="decimal"
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            </label>
          ))}
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8 }}>
            <PrimaryButton
              onClick={() => {
                // Parse strings → numbers at save time and validate.
                const parsed = {} as AlertSettingInput;
                for (const { key, label } of ALERT_FIELDS) {
                  const n = Number(form[key]);
                  if (form[key].trim() === "" || Number.isNaN(n)) {
                    alert(`"${label}" 값이 올바른 숫자가 아닙니다.`);
                    return;
                  }
                  parsed[key] = n;
                }
                if (parsed.axial_min >= parsed.axial_max) {
                  alert("안축장 정상범위 하한은 상한보다 작아야 합니다.");
                  return;
                }
                mutation.mutate(parsed);
              }}
            >
              저장
            </PrimaryButton>
            <PrimaryNagativeButton
              onClick={() => {
                if (settingQuery.data)
                  setForm(toFormState(settingQuery.data));
              }}
            >
              되돌리기
            </PrimaryNagativeButton>
          </div>
        </div>
      )}
    </Card>
  );
}

function StudyManagement() {
  const queryClient = useQueryClient();
  const [selectedStudyId, setSelectedStudyId] = useState<string | null>(null);

  const studiesQuery = useQuery({
    queryKey: ["study", "admin"],
    queryFn: getStudies,
  });

  const [newName, setNewName] = useState("");
  const [newCode, setNewCode] = useState("");

  // Selecting a study opens it for editing (name/code) on the left card while
  // the right panel assigns its hospitals — there is no separate 수정 button.
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");

  const selectStudy = (study: Study) => {
    setSelectedStudyId(study.id);
    setEditName(study.name);
    setEditCode(study.code ?? "");
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createStudy({
        name: newName.trim(),
        code: newCode.trim(),
      }),
    onSuccess: () => {
      setNewName("");
      setNewCode("");
      queryClient.invalidateQueries({ queryKey: ["study", "admin"] });
    },
    onError: (e: any) => alert(e?.message ?? "연구 생성 실패"),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (study: Study) =>
      updateStudy(study.id, { active: !study.active }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["study", "admin"] }),
    onError: () => alert("상태 변경 실패"),
  });

  const editMutation = useMutation({
    mutationFn: (vars: { id: string; name: string; code: string }) =>
      updateStudy(vars.id, { name: vars.name, code: vars.code }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["study", "admin"] });
      alert("저장되었습니다.");
      setSelectedStudyId(null); // 저장 후 요약 목록으로 복귀
    },
    onError: (e: any) => alert(e?.message ?? "수정 실패"),
  });

  const deleteMutation = useMutation({
    mutationFn: (studyId: string) => deleteStudy(studyId),
    onSuccess: (_data, studyId) => {
      if (selectedStudyId === studyId) setSelectedStudyId(null);
      queryClient.invalidateQueries({ queryKey: ["study", "admin"] });
    },
    onError: () => alert("삭제 실패"),
  });

  return (
    <Card>
      <SectionTitle>Study Management (연구 관리)</SectionTitle>
      <StudyLayout>
        <div style={{ flex: 3, minWidth: 0 }}>
          <h3 style={{ marginTop: 0 }}>연구 목록</h3>
          {studiesQuery.data?.map((study) => (
            <StudyCardDiv
              key={study.id}
              $selected={selectedStudyId === study.id}
              onClick={() => {
                if (selectedStudyId !== study.id) selectStudy(study);
              }}
            >
              {selectedStudyId === study.id ? (
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 6 }}
                >
                  <TextInput
                    placeholder="연구명"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <TextInput
                    placeholder="코드 (필수, 예: LPTAT) — 연구번호 접두어"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                  />
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <PrimaryButton
                      onClick={() => {
                        if (!editName.trim() || !editCode.trim()) {
                          alert("연구명과 코드를 모두 입력해주세요.");
                          return;
                        }
                        editMutation.mutate({
                          id: study.id,
                          name: editName.trim(),
                          code: editCode.trim(),
                        });
                      }}
                    >
                      저장
                    </PrimaryButton>
                    <PrimaryNagativeButton
                      onClick={() => toggleActiveMutation.mutate(study)}
                    >
                      {study.active ? "비활성화" : "활성화"}
                    </PrimaryNagativeButton>
                    <PrimaryNagativeButton
                      style={{ background: "#dc2626" }}
                      onClick={() => {
                        if (
                          confirm(
                            `"${study.name}" 연구를 삭제할까요?\n등록된 환자·방문 데이터가 모두 함께 삭제되며 되돌릴 수 없습니다.`,
                          )
                        )
                          deleteMutation.mutate(study.id);
                      }}
                    >
                      삭제
                    </PrimaryNagativeButton>
                  </div>
                  <small style={{ color: "#9ca3af" }}>
                    참여병원 {study._count?.study_hospital ?? 0}곳
                    {study.active ? "" : " · (비활성)"} · 우측에서 참여병원을
                    지정하세요. ※ 코드를 바꿔도 이미 부여된 기존 연구번호는
                    변경되지 않고, 이후 등록되는 환자부터 새 코드가 적용됩니다.
                  </small>
                </div>
              ) : (
                <>
                  <b style={{ opacity: study.active ? 1 : 0.5 }}>
                    {study.name}
                  </b>
                  <small style={{ color: "#6b7280", display: "block" }}>
                    {study.code ? `code: ${study.code} · ` : "code: (없음) · "}
                    참여병원 {study._count?.study_hospital ?? 0}곳
                    {study.active ? "" : " · (비활성)"}
                  </small>
                </>
              )}
            </StudyCardDiv>
          ))}

          <div
            style={{
              marginTop: 16,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <h4 style={{ margin: 0 }}>새 연구 추가</h4>
            <TextInput
              placeholder="연구명 (예: LPTAT-OS: 마이오클리어 0.05% PMS)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <TextInput
              placeholder="코드 (필수, 예: LPTAT) — 연구번호 접두어로 사용됩니다"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
            />
            <PrimaryButton
              onClick={() => {
                if (!newName.trim() || !newCode.trim()) {
                  alert("연구명과 코드를 모두 입력해주세요. 코드는 연구번호 접두어로 사용됩니다.");
                  return;
                }
                createMutation.mutate();
              }}
            >
              추가
            </PrimaryButton>
          </div>
        </div>

        <div style={{ flex: 7, minWidth: 0, alignSelf: "stretch" }}>
          {selectedStudyId ? (
            <StudyHospitalAssign
              key={selectedStudyId}
              studyId={selectedStudyId}
              onSaved={() => setSelectedStudyId(null)}
            />
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 180,
                height: "100%",
                color: "#6b7280",
              }}
            >
              연구를 선택하면 참여 병원을 지정할 수 있습니다.
            </div>
          )}
        </div>
      </StudyLayout>
    </Card>
  );
}

function StudyHospitalAssign({
  studyId,
  onSaved,
}: {
  studyId: string;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");

  const hospitalsQuery = useQuery({
    queryKey: ["hospital"],
    queryFn: getHospitalList,
  });

  const assignedQuery = useQuery({
    queryKey: ["study", studyId, "hospital"],
    queryFn: () => getStudyHospitals(studyId),
  });

  // Local editable set, seeded from the server once loaded.
  const [checked, setChecked] = useState<Set<string> | null>(null);
  const effectiveChecked = useMemo(
    () => checked ?? new Set(assignedQuery.data ?? []),
    [checked, assignedQuery.data],
  );

  const saveMutation = useMutation({
    mutationFn: () => setStudyHospitals(studyId, Array.from(effectiveChecked)),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["study", studyId, "hospital"],
      });
      queryClient.invalidateQueries({ queryKey: ["study", "admin"] });
      alert("저장되었습니다.");
      onSaved(); // 저장 후 요약 목록으로 복귀
    },
    onError: () => alert("저장 실패"),
  });

  const toggle = (hospitalId: string) => {
    const next = new Set(effectiveChecked);
    next.has(hospitalId) ? next.delete(hospitalId) : next.add(hospitalId);
    setChecked(next);
  };

  const filtered = useMemo(() => {
    const list = (hospitalsQuery.data as any[]) ?? [];
    if (!search) return list;
    return list.filter((h) => hospitalMatches(h, search));
  }, [hospitalsQuery.data, search]);

  if (assignedQuery.isLoading || hospitalsQuery.isLoading)
    return <div>Loading...</div>;

  return (
    <div>
      <h3 style={{ marginTop: 0 }}>참여 병원 지정</h3>
      <SearchInput
        placeholder="병원 이름/코드 검색"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ width: "100%", marginBottom: 8 }}
      />
      <div
        style={{
          maxHeight: 320,
          overflowY: "auto",
          border: "1px solid #e5e7eb",
          borderRadius: 10,
          padding: "8px 14px",
          margin: "8px 0",
        }}
      >
        {filtered.map((h: any) => (
          <HospitalCheckRow key={h.id}>
            <input
              type="checkbox"
              checked={effectiveChecked.has(h.id)}
              onChange={() => toggle(h.id)}
            />
            <span>
              {hospitalDisplayName(h)} ({h.code})
            </span>
          </HospitalCheckRow>
        ))}
      </div>
      <PrimaryButton onClick={() => saveMutation.mutate()}>
        저장 ({effectiveChecked.size}곳 선택됨)
      </PrimaryButton>
    </div>
  );
}

/** 병원 카드에 보이는 admin 이름·이메일로도 찾을 수 있게. */
function adminMatches(h: any, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return ((h.admins ?? []) as { name: string; email: string | null }[]).some(
    (a) =>
      a.name.toLowerCase().includes(q) ||
      (a.email ?? "").toLowerCase().includes(q),
  );
}

function HospitalList({ onSelect }: { onSelect: (hospitalId: any) => void }) {
  const query = useQuery({
    queryKey: ["hospital"],
    queryFn: getHospitalList,
  });

  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const COLLAPSED_COUNT = 5;

  const filteredData = useMemo(() => {
    if (query.data) {
      // 승인 기다리는 병원을 맨 위로. 목록이 5곳만 펼쳐져 있어 아래에 있으면
      // 안 보인다. 나머지 순서(이름순)는 서버가 정한 그대로 둔다.
      return query.data
        .filter((e: any) => hospitalMatches(e, search) || adminMatches(e, search))
        .sort((a: any, b: any) => (b.pendingCount > 0 ? 1 : 0) - (a.pendingCount > 0 ? 1 : 0));
    }
    return [];
  }, [query.data, search]);
  if (query.isLoading) {
    return <div>Loading...</div>;
  }
  if (query.isError) {
    return <div>Error: {query.error.message}</div>;
  }

  // Collapse the (long) list to a few rows; searching always shows all matches.
  const isSearching = search.trim().length > 0;
  const visibleData =
    expanded || isSearching ? filteredData : filteredData.slice(0, COLLAPSED_COUNT);
  const hiddenCount = filteredData.length - visibleData.length;
  const showToggle = !isSearching && filteredData.length > COLLAPSED_COUNT;

  return (
    <Card style={{ minWidth: "320px" }}>
      <SectionTitle>Hospital List</SectionTitle>
      <SearchInput
        placeholder="Search hospital by name, code or admin email"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ marginBottom: "12px", width: "100%" }}
      />
      <div>
        {visibleData.map((hospital: any) => (
          <HospitalCard
            key={hospital.id}
            hospital={hospital}
            onSelect={() => onSelect(hospital.id)}
          />
        ))}
      </div>
      {showToggle && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{
            width: "100%",
            marginTop: 8,
            padding: "8px",
            background: "transparent",
            border: "1px solid #e5e7eb",
            borderRadius: 8,
            cursor: "pointer",
            color: "#374151",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {expanded ? "접기 ▲" : `더보기 (${hiddenCount}개 더) ▼`}
        </button>
      )}
    </Card>
  );
}
