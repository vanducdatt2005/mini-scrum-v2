const express = require('express');
const router = express.Router();
const multer = require('multer');
const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');
const { invalidateProject } = require('../cache');
const { recordActivity } = require('../services/activityService');
const storage = require('../storage');
const {
  MAX_ATTACHMENT_SIZE_BYTES,
  MAX_ATTACHMENT_SIZE_MB,
  normalizeFileName,
  validateAttachmentFile,
  enrichAttachment
} = require('../services/attachmentService');



const getUserId = (req) => req.user?.userId || req.user?.id;

const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1] || (typeof req.query?.token === 'string' ? req.query.token : null);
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

async function verifyEntityMembership({ userStoryId, taskId, commentId, userId, systemRole }) {
  let projectId = null;

  if (userStoryId) {
    const story = await prisma.userStory.findUnique({
      where: { id: userStoryId },
      select: { id: true, projectId: true }
    });
    if (!story) {
      return { error: 'Không tìm thấy User Story tương ứng', status: 404 };
    }
    projectId = story.projectId;
  } else if (taskId) {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, userStory: { select: { projectId: true } } }
    });
    if (!task) {
      return { error: 'Không tìm thấy Task tương ứng', status: 404 };
    }
    projectId = task.userStory?.projectId || null;
  } else if (commentId) {
    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        userStory: { select: { projectId: true } },
        task: { select: { userStory: { select: { projectId: true } } } }
      }
    });
    if (!comment) {
      return { error: 'Không tìm thấy bình luận tương ứng', status: 404 };
    }
    projectId = comment.userStory?.projectId || comment.task?.userStory?.projectId || null;
  } else {
    return { error: 'Thiếu userStoryId, taskId hoặc commentId', status: 400 };
  }

  if (systemRole === 'ADMIN') {
    return { projectId };
  }

  if (projectId) {
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } },
      select: { status: true }
    });
    if (!member || (member.status && member.status !== 'ACCEPTED')) {
      return { error: 'Bạn không có quyền truy cập tệp đính kèm của dự án này', status: 403 };
    }
  }

  return { projectId };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_SIZE_BYTES
  },
  fileFilter: (req, file, cb) => {
    file.originalname = normalizeFileName(file.originalname);
    const validation = validateAttachmentFile({
      originalname: file.originalname,
      mimetype: file.mimetype
    });
    if (!validation.valid) {
      const err = new Error(validation.error);
      err.code = validation.code;
      err.statusCode = validation.status;
      return cb(err, false);
    }
    return cb(null, true);
  }
});

function handleMulterSingle(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        code: 'FILE_TOO_LARGE',
        error: `Dung lượng tệp vượt quá giới hạn cho phép (tối đa ${MAX_ATTACHMENT_SIZE_MB} MB).`
      });
    }

    return res.status(err.statusCode || 400).json({
      code: err.code || 'UPLOAD_VALIDATION_ERROR',
      error: err.message || 'Tệp tải lên không hợp lệ.'
    });
  });
}

// GET /api/attachments?userStoryId=... | ?taskId=...
router.get('/', authMiddleware, async (req, res) => {
  const { userStoryId, taskId } = req.query;
  const userId = getUserId(req);

  try {
    if (!userStoryId && !taskId) {
      return res.status(400).json({ error: 'Vui lòng cung cấp userStoryId hoặc taskId' });
    }

    const access = await verifyEntityMembership({
      userStoryId: userStoryId ? String(userStoryId) : null,
      taskId: taskId ? String(taskId) : null,
      userId,
      systemRole: req.user?.role
    });
    if (access.error) {
      return res.status(access.status).json({ error: access.error });
    }

    const where = {};
    if (userStoryId) where.userStoryId = String(userStoryId);
    if (taskId) where.taskId = String(taskId);

    const attachments = await prisma.attachment.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true, avatar: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    return res.json(attachments.map(enrichAttachment));
  } catch (error) {
    console.error('Lỗi tải danh sách attachment:', error);
    return res.status(500).json({ error: 'Lỗi máy chủ khi tải danh sách tệp đính kèm' });
  }
});

