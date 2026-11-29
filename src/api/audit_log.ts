import { jsonFetchWithSession } from "../lib/fetch";
import { API_ROOT } from "./root";

export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "READ" | "EXPORT";
export type AuditStatus = "SUCCESS" | "FAILURE" | "REVERTED";

export interface AuditLogFilters {
  from?: string;
  to?: string;
  hospital_id?: string;
  action?: AuditAction;
  status?: AuditStatus;
  actor_id?: string;
  patient_id?: string;
  table_name?: string;
}

export interface AuditLogRow {
  id: string;
  table_name: string;
  record_id: string | null;
  action: AuditAction;
  status: AuditStatus;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  actor_hospital_id: string | null;
  patient_id: string | null;
  hospital_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  changed_fields: string[];
  error_message: string | null;
  created_at: string;
  actor: { email: string | null } | null;
}

export interface AuditLogPage {
  page: number;
  pageSize: number;
  total: number;
  rows: AuditLogRow[];
}

function toQuery(
  filters: AuditLogFilters,
  extra: Record<string, string | number> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, ...extra })) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

export function getAuditLogs(
  filters: AuditLogFilters,
  page: number,
  pageSize: number,
): Promise<AuditLogPage> {
  const query = toQuery(filters, { page, pageSize });
  return jsonFetchWithSession<AuditLogPage>(
    API_ROOT + "/audit_log?" + query,
  );
}

// Downloads the filtered audit logs via the backend export endpoint. Using the
// server endpoint (instead of building the file client-side) ensures the export
// itself is recorded as an audit_log EXPORT action.
export async function downloadAuditLogExport(
  filters: AuditLogFilters,
  format: "csv" | "xlsx",
  reason: string,
): Promise<void> {
  const session_key = localStorage.getItem("session_key");
  const query = toQuery(filters, { format, reason });
  const result = await fetch(API_ROOT + "/audit_log/export?" + query, {
    headers: { Authorization: `Bearer ${session_key}` },
  });
  if (!result.ok) {
    throw new Error(`Export failed (${result.status})`);
  }

  const blob = await result.blob();
  const disposition = result.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="?([^"]+)"?/);
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = match?.[1] ?? `audit_log_${stamp}.${format}`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * 개인정보가 든 파일을 내려받기 전에 사유를 묻는다(IDX 내부관리규정).
 * 취소하거나 너무 짧으면 null - 부르는 쪽은 다운로드를 멈춘다.
 */
export function askDownloadReason(): string | null {
  const r = prompt(
    "개인정보가 포함된 파일입니다.\n다운로드 사유를 입력해 주세요. (예: 학회 발표 자료 준비, 환자 요청)",
  );
  if (r == null) return null;
  const t = r.trim();
  if (t.length < 2) {
    alert("다운로드 사유를 2자 이상 입력해 주세요.");
    return null;
  }
  return t;
}

/** 화면에서 만들어 내려받는 파일의 사유를 감사 로그에 남긴다. 실패하면 파일을 만들지 않는다. */
export function logDownload(body: {
  reason: string;
  kind: "patient_chart" | "hospital_measurements";
  patient_id?: string;
  hospital_id?: string;
  count?: number;
}): Promise<void> {
  return jsonFetchWithSession(API_ROOT + "/audit_log/download", { method: "POST" }, body, false);
}
