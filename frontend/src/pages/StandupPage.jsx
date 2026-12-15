import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import MainLayout from '../components/MainLayout';
import AppHeader from '../components/AppHeader';
import StandupHistory from '../components/StandupHistory';
import QuickDailyStandupForm from '../components/QuickDailyStandupForm';
import OpenBlockersPanel from '../components/OpenBlockersPanel';
import DailyDigestBoard from '../components/DailyDigestBoard';
import DailyStreakCard from '../components/DailyStreakCard';
import WeeklyMoodChart from '../components/WeeklyMoodChart';
import { 
    getSprintDailyStandups, 
    checkSprintTodayStandup, 
    getProjectStandups, 
    checkTodayStandup,
    getSprintBlockers,
    getMyDailyStreak,
    updateProjectSettings
} from '../services/standupService';
import api from '../services/api';
import { toast } from 'react-hot-toast';

export default function StandupPage() {
    const { projectId } = useParams();
    const [standups, setStandups] = useState([]);
    const [members, setMembers] = useState([]);
    const [project, setProject] = useState(null);
    const [sprints, setSprints] = useState([]);
    const [selectedSprint, setSelectedSprint] = useState(null);
    const [todayStandup, setTodayStandup] = useState(null);
    const [userRole, setUserRole] = useState('MEMBER');
    const [activeTab, setActiveTab] = useState('submit'); // 'submit' | 'history' | 'blockers'
    const [alreadySubmitted, setAlreadySubmitted] = useState(false);
    const [openBlockerCount, setOpenBlockerCount] = useState(0);
    const [dailyStreak, setDailyStreak] = useState(null);
    const [loading, setLoading] = useState(true);
    const [filterMemberId, setFilterMemberId] = useState('ALL');
    const [filterDate, setFilterDate] = useState('');
    const [filterBlockedOnly, setFilterBlockedOnly] = useState(false);
    // US47: Cấu hình nhanh giờ nhắc nhẹ Daily trên StandupPage (SM/PO)
    const [editingReminderTime, setEditingReminderTime] = useState(false);
    const [reminderTimeDraft, setReminderTimeDraft] = useState('09:00');
    const [savingReminderTime, setSavingReminderTime] = useState(false);

    useEffect(() => {
        loadData();
    }, [projectId]);

    const loadData = async () => {
        setLoading(true);
        try {
            const [projectRes, membersRes, roleRes, sprintsRes] = await Promise.all([
                api.get(`/project/${projectId}`),
                api.get(`/project/${projectId}/members`),
                api.get(`/project/${projectId}/role`),
                api.get(`/project/${projectId}/sprints`).catch(() => ({ data: [] }))
            ]);

            setProject(projectRes.data);
            setReminderTimeDraft(projectRes.data?.dailyReminderTime || '09:00');
            setMembers(membersRes.data || []);
            setUserRole(roleRes.data?.role || 'MEMBER');

            const sprintList = sprintsRes.data || [];
            setSprints(sprintList);

            // Tìm Sprint đang ACTIVE, nếu không có lấy Sprint đầu tiên
            const activeSprint = sprintList.find(s => s.status === 'ACTIVE') || (sprintList.length > 0 ? sprintList[0] : null);
            setSelectedSprint(activeSprint);

            if (activeSprint) {
                // Tải dữ liệu Daily theo Sprint, số Blocker đang mở & Sprint Daily Streak
                const [statusRes, dailyRes, blockersRes, streakRes] = await Promise.all([
                    checkSprintTodayStandup(activeSprint.id).catch(() => ({ submitted: false, standup: null })),
                    getSprintDailyStandups(activeSprint.id).catch(() => ({ standups: [] })),
                    getSprintBlockers(activeSprint.id, 'OPEN').catch(() => ({ blockers: [] })),
                    getMyDailyStreak(activeSprint.id).catch(() => null)
                ]);

                setAlreadySubmitted(Boolean(statusRes.submitted));
                setTodayStandup(statusRes.standup || null);
                setStandups(dailyRes.standups || []);
                setOpenBlockerCount(blockersRes.blockers?.length || 0);
                setDailyStreak(streakRes);

                if ((roleRes.data?.role === 'SM' || roleRes.data?.role === 'PO') && statusRes.submitted) {
                    setActiveTab('history');
                }
            } else {
                // Fallback theo Project cũ nếu dự án chưa tạo Sprint nào
                const [statusRes, projectStandupsRes] = await Promise.all([
                    checkTodayStandup(projectId).catch(() => ({ submitted: false })),
                    getProjectStandups(projectId).catch(() => [])
                ]);

                setAlreadySubmitted(Boolean(statusRes.submitted));
                setStandups(projectStandupsRes || []);
            }
        } catch (err) {
            console.error("Lỗi tải dữ liệu standup:", err);
        } finally {
            setLoading(false);
        }
    };

    // Khi người dùng chuyển đổi Sprint trong tab Lịch sử
    const handleSelectSprint = async (sprintId) => {
        const found = sprints.find(s => s.id === sprintId);
        setSelectedSprint(found);
        if (found) {
            try {
                const [dailyRes, blockersRes, streakRes] = await Promise.all([
                    getSprintDailyStandups(found.id).catch(() => ({ standups: [] })),
                    getSprintBlockers(found.id, 'OPEN').catch(() => ({ blockers: [] })),
                    getMyDailyStreak(found.id).catch(() => null)
                ]);
                setStandups(dailyRes.standups || []);
                setOpenBlockerCount(blockersRes.blockers?.length || 0);
                setDailyStreak(streakRes);
            } catch (err) {
                console.error("Lỗi tải lịch sử sprint:", err);
            }
        }
    };

    // Callback khi gửi Daily thành công từ QuickDailyStandupForm
    const handleDailySubmittedSuccess = async (createdStandup) => {
        setTodayStandup(createdStandup);
        setAlreadySubmitted(true);

        // Cập nhật lại danh sách lịch sử & đếm Blocker
        const targetSprintId = selectedSprint?.id || activeSprint?.id;
        if (targetSprintId) {
            try {
                const [res, blockersRes, streakRes] = await Promise.all([
                    getSprintDailyStandups(targetSprintId).catch(() => ({ standups: [] })),
                    getSprintBlockers(targetSprintId, 'OPEN').catch(() => ({ blockers: [] })),
                    getMyDailyStreak(targetSprintId).catch(() => null)
                ]);
                setStandups(res.standups || []);
                setOpenBlockerCount(blockersRes.blockers?.length || 0);
                if (streakRes) setDailyStreak(streakRes);
            } catch (err) {
                console.error("Lỗi cập nhật lịch sử sau khi submit:", err);
            }
        }
    };

    // Callback khi SM/PO giải quyết Blocker từ OpenBlockersPanel
    const handleBlockerResolved = async () => {
        const targetSprintId = selectedSprint?.id || activeSprint?.id;
        if (targetSprintId) {
            try {
                const [res, blockersRes, streakRes] = await Promise.all([
                    getSprintDailyStandups(targetSprintId).catch(() => ({ standups: [] })),
                    getSprintBlockers(targetSprintId, 'OPEN').catch(() => ({ blockers: [] })),
                    getMyDailyStreak(targetSprintId).catch(() => null)
                ]);
                setStandups(res.standups || []);
                setOpenBlockerCount(blockersRes.blockers?.length || 0);
                if (streakRes) setDailyStreak(streakRes);
            } catch (err) {
                console.error("Lỗi cập nhật sau khi giải quyết blocker:", err);
            }
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-surface">
                <div className="w-12 h-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
            </div>
        );
    }

    const activeSprint = sprints.find(s => s.status === 'ACTIVE');
    const canManageReminder = userRole === 'SM' || userRole === 'PO';

    const handleSaveQuickReminderTime = async () => {
        setSavingReminderTime(true);
        try {
            const res = await updateProjectSettings(projectId, {
                dailyReminderTime: reminderTimeDraft || null,
                dailyReminderEnabled: Boolean(reminderTimeDraft)
            });
            setProject(prev => ({
                ...prev,
                dailyReminderTime: res.dailyReminderTime,
                dailyReminderEnabled: res.dailyReminderEnabled
            }));
            setEditingReminderTime(false);
            toast.success(
                res.dailyReminderTime
                    ? `Đã đặt giờ nhắc Daily: ${res.dailyReminderTime} (±15 phút trong Sprint Active)`
                    : 'Đã tắt nhắc nhẹ Daily'
            );
        } catch (err) {
            toast.error(err.response?.data?.error || 'Không thể lưu giờ nhắc Daily');
        } finally {
            setSavingReminderTime(false);
        }
    };

    return (
        <MainLayout
            projectId={projectId}
            activePage="Standup"
            header={
                <AppHeader
                    projectId={projectId}
                    leftContent={
                        <div className="flex items-center gap-2 min-w-0">
                            <h1 className="text-sm sm:text-base md:text-lg font-bold text-on-surface truncate font-['Manrope']">
                                Daily Stand-up
                            </h1>
                            {project?.name && (
                                <span className="hidden sm:inline-block px-2 py-0.5 bg-primary/10 text-primary rounded-md text-[11px] font-semibold truncate max-w-[140px]">
                                    {project.name}
                                </span>
                            )}
                            {activeSprint && (
                                <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 rounded-md text-[11px] font-semibold shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                    {activeSprint.name}
                                </span>
                            )}
                        </div>
                    }
                    actions={
                        <div className="flex items-center">
                            {editingReminderTime && canManageReminder ? (
                                <div className="flex items-center gap-1 bg-surface-container-low dark:bg-[#1e2532] border border-sky-500/40 px-2 py-1 rounded-lg">
                                    <input
                                        type="time"
                                        value={reminderTimeDraft}
                                        onChange={(e) => setReminderTimeDraft(e.target.value)}
                                        className="bg-transparent text-xs font-mono font-bold text-on-surface focus:outline-none w-20"
                                    />
                                    <button
                                        type="button"
                                        disabled={savingReminderTime}
                                        onClick={handleSaveQuickReminderTime}
                                        className="px-2 py-1 rounded-md bg-primary text-on-primary text-[11px] font-semibold cursor-pointer"
                                    >
                                        {savingReminderTime ? '...' : 'Lưu'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setEditingReminderTime(false)}
                                        className="p-0.5 text-on-surface-variant hover:text-on-surface cursor-pointer"
                                    >
                                        <span className="material-symbols-outlined text-sm">close</span>
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => canManageReminder && setEditingReminderTime(true)}
                                    className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                                        project?.dailyReminderEnabled && project?.dailyReminderTime
                                            ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25'
                                            : 'bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant border-outline-variant/60 dark:border-[#2d3748]'
                                    } ${canManageReminder ? 'hover:bg-sky-500/20 cursor-pointer' : 'cursor-default'}`}
                                    title={canManageReminder ? 'Nhấn để chỉnh giờ nhắc nhẹ Daily (±15 phút trong Sprint Active)' : 'Lịch nhắc nhẹ Daily của dự án'}
                                >
                                    <span className="material-symbols-outlined text-[15px] text-sky-500">notifications_active</span>
                                    <span className="hidden sm:inline">
                                        {project?.dailyReminderEnabled && project?.dailyReminderTime
                                            ? `Nhắc: ${project.dailyReminderTime}`
                                            : 'Chưa đặt giờ nhắc'}
                                    </span>
                                    <span className="sm:hidden tabular-nums">
                                        {project?.dailyReminderEnabled && project?.dailyReminderTime
                                            ? project.dailyReminderTime
                                            : 'Nhắc'}
                                    </span>
                                    {canManageReminder && (
                                        <span className="material-symbols-outlined text-[12px] opacity-75">edit</span>
                                    )}
                                </button>
                            )}
                        </div>
                    }
                />
            }
        >
            <div className="max-w-6xl mx-auto py-2 md:py-4">
                {/* Banner Chuỗi Daily Liên Tiếp (Sprint Daily Streak) */}
                {dailyStreak && (
                    <div className="max-w-4xl mx-auto mb-5">
                        <DailyStreakCard streak={dailyStreak} variant="compact" showAction={false} />
                    </div>
                )}

                {/* Tab Switcher (trái-sang-phải trên Mobile để không cắt mất 2 đầu) */}
                <div className="flex justify-start md:justify-center mb-5 md:mb-7 overflow-x-auto no-scrollbar border-b border-outline-variant/60 dark:border-[#2d3748]">
                    <div className="flex gap-1 min-w-fit">
                        <button 
                            type="button"
                            onClick={() => setActiveTab('digest')}
                            className={`min-h-[40px] flex items-center gap-1.5 px-3 md:px-4 py-2 border-b-2 font-medium text-xs md:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none ${activeTab === 'digest' ? 'border-primary text-on-surface font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}
                        >
                            <span className="material-symbols-outlined text-[17px]">newspaper</span>
                            <span>Bản tin hôm nay</span>
                        </button>

                        <button 
                            type="button"
                            onClick={() => setActiveTab('mood')}
                            className={`min-h-[40px] flex items-center gap-1.5 px-3 md:px-4 py-2 border-b-2 font-medium text-xs md:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none ${activeTab === 'mood' ? 'border-primary text-on-surface font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}
                        >
                            <span className="material-symbols-outlined text-[17px]">bar_chart</span>
                            <span>Mood tuần</span>
                        </button>

                        <button 
                            type="button"
                            onClick={() => setActiveTab('submit')}
                            className={`min-h-[40px] flex items-center gap-1.5 px-3 md:px-4 py-2 border-b-2 font-medium text-xs md:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none ${activeTab === 'submit' ? 'border-primary text-on-surface font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}
                        >
                            <span className="material-symbols-outlined text-[17px]">bolt</span>
                            <span>Quick Daily Form</span>
                        </button>
                        
                        <button 
                            type="button"
                            onClick={() => setActiveTab('history')}
                            className={`min-h-[40px] flex items-center gap-1.5 px-3 md:px-4 py-2 border-b-2 font-medium text-xs md:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none ${activeTab === 'history' ? 'border-primary text-on-surface font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}
                        >
                            <span className="material-symbols-outlined text-[17px]">history</span>
                            <span>Lịch sử</span>
                            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${activeTab === 'history' ? 'bg-primary/15 text-primary font-semibold' : 'bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant'}`}>
                                {standups.length}
                            </span>
                        </button>

                        <button 
                            type="button"
                            onClick={() => setActiveTab('blockers')}
                            className={`min-h-[40px] flex items-center gap-1.5 px-3 md:px-4 py-2 border-b-2 font-medium text-xs md:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none ${activeTab === 'blockers' ? 'border-red-500 text-red-600 dark:text-red-400 font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}
                        >
                            <span className="material-symbols-outlined text-[17px]">crisis_alert</span>
                            <span>Ai đang kẹt</span>
                            {openBlockerCount > 0 ? (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-600 text-white tabular-nums">
                                    {openBlockerCount}
                                </span>
                            ) : (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant tabular-nums">
                                    0
                                </span>
                            )}
                        </button>
                    </div>
                </div>

                <div className="animate-in fade-in duration-500">
                    {activeTab === 'digest' ? (
                        <div className="max-w-6xl mx-auto">
                            {/* Component Bản tin hôm nay (Daily Digest / Team Standup Board - AC1, AC2) */}
                            <DailyDigestBoard 
                                projectId={projectId}
                                sprintId={selectedSprint?.id || activeSprint?.id}
                                sprintName={selectedSprint?.name || activeSprint?.name}
                                userRole={userRole}
                                members={members}
                            />
                        </div>
                    ) : activeTab === 'mood' ? (
                        <div className="max-w-6xl mx-auto space-y-4">
                            {sprints.length > 1 && (
                                <div className="flex justify-end">
                                    <select
                                        value={selectedSprint?.id || ''}
                                        onChange={(e) => handleSelectSprint(e.target.value)}
                                        className="bg-surface-container-high border border-outline-variant/15 rounded-xl px-4 py-2 text-xs font-bold text-on-surface outline-none cursor-pointer"
                                    >
                                        {sprints.map(s => (
                                            <option key={s.id} value={s.id}>
                                                {s.name} {s.status === 'ACTIVE' ? '🟢 (ACTIVE)' : `(${s.status})`}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            <WeeklyMoodChart
                                projectId={projectId}
                                sprintId={selectedSprint?.id || activeSprint?.id}
                                sprintName={selectedSprint?.name || activeSprint?.name}
                                userRole={userRole}
                            />
                        </div>
                    ) : activeTab === 'submit' ? (
                        <div className="max-w-2xl mx-auto">
                            {/* Component Quick Daily Standup Form (3 Fields) */}
                            <QuickDailyStandupForm 
                                sprintId={activeSprint?.id || selectedSprint?.id}
                                sprintName={activeSprint?.name || selectedSprint?.name || 'Sprint hiện tại'}
                                sprintStatus={activeSprint?.status || selectedSprint?.status || 'PLANNED'}
                                existingStandup={todayStandup}
                                onSuccess={handleDailySubmittedSuccess}
                            />
                        </div>
                    ) : activeTab === 'blockers' ? (
                        <div className="max-w-4xl mx-auto">
                            {/* Component Danh sách Blocker đang mở & Gỡ Blocker */}
                            <OpenBlockersPanel 
                                sprintId={selectedSprint?.id || activeSprint?.id}
                                sprintName={selectedSprint?.name || activeSprint?.name}
                                userRole={userRole}
                                onBlockerResolved={handleBlockerResolved}
                            />
                        </div>
                    ) : (
                        <div className="max-w-4xl mx-auto">
                            <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 px-4 gap-6">
                                <div>
                                    <h2 className="text-2xl font-black text-on-surface tracking-tight">Dòng thời gian Stand-up</h2>
                                    <p className="text-sm text-on-surface-variant opacity-70 font-medium">Theo dõi tiến độ và giải quyết khó khăn của cả team trong Sprint</p>
                                </div>
                                
                                {/* Filters */}
                                <div className="flex flex-wrap items-center gap-3">
                                    {/* Sprint Selector Filter */}
                                    {sprints.length > 0 && (
                                        <div className="relative group">
                                            <select 
                                                value={selectedSprint?.id || ''}
                                                onChange={(e) => handleSelectSprint(e.target.value)}
                                                className="appearance-none bg-surface-container-high border border-outline-variant/10 rounded-xl pl-10 pr-8 py-2 text-xs font-bold text-on-surface-variant focus:ring-2 focus:ring-primary/20 outline-none transition-all cursor-pointer hover:bg-surface-container-highest"
                                            >
                                                {sprints.map(s => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.name} {s.status === 'ACTIVE' ? '🟢 (ACTIVE)' : `(${s.status})`}
                                                    </option>
                                                ))}
                                            </select>
                                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant opacity-60">directions_run</span>
                                            <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant opacity-60 pointer-events-none group-hover:translate-y-[-40%] transition-transform">expand_more</span>
                                        </div>
                                    )}

                                    {/* Member Filter */}
                                    <div className="relative group">
                                        <select 
                                            value={filterMemberId}
                                            onChange={(e) => setFilterMemberId(e.target.value)}
                                            className="appearance-none bg-surface-container-high border border-outline-variant/10 rounded-xl pl-10 pr-8 py-2 text-xs font-bold text-on-surface-variant focus:ring-2 focus:ring-primary/20 outline-none transition-all cursor-pointer hover:bg-surface-container-highest"
                                        >
                                            <option value="ALL">Tất cả thành viên</option>
                                            {members.map(m => (
                                                <option key={m.userId} value={m.userId}>{m.user?.fullName || m.user?.email || 'Thành viên'}</option>
                                            ))}
                                        </select>
                                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant opacity-60">person</span>
                                        <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant opacity-60 pointer-events-none group-hover:translate-y-[-40%] transition-transform">expand_more</span>
                                    </div>

                                    {/* Date Filter */}
                                    <div className="relative">
                                        <input 
                                            type="date"
                                            value={filterDate}
                                            onChange={(e) => setFilterDate(e.target.value)}
                                            className="bg-surface-container-high border border-outline-variant/10 rounded-xl pl-10 pr-4 py-2 text-xs font-bold text-on-surface-variant focus:ring-2 focus:ring-primary/20 outline-none transition-all cursor-pointer hover:bg-surface-container-highest appearance-none min-h-[36px]"
                                        />
                                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant opacity-60">calendar_month</span>
                                        {filterDate && (
                                            <button 
                                                onClick={() => setFilterDate('')}
                                                className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded-full hover:bg-error/10 text-error transition-colors"
                                            >
                                                <span className="material-symbols-outlined text-[14px]">close</span>
                                            </button>
                                        )}
                                    </div>

                                    {/* NÚT LỌC NHANH: CHỈ XEM NGƯỜI ĐANG KẸT (Tùy chọn nâng cao) */}
                                    <button
                                        type="button"
                                        onClick={() => setFilterBlockedOnly(!filterBlockedOnly)}
                                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                                            filterBlockedOnly 
                                                ? 'bg-red-600 text-white border-red-600 shadow-sm shadow-red-500/20' 
                                                : 'bg-surface-container-high border-outline-variant/10 text-on-surface-variant hover:bg-surface-container-highest'
                                        }`}
                                        title="Chỉ hiển thị các thành viên bật cờ Đang kẹt (cần hỗ trợ)"
                                    >
                                        <span className="material-symbols-outlined text-sm">
                                            {filterBlockedOnly ? 'report' : 'support_agent'}
                                        </span>
                                        <span>Chỉ người đang kẹt</span>
                                        {standups.filter(s => s.blocked).length > 0 && (
                                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                                                filterBlockedOnly ? 'bg-white text-red-600' : 'bg-red-500/20 text-red-600'
                                            }`}>
                                                {standups.filter(s => s.blocked).length}
                                            </span>
                                        )}
                                    </button>
                                </div>
                            </div>
                            
                            <StandupHistory 
                                standups={standups.filter(log => {
                                    const matchMember = filterMemberId === 'ALL' || log.userId === filterMemberId;
                                    const rawDate = log.reportDate || log.date || log.createdAt || '';
                                    const matchDate = !filterDate || String(rawDate).startsWith(filterDate);
                                    const matchBlocked = !filterBlockedOnly || Boolean(log.blocked);
                                    return matchMember && matchDate && matchBlocked;
                                })} 
                                members={members}
                                isMoodAnonymous={Boolean(project?.isMoodAnonymous)}
                            />
                        </div>
                    )}
                </div>
            </div>
        </MainLayout>
    );
}
