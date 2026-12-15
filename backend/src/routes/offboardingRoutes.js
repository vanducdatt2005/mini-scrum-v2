/**
 * offboardingRoutes.js
 * ---------------------------------------------------------------------------
 * Endpoints Offboarding thành viên & Bàn giao công việc (Handoff) - US110.
 *
 * - GET  /api/projects/:projectId/offboarding/history
 * - GET  /api/projects/:projectId/offboarding/:targetUserId/preview
 * - POST /api/projects/:projectId/offboarding/:targetUserId/handoff
 * - POST /api/projects/:projectId/offboarding/:targetUserId/confirm
 * ---------------------------------------------------------------------------
 */

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');
const { getIO } = require('../socket');
let invalidateProject = async () => {};
try {
  ({ invalidateProject } = require('../cache'));
} catch {
  // Optional cache layer: fallback to no-op if ioredis is not installed
}
const { recordActivity, logActivity } = require('../services/activityService');
const {
  OPEN_ITEM_EXCLUDED_STATUSES,
  validateOffboardPermission,
  normalizeHandoffAssignments,
  computeContributionSummary
} = require('../services/offboardingService');

const getUserId = (req) => req.user?.userId || req.user?.id;

const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Không có token xác thực' });
  }
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'mini_scrum_secret');
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token không hợp lệ hoặc đã hết hạn' });
  }
};

async function loadOffboardContext(projectId, targetUserId, requesterId) {
  const [project, requesterMember, targetMember, activeMembers, openStories, openTasks] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true }
    }),
    prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: requesterId, projectId } },
      include: { user: { select: { id: true, fullName: true, email: true, avatar: true } } }
    }),
    prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: targetUserId, projectId } },
      include: { user: { select: { id: true, fullName: true, email: true, avatar: true } } }
    }),
    prisma.projectMember.findMany({
      where: { projectId, status: 'ACCEPTED' },
      include: { user: { select: { id: true, fullName: true, email: true, avatar: true } } },
      orderBy: [{ role: 'asc' }, { user: { fullName: 'asc' } }]
    }),
    prisma.userStory.findMany({
      where: {
        projectId,
        assigneeId: targetUserId,
        status: { notIn: OPEN_ITEM_EXCLUDED_STATUSES }
      },
      include: {
        sprint: { select: { id: true, name: true, status: true } }
      },
      orderBy: [{ status: 'asc' }, { title: 'asc' }]
    }),
    prisma.task.findMany({
      where: {
        userStory: { projectId },
        assigneeId: targetUserId,
        status: { notIn: OPEN_ITEM_EXCLUDED_STATUSES }
      },
      include: {
        userStory: { select: { id: true, title: true, sprintId: true } }
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }]
    })
  ]);

  const activePoCount = activeMembers.filter((m) => m.role === 'PO').length;
  const eligibleRecipients = activeMembers.filter((m) => String(m.userId) !== String(targetUserId));

  return {
    project,
    requesterMember,
    targetMember,
    activeMembers,
    eligibleRecipients,
    activePoCount,
    openStories,
    openTasks
  };
}

