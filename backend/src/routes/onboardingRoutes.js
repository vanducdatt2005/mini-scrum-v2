/**
 * onboardingRoutes.js
 * ---------------------------------------------------------------------------
 * Endpoints Onboarding thành viên mới gia nhập dự án (US109).
 *
 * - GET   /api/projects/:projectId/onboarding
 * - PATCH /api/projects/:projectId/onboarding/checklist
 * - POST  /api/projects/:projectId/onboarding/defer
 * - GET   /api/projects/:projectId/onboarding/team-progress
 * - PATCH /api/projects/:projectId/onboarding/conventions
 * ---------------------------------------------------------------------------
 */

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const { getIO } = require('../socket');
const {
  ONBOARDING_CHECKLIST_ITEMS,
  normalizeChecklistIds,
  buildOnboardingPayload
} = require('../services/onboardingService');

const prisma = new PrismaClient();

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

const getUserId = (req) => req.user?.userId || req.user?.id;

const isTeamLeadRole = (role, systemRole) =>
  systemRole === 'ADMIN' || ['PO', 'SM', 'PRODUCT_OWNER', 'SCRUM_MASTER'].includes(String(role || '').toUpperCase());

async function loadOnboardingContext(projectId, userId, systemRole) {
  const [project, member, activeSprint, memberCount] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        description: true,
        goal: true,
        dailyReminderTime: true,
        dailyReminderEnabled: true,
        onboardingConventions: true
      }
    }),
    prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } },
      include: { user: { select: { id: true, fullName: true, email: true, avatar: true } } }
    }),
    prisma.sprint.findFirst({
      where: { projectId, status: 'ACTIVE' },
      select: { id: true, name: true, goal: true, startDate: true, endDate: true, status: true }
    }),
    prisma.projectMember.count({
      where: { projectId, status: 'ACCEPTED' }
    })
  ]);

  if (!project) return { error: 'Không tìm thấy dự án', status: 404 };
  if (!member || (member.status && member.status !== 'ACCEPTED')) {
    return { error: 'Bạn không phải thành viên của dự án này!', status: 403 };
  }

  let allMembers = null;
  if (isTeamLeadRole(member.role, systemRole)) {
    allMembers = await prisma.projectMember.findMany({
      where: { projectId, status: 'ACCEPTED' },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      },
      orderBy: [{ onboardingStatus: 'asc' }, { role: 'asc' }]
    });
  }

  let conventionsMeta = { updatedAt: null, seenAt: null };
  try {
    const metaRows = await prisma.$queryRaw`
      SELECT
        p."onboarding_conventions_updated_at" AS "updatedAt",
        pm."onboarding_conventions_seen_at" AS "seenAt"
      FROM "Project" p
      JOIN "ProjectMember" pm ON pm."projectId" = p."id"
      WHERE p."id" = ${projectId} AND pm."userId" = ${userId}
      LIMIT 1
    `;
    if (Array.isArray(metaRows) && metaRows[0]) {
      conventionsMeta = {
        updatedAt: metaRows[0].updatedAt || null,
        seenAt: metaRows[0].seenAt || null
      };
    }
  } catch (metaErr) {
    console.warn('[Onboarding] Không đọc được conventions metadata:', metaErr.message);
  }

  return { project, member, activeSprint, memberCount, allMembers, conventionsMeta };
}

/**
 * GET /api/projects/:projectId/onboarding
 * AC1 & AC2 & AC3: Lấy thông tin Onboarding đầy đủ + tiến độ + danh sách theo dõi cho trưởng nhóm.
 */
router.get('/projects/:projectId/onboarding', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = getUserId(req);

  try {
    const ctx = await loadOnboardingContext(projectId, userId, req.user?.role);
    if (ctx.error) {
      return res.status(ctx.status).json({ error: ctx.error });
    }

    const payload = buildOnboardingPayload({
      project: ctx.project,
      member: ctx.member,
      activeSprint: ctx.activeSprint,
      memberCount: ctx.memberCount,
      allMembers: ctx.allMembers,
      requesterRole: isTeamLeadRole(ctx.member.role, req.user?.role) ? 'PO' : ctx.member.role,
      conventionsMeta: ctx.conventionsMeta
    });

    return res.json(payload);
  } catch (err) {
    console.error('Lỗi tải thông tin Onboarding:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi tải thông tin Onboarding' });
  }
});

