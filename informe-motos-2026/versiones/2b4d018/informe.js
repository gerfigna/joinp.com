/*
  Las motos de 2026: tabs, tooltips and charts of the standalone web report.
  No dependencies. Each chart reads its spec from <script type="application/json"
  id="g-<key>"> (written by herramientas/web.py) and is drawn as SVG at the real
  width of its container, again on resize. Every chart has its data table in the
  page, so the tooltip only adds detail; it never holds the only copy of a value.
  Text from the data is inserted with textContent, never as HTML.
*/
(function () {
  "use strict";

  var SVG = "http://www.w3.org/2000/svg";
  var miles = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" });
  var uno = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
  var NBSP = " ";
  var MINUS = "−";

  function signo(v, texto) {
    if (v > 0 && texto.replace(/[0,.]/g, "") !== "") return "+" + texto;
    return texto.replace("-", MINUS);
  }
  var FORMATOS = {
    n: function (v) { return miles.format(v).replace("-", MINUS); },
    pct: function (v) { return uno.format(v) + NBSP + "%"; },
    var: function (v) { return signo(v, miles.format(v)) + NBSP + "%"; },
    eur: function (v) { return miles.format(v) + NBSP + "€"; }
  };
  var EJE = {
    n: function (v) { return miles.format(v); },
    pct: function (v) { return miles.format(v) + NBSP + "%"; },
    var: function (v) { return signo(v, miles.format(v)) + NBSP + "%"; },
    eur: function (v) { return miles.format(v) + NBSP + "€"; }
  };

  function el(nombre, attrs, padre) {
    var e = document.createElementNS(SVG, nombre);
    for (var k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (padre) padre.appendChild(e);
    return e;
  }
  function texto(padre, x, y, contenido, attrs) {
    var t = el("text", Object.assign({ x: x, y: y }, attrs || {}), padre);
    t.textContent = contenido;
    return t;
  }

  /* Rounded data end, square at the baseline. */
  function barraH(x0, x1, y, h, r) {
    var w = x1 - x0;
    if (w <= 0) return "";
    r = Math.min(r, w, h / 2);
    return "M" + x0 + "," + y + "H" + (x1 - r) + "Q" + x1 + "," + y + " " + x1 + "," + (y + r) +
      "V" + (y + h - r) + "Q" + x1 + "," + (y + h) + " " + (x1 - r) + "," + (y + h) + "H" + x0 + "Z";
  }
  function barraV(x, w, y0, y1, r) {
    var h = Math.abs(y1 - y0);
    if (h < 0.5) return "";
    r = Math.min(r, h, w / 2);
    if (y1 < y0) { // grows up
      return "M" + x + "," + y0 + "V" + (y1 + r) + "Q" + x + "," + y1 + " " + (x + r) + "," + y1 +
        "H" + (x + w - r) + "Q" + (x + w) + "," + y1 + " " + (x + w) + "," + (y1 + r) + "V" + y0 + "Z";
    }
    return "M" + x + "," + y0 + "V" + (y1 - r) + "Q" + x + "," + y1 + " " + (x + r) + "," + y1 +
      "H" + (x + w - r) + "Q" + (x + w) + "," + y1 + " " + (x + w) + "," + (y1 - r) + "V" + y0 + "Z";
  }

  /* Clean ticks: 0 / 10 / 20 ... */
  function escalones(min, max, n) {
    var paso = (max - min) / Math.max(n, 1);
    var p10 = Math.pow(10, Math.floor(Math.log10(paso)));
    var f = paso / p10;
    paso = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p10;
    var ini = Math.floor(min / paso) * paso, fin = Math.ceil(max / paso) * paso;
    var out = [];
    for (var v = ini; v <= fin + paso / 2; v += paso) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }

  function anchoTexto(svg, s, clase) {
    var t = texto(svg, -9999, -9999, s, { "class": clase || "" });
    var w = t.getComputedTextLength();
    svg.removeChild(t);
    return w;
  }

  /* --- tooltip ---------------------------------------------------------------- */

  var tip = document.querySelector(".tip");
  function mostrarTip(lineas, ev) {
    if (!tip) return;
    tip.textContent = "";
    lineas.forEach(function (l, i) {
      var p = document.createElement("p");
      if (typeof l === "string") {
        p.textContent = l;
        if (i === 0) p.className = "tip-titulo";
        else if (i > 1) p.className = "tip-sec";
      } else {
        p.className = "tip-fila " + (l.clase || "");
        var k = document.createElement("i");
        var b = document.createElement("b");
        b.textContent = l.valor;
        var s = document.createElement("span");
        s.textContent = l.nombre;
        p.appendChild(k); p.appendChild(b); p.appendChild(s);
      }
      tip.appendChild(p);
    });
    tip.hidden = false;
    var x = ev.clientX + 14, y = ev.clientY + 14;
    var r = tip.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - 14;
    tip.style.left = Math.max(8, x) + "px";
    tip.style.top = Math.max(8, y) + "px";
  }
  function ocultarTip() { if (tip) tip.hidden = true; }

  function leyenda(cont, items, linea) {
    if (!items || !items.length) return;
    var d = document.createElement("div");
    d.className = "leyenda";
    items.forEach(function (it) {
      var s = document.createElement("span");
      var i = document.createElement("i");
      i.className = it.clase + (linea ? " clave-linea" : "");
      var t = document.createTextNode(it.texto);
      s.appendChild(i); s.appendChild(t);
      d.appendChild(s);
    });
    cont.appendChild(d);
  }

  /* --- line chart ---------------------------------------------------------------- */

  function lineas(cont, g, W) {
    var fmt = FORMATOS[g.formato], ejeFmt = EJE[g.formato];
    leyenda(cont, g.series.map(function (s) { return { clase: s.clase, texto: s.nombre }; }), true);
    var H = Math.round(Math.min(380, Math.max(240, W * 0.5)));
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "presentation" }, cont);
    var todos = [];
    g.series.forEach(function (s) { s.valores.forEach(function (v) { if (v !== null) todos.push(v); }); });
    var min = Math.min.apply(null, todos), max = Math.max.apply(null, todos);
    if (g.formato !== "var") min = Math.min(0, min);
    if (g.cero) { min = Math.min(0, min); max = Math.max(0, max); }
    var ticks = escalones(min, max, H < 280 ? 4 : 5);
    min = ticks[0]; max = ticks[ticks.length - 1];

    var izq = Math.max.apply(null, ticks.map(function (t) { return anchoTexto(svg, ejeFmt(t)); })) + 10;
    var ultimo = g.x.length - 1;
    var etiquetasFin = g.series.map(function (s) { return s.nombre + "  " + fmt(s.valores[ultimo]); });
    var anchoFin = Math.max.apply(null, etiquetasFin.map(function (t) { return anchoTexto(svg, t, "valor"); })) + 14;
    var conEtiquetas = W >= 560;
    var der = conEtiquetas ? anchoFin + 6 : 16;
    var arr = 12, abj = 30;
    var x0 = izq, x1 = W - der, y0 = arr, y1 = H - abj;
    function X(i) { return x0 + (x1 - x0) * (g.x.length === 1 ? 0.5 : i / ultimo); }
    function Y(v) { return y1 - (y1 - y0) * (v - min) / (max - min); }

    ticks.forEach(function (t) {
      el("line", { "class": t === 0 && min < 0 ? "base" : "rejilla", x1: x0, x2: x1, y1: Y(t), y2: Y(t) }, svg);
      texto(svg, x0 - 8, Y(t) + 4, ejeFmt(t), { "text-anchor": "end" });
    });
    var cada = Math.ceil(g.x.length / Math.max(1, Math.floor((x1 - x0) / 46)));
    g.x.forEach(function (l, i) {
      if (i % cada !== 0 && i !== ultimo) return;
      if (i !== ultimo && ultimo - i < cada) return;
      texto(svg, X(i), H - 8, l, { "text-anchor": i === 0 ? "start" : i === ultimo ? "end" : "middle" });
    });
    if (g.marca_x !== null && g.marca_x !== undefined) {
      el("line", { "class": "anotacion", x1: X(g.marca_x), x2: X(g.marca_x), y1: y0 + 18, y2: y1 }, svg);
      if (g.marca_texto) {
        var izquierda = X(g.marca_x) > (x0 + x1) / 2;
        texto(svg, X(g.marca_x) + (izquierda ? -6 : 6), y0 + 10, g.marca_texto,
          { "class": "anotacion-texto", "text-anchor": izquierda ? "end" : "start" });
      }
    }

    g.series.forEach(function (s) {
      var d = "";
      s.valores.forEach(function (v, i) { if (v !== null) d += (d ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); });
      el("path", { "class": "linea " + s.clase, d: d }, svg);
    });

    // end markers and labels; a label that would collide is left to the legend
    var fin = g.series.map(function (s, k) { return { s: s, y: Y(s.valores[ultimo]), k: k }; })
      .sort(function (a, b) { return a.y - b.y; });
    fin.forEach(function (f, j) {
      el("circle", { "class": "punto-halo " + f.s.clase, cx: X(ultimo), cy: f.y, r: 8.5 }, svg);
      el("circle", { "class": "punto " + f.s.clase, cx: X(ultimo), cy: f.y, r: 4.5 }, svg);
      if (!conEtiquetas) return;
      var choca = (j > 0 && f.y - fin[j - 1].y < 16) || (j < fin.length - 1 && fin[j + 1].y - f.y < 16);
      if (choca && j > 0) return;
      var t = texto(svg, X(ultimo) + 11, f.y + 4, "", {});
      var a = el("tspan", { "class": "valor" }, t); a.textContent = fmt(f.s.valores[ultimo]);
      var b = el("tspan", { dx: 6 }, t); b.textContent = f.s.nombre;
    });

    // hover: crosshair snapped to the nearest x, one tooltip with every series
    var cruz = el("line", { "class": "cruz", y1: y0, y2: y1, visibility: "hidden" }, svg);
    var halos = g.series.map(function (s) { return el("circle", { "class": "punto-halo " + s.clase, r: 9, visibility: "hidden" }, svg); });
    var marcas = g.series.map(function (s) { return el("circle", { "class": "punto " + s.clase, r: 5, visibility: "hidden" }, svg); });
    var capa = el("rect", { x: x0 - 6, y: 0, width: x1 - x0 + 12, height: H, fill: "transparent" }, svg);
    function mover(ev) {
      var r = svg.getBoundingClientRect();
      var px = (ev.clientX - r.left) * W / r.width;
      var i = Math.max(0, Math.min(ultimo, Math.round((px - x0) / (x1 - x0) * ultimo)));
      cruz.setAttribute("x1", X(i)); cruz.setAttribute("x2", X(i)); cruz.setAttribute("visibility", "visible");
      var filas = [g.x_titulo ? g.x_titulo + ": " + g.x[i] : g.x[i]];
      g.series.forEach(function (s, k) {
        var v = s.valores[i];
        if (v === null) {
          halos[k].setAttribute("visibility", "hidden");
          marcas[k].setAttribute("visibility", "hidden");
          return;
        }
        halos[k].setAttribute("cx", X(i)); halos[k].setAttribute("cy", Y(v)); halos[k].setAttribute("visibility", "visible");
        marcas[k].setAttribute("cx", X(i)); marcas[k].setAttribute("cy", Y(v)); marcas[k].setAttribute("visibility", "visible");
        filas.push({ clase: s.clase, valor: fmt(v), nombre: s.nombre + (s.antes ? " (" + fmt(s.antes[i]) + " en " + g.antes + ")" : "") });
      });
      mostrarTip(filas, ev);
    }
    capa.addEventListener("pointermove", mover);
    capa.addEventListener("pointerdown", mover);
    capa.addEventListener("pointerleave", function () {
      cruz.setAttribute("visibility", "hidden");
      halos.forEach(function (h) { h.setAttribute("visibility", "hidden"); });
      marcas.forEach(function (m) { m.setAttribute("visibility", "hidden"); });
      ocultarTip();
    });
  }

  /* --- horizontal bars ---------------------------------------------------------- */

  function filaHover(svg, grupo, x, y, w, h, lineasTip) {
    var hit = el("rect", { "class": "fila-hit", x: x, y: y, width: w, height: h }, grupo);
    hit.addEventListener("pointermove", function (ev) { grupo.classList.add("activa"); mostrarTip(lineasTip, ev); });
    hit.addEventListener("pointerleave", function () { grupo.classList.remove("activa"); ocultarTip(); });
    return hit;
  }

  function barras(cont, g, W) {
    var fmt = FORMATOS[g.formato];
    leyenda(cont, g.leyenda, false);
    var svg = el("svg", { viewBox: "0 0 10 10" }, cont);
    var encima = W < 480;
    var izq = encima ? 0 : Math.max.apply(null, g.filas.map(function (f) { return anchoTexto(svg, f.etiqueta, "etiqueta-fila"); })) + 12;
    var finTexto = Math.max.apply(null, g.filas.map(function (f) { return anchoTexto(svg, fmt(f.valor), "valor") + (f.nota ? anchoTexto(svg, f.nota) + 10 : 0); })) + 16;
    var alto = encima ? 44 : 30, grosor = encima ? 14 : 16;
    var H = g.filas.length * alto + 8;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    var max = Math.max.apply(null, g.filas.map(function (f) { return f.valor; }));
    var x1 = W - finTexto;
    function X(v) { return izq + (x1 - izq) * v / max; }
    g.filas.forEach(function (f, i) {
      var y = i * alto + (encima ? 20 : (alto - grosor) / 2);
      var grp = el("g", { "class": f.clase }, svg);
      filaHover(svg, grp, 0, i * alto, W, alto, f.tip);
      el("path", { "class": "barra", d: barraH(izq, X(f.valor), y, grosor, 4) }, grp);
      if (encima) texto(grp, 0, y - 6, f.etiqueta, { "class": "etiqueta-fila" });
      else texto(grp, izq - 10, y + grosor / 2 + 5, f.etiqueta, { "class": "etiqueta-fila", "text-anchor": "end" });
      var t = texto(grp, X(f.valor) + 8, y + grosor / 2 + 5, "", {});
      var a = el("tspan", { "class": "valor" }, t); a.textContent = fmt(f.valor);
      if (f.nota) { var b = el("tspan", { dx: 8 }, t); b.textContent = f.nota; }
    });
    el("line", { "class": "base", x1: izq, x2: izq, y1: 0, y2: H }, svg);
  }

  /* --- signed columns ----------------------------------------------------------- */

  function columnas(cont, g, W) {
    var fmt = FORMATOS[g.formato];
    var H = Math.round(Math.min(320, Math.max(220, W * 0.42)));
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H }, cont);
    var vals = g.filas.map(function (f) { return f.valor; });
    var ticks = escalones(Math.min(0, Math.min.apply(null, vals)), Math.max(0, Math.max.apply(null, vals)), 4);
    var min = ticks[0], max = ticks[ticks.length - 1];
    var ejeFmt = EJE[g.formato];
    var izq = Math.max.apply(null, ticks.map(function (t) { return anchoTexto(svg, ejeFmt(t)); })) + 10;
    var x0 = izq, x1 = W - 10, y0 = 20, y1 = H - 28;
    function Y(v) { return y1 - (y1 - y0) * (v - min) / (max - min); }
    ticks.forEach(function (t) {
      el("line", { "class": t === 0 ? "base" : "rejilla", x1: x0, x2: x1, y1: Y(t), y2: Y(t) }, svg);
      texto(svg, x0 - 8, Y(t) + 4, ejeFmt(t), { "text-anchor": "end" });
    });
    var hueco = (x1 - x0) / g.filas.length;
    var w = Math.min(24, hueco * 0.62);
    // every value is labelled when there is room; otherwise only the marked ones
    var etiquetar = hueco >= 34;
    // axis labels: every other one when they would touch, always the last one
    var cadaEje = hueco < 38 ? 2 : 1;
    var ultimaFila = g.filas.length - 1;
    g.filas.forEach(function (f, i) {
      var cx = x0 + hueco * (i + 0.5);
      var grp = el("g", { "class": f.clase || (f.valor >= 0 ? "s-pos" : "s-neg") }, svg);
      filaHover(svg, grp, x0 + hueco * i, 0, hueco, H, f.tip);
      el("path", { "class": "barra", d: barraV(cx - w / 2, w, Y(0), Y(f.valor), 4) }, grp);
      if (i === ultimaFila || (i % cadaEje === 0 && ultimaFila - i >= cadaEje)) {
        // a crowded last label is aligned to the right edge of its slot, so it does not run off the chart
        var alFinal = i === ultimaFila && cadaEje > 1;
        texto(grp, alFinal ? x0 + hueco * (i + 1) : cx, H - 8, f.etiqueta, { "text-anchor": alFinal ? "end" : "middle" });
      }
      if (etiquetar || f.destacar) {
        var yv = f.valor >= 0 ? Y(f.valor) - 6 : Y(f.valor) + 15;
        texto(grp, cx, yv, fmt(f.valor), { "class": "valor", "text-anchor": "middle" });
      }
    });
  }

  /* --- grouped horizontal bars -------------------------------------------------- */

  function grupos(cont, g, W) {
    var fmt = FORMATOS[g.formato];
    leyenda(cont, g.leyenda, false);
    var svg = el("svg", { viewBox: "0 0 10 10" }, cont);
    var encima = W < 480;
    var izq = encima ? 0 : Math.max.apply(null, g.grupos.map(function (x) { return anchoTexto(svg, x.etiqueta, "etiqueta-fila"); })) + 12;
    var grosor = 14, gap = 2, n = g.grupos[0].valores.length;
    var alto = n * (grosor + gap) + (encima ? 34 : 18);
    var H = g.grupos.length * alto + 6;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    var max = 0;
    g.grupos.forEach(function (x) { x.valores.forEach(function (v) { max = Math.max(max, v.valor); }); });
    var x1 = W - anchoTexto(svg, fmt(max), "valor") - 18;
    function X(v) { return izq + (x1 - izq) * v / max; }
    g.grupos.forEach(function (gr, i) {
      var top = i * alto + (encima ? 22 : 9);
      if (encima) texto(svg, 0, top - 7, gr.etiqueta, { "class": "etiqueta-fila" });
      else texto(svg, izq - 10, top + (n * (grosor + gap)) / 2 + 4, gr.etiqueta, { "class": "etiqueta-fila", "text-anchor": "end" });
      gr.valores.forEach(function (v, k) {
        var y = top + k * (grosor + gap);
        var grp = el("g", { "class": v.clase }, svg);
        filaHover(svg, grp, 0, y - gap / 2, W, grosor + gap, v.tip);
        el("path", { "class": "barra", d: barraH(izq, X(v.valor), y, grosor, 4) }, grp);
        texto(grp, X(v.valor) + 8, y + grosor / 2 + 4.5, fmt(v.valor), { "class": "valor" });
      });
    });
    el("line", { "class": "base", x1: izq, x2: izq, y1: 0, y2: H }, svg);
  }

  /* --- 100 % stacked bars -------------------------------------------------------- */

  function apiladas(cont, g, W) {
    leyenda(cont, g.leyenda, false);
    var svg = el("svg", { viewBox: "0 0 10 10" }, cont);
    var encima = W < 560;
    var izq = encima ? 0 : Math.max.apply(null, g.filas.map(function (f) { return anchoTexto(svg, f.etiqueta, "etiqueta-fila"); })) + 12;
    var grosor = 22, alto = encima ? 50 : 34;
    var H = g.filas.length * alto + 4;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    var x1 = W - 8;
    g.filas.forEach(function (f, i) {
      var y = i * alto + (encima ? 22 : (alto - grosor) / 2);
      var total = f.partes.reduce(function (a, p) { return a + p.valor; }, 0);
      var grp = el("g", {}, svg);
      filaHover(svg, grp, 0, i * alto, W, alto, f.tip);
      if (encima) texto(grp, 0, y - 6, f.etiqueta, { "class": "etiqueta-fila" });
      else texto(grp, izq - 10, y + grosor / 2 + 5, f.etiqueta, { "class": "etiqueta-fila", "text-anchor": "end" });
      var x = izq;
      f.partes.forEach(function (p, k) {
        var w = (x1 - izq) * p.valor / total;
        var ancho = Math.max(0, w - (k < f.partes.length - 1 ? 2 : 0));
        if (ancho > 0) {
          var r = Math.min(4, ancho / 2);
          el("rect", { "class": "barra " + p.clase, x: x, y: y, width: ancho, height: grosor, rx: r }, grp);
          var etq = miles.format(100 * p.valor / total) + NBSP + "%";
          if (k === 0 && ancho > anchoTexto(svg, etq, "dentro") + 14) {
            texto(grp, x + 7, y + grosor / 2 + 4.5, etq, { "class": "dentro" });
          }
        }
        x += w;
      });
    });
  }

  var TIPOS = { lineas: lineas, barras: barras, columnas: columnas, grupos: grupos, apiladas: apiladas };

  function dibujar(cont) {
    var spec = document.getElementById("g-" + cont.dataset.grafico);
    if (!spec) return;
    var g = JSON.parse(spec.textContent);
    var W = Math.round(cont.clientWidth);
    if (!W || cont._ancho === W) return;
    cont._ancho = W;
    cont.textContent = "";
    TIPOS[g.tipo](cont, g, W);
  }

  var lienzos = Array.prototype.slice.call(document.querySelectorAll(".grafico-lienzo"));
  function todos() { lienzos.forEach(dibujar); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { lienzos.forEach(function (c) { c._ancho = 0; }); todos(); });
  todos();
  if ("ResizeObserver" in window) {
    var ro = new ResizeObserver(function (entradas) { entradas.forEach(function (e) { dibujar(e.target); }); });
    lienzos.forEach(function (c) { ro.observe(c); });
  } else {
    window.addEventListener("resize", todos);
  }
  window.addEventListener("scroll", ocultarTip, { passive: true });

  /* --- tabs (WAI-ARIA tabs pattern, manual activation by click, arrows move) --- */

  Array.prototype.forEach.call(document.querySelectorAll("[data-pestanas]"), function (caja) {
    var botones = Array.prototype.slice.call(caja.querySelectorAll('[role="tab"]'));
    function activar(b, foco) {
      botones.forEach(function (x) {
        var sel = x === b;
        x.setAttribute("aria-selected", sel ? "true" : "false");
        x.tabIndex = sel ? 0 : -1;
        document.getElementById(x.getAttribute("aria-controls")).hidden = !sel;
      });
      if (foco) b.focus();
      b.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    botones.forEach(function (b, i) {
      b.addEventListener("click", function () { activar(b, false); });
      b.addEventListener("keydown", function (ev) {
        var j = null;
        if (ev.key === "ArrowRight") j = (i + 1) % botones.length;
        else if (ev.key === "ArrowLeft") j = (i - 1 + botones.length) % botones.length;
        else if (ev.key === "Home") j = 0;
        else if (ev.key === "End") j = botones.length - 1;
        if (j !== null) { ev.preventDefault(); activar(botones[j], true); }
      });
    });
  });

  /* --- the route: reading progress and the current stop in the index --------- */

  var ruta = document.querySelector(".indice-nav");
  if (ruta) {
    var barra = ruta.querySelector(".progreso-lectura");
    var enlaces = Array.prototype.slice.call(ruta.querySelectorAll('a[href^="#"]'));
    var paradas = enlaces.map(function (a) {
      var id = a.getAttribute("href").slice(1);
      return { a: a, el: id === "top" ? document.body : document.getElementById(id) };
    }).filter(function (p) { return p.el; });
    var pendiente = false;
    var actualizar = function () {
      pendiente = false;
      var doc = document.documentElement;
      var total = doc.scrollHeight - window.innerHeight;
      if (barra) barra.style.setProperty("--progreso", total > 0 ? Math.min(1, window.scrollY / total).toFixed(4) : "0");
      // the current stop is the last one whose top has passed a third of the viewport
      var linea = window.innerHeight / 3, k = 0;
      var tops = paradas.map(function (p) { return p.el === document.body ? -Infinity : p.el.getBoundingClientRect().top; });
      tops.forEach(function (t, i) { if (t <= linea) k = i; });
      var actual = paradas[k];
      // vertical route: the travelled part reaches the current stop and runs on towards the next one
      if (barra) {
        var base = barra.getBoundingClientRect().top;
        var centro = function (p) { var r = p.a.getBoundingClientRect(); return r.top + r.height / 2 - base; };
        var y = centro(actual);
        if (k + 1 < paradas.length && isFinite(tops[k])) {
          var f = (linea - tops[k]) / Math.max(1, tops[k + 1] - tops[k]);
          y += Math.max(0, Math.min(1, f)) * (centro(paradas[k + 1]) - y);
        }
        barra.style.setProperty("--recorrido", Math.max(0, y).toFixed(1) + "px");
      }
      var visto = true;
      paradas.forEach(function (p) {
        var es = p === actual;
        if (es) visto = false;
        p.a.classList.toggle("activo", es);
        p.a.classList.toggle("pasado", visto && !es);
        if (es) p.a.setAttribute("aria-current", "location"); else p.a.removeAttribute("aria-current");
      });
      // in the top bar layout the index scrolls sideways: keep the current stop in view
      var nav = ruta;
      if (nav.scrollWidth > nav.clientWidth + 1) {
        var r = actual.a.getBoundingClientRect(), n = nav.getBoundingClientRect();
        if (r.left < n.left || r.right > n.right) nav.scrollLeft += r.left - n.left - 24;
      }
    };
    window.addEventListener("scroll", function () {
      if (!pendiente) { pendiente = true; window.requestAnimationFrame(actualizar); }
    }, { passive: true });
    window.addEventListener("resize", actualizar);
    actualizar();
  }
})();
