// Animated summary of the same single-view record used in the walkthrough.
// The camera, fades, timing and finger closure are for illustration.
(async () => {
  const root = document.querySelector("#run");
  const canvas = root.querySelector("canvas");
  const steps = [...root.querySelectorAll(".sequence-labels button")];
  const toggle = root.querySelector(".toggle"), slider = root.querySelector("input");
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const [d] = await Promise.all([fetch("data/idea.json").then(r=>r.json()), GS.grippers()]);
  const xyz = a => Float32Array.from(a,x=>x*.0001);
  const parts = d.parts.map(p=>GF3D.partFromNumbers(p.concat(Array(8).fill(0))));
  const object = GF3D.make({id:d.id,task:"fr",centre:[0,0,0],given:xyz(d.given),
    surface:xyz(d.surface),normals:new Float32Array(0),parts:{ours:parts}});
  const poses = {ours:d.top.map(g=>({T:g.T,v:g.v[0]}))};
  const run = {poses, gripper:"franka",surface:object.surface};
  const frame = GS.frameSolid(run,1);
  const end = GS.bestView(run,1);
  if (end.yaw>Math.PI) end.yaw-=2*Math.PI;
  const cam = GF3D.camera({yaw:end.yaw,pitch:end.pitch});
  const view = GF3D.view(canvas,{object, camera:cam,frame, given:false, surface:false,
    floor:false, palette:GF3D.tints.ours, outline:.7, background:null});
  const cloud = (a,colour,size) => ({xyz:xyz(a),colour,size});
  const input = cloud(d.given,"#152d50",3.1);
  const seen = cloud(d.seen,"#152d50",3.1);
  const virtual = cloud(d.virtual,"#4583c5",2.55);
  const pool = cloud(d.pool_centres,"#1b60a7",2.8);
  pool.colours = new Uint8Array(pool.xyz.length);
  d.pool_rank.forEach((r,i)=>{
    const s = Math.pow(r/(d.pool_rank.length-1),.7);
    pool.colours.set([10+111*s,48+117*s,103+114*s],3*i);
  });
  const markers = GS.markers(d.pool_some.map(T=>({T})),"franka",{colour:"#183e72",size:2.25});
  const pose=d.top[0].T;
  const solid = w=>GS.solid(pose,"franka",{w,bodyAlpha:1,outline:.85,
    colours:["#becde1","#2b3a50",...GS.SOLID.good]});
  const hand=solid(.04);
  const open=hand[0].data.slice(), closed=solid(GS.closeWidth(object,pose))[0].data;
  let lastGap;
  function fingers(t) {
    if(lastGap===t) return;
    const D=hand[0].data;
    for(let j=0;j<D.length;j++) D[j]=open[j]+(closed[j]-open[j])*t;
    D.dirty=true; lastGap=t;
  }

  const duration=+slider.max, pauseAt=[1050,4480,7350,11000];
  let time=0, playing=false, visible=false, last=0, ticket=0, stage=-1;
  function ramp(t,from,to) {
    const u=Math.max(0,Math.min(1,(t-from)/(to-from)));
    return u*u*(3-2*u);
  }
  function render(t) {
    time=t;
    slider.value=Math.round(t);
    slider.style.setProperty("--progress",100*t/duration+"%");
    const k=Math.min(3,Math.floor(t/3000));
    if (stage!==k) {
      stage=k;
      root.dataset.stage=k;
      steps.forEach((b,i)=>b.setAttribute("aria-pressed",k===i));
      root.querySelector(".count").textContent=steps[k].querySelector("span").textContent;
      slider.setAttribute("aria-valuetext",steps[k].innerText.replace("\n",", "));
      canvas.setAttribute("aria-label","GraspProg on headphones. "+steps[k].innerText.replace("\n",", ")+". Drag to rotate.");
    }
    const back=ramp(t,1450,2530);
    const fit=ramp(t,2510,3630);
    const generate=ramp(t,5470,6440)*(1-ramp(t,8440,9250));
    const show=ramp(t,8530,9480);
    const wrap=ramp(t,11100,12000);
    const points=[];
    function add(set,alpha) {
      if(alpha>.005) {set.alpha=alpha;points.push(set);}
    }
    add(input,1-back+wrap);
    add(seen,back*(1-fit));
    add(virtual,back*(1-fit));
    add(pool,generate);
    for (const m of markers) add(m,generate);
    const body=show*(1-wrap);
    fingers(ramp(t,9750,10650));
    hand.forEach(m=>m.alpha=body);
    const partsAlpha=fit*(1-.85*generate)*(1-wrap);
    const progress=ramp(t,0,10500);
    const zoom=ramp(t,7120,9360)*(1-wrap);
    cam.set({yaw:.14+((end.yaw-.14)*progress+.31*Math.sin(2*Math.PI*progress))*(1-wrap),
             pitch:.065+((end.pitch-.065)*progress+.17*Math.sin(Math.PI*progress))*(1-wrap)});
    view.set({frame:{centre:frame.centre.map(x=>x*zoom),radius:.157+.017*zoom+.017*generate},
              points,method:partsAlpha>.003?"ours":null,partsAlpha,meshes:body>.005?hand:[]});
  }
  function tick(now) {
    ticket=0;
    if(!visible || !playing || document.hidden) return;
    if (!last) last=now;
    if(now-last>=32) {
      render((time+Math.min(125,now-last))%duration);
      last=now;
    }
    ticket=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(ticket); last=0;
    root.dataset.playing=String(playing);
    const title=playing?"Pause animation":"Play animation";
    toggle.title=title;
    toggle.setAttribute("aria-label",title);
    if(visible && playing && !document.hidden) ticket=requestAnimationFrame(tick);
  }
  function play(value) {playing=value;sync();}
  steps.forEach((b,k)=>b.onclick=()=>{play(false);render(pauseAt[k]);});
  slider.oninput=()=>{play(false);render(+slider.value);};
  toggle.onclick=()=>play(!playing);
  root.querySelector(".restart").onclick=()=>{cam.reset();render(0);play(true);};
  canvas.addEventListener("pointerdown",()=>play(false));
  canvas.addEventListener("keydown",e=>{
    if(!e.key.startsWith("Arrow")) return;
    e.preventDefault();play(false);
    cam.set({yaw:cam.yaw+(e.key==="ArrowRight"?.12:e.key==="ArrowLeft"?-.12:0),
             pitch:cam.pitch+(e.key==="ArrowDown"?.12:e.key==="ArrowUp"?-.12:0)});
  });
  document.addEventListener("visibilitychange",sync);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(root);
  reduced.addEventListener("change",()=>{if(reduced.matches) play(false);});
  render(reduced.matches ? pauseAt[3] : 0);
  play(!reduced.matches);
})();
