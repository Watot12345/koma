import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ApiClient } from '../../../src/client/api/client';
import { BrowsePage } from '../../../src/client/pages/BrowsePage';
import {
  DEFAULT_READER_PREFERENCES,
  type SeriesSummary,
} from '../../../src/shared/types';

function createMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    listSources: vi
      .fn()
      .mockResolvedValue([{ id: 'mangadex', name: 'MangaDex' }]),
    searchSeries: vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      offset: 0,
      limit: 20,
    }),
    getSeries: vi.fn(),
    getChapters: vi.fn().mockResolvedValue({ chapters: [], total: 0 }),
    getChapterPages: vi.fn(),
    listLibrary: vi.fn().mockResolvedValue([]),
    addToLibrary: vi.fn(),
    updateLibraryStatus: vi.fn(),
    removeFromLibrary: vi.fn().mockResolvedValue(undefined),
    listProgress: vi.fn().mockResolvedValue([]),
    getProgress: vi.fn().mockResolvedValue(null),
    saveProgress: vi.fn(),
    listReadChapters: vi.fn().mockResolvedValue([]),
    markChapterRead: vi.fn(),
    unmarkChapterRead: vi.fn().mockResolvedValue(undefined),
    getPreferences: vi.fn().mockResolvedValue(DEFAULT_READER_PREFERENCES),
    updatePreferences: vi.fn().mockResolvedValue(DEFAULT_READER_PREFERENCES),
    ...overrides,
  };
}

const sampleSeries: SeriesSummary[] = [
  {
    sourceId: 'mangadex',
    id: 's1',
    title: 'Solo Leveling',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=c1',
    status: 'completed',
    contentType: 'manhwa',
    tags: ['Action'],
    year: 2018,
  },
  {
    sourceId: 'mangadex',
    id: 's2',
    title: 'Tower of God',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=c2',
    status: 'ongoing',
    contentType: 'manhwa',
    tags: ['Fantasy'],
    year: 2010,
  },
  {
    sourceId: 'mangadex',
    id: 's3',
    title: 'Vagabond',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=c3',
    status: 'hiatus',
    contentType: 'manga',
    tags: ['Historical'],
    year: 1998,
  },
];

afterEach(() => {
  cleanup();
  localStorage.removeItem('koma-view-mode');
});

