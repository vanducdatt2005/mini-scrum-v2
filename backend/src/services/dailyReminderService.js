/**
 * dailyReminderService.js
 * ---------------------------------------------------------------------------
 * Dịch vụ nhắc nhẹ Daily Stand-up trong giờ Sprint (US47).
 *
 * - AC1: Given Project cấu hình giờ Daily (vd 09:00) và Sprint Active
 *        -> When đến giờ +/- 15' mà user chưa gửi Daily -> Then tạo 1 notification in-app.
 * - AC2: Given đã gửi Daily -> When đến giờ -> Then không nhắc.
 *        Chỉ tối đa 1 thông báo nhắc nhở mỗi ngày cho 1 user.
 * ---------------------------------------------------------------------------
 */

const REMINDER_WINDOW_MINUTES = 15;
const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

/**
 * Chuẩn hóa và kiểm tra định dạng giờ "HH:mm" (24h).
 * @param {string|null|undefined} timeStr
 * @returns {{ hours: number, minutes: number, totalMinutes: number, normalized: string } | null}
 */
function parseReminderTime(timeStr) {
  if (timeStr === null || timeStr === undefined) return null;
  const trimmed = String(timeStr).trim();
  const match = trimmed.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return {
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
    normalized: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  };
}

/**
 * Lấy ngày YYYY-MM-DD và giờ phút hiện tại theo múi giờ chuẩn (mặc định Asia/Ho_Chi_Minh).
 * @param {Date} date
 * @param {string} timeZone
 */
function getLocalTimeInfo(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const validDate = date instanceof Date && !isNaN(date.getTime()) ? date : new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(validDate);

    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }

    const year = map.year;
    const month = map.month;
    const day = map.day;
    const hours = Number(map.hour) % 24;
    const minutes = Number(map.minute);
    const dateStr = `${year}-${month}-${day}`;

    return {
      dateStr,
      dateObj: new Date(`${dateStr}T00:00:00.000Z`),
      hours,
      minutes,
      totalMinutes: hours * 60 + minutes,
      timeStr: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    };
  } catch (err) {
    const year = validDate.getFullYear();
    const month = String(validDate.getMonth() + 1).padStart(2, '0');
    const day = String(validDate.getDate()).padStart(2, '0');
    const hours = validDate.getHours();
    const minutes = validDate.getMinutes();
    const dateStr = `${year}-${month}-${day}`;
    return {
      dateStr,
      dateObj: new Date(`${dateStr}T00:00:00.000Z`),
      hours,
      minutes,
      totalMinutes: hours * 60 + minutes,
      timeStr: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    };
  }
}

/**
 * Kiểm tra thời điểm `now` có nằm trong khung giờ [dailyTime - 15', dailyTime + 15'] không (AC1).
 * @param {string} configuredTimeStr
 * @param {Date} now
 * @param {number} windowMinutes
 * @param {string} timeZone
 */
function isWithinDailyReminderWindow(
  configuredTimeStr,
  now = new Date(),
  windowMinutes = REMINDER_WINDOW_MINUTES,
  timeZone = DEFAULT_TIMEZONE
) {
  const parsed = parseReminderTime(configuredTimeStr);
  if (!parsed) {
    return { withinWindow: false, diffMinutes: null, currentTimeStr: null, targetTimeStr: null };
  }

  const localInfo = getLocalTimeInfo(now, timeZone);
  let diff = Math.abs(localInfo.totalMinutes - parsed.totalMinutes);
  if (diff > 720) {
    diff = 1440 - diff;
  }

  return {
    withinWindow: diff <= windowMinutes,
    diffMinutes: diff,
    currentTimeStr: localInfo.timeStr,
    targetTimeStr: parsed.normalized
  };
}

/**
 * Kiểm tra Sprint có đang ở trạng thái ACTIVE không (AC1).
 * Lưu ý: Chỉ cần sprint.status === 'ACTIVE' là hợp lệ (không chặn nếu endDate quá hạn nhưng Sprint chưa kết thúc).
 */
function isSprintActiveOnDate(sprint, dateStr, timeZone = DEFAULT_TIMEZONE) {
  if (!sprint || sprint.status !== 'ACTIVE') return false;
  if (sprint.startDate) {
    const startStr = getLocalTimeInfo(new Date(sprint.startDate), timeZone).dateStr;
    if (dateStr < startStr) return false;
  }
  return true;
}

/**
 * Quét các Project có Sprint ACTIVE + cấu hình giờ Daily đang trong khung +/- 15'
 * và tạo tối đa 1 thông báo in-app mỗi ngày cho mỗi user chưa gửi Daily.
 *
 * @param {object} params
 * @param {import('@prisma/client').PrismaClient} params.prisma
 * @param {import('socket.io').Server|null} [params.io]
 * @param {Date} [params.now]
 * @param {string|null} [params.targetUserId]
 * @param {string|null} [params.targetProjectId]
 * @param {string} [params.timeZone]
 */
