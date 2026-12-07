import { createHmac, randomBytes } from 'node:crypto';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const EVENT_LIMIT = 5_000;
const RECENT_LIMIT = 120;
const MEMBER_RECENT_LIMIT = 12;
const MEMBER_SESSION_LIMIT = 5;
const SESSION_LIMIT = 100;
const SESSION_RECENT_LIMIT = 5;
const LOKI_RESPONSE_LIMIT = 24 * 1024 * 1024;
const LOKI_MAX_REQUESTS = 63;
const NANOSECONDS_PER_MILLISECOND = 1_000_000n;

export const WINDOWS = Object.freeze({
  '15m': { duration: 15 * MINUTE, bucket: MINUTE },
  '1h': { duration: HOUR, bucket: 5 * MINUTE },
  '6h': { duration: 6 * HOUR, bucket: 30 * MINUTE },
  '24h': { duration: 24 * HOUR, bucket: HOUR },
});

const eventTypes = [
  'user_prompt', 'api_request', 'api_error', 'tool_result', 'tool_decision',
  'assistant_response', 'compaction', 'subagent_completed', 'skill_activated', 'mcp_server_connection',
];
const eventTypeSet = new Set(eventTypes);
const metadataFields = [
  'event_name', 'session_id', 'user_account_uuid', 'user_id', 'user_email', 'model', 'tool_name',
  'success', 'status_code', 'duration_ms', 'ttft_ms', 'prompt_length', 'decision',
  'cost_usd', 'input_tokens', 'output_tokens',
  'cache_read_tokens', 'cache_creation_tokens', 'work_item_id',
];
const toolDecisions = new Set(['accept', 'reject', 'allow', 'deny']);
const tokenFields = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheCreationTokens'];
const knownTools = new Set([
  'Agent', 'AskUserQuestion', 'Bash', 'Edit', 'EnterPlanMode', 'ExitPlanMode',
  'Glob', 'Grep', 'LSP', 'MultiEdit', 'NotebookEdit', 'Read', 'Skill', 'Task',
  'TaskCreate', 'TaskGet', 'TaskList', 'TaskOutput', 'TaskStop', 'TaskUpdate',
  'TodoWrite', 'ToolSearch', 'WebFetch', 'WebSearch', 'Write',
]);

function ownRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function finiteNumber(value, maximum) {
  const number = typeof value === 'number' || typeof value === 'string' && value.trim()
    ? Number(value)
    : NaN;
  return Number.isFinite(number) && number >= 0 && number <= maximum ? number : undefined;
}

function pseudonym(key, namespace, raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 256) return undefined;
  const digest = createHmac('sha256', key).update(namespace).update('\0').update(raw)
    .digest('hex').slice(0, 16);
  return `${namespace}-${digest}`;
}

function safeModel(value) {
  if (typeof value !== 'string' || value.length > 55) return undefined;
  const officialName = /^(?:claude-(?:opus|sonnet|haiku|fable)-(?:\d{1,2}-){0,2}\d{1,2}|claude-(?:\d{1,2}-){1,3}(?:opus|sonnet|haiku|fable))(?:-\d{8})?$/;
  return officialName.test(value) ? value : undefined;
}

function safeTool(value) {
  if (typeof value !== 'string' || !value) return undefined;
  if (knownTools.has(value)) return value;
  return value.startsWith('mcp__') ? 'MCP' : 'Other';
}

function emailProfile(value) {
  if (typeof value !== 'string' || value.length > 254) return undefined;
  const match = /^([a-zA-Z0-9_+-]+(?:\.[a-zA-Z0-9_+-]+)*)@([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)$/.exec(value.trim());
  if (!match || match[1].length > 64) return undefined;

  const [, displayName, domain] = match;
  if (!domain.split('.').every((label) => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label))) {
    return undefined;
  }
  return { displayName, domain: domain.toLowerCase() };
}

