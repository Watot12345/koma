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
});
