import { Scene } from './scene.js';
import { getWeather, getMarine, getAlert, sunPos, moonPos, windName, windRelation, beaufort, seaState, wmoText, isRain, isSnow, isFog, seaLife } from './data.js';
import { SOURCE_NAMES } from './sources.js';
import { outfitFor, OUTFIT_NAMES, drawDad } from './dad.js';
import { QUOTES } from './quotes.js';
import { initFinds, huntIndex, renderFinds } from './finds.js';
import { exportAll, importAll } from './backup.js';

const $ = s => document.querySelector(s);
const q = new URLSearchParams(location.search); // отладка: ?hour=6.5&date=2026-07-01&wave=2&period=5&wind=15&dir=90&cloud=90&code=63&temp=-3&vis=800&snowy=1&alert=1
const scene = new Scene($('#scene'));
let W = null, M = null, alertNow = null, swimMode = false;

// ---------- время ----------
function now() {
  const d = q.has('date') ? new Date(q.get('date') + 'T12:00') : new Date();
  if (q.has('hour')) { const h = +q.get('hour'); d.setHours(Math.floor(h), Math.round((h % 1) * 60), 0); }
  return d;
}
const hm = d => d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
const dayKey = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
const localIso = d => dayKey(d) + 'T' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Kyiv' });
const deg = v => v == null ? '—' : `${Math.round(v) > 0 ? '+' : ''}${Math.round(v)}°`;

// ---------- данные ----------
async function load() {
  try { W = await getWeather(); } catch (e) { console.warn(e); }
  try { M = await getMarine(); } catch (e) { console.warn(e); }
  alertNow = q.has('alert') ? q.get('alert') === '1' : await getAlert();
  try { localStorage.setItem('last2', JSON.stringify({ W, M })); } catch (e) { }
  render();
}
function cur() {
  const c = W?.current || {}, m = M?.current || {};
  const o = k => q.has(k) ? +q.get(k) : undefined;
  return {
    temp: o('temp') ?? c.temperature_2m, feels: o('temp') ?? c.apparent_temperature, code: o('code') ?? c.weather_code ?? 1,
    cloud: o('cloud') ?? c.cloud_cover ?? 30, wind: o('wind') ?? c.wind_speed_10m ?? 3, gust: q.has('wind') ? null : c.wind_gusts_10m, vis: o('vis') ?? c.visibility,
    dir: o('dir') ?? c.wind_direction_10m ?? 90,
    wave: o('wave') ?? m.wave_height ?? 0.3, period: o('period') ?? m.wave_period ?? 4, water: o('water') ?? m.sea_surface_temperature,
  };
}

// Лежит ли снег: шёл за последние сутки и с тех пор не растаял
function snowOnGround(c, d) {
  if (q.has('snowy')) return q.get('snowy') === '1';
  const H = W?.hourly; if (!H?.weather_code || c.temp == null || c.temp > 1.5) return false;
  const i = H.time.findIndex(t => t.slice(0, 13) === localIso(d).slice(0, 13));
  return i >= 0 && H.weather_code.slice(Math.max(0, i - 24), i + 1).filter(isSnow).length >= 2;
}

// ---------- главный вывод: «как сегодня на море» ----------
function verdict(c, altDeg) {
  const h = now().getHours();
  if (c.wave >= 2 || c.wind >= 15) return ['Шторм на море', 'Красиво, но к воде и на буны лучше не подходить'];
  if (isRain(c.code)) return [c.feels < 5 ? 'Холодный дождь' : 'Дождь', 'Зонт и непромокаемая куртка'];
  if (isSnow(c.code)) return ['Снег над морем', 'Редкое утро — стоит увидеть'];
  if (isFog(c.code)) return ['Туман над морем', 'Горизонта не видно, но очень атмосферно'];
  if (c.wind >= 9) return ['Ветрено', `${Math.round(c.wind)} м/с, ${windName(c.dir)} — одевайся теплее`];
  if (altDeg > -8 && altDeg < 10 && c.cloud < 70 && h < 12) return ['Отличный рассвет', 'Небо чистое — самое время на Ланжерон'];
  if (c.wave < 0.3 && c.wind < 4) return ['Море как зеркало', 'Тихо и спокойно'];
  if (h >= 21 || h < 4) return ['Тихая ночь', 'Завтра снова на море'];
  if (c.feels != null && c.feels < 0) return [h < 12 ? 'Морозное утро' : 'Морозный день', 'Американо погорячее'];
  return ['Хорошая погода', 'Спокойное море, можно гулять'];
}

