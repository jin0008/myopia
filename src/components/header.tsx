import styled from "styled-components";
import { MYODOC_PORTAL_VISIBLE } from "../constants/features";
import { PrimaryButton, GrayButton, OutlinedButton } from "./button";
import { useNavigate, useLocation } from "react-router";
import { useContext, useState, useEffect } from "react";
import { UserContext } from "../App";
import { logout } from "../api/auth";
import { useQueryClient } from "@tanstack/react-query";
import Menu from "@mui/icons-material/Menu";
import Close from "@mui/icons-material/Close";
import Login from "@mui/icons-material/Login";
import Logout from "@mui/icons-material/Logout";
import SwapHoriz from "@mui/icons-material/SwapHoriz";
import ReceiptLong from "@mui/icons-material/ReceiptLong";
import { DesktopOnly, MobileOnly } from "./reactive";
import { COMPACT_MEDIA } from "../lib/constants";
import theme from "../theme";
import Logo from "./logo";
import { useLanguage } from "../lib/language_context";
import { PartnerInviteTip, canInvitePartner, openPartnerSignup } from "./partner_invite";

const HeaderContainer = styled.header`
  position: sticky;
  top: 0;
  z-index: 1000;
  transition: background-color 0.3s ease;
  width: 100%;
  height: 64px;
  background-color: white;
  align-content: center;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
`;

const NavContent = styled.div`
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 24px;

  @media ${COMPACT_MEDIA} {
    padding: 0 16px;
    padding-right: 48px;
  }
`;

const DesktopNav = styled.nav`
  display: flex;
  align-items: center;
  gap: 24px;
`;

const rxBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 18px",
  fontSize: 13,
  fontWeight: 700,
  borderRadius: 20,
  border: 0,
  background: "#F97316",
  color: "white",
  cursor: "pointer",
  fontFamily: "inherit",
};

const NavLink = styled.span<{ $isActive?: boolean }>`
  font-size: 14px;
  color: ${(props) =>
    props.$isActive ? theme.primary : theme.textPrimary};
  cursor: pointer;
  transition: color 0.2s;
  font-weight: ${(props) => (props.$isActive ? "600" : "400")};
  white-space: nowrap;

  &:hover {
    color: ${theme.primary};
  }
`;

const RightSection = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`;

const LangToggle = styled.div`
  display: inline-flex;
  align-items: center;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 20px;
  overflow: hidden;
`;

const LangOption = styled.button<{ $active: boolean }>`
  border: none;
  background: ${(props) => (props.$active ? theme.primary : "transparent")};
  color: ${(props) => (props.$active ? "white" : theme.textPrimary)};
  font-size: 12px;
  font-weight: 600;
  padding: 6px 12px;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
`;

const MobileMenuButton = styled.div`
  position: absolute;
  height: 24px;
  width: 24px;
  top: 18px;
  right: 16px;
  cursor: pointer;
  z-index: 1002;
  color: var(--primary-text);
`;

const MobileOverlay = styled.div<{ $isOpen: boolean }>`
  position: absolute;
  top: 0;
  right: 0;
  width: 70%;
  max-width: 300px;
  height: 100%;
  background: white;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: 80px 32px calc(24px + env(safe-area-inset-bottom, 0px));
  gap: 20px;
  overflow-y: auto;
  pointer-events: ${(props) => (props.$isOpen ? "auto" : "none")};
  box-shadow: -4px 0 24px rgba(0, 0, 0, 0.1);
  transform: translateX(${(props) => (props.$isOpen ? "0" : "100%")});
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
`;

// Viewport-sized clipping layer for the off-canvas menu. The closed overlay is
// translated 100% to the right (off-screen); without this wrapper it widens the
// document and causes a horizontal scrollbar on browsers that don't support
// `overflow: clip` (e.g. older iOS Safari). Being `position: fixed` it doesn't
// affect the sticky header.
const MobileMenuPortal = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 100vh; /* fallback for browsers without dvh (iOS Safari < 15.4) */
  height: 100dvh;
  overflow: hidden;
  pointer-events: none;
  /* Above all page content — the Logo component carries z-index:1002, so the
     open sidebar must sit higher to cover it. */
  z-index: 2000;
`;

