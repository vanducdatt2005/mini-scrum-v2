import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import useSocket from "../hooks/useSocket";
import useBoardReconciliation from "../hooks/useBoardReconciliation";
import { sanitizeStoriesTree, deduplicateById } from "../utils/boardReconciliation";
import MainLayout from "../components/MainLayout";
import BoardTopBar from "../components/BoardTopBar";
import KanbanColumn from "../components/KanbanColumn";
import api, { getStoriesByProject, updateUserStory } from "../services/api";
import CreateStoryModal from "../components/CreateStoryModal";
import CompleteSprintModal from "../components/CompleteSprintModal";
import { Button } from "../components/ui/Primitives";
import toast from 'react-hot-toast';
import { useDialog } from "../context/DialogContext";
import useOptimisticUpdate from "../hooks/useOptimisticUpdate";

import { 
  DndContext, 
  closestCorners, 
  PointerSensor, 
  MouseSensor, 
  TouchSensor, 
  useSensor, 
  useSensors 
} from '@dnd-kit/core';

export default function BoardPage() {
  const { projectId, taskId } = useParams();
  const [stories, setStories] = useState([]);
  const [activeSprint, setActiveSprint] = useState(null);
  const [plannedSprints, setPlannedSprints] = useState([]);
  const [isCompleteSprintModalOpen, setIsCompleteSprintModalOpen] = useState(false);
  const [members, setMembers] = useState([]);
  const [userRole, setUserRole] = useState("MEMBER");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStory, setEditingStory] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mobileActiveCol, setMobileActiveCol] = useState('TODO');
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const { confirm, prompt } = useDialog();
  const { optimisticUpdate, invalidateBySocket } = useOptimisticUpdate(setStories, stories);

  // Cấu hình Sensors cho Drag & Drop
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 10 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 300, tolerance: 10 },
    }),
    useSensor(PointerSensor, {
      activationConstraint: { distance: 10 },
    })
  );

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id;
    const overId = over.id;

    let newStatus = null;
    if (overId.startsWith('column-')) {
      newStatus = overId.replace('column-', '');
    } else {
      const overStory = stories.find(s => s.id === overId);
      if (overStory) newStatus = overStory.status;
    }

    if (!newStatus) return;
    const story = stories.find(s => s.id === activeId);
    if (!story || story.status === newStatus) return;

    // US-64: Optimistic Update with rollback
    await optimisticUpdate({
      itemId: activeId,
      patchFn: prev => deduplicateById(prev.map(s => s.id === activeId ? { ...s, status: newStatus } : s)),
      apiCall: () => updateUserStory(activeId, { status: newStatus }),
    });
  };

  useEffect(() => {
    if (!projectId) {
      api.get("/project").then((res) => {
        if (res.data && res.data.length > 0) {
          navigate(`/projects/${res.data[0].id}/board`, { replace: true });
        } else {
          navigate("/dashboard");
        }
      }).catch(() => navigate("/login"));
    }
  }, [navigate, projectId]);

  useEffect(() => {
    if (projectId) {
      loadStories();
      api.get(`/project/${projectId}/role`).then(res => setUserRole(res.data.role));
    }
  }, [projectId]);

  // Tự động focus/highlight Task khi navigate từ Notification (AC2, AC3)
  useEffect(() => {
    if (taskId) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`task-${taskId}`) || document.getElementById(taskId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('ring-4', 'ring-primary', 'transition-all');
          setTimeout(() => {
            el.classList.remove('ring-4', 'ring-primary');
          }, 3500);
        }
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [taskId, stories]);

  const loadStories = async () => {
    try {
      const [storiesRes, sprintsRes, membersRes] = await Promise.all([
        getStoriesByProject(projectId),
        api.get(`/project/${projectId}/sprints`),
        api.get(`/project/${projectId}/members`)
      ]);
      setMembers(Array.isArray(membersRes.data) ? membersRes.data : []);
      
      const active = (Array.isArray(sprintsRes.data) ? sprintsRes.data : [])
                      .find(s => s.status === 'ACTIVE');
      setActiveSprint(active);
      setPlannedSprints((Array.isArray(sprintsRes.data) ? sprintsRes.data : [])
                      .filter(s => s.status === 'PLANNED'));

      if (active) {
        const raw = Array.isArray(storiesRes.data) ? storiesRes.data.filter(s => s.sprintId === active.id) : [];
        setStories(sanitizeStoriesTree(raw));
      } else {
        setStories([]);
      }
    } catch (err) {
      console.error("Lỗi khi tải bảng Kanban:", err);
    }
  };

  const { isSyncing, syncStatus, performReconciliation } = useBoardReconciliation({
    projectId,
    stories,
    setStories,
    onReloadFull: loadStories,
    onSocketItemUpdate: invalidateBySocket,
  });

  const handleStatusUpdate = async (storyId, newStatus) => {
    await optimisticUpdate({
      itemId: storyId,
      patchFn: prev => deduplicateById(prev.map(s => s.id === storyId ? { ...s, status: newStatus } : s)),
      apiCall: () => updateUserStory(storyId, { status: newStatus }),
    });
  };

  const handleEditStory = (story, tab) => {
    setEditingStory(tab ? { ...story, defaultTab: tab } : story);
    setIsModalOpen(true);
  };

  const handleDeleteStory = async (storyId) => {
    if (!(await confirm({ title: 'Xóa User Story', message: 'Bạn có chắc chắn muốn xóa User Story này?', confirmText: 'Xóa' }))) return;
    try {
      await api.delete(`/userstory/${storyId}`);
      loadStories();
    } catch (e) {
      toast.error(e.response?.data?.error || "Lỗi khi xóa!");
    }
  };

  const handleModalSubmit = async (formData) => {
    setIsSubmitting(true);
    try {
      if (editingStory) {
        // US-64: Optimistic edit
        const success = await optimisticUpdate({
          itemId: editingStory.id,
          patchFn: prev => prev.map(s => s.id === editingStory.id ? { ...s, ...formData } : s),
          apiCall: () => api.patch(`/userstory/${editingStory.id}`, formData),
        });
        if (success) {
          setIsModalOpen(false);
          setEditingStory(null);
        }
      } else {
        await api.post('/userstory', { ...formData, projectId, status: "TODO" });
        await loadStories();
        setIsModalOpen(false);
        setEditingStory(null);
      }
    } catch (e) {
      toast.error(e.response?.data?.error || "Lỗi xử lý user story!");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAssign = async (storyId) => {
    const email = await prompt({
      title: 'Gán người phụ trách',
      label: 'Email thành viên',
      placeholder: 'VD: admin@miniscrum.com',
      confirmText: 'Gán',
    });
    if (!email) return;
    try {
      await api.patch(`/userstory/${storyId}/assign`, { email });
      loadStories();
    } catch (e) {
      toast.error(e.response?.data?.error || "Lỗi assign. Kiểm tra lại email.");
    }
  };

  const handleAssignById = async (storyId, assigneeId) => {
    const member = members.find(m => (m.user?.id || m.userId) === assigneeId);
    // US-64: Optimistic assign
    await optimisticUpdate({
      itemId: storyId,
      patchFn: prev => prev.map(s => s.id === storyId ? {
        ...s,
        assigneeId,
        assignee: member?.user || s.assignee,
      } : s),
      apiCall: () => updateUserStory(storyId, { assigneeId }),
    });
  };

  const prepareCards = (statusMatches) => {
    return stories.filter(s => s.status === statusMatches).map(s => ({
      ...s,
      attachments: 0,
      avatars: s.assignee?.fullName ? [s.assignee.fullName] : [],
      progress: statusMatches === 'IN_PROGRESS' ? 50 : undefined
    }));
  };

  const todoCards = prepareCards('TODO');
  const inProgressCards = prepareCards('IN_PROGRESS');
  const doneCards = prepareCards('DONE');
  const rejectedCards = prepareCards('REJECTED'); // Thêm dòng này

  const calculateTimeRemaining = () => {
    if (!activeSprint) return "Chưa bắt đầu Sprint";
    if (!activeSprint.endDate) return "Không giới hạn thời gian";
    const end = new Date(activeSprint.endDate);
    const now = new Date();
    const diff = end - now;
    if (diff <= 0) return "Sprint đã quá hạn";
    
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    
    if (days > 0) {
      return `${days} ngày ${hours} giờ còn lại`;
    }
    return `${hours} giờ còn lại`;
  };

  return (
    <MainLayout 
      activePage="Board"
      header={
        <BoardTopBar 
          projectId={projectId} 
          timeRemaining={calculateTimeRemaining()} 
          onCreateStory={() => { setEditingStory(null); setIsModalOpen(true); }}
          userRole={userRole}
          hasActiveSprint={!!activeSprint}
          isSyncing={isSyncing}
          syncStatus={syncStatus}
        />
      }
      projectId={projectId}
    >
      <div className="h-full">
        {activeSprint ? (
          <>
            <div className="mb-3 md:mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <div className="px-2.5 py-1 bg-primary/10 border border-primary/20 rounded-md flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                  <span className="text-xs font-semibold text-primary truncate">{activeSprint.name}</span>
                </div>
                {activeSprint.endDate && (
                  <div className="text-xs text-on-surface-variant font-medium flex items-center gap-1">
                    <span className="material-symbols-outlined text-[15px]">calendar_month</span>
                    <span>{new Date(activeSprint.endDate).toLocaleDateString('vi-VN')}</span>
                  </div>
                )}
              </div>
              {(userRole === 'SM' || userRole === 'PO') && (
                <Button
                  variant="success"
                  size="sm"
                  icon="task_alt"
                  onClick={() => setIsCompleteSprintModalOpen(true)}
                  className="shrink-0"
                >
                  Kết thúc Sprint
                </Button>
              )}
            </div>

            {/* Desktop 4-KPI Summary Strip matching Linear/Modern Jira Board */}
            {(() => {
              const totalPoints = stories.reduce((sum, s) => sum + (Number(s.storyPoints) || 0), 0);
              const donePoints = doneCards.reduce((sum, s) => sum + (Number(s.storyPoints) || 0), 0);
              return (
                <div className="hidden md:grid md:grid-cols-4 gap-3.5 mb-5">
                  <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 shadow-2xs">
                    <p className="text-xs font-medium text-on-surface-variant">Sprint Points</p>
                    <p className="text-2xl font-bold text-on-surface tabular-nums mt-1">{totalPoints} pts</p>
                    <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">{donePoints} done / {Math.max(0, totalPoints - donePoints)} remaining</p>
                  </div>
                  <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 shadow-2xs">
                    <p className="text-xs font-medium text-on-surface-variant">In Progress</p>
                    <p className="text-2xl font-bold text-on-surface tabular-nums mt-1">{inProgressCards.length} stories</p>
                    <p className="text-xs text-on-surface-variant mt-0.5">Đang thực hiện</p>
                  </div>
                  <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 shadow-2xs">
                    <p className="text-xs font-medium text-on-surface-variant">Completed</p>
                    <p className="text-2xl font-bold text-on-surface tabular-nums mt-1">{doneCards.length} stories</p>
                    <p className="text-xs text-on-surface-variant mt-0.5">Đã hoàn thành</p>
                  </div>
                  <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 shadow-2xs">
                    <p className="text-xs font-medium text-on-surface-variant">To Do</p>
                    <p className="text-2xl font-bold text-on-surface tabular-nums mt-1">{todoCards.length} stories</p>
                    <p className="text-xs text-on-surface-variant mt-0.5">Chờ xử lý</p>
                  </div>
                </div>
              );
            })()}

            {/* Mobile Underline Column Tabs (theo Mobile Mockup) */}
            <div className="flex md:hidden border-b border-outline-variant/60 dark:border-[#2d3748] overflow-x-auto mb-3 hide-scrollbar">
              {[
                { key: 'TODO', label: 'To Do', count: todoCards.length },
                { key: 'IN_PROGRESS', label: 'In Progress', count: inProgressCards.length },
                { key: 'DONE', label: 'Done', count: doneCards.length },
                { key: 'REJECTED', label: 'Rejected', count: rejectedCards.length },
              ].map((col) => (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => setMobileActiveCol(col.key)}
                  className={`flex-1 min-h-[40px] px-2.5 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                    mobileActiveCol === col.key
                      ? 'border-primary text-on-surface font-semibold'
                      : 'border-transparent text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {col.label} ({col.count})
                </button>
              ))}
            </div>
            
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragEnd={handleDragEnd}
            >
              <div className="pb-6">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-start">
                  <div id="board-col-TODO" className={mobileActiveCol === 'TODO' ? 'block' : 'hidden md:block'}>
                    <KanbanColumn title="To Do" status="TODO" items={todoCards} projectId={projectId} onUpdateItem={handleStatusUpdate} onAssign={handleAssign} onAssignId={handleAssignById} onEdit={handleEditStory} onDelete={handleDeleteStory} userRole={userRole} members={members} />
                  </div>
                  <div id="board-col-IN_PROGRESS" className={mobileActiveCol === 'IN_PROGRESS' ? 'block' : 'hidden md:block'}>
                    <KanbanColumn title="In Progress" status="IN_PROGRESS" items={inProgressCards} projectId={projectId} onUpdateItem={handleStatusUpdate} onAssign={handleAssign} onAssignId={handleAssignById} onEdit={handleEditStory} onDelete={handleDeleteStory} userRole={userRole} members={members} />
                  </div>
                  <div id="board-col-DONE" className={mobileActiveCol === 'DONE' ? 'block' : 'hidden md:block'}>
                    <KanbanColumn title="Done" status="DONE" items={doneCards} projectId={projectId} onUpdateItem={handleStatusUpdate} onAssign={handleAssign} onAssignId={handleAssignById} onEdit={handleEditStory} onDelete={handleDeleteStory} userRole={userRole} members={members} />
                  </div>
                  <div id="board-col-REJECTED" className={mobileActiveCol === 'REJECTED' ? 'block' : 'hidden md:block'}>
                    <KanbanColumn title="Rejected" status="REJECTED" items={rejectedCards} projectId={projectId} onUpdateItem={handleStatusUpdate} onAssign={handleAssign} onAssignId={handleAssignById} onEdit={handleEditStory} onDelete={handleDeleteStory} userRole={userRole} members={members} />
                  </div>
                </div>
              </div>
            </DndContext>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-[60vh] text-center">
            <div className="w-20 h-20 bg-surface-container rounded-xl flex items-center justify-center text-on-surface-variant/30 mb-5 border border-dashed border-outline-variant/30">
              <span className="material-symbols-outlined text-4xl">view_kanban</span>
            </div>
            <h2 className="text-xl font-bold text-on-surface mb-2 tracking-tight">Chưa có Sprint nào đang hoạt động</h2>
            <p className="text-on-surface-variant text-sm max-w-md mx-auto mb-6">
              Vào mục <span className="text-primary font-semibold">Backlog</span> để lập kế hoạch và bắt đầu một Sprint mới để kích hoạt bảng Kanban.
            </p>
            <Button
              size="lg"
              icon="inventory_2"
              onClick={() => navigate(`/projects/${projectId}/backlog`)}
            >
              Đi tới Backlog
            </Button>
          </div>
        )}
      </div>

      <CreateStoryModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onSubmit={handleModalSubmit}
        loading={isSubmitting}
        initialData={editingStory}
        currentUser={currentUser}
        projectId={projectId}
        userRole={userRole}
      />

      <CompleteSprintModal 
        isOpen={isCompleteSprintModalOpen}
        onClose={() => setIsCompleteSprintModalOpen(false)}
        sprint={activeSprint}
        stories={stories}
        plannedSprints={plannedSprints}
        onCompleted={loadStories}
      />
    </MainLayout>
  );
}
