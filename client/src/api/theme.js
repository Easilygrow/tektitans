import { useSyncExternalStore } from 'react';

// Light/dark theme, remembered in this browser. Layouts put it on their .pw-root as data-theme,
// which switches the colour tokens in tokens.css.
const KEY = 'portal_theme_v3'; // renamed when light became the default, so older saved choices are ignored (index.html reads it too)
const listeners = new Set();

// Light is the default; dark is used only when the visitor has switched to it.
function read() {
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}
let current = read();

// Keep the page behind the app (overscroll, short pages) in the theme's colour; index.html does the same before load.
function paintPage() {
  document.documentElement.dataset.theme = current;
}
paintPage();

function setTheme(t) {
  current = t === 'dark' ? 'dark' : 'light';
  try { localStorage.setItem(KEY, current); } catch { /* storage off */ }
  paintPage();
  listeners.forEach((l) => l());
}

export function useTheme() {
  const theme = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
  return { theme, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}
