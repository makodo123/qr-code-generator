import { useSyncExternalStore } from 'react';

/** iPads pretend to be Macs, but no Mac has a touch screen. */
export const isIos =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Opened from the home screen as an app of its own. */
export const isInstalled =
  window.matchMedia('(display-mode: standalone)').matches ||
  ('standalone' in navigator && navigator.standalone === true);

/** Chromium offers to install the site with this event. Other browsers do not have it. */
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

// It can arrive before the page is drawn, so listen right away.
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();

function setInstallEvent(event: InstallEvent | null) {
  installEvent = event;
  listeners.forEach((listener) => listener());
}

window.addEventListener('beforeinstallprompt', (event) => {
  // The page has its own button, so no banner over the content.
  event.preventDefault();
  setInstallEvent(event as InstallEvent);
});
window.addEventListener('appinstalled', () => setInstallEvent(null));

/** Installs the site as an app, or null if the browser does not offer it. */
export function useInstall(): (() => void) | null {
  const event = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => installEvent,
  );
  if (!event) return null;
  return () => {
    // Every event can only be used once. The browser sends another one if needed.
    setInstallEvent(null);
    event.prompt().catch(() => {});
  };
}

// The same width as "lg" in Tailwind, where the page gets two columns.
const wideScreen = window.matchMedia('(min-width: 64rem)');

export function useIsWide(): boolean {
  return useSyncExternalStore(
    (listener) => {
      wideScreen.addEventListener('change', listener);
      return () => wideScreen.removeEventListener('change', listener);
    },
    () => wideScreen.matches,
  );
}
