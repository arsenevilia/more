// Данные: погода, море, тревоги, солнце. Ланжерон, Одесса.
import { blendWeather, blendMarine } from './sources.js';
export const LAT = 46.4747, LON = 30.7655;

export async function getWeather() {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
    `&current=temperature_2m,apparent_temperature,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,relative_humidity_2m,visibility` +
    `&hourly=cloud_cover,temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,weather_code,precipitation_probability,cloud_cover_low,cloud_cover_high` +
    `&daily=sunrise,sunset,precipitation_sum&past_days=3&forecast_days=2&wind_speed_unit=ms&timezone=Europe%2FKyiv`;
  const r = await fetch(u); if (!r.ok) throw new Error('weather');
  const base = await r.json();
  try { return await blendWeather(base, LAT, LON); } catch (e) { console.warn('blend', e); return base; }
}

export async function getMarine() {
  const u = `https://marine-api.open-meteo.com/v1/marine?latitude=46.47&longitude=30.78` +
    `&current=wave_height,wave_direction,wave_period,sea_surface_temperature,wind_wave_height&hourly=wave_height&forecast_days=2&past_days=2` +
    `&timezone=Europe%2FKyiv`;
  const r = await fetch(u); if (!r.ok) throw new Error('marine');
  const base = await r.json();
  try { return await blendMarine(base); } catch (e) { console.warn('blend', e); return base; }
}

