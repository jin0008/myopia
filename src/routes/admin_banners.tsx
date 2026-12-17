import { useContext, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { UserContext } from "../App";
import { PrimaryButton, PrimaryNagativeButton } from "../components/button";
import {
  createBanner,
  deleteBanner,
  listBanners,
  updateBanner,
  uploadBannerImage,
  type AdBanner,
  type BannerInput,
} from "../api/banner";

// <input type="datetime-local"> shows/edits a naive local wall-clock string
// (no timezone), while the API stores UTC ISO strings. toISOString() on the
// typed value already round-trips correctly (the browser parses the naive
// string as local time), but the reverse — pre-filling the input from a
// stored UTC ISO string — needs an explicit local-time format, otherwise the
// input shows the raw UTC clock time as if it were local (e.g. off by 9h in KST).
function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY: BannerInput = {
  admin_name: "",
  is_ad: false,
  layout: "wide",
  title: "",
  subtitle: "",
  badge_text: "",
  image_url: "",
  link_url: "",
  placement: "home",
  sort_order: 0,
  active: true,
};

/** 앱이 그리는 모양별 권장 이미지. 앱(myodoc InlineAd)의 기준과 맞춘다:
 *  전체 배너는 그림 제 비율 그대로 목록 폭 전체로, 좌측 썸네일은 64px 정사각형
 *  + 글 두 줄로 그린다. 업데이트 전 앱은 좌측 썸네일 배너만 받는다(백엔드 #211). */
const SIZE_HINT = {
  home: "홈 배너: 1934×813px (가로:세로 약 2.4:1). 오른쪽 위는 AD 표시 자리라 비워 둘 것",
  wide:
    "전체 배너: 1934×540px 권장 (띠 모양, 1934×813 도 가능 - 그림 비율 그대로 목록 폭 전체). " +
    "글씨는 그림 안에 넣고 제목 칸은 비울 것, 오른쪽 위는 '광고' 표시 자리. 업데이트 전 앱에는 안 보임",
  compact:
    "좌측 썸네일: 정사각형 300×300px 이상. 제목(15자 안팎)·서브타이틀(20자 안팎)이 그림 오른쪽에 한 줄씩 - 제목을 꼭 적을 것. " +
    "업데이트 전 앱에도 보임",
};

/** 모르는 값이 오면 그대로 쓴다 - 예전에 자유 입력으로 넣은 것이 있을 수 있다. */
const PLACEMENT_LABEL: Record<string, string> = {
  home: "홈",
  community: "커뮤니티",
};

export default function AdminBanners() {
  const { user } = useContext(UserContext);
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BannerInput>(EMPTY);

  const listQuery = useQuery({ queryKey: ["admin", "banners"], queryFn: listBanners });

  const saveMutation = useMutation({
    mutationFn: () => {
      // 모양은 커뮤니티에서만 쓴다. 숨겨진 채 남은 값이 저장되면, 나중에
      // 커뮤니티로 옮겼을 때 아무도 고른 적 없는 모양으로 나온다.
      // 예전 '자동'(빈 값) 배너는 운영자가 모양을 고르기 전까지 그대로 둔다 -
      // 앱이 그림 비율로 썸네일/전체를 정하던 것을 저장 한 번에 바꾸면 안 된다.
      const layout = form.placement === "community" ? form.layout : "";
      const body: BannerInput = { ...form, layout };
      return editingId ? updateBanner(editingId, body) : createBanner(body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "banners"] });
      reset();
    },
    // 실패해도 아무 일이 없었다. 눌러도 폼이 그대로 있으니 저장된 줄 알고
    // 나가거나, 같은 버튼을 계속 누른다.
    onError: (e: any) => alert(e?.message || `저장하지 못했습니다. (${e?.code ?? "네트워크 오류"})`),
  });

  const delMutation = useMutation({
    mutationFn: (id: string) => deleteBanner(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "banners"] }),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadBannerImage(file),
    onSuccess: ({ url }) => setForm((f) => ({ ...f, image_url: url })),
    // nginx 413 처럼 문구 없이 실패하면 빈 팝업이 떴다 - ?? 는 "" 를 못 거른다.
    onError: (e: any) =>
      alert(
        e?.code === 413
          ? "파일이 너무 큽니다. 5MB 이하로 올려 주세요."
          : e?.message || `이미지 업로드 실패 (${e?.code ?? "네트워크 오류"})`,
      ),
  });

  function reset() {
    setEditingId(null);
    setForm(EMPTY);
  }

  function startEdit(b: AdBanner) {
    setEditingId(b.id);
    setForm({
      admin_name: b.admin_name || b.title,
      is_ad: b.is_ad,
      // 빈 값은 커뮤니티의 예전 '자동'일 때만 남긴다. 홈 배너를 커뮤니티로 옮기면 전체 배너.
      layout: b.layout ?? (b.placement === "community" ? "" : "wide"),
      title: b.title,
      subtitle: b.subtitle ?? "",
      badge_text: b.badge_text ?? "",
      image_url: b.image_url,
      link_url: b.link_url,
      placement: b.placement,
      sort_order: b.sort_order,
      active: b.active,
      start_at: b.start_at,
      end_at: b.end_at,
    });
  }

  if (!user?.is_site_admin) {
    return <div style={{ padding: 24 }}>Not authorized</div>;
  }

  const setText = (k: keyof BannerInput) => (e: any) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // 빠진 칸이 있으면 버튼이 아무 반응 없이 무시됐다. 무엇이 빠졌는지 알려 준다.
  const missing = [
    !form.admin_name.trim() && "관리용 이름",
    !form.image_url.trim() && "이미지",
    !form.link_url.trim() && "연결 링크 URL",
    // 좌측 썸네일은 그림이 2cm 라 글이 없으면 무슨 광고인지 알 수 없다.
    form.placement === "community" && form.layout === "compact" && !form.title.trim() &&
      "배너 제목(좌측 썸네일)",
  ].filter(Boolean);

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <h1>배너 관리</h1>

      <div style={card}>
        <h2>{editingId ? "배너 수정" : "새 배너"}</h2>
        <Field label="관리용 이름 (이 목록에서만 보임)">
          <input value={form.admin_name} onChange={setText("admin_name")} style={inp} />
        </Field>
        <Field label="배너 제목 (앱에 보임, 비워도 됨)">
          <input value={form.title} onChange={setText("title")} style={inp} />
        </Field>
        <Field label="서브타이틀">
          <input value={form.subtitle} onChange={setText("subtitle")} style={inp} />
        </Field>
        <Field label="배지 텍스트 (예: 기간 할인)">
          <input value={form.badge_text} onChange={setText("badge_text")} style={inp} />
        </Field>
        <Field label="이미지">
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              value={form.image_url}
              onChange={setText("image_url")}
              style={{ ...inp, flex: 1 }}
              placeholder="파일 업로드 또는 이미지 URL 직접 입력"
            />
            <label
              style={{
                ...uploadBtn,
                opacity: uploadMutation.isPending ? 0.6 : 1,
                pointerEvents: uploadMutation.isPending ? "none" : "auto",
              }}
            >
              {uploadMutation.isPending ? "업로드 중…" : "파일 선택"}
              <input
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadMutation.mutate(file);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div style={{ marginTop: 6, fontSize: 13, color: "#666" }}>
            {form.placement !== "community" ? SIZE_HINT.home : SIZE_HINT[form.layout || "wide"]}
          </div>
          {form.image_url ? (
            <img
              src={form.image_url}
              alt=""
              style={{ marginTop: 8, maxWidth: 240, maxHeight: 140, borderRadius: 8, display: "block" }}
            />
          ) : null}
        </Field>
        <Field label="연결 링크 URL">
          <input value={form.link_url} onChange={setText("link_url")} style={inp} />
        </Field>
        <div style={{ display: "flex", gap: 12 }}>
          {/* 자유 입력이었다. 오타 하나면("comunity") 아무 데도 안 뜨는
              배너가 되는데, 등록은 성공한 것처럼 보인다. */}
          <Field label="노출 위치">
            <select value={form.placement} onChange={setText("placement")} style={inp}>
              <option value="home">홈 — 배너 캐러셀</option>
              <option value="community">커뮤니티 — 글 사이에 끼움</option>
            </select>
          </Field>
          {/* 홈은 늘 전체 배너 캐러셀이라 고를 것이 없다. */}
          {form.placement === "community" ? (
            <Field label="모양">
              <select value={form.layout ?? ""} onChange={setText("layout")} style={inp}>
                {/* 예전에 자동으로 저장된 배너를 열었을 때만. 새로 고를 수는 없다. */}
                {!form.layout ? (
                  <option value="" disabled>
                    자동(예전) — 그림 비율로 정해짐, 둘 중 하나로 바꿔 주세요
                  </option>
                ) : null}
                <option value="wide">전체 배너 (목록 폭 전체)</option>
                <option value="compact">좌측 썸네일 (정사각형 + 글 두 줄)</option>
              </select>
            </Field>
          ) : null}
          <Field label="정렬 순서 (낮을수록 먼저)">
            <input
              type="number"
              value={form.sort_order}
              onChange={(e) =>
                setForm((f) => ({ ...f, sort_order: Number(e.target.value) || 0 }))
              }
              style={inp}
            />
          </Field>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Field label="시작일시 (비우면 즉시)">
            <input
              type="datetime-local"
              value={form.start_at ? toLocalInputValue(form.start_at) : ""}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  start_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                }))
              }
              style={inp}
            />
          </Field>
          <Field label="종료일시 (비우면 무기한)">
            <input
              type="datetime-local"
              value={form.end_at ? toLocalInputValue(form.end_at) : ""}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  end_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                }))
              }
              style={inp}
            />
          </Field>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0" }}>
          <input
            type="checkbox"
            checked={!!form.active}
            onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
          />
          활성 (체크 해제 시 앱에 노출되지 않음)
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0" }}>
          <input
            type="checkbox"
            checked={!!form.is_ad}
            onChange={(e) => setForm((f) => ({ ...f, is_ad: e.target.checked }))}
          />
          광고 (앱 배너 우측 상단에 AD 표시)
        </label>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <PrimaryButton
            onClick={() =>
              missing.length
                ? alert(`${missing.join(", ")}을(를) 입력해 주세요.`)
                : saveMutation.mutate()
            }
          >
            {editingId ? "수정 저장" : "생성"}
          </PrimaryButton>
          {editingId && <PrimaryNagativeButton onClick={reset}>취소</PrimaryNagativeButton>}
        </div>
        {saveMutation.isError && <p style={{ color: "red" }}>저장에 실패했습니다.</p>}
      </div>

      <h2 style={{ marginTop: 28 }}>배너 목록</h2>
      {listQuery.isLoading ? (
        <div>Loading…</div>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={th}>제목</th>
              <th style={th}>위치</th>
              <th style={th}>30일 노출</th>
              <th style={th}>클릭</th>
              <th style={th}>순서</th>
              <th style={th}>활성</th>
              <th style={th} />
            </tr>
          </thead>
          <tbody>
            {listQuery.data?.map((b) => (
              <tr key={b.id}>
                <td style={td}>{b.admin_name || b.title || "(이름 없음)"}{b.is_ad ? " · AD" : ""}</td>
                <td style={td}>{PLACEMENT_LABEL[b.placement] ?? b.placement}</td>
                <td style={td}>{(b.impressions30d ?? 0).toLocaleString("ko-KR")}</td>
                <td style={td}>{(b.clicks30d ?? 0).toLocaleString("ko-KR")}</td>
                <td style={td}>{b.sort_order}</td>
                <td style={td}>{b.active ? "O" : "-"}</td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>
                  <PrimaryButton onClick={() => startEdit(b)}>수정</PrimaryButton>{" "}
                  <PrimaryNagativeButton
                    onClick={() => {
                      if (confirm("이 배너를 삭제할까요?")) delMutation.mutate(b.id);
                    }}
                  >
                    삭제
                  </PrimaryNagativeButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 10, flex: 1 }}>
      <label style={{ display: "block", fontSize: 13, color: "#555", marginBottom: 4 }}>
        {label}
      </label>
      {children}
    </div>
  );
}

const card: CSSProperties = {
  border: "1px solid #ddd",
  borderRadius: 8,
  padding: 16,
  marginTop: 12,
};
const inp: CSSProperties = {
  width: "100%",
  padding: 8,
  border: "1px solid #ccc",
  borderRadius: 6,
  boxSizing: "border-box",
};
const uploadBtn: CSSProperties = {
  flexShrink: 0,
  padding: "8px 14px",
  border: "1px solid #ccc",
  borderRadius: 6,
  background: "#f3f4f6",
  cursor: "pointer",
  fontSize: 13,
  whiteSpace: "nowrap",
};
const th: CSSProperties = { textAlign: "left", borderBottom: "2px solid #eee", padding: 8 };
const td: CSSProperties = { borderBottom: "1px solid #eee", padding: 8 };
