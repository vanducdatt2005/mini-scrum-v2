import React, { useState } from 'react';
import CommentSection from './CommentSection';
import AttachmentSection from './AttachmentSection';
import ActivityLog from './ActivityLog';
import { useAuth } from '../context/AuthContext';

export default function StoryContent({ story }) {
  const { user: currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState('comments'); // 'comments' | 'activity'

  return (
    <div className="flex-1 flex flex-col bg-surface-container-lowest min-w-0">
      {/* Scrollable body */}
      <div className="flex-1 p-4 sm:p-6 space-y-6 min-w-0">
        {/* Title & Description */}
        <section>
          <h1 className="font-['Manrope'] font-bold text-xl md:text-2xl text-on-surface leading-snug mb-3 break-words">
            {story.title}
          </h1>
          <div className="text-on-surface-variant font-['Inter'] leading-relaxed text-sm bg-surface-container-low/60 dark:bg-[#1e2532] p-4 rounded-lg border border-outline-variant/50 dark:border-[#2d3748] break-words">
            <p className="whitespace-pre-wrap">
              {story.description || "Không có mô tả chi tiết."}
            </p>
          </div>
        </section>

        {/* Attachments */}
        <section>
          <AttachmentSection entityId={story.id} entityType="userStory" />
        </section>

        {/* Tab Switcher: Comments vs Activity Log */}
        <section className="pt-1">
          <div className="flex items-center gap-4 border-b border-outline-variant/60 dark:border-[#2d3748] mb-4">
            <button
              type="button"
              onClick={() => setActiveTab('comments')}
              className={`min-h-[40px] flex items-center gap-2 pb-2.5 px-1 text-xs md:text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                activeTab === 'comments'
                  ? 'border-primary text-on-surface font-semibold'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">forum</span>
              <span>Thảo luận &amp; Bình luận</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('activity')}
              className={`min-h-[40px] flex items-center gap-2 pb-2.5 px-1 text-xs md:text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                activeTab === 'activity'
                  ? 'border-primary text-on-surface font-semibold'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">manage_history</span>
              <span>Lịch sử thay đổi</span>
            </button>
          </div>

          {activeTab === 'comments' ? (
            <CommentSection 
              entityId={story.id} 
              entityType="story" 
              projectId={story.projectId}
              currentUser={currentUser}
            />
          ) : (
            <div className="bg-surface-container-low/50 dark:bg-[#1e2532] p-4 rounded-xl border border-outline-variant/50 dark:border-[#2d3748]">
              <ActivityLog entityType="USER_STORY" entityId={story.id} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
