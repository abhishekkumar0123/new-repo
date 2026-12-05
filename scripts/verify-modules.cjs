#!/usr/bin/env node
/**
 * Dependency-free verification for the pure cloud and learning module logic.
 * The TypeScript libraries are compiled to .module-tests/ and tested locally.
 * No network calls, browser APIs beyond a tiny localStorage stub, or cloud
 * credentials are used.
 */
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, ".module-tests");

fs.rmSync(outDir, { recursive: true, force: true });
execFileSync(
  process.execPath,
  [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.test.json"],
  { cwd: root, stdio: "inherit" },
);

const load = (relative) => require(path.join(outDir, relative));
const cloud = {
  analyzer: load("cloud/analyzer.js"),
  export: load("cloud/export.js"),
  frameworks: load("cloud/frameworks.js"),
  integrations: load("cloud/integrations.js"),
  rules: load("cloud/rules.js"),
  sample: load("cloud/sample.js"),
  schema: load("cloud/schema.js"),
  stats: load("cloud/stats.js"),
  storage: load("cloud/storage.js"),
  types: load("cloud/types.js"),
  utils: load("cloud/utils.js"),
};
const learning = {
  certifications: load("learning/certifications.js"),
  labs: load("learning/labs.js"),
  paths: load("learning/paths.js"),
  planner: load("learning/planner.js"),
  quizzes: load("learning/quizzes.js"),
  resources: load("learning/resources.js"),
  schema: load("learning/schema.js"),
  stats: load("learning/stats.js"),
  storage: load("learning/storage.js"),
  types: load("learning/types.js"),
};

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}
function section(name) {
  console.log(`\n${name}`);
}
function assertHttps(url, label) {
  const parsed = new URL(url);
  assert.equal(parsed.protocol, "https:", `${label} must use https`);
  assert.ok(parsed.hostname.includes("."), `${label} must have a hostname`);
}

section("Cloud: untrusted input handling");
test("valid JSON parses with no warnings", () => {
  const result = cloud.utils.parseUntrustedJson('[{"name":"ok"}]');
  assert.deepEqual(result.value, [{ name: "ok" }]);
  assert.deepEqual(result.warnings, []);
});
test("invalid JSON and empty input are rejected", () => {
  assert.throws(() => cloud.utils.parseUntrustedJson(""), /Provide JSON/);
  assert.throws(() => cloud.utils.parseUntrustedJson("{bad"), /Could not parse JSON/);
});
test("unsafe keys are ignored and reported", () => {
  const result = cloud.utils.parseUntrustedJson('{"__proto__":{"polluted":true},"name":"safe"}');
  assert.ok(result.warnings.some((warning) => warning.includes("unsafe key")));
  assert.equal(Object.prototype.polluted, undefined);
});
test("credential-shaped material is reported and redacted", () => {
  const result = cloud.utils.parseUntrustedJson(
    '{"accessKey":"AKIA1234567890ABCDEF","name":"sample"}',
  );
  assert.ok(result.warnings.some((warning) => warning.includes("credential material")));
  assert.equal(cloud.utils.redactValue("password", "hunter2"), "[redacted]");
});
test("oversized inputs, nodes, strings, and depth are rejected", () => {
  assert.throws(
    () => cloud.utils.parseUntrustedJson(JSON.stringify({ data: "x".repeat(513 * 1024) })),
    /too large/,
  );
  assert.throws(
    () => cloud.utils.parseUntrustedJson(JSON.stringify(Array.from({ length: 20001 }, () => 1))),
    /too many nodes/,
  );
  assert.throws(
    () => cloud.utils.parseUntrustedJson(JSON.stringify({ data: "x".repeat(20001) })),
    /too long/,
  );
  let deep = null;
  for (let index = 0; index < 45; index += 1) deep = { child: deep };
  assert.throws(() => cloud.utils.parseUntrustedJson(JSON.stringify(deep)), /too deep/);
});
test("public CIDRs, admin ports, wildcards, and principals are recognized", () => {
  assert.equal(cloud.utils.isPublicCidr("0.0.0.0/0"), true);
  assert.equal(cloud.utils.isPublicCidr("10.0.0.0/8"), false);
  assert.equal(cloud.utils.isAdminPort("22"), true);
  assert.equal(cloud.utils.isAdminPort("443"), false);
  assert.equal(cloud.utils.hasFullWildcard(["*:*"]), true);
  assert.equal(cloud.utils.hasServiceWildcard(["s3:*"]), true);
  assert.equal(cloud.utils.isPublicPrincipal("AllUsers"), true);
});

