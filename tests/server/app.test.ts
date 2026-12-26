import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/server/app';
import { createDatabase } from '../../src/server/db/database';
import { LibraryRepository } from '../../src/server/db/repository';
import {
  SourceNotFoundError,
  SourceRateLimitError,
  SourceRegistry,
  type GetChaptersOptions,
  type SourceAdapter,
} from '../../src/server/sources/types';
import {
  DEFAULT_READER_PREFERENCES,
  type ChapterPages,
  type ChapterSummary,
  type SearchParams,
  type SearchResult,
  type SeriesDetail,
} from '../../src/shared/types';

function createFakeAdapter(): SourceAdapter & {
  search: ReturnType<typeof vi.fn>;
  getSeries: ReturnType<typeof vi.fn>;
  getChapters: ReturnType<typeof vi.fn>;
  getChapterPages: ReturnType<typeof vi.fn>;
} {
  const sampleSeries: SeriesDetail = {
    sourceId: 'mangadex',
    id: 'series-1',
    title: 'Solo Leveling',
    coverUrl: '/api/proxy/image?source=mangadex&url=https%3A%2F%2Fuploads.mangadex.org%2Fcovers%2Fs1%2Fc1.jpg',
    status: 'completed',
    contentType: 'manhwa',
    tags: ['Action', 'Fantasy'],
    year: 2018,
    description: 'The weakest hunter becomes the strongest.',
    authors: ['Chugong'],
    artists: ['DUBU'],
    altTitles: ['Na Honjaman Level Up'],
  };

  const sampleChapters: ChapterSummary[] = [
    {
      id: 'ch-1',
      sourceId: 'mangadex',
      seriesId: 'series-1',
      chapterNumber: '1',
      volume: '1',
      title: 'Prologue',
      language: 'en',
      scanlationGroup: 'Asura',
      publishedAt: '2020-01-01T00:00:00.000Z',
      pageCount: 25,
    },
  ];

  const samplePages: ChapterPages = {
    chapterId: 'ch-1',
    sourceId: 'mangadex',
    pages: [
      {
        index: 0,
        imageUrl: '/api/proxy/image?source=mangadex&url=https%3A%2F%2Fuploads.mangadex.org%2Fdata%2Fh%2F1.jpg',
      },
    ],
  };

  return {
    id: 'mangadex',
    name: 'MangaDex',
    allowedImageHosts: ['uploads.mangadex.org', '*.mangadex.network'],
    search: vi.fn(
      async (params: SearchParams): Promise<SearchResult> => ({
        items: [
          {
            sourceId: 'mangadex',
            id: sampleSeries.id,
            title: sampleSeries.title,
            coverUrl: sampleSeries.coverUrl,
            status: sampleSeries.status,
            contentType: sampleSeries.contentType,
            tags: sampleSeries.tags,
            year: sampleSeries.year,
          },
        ],
        total: 1,
        offset: params.offset ?? 0,
        limit: params.limit ?? 20,
      }),
    ),
    getSeries: vi.fn(
      async (seriesId: string): Promise<SeriesDetail | null> =>
        seriesId === 'series-1' ? sampleSeries : null,
    ),
    getChapters: vi.fn(
      async (
        _seriesId: string,
        _opts?: GetChaptersOptions,
      ): Promise<{ chapters: ChapterSummary[]; total: number }> => ({
        chapters: sampleChapters,
        total: sampleChapters.length,
      }),
    ),
    getChapterPages: vi.fn(
      async (_chapterId: string): Promise<ChapterPages> => samplePages,
    ),
  };
}

