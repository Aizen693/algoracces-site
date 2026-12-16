/* Algor Acces · comportement commun v5 : navigation, menu, recherche, bandeau de veille,
   typographie française. Aucune dépendance. */
(function () {
  'use strict';
  var d = document;
  var reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  /* Espace fine insécable avant : ; ? ! */
  var fr = function (s) { return String(s == null ? '' : s).replace(/[  ]([:;?!])(?=\s|$)/g, ' $1'); };
  window.V5 = { esc: esc, fr: fr, reduit: reduit };

  function typo(root) {
    var w = d.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentNode && n.parentNode.nodeName;
        if (p === 'SCRIPT' || p === 'STYLE' || p === 'TEXTAREA' || p === 'CODE' || p === 'PRE') return NodeFilter.FILTER_REJECT;
        return /[  ][:;?!]/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    var n, todo = [];
    while ((n = w.nextNode())) todo.push(n);
    todo.forEach(function (t) { t.nodeValue = fr(t.nodeValue); });
  }
  window.V5.typo = typo;


  /* Trame de plan (fond des surfaces de nuit) : cellules sur un module fixe, intersections
     cerclées, quelques cellules hachurées, règle graduée en pixels sur le bord gauche. */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function trame(host) {
    var svg = d.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'v5-trame'); svg.setAttribute('aria-hidden', 'true');
    host.insertBefore(svg, host.firstChild);
    var hach = (host.getAttribute('data-hachures') || '3,1;4,1;2,3').split(';').map(function (c) { return c.split(',').map(Number); });
    function dessiner() {
      var w = host.clientWidth, H = host.clientHeight, h = H; if (!w || !H) return;
      var cell = w < 700 ? 124 : 200, ox = w < 700 ? 16 : 24, oy = (host.getAttribute('data-trame-top') | 0) || (w < 700 ? 88 : 104);
      /* La trame s'arrête au-dessus d'une carte ([data-trame-stop]) : jamais de cases sur une carte */
      var stop = host.querySelector('[data-trame-stop]'), rows;
      if (stop) {
        rows = Math.max(0, Math.floor((stop.getBoundingClientRect().top - host.getBoundingClientRect().top - 16 - oy) / cell));
        h = oy + rows * cell + 1;
      } else rows = Math.ceil((h - oy) / cell);
      var cols = Math.ceil((w - ox) / cell), o = [];
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + H); svg.setAttribute('width', w); svg.setAttribute('height', H);
      o.push('<defs><pattern id="v5h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,.07)" stroke-width="1"/></pattern></defs>');
      hach.forEach(function (c) { if (c[0] < cols && c[1] < rows) o.push('<rect x="' + (ox + c[0] * cell) + '" y="' + (oy + c[1] * cell) + '" width="' + cell + '" height="' + cell + '" fill="url(#v5h)"/>'); });
      for (var i = 0; i <= cols; i++) { var x = ox + i * cell + .5; o.push('<line x1="' + x + '" y1="' + (oy - 20) + '" x2="' + x + '" y2="' + h + '" class="l"/>'); }
      for (var j = 0; j <= rows; j++) { var y = oy + j * cell + .5; o.push('<line x1="0" y1="' + y + '" x2="' + w + '" y2="' + y + '" class="l"/>');
        if (j > 0) o.push('<text x="4" y="' + (y - 6) + '" class="t">' + (j * 100) + '</text>'); }
      for (i = 0; i <= cols; i++) for (j = 0; j <= rows; j++) o.push('<circle cx="' + (ox + i * cell + .5) + '" cy="' + (oy + j * cell + .5) + '" r="3.2" class="n"/>');
      svg.innerHTML = o.join('');
      host.__trame = { cell: cell, ox: ox, oy: oy, cols: cols, rows: rows, w: w, h: h + 4 };
    }
    dessiner();
    if (window.ResizeObserver) new ResizeObserver(dessiner).observe(host); else addEventListener('resize', dessiner);
    cases(host);
    var anim = host.getAttribute('data-trame-anim');
    if (anim === 'balayage') balayage(host); else if (anim && !reduit) motifs(host, anim);
  }

  /* Animations propres à chaque page, dessinées sur un calque SVG sous le texte :
     « recoupement » (méthodologie) : des nœuds se relient par des traits qui se dessinent, comme des sources croisées ;
     « niveaux » (offres) : des colonnes de cases hachurées montent par paliers, comme les niveaux d'offre ;
     « signal » (contact) : des ondes partent d'un nœud, comme une prise de contact. */
  function motifs(host, type) {
    var svg = d.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'v5-motif v5-motif--' + type); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><pattern id="v5m-h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,.22)" stroke-width="1"/></pattern></defs>';
    host.insertBefore(svg, host.firstChild.nextSibling);
    function taille() { var w = host.clientWidth, h = host.clientHeight; svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h); svg.setAttribute('width', w); svg.setAttribute('height', h); }
    taille(); if (window.ResizeObserver) new ResizeObserver(taille).observe(host);
    function el(n, a) { var e = d.createElementNS(SVGNS, n); for (var k in a) e.setAttribute(k, a[k]); svg.appendChild(e); return e; }
    function retirer(e, ms) { setTimeout(function () { e.classList.add('is-out'); setTimeout(function () { e.remove(); }, 900); }, ms); }
    // nœuds de la moitié droite de la trame, là où il n'y a pas de texte
    function noeuds() {
      var g = host.__trame; if (!g) return [];
      var l = [], i0 = Math.ceil(g.cols * (g.w < 700 ? 0 : 0.5));
      for (var i = i0; i <= g.cols; i++) for (var j = 0; j <= g.rows; j++) {
        var x = g.ox + i * g.cell + .5, y = g.oy + j * g.cell + .5;
        if (x < g.w - 8 && y < Math.min(g.h, host.clientHeight) - 8) l.push({ i: i, j: j, x: x, y: y });
      }
      return l;
    }
    function hasard(l) { return l[Math.floor(Math.random() * l.length)]; }

    function recoupement() {
      var l = noeuds(); if (!l.length) return;
      var a = hasard(l), voisins = l.filter(function (n) { var di = Math.abs(n.i - a.i), dj = Math.abs(n.j - a.j); return (di || dj) && di <= 2 && dj <= 2; })
        .sort(function () { return Math.random() - .5; }).slice(0, 2 + Math.floor(Math.random() * 2));
      voisins.forEach(function (b, k) {
        var ln = el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'trait' }), len = Math.hypot(b.x - a.x, b.y - a.y);
        ln.style.strokeDasharray = len; ln.style.strokeDashoffset = len;
        setTimeout(function () { ln.style.strokeDashoffset = 0; }, 60 + k * 260);
        var nb = el('circle', { cx: b.x, cy: b.y, r: 3.4, 'class': 'point' });
        setTimeout(function () { nb.classList.add('is-on'); }, 700 + k * 260);
        retirer(ln, 3200); retirer(nb, 3200);
      });
      var na = el('circle', { cx: a.x, cy: a.y, r: 4.2, 'class': 'point point--a is-on' }); retirer(na, 3200);
    }

    function niveaux() {
      var g = host.__trame; if (!g) return;
      var rows = Math.max(1, Math.min(g.rows, Math.floor((Math.min(g.h, host.clientHeight) - g.oy) / g.cell)));
      var i0 = Math.max(Math.ceil(g.cols * (g.w < 700 ? 0 : 0.5)), 0), cols = [];
      for (var i = i0; i < g.cols && cols.length < 3; i++) if (g.ox + (i + 1) * g.cell <= g.w) cols.push(i);
      cols.forEach(function (c, k) {
        var haut = Math.min(rows, k + 1);
        for (var n = 0; n < haut; n++) (function (n) {
          var r = el('rect', { x: g.ox + c * g.cell + 1, y: g.oy + (rows - 1 - n) * g.cell + 1, width: g.cell - 1, height: g.cell - 1, fill: 'url(#v5m-h)', 'class': 'palier' });
          setTimeout(function () { r.classList.add('is-on'); }, 250 + k * 700 + n * 260);
          retirer(r, 4600);
        })(n);
      });
    }

    function signal() {
      var l = noeuds(); if (!l.length) return;
      var a = hasard(l), g = host.__trame;
      el('circle', { cx: a.x, cy: a.y, r: 3.4, 'class': 'point point--a is-on' }).classList.add('ephemere');
      for (var k = 0; k < 3; k++) (function (k) {
        var o = el('circle', { cx: a.x, cy: a.y, r: g.cell * 0.9, 'class': 'onde' });
        o.style.animationDelay = (k * 0.55) + 's';
        setTimeout(function () { o.remove(); }, 3400 + k * 550);
      })(k);
      setTimeout(function () { [].forEach.call(svg.querySelectorAll('.ephemere'), function (e) { e.remove(); }); }, 3200);
    }

    var f = { recoupement: [recoupement, 1500], niveaux: [niveaux, 6200], signal: [signal, 2200] }[type]; if (!f) return;
    function tour() { if (!d.hidden) f[0](); }
    setTimeout(tour, 600); setInterval(tour, f[1]);
  }

  /* Balayage (à propos) : une ligne d'analyse traverse la trame de gauche à droite,
     avec sa coordonnée, et les nœuds de la trame s'allument à son passage. Les cases de veille restent réservées
     à l'accueil et à la page Veille. */
  function balayage(host) {
    if (reduit) return;
    var ligne = d.createElement('span'); ligne.className = 'v5-balayage'; ligne.setAttribute('aria-hidden', 'true'); ligne.innerHTML = '<i></i>';
    host.insertBefore(ligne, host.firstChild.nextSibling);
    var DUREE = 7200, PAUSE = 2400, t0 = null, derniere = -1;
    function allumer(col) {
      var g = host.__trame, svg = host.querySelector('.v5-trame'); if (!g || !svg) return;
      var cx = String(g.ox + col * g.cell + .5);
      [].forEach.call(svg.querySelectorAll('circle.n'), function (c) {
        if (c.getAttribute('cx') !== cx) return;
        c.classList.add('is-on'); setTimeout(function () { c.classList.remove('is-on'); }, 1100);
      });
    }
    function pas(t) {
      var g = host.__trame;
      if (g && !d.hidden) {
        if (t0 === null) t0 = t;
        var p = ((t - t0) % (DUREE + PAUSE)) / DUREE;
        if (p > 1) { ligne.style.opacity = 0; derniere = -1; }
        else {
          var x = g.ox + (g.w - g.ox) * p;
          ligne.style.opacity = 1;
          ligne.style.transform = 'translateX(' + x.toFixed(1) + 'px)';
          ligne.style.top = (g.oy - 20) + 'px'; ligne.style.height = (Math.min(g.h, host.clientHeight) - g.oy + 20) + 'px';
          ligne.firstChild.textContent = 'x ' + String(Math.round(x)).padStart(4, '0');
          var col = Math.round((x - g.ox) / g.cell);
          if (col !== derniere) { derniere = col; allumer(col); }
        }
      }
      requestAnimationFrame(pas);
    }
    requestAnimationFrame(pas);
  }

  /* Cases vivantes : la case sous le pointeur s'éclaire, et des images de la veille s'ouvrent
     dans les cases libres (jamais sous le texte). Clic : ouvre la veille. */
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function cases(host) {
    var calque = d.createElement('div'); calque.className = 'v5-cases'; calque.setAttribute('aria-hidden', 'false');
    host.insertBefore(calque, host.firstChild.nextSibling);
    var survol = d.createElement('span'); survol.className = 'v5-survol'; calque.appendChild(survol);
    var fin = matchMedia('(hover: hover) and (pointer: fine)').matches;

    function caseSous(x, y) {
      var g = host.__trame; if (!g) return null;
      var i = Math.floor((x - g.ox) / g.cell), j = Math.floor((y - g.oy) / g.cell);
      if (i < 0 || j < 0 || i >= g.cols || j >= g.rows) return null;
      return [i, j];
    }
    if (fin) {
      host.addEventListener('pointermove', function (e) {
        var r = host.getBoundingClientRect(), c = caseSous(e.clientX - r.left, e.clientY - r.top), g = host.__trame;
        if (!c) { survol.classList.remove('is-on'); return; }
        survol.style.cssText = 'left:' + (g.ox + c[0] * g.cell) + 'px;top:' + (g.oy + c[1] * g.cell) + 'px;width:' + g.cell + 'px;height:' + g.cell + 'px';
        survol.classList.add('is-on');
      });
      host.addEventListener('pointerleave', function () { survol.classList.remove('is-on'); });
    }

    if (!host.hasAttribute('data-trame-veille')) return;
    var items = [], vivantes = [], minuteur = null, visible = true;
    function libres() {
      var g = host.__trame; if (!g) return [];
      var hr = host.getBoundingClientRect(), bloque = [];
      /* On bloque le contenu réel (lignes de texte, boutons, médias), pas les boîtes pleine largeur */
      var ajoute = function (r) { if (r.width && r.height) bloque.push([r.left - hr.left - 12, r.top - hr.top - 12, r.right - hr.left + 12, r.bottom - hr.top + 12]); };
      [].forEach.call(host.children, function (el) {
        if (el === calque || el.classList.contains('v5-trame') || el.hasAttribute('data-trame-libre')) return;
        if (/^(CANVAS|IMG|VIDEO|FIGURE|UL|OL|DL|FORM)$/.test(el.tagName)) { ajoute(el.getBoundingClientRect()); return; }
        var rg = d.createRange(); rg.selectNodeContents(el);
        [].forEach.call(rg.getClientRects(), ajoute);
        [].forEach.call(el.querySelectorAll('a, button, input, img, canvas, video'), function (x) { ajoute(x.getBoundingClientRect()); });
      });
      /* La barre de navigation (collante) et le bandeau passent au-dessus des premières cases */
      ['nav', 'annonce'].forEach(function (id) { var el = d.getElementById(id); if (el && !el.hidden) { var r = el.getBoundingClientRect(); bloque.push([-1e4, r.top - hr.top - 12, 1e4, r.bottom - hr.top + 12]); } });
      [].forEach.call(host.querySelectorAll('[data-trame-bloque]'), function (el) {
        var r = el.getBoundingClientRect(); bloque.push([r.left - hr.left - 12, r.top - hr.top - 12, r.right - hr.left + 12, r.bottom - hr.top + 12]);
      });
      var out = [];
      for (var i = 0; i < g.cols; i++) for (var j = 0; j < g.rows; j++) {
        var x0 = g.ox + i * g.cell, y0 = g.oy + j * g.cell, x1 = x0 + g.cell, y1 = y0 + g.cell;
        if (x1 > g.w - 4 || y1 > g.h - 4) continue;
        var ok = !bloque.some(function (b) { return x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]; })
          && !vivantes.some(function (v) { return v.i === i && v.j === j; });
        if (ok) out.push([i, j]);
      }
      /* Écarte les cases voisines d'une image déjà ouverte, pour garder de l'air */
      var aere = out.filter(function (c) { return !vivantes.some(function (v) { return Math.abs(v.i - c[0]) <= 1 && Math.abs(v.j - c[1]) <= 1; }); });
      return aere.length ? aere : out;
    }
    function date(dt) { var p = String(dt || '').split('-'); return p.length === 3 ? (+p[2]) + ' ' + MOIS[+p[1] - 1] : ''; }
    function ouvrir() {
      if (!visible || d.hidden || !items.length) return;
      var l = libres(); if (!l.length) return;
      /* Note tirée au hasard parmi celles qui ne sont pas déjà affichées */
      var dispo = items.filter(function (x) { return !vivantes.some(function (v) { return v.it === x; }); });
      if (!dispo.length) return;
      var c = l[Math.floor(Math.random() * l.length)], g = host.__trame, it = dispo[Math.floor(Math.random() * dispo.length)];
      var a = d.createElement('a');
      a.className = 'v5-case' + (it.image ? '' : ' v5-case--lieu');
      a.href = '/veille/?onglet=geo';
      a.style.cssText = 'left:' + (g.ox + c[0] * g.cell + 1) + 'px;top:' + (g.oy + c[1] * g.cell + 1) + 'px;width:' + (g.cell - 1) + 'px;height:' + (g.cell - 1) + 'px';
      a.innerHTML = (it.image ? '<img src="' + esc(it.image) + '" alt="" referrerpolicy="no-referrer" decoding="async" fetchpriority="low">' : '<b>' + esc(it.lieu || it.theatre || '') + '</b>') +
        '<span class="v5-case__t"><i>' + esc(date(it.date)) + (it.lieu && it.image ? ' · ' + esc(it.lieu) : '') + '</i><em>' + esc(fr(it.titre)) + '</em></span>';
      a.setAttribute('aria-label', 'Note de veille : ' + (it.titre || ''));
      var img = a.querySelector('img'); if (img) img.onerror = function () { a.remove(); };
      calque.appendChild(a);
      var v = { i: c[0], j: c[1], el: a, it: it }; vivantes.push(v);
      host.dispatchEvent(new CustomEvent('v5:case', { detail: { el: a, it: it } }));
      requestAnimationFrame(function () { requestAnimationFrame(function () { a.classList.add('is-in'); }); });
      setTimeout(function () {
        if (a.matches(':hover')) { a.addEventListener('pointerleave', function () { fermer(v); }, { once: true }); return; }
        fermer(v);
      }, reduit ? 20000 : 6000 + Math.random() * 4000);
    }
    function fermer(v) {
      v.el.classList.remove('is-in'); v.el.classList.add('is-out');
      host.dispatchEvent(new CustomEvent('v5:case-fin', { detail: { el: v.el } }));
      setTimeout(function () { v.el.remove(); vivantes = vivantes.filter(function (x) { return x !== v; }); }, 700);
    }
    function lancer(data) {
      /* Les notes de la semaine (7 jours avant la plus récente, 14 si la semaine est maigre) */
      var toutes = (data || []).filter(function (it) { return it && it.titre && it.date; });
      if (!toutes.length) return;
      var der = toutes.reduce(function (m, it) { return it.date > m ? it.date : m; }, '');
      var jours = function (n) { var t = new Date(der + 'T00:00:00'); t.setDate(t.getDate() - n); return t.toISOString().slice(0, 10); };
      items = toutes.filter(function (it) { return it.date >= jours(7); });
      if (items.length < 8) items = toutes.filter(function (it) { return it.date >= jours(14); });
      if (!items.length) return;
      var petit = host.clientWidth < 700, max = petit ? 3 : 7;
      var n = reduit ? 2 : (petit ? 2 : 4); for (var q = 0; q < n; q++) setTimeout(ouvrir, 400 + q * 450);
      if (!reduit) minuteur = setInterval(function () { if (vivantes.length < max) ouvrir(); }, 1400);
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe(host);
    /* Les images de veille ne s'ouvrent qu'au premier geste du visiteur (souris, défilement, toucher, clavier) :
       elles ne retardent plus le premier affichage (LCP) et ne recouvrent plus le titre sur mobile. */
    function auPremierGeste(fn) {
      var evs = ['pointermove', 'pointerdown', 'scroll', 'wheel', 'touchstart', 'keydown'], fait = false;
      var go = function () { if (fait) return; fait = true; evs.forEach(function (e) { removeEventListener(e, go, { passive: true }); }); fn(); };
      evs.forEach(function (e) { addEventListener(e, go, { passive: true }); });
    }
    auPremierGeste(function () {
      if (window.V5.veille) lancer(window.V5.veille); else d.addEventListener('v5:veille', function (e) { lancer(e.detail); });
    });
  }
  window.V5.trame = trame;

  /* Cloche de veille (reprise du système de l'accueil React, retiré par la refonte v5 du 22/09) :
     case du header + pastille des notes non lues (propre au navigateur, clé algor-veille-seen)
     + panneau des dernières notes. Titres publics uniquement, jamais l'analyse. */
  var FEED = 'https://lwgrjdpuagnvvzmdbyzb.supabase.co/functions/v1/veille-feed/notifications.json';
  var SEV = { info: ['Signal', '#8C8D93'], alerte: ['Alerte', '#C28A2E'], critique: ['Critique', '#B4323F'] };
  var TH = { sahel: 'Sahel', 'moyen-orient': 'Moyen-Orient', rdc: 'RDC', afrique: 'Afrique Maritime', 'afrique-maritime': 'Afrique Maritime', madagascar: 'Madagascar', 'asie-sud': 'Asie du Sud', cyber: 'Cyber' };
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  /* Veille personnalisée (23/09/2026) : critères du compte (table veille_preferences,
     RLS chacun sa ligne) appliqués au fil de la cloche. Logique pure, réutilisée par
     /compte/veille/ pour l'aperçu. Théâtres = périmètre ; mots-clés, s'il y en a,
     doivent apparaître dans le titre, le résumé ou le lieu ; gravité minimale. */
  var RANG = { info: 0, alerte: 1, critique: 2 };
  var sansAccent = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var MaVeille = {
    correspond: function (it, p) {
      if (!p) return true;
      var src = it.source || 'geo';
      if (p.sources && p.sources.length && p.sources.indexOf(src) < 0) return false;
      if (src === 'cyber') return MaVeille.correspondCyber(it, p);
      if (p.theatres && p.theatres.length && p.theatres.indexOf(it.theatre) < 0) return false;
      if ((RANG[it.severite] || 0) < (RANG[p.severite_min] || 0)) return false;
      if (p.mots && p.mots.length) {
        var txt = ' ' + sansAccent([it.titre, it.resume, it.lieu].join(' ')).replace(/[^a-z0-9]+/g, ' ') + ' ';
        return p.mots.some(function (m) { var k = sansAccent(m).replace(/[^a-z0-9]+/g, ' ').trim(); return k && txt.indexOf(' ' + k) >= 0; });
      }
      return true;
    },
    /* Veille cyber personnalisée (07/11/2026) : pays ciblés et secteurs (au moins un en commun s'il y en a),
       mots-clés propres au cyber (attaquants, logiciels, CVE, sujets), même seuil de gravité que la géo. */
    correspondCyber: function (it, p) {
      if ((RANG[it.severite] || 0) < (RANG[p.severite_min] || 0)) return false;
      var inter = function (a, b) { return !a || !a.length || (b || []).some(function (x) { return a.indexOf(x) >= 0; }); };
      if (!inter(p.cyber_pays, it.pays) || !inter(p.cyber_secteurs, it.secteurs)) return false;
      if (p.cyber_mots && p.cyber_mots.length) {
        var txt = ' ' + sansAccent(it.q || it.titre).replace(/[^a-z0-9]+/g, ' ') + ' ';
        return p.cyber_mots.some(function (m) { var k = sansAccent(m).replace(/[^a-z0-9]+/g, ' ').trim(); return k && txt.indexOf(' ' + k) >= 0; });
      }
      return true;
    },
    resume: function (p) {
      if (!p) return 'OSINT · six théâtres';
      var src = p.sources || ['geo'], bouts = [];
      if (src.indexOf('geo') >= 0 || src.indexOf('radio') >= 0) {
        var t = (p.theatres || []).map(function (x) { return TH[x] || x; });
        bouts.push(t.length ? t.join(', ') : 'six théâtres');
        if (p.mots && p.mots.length) bouts.push(p.mots.length + ' mot' + (p.mots.length > 1 ? 's' : '') + '-clé' + (p.mots.length > 1 ? 's' : ''));
      }
      if (src.indexOf('cyber') >= 0) bouts.push('cyber');
      return bouts.join(' · ');
    },
    /* Rapports cyber (bucket privé zones, premium) en éléments de cloche : fiches OpenCTI (rapports.json)
       + rapports OTX de l'instantané (snapshot.json) absents d'OpenCTI. Gravité : critique si une CVE
       exploitée (KEV) ou CVSS ≥ 9 ; alerte si rançongiciel ou attaquant nommé ; signal sinon. */
    cyber: function (oct, snap) {
      var out = [], vus = {};
      var gravite = function (r, acteurs) {
        if ((r.cves || []).some(function (c) { return c && (c.kev || (c.score || 0) >= 9); })) return 'critique';
        if (/ransom|ran[çc]on/i.test([].concat(r.types || [], r.etiquettes || [], r.malwares || []).join(' ')) || acteurs.length) return 'alerte';
        return 'info';
      };
      var ajouter = function (r, fiche) {
        if (!r || !r.titre || !r.date) return;
        var cle = sansAccent(r.titre_en || r.titre);
        if (vus[cle] || (r.id && vus[r.id])) return;
        vus[cle] = 1; if (r.id) vus[r.id] = 1; if (r.otx) vus[r.otx] = 1;
        var acteurs = r.attaquants || r.acteurs || [];
        out.push({ id: 'cyber-' + r.id, rid: fiche ? r.id : '', theatre: 'cyber', source: 'cyber', date: String(r.date).slice(0, 10),
          titre: r.titre, resume: r.resume || '', lieu: (r.pays || []).slice(0, 2).join(', '), severite: gravite(r, acteurs),
          pays: r.pays || [], secteurs: r.secteurs || [],
          q: [r.titre, r.titre_en, r.resume].concat(acteurs, r.malwares || [], r.outils || [], r.campagnes || [], r.etiquettes || [], r.types || [],
            (r.cves || []).map(function (c) { return c.id; }), r.pays || [], r.secteurs || [], r.organisations || []).join(' ') });
      };
      ((oct && oct.rapports) || []).forEach(function (r) { ajouter(r, true); });
      ((snap && snap.rapports) || []).forEach(function (r) { ajouter(r, false); });
      return out;
    },
    /* Points de la synthèse Radio Sahel (bucket privé, premium) en éléments de cloche :
       gravité « alerte » si un fait de sécurité les fonde, sinon « info ». */
    radio: function (d) {
      var sy = d && d.synthese, cat = {};
      ((d && d.bulletins) || []).forEach(function (b) { (b.faits || []).forEach(function (f) { cat[f.id] = f.categorie; }); });
      return ((sy && sy.points) || []).map(function (pt) {
        return { id: 'radio-' + (pt.faits || []).join('-'), theatre: 'sahel', date: String(sy.date || ''), titre: pt.texte, resume: '', lieu: '',
          severite: (pt.faits || []).some(function (id) { return cat[id] === 'securite'; }) ? 'alerte' : 'info', source: 'radio' };
      });
    }
  };
  window.V5.maVeille = MaVeille;

  /* Session, préférences et plan du compte, si site-auth.js est présent sur la page. */
  function compteVeille() {
    return new Promise(function (ok) {
      var essais = 0;
      (function attendre() {
        var c = window.algorAuth && window.algorAuth.supabase;
        if (!c) { if (++essais < 32) return setTimeout(attendre, 250); return ok(null); }
        c.auth.getSession().then(function (r) {
          var u = r && r.data && r.data.session && r.data.session.user;
          if (!u) return ok(null);
          Promise.all([
            c.from('veille_preferences').select('*').eq('user_id', u.id).maybeSingle(),
            c.from('profiles').select('role, plan').eq('id', u.id).maybeSingle()
          ]).then(function (res) {
            var pr = res[1] && res[1].data;
            ok({ client: c, session: r.data.session, prefs: (res[0] && res[0].data) || null,
              premium: !!pr && (pr.plan === 'premium' || pr.role === 'admin' || pr.role === 'editor') });
          }, function () { ok(null); });
        }, function () { ok(null); });
      })();
    });
  }
  window.V5.compteVeille = compteVeille;

  /* Panneau de la cloche (refait le 04/11/2026) : notes groupées par jour, gravité en repère
     discret (carré de couleur, libellé seulement pour le critique), théâtre et lieu en métadonnée,
     une ligne de résumé public, lu et non lu distingués, filtre par gravité, états vides soignés.
     Le fil ne porte que la date du jour : pas d'heure, donc pas de « il y a 2 h ».
     Lu / non lu : date vue la plus récente (algor-veille-seen, clé historique) + identifiants
     déjà vus ce jour-là (algor-veille-lus), pour qu'une note arrivée le même jour reste neuve. */
  function cloche() {
    var sq = d.querySelector('.nav .sq');
    if (!sq || sq.querySelector('.sq__cloche')) return;
    var stock = {
      lire: function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
      ecrire: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    };
    var etatLu = function () {
      // Sans liste d'identifiants (navigateur venu avant le 04/11), le jour vu compte comme lu en entier.
      var vu = stock.lire('algor-veille-seen'), brut = stock.lire('algor-veille-lus'), ids = null;
      if (brut) { ids = {}; try { (JSON.parse(brut) || []).forEach(function (x) { ids[x] = 1; }); } catch (e) {} }
      return { vu: vu, ids: ids };
    };
    var estNeuf = function (it, e) {
      var dt = String(it.date || '').slice(0, 10);
      return dt > e.vu || (!!e.ids && dt === e.vu && !e.ids[it.id || it.titre]);
    };
    var btn = d.createElement('button');
    btn.type = 'button'; btn.className = 'sq__cloche'; btn.setAttribute('aria-label', 'Fil de veille');
    btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'cloche-panneau');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg><span class="sq__pastille" hidden></span>';
    var rech = d.getElementById('ouvrir-recherche');
    sq.insertBefore(btn, rech && rech.parentNode === sq ? rech : null);
    var pan = d.createElement('aside');
    pan.id = 'cloche-panneau'; pan.className = 'cloche'; pan.setAttribute('aria-label', 'Fil de veille'); pan.hidden = true;
    pan.innerHTML =
      '<div class="cloche__tete">' +
        '<div class="cloche__l1"><span class="cloche__titre">Fil de veille</span><span class="cloche__nl" hidden></span></div>' +
        '<span class="cloche__s">OSINT · six théâtres</span>' +
        '<div class="cloche__filtres" role="group" aria-label="Filtrer par gravité" hidden></div>' +
      '</div>' +
      '<div class="cloche__liste" data-lenis-prevent><p class="cloche__vide">Chargement…</p></div>' +
      '<a class="cloche__pied" href="/veille/?onglet=geo">Toute la veille <span aria-hidden="true">→</span></a>';
    d.body.appendChild(pan);
    var items = [], pastille = btn.querySelector('.sq__pastille'), filtre = 'tout', erreur = false;
    var compter = function () {
      var e = etatLu(), n = items.filter(function (it) { return estNeuf(it, e); }).length;
      pastille.hidden = !n; pastille.textContent = n > 9 ? '9+' : String(n);
      btn.setAttribute('aria-label', n ? 'Fil de veille, ' + n + ' note' + (n > 1 ? 's' : '') + ' non lue' + (n > 1 ? 's' : '') : 'Fil de veille');
    };
    var jourIso = function (dec) { var x = new Date(); x.setDate(x.getDate() - dec); return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); };
    var jour = function (s) {
      if (s === jourIso(0)) return 'Aujourd’hui';
      if (s === jourIso(1)) return 'Hier';
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? (+m[3]) + ' ' + MOIS[+m[2] - 1] : '';
    };
    var pluriel = function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); };
    var vide = function (titre, texte) {
      return '<div class="cloche__vide"><p class="cloche__vide-t">' + titre + '</p>' + (texte ? '<p>' + texte + '</p>' : '') + '</div>';
    };
    var filtres = function (e) {
      var box = pan.querySelector('.cloche__filtres');
      var n = { tout: items.length, critique: 0, alerte: 0 };
      items.forEach(function (it) { if (n[it.severite] != null) n[it.severite]++; });
      if (!items.length) { box.hidden = true; return; }
      if (filtre !== 'tout' && !n[filtre]) filtre = 'tout';
      box.hidden = false;
      box.innerHTML = [['tout', 'Tout'], ['critique', 'Critique'], ['alerte', 'Alerte']].map(function (f) {
        return '<button type="button" data-f="' + f[0] + '" aria-pressed="' + (filtre === f[0]) + '"' + (n[f[0]] ? '' : ' disabled') + '>' +
          (f[0] === 'tout' ? '' : '<i class="cloche__sv cloche__sv--' + f[0] + '" aria-hidden="true"></i>') +
          '<span>' + f[1] + '</span><span class="cloche__n">' + n[f[0]] + '</span></button>';
      }).join('');
      var nl = pan.querySelector('.cloche__nl'), k = items.filter(function (it) { return estNeuf(it, e); }).length;
      nl.hidden = !k; nl.textContent = k ? pluriel(k, 'nouvelle') : '';
    };
    var remplir = function (e) {
      e = e || etatLu();
      var box = pan.querySelector('.cloche__liste');
      filtres(e);
      if (erreur && !items.length) { box.innerHTML = vide('Fil indisponible', 'Le fil de veille ne répond pas pour le moment. Réessayez dans quelques minutes.'); return; }
      if (!items.length) {
        box.innerHTML = prefs
          ? vide('Rien pour votre veille', 'Aucune note ne correspond à vos critères pour le moment. Élargissez vos théâtres ou vos mots-clés pour en recevoir davantage.')
          : vide('Aucune note pour le moment.', 'Les notes de nos analystes apparaîtront ici dès leur publication.');
        return;
      }
      var liste = items.filter(function (it) { return filtre === 'tout' || it.severite === filtre; }).slice(0, 30);
      var groupes = [], cle = null;
      liste.forEach(function (it) {
        var j = String(it.date || '').slice(0, 10);
        if (j !== cle) { groupes.push({ j: j, notes: [] }); cle = j; }
        groupes[groupes.length - 1].notes.push(it);
      });
      box.innerHTML = groupes.map(function (g) {
        return '<section class="cloche__jour"><h3 class="cloche__jt"><span>' + esc(jour(g.j)) + '</span><span>' + pluriel(g.notes.length, 'note') + '</span></h3><ol>' +
          g.notes.map(function (it) {
            var sv = SEV[it.severite] ? it.severite : 'info', neuf = estNeuf(it, e);
            var radio = it.source === 'radio', cyb = it.source === 'cyber';
            var lien = radio ? '/veille/?onglet=radio' : cyb ? '/veille/?onglet=cyber' + (it.rid ? '&rapport=' + encodeURIComponent(it.rid) : '')
              : '/veille/?onglet=geo' + (it.id ? '&note=' + encodeURIComponent(it.id) : '');
            var th = TH[it.theatre] || it.theatre || '', lieu = radio ? 'Radio' : (it.lieu && it.lieu !== th ? it.lieu : '');
            var resume = fr(it.resume || '');
            return '<li><a href="' + esc(lien) + '" class="cloche__note' + (neuf ? ' is-neuf' : '') + '">' +
              '<span class="cloche__meta"><i class="cloche__sv cloche__sv--' + sv + '" title="' + SEV[sv][0] + '"></i>' +
                '<span class="cloche__ou"><span>' + esc(th) + '</span>' + (lieu ? '<span class="cloche__lieu">' + esc(lieu) + '</span>' : '') + '</span>' +
                (sv === 'critique' || neuf ? '<span class="cloche__droite">' +
                  (sv === 'critique' ? '<span class="cloche__crit">Critique</span>' : '') +
                  (neuf ? '<span class="cloche__neuf" title="Non lue"></span>' : '') + '</span>' : '') +
              '</span>' +
              '<span class="cloche__t">' + esc(fr(it.titre)) + '</span>' +
              (resume ? '<span class="cloche__r">' + esc(resume) + '</span>' : '') +
            '</a></li>';
          }).join('') + '</ol></section>';
      }).join('');
    };
    pan.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.cloche__filtres button');
      if (!b || b.disabled) return;
      filtre = b.getAttribute('data-f'); remplir(ouvertAvec);
      pan.querySelector('.cloche__liste').scrollTop = 0;
    });
    var ouvert = false, ouvertAvec = null;
    var basculer = function (o) {
      ouvert = o; pan.hidden = !o; btn.setAttribute('aria-expanded', String(o)); btn.classList.toggle('is-on', o);
      if (o) {
        // L'état lu est figé à l'ouverture : les notes neuves restent marquées tant que le panneau est ouvert.
        ouvertAvec = etatLu(); remplir(ouvertAvec);
        var latest = items.reduce(function (m, it) { var x = String(it.date || '').slice(0, 10); return x > m ? x : m; }, '');
        if (latest) {
          stock.ecrire('algor-veille-seen', latest);
          stock.ecrire('algor-veille-lus', JSON.stringify(items.filter(function (it) { return String(it.date || '').slice(0, 10) === latest; })
            .map(function (it) { return it.id || it.titre; }).slice(0, 300)));
        }
        pastille.hidden = true;
      } else { ouvertAvec = null; compter(); }
    };
    btn.addEventListener('click', function (e) { e.stopPropagation(); basculer(!ouvert); });
    // Clic en dehors : on lit le chemin du clic (figé au moment du clic). Un filtre redessine sa barre et le
    // bouton cliqué n'est alors plus dans le document : pan.contains(e.target) fermait le panneau à tort.
    d.addEventListener('click', function (e) {
      var chemin = e.composedPath ? e.composedPath() : [];
      if (ouvert && chemin.indexOf(pan) < 0 && !pan.contains(e.target)) basculer(false);
    });
    d.addEventListener('keydown', function (e) { if (ouvert && e.key === 'Escape') { basculer(false); btn.focus(); } });
    var brut = [], radio = [], cyber = [], prefs = null, connecte = false;
    var appliquer = function () {
      items = brut.concat(radio, cyber).filter(function (it) { return it && it.titre && MaVeille.correspond(it, prefs); })
        .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)) || (RANG[b.severite] || 0) - (RANG[a.severite] || 0); });
      pan.querySelector('.cloche__titre').textContent = prefs ? 'Ma veille' : 'Fil de veille';
      pan.querySelector('.cloche__s').textContent = MaVeille.resume(prefs);
      var perso = pan.querySelector('.cloche__perso');
      if (connecte && !perso) {
        perso = d.createElement('a'); perso.className = 'cloche__perso'; perso.href = '/compte/veille/';
        pan.appendChild(perso);
      }
      if (perso) perso.textContent = prefs ? 'Modifier ma veille' : 'Personnaliser ma veille';
      compter(); if (ouvert) remplir(ouvertAvec);
    };
    var charger = function (liste) { brut = liste || []; appliquer(); };
    compteVeille().then(function (cpt) {
      if (!cpt) return;
      connecte = true; prefs = cpt.prefs; appliquer();
      if (!cpt.premium || !prefs) return;
      if ((prefs.sources || []).indexOf('cyber') >= 0) {
        // Veille cyber : même bucket privé ; 14 derniers jours seulement, pour ne pas noyer la cloche.
        var lire = function (f) { return cpt.client.storage.from('zones').download('veille-cyber/' + f)
          .then(function (r) { if (r.error || !r.data) return null; return r.data.text().then(JSON.parse); }).catch(function () { return null; }); };
        Promise.all([lire('rapports.json'), lire('snapshot.json')]).then(function (res) {
          var x = new Date(); x.setDate(x.getDate() - 14); var depuis = x.toISOString().slice(0, 10);
          cyber = MaVeille.cyber(res[0], res[1]).filter(function (it) { return it.date >= depuis; }); appliquer();
        });
      }
      if ((prefs.sources || []).indexOf('radio') < 0) return;
      // Radio Sahel : bucket privé lu avec la session du compte (la RLS refuse sans premium).
      cpt.client.storage.from('zones').download('sahel/radio.json')
        .then(function (r) { if (r.error || !r.data) throw r.error; return r.data.text(); })
        .then(function (t) { radio = MaVeille.radio(JSON.parse(t)); appliquer(); })
        .catch(function () {});
    });
    if (window.V5.veille) charger(window.V5.veille);
    else if (d.getElementById('annonce')) d.addEventListener('v5:veille', function (e) { charger(e.detail); });
    else fetch(FEED, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) { charger(Array.isArray(data) ? data : data.items); })
      .catch(function () { erreur = true; charger([]); });
  }

  function init() {
    typo(d.body);
    [].forEach.call(d.querySelectorAll('[data-v5-trame]'), trame);

    cloche();

    /* Navigation : toujours visible (demande du 16/12/2026), claire au-dessus du papier */
    var nav = d.getElementById('nav');
    if (nav) {
      var zones = [].slice.call(d.querySelectorAll('[data-nav]'));
      var attente = false;
      var teinte = function () {
        var y = nav.getBoundingClientRect().bottom - 30, clair = true;
        for (var k = 0; k < zones.length; k++) {
          if (zones[k].hasAttribute('data-nav-skip')) continue;
          var r = zones[k].getBoundingClientRect();
          if (r.top <= y && r.bottom > y) { clair = zones[k].getAttribute('data-nav') !== 'dark'; } // la dernière l'emporte : l'ouverture de l'accueil reste collée derrière les autres
        }
        nav.classList.toggle('is-light', clair);
      };
      var image = function () {
        attente = false;
        teinte();
      };
      addEventListener('scroll', function () { if (!attente) { attente = true; requestAnimationFrame(image); } }, { passive: true });
      addEventListener('resize', teinte);
      window.V5.teinte = teinte;
      image();
    }

    /* Flèche de défilement : descend à la section qui suit l'ouverture */
    [].forEach.call(d.querySelectorAll('.v5-defiler'), function (a) {
      a.addEventListener('click', function (e) {
        var sec = a.closest('section'), suite = sec && sec.nextElementSibling;
        if (!suite) return; e.preventDefault();
        scrollTo({ top: suite.getBoundingClientRect().top + scrollY - 8, behavior: reduit ? 'auto' : 'smooth' });
      });
    });

    /* Sections épinglées : l'étape au centre de l'écran allume sa couche (mode « empile » : les couches
       précédentes restent, mode « remplace » : une seule couche visible) et sa puce de légende */
    [].forEach.call(d.querySelectorAll('[data-v5-scene]'), function (sc) {
      var mode = sc.getAttribute('data-v5-scene'), etapes = [].slice.call(sc.querySelectorAll('[data-etape]'));
      var couches = [].slice.call(sc.querySelectorAll('[data-couche]')), puces = [].slice.call(sc.querySelectorAll('[data-puce]'));
      var actif = -1, attente = false;
      function maj() {
        attente = false;
        var ligne = innerHeight * 0.55, i = 0;
        etapes.forEach(function (e, k) { if (e.getBoundingClientRect().top < ligne) i = k; });
        if (i === actif) return; actif = i;
        var on = function (n) { return mode === 'empile' ? n <= i : n === i; };
        etapes.forEach(function (e, k) { e.classList.toggle('is-on', k === i); });
        couches.forEach(function (c) { c.classList.toggle('is-on', on(+c.getAttribute('data-couche'))); });
        puces.forEach(function (p) { p.classList.toggle('is-on', on(+p.getAttribute('data-puce'))); });
      }
      addEventListener('scroll', function () { if (!attente) { attente = true; requestAnimationFrame(maj); } }, { passive: true });
      addEventListener('resize', maj); maj();
    });

    /* LinkedIn d'Algor Innov dans le bandeau (23/11/2026), sur toutes les pages, avant le choix de langue */
    var droite = d.querySelector('.nav .nav__right');
    if (droite && !droite.querySelector('.nav__linkedin')) {
      var li = d.createElement('a');
      li.className = 'nav__linkedin'; li.href = 'https://www.linkedin.com/company/algor-innov/'; li.target = '_blank'; li.rel = 'noopener';
      li.setAttribute('aria-label', 'Algor Innov sur LinkedIn'); li.title = 'Algor Innov sur LinkedIn';
      li.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>';
      droite.insertBefore(li, droite.firstChild);
    }

    /* Menu et recherche plein écran */
    var ouvert = null, retour = null;
    var ouvrir = function (id, from) {
      ouvert = d.getElementById(id); if (!ouvert) return;
      retour = from; ouvert.classList.add('is-open'); d.body.style.overflow = 'hidden';
      setTimeout(function () { var f = ouvert.querySelector('input') || ouvert.querySelector('a, button'); if (f) f.focus(); }, 60);
    };
    var fermer = function () { if (!ouvert) return; ouvert.classList.remove('is-open'); d.body.style.overflow = ''; ouvert = null; if (retour) retour.focus(); };
    var bm = d.getElementById('ouvrir-menu'), br = d.getElementById('ouvrir-recherche');
    if (bm) bm.addEventListener('click', function (e) { ouvrir('menu', e.currentTarget); });
    if (br) br.addEventListener('click', function (e) { ouvrir('recherche', e.currentTarget); });
    [].forEach.call(d.querySelectorAll('[data-fermer]'), function (b) { b.addEventListener('click', fermer); });
    addEventListener('keydown', function (e) {
      if (e.key === 'Escape') fermer();
      if (e.key === 'Tab' && ouvert) {
        var f = [].slice.call(ouvert.querySelectorAll('a, button, input, select, textarea')).filter(function (x) { return x.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && d.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && d.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });

    /* Vidéos de capture : lecture seulement à l'écran */
    if ('IntersectionObserver' in window && !reduit) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { var v = en.target; if (en.isIntersecting) { v.preload = 'auto'; v.play().catch(function () {}); } else v.pause(); });
      }, { threshold: .35 });
      [].forEach.call(d.querySelectorAll('video[data-v5-play]'), function (v) { io.observe(v); });
    }

    /* Arrivée des blocs : chacun entre une fois, quand il atteint l'écran ; les voisins se suivent.
       Ce qui est déjà à l'écran au chargement ne bouge pas. */
    if ('IntersectionObserver' in window && !reduit) {
      var IMG = '.v5-split__media, .v5-duo__media, .v5-media-band__frame';
      var TXT = '.sec-head > *, .v5-statement p, .v5-row, .v5-dl > div, .v5-split h3, .v5-split .fiche__sub, .v5-duo__card, .v5-plan, .v5-faq details, .faits > *, .appel';
      var arrivee = new IntersectionObserver(function (es) {
        var rang = 0;
        es.forEach(function (en) {
          if (!en.isIntersecting) return;
          var el = en.target; arrivee.unobserve(el);
          el.style.setProperty('--arr-d', (en.boundingClientRect.bottom < 0 ? 0 : Math.min(rang++, 5) * .08) + 's');
          el.classList.add('is-vu');
          el.addEventListener('animationend', function fin(e) {
            if (e.target !== el) return;
            el.removeEventListener('animationend', fin);
            setTimeout(function () { el.classList.remove('v5-arr', 'v5-arr--img', 'is-vu'); el.style.removeProperty('--arr-d'); }, 400);
          });
        });
      }, { rootMargin: '100000px 0px -8% 0px' }); // marge haute : un bloc sauté par un défilement rapide se montre aussi
      [].forEach.call(d.querySelectorAll('main :is(' + IMG + ', ' + TXT + ')'), function (el) {
        var r = el.getBoundingClientRect();
        if (!r.height || r.top < innerHeight) return;
        el.classList.add(el.matches(IMG) ? 'v5-arr--img' : 'v5-arr');
        arrivee.observe(el);
      });
    }

    /* Sommaire latéral : section en cours */
    var som = d.querySelector('.v5-aside__nav');
    if (som && 'IntersectionObserver' in window) {
      var liens = [].slice.call(som.querySelectorAll('a[href^="#"]'));
      var cibles = liens.map(function (a) { return d.getElementById(decodeURIComponent(a.getAttribute('href').slice(1))); }).filter(Boolean);
      var so = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (!en.isIntersecting) return;
          liens.forEach(function (a) { a.classList.toggle('is-on', a.getAttribute('href') === '#' + en.target.id); });
        });
      }, { rootMargin: '-20% 0px -70% 0px' });
      cibles.forEach(function (c) { so.observe(c); });
    }

    /* Fil de veille public (titres seulement, jamais l'analyse) : alimente les cases de la trame */
    var an = d.getElementById('annonce');
    if (an) {
      fetch('https://lwgrjdpuagnvvzmdbyzb.supabase.co/functions/v1/veille-feed/notifications.json', { cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (data) {
          var items = (Array.isArray(data) ? data : data.items || []).filter(function (it) { return it && it.titre; })
            .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
          window.V5.veille = items;
          d.dispatchEvent(new CustomEvent('v5:veille', { detail: items }));
          /* Bandeau retiré le 22/09 (le menu remonte en haut de page) : le fil reste chargé pour les cases de veille.
             Pour le remettre, reprendre l'affichage de #annonce ici (titre items[0], croix de fermeture, --annonce-h). */
        })
        .catch(function () { d.dispatchEvent(new CustomEvent('v5:veille', { detail: null })); });
    }
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init); else init();
})();
