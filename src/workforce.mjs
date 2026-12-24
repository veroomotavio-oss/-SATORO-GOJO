// Slice 4 — AI workforce: agents, assignment, job queue, run history.
//
// Pure state machine over a plain queue object:
//   { jobs: [], runs: [], deliverables: [] }
// No timers, no network, no background execution in this module. A job
// "running" here means a caller (app screen today, a real worker later)
// claimed it; completing a job records a deliverable record only.
// External effects (sending, posting, publishing, spending, contacting)
// are NEVER performed here and cannot even be recorded as done without
// an owner approval receipt naming that exact action.

const clone = (value) => JSON.parse(JSON.stringify(value));

export const AGENTS = Object.freeze([
  Object.freeze({
    id: 'ceo', name: 'CEO Agent',
    responsibility: 'Turns the owner goal into a coordinated plan and assigns specialist workstreams.',
    externalActions: [],
  }),
  Object.freeze({
    id: 'research', name: 'Research Agent',
    responsibility: 'Market, customer, competitor and opportunity research with sources.',
    externalActions: [],
  }),
  Object.freeze({
    id: 'website', name: 'Website Agent',
    responsibility: 'Website structure, copy, landing-page and catalogue drafts.',
    externalActions: ['publish_website', 'register_domain', 'connect_checkout'],
  }),
  Object.freeze({
    id: 'marketing', name: 'Marketing Agent',
    responsibility: 'Content calendars, campaign concepts and audience growth planning.',
    externalActions: ['post_content', 'send_campaign', 'spend_on_ads'],
  }),
  Object.freeze({
    id: 'sales', name: 'Sales Agent',
    responsibility: 'Offer design, customer journey and enquiry workflow planning.',
    externalActions: ['send_message', 'send_quote', 'accept_order'],
  }),
  Object.freeze({
    id: 'finance', name: 'Finance Agent',
    responsibility: 'Budget assumptions, pricing, cost tracking and performance planning.',
    externalActions: ['make_payment', 'issue_refund'],
  }),
]);

export const JOB_STATUSES = Object.freeze([
  'Queued', 'Scheduled', 'Running', 'RetryScheduled',
  'Blocked', 'Completed', 'Failed', 'Cancelled',
]);

const PRIORITY_RANK = Object.freeze({ High: 0, Medium: 1, Low: 2 });
const ACTIVE_STATUSES = ['Queued', 'Scheduled', 'RetryScheduled'];

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  return value.trim();
}

function optionalIso(value, label) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new TypeError(`${label} must be an ISO date-time string or null`);
  }
  return new Date(value).toISOString();
}

function nowIso(options) {
  return optionalIso(options?.now ?? new Date().toISOString(), 'options.now');
}

let fallbackCounter = 0;
function makeId(options, prefix) {
  if (options?.idFactory) return requireText(String(options.idFactory(prefix)), 'idFactory result');
  if (options?.id) return requireText(options.id, 'options.id');
  fallbackCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
}

export function getAgent(agentId) {
  const agent = AGENTS.find((a) => a.id === agentId);
  if (!agent) {
    throw new Error(`Unknown agent: ${agentId}. Expected one of: ${AGENTS.map((a) => a.id).join(', ')}.`);
  }
  return agent;
}

export function createQueue() {
  return { jobs: [], runs: [], deliverables: [] };
}

function requireQueue(queue) {
  requireObject(queue, 'queue');
  for (const key of ['jobs', 'runs', 'deliverables']) {
    if (!Array.isArray(queue[key])) throw new TypeError(`queue.${key} must be an array`);
  }
  return queue;
}

/**
 * Create an assignment/job for an agent. `deliverable` describes what the
 * job must produce (a record), e.g. { kind: 'plan', title: 'Launch plan' }.
 * `externalAction`, if set, names an outside-world effect that will need
 * an approval receipt before the job can complete.
 */
