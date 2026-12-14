function applyTransparentWindowRegion(window, { platform = process.platform } = {}) {
  if (platform !== 'win32' || !window || window.isDestroyed() || typeof window.setShape !== 'function') return;
  const { width, height } = window.getBounds();
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 1 || height <= 1) return;
  // Native occlusion trackers can treat the transparent work-area frame as opaque
  // while it receives input. A complex native region excludes that frame from
  // occlusion without moving its compositor surface. All content is inset from
  // this unused top-left pixel, so the visible character and panels stay intact.
  window.setShape([
    { x: 1, y: 0, width: width - 1, height },
    { x: 0, y: 1, width: 1, height: height - 1 },
  ]);
}

function applyWindowLayer(window, enabled, { raise = false, platform = process.platform } = {}) {
  if (!window || window.isDestroyed()) return;
  const topmost = Boolean(enabled);
  if (topmost && platform === 'win32') {
    // Reset Chromium's cached level when Windows has dropped the native topmost flag.
    window.setAlwaysOnTop(false);
  }
  // Windows' floating level can demote the window behind a non-topmost taskbar.
  window.setAlwaysOnTop(topmost, topmost && platform === 'win32' ? 'pop-up-menu' : 'floating');
  if (topmost && raise && window.isVisible() && !window.isMinimized()) window.moveTop();
}

module.exports = { applyWindowLayer, applyTransparentWindowRegion };