const ICON = c => isRain(c) ? '🌧' : isSnow(c) ? '🌨' : isFog(c) ? '🌫' : c === 3 ? '☁️' : c === 2 ? '⛅' : c === 1 ? '🌤' : '☀️';

function sunInfo(d) {
  if (!W?.daily) return '';
  const i = W.daily.time.indexOf(dayKey(d)); if (i < 0) return '';
  const sr = W.daily.sunrise[i], ss = W.daily.sunset[i], nowIso = localIso(d);
  const mins = Math.round((new Date(sr) - new Date(nowIso)) / 6e4);
  if (mins > 0 && mins <= 180) return `Рассвет через <b>${mins >= 60 ? Math.floor(mins / 60) + ' ч ' : ''}${mins % 60} мин</b> · ${sr.slice(11)}`;
  if (nowIso < ss) return `Рассвет был в ${sr.slice(11)} · закат в <b>${ss.slice(11)}</b>`;
  const t = W.daily.sunrise[i + 1]; return t ? `Завтра рассвет в <b>${t.slice(11)}</b>` : '';
}

// ---------- рендер «Сегодня» ----------
function render() {
  const d = now(), c = cur();
  const sp = sunPos(d), mp = moonPos(d), altDeg = sp.alt * 180 / Math.PI;
  const outfit = swimMode ? 'swim' : outfitFor({ feels: c.feels ?? 10 });
  scene.apply({ sunAlt: sp.alt, sunAz: sp.az, moonAlt: mp.alt, moonAz: mp.az, moonPhase: mp.phase, cloud: c.cloud, wave: c.wave, period: c.period,
    windMs: c.wind, windDeg: c.dir, code: c.code, vis: c.vis ?? 20000, rain: isRain(c.code), snow: isSnow(c.code), fog: isFog(c.code), snowy: snowOnGround(c, d), outfit, feels: c.feels });

  $('#clock').textContent = hm(d);
  $('#alert').classList.toggle('hidden', !alertNow);
  const [vt, vs] = verdict(c, altDeg);
  $('#vTitle').textContent = vt;
  $('#vSub').innerHTML = [vs, sunInfo(d)].filter(Boolean).join('<br>');

  $('#tAir').textContent = deg(c.temp);
  $('#tAirN').textContent = `ощущается ${deg(c.feels)} · ${wmoText(c.code)}`;
  $('#tWater').textContent = deg(c.water);
  $('#tWaterN').textContent = c.water == null ? '' : c.water < 10 ? 'только для моржей' : c.water < 18 ? 'прохладная' : c.water < 23 ? 'можно купаться' : 'тёплая';
  $('#tWind').innerHTML = `${Math.round(c.wind)}<small> м/с</small>`;
  $('#windArrow').style.transform = `rotate(${c.dir}deg)`;
  $('#tWindN').textContent = `${windName(c.dir)}${c.gust ? `, порывы до ${Math.round(c.gust)}` : ''} · ${windRelation(c.dir).split(' — ')[0]}`;
  $('#tileWind').classList.toggle('warn', c.wind >= 9);
  $('#tWave').innerHTML = `${c.wave.toFixed(1)}<small> м</small>`;
  $('#tWaveN').textContent = `${seaState(c.wave)} · период ${Math.round(c.period || 0)} с`;
  $('#tileWave').classList.toggle('warn', c.wave >= 1.2);

  $('#wear').textContent = OUTFIT_NAMES[outfit][0].toUpperCase() + OUTFIT_NAMES[outfit].slice(1) + (isRain(c.code) ? ' + зонт' : '');
  const mini = $('#dadMini').getContext('2d'), di = drawDad(outfit, isRain(c.code)); mini.clearRect(0, 0, 32, 56); if (di) mini.drawImage(di, Math.round((32 - di.naturalWidth) / 2), 56 - di.naturalHeight);

  try { renderHunt(c, d); } catch (e) { console.warn(e); }
  for (const f of [() => renderHours(d), () => renderTomorrow(d), () => renderSea(c, d), renderDawns]) { try { f(); } catch (e) { console.warn(e); } }
}

