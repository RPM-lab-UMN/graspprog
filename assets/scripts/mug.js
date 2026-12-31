// An illustration. The exterior mesh stays fixed as the interior changes.
(() => {
  const root = document.querySelector("#mugs");
  const canvas = root.querySelector("canvas");
  const input = root.querySelector("input");
  const buttons = root.querySelectorAll("[data-object]");
  const lift = root.querySelector(".lift");
  const status = root.querySelector("[role=status]");
  const T = window.THREE;
  // Supersample the whole scene. Multisampling on some GPUs leaks a few
  // fragments of the occluded interior through the triangulated side wall.
  const context = canvas.getContext("webgl2", {antialias:false, alpha:true});
  if (!context) {
    root.querySelector(".mug-scene").hidden = true;
    status.textContent = "From above, one object is hollow and the other is solid.";
    return;
  }
  const renderer = new T.WebGLRenderer({canvas, context, alpha:true});
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.setPixelRatio(2);
  renderer.setClearColor(0x000000, 0);
  const camera = new T.OrthographicCamera(-2,2,1.6,-1.6,.1,20);
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xffffff,0xe1e6ed,.66));
  const light = new T.DirectionalLight(0xfff8ee,1.05);
  light.position.set(-4,6,4);
  scene.add(light);
  const back = new T.DirectionalLight(0xe4f2ff,.38);
  back.position.set(3,2,-3);
  scene.add(back);
  const glaze = new T.MeshStandardMaterial({color:new T.Color(0x457caf).convertSRGBToLinear(),roughness:.36});
  const lathe = pts => new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),128);
  const wall = lathe([[0,-1.05],[.73,-1.05],[.79,-1.045],[.84,-1.025],[.88,-.99],[.90,-.93],
    [.92,-.84],[.958,.86],[.96,.95],[.954,.979],[.941,.995],[.92,1],[.90,.994],[.887,.98],[.88,.95]]);
  scene.add(new T.Mesh(wall,glaze));
  const curve = new T.CatmullRomCurve3([[.87,.59],[1.23,.64],[1.51,.49],[1.57,.16],[1.44,-.21],
      [1.20,-.49],[.86,-.61]].map(p=>new T.Vector3(...p,0)));
  scene.add(new T.Mesh(new T.TubeGeometry(curve,80,.112,24,false),glaze));
  function interior(profile) {
    const geometry = lathe(profile);
    // Baked interior shading differentiates the deep walls from the top face.
    const colors = [];
    for (let i=0; i<geometry.attributes.position.count; i++) {
      const c = new T.Color(0x669bcb).convertSRGBToLinear().multiplyScalar(profile[i % profile.length][2]);
      colors.push(c.r,c.g,c.b);
    }
    geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    const mesh = new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.52}));
    scene.add(mesh);
    return mesh;
  }
  const hollow = interior([[.88,.95,.85],[.875,.85,.64],[.87,.72,.44],[.855,.53,.24],[.84,-.77,.13],
    [.83,-.84,.1],[.80,-.88,.1],[.73,-.91,.115],[0,-.91,.18]]);
  const solid = interior([[.88,.95,.85],[.872,.943,.86],[.866,.943,.88],[0,.943,.91]]);
  let angle=0, animation, object="hollow";
  function render() {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return;
    const width = Math.max(1.72, 1.56*w/h), height = width*h/w;
    Object.assign(camera,{left:-width,right:width,top:height,bottom:-height});
    camera.updateProjectionMatrix();
    const a=angle*Math.PI/180;
    camera.position.set(.32, 6*Math.sin(a), 6*Math.cos(a));
    camera.lookAt(.32,0,0);
    hollow.visible = object === "hollow";
    solid.visible = !hollow.visible;
    renderer.render(scene,camera);
    canvas.dataset.painted="true";
  }
  function set(value) {
    angle = value;
    input.value = Math.round(value);
    root.querySelector("output").textContent = input.value + "°";
    buttons.forEach(b=>b.setAttribute("aria-pressed", b.dataset.object===object));
    const reveal = value >= 10;
    lift.textContent = reveal ? "Back to the side" : "Look over the rim";
    const text = !value ? "Switch between the two objects. From here, the view stays the same."
      : !reveal ? "The rim is coming into view."
      : object === "hollow" ? "The view over the rim reveals the hollow interior."
      : "The same view now reveals a solid top.";
    if (status.textContent !== text) status.textContent = text;
    canvas.setAttribute("aria-label",reveal ? (object === "hollow" ? "Open mug seen from above" : "Solid top seen from above") : "Side view of the mug exterior");
    render();
  }
  for (const b of buttons) b.onclick = () => { object=b.dataset.object; set(angle); };
  lift.onclick = () => {
    cancelAnimationFrame(animation);
    const from=angle, target=angle >= 10 ? 0 : 52, start=performance.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return set(target);
    function move(now) {
      const t=Math.min(1, Math.max(0,(now-start)/850));
      set(from + (target-from)*t*t*(3-2*t));
      if (t<1) animation=requestAnimationFrame(move);
    }
    animation=requestAnimationFrame(move);
  };
  input.oninput = () => { cancelAnimationFrame(animation); set(+input.value); };
  new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
    render();
  }).observe(canvas);
  set(0);
})();
