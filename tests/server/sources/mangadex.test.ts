import { describe, expect, it, vi } from 'vitest';
import { MangaDexAdapter } from '../../../src/server/sources/mangadex';
import {
  SourceNotFoundError,
  SourceRateLimitError,
  SourceRegistry,
} from '../../../src/server/sources/types';
import {
  mangadexAtHomeResponse,
  mangadexChaptersResponse,
  mangadexSearchResponse,
  mangadexSeriesDetailResponse,
} from '../../fixtures/mangadexFixtures';

function makeJsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('MangaDexAdapter & SourceRegistry', () => {
  it('normalizes search results with cover URLs and infers contentType from originalLanguage (ko->manhwa, zh->manhua, ja->manga)', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse(mangadexSearchResponse),
    );
    const adapter = new MangaDexAdapter(fetchFn);

    const result = await adapter.search({
      q: 'Solo',
      contentType: 'manhwa',
      contentRatings: ['safe', 'suggestive'],
      limit: 20,
      offset: 0,
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [rawUrl, init] = fetchFn.mock.calls[0];
    const url = new URL(String(rawUrl));

    expect(url.origin + url.pathname).toBe('https://api.mangadex.org/manga');
    expect(url.searchParams.get('title')).toBe('Solo');
    expect(url.searchParams.getAll('includes[]')).toContain('cover_art');
    expect(url.searchParams.getAll('contentRating[]')).toEqual([
      'safe',
      'suggestive',
    ]);
    expect(url.searchParams.getAll('originalLanguage[]')).toEqual(['ko']);
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.get('offset')).toBe('0');
    expect(url.searchParams.get('order[followedCount]')).toBeNull();

    const headers = new Headers(init?.headers);
    expect(headers.get('user-agent')).toBe('KomaReader/1.0');

    expect(result.total).toBe(3);
    expect(result.offset).toBe(0);
    expect(result.limit).toBe(20);
    expect(result.items).toHaveLength(3);

    const expectedSoloCover = `/api/proxy/image?source=mangadex&url=${encodeURIComponent(
      'https://uploads.mangadex.org/covers/manga-ko-1/solo-cover.jpg.512.jpg',
    )}`;
    expect(result.items[0]).toEqual({
      sourceId: 'mangadex',
      id: 'manga-ko-1',
      title: 'Solo Leveling',
      coverUrl: expectedSoloCover,
      status: 'completed',
      contentType: 'manhwa',
      tags: ['Action', 'Fantasy'],
      year: 2018,
    });

    expect(result.items[1]).toEqual({
      sourceId: 'mangadex',
      id: 'manga-zh-2',
      title: 'Tales of Demons and Gods',
      coverUrl: null,
      status: 'ongoing',
      contentType: 'manhua',
      tags: [],
      year: 2015,
    });

    const expectedBerserkCover = `/api/proxy/image?source=mangadex&url=${encodeURIComponent(
      'https://uploads.mangadex.org/covers/manga-ja-3/berserk.png.512.jpg',
    )}`;
    expect(result.items[2]).toEqual({
      sourceId: 'mangadex',
      id: 'manga-ja-3',
      title: 'Berserk',
      coverUrl: expectedBerserkCover,
      status: 'ongoing',
      contentType: 'manga',
      tags: ['Dark Fantasy'],
      year: 1989,
    });
  });

  it('orders by followedCount desc when search query is empty and maps manhua to zh and zh-hk', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({ ...mangadexSearchResponse, data: [], total: 0 }),
    );
    const adapter = new MangaDexAdapter(fetchFn);

    await adapter.search({ contentType: 'manhua' });

    const [rawUrl] = fetchFn.mock.calls[0];
    const url = new URL(String(rawUrl));
    expect(url.searchParams.get('title')).toBeNull();
    expect(url.searchParams.get('order[followedCount]')).toBe('desc');
    expect(url.searchParams.getAll('originalLanguage[]')).toEqual([
      'zh',
      'zh-hk',
    ]);
  });

  it('returns null from getSeries when MangaDex responds 404 and normalizes authors/artists/description/tags on 200', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(makeJsonResponse(mangadexSeriesDetailResponse));
    const adapter = new MangaDexAdapter(fetchFn);

    const missing = await adapter.getSeries('does-not-exist');
    expect(missing).toBeNull();

    const detail = await adapter.getSeries('manga-ko-1');
    expect(detail).not.toBeNull();

    const [rawUrl] = fetchFn.mock.calls[1];
    const url = new URL(String(rawUrl));
    expect(url.origin + url.pathname).toBe(
      'https://api.mangadex.org/manga/manga-ko-1',
    );
    expect(url.searchParams.getAll('includes[]')).toEqual([
      'cover_art',
      'author',
      'artist',
    ]);

    expect(detail).toEqual({
      sourceId: 'mangadex',
      id: 'manga-ko-1',
      title: 'Solo Leveling',
      coverUrl: `/api/proxy/image?source=mangadex&url=${encodeURIComponent(
        'https://uploads.mangadex.org/covers/manga-ko-1/solo-cover.jpg.512.jpg',
      )}`,
      status: 'completed',
      contentType: 'manhwa',
      tags: ['Action'],
      year: 2018,
      description:
        'Ten years ago, the Gate appeared and connected the real world with the realm of magic and monsters.',
      authors: ['Chugong'],
      artists: ['DUBU (REDICE STUDIO)'],
      altTitles: ['나 혼자만 레벨업', 'Ore Dake Level Up na Ken'],
    });
  });

  it('normalizes chapters including oneshots with null chapterNumber and external/0-page chapters without throwing', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse(mangadexChaptersResponse),
    );
    const adapter = new MangaDexAdapter(fetchFn);

    const result = await adapter.getChapters('manga-ko-1', {
      language: 'en',
      order: 'asc',
      limit: 50,
      offset: 0,
    });

    const [rawUrl] = fetchFn.mock.calls[0];
    const url = new URL(String(rawUrl));
    expect(url.origin + url.pathname).toBe(
      'https://api.mangadex.org/manga/manga-ko-1/feed',
    );
    expect(url.searchParams.getAll('translatedLanguage[]')).toEqual(['en']);
    expect(url.searchParams.getAll('includes[]')).toContain('scanlation_group');
    expect(url.searchParams.get('order[chapter]')).toBe('asc');
    expect(url.searchParams.get('limit')).toBe('50');
    expect(url.searchParams.get('offset')).toBe('0');

    expect(result.total).toBe(3);
    expect(result.chapters).toEqual([
      {
        id: 'chap-1',
        sourceId: 'mangadex',
        seriesId: 'manga-ko-1',
        chapterNumber: '1',
        volume: '1',
        title: 'Prologue',
        language: 'en',
        scanlationGroup: 'Flame Scans',
        publishedAt: '2021-01-01T00:00:00+00:00',
        pageCount: 24,
      },
      {
        id: 'chap-oneshot',
        sourceId: 'mangadex',
        seriesId: 'manga-ko-1',
        chapterNumber: null,
        volume: null,
        title: 'Oneshot Special',
        language: 'en',
        scanlationGroup: 'Solo Scans',
        publishedAt: '2021-02-01T00:00:00+00:00',
        pageCount: 18,
      },
      {
        id: 'chap-external',
        sourceId: 'mangadex',
        seriesId: 'manga-ko-1',
        chapterNumber: '2',
        volume: '2',
        title: null,
        language: 'en',
        scanlationGroup: null,
        publishedAt: '2021-03-01T00:00:00+00:00',
        pageCount: 0,
      },
    ]);
  });

  it('throws SourceRateLimitError with retryAfterSec when upstream responds 429', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('Too Many Requests', {
        status: 429,
        headers: { 'Retry-After': '45' },
      }),
    );
    const adapter = new MangaDexAdapter(fetchFn);

    const err = await adapter.search({ q: 'Solo' }).catch((e) => e);
    expect(err).toBeInstanceOf(SourceRateLimitError);
    expect((err as SourceRateLimitError).retryAfterSec).toBe(45);
  });

  it('throws SourceNotFoundError when upstream responds 404 on getChapters or getChapterPages', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
    const adapter = new MangaDexAdapter(fetchFn);

    const chaptersErr = await adapter
      .getChapters('missing-series')
      .catch((e) => e);
    expect(chaptersErr).toBeInstanceOf(SourceNotFoundError);

    const pagesErr = await adapter
      .getChapterPages('missing-chapter')
      .catch((e) => e);
    expect(pagesErr).toBeInstanceOf(SourceNotFoundError);
  });

  it('builds proxied page URLs from at-home/server response', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse(mangadexAtHomeResponse),
    );
    const adapter = new MangaDexAdapter(fetchFn);

    const result = await adapter.getChapterPages('chap-1');

    const [rawUrl] = fetchFn.mock.calls[0];
    expect(String(rawUrl)).toBe(
      'https://api.mangadex.org/at-home/server/chap-1',
    );

    expect(result).toEqual({
      chapterId: 'chap-1',
      sourceId: 'mangadex',
      pages: [
        {
          index: 0,
          imageUrl: `/api/proxy/image?source=mangadex&url=${encodeURIComponent(
            'https://cmdxd98sb0x3yprd.mangadex.network/data/abcdef1234567890/x1-abc.png',
          )}`,
        },
        {
          index: 1,
          imageUrl: `/api/proxy/image?source=mangadex&url=${encodeURIComponent(
            'https://cmdxd98sb0x3yprd.mangadex.network/data/abcdef1234567890/x2-def.jpg',
          )}`,
        },
      ],
    });
  });

  it('exposes allowedImageHosts containing uploads.mangadex.org and *.mangadex.network and registers cleanly in SourceRegistry', () => {
    const adapter = new MangaDexAdapter();

    expect(adapter.id).toBe('mangadex');
    expect(adapter.name).toBe('MangaDex');
    expect(adapter.allowedImageHosts).toContain('uploads.mangadex.org');
    expect(adapter.allowedImageHosts).toContain('*.mangadex.network');

    const registry = new SourceRegistry();
    registry.register(adapter);

    expect(registry.get('mangadex')).toBe(adapter);
    expect(registry.get('unknown')).toBeUndefined();
    expect(registry.list()).toEqual([{ id: 'mangadex', name: 'MangaDex' }]);
  });
});
