const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const col = n => new THREE.Color(css(n) || "#888");
function dec(b, T) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer); }
const mm = b => { const a = dec(b, Int16Array), f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] / 1000; return f; };
const SRC = { program: "GraspProg", graspgenx: "GraspGen-X" }, METHODS = ["graspgenx", "program"];
const ONAME = { held: "held", missed: "missed", dropped: "dropped", table_stop: "table stop", plan_collision: "plan collision", setup_fault: "setup fault", no_plan: "no plan" };
const VCOL = ["--pass", "--moved", "--table", "--scene", "--other"];
const held = o => o === "held";
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

function pairPlayer(videos, markers, { loop = false, from = null, onTime = () => {} } = {}) {
  const close = markers.map(m => m?.["close command"] ?? 1), dur = markers.map(m => (m?.["lift ends"] ?? 5) + 0.5);
  const tmin = -Math.max(...close), tmax = Math.max(...dur.map((d, i) => d - close[i]));
  const start = from ?? tmin;
  let t = start, playing = false, rate = 1, last = 0, raf = 0;
  const want = i => Math.min(Math.max(close[i] + t, 0), dur[i] - 0.05);
  function place(force) {
    videos.forEach((v, i) => {
      if (!v || v.readyState < 1) return; const d = want(i), inside = close[i] + t >= 0 && close[i] + t <= dur[i] - 0.05;
      if (playing && inside) { if (v.paused) { v.currentTime = d; v.playbackRate = rate; v.play().catch(() => {}); } else if (Math.abs(v.currentTime - d) > 0.2) v.currentTime = d; }
      else { if (!v.paused) v.pause(); if (force || Math.abs(v.currentTime - d) > 0.03) v.currentTime = d; }
    });
    onTime(t);
  }
  function frame(now) {
    if (!playing) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt * rate;
    if (t > tmax) { if (loop) { t = start; place(true); } else { t = tmax; api.pause(); return; } }
    place(false); raf = requestAnimationFrame(frame);
  }
  videos.forEach(v => v && v.addEventListener("loadedmetadata", () => place(true)));
  const api = {
    tmin, tmax, close, dur, get t() { return t; }, get playing() { return playing; },
    play() { if (playing) return; if (t >= tmax - 0.01) t = start; playing = true; last = performance.now(); place(true); raf = requestAnimationFrame(frame); },
    pause() { playing = false; cancelAnimationFrame(raf); videos.forEach(v => v && !v.paused && v.pause()); onTime(t); },
    seek(x) { t = Math.min(Math.max(x, tmin), tmax); place(true); },
    rate(r) { rate = r; videos.forEach(v => v && (v.playbackRate = r)); },
    destroy() { api.pause(); videos.forEach(v => { if (v) { v.removeAttribute("src"); v.load(); } }); },
  };
  return api;
}
const spow = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);
function addSuperquadrics(m) {
  const g = add("sq"); if (!m?.superquadrics) return 0;
  const hues = ["#3b82c4", "#d9822b", "#3aa17e", "#b0479a", "#c2a52a", "#5a6fd6"];
  m.superquadrics.forEach((q, qi) => {
    const [a1, a2, a3] = q.size, [e1, e2] = q.eps, N = 28, M = 48, pos = [], idx = [];
    for (let i = 0; i <= N; i++) { const eta = -Math.PI / 2 + Math.PI * i / N; for (let j = 0; j <= M; j++) { const w = -Math.PI + 2 * Math.PI * j / M;
      const l = [a1 * spow(Math.cos(eta), e1) * spow(Math.cos(w), e2), a2 * spow(Math.cos(eta), e1) * spow(Math.sin(w), e2), a3 * spow(Math.sin(eta), e1)];
      for (let r = 0; r < 3; r++) pos.push(q.R[r][0] * l[0] + q.R[r][1] * l[1] + q.R[r][2] * l[2] + q.t[r]); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const A = i * (M + 1) + j, B = A + M + 1; idx.push(A, B, A + 1, B, B + 1, A + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: hues[qi % hues.length], transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6 })));
  });
  return m.superquadrics.length;
}
// a grasp outline in its own frame (approach z, closing x): stem, palm bar, two fingers; pads 122-196 mm along z, 41.8 mm out
const GLYPH = [[0, 0, 0.05], [0, 0, 0.122], [-0.0418, 0, 0.122], [0.0418, 0, 0.122], [-0.0418, 0, 0.122], [-0.0418, 0, 0.196], [0.0418, 0, 0.122], [0.0418, 0, 0.196]];
function glyphAt(P, x, z, out) { for (const q of GLYPH) for (let r = 0; r < 3; r++) out.push(P[r] + q[0] * x[r] + q[2] * z[r]); }
function addProposals(m) {
  const g = add("props"); if (!m) return [0, 0, 0, 0];
  const p = mm(m.pos), ax = dec(m.axes, Int16Array), rank = dec(m.rank, Uint16Array), v = dec(m.verdict, Uint8Array), back = dec(m.back, Uint8Array);
  const C = VCOL.map(col), pos = [], cs = [], counts = [0, 0, 0, 0];
  for (let i = 0; i < m.n; i++) {
    if (rank[i] >= topk) continue; const vv = Math.min(v[i], 3); counts[vv]++; if (!onV.has(vv)) continue;
    glyphAt([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], [ax[i * 6 + 3] / 1e4, ax[i * 6 + 4] / 1e4, ax[i * 6 + 5] / 1e4], [ax[i * 6] / 1e4, ax[i * 6 + 1] / 1e4, ax[i * 6 + 2] / 1e4], pos);
    for (let k = 0; k < GLYPH.length; k++) cs.push(C[v[i]].r, C[v[i]].g, C[v[i]].b); propMap.push(i);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(cs, 3));
  const ls = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: topk > 100 ? 0.4 : 0.95 })); ls.userData.props = { rank, v, back, n: m.n }; g.add(ls);
  return counts;
}
function robotAt(i, which, opacity) {   // which: "all" or "hand"
  const pl = run.methods[src]?.plan, g = L.robot || add("robot"); if (!pl) return;
  if (!robotMeshes.length) {
    const metal = new THREE.MeshStandardMaterial({ color: col("--metal"), roughness: 0.55, metalness: 0.15, transparent: opacity < 1, opacity });
    const hand = new THREE.MeshStandardMaterial({ color: col("--hand"), roughness: 0.5, metalness: 0.1, transparent: opacity < 1, opacity });
    INDEX.nodes.forEach((n, k) => { const isHand = /finger|knuckle|robotiq/.test(n); if (which === "hand" && !isHand) { robotMeshes.push(null); return; }
      const me = new THREE.Mesh(ROBOT[k], isHand ? hand : metal); me.matrixAutoUpdate = false; g.add(me); robotMeshes.push(me); });
    pl.M = pl.M || dec(pl.m, Float32Array);
  }
  i = Math.max(0, Math.min(pl.t.length - 1, i)); planIdx = i; const N = INDEX.nodes.length, a = pl.M;
  robotMeshes.forEach((me, k) => { if (!me) return; const o = (i * N + k) * 12; me.matrix.set(a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4], a[o + 5], a[o + 6], a[o + 7], a[o + 8], a[o + 9], a[o + 10], a[o + 11], 0, 0, 0, 1); });

}
function addClosedFingers(e) {
  const g = add("closed"), G = new THREE.Matrix4().set(...e.pose.flat());
  for (const [lo, hi] of e.closed_boxes) {   // the pad face only: 4 mm thick at the finger's inner side, the 74 mm pad length back from the tip
    const left = hi[0] < 0, inner = left ? hi[0] : lo[0], x0 = left ? inner - 0.004 : inner, z1 = hi[2], z0 = z1 - 0.074;
    const geo = new THREE.BoxGeometry(0.004, hi[1] - lo[1], z1 - z0); geo.translate(x0 + 0.002, (hi[1] + lo[1]) / 2, (z0 + z1) / 2);
    const me = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col("--closed"), transparent: true, opacity: 0.55, depthWrite: false })); me.applyMatrix4(G); g.add(me);
    const ed = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col("--closed") })); ed.applyMatrix4(G); g.add(ed);
  }
  if (e.moved_mm > 0) {
    // Where the method put the grasp, before back-off.  The exported pose (pose, and the field named proposed, which equals
    // it) is the pose that ran: its fingertips clear the table, and moved forward by moved_mm along the approach (the
    // pose's z) they would be in it.  So the proposed pose is the executed one moved forward by moved_mm along z.  Drawn:
    // the hand there as an orange ghost, and an orange arrow from it to the pose that ran.
    const z = new THREE.Vector3(e.pose[0][2], e.pose[1][2], e.pose[2][2]), d = z.clone().multiplyScalar(e.moved_mm / 1000), D = new THREE.Matrix4().makeTranslation(d.x, d.y, d.z);
    const ghost = new THREE.MeshStandardMaterial({ color: col("--moved"), transparent: true, opacity: 0.2, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    robotMeshes.forEach(me => { if (!me) return; const c = new THREE.Mesh(me.geometry, ghost); c.matrixAutoUpdate = false; c.matrix.copy(D).multiply(me.matrix); c.renderOrder = 2; g.add(c);
      const ed = new THREE.LineSegments(new THREE.EdgesGeometry(me.geometry, 40), new THREE.LineBasicMaterial({ color: col("--moved") })); ed.matrixAutoUpdate = false; ed.matrix.copy(c.matrix); g.add(ed); });
    const mid = new THREE.Vector3(e.pose[0][3], e.pose[1][3], e.pose[2][3]).addScaledVector(z, 0.159), len = e.moved_mm / 1000;
    g.add(new THREE.ArrowHelper(z.clone().negate(), mid.clone().add(d), len, col("--moved"), Math.min(0.007, 0.45 * len), 0.006));
  }
}
function addPath(pl) { const g = add("path"), geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(mm(pl.tcp), 3)); g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col("--accent") }))); }