function renderHunt(c, d) {
  const h = huntIndex({ W, M, c: { ...c, rainNow: isRain(c.code) }, month: d.getMonth() });
  for (const [l, b] of [['#huntLabel', '#huntBar'], ['#huntLabel2', '#huntBar2']]) { $(l).textContent = h.label; $(b).style.width = h.s + '%'; }
  $('#huntWhy').innerHTML = h.why.map(w => `<div>${w[0].toUpperCase() + w.slice(1)}</div>`).join('');
}
$('#huntToday').onclick = () => show('finds');

function renderHours(d) {
  if (!W?.hourly?.weather_code) return;
  const H = W.hourly, nowH = localIso(d).slice(0, 13);
  const start = H.time.findIndex(t => t.slice(0, 13) === nowH); if (start < 0) return;
  const waveAt = t => { const i = M?.hourly?.time?.indexOf(t) ?? -1; return i >= 0 ? M.hourly.wave_height[i] : null; };
  const out = [];
  for (let i = start; i < Math.min(H.time.length, start + 12); i++) {
    const w = waveAt(H.time[i]);
    out.push(`<div class="h ${i === start ? 'now' : ''}"><div class="hh">${i === start ? 'Сейчас' : H.time[i].slice(11, 16)}</div><div class="hi">${ICON(H.weather_code[i])}</div><div class="ht">${deg(H.temperature_2m[i])}</div><div class="hw">${Math.round(H.wind_speed_10m[i])} м/с${w != null ? ` · ${w.toFixed(1)} м` : ''}</div></div>`);
  }
  $('#hours').innerHTML = out.join('');
}

function renderTomorrow(d) {
  if (!W?.hourly?.weather_code) return;
  const sr = W.daily.sunrise.find(s => s.slice(0, 10) > dayKey(d)); if (!sr) return;
  const i = W.hourly.time.findIndex(t => t.slice(0, 13) === sr.slice(0, 13)); if (i < 0) return;
  const low = W.hourly.cloud_cover_low[i], high = W.hourly.cloud_cover_high[i], all = W.hourly.cloud_cover[i];
  let t, s;
  if (isRain(W.hourly.weather_code[i])) { t = 'Дождливый'; s = 'Утром ожидается дождь.'; }
  else if (low > 70) { t = 'Скорее всего, за облаками'; s = 'Низкая облачность закроет солнце.'; }
  else if (high > 30 && high < 85 && low < 40) { t = 'Может быть огненным 🔥'; s = 'Высокие облака красиво подсвечиваются снизу.'; }
  else if (all < 20) { t = 'Чистый и ясный'; s = 'Солнце встанет прямо из моря.'; }
  else { t = 'Переменная облачность'; s = 'Шансы на красивый рассвет есть.'; }
  $('#tmTitle').textContent = `${sr.slice(11)} · ${t}`;
  $('#tmText').textContent = `${s} ${deg(W.hourly.temperature_2m[i])}, ветер ${Math.round(W.hourly.wind_speed_10m[i])} м/с, ${windName(W.hourly.wind_direction_10m[i])}.`;
}

function renderQuote() {
  const d = now(), i = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5) % QUOTES.length;
  const [txt, who] = QUOTES[i];
  $('#quote').innerHTML = `«${txt}»<figcaption>${who}</figcaption>`;
}

