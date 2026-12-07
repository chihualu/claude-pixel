import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDashboard, createTelemetrySource } from './telemetry.js';

const FROM_MS = 1_800_000_000_000;
const TO_MS = FROM_MS + 2;
const START = BigInt(FROM_MS) * 1_000_000n;
const END = BigInt(TO_MS) * 1_000_000n;
const MIDDLE = (START + END) / 2n;

function collect(to = TO_MS) {
  return createTelemetrySource({ LOKI_URL: 'https://example.invalid' }).collect(FROM_MS, to);
}

function mockLoki(t, entries) {
  const queries = [];
  const ordered = entries.toSorted((a, b) => Number(b.time - a.time));

  t.mock.method(globalThis, 'fetch', async (url) => {
    const start = BigInt(url.searchParams.get('start'));
    const end = BigInt(url.searchParams.get('end'));
    const limit = Number(url.searchParams.get('limit'));
    queries.push([start, end]);
    assert.equal(url.searchParams.get('direction'), 'backward');

    const streams = [[], []];
    const matching = ordered.filter(({ time }) => time >= start && time < end).slice(0, limit);
    for (const { time, tokens = 0, metadata, line = ' ' } of matching) {
      streams[tokens % streams.length].push([
        String(time), line, { structuredMetadata: { input_tokens: String(tokens), ...metadata } },
      ]);
    }
    return Response.json({
      status: 'success',
      data: {
        resultType: 'streams',
        result: streams.map((values) => ({ stream: { event_name: 'api_request' }, values })),
      },
    });
  });

  return queries;
}

test('collects more than 5,000 events in descending time across exact slice boundaries', async (t) => {
  const entries = [
    { time: START - 1n, tokens: 6_000 },
    { time: END, tokens: 6_001 },
  ];
  for (let index = 0; index < 3_000; index++) {
    entries.push(
      { time: START + BigInt(index), tokens: index },
      { time: MIDDLE + BigInt(index), tokens: index + 3_000 },
    );
  }
  const queries = mockLoki(t, entries);

  const result = await collect();

  assert.deepEqual(queries, [[START, END], [MIDDLE, END], [START, MIDDLE]]);
  assert.equal(result.partial, false);
  assert.deepEqual(result.events.map(({ inputTokens }) => inputTokens),
    Array.from({ length: 6_000 }, (_, index) => 5_999 - index));
});

test('checks both slices when the first response has exactly 5,000 events', async (t) => {
  const entries = Array.from({ length: 2_500 }, (_, index) => [
    { time: START + BigInt(index), tokens: index },
    { time: MIDDLE + BigInt(index), tokens: index + 2_500 },
  ]).flat();
  const queries = mockLoki(t, entries);

  const result = await collect();

  assert.deepEqual(queries, [[START, END], [MIDDLE, END], [START, MIDDLE]]);
  assert.equal(result.partial, false);
  assert.equal(result.events.length, 5_000);
});

test('reports partial results if more than 5,000 events share one nanosecond', async (t) => {
  const timestamp = END - 1n;
  const entries = Array.from({ length: 5_001 }, () => ({ time: timestamp, tokens: 1 }));
  entries.push({ time: START, tokens: 2 }, { time: MIDDLE, tokens: 3 });
  const queries = mockLoki(t, entries);

  const result = await collect();

  assert.equal(result.partial, true);
  assert.equal(result.events.length, 5_002);
  assert.deepEqual(result.events.slice(-2).map(({ inputTokens }) => inputTokens), [3, 2]);
  assert.ok(queries.some(([start, end]) => start === timestamp && end === timestamp + 1n));
  assert.ok(queries.length <= 63);
});

test('stays within the request budget and retains data from the remaining slices', async (t) => {
  const to = FROM_MS + 24 * 60 * 60 * 1_000;
  const end = BigInt(to) * 1_000_000n;
  const entries = Array.from({ length: 5_001 }, () => ({ time: end - 1n, tokens: 1 }));
  entries.push({ time: START, tokens: 2 });
  const queries = mockLoki(t, entries);

  const result = await collect(to);

  assert.equal(result.partial, true);
  assert.equal(result.events.length, 5_001);
  assert.equal(result.events.at(-1).inputTokens, 2);
  assert.equal(queries.length, 63);
});

