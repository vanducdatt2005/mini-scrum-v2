import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend
} from 'recharts';
import { getWeeklyMood } from '../services/standupService';
import { MOOD_OPTIONS, MOOD_MAP } from '../config/mood.config';

/**
 * Custom Tooltip cho Biểu đồ Mood Tuần (AC2):
 * - Nếu isMoodAnonymous === true: Chỉ hiển thị số lượng (vd: 😊 Vui vẻ: 4 người), ẩn hoàn toàn tên thành viên
 * - Nếu isMoodAnonymous === false: Hiển thị số lượng kèm danh sách tên thành viên đã chọn emoji đó
 */
function CustomMoodTooltip({ active, payload, isMoodAnonymous }) {
    if (!active || !payload || payload.length === 0) return null;

    const row = payload[0]?.payload;
    if (!row) return null;

    const totalForDay = MOOD_OPTIONS.reduce((sum, opt) => sum + (row[opt.key] || 0), 0);

    return (
        <div className="bg-surface-container-lowest/95 backdrop-blur-md border border-outline-variant/25 rounded-2xl p-3.5 shadow-xl max-w-xs text-xs">
            <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-outline-variant/15">
                <span className="font-black text-on-surface">
                    {row.fullDayLabel}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                    {totalForDay} lượt
                </span>
            </div>

            {isMoodAnonymous && (
                <div className="mb-2 px-2 py-1 rounded-lg bg-violet-500/10 text-violet-700 dark:text-violet-300 text-[10px] font-bold flex items-center gap-1">
                    <span>🔒</span>
                    <span>Đang bật chế độ ẩn danh</span>
                </div>
            )}

            <div className="space-y-2">
                {MOOD_OPTIONS.map(opt => {
                    const count = row[opt.key] || 0;
                    if (count === 0) return null;
                    const voters = !isMoodAnonymous && row.voters ? (row.voters[opt.key] || []) : [];

                    return (
                        <div key={opt.key} className="space-y-0.5">
                            <div className="flex items-center justify-between gap-3">
                                <span className="font-bold text-on-surface flex items-center gap-1.5">
                                    <span
                                        className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                                        style={{ backgroundColor: opt.color }}
                                    />
                                    <span>{opt.emoji}</span>
                                    <span>{opt.shortLabel}</span>
                                </span>
                                <span className="font-black text-on-surface">{count} người</span>
                            </div>

                            {!isMoodAnonymous && voters.length > 0 && (
                                <p className="text-[11px] text-on-surface-variant pl-4 leading-snug">
                                    {voters.map(v => v.fullName).join(', ')}
                                </p>
                            )}
                        </div>
                    );
                })}

                {totalForDay === 0 && (
                    <p className="text-on-surface-variant/70 italic">Chưa có thành viên nào chọn cảm xúc ngày này.</p>
                )}
            </div>
        </div>
    );
}

/**
 * WeeklyMoodChart - Biểu đồ tổng hợp "Mood tuần" trong Sprint cho Scrum Master & Nhóm
 * - Stacked Bar Chart (mặc định) hoặc Grouped Bar Chart theo 7 ngày (Thứ 2 -> Chủ nhật)
 * - Hỗ trợ điều hướng qua các tuần trong Sprint
 * - Tôn trọng cờ isMoodAnonymous của Project
 */
