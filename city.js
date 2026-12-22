import * as THREE from 'three';

/* Night city flythrough. Buildings are one instanced mesh with a procedural window shader.
   Scroll position drives the camera along an avenue. The "henshin" light-up is a wave of
   energy that travels away from the viewer and switches the windows on behind it. */

const canvas = document.getElementById('city');
const flash = document.getElementById('flash');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 760px)').matches;

function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !small });
  } catch (err) {
    document.documentElement.classList.add('no-webgl');
    return;
  }
  const FOG_HEX = 0x0b1224;
  const FOG_RGB = 'vec3(0.043, 0.071, 0.141)'; // same colour, written for the shaders
  renderer.setClearColor(FOG_HEX, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_HEX, 70, 430);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1000);

  const uTime = { value: 0 };
  const uFront = { value: reduce ? -1e5 : 160 };
  const uDim = { value: 0.12 };
  const uScale = { value: 800 };

  /* ---------- seeded random ---------- */
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const R = rng(20261221);

  /* ---------- buildings ---------- */
  const boxes = [];
  const beacons = [];
  const court = { cx: -31, cz: -122 };
  const Z_START = 70, Z_END = -470;
  const ROWS = small ? 4 : 6;

  function addBox(x, y, z, w, h, d, s) { boxes.push({ x, y, z, w, h, d, s }); }
  function addTower(x, z, w, d, h) {
    const seed = R();
    const tiers = h > 55 ? (R() < 0.6 ? 3 : 2) : (R() < 0.3 ? 2 : 1);
    const h1 = h * (tiers === 1 ? 1 : tiers === 2 ? 0.7 : 0.55);
    addBox(x, 0, z, w, h1, d, seed);
    let top = h1;
    if (tiers >= 2) {
      const h2 = h * (tiers === 2 ? 0.3 : 0.28);
      addBox(x, top, z, w * 0.72, h2, d * 0.72, seed + 0.13);
      top += h2;
    }
    if (tiers === 3) {
      const h3 = h * 0.17;
      addBox(x, top, z, w * 0.46, h3, d * 0.46, seed + 0.29);
      top += h3;
    }
    if (h > 120) {
      const ah = 14 + R() * 16;
      addBox(x, top, z, 0.9, ah, 0.9, seed + 0.5);
      top += ah;
    }
    if (top > 90) beacons.push({ x, y: top + 0.6, z, phase: 0.05 + R() * 0.95 });
  }

  for (const side of [-1, 1]) {
    for (let row = 0; row < ROWS; row++) {
      const xc = side * (17 + 11 + row * 23);
      let z = Z_START + R() * 10;
      while (z > Z_END) {
        const len = 9 + R() * 11;
        const gap = R() < 0.18 ? 6 + R() * 8 : 2 + R() * 2;
        const zc = z - len / 2;
        z -= len + gap;
        if (side < 0 && row < 2 && zc > court.cz - 28 && zc < court.cz + 28) continue;
        if (row === 0 && R() < 0.05) continue;
        const depthX = 17 + R() * 5;
        let h = 22 + Math.pow(R(), 2.2) * 80 + row * 10 + R() * 10;
        if (R() < 0.06) h += 70 + R() * 70;
        addTower(xc + (R() - 0.5) * 3, zc, depthX, len, h);
      }
    }
  }

  const n = boxes.length;
  const aPos = new Float32Array(n * 3), aSize = new Float32Array(n * 3), aSeed = new Float32Array(n);
  boxes.forEach((b, i) => {
    aPos.set([b.x, b.y, b.z], i * 3);
    aSize.set([b.w, b.h, b.d], i * 3);
    aSeed[i] = b.s;
  });
  const base = new THREE.BoxGeometry(1, 1, 1);
  base.translate(0, 0.5, 0);
  const bg = new THREE.InstancedBufferGeometry();
  bg.index = base.index;
  bg.setAttribute('position', base.attributes.position);
  bg.setAttribute('normal', base.attributes.normal);
  bg.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3));
  bg.setAttribute('aSize', new THREE.InstancedBufferAttribute(aSize, 3));
  bg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1));
  bg.instanceCount = n;

  const buildingMat = new THREE.ShaderMaterial({
    uniforms: { uTime, uFront, uDim },
    vertexShader: /* glsl */`
      attribute vec3 aPos; attribute vec3 aSize; attribute float aSeed;
      varying vec3 vSP; varying vec3 vN; varying vec3 vW; varying vec3 vSize; varying float vSeed; varying float vFog; varying float vDist;
      void main(){
        vec3 world = aPos + position * aSize;
        vSP = vec3(position.x + 0.5, position.y, position.z + 0.5) * aSize;
        vN = normal; vW = world; vSize = aSize; vSeed = aSeed;
        vec4 mv = viewMatrix * vec4(world, 1.0);
        vDist = length(mv.xyz);
        vFog = smoothstep(70.0, 430.0, vDist);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime; uniform float uFront; uniform float uDim;
      varying vec3 vSP; varying vec3 vN; varying vec3 vW; varying vec3 vSize; varying float vSeed; varying float vFog; varying float vDist;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      void main(){
        vec3 N = normalize(vN);
        float side = max(0.0, dot(N, normalize(vec3(0.5, 0.25, 0.8))));
        float bh = hash(vec2(vSeed * 91.7, 3.1));
        vec3 col = vec3(0.020, 0.028, 0.050) * (0.7 + 0.8 * bh) * (0.75 + 0.6 * side);
        float d = vW.z - uFront;
        float lit = step(0.0, d);
        float hot = lit * (1.0 - smoothstep(0.0, 26.0, d));
        vec3 hotc = mix(vec3(1.0, 0.25, 0.32), vec3(0.5, 0.85, 1.0), smoothstep(0.0, 26.0, d));
        if (abs(N.y) < 0.5) {
          bool xface = abs(N.x) > 0.5;
          float u = xface ? vSP.z : vSP.x;
          float faceW = xface ? vSize.z : vSize.x;
          vec2 g = vec2(u / 3.6, vSP.y / 4.6);
          vec2 cell = floor(g);
          vec2 f = fract(g);
          vec2 aa = fwidth(g);
          float mx = smoothstep(0.16, 0.16 + aa.x, f.x) * (1.0 - smoothstep(0.84 - aa.x, 0.84, f.x));
          float my = smoothstep(0.22, 0.22 + aa.y, f.y) * (1.0 - smoothstep(0.78 - aa.y, 0.78, f.y));
          float win = mx * my;
          float inside = step(1.0, cell.x) * step(cell.x, floor(faceW / 3.6) - 2.0) * step(1.0, cell.y);
          float insideFlat = step(3.6, u) * step(u, faceW - 3.6) * step(4.6, vSP.y);
          float r = hash(cell + vec2(vSeed * 173.0, xface ? 7.0 : 13.0));
          float density = 0.30 + 0.40 * hash(vec2(vSeed * 53.0, 9.0));
          float on = step(r, density);
          float c = hash(cell * 1.37 + vSeed * 31.0);
          vec3 wc = c < 0.58 ? vec3(1.0, 0.80, 0.50) : (c < 0.90 ? vec3(0.55, 0.78, 1.0) : vec3(1.0, 0.28, 0.34));
          float fl = step(0.965, hash(cell + 4.4));
          on *= mix(1.0, step(0.0, sin(uTime * 2.5 + r * 60.0)), fl * 0.7);
          float m = win * on * inside;
          float far = smoothstep(0.08, 0.3, max(aa.x, aa.y));
          m = mix(m, density * 0.25 * insideFlat, far);
          float inten = mix(uDim, 1.0, lit) * mix(0.5, 1.0, smoothstep(12.0, 90.0, vDist));
          col += wc * m * inten * 1.5 + hotc * m * hot * 2.5 + hotc * hot * 0.06;
        } else {
          col *= 0.6;
          col += hotc * hot * 0.05;
        }
        col = mix(col, ${FOG_RGB}, vFog);
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const buildings = new THREE.Mesh(bg, buildingMat);
  buildings.frustumCulled = false;
  scene.add(buildings);

  /* ---------- ground, road, sidewalks ---------- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshBasicMaterial({ color: 0x05070d }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02;
  scene.add(ground);
  for (const s of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 620), new THREE.MeshBasicMaterial({ color: 0x0b1222 }));
    walk.rotation.x = -Math.PI / 2; walk.position.set(s * 14.6, 0.01, -200);
    scene.add(walk);
  }
  const dashN = 70;
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.04, 4), new THREE.MeshBasicMaterial({ color: 0xb59a5c }), dashN);
  const dm = new THREE.Matrix4();
  for (let i = 0; i < dashN; i++) { dm.makeTranslation(0, 0.03, 80 - i * 8); dashes.setMatrixAt(i, dm); }
  scene.add(dashes);

  /* ---------- glowing points: street lights, beacons, flood lights ---------- */
  const pointVert = /* glsl */`
    attribute vec3 aColor; attribute float aSize; attribute float aPhase;
    uniform float uTime; uniform float uScale;
    varying vec3 vC; varying float vA;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float d = length(mv.xyz);
      float blink = aPhase > 0.0 ? step(0.5, fract(uTime * 0.6 + aPhase)) : 1.0;
      vA = (1.0 - smoothstep(140.0, 470.0, d)) * mix(0.15, 1.0, blink);
      vC = aColor;
      gl_PointSize = clamp(aSize * uScale / max(d, 1.0), 1.5, 64.0);
      gl_Position = projectionMatrix * mv;
    }`;
  const pointFrag = /* glsl */`
    precision highp float;
    varying vec3 vC; varying float vA;
    void main(){
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d); a *= a;
      gl_FragColor = vec4(vC, a * vA);
    }`;
  function makePoints(list) {
    const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3);
    const size = new Float32Array(list.length), ph = new Float32Array(list.length);
    list.forEach((p, i) => { pos.set([p.x, p.y, p.z], i * 3); col.set(p.c, i * 3); size[i] = p.size; ph[i] = p.phase || 0; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({ uniforms: { uTime, uScale }, vertexShader: pointVert, fragmentShader: pointFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    return pts;
  }
  const lights = [];
  for (let z = 80; z > -480; z -= 18) for (const s of [-1, 1]) lights.push({ x: s * 15.8, y: 6.5, z, c: [1, 0.78, 0.5], size: 3.2 });
  beacons.forEach(b => lights.push({ x: b.x, y: b.y, z: b.z, c: [1, 0.2, 0.26], size: 3.4, phase: b.phase }));

  /* ---------- basketball court ---------- */
  const courtGroup = new THREE.Group();
  courtGroup.position.set(court.cx, 0, court.cz);
  scene.add(courtGroup);
  {
    const cv = document.createElement('canvas'); cv.width = 300; cv.height = 560;
    const x = cv.getContext('2d');
    x.fillStyle = '#101c3d'; x.fillRect(0, 0, 300, 560);
    x.strokeStyle = '#dfe8ff'; x.lineWidth = 4; x.lineJoin = 'round';
    x.strokeRect(10, 10, 280, 540);
    x.beginPath(); x.moveTo(10, 280); x.lineTo(290, 280); x.stroke();
    x.beginPath(); x.arc(150, 280, 40, 0, Math.PI * 2); x.stroke();
    for (const top of [true, false]) {
      const y0 = top ? 10 : 550 - 190;
      x.fillStyle = '#7d1626'; x.fillRect(100, y0, 100, 190); x.strokeRect(100, y0, 100, 190);
      const cy = top ? 55 : 495;
      x.beginPath(); x.arc(150, cy, 135, top ? 0 : Math.PI, top ? Math.PI : Math.PI * 2); x.stroke();
      x.beginPath(); x.moveTo(15, top ? 10 : 550); x.lineTo(15, cy); x.moveTo(285, top ? 10 : 550); x.lineTo(285, cy); x.stroke();
      x.beginPath(); x.arc(150, top ? 200 : 360, 40, top ? 0 : Math.PI, top ? Math.PI : Math.PI * 2); x.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(15, 28), new THREE.MeshBasicMaterial({ map: tex }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.04;
    courtGroup.add(floor);
    const metal = new THREE.MeshBasicMaterial({ color: 0x2a3550 });
    const rimMat = new THREE.MeshBasicMaterial({ color: 0xff3b4a });
    const boardMat = new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.4 });
    for (const s of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 4.4, 8), metal);
      pole.position.set(0, 2.2, s * 14.8); courtGroup.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.9), metal);
      arm.position.set(0, 3.6, s * 13.9); courtGroup.add(arm);
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.6, 0.1), boardMat);
      board.position.set(0, 3.7, s * 12.95); courtGroup.add(board);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 20), rimMat);
      rim.rotation.x = Math.PI / 2; rim.position.set(0, 3.05, s * 12.4); courtGroup.add(rim);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 12, 6), metal);
      post.position.set(sx * 9, 6, sz * 17); courtGroup.add(post);
      lights.push({ x: court.cx + sx * 9, y: 12.4, z: court.cz + sz * 17, c: [0.75, 0.86, 1], size: 11 });
    }
  }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff7a2a }));
  courtGroup.add(ball);

  scene.add(makePoints(lights));

  /* ---------- traffic: red tail lights going away on the right, white headlights coming on the left ---------- */
  {
    const count = small ? 90 : 150;
    const lane = new Float32Array(count), speed = new Float32Array(count), off = new Float32Array(count);
    const size = new Float32Array(count), colr = new Float32Array(count * 3), pos = new Float32Array(count * 3);
    const RT = rng(77);
    for (let i = 0; i < count; i++) {
      const away = i % 2 === 0;
      lane[i] = (away ? 1 : -1) * (3 + Math.floor(RT() * 3) * 3.4 + RT() * 0.8);
      speed[i] = (away ? 1 : -1) * (10 + RT() * 14);
      off[i] = RT() * 560;
      size[i] = away ? 2.2 : 2.7;
      colr.set(away ? [1, 0.2, 0.28] : [0.8, 0.9, 1], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aLane', new THREE.BufferAttribute(lane, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    g.setAttribute('aOff', new THREE.BufferAttribute(off, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(colr, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime, uScale },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float aLane; attribute float aSpeed; attribute float aOff; attribute float aSize; attribute vec3 aColor;
        uniform float uTime; uniform float uScale;
        varying vec3 vC; varying float vA;
        void main(){
          float z = 80.0 - mod(aOff + uTime * aSpeed, 560.0);
          vec4 mv = viewMatrix * vec4(aLane, 0.9, z, 1.0);
          float d = length(mv.xyz);
          vA = 1.0 - smoothstep(120.0, 440.0, d);
          vC = aColor;
          gl_PointSize = clamp(aSize * uScale / max(d, 1.0), 1.5, 40.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: pointFrag
    });
    const traffic = new THREE.Points(g, m);
    traffic.frustumCulled = false;
    scene.add(traffic);
  }

  /* ---------- stars ---------- */
  {
    const RS = rng(5), count = 260, p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const th = RS() * Math.PI * 2, ph = Math.acos(0.15 + RS() * 0.85), r = 700;
      p.set([Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xaec4ff, transparent: true, opacity: 0.75, fog: false, depthWrite: false })));
  }

  /* ---------- camera path (scroll progress 0..1) ---------- */
  const KEYS = [
    { p: 0.00, pos: [0, 40, 120],    look: [0, 20, -20] },
    { p: 0.18, pos: [0, 16, 52],     look: [0, 14, -60] },
    { p: 0.40, pos: [1, 7.5, -20],   look: [0, 10, -100] },
    { p: 0.60, pos: [-3, 6.5, -92],  look: [-18, 6, -130] },
    { p: 0.72, pos: [-2, 7, -140],   look: [-2, 10, -210] },
    { p: 0.86, pos: [2, 9, -200],    look: [0, 16, -290] },
    { p: 1.00, pos: [0, 64, -250],   look: [0, 34, -380] }
  ];
  const cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  function sample(p, key, out) {
    let i = 0;
    while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
    const k0 = KEYS[Math.max(i - 1, 0)][key], k1 = KEYS[i][key], k2 = KEYS[i + 1][key], k3 = KEYS[Math.min(i + 2, KEYS.length - 1)][key];
    const t = THREE.MathUtils.clamp((p - KEYS[i].p) / (KEYS[i + 1].p - KEYS[i].p), 0, 1);
    out.set(cr(k0[0], k1[0], k2[0], k3[0], t), cr(k0[1], k1[1], k2[1], k3[1], t), cr(k0[2], k1[2], k2[2], k3[2], t));
  }

  let target = 0, shown = 0, px = 0, pxs = 0, baseFov = 55;
  function readScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    target = max > 0 ? THREE.MathUtils.clamp(scrollY / max, 0, 1) : 0;
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    baseFov = w / h < 0.8 ? 68 : 55;
    camera.aspect = w / h; camera.fov = baseFov; camera.updateProjectionMatrix();
    uScale.value = (h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(baseFov) / 2));
  }
  addEventListener('scroll', readScroll, { passive: true });
  addEventListener('resize', () => { resize(); readScroll(); });
  addEventListener('pointermove', e => { px = (e.clientX / innerWidth - 0.5) * 2; }, { passive: true });
  resize(); readScroll(); shown = target;

  /* ---------- the light-up ---------- */
  let introStart = -1;
  function henshin() {
    if (reduce) { uFront.value = -1e5; return; }
    introStart = performance.now();
    uFront.value = 160;
    if (flash) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); }
  }
  addEventListener('henshin', henshin);
  setTimeout(henshin, 500);

  /* ---------- loop ---------- */
  const pos = new THREE.Vector3(), look = new THREE.Vector3();
  let last = performance.now(), clock = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!reduce) clock += dt;
    uTime.value = clock;
    shown += (target - shown) * (1 - Math.exp(-dt * 5));
    pxs += (px - pxs) * (1 - Math.exp(-dt * 3));
    sample(shown, 'pos', pos); sample(shown, 'look', look);
    camera.position.copy(pos);
    camera.position.y += reduce ? 0 : Math.sin(clock * 0.7) * 0.15;
    look.x += pxs * 4;
    camera.lookAt(look);

    if (introStart >= 0) {
      const k = Math.min(1, (now - introStart) / 3000);
      const e = k * k * (3 - 2 * k);
      uFront.value = k >= 1 ? -1e5 : 160 - e * 700;
      camera.fov = baseFov + 9 * Math.sin(Math.min(1, k * 4) * Math.PI);
      camera.updateProjectionMatrix();
      if (k >= 1) { introStart = -1; camera.fov = baseFov; camera.updateProjectionMatrix(); }
    }
    ball.position.set(-2, 0.3 + Math.abs(Math.sin(clock * 3.2)) * 1.5, -9);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
