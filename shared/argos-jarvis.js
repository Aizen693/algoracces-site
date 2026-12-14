/* argos-jarvis.js : mode « Argos actif » de /argos/recherche/ (09/12/2026).
 *
 * Demande de Gaspar : « dès que tu l'actives tu lui parles ou écris, ça fait un truc bien science fiction comme
 * l'arborescence et ça corrèle toute ma donnée, mais professionnel ».
 *
 * 1. Activation : bouton à l'œil dans la barre de recherche, touche Espace (hors champ de saisie), ou
 *    /argos/recherche/?activer=1. Un écran de nuit s'ouvre : l'œil d'Argos au centre, cent points en couronne
 *    (les cent yeux du mythe), une couronne de graduations et un spectre radial qui suit la voix.
 * 2. On parle (le micro coupe au premier silence) ou on écrit. La voix est transcrite par la fonction Edge
 *    argos-voix (dictée, Whisper chez Groq) ; la lecture est faite par la voix de l'appareil (voix-navigateur.js).
 * 3. L'écran se replie dans le centre de l'arbre et la question part comme une question tapée : l'arborescence
 *    se construit (terrain, sources, agents), un relevé de corrélation compte en direct ce qu'Argos relie.
 * 4. À la fin, Argos lit un point de situation : niveau de risque (calculé par le serveur, jamais par l'IA),
 *    réponse directe, puis ce qui a été croisé. Le micro se rouvre pour la question suivante ; huit secondes
 *    sans voix, il se met en veille (Espace pour reprendre).
 * Monochrome, sans dégradé de couleur, conforme à la DA v5. Immobile si l'utilisateur réduit les animations.
 * La page de l'arbre émet l'événement « argos:fin » (question, texte, issue, risque, nbH, nbS, cites). */
