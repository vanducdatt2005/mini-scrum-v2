import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import MainLayout from '../components/MainLayout';
import api, { getHallOfEstimate, updateMyPokerProfile, getAvatarUrl } from '../services/api';
import { toast } from 'react-hot-toast';

const PRESET_PROJECT_AVATARS = [
  '🦊', '🐼', '🦄', '🚀', '🧙‍♂️', '🥷',
  '🐱', '🤖', '🦁', '🐸', '🦉', '🎯',
  '⚡', '🔥', '💎', '🍀'
];

function isImageAvatar(avatar) {
  if (!avatar) return false;
  return avatar.startsWith('/') || avatar.startsWith('http://') || avatar.startsWith('https://') || avatar.startsWith('data:');
}

function ProjectAvatar({ avatar, nickname, size = 'md' }) {
  const sizeClasses = {
    sm: 'w-9 h-9 text-base',
    md: 'w-11 h-11 text-xl',
    lg: 'w-16 h-16 text-3xl',
    xl: 'w-20 h-20 text-4xl'
  }[size] || 'w-11 h-11 text-xl';

  if (avatar && !isImageAvatar(avatar)) {
    return (
      <div className={`${sizeClasses} rounded-full bg-gradient-to-br from-amber-100 via-orange-100 to-rose-100 border-2 border-amber-300/70 flex items-center justify-center shadow-sm shrink-0 select-none`}>
        <span>{avatar}</span>
      </div>
    );
  }

  if (avatar && isImageAvatar(avatar)) {
    return (
      <div className={`${sizeClasses} rounded-full overflow-hidden border-2 border-primary/30 bg-primary/10 shadow-sm shrink-0`}>
        <img src={getAvatarUrl(avatar)} alt={nickname || 'Avatar'} className="w-full h-full object-cover" />
      </div>
    );
  }

  return (
    <div className={`${sizeClasses} rounded-full bg-gradient-to-br from-primary to-primary-container text-white font-black flex items-center justify-center shadow-sm shrink-0`}>
      {(nickname || 'T').charAt(0).toUpperCase()}
    </div>
  );
}