/**
 * PATCH /api/projects/:projectId/onboarding/checklist
 * AC2: Đánh dấu hoàn thành / bỏ chọn từng mục checklist Onboarding và cập nhật trạng thái cho trưởng nhóm theo dõi.
 */
router.patch('/projects/:projectId/onboarding/checklist', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = getUserId(req);
  const { itemId, completed, completedIds } = req.body || {};

  try {
    const ctx = await loadOnboardingContext(projectId, userId, req.user?.role);
    if (ctx.error) {
      return res.status(ctx.status).json({ error: ctx.error });
    }

    const validIds = new Set(ONBOARDING_CHECKLIST_ITEMS.map((i) => i.id));
    let nextIds = normalizeChecklistIds(ctx.member.onboardingChecklist);

    if (Array.isArray(completedIds)) {
      nextIds = normalizeChecklistIds(completedIds);
    } else if (itemId !== undefined) {
      const cleanId = String(itemId).trim();
      if (!validIds.has(cleanId)) {
        return res.status(400).json({ error: 'Mục checklist Onboarding không hợp lệ' });
      }
      const isChecked = Boolean(completed);
      if (isChecked) {
        if (!nextIds.includes(cleanId)) nextIds.push(cleanId);
      } else {
        nextIds = nextIds.filter((id) => id !== cleanId);
      }
    } else {
      return res.status(400).json({ error: 'Vui lòng truyền itemId/completed hoặc completedIds' });
    }

    const totalCount = ONBOARDING_CHECKLIST_ITEMS.length;
    const isAllCompleted = nextIds.length === totalCount && totalCount > 0;
    const wasCompleted = ctx.member.onboardingStatus === 'COMPLETED';

    let nextStatus = 'IN_PROGRESS';
    if (isAllCompleted) {
      nextStatus = 'COMPLETED';
    } else if (nextIds.length === 0) {
      nextStatus = ctx.member.onboardingDismissedAt ? 'SKIPPED' : 'NOT_STARTED';
    }

    const updatedMember = await prisma.projectMember.update({
      where: { userId_projectId: { userId, projectId } },
      data: {
        onboardingChecklist: nextIds,
        onboardingStatus: nextStatus,
        onboardingStartedAt: ctx.member.onboardingStartedAt || new Date(),
        onboardingCompletedAt: isAllCompleted ? (ctx.member.onboardingCompletedAt || new Date()) : null
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    // Khi thành viên hoàn tất 100% Onboarding -> gửi thông báo cho PO/SM theo dõi (AC2)
    if (!wasCompleted && isAllCompleted) {
      try {
        const leads = await prisma.projectMember.findMany({
          where: {
            projectId,
            status: 'ACCEPTED',
            role: { in: ['PO', 'SM'] }
          },
          select: { userId: true }
        });

        const memberName = updatedMember.user?.fullName || updatedMember.user?.email || 'Thành viên mới';
        const io = getIO();
        for (const lead of leads) {
          if (lead.userId === userId) continue;
          const notif = await prisma.notification.create({
            data: {
              userId: lead.userId,
              senderId: userId,
              projectId,
              type: 'ONBOARDING_COMPLETED',
              taskTitle: 'Hoàn tất Onboarding',
              content: `${memberName} đã hoàn tất 100% checklist Onboarding của dự án "${ctx.project.name}".`,
              link: `/projects/${projectId}/onboarding`,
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
      } catch (notifErr) {
        console.warn('[Onboarding] Lỗi thông báo hoàn tất cho trưởng nhóm:', notifErr.message);
      }
    }

    // Reload allMembers nếu là trưởng nhóm
    let allMembers = ctx.allMembers;
    if (allMembers) {
      allMembers = allMembers.map((m) => (m.userId === userId ? updatedMember : m));
    }

    const payload = buildOnboardingPayload({
      project: ctx.project,
      member: updatedMember,
      activeSprint: ctx.activeSprint,
      memberCount: ctx.memberCount,
      allMembers,
      requesterRole: isTeamLeadRole(updatedMember.role, req.user?.role) ? 'PO' : updatedMember.role,
      conventionsMeta: ctx.conventionsMeta
    });

    return res.json({
      message: isAllCompleted
        ? 'Chúc mừng! Bạn đã hoàn tất toàn bộ checklist Onboarding.'
        : 'Đã lưu tiến độ Onboarding.',
      ...payload
    });
  } catch (err) {
    console.error('Lỗi cập nhật checklist Onboarding:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi lưu tiến độ Onboarding' });
  }
});

/**
 * POST /api/projects/:projectId/onboarding/defer
 * AC3: Thành viên nhấn "Để sau" -> tạm thời bỏ qua popup nhưng vẫn mở lại được từ thanh điều hướng.
 */
router.post('/projects/:projectId/onboarding/defer', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = getUserId(req);

  try {
    const ctx = await loadOnboardingContext(projectId, userId, req.user?.role);
    if (ctx.error) {
      return res.status(ctx.status).json({ error: ctx.error });
    }

    const currentIds = normalizeChecklistIds(ctx.member.onboardingChecklist);
    const totalCount = ONBOARDING_CHECKLIST_ITEMS.length;
    let nextStatus = ctx.member.onboardingStatus;
    if (currentIds.length >= totalCount && totalCount > 0) {
      nextStatus = 'COMPLETED';
    } else if (currentIds.length > 0) {
      nextStatus = 'IN_PROGRESS';
    } else {
      nextStatus = 'SKIPPED';
    }

    const updatedMember = await prisma.projectMember.update({
      where: { userId_projectId: { userId, projectId } },
      data: {
        onboardingStatus: nextStatus,
        onboardingStartedAt: ctx.member.onboardingStartedAt || new Date(),
        onboardingDismissedAt: new Date()
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    let allMembers = ctx.allMembers;
    if (allMembers) {
      allMembers = allMembers.map((m) => (m.userId === userId ? updatedMember : m));
    }

    const payload = buildOnboardingPayload({
      project: ctx.project,
      member: updatedMember,
      activeSprint: ctx.activeSprint,
      memberCount: ctx.memberCount,
      allMembers,
      requesterRole: isTeamLeadRole(updatedMember.role, req.user?.role) ? 'PO' : updatedMember.role,
      conventionsMeta: ctx.conventionsMeta
    });

    return res.json({
      message: 'Đã tạm ẩn hướng dẫn Onboarding. Bạn có thể mở lại từ thanh điều hướng dự án.',
      ...payload
    });
  } catch (err) {
    console.error('Lỗi khi tạm bỏ qua Onboarding:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi lưu trạng thái Để sau' });
  }
});

/**
 * GET /api/projects/:projectId/onboarding/team-progress
 * AC2: Trưởng nhóm (PO/SM) theo dõi trạng thái hoàn tất Onboarding của các thành viên.
 */
router.get('/projects/:projectId/onboarding/team-progress', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = getUserId(req);

  try {
    const ctx = await loadOnboardingContext(projectId, userId, req.user?.role);
    if (ctx.error) {
      return res.status(ctx.status).json({ error: ctx.error });
    }

    if (!isTeamLeadRole(ctx.member.role, req.user?.role)) {
      return res.status(403).json({
        error: 'Chỉ Product Owner hoặc Scrum Master mới có quyền xem tiến độ Onboarding toàn nhóm'
      });
    }

    const payload = buildOnboardingPayload({
      project: ctx.project,
      member: ctx.member,
      activeSprint: ctx.activeSprint,
      memberCount: ctx.memberCount,
      allMembers: ctx.allMembers,
      requesterRole: 'PO'
    });

    return res.json({
      projectId,
      teamProgress: payload.teamProgress
    });
  } catch (err) {
    console.error('Lỗi lấy tiến độ Onboarding nhóm:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi lấy tiến độ Onboarding nhóm' });
  }
});

/**
 * PATCH /api/projects/:projectId/onboarding/conventions
 * PO / SM cập nhật ghi chú quy ước làm việc riêng cho dự án.
 */
router.patch('/projects/:projectId/onboarding/conventions', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = getUserId(req);
  const { customConventionsText } = req.body || {};

  try {
    const ctx = await loadOnboardingContext(projectId, userId, req.user?.role);
    if (ctx.error) {
      return res.status(ctx.status).json({ error: ctx.error });
    }

    if (!isTeamLeadRole(ctx.member.role, req.user?.role)) {
      return res.status(403).json({
        error: 'Chỉ Product Owner hoặc Scrum Master mới có quyền cập nhật quy ước dự án'
      });
    }

    const cleanText = customConventionsText === null || customConventionsText === undefined
      ? null
      : String(customConventionsText).trim();

    if (cleanText && cleanText.length > 3000) {
      return res.status(400).json({ error: 'Quy ước dự án tối đa 3000 ký tự' });
    }

    const now = new Date();
    const hasContent = Boolean(cleanText && cleanText.length > 0);
    const updatedAtValue = hasContent ? now : null;

    await prisma.$executeRaw`
      UPDATE "Project"
      SET "onboarding_conventions" = ${hasContent ? cleanText : null},
          "onboarding_conventions_updated_at" = ${updatedAtValue}
      WHERE "id" = ${projectId}
    `;

    await prisma.$executeRaw`
      UPDATE "ProjectMember"
      SET "onboarding_conventions_seen_at" = ${now}
      WHERE "projectId" = ${projectId} AND "userId" = ${userId}
    `;

    // Gửi thông báo in-app & realtime cho toàn bộ thành viên khác trong dự án khi có lưu ý mới
    if (hasContent) {
      try {
        const recipients = await prisma.projectMember.findMany({
          where: {
            projectId,
            status: 'ACCEPTED',
            userId: { not: userId }
          },
          select: { userId: true }
        });

        const authorName = ctx.member.user?.fullName || ctx.member.user?.email || 'Trưởng nhóm';
        const preview = cleanText.length > 140 ? `${cleanText.slice(0, 137)}...` : cleanText;
        const io = getIO();

        for (const recipient of recipients) {
          const notif = await prisma.notification.create({
            data: {
              userId: recipient.userId,
              senderId: userId,
              projectId,
              type: 'PROJECT_CONVENTIONS_UPDATED',
              taskTitle: 'Lưu ý quy ước mới từ trưởng nhóm',
              content: `${authorName} vừa cập nhật lưu ý cho dự án "${ctx.project.name}": "${preview}"`,
              link: `/projects/${projectId}/onboarding`,
              isRead: false
            }
          });

          if (io) {
            io.to(`user_${recipient.userId}`).emit('notification:new', {
              ...notif,
              recipient_id: recipient.userId,
              project_id: projectId,
              project_name: ctx.project.name
            });
            io.to(`user_${recipient.userId}`).emit('project:conventions_updated', {
              projectId,
              customConventionsText: cleanText,
              updatedAt: now.toISOString(),
              authorName
            });
          }
        }
      } catch (notifErr) {
        console.warn('[Onboarding] Lỗi gửi thông báo cập nhật quy ước:', notifErr.message);
      }
    }

    return res.json({
      message: 'Đã cập nhật quy ước Onboarding cho dự án!',
      customConventionsText: hasContent ? cleanText : '',
      customConventionsUpdatedAt: updatedAtValue
    });
  } catch (err) {
    console.error('Lỗi cập nhật quy ước Onboarding:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi cập nhật quy ước' });
  }
});

/**
 * POST /api/projects/:projectId/onboarding/conventions/ack
 * Thành viên xác nhận đã xem lưu ý quy ước mới từ trưởng nhóm (ẩn thông báo nổi cho bản cập nhật hiện tại).
 */
router.post('/projects/:projectId/onboarding/conventions/ack', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = getUserId(req);

  try {
    const ctx = await loadOnboardingContext(projectId, userId, req.user?.role);
    if (ctx.error) {
      return res.status(ctx.status).json({ error: ctx.error });
    }

    const seenAt = new Date();
    await prisma.$executeRaw`
      UPDATE "ProjectMember"
      SET "onboarding_conventions_seen_at" = ${seenAt}
      WHERE "projectId" = ${projectId} AND "userId" = ${userId}
    `;

    return res.json({
      message: 'Đã ghi nhận bạn đã xem lưu ý mới từ trưởng nhóm.',
      hasUnreadConventionsUpdate: false,
      seenAt
    });
  } catch (err) {
    console.error('Lỗi xác nhận đã xem quy ước:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi xác nhận đã xem quy ước' });
  }
});

module.exports = router;
