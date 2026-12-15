import { useNavigate } from "react-router-dom";
import AppHeader from "./AppHeader";
import { Button } from "./ui/Primitives";

export default function BoardTopBar({
  timeRemaining = "N/A",
  projectId,
  onCreateStory,
  userRole,
  hasActiveSprint,
  isSyncing,
  syncStatus,
}) {
  const navigate = useNavigate();

  return (
    <AppHeader
      projectId={projectId}
      showSync
      isSyncing={isSyncing}
      syncStatus={syncStatus}
      leftContent={
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-['Manrope'] font-bold text-sm md:text-base text-on-surface truncate">
            Board
          </span>
          {hasActiveSprint && (
            <div className="hidden sm:flex items-center gap-1.5 bg-surface-container-low dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] px-2.5 py-1 rounded-md min-w-0">
              <span className="material-symbols-outlined text-on-surface-variant text-[15px] shrink-0">
                timer
              </span>
              <span className="text-xs font-medium text-on-surface-variant truncate tabular-nums">
                {timeRemaining}
              </span>
            </div>
          )}
        </div>
      }
      actions={
        <div className="flex items-center gap-1.5">
          {projectId && (
            <Button
              variant="secondary"
              size="sm"
              icon={<span className="material-symbols-outlined text-[16px] text-primary">group</span>}
              onClick={() => navigate(`/projects/${projectId}/members`)}
              title="Quản lý thành viên"
            >
              <span className="hidden lg:inline whitespace-nowrap">Team</span>
            </Button>
          )}
          {hasActiveSprint && onCreateStory && (userRole === "PO" || userRole === "SM") && (
            <Button
              variant="primary"
              size="sm"
              icon="add"
              onClick={onCreateStory}
              className="whitespace-nowrap"
            >
              <span className="hidden sm:inline">Tạo Story</span>
            </Button>
          )}
        </div>
      }
    />
  );
}
