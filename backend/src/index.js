const express = require("express");
const http = require("http");
const { initSocket, getIO } = require("./socket");
const cors = require("cors");
const dotenv = require("dotenv");
const { prisma } = require("./config/prisma");
const { getOrSet, invalidate, invalidateProject, projectCacheKeys, DEFAULT_TTL_SECONDS } = require("./cache");
const { errorHandler } = require("./utils/errorHandler");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const userstoryRoutes = require('./routes/userstoryRoutes');
const standupRoutes = require('./routes/standupRoutes');
const multer = require('multer');
const path = require('path');
// ... các import khác
const commentRoutes = require('./routes/commentRoutes');
const attachmentRoutes = require('./routes/attachmentRoutes');
const storage = require('./storage');
const sprintCeremonyRoutes = require('./routes/sprintCeremonyRoutes');
const sprintSummaryRoutes = require('./routes/sprintSummaryRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const activityRoutes = require('./routes/activityRoutes');
const retroRoutes = require('./routes/retroRoutes');
const pokerLeaderboardRoutes = require('./routes/pokerLeaderboardRoutes');
const dailyReminderRoutes = require('./routes/dailyReminderRoutes');
const onboardingRoutes = require('./routes/onboardingRoutes');
const offboardingRoutes = require('./routes/offboardingRoutes');
const { persistPokerRoundVotes } = require('./services/pokerLeaderboardService');
const { parseReminderTime, checkAndSendDailyReminders } = require('./services/dailyReminderService');
const { getUserDailyStreak } = require('./services/streakService');
const { calculateSprintVelocity } = require('./services/velocityService');
const { computeBurndown } = require('./services/burndownService');
const { recordActivity, diffAndRecord, logActivity } = require('./services/activityService');
const { sendTaskAssignmentNotification } = require('./services/notificationService');


dotenv.config();
const app = express();
// Sử dụng singleton PrismaClient từ ./config/prisma
// Cấu hình CORS cho phép frontend truy cập
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  process.env.FRONTEND_URL,
].filter(Boolean);
app.use(cors({
  origin: true,
  credentials: true
}));
// app.use(cors({
//   origin: function (origin, callback) {
//     if (!origin) return callback(null, true);
//     if (allowedOrigins.includes(origin)) {
//       return callback(null, true);
//     }
//     if (origin.endsWith('.vercel.app')) {
//       return callback(null, true);
//     }
//     callback(new Error('Not allowed by CORS'));
//   },
//   methods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'OPTIONS'],
//   allowedHeaders: ['Content-Type', 'Authorization'],
//   credentials: true
// }));

