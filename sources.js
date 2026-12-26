// Несколько бесплатных источников погоды и волны + автоматический выбор между ними.
// Каждый источник приводится к почасовому ряду по киевскому времени ("YYYY-MM-DDTHH:00").
// Итог — взвешенная медиана: один «сломанный» прогноз не может утянуть результат.
// Вес источника считается сам: насколько он в среднем расходится с остальными (хранится в localStorage).

const TZ = 'Europe/Kyiv';
const keyOf = d => d.toLocaleDateString('sv-SE', { timeZone: TZ }) + 'T' +
  d.toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ }) + ':00';
const T = ms => AbortSignal.timeout(ms);

export const SOURCE_NAMES = {
  ecmwf: 'ECMWF (Европа)', icon: 'ICON (Германия)', gfs: 'GFS (США)', arpege: 'Météo-France',
  ukmo: 'UK Met Office', gem: 'GEM (Канада)', metno: 'MET Norway', wttr: 'WorldWeather (wttr.in)',
  wam: 'ECMWF WAM', mfwave: 'Météo-France Wave', gfswave: 'NOAA WaveWatch',
};

// ---------- погода ----------
const OM_MODELS = { ecmwf: 'ecmwf_ifs025', icon: 'icon_seamless', gfs: 'gfs_seamless', arpege: 'meteofrance_seamless', ukmo: 'ukmo_seamless', gem: 'gem_seamless' };
const VARS = ['temperature_2m', 'apparent_temperature', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'cloud_cover', 'weather_code'];

async function openMeteoModels(lat, lon) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${VARS.join(',')}` +
    `&models=${Object.values(OM_MODELS).join(',')}&past_days=1&forecast_days=2&wind_speed_unit=ms&timezone=${encodeURIComponent(TZ)}`;
  const d = await (await fetch(u, { signal: T(12000) })).json();
  const out = [];
  for (const [id, m] of Object.entries(OM_MODELS)) {
    const h = { time: d.hourly.time };
    for (const v of VARS) h[v] = d.hourly[`${v}_${m}`];
    if (h.wind_speed_10m?.some(x => x != null)) out.push({ id, h });
  }
  return out;
}

// MET Norway: symbol_code → код WMO, как у Open-Meteo
const SYM = s => /thunder/.test(s) ? 95 : /snow/.test(s) ? 73 : /sleet/.test(s) ? 66 : /heavyrain/.test(s) ? 65 :
  /lightrain/.test(s) ? 61 : /rain/.test(s) ? 63 : /fog/.test(s) ? 45 : /cloudy/.test(s) && !/partly/.test(s) ? 3 :
  /partly/.test(s) ? 2 : /fair/.test(s) ? 1 : /clearsky/.test(s) ? 0 : null;
async function metno(lat, lon) {
  const d = await (await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { signal: T(12000) })).json();
  const h = { time: [] }; VARS.forEach(v => h[v] = []);
  for (const s of d.properties.timeseries) {
    const i = s.data.instant.details, n = s.data.next_1_hours || s.data.next_6_hours;
    h.time.push(keyOf(new Date(s.time)));
    h.temperature_2m.push(i.air_temperature); h.apparent_temperature.push(null);
    h.wind_speed_10m.push(i.wind_speed); h.wind_direction_10m.push(i.wind_from_direction);
    h.wind_gusts_10m.push(i.wind_speed_of_gust ?? null); h.cloud_cover.push(i.cloud_area_fraction);
    h.weather_code.push(n ? SYM(n.summary.symbol_code) : null);
  }
  return [{ id: 'metno', h }];
}

// wttr.in (WorldWeatherOnline): шаг 3 часа, местное время
const WWO = c => c == 113 ? 0 : c == 116 ? 2 : c == 119 || c == 122 ? 3 : c == 143 || c == 248 || c == 260 ? 45 :
  [200, 386, 389, 392, 395].includes(+c) ? 95 : [179, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371].includes(+c) ? 73 :
  [302, 305, 308, 356, 359].includes(+c) ? 65 : [263, 266, 293, 296, 353].includes(+c) ? 61 : [176, 299].includes(+c) ? 63 : null;
async function wttr() {
  const d = await (await fetch('https://wttr.in/Odesa?format=j1', { signal: T(12000) })).json();
  const h = { time: [] }; VARS.forEach(v => h[v] = []);
  for (const day of d.weather) for (const x of day.hourly) {
    h.time.push(`${day.date}T${String(Math.floor(x.time / 100)).padStart(2, '0')}:00`);
    h.temperature_2m.push(+x.tempC); h.apparent_temperature.push(+x.FeelsLikeC);
    h.wind_speed_10m.push(+x.windspeedKmph / 3.6); h.wind_direction_10m.push(+x.winddirDegree);
    h.wind_gusts_10m.push(+x.WindGustKmph / 3.6); h.cloud_cover.push(+x.cloudcover); h.weather_code.push(WWO(x.weatherCode));
  }
  return [{ id: 'wttr', h }];
}

// ---------- волна ----------
const WAVE_MODELS = { wam: 'ecmwf_wam025', mfwave: 'meteofrance_wave', gfswave: 'ncep_gfswave025' };
async function waveModels() {
  const u = `https://marine-api.open-meteo.com/v1/marine?latitude=46.47&longitude=30.78&hourly=wave_height,wave_period` +
    `&models=${Object.values(WAVE_MODELS).join(',')}&past_days=2&forecast_days=2&timezone=${encodeURIComponent(TZ)}`;
  const d = await (await fetch(u, { signal: T(12000) })).json();
  return Object.entries(WAVE_MODELS).map(([id, m]) => ({ id, h: { time: d.hourly.time, wave_height: d.hourly[`wave_height_${m}`], wave_period: d.hourly[`wave_period_${m}`] } }))
    .filter(s => s.h.wave_height?.some(x => x != null));
}

