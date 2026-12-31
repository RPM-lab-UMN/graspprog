/* stages.js: the step-through of a program on one object (#method).  Owner: i6.  Classic script, needs gf3d.js.

   Data: stages/<task>/<id>.json (written by _build/partial_stages/pack_stages.py from a run of an instrumented copy of the
   program whose final parts equal the scored ones; since 2026-11-23 (w1) the program of the swarm12 round, with the
   steps it added: its own frame and mirror plane, the bulk fill, joining and replacing parts, and the rules after the
   last refine, shown one rule at a time) and obj/<task>/<id>.bin (i1's object file: the given points and the
   complete surface).  Everything is in the object's frame.  Every part drawn is a part the program held at that stage;
   nothing is interpolated: the refine is shown as the program's own state every 5 of its steps.

   Markup: <figure class="stp" data-task="apt" data-objects="id:Label,id:Label,..."> ... see index.html #method.
   (w3, 2026-11-28) The complete-cloud figure (data-task="shp") uses the same player: its steps, rule colours and its own
   rules after the last refine come from complete.js (GF_STAGE_STEPS.shp, GF_STAGE_RULES.shp, GF_STAGE_POST.shp); the
   show "taper" draws the parts after the program's choice of taper axes.
*/
(function () {
  "use strict";

  // ---------------------------------------------------------------- colours
  // Parts: tints of the colour of our program (base.css --ours), largest part first.
  // Parts: the site's tints of each method (GF3D.tints, gf3d.js), so a part looks the same in every figure.
  const BLUES = (window.GF3D && GF3D.tints && GF3D.tints.ours) || ["#2266b3", "#8db4e2", "#17497f", "#5d93d1", "#b9d2ef", "#3f7fc4"];
  const ORANGES = (window.GF3D && GF3D.tints && GF3D.tints.superflex) || ["#d9692a", "#f2ae80", "#9c4414", "#e88c55"];
  const NEW = "#0f3a6b";                        // a part that this stage added
  const GHOST = "#9aa3ae";                      // a part that this stage removed
  const RULE_COLOUR = { near: "#2b9a66", rays: "#7d5bbf", backs: "#c99a1e", columns: "#8a6a3b", bulk: "#2f8fb0", zone: "#c3c8cf" };
  const RULE_NAME = {
    near: "behind the seen surface (near rule)", rays: "rays stopped (far rule)", backs: "ringed by backs of seen surfaces",
    columns: "under the seen top (column fill)", bulk: "bulk fill: hidden under the seen top", zone: "taken out again",
  };
  const PLANE = "#8e5cc4";                       // the mirror plane
  // another program's rules (its own colours and names) come from window.GF_STAGE_RULES[task] (complete.js, i5)
  const ruleOf = (task, k) => (window.GF_STAGE_RULES && window.GF_STAGE_RULES[task] && window.GF_STAGE_RULES[task][k]) || { colour: RULE_COLOUR[k] || "#999999", name: RULE_NAME[k] || k };
  const hexRGB = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  // ---------------------------------------------------------------- the steps
  // Each step: which parts and points to draw, and its text.  Texts say what the code does
  // (paper_record/docs/method_shape_partial.md, section given as "§").  `when` hides a step the object does not have.
  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const ROUTE_TEXT = {
    rays: (S) => `<p>The program now guesses, for every point of space, whether it lies inside the <em>complete</em>
      object. This guess is where the unseen sides get filled in, and it uses only rules about the seen points:</p>
      <ul class="stp-rules">
      <li><i style="background:${RULE_COLOUR.near}"></i><b>Near the seen surface</b> (within 0.02 units, about 2% of
        the object's size), the tangent planes of the four nearest seen points decide: behind the surface is inside.</li>
      <li><i style="background:${RULE_COLOUR.rays}"></i><b>Farther away,</b> a point is inside when at least 80% of 98
        straight rays from it are stopped: by seen points, by a floor at the lowest seen point, or by a virtual wall behind
        a side that almost no seen surface faces; and at least 60% of 16 level rays are stopped by seen points that are
        not thin bars.</li>
      <li><i style="background:${RULE_COLOUR.backs}"></i><b>Space ringed by the backs</b> of seen surfaces is added
        (an armchair seen from behind: its seat was never seen).</li>
      <li><i style="background:${RULE_COLOUR.bulk}"></i><b>Bodies seen from one side</b> are filled (not for lamp-shaped
        objects): a point below the seen top and inside the footprint seen from above is inside when fewer than 30% of its
        level rays toward the well-seen directions get out (the directions that at least a quarter as many seen surfaces
        face as the most-faced one). Seen points that are not thin bars, and the virtual walls, stop these rays; legs and
        rails do not. So the space the camera looked through between legs stays empty, and the space hidden behind a
        seen side or back is filled.</li>
      </ul>
      <p>Nothing is inside above the seen top or outside the seen footprint. ${S.walls ? wallText(S) : ""}</p>`,
    columns: () => `<p>The program now guesses, for every point of space, whether it lies inside the <em>complete</em>
      object. This object is low and its top is not one flat slab (a sofa or a bed), so it takes the
      <b>column rule</b>: seen from above, every column of the footprint is solid from a raised floor up to the highest
      seen point in that column. The footprint is the seen one with its small gaps closed, plus those columns of its convex
      hull that lie within five columns of it (so an L-shaped sofa keeps its inside corner open).</p>
      <ul class="stp-rules"><li><i style="background:${RULE_COLOUR.columns}"></i><b>Under the seen top</b>, above the
      raised floor: sofas and beds stand on legs, so the floor is lifted three quarters of the way up to the lowest points
      seen around the rim of the footprint.</li></ul>`,
  };
  function wallText(S) {
    const n = S.walls.filter((w) => w.wall).length;
    return n ? `On this object ${n === 1 ? "one side" : n + " sides"} got a virtual wall (red): so few seen surfaces face that way that the program takes the side to stand against a wall of the room.` : "On this object no side got a virtual wall.";
  }
  const DEDICATED_TEXT = {
    rings: `<p>Some shapes are found by tests on the geometry of the seen points; the program is never told what the object is. Here: a round wall in the upper part of the object, seen
      over at least 270° of its circle and standing above a narrower waist, the shape of a <b>lamp shade</b>. A circle is fitted to the points (RANSAC, then least
      squares; a cone if the radius changes with height), and the wall becomes slabs bent into 99.5% of a full circle,
      which covers the unseen back of the shade too.</p><p>The whole cylinder of the shade, hollow inside included, is
      then taken out of the inside guess (grey), and its points are left out of the later steps.</p>`,
    pot: `<p>Some shapes are found by tests on the geometry of the seen points; the program is never told what the object is. Here: a thin round wall from the floor up, open at
      the top, the shape of a <b>hollow container</b> (plant pot, vase, bin). Circles fitted in horizontal slices give the axis and the
      radius at each of 12 heights; that outline is simplified to at most three straight pieces, and each piece becomes
      a cone-shaped slab bent into 99.5% of a circle, plus a disc at the bottom. A wall standing on the floor counts when
      it was seen over at least 0.9 of a half circle, so a vase seen from one side is found too.</p><p>The
      container's whole cylinder is taken out of the inside guess (grey); beside a pot only the four largest other parts,
      and only those that hold seen points, are kept at the end.</p>`,
    boards: `<p>Some shapes are found by tests on the geometry of the seen points; the program is never told what the object is. Here: at least four horizontal layers of
      upward-facing points, each spanning at least half the object's width, the shape of <b>open shelving</b>. Each layer becomes one thin board over the
      rectangle of all seen points. The rest of the object is then fitted to a thin shell (inside only within 0.015 of a
      seen point); beside boards only the six largest other parts are kept at the end.</p>`,
  };
  // the rules after the last refine, in the program's order (decompose.py), in three groups; [name, what it does]
  const POST = {
    panels: ["Panels", "thin parts that lie on one panel (a seat, a back, a top) become one slab"],
    raised: ["Raised tops", "seen tops standing along a side above the parts become upright boxes (sofa arms)"],
    thin: ["Thin rods", "rod-like parts are cut to the spread of the seen points they hold"],
    legs: ["Rods for thin runs of points", "thin straight runs of seen points become whole rods"],
    feet: ["Feet", "short feet under a raised body become rods"],
    posts_under: ["Posts under floating parts", "seen points under a part that floats become a post"],
    straight: ["Straight posts", "rod-like parts get straight axes and flat ends"],
    pot_others: ["Beside the pot", "only the four largest other parts that hold seen points"],
    board_others: ["Beside the boards", "only the six largest other parts"],
    mirror: ["Mirror symmetry", "parts made symmetric about the mirror plane"],
    rings_back: ["Recognised parts back", "the recognised parts are added again"],
    lens: ["No oval backs", "long upright blocks get flat-ended profiles"],
    foot: ["Foot", "a flat foot under a narrow stem becomes one disc or plate"],
    clip: ["Cut to the seen box", "parts are cut back to the box of the seen points"],
    extend: ["Rods meet parts", "a rod is stretched into the part it stops short of"],
    gaps: ["Gaps closed", "a part is stretched up or down to the part it stands on or under"],
    stack: ["One stem", "a stem in pieces becomes one post"],
    redundant: ["Redundant parts", "parts that later steps made redundant are dropped"],
    slab_taper: ["No roofs", "thin parts may not taper to a ridge"],
    free_rods: ["Free rods", "rods that touch no other part are joined or dropped"],
    islands: ["Floating groups", "floating groups of parts are joined to the body"],
  };
  const GROUPS = {
    post_a: ["panels", "raised", "thin", "legs", "feet", "posts_under", "straight"],
    post_b: ["pot_others", "board_others", "mirror", "rings_back"],
    post_c: ["lens", "foot", "clip", "extend", "gaps", "stack", "redundant", "slab_taper", "free_rods", "islands"],
  };
  const ran = (S, p) => p.step !== "rings_back" || !!S.stages.dedicated;   // the recognised parts come back only where there are any
  // another program's rules after its last refine (names and groups) come from window.GF_STAGE_POST[task] (complete.js, w3)
  const postDef = (task) => (window.GF_STAGE_POST && window.GF_STAGE_POST[task]) || { POST, GROUPS, ran };
  const postList = (S, g) => GROUPS[g].filter((k) => S.stages.post.some((p) => p.step === k && ran(S, p)));
  const ruleList = (S, g) => "<ul class=\"stp-rules\">" + postList(S, g).map((k) => `<li><b>${POST[k][0]}:</b> ${POST_TEXT[k] || POST[k][1] + "."}</li>`).join("") + "</ul>";
  const POST_TEXT = {
    panels: "two or more thin parts whose faces agree within 25° and lie within 0.04 of each other's mid-plane become one slab over the seen points they hold (a rectangle, or an ellipse when that fits the outline better); kept only if the IoU with the guess falls by at most 0.01.",
    raised: "columns of the footprint (0.02 wide) along one side whose flat seen top stands more than 0.04 above the parts there become one upright box per side (sofa and armchair arms the prune had dropped); kept if the IoU with the guess falls by at most 0.003, at most four.",
    thin: "every rod-like part (longest half-length at least 3 times the middle one) has its two short sides cut to the spread of the seen points it holds.",
    legs: "seen points whose 24 nearest neighbours lie on a line are linked into runs; a long thin run becomes one straight rod with flat ends. A near-vertical run goes from the floor (when its foot is near it) up into the part above; a run in another direction (stretchers, rails, the arms of a star base) goes from part to part. Thick square legs are found as stacks of small blobs in thin horizontal slices. Parts that stood for a leg are dropped.",
    feet: "2 to 6 small blobs of seen points that reach the floor under a body, spread over its footprint, become short rods up into the body; with three or more, the body's bottom is raised to the feet's top.",
    posts_under: "a part standing clear above what is below it, with a thin group of seen points in the gap, gets a vertical post through them.",
    straight: "rod-like parts left by the fit get their long axis straight, flat ends and a taper of at most 0.3.",
    pot_others: "beside a pot only the four largest other parts, and of those only the ones that hold at least 20 seen points (rods excepted).",
    board_others: "beside the boards only the six largest other parts.",
    mirror: "for each part, in order of size: halves of one slab meeting at the plane become one part across it; a part whose mirror image overlaps another part becomes, with it, a mirror pair (the one holding more seen points stays, the other becomes its image); a part whose image overlaps itself is made symmetric; any other part gets its mirror image added, unless the parts already cover half of that image, its core holds 8 or more seen points, more than a quarter of it lies where the camera saw empty space above, or more than a fifth lies outside the footprint seen from above.",
    rings_back: "the recognised parts are added again.",
    lens: "an upright part whose width is at least twice its height gets a flat-ended profile (so sofa backs and headboards are not ovals).",
    foot: "when the lowest few per cent of the height are wide and the points above them narrow (a stem on a plate), the parts there become one disc or one box over the foot.",
    clip: "each part is cut so that it stays within the box of the seen points grown by 0.03 (never below 0.3 of its length).",
    extend: "a rod is stretched along its axis into the first part within 0.35; across more than 0.04 only where seen points run along the way.",
    gaps: "a near-upright part standing under or over a bigger one is stretched vertically to meet it when the gap is below 0.12.",
    stack: "narrow upright pieces stacked one above the other become one round post through their seen points.",
    redundant: "a part (not a rod) whose seen points lie at least 80% on or in other parts, and whose own volume beyond them is less than 30% inside the guess, is dropped.",
    slab_taper: "a thin part tapered along one of its wide axes (a tent or a V) has that taper limited to 0.15; an upright thin panel's profile is made squarer.",
    free_rods: "a rod that touches no other part is stretched along its axis to the first part within 0.45, or dropped when shorter than 0.12.",
    islands: "a group of parts touching neither the main body nor the floor is joined to it when the gap is at most 0.15 and runs mostly up or down: its nearest part is stretched across.",
  };
  const PLANE_TEXT = (S) => S.frame && S.frame.plane
    ? `<p>On this object a mirror plane was found (violet): ${Math.round(100 * S.frame.plane.score)}% of the seen points away from it have a seen point at their mirror image.</p>`
    : "<p>On this object no mirror plane passed the tests; the frame is that of the smallest rectangle.</p>";
  const STEPS = [
    { key: "given", title: "The seen points", show: "given",
      text: (S, D) => `<p>The program gets <span data-fact="points_given">4,096</span> points that the camera saw of the
        object, and nothing else: no colours, no normals, no camera position, no name of the object. The sides the camera
        did not see have no points: in grey, the complete object's surface, which the program never gets.</p><p>The points
        are moved so that their mean is at the origin and scaled so that the largest coordinate is 0.5: lengths below are
        in these units.</p>`, ref: "write-up §2.2" },
    { key: "frame", title: "The object's own frame", show: "frame",
      text: (S) => `<p>The points are turned about the vertical so that the object's sides lie along the axes. First the
        program looks for a vertical <b>mirror plane</b>: the plane that maps the most seen points onto seen points
        (within 0.02; points within 0.04 of the plane do not count). It is used when at least 70% match and the plane
        lies near the middle of the seen points; its normal becomes the x axis. Otherwise the frame is that of the
        smallest rectangle around the points seen from above (of two near-equal ones, the one whose sides lie closer to
        the points). The points are scaled again so that the largest coordinate is 0.5; every later step works in this
        frame, and the parts are turned back at the end.</p>${PLANE_TEXT(S)}`, ref: "code: decompose.py _to_frame, mirror.py" },
    { key: "labels", title: "Guess the inside", show: "labels",
      text: (S) => ROUTE_TEXT[S.route](S) + countText(S), ref: "write-up §3.3–3.9; code: bulk.py" },
    { key: "dedicated", title: "Recognised shapes", show: "dedicated", when: (S) => S.stages.dedicated,
      text: (S) => DEDICATED_TEXT[S.dedicated], ref: "write-up §3.10; code: potwall.py" },
    { key: "greedy", title: "Boxes, one at a time", show: "greedy", anim: "greedy",
      text: (S) => `<p>100,000 random points of space are labelled by the guess. The program then adds boxes one at a
        time, each the box that most raises <b>IoU − 0.25 × overlap</b> against those labels (IoU: the shared volume out of
        the volume either covers; overlap: volume inside two or more boxes). Each box is found exactly on a grid, in the
        frame's axes or along the largest piece not yet covered, and its faces are then set on the samples.</p><p>Boxes are
        added while the gain is at least 0.003, at most 16; then each box is searched again given the others.
        ${S.stages.greedy.length} boxes here.${S.stages.second_search ? " (A second search that makes boxes pay more for outside space, for hollow shapes and open tables, did better and replaced the first.)" : ""}</p>`,
      ref: "write-up §3.11" },
    { key: "refine1", title: "Adjust all parts together", show: "refine1", anim: "refine1",
      text: () => `<p>All parts are now changed together, in 100 small steps of gradient ascent (Adam): moved, turned,
        resized, rounded (the two exponents run from box-like 0.1 to 1.9) and tapered along their upright axis (taper at
        most 0.3). What rises is a smooth version of the IoU against the labels, minus 0.05 × overlap, minus 5 × a term
        that pulls the surface of the union onto the seen points. A part within 10° of upright is first set exactly
        upright and then turns only about the vertical (standing rods excepted).</p><p>Shown: the program's own parts
        after every fifth step.</p>`, ref: "write-up §3.12; code: decompose.py snap_upright" },
    { key: "completed", title: "Parts for points no part reaches", show: "completed",
      text: (S) => {
        const add = S.stages.completed.length - S.stages.n_refined;
        return `<p>Seen points farther than 0.03 from every part's surface, and inside no part, are grouped; for the
          largest group a box, a cylinder and an ellipsoid along the group's axes are tried, and the best is added if it
          brings the parts' surface closer to the seen points (with a small weight on IoU). Up to four parts are added
          this way: missed legs, arms, thin ends.</p><p>${add ? `<b>${add === 1 ? "One part" : add + " parts"} added</b> here (dark).` : "On this object no group qualified: nothing is added."}</p>`;
      }, ref: "write-up §3.13" },
    { key: "pruned", title: "Remove parts that do not pay", show: "pruned", anim: "pruned",
      text: (S) => {
        const n = S.stages.completed.length, k = S.stages.keep.length;
        return `<p>Parts are removed one at a time, always the one whose removal raises <b>IoU − 0.035 × parts − 20 ×
          surface distance</b> most, while it rises. The surface distance is measured between the parts and the seen
          points only, so a part whose surface lies far from every seen point costs.</p><p>${n - k ? `<b>${n - k} of ${n}</b> parts removed here, in the order shown (red: the one just removed).` : "No part is removed here."}</p>`;
      }, ref: "write-up §3.14" },
    { key: "joined", title: "Join and replace parts", show: "joined", anim: "joined",
      text: (S) => `<p>The prune can only drop a part. Here two touching parts are <b>replaced by one box</b> over both
        when that does not lower the same score with a part priced 1.5 times higher; the box must lie at least 70% inside
        the guess and hold at least half of each of the two parts. Repeated while a join pays.</p><p>Then the whole
        object as <b>one part</b> is tried: a box over the inside guess, refined alone from three starting shapes (box,
        cushion, round). It replaces all parts when it scores better, unless more than 12% of the seen points lie more
        than 0.03 outside it.</p><p>${S.stages.n_merged > 0 ? `<b>${S.stages.n_merged === 1 ? "One join" : S.stages.n_merged + " joins"}</b> here.` : "No join here."} ${S.stages.one_part ? "<b>One part replaced all of them.</b>" : "One part did not do as well."}</p>`,
      ref: "code: merge.py merge, one_part" },
    { key: "refine2", title: "Adjust again", show: "refine2", anim: "refine2",
      text: (S) => `<p>${S.stages.refine2 ? "Because parts were added, removed or joined, all parts are adjusted together once more, 80 steps." : "No part was added, removed or joined, so there is no second adjustment."}</p>`,
      ref: "write-up §3.15" },
    { key: "post_a", title: "Panels, arms and rods", show: "post", anim: "post", group: "post_a",
      text: (S) => `<p>From here on, rules about the seen points change the parts directly, one after another (the
        picture plays them in order; dark: parts this rule changed or added).</p>` + ruleList(S, "post_a"),
      ref: "code: panels.py, raised.py, legs.py, decompose.py" },
    { key: "post_b", title: "Mirror symmetry", show: "post", anim: "post", group: "post_b",
      text: (S) => (S.frame && S.frame.plane ? `<p>Most furniture is mirror-symmetric, and the camera sees one side better than the other, so the parts often have one arm, or two of four legs. With the mirror plane of step 2 (violet):</p>`
        : "<p>No mirror plane was found on this object, so the parts are not mirrored.</p>") + ruleList(S, "post_b"),
      ref: "code: mirror.py symmetrize" },
    { key: "post_c", title: "Last fixes", show: "post", anim: "post", group: "post_c",
      text: (S) => "<p>Rules that tidy the parts and join what floats:</p>" + ruleList(S, "post_c"),
      ref: "code: decompose.py, foot.py, merge.py, freerods.py" },
    { key: "final", title: "The result", show: "final",
      text: (S) => `<p>The parts the program returned, the ones that were scored, drawn against the complete object's
        surface (grey), which the program never saw: grey that shows is surface no part reaches. Switch to
        <span class="sf">SuperFlex</span>'s parts for the same points below the picture.</p>` + measureTable(S), ref: "" },
  ];
  function measureTable(S) {
    const f = (col, nd) => { const k = `obj.apt.${S.id}.${col}.${nd}`; return `<span data-fact="${k}">${S.facts[k]}</span>`; };
    const row = (name, col, nd, hi) => `<tr><td>${name}</td><td class="ours">${f("ours_" + col, nd)}</td><td class="sf">${f("superflex_" + col, nd)}</td><td class="stp-better">${hi}</td></tr>`;
    return `<table class="stp-m"><tr><th>This object</th><th class="ours">ours</th><th class="sf">SuperFlex</th><th></th></tr>` +
      row("IoU", "iou", 3, "higher is better") + row("F-score", "fscore", 3, "higher is better") + row("parts", "parts", 0, "") + `</table><p class="stp-count">SuperFlex's IoU and F-score here are those of its own evaluation code; ours, of the scorer the program-writing rounds used, which gave the same IoU on the 40 of SuperFlex's results checked (<a href="#notes">Notes</a>).</p>`;
  }
  function countText(S) {
    const c = S.labels.counts, keys = Object.keys(c).filter((k) => c[k] > 0);
    return `<p class="stp-count">Of ${fmt(S.labels.of)} sample points spread over the box of the seen points, inside: ` +
      keys.map((k) => `<span style="color:${RULE_COLOUR[k]}">${fmt(c[k])} ${RULE_NAME[k].split(" (")[0]}</span>`).join(", ") + ".</p>";
  }

  // ---------------------------------------------------------------- data
  function b64(s, Type) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Type(u.buffer); }
  const cache = {};
  function loadStages(url, task) {
    return cache[url] || (cache[url] = fetch(url).then((r) => { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); }).then((S) => {
      const L = S.labels, q = b64(L.q, Int16Array), code = b64(L.code, Uint8Array), n = L.n;
      const xyz = new Float32Array(n * 3), rgb = new Uint8Array(n * 3);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) xyz[3 * i + k] = L.centre[k] + q[3 * i + k] / 32767 * L.half;
        const c = hexRGB(ruleOf(task, S.rules[code[i] & 127]).colour); rgb[3 * i] = c[0]; rgb[3 * i + 1] = c[1]; rgb[3 * i + 2] = c[2];
      }
      // the samples that the guess keeps, and those taken out again (drawn fainter)
      const keep = [], gone = [];
      for (let i = 0; i < n; i++) (code[i] >= 128 ? gone : keep).push(i);
      const pick = (idx) => { const a = new Float32Array(idx.length * 3), c = new Uint8Array(idx.length * 3); idx.forEach((i, j) => { for (let k = 0; k < 3; k++) { a[3 * j + k] = xyz[3 * i + k]; c[3 * j + k] = rgb[3 * i + k]; } }); return { xyz: a, colours: c }; };
      S._in = pick(keep); S._out = pick(gone); S._all = pick(keep.concat(gone));
      const g = hexRGB(RULE_COLOUR.zone); for (let i = 0; i < S._out.colours.length; i += 3) S._out.colours.set(g, i);
      return S;
    }));
  }

  // ---------------------------------------------------------------- the figure
  function wallParts(S, obj) {
    // each virtual wall: the half-space beyond a side of the seen points' rectangle (seen from above) stops rays.
    // Drawn as a thin see-through plane on its boundary, as wide and as high as the program's inside guess (plus 3 cm).
    const out = [], X = S._all.xyz, lo = S.floor_y;
    for (const w of S.walls || []) {
      if (!w.wall) continue;
      const dx = w.dir[0], dz = w.dir[1];
      let pmin = Infinity, pmax = -Infinity, top = -Infinity;
      for (let i = 0; i < X.length; i += 3) { const p = -dz * X[i] + dx * X[i + 2]; pmin = Math.min(pmin, p); pmax = Math.max(pmax, p); top = Math.max(top, X[i + 1]); }
      const pc = (pmin + pmax) / 2, half = (pmax - pmin) / 2 + 0.03, h = (top + 0.03 - lo) / 2;
      // local x = (dx, 0, dz), the wall's normal; local y = up; local z = (-dz, 0, dx), along the wall
      out.push([0.002, h, half, 0.1, 0.1, dx, 0, -dz, 0, 1, 0, dz, 0, dx, w.at * dx - pc * dz, lo + h, w.at * dz + pc * dx, 0, 0, 0, 0, 0, 0, 0, 0]);
    }
    return out;
  }

  function mount(fig) {
    const task = fig.dataset.task || "apt";
    const objects = (fig.dataset.objects || "").split(",").map((s) => { const [id, label, note] = s.split(":"); return { id, label, note }; });
    const el = (sel) => fig.querySelector(sel);
    const list = el(".stp-steps"), canvas = el(".stp-stage canvas"), legend = el(".stp-legend"), scrub = el(".stp-scrub"), range = el(".stp-scrub input"),
          play = el(".stp-play"), itLabel = el(".stp-it"), chips = el(".stp-objects"), toggles = el(".stp-toggles"), status = el(".stp-status");
    const cam = GF3D.camera({ yaw: 0.75, pitch: 0.38 });
    const view = GF3D.view(canvas, { camera: cam, method: null, given: true, floor: true, pointSize: 2.4 });
    const st = { S: null, obj: null, step: 0, frame: 0, timer: 0, surface: false, sf: false, steps: [], id: objects[0].id };

    objects.forEach((o, k) => {
      const b = document.createElement("button"); b.type = "button"; b.innerHTML = `<span>${o.label}</span><small>${o.note || ""}</small>`;
      b.setAttribute("aria-pressed", k === 0 ? "true" : "false"); b.onclick = () => choose(o.id); chips.appendChild(b);
    });
    toggles.querySelectorAll("button").forEach((b) => b.onclick = () => {
      const k = b.dataset.t; st[k] = !st[k]; b.setAttribute("aria-pressed", st[k] ? "true" : "false"); draw();
    });

    list.innerHTML = ((window.GF_STAGE_STEPS && window.GF_STAGE_STEPS[task]) || STEPS).filter((s) => !s.when).map((s, k) => `<li><button type="button" class="stp-h"><span class="stp-n">${k + 1}</span>${s.title}</button></li>`).join("");

    function choose(id) {
      st.id = id; stop();
      chips.querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-pressed", objects[k].id === id ? "true" : "false"));
      status.textContent = "loading…";
      Promise.all([loadStages(`stages/${task}/${id}.json`, task), GF3D.load(`obj/${task}/${id}.bin`)]).then(([S, obj]) => {
        if (st.id !== id) return;
        st.S = S; st.obj = obj; fig.record = {S, obj}; st.sf = false; toggles.querySelector('[data-t="sf"]').setAttribute('aria-pressed', 'false'); status.textContent = "";
        // look from the side opposite a virtual wall, so the wall stands behind the object
        const w = (S.walls || []).filter((x) => x.wall);
        const yaw = w.length ? Math.atan2(-w.reduce((a, x) => a + x.dir[0], 0), -w.reduce((a, x) => a + x.dir[1], 0)) + 0.55 : 0.75;
        cam.home = { yaw, pitch: 0.38, zoom: 1 }; cam.set(cam.home);
        st.steps = ((window.GF_STAGE_STEPS && window.GF_STAGE_STEPS[task]) || STEPS).filter((s) => !s.when || s.when(S));   // another program's steps: complete.js (i5)
        list.innerHTML = "";
        st.steps.forEach((s, k) => {
          const li = document.createElement("li"); li.dataset.key = s.key;
          li.innerHTML = `<button type="button" class="stp-h"><span class="stp-n">${k + 1}</span>${s.title}</button><div class="stp-body">${s.text(S, obj)}${s.ref ? `<div class="stp-ref">${s.ref}</div>` : ""}</div>`;
          li.querySelector(".stp-h").onclick = () => go(k, true);
          list.appendChild(li);
        });
        go(0, false);
        fig.dispatchEvent(new Event("record")); if (pending) { const f = pending; pending = null; f(); }
      }).catch((e) => { status.textContent = "could not load this object"; console.warn(e); });
    }

    
          fig.showStep = (index, frame) => {
            if (frame === 0) go(index, false);
            const n = frames(st.steps[index]);
            if (n) { st.frame = frame; range.value = frame; draw(); }
            return n;
          };
          function frames(s) {
      const T = st.S.stages;
      if (s.anim === "greedy") return T.greedy.length + 1;        // k boxes, k = 1..n, then the boxes after the re-swap
      if (s.anim === "refine1") return T.refine1.length;
      if (s.anim === "pruned") return T.prune_order ? T.prune_order.length + 1 : 0;   // one removal at a time
      if (s.anim === "refine2") return (T.refine2 ? T.refine2.length : 0) + 1;   // ... then the parts after it
      if (s.anim === "joined") return 3;                           // before, after the joins, after the one-part test
      if (s.anim === "post") return postFrames(s.group).length;
      return 0;
    }

    function go(k, user) {
      stop(); st.step = k; const s = st.steps[k];
      // the true surface is shown at the first and the last step (what was seen of the object; what the parts miss)
      st.surface = s.show === "given" || s.show === "final";
      toggles.querySelector('[data-t="surface"]').setAttribute("aria-pressed", st.surface ? "true" : "false");
      list.querySelectorAll(":scope > li").forEach((li, j) => li.classList.toggle("on", j === k));
      fig.dataset.step = k; fig.dataset.total = st.steps.length; const n = frames(s); scrub.hidden = !n;
      if (n) { range.max = n - 1; st.frame = user ? 0 : n - 1; range.value = st.frame; }
      draw();
      if (n && user) start();
    }

    function stop() { if (st.timer) { clearInterval(st.timer); st.timer = 0; } play.textContent = "Play"; }
    function start() {
      const s = st.steps[st.step], n = frames(s); if (!n) return;
      if (st.frame >= n - 1) st.frame = 0;
      play.textContent = "Pause";
      const dt = s.anim === "greedy" || s.anim === "pruned" ? 600 : 110;
      st.timer = setInterval(() => {
        st.frame++; range.value = st.frame; draw();
        if (st.frame >= n - 1) stop();
      }, dt);
    }
    play.onclick = () => (st.timer ? stop() : start());
    range.oninput = () => { stop(); st.frame = +range.value; draw(); };
    fig.addEventListener("keydown", (e) => {
      if (e.target.matches("select,input,button")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { if (st.step < st.steps.length - 1) go(st.step + 1, true); e.preventDefault(); }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") { if (st.step > 0) go(st.step - 1, true); e.preventDefault(); }
    });
    el(".stp-next").onclick = () => { if (st.step < st.steps.length - 1) go(st.step + 1, true); };
    el(".stp-prev").onclick = () => { if (st.step > 0) go(st.step - 1, true); };

    // another figure may open a step: window.dispatchEvent(new CustomEvent("gf:stage", {detail: {task: "apt", key: "greedy"}}))
    window.addEventListener("gf:stage", (e) => {
      const d = e.detail || {}; if (d.task !== task) return;
      fig.scrollIntoView({ behavior: "smooth", block: "start" });
      const open = () => { const k = st.steps.findIndex((s) => s.key === d.key); if (k >= 0) go(k, true); };
      const want = d.id && objects.some((o) => o.id === d.id) ? d.id : null;   // {id}: open the step on that object (i2's request)
      if (want && (want !== st.id || !st.S)) { pending = open; started = true; choose(want); }
      else if (st.S) open(); else { pending = open; if (!started) { started = true; choose(objects[0].id); } }
    });

    // the frames of a group of rules: the parts before the group, then after each of its rules that ran on this object
    function postFrames(g) {
      const D = postDef(task), G = D.GROUPS, T = st.S.stages, L = T.post, order = Object.keys(G).reduce((a, k) => a.concat(G[k]), []), start = order.indexOf(G[g][0]);
      const before = L.filter((p) => order.indexOf(p.step) < start);
      return [{ step: null, parts: before.length ? before[before.length - 1].parts : T.before_post }].concat(L.filter((p) => G[g].includes(p.step) && D.ran(st.S, p)));
    }
    const same = (a, b) => a.every((x, k) => Math.abs(x - b[k]) <= 2e-4);
    const changed = (P, Q) => P.map((p) => !Q.some((q) => same(p, q)));

    function planePart(S) {
      // the mirror plane n . x = d (object frame), drawn as a thin see-through sheet over the guess's extent
      const pl = S.frame && S.frame.plane; if (!pl) return null;
      const nx = pl.n[0], nz = pl.n[2], X = S._all.xyz, lo = S.floor_y;
      let pmin = Infinity, pmax = -Infinity, top = -Infinity;
      for (let i = 0; i < X.length; i += 3) { const p = -nz * X[i] + nx * X[i + 2]; pmin = Math.min(pmin, p); pmax = Math.max(pmax, p); top = Math.max(top, X[i + 1]); }
      const pc = (pmin + pmax) / 2, half = (pmax - pmin) / 2 + 0.03, h = (top + 0.03 - lo) / 2;
      return [0.002, h, half, 0.1, 0.1, nx, 0, -nz, 0, 1, 0, nz, 0, nx, pl.d * nx - pc * nz, lo + h, pl.d * nz + pc * nx, 0, 0, 0, 0, 0, 0, 0, 0];
    }

    function styled(parts, fn) { return { parts, partStyle: parts.map((p, k) => fn ? fn(k) : null) }; }

    function draw() {
      const S = st.S, obj = st.obj; if (!S) return;
      const s = st.steps[st.step], T = S.stages, f = st.frame, ded = T.dedicated || [];
      let parts = [], style = [], pts = [], givenAlpha = 1, it = "", leg = [];
      const blue = (k) => ({ colour: BLUES[k % BLUES.length] });
      const addParts = (P, fn) => { P.forEach((p, k) => { parts.push(p); style.push(fn ? fn(k) : blue(parts.length - 1)); }); };
      const dedStyle = () => ({ colour: "#5b6b7d" });
      switch (s.show) {
        case "given": break;
        case "frame": {
          const pp = planePart(S); if (pp) { parts.push(pp); style.push({ colour: PLANE, alpha: 0.25 }); leg = [[PLANE, "mirror plane"]]; }
          break;
        }
        case "labels":
          pts.push(Object.assign({ size: 2.0, alpha: 0.9 }, S._all)); givenAlpha = 0.25;
          for (const w of wallParts(S, obj)) { parts.push(w); style.push({ colour: "#c25b72", alpha: 0.2 }); }
          leg = Object.keys(S.labels.counts).filter((k) => S.labels.counts[k] > 0).map((k) => [ruleOf(task, k).colour, ruleOf(task, k).name]);
          if (wallParts(S, obj).length) leg.push(["#c25b72", "virtual wall"]);
          break;
        case "dedicated":
          pts.push(Object.assign({ size: 2.0, alpha: 0.85 }, S._in)); pts.push(Object.assign({ size: 1.8, alpha: 0.7 }, S._out)); givenAlpha = 0.3;
          addParts(ded, () => ({ colour: NEW, alpha: 0.55 }));   // see-through, so the guess taken out inside them shows
          leg = [[NEW, "recognised parts"], [RULE_COLOUR.zone, "inside guess taken out again"]];
          break;
        case "greedy": {
          const n = T.greedy.length, k = Math.min(f + 1, n);
          const P = f < n ? T.greedy.slice(0, k) : T.boxes;
          pts.push(Object.assign({ size: 1.6, alpha: 0.35 }, S._in)); givenAlpha = 0.25;
          addParts(P, (j) => (f < n && j === k - 1 ? { colour: NEW } : blue(j)));
          addParts(ded, () => ({ colour: "#5b6b7d", alpha: 0.35 }));
          it = f < n ? `box ${k} of ${n}` : T.second_search ? "the boxes the program goes on with" : "after searching each box again";
          leg = [[NEW, "the box just added"], [BLUES[0], "boxes so far"]];
          break;
        }
        case "refine1": {
          const F = T.refine1[f]; addParts(F.parts); addParts(ded, () => ({ colour: "#5b6b7d", alpha: 0.35 }));
          it = `step ${F.it} of 100`; givenAlpha = 0.8;
          break;
        }
        case "taper": {                                // (complete clouds, w3) the taper axis chosen per part: changed parts dark
          const TA = T.taper_axis, chg = new Set(TA.changed);
          addParts(TA.parts, (j) => (chg.has(j) ? { colour: NEW } : blue(j)));
          leg = chg.size ? [[NEW, "taper moved to another axis"]] : [];
          it = chg.size ? `${chg.size} of ${TA.parts.length} parts changed` : "no part changed";
          break;
        }
        case "completed": {
          const nr = T.n_refined; addParts(T.completed, (j) => (j >= nr ? { colour: NEW } : { colour: BLUES[j % BLUES.length], alpha: 0.45 }));
          addParts(ded, () => ({ colour: "#5b6b7d", alpha: 0.35 }));
          leg = T.completed.length > nr ? [[NEW, "added for seen points no part reached"]] : [];
          break;
        }
        case "pruned": {
          const order = T.prune_order || T.completed.map((_, j) => j).filter((j) => !T.keep.includes(j)), m = s.anim && T.prune_order ? f : order.length;
          const gone = new Set(order.slice(0, m)), last = T.prune_order && m > 0 ? order[m - 1] : -1;
          addParts(T.completed, (j) => (j === last ? { colour: "#b0475c", alpha: 0.55 } : gone.has(j) ? { colour: GHOST, alpha: 0.22 } : blue(j)));
          if (order.length) it = m ? `removed ${m} of ${order.length}` : `${T.completed.length} parts before the prune`;
          addParts(ded, () => ({ colour: "#5b6b7d", alpha: 0.35 }));
          leg = T.keep.length < T.completed.length ? (T.prune_order ? [["#b0475c", "removed just now"], [GHOST, "removed before"], [BLUES[0], "still in"]] : [[GHOST, "removed"], [BLUES[0], "kept"]]) : [];
          break;
        }
        case "joined": {
          const F3 = [T.pruned, T.merged, T.joined], P = F3[f], before = f ? F3[f - 1] : P, ch = changed(P, before);
          addParts(P, (j) => (f && ch[j] ? { colour: NEW } : blue(j))); addParts(ded, () => ({ colour: "#5b6b7d", alpha: 0.35 }));
          it = ["after the prune", T.n_merged > 0 ? `after ${T.n_merged === 1 ? "one join" : T.n_merged + " joins"}` : "no join", T.one_part ? "one part for the whole object" : "one part did not do as well"][f];
          leg = f && ch.some(Boolean) ? [[NEW, "new part"]] : [];
          break;
        }
        case "refine2": {
          const R2 = T.refine2 || [];
          if (f < R2.length) { addParts(R2[f].parts); it = `step ${R2[f].it} of 80`; }
          else { addParts(T.before_post); it = R2.length ? "after the second adjustment" : "no second adjustment"; }
          addParts(ded, () => ({ colour: "#5b6b7d", alpha: 0.35 }));
          break;
        }
        case "post": {
          const Fr = postFrames(s.group), cur = Fr[Math.min(f, Fr.length - 1)], prevP = f ? Fr[f - 1].parts : cur.parts, ch = changed(cur.parts, prevP);
          addParts(cur.parts, (j) => (f && ch[j] ? { colour: NEW } : blue(j)));
          if (task === "apt" && s.group === "post_b") { const pp = planePart(S); if (pp) { parts.push(pp); style.push({ colour: PLANE, alpha: 0.18 }); } }
          if (cur.step) { const n = ch.filter(Boolean).length, fewer = prevP.length - cur.parts.length; it = `${postDef(task).POST[cur.step][0]}: ${n || fewer > 0 ? [n ? `${n} part${n > 1 ? "s" : ""} new or changed` : "", fewer > 0 ? `${fewer} part${fewer > 1 ? "s" : ""} fewer` : ""].filter(Boolean).join(", ") : "no change here"}`; }
          else it = Fr.length > 1 ? "before these rules" : "none of these rules ran on this object";
          leg = [[NEW, "changed or added by this rule"]].concat(task === "apt" && s.group === "post_b" && planePart(S) ? [[PLANE, "mirror plane"]] : []);
          break;
        }
        case "final": addParts(st.sf ? obj.parts.superflex : T.final, st.sf ? (j) => ({ colour: ORANGES[j % ORANGES.length] }) : null); break;
      }
      itLabel.textContent = it;
      legend.innerHTML = leg.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("");
      toggles.querySelector('[data-t="sf"]').hidden = s.show !== "final";
      view.set({ object: obj, parts, partStyle: style, points: pts, givenAlpha, given: s.show !== "final", surface: st.surface ? (s.show === "given" ? 0.3 : 0.4) : false, surfaceColour: "#b9bec6" });
    }

    let started = false, pending = null;
    return () => { if (!started) { started = true; choose(objects[0].id); } };
  }

  function init() {
    if (!window.GF3D) return;
    document.querySelectorAll("figure.stp").forEach((fig) => {
      const start = mount(fig);                       // the controls at once; the data when the figure comes near
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: "600px" });
      io.observe(fig);
    });
  }
  // after every deferred script has run (complete.js defines another program's steps)
  // loaded on approach by index.html (after every deferred script, so complete.js's steps are defined); then replay
  // a gf:stage event that came before the code
  function start() {
    init(); window.GFStagesReady = true;
    const d = window.GFStagePending; window.GFStagePending = null;
    if (d) window.dispatchEvent(new CustomEvent("gf:stage", { detail: d }));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