export default function HallOfEstimatePage() {
  const { projectId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);
  const [selectedSprintId, setSelectedSprintId] = useState('');

  // Modal chỉnh Nickname & Avatar Project (AC2)
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [nicknameInput, setNicknameInput] = useState('');
  const [avatarInput, setAvatarInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Tự động chọn project đầu tiên nếu vào /hall-of-estimate không có projectId
  useEffect(() => {
    if (!projectId) {
      api.get('/project')
        .then((res) => {
          if (res.data && Array.isArray(res.data) && res.data.length > 0) {
            navigate(`/projects/${res.data[0].id}/hall-of-estimate`, { replace: true });
          } else {
            navigate('/dashboard', { replace: true });
          }
        })
        .catch(() => navigate('/dashboard', { replace: true }));
    }
  }, [projectId, navigate]);

  const fetchHallOfEstimate = useCallback(async (sprintIdParam = '') => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getHallOfEstimate(projectId, sprintIdParam || undefined);
      setData(res.data);
      if (res.data?.myProfile) {
        setNicknameInput(res.data.myProfile.nickname || '');
        setAvatarInput(res.data.myProfile.projectAvatar || '');
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Không thể tải Bảng xếp hạng Hall of Estimate';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchHallOfEstimate(selectedSprintId);
  }, [projectId, selectedSprintId, fetchHallOfEstimate]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!projectId) return;
    setSavingProfile(true);
    try {
      await updateMyPokerProfile(projectId, {
        nickname: nicknameInput.trim(),
        projectAvatar: avatarInput.trim()
      });
      toast.success('Đã cập nhật Nickname & Avatar trong Project!');
      setShowProfileModal(false);
      await fetchHallOfEstimate(selectedSprintId);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Lỗi khi lưu hồ sơ Project');
    } finally {
      setSavingProfile(false);
    }
  };

  const leaderboard = data?.leaderboard || [];
  const topThree = leaderboard.filter((item) => item.sessionsParticipated > 0).slice(0, 3);
  const recentSessions = data?.recentClosedSessions || [];
  const totalParticipants = leaderboard.filter((item) => item.sessionsParticipated > 0).length;

  return (
    <MainLayout activePage="Hall of Estimate" projectId={projectId}>
      <div className="max-w-6xl mx-auto py-4 md:py-8 px-4 md:px-6 font-['Inter'] space-y-6">
        {/* HEADER + DISCLAIMER (AC1) */}
        <div className="bg-surface-container-lowest rounded-3xl p-6 md:p-8 border border-outline-variant/20 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-md shrink-0">
                  <span className="material-symbols-outlined text-2xl">emoji_events</span>
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-2xl md:text-3xl font-black text-on-surface font-['Manrope'] tracking-tight">
                      Hall of Estimate
                    </h1>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-800 border border-amber-500/30">
                      Mini-game Vui
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant font-medium mt-0.5">
                    Xếp hạng thành viên đoán trúng Trung vị (Median) nhiều nhất qua các phiên Poker đã đóng trong Sprint
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Bộ lọc Sprint / Toàn bộ Project */}
              <div className="flex items-center gap-2 bg-surface-container px-3 py-2 rounded-2xl border border-outline-variant/20">
                <span className="material-symbols-outlined text-sm text-primary">sprint</span>
                <select
                  value={selectedSprintId || (data?.scope === 'ALL' ? 'ALL' : data?.sprint?.id || 'ALL')}
                  onChange={(e) => setSelectedSprintId(e.target.value)}
                  className="bg-transparent text-xs font-bold text-on-surface focus:outline-none cursor-pointer pr-1"
                  aria-label="Chọn Sprint"
                >
                  <option value="ALL">Tất cả phiên Poker (Sprint &amp; Backlog)</option>
                  {(data?.sprints || []).map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.status === 'ACTIVE' ? 'Đang chạy' : sp.status === 'COMPLETED' ? 'Hoàn thành' : sp.status})
                    </option>
                  ))}
                </select>
              </div>

              {/* Nút đổi Nickname & Avatar Project (AC2) */}
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="px-4 py-2 rounded-2xl bg-primary text-white hover:bg-primary/90 active:scale-95 transition-all text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <span className="material-symbols-outlined text-sm">face</span>
                <span>Đổi Nickname &amp; Avatar</span>
              </button>
            </div>
          </div>

          {/* AC1: BANNER GHI RÕ "KHÔNG ẢNH HƯỞNG ĐIỂM MÔN" */}
          <div className="mt-5 p-3.5 rounded-2xl bg-gradient-to-r from-indigo-500/10 via-sky-500/10 to-emerald-500/10 border border-indigo-500/25 flex items-center gap-3">
            <span className="material-symbols-outlined text-indigo-600 text-xl shrink-0">info</span>
            <p className="text-xs font-bold text-indigo-950 leading-relaxed">
              {data?.disclaimer || 'Bảng xếp hạng chỉ mang tính chất giải trí, không ảnh hưởng điểm môn học phần.'}{' '}
              <span className="font-medium text-indigo-800">
                (Chỉ hiển thị nickname &amp; avatar đã chọn trong Project.)
              </span>
            </p>
          </div>
        </div>

        {/* LOADING / ERROR */}
        {loading ? (
          <div className="bg-surface-container-lowest rounded-3xl p-16 border border-outline-variant/20 flex flex-col items-center justify-center text-on-surface-variant">
            <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin mb-3" />
            <span className="text-xs font-bold">Đang tổng hợp bảng xếp hạng Sprint...</span>
          </div>
        ) : error ? (
          <div className="bg-surface-container-lowest rounded-3xl p-10 border border-error/20 text-center">
            <span className="material-symbols-outlined text-4xl text-error mb-2">error_outline</span>
            <p className="text-sm font-bold text-error">{error}</p>
          </div>
        ) : (
          <>
            {/* KPI CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-2xl">style</span>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-outline uppercase tracking-wider">Phiên Poker Closed</div>
                  <div className="text-2xl font-black font-mono text-on-surface">{data?.totalClosedSessions ?? 0}</div>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-2xl">groups</span>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-outline uppercase tracking-wider">Thành viên đã vote</div>
                  <div className="text-2xl font-black font-mono text-on-surface">{totalParticipants}</div>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-2xl">workspace_premium</span>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-outline uppercase tracking-wider">Quán quân hiện tại</div>
                  <div className="text-base font-black text-on-surface truncate">
                    {topThree[0] ? `${topThree[0].nickname} (${topThree[0].medianHits} lần)` : 'Chưa có dữ liệu'}
                  </div>
                </div>
              </div>
            </div>

            {/* TOP 3 PODIUM */}
            {topThree.length > 0 && (
              <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl border border-outline-variant/20 shadow-sm">
                <h2 className="text-sm font-black uppercase tracking-wider text-primary flex items-center gap-2 mb-6">
                  <span className="material-symbols-outlined text-lg text-amber-500">military_tech</span>
                  <span>Bục vinh danh Top Trung vị</span>
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {topThree.map((item, idx) => {
                    const podiumStyles = [
                      'bg-gradient-to-b from-amber-50 to-amber-100/40 border-amber-400/60 ring-2 ring-amber-400/20 md:order-2 md:pb-8',
                      'bg-gradient-to-b from-slate-50 to-slate-100/50 border-slate-300 md:order-1',
                      'bg-gradient-to-b from-orange-50/70 to-orange-100/30 border-orange-300/70 md:order-3'
                    ][idx];
                    const badgeLabels = ['🥇 Hạng 1', '🥈 Hạng 2', '🥉 Hạng 3'][idx];

                    return (
                      <div
                        key={item.memberId}
                        className={`p-5 rounded-3xl border-2 flex flex-col items-center text-center shadow-sm transition-transform hover:-translate-y-1 ${podiumStyles}`}
                      >
                        <span className="text-xs font-black px-3 py-1 rounded-full bg-white/90 text-on-surface border border-outline-variant/20 shadow-2xs mb-3">
                          {badgeLabels}
                        </span>

                        <ProjectAvatar avatar={item.avatar} nickname={item.nickname} size="lg" />

                        <div className="mt-3 flex items-center gap-1.5 justify-center max-w-full">
                          <h3 className="font-black text-base text-on-surface truncate">{item.nickname}</h3>
                          {item.isMe && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-primary text-white uppercase shrink-0">
                              Bạn
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-baseline gap-1">
                          <span className="text-3xl font-black font-mono text-primary">{item.medianHits}</span>
                          <span className="text-xs font-bold text-on-surface-variant">lần trúng trung vị</span>
                        </div>

                        <div className="mt-1.5 text-[11px] font-semibold text-on-surface-variant">
                          Chính xác {item.hitRate}% ({item.medianHits}/{item.sessionsParticipated} phiên)
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* BẢNG XẾP HẠNG ĐẦY ĐỦ */}
            <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant/20 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-outline-variant/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-on-surface flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-lg">leaderboard</span>
                    <span>
                      {data?.scope === 'ALL'
                        ? 'Bảng xếp hạng: Tất cả phiên Poker (Sprint & Backlog)'
                        : `Bảng xếp hạng Sprint: ${data?.sprint?.name || 'Chưa có Sprint'}`}
                    </span>
                  </h2>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    Xếp hạng theo số lần vote bằng đúng Trung vị số của các phiên Poker đã Closed (không tính lá đặc biệt, không ảnh hưởng điểm môn).
                  </p>
                </div>
              </div>

              {data?.totalClosedSessions === 0 ? (
                <div className="p-12 text-center">
                  <span className="material-symbols-outlined text-5xl text-outline/40 mb-3">casino</span>
                  <h3 className="text-sm font-bold text-on-surface">Chưa có phiên Poker Closed nào trong Sprint này</h3>
                  <p className="text-xs text-on-surface-variant mt-1 max-w-md mx-auto">
                    Hãy mở phòng Planning Poker cho các User Story trong Sprint, cùng vote, lật bài và nhấn &quot;Chốt Story Points &amp; Đóng&quot; để bảng xếp hạng bắt đầu tính điểm vui nhé!
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-container/50 text-[10px] font-black uppercase tracking-wider text-outline border-b border-outline-variant/15">
                        <th className="py-3.5 px-5 w-20 text-center">Hạng</th>
                        <th className="py-3.5 px-5">Thành viên (Project Nickname)</th>
                        <th className="py-3.5 px-5 text-center">Trúng Trung vị</th>
                        <th className="py-3.5 px-5 text-center">Phiên đã vote</th>
                        <th className="py-3.5 px-5 text-center">Tỷ lệ khớp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/10 text-xs">
                      {leaderboard.map((item) => (
                        <tr
                          key={item.memberId}
                          className={`transition-colors ${
                            item.isMe ? 'bg-primary/5 hover:bg-primary/10' : 'hover:bg-surface-container/30'
                          }`}
                        >
                          <td className="py-4 px-5 text-center font-mono font-black text-sm">
                            {item.rank === 1 && item.medianHits > 0
                              ? '🥇'
                              : item.rank === 2 && item.medianHits > 0
                              ? '🥈'
                              : item.rank === 3 && item.medianHits > 0
                              ? '🥉'
                              : `#${item.rank}`}
                          </td>
                          <td className="py-4 px-5">
                            <div className="flex items-center gap-3">
                              <ProjectAvatar avatar={item.avatar} nickname={item.nickname} size="sm" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-on-surface truncate">{item.nickname}</span>
                                  {item.isMe && (
                                    <span className="px-2 py-0.2 rounded-full bg-primary text-white text-[9px] font-black uppercase">
                                      Bạn
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-5 text-center">
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 font-mono font-black text-sm border border-emerald-500/20">
                              {item.medianHits}
                            </span>
                          </td>
                          <td className="py-4 px-5 text-center font-mono font-bold text-on-surface-variant">
                            {item.sessionsParticipated}
                          </td>
                          <td className="py-4 px-5 text-center">
                            <span className="font-mono font-bold text-primary">{item.hitRate}%</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* LỊCH SỬ CÁC PHIÊN POKER CLOSED TRONG SPRINT */}
            {recentSessions.length > 0 && (
              <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/20 shadow-sm">
                <h2 className="text-sm font-black uppercase tracking-wider text-on-surface flex items-center gap-2 mb-4">
                  <span className="material-symbols-outlined text-primary text-lg">history</span>
                  <span>Các phiên Poker đã đóng trong Sprint ({recentSessions.length})</span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {recentSessions.map((session) => (
                    <div
                      key={session.id}
                      className="p-4 rounded-2xl bg-surface-container/40 border border-outline-variant/20 flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                            {session.roomCode}
                          </span>
                          <h4 className="font-bold text-xs text-on-surface mt-1.5 line-clamp-1">
                            {session.storyTitle}
                          </h4>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] font-bold text-outline uppercase">Trung vị</div>
                          <div className="text-sm font-black font-mono text-emerald-600">
                            {session.medianPoints !== null && session.medianPoints !== undefined
                              ? `${session.medianPoints} SP`
                              : 'N/A'}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-outline-variant/15 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-on-surface-variant truncate">
                          {session.winnersNicknames && session.winnersNicknames.length > 0
                            ? `🎯 Trúng trung vị: ${session.winnersNicknames.join(', ')}`
                            : 'Không có ai khớp chính xác trung vị'}
                        </span>
                        {session.finalPoints !== null && session.finalPoints !== undefined && (
                          <span className="font-bold text-primary shrink-0">
                            Chốt: {session.finalPoints} SP
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL CHỈNH NICKNAME & AVATAR TRONG PROJECT (AC2) */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-3xl p-6 w-full max-w-md shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant/15 mb-4">
              <div className="flex items-center gap-2 text-primary font-bold text-base">
                <span className="material-symbols-outlined text-xl">face</span>
                <h3>Nickname &amp; Avatar trong Project</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1 rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-surface-container/50 border border-outline-variant/20">
                <ProjectAvatar
                  avatar={avatarInput || data?.myProfile?.fallbackAvatar}
                  nickname={nicknameInput || data?.myProfile?.fallbackName}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-outline">Xem trước hiển thị</div>
                  <div className="text-sm font-black text-on-surface truncate">
                    {nicknameInput.trim() || data?.myProfile?.fallbackName || 'Thành viên'}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                  Nickname hiển thị trên Hall of Estimate (tối đa 40 ký tự)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={nicknameInput}
                  onChange={(e) => setNicknameInput(e.target.value)}
                  placeholder="Ví dụ: Thần Bài, Bug Hunter, Cú Đêm..."
                  className="w-full px-4 py-2.5 rounded-xl border border-outline-variant/30 bg-surface-container-low text-on-surface text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-on-surface-variant">
                    Chọn Avatar vui trong Project
                  </label>
                  {avatarInput && (
                    <button
                      type="button"
                      onClick={() => setAvatarInput('')}
                      className="text-[11px] font-bold text-primary hover:underline"
                    >
                      Dùng ảnh đại diện tài khoản
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-8 gap-2">
                  {PRESET_PROJECT_AVATARS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setAvatarInput(emoji)}
                      className={`h-10 rounded-xl flex items-center justify-center text-xl border transition-all ${
                        avatarInput === emoji
                          ? 'bg-primary/15 border-primary ring-2 ring-primary/30 scale-105'
                          : 'bg-surface-container/60 border-outline-variant/20 hover:bg-surface-container-high'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-outline-variant/20 text-on-surface-variant hover:bg-surface-container-high transition-colors text-xs font-bold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="flex-1 py-2.5 rounded-xl bg-primary text-white font-bold text-xs shadow-md hover:bg-primary/90 active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-sm">save</span>
                  <span>{savingProfile ? 'Đang lưu...' : 'Lưu hồ sơ Project'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MainLayout>
  );
}
