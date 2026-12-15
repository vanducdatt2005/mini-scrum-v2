//frontend/src/components/KanbanCard.jsx
import StatusSelect from "./ui/StatusSelect";

const priorityConfig = {
  HIGH: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20",
  MEDIUM: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
  LOW: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20",
};

/**
 * @param {Object}   props
 * @param {string}   props.id          - "US-001"
 * @param {string}   props.title
 * @param {"HIGH"|"MEDIUM"|"LOW"} props.priority
 * @param {number}   props.attachments
 * @param {string[]} [props.avatars]   - array of avatar URLs
 * @param {number}   [props.progress]  - 0-100, show progress bar if set
 * @param {boolean}  [props.done]      - done column styling
 */
export default function KanbanCard({
  id,
  title,
  priority,
  attachments,
  avatars = [],
  progress,
  done = false,
  status,
  onStatusUpdate,
  onAssign,
  onEdit,
  onDelete,
  userRole
}) {
  const isManagement = userRole === "PO" || userRole === "SM";
  return (
    <div
      className={`group bg-surface-container-lowest p-3.5 rounded-lg border border-outline-variant/60 shadow-2xs hover:border-primary/40 transition-colors cursor-pointer ${
        done ? "opacity-80" : ""
      }`}
    >
      {/* Header row */}
      <div className="flex justify-between items-start mb-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`text-[11px] font-medium font-mono ${
              done ? "text-outline line-through" : "text-on-surface-variant"
            }`}
          >
            {id?.slice(-6) || "STORY"}
          </span>

          {/* Edit/Delete Actions for Management (hiện rõ trên mobile, hover trên desktop) */}
          {isManagement && (
            <div className="flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
              <button 
                onClick={(e) => { e.stopPropagation(); onEdit?.({ id, title, priority, status }); }}
                className="p-1 hover:bg-surface-container-high rounded text-on-surface-variant transition-colors"
                title="Sửa Story"
              >
                <span className="material-symbols-outlined text-xs">edit</span>
              </button>
              <button 
                onClick={(e) => { e.stopPropagation(); onDelete?.(id); }}
                className="p-1 hover:bg-error/10 rounded text-error transition-colors"
                title="Xóa Story"
              >
                <span className="material-symbols-outlined text-xs">delete</span>
              </button>
            </div>
          )}
        </div>

        {done ? (
          <span
            className="material-symbols-outlined text-emerald-500 text-sm"
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            check_circle
          </span>
        ) : (
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${priorityConfig[priority] || priorityConfig.MEDIUM}`}
            style={{ borderColor: "rgba(0,0,0,0.06)" }}
          >
            {priority}
          </span>
        )}
      </div>

      {/* Title */}
      <h4
        className={`font-['Inter'] font-semibold text-sm mb-4 leading-relaxed ${
          done ? "text-on-surface/60" : "text-on-surface"
        }`}
      >
        {title}
      </h4>

      {/* Progress bar (in-progress cards only) */}
      {progress !== undefined && !done && (
        <div className="mb-4">
          <div className="w-full bg-surface-container h-1.5 rounded-full overflow-hidden">
            <div className="bg-primary h-full" style={{ width: `${progress}%` }} />
          </div>
          <div className="flex justify-between mt-1.5">
            <span className="text-[9px] font-bold text-on-surface-variant">PROGRESS</span>
            <span className="text-[9px] font-bold text-primary">{progress}%</span>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between pt-4 border-t border-outline-variant/10">
        <div className="flex items-center gap-2 text-on-surface-variant">
          <span className="material-symbols-outlined text-[18px]">attachment</span>
          <span className="text-[11px] font-medium">{attachments}</span>
        </div>

        <div className="flex items-center gap-2">
          {avatars.length > 0 && !done && (
            <div className="flex -space-x-2 mr-2">
              {avatars.map((name, i) => (
                <div key={i} title={name} className="w-6 h-6 rounded-full ring-2 ring-white bg-primary text-white flex items-center justify-center text-[10px] font-bold">
                  {name.charAt(0)}
                </div>
              ))}
            </div>
          )}
          
          {avatars.length === 0 && !done && isManagement && (
            <div onClick={(e) => { e.stopPropagation(); onAssign?.(id); }} className="w-6 h-6 mr-2 rounded-full bg-surface-container flex items-center justify-center cursor-pointer hover:bg-primary/20 hover:text-primary transition-colors text-outline" title="Gán thành viên">
              <span className="material-symbols-outlined text-[13px]">person_add</span>
            </div>
          )}
          
          <StatusSelect
            value={status || (done ? "DONE" : "TODO")}
            onChange={(nextStatus) => onStatusUpdate?.(nextStatus)}
          />
        </div>
      </div>
    </div>
  );
}
