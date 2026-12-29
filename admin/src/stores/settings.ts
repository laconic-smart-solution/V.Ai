import { create } from 'zustand';

export type MotionPref = 'system' | 'reduced';
export type ContrastPref = 'system' | 'more';
export type InterfaceFont = 'default' | 'system';

export interface AppSettings {
  zoom: number;
  motion: MotionPref;
  contrast: ContrastPref;
  interfaceFont: InterfaceFont;
}

const KEY = 'laconic_app_settings';

const DEFAULTS: AppSettings = {
  zoom: 100,
  motion: 'system',
  contrast: 'system',
  interfaceFont: 'default',
};

function load(): AppSettings {
  if (typeof window === 'undefined') return DEFAULTS;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<AppSettings>;
    return {
      zoom: typeof raw.zoom === 'number' ? Math.min(150, Math.max(80, Math.round(raw.zoom))) : 100,
      motion: raw.motion === 'reduced' ? 'reduced' : 'system',
      contrast: raw.contrast === 'more' ? 'more' : 'system',
      interfaceFont: raw.interfaceFont === 'system' ? 'system' : 'default',
    };
  } catch {
    return DEFAULTS;
  }
}

export function applyAppSettings(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.zoom = `${settings.zoom}%`;
  root.classList.toggle('reduce-motion', settings.motion === 'reduced');
  root.classList.toggle('more-contrast', settings.contrast === 'more');
  root.style.setProperty(
    '--font-sans',
    settings.interfaceFont === 'system'
      ? 'ui-sans-serif, system-ui, "Segoe UI", sans-serif'
      : '"Inter Variable", ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif',
  );
}

interface SettingsState extends AppSettings {
  update: (patch: Partial<AppSettings>) => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...load(),
  update(patch) {
    const next = { ...get(), ...patch };
    const saved: AppSettings = {
      zoom: next.zoom,
      motion: next.motion,
      contrast: next.contrast,
      interfaceFont: next.interfaceFont,
    };
    window.localStorage.setItem(KEY, JSON.stringify(saved));
    applyAppSettings(saved);
    set(saved);
  },
}));
