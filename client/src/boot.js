// Removes the loading cover that index.html puts over the page (html.booting).
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Inter is loaded first, so text does not change shape right after the page appears. A slow font never holds the page for long.
const fontReady = Promise.race([
  Promise.all(['400', '700'].map((w) => document.fonts?.load(`${w} 16px Inter`))).catch(() => {}),
  wait(1000)
]);

export function showApp() {
  fontReady.then(() => document.documentElement.classList.remove('booting'));
}