let OV = [], INDEX = null, ROBOT = null, run = null, src = "program", mode = -1, topk = 10, onV = new Set([0, 1, 2, 3]), L = {}, robotMeshes = [], planIdx = 0, propMap = [];
let pair = null, cardPair = null, cur = null, rate = 1, aimed = null;
/* ---------- 3D ---------- */
let renderer = null, controls = null; const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 2, 0.005, 20);
scene.add(new THREE.HemisphereLight(0xffffff, 0x556677, 0.95)); const sun = new THREE.DirectionalLight(0xffffff, 0.75); scene.add(sun);
function init3d() {
  if (renderer) return true;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch (e) { $("vmsg").textContent = "The 3D view needs WebGL, which is turned off in this browser."; return false; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); $("view").prepend(renderer.domElement);
  controls = new THREE.OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  new ResizeObserver(() => { const r = $("view").getBoundingClientRect(); if (!r.height) return; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); }).observe($("view"));
  (function loop() { if (mode < 0 || !visible) return requestAnimationFrame(loop); tween(); controls.update(); sun.position.copy(camera.position); renderer.render(scene, camera); requestAnimationFrame(loop); })();
  const ray = new THREE.Raycaster(); ray.params.Line.threshold = 0.003; let down;
  renderer.domElement.addEventListener("pointerdown", e => down = [e.clientX, e.clientY]);
  renderer.domElement.addEventListener("pointerup", e => {
    if (mode !== 1 || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const r = renderer.domElement.getBoundingClientRect(); ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -(e.clientY - r.top) / r.height * 2 + 1 }, camera);
    const ls = L.props?.children[0], hit = ls && ray.intersectObject(ls)[0], el = $("pick");
    if (!hit) { el.hidden = true; return; }
    const i = propMap[Math.floor(hit.index / GLYPH.length)], d = ls.userData.props;
    el.textContent = `rank ${d.rank[i] + 1} of ${d.n} · ${["passes as proposed", "passes after back-off", "hits the table", "hits scene points", "other"][d.v[i]]}${d.v[i] === 1 ? ` · back-off ${d.back[i]} mm` : ""}`; el.hidden = false;
  });
  return true;
}
async function load3d(p) {
  if (!init3d()) { caption(); return; }
  $("vmsg").hidden = false;
  if (!ROBOT) { const rj = await (await fetch("robot.json")).json(); ROBOT = rj.meshes.map(m => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(dec(m.v, Float32Array), 3)); g.setIndex(new THREE.BufferAttribute(dec(m.f, Uint32Array), 1)); g.computeVertexNormals(); return g; }); }
  const r = await (await fetch(`runs/${p.run}.json`)).json(); if (cur !== p || mode < 0) return;
  run = r; if (!run.methods[src]) src = Object.keys(run.methods)[0];
  scene.background = col("--view"); $("vmsg").hidden = true; controlsUI(); build(); aim(true);
}
function clear() { for (const g of Object.values(L)) { scene.remove(g); g.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); } L = {}; robotMeshes = []; propMap = []; }
const add = name => (L[name] = new THREE.Group(), scene.add(L[name]), L[name]);
const ptsObj = (p, c, size) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true })); };
function addCapture(fade) {
  const g = add("capture"), s = run.scene, p = mm(s.pos), c = dec(s.col, Uint8Array), k = dec(s.cls, Uint8Array), bg = col("--view");
  const oi = [], bi = []; for (let i = 0; i < s.n; i++) (k[i] === 2 ? oi : bi).push(i);
  const take = (idx, f) => { const P = new Float32Array(idx.length * 3), C = new Float32Array(idx.length * 3);
    idx.forEach((i, n) => { for (let j = 0; j < 3; j++) { P[n * 3 + j] = p[i * 3 + j]; C[n * 3 + j] = c[i * 3 + j] / 255 * (1 - f) + [bg.r, bg.g, bg.b][j] * f; } }); return [P, C]; };
  const [OP, OC] = take(oi, 0), [BP, BC] = take(bi, fade); g.add(ptsObj(BP, BC, 1.5)); g.add(ptsObj(OP, OC, 3.2)); run._obj = OP;
}
const w = (v, t) => `<span class="w" style="--c:var(${v})">${t}</span>`;
function build() {
  if (!run || !renderer) return; clear(); $("pick").hidden = true; const m = run.methods[src];
  if (mode === 0) { addCapture(0.6); addSuperquadrics(m); L.sq && L.sq.children.forEach(o => o.material.opacity = 0.4); }
  if (mode === 1) { addCapture(0.82); addProposals(m); }
  if (mode === 2) { addCapture(0.75); if (m?.executed) { robotAt(m.plan.grasp_at, "hand", 1); addClosedFingers(m.executed); if (m.executed.moved_mm > 0 && aimed !== src + run.run) { aimed = src + run.run; aim(); } } }
  if (mode === 3) { addCapture(0.75); if (m?.plan) { addPath(m.plan); robotAt(0, "all", 1); follow(pair?.t ?? 0); } }
  caption();
}
function follow(t) {
  const pl = run?.methods[src]?.plan, mk = cur?.methods[src]?.markers; if (!pl || !robotMeshes.length || !mk) return;
  const v = mk["close command"] + t, g = pl.grasp_at, last = pl.t.length - 1, s0 = mk["arm starts"], c = mk["close command"], st = mk["gripper stopped"] ?? c, e = mk["lift ends"];
  let i = 0;
  if (v <= s0) i = 0;
  else if (v <= c) { const pt = (v - s0) / (c - s0) * pl.t[g]; while (i < g && pl.t[i + 1] <= pt) i++; }
  else if (v <= st) i = g;
  else { const pt = pl.t[g] + Math.min(1, (v - st) / (e - st)) * (pl.t[last] - pl.t[g]); i = g; while (i < last && pl.t[i + 1] <= pt) i++; }
  robotAt(i);
}
let tw = null;
function aim(now) {
  if (!run?._obj || !renderer) return;
  const O = run._obj, n = O.length / 3, c = new THREE.Vector3(); for (let i = 0; i < n; i++) c.add(new THREE.Vector3(O[i * 3], O[i * 3 + 1], O[i * 3 + 2])); c.divideScalar(n);
  let r = 0; for (let i = 0; i < n; i++) r = Math.max(r, c.distanceTo(new THREE.Vector3(O[i * 3], O[i * 3 + 1], O[i * 3 + 2])));
  const { a, b } = run.table, up = new THREE.Vector3(-a, 1, -b).normalize(), away = c.clone().sub(up.clone().multiplyScalar(c.dot(up))).normalize(), side = new THREE.Vector3().crossVectors(up, away).normalize();
  const d = mode === 3 ? 0.85 : mode >= 1 ? Math.max(0.62, r * 7) : Math.max(0.25, r * 4);
  let tgt = mode === 3 ? c.clone().add(up.clone().multiplyScalar(0.16)).sub(away.clone().multiplyScalar(0.16)) : c.clone();
  let pos = c.clone().add(away.clone().multiplyScalar(d * 0.8)).add(side.clone().multiplyScalar(d * 0.35)).add(up.clone().multiplyScalar(d * 0.65));
  const ex = run.methods[src]?.executed;
  if (mode === 2 && ex?.moved_mm > 0) {   // a moved grasp: seen from low and from the side of the fingers, so the move back from the table shows
    const y = new THREE.Vector3(ex.pose[0][1], ex.pose[1][1], ex.pose[2][1]); y.sub(up.clone().multiplyScalar(y.dot(up))); if (y.lengthSq() < 1e-6) y.copy(side); y.normalize();
    if (y.dot(away) < 0) y.negate(); tgt.add(up.clone().multiplyScalar(0.06)); pos = tgt.clone().add(y.multiplyScalar(d * 0.85)).add(up.clone().multiplyScalar(d * 0.16));
  }
  camera.up.copy(up);
  if (now || reduce) { camera.position.copy(pos); controls.target.copy(tgt); tw = null; } else tw = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, s: performance.now() };
}
function tween() { if (!tw) return; const k = Math.min(1, (performance.now() - tw.s) / 600), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  camera.position.lerpVectors(tw.p0, tw.p1, e); controls.target.lerpVectors(tw.t0, tw.t1, e); if (k >= 1) tw = null; }

