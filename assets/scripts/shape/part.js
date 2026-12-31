/* part.js (i2): the figure "one part" in #task.  One superquadric, drawn by gf3d.js with the benchmark's own mesh of a
   part (sqg6/grade.py part_mesh), so what is drawn is what is scored.  The reader moves its two exponents, its taper and
   its bend about the local z axis.  Limits as in sqg6/contract.py: exponents 0.1 .. 1.9, taper -1 .. 1, bend curvature
   0 .. max_bend (a part cannot be bent tighter than its own thickness, nor into a closed loop). */
(function () {
  "use strict";
  const fig = document.getElementById("part-fig");
  if (!fig || !window.GF3D) return;
  const A = [0.32, 0.22, 0.5];                       // half-lengths a1, a2, a3 (local z is drawn upright)
  const R = [1, 0, 0, 0, 0, 1, 0, -1, 0];             // local -> page: x -> x, y -> -z, z -> y (a rotation)
  const st = { e1: 0.1, e2: 0.1, kx: 0, ky: 0, bend: 0, al: 0 };
  const PRESETS = { box: [0.1, 0.1], cylinder: [0.1, 1], ellipsoid: [1, 1], "double cone": [1.9, 1], octahedron: [1.9, 1.9] };

  // contract.max_bend, the bound for the bend about z: 1 / max(max(s1, s2), s3 / pi), s = tapered half-lengths
  const maxBendZ = (kx, ky) => { const s = [A[0] * (1 + Math.abs(kx)), A[1] * (1 + Math.abs(ky)), A[2]]; return 1 / Math.max(Math.max(s[0], s[1]), s[2] / Math.PI); };
  const part = () => ({ a: A, e: [st.e1, st.e2], R, t: [0, 0, 0], taper: [st.kx, st.ky],
    bend: [st.bend * maxBendZ(st.kx, st.ky), st.al, 0, 0, 0, 0] });

  const canvas = fig.querySelector("canvas");
  const obj = { id: "part", centre: [0, 0, 0], radius: 0.62, floor: -0.52, given: new Float32Array(0), parts: {} };
  const view = GF3D.view(canvas, { object: obj, parts: [part()], given: false, palette: [getComputedStyle(document.documentElement).getPropertyValue("--ours").trim() || "#2266b3"],
    camera: GF3D.camera({ yaw: 0.65, pitch: 0.32, zoom: 1 }), floor: true, mesh: 64, outline: 0 });

  const $ = (s) => fig.querySelector(s);
  const out = {};
  fig.querySelectorAll("[data-out]").forEach((e) => { out[e.dataset.out] = e; });
  const fmt = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  function update() {
    view.set({ parts: [part()] });
    out.e1.textContent = fmt(st.e1); out.e2.textContent = fmt(st.e2);
    out.kx.textContent = fmt(st.kx); out.ky.textContent = fmt(st.ky);
    out.bend.textContent = st.bend < 0.005 ? "none" : "radius " + (1 / (st.bend * maxBendZ(st.kx, st.ky)) / A[2]).toFixed(2) + " × a3";
    out.al.textContent = Math.round(st.al * 180 / Math.PI) + "°";
    const ex = (v) => (v >= 9.95 ? v.toFixed(0) : v.toFixed(2));
    out.fe2a.textContent = out.fe2b.textContent = ex(2 / st.e2); out.fe21.textContent = ex(st.e2 / st.e1); out.fe1.textContent = ex(2 / st.e1);
    // the pad's dot
    dot.setAttribute("cx", padX(st.e2)); dot.setAttribute("cy", padY(st.e1));
    for (const b of fig.querySelectorAll("[data-preset]")) { const p = PRESETS[b.dataset.preset]; b.setAttribute("aria-pressed", String(Math.abs(p[0] - st.e1) < 0.02 && Math.abs(p[1] - st.e2) < 0.02)); }
  }

  // sliders
  fig.querySelectorAll("input[type=range]").forEach((inp) => {
    inp.value = st[inp.name];
    inp.addEventListener("input", () => { st[inp.name] = parseFloat(inp.value); update(); });
  });
  fig.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => { [st.e1, st.e2] = PRESETS[b.dataset.preset]; update(); }));
  $("[data-reset]").addEventListener("click", () => {
    Object.assign(st, { kx: 0, ky: 0, bend: 0, al: 0 });
    fig.querySelectorAll("input[type=range]").forEach((inp) => { inp.value = st[inp.name]; }); update();
  });

  // the exponent pad: x = e2 (cross-section), y = e1 (profile along z); drag the dot
  const pad = $(".pt-pad"), S = 172, M = 14;
  const padX = (e2) => M + (e2 - 0.1) / 1.8 * S, padY = (e1) => M + (e1 - 0.1) / 1.8 * S;
  const dot = pad.querySelector(".pt-dot");
  const drag = (ev) => {
    const r = pad.getBoundingClientRect(), sx = 200 / r.width;
    const x = (ev.clientX - r.left) * sx, y = (ev.clientY - r.top) * sx;
    st.e2 = Math.min(1.9, Math.max(0.1, 0.1 + (x - M) / S * 1.8)); st.e1 = Math.min(1.9, Math.max(0.1, 0.1 + (y - M) / S * 1.8)); update();
  };
  pad.addEventListener("pointerdown", (ev) => { pad.setPointerCapture(ev.pointerId); drag(ev); pad.onpointermove = drag; });
  pad.addEventListener("pointerup", () => { pad.onpointermove = null; });
  update();
})();
