const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const { toVNDateString } = require('../src/services/burndownService');

const prisma = new PrismaClient();

const SAMPLE_SPRINT_NAME = 'Sprint Mẫu Burndown (SCRUM-78)';
const SAMPLE_STORY_TITLES = [
  'Xây dựng API & Logic Burndown Chart',
  'Hiển thị biểu đồ & cảnh báo trên Reports'
];

function vnDateAt(dateStr, timeStr = '09:00:00') {
  return new Date(`${dateStr}T${timeStr}+07:00`);
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function cleanupOldSample(projectId) {
  const oldSprints = await prisma.sprint.findMany({
    where: { projectId, name: SAMPLE_SPRINT_NAME },
    select: { id: true }
  });
  const oldSprintIds = oldSprints.map((s) => s.id);

  const storyWhere = oldSprintIds.length > 0
    ? {
        projectId,
        OR: [
          { title: { in: SAMPLE_STORY_TITLES } },
          { sprintId: { in: oldSprintIds } }
        ]
      }
    : {
        projectId,
        title: { in: SAMPLE_STORY_TITLES }
      };

  const oldStories = await prisma.userStory.findMany({
    where: storyWhere,
    select: { id: true }
  });
  const oldStoryIds = oldStories.map((s) => s.id);

  if (oldStoryIds.length > 0) {
    const oldTasks = await prisma.task.findMany({
      where: { storyId: { in: oldStoryIds } },
      select: { id: true }
    });
    const oldTaskIds = oldTasks.map((t) => t.id);

    if (oldTaskIds.length > 0) {
      await prisma.workLog.deleteMany({ where: { taskId: { in: oldTaskIds } } });
      await prisma.task.deleteMany({ where: { id: { in: oldTaskIds } } });
    }
    await prisma.userStory.deleteMany({ where: { id: { in: oldStoryIds } } });
  }

  if (oldSprintIds.length > 0) {
    await prisma.sprint.deleteMany({ where: { id: { in: oldSprintIds } } });
  }

  return { deletedSprints: oldSprintIds.length, deletedStories: oldStoryIds.length };
}

async function main() {
  const projectId = process.argv[2];
  if (!projectId) {
    console.error('Thiếu tham số projectId. Cách dùng: node backend/scripts/seedBurndownSample.js <projectId>');
    process.exit(1);
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) {
    console.error(`Không tìm thấy Project với id: ${projectId}`);
    process.exit(1);
  }

  const member = await prisma.projectMember.findFirst({
    where: { projectId },
    select: { userId: true }
  });
  const fallbackUser = member ? null : await prisma.user.findFirst({ select: { id: true } });
  const userId = member?.userId || fallbackUser?.id;

  if (!userId) {
    console.error('Không tìm thấy User nào trong hệ thống để gán WorkLog.');
    process.exit(1);
  }

  const cleaned = await cleanupOldSample(projectId);
  if (cleaned.deletedSprints > 0 || cleaned.deletedStories > 0) {
    console.log(`Đã dọn dữ liệu mẫu cũ: ${cleaned.deletedSprints} Sprint, ${cleaned.deletedStories} Story.`);
  }

  // Sprint 7 ngày nằm hoàn toàn trong quá khứ (kết thúc trước hôm nay 2 ngày)
  const todayStr = toVNDateString(new Date());
  const endStr = addDays(todayStr, -2);
  const startStr = addDays(endStr, -6);

  const sprint = await prisma.sprint.create({
    data: {
      name: SAMPLE_SPRINT_NAME,
      goal: 'Dữ liệu mẫu trực quan hóa biểu đồ Burndown theo giờ',
      projectId,
      status: 'COMPLETED',
      startDate: vnDateAt(startStr, '00:00:00'),
      endDate: vnDateAt(endStr, '23:59:59')
    }
  });

  const story1 = await prisma.userStory.create({
    data: {
      title: SAMPLE_STORY_TITLES[0],
      projectId,
      sprintId: sprint.id,
      storyPoints: 8,
      status: 'DONE'
    }
  });

  const story2 = await prisma.userStory.create({
    data: {
      title: SAMPLE_STORY_TITLES[1],
      projectId,
      sprintId: sprint.id,
      storyPoints: 5,
      status: 'DONE'
    }
  });

  const task1 = await prisma.task.create({
    data: { title: 'Viết hàm computeBurndown', storyId: story1.id, estimateHours: 12, status: 'DONE' }
  });
  const task2 = await prisma.task.create({
    data: { title: 'Mở rộng API /burndown', storyId: story1.id, estimateHours: 10, status: 'DONE' }
  });
  const task3 = await prisma.task.create({
    data: { title: 'Cập nhật BurndownChart.jsx', storyId: story2.id, estimateHours: 10, status: 'DONE' }
  });
  const task4 = await prisma.task.create({
    data: { title: 'Cập nhật trang Reports.jsx', storyId: story2.id, estimateHours: 8, status: 'DONE' }
  });
  await prisma.task.create({
    data: { title: 'Task mẫu chưa ước lượng giờ', storyId: story2.id, estimateHours: null, status: 'DONE' }
  });

  // Log work rải đều 7 ngày (ngày thứ 3 không log; có ngày chậm hơn và nhanh hơn đường lý tưởng)
  // Ideal (W=40, N=7): 40 -> 33.33 -> 26.67 -> 20 -> 13.33 -> 6.67 -> 0
  // Actual:             37 -> 35    -> 35    -> 17 -> 14    -> 5    -> 0
  await prisma.workLog.createMany({
    data: [
      { taskId: task1.id, userId, hours: 3, note: 'Ngày 1: Khởi tạo service & múi giờ UTC+7', loggedAt: vnDateAt(addDays(startStr, 0), '16:00:00') },
      { taskId: task1.id, userId, hours: 2, note: 'Ngày 2: Xử lý edge case ngày bắt đầu/kết thúc', loggedAt: vnDateAt(addDays(startStr, 1), '15:30:00') },
      // Ngày 3 (addDays(startStr, 2)): không log work (0h)
      { taskId: task1.id, userId, hours: 7, note: 'Ngày 4: Hoàn tất computeBurndown & unit test', loggedAt: vnDateAt(addDays(startStr, 3), '11:00:00') },
      { taskId: task2.id, userId, hours: 11, note: 'Ngày 4: Tích hợp API /burndown & kiểm tra quyền', loggedAt: vnDateAt(addDays(startStr, 3), '17:30:00') },
      { taskId: task3.id, userId, hours: 3, note: 'Ngày 5: Cập nhật khung biểu đồ Recharts', loggedAt: vnDateAt(addDays(startStr, 4), '14:00:00') },
      { taskId: task3.id, userId, hours: 9, note: 'Ngày 6: Hoàn thiện tooltip, nhãn trục và cảnh báo', loggedAt: vnDateAt(addDays(startStr, 5), '16:30:00') },
      { taskId: task4.id, userId, hours: 5, note: 'Ngày 7: Tích hợp Reports.jsx & hoàn tất kiểm thử', loggedAt: vnDateAt(addDays(startStr, 6), '15:00:00') }
    ]
  });

  console.log('Đã tạo dữ liệu mẫu Burndown thành công!');
  console.log(`- Project ID: ${projectId}`);
  console.log(`- Sprint ID: ${sprint.id} (status: COMPLETED, ${startStr} -> ${endStr})`);
  console.log('- Tổng công việc ước lượng: 40h (4 Task có ước lượng, 1 Task chưa ước lượng)');
  console.log('- Tổng giờ đã log: 40h (6 ngày có log, 1 ngày không log)');
}

main()
  .catch((err) => {
    console.error('Lỗi khi chạy seedBurndownSample:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
