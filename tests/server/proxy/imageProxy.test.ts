import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import {
  createImageProxyHandler,
  isAllowedImageUrl,
} from '../../../src/server/proxy/imageProxy';
import {
  SourceRegistry,
  type SourceAdapter,
} from '../../../src/server/sources/types';

const TEST_ALLOWED_HOSTS = [
  'uploads.mangadex.org',
  '*.mangadex.network',
] as const;

function createTestRegistry(): SourceRegistry {
  const registry = new SourceRegistry();
  const fakeAdapter: SourceAdapter = {
    id: 'mangadex',
    name: 'MangaDex',
    allowedImageHosts: [...TEST_ALLOWED_HOSTS],
    search: vi.fn(),
    getSeries: vi.fn(),
    getChapters: vi.fn(),
    getChapterPages: vi.fn(),
  };
  registry.register(fakeAdapter);
  return registry;
}

function createTestApp(fetchFn: typeof fetch): Hono {
  const app = new Hono();
  app.get('/api/proxy/image', createImageProxyHandler(createTestRegistry(), fetchFn));
  return app;
}

describe('isAllowedImageUrl', () => {
  it('allows exact and wildcard subdomain HTTPS hosts from the adapter allowlist', () => {
    expect(
      isAllowedImageUrl(
        'https://uploads.mangadex.org/covers/1/a.jpg',
        TEST_ALLOWED_HOSTS,
      ),
    ).toBe(true);
    expect(
      isAllowedImageUrl(
        'https://cmdxd98sb0x3yprd.mangadex.network/data/hash/1.png',
        TEST_ALLOWED_HOSTS,
      ),
    ).toBe(true);
    expect(
      isAllowedImageUrl(
        'https://UPLOADS.MANGADEX.ORG:443/covers/1/a.jpg',
        TEST_ALLOWED_HOSTS,
      ),
    ).toBe(true);
    expect(
      isAllowedImageUrl(
        'https://CDN-1.MANGADEX.NETWORK/data/hash/1.webp',
        TEST_ALLOWED_HOSTS,
      ),
    ).toBe(true);
  });

  it('rejects non-HTTPS, userinfo, non-443 ports, host bypasses, and malformed URLs', () => {
    const rejectedInputs = [
      'http://uploads.mangadex.org/a.jpg',
      'ftp://uploads.mangadex.org/a.jpg',
      'http://127.0.0.1:3001/api/library',
      'https://127.0.0.1/a.jpg',
      'https://[::1]/a.jpg',
      'https://uploads.mangadex.org.evil.com/a.jpg',
      'https://evilmangadex.network/a.jpg',
      'https://mangadex.network/a.jpg',
      'https://uploads.mangadex.org./a.jpg',
      'https://user:pass@uploads.mangadex.org/a.jpg',
      'https://user@uploads.mangadex.org/a.jpg',
      'https://uploads.mangadex.org:8443/a.jpg',
      'not-a-valid-url',
      '',
    ];

    for (const url of rejectedInputs) {
      expect(isAllowedImageUrl(url, TEST_ALLOWED_HOSTS), url).toBe(false);
    }
  });

  it('allows an exact configured HTTP origin while rejecting other ports, hosts, or userinfo', () => {
    const trustedOrigins = ['http://127.0.0.1:4567'] as const;

    expect(
      isAllowedImageUrl(
        'http://127.0.0.1:4567/api/v1/manga/1/thumbnail',
        trustedOrigins,
      ),
    ).toBe(true);

    expect(
      isAllowedImageUrl('http://127.0.0.1:4568/a.jpg', trustedOrigins),
    ).toBe(false);
    expect(
      isAllowedImageUrl('http://localhost:4567/a.jpg', trustedOrigins),
    ).toBe(false);
    expect(
      isAllowedImageUrl('http://user@127.0.0.1:4567/a.jpg', trustedOrigins),
    ).toBe(false);
    expect(
      isAllowedImageUrl('https://127.0.0.1:4567/a.jpg', trustedOrigins),
    ).toBe(false);
    // Hostname-only entries remain strictly HTTPS + port 443
    expect(
      isAllowedImageUrl(
        'http://uploads.mangadex.org/a.jpg',
        TEST_ALLOWED_HOSTS,
      ),
    ).toBe(false);
  });
});

