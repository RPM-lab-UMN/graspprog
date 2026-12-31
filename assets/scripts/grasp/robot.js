/* robot.js (v3): section 4, the real-robot study.  Builds the 25 placement cards from data/robot.json (made by
   _build/robot_pack.py from the study's lifts.csv) and the player that shows both lifts of one placement.
   No number is computed or shown here except the placement's own label (p01..p25); the counts are data-fact spans. */
(function () {
  "use strict";
  const grid = document.querySelector(".rb-grid"); if (!grid) return;
  // bars: each segment's length is the count its own data-fact span shows
  document.querySelectorAll(".rb-bar > span").forEach((s) => { const n = parseFloat(s.textContent); s.style.flex = `${isFinite(n) ? n : 0} 1 0`; if (!(n > 0)) s.hidden = true; });
  const WORD = { held: "held", dropped: "dropped", missed: "missed", no_plan: "no plan" };
  const NAME = { o: "Our program", g: "GraspGen-X" };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const M = "media/robot/";
  // the run viewer names placements as this page does (p01..p25) and opens one from the address's #pNN
  const VIEWER = (document.querySelector(".rb-viewer a.go") || {}).href || "";
  let P = [];
  function shot(e, k) {
    const s = document.createElement("div"); s.className = "rb-shot " + k;
    if (e.media) s.innerHTML = `<img loading="lazy" decoding="async" alt="" src="${parent.fileURL(M + e.media + "_close.jpg")}"><img class="end" loading="lazy" decoding="async" alt="" src="${parent.fileURL(M + e.media + "_end.jpg")}">`;
    else s.innerHTML = `<div class="rb-none">nothing was run</div>`;
    s.insertAdjacentHTML("beforeend", `<span class="rb-oc ${e.outcome}">${WORD[e.outcome]}</span>` + (e.moved ? `<span class="rb-mv" title="moved back along its approach to clear the table">moved</span>` : ""));
    return s;
  }
  fetch("data/robot.json").then((r) => r.json()).then((d) => {
    P = d;
    d.forEach((p, i) => {
      const c = document.createElement("button"); c.type = "button"; c.className = "rb-card";
      c.setAttribute("aria-label", `${p.object}: GraspProg ${WORD[p.m.ours.outcome]}, GraspGen-X ${WORD[p.m.gx.outcome]}. Open both lifts.`);
      const pair = document.createElement("div"); pair.className = "rb-pair";
      pair.append(shot(p.m.gx, "g"), shot(p.m.ours, "o"));
      c.append(pair); c.insertAdjacentHTML("beforeend", `<div class="rb-name"><span class="id">${p.id.slice(1)}</span><span>${parent.trialName(p.id)}</span></div>`);
      c.addEventListener("click", e => choose(p, e));
      p.card = c; grid.append(c);
    });
    initGallery();
  }).catch((e) => console.warn("robot.json", e));

  // ---- the other picture of each placement: the camera's points of the object and GraspProg's parts
  const modeBtns = document.querySelectorAll(".rb-mode button"); let partsCam = null, partsBuilt = false;
  function buildParts() {
    if (partsBuilt || !window.GF3D) return; partsBuilt = true;
    partsCam = GF3D.camera({ yaw: 0.5, pitch: 0.42 });
    P.forEach((p) => {
      const box = document.createElement("div"); box.className = "rb-3d"; const cv = document.createElement("canvas");
      cv.setAttribute("role", "img"); cv.setAttribute("aria-label", `The camera's points of the ${p.object} and GraspProg's parts`);
      box.append(cv); p.card.querySelector(".rb-pair").after(box);
      fetch(M + p.id + "_parts.json").then((r) => r.json()).then((d) => {
        const f = (a) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / 1000; return o; };
        const o = GF3D.make({ id: p.id, task: "fr", centre: [0, 0, 0], given: f(d.pts), surface: new Float32Array(0), normals: new Float32Array(0),
          parts: { ours: d.parts.map((n) => GF3D.partFromNumbers(n.concat([0, 0, 0, 0, 0, 0, 0, 0]))) } });
        // frame: the middle of the object's points' box (2nd to 98th percentile on each axis) and the distance holding 98% of them
        const G = o.given, n = G.length / 3, q = (k, f) => { const a = []; for (let i = k; i < G.length; i += 3) a.push(G[i]); a.sort((x, y) => x - y); return a[Math.floor(f * (n - 1))]; };
        const ce = [0, 1, 2].map((k) => (q(k, 0.02) + q(k, 0.98)) / 2), D = [];
        for (let i = 0; i < G.length; i += 3) D.push(Math.hypot(G[i] - ce[0], G[i + 1] - ce[1], G[i + 2] - ce[2]));
        D.sort((a, b) => a - b); const r = Math.max(0.015, D[Math.floor(0.98 * (D.length - 1))]);
        GF3D.view(cv, { object: o, frame: { centre: ce, radius: r * 1.02 }, camera: GF3D.camera({ yaw: 0.5, pitch: 0.42 }), floor: false, surface: false,
          method: "ours", palette: GF3D.tints.ours, given: true, givenAlpha: 0.7, givenSize: 1.4,
          points: [{ xyz: f(d.tab), colour: "#b9bfc8", size: 1.3, alpha: 0.8 }] });
      }).catch((e) => console.warn(p.id, e));
    });
  }
  modeBtns.forEach((b) => b.addEventListener("click", () => {
    const m = b.dataset.mode; modeBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    grid.dataset.mode = m; if (m === "parts") buildParts();
    document.querySelectorAll(".rb-hint").forEach((e) => { e.hidden = e.dataset.for !== m; });
  }));

    // Extend the original placement grid. A card always returns to the
  // same inline player, including when the thumbnail is a 3D fit.
  const filters = Array.from(document.querySelectorAll("[data-filter]"));
  let filter, start;
  grid.addEventListener("pointerdown", event => { start = [event.clientX, event.clientY]; }, true);
  function choose(p, event) {
    if (event.detail && start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) return;
    parent.chooseTrial(p.id, grid.dataset.mode === "parts" ? 0 : -1);
  }
  function filterBy(key) {
    filter = key;
    for (const b of filters) b.setAttribute("aria-pressed", b.dataset.filter === key);
    for (const p of P) p.card.hidden = key !== "all" && key !== p.group;
    window.scrollTo(0, 0);
  }
  function initGallery() {
    const state = window.gallery;
    for (const p of P) {
      const count = Object.values(p.m).filter(m => m.outcome === "held").length;
      p.group = ["neither", "one", "both"][count];
      p.card.dataset.id = p.id;
      if (p.id === state.id) p.card.setAttribute("aria-current", "true");
    }
    for (const b of filters) {
      const key = b.dataset.filter;
      b.textContent += " (" + P.filter(p => key === "all" || p.group === key).length + ")";
      b.onclick = () => filterBy(key);
    }
    filterBy(state.filter);
    if (state.mode === "parts") document.querySelector('button[data-mode="parts"]').click();
    window.galleryState = () => ({filter, mode:grid.dataset.mode, top:scrollY});
    window.scrollTo(0, state.top);
  }
})();
