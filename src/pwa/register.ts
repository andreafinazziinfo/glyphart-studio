import { t } from '../i18n/i18n';
import { serviceWorkerScriptUrl } from '../security/cspPolicy';
/**
 * Service worker registration + "new version" toast.
 * Only active in production builds served over https or localhost; the single-file build
 * (file://) is compiled with __GLYPHART_PWA__ = false, so this whole module is tree-shaken out.
 */
declare const __GLYPHART_PWA__: boolean;

function isSecureEnough(): boolean {
  const { protocol, hostname } = window.location;
  return protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
}

function showUpdateToast(onReload: () => void): void {
  if (document.getElementById('glyphart-update-toast')) return;
  const box = document.createElement('div');
  box.id = 'glyphart-update-toast';
  box.setAttribute('role', 'status');
  box.style.cssText =
    'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:12px;align-items:center;' +
    'padding:10px 14px;border-radius:12px;background:#0b1220;color:#e0f2fe;border:1px solid rgba(56,189,248,.45);' +
    'font:12px ui-monospace,monospace;box-shadow:0 8px 30px rgba(0,0,0,.6)';
  const text = document.createElement('span');
  text.textContent = t('app.updateAvailable');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = t('app.updateReload');
  btn.style.cssText =
    'padding:4px 10px;border-radius:8px;border:1px solid rgba(56,189,248,.5);background:rgba(56,189,248,.25);color:#e0f2fe;cursor:pointer;font:inherit';
  btn.addEventListener('click', onReload);
  box.append(text, ' — ', btn);
  document.body.appendChild(box);
}

/** Escape hatch: open the app with `?sw=off` to unregister the worker and drop its caches. */
async function unregisterAll(): Promise<void> {
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.map((r) => r.unregister()));
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('glyphart-')).map((k) => caches.delete(k)));
  }
}

export function registerServiceWorker(): void {
  if (!__GLYPHART_PWA__ || !import.meta.env.PROD) return;
  if (!('serviceWorker' in navigator) || !isSecureEnough()) return;

  if (new URLSearchParams(window.location.search).get('sw') === 'off') {
    unregisterAll()
      .then(() => console.info('[GlyphArt Studio] Service worker unregistered and caches cleared.'))
      .catch((err) => console.warn('[GlyphArt Studio] Service worker unregister failed:', err));
    return;
  }

  window.addEventListener('load', () => {
    let swUrl: string;
    try {
      // Trusted Types-ready: the URL comes from the `glyphart-sw` policy (same-origin sw.js only).
      swUrl = serviceWorkerScriptUrl();
    } catch (err) {
      console.warn('[GlyphArt Studio] Service worker registration skipped:', err);
      return;
    }
    navigator.serviceWorker
      .register(swUrl)
      .then((reg) => {
        let reloadRequested = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          // reload only after the user explicitly accepted (first install also fires this event)
          if (reloadRequested) window.location.reload();
        });
        const prompt = (worker: ServiceWorker) =>
          showUpdateToast(() => {
            reloadRequested = true;
            worker.postMessage({ type: 'SKIP_WAITING' });
          });
        if (reg.waiting && navigator.serviceWorker.controller) prompt(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const next = reg.installing;
          if (!next) return;
          next.addEventListener('statechange', () => {
            if (next.state === 'installed' && navigator.serviceWorker.controller) prompt(next);
          });
        });
      })
      .catch((err) => console.warn('[GlyphArt Studio] Service worker registration failed:', err));
  });
}
