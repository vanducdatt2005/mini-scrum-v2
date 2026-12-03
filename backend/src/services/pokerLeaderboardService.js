/**
 * pokerLeaderboardService.js
 * ---------------------------------------------------------------------------
 * Dịch vụ xử lý dữ liệu và tính toán Bảng xếp hạng vui Planning Poker ("Hall of Estimate")
 * theo từng Sprint (US40).
 *
 * - AC1: Xếp hạng dựa trên số lần vote trùng với Trung vị (Median) trong các phiên Poker CLOSED của Sprint.
 *        Luôn ghi rõ "không ảnh hưởng điểm môn".
 * - AC2: Member thường chỉ thấy nickname & avatar đã chọn trong Project (không lộ email/tên thật/vai trò/điểm số).
 * ---------------------------------------------------------------------------
 */

/**
 * Chuẩn hóa số từ giá trị lá bài Planning Poker (bỏ qua lá đặc biệt: ☕, 🚀, 🐛, ?).
 * @param {string|number|null|undefined} voteValue
 * @returns {number|null}
 */
function parseNumericVote(voteValue) {
  if (voteValue === null || voteValue === undefined) return null;
  const trimmed = String(voteValue).trim();
  if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Tính Trung vị (Median) từ danh sách giá trị vote (chỉ tính các lá số hợp lệ).
 * @param {Array<string|number|null|undefined>} voteValues
 * @returns {number|null}
 */
function calculateNumericMedian(voteValues = []) {
  const numbers = voteValues
    .map(parseNumericVote)
    .filter((v) => v !== null)
    .sort((a, b) => a - b);

  if (numbers.length === 0) return null;

  const mid = Math.floor(numbers.length / 2);
  if (numbers.length % 2 !== 0) {
    return numbers[mid];
  }

  const avg = (numbers[mid - 1] + numbers[mid]) / 2;
  return Number.isInteger(avg) ? avg : Number(avg.toFixed(1));
}

/**
 * Lưu phiếu vote của vòng Poker hiện tại xuống DB (PokerVote) và cập nhật medianPoints của PokerRoom.
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {string} roomCodeOrId
 * @param {Array<{userId: string, hasVoted?: boolean, vote: string|number|null}>} membersList
 */
async function persistPokerRoundVotes(prisma, roomCodeOrId, membersList = []) {
  if (!prisma || !roomCodeOrId || !Array.isArray(membersList)) return null;

  const cleanCode = String(roomCodeOrId).toUpperCase().trim();
  const room = await prisma.pokerRoom.findFirst({
    where: {
      OR: [{ roomCode: cleanCode }, { id: String(roomCodeOrId).trim() }]
    },
    include: {
      userStory: { select: { sprintId: true } }
    }
  });

  if (!room) return null;

  const validVotes = membersList.filter(
    (m) => m && m.userId && m.vote !== null && m.vote !== undefined && (m.hasVoted === undefined || m.hasVoted)
  );

  // Không xóa phiếu đã lưu ở lần reveal trước nếu danh sách truyền vào hiện rỗng (VD: socket đã disconnect)
  if (validVotes.length === 0) {
    return { roomId: room.id, medianPoints: room.medianPoints ?? null, savedCount: 0 };
  }

  const median = calculateNumericMedian(validVotes.map((m) => m.vote));

  await prisma.$transaction(async (tx) => {
    await tx.pokerVote.deleteMany({
      where: { roomId: room.id }
    });

    await tx.pokerVote.createMany({
      data: validVotes.map((m) => {
        const numericVal = parseNumericVote(m.vote);
        const hitMedian = numericVal !== null && median !== null && numericVal === median;
        return {
          roomId: room.id,
          userId: m.userId,
          voteValue: String(m.vote),
          numericVal,
          hitMedian
        };
      }),
      skipDuplicates: true
    });

    const updateRoomData = {
      medianPoints: median
    };
    if (!room.sprintId && room.userStory?.sprintId) {
      updateRoomData.sprintId = room.userStory.sprintId;
    }

    await tx.pokerRoom.update({
      where: { id: room.id },
      data: updateRoomData
    });
  });

  return { roomId: room.id, medianPoints: median, savedCount: validVotes.length };
}

/**
 * Xây dựng dữ liệu hiển thị Hall of Estimate cho một Sprint.
 * @param {object} params
 * @param {Array} params.members - Danh sách ProjectMember kèm user { id, fullName, avatar }
 * @param {Array} params.closedRooms - Danh sách PokerRoom đã CLOSED trong Sprint kèm votes & userStory
 * @param {string} params.requesterUserId
 * @param {string} params.requesterRole - Role của người đang xem ('PO' | 'SM' | 'MEMBER' | ...)
 */
function buildHallOfEstimate({ members = [], closedRooms = [], requesterUserId, requesterRole = 'MEMBER' }) {
  const statsByUserId = new Map();
  const memberByUserId = new Map();

  for (const m of members) {
    memberByUserId.set(m.userId, m);
    statsByUserId.set(m.userId, {
      memberRecord: m,
      medianHits: 0,
      sessionsParticipated: 0
    });
  }

  const recentClosedSessions = [];

  for (const room of closedRooms) {
    const roomVotes = Array.isArray(room.votes) ? room.votes : [];
    const roomMedian =
      room.medianPoints !== null && room.medianPoints !== undefined
        ? room.medianPoints
        : calculateNumericMedian(roomVotes.map((v) => v.voteValue));

    const winnersNicknames = [];

    for (const v of roomVotes) {
      let entry = statsByUserId.get(v.userId);
      if (!entry) {
        // Phòng trường hợp thành viên từng vote nhưng chưa nằm trong map
        entry = {
          memberRecord: {
            id: `legacy_${v.userId}`,
            userId: v.userId,
            nickname: null,
            projectAvatar: null,
            user: v.user || null
          },
          medianHits: 0,
          sessionsParticipated: 0
        };
        statsByUserId.set(v.userId, entry);
      }

      entry.sessionsParticipated += 1;

      const numericVal = v.numericVal !== null && v.numericVal !== undefined
        ? v.numericVal
        : parseNumericVote(v.voteValue);

      const isHit =
        Boolean(v.hitMedian) ||
        (numericVal !== null && roomMedian !== null && numericVal === roomMedian);

      if (isHit) {
        entry.medianHits += 1;
        const mRec = entry.memberRecord;
        const displayNick = resolveProjectNickname(mRec);
        if (!winnersNicknames.includes(displayNick)) {
          winnersNicknames.push(displayNick);
        }
      }
    }

    recentClosedSessions.push({
      id: room.id,
      roomCode: room.roomCode,
      storyTitle: room.userStory?.title || room.name || 'User Story',
      medianPoints: roomMedian,
      finalPoints: room.finalPoints ?? room.userStory?.storyPoints ?? null,
      totalVotes: roomVotes.length,
      winnersCount: winnersNicknames.length,
      winnersNicknames,
      closedAt: room.closedAt || room.updatedAt || room.createdAt
    });
  }

  // Sắp xếp theo: số lần vote = trung vị giảm dần -> tỷ lệ % -> số phiên đã vote -> tên nickname
  const rankedRaw = Array.from(statsByUserId.values())
    .map((item) => {
      const m = item.memberRecord;
      const hitRate = item.sessionsParticipated > 0
        ? Math.round((item.medianHits / item.sessionsParticipated) * 100)
        : 0;
      return {
        memberId: m.id,
        userId: m.userId,
        nickname: resolveProjectNickname(m),
        avatar: resolveProjectAvatar(m),
        hasCustomNickname: Boolean(m.nickname && m.nickname.trim()),
        hasCustomAvatar: Boolean(m.projectAvatar && m.projectAvatar.trim()),
        medianHits: item.medianHits,
        sessionsParticipated: item.sessionsParticipated,
        hitRate,
        isMe: m.userId === requesterUserId
      };
    })
    .sort((a, b) => {
      if (b.medianHits !== a.medianHits) return b.medianHits - a.medianHits;
      if (b.hitRate !== a.hitRate) return b.hitRate - a.hitRate;
      if (b.sessionsParticipated !== a.sessionsParticipated) {
        return b.sessionsParticipated - a.sessionsParticipated;
      }
      return a.nickname.localeCompare(b.nickname, 'vi');
    });

  // Gán hạng (Competition ranking: đồng điểm cùng hạng)
  let currentRank = 1;
  const leaderboard = rankedRaw.map((entry, idx) => {
    if (idx > 0) {
      const prev = rankedRaw[idx - 1];
      if (entry.medianHits !== prev.medianHits || entry.hitRate !== prev.hitRate) {
        currentRank = idx + 1;
      }
    }

    // AC2: Member thường chỉ thấy nickname/avatar đã chọn trong Project
    // Không trả về email, fullName thật, userId, role, hay điểm học phần!
    const safeEntry = {
      rank: currentRank,
      memberId: entry.memberId,
      isMe: entry.isMe,
      nickname: entry.nickname,
      avatar: entry.avatar,
      hasCustomNickname: entry.hasCustomNickname,
      hasCustomAvatar: entry.hasCustomAvatar,
      medianHits: entry.medianHits,
      sessionsParticipated: entry.sessionsParticipated,
      hitRate: entry.hitRate
    };

    // Ngay cả với PO/SM cũng chỉ hiển thị thông tin bảng xếp hạng vui, giữ chuẩn không gắn điểm số học phần
    if (requesterRole === 'PO' || requesterRole === 'SM') {
      return safeEntry;
    }
    return safeEntry;
  });

  return {
    leaderboard,
    recentClosedSessions
  };
}

function resolveProjectNickname(member) {
  if (member?.nickname && String(member.nickname).trim()) {
    return String(member.nickname).trim();
  }
  if (member?.user?.fullName && String(member.user.fullName).trim()) {
    return String(member.user.fullName).trim();
  }
  return 'Thành viên ẩn danh';
}

function resolveProjectAvatar(member) {
  if (member?.projectAvatar && String(member.projectAvatar).trim()) {
    return String(member.projectAvatar).trim();
  }
  return member?.user?.avatar || null;
}

module.exports = {
  parseNumericVote,
  calculateNumericMedian,
  persistPokerRoundVotes,
  buildHallOfEstimate,
  resolveProjectNickname,
  resolveProjectAvatar
};