const MobileBackdrop = styled.div<{ $isOpen: boolean }>`
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.3);
  opacity: ${(props) => (props.$isOpen ? 1 : 0)};
  pointer-events: ${(props) => (props.$isOpen ? "auto" : "none")};
  transition: opacity 0.3s ease;
`;

const MobileNavLink = styled.span<{ $isActive?: boolean }>`
  font-size: 18px;
  font-weight: ${(props) => (props.$isActive ? "600" : "400")};
  color: ${(props) =>
    props.$isActive ? theme.primary : theme.textPrimary};
  cursor: pointer;

  &:active {
    opacity: 0.6;
  }
`;

const MobileButtonsSection = styled.div`
  /* Sit right below the nav (not pinned to the bottom) so the login/logout
     button is always visible and never clipped by the iOS bottom toolbar. */
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

export default function Header() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, role, setRole } = useContext(UserContext);
  const { language, setLanguage } = useLanguage();

  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout()
      .then(() => queryClient.invalidateQueries({ queryKey: ["currentUser"] }))
      .catch(() => alert("Logout failed"))
      .finally(() => navigate("/login"));
  };

  // Bilingual nav labels. Only these top-level items are translated for now;
  // the rest of the app stays in English until further localization.
  // 처방전을 쓸 수 있는 의료인은 오른쪽 위 'User Type' 자리에 '안경처방전' 버튼을 둔다 - 처방전으로
  // 가는 길이 User Type 뿐이라 교수님이 로그아웃했다 들어오셨다(11/30). 유형 바꾸기는 사용자설정에 남긴다.
  const canRx = !!user?.rx_pilot && !!user?.healthcare_professional?.approved;
  const navItems = [
    { en: "Growth Chart", ko: "근시성장곡선", path: `/axial_length_growth/${role}`, show: true },
    { en: "News", ko: "최신논문", path: "/news", show: true },
    { en: "Who We Are", ko: "참여병원", path: "/who_we_are", show: true },
    { en: "Treatments", ko: "근시치료", path: "/treatments", show: true },
    { en: "User Guide", ko: "사용법", path: "/user-guide", show: true },
    { en: "Profile", ko: "사용자설정", path: "/profile", show: true },
  ];
  // 처방전은 의료인 화면이다 - 일반사용자 모드에서 눌러도 의료인으로 바꿔 연다.
  const goRx = () => {
    if (role !== "healthcare_professional") setRole("healthcare_professional");
    navigate("/prescription");
  };
  const labelOf = (item: { en: string; ko: string }) =>
    language === "ko" ? item.ko : item.en;

  const langToggle = (
    <LangToggle role="group" aria-label="language">
      <LangOption $active={language === "ko"} onClick={() => setLanguage("ko")}>
        KOR
      </LangOption>
      <LangOption $active={language === "en"} onClick={() => setLanguage("en")}>
        ENG
      </LangOption>
    </LangToggle>
  );

  return (
    <>
      <HeaderContainer
        style={
          isScrolled
            ? {
                boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
              }
            : undefined
        }
      >
        <NavContent>
          <Logo onClick={() => navigate("/")} />

          <DesktopOnly>
            <DesktopNav>
              {navItems.filter((item) => item.show).map((item) => (
                <NavLink
                  key={item.en}
                  $isActive={location.pathname.includes(item.path)}
                  onClick={() => navigate(item.path)}
                >
                  {labelOf(item)}
                </NavLink>
              ))}
            </DesktopNav>
          </DesktopOnly>

          <DesktopOnly>
            <RightSection>
              {langToggle}
              {MYODOC_PORTAL_VISIBLE && user?.healthcare_professional?.is_admin && (
                <OutlinedButton
                  style={{ padding: "8px 18px", fontSize: "13px", borderRadius: "20px" }}
                  onClick={() => navigate("/partner/profile?as=hospital")}
                >
                  myodoc 관리
                </OutlinedButton>
              )}
              {canInvitePartner(user) && (
                <OutlinedButton
                  style={{ padding: "8px 18px", fontSize: "13px", borderRadius: "20px" }}
                  onClick={() => openPartnerSignup(user)}
                >
                  {language === "ko" ? "마이오닥 파트너 가입" : "myodoc Partner"}
                </OutlinedButton>
              )}
              {user && canRx && (
                <button type="button" style={rxBtnStyle} onClick={goRx}>
                  <ReceiptLong style={{ fontSize: "16px" }} />
                  안경처방전
                </button>
              )}
              {user && !canRx && (
                <OutlinedButton
                  style={{ padding: "8px 18px", fontSize: "13px", borderRadius: "20px" }}
                  onClick={() => navigate("/choose_profile")}
                >
                  <SwapHoriz style={{ fontSize: "16px" }} />
                  User Type
                </OutlinedButton>
              )}
              {user ? (
                <GrayButton
                  style={{ padding: "8px 18px", fontSize: "13px", borderRadius: "20px", backgroundColor: "#444" }}
                  onClick={handleLogout}
                >
                  <Logout style={{ fontSize: "16px" }} />
                  Logout
                </GrayButton>
              ) : (
                <PrimaryButton
                  style={{ padding: "8px 18px", fontSize: "13px", borderRadius: "20px" }}
                  onClick={() => navigate("/login")}
                >
                  <Login style={{ fontSize: "16px" }} />
                  Login
                </PrimaryButton>
              )}
            </RightSection>
          </DesktopOnly>

          <MobileOnly>
            <MobileMenuButton onClick={() => setIsMobileMenuOpen(true)}>
              <Menu />
            </MobileMenuButton>
          </MobileOnly>
        </NavContent>
      </HeaderContainer>

      <MobileMenuPortal>
        <MobileBackdrop
          $isOpen={isMobileMenuOpen}
          onClick={() => setIsMobileMenuOpen(false)}
        />
        <MobileOverlay $isOpen={isMobileMenuOpen}>
        <div
          style={{ position: "absolute", top: "18px", right: "16px", cursor: "pointer" }}
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <Close />
        </div>
        {navItems.filter((item) => item.show).map((item) => (
          <MobileNavLink
            key={item.en}
            $isActive={location.pathname.includes(item.path)}
            onClick={() => navigate(item.path)}
          >
            {labelOf(item)}
          </MobileNavLink>
        ))}
        <MobileButtonsSection>
          <div style={{ display: "flex", justifyContent: "center" }}>
            {langToggle}
          </div>
          {MYODOC_PORTAL_VISIBLE && user?.healthcare_professional?.is_admin && (
            <PrimaryButton
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => navigate("/partner/profile?as=hospital")}
            >
              myodoc 관리
            </PrimaryButton>
          )}
          {canInvitePartner(user) && (
            <OutlinedButton
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => {
                setIsMobileMenuOpen(false);
                openPartnerSignup(user);
              }}
            >
              {language === "ko" ? "마이오닥 파트너 가입" : "myodoc Partner"}
            </OutlinedButton>
          )}
          {user && (
            <PrimaryButton
              style={{ width: "100%", justifyContent: "center", ...(canRx ? { background: "#F97316" } : {}) }}
              onClick={canRx ? goRx : () => navigate("/choose_profile")}
            >
              {canRx ? <ReceiptLong style={{ fontSize: "18px" }} /> : <SwapHoriz style={{ fontSize: "18px" }} />}
              {canRx ? "안경처방전" : "User Type"}
            </PrimaryButton>
          )}
          {user ? (
            <GrayButton
              style={{ width: "100%", justifyContent: "center" }}
              onClick={handleLogout}
            >
              <Logout style={{ fontSize: "18px" }} />
              Logout
            </GrayButton>
          ) : (
            <PrimaryButton
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => navigate("/login")}
            >
              <Login style={{ fontSize: "18px" }} />
              Login
            </PrimaryButton>
          )}
        </MobileButtonsSection>
        </MobileOverlay>
      </MobileMenuPortal>
      <PartnerInviteTip />
    </>
  );
}
