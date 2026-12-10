/* La Perfu — maqueta "La mesa" v3: mesa giratoria 3D con los frascos; la cámara se acerca al elegido. IIFE, sin módulos. */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clp = function (n) { return "$" + Math.round(n).toLocaleString("es-CL"); };
  var pad2 = function (n) { return (n < 10 ? "0" : "") + n; };
  var TAU = Math.PI * 2;
  function safe(fn, name) { try { fn(); } catch (e) { console.warn("[laperfu] " + name, e); } }

  var P = (window.__BRAND__ || {}).products || {};
  var mq = window.matchMedia("(max-width: 760px)");
  var stage, scene, rig, table, tableLight, items = [], vis = [];
  var mode = "overview";       // overview | focus
  var cur = null;              // item shown in focus mode
  var front = null;            // item currently at the front of the table
  var size = "100 ml";
  var world = "arabes";        // mundo de la mesa: arabes | marcas | regalos
  var chip = "all";            // filtro dentro del mundo
  var WORLDS = {
    arabes:  { eyebrow: "Perfumería árabe · Providencia", title: "Perfumes árabes<br>originales." },
    marcas:  { eyebrow: "Marcas de diseñador", title: "Perfumes de marca<br>originales." },
    formatos: { eyebrow: "Formatos de 30, 50 y 200 ml", title: "Minis y<br>desodorantes." },
    regalos: { eyebrow: "Elige por presupuesto", title: "Regalos<br>de Navidad." }
  };

  // table state
  var G = { n: 1, step: 1, th: 0, R: 600, W: 260, H: 420, floor: 500, eye: 0, persp: 1600 };
  var tween = null, vel = 0, dragging = false, auto = true, idleTimer = null, intro = 0, introT0 = 0;
  // The stone disc is drawn no larger than this (CSS px) and scaled up with transform.
  // With 37+ bottles the real disc is over 5.000 px wide and the browser started dropping parts of the bottles.
  var TMAX = Math.round(4096 / Math.min(window.devicePixelRatio || 1, 3)), tdCss = 1600;
  function discSize(D) { tdCss = Math.min(D, TMAX); rig.style.setProperty("--td", tdCss.toFixed(1) + "px"); }

  function ease(p) { return p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function wrapPi(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }

  /* ================= Geometry ================= */
  function geomFor(n) {
    var h = stage.clientHeight, mob = mq.matches, step = TAU / n;
    var H = mob ? Math.min(h * 0.36, 300) : Math.max(250, Math.min(h * 0.46, 470));
    var W = H * 0.6;
    var R = Math.max(W * (mob ? 1.45 : 1.65) / step, W * 1.3);
    var persp = mob ? 1100 : 1700;
    // camera height: above the bottles, looking down at the table
    var eyeK = mob ? 1.4 : 1.5, sBack = persp / (persp + 2 * R);
    var floor = (mob ? 76 : 84) + eyeK * H - (eyeK - 1) * H * sBack;
    return { n: n, step: step, H: H, W: W, R: R, persp: persp, floor: floor, eye: floor - eyeK * H };
  }
  function layout() {
    if (morph) endMorph();
    vis = items.filter(function (it) { return !it.classList.contains("is-off"); });
    if (!vis.length) vis = items.slice();
    applyGeom(geomFor(vis.length));
    setCamera();
  }
  function applyGeom(g) {
    var w = stage.clientWidth, mob = mq.matches;
    G.n = g.n; G.step = g.step; G.H = g.H; G.W = g.W; G.R = g.R; G.persp = g.persp; G.floor = g.floor; G.eye = g.eye;

    scene.style.perspective = G.persp + "px";
    scene.style.perspectiveOrigin = (w / 2) + "px " + G.eye + "px";
    stage.style.setProperty("--floor", G.floor + "px");
    rig.style.setProperty("--iw", G.W + "px");
    rig.style.setProperty("--ih", G.H + "px");
    var D = 2 * G.R + 2.2 * G.W;
    discSize(D); G.ts = D / tdCss;
    rig.style.setProperty("--tl", ((D / 2 + G.R) / D * 100) + "%");
    tableLight.style.transform = "translate3d(0,0.5px," + (-G.R) + "px) rotateX(90deg) scale(" + G.ts.toFixed(4) + ")";

    // caption sits just under the front edge of the table
    var zf = D / 2 - G.R; // front edge of the disc (world z)
    var capY = G.eye + (G.floor - G.eye) * G.persp / (G.persp - zf);
    // en celular, con mesas grandes el borde baja y el botón se montaba sobre el título: tope fijo sobre el texto
    stage.style.setProperty("--cap", Math.round(mob ? Math.min(capY + 10, stage.clientHeight - 270) : capY + 18) + "px");
  }

  // camera = the rig is moved toward the viewer (dolly) and up/down
  function setCamera() {
    var h = stage.clientHeight, mob = mq.matches;
    if (mode !== "focus") { rig.style.transform = "translate3d(0,0,0)"; return; }
    var Hs = mob ? Math.min(h * 0.44, h - 330 - 110) : Math.min(h * 0.64, 620);
    var s = Hs / G.H;
    var dz = G.persp * (1 - 1 / s);
    var yb = mob ? h - 330 - 8 : h * 0.5 + Hs / 2 + 6;           // where the bottle base should land on screen
    var fy = G.eye + (yb - G.eye) / s - G.floor;
    rig.style.transform = "translate3d(0," + fy.toFixed(1) + "px," + dz.toFixed(1) + "px)";
  }

  /* ================= Render loop ================= */
  function render() {
    var k, it, a, x, z, d, b;
    for (k = 0; k < vis.length; k++) {
      it = vis[k];
      a = k * G.step - G.th;
      x = G.R * Math.sin(a);
      z = G.R * Math.cos(a) - G.R;
      d = (Math.cos(a) + 1) / 2;
      b = (0.12 + 0.88 * Math.pow(d, 2.2)) * (0.15 + 0.85 * intro);
      var op = 1;
      if (mode === "focus" && it !== cur) { b *= 0.55; op = Math.max(0, Math.min(1, (d - 0.62) / 0.2)); }
      it.style.opacity = it.classList.contains("is-off") ? "" : op.toFixed(2);
      it.style.transform = "translate3d(" + (x - G.W / 2).toFixed(1) + "px," + (-G.H).toFixed(1) + "px," + z.toFixed(1) + "px)";
      it.style.filter = "brightness(" + b.toFixed(3) + ")";
    }
    table.style.transform = "translate3d(0,1px," + (-G.R) + "px) rotateX(90deg) rotateZ(" + G.th.toFixed(4) + "rad) scale(" + (G.ts || 1).toFixed(4) + ")";
  }

  function frontItem() {
    var k = Math.round(G.th / G.step) % G.n; if (k < 0) k += G.n;
    return vis[k];
  }

  var lastT = 0;
  function tick(t) {
    var dt = Math.min(48, t - (lastT || t)); lastT = t;
    if (intro < 1) intro = Math.min(1, (t - introT0) / 1600);
    if (morph) { morphFrame(t); requestAnimationFrame(tick); return; }
    if (tween) {
      var p = Math.min(1, (t - tween.t0) / tween.dur);
      G.th = tween.from + (tween.to - tween.from) * ease(p);
      if (p >= 1) { tween = null; }
    } else if (dragging) {
      /* position set by pointer */
    } else if (Math.abs(vel) > 0.00003) {
      G.th += vel * dt; vel *= Math.pow(0.93, dt / 16);
      if (Math.abs(vel) <= 0.00003) { vel = 0; snap(); }
    } else if (auto && mode === "overview" && !document.hidden) {
      G.th += (G.step / 5200) * dt;    // one bottle every ~5 s
    }
    render();
    var f = mode === "focus" ? cur : frontItem();
    if (f !== front) setFront(f);
    requestAnimationFrame(tick);
  }

  function rotateTo(target, dur) { tween = { from: G.th, to: target, t0: performance.now(), dur: dur || 900 }; vel = 0; }
  function targetFor(it) {
    var base = tween ? tween.to : G.th;
    return base + wrapPi(vis.indexOf(it) * G.step - base);
  }
  function snap() { rotateTo(Math.round(G.th / G.step) * G.step, 650); }
  function pauseAuto(ms) {
    auto = false; clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { auto = true; }, ms || 6000);
  }

  /* ================= Front caption ================= */
  var capTimer;
  function setFront(it) {
    front = it;
    items.forEach(function (x) { x.classList.toggle("is-front", x === it); });
    if (!it) return;
    var p = P[it.getAttribute("data-id")] || {};
    var cap = $("[data-cap]");
    cap.classList.add("is-changing");
    clearTimeout(capTimer);
    capTimer = setTimeout(function () {
      $("[data-cap-brand]").textContent = p.brand || "";
      $("[data-cap-name]").textContent = p.name || "";
      $("[data-cap-count]").textContent = pad2(vis.indexOf(it) + 1) + " / " + pad2(vis.length);
      cap.classList.remove("is-changing");
    }, 160);
  }

  /* ================= Focus (product view) ================= */
  function stockText(p) {
    if (!p.inv) return "";
    if (p.stock === 0) return "Agotado";
    if (p.stock === 1) return "Última unidad";
    if (p.stock <= 3) return "Quedan " + p.stock;
    return "En stock";
  }
  function fill() {
    var p = P[cur.getAttribute("data-id")];
    if (!p) return;
    if (viewItem && viewItem !== cur) resetView();
    $("[data-fx-brand]").textContent = p.brand + (p.gender ? " · " + p.gender : "");
    var nm = $("[data-fx-name]"); nm.textContent = p.name; nm.classList.toggle("is-long", p.name.length > 16);
    $("[data-fx-format]").textContent = p.inv ? p.size : "";
    $(".fx-info").classList.toggle("is-set", p.size === "Set de regalo");
    $("[data-fx-insp]").textContent = p.insp ? "Inspirado en " + p.insp : "";
    $("[data-fx-badge]").textContent = p.badge || "";
    var ul = $("[data-fx-tags]"); ul.innerHTML = "";
    (p.tags || []).forEach(function (t) { var li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
    $("[data-fx-pricenote]").textContent = p.inv ? "" : p.real ? "Precio publicado por La Perfu" : "Precio de ejemplo";
    var st = $("[data-fx-stock]"); st.textContent = stockText(p); st.classList.toggle("is-last", !!p.inv && p.stock > 0 && p.stock <= 3); st.classList.toggle("is-out", !!p.inv && p.stock === 0);
    var add = $("[data-fx-add]"); add.disabled = !!p.inv && p.stock === 0; add.textContent = add.disabled ? "Agotado" : "Agregar al carro";
    $(".fx-sizes").hidden = !!p.inv;
    $("[data-fx-count]").textContent = pad2(vis.indexOf(cur) + 1) + " / " + pad2(vis.length);
    setSize("100 ml");
    buildViews(p);
  }
  function setSize(s) {
    size = s;
    $$(".size").forEach(function (b) {
      var on = b.getAttribute("data-size") === s;
      b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var p = cur && P[cur.getAttribute("data-id")];
    if (p) $("[data-fx-price]").textContent = clp(!p.inv && s === "Tester" ? p.price * 0.85 : p.price);
  }

  /* Vistas del producto: el frasco y con su caja (en los sets: el estuche y su contenido) */
  var viewItem = null;
  function buildViews(p) {
    var box = $("[data-fx-views]"); box.innerHTML = "";
    var isSet = p.size === "Set de regalo";
    var list = [{ k: "frasco", label: isSet ? "Estuche" : "Frasco", src: p.img }];
    if (p.box) list.push({ k: "caja", label: isSet ? "Contenido" : "Con caja", src: p.box });
    if (list.length < 2) return;
    list.forEach(function (v, i) {
      var b = document.createElement("button"); b.type = "button"; b.className = "fx-view" + (i === 0 ? " is-active" : ""); b.setAttribute("data-view", v.k);
      var th = document.createElement("span"); th.className = "fx-view__th";
      var im = document.createElement("img"); im.src = v.src; im.alt = ""; th.appendChild(im);
      var lb = document.createElement("span"); lb.textContent = v.label;
      b.appendChild(th); b.appendChild(lb);
      b.addEventListener("click", function () { setView(v.k); });
      box.appendChild(b);
    });
  }
  function setView(k) {
    if (!cur) return;
    var p = P[cur.getAttribute("data-id")], im = $("img", cur);
    if (!p) return;
    viewItem = cur;
    $$(".fx-view").forEach(function (b) { b.classList.toggle("is-active", b.getAttribute("data-view") === k); });
    var box = k === "caja";
    im.src = box ? p.box : p.img;
    cur.classList.toggle("is-box", box);
    cur.style.setProperty("--h", box ? (p.boxH || 0.92) : cur._h);
  }
  function resetView() {
    var it = viewItem; viewItem = null;
    if (!it) return;
    var p = P[it.getAttribute("data-id")];
    if (p) $("img", it).src = p.img;
    it.classList.remove("is-box");
    it.style.setProperty("--h", it._h);
  }
  function openFocus(it) {
    if (!it) return;
    if (morph) endMorph();
    if (it.classList.contains("is-off") || vis.indexOf(it) < 0) showOnTable(it);   // the bottle must be on the table
    cur = it; mode = "focus"; auto = false; clearTimeout(idleTimer);
    stage.classList.add("is-focus");
    fill();
    rotateTo(targetFor(it), 1100);
    setCamera();
  }
  function closeFocus() {
    mode = "overview"; cur = null;
    resetView();
    stage.classList.remove("is-focus");
    setCamera();
    pauseAuto(3000);
  }
  function step(dir) {
    if (morph) endMorph();
    if (mode === "focus") {
      var k = (vis.indexOf(cur) + dir + vis.length) % vis.length;
      cur = vis[k]; fill();
      var base = tween ? tween.to : G.th;
      rotateTo(base + wrapPi(k * G.step - base), 900);
    } else {
      pauseAuto();
      var b2 = tween ? tween.to : Math.round(G.th / G.step) * G.step;
      rotateTo(b2 + dir * G.step, 750);
    }
  }

  /* ================= Init ================= */
  function initTable() {
    stage = $("[data-stage]"); scene = $("[data-scene]"); rig = $("[data-rig]");
    table = $("[data-table]"); tableLight = $("[data-table-light]");
    items = $$(".item", rig);
    if (!stage || !rig || !items.length) return;

    stage.classList.add("is-3d");
    // Regla de la tienda: lo que no tiene stock no se muestra. Precio y stock salen del inventario.
    items.forEach(function (b) {
      var p = P[b.getAttribute("data-id")];
      if (!p || !p.inv) return;
      if (p.stock === 0) { b.remove(); return; }
      b.setAttribute("data-price", p.price);
      var w = worldsOf(b);
      if (w.indexOf("regalos") < 0 && w.indexOf("formatos") < 0) b.setAttribute("data-world", w.concat("regalos").join(" "));
    });
    items = $$(".item", rig);
    // Inspiraciones: fuera las tarjetas de perfumes agotados; si queda menos de dos, se oculta la sección
    $$(".duo__card[data-open]").forEach(function (card) {
      var p = P[card.getAttribute("data-open")];
      if (p && p.inv && p.stock === 0) { var li = card.closest("li") || card; li.remove(); }
    });
    if ($$(".duo__card").length < 2) {
      var sec = $("#inspiraciones"); if (sec) sec.hidden = true;
      $$("a[href=\"#inspiraciones\"]").forEach(function (a) { a.hidden = true; });
    }
    items.forEach(function (b) { b._h = b.style.getPropertyValue("--h") || "1"; b.classList.toggle("is-off", isOut(chip, b)); });
    // parte con Yara al frente (el árabe con más stock)
    layout();
    var start = Math.max(0, vis.findIndex(function (x) { return x.getAttribute("data-id") === "yara"; }));
    G.th = (start - 3) * G.step;
    introT0 = performance.now();
    rotateTo(start * G.step, 2600);
    pauseAuto(5000);
    requestAnimationFrame(tick);

    // the stage must never scroll internally (focus/scrollIntoView would misalign the camera)
    stage.addEventListener("scroll", function () { stage.scrollLeft = 0; stage.scrollTop = 0; });

    // clicks on bottles
    var moved = false;
    rig.addEventListener("click", function (e) {
      var it = e.target.closest(".item"); if (!it || moved) return;
      if (it.classList.contains("is-off")) return;
      if (mode === "focus") { if (it !== cur) { cur = it; fill(); rotateTo(targetFor(it), 900); } return; }
      openFocus(it);
    });
    $("[data-cap-go]").addEventListener("click", function () { if (front) openFocus(front); });

    $("[data-fx-back]").addEventListener("click", closeFocus);
    $("[data-fx-prev]").addEventListener("click", function () { step(-1); });
    $("[data-fx-next]").addEventListener("click", function () { step(1); });
    $$(".size").forEach(function (b) { b.addEventListener("click", function () { setSize(b.getAttribute("data-size")); }); });
    $("[data-fx-add]").addEventListener("click", function () {
      if (!cur) return;
      var id = cur.getAttribute("data-id"), p = P[id] || {};
      addToCart(id, p.inv ? p.size : size);
    });

    document.addEventListener("keydown", function (e) {
      if (!$("[data-cart]").hidden) return;
      var r = stage.getBoundingClientRect();
      if (r.bottom < 80) return;                       // only while the table is on screen
      if (e.key === "ArrowRight") { step(1); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
      else if (e.key === "Escape" && mode === "focus") closeFocus();
    });

    // drag to spin (mouse and touch). Vertical swipes still scroll the page (touch-action: pan-y).
    var sx = 0, sy = 0, lx = 0, lt = 0, down = false;
    stage.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest(".overview-ui, .fx-buy, .fx-info, .fx-nav, .fx-back, .fx-views, .front-cap, .worlds")) return;
      down = true; moved = false; sx = lx = e.clientX; sy = e.clientY; lt = performance.now();
    });
    window.addEventListener("pointermove", function (e) {
      if (!down) return;
      var dx = e.clientX - lx;
      if (!moved && Math.abs(e.clientX - sx) > 6 && Math.abs(e.clientX - sx) > Math.abs(e.clientY - sy)) {
        moved = true;
        if (mode === "overview" && !morph) { dragging = true; tween = null; vel = 0; pauseAuto(); }
      }
      if (dragging) {
        var now = performance.now(), d = -dx / (G.R * 0.95);
        G.th += d; vel = d / Math.max(8, now - lt); lt = now;
      }
      lx = e.clientX;
    });
    window.addEventListener("pointerup", function (e) {
      if (!down) return; down = false;
      if (mode === "focus" && moved) { var tdx = e.clientX - sx; if (Math.abs(tdx) > 40) step(tdx < 0 ? 1 : -1); }
      if (dragging) { dragging = false; if (Math.abs(vel) < 0.00003) snap(); pauseAuto(); }
      setTimeout(function () { moved = false; }, 0);
    });

    window.addEventListener("scroll", function () {
      if (mode === "focus" && stage.getBoundingClientRect().bottom < stage.clientHeight * 0.55) closeFocus();
    }, { passive: true });

    var t;
    window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(layout, 80); });
    if (mq.addEventListener) mq.addEventListener("change", layout);

    // links from other sections ("Ver" in Inspiraciones)
    $$("[data-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var it = items.filter(function (x) { return x.getAttribute("data-id") === btn.getAttribute("data-open"); })[0];
        if (!it) return;
        var t0 = performance.now();
        window.scrollTo({ top: 0, behavior: "smooth" });
        (function wait() {
          if (window.scrollY < 4 || performance.now() - t0 > 1500) { window.scrollTo(0, 0); openFocus(it); }
          else requestAnimationFrame(wait);
        })();
      });
    });
  }

  /* ================= Filters ================= */
  function worldsOf(b) { return (b.getAttribute("data-world") || "arabes").split(" "); }
  function isOut(f, b) {
    if (worldsOf(b).indexOf(world) < 0) return true;
    if (f.indexOf("g:") === 0) return b.getAttribute("data-gender") !== f.slice(2) && b.getAttribute("data-gender") !== "Unisex";
    if (f.indexOf("t:") === 0) return (" " + b.getAttribute("data-tags") + " ").indexOf(" " + f.slice(2) + " ") < 0;
    if (f === "n:1") return b.getAttribute("data-new") !== "1";
    if (f.indexOf("k:") === 0) return b.getAttribute("data-kind") !== f.slice(2);
    if (f === "s:1") return b.getAttribute("data-set") !== "1";
    if (f.indexOf("p:") === 0) { var r = f.slice(2).split("-"), pr = +b.getAttribute("data-price"); return !(pr > +r[0] && pr <= +r[1]); }
    return false;
  }
  function markChip(f) {
    chip = f;
    var box = $(".filters"); if (box) box.setAttribute("data-world", world);
    $$(".filters .chip").forEach(function (x) {
      x.classList.toggle("is-active", x.getAttribute("data-filter") === f);
      x.hidden = (" " + (x.getAttribute("data-for") || "") + " ").indexOf(" " + world + " ") < 0;
    });
    $$(".world").forEach(function (x) {
      var on = x.getAttribute("data-world") === world;
      x.classList.toggle("is-active", on); x.setAttribute("aria-selected", on ? "true" : "false");
    });
    $$("[data-world-link]").forEach(function (x) { x.classList.toggle("is-active", x.getAttribute("data-world-link") === world); });
    stage.setAttribute("data-world", world);
    var w = WORLDS[world];
    if (w) {
      var eb = $("[data-ov-eyebrow]"), tt = $("[data-ov-title]");
      if (eb) eb.textContent = w.eyebrow;
      if (tt && tt.getAttribute("data-w") !== world) { tt.innerHTML = w.title; tt.setAttribute("data-w", world); }
    }
  }
  function inWorld() { return items.filter(function (b) { return worldsOf(b).indexOf(world) >= 0; }); }
  function applyFilter(f) {
    if (morph) endMorph();
    markChip(f);
    items.forEach(function (b) { b.classList.toggle("is-off", isOut(f, b)); });
    if (!items.some(function (b) { return !b.classList.contains("is-off"); })) inWorld().forEach(function (b) { b.classList.remove("is-off"); });
    var keep = front && !front.classList.contains("is-off") ? front : null;
    layout();
    tween = null; vel = 0;
    G.th = keep ? vis.indexOf(keep) * G.step : 0;
    front = null;
    render();
  }
  function showOnTable(it) {
    var w = worldsOf(it);
    if (w.indexOf(world) < 0) world = w[0];
    applyFilter("all");
  }
  function setWorld(w) {
    if (!WORLDS[w]) return;
    if (mode === "focus") closeFocus();
    if (w === world && chip === "all" && !morph) return;
    world = w;
    morphTo("all");
  }
  function clearFilters() { applyFilter("all"); }
  /* Filter change as one continuous move: bottles that leave sink into the table,
     the ones that stay slide to their new places while the table resizes, new ones rise. */
  var morph = null;
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function morphTo(f) {
    if (morph) endMorph();
    markChip(f);
    var g0 = { n: G.n, step: G.step, H: G.H, W: G.W, R: G.R, persp: G.persp, floor: G.floor, eye: G.eye };
    var th0 = G.th;
    items.forEach(function (it) { it._a0 = null; it._a1 = null; });
    vis.forEach(function (it, k) { it._a0 = wrapPi(k * g0.step - th0); });
    var next = items.filter(function (b) { return !isOut(f, b); });
    if (!next.length) next = inWorld();
    var g1 = geomFor(next.length);
    // keep the bottle nearest the front where it is, so the eye has an anchor
    var anchor = null, best = 99;
    next.forEach(function (it) { if (it._a0 !== null && Math.abs(it._a0) < best) { best = Math.abs(it._a0); anchor = it; } });
    var th1 = anchor ? next.indexOf(anchor) * g1.step : 0;
    th1 = th0 + wrapPi(th1 - th0);
    next.forEach(function (it, k) { it._a1 = wrapPi(k * g1.step - th1); });
    var list = items.filter(function (it) { return it._a0 !== null || it._a1 !== null; });
    var order = 0;
    list.forEach(function (it) {
      it._p0 = it._a0 === null ? 0 : 1;
      it._p1 = it._a1 === null ? 0 : 1;
      if (it._a0 === null) it._a0 = it._a1;            // enters in place
      if (it._a1 === null) it._a1 = it._a0;            // leaves in place
      it._a1 = it._a0 + wrapPi(it._a1 - it._a0);       // shortest way round
      it._dl = it._p0 === 0 ? Math.min(0.14, (order++) * 0.025) : 0;   // light stagger for arrivals
      it.classList.remove("is-off");
    });
    vis = next;
    tween = null; vel = 0; dragging = false;
    rig.classList.add("is-morph");
    var D0 = 2 * g0.R + 2.2 * g0.W, D1 = 2 * g1.R + 2.2 * g1.W, Dmax = Math.max(D0, D1);
    discSize(Dmax);                                                   // one repaint now instead of one per frame
    rig.style.setProperty("--tl", ((0.5 + g1.R / D1) * 100) + "%");
    morph = { t0: performance.now(), dur: mq.matches ? 650 : 750, list: list, g0: g0, g1: g1, th0: th0, th1: th1, Dmax: Dmax, w: stage.clientWidth, front: anchor || next[0], capped: false };
    morphFrame(morph.t0);                         // first frame right away: size and scale change together
    pauseAuto(4500);
  }
  function morphFrame(t) {
    var m = morph, p = clamp01((t - m.t0) / m.dur), e = 0.5 - 0.5 * Math.cos(Math.PI * p), g = {}, key;   // gentle sine ease
    for (key in m.g0) g[key] = m.g0[key] + (m.g1[key] - m.g0[key]) * e;
    G.R = g.R; G.floor = g.floor; G.eye = g.eye;
    var ts = (2 * g.R + 2.2 * g.W) / tdCss;
    scene.style.perspectiveOrigin = (m.w / 2) + "px " + g.eye.toFixed(1) + "px";
    rig.style.transform = "translate3d(0," + (g.floor - m.g0.floor).toFixed(1) + "px,0)";
    tableLight.style.transform = "translate3d(0,0.5px," + (-g.R).toFixed(1) + "px) rotateX(90deg) scale(" + ts.toFixed(4) + ")";
    G.th = m.th0 + (m.th1 - m.th0) * e;
    m.list.forEach(function (it) {
      var a = it._a0 + (it._a1 - it._a0) * e, pres = 1;
      if (it._p0 && !it._p1) pres = 1 - ease(clamp01(p / 0.6));                      // leaving
      else if (!it._p0 && it._p1) pres = ease(clamp01((p - 0.08 - it._dl) / 0.55));  // arriving, overlapping so the table never looks empty
      var x = g.R * Math.sin(a), z = g.R * Math.cos(a) - g.R, d = (Math.cos(a) + 1) / 2;
      var b = (0.12 + 0.88 * Math.pow(d, 2.2)) * (0.15 + 0.85 * intro) * (0.35 + 0.65 * pres);
      var sink = (1 - pres) * g.H * 0.16, sc = 0.84 + 0.16 * pres;
      it.style.opacity = pres.toFixed(3);
      it.style.transform = "translate3d(" + (x - g.W / 2).toFixed(1) + "px," + (-g.H + sink).toFixed(1) + "px," + z.toFixed(1) + "px) scale(" + sc.toFixed(3) + ")";
      it.style.filter = "brightness(" + b.toFixed(3) + ")";
    });
    table.style.transform = "translate3d(0,1px," + (-g.R).toFixed(1) + "px) rotateX(90deg) rotateZ(" + G.th.toFixed(4) + "rad) scale(" + ts.toFixed(4) + ")";
    if (!m.capped && p >= 0.45) { m.capped = true; setFront(m.front); }      // caption changes once the new front is arriving
    if (p >= 1) endMorph();
  }
  function endMorph() {
    var m = morph; if (!m) return;
    morph = null;
    items.forEach(function (b) { b.classList.toggle("is-off", vis.indexOf(b) < 0); });
    applyGeom(m.g1);
    G.th = m.th1;
    if (!m.capped) setFront(m.front);
    rig.style.transform = "translate3d(0,0,0)";
    render();
    void getComputedStyle(rig).transform;      // commit before the camera transition is re-enabled
    rig.classList.remove("is-morph");
  }
  function initFilters() {
    $$(".filters .chip").forEach(function (c) {
      c.addEventListener("click", function () {
        if (c.classList.contains("is-active") && !morph) return;
        morphTo(c.getAttribute("data-filter"));
      });
    });
    $$(".world").forEach(function (b) { b.addEventListener("click", function () { setWorld(b.getAttribute("data-world")); }); });
    // el menú de arriba también cambia de mundo
    $$("[data-world-link]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var w = a.getAttribute("data-world-link"), t0 = performance.now();
        window.scrollTo({ top: 0, behavior: "smooth" });
        (function wait() {
          if (window.scrollY < 4 || performance.now() - t0 > 1500) setWorld(w);
          else requestAnimationFrame(wait);
        })();
      });
    });
    markChip("all");
  }

  /* ================= Inspiraciones: inclinación 3D ================= */
  function initDuos() {
    var cards = $$(".duo__card");
    cards.forEach(function (c) {
      c.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        var r = c.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        c.style.setProperty("--ry", (px * 16).toFixed(2) + "deg");
        c.style.setProperty("--rx", (-py * 8).toFixed(2) + "deg");
      });
      c.addEventListener("pointerleave", function () { c.style.setProperty("--ry", "0deg"); c.style.setProperty("--rx", "0deg"); });
    });
    // celular / sin mouse: las escenas giran levemente según su posición en el carrusel
    var list = $("[data-duos]");
    if (!list) return;
    var onScroll = function () {
      if (!mq.matches) return;
      var mid = window.innerWidth / 2;
      cards.forEach(function (c) {
        var r = c.getBoundingClientRect();
        var off = Math.max(-1, Math.min(1, (r.left + r.width / 2 - mid) / r.width));
        c.style.setProperty("--ry", (-off * 14).toFixed(2) + "deg");
      });
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ================= Header ================= */
  function initHeader() {
    var h = $(".site-header");
    var on = function () { h.classList.toggle("is-solid", window.scrollY > window.innerHeight - 90); };
    on(); window.addEventListener("scroll", on, { passive: true });
  }

  /* ================= Cart ================= */
  var cart = [];
  function addToCart(id, sz) {
    var p = P[id]; if (!p) return;
    var price = sz === "Tester" ? p.price * 0.85 : p.price;
    var line = cart.filter(function (l) { return l.id === id && l.size === sz; })[0];
    if (p.inv && p.stock === 0) { toast("Este perfume está agotado"); return; }
    if (p.stock && line && line.qty >= p.stock) { toast(p.stock === 1 ? "Es la última unidad y ya está en tu carro" : "Solo quedan " + p.stock + " y ya están en tu carro"); return; }
    if (line) line.qty++; else cart.push({ id: id, size: sz, qty: 1, price: price });
    renderCart();
    toast(p.name + " · agregado al carro");
  }
  function renderCart() {
    var list = $("[data-cart-items]"); list.innerHTML = "";
    var count = 0, total = 0;
    cart.forEach(function (l) {
      var p = P[l.id]; count += l.qty; total += l.price * l.qty;
      var li = document.createElement("li");
      var im = document.createElement("img"); im.src = p.img; im.alt = "";
      var tx = document.createElement("div");
      var b = document.createElement("b"); b.textContent = p.name;
      var sm = document.createElement("small"); sm.textContent = p.brand + " · " + l.size;
      tx.appendChild(b); tx.appendChild(sm);
      var q = document.createElement("div"); q.className = "qty";
      var minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.setAttribute("aria-label", "Quitar uno");
      var num = document.createElement("span"); num.textContent = l.qty;
      var plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+"; plus.setAttribute("aria-label", "Agregar uno");
      minus.addEventListener("click", function () { l.qty--; if (l.qty < 1) cart.splice(cart.indexOf(l), 1); renderCart(); });
      plus.addEventListener("click", function () { if (p.stock && l.qty >= p.stock) return; l.qty++; renderCart(); });
      if (p.stock && l.qty >= p.stock) plus.disabled = true;
      q.appendChild(minus); q.appendChild(num); q.appendChild(plus); tx.appendChild(q);
      var pr = document.createElement("b"); pr.className = "line-price"; pr.textContent = clp(l.price * l.qty);
      li.appendChild(im); li.appendChild(tx); li.appendChild(pr); list.appendChild(li);
    });
    var c = $("[data-cart-count]"); c.textContent = count; c.classList.toggle("has-items", count > 0);
    $("[data-cart-total]").textContent = clp(total);
    $("[data-cart-empty]").hidden = count > 0;
    $("[data-cart-foot]").hidden = count === 0;
  }
  function initCart() {
    var el = $("[data-cart]");
    var demo = $("[data-cart-demo]", el);
    var open = function () { demo.hidden = true; el.hidden = false; clearTimeout(toastTimer); $("[data-toast]").classList.remove("is-on"); requestAnimationFrame(function () { el.classList.add("is-open"); }); };
    var close = function () { el.classList.remove("is-open"); setTimeout(function () { el.hidden = true; demo.hidden = true; }, 450); };
    $(".cart-btn").addEventListener("click", open);
    $$("[data-cart-close]", el).forEach(function (b) { b.addEventListener("click", close); });
    $("[data-cart-pay]", el).addEventListener("click", function () { demo.hidden = false; });
    $("[data-cart-back]", el).addEventListener("click", function () { demo.hidden = true; });
    $("[data-cart-home]", el).addEventListener("click", function () {
      close();
      var back = $("[data-fx-back]"); if (stage && stage.classList.contains("is-focus") && back) back.click();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !el.hidden) close(); });
    renderCart();
  }
  var toastTimer;
  function toast(msg) {
    var t = $("[data-toast]"); t.textContent = msg; t.classList.add("is-on");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("is-on"); }, 2600);
  }

  /* ================= Reveal ================= */
  function initReveal() {
    var els = $$(".reveal");
    if (!("IntersectionObserver" in window)) { els.forEach(function (e) { e.classList.add("is-visible"); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); } });
    }, { threshold: 0.05 });
    els.forEach(function (e) { io.observe(e); });
    setTimeout(function () { els.forEach(function (e) { e.classList.add("is-visible"); }); }, 6000);
  }

  function boot() {
    safe(initTable, "table");
    safe(initFilters, "filters");
    safe(initDuos, "duos");
    safe(initHeader, "header");
    safe(initCart, "cart");
    safe(initReveal, "reveal");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