// ---------- «Море» ----------
const cap = s => s[0].toUpperCase() + s.slice(1);
function renderSea(c, d) {
  const rain = (W?.daily?.precipitation_sum || []).slice(0, 4).reduce((a, b) => a + (b || 0), 0);
  const L = seaLife(d.getMonth(), c.water, c.wave, c.dir, c.wind, rain);
  const lvl = v => ['почти нет', 'мало', 'встречаются', 'много', 'очень много'][Math.min(4, Math.floor(v * 4.99))];
  const meter = (name, v) => `<div class="meter"><div class="row"><span>${name}</span><span>${lvl(v)}</span></div><div class="bar"><i style="width:${Math.max(3, Math.round(v * 100))}%"></i></div></div>`;
  $('#seaInfo').innerHTML = `
    <h2>Море сегодня</h2>
    <div class="card">
      <div class="c-label">Медузы у берега</div>
      <div class="c-main">${cap(lvl(L.jf))}</div>
      <div class="bar"><i style="width:${Math.max(3, Math.round(L.jf * 100))}%"></i></div>
      ${L.notes.length ? `<div class="bullets">${L.notes.map(n => `<div>${cap(n)}</div>`).join('')}</div>` : ''}
      <div class="hint">Это оценка, а не наблюдение: статистика по сезону с поправкой на сегодняшние ветер и волну.</div>
    </div>
    <div class="card">
      <div class="c-label">Качество воды</div>
      <div class="c-main">${cap(L.quality)}</div>
      <div class="hint">${cap(L.qn)}. Осадки за 4 дня — ${Math.round(rain)} мм.</div>
    </div>
    <div class="card">
      <div class="c-label">Ветер и волна</div>
      <div class="c-main">${cap(windName(c.dir))}, ${Math.round(c.wind)} м/с — ${beaufort(c.wind)}</div>
      ${srcLine()}
      <div class="hint">Ветер ${windRelation(c.dir)}. Ланжерон смотрит на восток: ветер с востока и юго-востока гонит волну на пляж, западный (с берега) делает воду у пляжа гладкой, а летом угоняет тёплую воду — она резко холодеет.</div>
    </div>
    <div class="card">
      <div class="c-label">По сезону · ${d.toLocaleDateString('ru-RU', { month: 'long' })}</div>
      ${meter('Аурелия — прозрачная, не жжётся', L.aurelia)}
      ${meter('Корнерот — крупная, жжётся', L.rhizo)}
      ${meter('Цветение воды', L.bloom)}
      <div class="hint">Многолетняя статистика по Одессе: аурелия — весной и в начале лета, корнерот — в июле–сентябре, цветение — в жару и штиль, когда вода теплее +23°.</div>
    </div>`;
}

// Откуда цифры: сколько прогнозов сошлось и насколько они расходятся
function srcLine() {
  const S = W?.sources, MS = M?.sources; if (!S?.weather?.length) return '';
  const w = S.wind, r = v => Math.round(v);
  const agree = w && w[1] - w[0] <= 2;
  let t = `Сводка ${S.weather.length} прогнозов из ${S.total}`;
  if (w) t += agree ? ` — сходятся (${r(w[0])}–${r(w[1])} м/с)` : ` — расходятся: от ${r(w[0])} до ${r(w[1])} м/с, взята середина`;
  if (MS?.wave?.length) t += `. Волна — по ${MS.wave.length} моделям`;
  const best = Object.entries(S.weights || {}).sort((a, b) => b[1] - a[1])[0];
  if (best) t += `. Сейчас точнее всех — ${SOURCE_NAMES[best[0]]}`;
  return `<div class="hint src">${t}.</div>`;
}

