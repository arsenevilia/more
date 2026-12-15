import * as THREE from 'three';
import { drawDad } from './dad.js';

// Система координат: камера на пляже, смотрит на восток (−Z). Север = −X (слева, порт и маяк), юг = +X (Аркадия).
const PIX = 4; // размер «пикселя» на экране
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const col = h => new THREE.Color(h);
const mix = (a, b, t) => a.clone().lerp(b, clamp(t));

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    this.r.setPixelRatio(1);
    this.s = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
    this.cam.position.set(0, 4.2, 24);
    this.yaw = 0; this.pitch = -0.1;
    this.state = { sunAlt: 0.3, sunAz: Math.PI / 2, moonAlt: -1, moonAz: 0, moonPhase: .5, cloud: 30, wave: .4, period: 5,
      windMs: 3, windDeg: 90, rain: false, snow: false, fog: false, outfit: 'tshirt', swim: false };
    this.t = 0;
    this.fog = new THREE.Fog(0x9fb8cc, 60, 900); this.s.fog = this.fog;

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x6b5a44, 0.6); this.s.add(this.hemi);
    this.sunL = new THREE.DirectionalLight(0xffffff, 1.2); this.s.add(this.sunL);

    this.buildSky(); this.buildSea(); this.buildShore(); this.buildClouds(); this.buildShips();
    this.buildBirds(); this.buildPrecip(); this.buildDad(); this.buildStars();
    this.resize(); addEventListener('resize', () => this.resize());
    this.bindInput();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.r.setSize(Math.ceil(w / PIX), Math.ceil(h / PIX), false);
    this.cam.aspect = w / h;
    this.cam.fov = w < h ? 58 : 45;
    // видимая часть сцены — верхние ~63% экрана (ниже панель), центрируем проекцию на неё
    const vh = h * 0.63;
    this.cam.aspect = w / vh;
    this.cam.setViewOffset(w, vh, 0, 0, w, h);
    this.cam.updateProjectionMatrix();
  }

  bindInput() {
    let sx = 0, sy = 0, down = false, moved = false;
    const c = this.canvas;
    c.addEventListener('pointerdown', e => { down = true; moved = false; sx = e.clientX; sy = e.clientY; });
    addEventListener('pointerup', e => {
      if (down && !moved) this.tap(e.clientX, e.clientY);
      down = false;
    });
    addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      this.yaw = clamp(this.yaw - dx * 0.004, -1.1, 1.1); this.pitch = clamp(this.pitch - dy * 0.003, -0.45, 0.4);
      sx = e.clientX; sy = e.clientY;
    });
    this.ray = new THREE.Raycaster();
  }

  tap(x, y) {
    const v = new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1);
    this.ray.setFromCamera(v, this.cam);
    const hits = this.ray.intersectObjects(this.tappable, true);
    if (hits.length && this.onTap) {
      let o = hits[0].object; while (o && !o.userData.tag) o = o.parent;
      if (o) this.onTap(o.userData.tag, o);
    }
  }

  // ---------- НЕБО ----------
  buildSky() {
    this.skyU = { top: { value: col('#3a78c2') }, hor: { value: col('#bfe0f2') }, sunDir: { value: new THREE.Vector3(0, .3, -1) },
      sunCol: { value: col('#ffd28a') }, glow: { value: 1 } };
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 top,hor,sunCol,sunDir; uniform float glow; varying vec3 vP;
        void main(){ float h = clamp(vP.y,0.,1.); vec3 c = mix(hor, top, pow(h,.55));
          float d = max(dot(normalize(vP), normalize(sunDir)),0.);
          c += sunCol * (pow(d,8.)*.55 + pow(d,90.)*1.4 + smoothstep(.9985,.9992,d)*3.) * glow;
          c = mix(c, hor, smoothstep(0.,-.05,vP.y));
          // ступенчатый «пиксельный» градиент
          c = floor(c*28.)/28.;
          gl_FragColor = vec4(c,1.); }` });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), m); this.s.add(this.sky);
    // луна
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(16, 12), new THREE.MeshBasicMaterial({ color: 0xf3f0dc, fog: false, transparent: true }));
    this.s.add(this.moon);
  }

  buildStars() {
    const n = 500, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * 1.3 + 0.08;
      p[i * 3] = Math.cos(th) * Math.cos(ph) * 1300; p[i * 3 + 1] = Math.sin(ph) * 1300; p[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * 1300;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1, sizeAttenuation: false, fog: false, transparent: true }));
    this.s.add(this.stars);
  }

  // ---------- МОРЕ ----------
  buildSea() {
    const g = new THREE.PlaneGeometry(900, 700, 90, 70); g.rotateX(-Math.PI / 2); g.translate(0, 0, -340);
    this.seaBase = g.attributes.position.array.slice();
    this.seaMat = new THREE.MeshLambertMaterial({ color: 0x1f5a7a, flatShading: true, emissive: 0x000000 });
    this.sea = new THREE.Mesh(g, this.seaMat); this.s.add(this.sea);
    // пена у берега
    const fg = new THREE.PlaneGeometry(200, 1.4, 60, 1); fg.rotateX(-Math.PI / 2);
    this.foam = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8 }));
    this.foam.position.set(0, 0.06, 9.3); this.s.add(this.foam);
    // солнечная/лунная дорожка
    this.glint = new THREE.Mesh(new THREE.PlaneGeometry(14, 600), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: .0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glint.rotation.x = -Math.PI / 2; this.glint.position.set(0, 0.15, -300); this.s.add(this.glint);
  }

  waveH(x, z, t) {
    const S = this.state;
    const amp = clamp(S.wave, 0.02, 4) * 0.9 + S.windMs * 0.03;
    const b = (S.windDeg + 180) * Math.PI / 180; // куда идёт волна (азимут)
    const dx = -Math.cos(b), dz = -Math.sin(b);
    const k = (2 * Math.PI) / (1.56 * Math.max(S.period, 2) ** 2) * 1.6;
    const w = Math.sqrt(9.8 * k) * 0.9;
    const along = x * dx + z * dz;
    let h = Math.sin(along * k - t * w) * amp;
    h += Math.sin((x * 0.7 + z * 0.3) * k * 2.3 - t * w * 1.4) * amp * 0.35;
    h += Math.sin((x * -0.4 + z * 0.9) * k * 3.1 - t * w * 1.9) * amp * 0.18;
    // ближе к берегу (z→9) волна поднимается и бьётся, но мелеет
    const shore = clamp((z + 40) / 50);
    return h * (0.6 + shore * 0.6) * (1 - clamp((z - 6) / 4));
  }

  updateSea(t) {
    const a = this.sea.geometry.attributes.position, b = this.seaBase;
    for (let i = 0; i < a.count; i++) {
      const x = b[i * 3], z = b[i * 3 + 2];
      a.array[i * 3 + 1] = this.waveH(x, z, t);
    }
    a.needsUpdate = true; this.sea.geometry.computeVertexNormals();
    // прибой
    const sw = Math.sin(t * (2 * Math.PI) / Math.max(this.state.period, 3));
    this.foam.position.z = 9.2 + sw * (0.4 + this.state.wave * 0.6);
    this.foam.material.opacity = 0.35 + 0.45 * (sw * .5 + .5);
    this.foam.scale.z = 1 + this.state.wave;
  }

  // ---------- БЕРЕГ: пляж, буны, мостик, маяк, кофейня ----------
  box(w, h, d, c, x, y, z, parent = this.s) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
    m.position.set(x, y, z); parent.add(m); return m;
  }

  buildShore() {
    this.tappable = [];
    // песок
    const sg = new THREE.PlaneGeometry(240, 40, 48, 8); sg.rotateX(-Math.PI / 2);
    const p = sg.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, (z + 20) * 0.025 + Math.random() * 0.05); }
    sg.computeVertexNormals();
    this.sand = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ color: 0xd8c39a, flatShading: true }));
    this.sand.position.set(0, -0.1, 28); this.s.add(this.sand);
    this.wetSand = new THREE.Mesh(new THREE.PlaneGeometry(240, 3), new THREE.MeshLambertMaterial({ color: 0x9c8a6a }));
    this.wetSand.rotation.x = -Math.PI / 2; this.wetSand.position.set(0, 0.03, 10); this.s.add(this.wetSand);

    // буны (бетонные волнорезы) уходят в море
    for (const x of [-38, 14, 62]) {
      const b = this.box(3, 0.9, 46, 0xb9b4a8, x, 0.25, -12);
      for (let i = 0; i < 6; i++) this.box(1.6 + Math.random(), 1, 1.6, 0x6e6a63, x + (Math.random() - .5) * 4, 0.2, -36 + Math.random() * 4);
      // чайки на буне
      for (let i = 0; i < 4; i++) this.box(.35, .35, .5, 0xf2f2f2, x + (Math.random() - .5) * 1.5, 0.9, -8 - i * 6 - Math.random() * 3);
    }
    // волнорез-дамба на горизонте
    this.box(260, 1.2, 4, 0x8f8b82, -20, 0.2, -170);

    // мостик / обрыв парка Шевченко справа-сзади: склон с зеленью
    const hill = new THREE.Mesh(new THREE.BoxGeometry(80, 22, 30), new THREE.MeshLambertMaterial({ color: 0x4f6b3c, flatShading: true }));
    hill.position.set(-95, 8, 30); hill.rotation.y = 0.5; this.s.add(hill);
    for (let i = 0; i < 26; i++) {
      const tr = this.box(4 + Math.random() * 4, 4 + Math.random() * 5, 4, [0x3d5a2e, 0x55753f, 0x2f4a26][i % 3],
        -60 - Math.random() * 60, 18 + Math.random() * 4, 10 + Math.random() * 40);
      tr.rotation.y = Math.random();
    }
    // пешеходный мост Ланжерона (арка на опорах)
    const bridge = new THREE.Group();
    this.box(40, 0.8, 3, 0xe8e2d4, 0, 14, 0, bridge);
    for (const x of [-18, -6, 6, 18]) this.box(1, 14, 1, 0xd6cfbe, x, 7, 0, bridge);
    for (let x = -19; x <= 19; x += 2) this.box(0.2, 1.4, 0.2, 0x333333, x, 15, 1.4, bridge);
    bridge.position.set(-62, 0, 22); bridge.rotation.y = 0.9; this.s.add(bridge);

    // маяк Воронцовский на севере (слева на горизонте)
    const lh = new THREE.Group();
    this.box(2.2, 16, 2.2, 0xd23b2f, 0, 8, 0, lh);
    this.box(3, 1, 3, 0x333333, 0, 16.5, 0, lh);
    this.lamp = this.box(1.6, 1.6, 1.6, 0xfff2a8, 0, 17.8, 0, lh);
    this.lamp.material = new THREE.MeshBasicMaterial({ color: 0xfff2a8 });
    this.box(10, 1, 3, 0x8f8b82, 0, 0.3, 4, lh);
    lh.position.set(-150, 0, -120); lh.userData.tag = 'lighthouse'; this.s.add(lh); this.tappable.push(lh);
    this.lighthouse = lh;
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(6, 70, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.beam.geometry.translate(0, -35, 0); this.beam.rotation.z = Math.PI / 2;
    const beamPivot = new THREE.Group(); beamPivot.position.set(0, 17.8, 0); beamPivot.add(this.beam); lh.add(beamPivot); this.beamPivot = beamPivot;
    // краны порта
    for (let i = 0; i < 4; i++) {
      const cr = new THREE.Group();
      this.box(1.2, 18, 1.2, 0xe0a030, 0, 9, 0, cr); this.box(14, 1, 1, 0xe0a030, 4, 18, 0, cr);
      cr.position.set(-230 + i * 18, 0, -40 - i * 8); cr.rotation.y = i; this.s.add(cr);
    }

    // кофейня «Coffee & Hot Dog» — киоск справа на набережной
    const k = new THREE.Group();
    this.box(6, 3.4, 4, 0x2e3e4f, 0, 1.7, 0, k);
    this.box(6.6, 0.4, 4.8, 0xf4efe6, 0, 3.6, 0.2, k);
    this.box(5, 1.2, 0.2, 0x2a1f18, 0, 2.2, 2.05, k);
    const signTex = this.textTexture('COFFEE & HOT DOG', '#ffcf5a', '#2a1f18');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.1), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 4.4, 2.21); k.add(sign);
    this.kioskLight = new THREE.PointLight(0xffc070, 0, 14); this.kioskLight.position.set(0, 2.5, 4); k.add(this.kioskLight);
    this.kioskWin = this.box(4.6, 1, 0.1, 0xffd28a, 0, 2.2, 2.12, k); this.kioskWin.material = new THREE.MeshBasicMaterial({ color: 0xffd28a });
    k.position.set(9, 0.1, 16); k.rotation.y = -0.35; k.userData.tag = 'coffee'; this.s.add(k); this.tappable.push(k);
    // фонари набережной
    this.lamps = [];
    for (let i = 0; i < 6; i++) {
      const x = -30 + i * 14;
      this.box(0.25, 4, 0.25, 0x222222, x, 2.4, 21);
      const b = this.box(0.7, 0.7, 0.7, 0xfff0c0, x, 4.6, 21); b.material = new THREE.MeshBasicMaterial({ color: 0x555555 }); this.lamps.push(b);
    }
    // лавочка
    this.box(3, .2, .8, 0x7a5236, -6, 1.2, 19); this.box(3, .8, .15, 0x7a5236, -6, 1.6, 19.4);
  }

  textTexture(txt, fg, bg) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 22;
    const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 128, 22);
    g.fillStyle = fg; g.font = 'bold 12px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 12);
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; return t;
  }

  // ---------- ОБЛАКА ----------
  buildClouds() {
    this.clouds = new THREE.Group(); this.s.add(this.clouds);
    this.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: .95, fog: false });
    for (let i = 0; i < 40; i++) {
      const c = new THREE.Group();
      const n = 3 + (Math.random() * 4 | 0);
      for (let j = 0; j < n; j++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(14 + Math.random() * 20, 5 + Math.random() * 6, 10 + Math.random() * 10), this.cloudMat);
        m.position.set(j * 10 - n * 5, Math.random() * 4, Math.random() * 8); c.add(m);
      }
      c.position.set((Math.random() - .5) * 900, 60 + Math.random() * 70, -100 - Math.random() * 600);
      c.userData.k = i / 40; this.clouds.add(c);
    }
  }

  // ---------- КОРАБЛИ ----------
  buildShips() {
    this.ships = [];
    const mk = (len, hull, top, z, speed, dir) => {
      const sh = new THREE.Group();
      this.box(len, 2, 4, hull, 0, 1, 0, sh);
      this.box(len * 0.25, 3, 3.4, top, -len * 0.3 * dir, 3.5, 0, sh);
      if (len > 20) for (let i = 0; i < 4; i++) this.box(len * 0.12, 2, 3.6, [0xc0392b, 0x2e86c1, 0xe0a030, 0x27ae60][i], len * (0.05 + i * 0.13) * dir - len * 0.05, 3, 0, sh);
      const l = this.box(.6, .6, .6, 0xff4444, len * 0.45 * dir, 5.5, 0, sh); l.material = new THREE.MeshBasicMaterial({ color: 0xff5555 });
      sh.position.set((Math.random() - .5) * 600, 0, z); sh.userData = { speed, dir, light: l };
      this.s.add(sh); this.ships.push(sh);
    };
    mk(46, 0x2b2b2b, 0xf0f0f0, -420, 2.2, 1);
    mk(30, 0x7a1f1f, 0xffffff, -300, -3, -1);
    mk(8, 0xf4efe6, 0x2e3e4f, -90, 1.4, 1); // катер
    // парусник
    const y = new THREE.Group(); this.box(6, 1, 2, 0xf4efe6, 0, .5, 0, y);
    const sail = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8, 3), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })); sail.position.y = 5; y.add(sail);
    y.position.set(40, 0, -140); y.userData = { speed: 1, dir: 1, sail: true }; this.s.add(y); this.ships.push(y);
  }

  // ---------- ЧАЙКИ ----------
  buildBirds() {
    this.birds = [];
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const w1 = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .35), m); w1.position.x = -.7; g.add(w1);
      const w2 = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .35), m); w2.position.x = .7; g.add(w2);
      g.userData = { w1, w2, r: 15 + Math.random() * 30, h: 8 + Math.random() * 12, s: .2 + Math.random() * .3, o: Math.random() * 6, cz: -20 - Math.random() * 30, tag: 'gull' };
      this.s.add(g); this.birds.push(g); this.tappable.push(g);
    }
  }

  // ---------- ДОЖДЬ / СНЕГ ----------
  buildPrecip() {
    const n = 1500, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - .5) * 80; p[i * 3 + 1] = Math.random() * 30; p[i * 3 + 2] = Math.random() * 40 - 25; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.precip = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfe2ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: .8 }));
    this.precip.visible = false; this.s.add(this.precip);
  }

  // ---------- ПАПА ----------
  buildDad() {
    this.dadTex = new THREE.CanvasTexture(drawDad('tshirt', false));
    this.dadTex.magFilter = this.dadTex.minFilter = THREE.NearestFilter;
    const m = new THREE.SpriteMaterial({ map: this.dadTex, transparent: true });
    this.dad = new THREE.Sprite(m); this.dad.scale.set(2.2, 3.3, 1); this.dad.position.set(-3, 1.7, 13.5);
    this.dad.userData.tag = 'dad'; this.s.add(this.dad); this.tappable.push(this.dad);
    // пар от кофе
    this.steam = [];
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffffff, transparent: true, opacity: .5 }));
      sp.scale.set(.12, .12, 1); this.s.add(sp); this.steam.push(sp);
    }
    this.dadKey = '';
  }

  setDad(outfit, rain) {
    const key = outfit + rain;
    if (key === this.dadKey) return; this.dadKey = key;
    this.dadTex.image = drawDad(outfit, rain); this.dadTex.needsUpdate = true;
  }

  // ---------- ОБНОВЛЕНИЕ ----------
  apply(s) { Object.assign(this.state, s); }

  palette() {
    const S = this.state, alt = S.sunAlt * 180 / Math.PI;
    const ov = clamp((S.cloud - 50) / 50); // пасмурность
    // ключевые палитры
    const night = { top: col('#060b1c'), hor: col('#14203a'), sea: col('#0a1626'), sun: col('#000000'), amb: .12 };
    const dawn = { top: col('#2d3f78'), hor: col('#ff9a5c'), sea: col('#2b3d5e'), sun: col('#ff7a3a'), amb: .45 };
    const gold = { top: col('#5a8fd0'), hor: col('#ffd1a0'), sea: col('#2f6a8a'), sun: col('#ffb060'), amb: .7 };
    const day = { top: col('#3a7fd0'), hor: col('#bfe3f5'), sea: col('#1f6488'), sun: col('#fff4d6'), amb: 1 };
    let A, B, t;
    if (alt < -8) { A = night; B = night; t = 0; }
    else if (alt < 0) { A = night; B = dawn; t = (alt + 8) / 8; }
    else if (alt < 8) { A = dawn; B = gold; t = alt / 8; }
    else if (alt < 25) { A = gold; B = day; t = (alt - 8) / 17; }
    else { A = day; B = day; t = 0; }
    const P = { top: mix(A.top, B.top, t), hor: mix(A.hor, B.hor, t), sea: mix(A.sea, B.sea, t), sun: mix(A.sun, B.sun, t), amb: lerp(A.amb, B.amb, t) };
    // пасмурно: серее и темнее
    const grey = col('#8a939c').multiplyScalar(clamp(P.amb * 1.1, .12, 1));
    P.top.lerp(grey, ov * .85); P.hor.lerp(grey.clone().multiplyScalar(1.1), ov * .75);
    P.sea.lerp(col('#3d4f5c').multiplyScalar(clamp(P.amb, .15, 1)), ov * .6);
    P.sunVis = 1 - ov * .9;
    if (S.fog) { P.hor.lerp(col('#b9c2c8').multiplyScalar(clamp(P.amb, .15, 1)), .8); P.top.lerp(P.hor, .6); }
    if (S.storm) { P.sea.lerp(col('#2b3a3f'), .5); }
    return P;
  }

  frame(dt) {
    this.t += dt; const t = this.t, S = this.state;
    const P = this.palette();
    const sd = new THREE.Vector3(-Math.cos(S.sunAz) * Math.cos(S.sunAlt), Math.sin(S.sunAlt), -Math.sin(S.sunAz) * Math.cos(S.sunAlt));
    this.skyU.top.value.copy(P.top); this.skyU.hor.value.copy(P.hor); this.skyU.sunDir.value.copy(sd);
    this.skyU.sunCol.value.copy(P.sun); this.skyU.glow.value = P.sunVis * clamp((S.sunAlt * 180 / Math.PI + 6) / 6);
    this.s.background = P.hor;
    this.fog.color.copy(P.hor);
    this.fog.near = S.fog ? 10 : 200; this.fog.far = S.fog ? 160 : (S.rain ? 700 : 1600);

    const day = clamp((S.sunAlt * 180 / Math.PI + 4) / 14);
    this.sunL.position.copy(sd).multiplyScalar(100);
    this.sunL.color.copy(P.sun.clone().lerp(col('#ffffff'), .4));
    this.sunL.intensity = clamp(S.sunAlt * 4, 0, 1.3) * P.sunVis + 0.05;
    this.hemi.intensity = .15 + P.amb * .75;
    this.hemi.color.copy(P.top).lerp(col('#ffffff'), .5);
    this.seaMat.color.copy(P.sea); this.seaMat.emissive.copy(P.sea).multiplyScalar(.22);
    this.cloudMat.color.copy(P.hor.clone().lerp(col('#ffffff'), .45 * P.amb)).lerp(P.sun, S.sunAlt < .2 && S.sunAlt > -.1 ? .35 : 0);

    // звёзды и луна
    const night = 1 - day;
    const deep = 1 - clamp((S.sunAlt * 180 / Math.PI + 12) / 9);
    this.stars.material.opacity = deep * (1 - clamp((S.cloud - 40) / 50)) * (S.fog ? 0 : 1);
    this.stars.rotation.y = t * 0.002;
    const md = new THREE.Vector3(-Math.cos(S.moonAz) * Math.cos(S.moonAlt), Math.sin(S.moonAlt), -Math.sin(S.moonAz) * Math.cos(S.moonAlt));
    this.moon.position.copy(md).multiplyScalar(1100); this.moon.lookAt(this.cam.position);
    this.moon.visible = S.moonAlt > -0.05; this.moon.material.opacity = (.25 + night * .75) * (1 - clamp((S.cloud - 60) / 40) * .8);

    // дорожка на воде
    const low = S.sunAlt > -0.02 && S.sunAlt < 0.5;
    const useMoon = !low && night > .7 && S.moonAlt > 0;
    const src = useMoon ? md : sd;
    this.glint.material.color.copy(useMoon ? col('#cfd8ff') : P.sun);
    this.glint.material.opacity = (low ? .35 * P.sunVis : useMoon ? .15 * (1 - S.cloud / 100) : 0);
    this.glint.position.x = -src.x / Math.max(.001, -src.z) * 300 * 0 + (-Math.cos(useMoon ? S.moonAz : S.sunAz)) * -300 * 0 + (Math.abs(src.z) > .01 ? (src.x / -src.z) * 300 : 0);

    this.updateSea(t);

    // облака: сколько видно — по облачности; дрейф по ветру
    const shown = S.cloud / 100;
    const b = (S.windDeg + 180) * Math.PI / 180;
    for (const c of this.clouds.children) {
      c.visible = c.userData.k < shown * 1.05;
      c.position.x += -Math.cos(b) * S.windMs * dt * 0.4; c.position.z += -Math.sin(b) * S.windMs * dt * 0.4;
      if (c.position.x > 450) c.position.x = -450; if (c.position.x < -450) c.position.x = 450;
      if (c.position.z > 0) c.position.z = -700; if (c.position.z < -750) c.position.z = -50;
      c.scale.y = S.cloud > 80 ? 1.6 : 1;
    }

    // корабли: в шторм катер и парусник уходят
    for (const sh of this.ships) {
      const u = sh.userData;
      sh.position.x += u.speed * dt; if (sh.position.x > 350) sh.position.x = -350; if (sh.position.x < -350) sh.position.x = 350;
      sh.position.y = this.waveH(sh.position.x, sh.position.z, t) * .8;
      sh.rotation.z = Math.sin(t * 1.3 + sh.position.x) * .04 * (1 + S.wave);
      if (u.light) u.light.visible = night > .4 && Math.sin(t * 3) > 0;
      if (sh.userData.sail || sh.position.z > -100) sh.visible = S.wave < 1.5 && S.windMs < 12;
    }

    // чайки
    for (const g of this.birds) {
      const u = g.userData, a = t * u.s + u.o;
      g.position.set(Math.cos(a) * u.r, u.h + Math.sin(a * 2) * 1.5, u.cz + Math.sin(a) * u.r * .5);
      g.rotation.y = -a; const f = Math.sin(t * 8 + u.o) * .5;
      u.w1.rotation.z = f; u.w2.rotation.z = -f;
      g.visible = S.windMs < 16 && !(night > .8);
    }

    // осадки
    this.precip.visible = S.rain || S.snow;
    if (this.precip.visible) {
      const p = this.precip.geometry.attributes.position;
      const fall = S.snow ? 3 : 28, drift = S.windMs * (S.snow ? .6 : .3);
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - fall * dt; let x = p.getX(i) - Math.cos(b) * drift * dt;
        if (y < 0) y += 30; if (x > 40) x -= 80; if (x < -40) x += 80;
        p.setY(i, y); p.setX(i, x);
      }
      p.needsUpdate = true;
      this.precip.material.size = S.snow ? 2.2 : 1.4; this.precip.material.color.set(S.snow ? 0xffffff : 0x9fb6d8);
    }

    // огни
    const lampsOn = night > .5;
    for (const l of this.lamps) l.material.color.set(lampsOn ? 0xffe6a0 : 0x555555);
    this.kioskLight.intensity = lampsOn ? 3 : 0;
    this.lamp.material.color.set(night > .3 ? 0xfff2a8 : 0x999988);
    this.beam.material.opacity = night > .4 ? .18 : 0; this.beamPivot.rotation.y = t * 1.2;

    // папа и пар от кофе
    this.setDad(S.outfit, S.rain);
    this.dad.position.y = 1.7 + (Math.sin(t * 2) > .95 ? .03 : 0);
    const cold = S.feels != null ? clamp((18 - S.feels) / 18) : .5;
    this.steam.forEach((sp, i) => {
      const k = ((t * .6 + i / 5) % 1);
      sp.position.set(this.dad.position.x + .85 + Math.sin(k * 6 + i) * .08 - Math.cos(b) * k * S.windMs * .04, this.dad.position.y + .15 + k * 1.0, this.dad.position.z + .1);
      sp.material.opacity = (1 - k) * .55 * cold * (S.outfit === 'swim' ? 0 : 1);
    });

    // камера: лёгкое покачивание, свайп поворачивает голову
    this.cam.position.y = 4.2 + Math.sin(t * .5) * .05;
    const look = new THREE.Vector3(Math.sin(this.yaw) * -1 * -1, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.cam.lookAt(this.cam.position.x + Math.sin(-this.yaw) * 10 * -1, this.cam.position.y + Math.tan(this.pitch) * 10, this.cam.position.z - Math.cos(this.yaw) * 10);

    this.r.render(this.s, this.cam);
  }
}
