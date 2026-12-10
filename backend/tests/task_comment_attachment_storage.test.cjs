const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const jwt = require('jsonwebtoken');

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const idx = line.indexOf('=');
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (k && !process.env[k]) process.env[k] = v;
    }
  }
}
process.env.STORAGE_DRIVER = 'local';

const { PrismaClient } = require('@prisma/client');
const attachmentRoutes = require('../src/routes/attachmentRoutes');
const commentRoutes = require('../src/routes/commentRoutes');
const storage = require('../src/storage');
const { MAX_ATTACHMENT_SIZE_BYTES, normalizeFileName, sanitizeFileName } = require('../src/services/attachmentService');

test('Storage & Sanitization Unit: STORAGE_DRIVER mặc định local và chống path traversal', async () => {
  assert.equal(storage.driverName, 'local');
  assert.equal(sanitizeFileName('..\\..\\..\\secret/../../evil.txt'), 'evil.txt');
  assert.equal(await storage.getFilePath('../../package.json'), null);
});

test('Vietnamese Filename Unit: normalizeFileName & sanitizeFileName cho vịt.jpg, Báo cáo tuần.docx, ASCII', () => {
  const garbledVit = Buffer.from('vịt.jpg', 'utf8').toString('latin1');
  const garbledBaoCao = Buffer.from('Báo cáo tuần.docx', 'utf8').toString('latin1');

  assert.equal(normalizeFileName(garbledVit), 'vịt.jpg');
  assert.equal(normalizeFileName('vịt.jpg'), 'vịt.jpg');
  assert.equal(normalizeFileName(garbledBaoCao), 'Báo cáo tuần.docx');
  assert.equal(normalizeFileName('Báo cáo tuần.docx'), 'Báo cáo tuần.docx');
  assert.equal(normalizeFileName('report-2026_v1.pdf'), 'report-2026_v1.pdf');

  // Key lưu trữ ASCII an toàn (bỏ dấu, thay khoảng trắng bằng '-', chống path traversal)
  assert.equal(sanitizeFileName(garbledVit), 'vit.jpg');
  assert.equal(sanitizeFileName(garbledBaoCao), 'Bao-cao-tuan.docx');
  assert.equal(sanitizeFileName('report-2026_v1.pdf'), 'report-2026_v1.pdf');
});

