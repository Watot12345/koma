import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_READER_PREFERENCES } from '../../src/shared/types';
import type { ApiClient } from '../../src/client/api/client';
import { App } from '../../src/client/App';

function createMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    listSources: vi.fn().mockResolvedValue([]),
    searchSeries: vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      offset: 0,
      limit: 24,
    }),
    getSeries: vi.fn().mockResolvedValue(null),
    getChapters: vi.fn().mockResolvedValue({ chapters: [], total: 0 }),
    getChapterPages: vi.fn().mockResolvedValue({
      chapterId: 'ch-1',
      sourceId: 'mangadex',
      pages: [],
    }),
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
    getPreferences: vi.fn().mockResolvedValue({ ...DEFAULT_READER_PREFERENCES }),
    updatePreferences: vi.fn().mockResolvedValue({ ...DEFAULT_READER_PREFERENCES }),
    ...overrides,
  };
}

describe('App Settings modal', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  afterEach(() => {
    cleanup();
    localStorage.removeItem('koma-incognito-mode');
  });

  it('reverts optimistic language and content-rating updates when updatePreferences rejects', async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      updatePreferences: vi.fn().mockRejectedValue(new Error('Save failed')),
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App client={client} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /settings/i }));

    const langSelect = await screen.findByLabelText(/default language/i);
    expect(langSelect).toHaveValue('en');

    await user.selectOptions(langSelect, 'ja');
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Save failed');
    });
    expect(langSelect).toHaveValue('en');

    const eroticaCheckbox = screen.getByRole('checkbox', { name: /erotica/i });
    expect(eroticaCheckbox).not.toBeChecked();

    await user.click(eroticaCheckbox);
    await waitFor(() => {
      expect(eroticaCheckbox).not.toBeChecked();
    });
  });

  it('renders a single Primary nav landmark with icons and aria-current="page" on active route', async () => {
    const client = createMockClient();

    render(
      <MemoryRouter initialEntries={['/']}>
        <App client={client} />
      </MemoryRouter>,
    );

    const navs = screen.getAllByRole('navigation', { name: /primary/i });
    expect(navs).toHaveLength(1);
    const nav = navs[0];

    const libraryLink = nav.querySelector('a[href="/"]');
    const browseLink = nav.querySelector('a[href="/browse"]');
    expect(libraryLink).not.toBeNull();
    expect(browseLink).not.toBeNull();
    expect(libraryLink?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(browseLink?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(libraryLink).toHaveAttribute('aria-current', 'page');
    expect(browseLink).not.toHaveAttribute('aria-current');

    const user = userEvent.setup();
    await user.click(browseLink!);
    expect(browseLink).toHaveAttribute('aria-current', 'page');
    expect(libraryLink).not.toHaveAttribute('aria-current');
  });

  it('toggles Incognito mode from Settings, persists to localStorage, and displays badge in header', async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    render(
      <MemoryRouter initialEntries={['/']}>
        <App client={client} />
      </MemoryRouter>,
    );

    const header = document.querySelector('header.app-header') as HTMLElement;
    expect(header).not.toHaveTextContent(/incognito/i);

    await user.click(screen.getByRole('button', { name: /settings/i }));
    const checkbox = await screen.findByRole('checkbox', {
      name: /incognito mode/i,
    });
    expect(checkbox).not.toBeChecked();

    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(localStorage.getItem('koma-incognito-mode')).toBe('true');
    expect(header).toHaveTextContent(/incognito/i);

    await user.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(localStorage.getItem('koma-incognito-mode')).toBe('false');
    expect(header).not.toHaveTextContent(/incognito/i);
  });
});
