/**
 * onboardingService.js
 * ---------------------------------------------------------------------------
 * Dịch vụ Onboarding thành viên mới gia nhập dự án (US109).
 *
 * - AC1: Cung cấp thông tin tổng quan dự án, vai trò, quy ước làm việc và checklist khởi đầu
 *        tự động hiển thị khi thành viên lần đầu truy cập dự án sau khi join.
 * - AC2: Lưu tiến độ từng mục checklist và cập nhật trạng thái hoàn tất để trưởng nhóm theo dõi.
 * - AC3: Hỗ trợ "Để sau" (tạm thời bỏ qua) nhưng vẫn cho phép mở lại bất kỳ lúc nào từ điều hướng dự án.
 * ---------------------------------------------------------------------------
 */

const ONBOARDING_CHECKLIST_ITEMS = [
  {
    id: 'read_overview',
    title: 'Đọc tổng quan & mục tiêu dự án',
    description: 'Nắm rõ tên dự án, mục tiêu (Goal), mô tả sản phẩm và Sprint đang hoạt động.',
    tabHint: 'overview'
  },
  {
    id: 'understand_role',
    title: 'Hiểu rõ vai trò & trách nhiệm của bạn',
    description: 'Xem quyền hạn, đầu việc chính và cách phối hợp với PO / Scrum Master / Thành viên.',
    tabHint: 'role'
  },
  {
    id: 'review_conventions',
    title: 'Nắm quy ước làm việc & giờ Daily của nhóm',
    description: 'Đọc quy ước quy trình Scrum, cách cập nhật trạng thái Task Board và lịch họp Daily.',
    tabHint: 'conventions'
  },
  {
    id: 'explore_board',
    title: 'Khám phá Backlog & Task Board',
    description: 'Làm quen với Product Backlog, User Story và các cột To Do / In Progress / Done.',
    actionLabel: 'Mở Task Board',
    actionPathSuffix: '/board'
  },
  {
    id: 'ready_standup_poker',
    title: 'Sẵn sàng tham gia Daily Stand-up & Planning Poker',
    description: 'Biết cách gửi Daily nhanh mỗi ngày và chọn nickname/lá bài khi estimate.',
    actionLabel: 'Xem trang Standup',
    actionPathSuffix: '/standup'
  }
];

const ROLE_GUIDE_MAP = {
  PO: {
    code: 'PO',
    label: 'Product Owner (PO)',
    summary: 'Chịu trách nhiệm tối ưu giá trị sản phẩm, quản lý Product Backlog và chốt Story Points.',
    responsibilities: [
      'Tạo và sắp xếp thứ tự ưu tiên User Story trong Product Backlog.',
      'Giải đáp yêu cầu, Acceptance Criteria và chốt Story Points sau Planning Poker.',
      'Quản lý thành viên, cấu hình dự án và theo dõi tiến độ Sprint.'
    ]
  },
  SM: {
    code: 'SM',
    label: 'Scrum Master (SM)',
    summary: 'Điều phối quy trình Scrum, gỡ bỏ trở ngại (Blocker) và hỗ trợ nhóm làm việc hiệu quả.',
    responsibilities: [
      'Khởi tạo/đóng Sprint, tổ chức Planning Poker và Retrospective.',
      'Theo dõi Daily Stand-up hàng ngày và xử lý các Blocker mà thành viên gặp phải.',
      'Giữ nhịp làm việc nhóm đúng quy ước và hỗ trợ thành viên mới hòa nhập.'
    ]
  },
  MEMBER: {
    code: 'MEMBER',
    label: 'Thành viên nhóm phát triển (Member)',
    summary: 'Trực tiếp thực hiện User Story/Task trong Sprint, tham gia Daily và ước lượng Planning Poker.',
    responsibilities: [
      'Nhận và cập nhật tiến độ Task trên Task Board (To Do → In Progress → Done).',
      'Gửi Daily Stand-up mỗi ngày trong Sprint Active và báo cờ "Đang kẹt" khi cần hỗ trợ.',
      'Tham gia bỏ phiếu Planning Poker và đóng góp ý kiến trong Retrospective.'
    ]
  }
};

function getRoleGuide(role) {
  const upper = String(role || 'MEMBER').toUpperCase().trim();
  if (upper === 'PO' || upper === 'PRODUCT_OWNER') return ROLE_GUIDE_MAP.PO;
  if (upper === 'SM' || upper === 'SCRUM_MASTER') return ROLE_GUIDE_MAP.SM;
  return {
    ...ROLE_GUIDE_MAP.MEMBER,
    code: upper || 'MEMBER'
  };
}

function getDefaultConventions(project) {
  const dailyTime = project?.dailyReminderEnabled && project?.dailyReminderTime
    ? `${project.dailyReminderTime} (±15 phút)`
    : 'Hằng ngày trong giờ làm việc của Sprint Active';

  return [
    {
      title: '1. Quy trình Task Board',
      detail: 'Kéo thả hoặc cập nhật trạng thái Task kịp thời: To Do → In Progress → Done (hoặc Rejected nếu hủy).'
    },
    {
      title: '2. Daily Stand-up đúng giờ',
      detail: `Cập nhật 3 nội dung (Hôm qua làm gì / Hôm nay làm gì / Khó khăn) vào khung giờ ${dailyTime}. Bật cờ "Đang kẹt" ngay nếu bị block.`
    },
    {
      title: '3. Planning Poker minh bạch',
      detail: 'Vote độc lập trước khi Lật bài (Reveal). Nếu chênh lệch lớn, chia sẻ ngắn gọn lý do ở vòng nói nhanh / chat realtime.'
    },
    {
      title: '4. Giao tiếp & Retrospective',
      detail: 'Bình luận trực tiếp trên Task/Story và @mention đồng đội khi cần phản hồi; đóng góp thẳng thắn ở buổi Retro cuối Sprint.'
    }
  ];
}