section("Cloud: offline detection");
const sample = cloud.analyzer.analyzeConfiguration(cloud.sample.EXAMPLE_CONFIG_TEXT);
test("illustrative sample produces structured findings only", () => {
  assert.equal(sample.resourceCount, 11);
  assert.equal(sample.findings.length, 20);
  assert.deepEqual(sample.warnings, []);
  for (const finding of sample.findings) {
    assert.ok(finding.id && finding.ruleId && finding.title && finding.resource);
    assert.ok(cloud.types.CLOUD_PROVIDERS.includes(finding.provider));
    assert.ok(cloud.types.FINDING_CATEGORIES.includes(finding.category));
    assert.ok(cloud.types.CLOUD_SEVERITIES.includes(finding.severity));
    assert.ok(finding.evidence && finding.explanation && finding.remediation);
    assert.ok(finding.references.length > 0);
    assert.ok(finding.mappings.length > 0);
  }
  assert.equal(new Set(sample.findings.map((finding) => finding.id)).size, sample.findings.length);
});
test("all requested detection categories are covered", () => {
  const categories = new Set(sample.findings.map((finding) => finding.category));
  for (const category of cloud.types.FINDING_CATEGORIES) {
    assert.ok(categories.has(category), `missing category: ${category}`);
  }
});
test("critical severity is reserved for high-risk patterns", () => {
  const critical = sample.findings.filter((finding) => finding.severity === "Critical");
  assert.ok(critical.length > 0);
  assert.ok(critical.length < sample.findings.length);
  assert.ok(
    critical.some(
      (finding) =>
        finding.category === "Public Access" || finding.category === "IAM & Permissions",
    ),
  );
});
test("severity overrides apply to explicit BlockPublicPolicy false", () => {
  const result = cloud.analyzer.analyzeConfiguration(
    JSON.stringify({
      kind: "aws-s3-bucket",
      BucketName: "severity-check",
      PublicAccessBlockConfiguration: { BlockPublicPolicy: false },
    }),
  );
  const finding = result.findings.find((item) => item.ruleId === "CLOUD-PUB-001");
  assert.ok(finding);
  assert.equal(finding.severity, "Critical");
});
test("unrecognized configurations do not produce fabricated findings", () => {
  const result = cloud.analyzer.analyzeConfiguration('[{"name":"unknown","value":1}]');
  assert.equal(result.findings.length, 0);
  assert.equal(result.resourceCount, 0);
  assert.ok(result.warnings.some((warning) => warning.includes("No supported")));
});
test("every rule declares evidence, explanation, remediation, references, and mappings", () => {
  for (const rule of cloud.rules.DETECTION_RULES) {
    assert.ok(rule.id && rule.title && rule.kinds.length > 0);
    assert.ok(rule.explanation && rule.remediation);
    assert.ok(rule.references.length > 0);
    assert.ok(rule.mappings.length > 0);
  }
});

