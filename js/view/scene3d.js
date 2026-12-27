// Three.js 3B sahne: Minimal CAD estetiğinde kort (KÜRE-GEZEGEN ya da düz), Dünya + yıldızlar, robotlar,
// file, çizgiler, top + renkli uçuş izi, sekme işaretleri, tahmin çizgisi, ısı haritası, antrenman hedefleri.
// Düz kort koordinatları fizikle aynı: x = kort boyu, y = yukarı, z = en (metre).
// Küre kort: küre merkezi orijin; yüzey noktası (α,β) → dir(α,β)·Rc (sphere_court.js). Top/iz/tahmin 3B mutlak.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sphereDir, sphereAngles, sphereAngleBetween } from '../physics/sphere_court.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q1 = new THREE.Quaternion();
const _Z = new THREE.Vector3(0, 0, 1), _Y = new THREE.Vector3(0, 1, 0);
function dirOf(p) { const n = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / n, p[1] / n, p[2] / n]; }

const COL = {
  p1: 0x4fd1ff, p2: 0xff8a4c, ball: 0xe9ff4d, rail: 0x3d5f8c,
  line: 0xf2f7ff, grid: 0x1b3355, apron: 0x0a1526, ground: 0x050a13,
  body: 0x1a2c48, dark: 0x0b1424, metal: 0x6f86a6,
};
const SURFACE_COLORS = { hard: 0x12365c, regolith: 0x3c4149, clay: 0x7c3a28, grass: 0x1e4d34, energy: 0x143a52 };