async function executeHandoffPlan({
  projectId,
  projectName,
  targetUserId,
  targetUserName,
  initiatedById,
  initiatedByName,
  plan
}) {
  if (!plan || plan.length === 0) return [];

  const now = new Date();
  const storyPlans = plan.filter((p) => p.itemType === 'USER_STORY');
  const taskPlans = plan.filter((p) => p.itemType === 'TASK');

  const createdLogs = await prisma.$transaction(async (tx) => {
    for (const sp of storyPlans) {
      await tx.userStory.update({
        where: { id: sp.itemId },
        data: { assigneeId: sp.toUserId }
      });
    }

    for (const tp of taskPlans) {
      await tx.task.update({
        where: { id: tp.itemId },
        data: {
          assigneeId: tp.toUserId,
          version: { increment: 1 }
        }
      });
    }

    const logs = [];
    for (const item of plan) {
      const log = await tx.handoffLog.create({
        data: {
          projectId,
          fromUserId: targetUserId,
          toUserId: item.toUserId,
          initiatedById,
          itemType: item.itemType,
          itemId: item.itemId,
          itemTitle: item.itemTitle,
          note: item.note || null,
          handedOffAt: now
        },
        include: {
          fromUser: { select: { id: true, fullName: true, email: true, avatar: true } },
          toUser: { select: { id: true, fullName: true, email: true, avatar: true } },
          initiatedBy: { select: { id: true, fullName: true, email: true, avatar: true } }
        }
      });
      logs.push(log);
    }

    return logs;
  });

  // Ghi nhận Audit Trail & Activity Feed + gửi thông báo tới từng người tiếp nhận
  const recipientGroups = new Map();
  for (const log of createdLogs) {
    recordActivity({
      entityType: log.itemType,
      entityId: log.itemId,
      actorId: initiatedById,
      actionType: 'UPDATED_ASSIGNEE',
      changesPayload: {
        field: 'assignee',
        old_value: log.fromUser?.fullName || targetUserName,
        new_value: log.toUser?.fullName || 'Thành viên tiếp nhận',
        handoff: true,
        note: log.note || null,
        handedOffAt: now.toISOString()
      }
    });

    logActivity({
      projectId,
      actorId: initiatedById,
      action: 'WORK_HANDOFF',
      targetType: log.itemType === 'TASK' ? 'TASK' : 'STORY',
      targetId: log.itemId,
      targetTitle: log.itemTitle,
      meta: {
        fromUserId: targetUserId,
        fromUserName: log.fromUser?.fullName || targetUserName,
        toUserId: log.toUserId,
        toUserName: log.toUser?.fullName || '',
        note: log.note || null
      }
    }).catch((e) => console.warn('[Offboard] Lỗi ghi activity log handoff:', e.message));

    if (!recipientGroups.has(log.toUserId)) {
      recipientGroups.set(log.toUserId, []);
    }
    recipientGroups.get(log.toUserId).push(log);
  }

  try {
    const io = getIO();
    for (const [toUserId, items] of recipientGroups.entries()) {
      const sampleTitle = items.map((i) => i.itemTitle).slice(0, 2).join(', ');
      const extraCount = items.length > 2 ? ` và ${items.length - 2} mục khác` : '';
      const firstNote = items.find((i) => i.note)?.note;
      const content = `${initiatedByName} đã bàn giao ${items.length} công việc từ ${targetUserName} sang bạn trong dự án "${projectName}": ${sampleTitle}${extraCount}${firstNote ? ` (Ghi chú: ${firstNote})` : ''}.`;

      const notif = await prisma.notification.create({
        data: {
          userId: toUserId,
          senderId: initiatedById,
          projectId,
          type: 'WORK_HANDOFF',
          taskTitle: 'Bàn giao công việc mới',
          content,
          link: `/projects/${projectId}/board`,
          isRead: false
        }
      });

      if (io) {
        io.to(`user_${toUserId}`).emit('notification:new', {
          ...notif,
          recipient_id: toUserId,
          project_id: projectId,
          project_name: projectName
        });
      }
    }
  } catch (notifErr) {
    console.warn('[Offboard] Lỗi gửi notification handoff:', notifErr.message);
  }

  await invalidateProject(projectId, ['sprints', 'boardState']);
  return createdLogs;
}

/**
 * GET /api/projects/:projectId/offboarding/history
 * Xem danh sách thành viên đã ngưng hoạt động (kèm lịch sử đóng góp) & nhật ký bàn giao Handoff.
 */