section("Cloud: framework mappings and references");
test("mappings are indicative and omit exact CIS control numbers", () => {
  const mappings = cloud.frameworks.indicativeMappings("access", "AWS");
  assert.equal(mappings.length, 5);
  const cis = mappings.find((item) => item.framework === "CIS Benchmarks");
  assert.ok(cis);
  assert.doesNotMatch(cis.reference, /\b\d+\.\d+\.\d+\b/);
  assert.match(cis.reference, /check the current version/i);
  for (const mapping of mappings) {
    assert.match(mapping.note, /indicative|orientation|verify|follow|not a formal/i);
    if (mapping.url) assertHttps(mapping.url, mapping.framework);
  }
});
test("official cloud and framework sources use https", () => {
  for (const [provider, references] of Object.entries(cloud.frameworks.PROVIDER_SOURCES)) {
    for (const reference of references) assertHttps(reference.url, `${provider}: ${reference.label}`);
  }
  for (const reference of cloud.frameworks.CLOUD_SOURCES) {
    assertHttps(reference.url, reference.label);
  }
});
test("sample findings carry valid official reference URLs", () => {
  for (const finding of sample.findings) {
    for (const reference of finding.references) assertHttps(reference.url, reference.label);
  }
});

section("Cloud: filters, sorting, pagination, and statistics");
const baseFilters = {
  query: "",
  provider: "All",
  category: "All",
  severity: "All",
  status: "All",
  sortKey: "severity",
  sortOrder: "asc",
  page: 1,
  pageSize: 10,
};
test("statistics count severities, statuses, categories, providers, and frameworks", () => {
  const stats = cloud.stats.computeCloudStats(sample.findings);
  assert.equal(stats.total, 20);
  assert.equal(stats.critical, 4);
  assert.equal(stats.high, 6);
  assert.equal(stats.unresolved, 20);
  assert.equal(stats.byCategory.find((item) => item.category === "Public Access").count, 4);
  assert.equal(stats.byProvider.find((item) => item.provider === "AWS").count > 0, true);
  assert.equal(stats.byFramework.some((item) => item.count > 0), true);
});
test("search and all filters narrow findings", () => {
  assert.ok(cloud.stats.filterAndSortFindings(sample.findings, { ...baseFilters, query: "CLOUD-PUB" }).length > 0);
  assert.equal(cloud.stats.filterAndSortFindings(sample.findings, { ...baseFilters, query: "no-such-token" }).length, 0);
  for (const finding of cloud.stats.filterAndSortFindings(sample.findings, { ...baseFilters, provider: "AWS" })) {
    assert.equal(finding.provider, "AWS");
  }
  for (const finding of cloud.stats.filterAndSortFindings(sample.findings, { ...baseFilters, category: "Encryption" })) {
    assert.equal(finding.category, "Encryption");
  }
  for (const finding of cloud.stats.filterAndSortFindings(sample.findings, { ...baseFilters, severity: "Critical" })) {
    assert.equal(finding.severity, "Critical");
  }
});
test("severity sorting respects both directions", () => {
  const rank = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
  const asc = cloud.stats.filterAndSortFindings(sample.findings, baseFilters);
  const desc = cloud.stats.filterAndSortFindings(sample.findings, { ...baseFilters, sortOrder: "desc" });
  assert.ok(rank[asc[0].severity] <= rank[asc[asc.length - 1].severity]);
  assert.ok(rank[desc[0].severity] >= rank[desc[desc.length - 1].severity]);
  const byResource = cloud.stats.filterAndSortFindings(sample.findings, {
    ...baseFilters,
    sortKey: "resource",
  });
  const resources = byResource.map((finding) => finding.resource.toLowerCase());
  assert.deepEqual(resources, [...resources].sort((a, b) => a.localeCompare(b)));
});
test("pagination clamps pages and page sizes", () => {
  const page2 = cloud.stats.paginateFindings(sample.findings, 2, 5);
  assert.equal(page2.page, 2);
  assert.equal(page2.pageCount, 4);
  assert.equal(page2.items.length, 5);
  assert.equal(page2.start, 6);
  const clamped = cloud.stats.paginateFindings(sample.findings, 999, 10);
  assert.equal(clamped.page, clamped.pageCount);
  const empty = cloud.stats.paginateFindings([], 1, 10);
  assert.equal(empty.pageCount, 1);
  assert.equal(empty.total, 0);
});

