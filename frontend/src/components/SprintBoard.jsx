// frontend/src/components/SprintBoard.jsx
import React, { useEffect, useState } from 'react';
import KanbanColumn from './KanbanColumn';

export default function SprintBoard({ 
  sprint, 
  stories = [], 
  members = [], 
  onUpdateStory, 
  onEditStory, 
  onUpdateTask, 
  onAssignTask, 
  onDeleteTask, 
  onAddTask, 
  userRole, 
  currentUser,
  projectId
}) {
  const resolvedProjectId = projectId || sprint?.projectId;
  const [liveAttachmentCounts, setLiveAttachmentCounts] = useState({});

  useEffect(() => {
    const handleAttachmentsChanged = (e) => {
      if (e.detail?.entityType === 'userStory' && e.detail?.entityId) {
        const nextCount = Array.isArray(e.detail.attachments) ? e.detail.attachments.length : 0;
        setLiveAttachmentCounts((prev) => ({ ...prev, [e.detail.entityId]: nextCount }));
      }
    };
    window.addEventListener('entity:attachments-changed', handleAttachmentsChanged);
    return () => window.removeEventListener('entity:attachments-changed', handleAttachmentsChanged);
  }, []);

  return (
    <div className="space-y-5">
      <h3 className="text-lg font-bold flex items-center gap-2.5 text-on-surface font-['Manrope']">
        <span className="material-symbols-outlined text-primary text-[20px]">rocket_launch</span>
        <span>{sprint.name}</span>
        <span className="text-xs font-medium text-on-surface-variant bg-surface-container-lowest dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] px-2.5 py-0.5 rounded-md tabular-nums">
          {stories.length} User Stories
        </span>
      </h3>

      {/* Header for Columns */}
      <div className="hidden md:grid grid-cols-[280px_1fr_1fr_1fr] gap-3.5 px-4 sticky top-14 bg-surface z-10 py-2.5 border-b border-outline-variant/60 dark:border-[#2d3748]">
        <div className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">User Story</div>
        <div className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider text-center">To Do</div>
        <div className="text-xs font-semibold text-primary uppercase tracking-wider text-center">In Progress</div>
        <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider text-center">Done</div>
      </div>

      <div className="space-y-4">
        {stories.map(story => (
          <div key={story.id} className="grid grid-cols-1 md:grid-cols-[280px_1fr_1fr_1fr] gap-3.5 bg-surface-container-lowest dark:bg-[#161b24] rounded-xl p-4 border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs">
            
            {/* Story Swimlane Side */}
            <div className="md:pr-4 md:border-r border-outline-variant/50 dark:border-[#2d3748] flex flex-col justify-start gap-2.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-mono font-medium bg-surface-container-low dark:bg-[#1e2532] border border-outline-variant/50 dark:border-[#2d3748] px-1.5 py-0.5 rounded text-on-surface-variant">
                  {story.id?.slice(-5)}
                </span>
                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                  story.priority === 'HIGH'
                    ? 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20'
                    : story.priority === 'LOW'
                    ? 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20'
                }`}>
                  {story.priority === 'HIGH' ? 'High' : story.priority === 'LOW' ? 'Low' : 'Medium'}
                </span>

                {/* Nút Thảo luận luôn hiển thị kèm số lượng bình luận */}
                <button 
                  onClick={() => onEditStory && onEditStory(story, 'comments')}
                  className="flex items-center gap-1 text-[11px] font-medium text-primary bg-primary/10 hover:bg-primary/15 px-2 py-0.5 rounded-md border border-primary/20 transition-colors cursor-pointer"
                  title="Xem và gửi bình luận thảo luận"
                >
                  <span className="material-symbols-outlined text-[13px]">forum</span>
                  <span>{story.comments?.length || 0}</span>
                </button>

                {/* Badge Media đính kèm */}
                {(() => {
                  const mediaCount =
                    liveAttachmentCounts[story.id] !== undefined
                      ? liveAttachmentCounts[story.id]
                      : (story.attachments?.length || 0);
                  return (
                    <button
                      onClick={() => onEditStory && onEditStory(story, 'comments')}
                      className={`flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                        mediaCount > 0
                          ? 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/20'
                          : 'text-on-surface-variant bg-surface-container-low dark:bg-[#1e2532] border-outline-variant/50 dark:border-[#2d3748] hover:border-primary/40'
                      }`}
                      title={mediaCount > 0 ? `${mediaCount} tệp media đính kèm` : 'Chưa có tệp media đính kèm'}
                    >
                      <span className="material-symbols-outlined text-[13px]">
                        {mediaCount > 0 ? 'perm_media' : 'attach_file'}
                      </span>
                      <span>{mediaCount}</span>
                    </button>
                  );
                })()}

                {/* Nút Lịch sử hoạt động (Activity Log) */}
                <button 
                  onClick={() => onEditStory && onEditStory(story, 'activity')}
                  className="flex items-center gap-1 text-[11px] font-medium text-on-surface-variant hover:text-primary bg-surface-container-low dark:bg-[#1e2532] px-2 py-0.5 rounded-md border border-outline-variant/50 dark:border-[#2d3748] hover:border-primary/40 transition-colors cursor-pointer"
                  title="Xem lịch sử thay đổi (Activity Log)"
                >
                  <span className="material-symbols-outlined text-[13px]">manage_history</span>
                  <span>Lịch sử</span>
                </button>
              </div>
              
              <div 
                className="cursor-pointer group/story"
                onClick={() => onEditStory && onEditStory(story)}
              >
                <h4 className="font-semibold text-sm text-on-surface leading-snug mb-1 group-hover/story:text-primary transition-colors break-words">
                  {story.title}
                </h4>
                {story.description && (
                  <p className="text-xs text-on-surface-variant line-clamp-2 leading-relaxed">
                    {story.description}
                  </p>
                )}
              </div>
              
              <button 
                onClick={() => onAddTask && onAddTask(story.id, story.title)}
                className="min-h-[34px] flex items-center gap-1.5 text-xs font-semibold text-primary hover:bg-primary/10 w-fit px-3 py-1.5 rounded-lg border border-primary/25 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">add_task</span>
                <span>Thêm task nhanh</span>
              </button>
            </div>

            {/* Task Columns (Cells in the Swimlane) */}
            <KanbanColumn
              title="To Do"
              columnId={`taskcolumn-${story.id}-TODO`}
              status="TODO"
              items={(story.tasks || []).filter(t => t.status === 'TODO')}
              itemType="task"
              members={members}
              onUpdateItem={onUpdateTask}
              onAssignTask={onAssignTask}
              onDeleteTask={onDeleteTask}
              userRole={userRole}
              currentUser={currentUser}
              projectId={resolvedProjectId}
            />
            <KanbanColumn
              title="In Progress"
              columnId={`taskcolumn-${story.id}-IN_PROGRESS`}
              status="IN_PROGRESS"
              items={(story.tasks || []).filter(t => t.status === 'IN_PROGRESS')}
              itemType="task"
              members={members}
              onUpdateItem={onUpdateTask}
              onAssignTask={onAssignTask}
              onDeleteTask={onDeleteTask}
              userRole={userRole}
              currentUser={currentUser}
              projectId={resolvedProjectId}
            />
            <KanbanColumn
              title="Done"
              columnId={`taskcolumn-${story.id}-DONE`}
              status="DONE"
              items={(story.tasks || []).filter(t => t.status === 'DONE')}
              itemType="task"
              members={members}
              onUpdateItem={onUpdateTask}
              onAssignTask={onAssignTask}
              onDeleteTask={onDeleteTask}
              userRole={userRole}
              currentUser={currentUser}
              projectId={resolvedProjectId}
            />
          </div>
        ))}

        {stories.length === 0 && (
          <div className="p-20 text-center border-2 border-dashed border-outline-variant/20 rounded-3xl text-on-surface-variant/50 italic bg-surface-container-low/30">
            Chưa có User Story nào trong Sprint này.
          </div>
        )}
      </div>
    </div>
  );
}
