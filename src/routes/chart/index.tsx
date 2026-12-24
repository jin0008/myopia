import { useParams, useSearchParams } from "react-router";
import { useLanguage } from "../../lib/language_context";
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { UserContext } from "../../App";
import ExcelJS from "exceljs";
import { getLatestPatientData, getPatientDetail } from "../../api/patient";
import { getAlertSetting } from "../../api/alert_setting";
import { getGrowthDataEthnicityList } from "../../api/growth_data";
import { upsertPatientK } from "../../api/mean_k";
import { Chart } from "./Chart";
import { KInputDialog } from "./KInputDialog";
import {
  MeasurementList,
  AxialLengthRegisterDialog,
  RefractiveErrorRegisterDialog,
} from "./MeasurementList";
import { RecentALGrowth } from "./RecentALGrowth";
import { PercentileSummary } from "./PercentileSummary";
import { StudyButtons } from "./StudyButtons";
import { PrescriptionList } from "./PrescriptionList";
import { HospitalRxList } from "./HospitalRxList";
import { TreatmentList } from "./TreatmentList";
import { PatientMemo } from "./PatientMemo";
import { PatientJump } from "./PatientJump";
import { PatientExplain } from "./PatientExplain";
import { askDownloadReason, logDownload } from "../../api/audit_log";
import { MYOPIA_STATUS_LABELS, PatientDataInput } from "./PatientDataInput";
import {
  HeaderDiv,
  HeaderTextDiv,
  ContentDiv,
  ChartTitleDiv,
  ChartTitleMain,
  ReferenceRow,
  ChartAndListWrapper,
  MeasurementListWrapper,
  ChartPageRoot,
  TextButton,
  SmallTextButton,
  ChartWrapper,
} from "./styles";
import {
  deleteMeasurement,
  registerMeasurement,
  updateMeasurement,
} from "../../api/measurement";
import {
  Measurement,
  RefractiveError,
  RegisterAxialLengthData,
  RegisterRefractiveErrorData,
} from "../../types/measurement";
import {
  deleteRefractiveError,
  registerRefractiveError,
  updateRefractiveError,
} from "../../api/refractive_error";
import {
  getInstrumentList,
  getRefractiveErrorMethodList,
  getTreatmentList,
} from "../../api/static";
import { MagnifyingGlass } from "../../components/magnifying_glass";
import { AppDownloadQr } from "../../components/app_download_qr";
import { PrimaryButton } from "../../components/button";
import { TipBubble, useTip } from "../../components/feature_tips";
import { Treatment } from "../../types/treatment";

// Clinical "query" thresholds for axial length entries. Values outside the
// normal range, or changing too fast vs. the previous measurement, raise a
// confirmation popup so the operator can double-check the entry.
const AXIAL_QUERY = {
  minNormal: 20.0, // mm
  maxNormal: 30.0, // mm
  decreaseMm: 0.3, // flag if it dropped this much vs. the previous record
  increaseMmPerYear: 1.0, // flag if annualised increase reaches this
  minIntervalYears: 0.25, // only evaluate rate when measurements are ≥3mo apart
  minIncreaseMm: 0.1, // and the raw increase exceeds measurement noise
};

// Returns human-readable warnings for a new axial length entry, comparing it
// against the patient's most recent prior measurement when available.
function axialLengthQueryWarnings(
  next: { od: number | null; os: number | null; date: string },
  previous: Measurement | undefined,
  // Thresholds default to the compiled-in values but are overridden with the
  // admin-configured `alert_setting` so this popup stays in sync with the email
  // alert criteria.
  q: typeof AXIAL_QUERY = AXIAL_QUERY,
): string[] {
  const warnings: string[] = [];
  (["od", "os"] as const).forEach((eye) => {
    const value = next[eye];
    if (value == null) return;
    const label = eye.toUpperCase();

    if (value <= q.minNormal || value >= q.maxNormal) {
      warnings.push(
        `안축장 ${label} ${value}mm가 기준 범위(${q.minNormal}~${q.maxNormal}mm)를 벗어났습니다.`,
      );
    }

    const prevValue = previous?.[eye];
    if (previous == null || prevValue == null) return;

    // Round to 3 decimals to avoid float error (e.g. 24.15 - 24.05 = 0.0999…).
    const decrease = Math.round((prevValue - value) * 1000) / 1000;
    if (decrease >= q.decreaseMm) {
      warnings.push(
        `안축장 ${label}가 직전 측정(${previous.date.split("T")[0]}, ${prevValue}mm) 대비 ${decrease.toFixed(2)}mm 감소했습니다.`,
      );
    }

    // Guard against false positives: require a minimum interval (so a few-days
    // gap doesn't blow up the annualised rate) and a raw increase above noise.
    const years =
      (new Date(next.date).getTime() - new Date(previous.date).getTime()) /
      (365.25 * 24 * 60 * 60 * 1000);
    const increase = Math.round((value - prevValue) * 1000) / 1000;
    if (years >= q.minIntervalYears && increase >= q.minIncreaseMm) {
      const rate = increase / years;
      if (rate >= q.increaseMmPerYear) {
        warnings.push(
          `안축장 ${label} 증가 속도가 ${rate.toFixed(2)}mm/year로 기준(${q.increaseMmPerYear}mm/year)을 초과했습니다.`,
        );
      }
    }
  });
  return warnings;
}

