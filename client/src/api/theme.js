import { useSyncExternalStore } from 'react';

// Light/dark theme, remembered in this browser. Layouts put it on their .pw-root as data-theme,
// which switches the colour tokens in tokens.css.
const KEY = 'portal_theme';
const listeners = new Set();

function read() {
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}
let current = read();

function setTheme(t) {
  current = t === 'dark' ? 'dark' : 'light';
  try { localStorage.setItem(KEY, current); } catch { /* storage off */ }
  listeners.forEach((l) => l());
}

export function useTheme() {
  const theme = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
  return { theme, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}
