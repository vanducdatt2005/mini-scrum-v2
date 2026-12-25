//frontend/src/components/TaskCard.jsx
import React, { useState, useRef, useEffect } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import CommentSection from './CommentSection';
import AttachmentSection from './AttachmentSection';
import ActivityLog from './ActivityLog';
import { useAuth } from '../context/AuthContext';
import { getAvatarUrl } from '../services/api';
import EditTaskModal from './EditTaskModal';
import StatusSelect from './ui/StatusSelect';

export function TaskCard({ 
  id, 
  title, 
  description, 
  status, 
  assignee, 
  assigneeId, 
  dueDate,
  estimateHours = null,
  totalHours = 0,
  version = 1,
  members = [], 
  userRole = 'MEMBER',
  currentUser: propCurrentUser,
  onUpdate, 
  onDelete, 
  onAssign,
  projectId
}) {
  const { user: authUser } = useAuth();
  const currentUser = propCurrentUser || authUser || (() => {
    try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
  })();

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  const [activeTab, setActiveTab] = useState(null);
  const [showComments, setShowComments] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [displayTotalHours, setDisplayTotalHours] = useState(totalHours || 0);
  const dateInputRef = useRef(null);

  useEffect(() => {
    setDisplayTotalHours(totalHours || 0);
  }, [totalHours]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const cleanId = id.replace('task-', '');

  const isManagement = userRole === 'PO' || userRole === 'SM';

  const handleAssigneeChange = (e) => {
    if (!isManagement) return;
    const newAssigneeId = e.target.value === 'unassigned' ? null : e.target.value;
    onUpdate({ assigneeId: newAssigneeId, version: version ?? 1 });
  };

  const handleDateChange = (e) => {
    onUpdate({ dueDate: e.target.value || null, version: version ?? 1 });
  };

  const isOverdue = dueDate && new Date(dueDate) < new Date(new Date().setHours(0,0,0,0)) && status !== 'DONE';
  const canEditDeadline = true; // Cho phép tất cả thành viên đổi hạn chót (khớp với quyền tạo)

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className={`p-3 bg-surface-container-lowest dark:bg-[#1e2532] rounded-lg border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs hover:border-primary/40 transition-colors group touch-none
        ${isDragging ? 'z-50 ring-2 ring-primary/30' : ''}`}
    >
      {/* Drag Handle */}
      <div 
        {...listeners}
        className="flex justify-center mb-1 cursor-grab active:cursor-grabbing text-outline-variant/30 hover:text-primary transition-colors"
      >
        <span className="material-symbols-outlined text-[20px] leading-none">drag_indicator</span>
      </div>

      <div className="flex justify-between items-start gap-2 mb-1">
        <h5 
          className="text-xs font-bold text-on-surface line-clamp-2 leading-tight cursor-pointer hover:text-primary transition-colors"
          onClick={(e) => { e.stopPropagation(); setIsEditModalOpen(true); }}
          title="Nhấp để chỉnh sửa task"
        >
          {title}
        </h5>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); setIsEditModalOpen(true); }}
            className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1.5 hover:bg-primary/10 text-primary rounded transition-opacity cursor-pointer"
            title="Chỉnh sửa task"
          >
            <span className="material-symbols-outlined text-[15px]">edit</span>
          </button>
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(cleanId); }}
              className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1.5 hover:bg-error/10 text-error rounded transition-opacity cursor-pointer"
              title="Xóa task"
            >
              <span className="material-symbols-outlined text-[15px]">delete</span>
            </button>
          )}
        </div>
      </div>
      
      {description && (
        <p className="text-[10px] text-on-surface-variant/70 line-clamp-2 leading-normal">
          {description}
        </p>
      )}

      {/* Deadline display */}
      <div className="mt-2 flex items-center gap-1.5 px-0.5 min-h-[28px]">
        {(dueDate || canEditDeadline) && (
          <div 
            onClick={() => {
              if (canEditDeadline && dateInputRef.current) {
                try {
                  if (dateInputRef.current.showPicker) {
                    dateInputRef.current.showPicker();
                  } else {
                    dateInputRef.current.focus();
                    dateInputRef.current.click();
                  }
                } catch (err) {
                  dateInputRef.current.focus();
                  dateInputRef.current.click();
                }
              }
            }}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all relative group/deadline
              ${isOverdue 
                ? 'bg-error/10 text-error border-error/20' 
                : dueDate 
                  ? 'bg-primary/5 text-primary border-primary/10' 
                  : 'text-outline-variant border-dashed border-outline-variant/30 opacity-0 group-hover:opacity-100 hover:bg-primary/5 hover:text-primary hover:border-primary/30'
              } cursor-pointer hover:bg-primary/10`}
          >
            <span className="material-symbols-outlined text-[14px]">
              {isOverdue ? 'event_busy' : 'calendar_today'}
            </span>
            <span>{dueDate ? new Date(dueDate).toLocaleDateString('vi-VN') : 'Đặt hạn chót'}</span>
            
            {canEditDeadline && (
              <>
                <span className="material-symbols-outlined text-[12px] opacity-40 group-hover/deadline:opacity-100 transition-opacity ml-1">edit</span>
                <input
                  ref={dateInputRef}
                  type="date"
                  className="absolute inset-0 opacity-0 pointer-events-none w-full h-full"
                  value={dueDate ? new Date(dueDate).toISOString().split('T')[0] : ''}
                  onChange={handleDateChange}
                />
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 flex justify-between items-center border-t border-outline-variant/10 pt-2 gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <StatusSelect
            value={status || 'TODO'}
            onChange={(nextStatus) => onUpdate({ status: nextStatus, version: version ?? 1 })}
          />
          {displayTotalHours > 0 && (
            <span
              data-testid="task-logged-hours-badge"
              className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 border border-emerald-500/20"
            >
              Đã log: {displayTotalHours}h
            </span>
          )}
        </div>
        
        <div 
          className="relative group/assignee"
          onClick={(e) => e.stopPropagation()}
        >
          {assignee ? (
            <div 
              className="w-6 h-6 rounded-full overflow-hidden bg-primary text-on-primary flex items-center justify-center text-[10px] font-bold shadow-sm border border-primary/20"
              title={assignee.fullName || assignee.email}
            >
              {getAvatarUrl(assignee.avatar) ? (
                <img 
                  src={getAvatarUrl(assignee.avatar)} 
                  alt="Avatar" 
                  className="w-full h-full object-cover"
                />
              ) : (
                (assignee.fullName || assignee.email || '?').charAt(0).toUpperCase()
              )}
            </div>
          ) : (
            <div 
              className={`w-6 h-6 rounded-full bg-surface-container flex items-center justify-center text-outline border border-dashed border-outline-variant/30 ${
                isManagement ? 'hover:bg-primary/10 hover:text-primary cursor-pointer' : 'opacity-40 cursor-not-allowed'
              } transition-colors`}
              title={isManagement ? "Gán người phụ trách" : "Chỉ PO/SM mới có quyền gán Task"}
            >
               <span className="material-symbols-outlined text-[12px]">person_add</span>
            </div>
          )}

          {isManagement && members.length > 0 && (
            <select
              value={assigneeId || 'unassigned'}
              onChange={handleAssigneeChange}
              onPointerDown={(e) => e.stopPropagation()}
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

      {/* ==================== COMMENTS & ACTIVITY LOG ==================== */}
      <div className="mt-2.5 pt-2.5 border-t border-outline-variant/40 dark:border-[#2d3748]">
        <div className="flex items-center gap-1.5 w-full">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveTab(activeTab === 'comments' ? null : 'comments');
            }}
            className={`flex-1 min-w-0 flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-medium transition-colors rounded-lg border whitespace-nowrap cursor-pointer ${
              activeTab === 'comments'
                ? 'bg-primary/10 text-primary border-primary/25 font-semibold'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low dark:hover:bg-[#252e3f] border-transparent'
            }`}
          >
            <span className="material-symbols-outlined text-[14px] shrink-0">chat</span>
            <span className="truncate">{activeTab === 'comments' ? 'Ẩn' : 'Bình luận'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveTab(activeTab === 'activity' ? null : 'activity');
            }}
            className={`flex-1 min-w-0 flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-medium transition-colors rounded-lg border whitespace-nowrap cursor-pointer ${
              activeTab === 'activity'
                ? 'bg-primary/10 text-primary border-primary/25 font-semibold'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low dark:hover:bg-[#252e3f] border-transparent'
            }`}
          >
            <span className="material-symbols-outlined text-[14px] shrink-0">manage_history</span>
            <span className="truncate">{activeTab === 'activity' ? 'Ẩn' : 'Lịch sử'}</span>
          </button>
        </div>

        {activeTab === 'comments' && (
          <div className="animate-in fade-in duration-200 mt-2">
            <CommentSection
              entityId={cleanId}
              entityType="task"
              projectId={projectId}
              currentUser={currentUser}
            />
            <AttachmentSection entityId={cleanId} entityType="task" />
          </div>
        )}

        {activeTab === 'activity' && (
          <div className="animate-in fade-in duration-200 mt-2 p-2 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200/60 dark:border-slate-800">
            <ActivityLog entityType="TASK" entityId={cleanId} />
          </div>
        )}
      </div>

      <EditTaskModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        task={{
          id: cleanId,
          title,
          description,
          status,
          assignee,
          assigneeId,
          dueDate,
          estimateHours,
          totalHours: displayTotalHours,
          version: version ?? 1
        }}
        members={members}
        onWorkLogSuccess={(newTotal) => setDisplayTotalHours(newTotal)}
        onSaveSuccess={(updated) => {
          if (onUpdate) onUpdate(updated);
        }}
      />
    </div>
  );
}
