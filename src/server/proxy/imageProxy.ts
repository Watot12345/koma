import type { Context } from 'hono';
import type { SourceRegistry } from '../sources/types';

const USER_AGENT = 'KomaReader/1.0';
const CACHE_CONTROL = 'public, max-age=3600';
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
]);

/**
 * Validates that an upstream image URL uses HTTPS without credentials or
 * non-443 ports and matches an exact or `*.<suffix>` entry in `allowedHosts`.
 */
export function isAllowedImageUrl(
  rawUrl: string,
  allowedHosts: readonly string[],
): boolean {
  if (!rawUrl || allowedHosts.length === 0) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return false;
  }

  const parsedOrigin = parsed.origin.toLowerCase();
  const hasExplicitOriginMatch = allowedHosts.some((rawPattern) => {
    const pattern = rawPattern.trim().toLowerCase();
    if (!pattern.startsWith('http://') && !pattern.startsWith('https://')) {
      return false;
    }
    return parsedOrigin === pattern;
  });
  if (hasExplicitOriginMatch) {
    return true;
  }

  if (parsed.protocol !== 'https:') {
    return false;
  }

  if (parsed.port !== '' && parsed.port !== '443') {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    return false;
  }

  return allowedHosts.some((rawPattern) => {
    const pattern = rawPattern.trim().toLowerCase();
    if (
      !pattern ||
      pattern.startsWith('http://') ||
      pattern.startsWith('https://')
    ) {
      return false;
    }

    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(2);
      if (!suffix) {
        return false;
      }
      return (
        hostname.length > suffix.length + 1 && hostname.endsWith(`.${suffix}`)
      );
    }

    return hostname === pattern;
  });
}

/**
 * Creates a Hono route handler that proxies allowlisted HTTPS image URLs
 * directly as a byte stream without buffering to disk.
 */
export function createImageProxyHandler(
  registry: SourceRegistry,
  fetchFn: typeof fetch = fetch,
): (c: Context) => Promise<Response> {
  return async (c: Context): Promise<Response> => {
    const sourceId = c.req.query('source') ?? '';
    const rawUrl = c.req.query('url') ?? '';

    const adapter = sourceId ? registry.get(sourceId) : undefined;
    if (!adapter || !isAllowedImageUrl(rawUrl, adapter.allowedImageHosts)) {
      return c.json({ error: 'Image source or URL is not allowed' }, 403);
    }

    const targetUrl = new URL(rawUrl).toString();

    let upstream: Response;
    try {
      upstream = await fetchFn(targetUrl, {
        headers: {
          'User-Agent': USER_AGENT,
        },
        redirect: 'error',
      });
    } catch {
      return c.json({ error: 'Failed to fetch upstream image' }, 502);
    }

    if (!upstream.ok) {
      await upstream.body?.cancel().catch(() => {});
      return c.json({ error: `Upstream returned ${upstream.status}` }, 502);
    }

    const contentType = upstream.headers.get('content-type') ?? '';
    const mimeType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      await upstream.body?.cancel().catch(() => {});
      return c.json({ error: 'Upstream response is not a supported raster image' }, 502);
    }

    if (!upstream.body) {
      return c.json({ error: 'Upstream response had no body' }, 502);
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': CACHE_CONTROL,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  };
}