test('summarizes telemetry by account, domain, and session without exposing raw values', async (t) => {
  t.mock.method(Date, 'now', () => TO_MS);
  const event = (offset, type, metadata = {}) => ({
    time: START + BigInt(offset) * 100_000n,
    line: 'private test log line',
    metadata: { event_name: `claude_code.${type}`, session_id: 'raw-session-one',
      user_account_uuid: 'raw-account-one', ...metadata },
  });
  mockLoki(t, [
    event(0, 'user_prompt', { user_email: 'sample.user+label@Mountain.Example', prompt_length: '42', prompt: 'private test prompt' }),
    event(1, 'api_request', { model: 'claude-fable-5', input_tokens: '10', output_tokens: '4',
      cache_read_tokens: '25', cache_creation_tokens: '7', cost_usd: '0.1', status_code: '200', duration_ms: '100', ttft_ms: '12' }),
    event(2, 'assistant_response'),
    event(3, 'skill_activated'),
    event(4, 'subagent_completed'),
    event(5, 'mcp_server_connection'),
    event(6, 'compaction'),
    event(7, 'tool_decision', { decision: 'accept', tool_name: 'Read', tool_input: 'private test arguments' }),
    event(8, 'tool_result', { success: true }),
    event(9, 'api_error', { status_code: 429 }),
    event(10, 'api_request', { model: 'claude-fable-5-2', input_tokens: '20', output_tokens: '9',
      cache_read_tokens: '30', cache_creation_tokens: '8', cost_usd: '0.2', status_code: 200, duration_ms: 300 }),
    event(11, 'tool_decision', { session_id: 'raw-session-two', user_account_uuid: 'raw-account-two',
      user_email: 'Unknown <someone@unknown.example>', decision: 'private test decision',
      status_code: 999, duration_ms: -1, ttft_ms: -1, prompt_length: 0.5 }),
  ]);

  const source = createTelemetrySource({ LOKI_URL: 'https://example.invalid' });
  const dashboard = await buildDashboard(source, '15m');

  const [member, unknown] = dashboard.members;
  assert.equal(member.displayName, 'sample.user+label');
  assert.equal(member.domain, 'mountain.example');
  assert.equal(unknown.displayName, '');
  assert.equal(unknown.domain, '');
  assert.deepEqual(
    [member.sessions, member.inputTokens, member.outputTokens, member.apiRequests, member.apiErrors, member.toolResults],
    [1, 30, 13, 2, 1, 1],
  );
  assert.deepEqual(member.models, [
    { name: 'claude-fable-5-2', requests: 1, inputTokens: 20, outputTokens: 9 },
    { name: 'claude-fable-5', requests: 1, inputTokens: 10, outputTokens: 4 },
  ]);
  assert.deepEqual(dashboard.factions, [
    { domain: 'mountain.example', members: 1, sessions: 1, events: 11,
      inputTokens: 30, outputTokens: 13, cacheReadTokens: 55, cacheCreationTokens: 15 },
    { domain: '', members: 1, sessions: 1, events: 1,
      inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 },
  ]);
  assert.deepEqual(dashboard.eventCounts, {
    user_prompt: 1, api_request: 2, api_error: 1, tool_result: 1, tool_decision: 2,
    assistant_response: 1, compaction: 1, subagent_completed: 1, skill_activated: 1, mcp_server_connection: 1,
  });
  assert.deepEqual(dashboard.models.map(({ name }) => name), ['claude-fable-5-2', 'claude-fable-5']);
  assert.equal(dashboard.summary.avgDurationMs, 200);

  const session = dashboard.sessions.find((item) => item.member === member.id);
  assert.match(session.id, /^session-[a-f0-9]{16}$/);
  const { id, recent, ...summary } = session;
  assert.deepEqual(summary, {
    member: member.id, startedAt: new Date(FROM_MS).toISOString(),
    lastSeen: new Date(FROM_MS + 1).toISOString(), lastEventType: 'api_request',
    events: 11, apiRequests: 2, apiErrors: 1, toolResults: 1, inputTokens: 30, outputTokens: 13,
    cacheReadTokens: 55, cacheCreationTokens: 15, costUsd: 0.3,
  });
  assert.deepEqual(recent.map(({ session, type }) => [session, type]),
    ['api_request', 'api_error', 'tool_result', 'tool_decision', 'compaction'].map((type) => [id, type]));
  assert.equal(recent[1].statusCode, 429);
  assert.equal(recent[3].decision, 'accept');
  assert.equal(dashboard.recent.find(({ type }) => type === 'user_prompt').promptLength, 42);
  const earlierRequest = dashboard.recent.find(({ model }) => model === 'claude-fable-5');
  assert.equal(earlierRequest.durationMs, 100);
  assert.equal(earlierRequest.ttftMs, 12);
  const invalidFields = dashboard.recent.find(({ member }) => member === unknown.id);
  for (const field of ['decision', 'statusCode', 'durationMs', 'ttftMs', 'promptLength']) {
    assert.equal(invalidFields[field], undefined);
  }
  assert.doesNotMatch(JSON.stringify(dashboard), /@|raw-session|raw-account|private test|memberProfile/);
});

