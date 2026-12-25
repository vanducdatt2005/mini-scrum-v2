import React, { useState, useEffect } from "react";
import { useSidebar } from "../context/SidebarContext";
import { useNavigate, useParams } from "react-router-dom";
import api, { getInvitations, respondToInvitation, getAvatarUrl } from "../services/api";
import NotificationBell from "./NotificationBell";
import ThemeToggle from "./ThemeToggle";
import ConnectionStatusBadge from "./ConnectionStatusBadge";
import SyncIndicator from "./SyncIndicator";
import { useAuth } from "../context/AuthContext";
import { toast } from "react-hot-toast";

/**
 * AppHeader - Thanh Header thống nhất cho mọi trang (Dashboard, Backlog, Board, Standup, Reports...)
 * - Nút Hamburger mở Slide-over Drawer trên Mobile (vùng chạm >= 40x40px)
 * - Hỗ trợ ô tìm kiếm toàn cục (showSearch) hoặc tiêu đề/slot riêng (title, leftContent, actions)
 * - Thiết kế phẳng chuẩn Design System (viền mảnh 1px, bo góc 8px-12px, hỗ trợ Dark Mode)
 */
export default function AppHeader({
  projectId: propProjectId,
  title = "",
  leftContent = null,
  actions = null,
  showSearch = false,
  isSyncing = false,
  syncStatus = null,
  showSync = false,
}) {
  const { toggle } = useSidebar();
  const navigate = useNavigate();
  const { projectId: routeProjectId } = useParams();
  const projectId = propProjectId || routeProjectId;

  const { user } = useAuth() || {};
  const currentUser = user || {};

  const [showMenu, setShowMenu] = useState(false);
  const [invitations, setInvitations] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState({ stories: [], tasks: [] });
  const [showResults, setShowResults] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  const performSearch = async (query) => {
    if (!projectId) return;
    try {
      setIsSearching(true);
      const res = await api.get(`/project/${projectId}/search-tasks`, {
        params: { q: query || undefined },
      });
      setResults(res.data || { stories: [], tasks: [] });
    } catch (err) {
      console.error("Lỗi khi tìm kiếm:", err);
    } finally {
      setIsSearching(false);
    }
  };

  const fetchData = async () => {
    try {
      const invRes = await getInvitations();
      setInvitations(invRes.data || []);
    } catch (err) {
      console.error("Lỗi lấy lời mời:", err);
    }
  };

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 60000);
    return () => clearInterval(timer);
  }, []);

  const handleRespond = async (id, action) => {
    try {
      await respondToInvitation(id, action);
      await fetchData();
      if (action === "ACCEPT") {
        toast.success("Đã tham gia dự án!");
        navigate("/dashboard");
      } else {
        toast.success("Đã từ chối lời mời.");
      }
    } catch (err) {
      toast.error(err.response?.data?.error || "Lỗi khi xử lý lời mời");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  };

  return (
    <header className="flex justify-between items-center gap-2 md:gap-4 w-full px-3 md:px-6 h-14 sticky top-0 bg-surface-container-lowest/95 backdrop-blur-md z-30 border-b border-outline-variant/60 dark:border-[#2d3748]">
      {/* Left: Mobile Drawer Button + Search or Custom Title */}
      <div className="flex items-center gap-2 md:gap-4 flex-1 min-w-0">
        <button
          type="button"
          onClick={toggle}
          aria-label="Mở menu điều hướng"
          className="w-10 h-10 -ml-1 text-on-surface-variant hover:bg-surface-container-high rounded-lg transition-colors md:hidden flex items-center justify-center shrink-0 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px]">menu</span>
        </button>

        {leftContent ? (
          <div className="min-w-0 flex-1 flex items-center">{leftContent}</div>
        ) : title ? (
          <h2 className="font-['Manrope'] font-bold text-lg md:text-xl text-on-surface tracking-tight truncate">
            {title}
          </h2>
        ) : showSearch ? (
          <div className="relative flex-1 max-w-sm min-w-0">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-base pointer-events-none">
              search
            </span>
            <input
              type="text"
              placeholder={projectId ? "Tìm task / story..." : "Chọn dự án để tìm..."}
              disabled={!projectId}
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                performSearch(val);
              }}
              onFocus={() => {
                setShowResults(true);
                performSearch(searchQuery);
              }}
              className="w-full h-9 md:h-10 pl-9 pr-3 bg-surface-container-low border border-outline-variant/20 rounded-lg text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 text-on-surface transition-all disabled:opacity-50"
            />

            {showResults && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowResults(false)} />
                <div className="absolute left-0 mt-2 w-[calc(100vw-24px)] max-w-sm bg-surface-container-lowest rounded-xl shadow-lg border border-outline-variant/25 py-2 z-50 max-h-96 overflow-y-auto custom-scrollbar">
                  {isSearching && (
                    <div className="px-4 py-2 text-xs font-medium text-on-surface-variant flex items-center gap-2">
                      <div className="w-3.5 h-3.5 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                      Đang tìm kiếm...
                    </div>
                  )}

                  {!searchQuery && !isSearching && (
                    <div className="px-4 py-1.5 text-[11px] font-semibold text-on-surface-variant/70 flex items-center gap-1.5 border-b border-outline-variant/15 mb-1">
                      <span className="material-symbols-outlined text-sm">history</span>
                      Gợi ý gần đây
                    </div>
                  )}

                  {results.stories?.length > 0 && (
                    <div className="mb-1">
                      <div className="px-4 py-1 text-[11px] font-semibold text-primary">
                        User Stories
                      </div>
                      {results.stories.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => {
                            setShowResults(false);
                            setSearchQuery("");
                            navigate(`/userstory/${s.id}`);
                          }}
                          className="w-full text-left px-4 py-2 hover:bg-surface-container text-xs font-medium text-on-surface flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate">{s.title}</span>
                          <span className="text-[11px] text-outline font-mono shrink-0">
                            #{s.id.slice(-5)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.tasks?.length > 0 && (
                    <div>
                      <div className="px-4 py-1 text-[11px] font-semibold text-emerald-600">
                        Tasks
                      </div>
                      {results.tasks.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => {
                            setShowResults(false);
                            setSearchQuery("");
                            navigate(`/userstory/${t.storyId}`);
                          }}
                          className="w-full text-left px-4 py-2 hover:bg-surface-container text-xs font-medium text-on-surface flex flex-col cursor-pointer"
                        >
                          <div className="flex items-center justify-between w-full gap-2">
                            <span className="truncate">{t.title}</span>
                            <span className="text-[11px] text-outline font-mono shrink-0">
                              #{t.id.slice(-5)}
                            </span>
                          </div>
                          {t.userStory && (
                            <span className="text-[11px] text-on-surface-variant/70 truncate mt-0.5">
                              Story: {t.userStory.title}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {!isSearching &&
                    (!results.stories || results.stories.length === 0) &&
                    (!results.tasks || results.tasks.length === 0) && (
                      <div className="px-4 py-4 text-center text-xs text-on-surface-variant/70">
                        {searchQuery ? "Không tìm thấy kết quả phù hợp" : "Chưa có task/story nào gần đây"}
                      </div>
                    )}
                </div>
              </>
            )}
          </div>
        ) : null}
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-1.5 md:gap-3 shrink-0">
        {actions}

        {showSync && (
          <div className="hidden sm:block shrink-0">
            <SyncIndicator isSyncing={isSyncing} syncStatus={syncStatus} />
          </div>
        )}

        <div className="hidden sm:block shrink-0">
          <ConnectionStatusBadge />
        </div>

        <div className="shrink-0">
          <ThemeToggle />
        </div>

        <div className="shrink-0">
          <NotificationBell invitations={invitations} onRespondInvite={handleRespond} />
        </div>

        <div className="h-6 w-px bg-outline-variant/30 mx-0.5 shrink-0 hidden sm:block" />

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setShowMenu(!showMenu)}
            className="flex items-center gap-1.5 p-1 pr-2 rounded-lg border border-outline-variant/20 hover:bg-surface-container transition-colors cursor-pointer min-h-[38px]"
          >
            <div className="w-7 h-7 rounded-md overflow-hidden bg-primary flex items-center justify-center text-on-primary font-bold text-xs shrink-0">
              {getAvatarUrl(currentUser.avatar) ? (
                <img
                  src={getAvatarUrl(currentUser.avatar)}
                  alt="Avatar"
                  className="w-full h-full object-cover"
                />
              ) : (
                currentUser.fullName?.charAt(0).toUpperCase() || "U"
              )}
            </div>
            <span className="hidden md:block text-xs font-semibold text-on-surface max-w-[110px] truncate">
              {currentUser.fullName}
            </span>
            <span className="material-symbols-outlined text-sm text-on-surface-variant shrink-0">
              expand_more
            </span>
          </button>

          {showMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
              <div className="absolute right-0 mt-2 w-56 bg-surface-container-lowest rounded-xl shadow-lg border border-outline-variant/25 py-1.5 z-50">
                <div className="px-4 py-2.5 border-b border-outline-variant/15 mb-1">
                  <div className="text-sm font-semibold text-on-surface truncate">
                    {currentUser.fullName}
                  </div>
                  <div className="text-[11px] text-on-surface-variant/70 font-mono">
                    ID: {currentUser.id?.slice(-8)}
                  </div>
                </div>

                <button
                  onClick={() => {
                    setShowMenu(false);
                    navigate("/settings");
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-on-surface hover:bg-surface-container transition-colors text-left cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">settings</span>
                  <span>Cài đặt cá nhân</span>
                </button>

                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-error hover:bg-error/5 transition-colors text-left cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">logout</span>
                  <span>Đăng xuất</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
