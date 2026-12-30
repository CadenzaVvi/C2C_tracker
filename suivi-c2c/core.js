// Logique pure : géométrie des rangs, lecture du texte, couleurs.
// Carré : [couleur] ou {o:'h'|'v', s:[a,b,c]} (s = de haut en bas, ou de gauche à droite).

export const DEFAUTS = { 'fond': '#fffb96', 'contour': '#430a0f', 'foncé': '#b05e1c', 'clair': '#db953b', 'crête': '#c21020', 'bec-pattes': '#ffd921' };
const SECOURS = ['#4e79a7', '#f28e2b', '#59a14f', '#e15759', '#b07aa1', '#76b7b2', '#edc948', '#9c755f', '#bab0ac', '#ff9da7'];

/** Positions {x,y} (y depuis le haut) du rang d, dans l'ordre de travail. */
export function cellulesDuRang(W, H, coin, asc, d) {
  const gauche = coin[1] === 'L', bas = coin[0] === 'B', out = [];
  for (let u = 0; u < W; u++) {
    const v = d - 1 - u;
    if (v < 0 || v >= H) continue;
    out.push({ x: gauche ? u : W - 1 - u, y: bas ? H - 1 - v : v });
  }
  const monte = d % 2 === 1 ? asc : !asc;
  return monte ? out : out.reverse();
}

export function fleche(coin, asc, d) {
  const monte = d % 2 === 1 ? asc : !asc;
  const dx = (monte ? 1 : -1) * (coin[1] === 'L' ? 1 : -1);
  const dy = (monte ? 1 : -1) * (coin[0] === 'B' ? 1 : -1);
  return dx > 0 ? (dy > 0 ? '↘' : '↗') : (dy > 0 ? '↙' : '↖');
}

// Le brin A est le plus éloigné du coin de départ.
const inverse = (o, coin) => (o === 'h' ? coin[0] === 'T' : coin[1] === 'L');

export function brins(cell, coin) {
  if (Array.isArray(cell)) return cell;
  return inverse(cell.o, coin) ? [...cell.s].reverse() : cell.s;
}

export function grilleDepuisTexte(W, H, coin, asc, rangs) {
  const g = new Array(W * H);
  rangs.forEach((rang, i) => {
    const d = i + 1;
    const o = (d % 2 === 1 ? asc : !asc) ? 'h' : 'v';
    cellulesDuRang(W, H, coin, asc, d).forEach((p, k) => {
      const b = rang[k];
      g[p.y * W + p.x] = b.length === 1 ? [b[0]] : { o, s: inverse(o, coin) ? [...b].reverse() : [...b] };
    });
  });
  return g;
}

export function rangsDepuisGrille(W, H, coin, asc, grille) {
  const out = [];
  for (let d = 1; d <= W + H - 1; d++)
    out.push(cellulesDuRang(W, H, coin, asc, d).map(p => brins(grille[p.y * W + p.x], coin)));
  return out;
}

const tailleRang = (W, H, d) => Math.max(0, Math.min(d, W, H, W + H - d));

/** Lit le patron écrit. Retourne null s'il n'y en a pas. */
export function lireTexte(texte) {
  let t = texte.replace(/\u00a0|\u202f/g, ' ').replace(/(\p{L})-\s*\n\s*(\p{L})/gu, '$1-$2').replace(/\s+/g, ' ');
  const re = /Rang (\d+) ?[—–-] ?(\d+) carr[ée]s? ?: ?/g;
  const tetes = [...t.matchAll(re)];
  if (!tetes.length) return null;
  const corps = tetes.map((m, i) => t.slice(m.index + m[0].length, i + 1 < tetes.length ? tetes[i + 1].index : t.length).trim());

  // Noms des couleurs : totaux du début et carrés simples.
  const noms = new Set();
  for (const m of t.slice(0, tetes[0].index).matchAll(/(?:couleur ?:|\)|carrés?) ([^:()]+?) ?: ?\d+ carr/g)) noms.add(m[1].trim());
  for (const c of corps) for (const j of c.split(',')) {
    const m = j.trim().match(/^\d+ (?!mix )(\D+?)$/);
    if (m) noms.add(m[1].trim());
  }
  const liste = [...noms];
  const idx = n => { let i = liste.indexOf(n); if (i < 0) i = liste.push(n) - 1; return i; };
  const decoupe = s => {
    const parNom = [...liste].sort((a, b) => b.length - a.length);
    const essai = (reste, k) => {
      if (k === 3) return reste === '' ? [] : null;
      for (const n of parNom) {
        if (!reste.startsWith(n)) continue;
        let r = reste.slice(n.length);
        if (k < 2) { if (r[0] !== '-') continue; r = r.slice(1); }
        const suite = essai(r, k + 1);
        if (suite) return [n, ...suite];
      }
      return null;
    };
    return essai(s, 0) || (s.split('-').length === 3 ? s.split('-') : null);
  };

  const rangs = [];
  tetes.forEach((m, i) => {
    const d = +m[1], attendu = +m[2], cells = [];
    if (d !== i + 1) throw new Error(`Patron écrit : le rang ${i + 1} est introuvable.`);
    for (const jeton of corps[i].split(',')) {
      if (cells.length >= attendu) break;
      const j = jeton.trim();
      let r = j.match(/^(\d+) mix (\S+)/), b = null, n = 0;
      if (r) { const noms3 = decoupe(r[2]); if (noms3) { b = noms3.map(idx); n = +r[1]; } }
      else {
        r = j.match(/^(\d+) (.+)$/);
        if (r) {
          // Le dernier jeton d'une page peut être suivi d'un pied de page.
          const connu = liste.filter(x => r[2] === x || r[2].startsWith(x + ' ')).sort((a, c) => c.length - a.length)[0];
          b = [idx(connu || r[2])]; n = +r[1];
        }
      }
      if (!b) throw new Error(`Patron écrit : je ne comprends pas « ${j} » au rang ${d}.`);
      for (let k = 0; k < n; k++) cells.push(b);
    }
    if (cells.length !== attendu) throw new Error(`Patron écrit : le rang ${d} contient ${cells.length} carrés au lieu de ${attendu}.`);
    rangs.push(cells);
  });

  // Dimensions
  const m = t.match(/(\d+) ?× ?(\d+) carr/);
  if (!m) throw new Error('Patron écrit : dimensions introuvables.');
  let W = +m[1], H = +m[2];
  const colle = (w, h) => rangs.length === w + h - 1 && rangs.every((r, i) => r.length === tailleRang(w, h, i + 1));
  if (!colle(W, H)) throw new Error(`Patron écrit : les rangs ne correspondent pas à une grille de ${W} × ${H} (patron incomplet ?).`);
  return { W, H, rangs, noms: liste };
}

