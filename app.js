import { cellulesDuRang, fleche, brins, grilleDepuisTexte, rangsDepuisGrille, concorder, rgb } from './core.js';
import { lireFichier, echantillonner, charger } from './import.js';

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...enfants) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v !== false && v != null && e.setAttribute(k, v);
  e.append(...enfants.filter(x => x != null && x !== false));
  return e;
};
const pref = {
  lire(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  ecrire(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const toast = (msg, ms = 4500) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, ms); };

// ---------- Stockage ----------
let bd;
const ouvrirBd = () => new Promise((ok, ko) => {
  const r = indexedDB.open('c2c', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('projets', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
const tx = (mode, f) => new Promise((ok, ko) => {
  const t = bd.transaction('projets', mode), r = f(t.objectStore('projets'));
  t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error);
});
const tous = () => tx('readonly', s => s.getAll());
const ecrire = p => tx('readwrite', s => s.put(p));
let minuterie = null;
async function enregistrer() {
  clearTimeout(minuterie); minuterie = null;
  if (!P) return;
  P.modifie = Date.now();
  try { await ecrire(P); } catch { toast('Sauvegarde impossible : espace insuffisant ? Exporte une copie.', 9000); }
}
const sauver = () => { clearTimeout(minuterie); minuterie = setTimeout(enregistrer, 200); };
addEventListener('pagehide', () => minuterie && enregistrer());
document.addEventListener('visibilitychange', () => document.hidden && minuterie && enregistrer());

// ---------- État ----------
let P = null;          // projet ouvert
let fait;              // Set des index de carrés faits
let rangs = [];        // [{pos:[index], brins:[[c]]}]
let mode = 'marquer';
let vue = { x: 0, y: 0, z: 30 };

const nouveauProjet = (r) => ({
  id: crypto.randomUUID(), nom: r.nom, image: r.image, cree: Date.now(), modifie: Date.now(),
  cur: 1, fait: [], historique: [], ...r.projet,
});

function calculerRangs() {
  const { W, H, coin, asc } = P;
  const lignes = rangsDepuisGrille(W, H, coin, asc, P.grille);
  rangs = lignes.map((b, i) => ({ brins: b, pos: cellulesDuRang(W, H, coin, asc, i + 1).map(p => p.y * W + p.x) }));
  P.cur = Math.min(Math.max(1, P.cur), rangs.length);
}

// ---------- Marquage ----------
function marquer(indices, valeur) {
  const change = indices.filter(i => fait.has(i) !== valeur);
  if (!change.length) return;
  for (const i of change) valeur ? fait.add(i) : fait.delete(i);
  P.historique.push({ i: change, v: valeur });
  if (P.historique.length > 500) P.historique.shift();
  apresMarquage(change);
}
function annuler() {
  const h = P.historique.pop();
  if (!h) return toast('Rien à annuler');
  for (const i of h.i) h.v ? fait.delete(i) : fait.add(i);
  apresMarquage(h.i);
}
function apresMarquage(indices) {
  P.fait = [...fait];
  sauver(); dessiner(); majProgres();
  const touches = new Set(indices);
  rangs.forEach((r, i) => r.pos.some(n => touches.has(n)) && remplirRang(i));
}
function choisirRang(d, montrer = true) {
  const avant = P.cur;
  P.cur = Math.min(Math.max(1, d), rangs.length);
  sauver(); remplirRang(avant - 1); remplirRang(P.cur - 1); majProgres();
  defilerTexte(); if (montrer) montrerRang(); dessiner();
}
function terminerRang() {
  marquer(rangs[P.cur - 1].pos, true);
  if (P.cur < rangs.length) choisirRang(P.cur + 1);
}
function effacerRang() {
  const pos = rangs[P.cur - 1].pos, nb = pos.filter(n => fait.has(n)).length;
  if (!nb) return toast(`Le rang ${P.cur} n’a aucun carré coché.`);
  marquer(pos, false);
  toast(`Rang ${P.cur} effacé. « Annuler » pour le récupérer.`);
}
function reinitialiser() {
  if (!confirm(`Réinitialiser la grille de « ${P.nom} » ?\nToutes les coches seront effacées (${fait.size} carré${fait.size > 1 ? 's' : ''}) et vous reviendrez au rang 1.`)) return;
  feuille.close();
  marquer([...fait], false);
  choisirRang(1);
  toast('Grille réinitialisée. « Annuler » pour récupérer les coches.');
}

// ---------- Texte ----------
function groupes(r) {
  const out = [];
  r.brins.forEach((b, k) => {
    const cle = b.join(',');
    if (out.at(-1)?.cle === cle) out.at(-1).pos.push(r.pos[k]);
    else out.push({ cle, b, pos: [r.pos[k]] });
  });
  return out;
}
const pastille = c => el('i', { class: 'pastille', style: `background:${P.couleurs[c].hex}` });
function remplirRang(i) {
  const li = $('#liste').children[i];
  if (!li) return;
  const r = rangs[i], nb = r.pos.filter(n => fait.has(n)).length;
  li.className = (i + 1 === P.cur ? 'actif ' : '') + (nb === r.pos.length ? 'fini' : '');
  li.replaceChildren(
    el('button', { class: 'tete', onclick: () => choisirRang(i + 1) },
      el('b', {}, `Rang ${i + 1} ${fleche(P.coin, P.asc, i + 1)}`),
      el('span', {}, `${nb}/${r.pos.length} carré${r.pos.length > 1 ? 's' : ''}`)),
    el('div', { class: 'jetons' }, ...groupes(r).map(g => {
      const n = g.pos.filter(x => fait.has(x)).length;
      const noms = g.b.map(c => P.couleurs[c].name);
      return el('button', {
        class: 'jeton' + (n === g.pos.length ? ' fait' : n ? ' partiel' : ''),
        'aria-pressed': n === g.pos.length,
        onclick: () => marquer(g.pos, n !== g.pos.length),
      }, ...g.b.map(pastille), `${g.pos.length} ${g.b.length > 1 ? 'mix ' + noms.join('-') : noms[0]}`);
    })));
}
function construireTexte() {
  $('#liste').replaceChildren(...rangs.map(() => el('li')));
  rangs.forEach((_, i) => remplirRang(i));
}
function defilerTexte() {
  const boite = $('#texte'), li = $('#liste').children[P.cur - 1];
  if (li && !boite.hidden) boite.scrollTo({ top: li.offsetTop - boite.clientHeight / 3 });
}
function majProgres() {
  const total = P.W * P.H, pc = Math.floor(100 * fait.size / total);
  $('#progres').textContent = `${fait.size}/${total} · ${pc} %`;
  $('#barre i').style.width = 100 * fait.size / total + '%';
  $('#rang').textContent = `Rang ${P.cur}/${rangs.length} ${fleche(P.coin, P.asc, P.cur)}`;
}

// ---------- Grille ----------
const cv = $('#grille'), ctx = cv.getContext('2d');
let demande = 0;
const dessiner = () => { demande ||= requestAnimationFrame(peindre); };
function peindre() {
  demande = 0;
  if (!P) return;
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0d0f12'; ctx.fillRect(0, 0, w, h);
  const { x: ox, y: oy, z } = vue, { W, H } = P;
  const i0 = Math.max(0, Math.floor(-ox / z)), i1 = Math.min(W, Math.ceil((w - ox) / z));
  const j0 = Math.max(0, Math.floor(-oy / z)), j1 = Math.min(H, Math.ceil((h - oy) / z));
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const n = j * W + i, c = P.grille[n], x = ox + i * z, y = oy + j * z;
    if (Array.isArray(c)) { ctx.fillStyle = P.couleurs[c[0]].hex; ctx.fillRect(x, y, z + .5, z + .5); }
    else c.s.forEach((s, k) => {
      ctx.fillStyle = P.couleurs[s].hex;
      c.o === 'h' ? ctx.fillRect(x, y + k * z / 3, z + .5, z / 3 + .5) : ctx.fillRect(x + k * z / 3, y, z / 3 + .5, z + .5);
    });
    if (fait.has(n)) {
      ctx.fillStyle = 'rgba(13,15,18,.72)'; ctx.fillRect(x, y, z + .5, z + .5);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1, z / 18);
      ctx.beginPath(); ctx.moveTo(x + z * .25, y + z * .55); ctx.lineTo(x + z * .43, y + z * .72); ctx.lineTo(x + z * .76, y + z * .3); ctx.stroke();
    }
  }
  // Quadrillage, trait fort aux 10 (compté depuis le coin de départ)
  const trait = (k, total, depuisFin) => ((depuisFin ? total - k : k) % 10 === 0);
  for (let i = i0; i <= i1; i++) {
    const fort = trait(i, W, P.coin[1] === 'R');
    ctx.fillStyle = fort ? '#000' : 'rgba(128,128,128,.6)'; ctx.fillRect(ox + i * z, oy, fort ? 2 : 1, H * z);
  }
  for (let j = j0; j <= j1; j++) {
    const fort = trait(j, H, P.coin[0] === 'B');
    ctx.fillStyle = fort ? '#000' : 'rgba(128,128,128,.6)'; ctx.fillRect(ox, oy + j * z, W * z, fort ? 2 : 1);
  }
  // Rang actif : contour extérieur de la diagonale
  const pos = rangs[P.cur - 1].pos, dans = new Set(pos);
  for (const [epais, coul] of [[Math.max(5, z / 6), '#000'], [Math.max(3, z / 10), '#2ee6ff']]) {
    ctx.strokeStyle = coul; ctx.lineWidth = epais; ctx.lineCap = 'square'; ctx.beginPath();
    for (const n of pos) {
      const i = n % W, j = (n - i) / W, x = ox + i * z, y = oy + j * z;
      if (j === 0 || !dans.has(n - W)) { ctx.moveTo(x, y); ctx.lineTo(x + z, y); }
      if (j === H - 1 || !dans.has(n + W)) { ctx.moveTo(x, y + z); ctx.lineTo(x + z, y + z); }
      if (i === 0 || !dans.has(n - 1)) { ctx.moveTo(x, y); ctx.lineTo(x, y + z); }
      if (i === W - 1 || !dans.has(n + 1)) { ctx.moveTo(x + z, y); ctx.lineTo(x + z, y + z); }
    }
    ctx.stroke();
  }
  // Numéros de rang autour de la grille, au début de chaque diagonale
  if (z >= 16) {
    ctx.font = `${Math.min(14, z * .42)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    rangs.forEach((r, k) => {
      const p = r.pos.map(n => ({ i: n % W, j: Math.floor(n / W) }));
      const a = p[0], dir = fleche(P.coin, P.asc, k + 1);
      const dx = '↘↗'.includes(dir) ? -1 : 1, dy = '↘↙'.includes(dir) ? -1 : 1;
      // Sortir de la grille par le bord le plus proche du départ
      let i = a.i, j = a.j;
      if (i + dx < 0 || i + dx >= W) i += dx; else j += dy;
      ctx.fillStyle = k + 1 === P.cur ? '#2ee6ff' : '#9aa3ad';
      ctx.fillText(k + 1, ox + (i + .5) * z, oy + (j + .5) * z);
    });
  }
}

function ajuster() {
  const w = cv.clientWidth, h = cv.clientHeight;
  vue.z = Math.max(2, Math.min(w / (P.W + 2), h / (P.H + 2)));
  vue.x = (w - P.W * vue.z) / 2; vue.y = (h - P.H * vue.z) / 2;
  dessiner();
}
function zoomer(k, cx = cv.clientWidth / 2, cy = cv.clientHeight / 2) {
  const z = Math.min(120, Math.max(3, vue.z * k)), f = z / vue.z;
  vue = { z, x: cx - (cx - vue.x) * f, y: cy - (cy - vue.y) * f };
  borner(); dessiner();
}
function borner() {
  const m = 60;
  vue.x = Math.min(cv.clientWidth - m, Math.max(m - P.W * vue.z, vue.x));
  vue.y = Math.min(cv.clientHeight - m, Math.max(m - P.H * vue.z, vue.y));
}
function montrerRang() {
  const pos = rangs[P.cur - 1].pos, w = cv.clientWidth, h = cv.clientHeight;
  const centre = n => [vue.x + (n % P.W + .5) * vue.z, vue.y + (Math.floor(n / P.W) + .5) * vue.z];
  const visible = pos.some(n => { const [x, y] = centre(n); return x > 0 && x < w && y > 0 && y < h; });
  if (!visible) { const [x, y] = centre(pos[0]); vue.x += w / 2 - x; vue.y += h / 2 - y; borner(); }
}

function toucher(px, py) {
  const i = Math.floor((px - vue.x) / vue.z), j = Math.floor((py - vue.y) / vue.z);
  if (i < 0 || j < 0 || i >= P.W || j >= P.H) return;
  const n = j * P.W + i;
  if (mode === 'deplacer') return;
  if (mode === 'marquer') marquer([n], !fait.has(n));
  else choisirRang(rangs.findIndex(r => r.pos.includes(n)) + 1, false);
}

/** Glisser, pincer et toucher sur un canevas. */
function gestes(cible, { debut, glisser, pincer, tap, fin }) {
  const doigts = new Map();
  let trajet = 0, multi = false;
  const local = e => { const r = cible.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cible.addEventListener('pointerdown', e => {
    cible.setPointerCapture(e.pointerId);
    if (!doigts.size) { trajet = 0; multi = false; debut?.(local(e)); } else multi = true;
    doigts.set(e.pointerId, local(e));
  });
  cible.addEventListener('pointermove', e => {
    const avant = doigts.get(e.pointerId);
    if (!avant) return;
    const p = local(e), dx = p[0] - avant[0], dy = p[1] - avant[1];
    if (doigts.size === 1) {
      trajet += Math.hypot(dx, dy);
      doigts.set(e.pointerId, p);
      if (!multi) glisser(dx, dy, p);
    } else if (doigts.size === 2) {
      const autre = [...doigts].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(avant[0] - autre[0], avant[1] - autre[1]), d1 = Math.hypot(p[0] - autre[0], p[1] - autre[1]);
      doigts.set(e.pointerId, p);
      pincer?.(d0 ? d1 / d0 : 1, (p[0] + autre[0]) / 2, (p[1] + autre[1]) / 2, dx / 2, dy / 2);
    }
  });
  const lever = e => {
    if (!doigts.delete(e.pointerId)) return;
    if (!doigts.size) { if (e.type === 'pointerup' && !multi && trajet < 10) tap?.(local(e)); fin?.(); }
  };
  cible.addEventListener('pointerup', lever);
  cible.addEventListener('pointercancel', lever);
}
gestes(cv, {
  glisser: (dx, dy) => { vue.x += dx; vue.y += dy; borner(); dessiner(); },
  pincer: (k, cx, cy, dx, dy) => { vue.x += dx; vue.y += dy; zoomer(k, cx, cy); },
  tap: ([x, y]) => toucher(x, y),
});
cv.addEventListener('wheel', e => { e.preventDefault(); zoomer(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.offsetX, e.offsetY); }, { passive: false });
new ResizeObserver(() => dessiner()).observe(cv);

// ---------- Écrans ----------
function montrer(id) {
  for (const s of document.querySelectorAll('.ecran')) s.hidden = s.id !== id;
}
async function accueil() {
  if (minuterie) await enregistrer();
  P = null; montrer('accueil'); pref.ecrire('ouvert', '');
  const projets = (await tous()).sort((a, b) => b.modifie - a.modifie);
  $('#projets').replaceChildren(...(projets.length ? projets.map(p => el('li', {},
    el('button', { class: 'carte', onclick: () => ouvrir(p) },
      el('b', {}, p.nom),
      el('span', {}, `${p.W} × ${p.H} · ${Math.floor(100 * p.fait.length / (p.W * p.H))} % fait`)),
    el('button', { onclick: () => telecharger([p], p.nom) }, 'Exporter'),
    el('button', { class: 'danger', onclick: async () => {
      if (!confirm(`Supprimer « ${p.nom} » et sa progression ?`)) return;
      await tx('readwrite', s => s.delete(p.id)); accueil();
    } }, 'Supprimer'))) : [el('li', { class: 'vide' }, 'Aucun projet. Importe un PDF ou une image pour commencer.')]));
}
function ouvrir(p, avis) {
  P = p; fait = new Set(P.fait);
  montrer('suivi'); pref.ecrire('ouvert', P.id);
  $('#titre').textContent = P.nom;
  calculerRangs(); construireTexte(); majProgres(); ajuster(); defilerTexte();
  if (P.verif && P.verif.ok < P.verif.total) avis = `Attention : ${P.verif.total - P.verif.ok} carrés diffèrent entre le dessin et le texte. L’application suit le dessin (voir « Réglages »).`;
  if (avis) toast(avis, 9000);
  else if (P.verif) toast(`Vérifié : ${P.verif.ok}/${P.verif.total} carrés concordent entre le dessin et le texte.`);
}

// ---------- Import ----------
$('#importer').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  toast('Lecture du fichier…', 60000);
  try {
    const r = await lireFichier(f);
    $('#toast').hidden = true;
    if (r.aCalibrer) return calibrer(r, null);
    const p = nouveauProjet(r);
    await ecrire(p); ouvrir(p, r.avis);
  } catch (err) { console.error(err); toast('Import impossible : ' + err.message, 9000); }
});

// ---------- Calibrage ----------
let cal = null;
const cc = $('#cal'), cctx = cc.getContext('2d');
async function calibrer(r, projet) {
  montrer('calibrage');
  const img = await charger(r.image);
  const w = img.width, h = img.height;
  cal = { r, projet, img, pris: -1, coins: projet?.calibrage?.map(c => [...c]) || [[w * .1, h * .1], [w * .9, h * .1], [w * .9, h * .9], [w * .1, h * .9]] };
  $('#cols').value = projet?.W || 20; $('#rgs').value = projet?.H || 20;
  $('#cols').disabled = $('#rgs').disabled = !!projet?.texte;
  requestAnimationFrame(() => {
    const k = Math.min(cc.clientWidth / w, cc.clientHeight / h) * .95;
    cal.v = { z: k, x: (cc.clientWidth - w * k) / 2, y: (cc.clientHeight - h * k) / 2 };
    peindreCal();
  });
}
function peindreCal() {
  const dpr = devicePixelRatio || 1, W = cc.clientWidth, H = cc.clientHeight, { v, coins, img } = cal;
  cc.width = W * dpr; cc.height = H * dpr; cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cctx.drawImage(img, v.x, v.y, img.width * v.z, img.height * v.z);
  const e = c => [v.x + c[0] * v.z, v.y + c[1] * v.z];
  const [a, b, c, d] = coins.map(e);
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const nc = +$('#cols').value || 1, nr = +$('#rgs').value || 1;
  cctx.beginPath();
  for (let i = 0; i <= nc && nc <= 500; i++) { cctx.moveTo(...mix(a, b, i / nc)); cctx.lineTo(...mix(d, c, i / nc)); }
  for (let j = 0; j <= nr && nr <= 500; j++) { cctx.moveTo(...mix(a, d, j / nr)); cctx.lineTo(...mix(b, c, j / nr)); }
  cctx.strokeStyle = '#00d9ff'; cctx.lineWidth = 1; cctx.stroke();
  for (const p of [a, b, c, d]) {
    cctx.beginPath(); cctx.arc(...p, 18, 0, 7); cctx.moveTo(p[0] - 6, p[1]); cctx.lineTo(p[0] + 6, p[1]); cctx.moveTo(p[0], p[1] - 6); cctx.lineTo(p[0], p[1] + 6);
    cctx.strokeStyle = '#000'; cctx.lineWidth = 4; cctx.stroke(); cctx.strokeStyle = '#ff3df2'; cctx.lineWidth = 2; cctx.stroke();
  }
  if (cal.pris >= 0) { // loupe
    const p = coins[cal.pris], x = cal.pris === 0 || cal.pris === 3 ? W - 170 : 10;
    cctx.save(); cctx.beginPath(); cctx.rect(x, 10, 160, 160); cctx.clip(); cctx.fillStyle = '#000'; cctx.fill();
    const z = Math.max(4, v.z * 4);
    cctx.imageSmoothingEnabled = false;
    cctx.drawImage(img, x + 80 - p[0] * z, 90 - p[1] * z, img.width * z, img.height * z);
    cctx.fillStyle = '#ff3df2'; cctx.fillRect(x + 79, 10, 2, 160); cctx.fillRect(x, 89, 160, 2); cctx.restore();
  }
}
gestes(cc, {
  debut: ([x, y]) => {
    const d = cal.coins.map(c => Math.hypot(cal.v.x + c[0] * cal.v.z - x, cal.v.y + c[1] * cal.v.z - y));
    const i = d.indexOf(Math.min(...d));
    cal.pris = d[i] < 40 ? i : -1; peindreCal();
  },
  glisser: (dx, dy) => {
    if (cal.pris >= 0) { const c = cal.coins[cal.pris]; c[0] += dx / cal.v.z; c[1] += dy / cal.v.z; }
    else { cal.v.x += dx; cal.v.y += dy; }
    peindreCal();
  },
  pincer: (k, cx, cy) => {
    cal.pris = -1;
    const v = cal.v, z = Math.min(12, Math.max(.05, v.z * k)), f = z / v.z;
    cal.v = { z, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f }; peindreCal();
  },
  fin: () => { cal.pris = -1; peindreCal(); },
});
for (const id of ['#cols', '#rgs']) $(id).addEventListener('input', () => peindreCal());
$('#cal-annuler').onclick = () => cal.projet ? ouvrir(cal.projet) : accueil();
$('#cal-ok').onclick = async () => {
  const W = +$('#cols').value, H = +$('#rgs').value;
  if (!(Number.isInteger(W) && Number.isInteger(H) && W > 0 && H > 0 && W <= 400 && H <= 400)) return toast('Indique des nombres entre 1 et 400.');
  const { r, projet, coins } = cal;
  const lu = await echantillonner(r.image, coins, W, H, $('#mix').checked);
  let p = projet;
  if (p?.texte) {
    const c = concorder(lu.grille, lu.couleurs, { W, H, rangs: p.texte, noms: p.couleurs.slice(0, 1 + p.texte.flat(2).reduce((m, v) => Math.max(m, v), 0)).map(x => x.name) });
    Object.assign(p, { couleurs: c.couleurs, grille: c.grille, coin: c.coin, asc: c.asc, verif: { ok: c.ok, total: c.total }, depuisTexte: false, calibrage: coins });
  } else {
    if (p && (p.W !== W || p.H !== H)) { if (!confirm('Les dimensions changent : la progression sera effacée. Continuer ?')) return; p.fait = []; p.historique = []; p.cur = 1; }
    if (!p) p = nouveauProjet({ ...r, projet: { coin: 'BL', asc: true } });
    Object.assign(p, { W, H, grille: lu.grille, couleurs: lu.couleurs, calibrage: coins });
  }
  await ecrire(p); ouvrir(p, p.texte ? null : 'Grille lue. Vérifie les couleurs dans « Couleurs » et le coin de départ dans « Réglages ».');
};

// ---------- Réglages et couleurs ----------
const feuille = $('#feuille');
function ouvrirFeuille(titre, ...contenu) {
  feuille.replaceChildren(el('h2', {}, titre), ...contenu.filter(Boolean), el('button', { class: 'principal', onclick: () => feuille.close() }, 'Fermer'));
  if (!feuille.open) feuille.showModal();
}
function rafraichir() { calculerRangs(); construireTexte(); majProgres(); defilerTexte(); dessiner(); sauver(); }
function reorienter(coin, asc) {
  P.coin = coin; P.asc = asc;
  if (P.depuisTexte) P.grille = grilleDepuisTexte(P.W, P.H, coin, asc, P.texte);
  delete P.verif;
  if (P.texte && !P.depuisTexte) {
    const lu = rangsDepuisGrille(P.W, P.H, coin, asc, P.grille);
    const ok = lu.reduce((s, r, i) => s + r.filter((b, k) => b.join() === P.texte[i][k].join()).length, 0);
    P.verif = { ok, total: P.W * P.H };
  }
  rafraichir(); reglages();
}
function reglages() {
  const choix = (actif, texte, action) => el('button', { class: actif ? 'choisi' : '', 'aria-pressed': actif, onclick: action }, texte);
  ouvrirFeuille('Réglages',
    el('label', {}, 'Nom du projet', el('input', { value: P.nom, onchange: e => { P.nom = e.target.value.trim() || P.nom; $('#titre').textContent = P.nom; sauver(); } })),
    el('p', {}, 'Coin de départ'),
    el('div', { class: 'coins' }, ...[['TL', '↖ Haut gauche'], ['TR', 'Haut droite ↗'], ['BL', '↙ Bas gauche'], ['BR', 'Bas droite ↘']]
      .map(([c, t]) => choix(P.coin === c, t, () => reorienter(c, P.asc)))),
    el('p', {}, 'Sens des rangs impairs'),
    el('div', { class: 'coins' }, ...[true, false].map(a => choix(P.asc === a, `${fleche(P.coin, a, 1)} (pairs ${fleche(P.coin, a, 2)})`, () => reorienter(P.coin, a)))),
    P.verif && el('p', { class: P.verif.ok < P.verif.total ? 'alerte' : 'bon' }, `Dessin et texte : ${P.verif.ok}/${P.verif.total} carrés concordent.`),
    el('button', { onclick: () => { feuille.close(); calibrer({ nom: P.nom, image: P.image }, P); } }, 'Calibrer sur l’image'),
    el('button', { class: 'danger', onclick: reinitialiser }, 'Réinitialiser la grille'));
}
function couleurs() {
  const n = P.couleurs.map(() => 0);
  P.grille.forEach(c => { const b = brins(c, P.coin); for (let k = 0; k < 3; k++) n[b[b.length === 1 ? 0 : k]] += 1 / 3; });
  const fusionner = (de, vers) => {
    const f = c => c === de ? vers : c;
    P.grille = P.grille.map(c => {
      if (Array.isArray(c)) return [f(c[0])];
      const s = c.s.map(f); return s.every(v => v === s[0]) ? [s[0]] : { o: c.o, s };
    });
    if (P.texte) P.texte = P.texte.map(r => r.map(b => { const x = b.map(f); return x.every(v => v === x[0]) ? [x[0]] : x; }));
    rafraichir(); couleurs();
  };
  ouvrirFeuille('Couleurs', ...P.couleurs.map((c, i) => n[i] > 0 && el('div', { class: 'couleur' },
    el('input', { type: 'color', value: c.hex, 'aria-label': 'Teinte', onchange: e => { c.hex = e.target.value; rafraichir(); } }),
    el('input', { value: c.name, 'aria-label': 'Nom', onchange: e => { c.name = e.target.value.trim() || c.name; rafraichir(); couleurs(); } }),
    el('span', {}, `${Math.round(n[i] * 100) / 100}`.replace('.', ',') + ' carrés'),
    el('select', { 'aria-label': 'Fusionner', onchange: e => {
      const v = +e.target.value;
      if (confirm(`Remplacer « ${c.name} » par « ${P.couleurs[v].name} » ? C’est définitif.`)) fusionner(i, v); else e.target.value = '';
    } }, el('option', { value: '' }, 'Fusionner…'), ...P.couleurs.map((d, j) => j !== i && n[j] > 0 && el('option', { value: j }, d.name))))));
}

// ---------- Copie de sauvegarde ----------
function telecharger(projets, nom) {
  const blob = new Blob([JSON.stringify({ app: 'suivi-c2c', version: 1, projets })], { type: 'application/json' });
  const date = new Date().toLocaleDateString('fr-CA');
  const a = el('a', { href: URL.createObjectURL(blob), download: `c2c-${nom.replace(/[^\p{L}\p{N} _-]/gu, '')}-${date}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  toast('Copie enregistrée dans les téléchargements.');
}
const valide = p => p && typeof p.id === 'string' && Number.isInteger(p.W) && Number.isInteger(p.H)
  && Array.isArray(p.grille) && p.grille.length === p.W * p.H && Array.isArray(p.couleurs) && Array.isArray(p.fait);
$('#restaurer').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== 'suivi-c2c' || !j.projets.every(valide)) throw new Error();
    const existants = new Set((await tous()).map(p => p.id));
    for (const p of j.projets) {
      if (existants.has(p.id) && !confirm(`« ${p.nom} » existe déjà.\nOK : le remplacer par la copie.\nAnnuler : ajouter la copie à côté.`)) { p.id = crypto.randomUUID(); p.nom += ' (copie)'; }
      await ecrire(p);
    }
    toast('Sauvegarde restaurée.'); accueil();
  } catch { toast('Ce fichier n’est pas une copie de sauvegarde valide.'); }
});
$('#tout').onclick = async () => { const p = await tous(); p.length ? telecharger(p, 'tous les projets') : toast('Aucun projet à exporter.'); };

