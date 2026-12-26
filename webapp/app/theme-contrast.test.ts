import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WCAG contrast checks for the theme tokens, read from the real CSS so the
 * test fails when a colour changes. Body text needs 4.5:1, large text and UI
 * (icons, initials, borders that carry meaning) 3:1.
 */

type Rgb = [number, number, number];
type Tokens = Record<string, string>;

const css = (file: string) => readFileSync(join(__dirname, file), 'utf8');

/** Custom properties declared directly in the first block for `selector`. */
function tokensOf(source: string, selector: string): Tokens {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No ${selector} block`);
  let depth = 0;
  let body = '';
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) break;
    if (depth === 1 && i > start) body += ch;
  }
  const tokens: Tokens = {};
  for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)) {
    tokens[name] = value.trim();
  }
  return tokens;
}

const light = tokensOf(css('globals.css'), ':root');
const dark = { ...light, ...tokensOf(css('theme-dark.css'), ":root[data-theme='dark']") };

function resolve(tokens: Tokens, value: string, seen = new Set<string>()): string {
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  if (!ref) return value;
  if (seen.has(ref[1])) throw new Error(`Cycle at ${ref[1]}`);
  const next = tokens[ref[1]];
  if (!next) throw new Error(`Unknown token ${ref[1]}`);
  return resolve(tokens, next, new Set(seen).add(ref[1]));
}

function parse(value: string): { rgb: Rgb; alpha: number } {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [n >> 16, (n >> 8) & 255, n & 255], alpha: 1 };
  }
  const rgba = value.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/);
  if (rgba) {
    return {
      rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])],
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  throw new Error(`Can't parse colour ${value}`);
}

function luminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Contrast of `fg` over `bg` (translucent colours are blended over what is under them). */
function contrast(tokens: Tokens, fg: string, bg: string, under = '--background'): number {
  const base = parse(resolve(tokens, `var(${under})`));
  const blend = (c: { rgb: Rgb; alpha: number }, over: Rgb): Rgb =>
    c.rgb.map((v, i) => Math.round(v * c.alpha + over[i] * (1 - c.alpha))) as Rgb;
  const back = blend(parse(resolve(tokens, `var(${bg})`)), base.rgb);
  const front = blend(parse(resolve(tokens, `var(${fg})`)), back);
  const [hi, lo] = [luminance(front), luminance(back)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const BODY = 4.5;
const UI = 3;

describe('dark theme contrast', () => {
  const surfaces = ['--background', '--paper', '--raised', '--secondary'];

  it.each(surfaces)('keeps body and secondary text readable on %s', (surface) => {
    for (const text of ['--foreground', '--heading', '--muted-foreground', '--text-soft']) {
      expect(contrast(dark, text, surface), `${text} on ${surface}`).toBeGreaterThanOrEqual(BODY);
    }
  });

  it.each(['--terra', '--gold', '--green', '--danger', '--periwinkle'])(
    'keeps the %s accent readable as text on cards',
    (accent) => {
      for (const surface of ['--background', '--paper', '--secondary']) {
        expect(contrast(dark, accent, surface), `${accent} on ${surface}`).toBeGreaterThanOrEqual(
          BODY,
        );
      }
    },
  );

  it.each([
    ['--terra', '--tint-terra'],
    ['--gold', '--tint-gold'],
    ['--periwinkle', '--tint-indigo'],
    ['--green', '--tint-green'],
    ['--text-soft', '--tint-neutral'],
  ])('keeps %s readable on its %s chip', (text, tint) => {
    expect(contrast(dark, text, tint, '--paper')).toBeGreaterThanOrEqual(BODY);
  });

  it.each(['--indigo', '--fill-terra', '--fill-gold', '--fill-slate', '--fill-green'])(
    'keeps white initials legible on the %s fill',
    (fill) => {
      expect(contrast({ ...dark, '--white': '#ffffff' }, '--white', fill)).toBeGreaterThanOrEqual(
        BODY,
      );
    },
  );

  it('gives the primary button readable text that stands out from the page', () => {
    expect(contrast(dark, '--button-fg', '--button-bg')).toBeGreaterThanOrEqual(BODY);
    expect(contrast(dark, '--button-fg', '--button-hover')).toBeGreaterThanOrEqual(BODY);
    expect(contrast(dark, '--button-bg', '--background')).toBeGreaterThanOrEqual(UI);
  });

  it('keeps the footer readable and part of the same palette', () => {
    for (const text of ['--footer-fg', '--footer-strong', '--footer-soft', '--footer-faint']) {
      expect(contrast(dark, text, '--footer-bg'), text).toBeGreaterThanOrEqual(BODY);
    }
    // A shade of the page, not a contrasting slab.
    expect(contrast(dark, '--background', '--footer-bg')).toBeLessThan(1.25);
  });

  it('keeps the header and bottom bar text readable', () => {
    expect(contrast(dark, '--foreground', '--header-bg')).toBeGreaterThanOrEqual(BODY);
    expect(contrast(dark, '--text-soft', '--bottom-nav-bg')).toBeGreaterThanOrEqual(BODY);
  });
});

describe('light theme contrast', () => {
  it('keeps body text, headings and buttons readable', () => {
    for (const surface of ['--background', '--paper', '--card']) {
      expect(contrast(light, '--foreground', surface)).toBeGreaterThanOrEqual(BODY);
      expect(contrast(light, '--heading', surface)).toBeGreaterThanOrEqual(BODY);
    }
    expect(contrast(light, '--button-fg', '--button-bg')).toBeGreaterThanOrEqual(BODY);
    expect(contrast(light, '--footer-fg', '--footer-bg')).toBeGreaterThanOrEqual(BODY);
    expect(contrast(light, '--footer-strong', '--footer-bg')).toBeGreaterThanOrEqual(BODY);
  });
});
