import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../repository/db.ts';
import { insertWork, getWork } from '../repository/work.ts';
import { matchWork, lockWorkFields } from '../service/metadata_service.ts';
import { browseCatalog } from '../service/catalog_service.ts';
import { CloudTmdbProvider } from '../service/tmdb_cloud_provider.ts';
import { TmdbError, UnavailableTmdbProvider } from '../service/tmdb_client.ts';
import { resolveTmdbProvider } from '../service/tmdb_credentials.ts';

const response = (status, body = {}, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: name => headers[name.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => JSON.stringify(body),
});

function fixtureProvider(onRequest = () => {}) {
  const raw = {
    id: 157336,
    title: 'Interstellar',
    original_title: 'Interstellar',
    release_date: '2014-11-05',
    overview: 'Fixture overview',
    poster_path: '/poster.jpg',
    backdrop_path: '/backdrop.jpg',
    credits: { cast: [{ id: 1, name: 'Actor', character: 'Pilot', order: 0, profile_path: '/actor.jpg' }] },
    images: { logos: [{ iso_639_1: 'en', file_path: '/logo.png', width: 1000 }], backdrops: [{ file_path: '/still.jpg', width: 1920 }] },
    belongs_to_collection: { id: 10 },
  };
  const provider = new CloudTmdbProvider({
    baseUrl: 'https://cloud.example.test',
    accessToken: 'SESSION-FIXTURE',
    fetchImpl: async (url, init) => {
      const parsed = new URL(url);
      onRequest(parsed, init);
      if (parsed.pathname.endsWith('/search/movie')) return response(200, { results: [raw] });
      if (parsed.pathname.endsWith('/search/tv')) return response(200, { results: [{ id: 2, name: 'Fixture', first_air_date: '2020-01-01' }] });
      if (parsed.pathname.endsWith('/movie/157336/images')) return response(200, { posters: [{ file_path: '/poster.jpg' }], backdrops: [{ file_path: '/backdrop.jpg' }] });
      if (parsed.pathname.endsWith('/collection/10')) return response(200, { parts: [{ id: 157337, title: 'Sequel', release_date: '2017-01-01', poster_path: '/sequel.jpg' }] });
      if (parsed.pathname.endsWith('/movie/157336')) return response(200, raw);
      return response(404, { error: 'not_found' });
    },
  });
  return { provider, raw };
}

test('Cloud provider maps search, details, images and proxied artwork without a TMDB key', async () => {
  const calls = [];
  const { provider } = fixtureProvider((url, init) => calls.push({ url, init }));
  const tvResults = await provider.searchTv('Fixture', 2020);
  assert.equal(tvResults[0].tmdbId, 2);
  const tvCall = calls.find(call => call.url.pathname.endsWith('/search/tv'));
  assert.equal(tvCall.url.searchParams.get('first_air_date_year'), '2020');
  const movieResults = await provider.searchMovie('Interstellar', 2014);
  assert.equal(movieResults[0].tmdbId, 157336);
  const movieCall = calls.find(call => call.url.pathname.endsWith('/search/movie'));
  assert.equal(movieCall.url.searchParams.get('year'), '2014');
  assert.equal(movieCall.init.headers.authorization, 'Bearer SESSION-FIXTURE');
  assert.equal(calls.some(call => call.url.searchParams.has('api_key')), false);
  assert.equal(provider.imageUrl('/poster.jpg', 'w500'), 'https://cloud.example.test/v1/tmdb/images/w500/poster.jpg');
  assert.equal(provider.imageUrl('/poster.jpg', 'w999'), null);
  assert.deepEqual(await provider.images('movie', 157336), { posters: ['/poster.jpg'], backdrops: ['/backdrop.jpg'] });
  assert.equal((await provider.movieDetails(157336)).title, 'Interstellar');
});

test('Cloud presentation DTO feeds the existing match and persistence flow', async () => {
  const { provider } = fixtureProvider();
  const db = openDb({ path: ':memory:' });
  try {
    const id = insertWork(db, { kind: 'movie', title: 'Interstellar', year: 2014 });
    lockWorkFields(db, id, ['overview']);
    const result = await matchWork(db, id, provider);
    assert.equal(result.outcome, 'matched');
    assert.equal(getWork(db, id).tmdb_id, 157336);
    assert.equal(getWork(db, id).overview, null, 'locked metadata must remain untouched');
    assert.equal(getWork(db, id).scrape_state, 'matched');
    assert.equal(result.writtenFields.includes('tmdb_id'), true);
  } finally {
    db.close();
  }
});

test('Cloud provider preserves unauthorized, rate-limit and timeout classifications', async () => {
  for (const [status, body, expectedKind, expectedStatus] of [
    [401, { error: 'unauthorized' }, 'http_error', 401],
    [429, { error: 'rate_limited' }, 'http_error', 429],
    [504, { error: 'tmdb_timeout' }, 'network_error', 504],
  ]) {
    const provider = new CloudTmdbProvider({
      baseUrl: 'https://cloud.example.test',
      fetchImpl: async () => response(status, body, { 'retry-after': '7' }),
    });
    await assert.rejects(provider.searchMovie('Fixture'), error => {
      assert.ok(error instanceof TmdbError);
      assert.equal(error.kind, expectedKind);
      assert.equal(error.status, expectedStatus);
      if (status === 429) assert.equal(error.retryAfterMs, 7000);
      return true;
    });
  }
});

test('provider selection keeps local as the default and requires explicit Cloud configuration', () => {
  const savedMode = process.env.LUMORA_TMDB_PROVIDER;
  const savedUrl = process.env.LUMORA_TMDB_CLOUD_URL;
  try {
    delete process.env.LUMORA_TMDB_PROVIDER;
    delete process.env.LUMORA_TMDB_CLOUD_URL;
    assert.equal(resolveTmdbProvider().source, 'local');
    process.env.LUMORA_TMDB_PROVIDER = 'cloud';
    assert.equal(resolveTmdbProvider().source, 'cloud');
    assert.equal(resolveTmdbProvider().isConfigured(), false);
    process.env.LUMORA_TMDB_CLOUD_URL = 'https://cloud.example.test';
    const cloud = resolveTmdbProvider({ fetchImpl: async () => response(200, { results: [] }) });
    assert.equal(cloud.source, 'cloud');
    assert.equal(cloud.isConfigured(), true);
  } finally {
    if (savedMode === undefined) delete process.env.LUMORA_TMDB_PROVIDER; else process.env.LUMORA_TMDB_PROVIDER = savedMode;
    if (savedUrl === undefined) delete process.env.LUMORA_TMDB_CLOUD_URL; else process.env.LUMORA_TMDB_CLOUD_URL = savedUrl;
  }
});

test('Cloud catalog reports provider configuration separately from a missing local API key', async () => {
  const db = openDb({ path: ':memory:' });
  try {
    const provider = new UnavailableTmdbProvider('cloud');
    await assert.rejects(
      browseCatalog(db, { action: 'trending' }, provider),
      error => error instanceof TmdbError && error.kind === 'provider_not_configured' && /Cloud/.test(error.message),
    );
  } finally {
    db.close();
  }
});