function normalizeEvent(time, meta, key, demoMember) {
  const type = typeof meta.event_name === 'string'
    ? meta.event_name.replace(/^claude_code\./, '')
    : '';
  if (!eventTypeSet.has(type)) return undefined;

  const session = pseudonym(key, 'session', meta.session_id);
  const memberProfile = emailProfile(meta.user_email);
  const member = demoMember || pseudonym(key, 'member', meta.user_account_uuid)
    || pseudonym(key, 'member', meta.user_id)
    || (memberProfile && pseudonym(key, 'email-member', `${memberProfile.displayName}@${memberProfile.domain}`))
    || pseudonym(key, 'session-member', meta.session_id);
  const workItemId = typeof meta.work_item_id === 'string'
    && /^[A-Z][A-Z0-9]{0,23}-[0-9]{1,12}$/.test(meta.work_item_id)
    ? meta.work_item_id
    : undefined;
  const success = meta.success === 'true' || meta.success === true
    ? true
    : meta.success === 'false' || meta.success === false ? false : undefined;
  const status = finiteNumber(meta.status_code, 599);
  const promptLength = finiteNumber(meta.prompt_length, 100_000_000);

  return {
    time,
    type,
    session,
    member,
    memberProfile,
    workItemId,
    model: safeModel(meta.model),
    tool: safeTool(meta.tool_name),
    success,
    statusCode: Number.isInteger(status) && status >= 100 ? status : undefined,
    durationMs: finiteNumber(meta.duration_ms, 24 * HOUR),
    ttftMs: finiteNumber(meta.ttft_ms, 24 * HOUR),
    promptLength: Number.isInteger(promptLength) ? promptLength : undefined,
    decision: toolDecisions.has(meta.decision) ? meta.decision : undefined,
    costUsd: finiteNumber(meta.cost_usd, 10_000),
    inputTokens: finiteNumber(meta.input_tokens, 100_000_000),
    outputTokens: finiteNumber(meta.output_tokens, 100_000_000),
    cacheReadTokens: finiteNumber(meta.cache_read_tokens, 100_000_000),
    cacheCreationTokens: finiteNumber(meta.cache_creation_tokens, 100_000_000),
  };
}

function demoEvents(from, to, key) {
  const members = ['alice', 'bob', 'charlie', 'dana', 'erin', 'frank'];
  const domains = ['mountain.example', 'river.example', 'forest.example'];
  const tickets = ['ENG-241', 'ENG-257', 'DX-108', 'OPS-52', 'WEB-305', 'WEB-321'];
  const models = ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5', 'claude-fable-5'];
  const tools = ['Read', 'Bash', 'Edit', 'Grep', 'Write', 'Glob', 'Agent'];
  const cycle = [
    'user_prompt', 'api_request', 'assistant_response', 'tool_decision', 'tool_result', 'api_request',
    'skill_activated', 'tool_result', 'mcp_server_connection', 'compaction', 'subagent_completed',
  ];
  const interval = 24_000;
  const events = [];

  for (let tick = Math.ceil(from / interval); tick <= Math.floor(to / interval); tick++) {
    const time = tick * interval;
    const memberIndex = tick % members.length;
    const member = members[memberIndex];
    // Stagger the six members so their latest events reflect different workflow steps.
    const step = Math.floor(tick / members.length) + memberIndex;
    const phase = step % cycle.length;
    const workflow = Math.floor(step / cycle.length);
    const sample = (Math.imul(tick, 2654435761) >>> 0) % 1000;
    const type = phase === 5 && sample % 17 === 0 ? 'api_error' : cycle[phase];
    const meta = {
      event_name: `claude_code.${type}`,
      session_id: `${member}-${Math.floor(workflow / 3)}`,
      user_account_uuid: `demo-${member}`,
      user_email: `${member}@${domains[memberIndex % domains.length]}`,
      work_item_id: tick % 13 ? tickets[(memberIndex + Math.floor(workflow / 12)) % tickets.length] : '',
    };

    if (type === 'api_request' || type === 'api_error') {
      meta.model = models[sample < 650 ? 0 : sample < 850 ? 1 : sample < 930 ? 2 : 3];
      meta.duration_ms = 460 + sample * 5;
      meta.status_code = type === 'api_error' ? 429 : 200;
    }
    if (type === 'api_request') {
      meta.ttft_ms = 140 + sample * 2;
      meta.input_tokens = 500 + sample * 9;
      meta.output_tokens = 64 + sample;
      meta.cache_read_tokens = sample * 28;
      meta.cache_creation_tokens = sample % 7 ? 0 : sample * 7;
      meta.cost_usd = (meta.input_tokens * 3 + meta.output_tokens * 15) / 1_000_000;
    }
    if (type === 'tool_result' || type === 'tool_decision') {
      meta.tool_name = tools[(workflow + memberIndex * 2 + (phase === 7 ? 1 : 0)) % tools.length];
    }
    if (type === 'tool_result') {
      meta.duration_ms = 50 + sample * 3;
      meta.success = tick % 31 !== 0;
    }
    if (type === 'tool_decision') meta.decision = sample % 19 ? 'accept' : 'reject';
    if (type === 'user_prompt') meta.prompt_length = 80 + sample * 4;

    events.push(normalizeEvent(time, meta, key, member));
  }
  return { events, partial: false };
}

