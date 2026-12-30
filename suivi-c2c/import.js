// Lecture des fichiers importés (PDF, images) et calibrage.
import { lireTexte, hex, rgb, ecart, palettiser, concorder, couleursParDefaut, grilleDepuisTexte } from './core.js';

let pdfjs;
async function chargerPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('./pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.js', import.meta.url).href;
  }
  return pdfjs;
}

/** Rectangles remplis d'une page, dans le repère de la page (origine en haut à gauche). */
async function rectangles(page, OPS) {
  const vp = page.getViewport({ scale: 1 });
  const { fnArray, argsArray } = await page.getOperatorList();
  const mul = (m, n) => [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]];
  let ctm = vp.transform, couleur = '#000000', chemin = [];
  const pile = [], out = [];
  for (let i = 0; i < fnArray.length; i++) {
    const f = fnArray[i], a = argsArray[i];
    if (f === OPS.save) pile.push([ctm, couleur]);
    else if (f === OPS.restore) [ctm, couleur] = pile.pop() || [ctm, couleur];
    else if (f === OPS.transform) ctm = mul(ctm, a);
    else if (f === OPS.setFillRGBColor) couleur = typeof a[0] === 'string' ? a[0] : hex([a[0], a[1], a[2]]);
    else if (f === OPS.constructPath) {
      const [ops, v] = a; let k = 0;
      for (const op of ops) {
        if (op === OPS.rectangle) {
          const [x, y, w, h] = [v[k], v[k+1], v[k+2], v[k+3]]; k += 4;
          const p = [[x, y], [x + w, y + h]].map(([px, py]) => [ctm[0]*px+ctm[2]*py+ctm[4], ctm[1]*px+ctm[3]*py+ctm[5]]);
          chemin.push({ x: Math.min(p[0][0], p[1][0]), y: Math.min(p[0][1], p[1][1]), w: Math.abs(p[1][0]-p[0][0]), h: Math.abs(p[1][1]-p[0][1]) });
        } else k += op === OPS.curveTo ? 6 : (op === OPS.curveTo2 || op === OPS.curveTo3) ? 4 : op === OPS.closePath ? 0 : 2;
      }
    }
    else if (f === OPS.fill || f === OPS.eoFill || f === OPS.fillStroke || f === OPS.eoFillStroke) { for (const r of chemin) out.push({ ...r, c: couleur }); chemin = []; }
    else if (f === OPS.stroke || f === OPS.closeStroke || f === OPS.endPath) chemin = [];
  }
  return { rects: out, largeur: vp.width, hauteur: vp.height };
}

/** Reconstitue la grille à partir des rectangles vectoriels. */
function grilleVectorielle({ rects, largeur }) {
  const tailles = new Map();
  for (const r of rects) {
    if (Math.abs(r.w - r.h) > 0.3 || r.w < 2 || r.w > largeur / 3) continue;
    const k = Math.round(r.w * 10) / 10;
    tailles.set(k, (tailles.get(k) || 0) + 1);
  }
  const top = [...tailles].sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 4) return null;
  const c = top[0];
  const carres = rects.filter(r => Math.abs(r.w - c) < 0.3 && Math.abs(r.h - c) < 0.3);
  const x0 = Math.min(...carres.map(r => r.x)), y0 = Math.min(...carres.map(r => r.y));
  const W = Math.round((Math.max(...carres.map(r => r.x)) - x0) / c) + 1;
  const H = Math.round((Math.max(...carres.map(r => r.y)) - y0) / c) + 1;
  if (W * H > 250000) return null;
  const pleins = new Array(W * H), bandes = new Array(W * H);
  for (const r of rects) {
    const i = Math.floor((r.x + r.w / 2 - x0) / c), j = Math.floor((r.y + r.h / 2 - y0) / c);
    if (i < 0 || j < 0 || i >= W || j >= H || r.w > c + 0.3 || r.h > c + 0.3) continue;
    const n = j * W + i;
    if (r.w > c - 0.3 && r.h > c - 0.3) { pleins[n] = r.c; bandes[n] = null; }
    else if (r.w > c - 0.3 && Math.abs(r.h - c / 3) < c / 12) (bandes[n] ||= []).push({ o: 'h', p: r.y, c: r.c });
    else if (r.h > c - 0.3 && Math.abs(r.w - c / 3) < c / 12) (bandes[n] ||= []).push({ o: 'v', p: r.x, c: r.c });
  }
  const brute = [];
  for (let n = 0; n < W * H; n++) {
    const b = bandes[n];
    if (b && b.length === 3) { b.sort((a, z) => a.p - z.p); brute.push({ o: b[0].o, s: b.map(q => q.c) }); }
    else if (pleins[n]) brute.push([pleins[n]]);
    else return null;
  }
  return { W, H, ...palettiser(brute, 4) };
}

const toile = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });

