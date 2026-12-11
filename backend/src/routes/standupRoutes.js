const express = require('express');
const { PrismaClient } = require('@prisma/client');
const { parsePaginationParams, buildPaginationMeta, withDeterministicSort } = require('../utils/pagination');
const prisma = new PrismaClient();
const router = express.Router({ mergeParams: true });

// ============================================================
// HELPER FUNCTIONS
// ============================================================

/**
 * Lấy chuỗi ngày YYYY-MM-DD theo múi giờ chuẩn (mặc định Asia/Ho_Chi_Minh)
 */
function getLocalDateString(d = new Date(), timeZone = 'Asia/Ho_Chi_Minh') {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(d);
  } catch (e) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

/**
 * Định dạng Date object thành chuỗi YYYY-MM-DD
 */
function formatReportDate(dateObj) {
  if (!dateObj) return '';
  if (typeof dateObj === 'string') return dateObj.slice(0, 10);
  return dateObj.toISOString().slice(0, 10);
}

/**
 * Chuyển đổi YYYY-MM-DD thành Date object dạng UTC midnight cho @db.Date
 */
function parseDateParam(dateParam) {
  let dateStr = dateParam;
  if (!dateStr || typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    dateStr = getLocalDateString();
  } else {
    dateStr = dateStr.trim();
  }
  const dateObj = new Date(`${dateStr}T00:00:00.000Z`);
  return { dateStr, dateObj };
}

/**
 * Chuẩn hóa câu hỏi phụ vui nhộn (Optional Validation - AC2)
 * - Nếu người dùng nhập câu trả lời (trim khác rỗng) -> Lưu cả funPromptQuestion & funPromptAnswer
 * - Nếu bỏ trống hoặc chỉ chứa khoảng trắng -> Reset cả 2 về null để tránh lưu rác
 */
function normalizeFunPrompt(body, fallback = { funPromptQuestion: null, funPromptAnswer: null }) {
  const hasAnswerField = body.funPromptAnswer !== undefined || body.fun_prompt_answer !== undefined;
  const hasQuestionField = body.funPromptQuestion !== undefined || body.fun_prompt_question !== undefined;

  if (!hasAnswerField && !hasQuestionField) {
    return fallback;
  }

  const rawAnswer = body.funPromptAnswer !== undefined ? body.funPromptAnswer : body.fun_prompt_answer;
  const rawQuestion = body.funPromptQuestion !== undefined ? body.funPromptQuestion : body.fun_prompt_question;
  const trimmedAnswer = (rawAnswer ?? '').toString().trim();

  if (!trimmedAnswer) {
    return { funPromptQuestion: null, funPromptAnswer: null };
  }

  const trimmedQuestion = (rawQuestion ?? fallback.funPromptQuestion ?? '').toString().trim();
  return {
    funPromptQuestion: trimmedQuestion || null,
    funPromptAnswer: trimmedAnswer
  };
}

const VALID_MOODS = ['HAPPY', 'NEUTRAL', 'EXHAUSTED', 'ON_FIRE'];

/**
 * Validate input mood khi tạo/sửa Daily (AC1 - Optional)
 * - Cho phép null/undefined/chuỗi rỗng -> lưu null
 * - Nếu chọn giá trị -> chỉ chấp nhận HAPPY | NEUTRAL | EXHAUSTED | ON_FIRE
 */
function validateMoodInput(rawMood) {
  if (rawMood === undefined || rawMood === null || String(rawMood).trim() === '') {
    return { valid: true, value: null };
  }
  const upper = String(rawMood).toUpperCase().trim();
  if (!VALID_MOODS.includes(upper)) {
    return {
      valid: false,
      error: 'Cảm xúc không hợp lệ. Chỉ chấp nhận: HAPPY, NEUTRAL, EXHAUSTED, ON_FIRE'
    };
  }
  return { valid: true, value: upper };
}

/**
 * Chuẩn hóa mood khi đọc/tổng hợp (tương thích ngược dữ liệu cũ NORMAL/TIRED/STRESSED)
 */
function normalizeMoodForAnalytics(rawMood) {
  if (!rawMood) return null;
  const upper = String(rawMood).toUpperCase().trim();
  if (upper === 'NORMAL') return 'NEUTRAL';
  if (upper === 'TIRED' || upper === 'STRESSED') return 'EXHAUSTED';
  return VALID_MOODS.includes(upper) ? upper : null;
}

/**
 * Lấy ngày Thứ 2 (YYYY-MM-DD) của tuần chứa dateStr
 */
function getMondayOfWeek(dateStr) {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  const day = d.getUTCDay(); // 0 (CN) .. 6 (T7)
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/**
 * Cộng thêm số ngày vào chuỗi YYYY-MM-DD
 */
function addDaysToDateStr(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Kiểm tra quyền thành viên trong project chứa sprint
 */
async function checkSprintMembership(userId, sprintId) {
  const sprint = await prisma.sprint.findUnique({
    where: { id: sprintId },
    include: { project: { select: { id: true, name: true, isMoodAnonymous: true } } }
  });

  if (!sprint) {
    return { error: "Không tìm thấy Sprint", status: 404 };
  }

  // Kiểm tra thành viên project
  const member = await prisma.projectMember.findFirst({
    where: {
      userId,
      projectId: sprint.projectId,
      status: 'ACCEPTED'
    }
  });

  let isMember = Boolean(member);
  if (!isMember) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user && user.role === 'ADMIN') {
      isMember = true;
    }
  }

  if (!isMember) {
    return { error: "Bạn không phải thành viên của dự án chứa Sprint này", status: 403 };
  }

  return { sprint, isMember, memberRole: member?.role || 'MEMBER' };
}