test('keeps the latest 100 global sessions and includes older sessions in member detail', async (t) => {
  t.mock.method(Date, 'now', () => TO_MS);
  mockLoki(t, Array.from({ length: 101 }, (_, index) => ({
    time: START + BigInt(index) * 10_000n,
    tokens: index,
    metadata: { session_id: `raw-session-${index}`,
      user_account_uuid: index === 0 ? 'raw-account-two' : 'raw-account-one' },
  })));

  const source = createTelemetrySource({ LOKI_URL: 'https://example.invalid' });
  const { members, sessions, summary, factions } = await buildDashboard(source, '15m');

  assert.equal(summary.sessions, 101);
  assert.equal(factions[0].sessions, 101);
  assert.equal(members[0].sessions, 100);
  assert.deepEqual(members[0].recentSessions.map(({ inputTokens }) => inputTokens), [100, 99, 98, 97, 96]);
  assert.equal(members[1].sessions, 1);
  assert.equal(members[1].recentSessions.length, 1);
  assert.equal(members[1].recentSessions[0].inputTokens, 0);
  assert.equal(sessions.length, 100);
  assert.equal(sessions[0].inputTokens, 100);
  assert.equal(sessions.at(-1).inputTokens, 1);
});

test('assigns a shared session once and keeps the latest twelve events per member', async (t) => {
  t.mock.method(Date, 'now', () => TO_MS);
  const entry = (index, session, account, email) => ({
    time: START + BigInt(index) * 100_000n,
    tokens: index,
    metadata: { session_id: session, user_account_uuid: account, user_email: email },
  });
  const entries = Array.from({ length: 14 }, (_, index) =>
    entry(index, index === 0 ? 'raw-session-solo' : 'raw-session-shared', 'raw-account-one', 'one@first.example'));
  entries.push(
    entry(14, 'raw-session-shared', 'raw-account-two', 'two@second.example'),
    entry(15, 'raw-session-shared'),
    entry(16, 'raw-session-orphan'),
  );
  mockLoki(t, entries);

  const source = createTelemetrySource({ LOKI_URL: 'https://example.invalid' });
  const { members, sessions, summary } = await buildDashboard(source, '15m');

  const first = members.find(({ displayName }) => displayName === 'one');
  const second = members.find(({ displayName }) => displayName === 'two');
  assert.equal(first.sessions, 1);
  assert.equal(second.sessions, 1);
  assert.equal(first.apiRequests, 14);
  assert.deepEqual(first.recent.map(({ inputTokens }) => inputTokens),
    Array.from({ length: 12 }, (_, index) => 13 - index));
  assert.equal(sessions.find(({ events }) => events === 15).member, second.id);
  assert.equal(members.reduce((total, member) => total + member.sessions, 0), summary.sessions);
  assert.equal(summary.sessions, 3);
});
