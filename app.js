import { Scene } from './scene.js';
import { getWeather, getMarine, getAlert, sunPos, moonPos, windName, windArrow, windRelation, beaufort, seaState, wmoText, isRain, isSnow, isFog, seaLife } from './data.js';
import { outfitFor, OUTFIT_NAMES } from './dad.js';
import { QUOTES } from './quotes.js';

const $ = s => document.querySelector(s);
const q = new URLSearchParams(location.search); // отладка: ?hour=6.5&wave=2&wind=15&dir=90&cloud=90&code=63&temp=-3&alert=1
const scene = new Scene($('#scene'));
let W = null, M = null, alertNow = null, swimMode = false;

// ---------- ВРЕМЯ ----------
function now() {
  const d = new Date();
  if (q.has('hour')) { const h = +q.get('hour'); d.setHours(Math.floor(h), (h % 1) * 60, 0); }
  return d;
}
const hm = d => d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
const dayKey = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });

// ---------- ДАННЫЕ ----------
async function load() {
  try { W = await getWeather(); } catch (e) { console.warn(e); }
  try { M = await getMarine(); } catch (e) { console.warn(e); }
  alertNow = q.has('alert') ? q.get('alert') === '1' : await getAlert();
  localStorage.setItem('last', JSON.stringify({ W, M, at: Date.now() }));
  render();
}
function cur() {
  const c = W?.current || {}, m = M?.current || {};
  const o = k => q.has(k) ? +q.get(k) : undefined;
  return {
    temp: o('temp') ?? c.temperature_2m, feels: o('temp') ?? c.apparent_temperature, code: o('code') ?? c.weather_code ?? 1,
    cloud: o('cloud') ?? c.cloud_cover ?? 30, wind: o('wind') ?? c.wind_speed_10m ?? 3, gust: c.wind_gusts_10m ?? o('wind'),
    dir: o('dir') ?? c.wind_direction_10m ?? 90, hum: c.relative_humidity_2m, vis: c.visibility,
    wave: o('wave') ?? m.wave_height ?? 0.3, period: m.wave_period ?? 4, water: o('water') ?? m.sea_surface_temperature,
  };
}

// ---------- ВЕРДИКТ ----------
function verdict(c, sunAltDeg) {
  if (c.wave >= 2 || c.wind >= 15) return '🌊 Шторм. Красиво, но к воде не подходи';
  if (isRain(c.code)) return c.feels < 5 ? '☔ Холодный дождь — зонт и тёплое' : '☔ Дождь — бери зонт';
  if (isSnow(c.code)) return '❄️ Снег на море — редкое утро!';
  if (isFog(c.code)) return '🌫 Туман над морем — атмосферно';
  if (c.wind >= 9) return `🌬 Ветрено (${c.wind.toFixed(0)} м/с) — одевайся теплее`;
  if (sunAltDeg > -8 && sunAltDeg < 10 && c.cloud < 70 && now().getHours() < 12) return '🌅 Отличный рассвет — бегом на Ланжерон';
  if (c.wave < 0.3 && c.wind < 4) return '🪞 Море — зеркало. Идеально';
  if (c.feels < 0) return '🥶 Мороз — американо погорячее';
  const h = now().getHours();
  if (h >= 21 || h < 4) return '🌙 Спокойной ночи — завтра снова на море';
  if (h >= 12) return '☀️ Хороший день у моря';
  return '☀️ Хорошее утро для прогулки';
}

function tomorrowDawn() {
  if (!W?.hourly) return '';
  const sr = W.daily.sunrise.find(s => s.slice(0, 10) > dayKey(now()));
  if (!sr) return '';
  const h = sr.slice(0, 13), i = W.hourly.time.findIndex(t => t.slice(0, 13) === h);
  if (i < 0) return '';
  const low = W.hourly.cloud_cover_low[i], high = W.hourly.cloud_cover_high[i], all = W.hourly.cloud_cover[i];
  let s;
  if (low > 70) s = 'затянуто низкими облаками — солнце, скорее всего, не увидишь';
  else if (high > 30 && high < 80 && low < 40) s = 'высокие облака — может быть очень красочный, «огненный» рассвет 🔥';
  else if (all < 20) s = 'чистое небо — ровный, чистый рассвет';
  else s = 'переменная облачность — шансы есть';
  return `<b>Завтра рассвет в ${sr.slice(11, 16)}</b>: ${s}. ${Math.round(W.hourly.temperature_2m[i])}°, ветер ${W.hourly.wind_speed_10m[i].toFixed(0)} м/с.`;
}

