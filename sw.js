'use strict';
// Kein Cache von Anmeldungen, Spielständen oder Supabase-Daten.
// Jede Anfrage bleibt live; nur bei einem Netzfehler gibt es einen Hinweis.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Live Center – Offline</title><style>body{background:#0b0d0b;color:#eee;font:16px system-ui;margin:32px;text-align:center}h1{color:#00ff22}button{background:#00ff22;color:#071008;border:0;border-radius:10px;padding:14px;font:inherit;font-weight:bold}</style></head><body><h1>FS25 Live Center</h1><h2>Keine Internetverbindung</h2><p>Für aktuelle Serverdaten ist eine Internetverbindung notwendig.</p><button onclick="location.reload()">Erneut versuchen</button></body></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});
