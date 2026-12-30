// Сцена собирается из слоёв по реальным данным, а не берётся готовой картинкой:
// небо (высота солнца, облачность) → солнце/луна/звёзды → облака (сколько и куда летят) → порт на горизонте
// → море (волна, период, ветер и его направление; в штиль — зеркало) → берег, пирсы, киоск (fg/*.png)
// → свет времени суток, туман, дождь/снег, молнии.
import { drawDad, CUP } from './dad.js';

const N = 360;                       // внутреннее разрешение картины (N×N «пикселей»)
const HZ = 164;                      // линия горизонта
const SHORE = 256;                   // кромка пляжа
const SEA_H = SHORE + 1 - HZ;
const CAM_AZ = 100;                  // камера смотрит на восток (азимут центра кадра)
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, wrap) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const x0 = wrap ? ((xi % wrap) + wrap) % wrap : xi, x1 = wrap ? (x0 + 1) % wrap : xi + 1;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(x0, yi), hash(x1, yi), u), lerp(hash(x0, yi + 1), hash(x1, yi + 1), u), v);
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx = (c, read) => c.getContext('2d', read ? { willReadFrequently: true } : undefined);

// Цвета ясного неба по высоте солнца (градусы): [alt, зенит, середина, у горизонта]
const SKY = [
  [-18, [13, 17, 34], [19, 26, 50], [30, 39, 68]],
  [-9, [22, 30, 62], [42, 52, 94], [78, 76, 118]],
  [-4, [61, 70, 124], [134, 106, 150], [236, 134, 110]],
  [0, [106, 116, 166], [224, 138, 134], [255, 176, 106]],
  [5, [114, 146, 190], [222, 180, 166], [255, 207, 140]],
  [12, [90, 134, 184], [156, 188, 214], [232, 214, 192]],
  [30, [70, 122, 186], [122, 166, 210], [190, 212, 228]],
];
function skyColors(alt) {
  let i = 0; while (i < SKY.length - 2 && alt > SKY[i + 1][0]) i++;
  const a = SKY[i], b = SKY[i + 1], k = clamp((alt - a[0]) / (b[0] - a[0]));
  return [mix(a[1], b[1], k), mix(a[2], b[2], k), mix(a[3], b[3], k)];
}
const heaviness = code => [65, 67, 75, 82, 86, 95, 96, 99].includes(code) ? 1 : [63, 66, 73, 81, 85, 55].includes(code) ? .6 : .3;

export class Scene {
  constructor(el) {
    this.canvas = el;
    this.g = el.getContext('2d');
    this.buf = canvas(N, N); this.b = ctx(this.buf);
    this.sky = canvas(N, HZ); this.s = ctx(this.sky, true);
    this.sea = canvas(N, SEA_H); this.se = ctx(this.sea);
    this.seaData = this.se.createImageData(N, SEA_H);
    this.tmp = canvas(N, N); this.tc = ctx(this.tmp);
    this.clouds = canvas(N * 2, HZ); this.cl = ctx(this.clouds); this.cloudKey = '';
    this.farL = canvas(N, N); this.fgL = canvas(N, N); this.fgKey = '';
    this.imgs = {};
    for (const k of ['day', 'night', 'snow']) { const i = new Image(); i.src = `fg/${k}.png`; this.imgs[k] = i; }
    this.field = this.makeCloudField();
    this.state = { sunAlt: .3, sunAz: 2, moonAlt: -1, moonAz: 0, moonPhase: .5, cloud: 30, wave: .4, period: 5, windMs: 3, windDeg: 90, code: 1, vis: 20000, rain: false, snow: false, fog: false, snowy: false, outfit: 'tshirt', feels: 10 };
    this.eased = null;
    this.t = 0; this.acc = 1; this.flash = 0; this.drift = 0; this.waveT = 0; this.rippleT = 0;
    this.ships = [{ x: .1, s: .006, len: 9, h: 3, c: '#2b2f36' }, { x: .7, s: -.004, len: 6, h: 2, c: '#3a3f47' }, { x: .45, s: .009, h: 4, c: '#e9e4da', sail: true }];
    this.gulls = Array.from({ length: 5 }, () => ({ x: Math.random(), y: .1 + Math.random() * .25, s: .01 + Math.random() * .02, o: Math.random() * 6 }));
    this.drops = Array.from({ length: 420 }, () => ({ x: Math.random() * N, y: Math.random() * N, v: .7 + Math.random() * .6 }));
    this.stars = Array.from({ length: 140 }, (_, i) => ({ x: Math.floor(hash(i, 1) * N), y: Math.floor(hash(i, 2) * (HZ - 20)), o: hash(i, 3) * 6 }));
    this.resize(); addEventListener('resize', () => this.resize());
    el.addEventListener('click', e => this.tap(e));
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const ar = (r.width || 1) / (r.height || 1);          // «cover»: квадрат N×N обрезается под форму блока
    this.vw = ar >= 1 ? N : Math.round(N * ar);
    this.vh = ar >= 1 ? Math.round(N / ar) : N;
    this.ox = Math.round((N - this.vw) * .4);             // чуть левее центра: папа и пирс в кадре
    this.oy = Math.round((N - this.vh) * .55);
    this.canvas.width = this.vw; this.canvas.height = this.vh;
    this.acc = 1;
  }