router.get('/projects/:projectId/offboarding/history', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = getUserId(req);

  try {
    const requester = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } }
    });

    const isAdmin = req.user?.role === 'ADMIN';
    if (!isAdmin && (!requester || requester.status !== 'ACCEPTED')) {
      return res.status(403).json({ error: 'Chỉ thành viên đang hoạt động mới có thể xem lịch sử offboard.' });
    }

    const [offboardedRows, handoffLogs] = await Promise.all([
      prisma.projectMember.findMany({
        where: { projectId, status: 'INACTIVE' },
        include: {
          user: { select: { id: true, fullName: true, email: true, avatar: true } }
        },
        orderBy: { offboardedAt: 'desc' }
      }),
      prisma.handoffLog.findMany({
        where: { projectId },
        include: {
          fromUser: { select: { id: true, fullName: true, email: true, avatar: true } },
          toUser: { select: { id: true, fullName: true, email: true, avatar: true } },
          initiatedBy: { select: { id: true, fullName: true, email: true, avatar: true } }
        },
        orderBy: { handedOffAt: 'desc' },
        take: 100
      })
    ]);

    const offboardedMembers = await Promise.all(
      offboardedRows.map(async (m) => ({
        ...m,
        contributionSummary: await computeContributionSummary(prisma, projectId, m.userId)
      }))
    );

    // Lấy danh sách thành viên đang chờ PO/SM xử lý bàn giao & offboard
    let pendingRequests = [];
    try {
      const pendingRows = await prisma.$queryRaw`
        SELECT pm."id", pm."userId", pm."role", pm."offboard_requested_at" AS "offboardRequestedAt",
               pm."offboard_reason" AS "offboardReason",
               u."fullName", u."email", u."avatar"
        FROM "ProjectMember" pm
        JOIN "User" u ON u."id" = pm."userId"
        WHERE pm."projectId" = ${projectId}
          AND pm."status" = 'ACCEPTED'
          AND pm."offboard_requested_at" IS NOT NULL
        ORDER BY pm."offboard_requested_at" DESC
      `;

      pendingRequests = await Promise.all(
        (pendingRows || []).map(async (row) => {
          const [openStoriesCount, openTasksCount] = await Promise.all([
            prisma.userStory.count({
              where: { projectId, assigneeId: row.userId, status: { notIn: OPEN_ITEM_EXCLUDED_STATUSES } }
            }),
            prisma.task.count({
              where: { userStory: { projectId }, assigneeId: row.userId, status: { notIn: OPEN_ITEM_EXCLUDED_STATUSES } }
            })
          ]);
          return {
            memberId: row.id,
            userId: row.userId,
            role: row.role,
            fullName: row.fullName || row.email,
            email: row.email,
            avatar: row.avatar || null,
            offboardRequestedAt: row.offboardRequestedAt,
            offboardReason: row.offboardReason || '',
            openStoriesCount,
            openTasksCount,
            totalOpenItems: openStoriesCount + openTasksCount
          };
        })
      );
    } catch (pendingErr) {
      console.warn('[Offboard] Không đọc được danh sách chờ bàn giao:', pendingErr.message);
    }

    return res.json({
      pendingRequests,
      offboardedMembers,
      handoffLogs
    });
  } catch (err) {
    console.error('Lỗi tải lịch sử offboarding & handoff:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi tải lịch sử offboarding' });
  }
});

/**
 * GET /api/projects/:projectId/offboarding/:targetUserId/preview
 * AC1: Liệt kê đầy đủ User Story & Task đang mở cần bàn giao + danh sách người nhận thay thế hợp lệ.
 */
router.get('/projects/:projectId/offboarding/:targetUserId/preview', authMiddleware, async (req, res) => {
  const { projectId, targetUserId } = req.params;
  const requesterId = getUserId(req);

  try {
    const ctx = await loadOffboardContext(projectId, targetUserId, requesterId);
    if (!ctx.project) {
      return res.status(404).json({ error: 'Không tìm thấy dự án' });
    }

    const perm = validateOffboardPermission({
      requesterMember: ctx.requesterMember,
      targetMember: ctx.targetMember,
      requesterId,
      targetUserId,
      activePoCount: ctx.activePoCount,
      systemRole: req.user?.role
    });
    if (!perm.allowed) {
      return res.status(perm.status).json({ code: perm.code, error: perm.error });
    }

    const contributionSummary = await computeContributionSummary(prisma, projectId, targetUserId);
    const totalOpenItems = ctx.openStories.length + ctx.openTasks.length;

    let offboardRequestedAt = null;
    try {
      const reqRows = await prisma.$queryRaw`
        SELECT "offboard_requested_at" AS "offboardRequestedAt"
        FROM "ProjectMember"
        WHERE "projectId" = ${projectId} AND "userId" = ${targetUserId}
        LIMIT 1
      `;
      offboardRequestedAt = reqRows?.[0]?.offboardRequestedAt || null;
    } catch {
      offboardRequestedAt = null;
    }

    return res.json({
      project: ctx.project,
      member: {
        ...ctx.targetMember,
        offboardRequestedAt
      },
      canAssignRecipients: Boolean(perm.canAssignRecipients),
      hasPendingRequest: Boolean(offboardRequestedAt),
      offboardRequestedAt,
      offboardReason: ctx.targetMember.offboardReason || '',
      openStories: ctx.openStories,
      openTasks: ctx.openTasks,
      totalOpenItems,
      hasOpenWork: totalOpenItems > 0,
      eligibleRecipients: ctx.eligibleRecipients.map((m) => ({
        userId: m.userId,
        role: m.role,
        fullName: m.user?.fullName || m.user?.email,
        email: m.user?.email,
        avatar: m.user?.avatar || null
      })),
      contributionSummary
    });
  } catch (err) {
    console.error('Lỗi preview offboarding:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi kiểm tra công việc bàn giao' });
  }
});