export function couleursParDefaut(noms) {
  return noms.map((n, i) => ({ name: n, hex: DEFAUTS[n] || SECOURS[i % SECOURS.length] }));
}

export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export const ecart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Regroupe des couleurs hexadécimales proches. brute : carrés dont les valeurs sont des hex. */
export function palettiser(brute, seuil) {
  const groupes = [];
  const compte = new Map();
  for (const c of brute) for (const h of (Array.isArray(c) ? c : c.s)) compte.set(h, (compte.get(h) || 0) + 1);
  const table = new Map();
  [...compte].sort((a, b) => b[1] - a[1]).forEach(([h]) => {
    let i = groupes.findIndex(g => ecart(g, rgb(h)) <= seuil);
    if (i < 0) i = groupes.push(rgb(h)) - 1;
    table.set(h, i);
  });
  const grille = brute.map(c => {
    if (Array.isArray(c)) return [table.get(c[0])];
    const s = c.s.map(h => table.get(h));
    return s.every(v => v === s[0]) ? [s[0]] : { o: c.o, s };
  });
  return { grille, couleurs: groupes.map((g, i) => ({ name: `couleur ${i + 1}`, hex: hex(g) })) };
}

/** Compare le dessin et le texte ; essaie les 8 combinaisons coin/sens. */
export function concorder(dessin, couleursDessin, txt) {
  const { W, H, rangs, noms } = txt;
  let meilleur = null;
  for (const coin of ['BL', 'BR', 'TL', 'TR']) for (const asc of [true, false]) {
    const vus = rangsDepuisGrille(W, H, coin, asc, dessin);
    const votes = noms.map(() => new Map());
    rangs.forEach((r, i) => r.forEach((b, k) => {
      const a = vus[i][k];
      for (let j = 0; j < 3; j++) {
        const n = b[b.length === 1 ? 0 : j], c = a[a.length === 1 ? 0 : j];
        votes[n].set(c, (votes[n].get(c) || 0) + 1);
      }
    }));
    const map = votes.map(v => [...v].sort((a, b) => b[1] - a[1])[0]?.[0]);
    let ok = 0;
    rangs.forEach((r, i) => r.forEach((b, k) => {
      const a = vus[i][k];
      if ([0, 1, 2].every(j => map[b[b.length === 1 ? 0 : j]] === a[a.length === 1 ? 0 : j])) ok++;
    }));
    if (!meilleur || ok > meilleur.ok) meilleur = { coin, asc, ok, map };
  }
  const couleurs = noms.map((n, i) => ({ name: n, hex: couleursDessin[meilleur.map[i]]?.hex || DEFAUTS[n] || '#888888' }));
  // Dessin réexprimé avec les indices de couleurs du texte.
  const versTexte = c => { const i = meilleur.map.indexOf(c); if (i >= 0) return i; couleurs.push({ ...couleursDessin[c] }); meilleur.map[couleurs.length - 1] = c; return couleurs.length - 1; };
  const grille = dessin.map(c => Array.isArray(c) ? [versTexte(c[0])] : { o: c.o, s: c.s.map(versTexte) });
  return { coin: meilleur.coin, asc: meilleur.asc, ok: meilleur.ok, total: W * H, couleurs, grille };
}
