// Офлайн-кэш и утреннее уведомление (Periodic Background Sync, Chrome на Android для установленного приложения).
const CACHE = 'more-v9';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'scene.js', 'data.js', './sources.js', 'dad.js', 'quotes.js', 'finds.js', 'backup.js', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'manifest.json', ...['day','dawn','dawn_cloudy','overcast','storm','rain','fog','dusk','night','night_cloudy','snow'].map(k => `scenes/${k}.png`), ...['puffer','turtleneck','tshirt','summer','swim','rain'].map(k => `dad/${k}.png`)];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin && !u.host.includes('fonts.g')) return; // API — всегда из сети
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});

async function morning() {
  const h = +new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Kyiv' });
  if (h < 5 || h > 8) return;
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
  const c = await caches.open('meta'); if (await c.match('n-' + day)) return;
  try {
    const w = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=46.4747&longitude=30.7655&current=temperature_2m,wind_speed_10m,cloud_cover&wind_speed_unit=ms&timezone=Europe%2FKyiv')).json();
    const m = await (await fetch('https://marine-api.open-meteo.com/v1/marine?latitude=46.47&longitude=30.78&current=wave_height,sea_surface_temperature')).json();
    const body = `${Math.round(w.current.temperature_2m)}° · ветер ${w.current.wind_speed_10m.toFixed(0)} м/с · волна ${m.current.wave_height.toFixed(1)} м · вода ${Math.round(m.current.sea_surface_temperature)}°`;
    await self.registration.showNotification('Доброе утро, пап ☕ Море сегодня:', { body, icon: 'icon-192.png', tag: 'morning' });
    await c.put('n-' + day, new Response('1'));
  } catch (e) { }
}
self.addEventListener('periodicsync', e => { if (e.tag === 'morning') e.waitUntil(morning()); });
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.openWindow('./')); });
