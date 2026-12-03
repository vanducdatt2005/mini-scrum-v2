/**
 * pokerLeaderboardRoutes.js
 * ---------------------------------------------------------------------------
 * Endpoints cho Bảng xếp hạng vui Planning Poker ("Hall of Estimate") theo Sprint (US40).
 *
 * - GET   /api/projects/:projectId/poker/hall-of-estimate?sprintId=...
 * - PATCH /api/projects/:projectId/poker/profile  (và alias /api/project/:projectId/members/me/profile)
 * ---------------------------------------------------------------------------
 */

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const { buildHallOfEstimate } = require('../services/pokerLeaderboardService');

const prisma = new PrismaClient();

const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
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

const getUserId = (req) => req.user?.userId || req.user?.id;

/**
 * GET /api/projects/:projectId/poker/hall-of-estimate
 * AC1: Rank theo số lần vote = trung vị trong các phiên Poker CLOSED thuộc Sprint;
 *      ghi rõ "không ảnh hưởng điểm môn".
 * AC2: Member thường chỉ thấy nickname/avatar đã chọn trong Project.
 */
router.get(
  ['/projects/:projectId/poker/hall-of-estimate', '/project/:projectId/poker/hall-of-estimate'],
  authMiddleware,
  async (req, res) => {
    const { projectId } = req.params;
    const { sprintId: requestedSprintId } = req.query;
    const userId = getUserId(req);

    try {
      const requesterMember = await prisma.projectMember.findUnique({
        where: { userId_projectId: { userId, projectId } },
        include: { user: { select: { id: true, fullName: true, avatar: true } } }
      });

      if (!requesterMember || (requesterMember.status && requesterMember.status !== 'ACCEPTED')) {
        return res.status(403).json({
          error: 'Bạn không phải thành viên của dự án này!',
          code: 'FORBIDDEN_PROJECT_ACCESS'
        });
      }

      const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, name: true }
      });

      if (!project) {
        return res.status(404).json({ error: 'Không tìm thấy dự án' });
      }

      const sprints = await prisma.sprint.findMany({
        where: { projectId },
        orderBy: [{ createdAt: 'desc' }],
        select: {
          id: true,
          name: true,
          status: true,
          startDate: true,
          endDate: true
        }
      });

      let targetSprint = null;
      let scope = 'SPRINT';
      let closedRooms = [];

      const closedRoomInclude = {
        userStory: {
          select: { id: true, title: true, storyPoints: true, sprintId: true }
        },
        votes: {
          include: {
            user: { select: { id: true, fullName: true, avatar: true } }
          }
        }
      };

      const fetchClosedRoomsForSprint = (sprintId) =>
        prisma.pokerRoom.findMany({
          where: {
            projectId,
            status: 'CLOSED',
            OR: [
              { userStory: { sprintId } },
              { sprintId, userStory: { sprintId: null } }
            ]
          },
          include: closedRoomInclude,
          orderBy: [{ closedAt: 'desc' }, { updatedAt: 'desc' }]
        });

      const fetchAllClosedRoomsInProject = () =>
        prisma.pokerRoom.findMany({
          where: {
            projectId,
            status: 'CLOSED'
          },
          include: closedRoomInclude,
          orderBy: [{ closedAt: 'desc' }, { updatedAt: 'desc' }]
        });

      if (requestedSprintId === 'ALL') {
        scope = 'ALL';
        targetSprint = null;
        closedRooms = await fetchAllClosedRoomsInProject();
      } else if (requestedSprintId) {
        targetSprint = sprints.find((s) => s.id === requestedSprintId) || null;
        if (!targetSprint) {
          return res.status(404).json({ error: 'Không tìm thấy Sprint thuộc dự án này' });
        }
        closedRooms = await fetchClosedRoomsForSprint(targetSprint.id);
      } else {
        // Mặc định: ưu tiên Active Sprint (hoặc Sprint mới nhất) nếu có phiên Poker Closed
        const defaultSprint = sprints.find((s) => s.status === 'ACTIVE') || sprints[0] || null;
        if (defaultSprint) {
          const sprintRooms = await fetchClosedRoomsForSprint(defaultSprint.id);
          if (sprintRooms.length > 0) {
            targetSprint = defaultSprint;
            closedRooms = sprintRooms;
          } else {
            // Fallback: nếu Sprint chưa có phòng đóng (hoặc story đang ở Backlog / chưa tạo Sprint), lấy toàn bộ phòng CLOSED trong Project
            const allRooms = await fetchAllClosedRoomsInProject();
            if (allRooms.length > 0 || sprints.length === 0) {
              scope = 'ALL';
              targetSprint = null;
              closedRooms = allRooms;
            } else {
              targetSprint = defaultSprint;
              closedRooms = [];
            }
          }
        } else {
          scope = 'ALL';
          targetSprint = null;
          closedRooms = await fetchAllClosedRoomsInProject();
        }
      }

      // Chỉ select các trường cần thiết cho ProjectMember (KHÔNG lấy email)
      const members = await prisma.projectMember.findMany({
        where: {
          projectId,
          status: 'ACCEPTED'
        },
        include: {
          user: {
            select: { id: true, fullName: true, avatar: true }
          }
        }
      });

      const { leaderboard, recentClosedSessions } = buildHallOfEstimate({
        members,
        closedRooms,
        requesterUserId: userId,
        requesterRole: requesterMember.role
      });

      return res.json({
        title: 'Hall of Estimate',
        disclaimer: 'Bảng xếp hạng chỉ mang tính chất giải trí, không ảnh hưởng điểm môn học phần.',
        academicImpact: false,
        project,
        scope,
        sprint: targetSprint,
        sprints,
        totalClosedSessions: closedRooms.length,
        myProfile: {
          nickname: requesterMember.nickname || '',
          projectAvatar: requesterMember.projectAvatar || '',
          fallbackName: requesterMember.user?.fullName || '',
          fallbackAvatar: requesterMember.user?.avatar || null
        },
        leaderboard,
        recentClosedSessions
      });
    } catch (err) {
      console.error('Lỗi khi tải Hall of Estimate:', err);
      return res.status(500).json({ error: 'Lỗi máy chủ khi tải Hall of Estimate: ' + err.message });
    }
  }
);

