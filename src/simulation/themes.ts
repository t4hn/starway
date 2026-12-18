import { UiThemeId } from '../types/universe';

export interface UiThemeDefinition {
  id: UiThemeId;
  name: string;
  subtitle: string;
  /** Three-chip visual swatch: [base surface, elevated panel, primary accent] */
  swatches: [string, string, string];
  /** Primary hex accent used by canvas HUD widgets like the corner radar */
  accentHex: string;
  /** Soft secondary accent hex for radar gridlines and secondary rings */
  accentDimHex: string;
  /** Surface fill hex for canvas-backed UI instruments */
  panelHex: string;
}

export const DEFAULT_UI_THEME: UiThemeId = 'void_cobalt';

const UI_THEME_STORAGE_KEY = 'in_voids_wake_ui_theme_v1';

export const UI_THEMES: readonly UiThemeDefinition[] = [
  {
    id: 'void_cobalt',
    name: 'Void Cobalt',
    subtitle: 'Midnight navy · Sky telemetry',
    swatches: ['#060C18', '#0D172B', '#38BDF8'],
    accentHex: '#38BDF8',
    accentDimHex: '#0EA5E9',
    panelHex: '#070E1C',
  },
  {
    id: 'obsidian_emerald',
    name: 'Obsidian Emerald',
    subtitle: 'Volcanic obsidian · Emerald optics',
    swatches: ['#050706', '#0E1612', '#10B981'],
    accentHex: '#34D399',
    accentDimHex: '#10B981',
    panelHex: '#060A08',
  },
  {
    id: 'graphite_amber',
    name: 'Graphite Amber',
    subtitle: 'Dark graphite · Avionics gold',
    swatches: ['#0A0806', '#1B150E', '#F59E0B'],
    accentHex: '#FBBF24',
    accentDimHex: '#D97706',
    panelHex: '#0E0B08',
  },
  {
    id: 'abyssal_crimson',
    name: 'Abyssal Crimson',
    subtitle: 'Onyx iron · Tactical rose',
    swatches: ['#0A0607', '#1B0F13', '#F43F5E'],
    accentHex: '#FB7185',
    accentDimHex: '#E11D48',
    panelHex: '#0E080A',
  },
  {
    id: 'astral_violet',
    name: 'Astral Violet',
    subtitle: 'Deep indigo · Amethyst pulse',
    swatches: ['#07060F', '#151026', '#A78BFA'],
    accentHex: '#C4B5FD',
    accentDimHex: '#8B5CF6',
    panelHex: '#0A0816',
  },
] as const;

const THEME_MAP: Record<UiThemeId, UiThemeDefinition> = UI_THEMES.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<UiThemeId, UiThemeDefinition>,
);

export function isValidUiThemeId(value: unknown): value is UiThemeId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(THEME_MAP, value)
  );
}

export function getUiThemeDef(id: UiThemeId): UiThemeDefinition {
  return THEME_MAP[id] ?? THEME_MAP[DEFAULT_UI_THEME];
}

export function readStoredUiTheme(): UiThemeId {
  if (typeof window === 'undefined') return DEFAULT_UI_THEME;
  try {
    const raw = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (isValidUiThemeId(raw)) return raw;
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_UI_THEME;
}

export function applyUiThemeToDocument(themeId: UiThemeId): void {
  const safeId = isValidUiThemeId(themeId) ? themeId : DEFAULT_UI_THEME;
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-ui-theme', safeId);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UI_THEME_STORAGE_KEY, safeId);
    } catch {
      // Ignore storage write errors
    }
  }
}
