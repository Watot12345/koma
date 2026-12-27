import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const baseCss = fs.readFileSync(
  path.resolve(process.cwd(), 'src/client/styles/base.css'),
  'utf8',
);
const readerCss = fs.readFileSync(
  path.resolve(process.cwd(), 'src/client/styles/reader.css'),
  'utf8',
);

describe('Beta test CSS regression guards', () => {
  it('keeps backdrop-filter off .app-header so fixed mobile .app-nav anchors to the viewport bottom', () => {
    const appHeaderMatch = baseCss.match(/\.app-header\s*\{([^}]*)\}/);
    expect(appHeaderMatch).not.toBeNull();
    expect(appHeaderMatch![1]).not.toMatch(/backdrop-filter\s*:/);
    expect(baseCss).toMatch(/\.app-header::before\s*\{[^}]*backdrop-filter\s*:/);
  });

  it('overrides text and surface CSS custom properties for OLED Black and Sepia reader canvases', () => {
    const oledMatch = readerCss.match(
      /\.reader-page\[data-reader-bg='oled'\]\s*\{([^}]*)\}/,
    );
    const sepiaMatch = readerCss.match(
      /\.reader-page\[data-reader-bg='sepia'\]\s*\{([^}]*)\}/,
    );
    expect(oledMatch).not.toBeNull();
    expect(sepiaMatch).not.toBeNull();
    expect(oledMatch![1]).toMatch(/--text-primary\s*:/);
    expect(oledMatch![1]).toMatch(/--bg-canvas\s*:/);
    expect(sepiaMatch![1]).toMatch(/--text-primary\s*:/);
    expect(sepiaMatch![1]).toMatch(/--bg-canvas\s*:/);
  });

  it('gives cover-card badges an opaque high-contrast background over cover art', () => {
    expect(baseCss).toMatch(
      /\.series-card__badges\s+\.badge--manhwa\s*\{[^}]*background-color\s*:\s*#/,
    );
  });
});
