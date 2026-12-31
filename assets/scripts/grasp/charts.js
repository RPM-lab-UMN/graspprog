/* charts.js: the result figures of sections 2 and 3 (agent v1, 2026-11-28).  No library.
   Every position is read from a number the page shows (a data-fact span), never computed from other numbers:
   .db   grouped vertical bars (owner 2026-11-28; before: paired dots on a horizontal axis): per row a pair of bars, the
         network's and our program's value, on one axis (data-lo, data-hi); a dashed line for a third value (.db-v.or);
         under each pair the row's name and the difference with its standard error, in a method's colour when it is
         more than two standard errors from zero.  Markup as written in the page: .db-row > .db-name, .db-track >
         .db-v.gg/.db-v.ours/.db-v.or, .db-t > the difference [data-fact] then its standard error [data-fact]; the
         numbers shown are those spans, moved, never copied.
   .split  a bar split into parts, each as wide as its number (the parts make the whole).
   .hbars  bars as long as their number (data-hi: the end of the scale).
   .sc   the object-by-object scatter (data/scatter-val.json, written by _build/pack_charts.py from the facts table). */
(function () {
  "use strict";
  const num = (el) => parseFloat(el.textContent.replace(/[−–]/g, "-").replace(/[,%\s]/g, ""));
  const pct = (v, lo, hi) => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100));
  const NS = "http://www.w3.org/2000/svg";
  const svg = (tag, at, parent) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (parent) parent.appendChild(e); return e; };

  function vbars(box) {
    const lo = +box.dataset.lo, hi = +box.dataset.hi, unit = box.dataset.unit || "";
    const ticks = (box.dataset.ticks || "").split(",").filter(Boolean).map(Number);
    const head = box.querySelector(".db-head"), foot = box.querySelector(".db-foot");
    const rows = Array.from(box.querySelectorAll(".db-row")).filter((r) => { if (r.classList.contains("gap")) { r.remove(); return false; } return true; });
    const title = document.createElement("div"); title.className = "vb-t"; title.textContent = head ? head.firstElementChild.textContent : "";
    const body = document.createElement("div"); body.className = "vb-body";
    const y = document.createElement("div"); y.className = "vb-y"; body.appendChild(y);
    for (const t of ticks) { const s = document.createElement("span"); s.dataset.notAResult = ""; s.style.bottom = pct(t, lo, hi) + "%"; s.textContent = (t === 0 || t === 1 || unit ? String(t) : t.toFixed(2)) + unit; y.appendChild(s); }
    box.style.setProperty("--n", rows.length); if (rows.length > 5) box.classList.add("many");
    rows.forEach((row) => {
      const plot = document.createElement("div"); plot.className = "vb-plot";
      for (const t of ticks) { const g = document.createElement("i"); g.className = "vb-g"; g.style.bottom = pct(t, lo, hi) + "%"; plot.appendChild(g); }
      const pair = document.createElement("div"); pair.className = "vb-pair"; plot.appendChild(pair);
      const tr = row.querySelector(".db-track"), vs = tr ? Array.from(tr.querySelectorAll(".db-v")) : [];
      vs.forEach((d) => {
        const kind = d.classList.contains("gg") ? "gg" : d.classList.contains("ours") ? "ours" : "or", b = document.createElement("div"), n = document.createElement("span");
        b.className = "vb-b " + kind; b.style[kind === "or" ? "bottom" : "height"] = pct(num(d), lo, hi) + "%";
        n.className = "vb-n"; while (d.firstChild) n.appendChild(d.firstChild); b.appendChild(n); (kind === "or" ? plot : pair).appendChild(b);
      });
      if (tr) tr.remove(); if (!vs.length) plot.classList.add("none");
      const f = row.querySelector(".db-f"); if (f) f.remove();
      const t = row.querySelector(".db-t"), fs = t ? t.querySelectorAll("[data-fact]") : [];
      if (fs.length >= 2) { const x = num(fs[0]), e = num(fs[1]); t.classList.add(x - 2 * e > 0 ? "pos" : x + 2 * e < 0 ? "neg" : "none"); }
      row.prepend(plot); body.appendChild(row);
    });
    if (head) head.remove(); if (foot) foot.remove();
    box.classList.add("vb"); box.append(title, body);
  }

  function splits(box) {
    const ps = Array.from(box.querySelectorAll(".split-p")), v = ps.map((p) => num(p.querySelector("[data-fact]"))), all = v.reduce((a, b) => a + b, 0);
    ps.forEach((p, i) => { p.style.flex = `0 0 ${v[i] / all * 100}%`; });
  }
  // plain bars: as long as their number, on a scale to data-hi
  function hbars(box) { const hi = +box.dataset.hi; box.querySelectorAll(".hb-b").forEach((b) => { b.style.width = pct(num(b.querySelector("[data-fact]")), 0, hi) + "%"; }); }

  // the scatter: one square per cloud kind; above the diagonal the program scored higher
  function scatter(box) {
    const S = 260, P = 34;
    fetch(box.dataset.src).then((r) => r.json()).then((J) => {
      box.querySelectorAll(".sc-plot").forEach((plot) => {
        const kind = plot.dataset.kind, xi = plot.dataset.x != null ? +plot.dataset.x : kind === "complete" ? 0 : 2, who = plot.dataset.who, pc = "pct" in plot.dataset, s = svg("svg", { viewBox: `0 0 ${S + P + 8} ${S + P + 8}`, class: "sc-svg", role: "img", "aria-label": plot.dataset.label });
        const X = (v) => P + v * S, Y = (v) => 8 + (1 - v) * S;
        svg("rect", { x: P, y: 8, width: S, height: S, class: "sc-bg" }, s);
        for (const t of [0.25, 0.5, 0.75]) { svg("line", { x1: X(t), x2: X(t), y1: 8, y2: 8 + S, class: "sc-grid" }, s); svg("line", { x1: P, x2: P + S, y1: Y(t), y2: Y(t), class: "sc-grid" }, s); }
        svg("path", { d: `M${X(0)},${Y(0)} L${X(1)},${Y(0)} L${X(1)},${Y(1)} Z`, class: "sc-gg-zone" }, s);
        svg("path", { d: `M${X(0)},${Y(0)} L${X(0)},${Y(1)} L${X(1)},${Y(1)} Z`, class: "sc-ours-zone" }, s);
        svg("line", { x1: X(0), y1: Y(0), x2: X(1), y2: Y(1), class: "sc-diag" }, s);
        for (const t of [0, 0.5, 1]) {
          const lab = pc && t ? t * 100 + "%" : String(t);
          svg("text", { x: X(t), y: 8 + S + 15, class: "sc-tick", "text-anchor": "middle" }, s).textContent = lab;
          svg("text", { x: P - 6, y: Y(t) + 4, class: "sc-tick", "text-anchor": "end" }, s).textContent = lab;
        }
        const g = svg("g", {}, s), ring = svg("g", {}, s), mark = plot.dataset.mark === "misplaced";
        for (const [index, r] of J.rows.entries()) { if (kind === "view" && r.length < 4) continue;
          const gx = r[xi], oy = r[xi + 1], w = who != null ? r[+who] : oy > gx ? 1 : oy < gx ? -1 : 0, cls = w > 0 ? "o" : w < 0 ? "n" : "e";   // who: a column saying who is higher (from unrounded values)
          const gc = "";
          if (mark && r[4] === 3) svg("circle", { cx: X(gx).toFixed(1), cy: Y(oy).toFixed(1), r: 2.6, class: "sc-ring" + gc }, ring);
          else svg("circle", { cx: X(gx).toFixed(1), cy: Y(oy).toFixed(1), r: 2.1, class: "sc-d " + cls + gc, "data-row": index }, g);
        }
        // the objects Examples shows: a click opens one large (the examples' own viewer)
        const ROLE = { graspgen: "picked: the network higher", typical: "picked: typical", program: "picked: ours higher", random: "drawn at random" };
        for (const [row, role, file, name] of (J.marks && J.marks[kind]) || []) {
          const r = J.rows[row], c = svg("circle", { cx: X(r[xi]).toFixed(1), cy: Y(r[xi + 1]).toFixed(1), r: role === "random" ? 3.6 : 5, class: "sc-mk " + role, tabindex: 0 }, s);
          c.setAttribute("aria-label", `${name} (${ROLE[role]} in Examples; open it)`);
          const go = () => { const cell = document.querySelector(`.g-cell[data-file="${file}"]`); if (cell && window.GS && GS.open) GS.open(cell); };
          c.addEventListener("click", go); c.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
          const tip = () => { let t = plot.querySelector(".sc-tip"); if (!t) { t = document.createElement("div"); t.className = "sc-tip"; plot.appendChild(t); }
            const b = c.getBoundingClientRect(), pb = plot.getBoundingClientRect(); t.innerHTML = `<b></b><span>${ROLE[role]} in Examples · click to open</span>`; t.firstChild.textContent = name;
            t.style.left = b.left - pb.left + b.width / 2 + "px"; t.style.top = b.top - pb.top + "px"; t.hidden = false; };
          c.addEventListener("mouseenter", tip); c.addEventListener("focus", tip);
          const off = () => { const t = plot.querySelector(".sc-tip"); if (t) t.hidden = true; }; c.addEventListener("mouseleave", off); c.addEventListener("blur", off);
        }
        plot.insertBefore(s, plot.querySelector("h4").nextSibling); linkPlot(plot, J);
      });
    }).catch((e) => console.warn("charts: " + e));
  }

  // pointing at a row of single-view groups (data-groups="0 1 ...") shows only those views in the single-view scatter
  function brush() {
    document.querySelectorAll(".db-row[data-groups]").forEach((row) => {
      const on = (yes) => { const sv = document.querySelector('.sc-plot[data-kind="view"] svg'); if (!sv) return;
        sv.classList.toggle("dim", yes); sv.querySelectorAll(".sc-d, .sc-ring").forEach((c) => c.classList.toggle("on", yes && row.dataset.groups.split(" ").some((k) => c.classList.contains("g" + k)))); row.classList.toggle("brushed", yes); };
      row.addEventListener("mouseenter", () => on(true)); row.addEventListener("mouseleave", () => on(false));
    });
  }
  function start() {
    brush();
    document.querySelectorAll(".db").forEach(vbars);
    document.querySelectorAll(".split").forEach(splits);
    document.querySelectorAll(".hbars").forEach(hbars);
    const lazy = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { lazy.unobserve(e.target); scatter(e.target); } }), { rootMargin: "600px" }) : null;
    document.querySelectorAll(".sc").forEach((b) => (lazy ? lazy.observe(b) : scatter(b)));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();


    function markRow(row) {
      for (const plot of document.querySelectorAll(".sc-plot")) {
        plot.querySelector(".selected")?.classList.remove("selected");
        plot.querySelector('[data-row="' + row + '"]')?.classList.add("selected");
      }
    }
    function linkPlot(plot, data) {
      const svg = plot.querySelector("svg");
      const dots = Array.from(svg.querySelectorAll(".sc-d"));
      const kind = plot.dataset.kind;
      const offset = kind === "complete" ? 0 : 2;
      for (const dot of dots) {
        const i = +dot.dataset.row, r = data.rows[i];
        const title = document.createElementNS(svg.namespaceURI, "title");
        title.textContent = data.names[i] + " · GraspGen " + r[offset].toFixed(3) +
          " · GraspProg " + r[offset+1].toFixed(3);
        dot.append(title);
      }
      // A phone tap can land just outside a two-pixel dot. Find the
      // nearest displayed neighbour.
      svg.addEventListener("click", event => {
        const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
        let chosen, distance = event.pointerType === "touch" ? 15 : 8;
        for (const dot of dots) {
          const d = Math.hypot(p.x - dot.cx.baseVal.value, p.y - dot.cy.baseVal.value);
          if (d < distance) { distance = d; chosen = dot; }
        }
        const dot = event.target.closest(".sc-d") || chosen;
        if (dot) parent.showComparison(+dot.dataset.row, kind);
      });
      markRow(parent.selectedRow());
    }
    