// ---------- «Рассветы» ----------
const dawns = () => JSON.parse(localStorage.getItem('dawns') || '[]');
function streak(list) {
  const set = new Set(list), d = new Date(); let n = 0;
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function renderDawns() {
  const L = dawns(), today = L.includes(dayKey());
  const b = $('#btnDawn');
  b.textContent = today ? `Рассвет №${L.length} отмечен ✓` : 'Я на море ☕';
  b.classList.toggle('done', today);
  const m = JSON.parse(localStorage.getItem('dawnMeta') || '{}');
  $('#dawnStats').innerHTML = `
    <div class="tile"><div class="t-label">Рассветов</div><div class="t-val">${L.length}</div><div class="t-note">всего на море</div></div>
    <div class="tile"><div class="t-label">Подряд</div><div class="t-val">${streak(L)}<small> дн.</small></div><div class="t-note">не пропуская</div></div>
    <div class="tile"><div class="t-label">Самый холодный</div><div class="t-val">${m.coldest != null ? deg(m.coldest) : '—'}</div></div>
    <div class="tile"><div class="t-label">Самый ветреный</div><div class="t-val">${m.windiest != null ? Math.round(m.windiest) + '<small> м/с</small>' : '—'}</div></div>`;
  const cells = [], d = new Date(); d.setDate(d.getDate() - 34);
  for (let i = 0; i < 35; i++) { const k = dayKey(d); cells.push(`<i class="${L.includes(k) ? 'y' : ''} ${k === dayKey() ? 't' : ''}">${d.getDate()}</i>`); d.setDate(d.getDate() + 1); }
  $('#cal').innerHTML = cells.join('');
}
$('#btnDawn').onclick = () => {
  const L = dawns(), k = dayKey();
  if (L.includes(k)) { show('dawns'); return; }
  L.push(k); localStorage.setItem('dawns', JSON.stringify(L));
  const c = cur(), m = JSON.parse(localStorage.getItem('dawnMeta') || '{}');
  if (c.temp != null && (m.coldest == null || c.temp < m.coldest)) m.coldest = c.temp;
  if (m.windiest == null || c.wind > m.windiest) m.windiest = c.wind;
  localStorage.setItem('dawnMeta', JSON.stringify(m));
  toast(`Рассвет №${L.length} ☕`, `${streak(L)} дн. подряд. Сфотографируй море — фото попадёт в дневник.`);
  renderDawns();
};

// ---------- фотодневник ----------
const db = new Promise((res, rej) => { const r = indexedDB.open('more', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = rej; });
async function tx(mode, fn) { const d = await db; return new Promise((res, rej) => { const t = d.transaction('photos', mode); const r = fn(t.objectStore('photos')); t.oncomplete = () => res(r?.result); t.onerror = rej; }); }
async function shrink(file) {
  const img = await createImageBitmap(file), s = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .85));
}
$('#photoIn').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const blob = await shrink(f), c = cur();
  await tx('readwrite', s => s.put({ id: Date.now(), day: dayKey(), blob, meta: `${deg(c.temp)} · вода ${deg(c.water)} · ${seaState(c.wave)}` }));
  e.target.value = ''; renderDiary(); toast('Фото сохранено', 'Оно хранится только на этом телефоне');
};
async function renderDiary() {
  const all = ((await tx('readonly', s => s.getAll())) || []).sort((a, b) => b.id - a.id);
  $('#diary').innerHTML = all.map(p => `<figure><img src="${URL.createObjectURL(p.blob)}" alt=""><figcaption>${new Date(p.id).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · ${p.meta}</figcaption></figure>`).join('')
    || '<div class="empty">Здесь будут твои рассветы.<br>Одно фото в день — и через год целый альбом моря.</div>';
}

// ---------- звук прибоя ----------
const SOUND_ON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const SOUND_OFF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6"/></svg>';
let audio = null;
// Прибой: белый шум → полосовой фильтр. Каждая волна — «накат» (нарастание + шипение) с периодом реальной волны.
function startSound() {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC(), len = ac.sampleRate * 3, buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const ch = buf.getChannelData(c); let p = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; p = .97 * p + .03 * w; ch[i] = w * .5 + p * 2.2; } }
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const bp = ac.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 1200; bp.Q.value = .5;
  const hs = ac.createBiquadFilter(); hs.type = 'highpass'; hs.frequency.value = 180;
  const g = ac.createGain(); g.gain.value = .0001;
  const master = ac.createGain(); master.gain.value = .9;
  src.connect(hs).connect(bp).connect(g).connect(master).connect(ac.destination); src.start();
  audio = { ac, g, lp: bp };
}
const soundIcon = () => $('#btnSound').innerHTML = audio?.ac.state === 'running' ? SOUND_ON : SOUND_OFF;
$('#btnSound').onclick = async e => {
  e.stopPropagation();
  if (!audio) startSound();
  else if (audio.ac.state === 'running') await audio.ac.suspend();
  else await audio.ac.resume();
  localStorage.setItem('sound', audio.ac.state === 'running' ? '1' : '0'); soundIcon();
  if (audio.ac.state === 'running') toast('Шум моря включён 🌊', 'Проверь, что громкость на телефоне не на нуле');
};
function soundTick(t) {
  if (!audio || audio.ac.state !== 'running') return; const S = scene.state;
  const per = Math.max(S.period, 4), ph = (t % per) / per;
  // накат: быстрый подъём, медленное шипение отката
  const env = ph < .25 ? ph / .25 : Math.pow(1 - (ph - .25) / .75, 1.6);
  const vol = .06 + Math.min(S.wave, 3) * .22 + Math.min(S.windMs, 15) * .008;   // в штиль море еле слышно
  const now = audio.ac.currentTime;
  audio.g.gain.setTargetAtTime(vol * (.25 + .75 * env), now, .08);
  audio.lp.frequency.setTargetAtTime(700 + env * 2600 + S.wave * 500, now, .08);
}