// Тревога. У публичных API тревог нет CORS, поэтому основной источник — наш ретранслятор:
// GitHub Actions каждые ~5 минут кладёт alerts.json в ветку "alerts" (см. .github/workflows/alerts.yml).
// Читаем через GitHub API (у него есть CORS и нет кэша CDN). Данные старше 40 минут не считаем надёжными.
const REPO = 'arsenevilia/more';
export async function getAlert() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/contents/alerts.json?ref=alerts&t=${Date.now()}`,
      { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json' } });
    if (r.ok) {
      const d = await r.json();
      if (Date.now() - new Date(d.updated).getTime() < 40 * 60e3) return !!d.alert;
    }
  } catch (e) { /* запасной путь ниже */ }
  try {
    const r = await fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent('https://ubilling.net.ua/aerialalerts/'), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const st = (await r.json()).states?.['Одеська область'];
    if (st) return !!st.alertnow;
  } catch (e) { }
  return null; // неизвестно — плашку не показываем
}

// --- Солнце и луна (упрощённый SunCalc) ---
const rad = Math.PI / 180, dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, e = rad * 23.4397;
const toDays = d => d.valueOf() / dayMs - 0.5 + J1970 - J2000;
const decl = (l, b) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
function sunCoords(d) {
  const M = rad * (357.5291 + 0.98560028 * d);
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + rad * 102.9372 + Math.PI;
  return { dec: decl(L, 0), ra: ra(L, 0) };
}
function pos(date, c) {
  const d = toDays(date), lw = rad * -LON, phi = rad * LAT;
  const H = rad * (280.16 + 360.9856235 * d) - lw - c.ra;
  const alt = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi)) + Math.PI; // от севера по часовой
  return { alt, az };
}
export const sunPos = date => pos(date, sunCoords(toDays(date)));
export function moonPos(date) {
  const d = toDays(date);
  const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.22935 * d);
  const l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F);
  const p = pos(date, { dec: decl(l, b), ra: ra(l, b) });
  const sd = toDays(date), sM = rad * (357.5291 + 0.98560028 * sd);
  const phase = ((L - (sM + rad * 102.9372 + Math.PI + rad * 1.9148 * Math.sin(sM))) / (2 * Math.PI)) % 1;
  return { ...p, phase: (phase + 1) % 1 };
}

// --- Человеческие описания ---
const DIRS = ['северный', 'северо-восточный', 'восточный', 'юго-восточный', 'южный', 'юго-западный', 'западный', 'северо-западный'];
const ARR = ['↓', '↙', '←', '↖', '↑', '↗', '→', '↘'];
export const windName = deg => DIRS[Math.round(deg / 45) % 8];
export const windArrow = deg => ARR[Math.round(deg / 45) % 8];
// Ланжерон смотрит на восток/юго-восток: ветер с моря (СВ–Ю) нагоняет волну, с суши (З–СЗ) сглаживает её у берега.
export function windRelation(deg) {
  if (deg >= 30 && deg <= 190) return 'с моря — нагоняет волну к берегу';
  if (deg >= 225 && deg <= 340) return 'с берега — у пляжа тише, вода остывает (сгон)';
  return 'вдоль берега';
}
export function beaufort(ms) {
  const t = [[0.3, 'штиль'], [1.6, 'тихий'], [3.4, 'лёгкий'], [5.5, 'слабый'], [8, 'умеренный'], [10.8, 'свежий'], [13.9, 'сильный'], [17.2, 'крепкий'], [20.8, 'очень крепкий'], [24.5, 'шторм'], [99, 'сильный шторм']];
  return t.find(x => ms < x[0])[1];
}
export function seaState(h) {
  if (h < 0.1) return 'зеркало'; if (h < 0.5) return 'лёгкая рябь'; if (h < 1.25) return 'волна';
  if (h < 2.5) return 'бурно'; return 'шторм';
}
const WMO = { 0: 'ясно', 1: 'почти ясно', 2: 'переменная облачность', 3: 'пасмурно', 45: 'туман', 48: 'изморозь', 51: 'морось', 53: 'морось', 55: 'сильная морось', 56: 'ледяная морось', 57: 'ледяная морось', 61: 'небольшой дождь', 63: 'дождь', 65: 'ливень', 66: 'ледяной дождь', 67: 'ледяной дождь', 71: 'небольшой снег', 73: 'снег', 75: 'сильный снег', 77: 'снежная крупа', 80: 'ливень', 81: 'ливень', 82: 'сильный ливень', 85: 'снегопад', 86: 'снегопад', 95: 'гроза', 96: 'гроза с градом', 99: 'гроза с градом' };
export const wmoText = c => WMO[c] || '—';
export const isRain = c => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
export const isSnow = c => (c >= 71 && c <= 77) || c === 85 || c === 86;
export const isFog = c => c === 45 || c === 48;

// --- Медузы, цветение, качество воды: многолетняя статистика + текущие факторы ---
export function seaLife(month, water, wave, windDeg, windMs, rain3d) {
  const m = month; // 0..11
  const aurelia = [0, 0, .1, .3, .7, .8, .5, .3, .3, .4, .3, .1][m];      // аурелия: весна–начало лета, второй пик осенью
  const rhizo = [0, 0, 0, 0, 0, .1, .6, .9, .7, .3, .05, 0][m];          // корнерот: июль–сентябрь, пик в августе
  const bloom = [0, 0, 0, .1, .2, .5, .8, .8, .4, .1, 0, 0][m];           // цветение: тёплая вода, штиль
  let jf = Math.max(aurelia, rhizo), notes = [];
  if (wave > 1.2) { jf *= .4; notes.push('шторм разбивает медуз и выносит их на берег — в воде меньше, на песке больше'); }
  if (windDeg >= 30 && windDeg <= 190 && windMs > 5) { jf = Math.min(1, jf * 1.4); notes.push('ветер с моря сгоняет медуз к пляжу'); }
  if (windDeg >= 225 && windDeg <= 340 && windMs > 5) { jf *= .6; notes.push('ветер с берега относит медуз от пляжа'); }
  let bl = bloom;
  if (water != null && water > 23) bl = Math.min(1, bl + .25);
  if (wave > .8 || windMs > 7) bl *= .5;
  let quality = 'хорошая', qn = 'после сухих дней вода обычно чистая';
  if (rain3d > 15) { quality = 'хуже обычного'; qn = 'после сильных дождей ливнёвки сбрасывают воду в море — пару дней лучше не нырять с головой'; }
  else if (rain3d > 5) { quality = 'средняя'; qn = 'были дожди — у ливнёвок может быть мутно'; }
  if (wave > 1.2) qn += '; волна поднимает песок — вода мутная';
  if (windDeg >= 225 && windDeg <= 340 && windMs > 7 && m >= 5 && m <= 8) notes.push('летний сгон: западный ветер гонит тёплую воду от берега, возможен резкий «апвеллинг» — вода холоднее на 5–10°');
  return { aurelia, rhizo, jf, bloom: bl, quality, qn, notes };
}
