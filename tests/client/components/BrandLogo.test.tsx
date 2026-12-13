import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BrandLogo } from '../../../src/client/components/BrandLogo';

afterEach(() => {
  cleanup();
});

describe('BrandLogo', () => {
  it('renders accessible SVG mark and "Koma" wordmark in wordmark variant', () => {
    const { container } = render(<BrandLogo variant="wordmark" />);

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('viewBox', '0 0 32 32');

    const wordmark = screen.getByText('Koma');
    expect(wordmark).toBeVisible();
  });

  it('renders icon-only variant with accessible label "Koma" and no wordmark text', () => {
    render(<BrandLogo variant="icon" />);

    const svg = screen.getByRole('img', { name: 'Koma' });
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 32 32');
    expect(screen.queryByText('Koma')).toBeNull();
  });

  it('defaults to wordmark variant and respects custom size', () => {
    const { container } = render(<BrandLogo size={40} />);

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('width', '40');
    expect(svg).toHaveAttribute('height', '40');
    expect(screen.getByText('Koma')).toBeVisible();
  });
});