// ---------- РЕНДЕР UI ----------
function render() {
  const d = now(), c = cur();
  const sp = sunPos(d), mp = moonPos(d), altDeg = sp.alt * 180 / Math.PI;
  const storm = c.wave >= 1.5 || c.wind >= 13;
  const outfit = swimMode ? 'swim' : outfitFor({ feels: c.feels ?? 10 });
  scene.apply({ sunAlt: sp.alt, sunAz: sp.az, moonAlt: mp.alt, moonAz: mp.az, moonPhase: mp.phase, cloud: c.cloud, wave: c.wave, period: c.period,
    windMs: c.wind, windDeg: c.dir, rain: isRain(c.code), snow: isSnow(c.code), fog: isFog(c.code), storm, outfit, feels: c.feels });

  $('#clock').textContent = hm(d);
  $('#verdict').textContent = verdict(c, altDeg);
  $('#alert').classList.toggle('hidden', !alertNow);

  if (W?.daily) {
    const today = dayKey(d);
    const i = W.daily.time.indexOf(today);
    const sr = new Date(W.daily.sunrise[i] + ':00+02:00'), ss = new Date(W.daily.sunset[i] + ':00+02:00');
    const tz = W.daily.sunrise[i];
    const mins = Math.round((new Date(tz) - d) / 60000);
    const sunTxt = mins > 0 && mins < 240 ? `рассвет через ${mins >= 60 ? Math.floor(mins / 60) + ' ч ' : ''}${mins % 60} мин` : `рассвет ${W.daily.sunrise[i].slice(11)}`;
    $('#sunline').textContent = `${sunTxt} · закат ${W.daily.sunset[i].slice(11)}`;
  }

  const t = v => v == null ? '—' : Math.round(v) + '°';
  const warnW = c.wind >= 9, warnS = c.wave >= 1.2;
  $('#stats').innerHTML = `
    <div class="card"><b>${t(c.temp)}</b><span>воздух · ощущается ${t(c.feels)}<br>${wmoText(c.code)}</span></div>
    <div class="card"><b>${t(c.water)}</b><span>вода у Ланжерона${c.water != null && c.water < 10 ? '<br>моржевать 🥶' : ''}</span></div>
    <div class="card ${warnW ? 'warn' : ''}"><b>${windArrow(c.dir)} ${c.wind.toFixed(1)} м/с</b><span>${windName(c.dir)}, ${beaufort(c.wind)}${c.gust ? `<br>порывы до ${c.gust.toFixed(0)} м/с` : ''}<br>${windRelation(c.dir)}</span></div>
    <div class="card ${warnS ? 'warn' : ''}"><b>${c.wave.toFixed(1)} м</b><span>волна · ${seaState(c.wave)}<br>период ${c.period?.toFixed(0) ?? '—'} с</span></div>
    <div class="card"><b>${c.cloud}%</b><span>облачность</span></div>
    <div class="card"><b>${OUTFIT_NAMES[outfit].split(' ')[0]}</b><span>что надеть: ${OUTFIT_NAMES[outfit]}</span></div>`;
  $('#tomorrow').innerHTML = tomorrowDawn();
  renderSea(c, d); renderDawns();
}

function renderQuote() {
  const d = now(), i = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5) % QUOTES.length;
  const [txt, who] = QUOTES[i];
  $('#quote').innerHTML = `«${txt}»<small>— ${who}</small>`;
}

function renderSea(c, d) {
  const rain3d = (W?.daily?.precipitation_sum || []).slice(0, 4).reduce((a, b) => a + (b || 0), 0);
  const L = seaLife(d.getMonth(), c.water, c.wave, c.dir, c.wind, rain3d);
  const bar = (v, name, note) => `<div class="row"><span>${name}</span><span>${['почти нет', 'мало', 'встречаются', 'много', 'очень много'][Math.min(4, Math.floor(v * 4.99))]}</span></div><div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div>${note ? `<div class="note">${note}</div>` : ''}`;
  $('#seaInfo').innerHTML = `
    <h3>Медузы — сегодня (оценка)</h3>
    ${bar(L.jf, 'Вероятность медуз у берега')}
    <div class="note">Оценка: многолетняя статистика по месяцам плюс сегодняшний ветер и волна. Это не наблюдение.</div>
    ${L.notes.map(n => `<div class="note">• ${n}</div>`).join('')}
    <h3>По сезону (многолетняя статистика)</h3>
    ${bar(L.aurelia, 'Аурелия (ушастая, не жжётся)')}
    ${bar(L.rhizo, 'Корнерот (большая, жжётся)')}
    ${bar(L.bloom, 'Цветение воды', 'Цветение бывает в жару и штиль, обычно в июле–августе, когда вода теплее +23°.')}
    <h3>Качество воды</h3>
    <div class="row"><span>Оценка</span><span>${L.quality}</span></div>
    <div class="note">${L.qn}. Осадки за 4 дня: ${rain3d.toFixed(0)} мм.</div>
    <h3>Ветер и море</h3>
    <div class="note">Ланжерон смотрит на восток. Ветер с востока и юго-востока гонит волну прямо на пляж. Западный и северо-западный (с берега) у пляжа дают гладкую воду, а летом угоняют тёплую воду: она резко холодеет.</div>`;
}

