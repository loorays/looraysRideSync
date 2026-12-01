export const DEFAULT_ACCENT_HEX = '#FC4C02';

export interface AccentTokens {
  accent: string;
  hover: string;
  light: string;
  dark: string;
  tint: string;
  peach: string;
  rgb: string;
}

const DEFAULT_TOKENS: AccentTokens = {
  accent: '#FC4C02',
  hover: '#E34402',
  light: '#FF6B2B',
  dark: '#DD3800',
  tint: '#FFF7F3',
  peach: '#FFEDE2',
  rgb: '252 76 2',
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return null;
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    case bn:
      h = (rn - gn) / d + 4;
      break;
  }
  return [h * 60, s * 100, l * 100];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

export function deriveAccentTokens(hex?: string | null): AccentTokens {
  if (!hex || hex.toUpperCase() === DEFAULT_ACCENT_HEX) {
    return DEFAULT_TOKENS;
  }
  const rgb = hexToRgb(hex);
  if (!rgb) return DEFAULT_TOKENS;
  const [r, g, b] = rgb;
  const [h, s, l] = rgbToHsl(r, g, b);

  const hoverRgb = hslToRgb(h, clamp(s + 2, 0, 100), clamp(l - 7, 25, 65));
  const lightRgb = hslToRgb(h, clamp(s, 0, 100), clamp(l + 9, 40, 76));
  const darkRgb = hslToRgb(h, clamp(s + 4, 0, 100), clamp(l - 10, 22, 60));
  const tintRgb = hslToRgb(h, clamp(s * 0.9, 30, 95), 97);
  const peachRgb = hslToRgb(h, clamp(s * 0.9, 30, 95), 93);

  return {
    accent: rgbToHex(r, g, b),
    hover: rgbToHex(...hoverRgb),
    light: rgbToHex(...lightRgb),
    dark: rgbToHex(...darkRgb),
    tint: rgbToHex(...tintRgb),
    peach: rgbToHex(...peachRgb),
    rgb: `${r} ${g} ${b}`,
  };
}

export function pickRandomAccentHex(currentHex?: string | null): string {
  const currentRgb = currentHex ? hexToRgb(currentHex) : hexToRgb(DEFAULT_ACCENT_HEX);
  const currentHue = currentRgb ? rgbToHsl(...currentRgb)[0] : 18;

  // Pick a noticeably distinct hue (>= 40deg away) with crisp vibrancy and WCAG white-text contrast
  let nextHue = Math.floor(Math.random() * 360);
  for (let attempt = 0; attempt < 8; attempt++) {
    const diff = Math.abs(((nextHue - currentHue + 540) % 360) - 180);
    if (diff >= 42) break;
    nextHue = Math.floor(Math.random() * 360);
  }

  // Keep green/yellow-green slightly deeper so white text remains sharp
  const isYellowish = nextHue >= 45 && nextHue <= 82;
  const sat = 78 + Math.floor(Math.random() * 14);
  const light = isYellowish ? 40 + Math.floor(Math.random() * 4) : 44 + Math.floor(Math.random() * 6);
  const [r, g, b] = hslToRgb(nextHue, sat, light);
  return rgbToHex(r, g, b);
}

export function applyAccentTokensToRoot(hex?: string | null): void {
  const tokens = deriveAccentTokens(hex);
  const root = document.documentElement;
  root.style.setProperty('--accent', tokens.accent);
  root.style.setProperty('--accent-hover', tokens.hover);
  root.style.setProperty('--accent-light', tokens.light);
  root.style.setProperty('--accent-dark', tokens.dark);
  root.style.setProperty('--accent-tint', tokens.tint);
  root.style.setProperty('--accent-peach', tokens.peach);
  root.style.setProperty('--accent-rgb', tokens.rgb);
}