async function checkAndSendDailyReminders({
  prisma,
  io = null,
  now = new Date(),
  targetUserId = null,
  targetProjectId = null,
  timeZone = DEFAULT_TIMEZONE
}) {
  if (!prisma) throw new Error('Thiếu PrismaClient instance');

  const localInfo = getLocalTimeInfo(now, timeZone);
  const projectWhere = {
    dailyReminderEnabled: true,
    dailyReminderTime: { not: null },
    sprints: { some: { status: 'ACTIVE' } }
  };
  if (targetProjectId) {
    projectWhere.id = targetProjectId;
  }

  const projects = await prisma.project.findMany({
    where: projectWhere,
    select: {
      id: true,
      name: true,
      dailyReminderTime: true,
      dailyReminderEnabled: true,
      sprints: {
        where: { status: 'ACTIVE' },
        select: { id: true, name: true, status: true, startDate: true, endDate: true }
      },
      members: {
        where: {
          status: 'ACCEPTED',
          ...(targetUserId ? { userId: targetUserId } : {})
        },
        select: { userId: true }
      }
    }
  });

  const createdNotifications = [];
  const skipped = [];

  for (const project of projects) {
    const windowCheck = isWithinDailyReminderWindow(
      project.dailyReminderTime,
      now,
      REMINDER_WINDOW_MINUTES,
      timeZone
    );

    if (!windowCheck.withinWindow) {
      skipped.push({
        projectId: project.id,
        reason: 'OUTSIDE_WINDOW',
        currentTime: windowCheck.currentTimeStr,
        dailyTime: windowCheck.targetTimeStr
      });
      continue;
    }

    const activeSprint = (project.sprints || []).find((s) =>
      isSprintActiveOnDate(s, localInfo.dateStr, timeZone)
    );
    if (!activeSprint) {
      skipped.push({ projectId: project.id, reason: 'NO_ACTIVE_SPRINT_IN_DATE' });
      continue;
    }

    const memberUserIds = [...new Set((project.members || []).map((m) => m.userId).filter(Boolean))];
    if (memberUserIds.length === 0) continue;

    // 1. Lấy những thành viên đã gửi Daily hôm nay (AC2)
    const todayStandups = await prisma.dailyStandup.findMany({
      where: {
        userId: { in: memberUserIds },
        reportDate: localInfo.dateObj,
        OR: [{ sprintId: activeSprint.id }, { projectId: project.id }]
      },
      select: { userId: true }
    });
    const submittedUserIds = new Set(todayStandups.map((s) => s.userId));

    // 2. Kiểm tra những thành viên ĐÃ nhận tối đa 1 thông báo nhắc nhở hôm nay (AC2)
    const existingReminders = await prisma.notification.findMany({
      where: {
        userId: { in: memberUserIds },
        type: 'DAILY_REMINDER',
        reminderDate: localInfo.dateObj
      },
      select: { userId: true }
    });
    const alreadyRemindedUserIds = new Set(existingReminders.map((n) => n.userId));

    for (const userId of memberUserIds) {
      if (submittedUserIds.has(userId) || alreadyRemindedUserIds.has(userId)) {
        continue;
      }

      const reminderKey = `${userId}_${localInfo.dateStr}`;
      const content = `Nhắc nhẹ: Đã đến giờ Daily (${windowCheck.targetTimeStr}) của dự án "${project.name}" (${activeSprint.name}). Bạn nhớ gửi Daily Stand-up hôm nay nhé!`;
      const link = `/projects/${project.id}/standup`;

      try {
        const created = await prisma.notification.create({
          data: {
            userId,
            projectId: project.id,
            type: 'DAILY_REMINDER',
            taskTitle: `Nhắc nhẹ Daily (${windowCheck.targetTimeStr})`,
            content,
            link,
            isRead: false,
            reminderDate: localInfo.dateObj,
            reminderKey
          },
          include: {
            project: { select: { id: true, name: true } }
          }
        });

        alreadyRemindedUserIds.add(userId);
        createdNotifications.push(created);

        if (io) {
          const payload = {
            id: created.id,
            recipient_id: userId,
            userId,
            project_id: project.id,
            projectId: project.id,
            project_name: project.name,
            sprint_id: activeSprint.id,
            sprint_name: activeSprint.name,
            type: 'DAILY_REMINDER',
            taskTitle: created.taskTitle,
            content: created.content,
            message: created.content,
            link: created.link,
            is_read: false,
            isRead: false,
            created_at: created.createdAt,
            createdAt: created.createdAt,
            project: { id: project.id, name: project.name }
          };
          io.to(`user_${userId}`).emit('DAILY_REMINDER', payload);
          io.to(`user_${userId}`).emit('notification:new', payload);
        }
      } catch (err) {
        // Bỏ qua an toàn nếu vi phạm unique constraint reminder_key (tránh gửi trùng khi chạy song song)
        if (err.code === 'P2002') {
          alreadyRemindedUserIds.add(userId);
          continue;
        }
        throw err;
      }
    }
  }

  return {
    dateStr: localInfo.dateStr,
    timeStr: localInfo.timeStr,
    checkedProjects: projects.length,
    createdCount: createdNotifications.length,
    notifications: createdNotifications,
    skipped
  };
}

module.exports = {
  REMINDER_WINDOW_MINUTES,
  DEFAULT_TIMEZONE,
  parseReminderTime,
  getLocalTimeInfo,
  isWithinDailyReminderWindow,
  isSprintActiveOnDate,
  checkAndSendDailyReminders
};
