/* complete.js: figures of the complete-cloud program (owner i5).  Needs inside.js (GFInside).
   Figure "inside": the program's first step, its inside estimate, computed live from the object's 4,096 points by
   inside.js (identical to the program's own grid, checked by _build/stages/check_inside.py), shown on a slice. */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function rgb(hex) { const n = parseInt(hex.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

  // ------------------------------------------------------------------------------------------- the inside figure
  function insideFigure(root) {
    const canvas = $("canvas.cpl-slice", root), thumb = $("canvas.cpl-thumb", root);
    const stepsEl = root.querySelectorAll(".cpl-steps > li"), sliceIn = $("input.cpl-z", root), rIn = $("input.cpl-r", root);
    const chips = $(".cpl-objects", root), readR = $(".cpl-read-r", root), readIn = $(".cpl-read-in", root), busy = $(".cpl-busy", root);
    const S = { objects: [], obj: null, P: null, E: null, rScale: 1, step: 0, k: 0, anim: 1, view: null, cache: {} };
    const C = { paper: rgb("#ffffff"), shell: rgb("#bcc3cc"), out: rgb("#e3e8ee"), inside: rgb(css("--ours-soft") || "#cfe0f3"),
      insideEdge: css("--ours") || "#2266b3", ink: css("--ink") || "#1d2127", muted: css("--muted") || "#646b75" };

    function setStep(s) {
      S.step = s; stepsEl.forEach((li, i) => li.classList.toggle("on", i === s));
      root.dataset.step = s; animate();
    }
    stepsEl.forEach((li, i) => li.querySelector(".stp-h").addEventListener("click", () => setStep(i)));
    $(".cpl-prev", root).addEventListener("click", () => setStep(Math.max(0, S.step - 1)));
    $(".cpl-next", root).addEventListener("click", () => setStep(Math.min(stepsEl.length - 1, S.step + 1)));

    let raf = 0;
    function animate() {
      cancelAnimationFrame(raf); const t0 = performance.now(), dur = S.step === 2 ? 1600 : S.step === 3 ? 1100 : 0;
      const tick = (now) => { S.anim = dur ? Math.min(1, (now - t0) / dur) : 1; draw(); if (S.anim < 1) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    }

    function fit(cv) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); return [g, w, h];
    }

    // world (x, y) of the slice -> canvas pixels; the slice is the plane z = const, x to the right, y up
    function makeView(w, h) {
      const P = S.P, mn = [Infinity, Infinity], mx = [-Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) for (let d = 0; d < 2; d++) { mn[d] = Math.min(mn[d], P[i + d]); mx[d] = Math.max(mx[d], P[i + d]); }
      const pad = 0.07, sx = (w - 40) / (mx[0] - mn[0] + 2 * pad), sy = (h - 100) / (mx[1] - mn[1] + 2 * pad), s = Math.min(sx, sy);
      const cx = (mn[0] + mx[0]) / 2, cy = (mn[1] + mx[1]) / 2;
      return { s, X: (x) => w / 2 + (x - cx) * s, Y: (y) => (h + 60) / 2 - (y - cy) * s };   // room for the legend above
    }

    const off = document.createElement("canvas");
    function draw() {
      if (!S.E) return;
      const [g, w, h] = fit(canvas), E = S.E, [nx, ny, nz] = E.dims, k = S.k, v = S.view || (S.view = makeView(w, h));
      g.clearRect(0, 0, w, h);
      // the cells of the slice, one pixel each, then scaled up without smoothing
      off.width = nx; off.height = ny;
      const og = off.getContext("2d"), img = og.createImageData(nx, ny), d = img.data;
      let fmax = 1; if (S.step >= 2) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const t = (i * ny + j) * nz + k; if (E.outside[t]) fmax = Math.max(fmax, E.flood[t]); }
      const fNow = S.step === 2 ? S.anim * (fmax + 1) : Infinity, sNow = S.step === 3 ? S.anim * E.grow : E.grow;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const t = (i * ny + j) * nz + k, p = 4 * ((ny - 1 - j) * nx + i);
        let c = null, a = 255;
        const shell = E.dist[t] <= E.r;
        if (S.step === 1) c = shell ? C.shell : null;
        else if (S.step === 2) c = E.outside[t] && E.flood[t] <= fNow ? C.out : shell ? C.shell : C.paper;
        else if (S.step >= 3) {
          if (E.outside[t]) c = C.out;
          else if (E.dout[t] - sNow > 0) c = C.inside;
          else c = shell ? C.shell : C.paper;
          if (c === C.shell && S.step === 3) a = Math.round(255 * (1 - 0.65 * S.anim));
        }
        if (c) { d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = a; }
      }
      og.putImageData(img, 0, 0);
      const x0 = v.X(E.lo + E.box0[0] * E.h), y1 = v.Y(E.lo + (E.box0[1] + ny) * E.h);
      g.imageSmoothingEnabled = false;
      g.drawImage(off, x0, y1, nx * E.h * v.s, ny * E.h * v.s);
      // the border of the box the program works in (step 3: the flood starts there)
      if (S.step === 2) { g.strokeStyle = C.muted; g.setLineDash([4, 4]); g.lineWidth = 1; g.strokeRect(x0 + .5, y1 + .5, nx * E.h * v.s - 1, ny * E.h * v.s - 1); g.setLineDash([]); }
      // points near the plane, and at step 2 the cross-sections of their balls
      const z = E.lo + (E.box0[2] + k + 0.5) * E.h, P = S.P, r = E.r;
      if (S.step === 1) {
        g.strokeStyle = "rgba(29,33,39,0.22)"; g.lineWidth = 0.8; g.beginPath();
        for (let i = 0; i < P.length; i += 3) { const dz = Math.abs(P[i + 2] - z); if (dz < r) { const rr = Math.sqrt(r * r - dz * dz) * v.s; g.moveTo(v.X(P[i]) + rr, v.Y(P[i + 1])); g.arc(v.X(P[i]), v.Y(P[i + 1]), rr, 0, 2 * Math.PI); } }
        g.stroke();
      }
      for (let i = 0; i < P.length; i += 3) {
        const dz = Math.abs(P[i + 2] - z); if (dz >= r) continue;
        g.fillStyle = C.ink; g.globalAlpha = S.step >= 3 ? 0.55 : 1 - 0.6 * dz / r;
        g.beginPath(); g.arc(v.X(P[i]), v.Y(P[i + 1]), S.step === 0 ? 2.1 : 1.7, 0, 2 * Math.PI); g.fill();
      }
      g.globalAlpha = 1;
      // the boundary of the inside, in the program's colour
      if (S.step >= 3) {
        const cs = E.h * v.s, ins = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && E.dout[(i * ny + j) * nz + k] - sNow > 0 && !E.outside[(i * ny + j) * nz + k];
        g.strokeStyle = C.insideEdge; g.lineWidth = 1.4; g.globalAlpha = S.step === 3 ? S.anim : 1; g.beginPath();
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
          if (!ins(i, j)) continue;
          const X0 = x0 + i * cs, Y0 = y1 + (ny - 1 - j) * cs;
          if (!ins(i - 1, j)) { g.moveTo(X0, Y0); g.lineTo(X0, Y0 + cs); }
          if (!ins(i + 1, j)) { g.moveTo(X0 + cs, Y0); g.lineTo(X0 + cs, Y0 + cs); }
          if (!ins(i, j + 1)) { g.moveTo(X0, Y0); g.lineTo(X0 + cs, Y0); }
          if (!ins(i, j - 1)) { g.moveTo(X0, Y0 + cs); g.lineTo(X0 + cs, Y0 + cs); }
        }
        g.stroke(); g.globalAlpha = 1;
      }
      // scale bar: r
      const bx = w - 24 - r * v.s, by = h - 18; g.fillStyle = C.ink; g.fillRect(bx, by, r * v.s, 2);
      g.font = "500 12px " + css("--sans"); g.fillStyle = C.muted; g.textAlign = "right"; g.fillText("r", bx - 6, by + 5); g.textAlign = "left";
      drawThumb();
    }

    function drawThumb() {
      const [g, w, h] = fit(thumb), E = S.E, P = S.P; g.clearRect(0, 0, w, h);
      let mn = [Infinity, Infinity], mx = [-Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) { mn = [Math.min(mn[0], P[i]), Math.min(mn[1], P[i + 2])]; mx = [Math.max(mx[0], P[i]), Math.max(mx[1], P[i + 2])]; }
      const s = Math.min((w - 16) / (mx[0] - mn[0]), (h - 16) / (mx[1] - mn[1])), cx = (mn[0] + mx[0]) / 2, cz = (mn[1] + mx[1]) / 2;
      const X = (x) => w / 2 + (x - cx) * s, Z = (zz) => h / 2 + (zz - cz) * s;
      g.fillStyle = "rgba(29,33,39,0.35)";
      for (let i = 0; i < P.length; i += 3) g.fillRect(X(P[i]) - 0.6, Z(P[i + 2]) - 0.6, 1.2, 1.2);
      const z = E.lo + (E.box0[2] + S.k + 0.5) * E.h;
      g.strokeStyle = C.insideEdge; g.lineWidth = 2; g.beginPath(); g.moveTo(4, Z(z)); g.lineTo(w - 4, Z(z)); g.stroke();
      thumb._z = (py) => cz + (py - h / 2) / s;
    }

    function setSliceZ(z) {
      const E = S.E; S.k = Math.min(E.dims[2] - 1, Math.max(0, Math.round((z - E.lo) / E.h - 0.5) - E.box0[2]));
      sliceIn.value = S.k; S.anim = 1; draw();
    }
    sliceIn.addEventListener("input", () => { S.k = +sliceIn.value; S.anim = 1; cancelAnimationFrame(raf); draw(); });
    let dragging = false;
    const onThumb = (e) => { const b = thumb.getBoundingClientRect(); if (thumb._z) setSliceZ(thumb._z(e.clientY - b.top)); };
    thumb.addEventListener("pointerdown", (e) => { dragging = true; thumb.setPointerCapture(e.pointerId); onThumb(e); });
    thumb.addEventListener("pointermove", (e) => { if (dragging) onThumb(e); });
    thumb.addEventListener("pointerup", () => { dragging = false; });

    // The estimate takes a few hundred ms: it runs in a Web Worker (inside.js), so the page never stops answering.
    // Where a worker cannot start (a page opened from file:// in some browsers), it runs here instead.
    let worker = null, jobs = 0; const waiting = {};
    try { worker = new Worker(GFInside.workerURL()); worker.onmessage = (e) => { const f = waiting[e.data.id]; delete waiting[e.data.id]; if (f) f(e.data.E); };
      worker.onerror = () => { worker = null; Object.keys(waiting).forEach((k) => { const f = waiting[k]; delete waiting[k]; f(null); }); }; } catch (err) { worker = null; }
    function estimate(P, rScale) {
      return new Promise((res) => {
        if (!worker) return setTimeout(() => res(GFInside.estimate(P, { rScale })), 20);
        const id = ++jobs; waiting[id] = (E) => res(E || GFInside.estimate(P, { rScale }));
        worker.postMessage({ id, points: P, rScale });
      });
    }
    async function compute() {
      const key = S.obj.id + "|" + S.rScale, obj = S.obj;
      const zKeep = S.E ? S.E.lo + (S.E.box0[2] + S.k + 0.5) * S.E.h : null;
      busy.hidden = false;
      const E = S.cache[key] || (S.cache[key] = await estimate(S.P, S.rScale));
      if (S.obj !== obj || key !== S.obj.id + "|" + S.rScale) return false;     // the reader moved on meanwhile
      S.E = E; busy.hidden = true;
      sliceIn.max = S.E.dims[2] - 1;
      let nIn = 0; for (let t = 0; t < S.E.inside.length; t++) nIn += S.E.inside[t];
      readR.textContent = S.rScale === 1 ? "r as in the program" : "r = " + S.rScale.toFixed(2) + " × the program's";
      readIn.textContent = "; " + nIn.toLocaleString("en-US") + " cells inside";
      setSliceZ(zKeep !== null ? zKeep : middleZ(S.P));
      return true;
    }

    function middleZ(P) { let a = Infinity, b = -Infinity; for (let i = 2; i < P.length; i += 3) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); } return (a + b) / 2; }

    async function load(o) {
      S.obj = o; chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.id === o.id ? "true" : "false"));
      busy.hidden = false;
      const buf = new Uint8Array(await (await fetch("data/complete/" + o.id + ".f16")).arrayBuffer());
      if (S.obj !== o) return;
      S.P = GFInside.halfToFloat(buf); S.view = null; S.E = null;
      if (await compute()) animate();
    }

    rIn.addEventListener("input", () => { readR.textContent = "r = " + (+rIn.value).toFixed(2) + " × the program's"; });
    rIn.addEventListener("change", () => {
      S.rScale = +rIn.value;
      compute().then((ok) => { if (ok) animate(); });
    });
    window.addEventListener("resize", () => { S.view = null; draw(); });

    async function start() {
      S.objects = await (await fetch("data/complete/objects.json")).json();
      const order = (root.dataset.order || "").split(",");                     // the step-through's order
      S.objects.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
      chips.innerHTML = S.objects.map((o) => `<button type="button" data-id="${o.id}">${o.category[0].toUpperCase() + o.category.slice(1)}</button>`).join("");
      chips.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) load(S.objects.find((o) => o.id === b.dataset.id)); });
      await load(S.objects.find((o) => o.category === root.dataset.first) || S.objects[0]);
      // once, when the figure is first on screen: walk through the four steps from the first, until the reader touches it
      let tour = 0, touched = false;
      const stopTour = () => { touched = true; clearInterval(tour); tour = 0; };
      ["pointerdown", "keydown", "wheel"].forEach((ev) => root.addEventListener(ev, stopTour, { once: true }));
      const seen = new IntersectionObserver((es) => {
        if (!es.some((e) => e.intersectionRatio > 0.6)) return;
        seen.disconnect(); if (touched) return;
        setStep(0);
        tour = setInterval(() => { if (S.step >= stepsEl.length - 1) return stopTour(); setStep(S.step + 1); }, 2600);
      }, { threshold: [0.6] });
      seen.observe($(".stp-grid", root));
    }
    // start soon after the page has loaded (24 KB and a worker's half second), so that the figure is drawn before it is
    // reached; its first state is the last step, the result, which makes the point without any interaction
    S.step = stepsEl.length - 1; stepsEl.forEach((li, i) => li.classList.toggle("on", i === S.step)); root.dataset.step = S.step;
    const go = () => setTimeout(start, 300);
    if (document.readyState === "complete") go(); else window.addEventListener("load", go, { once: true });
  }

  document.querySelectorAll(".cpl-inside").forEach(insideFigure);
})();