// POST /api/attachments/upload (AC1 & AC2)
router.post('/upload', authMiddleware, handleMulterSingle, async (req, res) => {
  const { userStoryId, taskId, commentId } = req.body || {};
  const userId = getUserId(req);
  let savedFile = null;

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Không có tệp được gửi lên' });
    }

    req.file.originalname = normalizeFileName(req.file.originalname);

    const postValidation = validateAttachmentFile({
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size
    });
    if (!postValidation.valid) {
      return res.status(postValidation.status).json({
        code: postValidation.code,
        error: postValidation.error
      });
    }

    const access = await verifyEntityMembership({
      userStoryId: userStoryId ? String(userStoryId) : null,
      taskId: taskId ? String(taskId) : null,
      commentId: commentId ? String(commentId) : null,
      userId,
      systemRole: req.user?.role
    });
    if (access.error) {
      return res.status(access.status).json({ error: access.error });
    }

    savedFile = await storage.save(req.file);

    const attachment = await prisma.attachment.create({
      data: {
        fileName: req.file.originalname,
        fileUrl: savedFile.url ?? null,
        publicId: savedFile.publicId ?? null,
        resourceType: savedFile.resourceType ?? null,
        storageType: savedFile.storageType ?? null,
        resourceVersion: savedFile.version ?? null,
        fileFormat: savedFile.format ?? null,
        fileType: req.file.mimetype,
        fileSize: req.file.size,
        userId,
        userStoryId: userStoryId ? String(userStoryId) : null,
        taskId: taskId ? String(taskId) : null,
        commentId: commentId ? String(commentId) : null
      },
      include: {
        user: { select: { id: true, fullName: true, avatar: true } }
      }
    });

    if (taskId || userStoryId) {
      recordActivity({
        entityType: taskId ? 'TASK' : 'USER_STORY',
        entityId: String(taskId || userStoryId),
        actorId: userId,
        actionType: 'ATTACHMENT_ADDED',
        changesPayload: {
          attachmentId: attachment.id,
          fileName: req.file.originalname,
          fileSize: req.file.size
        }
      });
    }

    if (userStoryId && access.projectId) {
      await invalidateProject(access.projectId, ['sprints', 'boardState']);
    }

    return res.status(201).json(enrichAttachment(attachment));
  } catch (error) {
    if (savedFile) {
      await storage.remove(savedFile.publicId ? { publicId: savedFile.publicId, resourceType: savedFile.resourceType } : savedFile.key);
    }
    console.error('Lỗi upload attachment:', error?.message || error);
    return res.status(error.statusCode || 500).json({
      code: error.code,
      error: error.message || 'Lỗi máy chủ khi lưu tệp đính kèm'
    });
  }
});

// GET /api/attachments/:id/download - Tải / xem tệp đính kèm (chỉ thành viên dự án)
router.get('/:id/download', authMiddleware, async (req, res) => {
  const userId = getUserId(req);

  try {
    const att = await prisma.attachment.findUnique({ where: { id: req.params.id } });
    if (!att) {
      return res.status(404).json({ error: 'Không tìm thấy tệp đính kèm' });
    }

    const access = await verifyEntityMembership({
      userStoryId: att.userStoryId,
      taskId: att.taskId,
      commentId: att.commentId,
      userId,
      systemRole: req.user?.role
    });
    if (access.error) {
      return res.status(access.status).json({ error: access.error });
    }

    if (att.publicId) {
      const signedUrl = storage.getUrl({
        publicId: att.publicId,
        resourceType: att.resourceType,
        storageType: att.storageType,
        version: att.resourceVersion,
        format: att.fileFormat
      });
      return res.redirect(signedUrl);
    }

    const filePath = await storage.getFilePath(att.fileUrl);
    if (!filePath) {
      return res.status(404).json({ error: 'Tệp đính kèm không tồn tại trên hệ thống lưu trữ' });
    }

    res.setHeader('Content-Type', att.fileType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(att.fileName)}`);
    return res.sendFile(filePath);
  } catch (error) {
    console.error('Lỗi tải attachment:', error);
    return res.status(500).json({ error: 'Lỗi máy chủ khi tải tệp đính kèm' });
  }
});

// DELETE /api/attachments/:id (AC3)
router.delete('/:id', authMiddleware, async (req, res) => {
  const userId = getUserId(req);

  try {
    const att = await prisma.attachment.findUnique({ where: { id: req.params.id } });
    if (!att) {
      return res.status(404).json({ error: 'Không tìm thấy tệp đính kèm cần xóa' });
    }

    const access = await verifyEntityMembership({
      userStoryId: att.userStoryId,
      taskId: att.taskId,
      commentId: att.commentId,
      userId,
      systemRole: req.user?.role
    });
    if (access.error && att.userId !== userId) {
      return res.status(access.status).json({ error: access.error });
    }

    await prisma.attachment.delete({ where: { id: att.id } });
    await storage.remove(
      att.publicId
        ? { publicId: att.publicId, resourceType: att.resourceType, storageType: att.storageType }
        : att.fileUrl
    );

    if (att.taskId || att.userStoryId) {
      recordActivity({
        entityType: att.taskId ? 'TASK' : 'USER_STORY',
        entityId: att.taskId || att.userStoryId,
        actorId: userId,
        actionType: 'ATTACHMENT_REMOVED',
        changesPayload: {
          attachmentId: att.id,
          fileName: att.fileName
        }
      });
    }

    if (att.userStoryId && access.projectId) {
      await invalidateProject(access.projectId, ['sprints', 'boardState']);
    }

    return res.json({
      message: 'Đã gỡ tệp đính kèm thành công',
      id: att.id
    });
  } catch (error) {
    console.error('Lỗi xóa attachment:', error);
    return res.status(500).json({ error: 'Lỗi máy chủ khi xóa tệp đính kèm' });
  }
});

router.verifyEntityMembership = verifyEntityMembership;
router.authMiddleware = authMiddleware;

module.exports = router;