// ---------- Boutons ----------
$('#retour').onclick = accueil;
$('#annuler').onclick = annuler;
$('#prec').onclick = () => choisirRang(P.cur - 1);
$('#suiv').onclick = () => choisirRang(P.cur + 1);
$('#rang').onclick = () => { montrerRang(); defilerTexte(); dessiner(); };
$('#termine').onclick = terminerRang;
// Écran large : trois boutons. Écran étroit : un seul bouton qui fait défiler les modes.
const MODES = { marquer: 'marquer', choisir: 'choisir le rang', deplacer: 'déplacer' };
function choisirMode(m) {
  mode = m;
  for (const b of document.querySelectorAll('#modes button')) {
    b.classList.toggle('choisi', b.dataset.mode === m);
    b.setAttribute('aria-pressed', b.dataset.mode === m);
  }
  $('#mode').textContent = 'Toucher : ' + MODES[m];
  $('#mode').classList.toggle('choisi', m !== 'marquer');
}
for (const b of document.querySelectorAll('#modes button')) b.onclick = () => choisirMode(b.dataset.mode);
$('#mode').onclick = () => {
  const liste = Object.keys(MODES);
  choisirMode(liste[(liste.indexOf(mode) + 1) % liste.length]);
};
$('#effacer').onclick = effacerRang;
$('#plus').onclick = () => zoomer(1.3);
$('#moins').onclick = () => zoomer(1 / 1.3);
$('#ajuster').onclick = ajuster;
$('#patron').onclick = () => {
  const t = $('#texte'); t.hidden = !t.hidden;
  $('#patron').classList.toggle('choisi', !t.hidden);
  pref.ecrire('patron', t.hidden ? '0' : '1');
  requestAnimationFrame(() => { defilerTexte(); borner(); dessiner(); });
};
$('#reglages').onclick = reglages;
$('#couleurs').onclick = couleurs;

