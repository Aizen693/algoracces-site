/* argos-oeil.js : figure d'Argos pour l'en-tête de /argos/.
 *
 * 09/12/2026 : l'éventail de plumes (04/11) est remplacé par l'œil d'Argos actif, le même que celui de l'outil
 * (/argos/recherche/, shared/argos-jarvis.js) : la page qui présente Argos et l'outil se ressemblent.
 * Cent points en couronne (les cent yeux), des graduations en lente rotation, deux arcs de balayage, un spectre
 * radial, et l'œil au centre. Au repos il respire ; toutes les huit secondes environ il « corrèle » deux secondes
 * (balayage rapide, couronne qui s'allume en vague). La pupille suit le pointeur, l'œil cligne de temps en temps.
 * Dessin entièrement généré. Immobile si l'utilisateur réduit les animations, à l'arrêt hors de l'écran.
 * Usage : <canvas class="argos-oeil" aria-hidden="true"></canvas> dans la page, puis ce script.
 */
(function () {
  'use strict';
  var toile = document.querySelector('canvas.argos-oeil');
  if (!toile || !toile.getContext) return;
  var g = toile.getContext('2d');
  var calmes = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ENCRE = '242,242,244', NUIT = '#0F1013';
  var T = 0, dpr = 1, boucle = 0, visible = true, debut = performance.now();
  var regard = { x: 0, y: 0 }, cible = { x: 0, y: 0 };
  var ph = { grad: 0, arc: 0, vague: 0, tir: 0, der: 0 };   /* phases cumulées, en radians */

  function col(a) { return 'rgba(' + ENCRE + ',' + a + ')'; }
  function taille() {
    var r = toile.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    T = Math.max(1, Math.round(Math.min(r.width, r.height)));
    toile.width = Math.round(r.width * dpr); toile.height = Math.round(r.height * dpr);
  }
  /* corrélation : 0 au repos, 1 pendant la vague (montée et descente douces) */
  function calculDe(s) {
    var c = (s % 8.5) - 5.5; if (c < 0) return 0;
    return Math.sin(Math.min(1, c / 3) * Math.PI);
  }
  function dessiner(s) {
    var r = toile.getBoundingClientRect(), W = r.width, Hh = r.height;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh); g.lineCap = 'round';
    var cx = W / 2, cy = Hh / 2, R = T * 0.44, i, a;
    var k = calmes ? 0 : calculDe(s);

    /* les cent yeux, en couronne : une respiration au repos, une vague qui tourne pendant la corrélation */
    for (i = 0; i < 100; i++) {
      a = -Math.PI / 2 + i / 100 * Math.PI * 2;
      var repos = 0.12 + 0.1 * Math.sin(s * 1.2 + i * 0.35);
      var vague = Math.pow(Math.max(0, Math.cos(a - ph.vague)), 10) + Math.pow(Math.max(0, Math.cos(a + Math.PI - ph.vague)), 10);
      var act = Math.max(0, Math.min(1, repos * (1 - k) + vague * k));
      g.fillStyle = col(0.16 + 0.84 * act);
      g.beginPath(); g.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, T * 0.0035 + act * T * 0.0055, 0, Math.PI * 2); g.fill();
    }
    /* graduations */
    g.save(); g.translate(cx, cy); g.rotate(ph.grad);
    for (i = 0; i < 120; i++) {
      a = i / 120 * Math.PI * 2; var long = i % 10 === 0;
      g.strokeStyle = col(long ? 0.5 : 0.18); g.lineWidth = long ? 1.2 : 1;
      g.beginPath(); g.moveTo(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86); g.lineTo(Math.cos(a) * R * (long ? 0.8 : 0.835), Math.sin(a) * R * (long ? 0.8 : 0.835)); g.stroke();
    }
    g.restore();
    /* deux arcs de balayage */
    var ang = -ph.arc;
    g.lineWidth = 2; g.strokeStyle = col(0.4 + 0.45 * k);
    [0, Math.PI].forEach(function (d) { g.beginPath(); g.arc(cx, cy, R * 0.92, ang + d, ang + d + 0.5 + 0.4 * k); g.stroke(); });
    /* spectre radial */
    var B = 84, r0 = R * 0.5;
    g.lineWidth = 1.6;
    for (i = 0; i < B; i++) {
      a = -Math.PI / 2 + i / B * Math.PI * 2;
      var val = (0.04 + 0.03 * Math.sin(s * 1.2 + i * 0.4)) * (1 - k) + (0.1 + 0.08 * Math.sin(s * 2.5 + i * 0.5)) * k;
      var l = R * (0.015 + 0.26 * Math.min(1, val * 1.3));
      g.strokeStyle = col(0.35 + 0.6 * Math.min(1, val * 1.5));
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + l), cy + Math.sin(a) * (r0 + l)); g.stroke();
    }
    /* cercles intérieurs */
    g.lineWidth = 1; g.strokeStyle = col(0.22);
    g.beginPath(); g.arc(cx, cy, r0 * 0.94, 0, Math.PI * 2); g.stroke();
    g.setLineDash([2, 6]); g.lineDashOffset = -ph.tir; g.beginPath(); g.arc(cx, cy, r0 * 0.78, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    /* l'œil : il cligne de temps en temps, la pupille suit le pointeur */
    var cl = s % 6.3, ouv = calmes ? 1 : (cl < 0.16 ? Math.abs(cl - 0.08) / 0.08 : 1);
    var w = r0 * 0.7, h = r0 * 0.36 * (0.15 + 0.85 * ouv);
    var forme = function () { g.beginPath(); g.moveTo(cx - w, cy); g.quadraticCurveTo(cx, cy - h * 2, cx + w, cy); g.quadraticCurveTo(cx, cy + h * 2, cx - w, cy); g.closePath(); };
    g.lineWidth = 2; g.strokeStyle = col(0.95); g.fillStyle = NUIT; forme(); g.fill(); g.stroke();
    g.save(); forme(); g.clip();
    var ir = r0 * 0.27, ox = regard.x * w * 0.32, oy = regard.y * h * 0.35;
    g.strokeStyle = col(0.9); g.beginPath(); g.arc(cx + ox, cy + oy, ir, 0, Math.PI * 2); g.stroke();
    if (k > 0.05) { g.globalAlpha = k; g.setLineDash([3, 4]); g.lineDashOffset = ph.tir * 1.5; g.beginPath(); g.arc(cx + ox, cy + oy, ir * 0.72, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    g.fillStyle = col(1); g.beginPath(); g.arc(cx + ox, cy + oy, ir * 0.34, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function image(now) {
    boucle = 0; if (!visible || document.hidden) return;
    regard.x += (cible.x - regard.x) * 0.08; regard.y += (cible.y - regard.y) * 0.08;
    var s = (now - debut) / 1000, dt = Math.min(0.05, ph.der ? s - ph.der : 0), k = calmes ? 0 : calculDe(s); ph.der = s;
    /* vitesses lentes et posées : une graduation fait le tour en ~5 min au repos, les arcs en ~70 s */
    ph.grad += dt * (0.02 + 0.06 * k); ph.arc += dt * (0.09 + 0.35 * k); ph.vague += dt * 0.9; ph.tir += dt * (4 + 8 * k);
    dessiner(s);
    if (!calmes) boucle = requestAnimationFrame(image);
  }
  function relancer() { if (!boucle) boucle = requestAnimationFrame(image); }

  window.addEventListener('pointermove', function (e) {
    var r = toile.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy) || 1, f = Math.min(1, d / 500);
    cible.x = dx / d * f; cible.y = dy / d * f;
    if (calmes) relancer();
  }, { passive: true });
  window.addEventListener('resize', function () { taille(); relancer(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) relancer(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) relancer(); }).observe(toile);
  taille(); relancer();
})();
