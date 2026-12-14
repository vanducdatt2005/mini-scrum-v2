const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const Redis = require('ioredis');

const cache = require('../src/cache');
const { server, prisma } = require('../src/index');

const JWT_SECRET = process.env.JWT_SECRET || 'mini_scrum_secret';

function createInMemoryRedisMock() {
  const store = new Map();
  const commandLog = [];
  let delError = null;

  return {
    status: 'ready',
    store,
    commandLog,
    setDelError(err) {
      delError = err;
    },
    async connect() {
      this.status = 'ready';
    },
    async get(key) {
      commandLog.push(['GET', key]);
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
        store.delete(key);
        return null;
      }
      return entry.value;
    },
    async set(key, value, mode, ttlSeconds) {
      commandLog.push(['SET', key, mode, ttlSeconds]);
      const expiresAt = mode === 'EX' && ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
      store.set(key, { value, expiresAt });
      return 'OK';
    },
    async del(...keys) {
      commandLog.push(['DEL', ...keys]);
      if (delError) throw delError;
      let count = 0;
      for (const k of keys) {
        if (store.delete(k)) count += 1;
      }
      return count;
    },
    async quit() {
      this.status = 'end';
    },
  };
}

function makeToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role || 'MEMBER', fullName: user.fullName },
    JWT_SECRET
  );
}

function createPrismaQueryCounter() {
  let count = 0;
  const targets = [
    [prisma.project, 'findUnique'],
    [prisma.sprint, 'findFirst'],
    [prisma.sprint, 'findMany'],
    [prisma.userStory, 'findMany'],
    [prisma.workLog, 'groupBy'],
    [prisma.workLog, 'findMany'],
  ];

  for (const [model, method] of targets) {
    if (!model || typeof model[method] !== 'function') continue;
    const original = model[method].bind(model);
    model[method] = (...args) => {
      count += 1;
      return original(...args);
    };
  }

  return {
    reset() {
      count = 0;
    },
    getCount() {
      return count;
    },
  };
}

async function apiRequest(baseUrl, path, { method = 'GET', token, body, isFormData = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload = undefined;
  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  } else if (isFormData) {
    payload = body;
  }

  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
}

