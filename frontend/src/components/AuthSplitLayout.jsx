import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';
import BrandLogo, { BrandMark } from './ui/BrandLogo';

const SLIDES = [
  { id: 'classic', label: 'Tổng quan tính năng' },
  { id: 'kanban', label: 'Kanban Board tương tác' },
  { id: 'poker', label: 'Planning Poker & Streak' },
  { id: 'pulse', label: 'Velocity & Daily Pulse' },
];

const FEATURES = [
  {
    icon: 'view_kanban',
    title: 'Backlog & Kanban trực quan',
    description:
      'Tổ chức User Story, cập nhật trạng thái nhanh và theo dõi tiến độ Sprint theo thời gian thực.',
  },
  {
    icon: 'forum',
    title: 'Daily Standup & Mood Check',
    description:
      'Cập nhật nhanh 3 câu hỏi mỗi sáng, giữ nhịp đội nhóm và theo dõi năng lượng toàn team.',
  },
  {
    icon: 'monitoring',
    title: 'Planning Poker & Báo cáo Velocity',
    description:
      'Định lượng Story Points cùng cả nhóm và đo lường năng lực hoàn thành qua từng Sprint.',
  },
];

const INITIAL_DEMO_STORIES = [
  { id: 'US-12', title: 'Tích hợp SSO & Refresh Token', sp: 5, status: 'IN_PROGRESS', tag: 'Auth' },
  { id: 'US-14', title: 'Biểu đồ Velocity theo Sprint', sp: 8, status: 'DONE', tag: 'Reports' },
  { id: 'US-15', title: 'Mood Check & Daily Streak', sp: 3, status: 'TODO', tag: 'Standup' },
];

const POKER_CARDS = ['3', '5', '8', '13', '☕'];
const MOOD_OPTIONS = [
  { id: 'HAPPY', emoji: '😊', label: 'Vui vẻ' },
  { id: 'ON_FIRE', emoji: '🔥', label: 'Sung sức' },
  { id: 'NEUTRAL', emoji: '😐', label: 'Bình thường' },
  { id: 'EXHAUSTED', emoji: '😵', label: 'Đang đuối' },
];