//app.use(cors({
//origin: function (origin, callback) {
// Cho phép tất cả origin trong quá trình dev (bao gồm cả không có origin - Postman, mobile,...)
//callback(null, true);
//},
//methods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'OPTIONS'],
//allowedHeaders: ['Content-Type', 'Authorization'],
//credentials: true
//}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', async (req, res, next) => {
  try {
    const fileName = path.basename(req.path || '');
    if (!fileName || fileName === '.' || fileName === '..') {
      return res.status(400).json({ error: 'Tên tệp không hợp lệ' });
    }

    const att = await prisma.attachment.findFirst({
      where: { fileUrl: `/uploads/${fileName}` },
      select: { id: true, fileName: true, fileType: true, fileUrl: true, userId: true, userStoryId: true, taskId: true, commentId: true }
    });

    // Không phải attachment (ví dụ avatar) -> cho static middleware xử lý
    if (!att) {
      return next();
    }

    const token = req.headers.authorization?.split(' ')[1] || (typeof req.query?.token === 'string' ? req.query.token : null);
    if (!token) {
      return res.status(401).json({ error: 'Không có token xác thực' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET || 'mini_scrum_secret');
    } catch {
      return res.status(401).json({ error: 'Token không hợp lệ hoặc đã hết hạn' });
    }

    const userId = decoded.userId || decoded.id;
    if (att.userStoryId || att.taskId || att.commentId) {
      const access = await attachmentRoutes.verifyEntityMembership({
        userStoryId: att.userStoryId,
        taskId: att.taskId,
        commentId: att.commentId,
        userId,
        systemRole: decoded.role
      });
      if (access.error) {
        return res.status(access.status).json({ error: access.error });
      }
    } else if (att.userId !== userId && decoded.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Bạn không có quyền truy cập tệp đính kèm này' });
    }

    const filePath = await storage.getFilePath(att.fileUrl);
    if (!filePath) {
      return res.status(404).json({ error: 'Tệp đính kèm không tồn tại trên hệ thống lưu trữ' });
    }

    res.setHeader('Content-Type', att.fileType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(att.fileName)}`);
    return res.sendFile(filePath);
  } catch (err) {
    console.error('Lỗi kiểm tra quyền /uploads:', err);
    return res.status(500).json({ error: 'Lỗi máy chủ khi truy cập tệp đính kèm' });
  }
}, express.static(path.join(__dirname, '../uploads')));

// Đăng ký API
app.use('/api', commentRoutes);
app.use('/api/attachments', attachmentRoutes);
app.use('/api', notificationRoutes);
app.use('/api', activityRoutes);
app.use('/api', retroRoutes);
app.use('/api', pokerLeaderboardRoutes);
app.use('/api', dailyReminderRoutes);
app.use('/api', onboardingRoutes);
app.use('/api', offboardingRoutes);


// Middleware auth (dùng cho tất cả route cần quyền)
const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1]; // Bearer token
  if (!token) {
    return res.status(401).json({ error: "Không có token" });
  }
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "mini_scrum_secret");
    req.user = decoded; // { userId, email, role }
    next();
  } catch (err) {
    res.status(401).json({ error: "Token không hợp lệ" });
  }
};


app.use('/api/user-stories', userstoryRoutes);
app.use('/api/standups', authMiddleware, standupRoutes);
app.use('/api/sprints', authMiddleware, sprintCeremonyRoutes);
app.use('/api/sprints', authMiddleware, standupRoutes);
app.use('/api/projects', authMiddleware, standupRoutes);
// Mô-đun Tổng kết Sprint (End Sprint & Contribution Assessment)
// Auth được áp dụng bên trong router, không đưa vào đây để tránh chặn /api/login
app.use('/api', sprintSummaryRoutes);

console.log("🚀 Backend Mini Scrum Management System - Sprint 1 đang chạy...");

// Test server
app.get("/", (req, res) => {
  res.json({ message: "Backend Sprint 1 đang chạy tốt!" });
});

// US-001: ĐĂNG KÝ
app.post("/api/register", async (req, res) => {
  const { email, password, fullName } = req.body;

  // Validation password strength
  const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
  if (!passwordRegex.test(password)) {
    return res.status(400).json({ error: "Mật khẩu phải từ 8 ký tự, bao gồm chữ hoa, chữ thường, số và ký tự đặc biệt" });
  }

  try {
    const hashed = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { email, password: hashed, fullName },
    });
    res.status(201).json({ message: "Đăng ký thành công!", userId: user.id });
  } catch (err) {
    res
      .status(400)
      .json({ error: "Email đã tồn tại hoặc dữ liệu không hợp lệ" });
  }
});

// US-002: ĐĂNG NHẬP (từ code 2, đơn giản hơn nhưng giữ đầy đủ)
app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(401).json({ error: "Email không tồn tại hoặc sai mật khẩu" });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ error: "Email không tồn tại hoặc sai mật khẩu" });

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || "mini_scrum_secret",
      { expiresIn: "1d" }
    );
    res.json({
      message: "Đăng nhập thành công",
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        avatar: user.avatar,
      },
    });
  } catch (err) {
    res.status(500).json({ error: "Lỗi server khi đăng nhập" });
  }
});

// US-REFRESH: LÀM MỚI TOKEN (Cho phép tự động Refresh Token trước/khi Handshake Socket)
app.post("/api/auth/refresh", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = req.body.token || (authHeader?.startsWith("Bearer ") ? authHeader.split(" ")[1] : null);
    if (!token) {
      return res.status(401).json({ error: "Không tìm thấy token" });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET || "mini_scrum_secret");
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        decoded = jwt.decode(token);
        const now = Math.floor(Date.now() / 1000);
        if (decoded?.exp && now - decoded.exp > 7 * 24 * 60 * 60) {
          return res.status(401).json({ error: "Token đã hết hạn quá 7 ngày, vui lòng đăng nhập lại" });
        }
      } else {
        return res.status(401).json({ error: "Token không hợp lệ" });
      }
    }

    if (!decoded || !decoded.userId) {
      return res.status(401).json({ error: "Payload token không hợp lệ" });
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, fullName: true, role: true, avatar: true }
    });

    if (!user) {
      return res.status(401).json({ error: "Người dùng không tồn tại" });
    }

    const newToken = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || "mini_scrum_secret",
      { expiresIn: "1d" }
    );

    res.json({
      message: "Làm mới token thành công",
      token: newToken,
      user
    });
  } catch (err) {
    console.error("Lỗi khi làm mới token:", err);
    res.status(500).json({ error: "Lỗi server khi làm mới token" });
  }
});

// US-036: LẤY DANH SÁCH PROJECT (Chỉ lấy các project user tham gia)
app.get("/api/project", authMiddleware, async (req, res) => {
  const userId = req.user.userId;
  try {
    const projects = await prisma.project.findMany({
      where: {
        members: {
          some: { userId, status: "ACCEPTED" }
        }
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lấy danh sách dự án" });
  }
});

// US-039: TÌM KIẾM NGƯỜI DÙNG (Để gợi ý khi mời)
app.get("/api/users/search", authMiddleware, async (req, res) => {
  const { query } = req.query;
  if (!query || query.length < 2) return res.json([]);
  try {
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { email: { contains: query } },
          { fullName: { contains: query } }
        ]
      },
      select: { id: true, email: true, fullName: true },
      take: 10
    });
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: "Lỗi tìm kiếm người dùng" });
  }
});

// US-039: MỜI THÀNH VIÊN VÀO PROJECT (Sử dụng mời thông minh)
app.post("/api/project/:projectId/invite", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const { userId, role = "MEMBER" } = req.body;
  const requesterId = req.user.userId;

  try {
    // Kiểm tra requester có phải PO không
    const requester = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: requesterId, projectId } },
    });

    if (!requester || requester.status !== "ACCEPTED" || (requester.role !== "PO" && requester.role !== "SM")) {
      return res.status(403).json({ error: "Chỉ Product Owner (PO) hoặc Scrum Master (SM) mới có quyền mời thành viên!" });
    }

    // Mời thành viên với trạng thái PENDING (dùng upsert để reset nếu họ đã từng rời dự án)
    const member = await prisma.projectMember.upsert({
      where: { userId_projectId: { userId, projectId } },
      update: {
        status: "PENDING",
        role,
        offboardedAt: null,
        offboardedBy: null,
        offboardReason: null,
      },
      create: { userId, projectId, role, status: "PENDING" },
    });
    await prisma.$executeRaw`
      UPDATE "ProjectMember" SET "offboard_requested_at" = NULL
      WHERE "projectId" = ${projectId} AND "userId" = ${userId}
    `.catch(() => {});
    res.json({ message: "Đã gửi lời mời tham gia dự án!", member });
  } catch (err) {
    res.status(400).json({ error: "Lỗi khi gửi lời mời: " + err.message });
  }
});

// US-040: LẤY DANH SÁCH LỜI MỜI ĐANG CHỜ
app.get("/api/invitations", authMiddleware, async (req, res) => {
  const userId = req.user.userId;
  try {
    const invitations = await prisma.projectMember.findMany({
      where: { userId, status: "PENDING" },
      include: {
        project: {
          select: { name: true }
        }
      }
    });
    res.json(invitations);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lấy lời mời" });
  }
});

// US-041: PHẢN HỒI LỜI MỜI (ACCEPT / DECLINE)
app.post("/api/invitations/:id/respond", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { action } = req.body; // "ACCEPT" or "DECLINE"
  const userId = req.user.userId;

  try {
    const invitation = await prisma.projectMember.findFirst({
      where: { id, userId }
    });

    if (!invitation) return res.status(404).json({ error: "Không tìm thấy lời mời" });

    if (action === "ACCEPT") {
      await prisma.projectMember.update({
        where: { id },
        data: { status: "ACCEPTED" }
      });
      res.json({ message: "Chào mừng! Bạn đã tham gia dự án." });
    } else {
      // Decline = Xóa luôn theo yêu cầu của User
      await prisma.projectMember.delete({ where: { id } });
      res.json({ message: "Đã từ chối lời mời." });
    }
  } catch (err) {
    res.status(500).json({ error: "Lỗi phản hồi lời mời" });
  }
});

// Chi tiết Project (đổ dữ liệu cũ cho EditProject)
app.get("/api/project/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const project = await prisma.project.findUnique({
      where: { id },
    });
    if (!project) {
      return res.status(404).json({ error: "Không tìm thấy Project" });
    }
    res.json(project);
  } catch (err) {
    res.status(500).json({ error: "Lỗi server khi lấy chi tiết dự án" });
  }
});

// CẬP NHẬT PROJECT & SETTINGS (US-036 + Anonymous Mood + Daily Reminder Settings)
app.patch("/api/project/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { name, description, goal, isMoodAnonymous, dailyReminderTime, dailyReminderEnabled } = req.body;
  const userId = req.user.userId;

  try {
    // Kiểm tra quyền (PO, SM hoặc System ADMIN)
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId: id } },
    });
    const isAdmin = req.user.role === "ADMIN";
    const memberRole = (member?.role || "").toUpperCase();
    const isPrivileged = isAdmin || ["PO", "PRODUCT_OWNER", "SM", "SCRUM_MASTER", "ADMIN"].includes(memberRole);

    if (!isPrivileged) {
      return res.status(403).json({ error: "Bạn không có quyền chỉnh sửa thông tin dự án này." });
    }

    const updateData = {
      name: name || undefined,
      description: description !== undefined ? description : undefined,
      goal: goal !== undefined ? goal : undefined,
    };

    if (typeof isMoodAnonymous === "boolean") {
      updateData.isMoodAnonymous = isMoodAnonymous;
    }

    if (dailyReminderTime !== undefined) {
      if (dailyReminderTime === null || String(dailyReminderTime).trim() === "") {
        updateData.dailyReminderTime = null;
      } else {
        const parsedTime = parseReminderTime(dailyReminderTime);
        if (!parsedTime) {
          return res.status(400).json({ error: "Giờ Daily không hợp lệ. Vui lòng nhập theo định dạng HH:mm (vd: 09:00)" });
        }
        updateData.dailyReminderTime = parsedTime.normalized;
      }
    }

    if (typeof dailyReminderEnabled === "boolean") {
      updateData.dailyReminderEnabled = dailyReminderEnabled;
    }

    const updatedProject = await prisma.project.update({
      where: { id },
      data: updateData,
    });

    // Kiểm tra gửi nhắc nhẹ ngay nếu cấu hình giờ Daily mới rơi vào khung +/- 15' hiện tại
    if (dailyReminderTime !== undefined || dailyReminderEnabled !== undefined) {
      checkAndSendDailyReminders({ prisma, io: getIO(), targetProjectId: id }).catch((e) =>
        console.warn('[DailyReminder] Lỗi kiểm tra ngay sau khi cập nhật dự án:', e.message)
      );
    }

    await invalidateProject(id, ['settings']);
    res.json({ message: "Cập nhật dự án thành công", project: updatedProject });
  } catch (err) {
    console.error("Update project error:", err);
    res.status(500).json({ error: "Lỗi khi cập nhật dự án" });
  }
});

// API Lấy cấu hình Project Settings
// Cache: key=ms:v1:p:<projectId>:settings | TTL=CACHE_TTL_SECONDS (60s) | Invalidated by: PATCH /api/project/:id, PATCH /api/projects/:projectId/settings, DELETE /api/project/:projectId
app.get("/api/projects/:projectId/settings", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user.userId;

  try {
    const member = await prisma.projectMember.findFirst({
      where: { userId, projectId, status: "ACCEPTED" },
    });

    if (!member && req.user.role !== "ADMIN") {
      // Kiểm tra tồn tại nếu không phải thành viên để giữ nguyên 404/403
      const exists = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
      if (!exists) {
        return res.status(404).json({ error: "Không tìm thấy Project" });
      }
      return res.status(403).json({ error: "Bạn không phải thành viên của dự án này" });
    }

    const keys = projectCacheKeys(projectId);
    const settings = await getOrSet(keys.settings, DEFAULT_TTL_SECONDS, async () => {
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: {
          id: true,
          name: true,
          isMoodAnonymous: true,
          dailyReminderTime: true,
          dailyReminderEnabled: true,
        },
      });
      if (!project) return null;
      return {
        projectId: project.id,
        name: project.name,
        isMoodAnonymous: Boolean(project.isMoodAnonymous),
        dailyReminderTime: project.dailyReminderTime || null,
        dailyReminderEnabled: Boolean(project.dailyReminderEnabled),
      };
    });

    if (!settings) {
      return res.status(404).json({ error: "Không tìm thấy Project" });
    }

    res.json(settings);
  } catch (err) {
    console.error("Get project settings error:", err);
    res.status(500).json({ error: "Lỗi khi lấy cấu hình dự án" });
  }
});

// API Cập nhật Project Settings (Anonymous Mood + Daily Reminder Settings cho SM / PO / Admin)
app.patch("/api/projects/:projectId/settings", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user.userId;

  try {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        isMoodAnonymous: true,
        dailyReminderTime: true,
        dailyReminderEnabled: true,
      },
    });

    if (!project) {
      return res.status(404).json({ error: "Không tìm thấy Project" });
    }

    const member = await prisma.projectMember.findFirst({
      where: { userId, projectId, status: "ACCEPTED" },
    });

    const isSystemAdmin = req.user.role === "ADMIN";
    const memberRole = (member?.role || "").toUpperCase();
    const canEditSettings = isSystemAdmin || ["SM", "SCRUM_MASTER", "PO", "PRODUCT_OWNER", "ADMIN"].includes(memberRole);

    if (!canEditSettings) {
      return res.status(403).json({
        error: "Chỉ Scrum Master, Product Owner hoặc Admin mới có quyền thay đổi cấu hình dự án",
        code: "FORBIDDEN_SETTINGS",
      });
    }

    const updateData = {};

    const rawToggle = req.body.isMoodAnonymous !== undefined ? req.body.isMoodAnonymous : req.body.is_mood_anonymous;
    if (rawToggle !== undefined) {
      if (typeof rawToggle !== "boolean") {
        return res.status(400).json({
          error: "Trường isMoodAnonymous phải là kiểu boolean (true / false)",
        });
      }
      updateData.isMoodAnonymous = rawToggle;
    }

    const rawReminderTime = req.body.dailyReminderTime !== undefined ? req.body.dailyReminderTime : req.body.daily_reminder_time;
    if (rawReminderTime !== undefined) {
      if (rawReminderTime === null || String(rawReminderTime).trim() === "") {
        updateData.dailyReminderTime = null;
      } else {
        const parsedTime = parseReminderTime(rawReminderTime);
        if (!parsedTime) {
          return res.status(400).json({
            error: "Giờ nhắc Daily không hợp lệ. Vui lòng nhập định dạng HH:mm (ví dụ: 09:00)",
          });
        }
        updateData.dailyReminderTime = parsedTime.normalized;
      }
    }

    const rawReminderEnabled = req.body.dailyReminderEnabled !== undefined ? req.body.dailyReminderEnabled : req.body.daily_reminder_enabled;
    if (rawReminderEnabled !== undefined) {
      if (typeof rawReminderEnabled !== "boolean") {
        return res.status(400).json({
          error: "Trường dailyReminderEnabled phải là kiểu boolean (true / false)",
        });
      }
      updateData.dailyReminderEnabled = rawReminderEnabled;
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        error: "Vui lòng cung cấp ít nhất một cấu hình hợp lệ để cập nhật",
      });
    }

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: updateData,
      select: {
        id: true,
        name: true,
        isMoodAnonymous: true,
        dailyReminderTime: true,
        dailyReminderEnabled: true,
      },
    });

    // Kiểm tra gửi nhắc nhẹ ngay nếu giờ Daily mới nằm trong khung +/- 15' hiện tại
    if (rawReminderTime !== undefined || rawReminderEnabled !== undefined) {
      checkAndSendDailyReminders({ prisma, io: getIO(), targetProjectId: projectId }).catch((e) =>
        console.warn('[DailyReminder] Lỗi kiểm tra ngay sau khi cập nhật settings:', e.message)
      );
    }

    await invalidate(projectCacheKeys(projectId).settings);

    res.json({
      message: "Cập nhật cấu hình dự án thành công",
      projectId: updated.id,
      isMoodAnonymous: updated.isMoodAnonymous,
      dailyReminderTime: updated.dailyReminderTime,
      dailyReminderEnabled: updated.dailyReminderEnabled,
      project: updated,
    });
  } catch (err) {
    console.error("Update project settings error:", err);
    res.status(500).json({ error: "Lỗi khi cập nhật cấu hình dự án" });
  }
});

// TẠO PROJECT (US-036)
app.post("/api/project", authMiddleware, async (req, res) => {
  const { name, description, goal } = req.body;
  const userId = req.user.userId;

  try {
    const inviteCode = await generateInviteCode();
    const project = await prisma.project.create({
      data: { name, description, goal, inviteCode },
    });

    // Tự động gán người tạo làm Product Owner (PO) và đánh dấu đã hoàn tất onboarding khởi tạo
    await prisma.projectMember.create({
      data: {
        userId,
        projectId: project.id,
        role: "PO",
        onboardingStatus: "COMPLETED",
        onboardingCompletedAt: new Date()
      }
    });

    res.json({ message: "Tạo Project thành công", projectId: project.id });
  } catch (err) {
    res.status(400).json({ error: "Lỗi khi tạo dự án: " + err.message });
  }
});

// US-039 & US-004: THÊM THÀNH VIÊN + PHÂN QUYỀN (giữ logic kiểm tra PO từ code 1)
app.post("/api/project/:projectId/members", async (req, res) => {
  const { projectId } = req.params;
  const { userId, role = "MEMBER", requesterId } = req.body;

  try {
    // Kiểm tra requester có phải PO không
    const requester = await prisma.projectMember.findUnique({
      where: {
        userId_projectId: { userId: requesterId, projectId },
      },
    });

    if (!requester || (requester.role !== "PO" && requester.role !== "SM")) {
      return res.status(403).json({
        error: "Chỉ Product Owner (PO) hoặc Scrum Master (SM) mới có quyền thêm thành viên!",
      });
    }

    // Mời/Thêm thành viên với trạng thái PENDING (dùng upsert để xử lý nếu đã tồn tại nhưng chưa vào)
    const member = await prisma.projectMember.upsert({
      where: { userId_projectId: { userId, projectId } },
      update: { status: "PENDING", role },
      create: { userId, projectId, role, status: "PENDING" },
    });
    res.json({ message: "Đã gửi yêu cầu tham gia dự án!", member });
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: "Không thể mời thành viên. Lỗi: " + err.message,
    });
  }
});


// =========================================================================
// US-059: TÍNH NĂNG MÃ MỜI THAM GIA DỰ ÁN (GOOGLE CLASSROOM STYLE)
// =========================================================================
const generateInviteCode = async () => {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const existing = await prisma.project.findUnique({ where: { inviteCode: code } });
    if (!existing) return code;
  }
  return 'PJ' + Math.random().toString(36).substring(2, 6).toUpperCase();
};

// US-059: Lấy mã mời dự án
app.get("/api/project/:projectId/invite-code", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user.userId;

  try {
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } },
    });
    if (!member || member.status !== "ACCEPTED") {
      return res.status(403).json({ error: "Bạn không phải thành viên đang hoạt động của dự án này" });
    }

    let project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true, inviteCode: true },
    });

    if (!project) {
      return res.status(404).json({ error: "Không tìm thấy dự án" });
    }

    if (!project.inviteCode) {
      const code = await generateInviteCode();
      project = await prisma.project.update({
        where: { id: projectId },
        data: { inviteCode: code },
        select: { id: true, name: true, inviteCode: true },
      });
    }

    res.json({ inviteCode: project.inviteCode, projectName: project.name });
  } catch (err) {
    console.error("Lỗi khi lấy mã mời:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi lấy mã mời" });
  }
});

// US-059: Tạo lại mã mời dự án (Chỉ PO / SM)
app.post("/api/project/:projectId/regenerate-invite-code", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user.userId;

  try {
    const isPOorSM = await checkPOorSM(userId, projectId);
    if (!isPOorSM) {
      return res.status(403).json({ error: "Chỉ Product Owner (PO) hoặc Scrum Master (SM) mới có quyền tạo lại mã mời!" });
    }

    const newCode = await generateInviteCode();
    const updated = await prisma.project.update({
      where: { id: projectId },
      data: { inviteCode: newCode },
      select: { id: true, name: true, inviteCode: true },
    });

    res.json({ message: "Đã tạo lại mã mời mới thành công!", inviteCode: updated.inviteCode });
  } catch (err) {
    console.error("Lỗi khi tạo lại mã mời:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi tạo lại mã mời" });
  }
});

// US-059: Tham gia dự án bằng Mã mời (Classroom Style)
app.post("/api/project/join-by-code", authMiddleware, async (req, res) => {
  const { inviteCode } = req.body;
  const userId = req.user.userId;

  if (!inviteCode || typeof inviteCode !== 'string' || !inviteCode.trim()) {
    return res.status(400).json({ error: "Vui lòng nhập mã mời dự án!" });
  }

  const cleanCode = inviteCode.trim().toUpperCase();

  try {
    const project = await prisma.project.findUnique({
      where: { inviteCode: cleanCode },
      include: {
        members: {
          where: { userId },
        },
      },
    });

    if (!project) {
      return res.status(404).json({ error: "Mã mời không tồn tại hoặc không chính xác!" });
    }

    const currentMembership = project.members[0];

    if (currentMembership && currentMembership.status === "ACCEPTED") {
      return res.status(400).json({
        error: `Bạn đã là thành viên của dự án "${project.name}" rồi!`,
        alreadyMember: true,
        projectId: project.id,
      });
    }

    if (currentMembership && currentMembership.status === "INACTIVE") {
      return res.status(403).json({
        error: `Tài khoản của bạn đã ngưng hoạt động / rời khỏi dự án "${project.name}". Vui lòng liên hệ Product Owner hoặc Scrum Master để được mời tham gia lại.`,
        isOffboarded: true,
        projectId: project.id,
      });
    }

    if (currentMembership && currentMembership.status === "PENDING") {
      await prisma.projectMember.update({
        where: { id: currentMembership.id },
        data: { status: "ACCEPTED" },
      });
    } else {
      await prisma.projectMember.create({
        data: {
          userId,
          projectId: project.id,
          role: "MEMBER",
          status: "ACCEPTED",
        },
      });
    }

    // Thông báo cho PO của project
    try {
      const pos = await prisma.projectMember.findMany({
        where: { projectId: project.id, role: "PO" },
      });
      const userJoined = await prisma.user.findUnique({
        where: { id: userId },
        select: { fullName: true, email: true },
      });
      for (const po of pos) {
        if (po.userId !== userId) {
          await prisma.notification.create({
            data: {
              userId: po.userId,
              content: `${userJoined?.fullName || "Một thành viên"} đã tham gia dự án "${project.name}" bằng mã mời.`,
              type: "INVITATION",
              link: `/projects/${project.id}/members`,
            },
          });
        }
      }
    } catch (notifErr) {
      console.warn("Lỗi gửi thông báo khi join qua mã mời:", notifErr);
    }

    res.json({
      message: `Đã tham gia dự án "${project.name}" thành công!`,
      projectId: project.id,
      projectName: project.name,
    });
  } catch (err) {
    console.error("Lỗi khi tham gia dự án bằng mã mời:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi tham gia dự án" });
  }
});

// Helper kiểm tra quyền PO hoặc SM trong dự án (chỉ thành viên đang ACCEPTED)
const checkPOorSM = async (userId, projectId) => {
  const member = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId } },
  });
  return member && member.status === "ACCEPTED" && (member.role === "PO" || member.role === "SM");
};

const checkActiveProjectMember = async (userId, projectId) => {
  if (!userId || !projectId) return null;
  const member = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId } },
  });
  if (!member || member.status !== "ACCEPTED") return null;
  return member;
};

const MAX_HOURS_PER_LOG = 24;

const getTaskTotalHours = async (taskId) => {
  const agg = await prisma.workLog.aggregate({
    where: { taskId },
    _sum: { hours: true },
  });
  return Number((agg._sum.hours || 0).toFixed(2));
};

const attachTotalHoursToTasks = async (tasks) => {
  if (!Array.isArray(tasks) || tasks.length === 0) return tasks;
  const taskIds = tasks.map((t) => t.id).filter(Boolean);
  if (taskIds.length === 0) return tasks;

  const grouped = await prisma.workLog.groupBy({
    by: ["taskId"],
    where: { taskId: { in: taskIds } },
    _sum: { hours: true },
  });
  const sumMap = new Map(
    grouped.map((g) => [g.taskId, Number((g._sum.hours || 0).toFixed(2))])
  );

  return tasks.map((t) => ({
    ...t,
    totalHours: sumMap.get(t.id) ?? 0,
  }));
};

const attachTotalHoursToStories = async (stories) => {
  if (!Array.isArray(stories) || stories.length === 0) return stories;
  const allTasks = stories.flatMap((s) => (Array.isArray(s.tasks) ? s.tasks : []));
  if (allTasks.length === 0) return stories;

  const tasksWithHours = await attachTotalHoursToTasks(allTasks);
  const taskMap = new Map(tasksWithHours.map((t) => [t.id, t]));

  return stories.map((s) => ({
    ...s,
    tasks: Array.isArray(s.tasks) ? s.tasks.map((t) => taskMap.get(t.id) || t) : s.tasks,
  }));
};

// TẠO USER STORY - Đã hỗ trợ tags
app.post("/api/userstory", authMiddleware, async (req, res) => {
  const { title, description, projectId, priority = "MEDIUM", status = "BACKLOG", assigneeId, storyPoints, tags = [] } = req.body;

  try {
    const hasPermission = await checkPOorSM(req.user.userId, projectId);
    if (!hasPermission) {
      return res.status(403).json({ error: "Chỉ Product Owner hoặc Scrum Master mới có quyền tạo User Story." });
    }

    const story = await prisma.userStory.create({
      data: {
        title,
        description: description || null,
        projectId,
        priority,
        status,
        assigneeId: assigneeId || null,
        storyPoints: storyPoints ? parseInt(storyPoints) : null,
        tags: JSON.stringify(tags),
        backlogOrder: req.body.backlogOrder || 0,
        sprintId: req.body.sprintId || null,
      },
      include: {
        assignee: { select: { id: true, fullName: true } }
      }
    });

    recordActivity({
      entityType: 'USER_STORY',
      entityId: story.id,
      actorId: req.user.userId,
      actionType: 'CREATED',
      changesPayload: {
        title: story.title,
        status: story.status,
        priority: story.priority,
        storyPoints: story.storyPoints
      }
    });

    logActivity({
      projectId: story.projectId,
      actorId: req.user.userId,
      action: 'STORY_CREATED',
      targetType: 'STORY',
      targetId: story.id,
      targetTitle: story.title,
      meta: { status: story.status, priority: story.priority }
    }).catch(e => console.error(e));

    const keys = projectCacheKeys(story.projectId);
    await invalidate(keys.sprints, keys.boardState, keys.velocitySprints);

    res.status(201).json({ message: "Tạo User Story thành công", story });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: "Lỗi khi tạo User Story: " + err.message });
  }
});

// XÓA USER STORY
app.delete("/api/userstory/:id", authMiddleware, async (req, res) => {
  try {
    const story = await prisma.userStory.findUnique({ where: { id: req.params.id } });
    if (!story) return res.status(404).json({ error: "Không tìm thấy User Story" });

    const hasPermission = await checkPOorSM(req.user.userId, story.projectId);
    if (!hasPermission) {
      return res.status(403).json({ error: "Chỉ Product Owner hoặc Scrum Master mới có quyền xóa User Story." });
    }

    await prisma.userStory.delete({ where: { id: req.params.id } });

    logActivity({
      projectId: story.projectId,
      actorId: req.user.userId,
      action: 'STORY_DELETED',
      targetType: 'STORY',
      targetId: story.id,
      targetTitle: story.title
    }).catch(e => console.error(e));

    const keys = projectCacheKeys(story.projectId);
    await invalidate(keys.sprints, keys.boardState, keys.velocitySprints);

    res.json({ message: "Xóa User Story thành công" });
  } catch (err) {
    res.status(500).json({ error: "Lỗi xóa User Story" });
  }
});

// US-009: REORDER USER STORIES (PHẢI ĐẶT TRƯỚC /:id để tránh Express match 'reorder' vào :id)
app.patch("/api/userstory/reorder", authMiddleware, async (req, res) => {
  const { stories } = req.body; // Array of { id, backlogOrder }
  if (!stories || !Array.isArray(stories)) {
    return res.status(400).json({ error: "Dữ liệu stories không hợp lệ" });
  }

  try {
    const updates = stories.map(s =>
      prisma.userStory.update({
        where: { id: s.id },
        data: { backlogOrder: parseInt(s.backlogOrder, 10) }
      })
    );
    await prisma.$transaction(updates);
    if (stories.length > 0 && stories[0]?.id) {
      const firstStory = await prisma.userStory.findUnique({
        where: { id: stories[0].id },
        select: { projectId: true },
      });
      if (firstStory?.projectId) {
        const keys = projectCacheKeys(firstStory.projectId);
        await invalidate(keys.sprints, keys.boardState, keys.velocitySprints);
      }
    }
    res.json({ message: "Sắp xếp lại thành công" });
  } catch (err) {
    console.error("Lỗi reorder DB:", err);
    res.status(500).json({ error: "Lỗi khi sắp xếp lại User Stories" });
  }
});

// CẬP NHẬT USER STORY
app.patch("/api/userstory/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { title, description, status, priority, assigneeId, storyPoints } = req.body;
  try {
    const story = await prisma.userStory.findUnique({
      where: { id },
      include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } } }
    });
    if (!story) return res.status(404).json({ error: "Không tìm thấy User Story" });

    const activeMember = await checkActiveProjectMember(req.user.userId, story.projectId);
    if (!activeMember) {
      return res.status(403).json({ error: "Bạn không còn quyền chỉnh sửa trong dự án này." });
    }

    // Chỉ PO/SM mới được quyền sửa tiêu đề, mô tả, ưu tiên, point. MEMBER chỉ được sửa status?
    // Wait, the requirement says "Là PO/SM, tôi muốn chỉnh sửa một User Story để cập nhật nội dung"
    // For now, let's enforce PO/SM for all modifications via this endpoint.
    const hasPermission = await checkPOorSM(req.user.userId, story.projectId);
    if (!hasPermission && (title || description || priority !== undefined || storyPoints !== undefined)) {
      return res.status(403).json({ error: "Thành viên thông thường không có quyền chỉnh sửa nội dung hoặc điểm của User Story." });
    }

    // Allow member to update status if they don't update protected fields.
    // Or just checkPOorSM generally. Let's just check PO or SM, except maybe status.
    // wait, member moving card on board modifies status. So if hasPermission is false, and ONLY status is present, allow it!
    if (!hasPermission) {
      const protectedFields = ["title", "description", "priority", "storyPoints", "assigneeId"];
      const updatingProtected = protectedFields.some(field => req.body[field] !== undefined);
      if (updatingProtected) {
        return res.status(403).json({ error: "Bạn không có quyền sửa đổi thông tin chính của User Story." });
      }
    }

    const updated = await prisma.userStory.update({
      where: { id },
      data: {
        title: title !== undefined ? title : undefined,
        description: description !== undefined ? description : undefined,
        status: status !== undefined ? status : undefined,
        priority: priority !== undefined ? priority : undefined,
        assigneeId: assigneeId !== undefined ? assigneeId : undefined,
        storyPoints: storyPoints !== undefined ? (parseInt(storyPoints) || null) : undefined,
        tags: req.body.tags !== undefined ? JSON.stringify(req.body.tags) : undefined,
        sprintId: req.body.sprintId !== undefined ? req.body.sprintId : undefined,
        backlogOrder: req.body.backlogOrder !== undefined ? req.body.backlogOrder : undefined,
      },
      include: {
        assignee: { select: { id: true, fullName: true, email: true, avatar: true } },
        tasks: {
          include: {
            assignee: { select: { id: true, fullName: true, email: true, avatar: true } }
          }
        },
        comments: { select: { id: true } },
        attachments: { select: { id: true, fileType: true } }
      }
    });

    // Nếu thay đổi status, lưu lại lịch sử
    if (status !== undefined && status !== story.status) {
      await prisma.userStoryStatusHistory.create({
        data: {
          storyId: id,
          status: status
        }
      });
    }

    diffAndRecord({
      entityType: 'USER_STORY',
      entityId: id,
      actorId: req.user.userId,
      before: story,
      after: updated
    });

    const storyAction = (status !== undefined && status !== story.status)
      ? 'STORY_STATUS_CHANGED'
      : 'STORY_UPDATED';
    logActivity({
      projectId: story.projectId,
      actorId: req.user.userId,
      action: storyAction,
      targetType: 'STORY',
      targetId: id,
      targetTitle: updated.title,
      meta: { oldStatus: story.status, newStatus: updated.status }
    }).catch(e => console.error(e));

    const keys = projectCacheKeys(story.projectId);
    await invalidate(keys.sprints, keys.boardState, keys.velocitySprints);

    res.json({ message: "Cập nhật thành công", story: updated });
  } catch (err) {
    console.error("Update story error:", err);
    res.status(500).json({ error: "Lỗi cập nhật User Story" });
  }
});

// GÁN USER STORY CHO MEMBER BẰNG EMAIL
app.patch("/api/userstory/:id/assign", async (req, res) => {
  const { email } = req.body;
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: "Không tìm thấy user với email này" });
    const updated = await prisma.userStory.update({
      where: { id: req.params.id },
      data: { assigneeId: user.id },
      include: {
        assignee: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });
    const keys = projectCacheKeys(updated.projectId);
    await invalidate(keys.sprints, keys.boardState);
    res.json({ message: "Gán thành viên thành công", story: updated });
  } catch (err) {
    res.status(500).json({ error: "Lỗi gán User Story" });
  }
});

// XEM CHI TIẾT USER STORY
app.get("/api/userstory/:id", async (req, res) => {
  try {
    const story = await prisma.userStory.findUnique({
      where: { id: req.params.id },
      include: {
        project: true,
        assignee: { select: { fullName: true, email: true, avatar: true } },
        comments: {
          include: { user: { select: { id: true, fullName: true, email: true, avatar: true } } },
          orderBy: { createdAt: "asc" }
        },
        attachments: {
          select: { id: true, fileName: true, fileUrl: true, fileType: true, fileSize: true, createdAt: true },
          orderBy: { createdAt: "desc" }
        }
      },
    });
    if (!story) return res.status(404).json({ error: "Không tìm thấy User Story" });
    res.json(story);
  } catch (err) {
    res.status(500).json({ error: "Lỗi server" });
  }
});

// US-045: LẤY BÌNH LUẬN CỦA USER STORY
app.get("/api/userstory/:id/comments", async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const comments = await prisma.comment.findMany({
      where: { userStoryId: req.params.id },
      include: { user: { select: { id: true, fullName: true, email: true, avatar: true } } },
      orderBy: { createdAt: "asc" }
    });
    res.json(comments);
  } catch (err) {
    res.status(500).json({ error: "Lỗi lấy bình luận" });
  }
});

// US-045: TẠO BÌNH LUẬN MỚI
app.post("/api/userstory/:id/comments", authMiddleware, async (req, res) => {
  const { content } = req.body;
  if (!content) return res.status(400).json({ error: "Nội dung bình luận không được để trống" });

  try {
    const comment = await prisma.comment.create({
      data: {
        content,
        userStoryId: req.params.id,
        userId: req.user.userId
      },
      include: { user: { select: { id: true, fullName: true, email: true, avatar: true } } }
    });

    const story = await prisma.userStory.findUnique({ where: { id: req.params.id }, select: { projectId: true, title: true } });
    if (story) {
      logActivity({
        projectId: story.projectId,
        actorId: req.user.userId,
        action: 'COMMENT_ADDED',
        targetType: 'COMMENT',
        targetId: comment.id,
        targetTitle: story.title,
        meta: { storyId: req.params.id, content: content?.substring(0, 50) }
      }).catch(e => console.error(e));
      const keys = projectCacheKeys(story.projectId);
      await invalidate(keys.sprints, keys.boardState);
    }

    res.status(201).json(comment);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lưu bình luận" });
  }
});

// XEM DANH SÁCH USER STORIES TRONG PROJECT
app.get("/api/project/:projectId/userstories", async (req, res) => {
  const { projectId } = req.params;
  try {
    const stories = await prisma.userStory.findMany({
      where: { projectId },
      orderBy: [
        { backlogOrder: "asc" },
        { title: "asc" }
      ],
      include: {
        assignee: { select: { fullName: true, email: true, avatar: true } },
        comments: { select: { id: true } },
        attachments: { select: { id: true, fileType: true } },
        tasks: {
          orderBy: { createdAt: "asc" },
          include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } } }
        }
      }
    });
    // Tránh browser cache để loadData() luôn lấy dữ liệu mới nhất
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const storiesWithHours = await attachTotalHoursToStories(stories);
    res.json(storiesWithHours);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lấy danh sách User Stories" });
  }
});

// (Route /reorder đã được chuyển lên trước /:id ở phía trên)


// =========================================================================
// US-063: API ĐỐI CHIẾU TRẠNG THÁI BOARD (STATE RECONCILIATION - AC2/AC3)
// Cache: key=ms:v1:p:<projectId>:board-state | TTL=CACHE_TTL_SECONDS (60s) | Invalidated by: sprint, story, task, worklog, comment, attachment, poker mutations
// =========================================================================
app.get("/api/project/:projectId/board-state", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user.userId;

  try {
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } }
    });
    if (!member) {
      return res.status(403).json({ error: "Bạn không có quyền truy cập dự án này" });
    }

    const keys = projectCacheKeys(projectId);
    const boardData = await getOrSet(keys.boardState, DEFAULT_TTL_SECONDS, async () => {
      const activeSprint = await prisma.sprint.findFirst({
        where: { projectId, status: 'ACTIVE' }
      });

      const stories = await prisma.userStory.findMany({
        where: {
          projectId,
          ...(activeSprint ? { sprintId: activeSprint.id } : {})
        },
        include: {
          tasks: {
            include: {
              assignee: {
                select: { id: true, fullName: true, email: true, avatar: true }
              }
            },
            orderBy: { createdAt: "asc" }
          },
          assignee: {
            select: { id: true, fullName: true, email: true, avatar: true }
          },
          comments: {
            select: { id: true }
          },
          attachments: {
            select: { id: true, fileType: true }
          }
        },
        orderBy: [{ backlogOrder: "asc" }, { title: "asc" }]
      });

      const storiesWithHours = await attachTotalHoursToStories(stories);
      return {
        activeSprint,
        stories: storiesWithHours
      };
    });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json({
      status: "ok",
      serverTimestamp: Date.now(),
      projectId,
      activeSprint: boardData.activeSprint,
      stories: boardData.stories
    });
  } catch (err) {
    console.error("Lỗi khi lấy board state:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi đối chiếu board state" });
  }
});

// US-015: LẤY DANH SÁCH SPRINT
// Cache: key=ms:v1:p:<projectId>:sprints | TTL=CACHE_TTL_SECONDS (60s) | Invalidated by: sprint, story, task, worklog, comment, attachment, poker mutations
app.get("/api/project/:projectId/sprints", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  try {
    const keys = projectCacheKeys(projectId);
    const sprintsWithHours = await getOrSet(keys.sprints, DEFAULT_TTL_SECONDS, async () => {
      const sprints = await prisma.sprint.findMany({
        where: { projectId },
        orderBy: { createdAt: "asc" },
        include: {
          stories: {
            include: {
              assignee: { select: { fullName: true, email: true, avatar: true } },
              comments: { select: { id: true } },
              attachments: { select: { id: true, fileType: true } },
              tasks: {
                include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } } },
                orderBy: { createdAt: "asc" }
              }
            }
          }
        }
      });
      return Promise.all(
        sprints.map(async (sp) => ({
          ...sp,
          stories: await attachTotalHoursToStories(sp.stories),
        }))
      );
    });
    res.json(sprintsWithHours);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lấy danh sách Sprint" });
  }
});

// US-016: TẠO SPRINT MỚI
app.post("/api/project/:projectId/sprints", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const { name, goal, startDate, endDate } = req.body;
  try {
    const hasPermission = await checkPOorSM(req.user.userId, projectId);
    if (!hasPermission) {
      return res.status(403).json({ error: "Chỉ Scrum Master hoặc PO mới được tạo Sprint." });
    }

    const sprint = await prisma.sprint.create({
      data: {
        name,
        goal,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        projectId
      }
    });
    const keys = projectCacheKeys(projectId);
    await invalidate(keys.sprints, keys.boardState, keys.velocitySprints);
    res.status(201).json(sprint);
  } catch (err) {
    res.status(400).json({ error: "Lỗi khi tạo Sprint: " + err.message });
  }
});

// US-017: CHI TIẾT SPRINT
app.get("/api/sprint/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    const sprint = await prisma.sprint.findUnique({
      where: { id },
      include: {
        stories: {
          include: {
            assignee: { select: { fullName: true, email: true, avatar: true } },
            comments: { select: { id: true } },
            attachments: { select: { id: true, fileType: true } },
            tasks: {
              include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } } },
              orderBy: { createdAt: "asc" }
            }
          }
        }
      }
    });
    if (!sprint) return res.status(404).json({ error: "Không tìm thấy Sprint" });
    const storiesWithHours = await attachTotalHoursToStories(sprint.stories);
    res.json({ ...sprint, stories: storiesWithHours });
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lấy chi tiết Sprint" });
  }
});

// US-049: CẬP NHẬT SPRINT (Start Sprint, Complete Sprint)
app.patch("/api/sprint/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { name, goal, startDate, endDate, status } = req.body;
  try {
    const sprint = await prisma.sprint.findUnique({ where: { id } });
    if (!sprint) return res.status(404).json({ error: "Không tìm thấy Sprint" });

    // Lấy thông tin role của người dùng trong dự án
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: req.user.userId, projectId: sprint.projectId } },
    });

    if (!member || member.status !== "ACCEPTED" || (member.role !== "PO" && member.role !== "SM")) {
      return res.status(403).json({ error: "Bạn không có quyền cập nhật Sprint." });
    }

    // == US-049: Kiểm tra xung đột và quyền hạn khi Bắt đầu Sprint (Start Sprint) ==
    if (status === 'ACTIVE' && sprint.status !== 'ACTIVE') {
      if (member.role !== "SM" && member.role !== "PO") {
        return res.status(403).json({ error: "Chỉ Scrum Master hoặc Product Owner (Chủ dự án) mới có quyền bắt đầu Sprint!" });
      }

      // BẮT BUỘC PHẢI CÓ END DATE KHI BẮT ĐẦU SPRINT
      if (!endDate && !sprint.endDate) {
        return res.status(400).json({ error: "Vui lòng thiết lập ngày kết thúc cho Sprint trước khi bắt đầu!" });
      }

      const activeSprint = await prisma.sprint.findFirst({
        where: { projectId: sprint.projectId, status: 'ACTIVE' }
      });
      if (activeSprint) {
        return res.status(400).json({ error: `Dự án hiện đã có một Sprint đang hoạt động (${activeSprint.name}). Vui lòng kết thúc nó trước khi bắt đầu Sprint mới.` });
      }
    }

    // == US-050: Logic kết thúc Sprint (Complete Sprint) ==
    if (status === 'COMPLETED' && sprint.status === 'ACTIVE') {
      if (member.role !== "SM" && member.role !== "PO") {
        return res.status(403).json({ error: "Chỉ Scrum Master hoặc Product Owner (Chủ dự án) mới có quyền kết thúc Sprint!" });
      }

      const { moveUnfinishedTo } = req.body;
      if (moveUnfinishedTo) {
        // Tìm các story chưa hoàn thành (không phải DONE và không phải REJECTED)
        const unfinishedStories = await prisma.userStory.findMany({
          where: { sprintId: id, NOT: [{ status: 'DONE' }, { status: 'REJECTED' }] }
        });

        if (unfinishedStories.length > 0) {
          const targetSprintId = moveUnfinishedTo === 'BACKLOG' ? null : moveUnfinishedTo;
          const targetStatus = moveUnfinishedTo === 'BACKLOG' ? 'BACKLOG' : 'TODO';

          await prisma.userStory.updateMany({
            where: { id: { in: unfinishedStories.map(s => s.id) } },
            data: { sprintId: targetSprintId, status: targetStatus }
          });
        }
      }
    }

    const updated = await prisma.sprint.update({
      where: { id },
      data: {
        name: name !== undefined ? name : undefined,
        goal: goal !== undefined ? goal : undefined,
        startDate: (status === 'ACTIVE' && !startDate && !sprint.startDate) ? new Date() : (startDate ? new Date(startDate) : undefined),
        endDate: endDate ? new Date(endDate) : undefined,
        status: status !== undefined ? status : undefined,
      }
    });
    const keys = projectCacheKeys(sprint.projectId);
    await invalidate(keys.sprints, keys.boardState, keys.velocitySprints);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi cập nhật Sprint: " + err.message });
  }
});
// Lấy vai trò của người dùng hiện tại trong dự án
app.get("/api/project/:projectId/role", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user.userId;
  try {
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } },
    });
    if (!member || member.status !== "ACCEPTED") {
      return res.json({ role: "NONE", status: member?.status || "NONE" });
    }
    res.json({ role: member.role, status: member.status });
  } catch (err) {
    res.status(500).json({ error: "Lỗi kiểm tra quyền" });
  }
});

// DASHBOARD STATS
app.get("/api/project/:projectId/dashboard", async (req, res) => {
  const { projectId } = req.params;
  try {
    const stories = await prisma.userStory.findMany({ where: { projectId } });
    const total = stories.length;
    const done = stories.filter(s => s.status === 'DONE').length;
    const inProgress = stories.filter(s => s.status === 'IN_PROGRESS').length;
    const todo = stories.filter(s => s.status === 'TODO').length;
    const rejected = stories.filter(s => s.status === 'REJECTED').length;

    // Sum storyPoints properly
    const completedPoints = stories.filter(s => s.status === 'DONE').reduce((sum, s) => sum + (s.storyPoints || 0), 0);
    const totalPoints = stories.reduce((sum, s) => sum + (s.storyPoints || 0), 0);

    // Only count stories that are NOT rejected for progress percentage
    const totalActive = total - rejected;
    const progressPercentage = totalActive > 0 ? Math.round((done / totalActive) * 100) : 0;

    res.json({
      totalStories: total,
      completedStories: done,
      inProgressStories: inProgress,
      todoStories: todo,
      rejectedStories: rejected,
      completedPoints,
      totalPoints,
      progressPercentage
    });
  } catch (err) {
    res.status(500).json({ error: "Lỗi lấy dữ liệu Dashboard" });
  }
});

// === ANALYTICS API (US-025, US-026, US-027) ===

// 1. BURNDOWN CHART DATA
app.get("/api/analytics/:projectId/sprint/:sprintId/burndown", authMiddleware, async (req, res) => {
  const { projectId, sprintId } = req.params;
  const requesterId = req.user.userId;
  const mode = req.query.mode === 'points' ? 'points' : 'hours';

  try {
    // KIỂM TRA QUYỀN (CHỈ PO/SM)
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: requesterId, projectId } }
    });
    if (!member || (member.role !== 'PO' && member.role !== 'SM')) {
      return res.status(403).json({ error: "Chỉ PO hoặc SM mới có quyền xem dữ liệu Burndown." });
    }

    if (mode === 'hours') {
      const sprint = await prisma.sprint.findUnique({
        where: { id: sprintId },
        include: {
          stories: {
            include: {
              tasks: {
                include: {
                  workLogs: true
                }
              }
            }
          }
        }
      });

      if (!sprint || sprint.projectId !== projectId) {
        return res.status(404).json({ error: "Không tìm thấy Sprint." });
      }

      const tasks = (sprint.stories || []).flatMap((story) => story.tasks || []);
      const burndown = computeBurndown({ sprint, tasks });
      return res.json(burndown);
    }

    const sprint = await prisma.sprint.findUnique({
      where: { id: sprintId },
      include: { stories: { include: { statusHistory: true } } }
    });

    if (!sprint || !sprint.startDate || !sprint.endDate) {
      // Thay vì 400, trả về mảng rỗng và info để frontend hiển thị thông báo nhẹ nhàng hơn nếu cần
      return res.json({
        error: "Sprint chưa có ngày bắt đầu/kết thúc.",
        data: [],
        details: "Vui lòng thiết lập ngày tháng cho Sprint để xem biểu đồ Burndown."
      });
    }

    const start = new Date(sprint.startDate);
    const end = new Date(sprint.endDate);

    const getLocalDateString = (date) => {
      const d = new Date(date);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const startStr = getLocalDateString(start);
    const endStr = getLocalDateString(end);

    const sDate = new Date(startStr + 'T00:00:00');
    const eDate = new Date(endStr + 'T00:00:00');

    // Calculate inclusive calendar days duration
    const diffTime = Math.abs(eDate - sDate);
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
    const totalDays = diffDays + 1;

    const totalPoints = sprint.stories.reduce((sum, s) => sum + (s.storyPoints || 0), 0);
    const data = [];

    // Day 0: Start of Sprint
    const startMonth = start.getMonth() + 1;
    const startDay = start.getDate();
    data.push({
      date: startStr,
      displayDate: `${startDay}/${startMonth} (Bắt đầu)`,
      actual: totalPoints,
      ideal: totalPoints
    });

    let curr = new Date(sDate);
    let dayIdx = 1;

    while (curr <= eDate) {
      const currStr = getLocalDateString(curr);
      const endOfDayLimit = new Date(currStr + 'T23:59:59.999');

      // Calculate remaining points at the end of this day
      let remainingPoints = totalPoints;
      sprint.stories.forEach(story => {
        // Find if story was completed on or before this day
        const doneHistory = story.statusHistory
          .filter(h => h.status === 'DONE' && new Date(h.changedAt) <= endOfDayLimit)
          .sort((a, b) => new Date(b.changedAt) - new Date(a.changedAt))[0];

        if (doneHistory) {
          remainingPoints -= (story.storyPoints || 0);
        }
      });

      // Ideal line calculation
      const ideal = Math.max(0, totalPoints - (totalPoints / totalDays) * dayIdx);

      const currMonth = curr.getMonth() + 1;
      const currDay = curr.getDate();

      data.push({
        date: currStr,
        displayDate: `${currDay}/${currMonth}`,
        actual: remainingPoints,
        ideal: parseFloat(ideal.toFixed(2))
      });

      curr.setDate(curr.getDate() + 1);
      dayIdx++;
    }

    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Lỗi tính toán Burndown" });
  }
});

// 2. VELOCITY REPORT API (Chuẩn hóa theo Project Membership & Pure Function calculateSprintVelocity)
// Cache: key=ms:v1:p:<projectId>:velocity-sprints | TTL=CACHE_TTL_SECONDS (60s) | Invalidated by: sprint, story, poker-finalize, project-delete mutations
app.get("/api/projects/:projectId/reports/velocity", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const requesterId = req.user.userId;
  const limitParam = parseInt(req.query.limit, 10);
  const limit = Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, 20) : 10;

  try {
    // Guard phân quyền: Kiểm tra người dùng hiện tại thuộc Project :projectId (hoặc Admin)
    const member = await prisma.projectMember.findFirst({
      where: { userId: requesterId, projectId, status: 'ACCEPTED' }
    });
    const isAdmin = req.user.role === 'ADMIN';

    if (!member && !isAdmin) {
      return res.status(403).json({
        error: "Bạn không phải thành viên của dự án này",
        code: "FORBIDDEN_PROJECT_ACCESS"
      });
    }

    const keys = projectCacheKeys(projectId);
    const sprints = await getOrSet(keys.velocitySprints, DEFAULT_TTL_SECONDS, () =>
      prisma.sprint.findMany({
        where: {
          projectId,
          status: { in: ['COMPLETED', 'CLOSED'] }
        },
        include: {
          stories: {
            select: { id: true, status: true, storyPoints: true }
          }
        },
        orderBy: [
          { endDate: 'asc' },
          { createdAt: 'asc' }
        ]
      })
    );

    const result = calculateSprintVelocity(sprints, { limit });
    res.json(result);
  } catch (err) {
    console.error("[Reports] Velocity calculation error:", err);
    res.status(500).json({ error: "Lỗi tính toán báo cáo Velocity" });
  }
});

// 2b. LEGACY ANALYTICS VELOCITY (Tương thích ngược)
app.get("/api/analytics/:projectId/velocity", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const requesterId = req.user.userId;

  try {
    // KIỂM TRA QUYỀN (CHỈ PO/SM)
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: requesterId, projectId } }
    });
    if (!member || (member.role !== 'PO' && member.role !== 'SM')) {
      return res.status(403).json({ error: "Chỉ PO hoặc SM mới có quyền xem dữ liệu Velocity." });
    }

    console.log(`[Analytics] Fetching Velocity for project: ${projectId}`);
    const sprints = await prisma.sprint.findMany({
      where: { projectId, status: { in: ['COMPLETED', 'CLOSED'] } },
      include: {
        stories: {
          select: { id: true, status: true, storyPoints: true }
        }
      },
      orderBy: [{ endDate: 'asc' }, { createdAt: 'asc' }]
    });

    const velocityResult = calculateSprintVelocity(sprints, { limit: 10 });
    const data = velocityResult.sprints.map(sp => ({
      ...sp,
      name: sp.sprintName,
      commitment: sp.committedPoints,
      completed: sp.completedPoints
    }));

    res.json(data);
  } catch (err) {
    console.error("[Analytics] Velocity calculation error:", err);
    res.status(500).json({ error: "Lỗi tính toán Velocity" });
  }
});

// 3. SPRINT REPORT EXPORT (US-027)
app.get("/api/analytics/:projectId/sprint/:sprintId/report", authMiddleware, async (req, res) => {
  const { projectId, sprintId } = req.params;
  const { format } = req.query; // 'pdf' or 'excel'
  const requesterId = req.user.userId;

  try {
    // KIỂM TRA QUYỀN (CHỈ PO/SM)
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: requesterId, projectId } }
    });
    if (!member || (member.role !== 'PO' && member.role !== 'SM')) {
      return res.status(403).json({ error: "Chỉ PO hoặc SM mới có quyền xuất báo cáo Sprint." });
    }
    const sprint = await prisma.sprint.findUnique({
      where: { id: sprintId },
      include: {
        stories: {
          include: {
            tasks: true,
            assignee: { select: { fullName: true } }
          }
        },
        project: true
      }
    });

    if (!sprint) return res.status(404).json({ error: "Sprint không tồn tại" });

    // Hỗ trợ tiếng Việt trong filename bằng cách encode
    const safeSprintName = encodeURIComponent(sprint.name).replace(/['()]/g, escape).replace(/\*/g, '%2A');

    if (format === 'excel') {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Sprint Report');

      sheet.columns = [
        { header: 'Tiêu đề (Title)', key: 'title', width: 40 },
        { header: 'Điểm (Points)', key: 'points', width: 15 },
        { header: 'Trạng thái', key: 'status', width: 20 },
        { header: 'Người thực hiện', key: 'assignee', width: 25 },
        { header: 'Số Task', key: 'tasks', width: 15 },
      ];

      if (sprint.stories && sprint.stories.length > 0) {
        sprint.stories.forEach(s => {
          sheet.addRow({
            title: s.title,
            points: s.storyPoints || 0,
            status: s.status,
            assignee: s.assignee?.fullName || 'Chưa gán',
            tasks: s.tasks ? s.tasks.length : 0
          });
        });
      } else {
        sheet.addRow({ title: '(Sprint không có User Story nào)' });
      }

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      // Cách thức header chuẩn cho Unicode filename
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''Sprint_Report_${safeSprintName}.xlsx`);
      await workbook.xlsx.write(res);
      res.end();
      return;
    }

    if (format === 'pdf') {
      const PDFDocument = require('pdfkit');
      const doc = new PDFDocument({ margin: 50 });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''Sprint_Report_${safeSprintName}.pdf`);
      doc.pipe(res);

      // SỬ DỤNG FONT HỆ THỐNG ĐỂ HỖ TRỢ TIẾNG VIỆT
      const fontPath = 'C:\\Windows\\Fonts\\arial.ttf';
      try {
        doc.font(fontPath);
      } catch (fErr) {
        console.warn("Font Arial not found, falling back to default (Vietnamese might break)");
      }

      doc.fontSize(24).fillColor('#0052CC').text(`Báo cáo Sprint: ${sprint.name}`, { align: 'center' });
      doc.moveDown();

      doc.fontSize(12).fillColor('#172B4D').text(`Dự án: ${sprint.project.name}`);
      doc.text(`Thời gian: ${sprint.startDate ? new Date(sprint.startDate).toLocaleDateString('vi-VN') : 'N/A'} - ${sprint.endDate ? new Date(sprint.endDate).toLocaleDateString('vi-VN') : 'N/A'}`);
      doc.text(`Mục tiêu: ${sprint.goal || 'Không có mục tiêu cụ thể'}`);
      doc.moveDown(2);

      doc.fontSize(18).fillColor('#0052CC').text('Danh sách User Stories', { underline: true });
      doc.moveDown();

      if (sprint.stories && sprint.stories.length > 0) {
        sprint.stories.forEach((s, index) => {
          doc.fontSize(14).fillColor('#172B4D').text(`${index + 1}. ${s.title}`);
          doc.fontSize(11).fillColor('#6B778C')
            .text(`   Trạng thái: ${s.status} | Điểm: ${s.storyPoints || 0}`)
            .text(`   Người thực hiện: ${s.assignee?.fullName || 'Chưa gán'}`);
          doc.moveDown(0.5);
        });
      } else {
        doc.fontSize(12).text('Sprint này chưa có User Story nào.');
      }

      doc.end();
      return;
    }

    // Default: JSON
    res.json(sprint);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Lỗi xuất báo cáo" });
  }
});

// US-040: LẤY DANH SÁCH THÀNH VIÊN CỦA PROJECT (có auth)
app.get("/api/project/:projectId/members", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const includeInactive = req.query.includeInactive === "true";
  try {
    const members = await prisma.projectMember.findMany({
      where: {
        projectId,
        ...(includeInactive ? {} : { status: { not: "INACTIVE" } }),
      },
      include: { user: { select: { id: true, email: true, fullName: true, avatar: true } } },
    });
    res.json(members);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lấy danh sách thành viên" });
  }
});

// TÌM KIẾM TASK VÀ STORY TRONG PROJECT
app.get("/api/project/:projectId/search-tasks", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const { q } = req.query;
  try {
    if (q && q.trim()) {
      const queryStr = q.trim();
      const stories = await prisma.userStory.findMany({
        where: {
          projectId,
          title: { contains: queryStr }
        },
        take: 5,
        orderBy: { updatedAt: 'desc' }
      });
      const tasks = await prisma.task.findMany({
        where: {
          userStory: { projectId },
          title: { contains: queryStr }
        },
        include: {
          userStory: {
            select: { id: true, title: true }
          }
        },
        take: 5,
        orderBy: { updatedAt: 'desc' }
      });
      res.json({ stories, tasks });
    } else {
      const recentStories = await prisma.userStory.findMany({
        where: { projectId },
        take: 2,
        orderBy: { updatedAt: 'desc' }
      });
      const recentTasks = await prisma.task.findMany({
        where: {
          userStory: { projectId }
        },
        include: {
          userStory: {
            select: { id: true, title: true }
          }
        },
        take: 2,
        orderBy: { updatedAt: 'desc' }
      });
      res.json({ stories: recentStories, tasks: recentTasks });
    }
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: "Lỗi tìm kiếm: " + err.message });
  }
});

// US-040: CẬP NHẬT ROLE CỦA THÀNH VIÊN (có kiểm tra PO)
app.patch("/api/project/:projectId/members/:userId/role", authMiddleware, async (req, res) => {
  const { projectId, userId } = req.params;
  const { role } = req.body;
  const requesterId = req.user.userId;
  try {
    const requester = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: requesterId, projectId } },
    });
    if (!requester || requester.status !== "ACCEPTED" || (requester.role !== "PO" && requester.role !== "SM")) {
      return res.status(403).json({ error: "Chỉ PO hoặc SM mới được phân quyền!" });
    }
    if (requesterId === userId) {
      return res.status(400).json({ error: "Không thể đổi role của chính mình!" });
    }
    const updated = await prisma.projectMember.update({
      where: { userId_projectId: { userId, projectId } },
      data: { role },
    });
    res.json({ message: "Cập nhật role thành công", member: updated });
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi cập nhật role" });
  }
});

// US-042: XÓA THÀNH VIÊN KHỎI DỰ ÁN (Chỉ PO)
app.delete("/api/project/:projectId/members/:userId", authMiddleware, async (req, res) => {
  const { projectId, userId } = req.params;
  const requesterId = req.user.userId;

  try {
    const requester = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: requesterId, projectId } },
    });

    if (!requester || requester.role !== "PO") {
      return res.status(403).json({ error: "Chỉ Product Owner (PO) mới có quyền xóa thành viên!" });
    }

    if (requesterId === userId) {
      return res.status(400).json({ error: "Bạn không thể tự xóa chính mình khỏi dự án!" });
    }

    // Lấy thông tin dự án để đưa vào thông báo
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { name: true }
    });

    // Xóa record member
    await prisma.projectMember.delete({
      where: { userId_projectId: { userId, projectId } },
    });

    // Unassign all user stories assigned to this user in this project
    await prisma.userStory.updateMany({
      where: { projectId, assigneeId: userId },
      data: { assigneeId: null }
    });

    // Unassign all tasks assigned to this user in this project
    // Tìm các story trong project để unassign task thuộc các story đó
    const projectStories = await prisma.userStory.findMany({
      where: { projectId },
      select: { id: true }
    });
    const storyIds = projectStories.map(s => s.id);

    await prisma.task.updateMany({
      where: { storyId: { in: storyIds }, assigneeId: userId },
      data: { assigneeId: null }
    });

    // Tạo thông báo cho người bị xóa
    await prisma.notification.create({
      data: {
        userId,
        content: `Bạn đã bị xóa khỏi dự án vì không còn tham gia`,
        type: "KICKED"
      }
    });

    await invalidateProject(projectId, ['sprints', 'boardState']);

    res.json({ message: "Đã xóa thành viên khỏi dự án và gửi thông báo." });
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi xóa thành viên: " + err.message });
  }
});

// XÓA DỰ ÁN (Chỉ PO)
app.delete("/api/project/:projectId", authMiddleware, async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user.userId;

  try {
    // 1. Kiểm tra quyền PO
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } },
    });

    if (!member || member.role !== "PO") {
      return res.status(403).json({ error: "Chỉ Product Owner (PO) mới có quyền xóa dự án!" });
    }

    // 2. Thực hiện xóa toàn bộ dữ liệu liên quan trong transaction
    await prisma.$transaction(async (tx) => {
      // Vì schema có nhiều quan hệ không cascade, ta xóa thủ công theo thứ tự

      // Xóa Daily Standups
      await tx.dailyStandup.deleteMany({ where: { projectId } });

      // Xóa Sprints
      await tx.sprint.deleteMany({ where: { projectId } });

      // Xóa User Stories (Các Tasks, Comments, Attachments của story sẽ tự động xóa nếu có onDelete: Cascade)
      // Nhưng để chắc chắn và xử lý các quan hệ trung gian, ta xóa từ ngọn
      const stories = await tx.userStory.findMany({ where: { projectId }, select: { id: true } });
      const storyIds = stories.map(s => s.id);

      // Xóa Tasks liên quan
      await tx.task.deleteMany({ where: { storyId: { in: storyIds } } });

      // Xóa User Stories
      await tx.userStory.deleteMany({ where: { projectId } });

      // Xóa Project Members
      await tx.projectMember.deleteMany({ where: { projectId } });

      // Xóa Project
      await tx.project.delete({ where: { id: projectId } });
    });

    await invalidateProject(projectId);

    res.json({ message: "Dự án đã được xóa vĩnh viễn." });
  } catch (err) {
    console.error("Lỗi xóa dự án:", err);
    res.status(500).json({ error: "Lỗi khi xóa dự án: " + err.message });
  }
});

// SEED: Thêm member đầu tiên (Mặc định là PENDING để đồng bộ)
app.post("/api/project/:projectId/members/seed", async (req, res) => {
  const { projectId } = req.params;
  const { userId, role = "MEMBER" } = req.body;
  try {
    const member = await prisma.projectMember.upsert({
      where: { userId_projectId: { userId, projectId } },
      update: { status: "PENDING", role },
      create: { userId, projectId, role, status: "PENDING" },
    });
    res.json({ message: "Thêm thành công (trạng thái PENDING)", member });
  } catch (err) {
    res.status(400).json({ error: "Dữ liệu không hợp lệ: " + err.message });
  }
});


// =========================================================================
// PLANNING POKER API (US-033: MỞ PHÒNG POKER CHO USER STORY)
// =========================================================================

// Helper sinh mã phòng 6 ký tự ngẫu nhiên độc nhất (VD: PKR-7X89)
function generatePokerRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'PKR-';
  for (let i = 0; i < 5; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// 1. AC1: MỞ PHÒNG POKER GẮN VỚI MỘT USER STORY (Chỉ Scrum Master hoặc PO)
app.post("/api/userstory/:storyId/poker-room", authMiddleware, async (req, res) => {
  const { storyId } = req.params;
  const userId = req.user.userId;

  try {
    // Kiểm tra User Story tồn tại
    const story = await prisma.userStory.findUnique({
      where: { id: storyId },
      include: {
        project: { select: { id: true, name: true } }
      }
    });

    if (!story) {
      return res.status(404).json({ error: "Không tìm thấy User Story" });
    }

    const projectId = story.projectId;

    // Kiểm tra thành viên thuộc dự án
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId } }
    });

    if (!member) {
      return res.status(403).json({
        error: "Bạn không phải thành viên của dự án này."
      });
    }

    // Kiểm tra xem đã có phòng ACTIVE cho story này chưa
    let room = await prisma.pokerRoom.findFirst({
      where: { storyId, status: 'ACTIVE' },
      include: {
        userStory: {
          select: { id: true, title: true, description: true, storyPoints: true, priority: true }
        },
        project: { select: { id: true, name: true } },
        createdBy: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    // Nếu đã có phòng đang mở, trả về phòng cho thành viên vào
    if (room) {
      return res.json({
        message: "Phòng Poker đang hoạt động",
        room: {
          ...room,
          joinPath: `/poker/${room.roomCode}`
        },
        isExisting: true
      });
    }

    // Nếu chưa có phòng active, chỉ Scrum Master (SM) hoặc Product Owner (PO) mới được tạo phòng mới
    if (member.role !== 'SM' && member.role !== 'PO') {
      return res.status(403).json({
        error: "Chưa có phòng Poker nào được mở cho Story này. Vui lòng nhờ Scrum Master hoặc PO mở phòng."
      });
    }

    // Nếu chưa có phòng active, tạo phòng mới
    if (!room) {
      let roomCode;
      let isUnique = false;
      let attempts = 0;

      while (!isUnique && attempts < 10) {
        roomCode = generatePokerRoomCode();
        const existing = await prisma.pokerRoom.findUnique({ where: { roomCode } });
        if (!existing) isUnique = true;
        attempts++;
      }

      room = await prisma.pokerRoom.create({
        data: {
          roomCode,
          name: `Poker: ${story.title}`,
          status: 'ACTIVE',
          storyId: story.id,
          projectId: story.projectId,
          sprintId: story.sprintId || null,
          createdById: userId
        },
        include: {
          userStory: {
            select: { id: true, title: true, description: true, storyPoints: true, priority: true }
          },
          project: { select: { id: true, name: true } },
          createdBy: { select: { id: true, fullName: true, email: true, avatar: true } }
        }
      });
    }

    res.status(201).json({
      message: "Mở phòng Poker thành công",
      room,
      roomCode: room.roomCode,
      joinPath: `/poker/${room.roomCode}`
    });
  } catch (err) {
    console.error("Lỗi khi mở phòng Poker:", err);
    res.status(500).json({ error: "Lỗi hệ thống khi mở phòng Poker: " + err.message });
  }
});

// 2. AC2: VÀO PHÒNG POKER THEO MÃ/ID & KIỂM TRA QUYỀN PROJECT
app.get("/api/poker-room/:roomCodeOrId", authMiddleware, async (req, res) => {
  const { roomCodeOrId } = req.params;
  const userId = req.user.userId;

  try {
    const room = await prisma.pokerRoom.findFirst({
      where: {
        OR: [
          { roomCode: roomCodeOrId.toUpperCase() },
          { id: roomCodeOrId }
        ]
      },
      include: {
        userStory: {
          include: {
            assignee: { select: { id: true, fullName: true, email: true, avatar: true } },
            tasks: { select: { id: true, title: true, status: true } }
          }
        },
        project: {
          select: { id: true, name: true }
        },
        createdBy: {
          select: { id: true, fullName: true, email: true, avatar: true }
        }
      }
    });

    if (!room) {
      return res.status(404).json({ error: "Phòng Poker không tồn tại hoặc mã phòng không chính xác." });
    }

    // AC2: KIỂM TRA BẢO MẬT — TỪ CHỐI NGƯỜI NGOÀI PROJECT
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId: room.projectId } }
    });

    if (!member) {
      return res.status(403).json({
        error: "Bạn không phải thành viên của dự án này! Chỉ thành viên thuộc dự án mới được tham gia phòng Poker.",
        isAccessDenied: true,
        projectName: room.project.name
      });
    }

    // Kiểm tra phòng có active không
    if (room.status !== 'ACTIVE') {
      return res.status(400).json({
        error: "Phòng Poker này đã kết thúc hoặc không còn hoạt động.",
        status: room.status
      });
    }

    res.json({
      room,
      userRole: member.role,
      isModerator: member.role === 'SM' || member.role === 'PO' || room.createdById === userId
    });
  } catch (err) {
    console.error("Lỗi khi truy cập phòng Poker:", err);
    res.status(500).json({ error: "Lỗi hệ thống: " + err.message });
  }
});

// 3. LẤY PHÒNG POKER ĐANG ACTIVE CỦA MỘT USER STORY (Nếu có)
app.get("/api/userstory/:storyId/poker-room", authMiddleware, async (req, res) => {
  const { storyId } = req.params;

  try {
    const room = await prisma.pokerRoom.findFirst({
      where: { storyId, status: 'ACTIVE' },
      include: {
        createdBy: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    res.json({ activeRoom: room || null });
  } catch (err) {
    res.status(500).json({ error: "Lỗi lấy thông tin phòng Poker: " + err.message });
  }
});

// 4. ĐÓNG PHÒNG POKER (Chỉ SM/PO hoặc người tạo phòng)
app.post("/api/poker-room/:id/close", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.userId;

  try {
    const room = await prisma.pokerRoom.findUnique({
      where: { id },
      include: { userStory: { select: { sprintId: true } } }
    });
    if (!room) return res.status(404).json({ error: "Phòng Poker không tồn tại" });

    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId: room.projectId } }
    });

    if (!member || (member.role !== 'SM' && member.role !== 'PO' && room.createdById !== userId)) {
      return res.status(403).json({ error: "Bạn không có quyền đóng phòng Poker này" });
    }

    const roomCodeClean = room.roomCode.toUpperCase().trim();
    if (global.pokerRoomsState && global.pokerRoomsState.has(roomCodeClean)) {
      const socketRoomState = global.pokerRoomsState.get(roomCodeClean);
      if (socketRoomState?.isRevealed && socketRoomState.members?.size > 0) {
        await persistPokerRoundVotes(
          prisma,
          room.id,
          Array.from(socketRoomState.members.values())
        );
      }
      socketRoomState.status = 'CLOSED';
    }

    const updated = await prisma.pokerRoom.update({
      where: { id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        sprintId: room.userStory?.sprintId || room.sprintId || null
      }
    });

    res.json({ message: "Đã đóng phòng Poker", room: updated });
  } catch (err) {
    res.status(500).json({ error: "Lỗi đóng phòng Poker: " + err.message });
  }
});

// 5. CHỐT STORY POINTS TỪ PHÒNG POKER VÀO USER STORY & ĐÓNG PHÒNG (US-037 AC1 & AC2)
app.post(["/api/poker-room/:id/finalize", "/api/poker-room/:id/save-estimate"], authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { storyPoints, isRevealed } = req.body;
  const userId = req.user.userId;

  try {
    const room = await prisma.pokerRoom.findUnique({
      where: { id },
      include: {
        userStory: true,
        project: true
      }
    });
    if (!room) return res.status(404).json({ error: "Phòng Poker không tồn tại" });

    // Kiểm tra quyền hạn: Chỉ Product Owner (PO) hoặc Scrum Master (SM) mới có quyền Chốt điểm
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId, projectId: room.projectId } }
    });

    if (!member || (member.role !== 'PO' && member.role !== 'SM' && room.createdById !== userId)) {
      return res.status(403).json({ error: "Chỉ Product Owner hoặc Scrum Master mới có quyền chốt điểm Story Points." });
    }

    // AC2: Given chưa Reveal -> When Chốt -> Then bị từ chối
    const roomCodeClean = room.roomCode.toUpperCase().trim();
    let socketRoomState = null;
    if (global.pokerRoomsState && global.pokerRoomsState.has(roomCodeClean)) {
      socketRoomState = global.pokerRoomsState.get(roomCodeClean);
    }

    // Kiểm tra trạng thái Reveal từ memory socket state hoặc client gửi lên
    const actuallyRevealed = socketRoomState ? Boolean(socketRoomState.isRevealed) : Boolean(isRevealed);
    if (!actuallyRevealed) {
      return res.status(400).json({
        error: "Chưa thể chốt điểm khi chưa Reveal các lá bài! Vui lòng nhấn Lật bài trước khi chốt Story Points.",
        code: "NOT_REVEALED"
      });
    }

    // Kiểm tra giá trị điểm hợp lệ
    const points = parseInt(storyPoints, 10);
    if (isNaN(points) || points < 0) {
      return res.status(400).json({ error: "Điểm Story Points không hợp lệ. Vui lòng nhập hoặc chọn số điểm hợp lệ." });
    }

    // US-040: Đồng bộ phiếu vote từ bộ nhớ WebSocket xuống DB trước khi đóng phòng
    if (socketRoomState && socketRoomState.members?.size > 0) {
      await persistPokerRoundVotes(
        prisma,
        room.id,
        Array.from(socketRoomState.members.values())
      );
    }

    // AC1: Cập nhật US.points
    const updatedStory = await prisma.userStory.update({
      where: { id: room.storyId },
      data: { storyPoints: points }
    });

    // AC1: Phòng -> Closed
    const updatedRoom = await prisma.pokerRoom.update({
      where: { id: room.id },
      data: {
        status: 'CLOSED',
        finalPoints: points,
        closedAt: new Date(),
        sprintId: room.userStory?.sprintId || room.sprintId || null
      }
    });

    if (socketRoomState) {
      socketRoomState.status = 'CLOSED';
    }

    // Lưu lịch sử pokerSessionID gắn với User Story qua ActivityLog
    try {
      await prisma.activityLog.create({
        data: {
          projectId: room.projectId,
          actorId: userId,
          action: 'POKER_ESTIMATE_FINALIZED',
          targetType: 'USER_STORY',
          targetId: room.storyId,
          targetTitle: updatedStory.title,
          meta: {
            pokerSessionId: room.id,
            pokerSessionID: room.id,
            roomCode: room.roomCode,
            storyPoints: points,
            finalizedBy: member.role || 'PO'
          }
        }
      });
    } catch (logErr) {
      console.warn("Lưu ActivityLog poker estimate finalized thất bại:", logErr.message);
    }

    // Gửi thông báo realtime qua WebSocket tới phòng Poker và kênh dự án
    try {
      const io = getIO();
      if (io) {
        const roomChannel = `poker_${roomCodeClean}`;
        io.to(roomChannel).emit("poker:finalized", {
          roomCode: roomCodeClean,
          pokerSessionId: room.id,
          pokerSessionID: room.id,
          storyPoints: points,
          roomStatus: 'CLOSED',
          finalizedBy: {
            userId,
            fullName: req.user.fullName || 'Product Owner',
            role: member.role
          },
          message: `Product Owner đã chốt ${points} Story Points cho User Story này. Phòng Poker đã đóng!`
        });

        // Bắn sự kiện cập nhật User Story lên kênh dự án để Backlog và Board đồng bộ điểm tức thời
        const projectChannel = `project_${room.projectId}`;
        io.to(projectChannel).emit("userStoryUpdated", {
          story: updatedStory,
          pokerSessionId: room.id,
          pokerSessionID: room.id,
          storyPoints: points
        });
        io.to(projectChannel).emit("userStory:changed", {
          action: "update",
          data: updatedStory,
          projectId: room.projectId,
          eventId: `evt_story_${Date.now()}`
        });
        io.to(projectChannel).emit("pokerRoomClosed", {
          roomId: room.id,
          storyId: room.storyId,
          storyPoints: points
        });
      }
    } catch (ioErr) {
      console.warn("Lỗi emit socket poker:finalized:", ioErr.message);
    }

    const keys = projectCacheKeys(room.projectId);
    await invalidate(keys.sprints, keys.boardState, keys.velocitySprints);

    return res.json({
      message: "Chốt Story Points thành công và phòng đã được đóng.",
      story: updatedStory,
      room: updatedRoom,
      pokerSessionId: room.id,
      pokerSessionID: room.id,
      storyPoints: points
    });
  } catch (err) {
    console.error("Lỗi khi chốt điểm Story Points:", err);
    return res.status(500).json({ error: "Lỗi khi chốt điểm Story Points: " + err.message });
  }
});

// === TASK API ===

// US-020: TẠO TASK CHO USER STORY
app.post("/api/userstory/:storyId/tasks", authMiddleware, async (req, res) => {
  const { storyId } = req.params;
  const { title, description, assigneeId, dueDate, estimateHours } = req.body;
  try {
    const story = await prisma.userStory.findUnique({
      where: { id: storyId },
      select: { projectId: true }
    });
    if (!story) return res.status(404).json({ error: "Không tìm thấy User Story" });

    const activeMember = await checkActiveProjectMember(req.user.userId, story.projectId);
    if (!activeMember) {
      return res.status(403).json({ error: "Bạn không còn quyền tạo Task trong dự án này." });
    }

    // Chỉ PO hoặc SM mới có quyền gán Task cho thành viên khi tạo
    if (assigneeId) {
      const isPOorSM = await checkPOorSM(req.user.userId, story.projectId);
      if (!isPOorSM) {
        return res.status(403).json({ error: "Chỉ Product Owner hoặc Scrum Master mới có quyền gán Task cho thành viên." });
      }
    }

    let parsedEstimate = null;
    if (estimateHours !== undefined && estimateHours !== null && estimateHours !== '') {
      parsedEstimate = typeof estimateHours === 'boolean' ? NaN : Number(estimateHours);
      if (!Number.isFinite(parsedEstimate) || parsedEstimate < 0 || parsedEstimate > 999) {
        return res.status(400).json({ error: "Giờ ước lượng phải là số từ 0 đến 999" });
      }
    }

    const task = await prisma.task.create({
      data: {
        title,
        description: description || null,
        storyId,
        status: "TODO",
        assigneeId: assigneeId || null,
        dueDate: dueDate ? new Date(dueDate) : null,
        estimateHours: parsedEstimate,
      },
      include: {
        assignee: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    if (assigneeId && req.user?.userId && String(assigneeId) !== String(req.user.userId)) {
      sendTaskAssignmentNotification({
        taskId: task.id,
        recipientId: assigneeId,
        senderId: req.user.userId
      }).catch(e => console.error("Lỗi gửi thông báo khi tạo Task:", e));
    }

    recordActivity({
      entityType: 'TASK',
      entityId: task.id,
      actorId: req.user?.userId,
      actionType: 'CREATED',
      changesPayload: {
        title: task.title,
        status: task.status,
        assigneeId: task.assigneeId
      }
    });

    logActivity({
      projectId: story.projectId,
      actorId: req.user?.userId,
      action: 'TASK_CREATED',
      targetType: 'TASK',
      targetId: task.id,
      targetTitle: task.title,
      meta: { status: task.status }
    }).catch(e => console.error(e));

    const keys = projectCacheKeys(story.projectId);
    await invalidate(keys.sprints, keys.boardState);

    res.status(201).json({ ...task, totalHours: 0 });
  } catch (err) {
    res.status(400).json({ error: "Lỗi khi tạo Task: " + err.message });
  }
});

// US-021: CẬP NHẬT TASK (Status hoặc Details) - Optimistic Locking (US-64)
app.patch("/api/tasks/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { title, description, status, assigneeId, storyId, dueDate, estimateHours, version } = req.body;

  if (version === undefined || version === null) {
    return res.status(400).json({ error: "Thiếu trường version để xác thực Optimistic Locking" });
  }

  const versionInt = parseInt(version, 10);
  if (isNaN(versionInt)) {
    return res.status(400).json({ error: "Trường version phải là số nguyên hợp lệ" });
  }

  try {
    const currentTask = await prisma.task.findUnique({
      where: { id },
      include: {
        assignee: { select: { id: true, fullName: true, email: true, avatar: true } },
        userStory: { select: { projectId: true } }
      }
    });

    if (!currentTask) {
      return res.status(404).json({ error: "Không tìm thấy Task" });
    }

    const projectId = currentTask.userStory?.projectId;

    // US-64: Kiểm tra quyền thành viên đang hoạt động trong dự án (403)
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: req.user.userId, projectId } }
    });
    if (!member || member.status !== "ACCEPTED") {
      return res.status(403).json({ error: "Bạn không có quyền chỉnh sửa task này" });
    }

    // Phân quyền gán Task: Chỉ PO hoặc SM mới có quyền gán hoặc đổi assignee của Task
    if (assigneeId !== undefined && String(assigneeId) !== String(currentTask.assigneeId)) {
      const isPOorSM = await checkPOorSM(req.user.userId, projectId);
      if (!isPOorSM) {
        return res.status(403).json({ error: "Chỉ Product Owner hoặc Scrum Master mới có quyền gán hoặc thay đổi người phụ trách Task." });
      }
    }

    const updateData = {
      version: { increment: 1 }
    };
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (status !== undefined) updateData.status = status;
    if (assigneeId !== undefined) updateData.assigneeId = assigneeId;
    if (storyId !== undefined) updateData.storyId = storyId;
    if (dueDate !== undefined) updateData.dueDate = dueDate ? new Date(dueDate) : null;
    if (estimateHours !== undefined) {
      if (estimateHours === null || estimateHours === '') {
        updateData.estimateHours = null;
      } else {
        const parsedEstimate = typeof estimateHours === 'boolean' ? NaN : Number(estimateHours);
        if (!Number.isFinite(parsedEstimate) || parsedEstimate < 0 || parsedEstimate > 999) {
          return res.status(400).json({ error: "Giờ ước lượng phải là số từ 0 đến 999" });
        }
        updateData.estimateHours = parsedEstimate;
      }
    }

    const result = await prisma.task.updateMany({
      where: { id, version: versionInt },
      data: updateData
    });

    if (result.count === 0) {
      const latestTask = await prisma.task.findUnique({
        where: { id },
        include: {
          assignee: { select: { id: true, fullName: true, email: true, avatar: true } },
          userStory: { select: { projectId: true } }
        }
      });

      if (!latestTask) {
        return res.status(404).json({ error: "Không tìm thấy Task" });
      }

      const updatedByName = latestTask.assignee?.fullName || latestTask.assignee?.email || "Người dùng khác";
      const updatedById = latestTask.assignee?.id || "unknown";

      return res.status(409).json({
        code: "VERSION_MISMATCH",
        message: `Task này vừa được ${updatedByName} cập nhật. Vui lòng kiểm tra lại!`,
        latestTask: {
          ...latestTask,
          updated_at: latestTask.updatedAt
        },
        updatedBy: {
          id: updatedById,
          name: updatedByName
        }
      });
    }

    const updatedTask = await prisma.task.findUnique({
      where: { id },
      include: {
        assignee: { select: { id: true, fullName: true, email: true, avatar: true } },
        userStory: { select: { projectId: true } }
      }
    });

    // Bắn thông báo thời gian thực khi gán Task cho thành viên khác (AC4)
    if (
      assigneeId !== undefined &&
      assigneeId !== null &&
      String(assigneeId) !== String(currentTask?.assigneeId) &&
      req.user?.userId &&
      String(assigneeId) !== String(req.user.userId)
    ) {
      sendTaskAssignmentNotification({
        taskId: id,
        recipientId: assigneeId,
        senderId: req.user.userId
      }).catch(e => console.error("Lỗi gửi thông báo khi cập nhật Task assignee:", e));
    }

    diffAndRecord({
      entityType: 'TASK',
      entityId: id,
      actorId: req.user.userId,
      before: currentTask,
      after: updatedTask
    });

    if (projectId) {
      const taskAction = (status !== undefined && status !== currentTask.status)
        ? 'TASK_STATUS_CHANGED'
        : 'TASK_UPDATED';
      logActivity({
        projectId,
        actorId: req.user.userId,
        action: taskAction,
        targetType: 'TASK',
        targetId: id,
        targetTitle: updatedTask.title,
        meta: {
          field: status !== undefined && status !== currentTask.status ? 'status' : (assigneeId !== undefined ? 'assignee' : 'details'),
          oldStatus: currentTask.status,
          newStatus: updatedTask.status,
          oldAssigneeId: currentTask.assigneeId,
          newAssigneeId: updatedTask.assigneeId
        }
      }).catch(e => console.error(e));
    }

    try {
      const io = getIO();
      if (io && projectId) {
        const eventId = `evt_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        io.to(projectId).to(`project_${projectId}`).emit("task:changed", {
          eventId,
          action: "update",
          projectId,
          model: "Task",
          entityId: updatedTask.id,
          data: updatedTask,
          timestamp: Date.now()
        });
      }
    } catch (socketErr) {
      console.error("Socket emit error:", socketErr);
    }

    const totalHours = await getTaskTotalHours(id);

    if (projectId) {
      const keys = projectCacheKeys(projectId);
      await invalidate(keys.sprints, keys.boardState);
    }

    res.json({
      ...updatedTask,
      totalHours,
      updated_at: updatedTask.updatedAt
    });
  } catch (err) {
    res.status(400).json({ error: "Lỗi khi cập nhật Task: " + err.message });
  }
});

