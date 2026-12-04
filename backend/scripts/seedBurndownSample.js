const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const { toVNDateString } = require('../src/services/burndownService');

const prisma = new PrismaClient();

const SAMPLE_SPRINT_NAME = 'Sprint Mẫu Burndown (SCRUM-78)';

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

  const existingSprint = await prisma.sprint.findFirst({
    where: { projectId, name: SAMPLE_SPRINT_NAME }
  });

  if (existingSprint) {
    console.log(`Sprint mẫu đã tồn tại (không tạo trùng): ${existingSprint.id} - "${existingSprint.name}"`);
    return;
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

  const todayStr = toVNDateString(new Date());
  const startStr = addDays(todayStr, -3); // Bắt đầu từ 3 ngày trước
  const endStr = addDays(todayStr, 3);    // Kết thúc sau 3 ngày nữa (7 ngày)

  const sprint = await prisma.sprint.create({
    data: {
      name: SAMPLE_SPRINT_NAME,
      goal: 'Dữ liệu mẫu trực quan hóa biểu đồ Burndown theo giờ',
      projectId,
      status: 'ACTIVE',
      startDate: vnDateAt(startStr, '00:00:00'),
      endDate: vnDateAt(endStr, '23:59:59')
    }
  });

  const story1 = await prisma.userStory.create({
    data: {
      title: 'Xây dựng API & Logic Burndown Chart',
      projectId,
      sprintId: sprint.id,
      storyPoints: 8,
      status: 'IN_PROGRESS'
    }
  });

  const story2 = await prisma.userStory.create({
    data: {
      title: 'Hiển thị biểu đồ & cảnh báo trên Reports',
      projectId,
      sprintId: sprint.id,
      storyPoints: 5,
      status: 'IN_PROGRESS'
    }
  });

  const task1 = await prisma.task.create({
    data: { title: 'Viết hàm computeBurndown', storyId: story1.id, estimateHours: 12, status: 'DONE' }
  });
  const task2 = await prisma.task.create({
    data: { title: 'Mở rộng API /burndown', storyId: story1.id, estimateHours: 10, status: 'IN_PROGRESS' }
  });
  const task3 = await prisma.task.create({
    data: { title: 'Cập nhật BurndownChart.jsx', storyId: story2.id, estimateHours: 10, status: 'IN_PROGRESS' }
  });
  const task4 = await prisma.task.create({
    data: { title: 'Cập nhật trang Reports.jsx', storyId: story2.id, estimateHours: 8, status: 'TODO' }
  });
  await prisma.task.create({
    data: { title: 'Task mẫu chưa ước lượng giờ', storyId: story2.id, estimateHours: null, status: 'TODO' }
  });

  await prisma.workLog.createMany({
    data: [
      { taskId: task1.id, userId, hours: 6, note: 'Thiết kế thuật toán & xử lý UTC+7', loggedAt: vnDateAt(startStr, '16:00:00') },
      { taskId: task1.id, userId, hours: 6, note: 'Hoàn thiện computeBurndown', loggedAt: vnDateAt(addDays(startStr, 1), '15:30:00') },
      { taskId: task2.id, userId, hours: 5, note: 'Tích hợp API burndown', loggedAt: vnDateAt(addDays(startStr, 2), '14:00:00') },
      { taskId: task3.id, userId, hours: 4, note: 'Vẽ biểu đồ 2 đường Lý tưởng & Thực tế', loggedAt: vnDateAt(todayStr, '11:00:00') }
    ]
  });

  console.log(`Đã tạo dữ liệu mẫu Burndown thành công!`);
  console.log(`- Project ID: ${projectId}`);
  console.log(`- Sprint ID: ${sprint.id} (${startStr} -> ${endStr})`);
  console.log(`- Tổng công việc ước lượng: 40h (4 Task có ước lượng, 1 Task chưa ước lượng)`);
  console.log(`- Tổng giờ đã log: 21h`);
}

main()
  .catch((err) => {
    console.error('Lỗi khi chạy seedBurndownSample:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