export function createJob(input, options = {}) {
  requireObject(input, 'input');
  const agent = getAgent(requireText(input.agentId, 'input.agentId'));
  const priority = input.priority ?? 'Medium';
  if (!(priority in PRIORITY_RANK)) {
    throw new TypeError('priority must be one of: Low, Medium, High');
  }
  const deliverable = requireObject(input.deliverable, 'input.deliverable');
  const maxRetries = input.maxRetries ?? 2;
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 10) {
    throw new TypeError('maxRetries must be an integer between 0 and 10');
  }
  const createdAt = nowIso(options);
  const scheduledFor = optionalIso(input.scheduledFor, 'input.scheduledFor');
  const externalAction = input.externalAction ? requireText(input.externalAction, 'input.externalAction') : null;
  return {
    id: input.id ? requireText(input.id, 'input.id') : makeId(options, 'job'),
    agentId: agent.id,
    owner: agent.id, // assignment owner = responsible agent role
    title: requireText(input.title, 'input.title'),
    projectId: input.projectId ? requireText(input.projectId, 'input.projectId') : null,
    taskId: input.taskId ? requireText(input.taskId, 'input.taskId') : null,
    priority,
    deadline: optionalIso(input.deadline, 'input.deadline'),
    deliverableSpec: {
      kind: deliverable.kind ? requireText(deliverable.kind, 'deliverable.kind') : 'record',
      title: requireText(deliverable.title, 'deliverable.title'),
    },
    externalAction,
    requiresApproval: Boolean(externalAction),
    status: scheduledFor && Date.parse(scheduledFor) > Date.parse(createdAt) ? 'Scheduled' : 'Queued',
    scheduledFor,
    attempts: 0,
    maxRetries,
    claimedBy: null,
    claimedAt: null,
    lastError: null,
    createdAt,
    updatedAt: createdAt,
  };
}

export function enqueueJob(queue, job, options = {}) {
  const next = clone(requireQueue(queue));
  requireObject(job, 'job');
  requireText(job.id, 'job.id');
  getAgent(job.agentId);
  if (next.jobs.some((j) => j.id === job.id)) {
    throw new Error(`Job id already in queue: ${job.id}`);
  }
  next.jobs.push(clone(job));
  return next;
}

function findJob(queue, jobId) {
  const job = queue.jobs.find((j) => j.id === jobId);
  if (!job) throw new Error(`Unknown job: ${jobId}`);
  return job;
}

function recordRun(queue, job, outcome, at, detail) {
  queue.runs.push({
    id: `run-${job.id}-${job.attempts}-${queue.runs.length + 1}`,
    jobId: job.id,
    agentId: job.agentId,
    attempt: job.attempts,
    outcome, // 'claimed' | 'succeeded' | 'failed' | 'retry_scheduled' | 'recovered' | 'cancelled' | 'blocked'
    at,
    detail,
  });
}

function isDue(job, atMs) {
  return !job.scheduledFor || Date.parse(job.scheduledFor) <= atMs;
}

/**
 * Claim the next due job: highest priority first, then earliest deadline,
 * then oldest. Returns { queue, job } with job null when nothing is due.
 * Claiming only marks state — the caller does the work and reports back
 * via completeJob/failJob. Nothing executes inside this module.
 */
export function claimNextJob(queue, options = {}) {
  const next = clone(requireQueue(queue));
  const at = nowIso(options);
  const atMs = Date.parse(at);
  const workerId = options.workerId ? requireText(options.workerId, 'options.workerId') : 'local';
  const due = next.jobs
    .filter((j) => ACTIVE_STATUSES.includes(j.status) && isDue(j, atMs))
    .sort((a, b) =>
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
      || (Date.parse(a.deadline ?? '9999-12-31') - Date.parse(b.deadline ?? '9999-12-31'))
      || (Date.parse(a.createdAt) - Date.parse(b.createdAt)));
  if (!due.length) return { queue: next, job: null };
  const job = due[0];
  job.status = 'Running';
  job.attempts += 1;
  job.claimedBy = workerId;
  job.claimedAt = at;
  job.updatedAt = at;
  recordRun(next, job, 'claimed', at, `Claimed by ${workerId} (attempt ${job.attempts}).`);
  return { queue: next, job: clone(job) };
}

function validateApprovalReceipt(job, receipt) {
  if (!job.externalAction) return null;
  if (!receipt || typeof receipt !== 'object') {
    throw new Error(
      `Job "${job.title}" involves external action "${job.externalAction}" and cannot complete without an owner approval receipt.`,
    );
  }
  if (receipt.status !== 'Approved') {
    throw new Error(`Approval receipt for "${job.externalAction}" is not Approved (status: ${receipt.status ?? 'unknown'}).`);
  }
  if (receipt.action !== job.externalAction) {
    throw new Error(`Approval receipt covers "${receipt.action}", not this job's external action "${job.externalAction}".`);
  }
  return {
    approvalId: requireText(receipt.approvalId, 'approvalReceipt.approvalId'),
    action: receipt.action,
    decidedAt: optionalIso(receipt.decidedAt, 'approvalReceipt.decidedAt'),
  };
}

