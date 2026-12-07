import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ackOnboardingConventions } from '../services/api';
import { toast } from 'react-hot-toast';

/**
 * ConventionsNoticeModal (US109)
 * Hiển thị trực tiếp thông báo "Lưu ý quy ước mới từ Trưởng nhóm" ngay khi thành viên vào dự án
 * (hoặc realtime khi PO/SM vừa lưu quy ước mới), không cần mở vào trang Onboarding mới thấy.
 */
export default function ConventionsNoticeModal({ isOpen, projectId, data, onAcknowledged }) {
  const navigate = useNavigate();
  const [acknowledging, setAcknowledging] = useState(false);

  if (!isOpen || !data?.customConventionsText) return null;

  const updatedTimeText = data.customConventionsUpdatedAt
    ? new Date(data.customConventionsUpdatedAt).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      })
    : null;

  const handleAck = async (goToOnboarding = false) => {
    setAcknowledging(true);
    try {
      await ackOnboardingConventions(projectId);
      onAcknowledged?.();
      if (goToOnboarding) {
        navigate(`/projects/${projectId}/onboarding`);
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể xác nhận đã đọc quy ước');
    } finally {
      setAcknowledging(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface-container-lowest border border-amber-300/60 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 border-b border-amber-200/60 bg-gradient-to-r from-amber-500/15 via-orange-500/5 to-transparent flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md shrink-0">
              <span className="material-symbols-outlined text-2xl">campaign</span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 text-[10px] font-black uppercase tracking-widest">
                  Thông báo từ Trưởng nhóm
                </span>
                {data.project?.name && (
                  <span className="text-xs font-bold text-on-surface-variant truncate max-w-[200px]">
                    • {data.project.name}
                  </span>
                )}
              </div>
              <h2 className="text-lg font-black text-on-surface font-['Manrope'] mt-0.5">
                Lưu ý quy ước làm việc mới
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={acknowledging}
            onClick={() => handleAck(false)}
            className="p-1.5 rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors"
            title="Đã xem"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Nội dung lưu ý từ trưởng nhóm */}
        <div className="p-6 space-y-4">
          <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-950 shadow-inner">
            <p className="text-xs font-black uppercase tracking-widest text-amber-800 flex items-center gap-1.5 mb-2">
              <span className="material-symbols-outlined text-base">push_pin</span>
              Nội dung lưu ý
            </p>
            <p className="text-sm font-medium whitespace-pre-line leading-relaxed">
              {data.customConventionsText}
            </p>
          </div>

          {updatedTimeText && (
            <p className="text-[11px] font-medium text-on-surface-variant flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm text-amber-600">schedule</span>
              Cập nhật lúc {updatedTimeText}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-outline-variant/15 bg-surface-container/40 flex flex-col sm:flex-row items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={acknowledging}
            onClick={() => handleAck(true)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-outline-variant/30 bg-white text-on-surface text-xs font-bold hover:border-primary/40 hover:text-primary transition-all flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">explore</span>
            Xem trang Onboarding
          </button>

          <button
            type="button"
            disabled={acknowledging}
            onClick={() => handleAck(false)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black shadow-sm transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-base">check_circle</span>
            {acknowledging ? 'Đang xác nhận...' : 'Đã nắm rõ'}
          </button>
        </div>
      </div>
    </div>
  );
}
