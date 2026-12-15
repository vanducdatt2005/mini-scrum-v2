export default function SprintProgress({ sprintName = "Sprint", completed = 65, done = 12, left = 8 }) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (completed / 100) * circumference;

  return (
    <div className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs flex flex-col items-center">
      <div className="flex items-center justify-between w-full mb-4">
        <h3 className="font-['Manrope'] font-bold text-sm text-on-surface">{sprintName} Progress</h3>
        <span className="text-xs font-medium text-on-surface-variant tabular-nums">{done + left} stories</span>
      </div>

      {/* Circular Progress */}
      <div className="relative w-36 h-36 flex items-center justify-center my-2">
        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 148 148">
          <circle
            className="text-surface-container-low"
            cx="74" cy="74" r={radius}
            fill="transparent"
            stroke="currentColor"
            strokeWidth="10"
          />
          <circle
            className="text-primary transition-all duration-500"
            cx="74" cy="74" r={radius}
            fill="transparent"
            stroke="currentColor"
            strokeWidth="10"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute flex flex-col items-center">
          <span className="text-2xl font-bold text-on-surface tabular-nums">{completed}%</span>
          <span className="text-[11px] font-medium text-on-surface-variant">Completed</span>
        </div>
      </div>

      {/* Stats */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 w-full">
        <div className="bg-surface-container-low/70 dark:bg-[#1e2532] border border-outline-variant/40 dark:border-[#2d3748] p-2.5 rounded-lg text-center">
          <p className="text-[11px] font-medium text-on-surface-variant">Done</p>
          <p className="text-lg font-bold text-primary tabular-nums">{done}</p>
        </div>
        <div className="bg-surface-container-low/70 dark:bg-[#1e2532] border border-outline-variant/40 dark:border-[#2d3748] p-2.5 rounded-lg text-center">
          <p className="text-[11px] font-medium text-on-surface-variant">Remaining</p>
          <p className="text-lg font-bold text-on-surface tabular-nums">{left}</p>
        </div>
      </div>
    </div>
  );
}
