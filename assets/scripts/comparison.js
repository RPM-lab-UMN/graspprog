// The diagram, list scores and plot share a validation row number.
(() => {
  const fig = document.querySelector("#hero");
  const select = fig.querySelector("#objects");
  const note = fig.querySelector(".selection-note");
  const canvases = Array.from(fig.querySelectorAll("canvas"));
  const kinds = fig.querySelectorAll("button[data-kind]");
  const examples = fig.querySelectorAll("button[data-row]");
  const verdicts = {g:"good", h:"hits the object", n:"no labelled match", r:"repeated pose", i:"invalid"};
  const table = fetch("scatter.json").then(response => response.json()).then(data => {
    const options = data.names.map((name, row) => new Option(name, String(row)));
    options.sort((a,b) => a.text.localeCompare(b.text, "en", {numeric:true}));
    const byInput = {complete:options, view:options.filter(o => data.rows[o.value].length === 4)};
    return {...data, byInput};
  });
  let state;
  async function show({row, kind}) {
    const next = state = {row, kind};
    fig.setAttribute("aria-busy", "true");
    delete fig.dataset.row;
    fig.dataset.kind = kind;
    for (const b of kinds) b.setAttribute("aria-pressed", String(b.dataset.kind === kind));
    for (const b of examples) b.setAttribute("aria-pressed", String(+b.dataset.row === row));
    function message(text) {
      note.textContent = text;
      note.hidden = !text;
    }
    const waiting = setTimeout(() => { if (next === state) message("Loading grasp proposals…"); }, 350);
    try {
      const {rows, byInput} = await table;
      if (next !== state) return;
      if (select.dataset.kind !== kind) {
        select.replaceChildren(...byInput[kind]);
        select.dataset.kind = kind;
        fig.querySelector('label[for="objects"]').textContent = byInput[kind].length + " objects";
      }
      select.value = String(row);
      const single = kind === "view";
      const hasView = rows[row].length === 4;
      fig.querySelector('button[data-kind="view"]').disabled = !hasView;
      const [obj] = await Promise.all([GS.load("validation/" + row + ".bin"), GS.grippers()]);
      if (next !== state) return;
      delete fig.dataset.unavailable;
      const t = GS.trio(canvases, obj, {cloud:single ? 1 : 0, pair:true,
        close:!matchMedia("(prefers-reduced-motion: reduce)").matches});
      const values = rows[row];
      canvases.forEach((canvas, i) => {
        const method = i ? "ours" : "graspgen";
        const panel = canvas.parentElement;
        panel.querySelector(".hv-m").textContent = "List score " + values[(single ? 2 : 0) + i].toFixed(3);
        const verdict = t.cl.poses[method][0]?.v;
        const status = panel.querySelector(".hv-verdict") || document.createElement("div");
        status.className = "hv-verdict label";
        const swatch = document.createElement("i");
        swatch.style.background = verdict === "g" ? GS.COL.good : verdict === "h" ? GS.COL.hits : GS.COL.other;
        status.replaceChildren(swatch, verdict ? "First pose · " + verdicts[verdict] : "No proposals");
        panel.append(status);
      });
      message(hasView ? "" : "This object has a complete cloud only. Pick another object to compare both inputs.");
    } catch (error) {
      if (next !== state) return;
      console.error(error);
      fig.dataset.unavailable = "true";
      message("The 3D comparison could not load. Choose another object or reload the page.");
    } finally {
      clearTimeout(waiting);
      if (next === state) {
        fig.dataset.row = String(row);
        fig.removeAttribute("aria-busy");
        if (!document.body.classList.contains("expanded")) parent.markComparison(row);
      }
    }
  }
  for (const b of kinds) b.onclick = () => show({...state, kind:b.dataset.kind});
  for (const b of examples) b.onclick = () => show({...state, row:+b.dataset.row});
  select.onchange = () => show({...state, row:+select.value});
  fig.querySelector("#random").onclick = async () => {
    const {byInput} = await table;
    const others = byInput[state.kind].filter(o => +o.value !== state.row);
    show({...state, row:+others[Math.floor(Math.random() * others.length)].value});
  };
  window.comparisonState = () => state;
  window.selectComparison = show;
  show(window.comparisonStart || {row:Number(examples[0].dataset.row), kind:"view"});
})();
