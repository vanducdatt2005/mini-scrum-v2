// frontend/src/components/KanbanColumn.jsx
import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { SortableUserStoryCard } from './SortableUserStoryCard';
import { TaskCard } from './TaskCard';

export default function KanbanColumn({
  title,
  status,
  items = [],
  sprintId,
  onUpdateItem,
  projectId,
  itemType = 'story', // 'story' or 'task'
  columnId,           // Optional custom ID for swimlanes
  onAssign,
  onAssignId,
  onEdit,
  onDelete,
  userRole = 'MEMBER',
  members = [],
  onAssignTask,
  onDeleteTask,
  currentUser,        // ← THÊM DÒNG NÀY (bắt buộc cho CommentSection)
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: columnId || `column-${status}`,
  });

  return (
    <div
      ref={setNodeRef}
      className={`bg-surface-container-low/75 dark:bg-[#11161f] rounded-xl p-3 ${itemType === 'task' ? 'min-h-[140px]' : 'min-h-[200px] md:min-h-[480px]'} border border-outline-variant/60 dark:border-[#2d3748] flex flex-col transition-colors
        ${isOver ? 'ring-2 ring-primary/40 bg-primary/5' : ''}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3 px-1">
        <div className="flex items-center gap-2">
          {title && <h4 className="font-semibold text-xs md:text-sm text-on-surface">{title}</h4>}
          <span className="text-xs bg-surface-container-lowest dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] px-2 py-0.5 rounded-md text-on-surface-variant font-semibold tabular-nums">
            {items.length}
          </span>
        </div>
      </div>

      {/* Vùng sortable */}
      <SortableContext
        items={items.map(item => itemType === 'task' ? `task-${item.id}` : item.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-3 flex-1">
          {items.map((item) => (
            itemType === 'story' ? (
              <SortableUserStoryCard
                key={item.id}
                id={item.id}
                {...item}
                variant="sprint"
                userRole={userRole}
                onAssign={onAssign}
                onAssignId={onAssignId}
                onEdit={onEdit}
                onDelete={onDelete}
                onMove={onUpdateItem}
                onStatusChange={onUpdateItem}
                members={members}
              />
            ) : (
              <TaskCard
                key={item.id}
                {...item}
                id={`task-${item.id}`}
                members={members}
                userRole={userRole}
                projectId={projectId}
                currentUser={currentUser}          // ← THÊM DÒNG NÀY (quan trọng nhất)
                onUpdate={(data) => onUpdateItem(item.id, data)}
                onDelete={() => onDeleteTask && onDeleteTask(item.id)}
                onAssign={() => onAssignTask && onAssignTask(item.id)}
              />
            )
          ))}

          {items.length === 0 && (
            <div className="h-16 flex items-center justify-center border-2 border-dashed border-outline-variant/20 rounded-xl text-on-surface-variant/50 text-[10px] italic">
              Trống
            </div>
          )}
        </div>
      </SortableContext>
    </div>
  );
}