// ============================================================
// PHẦN 2: APIS CHO QUICK DAILY STANDUP (US - SPRINT DAILY)
// ============================================================

/**
 * 1. POST /api/sprints/:sprintId/daily-standups
 * Gửi báo cáo Daily Standup nhanh (3 fields)
 */
async function postDailyStandupHandler(req, res) {
  const { sprintId } = req.params;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  // 1. Kiểm tra Sprint và quyền thành viên
  const check = await checkSprintMembership(userId, sprintId);
  if (check.error) {
    return res.status(check.status).json({ error: check.error });
  }

  const sprint = check.sprint;

  // AC1: Kiểm tra Sprint có đang ở trạng thái ACTIVE hay không
  if (sprint.status !== 'ACTIVE') {
    return res.status(400).json({ 
      error: "Chỉ có thể gửi báo cáo Daily cho Sprint đang hoạt động (ACTIVE)!",
      sprintStatus: sprint.status 
    });
  }

  // 2. DTO / Schema Validation chặt chẽ cả 3 trường (AC2) + Bật cờ "Đang kẹt" + Mood
  const yesterdayWork = (req.body.yesterday_work ?? req.body.yesterdayWork ?? req.body.yesterday ?? '').toString().trim();
  const todayPlan = (req.body.today_plan ?? req.body.todayPlan ?? req.body.today ?? '').toString().trim();
  const blockers = (req.body.blockers ?? '').toString().trim();

  // Tâm trạng / Cảm xúc (Optional: HAPPY, NEUTRAL, EXHAUSTED, ON_FIRE | null)
  const moodCheck = validateMoodInput(req.body.mood);
  const mood = moodCheck.valid ? moodCheck.value : null;

  // Câu hỏi phụ vui nhộn (Fun Icebreaker Prompt - Optional, AC2)
  const { funPromptQuestion, funPromptAnswer } = normalizeFunPrompt(req.body);

  // Xử lý cờ blocked & lý do ngắn blockerNote (AC1, AC2)
  const rawBlocked = req.body.blocked;
  const isBlocked = rawBlocked === true || rawBlocked === 'true' || rawBlocked === 1 || rawBlocked === '1';
  const rawBlockerNote = req.body.blocker_note !== undefined ? req.body.blocker_note : req.body.blockerNote;
  let cleanedBlockerNote = null;

  const missingFields = [];
  const fieldErrors = {};

  if (!moodCheck.valid) {
    missingFields.push('mood');
    fieldErrors.mood = moodCheck.error;
  }

  if (!yesterdayWork) {
    missingFields.push('yesterday_work');
    fieldErrors.yesterday_work = "Vui lòng nhập công việc đã hoàn thành hôm qua";
  }
  if (!todayPlan) {
    missingFields.push('today_plan');
    fieldErrors.today_plan = "Vui lòng nhập kế hoạch công việc hôm nay";
  }
  if (!blockers) {
    missingFields.push('blockers');
    fieldErrors.blockers = "Vui lòng nhập khó khăn/vướng mắc (hoặc chọn 'Không có')";
  }

  // Conditional Validation (AC2): Nếu bật blocked = true thì bắt buộc phải có blockerNote
  if (isBlocked) {
    const trimmedNote = (rawBlockerNote ?? '').toString().trim();
    if (!trimmedNote) {
      missingFields.push('blocker_note');
      fieldErrors.blocker_note = "Vui lòng nhập lý do ngắn khi bật trạng thái Đang kẹt";
    } else {
      cleanedBlockerNote = trimmedNote.slice(0, 255);
    }
  } else {
    // Rule 3: Khi blocked === false, tự động reset blockerNote = null
    cleanedBlockerNote = null;
  }

  if (missingFields.length > 0) {
    return res.status(400).json({
      error: fieldErrors.blocker_note || "Dữ liệu báo cáo Daily không được để trống",
      missingFields,
      details: fieldErrors
    });
  }

  // 3. Lấy ngày báo cáo chuẩn YYYY-MM-DD
  const { dateStr, dateObj } = parseDateParam(req.body.report_date || req.body.date);

  // 4. Kiểm tra xem đã gửi Daily trong ngày hôm nay chưa (DoD Unique Check)
  const existing = await prisma.dailyStandup.findFirst({
    where: {
      userId,
      sprintId,
      reportDate: dateObj
    }
  });

  if (existing) {
    return res.status(409).json({
      error: "Bạn đã gửi báo cáo Daily cho ngày hôm nay rồi",
      code: "DAILY_STANDUP_EXISTS",
      reportDate: dateStr,
      standup: existing
    });
  }

  // 5. Lưu vào Database
  try {
    const standup = await prisma.dailyStandup.create({
      data: {
        userId,
        sprintId,
        reportDate: dateObj,
        yesterdayWork,
        todayPlan,
        blockers,
        mood,
        funPromptQuestion,
        funPromptAnswer,
        blocked: isBlocked,
        blockerNote: cleanedBlockerNote,
        blockerStatus: isBlocked ? 'OPEN' : null,
        blockerResolvedAt: null,
        blockerResolvedBy: null,
        // Dữ liệu tương thích ngược
        yesterday: yesterdayWork,
        today: todayPlan,
        date: new Date(),
        projectId: sprint.projectId
      },
      include: {
        user: {
          select: { id: true, fullName: true, email: true, avatar: true }
        },
        resolver: {
          select: { id: true, fullName: true, email: true, avatar: true }
        }
      }
    });

    res.status(201).json(standup);
  } catch (err) {
    // Bắt lỗi Unique Constraint P2002 từ Database
    if (err.code === 'P2002') {
      return res.status(409).json({
        error: "Bạn đã gửi báo cáo Daily cho ngày hôm nay rồi",
        code: "DAILY_STANDUP_EXISTS",
        reportDate: dateStr
      });
    }
    console.error("Lỗi khi lưu Daily Standup:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi lưu Daily Standup: " + err.message });
  }
}

