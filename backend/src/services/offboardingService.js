/**
 * offboardingService.js
 * ---------------------------------------------------------------------------
 * Dịch vụ Offboarding thành viên & Bàn giao công việc (Handoff) - US110.
 *
 * - AC1: Liệt kê toàn bộ User Story & Task đang mở của thành viên rời dự án và danh sách người tiếp nhận hợp lệ.
 * - AC2: Chuyển người phụ trách (assignee) kèm ghi chú & thời gian bàn giao (HandoffLog + ActivityLog).
 * - AC3: Chuyển trạng thái ProjectMember sang INACTIVE, thu hồi quyền chỉnh sửa nhưng giữ nguyên lịch sử đóng góp.
 * ---------------------------------------------------------------------------
 */

const OPEN_ITEM_EXCLUDED_STATUSES = ['DONE', 'REJECTED'];

/**
 * Kiểm tra quyền thực hiện quy trình Offboard / Handoff (AC1 & AC3).
 * Cho phép: PO, SM (trưởng nhóm) hoặc chính thành viên tự rời dự án (khi không phải PO duy nhất).
 */
function validateOffboardPermission({
  requesterMember,
  targetMember,
  requesterId,
  targetUserId,
  activePoCount = 1,
  systemRole,
  action = 'preview'
}) {
  const isAdmin = systemRole === 'ADMIN';
  const requesterActive = Boolean(requesterMember && requesterMember.status === 'ACCEPTED');

  if (!isAdmin && !requesterActive) {
    return {
      allowed: false,
      status: 403,
      code: 'NOT_ACTIVE_MEMBER',
      error: 'Bạn không phải thành viên đang hoạt động của dự án này.'
    };
  }

  if (!targetMember) {
    return {
      allowed: false,
      status: 404,
      code: 'TARGET_NOT_FOUND',
      error: 'Không tìm thấy thành viên cần offboard trong dự án.'
    };
  }

  if (targetMember.status === 'INACTIVE') {
    return {
      allowed: false,
      status: 400,
      code: 'ALREADY_OFFBOARDED',
      error: 'Thành viên này đã ngưng hoạt động / rời dự án trước đó.'
    };
  }

  if (targetMember.status !== 'ACCEPTED') {
    return {
      allowed: false,
      status: 400,
      code: 'TARGET_NOT_ACCEPTED',
      error: 'Chỉ có thể offboard thành viên đang tham gia dự án (ACCEPTED).'
    };
  }

  const isSelf = String(requesterId) === String(targetUserId);
  const requesterRole = String(requesterMember?.role || '').toUpperCase();
  const isLead = isAdmin || requesterRole === 'PO' || requesterRole === 'SM';

  if (!isSelf && !isLead) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Chỉ trưởng nhóm (PO/SM) hoặc chính thành viên mới được khởi tạo offboard.'
    };
  }

  // SM không thể tự ý offboard PO
  if (!isSelf && !isAdmin && requesterRole === 'SM' && targetMember.role === 'PO') {
    return {
      allowed: false,
      status: 403,
      code: 'CANNOT_OFFBOARD_PO',
      error: 'Scrum Master không có quyền offboard Product Owner.'
    };
  }

  // Chỉ PO hoặc SM mới có quyền chỉ định người nhận bàn giao công việc (Handoff)
  if (action === 'handoff' && !isLead) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN_HANDOFF_ROLE',
      error: 'Chỉ Product Owner hoặc Scrum Master mới có quyền chỉ định người tiếp nhận bàn giao công việc.'
    };
  }

  // Không cho phép PO duy nhất rời dự án khi chưa chuyển quyền PO
  if (targetMember.role === 'PO' && activePoCount <= 1) {
    return {
      allowed: false,
      status: 400,
      code: 'SOLE_PO_CANNOT_LEAVE',
      error: 'Không thể offboard Product Owner duy nhất đang hoạt động. Vui lòng chuyển quyền PO cho thành viên khác trước.'
    };
  }

  return { allowed: true, canAssignRecipients: isLead };
}

/**
 * Chuẩn hóa và kiểm tra hợp lệ kế hoạch bàn giao công việc (Handoff).
 * Hỗ trợ truyền mảng assignments theo từng US/Task hoặc 1 người nhận mặc định (toUserId / defaultRecipientId).
 */