test('SCRUM-84: Cache Invalidation Integration Suite', async (t) => {
  const mockRedis = createInMemoryRedisMock();
  cache.setCacheClientForTest(mockRedis, { enabled: true });
  const queryCounter = createPrismaQueryCounter();

  const address = server.address();
  const port = address ? address.port : (process.env.PORT || 5000);
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let poUser, devUser, outsiderUser;
  let projectA, projectB, projectToDelete;
  let sprintA, storyA, taskA;
  let retroSessionA, retroNoteA, pokerRoomA;

  try {
    poUser = await prisma.user.create({
      data: {
        email: `scrum84_po_${suffix}@example.com`,
        password: 'hashedpassword',
        fullName: 'PO Initial Name',
        role: 'MEMBER',
      },
    });
    devUser = await prisma.user.create({
      data: {
        email: `scrum84_dev_${suffix}@example.com`,
        password: 'hashedpassword',
        fullName: 'Dev Initial Name',
        role: 'MEMBER',
      },
    });
    outsiderUser = await prisma.user.create({
      data: {
        email: `scrum84_outsider_${suffix}@example.com`,
        password: 'hashedpassword',
        fullName: 'Outsider User',
        role: 'MEMBER',
      },
    });

    const poToken = makeToken(poUser);
    const devToken = makeToken(devUser);
    const outsiderToken = makeToken(outsiderUser);

    projectA = await prisma.project.create({
      data: {
        name: `Project A ${suffix}`,
        isMoodAnonymous: false,
        members: {
          create: [
            { userId: poUser.id, role: 'PO', status: 'ACCEPTED' },
            { userId: devUser.id, role: 'DEV', status: 'ACCEPTED' },
          ],
        },
      },
    });

    projectB = await prisma.project.create({
      data: {
        name: `Project B ${suffix}`,
        members: {
          create: [
            { userId: poUser.id, role: 'PO', status: 'ACCEPTED' },
          ],
        },
      },
    });

    projectToDelete = await prisma.project.create({
      data: {
        name: `Project Delete ${suffix}`,
        members: {
          create: [{ userId: poUser.id, role: 'PO', status: 'ACCEPTED' }],
        },
      },
    });

    sprintA = await prisma.sprint.create({
      data: {
        name: `Sprint A1 ${suffix}`,
        status: 'ACTIVE',
        startDate: new Date(),
        endDate: new Date(Date.now() + 7 * 86400000),
        projectId: projectA.id,
      },
    });

    const sprintB = await prisma.sprint.create({
      data: {
        name: `Sprint B1 ${suffix}`,
        status: 'ACTIVE',
        startDate: new Date(),
        endDate: new Date(Date.now() + 7 * 86400000),
        projectId: projectB.id,
      },
    });

    storyA = await prisma.userStory.create({
      data: {
        title: `Story A1 ${suffix}`,
        projectId: projectA.id,
        sprintId: sprintA.id,
        status: 'TODO',
        storyPoints: 5,
        assigneeId: poUser.id,
      },
    });

    await prisma.userStory.create({
      data: {
        title: `Story B1 ${suffix}`,
        projectId: projectB.id,
        sprintId: sprintB.id,
        status: 'TODO',
        storyPoints: 3,
        assigneeId: poUser.id,
      },
    });

    taskA = await prisma.task.create({
      data: {
        title: `Task A1 ${suffix}`,
        storyId: storyA.id,
        status: 'TODO',
        assigneeId: poUser.id,
        version: 1,
      },
    });

    async function assertInvalidationCycle({
      getPath,
      token = poToken,
      writeFn,
      verifyNewData,
    }) {
      mockRedis.store.clear();
      cache.resetCacheStats();

      // GET #1: cache miss -> queries DB
      queryCounter.reset();
      const g1 = await apiRequest(baseUrl, getPath, { token });
      assert.equal(g1.status, 200);
      assert.ok(queryCounter.getCount() > 0, 'GET #1 should query DB on cache miss');

      // GET #2: cache hit -> 0 DB queries
      queryCounter.reset();
      const g2 = await apiRequest(baseUrl, getPath, { token });
      assert.equal(g2.status, 200);
      assert.equal(queryCounter.getCount(), 0, 'GET #2 should be cache hit with 0 DB queries');

      // Perform write
      await writeFn();

      // GET #3: cache invalidated -> queries DB & returns fresh data
      queryCounter.reset();
      const g3 = await apiRequest(baseUrl, getPath, { token });
      assert.equal(g3.status, 200);
      assert.ok(queryCounter.getCount() > 0, 'GET #3 should query DB after invalidation');
      verifyNewData(g3.body);

      // GET #4: cache hit again -> 0 DB queries
      queryCounter.reset();
      const g4 = await apiRequest(baseUrl, getPath, { token });
      assert.equal(g4.status, 200);
      assert.equal(queryCounter.getCount(), 0, 'GET #4 should be cache hit with 0 DB queries');
    }

    await t.test('[project:settings] PATCH /api/projects/:projectId/settings invalidates :settings', async () => {
      await assertInvalidationCycle({
        getPath: `/api/projects/${projectA.id}/settings`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/projects/${projectA.id}/settings`, {
            method: 'PATCH',
            token: poToken,
            body: { isMoodAnonymous: true },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          assert.equal(body.isMoodAnonymous, true);
        },
      });
    });

    await t.test('[project:update] PATCH /api/project/:id invalidates :settings before response', async () => {
      const updatedName = `Project A Renamed ${suffix}`;
      await assertInvalidationCycle({
        getPath: `/api/projects/${projectA.id}/settings`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/project/${projectA.id}`, {
            method: 'PATCH',
            token: poToken,
            body: { name: updatedName },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          assert.equal(body.name, updatedName);
        },
      });
    });

    await t.test('[sprint:create] POST /api/project/:projectId/sprints invalidates :sprints', async () => {
      const newSprintName = `Sprint Created ${suffix}`;
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/sprints`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/project/${projectA.id}/sprints`, {
            method: 'POST',
            token: poToken,
            body: { name: newSprintName, goal: 'Test goal' },
          });
          assert.equal(r.status, 201);
        },
        verifyNewData: (body) => {
          assert.ok(body.some((s) => s.name === newSprintName));
        },
      });
    });

    await t.test('[sprint:ceremony] PUT /api/sprints/:sprintId/review invalidates :sprints', async () => {
      const demoText = `Demo content ${suffix}`;
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/sprints`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/sprints/${sprintA.id}/review`, {
            method: 'PUT',
            token: poToken,
            body: { demoContent: demoText },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const sp = body.find((s) => s.id === sprintA.id);
          assert.ok(sp && sp.goal && sp.goal.includes(demoText));
        },
      });
    });

    await t.test('[story:create] POST /api/userstory invalidates :board-state', async () => {
      const newTitle = `Created Story ${suffix}`;
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/userstory`, {
            method: 'POST',
            token: poToken,
            body: { title: newTitle, projectId: projectA.id, sprintId: sprintA.id, status: 'TODO' },
          });
          assert.equal(r.status, 201);
        },
        verifyNewData: (body) => {
          assert.ok(body.stories.some((s) => s.title === newTitle));
        },
      });
    });

    await t.test('[story:update] PATCH /api/userstory/:id invalidates :board-state', async () => {
      const updatedTitle = `Updated Story ${suffix}`;
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/userstory/${storyA.id}`, {
            method: 'PATCH',
            token: poToken,
            body: { title: updatedTitle, status: 'DONE' },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const found = body.stories.find((s) => s.id === storyA.id);
          assert.equal(found?.title, updatedTitle);
        },
      });
    });

    await t.test('[story:reorder] PATCH /api/userstory/reorder invalidates :board-state', async () => {
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/userstory/reorder`, {
            method: 'PATCH',
            token: poToken,
            body: { stories: [{ id: storyA.id, backlogOrder: 99 }] },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const found = body.stories.find((s) => s.id === storyA.id);
          assert.equal(found?.backlogOrder, 99);
        },
      });
    });

    await t.test('[story:retro-convert] POST /api/retros/:retroId/notes/:noteId/convert invalidates :sprints', async () => {
      retroSessionA = await prisma.retroSession.create({
        data: {
          projectId: projectA.id,
          sprintId: sprintA.id,
          title: `Retro ${suffix}`,
          createdById: poUser.id,
        },
      });
      retroNoteA = await prisma.retroNote.create({
        data: {
          sessionId: retroSessionA.id,
          authorId: poUser.id,
          column: 'ACTION_ITEM',
          content: `Retro Action Story ${suffix}`,
          votes: { create: { userId: poUser.id } },
        },
      });

      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/sprints`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/retros/${retroSessionA.id}/notes/${retroNoteA.id}/convert`, {
            method: 'POST',
            token: poToken,
            body: { sprintId: sprintA.id },
          });
          assert.equal(r.status, 201);
        },
        verifyNewData: (body) => {
          const sp = body.find((s) => s.id === sprintA.id);
          assert.ok(sp.stories.some((st) => st.title.includes(`Retro Action Story ${suffix}`)));
        },
      });
    });

    await t.test('[poker:finalize] POST /api/poker-room/:id/finalize invalidates :board-state', async () => {
      pokerRoomA = await prisma.pokerRoom.create({
        data: {
          name: `Poker Room ${suffix}`,
          roomCode: `PK${suffix.slice(-6)}`,
          project: { connect: { id: projectA.id } },
          userStory: { connect: { id: storyA.id } },
          sprint: { connect: { id: sprintA.id } },
          createdBy: { connect: { id: poUser.id } },
          status: 'REVEALED',
        },
      });

      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/poker-room/${pokerRoomA.id}/finalize`, {
            method: 'POST',
            token: poToken,
            body: { storyPoints: 13, isRevealed: true },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const found = body.stories.find((s) => s.id === storyA.id);
          assert.equal(found?.storyPoints, 13);
        },
      });
    });

    await t.test('[task:update] PATCH /api/tasks/:id invalidates :board-state', async () => {
      const newTaskTitle = `Task Updated ${suffix}`;
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/tasks/${taskA.id}`, {
            method: 'PATCH',
            token: poToken,
            body: { title: newTaskTitle, version: 1 },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const st = body.stories.find((s) => s.id === storyA.id);
          assert.ok(st.tasks.some((tk) => tk.title === newTaskTitle));
        },
      });
    });

    await t.test('[worklog:create] POST /api/tasks/:taskId/worklogs invalidates :board-state', async () => {
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/tasks/${taskA.id}/worklogs`, {
            method: 'POST',
            token: poToken,
            body: { hours: 2.5, note: 'Worklog test' },
          });
          assert.equal(r.status, 201);
        },
        verifyNewData: (body) => {
          const st = body.stories.find((s) => s.id === storyA.id);
          const tk = st.tasks.find((tItem) => tItem.id === taskA.id);
          assert.equal(tk.totalHours, 2.5);
        },
      });
    });

    await t.test('[comment:create-delete] POST /api/userstory/:storyId/comments and DELETE /api/comments/:id invalidate :board-state', async () => {
      let createdCommentId;
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/userstory/${storyA.id}/comments`, {
            method: 'POST',
            token: poToken,
            body: { content: `Comment ${suffix}` },
          });
          assert.equal(r.status, 201);
          createdCommentId = r.body.id;
        },
        verifyNewData: (body) => {
          const st = body.stories.find((s) => s.id === storyA.id);
          assert.ok(st.comments.some((c) => c.id === createdCommentId));
        },
      });

      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/comments/${createdCommentId}`, {
            method: 'DELETE',
            token: poToken,
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const st = body.stories.find((s) => s.id === storyA.id);
          assert.ok(!st.comments.some((c) => c.id === createdCommentId));
        },
      });
    });

    await t.test('[attachment:create-delete] POST /api/attachments/upload and DELETE /api/attachments/:id invalidate :board-state', async () => {
      let createdAttId;
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const form = new FormData();
          form.append('userStoryId', storyA.id);
          form.append('file', new Blob(['hello world'], { type: 'text/plain' }), `test_${suffix}.txt`);
          const r = await apiRequest(baseUrl, `/api/attachments/upload`, {
            method: 'POST',
            token: poToken,
            body: form,
            isFormData: true,
          });
          assert.equal(r.status, 201);
          createdAttId = r.body.id;
        },
        verifyNewData: (body) => {
          const st = body.stories.find((s) => s.id === storyA.id);
          assert.ok(st.attachments.some((a) => a.id === createdAttId));
        },
      });

      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/attachments/${createdAttId}`, {
            method: 'DELETE',
            token: poToken,
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const st = body.stories.find((s) => s.id === storyA.id);
          assert.ok(!st.attachments.some((a) => a.id === createdAttId));
        },
      });
    });

    await t.test('[member:remove] DELETE /api/project/:projectId/members/:userId invalidates :board-state', async () => {
      // Assign storyA to devUser first
      await prisma.userStory.update({ where: { id: storyA.id }, data: { assigneeId: devUser.id } });
      await assertInvalidationCycle({
        getPath: `/api/project/${projectA.id}/board-state`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/project/${projectA.id}/members/${devUser.id}`, {
            method: 'DELETE',
            token: poToken,
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          const st = body.stories.find((s) => s.id === storyA.id);
          assert.equal(st.assigneeId, null);
        },
      });
      await prisma.userStory.update({ where: { id: storyA.id }, data: { assigneeId: poUser.id } });
    });

    await t.test('[user:profile] PATCH /api/user/profile invalidates :board-state across all projects of user', async () => {
      mockRedis.store.clear();
      const newName = `PO Renamed ${Date.now()}`;

      // Warm cache for BOTH Project A and Project B
      await apiRequest(baseUrl, `/api/project/${projectA.id}/board-state`, { token: poToken });
      await apiRequest(baseUrl, `/api/project/${projectB.id}/board-state`, { token: poToken });

      const keysA = cache.projectCacheKeys(projectA.id);
      const keysB = cache.projectCacheKeys(projectB.id);
      assert.ok(mockRedis.store.has(keysA.boardState));
      assert.ok(mockRedis.store.has(keysB.boardState));

      const profileForm = new FormData();
      profileForm.append('fullName', newName);
      const patchRes = await apiRequest(baseUrl, `/api/user/profile`, {
        method: 'PATCH',
        token: poToken,
        body: profileForm,
        isFormData: true,
      });
      assert.equal(patchRes.status, 200);

      assert.equal(mockRedis.store.has(keysA.boardState), false, 'Project A board-state should be invalidated');
      assert.equal(mockRedis.store.has(keysB.boardState), false, 'Project B board-state should be invalidated');

      const gA = await apiRequest(baseUrl, `/api/project/${projectA.id}/board-state`, { token: poToken });
      const gB = await apiRequest(baseUrl, `/api/project/${projectB.id}/board-state`, { token: poToken });
      assert.equal(gA.body.stories.find((s) => s.id === storyA.id)?.assignee?.fullName, newName);
      assert.equal(gB.body.stories[0]?.assignee?.fullName, newName);
    });

    await t.test('[sprint:velocity] PATCH /api/sprint/:id completing sprint invalidates :velocity-sprints', async () => {
      await assertInvalidationCycle({
        getPath: `/api/projects/${projectA.id}/reports/velocity`,
        writeFn: async () => {
          const r = await apiRequest(baseUrl, `/api/sprint/${sprintA.id}`, {
            method: 'PATCH',
            token: poToken,
            body: { status: 'COMPLETED' },
          });
          assert.equal(r.status, 200);
        },
        verifyNewData: (body) => {
          assert.ok(body.sprints.some((s) => s.sprintId === sprintA.id));
        },
      });
    });

    await t.test('[project:delete] DELETE /api/project/:projectId invalidates all 4 project keys', async () => {
      mockRedis.store.clear();
      const delKeys = cache.projectCacheKeys(projectToDelete.id);
      mockRedis.store.set(delKeys.settings, { value: '{}', expiresAt: null });
      mockRedis.store.set(delKeys.sprints, { value: '[]', expiresAt: null });
      mockRedis.store.set(delKeys.boardState, { value: '{}', expiresAt: null });
      mockRedis.store.set(delKeys.velocitySprints, { value: '[]', expiresAt: null });

      const r = await apiRequest(baseUrl, `/api/project/${projectToDelete.id}`, {
        method: 'DELETE',
        token: poToken,
      });
      assert.equal(r.status, 200);
      assert.equal(mockRedis.store.has(delKeys.settings), false);
      assert.equal(mockRedis.store.has(delKeys.sprints), false);
      assert.equal(mockRedis.store.has(delKeys.boardState), false);
      assert.equal(mockRedis.store.has(delKeys.velocitySprints), false);
    });

    await t.test('[error:no-invalidate] Failed writes (400/403/404) do NOT delete cache', async () => {
      mockRedis.store.clear();
      await apiRequest(baseUrl, `/api/projects/${projectA.id}/settings`, { token: poToken });
      await apiRequest(baseUrl, `/api/project/${projectA.id}/board-state`, { token: poToken });
      const keysA = cache.projectCacheKeys(projectA.id);
      assert.ok(mockRedis.store.has(keysA.settings));
      assert.ok(mockRedis.store.has(keysA.boardState));

      // 400 invalid settings
      const r400 = await apiRequest(baseUrl, `/api/projects/${projectA.id}/settings`, {
        method: 'PATCH',
        token: poToken,
        body: {},
      });
      assert.equal(r400.status, 400);
      assert.ok(mockRedis.store.has(keysA.settings));

      // 403 outsider trying to create story
      const r403 = await apiRequest(baseUrl, `/api/userstory`, {
        method: 'POST',
        token: outsiderToken,
        body: { title: 'Blocked', projectId: projectA.id },
      });
      assert.equal(r403.status, 403);
      assert.ok(mockRedis.store.has(keysA.boardState));

      // 404 non-existent story
      const r404 = await apiRequest(baseUrl, `/api/userstory/non-existent-${suffix}`, {
        method: 'DELETE',
        token: poToken,
      });
      assert.equal(r404.status, 404);
      assert.ok(mockRedis.store.has(keysA.boardState));
    });

    await t.test('[isolation:project-a-vs-b] Write in Project A does NOT delete Project B cache', async () => {
      mockRedis.store.clear();
      await apiRequest(baseUrl, `/api/project/${projectA.id}/board-state`, { token: poToken });
      await apiRequest(baseUrl, `/api/project/${projectB.id}/board-state`, { token: poToken });
      await apiRequest(baseUrl, `/api/projects/${projectB.id}/settings`, { token: poToken });

      const keysA = cache.projectCacheKeys(projectA.id);
      const keysB = cache.projectCacheKeys(projectB.id);
      assert.ok(mockRedis.store.has(keysA.boardState));
      assert.ok(mockRedis.store.has(keysB.boardState));
      assert.ok(mockRedis.store.has(keysB.settings));

      const r = await apiRequest(baseUrl, `/api/userstory/${storyA.id}`, {
        method: 'PATCH',
        token: poToken,
        body: { title: `Isolated Update ${suffix}` },
      });
      assert.equal(r.status, 200);

      assert.equal(mockRedis.store.has(keysA.boardState), false);
      assert.equal(mockRedis.store.has(keysB.boardState), true, 'Project B board-state must remain cached');
      assert.equal(mockRedis.store.has(keysB.settings), true, 'Project B settings must remain cached');
    });

    await t.test('[redis:del-error-resilient] Redis DEL error does not fail the route', async () => {
      mockRedis.setDelError(new Error('ECONNRESET simulated'));
      try {
        const r = await apiRequest(baseUrl, `/api/userstory/${storyA.id}`, {
          method: 'PATCH',
          token: poToken,
          body: { title: `Resilient Update ${suffix}` },
        });
        assert.equal(r.status, 200);
      } finally {
        mockRedis.setDelError(null);
      }
    });

    await t.test(
      '[redis:real-integration] Write & read back on real Redis when REDIS_URL_TEST is set',
      { skip: !process.env.REDIS_URL_TEST },
      async () => {
        const realClient = new Redis(process.env.REDIS_URL_TEST, cache.buildRedisOptions(process.env.REDIS_URL_TEST));
        const realCache = cache.createCacheManager({ client: realClient, enabled: true });
        const testKey = `test:scrum84:${suffix}:board-state`;
        try {
          const v1 = await realCache.getOrSet(testKey, 30, async () => ({ version: 1 }));
          assert.equal(v1.version, 1);
          await realCache.invalidate(testKey);
          const v2 = await realCache.getOrSet(testKey, 30, async () => ({ version: 2 }));
          assert.equal(v2.version, 2);
        } finally {
          await realClient.del(testKey).catch(() => {});
          await realCache.close();
        }
      }
    );
  } finally {
    // Cleanup DB test records
    const projectIds = [projectA?.id, projectB?.id, projectToDelete?.id].filter(Boolean);
    if (projectIds.length > 0) {
      await prisma.pokerRoom.deleteMany({ where: { projectId: { in: projectIds } } }).catch(() => {});
      await prisma.retroSession.deleteMany({ where: { projectId: { in: projectIds } } }).catch(() => {});
      const stories = await prisma.userStory.findMany({ where: { projectId: { in: projectIds } }, select: { id: true } }).catch(() => []);
      const storyIds = stories.map((s) => s.id);
      if (storyIds.length > 0) {
        const tasks = await prisma.task.findMany({ where: { storyId: { in: storyIds } }, select: { id: true } }).catch(() => []);
        const taskIds = tasks.map((tk) => tk.id);
        if (taskIds.length > 0) {
          await prisma.workLog.deleteMany({ where: { taskId: { in: taskIds } } }).catch(() => {});
        }
        await prisma.attachment.deleteMany({ where: { userStoryId: { in: storyIds } } }).catch(() => {});
        await prisma.comment.deleteMany({ where: { userStoryId: { in: storyIds } } }).catch(() => {});
        await prisma.task.deleteMany({ where: { storyId: { in: storyIds } } }).catch(() => {});
      }
      await prisma.userStory.deleteMany({ where: { projectId: { in: projectIds } } }).catch(() => {});
      await prisma.sprint.deleteMany({ where: { projectId: { in: projectIds } } }).catch(() => {});
      await prisma.projectMember.deleteMany({ where: { projectId: { in: projectIds } } }).catch(() => {});
      await prisma.project.deleteMany({ where: { id: { in: projectIds } } }).catch(() => {});
    }
    const userIds = [poUser?.id, devUser?.id, outsiderUser?.id].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {});
      await prisma.activityLog.deleteMany({ where: { actorId: { in: userIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => {});
    }

    await prisma.$disconnect();
    await new Promise((resolve) => server.close(resolve));
  }
});

