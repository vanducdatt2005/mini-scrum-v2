const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const { persistPokerRoundVotes, parseNumericVote } = require("./services/pokerLeaderboardService");

let io = null;

function initSocket(server, prisma) {
  io = new Server(server, {
    cors: {
      origin: function (origin, callback) {
        if (!origin) return callback(null, true);
        const allowedOrigins = [
          'http://localhost:5173',
          'http://localhost:3000',
          process.env.FRONTEND_URL,
        ].filter(Boolean);
        if (allowedOrigins.includes(origin) || origin.endsWith('.vercel.app')) {
          return callback(null, true);
        }
        callback(new Error('Not allowed by CORS'));
      },
      methods: ["GET", "POST", "PATCH", "DELETE", "PUT", "OPTIONS"],
      credentials: true
    }
  });

  // Middleware xác thực token WebSocket trong handshake (AC2)
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(" ")[1];
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || "mini_scrum_secret");
        socket.user = decoded; // { userId, email, role }
        console.log(`Socket authenticated for user ${decoded.userId} (${decoded.email})`);
        // Fetch project memberships for the authenticated user
        try {
          const memberships = await prisma.projectMember.findMany({
            where: { userId: decoded.userId },
            select: { projectId: true },
          });
          socket.user.projectIds = memberships.map(m => m.projectId);
        } catch (pmErr) {
          console.error('Failed to fetch project memberships:', pmErr);
        }
      } catch (err) {
        console.warn(`Socket auth error: ${err.name} - ${err.message}`);
        if (err.name === "TokenExpiredError") {
          return next(new Error("TOKEN_EXPIRED"));
        }
        return next(new Error("AUTHENTICATION_FAILED"));
      }
    }
    next();
  });

  io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id} (User: ${socket.user?.userId || 'guest'})`);

    // Tự động join personal room nếu đã xác thực thành công qua handshake
    if (socket.user?.userId) {
      // Join personal notification room
      socket.join(`user_${socket.user.userId}`);
      console.log(`Socket ${socket.id} auto-joined personal room: user_${socket.user.userId}`);
      // Auto‑join all project rooms the user belongs to
      if (Array.isArray(socket.user.projectIds)) {
        socket.user.projectIds.forEach((pid) => {
          const pIdStr = String(pid).trim();
          const rawId = pIdStr.startsWith('project_') ? pIdStr.slice(8) : pIdStr;
          const room = `project_${rawId}`;
          socket.join(room);
          socket.join(rawId);
          if (pIdStr !== rawId) socket.join(pIdStr);
          console.log(`Socket ${socket.id} auto‑joined project room: ${room}`);
        });
      }
    }

    // Tự động Rejoin danh sách Room khi kết nối lại (AC2)
    socket.on("rejoinRooms", ({ projectIds, userId } = {}, callback) => {
      const rejoinedProjects = [];
      if (Array.isArray(projectIds)) {
        projectIds.forEach((pId) => {
          if (pId) {
            const room = `project_${pId}`;
            socket.join(room);
            rejoinedProjects.push(pId);
            console.log(`Socket ${socket.id} rejoined project room: ${room}`);
          }
        });
      }
      const targetUserId = userId || socket.user?.userId;
      if (targetUserId) {
        socket.join(`user_${targetUserId}`);
        console.log(`Socket ${socket.id} rejoined personal room: user_${targetUserId}`);
      }
      if (typeof callback === "function") {
        callback({ status: "ok", rejoinedProjects, userId: targetUserId });
      }
    });

    // Project & User room handlers
    socket.on("joinProject", (projectId, callback) => {
      const pIdStr = String(projectId || '').trim();
      const rawId = pIdStr.startsWith('project_') ? pIdStr.slice(8) : pIdStr;
      const isMember = Boolean(
        rawId &&
        Array.isArray(socket.user?.projectIds) &&
        (socket.user.projectIds.includes(rawId) || socket.user.projectIds.includes(pIdStr))
      );

      if (isMember) {
        const room = `project_${rawId}`;
        socket.join(room);
        socket.join(rawId);
        console.log(`Socket ${socket.id} joined project room: ${room}`);
        socket.emit('joined', { room, projectId: rawId });
        if (typeof callback === 'function') callback({ status: 'ok', room });
      } else {
        console.warn(`Unauthorized join attempt by user ${socket.user?.userId} to project ${projectId}`);
        const errPayload = { code: 'UNAUTHORIZED_PROJECT', message: 'You are not a member of this project.' };
        socket.emit('error', errPayload);
        if (typeof callback === 'function') callback({ status: 'error', ...errPayload });
      }
    });

    socket.on("leaveProject", (projectId, callback) => {
      if (projectId) {
        const pIdStr = String(projectId).trim();
        const rawId = pIdStr.startsWith('project_') ? pIdStr.slice(8) : pIdStr;
        socket.leave(pIdStr);
        socket.leave(rawId);
        socket.leave(`project_${rawId}`);
        socket.leave(`project_${pIdStr}`);
        console.log(`Socket ${socket.id} left project room: ${pIdStr}`);
        if (typeof callback === 'function') callback({ status: 'ok' });
      }
    });

    socket.on("listMyRooms", (data, callback) => {
      const rooms = Array.from(socket.rooms);
      if (typeof callback === 'function') {
        callback(rooms);
      } else {
        socket.emit('myRooms', rooms);
      }
    });

    // US-063: Socket event for State Reconciliation (AC2)
    socket.on("reconcileBoardState", async ({ projectId, lastSyncTimestamp } = {}, callback) => {
      try {
        const cleanId = String(projectId || '').replace(/^project_/, '');
        if (!cleanId) {
          if (typeof callback === 'function') callback({ status: 'error', error: 'Missing projectId' });
          return;
        }

        const isMember = Array.isArray(socket.user?.projectIds) && socket.user.projectIds.includes(cleanId);
        if (!isMember) {
          if (typeof callback === 'function') callback({ status: 'error', error: 'UNAUTHORIZED_PROJECT' });
          return;
        }

        const activeSprint = await prisma.sprint.findFirst({
          where: { projectId: cleanId, status: 'ACTIVE' }
        });

        const stories = await prisma.userStory.findMany({
          where: {
            projectId: cleanId,
            ...(activeSprint ? { sprintId: activeSprint.id } : {})
          },
          include: {
            tasks: {
              include: {
                assignee: {
                  select: { id: true, fullName: true, email: true, avatar: true }
                }
              }
            },
            assignee: {
              select: { id: true, fullName: true, email: true, avatar: true }
            }
          },
          orderBy: { order: 'asc' }
        });

        const serverTimestamp = Date.now();
        console.log(`Reconciled board state for project ${cleanId}: ${stories.length} stories`);
        
        if (typeof callback === 'function') {
          callback({
            status: 'ok',
            serverTimestamp,
            projectId: cleanId,
            activeSprint,
            stories
          });
        }
      } catch (err) {
        console.error('Error reconciling board state:', err);
        if (typeof callback === 'function') {
          callback({ status: 'error', error: err.message });
        }
      }
    });

    socket.on("joinUser", (userId) => {
      if (userId) {
        socket.join(`user_${userId}`);
        console.log(`Socket ${socket.id} joined personal room: user_${userId}`);
      }
    });

    socket.on("leaveUser", (userId) => {
      if (userId) {
        socket.leave(`user_${userId}`);
        console.log(`Socket ${socket.id} left personal room: user_${userId}`);
      }
    });

    // Room handlers cho Story & Task Comments (Realtime Discussion - AC4)
    const handleJoinStory = (storyId) => {
      if (storyId) {
        socket.join(`story_${storyId}`);
        console.log(`Socket ${socket.id} joined story room: story_${storyId}`);
      }
    };
    const handleLeaveStory = (storyId) => {
      if (storyId) {
        socket.leave(`story_${storyId}`);
        console.log(`Socket ${socket.id} left story room: story_${storyId}`);
      }
    };
    const handleJoinTask = (taskId) => {
      if (taskId) {
        socket.join(`task_${taskId}`);
        console.log(`Socket ${socket.id} joined task room: task_${taskId}`);
      }
    };
    const handleLeaveTask = (taskId) => {
      if (taskId) {
        socket.leave(`task_${taskId}`);
        console.log(`Socket ${socket.id} left task room: task_${taskId}`);
      }
    };

    socket.on("joinStory", handleJoinStory);
    socket.on("JOIN_STORY_ROOM", handleJoinStory);
    socket.on("leaveStory", handleLeaveStory);
    socket.on("LEAVE_STORY_ROOM", handleLeaveStory);

    socket.on("joinTask", handleJoinTask);
    socket.on("JOIN_TASK_ROOM", handleJoinTask);
    socket.on("leaveTask", handleLeaveTask);
    socket.on("LEAVE_TASK_ROOM", handleLeaveTask);


    // =========================================================================
    // PLANNING POKER WEBSOCKET REALTIME (US-033)
    // =========================================================================
    socket.on("poker:join", ({ roomCode, user }) => {
      if (!roomCode || !user) return;
      const cleanCode = String(roomCode).toUpperCase().trim();
      const roomChannel = `poker_${cleanCode}`;
      socket.join(roomChannel);
      socket.pokerRoomCode = cleanCode;
      socket.pokerUser = user;

      console.log(`Socket ${socket.id} (User: ${user.fullName || user.id}) joined poker room: ${cleanCode}`);

      // Khởi tạo state phòng nếu chưa có
      if (!global.pokerRoomsState) {
        global.pokerRoomsState = new Map();
      }
      if (!global.pokerRoomsState.has(cleanCode)) {
        global.pokerRoomsState.set(cleanCode, {
          members: new Map(),
          isRevealed: false,
          consensusStreak: 0,
          consensusCount: 0,
          messages: []
        });
      }

      const roomState = global.pokerRoomsState.get(cleanCode);
      if (!roomState.messages) {
        roomState.messages = [];
      }
      if (roomState.consensusStreak === undefined) roomState.consensusStreak = 0;
      if (roomState.consensusCount === undefined) roomState.consensusCount = 0;

      // Kiểm tra xem user này đã có trong phòng chưa (tránh trùng socket hoặc lưu giữ vote nếu F5/reload)
      let previousVote = null;
      let previousHasVoted = false;
      for (const [sId, m] of roomState.members.entries()) {
        if (m.userId === user.id) {
          previousVote = m.vote;
          previousHasVoted = m.hasVoted;
          roomState.members.delete(sId);
        }
      }

      roomState.members.set(socket.id, {
        socketId: socket.id,
        userId: user.id,
        fullName: user.fullName || user.email || 'Thành viên',
        avatar: user.avatar || null,
        vote: previousVote,
        hasVoted: previousHasVoted
      });

      // Nếu người dùng đã từng vote trước đó, gửi riêng lại cho socket của họ
      if (previousHasVoted && previousVote !== null) {
        socket.emit("poker:yourVote", { vote: previousVote });
      }

      // Phát lại danh sách thành viên hiện tại cho tất cả mọi người trong phòng
      const membersList = Array.from(roomState.members.values()).map(m => ({
        userId: m.userId,
        fullName: m.fullName,
        avatar: m.avatar,
        hasVoted: m.hasVoted,
        vote: roomState.isRevealed ? m.vote : null
      }));

      io.to(roomChannel).emit("poker:stateUpdate", {
        roomCode: cleanCode,
        members: membersList,
        isRevealed: roomState.isRevealed,
        consensusStreak: roomState.consensusStreak || 0,
        consensusCount: roomState.consensusCount || 0
      });

      // Gửi lịch sử thảo luận chat cho thành viên vừa vào phòng
      socket.emit("poker:chatHistory", {
        messages: roomState.messages || []
      });
    });

    socket.on("poker:vote", ({ roomCode, vote }) => {
      if (!roomCode) return;
      const cleanCode = String(roomCode).toUpperCase().trim();
      const roomChannel = `poker_${cleanCode}`;

      if (global.pokerRoomsState && global.pokerRoomsState.has(cleanCode)) {
        const roomState = global.pokerRoomsState.get(cleanCode);
        const member = roomState.members.get(socket.id);
        if (member) {
          // AC2: Cho phép chọn hoặc đổi lá trước khi Reveal
          if (!roomState.isRevealed) {
            member.vote = vote;
            member.hasVoted = vote !== null && vote !== undefined;
            // Gửi xác nhận riêng cho socket của chính người đó
            socket.emit("poker:yourVote", { vote: member.vote });
          }
        }

        // AC1: Ẩn lá bài với người khác (vote: null) khi chưa Reveal; người khác CHỈ thấy hasVoted
        const membersList = Array.from(roomState.members.values()).map(m => ({
          userId: m.userId,
          fullName: m.fullName,
          avatar: m.avatar,
          hasVoted: m.hasVoted,
          vote: roomState.isRevealed ? m.vote : null
        }));

        io.to(roomChannel).emit("poker:stateUpdate", {
          roomCode: cleanCode,
          members: membersList,
          isRevealed: roomState.isRevealed,
          consensusStreak: roomState.consensusStreak || 0,
          consensusCount: roomState.consensusCount || 0
        });
      }
    });

    socket.on("poker:reveal", ({ roomCode }) => {
      if (!roomCode) return;
      const cleanCode = String(roomCode).toUpperCase().trim();
      const roomChannel = `poker_${cleanCode}`;

      if (global.pokerRoomsState && global.pokerRoomsState.has(cleanCode)) {
        const roomState = global.pokerRoomsState.get(cleanCode);

        // AC2: Chặn lật bài khi chưa có lượt vote nào
        const votedMembers = Array.from(roomState.members.values()).filter(m => m.hasVoted && m.vote !== null && m.vote !== undefined);
        if (votedMembers.length === 0) {
          socket.emit("poker:error", {
            code: "NO_VOTES",
            message: "Chưa có ai vote! Không thể lật bài khi chưa có lượt vote nào."
          });
          return;
        }

        roomState.isRevealed = true;

        // US-039 AC1 & AC2: Kiểm tra đồng thuận (mọi lá số giống nhau, bỏ lá đặc biệt)
        const numericVotes = votedMembers
          .map(m => parseNumericVote(m.vote))
          .filter(v => v !== null);

        const isConsensus = numericVotes.length > 0 && Math.max(...numericVotes) === Math.min(...numericVotes);

        if (isConsensus) {
          roomState.consensusStreak = (roomState.consensusStreak || 0) + 1;
          roomState.consensusCount = (roomState.consensusCount || 0) + 1;
        } else if (numericVotes.length > 0) {
          roomState.consensusStreak = 0;
        }

        const membersList = Array.from(roomState.members.values()).map(m => ({
          userId: m.userId,
          fullName: m.fullName,
          avatar: m.avatar,
          hasVoted: m.hasVoted,
          vote: m.vote
        }));

        // US-040: Lưu lại kết quả vote của vòng vừa lật để phục vụ Hall of Estimate theo Sprint
        persistPokerRoundVotes(prisma, cleanCode, membersList).catch((err) => {
          console.warn('Lưu PokerVote khi reveal thất bại:', err.message);
        });

        io.to(roomChannel).emit("poker:stateUpdate", {
          roomCode: cleanCode,
          members: membersList,
          isRevealed: true,
          isConsensus,
          consensusStreak: roomState.consensusStreak || 0,
          consensusCount: roomState.consensusCount || 0
        });

        // US-039 AC1: Bắn sự kiện consensus cho client kích hoạt confetti 2s
        if (isConsensus) {
          io.to(roomChannel).emit("poker:consensus", {
            point: numericVotes[0],
            streak: roomState.consensusStreak,
            count: roomState.consensusCount
          });
        }

        // Thông báo hệ thống: Đã lật bài
        const sysMsg = {
          id: `sys_${Date.now()}_reveal`,
          isSystem: true,
          content: isConsensus
            ? `🎉 Cả phòng đạt ĐỒNG THUẬN ${numericVotes[0]} SP! (+1 Đồng thuận 🔥 Chuỗi: ${roomState.consensusStreak})`
            : "👀 Các lá bài đã được lật! Mời các thành viên cùng thảo luận kết quả.",
          createdAt: new Date().toISOString()
        };
        if (!roomState.messages) roomState.messages = [];
        roomState.messages.push(sysMsg);
        io.to(roomChannel).emit("poker:newMessage", sysMsg);
      }
    });

    socket.on("poker:reset", ({ roomCode }) => {
      if (!roomCode) return;
      const cleanCode = String(roomCode).toUpperCase().trim();
      const roomChannel = `poker_${cleanCode}`;

      if (global.pokerRoomsState && global.pokerRoomsState.has(cleanCode)) {
        const roomState = global.pokerRoomsState.get(cleanCode);
        roomState.isRevealed = false;
        roomState.members.forEach(m => {
          m.vote = null;
          m.hasVoted = false;
        });

        const membersList = Array.from(roomState.members.values()).map(m => ({
          userId: m.userId,
          fullName: m.fullName,
          avatar: m.avatar,
          hasVoted: false,
          vote: null
        }));

        io.to(roomChannel).emit("poker:stateUpdate", {
          roomCode: cleanCode,
          members: membersList,
          isRevealed: false,
          consensusStreak: roomState.consensusStreak || 0,
          consensusCount: roomState.consensusCount || 0
        });
        io.to(roomChannel).emit("poker:yourVote", { vote: null });

        // Thông báo hệ thống: Vòng mới
        const sysMsg = {
          id: `sys_${Date.now()}_reset`,
          isSystem: true,
          content: "🔄 Vòng đánh giá mới đã bắt đầu.",
          createdAt: new Date().toISOString()
        };
        if (!roomState.messages) roomState.messages = [];
        roomState.messages.push(sysMsg);
        io.to(roomChannel).emit("poker:newMessage", sysMsg);
      }
    });

    // =========================================================================
    // CHAT THẢO LUẬN REALTIME TRONG PHÒNG POKER
    // =========================================================================
    socket.on("poker:sendMessage", ({ roomCode, content, sender, tag }) => {
      if (!roomCode || !content || !content.trim()) return;
      const cleanCode = String(roomCode).toUpperCase().trim();
      const roomChannel = `poker_${cleanCode}`;

      if (global.pokerRoomsState && global.pokerRoomsState.has(cleanCode)) {
        const roomState = global.pokerRoomsState.get(cleanCode);
        if (!roomState.messages) roomState.messages = [];

        const member = roomState.members.get(socket.id);
        const user = sender || socket.pokerUser || (member ? {
          id: member.userId,
          fullName: member.fullName,
          avatar: member.avatar
        } : null);

        const newMsg = {
          id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          userId: user?.id || socket.id,
          fullName: user?.fullName || member?.fullName || 'Thành viên',
          avatar: user?.avatar || member?.avatar || null,
          content: content.trim(),
          tag: tag || null, // Ví dụ: 'Cao nhất', 'Thấp nhất', 'Rủi ro', 'Đơn giản'...
          vote: (roomState.isRevealed && member) ? member.vote : null,
          createdAt: new Date().toISOString()
        };

        roomState.messages.push(newMsg);
        if (roomState.messages.length > 100) {
          roomState.messages.shift();
        }

        io.to(roomChannel).emit("poker:newMessage", newMsg);
      }
    });

    socket.on("poker:leave", ({ roomCode }) => {
      if (!roomCode) return;
      const cleanCode = String(roomCode).toUpperCase().trim();
      const roomChannel = `poker_${cleanCode}`;
      socket.leave(roomChannel);

      if (global.pokerRoomsState && global.pokerRoomsState.has(cleanCode)) {
        const roomState = global.pokerRoomsState.get(cleanCode);
        roomState.members.delete(socket.id);

        const membersList = Array.from(roomState.members.values()).map(m => ({
          userId: m.userId,
          fullName: m.fullName,
          avatar: m.avatar,
          hasVoted: m.hasVoted,
          vote: roomState.isRevealed ? m.vote : null
        }));

        io.to(roomChannel).emit("poker:stateUpdate", {
          roomCode: cleanCode,
          members: membersList,
          isRevealed: roomState.isRevealed,
          consensusStreak: roomState.consensusStreak || 0,
          consensusCount: roomState.consensusCount || 0
        });
      }
    });

    socket.on("disconnect", (reason) => {
      console.log(`Socket disconnected: ${socket.id}, reason: ${reason}`);
      if (socket.pokerRoomCode && global.pokerRoomsState && global.pokerRoomsState.has(socket.pokerRoomCode)) {
        const roomState = global.pokerRoomsState.get(socket.pokerRoomCode);
        roomState.members.delete(socket.id);
        const membersList = Array.from(roomState.members.values()).map(m => ({
          userId: m.userId,
          fullName: m.fullName,
          avatar: m.avatar,
          hasVoted: m.hasVoted,
          vote: roomState.isRevealed ? m.vote : null
        }));
        io.to(`poker_${socket.pokerRoomCode}`).emit("poker:stateUpdate", {
          roomCode: socket.pokerRoomCode,
          members: membersList,
          isRevealed: roomState.isRevealed,
          consensusStreak: roomState.consensusStreak || 0,
          consensusCount: roomState.consensusCount || 0
        });
      }
    });
  });

  // Prisma Middleware to capture mutations and auto-emit
  prisma.$use(async (params, next) => {
    const result = await next(params);
    const targetModels = ["UserStory", "Task", "Comment"];
    const targetActions = ["create", "update", "delete", "updateMany", "deleteMany"];

    if (targetModels.includes(params.model) && targetActions.includes(params.action)) {
      try {
        let projectId = null;

        if (params.model === "UserStory") {
          if (["create", "update", "delete"].includes(params.action)) {
            projectId = result?.projectId;
          } else if (["updateMany", "deleteMany"].includes(params.action)) {
            projectId = params.args?.where?.projectId;
            if (!projectId && params.args?.where?.id?.in && params.args.where.id.in.length > 0) {
              const firstId = params.args.where.id.in[0];
              const story = await prisma.userStory.findUnique({
                where: { id: firstId },
                select: { projectId: true }
              });
              projectId = story?.projectId;
            }
          }
        } else if (params.model === "Task") {
          let storyId = null;
          if (["create", "update", "delete"].includes(params.action)) {
            storyId = result?.storyId;
          }
          if (storyId) {
            const story = await prisma.userStory.findUnique({
              where: { id: storyId },
              select: { projectId: true }
            });
            projectId = story?.projectId;
          }
        } else if (params.model === "Comment") {
          const comment = result || (params.args?.where?.id ? await prisma.comment.findUnique({ where: { id: params.args.where.id } }) : null);
          if (comment) {
            if (comment.userStoryId) {
              const story = await prisma.userStory.findUnique({ where: { id: comment.userStoryId }, select: { projectId: true } });
              projectId = story?.projectId;
            } else if (comment.taskId) {
              const task = await prisma.task.findUnique({ where: { id: comment.taskId }, include: { userStory: { select: { projectId: true } } } });
              projectId = task?.userStory?.projectId;
            }
          }
        }

        if (projectId && io) {
          let eventName = "userStory:changed";
          if (params.model === "Task") eventName = "task:changed";
          if (params.model === "Comment") eventName = "comment:changed";

          let eventData = result;
          // US-062: Đảm bảo dữ liệu phát qua WebSocket luôn kèm thông tin đầy đủ của Assignee
          if (params.model === "Task" && ["create", "update"].includes(params.action) && result?.id && !result?.assignee) {
            try {
              const fullTask = await prisma.task.findUnique({
                where: { id: result.id },
                include: {
                  assignee: { select: { id: true, fullName: true, email: true, avatar: true } }
                }
              });
              if (fullTask) eventData = fullTask;
            } catch (e) {
              console.error("Lỗi fetch full task assignee:", e);
            }
          } else if (params.model === "UserStory" && ["create", "update"].includes(params.action) && result?.id && !result?.assignee) {
            try {
              const fullStory = await prisma.userStory.findUnique({
                where: { id: result.id },
                include: {
                  assignee: { select: { id: true, fullName: true, email: true, avatar: true } },
                  tasks: {
                    include: {
                      assignee: { select: { id: true, fullName: true, email: true, avatar: true } }
                    }
                  },
                  comments: { select: { id: true } }
                }
              });
              if (fullStory) eventData = fullStory;
            } catch (e) {
              console.error("Lỗi fetch full story assignee:", e);
            }
          }

          const eventId = `evt_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
          const entityId = result?.id || result?.userStoryId || result?.taskId || null;
          io.to(projectId).to(`project_${projectId}`).emit(eventName, {
            eventId,
            action: params.action,
            projectId,
            model: params.model,
            entityId,
            data: eventData || null,
            timestamp: Date.now()
          });
          console.log(`Emitted ${eventName} [${params.action}] to room ${projectId}`);

          // Emit trực tiếp vào room cụ thể của Story hoặc Task khi có comment
          if (params.model === "Comment" && result) {
            const commentPayload = {
              action: params.action,
              entityType: result.userStoryId ? "story" : "task",
              entityId: result.userStoryId || result.taskId,
              projectId,
              comment: result
            };
            if (result.userStoryId) {
              io.to(`story_${result.userStoryId}`).emit("comment:new", commentPayload);
            }
            if (result.taskId) {
              io.to(`task_${result.taskId}`).emit("comment:new", commentPayload);
            }
          }

          // --- US-029: In-app Notification (chỉ áp dụng cho Task và UserStory, không gửi thông báo rác cho Comment) ---
          if (["create", "update", "delete"].includes(params.action) && params.model === "UserStory") {
            const title = result?.title || "Một tác vụ";
            const type = params.model === "Task" ? "TASK_CHANGED" : "STORY_CHANGED";
            const actionText = params.action === "create" ? "được tạo mới" : params.action === "update" ? "đã được cập nhật" : "đã bị xóa";
            const message = `${params.model === "Task" ? "Task" : "Story"} "${title}" ${actionText}`;
            const link = params.model === "Task" ? `/projects/${projectId}/board` : `/projects/${projectId}/backlog`;

            try {
              const members = await prisma.projectMember.findMany({
                where: { projectId, status: "ACCEPTED" }
              });

              for (const member of members) {
                // Không có senderId trong middleware params, nên có thể bỏ trống (System)
                const notif = await prisma.notification.create({
                  data: {
                    userId: member.userId,
                    content: message,
                    type: type,
                    taskTitle: title,
                    link: link
                  }
                });
                io.to(`user_${member.userId}`).emit("notification:new", notif);
              }
            } catch (err) {
              console.error("Lỗi khi tạo Notification:", err);
            }
          }
        }
      } catch (err) {
        console.error("Socket emit error:", err);
      }
    }
    return result;
  });

  return io;
}

function getIO() {
  return io;
}

module.exports = { initSocket, getIO };