function normalizeHandoffAssignments({
  openStories = [],
  openTasks = [],
  assignments = [],
  toUserId = null,
  defaultRecipientId = null,
  note = '',
  targetUserId,
  eligibleRecipientIds = new Set()
}) {
  const cleanGlobalNote = note ? String(note).trim().slice(0, 500) : '';
  const fallbackRecipient = toUserId || defaultRecipientId || null;

  const assignmentMap = new Map();
  if (Array.isArray(assignments)) {
    for (const item of assignments) {
      if (!item || !item.itemType || !item.itemId) continue;
      const key = `${String(item.itemType).toUpperCase()}:${String(item.itemId)}`;
      assignmentMap.set(key, {
        toUserId: item.toUserId ? String(item.toUserId) : fallbackRecipient,
        note: item.note !== undefined ? String(item.note).trim().slice(0, 500) : cleanGlobalNote
      });
    }
  }

  const allOpenItems = [
    ...openStories.map((s) => ({ itemType: 'USER_STORY', itemId: s.id, itemTitle: s.title, status: s.status })),
    ...openTasks.map((t) => ({ itemType: 'TASK', itemId: t.id, itemTitle: t.title, status: t.status }))
  ];

  if (allOpenItems.length === 0) {
    return { valid: true, plan: [] };
  }

  const plan = [];
  const missingItems = [];

  for (const openItem of allOpenItems) {
    const key = `${openItem.itemType}:${openItem.itemId}`;
    const entry = assignmentMap.get(key);
    const chosenRecipientId = entry ? entry.toUserId : fallbackRecipient;

    if (!chosenRecipientId) {
      missingItems.push(openItem);
      continue;
    }

    if (String(chosenRecipientId) === String(targetUserId)) {
      return {
        valid: false,
        status: 400,
        code: 'INVALID_RECIPIENT_SELF',
        error: 'Không thể bàn giao công việc cho chính thành viên đang rời dự án.'
      };
    }

    if (!eligibleRecipientIds.has(String(chosenRecipientId))) {
      return {
        valid: false,
        status: 400,
        code: 'INVALID_RECIPIENT',
        error: 'Người tiếp nhận phải là thành viên đang hoạt động (ACCEPTED) trong dự án.'
      };
    }

    plan.push({
      itemType: openItem.itemType,
      itemId: openItem.itemId,
      itemTitle: openItem.itemTitle,
      toUserId: String(chosenRecipientId),
      note: entry?.note !== undefined ? entry.note : cleanGlobalNote
    });
  }

  if (missingItems.length > 0) {
    return {
      valid: false,
      status: 400,
      code: 'MISSING_RECIPIENT',
      error: `Vui lòng chọn người tiếp nhận thay thế cho toàn bộ ${missingItems.length} công việc đang mở.`
    };
  }

  return { valid: true, plan };
}

/**
 * Tổng hợp thống kê lịch sử đóng góp được bảo toàn của thành viên trong dự án (AC3).
 */
async function computeContributionSummary(prisma, projectId, userId) {
  const [doneStoriesCount, doneTasksCount, workLogsAgg, standupsCount, commentsCount] = await Promise.all([
    prisma.userStory.count({
      where: { projectId, assigneeId: userId, status: 'DONE' }
    }),
    prisma.task.count({
      where: { userStory: { projectId }, assigneeId: userId, status: 'DONE' }
    }),
    prisma.workLog.aggregate({
      where: { task: { userStory: { projectId } }, userId },
      _sum: { hours: true },
      _count: { id: true }
    }),
    prisma.dailyStandup.count({
      where: { projectId, userId }
    }),
    prisma.comment.count({
      where: {
        userId,
        OR: [
          { userStory: { projectId } },
          { task: { userStory: { projectId } } }
        ]
      }
    })
  ]);

  return {
    doneStoriesCount,
    doneTasksCount,
    totalWorkLogHours: Number((workLogsAgg?._sum?.hours || 0).toFixed(2)),
    workLogsCount: workLogsAgg?._count?.id || 0,
    standupsCount,
    commentsCount
  };
}

module.exports = {
  OPEN_ITEM_EXCLUDED_STATUSES,
  validateOffboardPermission,
  normalizeHandoffAssignments,
  computeContributionSummary
};