section("Cloud: validation, remediation, export, and integrations");
test("generated findings pass the cloud zod schemas", () => {
  for (const finding of sample.findings) {
    const parsed = cloud.schema.analyzedFindingSchema.safeParse(finding);
    assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
  }
  const state = cloud.schema.cloudStateSchema.safeParse({ findings: sample.findings, runs: [] });
  assert.equal(state.success, true);
});
test("remediation input validates status and lengths", () => {
  assert.equal(
    cloud.schema.remediationInputSchema.safeParse({
      findingId: "f1",
      status: "In Progress",
      owner: "analyst",
      notes: "reviewing",
    }).success,
    true,
  );
  assert.equal(
    cloud.schema.remediationInputSchema.safeParse({
      findingId: "f1",
      status: "Unknown",
      owner: "",
      notes: "",
    }).success,
    false,
  );
});
test("CSV export guards formula injection and text report includes caveat", () => {
  const csv = cloud.export.findingsCsv(sample.findings);
  assert.match(csv, /Finding ID/);
  assert.match(cloud.export.toCsv([["=cmd", "+sum", "@ref"]]), /"'=cmd","'\+sum","'@ref"/);
  assert.equal(cloud.export.safeFilename("My Report!!"), "my-report");
  const report = cloud.export.cloudReportText({ findings: sample.findings, runs: [] });
  assert.match(report, /OFFLINE CLOUD CONFIGURATION REVIEW/);
  assert.match(report, /not a live cloud scan/);
  assert.match(report, /Indicative alignment|indicative study/i);
});
test("integration links stay inside known portfolio routes", () => {
  const links = cloud.integrations.buildCloudIntegrationLinks(sample.findings[0]);
  assert.ok(links.length >= 2);
  const allowed = new Set([
    "/compliance-center", "/incident-response", "/siem-analyzer",
    "/attack-surface", "/pcap-analyzer", "/vulnerabilities",
  ]);
  for (const link of links) assert.ok(allowed.has(link.href), `unknown route ${link.href}`);
  const generic = cloud.integrations.buildCloudIntegrationLinks(null);
  assert.equal(generic.length, 3);
});

