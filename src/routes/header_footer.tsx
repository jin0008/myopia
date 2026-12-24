import { createContext, lazy, Suspense, useContext, useState } from "react";
import { Outlet } from "react-router";
import Header from "../components/header";
import Footer from "../components/footer";
import { UserContext } from "../App";

// 안축장 자동 입력은 레이아웃에 한 번만 붙여 어느 화면에서든 폴더 훑기·자동 저장을 이어 간다
// (차트를 보는 동안 멈춰서 "자동 불러오기가 안 된다"는 문의가 있었다). 패널 화면은 환자 목록이
// 놓아 둔 자리(AxialImportSlot)에 포털로 그린다.
const AutoImportPanel = lazy(() => import("./axial_length_growth/auto_import"));
const AxialSlotContext = createContext<(el: HTMLElement | null) => void>(() => {});

/** 환자 목록에서 자동 입력 패널이 보일 자리 */
export function AxialImportSlot() {
  return <div ref={useContext(AxialSlotContext)} />;
}

export default function HeaderFooterLayout() {
  const { user } = useContext(UserContext);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const showImport = !!user?.healthcare_professional?.approved && (!!user.axial_import || import.meta.env.DEV);
  return (
    <AxialSlotContext.Provider value={setSlot}>
    <div
      style={{
        // flex:1 (not height:100%) so it fills #root whose height is now
        // min-height, not a definite height — keeps the footer pinned to the
        // bottom while the sticky header still works on long pages.
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Header></Header>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
        }}
      >
        <div style={{ flexGrow: 1 }}>
          <Outlet />
        </div>
        <Footer />
      </div>
      {showImport && (
        <Suspense fallback={null}>
          <AutoImportPanel slot={slot} />
        </Suspense>
      )}
    </div>
    </AxialSlotContext.Provider>
  );
}
