// A single choice of object drives both the three-way comparison and
// the recorded SuperQProg stages. Nothing is re-fit in the browser.
(() => {
  const root = document.querySelector("#hero");
  const traces = Array.from(root.querySelectorAll("figure.stp"));
  const ghost = root.querySelector("#hero-ghost");
  const canvases = root.querySelectorAll(".hero-views canvas");
  const comparison = root.querySelector(".hero-views");
  const captions = root.querySelector(".hero-cap");
  const metrics = root.querySelectorAll(".hv-m");
  const buttons = Array.from(root.querySelectorAll(".hero-bar button[data-task]"));
  const views = [];
  const selected = () => traces.find(t => t.dataset.task === root.dataset.task);
  const initial = window.shapeStart;
  let camera, currentObject;
  function describe(trace) {
    const {S} = trace.record;
    const partial = trace.dataset.task === "apt";
    const t = S.stages;
    const added = t.completed.length - t.n_refined;
    const removed = t.completed.length - t.keep.length;
    const parts = n => n + (n === 1 ? " part" : " parts");
    const copy = {
      given: ["Input point cloud", partial ?
        "SuperQProg receives 4,096 points from one camera view. It must reconstruct the entire object." :
        "SuperQProg receives 4,096 points sampled over the whole surface. It gets no information about the object’s category."],
      frame: ["Align the object", S.frame?.plane ?
        "The program finds a vertical plane of symmetry and uses it to align the points." :
        "The program finds the smallest rectangle that encloses the points from above and aligns the object with its sides."],
      labels: ["Estimate the interior", partial ?
        "SuperQProg uses the visible surfaces to estimate how far the object extends behind them. These estimates guide the fit." :
        "SuperQProg seals small gaps between points and fills the surrounding space from the outside. The space left inside estimates the object’s volume."],
      dedicated: ["Fit distinctive shapes", "Some structures, such as lampshades and thin boards, have little volume. SuperQProg fits them directly to the visible points."],
      greedy: ["Add boxes", "Each new box covers more of the estimated interior. The score penalizes overlap with earlier boxes. This search produced " +
        t.greedy.length + (t.greedy.length === 1 ? " box." : " boxes.")],
      refine1: ["Fit the parts together", "Starting from the boxes, SuperQProg adjusts the position, orientation, size and shape of all the parts together. Each frame shows five optimization steps."],
      taper: ["Choose a taper direction", "A part can narrow along one axis. SuperQProg tests whether changing that axis improves the fit."],
      completed: ["Cover missed points", "SuperQProg looks for clusters of points far from any fitted surface. " +
        (added ? "It adds " + parts(added) + " here." : "No new part improves this fit enough to keep.")],
      pruned: ["Remove redundant parts", "SuperQProg weighs the gain in accuracy against the cost of each additional part. " +
        (removed ? "It removes " + removed + " of the " + parts(t.completed.length) + "." : "It keeps all the parts.")],
      joined: ["Merge adjacent parts", "SuperQProg tries replacing neighboring parts with a single box. It also checks whether one part could explain the whole object."],
      refine2: ["Refit the parts", t.refine2 ?
        "With the new set of parts, SuperQProg optimizes their shapes and positions together for 80 more steps." :
        "The previous steps left the fit unchanged. SuperQProg skips the second round of optimization."],
      post_a: partial ? ["Check panels, arms and rods", "The program checks the visible points for thin structures. Darker parts show where a rule changed the fit."] :
        ["Check the boundaries", "The program trims parts that extend beyond the measured surface and checks for hollow regions. Darker parts show where a rule changed the fit."],
      post_b: partial ? ["Check for symmetry", S.frame?.plane ?
        "The program uses the plane of symmetry to infer parts on the less visible side." :
        "The program found no reliable plane of symmetry, so it skips this step."] :
        ["Merge related parts", "SuperQProg tests whether one part can replace several parts that cover the same structure."],
      post_c: partial ? ["Check connections", "SuperQProg checks for disconnected parts and gaps between surfaces that should meet."] :
        ["Check gaps and thin rods", "SuperQProg closes small gaps and looks for thin rods that contribute little to the total volume."],
      final: ["Compare the reconstruction", "SuperQProg returns " + parts(t.final.length) + ". The gray surface shows the complete object" +
        (partial ? ", including the regions hidden from the camera." : ".")]
    };
    for (const li of trace.querySelectorAll(".stp-steps > li")) {
      const [heading, text] = copy[li.dataset.key];
      li.querySelector(".stp-h").lastChild.textContent = heading;
      const body = li.querySelector(".stp-body");
      const table = body.querySelector(".stp-m");
      const p = document.createElement("p");
      p.textContent = text;
      body.replaceChildren(p);
      if (table) body.append(table);
    }
  }
  function render() {
    const trace = selected();
    if (!trace.record) return;
    const {S, obj} = trace.record;
    const partial = root.dataset.task === "apt";
    if (currentObject !== obj) {
      camera = GF3D.camera();
      currentObject = obj;
    }
    root.dataset.object = S.id;
    const specs = [
      {method:null, given:true, surface:!partial || ghost.checked ? .4 : false,
       unseen:partial && ghost.checked ? "#b49be0" : null},
      {method:"superflex", palette:GF3D.tints.superflex, given:false, surface:false},
      {method:"ours", palette:GF3D.tints.ours, given:false, surface:false}
    ];
    canvases.forEach((canvas, i) => {
      const options = {object:obj, camera, ...specs[i]};
      if (views[i]) views[i].set(options);
      else views[i] = GF3D.view(canvas, options);
    });
    root.querySelector('[data-sub="given"]').textContent = partial ? "4,096 points from one view" : "4,096 surface points";
    ["superflex","ours"].forEach((method, i) => {
      const key = "obj." + trace.dataset.task + "." + S.id + "." + method;
      const count = obj.parts[method].length;
      metrics[i].textContent = "IoU " + S.facts[key + "_iou.3"] + " · " + count + (count === 1 ? " part" : " parts");
    });
    const object = trace.querySelector('.stp-objects [aria-pressed=true] span').textContent;
    const routes = {Chair:"estimating the interior along rays", Sofa:"filling columns",
      Lamp:"fitting rings to a lampshade", Plant:"fitting the walls of a pot",
      Shelves:"identifying boards", Cabinet:"estimating a wall behind the cabinet"};
    if (partial) {
      captions.textContent = "The six apartment views illustrate different fitting rules. This example shows " +
        routes[object] + "." + (ghost.checked ? " Violet marks surface points more than 2 cm from the scan." : "");
    } else {
      captions.textContent = "We selected the middle object in each of 13 ShapeNet categories by the two methods’ mean IoU. " +
        "Chair 1 is an additional example, the median of 1,355 chairs by SuperQProg’s IoU.";
    }
  }
  function show(task) {
    root.dataset.task = task;
    for (const b of buttons) b.setAttribute("aria-pressed", b.dataset.task === task);
    for (const trace of traces) {
      trace.hidden = trace !== selected();
      trace.stopPlayback?.();
    }
    selected().querySelector(".stp-top").after(comparison, captions);
    ghost.closest("label").hidden = task !== "apt";
    render();
  }
  for (const trace of traces) {
    trace.addEventListener("record", () => {
      describe(trace);
      if (trace !== selected()) return;
      if (initial?.object && !initial.restored) {
        initial.restored = true;
        const idx = trace.dataset.objects.split(",").findIndex(t => t.split(":")[0] === initial.object);
        if (idx >= 0 && trace.record.S.id !== initial.object) {
          trace.querySelectorAll(".stp-objects button")[idx].click();
          return;
        }
      }
      if (initial?.step && !initial.stepRestored) {
        initial.stepRestored = true;
        trace.querySelectorAll(".stp-steps .stp-h")[initial.step]?.click();
      }
      render();
    });
  }
  for (const b of buttons) b.onclick = () => show(b.dataset.task);
  ghost.onchange = render;
  window.shapeState = () => ({task:root.dataset.task, object:root.dataset.object,
                               step:Number(selected().dataset.step), ghost:ghost.checked});
  if (initial) ghost.checked = initial.ghost;
  show(initial?.task || "shp");
})();
