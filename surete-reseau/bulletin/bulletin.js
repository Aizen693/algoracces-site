/**
 * Bulletin sûreté réseau TCL : synthèse imprimable du jour.
 * Données lues dans Supabase (tcl_agenda, tcl_signaux), lecture réservée à is_admin() par la RLS.
 * Le contrôle de rôle fait ici n'affiche que le bon message ; le vrai mur est la RLS.
 */
(function () {
  'use strict';

  mapboxgl.accessToken = 'pk.eyJ1IjoiYXo2OTMiLCJhIjoiY21uMGlhY2ZyMGx6bDJycjAxYWZjbWt5eiJ9.SQqOLLgLwWKnUGMztrSArg';
  var VIG = { 1: '#71717A', 2: '#D97706', 3: '#B91C1C' };
  var VIG_LIB = { 1: 'Affluence ordinaire', 2: 'Forte affluence', 3: 'Affluence et tension' };
  var STATUTS = { a_verifier: 'À vérifier', confirme: 'Confirmé', dementi: 'Démenti' };
  var ORIGINES = { saisie: 'Analyste', collecte: 'Presse', reseaux: 'Telegram' };
  var COULEUR = { 'Atteinte aux personnes': '#C0392B', 'Atteinte au personnel': '#A0522D', 'Vol': '#E67E22', 'Harcèlement': '#D6336C',
    'Intrusion / voies': '#2563EB', 'Colis suspect': '#0E9F9F', 'Dégradation / vandalisme': '#6B8E23', 'Usurpation / faux agents': '#B7791F',
    'Menace / appel en ligne': '#374151', 'Rumeur / désinformation': '#7C3AED', 'Rassemblement / manifestation': '#0369A1' };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function jour(n) { return new Date(Date.now() + (n || 0) * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); }
  function dateLongue(d) { return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  function dateCourte(d) { return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); }
  function lignesDe(s) { return String(s.ligne || '').split(/[,;\s]+/).filter(Boolean); }
  function pluriel(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }

  function verrou(t, p, bouton) {
    $('bl-verrou-t').textContent = t; $('bl-verrou-p').textContent = p || '';
    var a = $('bl-verrou-a'); a.innerHTML = '';
    if (bouton) { var b = document.createElement('button'); b.type = 'button'; b.textContent = bouton[0]; b.onclick = bouton[1]; a.appendChild(b); }
  }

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
  async function demarrer() {
    var sb;
    try { sb = await attendreAuth(); } catch (e) { verrou('Connexion impossible', 'Le service de connexion ne répond pas. Rechargez la page.'); return; }
    var sess = (await sb.auth.getSession()).data.session;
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
    if (!sess) { verrou('Document réservé', 'Connectez-vous avec un compte autorisé.', ['Se connecter', function () { window.algorAuth.openLogin && window.algorAuth.openLogin('login'); }]); return; }
    var r = await Promise.all([sb.from('profiles').select('role').eq('id', sess.user.id).maybeSingle(), sb.rpc('a_outil', { p_outil: 'surete-reseau' })]);
    if (!(r[0].data && r[0].data.role === 'admin') && r[1].data !== true) {
      verrou('Accès réservé', 'Ce document s\'ouvre depuis votre espace client, avec la double authentification.', ['Aller à mon espace', function () { location.href = '/espace/'; }]);
      return;
    }

    var J0 = jour(0), J1 = jour(1), J7 = jour(7);
    var res = await Promise.all([
      sb.from('tcl_agenda').select('*').gte('date_debut', J0).lte('date_debut', J7).order('date_debut', { ascending: true }).limit(300),
      sb.from('tcl_signaux').select('*').order('date_fait', { ascending: false }).limit(5000)
    ]);
    var agenda = (res[0].data || []).sort(function (a, b) { return a.date_debut.localeCompare(b.date_debut) || String(a.heure || '').localeCompare(String(b.heure || '')); });
    var signaux = res[1].data || [];
    document.documentElement.classList.remove('bl-attente');
    rendre(agenda, signaux, J0, J1);
    $('bl-imprimer').onclick = function () { window.print(); };
  }

  function tableAgenda(liste, avecJour) {
    if (!liste.length) return '<p class="bl-vide">Aucun événement à risque repéré.</p>';
    return '<table><thead><tr><th>' + (avecJour ? 'Jour' : 'Heure') + '</th><th>Événement</th><th>Stations concernées</th><th>Vig.</th></tr></thead><tbody>' +
      liste.map(function (e) {
        return '<tr><td class="n">' + esc(avecJour ? dateCourte(e.date_debut) + (e.heure ? ' · ' + e.heure : '') : (e.date_debut === jour(0) ? '' : 'Demain ') + (e.heure || '')) + '</td>' +
          '<td>' + esc(e.titre) + (e.motif ? '<span class="bl-m">' + esc(e.motif) + '</span>' : '') + '</td>' +
          '<td>' + esc((e.stations || []).join(', ') || e.lieu || '') + ((e.lignes || []).length ? '<span class="bl-m">' + esc(e.lignes.join(', ')) + '</span>' : '') + '</td>' +
          '<td><span class="bl-v" style="--v:' + VIG[e.vigilance] + '">' + e.vigilance + '</span></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function tableSignaux(liste, vide) {
    if (!liste.length) return '<p class="bl-vide">' + esc(vide) + '</p>';
    return '<table><thead><tr><th>Date</th><th>Signal</th><th>Lieu</th><th>Cote</th><th>Statut</th></tr></thead><tbody>' +
      liste.slice(0, 12).map(function (s) {
        return '<tr><td class="n">' + esc(s.date_fait.split('-').reverse().join('/')) + '</td>' +
          '<td><span class="bl-c" style="--c:' + (COULEUR[s.categorie] || '#1C1D21') + '"></span>' + esc(s.titre) + '<span class="bl-m">' + esc(s.categorie) + ' · ' + esc(ORIGINES[s.origine] || '') + (s.source_nom ? ' · ' + esc(s.source_nom) : '') + '</span></td>' +
          '<td>' + esc([s.station, lignesDe(s).join(', ')].filter(Boolean).join(' · ') || 'Non précisé') + '</td>' +
          '<td class="n">' + esc((s.fiabilite || '') + (s.credibilite || '')) + '</td>' +
          '<td' + (s.statut === 'a_verifier' ? ' class="bl-av"' : '') + '>' + esc(STATUTS[s.statut] || '') + '</td></tr>';
      }).join('') + '</tbody></table>' + (liste.length > 12 ? '<p class="bl-vide">Et ' + (liste.length - 12) + ' autres, dans la page de veille.</p>' : '');
  }

  function rendre(agenda, signaux, J0, J1) {
    var maintenant = new Date();
    $('bl-date').textContent = 'Situation du ' + dateLongue(J0) + ', établie à ' + maintenant.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ') + '.';

    var proche = agenda.filter(function (e) { return e.date_debut <= J1; });
    var duJour = agenda.filter(function (e) { return e.date_debut <= J0; });
    var semaine = agenda.filter(function (e) { return e.date_debut > J1; });
    var vj = duJour.length ? Math.max.apply(null, duJour.map(function (e) { return e.vigilance; })) : 1;
    // À vigilance égale, le match ou la manifestation passe devant le concert (plus de monde, plus de tension).
    var rang = { sport: 0, manifestation: 1 };
    var pire = duJour.filter(function (e) { return e.vigilance === vj; }).sort(function (a, b) { return (rang[a.type] == null ? 9 : rang[a.type]) - (rang[b.type] == null ? 9 : rang[b.type]); });
    var stPire = [];
    pire.forEach(function (e) { (e.stations || []).forEach(function (s) { if (stPire.indexOf(s) < 0) stPire.push(s); }); });
    $('bl-vig').style.setProperty('--v', VIG[vj]);
    $('bl-vig').innerHTML = '<span class="bl-vig-n">' + vj + '</span><span><span class="bl-vig-t">Vigilance du jour : ' + esc(VIG_LIB[vj].toLowerCase()) + '</span><br>' +
      '<span class="bl-vig-s">' + (duJour.length ? esc(pluriel(duJour.length, 'événement', 'événements')) + ' aujourd\'hui' + (stPire.length ? ' ; stations les plus exposées : ' + esc(stPire.slice(0, 4).join(', ')) : '') : 'Aucun événement à risque repéré aujourd\'hui') + '.</span></span>';

    // Faits survenus dans les 48 dernières heures (démentis exclus), et file des signaux à valider, quelle que soit leur date.
    var limJ = jour(-2);
    var nouveaux = signaux.filter(function (s) { return s.statut !== 'dementi' && s.date_fait >= limJ; });
    var enAttente = signaux.filter(function (s) { return s.statut === 'a_verifier'; });
    var s30 = signaux.filter(function (s) { return s.statut !== 'dementi' && s.date_fait >= jour(-30); });
    var parLigne = {};
    s30.forEach(function (s) { lignesDe(s).forEach(function (l) { parLigne[l] = (parLigne[l] || 0) + 1; }); });
    var tete = Object.keys(parLigne).sort(function (a, b) { return parLigne[b] - parLigne[a]; })[0];

    var phrases = [];
    if (duJour.length) phrases.push('Aujourd\'hui, ' + pluriel(duJour.length, 'événement charge', 'événements chargent') + ' le réseau ; le plus exposé : ' + pire[0].titre + (pire[0].heure ? ', à ' + pire[0].heure : '') + '.');
    else phrases.push('Aucun événement à forte affluence repéré aujourd\'hui.');
    var pic = semaine.filter(function (e) { return e.vigilance === 3; })[0] || semaine.filter(function (e) { return e.vigilance === 2; })[0];
    if (pic) phrases.push('À surveiller dans la semaine : ' + pic.titre + ', ' + dateCourte(pic.date_debut) + (pic.heure ? ' à ' + pic.heure : '') + ' (vigilance ' + pic.vigilance + ').');
    phrases.push((nouveaux.length ? pluriel(nouveaux.length, 'fait signalé', 'faits signalés') + ' sur le réseau en 48 heures' : 'Aucun fait signalé sur le réseau en 48 heures') +
      (enAttente.length ? ' ; ' + pluriel(enAttente.length, 'signal attend', 'signaux attendent') + ' une validation.' : '.'));
    if (tete) phrases.push('Sur 30 jours, la ligne ' + tete + ' concentre le plus de signaux (' + parLigne[tete] + ').');
    $('bl-lecture').innerHTML = phrases.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');

    $('bl-ag-proche').innerHTML = tableAgenda(proche, false);
    $('bl-ag-semaine').innerHTML = tableAgenda(semaine, true);
    $('bl-signaux').innerHTML = tableSignaux(nouveaux, 'Aucun fait signalé sur le réseau en 48 heures.');
    $('bl-attente').innerHTML = tableSignaux(enAttente, 'Aucun signal en attente.');

    carte(proche, nouveaux);
  }

  function carte(proche, nouveaux) {
    var map = new mapboxgl.Map({ container: 'bl-carte', style: 'mapbox://styles/mapbox/light-v11', center: [4.86, 45.755], zoom: 11.3,
      interactive: false, attributionControl: false, preserveDrawingBuffer: true, language: 'fr' });
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
    map.on('load', function () {
      Promise.all([fetch('../data/lignes.geojson?v=20261209a').then(function (r) { return r.json(); }), fetch('../data/stations.geojson?v=20261209a').then(function (r) { return r.json(); })])
        .then(function (d) {
          var st = {}; d[1].features.forEach(function (f) { st[f.properties.nom] = f.geometry.coordinates; });
          map.addSource('lignes', { type: 'geojson', data: d[0] });
          map.addLayer({ id: 'lignes', type: 'line', source: 'lignes', paint: { 'line-color': ['get', 'couleur'], 'line-width': 2.2, 'line-opacity': 0.85 } });
          var vigSt = {}, pts = [], bornes = new mapboxgl.LngLatBounds();
          proche.forEach(function (e) {
            (e.stations || []).forEach(function (n) { if (st[n]) vigSt[n] = Math.max(vigSt[n] || 0, e.vigilance); });
            if (e.lat != null) { pts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [e.lon, e.lat] }, properties: { c: VIG[e.vigilance], t: '◆' } }); bornes.extend([e.lon, e.lat]); }
          });
          Object.keys(vigSt).forEach(function (n) { pts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: st[n] }, properties: { c: VIG[vigSt[n]], t: 'anneau' } }); bornes.extend(st[n]); });
          nouveaux.forEach(function (s) { if (s.lat != null) { pts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { c: COULEUR[s.categorie] || '#1C1D21', t: 'signal' } }); bornes.extend([s.lon, s.lat]); } });
          map.addSource('pts', { type: 'geojson', data: { type: 'FeatureCollection', features: pts } });
          map.addLayer({ id: 'anneaux', type: 'circle', source: 'pts', filter: ['==', ['get', 't'], 'anneau'], paint: { 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 3 } });
          map.addLayer({ id: 'signaux', type: 'circle', source: 'pts', filter: ['==', ['get', 't'], 'signal'], paint: { 'circle-radius': 5, 'circle-color': ['get', 'c'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } });
          map.addLayer({ id: 'lieux', type: 'symbol', source: 'pts', filter: ['==', ['get', 't'], '◆'], layout: { 'text-field': '◆', 'text-size': 22, 'text-allow-overlap': true }, paint: { 'text-color': ['get', 'c'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });
          if (!bornes.isEmpty()) map.fitBounds(bornes, { padding: 40, maxZoom: 13.5, duration: 0 });
          $('bl-legende').textContent = 'Losange : lieu d\'un événement aujourd\'hui ou demain. Anneau : station exposée (gris 1, ambre 2, rouge 3). Point : fait signalé dans les 48 heures, couleur de sa catégorie.';
        });
    });
  }

  demarrer();
})();
