import { describe, expect, it, vi } from 'vitest';
import { SuwayomiAdapter } from '../../../src/server/sources/suwayomi';
import { SourceNotFoundError } from '../../../src/server/sources/types';

describe('SuwayomiAdapter', () => {
  const baseUrl = 'http://127.0.0.1:4567';

  it('exposes id, name, and trusted baseUrl origin in allowedImageHosts', () => {
    const adapter = new SuwayomiAdapter(baseUrl);
    expect(adapter.id).toBe('suwayomi');
    expect(adapter.name).toBe('Suwayomi (Extensions)');
    expect(adapter.allowedImageHosts).toEqual(['http://127.0.0.1:4567']);
  });

  it('searches mangas via GraphQL and normalizes contentType and proxied cover URLs', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            mangas: {
              totalCount: 2,
              nodes: [
                {
                  id: 101,
                  title: 'Solo Leveling',
                  thumbnailUrl: '/api/v1/manga/101/thumbnail',
                  status: 'COMPLETED',
                  genre: ['Action', 'Manhwa', 'Webtoon'],
                },
                {
                  id: 102,
                  title: 'Martial Peak',
                  thumbnailUrl: '/api/v1/manga/102/thumbnail',
                  status: 'ONGOING',
                  genre: ['Manhua', 'Fantasy'],
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const adapter = new SuwayomiAdapter(baseUrl, fetchFn, 'Bearer secret');
    const result = await adapter.search({ q: 'Solo', offset: 0, limit: 20 });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:4567/api/graphql');
    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer secret',
    );

    expect(result.total).toBe(2);
    expect(result.items).toEqual([
      {
        sourceId: 'suwayomi',
        id: '101',
        title: 'Solo Leveling',
        coverUrl:
          '/api/proxy/image?source=suwayomi&url=' +
          encodeURIComponent('http://127.0.0.1:4567/api/v1/manga/101/thumbnail'),
        status: 'completed',
        contentType: 'manhwa',
        tags: ['Action', 'Manhwa', 'Webtoon'],
        year: null,
      },
      {
        sourceId: 'suwayomi',
        id: '102',
        title: 'Martial Peak',
        coverUrl:
          '/api/proxy/image?source=suwayomi&url=' +
          encodeURIComponent('http://127.0.0.1:4567/api/v1/manga/102/thumbnail'),
        status: 'ongoing',
        contentType: 'manhua',
        tags: ['Manhua', 'Fantasy'],
        year: null,
      },
    ]);
  });

  it('returns normalized SeriesDetail from getSeries and null when missing', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              manga: {
                id: 101,
                title: 'Berserk',
                description: 'A dark tale.',
                thumbnailUrl: '/api/v1/manga/101/thumbnail',
                status: 'ONGOING',
                genre: ['Action', 'Seinen'],
                author: 'Kentaro Miura',
                artist: 'Kentaro Miura',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { manga: null } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const adapter = new SuwayomiAdapter(baseUrl, fetchFn);
    const detail = await adapter.getSeries('101');
    expect(detail).toMatchObject({
      sourceId: 'suwayomi',
      id: '101',
      title: 'Berserk',
      contentType: 'manga',
      description: 'A dark tale.',
      authors: ['Kentaro Miura'],
      artists: ['Kentaro Miura'],
    });
    expect(await adapter.getSeries('999')).toBeNull();
  });

  it('normalizes chapters from getChapters and throws SourceNotFoundError when manga is missing', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              manga: {
                id: 101,
                chapters: {
                  totalCount: 2,
                  nodes: [
                    {
                      id: 1,
                      chapterNumber: 1,
                      name: 'Chapter 1: Awakening',
                      scanlator: 'Asura',
                      uploadDate: '1704067200000',
                      pageCount: 22,
                    },
                    {
                      id: 2,
                      chapterNumber: 2,
                      name: 'Chapter 2',
                      scanlator: null,
                      uploadDate: null,
                      pageCount: 0,
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { manga: null } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const adapter = new SuwayomiAdapter(baseUrl, fetchFn);
    const result = await adapter.getChapters('101', { order: 'asc' });
    expect(result.total).toBe(2);
    expect(result.chapters[0]).toEqual({
      id: '1',
      sourceId: 'suwayomi',
      seriesId: '101',
      chapterNumber: '1',
      volume: null,
      title: 'Chapter 1: Awakening',
      language: 'en',
      scanlationGroup: 'Asura',
      publishedAt: new Date(1704067200000).toISOString(),
      pageCount: 22,
    });

    await expect(adapter.getChapters('999')).rejects.toBeInstanceOf(
      SourceNotFoundError,
    );
  });

  it('fetches proxied pages via fetchChapterPages mutation and throws SourceNotFoundError when missing', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              fetchChapterPages: {
                pages: [
                  '/api/v1/manga/101/chapter/1/page/0',
                  '/api/v1/manga/101/chapter/1/page/1',
                ],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { fetchChapterPages: null },
            errors: [{ message: 'Chapter not found' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const adapter = new SuwayomiAdapter(baseUrl, fetchFn);
    const pages = await adapter.getChapterPages('1');
    expect(pages).toEqual({
      chapterId: '1',
      sourceId: 'suwayomi',
      pages: [
        {
          index: 0,
          imageUrl:
            '/api/proxy/image?source=suwayomi&url=' +
            encodeURIComponent(
              'http://127.0.0.1:4567/api/v1/manga/101/chapter/1/page/0',
            ),
        },
        {
          index: 1,
          imageUrl:
            '/api/proxy/image?source=suwayomi&url=' +
            encodeURIComponent(
              'http://127.0.0.1:4567/api/v1/manga/101/chapter/1/page/1',
            ),
        },
      ],
    });

    await expect(adapter.getChapterPages('999')).rejects.toBeInstanceOf(
      SourceNotFoundError,
    );
  });
});
