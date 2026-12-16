// Page « Votre abonnement » : achat et gestion. Les prix affichés doivent suivre OFFRES (supabase/functions/_shared/paiement.ts).
const URL_PAIEMENT = 'https://lwgrjdpuagnvvzmdbyzb.supabase.co/functions/v1/paiement';
// false tant que Stripe, la migration et les fonctions paiement ne sont pas installés (tools/paiement/README.md).
const OUVERT = false;
const HT = { mois: 490, an: 4900 };
const $ = (id) => document.getElementById(id);
const euro = (n) => n.toLocaleString('fr-FR') + ' €';
const ERREURS = {
  session: 'Votre session a expiré. Reconnectez-vous puis réessayez.',
  deja_abonne: 'Vous avez déjà un abonnement.',
  deja_acces: "Votre compte a déjà l'accès complet. Vous n'avez rien à payer.",
  indisponible: "Le paiement en ligne n'est pas encore ouvert. Passez par la page Contact.",
  trop: 'Trop de tentatives. Réessayez dans quelques minutes.',
};
const dire = (t) => { $('ab-msg').textContent = t; };
const montrer = (id) => ['ab-achat', 'ab-actif', 'ab-compte'].forEach((x) => { $(x).hidden = x !== id; });

function total() {
  const p = document.querySelector('[name=periode]:checked').value, ht = HT[p], tva = ht * 0.2;
  $('ab-ht').textContent = euro(ht); $('ab-unite').textContent = p === 'an' ? 'HT par an' : 'HT par mois';
  $('ab-sous').textContent = p === 'an' ? euro(HT.mois * 12 - HT.an) + ' de moins que douze mensualités. Renouvelé chaque année, sauf résiliation avant l’échéance.' : 'Facturé chaque mois. Résiliable à tout moment.';
  $('ab-tva').textContent = euro(tva); $('ab-ttc').textContent = euro(ht + tva);
}

async function demander(corps, bouton) {
  bouton.disabled = true; dire('Ouverture de la page sécurisée…');
  try {
    const { data } = await window.algorAuth.supabase.auth.getSession();
    if (!data.session) throw new Error('session');
    const r = await fetch(URL_PAIEMENT, { method: 'POST', headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !/^https:\/\/[a-z.]+\.stripe\.com\//.test(d.url || '')) throw new Error(d.error || 'serveur');
    location.href = d.url;
  } catch (e) {
    dire(ERREURS[e.message] || "La page de paiement n'a pas pu s'ouvrir. Rien n'a été débité. Réessayez.");
    bouton.disabled = false;
  }
}

async function lire() {
  const sb = window.algorAuth.supabase;
  const { data: s } = await sb.auth.getSession();
  const id = s.session?.user?.id;
  if (!id) return { visiteur: true };
  const [a, p] = await Promise.all([
    sb.from('paiement_abonnements').select('periode, statut, fin_periode, resiliation_prevue').eq('user_id', id).maybeSingle(),
    sb.from('profiles').select('plan, role').eq('id', id).maybeSingle(),
  ]);
  if (a.error || p.error) throw a.error || p.error;
  return { abo: a.data, acces: p.data?.plan === 'premium' || ['admin', 'editor'].includes(p.data?.role) };
}

let tour = 0;
async function afficher() {
  if (!OUVERT) {
    montrer('ab-achat'); total(); $('ab-payer').disabled = true;
    return dire("Le paiement en ligne n'est pas encore ouvert. Pour vous abonner, passez par la page Contact.");
  }
  const n = ++tour, retour = new URLSearchParams(location.search).get('paiement');
  try {
    let e = await lire();
    // Retour de Stripe : l'accès s'ouvre quand Stripe prévient le serveur, en général en quelques secondes.
    for (let i = 0; retour === 'ok' && !e.visiteur && !e.abo && i < 15; i++) {
      dire('Paiement reçu, ouverture de votre accès…');
      await new Promise((r) => setTimeout(r, 2000));
      if (n !== tour) return;
      e = await lire();
    }
    if (n !== tour) return;
    if (e.visiteur) { montrer('ab-compte'); return dire('4 900 € HT par an ou 490 € HT par mois. Créez un compte gratuit ou connectez-vous pour vous abonner.'); }
    if (e.abo && !['canceled', 'incomplete_expired'].includes(e.abo.statut)) {
      montrer('ab-actif');
      $('ab-formule').textContent = e.abo.periode === 'an' ? 'Annuel' : 'Mensuel';
      $('ab-fin-t').textContent = e.abo.resiliation_prevue ? "Accès jusqu'au" : e.abo.statut === 'active' ? 'Prochain paiement' : 'Fin de période';
      $('ab-fin').textContent = e.abo.fin_periode ? new Date(e.abo.fin_periode).toLocaleDateString('fr-FR', { dateStyle: 'long' }) : '';
      if (e.abo.statut === 'past_due') return dire('Le dernier paiement a échoué. Mettez votre carte à jour pour garder votre accès.');
      if (!e.acces) return dire('Votre accès est suspendu faute de paiement. Mettez votre carte à jour pour le rouvrir.');
      return dire(retour === 'ok' ? 'Merci, votre accès est ouvert.' : e.abo.resiliation_prevue ? 'Votre résiliation est enregistrée.' : 'Votre abonnement est actif.');
    }
    if (e.acces) { montrer(null); return dire("Votre compte a déjà l'accès complet. Vous n'avez rien à payer."); }
    if (retour === 'ok') { montrer(null); return dire("Stripe n'a pas encore confirmé votre paiement. Rechargez la page dans une minute, sans payer une seconde fois."); }
    montrer('ab-achat'); dire(retour === 'annule' ? "Paiement annulé, rien n'a été débité." : ''); total();
  } catch { montrer(null); dire('Impossible de lire votre abonnement. Rechargez la page.'); }
}

$('ab-achat').addEventListener('change', total);
$('ab-achat').addEventListener('submit', (ev) => { ev.preventDefault(); demander({ action: 'creer', offre: 'sahel', periode: document.querySelector('[name=periode]:checked').value }, $('ab-payer')); });
$('ab-gerer').addEventListener('click', () => demander({ action: 'gerer' }, $('ab-gerer')));
let connecte = null;
window.addEventListener('algorAuthStateChanged', (ev) => { if (ev.detail.loggedIn !== connecte) { connecte = ev.detail.loggedIn; setTimeout(afficher, 0); } });
window.addEventListener('pageshow', (ev) => { if (ev.persisted) { $('ab-payer').disabled = $('ab-gerer').disabled = false; afficher(); } });
afficher();
