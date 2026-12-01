import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine
} from 'recharts';

function formatDateVN(dateStr) {
  if (!dateStr) return 'N/A';
  const d = new Date(`${dateStr}T00:00:00`);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function CustomVelocityTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const committed = row.committedPoints ?? 0;
  const completed = row.completedPoints ?? 0;
  const rate = committed > 0 ? Math.round((completed / committed) * 1000) / 10 : 0;

  return (
    <div className="bg-surface-container-lowest/95 backdrop-blur-md border border-outline-variant/25 rounded-2xl p-4 shadow-xl text-xs min-w-[210px]">
      <p className="font-black text-on-surface text-sm mb-0.5">{row.sprintName}</p>
      {(row.startDate || row.endDate) && (
        <p className="text-[11px] text-on-surface-variant/75 mb-2.5 pb-2 border-b border-outline-variant/15">
          {formatDateVN(row.startDate)} – {formatDateVN(row.endDate)}
        </p>
      )}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 font-semibold text-on-surface-variant">
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 inline-block" />
            Cam kết:
          </span>
          <span className="font-black text-on-surface">{committed} Story Points</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            Hoàn thành:
          </span>
          <span className="font-black text-emerald-600 dark:text-emerald-400">{completed} Story Points</span>
        </div>
        <div className="pt-1.5 mt-1.5 border-t border-outline-variant/10 flex items-center justify-between text-[11px]">
          <span className="text-on-surface-variant/80">Tỷ lệ hoàn thành:</span>
          <span className="font-black text-primary">{rate}%</span>
        </div>
      </div>
    </div>
  );
}

/**
 * VelocityChart - Báo cáo Velocity của các Sprint đã hoàn thành (AC1, DoD)
 * Hỗ trợ nhận object `{ unit, averageVelocity, totalCompletedSprints, sprints }` hoặc mảng legacy.
 */
