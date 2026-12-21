import { useContext } from "react";
import { useLocation } from "react-router";

import { UserContext } from "../App";
import { useLanguage } from "../lib/language_context";
import { TipModal, useTip } from "./feature_tips";
import { PrimaryButton, GrayButton } from "./button";

/**
 * myopia 에 등록된 의사에게 마이오닥 파트너 가입을 권한다.
 *
 * 두 계정은 따로다 - 여기 의사 계정(병원 소속)과 파트너 계정(이메일 가입,
 * 운영자가 확인 후 찾기탭 병원에 연결)을 잇는 값이 없다. 그래서 이미 파트너인
 * 의사에게도 한 번은 뜬다. 한 번뿐이라 두었다.
 *
 * 가입 페이지에는 이 계정에서 아는 병원명·이름·이메일을 채워 보낸다. 주소(쿼리)에
 * 싣지 않고 localStorage 로 넘긴다 - 주소에 이메일·실명이 있으면 공용 PC 방문
 * 기록과 서버 접속 로그에 남는다. 새 탭으로 연다 - 진료 중 보던 화면을 잃지 않게.
 */

const TIP_KEY = "partner_invite_2026_12";

type User = {
  email?: string | null;
  healthcare_professional?: {
    name?: string;
    approved?: boolean;
    country?: { code?: string } | null;
    hospital?: { name?: string; name_ko?: string | null };
  } | null;
} | null | undefined;

/** 승인된 한국 의료인만. 승인 전 계정은 아직 그 병원 사람인지 확인되지 않았고,
 *  마이오닥은 국내 보호자 앱이라 해외 병원은 올라갈 자리가 없다. */
export function canInvitePartner(user: User): boolean {
  const hp = user?.healthcare_professional;
  return !!hp?.approved && hp.country?.code === "KR";
}

/** PartnerSignup 이 읽고 바로 지운다. */
export const PREFILL_KEY = "partner_signup_prefill";

export function openPartnerSignup(user: User) {
  const hp = user?.healthcare_professional;
  try {
    localStorage.setItem(
      PREFILL_KEY,
      JSON.stringify({
        hospital_name: hp?.hospital?.name_ko || hp?.hospital?.name || "",
        contact_name: hp?.name ?? "",
        email: user?.email ?? "",
      }),
    );
  } catch {
    // 저장소가 막힌 브라우저면 빈 폼으로 연다.
  }
  window.open("/partner/signup", "_blank", "noopener");
}

/** 로그인 후 아무 화면에서나 계정당 한 번. 헤더에 붙어 있다. */
export function PartnerInviteTip() {
  const { user } = useContext(UserContext);
  const { pathname } = useLocation();
  const { language } = useLanguage();
  const ko = language === "ko";
  // 사용자 유형 화면(처방전 소개 팝업)·차트(설명 버튼 말풍선)에는 다른 안내가
  // 따로 뜬다 - 겹치지 않게. 파트너 화면에서는 이미 그쪽에 와 있다.
  const enabled =
    canInvitePartner(user) &&
    pathname !== "/choose_profile" &&
    !pathname.startsWith("/chart") &&
    !pathname.startsWith("/partner");
  const [show, dismiss] = useTip(TIP_KEY, enabled);
  if (!show) return null;
  return (
    <TipModal
      title={ko ? "마이오닥 파트너 모집" : "Join myodoc as a partner"}
      onClose={dismiss}
      actions={
        <>
          <GrayButton onClick={dismiss}>{ko ? "다음에" : "Later"}</GrayButton>
          <PrimaryButton
            onClick={() => {
              openPartnerSignup(user);
              dismiss();
            }}
          >
            {ko ? "파트너 가입하기" : "Sign up"}
          </PrimaryButton>
        </>
      }
    >
      <p style={{ margin: 0, lineHeight: 1.6, color: "#374151", wordBreak: "keep-all" }}>
        {ko
          ? "근시 치료 병원을 찾는 보호자에게 병원을 직접 소개해 보세요."
          : "Introduce your clinic to parents looking for myopia care."}
        <br />
        {ko
          ? "병원 정보를 올리고 보호자 질문에 답할 수 있습니다."
          : "Publish your clinic details and answer parents' questions."}
      </p>
    </TipModal>
  );
}
