const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createPerfPrismaClient } = require('./perfDb');

const ITERATIONS = 5;

const QUERIES = [
  {
    id: 'Q1_board_stories_by_project_sprint',
    description: 'Board State: UserStory theo projectId + sprintId, ORDER BY backlogOrder ASC, title ASC',
    sql: `SELECT id FROM "UserStory" WHERE "projectId" = 'perf_proj_01' AND "sprintId" = 'perf_sprint_01' ORDER BY "backlogOrder" ASC, title ASC`
  },
  {
    id: 'Q2_tasks_by_story_ordered',
    description: 'Task list theo storyId, ORDER BY createdAt ASC',
    sql: `SELECT id FROM "Task" WHERE "storyId" = 'perf_story_0001' ORDER BY "createdAt" ASC`
  },
  {
    id: 'Q3_tasks_by_assignee_status',
    description: 'Lọc Task theo assigneeId + status, ORDER BY updatedAt DESC LIMIT 50',
    sql: `SELECT id FROM "Task" WHERE "assigneeId" = 'perf_user_1' AND status = 'IN_PROGRESS' ORDER BY "updatedAt" DESC LIMIT 50`
  },
  {
    id: 'Q4_search_tasks_in_project',
    description: 'Tìm kiếm Task theo projectId + title LIKE, ORDER BY updatedAt DESC LIMIT 5',
    sql: `SELECT t.id FROM "Task" t INNER JOIN "UserStory" us ON us.id = t."storyId" WHERE us."projectId" = 'perf_proj_01' AND t.title LIKE '%Auth%' ORDER BY t."updatedAt" DESC LIMIT 5`
  },
  {
    id: 'Q5_worklogs_by_task_ordered',
    description: 'WorkLog theo taskId, ORDER BY loggedAt DESC',
    sql: `SELECT id FROM "WorkLog" WHERE "taskId" = 'perf_task_00001' ORDER BY "loggedAt" DESC`
  },
  {
    id: 'Q6_burndown_hours_by_sprint',
    description: 'Báo cáo Burndown giờ theo sprintId (UserStory -> Task -> WorkLog)',
    sql: `SELECT t.id, t."estimateHours", COALESCE(SUM(w.hours), 0) AS logged_hours FROM "UserStory" us INNER JOIN "Task" t ON t."storyId" = us.id LEFT JOIN "WorkLog" w ON w."taskId" = t.id WHERE us."sprintId" = 'perf_sprint_01' GROUP BY t.id, t."estimateHours" ORDER BY t.id ASC`
  }
];

function collectPlanNodes(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  const nodeType = node['Node Type'];
  const relation = node['Relation Name'];
  const indexName = node['Index Name'];
  if (nodeType) {
    let label = nodeType;
    if (relation) label += ` on ${relation}`;
    if (indexName) label += ` (${indexName})`;
    out.push(label);
  }
  if (Array.isArray(node.Plans)) {
    for (const child of node.Plans) {
      collectPlanNodes(child, out);
    }
  }
  return out;
}

function summarizeScanType(planNodes) {
  const scans = planNodes.filter((n) => /Scan/i.test(n));
  if (scans.length === 0) return planNodes[0] || 'Unknown';
  return scans.join(' -> ');
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function hashOrderedIds(rows) {
  const ids = rows.map((r) => String(r.id)).join(',');
  return crypto.createHash('sha256').update(ids).digest('hex');
}

async function measureQuery(prisma, query) {
  const rows = await prisma.$queryRawUnsafe(query.sql);
  const count = rows.length;
  const orderedIdHash = hashOrderedIds(rows);

  const runsMs = [];
  let lastPlanNodes = [];
  let lastBuffers = {};

  for (let i = 0; i < ITERATIONS; i += 1) {
    const explainResult = await prisma.$queryRawUnsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.sql}`
    );
    const planRoot = Array.isArray(explainResult) ? explainResult[0]['QUERY PLAN'][0] : null;
    const execMs = Number(planRoot['Execution Time']);
    runsMs.push(execMs);
    if (i === ITERATIONS - 1 && planRoot && planRoot.Plan) {
      lastPlanNodes = collectPlanNodes(planRoot.Plan);
      lastBuffers = {
        sharedHitBlocks: planRoot.Plan['Shared Hit Blocks'] ?? 0,
        sharedReadBlocks: planRoot.Plan['Shared Read Blocks'] ?? 0
      };
    }
  }

  const measuredRunsMs = runsMs.slice(1); // Bỏ lần đầu (warmup)
  const medianMs = Number(median(measuredRunsMs).toFixed(3));
  const scanType = summarizeScanType(lastPlanNodes);

  return {
    id: query.id,
    description: query.description,
    sql: query.sql,
    count,
    orderedIdHash,
    iterationsTotal: ITERATIONS,
    runsMs,
    measuredRunsMs,
    medianExecutionTimeMs: medianMs,
    scanType,
    planNodes: lastPlanNodes,
    buffers: lastBuffers
  };
}

async function main() {
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const outFile = outArg ? outArg.split('=')[1] : 'perf_before.json';
  const outPath = path.resolve(__dirname, outFile);

  const { prisma, perfTarget } = createPerfPrismaClient();
  console.log(`[PERF-MEASURE] Target DB: ${perfTarget.dbName}, output: ${outFile}`);

  try {
    const results = [];
    for (const q of QUERIES) {
      const r = await measureQuery(prisma, q);
      results.push(r);
      console.log(
        `[PERF-MEASURE] ${r.id}: median=${r.medianExecutionTimeMs}ms | count=${r.count} | scan=${r.scanType}`
      );
    }

    const payload = {
      generatedAt: new Date().toISOString(),
      dbName: perfTarget.dbName,
      iterationsTotal: ITERATIONS,
      warmupDiscarded: 1,
      results
    };

    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`[PERF-MEASURE] Saved ${outPath}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