// GÁN TASK CHO MEMBER BẰNG EMAIL
app.patch("/api/tasks/:id/assign", authMiddleware, async (req, res) => {
  const { email, version } = req.body;
  try {
    const currentTask = await prisma.task.findUnique({
      where: { id: req.params.id },
      include: {
        userStory: { select: { projectId: true } }
      }
    });

    if (!currentTask) {
      return res.status(404).json({ error: "Không tìm thấy Task" });
    }

    const projectId = currentTask.userStory?.projectId;
    const isPOorSM = await checkPOorSM(req.user.userId, projectId);
    if (!isPOorSM) {
      return res.status(403).json({ error: "Chỉ Product Owner hoặc Scrum Master mới có quyền gán Task." });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: "Không tìm thấy user với email này" });

    if (version !== undefined && version !== null) {
      const versionInt = parseInt(version, 10);
      const result = await prisma.task.updateMany({
        where: { id: req.params.id, version: versionInt },
        data: { assigneeId: user.id, version: { increment: 1 } }
      });

      if (result.count === 0) {
        const latestTask = await prisma.task.findUnique({
          where: { id: req.params.id },
          include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } }, userStory: { select: { projectId: true } } }
        });
        if (!latestTask) return res.status(404).json({ error: "Không tìm thấy Task" });
        const updatedByName = latestTask.assignee?.fullName || latestTask.assignee?.email || "Người dùng khác";
        return res.status(409).json({
          code: "VERSION_MISMATCH",
          message: `Task này vừa được ${updatedByName} cập nhật. Vui lòng kiểm tra lại!`,
          latestTask: { ...latestTask, updated_at: latestTask.updatedAt },
          updatedBy: { id: latestTask.assignee?.id || "unknown", name: updatedByName }
        });
      }

      const updated = await prisma.task.findUnique({
        where: { id: req.params.id },
        include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } }, userStory: { select: { projectId: true } } }
      });
      if (projectId) {
        const keys = projectCacheKeys(projectId);
        await invalidate(keys.sprints, keys.boardState);
      }
      return res.json({ message: "Gán thành viên thành công", task: { ...updated, updated_at: updated.updatedAt } });
    }

    const updated = await prisma.task.update({
      where: { id: req.params.id },
      data: { assigneeId: user.id, version: { increment: 1 } },
      include: {
        assignee: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    if (req.user?.userId && String(user.id) !== String(req.user.userId)) {
      sendTaskAssignmentNotification({
        taskId: req.params.id,
        recipientId: user.id,
        senderId: req.user.userId
      }).catch(e => console.error("Lỗi gửi thông báo khi gán Task bằng email:", e));
    }

    diffAndRecord({
      entityType: 'TASK',
      entityId: req.params.id,
      actorId: req.user.userId,
      before: currentTask,
      after: updated
    });

    if (projectId) {
      logActivity({
        projectId,
        actorId: req.user.userId,
        action: 'TASK_UPDATED',
        targetType: 'TASK',
        targetId: req.params.id,
        targetTitle: updated.title,
        meta: { field: 'assignee', assigneeName: user.fullName || user.email }
      }).catch(e => console.error(e));
    }

    const totalHours = await getTaskTotalHours(id);
    if (projectId) {
      const keys = projectCacheKeys(projectId);
      await invalidate(keys.sprints, keys.boardState);
    }
    res.json({ message: "Gán thành viên thành công", task: { ...updated, totalHours } });
  } catch (err) {
    res.status(500).json({ error: "Lỗi gán Task" });
  }
});

