import { createHmac, randomBytes } from 'node:crypto';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const EVENT_LIMIT = 5_000;
const RECENT_LIMIT = 120;
const LOKI_RESPONSE_LIMIT = 24 * 1024 * 1024;
const LOKI_MAX_REQUESTS = 63;
const NANOSECONDS_PER_MILLISECOND = 1_000_000n;

export const WINDOWS = Object.freeze({
  '15m': { duration: 15 * MINUTE, bucket: MINUTE },
  '1h': { duration: HOUR, bucket: 5 * MINUTE },
  '6h': { duration: 6 * HOUR, bucket: 30 * MINUTE },
  '24h': { duration: 24 * HOUR, bucket: HOUR },
});

const eventTypes = ['user_prompt', 'api_request', 'api_error', 'tool_result', 'tool_decision'];
const eventTypeSet = new Set(eventTypes);
const metadataFields = [
  'event_name', 'session_id', 'user_account_uuid', 'user_id', 'model', 'tool_name',
  'success', 'duration_ms', 'cost_usd', 'input_tokens', 'output_tokens',
  'cache_read_tokens', 'cache_creation_tokens', 'work_item_id',
];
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
  const officialName = /^(?:claude-(?:opus|sonnet|haiku)-(?:\d{1,2}-){0,2}\d{1,2}|claude-(?:\d{1,2}-){1,3}(?:opus|sonnet|haiku))(?:-\d{8})?$/;
  return officialName.test(value) ? value : undefined;
}

function safeTool(value) {
  if (typeof value !== 'string' || !value) return undefined;
  if (knownTools.has(value)) return value;
  return value.startsWith('mcp__') ? 'MCP' : 'Other';
}

function normalizeEvent(time, meta, key, demoMember) {
  const type = typeof meta.event_name === 'string'
    ? meta.event_name.replace(/^claude_code\./, '')
    : '';
  if (!eventTypeSet.has(type)) return undefined;

  const session = pseudonym(key, 'session', meta.session_id);
  const member = demoMember || pseudonym(key, 'member', meta.user_account_uuid)
    || pseudonym(key, 'member', meta.user_id)
    || pseudonym(key, 'session-member', meta.session_id);
  const workItemId = typeof meta.work_item_id === 'string'
    && /^[A-Z][A-Z0-9]{0,23}-[0-9]{1,12}$/.test(meta.work_item_id)
    ? meta.work_item_id
    : undefined;
  const success = meta.success === 'true' || meta.success === true
    ? true
    : meta.success === 'false' || meta.success === false ? false : undefined;

  return {
    time,
    type,
    session,
    member,
    workItemId,
    model: safeModel(meta.model),
    tool: safeTool(meta.tool_name),
    success,
    durationMs: finiteNumber(meta.duration_ms, 24 * HOUR),
    costUsd: finiteNumber(meta.cost_usd, 10_000),
    inputTokens: finiteNumber(meta.input_tokens, 100_000_000),
    outputTokens: finiteNumber(meta.output_tokens, 100_000_000),
    cacheReadTokens: finiteNumber(meta.cache_read_tokens, 100_000_000),
    cacheCreationTokens: finiteNumber(meta.cache_creation_tokens, 100_000_000),
  };
}

