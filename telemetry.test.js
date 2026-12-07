import assert from 'node:assert/strict';
import test from 'node:test';
import { createTelemetrySource } from './telemetry.js';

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
    for (const { time, tokens } of matching) {
      streams[tokens % streams.length].push([
        String(time), ' ', { structuredMetadata: { input_tokens: String(tokens) } },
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