// ---------- СЧЁТЧИК РАССВЕТОВ ----------
const dawns = () => JSON.parse(localStorage.getItem('dawns') || '[]');
function streak(list) {
  let n = 0; const d = new Date();
  const set = new Set(list);
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function renderDawns() {
  const L = dawns(), today = L.includes(dayKey());
  const b = $('#btnDawn'); b.textContent = today ? `✓ Рассвет №${L.length}` : '☕ Я на море'; b.classList.toggle('done', today);
  const best = JSON.parse(localStorage.getItem('dawnMeta') || '{}');
  const cells = [];
  const d = new Date(); d.setDate(d.getDate() - 34);
  for (let i = 0; i < 35; i++) { const k = dayKey(d); cells.push(`<i class="${L.includes(k) ? 'y' : ''}">${d.getDate()}</i>`); d.setDate(d.getDate() + 1); }
  $('#dawnInfo').innerHTML = `
    <div class="grid">
      <div class="card"><b>${L.length}</b><span>рассветов всего</span></div>
      <div class="card"><b>${streak(L)}</b><span>дней подряд 🔥</span></div>
      <div class="card"><b>${best.coldest != null ? Math.round(best.coldest) + '°' : '—'}</b><span>самый холодный рассвет</span></div>
      <div class="card"><b>${best.windiest != null ? best.windiest.toFixed(0) + ' м/с' : '—'}</b><span>самый ветреный</span></div>
    </div>
    <h3>Последние 5 недель</h3><div class="cal">${cells.join('')}</div>
    <div class="note">Каждое утро на море жми «☕ Я на море», и рассвет засчитается.</div>`;
}
$('#btnDawn').onclick = () => {
  const L = dawns(), k = dayKey();
  if (L.includes(k)) { toast(`Сегодня уже отмечено: рассвет №${L.length} ☕`); return; }
  L.push(k); localStorage.setItem('dawns', JSON.stringify(L));
  const c = cur(), m = JSON.parse(localStorage.getItem('dawnMeta') || '{}');
  if (c.temp != null && (m.coldest == null || c.temp < m.coldest)) m.coldest = c.temp;
  if (m.windiest == null || c.wind > m.windiest) m.windiest = c.wind;
  localStorage.setItem('dawnMeta', JSON.stringify(m));
  toast(`Рассвет №${L.length}! Подряд: ${streak(L)} 🔥<br>Американо засчитан ☕`);
  renderDawns();
};

// ---------- ФОТОДНЕВНИК (IndexedDB) ----------
const db = new Promise((res, rej) => { const r = indexedDB.open('more', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = rej; });
async function tx(mode, fn) { const d = await db; return new Promise((res, rej) => { const t = d.transaction('photos', mode); const r = fn(t.objectStore('photos')); t.oncomplete = () => res(r?.result); t.onerror = rej; }); }
async function shrink(file) {
  const img = await createImageBitmap(file); const s = Math.min(1, 1080 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .82));
}
$('#photoIn').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const blob = await shrink(f); const c = cur(); // сжимаем до транзакции
  await tx('readwrite', s => s.put({ id: Date.now(), day: dayKey(), blob, meta: `${Math.round(c.temp ?? 0)}° · вода ${c.water != null ? Math.round(c.water) + '°' : '—'} · ${seaState(c.wave)}` }));
  e.target.value = ''; renderDiary(); toast('Фото сохранено в дневник 📷');
};
async function renderDiary() {
  const all = (await tx('readonly', s => s.getAll())) || [];
  $('#diary').innerHTML = all.sort((a, b) => b.id - a.id).map(p => `<figure><img src="${URL.createObjectURL(p.blob)}"><figcaption>${p.day.slice(5).split('-').reverse().join('.')} · ${p.meta}</figcaption></figure>`).join('')
    || '<div class="note" style="grid-column:1/-1">Здесь будут рассветы. Каждое утро одно фото — и через год целый альбом моря.</div>';
}