/**
 * PATCH /api/projects/:projectId/poker/profile
 * Cập nhật nickname & avatar riêng trong Project cho thành viên hiện tại (AC2).
 */
router.patch(
  [
    '/projects/:projectId/poker/profile',
    '/project/:projectId/poker/profile',
    '/project/:projectId/members/me/profile'
  ],
  authMiddleware,
  async (req, res) => {
    const { projectId } = req.params;
    const userId = getUserId(req);
    const { nickname, projectAvatar } = req.body || {};

    try {
      const existing = await prisma.projectMember.findUnique({
        where: { userId_projectId: { userId, projectId } }
      });

      if (!existing || (existing.status && existing.status !== 'ACCEPTED')) {
        return res.status(403).json({
          error: 'Bạn không phải thành viên của dự án này!'
        });
      }

      const updateData = {};
      if (nickname !== undefined) {
        const cleanNick = nickname === null ? '' : String(nickname).trim();
        if (cleanNick.length > 40) {
          return res.status(400).json({ error: 'Nickname trong Project tối đa 40 ký tự' });
        }
        updateData.nickname = cleanNick || null;
      }

      if (projectAvatar !== undefined) {
        const cleanAvatar = projectAvatar === null ? '' : String(projectAvatar).trim();
        if (cleanAvatar.length > 255) {
          return res.status(400).json({ error: 'Avatar Project không hợp lệ (quá dài)' });
        }
        updateData.projectAvatar = cleanAvatar || null;
      }

      const updated = await prisma.projectMember.update({
        where: { userId_projectId: { userId, projectId } },
        data: updateData,
        select: {
          id: true,
          nickname: true,
          projectAvatar: true
        }
      });

      return res.json({
        message: 'Đã cập nhật nickname & avatar trong Project!',
        profile: updated
      });
    } catch (err) {
      console.error('Lỗi cập nhật profile Poker Project:', err);
      return res.status(500).json({ error: 'Lỗi khi cập nhật hồ sơ Project: ' + err.message });
    }
  }
);

module.exports = router;