/* Steps of the complete-cloud program for the shared step-through player (stages.js, owner i6), which reads
   window.GF_STAGE_STEPS[task], window.GF_STAGE_RULES[task] and window.GF_STAGE_POST[task].  Since 2026-11-28 (w3) the
   program is the one of the swarm13 round (swarm13/program c490399, plain copy outputs/sqg13/gate_snap/c490399b34); the
   texts follow its code (decompose.py and the files named under each step) and its README.  Until then they described
   the earlier program (paper_record/programs/shape_complete/final, paper_record/docs/method_shape_complete.md). */
(function () {
  "use strict";
  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  function measures(S) {           // this object's own measures, as per-object facts (keys obj.shp.ID.COLUMN.N)
    if (!S.facts) return "";
    const f = (col, nd) => { const k = `obj.shp.${S.id}.${col}.${nd}`; return `<span data-fact="${k}">${S.facts[k]}</span>`; };
    const row = (name, col, nd, hi) => `<tr><td>${name}</td><td class="ours">${f("ours_" + col, nd)}</td><td class="sf">${f("superflex_" + col, nd)}</td><td class="stp-better">${hi}</td></tr>`;
    return `<table class="stp-m"><tr><th>This object</th><th class="ours">ours</th><th class="sf">SuperFlex</th><th></th></tr>` +
      row("IoU", "iou", 3, "higher is better") + row("F-score", "fscore", 3, "higher is better") + row("parts", "parts", 0, "") + "</table>";
  }
  const RULES = { near: { colour: "#2b9a66", name: "tangent planes of the two nearest points" },
                  field: { colour: "#7d5bbf", name: "inside the closed surface (grid estimate)" } };
  window.GF_STAGE_RULES = Object.assign(window.GF_STAGE_RULES || {}, { shp: RULES });
  // the steps after the last refine, in the order decompose.py runs them; [name, what it does]
  const POST = {
    trim: ["Cut back", "ends that reach past the part's own points are cut back"],
    shell: ["Hollow into solid", "plates around an empty middle become one solid"],
    merge: ["One body, one part", "touching parts that form one compact body become one part"],
    panels: ["One panel, one slab", "thin parts on one panel become one slab"],
    gaps: ["Gaps closed", "a part is stretched up or down to the part it stands on or under"],
    islands: ["Floating groups", "floating groups of parts are joined to the body"],
    rods: ["Thin rods", "thin runs of points no part reaches become round rods"],
  };
  const GROUPS = { post_a: ["trim", "shell"], post_b: ["merge", "panels"], post_c: ["gaps", "islands", "rods"] };
  window.GF_STAGE_POST = Object.assign(window.GF_STAGE_POST || {}, { shp: { POST, GROUPS, ran: () => true } });
  const TEXT = {
    trim: `every part that is not bent gets its own points: the given points within 0.025 of its surface or inside it (at
      least 10). Along each of its axes, an end that reaches more than 0.03 past the farthest of them is cut back to 0.01
      past it, unless less than a fifth of the part would remain. Along the taper axis the taper is recomputed so that the
      cross-sections that stay do not change; a part tapered across keeps its narrow end and has its wide end cut back.`,
    shell: `cavities are the empty cells of a 64 × 64 × 64 grid from which at least 80% of 98 straight rays are stopped
      by the given points. The parts that touch a cavity and lie at least 60% inside its box form a group; a group of at
      least 3 parts (a lamp shade or a hollow box drawn as plates) is tried as one solid: tapered, with flat ends and a
      square, round or rounded-square outline, upright or along the axes of the group's points, fitted to those points
      and then adjusted to them by least squares. The solid replaces the group when its side lies on the points (mean
      distance at most 0.015), at most 5% of them lie more than 0.03 outside it (3% for a long body lying down), it holds
      at least 60% of the cavity, and it would bury few of the points that face open air. Parts left at least 60% inside
      the solid go too. Only surfaces are judged here, no IoU: the true object is the hollow shell.`,
    merge: `groups of 2 to 5 touching parts are scored with the group replaced by one part over the inside points they
      cover, started as a box or a cylinder; the best two groups are refined alone (30 steps). One part replaces its
      group when IoU − 20 × surface distance − 0.04 × parts does not fall (so one part fewer is worth 0.04), the surface
      distance between the group's points and its parts rises by at most 0.006, the new part holds at least 60% of each
      old part and lies at least 80% on the inside guess or the old parts; its exponents stay at 1 or below. Repeated up
      to 8 times.`,
    panels: `thin parts (thickness at most 0.35 of their middle size, not rods) whose faces agree within 25°, whose
      centres lie within 0.04 of each other's mid-plane and whose points touch become one slab over the points they hold
      (a rectangle, or an ellipse when that fits the outline better); if that is refused, one slab bent in a circular
      arc; two touching thin parts at up to 50° (a back in two halves) may also become one bent slab. A change is kept
      when the IoU with the inside guess falls by at most 0.03 and the surface distance rises by at most 0.0003.`,
    gaps: `a part with an axis within about 25° of the vertical that stops less than 0.12 short of a part above or below
      it, lies at least half within its footprint seen from above, and carries less (a footprint less than half the
      other's, or a standing rod), is stretched along that axis until it overlaps the other by 0.005, its far end kept
      in place. Only where given points fill the gap (in at least 60% of its 0.01-high slices, counting only points no
      third part explains) and where the IoU with the inside guess falls by at most 0.005.`,
    islands: `a group of touching parts that touches neither the main group (the one with the largest part) nor the
      floor, and lies within 0.15 of the main group across a mostly vertical gap, has its nearest part stretched across
      the gap along its axis that points across it (when the main group's part there is a rod pointing across the gap, a
      stem under a head, the rod is stretched instead); only where given points lie along the gap.`,
    rods: `given points farther than 0.02 from every part's surface, inside no part and lying along a line (their
      neighbours spread along one direction) are grouped into straight or arc-shaped runs; a run of at least 10 points,
      at least 0.08 long and 4 times longer than wide becomes a round rod with flat ends, bent along its arc when it
      curves. Each end is stretched into a part or another rod within 0.08 of it; rods joined to nothing are dropped
      unless, together, they are long and stand on the floor. A thin bar the fit made may be replaced by a longer rod
      through its points. Rods are added while the object has fewer than 16 parts.`,
  };
  const ruleList = (S, g) => "<ul class=\"stp-rules\">" + GROUPS[g].filter((k) => S.stages.post.some((p) => p.step === k)).map((k) => `<li><b>${POST[k][0]}:</b> ${TEXT[k]}</li>`).join("") + "</ul>";
  window.GF_STAGE_STEPS = Object.assign(window.GF_STAGE_STEPS || {}, { shp: [
    { key: "given", title: "The given points", show: "given", ref: "code: decompose.py",
      text: () => `<p>The program gets <span data-fact="points_given">4,096</span> points spread evenly over the whole
        surface of the object, and nothing else: no normals, no name of the object. The points are used as they are, in the
        dataset's own frame, where objects are about one unit across and y is up.</p>` },
    { key: "labels", title: "Guess the inside", show: "labels", ref: "code: occupancy.py",
      text: (S) => { const c = S.labels.counts; return `<p>Balls of radius r seal the
        surface, a flood from the border marks the outside, and the outside is grown back by r. Close to a point whose
        direction is clear, the tangent planes of its two nearest points decide instead.</p><p class="stp-count">The program
        labels ${fmt(S.labels.of)} random points of the cube from −0.55 to 0.55; inside:
        <span style="color:${RULES.field.colour}">${fmt(c.field || 0)} by the grid estimate</span>,
        <span style="color:${RULES.near.colour}">${fmt(c.near || 0)} by the tangent planes</span>.</p>`; } },
    { key: "greedy", title: "Boxes, one at a time", show: "greedy", anim: "greedy", ref: "code: parts.py, decompose.py",
      text: (S) => `<p>Boxes are added one at a time, each the box that most raises <b>IoU − 1.0 × overlap</b> against the
        labelled points (IoU: the shared volume out of the volume either covers; overlap: the share of the boxes' volume
        inside two or more boxes). Each box is found exactly on a grid of 24 cells, in the dataset's axes or along the
        largest piece not yet covered, and its faces are then set on the labelled points. Boxes are added while the gain is
        at least 0.003, at most 16; then each box is searched again given the others.</p><p>When some box is less than 90%
        inside (one box over a tunnel or an open table), a second search runs in which every box pays more for the outside
        it covers. Both are cut down on the labels at a price of 0.05 per box, and the second is taken when it scores more
        than 0.015 higher; then it keeps the boxes its own cut at 0.024 per box leaves, plus boxes of the first search that
        hold given points the kept ones leave far away.</p><p>${S.stages.second_search ? `Here the second search was taken: ${S.stages.greedy.length} boxes, of which the program goes on with ${S.stages.boxes.length}.` : `${S.stages.greedy.length} boxes here${S.stages.searches > 1 ? "; the second search ran and did not do better" : ""}.`}</p>` },
    { key: "refine1", title: "Adjust all parts together", show: "refine1", anim: "refine1", ref: "code: sqfit.py refine_fast, decompose.py",
      text: () => `<p>Each box's own z axis is first set to its axis nearest the vertical. Then all parts are changed
        together in 100 small steps of gradient ascent (Adam): moved, turned, resized, rounded (the two exponents run from
        box-like 0.1 to 1.9) and <b>tapered</b> along their z axis (at most 0.6). What rises is a smooth version of the IoU,
        measured on about 24,000 points drawn more densely near the estimated surface, minus 8 × a term that pulls the
        surface of the union onto the given points, minus 0.2 × a smooth overlap.</p><p>Two limits keep shapes plain: a
        part at least 3 times wider than its height along z keeps a flat profile (e1 at most 0.25), and a part much longer
        than its z may taper along its length only a little. Shown: the program's own parts after every fifth step.</p>` },
    { key: "taper", title: "Choose each part's taper axis", show: "taper", ref: "code: taperaxis.py",
      text: (S) => { const n = S.stages.taper_axis.changed.length; return `<p>A part can taper only along its own z axis, so far
        the one nearest the vertical: a wing or a rifle stock could not narrow along its length. Each part with at least 1%
        of the parts' volume, in turn, with the others held, is fitted again for 30 steps with each of its longer axes as the
        taper axis; a new axis is taken when that fit scores better, on the points around the part, by more than 0.002.</p>
        <p>${n ? `<b>${n === 1 ? "One part" : n + " parts"}</b> changed here (dark); all parts are adjusted together again below.` : "No part changed here."}</p>`; } },
    { key: "completed", title: "Parts for points no part reaches", show: "completed", ref: "code: complete.py",
      text: (S) => { const add = S.stages.completed.length - S.stages.n_refined; return `<p>Given points farther than 0.03 from
        every part's surface, and inside no part, are grouped; for the largest group a box, a cylinder and an ellipsoid
        along the group's axes are tried, and the best is added if it brings the parts' surface closer to the given points
        by more than 0.0005 (with a small weight on IoU). Up to four parts are added this way: thin legs, arms, wing
        tips.</p><p>${add ? `<b>${add === 1 ? "One part" : add + " parts"} added</b> here (dark).` : "On this object no group qualified: nothing is added."}</p>`; } },
    { key: "pruned", title: "Remove parts that do not pay", show: "pruned", anim: "pruned", ref: "code: budget.py",
      text: (S) => { const n = S.stages.completed.length, k = S.stages.keep.length; return `<p>Parts are removed one at a time,
        always the one whose removal raises <b>IoU − 0.024 × parts − 20 × surface distance</b> most, while it rises. The
        boxes were proposed generously on purpose; this step decides how many parts the object gets.</p><p>${n - k ?
        `<b>${n - k} of ${n}</b> parts removed here, in the order shown (red: the one just removed).` : "No part is removed here."}</p>`; } },
    { key: "refine2", title: "Adjust again", show: "refine2", anim: "refine2", ref: "code: decompose.py",
      text: (S) => `<p>${S.stages.refine2 ? "Because parts were added or removed, or a taper axis changed, all parts are adjusted together once more, 80 steps, starting sharper." :
        "No part was added or removed and no taper axis changed, so there is no second adjustment."}</p>` },
    { key: "post_a", title: "Cut back; hollows into solids", show: "post", anim: "post", group: "post_a", ref: "code: trim.py, shell.py, enclose.py",
      text: (S) => `<p>From here on, rules about the given points change the parts directly, one after another (the picture
        plays them in order; dark: parts this rule changed or added).</p>` + ruleList(S, "post_a") },
    { key: "post_b", title: "One part for one body", show: "post", anim: "post", group: "post_b", ref: "code: merge.py, panels.py",
      text: (S) => `<p>The prune can only drop a part. These rules replace several parts by one:</p>` + ruleList(S, "post_b") },
    { key: "post_c", title: "Gaps and thin rods", show: "post", anim: "post", group: "post_c", ref: "code: gaps.py, rods.py",
      text: (S) => `<p>Rules that join what should touch, and add what the volume fit cannot see:</p>` + ruleList(S, "post_c") },
    { key: "final", title: "The result", show: "final", ref: "",
      text: (S) => `<p>${S.stages.final.length === 1 ? "The one part the program returned, the one that was scored," :
        `The ${S.stages.final.length} parts the program returned, the ones that were scored,`} drawn against the object's surface (grey).</p><p>Compare with <span class="sf">SuperFlex</span>'s
        parts for the same points with the switch below the picture.</p>` + measures(S) },
  ] });
})();