section("Learning: catalog integrity and safe resources");
test("eleven sequenced paths contain complete lessons and valid links", () => {
  assert.equal(learning.paths.LEARNING_PATHS.length, 11);
  const ids = new Set();
  for (const item of learning.paths.LEARNING_PATHS) {
    assert.ok(!ids.has(item.id), `duplicate path ${item.id}`);
    ids.add(item.id);
    assert.ok(item.lessons.length > 0);
    item.lessons.forEach((lesson, index) => {
      assert.equal(lesson.sequence, index + 1);
      assert.ok(lesson.estimatedMinutes >= 5);
      assert.ok(lesson.objectives.length > 0);
      assert.ok(lesson.exercises.length > 0);
      assert.ok(lesson.tools.length > 0);
      assert.ok(lesson.resourceIds.length > 0);
      for (const resourceId of lesson.resourceIds) {
        assert.ok(learning.resources.findResource(resourceId), `missing resource ${resourceId}`);
      }
    });
    for (const labId of item.labIds) assert.ok(learning.labs.findLab(labId), `missing lab ${labId}`);
    for (const certificationId of item.certificationIds) {
      assert.ok(learning.certifications.findCertification(certificationId), `missing cert ${certificationId}`);
    }
    for (const topicId of item.quizTopicIds) {
      assert.ok(learning.quizzes.QUIZ_TOPICS.some((topic) => topic.id === topicId), `missing topic ${topicId}`);
    }
  }
  const lessons = learning.paths.allLessons().map((item) => item.lesson);
  assert.equal(lessons.length, 44);
  assert.equal(new Set(lessons.map((lesson) => lesson.id)).size, lessons.length);
});
test("eight labs are simulated, safe, and fully linked", () => {
  assert.equal(learning.labs.LABS.length, 8);
  for (const lab of learning.labs.LABS) {
    assert.ok(learning.types.LEARNING_PATH_IDS.includes(lab.pathId));
    assert.ok(lab.objectives.length > 0);
    assert.ok(lab.steps.length > 0);
    assert.equal(new Set(lab.steps).size, lab.steps.length);
    assert.ok(lab.expectedObservations.length > 0);
    assert.match(lab.safety, /no |not |simulated|supplied|hand-written/i);
    for (const resourceId of lab.resourceIds) {
      assert.ok(learning.resources.findResource(resourceId), `missing resource ${resourceId}`);
    }
  }
});
test("twelve certifications are paid exams with verified https links and free prep", () => {
  assert.equal(learning.certifications.CERTIFICATIONS.length, 12);
  for (const cert of learning.certifications.CERTIFICATIONS) {
    assert.equal(cert.examCost, "Paid exam");
    assert.match(cert.examNote, /Paid exam|Paid certification/i);
    assertHttps(cert.officialUrl, cert.name);
    assert.ok(cert.freePrepIds.length > 0);
    const prepResources = cert.freePrepIds.map((resourceId) => {
      const resource = learning.resources.findResource(resourceId);
      assert.ok(resource, `missing resource ${resourceId}`);
      return resource;
    });
    assert.ok(
      prepResources.some((resource) => resource.cost !== "Paid exam"),
      `${cert.name} needs at least one clearly free preparation resource`,
    );
    for (const pathId of cert.relatedPathIds) {
      assert.ok(learning.types.LEARNING_PATH_IDS.includes(pathId));
    }
  }
  assert.match(learning.certifications.CERTIFICATION_COST_NOTE, /paid exam/i);
  assert.match(learning.certifications.CERTIFICATION_COST_NOTE, /does not award, renew, or verify/i);
});
test("all learning resources use official https URLs", () => {
  assert.equal(learning.resources.LEARNING_RESOURCES.length, 35);
  for (const resource of learning.resources.LEARNING_RESOURCES) {
    assert.ok(learning.types.RESOURCE_COSTS.includes(resource.cost));
    assert.equal(resource.official, true);
    assertHttps(resource.url, resource.id);
  }
  assert.match(learning.resources.RESOURCE_VERIFICATION_NOTE, /Free learning does not include paid exams/);
});

section("Learning: quiz engine");
test("quiz questions are original, complete, and consistent", () => {
  assert.equal(learning.quizzes.QUIZ_QUESTIONS.length, 43);
  const ids = new Set();
  for (const question of learning.quizzes.QUIZ_QUESTIONS) {
    assert.ok(!ids.has(question.id), `duplicate question ${question.id}`);
    ids.add(question.id);
    assert.ok(learning.quizzes.QUIZ_TOPICS.some((topic) => topic.id === question.topicId));
    assert.ok(learning.types.LEARNING_PATH_IDS.includes(question.pathId));
    assert.ok(learning.types.DIFFICULTIES.includes(question.difficulty));
    assert.ok(question.prompt && question.explanation);
    assert.equal(question.answers.length, 4);
    const answerIds = new Set(question.answers.map((answer) => answer.id));
    assert.equal(answerIds.size, 4);
    assert.ok(answerIds.has(question.correctAnswerId));
    for (const answer of question.answers) assert.ok(answer.explanation);
  }
});
test("topic and difficulty filtering works", () => {
  assert.equal(learning.quizzes.questionsForTopic("networking", "Mixed").length, 4);
  assert.equal(learning.quizzes.questionsForTopic("networking", "Beginner").length, 2);
  assert.equal(learning.quizzes.questionsForTopic("missing", "Mixed").length, 0);
});
test("quiz scoring and explanations are correct", () => {
  const questions = learning.quizzes.questionsForTopic("networking", "Mixed");
  const perfect = Object.fromEntries(questions.map((question) => [question.id, question.correctAnswerId]));
  const full = learning.quizzes.scoreAnswers(questions, perfect);
  assert.equal(full.correct, 4);
  assert.equal(full.total, 4);
  assert.equal(full.score, 100);
  assert.equal(full.details.every((detail) => detail.isCorrect), true);
  const empty = learning.quizzes.scoreAnswers(questions, {});
  assert.equal(empty.score, 0);
  const half = learning.quizzes.scoreAnswers(questions.slice(0, 2), { [questions[0].id]: questions[0].correctAnswerId });
  assert.equal(half.score, 50);
  const subnet = learning.quizzes.QUIZ_QUESTIONS.find((question) => question.id === "n-3");
  assert.equal(subnet.correctAnswerId, "b");
  assert.equal(subnet.answers.find((answer) => answer.id === subnet.correctAnswerId).text, "62");
});

