// Сцена: нарисованные пиксельные картины Ланжерона (по одной на погоду/время суток)
// + живые слои поверх: рябь и блики на воде, корабли, чайки, дождь/снег, маяк, папа с кофе.
import { drawDad, CUP } from './dad.js';

const N = 360;                       // внутреннее разрешение картины (N×N «пикселей»)
const HZ = 0.455;                    // линия горизонта (доля высоты)
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const SCENES = ['day', 'dawn', 'dawn_cloudy', 'overcast', 'storm', 'rain', 'fog', 'dusk', 'night', 'night_cloudy', 'snow'];

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.buf = document.createElement('canvas'); this.buf.width = this.buf.height = N;
    this.b = this.buf.getContext('2d');
    this.imgs = {};
    for (const k of SCENES) { const i = new Image(); i.src = `scenes/${k}.png`; this.imgs[k] = i; }
    this.state = { sunAlt: .3, cloud: 30, wave: .4, period: 5, windMs: 3, windDeg: 90, rain: false, snow: false, fog: false, storm: false, outfit: 'tshirt', feels: 10, morning: true };
    this.cur = 'day'; this.prev = null; this.fade = 1;
    this.t = 0;
    this.ships = [{ x: .1, s: .006, len: 9, h: 3, c: '#2b2f36' }, { x: .7, s: -.004, len: 6, h: 2, c: '#3a3f47' }, { x: .45, s: .009, h: 4, c: '#e9e4da', sail: true }];
    this.gulls = Array.from({ length: 5 }, () => ({ x: Math.random(), y: .1 + Math.random() * .25, s: .01 + Math.random() * .02, o: Math.random() * 6 }));
    this.drops = Array.from({ length: 220 }, () => ({ x: Math.random() * N, y: Math.random() * N, v: .7 + Math.random() * .6 }));
    this.dadKey = ''; this.dadImg = null;
    this.resize(); addEventListener('resize', () => this.resize());
    canvas.addEventListener('click', e => this.tap(e));
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const ar = (r.width || 1) / (r.height || 1);          // «cover»: квадрат N×N обрезается под форму блока
    this.vw = ar >= 1 ? N : Math.round(N * ar);
    this.vh = ar >= 1 ? Math.round(N / ar) : N;
    this.ox = Math.round((N - this.vw) * .4);             // чуть левее центра: папа и пирс в кадре
    this.oy = Math.round((N - this.vh) * .55);
    this.canvas.width = this.vw; this.canvas.height = this.vh;
  }

  apply(s) {
    Object.assign(this.state, s);
    const k = this.pick();
    if (k !== this.cur) { this.prev = this.cur; this.cur = k; this.fade = 0; }
  }

  pick() {
    const S = this.state, alt = S.sunAlt * 180 / Math.PI;
    const night = alt < -7, twilight = alt >= -7 && alt < 5;
    if (S.storm) return night ? 'night_cloudy' : 'storm';
    if (night) return S.cloud > 65 ? 'night_cloudy' : 'night';
    if (S.snow) return 'snow';
    if (S.fog) return 'fog';
    if (S.rain) return 'rain';
    if (twilight) return S.morning ? (S.cloud > 65 ? 'dawn_cloudy' : 'dawn') : (S.cloud > 80 ? 'night_cloudy' : 'dusk');
    return S.cloud > 75 ? 'overcast' : 'day';
  }

  tap(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * this.vw + this.ox, y = (e.clientY - r.top) / r.height * this.vh + this.oy;
    const hit = (x0, y0, x1, y1) => x >= x0 * N && x <= x1 * N && y >= y0 * N && y <= y1 * N;
    let tag = null;
    if (this.dadBox && x >= this.dadBox[0] && x <= this.dadBox[2] && y >= this.dadBox[1] && y <= this.dadBox[3]) tag = 'dad';
    else if (hit(.76, .6, 1, .97)) tag = 'coffee';
    else if (hit(.23, .38, .3, .47)) tag = 'lighthouse';
    else if (y < HZ * N) tag = 'gull';
    if (tag && this.onTap) this.onTap(tag);
  }

  frame(dt) {
    this.t += dt; const t = this.t, S = this.state, b = this.b;
    const img = this.imgs[this.cur];
    if (!img.complete || !img.naturalWidth) return;
    this.fade = Math.min(1, this.fade + dt / 2.5);
    const night = ['night', 'night_cloudy', 'dusk'].includes(this.cur);
    const dir = Math.cos(S.windDeg * Math.PI / 180) >= 0 ? 1 : -1;

    // 1. картина (с плавным переходом от предыдущей)
    b.imageSmoothingEnabled = false;
    b.globalAlpha = 1;
    const prev = this.prev && this.imgs[this.prev];
    if (prev && this.fade < 1 && prev.complete) { b.drawImage(prev, 0, 0, N, N); b.globalAlpha = this.fade; }
    b.drawImage(img, 0, 0, N, N); b.globalAlpha = 1;

    // 2. живая вода: строки моря покачиваются (амплитуда — от реальной волны и периода)
    const y0 = Math.round(.5 * N), y1 = Math.round(.66 * N), xl = Math.round(.28 * N), xr = Math.round(.78 * N);
    const amp = clamp(.5 + S.wave * 1.1 + S.windMs * .05, .5, 3.5);
    const sp = 2 * Math.PI / Math.max(S.period, 2.5);
    for (let y = y0; y < y1; y++) {
      const depth = (y - y0) / (y1 - y0);
      const off = Math.round(Math.sin(y * .8 - t * sp * (1 + depth)) * amp * (.35 + depth * .8) * dir);
      if (off) b.drawImage(this.buf, xl, y, xr - xl, 1, xl + off, y, xr - xl, 1);
    }
    // блики солнца или луны
    const glint = this.cur === 'dawn' ? '#ffe2a8' : this.cur === 'day' ? '#ffffff' : this.cur === 'night' ? '#e6ecff' : null;
    if (glint) {
      b.fillStyle = glint;
      const cx = this.cur === 'night' ? .5 : .5, gy0 = Math.round(HZ * N) + 3;
      for (let i = 0; i < 30; i++) {
        const yy = gy0 + ((i * 37) % 53) / 53 * (y1 - gy0);
        const spread = (yy - gy0) * .45 + 3;
        const k = Math.sin(i * 12.9 + Math.floor(t * 2.5 + i * .37) * 78.2) * .5 + .5;
        if (Math.sin(t * 5 + i * 2.1) > .2) b.fillRect(Math.round(cx * N + (k - .5) * 2 * spread), Math.round(yy), 1 + (i % 4 === 0), 1);
      }
    }

    // 3. корабли на горизонте (в шторм и туман не ходят)
    if (!S.storm && S.wave < 1.5 && this.cur !== 'fog') {
      for (const s of this.ships) {
        s.x += s.s * dt; if (s.x > 1.05) s.x = -.05; if (s.x < -.05) s.x = 1.05;
        const x = Math.round(s.x * N), y = Math.round(HZ * N);
        if (s.sail) {
          if (x < .3 * N || x > .75 * N) continue;
          const yy = y + 8;
          b.fillStyle = night ? '#141a28' : '#f4f1ea'; b.fillRect(x + 1, yy - 4, 1, 4); b.fillRect(x + 2, yy - 3, 1, 3);
          b.fillStyle = night ? '#0d1220' : '#3a4048'; b.fillRect(x, yy, 4, 1);
          continue;
        }
        b.fillStyle = night ? '#0b0f1a' : s.c;
        b.fillRect(x, y - s.h + 1, s.len, s.h - 1); b.fillRect(x + 2, y - s.h, Math.ceil(s.len / 3), 1);
        if (night && Math.sin(t * 3 + s.x * 20) > 0) { b.fillStyle = '#ff5a4a'; b.fillRect(x + s.len - 1, y - s.h, 1, 1); }
      }
    }

    // 4. маяк мигает в темноте и в тумане
    if (night || this.cur === 'fog' || this.cur === 'dawn_cloudy') {
      if ((t % 4) < .6) {
        const lx = Math.round(.261 * N), ly = Math.round(.415 * N);
        b.fillStyle = 'rgba(255,120,90,.3)'; b.fillRect(lx - 2, ly - 2, 5, 5);
        b.fillStyle = '#ff6a50'; b.fillRect(lx, ly, 1, 1);
      }
    }

    // 5. чайки (не ночью и не в сильный ветер)
    if (!night && S.windMs < 14) {
      b.fillStyle = ['day', 'dawn', 'snow'].includes(this.cur) ? '#faf8f2' : '#d8dadd';
      for (const g of this.gulls) {
        g.x += g.s * dt * (S.windMs > 6 ? 1.6 : 1); if (g.x > 1.03) { g.x = -.03; g.y = .08 + Math.random() * .28; }
        const x = Math.round(g.x * N), y = Math.round(g.y * N + Math.sin(t + g.o) * 3), up = Math.sin(t * 7 + g.o) > 0 ? 1 : 0;
        b.fillRect(x, y, 1, 1); b.fillRect(x - 1, y - up, 1, 1); b.fillRect(x + 1, y - up, 1, 1); b.fillRect(x - 2, y - 1 + up * 0, 1, 1); b.fillRect(x + 2, y - 1, 1, 1);
      }
    }

    // 6. папа на набережной + пар от кофе
    const dad = drawDad(S.outfit, S.rain);
    if (dad) {
      const w = dad.naturalWidth, h = dad.naturalHeight;
      const dx = Math.round(.37 * N - w / 2), dy = Math.round(.83 * N) - h;
      b.fillStyle = 'rgba(0,0,0,.28)'; b.fillRect(dx + 2, dy + h - 1, w - 4, 2);
      b.drawImage(dad, dx, dy);
      this.dadBox = [dx - 4, dy - 4, dx + w + 4, dy + h + 4];
      const cup = CUP[S.rain && S.outfit !== 'swim' && S.outfit !== 'summer' ? 'rain' : S.outfit];
      if (cup) {
        const cx = dx + cup[0] * w, cy = dy + cup[1] * h - 2;
        const cold = clamp((22 - (S.feels ?? 10)) / 20);
        for (let i = 0; i < 4; i++) {
          const k = (t * .5 + i / 4) % 1;
          b.fillStyle = `rgba(255,255,255,${((1 - k) * .55 * cold).toFixed(2)})`;
          b.fillRect(Math.round(cx + Math.sin(k * 7 + i) * 1.2 + k * S.windMs * .3 * dir), Math.round(cy - k * 9), 1, 1);
        }
      }
    }

    // 7. дождь / снег по ветру
    if (S.rain || S.snow) {
      const wx = -Math.sin(S.windDeg * Math.PI / 180) * S.windMs * (S.snow ? 1.5 : 2.5);
      b.fillStyle = S.snow ? 'rgba(255,255,255,.9)' : 'rgba(200,215,235,.5)';
      for (const d of this.drops) {
        d.y += (S.snow ? 18 : 170) * d.v * dt; d.x += wx * dt + (S.snow ? Math.sin(t + d.v * 9) * .2 : 0);
        if (d.y > N) { d.y = -3; d.x = Math.random() * N; } if (d.x < 0) d.x += N; if (d.x > N) d.x -= N;
        b.fillRect(d.x | 0, d.y | 0, 1, S.snow ? 1 : 3);
      }
    }

    this.g.imageSmoothingEnabled = false;
    this.g.drawImage(this.buf, this.ox, this.oy, this.vw, this.vh, 0, 0, this.vw, this.vh);
  }
}