/**
 * POST /api/projects/:projectId/offboarding/:targetUserId/request
 * Thành viên còn công việc đang mở gửi yêu cầu Rời dự án để PO/SM xem xét, bàn giao task cho thành viên khác và hoàn tất Offboard.
 */
router.post('/projects/:projectId/offboarding/:targetUserId/request', authMiddleware, async (req, res) => {
  const { projectId, targetUserId } = req.params;
  const requesterId = getUserId(req);
  const { reason, note } = req.body || {};

  try {
    const ctx = await loadOffboardContext(projectId, targetUserId, requesterId);
    if (!ctx.project) {
      return res.status(404).json({ error: 'Không tìm thấy dự án' });
    }

    const perm = validateOffboardPermission({
      requesterMember: ctx.requesterMember,
      targetMember: ctx.targetMember,
      requesterId,
      targetUserId,
      activePoCount: ctx.activePoCount,
      systemRole: req.user?.role,
      action: 'request'
    });
    if (!perm.allowed) {
      return res.status(perm.status).json({ code: perm.code, error: perm.error });
    }

    const now = new Date();
    const cleanReasonText = [reason, note]
      .map((v) => (v ? String(v).trim() : ''))
      .filter(Boolean)
      .join(' — ')
      .slice(0, 500) || null;

    await prisma.$executeRaw`
      UPDATE "ProjectMember"
      SET "offboard_requested_at" = ${now},
          "offboard_reason" = COALESCE(${cleanReasonText}, "offboard_reason")
      WHERE "projectId" = ${projectId} AND "userId" = ${targetUserId}
    `;

    const targetName = ctx.targetMember.user?.fullName || ctx.targetMember.user?.email || 'Thành viên';
    const totalOpenItems = ctx.openStories.length + ctx.openTasks.length;

    logActivity({
      projectId,
      actorId: requesterId,
      action: 'OFFBOARD_REQUESTED',
      targetType: 'MEMBER',
      targetId: targetUserId,
      targetTitle: targetName,
      meta: {
        requestedAt: now.toISOString(),
        openStoriesCount: ctx.openStories.length,
        openTasksCount: ctx.openTasks.length,
        reason: cleanReasonText
      }
    }).catch((e) => console.warn('[Offboard] Lỗi ghi activity log yêu cầu offboard:', e.message));

    try {
      const leads = ctx.eligibleRecipients.filter((m) => m.role === 'PO' || m.role === 'SM');
      const io = getIO();
      const content = `${targetName} yêu cầu rời dự án "${ctx.project.name}" và đang có ${totalOpenItems} công việc cần trưởng nhóm bàn giao (${ctx.openStories.length} Story, ${ctx.openTasks.length} Task).${cleanReasonText ? ` Ghi chú: ${cleanReasonText}` : ''}`;

      for (const lead of leads) {
        const notif = await prisma.notification.create({
          data: {
            userId: lead.userId,
            senderId: targetUserId,
            projectId,
            type: 'OFFBOARD_REQUEST',
            taskTitle: 'Yêu cầu bàn giao & rời dự án',
            content,
            link: `/projects/${projectId}/members?offboardUserId=${targetUserId}`,
            isRead: false
          }
        });

        if (io) {
          io.to(`user_${lead.userId}`).emit('notification:new', {
            ...notif,
            recipient_id: lead.userId,
            project_id: projectId,
            project_name: ctx.project.name
          });
          io.to(`user_${lead.userId}`).emit('project:offboard_requested', {
            projectId,
            targetUserId,
            targetName,
            totalOpenItems,
            requestedAt: now.toISOString()
          });
        }
      }
    } catch (notifErr) {
      console.warn('[Offboard] Lỗi gửi thông báo yêu cầu offboard tới PO/SM:', notifErr.message);
    }

    return res.json({
      message: 'Đã gửi yêu cầu rời dự án tới Product Owner / Scrum Master để phân công bàn giao công việc.',
      offboardRequestedAt: now,
      offboardReason: cleanReasonText,
      totalOpenItems
    });
  } catch (err) {
    console.error('Lỗi gửi yêu cầu offboarding:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi gửi yêu cầu rời dự án' });
  }
});

/**
 * POST /api/projects/:projectId/offboarding/:targetUserId/handoff
 * AC2: Chỉ PO/SM được quyền chuyển assignee công việc cần bàn giao sang người tiếp nhận và lưu HandoffLog (thời gian + ghi chú).
 */