// XÓA TASK
app.delete("/api/tasks/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    const taskToDelete = await prisma.task.findUnique({
      where: { id },
      include: { userStory: { select: { projectId: true } } }
    });
    if (!taskToDelete) return res.status(404).json({ error: "Không tìm thấy Task" });
    if (taskToDelete.userStory?.projectId) {
      const activeMember = await checkActiveProjectMember(req.user.userId, taskToDelete.userStory.projectId);
      if (!activeMember) {
        return res.status(403).json({ error: "Bạn không có quyền xóa Task trong dự án này." });
      }
    }
    const taskAttachments = await prisma.attachment.findMany({
      where: {
        OR: [
          { taskId: id },
          { comment: { taskId: id } }
        ]
      },
      select: { id: true, fileUrl: true, publicId: true, resourceType: true }
    });
    await prisma.task.delete({ where: { id } });
    if (taskAttachments.length > 0) {
      await Promise.allSettled(
        taskAttachments.map((att) =>
          storage.remove(att.publicId ? { publicId: att.publicId, resourceType: att.resourceType } : att.fileUrl)
        )
      );
    }
    if (taskToDelete?.userStory?.projectId) {
      const keys = projectCacheKeys(taskToDelete.userStory.projectId);
      await invalidate(keys.sprints, keys.boardState);
      logActivity({
        projectId: taskToDelete.userStory.projectId,
        actorId: req.user?.userId,
        action: 'TASK_DELETED',
        targetType: 'TASK',
        targetId: id,
        targetTitle: taskToDelete.title
      }).catch(e => console.error(e));
    }
    res.json({ message: "Xóa Task thành công" });
  } catch (err) {
    res.status(400).json({ error: "Lỗi khi xóa Task: " + err.message });
  }
});