/**
 * 2. GET /api/sprints/:sprintId/daily-standups?date=YYYY-MM-DD
 * Lấy danh sách Daily Standup của các thành viên trong Sprint theo ngày
 */
async function getDailyStandupsHandler(req, res) {
  const { sprintId } = req.params;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  const check = await checkSprintMembership(userId, sprintId);
  if (check.error) {
    return res.status(check.status).json({ error: check.error });
  }

  const { dateStr, dateObj } = parseDateParam(req.query.date);

  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    const { page, limit, skip, take } = parsePaginationParams(req.query);
    const whereClause = { sprintId, reportDate: dateObj };
    const [totalItems, standups] = await Promise.all([
      prisma.dailyStandup.count({ where: whereClause }),
      prisma.dailyStandup.findMany({
        where: whereClause,
        include: {
          user: {
            select: { id: true, fullName: true, email: true, avatar: true }
          },
          resolver: {
            select: { id: true, fullName: true, email: true, avatar: true }
          }
        },
        orderBy: withDeterministicSort([
          { blocked: 'desc' },
          { createdAt: 'desc' }
        ]),
        skip,
        take
      })
    ]);

    const isMoodAnonymous = Boolean(check.sprint?.project?.isMoodAnonymous);
    const maskedStandups = isMoodAnonymous
      ? standups.map(s => ({ ...s, mood: s.userId === userId ? s.mood : null }))
      : standups;

    // Kiểm tra trạng thái đã gửi hay chưa của user hiện tại
    const myStandup = standups.find(s => s.userId === userId) || null;

    res.json({
      sprintId,
      date: dateStr,
      isMoodAnonymous,
      submitted: Boolean(myStandup),
      hasSubmittedToday: Boolean(myStandup),
      myStandup,
      total: totalItems,
      items: maskedStandups,
      meta: buildPaginationMeta(totalItems, page, limit),
      standups: maskedStandups
    });
  } catch (err) {
    console.error("Lỗi lấy danh sách Daily Standup:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách Daily Standup" });
  }
}

/**
 * 3. GET /api/sprints/:sprintId/daily-standups/me/today (hoặc /today)
 * Kiểm tra nhanh trạng thái hôm nay của user hiện tại
 */
async function getMyTodayStandupHandler(req, res) {
  const { sprintId } = req.params;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  // Hỗ trợ client truyền query param date nếu cần test
  const { dateStr, dateObj } = parseDateParam(req.query.date);

  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    const standup = await prisma.dailyStandup.findFirst({
      where: {
        userId,
        sprintId,
        reportDate: dateObj
      },
      include: {
        user: {
          select: { id: true, fullName: true, email: true, avatar: true }
        },
        resolver: {
          select: { id: true, fullName: true, email: true, avatar: true }
        }
      }
    });

    res.json({
      sprintId,
      date: dateStr,
      submitted: Boolean(standup),
      hasSubmittedToday: Boolean(standup),
      standup: standup || null,
      data: standup || null
    });
  } catch (err) {
    console.error("Lỗi kiểm tra Standup hôm nay:", err);
    res.status(500).json({ error: "Lỗi máy chủ" });
  }
}

/**
 * 4. PUT /api/sprints/:sprintId/daily-standups/:id (hoặc PATCH, hoặc /today)
 * Cập nhật Daily trong cùng ngày (Edit Same-Day Daily Standup)
 * - Kiểm tra bản ghi phải thuộc về currentUser.id
 * - Kiểm tra Same-day Rule: report_date === today. Nếu sửa ngày cũ -> 403 Forbidden
 * - Validate cả 3 ô (yesterday_work, today_plan, blockers)
 * - Ghi đè nội dung 3 ô, giữ nguyên created_at, cập nhật updated_at
 */
