import { Link } from 'react-router';
import type { LibraryStatus, SeriesSummary } from '../../shared/types';

export interface SeriesCardProps {
  series: SeriesSummary;
  isPriority?: boolean;
  statusBadge?: LibraryStatus;
  subtitle?: string;
  to: string;
}

const LIBRARY_STATUS_LABELS: Record<LibraryStatus, string> = {
  reading: 'Reading',
  plan_to_read: 'Plan to Read',
  completed: 'Completed',
  on_hold: 'On Hold',
  dropped: 'Dropped',
};

export function SeriesCard({
  series,
  isPriority = false,
  statusBadge,
  subtitle,
  to,
}: SeriesCardProps) {
  return (
    <Link to={to} className="card series-card">
      <div className="series-card__media">
        {series.coverUrl ? (
          <img
            src={series.coverUrl}
            alt={series.title}
            className="series-card__cover"
            decoding="async"
            {...(isPriority
              ? { fetchPriority: 'high' as const }
              : { loading: 'lazy' as const })}
          />
        ) : (
          <div className="series-card__cover-placeholder" aria-hidden="true">
            {series.title.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="series-card__badges">
          <span className={`badge badge--${series.contentType}`}>
            {series.contentType}
          </span>
          {statusBadge && (
            <span className="badge series-card__status">
              {LIBRARY_STATUS_LABELS[statusBadge]}
            </span>
          )}
        </div>
      </div>
      <div className="series-card__body">
        <h3 className="series-card__title">{series.title}</h3>
        {subtitle && <p className="series-card__subtitle">{subtitle}</p>}
      </div>
    </Link>
  );
}