// Lấy danh sách task của một story
app.get("/api/userstory/:storyId/tasks", authMiddleware, async (req, res) => {
  const { storyId } = req.params;
  try {
    const tasks = await prisma.task.findMany({
      where: { storyId },
      include: { assignee: { select: { id: true, fullName: true, email: true, avatar: true } } },
      orderBy: { createdAt: "asc" }
    });
    const tasksWithHours = await attachTotalHoursToTasks(tasks);
    res.json(tasksWithHours);
  } catch (err) {
    res.status(500).json({ error: "Lỗi khi lấy danh sách Task" });
  }
});

// SCRUM-76: LOG WORK CHO TASK (KHÔNG tăng Task.version)
app.post("/api/tasks/:taskId/worklogs", authMiddleware, async (req, res) => {
  const { taskId } = req.params;
  const { hours, note } = req.body || {};

  try {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { userStory: { select: { projectId: true } } }
    });
    if (!task) {
      return res.status(404).json({ error: "Không tìm thấy Task" });
    }

    const projectId = task.userStory?.projectId;
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: req.user.userId, projectId } }
    });
    if (!member || member.status !== "ACCEPTED") {
      return res.status(403).json({ error: "Bạn không phải thành viên đang hoạt động của dự án này" });
    }

    const isAssignee = task.assigneeId && String(task.assigneeId) === String(req.user.userId);
    const isPOorSM = member.role === "PO" || member.role === "SM";
    if (!isAssignee && !isPOorSM) {
      return res.status(403).json({ error: "Chỉ người được gán Task, PO hoặc SM mới có quyền log work" });
    }

    if (hours === undefined || hours === null || hours === "" || typeof hours === "boolean") {
      return res.status(400).json({ error: "Số giờ không hợp lệ: phải là một số" });
    }
    const parsedHours = Number(hours);
    if (!Number.isFinite(parsedHours)) {
      return res.status(400).json({ error: "Số giờ không hợp lệ: phải là số hữu hạn" });
    }
    if (parsedHours <= 0) {
      return res.status(400).json({ error: "Số giờ phải lớn hơn 0 (không được ≤ 0)" });
    }
    if (parsedHours > MAX_HOURS_PER_LOG) {
      return res.status(400).json({ error: `Số giờ vượt giới hạn tối đa ${MAX_HOURS_PER_LOG} giờ mỗi lần log` });
    }

    if (note !== undefined && note !== null && String(note).length > 200) {
      return res.status(400).json({ error: "Ghi chú không được vượt quá 200 ký tự" });
    }

    const cleanNote = note !== undefined && note !== null ? (String(note).trim() || null) : null;

    const worklog = await prisma.workLog.create({
      data: {
        taskId,
        userId: req.user.userId,
        hours: parsedHours,
        note: cleanNote,
        loggedAt: new Date()
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    const totalHours = await getTaskTotalHours(taskId);
    if (projectId) {
      const keys = projectCacheKeys(projectId);
      await invalidate(keys.sprints, keys.boardState);
    }
    res.status(201).json({ worklog, totalHours });
  } catch (err) {
    console.error("Lỗi khi log work:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi log work" });
  }
});

