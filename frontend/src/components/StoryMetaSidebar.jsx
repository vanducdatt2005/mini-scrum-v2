import React from 'react';
import { Badge, Button, Select } from './ui/Primitives';

const PRIORITY_BADGE = {
  HIGH: { variant: 'danger', label: 'High' },
  MEDIUM: { variant: 'warning', label: 'Medium' },
  LOW: { variant: 'neutral', label: 'Low' },
};

export default function StoryMetaSidebar({
  status = "TODO",
  assignee = "Chưa gán",
  storyPoints = 8,
  priority = "MEDIUM",
  created = "Mới tạo",
  updated = "Mới nhất",
  sprintProgress = 0,
  onStatusChange,
  // US-033: Props cho Planning Poker
  onOpenPoker,
  isCreatingPoker = false,
  activePokerRoom = null,
}) {
  const priorityInfo = PRIORITY_BADGE[(priority || 'MEDIUM').toUpperCase()] || PRIORITY_BADGE.MEDIUM;

  return (
    <div className="w-full lg:w-80 bg-surface-container-low/40 dark:bg-[#161b24] p-5 md:p-6 flex flex-col gap-5 border-t lg:border-t-0 lg:border-l border-outline-variant/60 dark:border-[#2d3748] shrink-0">
      {/* NÚT MỞ PHÒNG POKER CHO USER STORY (US-033: AC1) */}
      <div className="bg-surface-container-lowest dark:bg-[#1e2532] p-4 rounded-xl border border-outline-variant/60 dark:border-[#2d3748] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
            Ước tính Story Points
          </span>
          {activePokerRoom && (
            <Badge variant="success">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Đang mở
            </Badge>
          )}
        </div>

        <Button
          variant="primary"
          size="sm"
          icon="style"
          loading={isCreatingPoker}
          onClick={onOpenPoker}
          className="w-full"
        >
          {isCreatingPoker
            ? "Đang tạo phòng..."
            : activePokerRoom
            ? "Vào phòng Poker"
            : "Mở Poker (Scrum Master)"}
        </Button>

        {activePokerRoom && (
          <div className="text-xs text-center text-on-surface-variant font-mono">
            Mã phòng: <span className="font-semibold text-primary">{activePokerRoom.roomCode}</span>
          </div>
        )}
      </div>

      {/* Status */}
      <Select
        label="Trạng thái"
        value={status}
        onChange={(e) => onStatusChange && onStatusChange(e.target.value)}
      >
        <option value="TODO">To Do</option>
        <option value="IN_PROGRESS">In Progress</option>
        <option value="DONE">Done</option>
        <option value="REJECTED">Rejected</option>
      </Select>

      {/* Details Grid */}
      <div className="space-y-3.5 pt-2 border-t border-outline-variant/40 dark:border-[#2d3748]">
        {/* Assignee */}
        <div className="flex justify-between items-center gap-2">
          <span className="text-xs font-medium text-on-surface-variant flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]">person</span>
            Assignee
          </span>
          <div className="flex items-center gap-2 bg-surface-container-lowest dark:bg-[#1e2532] px-2.5 py-1 rounded-md border border-outline-variant/50 dark:border-[#2d3748]">
            <span className="w-5 h-5 rounded-full bg-primary/15 text-primary flex items-center justify-center text-[10px] font-bold">
              {assignee ? assignee.charAt(0).toUpperCase() : "?"}
            </span>
            <span className="text-xs font-semibold text-on-surface">{assignee}</span>
          </div>
        </div>

        {/* Story Points */}
        <div className="flex justify-between items-center gap-2">
          <span className="text-xs font-medium text-on-surface-variant flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]">speed</span>
            Story Points
          </span>
          <Badge variant="neutral" className="tabular-nums">
            {storyPoints !== null && storyPoints !== undefined ? `${storyPoints} SP` : 'Chưa gán'}
          </Badge>
        </div>

        {/* Priority */}
        <div className="flex justify-between items-center gap-2">
          <span className="text-xs font-medium text-on-surface-variant flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]">flag</span>
            Priority
          </span>
          <Badge variant={priorityInfo.variant}>{priorityInfo.label}</Badge>
        </div>
      </div>

      {/* Dates */}
      <div className="pt-3.5 border-t border-outline-variant/40 dark:border-[#2d3748] grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-medium text-on-surface-variant">Created</span>
          <span className="text-xs text-on-surface font-medium tabular-nums">{created}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-medium text-on-surface-variant">Updated</span>
          <span className="text-xs text-on-surface font-medium tabular-nums">{updated}</span>
        </div>
      </div>

      {/* Sprint Progress */}
      <div className="mt-auto pt-3.5 border-t border-outline-variant/40 dark:border-[#2d3748]">
        <div className="flex justify-between items-end mb-2">
          <span className="text-[11px] font-medium text-on-surface-variant">Sprint Progress</span>
          <span className="text-xs font-bold text-primary tabular-nums">{sprintProgress}%</span>
        </div>
        <div className="w-full h-1.5 bg-surface-container-low dark:bg-[#1e2532] rounded-full overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-500"
            style={{ width: `${sprintProgress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