test('SCRUM-111 Integration: quyền (403), quá 10MB (400), loại file sai (400), xóa comment thì xóa file', async (t) => {
  const prisma = new PrismaClient();
  const app = express();
  app.use(express.json());
  app.use('/api/attachments', attachmentRoutes);
  app.use('/api', commentRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const apiBase = `http://127.0.0.1:${port}/api`;
  const jwtSecret = process.env.JWT_SECRET || 'mini_scrum_secret';
  const uploadDir = path.resolve(__dirname, '../uploads');
  const ts = Date.now();

  let project;
  let story;
  let task;
  let memberUser;
  let outsiderUser;
  const createdFilePaths = [];

  t.after(async () => {
    for (const p of createdFilePaths) {
      if (fs.existsSync(p)) {
        try { fs.unlinkSync(p); } catch {}
      }
    }
    try {
      if (task) {
        await prisma.activityLog.deleteMany({ where: { entityId: task.id } });
        await prisma.comment.deleteMany({ where: { taskId: task.id } });
        await prisma.attachment.deleteMany({ where: { taskId: task.id } });
        await prisma.task.deleteMany({ where: { id: task.id } });
      }
      if (story) {
        await prisma.userStory.deleteMany({ where: { id: story.id } });
      }
      if (project) {
        await prisma.projectMember.deleteMany({ where: { projectId: project.id } });
        await prisma.project.deleteMany({ where: { id: project.id } });
      }
      if (memberUser) await prisma.user.deleteMany({ where: { id: memberUser.id } });
      if (outsiderUser) await prisma.user.deleteMany({ where: { id: outsiderUser.id } });
    } finally {
      await prisma.$disconnect();
      server.close();
    }
  });

  memberUser = await prisma.user.create({
    data: {
      email: `scrum111-member-${ts}@test.local`,
      password: 'hashed_password',
      fullName: 'Member SCRUM-111',
      role: 'MEMBER'
    }
  });

  outsiderUser = await prisma.user.create({
    data: {
      email: `scrum111-outsider-${ts}@test.local`,
      password: 'hashed_password',
      fullName: 'Outsider SCRUM-111',
      role: 'MEMBER'
    }
  });

  project = await prisma.project.create({
    data: {
      name: `Project SCRUM-111 ${ts}`,
      members: {
        create: [{ userId: memberUser.id, role: 'DEV', status: 'ACCEPTED' }]
      }
    }
  });

  story = await prisma.userStory.create({
    data: {
      title: 'US SCRUM-111',
      projectId: project.id,
      status: 'TODO',
      priority: 'MEDIUM',
      storyPoints: 3
    }
  });

  task = await prisma.task.create({
    data: {
      title: 'Task SCRUM-111',
      storyId: story.id,
      status: 'TODO',
      estimateHours: 2
    }
  });

  const memberToken = jwt.sign({ id: memberUser.id, userId: memberUser.id, role: 'MEMBER' }, jwtSecret);
  const outsiderToken = jwt.sign({ id: outsiderUser.id, userId: outsiderUser.id, role: 'MEMBER' }, jwtSecret);

  // 1. Upload file hợp lệ (.txt, tên có path traversal) qua comment upload-attachment
  const txtContent = 'Noi dung ghi chu task SCRUM-111';
  const validForm = new FormData();
  validForm.append('taskId', task.id);
  validForm.append('files', new Blob([txtContent], { type: 'text/plain' }), '../../ghi-chu.txt');

  const uploadRes = await fetch(`${apiBase}/comments/upload-attachment`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` },
    body: validForm
  });
  assert.equal(uploadRes.status, 201);
  const uploaded = await uploadRes.json();
  assert.ok(uploaded.id);
  assert.ok(uploaded.fileUrl.startsWith('/uploads/'));
  assert.equal(uploaded.fileUrl.includes('..'), false);

  const storedPath = path.join(uploadDir, path.basename(uploaded.fileUrl));
  createdFilePaths.push(storedPath);
  assert.equal(fs.existsSync(storedPath), true);

  // 2. Quyền xem/tải file: thành viên project -> 200; ngoài project -> 403
  const memberDownloadRes = await fetch(`${apiBase}/attachments/${uploaded.id}/download`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(memberDownloadRes.status, 200);
  assert.equal(await memberDownloadRes.text(), txtContent);

  const outsiderDownloadRes = await fetch(`${apiBase}/attachments/${uploaded.id}/download`, {
    headers: { Authorization: `Bearer ${outsiderToken}` }
  });
  assert.equal(outsiderDownloadRes.status, 403);

  // 3. Quá 10MB -> 400
  const oversizeBuf = Buffer.alloc(MAX_ATTACHMENT_SIZE_BYTES + 1024, 0x61);
  const oversizeForm = new FormData();
  oversizeForm.append('taskId', task.id);
  oversizeForm.append('files', new Blob([oversizeBuf], { type: 'text/plain' }), 'qua-10mb.txt');

  const oversizeRes = await fetch(`${apiBase}/comments/upload-attachment`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` },
    body: oversizeForm
  });
  assert.equal(oversizeRes.status, 400);
  const oversizeBody = await oversizeRes.json();
  assert.equal(oversizeBody.code, 'FILE_TOO_LARGE');

  // 4. Loại file sai -> 400
  const invalidTypeForm = new FormData();
  invalidTypeForm.append('taskId', task.id);
  invalidTypeForm.append('files', new Blob(['console.log(1)'], { type: 'application/javascript' }), 'script.js');

  const invalidTypeRes = await fetch(`${apiBase}/comments/upload-attachment`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` },
    body: invalidTypeForm
  });
  assert.equal(invalidTypeRes.status, 400);
  const invalidTypeBody = await invalidTypeRes.json();
  assert.equal(invalidTypeBody.code, 'INVALID_FILE_TYPE');

  // 5. Tạo comment gắn attachment, sau đó xóa comment -> file trong storage phải bị xóa
  const commentRes = await fetch(`${apiBase}/tasks/${task.id}/comments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${memberToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      content: 'Comment có file đính kèm',
      attachmentIds: [uploaded.id]
    })
  });
  assert.equal(commentRes.status, 201);
  const comment = await commentRes.json();
  assert.equal(fs.existsSync(storedPath), true);

  const deleteCommentRes = await fetch(`${apiBase}/comments/${comment.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(deleteCommentRes.status, 200);
  assert.equal(fs.existsSync(storedPath), false);

  // 6. Upload tên tiếng Việt "vịt.jpg" qua multer -> lưu DB giữ nguyên tiếng Việt, key ASCII, download có filename*
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const vnForm = new FormData();
  vnForm.append('taskId', task.id);
  vnForm.append('files', new Blob([pngBytes], { type: 'image/jpeg' }), 'vịt.jpg');

  const vnUploadRes = await fetch(`${apiBase}/comments/upload-attachment`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` },
    body: vnForm
  });
  assert.equal(vnUploadRes.status, 201);
  const vnUploaded = await vnUploadRes.json();
  assert.equal(vnUploaded.fileName, 'vịt.jpg');
  assert.ok(vnUploaded.fileUrl.endsWith('-vit.jpg'));
  createdFilePaths.push(path.join(uploadDir, path.basename(vnUploaded.fileUrl)));

  const vnDownloadRes = await fetch(`${apiBase}/attachments/${vnUploaded.id}/download`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(vnDownloadRes.status, 200);
  const contentDisp = vnDownloadRes.headers.get('content-disposition') || '';
  assert.ok(contentDisp.includes(`filename*=UTF-8''${encodeURIComponent('vịt.jpg')}`));
});