// SCRUM-76: LẤY DANH SÁCH WORKLOG CỦA TASK
app.get("/api/tasks/:taskId/worklogs", authMiddleware, async (req, res) => {
  const { taskId } = req.params;
  try {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { userStory: { select: { projectId: true } } }
    });
    if (!task) {
      return res.status(404).json({ error: "Không tìm thấy Task" });
    }

    const projectId = task.userStory?.projectId;
    const member = await prisma.projectMember.findUnique({
      where: { userId_projectId: { userId: req.user.userId, projectId } }
    });
    if (!member || member.status !== "ACCEPTED") {
      return res.status(403).json({ error: "Bạn không phải thành viên đang hoạt động của dự án này" });
    }

    const worklogs = await prisma.workLog.findMany({
      where: { taskId },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      },
      orderBy: { loggedAt: "desc" }
    });

    const totalHours = await getTaskTotalHours(taskId);
    res.json({ worklogs, totalHours });
  } catch (err) {
    console.error("Lỗi khi lấy danh sách worklog:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách worklog" });
  }
});

// ==========================================
// US-046: BÌNH LUẬN TRONG TASK & USER STORY
// Được định tuyến qua routes/commentRoutes.js
// ==========================================

// === USER PROFILE & SETTINGS API ===

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      return cb(null, true);
    }
    cb(new Error("Chỉ chấp nhận định dạng file ảnh .jpg, .jpeg, .png!"));
  }
}).single('avatar');