function makeLokiConfig(env) {
  const endpoint = new URL(env.LOKI_URL);
  if (!['https:', 'http:'].includes(endpoint.protocol) || endpoint.username || endpoint.password
      || endpoint.search || endpoint.hash) {
    throw new Error('Invalid Loki URL');
  }
  endpoint.pathname = endpoint.pathname.replace(/\/+$/, '') + '/loki/api/v1/query_range';

  const headers = new Headers({
    Accept: 'application/json',
    'X-Loki-Response-Encoding-Flags': 'categorize-labels',
  });
  if (env.LOKI_TENANT_ID) headers.set('X-Scope-OrgID', env.LOKI_TENANT_ID);
  if (env.LOKI_BEARER_TOKEN) {
    headers.set('Authorization', `Bearer ${env.LOKI_BEARER_TOKEN}`);
  } else if (env.LOKI_USERNAME && env.LOKI_PASSWORD) {
    const encoded = Buffer.from(`${env.LOKI_USERNAME}:${env.LOKI_PASSWORD}`).toString('base64');
    headers.set('Authorization', `Basic ${encoded}`);
  } else if (env.LOKI_USERNAME || env.LOKI_PASSWORD) {
    throw new Error('Incomplete Loki basic authentication');
  }

  const service = env.LOKI_SERVICE_NAME || 'claude-code';
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(service)) {
    throw new Error('Invalid Loki service name');
  }
  const names = JSON.stringify(`^(claude_code\\.)?(${eventTypes.join('|')})$`);
  const query = `{service_name=${JSON.stringify(service)}} | event_name=~${names}`
    + ' | line_format " " | keep ' + metadataFields.join(', ');
  return { endpoint, headers, query };
}

async function readLokiBody(response) {
  const length = Number(response.headers.get('content-length'));
  if (length > LOKI_RESPONSE_LIMIT || !response.body) {
    await response.body?.cancel();
    throw new Error('Invalid Loki response size');
  }
  const parts = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > LOKI_RESPONSE_LIMIT) throw new Error('Loki response size limit exceeded');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts, size).toString('utf8'));
}