async function updateDailyStandupHandler(req, res) {
  const { sprintId, id } = req.params;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  // 1. Kiểm tra Sprint và quyền thành viên
  const check = await checkSprintMembership(userId, sprintId);
  if (check.error) {
    return res.status(check.status).json({ error: check.error });
  }

  // 2. Xác định ngày hôm nay theo múi giờ chuẩn (hỗ trợ header/query override trong testing nếu có)
  const clientDate = req.headers['x-mock-date'] || req.query.date;
  const todayStr = clientDate ? clientDate : getLocalDateString(new Date(), 'Asia/Ho_Chi_Minh');

  // 3. Tìm bản ghi cần cập nhật
  let standup = null;
  if (id && id !== 'today') {
    standup = await prisma.dailyStandup.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });
  } else {
    // Nếu gọi route /today hoặc id === 'today'
    const { dateObj } = parseDateParam(todayStr);
    standup = await prisma.dailyStandup.findFirst({
      where: {
        userId,
        sprintId,
        reportDate: dateObj
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });
  }

  if (!standup) {
    return res.status(404).json({
      error: "Không tìm thấy bản ghi báo cáo Daily",
      code: "DAILY_STANDUP_NOT_FOUND"
    });
  }

  // 4. Kiểm tra quyền sở hữu: Phải là chính tác giả (currentUser.id)
  if (standup.userId !== userId) {
    return res.status(403).json({
      error: "Bạn không có quyền chỉnh sửa báo cáo Daily này",
      code: "FORBIDDEN"
    });
  }

  // 5. Kiểm tra ràng buộc Same-Day: report_date phải bằng ngày hiện tại (today)
  const recordDateStr = formatReportDate(standup.reportDate);
  if (recordDateStr !== todayStr) {
    return res.status(403).json({
      error: "Chỉ được phép chỉnh sửa báo cáo Daily trong cùng ngày",
      code: "FORBIDDEN_NOT_SAME_DAY",
      reportDate: recordDateStr,
      today: todayStr
    });
  }

  // 6. Validate chặt chẽ cả 3 trường (như khi tạo mới) + Cờ Đang kẹt + Mood
  const yesterdayWork = (req.body.yesterday_work ?? req.body.yesterdayWork ?? req.body.yesterday ?? '').toString().trim();
  const todayPlan = (req.body.today_plan ?? req.body.todayPlan ?? req.body.today ?? '').toString().trim();
  const blockers = (req.body.blockers ?? '').toString().trim();

  // Tâm trạng / Cảm xúc (Optional: HAPPY, NEUTRAL, EXHAUSTED, ON_FIRE | null)
  let mood = standup.mood ?? null;
  let moodValidationError = null;
  if (req.body.mood !== undefined) {
    const moodCheck = validateMoodInput(req.body.mood);
    if (!moodCheck.valid) {
      moodValidationError = moodCheck.error;
    } else {
      mood = moodCheck.value;
    }
  }

  // Câu hỏi phụ vui nhộn (Optional, AC2)
  const { funPromptQuestion, funPromptAnswer } = normalizeFunPrompt(req.body, {
    funPromptQuestion: standup.funPromptQuestion || null,
    funPromptAnswer: standup.funPromptAnswer || null
  });

  // Xử lý cờ blocked & lý do ngắn blockerNote (AC1, AC2, Rule 3)
  const isBlocked = req.body.blocked !== undefined 
    ? (req.body.blocked === true || req.body.blocked === 'true' || req.body.blocked === 1 || req.body.blocked === '1')
    : standup.blocked;

  const rawBlockerNote = req.body.blocker_note !== undefined ? req.body.blocker_note : req.body.blockerNote;
  let cleanedBlockerNote = null;

  const missingFields = [];
  const fieldErrors = {};

  if (moodValidationError) {
    missingFields.push('mood');
    fieldErrors.mood = moodValidationError;
  }

  if (!yesterdayWork) {
    missingFields.push('yesterday_work');
    fieldErrors.yesterday_work = "Vui lòng nhập công việc đã hoàn thành hôm qua";
  }
  if (!todayPlan) {
    missingFields.push('today_plan');
    fieldErrors.today_plan = "Vui lòng nhập kế hoạch công việc hôm nay";
  }
  if (!blockers) {
    missingFields.push('blockers');
    fieldErrors.blockers = "Vui lòng nhập khó khăn/vướng mắc (hoặc chọn 'Không có')";
  }

  // Conditional Validation (AC2): Nếu bật cờ Đang kẹt (blocked = true), bắt buộc phải có blockerNote
  if (isBlocked) {
    const noteToTrim = (rawBlockerNote !== undefined ? rawBlockerNote : standup.blockerNote ?? '').toString().trim();
    if (!noteToTrim) {
      missingFields.push('blocker_note');
      fieldErrors.blocker_note = "Vui lòng nhập lý do ngắn khi bật trạng thái Đang kẹt";
    } else {
      cleanedBlockerNote = noteToTrim.slice(0, 255);
    }
  } else {
    // Rule 3 (Làm sạch dữ liệu): Nếu tắt cờ (blocked = false), tự động reset blockerNote = null
    cleanedBlockerNote = null;
  }

  if (missingFields.length > 0) {
    return res.status(400).json({
      error: fieldErrors.blocker_note || "Dữ liệu báo cáo Daily không được để trống",
      missingFields,
      details: fieldErrors
    });
  }

  // 7. Cập nhật dữ liệu vào DB (AC1):
  // Ghi đè 3 ô, cập nhật blocked và blockerNote, giữ nguyên createdAt, cập nhật updatedAt = new Date()
  try {
    const updatedStandup = await prisma.dailyStandup.update({
      where: { id: standup.id },
      data: {
        yesterdayWork,
        todayPlan,
        blockers,
        mood,
        funPromptQuestion,
        funPromptAnswer,
        blocked: isBlocked,
        blockerNote: cleanedBlockerNote,
        blockerStatus: isBlocked ? (standup.blockerStatus || 'OPEN') : null,
        blockerResolvedAt: isBlocked ? standup.blockerResolvedAt : null,
        blockerResolvedBy: isBlocked ? standup.blockerResolvedBy : null,
        yesterday: yesterdayWork,
        today: todayPlan,
        updatedAt: new Date()
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } },
        resolver: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });

    return res.status(200).json(updatedStandup);
  } catch (err) {
    console.error("Lỗi khi cập nhật Daily Standup:", err);
    return res.status(500).json({ error: "Lỗi máy chủ khi cập nhật Daily Standup: " + err.message });
  }
}

