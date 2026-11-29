// The seal press: one small 3D scene that moves between the opening animation and the Today tab.
// Loaded after app.js. If it can't start, the app shows a still picture instead (see mountPress in app.js).
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const lin = (c) => new THREE.Color(c).convertSRGBToLinear();
  const IN = (k) => k * k * k, OUT = (k) => 1 - (1 - k) ** 3, mix = (a, b, k) => a + (b - a) * k;
  const FOIL = { k0: '#35b5c0', k1: '#a596e2', k2: '#5bc09f', kb: '#e0567a' };
  const MONO = (s, w = 600) => `${w} ${s}px "Geist Mono", ui-monospace, monospace`;

  // ---------- canvas helpers
  function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
  function tex(c, color) { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (color) t.encoding = THREE.sRGBEncoding; return t; }
  // Safari has no canvas blur before 18, so soften by scaling down and back up.
  function soften(c, f) {
    const [s, sx] = cv(Math.round(c.width / f), Math.round(c.height / f)); sx.imageSmoothingQuality = 'high'; sx.drawImage(c, 0, 0, s.width, s.height);
    const [o, ox] = cv(c.width, c.height); ox.imageSmoothingQuality = 'high'; ox.drawImage(s, 0, 0, o.width, o.height); return o;
  }
  function paperGrain() {
    const [c, x] = cv(256, 256), d = x.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 90 + 80 * Math.random(); d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); return t;
  }
  function arcText(x, t, r, mid, top, gap) {
    for (let i = 0; i < t.length; i++) { const a = mid + (top ? 1 : -1) * (i - (t.length - 1) / 2) * gap; x.save(); x.translate(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); x.rotate(a + (top ? Math.PI / 2 : -Math.PI / 2)); x.fillText(t[i], 0, 0); x.restore(); }
  }
  function padlock(x, X, Y, s) {
    x.lineWidth = s * .17; x.beginPath(); x.moveTo(X - s * .28, Y); x.lineTo(X - s * .28, Y - s * .22); x.arc(X, Y - s * .22, s * .28, Math.PI, 0); x.lineTo(X + s * .28, Y); x.stroke();
    const w = s * .92, h = s * .66, r = s * .13, l = X - w / 2, t = Y - s * .04; x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.fill();
    x.fillStyle = '#555'; x.beginPath(); x.arc(X, Y + s * .22, s * .1, 0, 7); x.fill(); x.fillStyle = '#fff';
  }
  // Raised artwork of the foil seal, as a height map.
  function relief(top, bottom) {
    const [c, x] = cv(512, 512); x.fillStyle = '#555'; x.fillRect(0, 0, 512, 512); x.fillStyle = x.strokeStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 3; for (let j = 0; j < 8; j++) { x.beginPath(); for (let i = 0; i <= 360; i++) { const a = i / 180 * Math.PI, r = 222 + 11 * Math.cos(26 * a + j * Math.PI / 4); x.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); } x.stroke(); }
    x.lineWidth = 7; for (const r of [200, 136]) { x.beginPath(); x.arc(256, 256, r, 0, 7); x.stroke(); }
    x.font = MONO(40); arcText(x, top, 168, -Math.PI / 2, true, .2); arcText(x, bottom, 168, Math.PI / 2, false, .175); padlock(x, 256, 250, 130);
    return tex(soften(c, 2));
  }

  // ---------- shapes
  const solid = (g, mat) => { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; };
  function box(w, h, d, r, mat, bevel) {
    const s = new THREE.Shape(), W = w / 2 - bevel, H = h / 2 - bevel, R = Math.max(.001, r - bevel);
    s.moveTo(-W + R, -H); s.lineTo(W - R, -H); s.absarc(W - R, -H + R, R, -Math.PI / 2, 0); s.lineTo(W, H - R); s.absarc(W - R, H - R, R, 0, Math.PI / 2);
    s.lineTo(-W + R, H); s.absarc(-W + R, H - R, R, Math.PI / 2, Math.PI); s.lineTo(-W, -H + R); s.absarc(-W + R, -H + R, R, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 8 });
    g.translate(0, 0, -(d - bevel * 2) / 2); return solid(g, mat);
  }
  const cyl = (r1, r2, h, mat) => solid(new THREE.CylinderGeometry(r1, r2, h, 48), mat);
  function lathe(pts, mat) {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(x, y, 0)), false, 'centripetal').getPoints(60).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
    return solid(new THREE.LatheGeometry(c, 40), mat);
  }
  function profile(pts, d, mat) {
    const sh = new THREE.Shape(); sh.moveTo(...pts[0]); sh.splineThru(pts.slice(1).map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelSize: .04, bevelThickness: .04, bevelSegments: 4, curveSegments: 32 });
    g.translate(0, 0, -d / 2); const m = solid(g, mat); m.rotation.y = Math.PI / 2; return m;
  }

  function create() {
    const canvas = document.createElement('canvas'); canvas.className = 'press-canvas'; canvas.setAttribute('aria-hidden', 'true');
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.outputEncoding = THREE.sRGBEncoding; r.physicallyCorrectLights = true;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, .1, 100);

    // ---------- light: a studio to reflect, and a soft window
    function studio() {
      const env = new THREE.Scene();
      env.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: lin('#8a857e'), side: THREE.BackSide })));
      for (const [x, y, z, w, h, i] of [[-6, 8, 3, 7, 7, 3.6], [8, 5, 4, 3, 9, 2], [0, 1, 9.5, 12, 4, 1.1], [0, 9.6, -2, 12, 7, 1.4], [0, -9.5, 0, 18, 18, .4]]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fffaf3').multiplyScalar(i), side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); env.add(p);
      }
      const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(env, .04).texture; pm.dispose();
    }
    studio();
    for (const [dx, dz] of [[0, 0], [.42, .2], [-.42, -.2]]) {
      const l = new THREE.DirectionalLight('#fff3e4', .6); l.position.set(-5 + dx, 8, 3.5 + dz); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.radius = 3; l.shadow.bias = -.0008; l.shadow.normalBias = .02;
      Object.assign(l.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 26 }); sc.add(l);
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: .34, color: '#3a2f26' })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);

    // ---------- card
    const SW = 900, SH = 620, [face, fx] = cv(SW, SH), faceTex = tex(face, true), card = new THREE.Group(); sc.add(card);
    const sheet = solid(new THREE.PlaneGeometry(3.5, 2.41), new THREE.MeshStandardMaterial({ map: faceTex, color: lin('#f4f4f8'), roughness: .92, bumpMap: paperGrain(), bumpScale: .008, side: THREE.DoubleSide })); sheet.rotation.x = -Math.PI / 2; card.add(sheet);
    let data = { holder: '', habit: '', date: '', ink: 'k0' };
    function print() {
      fx.fillStyle = '#f8f6f0'; fx.fillRect(0, 0, SW, SH); fx.textAlign = 'left'; fx.textBaseline = 'alphabetic';
      fx.fillStyle = '#2b2d2d'; fx.font = MONO(30); fx.fillText('LOCK-IN', 48, 76); fx.fillStyle = '#cfcbc0'; fx.fillRect(48, 100, SW - 96, 2);
      [['HOLDER', data.holder], ['HABIT', data.habit], ['DATE', data.date]].filter(([, v]) => v).forEach(([l, v], i) => {
        const t = v.toUpperCase(); let s = 44; fx.font = MONO(s, 500); s = Math.max(20, Math.min(44, s * 430 / Math.max(1, fx.measureText(t).width)));
        fx.fillStyle = '#7b7972'; fx.font = MONO(23, 500); fx.fillText(l, 48, 168 + i * 128); fx.fillStyle = '#2b2d2d'; fx.font = MONO(s, 500); fx.fillText(t, 48, 220 + i * 128, 440);
      });
      faceTex.needsUpdate = true;
    }

    // ---------- foil
    const shp = new THREE.Shape(); for (let i = 0; i <= 288; i++) { const a = i / 144 * Math.PI, R = .72 + .022 * Math.cos(36 * a); i ? shp.lineTo(Math.cos(a) * R, Math.sin(a) * R) : shp.moveTo(R, 0); }
    const fg = new THREE.ShapeGeometry(shp), fp = fg.attributes.position, fu = fg.attributes.uv; for (let i = 0; i < fp.count; i++) fu.setXY(i, fp.getX(i) / 1.5 + .5, fp.getY(i) / 1.5 + .5);
    const foil = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ metalness: 1, roughness: .34, bumpScale: 0 })); foil.rotation.x = -Math.PI / 2; foil.position.set(.95, .012, .28); foil.receiveShadow = true; card.add(foil);
    const raise = (on) => { foil.material.bumpScale = on ? .026 : 0; foil.material.roughness = on ? .34 : .4; }; // flat until pressed
    let reliefs = null;
    function engrave() { reliefs = { good: relief('LOCKED IN', 'KEPT MY WORD'), bad: relief('OWNED IT', 'STAYED HONEST') }; }
    function tint() { const c = lin(FOIL[data.ink] || FOIL.k0); foil.material.color.copy(c); foil.material.bumpMap = data.ink === 'kb' ? reliefs.bad : reliefs.good; }

    // ---------- press
    const steel = new THREE.MeshStandardMaterial({ color: lin('#b4b7ba'), roughness: .22, metalness: 1 }), black = new THREE.MeshStandardMaterial({ color: lin('#1c1f21'), roughness: .3, metalness: .15 });
    const pr = new THREE.Group(); pr.position.set(.95, 0, -.55); sc.add(pr);
    const foot = box(1.5, 1.9, .16, .18, black, .05); foot.rotation.x = -Math.PI / 2; foot.position.set(0, .09, -1.15); pr.add(foot);
    pr.add(profile([[.55, .12], [1.45, .12], [1.5, .9], [1.2, 1.55], [.5, 1.78], [-.3, 1.7], [-1, 1.62], [-1.12, 1.42], [-1, 1.28], [-.3, 1.3], [.2, 1.28], [.5, 1], [.55, .5], [.55, .12]], .42, black));
    const ram = new THREE.Group(); pr.add(ram);
    for (const [a, b, h, y] of [[.16, .16, .95, 1.05], [.76, .8, .16, .6], [.5, .74, .14, .75]]) { const m = cyl(a, b, h, steel); m.position.set(0, y, .83); ram.add(m); }
    const lever = new THREE.Group(); lever.position.set(0, 1.82, -.35); pr.add(lever);
    const arm = box(.2, .16, 2.5, .07, steel, .05); arm.position.set(0, .1, 1.05); lever.add(arm);
    const pin = cyl(.13, .13, .62, steel); pin.rotation.z = Math.PI / 2; lever.add(pin);
    const grip = lathe([[0, -.02], [.17, .03], [.2, .25], [.17, .6], [.2, .95], [.16, 1.12], [0, 1.16]], black); grip.rotation.x = Math.PI / 2; grip.position.set(0, .1, 1.95); lever.add(grip);

    // ---------- poses
    const AZ = .84; // the card turns to face the camera when it comes out
    const REST = V(0, .02, 0), PULLED = V(-.6, .02, 2.5);
    // Distances are for a 1.2-wide frame; narrower frames step back.
    const VIEW = { pos: V(8.5, 5.5, 7.65), look: V(.5, 1.0, .1) }, CLOSE = { pos: V(4.75, 7.1, 7.5), look: V(-.5, .2, 2.0) };
    let view = 0;
    function aim(k) {
      view = k; const back = Math.max(1, 1.2 / cam.aspect), look = VIEW.look.clone().lerp(CLOSE.look, k), pos = VIEW.pos.clone().lerp(CLOSE.pos, k);
      cam.position.copy(look).add(pos.sub(look).multiplyScalar(back)); cam.lookAt(look);
    }
    const bend = (k) => { const e = k * k; lever.rotation.x = mix(-.5, .04, e); ram.position.y = mix(.55, -.505, e); };
    function settle() { bend(0); pr.position.y = 0; card.position.copy(REST); card.rotation.y = 0; raise(false); aim(0); }

    let el = null;
    const draw = () => { if (el && canvas.width) r.render(sc, cam); };
    function fit() { if (!el) return; const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); aim(view); draw(); }
    const ro = new ResizeObserver(fit);
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { studio(); draw(); });

    // steps: [ms, fn(eased 0..1), easing]
    const run = (steps) => new Promise((done) => {
      let i = 0, t0 = performance.now();
      const tick = () => {
        const [ms, fn, ez = (k) => k * k * (3 - 2 * k)] = steps[i], k = calm || api.hurry ? 1 : Math.min(1, (performance.now() - t0) / ms);
        fn(ez(k)); draw();
        if (k >= 1) { i++; t0 = performance.now(); if (i >= steps.length) return done(); }
        // Hidden pages stop drawing frames; a post must still finish.
        document.hidden ? setTimeout(tick, 30) : requestAnimationFrame(tick);
      };
      tick();
    });
    const stamp = async (hit, up, out) => {
      await run([[50, (k) => { pr.position.y = -.025 * k; }], [hit, () => {}]]);
      raise(true); pr.position.y = 0;
      await run([[up, (k) => bend(1 - k), OUT], [out, (k) => { card.position.lerpVectors(REST, PULLED, k); card.rotation.y = AZ * k; aim(k); }]]);
    };
    const key = (d) => [d.holder, d.habit, d.date, d.ink].join('|');

    const api = {
      busy: false, out: false, hurry: false, at: 0, canvas,
      mount(to) { if (el === to && canvas.parentNode === to) return; ro.disconnect(); el = to; to.append(canvas); ro.observe(to); fit(); },
      set(d) { if (key(d) === key(data)) return; data = d; if (reliefs) { print(); tint(); draw(); } },
      reset() { api.out = false; api.at = 0; settle(); draw(); },
      lever(k) { api.at = k; bend(k); draw(); },
      async pull() { const a = api.at; api.busy = true; if (a < 1) await run([[420 * (1 - a), (k) => bend(mix(a, 1, k)), IN]]); api.at = 1; },
      async release() { const a = api.at; api.busy = true; await run([[220, (k) => bend(a * (1 - k)), OUT]]); api.at = 0; api.busy = false; },
      async seal() { api.busy = true; await stamp(130, 360, 620); api.at = 0; api.out = true; api.busy = false; },
      async next(d) {
        api.busy = true;
        const from = card.position.clone();
        await run([[300, (k) => { card.position.set(from.x - 7 * k, .02, from.z + 4 * k); }, IN]]);
        data = d; raise(false); card.rotation.y = 0; print(); tint();
        await run([[480, (k) => { card.position.set(mix(-7, REST.x, k), .02, mix(3, REST.z, k)); aim(1 - k); }, OUT]]);
        api.out = false; api.busy = false;
      },
      // The opening: press once, show the seal.
      async intro(to) {
        api.busy = true; api.set({ holder: 'You', habit: 'Lock in', date: new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short' }), ink: 'k0' });
        settle(); api.mount(to); await new Promise((f) => requestAnimationFrame(() => setTimeout(f))); to.classList.add('live');
        await run([[260, () => {}], [430, bend, IN]]);
        navigator.vibrate?.(20);
        await stamp(110, 300, 560); await run([[460, () => {}]]);
        api.hurry = false; api.busy = false;
      },
    };
    const ink = () => { engrave(); print(); tint(); draw(); };
    settle();
    // Wait briefly for the real typeface; if it's slow, redraw when it lands.
    const type = Promise.all([MONO(40), MONO(40, 500)].map((f) => document.fonts.load(f, 'LOCK-IN 0123'))).then(() => true, () => true);
    api.fonts = Promise.race([type, new Promise((f) => setTimeout(f, 700))]).then((ok) => { ink(); if (!ok) type.then(ink); });
    return api;
  }

  const intro = document.getElementById('intro');
  const finish = () => { window.introDone = true; window.mountPress?.(); window.endIntro(); };
  (async () => {
    try {
      // Let the still picture appear before the heavy setup.
      await new Promise((f) => { requestAnimationFrame(() => setTimeout(f)); setTimeout(f, 200); });
      const p = create();
      if (intro?.isConnected && !calm) {
        p.introducing = true; window.Press = p;
        intro.addEventListener('pointerdown', () => { p.hurry = true; });
        await p.fonts;
        if (intro.isConnected) await p.intro(intro.querySelector('.press'));
        window.endIntro(); await new Promise((f) => setTimeout(f, 330));
        p.hurry = false; p.introducing = false; p.reset();
      } else { await p.fonts; window.Press = p; }
    } catch (e) { console.warn('The 3D press couldn’t start', e); window.Press = null; window.pressFailed = true; }
    finish();
  })();
})();
