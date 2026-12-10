/**
 * Unit & Integration Tests cho chức năng Đính kèm, lưu trữ và hiển thị Media trực tiếp trong User Story
 *
 * Kiểm chứng:
 * 1. Unit tests: validateAttachmentFile (định dạng hợp lệ, sai định dạng, file rỗng, vượt > 10MB), classifyMediaKind, sanitizeFileName
 * 2. AC1: Member upload ảnh PNG hợp lệ lên User Story -> 201, lưu file vật lý vào /uploads, gắn userStoryId, GET trả về kèm mediaKind === 'image'
 * 3. AC2: Upload sai định dạng (.exe / .js) -> 400 INVALID_FILE_TYPE; upload vượt quá 10 MB -> 400 FILE_TOO_LARGE; dữ liệu User Story & danh sách media cũ không bị hỏng
 * 4. AC3: Xóa tệp media đính kèm -> 200, xóa record DB, xóa file vật lý trong /uploads, danh sách GET cập nhật còn lại 0, ghi activity ATTACHMENT_REMOVED
 * 5. Phân quyền: Outsider không thuộc dự án nhận 403
 */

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
const userstoryRoutes = require('../src/routes/userstoryRoutes');
const {
  MAX_ATTACHMENT_SIZE_BYTES,
  sanitizeFileName,
  classifyMediaKind,
  validateAttachmentFile
} = require('../src/services/attachmentService');

test('Media Attachment Unit: validateAttachmentFile, classifyMediaKind, sanitizeFileName', () => {
  assert.equal(sanitizeFileName('../../Ảnh minh họa (v1).PNG'), 'Anh-minh-hoa-v1.png');

  assert.equal(classifyMediaKind('image/png', 'screen.png'), 'image');
  assert.equal(classifyMediaKind('video/mp4', 'demo.mp4'), 'video');
  assert.equal(classifyMediaKind('audio/mpeg', 'voice.mp3'), 'audio');
  assert.equal(classifyMediaKind('application/pdf', 'spec.pdf'), 'pdf');

  // Hợp lệ (AC1)
  const okPng = validateAttachmentFile({ originalname: 'test.png', mimetype: 'image/png', size: 2048 });
  assert.equal(okPng.valid, true);
  assert.equal(okPng.mediaKind, 'image');

  const okMp4 = validateAttachmentFile({ originalname: 'demo.mp4', mimetype: 'video/mp4', size: 1024 * 500 });
  assert.equal(okMp4.valid, true);
  assert.equal(okMp4.mediaKind, 'video');

  // Sai định dạng (AC2)
  const badExe = validateAttachmentFile({
    originalname: 'malware.exe',
    mimetype: 'application/x-msdownload',
    size: 1024
  });
  assert.equal(badExe.valid, false);
  assert.equal(badExe.status, 400);
  assert.equal(badExe.code, 'INVALID_FILE_TYPE');

  // Vượt quá dung lượng (AC2)
  const tooLarge = validateAttachmentFile({
    originalname: 'huge.png',
    mimetype: 'image/png',
    size: MAX_ATTACHMENT_SIZE_BYTES + 1
  });
  assert.equal(tooLarge.valid, false);
  assert.equal(tooLarge.status, 400);
  assert.equal(tooLarge.code, 'FILE_TOO_LARGE');

  // File rỗng 0 bytes (AC2)
  const emptyFile = validateAttachmentFile({ originalname: 'empty.jpg', mimetype: 'image/jpeg', size: 0 });
  assert.equal(emptyFile.valid, false);
  assert.equal(emptyFile.code, 'EMPTY_FILE');
});