// ---------- объединение ----------
const SKILL = 'srcSkill';
const loadSkill = () => { try { return JSON.parse(localStorage.getItem(SKILL) || '{}'); } catch { return {}; } };
const weightOf = (sk, id) => 1 / (0.6 + (sk[id] ?? 1));

function wMedian(pairs) { // [[value, weight]]
  pairs = pairs.filter(p => p[0] != null && isFinite(p[0])).sort((a, b) => a[0] - b[0]);
  if (!pairs.length) return null;
  const tot = pairs.reduce((s, p) => s + p[1], 0); let acc = 0;
  for (const p of pairs) { acc += p[1]; if (acc >= tot / 2) return p[0]; }
  return pairs.at(-1)[0];
}
function wDir(pairs) { // [[deg, weight*speed]]
  let x = 0, y = 0; for (const [d, w] of pairs) if (d != null) { x += Math.sin(d * Math.PI / 180) * w; y += Math.cos(d * Math.PI / 180) * w; }
  return x || y ? (Math.atan2(x, y) * 180 / Math.PI + 360) % 360 : null;
}
function wMode(pairs) { // погода: «осадки» побеждают, если за них больше половины веса
  const m = {}; for (const [c, w] of pairs) if (c != null) m[c] = (m[c] || 0) + w;
  return Object.keys(m).length ? +Object.entries(m).sort((a, b) => b[1] - a[1])[0][0] : null;
}

// Сводит источники в один почасовой ряд на сетке base.time.
function blend(base, srcs, vars, sk) {
  const idx = srcs.map(s => new Map(s.h.time.map((t, i) => [t, i])));
  const out = {}, spread = {};
  for (const v of vars) { out[v] = []; spread[v] = []; }
  base.time.forEach((t, k) => {
    for (const v of vars) {
      const pairs = [];
      srcs.forEach((s, j) => { const i = idx[j].get(t); if (i != null && s.h[v]?.[i] != null) pairs.push([s.h[v][i], weightOf(sk, s.id), s]); });
      if (!pairs.length) { out[v][k] = base[v]?.[k] ?? null; spread[v][k] = null; continue; }
      if (v === 'wind_direction_10m') out[v][k] = wDir(pairs.map(([d, w, s]) => [d, w * (s.h.wind_speed_10m?.[idx[srcs.indexOf(s)].get(t)] ?? 1)]));
      else if (v === 'weather_code') out[v][k] = wMode(pairs);
      else out[v][k] = wMedian(pairs);
      const vals = pairs.map(p => p[0]); spread[v][k] = [Math.min(...vals), Math.max(...vals), pairs.length];
    }
  });
  return { out, spread };
}

