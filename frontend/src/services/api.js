//frontend/src/services/api.js
import axios from 'axios';
import { resolveFileUrl, getAvatarUrl } from '../utils/fileUrl';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000/api`,
  headers: { 'Content-Type': 'application/json' },
});

// Thêm interceptor để tự động gắn token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

export const registerUser = (data) => api.post('/register', data);
export const loginUser = (data) => api.post('/login', data);
export const refreshToken = (token) => api.post('/auth/refresh', { token });

// US-059: INVITE CODES (Google Classroom Style)
export const joinProjectByCode = (inviteCode) => api.post('/project/join-by-code', { inviteCode });
export const regenerateInviteCode = (projectId) => api.post(`/project/${projectId}/regenerate-invite-code`);
export const getProjectInviteCode = (projectId) => api.get(`/project/${projectId}/invite-code`);

// US-063: BOARD RECONCILIATION & STATE SYNC
export const getBoardState = (projectId) => api.get(`/project/${projectId}/board-state`);

export const addMemberToProject = (projectId, data) =>
  api.post(`/project/${projectId}/members`, data);

export const updateProject = (id, data) => api.patch(`/project/${id}`, data);

export const getUserStory = (id) => api.get(`/userstory/${id}`);
export const createUserStory = (data) => api.post('/userstory', data);
export const updateUserStory = (id, data) => api.patch(`/userstory/${id}`, data);
export const deleteUserStory = (id) => api.delete(`/userstory/${id}`);
export const getStoriesByProject = (projectId) => api.get(`/project/${projectId}/userstories`);
export const getMyProjectRole = (projectId) => api.get(`/project/${projectId}/role`);
export const getDashboardStats = (projectId) => api.get(`/project/${projectId}/dashboard`);

// SPRINTS
export const getSprintsByProject = (projectId) => api.get(`/project/${projectId}/sprints`);
export const createSprint = (projectId, data) => api.post(`/project/${projectId}/sprints`, data);
export const updateSprint = (id, data) => api.patch(`/sprint/${id}`, data);
export const getSprintDetails = (id) => api.get(`/sprint/${id}`);

// REORDER
export const reorderStories = (stories) => api.patch('/userstory/reorder', { stories });

// TASKS
export const createStoryTask = (storyId, data) => api.post(`/userstory/${storyId}/tasks`, data);
export const updateTask = (id, data) => api.patch(`/tasks/${id}`, data);
export const assignTaskByEmail = (id, email, version) => api.patch(`/tasks/${id}/assign`, { email, version });
export const deleteTask = (id) => api.delete(`/tasks/${id}`);
export const getStoryTasks = (storyId) => api.get(`/userstory/${storyId}/tasks`);
export const getTaskWorkLogs = (taskId) => api.get(`/tasks/${taskId}/worklogs`);
export const createTaskWorkLog = (taskId, data) => api.post(`/tasks/${taskId}/worklogs`, data);

// COMMENTS & MENTIONS
export const getStoryComments = (storyId, params) => api.get(`/userstory/${storyId}/comments`, { params: { t: Date.now(), ...params } });
export const createStoryComment = (storyId, data) => {
  const payload = typeof data === 'string' ? { content: data } : data;
  return api.post(`/userstory/${storyId}/comments`, payload);
};
// TASK COMMENTS (US-046)
export const getTaskComments = (taskId, params) => api.get(`/tasks/${taskId}/comments`, { params: { t: Date.now(), ...params } });
export const createTaskComment = (taskId, data) => {
  const payload = typeof data === 'string' ? { content: data } : data;
  return api.post(`/tasks/${taskId}/comments`, payload);
};
export const updateComment = (commentId, data) => {
  const payload = typeof data === 'string' ? { content: data } : data;
  return api.patch(`/comments/${commentId}`, payload);
};
export const deleteComment = (commentId) => api.delete(`/comments/${commentId}`);
export const uploadCommentAttachment = (formData) => {
  return api.post('/comments/upload-attachment', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
};

// LỜI MỜI
export const getInvitations = () => api.get('/invitations');
export const respondToInvitation = (id, action) => api.post(`/invitations/${id}/respond`, { action });

export const uploadAttachment = (formData) => {
  return api.post('/attachments/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
};

export const getAttachments = (entityType, entityId) => {
  return api.get(`/attachments?${entityType}Id=${entityId}`);
};
export const deleteAttachment = (id) => {
  return api.delete(`/attachments/${id}`);
};

// MEMBERS
export const getProjectMembers = (projectId) => api.get(`/project/${projectId}/members`);
export const deleteProject = (projectId) => api.delete(`/project/${projectId}`);

// SPRINT CEREMONIES (US-023 & US-024)
export const getSprintCeremonies = (sprintId) => api.get(`/sprints/${sprintId}/ceremonies`);
export const getSprintReview = (sprintId) => api.get(`/sprints/${sprintId}/review`);
export const saveSprintReview = (sprintId, data) => api.put(`/sprints/${sprintId}/review`, data);
export const getSprintRetrospective = (sprintId) => api.get(`/sprints/${sprintId}/retrospective`);
export const saveSprintRetrospective = (sprintId, data) => api.put(`/sprints/${sprintId}/retrospective`, data);

// NOTIFICATIONS
export const getNotifications = () => api.get('/notifications');
export const markNotificationAsRead = (id) => api.patch(`/notifications/${id}/read`);
export const markAllNotificationsAsRead = () => api.patch('/notifications/read-all');

// ACTIVITY LOGS / AUDIT TRAIL (Read-only)
export const getActivities = (params) => api.get('/activities', { params });
export const getProjectActivities = (projectId, params) => api.get(`/projects/${projectId}/activities`, { params });

// USER SETTINGS
export const getUserProfile = () => api.get('/user/profile');
export const updateUserProfile = (formData) => api.patch('/user/profile', formData, {
  headers: { 'Content-Type': 'multipart/form-data' }
});
export const changePassword = (data) => api.post('/user/change-password', data);

// FILE & AVATAR URL HELPER
export { resolveFileUrl, getAvatarUrl };


// PLANNING POKER (US-033, US-037, US-040)
export const createPokerRoom = (storyId) => api.post(`/userstory/${storyId}/poker-room`);
export const getPokerRoom = (roomCodeOrId) => api.get(`/poker-room/${roomCodeOrId}`);
export const getStoryPokerRoom = (storyId) => api.get(`/userstory/${storyId}/poker-room`);
export const closePokerRoom = (roomId) => api.post(`/poker-room/${roomId}/close`);
export const savePokerEstimate = (roomId, storyPoints, isRevealed) => api.post(`/poker-room/${roomId}/save-estimate`, { storyPoints, isRevealed });
export const finalizePokerEstimate = (roomId, { storyPoints, isRevealed }) => api.post(`/poker-room/${roomId}/finalize`, { storyPoints, isRevealed });
export const getHallOfEstimate = (projectId, sprintId) => api.get(`/projects/${projectId}/poker/hall-of-estimate`, { params: sprintId ? { sprintId } : {} });
export const updateMyPokerProfile = (projectId, data) => api.patch(`/projects/${projectId}/poker/profile`, data);

// RETROSPECTIVE (SCRUM-73 & SCRUM-74 & SCRUM-75)
export const getProjectRetros = (projectId) => api.get(`/projects/${projectId}/retros`);
export const createProjectRetro = (projectId, data) => api.post(`/projects/${projectId}/retros`, data);
export const getRetroDetails = (retroId) => api.get(`/retros/${retroId}`);
export const addRetroNote = (retroId, data) => api.post(`/retros/${retroId}/notes`, data);
export const updateRetroNote = (retroId, noteId, data) => api.patch(`/retros/${retroId}/notes/${noteId}`, data);
export const deleteRetroNote = (retroId, noteId) => api.delete(`/retros/${retroId}/notes/${noteId}`);
export const updateRetroSession = (retroId, data) => api.patch(`/retros/${retroId}`, data);
export const voteRetroNote = (retroId, noteId) => api.post(`/retros/${retroId}/notes/${noteId}/vote`);
export const convertRetroNote = (retroId, noteId, data) => api.post(`/retros/${retroId}/notes/${noteId}/convert`, data);

// ONBOARDING THÀNH VIÊN MỚI (US109)
export const getProjectOnboarding = (projectId) => api.get(`/projects/${projectId}/onboarding`);
export const updateOnboardingChecklist = (projectId, data) => api.patch(`/projects/${projectId}/onboarding/checklist`, data);
export const deferProjectOnboarding = (projectId) => api.post(`/projects/${projectId}/onboarding/defer`);
export const getTeamOnboardingProgress = (projectId) => api.get(`/projects/${projectId}/onboarding/team-progress`);
export const updateOnboardingConventions = (projectId, data) => api.patch(`/projects/${projectId}/onboarding/conventions`, data);
export const ackOnboardingConventions = (projectId) => api.post(`/projects/${projectId}/onboarding/conventions/ack`);

// OFFBOARDING & HANDOFF (US110)
export const getOffboardPreview = (projectId, targetUserId) => api.get(`/projects/${projectId}/offboarding/${targetUserId}/preview`);
export const requestMemberOffboard = (projectId, targetUserId, data) => api.post(`/projects/${projectId}/offboarding/${targetUserId}/request`, data);
export const submitMemberHandoff = (projectId, targetUserId, data) => api.post(`/projects/${projectId}/offboarding/${targetUserId}/handoff`, data);
export const confirmMemberOffboard = (projectId, targetUserId, data) => api.post(`/projects/${projectId}/offboarding/${targetUserId}/confirm`, data);
export const getOffboardingHistory = (projectId) => api.get(`/projects/${projectId}/offboarding/history`);

export default api;
