import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from '../../../src/client/api/client';

describe('createApiClient', () => {
  it('serializes searchSeries query params accurately', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ items: [], total: 0, offset: 24, limit: 24 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const client = createApiClient(fetchFn);

    await client.searchSeries('mangadex', {
      q: '  Solo Leveling  ',
      tags: ['action', 'fantasy'],
      status: 'ongoing',
      contentType: 'manhwa',
      contentRatings: ['safe', 'suggestive'],
      offset: 24,
      limit: 24,
    });

    const calledUrl = new URL(
      String(fetchFn.mock.calls[0][0]),
      'http://localhost',
    );
    expect(calledUrl.pathname).toBe('/api/sources/mangadex/search');
    expect(calledUrl.searchParams.get('q')).toBe('Solo Leveling');
    expect(calledUrl.searchParams.get('tags')).toBe('action,fantasy');
    expect(calledUrl.searchParams.get('status')).toBe('ongoing');
    expect(calledUrl.searchParams.get('contentType')).toBe('manhwa');
    expect(calledUrl.searchParams.get('contentRatings')).toBe(
      'safe,suggestive',
    );
    expect(calledUrl.searchParams.get('offset')).toBe('24');
    expect(calledUrl.searchParams.get('limit')).toBe('24');
  });

  it('parses 429 retryAfterSec from JSON body or falls back to Retry-After header', async () => {
    const fetchBodyRetry = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: 'Too fast', retryAfterSec: 17 }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '99',
          },
        },
      ),
    );
    const client1 = createApiClient(fetchBodyRetry);
    await expect(client1.listSources()).rejects.toMatchObject({
      name: 'ApiError',
      status: 429,
      message: 'Too fast',
      retryAfterSec: 17,
    });

    const fetchHeaderRetry = vi.fn().mockResolvedValue(
      new Response('Rate limited', {
        status: 429,
        headers: {
          'Content-Type': 'text/plain',
          'Retry-After': '42',
        },
      }),
    );
    const client2 = createApiClient(fetchHeaderRetry);
    await expect(client2.listSources()).rejects.toMatchObject({
      name: 'ApiError',
      status: 429,
      message: 'Request failed with status 429',
      retryAfterSec: 42,
    });
  });

  it('returns null from getProgress on 404 and rethrows non-404 errors', async () => {
    const fetch404 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const client404 = createApiClient(fetch404);
    await expect(client404.getProgress('mangadex', 's-1')).resolves.toBeNull();

    const fetch500 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Server boom' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const client500 = createApiClient(fetch500);
    await expect(client500.getProgress('mangadex', 's-1')).rejects.toThrow(
      ApiError,
    );
  });

  it('forwards AbortSignal on getChapterPages', async () => {
    const controller = new AbortController();
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ chapterId: 'ch-1', sourceId: 'mangadex', pages: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const client = createApiClient(fetchFn);

    await client.getChapterPages('mangadex', 'ch-1', controller.signal);

    expect(fetchFn).toHaveBeenCalledWith(
      '/api/sources/mangadex/chapters/ch-1/pages',
      expect.objectContaining({ signal: controller.signal }),
    );
  });
});
