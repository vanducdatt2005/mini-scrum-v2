import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import MainLayout from '../components/MainLayout';
import OnboardingGuideContent from '../components/OnboardingGuideContent';
import api, {
  getProjectOnboarding,
  updateOnboardingChecklist,
  updateOnboardingConventions,
  getAvatarUrl
} from '../services/api';
import { toast } from 'react-hot-toast';

const STATUS_META = {
  COMPLETED: {
    label: 'Hoàn tất',
    cls: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30'
  },
  IN_PROGRESS: {
    label: 'Đang thực hiện',
    cls: 'bg-sky-500/15 text-sky-700 border-sky-500/30'
  },
  SKIPPED: {
    label: 'Để sau',
    cls: 'bg-amber-500/15 text-amber-800 border-amber-500/30'
  },
  NOT_STARTED: {
    label: 'Chưa bắt đầu',
    cls: 'bg-surface-container-high text-on-surface-variant border-outline-variant/30'
  }
};

export default function OnboardingPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);
  const [updatingItemId, setUpdatingItemId] = useState(null);

  // Chỉnh sửa quy ước nhóm (PO / SM)
  const [editingConventions, setEditingConventions] = useState(false);
  const [conventionsDraft, setConventionsDraft] = useState('');
  const [savingConventions, setSavingConventions] = useState(false);

  useEffect(() => {
    if (!projectId) {
      api.get('/project')
        .then((res) => {
          if (res.data && Array.isArray(res.data) && res.data.length > 0) {
            navigate(`/projects/${res.data[0].id}/onboarding`, { replace: true });
          } else {
            navigate('/dashboard', { replace: true });
          }
        })
        .catch(() => navigate('/dashboard', { replace: true }));
    }
  }, [projectId, navigate]);

  const fetchOnboarding = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getProjectOnboarding(projectId);
      setData(res.data);
      setConventionsDraft(res.data?.customConventionsText || '');
    } catch (err) {
      setError(err.response?.data?.error || 'Không thể tải thông tin Onboarding dự án');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchOnboarding();
  }, [fetchOnboarding]);

  const handleToggleChecklist = async (itemId, completed) => {
    setUpdatingItemId(itemId);
    try {
      const res = await updateOnboardingChecklist(projectId, { itemId, completed });
      setData(res.data);
      if (res.data?.progress?.status === 'COMPLETED') {
        toast.success('🎉 Tuyệt vời! Bạn đã hoàn tất 100% Onboarding.');
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Lỗi khi lưu tiến độ checklist');
    } finally {
      setUpdatingItemId(null);
    }
  };

  const handleSaveConventions = async (e) => {
    e.preventDefault();
    setSavingConventions(true);
    try {
      const res = await updateOnboardingConventions(projectId, {
        customConventionsText: conventionsDraft
      });
      setData((prev) => ({
        ...prev,
        customConventionsText: res.data?.customConventionsText || ''
      }));
      setEditingConventions(false);
      toast.success('Đã lưu quy ước riêng cho thành viên mới!');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể cập nhật quy ước');
    } finally {
      setSavingConventions(false);
    }
  };

  const teamProgress = data?.teamProgress;

  return (
    <MainLayout activePage="Onboarding" projectId={projectId}>
      <div className="max-w-6xl mx-auto py-4 md:py-8 px-4 md:px-6 font-['Inter'] space-y-6">
        {/* Header */}
        <div className="bg-surface-container-lowest rounded-3xl p-6 md:p-8 border border-outline-variant/20 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-primary-container text-white flex items-center justify-center shadow-md shrink-0">
              <span className="material-symbols-outlined text-2xl">explore</span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl md:text-3xl font-black text-on-surface font-['Manrope'] tracking-tight">
                  Onboarding Thành Viên Mới
                </h1>
                {data?.project?.name && (
                  <span className="px-3 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-black uppercase tracking-wider">
                    {data.project.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-on-surface-variant font-medium mt-0.5">
                Tổng quan dự án, vai trò, quy ước làm việc và checklist khởi đầu giúp bạn nhanh chóng hòa nhập
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/projects/${projectId}/backlog`)}
            className="px-4 py-2.5 rounded-2xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold flex items-center gap-1.5 self-start md:self-center shrink-0"
          >
            <span className="material-symbols-outlined text-sm">list_alt</span>
            <span>Đi tới Backlog</span>
          </button>
        </div>

        {loading ? (
          <div className="bg-surface-container-lowest rounded-3xl p-16 border border-outline-variant/20 flex flex-col items-center justify-center">
            <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin mb-3" />
            <span className="text-xs font-bold text-on-surface-variant">Đang tải hướng dẫn Onboarding...</span>
          </div>
        ) : error ? (
          <div className="bg-surface-container-lowest rounded-3xl p-10 border border-error/20 text-center">
            <span className="material-symbols-outlined text-4xl text-error mb-2">error_outline</span>
            <p className="text-sm font-bold text-error">{error}</p>
          </div>
        ) : (
          <>
            {/* Nội dung Onboarding cá nhân (AC1, AC2, AC3) */}
            <OnboardingGuideContent
              data={data}
              onToggleChecklist={handleToggleChecklist}
              updatingItemId={updatingItemId}
            />

            {/* Khu vực dành cho Trưởng nhóm (PO / SM): Theo dõi tiến độ & Quy ước riêng (AC2) */}
            {data?.canManageOnboarding && (
              <div className="space-y-6">
                {/* Tùy chỉnh quy ước riêng */}
                <div className="bg-surface-container-lowest rounded-3xl p-6 border border-outline-variant/20 shadow-sm">
                  <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
                    <div>
                      <h2 className="text-sm font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base">edit_note</span>
                        <span>Quy ước riêng cho thành viên mới (PO / SM)</span>
                      </h2>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        Thêm quy tắc git branch, link tài liệu hoặc lưu ý đặc thù của dự án vào mục Quy ước nhóm.
                      </p>
                    </div>
                    {!editingConventions && (
                      <button
                        type="button"
                        onClick={() => setEditingConventions(true)}
                        className="px-3.5 py-2 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-white text-xs font-bold transition-all"
                      >
                        Chỉnh sửa quy ước
                      </button>
                    )}
                  </div>

                  {editingConventions ? (
                    <form onSubmit={handleSaveConventions} className="space-y-3">
                      <textarea
                        rows={4}
                        value={conventionsDraft}
                        onChange={(e) => setConventionsDraft(e.target.value)}
                        placeholder="Ví dụ: Branch đặt tên theo mã US (vd: US109), báo cáo Daily trước 9h15, không tự ý đổi Story Points sau khi PO chốt..."
                        className="w-full p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setConventionsDraft(data?.customConventionsText || '');
                            setEditingConventions(false);
                          }}
                          className="px-4 py-2 rounded-xl bg-surface-container text-on-surface-variant text-xs font-bold"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={savingConventions}
                          className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 disabled:opacity-50"
                        >
                          {savingConventions ? 'Đang lưu...' : 'Lưu quy ước'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-surface-container/50 border border-outline-variant/15 text-xs text-on-surface-variant whitespace-pre-wrap">
                      {data?.customConventionsText || 'Chưa có lưu ý riêng. Hệ thống đang hiển thị bộ quy ước Scrum mặc định.'}
                    </div>
                  )}
                </div>

                {/* Bảng theo dõi tiến độ Onboarding của toàn nhóm (AC2) */}
                {teamProgress && (
                  <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant/20 shadow-sm overflow-hidden">
                    <div className="p-6 border-b border-outline-variant/15 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-sm font-black uppercase tracking-wider text-on-surface flex items-center gap-2">
                          <span className="material-symbols-outlined text-primary text-lg">monitoring</span>
                          <span>Theo dõi tiến độ Onboarding thành viên (Dành cho PO / SM)</span>
                        </h2>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          Cập nhật tự động khi thành viên đánh dấu hoàn thành các mục checklist Onboarding.
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                          Hoàn tất: {teamProgress.summary.completedMembers}/{teamProgress.summary.totalMembers}
                        </span>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-500/15 text-sky-700 border border-sky-500/30">
                          Đang làm: {teamProgress.summary.inProgressMembers}
                        </span>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 border border-amber-500/30">
                          Để sau: {teamProgress.summary.skippedMembers}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-surface-container/50 text-[10px] font-black uppercase tracking-wider text-outline border-b border-outline-variant/15">
                            <th className="py-3.5 px-5">Thành viên</th>
                            <th className="py-3.5 px-5">Vai trò</th>
                            <th className="py-3.5 px-5">Trạng thái</th>
                            <th className="py-3.5 px-5">Tiến độ Checklist</th>
                            <th className="py-3.5 px-5 text-right">Hoàn tất lúc</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/10 text-xs">
                          {teamProgress.members.map((m) => {
                            const meta = STATUS_META[m.status] || STATUS_META.NOT_STARTED;
                            return (
                              <tr key={m.memberId} className="hover:bg-surface-container/30 transition-colors">
                                <td className="py-3.5 px-5">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-full overflow-hidden bg-primary/15 text-primary font-bold flex items-center justify-center text-xs shrink-0">
                                      {getAvatarUrl(m.avatar) ? (
                                        <img src={getAvatarUrl(m.avatar)} alt={m.fullName} className="w-full h-full object-cover" />
                                      ) : (
                                        m.fullName.charAt(0).toUpperCase()
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-bold text-on-surface truncate">{m.fullName}</div>
                                      <div className="text-[11px] text-on-surface-variant truncate">{m.email}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-5">
                                  <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-[10px] font-black uppercase">
                                    {m.role}
                                  </span>
                                </td>
                                <td className="py-3.5 px-5">
                                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${meta.cls}`}>
                                    {meta.label}
                                  </span>
                                </td>
                                <td className="py-3.5 px-5 min-w-[160px]">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-2 bg-surface-container-highest rounded-full overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${m.percentage === 100 ? 'bg-emerald-500' : 'bg-primary'}`}
                                        style={{ width: `${m.percentage}%` }}
                                      />
                                    </div>
                                    <span className="font-mono font-bold text-[11px] text-on-surface shrink-0">
                                      {m.completedCount}/{m.totalCount}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-5 text-right text-[11px] text-on-surface-variant">
                                  {m.completedAt
                                    ? new Date(m.completedAt).toLocaleString('vi-VN')
                                    : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </MainLayout>
  );
}
