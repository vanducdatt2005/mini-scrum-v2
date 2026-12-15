import { useCallback, useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import OnboardingModal from "./OnboardingModal";
import ConventionsNoticeModal from "./ConventionsNoticeModal";
import { useSidebar } from "../context/SidebarContext";
import { useSocketContext } from "../context/SocketContext";
import { getProjectOnboarding } from "../services/api";

function MainLayoutContent({ children, activePage, header, showHeader = true, projectId }) {
  const { isOpen, close } = useSidebar();
  const { socket } = useSocketContext();
  const [onboardingData, setOnboardingData] = useState(null);
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);

  const loadOnboarding = useCallback(() => {
    if (!projectId) {
      setOnboardingData(null);
      setShowOnboardingModal(false);
      return;
    }
    return getProjectOnboarding(projectId)
      .then((res) => {
        const data = res.data;
        setOnboardingData(data);
        setShowOnboardingModal(activePage !== "Onboarding" && Boolean(data?.shouldAutoShow));
      })
      .catch((err) => {
        console.error("Lỗi tải trạng thái onboarding:", err);
      });
  }, [projectId, activePage]);

  useEffect(() => {
    loadOnboarding();
  }, [loadOnboarding]);

  // Realtime khi PO/SM lưu quy ước mới cho dự án -> bật thông báo ngay cho thành viên đang xem dự án
  useEffect(() => {
    if (!socket || !projectId) return;

    const handleConventionsUpdated = (payload) => {
      if (payload?.projectId === projectId) {
        loadOnboarding();
      }
    };

    socket.on("project:conventions_updated", handleConventionsUpdated);
    return () => {
      socket.off("project:conventions_updated", handleConventionsUpdated);
    };
  }, [socket, projectId, loadOnboarding]);

  const handleUpdateOnboarding = (nextData) => {
    setOnboardingData(nextData);
    if (nextData?.progress?.status === "COMPLETED") {
      return;
    }
    if (nextData && !nextData.shouldAutoShow && nextData.progress?.status === "SKIPPED") {
      setShowOnboardingModal(false);
    }
  };

  const handleAckConventions = () => {
    setOnboardingData((prev) => (prev ? { ...prev, hasUnreadConventionsUpdate: false } : prev));
  };

  const showConventionsPopup =
    Boolean(projectId) &&
    activePage !== "Onboarding" &&
    !showOnboardingModal &&
    Boolean(onboardingData?.hasUnreadConventionsUpdate);

  return (
    <div className="flex min-h-screen bg-surface">
      {/* Sidebar - Mobile Drawer / Desktop Fixed */}
      <Sidebar
        activePage={activePage}
        isOpen={isOpen}
        onClose={close}
        projectId={projectId}
        onboardingStatus={onboardingData?.progress?.status}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen md:ml-60 w-full transition-all duration-200">
        {showHeader && (header || <TopBar projectId={projectId} />)}

        <main className={`flex-1 min-w-0 p-3 sm:p-5 md:p-6 ${!showHeader ? 'pt-4' : ''}`}>
          {children}
        </main>
      </div>

      {projectId && onboardingData && (
        <OnboardingModal
          isOpen={showOnboardingModal}
          projectId={projectId}
          data={onboardingData}
          onUpdateData={handleUpdateOnboarding}
          onClose={() => setShowOnboardingModal(false)}
        />
      )}

      {projectId && onboardingData && (
        <ConventionsNoticeModal
          isOpen={showConventionsPopup}
          projectId={projectId}
          data={onboardingData}
          onAcknowledged={handleAckConventions}
        />
      )}
    </div>
  );
}

export default function MainLayout(props) {
  return <MainLayoutContent {...props} />;
}