/**
 * Complete a Running job by recording its deliverable. The deliverable is
 * a record (title/kind/body/reference); any external effect must be named
 * in the job and covered by an approval receipt, and even then this module
 * only records that approval existed — it performs no external action.
 */
export function completeJob(queue, jobId, result, options = {}) {
  requireObject(result, 'result');
  const next = clone(requireQueue(queue));
  const job = findJob(next, jobId);
  if (job.status !== 'Running') {
    throw new Error(`Job ${jobId} is ${job.status}; only a Running job can complete. Claim it first.`);
  }
  const receipt = validateApprovalReceipt(job, result.approvalReceipt);
  const at = nowIso(options);
  const deliverableInput = requireObject(result.deliverable, 'result.deliverable');
  const deliverable = {
    id: deliverableInput.id ? requireText(deliverableInput.id, 'deliverable.id') : makeId(options, 'deliverable'),
    jobId: job.id,
    agentId: job.agentId,
    projectId: job.projectId,
    taskId: job.taskId,
    kind: deliverableInput.kind ? requireText(deliverableInput.kind, 'deliverable.kind') : job.deliverableSpec.kind,
    title: deliverableInput.title ? requireText(deliverableInput.title, 'deliverable.title') : job.deliverableSpec.title,
    body: typeof deliverableInput.body === 'string' ? deliverableInput.body : '',
    uri: deliverableInput.uri ? requireText(deliverableInput.uri, 'deliverable.uri') : null,
    status: 'recorded',
    externalEffect: job.externalAction ? `approved:${job.externalAction}` : 'none',
    approvalReceipt: receipt,
    createdAt: at,
  };
  next.deliverables.push(deliverable);
  job.status = 'Completed';
  job.claimedBy = null;
  job.updatedAt = at;
  job.lastError = null;
  recordRun(next, job, 'succeeded', at, `Deliverable recorded: ${deliverable.title}. External effect: ${deliverable.externalEffect}.`);
  return { queue: next, deliverable: clone(deliverable) };
}

/** Exponential backoff in ms for a 1-based attempt, capped. */
export function backoffMs(attempt, baseMs = 60000, capMs = 3600000) {
  if (!Number.isInteger(attempt) || attempt < 1) throw new TypeError('attempt must be a positive integer');
  return Math.min(capMs, baseMs * 2 ** (attempt - 1));
}

/**
 * Fail a Running job. Retries remain -> RetryScheduled with backoff;
 * otherwise Failed. The failure is always kept in run history.
 */
export function failJob(queue, jobId, failure, options = {}) {
  requireObject(failure, 'failure');
  const next = clone(requireQueue(queue));
  const job = findJob(next, jobId);
  if (job.status !== 'Running') {
    throw new Error(`Job ${jobId} is ${job.status}; only a Running job can fail.`);
  }
  const at = nowIso(options);
  const error = requireText(failure.error, 'failure.error');
  job.lastError = error;
  job.claimedBy = null;
  job.claimedAt = null;
  job.updatedAt = at;
  if (failure.retryable !== false && job.attempts <= job.maxRetries) {
    const delay = backoffMs(job.attempts, options.baseBackoffMs ?? 60000, options.maxBackoffMs ?? 3600000);
    job.status = 'RetryScheduled';
    job.scheduledFor = new Date(Date.parse(at) + delay).toISOString();
    recordRun(next, job, 'retry_scheduled', at, `Failed: ${error}. Retry ${job.attempts}/${job.maxRetries} at ${job.scheduledFor}.`);
  } else {
    job.status = 'Failed';
    job.scheduledFor = null;
    recordRun(next, job, 'failed', at, `Failed permanently after ${job.attempts} attempt(s): ${error}.`);
  }
  return next;
}

/** Park a job as Blocked (e.g. waiting on owner input or approval). */
export function blockJob(queue, jobId, reason, options = {}) {
  const next = clone(requireQueue(queue));
  const job = findJob(next, jobId);
  if (['Completed', 'Failed', 'Cancelled'].includes(job.status)) {
    throw new Error(`Job ${jobId} is ${job.status} and cannot be blocked.`);
  }
  const at = nowIso(options);
  job.status = 'Blocked';
  job.claimedBy = null;
  job.claimedAt = null;
  job.updatedAt = at;
  recordRun(next, job, 'blocked', at, requireText(reason, 'reason'));
  return next;
}

