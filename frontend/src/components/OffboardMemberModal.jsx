import React, { useEffect, useState } from 'react';
import {
  getOffboardPreview,
  requestMemberOffboard,
  submitMemberHandoff,
  confirmMemberOffboard
} from '../services/api';
import { toast } from 'react-hot-toast';

/**
 * OffboardMemberModal (US110 AC1, AC2, AC3)
 * Quy trình 2 bước:
 * - Bước 1 (AC1 & AC2): Liệt kê toàn bộ User Story & Task đang mở, chọn người nhận thay thế & xác nhận Handoff kèm ghi chú.
 * - Bước 2 (AC3): Xác nhận Offboard -> chuyển trạng thái thành viên sang INACTIVE, thu hồi quyền chỉnh sửa nhưng giữ nguyên lịch sử đóng góp.
 */
export default function OffboardMemberModal({
  isOpen,
  projectId,
  targetMember,
  isSelf = false,
  onClose,
  onCompleted
}) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [preview, setPreview] = useState(null);
  const [step, setStep] = useState(1); // 1: Handoff, 2: Confirm Offboard

  // Mapping key `${itemType}:${itemId}` -> recipientUserId
  const [itemRecipients, setItemRecipients] = useState({});
  const [bulkRecipientId, setBulkRecipientId] = useState('');
  const [handoffNote, setHandoffNote] = useState('');
  const [offboardReason, setOffboardReason] = useState('');

  const [submittingHandoff, setSubmittingHandoff] = useState(false);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);
  const [handedOffLogs, setHandedOffLogs] = useState([]);

  useEffect(() => {
    if (!isOpen || !projectId || !targetMember?.userId) return;

    let cancelled = false;
    setLoading(true);
    setLoadError('');
    setPreview(null);
    setItemRecipients({});
    setBulkRecipientId('');
    setHandoffNote('');
    setOffboardReason('');
    setHandedOffLogs([]);

    getOffboardPreview(projectId, targetMember.userId)
      .then((res) => {
        if (cancelled) return;
        const data = res.data;
        setPreview(data);
        if (data?.offboardReason) {
          setOffboardReason(data.offboardReason);
        }

        const defaultId = data?.eligibleRecipients?.[0]?.userId || '';
        setBulkRecipientId(defaultId);

        const initialMap = {};
        for (const s of data?.openStories || []) {
          initialMap[`USER_STORY:${s.id}`] = '';
        }
        for (const t of data?.openTasks || []) {
          initialMap[`TASK:${t.id}`] = '';
        }
        setItemRecipients(initialMap);
        setStep(data?.hasOpenWork ? 1 : 2);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err.response?.data?.error || 'Không thể tải thông tin bàn giao công việc.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, projectId, targetMember?.userId]);

  if (!isOpen || !targetMember) return null;

  const targetName = targetMember.user?.fullName || targetMember.user?.email || 'Thành viên';
  const openStories = preview?.openStories || [];
  const openTasks = preview?.openTasks || [];
  const eligibleRecipients = preview?.eligibleRecipients || [];
  const canAssignRecipients = Boolean(preview?.canAssignRecipients);
  const totalOpenItems = openStories.length + openTasks.length;

  const handleRequestOffboard = async () => {
    setSubmittingRequest(true);
    try {
      const res = await requestMemberOffboard(projectId, targetMember.userId, {
        reason: offboardReason,
        note: handoffNote
      });
      toast.success(res.data?.message || 'Đã gửi yêu cầu rời dự án tới PO / SM!');
      onCompleted?.({
        isSelf,
        isRequestOnly: true,
        result: res.data
      });
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể gửi yêu cầu rời dự án');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const allItemsAssigned =
    totalOpenItems === 0 ||
    [
      ...openStories.map((s) => itemRecipients[`USER_STORY:${s.id}`]),
      ...openTasks.map((t) => itemRecipients[`TASK:${t.id}`])
    ].every(Boolean);

  const handleApplyBulk = () => {
    if (!bulkRecipientId) {
      toast.error('Vui lòng chọn thành viên tiếp nhận trước khi áp dụng.');
      return;
    }
    const nextMap = {};
    for (const s of openStories) {
      nextMap[`USER_STORY:${s.id}`] = bulkRecipientId;
    }
    for (const t of openTasks) {
      nextMap[`TASK:${t.id}`] = bulkRecipientId;
    }
    setItemRecipients(nextMap);
    toast.success('Đã chọn người tiếp nhận cho toàn bộ công việc đang mở');
  };

  const handleSubmitHandoff = async () => {
    if (!allItemsAssigned) {
      toast.error('Vui lòng chọn người nhận thay thế cho từng User Story / Task đang mở.');
      return;
    }
    if (eligibleRecipients.length === 0) {
      toast.error('Dự án không còn thành viên hoạt động nào khác để tiếp nhận bàn giao.');
      return;
    }

    const assignments = [
      ...openStories.map((s) => ({
        itemType: 'USER_STORY',
        itemId: s.id,
        toUserId: itemRecipients[`USER_STORY:${s.id}`],
        note: handoffNote
      })),
      ...openTasks.map((t) => ({
        itemType: 'TASK',
        itemId: t.id,
        toUserId: itemRecipients[`TASK:${t.id}`],
        note: handoffNote
      }))
    ];

    setSubmittingHandoff(true);
    try {
      const res = await submitMemberHandoff(projectId, targetMember.userId, {
        assignments,
        note: handoffNote
      });
      setHandedOffLogs(res.data?.handoffLogs || []);
      setPreview((prev) =>
        prev
          ? {
              ...prev,
              openStories: [],
              openTasks: [],
              totalOpenItems: 0,
              hasOpenWork: false
            }
          : prev
      );
      toast.success(res.data?.message || 'Đã bàn giao công việc thành công!');
      setStep(2);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể hoàn tất bàn giao công việc');
    } finally {
      setSubmittingHandoff(false);
    }
  };

  const handleConfirmOffboard = async () => {
    setSubmittingConfirm(true);
    try {
      const res = await confirmMemberOffboard(projectId, targetMember.userId, {
        reason: offboardReason
      });
      toast.success(res.data?.message || `Đã offboard ${targetName}`);
      onCompleted?.({
        isSelf,
        result: res.data
      });
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Không thể xác nhận offboard thành viên');
    } finally {
      setSubmittingConfirm(false);
    }
  };

  const stats = preview?.contributionSummary || {};

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={() => !submittingHandoff && !submittingConfirm && onClose()}
    >
      <div
        className="bg-surface-container-lowest dark:bg-[#161b24] border border-outline-variant/25 rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-outline-variant/15 bg-gradient-to-r from-amber-500/12 via-rose-500/5 to-transparent flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md shrink-0">
              <span className="material-symbols-outlined text-2xl">transfer_within_a_station</span>
            </div>
            <div>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-black uppercase tracking-widest">
                {isSelf ? 'Rời dự án & Handoff' : 'Offboarding thành viên'}
              </span>
              <h2 className="text-lg font-black text-on-surface font-['Manrope'] mt-0.5">
                {isSelf ? 'Bàn giao công việc & Rời dự án' : `Offboard & Bàn giao: ${targetName}`}
              </h2>
              <p className="text-xs text-on-surface-variant">
                {targetMember.user?.email} • Vai trò hiện tại: <strong>{targetMember.role}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submittingHandoff || submittingRequest || submittingConfirm}
            onClick={onClose}
            className="p-2 rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors"
            title="Đóng"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Step Indicator */}
        {!loading && !loadError && preview && (
          <div className="px-6 py-3 bg-surface-container-low/70 border-b border-outline-variant/10 flex items-center gap-3 text-xs font-bold">
            {!canAssignRecipients && preview.hasOpenWork ? (
              <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                <span className="material-symbols-outlined text-base">assignment_return</span>
                <span>Gửi yêu cầu bàn giao công việc tới PO / Scrum Master</span>
              </div>
            ) : (
              <>
                <div className={`flex items-center gap-1.5 ${step === 1 ? 'text-primary' : 'text-emerald-600'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black ${step === 1 ? 'bg-primary text-white' : 'bg-emerald-500 text-white'}`}>
                    {step > 1 ? '✓' : '1'}
                  </span>
                  <span>Bàn giao công việc (Handoff)</span>
                </div>
                <span className="text-outline-variant">→</span>
                <div className={`flex items-center gap-1.5 ${step === 2 ? 'text-primary' : 'text-on-surface-variant/60'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black ${step === 2 ? 'bg-primary text-white' : 'bg-surface-container-high text-on-surface-variant'}`}>
                    2
                  </span>
                  <span>Xác nhận Offboard</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {loading || (!loadError && !preview) ? (
            <div className="py-12 flex flex-col items-center gap-3 text-on-surface-variant">
              <div className="w-8 h-8 border-2 border-primary/25 border-t-primary rounded-full animate-spin" />
              <span className="text-xs font-medium">Đang kiểm tra User Story & Task đang phụ trách...</span>
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-3 text-sm">
              <span className="material-symbols-outlined text-red-600">error</span>
              <div>
                <p className="font-bold">Không thể khởi tạo quy trình Offboard</p>
                <p className="text-xs mt-1">{loadError}</p>
              </div>
            </div>
          ) : step === 1 ? (
            <>
              {/* AC1: Danh sách công việc đang mở */}
              <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40">
                <p className="text-xs font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">assignment_late</span>
                  Phát hiện {totalOpenItems} công việc đang mở cần bàn giao ({openStories.length} User Story, {openTasks.length} Task)
                </p>
                <p className="text-xs text-amber-800/90 dark:text-amber-300/80 mt-1">
                  {canAssignRecipients
                    ? 'Vui lòng chọn thành viên tiếp nhận thay thế cho từng công việc trước khi xác nhận offboard.'
                    : 'Chỉ Product Owner hoặc Scrum Master mới có quyền chỉ định người tiếp nhận task/story cho thành viên khác. Hãy gửi yêu cầu để trưởng nhóm thực hiện bàn giao và hoàn tất offboard cho bạn.'}
                </p>
              </div>

              {preview?.hasPendingRequest && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-800/40 text-xs text-indigo-950 dark:text-indigo-200">
                  <p className="font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-indigo-600">schedule_send</span>
                    Yêu cầu rời dự án đã gửi lúc {preview.offboardRequestedAt ? new Date(preview.offboardRequestedAt).toLocaleString('vi-VN') : '—'}
                  </p>
                  {preview.offboardReason && (
                    <p className="mt-1 opacity-90">Ghi chú / lý do từ thành viên: “{preview.offboardReason}”</p>
                  )}
                </div>
              )}

              {canAssignRecipients && eligibleRecipients.length === 0 ? (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                  Dự án hiện không còn thành viên hoạt động nào khác để bàn giao công việc. Vui lòng mời thêm thành viên trước khi offboard.
                </div>
              ) : (
                <>
                  {/* Chọn nhanh cho tất cả (Chỉ dành cho PO / SM) */}
                  {canAssignRecipients && (
                    <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs font-bold text-on-surface">
                        Chọn nhanh người tiếp nhận cho tất cả:
                      </div>
                      <div className="flex items-center gap-2 flex-1 sm:max-w-sm">
                        <select
                          value={bulkRecipientId}
                          onChange={(e) => setBulkRecipientId(e.target.value)}
                          className="flex-1 bg-white dark:bg-[#1e2532] border border-outline-variant/40 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary/20"
                        >
                          <option value="">-- Chọn thành viên --</option>
                          {eligibleRecipients.map((r) => (
                            <option key={r.userId} value={r.userId}>
                              {r.fullName} ({r.role})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleApplyBulk}
                          className="px-3 py-2 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold whitespace-nowrap transition-colors"
                        >
                          Áp dụng
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Danh sách từng User Story & Task */}
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {openStories.map((story) => (
                      <div
                        key={`story-${story.id}`}
                        className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-700 text-[10px] font-black uppercase">
                              User Story
                            </span>
                            <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant text-[10px] font-bold">
                              {story.status}
                            </span>
                            {story.sprint?.name && (
                              <span className="text-[10px] text-on-surface-variant/75">
                                • {story.sprint.name}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-on-surface mt-1 truncate" title={story.title}>
                            {story.title}
                          </p>
                        </div>

                        {canAssignRecipients ? (
                          <select
                            aria-label={`Người nhận Story ${story.title}`}
                            value={itemRecipients[`USER_STORY:${story.id}`] || ''}
                            onChange={(e) =>
                              setItemRecipients((prev) => ({
                                ...prev,
                                [`USER_STORY:${story.id}`]: e.target.value
                              }))
                            }
                            className="sm:w-52 bg-white dark:bg-[#1e2532] border border-outline-variant/40 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary/20"
                          >
                            <option value="">-- Chọn người nhận --</option>
                            {eligibleRecipients.map((r) => (
                              <option key={r.userId} value={r.userId}>
                                {r.fullName} ({r.role})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[11px] font-bold shrink-0">
                            Chờ PO/SM bàn giao
                          </span>
                        )}
                      </div>
                    ))}

                    {openTasks.map((task) => (
                      <div
                        key={`task-${task.id}`}
                        className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-700 text-[10px] font-black uppercase">
                              Task
                            </span>
                            <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant text-[10px] font-bold">
                              {task.status}
                            </span>
                            {task.userStory?.title && (
                              <span className="text-[10px] text-on-surface-variant/75 truncate max-w-[200px]">
                                • Story: {task.userStory.title}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-on-surface mt-1 truncate" title={task.title}>
                            {task.title}
                          </p>
                        </div>

                        {canAssignRecipients ? (
                          <select
                            aria-label={`Người nhận Task ${task.title}`}
                            value={itemRecipients[`TASK:${task.id}`] || ''}
                            onChange={(e) =>
                              setItemRecipients((prev) => ({
                                ...prev,
                                [`TASK:${task.id}`]: e.target.value
                              }))
                            }
                            className="sm:w-52 bg-white dark:bg-[#1e2532] border border-outline-variant/40 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary/20"
                          >
                            <option value="">-- Chọn người nhận --</option>
                            {eligibleRecipients.map((r) => (
                              <option key={r.userId} value={r.userId}>
                                {r.fullName} ({r.role})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[11px] font-bold shrink-0">
                            Chờ PO/SM bàn giao
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Ghi chú bàn giao / Lý do gửi trưởng nhóm */}
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1.5">
                      {canAssignRecipients ? 'Ghi chú bàn giao (Handoff Note)' : 'Ghi chú tình trạng công việc & Lý do rời dự án (gửi PO/SM)'}
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={handoffNote}
                      onChange={(e) => setHandoffNote(e.target.value)}
                      placeholder={
                        canAssignRecipients
                          ? 'VD: Đã hoàn thành API backend, cần ghép nốt UI và chạy test...'
                          : 'VD: Mình cần rời nhóm do bận lịch thực tập, các story đã code xong phần API trên branch...'
                      }
                      className="w-full rounded-2xl border border-outline-variant/30 bg-surface-container-low px-3.5 py-2.5 text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                </>
              )}
            </>
          ) : (
            /* Step 2: Xác nhận Offboard (AC3) */
            <>
              {handedOffLogs.length > 0 ? (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-emerald-600 text-lg shrink-0">check_circle</span>
                  <div>
                    <p className="font-black">Đã bàn giao xong {handedOffLogs.length} công việc!</p>
                    <p className="mt-0.5 opacity-90">
                      Lịch sử bàn giao, thời gian và ghi chú đã được lưu lại. Bạn có thể hoàn tất bước Offboard ngay bên dưới.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-emerald-600 text-lg shrink-0">task_alt</span>
                  <div>
                    <p className="font-black">Không có công việc đang mở cần bàn giao</p>
                    <p className="mt-0.5 opacity-90">
                      Thành viên không còn User Story hay Task nào đang dang dở, sẵn sàng chuyển trạng thái ngưng hoạt động.
                    </p>
                  </div>
                </div>
              )}

              {/* Tóm tắt lịch sử đóng góp được bảo toàn (AC3) */}
              <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20 space-y-2.5">
                <p className="text-xs font-black text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base text-primary">history_edu</span>
                  Lịch sử đóng góp sẽ được giữ nguyên hoàn toàn
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#1e2532] border border-outline-variant/15">
                    <div className="text-base font-black text-primary">{stats.doneStoriesCount || 0}</div>
                    <div className="text-[10px] font-semibold text-on-surface-variant">Story Done</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#1e2532] border border-outline-variant/15">
                    <div className="text-base font-black text-primary">{stats.doneTasksCount || 0}</div>
                    <div className="text-[10px] font-semibold text-on-surface-variant">Task Done</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#1e2532] border border-outline-variant/15">
                    <div className="text-base font-black text-primary">{stats.totalWorkLogHours || 0}h</div>
                    <div className="text-[10px] font-semibold text-on-surface-variant">WorkLog</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#1e2532] border border-outline-variant/15">
                    <div className="text-base font-black text-primary">{stats.standupsCount || 0}</div>
                    <div className="text-[10px] font-semibold text-on-surface-variant">Daily Standup</div>
                  </div>
                </div>
              </div>

              {/* Lý do rời dự án */}
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  Lý do offboard / rời dự án (không bắt buộc)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={offboardReason}
                  onChange={(e) => setOffboardReason(e.target.value)}
                  placeholder="VD: Chuyển sang nhóm/môn học khác hoặc hoàn thành giai đoạn tham gia..."
                  className="w-full rounded-2xl border border-outline-variant/30 bg-surface-container-low px-3.5 py-2.5 text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
                <span className="material-symbols-outlined text-rose-600 text-base shrink-0 mt-0.5">gpp_maybe</span>
                <span>
                  Khi xác nhận Offboard, tài khoản sẽ chuyển sang trạng thái <strong>Ngưng hoạt động (INACTIVE)</strong> và bị <strong>thu hồi quyền chỉnh sửa</strong> trong dự án ngay lập tức.
                </span>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {!loading && !loadError && preview && (
          <div className="px-6 py-4 border-t border-outline-variant/15 bg-surface-container-low/50 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submittingHandoff || submittingRequest || submittingConfirm}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-outline-variant/30 text-xs font-bold text-on-surface-variant hover:bg-surface-container-high transition-colors"
            >
              Hủy
            </button>

            {step === 1 ? (
              canAssignRecipients ? (
                <button
                  type="button"
                  disabled={submittingHandoff || !allItemsAssigned || eligibleRecipients.length === 0}
                  onClick={handleSubmitHandoff}
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-black shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-base">swap_horiz</span>
                  <span>{submittingHandoff ? 'Đang bàn giao...' : 'Xác nhận Handoff & Tiếp tục'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submittingRequest}
                  onClick={handleRequestOffboard}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-base">send</span>
                  <span>{submittingRequest ? 'Đang gửi...' : 'Gửi yêu cầu rời dự án tới PO/SM'}</span>
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={submittingConfirm}
                onClick={handleConfirmOffboard}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base">person_off</span>
                <span>{submittingConfirm ? 'Đang xử lý...' : 'Xác nhận Offboard'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