  apply(s) { for (const [k, v] of Object.entries(s)) if (v != null && !Number.isNaN(v)) this.state[k] = v; }

  tap(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * this.vw + this.ox, y = (e.clientY - r.top) / r.height * this.vh + this.oy;
    const hit = (x0, y0, x1, y1) => x >= x0 * N && x <= x1 * N && y >= y0 * N && y <= y1 * N;
    let tag = null;
    if (this.dadBox && x >= this.dadBox[0] && x <= this.dadBox[2] && y >= this.dadBox[1] && y <= this.dadBox[3]) tag = 'dad';
    else if (hit(.76, .6, 1, .97)) tag = 'coffee';
    else if (hit(.23, .38, .3, .47)) tag = 'lighthouse';
    else if (y < HZ) tag = 'gull';
    if (tag && this.onTap) this.onTap(tag);
  }

  // Плавные переходы: числа тянутся к новым значениям, а не прыгают
  ease(dt) {
    const S = this.state, rain = S.rain ? heaviness(S.code) : 0, snow = S.snow ? heaviness(S.code) : 0;
    const vis = S.fog ? Math.min(S.vis, 900) : S.vis;
    const goal = {
      alt: S.sunAlt * 180 / Math.PI, cloud: clamp(S.cloud / 100), wind: Math.max(0, S.windMs), wave: Math.max(0, S.wave),
      period: clamp(S.period || 4, 2.5, 10), rain, snow, haze: S.fog ? clamp(1.05 - vis / 3000, .7, .95) : clamp((12000 - vis) / 12000) * .6,
      storm: S.code >= 95 ? 1 : 0, snowy: S.snowy || S.snow ? 1 : 0,
    };
    if (!this.eased) this.eased = { ...goal };
    const k = Math.min(1, dt * 1.2);
    for (const key in goal) this.eased[key] += (goal[key] - this.eased[key]) * k;
    return this.eased;
  }

  // Всё, что зависит от света и погоды: палитра кадра
  look(E) {
    const day = smooth(-9, 6, E.alt);
    const gloom = clamp(smooth(.35, 1, E.cloud) * .85 + (E.rain + E.snow) * .5 + E.storm * .4);
    const dark = clamp((E.cloud - .5) * E.rain * 1.2 + E.storm * .5 + E.rain * .25);
    let [zen, midc, hor] = skyColors(E.alt);
    const grey = mix(mix([26, 30, 44], [176, 183, 190], day), mix([16, 18, 28], [84, 92, 106], day), dark);
    zen = mix(zen, mix(grey, [0, 0, 0], .18), gloom); midc = mix(midc, grey, gloom); hor = mix(hor, mix(grey, [255, 255, 255], .12 * day), gloom * .9);
    const warm = smooth(-7, 0, E.alt) * (1 - smooth(2, 12, E.alt)) * (1 - gloom);
    return { day, gloom, dark, warm, zen, mid: midc, hor, dim: 1 - day };
  }

  makeCloudField() {
    const w = N * 2, f = new Float32Array(w * HZ);
    for (let y = 0; y < HZ; y++) {
      const persp = 1 + Math.pow(y / HZ, 2) * 2.2;          // у горизонта облака мельче и площе
      for (let x = 0; x < w; x++) {
        let v = 0, amp = .55, fx = 6, fy = y * persp / 46;
        for (let o = 0; o < 5; o++) { v += noise(x / w * fx, fy, fx) * amp; fx *= 2; fy *= 2.1; amp *= .5; }
        f[y * w + x] = v;
      }
    }
    const sorted = Float32Array.from(f).sort();
    this.quant = k => sorted[clamp(Math.floor(k * (sorted.length - 1)), 0, sorted.length - 1)];
    return f;
  }