export default function VelocityChart({ report, data }) {
  const sprints = Array.isArray(report?.sprints)
    ? report.sprints
    : Array.isArray(data)
      ? data.map((d, idx) => ({
          sprintId: d.sprintId || `sp-${idx}`,
          sprintName: d.sprintName || d.name || `Sprint ${idx + 1}`,
          startDate: d.startDate || null,
          endDate: d.endDate || null,
          committedPoints: d.committedPoints ?? d.commitment ?? 0,
          completedPoints: d.completedPoints ?? d.completed ?? 0,
          completionRate: d.completionRate ?? (
            (d.committedPoints ?? d.commitment ?? 0) > 0
              ? Math.round(((d.completedPoints ?? d.completed ?? 0) / (d.committedPoints ?? d.commitment ?? 0)) * 1000) / 10
              : 0
          )
        }))
      : [];

  const averageVelocity = report?.averageVelocity ?? (
    sprints.length > 0
      ? Math.round((sprints.reduce((sum, s) => sum + (s.completedPoints || 0), 0) / sprints.length) * 10) / 10
      : 0
  );
  const totalCompletedSprints = report?.totalCompletedSprints ?? sprints.length;

  // Empty State (DoD)
  if (!sprints || sprints.length === 0) {
    return (
      <div className="bg-surface-container-low/50 border-2 border-dashed border-outline-variant/25 rounded-[2rem] p-12 text-center max-w-2xl mx-auto my-6">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
          <span className="material-symbols-outlined text-3xl">trending_up</span>
        </div>
        <h3 className="text-lg font-black text-on-surface mb-2">
          Báo cáo Velocity (Velocity Chart)
        </h3>
        <p className="text-sm text-on-surface-variant font-medium leading-relaxed">
          Chưa có Sprint nào hoàn thành. Hãy đóng Sprint đầu tiên để xem biểu đồ Velocity của nhóm.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & KPI Cards */}
      <div className="bg-surface-container rounded-3xl p-6 md:p-8 border border-outline-variant/15 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black text-on-surface tracking-tight font-['Manrope']">
              Báo cáo Velocity (Velocity Chart)
            </h2>
            <p className="text-xs text-on-surface-variant/85 font-medium mt-1 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm text-primary">info</span>
              <span>
                Velocity = Tổng Story Points (SP) của các hạng mục đạt trạng thái DONE khi kết thúc Sprint.
              </span>
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-black uppercase tracking-wider self-start md:self-auto shrink-0">
            <span className="material-symbols-outlined text-sm">straighten</span>
            Đơn vị: Story Points (SP)
          </span>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-sky-500/5 to-surface-container-lowest border border-emerald-500/25 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/20">
              <span className="material-symbols-outlined text-2xl">speed</span>
            </div>
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-on-surface-variant opacity-75">
                Velocity trung bình
              </p>
              <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                {averageVelocity}{' '}
                <span className="text-sm font-bold text-on-surface-variant">Story Points / Sprint</span>
              </p>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/15 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-2xl">flag</span>
            </div>
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-on-surface-variant opacity-75">
                Tổng số Sprint đã hoàn thành
              </p>
              <p className="text-2xl font-black text-on-surface mt-0.5">
                {totalCompletedSprints}{' '}
                <span className="text-sm font-bold text-on-surface-variant">Sprints</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bar Chart */}
      <div className="bg-surface-container-lowest rounded-3xl p-6 md:p-8 border border-outline-variant/15 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-base font-black text-on-surface">
            So sánh Cam kết &amp; Hoàn thành qua từng Sprint
          </h3>
          <div className="flex items-center gap-4 text-xs font-bold text-on-surface-variant">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-slate-300 inline-block" />
              Cam kết (SP)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" />
              Hoàn thành / Velocity (SP)
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-600">
              <span className="w-4 border-t-2 border-dashed border-amber-500 inline-block" />
              TB: {averageVelocity} SP
            </span>
          </div>
        </div>

        <div className="w-full h-[380px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={sprints}
              margin={{ top: 20, right: 24, left: 16, bottom: 16 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.2} />
              <XAxis
                dataKey="sprintName"
                tick={{ fontSize: 12, fontWeight: 600 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 12, fontWeight: 600 }}
                axisLine={false}
                tickLine={false}
                label={{
                  value: 'Story Points (SP)',
                  angle: -90,
                  position: 'insideLeft',
                  style: { textAnchor: 'middle', fontSize: 12, fontWeight: 700, fill: '#64748b' }
                }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                content={<CustomVelocityTooltip />}
              />
              <Legend
                verticalAlign="top"
                height={36}
                wrapperStyle={{ fontSize: '12px', fontWeight: 700 }}
              />
              <ReferenceLine
                y={averageVelocity}
                stroke="#f59e0b"
                strokeDasharray="6 4"
                strokeWidth={2}
                label={{
                  value: `TB: ${averageVelocity} SP`,
                  position: 'right',
                  fill: '#d97706',
                  fontSize: 11,
                  fontWeight: 700
                }}
              />
              <Bar
                dataKey="committedPoints"
                name="Cam kết (SP)"
                fill="#cbd5e1"
                radius={[6, 6, 0, 0]}
                maxBarSize={44}
              />
              <Bar
                dataKey="completedPoints"
                name="Hoàn thành / Velocity (SP)"
                fill="#10b981"
                radius={[6, 6, 0, 0]}
                maxBarSize={44}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detailed Table */}
      <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant/15 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant/10 flex items-center justify-between">
          <h3 className="text-sm font-black text-on-surface uppercase tracking-wider">
            Số liệu chi tiết các Sprint đã hoàn thành
          </h3>
          <span className="text-xs font-semibold text-on-surface-variant">
            Hiển thị {sprints.length} Sprint gần nhất
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-surface-container-low/70 text-[11px] font-black uppercase tracking-wider text-on-surface-variant border-b border-outline-variant/10">
                <th className="py-3.5 px-6">Tên Sprint</th>
                <th className="py-3.5 px-6">Thời gian</th>
                <th className="py-3.5 px-6 text-right">Cam kết (SP)</th>
                <th className="py-3.5 px-6 text-right">Velocity đạt được (SP)</th>
                <th className="py-3.5 px-6 text-right">Tỷ lệ hoàn thành (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {sprints.map((sp) => {
                const rate = sp.completionRate ?? (
                  sp.committedPoints > 0
                    ? Math.round((sp.completedPoints / sp.committedPoints) * 1000) / 10
                    : 0
                );
                return (
                  <tr key={sp.sprintId || sp.sprintName} className="hover:bg-surface-container-low/40 transition-colors">
                    <td className="py-3.5 px-6 font-bold text-on-surface">{sp.sprintName}</td>
                    <td className="py-3.5 px-6 text-xs text-on-surface-variant font-medium whitespace-nowrap">
                      {formatDateVN(sp.startDate)} – {formatDateVN(sp.endDate)}
                    </td>
                    <td className="py-3.5 px-6 text-right font-semibold text-on-surface-variant">
                      {sp.committedPoints} SP
                    </td>
                    <td className="py-3.5 px-6 text-right font-black text-emerald-600 dark:text-emerald-400">
                      {sp.completedPoints} SP
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        rate >= 80
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : rate >= 50
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      }`}>
                        {rate}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
