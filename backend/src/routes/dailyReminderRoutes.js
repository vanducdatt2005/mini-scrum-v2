/**
 * dailyReminderRoutes.js
 * ---------------------------------------------------------------------------
 * Endpoints kiểm tra và lấy trạng thái Nhắc nhẹ Daily Stand-up (US47).
 *
 * - POST /api/daily-reminders/check
 * - GET  /api/projects/:projectId/daily-reminder/status
 * ---------------------------------------------------------------------------
 */

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const { getIO } = require('../socket');
const {
  checkAndSendDailyReminders,
  getLocalTimeInfo,
  isWithinDailyReminderWindow,
  isSprintActiveOnDate,
  REMINDER_WINDOW_MINUTES
} = require('../services/dailyReminderService');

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

/**
 * POST /api/daily-reminders/check
 * Kiểm tra các dự án của user hiện tại; nếu đang trong khung +/- 15' quanh giờ Daily
 * của Sprint Active mà user chưa gửi Daily hôm nay (và chưa nhắc hôm nay) -> tạo tối đa 1 thông báo.
 */
router.post('/daily-reminders/check', authMiddleware, async (req, res) => {
  const userId = req.user?.userId || req.user?.id;
  try {
    const result = await checkAndSendDailyReminders({
      prisma,
      io: getIO(),
      targetUserId: userId
    });
    return res.json({
      dateStr: result.dateStr,
      timeStr: result.timeStr,
      checkedProjects: result.checkedProjects,
      createdCount: result.createdCount,
      notifications: result.notifications
    });
  } catch (err) {
    console.error('Lỗi kiểm tra nhắc nhẹ Daily:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi kiểm tra nhắc nhẹ Daily' });
  }
});

/**
 * GET /api/projects/:projectId/daily-reminder/status
 * Trả về cấu hình giờ Daily của Project và trạng thái nhắc nhở hôm nay của user hiện tại.
 */
router.get('/projects/:projectId/daily-reminder/status', authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user?.userId || req.user?.id;

  try {
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } }
    });
    if (!member && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Bạn không phải thành viên của dự án này' });
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        dailyReminderTime: true,
        dailyReminderEnabled: true,
        sprints: {
          where: { status: 'ACTIVE' },
          select: { id: true, name: true, status: true, startDate: true, endDate: true }
        }
      }
    });

    if (!project) {
      return res.status(404).json({ error: 'Không tìm thấy Project' });
    }

    const localInfo = getLocalTimeInfo();
    const activeSprint = (project.sprints || []).find((s) =>
      isSprintActiveOnDate(s, localInfo.dateStr)
    ) || null;

    const windowCheck = isWithinDailyReminderWindow(
      project.dailyReminderTime,
      new Date(),
      REMINDER_WINDOW_MINUTES
    );

    const [todayStandup, todayReminder] = await Promise.all([
      activeSprint
        ? prisma.dailyStandup.findFirst({
            where: {
              userId,
              reportDate: localInfo.dateObj,
              OR: [{ sprintId: activeSprint.id }, { projectId }]
            },
            select: { id: true }
          })
        : Promise.resolve(null),
      prisma.notification.findFirst({
        where: {
          userId,
          type: 'DAILY_REMINDER',
          reminderDate: localInfo.dateObj
        },
        select: { id: true, createdAt: true, projectId: true }
      })
    ]);

    return res.json({
      projectId: project.id,
      dailyReminderTime: project.dailyReminderTime || null,
      dailyReminderEnabled: Boolean(project.dailyReminderEnabled),
      windowMinutes: REMINDER_WINDOW_MINUTES,
      hasActiveSprint: Boolean(activeSprint),
      activeSprint,
      withinWindow: windowCheck.withinWindow,
      currentTime: localInfo.timeStr,
      hasSubmittedDailyToday: Boolean(todayStandup),
      alreadyRemindedToday: Boolean(todayReminder)
    });
  } catch (err) {
    console.error('Lỗi lấy trạng thái nhắc nhẹ Daily:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi lấy trạng thái nhắc nhẹ Daily' });
  }
});

module.exports = router;