  // Облака перерисовываются только когда меняется их количество или свет
  buildClouds(E, L) {
    const top = mix(mix(mix([46, 52, 78], [250, 246, 238], L.day), [255, 190, 160], L.warm), mix([40, 44, 58], [156, 162, 172], L.day), L.gloom);
    const bot = mix(mix(mix([26, 30, 52], [178, 190, 208], L.day), [150, 100, 130], L.warm), mix([20, 22, 34], [76, 82, 96], L.day), clamp(L.gloom * .7 + L.dark));
    const key = [Math.round(E.cloud * 50), ...top, ...bot].map(v => Math.round(v / 3)).join();
    if (key === this.cloudKey) return;
    this.cloudKey = key;
    const w = N * 2, img = this.cl.createImageData(w, HZ), d = img.data;
    if (E.cloud > .02) {
      const th = this.quant(1 - E.cloud * .97), f = this.field;
      for (let y = 0; y < HZ; y++) for (let x = 0; x < w; x++) {
        const v = f[y * w + x] - th; if (v <= 0) continue;
        const under = f[Math.min(HZ - 1, y + 5) * w + x] - th;      // снизу пусто → это нижний край, он темнее
        const shade = clamp(under < .02 ? .85 : v * 3.2 - .1 + (hash(x >> 1, y >> 1) - .5) * .12);
        const c = mix(top, bot, Math.round(shade * 5) / 5);
        const a = clamp(v * 14) * (E.cloud > .85 ? 1 : .94) * clamp((HZ - y) / 14 + E.cloud - .5);
        const i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a * 255;
      }
    }
    this.cl.putImageData(img, 0, 0);
  }

  // Где светило в кадре: камера смотрит на восток, поле зрения ~100°
  place(az, alt) {
    let rel = ((az * 180 / Math.PI - CAM_AZ) % 360 + 540) % 360 - 180;
    return { x: Math.round(N / 2 + rel * N / 140), y: Math.round(HZ - alt * 180 / Math.PI * 4.2), rel };
  }

  drawSky(E, L, t) {
    const g = this.s, S = this.state;
    const gr = g.createLinearGradient(0, 0, 0, HZ);
    gr.addColorStop(0, rgb(L.zen)); gr.addColorStop(.55, rgb(L.mid)); gr.addColorStop(1, rgb(L.hor));
    g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(0, 0, N, HZ);

    const starA = smooth(-6, -12, E.alt) * (1 - E.cloud) * (1 - E.haze);
    if (starA > .02) for (const s of this.stars) {
      g.fillStyle = rgb([230, 236, 255], starA * (.45 + .4 * Math.sin(t * 1.3 + s.o))); g.fillRect(s.x, s.y, 1, 1);
    }

    this.light = null;
    const sun = this.place(S.sunAz, S.sunAlt), moon = this.place(S.moonAz, S.moonAlt);
    const clear = (1 - E.cloud * .75) * (1 - L.gloom * .8) * (1 - E.haze);
    if (E.alt > -5 && Math.abs(sun.rel) < 80) {
      const c = mix([255, 140, 80], [255, 246, 214], smooth(0, 14, E.alt));
      const glow = g.createRadialGradient(sun.x, Math.min(sun.y, HZ), 2, sun.x, Math.min(sun.y, HZ), 90);
      glow.addColorStop(0, rgb(c, .75 * clear)); glow.addColorStop(1, rgb(c, 0));
      g.fillStyle = glow; g.fillRect(0, 0, N, HZ);
      if (E.alt > -1.5) { g.fillStyle = rgb(mix(c, [255, 252, 224], .7), clamp(clear * 1.4)); g.beginPath(); g.arc(sun.x, sun.y, 9, 0, 7); g.fill(); }
      if (sun.y > -40) this.light = { x: sun.x, c, k: clamp(clear * 1.3) * smooth(-2, 1, E.alt) * (1 - smooth(22, 45, E.alt) * .6) };
    }
    const lit = (1 - Math.cos(S.moonPhase * 2 * Math.PI)) / 2;       // освещённая доля диска
    if (E.alt < -3 && S.moonAlt > 0 && Math.abs(moon.rel) < 80 && lit > .03) {
      const x = moon.x, y = Math.max(14, moon.y), r = 8, waxing = S.moonPhase < .5 ? 1 : -1;
      g.fillStyle = rgb([244, 232, 196], clear * .12 * lit); g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill();
      g.fillStyle = rgb([240, 230, 200], clamp(clear * 1.5));
      for (let dy = -r; dy <= r; dy++) {
        const half = Math.sqrt(r * r - dy * dy), edge = half * Math.cos(S.moonPhase * 2 * Math.PI);
        const a = waxing > 0 ? edge : -half, b = waxing > 0 ? half : -edge;
        g.fillRect(Math.round(x + a), y + dy, Math.max(0, Math.round(b - a)), 1);
      }
      this.light = { x, c: [222, 228, 245], k: clear * (.35 + lit * .55) };
    }

    this.buildClouds(E, L);
    const off = ((this.drift % (N * 2)) + N * 2) % (N * 2);
    g.drawImage(this.clouds, off, 0); g.drawImage(this.clouds, off - N * 2, 0);
    g.drawImage(this.farL, 0, 0, N, HZ, 0, 0, N, HZ);
  }