async function queryLokiRange(config, start, end, signal) {
  const url = new URL(config.endpoint);
  url.search = new URLSearchParams({
    query: config.query,
    start: String(start),
    end: String(end),
    direction: 'backward',
    limit: String(EVENT_LIMIT),
  });
  const response = await fetch(url, {
    headers: config.headers,
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Unable to query Loki');
  }
  const data = await readLokiBody(response);
  if (data.status !== 'success' || data.data?.resultType !== 'streams' || !Array.isArray(data.data.result)) {
    throw new Error('Unexpected Loki response');
  }
  return data.data.result;
}

function appendLokiEvents(timedEvents, groups, start, end, key) {
  for (const group of groups) {
    const labels = ownRecord(group?.stream);
    for (const value of Array.isArray(group?.values) ? group.values : []) {
      if (!Array.isArray(value) || !/^\d{16,20}$/.test(value[0])) continue;
      const nanoseconds = BigInt(value[0]);
      if (nanoseconds < start || nanoseconds >= end) continue;
      const time = Number(nanoseconds / NANOSECONDS_PER_MILLISECOND);

      // Loki can put structured metadata in stream labels or a categorized per-entry object.
      const categories = ownRecord(value[2]);
      const structured = ownRecord(categories.structuredMetadata ?? categories);
      const event = normalizeEvent(time, { ...labels, ...structured }, key);
      if (event) timedEvents.push({ nanoseconds, event });
    }
  }
}

async function lokiEvents(config, from, to, key) {
  const ranges = [[BigInt(from) * NANOSECONDS_PER_MILLISECOND, BigInt(to) * NANOSECONDS_PER_MILLISECOND]];
  const timedEvents = [];
  const signal = AbortSignal.timeout(45_000);
  let requests = 0;
  let partial = false;

  while (ranges.length) {
    const [start, end] = ranges.pop();
    const groups = await queryLokiRange(config, start, end, signal);
    requests++;
    const rows = groups.reduce((count, group) =>
      count + (Array.isArray(group?.values) ? group.values.length : 0), 0);
    const capped = rows >= EVENT_LIMIT;
    const midpoint = start + (end - start) / 2n;
    // A capped response may omit entries. Split into disjoint intervals, newest first,
    // and leave enough requests to visit every interval already on the stack.
    if (capped && midpoint > start && requests + ranges.length + 2 <= LOKI_MAX_REQUESTS) {
      ranges.push([start, midpoint], [midpoint, end]);
      continue;
    }
    partial ||= capped;
    appendLokiEvents(timedEvents, groups, start, end, key);
  }

  timedEvents.sort((a, b) => {
    if (a.nanoseconds === b.nanoseconds) return 0;
    return a.nanoseconds > b.nanoseconds ? -1 : 1;
  });
  return {
    events: timedEvents.map(({ event }) => event),
    partial,
  };
}

export function createTelemetrySource(env) {
  const key = env.DASHBOARD_PSEUDONYM_KEY || randomBytes(32);
  if (!env.LOKI_URL) {
    return { mode: 'demo', collect: (from, to) => demoEvents(from, to, key) };
  }

  const config = makeLokiConfig(env);
  return { mode: 'loki', collect: (from, to) => lokiEvents(config, from, to, key) };
}

function getOrCreate(map, key, initial) {
  if (!map.has(key)) map.set(key, initial);
  return map.get(key);
}

function sortByCount(entries, field) {
  return [...entries.values()].sort((a, b) => b[field] - a[field]);
}

function roundCost(value) {
  return Number(value.toFixed(6));
}

function emptyTokenUsage() {
  return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
}

function addTokenUsage(total, event) {
  for (const field of tokenFields) total[field] += event[field] ?? 0;
}

function recentEvent({ time, memberProfile, ...event }) {
  return { ...event, time: new Date(time).toISOString() };
}

function isIdentifiedMember(id) {
  return id && !id.startsWith('session-member-');
}

function recordModel(models, event) {
  const name = event.model ?? 'Unknown';
  const model = getOrCreate(models, name, { name, requests: 0, inputTokens: 0, outputTokens: 0 });
  model.requests++;
  model.inputTokens += event.inputTokens ?? 0;
  model.outputTokens += event.outputTokens ?? 0;
  return model;
}

function recordMember(members, event, time) {
  let member = members.get(event.member);
  if (!member) {
    member = {
      id: event.member, displayName: '', domain: '', lastSeen: time, lastEventType: event.type,
      events: 0, inputTokens: 0, outputTokens: 0,
      apiRequests: 0, apiErrors: 0, toolResults: 0, recent: [], models: new Map(),
    };
    members.set(event.member, member);
  }
  member.events++;
  if (!member.domain && event.memberProfile) {
    member.displayName = event.memberProfile.displayName;
    member.domain = event.memberProfile.domain;
  }
  if (member.recent.length < MEMBER_RECENT_LIMIT) member.recent.push(recentEvent(event));
  if (event.type === 'api_request') {
    member.apiRequests++;
    member.inputTokens += event.inputTokens ?? 0;
    member.outputTokens += event.outputTokens ?? 0;
    recordModel(member.models, event);
  }
  if (event.type === 'api_error') member.apiErrors++;
  if (event.type === 'tool_result') member.toolResults++;
}

function indexSessions(events) {
  const owners = new Map();
  for (const { session, member } of events) {
    if (!session) continue;
    // Events are newest first. Only an identified member supersedes a fallback owner.
    const owner = owners.get(session);
    if (!owner || (!isIdentifiedMember(owner) && isIdentifiedMember(member))) owners.set(session, member);
  }

  const members = new Map();
  const details = new Map();
  for (const [session, member] of owners) {
    // The first 100 detail slots are the global list, with other member details appended.
    if (details.size < SESSION_LIMIT) details.set(session, undefined);
    if (!member) continue;
    let membership = members.get(member);
    if (!membership) {
      membership = { count: 0, recentIds: [] };
      members.set(member, membership);
    }
    membership.count++;
    if (membership.recentIds.length < MEMBER_SESSION_LIMIT) {
      membership.recentIds.push(session);
      details.set(session, undefined);
    }
  }
  return { owners, members, details };
}

function recordSession(sessions, event, time) {
  if (!sessions.has(event.session)) return;
  let session = sessions.get(event.session);
  if (!session) {
    session = {
      id: event.session, startedAt: time, lastSeen: time, lastEventType: event.type,
      events: 0, apiRequests: 0, apiErrors: 0, toolResults: 0, ...emptyTokenUsage(), costUsd: 0, recent: [],
    };
    sessions.set(event.session, session);
  }
  session.events++;
  session.startedAt = time;
  if (session.recent.length < SESSION_RECENT_LIMIT) session.recent.push(recentEvent(event));
  if (event.type === 'api_request') {
    session.apiRequests++;
    session.costUsd += event.costUsd ?? 0;
    addTokenUsage(session, event);
  }
  if (event.type === 'api_error') session.apiErrors++;
  if (event.type === 'tool_result') session.toolResults++;
}

function aggregateFactions(events, members) {
  const factions = new Map();
  for (const event of events) {
    const domain = members.get(event.member)?.domain ?? '';
    let faction = factions.get(domain);
    if (!faction) {
      faction = { domain, members: new Set(), sessions: new Set(), events: 0, ...emptyTokenUsage() };
      factions.set(domain, faction);
    }
    if (isIdentifiedMember(event.member)) faction.members.add(event.member);
    if (event.session) faction.sessions.add(event.session);
    faction.events++;
    if (event.type === 'api_request') addTokenUsage(faction, event);
  }
  return sortByCount(factions, 'events').map(({ members, sessions, ...faction }) => ({
    ...faction, members: members.size, sessions: sessions.size,
  }));
}

function aggregateEvents(events, from, to, bucket) {
  const summary = {
    sessions: 0, members: 0, events: events.length, unassignedEvents: 0,
    prompts: 0, apiRequests: 0, apiErrors: 0, toolResults: 0,
    costUsd: 0, ...emptyTokenUsage(),
  };
  const timeline = Array.from({ length: Math.ceil((to - from) / bucket) }, (_, index) => ({
    time: new Date(from + index * bucket).toISOString(),
    prompts: 0, apiRequests: 0, apiErrors: 0, toolResults: 0,
  }));
  const { owners: sessionOwners, members: memberSessions, details: sessions } = indexSessions(events);
  const members = new Map();
  const workItems = new Map();
  const models = new Map();
  const tools = new Map();
  const activity = {
    user_prompt: 'prompts', api_request: 'apiRequests', api_error: 'apiErrors', tool_result: 'toolResults',
  };
  const eventCounts = Object.fromEntries(eventTypes.map((type) => [type, 0]));
  let totalDurationMs = 0;
  let measuredApiRequests = 0;

  for (const event of events) {
    const time = new Date(event.time).toISOString();
    eventCounts[event.type]++;
    if (event.session) recordSession(sessions, event, time);
    if (event.member) recordMember(members, event, time);
    if (event.workItemId) {
      const item = getOrCreate(workItems, event.workItemId, {
        id: event.workItemId, events: 0, apiRequests: 0, apiErrors: 0,
        inputTokens: 0, outputTokens: 0, lastSeen: time,
      });
      item.events++;
      if (time > item.lastSeen) item.lastSeen = time;
      if (event.type === 'api_request') {
        item.apiRequests++;
        item.inputTokens += event.inputTokens ?? 0;
        item.outputTokens += event.outputTokens ?? 0;
      }
      if (event.type === 'api_error') item.apiErrors++;
    } else {
      summary.unassignedEvents++;
    }
    const activityField = activity[event.type];
    if (activityField) {
      const index = Math.min(timeline.length - 1, Math.floor((event.time - from) / bucket));
      summary[activityField]++;
      timeline[index][activityField]++;
    }

    if (event.type === 'api_request') {
      const model = recordModel(models, event);
      const cost = event.costUsd ?? 0;
      model.costUsd = (model.costUsd ?? 0) + cost;
      summary.costUsd += cost;
      addTokenUsage(summary, event);
      if (event.durationMs !== undefined) {
        totalDurationMs += event.durationMs;
        measuredApiRequests++;
      }
    }
    if (event.type === 'tool_result') {
      const name = event.tool ?? 'Unknown';
      const tool = getOrCreate(tools, name, { name, uses: 0, failures: 0 });
      tool.uses++;
      if (event.success === false) tool.failures++;
    }
  }

  summary.sessions = sessionOwners.size;
  summary.members = [...members.keys()].filter(isIdentifiedMember).length;
  summary.costUsd = roundCost(summary.costUsd);
  if (measuredApiRequests) summary.avgDurationMs = Math.round(totalDurationMs / measuredApiRequests);
  for (const model of models.values()) model.costUsd = roundCost(model.costUsd);
  for (const session of sessions.values()) {
    session.member = sessionOwners.get(session.id);
    session.costUsd = roundCost(session.costUsd);
  }

  return {
    summary,
    timeline,
    eventCounts,
    models: sortByCount(models, 'requests'),
    tools: sortByCount(tools, 'uses'),
    members: sortByCount(members, 'events').map((member) => {
      const membership = memberSessions.get(member.id);
      return {
        ...member,
        sessions: membership?.count ?? 0,
        recentSessions: membership?.recentIds.map((id) => sessions.get(id)) ?? [],
        models: sortByCount(member.models, 'requests'),
      };
    }),
    factions: aggregateFactions(events, members),
    sessions: [...sessions.values()].slice(0, SESSION_LIMIT),
    workItems: sortByCount(workItems, 'events'),
  };
}

export async function buildDashboard(source, window) {
  const to = Date.now();
  const { duration, bucket } = WINDOWS[window];
  const from = to - duration;
  const { events, partial } = await source.collect(from, to);
  events.sort((a, b) => b.time - a.time);
  const aggregated = aggregateEvents(events, from, to, bucket);
  const recent = events.slice(0, RECENT_LIMIT).map(recentEvent);

  return {
    mode: source.mode,
    window,
    generatedAt: new Date(to).toISOString(),
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    partial,
    limit: EVENT_LIMIT,
    recentLimit: RECENT_LIMIT,
    ...aggregated,
    recent,
  };
}