// ---------- ЗВУК ПРИБОЯ (генерируется, без файлов) ----------
let audio = null;
function startSound() {
  const ac = new AudioContext(), len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
  let b = 0; for (let i = 0; i < len; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; ch[i] = b * 3.5; } // коричневый шум
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const g = ac.createGain(); g.gain.value = 0;
  src.connect(lp).connect(g).connect(ac.destination); src.start();
  audio = { ac, g, lp };
}
$('#btnSound').onclick = () => {
  if (!audio) { startSound(); localStorage.setItem('sound', '1'); }
  else if (audio.ac.state === 'running') { audio.ac.suspend(); localStorage.setItem('sound', '0'); }
  else { audio.ac.resume(); localStorage.setItem('sound', '1'); }
  setTimeout(() => $('#btnSound').textContent = audio.ac.state === 'running' ? '🔊' : '🔇', 50);
};
function soundTick(t) {
  if (!audio) return; const S = scene.state;
  const per = Math.max(S.period, 3), swell = Math.pow(Math.sin(t * Math.PI / per) ** 2, 2);
  const base = .08 + Math.min(S.wave, 3) * .12;
  audio.g.gain.setTargetAtTime(base * (.35 + .65 * swell), audio.ac.currentTime, .1);
  audio.lp.frequency.setTargetAtTime(500 + swell * 900 + S.wave * 400, audio.ac.currentTime, .1);
}

// ---------- ТАПЫ ПО СЦЕНЕ (пасхалки) ----------
scene.onTap = (tag, o) => {
  if (tag === 'dad') { swimMode = !swimMode; render(); toast(swimMode ? 'Морж-режим 🥶🌊<br>Вода ' + (cur().water != null ? Math.round(cur().water) + '°' : '') : 'Оделся обратно ☕'); }
  if (tag === 'coffee') toast('Coffee & Hot Dog ☕🌭<br>Американо, как обычно?');
  if (tag === 'lighthouse') { toast('Воронцовский маяк светит с 1862 года 🗼'); scene.beam.material.opacity = .4; }
  if (tag === 'gull') toast('Кья-кья! 🐦');
};

let toastT; function toast(h) { const t = $('#toast'); t.innerHTML = h; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 2600); }

// ---------- ВКЛАДКИ ----------
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button,.tab').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); $('#tab-' + b.dataset.tab).classList.add('on'); $('#sheet').classList.add('open');
});
$('#grab').onclick = () => $('#sheet').classList.toggle('open');

// ---------- ПОСЛАНИЕ ДНЯ ----------
function morningGreeting() {
  const k = dayKey(); if (localStorage.getItem('greeted') === k) return;
  localStorage.setItem('greeted', k);
  const h = now().getHours();
  const hi = h < 11 ? 'Доброе утро, пап' : h < 18 ? 'Привет, пап' : 'Добрый вечер, пап';
  const [txt] = QUOTES[Math.floor(Date.now() / 864e5) % QUOTES.length];
  setTimeout(() => toast(`${hi} ☀️<br><small style="font-weight:400">${txt}</small>`), 900);
}

// ---------- УВЕДОМЛЕНИЯ И PWA ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(async reg => {
  if ('periodicSync' in reg) {
    try {
      const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (st.state === 'granted') await reg.periodicSync.register('morning', { minInterval: 60 * 60 * 1000 });
    } catch (e) { }
  }
});
$('#btnDawn').addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('click', function once() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  if (localStorage.getItem('sound') === '1' && !audio) { startSound(); $('#btnSound').textContent = '🔊'; }
  document.removeEventListener('click', once);
});

// ---------- ЦИКЛ ----------
let last = performance.now(), uiT = 0;
function loop(ts) {
  const dt = Math.min(.1, (ts - last) / 1000); last = ts;
  scene.frame(dt); soundTick(ts / 1000);
  if ((uiT += dt) > 30) { uiT = 0; render(); }
  requestAnimationFrame(loop);
}
try { const c = JSON.parse(localStorage.getItem('last')); if (c) { W = c.W; M = c.M; } } catch (e) { }
render(); renderQuote(); renderDiary(); morningGreeting();
requestAnimationFrame(loop);
load(); setInterval(load, 10 * 60 * 1000);