function hashSeed(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngFrom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Scene3D {
  constructor(container) {
    this.container = container;
    this.cameraMode = 'orbit';
    this.clock = 0;
    this.world = null;
    this.T = { ball: null, robots: [], trajLine: null, predLine: null, predRing: null, bounceGroup: null, targetGroup: null, heatPlane: null };
    this._trajCap = 3000;
    this._lastBounceCount = -1;
    this._lastPredKey = '';
    this._targetsVisible = false;
    this._heatVisible = false;
    this.shape = 'flat'; this._idleDirs = null; this._idleFlat = null;
    this._sphereAtmo = null; this._matNet = null;
    this.fps = { dir: [0, 0, 1], yaw: 0, pitch: 0, eye: 1.52, side: -1 }; // 1. şahıs kamera durumu (HumanController besler)

    const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    renderer.setClearColor(0x02040a, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, (container.clientWidth || 800) / (container.clientHeight || 600), 0.08, 3e6);
    this.camera.position.set(30, 22, 40);
    this.orthoCam = new THREE.OrthographicCamera(-30, 30, 20, -10, 1, 400);
    this.orthoCam.position.set(0, 120, 0);
    this.orthoCam.up.set(0, 0, -1);
    this.orthoCam.lookAt(0, 0, 0);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495; this.controls.minDistance = 5; this.controls.maxDistance = 320;
    this.controls.zoomSpeed = 0.9; this.controls.rotateSpeed = 0.7; this.controls.panSpeed = 0.8;
    this.controls.target.set(0, 1, 0);
    // çift tık: serbest orbit görünümünü varsayılan kadraja sıfırla (küre ve düz kort)
    renderer.domElement.addEventListener('dblclick', () => { if (this.cameraMode === 'orbit') { this._orbitSaved = null; this._fitOrbit(true); } });

    // ışıklar
    const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x0a1120, 0.85);
    this.scene.add(hemi); this.hemi = hemi;
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(38, 62, 30); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    this.scene.add(sun); this.sun = sun;
    const rim = new THREE.DirectionalLight(0x4fd1ff, 0.5); rim.position.set(-40, 25, -35); this.scene.add(rim);
    // gezegenin altından/arkasından yumuşak dolgu ışığı (küre modunda açılır): serbest orbit'te her yön görünür kalsın
    const fill = new THREE.DirectionalLight(0x7fa6e8, 0.0); fill.position.set(-0.3, -0.8, -0.52); this.scene.add(fill); this.fill = fill;

    this.worldGroup = new THREE.Group(); this.scene.add(this.worldGroup);
    this.dynamicGroup = new THREE.Group(); this.scene.add(this.dynamicGroup);

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
  }

  // ------------------------------------------------------------------ dünya kurulumu
  /** Gezegen/kort değişince sahneyi yeniden kurar (küre-gezegen ya da düz kort). */
  setWorld(planet, court, surface) {
    this.planet = planet; this.court = court; this.surface = surface;
    this.shape = court && court.shape === 'sphere' ? 'sphere' : 'flat';
    this._orbitSaved = null;
    this._clearWorld();
    if (this.shape === 'sphere') { this._buildSphereWorld(planet, court, surface); return; }
    this._buildFlatWorld(planet, court, surface);
  }
  _clearWorld() {
    const disposeGroup = (g) => {
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const mats = Array.isArray(o.material) ? o.material : [o.material]; for (const m of mats) { if (m.map && m.map.isCanvasTexture) m.map.dispose(); m.dispose(); } } });
    };
    disposeGroup(this.worldGroup); disposeGroup(this.dynamicGroup);
    while (this.worldGroup.children.length) this.worldGroup.remove(this.worldGroup.children[0]);
    while (this.dynamicGroup.children.length) this.dynamicGroup.remove(this.dynamicGroup.children[0]);
    this.T = { ball: null, robots: [], trajLine: null, predLine: null, predRing: null, predDot: null, bounceGroup: null, targetGroup: null, heatPlane: null, aimRing: null, aimDot: null };
    this._idleDirs = null; this._idleFlat = null; this._predCap = 90;
    this._lastBounceCount = -1; this._lastPredKey = '';
  }
  _buildFlatWorld(planet, court, surface) {
    // eski dünyayı temizle
    const disposeGroup = (g) => {
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const mats = Array.isArray(o.material) ? o.material : [o.material]; for (const m of mats) { if (m.map && m.map.isCanvasTexture) m.map.dispose(); m.dispose(); } } });
    };
    disposeGroup(this.worldGroup);
    while (this.worldGroup.children.length) this.worldGroup.remove(this.worldGroup.children[0]);
    while (this.dynamicGroup.children.length) this.dynamicGroup.remove(this.dynamicGroup.children[0]);
    this.T = { ball: null, robots: [], trajLine: null, predLine: null, predRing: null, bounceGroup: null, targetGroup: null, heatPlane: null };
    this._lastBounceCount = -1; this._lastPredKey = '';

    const s = court.scale;
    const isEarth = /d(ü|u)nya|earth/i.test(planet.name || '');
    // --- gökyüzü: yıldızlar (+ Dünya ya da Güneş)
    this._buildSky(planet, isEarth);
    // --- zemin & ızgara
    const ground = new THREE.Mesh(new THREE.CircleGeometry(Math.max(180, court.arenaHalfX * 5), 64), new THREE.MeshStandardMaterial({ color: COL.ground, roughness: 1, metalness: 0 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true; this.worldGroup.add(ground);
    const gridExtent = Math.max(40, court.arenaHalfX * 2.4);
    const grid = new THREE.GridHelper(gridExtent, Math.round(gridExtent / Math.max(2, s * 2)), 0x16263f, 0x0d1a2d);
    grid.position.y = -0.02; grid.material.transparent = true; grid.material.opacity = 0.55; this.worldGroup.add(grid);

    // --- kort apronu (oyun alanı zemini)
    const apronMat = new THREE.MeshStandardMaterial({ color: COL.apron, roughness: 0.95, metalness: 0.02 });
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(court.arenaHalfX * 2, court.arenaHalfZ * 2), apronMat);
    apron.rotation.x = -Math.PI / 2; apron.position.y = 0.004; apron.receiveShadow = true; this.worldGroup.add(apron);
    // apronda ince CAD ızgarası (1 m'lik)
    {
      const pts = []; const gx = court.arenaHalfX, gz = court.arenaHalfZ; const step = 1;
      for (let x = -Math.floor(gx / step) * step; x <= gx; x += step) { pts.push(x, 0, -gz, x, 0, gz); }
      for (let z = -Math.floor(gz / step) * step; z <= gz; z += step) { pts.push(-gx, 0, z, gx, 0, z); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: COL.grid, transparent: true, opacity: 0.38 }));
      lines.position.y = 0.008; this.worldGroup.add(lines);
    }
    // --- oyun zemini (çiftler alanı)
    const surfColor = SURFACE_COLORS[surface?.id] ?? SURFACE_COLORS.hard;
    const courtMat = new THREE.MeshStandardMaterial({ color: surfColor, roughness: surface?.id === 'energy' ? 0.5 : 0.92, metalness: 0.04, emissive: surface?.id === 'energy' ? 0x072033 : 0x000000, emissiveIntensity: 0.4 });
    const courtMesh = new THREE.Mesh(new THREE.PlaneGeometry(court.halfLength * 2 + court.lineWidth, court.halfDoubles * 2 + court.lineWidth), courtMat);
    courtMesh.rotation.x = -Math.PI / 2; courtMesh.position.y = 0.012; courtMesh.receiveShadow = true; this.worldGroup.add(courtMesh);
    // --- çizgiler
    this._buildLines(court);
    // --- file + direkler
    this._buildNet(court);
    // --- arena sınırı (kesikli çerçeve)
    {
      const y = 0.6; const ax = court.arenaHalfX, az = court.arenaHalfZ;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-ax, y, -az), new THREE.Vector3(ax, y, -az), new THREE.Vector3(ax, y, az), new THREE.Vector3(-ax, y, az), new THREE.Vector3(-ax, y, -az),
        new THREE.Vector3(-ax, 0.02, -az), new THREE.Vector3(-ax, y, -az), new THREE.Vector3(ax, 0.02, -az), new THREE.Vector3(ax, y, -az),
        new THREE.Vector3(ax, 0.02, az), new THREE.Vector3(ax, y, az), new THREE.Vector3(-ax, 0.02, az), new THREE.Vector3(-ax, y, az),
      ]);
      const l = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: COL.rail, dashSize: 1.2, gapSize: 0.8, transparent: true, opacity: 0.65 }));
      l.computeLineDistances(); this.worldGroup.add(l);
    }
    // --- robotlar
    this.T.robots = [this._makeRobot(COL.p1, -1), this._makeRobot(COL.p2, 1)];
    for (const r of this.T.robots) { r.root.position.set(r.side * (court.halfLength + 0.6), 0, 0); this.dynamicGroup.add(r.root); }
    // --- top
    this._buildBall();
    // --- dinamik öğeler: iz, tahmin, sekmeler, ısı, hedefler
    this._buildDynamicHelpers(court);
    // gölge kamerası kapsamı
    const sc = Math.max(court.arenaHalfX, court.arenaHalfZ) + 8;
    const cam = this.sun.shadow.camera; cam.left = -sc; cam.right = sc; cam.top = sc; cam.bottom = -sc; cam.near = 1; cam.far = 400; cam.updateProjectionMatrix();
    this.sun.position.set(38, 62, 30).setLength(Math.max(120, sc * 1.8));
    this.sun.target.position.set(0, 0, 0); this.worldGroup.add(this.sun.target);

    // düz kort: ışıklar varsayılan, orbit yalnızca ufkun üstünde (kameranın zemine girmemesi için)
    if (this.hemi) { this.hemi.groundColor.setHex(0x0a1120); this.hemi.intensity = 0.85; }
    if (this.fill) this.fill.intensity = 0;
    this.controls.minPolarAngle = 0; this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 5; this.controls.maxDistance = 320; this.controls.enablePan = true;
    this._idleFlat = [court.homePos(0), court.homePos(1)];
    this._fitOrbit(true);
    this.resize();
  }

  // ================================================================== KÜRE KORT DÜNYASI
  /** (α,β) dikdörtgeni üzerinde küre yüzey parçası: uv = (u∈[0,1] α boyunca, v∈[0,1] β boyunca). */
  _sphereGridGeometry(R, a0, a1, b0, b1, segA = 48, segB = 32, off = 0, uvFn = null) {
    const pos = [], nor = [], uv = [], idx = [];
    for (let j = 0; j <= segB; j++) {
      const v = j / segB, beta = b0 + (b1 - b0) * v;
      for (let i = 0; i <= segA; i++) {
        const u = i / segA, alpha = a0 + (a1 - a0) * u;
        const d = sphereDir(alpha, beta);
        pos.push(d[0] * (R + off), d[1] * (R + off), d[2] * (R + off));
        nor.push(d[0], d[1], d[2]);
        if (uvFn) uv.push(...uvFn(u, v, alpha, beta)); else uv.push(u, v);
        if (i < segA && j < segB) {
          const a = j * (segA + 1) + i, b = a + 1, c = a + segA + 1, e = c + 1;
          idx.push(a, b, c, b, e, c);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }

  /**
   * TÜM GEZEGEN KORT dokusu (equirectangular): x = (α+90°)/180°, y = (β+180°)/360°.
   * Zemin = seçilen kort zemini; ince enlem/boylam CAD ızgarası + beyaz işaretler: ekvator (file hattı),
   * iki servis yayı (α = ±αS), iki başlangıç meridyeni (β = 0° ve ±180° kesim) ve kutup halkaları.
   */
  _sphereCourtTexture(court, surface) {
    const W = 2048, H = 1024, PI = Math.PI, DEG = PI / 180;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const px = (a) => (a + PI / 2) / PI * W, py = (b) => (b + PI) / (2 * PI) * H;
    const col = SURFACE_COLORS[surface?.id] ?? SURFACE_COLORS.hard;
    const cr = (col >> 16) & 255, cg = (col >> 8) & 255, cb = col & 255;
    g.fillStyle = `rgb(${cr},${cg},${cb})`; g.fillRect(0, 0, W, H);
    // hafif prosedürel doku (düşük kontrast benekler)
    const rnd = rngFrom(hashSeed(this.planet?.name || 'moon') ^ 0x51f3);
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * W, y = rnd() * H, r = 1 + rnd() * 6;
      g.fillStyle = rnd() < 0.5 ? `rgba(${Math.min(255, cr + 40)},${Math.min(255, cg + 50)},${Math.min(255, cb + 60)},0.045)` : 'rgba(0,0,0,0.055)';
      g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill();
    }
    // ince lat/long CAD ızgarası (α: 6°, β: 12°)
    g.lineWidth = 1;
    for (let a = -84; a <= 84; a += 6) { const x = px(a * DEG); g.strokeStyle = 'rgba(8,22,44,0.30)'; g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
    for (let b = -174; b <= 174; b += 12) { const y = py(b * DEG); g.strokeStyle = 'rgba(8,22,44,0.26)'; g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
    // beyaz işaretler (tüm gezegen = kort)
    const vline = (x, w, alpha = 0.9) => { g.fillStyle = `rgba(242,247,255,${alpha})`; g.fillRect(Math.round(x - w / 2), 0, w, H); };
    const hline = (y, w, alpha = 0.9) => { g.fillStyle = `rgba(242,247,255,${alpha})`; g.fillRect(0, Math.round(y - w / 2), W, w); };
    // kutup halkaları (kutuplara 2.2° kala) + başlangıç meridyenleri (β=0 ön, β=±180 kesim)
    for (const sg of [-1, 1]) vline(px(sg * (PI / 2 - 2.2 * DEG)), 3, 0.55);
    hline(py(0), 3, 0.8); hline(2, 4, 0.6); hline(H - 2, 4, 0.6);
    // servis yayları (ekvatordan ±αS)
    for (const sg of [-1, 1]) vline(px(sg * court.serviceAlpha), 3, 0.8);
    // ekvator çizgisi (file çitinin altında)
    vline(W / 2, 5, 0.9);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return tex;
  }

  /** Ekvator file çiti: x=0 düzleminde Rc ≤ ρ ≤ Rc+hNet halkası; uv: u çevre boyunca, v dışa doğru. */
  _makeNetRingGeometry(Rc, hNet, segs = 288) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const b = -Math.PI + 2 * Math.PI * i / segs; const sb = Math.sin(b), cb = Math.cos(b);
      pos.push(0, Rc * sb, Rc * cb, 0, (Rc + hNet) * sb, (Rc + hNet) * cb);
      uv.push(i / segs, 0, i / segs, 1);
      if (i < segs) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }

  _buildSphereWorld(planet, court, surface) {
    const Rc = court.Rc, hNet = court.netHeight;
    const isEarth = /d(ü|u)nya|earth/i.test(planet.name || '');
    this._buildSky(planet, isEarth);

    // --- TÜM GEZEGEN = KORT: tek parça küre; yüzey dokusu saha zemini + işaretler (ekvator, servis yayları, meridyenler)
    const courtMat = new THREE.MeshStandardMaterial({
      map: this._sphereCourtTexture(court, surface), color: 0xffffff, roughness: surface?.id === 'energy' ? 0.5 : 0.92, metalness: 0.04,
      emissive: surface?.id === 'energy' ? 0x072033 : 0x000000, emissiveIntensity: 0.35,
    });
    // uv: u → α (P1 kutbu → P2 kutbu), v → 1 − (β+π)/2π; doku canvas'ı y=(β+π)/2π ile çizildiğinden flipY ile eşleşir
    const planetMesh = new THREE.Mesh(this._sphereGridGeometry(Rc, -Math.PI / 2, Math.PI / 2, -Math.PI, Math.PI, 144, 96, 0, (u, v) => [u, 1 - v]), courtMat);
    planetMesh.receiveShadow = true; this.worldGroup.add(planetMesh);
    // --- ince kubbe atmosferi (atmosfer açıksa görünür ışık halesi)
    if (planet.atmosphere && planet.atmosphere.enabled) {
      const halo = new THREE.Mesh(new THREE.SphereGeometry(Rc * 1.085, 48, 32), new THREE.MeshBasicMaterial({ color: 0x4fd1ff, transparent: true, opacity: 0.05, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.renderOrder = -1; this.worldGroup.add(halo); this._sphereAtmo = halo;
    } else this._sphereAtmo = null;

    // --- ekvator file çiti (x=0 halkası)
    {
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const g = cv.getContext('2d');
      g.clearRect(0, 0, 1024, 128);
      g.strokeStyle = 'rgba(205, 225, 250, 0.62)'; g.lineWidth = 1.2;
      for (let x = 0; x <= 1024; x += 8) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, 128); g.stroke(); }
      for (let y = 0; y <= 128; y += 8) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(1024, y + 0.5); g.stroke(); }
      g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, 1024, 9);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.02 });
      const mesh = new THREE.Mesh(this._makeNetRingGeometry(Rc, hNet, 288), mat); mesh.name = 'NetRing'; mesh.renderOrder = 2; this.worldGroup.add(mesh);
      const rimMat = new THREE.MeshBasicMaterial({ color: 0xffb066 });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(Rc + hNet, 0.045, 8, 256), rimMat); rim.rotation.y = Math.PI / 2; this.worldGroup.add(rim);
      const rim2 = new THREE.Mesh(new THREE.TorusGeometry(Rc + 0.04, 0.035, 8, 256), new THREE.MeshBasicMaterial({ color: 0xe8f0ff })); rim2.rotation.y = Math.PI / 2; this.worldGroup.add(rim2);
      // orta gergi halkası
      const rim3 = new THREE.Mesh(new THREE.TorusGeometry(Rc + hNet * 0.5, 0.014, 6, 256), new THREE.MeshBasicMaterial({ color: 0xdfe9f7, transparent: true, opacity: 0.55 })); rim3.rotation.y = Math.PI / 2; this.worldGroup.add(rim3);
    }
    // --- robotlar (küre yüzeyinde, manyetik tabanlar)
    this.T.robots = [this._makeRobot(COL.p1, -1), this._makeRobot(COL.p2, 1)];
    for (const r of this.T.robots) r.root.scale.setScalar(1.3); // küçük gezegende daha görünür
    this._idleDirs = [court.homeDir(0), court.homeDir(1)];
    for (let i = 0; i < 2; i++) {
      const r = this.T.robots[i]; this.dynamicGroup.add(r.root);
      this._placeRobotSphere(r, this._idleDirs[i], 0, i);
    }
    // --- top
    this._buildBall(); this.T.ball.scale.setScalar(1.3);
    // --- dinamik yardımcılar
    this._buildDynamicHelpersSphere(court);
    // gölge kamerası (küre çevresini kapsar)
    const sc = Rc * 1.85;
    const cam = this.sun.shadow.camera; cam.left = -sc; cam.right = sc; cam.top = sc; cam.bottom = -sc; cam.near = 1; cam.far = Rc * 12; cam.updateProjectionMatrix();
    this.sun.position.set(0.42, 0.78, 0.62).normalize().multiplyScalar(Rc * 4.2);
    this.sun.target.position.set(0, 0, 0); this.worldGroup.add(this.sun.target);
    // orbit kontrolleri küreye göre
    // Işık: alt/arka taraf da okunur olsun (gece tarafı için yumuşak dolgu + daha açık zemin tonu)
    if (this.hemi) { this.hemi.groundColor.setHex(0x24395c); this.hemi.intensity = 0.95; }
    if (this.fill) this.fill.intensity = 0.95;
    // SERBEST ORBIT (küre): gezegen merkezi etrafında her yöne (üstten, alttan, arkadan) dönüş + yüzeye yakın zoom
    this.controls.minPolarAngle = 0.02; this.controls.maxPolarAngle = Math.PI - 0.02;
    this.controls.minDistance = Rc * 1.06; this.controls.maxDistance = Rc * 20;
    this.controls.target.set(0, 0, 0); this.controls.rotateSpeed = 0.7; this.controls.zoomSpeed = 1.0;
    this.controls.enablePan = true;
    this._sphereAtmo && (this._sphereAtmo.visible = true);
    this._fitOrbit(true);
    this.resize();
  }

  _buildDynamicHelpersSphere(court) {
    const Rc = court.Rc;
    // uçuş izi
    const pos = new Float32Array(this._trajCap * 3), col = new Float32Array(this._trajCap * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }));
    line.frustumCulled = false; this.dynamicGroup.add(line); this.T.trajLine = line;
    // tahmin çizgisi (3B noktalar)
    const NP = 140;
    const pgeo = new THREE.BufferGeometry(); pgeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * NP), 3)); pgeo.setDrawRange(0, 0);
    const pline = new THREE.Line(pgeo, new THREE.LineDashedMaterial({ color: 0x9be8ff, dashSize: 0.42, gapSize: 0.3, transparent: true, opacity: 0.9 }));
    pline.frustumCulled = false; pline.visible = false; this.dynamicGroup.add(pline); this.T.predLine = pline; this._predCap = NP;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 40), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.visible = false; this.dynamicGroup.add(ring); this.T.predRing = ring;
    this.T.predDot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    this.T.predDot.visible = false; this.dynamicGroup.add(this.T.predDot);
    this.T.bounceGroup = new THREE.Group(); this.dynamicGroup.add(this.T.bounceGroup);
    // ısı haritası: tüm gezegen kabuğu (equirect doku app'ten gelir; aynı uv eşlemesi)
    const heat = new THREE.Mesh(this._sphereGridGeometry(Rc + 0.04, -Math.PI / 2, Math.PI / 2, -Math.PI, Math.PI, 96, 64, 0, (u, v) => [u, 1 - v]), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide }));
    heat.visible = false; heat.renderOrder = 1; this.dynamicGroup.add(heat); this.T.heatPlane = heat;
    // 1. şahıs nişan işareti (hedef halkası; yeşil = rakip yarımküre, kırmızı = geçersiz)
    const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.66, 44), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
    aimRing.visible = false; this.dynamicGroup.add(aimRing); this.T.aimRing = aimRing;
    const aimDot = new THREE.Mesh(new THREE.CircleGeometry(0.14, 18), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
    aimDot.visible = false; this.dynamicGroup.add(aimDot); this.T.aimDot = aimDot;
    this.T.targetGroup = new THREE.Group(); this.T.targetGroup.visible = false; this.dynamicGroup.add(this.T.targetGroup);
  }

  /** Robotu küre yüzeyine yerleştirir: ayaklar dir·(Rc+…), yukarı = radyal, ön = fileye doğru (∓eAlpha). */
  _placeRobotSphere(r, dir, swing, i, bob = 0) {
    const c = this.court; if (!c || c.shape !== 'sphere') return;
    const ang = sphereAngles(dir), f = c.frame(ang.alpha, ang.beta);
    const toNet = r.side < 0 ? 1 : -1;
    const fx = f.eAlpha[0] * toNet, fy = f.eAlpha[1] * toNet, fz = f.eAlpha[2] * toNet;
    // right = forward × up
    const rx = fy * dir[2] - fz * dir[1], ry = fz * dir[0] - fx * dir[2], rz = fx * dir[1] - fy * dir[0];
    _m4.makeBasis(_v1.set(fx, fy, fz), _v2.set(dir[0], dir[1], dir[2]), _v3.set(rx, ry, rz));
    r.root.quaternion.setFromRotationMatrix(_m4);
    const rad = c.Rc + 0.035 + bob;
    r.root.position.set(dir[0] * rad, dir[1] * rad, dir[2] * rad);
    void swing; void i;
  }

  /** Antrenman hedefleri (küre yüzeyinde halkalar). */
  _setTargetsSphere(targets, activeIdx) {
    const c = this.court, Rc = c.Rc, grp = this.T.targetGroup;
    targets.forEach((tg, i) => {
      const active = i === activeIdx, col = active ? 0x45d483 : 0x4fd1ff;
      const d = tg.dir; const chord = 2 * Rc * Math.sin((tg.r / Rc) / 2);
      const q = new THREE.Quaternion().setFromUnitVectors(_Z, _v1.set(d[0], d[1], d[2]).clone());
      const rad = Rc + 0.06;
      const ring = new THREE.Mesh(new THREE.RingGeometry(chord * 0.86, chord, 44), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: active ? 0.95 : 0.5, side: THREE.DoubleSide, depthWrite: false }));
      ring.position.set(d[0] * rad, d[1] * rad, d[2] * rad); ring.quaternion.copy(q); grp.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(chord * 0.84, 36), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: active ? 0.16 : 0.05, side: THREE.DoubleSide, depthWrite: false }));
      disc.position.copy(ring.position); disc.quaternion.copy(q); grp.add(disc);
      const f = c.frameOfDir(d), cb = chord * 0.35;
      const cross = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(d[0] * rad + f.eBeta[0] * cb, d[1] * rad + f.eBeta[1] * cb, d[2] * rad + f.eBeta[2] * cb),
        new THREE.Vector3(d[0] * rad - f.eBeta[0] * cb, d[1] * rad - f.eBeta[1] * cb, d[2] * rad - f.eBeta[2] * cb),
        new THREE.Vector3(d[0] * rad + f.eAlpha[0] * cb, d[1] * rad + f.eAlpha[1] * cb, d[2] * rad + f.eAlpha[2] * cb),
        new THREE.Vector3(d[0] * rad - f.eAlpha[0] * cb, d[1] * rad - f.eAlpha[1] * cb, d[2] * rad - f.eAlpha[2] * cb),
      ]), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.8 }));
      grp.add(cross);
      if (active) {
        const h = Rc * 0.32;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(chord * 0.8, chord * 0.8, h, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
        beam.position.set(d[0] * (Rc + h / 2), d[1] * (Rc + h / 2), d[2] * (Rc + h / 2));
        beam.quaternion.setFromUnitVectors(_Y, _v1.set(d[0], d[1], d[2]).clone()); grp.add(beam);
      }
    });
  }

  /** Boşta (menü/önizleme) robot konumları — aktif şekle uygun. */
  idleRobots() {
    if (this.shape === 'sphere' && this._idleDirs) return this._idleDirs.map((d) => ({ dir: d, swing: 0 }));
    if (this._idleFlat) return this._idleFlat.map((h) => ({ x: h[0], z: h[1], swing: 0 }));
    return [];
  }

  _buildSky(planet, isEarth) {
    const rnd = rngFrom(hashSeed(planet.name || 'moon') ^ 0xabcde);
    const N = 2200; const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = 6e5; const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(th); pos[i * 3 + 1] = r * u * Math.abs(u) * 0.9 + r * u * 0.1; pos[i * 3 + 2] = r * s * Math.sin(th);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfe4ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
    stars.frustumCulled = false; this.worldGroup.add(stars);

    if (!isEarth) {
      // Dünya: prosedürel "mavi bilye" (Ay'dan görünüm) — kameranın baktığı arka yöne yerleştir
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
      g.fillStyle = '#123a78'; g.fillRect(0, 0, 256, 128);
      const blades = ['#2c7a4b', '#3a8a55', '#6d8a4e', '#b09a6a'];
      for (let i = 0; i < 26; i++) {
        g.fillStyle = blades[i % blades.length]; g.globalAlpha = 0.9;
        const cx = rnd() * 256, cy = 20 + rnd() * 88, rx = 8 + rnd() * 26, ry = 5 + rnd() * 14;
        g.beginPath(); g.ellipse(cx, cy, rx, ry, rnd() * 3, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 0.55; g.fillStyle = '#ffffff';
      for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(rnd() * 256, 10 + rnd() * 108, 12 + rnd() * 22, 2 + rnd() * 4, rnd() * 3, 0, Math.PI * 2); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = '#f2f8ff';
      g.beginPath(); g.ellipse(128, 2, 140, 10, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(128, 126, 140, 10, 0, 0, Math.PI * 2); g.fill();
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
      const dir = new THREE.Vector3(-0.62, 0.34, -0.71).normalize();
      earth.position.copy(dir.multiplyScalar(210000)); earth.scale.setScalar(13500);
      earth.rotation.z = 0.35; earth.rotation.y = 0.6;
      this.worldGroup.add(earth);
      // hafif mavi hale
      const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const g2 = c2.getContext('2d');
      const gr = g2.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, 'rgba(110,170,255,0.55)'); gr.addColorStop(0.55, 'rgba(70,130,240,0.22)'); gr.addColorStop(1, 'rgba(40,90,200,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c2), transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
      glow.position.copy(dir.clone().multiplyScalar(210000)); glow.scale.setScalar(13500 * 3.4); this.worldGroup.add(glow);
    } else {
      // Dünya gökyüzü: parlak Güneş halesi
      const c2 = document.createElement('canvas'); c2.width = c2.height = 128; const g2 = c2.getContext('2d');
      const gr = g2.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(255,250,230,1)'); gr.addColorStop(0.25, 'rgba(255,230,160,0.55)'); gr.addColorStop(1, 'rgba(255,200,90,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c2), transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
      glow.position.set(-0.5, 0.42, -0.75).normalize().multiplyScalar(300000); glow.scale.setScalar(70000); this.worldGroup.add(glow);
    }
  }

  _addStripe(court, x1, z1, x2, z2, w, color = COL.line, y = 0.03) {
    const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L + w, w), new THREE.MeshBasicMaterial({ color }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(dz, dx);
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    this.worldGroup.add(m); return m;
  }

  _buildLines(court) {
    const lw = court.lineWidth, hl = court.halfLength, hs = court.halfSingles, hd = court.halfDoubles, sl = court.serviceLine;
    // tekler & çiftler yan çizgileri
    for (const z of [-hs, hs, -hd, hd]) this._addStripe(court, -hl, z, hl, z, lw);
    // baseline'lar
    for (const x of [-hl, hl]) this._addStripe(court, x, -hd, x, hd, lw);
    // servis çizgileri
    for (const x of [-sl, sl]) this._addStripe(court, x, -hs, x, hs, lw);
    // orta servis çizgisi
    this._addStripe(court, -sl, 0, sl, 0, lw);
    // orta işaretleri
    for (const x of [-hl, hl]) this._addStripe(court, x, -0.09 * Math.sqrt(court.scale), x, 0.09 * Math.sqrt(court.scale), lw);
    // file hattı (hafif)
    this._addStripe(court, 0, -hd, 0, hd, lw * 0.6, 0x9fb6d6, 0.022);
    // dış çerçeve ince (apron sınırı)
    const ax = court.arenaHalfX, az = court.arenaHalfZ;
    for (const [a, b, c, d] of [[-ax, -az, ax, -az], [ax, -az, ax, az], [ax, az, -ax, az], [-ax, az, -ax, -az]]) this._addStripe(court, a, b, c, d, 0.06, COL.rail, 0.018);
  }

  _buildNet(court) {
    const nw = court.netHalfWidth;
    const postMat = new THREE.MeshStandardMaterial({ color: COL.metal, metalness: 0.7, roughness: 0.35 });
    for (const z of [-nw, nw]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, court.netPost + 0.06, 12), postMat);
      post.position.set(0, (court.netPost + 0.06) / 2, z); post.castShadow = true; this.worldGroup.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshStandardMaterial({ color: COL.p2, emissive: COL.p2, emissiveIntensity: 0.5 }));
      cap.position.set(0, court.netPost + 0.08, z); this.worldGroup.add(cap);
    }
    // file yüzeyi: özel geometri (üst kenar z'ye göre sarkar) + örgü dokusu
    const N = 40; const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const z = -nw + (2 * nw) * i / N; const top = court.netHeightAt(z);
      pos.push(0, 0.035, z, 0, top, z); uv.push(i / N, 0, i / N, 1);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const g = cv.getContext('2d');
    g.clearRect(0, 0, 1024, 128);
    g.strokeStyle = 'rgba(205, 225, 250, 0.62)'; g.lineWidth = 1.2;
    for (let x = 0; x <= 1024; x += 8) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, 128); g.stroke(); }
    for (let y = 0; y <= 128; y += 8) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(1024, y + 0.5); g.stroke(); }
    g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, 1024, 11);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.02 });
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'Net'; mesh.renderOrder = 2; this.worldGroup.add(mesh);
    // file alt şeridi
    const band = new THREE.Mesh(new THREE.PlaneGeometry(2 * nw, 0.035), new THREE.MeshBasicMaterial({ color: 0xdfe9f7 }));
    band.rotation.y = Math.PI / 2; band.position.set(0, 0.05, 0); this.worldGroup.add(band);
  }

  _makeRobot(accent, side) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: COL.body, metalness: 0.55, roughness: 0.42 });
    const darkMat = new THREE.MeshStandardMaterial({ color: COL.dark, metalness: 0.4, roughness: 0.6 });
    const accMat = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.1, roughness: 0.4, metalness: 0.2 });
    const metalMat = new THREE.MeshStandardMaterial({ color: COL.metal, metalness: 0.8, roughness: 0.3 });
    const add = (mesh, parent = g) => { mesh.castShadow = true; parent.add(mesh); return mesh; };
    // ayaklar (manyetik tabanlar)
    for (const z of [-0.16, 0.16]) {
      const pad = add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.07, 16), darkMat)); pad.position.set(0.02, 0.045, z);
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 8, 24), accMat)); ring.rotation.x = Math.PI / 2; ring.position.set(0.02, 0.085, z);
      const leg = add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.56, 12), bodyMat)); leg.position.set(0, 0.4, z);
      const knee = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), darkMat)); knee.position.set(0, 0.62, z);
    }
    // gövde
    const hips = add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.42), darkMat)); hips.position.set(0, 0.72, 0);
    const torso = add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.52, 0.44), bodyMat)); torso.position.set(0, 1.02, 0);
    const chest = add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.26, 0.26), accMat)); chest.position.set(0.165, 1.06, 0);
    const chest2 = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.3), darkMat)); chest2.position.set(0.16, 0.84, 0);
    // boyun & kafa
    const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 10), darkMat)); neck.position.set(0, 1.31, 0);
    const head = add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.17, 0.24), bodyMat)); head.position.set(0.01, 1.43, 0);
    const visor = add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, 0.17), accMat)); visor.position.set(0.125, 1.44, 0);
    const ant = add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), metalMat)); ant.position.set(-0.06, 1.58, 0.08);
    // omuzlar
    const shoulders = [];
    for (const z of [-0.26, 0.26]) {
      const sh = add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), darkMat)); sh.position.set(0, 1.2, z);
      const ear = add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.03), accMat)); ear.position.set(0, 1.2, z * 1.24);
      shoulders.push(sh);
    }
    // sol kol (denge için hafif sallanır)
    const leftArm = new THREE.Group(); leftArm.position.set(0, 1.2, -0.27); g.add(leftArm);
    const lUpper = add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.46, 10), bodyMat), leftArm); lUpper.position.set(0.02, -0.22, -0.02); lUpper.rotation.x = -0.12;
    const lFore = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.4, 10), darkMat), leftArm); lFore.position.set(0.2, -0.5, -0.05); lFore.rotation.z = 1.1;
    // sağ kol + raket (vuruş kolu)
    const rightArm = new THREE.Group(); rightArm.position.set(0, 1.2, 0.27); g.add(rightArm);
    const rUpper = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.5, 10), bodyMat), rightArm); rUpper.position.set(0.12, -0.26, 0.04); rUpper.rotation.z = 0.5;
    const rFore = add(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.44, 10), darkMat), rightArm); rFore.position.set(0.34, -0.56, 0.08); rFore.rotation.z = 1.15;
    const racket = new THREE.Group(); racket.position.set(0.58, -0.72, 0.1); racket.rotation.z = 0.15; rightArm.add(racket);
    const handle = add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.32, 10), darkMat), racket); handle.rotation.z = Math.PI / 2; handle.position.set(0.06, 0, 0);
    const frame = add(new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.018, 8, 28), accMat), racket); frame.position.set(0.4, 0, 0); frame.scale.set(1.22, 1, 1); frame.rotation.x = Math.PI / 2;
    frame.rotation.set(Math.PI / 2, 0, 0); // raket yüzeyi yatay-x düzleminde (vuruş yüzü +x'e bakar)
    const frame2 = add(new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.018, 8, 28), accMat), racket); frame2.position.set(0.4, 0, 0); frame2.scale.set(1.22, 1, 1); frame2.rotation.x = Math.PI / 2; frame2.rotation.z = Math.PI / 2; // dikey çember
    frame.visible = false; // ince tek çember yeterli (dikey)
    const strings = new THREE.Group(); strings.position.set(0.4, 0, 0); racket.add(strings);
    for (let k = -3; k <= 3; k++) {
      const zz = k * 0.05; const h = Math.sqrt(Math.max(0.01, 0.175 * 0.175 - zz * zz));
      const v = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-h * 1.22, 0, zz), new THREE.Vector3(h * 1.22, 0, zz)]), new THREE.LineBasicMaterial({ color: 0xdfe9f7, transparent: true, opacity: 0.5 }));
      strings.add(v);
      const hx = k * 0.055; const hh = Math.sqrt(Math.max(0.01, 0.175 * 0.175 - hx * hx));
      const v2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(hx, -hh, 0), new THREE.Vector3(hx, hh, 0)]), new THREE.LineBasicMaterial({ color: 0xdfe9f7, transparent: true, opacity: 0.5 }));
      v2.rotation.x = Math.PI / 2; v2.position.set(hx, 0, 0); strings.add(v2);
    }
    if (side > 0) g.rotation.y = Math.PI; // P2 −x yönüne bakar
    // gölge için zemine bağlı koyu disk (yumuşak temas gölgesi)
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.035; g.add(blob);
    // zeminde takım halkası (uzaktan da seçilebilsin)
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.6, 36), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.042; g.add(halo);
    g.scale.setScalar(1.12);
    return { root: g, side, rightArm, leftArm, racket, accMat, swing: 0, lastSwing: 0, lastShot: 'flat', visible: true };
  }

  _buildBall() {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), new THREE.MeshStandardMaterial({ color: COL.ball, emissive: 0xc8e600, emissiveIntensity: 1.25, roughness: 0.35, metalness: 0.1 }));
    ball.castShadow = true; this.dynamicGroup.add(ball);
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,220,0.95)'); gr.addColorStop(0.35, 'rgba(230,255,110,0.55)'); gr.addColorStop(1, 'rgba(200,230,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
    glow.scale.setScalar(1.1); ball.add(glow);
    this.T.ball = ball; this.T.ballGlow = glow;
  }

  _buildDynamicHelpers(court) {
    // uçuş izi
    const pos = new Float32Array(this._trajCap * 3), col = new Float32Array(this._trajCap * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }));
    line.frustumCulled = false; this.dynamicGroup.add(line); this.T.trajLine = line;
    // tahmin çizgisi
    const pgeo = new THREE.BufferGeometry(); pgeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 90), 3)); pgeo.setDrawRange(0, 0);
    const pline = new THREE.Line(pgeo, new THREE.LineDashedMaterial({ color: 0x9be8ff, dashSize: 0.42, gapSize: 0.3, transparent: true, opacity: 0.9 }));
    pline.frustumCulled = false; pline.visible = false; this.dynamicGroup.add(pline); this.T.predLine = pline;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 40), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; ring.visible = false; this.dynamicGroup.add(ring); this.T.predRing = ring;
    this.T.predDot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.9, depthWrite: false }));
    this.T.predDot.rotation.x = -Math.PI / 2; this.T.predDot.position.y = 0.052; this.T.predDot.visible = false; this.dynamicGroup.add(this.T.predDot);
    // sekme işaretleri grubu
    this.T.bounceGroup = new THREE.Group(); this.dynamicGroup.add(this.T.bounceGroup);
    // ısı haritası düzlemi
    const heatGeo = new THREE.PlaneGeometry(1, 1);
    const heat = new THREE.Mesh(heatGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide }));
    heat.rotation.x = -Math.PI / 2; heat.position.y = 0.04; heat.visible = false; heat.renderOrder = 1; this.dynamicGroup.add(heat); this.T.heatPlane = heat;
    void court;
  }

  // ------------------------------------------------------------------ dışarıdan veri güncellemeleri
  /** Isı haritası canvas'ını (engine.heat'ten app üretir) doku olarak bağlar. */
  setHeatCanvas(canvas, bounds) {
    const plane = this.T.heatPlane; if (!plane) return;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    if (plane.material.map) plane.material.map.dispose();
    plane.material.map = tex; plane.material.needsUpdate = true;
    // küre: ısı dokusu tüm gezegen kabuğuna equirect olarak eşlenir (geometri hazır); ek işlem yok
    if (this.shape === 'sphere') { void bounds; return; }
    const w = bounds.x1 - bounds.x0, d = bounds.z1 - bounds.z0;
    plane.scale.set(w, d, 1); plane.position.set((bounds.x0 + bounds.x1) / 2, 0.04, (bounds.z0 + bounds.z1) / 2);
  }
  setHeatVisible(on) { this._heatVisible = !!on; if (this.T.heatPlane) this.T.heatPlane.visible = !!on && !!this.T.heatPlane.material.map; }

  /** Antrenman hedefleri: halkalar + aktif hedef vurgusu. */
  setTargets(targets, activeIdx = -1) {
    const grp = this.T.targetGroup;
    if (grp) { this.dynamicGroup.remove(grp); grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    const g = new THREE.Group(); g.visible = this._targetsVisible;
    if (this.shape === 'sphere') {
      this.T.targetGroup = g; this.dynamicGroup.add(g);
      this._setTargetsSphere(targets, activeIdx);
      g.visible = this._targetsVisible;
      return;
    }
    targets.forEach((tg, i) => {
      const active = i === activeIdx;
      const col = active ? 0x45d483 : 0x4fd1ff;
      const ring = new THREE.Mesh(new THREE.RingGeometry(tg.r * 0.86, tg.r, 44), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: active ? 0.95 : 0.5, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(tg.x, 0.045, tg.z); g.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(tg.r * 0.84, 36), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: active ? 0.16 : 0.05, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(tg.x, 0.043, tg.z); g.add(disc);
      const cross = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(tg.x - 0.35, 0.05, tg.z), new THREE.Vector3(tg.x + 0.35, 0.05, tg.z), new THREE.Vector3(tg.x, 0.05, tg.z - 0.35), new THREE.Vector3(tg.x, 0.05, tg.z + 0.35)]), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.8 }));
      g.add(cross);
      if (active) {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(tg.r * 0.9, tg.r * 0.9, 14, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x45d483, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
        beam.position.set(tg.x, 7, tg.z); g.add(beam);
      }
    });
    this.T.targetGroup = g; this.dynamicGroup.add(g);
  }
  setTargetsVisible(on, activeIdx = null) {
    this._targetsVisible = !!on;
    if (this.T.targetGroup) {
      this.T.targetGroup.visible = !!on;
      if (activeIdx !== null && this._targetsData) { this.setTargets(this._targetsData, activeIdx); this.T.targetGroup.visible = true; }
    }
  }
  cacheTargets(targets) { this._targetsData = targets; }

  /**
   * Kare verisi: top, robotlar, iz, sekmeler, tahmin. app her karede çağırır.
   * data: { ball:[x,y,z]|null, robots:[{x,z,swing}], traj:[{x,y,z,p}], bounceMarks:[{x,z,valid}], pred:{samples,color,ring}|null, showTrails, showPrediction }
   */
  updateFrame(data) {
    const T = this.T; if (!T.ball) return;
    if (data.ball) { T.ball.visible = true; T.ball.position.set(data.ball[0], data.ball[1], data.ball[2]); } else T.ball.visible = false;
    // 1. şahısta top göz hizasına çok yaklaşınca parlama halesi kapatılır (uzaktaki top halesiyle daha kolay görünür)
    if (T.ballGlow) T.ballGlow.visible = !(data.fps && T.ball.visible && T.ball.position.distanceTo(this.camera.position) < 2.4);
    // robotlar
    if (data.robots) {
      for (let i = 0; i < T.robots.length && i < data.robots.length; i++) {
        const r = T.robots[i], d = data.robots[i]; if (!d) continue;
        r.root.visible = d.visible !== false;
        // hareket sallanması & vuruş animasyonu
        const sp = Math.hypot(d.vx || 0, d.vz || 0);
        const bob = sp > 0.3 ? Math.sin(this.clock * 11 + i) * 0.025 : Math.sin(this.clock * 2.2 + i * 1.7) * 0.008;
        if (this.shape === 'sphere') {
          if (d.dir) this._placeRobotSphere(r, d.dir, d.swing, i, bob); // manyetik tabanlar küre yüzeyinde
        } else {
          r.root.position.x = d.x; r.root.position.z = d.z;
          r.root.position.y = bob;
          r.root.rotation.x = Math.min(0.18, sp * 0.03); // hafif öne eğilme
        }
        const sw = Math.max(0, d.swing || 0); const maxSw = 0.34;
        const ph = sw > 0 ? 1 - sw / maxSw : 1;
        // kol açısı: dinlenmede hafif yukarı, vuruşta geriye çekilip öne savrulur
        let ang;
        if (sw > 0) { ang = ph < 0.35 ? -0.5 * (ph / 0.35) : (-0.5 + 2.6 * Math.pow((ph - 0.35) / 0.65, 0.6)); }
        else ang = 0.15 + Math.sin(this.clock * 2.2 + i * 2.1) * 0.05;
        r.rightArm.rotation.z = ang;
        r.leftArm.rotation.z = -0.25 - ang * 0.25;
      }
    }
    // uçuş izi
    const tl = T.trajLine;
    if (tl) {
      const traj = data.traj || [];
      const show = data.showTrails !== false && traj.length > 1;
      tl.visible = show;
      if (show) {
        const n = Math.min(traj.length, this._trajCap);
        const start = traj.length - n;
        const posA = tl.geometry.attributes.position, colA = tl.geometry.attributes.color;
        for (let k = 0; k < n; k++) {
          const s = traj[start + k]; // küre motoru: pos = 3B mutlak; düz motor / tekrar / antrenman: x,y,z
          const sx = s.pos ? s.pos[0] : s.x, sy = s.pos ? s.pos[1] : s.y, sz = s.pos ? s.pos[2] : s.z;
          posA.array[k * 3] = sx; posA.array[k * 3 + 1] = sy; posA.array[k * 3 + 2] = sz;
          // renk: vuran oyuncuya göre (P0 turkuaz, P1 turuncu); eski uçuşlar soluk
          const owner = s.p === 1 ? 1 : 0;
          const lastFlight = traj[traj.length - 1].f;
          const dim = (s.f === lastFlight) ? 1 : 0.5;
          if (owner === 0) { colA.array[k * 3] = 0.31 * dim + 0.12; colA.array[k * 3 + 1] = 0.82 * dim; colA.array[k * 3 + 2] = 1.0 * dim; }
          else { colA.array[k * 3] = 1.0 * dim; colA.array[k * 3 + 1] = (0.54 * dim + 0.1); colA.array[k * 3 + 2] = 0.3 * dim + 0.05; }
        }
        posA.needsUpdate = true; colA.needsUpdate = true; tl.geometry.setDrawRange(0, n);
      }
    }
    // sekme işaretleri (sayı içi) — sadece değişince yeniden kur
    const marks = data.bounceMarks || [];
    if (T.bounceGroup && marks.length !== this._lastBounceCount) {
      this._lastBounceCount = marks.length;
      const grp = T.bounceGroup; while (grp.children.length) { const c = grp.children[0]; grp.remove(c); if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }
      marks.forEach((m) => {
        const col = m.valid === false ? 0xf87171 : 0x45d483;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
        if (this.shape === 'sphere' && m.pos) {
          // küre: halka yüzeye teğet (normal = radyal), ince çizgi dışa doğru
          const n = dirOf(m.pos), base = [m.pos[0], m.pos[1], m.pos[2]];
          ring.quaternion.setFromUnitVectors(_Z, _v1.set(n[0], n[1], n[2]));
          ring.position.set(base[0] + n[0] * 0.04, base[1] + n[1] * 0.04, base[2] + n[2] * 0.04); grp.add(ring);
          const tick = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(base[0] + n[0] * 0.05, base[1] + n[1] * 0.05, base[2] + n[2] * 0.05),
            new THREE.Vector3(base[0] + n[0] * 0.95, base[1] + n[1] * 0.95, base[2] + n[2] * 0.95),
          ]), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.6 }));
          grp.add(tick);
          return;
        }
        ring.rotation.x = -Math.PI / 2; ring.position.set(m.x, 0.05, m.z); grp.add(ring);
        const tick = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(m.x, 0.05, m.z), new THREE.Vector3(m.x, 0.9, m.z)]), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.6 }));
        grp.add(tick);
      });
    }
    // tahmin çizgisi
    const showPred = !!data.showPrediction && !!data.pred && data.pred.samples && data.pred.samples.length > 1;
    T.predLine.visible = showPred; T.predRing.visible = showPred && !!data.pred.ring; T.predDot.visible = showPred && !!data.pred.ring;
    if (showPred) {
      const pr = data.pred;
      const cap = this._predCap || 90;
      const n = Math.min(pr.samples.length, cap);
      const posA = T.predLine.geometry.attributes.position;
      // tüm örnekler üzerinden eşit aralıklı cap nokta (n < 2 ise son örneğe eşitle)
      const m = Math.max(1, n - 1);
      for (let k = 0; k < cap; k++) {
        const idx = Math.min(n - 1, Math.round(k * m / (cap - 1)));
        const s = pr.samples[idx]; posA.array[k * 3] = s.x; posA.array[k * 3 + 1] = s.y; posA.array[k * 3 + 2] = s.z;
      }
      posA.needsUpdate = true; T.predLine.geometry.setDrawRange(0, cap); T.predLine.computeLineDistances();
      const col = pr.color || 0x45d483;
      T.predLine.material.color.setHex(col);
      if (pr.ring) {
        if (this.shape === 'sphere' && pr.ring.pos) {
          const rp = pr.ring.pos, nrm = pr.ring.normal || dirOf(rp);
          const q = new THREE.Quaternion().setFromUnitVectors(_Z, _v1.set(nrm[0], nrm[1], nrm[2]).clone());
          T.predRing.quaternion.copy(q); T.predDot.quaternion.copy(q);
          T.predRing.position.set(rp[0] + nrm[0] * 0.05, rp[1] + nrm[1] * 0.05, rp[2] + nrm[2] * 0.05);
          T.predDot.position.set(rp[0] + nrm[0] * 0.07, rp[1] + nrm[1] * 0.07, rp[2] + nrm[2] * 0.07);
        } else { T.predRing.position.set(pr.ring.x, 0.05, pr.ring.z); T.predDot.position.set(pr.ring.x, 0.052, pr.ring.z); }
        T.predRing.material.color.setHex(col); T.predDot.material.color.setHex(col);
        const sc = Math.max(1, pr.ring.r ? pr.ring.r / 0.5 : 1); T.predRing.scale.setScalar(sc);
        if (this.shape === 'sphere') T.predDot.scale.setScalar(1 / sc);
      }
    }
    // ısı düzlemi görünürlüğü
    if (T.heatPlane) T.heatPlane.visible = this._heatVisible && !!T.heatPlane.material.map;
  }

  // ------------------------------------------------------------------ kamera
  /** OrbitControls sönümleme ataletini tüket & sıfırla (kadraj sıfırlama/geri yükleme tam otursun). */
  _flushOrbitDamping() {
    const c = this.controls; if (!c || !c.enableDamping) return;
    c.enableDamping = false; c.update(); c.enableDamping = true;
  }
  _fitOrbit(instant = false) {
    const c = this.court; if (!c) return;
    this._flushOrbitDamping();
    const aspect = this.camera.aspect || 16 / 9;
    const vfov = this.camera.fov * Math.PI / 180;
    const eff = Math.min(vfov, 2 * Math.atan(Math.tan(vfov / 2) * aspect));
    if (this.shape === 'sphere') {
      const Rc = c.Rc;
      const span = Rc * 3.05; // küre çapı kadrajın ~%65'i
      const dist = (span / 2) / Math.tan(eff / 2);
      const dir = new THREE.Vector3(-0.32, 0.36, 0.88).normalize();
      const target = new THREE.Vector3(0, 0, 0); // orbit gezegen merkezi etrafında → her yönden kesintisiz dönüş
      this.controls.target.copy(target);
      this.camera.up.set(0, 1, 0);
      this.camera.position.copy(dir.multiplyScalar(dist)).add(target);
      this.camera.lookAt(target);
      if (this.cameraMode === 'orbit') { this.controls.enabled = true; this.controls.update(); }
      void instant;
      return;
    }
    this.camera.up.set(0, 1, 0);
    const span = Math.max(c.halfLength * 0.98, (c.halfDoubles + 3.5) * 1.16);
    const dist = (span / Math.sin(eff / 2)) * 1.02;
    const dir = new THREE.Vector3(-0.3, 0.46, 0.84).normalize();
    this.controls.target.set(0, 0.8, 0);
    this.camera.position.copy(dir.multiplyScalar(dist)).add(new THREE.Vector3(0, 0.8, 0));
    this.camera.lookAt(0, 0.8, 0);
    if (this.cameraMode === 'orbit') { this.controls.enabled = true; this.controls.update(); }
    void instant;
  }
  setCameraMode(mode) {
    const prev = this.cameraMode;
    if (prev === 'orbit' && mode !== 'orbit') this._orbitSaved = { pos: this.camera.position.clone(), target: this.controls.target.clone() };
    this.cameraMode = mode;
    const wantFov = mode === 'fps' ? 68 : 45; // 1. şahısta daha geniş görüş
    if (this.camera.fov !== wantFov) { this.camera.fov = wantFov; this.camera.updateProjectionMatrix(); }
    this.controls.enabled = mode === 'orbit';
    if (mode === 'orbit') {
      this.camera.up.set(0, 1, 0);
      this._flushOrbitDamping();
      if (this._orbitSaved) { this.camera.position.copy(this._orbitSaved.pos); this.controls.target.copy(this._orbitSaved.target); }
      else this._fitOrbit(true);
      this.controls.update();
    }
  }
  _fitOrtho() {
    const c = this.court; if (!c) return;
    const aspect = (this.container.clientWidth || 16) / (this.container.clientHeight || 9);
    if (this.shape === 'sphere') {
      const Rc = c.Rc, needW = Rc * 2.32, needH = Rc * 2.32;
      let hw = needW / 2, hh = hw / aspect;
      if (hh < needH / 2) { hh = needH / 2; hw = hh * aspect; }
      // önden CAD yükselişi: küre çemberi + ekvator filesi kenardan + saha cephesi (ortografik)
      const oc = this.orthoCam; oc.left = -hw; oc.right = hw; oc.top = hh; oc.bottom = -hh; oc.near = 1; oc.far = Rc * 30; oc.updateProjectionMatrix();
      oc.position.set(0, Rc * 0.15, Rc * 4); oc.up.set(0, 1, 0); oc.lookAt(0, 0, 0);
      return;
    }
    const needW = (c.arenaHalfX + 3) * 2, needH = (c.arenaHalfZ + 5) * 2;
    let hw = needW / 2, hh = hw / aspect;
    if (hh < needH / 2) { hh = needH / 2; hw = hh * aspect; }
    const oc = this.orthoCam; oc.left = -hw; oc.right = hw; oc.top = hh; oc.bottom = -hh; oc.near = 1; oc.far = 400; oc.updateProjectionMatrix();
    oc.position.set(0, 100, 0); oc.up.set(0, 0, -1); oc.lookAt(0, 0, 0);
  }
  /** Küre kort kameraları: yayın (önden +Z), top takibi (radyal dışarıdan), sinematik salınım. */
  _updateCameraSphere(dt, ballPos) {
    const c = this.court, Rc = c.Rc, cam = this.camera, k = 1 - Math.exp(-dt * 3.0);
    const mode = this.cameraMode;
    const b = (ballPos && ballPos.length === 3) ? ballPos : [0, 0, Rc];
    const bd = dirOf(b);
    let px, py, pz, tx, ty, tz;
    if (mode === 'broadcast') {
      // yan çizgiden (ekvatorun +Z sınırından) tüm küreyi gören yayın kamerası
      px = b[0] * 0.10; py = Rc * 0.8 + 4; pz = Rc * 3.2 + 8;
      tx = 0; ty = 0; tz = Rc * 0.52;
    } else if (mode === 'follow') {
      // top takibi: topun radyal dışından, biraz yukarıdan; top ve altındaki yüzey görünür
      const f = c.frameOfDir(bd);
      const rad = Rc + Rc * 1.3 + 3;
      const lat = Rc * 0.42;
      px = bd[0] * rad + f.eBeta[0] * lat; py = bd[1] * rad + f.eBeta[1] * lat; pz = bd[2] * rad + f.eBeta[2] * lat;
      tx = b[0] - f.eBeta[0] * Rc * 0.2; ty = b[1] - f.eBeta[1] * Rc * 0.2; tz = b[2] - f.eBeta[2] * Rc * 0.2;
    } else { // 'auto' — küre çevresinde yavaş sinematik salınım
      const Rad = Rc * 3.0, el = Rc * 0.8 + Math.sin(this.clock * 0.07) * Rc * 0.1;
      const a = 0.5 * Math.sin(this.clock * 0.11);
      px = Math.sin(a) * Rad; py = el; pz = Math.cos(a) * Rad; tx = 0; ty = 0; tz = Rc * 0.48;
    }
    if (mode !== 'follow') this.camera.up.set(0, 1, 0);
    cam.position.x += (px - cam.position.x) * k; cam.position.y += (py - cam.position.y) * k; cam.position.z += (pz - cam.position.z) * k;
    this.controls.target.x += (tx - this.controls.target.x) * k; this.controls.target.y += (ty - this.controls.target.y) * k; this.controls.target.z += (tz - this.controls.target.z) * k;
    cam.lookAt(this.controls.target);
  }
  // ------------------------------------------------------------------ 1. ŞAHIS kamerası (AI vs İnsan)
  setFpsState(dir, yaw, pitch, eye = 1.52, side = -1) { this.fps.dir = dir; this.fps.yaw = yaw; this.fps.pitch = pitch; this.fps.eye = eye; this.fps.side = side; }
  /** Nişan hedefi işareti: yüzeye teğet halka + nokta (dir = hedef yönü, valid = rakip yarımkürede mi?). */
  setAimTarget(dir, valid = true) {
    const ring = this.T.aimRing, dot = this.T.aimDot; if (!ring || !dot || !this.court) return;
    const rad = this.court.Rc + 0.09, col = valid ? 0x45d483 : 0xf87171;
    const q = new THREE.Quaternion().setFromUnitVectors(_Z, _v1.set(dir[0], dir[1], dir[2]).clone());
    ring.visible = true; dot.visible = true;
    ring.quaternion.copy(q); dot.quaternion.copy(q);
    ring.position.set(dir[0] * rad, dir[1] * rad, dir[2] * rad);
    dot.position.set(dir[0] * (rad + 0.02), dir[1] * (rad + 0.02), dir[2] * (rad + 0.02));
    ring.material.color.setHex(col); dot.material.color.setHex(col);
  }
  clearAim() { if (this.T.aimRing) this.T.aimRing.visible = false; if (this.T.aimDot) this.T.aimDot.visible = false; }
  /** Kamerayı oyuncunun gözünden (radyal + eye) yaw/pitch yönüne yerleştirir; yukarı = radyal. */
  _applyFpsCamera() {
    const c = this.court; if (!c || c.shape !== 'sphere') return;
    const f = this.fps, d = f.dir, R = c.Rc;
    const ang = sphereAngles(d), fr = c.frame(ang.alpha, ang.beta);
    const n = new THREE.Vector3(d[0], d[1], d[2]);
    const toNet = f.side < 0 ? 1 : -1;
    const f0 = new THREE.Vector3(fr.eAlpha[0] * toNet, fr.eAlpha[1] * toNet, fr.eAlpha[2] * toNet);
    const r0 = new THREE.Vector3().crossVectors(f0, n); // sağ = ileri × yukarı
    const cy = Math.cos(f.yaw), sy = Math.sin(f.yaw);
    const fwd = new THREE.Vector3().addScaledVector(f0, cy).addScaledVector(r0, sy);
    const cp = Math.cos(f.pitch), sp = Math.sin(f.pitch);
    const view = new THREE.Vector3().addScaledVector(fwd, cp).addScaledVector(n, sp);
    this.camera.position.set(d[0] * (R + f.eye), d[1] * (R + f.eye), d[2] * (R + f.eye));
    const Zc = view.clone().negate();
    const Xc = new THREE.Vector3().crossVectors(view, n).normalize();
    const Yc = new THREE.Vector3().crossVectors(Zc, Xc).normalize();
    _m4.makeBasis(Xc, Yc, Zc);
    this.camera.quaternion.setFromRotationMatrix(_m4);
  }
  /** dt: gerçek saniye; ballPos: [x,y,z] (odak için). */
  updateCamera(dt, ballPos = [0, 1, 0]) {
    this.clock += dt;
    const mode = this.cameraMode; const c = this.court; if (!c) return;
    if (mode === 'fps') { this._applyFpsCamera(); return; }
    if (mode === 'orbit') { this.controls.update(); return; }
    if (mode === 'top') { this._fitOrtho(); return; }
    if (this.shape === 'sphere') { this._updateCameraSphere(dt, ballPos); return; }
    this.camera.up.set(0, 1, 0);
    const k = 1 - Math.exp(-dt * 3.2);
    const cam = this.camera; const bx = ballPos[0] || 0, bz = ballPos[2] || 0;
    let px, py, pz, tx, ty, tz;
    if (mode === 'broadcast') {
      const H = c.halfDoubles * 1.35 + 4.5, D = c.halfLength * 0.98 + 9;
      px = bx * 0.32; py = H; pz = D; tx = bx * 0.42; ty = 1.0; tz = bz * 0.2;
    } else if (mode === 'follow') {
      const D = Math.max(4, c.halfLength * 0.3 + 2);
      const dir = new THREE.Vector3(bx, 0, bz); if (dir.length() < 1e-3) dir.set(0, 0, 1); dir.normalize();
      px = bx - dir.x * D; py = Math.max(2.4, ballPos[1] * 0.6 + 1.8); pz = bz - dir.z * D;
      tx = bx + dir.x * D * 0.6; ty = 0.8; tz = bz + dir.z * D * 0.6;
      // top takibinde kamera hep merkeze (sahaya) dönük kalsın diye hafif sönüm
    } else { // 'auto' — sinematik yavaş salınan yayın kamerası
      const H = c.halfDoubles * 1.5 + 5.5, R = c.halfLength * 1.05 + 10;
      const a = 0.42 * Math.sin(this.clock * 0.11);
      px = Math.sin(a) * R; py = H + Math.sin(this.clock * 0.07) * 1.5; pz = Math.cos(a) * R; tx = bx * 0.25; ty = 1.0; tz = bz * 0.12;
    }
    cam.position.x += (px - cam.position.x) * k; cam.position.y += (py - cam.position.y) * k; cam.position.z += (pz - cam.position.z) * k;
    this.controls.target.x += (tx - this.controls.target.x) * k; this.controls.target.y += (ty - this.controls.target.y) * k; this.controls.target.z += (tz - this.controls.target.z) * k;
    cam.lookAt(this.controls.target);
  }
  setOrbitTargetJump() { /* dışarıdan gerekmez */ }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this._fitOrtho();
    if (this.court && this.cameraMode === 'orbit' && !this._orbitSaved) {
      // ilk açılış / yeniden boyutlandırmada kadrajı koru (yalnızca oranı güncelle)
    }
  }

  render() {
    const cam = this.cameraMode === 'top' ? this.orthoCam : this.camera;
    this.renderer.render(this.scene, cam);
  }

  /** PNG ekran görüntüsü (canvas) — rapor/indirme için. */
  snapshotDataURL() { this.render(); return this.renderer.domElement.toDataURL('image/png'); }
}
