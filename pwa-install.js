(() => {
  'use strict';
  const base = new URL('./', document.currentScript.src);
  const dismissKey = 'rpfix1701-pwa-dismissed-v1';
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  let pending = null;
  let installed = false;
  let busy = false;
  let dismissed = false;
  let panel, installButton, laterButton, copy;
  try { dismissed = sessionStorage.getItem(dismissKey) === '1'; } catch (_) {}

  function hide() { if (panel) panel.hidden = true; }
  function dismiss() {
    dismissed = true;
    try { sessionStorage.setItem(dismissKey, '1'); } catch (_) {}
    hide();
  }
  function refresh() {
    if (!panel) return;
    if (installed || standalone() || dismissed || (!pending && !isIOS())) {
      hide();
      return;
    }
    const native = !!pending;
    copy.textContent = native
      ? 'Installiere das Live Center kostenlos direkt auf deinem Handy.'
      : 'Tippe in Safari auf Teilen und dann auf „Zum Home-Bildschirm“.';
    installButton.hidden = !native;
    panel.hidden = false;
  }
  function isIOS() {
    return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pending = event;
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    pending = null;
    hide();
  });
  const media = window.matchMedia('(display-mode: standalone)');
  if (media.addEventListener) media.addEventListener('change', refresh);

  function init() {
    if (standalone() || installed) return;
    const style = document.createElement('style');
    style.textContent = `
      #rpfix-install[hidden],#rpfix-install [hidden]{display:none!important}
      #rpfix-install{box-sizing:border-box;margin:14px auto;padding:15px;text-align:left;background:#17231a;border:1px solid #477153;border-radius:13px;color:#fff;max-width:100%;font-family:inherit}
      #rpfix-install .pwa-head{display:flex;align-items:center;gap:12px}
      #rpfix-install .pwa-head img{width:53px;height:53px;border-radius:12px;flex:none}
      #rpfix-install .pwa-head strong{display:block;color:#a8ffb4;font-size:17px}
      #rpfix-install p{font-size:14px;line-height:1.45;color:#d4ded5;margin:5px 0 0}
      #rpfix-install .pwa-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
      #rpfix-install button{display:block;flex:1 1 105px;width:auto;min-height:44px;margin:0;padding:10px 8px;border:1px solid #385440;border-radius:9px;font:inherit;font-weight:700;cursor:pointer}
      #rpfix-install .pwa-yes{background:#00ff22;color:#081108}
      #rpfix-install .pwa-later{background:#2b332d;color:#fff}
      #rpfix-install button:disabled{opacity:.6;cursor:default}
      #rpfix-install button:focus-visible{outline:2px solid #fff;outline-offset:2px}
    `;
    document.head.append(style);
    panel = document.createElement('section');
    panel.id = 'rpfix-install';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Live Center installieren');
    panel.innerHTML = '<div class="pwa-head"><img alt="" width="53" height="53"><div><strong>Live Center installieren</strong><p></p></div></div><div class="pwa-actions"><button type="button" class="pwa-yes">Installieren</button><button type="button" class="pwa-later">Später</button></div>';
    panel.querySelector('img').src = new URL('pwa-icon-192.png', base).href;
    copy = panel.querySelector('p');
    installButton = panel.querySelector('.pwa-yes');
    laterButton = panel.querySelector('.pwa-later');
    const header = document.querySelector('main > header');
    if (header) header.after(panel);
    else (document.querySelector('main') || document.body).prepend(panel);
    laterButton.addEventListener('click', dismiss);
    installButton.addEventListener('click', async () => {
      if (!pending || busy) return;
      const event = pending;
      pending = null;
      busy = true;
      installButton.disabled = true;
      try {
        await event.prompt();
        const choice = await event.userChoice;
        if (choice && choice.outcome === 'accepted') {
          installed = true;
          hide();
        } else dismiss();
      } catch (_) {
        dismiss();
      } finally {
        busy = false;
        installButton.disabled = false;
        refresh();
      }
    });
    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, {once:true});
  } else init();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register(new URL('sw.js', base).href, {
      scope: base.href
    }).catch(error => console.warn('PWA-Service-Worker:', error));
  }
})();
