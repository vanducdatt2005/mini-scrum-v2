import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import OnboardingGuideContent from './OnboardingGuideContent';
import { updateOnboardingChecklist, deferProjectOnboarding } from '../services/api';
import { toast } from 'react-hot-toast';

/**
 * OnboardingModal (US109 AC1, AC2, AC3)
 * Tự động mở khi thành viên mới gia nhập dự án truy cập không gian dự án lần đầu.
 * Cho phép thực hiện checklist trực tiếp hoặc nhấn "Để sau" để tạm bỏ qua và mở lại từ Sidebar.
 */
export default function OnboardingModal({ isOpen, projectId, data, onUpdateData, onClose }) {
  const navigate = useNavigate();
  const [updatingItemId, setUpdatingItemId] = useState(null);
  const [deferring, setDeferring] = useState(false);

  if (!isOpen || !data) return null;

  const handleToggleChecklist = async (itemId, completed) => {
    setUpdatingItemId(itemId);
    try {
      const res = await updateOnboardingChecklist(projectId, { itemId, completed });
      onUpdateData(res.data);
      if (res.data?.progress?.status === 'COMPLETED') {
        toast.success('🎉 Bạn đã hoàn tất toàn bộ Onboarding dự án!');
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể lưu tiến độ Onboarding');
    } finally {
      setUpdatingItemId(null);
    }
  };

  const handleDefer = async () => {
    setDeferring(true);
    try {
      const res = await deferProjectOnboarding(projectId);
      onUpdateData(res.data);
      toast('Đã tạm ẩn Onboarding. Bạn có thể mở lại từ mục Onboarding ở thanh điều hướng bên trái.', {
        icon: '📌',
        duration: 4000
      });
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Lỗi khi tạm ẩn Onboarding');
    } finally {
      setDeferring(false);
    }
  };

  const isCompleted = data?.progress?.status === 'COMPLETED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 border-b border-outline-variant/15 bg-gradient-to-r from-primary/10 via-indigo-500/5 to-transparent flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-primary text-white flex items-center justify-center shadow-md shrink-0">
              <span className="material-symbols-outlined text-2xl">explore</span>
            </div>
            <div>
              <h2 className="text-lg font-black text-on-surface font-['Manrope']">
                Hướng dẫn Onboarding Dự án
              </h2>
              <p className="text-xs text-on-surface-variant font-medium">
                Giúp bạn nắm nhanh tổng quan, vai trò, quy ước và checklist khởi đầu
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDefer}
            disabled={deferring}
            className="p-2 rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors"
            title="Để sau"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          <OnboardingGuideContent
            data={data}
            onToggleChecklist={handleToggleChecklist}
            updatingItemId={updatingItemId}
            compact
            onNavigateAction={(path) => {
              onClose();
              navigate(path);
            }}
          />
        </div>

        {/* Footer Actions (AC3: Để sau) */}
        <div className="px-6 py-4 border-t border-outline-variant/15 bg-surface-container/40 flex flex-col sm:flex-row items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(`/projects/${projectId}/onboarding`);
            }}
            className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-sm">open_in_new</span>
            <span>Mở trang Onboarding đầy đủ</span>
          </button>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            {!isCompleted ? (
              <button
                type="button"
                onClick={handleDefer}
                disabled={deferring}
                className="px-5 py-2.5 rounded-xl border border-outline-variant/30 bg-white text-on-surface-variant hover:bg-surface-container-high text-xs font-bold transition-all disabled:opacity-50"
              >
                {deferring ? 'Đang lưu...' : 'Để sau'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md transition-all flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-sm">check</span>
                <span>Bắt đầu làm việc ngay</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