describe('createImageProxyHandler', () => {
  it('rejects SSRF and bypass inputs with 403 without calling upstream fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const app = createTestApp(fetchFn);

    const forbiddenRequests = [
      '/api/proxy/image?source=mangadex&url=' +
        encodeURIComponent('http://uploads.mangadex.org/a.jpg'),
      '/api/proxy/image?source=mangadex&url=' +
        encodeURIComponent('http://127.0.0.1:3001/api/library'),
      '/api/proxy/image?source=mangadex&url=' +
        encodeURIComponent('https://uploads.mangadex.org.evil.com/a.jpg'),
      '/api/proxy/image?source=mangadex&url=' +
        encodeURIComponent('https://user:pass@uploads.mangadex.org/a.jpg'),
      '/api/proxy/image?source=mangadex&url=' +
        encodeURIComponent('https://uploads.mangadex.org:8443/a.jpg'),
      '/api/proxy/image?source=mangadex&url=' +
        encodeURIComponent('https://mangadex.network/a.jpg'),
      '/api/proxy/image?source=unknown&url=' +
        encodeURIComponent('https://uploads.mangadex.org/a.jpg'),
      '/api/proxy/image?source=mangadex&url=not-a-valid-url',
      '/api/proxy/image?source=mangadex',
      '/api/proxy/image?url=' +
        encodeURIComponent('https://uploads.mangadex.org/a.jpg'),
    ];

    for (const path of forbiddenRequests) {
      const res = await app.request(path);
      expect(res.status, path).toBe(403);
    }

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('streams upstream image bytes with Content-Type and Cache-Control: public, max-age=3600', async () => {
    const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(imageBytes, {
        status: 200,
        headers: {
          'content-type': 'image/png',
        },
      }),
    );
    const app = createTestApp(fetchFn);

    const targetUrl = 'https://cmdxd98sb0x3yprd.mangadex.network/data/hash/1.png';
    const res = await app.request(
      `/api/proxy/image?source=mangadex&url=${encodeURIComponent(targetUrl)}`,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(res.headers.get('content-security-policy')).toBe(
      "default-src 'none'; sandbox",
    );
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(imageBytes);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchFn.mock.calls[0];
    expect(calledUrl).toBe(targetUrl);
    expect(init?.redirect).toBe('error');
    const headers = new Headers(init?.headers);
    expect(headers.get('user-agent')).toBe('KomaReader/1.0');
  });

  it('rejects non-image upstream Content-Type with 502', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('<html><body>not an image</body></html>', {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
        },
      }),
    );
    const app = createTestApp(fetchFn);

    const targetUrl = 'https://uploads.mangadex.org/covers/1/a.jpg';
    const res = await app.request(
      `/api/proxy/image?source=mangadex&url=${encodeURIComponent(targetUrl)}`,
    );

    expect(res.status).toBe(502);
  });

  it('rejects image/svg+xml upstream Content-Type with 502 to prevent same-origin SVG XSS', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', {
        status: 200,
        headers: {
          'content-type': 'image/svg+xml; charset=utf-8',
        },
      }),
    );
    const app = createTestApp(fetchFn);

    const targetUrl = 'https://uploads.mangadex.org/covers/1/a.svg';
    const res = await app.request(
      `/api/proxy/image?source=mangadex&url=${encodeURIComponent(targetUrl)}`,
    );

    expect(res.status).toBe(502);
  });

  it('returns 502 when upstream fetch rejects (e.g. redirect error) or returns non-OK status', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('unexpected redirect'))
      .mockResolvedValueOnce(
        new Response('Not Found', {
          status: 404,
          headers: { 'content-type': 'text/plain' },
        }),
      );
    const app = createTestApp(fetchFn);

    const targetUrl = 'https://uploads.mangadex.org/covers/1/a.jpg';
    const encoded = encodeURIComponent(targetUrl);

    const redirectRes = await app.request(
      `/api/proxy/image?source=mangadex&url=${encoded}`,
    );
    expect(redirectRes.status).toBe(502);

    const notFoundRes = await app.request(
      `/api/proxy/image?source=mangadex&url=${encoded}`,
    );
    expect(notFoundRes.status).toBe(502);
  });
});