export default function ChartRoute() {
  const { patientId } = useParams<{ patientId: string }>();
  const [searchParams] = useSearchParams();
  const edit = searchParams.get("edit") === "true";

  const [viewMode, setViewMode] = useState<"default" | "list">("default");
  const [referenceEthnicity, setReferenceEthnicity] = useState<string>("Asian");
  const [displayAxialLength, setDisplayAxialLength] = useState(true);
  // 어느 출처를 볼지. 둘 다 켠 채로 시작한다 - 지금까지 보이던 병원 값이
  // 갑자기 사라지면 안 되고, 보호자 값은 있는데 안 보이면 없는 것이 된다.
  const [showHospital, setShowHospital] = useState(true);
  const [showParent, setShowParent] = useState(true);
  const [refractiveErrorType, setRefractiveErrorType] = useState<
    "sph" | "se" | null
  >(null);

  const patientQuery = useQuery({
    queryKey: ["patient", patientId],
    queryFn: () => getPatientDetail(patientId as string),
    enabled: !!patientId,
  });

  // Admin-configured alert thresholds; the input popup uses these so its
  // warnings match the email alert criteria. Falls back to AXIAL_QUERY defaults.
  const alertSettingQuery = useQuery({
    queryKey: ["alert_setting"],
    queryFn: getAlertSetting,
    staleTime: 5 * 60 * 1000,
  });
  const axialThresholds = useMemo(() => {
    const s = alertSettingQuery.data;
    if (!s) return AXIAL_QUERY;
    return {
      ...AXIAL_QUERY,
      minNormal: s.axial_min,
      maxNormal: s.axial_max,
      decreaseMm: s.axial_decrease_mm,
      increaseMmPerYear: s.axial_increase_mm_per_year,
    };
  }, [alertSettingQuery.data]);

  const meanKValue = useMemo(() => {
    if (!patientQuery.data) return "(No data)";
    if (patientQuery.data.patient_k.length === 0) return "(No data)";

    let od_count = 0;
    let os_count = 0;
    let od_sum = 0;
    let os_sum = 0;
    patientQuery.data.patient_k.forEach((k: { od?: number; os?: number }) => {
      if (k.od != null) {
        od_count++;
        od_sum += k.od;
      }
      if (k.os != null) {
        os_count++;
        os_sum += k.os;
      }
    });
    const od = od_count > 0 ? od_sum / od_count : 0;
    const os = os_count > 0 ? os_sum / os_count : 0;
    return `(OD:${od}, OS:${os})`;
  }, [patientQuery.data?.patient_k]);

  const [kInputDialogOpen, setKInputDialogOpen] = useState(false);
  const [isMeasurementRegisterDialogOpen, setIsMeasurementRegisterDialogOpen] =
    useState(false);
  const [
    isRefractiveErrorRegisterDialogOpen,
    setIsRefractiveErrorRegisterDialogOpen,
  ] = useState(false);

  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  // 진료 중 보호자에게 화면을 돌려 설명할 때 여는 한국어 큰 글씨 화면.
  const [explainOpen, setExplainOpen] = useState(false);
  // 처방전과 같은 시범 계정(RX_PILOT_EMAILS)에만 먼저 연다.
  const { user } = useContext(UserContext);
  // '환자 설명' 버튼 아래 말풍선 - 계정당 한 번.
  const [explainTip, closeExplainTip] = useTip("chart_explain_button", !!user?.rx_pilot);
  const { language } = useLanguage();
  const ko = language === "ko";

  const queryClient = useQueryClient();
  const kValueMutation = useMutation({
    mutationFn: (data: {
      K1: { od: number | null; os: number | null };
      K2: { od: number | null; os: number | null };
    }) =>
      Promise.all([
        upsertPatientK({
          patient_id: patientId!,
          k_type: "K1",
          od: data.K1.od,
          os: data.K1.os,
        }),
        upsertPatientK({
          patient_id: patientId!,
          k_type: "K2",
          od: data.K2.od,
          os: data.K2.os,
        }),
      ]),
    onSuccess: () => {
      alert("K value registered successfully");
      queryClient.invalidateQueries({
        queryKey: ["patient", patientId],
      });
      setKInputDialogOpen(false);
    },
    onError: (e) => {
      console.log(e);
      alert("An error has occured");
    },
  });

  const referenceEthnictyListQuery = useQuery({
    queryKey: ["referenceEthnicityList"],
    queryFn: getGrowthDataEthnicityList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const xlsxObjectURL = useRef<string | null>(null);

  const [targetCanvas, setTargetCanvas] = useState<HTMLCanvasElement | null>(
    null,
  );

  useEffect(() => {
    return () => {
      if (xlsxObjectURL.current) {
        URL.revokeObjectURL(xlsxObjectURL.current!);
      }
    };
  }, []);

  const sortedAxialLength = useMemo<Measurement[]>(() => {
    return (patientQuery.data?.measurement ?? []).sort(
      (a: Measurement, b: Measurement) =>
        new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [patientQuery.data?.measurement]);

  // 보호자가 앱에 옮겨 적은 안축장. 병원 값과 한 배열로 합치지 않는다 -
  // 합치면 그래프에서 어느 점이 측정이고 어느 점이 기억인지 알 수 없다.
  const sortedParentRecord = useMemo<Measurement[]>(() => {
    return (patientQuery.data?.parent_record ?? []).sort(
      (a: Measurement, b: Measurement) =>
        new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [patientQuery.data?.parent_record]);

  // 보호자가 앱에 옮겨 적은 도수. 병원 값과 같은 자리에 그리되 배열은
  // 나눠 둔다 - 처방전을 보고 옮겨 적은 값이라 병원 측정과 신뢰도가 다르다.
  //
  // 원주(C)가 비어 있으면 구면(S)만 쓴다. 병원 값은 C 가 없으면 점을 버리는데,
  // 보호자는 S 만 적어 오는 일이 흔해 그대로 두면 앱에 적은 것이 통째로
  // 사라진다. 앱의 차트도 같은 규칙으로 접는다.
  const sortedParentRefractiveError = useMemo<Measurement[]>(() => {
    return (patientQuery.data?.parent_refractive_error ?? [])
      .map((e: RefractiveError) => {
        const fold = (sph: number | null, cyl: number | null) =>
          sph === null
            ? null
            : refractiveErrorType === "sph" || cyl === null
              ? sph
              : sph + cyl * 0.5;
        return {
          id: e.id,
          date: e.date,
          od: fold(e.od_sph, e.od_cyl),
          os: fold(e.os_sph, e.os_cyl),
        };
      })
      .sort(
        (a: Measurement, b: Measurement) =>
          new Date(b.date).getTime() - new Date(a.date).getTime(),
      );
  }, [patientQuery.data?.parent_refractive_error, refractiveErrorType]);

  const sortedRefractiveError = useMemo<Measurement[]>(() => {
    return (patientQuery.data?.refractive_error ?? [])
      .map((e: RefractiveError) => ({
        id: e.id,
        date: e.date,
        od:
          e.od_sph === null
            ? null
            : refractiveErrorType === "sph"
              ? e.od_sph
              : e.od_cyl === null
                ? null
                : e.od_sph + e.od_cyl * 0.5,
        os:
          e.os_sph === null
            ? null
            : refractiveErrorType === "sph"
              ? e.os_sph
              : e.os_cyl === null
                ? null
                : e.os_sph + e.os_cyl * 0.5,
      }))
      .sort(
        (a: Measurement, b: Measurement) =>
          new Date(b.date).getTime() - new Date(a.date).getTime(),
      );
  }, [patientQuery.data?.refractive_error, refractiveErrorType]);

  // 지금 그려지는 점의 수. 두 축을 함께 켜면 둘 다 센다 - 체크박스가
  // 양쪽을 함께 숨기므로 개수도 함께 세야 말이 맞는다.
  const hospitalCount =
    (displayAxialLength ? sortedAxialLength.length : 0) +
    (refractiveErrorType ? sortedRefractiveError.length : 0);
  const parentCount =
    (displayAxialLength ? sortedParentRecord.length : 0) +
    (refractiveErrorType ? sortedParentRefractiveError.length : 0);

  const sortedTreatment = useMemo<Treatment[]>(() => {
    return (patientQuery.data?.patient_treatment ?? []).sort(
      (a: Treatment, b: Treatment) =>
        new Date(b.start_date).getTime() - new Date(a.start_date).getTime(),
    );
  }, [patientQuery.data?.patient_treatment]);

  const registerMeasurementMutation = useMutation({
    mutationFn: registerMeasurement,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["patient", patientId],
      });
      setIsMeasurementRegisterDialogOpen(false);
    },
    onError: (e) => {
      console.log(e);
      alert("An error has occured");
    },
  });

  const updateMeasurementMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Omit<RegisterAxialLengthData, "patient_id">;
    }) => updateMeasurement(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["patient", patientId],
      });
      setIsMeasurementRegisterDialogOpen(false);
    },
  });

  const deleteMeasurementMutation = useMutation({
    mutationFn: deleteMeasurement,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["patient", patientId],
      });
    },
    onError: (e) => {
      console.log(e);
      alert("An error has occured");
    },
  });

  const registerRefractiveErrorMutation = useMutation({
    mutationFn: registerRefractiveError,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["patient", patientId],
      });
      setIsRefractiveErrorRegisterDialogOpen(false);
    },
    onError: (e) => {
      console.log(e);
      alert("An error has occured");
    },
  });

  const updateRefractiveErrorMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Omit<RegisterRefractiveErrorData, "patient_id">;
    }) => updateRefractiveError(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["patient", patientId],
      });
      setIsRefractiveErrorRegisterDialogOpen(false);
    },
    onError: (e) => {
      console.log(e);
      alert("An error has occured");
    },
  });

  const deleteRefractiveErrorMutation = useMutation({
    mutationFn: deleteRefractiveError,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["patient", patientId],
      });
    },
    onError: (e) => {
      console.log(e);
      alert("An error has occured");
    },
  });

  const handleDeleteMeasurement = (measurement: Measurement) => {
    confirm("Are you sure you want to delete this measurement?") &&
      deleteMeasurementMutation.mutate(measurement.id);
  };

  const handleDeleteRefractiveError = (refractiveError: Measurement) => {
    confirm("Are you sure you want to delete this refractive error?") &&
      deleteRefractiveErrorMutation.mutate(refractiveError.id);
  };

  if (!patientQuery.data) return <div>Loading...</div>;
  // 안경처방전으로만 등록해 성별·생년월일이 빈 환자. 나이·또래 기준이 없어 곡선과 백분위를 못 그린다.
  const noProfile = !patientQuery.data.date_of_birth || !patientQuery.data.sex;

  return (
    <ChartPageRoot>
      <HeaderDiv>
        <HeaderTextDiv>{patientQuery.data.registration_number}</HeaderTextDiv>
        {edit && <PatientJump />}
        {/* 병원 내부 메모 — 보호자가 여는 차트(edit=false)에는 두지 않는다. */}
        {edit && (
          <PatientMemo
            patientId={patientId!}
            memo={patientQuery.data.memo ?? null}
          />
        )}
      </HeaderDiv>
      <ContentDiv>
        <ChartTitleDiv>
          <ChartTitleMain>
            <h1 style={{ fontWeight: "normal" }}>{ko ? "근시경과곡선차트" : "Eye growth chart"}</h1>
            <span>{new Date().toLocaleDateString()}</span>
            <StudyButtons patientId={patientId!} />
            {user?.rx_pilot && !noProfile && (
              <TipBubble
                show={explainTip}
                onClose={closeExplainTip}
                target={
                  <PrimaryButton
                    onClick={() => {
                      if (explainTip) closeExplainTip();
                      setExplainOpen(true);
                    }}
                    // 옆 '연구' 버튼과 같은 모양, 색만 주황 - 초록 버튼들 사이에서 눈에 띄게.
                    style={{ backgroundColor: "#F97316", fontWeight: 700 }}
                  >
                    환자 설명
                  </PrimaryButton>
                }
              >
                <b>새 기능 · 환자 설명</b>
                <br />
                보호자에게 화면을 돌려 보여 주세요. 아이 눈 길이를 또래와 비교한 성장곡선과 치료 효과를 쉬운 말로 보여 줍니다.
              </TipBubble>
            )}
          </ChartTitleMain>
          <div style={{ display: "flex", flexDirection: "row", gap: "16px" }}>
            <TextButton
              $active={viewMode === "default"}
              onClick={() => setViewMode("default")}
            >
              {ko ? "기본" : "Default"}
            </TextButton>
            <TextButton
              $active={viewMode === "list"}
              onClick={() => setViewMode("list")}
            >
              {ko ? "목록보기" : "List view"}
            </TextButton>
          </div>
        </ChartTitleDiv>
        <ReferenceRow>
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <span>{ko ? "참조데이터 :" : "reference data :"}</span>
            <select
              value={referenceEthnicity}
              onChange={(e) => setReferenceEthnicity(e.target.value)}
            >
              {referenceEthnictyListQuery.data?.map((e: string) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "4px",
            }}
          >
            <span>meanK(Diopter):</span>
            {meanKValue}
            <span
              style={{
                textDecoration: "underline",
                cursor: "pointer",
              }}
              onClick={() => setKInputDialogOpen(true)}
            >
              register k value
            </span>
          </div>

          {/* 어느 출처를 볼지. 개수는 지금 그려지는 것만 센다 - 안축장을
              보는데 도수까지 세어 넣으면 점을 세어 봐도 안 맞는다.
              축 토글 구조상 둘 다 꺼지는 경우는 없어 줄은 늘 보인다. */}
          {(
            <div style={{ display: "flex", gap: 14, alignItems: "center", fontSize: 13 }}>
              <label style={{ display: "flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={showHospital}
                  onChange={(e) => setShowHospital(e.target.checked)}
                />
                병원 입력 ({hospitalCount})
              </label>
              <label style={{ display: "flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={showParent}
                  onChange={(e) => setShowParent(e.target.checked)}
                />
                환자 입력 ({parentCount})
              </label>
              {parentCount > 0 && (
                <span style={{ color: "#8a93a1", fontSize: 12 }}>
                  환자 입력은 보호자가 앱에 옮겨 적은 값입니다(점선·삼각형).
                </span>
              )}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "row", gap: "4px" }}>
            <SmallTextButton
              $active={displayAxialLength}
              onClick={() => {
                if (refractiveErrorType === null && displayAxialLength) {
                  setRefractiveErrorType("sph");
                }
                setDisplayAxialLength((prev) => !prev);
              }}
            >
              {ko ? "안축장" : "Axial length"}
            </SmallTextButton>
            <SmallTextButton
              $active={refractiveErrorType === "sph"}
              onClick={() =>
                setRefractiveErrorType(
                  refractiveErrorType === "sph"
                    ? (setDisplayAxialLength(true), null)
                    : "sph",
                )
              }
            >
              {ko ? "굴절이상(구면도수)" : "Refractive error(sph)"}
            </SmallTextButton>
            <SmallTextButton
              $active={refractiveErrorType === "se"}
              onClick={() =>
                setRefractiveErrorType(
                  refractiveErrorType === "se"
                    ? (setDisplayAxialLength(true), null)
                    : "se",
                )
              }
            >
              {ko ? "굴절이상(구면대응치)" : "Refractive error(SE)"}
            </SmallTextButton>
          </div>
          <div style={{ flex: 1 }} />
          <SmallTextButton
            style={{
              fontWeight: "bold",
            }}
            $active={true}
            onClick={() => {
              const reason = askDownloadReason();
              if (!reason) return;
              if (xlsxObjectURL.current) {
                URL.revokeObjectURL(xlsxObjectURL.current!);
              }
              logDownload({ reason, kind: "patient_chart", patient_id: patientId! })
                .then(() => generateXlsx(patientId!, queryClient))
                .then((xlsx) => xlsx.xlsx.writeBuffer())
                .then((buffer) => {
                  const url = URL.createObjectURL(
                    new Blob([buffer], {
                      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    }),
                  );
                  xlsxObjectURL.current = url;
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${patientQuery.data.registration_number}_${new Date().toLocaleDateString()}.xlsx`;
                  a.click();
                })
                .catch((e) => {
                  console.log(e);
                  alert("An error has occured while generating XLSX file");
                });
            }}
          >
            {ko ? "데이터 다운로드" : "Download data"}
          </SmallTextButton>
        </ReferenceRow>
        <ChartAndListWrapper>
          <ChartWrapper>
            {noProfile ? (
              <div style={{ padding: 24, background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 12, lineHeight: 1.6 }}>
                <b>성별·생년월일이 아직 없어 성장곡선을 그릴 수 없습니다.</b>
                <br />
                보호자가 마이오닥 앱에서 처방전 QR 을 연결하면 자동으로 채워집니다. 환자 목록에서 이 환자의 수정(연필) 버튼으로 직접 넣을 수도 있습니다.
              </div>
            ) : (
            <Chart
              displayAxialLength={displayAxialLength}
              refractiveErrorType={refractiveErrorType}
              sortedAxialLengthMeasurement={showHospital ? sortedAxialLength : []}
              sortedParentRecord={showParent ? sortedParentRecord : []}
              sortedParentRefractiveError={
                showParent ? sortedParentRefractiveError : []
              }
              sortedRefractiveErrorMeasurement={
                showHospital ? sortedRefractiveError : []
              }
              sortedTreatment={sortedTreatment}
              patientBirthday={new Date(patientQuery.data.date_of_birth)}
              patientSex={patientQuery.data.sex}
              referenceEthnicity={referenceEthnicity}
              onCanvasChange={(canvas) => {
                setTargetCanvas(canvas);
              }}
            />
            )}
            {!noProfile && (
            <MagnifyingGlass
              targetCanvas={targetCanvas}
              zoom={2}
              height={160}
              width={160}
            />
            )}
          </ChartWrapper>
          {!(displayAxialLength && refractiveErrorType) && (
            <MeasurementListWrapper
              style={{ display: "flex", flexDirection: "column" }}
            >
              <MeasurementList
                mode={viewMode}
                edit={edit}
                measurement={
                  displayAxialLength ? sortedAxialLength : sortedRefractiveError
                }
                onEdit={(measurement) => {
                  setEditTargetId(measurement.id);
                  displayAxialLength
                    ? setIsMeasurementRegisterDialogOpen(true)
                    : setIsRefractiveErrorRegisterDialogOpen(true);
                }}
                onAdd={() => {
                  setEditTargetId(null);
                  displayAxialLength
                    ? setIsMeasurementRegisterDialogOpen(true)
                    : setIsRefractiveErrorRegisterDialogOpen(true);
                }}
                onDelete={
                  displayAxialLength
                    ? handleDeleteMeasurement
                    : handleDeleteRefractiveError
                }
              />
              {displayAxialLength && !noProfile && (
                <RecentALGrowth
                  measurement={sortedAxialLength}
                  dateOfBirth={patientQuery.data.date_of_birth}
                />
              )}
              {/* 그래프 오른쪽 아래. 진료 중에 화면을 돌려 보호자에게 보여준다.
                  width 0 + minWidth 100%: 문구가 칸을 넓히지 않고 칸 폭에서 줄바꿈되게 -
                  안 그러면 오른쪽 칸이 커져 그래프가 좁아진다. */}
              <div
                style={{
                  marginTop: "auto",
                  paddingTop: 24,
                  width: 0,
                  minWidth: "100%",
                }}
              >
                <AppDownloadQr
                  size={88}
                  title="보호자 앱 안내"
                  description="보호자용 마이오닥 앱입니다. QR 코드를 스캔하면 아이폰은 App Store, 안드로이드는 Google Play로 연결됩니다."
                />
              </div>
            </MeasurementListWrapper>
          )}
        </ChartAndListWrapper>
        {!noProfile && <PercentileSummary
          sortedAxialLengthMeasurement={sortedAxialLength}
          patientBirthday={new Date(patientQuery.data.date_of_birth)}
          patientSex={patientQuery.data.sex}
          referenceEthnicity={referenceEthnicity}
        />}
        <HospitalRxList regNo={patientQuery.data.registration_number} />
        <PrescriptionList />
        <TreatmentList edit={edit} />
        <PatientDataInput patientId={patientId!} edit={edit} />
      </ContentDiv>

      <KInputDialog
        open={kInputDialogOpen}
        onClose={() => setKInputDialogOpen(false)}
        onConfirm={(data) => kValueMutation.mutate(data)}
        initialData={{
          K1: {
            od:
              patientQuery.data.patient_k.find(
                (k: { k_type: string }) => k.k_type === "K1",
              )?.od ?? null,
            os:
              patientQuery.data.patient_k.find(
                (k: { k_type: string }) => k.k_type === "K1",
              )?.os ?? null,
          },
          K2: {
            od:
              patientQuery.data.patient_k.find(
                (k: { k_type: string }) => k.k_type === "K2",
              )?.od ?? null,
            os:
              patientQuery.data.patient_k.find(
                (k: { k_type: string }) => k.k_type === "K2",
              )?.os ?? null,
          },
        }}
      />

      <AxialLengthRegisterDialog
        open={isMeasurementRegisterDialogOpen}
        onClose={() => setIsMeasurementRegisterDialogOpen(false)}
        onConfirm={({ instrumentId, date, od, os }) => {
          if (new Date(date) > new Date()) {
            alert("Can't register future measurement");
            return;
          }
          const previous = sortedAxialLength
            .filter(
              (m) => m.id !== editTargetId && new Date(m.date) < new Date(date),
            )
            .sort(
              (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
            )[0];
          const warnings = axialLengthQueryWarnings(
            { od, os, date },
            previous,
            axialThresholds,
          );
          if (warnings.length > 0) {
            const proceed = confirm(
              "다음 항목을 확인해주세요.\n\n" +
                warnings.join("\n") +
                "\n\n이대로 저장하시겠습니까?",
            );
            if (!proceed) return;
          }
          editTargetId
            ? updateMeasurementMutation.mutate({
                id: editTargetId!,
                data: {
                  instrument_id: instrumentId,
                  date,
                  od,
                  os,
                },
              })
            : registerMeasurementMutation.mutate({
                patient_id: patientId!,
                instrument_id: instrumentId,
                date,
                od,
                os,
              });
        }}
        initialData={
          editTargetId
            ? patientQuery.data?.measurement.find(
                (e: Measurement) => e.id === editTargetId,
              )
            : undefined
        }
      />
      <RefractiveErrorRegisterDialog
        open={isRefractiveErrorRegisterDialogOpen}
        onClose={() => setIsRefractiveErrorRegisterDialogOpen(false)}
        onConfirm={({ method_id, date, od_sph, od_cyl, os_sph, os_cyl }) => {
          editTargetId
            ? updateRefractiveErrorMutation.mutate({
                id: editTargetId!,
                data: {
                  method_id,
                  date,
                  od_sph,
                  od_cyl,
                  os_sph,
                  os_cyl,
                },
              })
            : registerRefractiveErrorMutation.mutate({
                patient_id: patientId!,
                method_id,
                date,
                od_sph,
                od_cyl,
                os_sph,
                os_cyl,
              });
        }}
        initialData={
          editTargetId
            ? patientQuery.data?.refractive_error.find(
                (e: RefractiveError) => e.id === editTargetId,
              )
            : undefined
        }
      />
      {explainOpen && (
        <PatientExplain
          dateOfBirth={patientQuery.data.date_of_birth}
          sex={patientQuery.data.sex}
          referenceEthnicity={referenceEthnicity}
          axialLength={sortedAxialLength}
          refractiveError={patientQuery.data.refractive_error ?? []}
          treatments={sortedTreatment}
          onClose={() => setExplainOpen(false)}
        />
      )}
    </ChartPageRoot>
  );
}

async function generateXlsx(
  patientId: string,
  queryClient: QueryClient,
): Promise<ExcelJS.Workbook> {
  const patient = await queryClient.fetchQuery({
    queryKey: ["patient", patientId],
    queryFn: () => getPatientDetail(patientId),
  });
  const latestPatientData = await queryClient.fetchQuery({
    queryKey: ["patientData", patientId],
    queryFn: () => getLatestPatientData(patientId),
  });

  const treatmentList = await queryClient.fetchQuery({
    queryKey: ["treatment"],
    queryFn: () => getTreatmentList(),
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const instrumentList = await queryClient.fetchQuery({
    queryKey: ["instrument"],
    queryFn: () => getInstrumentList(),
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const refractiveErrorMethodList = await queryClient.fetchQuery({
    queryKey: ["refractive_error_method"],
    queryFn: () => getRefractiveErrorMethodList(),
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const workbook = new ExcelJS.Workbook();
  const axialLengthWorksheet = workbook.addWorksheet("axial_length");
  axialLengthWorksheet.columns = [
    { header: "Date", key: "date" },
    { header: "instrument", key: "instrument" },
    { header: "OD", key: "od" },
    { header: "OS", key: "os" },
  ];
  patient.measurement.forEach((measurement: any) => {
    axialLengthWorksheet.addRow({
      date: measurement.date,
      instrument:
        instrumentList.find(
          (instrument: any) => instrument.id === measurement.instrument_id,
        )?.name ?? "",
      od: measurement.od,
      os: measurement.os,
    });
  });
  const refractiveErrorWorksheet = workbook.addWorksheet("refractive_error");
  refractiveErrorWorksheet.columns = [
    { header: "Date", key: "date" },
    { header: "method", key: "method" },
    { header: "OD(Sph)", key: "od_sph" },
    { header: "OD(Cyl)", key: "od_cyl" },
    { header: "OD(SE)", key: "od_se" },
    { header: "OS(Sph)", key: "os_sph" },
    { header: "OS(Cyl)", key: "os_cyl" },
    { header: "OS(SE)", key: "os_se" },
  ];
  patient.refractive_error.forEach((refractiveError: any) => {
    refractiveErrorWorksheet.addRow({
      date: refractiveError.date,
      method:
        refractiveErrorMethodList.find(
          (method: any) => method.id === refractiveError.method_id,
        )?.name ?? "",
      od_sph: refractiveError.od_sph ?? "",
      od_cyl: refractiveError.od_cyl ?? "",
      od_se: refractiveError.od_sph
        ? refractiveError.od_sph + (refractiveError.od_cyl ?? 0) * 0.5
        : "",
      os_sph: refractiveError.os_sph ?? "",
      os_cyl: refractiveError.os_cyl ?? "",
      os_se: refractiveError.os_sph
        ? refractiveError.os_sph + (refractiveError.os_cyl ?? 0) * 0.5
        : "",
    });
  });

  const treatmentWorksheet = workbook.addWorksheet("treatment");
  treatmentWorksheet.columns = [
    { header: "treatment", key: "treatment" },
    { header: "start_date", key: "start_date" },
    { header: "end_date", key: "end_date" },
  ];
  patient.patient_treatment.forEach((patientTreatment: any) => {
    treatmentWorksheet.addRow({
      treatment:
        treatmentList.find(
          (treatment: any) => treatment.id === patientTreatment.treatment_id,
        )?.name ?? "",
      start_date: patientTreatment.start_date.split("T")[0],
      end_date: patientTreatment.end_date?.split("T")[0] ?? "",
    });
  });

  const patientDataWorksheet = workbook.addWorksheet("patient_data");
  patientDataWorksheet.columns = [
    { header: "key", key: "key" },
    { header: "value", key: "value" },
  ];
  patientDataWorksheet.addRow({
    key: "hospital",
    value: patient.hospital.name,
  });
  patientDataWorksheet.addRow({
    key: "registration_number",
    value: patient.registration_number,
  });
  patientDataWorksheet.addRow({
    key: "date_of_birth",
    value: (patient.date_of_birth ?? "").split("T")[0],
  });
  patientDataWorksheet.addRow({
    key: "sex",
    value: patient.sex,
  });
  patientDataWorksheet.addRow({
    key: "ethnicity",
    value: patient.ethnicity.name,
  });

  patientDataWorksheet.addRow({
    key: "nearwork_activity",
    value: latestPatientData.nearwork_activity
      ? latestPatientData.nearwork_activity.hours
      : "(unknown)",
  });
  patientDataWorksheet.addRow({
    key: "outdoor_activity",
    value: latestPatientData.outdoor_activity
      ? latestPatientData.outdoor_activity.hours
      : "(unknown)",
  });
  patientDataWorksheet.addRow({
    key: "mother_myopia_status",
    value: latestPatientData.mother_myopia_status
      ? MYOPIA_STATUS_LABELS[latestPatientData.mother_myopia_status.status]
      : "(unknown)",
  });
  patientDataWorksheet.addRow({
    key: "father_myopia_status",
    value: latestPatientData.father_myopia_status
      ? MYOPIA_STATUS_LABELS[latestPatientData.father_myopia_status.status]
      : "(unknown)",
  });
  patientDataWorksheet.addRow({
    key: "K1(OD)",
    value: patient.patient_k.find((k: any) => k.k_type === "K1")?.od ?? "",
  });
  patientDataWorksheet.addRow({
    key: "K1(OS)",
    value: patient.patient_k.find((k: any) => k.k_type === "K1")?.os ?? "",
  });
  patientDataWorksheet.addRow({
    key: "K2(OD)",
    value: patient.patient_k.find((k: any) => k.k_type === "K2")?.od ?? "",
  });
  patientDataWorksheet.addRow({
    key: "K2(OS)",
    value: patient.patient_k.find((k: any) => k.k_type === "K2")?.os ?? "",
  });

  return workbook;
}
