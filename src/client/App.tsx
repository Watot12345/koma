import { useEffect, useState } from 'react';
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router';
import {
  DEFAULT_READER_PREFERENCES,
  type ContentRating,
  type ReaderPreferences,
} from '../shared/types';
import { apiClient, type ApiClient } from './api/client';
import { BrandLogo } from './components/BrandLogo';
import { ModalDialog } from './components/ModalDialog';
import { type ThemePreference, useTheme } from './hooks/useTheme';
import { useIncognito } from './hooks/useIncognito';
import { BrowsePage } from './pages/BrowsePage';
import { LibraryPage } from './pages/LibraryPage';
import { ReaderPage } from './pages/ReaderPage';
import { SeriesDetailPage } from './pages/SeriesDetailPage';

export interface AppProps {
  client?: ApiClient;
}

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const LANGUAGE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'en', label: 'English (en)' },
  { value: 'ja', label: 'Japanese (ja)' },
  { value: 'ko', label: 'Korean (ko)' },
  { value: 'zh', label: 'Chinese (zh)' },
  { value: 'es', label: 'Spanish (es)' },
  { value: 'fr', label: 'French (fr)' },
  { value: 'pt-br', label: 'Portuguese — BR (pt-br)' },
];

const CONTENT_RATING_OPTIONS: readonly {
  value: ContentRating;
  label: string;
}[] = [
  { value: 'safe', label: 'Safe' },
  { value: 'suggestive', label: 'Suggestive' },
  { value: 'erotica', label: 'Erotica' },
  { value: 'pornographic', label: 'Pornographic' },
];

export function App({ client = apiClient }: AppProps) {
  const location = useLocation();
  const isReaderRoute = location.pathname.startsWith('/read/');
  const { theme, setTheme } = useTheme();
  const [incognito, setIncognito] = useIncognito();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [prefs, setPrefs] = useState<ReaderPreferences>(
    DEFAULT_READER_PREFERENCES,
  );
  const [prefsRevision, setPrefsRevision] = useState(0);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    let cancelled = false;
    setPrefsError(null);
    client
      .getPreferences()
      .then((loaded) => {
        if (!cancelled) {
          setPrefs(loaded);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPrefsError(
            err instanceof Error
              ? err.message
              : 'Failed to load preferences.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [client, settingsOpen]);

  const handleLanguageChange = async (preferredLanguage: string) => {
    const previousPrefs = prefs;
    setPrefs((prev) => ({ ...prev, preferredLanguage }));
    setPrefsError(null);
    try {
      const saved = await client.updatePreferences({ preferredLanguage });
      setPrefs(saved);
      setPrefsRevision((n) => n + 1);
    } catch (err: unknown) {
      setPrefs(previousPrefs);
      setPrefsError(
        err instanceof Error ? err.message : 'Failed to save language.',
      );
    }
  };

  const handleRatingToggle = async (rating: ContentRating) => {
    const previousPrefs = prefs;
    const exists = prefs.contentRatings.includes(rating);
    const nextRatings = exists
      ? prefs.contentRatings.filter((r) => r !== rating)
      : [...prefs.contentRatings, rating];

    if (nextRatings.length === 0) {
      return;
    }

    setPrefs((prev) => ({ ...prev, contentRatings: nextRatings }));
    setPrefsError(null);
    try {
      const saved = await client.updatePreferences({
        contentRatings: nextRatings,
      });
      setPrefs(saved);
      setPrefsRevision((n) => n + 1);
    } catch (err: unknown) {
      setPrefs(previousPrefs);
      setPrefsError(
        err instanceof Error ? err.message : 'Failed to save content ratings.',
      );
    }
  };

  return (
    <div className="app-shell">
      {!isReaderRoute && (
        <header className="app-header">
          <div className="container app-header__inner">
            <div className="app-header__left">
              <Link to="/" className="app-brand-link" aria-label="Koma home">
                <BrandLogo variant="wordmark" size={26} />
              </Link>
              <nav className="app-nav" aria-label="Primary">
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    isActive
                      ? 'app-nav__link app-nav__link--active'
                      : 'app-nav__link'
                  }
                >
                  <svg
                    className="app-nav__icon"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
                  </svg>
                  <span className="app-nav__label">Library</span>
                </NavLink>
                <NavLink
                  to="/browse"
                  className={({ isActive }) =>
                    isActive
                      ? 'app-nav__link app-nav__link--active'
                      : 'app-nav__link'
                  }
                >
                  <svg
                    className="app-nav__icon"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                  <span className="app-nav__label">Browse</span>
                </NavLink>
              </nav>
            </div>

            <div className="app-header__right">
              {incognito && (
                <span className="badge badge--incognito">Incognito</span>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Settings"
                onClick={() => setSettingsOpen(true)}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
              </button>
            </div>
          </div>
        </header>
      )}

      <main
        className={isReaderRoute ? 'app-main app-main--reader' : 'container app-main'}
      >
        <Routes>
          <Route path="/" element={<LibraryPage client={client} />} />
          <Route
            path="/browse"
            element={<BrowsePage client={client} prefsRevision={prefsRevision} />}
          />
          <Route
            path="/series/:sourceId/:seriesId"
            element={
              <SeriesDetailPage client={client} prefsRevision={prefsRevision} />
            }
          />
          <Route
            path="/read/:sourceId/:seriesId/:chapterId"
            element={<ReaderPage client={client} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <ModalDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Settings"
      >
        <div className="settings-stack">
          <fieldset className="settings-group">
            <legend className="settings-group__legend">Theme</legend>
            <div className="filter-pills" role="group" aria-label="Theme">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="pill"
                  aria-pressed={theme === option.value}
                  onClick={() => setTheme(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="settings-group">
            <label
              htmlFor="settings-language"
              className="settings-group__legend"
            >
              Default Language
            </label>
            <select
              id="settings-language"
              className="select-input"
              value={prefs.preferredLanguage}
              onChange={(event) => void handleLanguageChange(event.target.value)}
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.value} value={lang.value}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="settings-group">
            <legend className="settings-group__legend">Content Ratings</legend>
            <div className="settings-checkboxes">
              {CONTENT_RATING_OPTIONS.map((option) => {
                const checked = prefs.contentRatings.includes(option.value);
                return (
                  <label key={option.value} className="settings-checkbox">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => void handleRatingToggle(option.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="settings-group">
            <legend className="settings-group__legend">Privacy</legend>
            <label className="settings-checkbox">
              <input
                type="checkbox"
                aria-label="Incognito mode"
                checked={incognito}
                onChange={(event) => setIncognito(event.target.checked)}
              />
              <span>Incognito mode (pause reading history)</span>
            </label>
          </fieldset>

          {prefsError && (
            <p className="settings-error" role="alert">
              {prefsError}
            </p>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
