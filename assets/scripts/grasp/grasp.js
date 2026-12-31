/* grasp.js: the grasp site's object files, gripper outlines, opening figure, examples and object viewer.  Uses gf3d.js.
   Object files (obj/{val,acr,rq}/<id>[-<kind>].json, written by _build/pack_gallery.py) hold, in the object's own frame and
   centred on the middle of its bounding box: 2,500 points of the true surface with normals (integers: 0.1 mm, normals
   times 127), and per cloud the method was given (one cloud for the two-finger gripper, two for the three-finger hand):
   the given points, the program's parts (17 numbers each: 3 half-lengths, 2 exponents, rotation row by row, centre), and
   the first 50 poses of each method (rotation row by row, then the position of the gripper's base) with a verdict:
   two-finger, the scorer's (g good, h hits the object, n no successful labelled grasp nearby, r repeats an earlier pose);
   three-finger, the simulation's (g held, f dropped, h the opened hand hits the object, so not simulated).  GraspGen's
   ACRONYM poses were not saved by the scored run; those files have graspgen: null.
   The examples (#examples) are built from data/gallery.json (written by _build/fill.py, with the text of every number). */
(function () {
  "use strict";
  const GS = (window.GS = {});
  const dec = (a, s) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] * s; return o; };
  const files = {};

  // ---------------------------------------------------------------- grippers
  // The Franka gripper as the scorer describes it (sqg4/contract.py): base at the origin, approach along +z, palm front at
  // z 0.066, fingers at x = +-0.04 reaching z 0.1122.  Drawn as its outline: stem, palm bar, two fingers.
  const FRANKA = [[[0, 0, 0], [0, 0, 0.066]], [[-0.04, 0, 0.066], [0.04, 0, 0.066]], [[-0.04, 0, 0.066], [-0.04, 0, 0.1122]], [[0.04, 0, 0.066], [0.04, 0, 0.1122]]];
  // the point between the fingers, in the gripper's base frame (to tell whether a pose is inside a picture)
  const MIDDLE = { franka: [0, 0, 0.09], robotiq3f: [0, 0.11, 0] };
  const STEP = { franka: 0.0011, robotiq3f: 0.0018 };
  const segsOf = (o) => (o.gripper === "robotiq3f" ? o.outline.map((s) => [s.slice(0, 3), s.slice(3, 6)]) : FRANKA);
  const tr = (T, p) => [T[0] * p[0] + T[1] * p[1] + T[2] * p[2] + T[9], T[3] * p[0] + T[4] * p[1] + T[5] * p[2] + T[10], T[6] * p[0] + T[7] * p[1] + T[8] * p[2] + T[11]];
  GS.outlinePoints = function (T, segs, step) {
    segs = segs || FRANKA; step = step || STEP.franka; const out = [];
    for (const [a, b] of segs) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.ceil(L / step));
      for (let i = 0; i <= n; i++) { const s = i / n; out.push(tr(T, [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), a[2] + s * (b[2] - a[2])])); }
    }
    return out;
  };
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  GS.COL = { ours: "#17497f", graspgen: "#9c4414", good: "#1f8f61", hits: "#c62828", other: "#9aa1ab" };   // good: verdict colour of the solid grippers and markers
  // point sets drawing a list of poses; colour by verdict: good / held in the method's colour, hits red, other failures grey
  GS.gripperSet = function (list, method, opt) {        // opt: {segs, step (the gripper's outline; default Franka), colour, size}
    opt = opt || {}; const P = [], C = [], segs = opt.segs, step = opt.step;
    for (const g of list) {
      const col = hex(opt.colour || (g.v === "g" ? GS.COL[method] : g.v === "h" ? GS.COL.hits : GS.COL.other));
      for (const p of GS.outlinePoints(g.T, segs, step)) { P.push(p[0], p[1], p[2]); C.push(col[0], col[1], col[2]); }
    }
    return { xyz: new Float32Array(P), colours: new Uint8Array(C), size: opt.size || 2.6, alpha: 1 };
  };
  const cacheSets = new WeakMap();
  GS.poses = function (cl, method, n) {
    let c = cacheSets.get(cl); if (!c) cacheSets.set(cl, (c = {}));
    const k = method + n; return c[k] || (c[k] = GS.gripperSet(GS.list(cl, method).slice(0, n), method, { segs: cl.segs, step: STEP[cl.gripper] }));
  };
  // every ranked pose of a method (from the -all file once loaded; before that, the first 50 of the object file)
  GS.list = (cl, m) => (cl.full && cl.full[m]) || cl.poses[m] || [];
  GS.OUTLINE_MAX = 50;      // up to this many poses: each as the gripper's outline; more: each as a short line and a dot
  const APPROACH = { franka: [0, 0, 1], robotiq3f: [0, 1, 0] }, GLYPH = 0.04, GSTEP = 0.002;
  // Many poses: for each, a line 4 cm long along the direction of approach ending at the point between the fingers (a dot).
  // Built once for all poses of a method; the first n are sub-arrays of it.
  function glyphs(cl, m) {
    let c = cacheSets.get(cl); if (!c) cacheSets.set(cl, (c = {}));
    const key = "glyph" + m + GS.list(cl, m).length; if (c[key]) return c[key];
    const L = GS.list(cl, m), mid = MIDDLE[cl.gripper], ap = APPROACH[cl.gripper], k = Math.round(GLYPH / GSTEP) + 1;
    const P = new Float32Array(L.length * k * 3), C = new Uint8Array(L.length * k * 3), D = new Float32Array(L.length * 3), DC = new Uint8Array(L.length * 3);
    L.forEach((g, i) => {
      const col = hex(g.v === "g" ? GS.COL.good : g.v === "h" ? GS.COL.hits : GS.COL.other), skip = g.v === "i";
      for (let j = 0; j < k; j++) {
        const s = GLYPH * (1 - j / (k - 1)), p = skip ? [NaN, NaN, NaN] : tr(g.T, [mid[0] - s * ap[0], mid[1] - s * ap[1], mid[2] - s * ap[2]]);
        P.set(p, (i * k + j) * 3); C.set(col, (i * k + j) * 3);
      }
      D.set(skip ? [NaN, NaN, NaN] : tr(g.T, mid), i * 3); DC.set(col, i * 3);
    });
    return (c[key] = { P, C, D, DC, k });
  }
  // the point sets a panel shows: the first n poses of method m, dimmed when one pose is picked out, and the picked pose
  GS.panelSets = function (cl, m, n, sel) {
    const out = [], dim = sel ? 0.22 : 1, L = GS.list(cl, m); n = Math.min(n, L.length);
    if (n > 0 && n <= GS.OUTLINE_MAX) { const s = GS.poses(cl, m, n); out.push(dim < 1 ? Object.assign({}, s, { alpha: dim }) : s); }
    else if (n > 0) {
      const g = glyphs(cl, m);
      out.push({ xyz: g.P.subarray(0, n * g.k * 3), colours: g.C.subarray(0, n * g.k * 3), size: 1.6, alpha: dim });
      out.push({ xyz: g.D.subarray(0, n * 3), colours: g.DC.subarray(0, n * 3), size: 4.2, alpha: dim });
    }
    if (sel && sel.m === m && L[sel.rank]) out.push(GS.gripperSet([L[sel.rank]], m, { segs: cl.segs, step: STEP[cl.gripper] * 0.6, colour: GS.HL, size: 5.5 }));
    return out;
  };
  GS.HL = "#00a884";

  // ---------------------------------------------------------------- solid grippers (data/grippers.json, _build/gripper_mesh.py)
  // The Franka Hand's own shape in the scorer's frame (hand, and one finger with its pad at x = 0), and the three-finger hand
  // as the scorer uses it (opened).  A pose is drawn as the solid gripper; for the Franka gripper the fingers can be drawn
  // closed: both move in together until one pad meets the object's true surface (a drawing only: the scorer judges the
  // open gripper and never closes it).
  let gripLoad = null;
  const b64 = (t, Ty) => { const b = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); return new Ty(b.buffer); };
  function unpackMesh(m) {
    const q = b64(m.pos, Int16Array), n = b64(m.nrm, Int8Array), V = new Float32Array(q.length), N = new Float32Array(n.length);
    for (let i = 0; i < q.length; i++) V[i] = q[i] * 1e-5;
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; N[i] = n[i] / l; N[i + 1] = n[i + 1] / l; N[i + 2] = n[i + 2] / l; }
    return { V, N, tri: b64(m.tri, Uint16Array), tone: m.tone ? b64(m.tone, Uint8Array) : null };
  }
  GS.grippers = function () {
    return gripLoad || (gripLoad = fetch(document.documentElement.dataset.grippers || "data/grippers.json").then((r) => r.json()).then((d) => {
      const out = {}; for (const k in d) { out[k] = {}; for (const part in d[k]) if (d[k][part] && d[k][part].pos) out[k][part] = unpackMesh(d[k][part]); }
      if (d.robotiq3f && d.robotiq3f.links) Object.assign(out.robotiq3f, { links: d.robotiq3f.links.map(unpackMesh), chain: d.robotiq3f.chain, opened: d.robotiq3f.opened });
      return (GS.GRIP = out);
    }));
  };
  // colours of the solid: [light shell, dark parts]
  // colours of the solid: the body [light shell, dark parts] is always the same; the fingers [light, dark] say the verdict:
  // good (held, for the hand) green, hits the object red, other failures grey; the same for both methods
  GS.BODY_ALPHA = 0.55;
  GS.SOLID = { body: ["#9babc1", "#3b4048"], link: "#c3c8cf", good: ["#43b383", "#17684a"], hits: ["#e05a5a", "#9b1c1c"], other: ["#b4bac2", "#6b727c"], pick: ["#3fcfa6", "#00634d"] };
  // half the distance between the pads once closed on the true surface: the largest |x| (in the gripper's frame) of the
  // surface points that lie between the pads (|y| within the finger's half-thickness, z along the pads, |x| inside the opening)
  GS.closeWidth = function (cl, T) {
    const S = cl.surface, R = T, t = [T[9], T[10], T[11]]; let w = 0;
    for (let i = 0; i < S.length; i += 3) {
      const d0 = S[i] - t[0], d1 = S[i + 1] - t[1], d2 = S[i + 2] - t[2];
      const x = R[0] * d0 + R[3] * d1 + R[6] * d2, y = R[1] * d0 + R[4] * d1 + R[7] * d2, z = R[2] * d0 + R[5] * d1 + R[8] * d2;
      if (Math.abs(y) < 0.0105 && z > 0.0585 && z < 0.1122 && Math.abs(x) < 0.04) w = Math.max(w, Math.abs(x));
    }
    return w;
  };
  // one pose as a solid in the object's frame: {data, index, groups, alpha}
  // the three-finger hand's links at joint values q: per link a 3 x 4 transform (rows) in the hand's frame (_build/gripper_mesh.py)
  const rotM = (ax, t) => { const [x, y, z] = ax, c = Math.cos(t), s = Math.sin(t), C = 1 - c; return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C]; };
  const mul34 = (A, B) => { const o = new Array(12); for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) o[4 * r + c] = A[4 * r] * B[c] + A[4 * r + 1] * B[4 + c] + A[4 * r + 2] * B[8 + c]; o[4 * r + 3] = A[4 * r] * B[3] + A[4 * r + 1] * B[7] + A[4 * r + 2] * B[11] + A[4 * r + 3]; } return o; };
  function linkPoses(G, q) {
    return G.chain.map((ch) => { let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
      for (const [O, ax, j] of ch) { M = mul34(M, O); if (j >= 0) { const R = rotM(ax, q[j]); M = mul34(M, [R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0]); } }
      return M; });
  }
  // one pose as the solid gripper in the object's frame: [fingers mesh, body mesh] on shared vertices.  Franka: opt.w half
  // the opening (default open, 0.04).  Hand: opt.dofs the 11 joint values (default the opened hand the scorer tests).
  GS.solid = function (T, gripper, opt) {
    const G = GS.GRIP && GS.GRIP[gripper]; if (!G) return null; opt = opt || {};
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], W = opt.w != null ? opt.w : 0.04;
    const pieces = gripper === "franka" ? [[G.hand, I, 0], [G.finger, [1, 0, 0, -W, 0, 1, 0, 0, 0, 0, 1, 0], 1], [G.finger, [-1, 0, 0, W, 0, 1, 0, 0, 0, 0, 1, 0], 1]]
      : [[G.hand, I, 0]].concat(linkPoses(G, opt.dofs || G.opened).map((M, k) => [G.links[k], M, 1]));
    let nv = 0; for (const [m] of pieces) nv += m.V.length / 3;
    const data = new Float32Array(nv * 6), bins = [[], [], [], []]; let base = 0;
    const P = [T[0], T[1], T[2], T[9], T[3], T[4], T[5], T[10], T[6], T[7], T[8], T[11]];
    for (const [m, L, fing] of pieces) {
      const k = m.V.length / 3, A = mul34(P, L);
      for (let i = 0; i < k; i++) {
        const x = m.V[3 * i], y = m.V[3 * i + 1], z = m.V[3 * i + 2], nx = m.N[3 * i], ny = m.N[3 * i + 1], nz = m.N[3 * i + 2], o = 6 * (base + i);
        data[o] = A[0] * x + A[1] * y + A[2] * z + A[3]; data[o + 1] = A[4] * x + A[5] * y + A[6] * z + A[7]; data[o + 2] = A[8] * x + A[9] * y + A[10] * z + A[11];
        data[o + 3] = A[0] * nx + A[1] * ny + A[2] * nz; data[o + 4] = A[4] * nx + A[5] * ny + A[6] * nz; data[o + 5] = A[8] * nx + A[9] * ny + A[10] * nz;
      }
      for (let j = 0; j < m.tri.length; j += 3) { const a = m.tri[j]; bins[2 * fing + ((m.tone && !m.tone[a]) ? 1 : 0)].push(a + base, m.tri[j + 1] + base, m.tri[j + 2] + base); }
      base += k;
    }
    // two meshes on the same vertices: the fingers (opaque) and the body (opt.bodyAlpha: see-through, so that it does not hide the object)
    let col = opt.colours || GS.SOLID.body.concat(GS.SOLID.good);
    if (gripper === "robotiq3f") col = [col[0], col[1], GS.SOLID.link, col[2]];      // the hand: finger links grey, fingertips in the verdict's colour
    const Ix = nv > 65535 ? Uint32Array : Uint16Array, mk = (ks, alpha) => {
      const index = new Ix([].concat(...ks.map((k) => bins[k]))), groups = []; let first = 0;
      ks.forEach((k) => { if (bins[k].length) groups.push({ first, count: bins[k].length, colour: col[k] }); first += bins[k].length; });
      return { data, index, groups, alpha, outline: opt.outline, prepass: alpha < 1 };
    };
    const a = opt.alpha != null ? opt.alpha : 1;
    return [mk([2, 3], a), mk([0, 1], a * (opt.bodyAlpha != null ? opt.bodyAlpha : 1))];
  };
  // one pose of a list as a solid (cached): fingers closed on the true surface if the pose is good (Franka gripper)
  const solidCache = new WeakMap();
  GS.solidOf = function (cl, m, i) {
    let c = solidCache.get(cl); if (!c) solidCache.set(cl, (c = {}));
    const g = GS.list(cl, m)[i], key = m + i + (cl.full ? "f" : ""); if (!g || g.v === "i" || !GS.GRIP) return null;
    return c[key] || (c[key] = GS.solid(g.T, cl.gripper, { w: g.v === "g" && cl.gripper === "franka" ? GS.closeWidth(cl, g.T) : null, dofs: cl.dofs && cl.dofs[m] ? cl.dofs[m][i] : null,
      colours: GS.SOLID.body.concat(g.v === "g" ? GS.SOLID.good : g.v === "h" ? GS.SOLID.hits : GS.SOLID.other), outline: 1, bodyAlpha: GS.BODY_ALPHA }));
  };
  // what a panel shows of the first n poses of method m: one pose as the solid gripper (the first, or the picked one), the
  // others as markers (a short line along the approach, a dot between the fingers), dimmed when a pose of this panel is picked
  GS.panelLook = function (cl, m, n, sel) {
    const L = GS.list(cl, m); n = Math.min(n, L.length); if (n <= 0) return { points: [], meshes: [] };
    const mine = sel && sel.m === m && sel.rank < n, k = mine ? sel.rank : 0, g = glyphs(cl, m), dim = mine ? 0.3 : 1, pts = [];
    for (const [a, b] of [[0, k], [k + 1, n]]) if (b > a) {
      pts.push({ xyz: g.P.subarray(a * g.k * 3, b * g.k * 3), colours: g.C.subarray(a * g.k * 3, b * g.k * 3), size: n > 200 ? 1.2 : 1.8, alpha: dim });
      pts.push({ xyz: g.D.subarray(a * 3, b * 3), colours: g.DC.subarray(a * 3, b * 3), size: n > 200 ? 3 : 5, alpha: dim });
    }
    const s = GS.solidOf(cl, m, k); return { points: pts, meshes: s || [] };
  };

  // markers for a list of poses (outside the object files): [lines, dots], coloured by verdict unless opt.colour
  GS.markers = function (list, gripper, opt) {
    opt = opt || {}; const mid = MIDDLE[gripper], ap = APPROACH[gripper], k = Math.round(GLYPH / GSTEP) + 1, P = [], C = [], D = [], DC = [];
    for (const g of list) {
      const col = hex(opt.colour || (g.v === "g" ? GS.COL.good : g.v === "h" ? GS.COL.hits : GS.COL.other));
      for (let j = 0; j < k; j++) { const s = GLYPH * (1 - j / (k - 1)); P.push(...tr(g.T, [mid[0] - s * ap[0], mid[1] - s * ap[1], mid[2] - s * ap[2]])); C.push(...col); }
      D.push(...tr(g.T, mid)); DC.push(...col);
    }
    return [{ xyz: new Float32Array(P), colours: new Uint8Array(C), size: opt.size || 1.8, alpha: opt.alpha != null ? opt.alpha : 1 },
            { xyz: new Float32Array(D), colours: new Uint8Array(DC), size: (opt.size || 1.8) * 2.8, alpha: opt.alpha != null ? opt.alpha : 1 }];
  };

  // the -all file: every ranked pose of each method (two-finger gripper), decoded (see _build/pack_gallery.py encode)
  async function inflate(b64) {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  }
  function unplane(bytes, off, count, size) { const out = new Uint8Array(count * size); for (let p = 0; p < size; p++) for (let i = 0; i < count; i++) out[i * size + p] = bytes[off + p * count + i]; return out.buffer; }
  const LETTER = { franka: ["g", "h", "n", "r", "i"], robotiq3f: ["g", "h", "f"] };
  async function decodeAll(e, gripper) {
    const K = e.n, b = await inflate(e.z), pos = new Int16Array(unplane(b, 0, 3 * K, 2)), q = new Int8Array(b.buffer, 6 * K, 4 * K), v = b.subarray(10 * K, 11 * K), c = new Float32Array(unplane(b, 11 * K, K, 4));
    const out = new Array(K);
    for (let i = 0; i < K; i++) {
      let x = q[4 * i] / 127, y = q[4 * i + 1] / 127, z = q[4 * i + 2] / 127, w = q[4 * i + 3] / 127; const l = Math.hypot(x, y, z, w) || 1; x /= l; y /= l; z /= l; w /= l;
      out[i] = { T: [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
        pos[3 * i] * e.s, pos[3 * i + 1] * e.s, pos[3 * i + 2] * e.s], v: LETTER[gripper][v[i]], c: isFinite(c[i]) ? c[i] : null };
    }
    return out;
  }
  GS.loadAll = function (o) {
    if (o.allLoad) return o.allLoad;
    if (o.set === "rq") return (o.allLoad = Promise.resolve(o));          // the three-finger files already hold every simulated pose
    return (o.allLoad = fetch(o.url.replace(/\.json$/, "-all.json")).then((r) => { if (!r.ok) throw new Error(r.url + " " + r.status); return r.json(); }).then(async (d) => {
      for (let k = 0; k < d.clouds.length; k++) {
        const cl = o.clouds[k], f = {};
        for (const m of ["ours", "graspgen"]) f[m] = d.clouds[k][m] ? await decodeAll(d.clouds[k][m], o.gripper) : null;
        // the first poses must be those of the object file (same rank, verdict and score; pose within the rounding)
        for (const m of ["ours", "graspgen"]) if (f[m] && cl.poses[m]) cl.poses[m].forEach((g, i) => { const h = f[m][i]; if (!(h.v === g.v || (h.v === "i" && g.v === "n"))) console.warn("pose " + i + " differs", m); });
        cl.full = f;
      }
      return o;
    }));
  };

  // ---------------------------------------------------------------- object files
  // The picture's frame: the true object and the first n poses of both methods, but at most twice the object's size (for
  // the hand, at least the object plus 10 cm): poses far from the object (on a misplaced table) may fall outside; how many
  // do is counted (GS.outside) and said under the picture.
  function frameOf(cl, n, all) {
    const S = cl.surface; let c = [0, 0, 0]; for (let i = 0; i < S.length; i++) c[i % 3] += S[i] / (S.length / 3);
    let rs = 0; for (let i = 0; i < S.length; i += 3) rs = Math.max(rs, Math.hypot(S[i] - c[0], S[i + 1] - c[1], S[i + 2] - c[2]));
    let r = rs;
    for (const m of ["ours", "graspgen"]) for (const g of GS.list(cl, m).slice(0, n)) if (g.v !== "i") for (const p of GS.outlinePoints(g.T, cl.segs, 0.01)) r = Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]));
    const cap = cl.gripper === "robotiq3f" ? Math.max(2 * rs, rs + 0.1) : 2 * rs;
    return { centre: c, radius: all ? r : Math.min(r, cap) };
  }
  // with solid grippers: the object and the whole of each method's first pose (hand and fingers), so that neither is cut by
  // the picture's edge.  The frame is the sphere round the box that holds them all.  A first pose whose point between the
  // fingers lies farther than 2.5 times the object's radius (or its radius + 10 cm) from the object (on a misplaced table)
  // is left out of the frame, and the note under a card says how many poses are off the picture.
  function frameSolid(cl, lead) {
    const f = frameOf(cl, 0), c = f.centre, S = cl.surface, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let rs = 0;
    const put = (x, y, z) => { lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); lo[2] = Math.min(lo[2], z); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); hi[2] = Math.max(hi[2], z); };
    for (let i = 0; i < S.length; i += 3) { rs = Math.max(rs, Math.hypot(S[i] - c[0], S[i + 1] - c[1], S[i + 2] - c[2])); put(S[i], S[i + 1], S[i + 2]); }
    const cap = Math.max(2.5 * rs, rs + 0.1), pts = [];
    for (const m of ["ours", "graspgen"]) GS.list(cl, m).slice(0, lead).forEach((g) => {
      if (g.v === "i") return; const mid = tr(g.T, MIDDLE[cl.gripper]); if (Math.hypot(mid[0] - c[0], mid[1] - c[1], mid[2] - c[2]) > cap) return;
      const s = GS.solid(g.T, cl.gripper, {}); if (!s) return; const D = s[0].data;
      for (let i = 0; i < D.length; i += 6) { put(D[i], D[i + 1], D[i + 2]); pts.push(D[i], D[i + 1], D[i + 2]); }
    });
    const k = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]; let r = 0;
    for (let i = 0; i < S.length; i += 3) r = Math.max(r, Math.hypot(S[i] - k[0], S[i + 1] - k[1], S[i + 2] - k[2]));
    for (let i = 0; i < pts.length; i += 3) r = Math.max(r, Math.hypot(pts[i] - k[0], pts[i + 1] - k[1], pts[i + 2] - k[2]));
    return { centre: k, radius: r };
  }
  GS.frameSolid = frameSolid;
  // The view a picture opens with, chosen from a grid of directions (pitch -0.1 .. 0.8 every 0.1 rad, yaw every 0.08 rad)
  // by a fixed score.  For each method's first pose: how squarely it looks across the closing direction (two fingers: along
  // the fingers' thickness, so both pads and what lies between them are seen; the hand: along its z, square to its
  // approach and its closing), and how
  // little of the object the gripper's body hides (the share of the true surface's points inside the body's box on the
  // screen and behind its front), and how little of the object lies in front of the grasp (points within 2 cm of the point
  // between the fingers on the screen and more than 1.5 cm nearer the eye); the worse-seen pose counts.  Plus how broadly the object is seen, less a little for
  // looking from far above or below.
  const boxes = {};
  function bodyBox(gripper) {      // the bounds of the gripper's body (not the fingers), from its mesh
    if (boxes[gripper]) return boxes[gripper]; const V = GS.GRIP[gripper].hand.V, b = [1, 1, 1, -1, -1, -1];
    for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], V[i + k]); b[k + 3] = Math.max(b[k + 3], V[i + k]); }
    return (boxes[gripper] = b);
  }
  GS.bestView = function (cl, lead) {
    const P = []; for (const m of ["ours", "graspgen"]) GS.list(cl, m).slice(0, lead || 1).forEach((g) => { if (g.v !== "i") P.push(g.T); });
    if (!P.length) return null; let best = null; const cand = []; const S = cl.surface, ns = S.length / 3, step = Math.max(1, Math.floor(ns / 250));
    const BODY = bodyBox(cl.gripper), fr = cl.gripper === "franka";
    const corners = P.map((T) => { const c = []; for (let i = 0; i < 8; i++) c.push(tr(T, [BODY[i & 1 ? 3 : 0], BODY[i & 2 ? 4 : 1], BODY[i & 4 ? 5 : 2]])); return c; });
    for (let p = -0.1; p <= 0.81; p += 0.1) for (let y = 0; y < 6.283; y += 0.08) {
      const d = [Math.cos(p) * Math.sin(y), Math.sin(p), Math.cos(p) * Math.cos(y)];      // from the object towards the eye
      const ux = [Math.cos(y), 0, -Math.sin(y)], uy = [-Math.sin(p) * Math.sin(y), Math.cos(p), -Math.sin(p) * Math.cos(y)];
      let sc = Infinity;
      P.forEach((T, k) => {
        // two fingers: along the fingers' thickness (the gripper's y); the hand: along its z, square to both its approach (y)
        // and its closing (x), so that the fingers are seen curling round the object
        const across = fr ? Math.abs(T[1] * d[0] + T[4] * d[1] + T[7] * d[2]) : Math.abs(T[2] * d[0] + T[5] * d[1] + T[8] * d[2]);
        // the body's box on the screen (orthographic): its corners' extent along ux and uy, and its front (largest depth along d)
        const C = corners[k]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, front = -1e9;
        for (const q of C) { const a = q[0] * ux[0] + q[1] * ux[1] + q[2] * ux[2], b = q[0] * uy[0] + q[1] * uy[1] + q[2] * uy[2], z = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); front = Math.max(front, z); }
        // and how much of the object lies in front of the point between the fingers (within 2 cm of it on the screen)
        const g = tr(T, MIDDLE[cl.gripper]), ga = g[0] * ux[0] + g[1] * ux[1] + g[2] * ux[2], gb = g[0] * uy[0] + g[1] * uy[1] + g[2] * uy[2], gz = g[0] * d[0] + g[1] * d[1] + g[2] * d[2];
        let hid = 0, n = 0, cover = 0;
        for (let i = 0; i < ns; i += step) {
          const q0 = S[3 * i], q1 = S[3 * i + 1], q2 = S[3 * i + 2], a = q0 * ux[0] + q1 * ux[1] + q2 * ux[2], b = q0 * uy[0] + q1 * uy[1] + q2 * uy[2], z = q0 * d[0] + q1 * d[1] + q2 * d[2]; n++;
          if (a > x0 && a < x1 && b > y0 && b < y1 && z < front) hid++;
          if (z > gz + 0.015 && (a - ga) * (a - ga) + (b - gb) * (b - gb) < 4e-4) cover++;
        }
        sc = Math.min(sc, 0.6 * across + 0.8 * (1 - hid / n) + 0.6 * (1 - Math.min(1, cover / 6)));
      });
      // how broadly the object is seen: the square root of the determinant of its points' spread on the screen
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, m = 0;
      for (let i = 0; i < ns; i += step) { const q0 = S[3 * i], q1 = S[3 * i + 1], q2 = S[3 * i + 2], a = q0 * ux[0] + q1 * ux[1] + q2 * ux[2], b = q0 * uy[0] + q1 * uy[1] + q2 * uy[2]; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; m++; }
      sa /= m; sb /= m; const area = Math.sqrt(Math.max(0, (saa / m - sa * sa) * (sbb / m - sb * sb) - (sab / m - sa * sb) ** 2));
      sc -= 0.15 * Math.abs(p - 0.35);
      cand.push({ sc, area, yaw: y, pitch: p });
    }
    const amax = Math.max(...cand.map((c) => c.area)) || 1;
    for (const c of cand) { c.sc += 0.5 * c.area / amax; if (!best || c.sc > best.sc) best = c; }
    return { yaw: best.yaw, pitch: best.pitch };
  };
  GS.outside = function (cl, method, n, frame) {
    const f = frame || cl.frameAll, mid = MIDDLE[cl.gripper]; let k = 0;
    for (const g of (cl.poses[method] || []).slice(0, n)) { const p = tr(g.T, mid); if (Math.hypot(p[0] - f.centre[0], p[1] - f.centre[1], p[2] - f.centre[2]) > f.radius * 1.05) k++; }
    return k;
  };
  GS.load = function (url) {
    
          if (!files[url] && Object.keys(files).length >= 5) delete files[Object.keys(files)[0]];
          if (!files[url]) files[url] = fetch(url).then((r) => { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); }).then((d) => {
      const surface = dec(d.surface, 1e-4), normals = dec(d.normals, 1 / 127), segs = segsOf(d);
      const clouds = d.clouds.map((c, i) => {
        const o = GF3D.make({ id: d.id + "/" + i, task: d.set, centre: [0, 0, 0], given: dec(c.given, 1e-4), surface, normals,
          parts: { ours: c.parts.map((n) => GF3D.partFromNumbers(n.concat([0, 0, 0, 0, 0, 0, 0, 0]))) } });
        Object.assign(o, { kind: c.kind, poses: { ours: c.ours, graspgen: c.graspgen }, cameraPos: c.camera, segs, gripper: d.gripper });
        o.frameAll = frameOf(o, 10); o.frameWide = frameOf(o, 50, true); return o;
      });
      const obj = { id: d.id, set: d.set, gripper: d.gripper, name: d.name, raw: d.raw, clouds, url };
      // the three-finger hand: the joint values at which the simulation's closing ended, per cloud, method and rank
      // (data/hand/, _build/hand_dofs.py); without them the hand is drawn opened
      if (d.gripper !== "robotiq3f") return obj;
      return fetch(url.replace("obj/rq/", "data/hand/")).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((h) => {
        if (h) clouds.forEach((cl, k) => { cl.dofs = h.clouds[k]; }); return obj; });
    });
    return files[url];
  };

  // the views of one cloud: given (true surface + given points) | the network (given points + its poses) | ours (parts + its
  // poses).  With two canvases (no stored network poses): given | ours.
  GS.trio = function (canvases, o, opt) {
    const ex = canvases[0]._gsTrio; if (ex) { ex.setObject(o, opt && opt.cloud); return ex; }
    opt = Object.assign({ n: 10, cloud: 0, camera: GF3D.camera({ yaw: 0.7, pitch: 0.35 }) }, opt || {});
    // canvases: given | network | ours; two canvases: given | ours, or with opt.pair network | ours (the network's view then
    // also shows the true surface, faint, under the given points)
    const two = canvases.length === 2 && !opt.pair, cl0 = o.clouds[opt.cloud];
    const base = { object: cl0, camera: opt.camera, frame: cl0.frameAll, floor: false, pointSize: opt.pointSize || 2.2 };
    const v = [GF3D.view(canvases[0], Object.assign({}, base, opt.pair ? { method: null, given: true, givenAlpha: opt.givenAlpha || 0.9, givenSize: opt.givenSize || 0, surface: opt.surface || 0.45 } : { method: null, surface: true, given: true }))];
    if (!two && !opt.pair) v.push(GF3D.view(canvases[1], Object.assign({}, base, { method: null, given: true, givenAlpha: 0.9 })));
    v.push(GF3D.view(canvases[canvases.length - 1], Object.assign({}, base, { method: "ours", palette: GF3D.tints.ours, given: false })));
    const sets = (m, n) => (t.cl.poses[m] ? GS.panelSets(t.cl, m, n, t.sel) : []);
    const t = { views: v, camera: opt.camera, o, cl: cl0, k: opt.cloud, n: opt.n, more: {}, wide: false, sel: null, solid: opt.solid !== false,
      frame() { if (GS.GRIP && t.solid && !t.wide) return t.cl.frameSolid || (t.cl.frameSolid = frameSolid(t.cl, 1)); if (!t.wide) return t.cl.frameAll; const k = "wide" + t.n + (t.cl.full ? "f" : ""); return t.cl[k] || (t.cl[k] = frameOf(t.cl, Math.max(t.n, 1), true)); },
      setObject(o2, k) { t.anim = null; t.o = o2; t.k = k || 0; t.cl = o2.clouds[t.k]; t.sel = null; v.forEach((x) => x.set({ object: t.cl, frame: t.frame() })); t.set(t.n); },
      setCloud(k) { t.setObject(t.o, k); },
      setWide(w) { t.wide = w; v.forEach((x) => x.set({ frame: t.frame() })); },
      set(n, more) {
        t.n = n; if (more) t.more = more; if (t.wide) v.forEach((x) => x.set({ frame: t.frame() }));
        const solid = GS.GRIP && t.solid;
        if (solid && t.aim !== t.cl) { t.aim = t.cl; const b = GS.bestView(t.cl, 1); if (b) { t.camera.home = Object.assign({}, t.camera.home, b); t.camera.set(b); } }
        const look = (m) => { const L = Object.assign(solid ? (t.cl.poses[m] ? GS.panelLook(t.cl, m, n, t.sel) : { points: [], meshes: [] }) : { points: sets(m, n), meshes: null }, { frame: t.frame() });
          if (solid && t.anim && t.anim[m] && !t.sel) L.meshes = t.anim[m]; return L; };
        if (opt.pair) v[0].set(look("graspgen")); else v[0].set({ frame: t.frame() });
        if (!two && !opt.pair) v[1].set(look("graspgen"));
        v[v.length - 1].set(Object.assign(look("ours"), t.more));
      } };
    // opt.close: a good first pose of the two-finger gripper is first drawn open, as the scorer judges it, and then its
    // fingers close on the object (the hand's: from opened to where the simulation's closing ended) (0.9 s, after half a second), when the figure first comes into view and after each change of object or cloud
    if (opt.close) {
      t.closeNow = function () {
        if (!GS.GRIP) return; const anim = {}, at = {}, fr = t.cl.gripper === "franka";
        for (const m of ["graspgen", "ours"]) {
          const g = (t.cl.poses[m] || [])[0], S = GS.solidOf(t.cl, m, 0); if (!g || !S) continue;
          const q = !fr && t.cl.dofs && t.cl.dofs[m] ? t.cl.dofs[m][0] : null;
          if (fr ? g.v !== "g" : !q) continue;           // only a pose whose fingers are drawn closing
          if (fr) { const A = GS.solid(g.T, "franka", { w: 0.04 })[0].data, B = S[0].data; at[m] = (e, d) => { for (let i = 0; i < d.length; i++) d[i] = A[i] + (B[i] - A[i]) * e; }; }
          else { const q0 = GS.GRIP.robotiq3f.opened; at[m] = (e, d) => d.set(GS.solid(g.T, "robotiq3f", { dofs: q0.map((x, j) => x + (q[j] - x) * e) })[0].data); }
          const data = new Float32Array(S[0].data); anim[m] = S.map((x) => Object.assign({}, x, { data }));
        }
        if (!Object.keys(anim).length) return; t.anim = anim; const t0 = performance.now();
        const frame = (now) => {
          const s = Math.min(1, Math.max(0, (now - t0 - 500) / 900)), e = s * s * (3 - 2 * s);
          for (const m in anim) { const d = anim[m][0].data; at[m](e, d); d.dirty = true; }
          t.set(t.n); if (s < 1 && t.anim === anim) requestAnimationFrame(frame); else if (t.anim === anim) { t.anim = null; t.set(t.n); }
        };
        requestAnimationFrame(frame);
      };
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); t.seen = true; GS.grippers().then(() => t.closeNow()); } }, { threshold: 0.6 });
      io.observe(canvases[canvases.length - 1]);
      const setObject = t.setObject; t.setObject = (o2, k) => { setObject(o2, k); if (t.seen) t.closeNow(); };
    }
    t.set(opt.n); canvases[0]._gsTrio = t;
    if (!GS.GRIP && t.solid) GS.grippers().then(() => t.set(t.n)).catch((e) => console.warn("grippers: " + e));
    return t;
  };

  // ---------------------------------------------------------------- opening figure
  // #hero (section 2) and every figure.trio-fig (section 3): buttons choose the object file and, with data-cloud, its cloud
  function hero() { document.querySelectorAll("figure.trio-fig").forEach(trioFig); }
  function trioFig(fig) {
    if (!window.GF3D) return;
    const cv = Array.from(fig.querySelectorAll("canvas")), btns = Array.from(fig.querySelectorAll(".seg button")); const cam = GF3D.camera({ yaw: 0.7, pitch: 0.35 });
    const show = (b) => {
      btns.forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); fig.dataset.kind = b.dataset.kind;
      GS.load(b.dataset.file).then((o) => { const t = GS.trio(cv, o, { camera: cam, cloud: +(b.dataset.cloud || 0), pair: cv.length === 2, close: true }); say(t); });   // two canvases: network | ours
    };
    // in words, under each panel, the verdict on the pose drawn as the gripper (colour is not the only cue)
    const say = (t) => cv.forEach((c, i) => {
      const m = cv.length === 2 ? (i ? "ours" : "graspgen") : [null, "graspgen", "ours"][i], g = m && (t.cl.poses[m] || [])[0], box = c.parentElement; if (!g) return;
      let e = box.querySelector(".hv-verdict"); if (!e) { e = el("div", "hv-verdict label"); box.appendChild(e); }
      e.innerHTML = `<i style="background:${g.v === "g" ? GS.COL.good : g.v === "h" ? GS.COL.hits : GS.COL.other}"></i>first pose: ${esc(SHORT[t.cl.gripper][g.v] || g.v)}`;
    });
    btns.forEach((b) => b.addEventListener("click", () => show(b)));
    fig.querySelector(".hero-open").addEventListener("click", () => { const b = btns.find((x) => x.getAttribute("aria-pressed") === "true"); const c = document.querySelector(`.g-cell[data-file="${b.dataset.file}"]`); if (c) GS.open(c); });
    show(btns[0]);
  }

  const SHORT = { franka: { g: "good, fingers drawn closed on it", h: "hits the object", n: "no successful labelled grasp nearby", r: "repeats an earlier pose" },
    robotiq3f: { g: "held in simulation", f: "dropped in simulation", h: "the opened hand hits the object (not simulated)" } };
  // ---------------------------------------------------------------- examples
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ROLES = ["graspgen", "typical", "program"];

  function cellEl(S, it, role, block) {
    if (!it) return el("div", "g-cell g-none", "<p>" + esc(S.none[role]) + "</p>");
    if (it.same) return el("div", "g-cell g-none", "<p>the same object as in the column &ldquo;" + esc(S.heads[it.same]) + "&rdquo;</p>");
    // two views: the network's poses on the given points (over the true surface, faint) | our program's parts and poses;
    // without stored network poses: the given points | ours
    const cv = (S.netposes ? '<canvas class="g-v" data-m="superflex"></canvas>' : '<canvas class="g-v" data-m="given"></canvas>') + '<canvas class="g-v" data-m="ours"></canvas>';
    const f = el("figure", "g-cell g-pair",
      (role === "random" ? "" : '<div class="g-role">' + esc(S.heads[role]) + "</div>") +
      '<div class="g-id" title="' + esc(it.name) + '">' + esc(it.name) + "</div>" +
      '<div class="g-trio">' + cv + "</div>" +
      '<figcaption><span class="g-m g-m-sf">' + (S.netposes ? '<b class="sf">' + esc(S.net) + "</b> " : "") + it.net + '</span><span class="g-m g-m-ours"><b class="ours">ours</b> ' + it.ours + "</span></figcaption>" +
      (it.note ? '<div class="g-gap">' + it.note + "</div>" : "") + '<div class="g-off" hidden></div>');
    Object.assign(f.dataset, { file: it.file, name: it.name, raw: it.raw || "", set: S.key, group: block, role: role === "random" ? "drawn at random" : S.heads[role], cloud: "0" });
    f.tabIndex = 0; f.setAttribute("aria-label", it.name + ": the given points, " + (S.netposes ? S.net + "'s poses and " : "") + "our program's parts and poses");
    return f;
  }
  function buildSet(box, S) {
    // per block a grid: the three picked objects three to a row (larger), the random ones four to a row
    for (const B of S.blocks) {
      box.appendChild(el("div", "g-cat" + (B.random ? " g-rnd" : ""), B.head));
      const g = el("div", "g-grid " + (B.random ? "g-grid-4" : "g-grid-3"));
      if (B.random) for (const it of B.cells) g.appendChild(cellEl(S, it, "random", B.label));
      else for (const r of ROLES) g.appendChild(cellEl(S, B.cells[r], r, B.label));
      box.appendChild(g);
    }
  }
  function fill(c) {
    if (c._g) return; c._g = true;
    GS.load(c.dataset.file).then((o) => {
      const t = (c._trio = GS.trio(Array.from(c.querySelectorAll("canvas")), o, { pointSize: 1.8, pair: !!c.querySelector('canvas[data-m="superflex"]'), givenSize: 1.2, givenAlpha: 0.5, surface: 0.9 }));
      // poses among the first 10 whose point between the fingers lies outside the picture's frame (said under it, quietly)
      GS.grippers().catch(() => null).then(() => {
        const off = c.querySelector(".g-off"), cl = t.cl, msg = [];
        for (const [m, who] of [["graspgen", c.closest(".g-task").dataset.net], ["ours", "ours"]]) {
          if (!cl.poses[m]) continue; const k = GS.outside(cl, m, 10, t.frame());
          if (k) msg.push(`${who} ${k}`);
        }
        if (msg.length) { off.textContent = "Of the first 10 poses, off this picture: " + msg.join(", ") + " (open it to zoom out)"; off.hidden = false; }
      });
    }).catch((e) => { c.classList.add("g-failed"); console.warn(e); });
  }
  let down = null;
  function gallery() {
    const root = document.querySelector(".gallery[data-src]"); if (!root || !window.GF3D) return;
    root.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; }, true);
    fetch(root.dataset.src).then((r) => r.json()).then((D) => {
      const tabs = el("div", "g-tabs"); tabs.setAttribute("role", "tablist"); root.appendChild(tabs);
      D.sets.forEach((S, i) => {
        const b = el("button", null, S.tab + " <small>" + S.tabsub + "</small>"); b.setAttribute("role", "tab"); b.dataset.set = S.key; b.setAttribute("aria-selected", i ? "false" : "true"); tabs.appendChild(b);
        const box = el("div", "g-task"); box.dataset.set = S.key; box.dataset.net = S.net; box.dataset.label = S.label; box.hidden = i > 0;
        box.appendChild(el("div", "g-intro", S.intro)); box.appendChild(el("p", "g-legend", S.legend)); buildSet(box, S); root.appendChild(box);
      });
      tabs.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
        tabs.querySelectorAll("button").forEach((t) => t.setAttribute("aria-selected", t === b ? "true" : "false"));
        root.querySelectorAll(".g-task").forEach((d) => { d.hidden = d.dataset.set !== b.dataset.set; });
      }));
      const cells = root.querySelectorAll(".g-cell[data-file]");
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }), { rootMargin: "600px 0px" });
      cells.forEach((c) => {
        io.observe(c);
        c.addEventListener("click", (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return; GS.open(c); });
        c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); GS.open(c); } });
      });
      const m = /^#obj=(.+)$/.exec(location.hash); if (m) { const c = root.querySelector(`.g-cell[data-file="obj/${decodeURIComponent(m[1])}.json"]`); if (c) GS.open(c); }
    }).catch((e) => console.warn("gallery: " + e));
  }

  // ---------------------------------------------------------------- the object viewer
  let V = null;
  const DRAWN = {
    franka: "The first pose of each method, or the one you click, is drawn as the gripper itself; the colour of its fingers gives the verdict. A good pose is drawn with its fingers closed until a pad meets the object's true surface (a drawing only: the scorer judges the open gripper and never closes it). Every other pose: a short line along its direction of approach, ending in a dot at the point between the fingers. Click a pose to draw it as the gripper.",
    robotiq3f: "The first pose of each method, or the one you click, is drawn as the hand itself; the colour of its fingertips gives the outcome. A simulated pose is drawn with its fingers where the simulation's closing ended (the object may have moved a little as they closed, so they can overlap it by some millimetres); a pose whose opened hand hits the object was not simulated and is drawn opened. Every other pose: a short line along its direction of approach, ending in a dot at the point between the fingers. Click a pose to draw it as the hand." };
  const KEYS = {
    franka: `<i style="background:${GS.COL.good}"></i> good &nbsp; <i style="background:${GS.COL.hits}"></i> hits the object &nbsp; <i style="background:${GS.COL.other}"></i> no successful labelled grasp nearby, or a repeat. &nbsp; Numbers: score · top-10 precision.`,
    robotiq3f: `<i style="background:${GS.COL.good}"></i> held in simulation &nbsp; <i style="background:${GS.COL.other}"></i> dropped &nbsp; <i style="background:${GS.COL.hits}"></i> the opened hand hits the object (not simulated). &nbsp; Numbers: holds (share of the method's 100 poses on this object, both clouds, that hold it in simulation) · label score.`,
  };
  const WORDS = {
    franka: { g: "good (a successful labelled grasp is near, and the open gripper is free of the object)", h: "hits the object (the open gripper collides with it)", n: "no successful labelled grasp nearby", r: "repeats an earlier pose (within 2 mm and 2 degrees)", i: "not a valid pose" },
    robotiq3f: { g: "held the object", f: "dropped the object", h: "the opened hand hits the object, so it was not simulated (a failure)" },
  };
  function build() {
    const d = document.createElement("div"); d.className = "vw"; d.hidden = true;
    d.innerHTML = `<div class="vw-box" role="dialog" aria-modal="true" aria-label="Object viewer">
      <div class="vw-head"><div><div class="label-up vw-group"></div><h3 class="vw-title"></h3><div class="vw-raw label"></div></div>
        <div class="vw-nav"><button class="vw-prev" type="button" aria-label="Previous example">&larr;</button><span class="vw-pos label"></span><button class="vw-next" type="button" aria-label="Next example">&rarr;</button><button class="vw-close" type="button" aria-label="Close">&times;</button></div></div>
      <div class="vw-views">
        <div class="vw-v"><div class="vw-vt"><b>Given</b> <span class="vw-sub vw-kind"></span></div><canvas></canvas></div>
        <div class="vw-v vw-net"><div class="vw-vt"><b class="sf vw-netname">GraspGen</b> <span class="vw-sub">trained network</span><span class="vw-m vw-m-gg"></span></div><canvas></canvas></div>
        <div class="vw-v"><div class="vw-vt"><b class="ours">Our program</b> <span class="vw-sub">parts, then poses</span><span class="vw-m vw-m-ours"></span></div><canvas></canvas></div>
      </div>
      <p class="vw-nonet label" hidden>GraspGen's poses on these objects were not saved by the scored run, and a new run gives other poses (its sampling is random), so only its numbers are shown: <span class="vw-m vw-m-gg2"></span></p>
      <div class="vw-sel label" hidden></div>
      <div class="vw-slide">
        <span class="label">Poses of each method, best first:</span>
        <input type="range" class="vw-range" min="1" max="50" value="10" step="1" aria-label="Number of poses shown">
        <span class="vw-nlab label"></span>
        <div class="seg vw-n" role="group" aria-label="Quick stops"><button data-n="1">1</button><button data-n="10" aria-pressed="true">10</button><button data-n="50">50</button><button data-n="max">All</button><button data-n="0">None</button></div>
      </div>
      <div class="vw-bar">
        <div class="seg vw-cloud" role="group" aria-label="Cloud" hidden></div>
        <label class="label"><input type="checkbox" class="vw-see"> parts see-through</label>
        <label class="label"><input type="checkbox" class="vw-pts"> given points over the parts</label>
        <label class="label"><input type="checkbox" class="vw-wide"> zoom out to show every pose shown</label>
        <span class="label vw-hint">Drag to turn all views; double click to go back</span>
      </div>
      <p class="vw-key label"></p></div>`;
    document.body.appendChild(d);
    V = { el: d, n: 10, list: [], i: 0, trio: null, o: null };
    d.querySelector(".vw-close").addEventListener("click", close);
    d.addEventListener("click", (e) => { if (e.target === d) close(); });
    d.querySelector(".vw-prev").addEventListener("click", () => step(-1)); d.querySelector(".vw-next").addEventListener("click", () => step(1));
    document.addEventListener("keydown", (e) => {
      if (d.hidden) return;
      if (e.key === "Escape") { if (V.trio && V.trio.sel) select(null); else close(); }
      if (e.target.closest && e.target.closest(".vw-range")) return;          // the arrow keys move the slider there
      if (e.key === "ArrowLeft") step(-1); if (e.key === "ArrowRight") step(1);
    });
    d.querySelectorAll(".vw-n button").forEach((b) => b.addEventListener("click", () => setN(b.dataset.n === "max" ? total() : +b.dataset.n)));
    d.querySelector(".vw-range").addEventListener("input", (e) => setN(+e.target.value));
    ["vw-see", "vw-pts", "vw-wide"].forEach((c) => d.querySelector("." + c).addEventListener("change", refresh));
    // a click (press and release without moving) on a view picks the nearest pose; on the given view or empty space it clears
    d.querySelectorAll(".vw-views canvas").forEach((cv, idx) => {
      let at = null;
      cv.addEventListener("pointerdown", (e) => { at = [e.clientX, e.clientY, performance.now()]; });
      cv.addEventListener("pointerup", (e) => { if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) < 4 && performance.now() - at[2] < 700) pick(idx, cv, e); at = null; });
    });
  }
  const methods = () => (V.trio && V.trio.cl.poses.graspgen ? ["graspgen", "ours"] : ["ours"]);
  function total() { const t = V.trio; return t ? Math.max(...methods().map((m) => GS.list(t.cl, m).length)) : 50; }
  function setN(n) {
    V.n = n; const t = V.trio;
    if (t && t.sel && t.sel.rank >= n) t.sel = null;
    if (n > GS.OUTLINE_MAX && V.o && !V.o.allDone) GS.loadAll(V.o).then(() => { V.o.allDone = true; refresh(); }).catch((e) => console.warn(e));
    refresh();
  }
  function refresh() {
    const t = V.trio; if (!t) return; const d = V.el, q = (c) => d.querySelector("." + c).checked, M = total(), loading = V.o && V.o.set !== "rq" && !V.o.allDone;
    const r = d.querySelector(".vw-range"); r.max = String(M); r.value = String(Math.max(1, Math.min(V.n, M))); r.disabled = V.n === 0;
    d.querySelectorAll(".vw-n button").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.n === "max" ? M : +b.dataset.n) === V.n)));
    const per = methods().map((m) => GS.list(t.cl, m).length), all = per.every((x) => x === per[0]) ? `${per[0].toLocaleString("en")}` : per.map((x, i) => `${x.toLocaleString("en")} (${i === 0 && per.length > 1 ? "network" : "ours"})`).join(", ");
    d.querySelector(".vw-nlab").textContent = V.n === 0 ? "none shown" : `first ${Math.min(V.n, M).toLocaleString("en")} of ${all}` + (V.o && V.o.set === "rq" ? " on this cloud (every pose that was simulated)" : "") + (loading ? (V.n > GS.OUTLINE_MAX ? " · loading every pose…" : "") : "");
    t.setWide(q("vw-wide")); t.set(V.n, { partsAlpha: q("vw-see") ? 0.35 : 1, given: q("vw-pts") });
    info();
  }
  // nearest shown pose to the pointer, in screen pixels (at most 9 px away)
  function pick(idx, cv, e) {
    const t = V.trio; if (!t) return; const m = idx === 1 ? "graspgen" : idx === 2 ? "ours" : null;
    if (!m || !t.cl.poses[m] || V.n === 0) return select(null);
    const L = t.views[idx].last; if (!L) return; const M = L.M, rc = cv.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top, w = L.W / L.dpr, h = L.H / L.dpr;
    const solid = !!(GS.GRIP && t.solid), lead = t.sel && t.sel.m === m ? t.sel.rank : 0, list = GS.list(t.cl, m).slice(0, V.n), outline = !solid && V.n <= GS.OUTLINE_MAX, mid = MIDDLE[t.cl.gripper], ap = APPROACH[t.cl.gripper];
    const D = list.map((g, i) => {          // each pose's distance on screen: its drawn lines (the solid one: its outline), and the point between its fingers
      if (g.v === "i") return Infinity;
      const pts = [tr(g.T, mid)].concat(outline || (solid && i === lead) ? GS.outlinePoints(g.T, t.cl.segs, 0.006) : [0.25, 0.5, 0.75, 1].map((s) => tr(g.T, [mid[0] - s * GLYPH * ap[0], mid[1] - s * GLYPH * ap[1], mid[2] - s * GLYPH * ap[2]])));
      let d0 = Infinity;
      for (const p of pts) {
        const cw = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; if (cw <= 0) continue;
        const sx = ((M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / cw * 0.5 + 0.5) * w, sy = (0.5 - (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / cw * 0.5) * h;
        d0 = Math.min(d0, Math.hypot(sx - x, sy - y));
      }
      return d0;
    });
    const bd = Math.min(...D, Infinity), best = bd <= 9 ? D.findIndex((d) => d <= bd + 2) : -1;     // of poses about equally near, the best ranked
    select(best < 0 ? null : { m, rank: best });
  }
  function select(sel) { if (!V.trio) return; V.trio.sel = sel; refresh(); }
  function info() {
    const t = V.trio, box = V.el.querySelector(".vw-sel"), sel = t && t.sel; box.hidden = !sel; if (!sel) return;
    const g = GS.list(t.cl, sel.m)[sel.rank], fr = t.cl.gripper === "franka", net = V.el.querySelector(".vw-netname").textContent;
    const who = sel.m === "ours" ? '<b class="ours">Our program</b>' : `<b class="sf">${esc(net)}</b>`;
    const sc = g.c == null ? "none" : String(Number(g.c.toPrecision(4)));
    const scName = sel.m === "ours" ? "its own ranking score" : net === "GraspGen" ? "its confidence" : "its own score";
    box.innerHTML = `<span class="vw-sel-key" style="background:${GS.HL}"></span>${who}: the pose ranked <span data-not-a-result>${(sel.rank + 1).toLocaleString("en")}</span> of <span data-not-a-result>${GS.list(t.cl, sel.m).length.toLocaleString("en")}</span>` +
      (sel.m === "ours" ? "" : ` · ${scName} <span data-not-a-result>${sc}</span>`) + ` · ${fr ? "the scorer's verdict" : "in the simulation"}: <b>${esc(WORDS[t.cl.gripper][g.v] || g.v)}</b>` +
      ` <button type="button" class="vw-sel-clear">clear (Esc)</button>`;
    box.querySelector(".vw-sel-clear").addEventListener("click", () => select(null));
  }
  function close() { V.el.hidden = true; document.body.classList.remove("vw-open"); if (location.hash.startsWith("#obj=")) history.replaceState(null, "", location.pathname + location.search); }
  function step(k) { if (!V.list.length) return; V.i = (V.i + k + V.list.length) % V.list.length; show(V.list[V.i]); }
  const KIND = { complete: "complete cloud, true surface grey", view: "single view, true surface grey" };
  function show(cell) {
    const d = V.el, ds = cell.dataset, two = !cell.querySelector('canvas[data-m="superflex"]'), task = cell.closest(".g-task");
    d.querySelector(".vw-title").textContent = ds.name; d.querySelector(".vw-group").textContent = (task ? task.dataset.label + " · " : "") + ds.group + " · " + ds.role;
    d.querySelector(".vw-netname").textContent = task ? task.dataset.net : "GraspGen";
    for (const [sel, src] of [[".vw-m-gg", ".g-m-sf"], [".vw-m-gg2", ".g-m-sf"], [".vw-m-ours", ".g-m-ours"]]) { const t = d.querySelector(sel); t.innerHTML = ""; const s = cell.querySelector(src); if (s) { const c2 = s.cloneNode(true); c2.querySelectorAll("b").forEach((b) => b.remove()); t.appendChild(c2); } }
    d.querySelector(".vw-pos").textContent = V.list.length ? `${V.i + 1} of ${V.list.length}` : "";
    d.querySelector(".vw-views").classList.toggle("vw-views-two", two); d.querySelector(".vw-net").hidden = two; d.querySelector(".vw-nonet").hidden = !two;
    d.querySelector(".vw-raw").textContent = "";
    GS.load(ds.file).then((o) => {
      V.o = o;
      d.querySelector(".vw-key").innerHTML = KEYS[o.gripper] + " &nbsp; " + DRAWN[o.gripper] + " While one is picked, the others are dimmed.";
      d.querySelector(".vw-raw").textContent = (o.set === "acr" ? "ACRONYM category " + o.raw + " · object " : o.set === "rq" ? "MultiGripperGrasp object " : "Objaverse object ") + (o.set === "rq" ? o.raw : o.id);
      const cs = d.querySelector(".vw-cloud"); cs.hidden = o.clouds.length < 2; cs.innerHTML = "";
      o.clouds.forEach((c, k) => {
        const b = el("button", null, `Cloud ${k + 1} <small>${c.kind === "view" ? "single view" : "complete"}</small>`); b.setAttribute("aria-pressed", k ? "false" : "true");
        b.addEventListener("click", () => { cs.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); setCloud(o, k); });
        cs.appendChild(b);
      });
      V.trio = GS.trio(Array.from(d.querySelectorAll(".vw-views canvas")), o, { pointSize: 2.4, cloud: 0 });     // the middle view is hidden when there are no network poses
      setCloud(o, 0); V.trio.camera.reset();
      if (o.set !== "rq") GS.loadAll(o).then(() => { o.allDone = true; if (V.o === o) refresh(); }).catch((e) => console.warn(e));   // small (tens of kB): the slider's full range
    });
  }
  GS.viewerState = () => V;      // for the site's own tests (graspsite/work/viewer_test.py)
  function setCloud(o, k) { const t = V.trio; t.setCloud(k); V.el.querySelector(".vw-kind").textContent = KIND[o.clouds[k].kind]; refresh(); }
  GS.open = function (cell) {
    if (!V) build();
    const task = cell.closest(".g-task");
    V.list = Array.from((task || document).querySelectorAll(".g-cell[data-file]")); V.i = Math.max(0, V.list.indexOf(cell));
    V.el.hidden = false; document.body.classList.add("vw-open"); show(cell);
  };

  function start() { hero(); gallery(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