function normalizeChecklistIds(raw) {
  const validIds = new Set(ONBOARDING_CHECKLIST_ITEMS.map((i) => i.id));
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.map((x) => String(x)).filter((id) => validIds.has(id)))];
}

function computeProgressMetrics(member) {
  const completedIds = normalizeChecklistIds(member?.onboardingChecklist);
  const totalCount = ONBOARDING_CHECKLIST_ITEMS.length;
  const completedCount = completedIds.length;
  const percentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  let status = member?.onboardingStatus || 'NOT_STARTED';
  if (completedCount === totalCount && totalCount > 0) {
    status = 'COMPLETED';
  } else if (completedCount > 0 && status === 'NOT_STARTED') {
    status = 'IN_PROGRESS';
  }

  return {
    completedIds,
    completedCount,
    totalCount,
    percentage,
    status,
    startedAt: member?.onboardingStartedAt || null,
    dismissedAt: member?.onboardingDismissedAt || null,
    completedAt: member?.onboardingCompletedAt || null
  };
}

function buildOnboardingPayload({
  project,
  member,
  activeSprint,
  memberCount,
  allMembers = null,
  requesterRole,
  conventionsMeta = {}
}) {
  const progress = computeProgressMetrics(member);
  const checklist = ONBOARDING_CHECKLIST_ITEMS.map((item) => ({
    ...item,
    actionPath: item.actionPathSuffix ? `/projects/${project.id}${item.actionPathSuffix}` : null,
    completed: progress.completedIds.includes(item.id)
  }));

  // AC1 & AC3: Tự động hiển thị nếu thành viên chưa hoàn tất và chưa nhấn "Để sau"
  const shouldAutoShow =
    progress.status !== 'COMPLETED' &&
    progress.status !== 'SKIPPED' &&
    !member?.onboardingDismissedAt;

  // Thông báo quy ước / lưu ý mới từ trưởng nhóm (hiển thị ngay khi vào dự án nếu chưa xác nhận)
  const hasCustomText = Boolean(project?.onboardingConventions && project.onboardingConventions.trim());
  const updatedAtRaw = conventionsMeta?.updatedAt || project?.onboardingConventionsUpdatedAt || null;
  const seenAtRaw = conventionsMeta?.seenAt || member?.onboardingConventionsSeenAt || null;
  const updatedAtMs = updatedAtRaw ? new Date(updatedAtRaw).getTime() : 0;
  const seenAtMs = seenAtRaw ? new Date(seenAtRaw).getTime() : 0;
  const hasUnreadConventionsUpdate = Boolean(hasCustomText && updatedAtMs > 0 && seenAtMs < updatedAtMs);

  const isTeamLead = ['PO', 'SM', 'PRODUCT_OWNER', 'SCRUM_MASTER'].includes(
    String(requesterRole || member?.role || '').toUpperCase()
  );

  let teamProgress = null;
  if (isTeamLead && Array.isArray(allMembers)) {
    const membersSummary = allMembers.map((m) => {
      const mProgress = computeProgressMetrics(m);
      return {
        memberId: m.id,
        userId: m.userId,
        fullName: m.user?.fullName || m.user?.email || 'Thành viên',
        email: m.user?.email || '',
        avatar: m.user?.avatar || null,
        role: m.role,
        status: mProgress.status,
        completedCount: mProgress.completedCount,
        totalCount: mProgress.totalCount,
        percentage: mProgress.percentage,
        startedAt: mProgress.startedAt,
        dismissedAt: mProgress.dismissedAt,
        completedAt: mProgress.completedAt
      };
    });

    const completedMembers = membersSummary.filter((m) => m.status === 'COMPLETED').length;
    const inProgressMembers = membersSummary.filter((m) => m.status === 'IN_PROGRESS').length;
    const skippedMembers = membersSummary.filter((m) => m.status === 'SKIPPED').length;
    const notStartedMembers = membersSummary.filter((m) => m.status === 'NOT_STARTED').length;

    teamProgress = {
      summary: {
        totalMembers: membersSummary.length,
        completedMembers,
        inProgressMembers,
        skippedMembers,
        notStartedMembers
      },
      members: membersSummary
    };
  }

  return {
    project: {
      id: project.id,
      name: project.name,
      description: project.description || '',
      goal: project.goal || '',
      dailyReminderTime: project.dailyReminderTime || '09:00',
      dailyReminderEnabled: Boolean(project.dailyReminderEnabled),
      activeSprint: activeSprint || null,
      memberCount
    },
    myRole: getRoleGuide(member?.role),
    conventions: getDefaultConventions(project),
    customConventionsText: project.onboardingConventions || '',
    customConventionsUpdatedAt: updatedAtRaw,
    hasUnreadConventionsUpdate,
    checklist,
    progress,
    shouldAutoShow,
    canManageOnboarding: isTeamLead,
    teamProgress
  };
}

module.exports = {
  ONBOARDING_CHECKLIST_ITEMS,
  ROLE_GUIDE_MAP,
  getRoleGuide,
  getDefaultConventions,
  normalizeChecklistIds,
  computeProgressMetrics,
  buildOnboardingPayload
};
