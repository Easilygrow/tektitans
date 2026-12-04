import { useSyncExternalStore } from 'react';

// Light/dark theme, remembered in this browser. Layouts put it on their .pw-root as data-theme,
// which switches the colour tokens in tokens.css.
const KEY = 'portal_theme_v2'; // renamed when dark became the default, so older saved "light" choices are ignored
const listeners = new Set();

// Dark is the default; light is used only when the visitor has switched to it.
function read() {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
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
