import test from 'node:test';
import assert from 'node:assert/strict';
import { TmdbClient, TmdbError } from '../service/tmdb_client.ts';

const key = 'ISOLATED-SYNTHETIC-KEY';
const response = (status, body = {}, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: name => headers[name.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => JSON.stringify(body),
});

test('TMDB classifies authentication, rate-limit and server errors without retrying ordinary failures', async () => {
  for (const status of [401, 403, 500, 503]) {
    let requests = 0;
    const client = new TmdbClient({ apiKey: key, fetchImpl: async () => { requests++; return response(status, { detail: key }); } });
    await assert.rejects(client.searchMovie('fixture'), error => {
      assert.ok(error instanceof TmdbError);
      assert.equal(error.kind, 'http_error');
      assert.equal(error.status, status);
      assert.equal(error.message.includes(key), false);
      return true;
    });
    assert.equal(requests, 1, `HTTP ${status} should not be retried`);
  }
});

test('TMDB retries a short Retry-After 429 exactly once and honors longer delays without an early retry', async () => {
  let requests = 0;
  const short = new TmdbClient({ apiKey: key, fetchImpl: async () => ++requests === 1
    ? response(429, {}, { 'retry-after': '0' })
    : response(200, { results: [{ id: 1, title: 'Fixture' }] }) });
  assert.equal((await short.searchMovie('fixture'))[0].tmdbId, 1);
  assert.equal(requests, 2);

  requests = 0;
  const long = new TmdbClient({ apiKey: key, fetchImpl: async () => { requests++; return response(429, {}, { 'retry-after': '5' }); } });
  await assert.rejects(long.searchMovie('fixture'), error => error.kind === 'http_error' && error.status === 429 && error.retryAfterMs === 5000);
  assert.equal(requests, 1);
});

test('TMDB classifies network rejection and request timeout without retrying', async () => {
  let requests = 0;
  const network = new TmdbClient({ apiKey: key, fetchImpl: async () => { requests++; throw new Error(`sensitive ${key}`); } });
  await assert.rejects(network.searchMovie('fixture'), error => error.kind === 'network_error' && !error.message.includes(key));
  assert.equal(requests, 1);

  requests = 0;
  const timeout = new TmdbClient({ apiKey: key, timeoutMs: 15, fetchImpl: async () => {
    requests++;
    return new Promise(() => {});
  } });
  await assert.rejects(timeout.searchMovie('fixture'), error => error.kind === 'network_error' && /超时/.test(error.message));
  assert.equal(requests, 1);
});

test('TMDB treats invalid JSON and invalid search envelopes as response failures', async () => {
  const invalidJson = new TmdbClient({ apiKey: key, fetchImpl: async () => ({
    ...response(200), json: async () => { throw new SyntaxError('parse failure'); },
  }) });
  await assert.rejects(invalidJson.searchMovie('fixture'), error => error.kind === 'bad_response');

  const invalidEnvelope = new TmdbClient({ apiKey: key, fetchImpl: async () => response(200, { results: 'not-an-array' }) });
  await assert.rejects(invalidEnvelope.searchMovie('fixture'), error => error.kind === 'bad_response');
});