export function unblockJob(queue, jobId, options = {}) {
  const next = clone(requireQueue(queue));
  const job = findJob(next, jobId);
  if (job.status !== 'Blocked') throw new Error(`Job ${jobId} is ${job.status}, not Blocked.`);
  const at = nowIso(options);
  job.status = 'Queued';
  job.scheduledFor = null;
  job.updatedAt = at;
  recordRun(next, job, 'recovered', at, 'Unblocked and re-queued.');
  return next;
}

export function cancelJob(queue, jobId, options = {}) {
  const next = clone(requireQueue(queue));
  const job = findJob(next, jobId);
  if (['Completed', 'Cancelled'].includes(job.status)) {
    throw new Error(`Job ${jobId} is already ${job.status}.`);
  }
  const at = nowIso(options);
  job.status = 'Cancelled';
  job.claimedBy = null;
  job.updatedAt = at;
  recordRun(next, job, 'cancelled', at, options.reason ? requireText(options.reason, 'options.reason') : 'Cancelled.');
  return next;
}

/** (Re)schedule a not-yet-running job for a future time. */
export function scheduleJob(queue, jobId, scheduledFor, options = {}) {
  const next = clone(requireQueue(queue));
  const job = findJob(next, jobId);
  if (!ACTIVE_STATUSES.includes(job.status) && job.status !== 'Blocked') {
    throw new Error(`Job ${jobId} is ${job.status} and cannot be scheduled.`);
  }
  const at = nowIso(options);
  job.scheduledFor = optionalIso(scheduledFor, 'scheduledFor');
  job.status = job.scheduledFor && Date.parse(job.scheduledFor) > Date.parse(at) ? 'Scheduled' : 'Queued';
  job.updatedAt = at;
  return next;
}

/**
 * Recovery: jobs stuck in Running past their lease (worker died, app
 * closed) go back to Queued. Attempts already spent stay spent, so a
 * repeatedly-crashing job still exhausts retries via failJob/claim cycles
 * only when a caller reports failure; recovery itself is recorded.
 */
export function recoverStaleJobs(queue, options = {}) {
  const next = clone(requireQueue(queue));
  const at = nowIso(options);
  const leaseMs = options.leaseMs ?? 15 * 60 * 1000;
  if (!Number.isFinite(leaseMs) || leaseMs <= 0) throw new TypeError('leaseMs must be a positive number');
  const recovered = [];
  for (const job of next.jobs) {
    if (job.status !== 'Running') continue;
    const claimedMs = job.claimedAt ? Date.parse(job.claimedAt) : 0;
    if (Date.parse(at) - claimedMs < leaseMs) continue;
    job.status = 'Queued';
    job.scheduledFor = null;
    job.claimedBy = null;
    job.claimedAt = null;
    job.updatedAt = at;
    recordRun(next, job, 'recovered', at, 'Lease expired while Running; re-queued for recovery.');
    recovered.push(job.id);
  }
  return { queue: next, recovered };
}

export function queueStats(queue, options = {}) {
  requireQueue(queue);
  const atMs = Date.parse(nowIso(options));
  const byStatus = Object.fromEntries(JOB_STATUSES.map((s) => [s, 0]));
  const byAgent = Object.fromEntries(AGENTS.map((a) => [a.id, { open: 0, completed: 0, failed: 0 }]));
  let dueNow = 0;
  let overdue = 0;
  for (const job of queue.jobs) {
    byStatus[job.status] = (byStatus[job.status] ?? 0) + 1;
    const bucket = byAgent[job.agentId];
    if (bucket) {
      if (job.status === 'Completed') bucket.completed += 1;
      else if (job.status === 'Failed') bucket.failed += 1;
      else if (job.status !== 'Cancelled') bucket.open += 1;
    }
    if (ACTIVE_STATUSES.includes(job.status) && isDue(job, atMs)) dueNow += 1;
    if (job.deadline && !['Completed', 'Cancelled', 'Failed'].includes(job.status)
      && Date.parse(job.deadline) < atMs) overdue += 1;
  }
  const succeeded = queue.runs.filter((r) => r.outcome === 'succeeded').length;
  const failed = queue.runs.filter((r) => r.outcome === 'failed').length;
  return {
    total: queue.jobs.length,
    byStatus,
    byAgent,
    dueNow,
    overdue,
    deliverables: queue.deliverables.length,
    runs: { total: queue.runs.length, succeeded, failed },
  };
}

export function listRuns(queue, jobId) {
  requireQueue(queue);
  return queue.runs.filter((r) => !jobId || r.jobId === jobId).map((r) => clone(r));
}