// One pair of recordings per placement. Rebuilding the 3D scene never
// recreates the video elements or resets their shared clock.
let visible = true, placementRequested = false;
const modes = Array.from(document.querySelectorAll("#modes button"));
const ready = Promise.all(["overview.json", "index.json"].map(path => fetch(path).then(r => r.json())))
  .then(([rows,index]) => { OV = rows; INDEX = index; });
function updateClock(t) {
  const elapsed = t - pair.tmin, duration = pair.tmax - pair.tmin;
  const play = $("tplay");
  const action = pair.playing ? "Pause" : elapsed >= duration - .01 ? "Replay" : "Play";
  const label = action + (METHODS.every(k => cur.methods[k].video) ? " both" : "");
  if (play.textContent !== label) play.textContent = label;
  play.classList.toggle("playing", pair.playing);
  $("ttime").textContent = elapsed.toFixed(1) + " / " + duration.toFixed(1) + " s";
  $("scrub").value = 1000 * elapsed / duration;
  $("scrub").setAttribute("aria-valuetext", elapsed.toFixed(1) + " seconds");
  if (mode === 3 && run) follow(t);
}
function recordings(p) {
  if (pair) pair.destroy();
  cur = p;
  run = null;
  if (renderer) clear();
  $("trial").dataset.id = p.id;
  $("number").textContent = "#" + p.id.slice(1);
  $("ttitle").textContent = parent.trialName(p.id);
  $("tvids").replaceChildren();
  const methods = METHODS.map(k => p.methods[k]);
  const videos = methods.map((m, i) => {
    const box = document.createElement("div");
    const name = SRC[METHODS[i]];
    box.dataset.method = METHODS[i];
    box.innerHTML = '<div class="label"><strong>' + name + '</strong>' +
      '<span class="status ' + m.outcome + '">' + ONAME[m.outcome] + '</span></div>';
    $("tvids").append(box);
    if (!m.video) {
      box.insertAdjacentHTML("beforeend", '<div class="absent">No lift was recorded.</div>');
      return null;
    }
    const v = document.createElement("video");
    v.setAttribute("aria-label", name + " recording");
    v.muted = v.playsInline = true;
    v.preload = "auto";
    v.src = parent.fileURL(m.video);
    v.onclick = () => $("tplay").click();
    box.append(v);
    return v;
  });
  const markers = methods.map(m => m.markers || methods.find(x => x.video).markers);
  pair = pairPlayer(videos, markers, {onTime:updateClock});
  pair.rate(rate);
  $("closeAt").style.left = -100 * pair.tmin / (pair.tmax - pair.tmin) + "%";
  updateClock(pair.t);
}
// Use the stored, zero-based proposal ranks and collision verdicts for
// exactly the same subset as the run viewer draws in addProposals.
function caption() {
  if (!run) return;
  const m = run.methods[src], e = m.executed, name = SRC[src];
  const el = $("caption");
  if (mode === 0) {
    el.innerHTML = src === "program"
      ? "GraspProg fitted " + w("--accent", m.superquadrics.length + " parts") + " to the points the depth camera saw."
      : "GraspGen-X reads these points directly. It has no shape model.";
  } else if (mode === 1) {
    const rank = dec(m.rank, Uint16Array), verdict = dec(m.verdict, Uint8Array);
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < m.n; i++) if (rank[i] < topk) counts[Math.min(verdict[i], 3)]++;
    const options = [1, 5, 10, 40, 100, 2000].map(k =>
      '<option value="' + k + '">' + (k === 2000 ? "all 2,000" : "top " + k) + "</option>");
    el.innerHTML = '<select id="topk" aria-label="Proposals shown">' + options.join("") + "</select> " +
      name + " proposals · " + [
        w("--pass", counts[0] + " pass unchanged"),
        w("--moved", counts[1] + " pass after moving back"),
        w("--table", counts[2] + " hit the table"),
        w("--scene", counts[3] + " hit other points")
      ].join(" · ");
    $("topk").value = topk;
    $("topk").onchange = event => { topk = +event.target.value; build(); $("topk").focus({preventScroll:true}); };
  } else if (mode === 2) {
    el.innerHTML = e ? (e.moved_mm > 0 ? "To clear the table, the robot moved the gripper " +
        w("--moved", e.moved_mm + " mm back from the orange pose") + ". " : "") +
      "The " + w("--closed", "pink pads") + " show where the fingers close." :
      "No grasp ran for " + name + ".";
  } else {
    el.innerHTML = m.plan ? "The " + w("--accent", "line") + " traces the planned fingertip path for " +
      name + ". The 3D scan stays fixed. Watch the recording to see what moved." : "No plan for " + name + ".";
  }
}
function controlsUI() {
  document.documentElement.style.setProperty("--accent", src === "program" ? "#205ca2" : "#b54e15");
  for (const k of METHODS) {
    const button = $("v-" + k);
    button.setAttribute("aria-pressed", k === src);
    button.disabled = !run?.methods[k];
  }
  for (const b of modes) b.setAttribute("aria-pressed", +b.dataset.m === mode);
}
async function showMode(m) {
  mode = m;
  $("trial").dataset.mode = mode;
  controlsUI();
  if (mode === -1) {
    $("caption").textContent = METHODS.every(k => cur.methods[k].video)
      ? "The recordings are synchronized at the command to close the gripper."
      : "Only GraspGen-X had a plan for this placement. GraspProg’s proposals are available in 3D.";
    return;
  }
  if (!run) {
    $("caption").textContent = "";
    $("vmsg").hidden = false;
    await load3d(cur);
  } else {
    build();
    aim(true);
  }
}
// A trial link records placement, view, method and the reader's active
// outcome filter. Change the URL only in response to a selection.
const views = ["videos", "fit", "proposals", "grasp", "plan"];
const groups = {all:"All", one:"Only one held", both:"Both held", neither:"Neither held"};
let group = "all", subset = [];
function chooseGroup(key) {
  group = key;
  subset = OV.filter(row => {
    const n = METHODS.filter(k => row.methods[k].outcome === "held").length;
    return group === "all" || groups[group] === [groups.neither, groups.one, groups.both][n];
  });
  if (!subset.includes(cur)) return chooseGroup("all");
  $("group").hidden = group === "all";
  $("summary").textContent = groups[group] + " · " + (subset.indexOf(cur) + 1) + " of " + subset.length;
}
function setAddress(update=true) {
  const anchor = "#robot/" + cur.id.slice(1) + "/" + views[mode + 1] + "/" + src +
                 (group === "all" ? "" : "/" + group);
  $("permalink").href = parent.location.href.split("#")[0] + anchor;
  if (update) parent.setTrialAddress(anchor);
}
$("clear-filter").onclick = () => {
  chooseGroup("all");
  parent.clearTrialFilter();
  setAddress();
};
$("permalink").onclick = async event => {
  event.preventDefault();
  setAddress();
  const link = $("permalink");
  try {
    await navigator.clipboard.writeText(link.href);
    link.textContent = "Copied";
  } catch {
    link.textContent = "See address bar";
  }
  setTimeout(() => { link.textContent = "Copy link"; }, 1800);
};
async function selectTrial(id, m, options={}) {
  placementRequested = true;
  await ready;
  const p = OV.find(row => row.id === id);
  if (!p) return;
  if (p !== cur) recordings(p);
  if (options.source) src = options.source;
  chooseGroup(options.filter || group);
  await showMode(m);
  setAddress(!options.silent);
}
for (const b of modes) b.onclick = async () => {
  await showMode(+b.dataset.m);
  setAddress();
  parent.revealTrial();
};
for (const k of METHODS) $("v-" + k).onclick = () => {
  src = k;
  controlsUI();
  build();
  if (mode === 2) aim(true);
  setAddress();
};
function step(delta) {
  const i = (subset.indexOf(cur) + delta + subset.length) % subset.length;
  selectTrial(subset[i].id, mode);
}
$("prev").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("browse").onclick = () => parent.browseTrials(cur.id, false, group);
$("tplay").onclick = () => pair.playing ? pair.pause() : pair.play();
$("scrub").oninput = e => {
  const f = +e.target.value / 1000;
  pair.pause();
  pair.seek(pair.tmin + f * (pair.tmax - pair.tmin));
};
$("closeAt").onclick = () => { pair.pause(); pair.seek(0); };
const rates = document.querySelectorAll(".rate");
for (const b of rates) b.onclick = () => {
  rate = +b.dataset.r;
  pair.rate(rate);
  for (const r of rates) r.setAttribute("aria-pressed", b === r);
};
window.setVisible = value => { visible = value; if (!value) pair?.pause(); };
document.addEventListener("visibilitychange", () => { if (document.hidden) pair?.pause(); });
ready.then(() => {
  if (!placementRequested) selectTrial("p12", -1, {silent:true});
});