describe('BrowsePage', () => {
  it('loads initial series from active source and sets fetchpriority="high" on top 2 cards and loading="lazy" on the rest', async () => {
    const searchSeries = vi.fn().mockResolvedValue({
      items: sampleSeries,
      total: 3,
      offset: 0,
      limit: 20,
    });
    const client = createMockClient({ searchSeries });

    render(
      <MemoryRouter>
        <BrowsePage client={client} />
      </MemoryRouter>,
    );

    const img1 = await screen.findByRole('img', { name: 'Solo Leveling' });
    const img2 = screen.getByRole('img', { name: 'Tower of God' });
    const img3 = screen.getByRole('img', { name: 'Vagabond' });

    expect(img1).toHaveAttribute('fetchpriority', 'high');
    expect(img1).not.toHaveAttribute('loading');

    expect(img2).toHaveAttribute('fetchpriority', 'high');
    expect(img2).not.toHaveAttribute('loading');

    expect(img3).toHaveAttribute('loading', 'lazy');
    expect(img3).not.toHaveAttribute('fetchpriority');

    expect(searchSeries).toHaveBeenCalledWith(
      'mangadex',
      expect.objectContaining({
        contentRatings: DEFAULT_READER_PREFERENCES.contentRatings,
      }),
    );
  });

  it('calls searchSeries with updated params when searching and filtering by content type', async () => {
    const user = userEvent.setup();
    const searchSeries = vi.fn().mockResolvedValue({
      items: sampleSeries,
      total: 3,
      offset: 0,
      limit: 20,
    });
    const client = createMockClient({ searchSeries });

    render(
      <MemoryRouter>
        <BrowsePage client={client} />
      </MemoryRouter>,
    );

    await screen.findByText('Solo Leveling');
    searchSeries.mockClear();

    // Filter by Manhwa
    await user.click(screen.getByRole('button', { name: /^manhwa$/i }));
    await waitFor(() => {
      expect(searchSeries).toHaveBeenCalledWith(
        'mangadex',
        expect.objectContaining({ contentType: 'manhwa' }),
      );
    });

    searchSeries.mockClear();

    // Filter by Manga
    await user.click(screen.getByRole('button', { name: /^manga$/i }));
    await waitFor(() => {
      expect(searchSeries).toHaveBeenCalledWith(
        'mangadex',
        expect.objectContaining({ contentType: 'manga' }),
      );
    });

    searchSeries.mockClear();

    // Search query
    const searchInput = screen.getByRole('searchbox');
    await user.type(searchInput, 'Berserk{enter}');
    await waitFor(() => {
      expect(searchSeries).toHaveBeenCalledWith(
        'mangadex',
        expect.objectContaining({ q: 'Berserk', contentType: 'manga' }),
      );
    });

    searchSeries.mockClear();

    // Reset filter to All
    await user.click(screen.getByRole('button', { name: /^all$/i }));
    await waitFor(() => {
      expect(searchSeries).toHaveBeenCalledWith(
        'mangadex',
        expect.not.objectContaining({ contentType: expect.anything() }),
      );
    });
  });

  it('renders a friendly rate-limit message and Retry button when searchSeries rejects with ApiError(429)', async () => {
    const user = userEvent.setup();
    const searchSeries = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(429, 'Rate limit exceeded', 15))
      .mockResolvedValueOnce({
        items: [sampleSeries[0]],
        total: 1,
        offset: 0,
        limit: 20,
      });

    const client = createMockClient({ searchSeries });

    render(
      <MemoryRouter>
        <BrowsePage client={client} />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/rate limit/i)).toBeInTheDocument();
    const retryButton = screen.getByRole('button', { name: /retry/i });
    expect(retryButton).toBeInTheDocument();

    await user.click(retryButton);
    expect(await screen.findByText('Solo Leveling')).toBeInTheDocument();
    expect(searchSeries).toHaveBeenCalledTimes(2);
  });

  it('retries from the current offset when Retry is clicked after a failed Load More', async () => {
    const user = userEvent.setup();
    const extraItem: SeriesSummary = {
      sourceId: 'mangadex',
      id: 'series-4',
      title: 'Omniscient Reader',
      coverUrl: null,
      status: 'ongoing',
      contentType: 'manhwa',
      tags: ['Action'],
      year: 2020,
    };

    const searchSeries = vi
      .fn()
      .mockResolvedValueOnce({
        items: sampleSeries,
        total: 4,
        offset: 0,
        limit: 24,
      })
      .mockRejectedValueOnce(new ApiError(429, 'Rate limit exceeded', 5))
      .mockResolvedValueOnce({
        items: [extraItem],
        total: 4,
        offset: 3,
        limit: 24,
      });

    const client = createMockClient({ searchSeries });

    render(
      <MemoryRouter>
        <BrowsePage client={client} />
      </MemoryRouter>,
    );

    await screen.findByText('Solo Leveling');
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /load more/i }));
    expect(await screen.findByText(/rate limit/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Omniscient Reader')).toBeInTheDocument();
    expect(screen.getByText('Solo Leveling')).toBeInTheDocument();
    expect(searchSeries).toHaveBeenNthCalledWith(
      3,
      'mangadex',
      expect.objectContaining({ offset: 3 }),
    );
  });

  it('switches browse results between Grid, Compact, and List layouts and persists preference', async () => {
    const user = userEvent.setup();
    const searchSeries = vi.fn().mockResolvedValue({
      items: sampleSeries,
      total: 3,
      offset: 0,
      limit: 24,
    });
    const client = createMockClient({ searchSeries });

    render(
      <MemoryRouter>
        <BrowsePage client={client} />
      </MemoryRouter>,
    );

    await screen.findByText('Solo Leveling');
    const results = screen.getByRole('region', { name: /browse results/i });
    const viewGroup = screen.getByRole('group', { name: /view layout/i });

    const gridBtn = within(viewGroup).getByRole('button', { name: /^grid$/i });
    const compactBtn = within(viewGroup).getByRole('button', { name: /^compact$/i });
    const listBtn = within(viewGroup).getByRole('button', { name: /^list$/i });

    expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
    expect(results).toHaveAttribute('data-view-mode', 'grid');

    await user.click(listBtn);
    expect(listBtn).toHaveAttribute('aria-pressed', 'true');
    expect(results).toHaveClass('series-grid--list');
    expect(results).toHaveAttribute('data-view-mode', 'list');
    expect(localStorage.getItem('koma-view-mode')).toBe('list');

    await user.click(compactBtn);
    expect(compactBtn).toHaveAttribute('aria-pressed', 'true');
    expect(results).toHaveClass('series-grid--compact');
    expect(results).toHaveAttribute('data-view-mode', 'compact');
    expect(localStorage.getItem('koma-view-mode')).toBe('compact');
  });
});