// Самооценка: на текущем часе каждый источник сравнивается с медианой остальных (без него самого).
// Ошибка копится плавно; тот, кто стабильно врёт, получает меньший вес.
function learn(srcs, t, scale) {
  const sk = loadSkill();
  srcs.forEach(s => {
    let e = 0, n = 0;
    for (const [v, k] of Object.entries(scale)) {
      const i = s.h.time.indexOf(t); if (i < 0 || s.h[v]?.[i] == null) continue;
      const others = srcs.filter(o => o !== s).map(o => { const j = o.h.time.indexOf(t); return j < 0 ? null : o.h[v]?.[j]; }).filter(x => x != null);
      if (others.length < 2) continue;
      const m = wMedian(others.map(x => [x, 1])); e += Math.abs(s.h[v][i] - m) / k; n++;
    }
    if (n) sk[s.id] = +(0.8 * (sk[s.id] ?? 1) + 0.2 * (e / n)).toFixed(3);
  });
  try { localStorage.setItem(SKILL, JSON.stringify(sk)); } catch { }
  return sk;
}

const settle = async fns => (await Promise.allSettled(fns.map(f => f()))).flatMap(r => r.status === 'fulfilled' ? r.value : []);

// base — ответ Open-Meteo best_match (у него есть поля, которых нет у других: облака по ярусам, вероятность осадков, восход).
export async function blendWeather(base, lat, lon) {
  const srcs = await settle([() => openMeteoModels(lat, lon), () => metno(lat, lon), wttr]);
  const now = keyOf(new Date());
  const used = srcs.filter(s => s.h.time.includes(now));
  if (used.length < 2) return { ...base, sources: { weather: used.map(s => s.id), total: 8 } };
  const sk = learn(used, now, { wind_speed_10m: 2, temperature_2m: 2, cloud_cover: 40 });
  const VB = ['temperature_2m', 'apparent_temperature', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'cloud_cover', 'weather_code'];
  const { out, spread } = blend(base.hourly, used, VB, sk);
  const hourly = { ...base.hourly, ...out };
  const k = base.hourly.time.indexOf(now);
  const current = { ...base.current };
  if (k >= 0) {
    // «сейчас» = смесь: текущее значение best_match и консенсус часа; ветер и погода — по консенсусу
    for (const v of VB) if (out[v][k] != null) current[v] = v === 'temperature_2m' || v === 'apparent_temperature'
      ? (base.current[v] != null ? (base.current[v] + out[v][k]) / 2 : out[v][k]) : out[v][k];
  }
  const sp = v => k >= 0 ? spread[v][k] : null;
  return {
    ...base, hourly, current,
    sources: {
      weather: used.map(s => s.id), total: 8,
      weights: Object.fromEntries(used.map(s => [s.id, +weightOf(sk, s.id).toFixed(2)])),
      wind: sp('wind_speed_10m'), temp: sp('temperature_2m'),
    },
  };
}

export async function blendMarine(base) {
  const srcs = await settle([waveModels]);
  const now = keyOf(new Date());
  const used = srcs.filter(s => s.h.time.includes(now));
  if (!used.length || !base?.hourly) return { ...base, sources: { wave: [] } };
  const { out, spread } = blend(base.hourly, used, ['wave_height'], loadSkill());
  const k = base.hourly.time.indexOf(now);
  const current = { ...base.current };
  if (k >= 0 && out.wave_height[k] != null) current.wave_height = out.wave_height[k];
  return { ...base, hourly: { ...base.hourly, wave_height: out.wave_height }, current, sources: { wave: used.map(s => s.id), spread: k >= 0 ? spread.wave_height[k] : null } };
}