(function () {
  'use strict';
  var URL_VOIX = 'https://lwgrjdpuagnvvzmdbyzb.supabase.co/functions/v1/argos-voix';
  var form = document.getElementById('bs-rech-form'), champ = document.getElementById('bs-rech-champ');
  var toile = document.getElementById('bs-toile'), monde = document.getElementById('bs-monde');
  if (!form || !champ || !toile || !monde) return;

  var calmes = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ENCRE = '242,242,244';
  var OEIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15c2.4-3.6 5.4-5.4 9-5.4s6.6 1.8 9 5.4c-2.4 3.6-5.4 5.4-9 5.4S5.4 18.6 3 15z"/><circle cx="12" cy="15" r="2.6"/><g fill="currentColor" stroke="none"><circle cx="12" cy="4.6" r="1.1"/><circle cx="6.1" cy="6.6" r="1.1"/><circle cx="17.9" cy="6.6" r="1.1"/><circle cx="2.6" cy="10.8" r="1.1"/><circle cx="21.4" cy="10.8" r="1.1"/></g></svg>';
  var MICRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>';
  var HP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="aj-ondes" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/><path class="aj-barre" d="M16 9l6 6M22 9l-6 6"/></svg>';
  var CROIX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var FLECHE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  /* ─────────── Styles ─────────── */
  var css = document.createElement('style');
  css.textContent = [
    '.aj-scene{position:fixed;inset:0;z-index:80;display:grid;grid-template-rows:auto 1fr auto;background:#0B0C0E;background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:26px 26px;color:var(--on-night,#F2F2F4);font-family:var(--sans);opacity:0;transition:opacity .45s var(--ease)}',
    '.aj-scene.aj-la{opacity:1}',
    '.aj-scene.aj-accueil{z-index:3;background:none}',
    '.aj-scene.aj-accueil .aj-haut{visibility:hidden}',
    '.aj-scene.aj-accueil .aj-centre canvas{width:min(44vh,80vw,500px);height:min(44vh,80vw,500px)}',
    '.aj-idees{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:760px}',
    '.aj-idees button{padding:7px 14px;border:1px solid var(--line-night,rgba(255,255,255,.14));border-radius:999px;background:rgba(255,255,255,.03);color:var(--on-night-2,#A8A9AD);font:inherit;font-size:13px;cursor:pointer;transition:color .2s,border-color .2s}',
    '.aj-idees button:hover{color:var(--on-night,#F2F2F4);border-color:rgba(255,255,255,.45)}',
    '.aj-scene:not(.aj-accueil) .aj-idees{display:none}',
    /* 09/12/2026 : accueil épuré. Les exemples n\'apparaissent qu\'en écrivant ; l\'aide passe dans l\'info-bulle de Parler */
    '.aj-accueil .aj-idees{max-height:0;opacity:0;overflow:hidden;margin-top:-14px;transition:opacity .25s,max-height .3s var(--ease),margin .3s var(--ease)}',
    '.aj-accueil .aj-bas:focus-within .aj-idees{max-height:160px;opacity:1;margin-top:0}',
    '.aj-accueil .aj-aide{display:none}',
    '.aj-recents{display:none;width:min(640px,92vw);margin:0;padding:0;list-style:none;text-align:left}',
    '.aj-accueil .aj-recents:not(:empty){display:block}',
    '.aj-recents h5{margin:0 0 6px;font-size:10.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--on-night-2,#A8A9AD)}',
    '.aj-recents button{display:grid;grid-template-columns:1fr auto;align-items:center;gap:12px;width:100%;padding:9px 2px;border:0;border-top:1px solid rgba(255,255,255,.08);background:none;color:var(--on-night,#F2F2F4);font:inherit;font-size:14px;text-align:left;cursor:pointer}',
    '.aj-recents button:hover span{text-decoration:underline;text-underline-offset:3px}',
    '.aj-recents small{font-size:12px;color:var(--on-night-2,#A8A9AD);font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.aj-hud.aj-replie h4,.aj-hud.aj-replie li:not(:last-child),.aj-hud.aj-replie li i{display:none}',
    '.aj-hud.aj-replie li{border-top:0;padding:0}',
    '.aj-hud.aj-replie{width:auto;padding:8px 14px}',
    '@media (max-width:600px){.aj-ecrire .aj-micro{padding:0 11px}.aj-ecrire .aj-micro span{display:none}.aj-recents button{font-size:13px}}',
    '.bs-toile[data-accueil] .bs-recherche{display:none}',
    '.aj-scene.aj-part{opacity:0;transition:opacity .38s var(--ease)}',
    '.aj-haut{display:flex;align-items:center;justify-content:space-between;padding:22px 28px}',
    '.aj-titre{display:flex;align-items:center;gap:12px}.aj-titre svg{width:26px;height:26px}',
    '.aj-titre b{display:block;font-weight:500;font-size:15px;letter-spacing:.02em}.aj-titre small{display:block;font-size:12px;color:var(--on-night-2,#A8A9AD)}',
    '.aj-fermer{display:flex;align-items:center;gap:10px;padding:8px 12px;border:1px solid var(--line-night,rgba(255,255,255,.12));border-radius:999px;background:none;color:var(--on-night-2,#A8A9AD);font:inherit;font-size:12px;cursor:pointer}',
    '.aj-fermer:hover{color:var(--on-night,#F2F2F4);border-color:rgba(255,255,255,.4)}.aj-fermer svg{width:14px;height:14px}',
    '.aj-centre{position:relative;display:grid;place-items:center;min-height:0}',
    '.aj-centre canvas{max-width:none;width:min(62vh,82vw,560px);height:min(62vh,82vw,560px);cursor:pointer;transition:transform .8s var(--ease),opacity .7s var(--ease)}',
    '.aj-scene:not(.aj-la) .aj-centre canvas{transform:scale(.9)}',
    '.aj-scene.aj-part .aj-centre canvas{transform:scale(.18);opacity:0}',
    '.aj-bas{display:flex;flex-direction:column;align-items:center;gap:14px;padding:0 24px 34px;text-align:center}',
    '.aj-etat{margin:0;font-size:12px;font-weight:500;letter-spacing:.16em;text-transform:uppercase;color:var(--on-night-2,#A8A9AD)}',
    '.aj-etat i{display:inline-block;width:6px;height:6px;margin-right:10px;border-radius:50%;background:currentColor;vertical-align:2px}',
    '.aj-scene[data-mode="ecoute"] .aj-etat i,.aj-scene[data-mode="analyse"] .aj-etat i{animation:aj-pouls 1s ease-in-out infinite}',
    '@keyframes aj-pouls{50%{opacity:.15}}',
    '.aj-dit{min-height:2.3em;max-width:30ch;margin:0;font-size:clamp(22px,3vw,32px);font-weight:400;line-height:1.15;letter-spacing:-.02em;text-wrap:balance}',
    '.aj-dit.aj-vide{color:rgba(242,242,244,.38)}',
    '.aj-ecrire{display:flex;align-items:center;gap:8px;width:min(620px,92vw);height:50px;padding:0 6px 0 20px;box-sizing:border-box;border:1px solid var(--line-night,rgba(255,255,255,.12));border-radius:999px;background:rgba(255,255,255,.04)}',
    '.aj-ecrire:focus-within{border-color:rgba(255,255,255,.5)}',
    '.aj-ecrire input{flex:1;min-width:0;border:0;outline:0;background:none;color:inherit;font:inherit;font-size:15px}',
    '.aj-ecrire .aj-micro{display:flex;align-items:center;gap:7px;width:auto;height:38px;padding:0 14px 0 11px;border:1px solid rgba(255,255,255,.3);border-radius:999px;background:none;color:var(--on-night,#F2F2F4);font:inherit;font-size:13.5px;transition:background .2s,color .2s,border-color .2s}',
    '.aj-ecrire .aj-micro svg{width:17px;height:17px}',
    '.aj-ecrire .aj-micro:hover{border-color:var(--on-night,#F2F2F4)}',
    '.aj-ecrire .aj-micro[aria-pressed="true"]{background:var(--on-night,#F2F2F4);color:#0F1013;border-color:var(--on-night,#F2F2F4);animation:aj-pouls 1s ease-in-out infinite}',
    '.aj-ecrire input::placeholder{color:var(--on-night-2,#A8A9AD)}',
    '.aj-ecrire button{display:grid;place-items:center;width:38px;height:38px;padding:0;border:0;border-radius:50%;background:var(--on-night,#F2F2F4);color:#0F1013;cursor:pointer}.aj-ecrire button svg{width:18px;height:18px}',
    '.aj-aide{margin:0;font-size:12px;color:rgba(242,242,244,.45)}.aj-aide kbd{padding:1px 6px;border:1px solid rgba(255,255,255,.22);border-radius:4px;font:inherit;font-size:11px}',
    /* dock : la conversation continue au dessus de l'arbre */
    '.aj-dock{position:fixed;left:50%;bottom:22px;z-index:30;display:flex;align-items:center;gap:12px;max-width:min(760px,calc(100vw - 32px));padding:7px 8px 7px 7px;box-sizing:border-box;border:1px solid var(--line-night,rgba(255,255,255,.14));border-radius:999px;background:rgba(15,16,19,.88);color:var(--on-night,#F2F2F4);font-family:var(--sans);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);box-shadow:0 18px 50px -20px rgba(0,0,0,.9);transform:translate(-50%,0);transition:transform .5s var(--ease),opacity .4s}',
    '.aj-dock[hidden]{display:flex!important;opacity:0;pointer-events:none;transform:translate(-50%,24px)}',
    '.bs-recherche .aj-dock{position:absolute;left:0;right:0;top:0;bottom:auto;width:100%;max-width:none;transform:none;transition:opacity .35s var(--ease),transform .35s var(--ease)}',
    '.bs-recherche .aj-dock[hidden]{transform:translateY(-8px)}',
    '.aj-dock.aj-flotte{position:fixed;left:50%;right:auto;top:auto;bottom:22px;width:min(640px,calc(100vw - 32px));max-width:none;transform:translateX(-50%);z-index:40}',
    '.aj-dock.aj-flotte[hidden]{transform:translate(-50%,24px)}',
    '.bs-recherche .bs-rech-barre{transition:opacity .3s var(--ease)}',
    '.bs-recherche:has(> .aj-dock:not([hidden])) .bs-rech-barre{opacity:0;pointer-events:none}',
    '.aj-dock canvas{flex:none;width:46px;height:46px;cursor:pointer}',
    '.aj-dock-txt{flex:1;min-width:0}',
    '.aj-dock-form{flex:1;min-width:0;display:none}',
    '.aj-dock-form input{width:100%;padding:8px 4px;border:0;outline:0;background:none;color:var(--on-night,#F2F2F4);font:inherit;font-size:16px}',
    '.aj-dock-form input::placeholder{color:rgba(242,242,244,.45)}',
    '.aj-dock[data-mode="repos"] .aj-dock-txt{display:none}.aj-dock[data-mode="repos"] .aj-dock-form{display:block}',
    '.aj-dock button.aj-b.aj-envoyer{display:none;background:var(--on-night,#F2F2F4)!important;color:#0F1013!important;border-color:var(--on-night,#F2F2F4)!important;width:40px!important;height:40px!important}',
    '.aj-dock[data-mode="repos"] button.aj-b.aj-envoyer{display:grid}',
    '.aj-dock[data-mode="repos"] .aj-b:nth-last-child(2),.aj-dock[data-mode="analyse"] .aj-b:nth-last-child(2){display:none}',
    '.aj-dock-etat{display:block;font-size:10.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--on-night-2,#A8A9AD)}',
    '.aj-dock-dit{display:-webkit-box;margin-top:2px;overflow:hidden;font-size:14px;line-height:1.35;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
    '.aj-dock-dit:empty{display:none}',
    '.aj-dock button.aj-b{flex:none;display:grid;place-items:center;width:36px;height:36px;padding:0;border:1px solid var(--line-night,rgba(255,255,255,.14));border-radius:50%;background:none;color:var(--on-night,#F2F2F4);cursor:pointer}',
    '.aj-dock button.aj-b:hover{border-color:rgba(255,255,255,.5)}.aj-dock button.aj-b svg{width:17px;height:17px}',
    '.aj-dock button.aj-b[aria-pressed="true"]{background:var(--on-night,#F2F2F4);color:#0F1013;border-color:var(--on-night,#F2F2F4)}',
    '.aj-dock [data-muet] .aj-ondes{display:none}.aj-dock :not([data-muet]) > svg .aj-barre{display:none}',
    /* relevé de corrélation, sur l'arbre */
    '.aj-hud{position:absolute;left:16px;bottom:96px;z-index:4;width:208px;padding:14px 16px 12px;box-sizing:border-box;border:1px solid rgba(255,255,255,.16);border-radius:14px;background:rgba(15,16,19,.72);color:var(--on-night,#F2F2F4);font-size:12.5px;pointer-events:none;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);transition:opacity .4s,transform .5s var(--ease)}',
    '.aj-hud[hidden]{display:block!important;opacity:0;transform:translateY(8px)}',
    '.aj-hud h4{display:flex;justify-content:space-between;margin:0 0 10px;font-size:10.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--on-night-2,#A8A9AD)}',
    '.aj-hud h4 span{font-variant-numeric:tabular-nums;letter-spacing:.04em}',
    '.aj-hud ul{margin:0;padding:0;list-style:none}',
    '.aj-hud li{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px 10px;padding:5px 0;border-top:1px solid rgba(255,255,255,.08)}',
    '.aj-hud li b{font-weight:500;font-size:15px;font-variant-numeric:tabular-nums}',
    '.aj-hud li i{grid-column:1/-1;display:block;height:2px;background:rgba(255,255,255,.1)}',
    '.aj-hud li i::after{content:"";display:block;width:var(--p,0%);height:100%;background:var(--on-night,#F2F2F4);transition:width .5s var(--ease)}',
    '.aj-hud p{margin:9px 0 0;font-size:11.5px;line-height:1.35;color:var(--on-night-2,#A8A9AD)}',
    /* l'arbre : cœur animé, radar, impulsions (transform et opacity seulement) */
    '.aj-coeur{position:absolute;left:-120px;top:-120px;width:240px;height:240px;max-width:none;pointer-events:none}',
    '.aj-radar{position:absolute;left:-330px;top:-330px;width:660px;height:660px;border-radius:50%;pointer-events:none;opacity:.35;will-change:transform;animation:aj-tour 40s linear infinite;transition:opacity .8s}',
    '.aj-radar::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,rgba(242,242,244,.10),rgba(242,242,244,0) 46deg,rgba(242,242,244,0));-webkit-mask:radial-gradient(circle,transparent 25%,#000 26%,#000 70%,transparent 71%);mask:radial-gradient(circle,transparent 25%,#000 26%,#000 70%,transparent 71%)}',
    '.aj-radar svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}',
    '.bs-toile[data-cours] .aj-radar{opacity:1;animation-duration:3.6s}',
    '.bs-toile:not(.bs-argos) .aj-radar{display:none}',
    '@keyframes aj-tour{to{transform:rotate(360deg)}}',
    '.aj-paquet{position:absolute;left:-3px;top:-3px;width:6px;height:6px;border-radius:50%;background:var(--on-night,#F2F2F4);box-shadow:0 0 10px 2px rgba(242,242,244,.55);pointer-events:none;will-change:transform,opacity}',
    '.bs-nd.aj-recu::before{content:"";position:absolute;left:-34px;top:-34px;width:68px;height:68px;box-sizing:border-box;border:1.5px solid var(--on-night,#F2F2F4);border-radius:50%;pointer-events:none;animation:aj-recu .6s cubic-bezier(.2,.7,.2,1) forwards}',
    '@keyframes aj-recu{from{transform:scale(.7);opacity:1}to{transform:scale(1.5);opacity:0}}',
    '@media (prefers-reduced-motion:reduce){.aj-radar{animation:none}}',
    '@media (max-width:760px){.aj-hud{display:none!important}.aj-dock{bottom:12px}}'
  ].join('');
  document.head.appendChild(css);

  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }

  /* ─────────── Écran d'activation ─────────── */
  var scene = el('section', 'aj-scene'); scene.hidden = true; scene.setAttribute('role', 'dialog'); scene.setAttribute('aria-label', 'Argos actif');
  var haut = el('div', 'aj-haut');
  haut.appendChild(el('div', 'aj-titre', OEIL + '<div><b>Argos</b><small>Assistant de renseignement d\'Algor Acces</small></div>'));
  var btFermer = el('button', 'aj-fermer', '<span>Échap</span>' + CROIX); btFermer.type = 'button'; btFermer.setAttribute('aria-label', 'Fermer');
  haut.appendChild(btFermer);
  var centre = el('div', 'aj-centre'), grand = el('canvas'); grand.setAttribute('aria-hidden', 'true'); centre.appendChild(grand);
  var bas = el('div', 'aj-bas');
  var lEtat = el('p', 'aj-etat'), lDit = el('p', 'aj-dit aj-vide');
  var fEcrire = el('form', 'aj-ecrire'); fEcrire.setAttribute('autocomplete', 'off');
  var iEcrire = el('input'); iEcrire.type = 'text'; iEcrire.maxLength = 600; iEcrire.placeholder = 'Écrivez votre question'; iEcrire.setAttribute('aria-label', 'Votre question');
  var bEcrire = el('button', '', FLECHE); bEcrire.type = 'submit'; bEcrire.setAttribute('aria-label', 'Envoyer');
  /* 09/12/2026 : bouton micro visible dans le champ (Gaspar : « y a pas la commande vocale ») */
  var bMicro = el('button', 'aj-micro', MICRO + '<span>Parler</span>'); bMicro.type = 'button'; bMicro.setAttribute('aria-label', 'Parler à Argos');
  bMicro.title = 'Parler à Argos (ou Espace). Dictée transcrite par Groq (États-Unis), sans conservation demandée ; lecture par la voix de votre appareil. Compte abonné requis.';
  fEcrire.appendChild(iEcrire); fEcrire.appendChild(bMicro); fEcrire.appendChild(bEcrire);
  var lAide = el('p', 'aj-aide', '<b>Parler</b>, l\'œil ou <kbd>Espace</kbd> pour dicter, <kbd>Entrée</kbd> pour envoyer une question écrite. La voix demande un compte abonné connecté. Dictée transcrite par Groq (États-Unis), sans conservation demandée ; lecture par la voix de votre appareil.');
  var idees = el('div', 'aj-idees');
  [].forEach.call(document.querySelectorAll('#bs-rech-idees button'), function (b) {
    var x = el('button'); x.type = 'button'; x.textContent = b.textContent;
    x.addEventListener('mousedown', function (e) { e.preventDefault(); });   /* garde le champ actif, sinon les exemples se replient avant le clic */
    x.addEventListener('click', function () { iEcrire.value = x.textContent; if (fEcrire.requestSubmit) fEcrire.requestSubmit(); else fEcrire.dispatchEvent(new Event('submit', { cancelable: true })); });
    idees.appendChild(x);
  });
  /* les dernières questions du compte, avec leur risque : on revient voir ce qui a bougé (argos:recents, émis par la page) */
  var recents = el('div', 'aj-recents');
  function majRecents(liste) {
    recents.textContent = ''; if (!liste || !liste.length) return;
    recents.appendChild(el('h5', null, 'Vos dernières questions'));
    liste.forEach(function (r) {
      var b = el('button'); b.type = 'button';
      var t = document.createElement('span'); t.textContent = r.question;
      var m = document.createElement('small'); m.textContent = (r.pourcentage != null ? r.pourcentage + ' % · ' : '') + new Date(r.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
      b.appendChild(t); b.appendChild(m); b.title = 'Relancer : Argos montre ce qui a changé depuis';
      b.addEventListener('click', function () { iEcrire.value = r.question; if (fEcrire.requestSubmit) fEcrire.requestSubmit(); else fEcrire.dispatchEvent(new Event('submit', { cancelable: true })); });
      recents.appendChild(b);
    });
  }
  window.addEventListener('argos:recents', function (e) { majRecents(e.detail); });
  if (window.argosRecents) majRecents(window.argosRecents);
  [lEtat, lDit, fEcrire, idees, recents, lAide].forEach(function (n) { bas.appendChild(n); });
  [haut, centre, bas].forEach(function (n) { scene.appendChild(n); });
  document.body.appendChild(scene);

  /* ─────────── Dock (conversation au dessus de l'arbre) ─────────── */
  var dock = el('div', 'aj-dock'); dock.hidden = true; dock.setAttribute('aria-live', 'polite');
  var petit = el('canvas'); petit.setAttribute('aria-hidden', 'true');
  var dTxt = el('div', 'aj-dock-txt'), dEtat = el('span', 'aj-dock-etat'), dDit = el('span', 'aj-dock-dit');
  dTxt.appendChild(dEtat); dTxt.appendChild(dDit);
  var dMicro = el('button', 'aj-b', MICRO); dMicro.type = 'button'; dMicro.setAttribute('aria-label', 'Parler à Argos');
  var dVoix = el('button', 'aj-b', HP); dVoix.type = 'button'; dVoix.setAttribute('aria-label', 'Couper la voix d\'Argos');
  var dFermer = el('button', 'aj-b', CROIX); dFermer.type = 'button'; dFermer.setAttribute('aria-label', 'Désactiver Argos');
  /* 09/12/2026 : une seule barre en haut, celle d'Argos (Gaspar : « celle où il y a le rond »). Au repos elle porte le
     champ de la question suivante ; pendant la corrélation, l'écoute ou la lecture, l'état et la question. */
  var dForm = el('form', 'aj-dock-form'), dChamp = el('input'), dEnvoyer = el('button', 'aj-b aj-envoyer', FLECHE);
  dForm.setAttribute('autocomplete', 'off');
  dChamp.type = 'text'; dChamp.maxLength = 600; dChamp.placeholder = 'Posez une autre question'; dChamp.setAttribute('aria-label', 'Votre question à Argos');
  dEnvoyer.type = 'submit'; dEnvoyer.setAttribute('aria-label', 'Envoyer la question');
  dForm.appendChild(dChamp);
  dForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = dChamp.value.trim(); if (q.length < 3) { dChamp.focus(); return; }
    if (S.mode === 'ecoute') { S.envoyer = false; S.mode = 'arret'; finEcoute(false); }
    arreterSon(); S.conversation = false; S.actif = true; preparerAudio(); dChamp.blur(); dChamp.value = ''; lancer(q);
  });
  dEnvoyer.addEventListener('click', function (e) { e.preventDefault(); if (dForm.requestSubmit) dForm.requestSubmit(); else dForm.dispatchEvent(new Event('submit', { cancelable: true })); });
  [petit, dTxt, dForm, dMicro, dVoix, dFermer, dEnvoyer].forEach(function (n) { dock.appendChild(n); });
  /* 09/12/2026 : la barre d'Argos (corrélation, écoute, réponse lue) prend la place de la barre de recherche, en haut,
     au lieu de flotter en bas de l'écran. La barre de recherche revient dès qu'elle se ferme. */
  var rech = document.getElementById('bs-recherche');
  (rech || document.body).appendChild(dock);
  /* 10/12/2026 : sur la carte, la barre de recherche (dans l'arbre) disparaît : la barre d'Argos flotte en bas de la
     carte, pour pouvoir lui parler ou lui donner la commande suivante sans revenir en arrière */
  function suivreVue() {
    var surCarte = document.body.classList.contains('vue-carte'), ici = surCarte ? document.body : (rech || document.body);
    dock.classList.toggle('aj-flotte', surCarte);
    if (dock.parentNode !== ici) { var tenu = document.activeElement === dChamp; ici.appendChild(dock); if (tenu) dChamp.focus({ preventScroll: true }); }
    if (surCarte && dock.hidden) { if (S.mode !== 'ecoute' && S.mode !== 'parole') mode(S.mode === 'analyse' ? 'analyse' : 'repos', 'Argos', ''); dock.hidden = false; }
  }
  new MutationObserver(suivreVue).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  /* ─────────── Relevé de corrélation ─────────── */
  var hud = el('aside', 'aj-hud'); hud.hidden = true; hud.setAttribute('aria-hidden', 'true');
  hud.innerHTML = '<h4>Corrélation <span data-k="chrono">0,0 s</span></h4><ul>' +
    '<li>Extraits croisés <b data-k="croises">0</b><i data-b="croises"></i></li>' +
    '<li>Fiches des agents <b data-k="fiches">0</b><i data-b="fiches"></i></li>' +
    '<li>Cités dans la réponse <b data-k="cites">0</b><i data-b="cites"></i></li></ul><p data-k="etape">Recherche dans le corpus</p>';
  toile.appendChild(hud);

  /* 09/12/2026 : plus de bouton à l'œil dans la barre (retiré à la demande de Gaspar) ; on active par Espace ou ?activer=1 */

  /* ─────────── État ─────────── */
  var S = {
    mode: 'repos', actif: false, voixOn: true, attente: false, conversation: false,
    ctx: null, anMic: null, anSon: null, srcSon: null, flux: null, srcMic: null, enreg: null, envoyer: false,
    minuteur: null, audio: null, ac: null, niveau: 0, spectre: new Float32Array(64), t0: 0, sous: ''
  };
  try { S.voixOn = localStorage.getItem('argos-voix') !== 'non'; } catch (e) {}
  majVoix();

  function textes(etat, dit) {
    lEtat.innerHTML = '<i></i>' + etat; dEtat.textContent = etat;
    if (dit != null) { lDit.textContent = dit || 'Je vous écoute.'; lDit.classList.toggle('aj-vide', !dit); dDit.textContent = dit; }
    if (typeof dChamp !== 'undefined') dChamp.placeholder = (dit && etat !== 'Argos' && etat !== 'Argos actif') ? dit : 'Posez une autre question';
  }
  function mode(m, etat, dit) { S.mode = m; scene.setAttribute('data-mode', m); dock.setAttribute('data-mode', m); dMicro.setAttribute('aria-pressed', String(m === 'ecoute')); bMicro.setAttribute('aria-pressed', String(m === 'ecoute')); bMicro.lastChild.textContent = m === 'ecoute' ? 'Envoyer' : 'Parler'; textes(etat, dit); relancer(); }

  /* ─────────── Audio : contexte, déverrouillage, analyseurs ─────────── */
  function preparerAudio() {
    try {
      if (!S.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext; S.ctx = new AC();
        S.anMic = S.ctx.createAnalyser(); S.anMic.fftSize = 256; S.anMic.smoothingTimeConstant = .7;
        S.anSon = S.ctx.createAnalyser(); S.anSon.fftSize = 256; S.anSon.smoothingTimeConstant = .75; S.anSon.connect(S.ctx.destination);
      }
      if (S.ctx.resume) S.ctx.resume().catch(function () {});
    } catch (e) { S.ctx = null; }
    /* iOS et Safari ne jouent un son lancé après une attente réseau que si l'élément a joué pendant un geste */
    if (window.ArgosVoix) window.ArgosVoix.amorcer();
    if (!S.audio) { S.audio = new Audio(); S.audio.preload = 'auto'; }
    try {
      var n = 2205, b = new DataView(new ArrayBuffer(44 + n * 2)), s = function (o, x) { for (var k = 0; k < x.length; k++) b.setUint8(o + k, x.charCodeAt(k)); };
      s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
      b.setUint32(24, 22050, true); b.setUint32(28, 44100, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true);
      S.audio.src = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
      var p = S.audio.play(); if (p && p.catch) p.catch(function () {});
    } catch (e) {}
    if (S.ctx && !S.srcSon) { try { S.srcSon = S.ctx.createMediaElementSource(S.audio); S.srcSon.connect(S.anSon); } catch (e) { S.srcSon = null; } }
  }

  async function jeton() {
    try {
      var a = window.algorAuth; if (!a || !a.supabase) return null;
      var r = await a.supabase.auth.getSession();
      return r && r.data && r.data.session ? r.data.session.access_token : null;
    } catch (e) { return null; }
  }
  function demanderConnexion() { if (window.algorAuth && window.algorAuth.openLogin) window.algorAuth.openLogin('login'); }

  /* ─────────── Écoute ─────────── */
  function vocalPossible() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); }
  function typeEnreg() {
    var t = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];
    for (var k = 0; k < t.length; k++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t[k])) return t[k];
    return '';
  }
  /* 14/12/2026 : après une réponse, la barre est vide, prête et active : on précise sa question sans rien effacer
     ni cliquer. Sur téléphone, pas de curseur d'office (le clavier cacherait la réponse). */
  function pretPourSuite() {
    mode('repos', 'Argos', ''); dChamp.value = ''; dChamp.placeholder = 'Précisez votre question';
    if (scene.hidden) dock.hidden = false;
    var a = document.activeElement, occupe = a && a !== dChamp && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable) && a !== champ && a !== iEcrire;
    if (scene.hidden && !occupe && window.matchMedia('(hover: hover) and (pointer: fine)').matches) dChamp.focus({ preventScroll: true });
  }
  /* passer de la voix au clavier en pleine écoute ou pendant la lecture */
  function passerAuClavier() {
    arreterSon(); S.conversation = false;
    if (S.enreg && S.enreg.state !== 'inactive') { S.envoyer = false; S.mode = 'arret'; finEcoute(false); } else couperMicro();
    mode('repos', 'Argos', ''); dChamp.value = ''; dChamp.placeholder = 'Précisez votre question'; dChamp.focus({ preventScroll: true });
  }
  /* suite = true : réécoute après une réponse ; on laisse 30 s pour lire avant de refermer le micro */
  async function ecouter(suite) {
    suite = suite === true || (scene.hidden && !dock.hidden);
    if (!vocalPossible()) { mode('repos', 'Micro indisponible sur ce navigateur', 'Écrivez votre question.'); iEcrire.focus(); return; }
    arreterSon();
    /* 09/12/2026 : Safari n'accorde le micro que dans le geste de l'utilisateur. On le demande donc AVANT toute
       attente réseau, et la session est vérifiée en parallèle. */
    var promesseMicro = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    S.conversation = true;
    mode('ecoute', 'À l\'écoute', suite ? 'Précisez votre question, à la voix ou au clavier.' : '');
    try {
      var res = await Promise.all([promesseMicro, jeton()]);
      S.flux = res[0];
      if (!res[1]) { couperMicro(); S.conversation = false; mode('repos', 'Connexion requise', 'Connectez-vous avec votre compte abonné pour parler à Argos.'); demanderConnexion(); return; }
    } catch (e) {
      S.conversation = false;
      if (suite) { pretPourSuite(); return; }
      mode('repos', e && e.name === 'NotAllowedError' ? 'Micro refusé' : 'Aucun micro', e && e.name === 'NotAllowedError' ? 'Autorisez le micro pour ce site, ou écrivez votre question.' : 'Écrivez votre question.');
      if (!scene.hidden) iEcrire.focus();
      return;
    }
    if (!S.actif || S.mode !== 'ecoute') { couperMicro(); return; }
    var type = typeEnreg(), morceaux = [];
    S.enreg = new MediaRecorder(S.flux, type ? { mimeType: type } : undefined);
    S.enreg.ondataavailable = function (ev) { if (ev.data && ev.data.size) morceaux.push(ev.data); };
    S.enreg.onstop = function () {
      var envoyer = S.envoyer, mime = (S.enreg && S.enreg.mimeType) || type || 'audio/webm';
      couperMicro();
      if (!envoyer) { if (S.mode === 'ecoute') { S.conversation = false; if (suite) pretPourSuite(); else mode('repos', 'En veille', 'Appuyez sur Espace ou touchez l\'œil pour parler.'); } return; }
      transcrire(new Blob(morceaux, { type: mime }), mime);
    };
    S.envoyer = false; S.enreg.start(250);
    /* coupure au silence : niveau RMS toutes les 100 ms, la voix doit d'abord avoir été entendue */
    var buf = null, debut = Date.now(), dernier = 0, parle = false, fond = 0.004;
    try { if (S.ctx) { S.srcMic = S.ctx.createMediaStreamSource(S.flux); S.srcMic.connect(S.anMic); buf = new Float32Array(S.anMic.fftSize); } } catch (e) { buf = null; }
    if (S.ctx && S.ctx.state !== 'running' && S.ctx.resume) S.ctx.resume().catch(function () {});
    var muet = 0;
    S.minuteur = setInterval(function () {
      var maint = Date.now();
      if (buf && muet < 15) {
        S.anMic.getFloatTimeDomainData(buf);
        var plat = true; for (var q = 0; q < buf.length; q += 8) if (buf[q] !== 0) { plat = false; break; }
        if (plat) { if (++muet === 15) textes('À l\'écoute', 'Parlez, puis touchez Envoyer.'); } else muet = 0;
      }
      if (muet >= 15) { if (maint - debut > (suite ? 30000 : 12000)) finEcoute(!suite); return; }
      if (buf) {
        S.anMic.getFloatTimeDomainData(buf);
        var som = 0; for (var k = 0; k < buf.length; k++) som += buf[k] * buf[k];
        var rms = Math.sqrt(som / buf.length), seuil = Math.max(0.015, fond * 3);
        if (rms > seuil) { parle = true; dernier = maint; } else fond = fond * 0.9 + rms * 0.1;
        if (parle && maint - dernier > 1500) return finEcoute(true);
        if (!parle && maint - debut > (suite ? 30000 : 8000)) return finEcoute(false);
      }
      if (maint - debut > (suite ? 75000 : 45000)) finEcoute(true);
    }, 100);
  }
  function finEcoute(envoyer) {
    if (S.minuteur) { clearInterval(S.minuteur); S.minuteur = null; }
    S.envoyer = envoyer;
    if (S.enreg && S.enreg.state !== 'inactive') S.enreg.stop(); else couperMicro();
  }
  function couperMicro() {
    if (S.minuteur) { clearInterval(S.minuteur); S.minuteur = null; }
    if (S.flux) S.flux.getTracks().forEach(function (p) { p.stop(); });
    if (S.srcMic) { try { S.srcMic.disconnect(); } catch (e) {} }
    S.flux = null; S.srcMic = null; S.enreg = null;
  }

  function erreurVoix(st) {
    if (st === 401) return 'Session expirée : reconnectez-vous.';
    if (st === 403) return 'Argos est réservé aux abonnés premium.';
    if (st === 429) return 'Trop de demandes vocales d\'affilée. Réessayez dans une minute.';
    return 'La dictée ne répond pas pour le moment. Essayez d\'écrire votre question.';
  }
  async function transcrire(blob, mime) {
    mode('transcription', 'Transcription', '');
    S.ac = new AbortController();
    var texte = '';
    try {
      var j = await jeton();
      if (!j) { S.conversation = false; mode('repos', 'Connexion requise', 'Connectez-vous avec votre compte abonné pour parler à Argos.'); demanderConnexion(); return; }
      var fd = new FormData();
      fd.append('audio', blob, 'question.' + (/mp4/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm'));
      var r = await fetch(URL_VOIX, { method: 'POST', body: fd, signal: S.ac.signal, headers: { Authorization: 'Bearer ' + j } });
      if (!r.ok) { S.conversation = false; mode('repos', 'Voix indisponible', erreurVoix(r.status)); return; }
      texte = String(((await r.json()) || {}).texte || '').trim();
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      S.conversation = false; mode('repos', 'Voix indisponible', erreurVoix(0)); return;
    } finally { S.ac = null; }
    if (S.mode !== 'transcription') return;
    if (texte.length < 3) { mode('repos', 'Je n\'ai pas compris', ''); ecouter(); return; }
    await taper(texte);
    S.dicte = true; lancer(texte);
  }
  /* la question transcrite s'écrit à l'écran avant de partir */
  function taper(texte) {
    return new Promise(function (ok) {
      if (calmes) { textes('Question reçue', texte); return ok(); }
      var i = 0, pas = Math.max(1, Math.ceil(texte.length / 12));   /* 10/12/2026 : ~0,3 s au lieu de ~1,3 s */
      var h = setInterval(function () { i = Math.min(texte.length, i + pas); textes('Question reçue', texte.slice(0, i)); if (i >= texte.length) { clearInterval(h); setTimeout(ok, 120); } }, 22);
    });
  }

  /* ─────────── La question part vers l'arbre ─────────── */
  function lancer(q) {
    q = String(q || '').replace(/\s+/g, ' ').trim(); if (q.length < 3) return;
    /* 14/12/2026 : « stop », « merci », « tais-toi » : Argos se tait et referme le micro, sans rien chercher */
    if (/^(ok |bon |non )?(argos )?(stop|arrete|arrete toi|tais toi|silence|chut|merci|merci argos|merci beaucoup|c est bon|c est bon merci|non merci|rien|laisse tomber)( argos)?$/.test(q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim())) {
      arreterSon(); S.conversation = false; S.attente = false; S.dicte = false;
      if (scene.hidden) pretPourSuite(); else mode('repos', 'Argos', 'Parlez ou écrivez votre question.');
      return;
    }
    S.attente = true; S.dejaDit = false;
    /* 10/12/2026 : une commande (ouvrir l'arbre, la carte, le premier article…) s'exécute tout de suite : pas d'œil
       qui part, pas de corrélation, l'arbre ne se redéploie pas */
    if (window.argosCommande && window.argosCommande(q)) {
      mode('repos', 'Argos', q); dock.hidden = scene.hidden ? false : dock.hidden;
      champ.value = q; S.commande = true;
      if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true }));
      S.commande = false;
      return;
    }
    mode('analyse', 'Corrélation en cours', q);
    var partir = function () {
      champ.value = q;
      if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true }));
    };
    if (!scene.hidden) {
      scene.classList.add('aj-part');
      setTimeout(function () { scene.hidden = true; scene.classList.remove('aj-part', 'aj-la', 'aj-accueil'); dock.hidden = false; partir(); }, calmes ? 0 : 380);
    } else { dock.hidden = false; partir(); }
  }
  /* toute question posée pendant une session active (barre du haut comprise) sera lue à voix haute */
  form.addEventListener('submit', function () { if (S.actif) { S.attente = true; if (S.commande || (window.argosCommande && window.argosCommande(champ.value))) return; if (S.mode !== 'analyse') { S.dicte = false; mode('analyse', 'Corrélation en cours', champ.value.trim()); } } }, true);

  /* ─────────── Fin de la recherche : le point de situation ─────────── */
  function propre(s) { return String(s || '').replace(/\[\d{1,3}(?:,\s*\d{1,3})*\]/g, '').replace(/\s+([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim(); }
  function pluriel(n, un, plus) { return n + ' ' + (n > 1 ? plus : un); }
  function pointDeSituation(d) {
    if (d.erreur) return propre(d.erreur);
    var p = [], r = d.risque, it = d.itineraires;
    /* 09/12/2026 : demande d'une autre route : la recommandation passe avant tout le reste */
    if (it && it.manque === 'depart') { p.push('D\'où partez-vous ? Dites par exemple : depuis ' + ((it.departs || [])[0] || 'Bamako') + '. Je comparerai les routes jusqu\'à ' + it.arrivee + '.'); r = null; }
    else if (it && it.routes && it.routes.length) {
      var c = it.routes[it.conseil] || it.routes[0], ref = it.routes[0];
      p.push(it.conseil ? 'Route conseillée ' + c.nom.replace(/^Par/, 'par') + ' : ' + Math.round(c.pourcentage) + ' pour cent de risque, contre ' + Math.round(ref.pourcentage) + ' ' + ref.nom.replace(/^Par/, 'par') + ', pour ' + Math.abs(c.km - ref.km) + ' kilomètres ' + (c.km >= ref.km ? 'de plus' : 'de moins') + '.'
        : 'Je n\'ai pas trouvé de route nettement moins exposée : ' + ref.nom.replace(/^Par/, 'par') + ' reste la meilleure option, à ' + Math.round(ref.pourcentage) + ' pour cent.');
      r = null;
    }
    if (r && typeof r.pourcentage === 'number') p.push('Niveau de risque ' + (r.niveau || '') + ', ' + Math.round(r.pourcentage) + ' pour cent' + (r.zone ? ', ' + r.zone : '') + '.');
    var par = String(d.texte || '').split(/\n+/).map(propre).filter(Boolean);
    if (par.length) p.push(par[0]);
    if (d.nbH + d.nbS > 0) p.push('J\'ai croisé ' + pluriel(d.nbH, 'remontée de terrain', 'remontées de terrain') + ' et ' + pluriel(d.nbS, 'source publique', 'sources publiques') + (d.cites ? ', ' + pluriel(d.cites, 'extrait est cité', 'extraits sont cités') + ' dans la réponse.' : '.'));
    var s = p.join(' ');
    if (s.length > 1450) { s = s.slice(0, 1450); var k = s.lastIndexOf('. '); if (k > 300) s = s.slice(0, k + 1); }
    return s;
  }
  /* 10/12/2026 (fluidité) : question dictée : Argos commence à parler dès son premier paragraphe, pendant que la
     suite de la réponse s'écrit et que l'arbre se range */
  window.addEventListener('argos:premier', function (ev) {
    var d = ev.detail || {};
    if (!S.attente || !S.actif || !S.dicte || !S.voixOn) return;
    var s = pointDeSituation({ texte: d.texte, risque: d.risque, itineraires: d.itineraires, nbH: 0, nbS: 0 });
    if (!s) return;
    S.dejaDit = true; parler(s);
  });
  window.addEventListener('argos:fin', function (ev) {
    var d = ev.detail || {};
    if (S.dejaDit) { S.dejaDit = false; finHud(d); S.attente = false; S.dicte = false; return; }
    finHud(d);
    if (!S.attente || !S.actif) { S.attente = false; if (S.mode === 'repos' && scene.hidden && !d.erreur) pretPourSuite(); return; }
    S.attente = false;
    var s = pointDeSituation(d);
    var dicte = S.dicte; S.dicte = false;
    /* 10/12/2026 : commande sans écran à ouvrir (pays manquant, nouvelle enquête…) : on reste sur l'œil, qui répond */
    if (d.issue === 'commande' && toile.hasAttribute('data-accueil')) {
      montrerAccueil(); mode('repos', 'Argos', s);
      if (S.voixOn && dicte && s) parler(s);
      return;
    }
    if (!dicte && !d.erreur) {
      pretPourSuite();
      /* 14/12/2026 : commande tapée : la réponse d'Argos (« Sur quel pays ? »…) s'affiche dans la barre, champ vide */
      if (d.issue === 'commande' && s) { dChamp.placeholder = s; dChamp.title = s; } else dChamp.title = '';
      return;
    }
    /* en cas d'incident, la question reste dans la barre : Entrée suffit pour réessayer */
    if (d.erreur) { S.conversation = false; pretPourSuite(); dChamp.value = d.question || ''; return; }
    if (S.voixOn && dicte && s) parler(s); else reprendre();
  });

  /* 14/12/2026 : lecture par la voix française de l'appareil (shared/voix-navigateur.js), gratuite */
  function reprendre() { pretPourSuite(); if (S.conversation && S.actif) ecouter(true); }
  function parler(texte) {
    mode('parole', 'Argos répond', '');
    S.sous = texte; S.part = 0;
    if (!window.ArgosVoix) { reprendre(); return; }
    window.ArgosVoix.lire(texte, {
      progres: function (x) { S.part = x; },
      fin: function () { if (S.mode === 'parole') { reprendre(); } },
      erreur: function () { if (S.mode === 'parole') reprendre(); }
    });
  }
  /* sous-titres : les mots apparaissent au rythme de la lecture */
  function sousTitres() {
    if (S.mode !== 'parole' || !S.part) return;
    var mots = S.sous.split(' '), n = Math.ceil(mots.length * Math.min(1, S.part));
    var vu = mots.slice(0, n).join(' ');
    if (dDit.textContent !== vu) { dDit.textContent = vu; }
  }
  function arreterSon() {
    if (S.ac) { try { S.ac.abort(); } catch (e) {} S.ac = null; }
    if (window.ArgosVoix) window.ArgosVoix.taire();
  }

  /* ─────────── Activer, désactiver ─────────── */
  function montrerAccueil() {
    S.actif = true; S.attente = false; S.conversation = false;
    arreterSon(); if (S.enreg && S.enreg.state !== 'inactive') { S.envoyer = false; S.mode = 'arret'; finEcoute(false); } else couperMicro();
    dock.hidden = true;
    scene.classList.add('aj-accueil'); scene.classList.remove('aj-part');
    scene.hidden = false; void scene.offsetWidth; scene.classList.add('aj-la');
    iEcrire.value = '';
    mode('repos', 'Argos', 'Parlez ou écrivez votre question.');
    taille(); relancer();   /* pas de focus d'office : Espace doit rester libre pour parler */
  }
  function quitterAccueil() { if (!scene.classList.contains('aj-accueil') || scene.classList.contains('aj-part')) return; scene.hidden = true; scene.classList.remove('aj-la', 'aj-accueil'); }
  function activer(direct) {
    S.actif = true;
    preparerAudio();
    dock.hidden = true;
    scene.classList.remove('aj-accueil');
    scene.hidden = false; void scene.offsetWidth; scene.classList.add('aj-la');
    iEcrire.value = '';
    mode('repos', 'Argos actif', 'Parlez, ou écrivez votre question.');
    taille(); relancer();
    if (direct !== false) ecouter(); else iEcrire.focus();
  }
  function desactiver() {
    if (toile.hasAttribute('data-accueil')) { montrerAccueil(); return; }
    S.actif = false; S.conversation = false; S.attente = false;
    arreterSon();
    if (S.enreg && S.enreg.state !== 'inactive') { S.envoyer = false; S.mode = 'arret'; finEcoute(false); } else couperMicro();
    scene.classList.remove('aj-la'); setTimeout(function () { scene.hidden = true; }, 300);
    S.mode = 'repos'; mode('repos', 'Argos', ''); dock.hidden = false;
  }
  function replierScene() {   /* fermer l'écran sans couper la session si une question est en cours */
    if (S.attente) { scene.hidden = true; scene.classList.remove('aj-la'); dock.hidden = false; return; }
    desactiver();
  }
  function basculerMicro() {
    if (S.mode === 'ecoute') { finEcoute(true); return; }
    if (S.mode === 'parole') { arreterSon(); textes('Argos a répondu', S.sous); ecouter(true); return; }
    if (S.mode === 'transcription') { arreterSon(); mode('repos', 'En veille', ''); return; }
    if (S.mode === 'analyse') return;
    preparerAudio(); ecouter();
  }
  function majVoix() {
    if (S.voixOn) dVoix.removeAttribute('data-muet'); else dVoix.setAttribute('data-muet', '');
    dVoix.setAttribute('aria-label', S.voixOn ? 'Couper la voix d\'Argos' : 'Rétablir la voix d\'Argos');
    dVoix.title = dVoix.getAttribute('aria-label');
  }

  btFermer.addEventListener('click', replierScene);
  grand.addEventListener('click', basculerMicro);
  bMicro.addEventListener('click', basculerMicro);
  petit.addEventListener('click', basculerMicro);
  dTxt.addEventListener('click', function () { if (S.mode === 'ecoute' || S.mode === 'parole') passerAuClavier(); });
  dMicro.addEventListener('click', basculerMicro);
  dFermer.addEventListener('click', desactiver);
  dVoix.addEventListener('click', function () {
    S.voixOn = !S.voixOn; try { localStorage.setItem('argos-voix', S.voixOn ? 'oui' : 'non'); } catch (e) {}
    majVoix();
    if (!S.voixOn && S.mode === 'parole') { arreterSon(); pretPourSuite(); }
  });
  fEcrire.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = iEcrire.value.trim(); if (q.length < 3) { iEcrire.focus(); return; }
    if (S.mode === 'ecoute') { S.envoyer = false; S.mode = 'arret'; finEcoute(false); }
    S.conversation = false;   /* question écrite : pas de micro rouvert d'office après la réponse */
    S.actif = true; preparerAudio();
    textes('Question reçue', q); lancer(q);
  });
  iEcrire.addEventListener('input', function () { if (S.mode === 'ecoute' && iEcrire.value) { S.envoyer = false; S.mode = 'arret'; finEcoute(false); mode('repos', 'Saisie au clavier', ''); } });

  document.addEventListener('keydown', function (e) {
    var cible = e.target, saisie = cible && (cible.tagName === 'INPUT' || cible.tagName === 'TEXTAREA' || cible.isContentEditable);
    if (e.key === 'Escape' && scene.classList.contains('aj-accueil') && !scene.hidden) { if (S.mode === 'ecoute' || S.mode === 'transcription') { e.preventDefault(); arreterSon(); S.conversation = false; if (S.enreg && S.enreg.state !== 'inactive') { S.envoyer = false; S.mode = 'arret'; finEcoute(false); } mode('repos', 'Argos', 'Parlez ou écrivez votre question.'); } return; }
    if (e.key === 'Escape' && (S.actif || !scene.hidden)) { e.preventDefault(); if (!scene.hidden) replierScene(); else desactiver(); return; }
    /* à l'accueil, taper une lettre n'importe où l'écrit dans le champ */
    if (!saisie && !scene.hidden && scene.classList.contains('aj-accueil') && e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) { iEcrire.focus({ preventScroll: true }); return; }
    /* sur la réponse aussi : une lettre tapée n'importe où va dans la barre, même si Argos écoute ou parle */
    if (!saisie && scene.hidden && !dock.hidden && e.key.length === 1 && /[\wÀ-ÿ]/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && !(cible && cible.closest && cible.closest('button, a, [role="button"], select'))) {
      if (S.mode === 'ecoute' || S.mode === 'parole') { passerAuClavier(); return; }
      if (S.mode === 'repos') { dChamp.focus({ preventScroll: true }); return; }
    }
    /* barre vide : Espace ouvre le micro, comme avant */
    if (cible === dChamp && !dChamp.value && e.key === ' ' && !e.repeat) { e.preventDefault(); S.actif = true; basculerMicro(); return; }
    if ((e.code === 'Space' || e.key === ' ') && !saisie && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
      if (cible && cible.closest && cible.closest('button, a, [role="button"]') && cible !== document.body) return;
      e.preventDefault();
      if (!S.actif) activer(); else basculerMicro();
    }
  });

  /* ─────────── Relevé de corrélation ─────────── */
  var H = { debut: 0, minuteur: null, obs: null, max: { terrain: 1, sources: 1, liens: 1, cites: 1 } };
  function compte() {
    /* l'entonnoir d'Argos : ce qu'il a croisé, ce que ses agents savent, ce qu'il a retenu pour répondre */
    var c = { croises: 0, fiches: 0, cites: 0 };
    monde.querySelectorAll('.bs-nd[data-argos]').forEach(function (n) { c.croises++; if (n.hasAttribute('data-cite')) c.cites++; });
    c.fiches = monde.querySelectorAll('.bs-nd[data-genre="savoir"]').length;
    return c;
  }
  function majHud() {
    var c = compte(), q = function (k) { return hud.querySelector('[data-k="' + k + '"]'); }, b = function (k) { return hud.querySelector('[data-b="' + k + '"]'); };
    var base = Math.max(8, c.croises, c.fiches);   /* une seule échelle : on voit l'entonnoir se resserrer */
    ['croises', 'fiches', 'cites'].forEach(function (k) { q(k).textContent = c[k]; b(k).style.setProperty('--p', Math.round(c[k] / base * 100) + '%'); });
    var pe = document.getElementById('bs-pan-etape'); if (H.debut && pe && pe.textContent) q('etape').textContent = pe.textContent;
    if (H.debut) H.dernier = (Date.now() - H.debut); if (H.dernier) q('chrono').textContent = (H.dernier / 1000).toFixed(1).replace('.', ',') + ' s';
  }
  function debutHud() {
    H.debut = Date.now(); H.dernier = 0; hud.classList.remove('aj-replie');
    hud.querySelector('[data-k="etape"]').textContent = 'Recherche dans le corpus';
    hud.hidden = false;
    if (H.minuteur) clearInterval(H.minuteur);
    H.minuteur = setInterval(majHud, 100);
  }
  function finHud(d) {
    if (H.minuteur) { clearInterval(H.minuteur); H.minuteur = null; }
    if (hud.hidden) return;
    /* les extraits et les fiches des agents arrivent encore en décalé : le relevé continue de compter 8 s */
    var fin = Date.now(); H.minuteur = setInterval(function () { majHud(); if (Date.now() - fin > 8000) { clearInterval(H.minuteur); H.minuteur = null; if (!d.erreur) hud.hidden = true; } }, 200);
    H.debut = 0;
    var issue = { repondu: 'Réponse citée et vérifiée', non_documente: 'Le corpus ne documente pas ce point', refus_source: 'Question refusée : source protégée', hors_champ: 'Hors du champ d\'Argos', refuse_citation: 'Réponse écartée par le vérificateur' };
    hud.querySelector('[data-k="etape"]').textContent = d.erreur ? propre(d.erreur) : (issue[d.issue] || 'Terminé') + '.';
  }
  /* la recherche démarre quand la toile passe en cours avec le centre d'Argos ; l'accueil efface le relevé */
  new MutationObserver(function () {
    if (toile.hasAttribute('data-cours') && toile.classList.contains('bs-argos') && !H.debut) debutHud();
    if (toile.hasAttribute('data-accueil') && (scene.hidden || !scene.classList.contains('aj-accueil'))) montrerAccueil();
    if (!toile.hasAttribute('data-accueil')) { quitterAccueil(); if (dock.hidden && scene.hidden) { if (S.mode !== 'analyse' && !toile.hasAttribute('data-cours')) mode('repos', 'Argos', ''); dock.hidden = false; } }
    if (toile.hasAttribute('data-accueil')) { hud.hidden = true; H.debut = 0; if (H.minuteur) { clearInterval(H.minuteur); H.minuteur = null; } }
  }).observe(toile, { attributes: true, attributeFilter: ['data-cours', 'data-accueil', 'class'] });

  /* ─────────── Dessin : l'œil, les cent yeux, le spectre ─────────── */
  var coeur = el('canvas', 'aj-coeur'); coeur.setAttribute('aria-hidden', 'true');
  var vues = [{ c: grand, g: grand.getContext('2d'), S: 0, dpr: 1, petit: false }, { c: petit, g: petit.getContext('2d'), S: 0, dpr: 1, petit: true },
    { c: coeur, g: coeur.getContext('2d'), S: 0, dpr: 1, petit: false, coeur: true, der: 0 }];
  var boucle = 0, bins = new Uint8Array(128);
  function taille() {
    vues.forEach(function (v) {
      /* le cœur est zoomé avec l'arbre : taille CSS fixe, résolution doublée pour rester net */
      var r = v.c.getBoundingClientRect(); v.dpr = v.coeur ? 2.5 : Math.min(window.devicePixelRatio || 1, 2);
      v.S = v.coeur ? 240 : Math.max(1, Math.round(r.width)); if (!v.coeur && !r.width) v.S = 0; v.c.width = v.S * v.dpr; v.c.height = v.S * v.dpr;
    });
  }
  window.addEventListener('resize', function () { taille(); relancer(); });
  function lireSpectre() {
    var an = S.mode === 'ecoute' ? S.anMic : S.mode === 'parole' ? S.anSon : null, cible = 0;
    if (an) {
      an.getByteFrequencyData(bins);
      for (var i = 0; i < 64; i++) { var v = bins[2 + Math.floor(i * 0.9)] / 255; S.spectre[i] = S.spectre[i] * .55 + v * .45; cible += v; }
      cible = Math.min(1, cible / 64 * 2.2);
    } else for (var k = 0; k < 64; k++) S.spectre[k] *= .9;
    S.niveau = S.niveau * .8 + cible * .2;
  }
  function modeCoeur() { return S.mode === 'ecoute' || S.mode === 'parole' ? S.mode : toile.hasAttribute('data-cours') ? 'analyse' : 'repos'; }
  function dessiner(v, t) {
    var g = v.g, T = v.S, cx = T / 2, cy = T / 2, R = T * 0.46, m = v.coeur ? modeCoeur() : S.mode, i, a;
    if (!T) return;
    g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0); g.clearRect(0, 0, T, T);
    g.lineCap = 'round';
    var col = function (al) { return 'rgba(' + ENCRE + ',' + al + ')'; };
    var vif = m === 'ecoute' || m === 'parole', calcul = m === 'analyse' || m === 'transcription';

    /* les cent yeux, en couronne */
    var N = v.petit ? 32 : 100;
    for (i = 0; i < N; i++) {
      a = -Math.PI / 2 + i / N * Math.PI * 2;
      var act = vif ? S.spectre[Math.floor(Math.abs(Math.sin(i / N * Math.PI)) * 40)] * 1.4
        : calcul ? Math.pow(Math.max(0, Math.cos(a - t * 2.4)), 10) + Math.pow(Math.max(0, Math.cos(a + Math.PI - t * 2.4)), 10)
          : 0.12 + 0.1 * Math.sin(t * 1.2 + i * 0.35);
      act = Math.max(0, Math.min(1, act));
      g.fillStyle = col(0.16 + 0.84 * act);
      g.beginPath(); g.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, (v.petit ? 0.9 : 1.5) + act * (v.petit ? 1.2 : 2.4), 0, Math.PI * 2); g.fill();
    }
    /* graduations, en lente rotation */
    if (!v.petit) {
      g.save(); g.translate(cx, cy); g.rotate(t * (calcul ? 0.35 : 0.04));
      for (i = 0; i < 120; i++) {
        a = i / 120 * Math.PI * 2; var long = i % 10 === 0;
        g.strokeStyle = col(long ? 0.5 : 0.18); g.lineWidth = long ? 1.2 : 1;
        g.beginPath(); g.moveTo(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86); g.lineTo(Math.cos(a) * R * (long ? 0.8 : 0.835), Math.sin(a) * R * (long ? 0.8 : 0.835)); g.stroke();
      }
      g.restore();
    }
    /* deux arcs de balayage */
    var vit = calcul ? 1.6 : vif ? 0.5 : 0.15;
    g.lineWidth = v.petit ? 1.4 : 2; g.strokeStyle = col(calcul ? 0.85 : 0.4);
    [0, Math.PI].forEach(function (d) { g.beginPath(); g.arc(cx, cy, R * 0.92, -t * vit + d, -t * vit + d + (calcul ? 0.9 : 0.5)); g.stroke(); });
    /* spectre radial (miroir gauche droite) */
    var B = v.petit ? 28 : 84, r0 = R * (v.petit ? 0.56 : 0.5);
    g.lineWidth = v.petit ? 1.2 : 1.6;
    for (i = 0; i < B; i++) {
      a = -Math.PI / 2 + i / B * Math.PI * 2;
      var idx = Math.floor((i < B / 2 ? i : B - i) / (B / 2) * 48);
      var val = vif ? S.spectre[idx] : calcul ? 0.12 + 0.1 * Math.sin(t * 6 + i * 0.5) : 0.04 + 0.03 * Math.sin(t * 1.5 + i * 0.4);
      var l = R * (0.015 + 0.26 * Math.min(1, val * 1.3));
      g.strokeStyle = col(0.35 + 0.6 * Math.min(1, val * 1.5));
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + l), cy + Math.sin(a) * (r0 + l)); g.stroke();
    }
    /* cercles intérieurs */
    g.lineWidth = 1; g.strokeStyle = col(0.22);
    g.beginPath(); g.arc(cx, cy, r0 * 0.94, 0, Math.PI * 2); g.stroke();
    if (!v.petit) { g.setLineDash([2, 6]); g.lineDashOffset = -t * (calcul ? 30 : 6); g.beginPath(); g.arc(cx, cy, r0 * 0.78, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    /* l'œil d'Argos : il cligne de temps en temps, l'iris suit la voix */
    var cl = t % 6.3, ouv = cl < 0.16 ? Math.abs(cl - 0.08) / 0.08 : 1; if (calmes) ouv = 1;
    var w = r0 * 0.7, h = r0 * 0.36 * (0.15 + 0.85 * ouv) * (1 + S.niveau * 0.25);
    g.lineWidth = v.petit ? 1.4 : 2; g.strokeStyle = col(0.95); g.fillStyle = '#0F1013';
    g.beginPath(); g.moveTo(cx - w, cy); g.quadraticCurveTo(cx, cy - h * 2, cx + w, cy); g.quadraticCurveTo(cx, cy + h * 2, cx - w, cy); g.closePath(); g.fill(); g.stroke();
    g.save(); g.beginPath(); g.moveTo(cx - w, cy); g.quadraticCurveTo(cx, cy - h * 2, cx + w, cy); g.quadraticCurveTo(cx, cy + h * 2, cx - w, cy); g.clip();
    var ir = r0 * 0.27 * (1 + S.niveau * 0.3);
    g.strokeStyle = col(0.9); g.beginPath(); g.arc(cx, cy, ir, 0, Math.PI * 2); g.stroke();
    if (calcul && !v.petit) { g.setLineDash([3, 4]); g.lineDashOffset = t * 40; g.beginPath(); g.arc(cx, cy, ir * 0.72, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    g.fillStyle = col(1); g.beginPath(); g.arc(cx, cy, ir * (0.34 + S.niveau * 0.15), 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function image(now) {
    boucle = 0;
    var t = now / 1000, visibles = vues.filter(function (v) {
      if (v.coeur) return v.c.isConnected && !toile.hidden && !document.hidden;
      return v.c === grand ? !scene.hidden : !dock.hidden;
    });
    if (!visibles.length) return;
    if (visibles.some(function (v) { return !v.S; })) taille();
    lireSpectre(); sousTitres();
    visibles.forEach(function (v) {
      /* au repos, le cœur respire à 20 images par seconde : inutile de dépenser plus pour une respiration */
      if (v.coeur && modeCoeur() === 'repos' && now - v.der < 48) return;
      v.der = now; dessiner(v, calmes ? 0 : t);
    });
    if (!calmes || S.mode === 'ecoute' || S.mode === 'parole') boucle = requestAnimationFrame(image);
  }
  function relancer() { if (!boucle) boucle = requestAnimationFrame(image); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) relancer(); });

  /* ─────────── L'arbre au design d'Argos actif ─────────── */
  var radar = el('div', 'aj-radar', '<svg viewBox="-330 -330 660 660" aria-hidden="true"><g fill="none" stroke="rgba(242,242,244,.6)" stroke-width="1.6" stroke-linecap="round">' +
    '<path d="M0,-318 A318,318 0 0 1 180,-262"/><path d="M0,318 A318,318 0 0 1 -180,262"/></g>' +
    '<g fill="none" stroke="rgba(242,242,244,.28)" stroke-width="1"><path d="M0,-214 A214,214 0 0 1 151,-151"/><path d="M0,214 A214,214 0 0 1 -151,151"/></g></svg>');
  radar.setAttribute('aria-hidden', 'true');
  monde.insertBefore(radar, monde.firstChild);
  var enVol = 0;
  function impulsion(n) {
    if (calmes || !n || !n.parent || enVol > 28 || !toile.classList.contains('bs-argos') || !document.body.animate) return;
    var p = el('span', 'aj-paquet'); monde.appendChild(p); enVol++;
    var tx = n.tx !== undefined ? n.tx : n.x, ty = n.ty !== undefined ? n.ty : n.y;
    var anim = p.animate([
      { transform: 'translate3d(' + n.parent.x + 'px,' + n.parent.y + 'px,0) scale(.6)', opacity: 0 },
      { transform: 'translate3d(' + n.parent.x + 'px,' + n.parent.y + 'px,0) scale(1)', opacity: 1, offset: .12 },
      { transform: 'translate3d(' + tx + 'px,' + ty + 'px,0) scale(1)', opacity: 1, offset: .9 },
      { transform: 'translate3d(' + tx + 'px,' + ty + 'px,0) scale(.4)', opacity: 0 }
    ], { duration: 720, easing: 'cubic-bezier(.3,.6,.2,1)' });
    anim.onfinish = function () {
      p.remove(); enVol--;
      if (n.el.isConnected) { n.el.classList.remove('aj-recu'); void n.el.offsetWidth; n.el.classList.add('aj-recu'); setTimeout(function () { n.el.classList.remove('aj-recu'); }, 650); }
    };
  }
  new MutationObserver(function (lot) {
    lot.forEach(function (m) {
      m.addedNodes.forEach(function (x) {
        if (!x.classList || !x.classList.contains('bs-nd')) return;
        var n = x.__n; if (!n) return;
        if (n.genre === 'algor') { x.appendChild(coeur); taille(); relancer(); return; }
        if (!x.hasAttribute('data-cache')) impulsion(n);
      });
    });
  }).observe(monde, { childList: true });

  /* 09/12/2026 : l'accueil de la page est l'œil d'Argos (on y parle ou on y écrit) ; le micro attend un geste */
  if (toile.hasAttribute('data-accueil')) montrerAccueil();
})();
