import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api, { deleteProject, getProjectInviteCode, regenerateInviteCode } from '../services/api';
import { useDialog } from '../context/DialogContext';
import { toast } from 'react-hot-toast';
import MainLayout from '../components/MainLayout';
import { Badge, Button, Card } from '../components/ui/Primitives';

const ROLES = ['PO', 'SM', 'MEMBER'];
const ROLE_STYLE = {
  PO: "bg-error-container text-on-error-container ring-1 ring-error/20",
  SM: "bg-tertiary-container text-on-tertiary-container ring-1 ring-tertiary/20",
  MEMBER: "bg-secondary-container text-on-secondary-container ring-1 ring-secondary/20",
};

export default function ManageMembers() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { confirm } = useDialog();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  // US-059: Invite Code states (Google Classroom Style)
  const [inviteCode, setInviteCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);

  // Smart Invite states (direct invite by email/name)
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isInviting, setIsInviting] = useState(false);

  const currentUser = JSON.parse(localStorage.getItem('user') || '{}');

  useEffect(() => {
    if (projectId) {
      fetchMembers();
      fetchInviteCode();
    }
  }, [projectId]);

  // Search logic (Autocomplete)
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchQuery.length >= 2) {
        setIsSearching(true);
        api.get(`/users/search?query=${searchQuery}`)
          .then(res => setSuggestions(res.data))
          .catch(() => setSuggestions([]))
          .finally(() => setIsSearching(false));
      } else {
        setSuggestions([]);
      }
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const fetchMembers = async () => {
    try {
      const res = await api.get(`/project/${projectId}/members`);
      setMembers(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Không thể tải danh sách thành viên.');
    } finally {
      setLoading(false);
    }
  };

  const fetchInviteCode = async () => {
    try {
      const res = await getProjectInviteCode(projectId);
      if (res.data?.inviteCode) {
        setInviteCode(res.data.inviteCode);
      }
    } catch (err) {
      console.warn('Lỗi khi lấy mã mời:', err);
    }
  };

  const handleCopyCode = () => {
    if (!inviteCode) return;
    navigator.clipboard.writeText(inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRegenerateCode = async () => {
    if (!(await confirm({ title: 'Tạo lại mã mời', message: 'Bạn có chắc chắn muốn tạo lại mã mời mới? Mã mời cũ sẽ bị vô hiệu hóa ngay lập tức.', confirmText: 'Tạo lại' }))) return;
    setIsRegenerating(true);
    try {
      const res = await regenerateInviteCode(projectId);
      setInviteCode(res.data.inviteCode);
      setSuccess("Đã tạo lại mã mời mới thành công!");
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.response?.data?.error || "Lỗi khi tạo lại mã mời");
      setTimeout(() => setError(null), 3000);
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleInvite = async (user) => {
    setIsInviting(true);
    setSearchQuery("");
    setSuggestions([]);
    try {
      await api.post(`/project/${projectId}/invite`, { userId: user.id });
      setSuccess(`Đã mời ${user.fullName} vào dự án!`);
      await fetchMembers();
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Lỗi khi mời thành viên.');
      setTimeout(() => setError(null), 3000);
    } finally {
      setIsInviting(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    setError(null); setSuccess(null); setUpdatingId(userId);
    try {
      await api.patch(`/project/${projectId}/members/${userId}/role`, { role: newRole });
      setSuccess('Cập nhật quyền hạn thành công!');
      setMembers(prev => prev.map(m => m.userId === userId ? { ...m, role: newRole } : m));
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Lỗi khi cập nhật role.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleKick = async (userId, userName) => {
    if (!(await confirm({ title: 'Xóa thành viên', message: `Bạn có chắc chắn muốn xóa ${userName} khỏi dự án? Mọi task đang gán cho người này sẽ trở về trạng thái 'Chưa gán'.`, confirmText: 'Xóa' }))) return;
    setError(null); setSuccess(null); setUpdatingId(userId);
    try {
      await api.delete(`/project/${projectId}/members/${userId}`);
      setSuccess(`Đã xóa ${userName} khỏi dự án.`);
      setMembers(prev => prev.filter(m => m.userId !== userId));
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Lỗi khi xóa thành viên.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteProject = async () => {
    const confirm1 = await confirm({ title: 'Xóa dự án', message: 'CẢNH BÁO: Hành động này sẽ xóa vĩnh viễn dự án và toàn bộ dữ liệu liên quan. Bạn có chắc chắn muốn tiếp tục?', confirmText: 'Tiếp tục' });
    if (!confirm1) return;

    const confirm2 = await confirm({ title: 'Xác nhận lần cuối', message: 'Bạn thực sự muốn XÓA VĨNH VIỄN dự án này?', confirmText: 'Xóa vĩnh viễn' });
    if (!confirm2) return;

    try {
      await deleteProject(projectId);
      toast.success("Dự án đã được xóa thành công.");
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || 'Lỗi khi xóa dự án.');
    }
  };

  const currentMember = members.find(m => m.userId === currentUser.id);
  const isPO = currentMember?.role === 'PO';
  const isManagement = currentMember?.role === 'PO' || currentMember?.role === 'SM';

  const avatarColor = (name = "U") => {
    const colors = ['bg-primary', 'bg-tertiary', 'bg-error', 'bg-secondary'];
    return colors[name.charCodeAt(0) % colors.length];
  };

  return (
    <MainLayout activePage="Team" projectId={projectId}>
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/60 dark:border-[#2d3748]">
          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              icon="arrow_back"
              onClick={() => navigate(`/projects/${projectId}/backlog`)}
            >
              Quay lại dự án
            </Button>
            <span className="text-xs text-on-surface-variant">/</span>
            <span className="text-xs font-medium text-on-surface-variant">Quản lý Team</span>
          </div>
          {isManagement && (
            <Button
              variant="secondary"
              size="sm"
              icon={<span className="material-symbols-outlined text-[16px] text-primary">explore</span>}
              onClick={() => navigate(`/projects/${projectId}/onboarding`)}
            >
              Tiến độ Onboarding
            </Button>
          )}
        </div>

        <Card padding="p-0 overflow-hidden">
          {/* Header section */}
          <div className="p-5 md:p-6 border-b border-outline-variant/60 dark:border-[#2d3748] bg-surface-container-low/50 dark:bg-[#1e2532]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2.5 mb-1">
                <h1 className="text-xl md:text-2xl font-bold text-on-surface tracking-tight font-['Manrope']">
                  Thành viên Dự án
                </h1>
                {isPO && (
                  <Button
                    variant="secondary"
                    size="xs"
                    icon="edit"
                    onClick={() => navigate(`/projects/${projectId}/edit`)}
                    title="Chỉnh sửa thông tin dự án"
                  />
                )}
              </div>
              <p className="text-xs md:text-sm text-on-surface-variant max-w-lg">
                {isPO
                  ? 'Bạn là Product Owner (PO) — có quyền thay đổi vai trò, tạo lại mã mời và xóa thành viên.'
                  : isManagement
                  ? 'Bạn là Scrum Master (SM) — có quyền thay đổi vai trò và mời thành viên.'
                  : 'Bạn đang xem danh sách thành viên dự án.'}
              </p>
            </div>
            <div className="bg-surface-container-lowest dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] px-4 py-2.5 rounded-xl flex sm:flex-col items-center justify-between sm:justify-center min-w-[96px] gap-1 shrink-0">
              <span className="text-2xl font-bold text-primary tabular-nums leading-none">{members.length}</span>
              <span className="text-[11px] font-medium text-on-surface-variant">Members</span>
            </div>
          </div>

          <div className="p-5 md:p-6 space-y-6">
            {/* US-059: GOOGLE CLASSROOM STYLE INVITE CODE SECTION */}
            <div className="p-4 md:p-5 bg-surface-container-low/60 dark:bg-[#1e2532] rounded-xl border border-primary/25 dark:border-[#2d3748]">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="material-symbols-outlined text-primary text-[18px]">vpn_key</span>
                    <h3 className="text-xs font-bold text-primary uppercase tracking-wider">
                      Mã mời tham gia dự án (Invite Code)
                    </h3>
                  </div>
                  <p className="text-xs text-on-surface-variant max-w-md leading-relaxed">
                    Chia sẻ mã mời này để bất kỳ ai cũng có thể tự nhập và tham gia dự án ngay lập tức, không cần gửi lời mời từng người.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 bg-surface-container-lowest dark:bg-[#161b24] px-4 py-3 rounded-xl border border-outline-variant/60 dark:border-[#2d3748] shrink-0">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-semibold text-on-surface-variant uppercase tracking-wider">Mã mời</span>
                    <span className="text-xl font-mono font-bold text-primary tracking-widest select-all">
                      {inviteCode || "------"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pl-3 border-l border-outline-variant/50 dark:border-[#2d3748]">
                    <Button
                      size="sm"
                      icon={copied ? 'check' : 'content_copy'}
                      onClick={handleCopyCode}
                      disabled={!inviteCode}
                      className="whitespace-nowrap shrink-0"
                      title="Sao chép mã mời"
                    >
                      {copied ? 'Đã sao chép' : 'Sao chép'}
                    </Button>

                    {isManagement && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={
                          <span className={`material-symbols-outlined text-[18px] ${isRegenerating ? 'animate-spin' : ''}`}>
                            autorenew
                          </span>
                        }
                        onClick={handleRegenerateCode}
                        disabled={isRegenerating}
                        title="Tạo lại mã mời mới (mã cũ sẽ bị vô hiệu)"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* DIRECT SMART INVITE SECTION */}
            {isManagement && (
              <div className="relative">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-2">
                  Hoặc mời trực tiếp qua Email / Tên
                </label>
                <div className="relative">
                  <div
                    className={`flex items-center gap-3 bg-surface-container-low/70 dark:bg-[#1e2532] border ${
                      searchQuery ? 'border-primary ring-2 ring-primary/15' : 'border-outline-variant/60 dark:border-[#2d3748]'
                    } rounded-lg px-3.5 min-h-[44px] transition-colors`}
                  >
                    <span className="material-symbols-outlined text-on-surface-variant text-[18px]">person_add</span>
                    <input
                      type="text"
                      placeholder="Tìm theo Tên hoặc Email..."
                      className="bg-transparent border-none outline-none flex-1 text-sm font-medium text-on-surface placeholder:text-on-surface-variant/60"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {isSearching && <div className="w-4 h-4 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />}
                  </div>

                  {/* Suggestions Dropdown */}
                  {suggestions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-2 bg-surface-container-lowest dark:bg-[#161b24] rounded-xl shadow-lg border border-outline-variant/60 dark:border-[#2d3748] overflow-hidden z-50">
                      {suggestions.map(user => (
                        <button
                          key={user.id}
                          onClick={() => handleInvite(user)}
                          disabled={isInviting || members.some(m => m.userId === user.id)}
                          className="w-full flex items-center justify-between px-4 py-3 hover:bg-surface-container-low dark:hover:bg-[#1e2532] transition-colors text-left border-b border-outline-variant/40 dark:border-[#2d3748] last:border-0 group/item cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold text-sm">
                              {user.fullName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-semibold text-on-surface text-sm">{user.fullName}</div>
                              <div className="text-xs text-on-surface-variant">{user.email}</div>
                            </div>
                          </div>
                          {members.some(m => m.userId === user.id) ? (
                            <Badge variant="neutral">Đã tham gia</Badge>
                          ) : (
                            <span className="material-symbols-outlined text-primary opacity-0 group-hover/item:opacity-100 transition-opacity">send</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="p-3.5 bg-error/10 border border-error/25 text-error rounded-lg flex items-center gap-2.5 text-sm font-medium">
                <span className="material-symbols-outlined text-[18px]">warning</span>
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 rounded-lg flex items-center gap-2.5 text-sm font-medium">
                <span className="material-symbols-outlined text-[18px]">check_circle</span>
                <span>{success}</span>
              </div>
            )}

            {loading ? (
              <div className="py-16 flex flex-col items-center gap-3 text-on-surface-variant">
                <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                <span className="text-xs font-medium">Đang tải danh sách...</span>
              </div>
            ) : members.length === 0 ? (
              <div className="py-16 text-center text-on-surface-variant">
                <span className="material-symbols-outlined text-4xl mb-2 opacity-50">person_search</span>
                <p className="text-sm font-medium">Chưa có thành viên nào.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {members.map((member) => (
                  <div
                    key={member.userId}
                    className="group flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-xl bg-surface-container-low/50 dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] hover:border-primary/40 transition-colors gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={`w-10 h-10 rounded-full ${avatarColor(member.user.fullName)} flex items-center justify-center text-on-primary font-bold text-sm shrink-0`}>
                        {member.user.fullName?.charAt(0).toUpperCase() || '?'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-on-surface truncate">{member.user.fullName}</span>
                          {member.userId === currentUser.id && (
                            <Badge variant="primary">Bạn</Badge>
                          )}
                        </div>
                        <p className="text-xs text-on-surface-variant truncate">{member.user.email}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 border-t border-outline-variant/40 dark:border-[#2d3748] sm:border-none pt-3 sm:pt-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isManagement && (() => {
                          const completedCount = Array.isArray(member.onboardingChecklist)
                            ? member.onboardingChecklist.length
                            : 0;
                          const status = member.onboardingStatus || "NOT_STARTED";
                          const badgeMap = {
                            COMPLETED: {
                              text: "Hoàn tất Onboarding",
                              cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
                              icon: "verified",
                            },
                            IN_PROGRESS: {
                              text: `Onboarding ${completedCount}/5`,
                              cls: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
                              icon: "checklist",
                            },
                            SKIPPED: {
                              text: `Để sau (${completedCount}/5)`,
                              cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
                              icon: "pause_circle",
                            },
                            NOT_STARTED: {
                              text: "Chưa Onboarding",
                              cls: "bg-surface-container-low dark:bg-[#161b24] text-on-surface-variant border-outline-variant/50 dark:border-[#2d3748]",
                              icon: "hourglass_empty",
                            },
                          };
                          const badge = badgeMap[status] || badgeMap.NOT_STARTED;
                          return (
                            <div className={`flex items-center gap-1.5 px-2.5 py-1 border rounded-md ${badge.cls}`}>
                              <span className="material-symbols-outlined text-[14px]">{badge.icon}</span>
                              <span className="text-[11px] font-semibold">{badge.text}</span>
                            </div>
                          );
                        })()}

                        {member.status === 'PENDING' && (
                          <Badge variant="warning">
                            <span className="material-symbols-outlined text-[14px]">schedule</span>
                            Đang chờ
                          </Badge>
                        )}

                        {isPO && member.userId !== currentUser.id && (
                          <Button
                            variant="danger"
                            size="xs"
                            icon="person_remove"
                            onClick={() => handleKick(member.userId, member.user.fullName)}
                            title="Xóa thành viên"
                          />
                        )}
                      </div>

                      {isManagement && member.userId !== currentUser.id ? (
                        <div className="relative">
                          <select
                            value={member.role}
                            disabled={updatingId === member.userId}
                            onChange={(e) => handleRoleChange(member.userId, e.target.value)}
                            className="appearance-none bg-surface-container-lowest dark:bg-[#161b24] border border-outline-variant/60 dark:border-[#2d3748] px-3 py-1.5 pr-8 rounded-lg text-xs font-semibold text-on-surface focus:ring-2 focus:ring-primary/20 outline-none cursor-pointer"
                          >
                            {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                          </select>
                          <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-sm pointer-events-none text-on-surface-variant">expand_more</span>
                        </div>
                      ) : (
                        <span className={`px-2.5 py-1 rounded-md text-xs font-semibold ${ROLE_STYLE[member.role]}`}>
                          {member.role}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Danger Zone - Only for PO */}
        {isPO && (
          <Card className="border-error/30 dark:border-error/35">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-error mb-1 flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">warning</span>
                  Danger Zone
                </h3>
                <p className="text-xs md:text-sm text-on-surface-variant">
                  Xóa vĩnh viễn dự án này và toàn bộ dữ liệu liên quan. Hành động này không thể hoàn tác.
                </p>
              </div>
              <Button
                variant="danger"
                size="md"
                icon="delete_forever"
                onClick={handleDeleteProject}
                className="whitespace-nowrap shrink-0"
              >
                Xóa dự án
              </Button>
            </div>
          </Card>
        )}
      </div>
    </MainLayout>
  );
}
