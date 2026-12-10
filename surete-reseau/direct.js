/* Réseau en direct : métros, funiculaires, trams et Rhônexpress roulent sur la carte en 3D.
 * Position estimée à partir des horaires théoriques TCL du jour (GTFS public, compilé chaque
 * nuit sur le VPS par tools/surete-reseau/horaires-reseau.mjs). Croisement avec la vigilance :
 * une rame à moins de 400 m d'une station en vigilance 2 ou 3 est cerclée de rouge.
 * Appelé par app.js : window.srDirect.init(map, () => stations, () => vigilanceParStation). */
(function () {
  'use strict';
  var BASE = 'https://lwgrjdpuagnvvzmdbyzb.supabase.co/storage/v1/object/public/veille-public/surete-reseau/horaires/';
  var reglages, bouton3d, map, lireStations, lireVig, data = null, actif = false, timer = null, popup = null, choisie = null, panneau, bouton;
  var K = { x: 111320 * Math.cos(45.76 * Math.PI / 180), y: 110540 };
  var MODE = { metro: 'Métro', funi: 'Funiculaire', tram: 'Tram' };
  var vide = { type: 'FeatureCollection', features: [] };
  var ROT_MODELE = -90; // modèle construit le long de X (vers l'est) ; cap mesuré depuis le nord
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

  function positions(now) {
    var out = [];
    data.courses.forEach(function (c, n) {
      var pr = data.temps[c[0]], t = pr.t, tt = now - c[1];
      if (tt < 0 || tt > t[t.length - 1]) return;
      var ch = data.chemins[pr.p], k = 0;
      while (k < ch.s.length - 1 && tt >= t[2 * k + 2]) k++;     // dernier arrêt atteint
      var dist, prochain, f = 0;
      if (tt <= t[2 * k + 1]) { dist = ch.a[k]; prochain = k; }  // à quai
      else {
        var t0 = t[2 * k + 1], t1 = t[2 * k + 2];
        f = (tt - t0) / ((t1 - t0) || 1);
        dist = ch.a[k] + (ch.a[k + 1] - ch.a[k]) * f; prochain = k + 1;
      }
      var pos = surChemin(ch, dist);
      out.push({ n: n, l: ch.l, p: pos.p, cap: pos.cap, arret: data.arrets[ch.s[prochain]][2], aQuai: prochain === k && tt <= t[2 * k + 1],
        heure: c[1] + t[2 * prochain], dest: data.destinations[c[2]],
});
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
    var now = secondesParis(), liste = positions(now), zones = zonesVigilance(), pts = [], traces = [], alertes = 0, parZone = {};
    var avant = {}; positions(now - 40).forEach(function (r) { avant[r.n] = r.p; });
    liste.forEach(function (r) {
      var info = data.lignes[r.l] || { c: '#666666', m: 'tram' }, zone = null;
      for (var i = 0; i < zones.length; i++) if (Math.hypot(r.p[0] * K.x - zones[i].x, r.p[1] * K.y - zones[i].y) < 400) { zone = zones[i]; break; }
      if (zone) { alertes++; parZone[zone.nom] = (parZone[zone.nom] || 0) + 1; }
      r.info = info; r.zone = zone;
      var props = { n: r.n, l: r.l, c: info.c, alerte: zone ? zone.v : 0, rot: 90 - r.cap * 180 / Math.PI };
      props.r3 = [0, 0, props.rot + ROT_MODELE];
      pts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: r.p }, properties: props });
      if (avant[r.n] && (avant[r.n][0] !== r.p[0] || avant[r.n][1] !== r.p[1]))
        traces.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [avant[r.n], r.p] }, properties: { c: info.c } });
      if (choisie === r.n && popup) { popup.setLngLat(r.p).setHTML(fiche(r, info, zone)); }
    });
    map.getSource('rames').setData({ type: 'FeatureCollection', features: pts });
    map.getSource('rames-trace').setData({ type: 'FeatureCollection', features: traces });
    var top = Object.keys(parZone).sort(function (a, b) { return parZone[b] - parZone[a]; }).slice(0, 3);
    panneau.innerHTML = '<b>' + liste.length + '</b> rames en circulation' +
      (zones.length ? ' · <b class="srd-rouge">' + alertes + '</b> près d\'une station en vigilance' + (top.length ? '<br><span class="srd-zones">' + top.map(function (k) { return esc(k) + ' (' + parZone[k] + ')'; }).join(' · ') + '</span>' : '') : '') +
      '<br><span class="srd-src">Position estimée d\'après les horaires TCL du jour</span>';
  }

  function fiche(r, info, zone) {
    return '<div class="srd-fiche"><div class="srd-pastille" style="background:' + esc(info.c) + '">' + esc(r.l === 'RX' ? 'RX' : r.l) + '</div>' +
      '<div><b>' + esc(MODE[info.m] || '') + ' ' + esc(r.l) + '</b> vers ' + esc(r.dest) + '<br>' +
      (r.aQuai ? 'À quai : ' : 'Prochain arrêt : ') + esc(r.arret) + ' · ' + hhmm(r.heure) +
      (zone ? '<br><span class="srd-rouge">Zone de vigilance ' + zone.v + ' : ' + esc(zone.nom) + '</span>' : '') + '</div></div>';
  }

  function couches() {
    if (map.getSource('rames')) return;
    var avant = map.getLayer('sig-glow') ? 'sig-glow' : undefined;
    map.addSource('rames', { type: 'geojson', data: vide });
    map.addSource('rames-trace', { type: 'geojson', data: vide });
    if (!map.hasImage('rame-cap')) {
      var cv = document.createElement('canvas'); cv.width = cv.height = 48; var g = cv.getContext('2d');
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(24, 9); g.lineTo(37, 37); g.lineTo(24, 30); g.lineTo(11, 37); g.closePath(); g.fill();
      map.addImage('rame-cap', g.getImageData(0, 0, 48, 48), { pixelRatio: 2 });
    }
    map.addLayer({ id: 'rames-trace', type: 'line', source: 'rames-trace', layout: { 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'c'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 16, 7], 'line-opacity': 0.35, 'line-blur': 1.5 } }, avant);
    map.addLayer({ id: 'rames-alerte', type: 'circle', source: 'rames', filter: ['>', ['get', 'alerte'], 0],
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 9, 15, 20, 17, 28], 'circle-color': 'rgba(220,38,38,0.14)', 'circle-stroke-color': '#DC2626', 'circle-stroke-width': 2.5, 'circle-pitch-alignment': 'map' } }, avant);
    map.addLayer({ id: 'rames', type: 'circle', source: 'rames',
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 8, 17, 14], 'circle-color': ['get', 'c'], 'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 16, 2.5], 'circle-pitch-alignment': 'map',
        // au-delà du zoom 14 la pastille s'efface au profit du modèle 3D (elle reste cliquable)
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 13.6, 1, 14, 0.01], 'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 13.6, 1, 14, 0] } }, avant);
    // Rames en 3D (modèles glTF par ligne, tools/surete-reseau/modele-rame.mjs) dès qu'on zoome.
    Object.keys(data.lignes).forEach(function (l) { if (!map.hasModel || !map.hasModel('rame-' + l)) map.addModel('rame-' + l, new URL('modeles/rame-' + l + '.glb?v=20261210a', location.href).href); });
    map.addLayer({ id: 'rames-3d', type: 'model', source: 'rames', minzoom: 13.5,
      layout: { 'model-id': ['concat', 'rame-', ['get', 'l']] },
      paint: { 'model-rotation': ['get', 'r3'], 'model-type': 'common-3d', 'model-cast-shadows': true,
        'model-scale': ['interpolate', ['exponential', 1.6], ['zoom'], 13.5, ['literal', [3.2, 3.2, 3.2]], 15.5, ['literal', [1.7, 1.7, 1.7]], 17.5, ['literal', [1, 1, 1]]],
        'model-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14, 1] } }, avant);
    map.addLayer({ id: 'rames-cap', type: 'symbol', source: 'rames', minzoom: 12.5, maxzoom: 14,
      layout: { 'icon-image': 'rame-cap', 'icon-size': ['interpolate', ['linear'], ['zoom'], 12.5, 0.45, 17, 0.95], 'icon-rotate': ['get', 'rot'],
        'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } }, avant);
    // Un seul gestionnaire pour la pastille, la flèche et le modèle 3D : avant, deux clics simultanés
    // ouvraient deux fiches, la seconde fermait la première et effaçait la rame choisie (fiche « … »).
    var CLIC = ['rames-3d', 'rames', 'rames-cap'];
    map.on('click', function (e) {
      var b = [[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]];
      var f = map.queryRenderedFeatures(b, { layers: CLIC.filter(function (id) { return map.getLayer(id); }) })[0];
      if (!f) return;
      ouvrirRame(+f.properties.n, f.properties.l, e.lngLat);
    });
    CLIC.forEach(function (id) {
      map.on('mouseenter', id, function () { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, function () { map.getCanvas().style.cursor = ''; });
    });
  }

  // Fiche de la rame + sa ligne mise en avant (les autres s'estompent) tant que la fiche est ouverte.
  var opaciteLignes = null;
  function surlignerLigne(l) {
    if (!map.getLayer('lignes')) return;
    if (opaciteLignes === null) opaciteLignes = map.getPaintProperty('lignes', 'line-opacity');
    if (l) {
      map.setPaintProperty('lignes', 'line-opacity', ['case', ['==', ['get', 'ligne'], l], 1, 0.15]);
      map.setPaintProperty('lignes', 'line-width', ['case', ['==', ['get', 'ligne'], l], ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 8], ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 4.5]]);
    } else {
      map.setPaintProperty('lignes', 'line-opacity', opaciteLignes);
      map.setPaintProperty('lignes', 'line-width', ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 4.5]);
      opaciteLignes = null;
    }
  }
  function ouvrirRame(n, l, lngLat) {
    if (popup) { popup.off('close', fermerRame); popup.remove(); }
    choisie = n;
    popup = new mapboxgl.Popup({ closeButton: true, closeOnClick: false, maxWidth: '300px', className: 'srd-pop' })
      .setLngLat(lngLat).setHTML('<div class="srd-fiche">Ligne ' + esc(l) + '</div>').addTo(map);
    popup.on('close', fermerRame);
    surlignerLigne(l);
    tic();
  }
  function fermerRame() { choisie = null; popup = null; surlignerLigne(null); }

  // 3D Mapbox Standard (bâtiments et monuments en 3D, lumière selon l'heure) importée sous nos
  // couches ; le fond streets d'origine est masqué le temps de la 3D puis rétabli.
  var NOS = /^(lignes|stations|st-vig|onde|ag-|sig-|rames)/, fondMasque = [], en3d = false;
  // Lumière d'après la hauteur réelle du soleil à Lyon (formule NOAA simplifiée) :
  // au-dessus de 6° jour, entre -6° et 6° aube (matin) ou soir, en dessous nuit.
  function hauteurSoleil(d) {
    var rad = Math.PI / 180, j = (d.getTime() / 864e5) + 2440587.5 - 2451545.0;
    var L = (280.46 + 0.9856474 * j) % 360, g = (357.528 + 0.9856003 * j) % 360;
    var lam = (L + 1.915 * Math.sin(g * rad) + 0.02 * Math.sin(2 * g * rad)) * rad, eps = (23.439 - 4e-7 * j) * rad;
    var dec = Math.asin(Math.sin(eps) * Math.sin(lam)), ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    var tsl = ((280.46061837 + 360.98564736629 * j + 4.84) % 360) * rad, ah = tsl - ra, lat = 45.76 * rad;
    return Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ah)) / rad;
  }
  function lumiere() {
    var now = new Date(), h = hauteurSoleil(now);
    if (h > 6) return 'day';
    if (h < -6) return 'night';
    return hauteurSoleil(new Date(now.getTime() + 6e5)) > h ? 'dawn' : 'dusk'; // soleil qui monte : matin
  }
  // Réglages par défaut du style Standard : ville réaliste (façades, monuments, arbres), couleurs
  // classiques, sans commerces ni arrêts Mapbox (nos stations suffisent).
  var reglage = { lightPreset: null, theme: 'default' };
  // Sans choix manuel, la lumière suit le soleil : recalée chaque minute.
  setInterval(function () { if (en3d && !reglage.lightPreset) { map.setConfigProperty('std3d', 'lightPreset', lumiere()); rendreReglages(); } }, 60000);
  function CONFIG_STD() {
    return { lightPreset: reglage.lightPreset || lumiere(), theme: reglage.theme,
      show3dObjects: true, show3dBuildings: true, show3dFacades: true, show3dLandmarks: true, show3dTrees: true,
      showLandmarkIcons: true, showLandmarkIconLabels: true, showPlaceLabels: true, showRoadLabels: true,
      showPointOfInterestLabels: false, showTransitLabels: false, showPedestrianRoads: false, showAdminBoundaries: false };
  }
  function regler(cle, val) {
    reglage[cle] = val;
    if (en3d) map.setConfigProperty('std3d', cle, val || lumiere());
    rendreReglages();
  }
  var LUM = [['dawn', 'Aube'], ['day', 'Jour'], ['dusk', 'Soir'], ['night', 'Nuit']];
  var THEMES = [['default', 'Couleurs'], ['faded', 'Atténué'], ['monochrome', 'Mono']];
  function rendreReglages() {
    var lum = reglage.lightPreset || lumiere();
    reglages.innerHTML = '<div class="srd-seg" role="group" aria-label="Lumière">' + LUM.map(function (x) {
      return '<button type="button" data-k="lightPreset" data-v="' + x[0] + '" aria-pressed="' + (x[0] === lum) + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="srd-seg" role="group" aria-label="Thème">' + THEMES.map(function (x) {
      return '<button type="button" data-k="theme" data-v="' + x[0] + '" aria-pressed="' + (x[0] === reglage.theme) + '">' + x[1] + '</button>'; }).join('') + '</div>';
  }

  function vue3d(v) {
    if (v === en3d) return;
    en3d = v;
    bouton3d.classList.toggle('srd-on', v); bouton3d.setAttribute('aria-pressed', v);
    if (v) {
      fondMasque = map.getStyle().layers.map(function (l) { return l.id; })
        .filter(function (id) { return !NOS.test(id) && map.getLayoutProperty(id, 'visibility') !== 'none'; });
      fondMasque.forEach(function (id) { map.setLayoutProperty(id, 'visibility', 'none'); });
      // Nos couches gardent leurs couleurs à toute heure (la lumière Standard ne les assombrit pas).
      map.getStyle().layers.forEach(function (l) {
        if (!NOS.test(l.id)) return;
        var props = l.type === 'symbol' ? ['icon-emissive-strength', 'text-emissive-strength'] : l.type === 'line' || l.type === 'circle' || l.type === 'fill' ? [l.type + '-emissive-strength'] : [];
        props.forEach(function (k) { try { map.setPaintProperty(l.id, k, 1); } catch (e) { /* propriété absente */ } });
      });
      map.addImport({ id: 'std3d', url: 'mapbox://styles/mapbox/standard',
        config: CONFIG_STD() });
      map.easeTo({ center: [4.8565, 45.7598], pitch: 62, bearing: -30, zoom: 15, duration: 1800 });
    } else {
      if (map.getStyle().imports && map.getStyle().imports.some(function (i) { return i.id === 'std3d'; })) map.removeImport('std3d');
      fondMasque.forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible'); });
      fondMasque = [];
      map.easeTo({ pitch: 0, bearing: 0, duration: 900 });
    }
  }

  function visibilite(v) {
    ['rames', 'rames-alerte', 'rames-cap', 'rames-trace', 'rames-3d'].forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none'); });
    panneau.hidden = !v; bouton3d.hidden = !v;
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
    if (!actif) { clearInterval(timer); vue3d(false); visibilite(false); if (popup) popup.remove(); return; }
    panneau.hidden = false; panneau.textContent = 'Chargement des horaires du jour…';
    try { if (!data || data.jour !== jourParis()) await charger(); }
    catch (e) { console.error(e); panneau.textContent = 'Horaires du jour indisponibles.'; actif = false; bouton.classList.remove('srd-on'); return; }
    couches(); visibilite(true);
    tic(); timer = setInterval(tic, 150);
  }

  window.srDirect = {
    carte: function () { return map; },
    init: function (m, st, vig) {
      map = m; lireStations = st; lireVig = vig;
      var ctl = document.createElement('div'); ctl.className = 'srd';
      bouton = document.createElement('button'); bouton.type = 'button'; bouton.className = 'srd-btn'; bouton.setAttribute('aria-pressed', 'false');
      bouton.innerHTML = '<span class="srd-pt"></span>Réseau en direct';
      bouton.onclick = basculer;
      bouton3d = document.createElement('button'); bouton3d.type = 'button'; bouton3d.className = 'srd-btn srd-btn3d'; bouton3d.hidden = true;
      bouton3d.setAttribute('aria-pressed', 'false'); bouton3d.textContent = 'Ville en 3D';
      bouton3d.onclick = function () { vue3d(!en3d); };
      panneau = document.createElement('div'); panneau.className = 'srd-panneau'; panneau.hidden = true; panneau.setAttribute('aria-live', 'polite');
      var ligne = document.createElement('div'); ligne.className = 'srd-ligne';
      ligne.appendChild(bouton); ligne.appendChild(bouton3d);
      reglages = document.createElement('div'); reglages.className = 'srd-reglages';
      reglages.onclick = function (e) { var b = e.target.closest('button'); if (b) regler(b.dataset.k, b.dataset.v); };
      rendreReglages();
      ctl.appendChild(panneau); // sélecteur lumière et thème retiré à la demande de Gaspar ; boutons retirés à la demande de Gaspar : direct et 3D actifs d'office
      map.getContainer().appendChild(ctl);
      basculer().then(function () { if (actif) vue3d(true); });
    }
  };
})();
