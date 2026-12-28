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
  var AMB = (window.__BRAND__ || {}).scenes || {}, TINTS = (window.__BRAND__ || {}).tints || {}, NSETS = (window.__BRAND__ || {}).noteSets || {};   // ambiente de la vista de cerca, por perfume
  var mq = window.matchMedia("(max-width: 760px)");
  var stage, scene, rig, table, tableLight, items = [], vis = [];
  var mode = "overview";       // overview | focus
  var cur = null;              // item shown in focus mode
  var front = null;            // item currently at the front of the table
  var size = "100 ml";
  var world = "marcas";        // mundo: marcas | arabes | formatos | regalos. La vitrina parte por las marcas
  var chip = "all";            // filtro dentro del mundo
  var WORLDS = {
    arabes:  { eyebrow: "Perfumería árabe · Providencia", title: "Perfumes árabes <br>originales." },
    marcas:  { eyebrow: "Marcas de diseñador", title: "Perfumes de marca <br>originales." },
    formatos: { eyebrow: "Formatos de 30, 50 y 200 ml", title: "Minis y <br>desodorantes." },
    regalos: { eyebrow: "Elige por presupuesto", title: "Perfumes <br>para regalar." }
  };

  // portada: "fila" (protagonista sobre pedestal) o la mesa giratoria. ?portada=mesa|fila sirve para comparar
  var qp = /[?&]portada=(mesa|fila)/.exec(location.search);
  if (qp) document.documentElement.setAttribute("data-portada", qp[1]);
  var FILA = document.documentElement.getAttribute("data-portada") === "fila", hold = 0;

  // table state
  var G = { n: 1, step: 1, th: 0, off: 0, R: 600, W: 260, H: 420, floor: 500, eye: 0, persp: 1600 };
  var tween = null, vel = 0, dragging = false, auto = true, idleTimer = null, intro = 0, introT0 = 0;
  // The stone disc is drawn no larger than this (CSS px) and scaled up with transform.
  // With 37+ bottles the real disc is over 5.000 px wide and the browser started dropping parts of the bottles.
  var TMAX = Math.round(4096 / Math.min(window.devicePixelRatio || 1, 3)), tdCss = 1600;
  function discSize(D) { tdCss = Math.min(D, TMAX); rig.style.setProperty("--td", tdCss.toFixed(1) + "px"); }

  function ease(p) { return p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function wrapPi(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
  // La ronda: la mesa tiene un máximo de puestos. Con más frascos, los que no caben esperan detrás y entran al girar,
  // así la mesa no crece y siempre se ven los demás frascos alrededor.
  function slots(n) { return Math.min(n, mq.matches ? 14 : 18); }
  function wrapS(a, s) { a = (a + s / 2) % s; if (a < 0) a += s; return a - s / 2; }
  function span() { return G.n * G.step; }
  function setTh(v) { G.off += G.th - v; G.th = v; }      // salto de posición sin que gire la piedra

  /* ================= Geometry ================= */
  function geomFor(n) {
    var h = stage.clientHeight, mob = mq.matches, step = TAU / slots(n);
    var persp = mob ? 1100 : 1700, eyeK = mob ? 1.4 : 1.42, top = tableTop(h);
    var H = mob ? Math.min(h * 0.36, 300) : Math.min(h * 0.46, 470), g, i;
    // en computador el nombre y el botón van bajo el borde de la mesa y tienen que caber: en ventanas bajas la mesa se achica
    var room = capRoom(h);
    if (FILA) return filaGeom(n, h, step, persp, room);
    for (i = 0; i < 16; i++) {
      var W = H * 0.6, R = Math.max(W * (mob ? 1.26 : 1.65) / step, W * 1.3);   // en celular van más juntos para que se vean los vecinos
      // camera height: above the bottles, looking down at the table
      var sBack = persp / (persp + 2 * R);
      var floor = top + eyeK * H - (eyeK - 1) * H * sBack, eye = floor - eyeK * H;
      var cap = eye + (floor - eye) * persp / (persp - 1.1 * W) + (mob ? 10 : 18);   // bajo el borde delantero de la mesa
      g = { n: n, step: step, H: H, W: W, R: R, persp: persp, floor: floor, eye: eye, cap: cap };
      if (cap <= room || H <= 150) break;
      H *= 0.95;
    }
    return g;
  }
  /* Fila: r = lugar respecto del frasco del frente (0 = protagonista, 1 = el de la derecha, -1 = el de la izquierda) */
  function filaGeom(n, h, step, persp, room) {
    var mob = mq.matches, w = stage.clientWidth, top = tableTop(h);
    // la aureola llega a 1,12 veces el alto del frasco; bajo el pedestal van el nombre y el botón
    var gap = mob ? 12 : 16, H = Math.min((room - gap - top) / 1.34, h * (mob ? 0.4 : 0.48), 500, w * (mob ? 0.72 : 0.4));
    H = Math.max(H, 130);
    var spare = Math.max(0, room - gap - top - 1.34 * H), floor = top + spare * 0.45 + 1.12 * H;
    return { n: n, step: step, H: H, W: H * 0.6, R: H * 0.6 * 1.65 / step, persp: persp, floor: floor, eye: floor - 1.42 * H, cap: floor + 0.22 * H + gap };
  }
  function filaPos(r, H) {
    var w = stage.clientWidth, ar = Math.abs(r), sg = r < 0 ? -1 : 1, mob = mq.matches;
    var k = Math.max(0.86, Math.min(1.3, w * 0.45 / (2.29 * H)));
    var x = 3.9 * (1 - Math.exp(-ar / 3.4)) * H * k;
    var A = F.a, B = F.b, q = Math.min(0.98, x / A), root = Math.sqrt(1 - q * q);
    return {
      x: sg * x,
      y: B * (1 - root) + H * 0.085 * (1 - Math.exp(-3 * ar * ar)),      // baja del pedestal a la curva
      s: 0.5 + 0.5 * Math.exp(-1.05 * ar * ar),
      rot: sg * Math.atan(B * q / (A * root)) * 57.3 * 0.9,
      z: -3 * ar,
      b: 0.9 + 0.1 * Math.exp(-ar * ar),
      o: clamp01((5 - ar) / 0.8) * (mob ? 1 - 0.45 * clamp01((ar - 0.25) / 0.75) : 1)
    };
  }
  function filaCss(it, r, H, W, extra) {
    var p = filaPos(r, H), pres = extra == null ? 1 : extra;
    it.style.transform = "translate3d(" + (p.x - W / 2).toFixed(1) + "px," + (-H + p.y + (1 - pres) * H * 0.12).toFixed(1) + "px," + p.z.toFixed(1) + "px) rotate(" + p.rot.toFixed(2) + "deg) scale(" + (p.s * (0.88 + 0.12 * pres)).toFixed(4) + ")";
    it.style.filter = "brightness(" + (p.b * (DEP.intro + (1 - DEP.intro) * intro)).toFixed(3) + ")";
    return p.o * pres;
  }
  var F = { a: 1200, b: 300 };
  function filaStage(g, w) {
    F.a = w * (mq.matches ? 1.05 : 0.8); F.b = g.H * (mq.matches ? 0.5 : 0.95);
    rig.style.setProperty("--fa", F.a.toFixed(0) + "px");
    rig.style.setProperty("--fb", F.b.toFixed(0) + "px");
    rig.style.setProperty("--fh", g.H.toFixed(1) + "px");
  }
  // desde dónde parte la mesa: la punta de los frascos del fondo queda bajo las pestañas, con aire
  function tableTop(h) {
    var w = $(".worlds"), air = mq.matches ? 26 : h < 700 ? 22 : Math.min(48, h * 0.045);
    return (w ? w.offsetTop + w.offsetHeight : mq.matches ? 112 : 134) + air;
  }
  // hasta dónde puede bajar el nombre del frasco: en ventanas angostas va sobre el título y los filtros, no entre ellos
  function capRoom(h) {
    if (mq.matches) return h - 270;
    var cap = $("[data-cap]"), ui = $(".overview-ui"), capH = (cap && cap.offsetHeight) || 92, under = 16;
    if (window.innerWidth <= 1200 && ui) {
      var f = $(".filters"), c = $(".ov-copy");
      under = Math.max(f ? f.offsetHeight : 0, c ? c.offsetHeight : 0) + (parseFloat(getComputedStyle(ui).paddingBottom) || 24) + 10;
    }
    return h - capH - 12 - under;
  }
  // las fotos de lo que está en la mesa se piden de inmediato (Safari pide tarde las "lazy" dentro de la escena 3D)
  // pide la foto de un frasco: en el html las que no son del mundo de apertura vienen en data-src
  function need(im) {
    if (!im) return;
    var s = im.getAttribute("data-src");
    if (s) { im.removeAttribute("data-src"); im.src = s; }
    if (im.loading === "lazy") im.loading = "eager";
  }
  var needT = 0;
  // lo que entra a la mesa se pide al tiro (los 24 primeros y los 6 últimos); el resto del mundo, de a poco
  function eagerVis() {
    var rest = [];
    vis.forEach(function (b, i) { if (i < 24 || i >= vis.length - 6) need($("img", b)); else rest.push(b); });
    clearTimeout(needT);
    (function more() {
      if (!rest.length) return;
      needT = setTimeout(function () { rest.splice(0, 8).forEach(function (b) { need($("img", b)); }); more(); }, 350);
    })();
  }
  function layout() {
    if (morph) endMorph();
    vis = items.filter(function (it) { return !it.classList.contains("is-off"); });
    if (!vis.length) vis = items.slice();
    eagerVis();
    applyGeom(geomFor(vis.length));
    setCamera();
  }
  function applyGeom(g) {
    var w = stage.clientWidth, mob = mq.matches;
    G.n = g.n; G.step = g.step; G.H = g.H; G.W = g.W; G.R = g.R; G.persp = g.persp; G.floor = g.floor; G.eye = g.eye;

    scene.style.perspective = G.persp + "px";
    scene.style.perspectiveOrigin = (w / 2) + "px " + G.eye + "px";
    stage.style.setProperty("--floor", G.floor + "px");
    if (FILA) filaStage(g, w);
    rig.style.setProperty("--iw", G.W + "px");
    rig.style.setProperty("--ih", G.H + "px");
    var D = 2 * G.R + 2.2 * G.W;
    discSize(D); G.ts = D / tdCss;
    rig.style.setProperty("--tl", ((D / 2 + G.R) / D * 100) + "%");
    tableLight.style.transform = "translate3d(0,0.5px," + (-G.R) + "px) rotateX(90deg) scale(" + G.ts.toFixed(4) + ")";

    // caption sits just under the front edge of the table, never over the text below
    stage.style.setProperty("--cap", Math.round(Math.min(g.cap, capRoom(stage.clientHeight))) + "px");
  }

  // camera = the rig is moved toward the viewer (dolly) and up/down
  function setCamera() {
    var h = stage.clientHeight, mob = mq.matches;
    if (mode !== "focus") { rig.style.transform = "translate3d(0,0,0)"; return; }
    // en celular el frasco se apoya justo sobre la ficha, que cambia de alto (referencia, notas)
    var info = mob ? $(".fx-info") : null, yb0 = h - 330 - 8;
    if (info && info.offsetHeight) yb0 = Math.min(yb0, h - 196 - info.offsetHeight - 10);
    var Hs = mob ? Math.min(h * 0.44, yb0 - 102) : Math.min(h * 0.64, 620);
    var s = Hs / G.H;
    var dz = G.persp * (1 - 1 / s);
    var yb = mob ? yb0 : h * 0.5 + Hs / 2 + 6;           // where the bottle base should land on screen
    var fy = G.eye + (yb - G.eye) / s - G.floor;
    var hh = Math.max(0.7, Math.min(1, cur ? parseFloat(cur._h) || 1 : 1));
    ambGeom(yb, Hs * hh, G.H * hh, s);
    rig.style.transform = "translate3d(0," + fy.toFixed(1) + "px," + dz.toFixed(1) + "px)";
  }

  /* ================= Render loop ================= */
  function render() {
    var k, it, a, x, z, d, b, sp = span(), ringed = sp > TAU + 1e-6, fade;
    if (FILA) {
      for (k = 0; k < vis.length; k++) {
        it = vis[k]; a = wrapS(k * G.step - G.th, sp) / G.step;
        if (Math.abs(a) >= 5) { if (!it._hid) { it._hid = true; it.style.visibility = "hidden"; } continue; }
        if (it._hid) { it._hid = false; it.style.visibility = ""; }
        fade = filaCss(it, a, G.H, G.W) * clamp01((G.n / 2 - Math.abs(a)) / 0.4);
        it.style.opacity = it.classList.contains("is-off") ? "" : (mode === "focus" && it !== cur ? 0 : fade).toFixed(2);
      }
      return;
    }
    for (k = 0; k < vis.length; k++) {
      it = vis[k];
      a = k * G.step - G.th;
      if (ringed) {
        a = wrapS(a, sp);
        if (Math.abs(a) >= Math.PI) { if (!it._hid) { it._hid = true; it.style.visibility = "hidden"; } continue; }   // espera detrás
      }
      if (it._hid) { it._hid = false; it.style.visibility = ""; }
      fade = ringed ? clamp01((Math.PI - Math.abs(a)) / (G.step * 0.7)) : 1;     // entra y sale por el fondo sin saltos
      x = G.R * Math.sin(a);
      z = G.R * Math.cos(a) - G.R;
      d = (Math.cos(a) + 1) / 2;
      b = (DEP.min + (1 - DEP.min) * Math.pow(d, 2.2)) * (DEP.intro + (1 - DEP.intro) * intro);
      var op = 1;
      if (mode === "focus" && it !== cur) op = 0;      // vitrina: un perfume a la vez
      it.style.opacity = it.classList.contains("is-off") ? "" : (op * fade).toFixed(2);
      it.style.transform = "translate3d(" + (x - G.W / 2).toFixed(1) + "px," + (-G.H).toFixed(1) + "px," + z.toFixed(1) + "px)";
      it.style.filter = "brightness(" + b.toFixed(3) + ")";
    }
    table.style.transform = "translate3d(0,1px," + (-G.R) + "px) rotateX(90deg) rotateZ(" + (G.th + G.off).toFixed(4) + "rad) scale(" + (G.ts || 1).toFixed(4) + ")";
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
    } else if (FILA) {
      // la fila avanza de a un perfume y se detiene, para que se alcance a mirar
      hold = auto && mode === "overview" && !document.hidden ? hold + dt : 0;
      if (hold > 3600) { hold = 0; rotateTo((Math.round(G.th / G.step) + 1) * G.step, 1300); }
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
    var d = wrapS(vis.indexOf(it) * G.step - base, span()), max = 6 * G.step;
    // si está lejos en la ronda, se parte desde más cerca en vez de dar vueltas enteras
    if (Math.abs(d) > max) { tween = null; setTh(base + d - (d > 0 ? max : -max)); return G.th + (d > 0 ? max : -max); }
    return base + d;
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
    var sim = it.querySelector("img"), ssrc = sim && (sim.currentSrc || sim.getAttribute("src") || sim.getAttribute("data-src"));
    if (ssrc) it.style.setProperty("--src", "url(\"" + ssrc + "\")");
    var p = P[it.getAttribute("data-id")] || {};
    var cap = $("[data-cap]");
    cap.classList.add("is-changing");
    clearTimeout(capTimer);
    capTimer = setTimeout(function () {
      $("[data-cap-brand]").textContent = p.brand || "";
      $("[data-cap-name]").textContent = p.name || "";
      var ci = $("[data-cap-insp]"); if (ci) ci.textContent = p.insp ? "Inspirado en " + p.insp.split(" · ")[0] : "";
      $("[data-cap-count]").textContent = pad2(vis.indexOf(it) + 1) + " / " + pad2(vis.length);
      cap.classList.remove("is-changing");
    }, 160);
  }

  /* ================= Focus (product view) ================= */
  function stockN(p) { return p.stock == null ? 4 : p.stock; }   // orden: sin cantidad cuenta como "En stock"
  function stockText(p) {
    if (!p.inv) return "";
    if (p.stock == null) return "En stock";   // llegó mercadería y todavía no hay cantidad en la planilla
    if (p.stock === 0) return "Agotado";
    if (p.stock === 1) return "Última unidad";
    if (p.stock <= 3) return "Quedan " + p.stock;
    return "En stock";
  }
  function fill() {
    var p = P[cur.getAttribute("data-id")];
    if (!p) return;
    if (viewItem && viewItem !== cur) resetView();
    need($("img", cur));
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
    if (mode === "focus") setCamera();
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
    stage.classList.toggle("is-boxview", box);
    cur.style.setProperty("--h", box ? (p.boxH || 0.92) : cur._h);
    im._ambRe = 0; ambRe(im);          // las mismas notas, acomodadas a la foto que se ve
  }
  function resetView() {
    var it = viewItem; viewItem = null;
    stage.classList.remove("is-boxview");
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
    need($("img", it));
    stage.classList.add("is-focus");
    fill();
    rotateTo(targetFor(it), 1100);
    setCamera();
    ambOpen(it);
  }
  function closeFocus() {
    mode = "overview"; cur = null;
    ambClose();
    resetView();
    stage.classList.remove("is-focus");
    setCamera();
    pauseAuto(3000);
  }
  function step(dir) {
    if (morph) endMorph();
    if (mode === "focus") {
      goTo(neighbour(dir));
    } else {
      pauseAuto();
      var b2 = tween ? tween.to : Math.round(G.th / G.step) * G.step;
      rotateTo(b2 + dir * G.step, 750);
    }
  }

  /* ================= Init ================= */
  // profundidad de la mesa: cuánto se oscurecen los frascos del fondo (el tema claro los oscurece menos)
  var DEP = { min: 0.12, intro: 0.15, pres: 0.35 };
  function readDepth() {
    var cs = getComputedStyle(document.documentElement), v = parseFloat(cs.getPropertyValue("--depth-min"));
    if (v >= 0 && v <= 1) { DEP.min = v; DEP.intro = Math.max(0.15, v * 0.8); DEP.pres = Math.max(0.35, v); }
  }
  function initTable() {
    readDepth();
    stage = $("[data-stage]"); scene = $("[data-scene]"); rig = $("[data-rig]");
    table = $("[data-table]"); tableLight = $("[data-table-light]");
    items = $$(".item", rig);
    if (!stage || !rig || !items.length) return;

    stage.classList.add("is-3d");
    if (FILA) {
      ["fila-halo", "fila-curva", "fila-pedestal"].forEach(function (c) { var d = document.createElement("div"); d.className = c; d.setAttribute("aria-hidden", "true"); rig.insertBefore(d, rig.firstChild); });
      var sub = $(".ov-sub"), bk = $("[data-fx-back]");
      if (sub) sub.textContent = "Desliza para ver más. Toca un frasco para verlo de cerca.";
      if (bk) bk.textContent = "\u2190 Volver";
    }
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
    items.forEach(function (b) { b._h = b.style.getPropertyValue("--h") || "1"; b.classList.toggle("is-off", isOut(chip, b)); });
    layout();
    G.th = -Math.min(3 * G.step, 0.75);      // giro de entrada corto (unos 40°), también con pocos frascos en la mesa
    introT0 = performance.now();
    rotateTo(0, 2400);
    pauseAuto(3200);
    requestAnimationFrame(tick);

    // bajar por la página cierra la vitrina (al volver arriba está la mesa)
    window.addEventListener("scroll", function () {
      if (mode === "focus" && stage.getBoundingClientRect().bottom < stage.clientHeight * 0.55) closeFocus();
    }, { passive: true });

    // the stage must never scroll internally (focus/scrollIntoView would misalign the camera)
    stage.addEventListener("scroll", function () { stage.scrollLeft = 0; stage.scrollTop = 0; });

    // clicks on bottles
    var moved = false;
    rig.addEventListener("click", function (e) {
      var it = e.target.closest(".item"); if (!it || moved) return;
      if (it.classList.contains("is-off")) return;
      if (mode === "focus") return;      // en la vitrina los demás frascos no se ven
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
        var now = performance.now(), d = FILA ? -dx / (G.H * (mq.matches ? 0.85 : 0.95)) * G.step : -dx / (G.R * 0.95);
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

    var t;
    window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(layout, 80); });
    if (mq.addEventListener) mq.addEventListener("change", layout);

    // links from other sections (catalog cards)
    document.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-open]") : null;
      if (!btn) return;
      {
        var it = items.filter(function (x) { return x.getAttribute("data-id") === btn.getAttribute("data-open"); })[0];
        if (!it) return;
        setTimeout(function () {
          var t0 = performance.now();
          window.scrollTo({ top: 0, behavior: "smooth" });
          (function wait() {
            if (window.scrollY < 4 || performance.now() - t0 > 1500) { window.scrollTo(0, 0); goTo(it); }
            else requestAnimationFrame(wait);
          })();
        }, btn.querySelector(".pc__haz") && document.documentElement.getAttribute("data-catalogo") === "nichos" ? 420 : 0);
      }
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
    setTh(keep ? vis.indexOf(keep) * G.step : 0);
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
    var s0 = g0.n * g0.step;
    vis.forEach(function (it, k) { var a = wrapS(k * g0.step - th0, s0); it._a0 = Math.abs(a) < Math.PI ? a : null; });   // solo los que están en la ronda
    var next = items.filter(function (b) { return !isOut(f, b); });
    if (!next.length) next = inWorld();
    var g1 = geomFor(next.length);
    // keep the bottle nearest the front where it is, so the eye has an anchor
    var anchor = null, best = 99;
    next.forEach(function (it) { if (it._a0 !== null && Math.abs(it._a0) < best) { best = Math.abs(it._a0); anchor = it; } });
    var th1 = anchor ? next.indexOf(anchor) * g1.step : 0, s1 = g1.n * g1.step;
    var dd = anchor ? anchor._a0 : 0;                 // lo que gira la piedra: lo mismo que se mueve el frasco ancla
    next.forEach(function (it, k) { var a = wrapS(k * g1.step - th1, s1); it._a1 = Math.abs(a) < Math.PI ? a : null; });
    var list = items.filter(function (it) { return it._a0 !== null || it._a1 !== null; });
    var order = 0;
    list.forEach(function (it) {
      it._p0 = it._a0 === null ? 0 : 1;
      it._p1 = it._a1 === null ? 0 : 1;
      if (it._a0 === null) it._a0 = it._a1;            // enters in place
      if (it._a1 === null) it._a1 = it._a0;            // leaves in place
      if (FILA) {
        it._r0 = it._p0 ? it._a0 / g0.step : it._a1 / g1.step; it._r1 = it._p1 ? it._a1 / g1.step : it._r0;
        if (Math.abs(it._r1 - it._r0) > 5) { if (Math.abs(it._r1) > Math.abs(it._r0)) it._r1 = it._r0 < 0 ? -5.5 : 5.5; else it._r0 = it._r1 < 0 ? -5.5 : 5.5; }
      }
      it._a1 = it._a0 + wrapPi(it._a1 - it._a0);       // shortest way round
      it._dl = it._p0 === 0 ? Math.min(0.14, (order++) * 0.025) : 0;   // light stagger for arrivals
      it.classList.remove("is-off"); it._hid = false; it.style.visibility = "";
    });
    vis = next; eagerVis();
    tween = null; vel = 0; dragging = false;
    rig.classList.add("is-morph");
    var D0 = 2 * g0.R + 2.2 * g0.W, D1 = 2 * g1.R + 2.2 * g1.W, Dmax = Math.max(D0, D1);
    discSize(Dmax);                                                   // one repaint now instead of one per frame
    rig.style.setProperty("--tl", ((0.5 + g1.R / D1) * 100) + "%");
    morph = { t0: performance.now(), dur: mq.matches ? 650 : 750, list: list, g0: g0, g1: g1, th0: th0, th1: th1, disc0: th0 + G.off, dd: dd, Dmax: Dmax, w: stage.clientWidth, front: anchor || next[0], capped: false };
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
    var dth = m.disc0 + m.dd * e;
    m.list.forEach(function (it) {
      var a = it._a0 + (it._a1 - it._a0) * e, pres = 1;
      if (it._p0 && !it._p1) pres = 1 - ease(clamp01(p / 0.6));                      // leaving
      else if (!it._p0 && it._p1) pres = ease(clamp01((p - 0.08 - it._dl) / 0.55));  // arriving, overlapping so the table never looks empty
      if (FILA) {
        var r = it._r0 + (it._r1 - it._r0) * e, lim = clamp01((g.n / 2 - Math.abs(r)) / 0.4);
        it.style.opacity = (filaCss(it, r, m.g0.H, m.g0.W, pres) * lim).toFixed(3);
        return;
      }
      var x = g.R * Math.sin(a), z = g.R * Math.cos(a) - g.R, d = (Math.cos(a) + 1) / 2;
      var b = (DEP.min + (1 - DEP.min) * Math.pow(d, 2.2)) * (DEP.intro + (1 - DEP.intro) * intro) * (DEP.pres + (1 - DEP.pres) * pres);
      var sink = (1 - pres) * g.H * 0.16, sc = 0.84 + 0.16 * pres;
      it.style.opacity = pres.toFixed(3);
      it.style.transform = "translate3d(" + (x - g.W / 2).toFixed(1) + "px," + (-g.H + sink).toFixed(1) + "px," + z.toFixed(1) + "px) scale(" + sc.toFixed(3) + ")";
      it.style.filter = "brightness(" + b.toFixed(3) + ")";
    });
    table.style.transform = "translate3d(0,1px," + (-g.R).toFixed(1) + "px) rotateX(90deg) rotateZ(" + dth.toFixed(4) + "rad) scale(" + ts.toFixed(4) + ")";
    if (!m.capped && p >= 0.45) { m.capped = true; setFront(m.front); }      // caption changes once the new front is arriving
    if (p >= 1) endMorph();
  }
  function endMorph() {
    var m = morph; if (!m) return;
    morph = null;
    items.forEach(function (b) { b.classList.toggle("is-off", vis.indexOf(b) < 0); });
    applyGeom(m.g1);
    G.th = m.th1; G.off = m.disc0 + m.dd - m.th1;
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

  /* ================= Utilidades del catálogo ================= */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[ch]; }); }
  function norm(s) { s = String(s).toLowerCase(); return s.normalize ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : s; }
  // lo que está hoy en la página (initTable ya sacó lo que no tiene stock)
  function rows() {
    return items.map(function (b) {
      var id = b.getAttribute("data-id"), p = P[id] || {}, im = b.querySelector("img");
      return { id: id, p: p, w: worldsOf(b)[0], wide: b.classList.contains("item--wide"), set: b.getAttribute("data-set") === "1", h: parseFloat(b._h) || 1, src: im ? (im.getAttribute("data-src") || im.getAttribute("src")) : p.img };
    }).filter(function (r) { return r.p.name; });
  }

  /* ================= Catálogo: la misma lista de la mesa, en grilla ================= */
  function initCatalog() {
    var grid = $("[data-cat-grid]"); if (!grid) return;
    var tabs = $$("[data-cat-tab]"), gs = $$("[data-cat-g]"), q = $("[data-cat-q]"), sel = $("[data-cat-sort]"), more = $("[data-cat-more]"), count = $("[data-cat-count]");
    var PAGE = 20, st = { tab: "arabes", g: "", sort: "stock", q: "", n: PAGE };
    var all = rows(), order = ["arabes", "marcas", "formatos"];
    all.forEach(function (r) { r.key = norm([r.p.name, r.p.brand, r.p.insp || "", (r.p.tags || []).join(" "), r.p.size || ""].join(" ")); });
    tabs.forEach(function (t) {
      var n = all.filter(function (r) { return r.w === t.getAttribute("data-cat-tab"); }).length;
      if (!n) { t.hidden = true; return; }
      var s = document.createElement("span"); s.textContent = n; t.appendChild(s);
    });
    function current() {
      var words = norm(st.q).split(/\s+/).filter(Boolean);
      var out = all.filter(function (r) {
        if (words.length) return words.every(function (w) { return r.key.indexOf(w) >= 0; });
        if (r.w !== st.tab) return false;
        return !st.g || r.p.gender === st.g || r.p.gender === "Unisex";
      });
      out.sort(function (x, y) {
        if (words.length && x.w !== y.w) return order.indexOf(x.w) - order.indexOf(y.w);     // árabes primero
        if (st.sort === "asc") return x.p.price - y.p.price;
        if (st.sort === "desc") return y.p.price - x.p.price;
        if (st.sort === "az") return x.p.name.localeCompare(y.p.name, "es");
        return stockN(y.p) - stockN(x.p);
      });
      return out;
    }
    function card(r) {
      var p = r.p, fmt = [p.size, p.gender].filter(Boolean).join(" · ");
      return '<li class="pc' + (visto[r.id] ? " is-visto" : "") + '" data-luz="' + r.id + '"><button type="button" class="pc__img' + (r.wide ? " is-wide" : "") + '" data-open="' + r.id + '" style="--s:' + Math.min(1, r.h) + '" aria-label="Ver ' + esc(p.name) + ' en la mesa">' +
        '<img src="' + r.src + '" alt="' + esc(p.name + " de " + p.brand) + '" decoding="async"><i class="pc__haz"></i></button>' +
        (r.set ? '<span class="pc__gift">' + XM_GIFT + 'Set de regalo</span>' : "") +
        '<div class="pc__body"><small class="pc__brand">' + esc(p.brand) + '</small><h3 class="pc__name">' + esc(p.name) + '</h3><p class="pc__fmt">' + esc(fmt) + '</p>' +
        (p.insp ? '<p class="pc__insp">Inspirado en ' + esc(p.insp.split(" · ")[0]) + '</p>' : "") +
        '<div class="pc__foot"><b class="pc__price">' + clp(p.price) + '</b><span class="pc__stock' + (p.stock != null && p.stock <= 3 ? " is-last" : "") + '">' + stockText(p) + '</span></div>' +
        '<button type="button" class="pc__add" data-cat-add="' + r.id + '">Agregar al carro</button></div></li>';
    }
    /* luces: los nichos parten en penumbra. Con mouse se prende el que se señala; en el teléfono, los de la fila que va
       pasando por el centro y el que se toca. Los que ya se abrieron o se agregaron al carro quedan prendidos. */
    var visto = {}, NICHOS = document.documentElement.getAttribute("data-catalogo") === "nichos";
    var fila = NICHOS && "IntersectionObserver" in window && window.matchMedia("(hover: none)").matches ? new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.target.parentNode.classList.toggle("is-on", e.isIntersecting); });
    }, { rootMargin: "-34% 0px -34% 0px" }) : null;
    function prende(li) { if (li) { visto[li.getAttribute("data-luz")] = 1; li.classList.add("is-visto"); } }
    function luces() {
      if (!fila) return;
      fila.disconnect(); $$(".pc__img", grid).forEach(function (b) { fila.observe(b); });
    }
    if (NICHOS) {
      grid.addEventListener("pointerdown", function (e) { var b = e.target.closest(".pc__img"); if (b) b.parentNode.classList.add("is-on"); });
      grid.addEventListener("click", function (e) { if (e.target.closest(".pc__img, .pc__add")) prende(e.target.closest(".pc")); });
      // bienvenida: la primera vez que se ve el catálogo, la primera fila se prende y se apaga de izquierda a derecha
      if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && !fila) {
        var hola = new IntersectionObserver(function (es) {
          if (!es[0].isIntersecting) return;
          hola.disconnect();
          $$(".pc", grid).slice(0, 5).forEach(function (li, k) {
            setTimeout(function () { li.classList.add("is-on"); }, 250 + k * 190);
            setTimeout(function () { li.classList.remove("is-on"); }, 1250 + k * 190);
          });
        }, { rootMargin: "0px 0px -45% 0px" });
        hola.observe(grid);
      }
    }
    function draw() {
      var list = current(), s = st.q.trim();
      grid.innerHTML = list.slice(0, st.n).map(card).join("");
      luces();
      if (s) count.textContent = list.length ? list.length + (list.length === 1 ? " resultado" : " resultados") + " para \u201c" + s + "\u201d" : "Sin resultados para \u201c" + s + "\u201d";
      else count.textContent = list.length + (list.length === 1 ? " producto" : " productos");
      more.hidden = list.length <= st.n;
      more.textContent = "Ver más (" + Math.max(0, list.length - st.n) + ")";
      tabs.forEach(function (t) { t.classList.toggle("is-active", !s && t.getAttribute("data-cat-tab") === st.tab); });
      gs.forEach(function (g) { g.classList.toggle("is-active", g.getAttribute("data-cat-g") === st.g); g.disabled = !!s; });
    }
    tabs.forEach(function (t) { t.addEventListener("click", function () { st.tab = t.getAttribute("data-cat-tab"); st.g = ""; st.q = ""; q.value = ""; st.n = PAGE; draw(); }); });
    gs.forEach(function (g) { g.addEventListener("click", function () { st.g = g.getAttribute("data-cat-g"); st.n = PAGE; draw(); }); });
    q.addEventListener("input", function () { st.q = q.value; st.n = PAGE; draw(); });
    sel.addEventListener("change", function () { st.sort = sel.value; st.n = PAGE; draw(); });
    more.addEventListener("click", function () { st.n += PAGE; draw(); });
    grid.addEventListener("click", function (e) {
      var x = e.target.closest("[data-cat-add]"); if (!x) return;
      var id = x.getAttribute("data-cat-add"), p = P[id] || {};
      addToCart(id, p.inv ? p.size : "100 ml");
    });
    draw();
  }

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
    if (openCart) openCart();
  }
  /* Dibujo del carro, igual en la maqueta y en la tienda. lines: { id, name, sub, img, wide, qty, max, price, set(q) } ; total en pesos */
  function drawCart(lines, count, total) {
    var list = $("[data-cart-items]"); if (!list) return;
    var mk = function (tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    var thumb = function (src, wide) { var t = mk("span", "cart__pic" + (wide ? " is-wide" : "")), im = mk("img"); im.src = src || ""; im.alt = ""; t.appendChild(im); return t; };
    list.innerHTML = "";
    lines.forEach(function (l) {
      var li = mk("li"), tx = mk("div", "cart__tx"), q = mk("div", "qty");
      var minus = mk("button", "", "\u2212"), plus = mk("button", "", "+"), del = mk("button", "cart__del", "Quitar");
      [minus, plus, del].forEach(function (b) { b.type = "button"; });
      minus.setAttribute("aria-label", "Quitar uno de " + l.name); plus.setAttribute("aria-label", "Agregar uno de " + l.name); del.setAttribute("aria-label", "Quitar " + l.name + " del carro");
      var go = function (n) { li.classList.add("is-busy"); l.set(n); };
      minus.addEventListener("click", function () { go(l.qty - 1); });
      plus.addEventListener("click", function () { if (!l.max || l.qty < l.max) go(l.qty + 1); });
      del.addEventListener("click", function () { go(0); });
      if (l.max && l.qty >= l.max) { plus.disabled = true; plus.title = "No quedan más unidades"; }
      q.appendChild(minus); q.appendChild(mk("span", "", l.qty)); q.appendChild(plus);
      tx.appendChild(mk("b", "", l.name)); tx.appendChild(mk("small", "", l.sub));
      var row = mk("div", "cart__row"); row.appendChild(q); row.appendChild(del); tx.appendChild(row);
      li.appendChild(thumb(l.img, l.wide)); li.appendChild(tx); li.appendChild(mk("b", "line-price", l.price)); list.appendChild(li);
    });
    var c = $("[data-cart-count]"); c.textContent = count; c.classList.toggle("has-items", count > 0);
    $("[data-cart-title]").textContent = count ? count + (count === 1 ? " producto" : " productos") : "Tu carro";
    $("[data-cart-total]").textContent = clp(total);
    $("[data-cart-empty]").hidden = count > 0;
    $("[data-cart-foot]").hidden = count === 0;
    // barra de envío gratis: solo si la tienda lo ofrece
    var free = +document.documentElement.getAttribute("data-envio-gratis") || 0, box = $("[data-cart-free]");
    box.hidden = !free || !count;
    if (free && count) {
      $("[data-cart-bar]").style.transform = "scaleX(" + Math.min(1, total / free).toFixed(3) + ")";
      $("[data-cart-free-text]").textContent = total >= free ? "Tienes envío gratis" : "Te faltan " + clp(free - total) + " para el envío gratis";
    }
    // sugerencias: primero lo que combina con lo que ya lleva (mismo perfume en mini o desodorante, misma marca, mismo género)
    var sug = $("[data-cart-sug]"), ids = lines.map(function (l) { return l.id; }), top = count ? suggest(ids) : [];
    sug.innerHTML = ""; $("[data-cart-more]").hidden = !top.length;
    top.forEach(function (r) {
      var li = mk("li"), tx = mk("div", "cart__tx"), b = mk("button", "cart__add", "Agregar \u00b7 " + clp(r.p.price)); b.type = "button";
      b.setAttribute("aria-label", "Agregar " + r.p.name + " de " + r.p.brand + " al carro");
      b.addEventListener("click", function () { b.disabled = true; setTimeout(function () { b.disabled = false; }, 4000); addToCart(r.id, r.p.size); });
      tx.appendChild(mk("b", "", r.p.name)); tx.appendChild(mk("small", "", [r.p.brand, r.p.size].filter(Boolean).join(" \u00b7 ")));
      li.appendChild(thumb(r.p.img)); li.appendChild(tx); li.appendChild(b); sug.appendChild(li);
    });
  }
  function suggest(ids) {
    var mine = ids.map(function (id) { return P[id]; }).filter(Boolean);
    if (!mine.length) return [];
    var word = function (s) { return norm(s || "").split(/[^a-z0-9]+/).filter(function (w) { return w.length > 3 && !/^(intense|elixir|homme|pour|desodorante|parfum|edition|women|woman|gold|black|mini|club|nuit)$/.test(w); }); };
    var worlds = {}; items.forEach(function (b) { worlds[b.getAttribute("data-id")] = worldsOf(b)[0]; });
    return Object.keys(P).filter(function (id) { return ids.indexOf(id) < 0 && P[id].name && P[id].price && P[id].stock !== 0 && (P[id].world || worlds[id]); }).map(function (id) {
      var p = P[id], w = P[id].world || worlds[id], n = w.indexOf("formatos") >= 0 ? 3 : w.indexOf("marcas") >= 0 ? -3 : 0;
      mine.forEach(function (m) {
        var mw = word(m.name);
        if (word(p.name).some(function (x) { return mw.indexOf(x) >= 0; })) n += 6;
        if (p.brand === m.brand) n += 1.5;
        if (p.gender === m.gender) n += 2; else if (p.gender !== "Unisex" && m.gender !== "Unisex") n -= 5;
        n += (p.tags || []).filter(function (t) { return (m.tags || []).indexOf(t) >= 0; }).length * 0.7;
      });
      return { id: id, p: p, n: n + Math.min(20, p.stock == null ? 4 : p.stock) / 40 };
    }).sort(function (a, b) { return b.n - a.n; }).slice(0, 2);
  }
  function wideOf(id) { return items.some(function (b) { return b.getAttribute("data-id") === id && b.classList.contains("item--wide"); }); }
  function renderCart() {
    var count = 0, total = 0;
    cart.forEach(function (l) { count += l.qty; total += l.price * l.qty; });
    drawCart(cart.map(function (l) {
      var p = P[l.id];
      return { id: l.id, name: p.name, sub: p.brand + " \u00b7 " + l.size, img: p.img, wide: wideOf(l.id), qty: l.qty, max: p.stock || 0, price: clp(l.price * l.qty), set: function (q) { l.qty = q; if (q < 1) cart.splice(cart.indexOf(l), 1); renderCart(); } };
    }), count, total);
  }
  var openCart = null;
  function initCart() {
    var el = $("[data-cart]");
    var demo = $("[data-cart-demo]", el);
    var open = function () { demo.hidden = true; el.hidden = false; clearTimeout(toastTimer); $("[data-toast]").classList.remove("is-on"); requestAnimationFrame(function () { el.classList.add("is-open"); }); };
    var close = function () { el.classList.remove("is-open"); setTimeout(function () { el.hidden = true; demo.hidden = true; }, 450); };
    openCart = open;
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

  /* ================= Navidad: capa de temporada =================
     Solo corre si <html> lleva data-season="navidad": gorro del logo de Instagram, guirnaldas de luces
     en la mesa y sobre cada sección, nieve leve en toda la página y Regalos en rojo. */
  var XM_GIFT = '<svg class="xm-gift" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6.6h11v7h-11zM1.5 4.1h13v2.5h-13zM8 4.1v9.5M8 4.1c-1.3 0-3.1-.4-3.1-1.6 0-.9 1-1.3 1.8-.6C7.5 2.6 8 4.1 8 4.1zm0 0c1.3 0 3.1-.4 3.1-1.6 0-.9-1-1.3-1.8-.6C8.5 2.6 8 4.1 8 4.1z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  // el gorro es el mismo de la foto de perfil de @laperfucl (recortado de su logo), no un dibujo
  function xmHat() {
    var sc = document.querySelector('script[src*="main.js"]'), v = sc ? (sc.getAttribute("src").split("?")[1] || "") : "";
    return '<img class="xm-hat" src="assets/img/xm-gorro.webp' + (v ? "?" + v : "") + '" alt="" width="417" height="329" decoding="async">';
  }
  function xmGarland(host, o) {
    var NS = "http://www.w3.org/2000/svg", box = document.createElement("div"), lastW = 0;
    box.className = "xm-lights" + (o.cls ? " " + o.cls : ""); box.setAttribute("aria-hidden", "true");
    host.insertBefore(box, host.firstChild);
    function draw() {
      var W = host.clientWidth; if (!W || W === lastW) return; lastW = W;
      var mob = W < 761, span = mob ? 132 : 236, n = Math.max(2, Math.round(W / span)), sw = W / n;
      var y0 = 4, sag = mob ? o.sagM : o.sag, per = Math.max(3, Math.round(sw / (mob ? 28 : 34))), k, j, c = 0;
      box.innerHTML = "";
      var svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path"), d = "M0," + y0;
      for (k = 0; k < n; k++) d += " Q" + ((k + .5) * sw).toFixed(1) + "," + (y0 + 2 * sag) + " " + ((k + 1) * sw).toFixed(1) + "," + y0;
      path.setAttribute("d", d); svg.appendChild(path); box.appendChild(svg);
      var sets = [0, 1, 2].map(function () { var e = document.createElement("div"); e.className = "xm-set"; box.appendChild(e); return e; });
      for (k = 0; k < n; k++) for (j = 0; j < per; j++) {
        var t = (j + .5) / per, bl = document.createElement("span");
        bl.className = "xm-bulb" + (c % 6 === 2 ? " xm-bulb--r" : c % 6 === 5 ? " xm-bulb--g" : "");     // blancas cálidas, con una roja y una verde cada seis
        bl.style.left = ((k + t) * sw).toFixed(1) + "px";
        bl.style.top = (y0 + 4 * sag * t * (1 - t) + 3).toFixed(1) + "px";
        sets[(c * 2 + (k % 2)) % 3].appendChild(bl); c++;
      }
    }
    draw();
    return draw;
  }
  /* ================= Vitrina: un perfume a la vez, con su ambiente =================
     La portada muestra un solo perfume: humo de su color en todo el fondo y sus notas flotando alrededor.
     Para pasar a otro, una neblina cubre la pantalla y el cambio ocurre tapado (como una vitrina que se renueva).
     Se abre al pinchar un frasco de la mesa. Las flechas siguen el orden: marcas, árabes, minis y desodorantes.
     Datos: lib/manifest.js (scenes). Sin máscaras ni filtros CSS: el humo se tiñe en un canvas (en Safari lo otro se traba). */
  // puestos alrededor del frasco: x desde el centro e y desde la base, en alturas de frasco; s = ancho; z 0 = detrás del frasco
  var AMB_SLOTS = [
    { x: -0.41, y: 0.80, s: 0.28, r: -14, z: 0 }, { x: 0.43, y: 0.73, s: 0.27, r: 12, z: 1 },
    { x: -0.38, y: 0.40, s: 0.24, r: 8, z: 1 },   { x: 0.52, y: 0.42, s: 0.21, r: -10, z: 0 },
    { x: -0.52, y: 0.10, s: 0.22, r: -6, z: 1 },  { x: 0.39, y: 0.11, s: 0.24, r: 16, z: 1 }
  ];
  var AMB_SLOTS_M = [
    { x: -0.38, y: 0.88, s: 0.24, r: -14, z: 0 }, { x: 0.40, y: 0.80, s: 0.24, r: 12, z: 1 },
    { x: -0.42, y: 0.48, s: 0.20, r: 8, z: 1 },   { x: 0.45, y: 0.46, s: 0.18, r: -10, z: 0 },
    { x: -0.38, y: 0.15, s: 0.19, r: -6, z: 1 },  { x: 0.38, y: 0.15, s: 0.20, r: 16, z: 1 }
  ];
  var SEQ = ["marcas", "arabes", "formatos"];      // orden en que pasa la vitrina
  var AMB_DEF = "#b58a5a";                         // color del humo cuando el perfume no tiene uno propio
  var FOG_PEAK = 430;                              // ms hasta que la neblina tapa todo
  var amb = null, swapTo = null, swapWorld = null, swapT = 0, fogT0 = -1e9, lastAct = 0, seqCache = null;

  function ambRgb(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function ambScene(it) {
    if (!it) return null;
    var id = it.getAttribute("data-id");
    var sc = AMB[id] || (AMB[id] = { notes: ambAuto(id) });          // sin notas: solo el humo
    if (!sc.color) sc.color = TINTS[id] || AMB_DEF;
    return sc;
  }
  // notas de un perfume sin ambiente propio: dos ingredientes por cada una de sus familias (tags).
  // Minis y desodorantes sin notas usan las del perfume del mismo nombre.
  function ambAuto(id) {
    var p = P[id]; if (!p) return [];
    var fam = function (q) { return (q.tags || []).filter(function (t) { return NSETS[t]; }); };
    var tags = fam(p);
    if (!tags.length) {
      var twin = Object.keys(P).filter(function (k) { return k !== id && P[k].name === p.name && ((AMB[k] && (AMB[k].notes || []).length) || fam(P[k]).length); })[0];
      if (!twin) return [];
      return AMB[twin] && (AMB[twin].notes || []).length ? AMB[twin].notes.slice() : ambAuto(twin);
    }
    var h = 0, i, used = {}, all = [];
    for (i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    for (var r = 0; r < 6 && all.length < 6; r++) {
      tags.forEach(function (t, ti) {
        if (all.length >= 6) return;
        var pool = NSETS[t];
        for (var k = 0; k < pool.length; k++) {
          var n = pool[(h + ti * 3 + r + k) % pool.length];
          if (!used[n]) { used[n] = 1; all.push(n); return; }
        }
      });
    }
    var order = [1, 2, 5, 4, 0, 3], notes = [null, null, null, null, null, null];      // primero los puestos de adelante
    all.forEach(function (n, k) { notes[order[k]] = n; });
    return notes;
  }
  function seqAll() {
    if (seqCache) return seqCache;
    var out = [];
    SEQ.forEach(function (w) { items.forEach(function (b) { if (worldsOf(b).indexOf(w) >= 0 && out.indexOf(b) < 0) out.push(b); }); });
    return (seqCache = out);
  }
  // el perfume que sigue (dir 1) o el anterior (-1). Con un filtro puesto, o en Regalos, no se sale de lo que está en la mesa
  function neighbour(dir) {
    var base = swapTo || cur, list = chip !== "all" || world === "regalos" ? vis : seqAll(), k = list.indexOf(base);
    if (k < 0) { list = vis; k = Math.max(0, list.indexOf(base)); }
    return list[(k + dir + list.length) % list.length];
  }

  function initAmb() {
    var ui = $("[data-focus-ui]");
    if (!stage || !rig || !ui || !stage.classList.contains("is-3d")) return;
    var mk = function (c, html) { var d = document.createElement("div"); d.className = c; d.setAttribute("aria-hidden", "true"); d.innerHTML = html; return d; };
    amb = {
      ui: ui, sc: null, bh: 400, imgs: {},
      back: mk("amb amb--back", '<div class="amb__wash"></div><canvas class="amb__smoke amb__smoke--a"></canvas><canvas class="amb__smoke amb__smoke--b"></canvas>'),
      front: mk("amb amb--front", '<canvas class="amb__mist"></canvas>'),
      fog: mk("amb-fog", '<i class="amb-fog__veil"></i><img class="amb-fog__l amb-fog__l--a" src="assets/img/fx-humo.webp" alt=""><img class="amb-fog__l amb-fog__l--b" src="assets/img/fx-nube.webp" alt=""><img class="amb-fog__l amb-fog__l--c" src="assets/img/fx-humo.webp" alt="">')
    };
    rig.insertBefore(amb.back, tableLight ? tableLight.nextSibling : rig.firstChild);   // dentro de la escena 3D: de pie sobre la mesa, justo detrás del frasco
    ui.insertBefore(amb.front, ui.firstChild);                                          // delante del frasco, detrás de los textos
    stage.appendChild(amb.fog);                                                         // la neblina tapa todo
    amb.haze = $(".amb__smoke--b", amb.back);
    amb.cvs = $$("canvas", amb.back).concat($$("canvas", amb.front));
    amb.smoke = $(".amb-fog__l--a", amb.fog);
    amb.smoke.addEventListener("load", ambTint);

    // el mouse mueve apenas las notas (solo computador)
    var raf = 0, mx = 0, my = 0;
    stage.addEventListener("pointermove", function (e) {
      if (!amb.sc || e.pointerType !== "mouse" || mode !== "focus") return;
      mx = (e.clientX / stage.clientWidth - 0.5) * -2; my = (e.clientY / stage.clientHeight - 0.5) * -2;
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        [amb.back, amb.front].forEach(function (l) { l.style.setProperty("--px", mx.toFixed(3)); l.style.setProperty("--py", my.toFixed(3)); });
      });
    });
  }
  // dónde está el frasco (lo avisa la cámara): base y alto en pantalla, alto en medidas de la mesa y escala de la cámara
  function ambGeom(yb, bh, rbh, s) {
    if (!amb) return;
    amb.bh = bh; amb.by = yb; amb.rbh = rbh;
    var w = stage.clientWidth, h = stage.clientHeight;
    [amb.front, amb.fog].forEach(function (l) {
      l.style.setProperty("--amb-by", Math.round(yb) + "px"); l.style.setProperty("--amb-bh", Math.round(bh) + "px");
    });
    amb.fog.style.setProperty("--fs", (Math.max(w, h) / 600).toFixed(3));
    amb.back.style.setProperty("--amb-bh", Math.round(rbh) + "px");
    amb.back.style.setProperty("--amb-vw", Math.round(w / s * 1.16) + "px");      // ancho y alto de la pantalla, en medidas de la mesa
    amb.back.style.setProperty("--amb-vh", Math.round(yb / s * 1.12) + "px");
  }
  // tiñe el humo del color del perfume
  function ambTint() {
    var sc = amb && amb.sc, img = amb && amb.smoke;
    if (!sc || !img || !img.naturalWidth) return;
    var w = img.naturalWidth, h = img.naturalHeight, rgb = ambRgb(sc.color), first = null;
    // en el tema claro el humo va más intenso: humo blanco sobre crema no se ve
    var claro = document.documentElement.getAttribute("data-tema") === "claro";
    var lite = rgb.map(function (v) { return Math.round(v + (255 - v) * (claro ? 0.12 : 0.42)); });
    var deep = claro ? "rgb(" + rgb.map(function (v) { return Math.round(v * 0.82); }).join(",") + ")" : sc.color;
    amb.cvs.forEach(function (cv) {
      cv.width = w; cv.height = h;
      var c = cv.getContext("2d");
      if (first) { c.drawImage(first, 0, 0); return; }
      c.drawImage(img, 0, 0);
      c.globalCompositeOperation = "source-in";
      var g = c.createRadialGradient(w / 2, h * 0.55, 0, w / 2, h * 0.55, w * 0.5);
      g.addColorStop(0, "rgb(" + lite.join(",") + ")"); g.addColorStop(1, deep);
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      first = cv;
    });
  }
  // deja listas las fotos de los perfumes que vienen, para que nada aparezca a medias
  function ambWarm() {
    [1, 2, -1].forEach(function (d) {
      var n = neighbour(d); if (!n) return;
      need($("img", n));
      ((ambScene(n) || {}).notes || []).forEach(function (x) {
        if (!x) return;
        var u = "assets/img/n-" + x + ".webp";
        if (amb.imgs[u]) return;
        var i = amb.imgs[u] = new Image(); i.src = u;
        if (i.decode) i.decode().catch(function () {});
      });
    });
  }
  function ambOut() { amb.back.classList.remove("is-in"); amb.front.classList.remove("is-in"); }
  // arma el ambiente del perfume; las notas salen "wait" ms después
  function ambBuild(sc, wait) {
    $$(".amb__i", amb.back).concat($$(".amb__i", amb.front)).forEach(function (n) { n.parentNode.removeChild(n); });
    amb.sc = sc;
    [amb.back, amb.front].forEach(function (l) { l.classList.remove("is-in"); l.classList.toggle("is-on", !!sc); });
    amb.ui.classList.toggle("has-amb", !!sc);
    if (!sc) return;
    var rgb = ambRgb(sc.color).join(",");
    amb.back.style.setProperty("--c1", "rgba(" + rgb + ",.5)");
    amb.back.style.setProperty("--c2", "rgba(" + rgb + ",.2)");
    ambTint();
    var slots = mq.matches ? AMB_SLOTS_M : AMB_SLOTS, lim = (stage.clientWidth / 2 - 6) / amb.bh;
    // frascos anchos y estuches: las notas se separan del centro según el ancho real de la foto
    var im = cur ? $("img", cur) : null, ready = im && im.complete && im.naturalWidth > 0;
    var half = ready && amb.rbh && im.offsetWidth ? im.offsetWidth / 2 / amb.rbh :
      (im && +im.getAttribute("height") ? im.getAttribute("width") / im.getAttribute("height") / 2 : 0.22);
    if (im && !ready) ambRe(im);
    var spread = sc.spread || Math.max(1, (half + 0.16) / 0.38);
    // en computador las notas no se meten en las columnas de texto (nombre a la izquierda, precio a la derecha)
    var sr = stage.getBoundingClientRect(), cx = sr.left + stage.clientWidth / 2, cols = [];
    var tight = function (el) {      // el rectángulo del texto mismo, no el de su columna
      var rg = document.createRange(); rg.selectNodeContents(el);
      var r = rg.getBoundingClientRect(); if (r.width > 1 && r.height > 1) cols.push(r);
    };
    if (!mq.matches) {
      $$(".fx-info > *", amb.ui).forEach(tight);
      var buy = $(".fx-buy", amb.ui); if (buy) cols.push(buy.getBoundingClientRect());
    } else {
      var vw = $(".fx-views", amb.ui); if (vw && !vw.hidden && vw.offsetWidth) cols.push(vw.getBoundingClientRect());
    }
    var up = [];                       // celular: notas que no caben al lado de un frasco ancho
    var put = function (n, i, x, y, sz, r, z) {
      var d = document.createElement("div"); d.className = "amb__i";
      d.style.cssText = "--x:" + x.toFixed(3) + ";--y:" + y.toFixed(3) + ";--s:" + sz + ";--r:" + r + "deg;--k:" + (z ? 16 : 7) +
        ";--dl:" + (i * 85) + "ms;--d:" + (5.5 + (i % 3) * 1.3) + "s;--o:-" + (i * 1.7).toFixed(1) + "s";
      d.innerHTML = '<span class="amb__p"><img src="assets/img/n-' + n + '.webp" alt="" decoding="async"></span>';
      if (z) amb.front.appendChild(d); else amb.back.insertBefore(d, amb.haze);
    };
    (sc.notes || []).forEach(function (n, i) {
      var s = slots[i]; if (!s || !n) return;
      var x = Math.max(-(lim - s.s / 2), Math.min(lim - s.s / 2, s.x * spread));   // nunca fuera de la pantalla
      var cy = sr.top + amb.by - s.y * amb.bh, hs = s.s * amb.bh * 0.55;
      cols.forEach(function (r) {
        if (cy + hs < r.top || cy - hs > r.bottom) return;
        if (r.right < cx) x = Math.max(x, (r.right + 12 - cx) / amb.bh + s.s / 2);
        else x = Math.min(x, (r.left - 12 - cx) / amb.bh - s.s / 2);
      });
      var z = s.z && Math.abs(x) < half + s.s * 0.3 ? 0 : s.z;                      // si no cabe al lado, asoma por detrás: nunca tapa el producto
      if (!z && Math.abs(x) + s.s / 2 - half < s.s * (mq.matches ? 0.72 : 0.4)) {   // en celular, medio escondida no sirve: va a la fila de arriba                         // y si casi no se vería, no va al lado
        up.push({ n: n, i: i, r: s.r, x: x, s: s, side: Math.abs(x) + s.s / 2 - half >= s.s * 0.4 });
        return;
      }
      put(n, i, x, s.y, s.s, s.r, z);
    });
    // en celular van en fila sobre el frasco, sin taparlo (las principales al centro)
    if (up.length) {
      // alto real de la foto dentro de su puesto (las anchas no lo llenan) y espacio libre a lo ancho (sin las miniaturas de vistas)
      var us = !mq.matches ? 0.15 : up.length > 4 ? 0.145 : 0.17, top = ready && amb.rbh && im.offsetHeight ? Math.max(0.4, Math.min(1.3, im.offsetHeight / amb.rbh)) : 1;
      var uy = top + us * 0.5 + 0.03, x0 = -(lim - us / 2), x1 = lim - us / 2;
      var uTop = sr.top + amb.by - (uy + 0.05 + us * 0.5) * amb.bh, uBot = sr.top + amb.by - (uy - us * 0.5) * amb.bh;
      var bk = $(".fx-back", amb.ui), obs = cols.slice();
      if (bk && bk.offsetWidth) obs.push(bk.getBoundingClientRect());
      obs.forEach(function (r) {
        if (uBot < r.top || uTop > r.bottom) return;
        if (r.left > cx) x1 = Math.min(x1, (r.left - 10 - cx) / amb.bh - us / 2); else x0 = Math.max(x0, (r.right + 10 - cx) / amb.bh + us / 2);
      });
      var fit = Math.max(1, Math.floor((x1 - x0) / (us * 0.95)) + 1);
      if (up.length > fit) {                                 // si no caben todas en la fila, las demás asoman por el costado, detrás del frasco
        up.slice(0, up.length - fit).forEach(function (u) { if (u.side) put(u.n, u.i, u.x, u.s.y, u.s.s, u.r, 0); });
        up = up.slice(-fit);
      }
      var gap = up.length > 1 ? Math.min(0.26, (x1 - x0) / (up.length - 1)) : 0, mid = Math.max(x0 + gap * (up.length - 1) / 2, Math.min(x1 - gap * (up.length - 1) / 2, 0));
      up.forEach(function (u, k) {
        put(u.n, u.i, mid + (k - (up.length - 1) / 2) * gap, uy + (k % 2 ? 0.05 : 0), us, u.r, 1);
      });
    }
    // la foto puede cambiar de tamaño un instante después (al quedar al frente): si cambió, se acomodan de nuevo antes de mostrarse
    var mw = im ? im.offsetWidth : 0, mh = im ? im.offsetHeight : 0;
    clearTimeout(amb.tM);
    amb.tM = setTimeout(function () {
      if (amb.sc !== sc || mode !== "focus" || !cur || !im || $("img", cur) !== im) return;
      if (Math.abs(im.offsetWidth - mw) > 2 || Math.abs(im.offsetHeight - mh) > 2) ambBuild(sc, 40);
    }, Math.max(34, (wait || 60) - 50));
    clearTimeout(amb.tIn);
    amb.tIn = setTimeout(function () { if (amb.sc === sc) { amb.back.classList.add("is-in"); amb.front.classList.add("is-in"); } }, wait || 60);
  }
  function ambRe(im) {
    if (!amb || !amb.sc || !im) return;
    var sc = amb.sc;
    var go = function () { im._ambRe = 0; if (mode === "focus" && cur && $("img", cur) === im && amb.sc === sc) ambBuild(sc, 40); };
    if (im._ambRe) return;
    im._ambRe = 1;
    if (im.complete && im.naturalWidth > 0) setTimeout(go, 60);
    else { im.addEventListener("load", function () { setTimeout(go, 30); }, { once: true }); im.addEventListener("error", function () { im._ambRe = 0; }, { once: true }); }
  }
  function ambFog(soft) {
    var f = amb.fog;
    if (!soft) fogT0 = performance.now();
    f.classList.remove("is-go", "is-soft"); void f.offsetWidth;
    f.classList.add("is-go"); if (soft) f.classList.add("is-soft");
    clearTimeout(amb.tFog);
    amb.tFog = setTimeout(function () { f.classList.remove("is-go", "is-soft"); }, 1500);
  }
  // al entrar a la vitrina desde la mesa
  function ambOpen(it) {
    if (!amb) return;
    clearTimeout(swapT); clearTimeout(amb.tB); swapTo = swapWorld = null;
    amb.ui.classList.remove("is-fogging");
    ambOut();
    ambFog(true);
    amb.tB = setTimeout(function () { if (mode === "focus" && cur === it) { ambBuild(ambScene(it), 120); ambWarm(); } }, 420);
  }
  function ambClose() {
    if (!amb) return;
    clearTimeout(swapT); clearTimeout(amb.tB); clearTimeout(amb.tIn); swapTo = swapWorld = null;
    amb.ui.classList.remove("is-fogging");
    ambOut();
    amb.tB = setTimeout(function () { if (mode !== "focus") ambBuild(null); }, 260);
  }
  // pasa a otro perfume (w = mundo, si hay que cambiarlo). La neblina sube, y cuando tapa todo se hace el cambio
  function goTo(it, w) {
    if (!it) return;
    if (mode !== "focus" || !amb) {
      if (mode === "focus") closeFocus();
      if (w && w !== world) { world = w; applyFilter("all"); }
      openFocus(it);
      return;
    }
    if (it === cur && !swapTo && (!w || w === world)) return;
    swapTo = it; swapWorld = w || null;
    if (performance.now() - fogT0 < FOG_PEAK) return;       // la neblina ya viene subiendo: solo cambia el destino
    ambFog(false);
    ambOut();
    amb.ui.classList.add("is-fogging", "was-fogged");
    clearTimeout(swapT);
    swapT = setTimeout(swapNow, FOG_PEAK);
  }
  function swapNow() {
    var to = swapTo, w = swapWorld; swapTo = swapWorld = null;
    if (!to || mode !== "focus") { amb.ui.classList.remove("is-fogging"); return; }
    resetView();
    if (w && w !== world) { world = w; applyFilter("all"); }
    else if (vis.indexOf(to) < 0 || to.classList.contains("is-off")) showOnTable(to);
    cur = to; tween = null; vel = 0;
    setTh(vis.indexOf(to) * G.step); front = null;
    fill(); render();
    ambBuild(ambScene(to), 330);
    setTimeout(function () { amb.ui.classList.remove("is-fogging"); }, 200);
    ambWarm();
  }
  function initXmas() {
    if (document.documentElement.getAttribute("data-season") !== "navidad") return;
    var stage = $("[data-stage]");
    if (!stage || document.querySelector(".xm-lights")) return;

    // gorrito sobre la tapa del frasco del logo (encabezado, pie y tarjeta de Instagram)
    var hat = xmHat();
    [].forEach.call(document.querySelectorAll(".logo__mark, .ig__av svg"), function (m) {
      var w = document.createElement("span"); w.className = "xm-wrap";
      m.parentNode.insertBefore(w, m); w.appendChild(m); w.insertAdjacentHTML("beforeend", hat);
    });
    // la tarjeta de Instagram muestra su foto de perfil tal cual: fondo negro, frasco blanco con gorro y el nombre debajo
    var av = document.querySelector(".ig__av");
    if (av) av.insertAdjacentHTML("beforeend", '<svg class="xm-igword" aria-hidden="true"><use href="#lp-word"/></svg>');
    [].forEach.call(document.querySelectorAll('.world--gift, .nav a[data-world-link="regalos"], .chip[data-filter="s:1"]'), function (el) {
      if (!el.querySelector(".xm-gift")) el.insertAdjacentHTML("afterbegin", XM_GIFT);
    });

    // guirnaldas: una en el muro de la mesa y una colgando del borde de cada sección
    var draws = [xmGarland(stage, { sag: 44, sagM: 13 })];
    [].forEach.call(document.querySelectorAll("#catalogo, #tienda, .footer"), function (sec) {
      sec.classList.add("xm-host");
      draws.push(xmGarland(sec, { cls: "xm-lights--sec", sag: sec.classList.contains("footer") ? 13 : 30, sagM: 12 }));
    });
    var rt = 0;
    window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { draws.forEach(function (d) { d(); }); }, 180); });

    // nieve: pocos copos, lentos, sobre toda la página; se va en la vista de cerca
    var snow = document.createElement("div");
    snow.className = "xm-snow"; snow.setAttribute("aria-hidden", "true");
    var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var count = window.innerWidth < 761 ? 18 : 40, i;
    for (i = 0; i < count; i++) {
      var f = document.createElement("i"), sz = 1.6 + rnd() * 2.6, dur = 11 + rnd() * 13;
      f.style.cssText = "left:" + (rnd() * 100).toFixed(2) + "%;width:" + sz.toFixed(1) + "px;height:" + sz.toFixed(1) + "px;opacity:" + (.2 + rnd() * .42).toFixed(2) +
        ";animation-duration:" + dur.toFixed(1) + "s;animation-delay:-" + (rnd() * dur).toFixed(1) + "s;--dx:" + ((rnd() - .5) * 110).toFixed(0) + "px" + (sz > 3.4 ? ";filter:blur(1px)" : "");
      snow.appendChild(f);
    }
    document.body.appendChild(snow);
    if ("MutationObserver" in window) {
      new MutationObserver(function () { snow.classList.toggle("is-quiet", stage.classList.contains("is-focus")); }).observe(stage, { attributes: true, attributeFilter: ["class"] });
    }
  }

  function boot() {
    safe(initTable, "table");
    safe(initAmb, "amb");
    safe(initFilters, "filters");
    safe(initCatalog, "catalog");
    safe(initHeader, "header");
    safe(initCart, "cart");
    safe(initReveal, "reveal");
    safe(initXmas, "xmas");
    // enlace directo a un perfume: ?ver=<id> (para compartir uno por WhatsApp o Instagram)
    safe(function () {
      var m = /[?&]ver=([\w-]+)/.exec(location.search); if (!m || !items) return;
      var it = items.filter(function (x) { return x.getAttribute("data-id") === m[1]; })[0];
      if (it) setTimeout(function () { goTo(it); }, 400);
    }, "deeplink");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
