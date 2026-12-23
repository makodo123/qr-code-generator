import { useEffect, useState } from 'react';
import { restoreLogo } from './loadLogo.ts';
import { DEFAULT_STYLE, type CodeStyle } from './style.ts';

// All pages on the same github.io address share this storage, hence the prefix.
const KEY = 'qr-code-generator.style';

interface StoredStyle {
  dark: string;
  light: string;
  logo: string | null;
}

/** Returns null if nothing usable is stored. Checks everything, since anything could be in there. */
export function parseStoredStyle(json: string | null): StoredStyle | null {
  try {
    const { dark, light, logo } = JSON.parse(json ?? '');
    const isColor = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    if (!isColor(dark) || !isColor(light)) return null;
    const isLogo = typeof logo === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(logo);
    return { dark, light, logo: isLogo ? logo : null };
  } catch {
    return null;
  }
}

// Browsers can forbid any access to the storage, which then throws an error.
function read(): StoredStyle | null {
  try {
    return parseStoredStyle(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

function forget() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Then nothing was stored either.
  }
}

/** The style of the code. If the user wants, colours and logo are kept for the next visit. */
export function useStoredStyle() {
  const [stored] = useState(read);
  const [style, setStyle] = useState<CodeStyle>(() =>
    stored ? { ...DEFAULT_STYLE, dark: stored.dark, light: stored.light } : DEFAULT_STYLE,
  );
  const [remember, setRemember] = useState(stored !== null);
  const [rememberFailed, setRememberFailed] = useState(false);
  // Do not save before the stored logo is back, or it would be lost.
  const [restoring, setRestoring] = useState(!!stored?.logo);

  useEffect(() => {
    if (!stored?.logo) return;
    let cancelled = false;
    restoreLogo(stored.logo)
      .then((logo) => {
        // Keep a logo that was chosen in the meantime.
        if (!cancelled) setStyle((current) => ({ ...current, logo: current.logo ?? logo }));
      })
      .catch(() => {
        // Damaged, so go on without a logo.
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [stored]);

  const { dark, light, logo } = style;
  useEffect(() => {
    if (!remember || restoring) return;
    // Choosing a colour causes many changes in a row.
    const timer = setTimeout(() => {
      try {
        const value: StoredStyle = { dark, light, logo: logo?.dataUrl ?? null };
        localStorage.setItem(KEY, JSON.stringify(value));
      } catch {
        // Not allowed, or the logo is larger than the space browsers offer.
        forget();
        setRemember(false);
        setRememberFailed(true);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [remember, restoring, dark, light, logo]);

  const changeRemember = (value: boolean) => {
    setRememberFailed(false);
    setRemember(value);
    if (!value) forget();
  };

  return { style, setStyle, remember, setRemember: changeRemember, rememberFailed };
}