/**
 * 5. GET /api/sprints/:sprintId/blockers?status=OPEN|CLOSED|ALL
 * Lấy danh sách Blocker trong Sprint ("Ai đang kẹt" - AC1)
 * Sắp xếp: Mới nhất lên đầu (createdAt: 'desc')
 */
async function getSprintBlockersHandler(req, res) {
  const { sprintId } = req.params;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  const check = await checkSprintMembership(userId, sprintId);
  if (check.error) {
    return res.status(check.status).json({ error: check.error });
  }

  const statusQuery = (req.query.status || 'OPEN').toUpperCase();

  const whereClause = {
    sprintId,
    blocked: true
  };

  if (statusQuery === 'OPEN') {
    whereClause.blockerStatus = 'OPEN';
  } else if (statusQuery === 'CLOSED') {
    whereClause.blockerStatus = 'CLOSED';
  }
  // statusQuery === 'ALL' thì không lọc thêm blockerStatus

  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    const blockers = await prisma.dailyStandup.findMany({
      where: whereClause,
      include: {
        user: {
          select: { id: true, fullName: true, email: true, avatar: true }
        },
        resolver: {
          select: { id: true, fullName: true, email: true, avatar: true }
        }
      },
      orderBy: [
        { createdAt: 'desc' }
      ]
    });

    res.json({
      sprintId,
      status: statusQuery,
      total: blockers.length,
      blockers
    });
  } catch (err) {
    console.error("Lỗi lấy danh sách Blocker:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách Blocker" });
  }
}

/**
 * 6. PATCH /api/sprints/:sprintId/blockers/:dailyId/resolve
 * Gỡ / Đóng Blocker ("Đã gỡ" - AC2 & DoD Permission)
 * Phân quyền nghiêm ngặt: Chỉ SM, PO (hoặc ADMIN) mới có quyền gỡ.
 * Bảo toàn dữ liệu gốc: Giữ nguyên Daily, chỉ set blockerStatus = 'CLOSED', ghi nhận resolvedAt và resolvedBy.
 */
async function resolveBlockerHandler(req, res) {
  const { sprintId, dailyId } = req.params;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  // 1. Kiểm tra Sprint và quyền thành viên
  const check = await checkSprintMembership(userId, sprintId);
  if (check.error) {
    return res.status(check.status).json({ error: check.error });
  }

  // 2. DoD Permission Check: Chỉ Scrum Master hoặc Product Owner (hoặc ADMIN)
  const memberRole = (check.memberRole || '').toUpperCase();
  const isPrivileged = ['SCRUM_MASTER', 'SM', 'PRODUCT_OWNER', 'PO', 'ADMIN'].includes(memberRole);

  if (!isPrivileged) {
    return res.status(403).json({
      error: "Chỉ Scrum Master hoặc Product Owner mới có quyền đóng/gỡ Blocker",
      code: "FORBIDDEN_ROLE",
      currentRole: check.memberRole
    });
  }

  // 3. Tìm bản ghi Daily trong Sprint
  const standup = await prisma.dailyStandup.findFirst({
    where: {
      id: dailyId,
      sprintId
    }
  });

  if (!standup) {
    return res.status(404).json({
      error: "Không tìm thấy bản ghi Daily trong Sprint này",
      code: "DAILY_STANDUP_NOT_FOUND"
    });
  }

  if (!standup.blocked) {
    return res.status(400).json({
      error: "Bản ghi Daily này không ở trạng thái bị kẹt (blocked = false)"
    });
  }

  // 4. Cập nhật trạng thái Blocker -> 'CLOSED' (Bảo toàn 100% dữ liệu gốc)
  try {
    const resolved = await prisma.dailyStandup.update({
      where: { id: standup.id },
      data: {
        blockerStatus: 'CLOSED',
        blockerResolvedAt: new Date(),
        blockerResolvedBy: userId
      },
      include: {
        user: {
          select: { id: true, fullName: true, email: true, avatar: true }
        },
        resolver: {
          select: { id: true, fullName: true, email: true, avatar: true }
        }
      }
    });

    res.status(200).json(resolved);
  } catch (err) {
    console.error("Lỗi khi gỡ Blocker:", err);
    res.status(500).json({ error: "Lỗi máy chủ khi gỡ Blocker: " + err.message });
  }
}

// Endpoint xem chi tiết 1 Daily Standup gốc
async function getDailyStandupDetailHandler(req, res) {
  const { id } = req.params;
  try {
    const standup = await prisma.dailyStandup.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } },
        resolver: { select: { id: true, fullName: true, email: true, avatar: true } }
      }
    });
    if (!standup) return res.status(404).json({ error: "Không tìm thấy bản ghi Daily" });
    res.json(standup);
  } catch (err) {
    res.status(500).json({ error: "Lỗi máy chủ" });
  }
}