function demoEvents(from, to, key) {
  const members = ['alice', 'bob', 'charlie', 'dana', 'erin', 'frank'];
  const tickets = ['ENG-241', 'ENG-257', 'DX-108', 'OPS-52', 'WEB-305', 'WEB-321'];
  const models = ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5'];
  const tools = ['Read', 'Bash', 'Edit', 'Grep', 'Write', 'Glob', 'Agent'];
  const cycle = ['user_prompt', 'api_request', 'tool_decision', 'tool_result', 'api_request', 'tool_result'];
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
    const type = phase === 4 && sample % 17 === 0 ? 'api_error' : cycle[phase];
    const meta = {
      event_name: `claude_code.${type}`,
      session_id: `${member}-${Math.floor(workflow / 3)}`,
      user_account_uuid: `demo-${member}`,
      work_item_id: tick % 13 ? tickets[(memberIndex + Math.floor(workflow / 12)) % tickets.length] : '',
    };

    if (type === 'api_request' || type === 'api_error') {
      meta.model = models[sample < 720 ? 0 : sample < 920 ? 1 : 2];
      meta.duration_ms = 460 + sample * 5;
    }
    if (type === 'api_request') {
      meta.input_tokens = 500 + sample * 9;
      meta.output_tokens = 64 + sample;
      meta.cache_read_tokens = sample * 28;
      meta.cache_creation_tokens = sample % 7 ? 0 : sample * 7;
      meta.cost_usd = (meta.input_tokens * 3 + meta.output_tokens * 15) / 1_000_000;
    }
    if (type === 'tool_result' || type === 'tool_decision') {
      meta.tool_name = tools[(workflow + memberIndex * 2 + (phase === 5 ? 1 : 0)) % tools.length];
    }
    if (type === 'tool_result') {
      meta.duration_ms = 50 + sample * 3;
      meta.success = tick % 31 !== 0;
    }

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

function aggregateEvents(events, from, to, bucket) {
  const summary = {
    sessions: 0, members: 0, events: events.length, unassignedEvents: 0,
    prompts: 0, apiRequests: 0, apiErrors: 0, toolResults: 0,
    costUsd: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0,
  };
  const timeline = Array.from({ length: Math.ceil((to - from) / bucket) }, (_, index) => ({
    time: new Date(from + index * bucket).toISOString(),
    prompts: 0, apiRequests: 0, apiErrors: 0, toolResults: 0,
  }));
  const sessions = new Set();
  const members = new Map();
  const workItems = new Map();
  const models = new Map();
  const tools = new Map();
  const activity = {
    user_prompt: 'prompts', api_request: 'apiRequests', api_error: 'apiErrors', tool_result: 'toolResults',
  };

  for (const event of events) {
    const time = new Date(event.time).toISOString();
    if (event.session) sessions.add(event.session);
    if (event.member) {
      const member = getOrCreate(members, event.member, {
        id: event.member, lastSeen: time, lastEventType: event.type, events: 0,
      });
      member.events++;
      if (time > member.lastSeen) {
        member.lastSeen = time;
        member.lastEventType = event.type;
      }
    }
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
      const name = event.model ?? 'Unknown';
      const model = getOrCreate(models, name, { name, requests: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 });
      model.requests++;
      for (const field of ['costUsd', 'inputTokens', 'outputTokens']) {
        const amount = event[field] ?? 0;
        model[field] += amount;
        summary[field] += amount;
      }
      summary.cacheReadTokens += event.cacheReadTokens ?? 0;
      summary.cacheCreationTokens += event.cacheCreationTokens ?? 0;
    }
    if (event.type === 'tool_result') {
      const name = event.tool ?? 'Unknown';
      const tool = getOrCreate(tools, name, { name, uses: 0, failures: 0 });
      tool.uses++;
      if (event.success === false) tool.failures++;
    }
  }

  summary.sessions = sessions.size;
  summary.members = [...members.keys()].filter((id) => !id.startsWith('session-member-')).length;
  summary.costUsd = roundCost(summary.costUsd);
  for (const model of models.values()) model.costUsd = roundCost(model.costUsd);

  return {
    summary,
    timeline,
    models: sortByCount(models, 'requests'),
    tools: sortByCount(tools, 'uses'),
    members: sortByCount(members, 'events'),
    workItems: sortByCount(workItems, 'events'),
  };
}

export async function buildDashboard(source, window) {
  const to = Date.now();
  const { duration, bucket } = WINDOWS[window];
  const from = to - duration;
  const { events, partial } = await source.collect(from, to);
  const aggregated = aggregateEvents(events, from, to, bucket);
  const recent = events
    .sort((a, b) => b.time - a.time)
    .slice(0, RECENT_LIMIT)
    .map((event) => ({ ...event, time: new Date(event.time).toISOString() }));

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
