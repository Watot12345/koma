import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../../src/client/api/client';
import { ReaderPage } from '../../../src/client/pages/ReaderPage';
import {
  DEFAULT_READER_PREFERENCES,
  type ChapterPages,
  type ChapterSummary,
  type ReaderPreferences,
  type SeriesDetail,
} from '../../../src/shared/types';

const manhwaSeries: SeriesDetail = {
  sourceId: 'mangadex',
  id: 'series-manhwa',
  title: 'Solo Leveling',
  coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover-manhwa',
  status: 'completed',
  contentType: 'manhwa',
  tags: ['Action'],
  year: 2018,
  description: 'A weak hunter awakens.',
  authors: ['Chugong'],
  artists: ['DUBU'],
  altTitles: [],
};

const mangaSeries: SeriesDetail = {
  sourceId: 'mangadex',
  id: 'series-manga',
  title: 'Berserk',
  coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover-manga',
  status: 'ongoing',
  contentType: 'manga',
  tags: ['Fantasy'],
  year: 1989,
  description: 'The Black Swordsman.',
  authors: ['Kentaro Miura'],
  artists: ['Kentaro Miura'],
  altTitles: [],
};

const sampleChapters: ChapterSummary[] = [
  {
    id: 'ch-1',
    sourceId: 'mangadex',
    seriesId: 'series-manhwa',
    chapterNumber: '1',
    volume: '1',
    title: 'Chapter One',
    language: 'en',
    scanlationGroup: 'Team A',
    publishedAt: '2026-01-01T00:00:00.000Z',
    pageCount: 4,
  },
  {
    id: 'ch-2',
    sourceId: 'mangadex',
    seriesId: 'series-manhwa',
    chapterNumber: '2',
    volume: '1',
    title: 'Chapter Two',
    language: 'en',
    scanlationGroup: 'Team A',
    publishedAt: '2026-01-02T00:00:00.000Z',
    pageCount: 3,
  },
];

const ch1Pages: ChapterPages = {
  chapterId: 'ch-1',
  sourceId: 'mangadex',
  pages: [
    { index: 0, imageUrl: '/api/proxy/image?sourceId=mangadex&url=ch1-p1' },
    { index: 1, imageUrl: '/api/proxy/image?sourceId=mangadex&url=ch1-p2' },
    { index: 2, imageUrl: '/api/proxy/image?sourceId=mangadex&url=ch1-p3' },
    { index: 3, imageUrl: '/api/proxy/image?sourceId=mangadex&url=ch1-p4' },
  ],
};

const ch2Pages: ChapterPages = {
  chapterId: 'ch-2',
  sourceId: 'mangadex',
  pages: [
    { index: 0, imageUrl: '/api/proxy/image?sourceId=mangadex&url=ch2-p1' },
    { index: 1, imageUrl: '/api/proxy/image?sourceId=mangadex&url=ch2-p2' },
  ],
};

function createMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  let currentPrefs: ReaderPreferences = { ...DEFAULT_READER_PREFERENCES };

  return {
    listSources: vi.fn().mockResolvedValue([]),
    searchSeries: vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      offset: 0,
      limit: 20,
    }),
    getSeries: vi.fn().mockResolvedValue(manhwaSeries),
    getChapters: vi.fn().mockResolvedValue({
      chapters: sampleChapters,
      total: sampleChapters.length,
    }),
    getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
    listLibrary: vi.fn().mockResolvedValue([]),
    addToLibrary: vi.fn(),
    updateLibraryStatus: vi.fn(),
    removeFromLibrary: vi.fn().mockResolvedValue(undefined),
    listProgress: vi.fn().mockResolvedValue([]),
    getProgress: vi.fn().mockResolvedValue(null),
    saveProgress: vi.fn().mockImplementation(async (sourceId, seriesId, input) => ({
      sourceId,
      seriesId,
      ...input,
      updatedAt: '2026-01-03T00:00:00.000Z',
    })),
    listReadChapters: vi.fn().mockResolvedValue([]),
    markChapterRead: vi.fn().mockImplementation(async (sourceId, seriesId, chapterId) => ({
      sourceId,
      seriesId,
      chapterId,
      readAt: '2026-01-03T00:00:00.000Z',
    })),
    unmarkChapterRead: vi.fn().mockResolvedValue(undefined),
    getPreferences: vi.fn().mockImplementation(async () => ({ ...currentPrefs })),
    updatePreferences: vi.fn().mockImplementation(async (partial) => {
      currentPrefs = { ...currentPrefs, ...partial };
      return { ...currentPrefs };
    }),
    ...overrides,
  };
}

function renderReader(
  client: ApiClient,
  initialRoute = '/read/mangadex/series-manhwa/ch-1',
) {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route
          path="/read/:sourceId/:seriesId/:chapterId"
          element={<ReaderPage client={client} />}
        />
        <Route
          path="/series/:sourceId/:seriesId"
          element={<div>Series Page</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement,
  ) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  });
});

afterEach(() => {
  cleanup();
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
  localStorage.removeItem('koma-autoscroll-speed');
  localStorage.removeItem('koma-reader-dimmer');
  localStorage.removeItem('koma-reader-warmth');
  localStorage.removeItem('koma-wake-lock');
  localStorage.removeItem('koma-incognito-mode');
  localStorage.removeItem('koma-series-prefs:mangadex:series-manhwa');
  localStorage.removeItem('koma-series-prefs:mangadex:series-manga');
  vi.restoreAllMocks();
});