  // Море: высоты волн → наклон → отражение неба + цвет воды + пена. Всё считается по пикселям.
  drawSea(E, L, fromSea) {
    const px = this.s.getImageData(0, 0, N, HZ).data, out = this.seaData.data;
    const windy = clamp((E.wind - .8) / 11);
    // В тихую погоду волна по модели — это пологая зыбь; западный ветер (с берега) гасит волну у пляжа
    const wave = E.wave * clamp(.4 + E.wind / 7, .4, 1) * (fromSea < -.2 && E.wind > 3 ? .65 : 1);
    const amp = clamp((wave - .08) / 1.9);
    const ripple = windy * .9 + amp * .25;
    const deep = mix(mix([10, 16, 30], [50, 88, 116], L.day), mix([12, 18, 26], [62, 78, 84], L.day), L.gloom);
    const water = mix(deep, mix([26, 32, 34], [88, 98, 88], L.day), clamp((wave - .9) * .6));   // в шторм вода мутная от песка
    const foam = mix(mix([112, 124, 152], [240, 242, 240], L.day), [255, 208, 184], L.warm * .5);
    const sw = this.waveT, rt = this.rippleT, light = this.light;
    const lines = wave < .12 ? 0 : Math.min(4.6, .6 + wave * 2.6);             // сколько гребней идёт к берегу
    const caps = smooth(5.5, 13, E.wind) * .9 + smooth(1, 2.2, wave) * .5;     // барашки
    for (let j = 0; j < SEA_H; j++) {
      const d = j / (SEA_H - 1), z = 110 / (j + 7);                             // дальность: у горизонта большая
      const near = smooth(.0, .35, d);
      for (let x = 0; x < N; x++) {
        const wx = (x - 180) * z * .13;
        // мелкая рябь от ветра
        const n1 = noise(wx * 1.1 + rt * .6, z * 7 - rt * fromSea * 1.3 - rt * .25) - .5;
        const n2 = noise(wx * 3.1 - rt, z * 17 + rt * .8) - .5;
        const rip = (n1 + n2 * .6) * ripple;
        // зыбь: ряды, идущие на берег
        const ph = z * 4.6 + sw + noise(wx * .35, z * 1.3) * 2.2 + wx * .09;
        const swell = Math.sin(ph) * clamp(wave * 1.3) * near;
        const slope = swell * .55 + rip;
        // отражение неба: в штиль почти зеркальное, на волне размазанное
        let ry = Math.round(HZ - 2 - j * (.95 - ripple * .25) + slope * 34 * near);
        let rx = Math.round(x + (rip * 22 + swell * 3) * near + (wave + windy < .25 ? Math.sin(j * .9 + rt * 2) * .7 * d : 0));
        ry = ry < 1 ? 1 : ry > HZ - 2 ? HZ - 2 : ry; rx = rx < 0 ? 0 : rx >= N ? N - 1 : rx;
        const s = (ry * N + rx) * 4;
        const refl = clamp(.86 - ripple * .5 - d * .22 - amp * .15, .12, .9);
        let r = lerp(water[0], px[s], refl), g = lerp(water[1], px[s + 1], refl), b = lerp(water[2], px[s + 2], refl);
        const sh = 1 - clamp(swell * .2 + rip * .42, -.3, .34) - (1 - near) * .03;
        r *= sh; g *= sh; b *= sh;
        // дорожка от солнца/луны: в штиль узкая и ровная, в ветер широкая и рваная
        if (light && light.k > .03) {
          const spread = 4 + j * (.04 + ripple * .55);
          const q = 1 - Math.abs(x + rip * 9 - light.x) / spread;
          if (q > 0) {
            const sp = ripple < .08 ? q * .8 : noise(x * .45 + rt * 3, j * .9 - rt * 2) > .72 - q * .38 ? 1 : q * .12;
            const k = clamp(sp * light.k);
            r = lerp(r, light.c[0], k); g = lerp(g, light.c[1], k); b = lerp(b, light.c[2], k);
          }
        }
        let f = 0;
        // барашки в открытом море
        if (caps > .02 && d > .06) {
          const c = noise(wx * 1.7 + rt * 1.1, z * 6.5 + rt * .9);
          if (c > .86 - caps * .2 && noise(x * .5, j * .8 + rt * 2) > .45) f = .85;
        }
        // накатывающие гребни у берега: тёмный склон и пенный край
        if (lines && d > .3) {
          const from = 1 - lines / 6;                                            // чем выше волна, тем дальше начинается прибой
          const v = j / (13 + wave * 7) - sw / 6.283 + noise(x * .018, j * .01) * .8 + noise(x * .09, 5) * .12;
          const n = Math.floor(v), u = v - n;
          const body = noise(x * .025 + n * 7.3, n * 3.1) + amp * .35;          // гребень рваный по длине, не от края до края
          if (d > from * .9 && body > .42) {
            const soft = clamp((body - .42) * 7), lip = (.05 + amp * .16) * (.5 + noise(x * .07, n));
            if (u < lip) f = Math.max(f, soft * clamp(.25 + wave * .9) * (.75 + noise(x * .4, j * .6 + rt) * .4));
            else if (u < lip + .2) { const k = 1 - soft * clamp(wave) * .3 * (1 - (u - lip) / .2); r *= k; g *= k; b *= k; }
          }
        }
        // кромка у песка: тонкая даже в штиль, при волне — пенистый накат
        const edge = SEA_H - 2 - (.8 + amp * 7) * (.5 + .5 * Math.sin(sw * .9 + noise(x * .04, 3) * 3)) - noise(x * .13, sw * .2) * (1 + amp * 3);
        if (j > edge) f = Math.max(f, wave < .12 ? .16 : j - edge < 1.5 ? clamp(.35 + wave) : .2 + amp * .4);
        if (f) { r = lerp(r, foam[0], f); g = lerp(g, foam[1], f); b = lerp(b, foam[2], f); }
        const i = (j * N + x) * 4;
        out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
      }
    }
    this.se.putImageData(this.seaData, 0, 0);
    if (amp > .25) this.drawBreakers(amp, water, foam);
    return { wave, amp, foam };
  }

