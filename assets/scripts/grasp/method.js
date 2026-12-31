// Render the saved single-view run at the eight steps of the method viewer.
// Use the same frame for all steps except the scoring detail and the final hand.
function headphoneSteps(d) {
  // The paper uses Z up. Rotate the entire scene to the viewer's Y-up frame.
  function xyz(a,scale=.0001) {
    const out = new Float32Array(a.length);
    for(let i=0;i<a.length;i+=3) {
      out[i]=a[i]*scale; out[i+1]=a[i+2]*scale; out[i+2]=-a[i+1]*scale;
    }
    return out;
  }
  const turn = r => [r[0],r[1],r[2],r[6],r[7],r[8],-r[3],-r[4],-r[5]];
  const poseOf = t => [...turn(t),t[9],t[11],-t[10]];
  const parts = d.parts.map(n=>{
    const p=GF3D.partFromNumbers(n.concat(Array(8).fill(0)));
    p.R=turn(p.R); p.t=Array.from(xyz(p.t,1)); return p;
  });
  const object = GF3D.make({id:d.id,task:"fr",centre:[0,0,0],given:xyz(d.given),
    surface:xyz(d.surface),normals:new Float32Array(0),parts:{ours:parts}});
  const pose=poseOf(d.top[0].T);
  const frame = GS.frameSolid({poses:{ours:[{T:pose,v:"g"}]},gripper:"franka",surface:object.surface},1);
  function mesh(m,colour) {
    const V=xyz(m.xyz,1e-5), N=xyz(m.normals,1/127);
    const data=new Float32Array(2*V.length);
    for(let i=0;i<V.length;i+=3) {
      data.set(V.subarray(i,i+3),2*i);
      data.set(N.subarray(i,i+3),2*i+3);
    }
    return {data,index:new Uint16Array(m.faces),prepass:true,
      groups:[{first:0,count:m.faces.length,colour}]};
  }
  // Ground-truth mesh for the first and last illustrations only.
  const model=mesh(d.mesh,"#d0d5e0"), camera=mesh(d.camera,"#75839b");
  const cloud = (a,colour,size) => ({xyz:xyz(a),colour,size});
  const rays=cloud(d.rays,"#475169",1.65), dropped=cloud(d.dropped,"#a84032",5.2);
  const input=cloud(d.given,"#162747",3.2), seen=cloud(d.seen,"#162747",3.2);
  const virtual=cloud(d.virtual,"#7186d3",2.7), samples=cloud(d.samples,"#566eb9",2.6);
  const normals=cloud(d.normals,"#293f96",1.9);
  const pool=cloud(d.centers,"#ad621b",3.4);
  const between=cloud(d.between,"#152747",4.6);
  const gold=["#edb564","#894619","#f1bb71","#975211"];
  const solid = w=>GS.solid(pose,"franka",{w,outline:1.2,colours:gold});
  const hand=solid(.04), closed=solid(GS.closeWidth(object,pose));
  const examples=d.examples.map(t=>GS.solid(poseOf(t),"franka",{colours:gold,outline:1})[0]);
  // A short line across each pair of open fingers marks the palm as in panel 6.
  function palm(T) {
    const line=[];
    for(let i=0;i<=96;i++) {
      const x=(i/96-.5)*.08;
      for(let j=0;j<3;j++) line.push(T[9+j]+x*T[3*j]+.0655*T[3*j+2]);
    }
    return {xyz:new Float32Array(line),size:3.1,colour:"#834812"};
  }
  const palms=d.examples.map(t=>palm(poseOf(t)));
  const bridge=palm(pose);
  // The dashed outline bounds exactly the pad sweep used for counting points.
  const corners=[];
  for (const x of [-.04,.04]) for (const y of [-.0105,.0105]) for (const z of [.066,.1122])
    corners.push([0,1,2].map(j=>pose[9+j]+pose[3*j]*x+pose[3*j+1]*y+pose[3*j+2]*z));
  const edges=[];
  corners.forEach((a,i)=>{
    for(const bit of [1,2,4]) {
      if(i&bit) continue;
      const b=corners[i|bit], n=Math.round(Math.hypot(...b.map((x,j)=>x-a[j]))*2100);
      for(let t=0;t<=n;t++) if(t%13<8) edges.push(...a.map((x,j)=>x+(b[j]-x)*t/n));
    }
  });
  const sweep={xyz:new Float32Array(edges),size:1.9,colour:"#334077"};
  const detail=[0,1,2].map(j=>pose[9+j]+.089*pose[3*j+2]);
  const start={yaw:28*Math.PI/180,pitch:38*Math.PI/180,zoom:1};
  const base={object,floor:false,given:false,surface:false,method:null,
    frame:{centre:[0,0,0],radius:.173},meshes:[],points:[],partsAlpha:1,
    fov:10.31,palette:["#b4c2ef","#899ed7","#cbd2f1","#a2b1dc"],outline:1.1};
  const steps={
    given:{meshes:[model,camera],points:[rays],frame:{centre:[0,.022,0],radius:.183}},
    clean:{points:[input,dropped]},
    back:{points:[seen,virtual]},
    parts:{method:"ours"},
    surface:{method:"ours",partsAlpha:.13,points:[samples,normals]},
    candidates:{method:"ours",partsAlpha:.35,points:[pool,...palms],meshes:examples,
                frame:{centre:[0,0,0],radius:.193}},
    judge:{method:"ours",partsAlpha:.14,meshes:[hand[0]],points:[{...input,alpha:.4},bridge,sweep,between],
           frame:{centre:detail,radius:.09}},
    ranked:{meshes:[model,...closed],frame:{centre:frame.centre,radius:frame.radius*1.02}},
  };
  const legends={
    given:[["#75839b","Depth camera"],["#d0d5e0","Object mesh"]],
    clean:[["#162747","Object points",1],["#a84032","Table points",1]],
    back:[["#162747","Measured surface",1],["#7186d3","Estimated surface",1]],
    parts:[["#899ed7","16 fitted parts"]],
    surface:[["#293f96","Surface normals"]],
    candidates:[["#ad621b","Candidate centers",1],["#edb564","Three example grasps"]],
    judge:[["#152747","56 points between the open fingers",1]],
    ranked:[["#edb564","First of 2,000 proposals"]],
  };
  return {start,show:key=>({o:{...base,...steps[key]},l:legends[key]})};
}