/**
 * 7. GET /api/projects/:projectId/sprints/:sprintId/daily-digest
 * hoặc GET /api/sprints/:sprintId/daily-digest
 * Trang "Bản tin hôm nay" (Daily Digest / Team Standup Board)
 * - DoD Security Guard: currentUser phải là thành viên hợp lệ của Project (nếu không -> 403 Forbidden)
 * - Params: date (YYYY-MM-DD), onlyBlocked (boolean)
 * - Sắp xếp: user.fullName ASC (AC1)
 * - Summary: { totalMembers, submittedCount, blockedCount }
 */
async function getDailyDigestHandler(req, res) {
  const sprintId = req.params.sprintId;
  const paramProjectId = req.params.projectId;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  // 1. Tìm Sprint kèm cấu hình Project (isMoodAnonymous)
  const sprint = await prisma.sprint.findUnique({
    where: { id: sprintId },
    include: {
      project: { select: { id: true, name: true, isMoodAnonymous: true } }
    }
  });

  if (!sprint) {
    return res.status(404).json({ error: "Không tìm thấy Sprint", code: "SPRINT_NOT_FOUND" });
  }

  const effectiveProjectId = sprint.projectId;

  // Nếu client truyền :projectId trên URL, kiểm tra sprint có thuộc project đó không
  if (paramProjectId && paramProjectId !== effectiveProjectId) {
    return res.status(400).json({
      error: "Sprint này không thuộc dự án được chỉ định",
      code: "PROJECT_SPRINT_MISMATCH"
    });
  }

  // 2. DoD Security Guard: Kiểm tra currentUser phải thuộc project_members của project
  const member = await prisma.projectMember.findFirst({
    where: {
      userId,
      projectId: effectiveProjectId,
      status: 'ACCEPTED'
    }
  });

  let hasAccess = Boolean(member);
  if (!hasAccess) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user && user.role === 'ADMIN') {
      hasAccess = true;
    }
  }

  if (!hasAccess) {
    return res.status(403).json({
      error: "Bạn không có quyền xem báo cáo Daily của dự án này",
      code: "FORBIDDEN_PROJECT_ACCESS"
    });
  }

  // 3. Xử lý tham số ngày (date) và bộ lọc onlyBlocked (AC1, AC2)
  const clientDate = req.query.date;
  const { dateStr, dateObj } = parseDateParam(clientDate);
  const onlyBlocked = req.query.onlyBlocked === 'true' || req.query.onlyBlocked === true || req.query.onlyBlocked === 1 || req.query.onlyBlocked === '1';

  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    // 4. Lấy tổng số thành viên hợp lệ của dự án
    const totalMembers = await prisma.projectMember.count({
      where: {
        projectId: effectiveProjectId,
        status: 'ACCEPTED'
      }
    });

    // 5. Truy vấn toàn bộ Daily trong ngày của Sprint
    const allTodayStandups = await prisma.dailyStandup.findMany({
      where: {
        sprintId: sprint.id,
        reportDate: dateObj
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } },
        resolver: { select: { id: true, fullName: true, email: true, avatar: true } }
      },
      orderBy: [
        { user: { fullName: 'asc' } },
        { createdAt: 'desc' }
      ]
    });

    const submittedCount = allTodayStandups.length;
    const blockedCount = allTodayStandups.filter(s => s.blocked).length;
    const isMoodAnonymous = Boolean(sprint.project?.isMoodAnonymous);

    // Tổng hợp số lượng Mood nhóm trong ngày (luôn ẩn danh khi tổng hợp)
    const moodCounts = { HAPPY: 0, NEUTRAL: 0, EXHAUSTED: 0, ON_FIRE: 0 };
    for (const st of allTodayStandups) {
      const normalized = normalizeMoodForAnalytics(st.mood);
      if (normalized && moodCounts[normalized] !== undefined) {
        moodCounts[normalized] += 1;
      }
    }

    // Lọc theo onlyBlocked nếu được yêu cầu (AC2)
    const targetStandups = onlyBlocked
      ? allTodayStandups.filter(s => s.blocked)
      : allTodayStandups;

    // Chuẩn hóa dữ liệu từng item theo đúng schema yêu cầu của AC1
    // Bảo mật ẩn danh: Nếu project.isMoodAnonymous === true, tuyệt đối ẩn mood trên từng card cá nhân
    const items = targetStandups.map(item => ({
      id: item.id,
      userId: item.userId,
      user: {
        id: item.user?.id || item.userId,
        fullName: item.user?.fullName || item.user?.email || 'Thành viên',
        avatar: item.user?.avatar || null,
        email: item.user?.email || ''
      },
      mood: isMoodAnonymous ? null : normalizeMoodForAnalytics(item.mood),
      funPromptQuestion: item.funPromptQuestion || null,
      funPromptAnswer: item.funPromptAnswer || null,
      yesterdayWork: item.yesterdayWork || item.yesterday || '',
      todayPlan: item.todayPlan || item.today || '',
      blockers: item.blockers || '',
      blocked: Boolean(item.blocked),
      blockerNote: item.blockerNote || null,
      blockerStatus: item.blockerStatus || null,
      blockerResolvedAt: item.blockerResolvedAt || null,
      resolver: item.resolver ? {
        id: item.resolver.id,
        fullName: item.resolver.fullName || item.resolver.email,
        avatar: item.resolver.avatar || null
      } : null,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      reportDate: formatReportDate(item.reportDate)
    }));

    return res.json({
      projectId: effectiveProjectId,
      sprintId: sprint.id,
      sprintName: sprint.name,
      date: dateStr,
      onlyBlocked,
      isMoodAnonymous,
      summary: {
        totalMembers,
        submittedCount,
        blockedCount,
        moodCounts
      },
      items
    });
  } catch (err) {
    console.error("Lỗi lấy Daily Digest:", err);
    return res.status(500).json({ error: "Lỗi máy chủ khi lấy Bản tin Daily" });
  }
}

