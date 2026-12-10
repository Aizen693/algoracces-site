/**
 * Espace client fermé (/espace/).
 * Un client = une organisation (table organisations). Il voit ses outils (organisations.outils)
 * et ses dossiers (Storage privé « espaces », sous <id de l'organisation>/). Algor Acces (admin)
 * choisit l'espace affiché. Le mur réel est la RLS : a_outil(), espace_autorise(), session_conforme().
 */
(function () {
  'use strict';

  var BUCKET = 'espaces';
  var REPERE = '.dossier'; // fichier vide qui fait exister un dossier vide
  var LOGOS = {
    tcl: '<svg class="es-logo" viewBox="0 0 122 50" role="img" aria-label="TCL"><path fill="currentColor" d="m84.4 30.2h-24.1c-2.9 0-5.1-2.4-5.1-5.2 0-2.8 2.3-5.1 5.1-5.1h24.1l-0.6-7.9c-7.9-14.3-31-15.6-40.5-2.2v-7.7h-43.3v15.7h11.8v30.2h19.6v-30.2h7.7c-8.3 27.5 29.7 44.4 44.6 20.2l0.6-7.8z"/><path fill="currentColor" fill-rule="evenodd" d="m104.3 31.4v-29.4h-20.5v10l12.1 12.9-12.1 13v10h38.2v-16.5h-17.7z"/></svg>'
  };
  var OUTILS = {
    'surete-reseau': {
      titre: 'Veille sûreté réseau',
      texte: 'Carte des faits signalés sur le métro et le tram, agenda des événements à risque et veille des réseaux sociaux, mis à jour chaque matin.',
      liens: [['Ouvrir la carte', '/surete-reseau/'], ['Bulletin du jour', '/surete-reseau/bulletin/']],
      chiffres: chiffresSurete
    }
  };
  var TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', doc: 'application/msword', xls: 'application/vnd.ms-excel',
    ppt: 'application/vnd.ms-powerpoint', zip: 'application/zip', json: 'application/json', geojson: 'application/geo+json', kml: 'application/vnd.google-earth.kml+xml' };
  var MAX = 50 * 1024 * 1024;

  var $ = function (id) { return document.getElementById(id); };
  var sb, org, chemin = '', ecoute = false, etatSess = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function taille(o) { if (o == null) return ''; if (o < 1024) return o + ' o'; if (o < 1048576) return Math.round(o / 1024) + ' Ko'; return (o / 1048576).toFixed(1).replace('.', ',') + ' Mo'; }
  function quand(d) { return d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; }
  function etat(t, err) { var e = $('es-etat'); e.textContent = t || ''; e.className = 'es-etat' + (err ? ' err' : ''); }
  function jour(n) { return new Date(Date.now() + (n || 0) * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); }
  // Nom de fichier sûr pour le Storage : sans accents ni caractères spéciaux.
  function nomSur(n) {
    return String(n).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ._()-]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'fichier';
  }

  function verrou(t, p, actions) {
    $('es-verrou-t').textContent = t; $('es-verrou-p').textContent = p || '';
    var a = $('es-verrou-a'); a.innerHTML = '';
    (actions || []).forEach(function (x) {
      var b = document.createElement(x[2] ? 'a' : 'button');
      b.className = 'es-btn'; b.textContent = x[0];
      if (x[2]) b.href = x[2]; else { b.type = 'button'; b.onclick = x[1]; }
      a.appendChild(b);
    });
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

  function barreCompte(email, admin, orgs) {
    var c = $('es-compte'); c.innerHTML = '';
    if (admin && orgs.length > 1) {
      var s = document.createElement('select'); s.setAttribute('aria-label', 'Espace affiché');
      orgs.forEach(function (o) { var op = document.createElement('option'); op.value = o.slug || o.id; op.textContent = o.nom; if (o === org) op.selected = true; s.appendChild(op); });
      s.onchange = function () { location.search = '?espace=' + encodeURIComponent(s.value); };
      c.appendChild(s);
    }
    var e = document.createElement('span'); e.textContent = email; c.appendChild(e);
    var sec = document.createElement('a'); sec.href = '/compte/securite/'; sec.textContent = 'Sécurité'; c.appendChild(sec);
    var d = document.createElement('button'); d.type = 'button'; d.textContent = 'Déconnexion';
    d.onclick = function () { window.algorAuth.logout(); }; c.appendChild(d);
  }

  async function demarrer() {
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
    if (!sess) {
      verrou('Espace client', 'Connectez-vous avec le compte qui vous a été remis.', [['Se connecter', function () { window.algorAuth.openLogin && window.algorAuth.openLogin('login'); }]]);
      return;
    }

    var res = await Promise.all([
      sb.from('profiles').select('role').eq('id', sess.user.id).maybeSingle(),
      sb.from('organisations').select('id, nom, slug, marque, outils, mfa_obligatoire').order('nom'),
      sb.rpc('session_conforme')
    ]);
    var admin = !!(res[0].data && res[0].data.role === 'admin');
    var orgs = res[1].data || [];
    var voulu = new URLSearchParams(location.search).get('espace');
    org = orgs.filter(function (o) { return voulu && (o.slug === voulu || o.id === voulu); })[0] || orgs[0];
    barreCompte(sess.user.email, admin, orgs);

    if (!org) { verrou('Aucun espace', 'Aucun espace client n\'est rattaché à ce compte. Contactez Algor Acces.'); return; }
    if (!admin && res[2].data !== true) {
      verrou('Double authentification requise', 'L\'espace ' + org.nom + ' exige un code de vérification à chaque connexion.',
        [['Activer ou saisir mon code', null, '/compte/securite/']]);
      return;
    }

    if (org.marque && LOGOS[org.marque]) $('es-marque').insertAdjacentHTML('beforeend', '<i class="es-sep" aria-hidden="true"></i>' + LOGOS[org.marque]);
    document.title = 'Espace ' + org.nom + ' · Algor Acces';
    $('es-titre').textContent = 'Espace ' + org.nom;
    $('es-sous').textContent = 'Espace confidentiel réservé aux membres de ' + org.nom + (admin ? ' (vue Algor Acces).' : '.');
    $('es-pied').textContent = 'Espace fermé : seuls les comptes rattachés à ' + org.nom + ' et l\'équipe Algor Acces y ont accès'
      + (org.mfa_obligatoire ? ', avec double authentification. ' : '. ') + 'Fichiers hébergés en Europe (Supabase, Irlande), 50 Mo au plus par fichier.';
    document.documentElement.classList.remove('es-attente');

    if ((org.outils || []).indexOf('surete-reseau') >= 0) {
      $('es-carte-s').hidden = false;
      if (!$('es-carte').src) $('es-carte').src = '/surete-reseau/?integre=1';
    }
    rendreOutils();
    brancherDossiers();
    lister();
  }

  // ── Outils ───────────────────────────────────────────────────────────
  function rendreOutils() {
    var box = $('es-outils'); box.innerHTML = '';
    var liste = (org.outils || []).filter(function (k) { return OUTILS[k]; });
    if (!liste.length) { box.innerHTML = '<p class="es-aucun">Aucun outil n\'est encore ouvert pour cet espace.</p>'; return; }
    liste.forEach(function (k) {
      var o = OUTILS[k];
      var d = document.createElement('article'); d.className = 'es-outil';
      d.innerHTML = '<b>' + esc(o.titre) + '</b><p>' + esc(o.texte) + '</p><div class="es-chiffres"></div>'
        + '<div class="es-liens">' + o.liens.map(function (l) { return '<a href="' + l[1] + '">' + esc(l[0]) + '</a>'; }).join('') + '</div>';
      box.appendChild(d);
      if (o.chiffres) o.chiffres(d.querySelector('.es-chiffres'));
    });
  }

  async function chiffresSurete(el) {
    var r = await Promise.all([
      sb.from('tcl_signaux').select('id', { count: 'exact', head: true }).eq('statut', 'a_verifier'),
      sb.from('tcl_agenda').select('vigilance, date_debut').gte('date_debut', jour(0)).lte('date_debut', jour(7)).limit(300)
    ]);
    var ag = r[1].data || [];
    var auj = ag.filter(function (a) { return a.date_debut === jour(0); });
    var v = auj.reduce(function (m, a) { return Math.max(m, a.vigilance || 1); }, 0);
    el.innerHTML = '<span class="v' + v + '"><strong>' + (v || '·') + '</strong>vigilance du jour</span>'
      + '<span><strong>' + ag.length + '</strong>événements sur 7 jours</span>'
      + '<span><strong>' + (r[0].count || 0) + '</strong>signaux à valider</span>';
  }

  // ── Dossiers ─────────────────────────────────────────────────────────
  function racine() { return org.id + (chemin ? '/' + chemin : ''); }
  var ICONE_DOSSIER = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';
  var ICONE_FICHIER = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>';

  function rendreFil() {
    var f = $('es-fil'); f.innerHTML = '';
    var morceaux = chemin ? chemin.split('/') : [];
    var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Tous les dossiers';
    b.onclick = function () { chemin = ''; lister(); };
    f.appendChild(b);
    morceaux.forEach(function (m, i) {
      f.appendChild(document.createTextNode(' / '));
      if (i === morceaux.length - 1) { var s = document.createElement('span'); s.textContent = m; f.appendChild(s); return; }
      var x = document.createElement('button'); x.type = 'button'; x.textContent = m;
      x.onclick = function () { chemin = morceaux.slice(0, i + 1).join('/'); lister(); };
      f.appendChild(x);
    });
  }

  async function lister() {
    rendreFil();
    var r = await sb.storage.from(BUCKET).list(racine(), { limit: 1000, sortBy: { column: 'name', order: 'asc' } });
    var tb = $('es-liste'); tb.innerHTML = '';
    if (r.error) { etat('Lecture des dossiers impossible : ' + r.error.message, true); return; }
    var items = (r.data || []).filter(function (o) { return o.name !== REPERE && o.name !== '.emptyFolderPlaceholder'; });
    var dossiers = items.filter(function (o) { return !o.id; }), fichiers = items.filter(function (o) { return o.id; });
    $('es-vide').hidden = items.length > 0;
    dossiers.concat(fichiers).forEach(function (o) {
      var tr = document.createElement('tr');
      var estDossier = !o.id;
      tr.innerHTML = '<td><' + (estDossier ? 'button type="button"' : 'span') + ' class="es-nom">' + (estDossier ? ICONE_DOSSIER : ICONE_FICHIER)
        + '<span>' + esc(o.name) + '</span></' + (estDossier ? 'button' : 'span') + '></td>'
        + '<td class="n">' + (estDossier ? '' : taille(o.metadata && o.metadata.size)) + '</td>'
        + '<td class="n">' + (estDossier ? '' : quand(o.updated_at || o.created_at)) + '</td>'
        + '<td class="a"></td>';
      var a = tr.querySelector('.a');
      if (estDossier) {
        tr.querySelector('.es-nom').onclick = function () { chemin = (chemin ? chemin + '/' : '') + o.name; lister(); };
        a.appendChild(action('Supprimer', function () { supprimerDossier(o.name); }, true));
      } else {
        a.appendChild(action('Télécharger', function () { telecharger(o.name); }));
        a.appendChild(action('Supprimer', function () { supprimerFichier(o.name); }, true));
      }
      tb.appendChild(tr);
    });
  }
  function action(t, fn, suppr) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (suppr) b.className = 'suppr'; b.onclick = fn; return b; }

  async function telecharger(nom) {
    var r = await sb.storage.from(BUCKET).createSignedUrl(racine() + '/' + nom, 60, { download: nom });
    if (r.error) { etat('Téléchargement impossible : ' + r.error.message, true); return; }
    location.href = r.data.signedUrl;
  }
  async function supprimerFichier(nom) {
    if (!confirm('Supprimer définitivement « ' + nom + ' » ? Cette action ne peut pas être annulée.')) return;
    var r = await sb.storage.from(BUCKET).remove([racine() + '/' + nom]);
    if (r.error) { etat('Suppression impossible : ' + r.error.message, true); return; }
    etat('« ' + nom + ' » supprimé.'); lister();
  }
  async function supprimerDossier(nom) {
    var base = racine() + '/' + nom;
    var r = await sb.storage.from(BUCKET).list(base, { limit: 5 });
    var reste = (r.data || []).filter(function (o) { return o.name !== REPERE; });
    if (reste.length) { etat('Le dossier « ' + nom + ' » n\'est pas vide : supprimez d\'abord son contenu.', true); return; }
    if (!confirm('Supprimer le dossier vide « ' + nom + ' » ?')) return;
    await sb.storage.from(BUCKET).remove([base + '/' + REPERE]);
    etat('Dossier « ' + nom + ' » supprimé.'); lister();
  }

  async function deposer(fichiers) {
    var ok = 0;
    for (var i = 0; i < fichiers.length; i++) {
      var f = fichiers[i];
      var ext = (f.name.split('.').pop() || '').toLowerCase();
      var type = TYPES[ext];
      if (!type) { etat('« ' + f.name + ' » : format non accepté (PDF, Office, images, CSV, texte, ZIP, JSON, GeoJSON, KML).', true); continue; }
      if (f.size > MAX) { etat('« ' + f.name + ' » dépasse 50 Mo.', true); continue; }
      etat('Dépôt de « ' + f.name + ' »… (' + (i + 1) + '/' + fichiers.length + ')');
      var r = await sb.storage.from(BUCKET).upload(racine() + '/' + nomSur(f.name), f, { contentType: type, upsert: false });
      if (r.error) {
        var deja = /exists|duplicate/i.test(r.error.message);
        etat('« ' + f.name + ' » : ' + (deja ? 'un fichier porte déjà ce nom dans ce dossier.' : r.error.message), true); continue;
      }
      ok++;
    }
    if (ok) etat(ok + (ok > 1 ? ' fichiers déposés.' : ' fichier déposé.'));
    lister();
  }

  function brancherDossiers() {
    $('es-fichier').onchange = function () { if (this.files.length) deposer(Array.prototype.slice.call(this.files)); this.value = ''; };
    $('es-nouveau').onclick = async function () {
      var n = prompt('Nom du nouveau dossier');
      if (!n) return;
      n = nomSur(n).replace(/\./g, ' ').trim();
      if (!n) return;
      var r = await sb.storage.from(BUCKET).upload(racine() + '/' + n + '/' + REPERE, new Blob([''], { type: 'text/plain' }), { contentType: 'text/plain', upsert: true });
      if (r.error) { etat('Création impossible : ' + r.error.message, true); return; }
      etat('Dossier « ' + n + ' » créé.'); lister();
    };
    var z = $('es-depot');
    ['dragenter', 'dragover'].forEach(function (t) { z.addEventListener(t, function (e) { e.preventDefault(); z.classList.add('survol'); }); });
    ['dragleave', 'drop'].forEach(function (t) { z.addEventListener(t, function (e) { e.preventDefault(); z.classList.remove('survol'); }); });
    z.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files; if (f && f.length) deposer(Array.prototype.slice.call(f)); });
  }

  demarrer();
})();