/* method.js: the step-through of the Franka program (#method).  Data: data/method-<kind>.json, written by
   _build/trace_method.py from a run of the program itself on one validation object (every point set and pose shown is
   one the program held; nothing is interpolated).  The step texts are the <li data-step> elements of the figure. */
(function () {
  "use strict";
  const fig = document.getElementById("stp-grasp"); if (!fig || !window.GF3D || !window.GS) return;
  const dec = (a, s) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] * s; return o; };
  const steps = Array.from(fig.querySelectorAll(".stp-steps > li")), kinds = Array.from(fig.querySelectorAll(".stp-objects button"));
  const canvas = fig.querySelector(".stp-stage canvas"), legend = fig.querySelector(".stp-legend"), cam = GF3D.camera({ yaw: 0.7, pitch: 0.35 });
  // the figure opens on the result (step 7, the ordered list: parts and the first pose closed on the object); "Play from
  // step 1" walks through the steps up to it, about two seconds each; any click on a step or a button stops the walk
  const data = {}, sets = {}; let view = null, kind = "view", cur = Math.max(0, steps.findIndex((li) => li.dataset.step === "ranked")), walk = 0;
  const RESULT = cur, stopWalk = () => { if (walk) { clearInterval(walk); walk = 0; } };

  function load(k) {
    if (!data[k]) data[k] = fetch("data/method-" + k + ".json").then((r) => r.json()).then((d) => {
      if(k === "view") return d;
      const o = GF3D.make({ id: d.id, task: "fr", centre: [0, 0, 0], given: dec(d.given, 1e-4), surface: dec(d.surface, 1e-4), normals: dec(d.normals, 1 / 127),
        parts: { ours: d.parts.map((n) => GF3D.partFromNumbers(n.concat([0, 0, 0, 0, 0, 0, 0, 0]))) } });
      const S = {}, pt = (a, colour, size, alpha) => ({ xyz: dec(a, 1e-4), colour, size, alpha: alpha == null ? 1 : alpha });
      S.between = pt(d.between, "#d65a12", 4.6); if (d.dropped) S.dropped = pt(d.dropped, "#c62828", 3.2);
      if (d.seen) { S.seen = pt(d.seen, "#2b2f36", 2.2); S.virtual = pt(d.virtual, "#8db4e2", 2.0); }
      // a single view's points shaded by their distance from the camera that took them (nearer darker), so that they read
      // as the depth image they came from
      const byDepth = (xyz, size) => { const n = xyz.length / 3, D = new Float32Array(n), C = new Uint8Array(3 * n), c = d.camera; let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < n; i++) { D[i] = Math.hypot(xyz[3 * i] - c[0], xyz[3 * i + 1] - c[1], xyz[3 * i + 2] - c[2]); lo = Math.min(lo, D[i]); hi = Math.max(hi, D[i]); }
        for (let i = 0; i < n; i++) { const s = (D[i] - lo) / Math.max(hi - lo, 1e-6); for (let j = 0; j < 3; j++) C[3 * i + j] = Math.round([24, 30, 38][j] + s * ([178, 186, 198][j] - [24, 30, 38][j])); }
        return { xyz, colours: C, size }; };
      if (d.camera) { S.givenDepth = byDepth(o.given, 2.6); S.seenDepth = byDepth(S.seen.xyz, 2.4); }
      S.samples = { xyz: dec(d.surface_samples, 1e-4), colour: "#17497f", size: 1.9 };
      // pool: the point between the pads of every candidate, darker = higher in the pool's own order
      const n = d.pool_rank.length, C = new Uint8Array(3 * n), a = [23, 73, 127], b = [214, 220, 228];
      for (let i = 0; i < n; i++) { const s = Math.pow(d.pool_rank[i] / (n - 1), 0.6); for (let j = 0; j < 3; j++) C[3 * i + j] = Math.round(a[j] + s * (b[j] - a[j])); }
      S.pool = { xyz: dec(d.pool_centres, 1e-4), colours: C, size: 1.8 };
      // poses: the first of the list as the solid gripper (fingers closed on the true surface if the scorer calls it good),
      // the next nine as markers; a few candidates of the pool as faint whole grippers, open
      const top = d.top.map((t) => ({ T: t.T, v: t.v[0] })), g0 = top[0];
      S.topMarks = GS.markers(top.slice(1), "franka", { size: 2.0 });
      S.solids = () => S._sol || (GS.GRIP && (S._sol = {
        open: GS.solid(g0.T, "franka", {bodyAlpha:.5}), top: GS.solid(g0.T, "franka", { w: g0.v === "g" ? GS.closeWidth(o, g0.T) : null, outline: 1, bodyAlpha: GS.BODY_ALPHA,
          colours: GS.SOLID.body.concat(g0.v === "g" ? GS.SOLID.good : g0.v === "h" ? GS.SOLID.hits : GS.SOLID.other) }),
        some: GS.solid(d.pool_some[0], "franka", { colours: GS.SOLID.body.concat(GS.SOLID.other), bodyAlpha: 0.45, outline: 1 }),
        view: GS.bestView({ surface: o.surface, poses: { ours: top }, gripper: "franka" }, 1),
        // the frame of every step: the object and the whole gripper of the list's first pose (the page's rule, GS.frameSolid)
        frame: ((f) => ({ centre: f.centre, radius: f.radius * 1.12 }))(GS.frameSolid({ surface: o.surface, poses: { ours: top }, gripper: "franka" }, 1)) })) || null;   // a margin for the legend
      S.someMarks = GS.markers(d.pool_some.slice(1).map((T) => ({ T })), "franka", { colour: "#5d6673", size: 1.6 });
      S.list = { xyz: dec(d.list_centres, 1e-4), colour: "#8db4e2", size: 1.6, alpha: 0.9 };
      let r = o.radius; const G = o.given; for (let i = 0; i < G.length; i += 3) r = Math.max(r, Math.hypot(G[i], G[i + 1], G[i + 2]));
      for (const p of GS.outlinePoints(d.top[0].T)) r = Math.max(r, Math.hypot(p[0], p[1], p[2]));
      o.frameAll = { centre: [0, 0, 0], radius: r };
      sets[k] = S; return o;
    });
    return data[k];
  }
  const L = (items) => items.map(([c, t, round]) => `<div><i style="background:${c}${round ? ";border-radius:50%" : ""}"></i>${t}</div>`).join("");
  const STEP = {
    given: (S, k) => S.givenDepth ? { o: { given: false, method: null, points: [S.givenDepth] }, l: [["#181e26", "Nearer the camera", 1], ["#b2bac6", "Farther from the camera", 1]] }
      : { o: { given: true, method: null, points: [] }, l: [["#2b2f36", "points of the whole surface", 1]] },
    clean: (S, k) => k === "view" ? { o: { given: true, method: null, points: [S.dropped] }, l: [["#2b2f36", "kept", 1], ["#c62828", "dropped: table and stray points", 1]] }
      : { o: { given: true, method: null, points: [] }, l: [["#2b2f36", "a complete cloud keeps every point", 1]] },
    back: (S, k) => k === "view" ? { o: { given: false, method: null, points: [S.seenDepth || S.seen, S.virtual] }, l: [["#2b2f36", "Measured surface", 1], ["#8db4e2", "Estimated surface", 1]] }
      : { o: { given: true, method: null, points: [] }, l: [["#2b2f36", "Complete cloud", 1]] },
    parts: (S, k) => ({ o: { given: true, givenAlpha: 0.35, givenSize: 1.4, method: "ours", partsAlpha: 1, points: [] }, l: [["#2266b3", "parts (superquadrics)"], ["#2b2f36", "given points", 1]] }),
    surface: (S) => ({ o: { given: false, method: "ours", partsAlpha: 0.18, points: [S.samples] }, l: [["#17497f", "points sampled on the parts' surface", 1]] }),
    candidates: (S) => ({ o: { given: false, method: "ours", partsAlpha: 0.22, points: [S.pool, ...S.someMarks], meshes: S.solids() ? S.solids().some : [] },
      l: [["#17497f", "Higher-ranked candidate", 1], ["#d6dce4", "Lower-ranked candidate", 1], ["#9aa1ab", "One open gripper and 23 approach directions"]] }),
    ranked: (S) => ({ o: { given: false, method: "ours", partsAlpha: 1, points: [S.list, ...S.topMarks], meshes: S.solids() ? S.solids().top : [] },
      l: [["#1f8f61", "Good grasp · gripper at rank 1, lines at ranks 2–10"], ["#c62828", "hits the object"], ["#9aa1ab", "no successful label nearby"], ["#8db4e2", "Other grasp centres", 1]] }),

    judge: (S) => ({o:{given:true, givenAlpha:0.68, givenSize:1.9, method:null,
      points:[S.between], meshes:S.solids()?.open || []},
      l:[["#2b2f36", "Input points", 1], ["#d65a12", (S.between.xyz.length / 3) + " points between the open fingers", 1]]}),
  };
  function draw() {
    
    const li = steps[cur], key = li.dataset.step, requested = kind;
    canvas.setAttribute("aria-label", li.querySelector("button").dataset.title);
    for (const step of steps) step.querySelector("button").setAttribute("aria-pressed", step===li);
    Promise.all([load(kind), GS.grippers().catch(() => null)]).then(([o]) => {
      
      if (requested !== kind || steps[cur] !== li) return;
      if (kind === "view") {
        const scene = sets.view || (sets.view = headphoneSteps(o));
        if (cam.aim !== kind) {cam.aim=kind; cam.home=scene.start; cam.reset();}
        const step=scene.show(key), options={...step.o,camera:cam};
        if (!view) view=GF3D.view(canvas,options); else view.set(options);
        legend.innerHTML=L(step.l);
        return;
      }
      const sol = sets[kind].solids();      // the view each object opens with: the page's rule (GS.bestView) for the first pose of the list
      if (sol && sol.view && cam.aim !== kind) { cam.aim = kind; cam.home = Object.assign({}, cam.home, sol.view); cam.set(sol.view); }
      const s = STEP[key](sets[kind], kind), opts = Object.assign({ object: o, outline:1, fov:GF3D.defaults.fov, partsAlpha:1, frame: (sol && sol.frame) || o.frameAll, camera: cam, floor: false, surface: false, givenAlpha: 1, givenSize: 0, palette: GF3D.tints.ours, meshes: [] }, s.o);
      if (!view) view = GF3D.view(canvas, opts); else view.set(opts);
      legend.innerHTML = L(s.l);
    });
    steps.forEach((x, i) => x.classList.toggle("on", i === cur));
    fig.querySelectorAll("[data-only]").forEach((e) => { e.hidden = e.dataset.only !== kind; });
  }
  steps.forEach((li, i) => li.querySelector(".stp-h").addEventListener("click", () => { stopWalk(); cur = i; draw(); }));
  fig.querySelector(".stp-play").addEventListener("click", () => {
    stopWalk(); cur = 0; draw();
    walk = setInterval(() => { if (cur >= RESULT) { stopWalk(); return; } cur++; draw(); }, 2200);
  });
  kinds.forEach((b) => b.addEventListener("click", () => { kind = b.dataset.kind; fig.dataset.kind = kind; kinds.forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); draw(); }));
  fig.querySelector(".stp-prev").addEventListener("click", () => { stopWalk(); cur = Math.max(0, cur - 1); draw(); });
  fig.querySelector(".stp-next").addEventListener("click", () => { stopWalk(); cur = Math.min(steps.length - 1, cur + 1); draw(); });
  fig.dataset.kind = kind;
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); draw(); } }, { rootMargin: "600px" }); io.observe(fig);
})();