/**
 * 8. GET /api/projects/:projectId/sprints/:sprintId/weekly-mood?weekStart=YYYY-MM-DD
 * hoặc GET /api/sprints/:sprintId/weekly-mood?weekStart=YYYY-MM-DD
 * Lấy dữ liệu biểu đồ tổng hợp "Mood tuần" trong Sprint (AC2, DoD)
 * - Quy tắc ẩn danh nghiêm ngặt:
 *   + Nếu project.isMoodAnonymous === true: Tuyệt đối KHÔNG trả về userId, fullName, avatar hay voters
 *   + Nếu project.isMoodAnonymous === false: Trả kèm voters cho từng emoji
 */
async function getWeeklyMoodHandler(req, res) {
  const sprintId = req.params.sprintId;
  const paramProjectId = req.params.projectId;
  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ error: "Chưa xác thực người dùng" });
  }

  // 1. Tìm Sprint kèm cấu hình Project
  const sprint = await prisma.sprint.findUnique({
    where: { id: sprintId },
    include: {
      project: { select: { id: true, name: true, isMoodAnonymous: true } }
    }
  });

  if (!sprint) {
    return res.status(404).json({ error: "Không tìm thấy Sprint", code: "SPRINT_NOT_FOUND" });
  }

  const effectiveProjectId = sprint.projectId;
  if (paramProjectId && paramProjectId !== effectiveProjectId) {
    return res.status(400).json({
      error: "Sprint này không thuộc dự án được chỉ định",
      code: "PROJECT_SPRINT_MISMATCH"
    });
  }

  // 2. Security Guard: Chỉ thành viên hợp lệ của Project (hoặc Admin) mới được xem
  const member = await prisma.projectMember.findFirst({
    where: {
      userId,
      projectId: effectiveProjectId,
      status: 'ACCEPTED'
    }
  });

  let hasAccess = Boolean(member);
  if (!hasAccess) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user && user.role === 'ADMIN') {
      hasAccess = true;
    }
  }

  if (!hasAccess) {
    return res.status(403).json({
      error: "Bạn không có quyền xem thống kê Mood của dự án này",
      code: "FORBIDDEN_PROJECT_ACCESS"
    });
  }

  // 3. Xác định tuần 7 ngày (Thứ 2 -> Chủ nhật hoặc bắt đầu từ weekStart)
  const todayStr = getLocalDateString();
  const sprintStartStr = sprint.startDate ? formatReportDate(sprint.startDate) : null;
  const sprintEndStr = sprint.endDate ? formatReportDate(sprint.endDate) : null;

  let weekStartStr = null;
  const rawWeekStart = req.query.weekStart;
  if (rawWeekStart && typeof rawWeekStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawWeekStart.trim())) {
    weekStartStr = rawWeekStart.trim();
  } else {
    let refDateStr = todayStr;
    if (sprintStartStr && sprintEndStr) {
      if (todayStr < sprintStartStr) refDateStr = sprintStartStr;
      else if (todayStr > sprintEndStr) refDateStr = sprintEndStr;
    }
    weekStartStr = getMondayOfWeek(refDateStr);
  }

  const weekDates = Array.from({ length: 7 }, (_, idx) => addDaysToDateStr(weekStartStr, idx));
  const weekEndStr = weekDates[6];
  const startDateObj = new Date(`${weekStartStr}T00:00:00.000Z`);
  const endDateObj = new Date(`${weekEndStr}T00:00:00.000Z`);
  const isMoodAnonymous = Boolean(sprint.project?.isMoodAnonymous);

  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    // 4. Truy vấn bản ghi Daily có mood trong khoảng 7 ngày (Không select user nếu đang bật ẩn danh)
    const records = await prisma.dailyStandup.findMany({
      where: {
        sprintId: sprint.id,
        reportDate: {
          gte: startDateObj,
          lte: endDateObj
        },
        mood: {
          not: null
        }
      },
      select: isMoodAnonymous
        ? {
            id: true,
            reportDate: true,
            mood: true
          }
        : {
            id: true,
            reportDate: true,
            mood: true,
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                avatar: true
              }
            }
          },
      orderBy: { reportDate: 'asc' }
    });

    // 5. Khởi tạo bucket cho từng ngày
    const dayMap = {};
    for (const dStr of weekDates) {
      const bucket = {
        date: dStr,
        counts: { HAPPY: 0, NEUTRAL: 0, EXHAUSTED: 0, ON_FIRE: 0 }
      };
      if (!isMoodAnonymous) {
        bucket.voters = { HAPPY: [], NEUTRAL: [], EXHAUSTED: [], ON_FIRE: [] };
      }
      dayMap[dStr] = bucket;
    }

    const totals = { HAPPY: 0, NEUTRAL: 0, EXHAUSTED: 0, ON_FIRE: 0 };

    for (const rec of records) {
      const dStr = formatReportDate(rec.reportDate);
      const moodKey = normalizeMoodForAnalytics(rec.mood);
      if (!moodKey || !dayMap[dStr]) continue;

      dayMap[dStr].counts[moodKey] += 1;
      totals[moodKey] += 1;

      if (!isMoodAnonymous && rec.user) {
        dayMap[dStr].voters[moodKey].push({
          id: rec.user.id,
          fullName: rec.user.fullName || rec.user.email || 'Thành viên',
          avatar: rec.user.avatar || null
        });
      }
    }

    return res.json({
      projectId: effectiveProjectId,
      sprintId: sprint.id,
      sprintName: sprint.name,
      sprintStartDate: sprintStartStr,
      sprintEndDate: sprintEndStr,
      weekStart: weekStartStr,
      weekEnd: weekEndStr,
      isMoodAnonymous,
      totals,
      days: weekDates.map(d => dayMap[d])
    });
  } catch (err) {
    console.error("Lỗi lấy Weekly Mood Analytics:", err);
    return res.status(500).json({ error: "Lỗi máy chủ khi lấy thống kê Mood tuần" });
  }
}