export default function WeeklyMoodChart({
    projectId,
    sprintId,
    sprintName = '',
    userRole = 'MEMBER',
    className = ''
}) {
    const navigate = useNavigate();
    const [weekStart, setWeekStart] = useState('');
    const [chartMode, setChartMode] = useState('stacked'); // 'stacked' | 'grouped'
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [data, setData] = useState(null);

    useEffect(() => {
        if (projectId && sprintId) {
            fetchWeeklyMood(weekStart);
        } else {
            setLoading(false);
        }
    }, [projectId, sprintId, weekStart]);

    const fetchWeeklyMood = async (targetWeekStart = '') => {
        setLoading(true);
        setError(null);
        try {
            const res = await getWeeklyMood(projectId, sprintId, targetWeekStart);
            setData(res);
        } catch (err) {
            console.error('Lỗi tải Weekly Mood:', err);
            setError(err.response?.data?.error || 'Không thể tải dữ liệu biểu đồ Mood tuần.');
        } finally {
            setLoading(false);
        }
    };

    const handleShiftWeek = (deltaDays) => {
        const currentStart = weekStart || data?.weekStart;
        if (!currentStart) return;
        const d = new Date(`${currentStart}T00:00:00.000Z`);
        d.setUTCDate(d.getUTCDate() + deltaDays);
        setWeekStart(d.toISOString().slice(0, 10));
    };

    const formatDayShort = (dateStr) => {
        const d = new Date(`${dateStr}T00:00:00`);
        const dayIndex = d.getDay();
        const weekdayMap = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        return `${weekdayMap[dayIndex]} (${dd}/${mm})`;
    };

    const formatDayFull = (dateStr) => {
        const d = new Date(`${dateStr}T00:00:00`);
        return d.toLocaleDateString('vi-VN', {
            weekday: 'long',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    };

    const isMoodAnonymous = Boolean(data?.isMoodAnonymous);
    const totals = data?.totals || { HAPPY: 0, NEUTRAL: 0, EXHAUSTED: 0, ON_FIRE: 0 };
    const totalVotes = Object.values(totals).reduce((sum, n) => sum + (n || 0), 0);
    const isPrivileged = ['SM', 'SCRUM_MASTER', 'PO', 'PRODUCT_OWNER', 'ADMIN'].includes((userRole || '').toUpperCase());

    const chartData = (data?.days || []).map(day => ({
        date: day.date,
        dayLabel: formatDayShort(day.date),
        fullDayLabel: formatDayFull(day.date),
        HAPPY: day.counts?.HAPPY || 0,
        NEUTRAL: day.counts?.NEUTRAL || 0,
        EXHAUSTED: day.counts?.EXHAUSTED || 0,
        ON_FIRE: day.counts?.ON_FIRE || 0,
        voters: !isMoodAnonymous ? day.voters : undefined
    }));

    return (
        <div className={`space-y-6 ${className}`}>
            {/* Header & Week Controls */}
            <div className="bg-surface-container rounded-3xl p-5 md:p-6 border border-outline-variant/15 shadow-sm space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-500/20 text-orange-600 flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-2xl">bar_chart</span>
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-xl md:text-2xl font-black text-on-surface tracking-tight">
                                    Biểu đồ Mood tuần
                                </h2>
                                {(sprintName || data?.sprintName) && (
                                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold uppercase tracking-wider">
                                        {sprintName || data?.sprintName}
                                    </span>
                                )}
                                <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                        isMoodAnonymous
                                            ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25'
                                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                                    }`}
                                >
                                    <span>{isMoodAnonymous ? '🔒' : '👁️'}</span>
                                    <span>{isMoodAnonymous ? 'Chế độ Ẩn danh: BẬT' : 'Chế độ Ẩn danh: TẮT'}</span>
                                </span>
                            </div>
                            <p className="text-xs text-on-surface-variant font-medium mt-0.5">
                                {data?.weekStart && data?.weekEnd
                                    ? `Tuần từ ${data.weekStart} đến ${data.weekEnd} • `
                                    : ''}
                                {isMoodAnonymous
                                    ? 'Chỉ hiển thị tổng số lượng cảm xúc mỗi ngày, ẩn hoàn toàn danh tính thành viên.'
                                    : 'Di chuột vào cột biểu đồ để xem tổng số và danh sách thành viên đã chọn.'}
                            </p>
                        </div>
                    </div>

                    {/* Controls: Week Nav + Chart Type + Settings Link */}
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="flex items-center bg-surface-container-high rounded-2xl p-1 border border-outline-variant/10">
                            <button
                                type="button"
                                onClick={() => handleShiftWeek(-7)}
                                className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-on-surface-variant hover:bg-surface-container-highest transition-colors flex items-center gap-1 cursor-pointer"
                                title="Tuần trước"
                            >
                                <span className="material-symbols-outlined text-base">chevron_left</span>
                                <span className="hidden sm:inline">Tuần trước</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setWeekStart('')}
                                className="px-3 py-1.5 rounded-xl text-xs font-black text-primary hover:bg-surface-container-highest transition-colors cursor-pointer"
                            >
                                Tuần hiện tại
                            </button>
                            <button
                                type="button"
                                onClick={() => handleShiftWeek(7)}
                                className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-on-surface-variant hover:bg-surface-container-highest transition-colors flex items-center gap-1 cursor-pointer"
                                title="Tuần sau"
                            >
                                <span className="hidden sm:inline">Tuần sau</span>
                                <span className="material-symbols-outlined text-base">chevron_right</span>
                            </button>
                        </div>

                        <div className="flex items-center bg-surface-container-high rounded-2xl p-1 border border-outline-variant/10 text-xs font-bold">
                            <button
                                type="button"
                                onClick={() => setChartMode('stacked')}
                                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                                    chartMode === 'stacked' ? 'bg-primary text-on-primary shadow-sm' : 'text-on-surface-variant'
                                }`}
                            >
                                Cột chồng
                            </button>
                            <button
                                type="button"
                                onClick={() => setChartMode('grouped')}
                                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                                    chartMode === 'grouped' ? 'bg-primary text-on-primary shadow-sm' : 'text-on-surface-variant'
                                }`}
                            >
                                Nhóm cột
                            </button>
                        </div>

                        {isPrivileged && (
                            <button
                                type="button"
                                onClick={() => navigate(`/projects/${projectId}/edit`)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold border border-outline-variant/15 transition-all cursor-pointer"
                                title="Bật/tắt chế độ ẩn danh Mood trong Cài đặt dự án"
                            >
                                <span className="material-symbols-outlined text-base">settings</span>
                                <span>Cài đặt ẩn danh</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-outline-variant/10">
                    {MOOD_OPTIONS.map(opt => {
                        const count = totals[opt.key] || 0;
                        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                        return (
                            <div
                                key={opt.key}
                                className="p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/10 flex items-center gap-3"
                            >
                                <div
                                    className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0"
                                    style={{ backgroundColor: `${opt.color}1A` }}
                                >
                                    {opt.emoji}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-on-surface-variant truncate">{opt.shortLabel}</p>
                                    <p className="text-base font-black text-on-surface">
                                        {count} <span className="text-[11px] font-medium text-on-surface-variant">({pct}%)</span>
                                    </p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Chart Card */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 md:p-7 border border-outline-variant/15 shadow-sm">
                {loading ? (
                    <div className="h-[340px] flex flex-col items-center justify-center text-on-surface-variant/60">
                        <div className="w-9 h-9 border-3 border-primary/20 border-t-primary rounded-full animate-spin mb-3" />
                        <p className="text-xs font-semibold">Đang tải dữ liệu Mood tuần...</p>
                    </div>
                ) : error ? (
                    <div className="h-[300px] flex flex-col items-center justify-center text-center text-error">
                        <span className="material-symbols-outlined text-4xl mb-2">error</span>
                        <p className="text-sm font-bold">{error}</p>
                    </div>
                ) : !sprintId ? (
                    <div className="h-[300px] flex flex-col items-center justify-center text-center text-on-surface-variant/60">
                        <span className="material-symbols-outlined text-4xl mb-2">event_busy</span>
                        <p className="text-sm font-bold">Chưa có Sprint để thống kê Mood tuần.</p>
                    </div>
                ) : (
                    <>
                        <div className="h-[360px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chartData} margin={{ top: 16, right: 16, left: -12, bottom: 8 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.2} />
                                    <XAxis
                                        dataKey="dayLabel"
                                        tick={{ fontSize: 11, fontWeight: 600 }}
                                        axisLine={false}
                                        tickLine={false}
                                    />
                                    <YAxis
                                        allowDecimals={false}
                                        tick={{ fontSize: 11, fontWeight: 600 }}
                                        axisLine={false}
                                        tickLine={false}
                                    />
                                    <Tooltip
                                        cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                                        content={<CustomMoodTooltip isMoodAnonymous={isMoodAnonymous} />}
                                    />
                                    <Legend
                                        wrapperStyle={{ paddingTop: '12px', fontSize: '12px', fontWeight: 700 }}
                                        formatter={(value) => {
                                            const info = MOOD_MAP[value];
                                            return info ? `${info.emoji} ${info.label}` : value;
                                        }}
                                    />
                                    {MOOD_OPTIONS.map((opt, idx) => (
                                        <Bar
                                            key={opt.key}
                                            dataKey={opt.key}
                                            name={opt.key}
                                            stackId={chartMode === 'stacked' ? 'mood' : undefined}
                                            fill={opt.color}
                                            radius={
                                                chartMode === 'grouped'
                                                    ? [6, 6, 0, 0]
                                                    : idx === MOOD_OPTIONS.length - 1
                                                        ? [6, 6, 0, 0]
                                                        : [0, 0, 0, 0]
                                            }
                                            maxBarSize={48}
                                        />
                                    ))}
                                </BarChart>
                            </ResponsiveContainer>
                        </div>

                        {totalVotes === 0 && (
                            <p className="text-center text-xs text-on-surface-variant/75 mt-3 italic">
                                Chưa có thành viên nào chọn cảm xúc trong tuần này (lưu ý: chọn cảm xúc là tùy chọn khi gửi Daily).
                            </p>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
