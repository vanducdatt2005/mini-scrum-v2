import { useNavigate } from "react-router-dom";
import AppHeader from "./AppHeader";

export default function BacklogHeader({ projectId, projectName, isSyncing, syncStatus }) {
  const navigate = useNavigate();

  return (
    <AppHeader
      projectId={projectId}
      title={projectName || "Project Backlog"}
      showSync
      isSyncing={isSyncing}
      syncStatus={syncStatus}
      actions={
        projectId && (
          <button
            type="button"
            onClick={() => navigate(`/projects/${projectId}/members`)}
            className="h-9 px-3 rounded-lg bg-primary text-on-primary hover:opacity-90 transition-opacity flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
            title="Quản lý thành viên"
          >
            <span className="material-symbols-outlined text-[18px]">group_add</span>
            <span className="hidden lg:inline whitespace-nowrap">Team</span>
          </button>
        )
      }
    />
  );
}