async function uploadAvatarToCloudinary(file) {
  if (!process.env.CLOUDINARY_URL) {
    throw new Error('Thiếu biến môi trường CLOUDINARY_URL để lưu ảnh đại diện');
  }
  const cloudinary = require('cloudinary').v2;
  cloudinary.config({ secure: true });

  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'mini-scrum/avatars',
        resource_type: 'image',
        type: 'upload',
        overwrite: false
      },
      (err, res) => {
        if (err) return reject(err);
        resolve(res);
      }
    );
    stream.end(file.buffer);
  });

  if (!result?.secure_url) {
    throw new Error('Cloudinary không trả về URL ảnh đại diện');
  }
  return result.secure_url;
}

// GET Profile
app.get("/api/user/profile", authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: { id: true, email: true, fullName: true, role: true, avatar: true }
    });
    if (!user) return res.status(404).json({ error: "Không tìm thấy người dùng" });

    let dailyStreak = null;
    try {
      dailyStreak = await getUserDailyStreak(prisma, req.user.userId, {
        sprintId: req.query.sprintId || null
      });
    } catch (streakErr) {
      console.warn("Không thể tải dailyStreak cho profile:", streakErr.message);
    }

    res.json({ ...user, dailyStreak });
  } catch (err) {
    res.status(500).json({ error: "Lỗi máy chủ khi lấy thông tin người dùng" });
  }
});

