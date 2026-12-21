import { Game } from './game.js';
import { L } from './ui/dom.js';

function boot() {
  window.__bootStart = performance.now();
  const canvas = document.getElementById('game');
  const ui = document.getElementById('ui');
  let game;
  try { game = new Game(canvas, ui); }
  catch (e) {
    console.error(e);
    ui.innerHTML = `<div class="screen"><div class="logo"><div class="name">EMBERWAKE</div></div><p class="muted" style="text-align:center;max-width:420px">${L('Das Spiel konnte nicht gestartet werden. Bitte aktualisiere deinen Browser.', 'The game could not start. Please update your browser.')}</p></div>`;
    return;
  }
  window.__bootMs = performance.now();
  document.getElementById('splash')?.remove();
  // service worker for offline play
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !new URLSearchParams(location.search).has('nosw')) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            game.hud.toast(new URL('assets/icons/icon-192.png', location.href).href, L('Update bereit', 'Update ready'), L('Beim nächsten Start aktiv', 'Active on next launch'));
          }
        });
      });
    }).catch((e) => console.warn('SW registration failed', e));
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