export async function lireFichier(fichier) {
  const nom = fichier.name.replace(/\.[^.]+$/, '');
  if (fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name)) return lirePdf(fichier, nom);
  let bmp;
  try { bmp = await createImageBitmap(fichier); }
  catch { throw new Error('Ce format d’image n’est pas lisible par le navigateur. Convertis-la en PNG ou JPEG.'); }
  const k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
  const cv = toile(bmp.width * k, bmp.height * k), ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  return { nom, image: cv.toDataURL('image/png'), aCalibrer: true };
}

async function lirePdf(fichier, nom) {
  const lib = await chargerPdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
  let texte = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    texte += tc.items.map(it => it.str + (it.hasEOL ? '\n' : '')).join('') + '\n';
  }
  let txt = null, avis = '';
  try { txt = lireTexte(texte); } catch (e) { avis = e.message; }

  const page = await doc.getPage(1);
  let dessin = null;
  try { dessin = grilleVectorielle(await rectangles(page, lib.OPS)); } catch (e) { console.warn(e); }

  const v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(4, 2400 / Math.max(v1.width, v1.height)) });
  const cv = toile(vp.width, vp.height);
  await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  const image = cv.toDataURL('image/png');
  await doc.destroy();

  if (txt && dessin && txt.W === dessin.W && txt.H === dessin.H) {
    const r = concorder(dessin.grille, dessin.couleurs, txt);
    return { nom, image, avis, projet: { W: txt.W, H: txt.H, coin: r.coin, asc: r.asc, couleurs: r.couleurs, grille: r.grille, texte: txt.rangs, verif: { ok: r.ok, total: r.total } } };
  }
  if (txt) {
    const coin = 'BL', asc = true;
    return { nom, image, avis: 'Grille construite à partir du patron écrit. Vérifie le coin et le sens dans « Réglages ». Pour reprendre les couleurs de l’image, utilise « Calibrer sur l’image ».',
      projet: { W: txt.W, H: txt.H, coin, asc, couleurs: couleursParDefaut(txt.noms), grille: grilleDepuisTexte(txt.W, txt.H, coin, asc, txt.rangs), texte: txt.rangs, depuisTexte: true } };
  }
  if (dessin) return { nom, image, avis, projet: { W: dessin.W, H: dessin.H, coin: 'BL', asc: true, couleurs: dessin.couleurs, grille: dessin.grille } };
  return { nom, image, avis, aCalibrer: true };
}

export const charger = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });

/** Lit la grille d'une image à partir des 4 coins (HG, HD, BD, BG) en pixels de l'image. */
export async function echantillonner(src, coins, W, H, detecterMix) {
  const img = await charger(src);
  const cv = toile(img.width, img.height), ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const [a, b, c, d] = coins;
  const point = (u, v) => [0, 1].map(k => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v);
  const cote = Math.hypot(b[0] - a[0], b[1] - a[1]) / W;
  const ray = Math.max(0, Math.floor(cote * 0.05));
  const lire = (i, j, fx, fy) => {
    const [x, y] = point((i + fx) / W, (j + fy) / H), canaux = [[], [], []];
    for (let dy = -ray; dy <= ray; dy++) for (let dx = -ray; dx <= ray; dx++) {
      const px = Math.min(cv.width - 1, Math.max(0, Math.round(x + dx))), py = Math.min(cv.height - 1, Math.max(0, Math.round(y + dy)));
      for (let k = 0; k < 3; k++) canaux[k].push(data[(py * cv.width + px) * 4 + k]);
    }
    return canaux.map(l => l.sort((p, q) => p - q)[l.length >> 1]);
  };
  const pareil = (p, q) => ecart(p, q) < 38;
  const brute = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const L = (x, y) => lire(i, j, x, y);
    const m = L(.5, .5);
    let cell = null;
    if (detecterMix && cote >= 12) {
      const h = [L(.72, .17), m, L(.28, .83)], v = [L(.17, .72), m, L(.83, .28)];
      if (pareil(L(.1, .5), m) && pareil(L(.9, .5), m) && !(pareil(h[0], m) && pareil(h[2], m))) cell = { o: 'h', s: h.map(hex) };
      else if (pareil(L(.5, .1), m) && pareil(L(.5, .9), m) && !(pareil(v[0], m) && pareil(v[2], m))) cell = { o: 'v', s: v.map(hex) };
    }
    if (!cell) {
      // Médiane de plusieurs points, en évitant les coins où se trouvent les chiffres.
      const pts = [m, L(.72, .25), L(.28, .75), L(.5, .3), L(.5, .7), L(.3, .5), L(.7, .5)];
      cell = [hex([0, 1, 2].map(k => pts.map(p => p[k]).sort((p, q) => p - q)[3]))];
    }
    brute.push(cell);
  }
  return palettiser(brute, 30);
}