// GET Sprint Daily Streak (GET /api/users/me/daily-streak)
app.get("/api/users/me/daily-streak", authMiddleware, async (req, res) => {
  try {
    const sprintId = req.query.sprintId || null;
    const skipWeekends = req.query.skipWeekends === 'true';
    const streak = await getUserDailyStreak(prisma, req.user.userId, {
      sprintId,
      skipWeekends
    });
    res.json(streak);
  } catch (err) {
    console.error("Lỗi khi tính Sprint Daily Streak:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi tính Sprint Daily Streak" });
  }
});

// PATCH Profile (Họ tên + Avatar)
app.patch("/api/user/profile", authMiddleware, (req, res) => {
  avatarUpload(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }

    const { fullName } = req.body;
    const updateData = {};

    if (fullName !== undefined) {
      if (!fullName || fullName.trim() === '') {
        return res.status(400).json({ error: "Họ và tên không được để trống" });
      }

      // Kiểm tra ký tự đặc biệt (@, #, $, ...)
      const specialCharRegex = /[@#\$%\^&\*\(\)\+=\{\}\[\]\<\>\?\/\\\|~`_]/;
      if (specialCharRegex.test(fullName)) {
        return res.status(400).json({ error: "Họ và tên không được chứa ký tự đặc biệt (@, #, $, ...)" });
      }
      updateData.fullName = fullName.trim();
    }

    try {
      if (req.file) {
        updateData.avatar = await uploadAvatarToCloudinary(req.file);
      }

      const updatedUser = await prisma.user.update({
        where: { id: req.user.userId },
        data: updateData,
        select: { id: true, email: true, fullName: true, role: true, avatar: true }
      });

      const memberships = await prisma.projectMember.findMany({
        where: { userId: req.user.userId },
        select: { projectId: true }
      });
      const projectIds = [...new Set(memberships.map((m) => m.projectId).filter(Boolean))];
      await Promise.all(
        projectIds.map((pid) => invalidateProject(pid, ['boardState', 'sprints']))
      );

      res.json({ message: "Cập nhật thông tin cá nhân thành công!", user: updatedUser });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Lỗi máy chủ khi cập nhật thông tin" });
    }
  });
});

// POST Change Password
app.post("/api/user/change-password", authMiddleware, async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body;

  if (!currentPassword || !newPassword || !confirmPassword) {
    return res.status(400).json({ error: "Vui lòng điền đầy đủ tất cả các trường mật khẩu" });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: "Mật khẩu xác nhận không khớp" });
  }

  // Validate new password strength (at least 8 chars, letter + number)
  const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
  if (!passwordRegex.test(newPassword)) {
    return res.status(400).json({ error: "Mật khẩu mới phải từ 8 ký tự trở lên, bao gồm cả chữ và số" });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId }
    });

    if (!user) {
      return res.status(404).json({ error: "Không tìm thấy người dùng" });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: "Mật khẩu hiện tại không chính xác" });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: req.user.userId },
      data: { password: hashed }
    });

    res.json({ message: "Đổi mật khẩu thành công!" });
  } catch (err) {
    console.error("Change password error:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi đổi mật khẩu" });
  }
});

// === NOTIFICATION API ===

// Lấy danh sách thông báo
app.get("/api/notifications", authMiddleware, async (req, res) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user.userId },
      orderBy: { createdAt: "desc" },
      take: 20
    });
    res.json(notifications);
  } catch (err) {
    res.status(500).json({ error: "Lỗi lấy thông báo" });
  }
});

// Đánh dấu đã đọc
app.patch("/api/notifications/:id/read", authMiddleware, async (req, res) => {
  try {
    await prisma.notification.update({
      where: { id: req.params.id, userId: req.user.userId },
      data: { isRead: true }
    });
    res.json({ message: "Đã đánh dấu đã đọc" });
  } catch (err) {
    res.status(500).json({ error: "Lỗi cập nhật thông báo" });
  }
});

// Cho phép truy cập file tĩnh để xem/tải về (duplicate đã loại bỏ, dùng route file attachmentRoutes)


// Global Express error handler (bắt lỗi cạn pool P2024 và lỗi kết nối DB P1001/P1002)
app.use(errorHandler);

// Lắng nghe cổng
const PORT = process.env.PORT || 5000;
const server = http.createServer(app);
const io = initSocket(server, prisma);

// US47: Scheduler kiểm tra nhắc nhẹ Daily Stand-up mỗi 60 giây (trong giờ Sprint +/- 15')
const dailyReminderTimer = setInterval(() => {
  checkAndSendDailyReminders({ prisma, io }).catch((err) => {
    console.warn('[DailyReminder] Lỗi chạy lịch nhắc nhẹ:', err.message);
  });
}, 60 * 1000);
if (typeof dailyReminderTimer.unref === 'function') {
  dailyReminderTimer.unref();
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Server chạy tại http://localhost:${PORT}`);
  console.log(`✅ Server mạng tại http://0.0.0.0:${PORT}`);
  console.log(`🔌 Socket.io đã sẵn sàng`);
  // Kiểm tra nhắc nhẹ lần đầu ngay sau khi server khởi động
  checkAndSendDailyReminders({ prisma, io }).catch((err) => {
    console.warn('[DailyReminder] Lỗi kiểm tra khởi động:', err.message);
  });
});
module.exports = { app, server, prisma };