describe('Hono REST API (createApp)', () => {
  let db: Database.Database;
  let repository: LibraryRepository;
  let registry: SourceRegistry;
  let adapter: ReturnType<typeof createFakeAdapter>;
  let fetchFn: ReturnType<typeof vi.fn>;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createDatabase(':memory:');
    repository = new LibraryRepository(db);
    registry = new SourceRegistry();
    adapter = createFakeAdapter();
    registry.register(adapter);
    fetchFn = vi.fn();
    app = createApp({
      repository,
      registry,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
  });

  afterEach(() => {
    db.close();
  });

  describe('Sources & discovery routes', () => {
    it('GET /api/sources returns registered sources list', async () => {
      const res = await app.request('/api/sources');
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        sources: [{ id: 'mangadex', name: 'MangaDex' }],
      });
    });

    it('GET /api/sources/mangadex/search forwards query params and returns SearchResult', async () => {
      const res = await app.request(
        '/api/sources/mangadex/search?q=solo&tags=action,fantasy&status=completed&contentType=manhwa&contentRatings=safe,suggestive&offset=10&limit=25',
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as SearchResult;
      expect(body.items).toHaveLength(1);
      expect(body.items[0]?.title).toBe('Solo Leveling');
      expect(body.offset).toBe(10);
      expect(body.limit).toBe(25);

      expect(adapter.search).toHaveBeenCalledWith({
        q: 'solo',
        tags: ['action', 'fantasy'],
        status: 'completed',
        contentType: 'manhwa',
        contentRatings: ['safe', 'suggestive'],
        offset: 10,
        limit: 25,
      });
    });

    it('GET /api/sources/:sourceId/search returns 404 for unknown source', async () => {
      const res = await app.request('/api/sources/unknown/search?q=solo');
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'Source not found' });
    });

    it('GET /api/sources/mangadex/search returns 429 on SourceRateLimitError', async () => {
      adapter.search.mockRejectedValueOnce(
        new SourceRateLimitError('Rate limit exceeded', 42),
      );
      const res = await app.request('/api/sources/mangadex/search?q=solo');
      expect(res.status).toBe(429);
      expect(res.headers.get('retry-after')).toBe('42');
      expect(await res.json()).toEqual({
        error: 'Rate limit exceeded',
        retryAfterSec: 42,
      });
    });

    it('GET /api/sources/mangadex/search returns 400 on invalid query params', async () => {
      const badType = await app.request(
        '/api/sources/mangadex/search?contentType=comic',
      );
      expect(badType.status).toBe(400);

      const badOffset = await app.request(
        '/api/sources/mangadex/search?offset=-1',
      );
      expect(badOffset.status).toBe(400);

      const badLimit = await app.request(
        '/api/sources/mangadex/search?limit=0',
      );
      expect(badLimit.status).toBe(400);

      const badRating = await app.request(
        '/api/sources/mangadex/search?contentRatings=invalid',
      );
      expect(badRating.status).toBe(400);
    });

    it('GET /api/sources/mangadex/series/:id returns SeriesDetail or 404', async () => {
      const ok = await app.request('/api/sources/mangadex/series/series-1');
      expect(ok.status).toBe(200);
      const detail = (await ok.json()) as SeriesDetail;
      expect(detail.id).toBe('series-1');
      expect(detail.authors).toEqual(['Chugong']);

      const missing = await app.request('/api/sources/mangadex/series/missing');
      expect(missing.status).toBe(404);

      const unknownSource = await app.request('/api/sources/nope/series/series-1');
      expect(unknownSource.status).toBe(404);
    });

    it('GET /api/sources/mangadex/series/:id/chapters forwards opts and validates params', async () => {
      const res = await app.request(
        '/api/sources/mangadex/series/series-1/chapters?lang=en&order=asc&offset=5&limit=50',
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.chapters).toHaveLength(1);
      expect(body.total).toBe(1);
      expect(adapter.getChapters).toHaveBeenCalledWith('series-1', {
        language: 'en',
        order: 'asc',
        offset: 5,
        limit: 50,
      });

      const badOrder = await app.request(
        '/api/sources/mangadex/series/series-1/chapters?order=sideways',
      );
      expect(badOrder.status).toBe(400);

      const unknownSource = await app.request(
        '/api/sources/nope/series/series-1/chapters',
      );
      expect(unknownSource.status).toBe(404);
    });

    it('GET /api/sources/mangadex/chapters/:chapterId/pages returns ChapterPages or 404 for unknown source', async () => {
      const res = await app.request('/api/sources/mangadex/chapters/ch-1/pages');
      expect(res.status).toBe(200);
      const body = (await res.json()) as ChapterPages;
      expect(body.chapterId).toBe('ch-1');
      expect(body.pages).toHaveLength(1);

      const unknownSource = await app.request(
        '/api/sources/nope/chapters/ch-1/pages',
      );
      expect(unknownSource.status).toBe(404);
    });

    it('returns 404 JSON when adapter throws SourceNotFoundError on /chapters or /pages', async () => {
      adapter.getChapters.mockRejectedValueOnce(
        new SourceNotFoundError('Series chapters not found'),
      );
      const chaptersRes = await app.request(
        '/api/sources/mangadex/series/missing-id/chapters',
      );
      expect(chaptersRes.status).toBe(404);
      expect(await chaptersRes.json()).toEqual({
        error: 'Series chapters not found',
      });

      adapter.getChapterPages.mockRejectedValueOnce(
        new SourceNotFoundError('Chapter pages not found'),
      );
      const pagesRes = await app.request(
        '/api/sources/mangadex/chapters/missing-ch/pages',
      );
      expect(pagesRes.status).toBe(404);
      expect(await pagesRes.json()).toEqual({
        error: 'Chapter pages not found',
      });
    });
  });

  describe('Image proxy route', () => {
    it('GET /api/proxy/image streams allowed images and blocks disallowed URLs', async () => {
      const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      fetchFn.mockResolvedValueOnce(
        new Response(bytes, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        }),
      );

      const allowed = await app.request(
        `/api/proxy/image?source=mangadex&url=${encodeURIComponent('https://uploads.mangadex.org/covers/s1/c1.jpg')}`,
      );
      expect(allowed.status).toBe(200);
      expect(allowed.headers.get('content-type')).toBe('image/jpeg');

      const blocked = await app.request(
        `/api/proxy/image?source=mangadex&url=${encodeURIComponent('https://evil.example.com/x.jpg')}`,
      );
      expect(blocked.status).toBe(403);
    });
  });

  describe('Library CRUD routes', () => {
    it('supports list, create, filter, update status, delete, and validation', async () => {
      const initial = await app.request('/api/library');
      expect(initial.status).toBe(200);
      expect(await initial.json()).toEqual({ entries: [] });

      const created = await app.request('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId: 'mangadex',
          seriesId: 'series-1',
          title: 'Solo Leveling',
          coverUrl: '/api/proxy/image?source=mangadex&url=x',
          contentType: 'manhwa',
          status: 'reading',
        }),
      });
      expect(created.status).toBe(201);
      const createdBody = await created.json();
      expect(createdBody.seriesId).toBe('series-1');
      expect(createdBody.status).toBe('reading');

      const filtered = await app.request('/api/library?status=reading');
      expect(filtered.status).toBe(200);
      expect((await filtered.json()).entries).toHaveLength(1);

      const emptyFilter = await app.request('/api/library?status=completed');
      expect(emptyFilter.status).toBe(200);
      expect((await emptyFilter.json()).entries).toHaveLength(0);

      const badFilter = await app.request('/api/library?status=invalid_status');
      expect(badFilter.status).toBe(400);

      const badCreate = await app.request('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId: 'mangadex',
          seriesId: 'series-2',
          title: 'Bad Status',
          coverUrl: null,
          contentType: 'manga',
          status: 'bogus',
        }),
      });
      expect(badCreate.status).toBe(400);

      const patched = await app.request('/api/library/mangadex/series-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      });
      expect(patched.status).toBe(200);
      expect((await patched.json()).status).toBe('completed');

      const badPatch = await app.request('/api/library/mangadex/series-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'not_valid' }),
      });
      expect(badPatch.status).toBe(400);

      const missingPatch = await app.request('/api/library/mangadex/missing', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      });
      expect(missingPatch.status).toBe(404);

      const deleted = await app.request('/api/library/mangadex/series-1', {
        method: 'DELETE',
      });
      expect(deleted.status).toBe(200);
      expect(await deleted.json()).toEqual({ deleted: true });

      const deleteAgain = await app.request('/api/library/mangadex/series-1', {
        method: 'DELETE',
      });
      expect(deleteAgain.status).toBe(404);
    });
  });

  describe('Progress & Read Chapters routes', () => {
    it('saves, fetches, and lists reading progress with validation', async () => {
      const missing = await app.request('/api/progress/mangadex/series-1');
      expect(missing.status).toBe(404);

      const saved = await app.request('/api/progress/mangadex/series-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesTitle: 'Solo Leveling',
          coverUrl: null,
          contentType: 'manhwa',
          chapterId: 'ch-1',
          chapterNumber: '1',
          pageIndex: 4,
          scrollRatio: 0.45,
        }),
      });
      expect(saved.status).toBe(200);
      const savedBody = await saved.json();
      expect(savedBody.chapterId).toBe('ch-1');
      expect(savedBody.pageIndex).toBe(4);

      const fetched = await app.request('/api/progress/mangadex/series-1');
      expect(fetched.status).toBe(200);
      expect((await fetched.json()).scrollRatio).toBe(0.45);

      const listed = await app.request('/api/progress?limit=5');
      expect(listed.status).toBe(200);
      expect((await listed.json()).progress).toHaveLength(1);

      const badLimit = await app.request('/api/progress?limit=0');
      expect(badLimit.status).toBe(400);

      const badPayload = await app.request('/api/progress/mangadex/series-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesTitle: 'Solo Leveling',
          coverUrl: null,
          contentType: 'manhwa',
          chapterId: 'ch-1',
          chapterNumber: '1',
          pageIndex: -1,
          scrollRatio: 2,
        }),
      });
      expect(badPayload.status).toBe(400);
    });

    it('toggles read chapters via PUT/DELETE and lists them via GET', async () => {
      const empty = await app.request('/api/read-chapters/mangadex/series-1');
      expect(empty.status).toBe(200);
      expect(await empty.json()).toEqual({ chapters: [] });

      const marked = await app.request(
        '/api/read-chapters/mangadex/series-1/ch-1',
        { method: 'PUT' },
      );
      expect(marked.status).toBe(200);
      expect((await marked.json()).chapterId).toBe('ch-1');

      const listed = await app.request('/api/read-chapters/mangadex/series-1');
      expect(listed.status).toBe(200);
      const listedBody = await listed.json();
      expect(listedBody.chapters).toHaveLength(1);
      expect(listedBody.chapters[0]?.chapterId).toBe('ch-1');

      const unmarked = await app.request(
        '/api/read-chapters/mangadex/series-1/ch-1',
        { method: 'DELETE' },
      );
      expect(unmarked.status).toBe(200);
      expect(await unmarked.json()).toEqual({ deleted: true });

      const afterDelete = await app.request(
        '/api/read-chapters/mangadex/series-1',
      );
      expect(afterDelete.status).toBe(200);
      expect(await afterDelete.json()).toEqual({ chapters: [] });
    });
  });

  describe('Preferences routes', () => {
    it('returns defaults, persists updates, and rejects invalid enums with 400', async () => {
      const defaults = await app.request('/api/preferences');
      expect(defaults.status).toBe(200);
      expect(await defaults.json()).toEqual(DEFAULT_READER_PREFERENCES);

      const updated = await app.request('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          readingMode: 'single-page',
          direction: 'rtl',
          fitMode: 'height',
          maxWidthPx: 1100,
          preferredLanguage: 'ja',
          contentRatings: ['safe'],
          readerBackground: 'oled',
        }),
      });
      expect(updated.status).toBe(200);
      expect(await updated.json()).toEqual({
        readingMode: 'single-page',
        direction: 'rtl',
        fitMode: 'height',
        maxWidthPx: 1100,
        preferredLanguage: 'ja',
        contentRatings: ['safe'],
        readerBackground: 'oled',
      });

      const persisted = await app.request('/api/preferences');
      expect(persisted.status).toBe(200);
      expect((await persisted.json()).readingMode).toBe('single-page');

      const sepiaRes = await app.request('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ readerBackground: 'sepia' }),
      });
      expect(sepiaRes.status).toBe(200);
      expect((await sepiaRes.json()).readerBackground).toBe('sepia');

      const invalidBg = await app.request('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ readerBackground: 'neon' }),
      });
      expect(invalidBg.status).toBe(400);

      const invalidMode = await app.request('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          readingMode: 'carousel',
          direction: 'rtl',
          fitMode: 'height',
          maxWidthPx: 1100,
          preferredLanguage: 'ja',
          contentRatings: ['safe'],
        }),
      });
      expect(invalidMode.status).toBe(400);

      const invalidRating = await app.request('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          readingMode: 'auto',
          direction: 'auto',
          fitMode: 'width',
          maxWidthPx: 900,
          preferredLanguage: 'en',
          contentRatings: ['safe', 'nsfw'],
        }),
      });
      expect(invalidRating.status).toBe(400);
    });
  });
});