section("Learning: progress, planner, and persistence");
test("empty progress reports catalog totals and zero achievements", () => {
  const stats = learning.stats.computeLearningStats(learning.stats.EMPTY_LEARNING_STATE);
  assert.equal(stats.lessonsCompleted, 0);
  assert.equal(stats.lessonsTotal, 44);
  assert.equal(stats.labsTotal, 8);
  assert.equal(stats.quizAccuracy, 0);
  assert.equal(stats.activeDays, 0);
  assert.equal(stats.currentStreak, 0);
});
test("lesson and lab progress updates feed the dashboard", () => {
  const firstPath = learning.paths.LEARNING_PATHS[0];
  const firstLab = learning.labs.LABS[0];
  const state = {
    ...learning.stats.EMPTY_LEARNING_STATE,
    lessonProgress: [{
      lessonId: firstPath.lessons[0].id,
      completed: true,
      notes: "done",
      completedAt: new Date().toISOString(),
    }],
    labProgress: [{
      labId: firstLab.id,
      completedSteps: firstLab.steps.map((_, index) => learning.labs.labStepId(firstLab.id, index)),
      notes: "",
      completedAt: new Date().toISOString(),
    }],
  };
  const touched = learning.stats.touchActivity(state);
  const stats = learning.stats.computeLearningStats(touched);
  assert.equal(stats.lessonsCompleted, 1);
  assert.equal(stats.labsCompleted, 1);
  assert.equal(stats.stepsCompleted, firstLab.steps.length);
  assert.equal(stats.activeDays, 1);
  assert.equal(stats.currentStreak, 1);
  const progress = learning.stats.pathProgress(firstPath, touched);
  assert.equal(progress.completed, 1);
  assert.equal(progress.total, firstPath.lessons.length);
  assert.equal(progress.percent, 25);
  assert.equal(learning.stats.formatDisplayDate("invalid"), "invalid");
});
test("quiz attempts track accuracy and latest result", () => {
  const attempts = [
    { id: "old", topicId: "networking", pathId: "networking-essentials", difficulty: "Mixed", answers: {}, correct: 1, total: 4, score: 25, completedAt: "2020-01-01T00:00:00.000Z" },
    { id: "new", topicId: "networking", pathId: "networking-essentials", difficulty: "Mixed", answers: {}, correct: 3, total: 4, score: 75, completedAt: "2026-01-01T00:00:00.000Z" },
  ];
  const stats = learning.stats.computeLearningStats({ ...learning.stats.EMPTY_LEARNING_STATE, quizAttempts: attempts });
  assert.equal(stats.quizAttempts, 2);
  assert.equal(stats.quizQuestionsAnswered, 8);
  assert.equal(stats.quizCorrect, 4);
  assert.equal(stats.quizAccuracy, 50);
  assert.equal(learning.stats.latestQuizAttempt({ ...learning.stats.EMPTY_LEARNING_STATE, quizAttempts: attempts }).id, "new");
  assert.equal(learning.stats.latestQuizAttempt({ ...learning.stats.EMPTY_LEARNING_STATE, quizAttempts: attempts }, "linux"), null);
});
test("study planner builds valid, bounded, scheduled tasks", () => {
  const plan = learning.planner.generatePlan({
    label: "Test plan",
    hoursPerWeek: 4,
    weeks: 8,
    pathId: "security-foundations",
    certificationId: "aws-security-specialty",
  }, new Date("2026-01-01T00:00:00.000Z"));
  assert.ok(plan.tasks.length > 0);
  assert.ok(plan.tasks.length <= 500);
  assert.ok(plan.tasks.some((task) => task.type === "lesson"));
  assert.ok(plan.tasks.some((task) => task.type === "lab"));
  assert.ok(plan.tasks.some((task) => task.type === "quiz"));
  assert.ok(plan.tasks.some((task) => task.type === "review"));
  for (const task of plan.tasks) {
    assert.match(task.dueDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(task.minutes >= 5 && task.minutes <= 1440);
    assert.equal(task.completed, false);
    assert.ok(learning.types.PLANNER_TASK_TYPES.includes(task.type));
  }
  const totals = learning.stats.plannerTotals(plan);
  assert.equal(totals.done, 0);
  assert.equal(totals.total, plan.tasks.length);
  assert.equal(totals.percent, 0);
  const clamped = learning.planner.generatePlan({
    label: "", hoursPerWeek: 999, weeks: 999, pathId: "", certificationId: "",
  });
  assert.equal(clamped.hoursPerWeek, 80);
  assert.equal(clamped.weeks, 104);
  assert.equal(clamped.tasks.length, 1);
});
test("learning schemas validate and reject malformed progress", () => {
  assert.equal(learning.schema.learningStateSchema.safeParse(learning.stats.EMPTY_LEARNING_STATE).success, true);
  const invalid = {
    ...learning.stats.EMPTY_LEARNING_STATE,
    quizAttempts: [{
      id: "bad", topicId: "networking", pathId: "not-a-path", difficulty: "Mixed",
      answers: {}, correct: 1, total: 1, score: 100, completedAt: "2026-01-01T00:00:00.000Z",
    }],
  };
  assert.equal(learning.schema.learningStateSchema.safeParse(invalid).success, false);
  assert.equal(learning.schema.learningGoalSchema.safeParse({
    id: "g1", text: "Study", targetDate: "", completed: false,
  }).success, true);
});
test("normalization deduplicates and caps progress records", () => {
  const lesson = { lessonId: "l1", completed: true, notes: "", completedAt: "2026-01-01T00:00:00.000Z" };
  const normalized = learning.storage.normalizeLearningState({
    ...learning.stats.EMPTY_LEARNING_STATE,
    lessonProgress: [lesson, { ...lesson }],
    activityDates: ["2026-01-01", "2026-01-01", "2025-01-01"],
  });
  assert.equal(normalized.lessonProgress.length, 1);
  assert.deepEqual(normalized.activityDates, ["2025-01-01", "2026-01-01"]);
});
test("mergeRemoteState treats remote progress as authoritative", () => {
  const local = {
    ...learning.stats.EMPTY_LEARNING_STATE,
    goals: [{ id: "local", text: "Local", targetDate: "", completed: false }],
  };
  const remote = {
    ...learning.stats.EMPTY_LEARNING_STATE,
    goals: [{ id: "remote", text: "Remote", targetDate: "", completed: true }],
  };
  assert.equal(learning.storage.mergeRemoteState(local, null).goals[0].id, "local");
  assert.equal(learning.storage.mergeRemoteState(local, remote).goals[0].id, "remote");
  assert.equal(cloud.storage.mergeRemoteState({ findings: [sample.findings[0]], runs: [] }, cloud.storage.EMPTY_CLOUD_STATE).findings.length, 0);
});

function createLocalStorageStub() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function createFakeSupabase({ findingRows = [], runRows = [], payload = null, error = null } = {}) {
  const calls = [];
  const makeQuery = (table, rows) => ({
    _filters: {},
    select() { return this; },
    eq(column, value) { this._filters[column] = value; return this; },
    order() { return this; },
    limit() { return this; },
    then(resolve) {
      assert.equal(this._filters.user_id, "user-1", `${table} query must be user scoped`);
      resolve({ data: rows.slice(), error });
    },
    delete() { return this; },
    upsert(row, options) {
      calls.push({ table, row, options });
      return Promise.resolve({ error });
    },
  });
  return {
    calls,
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1", email: "user@example.test" } }, error: null }),
    },
    from(table) {
      if (table === "cloud_posture_findings") return makeQuery(table, findingRows);
      if (table === "cloud_posture_runs") return makeQuery(table, runRows);
      if (table === "learning_hub_state") {
        return {
          select() {
            return {
              eq(column, value) {
                assert.equal(column, "user_id");
                assert.equal(value, "user-1");
                return {
                  maybeSingle: async () => ({ data: payload ? { payload } : null, error }),
                };
              },
            };
          },
          upsert(row, options) {
            calls.push({ table, row, options });
            return Promise.resolve({ error });
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
}

async function asyncTests() {
  section("Persistence: local and signed-in sync");
  const previousWindow = global.window;
  global.window = { localStorage: createLocalStorageStub() };

  const cloudWriteError = cloud.storage.writeLocalState({ findings: sample.findings, runs: [] });
  assert.equal(cloudWriteError, null);
  assert.equal(cloud.storage.readLocalState().findings.length, 20);
  assert.equal(cloud.storage.normalizeCloudState({ findings: [sample.findings[0], sample.findings[0]], runs: [] }).findings.length, 1);

  const learningState = learning.stats.touchActivity({
    ...learning.stats.EMPTY_LEARNING_STATE,
    goals: [{ id: "goal-1", text: "Finish a path", targetDate: "", completed: false }],
  });
  assert.equal(learning.storage.writeLocalState(learningState), null);
  assert.equal(learning.storage.readLocalState().goals[0].id, "goal-1");
  global.window.localStorage.setItem("security-learning:state:v1", "{bad json");
  assert.equal(learning.storage.readLocalState().goals.length, 0);

  const cloudSupabase = createFakeSupabase();
  await cloud.storage.upsertRemoteFinding(cloudSupabase, "user-1", sample.findings[0]);
  assert.equal(cloudSupabase.calls[0].table, "cloud_posture_findings");
  assert.equal(cloudSupabase.calls[0].row.user_id, "user-1");
  assert.equal(cloudSupabase.calls[0].row.rule_id, sample.findings[0].ruleId);
  assert.equal(await cloud.storage.getAuthenticatedUser(cloudSupabase).then((user) => user.id), "user-1");

  const learningSupabase = createFakeSupabase({
    payload: learning.stats.EMPTY_LEARNING_STATE,
  });
  await learning.storage.upsertRemoteState(learningSupabase, "user-1", learningState);
  assert.equal(learningSupabase.calls[0].table, "learning_hub_state");
  assert.equal(learningSupabase.calls[0].row.id, "user-1");
  assert.equal(learningSupabase.calls[0].row.user_id, "user-1");
  assert.equal(learningSupabase.calls[0].row.payload.goals[0].id, "goal-1");
  const loaded = await learning.storage.loadRemoteState(learningSupabase, "user-1");
  assert.ok(loaded);
  assert.equal(loaded.goals.length, 0);

  if (previousWindow === undefined) delete global.window;
  else global.window = previousWindow;

  console.log(`\n  ok  local storage and Supabase sync helpers (${passed + 1} checks total)`);
  console.log(`\nAll module checks passed (${passed + 1}).`);
}

asyncTests().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
