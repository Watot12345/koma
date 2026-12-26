import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { SeriesCard } from '../../../src/client/components/SeriesCard';
import type { SeriesSummary } from '../../../src/shared/types';

const sampleSeries: SeriesSummary = {
  sourceId: 'mangadex',
  id: 'series-1',
  title: 'Solo Leveling',
  coverUrl: '/api/image?url=https%3A%2F%2Fexample.com%2Fcover.jpg',
  status: 'completed',
  contentType: 'manhwa',
  tags: ['Action', 'Fantasy'],
  year: 2018,
};

afterEach(() => {
  cleanup();
});

describe('SeriesCard', () => {
  it('sets loading="lazy" without fetchpriority by default', () => {
    render(
      <MemoryRouter>
        <SeriesCard series={sampleSeries} to="/series/mangadex/series-1" />
      </MemoryRouter>,
    );

    const img = screen.getByRole('img', { name: 'Solo Leveling' });
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).not.toHaveAttribute('fetchpriority');

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/series/mangadex/series-1');
  });

  it('sets fetchpriority="high" without loading="lazy" when isPriority is true', () => {
    render(
      <MemoryRouter>
        <SeriesCard
          series={sampleSeries}
          isPriority={true}
          to="/series/mangadex/series-1"
        />
      </MemoryRouter>,
    );

    const img = screen.getByRole('img', { name: 'Solo Leveling' });
    expect(img).toHaveAttribute('fetchpriority', 'high');
    expect(img).not.toHaveAttribute('loading');
  });

  it('renders content type badge, optional statusBadge, and optional subtitle', () => {
    render(
      <MemoryRouter>
        <SeriesCard
          series={sampleSeries}
          statusBadge="plan_to_read"
          subtitle="Ch. 42 · Page 3"
          to="/series/mangadex/series-1"
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Solo Leveling')).toBeInTheDocument();
    expect(screen.getByText('manhwa')).toBeInTheDocument();
    expect(screen.getByText('Plan to Read')).toBeInTheDocument();
    expect(screen.getByText('Ch. 42 · Page 3')).toBeInTheDocument();
  });

  it('renders a placeholder when coverUrl is null', () => {
    render(
      <MemoryRouter>
        <SeriesCard
          series={{ ...sampleSeries, coverUrl: null }}
          to="/series/mangadex/series-1"
        />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('Solo Leveling')).toBeInTheDocument();
  });

  it('renders a progress bar fill when progressRatio is provided and omits it otherwise', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <SeriesCard
          series={sampleSeries}
          progressRatio={0.65}
          to="/read/mangadex/series-1/ch-1"
        />
      </MemoryRouter>,
    );

    const fill = container.querySelector('.series-card__progress-fill') as HTMLElement | null;
    expect(fill).not.toBeNull();
    expect(fill?.style.transform).toBe('scaleX(0.65)');

    rerender(
      <MemoryRouter>
        <SeriesCard series={sampleSeries} to="/series/mangadex/series-1" />
      </MemoryRouter>,
    );
    expect(container.querySelector('.series-card__progress-fill')).toBeNull();
  });
});
