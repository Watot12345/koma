import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../../../src/client/api/client';
import { App } from '../../../src/client/App';
import { createApp } from '../../../src/server/app';
import { createDatabase } from '../../../src/server/db/database';
import { LibraryRepository } from '../../../src/server/db/repository';
import { MangaDexAdapter } from '../../../src/server/sources/mangadex';
import { SourceRegistry } from '../../../src/server/sources/types';
import {
  mangadexAtHomeResponse,
  mangadexChaptersResponse,
  mangadexSearchResponse,
  mangadexSeriesDetailResponse,
} from '../../fixtures/mangadexFixtures';

function createSystemHarness(upstreamFetch: typeof fetch) {
  const db = createDatabase(':memory:');
  const repository = new LibraryRepository(db);
  const registry = new SourceRegistry();
  registry.register(new MangaDexAdapter(upstreamFetch));

  const honoApp = createApp({
    repository,
    registry,
    fetchFn: upstreamFetch,
  });

  const client = createApiClient((input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    return Promise.resolve(honoApp.request(url, init));
  });

  return {
    db,
    repository,
    client,
    close: () => db.close(),
  };
}

function defaultUpstreamResponse(input: RequestInfo | URL): Response {
  const url = String(input);
  if (url.includes('/manga/manga-ko-1/feed')) {
    return new Response(JSON.stringify(mangadexChaptersResponse), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (url.includes('/manga/manga-ko-1')) {
    return new Response(JSON.stringify(mangadexSeriesDetailResponse), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (url.includes('/at-home/server/')) {
    return new Response(JSON.stringify(mangadexAtHomeResponse), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (url.includes('/manga?')) {
    return new Response(JSON.stringify(mangadexSearchResponse), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return new Response('Not found', { status: 404 });
}

describe('Full-stack system & UX flows (App -> ApiClient -> Hono -> SQLite -> MangaDexAdapter)', () => {
  let closeDb: (() => void) | null = null;

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function showModal(
      this: HTMLDialogElement,
    ) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(
      this: HTMLDialogElement,
    ) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    closeDb?.();
    closeDb = null;
  });

  it('walks cold-start empty Library -> Browse -> Series Detail -> Add to Library -> Read -> persisted Library', async () => {
    const user = userEvent.setup();
    const upstreamFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => defaultUpstreamResponse(input));
    const harness = createSystemHarness(upstreamFetch);
    closeDb = harness.close;

    render(
      <MemoryRouter initialEntries={['/']}>
        <App client={harness.client} />
      </MemoryRouter>,
    );

    // 1. Cold-start empty state backed by real empty SQLite DB
    expect(await screen.findByText(/your library is empty/i)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /browse series/i }));

    // 2. Browse loads real normalized MangaDex search fixtures through Hono
    expect(await screen.findByText('Solo Leveling')).toBeInTheDocument();
    await user.click(screen.getByText('Solo Leveling'));

    // 3. Series Detail renders metadata & chapters, adds to real SQLite library
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add to library/i }));
    expect(
      await screen.findByLabelText(/library status/i),
    ).toHaveValue('reading');
    expect(harness.repository.listLibrary()).toHaveLength(1);

    // 4. Open chapter in Reader (manhwa -> long-strip mode)
    await user.click(screen.getByRole('link', { name: /start reading/i }));
    const panels = await screen.findAllByRole('img');
    expect(panels).toHaveLength(2);
    expect(panels[0]).toHaveAttribute(
      'src',
      expect.stringContaining('/api/proxy/image?source=mangadex'),
    );

    // 5. Return to Series -> navigate to Library -> series is persisted from SQLite
    await user.click(screen.getByRole('link', { name: /← series/i }));
    await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' });
    await user.click(screen.getByRole('link', { name: /^library$/i }));
    expect(await screen.findByText('Solo Leveling')).toBeInTheDocument();
  });

  it('propagates Settings language changes end-to-end through SQLite to active Series Detail chapters', async () => {
    const user = userEvent.setup();
    const upstreamFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => defaultUpstreamResponse(input));
    const harness = createSystemHarness(upstreamFetch);
    closeDb = harness.close;

    render(
      <MemoryRouter initialEntries={['/series/mangadex/manga-ko-1']}>
        <App client={harness.client} />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { level: 1, name: 'Solo Leveling' });

    await user.click(screen.getByRole('button', { name: /settings/i }));
    const langSelect = await screen.findByLabelText(/default language/i);
    await user.selectOptions(langSelect, 'ja');

    await waitFor(() => {
      expect(harness.repository.getPreferences().preferredLanguage).toBe('ja');
    });

    await waitFor(() => {
      const feedCalls = upstreamFetch.mock.calls.filter(([req]) =>
        String(req).includes('/manga/manga-ko-1/feed'),
      );
      expect(
        feedCalls.some(([req]) =>
          String(req).includes('translatedLanguage%5B%5D=ja'),
        ),
      ).toBe(true);
    });
  });

  it('surfaces upstream 429 rate-limit through Hono and ApiClient to BrowsePage Retry recovery', async () => {
    const user = userEvent.setup();
    let searchCalls = 0;
    const upstreamFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/manga?')) {
          searchCalls += 1;
          if (searchCalls === 1) {
            return new Response('Too many requests', {
              status: 429,
              headers: { 'Retry-After': '9' },
            });
          }
        }
        return defaultUpstreamResponse(input);
      });

    const harness = createSystemHarness(upstreamFetch);
    closeDb = harness.close;

    render(
      <MemoryRouter initialEntries={['/browse']}>
        <App client={harness.client} />
      </MemoryRouter>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/rate limit/i);
    expect(alert).toHaveTextContent(/9/);

    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Solo Leveling')).toBeInTheDocument();
  });

  it('maps upstream 404 on chapter pages to 404 error banner with Retry and Back to Series', async () => {
    const upstreamFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/at-home/server/missing-chap')) {
          return new Response(JSON.stringify({ result: 'error' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return defaultUpstreamResponse(input);
      });

    const harness = createSystemHarness(upstreamFetch);
    closeDb = harness.close;

    render(
      <MemoryRouter initialEntries={['/read/mangadex/manga-ko-1/missing-chap']}>
        <App client={harness.client} />
      </MemoryRouter>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/not found/i);
    expect(within(alert).getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(
      within(alert).getByRole('link', { name: /back to series/i }),
    ).toHaveAttribute('href', '/series/mangadex/manga-ko-1');
  });
});