router.post('/projects/:projectId/offboarding/:targetUserId/handoff', authMiddleware, async (req, res) => {
  const { projectId, targetUserId } = req.params;
  const requesterId = getUserId(req);
  const { assignments, toUserId, defaultRecipientId, note } = req.body || {};

  try {
    const ctx = await loadOffboardContext(projectId, targetUserId, requesterId);
    if (!ctx.project) {
      return res.status(404).json({ error: 'Không tìm thấy dự án' });
    }

    const perm = validateOffboardPermission({
      requesterMember: ctx.requesterMember,
      targetMember: ctx.targetMember,
      requesterId,
      targetUserId,
      activePoCount: ctx.activePoCount,
      systemRole: req.user?.role,
      action: 'handoff'
    });
    if (!perm.allowed) {
      return res.status(perm.status).json({ code: perm.code, error: perm.error });
    }

    const eligibleIds = new Set(ctx.eligibleRecipients.map((m) => String(m.userId)));
    const normalized = normalizeHandoffAssignments({
      openStories: ctx.openStories,
      openTasks: ctx.openTasks,
      assignments,
      toUserId,
      defaultRecipientId,
      note,
      targetUserId,
      eligibleRecipientIds: eligibleIds
    });

    if (!normalized.valid) {
      return res.status(normalized.status).json({ code: normalized.code, error: normalized.error });
    }

    const targetUserName = ctx.targetMember.user?.fullName || ctx.targetMember.user?.email || 'Thành viên';
    const initiatedByName = ctx.requesterMember?.user?.fullName || ctx.requesterMember?.user?.email || 'Trưởng nhóm';

    const handoffLogs = await executeHandoffPlan({
      projectId,
      projectName: ctx.project.name,
      targetUserId,
      targetUserName,
      initiatedById: requesterId,
      initiatedByName,
      plan: normalized.plan
    });

    return res.json({
      message: handoffLogs.length > 0
        ? `Đã bàn giao thành công ${handoffLogs.length} công việc kèm ghi chú.`
        : 'Không có công việc đang mở nào cần bàn giao.',
      handedOffCount: handoffLogs.length,
      remainingOpenItems: 0,
      handoffLogs
    });
  } catch (err) {
    console.error('Lỗi thực hiện handoff:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi bàn giao công việc' });
  }
});

/**
 * POST /api/projects/:projectId/offboarding/:targetUserId/confirm
 * AC3: Xác nhận Offboard -> chuyển status sang INACTIVE (ngưng hoạt động / rời dự án),
 * thu hồi quyền chỉnh sửa nhưng giữ nguyên lịch sử đóng góp.
 */
