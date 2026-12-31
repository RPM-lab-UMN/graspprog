/* gf3d.js: the site's 3D views of points and parts.  No library.  Classic script; defines window.GF3D.
   Copied from the shape site (parts-from-points) for the grasp site, 2026-11-24.  Changes: the shape site's object inspector
   loader is removed (this site has its own viewer, viewer.js) and GF3D.make(o) is added (finish an object built in the page).

   A part is drawn with the benchmark's own mesh of it (sqg6/grade.py part_mesh: superellipse angles spaced evenly by
   arc length, then tapering, then the bends about y, x and z, then R and t), so the surface on the screen is the
   surface the Chamfer distance and F-score were computed on.

   One hidden WebGL2 context draws every view; each view is an ordinary 2D <canvas> on the page into which the picture
   is copied.  A view is drawn again only when it changes (dragged, resized, given new content), so a page with many
   views costs nothing while it is read or scrolled.

   Use:
     GF3D.load(url) -> Promise<object>           an object file written by _build/pack_objects.py
     const v = GF3D.view(canvas, {object, method: "ours" | "superflex" | "ours_prev" | null,
                                  given: true, surface: false, camera: GF3D.camera(), ...})
     v.set({method: "superflex"})                change what is shown (any of the options)
     v.destroy()
   Several views given the same camera (GF3D.camera()) turn together.  Options are listed at DEFAULTS below.
*/
(function () {
  "use strict";

  // ---------------------------------------------------------------- the benchmark's mesh of a part (grade.py)
  // A part: {a: [a1, a2, a3], e: [e1, e2], R: 9 numbers row major (local -> object), t: [3], taper: [2], bend: [6]}
  function partFromNumbers(n) {
    return { a: n.slice(0, 3), e: n.slice(3, 5), R: n.slice(5, 14), t: n.slice(14, 17), taper: n.slice(17, 19), bend: n.slice(19, 25) };
  }

  // grade.py _angles: N angles between ta and tb, spread so that the points of the superellipse are about equally spaced.
  function angles(a1, a2, e, ta, tb, N) {
    const sgp = (c) => Math.sign(c) * Math.pow(Math.abs(c), e);
    const xy = (th) => [a1 * sgp(Math.cos(th)), a2 * sgp(Math.sin(th))];
    const dist = (A, B) => { const dx = A[0] - B[0], dy = A[1] - B[1]; return Math.sqrt(dx * dx + dy * dy); };   // as the scorer computes it (Math.hypot can differ in the last bit and flip a rounding tie)
    const th = new Float64Array(N); th[0] = ta; th[N - 1] = tb;
    const stack = [[xy(ta), xy(tb), ta, tb, N - 2, 1]];
    while (stack.length) {
      const [A, B, a, b, n, off] = stack.pop();
      if (n <= 0) continue;
      const m = (a + b) / 2, C = xy(m), dA = dist(A, C), dB = dist(C, B), tot = dA + dB;
      const nA = tot < 1e-12 ? Math.floor(n / 2) : pyRound(dA / tot * (n - 1)), nB = n - nA - 1;
      th[nA + off] = m;
      stack.push([A, C, a, m, nA, off]); stack.push([C, B, m, b, nB, off + nA + 1]);
    }
    return th;
  }
  // Python's round(): halves go to the even neighbour.
  function pyRound(x) { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); }

  const AX = { z: [0, 1, 2], x: [1, 2, 0], y: [2, 0, 1] };
  // grade.py _bend (forward bend, double precision), on one point c = [x, y, z] in place.
  function bend(c, kb, al, axis) {
    if (Math.abs(kb) < 1e-3) return;
    const [iu, iv, iw] = AX[axis], u = c[iu], v = c[iv], w = c[iw];
    const r = Math.sqrt(u * u + v * v) * Math.cos(al - Math.atan2(v, u)), inv = 1 / kb, gamma = w * kb, rho = inv - r, Rr = inv - rho * Math.cos(gamma);
    c[iu] = u + (Rr - r) * Math.cos(al); c[iv] = v + (Rr - r) * Math.sin(al); c[iw] = rho * Math.sin(gamma);
  }

  // grade.py _faces(N): triangles of the N x N grid, the seam where u wraps round, and the two pole caps.
  const faceCache = {};
  function faces(N) {
    if (faceCache[N]) return faceCache[N];
    const F = [];
    for (let I = 0; I < N - 1; I++) for (let J = 0; J < N - 1; J++) {
      const p1 = I * N + J, p2 = p1 + 1, p3 = (I + 1) * N + J, p4 = p3 + 1; F.push(p1, p2, p3, p3, p2, p4);
    }
    for (let i = 0; i < N - 1; i++) {
      const s1 = i * N + N - 1, s2 = i * N, s3 = (i + 1) * N + N - 1, s4 = (i + 1) * N; F.push(s1, s2, s3, s3, s2, s4);
    }
    F.push((N - 1) * N + N - 1, (N - 1) * N, N - 1, N - 1, (N - 1) * N, 0);
    return (faceCache[N] = N * N < 65536 ? new Uint16Array(F) : new Uint32Array(F));
  }

  // grade.py part_mesh: vertices (N*N) of one part, in the object's frame, and their normals (from the faces).
  function partMesh(P, N) {
    const a = P.a, e = P.e, sg = (v, m) => Math.sign(v) * Math.pow(Math.abs(v), m);
    const U = angles(a[0], a[1], e[1], -Math.PI, Math.PI, N), V = angles(a[0], a[2], e[0], -Math.PI / 2, Math.PI / 2, N);
    const pos = new Float32Array(N * N * 3), c = [0, 0, 0], R = P.R, t = P.t, tp = P.taper, bd = P.bend;
    const tapered = tp[0] !== 0 || tp[1] !== 0, bent = Math.abs(bd[0]) >= 1e-3 || Math.abs(bd[2]) >= 1e-3 || Math.abs(bd[4]) >= 1e-3;
    // the formula is separable in the two angles: the powers are taken once per row and once per column
    const cu = new Float64Array(N), su = new Float64Array(N), cv = new Float64Array(N), sv = new Float64Array(N);
    for (let j = 0; j < N; j++) { cu[j] = sg(Math.cos(U[j]), e[1]); su[j] = sg(Math.sin(U[j]), e[1]); }
    for (let i = 0; i < N; i++) { cv[i] = sg(Math.cos(V[i]), e[0]); sv[i] = sg(Math.sin(V[i]), e[0]); }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const k = i * N + j;
      c[0] = (i === 0 || i === N - 1) ? 0 : a[0] * cv[i] * cu[j];
      c[1] = a[1] * cv[i] * su[j];
      c[2] = a[2] * sv[i];
      if (tapered) { const zn = c[2] / a[2]; c[0] *= tp[0] * zn + 1; c[1] *= tp[1] * zn + 1; }
      if (bent) { bend(c, bd[4], bd[5], "y"); bend(c, bd[2], bd[3], "x"); bend(c, bd[0], bd[1], "z"); }
      pos[3 * k] = R[0] * c[0] + R[1] * c[1] + R[2] * c[2] + t[0];
      pos[3 * k + 1] = R[3] * c[0] + R[4] * c[1] + R[5] * c[2] + t[1];
      pos[3 * k + 2] = R[6] * c[0] + R[7] * c[1] + R[8] * c[2] + t[2];
    }
    const F = faces(N), nrm = new Float32Array(N * N * 3);
    for (let f = 0; f < F.length; f += 3) {
      const i0 = 3 * F[f], i1 = 3 * F[f + 1], i2 = 3 * F[f + 2];
      const ux = pos[i1] - pos[i0], uy = pos[i1 + 1] - pos[i0 + 1], uz = pos[i1 + 2] - pos[i0 + 2];
      const vx = pos[i2] - pos[i0], vy = pos[i2 + 1] - pos[i0 + 1], vz = pos[i2 + 2] - pos[i0 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      nrm[i0] += nx; nrm[i0 + 1] += ny; nrm[i0 + 2] += nz; nrm[i1] += nx; nrm[i1 + 1] += ny; nrm[i1 + 2] += nz; nrm[i2] += nx; nrm[i2 + 1] += ny; nrm[i2 + 2] += nz;
    }
    for (let k = 0; k < N * N * 3; k += 3) {
      const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1; nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l;
    }
    // the mesh's own orientation (inward or outward) depends on the part; make the normals point outward
    let s = 0; for (let k = 0; k < N * N * 3; k += 3) s += (pos[k] - t[0]) * nrm[k] + (pos[k + 1] - t[1]) * nrm[k + 1] + (pos[k + 2] - t[2]) * nrm[k + 2];
    if (s < 0) for (let k = 0; k < nrm.length; k++) nrm[k] = -nrm[k];
    return { pos, nrm };
  }

  // ---------------------------------------------------------------- object files (_build/pack_objects.py)
  const loading = {};
  function load(url) {
    if (!loading[url]) loading[url] = fetch(url).then((r) => { if (!r.ok) throw new Error("GF3D.load: " + url + " " + r.status); return r.arrayBuffer(); }).then(parse);
    return loading[url];
  }
  function parse(buf) {
    const dv = new DataView(buf), magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== "GFO1") throw new Error("GF3D: not an object file");
    const hl = dv.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), base = 8 + hl;
    const c = H.centre, s = H.scale / 32767;
    const xyz = (name) => {
      const [off, n] = H.blocks[name], q = new Int16Array(buf, base + off, 3 * n), out = new Float32Array(3 * n);
      for (let i = 0; i < 3 * n; i++) out[i] = c[i % 3] + q[i] * s;
      return out;
    };
    const [noff, nn] = H.blocks.normals, qn = new Int8Array(buf, base + noff, 3 * nn), normals = new Float32Array(3 * nn);
    for (let i = 0; i < 3 * nn; i++) normals[i] = qn[i] / 127;
    const parts = {};
    for (const m in H.parts) parts[m] = H.parts[m].map(partFromNumbers);
    const seen = H.blocks.seen ? new Uint8Array(buf, base + H.blocks.seen[0], H.blocks.seen[1]).slice() : null;   // 1 = the camera saw it
    return finish({ id: H.id, task: H.task, category: H.category, apartment: H.apartment, cameraPoints: H.camera_points, centre: c, spacing: H.spacing, seen,
                    given: xyz("given"), surface: xyz("surface"), normals, parts });
  }
  // radius (of the sphere round the centre that holds every point), floor height, cache key
  function finish(o) {
    const P = o.surface || o.given, c = o.centre; let r = 0, lo = Infinity;
    for (let i = 0; i < P.length; i += 3) { r = Math.max(r, Math.hypot(P[i] - c[0], P[i + 1] - c[1], P[i + 2] - c[2])); lo = Math.min(lo, P[i + 1]); }
    o.radius = r; o.floor = lo; o.spacing = o.spacing || r / 40; o._key = o.task + "/" + o.id; return o;
  }

  // Chunks of ShapeNet objects in small form (_build/pack_chunks.py): an array of objects like those of load(), whose
  // surface is the first points of the given points (for complete clouds the given points lie all over the surface).
  function parseChunk(buf) {
    const dv = new DataView(buf);
    if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== "GFC1") throw new Error("GF3D: not a chunk file");
    const hl = dv.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), base = 8 + hl, np = H.points, out = [];
    const block = (name, T, n) => new T(buf, base + H.blocks[name][0], n || H.blocks[name][1]);
    const G = block("given", Int16Array), Nq = block("normals", Int8Array), at = {};
    for (const m in H.nparts) at[m] = 0;
    H.ids.forEach((id, j) => {
      const c = H.centre[j], s = H.scale[j] / 32767, given = new Float32Array(3 * np), normals = new Float32Array(3 * np);
      for (let i = 0; i < 3 * np; i++) { given[i] = c[i % 3] + G[3 * np * j + i] * s; normals[i] = Nq[3 * np * j + i] / 127; }
      const parts = {};
      for (const m in H.nparts) {
        const F = block("parts_" + m, Float32Array), k = H.nparts[m][j]; parts[m] = [];
        for (let q = 0; q < k; q++) { const n = Array.from(F.subarray(17 * (at[m] + q), 17 * (at[m] + q + 1))).concat([0, 0, 0, 0, 0, 0, 0, 0]); parts[m].push(partFromNumbers(n)); }
        at[m] += k;
      }
      out.push(finish({ id, task: "shp", index: H.first + j, category: H.categories[j], centre: c, spacing: H.spacing[j], given, surface: given, normals, parts, small: true }));
    });
    return out;
  }
  // Any test object: {task: "apt", id} reads obj/apt/ID.bin; {task: "shp", index} reads its chunk.  base: the site's folder.
  const chunks = {};
  function loadObject(q, base) {
    base = base || "";
    if (q.task === "apt") return load(base + "obj/apt/" + q.id + ".bin");
    const k = Math.floor(q.index / 64), url = base + "obj/shp-c/" + String(k).padStart(3, "0") + ".bin", iurl = base + "obj/shp/index.json";
    if (!chunks[url]) chunks[url] = fetch(url).then((r) => { if (!r.ok) throw new Error("GF3D: " + url + " " + r.status); return r.arrayBuffer(); }).then(parseChunk);
    if (!chunks[iurl]) chunks[iurl] = fetch(iurl).then((r) => (r.ok ? r.json() : { ids: [] })).then((j) => new Set(j.ids)).catch(() => new Set());
    // the small form from its chunk, or the full file (with the complete surface) when the site has one for this object
    return Promise.all([chunks[url], chunks[iurl]]).then(([list, full]) => {
      const small = list[q.index - k * 64];
      return full.has(small.id) ? load(base + "obj/shp/" + small.id + ".bin").then((o) => Object.assign(o, { index: q.index })) : small;
    });
  }

  // ---------------------------------------------------------------- the shared WebGL2 context
  let gl = null, glCanvas = null, progs = null, failed = false;
  const SH = 256;
  const LIGHT = "normalize(vec3(-0.45, 0.85, 0.35))";
  const VS_PART = `#version 300 es
    in vec3 p; in vec3 n; uniform mat4 M; out vec3 vn; out vec3 vp;
    void main() { vn = n; vp = p; gl_Position = M * vec4(p, 1.0); }`;
  // outlines: each part's surface pushed outward on the screen by a pixel or so and slightly back in depth, in a darker
  // shade; the part drawn over it leaves only a thin line along its outline (also where it passes in front of another)
  const VS_LINE = `#version 300 es
    in vec3 p; in vec3 n; uniform mat4 M; uniform vec2 vp; uniform float width; uniform vec3 eye;
    void main() {
      vec4 a = M * vec4(p, 1.0), b = M * vec4(p + n * 0.001, 1.0);
      vec2 d = b.xy / b.w - a.xy / a.w; float l = length(d * vp);
      // only the rim (surface seen edge-on) is pushed out, so the line never shows inside the part's own picture
      float rim = 1.0 - smoothstep(0.15, 0.45, abs(dot(n, normalize(eye - p))));
      if (l > 1e-6) a.xy += d * vp / l * width * rim * 2.0 / vp * a.w;
      a.z += 0.0015 * a.w; gl_Position = a;
    }`;
  const FS_LINE = `#version 300 es
    precision highp float; uniform vec3 col; uniform float alpha; out vec4 o; void main() { o = vec4(pow(col, vec3(1.0 / 2.2)) * alpha, alpha); }`;
  const FS_PART = `#version 300 es
    precision highp float; in vec3 vn; in vec3 vp; uniform vec3 col; uniform vec3 eye; uniform float alpha; out vec4 o;
    void main() {
      vec3 n = normalize(vn); vec3 v = normalize(eye - vp); if (dot(n, v) < 0.0) n = -n;
      vec3 key = ${LIGHT}, fill = normalize(vec3(0.7, 0.25, 0.6));
      float d = max(dot(n, key), 0.0), f = max(dot(n, fill), 0.0), hemi = 0.5 + 0.5 * n.y;
      vec3 h = normalize(key + v); float sp = pow(max(dot(n, h), 0.0), 40.0) * 0.16;
      float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      vec3 c = col * (0.30 + 0.20 * hemi + 0.62 * d + 0.16 * f) + sp;
      c = mix(c, c * 0.55, rim * 0.55);
      o = vec4(pow(c, vec3(1.0 / 2.2)) * alpha, alpha);
    }`;
  const VS_PTS = `#version 300 es
    precision highp int;
    in vec3 p; in vec3 n; in vec3 c; uniform mat4 M; uniform float size; uniform vec3 eye; uniform int useN; uniform int useC; uniform vec3 col;
    out float lit; out float facing; out vec3 vc;
    void main() {
      gl_Position = M * vec4(p, 1.0); gl_PointSize = size; vc = useC == 1 ? pow(c, vec3(2.2)) : col;
      facing = 1.0; lit = 1.0;
      if (useN == 1) { vec3 v = normalize(eye - p); float s = dot(n, v); vec3 nn = s < 0.0 ? -n : n; facing = s; lit = 0.55 + 0.45 * max(dot(nn, ${LIGHT}), 0.0); }
    }`;
  const FS_PTS = `#version 300 es
    precision highp float; precision highp int; in float lit; in float facing; in vec3 vc; uniform float alpha; uniform int sphere; uniform int useN; out vec4 o;
    void main() {
      vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard;
      float s = 1.0;
      if (sphere == 1) { float z = sqrt(1.0 - r2); s = 0.55 + 0.45 * dot(normalize(vec3(-q.x, q.y, z)), normalize(vec3(-0.4, 0.6, 0.7))); }
      float a = alpha; if (useN == 1 && facing < 0.0) a *= 0.35;
      o = vec4(pow(vc * s * lit, vec3(1.0 / 2.2)) * a, a);
    }`;
  // the complete object's surface points as small discs turned to their normals (they close up into a surface)
  const VS_SPLAT = `#version 300 es
    in vec3 p; in vec3 n; in vec3 c; uniform mat4 M; uniform mat4 V; uniform vec3 eye; uniform float rad; uniform float proj; uniform float push;
    uniform vec3 col; uniform vec3 col2; uniform float useSeen; out vec3 nv; out float lit; out vec3 vc;
    void main() {
      gl_Position = M * vec4(p + normalize(p - eye) * push, 1.0); gl_PointSize = 2.0 * rad * proj / gl_Position.w;
      nv = mat3(V) * n; if (nv.z < 0.0) nv = -nv; nv.z = max(nv.z, 0.25); nv = normalize(nv);
      vec3 nw = dot(n, eye - p) < 0.0 ? -n : n; vc = (useSeen > 0.5 && c.x < 0.5) ? col2 : col;
      lit = 0.42 + 0.14 * (0.5 + 0.5 * nw.y) + 0.5 * max(dot(nw, ${LIGHT}), 0.0);
    }`;
  const FS_SPLAT = `#version 300 es
    precision highp float; precision highp int; in vec3 nv; in float lit; in vec3 vc; uniform float alpha; uniform int mode; out vec4 o;
    void main() {
      vec2 q = gl_PointCoord * 2.0 - 1.0; q.y = -q.y; float z = -(nv.x * q.x + nv.y * q.y) / nv.z, r2 = dot(q, q) + z * z;
      if (r2 > 1.0) discard;
      if (mode == 2) { float w = exp(-2.0 * r2); o = vec4(vc * lit * w, w); }    // accumulate: linear colour times weight, weight
      else o = vec4(pow(vc * lit, vec3(1.0 / 2.2)) * alpha, alpha);
    }`;
  // the accumulated discs, divided by their weights: one smooth surface (and its depth, for what is drawn after it)
  const VS_FULL = `#version 300 es
    in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS_RESOLVE = `#version 300 es
    precision highp float; uniform sampler2D acc; uniform highp sampler2D dep; uniform float alpha; out vec4 o;
    void main() {
      ivec2 xy = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(acc, xy, 0); if (a.a < 0.02) discard;
      float k = alpha * smoothstep(0.02, 0.12, a.a); gl_FragDepth = texelFetch(dep, xy, 0).r;
      o = vec4(pow(a.rgb / a.a, vec3(1.0 / 2.2)) * k, k);
    }`;
  const VS_FLOOR = `#version 300 es
    in vec3 p; uniform mat4 M; uniform vec4 box; out vec2 q;
    void main() { q = p.xy; gl_Position = M * vec4(box.x + p.x * box.z, box.y, box.w + p.y * box.z, 1.0); }`;
  // The floor: a faint round shade, and the shadow of what stands on it, from a height map seen from straight above
  // (lower geometry darkens more and more sharply: a contact shadow).
  const FS_FLOOR = `#version 300 es
    precision highp float; in vec2 q; uniform float alpha; uniform sampler2D sh; uniform int useSh; out vec4 o;
    void main() {
      float r = length(q), edge = 1.0 - smoothstep(0.8, 1.0, r), a = alpha * 0.45 * exp(-r * r * 3.2);
      if (useSh == 1) {   // red: shade of raised geometry, green: contact; both blurred by the mipmap levels
        vec2 uv = q * 0.5 + 0.5; float soft = 0.0;
        for (int i = 0; i < 8; i++) { float ang = float(i) * 0.7854; soft += textureLod(sh, uv + vec2(cos(ang), sin(ang)) * 0.03, 3.6).r; }
        float hard = textureLod(sh, uv, 1.2).g + 0.5 * textureLod(sh, uv, 2.2).g;
        a += alpha * (2.8 * soft / 8.0 + 1.6 * hard);
      }
      o = vec4(0.0, 0.0, 0.0, min(a, 0.6) * edge);
    }`;
  const VS_PICK = `#version 300 es
    in vec3 p; uniform mat4 M; void main() { gl_Position = M * vec4(p, 1.0); }`;
  const FS_PICK = `#version 300 es
    precision highp float; uniform vec4 id; out vec4 o; void main() { o = id; }`;
  const VS_SH = `#version 300 es
    in vec3 p; uniform mat4 M; uniform float fy; uniform float range; uniform float psize; out float h;
    void main() { gl_Position = M * vec4(p, 1.0); h = clamp((p.y - fy) / range, 0.0, 1.0); gl_PointSize = psize; }`;
  const FS_SH = `#version 300 es
    precision highp float; in float h; out vec4 o; void main() { o = vec4((1.0 - h) * (1.0 - h), 1.0 - smoothstep(0.0, 0.07, h), 0.0, 1.0); }`;

  // Programs are compiled and linked without waiting; where the browser offers KHR_parallel_shader_compile, views wait
  // (a frame at a time) until all are done, so the page never stalls on the compiler.  ready() then checks them.
  function compile(vs, fs) {
    const p = gl.createProgram(), sh = [];
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); sh.push(s);
    }
    gl.bindAttribLocation(p, 0, "p"); gl.bindAttribLocation(p, 1, "n"); gl.bindAttribLocation(p, 2, "c"); gl.linkProgram(p);
    return { p, sh, u: null };
  }
  function linked(P) {
    if (!gl.getProgramParameter(P.p, gl.LINK_STATUS)) throw new Error("GF3D shader: " + P.sh.map((s) => gl.getShaderInfoLog(s)).join(" ") + gl.getProgramInfoLog(P.p));
    const u = {}, nu = gl.getProgramParameter(P.p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nu; i++) { const name = gl.getActiveUniform(P.p, i).name; u[name] = gl.getUniformLocation(P.p, name); }
    P.u = u;
  }
  function ready() {
    if (!progs || !progs.pending) return !!progs;
    const par = progs.par;
    if (par && !progs.pending.every((P) => gl.getProgramParameter(P.p, par.COMPLETION_STATUS_KHR))) return false;
    try { progs.pending.forEach(linked); progs.pending = null; return true; }
    catch (err) { failed = true; gl = null; progs = null; console.warn(String(err)); return false; }
  }

  function initGL() {
    if (gl || failed) return !!gl;
    glCanvas = document.createElement("canvas"); glCanvas.width = 2; glCanvas.height = 2;
    gl = glCanvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
    if (!gl) { window.no3D(); failed = true; return false; }
    const par = gl.getExtension("KHR_parallel_shader_compile");
    progs = { part: compile(VS_PART, FS_PART), pts: compile(VS_PTS, FS_PTS), floor: compile(VS_FLOOR, FS_FLOOR), splat: compile(VS_SPLAT, FS_SPLAT), sh: compile(VS_SH, FS_SH),
              pick: compile(VS_PICK, FS_PICK), line: compile(VS_LINE, FS_LINE), resolve: compile(VS_FULL, FS_RESOLVE) };
    progs.pending = Object.values(progs); progs.par = par; progs.floatOk = !!gl.getExtension("EXT_color_buffer_float");
    // the height map for floor shadows, SH x SH: red = (1 - height)^2, green = 1 where geometry touches the floor
    // (height above the floor in units of the object's diameter; 0 where nothing is above)
    progs.shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, progs.shTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SH, SH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SH, SH);
    progs.shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, progs.shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, progs.shTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    progs.shOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    // one pixel, for finding which part is under the pointer
    const pt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, pt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const pr = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, pr); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1, 1);
    progs.pickFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, progs.pickFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pt, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, pr);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    progs.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, progs.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    glCanvas.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); gl = null; progs = null; cache.clear(); idx = {}; });
    glCanvas.addEventListener("webglcontextrestored", () => { glCanvas = null; initGL(); views.forEach((v) => v.invalidate()); });
    return true;
  }

  // GPU buffers.  A part's mesh is kept under its 25 numbers and the mesh size, so a part that several views or
  // several frames of an animation share is built once; point sets are kept under the array object itself.
  const cache = new Map(), MAX_CACHED = 1200;
  let idx = {}, tick = 0;
  function cached(key, make) {
    let g = cache.get(key);
    if (!g) {
      g = make(); cache.set(key, g);
      if (cache.size > MAX_CACHED) {   // forget the buffers used longest ago
        const old = Array.from(cache.entries()).filter(([, x]) => x.last < tick).sort((a, b) => a[1].last - b[1].last);
        for (const [k, x] of old.slice(0, cache.size - MAX_CACHED * 0.8)) { (x.bufs || []).forEach((b) => gl.deleteBuffer(b)); cache.delete(k); }
      }
    }
    g.last = tick; return g;
  }
  function indexBuffer(N) {
    if (!idx[N]) { const F = faces(N), b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, F, gl.STATIC_DRAW); idx[N] = { b, n: F.length, type: F instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT }; }
    return idx[N];
  }
  function partKey(P) { return P._k || (P._k = [].concat(P.a, P.e, P.R, P.t, P.taper, P.bend).join(",")); }
  function partBuffer(P, N) {
    return cached(partKey(P) + "|" + N, () => {
      const m = partMesh(P, N), nv = N * N, data = new Float32Array(nv * 6);
      for (let i = 0; i < nv; i++) { data[6 * i] = m.pos[3 * i]; data[6 * i + 1] = m.pos[3 * i + 1]; data[6 * i + 2] = m.pos[3 * i + 2]; data[6 * i + 3] = m.nrm[3 * i]; data[6 * i + 4] = m.nrm[3 * i + 1]; data[6 * i + 5] = m.nrm[3 * i + 2]; }
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return { b, bufs: [b] };
    });
  }
  function arrayBuffer(arr) {
    return cached(arr, () => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); return { b, bufs: [b] }; });
  }
  function elemBuffer(arr) {
    return cached(arr, () => { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arr, gl.STATIC_DRAW); return { b, bufs: [b] }; });
  }
  function asPart(P) { return Array.isArray(P) || ArrayBuffer.isView(P) ? partFromNumbers(Array.from(P)) : P; }
  // Colours go to the parts by size: the largest part gets the first colour of the palette, and so on.
  function colourOrder(parts) {
    const vol = parts.map((P, k) => [P.a[0] * P.a[1] * P.a[2], k]).sort((x, y) => y[0] - x[0]), order = new Array(parts.length);
    vol.forEach(([, k], rank) => { order[k] = rank; }); return order;
  }

  // ---------------------------------------------------------------- matrices
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }
  function lookAt(eye, at) {
    const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  }
  function mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const hexCache = {};
  const lin = (h) => hexCache[h] || (hexCache[h] = (() => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((c) => Math.pow(c, 2.2)); })());

  // ---------------------------------------------------------------- cameras (shared by views that turn together)
  function camera(o) {
    o = o || {};
    const cam = { yaw: o.yaw != null ? o.yaw : 0.6, pitch: o.pitch != null ? o.pitch : 0.32, zoom: o.zoom || 1, views: new Set(), home: null };
    cam.home = { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom };
    cam.set = function (p) { Object.assign(cam, p); cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch)); cam.views.forEach((v) => v.invalidate()); };
    cam.reset = function () { cam.set(cam.home); };
    return cam;
  }

  // ---------------------------------------------------------------- views
  const DEFAULTS = {
    object: null,          // from GF3D.load
    method: "ours",        // whose parts to draw ("ours", "superflex", "ours_prev"), or null for none
    parts: null,           // instead of method: a list of parts (25-number arrays, see pack_objects.py, or part objects)
    partStyle: null,       // per part (same order as the parts): {colour: "#rrggbb", alpha: 0..1}, or null
    palette: null,         // colours for the parts, largest part first (default GF3D.palette)
    partsAlpha: 1,         // below 1: every part see-through
    outline: 1,            // width in CSS px of a darker line round each opaque part (0: none)
    highlight: null,       // index of one part to show alone, the others faint (view.pick(x, y) finds the part under the pointer)
    given: true,           // the points the methods were given
    givenSize: 0,          // their size (CSS px for a view 400 px tall); 0 = pointSize
    givenMax: 0,           // draw only the first this many of them (a subset spread over the object, as the files keep them in the
                           // order they were drawn in); 0 = all
    givenAlpha: 1,
    surface: false,        // the complete object's surface points (true, or a number 0..1 for their opacity)
    surfaceStyle: "discs", // "discs": drawn as small discs turned to the surface, which close up into a surface; "dots"
    surfaceSize: 1.0,      // disc radius, in units of the typical distance between neighbouring surface points
    surfaceSmooth: true,
    unseen: null,          // a colour for the surface the camera never saw (partial clouds; object files with a "seen" block)   // blend neighbouring discs into one smooth surface (where the browser can; see drawSurface)
    meshes: null,          // solids in the object's frame (the grippers): [{data: Float32Array (x y z nx ny nz per vertex), index: Uint16Array |
                           // Uint32Array, groups: [{first, count, colour}], alpha, outline: CSS px (default the view's outline)}];
                           // set data.dirty = true after changing data in place, and it is sent again
    points: null,          // extra point sets: [{xyz: Float32Array, colour: "#rrggbb" | colours: Uint8Array (rgb per point), size, alpha}]
    pointSize: 2.2,        // CSS pixels, for a view 400 px tall (scaled with the view's height)
    givenColour: "#2b2f36",
    surfaceColour: "#b9bec6",
    floor: true,           // a soft shadow under the object
    mesh: 0,               // mesh size N per part; 0 = by view size (28 .. 64; the benchmark uses 100)
    interactive: true,     // drag to turn, double click to go back
    camera: null,          // GF3D.camera(); views with the same one turn together
    fov: 30,               // degrees
    frame: null,           // {centre: [3], radius} to frame instead of the object (to keep several objects at one scale)
    background: null,      // a CSS colour, or null for transparent
  };
  const PALETTE = ["#5b8db8", "#e07a5f", "#81b29a", "#e9b872", "#9c89b8", "#e5989b", "#5fb3b3", "#b07d62", "#a3b18a", "#7f95d1", "#d4a5c9", "#8d99ae", "#c9a227", "#6d8b74", "#c97c5d", "#7a9e9f"];

  const views = new Set(), dirty = new Set();
  let frame = 0;
  const seen = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((es) => es.forEach((e) => { const v = e.target._gf3d; if (v) { v.visible = e.isIntersecting; if (v.visible && v.needs) schedule(v); } }), { rootMargin: "300px" }) : null;
  const resized = typeof ResizeObserver !== "undefined" ? new ResizeObserver((es) => es.forEach((e) => { const v = e.target._gf3d; if (v) v.invalidate(); })) : null;

  function schedule(v) { dirty.add(v); if (!frame) frame = requestAnimationFrame(drawDirty); }
  const stats = { draws: 0, ms: 0, worst: 0 };   // how many views were drawn and how long it took (GF3D.stats)
  function drawDirty() {
    frame = 0; tick++; const t0 = performance.now();
    for (const v of Array.from(dirty)) { if (v.visible) { dirty.delete(v); v.needs = false; stats.draws++; try { drawView(v); } catch (err) { console.warn("GF3D: " + err); } } }
    const dt = performance.now() - t0; stats.ms += dt; stats.worst = Math.max(stats.worst, dt);
  }

  function view(canvas, opts) {
    const v = { canvas, o: Object.assign({}, DEFAULTS), visible: !seen, needs: true, ctx: canvas.getContext("2d") };
    canvas._gf3d = v;
    v.set = function (p) {
      const oldCam = v.o.camera; Object.assign(v.o, p);
      if (!v.o.camera) v.o.camera = camera();
      if (oldCam !== v.o.camera) { if (oldCam) oldCam.views.delete(v); v.o.camera.views.add(v); }
      v.invalidate(); return v;
    };
    v.invalidate = function () { v.needs = true; if (v.visible) schedule(v); };
    v.draw = function () { tick++; drawView(v); v.needs = false; };   // at once, without waiting for the next frame
    // which part is under a point of the page (clientX, clientY): its index in the drawn list, or -1
    v.pick = function (x, y) {
      const L = v.last; if (!L || !gl || !L.parts.length || !ready()) return -1;
      const r = canvas.getBoundingClientRect(), px = (x - r.left) * L.dpr, py = (y - r.top) * L.dpr;
      if (px < 0 || py < 0 || px >= L.W || py >= L.H) return -1;
      const cx = 2 * (px + 0.5) / L.W - 1, cy = 1 - 2 * (py + 0.5) / L.H;
      const Pk = [L.W, 0, 0, 0, 0, L.H, 0, 0, 0, 0, 1, 0, -cx * L.W, -cy * L.H, 0, 1], M = mul(Pk, L.M), pp = progs.pick, ib = indexBuffer(L.N);
      gl.bindFramebuffer(gl.FRAMEBUFFER, progs.pickFbo); gl.viewport(0, 0, 1, 1); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(pp.p); gl.uniformMatrix4fv(pp.u.M, false, M);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.b); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
      for (const it of L.parts) { gl.bindBuffer(gl.ARRAY_BUFFER, partBuffer(it.P, L.N).b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.uniform4f(pp.u.id, (it.k + 1) / 255, 0, 0, 1); gl.drawElements(gl.TRIANGLES, ib.n, ib.type, 0); }
      const px1 = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.depthFunc(gl.LEQUAL);
      return px1[3] ? px1[0] - 1 : -1;
    };
    v.destroy = function () { views.delete(v); dirty.delete(v); if (seen) seen.unobserve(canvas); if (resized) resized.unobserve(canvas); v.o.camera.views.delete(v); canvas._gf3d = null; };
    views.add(v); v.set(opts || {});
    if (seen) seen.observe(canvas); if (resized) resized.observe(canvas);
    // turning by dragging; the view does not take the mouse wheel, so the page scrolls as usual
    let drag = null;
    canvas.addEventListener("pointerdown", (ev) => { if (!v.o.interactive || ev.button !== 0) return; drag = [ev.clientX, ev.clientY]; canvas.setPointerCapture(ev.pointerId); canvas.style.cursor = "grabbing"; });
    canvas.addEventListener("pointermove", (ev) => {
      if (!drag) return; const c = v.o.camera, k = 3.2 / Math.max(canvas.clientHeight, 200);
      c.set({ yaw: c.yaw - (ev.clientX - drag[0]) * k, pitch: c.pitch + (ev.clientY - drag[1]) * k }); drag = [ev.clientX, ev.clientY];
    });
    const end = () => { drag = null; canvas.style.cursor = v.o.interactive ? "grab" : ""; };
    canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("dblclick", () => { if (v.o.interactive) v.o.camera.reset(); });
    canvas.style.cursor = v.o.interactive ? "grab" : ""; canvas.style.touchAction = "none";
    return v;
  }

  // The floor under the object: first the height map of what stands on it (parts, surface, points; seen from above),
  // then the floor itself, without depth, so everything stands on it.
  function drawFloor(o, obj, fr, c, M, W, H, items, N) {
    const R = fr.radius * 1.15, fy = obj.floor, range = fr.radius * 2;
    let useSh = 0;
    if (progs.shOk) {
      const S = [1 / R, 0, 0, 0, 0, 0, 2 / range, 0, 0, 1 / R, 0, 0, -c[0] / R, -c[2] / R, -2 * fy / range - 1, 1], ps = progs.sh;
      gl.bindFramebuffer(gl.FRAMEBUFFER, progs.shFbo); gl.viewport(0, 0, SH, SH); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.depthFunc(gl.LESS);
      gl.useProgram(ps.p); gl.uniformMatrix4fv(ps.u.M, false, S); gl.uniform1f(ps.u.fy, fy); gl.uniform1f(ps.u.range, range);
      gl.enableVertexAttribArray(0);
      if (items.length) {
        const ib = indexBuffer(N); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.b);
        for (const it of items) { gl.bindBuffer(gl.ARRAY_BUFFER, partBuffer(it.P, N).b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.drawElements(gl.TRIANGLES, ib.n, ib.type, 0); }
      }
      const pts = (xyz, size) => { gl.uniform1f(ps.u.psize, Math.max(1, size)); gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(xyz).b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, xyz.length / 3); };
      if (o.surface) pts(obj.surface, 2 * obj.spacing * o.surfaceSize / (2 * R) * SH);
      if (o.given) pts(obj.given, 1.5);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, progs.shTex); gl.generateMipmap(gl.TEXTURE_2D); gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.depthFunc(gl.LEQUAL);
      useSh = 1;
    }
    const pf = progs.floor; gl.useProgram(pf.p); gl.depthMask(false);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, progs.shTex); gl.uniform1i(pf.u.sh, 0); gl.uniform1i(pf.u.useSh, useSh);
    gl.uniformMatrix4fv(pf.u.M, false, M); gl.uniform4f(pf.u.box, c[0], fy, R, c[2]); gl.uniform1f(pf.u.alpha, 0.16);
    gl.bindBuffer(gl.ARRAY_BUFFER, progs.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true);
  }

  // The complete surface: smooth when the browser can render to floating-point colour (surface splatting: discs pushed
  // slightly back give the depth; the discs within that depth are summed with weights falling off from their centres and
  // divided by the sum), plain overlapping discs otherwise.
  let acc = null;
  function accTargets(W, H) {
    if (acc && acc.w >= W && acc.h >= H) return acc;
    const w = Math.max(W, acc ? acc.w : 0), h = Math.max(H, acc ? acc.h : 0);
    if (acc) { gl.deleteTexture(acc.ct); gl.deleteTexture(acc.dt); gl.deleteFramebuffer(acc.f); }
    const tex = (ifmt, fmt, type) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
    const ct = tex(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), dt = tex(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ct, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dt, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    acc = { w, h, ct, dt, f, ok }; if (!ok) progs.floatOk = false; return acc;
  }
  function drawSurface(o, obj, M, Vm, Pm, eye, W, H, items, N) {
    const ps = progs.splat, alpha = o.surface === true ? 1 : o.surface, n = obj.surface.length / 3; let rad = obj.spacing * o.surfaceSize;
    const discs = (mode, push) => {
      gl.useProgram(ps.p); gl.uniformMatrix4fv(ps.u.M, false, M); gl.uniformMatrix4fv(ps.u.V, false, Vm); gl.uniform3fv(ps.u.eye, eye);
      gl.uniform1f(ps.u.rad, rad); gl.uniform1f(ps.u.proj, Pm[5] * H / 2); gl.uniform3fv(ps.u.col, lin(o.surfaceColour)); gl.uniform1f(ps.u.alpha, alpha);
      gl.uniform1i(ps.u.mode, mode); gl.uniform1f(ps.u.push, push);
      const mark = !!(o.unseen && obj.seen); gl.uniform1f(ps.u.useSeen, mark ? 1 : 0); gl.uniform3fv(ps.u.col2, lin(o.unseen || "#000000"));
      if (mark) { gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(obj.seen).b); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, 0); }
      else { gl.disableVertexAttribArray(2); gl.vertexAttrib3f(2, 1, 1, 1); }
      gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(obj.surface).b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(obj.normals).b); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, n); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
    };
    if (!progs.floatOk || o.surfaceSmooth === false || !accTargets(W, H).ok) { gl.depthMask(alpha >= 1); discs(0, 0); gl.depthMask(true); return; }
    rad *= 1.3;   // blended discs may overlap more without looking scaly; this closes the gaps between them
    const A = acc;
    gl.bindFramebuffer(gl.FRAMEBUFFER, A.f); gl.viewport(0, 0, W, H); gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // 1. depth: the opaque parts (so that the surface behind them is hidden) and the discs, pushed back by a disc radius
    gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.depthFunc(gl.LESS);
    const opaque = items.filter((it) => it.alpha >= 1);
    if (opaque.length) {
      const pp = progs.pick, ib = indexBuffer(N); gl.useProgram(pp.p); gl.uniformMatrix4fv(pp.u.M, false, M);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.b); gl.enableVertexAttribArray(0);
      for (const it of opaque) { gl.bindBuffer(gl.ARRAY_BUFFER, partBuffer(it.P, N).b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.drawElements(gl.TRIANGLES, ib.n, ib.type, 0); }
    }
    discs(1, rad * 1.2);
    // 2. the discs in front of that depth, summed
    gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
    discs(2, 0);
    // 3. divided by the weights, into the picture, with the depth
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(alpha >= 1); gl.depthFunc(gl.ALWAYS);
    const pr = progs.resolve; gl.useProgram(pr.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, A.ct); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, A.dt); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(pr.u.acc, 1); gl.uniform1i(pr.u.dep, 2); gl.uniform1f(pr.u.alpha, alpha);
    gl.bindBuffer(gl.ARRAY_BUFFER, progs.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
  }

  function drawView(v) {
    const cv = v.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.max(1, Math.round(cv.clientWidth * dpr)), H = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const o = v.o, obj = o.object, ctx = v.ctx;
    if (!obj || !initGL()) { ctx.clearRect(0, 0, W, H); if (o.background) { ctx.fillStyle = o.background; ctx.fillRect(0, 0, W, H); } return; }
    if (!ready()) { if (gl) { v.needs = true; dirty.add(v); if (!frame) frame = requestAnimationFrame(drawDirty); } return; }   // still compiling
    if (glCanvas.width < W || glCanvas.height < H) { glCanvas.width = Math.max(glCanvas.width, W); glCanvas.height = Math.max(glCanvas.height, H); }
    const GH = glCanvas.height;
    gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const cam = o.camera, fr = o.frame || obj, c = fr.centre, fov = o.fov * Math.PI / 180, aspect = W / H;
    const fit = fr.radius / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect)) / 2) * 1.02 / cam.zoom;
    const eye = [c[0] + fit * Math.cos(cam.pitch) * Math.sin(cam.yaw), c[1] + fit * Math.sin(cam.pitch), c[2] + fit * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
    const Pm = perspective(fov, aspect, fit * 0.05, fit * 4), Vm = lookAt(eye, c), M = mul(Pm, Vm);
    const scale = H / dpr / 400;   // point sizes are given for a view 400 CSS px tall
    for (let i = 0; i < 3; i++) gl.disableVertexAttribArray(i);

    // parts: opaque ones now, see-through ones last (farthest first)
    const parts = (o.parts || (o.method && obj.parts[o.method]) || []).map(asPart), pal = o.palette || PALETTE, order = colourOrder(parts);
    const N = o.mesh || Math.max(28, Math.min(64, Math.round(H / 12)));
    const hl = o.highlight != null && o.highlight >= 0 && o.highlight < parts.length ? o.highlight : -1;
    const items = parts.map((P, k) => {
      const st = (o.partStyle && o.partStyle[k]) || {};
      const alpha = (st.alpha != null ? st.alpha : 1) * (hl >= 0 && k !== hl ? 0.16 : hl === k ? 1 : o.partsAlpha);
      return { k, P, colour: st.colour || pal[order[k] % pal.length], alpha, d: Math.hypot(P.t[0] - eye[0], P.t[1] - eye[1], P.t[2] - eye[2]) };
    }).filter((it) => it.alpha > 0.003);
    v.last = { M, W, H, N, dpr, parts: parts.map((P, k) => ({ k, P })) };
    if (o.floor) drawFloor(o, obj, fr, c, M, W, H, items, N);
    const drawParts = (list) => {
      if (!list.length) return;
      const ib = indexBuffer(N), pp = progs.part;
      gl.useProgram(pp.p); gl.uniformMatrix4fv(pp.u.M, false, M); gl.uniform3fv(pp.u.eye, eye);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.b); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
      for (const it of list) {
        const g = partBuffer(it.P, N); gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        gl.uniform3fv(pp.u.col, lin(it.colour)); gl.uniform1f(pp.u.alpha, it.alpha); gl.depthMask(it.alpha >= 1);
        gl.drawElements(gl.TRIANGLES, ib.n, ib.type, 0);
      }
      gl.depthMask(true); gl.disableVertexAttribArray(1);
    };
    const drawPoints = (xyz, opt) => {
      const pp = progs.pts, n = xyz.length / 3; gl.useProgram(pp.p);
      gl.uniformMatrix4fv(pp.u.M, false, M); gl.uniform3fv(pp.u.eye, eye); gl.uniform1f(pp.u.size, Math.max(1, (opt.size || o.pointSize) * Math.max(scale, 0.5) * dpr));
      gl.uniform3fv(pp.u.col, lin(opt.colour || "#2b2f36")); gl.uniform1f(pp.u.alpha, opt.alpha != null ? opt.alpha : 1); gl.uniform1i(pp.u.sphere, opt.sphere ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(xyz).b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.uniform1i(pp.u.useN, opt.normals ? 1 : 0);
      if (opt.normals) { gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(opt.normals).b); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); }
      gl.uniform1i(pp.u.useC, opt.colours ? 1 : 0);
      if (opt.colours) { gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(opt.colours).b); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 0, 0); }
      gl.depthMask(!(opt.alpha < 1));
      gl.drawArrays(gl.POINTS, 0, n);
      gl.depthMask(true); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
    };
    if (o.outline > 0) {
      const opq = items.filter((it) => it.alpha >= 1), pl = progs.line, ib = indexBuffer(N);
      if (opq.length) {
        gl.useProgram(pl.p); gl.uniformMatrix4fv(pl.u.M, false, M); gl.uniform2f(pl.u.vp, W, H); gl.uniform1f(pl.u.width, o.outline * dpr); gl.uniform3fv(pl.u.eye, eye); gl.uniform1f(pl.u.alpha, 1);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.b); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
        for (const it of opq) {
          gl.bindBuffer(gl.ARRAY_BUFFER, partBuffer(it.P, N).b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
          gl.uniform3fv(pl.u.col, lin(it.colour).map((x) => x * 0.35)); gl.drawElements(gl.TRIANGLES, ib.n, ib.type, 0);
        }
        gl.disableVertexAttribArray(1);
      }
    }
    drawParts(items.filter((it) => it.alpha >= 1));
    if (o.surface && o.surfaceStyle === "dots") drawPoints(obj.surface, { normals: obj.normals, colour: o.surfaceColour, size: o.pointSize * 0.85, alpha: o.surface === true ? 1 : o.surface });
    else if (o.surface) drawSurface(o, obj, M, Vm, Pm, eye, W, H, items, N);
    if (o.given) {
      const n = obj.given.length / 3, k = o.givenMax ? Math.min(n, o.givenMax) : n;
      const sub = obj._sub || (obj._sub = {}), xyz = k < n ? (sub[k] || (sub[k] = obj.given.slice(0, 3 * k))) : obj.given;
      drawPoints(xyz, { colour: o.givenColour, sphere: true, size: o.givenSize || o.pointSize, alpha: o.givenAlpha });
    }
    // solids (grippers): opaque ones after the surface (whose last pass writes every pixel it covers) and before the points
    const drawMeshes = (list, line) => {
      if (!list.length) return;
      const pp = line ? progs.line : progs.part; gl.useProgram(pp.p); gl.uniformMatrix4fv(pp.u.M, false, M); gl.uniform3fv(pp.u.eye, eye);
      if (line) { gl.uniform2f(pp.u.vp, W, H); gl.uniform1f(pp.u.alpha, 1); }
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
      for (const m of list) {
        if (line) { const w = m.outline != null ? m.outline : o.outline; if (!(w > 0)) continue; gl.uniform1f(pp.u.width, w * dpr); }
        const ib = elemBuffer(m.index), sz = m.index.BYTES_PER_ELEMENT, type = sz === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
        gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer(m.data).b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.b);
        if (m.data.dirty) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.data); m.data.dirty = false; }   // changed in place (an animation)
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        const a = m.alpha != null ? m.alpha : 1; if (!line) gl.uniform1f(pp.u.alpha, a); gl.depthMask(a >= 1);
        if (m.prepass && a < 1) {   // see-through: only its nearest surface is blended (a depth-only pass first)
          gl.colorMask(false, false, false, false); gl.depthMask(true); for (const g of m.groups) gl.drawElements(gl.TRIANGLES, g.count, type, g.first * sz);
          gl.colorMask(true, true, true, true); gl.depthMask(false);
        }
        for (const g of m.groups) { gl.uniform3fv(pp.u.col, line ? lin(g.colour).map((x) => x * 0.3) : lin(g.colour)); gl.drawElements(gl.TRIANGLES, g.count, type, g.first * sz); }
      }
      gl.depthMask(true); gl.disableVertexAttribArray(1);
    };
    const solid = (o.meshes || []).filter((m) => !(m.alpha < 1)), clear = (o.meshes || []).filter((m) => m.alpha < 1);
    drawMeshes(solid, true); drawMeshes(solid, false);
    for (const s of o.points || []) drawPoints(s.xyz, s);
    drawMeshes(clear, false);
    drawParts(items.filter((it) => it.alpha < 1).sort((a, b) => b.d - a.d));
    gl.disable(gl.SCISSOR_TEST);

    ctx.clearRect(0, 0, W, H);
    if (o.background) { ctx.fillStyle = o.background; ctx.fillRect(0, 0, W, H); }
    ctx.drawImage(glCanvas, 0, GH - H, W, H, 0, 0, W, H); if (!ctx.canvas.hasAttribute('data-painted')) ctx.canvas.dataset.painted = 'true';
  }

  // Tints of each method's colour (base.css --ours, --sf) for its parts, largest part first: one list for every section.
  const TINTS = {
    ours: ["#2266b3", "#8db4e2", "#17497f", "#5d93d1", "#b9d2ef", "#3f7fc4", "#0f3866", "#a3c3ea", "#2f74c0", "#6fa0d6"],
    superflex: ["#d9692a", "#f2ae80", "#9c4414", "#e88c55", "#f7cfb2", "#c45a1f", "#7a330d", "#f0bd97", "#de7a3f", "#eea06e"],
  };
  TINTS.ours_prev = TINTS.ours;

  window.GF3D = { load, parse, parseChunk, loadObject, view, make: finish, tints: TINTS, stats, camera, partMesh, partFromNumbers, palette: PALETTE, defaults: DEFAULTS,
                  supported: () => initGL() && (ready() || !!(progs && progs.pending)), redraw: () => views.forEach((v) => v.invalidate()) };
})();
