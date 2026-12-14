const PROJECT_KEY_TYPES = Object.freeze({
  SETTINGS: 'settings',
  SPRINTS: 'sprints',
  BOARD_STATE: 'boardState',
  VELOCITY_SPRINTS: 'velocitySprints',
});

const ALL_PROJECT_KEY_TYPES = Object.freeze([
  PROJECT_KEY_TYPES.SETTINGS,
  PROJECT_KEY_TYPES.SPRINTS,
  PROJECT_KEY_TYPES.BOARD_STATE,
  PROJECT_KEY_TYPES.VELOCITY_SPRINTS,
]);

function projectCacheKeys(projectId) {
  return {
    settings: `ms:v1:p:${projectId}:settings`,
    sprints: `ms:v1:p:${projectId}:sprints`,
    boardState: `ms:v1:p:${projectId}:board-state`,
    velocitySprints: `ms:v1:p:${projectId}:velocity-sprints`,
  };
}

function selectProjectKeys(projectId, types) {
  if (!projectId) return [];
  const keys = projectCacheKeys(projectId);
  const requested = Array.isArray(types) && types.length > 0 ? types : ALL_PROJECT_KEY_TYPES;
  return requested.map((type) => keys[type]).filter(Boolean);
}

module.exports = {
  PROJECT_KEY_TYPES,
  ALL_PROJECT_KEY_TYPES,
  projectCacheKeys,
  selectProjectKeys,
};

