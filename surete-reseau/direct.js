/* Réseau en direct : métros, funiculaires, trams et Rhônexpress roulent sur la carte en 3D.
 * Position estimée à partir des horaires théoriques TCL du jour (GTFS public, compilé chaque
 * nuit sur le VPS par tools/surete-reseau/horaires-reseau.mjs). Croisement avec la vigilance :
 * une rame à moins de 400 m d'une station en vigilance 2 ou 3 est cerclée de rouge.
 * Appelé par app.js : window.srDirect.init(map, () => stations, () => vigilanceParStation). */
(function () {
  'use strict';
  var BASE = 'https://lwgrjdpuagnvvzmdbyzb.supabase.co/storage/v1/object/public/veille-public/surete-reseau/horaires/';
  var map, lireStations, lireVig, data = null, actif = false, timer = null, popup = null, choisie = null, panneau, bouton;
  var K = { x: 111320 * Math.cos(45.76 * Math.PI / 180), y: 110540 };
  var MODE = { metro: 'Métro', funi: 'Funiculaire', tram: 'Tram' };
  var vide = { type: 'FeatureCollection', features: [] };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function jourParis() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); }
  function secondesParis() {
    var p = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    var v = {}; p.forEach(function (x) { v[x.type] = +x.value; });
    return v.hour * 3600 + v.minute * 60 + v.second + (Date.now() % 1000) / 1000;
  }
  function hhmm(s) { s = ((Math.round(s) % 86400) + 86400) % 86400; var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h < 10 ? '0' : '') + h + ' h ' + (m < 10 ? '0' : '') + m; }

  // point et cap à une distance donnée le long d'un chemin
  function surChemin(ch, dist) {
    var d = ch.d, lo = 0, hi = d.length - 1;
    if (dist <= 0) lo = 0; else if (dist >= d[hi]) lo = hi - 1;
    else { while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (d[mid] <= dist) lo = mid; else hi = mid; } }
    var i = Math.min(lo, d.length - 2), a = ch.g[i], b = ch.g[i + 1], L = (d[i + 1] - d[i]) || 1;
    var t = Math.max(0, Math.min(1, (dist - d[i]) / L));
    return { p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], cap: Math.atan2((b[1] - a[1]) * K.y, (b[0] - a[0]) * K.x) };
  }
  // rectangle orienté (longueur, largeur en mètres) pour l'extrusion 3D
  function rame(p, cap, long, larg) {
    var c = Math.cos(cap), s = Math.sin(cap), l = long / 2, w = larg / 2;
    return [[l, w], [l, -w], [-l, -w], [-l, w], [l, w]].map(function (q) {
      return [p[0] + (q[0] * c - q[1] * s) / K.x, p[1] + (q[0] * s + q[1] * c) / K.y];
    });
  }

  function positions(now) {
    var out = [];
    data.courses.forEach(function (c, n) {
      var pr = data.temps[c[0]], t = pr.t, tt = now - c[1];
      if (tt < 0 || tt > t[t.length - 1]) return;
      var ch = data.chemins[pr.p], k = 0;
      while (k < ch.s.length - 1 && tt >= t[2 * k + 2]) k++;     // dernier arrêt atteint
      var dist, prochain;
      if (tt <= t[2 * k + 1]) { dist = ch.a[k]; prochain = k; }  // à quai
      else {
        var t0 = t[2 * k + 1], t1 = t[2 * k + 2];
        dist = ch.a[k] + (ch.a[k + 1] - ch.a[k]) * (tt - t0) / ((t1 - t0) || 1); prochain = k + 1;
      }
      var pos = surChemin(ch, dist);
      out.push({ n: n, l: ch.l, p: pos.p, cap: pos.cap, arret: data.arrets[ch.s[prochain]][2], aQuai: prochain === k && tt <= t[2 * k + 1],
        heure: c[1] + t[2 * prochain], dest: data.destinations[c[2]] });
    });
    return out;
  }

  function zonesVigilance() {
    var vig = lireVig() || {}, z = [];
    (lireStations() || []).forEach(function (s) { if ((vig[s.nom] || 0) >= 2) z.push({ nom: s.nom, v: vig[s.nom], x: s.lon * K.x, y: s.lat * K.y }); });
    return z;
  }

  function tic() {
    if (!actif || !data) return;
    var liste = positions(secondesParis()), zones = zonesVigilance(), pts = [], polys = [], alertes = 0, parZone = {};
    liste.forEach(function (r) {
      var info = data.lignes[r.l] || { c: '#666666', m: 'tram' }, zone = null;
      for (var i = 0; i < zones.length; i++) if (Math.hypot(r.p[0] * K.x - zones[i].x, r.p[1] * K.y - zones[i].y) < 400) { zone = zones[i]; break; }
      if (zone) { alertes++; parZone[zone.nom] = (parZone[zone.nom] || 0) + 1; }
      var props = { n: r.n, l: r.l, c: info.c, alerte: zone ? zone.v : 0 };
      pts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: r.p }, properties: props });
      var long = info.m === 'metro' ? 90 : info.m === 'funi' ? 40 : 70;
      polys.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [rame(r.p, r.cap, long, 16)] }, properties: props });
      if (choisie === r.n && popup) { popup.setLngLat(r.p).setHTML(fiche(r, info, zone)); }
    });
    map.getSource('rames').setData({ type: 'FeatureCollection', features: pts });
    map.getSource('rames-3d').setData({ type: 'FeatureCollection', features: polys });
    var top = Object.keys(parZone).sort(function (a, b) { return parZone[b] - parZone[a]; }).slice(0, 3);
    panneau.innerHTML = '<b>' + liste.length + '</b> rames en circulation' +
      (zones.length ? ' · <b class="srd-rouge">' + alertes + '</b> près d\'une station en vigilance' + (top.length ? '<br><span class="srd-zones">' + top.map(function (k) { return esc(k) + ' (' + parZone[k] + ')'; }).join(' · ') + '</span>' : '') : '') +
      '<br><span class="srd-src">Position estimée d\'après les horaires TCL du jour</span>';
  }

  function fiche(r, info, zone) {
    return '<div class="srd-fiche"><div class="srd-l" style="background:' + esc(info.c) + '">' + esc(r.l === 'RX' ? 'RX' : r.l) + '</div>' +
      '<div><b>' + esc(MODE[info.m] || '') + ' ' + esc(r.l) + '</b> vers ' + esc(r.dest) + '<br>' +
      (r.aQuai ? 'À quai : ' : 'Prochain arrêt : ') + esc(r.arret) + ' · ' + hhmm(r.heure) +
      (zone ? '<br><span class="srd-rouge">Zone de vigilance ' + zone.v + ' : ' + esc(zone.nom) + '</span>' : '') + '</div></div>';
  }

  function couches() {
    if (map.getSource('rames')) return;
    var avant = map.getLayer('sig-glow') ? 'sig-glow' : undefined;
    if (!map.getLayer('batiments-3d') && map.getSource('composite')) {
      map.addLayer({ id: 'batiments-3d', type: 'fill-extrusion', source: 'composite', 'source-layer': 'building', minzoom: 13, filter: ['==', 'extrude', 'true'],
        paint: { 'fill-extrusion-color': '#EFE9DC',
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, ['get', 'height']],
          'fill-extrusion-base': ['case', ['>=', ['get', 'min_height'], 0], ['get', 'min_height'], 0],
          'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true, 'fill-extrusion-edge-radius': 0.35,
          'fill-extrusion-ambient-occlusion-intensity': 0.4, 'fill-extrusion-ambient-occlusion-radius': 3.5,
          'fill-extrusion-height-transition': { duration: 900, delay: 0 } } }, 'lignes-halo');
    }
    map.addSource('rames', { type: 'geojson', data: vide });
    map.addSource('rames-3d', { type: 'geojson', data: vide });
    map.addLayer({ id: 'rames-alerte', type: 'circle', source: 'rames', filter: ['>', ['get', 'alerte'], 0],
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 7, 15, 16], 'circle-color': 'rgba(220,38,38,0.12)', 'circle-stroke-color': '#DC2626', 'circle-stroke-width': 2 } }, avant);
    map.addLayer({ id: 'rames', type: 'circle', source: 'rames', maxzoom: 14.5,
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 5.5], 'circle-color': ['get', 'c'], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1.4 } }, avant);
    map.addLayer({ id: 'rames-3d', type: 'fill-extrusion', source: 'rames-3d', minzoom: 13,
      paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': 14, 'fill-extrusion-base': 2, 'fill-extrusion-opacity': 1,
        'fill-extrusion-vertical-gradient': true, 'fill-extrusion-edge-radius': 0.45, 'fill-extrusion-emissive-strength': 0.35 } }, avant);
    ['rames', 'rames-3d'].forEach(function (id) {
      map.on('click', id, function (e) {
        choisie = e.features[0].properties.n;
        if (popup) popup.remove();
        popup = new mapboxgl.Popup({ closeButton: true, maxWidth: '280px', className: 'srd-pop' }).setLngLat(e.lngLat).setHTML('…').addTo(map);
        popup.on('close', function () { choisie = null; });
        tic();
      });
      map.on('mouseenter', id, function () { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, function () { map.getCanvas().style.cursor = ''; });
    });
  }

  // Ambiance 3D reprise de /carte/sites-3d/ (validée) : brume légère et soleil à ombres portées.
  function ambiance(v) {
    if (v) {
      if (map.setFog) map.setFog({ color: 'rgb(244,242,248)', 'high-color': 'rgb(210,200,235)', 'horizon-blend': 0.06, 'space-color': 'rgb(233,230,242)', 'star-intensity': 0 });
      if (map.setLights) map.setLights([
        { id: 'ambient', type: 'ambient', properties: { color: '#ffffff', intensity: 0.5 } },
        { id: 'sun', type: 'directional', properties: { color: '#fff6ea', intensity: 0.85, direction: [216, 42], 'cast-shadows': true, 'shadow-intensity': 0.7 } }
      ]);
    } else {
      if (map.setFog) map.setFog(null);
      if (map.setLights) map.setLights(null);
    }
  }

  function visibilite(v) {
    ambiance(v);
    ['rames', 'rames-3d', 'rames-alerte', 'batiments-3d'].forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none'); });
    panneau.hidden = !v;
  }

  async function charger() {
    var j = jourParis();
    var r = await fetch(BASE + j + '.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('horaires du ' + j + ' indisponibles');
    data = await r.json();
  }

  async function basculer() {
    actif = !actif;
    bouton.classList.toggle('srd-on', actif);
    bouton.setAttribute('aria-pressed', actif);
    if (!actif) { clearInterval(timer); visibilite(false); if (popup) popup.remove(); map.easeTo({ pitch: 0, bearing: 0, duration: 800 }); return; }
    panneau.hidden = false; panneau.textContent = 'Chargement des horaires du jour…';
    try { if (!data || data.jour !== jourParis()) await charger(); }
    catch (e) { console.error(e); panneau.textContent = 'Horaires du jour indisponibles.'; actif = false; bouton.classList.remove('srd-on'); return; }
    couches(); visibilite(true);
    map.easeTo({ pitch: 55, bearing: -17, zoom: Math.max(map.getZoom(), 13.2), duration: 1200 });
    tic(); timer = setInterval(tic, 150);
  }

  window.srDirect = {
    carte: function () { return map; },
    init: function (m, st, vig) {
      map = m; lireStations = st; lireVig = vig;
      var ctl = document.createElement('div'); ctl.className = 'srd';
      bouton = document.createElement('button'); bouton.type = 'button'; bouton.className = 'srd-btn'; bouton.setAttribute('aria-pressed', 'false');
      bouton.innerHTML = '<span class="srd-pt"></span>Réseau en direct · 3D';
      bouton.onclick = basculer;
      panneau = document.createElement('div'); panneau.className = 'srd-panneau'; panneau.hidden = true; panneau.setAttribute('aria-live', 'polite');
      ctl.appendChild(bouton); ctl.appendChild(panneau);
      map.getContainer().appendChild(ctl);
    }
  };
})();
