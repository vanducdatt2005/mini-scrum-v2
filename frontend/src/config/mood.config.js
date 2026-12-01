/**
 * Cấu hình 4 loại cảm xúc (Mood Emoji) cho Daily Standup & Biểu đồ Mood tuần
 * - HAPPY: 😊 Vui vẻ
 * - NEUTRAL: 😐 Bình thường
 * - EXHAUSTED: 😵 Đang đuối / Căng thẳng
 * - ON_FIRE: 🔥 Sung sức / Cháy hết mình
 */
export const MOOD_OPTIONS = [
    {
        key: 'HAPPY',
        emoji: '😊',
        label: 'Vui vẻ',
        shortLabel: 'Vui vẻ',
        color: '#10b981',
        badgeBg: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
        activeClass: 'border-emerald-500 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500/25'
    },
    {
        key: 'NEUTRAL',
        emoji: '😐',
        label: 'Bình thường',
        shortLabel: 'Bình thường',
        color: '#64748b',
        badgeBg: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25',
        activeClass: 'border-slate-500 bg-slate-500/12 text-slate-800 dark:text-slate-200 ring-2 ring-slate-500/25'
    },
    {
        key: 'EXHAUSTED',
        emoji: '😵',
        label: 'Đang đuối / Căng thẳng',
        shortLabel: 'Đang đuối',
        color: '#8b5cf6',
        badgeBg: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25',
        activeClass: 'border-violet-500 bg-violet-500/12 text-violet-800 dark:text-violet-300 ring-2 ring-violet-500/25'
    },
    {
        key: 'ON_FIRE',
        emoji: '🔥',
        label: 'Sung sức / Cháy hết mình',
        shortLabel: 'Sung sức',
        color: '#f97316',
        badgeBg: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25',
        activeClass: 'border-orange-500 bg-orange-500/12 text-orange-800 dark:text-orange-300 ring-2 ring-orange-500/25'
    }
];

export const MOOD_MAP = MOOD_OPTIONS.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
}, {});

/**
 * Chuẩn hóa mood key (hỗ trợ cả dữ liệu cũ NORMAL/TIRED/STRESSED)
 */
export function normalizeMoodKey(rawMood) {
    if (!rawMood) return null;
    const upper = String(rawMood).toUpperCase().trim();
    if (upper === 'NORMAL') return 'NEUTRAL';
    if (upper === 'TIRED' || upper === 'STRESSED') return 'EXHAUSTED';
    return MOOD_MAP[upper] ? upper : null;
}

export function getMoodInfo(rawMood) {
    const key = normalizeMoodKey(rawMood);
    return key ? MOOD_MAP[key] : null;
}
