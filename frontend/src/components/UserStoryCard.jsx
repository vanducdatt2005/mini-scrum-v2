//frontend/src/components/UserStoryCard.jsx
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { getAvatarUrl, createPokerRoom } from '../services/api';
import PokerInviteModal from './PokerInviteModal';
import StatusSelect from './ui/StatusSelect';

const priorityConfig = {
  HIGH: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20",
  MEDIUM: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
  LOW: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20",
};

const bgConfig = {
  HIGH: "bg-error/10 border-error/50 text-error",
  MEDIUM: "bg-tertiary/10 border-tertiary/50 text-tertiary",
  LOW: "bg-secondary-fixed-dim/20 border-secondary/50 text-secondary-fixed-variant",
};

export default function UserStoryCard({
  id,
  title,
  priority,
  description,
  storyPoints,
  assignee,
  status,
  tags = [],
  variant = "sprint", // "sprint" or "backlog"
  onAssign,
  onAssignId,
  onEdit,
  onDelete,
  onMove,
  onStatusChange,
  userRole,
  moveIcon = "arrow_upward",
  moveTitle = "Đưa vào Sprint",
  isSelected = false,
  onToggleSelect,
  onAddTask,
  comments = [],
  attachments = [],
  dragProps = {},
  members = []
}) {
  const isSprint = variant === "sprint";
  const isManagement = userRole === "PO" || userRole === "SM";
  const [attachmentCount, setAttachmentCount] = useState(attachments.length);

  useEffect(() => {
    setAttachmentCount(attachments.length);
  }, [attachments.length]);

  useEffect(() => {
    const handleAttachmentsChanged = (e) => {
      if (e.detail?.entityType === 'userStory' && e.detail?.entityId === id) {
        setAttachmentCount(Array.isArray(e.detail.attachments) ? e.detail.attachments.length : 0);
      }
    };
    window.addEventListener('entity:attachments-changed', handleAttachmentsChanged);
    return () => window.removeEventListener('entity:attachments-changed', handleAttachmentsChanged);
  }, [id]);
  const [showDetails, setShowDetails] = useState(false);
  const [isPokerModalOpen, setIsPokerModalOpen] = useState(false);
  const [pokerRoom, setPokerRoom] = useState(null);
  const [isCreatingPoker, setIsCreatingPoker] = useState(false);
  const navigate = useNavigate();

  const handlePokerClick = async () => {
    try {
      setIsCreatingPoker(true);
      const res = await createPokerRoom(id);
      if (res.data?.isExisting) {
        // Phòng đã có sẵn -> Vào thẳng phòng luôn!
        navigate(`/poker/${res.data.room.roomCode}`);
      } else {
        // Phòng vừa mới mở -> Hiện modal mã/link mời
        setPokerRoom(res.data.room);
        setIsPokerModalOpen(true);
        toast.success('Đã mở phòng Planning Poker cho Story này!');
      }
    } catch (err) {
      if (err.response?.data?.roomCode) {
        navigate(`/poker/${err.response.data.roomCode}`);
      } else {
        toast.error(err.response?.data?.error || 'Không thể mở phòng Poker.');
      }
    } finally {
      setIsCreatingPoker(false);
    }
  };

  const tagList = Array.isArray(tags) 
    ? tags 
    : (typeof tags === 'string' ? JSON.parse(tags || '[]') : []);

  if (!isSprint) {
    // Siêu gọn cho Backlog (Dạng Row bảng - Đã tối ưu cho Mobile)
    return (
      <div className="flex flex-col">
        <div 
          className={`flex flex-col md:flex-row md:items-center gap-2 md:gap-4 px-4 py-3 md:py-2 border-b border-outline-variant/10 last:border-b-0 hover:bg-surface-container-high transition-colors group cursor-pointer text-sm ${
            isSelected ? "bg-primary/5" : "bg-transparent"
          }`}
          onClick={() => setShowDetails(!showDetails)}
        >
          {/* --- Moble Top / Desktop Left Side --- */}
          <div className="flex items-center gap-3 flex-1 overflow-hidden">
            {/* Checkbox */}
            {onToggleSelect && (
              <input 
                type="checkbox"
                checked={isSelected}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => { e.stopPropagation(); onToggleSelect(id); }}
                className="w-4 h-4 cursor-pointer accent-primary shrink-0"
              />
            )}

            {/* ID - Dùng làm DRAG HANDLE */}
            <span 
              {...dragProps}
              className="text-[11px] font-mono font-medium bg-surface-container-low border border-outline-variant/50 px-1.5 py-0.5 rounded text-on-surface-variant shrink-0 cursor-grab active:cursor-grabbing hover:border-primary/40 hover:text-primary transition-colors touch-none"
            >
              {id?.slice(-5) || "NEW"}
            </span>

            {/* Priority Badge */}
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border shrink-0 ${priorityConfig[priority] || priorityConfig.MEDIUM}`}>
              {priority === 'HIGH' ? 'High' : priority === 'LOW' ? 'Low' : 'Medium'}
            </span>

            {/* Title */}
            <div className="flex-1 font-semibold text-on-surface truncate group-hover:text-primary transition-colors">
              {title}
            </div>

            {/* Icon Expand trên mobile */}
            <span className={`material-symbols-outlined text-on-surface-variant transition-transform md:hidden ${showDetails ? 'rotate-180' : ''}`}>
              expand_more
            </span>
          </div>

          {/* --- Mobile Bottom / Desktop Right Side --- */}
          <div className="flex items-center justify-between md:justify-end gap-2 md:gap-4 shrink-0 pl-7 md:pl-0">
            {/* Tags & Story Points Group */}
            <div className="flex items-center gap-3">
              {/* Tags - Giới hạn tags trên mobile */}
              <div className="flex gap-1 shrink-0">
                {tagList.slice(0, 1).map((tag, i) => (
                  <span key={i} className="text-[10px] px-1.5 py-0.5 bg-surface-container-high text-on-surface-variant rounded font-medium">
                    #{tag}
                  </span>
                ))}
                {tagList.length > 1 && <span className="text-[10px] px-1 text-on-surface-variant">+{tagList.length - 1}</span>}
              </div>

              {/* Story Points */}
              <div className="flex items-center gap-1 text-primary font-bold text-xs md:text-sm min-w-[30px] justify-end" title="Story Points">
                <span className="material-symbols-outlined text-base">star</span>
                <span>{storyPoints || 0}</span>
              </div>
            </div>

            {/* Right Side Icons (Poker + Comments + Lịch sử + Actions + Avatar) */}
            <div className="flex items-center gap-1.5 md:gap-2">
              {/* Nút Planning Poker trực tiếp */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handlePokerClick();
                }}
                disabled={isCreatingPoker}
                className="flex items-center gap-1 bg-surface-container-low hover:bg-primary text-primary hover:text-on-primary px-2 py-0.5 rounded-md border border-outline-variant/60 transition-colors cursor-pointer font-medium text-[11px]"
                title="Mở phòng Planning Poker cho Story này (Scrum Master)"
              >
                <span className="material-symbols-outlined text-[14px]">style</span>
                <span>{isCreatingPoker ? "..." : "Poker"}</span>
              </button>

              {/* Comments */}
              <div 
                className="flex items-center gap-1 text-primary bg-primary/5 px-2 py-0.5 rounded-lg border border-primary/20 hover:bg-primary/10 transition-colors cursor-pointer"
                title={`${comments.length} bình luận (bấm để xem & gửi bình luận)`}
                onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, description, priority, storyPoints, assignee, tags, comments, attachments, defaultTab: 'comments' }); }}
              >
                <span className="material-symbols-outlined text-[14px]">forum</span>
                <span className="text-[10px] font-bold">{comments.length}</span>
              </div>

              {/* Media / Tệp đính kèm */}
              <div
                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
                  attachmentCount > 0
                    ? "text-amber-700 bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/20"
                    : "text-on-surface-variant/65 bg-surface-container border-outline-variant/25 hover:bg-surface-container-high"
                }`}
                title={attachmentCount > 0 ? `${attachmentCount} tệp media đính kèm (bấm để xem trực tiếp)` : "Chưa có tệp media đính kèm (bấm để tải lên)"}
                onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, description, priority, storyPoints, assignee, tags, comments, attachments }); }}
              >
                <span className="material-symbols-outlined text-[14px]">
                  {attachmentCount > 0 ? "perm_media" : "attach_file"}
                </span>
                <span className="text-[10px] font-bold">{attachmentCount}</span>
              </div>

              {/* Lịch sử hoạt động (Activity Log) - Thu gọn thành icon để không gây nhầm lẫn */}
              <div 
                className="flex items-center justify-center w-7 h-6 text-on-surface-variant/80 bg-surface-container-high hover:bg-surface-container-highest rounded-lg border border-outline-variant/30 hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
                title="Xem Lịch sử hoạt động & thay đổi của Story"
                onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, description, priority, storyPoints, assignee, tags, comments, defaultTab: 'activity' }); }}
              >
                <span className="material-symbols-outlined text-[14px]">manage_history</span>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                {isManagement && (
                  <>
                    {onEdit && (
                      <button onClick={(e) => { e.stopPropagation(); onEdit({ id, title, description, priority, storyPoints, assignee, tags }); }} className="w-8 h-8 md:w-7 md:h-7 flex items-center justify-center rounded-lg hover:bg-surface-container-highest text-on-surface-variant transition-all">
                        <span className="material-symbols-outlined text-[18px] md:text-[16px]">edit</span>
                      </button>
                    )}
                    {onMove && (
                      <button onClick={(e) => { e.stopPropagation(); onMove(id); }} className="w-8 h-8 md:w-7 md:h-7 flex items-center justify-center rounded-lg hover:bg-primary/10 text-primary transition-all" title={moveTitle}>
                        <span className="material-symbols-outlined text-[20px] md:text-[18px]">{moveIcon}</span>
                      </button>
                    )}
                  </>
                )}
                {onAddTask && (
                  <button 
                    onClick={(e) => { e.stopPropagation(); onAddTask(id, title); }} 
                    className="w-8 h-8 md:w-7 md:h-7 flex items-center justify-center rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-on-primary transition-all border border-primary/20" 
                    title="Tạo Task mới"
                  >
                    <span className="material-symbols-outlined text-[18px] md:text-[16px]">add_task</span>
                  </button>
                )}
              </div>

              {/* Assignee Avatar */}
              <div className="shrink-0 w-7 flex justify-center relative" onClick={(e) => e.stopPropagation()}>
                {assignee?.fullName ? (
                  <div className="w-6 h-6 rounded-full overflow-hidden bg-primary text-on-primary flex items-center justify-center text-[10px] font-bold shadow-sm" title={assignee.fullName}>
                    {getAvatarUrl(assignee.avatar) ? (
                      <img 
                        src={getAvatarUrl(assignee.avatar)} 
                        alt="Avatar" 
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      assignee.fullName.charAt(0).toUpperCase()
                    )}
                  </div>
                ) : isManagement ? (
                  <div 
                    className="w-6 h-6 rounded-full bg-surface-container flex items-center justify-center cursor-pointer hover:bg-primary/20 hover:text-primary transition-colors text-outline border border-dashed border-outline-variant/30"
                    title="Gán thành viên"
                  >
                    <span className="material-symbols-outlined text-[12px]">person_add</span>
                  </div>
                ) : null}

                {isManagement && members && members.length > 0 && (
                  <select
                    value={assignee?.id || 'unassigned'}
                    onChange={(e) => {
                      const val = e.target.value === 'unassigned' ? null : e.target.value;
                      onAssignId?.(id, val);
                    }}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10 bg-surface-container-lowest dark:bg-[#1e2532] text-on-surface"
                    title="Đổi người phụ trách"
                  >
                    <option value="unassigned" className="bg-white dark:bg-[#1e2532] text-slate-900 dark:text-slate-100">Chưa gán</option>
                    {members.map(m => (
                      <option key={m.user.id} value={m.user.id} className="bg-white dark:bg-[#1e2532] text-slate-900 dark:text-slate-100">
                        {m.user.fullName || m.user.email}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Dropdown Chi tiết */}
        {showDetails && (
          <div className="text-sm bg-surface-container-lowest p-4 md:p-3 border-b border-outline-variant/10 shadow-inner animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <p className="text-on-surface-variant ml-0 md:ml-8 flex-1">{description || "Không có mô tả chi tiết."}</p>
              
              {/* Nút Delete chỉ hiển thị trong chi tiết trên mobile để đỡ chật */}
              {isManagement && onDelete && (
                <div className="flex md:hidden justify-end">
                   <button 
                    onClick={(e) => { e.stopPropagation(); onDelete(id); }} 
                    className="px-4 py-2 bg-error/10 text-error rounded-xl flex items-center gap-2 font-bold text-xs"
                  >
                    <span className="material-symbols-outlined text-sm">delete</span> Xóa User Story
                  </button>
                </div>
              )}
              {/* Nút delete Desktop vẫn giữ như cũ hoặc dời vào đây */}
              {isManagement && onDelete && (
                 <button 
                  onClick={(e) => { e.stopPropagation(); onDelete(id); }} 
                  className="hidden md:flex w-7 h-7 items-center justify-center rounded-lg hover:bg-error-container text-error transition-all" 
                  title="Xóa"
                >
                  <span className="material-symbols-outlined text-[16px]">delete</span>
                </button>
              )}
            </div>
          </div>
        )}
        {/* Modal mời vào phòng Poker */}
        <PokerInviteModal
          isOpen={isPokerModalOpen}
          onClose={() => setIsPokerModalOpen(false)}
          room={pokerRoom}
        />
      </div>
    );
  }

  // Chế độ thẻ (Cards dành cho Sprint Board)
  return (
    <div
      className="p-3.5 rounded-lg flex flex-col gap-2.5 group transition-colors border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs cursor-grab active:cursor-grabbing bg-surface-container-lowest dark:bg-[#161b24] hover:border-primary/40"
    >
      {/* Row 1: Drag + ID + Priority on left, quick edit/delete on right */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {onToggleSelect && (
            <input 
              type="checkbox"
              checked={isSelected}
              onChange={(e) => {
                e.stopPropagation();
                onToggleSelect(id);
              }}
              className="w-4 h-4 cursor-pointer accent-primary shrink-0"
            />
          )}

          <span 
            {...dragProps}
            className="material-symbols-outlined text-on-surface-variant/60 hover:text-primary transition-colors text-[18px] cursor-grab active:cursor-grabbing touch-none shrink-0"
            title="Kéo để di chuyển"
          >
            drag_indicator
          </span>

          <span className="text-[11px] font-medium text-on-surface-variant font-mono bg-surface-container-low dark:bg-[#1e2532] border border-outline-variant/50 dark:border-[#2d3748] px-1.5 py-0.5 rounded uppercase shrink-0" title={id}>
            {id?.slice(-6) || "NEW"}
          </span>

          <span
            className={`text-[11px] px-2 py-0.5 rounded-md font-medium border shrink-0 ${priorityConfig[priority] || priorityConfig.MEDIUM}`}
          >
            {priority === 'HIGH' ? 'High' : priority === 'LOW' ? 'Low' : 'Medium'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity shrink-0">
          {isManagement && (
            <>
              <button 
                type="button"
                onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, description, priority, storyPoints, assignee, tags }); }}
                className="p-1.5 hover:bg-surface-container-low dark:hover:bg-[#1e2532] rounded-md text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                title="Sửa Story"
              >
                <span className="material-symbols-outlined text-[16px]">edit</span>
              </button>
              <button 
                type="button"
                onClick={(e) => { e.stopPropagation(); onDelete?.(id); }}
                className="p-1.5 hover:bg-error/10 rounded-md text-error transition-colors cursor-pointer"
                title="Xóa Story"
              >
                <span className="material-symbols-outlined text-[16px]">delete</span>
              </button>
            </>
          )}
          {onAddTask && (
            <button 
              type="button"
              onClick={(e) => { e.stopPropagation(); onAddTask(id, title); }}
              className="p-1.5 hover:bg-primary/10 rounded-md text-primary transition-colors cursor-pointer"
              title="Tạo Task mới"
            >
              <span className="material-symbols-outlined text-[16px]">add_task</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Title & Description */}
      <div
        className="cursor-pointer space-y-1"
        onClick={() => onEdit?.({ id, title, description, priority, storyPoints, assignee, tags, comments, attachments })}
      >
        <p className="font-semibold text-on-surface text-sm leading-snug break-words hover:text-primary transition-colors">
          {title}
        </p>
        {description && (
          <p className="text-xs text-on-surface-variant leading-relaxed line-clamp-2">
            {description}
          </p>
        )}
      </div>

      {tagList.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tagList.map((tag, index) => (
            <span
              key={index}
              className="inline-block px-2 py-0.5 text-[11px] font-medium bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant rounded-md border border-outline-variant/50 dark:border-[#2d3748]"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      {/* Row 3: Subtle meta links (Comments, Media, History, Poker) */}
      <div className="flex items-center justify-between gap-2 text-xs text-on-surface-variant">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="inline-flex items-center gap-1 hover:text-primary transition-colors cursor-pointer"
            title={`${comments.length} bình luận`}
            onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, description, priority, storyPoints, assignee, tags, comments, attachments, defaultTab: 'comments' }); }}
          >
            <span className="material-symbols-outlined text-[15px]">forum</span>
            <span className="tabular-nums">{comments.length}</span>
          </button>

          <button
            type="button"
            className={`inline-flex items-center gap-1 transition-colors cursor-pointer ${
              attachmentCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'hover:text-primary'
            }`}
            title={attachmentCount > 0 ? `${attachmentCount} tệp media đính kèm` : "Chưa có tệp media đính kèm"}
            onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, description, priority, storyPoints, assignee, tags, comments, attachments }); }}
          >
            <span className="material-symbols-outlined text-[15px]">
              {attachmentCount > 0 ? "perm_media" : "attach_file"}
            </span>
            <span className="tabular-nums">{attachmentCount}</span>
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-1 hover:text-primary transition-colors cursor-pointer"
            title="Xem Lịch sử hoạt động & thay đổi của Story"
            onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, description, priority, storyPoints, assignee, tags, comments, defaultTab: 'activity' }); }}
          >
            <span className="material-symbols-outlined text-[15px]">manage_history</span>
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handlePokerClick();
          }}
          disabled={isCreatingPoker}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:bg-primary/10 px-2 py-0.5 rounded-md border border-outline-variant/50 dark:border-[#2d3748] transition-colors cursor-pointer"
          title="Mở phòng Planning Poker cho Story này (Scrum Master)"
        >
          <span className="material-symbols-outlined text-[13px]">style</span>
          <span>{isCreatingPoker ? "..." : "Poker"}</span>
        </button>
      </div>

      {/* Row 4: Clean Footer - StatusSelect + Story Points left, Assignee right (always 1 line) */}
      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-outline-variant/40 dark:border-[#2d3748]">
        <div className="flex items-center gap-1.5 min-w-0">
          {onStatusChange && status && (
            <StatusSelect
              value={status}
              onChange={(nextStatus) => onStatusChange(id, nextStatus)}
            />
          )}

          <span
            className="px-2 py-1 rounded-md text-[11px] font-medium bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant border border-outline-variant/50 dark:border-[#2d3748] tabular-nums whitespace-nowrap"
            title="Story Points"
          >
            {storyPoints || 0} pts
          </span>
        </div>

        <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
          {assignee?.fullName ? (
            <div 
              className="w-7 h-7 rounded-full overflow-hidden bg-primary flex items-center justify-center text-on-primary font-bold text-xs shadow-xs"
              title={assignee.fullName}
            >
              {getAvatarUrl(assignee.avatar) ? (
                <img 
                  src={getAvatarUrl(assignee.avatar)} 
                  alt="Avatar" 
                  className="w-full h-full object-cover"
                />
              ) : (
                assignee.fullName.charAt(0).toUpperCase()
              )}
            </div>
          ) : isManagement ? (
            <div 
              className="w-7 h-7 rounded-full bg-surface-container-low dark:bg-[#1e2532] flex items-center justify-center cursor-pointer hover:bg-primary/15 hover:text-primary transition-colors text-on-surface-variant border border-dashed border-outline-variant/60 dark:border-[#2d3748]"
              title="Gán thành viên"
            >
              <span className="material-symbols-outlined text-[14px]">person_add</span>
            </div>
          ) : (
            <div className="w-7 h-7 rounded-full bg-surface-container-low dark:bg-[#1e2532] flex items-center justify-center text-on-surface-variant/60 border border-outline-variant/40 dark:border-[#2d3748]">
              <span className="material-symbols-outlined text-[14px]">person</span>
            </div>
          )}

          {isManagement && members && members.length > 0 && (
            <select
              value={assignee?.id || 'unassigned'}
              onChange={(e) => {
                const val = e.target.value === 'unassigned' ? null : e.target.value;
                onAssignId?.(id, val);
              }}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10 bg-surface-container-lowest dark:bg-[#1e2532] text-on-surface"
              title="Đổi người phụ trách"
            >
              <option value="unassigned" className="bg-white dark:bg-[#1e2532] text-slate-900 dark:text-slate-100">Chưa gán</option>
              {members.map(m => (
                <option key={m.user.id} value={m.user.id} className="bg-white dark:bg-[#1e2532] text-slate-900 dark:text-slate-100">
                  {m.user.fullName || m.user.email}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Modal mời vào phòng Poker */}
      <PokerInviteModal
        isOpen={isPokerModalOpen}
        onClose={() => setIsPokerModalOpen(false)}
        room={pokerRoom}
      />
    </div>
  );
}