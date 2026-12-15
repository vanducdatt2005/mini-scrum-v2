import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import MainLayout from "../components/MainLayout";
import SprintProgress from "../components/SprintProgress";
import MyTasks from "../components/MyTasks";
import ActivityFeed from "../components/ActivityFeed";
import DailyStreakCard from "../components/DailyStreakCard";
import JoinProjectModal from "../components/JoinProjectModal";
import { BrandLogo, Button } from "../components/ui";
import api, { getDashboardStats, getSprintsByProject } from "../services/api";
import { getMyDailyStreak } from "../services/standupService";

const getTimeRemaining = (endDate) => {
  if (!endDate) return "N/A";
  const end = new Date(endDate);
  const now = new Date();
  if (end < now) return "Đã kết thúc";
  const diff = end - now;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  if (days === 0) return `${hours} giờ`;
  return `${days} ngày ${hours}h`;
};

export default function Dashboard() {
  const [projects, setProjects] = useState([]);
  const [stats, setStats] = useState(null);
  const [activeSprint, setActiveSprint] = useState(null);
  const [dailyStreak, setDailyStreak] = useState(null);
  const [projectId, setProjectId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const navigate = useNavigate();

  const fetchProjects = (targetProjectId) => {
    setIsLoading(true);
    api
      .get("/project")
      .then((res) => {
        setProjects(res.data);
        if (res.data && res.data.length > 0) {
          if (targetProjectId) {
            setProjectId(targetProjectId);
          } else if (!projectId || !res.data.some((p) => p.id === projectId)) {
            setProjectId(res.data[0].id);
          }
        } else {
          setProjectId(null);
        }
        setIsLoading(false);
      })
      .catch(() => navigate("/login"));
  };

  useEffect(() => {
    fetchProjects();
  }, [navigate]);

  useEffect(() => {
    if (projectId) {
      setStats(null);
      setActiveSprint(null);

      Promise.all([
        getDashboardStats(projectId).catch(() => ({ data: null })),
        getSprintsByProject(projectId).catch(() => ({ data: [] })),
      ]).then(([statsRes, sprintsRes]) => {
        if (statsRes && statsRes.data) {
          setStats(statsRes.data);
        } else {
          setStats({
            progressPercentage: 0,
            completedStories: 0,
            inProgressStories: 0,
            todoStories: 0,
            completedPoints: 0,
            totalPoints: 0,
          });
        }

        if (sprintsRes && sprintsRes.data) {
          const active = sprintsRes.data.find((s) => s.status === "ACTIVE");
          const targetSprint = active || sprintsRes.data[0] || null;
          setActiveSprint(targetSprint);
          if (targetSprint?.id) {
            getMyDailyStreak(targetSprint.id)
              .then((streakData) => setDailyStreak(streakData))
              .catch(() => setDailyStreak(null));
          } else {
            setDailyStreak(null);
          }
        }
      });
    }
  }, [projectId]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface">
        <div className="w-10 h-10 border-3 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const activeProject = projects.find((p) => p.id === projectId);

  // Empty State khi chưa tham gia dự án nào
  if (projects.length === 0) {
    return (
      <MainLayout activePage="Dashboard">
        <div className="max-w-xl mx-auto px-4 py-20 md:py-28 flex flex-col items-center text-center">
          <BrandLogo variant="icon" size="lg" className="mb-5" />
          <h2 className="text-2xl font-bold text-on-surface tracking-tight mb-2">
            Chào mừng đến với Mini Scrum
          </h2>
          <p className="text-on-surface-variant text-sm mb-8 max-w-md leading-relaxed">
            Bạn chưa tham gia dự án nào. Hãy tạo dự án mới hoặc nhập mã mời từ Scrum Master để bắt đầu.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button onClick={() => setShowJoinModal(true)} icon="key">
              Tham gia bằng mã mời
            </Button>
            <Button variant="secondary" onClick={() => navigate("/create-project")} icon="add">
              Tạo dự án mới
            </Button>
            <Button variant="ghost" onClick={() => navigate("/dashboard?showNotifications=true")} icon="notifications">
              Xem lời mời
            </Button>
          </div>
        </div>

        <JoinProjectModal
          isOpen={showJoinModal}
          onClose={() => setShowJoinModal(false)}
          onSuccess={(data) => {
            fetchProjects(data.projectId);
          }}
        />
      </MainLayout>
    );
  }

  const totalStories =
    (stats?.completedStories || 0) +
    (stats?.inProgressStories || 0) +
    (stats?.todoStories || 0);
  const progressPct = stats?.progressPercentage || 0;
  const completedPoints = stats?.completedPoints || 0;
  const totalPoints = stats?.totalPoints || 0;
  const timeRemainingText =
    activeSprint && activeSprint.status === "ACTIVE"
      ? getTimeRemaining(activeSprint.endDate)
      : "Chưa kích hoạt";

  return (
    <MainLayout activePage="Dashboard" projectId={projectId}>
      <div className="max-w-7xl mx-auto space-y-5">
        {/* ── TOP HEADER ── */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-outline-variant/60">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-xs text-on-surface-variant mb-1">
              <span className="font-mono font-semibold px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant/50 text-on-surface">
                {activeProject?.key || "PROJECT"}
              </span>
              {activeSprint && (
                <>
                  <span>/</span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border ${
                      activeSprint.status === "ACTIVE"
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                        : "bg-surface-container-low text-on-surface-variant border-outline-variant/50"
                    }`}
                  >
                    {activeSprint.status === "ACTIVE" && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    )}
                    {activeSprint.name}
                  </span>
                </>
              )}
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-on-surface tracking-tight truncate font-['Manrope']">
              {activeProject?.name || "Dashboard"}
            </h1>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="secondary"
              size="sm"
              icon={<span className="material-symbols-outlined text-[16px] text-amber-500">wb_sunny</span>}
              onClick={() => navigate(`/projects/${projectId}/standup`)}
            >
              Daily Stand-up
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<span className="material-symbols-outlined text-[16px] text-primary">view_kanban</span>}
              onClick={() => navigate(`/projects/${projectId}/board`)}
            >
              Task Board
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<span className="material-symbols-outlined text-[16px] text-outline">key</span>}
              onClick={() => setShowJoinModal(true)}
              title="Nhập mã mời để tham gia dự án khác"
            >
              Nhập mã mời
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon="add"
              onClick={() => navigate("/create-project")}
            >
              Dự án mới
            </Button>
          </div>
        </header>

        {/* ── PROJECT SWITCHER STRIP ── */}
        {projects.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
            <span className="text-xs font-medium text-on-surface-variant mr-1 shrink-0">
              Dự án:
            </span>
            {projects.map((p) => {
              const isSelected = projectId === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setProjectId(p.id)}
                  className={`flex-shrink-0 min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-primary/10 text-primary border-primary/30 font-semibold"
                      : "bg-surface-container-lowest text-on-surface-variant border-outline-variant/60 hover:bg-surface-container-low"
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        )}

        {stats ? (
          <>
            {/* ── KPI SUMMARY BAR (4 CLEAN CARDS LIKE MOCKUP) ── */}
            <section className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
              {/* KPI 1: Progress */}
              <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-on-surface-variant">
                    Tiến độ Sprint
                  </span>
                  <span className="material-symbols-outlined text-[16px] text-primary">donut_large</span>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold text-on-surface tabular-nums tracking-tight">
                      {progressPct}%
                    </span>
                    <span className="text-xs text-on-surface-variant tabular-nums">
                      {stats.completedStories || 0}/{totalStories} stories
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-surface-container-low rounded-full overflow-hidden mt-2.5">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* KPI 2: Points */}
              <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-on-surface-variant">
                    Sprint Points
                  </span>
                  <span className="material-symbols-outlined text-[16px] text-emerald-600">bolt</span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold text-on-surface tabular-nums tracking-tight">
                    {completedPoints} <span className="text-sm font-medium text-on-surface-variant">/ {totalPoints} pts</span>
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant tabular-nums">
                  {totalPoints > 0 ? Math.round((completedPoints / totalPoints) * 100) : 0}% hoàn thành
                </p>
              </div>

              {/* KPI 3: Time Remaining */}
              <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-on-surface-variant">
                    Thời gian còn lại
                  </span>
                  <span className="material-symbols-outlined text-[16px] text-amber-500">schedule</span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xl md:text-2xl font-bold text-on-surface tabular-nums tracking-tight truncate">
                    {timeRemainingText}
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant">
                  {activeSprint?.status === "ACTIVE" ? "Đang diễn ra" : "Chưa kích hoạt Sprint"}
                </p>
              </div>

              {/* KPI 4: Quick Reports Link */}
              <button
                type="button"
                onClick={() => navigate(`/projects/${projectId}/reports`)}
                className="text-left bg-surface-container-lowest hover:bg-surface-container-low/50 rounded-xl p-4 border border-outline-variant/60 dark:border-[#2d3748] hover:border-primary/40 shadow-2xs flex flex-col justify-between gap-2.5 transition-colors group cursor-pointer"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-medium text-on-surface-variant">
                    Báo cáo &amp; Velocity
                  </span>
                  <span className="material-symbols-outlined text-[16px] text-primary group-hover:translate-x-0.5 transition-transform">
                    arrow_forward
                  </span>
                </div>
                <p className="text-lg font-bold text-on-surface tracking-tight">
                  Burndown &amp; Mood
                </p>
                <p className="text-xs text-on-surface-variant">
                  Xem hiệu suất Sprint →
                </p>
              </button>
            </section>

            {/* ── MAIN WORKSPACE GRID (8/4 SPLIT) ── */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left 8 cols: My Tasks & Activity Feed */}
              <div className="lg:col-span-8 flex flex-col gap-5">
                <MyTasks projectId={projectId} />
                <ActivityFeed projectId={projectId} />
              </div>

              {/* Right 4 cols: Daily Streak & Sprint Progress */}
              <div className="lg:col-span-4 flex flex-col gap-5">
                {dailyStreak && <DailyStreakCard streak={dailyStreak} />}
                <SprintProgress
                  sprintName={activeSprint ? activeSprint.name : "Sprint"}
                  completed={progressPct}
                  done={stats.completedStories || 0}
                  left={(stats.todoStories || 0) + (stats.inProgressStories || 0)}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="py-24 flex flex-col items-center gap-3 text-on-surface-variant">
            <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
            <span className="text-xs font-medium">Đang tải thống kê dự án...</span>
          </div>
        )}
      </div>

      {/* Join Project Modal */}
      <JoinProjectModal
        isOpen={showJoinModal}
        onClose={() => setShowJoinModal(false)}
        onSuccess={(data) => {
          fetchProjects(data.projectId);
        }}
      />
    </MainLayout>
  );
}