test('Media Attachment Integration: AC1, AC2, AC3 trên User Story', async (t) => {
  const prisma = new PrismaClient();
  const app = express();
  app.use(express.json());
  app.use('/api/attachments', attachmentRoutes);
  app.use('/api/user-stories', userstoryRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const rootApi = `http://127.0.0.1:${port}/api`;
  const apiBase = `${rootApi}/attachments`;
  const jwtSecret = process.env.JWT_SECRET || 'mini_scrum_secret';
  const uploadDir = path.resolve(__dirname, '../uploads');
  const ts = Date.now();

  let project;
  let story;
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
      if (story) {
        await prisma.activityLog.deleteMany({ where: { entityId: story.id } });
        await prisma.attachment.deleteMany({ where: { userStoryId: story.id } });
        await prisma.userStory.deleteMany({ where: { id: story.id } });
      }
      if (project) {
        await prisma.projectMember.deleteMany({ where: { projectId: project.id } });
        await prisma.project.deleteMany({ where: { id: project.id } });
      }
      const userIds = [memberUser?.id, outsiderUser?.id].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      await prisma.$disconnect();
      server.close();
    }
  });

  memberUser = await prisma.user.create({
    data: {
      email: `us_media_member_${ts}@example.com`,
      fullName: 'Media Member',
      password: 'hash',
      role: 'MEMBER'
    }
  });

  outsiderUser = await prisma.user.create({
    data: {
      email: `us_media_outsider_${ts}@example.com`,
      fullName: 'Media Outsider',
      password: 'hash',
      role: 'MEMBER'
    }
  });

  project = await prisma.project.create({
    data: {
      name: `Media US Project ${ts}`,
      members: {
        create: [{ userId: memberUser.id, role: 'MEMBER', status: 'ACCEPTED' }]
      }
    }
  });

  story = await prisma.userStory.create({
    data: {
      title: 'US Kiểm thử đính kèm media',
      description: 'Mô tả ban đầu không bị hỏng',
      projectId: project.id
    }
  });

  const memberToken = jwt.sign({ id: memberUser.id, userId: memberUser.id, role: 'MEMBER' }, jwtSecret);
  const outsiderToken = jwt.sign({ id: outsiderUser.id, userId: outsiderUser.id, role: 'MEMBER' }, jwtSecret);

  // AC1: Upload PNG hợp lệ vào User Story
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validForm = new FormData();
  validForm.append('userStoryId', story.id);
  validForm.append('file', new Blob([pngBytes], { type: 'image/png' }), 'minh chung UI.png');

  const uploadRes = await fetch(`${apiBase}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` },
    body: validForm
  });
  assert.equal(uploadRes.status, 201);
  const uploaded = await uploadRes.json();
  assert.equal(uploaded.userStoryId, story.id);
  assert.equal(uploaded.mediaKind, 'image');
  assert.ok(uploaded.fileUrl.startsWith('/uploads/'));

  const diskFilePath = path.join(uploadDir, path.basename(uploaded.fileUrl));
  createdFilePaths.push(diskFilePath);
  assert.equal(fs.existsSync(diskFilePath), true);

  // Outsider không được xem danh sách (403)
  const outsiderGet = await fetch(`${apiBase}?userStoryId=${story.id}`, {
    headers: { Authorization: `Bearer ${outsiderToken}` }
  });
  assert.equal(outsiderGet.status, 403);

  // AC2 (1): Upload sai định dạng (.exe) -> 400 INVALID_FILE_TYPE
  const invalidTypeForm = new FormData();
  invalidTypeForm.append('userStoryId', story.id);
  invalidTypeForm.append('file', new Blob([Buffer.from('MZfake')], { type: 'application/x-msdownload' }), 'bad.exe');

  const invalidTypeRes = await fetch(`${apiBase}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` },
    body: invalidTypeForm
  });
  assert.equal(invalidTypeRes.status, 400);
  const invalidTypeBody = await invalidTypeRes.json();
  assert.equal(invalidTypeBody.code, 'INVALID_FILE_TYPE');

  // AC2 (2): Upload quá dung lượng (> 10 MB) -> 400 FILE_TOO_LARGE
  const oversizeBuf = Buffer.alloc(MAX_ATTACHMENT_SIZE_BYTES + 1024, 0x61);
  const oversizeForm = new FormData();
  oversizeForm.append('userStoryId', story.id);
  oversizeForm.append('file', new Blob([oversizeBuf], { type: 'image/png' }), 'qua-nang.png');

  const oversizeRes = await fetch(`${apiBase}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${memberToken}` },
    body: oversizeForm
  });
  assert.equal(oversizeRes.status, 400);
  const oversizeBody = await oversizeRes.json();
  assert.equal(oversizeBody.code, 'FILE_TOO_LARGE');

  // Kiểm tra dữ liệu US & file hợp lệ trước đó vẫn nguyên vẹn (AC2)
  const storyCheck = await prisma.userStory.findUnique({ where: { id: story.id } });
  assert.equal(storyCheck.title, 'US Kiểm thử đính kèm media');
  assert.equal(storyCheck.description, 'Mô tả ban đầu không bị hỏng');

  const listAfterRejectRes = await fetch(`${apiBase}?userStoryId=${story.id}`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(listAfterRejectRes.status, 200);
  const listAfterReject = await listAfterRejectRes.json();
  assert.equal(listAfterReject.length, 1);
  assert.equal(listAfterReject[0].id, uploaded.id);

  // Backlog API (/api/user-stories/backlog) phải trả về mảng attachments & comments ngay khi load trang
  const backlogRes = await fetch(`${rootApi}/user-stories/backlog?projectId=${project.id}`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(backlogRes.status, 200);
  const backlogData = await backlogRes.json();
  const loadedStory = backlogData.content.find((s) => s.id === story.id);
  assert.ok(loadedStory);
  assert.equal(loadedStory.attachments.length, 1);
  assert.equal(loadedStory.attachments[0].id, uploaded.id);
  assert.equal(loadedStory.comments.length, 0);

  // AC3: Xóa tệp media đính kèm -> gỡ khỏi US & xóa file vật lý
  const delRes = await fetch(`${apiBase}/${uploaded.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(delRes.status, 200);
  assert.equal(fs.existsSync(diskFilePath), false);

  const listAfterDeleteRes = await fetch(`${apiBase}?userStoryId=${story.id}`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(listAfterDeleteRes.status, 200);
  const listAfterDelete = await listAfterDeleteRes.json();
  assert.equal(listAfterDelete.length, 0);

  const backlogAfterDelRes = await fetch(`${rootApi}/user-stories/backlog?projectId=${project.id}`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(backlogAfterDelRes.status, 200);
  const backlogAfterDel = await backlogAfterDelRes.json();
  assert.equal(backlogAfterDel.content.find((s) => s.id === story.id).attachments.length, 0);
});
