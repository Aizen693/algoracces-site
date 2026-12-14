/* voix-navigateur.js (14/12/2026) : lecture à voix haute d'Argos par la voix française de l'appareil.
 * Gratuite, et le texte n'est confié qu'à une voix LOCALE (localService) quand l'appareil en a une.
 * ArgosVoix.lire(texte, { progres(part), fin(), erreur() }) ; ArgosVoix.taire() */
(function () {
  'use strict';
  var s = window.speechSynthesis, jeu = 0, garde = null, courant = null;
  function voixFr() {
    var v = (s ? s.getVoices() : []).filter(function (x) { return /^fr/i.test(x.lang) && x.localService; });
    function note(x) { return (/premium|enhanced|améliorée/i.test(x.name + x.voiceURI) ? 4 : 0) + (/amelie|amélie|audrey|aurelie|aurélie|marie|thomas|hortense|denise/i.test(x.name) ? 2 : 0) + (/fr[-_]FR/i.test(x.lang) ? 1 : 0); }
    return v.sort(function (a, b) { return note(b) - note(a); })[0] || null;
  }
  if (s) { s.getVoices(); }
  function taire() { jeu++; if (garde) { clearTimeout(garde); garde = null; } if (s) s.cancel(); }
  function lire(texte, o) {
    taire(); o = o || {};
    var moi = jeu, v = voixFr();
    if (!s || !v) { setTimeout(function () { if (moi === jeu && o.erreur) o.erreur(); }, 0); return; }
    /* une phrase par énoncé : certains navigateurs se taisent au bout d'une quinzaine de secondes */
    var phrases = texte.match(/[^.!?]+[.!?]*\s*/g) || [texte], total = texte.length, avant = 0, i = 0, parti = false;
    var attente = setTimeout(function () { if (moi === jeu && !parti) { taire(); if (o.erreur) o.erreur(); } }, 5000);
    function suivante() {
      if (moi !== jeu) return;
      if (i >= phrases.length) { if (o.fin) o.fin(); return; }
      var p = phrases[i++], u = new SpeechSynthesisUtterance(p);
      u.lang = v.lang; u.voice = v; u.rate = 1.03;
      u.onstart = function () { parti = true; clearTimeout(attente); if (moi === jeu && o.progres) o.progres((avant + 1) / total); };
      u.onboundary = function (e) { if (moi === jeu && o.progres) o.progres((avant + e.charIndex + 8) / total); };
      var fini = false;
      u.onend = function () { if (moi !== jeu || fini) return; fini = true; clearTimeout(garde); avant += p.length; if (o.progres) o.progres(avant / total); suivante(); };
      u.onerror = function () { clearTimeout(attente); if (moi === jeu && !fini) { taire(); if (o.erreur) o.erreur(); } };
      /* Safari et Chrome oublient parfois d'annoncer la fin d'une phrase : on passe alors à la suite, Argos ne reste pas bloqué */
      courant = u; garde = setTimeout(function () { if (parti && moi === jeu) { s.cancel(); u.onend(); } }, 5000 + p.length * 130);
      s.speak(u);
    }
    suivante();
  }
  /* à appeler dans le geste de l'abonné : Safari refuse sinon la première lecture */
  var pret = false;
  function amorcer() { if (!s || pret) return; pret = true; try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; s.speak(u); } catch (e) {} }
  window.ArgosVoix = { amorcer: amorcer, lire: lire, taire: taire, disponible: function () { return !!voixFr(); } };
})();
