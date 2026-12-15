import { useState } from "react";
import { useNavigate } from "react-router-dom";
import JoinProjectModal from "./JoinProjectModal";
import JoinPokerModal from "./JoinPokerModal";
import { BrandLogo, Button } from "./ui";

export default function Sidebar({ activePage = "Dashboard", isOpen, onClose, projectId, onboardingStatus }) {
  const navigate = useNavigate();
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showPokerModal, setShowPokerModal] = useState(false);

  const navItems = [
    { icon: "dashboard", label: "Dashboard", href: "/dashboard" },
    { icon: "list_alt", label: "Backlog", href: projectId ? `/projects/${projectId}/backlog` : "/backlog" },
    { icon: "view_kanban", label: "Board", href: projectId ? `/projects/${projectId}/board` : "/board" },
    { icon: "edit_calendar", label: "Standup", href: projectId ? `/projects/${projectId}/standup` : "#" },
    { icon: "rate_review", label: "Retrospective", href: projectId ? `/projects/${projectId}/retro` : "#" },
    { icon: "emoji_events", label: "Hall of Estimate", href: projectId ? `/projects/${projectId}/hall-of-estimate` : "/hall-of-estimate" },
    { icon: "assessment", label: "Reports", href: projectId ? `/projects/${projectId}/reports` : "#" },
    {
      icon: "explore",
      label: "Onboarding",
      href: projectId ? `/projects/${projectId}/onboarding` : "/onboarding",
      showPendingDot: Boolean(projectId && onboardingStatus && onboardingStatus !== "COMPLETED"),
    },
  ];

  const bottomItems = [
    { icon: "group", label: "Team", href: projectId ? `/projects/${projectId}/members` : "#" },
    { icon: "settings", label: "Settings", href: projectId ? `/projects/${projectId}/edit` : "#" },
  ];

  return (
    <>
      {/* Backdrop for mobile */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 md:hidden transition-opacity"
          onClick={onClose}
        />
      )}

      <aside className={`flex flex-col fixed h-full py-4 bg-surface-container-lowest w-[240px] md:w-60 left-0 top-0 z-50 transition-transform duration-200 ease-out border-r border-outline-variant/60 dark:border-[#2d3748] ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        {/* Logo & Close */}
        <div className="px-4 mb-5 flex items-center justify-between">
          <BrandLogo variant="full" size="sm" subtitle="Workspace" />
          <button 
            onClick={onClose}
            aria-label="Đóng menu"
            className="w-9 h-9 flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low rounded-lg md:hidden cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 space-y-0.5 px-2.5 overflow-y-auto custom-scrollbar">
        {navItems.map(({ icon, label, href, showPendingDot }) =>
            label === activePage ? (
              <button
                key={label}
                onClick={() => {
                  if (href !== "#") navigate(href);
                  if (window.innerWidth < 768) onClose();
                }}
                className="w-full min-h-[38px] flex items-center gap-2.5 px-3 py-2 bg-primary/10 text-primary rounded-lg font-['Inter'] text-[13px] font-semibold transition-colors text-left cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">{icon}</span>
                <span className="flex-1 truncate">{label}</span>
              </button>
            ) : (
              <button
                key={label}
                onClick={() => {
                  if (href !== "#") navigate(href);
                  if (window.innerWidth < 768) onClose();
                }}
                className="w-full min-h-[38px] flex items-center gap-2.5 px-3 py-2 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface rounded-lg font-['Inter'] text-[13px] font-medium transition-colors text-left cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px] text-outline">{icon}</span>
                <span className="flex-1 truncate">{label}</span>
                {showPendingDot && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                    title="Chưa hoàn tất Onboarding"
                  />
                )}
              </button>
            )
          )}
        </nav>

        {/* Bottom section */}
        <div className="mt-auto pt-3 px-2.5 border-t border-outline-variant/50 dark:border-[#2d3748]">
          <div className="space-y-0.5">
            {bottomItems.map(({ icon, label, href }) => (
              <button
                key={label}
                onClick={() => {
                  if (href !== "#") navigate(href);
                  if (window.innerWidth < 768) onClose();
                }}
                className="w-full min-h-[38px] flex items-center gap-2.5 px-3 py-2 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface rounded-lg font-['Inter'] text-[13px] font-medium transition-colors text-left cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px] text-outline">{icon}</span>
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Quick Actions: Join Project & Join Poker */}
          <div className="mt-3 flex flex-col gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              icon={<span className="material-symbols-outlined text-[16px] text-primary">key</span>}
              onClick={() => setShowJoinModal(true)}
              className="w-full"
            >
              Nhập mã mời
            </Button>

            <Button
              variant="secondary"
              size="sm"
              icon={<span className="material-symbols-outlined text-[16px] text-primary">style</span>}
              onClick={() => setShowPokerModal(true)}
              className="w-full"
            >
              Vào phòng Poker
            </Button>
          </div>
        </div>
      </aside>

      <JoinProjectModal
        isOpen={showJoinModal}
        onClose={() => setShowJoinModal(false)}
      />

      <JoinPokerModal
        isOpen={showPokerModal}
        onClose={() => setShowPokerModal(false)}
      />
    </>
  );
}
