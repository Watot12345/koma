import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const indexHtmlPath = path.resolve(root, 'site/index.html');
const stylesCssPath = path.resolve(root, 'site/styles.css');
const faviconPath = path.resolve(root, 'site/favicon.svg');
const workflowPath = path.resolve(root, '.github/workflows/pages.yml');

describe('GitHub Pages landing & install page', () => {
  it('contains all required static site and workflow files', () => {
    expect(fs.existsSync(indexHtmlPath)).toBe(true);
    expect(fs.existsSync(stylesCssPath)).toBe(true);
    expect(fs.existsSync(faviconPath)).toBe(true);
    expect(fs.existsSync(workflowPath)).toBe(true);
  });

  it('includes semantic HTML, Koma branding, install guides, and copy buttons in site/index.html', () => {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('<meta name="color-scheme" content="light dark" />');
    expect(html).toContain('<header');
    expect(html).toContain('<main');
    expect(html).toContain('<footer');
    expect(html).toContain('<h1');
    expect(html).toContain('https://github.com/Watot12345/koma');
    expect(html).toContain('docker compose up -d --build');
    expect(html).toContain('npm ci');
    expect(html).toContain('Add to Home Screen');
    expect(html).toMatch(/data-copy=/);
    expect(html).toMatch(/href="\.\/styles\.css"/);
    expect(html).toMatch(/href="\.\/favicon\.svg"/);
  });

  it('uses modern responsive CSS tokens, fluid type, touch targets, safe areas, and reduced motion in site/styles.css', () => {
    const css = fs.readFileSync(stylesCssPath, 'utf8');
    expect(css).toContain('light-dark(');
    expect(css).toContain('clamp(');
    expect(css).toContain('pointer: coarse');
    expect(css).toContain('safe-area-inset');
    expect(css).toContain('prefers-reduced-motion');
  });

  it('configures GitHub Pages deployment workflow properly', () => {
    const yml = fs.readFileSync(workflowPath, 'utf8');
    expect(yml).toContain('pages: write');
    expect(yml).toContain('id-token: write');
    expect(yml).toContain('actions/upload-pages-artifact');
    expect(yml).toContain('path: ./site');
    expect(yml).toContain('actions/deploy-pages');
  });
});
