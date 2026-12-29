import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark' | 'system';

export type ToastVariant = 'default' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  requestId?: string | null;
  variant: ToastVariant;
  createdAt: number;
}

export interface ServiceBannerState {
  code: string;
  message: string;
  requestId?: string | null;
}

const THEME_STORAGE_KEY = 'laconic_ui_theme';
const LOCALE_STORAGE_KEY = 'laconic_ui_locale';

export type Locale = 'en' | 'zh-CN' | 'zh-TW';

export function loadLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  if (saved === 'en' || saved === 'zh-CN' || saved === 'zh-TW') return saved;
  return 'en';
}

function loadInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  return 'dark';
}

export function applyThemeToDom(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
}

interface UiState {
  theme: ThemeMode;
  locale: Locale;
  sidebarCollapsed: boolean;
  toasts: ToastItem[];
  serviceBanner: ServiceBannerState | null;

  setTheme: (mode: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
  toggleSidebar: () => void;
  addToast: (toast: Omit<ToastItem, 'id' | 'createdAt' | 'variant'> & { variant?: ToastVariant }) => string;
  dismissToast: (id: string) => void;
  setServiceBanner: (banner: ServiceBannerState | null) => void;
}

let toastSeq = 0;

export const useUiStore = create<UiState>((set) => ({
  theme: loadInitialTheme(),
  locale: loadLocale(),
  sidebarCollapsed: typeof window !== 'undefined' && window.innerWidth < 768,
  toasts: [],
  serviceBanner: null,

  setTheme(mode) {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
    applyThemeToDom(mode);
    set({ theme: mode });
  },

  setLocale(locale) {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    set({ locale });
  },

  toggleSidebar() {
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }));
  },

  addToast(toast) {
    const id = `toast-${++toastSeq}-${Date.now()}`;
    const item: ToastItem = {
      id,
      title: toast.title,
      description: toast.description,
      requestId: toast.requestId,
      variant: toast.variant ?? 'default',
      createdAt: Date.now(),
    };
    set((s) => ({ toasts: [...s.toasts.slice(-4), item] }));
    const duration = item.variant === 'error' ? 7000 : 4500;
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, duration);
    return id;
  },

  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  setServiceBanner(banner) {
    set({ serviceBanner: banner });
  },
}));