// ---------- пасхалки ----------
scene.onTap = tag => {
  if (tag === 'dad') { swimMode = !swimMode; render(); toast(swimMode ? 'Морж-режим 🥶' : 'Оделся обратно', swimMode ? `Вода ${deg(cur().water)}` : ''); }
  if (tag === 'coffee') toast('Coffee & Hot Dog', 'Американо, как обычно? ☕');
  if (tag === 'lighthouse') toast('Воронцовский маяк', 'Светит кораблям с 1862 года');
  if (tag === 'gull') toast('Кья-кья! 🐦');
};

let toastT;
function toast(title, sub = '') { const t = $('#toast'); t.innerHTML = title + (sub ? `<small>${sub}</small>` : ''); t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3200); }

// ---------- навигация ----------
function show(name) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.s === name));
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + name));
  $('#btnDawn').classList.toggle('hidden', name === 'finds');
  scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => show(b.dataset.s));

// ---------- приветствие раз в день ----------
function greet() {
  const k = dayKey(); if (localStorage.getItem('greeted') === k) return;
  localStorage.setItem('greeted', k);
  const h = now().getHours();
  setTimeout(() => toast(h < 11 ? 'Доброе утро, пап ☀️' : h < 18 ? 'Привет, пап 👋' : 'Добрый вечер, пап 🌙', 'Глянь, какое сегодня море'), 1200);
}

// ---------- PWA и утреннее уведомление ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(async reg => {
  try {
    if ('periodicSync' in reg && (await navigator.permissions.query({ name: 'periodic-background-sync' })).state === 'granted')
      await reg.periodicSync.register('morning', { minInterval: 60 * 60 * 1000 });
  } catch (e) { }
});
document.addEventListener('click', function once() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  if (localStorage.getItem('sound') === '1' && !audio) { startSound(); soundIcon(); }
  document.removeEventListener('click', once);
});

// ---------- цикл ----------
let last = performance.now(), uiT = 0, visible = true;
new IntersectionObserver(e => visible = e[0].isIntersecting).observe($('#scene'));
function loop(ts) {
  const dt = Math.min(.1, (ts - last) / 1000); last = ts;
  if (visible) scene.frame(dt);
  soundTick(ts / 1000);
  if ((uiT += dt) > 30) { uiT = 0; render(); }
  requestAnimationFrame(loop);
}
try { const c = JSON.parse(localStorage.getItem('last2')); if (c) { W = c.W; M = c.M; } } catch (e) { }
document.querySelectorAll('.js-export').forEach(b => b.onclick = async () => {
  b.disabled = true; b.textContent = 'Готовлю…';
  try { const r = await exportAll(); if (r) toast('Копия готова 💾', r); } catch (e) { toast('Не получилось сохранить', e.message); }
  b.disabled = false; b.textContent = 'Сохранить копию';
});
document.querySelectorAll('.js-import').forEach(i => i.onchange = async () => {
  const f = i.files[0]; i.value = ''; if (!f) return;
  try { const r = await importAll(f); renderDawns(); renderDiary(); renderFinds(); toast('Копия восстановлена ✓', r); }
  catch (e) { toast('Не получилось восстановить', e.message); }
});
initFinds({ cur, dayKey, deg, toast: (a, b) => toast(a, b) });
soundIcon(); render(); renderQuote(); renderDiary(); greet();
requestAnimationFrame(loop);
load(); setInterval(load, 10 * 60 * 1000);