function InteractiveKanbanPreview({ onInteract }) {
  const [stories, setStories] = useState(INITIAL_DEMO_STORIES);

  const cycleStatus = (id) => {
    onInteract?.();
    const order = ['TODO', 'IN_PROGRESS', 'DONE'];
    setStories((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextIdx = (order.indexOf(item.status) + 1) % order.length;
        return { ...item, status: order[nextIdx] };
      })
    );
  };

  const doneSp = stories
    .filter((s) => s.status === 'DONE')
    .reduce((sum, s) => sum + s.sp, 0);
  const totalSp = stories.reduce((sum, s) => sum + s.sp, 0);

  const columns = [
    { key: 'TODO', label: 'To Do', dot: 'bg-slate-300' },
    { key: 'IN_PROGRESS', label: 'In Progress', dot: 'bg-amber-300' },
    { key: 'DONE', label: 'Done', dot: 'bg-emerald-400' },
  ];

  return (
    <div className="rounded-2xl bg-slate-950/35 border border-white/15 backdrop-blur-md p-4 shadow-2xl">
      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs font-bold text-white">Sprint 14 • Live Preview</span>
        </div>
        <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-white/10 text-amber-300">
          {doneSp}/{totalSp} SP Done
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {columns.map((col) => {
          const colItems = stories.filter((s) => s.status === col.key);
          return (
            <div key={col.key} className="rounded-xl bg-white/[0.06] border border-white/10 p-2 min-h-[146px]">
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-100">
                  <span className={`w-1.5 h-1.5 rounded-full ${col.dot}`} />
                  {col.label}
                </span>
                <span className="text-[10px] font-mono text-blue-200/70">{colItems.length}</span>
              </div>

              <div className="space-y-2">
                {colItems.map((story) => (
                  <button
                    key={story.id}
                    type="button"
                    onClick={() => cycleStatus(story.id)}
                    title="Bấm để chuyển trạng thái thử"
                    className="w-full text-left p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-[9px] font-mono font-bold text-amber-300">{story.id}</span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/25 text-white">
                        {story.sp} SP
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-white leading-snug line-clamp-2">
                      {story.title}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[9px] text-blue-200/80">
                      <span>{story.tag}</span>
                      <span className="opacity-70 group-hover:opacity-100">Chạm đổi →</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2.5 text-[11px] text-blue-200/75 text-center">
        Thử chạm vào một thẻ Story ở trên để chuyển cột trạng thái
      </p>
    </div>
  );
}

function PokerAndStreakPreview({ onInteract }) {
  const [selectedCard, setSelectedCard] = useState('5');
  const [selectedMood, setSelectedMood] = useState('ON_FIRE');

  return (
    <div className="space-y-4">
      {/* Planning Poker Deck */}
      <div className="rounded-2xl bg-slate-950/35 border border-white/15 backdrop-blur-md p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-amber-300">style</span>
            Planning Poker • Chọn ước lượng
          </span>
          <span className="text-[11px] font-mono font-bold text-amber-300">
            Bạn chọn: {selectedCard} {selectedCard !== '☕' ? 'SP' : ''}
          </span>
        </div>

        <div className="flex items-center justify-center gap-2.5 py-1">
          {POKER_CARDS.map((card, idx) => {
            const active = selectedCard === card;
            const tilt = ['-rotate-6', '-rotate-3', 'rotate-0', 'rotate-3', 'rotate-6'][idx];
            return (
              <button
                key={card}
                type="button"
                onClick={() => {
                  onInteract?.();
                  setSelectedCard(card);
                }}
                className={`w-12 h-16 rounded-xl font-mono font-extrabold text-base border transition-all cursor-pointer flex items-center justify-center shadow-lg ${tilt} ${
                  active
                    ? 'bg-amber-300 text-slate-950 border-white -translate-y-2 scale-110 ring-2 ring-white/60'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20 hover:-translate-y-1'
                }`}
              >
                {card}
              </button>
            );
          })}
        </div>
      </div>

      {/* Daily Streak & Mood Widget */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200/80">
            Daily Streak
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black font-mono text-amber-300">🔥 7</span>
            <span className="text-xs font-semibold text-white">ngày liên tiếp</span>
          </div>
          <p className="mt-1 text-[10px] text-blue-100/75">Chỉ để vui — không tính điểm</p>
        </div>

        <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200/80 mb-2">
            Mood hôm nay
          </div>
          <div className="flex items-center gap-1.5">
            {MOOD_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onInteract?.();
                  setSelectedMood(m.id);
                }}
                title={m.label}
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-base transition-all cursor-pointer ${
                  selectedMood === m.id
                    ? 'bg-white text-slate-900 scale-110 shadow'
                    : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                {m.emoji}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function TeamPulsePreview() {
  const velocityBars = [
    { name: 'Sp 11', committed: 65, completed: 58 },
    { name: 'Sp 12', committed: 75, completed: 72 },
    { name: 'Sp 13', committed: 80, completed: 80 },
    { name: 'Sp 14', committed: 85, completed: 70 },
  ];

  return (
    <div className="space-y-3.5">
      {/* Mini Velocity Snapshot */}
      <div className="rounded-2xl bg-slate-950/35 border border-white/15 backdrop-blur-md p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200/80">
              Team Velocity
            </div>
            <div className="text-sm font-extrabold text-white">Trung bình: 28.5 SP / Sprint</div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
            +12% ổn định
          </span>
        </div>

        <div className="grid grid-cols-4 gap-3 items-end h-20 pt-2">
          {velocityBars.map((bar) => (
            <div key={bar.name} className="flex flex-col items-center gap-1.5 h-full justify-end">
              <div className="w-full flex items-end justify-center gap-1 h-14">
                <div
                  className="w-2.5 rounded-t bg-white/25"
                  style={{ height: `${bar.committed}%` }}
                  title="Committed"
                />
                <div
                  className="w-2.5 rounded-t bg-amber-300"
                  style={{ height: `${bar.completed}%` }}
                  title="Completed"
                />
              </div>
              <span className="text-[10px] font-mono text-blue-200/80">{bar.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Mini Standup Card */}
      <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-amber-300 text-slate-950 text-[11px] font-black flex items-center justify-center">
              N
            </span>
            <span className="text-xs font-bold text-white">Daily Standup • Nhóm Backend</span>
          </div>
          <span className="text-sm">🔥</span>
        </div>
        <p className="text-[11px] text-blue-100/85 leading-relaxed">
          “Đã xong API Velocity & Mood Check ẩn danh. Hôm nay tối ưu Responsive Mobile.”
        </p>
      </div>
    </div>
  );
}

/**
 * AuthSplitLayout - Bố cục chia đôi (Split-Screen) với Carousel 4 slide ở cột trái cho Login & Register
 */
export default function AuthSplitLayout({
  mode = 'login', // 'login' | 'register'
  title,
  subtitle,
  children,
}) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [isPaused]);

  const handleSelectSlide = (idx) => {
    setActiveSlide(idx);
    setIsPaused(true);
  };

  const currentSlide = SLIDES[activeSlide];
  const isLogin = mode === 'login';

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 bg-slate-50 dark:bg-[#0f1115] overflow-x-clip transition-colors duration-300">
      {/* LEFT PANEL: BRAND SHOWCASE CAROUSEL (Desktop >= lg) */}
      <aside className="hidden lg:flex lg:col-span-6 lg:h-full flex-col justify-between p-10 xl:p-14 bg-gradient-to-br from-[#0f349c] via-[#1742b8] to-[#1e40af] text-white relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-white/5 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -right-20 w-96 h-96 rounded-full bg-sky-400/10 blur-3xl" />

        {/* Top Brand */}
        <div className="relative z-10 flex items-center gap-3">
          <BrandMark size={38} />
          <div className="leading-tight">
            <span className="block font-['Manrope'] font-extrabold text-lg tracking-tight text-white">
              Mini Scrum
            </span>
            <span className="block text-xs font-medium text-blue-200/85">
              Agile Sprint Workspace
            </span>
          </div>
        </div>

        {/* Center Hero + Slide Content */}
        <div className="relative z-10 my-auto py-6 max-w-lg w-full">
          <h2 className="text-3xl xl:text-[38px] font-extrabold leading-[1.18] tracking-tight font-['Manrope'] text-white">
            Quản lý Sprint mượt mà{' '}
            <span className="text-amber-300">qua từng công việc nhỏ</span> mỗi ngày
          </h2>
          <p className="mt-3 text-sm text-blue-100/85 leading-relaxed">
            Xây dựng thói quen làm việc minh bạch, cộng tác nhịp nhàng và đo lường năng lực đội ngũ xuyên suốt từng Sprint.
          </p>

          <div className="mt-7 min-h-[260px] flex flex-col justify-center">
            {currentSlide.id === 'classic' && (
              <div className="space-y-5 animate-in fade-in duration-300">
                {FEATURES.map((item) => (
                  <div key={item.title} className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
                      <span className="material-symbols-outlined text-[20px] text-blue-100">
                        {item.icon}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-blue-100/80 leading-relaxed mt-0.5">
                        {item.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {currentSlide.id === 'kanban' && (
              <div className="animate-in fade-in duration-300">
                <InteractiveKanbanPreview onInteract={() => setIsPaused(true)} />
              </div>
            )}

            {currentSlide.id === 'poker' && (
              <div className="animate-in fade-in duration-300">
                <PokerAndStreakPreview onInteract={() => setIsPaused(true)} />
              </div>
            )}

            {currentSlide.id === 'pulse' && (
              <div className="animate-in fade-in duration-300">
                <TeamPulsePreview />
              </div>
            )}
          </div>

          {/* Carousel Pagination Dots (giống quảng cáo / banner website) */}
          <div className="mt-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2" role="tablist" aria-label="Chuyển nội dung giới thiệu">
              {SLIDES.map((slide, idx) => {
                const isActive = idx === activeSlide;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={slide.label}
                    title={slide.label}
                    onClick={() => handleSelectSlide(idx)}
                    className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                      isActive
                        ? 'w-7 bg-amber-300 shadow-xs'
                        : 'w-2 bg-white/35 hover:bg-white/65'
                    }`}
                  />
                );
              })}
            </div>

            <span className="text-[11px] font-semibold text-blue-200/80">
              {currentSlide.label}
            </span>
          </div>
        </div>

        {/* Bottom Copyright */}
        <div className="relative z-10 text-xs text-blue-200/70 font-medium">
          Mini Scrum • Đồng hành cùng quy trình Agile của đội ngũ
        </div>
      </aside>

      {/* RIGHT PANEL: AUTH FORM */}
      <main className="lg:col-span-6 lg:h-full lg:overflow-y-auto custom-scrollbar flex flex-col items-center justify-center p-4 sm:p-6 relative min-h-screen lg:min-h-0">
        <div className="absolute top-4 right-4 sm:top-5 sm:right-5 z-30">
          <ThemeToggle />
        </div>

        <div className="lg:hidden mb-5 mt-8">
          <BrandLogo variant="full" size="md" subtitle="Agile Sprint Workspace" />
        </div>

        <div className="w-full max-w-[440px] my-auto bg-surface-container-lowest dark:bg-[#161b24] rounded-2xl border border-outline-variant/60 dark:border-[#2d3748] shadow-xl shadow-slate-900/5 dark:shadow-black/30 p-5 sm:p-6 z-10">
          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-container-low dark:bg-[#1e2532] border border-outline-variant/40 dark:border-[#2d3748] mb-4">
            <Link
              to="/login"
              className={`min-h-[40px] rounded-lg flex items-center justify-center gap-1.5 text-xs font-bold transition-all ${
                isLogin
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">login</span>
              <span>Đăng nhập</span>
            </Link>
            <Link
              to="/register"
              className={`min-h-[40px] rounded-lg flex items-center justify-center gap-1.5 text-xs font-bold transition-all ${
                !isLogin
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">person_add</span>
              <span>Đăng ký</span>
            </Link>
          </div>

          <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight font-['Manrope']">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5 mb-4">
            {subtitle}
          </p>

          {children}

          <div className="mt-4 pt-4 border-t border-outline-variant/40 dark:border-[#2d3748] text-center">
            {isLogin ? (
              <p className="text-xs sm:text-sm text-on-surface-variant font-medium">
                Chưa có tài khoản?{' '}
                <Link
                  to="/register"
                  className="text-primary font-bold hover:underline underline-offset-4"
                >
                  Đăng ký ngay
                </Link>
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-on-surface-variant font-medium">
                Đã có tài khoản?{' '}
                <Link
                  to="/login"
                  className="text-primary font-bold hover:underline underline-offset-4"
                >
                  Đăng nhập ngay
                </Link>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