  // Высокие валы поверх моря: чем больше реальная волна, тем они выше
  drawBreakers(amp, water, foam) {
    const g = this.se, H = amp * amp * 44;
    for (let k = 0; k < 3; k++) {
      const raw = this.waveT / 6.283 / 2 + k / 3, p = raw - Math.floor(raw), n = Math.floor(raw) * 3 + k;
      const base = 12 + p * (SEA_H - 22), h = H * (.35 + p * .75) * Math.sin(Math.min(1, p * 1.15) * Math.PI);
      if (h < 2) continue;
      for (let x = 0; x < N; x++) {
        const shape = clamp((noise(x * .018 + n * 5.7, n) - .25) * 2.2);
        const top = Math.round(h * shape * (.8 + noise(x * .11, n + this.rippleT) * .4));
        if (top < 2) continue;
        const y = Math.round(base + noise(x * .03, n * 2) * 5);
        g.fillStyle = rgb(mix(water, [0, 0, 0], .28)); g.fillRect(x, y - top, 1, top);
        g.fillStyle = rgb(mix(water, foam, .22)); g.fillRect(x, y - Math.round(top * .62), 1, Math.max(1, top * .16 | 0));
        const curl = Math.max(1, Math.round(top * (.18 + p * .4) * (.5 + noise(x * .2, n))));
        g.fillStyle = rgb(foam, .95); g.fillRect(x, y - top, 1, curl);
        if (noise(x * .7, n + this.rippleT * 3) > .62) g.fillRect(x, y - top - 2 - (hash(x, n) * h * .3 | 0), 1, 1);
        g.fillStyle = rgb(foam, .6); g.fillRect(x, y, 1, 1 + (p * 4 * noise(x * .15, n + 9) | 0));
      }
    }
  }