describe('ReaderPage', () => {
  it('renders gapless long-strip panels for manhwa with fetchpriority="high" on first 2 panels and deferred class + loading="lazy" on panels index >= 2', async () => {
    const client = createMockClient();

    const { container } = renderReader(client);

    const images = await screen.findAllByRole('img');
    expect(images).toHaveLength(4);

    const panels = container.querySelectorAll('.reader-panel');
    expect(panels).toHaveLength(4);

    // First 2 panels (index 0, 1): fetchpriority="high", NO loading="lazy", NO .reader-panel--deferred
    for (const idx of [0, 1]) {
      expect(panels[idx]).not.toHaveClass('reader-panel--deferred');
      expect(images[idx]).toHaveAttribute('fetchpriority', 'high');
      expect(images[idx]).not.toHaveAttribute('loading', 'lazy');
    }

    // Remaining panels (index >= 2): .reader-panel--deferred, loading="lazy", NO fetchpriority
    for (const idx of [2, 3]) {
      expect(panels[idx]).toHaveClass('reader-panel--deferred');
      expect(images[idx]).toHaveAttribute('loading', 'lazy');
      expect(images[idx]).not.toHaveAttribute('fetchpriority');
    }
  });

  it('shows inline Retry button when a single panel image errors and reloads only that panel on click', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    renderReader(client);

    const initialImages = await screen.findAllByRole('img');
    expect(initialImages).toHaveLength(4);
    const panel0Src = initialImages[0].getAttribute('src');
    const panel1Src = initialImages[1].getAttribute('src');
    const panel2Src = initialImages[2].getAttribute('src');

    // Trigger error ONLY on panel index 1
    fireEvent.error(initialImages[1]);

    const retryButton = await screen.findByRole('button', { name: /retry/i });
    expect(retryButton).toBeInTheDocument();

    // Other panels stay intact
    const remainingImages = screen.getAllByRole('img');
    expect(remainingImages).toHaveLength(3);
    expect(remainingImages[0]).toHaveAttribute('src', panel0Src);
    expect(remainingImages[1]).toHaveAttribute('src', panel2Src);

    // Click Retry -> reloads only panel 1 with cache-busting param
    await user.click(retryButton);

    const reloadedImages = await screen.findAllByRole('img');
    expect(reloadedImages).toHaveLength(4);
    expect(reloadedImages[0]).toHaveAttribute('src', panel0Src);
    expect(reloadedImages[1]).toHaveAttribute('src', `${panel1Src}&retry=1`);
    expect(reloadedImages[2]).toHaveAttribute('src', panel2Src);
  });

  it('renders single-page RTL reader for manga and navigates via ArrowLeft (next in RTL) and ArrowRight (prev in RTL)', async () => {
    const mangaChapters: ChapterSummary[] = [
      { ...sampleChapters[0], seriesId: 'series-manga', pageCount: 3 },
    ];
    const mangaPages: ChapterPages = {
      chapterId: 'ch-1',
      sourceId: 'mangadex',
      pages: [
        { index: 0, imageUrl: '/api/proxy/image?sourceId=mangadex&url=m-p1' },
        { index: 1, imageUrl: '/api/proxy/image?sourceId=mangadex&url=m-p2' },
        { index: 2, imageUrl: '/api/proxy/image?sourceId=mangadex&url=m-p3' },
      ],
    };

    const client = createMockClient({
      getSeries: vi.fn().mockResolvedValue(mangaSeries),
      getChapters: vi.fn().mockResolvedValue({
        chapters: mangaChapters,
        total: mangaChapters.length,
      }),
      getChapterPages: vi.fn().mockResolvedValue(mangaPages),
    });

    renderReader(client, '/read/mangadex/series-manga/ch-1');

    // Page 1 of 3 initially
    const firstImg = await screen.findByRole('img');
    expect(firstImg).toHaveAttribute('src', mangaPages.pages[0].imageUrl);
    expect(screen.getByText(/1\s*\/\s*3/)).toBeInTheDocument();
    expect(client.markChapterRead).not.toHaveBeenCalled();

    // In RTL, ArrowLeft goes to NEXT page (Page 2)
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(screen.getByRole('img')).toHaveAttribute(
        'src',
        mangaPages.pages[1].imageUrl,
      );
    });
    expect(screen.getByText(/2\s*\/\s*3/)).toBeInTheDocument();

    // In RTL, ArrowRight goes to PREVIOUS page (Page 1)
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(screen.getByRole('img')).toHaveAttribute(
        'src',
        mangaPages.pages[0].imageUrl,
      );
    });
    expect(screen.getByText(/1\s*\/\s*3/)).toBeInTheDocument();

    // Advance to last page (Page 3) -> auto-calls markChapterRead
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(screen.getByRole('img')).toHaveAttribute(
        'src',
        mangaPages.pages[2].imageUrl,
      );
    });
    expect(screen.getByText(/3\s*\/\s*3/)).toBeInTheDocument();

    await waitFor(() => {
      expect(client.markChapterRead).toHaveBeenCalledWith(
        'mangadex',
        'series-manga',
        'ch-1',
      );
    });
  });

  it('persists progress on scrollend in long-strip mode and marks chapter read when scrollRatio >= 0.9', async () => {
    const hasOwnOnScrollEnd = Object.prototype.hasOwnProperty.call(
      window,
      'onscrollend',
    );
    const originalOnScrollEnd = (window as unknown as Record<string, unknown>)
      .onscrollend;
    Object.defineProperty(window, 'onscrollend', {
      configurable: true,
      writable: true,
      value: null,
    });

    const originalScrollHeight = Object.getOwnPropertyDescriptor(
      document.documentElement,
      'scrollHeight',
    );
    const originalInnerHeight = Object.getOwnPropertyDescriptor(
      window,
      'innerHeight',
    );
    const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');

    try {
      Object.defineProperty(document.documentElement, 'scrollHeight', {
        configurable: true,
        value: 2000,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: 1000,
      });
      Object.defineProperty(window, 'scrollY', {
        configurable: true,
        value: 950,
      });

      const client = createMockClient();
      renderReader(client);

      await screen.findAllByRole('img');

      act(() => {
        window.dispatchEvent(new Event('scrollend'));
      });

      await waitFor(() => {
        expect(client.saveProgress).toHaveBeenCalledWith(
          'mangadex',
          'series-manhwa',
          expect.objectContaining({
            chapterId: 'ch-1',
            scrollRatio: 0.95,
          }),
        );
      });

      await waitFor(() => {
        expect(client.markChapterRead).toHaveBeenCalledWith(
          'mangadex',
          'series-manhwa',
          'ch-1',
        );
      });
    } finally {
      if (hasOwnOnScrollEnd) {
        Object.defineProperty(window, 'onscrollend', {
          configurable: true,
          writable: true,
          value: originalOnScrollEnd,
        });
      } else {
        delete (window as unknown as Record<string, unknown>).onscrollend;
      }
      if (originalScrollHeight) {
        Object.defineProperty(
          document.documentElement,
          'scrollHeight',
          originalScrollHeight,
        );
      }
      if (originalInnerHeight) {
        Object.defineProperty(window, 'innerHeight', originalInnerHeight);
      }
      if (originalScrollY) {
        Object.defineProperty(window, 'scrollY', originalScrollY);
      }
    }
  });

  it('opens Reader Settings and Chapter List via ModalDialog and updates global preferences', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    renderReader(client);
    await screen.findAllByRole('img');

    // Open Chapter List modal
    const chaptersBtn = screen.getByRole('button', { name: /chapters/i });
    await user.click(chaptersBtn);

    const chaptersDialog = screen.getByRole('dialog', { name: /chapters/i });
    expect(chaptersDialog).toBeInTheDocument();
    expect(within(chaptersDialog).getByText(/Ch\. 1/)).toBeInTheDocument();
    expect(within(chaptersDialog).getByText(/Ch\. 2/)).toBeInTheDocument();

    // Close Chapter List modal
    await user.click(
      within(chaptersDialog).getByRole('button', { name: /close/i }),
    );

    // Open Reader Settings modal
    const settingsBtn = screen.getByRole('button', {
      name: /reader settings|settings/i,
    });
    await user.click(settingsBtn);

    const settingsDialog = screen.getByRole('dialog', {
      name: /reader settings/i,
    });
    expect(settingsDialog).toBeInTheDocument();

    // Switch readingMode to 'double-page'
    const doublePageBtn = within(settingsDialog).getByRole('button', {
      name: /double page/i,
    });
    await user.click(doublePageBtn);

    expect(client.updatePreferences).toHaveBeenCalledWith({
      readingMode: 'double-page',
    });

    // Reader now renders 2 pages side-by-side
    await waitFor(() => {
      const visibleImages = screen.getAllByRole('img');
      expect(visibleImages).toHaveLength(2);
    });
  });

  it('aborts/ignores stale chapter page response when switching chapters mid-flight', async () => {
    const user = userEvent.setup();

    let resolveCh1!: (value: ChapterPages) => void;
    let ch1Signal: AbortSignal | undefined;

    const getChapterPages = vi.fn(
      (_sourceId: string, chapterId: string, signal?: AbortSignal) => {
        if (chapterId === 'ch-1') {
          ch1Signal = signal;
          return new Promise<ChapterPages>((resolve) => {
            resolveCh1 = resolve;
          });
        }
        return Promise.resolve(ch2Pages);
      },
    );

    const client = createMockClient({ getChapterPages });

    renderReader(client, '/read/mangadex/series-manhwa/ch-1');

    // Wait for chapters list to load so Next Chapter link is available
    const nextChapterLink = await screen.findByRole('link', {
      name: /next chapter/i,
    });
    expect(ch1Signal).toBeDefined();
    expect(ch1Signal?.aborted).toBe(false);

    // Switch to Chapter 2 while Chapter 1 pages are still in-flight
    await user.click(nextChapterLink);

    // Chapter 1 request was aborted
    expect(ch1Signal?.aborted).toBe(true);

    // Chapter 2 pages render
    await waitFor(() => {
      const imgs = screen.getAllByRole('img');
      expect(imgs).toHaveLength(2);
      expect(imgs[0]).toHaveAttribute('src', ch2Pages.pages[0].imageUrl);
      expect(imgs[1]).toHaveAttribute('src', ch2Pages.pages[1].imageUrl);
    });

    // Now resolve the stale Chapter 1 promise
    await act(async () => {
      resolveCh1(ch1Pages);
      await Promise.resolve();
    });

    // Chapter 2 pages must remain rendered; Chapter 1 pages must NEVER flash
    const finalImgs = screen.getAllByRole('img');
    expect(finalImgs).toHaveLength(2);
    expect(finalImgs[0]).toHaveAttribute('src', ch2Pages.pages[0].imageUrl);
    expect(finalImgs[1]).toHaveAttribute('src', ch2Pages.pages[1].imageUrl);

    // Chapter switch resets scroll position to top
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('keeps final 2-page spread intact when pressing ArrowLeft (RTL) at spread 3–4 of a 4-page double-page chapter', async () => {
    const client = createMockClient({
      getSeries: vi.fn().mockResolvedValue(mangaSeries),
      getPreferences: vi.fn().mockResolvedValue({
        ...DEFAULT_READER_PREFERENCES,
        readingMode: 'double-page',
        direction: 'rtl',
      }),
      getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
    });

    renderReader(client, '/read/mangadex/series-manga/ch-1');

    // Initial spread: 1–2 / 4
    await waitFor(() => {
      expect(screen.getByText(/1–2\s*\/\s*4/)).toBeInTheDocument();
    });
    expect(screen.getAllByRole('img')).toHaveLength(2);

    // Advance to spread 3–4 / 4
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(screen.getByText(/3–4\s*\/\s*4/)).toBeInTheDocument();
    });
    expect(screen.getAllByRole('img')).toHaveLength(2);

    // Pressing ArrowLeft again on the last spread must keep spread 3–4 intact (not collapse to 4 / 4)
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(screen.getByText(/3–4\s*\/\s*4/)).toBeInTheDocument();
    });
    const imgs = screen.getAllByRole('img');
    expect(imgs).toHaveLength(2);
    expect(imgs[0]).toHaveAttribute('src', ch1Pages.pages[2].imageUrl);
    expect(imgs[1]).toHaveAttribute('src', ch1Pages.pages[3].imageUrl);
  });

  it('gates rendering and progress persistence until series & prefs load, and surfaces getSeries errors', async () => {
    let resolveSeries!: (value: SeriesDetail) => void;
    const delayedSeriesPromise = new Promise<SeriesDetail>((resolve) => {
      resolveSeries = resolve;
    });

    const singlePageChapter: ChapterPages = {
      chapterId: 'ch-1',
      sourceId: 'mangadex',
      pages: [
        { index: 0, imageUrl: '/api/proxy/image?sourceId=mangadex&url=only-p1' },
      ],
    };

    const client = createMockClient({
      getSeries: vi.fn().mockReturnValue(delayedSeriesPromise),
      getChapterPages: vi.fn().mockResolvedValue(singlePageChapter),
    });

    renderReader(client, '/read/mangadex/series-manhwa/ch-1');

    // While series is still pending, reader must stay in loading state and NEVER call saveProgress with empty seriesTitle
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
    expect(screen.queryByRole('img')).toBeNull();
    expect(client.saveProgress).not.toHaveBeenCalled();
    expect(client.markChapterRead).not.toHaveBeenCalled();

    // Now resolve series -> renders in manhwa long-strip mode
    await act(async () => {
      resolveSeries(manhwaSeries);
      await Promise.resolve();
    });

    const imgs = await screen.findAllByRole('img');
    expect(imgs).toHaveLength(1);
    expect(client.saveProgress).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ seriesTitle: '' }),
    );

    // Clean up and verify getSeries error is surfaced in role="alert"
    cleanup();
    const errorClient = createMockClient({
      getSeries: vi.fn().mockRejectedValue(new Error('Series failed to load')),
    });
    renderReader(errorClient, '/read/mangadex/series-manhwa/ch-1');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Series failed to load');
  });

  it('restores saved pageIndex when opening a chapter with matching progress.chapterId', async () => {
    const client = createMockClient({
      getSeries: vi.fn().mockResolvedValue(mangaSeries),
      getPreferences: vi.fn().mockResolvedValue({
        ...DEFAULT_READER_PREFERENCES,
        readingMode: 'single-page',
        direction: 'rtl',
      }),
      getProgress: vi.fn().mockResolvedValue({
        sourceId: 'mangadex',
        seriesId: 'series-manga',
        seriesTitle: 'Berserk',
        coverUrl: mangaSeries.coverUrl,
        contentType: 'manga',
        chapterId: 'ch-1',
        chapterNumber: '1',
        pageIndex: 2,
        scrollRatio: 0.66,
        updatedAt: '2026-01-03T00:00:00.000Z',
      }),
      getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
    });

    renderReader(client, '/read/mangadex/series-manga/ch-1');

    // Saved pageIndex=2 -> displays Page 3 / 4
    await waitFor(() => {
      expect(screen.getByText(/3\s*\/\s*4/)).toBeInTheDocument();
    });
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      ch1Pages.pages[2].imageUrl,
    );
  });

  it('sets inert on the collapsible reader toolbar header when hidden', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    const { container } = renderReader(client);
    await screen.findAllByRole('img');

    const header = container.querySelector('header.reader-toolbar') as HTMLElement;
    expect(header).not.toBeNull();
    expect(header).not.toHaveAttribute('inert');

    // Click reader stage to hide toolbar
    const stage = container.querySelector('.reader-stage') as HTMLElement;
    await user.click(stage);

    expect(header).toHaveAttribute('inert');
  });

  it('supports Space, Shift+Space, j, and k keyboard shortcuts in paged mode', async () => {
    const client = createMockClient({
      getSeries: vi.fn().mockResolvedValue(mangaSeries),
      getPreferences: vi.fn().mockResolvedValue({
        ...DEFAULT_READER_PREFERENCES,
        readingMode: 'single-page',
        direction: 'rtl',
      }),
      getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
    });

    renderReader(client, '/read/mangadex/series-manga/ch-1');
    await waitFor(() => {
      expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: ' ' });
    await waitFor(() => {
      expect(screen.getByText(/2\s*\/\s*4/)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'j' });
    await waitFor(() => {
      expect(screen.getByText(/3\s*\/\s*4/)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'k' });
    await waitFor(() => {
      expect(screen.getByText(/2\s*\/\s*4/)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: ' ', shiftKey: true });
    await waitFor(() => {
      expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
    });
  });

  it('shows friendly 429 rate-limit message and Retry button when chapter pages fail', async () => {
    const { ApiError } = await import('../../../src/client/api/client');
    const user = userEvent.setup();
    const getChapterPages = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(429, 'Too many requests', 12))
      .mockResolvedValueOnce(ch1Pages);

    const client = createMockClient({ getChapterPages });
    renderReader(client, '/read/mangadex/series-manhwa/ch-1');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/rate limit/i);
    expect(alert).toHaveTextContent(/12/);

    const retryBtn = screen.getByRole('button', { name: /retry/i });
    await user.click(retryBtn);

    const imgs = await screen.findAllByRole('img');
    expect(imgs).toHaveLength(ch1Pages.pages.length);
    expect(getChapterPages).toHaveBeenCalledTimes(2);
  });

  it('fetches remaining chapters when total exceeds 500', async () => {
    const firstBatch: ChapterSummary[] = Array.from({ length: 500 }, (_, i) => ({
      id: `ch-${i + 1}`,
      sourceId: 'mangadex',
      seriesId: 'series-manhwa',
      chapterNumber: String(i + 1),
      volume: null,
      title: `Chapter ${i + 1}`,
      language: 'en',
      scanlationGroup: null,
      publishedAt: null,
      pageCount: 10,
    }));
    const secondBatch: ChapterSummary[] = [
      {
        id: 'ch-501',
        sourceId: 'mangadex',
        seriesId: 'series-manhwa',
        chapterNumber: '501',
        volume: null,
        title: 'Chapter 501',
        language: 'en',
        scanlationGroup: null,
        publishedAt: null,
        pageCount: 10,
      },
    ];

    const getChapters = vi
      .fn()
      .mockResolvedValueOnce({ chapters: firstBatch, total: 501 })
      .mockResolvedValueOnce({ chapters: secondBatch, total: 501 });

    const client = createMockClient({ getChapters });
    renderReader(client, '/read/mangadex/series-manhwa/ch-500');

    await screen.findAllByRole('img');
    await waitFor(() => {
      expect(getChapters).toHaveBeenCalledTimes(2);
    });
    expect(getChapters).toHaveBeenNthCalledWith(2, 'mangadex', 'series-manhwa', {
      lang: 'en',
      order: 'asc',
      limit: 500,
      offset: 500,
    });
    expect(
      await screen.findByRole('link', { name: /next chapter/i }),
    ).toHaveAttribute('href', '/read/mangadex/series-manhwa/ch-501');
  });

  it('supports left/right edge tap zones in paged RTL mode and center tap toggles toolbar', async () => {
    const client = createMockClient({
      getSeries: vi.fn().mockResolvedValue(mangaSeries),
      getPreferences: vi.fn().mockResolvedValue({
        ...DEFAULT_READER_PREFERENCES,
        readingMode: 'single-page',
        direction: 'rtl',
      }),
      getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
    });

    const { container } = renderReader(client, '/read/mangadex/series-manga/ch-1');
    await waitFor(() => {
      expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
    });

    const spread = container.querySelector('.reader-paged__spread') as HTMLElement;
    vi.spyOn(spread, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 400,
      bottom: 600,
      width: 400,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Left edge (x=50 < 25% of 400) -> next page in RTL
    fireEvent.click(spread, { clientX: 50 });
    await waitFor(() => {
      expect(screen.getByText(/2\s*\/\s*4/)).toBeInTheDocument();
    });

    // Right edge (x=350 > 75% of 400) -> prev page in RTL
    fireEvent.click(spread, { clientX: 350 });
    await waitFor(() => {
      expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
    });

    // Center (x=200) -> toggles toolbar
    const header = container.querySelector('header.reader-toolbar') as HTMLElement;
    expect(header).not.toHaveAttribute('inert');
    fireEvent.click(spread, { clientX: 200 });
    expect(header).toHaveAttribute('inert');
  });

  it('renders thumb-reachable bottom reader controls nav synchronized with toolbar inert state', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    const { container } = renderReader(client, '/read/mangadex/series-manhwa/ch-1');
    await screen.findAllByRole('img');

    const header = container.querySelector('header.reader-toolbar') as HTMLElement;
    const bottomBar = screen.getByRole('navigation', {
      name: /reader controls/i,
    });
    expect(bottomBar).toHaveClass('reader-bottom-bar');
    expect(within(bottomBar).getByRole('button', { name: /^chapters$/i })).toBeInTheDocument();
    expect(within(bottomBar).getByRole('button', { name: /^settings$/i })).toBeInTheDocument();
    expect(within(bottomBar).getByText(/prev ch\./i)).toBeInTheDocument();
    expect(within(bottomBar).getByText(/next ch\./i)).toBeInTheDocument();

    // Clicking inside bottom bar must NOT hide the toolbar/bottom bar
    await user.click(bottomBar);
    expect(header).not.toHaveAttribute('inert');
    expect(bottomBar).not.toHaveAttribute('inert');

    // Clicking reader stage hides BOTH header and bottom bar
    const stage = container.querySelector('.reader-stage') as HTMLElement;
    await user.click(stage);
    expect(header).toHaveAttribute('inert');
    expect(bottomBar).toHaveAttribute('inert');

    // Clicking reader stage again restores BOTH header and bottom bar
    await user.click(stage);
    expect(header).not.toHaveAttribute('inert');
    expect(bottomBar).not.toHaveAttribute('inert');
  });

  it('updates readerBackground canvas theme to OLED Black and Sepia from Reader Settings', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      updatePreferences: vi.fn().mockImplementation(async (partial) => ({
        ...DEFAULT_READER_PREFERENCES,
        ...partial,
      })),
    });

    const { container } = renderReader(client, '/read/mangadex/series-manhwa/ch-1');
    await screen.findAllByRole('img');

    const readerPage = container.querySelector('.reader-page') as HTMLElement;
    expect(readerPage).toHaveAttribute('data-reader-bg', 'default');

    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    const settingsDialog = screen.getByRole('dialog', {
      name: /reader settings/i,
    });

    await user.click(
      within(settingsDialog).getByRole('button', { name: /oled black/i }),
    );
    expect(client.updatePreferences).toHaveBeenCalledWith({
      readerBackground: 'oled',
    });
    await waitFor(() => {
      expect(readerPage).toHaveAttribute('data-reader-bg', 'oled');
    });

    await user.click(
      within(settingsDialog).getByRole('button', { name: /^sepia$/i }),
    );
    expect(client.updatePreferences).toHaveBeenCalledWith({
      readerBackground: 'sepia',
    });
    await waitFor(() => {
      expect(readerPage).toHaveAttribute('data-reader-bg', 'sepia');
    });
  });

  it('renders a Jump to page range scrubber in paged mode that jumps to the selected page', async () => {
    const client = createMockClient({
      getSeries: vi.fn().mockResolvedValue(mangaSeries),
      getPreferences: vi.fn().mockResolvedValue({
        ...DEFAULT_READER_PREFERENCES,
        readingMode: 'single-page',
        direction: 'rtl',
      }),
      getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
    });

    renderReader(client, '/read/mangadex/series-manga/ch-1');
    await waitFor(() => {
      expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
    });

    const bottomBar = screen.getByRole('navigation', {
      name: /reader controls/i,
    });
    const scrubber = within(bottomBar).getByRole('slider', {
      name: /jump to page/i,
    });
    fireEvent.change(scrubber, { target: { value: '3' } });

    await waitFor(() => {
      expect(screen.getByText(/3\s*\/\s*4/)).toBeInTheDocument();
    });
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      ch1Pages.pages[2].imageUrl,
    );
  });

  it('toggles auto-scroll in long-strip mode, drives requestAnimationFrame -> window.scrollBy, pauses on Escape/Settings/Pause, and hides in single-page mode', async () => {
    const user = userEvent.setup();
    const scrollBySpy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});

    let rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue = [];
    });

    const originalScrollHeight = Object.getOwnPropertyDescriptor(
      document.documentElement,
      'scrollHeight',
    );
    const originalInnerHeight = Object.getOwnPropertyDescriptor(
      window,
      'innerHeight',
    );
    const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');

    try {
      Object.defineProperty(document.documentElement, 'scrollHeight', {
        configurable: true,
        value: 4000,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: 800,
      });
      Object.defineProperty(window, 'scrollY', {
        configurable: true,
        value: 0,
      });

      const client = createMockClient();
      renderReader(client, '/read/mangadex/series-manhwa/ch-1');
      await screen.findAllByRole('img');

      const bottomBar = screen.getByRole('navigation', {
        name: /reader controls/i,
      });
      const autoScrollBtn = within(bottomBar).getByRole('button', {
        name: /auto-scroll/i,
      });
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'false');

      // Start auto-scroll
      await user.click(autoScrollBtn);
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'true');
      expect(autoScrollBtn).toHaveTextContent(/pause/i);

      // Flush two animation frames to verify scrolling occurs
      act(() => {
        const first = rafQueue.shift();
        first?.(100);
      });
      act(() => {
        const second = rafQueue.shift();
        second?.(300);
      });
      expect(scrollBySpy).toHaveBeenCalled();

      // Pause with Escape
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'false');

      // Start again and pause by clicking Pause
      await user.click(autoScrollBtn);
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'true');
      await user.click(autoScrollBtn);
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'false');

      // Start again and pause when opening Settings
      await user.click(autoScrollBtn);
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'true');
      await user.click(
        within(bottomBar).getByRole('button', { name: /^settings$/i }),
      );
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'false');

      // Single-page mode omits Auto-Scroll button
      cleanup();
      const pagedClient = createMockClient({
        getSeries: vi.fn().mockResolvedValue(mangaSeries),
        getPreferences: vi.fn().mockResolvedValue({
          ...DEFAULT_READER_PREFERENCES,
          readingMode: 'single-page',
          direction: 'rtl',
        }),
        getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
      });
      renderReader(pagedClient, '/read/mangadex/series-manga/ch-1');
      await screen.findByRole('img');
      const pagedBottomBar = screen.getByRole('navigation', {
        name: /reader controls/i,
      });
      expect(
        within(pagedBottomBar).queryByRole('button', {
          name: /auto-scroll|pause/i,
        }),
      ).toBeNull();
    } finally {
      if (originalScrollHeight) {
        Object.defineProperty(
          document.documentElement,
          'scrollHeight',
          originalScrollHeight,
        );
      }
      if (originalInnerHeight) {
        Object.defineProperty(window, 'innerHeight', originalInnerHeight);
      }
      if (originalScrollY) {
        Object.defineProperty(window, 'scrollY', originalScrollY);
      }
    }
  });

  it('adjusts and persists Night Dimmer overlay opacity from Reader Settings', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    const { container } = renderReader(client, '/read/mangadex/series-manhwa/ch-1');
    await screen.findAllByRole('img');

    expect(container.querySelector('.reader-dimmer')).toBeNull();

    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    const settingsDialog = screen.getByRole('dialog', {
      name: /reader settings/i,
    });

    const dimmerSlider = within(settingsDialog).getByRole('slider', {
      name: /screen dimmer/i,
    });
    expect(dimmerSlider).toHaveAttribute('min', '0');
    expect(dimmerSlider).toHaveAttribute('max', '60');
    expect(dimmerSlider).toHaveAttribute('step', '5');

    fireEvent.change(dimmerSlider, { target: { value: '40' } });

    const dimmerOverlay = container.querySelector('.reader-dimmer') as HTMLElement;
    expect(dimmerOverlay).not.toBeNull();
    expect(dimmerOverlay).toHaveStyle({ opacity: '0.4' });
    expect(localStorage.getItem('koma-reader-dimmer')).toBe('40');
  });

  it('preloads next 2 upcoming pages in single-page mode via new Image()', async () => {
    const createdSrcs: string[] = [];
    const OriginalImage = window.Image;

    class MockImage {
      private _src = '';
      get src() {
        return this._src;
      }
      set src(value: string) {
        this._src = value;
        createdSrcs.push(value);
      }
    }

    vi.stubGlobal('Image', MockImage);

    try {
      const client = createMockClient({
        getSeries: vi.fn().mockResolvedValue(mangaSeries),
        getPreferences: vi.fn().mockResolvedValue({
          ...DEFAULT_READER_PREFERENCES,
          readingMode: 'single-page',
          direction: 'rtl',
        }),
        getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
      });

      renderReader(client, '/read/mangadex/series-manga/ch-1');
      await waitFor(() => {
        expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
      });

      await waitFor(() => {
        expect(createdSrcs).toContain(ch1Pages.pages[1].imageUrl);
        expect(createdSrcs).toContain(ch1Pages.pages[2].imageUrl);
      });
    } finally {
      vi.stubGlobal('Image', OriginalImage);
    }
  });

  it('auto-hides reader bars on scroll down past 80px in long-strip mode and reveals on scroll up', async () => {
    const originalScrollHeight = Object.getOwnPropertyDescriptor(
      document.documentElement,
      'scrollHeight',
    );
    const originalInnerHeight = Object.getOwnPropertyDescriptor(
      window,
      'innerHeight',
    );
    const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');

    try {
      Object.defineProperty(document.documentElement, 'scrollHeight', {
        configurable: true,
        value: 3000,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: 800,
      });
      let currentScrollY = 0;
      Object.defineProperty(window, 'scrollY', {
        configurable: true,
        get: () => currentScrollY,
      });

      const client = createMockClient();
      const { container } = renderReader(client, '/read/mangadex/series-manhwa/ch-1');
      await screen.findAllByRole('img');

      const header = container.querySelector('header.reader-toolbar') as HTMLElement;
      const bottomBar = screen.getByRole('navigation', {
        name: /reader controls/i,
      });
      expect(header).not.toHaveAttribute('inert');
      expect(bottomBar).not.toHaveAttribute('inert');

      // Scroll down past 80px -> hides both bars
      act(() => {
        currentScrollY = 150;
        window.dispatchEvent(new Event('scroll'));
      });
      expect(header).toHaveAttribute('inert');
      expect(bottomBar).toHaveAttribute('inert');

      // Scroll back up -> reveals both bars
      act(() => {
        currentScrollY = 100;
        window.dispatchEvent(new Event('scroll'));
      });
      expect(header).not.toHaveAttribute('inert');
      expect(bottomBar).not.toHaveAttribute('inert');
    } finally {
      if (originalScrollHeight) {
        Object.defineProperty(
          document.documentElement,
          'scrollHeight',
          originalScrollHeight,
        );
      }
      if (originalInnerHeight) {
        Object.defineProperty(window, 'innerHeight', originalInnerHeight);
      }
      if (originalScrollY) {
        Object.defineProperty(window, 'scrollY', originalScrollY);
      }
    }
  });

  it('pauses auto-scroll automatically when the user scrolls (wheel) or touches the reader stage', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    const { container } = renderReader(client, '/read/mangadex/series-manhwa/ch-1');
    await screen.findAllByRole('img');

    const bottomBar = screen.getByRole('navigation', {
      name: /reader controls/i,
    });
    const autoScrollBtn = within(bottomBar).getByRole('button', {
      name: /auto-scroll/i,
    });
    const stage = container.querySelector('.reader-stage') as HTMLElement;

    // Start -> pause on wheel
    await user.click(autoScrollBtn);
    expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.wheel(stage);
    expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'false');

    // Start -> pause on touchstart
    await user.click(autoScrollBtn);
    expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.touchStart(stage);
    expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('adjusts and persists Warm Night Filter (blue-light tint) overlay opacity from Reader Settings', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    const { container } = renderReader(client, '/read/mangadex/series-manhwa/ch-1');
    await screen.findAllByRole('img');

    expect(container.querySelector('.reader-warmth')).toBeNull();

    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    const settingsDialog = screen.getByRole('dialog', {
      name: /reader settings/i,
    });

    const warmSlider = within(settingsDialog).getByRole('slider', {
      name: /warm tint/i,
    });
    expect(warmSlider).toHaveAttribute('min', '0');
    expect(warmSlider).toHaveAttribute('max', '40');
    expect(warmSlider).toHaveAttribute('step', '5');

    fireEvent.change(warmSlider, { target: { value: '25' } });

    const warmOverlay = container.querySelector('.reader-warmth') as HTMLElement;
    expect(warmOverlay).not.toBeNull();
    expect(warmOverlay).toHaveStyle({ opacity: '0.25' });
    expect(localStorage.getItem('koma-reader-warmth')).toBe('25');
  });

  it('requests and releases Screen Wake Lock when toggling Keep screen awake in Reader Settings', async () => {
    const user = userEvent.setup();
    const releaseMock = vi.fn().mockResolvedValue(undefined);
    const requestMock = vi.fn().mockResolvedValue({
      release: releaseMock,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const originalWakeLock = Object.getOwnPropertyDescriptor(
      navigator,
      'wakeLock',
    );
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: requestMock },
    });

    try {
      const client = createMockClient();
      renderReader(client, '/read/mangadex/series-manhwa/ch-1');
      await screen.findAllByRole('img');

      await user.click(screen.getByRole('button', { name: /^settings$/i }));
      const settingsDialog = screen.getByRole('dialog', {
        name: /reader settings/i,
      });

      const wakeCheckbox = within(settingsDialog).getByRole('checkbox', {
        name: /keep screen awake/i,
      });
      await user.click(wakeCheckbox);

      await waitFor(() => {
        expect(requestMock).toHaveBeenCalledWith('screen');
      });
      expect(localStorage.getItem('koma-wake-lock')).toBe('true');

      await user.click(wakeCheckbox);
      await waitFor(() => {
        expect(releaseMock).toHaveBeenCalled();
      });
      expect(localStorage.getItem('koma-wake-lock')).toBe('false');
    } finally {
      if (originalWakeLock) {
        Object.defineProperty(navigator, 'wakeLock', originalWakeLock);
      } else {
        delete (navigator as unknown as Record<string, unknown>).wakeLock;
      }
    }
  });

  it('renders a Jump to page panel scrubber in long-strip mode that scrolls to the selected panel', async () => {
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoViewMock = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

    try {
      const client = createMockClient();
      const { container } = renderReader(client, '/read/mangadex/series-manhwa/ch-1');
      await screen.findAllByRole('img');

      const bottomBar = screen.getByRole('navigation', {
        name: /reader controls/i,
      });
      const scrubber = within(bottomBar).getByRole('slider', {
        name: /jump to page/i,
      });
      expect(scrubber).toHaveAttribute('min', '1');
      expect(scrubber).toHaveAttribute('max', '4');

      fireEvent.change(scrubber, { target: { value: '3' } });

      const panels = container.querySelectorAll('.reader-panel');
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
      expect(scrollIntoViewMock.mock.instances[0]).toBe(panels[2]);
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('supports keyboard shortcuts a (auto-scroll), ] (next chapter), and Fullscreen button', async () => {
    const user = userEvent.setup();
    const originalFullscreenEnabled = Object.getOwnPropertyDescriptor(
      document,
      'fullscreenEnabled',
    );
    const originalRequestFullscreen =
      document.documentElement.requestFullscreen;
    const requestFullscreenMock = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(document, 'fullscreenEnabled', {
      configurable: true,
      value: true,
    });
    document.documentElement.requestFullscreen = requestFullscreenMock;

    try {
      const getChapterPages = vi
        .fn()
        .mockImplementation((_sourceId: string, chapterId: string) =>
          Promise.resolve(chapterId === 'ch-2' ? ch2Pages : ch1Pages),
        );
      const client = createMockClient({ getChapterPages });
      renderReader(client, '/read/mangadex/series-manhwa/ch-1');
      await screen.findAllByRole('img');

      const bottomBar = screen.getByRole('navigation', {
        name: /reader controls/i,
      });
      const autoScrollBtn = within(bottomBar).getByRole('button', {
        name: /auto-scroll/i,
      });

      // Toggle auto-scroll with 'a'
      fireEvent.keyDown(window, { key: 'a' });
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'true');
      fireEvent.keyDown(window, { key: 'a' });
      expect(autoScrollBtn).toHaveAttribute('aria-pressed', 'false');

      // Fullscreen button triggers requestFullscreen
      const fullscreenBtn = screen.getByRole('button', {
        name: /fullscreen/i,
      });
      await user.click(fullscreenBtn);
      expect(requestFullscreenMock).toHaveBeenCalledTimes(1);

      // Navigate to next chapter with ']'
      fireEvent.keyDown(window, { key: ']' });
      await waitFor(() => {
        const imgs = screen.getAllByRole('img');
        expect(imgs).toHaveLength(2);
        expect(imgs[0]).toHaveAttribute('src', ch2Pages.pages[0].imageUrl);
      });
    } finally {
      if (originalFullscreenEnabled) {
        Object.defineProperty(
          document,
          'fullscreenEnabled',
          originalFullscreenEnabled,
        );
      } else {
        delete (document as unknown as Record<string, unknown>)
          .fullscreenEnabled;
      }
      document.documentElement.requestFullscreen = originalRequestFullscreen;
    }
  });

  it('pauses progress and mark-read persistence and shows badge when Incognito mode is enabled', async () => {
    localStorage.setItem('koma-incognito-mode', 'true');

    const client = createMockClient({
      getSeries: vi.fn().mockResolvedValue(mangaSeries),
      getPreferences: vi.fn().mockResolvedValue({
        ...DEFAULT_READER_PREFERENCES,
        readingMode: 'single-page',
        direction: 'rtl',
      }),
      getChapterPages: vi.fn().mockResolvedValue(ch1Pages),
    });

    const { container } = renderReader(
      client,
      '/read/mangadex/series-manga/ch-1',
    );
    await waitFor(() => {
      expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
    });

    const toolbar = container.querySelector('.reader-toolbar__right') as HTMLElement;
    expect(toolbar).toHaveTextContent(/incognito/i);

    // Jump to last page -> normally triggers saveProgress + markChapterRead
    fireEvent.change(
      screen.getByRole('slider', { name: /jump to page/i }),
      { target: { value: '4' } },
    );
    await waitFor(() => {
      expect(screen.getByText(/4\s*\/\s*4/)).toBeInTheDocument();
    });

    expect(client.saveProgress).not.toHaveBeenCalled();
    expect(client.markChapterRead).not.toHaveBeenCalled();
  });

  it('saves and resets per-series reader overrides without modifying global preferences', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    renderReader(client, '/read/mangadex/series-manhwa/ch-1');
    await screen.findAllByRole('img');

    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    const settingsDialog = screen.getByRole('dialog', {
      name: /reader settings/i,
    });

    const overrideCheckbox = within(settingsDialog).getByRole('checkbox', {
      name: /save settings for this series only/i,
    });
    await user.click(overrideCheckbox);
    expect(overrideCheckbox).toBeChecked();

    await user.click(
      within(settingsDialog).getByRole('button', { name: /^single page$/i }),
    );

    expect(client.updatePreferences).not.toHaveBeenCalled();
    const stored = JSON.parse(
      localStorage.getItem('koma-series-prefs:mangadex:series-manhwa') ?? '{}',
    );
    expect(stored.readingMode).toBe('single-page');

    await waitFor(() => {
      expect(screen.getAllByRole('img')).toHaveLength(1);
    });

    // Reset series override restores global/auto long-strip mode
    const resetBtn = within(settingsDialog).getByRole('button', {
      name: /reset series override/i,
    });
    await user.click(resetBtn);
    expect(
      localStorage.getItem('koma-series-prefs:mangadex:series-manhwa'),
    ).toBeNull();
    await waitFor(() => {
      expect(screen.getAllByRole('img')).toHaveLength(4);
    });
  });

  it('preloads next chapter pages and first 2 images once reaching 80% progress in paged mode', async () => {
    const createdSrcs: string[] = [];
    const OriginalImage = window.Image;

    class MockImage {
      private _src = '';
      get src() {
        return this._src;
      }
      set src(value: string) {
        this._src = value;
        createdSrcs.push(value);
      }
    }

    vi.stubGlobal('Image', MockImage);

    try {
      const getChapterPages = vi
        .fn()
        .mockImplementation((_sourceId: string, chapterId: string) =>
          Promise.resolve(chapterId === 'ch-2' ? ch2Pages : ch1Pages),
        );
      const client = createMockClient({
        getSeries: vi.fn().mockResolvedValue(mangaSeries),
        getPreferences: vi.fn().mockResolvedValue({
          ...DEFAULT_READER_PREFERENCES,
          readingMode: 'single-page',
          direction: 'rtl',
        }),
        getChapterPages,
      });

      renderReader(client, '/read/mangadex/series-manga/ch-1');
      await waitFor(() => {
        expect(screen.getByText(/1\s*\/\s*4/)).toBeInTheDocument();
      });

      expect(getChapterPages).not.toHaveBeenCalledWith('mangadex', 'ch-2');

      // Advance to Page 4 / 4 (100% >= 80%)
      fireEvent.change(
        screen.getByRole('slider', { name: /jump to page/i }),
        { target: { value: '4' } },
      );

      await waitFor(() => {
        expect(getChapterPages).toHaveBeenCalledWith('mangadex', 'ch-2');
      });
      await waitFor(() => {
        expect(createdSrcs).toContain(ch2Pages.pages[0].imageUrl);
        expect(createdSrcs).toContain(ch2Pages.pages[1].imageUrl);
      });
    } finally {
      vi.stubGlobal('Image', OriginalImage);
    }
  });
});
