import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const TABS = [
  { id: 'overview', label: '1. Tổng quan dự án', icon: 'rocket_launch' },
  { id: 'role', label: '2. Vai trò của bạn', icon: 'badge' },
  { id: 'conventions', label: '3. Quy ước nhóm', icon: 'rule' },
  { id: 'checklist', label: '4. Checklist khởi đầu', icon: 'checklist' }
];

export default function OnboardingGuideContent({
  data,
  onToggleChecklist,
  updatingItemId = null,
  onNavigateAction = null,
  compact = false
}) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview');

  if (!data) return null;

  const { project, myRole, conventions, customConventionsText, checklist = [], progress } = data;

  const handleActionClick = (path) => {
    if (!path) return;
    if (onNavigateAction) {
      onNavigateAction(path);
    } else {
      navigate(path);
    }
  };

  const statusBadge = {
    COMPLETED: { label: 'Đã hoàn tất Onboarding', cls: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30' },
    IN_PROGRESS: { label: 'Đang thực hiện', cls: 'bg-sky-500/15 text-sky-700 border-sky-500/30' },
    SKIPPED: { label: 'Đã tạm để sau', cls: 'bg-amber-500/15 text-amber-800 border-amber-500/30' },
    NOT_STARTED: { label: 'Chưa bắt đầu', cls: 'bg-surface-container-high text-on-surface-variant border-outline-variant/30' }
  }[progress?.status || 'NOT_STARTED'];

  return (
    <div className="space-y-5">
      {/* Thanh tiến độ Onboarding (AC2) */}
      <div className="p-4 rounded-2xl bg-surface-container/60 border border-outline-variant/20 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-primary">
              Tiến độ Onboarding của bạn
            </span>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.cls}`}>
              {statusBadge.label}
            </span>
          </div>
          <span className="text-xs font-mono font-black text-on-surface">
            {progress?.completedCount ?? 0}/{progress?.totalCount ?? checklist.length} mục ({progress?.percentage ?? 0}%)
          </span>
        </div>
        <div className="w-full h-2.5 bg-surface-container-highest rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 rounded-full ${
              progress?.percentage === 100 ? 'bg-emerald-500' : 'bg-primary'
            }`}
            style={{ width: `${progress?.percentage ?? 0}%` }}
          />
        </div>
      </div>

      {/* Stepper Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 border transition-all ${
                isActive
                  ? 'bg-primary text-white border-primary shadow-sm'
                  : 'bg-surface-container/70 text-on-surface-variant border-outline-variant/20 hover:bg-surface-container-high'
              }`}
            >
              <span className="material-symbols-outlined text-sm">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Nội dung từng bước */}
      <div className={`rounded-2xl border border-outline-variant/20 bg-surface-container-lowest ${compact ? 'p-4' : 'p-6'}`}>
        {activeTab === 'overview' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-primary">
                  Chào mừng gia nhập dự án
                </span>
                <h3 className="text-xl font-black text-on-surface mt-0.5 font-['Manrope']">
                  {project?.name}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                  {project?.memberCount ?? 1} thành viên
                </span>
                {project?.activeSprint && (
                  <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/25 text-[11px] font-bold">
                    {project.activeSprint.name} (Active)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-primary/5 border border-primary/15">
                <div className="text-[10px] font-black uppercase tracking-wider text-primary mb-1.5 flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">flag</span>
                  <span>Mục tiêu dự án (Goal)</span>
                </div>
                <p className="text-xs text-on-surface leading-relaxed font-medium whitespace-pre-wrap">
                  {project?.goal || 'Chưa cập nhật mục tiêu chi tiết cho dự án.'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-surface-container/60 border border-outline-variant/20">
                <div className="text-[10px] font-black uppercase tracking-wider text-outline mb-1.5 flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">description</span>
                  <span>Mô tả dự án</span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed whitespace-pre-wrap">
                  {project?.description || 'Chưa có mô tả chi tiết cho dự án.'}
                </p>
              </div>
            </div>

            {project?.activeSprint && (
              <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-xs font-black text-emerald-800">
                    Sprint đang chạy: {project.activeSprint.name}
                  </div>
                  <p className="text-[11px] text-emerald-700/80 mt-0.5">
                    {project.activeSprint.goal || 'Hãy kiểm tra các User Story và Task thuộc Sprint hiện tại trên Task Board.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('role')}
                  className="px-3.5 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 flex items-center gap-1 shrink-0"
                >
                  <span>Xem vai trò của bạn</span>
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                </button>
              </div>
            )}

            {!project?.activeSprint && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab('role')}
                  className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 flex items-center gap-1"
                >
                  <span>Tiếp theo: Vai trò của bạn</span>
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'role' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-violet-500/15 text-violet-700 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">badge</span>
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-outline">Vai trò của bạn trong dự án</div>
                <h3 className="text-lg font-black text-on-surface">{myRole?.label}</h3>
              </div>
            </div>

            <p className="text-xs text-on-surface-variant bg-surface-container/60 p-3.5 rounded-2xl border border-outline-variant/20 leading-relaxed font-medium">
              {myRole?.summary}
            </p>

            <div className="space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-primary">Trách nhiệm chính:</div>
              <ul className="space-y-2">
                {(myRole?.responsibilities || []).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs text-on-surface bg-surface p-3 rounded-xl border border-outline-variant/15">
                    <span className="material-symbols-outlined text-emerald-600 text-base shrink-0">check_circle</span>
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="px-3.5 py-2 rounded-xl bg-surface-container text-on-surface-variant text-xs font-bold hover:bg-surface-container-high"
              >
                ← Tổng quan
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('conventions')}
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 flex items-center gap-1"
              >
                <span>Tiếp theo: Quy ước nhóm</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'conventions' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-primary">Quy ước làm việc chung</div>
              <h3 className="text-lg font-black text-on-surface mt-0.5">Quy trình Scrum &amp; Thói quen nhóm</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(conventions || []).map((conv, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-surface-container/50 border border-outline-variant/20 space-y-1">
                  <h4 className="text-xs font-black text-on-surface">{conv.title}</h4>
                  <p className="text-xs text-on-surface-variant leading-relaxed">{conv.detail}</p>
                </div>
              ))}
            </div>

            {customConventionsText && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                <div className="text-[11px] font-black text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm">push_pin</span>
                  <span>Lưu ý riêng từ Trưởng nhóm</span>
                </div>
                <p className="text-xs text-amber-950 leading-relaxed whitespace-pre-wrap">{customConventionsText}</p>
              </div>
            )}

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('role')}
                className="px-3.5 py-2 rounded-xl bg-surface-container text-on-surface-variant text-xs font-bold hover:bg-surface-container-high"
              >
                ← Vai trò
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('checklist')}
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 flex items-center gap-1"
              >
                <span>Mở Checklist khởi đầu</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'checklist' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-primary">Checklist khởi đầu (AC2)</div>
                <h3 className="text-lg font-black text-on-surface mt-0.5">
                  Đánh dấu từng mục khi bạn đã nắm rõ
                </h3>
              </div>
              {progress?.status === 'COMPLETED' && (
                <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center gap-1 shadow-xs">
                  <span className="material-symbols-outlined text-sm">verified</span>
                  <span>Đã hoàn tất 100%!</span>
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {checklist.map((item, idx) => {
                const isBusy = updatingItemId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-3 ${
                      item.completed
                        ? 'bg-emerald-500/5 border-emerald-500/30'
                        : 'bg-surface-container/40 border-outline-variant/20 hover:border-primary/40'
                    }`}
                  >
                    <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={Boolean(item.completed)}
                        disabled={isBusy}
                        onChange={() => onToggleChecklist && onToggleChecklist(item.id, !item.completed)}
                        className="mt-0.5 w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div className={`text-xs font-bold ${item.completed ? 'line-through text-emerald-800/80' : 'text-on-surface'}`}>
                          {idx + 1}. {item.title}
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-0.5 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </label>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.tabHint && (
                        <button
                          type="button"
                          onClick={() => setActiveTab(item.tabHint)}
                          className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-bold transition-colors"
                        >
                          Xem lại
                        </button>
                      )}
                      {item.actionPath && (
                        <button
                          type="button"
                          onClick={() => handleActionClick(item.actionPath)}
                          className="px-2.5 py-1 rounded-lg bg-surface-container-high hover:bg-primary text-on-surface hover:text-white text-[11px] font-bold transition-colors"
                        >
                          {item.actionLabel || 'Đi tới'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-start pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('conventions')}
                className="px-3.5 py-2 rounded-xl bg-surface-container text-on-surface-variant text-xs font-bold hover:bg-surface-container-high"
              >
                ← Quy ước nhóm
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