  // Берег/пирсы/киоск и дальний порт под нынешний свет. Пересчитывается только когда свет изменился.
  buildForeground(E, L) {
    const night = smooth(3, -7, E.alt), snow = E.snowy, wet = clamp(E.rain * 2);
    const key = [night * 40, snow * 20, L.gloom * 20, L.warm * 20, wet * 10, E.haze * 20, E.storm * 4].map(Math.round).join();
    if (key === this.fgKey) return;
    const { day: D, night: Ni, snow: Sn } = this.imgs;
    if (![D, Ni, Sn].every(i => i.complete && i.naturalWidth)) return;
    this.fgKey = key;
    const g = ctx(this.fgL), fill = (op, color, a) => { g.globalCompositeOperation = op; g.globalAlpha = a; g.fillStyle = color; g.fillRect(0, 0, N, N); };
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, N, N);
    g.drawImage(D, 0, 0);
    if (snow > .02) { g.globalAlpha = snow; g.drawImage(Sn, 0, 0); g.globalAlpha = 1; }
    // пасмурно: без солнечных пятен и ярких красок
    if (L.gloom > .02) { fill('source-atop', rgb(mix([40, 44, 56], [128, 132, 138], L.day)), L.gloom * .34); }
    if (L.warm > .02) fill('source-atop', '#ff7a45', L.warm * .22);
    if (wet > .02) fill('source-atop', '#101a2c', wet * .28);
    if (night > .02) {
      if (snow > .5) fill('source-atop', '#122055', night * .5);
      else { g.globalCompositeOperation = 'source-atop'; g.globalAlpha = night; g.drawImage(Ni, 0, 0); }
    }
    if (E.storm > .1) fill('source-atop', '#0b0f1c', E.storm * .2);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    // дальние силуэты (краны, маяк, город) дымкой уходят в цвет горизонта
    const f = ctx(this.farL);
    f.globalCompositeOperation = 'source-over'; f.globalAlpha = 1; f.clearRect(0, 0, N, N);
    f.drawImage(this.fgL, 0, 0, N, HZ + 3, 0, 0, N, HZ + 3);
    f.globalCompositeOperation = 'source-atop'; f.globalAlpha = clamp(.12 + L.gloom * .15 + E.haze * .9);
    f.fillStyle = rgb(L.hor); f.fillRect(0, 0, N, N);
    f.globalCompositeOperation = 'source-over'; f.globalAlpha = 1;
    g.clearRect(0, 0, N, HZ + 3);
  }

  frame(dt) {
    this.t += dt; this.acc += dt;
    if (this.acc < 1 / 24) return;                         // 24 кадра в секунду хватает и бережёт батарею
    dt = Math.min(this.acc, .25); this.acc = 0;
    const t = this.t, S = this.state, b = this.b, E = this.ease(dt), L = this.look(E);

    // направление ветра: +1 — прямо с моря на пляж, -1 — с берега
    const fromSea = Math.cos((S.windDeg - 110) * Math.PI / 180);
    const wx = -Math.sin((S.windDeg - CAM_AZ) * Math.PI / 180) * E.wind;       // снос по экрану, м/с
    this.drift += wx * dt * .55;
    this.waveT += dt * 2 * Math.PI / E.period;
    this.rippleT += dt * (.12 + E.wind * .09);

    this.buildForeground(E, L);
    if (!this.fgKey) return;
    b.imageSmoothingEnabled = false; b.globalAlpha = 1;
    this.drawSky(E, L, t);
    b.drawImage(this.sky, 0, 0);
    const sea = this.drawSea(E, L, fromSea);
    b.drawImage(this.sea, 0, HZ);

    const night = E.alt < -4;
    // корабли на горизонте (в шторм и туман не ходят)
    if (E.wave < 1.5 && E.wind < 13 && E.haze < .5) {
      for (const s of this.ships) {
        s.x += s.s * dt; if (s.x > 1.05) s.x = -.05; if (s.x < -.05) s.x = 1.05;
        const x = Math.round(s.x * N), y = HZ;
        if (s.sail) {
          if (x < .3 * N || x > .75 * N || night) continue;
          const yy = y + 8;
          b.fillStyle = '#f4f1ea'; b.fillRect(x + 1, yy - 4, 1, 4); b.fillRect(x + 2, yy - 3, 1, 3);
          b.fillStyle = '#3a4048'; b.fillRect(x, yy, 4, 1);
          continue;
        }
        b.fillStyle = night ? '#0b0f1a' : s.c;
        b.fillRect(x, y - s.h + 1, s.len, s.h - 1); b.fillRect(x + 2, y - s.h, Math.ceil(s.len / 3), 1);
        if (night && Math.sin(t * 3 + s.x * 20) > 0) { b.fillStyle = '#ff5a4a'; b.fillRect(x + s.len - 1, y - s.h, 1, 1); }
      }
    }
    // берег мокрый там, куда докатывается волна
    b.drawImage(this.fgL, 0, 0);
    if (sea.amp > .05) {
      for (let x = 28; x < 272; x++) {
        const run = Math.round(sea.amp * 7 * Math.max(0, Math.sin(this.waveT + noise(x * .03, 9) * 3)) + noise(x * .2, this.waveT) * sea.amp * 3 - 1);
        if (run <= 0 || (E.snowy > .5 && x > 232 && x < 265)) continue;
        b.fillStyle = rgb(sea.foam, .3); b.fillRect(x, SHORE, 1, run);
        b.fillStyle = rgb(sea.foam, .75); b.fillRect(x, SHORE + run - 1, 1, 1);
      }
    }
    // брызги о пирсы в настоящий шторм
    if (sea.wave > 1.2) {
      const power = clamp((sea.wave - 1.2) / 1.5);
      for (const [px, py, o] of [[96, 196, 0], [88, 212, 2.1], [300, 200, 4]]) {
        const k = (this.waveT / 6.283 + o / 6.283) % 1;
        if (k > .5) continue;
        const up = Math.sin(k * 2 * Math.PI) * (10 + power * 26);
        for (let i = 0; i < 40 + power * 80; i++) {
          b.fillStyle = rgb(sea.foam, .85 - k);
          b.fillRect(Math.round(px + (hash(i, o * 10 | 0) - .5) * 20 * (1 + k * 2)), Math.round(py - up * hash(i, 7)), 1 + (i % 3 === 0), 1);
        }
      }
    }

    // фонари и киоск светят в темноте; маяк мигает и в тумане
    const dusk = smooth(1, -5, E.alt);
    if (dusk > .05) {
      for (const [x, y, r] of [[69, 178, 9], [294, 175, 8], [324, 278, 26]]) {
        const gl = b.createRadialGradient(x, y, 0, x, y, r);
        gl.addColorStop(0, rgb([255, 190, 110], .55 * dusk)); gl.addColorStop(1, 'rgba(255,190,110,0)');
        b.fillStyle = gl; b.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // отражения фонарей: в штиль — ровный столбик, в волну дрожит и рвётся
      for (const [x, y0] of [[69, 244], [294, 222]]) for (let y = y0; y < y0 + 12; y++) {
        const jit = Math.round(Math.sin(y * 1.7 + this.rippleT * 5) * clamp(E.wind / 4 + sea.wave) * 2);
        b.fillStyle = rgb([255, 180, 100], dusk * .45 * (1 - (y - y0) / 12)); b.fillRect(x + jit, y, 2, 1);
      }
    }
    if ((dusk > .3 || E.haze > .4) && (t % 4) < .6) {
      b.fillStyle = 'rgba(255,120,90,.35)'; b.fillRect(92, 148, 5, 5);
      b.fillStyle = '#ff6a50'; b.fillRect(94, 150, 1, 1);
    }

    // чайки: не ночью, не в ливень и не в сильный ветер
    if (E.alt > -3 && E.wind < 14 && E.rain < .5) {
      b.fillStyle = L.day > .7 && L.gloom < .6 ? '#faf8f2' : '#4a4f5c';
      for (const g of this.gulls) {
        g.x += (g.s + (wx > 0 ? 1 : -1) * E.wind * .002) * dt; if (g.x > 1.03) { g.x = -.03; g.y = .08 + Math.random() * .28; } if (g.x < -.03) g.x = 1.03;
        const x = Math.round(g.x * N), y = Math.round(g.y * N + Math.sin(t + g.o) * 3), up = Math.sin(t * 7 + g.o) > 0 ? 1 : 0;
        b.fillRect(x, y, 1, 1); b.fillRect(x - 1, y - up, 1, 1); b.fillRect(x + 1, y - up, 1, 1); b.fillRect(x - 2, y - 1, 1, 1); b.fillRect(x + 2, y - 1, 1, 1);
      }
    }

    this.drawMan(E, L, t, wx);
    this.drawWeather(E, L, t, dt, wx);

    this.g.imageSmoothingEnabled = false;
    this.g.drawImage(this.buf, this.ox, this.oy, this.vw, this.vh, 0, 0, this.vw, this.vh);
  }

  // папа на набережной + пар от кофе
  drawMan(E, L, t, wx) {
    const S = this.state, b = this.b;
    const dad = drawDad(S.outfit, S.rain);
    if (!dad) return;
    const w = dad.naturalWidth, h = dad.naturalHeight;
    const dx = Math.round(.37 * N - w / 2), dy = Math.round(.83 * N) - h;
    b.fillStyle = 'rgba(0,0,0,.28)'; b.fillRect(dx + 2, dy + h - 1, w - 4, 2);
    const g = this.tc, dim = clamp(smooth(3, -7, E.alt) * .42 + L.gloom * .14);
    g.clearRect(0, 0, w, h); g.drawImage(dad, 0, 0);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = rgb([8, 14, 40], dim); g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    b.drawImage(this.tmp, 0, 0, w, h, dx, dy, w, h);
    this.dadBox = [dx - 4, dy - 4, dx + w + 4, dy + h + 4];
    const cup = CUP[S.rain && S.outfit !== 'swim' && S.outfit !== 'summer' ? 'rain' : S.outfit];
    if (cup) {
      const cx = dx + cup[0] * w, cy = dy + cup[1] * h - 2, cold = clamp((22 - (S.feels ?? 10)) / 20);
      for (let i = 0; i < 4; i++) {
        const k = (t * .5 + i / 4) % 1;
        b.fillStyle = `rgba(255,255,255,${((1 - k) * .55 * cold).toFixed(2)})`;
        b.fillRect(Math.round(cx + Math.sin(k * 7 + i) * 1.2 + k * wx * .5), Math.round(cy - k * 9 * clamp(1.2 - E.wind / 15, .3, 1)), 1, 1);
      }
    }
  }

  drawWeather(E, L, t, dt, wx) {
    const b = this.b;
    // туман и дымка: гуще всего у горизонта
    if (E.haze > .02) {
      const c = mix(mix([46, 52, 72], [214, 218, 220], L.day), [232, 190, 170], L.warm * .5);
      const gr = b.createLinearGradient(0, 0, 0, N);
      for (const [y, k] of [[0, .6], [.3, .85], [.455, 1], [.6, .75], [.75, .4], [1, .2]]) gr.addColorStop(y, rgb(c, E.haze * k));
      b.fillStyle = gr; b.fillRect(0, 0, N, N);
      for (let i = 0; i < 3; i++) {
        const x = ((t * (2 + i) * (wx < 0 ? -1 : 1) + i * 190) % (N + 200) + N + 200) % (N + 200) - 100;
        const gl = b.createRadialGradient(x, 165 + i * 24, 0, x, 165 + i * 24, 100);
        gl.addColorStop(0, rgb(c, E.haze * .35)); gl.addColorStop(1, rgb(c, 0));
        b.fillStyle = gl; b.fillRect(x - 100, 65 + i * 24, 200, 200);
      }
    }
    const rain = E.rain > .05, amount = rain ? E.rain : E.snow;
    if (amount > .05) {
      const snow = !rain, count = Math.round(this.drops.length * clamp(amount));
      const vx = wx * (snow ? 5 : 9), vy = snow ? 22 : 190, len = snow ? 1 : Math.round(2 + amount * 3);
      b.fillStyle = snow ? rgb(mix([190, 200, 225], [255, 255, 255], L.day), .92) : rgb(mix([120, 140, 180], [214, 226, 242], L.day), .55);
      for (let i = 0; i < count; i++) {
        const d = this.drops[i];
        d.y += vy * d.v * dt; d.x += vx * dt + (snow ? Math.sin(t + d.v * 9) * .3 : 0);
        if (d.y > N) { d.y = -3; d.x = Math.random() * N; } d.x = (d.x % N + N) % N;
        const slant = vx / (vy * d.v);
        for (let k = 0; k < len; k++) b.fillRect((d.x - slant * k) | 0, (d.y - k) | 0, snow && d.v > 1.1 ? 2 : 1, snow && d.v > 1.1 ? 2 : 1);
      }
      // круги от капель на воде и всплески на набережной
      if (rain) for (let i = 0; i < count / 5; i++) {
        const n = Math.floor(t * 8 + i * .37), x = hash(n, i) * N, y = i % 3 ? HZ + 8 + hash(i, n) * 80 : 312 + hash(i, n) * 45;
        b.fillRect(x | 0, y | 0, 3, 1);
      }
    }
    if (E.storm > .5) {
      if (this.flash <= 0 && Math.random() < dt / 7) { this.flash = .35; this.boltX = 40 + Math.random() * 280; }
      if (this.flash > 0) {
        this.flash -= dt;
        b.fillStyle = `rgba(220,230,255,${clamp(this.flash * 1.6) * (L.day > .5 ? .35 : .5)})`; b.fillRect(0, 0, N, N);
        if (this.flash > .15) { b.fillStyle = '#fdfdff'; let x = this.boltX; for (let y = 20; y < HZ; y += 3) { x += (hash(y, this.boltX | 0) - .5) * 9; b.fillRect(x | 0, y, 2, 3); } }
      }
    }
  }
}
