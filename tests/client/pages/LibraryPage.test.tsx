import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../../src/client/api/client';
import { LibraryPage } from '../../../src/client/pages/LibraryPage';
import {
  DEFAULT_READER_PREFERENCES,
  type LibraryEntry,
  type ReadingProgress,
} from '../../../src/shared/types';

function createMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    listSources: vi.fn().mockResolvedValue([]),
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

const sampleEntries: LibraryEntry[] = [
  {
    sourceId: 'mangadex',
    seriesId: 'series-1',
    title: 'Solo Leveling',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover1',
    contentType: 'manhwa',
    status: 'reading',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-2',
    title: 'Vagabond',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover2',
    contentType: 'manga',
    status: 'plan_to_read',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-3',
    title: 'Monster',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover3',
    contentType: 'manga',
    status: 'completed',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-4',
    title: 'Tower of God',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover4',
    contentType: 'manhwa',
    status: 'on_hold',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-5',
    title: 'Abandoned Title',
    coverUrl: null,
    contentType: 'unknown',
    status: 'dropped',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
];

const sampleProgress: ReadingProgress[] = [
  {
    sourceId: 'mangadex',
    seriesId: 'unlisted-series',
    seriesTitle: 'Omniscient Reader',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover-orv',
    contentType: 'manhwa',
    chapterId: 'ch-12',
    chapterNumber: '12',
    pageIndex: 4,
    scrollRatio: 0.35,
    updatedAt: '2026-01-03T12:00:00.000Z',
  },
  {
    sourceId: 'mangadex',
    seriesId: 'series-1',
    seriesTitle: 'Solo Leveling',
    coverUrl: '/api/proxy/image?sourceId=mangadex&url=cover1',
    contentType: 'manhwa',
    chapterId: 'ch-42',
    chapterNumber: '42',
    pageIndex: 0,
    scrollRatio: 0,
    updatedAt: '2026-01-03T10:00:00.000Z',
  },
];

afterEach(() => {
  cleanup();
});

describe('LibraryPage', () => {
  it('renders clean empty state with Koma logo and CTA link to /browse when library and progress are empty', async () => {
    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue([]),
      listProgress: vi.fn().mockResolvedValue([]),
    });

    render(
      <MemoryRouter>
        <LibraryPage client={client} />
      </MemoryRouter>,
    );

    const browseLink = await screen.findByRole('link', { name: /browse/i });
    expect(browseLink).toHaveAttribute('href', '/browse');
    expect(screen.getByText('Koma')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /continue reading/i })).toBeNull();
    // Ensure zero hardcoded/demo series cards exist
    expect(screen.queryByText(/solo leveling/i)).toBeNull();
    expect(screen.queryByText(/vagabond/i)).toBeNull();
  });

  it('renders Continue Reading strip (including a series not in Library) and filters Library grid by status tabs', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      listLibrary: vi.fn().mockResolvedValue(sampleEntries),
      listProgress: vi.fn().mockResolvedValue(sampleProgress),
    });

    render(
      <MemoryRouter>
        <LibraryPage client={client} />
      </MemoryRouter>,
    );

    const continueHeading = await screen.findByRole('heading', {
      name: /continue reading/i,
    });
    const continueSection = continueHeading.closest('section')!;
    expect(
      continueSection.querySelector('.continue-strip'),
    ).not.toBeNull();
    expect(
      within(continueSection).getByText('Omniscient Reader'),
    ).toBeInTheDocument();
    expect(
      within(continueSection).getByText('Solo Leveling'),
    ).toBeInTheDocument();
    expect(
      within(continueSection).getByText(/Ch\. 12/),
    ).toBeInTheDocument();

    const libraryHeading = screen.getByRole('heading', { name: /^library$/i });
    const librarySection = libraryHeading.closest('section')!;

    // Default tab: All shows all 5 entries
    expect(within(librarySection).getByText('Solo Leveling')).toBeInTheDocument();
    expect(within(librarySection).getByText('Vagabond')).toBeInTheDocument();
    expect(within(librarySection).getByText('Monster')).toBeInTheDocument();
    expect(within(librarySection).getByText('Tower of God')).toBeInTheDocument();
    expect(within(librarySection).getByText('Abandoned Title')).toBeInTheDocument();

    // Filter by Reading
    await user.click(within(librarySection).getByRole('tab', { name: /^reading$/i }));
    expect(within(librarySection).getByText('Solo Leveling')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Vagabond')).toBeNull();
    expect(within(librarySection).queryByText('Monster')).toBeNull();

    // Filter by Plan to Read
    await user.click(
      within(librarySection).getByRole('tab', { name: /plan to read/i }),
    );
    expect(within(librarySection).getByText('Vagabond')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Solo Leveling')).toBeNull();

    // Filter by Completed
    await user.click(
      within(librarySection).getByRole('tab', { name: /completed/i }),
    );
    expect(within(librarySection).getByText('Monster')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Vagabond')).toBeNull();

    // Filter by On Hold
    await user.click(within(librarySection).getByRole('tab', { name: /on hold/i }));
    expect(within(librarySection).getByText('Tower of God')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Monster')).toBeNull();

    // Filter by Dropped
    await user.click(within(librarySection).getByRole('tab', { name: /dropped/i }));
    expect(within(librarySection).getByText('Abandoned Title')).toBeInTheDocument();
    expect(within(librarySection).queryByText('Tower of God')).toBeNull();

    // Back to All
    await user.click(within(librarySection).getByRole('tab', { name: /^all$/i }));
    expect(within(librarySection).getByText('Solo Leveling')).toBeInTheDocument();
    expect(within(librarySection).getByText('Abandoned Title')).toBeInTheDocument();
  });
});