router.post('/projects/:projectId/offboarding/:targetUserId/confirm', authMiddleware, async (req, res) => {
  const { projectId, targetUserId } = req.params;
  const requesterId = getUserId(req);
  const { reason, note, assignments, toUserId, defaultRecipientId } = req.body || {};

  try {
    const ctx = await loadOffboardContext(projectId, targetUserId, requesterId);
    if (!ctx.project) {
      return res.status(404).json({ error: 'Không tìm thấy dự án' });
    }

    const perm = validateOffboardPermission({
      requesterMember: ctx.requesterMember,
      targetMember: ctx.targetMember,
      requesterId,
      targetUserId,
      activePoCount: ctx.activePoCount,
      systemRole: req.user?.role
    });
    if (!perm.allowed) {
      return res.status(perm.status).json({ code: perm.code, error: perm.error });
    }

    let handoffLogs = [];
    const totalOpenItems = ctx.openStories.length + ctx.openTasks.length;

    if (totalOpenItems > 0) {
      const hasInlineHandoff = Boolean(toUserId || defaultRecipientId || (Array.isArray(assignments) && assignments.length > 0));
      if (!hasInlineHandoff) {
        return res.status(400).json({
          code: 'OPEN_WORK_REMAINING',
          error: `Thành viên vẫn còn ${totalOpenItems} công việc đang mở chưa được bàn giao. Vui lòng thực hiện Handoff trước khi xác nhận Offboard.`,
          openStories: ctx.openStories,
          openTasks: ctx.openTasks
        });
      }

      if (!perm.canAssignRecipients) {
        return res.status(403).json({
          code: 'FORBIDDEN_HANDOFF_ROLE',
          error: 'Chỉ Product Owner hoặc Scrum Master mới có quyền chỉ định người tiếp nhận bàn giao công việc.'
        });
      }

      const eligibleIds = new Set(ctx.eligibleRecipients.map((m) => String(m.userId)));
      const normalized = normalizeHandoffAssignments({
        openStories: ctx.openStories,
        openTasks: ctx.openTasks,
        assignments,
        toUserId,
        defaultRecipientId,
        note,
        targetUserId,
        eligibleRecipientIds: eligibleIds
      });

      if (!normalized.valid) {
        return res.status(normalized.status).json({ code: normalized.code, error: normalized.error });
      }

      const targetUserName = ctx.targetMember.user?.fullName || ctx.targetMember.user?.email || 'Thành viên';
      const initiatedByName = ctx.requesterMember?.user?.fullName || ctx.requesterMember?.user?.email || 'Trưởng nhóm';

      handoffLogs = await executeHandoffPlan({
        projectId,
        projectName: ctx.project.name,
        targetUserId,
        targetUserName,
        initiatedById: requesterId,
        initiatedByName,
        plan: normalized.plan
      });
    }

    const cleanReason = reason ? String(reason).trim().slice(0, 500) : (ctx.targetMember.offboardReason || null);
    const now = new Date();

    const updatedMember = await prisma.projectMember.update({
      where: { userId_projectId: { userId: targetUserId, projectId } },
      data: {
        status: 'INACTIVE',
        offboardedAt: now,
        offboardedBy: requesterId,
        offboardReason: cleanReason
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    await prisma.$executeRaw`
      UPDATE "ProjectMember"
      SET "offboard_requested_at" = NULL
      WHERE "projectId" = ${projectId} AND "userId" = ${targetUserId}
    `.catch(() => {});

    const targetName = updatedMember.user?.fullName || updatedMember.user?.email || 'Thành viên';
    const actorName = ctx.requesterMember?.user?.fullName || ctx.requesterMember?.user?.email || 'Trưởng nhóm';
    const isSelf = String(requesterId) === String(targetUserId);

    logActivity({
      projectId,
      actorId: requesterId,
      action: 'MEMBER_OFFBOARDED',
      targetType: 'MEMBER',
      targetId: targetUserId,
      targetTitle: targetName,
      meta: {
        offboardedAt: now.toISOString(),
        reason: cleanReason,
        selfInitiated: isSelf
      }
    }).catch((e) => console.warn('[Offboard] Lỗi ghi activity log offboard:', e.message));

    try {
      const io = getIO();
      if (!isSelf) {
        const notif = await prisma.notification.create({
          data: {
            userId: targetUserId,
            senderId: requesterId,
            projectId,
            type: 'MEMBER_OFFBOARDED',
            taskTitle: 'Ngưng hoạt động khỏi dự án',
            content: `${actorName} đã hoàn tất offboard tài khoản của bạn khỏi dự án "${ctx.project.name}".${cleanReason ? ` Lý do: ${cleanReason}` : ''}`,
            isRead: false
          }
        });
        if (io) {
          io.to(`user_${targetUserId}`).emit('notification:new', {
            ...notif,
            recipient_id: targetUserId,
            project_id: projectId,
            project_name: ctx.project.name
          });
        }
      } else {
        const leads = ctx.eligibleRecipients.filter((m) => m.role === 'PO' || m.role === 'SM');
        for (const lead of leads) {
          const notif = await prisma.notification.create({
            data: {
              userId: lead.userId,
              senderId: targetUserId,
              projectId,
              type: 'MEMBER_OFFBOARDED',
              taskTitle: 'Thành viên rời dự án',
              content: `${targetName} đã hoàn tất bàn giao công việc và rời dự án "${ctx.project.name}".`,
              link: `/projects/${projectId}/members`,
              isRead: false
            }
          });
          if (io) {
            io.to(`user_${lead.userId}`).emit('notification:new', {
              ...notif,
              recipient_id: lead.userId,
              project_id: projectId,
              project_name: ctx.project.name
            });
          }
        }
      }
    } catch (notifErr) {
      console.warn('[Offboard] Lỗi gửi thông báo offboard:', notifErr.message);
    }

    await invalidateProject(projectId);
    const contributionSummary = await computeContributionSummary(prisma, projectId, targetUserId);

    return res.json({
      message: `${targetName} đã chuyển sang trạng thái ngưng hoạt động (rời dự án). Toàn bộ lịch sử đóng góp vẫn được lưu giữ.`,
      member: updatedMember,
      handoffLogs,
      contributionSummary
    });
  } catch (err) {
    console.error('Lỗi xác nhận offboarding:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi hoàn tất offboard' });
  }
});

module.exports = router;