// ---------- Largeur du panneau de droite ----------
const poignee = $('#poignee'), panneau = $('#texte');
function largeurPanneau(px) {
  const max = $('#suivi main').clientWidth * .65;
  panneau.style.setProperty('--panneau', Math.round(Math.min(max || px, Math.max(220, px))) + 'px');
}
// La taille du texte suit la largeur réelle du panneau.
new ResizeObserver(() => {
  const w = panneau.offsetWidth;
  if (!w) return;
  panneau.style.setProperty('--police', Math.min(20, Math.max(13, w / 25)).toFixed(1) + 'px');
  if (P) { borner(); dessiner(); }
}).observe(panneau);
let prise = null;
poignee.addEventListener('pointerdown', e => {
  poignee.setPointerCapture(e.pointerId);
  prise = { x: e.clientX, w: panneau.offsetWidth };
});
poignee.addEventListener('pointermove', e => prise && largeurPanneau(prise.w + prise.x - e.clientX));
const lacher = () => {
  if (!prise) return;
  prise = null;
  pref.ecrire('panneau', panneau.offsetWidth);
  defilerTexte();
};
poignee.addEventListener('pointerup', lacher);
poignee.addEventListener('pointercancel', lacher);
const largeur = +pref.lire('panneau', 0);
if (largeur > 0) panneau.style.setProperty('--panneau', largeur + 'px');

// ---------- Démarrage ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
navigator.storage?.persist?.();
$('#texte').hidden = pref.lire('patron', '1') === '0';
$('#patron').classList.toggle('choisi', !$('#texte').hidden);
ouvrirBd().then(async b => {
  bd = b;
  const id = pref.lire('ouvert', ''), p = id && (await tous()).find(x => x.id === id);
  p ? ouvrir(p) : accueil();
}).catch(() => toast('Le stockage local est indisponible (navigation privée ?).', 20000));
