/**
 * Veille sûreté réseau (métro et tram TCL).
 *
 * Page réservée aux comptes admin pendant la construction. Le HTML ne contient aucune
 * donnée : les signaux sont lus et écrits dans Supabase (table public.tcl_signaux),
 * dont la RLS n'ouvre la lecture qu'à is_admin(). Le contrôle de rôle fait ici ne sert
 * qu'à afficher le bon message ; le vrai mur est la RLS.
 *
 * Fond et symboles repris de /carte/ (streets-v12, halo + anneau + point), sans
 * dépendre de ses fichiers. Tracé du réseau : données ouvertes SYTRAL Mobilités
 * (data.grandlyon.com), copiées dans data/.
 */
(function () {
  'use strict';

  mapboxgl.accessToken = 'pk.eyJ1IjoiYXo2OTMiLCJhIjoiY21uMGlhY2ZyMGx6bDJycjAxYWZjbWt5eiJ9.SQqOLLgLwWKnUGMztrSArg';
  var TABLE = 'tcl_signaux';

  // Catégories : la couleur encode la catégorie, rien d'autre.
  var CATS = [
    ['Atteinte aux personnes', '#C0392B'],
    ['Atteinte au personnel', '#A0522D'],
    ['Vol', '#E67E22'],
    ['Harcèlement', '#D6336C'],
    ['Intrusion / voies', '#2563EB'],
    ['Colis suspect', '#0E9F9F'],
    ['Dégradation / vandalisme', '#6B8E23'],
    ['Usurpation / faux agents', '#B7791F'],
    ['Menace / appel en ligne', '#374151'],
    ['Rumeur / désinformation', '#7C3AED'],
    ['Rassemblement / manifestation', '#0369A1']
  ];
  var COULEUR = {}; CATS.forEach(function (c) { COULEUR[c[0]] = c[1]; });
  var PERIODES = [['tout', 'Tout'], ['30', '30 jours'], ['90', '90 jours'], ['365', '12 mois']];
  var STATUTS = { a_verifier: 'À vérifier', confirme: 'Confirmé', dementi: 'Démenti' };
  // Agenda à risque : la couleur encode le niveau de vigilance.
  var VIG = { 1: '#71717A', 2: '#D97706', 3: '#B91C1C' };
  var VIG_LIB = { 1: 'Vigilance 1 · affluence ordinaire', 2: 'Vigilance 2 · forte affluence', 3: 'Vigilance 3 · affluence et tension' };
  var AGENDA_OPTS = [['7', '7 jours'], ['0', 'Aujourd\'hui'], ['1', 'Demain'], ['14', '14 jours'], ['off', 'Masqué']];
  var TYPES = { sport: 'Sport', concert: 'Concert ou spectacle', manifestation: 'Manifestation', festivite: 'Festivité', salon: 'Salon', autre: 'Événement' };

  var sb = null, map = null, popup = null;
  var signaux = [], agenda = [], stations = [], lignesInfo = {}, ordreLignes = [];
  var filtre = { ligne: '', categorie: '', periode: 'tout', statut: 'actifs' };
  var vueAgenda = '7';
  var enEdition = null, placement = false, posForm = null;

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function urlSure(u) { return /^https?:\/\//i.test(String(u || '')) ? u : ''; }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function lignesDe(s) { return String(s.ligne || '').split(/[,;\s]+/).map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean); }
  function dateFr(d) { if (!d) return ''; var p = String(d).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function cote(s) { return (s.fiabilite || '') + (s.credibilite || ''); }
  function jourParis(n) { return new Date(Date.now() + (n || 0) * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); }
  function jourCourt(d) {
    if (d === jourParis(0)) return 'Aujourd\'hui';
    if (d === jourParis(1)) return 'Demain';
    var x = new Date(d + 'T12:00:00');
    return x.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
  }

  // ── Accès ─────────────────────────────────────────────────────────────
  function verrou(titre, texte, actions) {
    $('sr-verrou-t').textContent = titre;
    $('sr-verrou-p').textContent = texte || '';
    var a = $('sr-verrou-a'); a.innerHTML = '';
    (actions || []).forEach(function (x) { a.appendChild(x); });
  }
  function bouton(txt, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'sr-btn'; b.textContent = txt; b.onclick = fn; return b; }

  function attendreAuth() {
    return new Promise(function (ok, ko) {
      var t0 = Date.now();
      (function tic() {
        if (window.algorAuth && window.algorAuth.supabase) return ok(window.algorAuth.supabase);
        if (Date.now() - t0 > 12000) return ko(new Error('auth'));
        setTimeout(tic, 80);
      })();
    });
  }

  var ecoute = false, etatSess = false;
  if (window.top !== window) document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('#header .brand, a[href^="bulletin"], a[href^="/"]').forEach(function (a) { a.target = '_top'; });
  });
  async function demarrer() {
    try { sb = await attendreAuth(); } catch (e) { verrou('Connexion impossible', 'Le service de connexion ne répond pas. Rechargez la page.'); return; }
    var sess = (await sb.auth.getSession()).data.session;
    // site-auth.js renvoie cet événement sans changement réel (rafraîchissement du jeton,
    // retour sur l'onglet) : ne recharger que si l'on passe de connecté à déconnecté ou l'inverse.
    etatSess = !!sess;
    if (!ecoute) {
      ecoute = true;
      // Jamais de rechargement pendant la connexion : supabase-js tient alors le verrou de session,
      // et la page rechargée (Safari surtout) peut l'attendre sans fin. On relance l'affichage à part.
      window.addEventListener('algorAuthStateChanged', function (e) {
        var c = !!(e.detail && e.detail.loggedIn);
        if (c === etatSess) return;
        etatSess = c;
        setTimeout(function () { if (c) demarrer(); else location.replace(location.pathname); }, 400);
      });
    }
    if (!sess) {
      verrou('Outil réservé', 'Connectez-vous avec un compte autorisé.', [bouton('Se connecter', function () { window.algorAuth.openLogin && window.algorAuth.openLogin('login'); })]);
      return;
    }
    // Algor Acces (admin) ou organisation cliente qui a l'outil (a_outil exige aussi la double authentification).
    var r = await Promise.all([sb.from('profiles').select('role').eq('id', sess.user.id).maybeSingle(), sb.rpc('a_outil', { p_outil: 'surete-reseau' })]);
    if (!(r[0].data && r[0].data.role === 'admin') && r[1].data !== true) {
      verrou('Accès réservé', 'Cet outil s\'ouvre depuis votre espace client, avec la double authentification.', [bouton('Aller à mon espace', function () { location.href = '/espace/'; })]);
      return;
    }
    document.documentElement.classList.remove('sr-attente');
    initCarte();
  }

  // ── Carte ─────────────────────────────────────────────────────────────
  function initCarte() {
    map = new mapboxgl.Map({
      container: 'map', style: 'mapbox://styles/mapbox/streets-v12',
      center: [4.853, 45.755], zoom: 11.8, projection: 'mercator', attributionControl: false, language: 'fr'
    });
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'bottom-left');
    map.addControl(new mapboxgl.AttributionControl({ compact: true, customAttribution: 'Réseau : SYTRAL Mobilités (data.grandlyon.com)' }), 'bottom-right');
    map.on('load', function () {
      Promise.all([
        fetch('data/lignes.geojson?v=20261209a').then(function (r) { return r.json(); }),
        fetch('data/stations.geojson?v=20261209a').then(function (r) { return r.json(); })
      ]).then(function (res) {
        poserReseau(res[0], res[1]);
        if (window.srDirect) window.srDirect.init(map, function () { return stations; }, function () { return vigStations; });
        return charger();
      }).catch(function (e) { console.error(e); });
    });
    map.on('click', function (e) {
      if (!placement) return;
      posForm = { lat: +e.lngLat.lat.toFixed(6), lon: +e.lngLat.lng.toFixed(6) };
      finPlacement(true);
    });
  }

  function poserReseau(lignes, st) {
    stations = st.features.map(function (f) { return { nom: f.properties.nom, lignes: f.properties.lignes, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }; });
    lignes.features.forEach(function (f) { lignesInfo[f.properties.ligne] = f.properties; });
    ordreLignes = Object.keys(lignesInfo).sort(function (a, b) { return (a[0] === 'T') - (b[0] === 'T') || a.localeCompare(b, 'fr', { numeric: true }); });
    var dl = $('sr-stations');
    stations.slice().sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); }).forEach(function (s) {
      var o = document.createElement('option'); o.value = s.nom; o.label = s.lignes.join(', '); dl.appendChild(o);
    });

    map.addSource('lignes', { type: 'geojson', data: lignes });
    map.addSource('stations', { type: 'geojson', data: st });
    map.addLayer({ id: 'lignes-halo', type: 'line', source: 'lignes', layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#FFFFFF', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 8], 'line-opacity': 0.9 } });
    map.addLayer({ id: 'lignes', type: 'line', source: 'lignes', layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'couleur'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 4.5],
        'line-opacity': ['case', ['boolean', ['feature-state', 'eteinte'], false], 0.18, 0.95] } });
    map.addLayer({ id: 'stations', type: 'circle', source: 'stations', minzoom: 11,
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 1.8, 15, 4.5], 'circle-color': '#FFFFFF',
        'circle-stroke-color': '#1C1D21', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 15, 1.2] } });
    map.addLayer({ id: 'stations-noms', type: 'symbol', source: 'stations', minzoom: 13.2,
      layout: { 'text-field': ['get', 'nom'], 'text-size': 12, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-optional': true },
      paint: { 'text-color': '#1C1D21', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.4 } });

    // Agenda : stations qui vont saturer (anneau) et lieux d'événement (losange de vigilance).
    map.addSource('st-vig', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'st-vig', type: 'circle', source: 'st-vig', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 15, 11], 'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-color': ['get', '_color'], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 15, 3.5] } });
    map.addSource('onde', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'onde', type: 'circle', source: 'onde', paint: { 'circle-radius': 10, 'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-color': '#DC2626', 'circle-stroke-width': 3, 'circle-stroke-opacity': 0 } });
    map.addSource('agenda', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'ag-halo', type: 'circle', source: 'agenda', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['*', 9, ['get', 'vig']], 15, ['*', 22, ['get', 'vig']]],
      'circle-color': ['get', '_color'], 'circle-opacity': 0.14, 'circle-blur': 0.6 } });
    map.addLayer({ id: 'ag-pt', type: 'symbol', source: 'agenda', layout: { 'text-field': '◆', 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 18, 15, 26], 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': ['get', '_color'], 'text-halo-color': '#FFFFFF', 'text-halo-width': 2 } });
    map.addLayer({ id: 'ag-lbl', type: 'symbol', source: 'agenda', minzoom: 12.5, layout: { 'text-field': ['get', 'lbl'], 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-max-width': 14, 'text-optional': true },
      paint: { 'text-color': ['get', '_color'], 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.6 } });
    clignoter();
    map.on('click', 'ag-pt', function (e) { if (placement) return; var p = e.features[0].properties; ouvrirAgenda(p.lat, p.lon); });
    map.on('mouseenter', 'ag-pt', function () { if (!placement) map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'ag-pt', function () { if (!placement) map.getCanvas().style.cursor = ''; });

    map.addSource('signaux', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'sig-glow', type: 'circle', source: 'signaux', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 10, 15, 26], 'circle-color': ['get', '_color'], 'circle-opacity': 0.12, 'circle-blur': 1 } });
    map.addLayer({ id: 'sig-ring', type: 'circle', source: 'signaux', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 6, 15, 12], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': ['get', '_color'], 'circle-stroke-width': 1, 'circle-stroke-opacity': 0.6 } });
    map.addLayer({ id: 'sig-dots', type: 'circle', source: 'signaux', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 7], 'circle-color': ['get', '_color'], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1.2,
      'circle-opacity': ['case', ['==', ['get', 'statut'], 'dementi'], 0.4, 1] } });
    map.on('click', 'sig-dots', function (e) { if (placement) return; var id = e.features[0].properties.id; ouvrirFiche(id); });
    map.on('mouseenter', 'sig-dots', function () { if (!placement) map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'sig-dots', function () { if (!placement) map.getCanvas().style.cursor = ''; });
  }

  // ── Données ───────────────────────────────────────────────────────────
  async function charger() {
    var r = await sb.from(TABLE).select('*').order('date_fait', { ascending: false }).limit(5000);
    if (r.error) { console.error(r.error); signaux = []; } else signaux = r.data || [];
    var a = await sb.from('tcl_agenda').select('*').gte('date_debut', jourParis(0)).lte('date_debut', jourParis(14)).order('date_debut', { ascending: true }).limit(500);
    if (a.error) { console.error(a.error); agenda = []; } else agenda = a.data || [];
    rendre();
  }

  function filtres() {
    var lim = filtre.periode === 'tout' ? null : new Date(Date.now() - (+filtre.periode) * 864e5).toISOString().slice(0, 10);
    return signaux.filter(function (s) {
      if (filtre.ligne && lignesDe(s).indexOf(filtre.ligne) < 0) return false;
      if (filtre.categorie && s.categorie !== filtre.categorie) return false;
      if (lim && s.date_fait < lim) return false;
      if (filtre.statut === 'actifs' && s.statut === 'dementi') return false;
      if (filtre.statut !== 'actifs' && filtre.statut !== 'tous' && s.statut !== filtre.statut) return false;
      return true;
    });
  }

  // Plusieurs signaux à la même station : répartis en petite couronne pour rester cliquables.
  function geojson(liste) {
    var groupes = {};
    liste.forEach(function (s) { if (s.lat != null && s.lon != null) { var k = s.lat.toFixed(4) + ',' + s.lon.toFixed(4); (groupes[k] = groupes[k] || []).push(s); } });
    var feats = [];
    Object.keys(groupes).forEach(function (k) {
      var g = groupes[k];
      g.forEach(function (s, i) {
        var dx = 0, dy = 0;
        if (g.length > 1) { var a = 2 * Math.PI * i / g.length, r = 0.00035; dx = r * Math.cos(a) / Math.cos(s.lat * Math.PI / 180); dy = r * Math.sin(a); }
        feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon + dx, s.lat + dy] },
          properties: { id: s.id, statut: s.statut, _color: COULEUR[s.categorie] || '#1C1D21' } });
      });
    });
    return { type: 'FeatureCollection', features: feats };
  }

  function compter(liste, fn) {
    var m = {};
    liste.forEach(function (s) { [].concat(fn(s)).forEach(function (k) { if (k) m[k] = (m[k] || 0) + 1; }); });
    return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], 'fr', { numeric: true }); });
  }

  function agendaVisible() {
    if (vueAgenda === 'off') return [];
    var de = jourParis(vueAgenda === '1' ? 1 : 0), a = jourParis(vueAgenda === '0' ? 0 : vueAgenda === '1' ? 1 : +vueAgenda);
    return agenda.filter(function (e) { var fin = e.date_fin || e.date_debut; return e.date_debut <= a && fin >= de; })
      .sort(function (x, y) { return x.date_debut.localeCompare(y.date_debut) || String(x.heure || '').localeCompare(String(y.heure || '')); });
  }

  // Vigilance 3 : losanges, halos et anneaux rouges clignotent (sauf si l'utilisateur a demandé moins d'animations).
  var vigStations = {};
  function clignoter() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var v3 = ['==', ['get', 'vig'], 3];
    var dernier = 0;
    (function pas(t) {
      requestAnimationFrame(pas);
      if (t - dernier < 40) return; // ~25 images par seconde suffisent
      dernier = t;
      var a = 0.5 + 0.5 * Math.cos(t / 260);            // clignotement franc, environ 1,6 s
      var k = (t % 1600) / 1600;                        // onde : s'élargit et s'efface en 1,6 s
      if (!map.getLayer('onde')) return;
      map.setPaintProperty('onde', 'circle-radius', ['*', ['get', 'taille'], 10 + 46 * k]);
      map.setPaintProperty('onde', 'circle-stroke-opacity', 0.9 * (1 - k));
      map.setPaintProperty('onde', 'circle-stroke-width', 4 - 3 * k);
      map.setPaintProperty('ag-pt', 'text-opacity', ['case', v3, 0.15 + 0.85 * a, 1]);
      map.setPaintProperty('ag-halo', 'circle-opacity', ['case', v3, 0.1 + 0.35 * a, 0.14]);
      map.setPaintProperty('st-vig', 'circle-stroke-opacity', ['case', v3, 0.15 + 0.85 * a, 1]);
      map.setPaintProperty('st-vig', 'circle-stroke-width', ['case', v3, 2.5 + 2.5 * a, 3]);
    })(0);
  }

  function rendreAgendaCarte(ag) {
    var parLieu = {}, parStation = {};
    vigStations = parStation;
    ag.forEach(function (e) {
      if (e.lat != null && e.lon != null) {
        var k = e.lat.toFixed(4) + ',' + e.lon.toFixed(4);
        var g = parLieu[k] = parLieu[k] || { lat: e.lat, lon: e.lon, vig: 0, n: 0, lieu: e.lieu || e.titre };
        g.vig = Math.max(g.vig, e.vigilance); g.n++;
      }
      (e.stations || []).forEach(function (n) { parStation[n] = Math.max(parStation[n] || 0, e.vigilance); });
    });
    map.getSource('agenda').setData({ type: 'FeatureCollection', features: Object.keys(parLieu).map(function (k) {
      var g = parLieu[k];
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
        properties: { lat: g.lat, lon: g.lon, vig: g.vig, _color: VIG[g.vig], lbl: g.lieu.replace(/ \(.*\)$/, '') + (g.n > 1 ? ' · ' + g.n + ' événements' : '') } };
    }) });
    var ondes = Object.keys(parLieu).filter(function (k) { return parLieu[k].vig === 3; }).map(function (k) { return [parLieu[k].lon, parLieu[k].lat, 1]; })
      .concat(stations.filter(function (s) { return parStation[s.nom] === 3; }).map(function (s) { return [s.lon, s.lat, 0.6]; }));
    map.getSource('onde').setData({ type: 'FeatureCollection', features: ondes.map(function (o) {
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [o[0], o[1]] }, properties: { taille: o[2] } };
    }) });
    map.getSource('st-vig').setData({ type: 'FeatureCollection', features: stations.filter(function (s) { return parStation[s.nom]; }).map(function (s) {
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { _color: VIG[parStation[s.nom]], vig: parStation[s.nom] } };
    }) });
  }

  function rendre() {
    var liste = filtres();
    if (map.getSource('agenda')) rendreAgendaCarte(agendaVisible());
    if (map.getSource('signaux')) map.getSource('signaux').setData(geojson(liste));
    if (map.getLayer('lignes')) map.setPaintProperty('lignes', 'line-opacity', filtre.ligne ? ['case', ['==', ['get', 'ligne'], filtre.ligne], 0.95, 0.15] : 0.95);
    rendreBarre(liste);
    rendreAnalyse(liste);
    rendreListe(liste);
  }

  // ── Barre de commande ─────────────────────────────────────────────────
  function jetonSelect(cle, valeurLib, options, courant, onChange) {
    var w = document.createElement('label');
    w.className = 'chip chip-edit chip-sel' + (courant ? ' chip-on' : '');
    w.innerHTML = '<span class="chip-key">' + esc(cle) + '</span><span class="chip-val">' + esc(valeurLib) + '</span>';
    var sel = document.createElement('select'); sel.setAttribute('aria-label', cle);
    options.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (o[0] === courant) op.selected = true; sel.appendChild(op); });
    sel.onchange = function () { onChange(sel.value); };
    w.appendChild(sel);
    return w;
  }

  function rendreBarre(liste) {
    var bar = $('chipbar'); bar.innerHTML = '';
    var p = document.createElement('span'); p.className = 'chip chip-pays';
    p.innerHTML = '<span class="chip-key">Réseau</span><span class="chip-val">TCL · métro et tram</span>';
    bar.appendChild(p);
    bar.appendChild(jetonSelect('Ligne', filtre.ligne || 'Toutes', [['', 'Toutes']].concat(ordreLignes.map(function (l) { return [l, l]; })), filtre.ligne,
      function (v) { filtre.ligne = v; rendre(); }));
    bar.appendChild(jetonSelect('Catégorie', filtre.categorie || 'Toutes', [['', 'Toutes']].concat(CATS.map(function (c) { return [c[0], c[0]]; })), filtre.categorie,
      function (v) { filtre.categorie = v; rendre(); }));
    var perLib = PERIODES.filter(function (x) { return x[0] === filtre.periode; })[0][1];
    bar.appendChild(jetonSelect('Période', perLib, PERIODES, filtre.periode === 'tout' ? '' : filtre.periode, function (v) { filtre.periode = v || 'tout'; rendre(); }));
    var stOpts = [['actifs', 'Hors démentis'], ['tous', 'Tous'], ['a_verifier', 'À vérifier'], ['confirme', 'Confirmés'], ['dementi', 'Démentis']];
    var stLib = stOpts.filter(function (x) { return x[0] === filtre.statut; })[0][1];
    bar.appendChild(jetonSelect('Statut', stLib, stOpts, filtre.statut === 'actifs' ? '' : filtre.statut, function (v) { filtre.statut = v || 'actifs'; rendre(); }));
    var agLib = AGENDA_OPTS.filter(function (x) { return x[0] === vueAgenda; })[0][1];
    bar.appendChild(jetonSelect('Agenda', agLib, AGENDA_OPTS, vueAgenda === '7' ? '' : vueAgenda, function (v) { vueAgenda = v || '7'; if (popup) popup.remove(); rendre(); }));
    if (filtre.ligne || filtre.categorie || filtre.periode !== 'tout' || filtre.statut !== 'actifs') {
      var rz = document.createElement('button'); rz.type = 'button'; rz.className = 'builder-reset'; rz.textContent = 'Tout effacer';
      rz.onclick = function () { filtre = { ligne: '', categorie: '', periode: 'tout', statut: 'actifs' }; rendre(); };
      bar.appendChild(rz);
    }
    var c = document.createElement('span'); c.id = 'counter'; c.textContent = liste.length + ' / ' + signaux.length + ' signaux';
    bar.appendChild(c);
  }

  // ── Panneau de lecture (gauche) ───────────────────────────────────────
  function barres(titre, rows, total, opts) {
    var max = rows.length ? rows[0][1] : 1;
    var h = '<div class="ana-sec"><div class="ana-sec-h"><span class="ana-sec-t">' + esc(titre) + '</span><span class="ana-sec-n">' + total + '</span></div>';
    if (!rows.length) h += '<div class="ana-empty">Rien pour ces filtres.</div>';
    rows.forEach(function (r) {
      var col = opts.couleur(r[0]);
      h += '<div class="ana-row ana-row-clic' + (opts.actif === r[0] ? ' ana-row-on' : '') + '" data-k="' + esc(r[0]) + '" data-t="' + opts.type + '" role="button" tabindex="0">' +
        (opts.pastille ? '<span class="sr-ligne-pastille" style="background:' + col + '">' + esc(r[0]) + '</span>' : '<span class="fp-dot" style="background:' + col + '"></span>') +
        (opts.pastille ? '' : '<span class="ana-row-l" title="' + esc(r[0]) + '">' + esc(r[0]) + '</span>') +
        '<span class="ana-row-track"><span class="ana-row-fill" style="width:' + Math.round(100 * r[1] / max) + '%;background:' + col + '"></span></span>' +
        '<span class="ana-row-v">' + r[1] + '</span></div>';
    });
    return h + '</div>';
  }

  function phrase(liste) {
    if (!liste.length) return signaux.length ? 'Aucun signal pour ces filtres.' : 'Aucun signal enregistré. Ajoutez le premier depuis le panneau de droite.';
    var per = { tout: '', '30': ' sur 30 jours', '90': ' sur 90 jours', '365': ' sur 12 mois' }[filtre.periode];
    var l = compter(liste, lignesDe), s = compter(liste, function (x) { return x.station; }), c = compter(liste, function (x) { return x.categorie; });
    var t = '<b>' + liste.length + (liste.length > 1 ? ' signaux' : ' signal') + '</b>' + per + '.';
    if (l.length && !filtre.ligne) t += ' En tête : <b>ligne ' + esc(l[0][0]) + '</b> (' + l[0][1] + ')';
    if (s.length && s[0][1] > 1) t += (l.length && !filtre.ligne ? ', ' : ' En tête : ') + '<b>' + esc(s[0][0]) + '</b> (' + s[0][1] + ')';
    if (l.length && !filtre.ligne || s.length && s[0][1] > 1) t += '.';
    if (c.length && !filtre.categorie && liste.length > 1) {
      var tete = c.filter(function (x) { return x[1] === c[0][1]; }).map(function (x) { return '<b>' + esc(x[0].toLowerCase()) + '</b>'; });
      t += tete.length === 1 ? ' Catégorie la plus fréquente : ' + tete[0] + '.'
        : tete.length <= 3 ? ' À égalité en tête : ' + tete.join(', ') + ' (' + c[0][1] + ' chacune).' : '';
    }
    return t;
  }

  function rendreAnalyse(liste) {
    var el = $('analysis');
    var ouvert = !el.dataset.init || el.classList.contains('ana-open');
    el.dataset.init = '1';
    var parLigne = compter(liste, lignesDe);
    var parStation = compter(liste, function (x) { return x.station; }).slice(0, 8);
    var parCat = compter(liste, function (x) { return x.categorie; });
    el.className = ouvert ? 'ana-open' : '';
    el.innerHTML = '<div class="ana-head" role="button" tabindex="0"><span class="ana-title">Lecture</span><span class="ana-badge">' + liste.length + '</span>' +
      '<span class="ana-caret"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 9l6 6 6-6"/></svg></span></div>' +
      '<div class="ana-body">' + sectionAgenda() + '<div class="sr-phrase">' + phrase(liste) + '</div>' + (function () {
        var n = signaux.filter(function (x) { return x.statut === 'a_verifier' && (x.origine === 'collecte' || x.origine === 'reseaux'); }).length;
        return n && filtre.statut !== 'a_verifier' ? '<button type="button" class="sr-a-valider" id="sr-a-valider">' + n + (n > 1 ? ' signaux' : ' signal') + ' de la collecte à valider</button>' : '';
      })() +
      barres('Par catégorie', parCat, parCat.length, { type: 'categorie', actif: filtre.categorie, couleur: function (k) { return COULEUR[k] || '#1C1D21'; } }) +
      barres('Par ligne', parLigne, parLigne.length, { type: 'ligne', actif: filtre.ligne, pastille: true, couleur: function (k) { return (lignesInfo[k] && lignesInfo[k].couleur) || '#52525B'; } }) +
      barres('Stations les plus touchées', parStation, parStation.length, { type: 'station', couleur: function () { return '#1C1D21'; } }) +
      '<div class="sr-note">Cotation OTAN : fiabilité de la source (A à F) et crédibilité de l\'information (1 à 6), saisies par l\'analyste. Tracé du réseau : SYTRAL Mobilités, données ouvertes.</div></div>';
    el.querySelector('.ana-head').onclick = function () { el.classList.toggle('ana-open'); };
    el.querySelectorAll('.sr-ag-row').forEach(function (b) {
      b.onclick = function () { var e = agenda.filter(function (x) { return x.id === b.dataset.id; })[0]; if (e) ouvrirAgenda(e.lat, e.lon, e); };
    });
    if ($('sr-a-valider')) $('sr-a-valider').onclick = function () { filtre = { ligne: '', categorie: '', periode: 'tout', statut: 'a_verifier' }; rendre(); };
    el.querySelectorAll('.ana-row-clic').forEach(function (row) {
      row.onclick = function () {
        var k = row.dataset.k, t = row.dataset.t;
        if (t === 'categorie') { filtre.categorie = filtre.categorie === k ? '' : k; rendre(); }
        else if (t === 'ligne') { filtre.ligne = filtre.ligne === k ? '' : k; rendre(); }
        else { var st = stationParNom(k); if (st) map.flyTo({ center: [st.lon, st.lat], zoom: 15.5 }); }
      };
    });
  }

  // ── Liste des signaux (droite) ────────────────────────────────────────
  function rendreListe(liste) {
    var el = $('news');
    var ouvert = !el.dataset.init || el.classList.contains('news-open');
    el.dataset.init = '1';
    el.className = ouvert ? 'news-open' : '';
    var h = '<div class="news-head" role="button" tabindex="0"><span class="news-title">Signaux</span><span class="news-badge">' + liste.length + '</span>' +
      '<span class="news-caret"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 9l6 6 6-6"/></svg></span></div><div class="news-list">' +
      '<button type="button" class="sr-ajout" id="sr-ajout">+ Ajouter un signal</button>';
    if (!liste.length) h += '<div class="news-empty">Aucun signal pour ces filtres.</div>';
    liste.forEach(function (s, i) {
      var col = COULEUR[s.categorie] || '#1C1D21';
      var lieu = [s.station, lignesDe(s).join(', ')].filter(Boolean).join(' · ');
      h += '<div class="news-row' + (s.statut === 'dementi' ? ' sr-dementi' : '') + '" style="--c:' + col + ';--i:' + Math.min(i, 20) + '"><span class="news-accent"></span>' +
        '<button type="button" class="news-open-pt" data-id="' + esc(s.id) + '"><span class="news-main">' +
        '<span class="news-top"><span class="news-type">' + esc(s.titre) + '</span><span class="news-when">' + dateFr(s.date_fait) + '</span></span>' +
        '<span class="news-top"><span class="news-actor">' + esc(s.categorie) + '</span>' + (cote(s) ? '<span class="sr-cote">' + esc(cote(s)) + '</span>' : '') + '</span>' +
        '<span class="news-top"><span class="sr-statut">' + esc(lieu || 'Lieu non précisé') + (s.lat == null ? ' · non placé' : '') + '</span><span class="sr-statut' + (s.statut === 'a_verifier' ? ' sr-av' : '') + '">' + (s.origine === 'collecte' ? 'Presse · ' : s.origine === 'reseaux' ? 'Telegram · ' : '') + esc(STATUTS[s.statut] || '') + '</span></span>' +
        '</span></button></div>';
    });
    el.innerHTML = h + '</div>';
    el.querySelector('.news-head').onclick = function () { el.classList.toggle('news-open'); };
    $('sr-ajout').onclick = function () { ouvrirDialogue(null); };
    el.querySelectorAll('.news-open-pt').forEach(function (b) { b.onclick = function () { ouvrirFiche(b.dataset.id, true); }; });
  }

  // ── Agenda : section du panneau et fiche ──────────────────────────────
  function sectionAgenda() {
    if (vueAgenda === 'off') return '';
    var ag = agendaVisible();
    var lib = AGENDA_OPTS.filter(function (x) { return x[0] === vueAgenda; })[0][1].toLowerCase();
    var h = '<div class="ana-sec sr-ag"><div class="ana-sec-h"><span class="ana-sec-t">À venir · ' + esc(lib) + ' <span class="ana-sec-n">' + ag.length + '</span></span><a class="sr-bulletin" href="bulletin/" target="_blank" rel="noopener">Bulletin du jour</a></div>';
    if (!ag.length) return h + '<div class="sr-ag-vide">Aucun événement à risque repéré.</div></div>';
    var max = Math.max.apply(null, ag.map(function (e) { return e.vigilance; }));
    var aujourd = ag.filter(function (e) { return e.date_debut <= jourParis(0); });
    if (aujourd.length) {
      var m = Math.max.apply(null, aujourd.map(function (e) { return e.vigilance; }));
      h += '<div class="sr-ag-jour" style="--v:' + VIG[m] + '">Aujourd\'hui : ' + esc(VIG_LIB[m].toLowerCase()) + '</div>';
    } else if (max >= 2) {
      h += '<div class="sr-ag-jour" style="--v:' + VIG[max] + '">Pic de la période : ' + esc(VIG_LIB[max].toLowerCase()) + '</div>';
    }
    ag.slice(0, 12).forEach(function (e) {
      h += '<button type="button" class="sr-ag-row" data-id="' + esc(e.id) + '" style="--v:' + VIG[e.vigilance] + '">' +
        '<span class="sr-ag-v">' + e.vigilance + '</span><span class="sr-ag-txt"><span class="sr-ag-t">' + esc(e.titre) + '</span>' +
        '<span class="sr-ag-m">' + esc(jourCourt(e.date_debut)) + (e.heure ? ' · ' + esc(e.heure) : '') + ((e.stations || []).length ? ' · ' + esc(e.stations.slice(0, 2).join(', ')) : '') + '</span></span></button>';
    });
    if (ag.length > 12) h += '<div class="sr-ag-vide">Et ' + (ag.length - 12) + ' autres : réduire la période.</div>';
    return h + '</div>';
  }

  function ouvrirAgenda(lat, lon, seul) {
    var ag = agendaVisible().filter(function (e) { return seul ? e.id === seul.id : (e.lat != null && Math.abs(e.lat - lat) < 1e-4 && Math.abs(e.lon - lon) < 1e-4); });
    if (!ag.length) return;
    var row = function (k, v, cls) { return v ? '<div class="popup-row' + (cls ? ' ' + cls : '') + '"><span class="popup-key">' + k + '</span><span class="popup-val">' + v + '</span></div>' : ''; };
    var vmax = Math.max.apply(null, ag.map(function (e) { return e.vigilance; }));
    var html = '<div class="popup-header"><span class="popup-dot-bar" style="background:' + VIG[vmax] + '"></span><span class="popup-actor">' + esc(ag[0].lieu || TYPES[ag[0].type] || 'Événement') + '</span></div><div class="popup-body">';
    ag.forEach(function (e, i) {
      var src = urlSure(e.source_url);
      html += (i ? '<div class="sr-ag-sep"></div>' : '') +
        row('Événement', esc(e.titre)) +
        row('Quand', '<span class="popup-mono">' + esc(jourCourt(e.date_debut)) + ' ' + dateFr(e.date_debut) + (e.heure ? ' · ' + esc(e.heure) : '') + '</span>') +
        row('Type', esc(TYPES[e.type] || e.type)) +
        row('Vigilance', '<span class="sr-vig" style="--v:' + VIG[e.vigilance] + '">' + esc(VIG_LIB[e.vigilance]) + '</span>') +
        row('Pourquoi', esc(e.motif), 'popup-desc') +
        row('Stations', esc((e.stations || []).join(', ')) + ((e.lignes || []).length ? ' <span class="popup-mono">(' + esc(e.lignes.join(', ')) + ')</span>' : '')) +
        ((e.source_nom || src) ? '<div class="popup-sources"><span>Source</span>' + (src ? '<a href="' + esc(src) + '" target="_blank" rel="noopener noreferrer">' + esc(e.source_nom || 'Lien') + '</a>' : '<span>' + esc(e.source_nom) + '</span>') + '</div>' : '');
    });
    html += '</div>';
    if (popup) popup.remove();
    var pos = ag[0].lat != null ? [ag[0].lon, ag[0].lat] : null;
    if (!pos) { var st = (ag[0].stations || []).map(stationParNom).filter(Boolean)[0]; if (st) pos = [st.lon, st.lat]; }
    if (!pos) pos = [4.8357, 45.7578];
    map.flyTo({ center: pos, zoom: Math.max(map.getZoom(), 13.5), offset: [0, -200] });
    popup = new mapboxgl.Popup({ className: 'humint-popup', maxWidth: '380px', offset: 14, anchor: 'top' }).setLngLat(pos).setHTML(html).addTo(map);
  }

  // ── Fiche (popup) ─────────────────────────────────────────────────────
  function trouver(id) { return signaux.filter(function (s) { return s.id === id; })[0]; }
  function stationParNom(n) { var k = norm(n); return stations.filter(function (s) { return norm(s.nom) === k; })[0]; }

  function ouvrirFiche(id, voler) {
    var s = trouver(id); if (!s) return;
    var col = COULEUR[s.categorie] || '#1C1D21';
    var row = function (k, v, cls) { return v ? '<div class="popup-row' + (cls ? ' ' + cls : '') + '"><span class="popup-key">' + k + '</span><span class="popup-val">' + v + '</span></div>' : ''; };
    var src = urlSure(s.source_url);
    var html = '<div class="popup-header"><span class="popup-dot-bar" style="background:' + col + '"></span><span class="popup-actor">' + esc(s.categorie) + '</span></div>' +
      '<div class="popup-body">' +
      row('Signal', esc(s.titre)) +
      row('Date', '<span class="popup-mono">' + dateFr(s.date_fait) + (s.heure ? ' · ' + esc(s.heure) : '') + '</span>') +
      row('Lieu', esc([s.station, lignesDe(s).length ? 'ligne ' + lignesDe(s).join(', ') : ''].filter(Boolean).join(' · ') || 'Non précisé')) +
      row('Cote', cote(s) ? '<span class="popup-mono">' + esc(cote(s)) + '</span>' : 'Non cotée') +
      row('Statut', esc(STATUTS[s.statut] || '')) +
      row('Résumé', esc(s.resume), 'popup-desc') +
      ((s.source_nom || src) ? '<div class="popup-sources"><span>Source</span>' + (src ? '<a href="' + esc(src) + '" target="_blank" rel="noopener noreferrer">' + esc(s.source_nom || 'Lien') + '</a>' : '<span>' + esc(s.source_nom) + '</span>') + '</div>' : '') +
      '<div class="sr-fiche-act">' + (s.statut === 'a_verifier' ? '<button type="button" data-act="confirme">Confirmer</button><button type="button" data-act="dementi">Démentir</button>' : '') +
      '<button type="button" data-act="modifier">Modifier</button></div>' +
      (s.origine === 'reseaux' ? '<div class="sr-origine">Relevé sur un canal Telegram public. Source et information non évaluées (F6) : à recouper avant toute diffusion.</div>' : '') +
      (s.origine === 'collecte' ? '<div class="sr-origine">Trouvé par la collecte automatique. Cote de crédibilité provisoire : 2 si plusieurs médias le rapportent, 3 sinon.</div>' : '') + '</div>';
    if (popup) popup.remove();
    if (s.lat == null) { ouvrirDialogue(s); return; }
    if (voler) map.flyTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 14.5), offset: [0, -200] });
    popup = new mapboxgl.Popup({ className: 'humint-popup', maxWidth: '360px', offset: 12, anchor: voler ? 'top' : undefined }).setLngLat([s.lon, s.lat]).setHTML(html).addTo(map);
    popup.getElement().querySelector('[data-act="modifier"]').onclick = function () { popup.remove(); ouvrirDialogue(s); };
    popup.getElement().querySelectorAll('[data-act="confirme"],[data-act="dementi"]').forEach(function (b) {
      b.onclick = async function () {
        b.disabled = true;
        var r = await sb.from(TABLE).update({ statut: b.dataset.act }).eq('id', s.id);
        if (r.error) { b.disabled = false; alert('Enregistrement refusé : ' + r.error.message); return; }
        s.statut = b.dataset.act; popup.remove(); rendre(); ouvrirFiche(s.id, false);
      };
    });
  }

  // ── Saisie ────────────────────────────────────────────────────────────
  var form = $('sr-form'), dlg = $('sr-dialog');
  (function () {
    var sel = form.elements.categorie;
    CATS.forEach(function (c) { var o = document.createElement('option'); o.value = c[0]; o.textContent = c[0]; sel.appendChild(o); });
    dlg.querySelectorAll('[data-fermer]').forEach(function (b) { b.onclick = function () { dlg.close(); }; });
    form.elements.station.addEventListener('input', function () {
      var st = stationParNom(form.elements.station.value);
      if (st) { posForm = { lat: st.lat, lon: st.lon }; if (!form.elements.ligne.value) form.elements.ligne.value = st.lignes.join(', '); majPos(); }
    });
    $('sr-placer-btn').onclick = commencerPlacement;
    $('sr-placer-x').onclick = function () { finPlacement(false); };
    form.addEventListener('submit', function (e) { e.preventDefault(); enregistrer(); });
    $('sr-suppr').onclick = supprimer;
  })();

  function finPlacement(ok) {
    placement = false; document.body.classList.remove('sr-placement'); $('sr-placer').hidden = true;
    if (ok) majPos();
    dlg.showModal();
  }
  function commencerPlacement() { placement = true; dlg.close(); document.body.classList.add('sr-placement'); $('sr-placer').hidden = false; }

  function majPos() {
    $('sr-pos').innerHTML = posForm ? 'Position : ' + posForm.lat.toFixed(5) + ', ' + posForm.lon.toFixed(5) + ' · <button type="button" id="sr-placer-btn2">déplacer sur la carte</button>'
      : 'Position : choisissez une station ou <button type="button" id="sr-placer-btn2">placez-le sur la carte</button>.';
    $('sr-placer-btn2').onclick = commencerPlacement;
  }

  function ouvrirDialogue(s) {
    enEdition = s;
    form.reset(); $('sr-err').textContent = '';
    $('sr-dialog-t').textContent = s ? 'Modifier le signal' : 'Nouveau signal';
    $('sr-suppr').hidden = !s;
    ['titre', 'date_fait', 'heure', 'categorie', 'station', 'ligne', 'resume', 'source_nom', 'source_url', 'fiabilite', 'credibilite', 'statut'].forEach(function (k) {
      if (s && s[k] != null) form.elements[k].value = s[k];
    });
    if (!s) form.elements.date_fait.value = new Date().toISOString().slice(0, 10);
    posForm = s && s.lat != null ? { lat: s.lat, lon: s.lon } : null;
    majPos();
    dlg.showModal();
  }

  async function enregistrer() {
    var f = form.elements, v = function (k) { var x = String(f[k].value || '').trim(); return x || null; };
    var ligne = v('ligne') ? v('ligne').split(/[,;\s]+/).map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean).join(', ') : null;
    var row = { titre: v('titre'), date_fait: v('date_fait'), heure: v('heure'), categorie: v('categorie'), station: v('station'), ligne: ligne,
      resume: v('resume'), source_nom: v('source_nom'), source_url: urlSure(v('source_url')) || null,
      fiabilite: v('fiabilite'), credibilite: v('credibilite') ? +v('credibilite') : null, statut: v('statut') || 'a_verifier',
      lat: posForm ? posForm.lat : null, lon: posForm ? posForm.lon : null };
    if (v('source_url') && !row.source_url) { $('sr-err').textContent = 'Le lien doit commencer par http:// ou https://.'; return; }
    $('sr-ok').disabled = true;
    var r = enEdition ? await sb.from(TABLE).update(row).eq('id', enEdition.id).select() : await sb.from(TABLE).insert(row).select();
    $('sr-ok').disabled = false;
    if (r.error || !r.data || !r.data.length) { $('sr-err').textContent = 'Enregistrement refusé : ' + ((r.error && r.error.message) || 'accès non autorisé'); return; }
    dlg.close();
    await charger();
    if (r.data[0].lat != null) ouvrirFiche(r.data[0].id, true);
  }

  async function supprimer() {
    if (!enEdition || !confirm('Supprimer définitivement ce signal ?')) return;
    var r = await sb.from(TABLE).delete().eq('id', enEdition.id);
    if (r.error) { $('sr-err').textContent = 'Suppression refusée : ' + r.error.message; return; }
    dlg.close(); if (popup) popup.remove(); await charger();
  }

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && placement) finPlacement(false); });
  demarrer();
})();
