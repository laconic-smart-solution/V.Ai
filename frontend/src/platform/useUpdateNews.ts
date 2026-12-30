import { useEffect, useState } from 'react';
import { listenForBuilds } from '@/realtime/updatesSocket';
import { getDesktop } from './desktop';

const CHECK_MS = 60_000;

/** The desktop app downloads a new version as soon as the server says it is published. */
export function useDesktopBuildNews(): void {
  useEffect(() => {
    const desktop = getDesktop();
    const announced = desktop?.updates?.announced;
    if (!desktop || !announced) return;
    return listenForBuilds((builds) => {
      const build = builds[desktop.platform];
      if (build) announced(build);
    });
  }, []);
}

/** The script that starts the app. Its name changes with every version of the website. */
export function entryScript(html: string): string | null {
  const page = new DOMParser().parseFromString(html, 'text/html');
  return page.querySelector('script[type="module"][src^="/assets/"]')?.getAttribute('src') ?? null;
}

/** True once the server has a newer website than the one in this tab. */
export function useNewWebsite(): boolean {
  const [isNew, setIsNew] = useState(false);
  useEffect(() => {
    if (isNew || getDesktop()) return;
    const entry = entryScript(document.documentElement.outerHTML);
    if (!entry) return; // development server
    let stopped = false;
    const check = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        // Not '/', which can be the marketing page on some addresses.
        const response = await fetch('/login', { cache: 'no-store' });
        const latest = response.ok ? entryScript(await response.text()) : null;
        if (!stopped && latest && latest !== entry) setIsNew(true);
      } catch {
        // Offline, or the site is restarting: the next check asks again.
      }
    };
    const timer = setInterval(() => void check(), CHECK_MS);
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isNew]);
  return isNew;
}
