export interface BrandLogoProps {
  variant?: 'icon' | 'wordmark';
  size?: number;
  className?: string;
}

/**
 * Renders the Koma 3-panel geometric mark, optionally paired with the wordmark.
 */
export function BrandLogo({
  variant = 'wordmark',
  size = 28,
  className,
}: BrandLogoProps) {
  const isWordmark = variant === 'wordmark';

  const mark = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      className={isWordmark ? 'koma-brand__mark' : className}
      aria-hidden={isWordmark ? 'true' : undefined}
      role={isWordmark ? undefined : 'img'}
      aria-label={isWordmark ? undefined : 'Koma'}
      focusable="false"
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="6"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      <rect x="6" y="6" width="8.5" height="20" rx="1.75" fill="currentColor" />
      <rect
        x="16.5"
        y="6"
        width="9.5"
        height="10.5"
        rx="1.75"
        fill="var(--accent-brand, #ef4444)"
      />
      <rect
        x="16.5"
        y="18.5"
        width="9.5"
        height="7.5"
        rx="1.75"
        fill="currentColor"
      />
    </svg>
  );

  if (!isWordmark) {
    return mark;
  }

  return (
    <span className={className ? `koma-brand ${className}` : 'koma-brand'}>
      {mark}
      <span className="koma-brand__wordmark">Koma</span>
    </span>
  );
}