// Đăng ký các endpoints cho Sprint Daily Standup
router.post('/:sprintId/daily-standups', postDailyStandupHandler);
router.get('/:sprintId/daily-standups', getDailyStandupsHandler);
router.get('/:sprintId/daily-standups/me/today', getMyTodayStandupHandler);
router.get('/:sprintId/daily-standups/today', getMyTodayStandupHandler);
router.put('/:sprintId/daily-standups/today', updateDailyStandupHandler);
router.patch('/:sprintId/daily-standups/today', updateDailyStandupHandler);
router.put('/:sprintId/daily-standups/:id', updateDailyStandupHandler);
router.patch('/:sprintId/daily-standups/:id', updateDailyStandupHandler);

// Đăng ký endpoints "Bản tin hôm nay" (Daily Digest)
router.get('/projects/:projectId/sprints/:sprintId/daily-digest', getDailyDigestHandler);
router.get('/:projectId/sprints/:sprintId/daily-digest', getDailyDigestHandler);
router.get('/:sprintId/daily-digest', getDailyDigestHandler);

// Đăng ký endpoints "Mood tuần" (Weekly Mood Analytics)
router.get('/projects/:projectId/sprints/:sprintId/weekly-mood', getWeeklyMoodHandler);
router.get('/:projectId/sprints/:sprintId/weekly-mood', getWeeklyMoodHandler);
router.get('/:sprintId/weekly-mood', getWeeklyMoodHandler);

// Đăng ký endpoints Blocker Management ("Ai đang kẹt" & "Đã gỡ")
router.get('/:sprintId/blockers', getSprintBlockersHandler);
router.patch('/:sprintId/blockers/:dailyId/resolve', resolveBlockerHandler);
router.put('/:sprintId/blockers/:dailyId/resolve', resolveBlockerHandler);

// Endpoint xem chi tiết Daily
router.get('/daily-standups/:id', getDailyStandupDetailHandler);
router.get('/:sprintId/daily-standups/:id', getDailyStandupDetailHandler);
router.patch('/:sprintId/daily-standups/:id', updateDailyStandupHandler);

// ============================================================
// HỖ TRỢ ROUTE TƯƠNG THÍCH NGƯỢC VỚI PROJECT STANDUP CŨ
// ============================================================

router.post('/project/:projectId', async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user?.userId;

  // Tìm Sprint đang ACTIVE của project
  const activeSprint = await prisma.sprint.findFirst({
    where: { projectId, status: 'ACTIVE' }
  });

  if (!activeSprint) {
    return res.status(400).json({ error: "Dự án hiện chưa có Sprint nào đang hoạt động (ACTIVE)!" });
  }

  req.params.sprintId = activeSprint.id;
  return postDailyStandupHandler(req, res);
});

router.get('/project/:projectId', async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user?.userId;
  try {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { isMoodAnonymous: true }
    });
    const isMoodAnonymous = Boolean(project?.isMoodAnonymous);

    const standups = await prisma.dailyStandup.findMany({
      where: {
        OR: [
          { projectId },
          { sprint: { projectId } }
        ]
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, avatar: true } }
      },
      orderBy: [
        { blocked: 'desc' },
        { createdAt: 'desc' }
      ]
    });

    const sanitized = isMoodAnonymous
      ? standups.map(s => ({ ...s, mood: s.userId === userId ? s.mood : null }))
      : standups;

    res.json(sanitized);
  } catch (err) {
    res.status(500).json({ error: "Lỗi server khi lấy danh sách Stand-up" });
  }
});

router.get('/project/:projectId/me/today', async (req, res) => {
  const { projectId } = req.params;
  const userId = req.user?.userId;
  const { dateObj } = parseDateParam();

  try {
    const standup = await prisma.dailyStandup.findFirst({
      where: {
        userId,
        OR: [
          { projectId },
          { sprint: { projectId } }
        ],
        reportDate: dateObj
      }
    });

    res.json({ submitted: !!standup, standup });
  } catch (err) {
    res.status(500).json({ error: "Lỗi server" });
  }
});

module.exports = router;
