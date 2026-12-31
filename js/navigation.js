// FS25 RpFix1701 Live Center | Fixierte Navigation für alle Unterseiten.
// Ablage: js/navigation.js. Wird einmal zentral aus js/config.js geladen.
// Keine Supabase-Abfragen, keine Änderung der Anmeldung oder Seitenfunktionen.
const base = new URL('../', import.meta.url);
const home = new URL('home.html', base);
const knownPages = new Set([
  'admin.html','farms.html','fields.html','vehicles.html','productions.html',
  'storage.html','finances.html','consumption.html','notifications.html',
  'slots.html','online-statistik.html','serverzeit.html'
]);
const pageName = url => url.pathname.split('/').filter(Boolean).at(-1)?.toLowerCase() || '';
const safeURL = value => { try { return new URL(value, location.href); } catch { return null; } };
const withinApp = u => u && u.origin === base.origin && u.pathname.startsWith(base.pathname)
  && !u.pathname.slice(base.pathname.length).includes('/');
const isExcluded = name => !name || /^(index|home|login|register|registration|registrierung|signup|sign-in|signin|sign-up|auth|forgot|reset|passwort|password|recover|datenschutz|privacy|impressum|terms|regeln|serverregeln)([_.-].*)?\.html$/i.test(name)
  || /^(index|home|login|register|registration|registrierung|signup|sign-in|signin|sign-up|auth|forgot|reset|passwort|password|recover|datenschutz|privacy|impressum|terms|regeln|serverregeln)$/i.test(name);
const clean = v => String(v || '').replace(/[←→↩⌂🏠]/gu, '').trim().toLowerCase();
function isHomeLink(a) {
  const u = safeURL(a.getAttribute('href'));
  return u && u.origin === home.origin && u.pathname === home.pathname
    && ['startseite','home','zur startseite'].includes(clean(a.textContent));
}
function homeControls() {
  const out = [...document.querySelectorAll('a[href]')].filter(isHomeLink);
  const old = document.getElementById('back');
  if (old && ['startseite','home','zur startseite'].includes(clean(old.textContent))) out.push(old);
  return [...new Set(out)];
}
function canGoBack() {
  const from = document.referrer && safeURL(document.referrer);
  return history.length > 1 && withinApp(from) && (pageName(from) === 'home.html' || knownPages.has(pageName(from))
    || (!isExcluded(pageName(from)) && /\.html$/i.test(pageName(from))));
}
function navigateBack() {
  if (canGoBack()) history.back();
  else location.assign(home.href);
}
function makeButton(text, icon, fn, className = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'rpfix-dock-button' + (className ? ' ' + className : '');
  const glyph = document.createElement('span');
  glyph.className = 'rpfix-dock-icon';
  glyph.textContent = icon;
  glyph.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'rpfix-dock-label';
  label.textContent = text;
  b.append(glyph, label);
  b.addEventListener('click', fn);
  return b;
}
function loadStyle() {
  return new Promise(resolve => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('css/navigation.css?v=1', base).href;
    link.addEventListener('load', () => resolve(true), { once:true });
    link.addEventListener('error', () => { link.remove(); resolve(false); }, { once:true });
    document.head.append(link);
  });
}
async function init() {
  const loc = safeURL(location.href), name = pageName(loc);
  if (!withinApp(loc) || isExcluded(name) || document.querySelector('#rpfix-fixed-nav')) return;
  if (!knownPages.has(name) && !homeControls().length && !document.body.hasAttribute('data-rpfix-navigation')) return;
  // Keep the original controls if the optional stylesheet could not load.
  if (!await loadStyle()) return;
  if (document.querySelector('#rpfix-fixed-nav')) return;

  const oldPadding = getComputedStyle(document.body).paddingBottom;
  document.body.style.setProperty('--rpfix-dock-base-padding', oldPadding);
  const nav = document.createElement('nav');
  nav.id = 'rpfix-fixed-nav';
  nav.setAttribute('aria-label', 'Seitennavigation');
  const inner = document.createElement('div');
  inner.className = 'rpfix-dock-inner';
  const back = makeButton('Zurück', '‹', navigateBack);
  const start = makeButton('Startseite', '⌂', () => location.assign(home.href), 'rpfix-dock-home');
  const refresh = makeButton('Aktualisieren', '↻', () => {
    const old = document.getElementById('refresh');
    if (old && !old.hidden && !old.disabled) old.click();
  });
  refresh.hidden = true;
  inner.append(back,start,refresh);
  nav.append(inner);
  document.body.append(nav);
  document.body.classList.add('rpfix-dock-active');
  document.documentElement.classList.add('rpfix-dock-active');

  const marked = new Set();
  let currentRefresh = null, refreshObserver = null, scanPending = false;
  function syncRefresh() {
    const old = currentRefresh;
    const available = !!old && !old.hidden && old.getAttribute('aria-hidden') !== 'true';
    refresh.hidden = !available;
    refresh.disabled = !available || !!old.disabled || old.getAttribute('aria-disabled') === 'true';
    inner.classList.toggle('rpfix-dock-three', available);
  }
  function mark(el) {
    if (!el || el.closest('#rpfix-fixed-nav') || marked.has(el)) return;
    el.setAttribute('data-rpfix-nav-proxy','1');
    marked.add(el);
  }
  function scanControls() {
    scanPending = false;
    homeControls().forEach(mark);
    const old = document.getElementById('refresh');
    if (old !== currentRefresh) {
      refreshObserver?.disconnect();
      currentRefresh = old;
      if (old) {
        mark(old);
        refreshObserver = new MutationObserver(syncRefresh);
        refreshObserver.observe(old,{attributes:true,attributeFilter:['hidden','disabled','aria-hidden','aria-disabled']});
      }
    }
    syncRefresh();
    for (const e of marked) if (!e.isConnected) marked.delete(e);
  }
  scanControls();
  // Only react when a page replaces a control (not on every dashboard value update).
  const docObserver = new MutationObserver(records => {
    if (scanPending) return;
    const relevant = records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>
      n.nodeType===1 && (n.matches?.('#refresh,#back,a[href]') || n.querySelector?.('#refresh,#back,a[href]'))));
    if (relevant) { scanPending=true; requestAnimationFrame(scanControls); }
  });
  docObserver.observe(document.body,{childList:true,subtree:true});

  function measure() {
    const h = Math.ceil(nav.getBoundingClientRect().height);
    if (h>0) document.documentElement.style.setProperty('--rpfix-dock-height',h+'px');
  }
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(nav);
  window.addEventListener('resize',measure,{passive:true});
  measure();
  // With the on-screen keyboard open, keep form inputs and the keyboard unobstructed.
  function keyboardState() {
    const field = document.activeElement;
    const editing = field?.matches('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]');
    const vp = window.visualViewport;
    const reduced = vp && Math.max(window.innerHeight,document.documentElement.clientHeight)-vp.height>120;
    nav.classList.toggle('rpfix-dock-keyboard',!!editing && !!reduced);
  }
  window.visualViewport?.addEventListener('resize',keyboardState,{passive:true});
  document.addEventListener('focusin',keyboardState);
  document.addEventListener('focusout',()=>requestAnimationFrame(keyboardState));
  window.addEventListener('pageshow',()=>{scanControls();measure();keyboardState();});
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',()=>void init(),{once:true});
else void init();
