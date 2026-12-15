import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getStoriesByProject, resolveFileUrl } from "../services/api";

const priorityConfig = {
  HIGH: {
    badge: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20",
    label: "High",
  },
  MEDIUM: {
    badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
    label: "Medium",
  },
  LOW: {
    badge: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20",
    label: "Low",
  },
};

export default function MyTasks({ projectId }) {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!projectId) return;
    const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
    setLoading(true);
    getStoriesByProject(projectId)
      .then((res) => {
        let myTasks = [];
        res.data.forEach((story) => {
          if (story.tasks) {
            story.tasks.forEach((task) => {
              if (task.assigneeId === currentUser.id && task.status !== "DONE") {
                myTasks.push({
                  id: task.id,
                  title: task.title,
                  priority: story.priority || "MEDIUM",
                  dueDate: task.dueDate,
                  avatar: `https://ui-avatars.com/api/?name=${currentUser.fullName}&background=random`
                });
              }
            });
          }
        });
        setTasks(myTasks.slice(0, 5));
        setLoading(false);
      })
      .catch((err) => {
        console.error("Lỗi lấy My Tasks:", err);
        setLoading(false);
      });
  }, [projectId]);

  return (
    <div className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-['Manrope'] font-bold text-sm text-on-surface">My Tasks</h3>
        <button onClick={() => navigate(`/projects/${projectId}/backlog`)} className="text-xs font-semibold text-primary hover:underline cursor-pointer">View all →</button>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-28 opacity-50">
          <div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-28 text-on-surface-variant">
          <span className="material-symbols-outlined text-2xl mb-1.5 opacity-40">task</span>
          <p className="text-xs">Bạn không có công việc nào đang chờ</p>
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => {
            const cfg = priorityConfig[task.priority] || priorityConfig.MEDIUM;
            return (
              <div
                key={task.id}
                onClick={() => navigate(`/projects/${projectId}/board`)}
                className="group cursor-pointer bg-surface-container-low/55 dark:bg-[#1e2532] px-3.5 py-2.5 rounded-lg border border-outline-variant/50 dark:border-[#2d3748] hover:border-primary/40 hover:bg-surface-container-low dark:hover:bg-[#252e3f] transition-colors"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="font-medium text-sm text-on-surface truncate group-hover:text-primary transition-colors">{task.title}</h4>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[11px] text-on-surface-variant flex items-center gap-1">
                        <span className="material-symbols-outlined text-[13px]">schedule</span>
                        {task.dueDate ? new Date(task.dueDate).toLocaleDateString('vi-VN') : 'No due date'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${cfg.badge}`}>
                      {cfg.label}
                    </span>
                    <img alt="Assignee" className="w-6 h-6 rounded-full object-cover border border-outline-variant/40" src={task.avatar} />
                  </div >
                </div >
              </div >
            );
          })}
        </div >
      )}
    </div >
  );
}
