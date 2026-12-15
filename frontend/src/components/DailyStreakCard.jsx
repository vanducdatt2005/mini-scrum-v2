import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './ui/Primitives';

/**
 * DailyStreakCard - Hiển thị chuỗi ngày gửi Daily liên tiếp trong Sprint (Sprint Daily Streak)
 * Hỗ trợ 2 chế độ hiển thị:
 * - variant="card": Card đầy đủ dùng cho trang Profile / Settings / Dashboard
 * - variant="compact": Banner gọn dùng cho trang Daily Standup
 */
export default function DailyStreakCard({
    streak,
    loading = false,
    variant = 'card',
    showAction = true,
    className = ''
}) {
    const navigate = useNavigate();

    if (loading) {
        return (
            <div className={`rounded-xl bg-surface-container-lowest border border-outline-variant/60 p-5 animate-pulse ${className}`}>
                <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-lg bg-surface-container-low" />
                    <div className="space-y-2 flex-1">
                        <div className="h-4 w-40 bg-surface-container-highest rounded" />
                        <div className="h-3 w-56 bg-surface-container-highest rounded" />
                    </div>
                </div>
            </div>
        );
    }

    if (!streak) return null;

    const current = streak.currentStreak || 0;
    const longest = streak.longestStreakInSprint || 0;
    const hasToday = Boolean(streak.hasSubmittedToday);
    const hasActiveSprint = Boolean(streak.sprintId);
    const disclaimer = streak.disclaimer || 'Chỉ để vui — không tính điểm';

    // Chế độ gọn trên trang StandupPage
    if (variant === 'compact') {
        return (
            <div
                className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    current > 0
                        ? 'bg-amber-500/5 border-amber-500/30'
                        : 'bg-surface-container-lowest border-outline-variant/60'
                } ${className}`}
            >
                <div className="flex items-center gap-3">
                    <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center text-lg ${
                            current > 0
                                ? 'bg-amber-500/15 text-amber-700'
                                : 'bg-surface-container-low text-on-surface-variant'
                        }`}
                    >
                        {current > 0 ? '🔥' : '🌱'}
                    </div>
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-on-surface">
                                Chuỗi Daily: {current} ngày liên tiếp
                            </span>
                            {hasToday ? (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                                    ✓ Đã giữ chuỗi hôm nay
                                </span>
                            ) : current > 0 ? (
                                <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium">
                                    Gửi hôm nay để giữ chuỗi!
                                </span>
                            ) : null}
                        </div>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                            Kỷ lục Sprint: <strong className="text-on-surface">{longest} ngày</strong> • {disclaimer}
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    // Chế độ Card đầy đủ trên Profile (Settings) & Dashboard
    return (
        <div
            className={`rounded-xl p-5 border border-outline-variant/60 dark:border-[#2d3748] bg-surface-container-lowest shadow-2xs relative overflow-hidden ${className}`}
        >
            {/* Header: Icon + Title + Số ngày */}
            <div className="flex items-center gap-3">
                <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center text-xl shrink-0 border ${
                        current > 0
                            ? 'bg-amber-500/10 border-amber-500/25'
                            : 'bg-surface-container-low border-outline-variant/50'
                    }`}
                >
                    {current > 0 ? '🔥' : '🌱'}
                </div>

                <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-on-surface leading-snug">
                            Sprint Daily Streak
                        </h3>
                        {streak.sprintName && (
                            <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-medium whitespace-nowrap shrink-0">
                                {streak.sprintName}
                            </span>
                        )}
                    </div>

                    <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="text-2xl font-bold text-on-surface tabular-nums leading-none">
                            {current}
                        </span>
                        <span className="text-xs font-medium text-on-surface-variant whitespace-nowrap">
                            ngày liên tiếp
                        </span>
                    </div>
                </div>
            </div>

            {/* Status & Record */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                {hasActiveSprint ? (
                    hasToday ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium border border-emerald-500/20 whitespace-nowrap">
                            <span className="material-symbols-outlined text-sm">check_circle</span>
                            Đã giữ chuỗi hôm nay
                        </span>
                    ) : current > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium border border-amber-500/20 whitespace-nowrap">
                            <span className="material-symbols-outlined text-sm">schedule</span>
                            Gửi hôm nay để giữ chuỗi
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant text-xs font-medium border border-outline-variant/40 dark:border-[#2d3748] whitespace-nowrap">
                            <span className="material-symbols-outlined text-sm">bolt</span>
                            Gửi Daily để bắt đầu chuỗi
                        </span>
                    )
                ) : (
                    <span className="text-xs text-on-surface-variant italic">
                        Chưa có Sprint đang hoạt động
                    </span>
                )}

                <span className="inline-flex items-center gap-1 text-xs text-on-surface-variant whitespace-nowrap">
                    🏆 Kỷ lục: <strong className="text-on-surface tabular-nums">{longest} ngày</strong>
                </span>
            </div>

            {/* Footer: Disclaimer + Action */}
            <div className="mt-3.5 pt-3 border-t border-outline-variant/40 dark:border-[#2d3748] flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] text-on-surface-variant">
                    <span className="material-symbols-outlined text-sm text-amber-500">mood</span>
                    {disclaimer}
                </span>

                {showAction && hasActiveSprint && streak.projectId && !hasToday && (
                    <Button
                        size="xs"
                        icon="edit_note"
                        onClick={() => navigate(`/projects/${streak.projectId}/standup`)}
                        className="whitespace-nowrap"
                    >
                        Gửi Daily ngay
                    </Button>
                )}
            </div>
        </div>
    );
}
