/* Margem Ax: ligação ao InDesign. Lê, planeia sem mexer no documento, aplica num só passo e confirma o resultado. */
const idm = require("indesign");
const R = require("./regras.js");
const { app, Justification, MeasurementUnits, UserInteractionLevels, ScriptLanguage, UndoModes, SaveOptions, BalanceLinesStyle } = idm;

const ETIQ = "margem-ax", DE_FORA = "a caixa está bloqueada";
const PROPS = ["hyphenation", "hyphenateAfterFirst", "hyphenateBeforeLast", "hyphenateWordsLongerThan", "hyphenateLadderLimit", "hyphenationZone", "hyphenateCapitalizedWords", "hyphenateLastWord", "composer", "balanceRaggedLines"];
const lista = v => v === undefined || v === null ? [] : Array.isArray(v) ? v : [v];
const pausa = () => new Promise(r => setTimeout(r, 0));
class Aviso extends Error {}

/* pontos em vez de milímetros, sem janelas de aviso; repõe sempre tudo */
async function comPontos(f) {
  const sp = app.scriptPreferences, u = sp.measurementUnit, n = sp.userInteractionLevel;
  sp.measurementUnit = MeasurementUnits.POINTS; sp.userInteractionLevel = UserInteractionLevels.NEVER_INTERACT;
  try { return await f(); } finally { sp.measurementUnit = u; sp.userInteractionLevel = n; }
}
let nomeComp = null;
function compositor() {
  if (nomeComp) return nomeComp;
  try { nomeComp = app.doScript('app.translateKeyString("$ID/HL Single")', ScriptLanguage.JAVASCRIPT); } catch (e) { }
  return nomeComp = nomeComp && nomeComp.charAt(0) !== "$" ? nomeComp : "Adobe Single-line Composer";
}

/* ---------- que parágrafos ---------- */
const presa = h => { try { return lista(h.textContainers).some(c => { try { return c.locked === true || c.itemLayer && c.itemLayer.locked === true; } catch (e) { return false; } }); } catch (e) { return false; } };
const naMestra = h => { try { const g = lista(h.textContainers)[0].parentPage; return !!(g && g.parent && g.parent.constructorName === "MasterSpread"); } catch (e) { return false; } };
/* onde: selecao, texto, estilo (com o id do estilo) ou documento */
function alvo(onde, estilo) {
  if (!app.documents.length) throw new Aviso("Abre um documento.");
  const por = new Map(), fora = {};
  if (onde === "documento" || onde === "estilo") {
    const H = app.activeDocument.stories; if (onde === "estilo" && !estilo) throw new Aviso("Escolhe um estilo de parágrafo.");
    for (let i = 0; i < H.length; i++) {
      const h = H.item(i); if (!lista(h.textContainers).length || naMestra(h)) continue;
      const ap = onde === "estilo" ? lista(h.paragraphs.everyItem().appliedParagraphStyle).map(x => x.id) : null, n = lista(h.paragraphs.everyItem().index).length, q = [];
      for (let k = 0; k < n; k++) if (!ap || ap[k] === estilo) q.push(k); if (q.length) por.set(h.id, { hist: h, quais: new Set(q) });
    }
    if (!por.size) throw new Aviso(onde === "estilo" ? "Nenhum parágrafo usa esse estilo." : "Este documento não tem texto.");
  } else {
    const sel = lista(app.selection); if (!sel.length) throw new Aviso("Põe o cursor num texto ou seleciona uma caixa.");
    for (const s of sel) {
      let hist = null, idx = null;
      if (s.constructorName === "Cell" || s.constructorName === "Table" || s.parent && s.parent.constructorName === "Cell") throw new Aviso("O texto dentro de tabelas fica de fora.");
      if (s.parent && s.parent.constructorName === "Footnote") throw new Aviso("As notas de rodapé ficam de fora.");
      try { hist = s.parentStory; if (hist && hist.isValid) idx = lista(s.paragraphs.everyItem().index); } catch (e) { hist = null; }
      if (!hist || !hist.isValid) continue;
      const g = por.get(hist.id) || { hist, quais: new Set() }; por.set(hist.id, g);
      const ini = lista(hist.paragraphs.everyItem().index);
      if (onde === "texto") ini.forEach((_, i) => g.quais.add(i));
      else idx.forEach(x => { let k = -1; for (let i = 0; i < ini.length && ini[i] <= x; i++) k = i; if (k >= 0) g.quais.add(k); });
    }
  }
  const grupos = []; por.forEach(g => { if (!g.quais.size) return; if (presa(g.hist)) fora[DE_FORA] = (fora[DE_FORA] || 0) + g.quais.size; else grupos.push({ hist: g.hist, quais: [...g.quais].sort((a, b) => a - b) }); });
  if (!grupos.length) throw new Aviso(fora[DE_FORA] ? "A caixa ou a camada está bloqueada." : "Põe o cursor num texto ou seleciona uma caixa.");
  grupos.fora = fora; return grupos;
}
function estilos() {
  if (!app.documents.length) return []; const r = [];
  lista(app.activeDocument.allParagraphStyles).forEach((e, i) => { if (!i) return; let n = e.name; try { for (let g = e.parent; g && g.constructorName === "ParagraphStyleGroup"; g = g.parent) n = g.name + " / " + n; } catch (x) { } r.push({ id: e.id, nome: n }); });
  return r;
}

/* ---------- registo do que foi feito, guardado no documento ---------- */
const lerRegisto = h => { try { return JSON.parse(h.extractLabel(ETIQ) || "{}").p || []; } catch (e) { return []; } };
const gravarRegisto = (h, p) => h.insertLabel(ETIQ, p.length ? JSON.stringify({ v: 1, p }) : "");
const textos = h => lista(h.paragraphs.everyItem().contents).map(t => String(t).replace(/\r$/, ""));
const txt = v => typeof v === "object" && v !== null ? String(v) : v;
const lerProps = P => PROPS.map(k => txt(P[k]));
/* definições de todos os parágrafos de uma vez: [parágrafo][definição] */
function propsDe(h) { const c = PROPS.map(k => lista(h.paragraphs.everyItem()[k])); return c[0].map((_, i) => c.map(l => txt(l[i]))); }
/* pares [parágrafo, valores]: escreve por grupos de parágrafos seguidos que levam o mesmo valor, e só onde muda */
function porProps(h, pares) {
  if (!pares.length) return; const agora = propsDe(h); pares = pares.slice().sort((a, b) => a[0] - b[0]);
  PROPS.forEach((k, q) => {
    const fecha = (a, b, v) => { let x = v; if (k === "balanceRaggedLines") { const e = Object.keys(EQUIL).find(n => String(EQUIL[n]) === v); if (!e) return; x = EQUIL[e]; } h.paragraphs.itemByRange(a, b)[k] = x; };
    let g = null; for (const [i, vs] of pares) { if (agora[i][q] === vs[q]) continue; if (g && g[1] === i - 1 && g[2] === vs[q]) g[1] = i; else { if (g) fecha(...g); g = [i, i, vs[q]]; } } if (g) fecha(...g);
  });
}
const EQUIL = {}; ["NO_BALANCING", "FULLY_BALANCED", "VEE_SHAPE", "PYRAMID_SHAPE"].forEach(n => { try { if (BalanceLinesStyle[n]) EQUIL[n] = BalanceLinesStyle[n]; } catch (e) { } });
const propsNossas = (partir, nomes) => [partir, 2, 2, 3, 0, 0, nomes === false, true, compositor(), String(EQUIL.NO_BALANCING)];

/* ---------- ler um parágrafo ---------- */
const portugues = n => /portug/i.test(n) && !/bra[sz]il/i.test(n);
function triagem(t, just, lingua, tudo) {
  if (t.trim().length < 2) return "vazio";
  if (/[\t\u0007\u0008\u0016\u0018\u0019\uFFFC]/.test(t)) return "tabulador, tabela ou objeto ancorado";
  if (!tudo && just !== String(Justification.LEFT_ALIGN)) return "não está alinhado à esquerda";
  return portugues(lingua) ? "" : "a língua não é português de Portugal";
}
/* Lê um texto inteiro de uma vez. Cada objeto de texto que se pede ao InDesign torna os seguintes mais lentos:
   num livro, ler parágrafo a parágrafo demora minutos. Com um só parágrafo, lê apenas esse */
class Leitor {
  constructor(h, i0) {
    const um = i0 !== undefined, z = um ? h.paragraphs.item(i0) : h, A = um ? z : h.paragraphs.everyItem(); this.h = h; this.z = z; this.um = um; this.i0 = um ? i0 : 0; this.c = {};
    this.ler = k => this.c[k] || (this.c[k] = lista(A[k])); this.ini = this.ler("index");
  }
  v(k, i) { return this.ler(k)[i - this.i0]; }
  a(i) { return this.ini[i - this.i0]; }
  lingua(i) { const L = this.v("appliedLanguage", i); try { return String(L.name); } catch (e) { return ""; } }
  fatias() { if (!this.r) { const T = this.z.textStyleRanges.everyItem(); this.r = { ix: lista(T.index), nb: lista(T.noBreak), tk: lista(T.tracking), pt: lista(T.pointSize) }; } return this.r; }
  /* por cada letra: "sem quebra", tracking e corpo */
  letras(i, n) {
    const r = this.fatias(), b = this.a(i), preso = new Array(n).fill(false), trk = new Array(n).fill(0), corpo = new Array(n).fill(0); let lo = 0, hi = r.ix.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.ix[m] <= b) lo = m; else hi = m - 1; }
    for (let k = lo; k < r.ix.length && r.ix[k] < b + n; k++) for (let q = Math.max(0, r.ix[k] - b), e = Math.min(n, k + 1 < r.ix.length ? r.ix[k + 1] - b : n); q < e; q++) { preso[q] = r.nb[k] === true; trk[q] = r.tk[k] || 0; corpo[q] = r.pt[k]; }
    return { preso, trk, corpo };
  }
  /* início e fim de cada letra na linha. Se houver texto escondido, a leitura de tudo falha e passa a ser por parágrafo */
  medidas(i, n) {
    if (this.X === undefined) { this.X = null; try { const C = this.z.characters.everyItem(), X = lista(C.horizontalOffset), E = lista(C.endHorizontalOffset), I = lista(C.index); this.pos = I[I.length - 1] - I[0] === I.length - 1 ? x => x - I[0] : (m => x => m.get(x))(new Map(I.map((x, k) => [x, k]))); this.X = X; this.E = E; } catch (e) { } }
    if (this.X) { const p = this.pos(this.a(i)); return p === undefined ? null : { X: this.X.slice(p, p + n + 1), E: this.E.slice(p, p + n + 1) }; }
    if (this.um) return null; try { const C = this.h.paragraphs.item(i).characters.everyItem(); return { X: lista(C.horizontalOffset), E: lista(C.endHorizontalOffset) }; } catch (e) { return null; }
  }
  /* onde começam as linhas de um parágrafo, a contar do princípio dele */
  linhas(i) {
    if (!this.l) { try { this.l = lista(this.z.lines.everyItem().index); } catch (e) { this.l = []; } }
    const b = this.a(i), f = this.um ? Infinity : i + 1 < this.ini.length ? this.a(i + 1) : Infinity, r = []; let lo = 0, hi = this.l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.l[m] < b) lo = m + 1; else hi = m; }
    for (; lo < this.l.length && this.l[lo] < f; lo++) r.push(this.l[lo] - b); return r.length ? r : [0];
  }
  /* larguras das colunas por onde o parágrafo passa. null: texto num traçado */
  colunas(i, n) {
    if (!this.k) { this.k = []; lista(this.um ? this.z.parentTextFrames : this.h.textContainers).forEach(c => { let a = null, w = null; try { a = this.um ? -1 : c.characters.item(0).index; } catch (e) { return; } if (typeof a !== "number") return; try { w = c.textFramePreferences.textColumnFixedWidth; } catch (e) { } this.k.push([a, w]); }); }
    const b = this.a(i); return this.k.filter(([a], q) => this.um || a < b + n && (q + 1 >= this.k.length || this.k[q + 1][0] > b)).map(x => x[1]);
  }
}
/* o que é nosso num parágrafo, nas posições de hoje: ligações, tracking e quebras Shift + Enter */
function nosso(e, dt, trk) {
  if (!e) return { r: [], e: [], q: [] }; const g = e.g, pos = x => R.transpoe(g.t, dt, [x])[0], esp = [];
  (g.e || []).forEach(([a, b, o, v]) => { const x = pos([a, b]); if (!x) return; let s = -1; for (let i = x[0]; i <= x[1] + 1; i++) { const c = i <= x[1] && trk[i] === v; if (c && s < 0) s = i; if (!c && s >= 0) { esp.push([s, i - 1, o, v]); s = -1; } } });
  return { r: R.transpoe(g.t, dt, g.r), e: esp, q: [...new Set((g.q || []).map(x => pos([x, x])).filter(x => x && x[0] === x[1] && dt.charAt(x[0]) === "\n").map(x => x[0]))].sort((a, b) => a - b) };
}
/* tradução entre o texto do documento e o texto sem as nossas quebras. q: posições delas no documento */
const semQ = (dt, q) => { let r = "", a = 0; q.forEach(x => { r += dt.slice(a, x); a = x + 1; }); return r + dt.slice(a); };
const paraLimpo = (i, q) => { let n = 0; while (n < q.length && q[n] < i) n++; return i - n; };
const paraDoc = (i, q) => { for (const x of q) if (x <= i) i++; else break; return i; };

/* texto novo escrito encostado a uma ligação nossa herda-a por inteiro: não foi posto por ninguém */
const herdado = (regs, t, preso) => regs.length > 0 && / \S/.test(t.trim()) && preso.every(Boolean);
/* larguras das letras e da coluna, em pontos. null se o texto não couber na caixa */
function medidas(L, i, t, nossos, corpo) {
  const cx = L.colunas(i, t.length); if (!cx.length) return null; if (cx.some(w => typeof w !== "number")) return { fora: "texto num traçado" };
  const xe = L.medidas(i, t.length); if (!xe) return null; const { X, E } = xe;
  if (X.length < t.length || X.some(v => typeof v !== "number")) return null;
  const li = L.linhas(i), fim = new Set(li.map(v => v - 1)), larg = [];
  for (let i = 0; i < t.length; i++) larg.push(i + 1 < X.length && !fim.has(i) && i + 1 < t.length ? X[i + 1] - X[i] : E[i] - X[i]);
  /* desconta a variação que já lá pusemos. A última letra de cada linha não a leva */
  const ult = new Set(); li.concat(t.length).forEach(f => { let k = f - 1; while (k > 0 && /[ \n]/.test(t.charAt(k))) k--; ult.add(k); });
  (nossos || []).forEach(([a, b, x, v]) => { for (let k = a; k <= b; k++) if (!ult.has(k)) larg[k] -= (v - x) / 1000 * corpo[k]; });
  const es = []; for (let i = 0; i < t.length; i++) if (t.charAt(i) === " " && !fim.has(i)) es.push(larg[i]);
  es.sort((x, y) => x - y); const me = es[es.length >> 1] || L.v("pointSize", i) * .25;
  for (let i = 0; i < t.length; i++) { if (t.charAt(i) === " " && fim.has(i)) larg[i] = me; if (t.charAt(i) === "\n") larg[i] = 0; }
  const certa = !(L.v("dropCapCharacters", i) > 0 && L.v("dropCapLines", i) > 1) && larg.every(v => v > -2 && v < 2000) && cx.every(w => Math.abs(w - cx[0]) <= .1);
  const W = Math.min(...cx) - L.v("leftIndent", i) - L.v("rightIndent", i);
  return { larg, W, W1: W - L.v("firstLineIndent", i), li, certa };
}

/* ---------- sílabas: pergunta-se ao próprio InDesign, num documento oculto ---------- */
const cache = new Map(), hifens = new Map();
class Prova {
  constructor() { this.d = null; }
  caixa() {
    if (!this.d) { this.d = app.documents.add(false); this.d.documentPreferences.facingPages = false; this.d.documentPreferences.pageHeight = 8000; this.f = this.d.pages.item(0).textFrames.add({ geometricBounds: [0, 0, 7900, 300] }); }
    return this.f;
  }
  fecha() { if (this.d) { try { this.d.close(SaveOptions.NO); } catch (e) { } this.d = null; } }
  hifen(F, estilo, corpo) {
    const k = (F && F.name || F) + "|" + estilo + "|" + corpo;
    if (!hifens.has(k)) {
      let w = corpo * .33;
      try { const f = this.caixa(); f.contents = "a-a"; const p = f.paragraphs.item(0); p.appliedFont = F; try { p.fontStyle = estilo; } catch (e) { } p.pointSize = corpo; p.hyphenation = false; const X = lista(p.characters.everyItem().horizontalOffset); if (X[2] > X[1]) w = X[2] - X[1]; } catch (e) { }
      hifens.set(k, w);
    }
    return hifens.get(k);
  }
  async silabas(lingua, ps, anda) {
    if (!cache.has(lingua.name)) cache.set(lingua.name, new Map());
    const M = cache.get(lingua.name), novas = [...ps].filter(w => !M.has(w)).sort((a, b) => a.length - b.length);
    for (let z = 0; z < novas.length; z += 50) {
      const g = novas.slice(z, z + 50); this.caixa(); let pts = null;
      try { pts = app.doScript(guiaoSilabas(this.d.id, lingua.id, g), ScriptLanguage.JAVASCRIPT); } catch (e) { }
      pts = String(pts || "").split("|"); if (pts.length !== g.length) throw new Error("Não consegui ler as sílabas no InDesign.");
      pts = pts.map(v => new Set(v ? v.split(",").map(Number) : []));
      if (anda) anda((z + g.length) / novas.length); await pausa();
      /* se a linha acabasse no próprio hífen, ele não se repetia: nesse caso a palavra fica inteira */
      g.forEach((w, i) => { const a = [...pts[i]].sort((x, y) => x - y); M.set(w, a.some(n => w.charAt(n - 1) === "-") ? null : a); });
    }
    return M;
  }
}
/* Corre no motor clássico do InDesign, dez vezes mais rápido do que aqui com um livro aberto.
   Letras muito espaçadas ficam quase todas com a mesma largura: bastam tantos passos como letras. Devolve "2,5|3|..." */
const literal = v => JSON.stringify(v).replace(/[^\x20-\x7e]/g, c => "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4));
function guiaoSilabas(doc, lingua, ps) {
  return `(function () { var W = ${literal(ps)}, sp = app.scriptPreferences, u = sp.measurementUnit, r = [], i, k; sp.measurementUnit = MeasurementUnits.POINTS;
    try { var d = app.documents.itemByID(${doc}), f = d.pages[0].textFrames.add({ geometricBounds: [0, 0, 7900, 600] }); f.contents = "i " + W.join("\\ri ");
      var S = f.parentStory, A = S.paragraphs.everyItem(), P = { pointSize: 2, leading: 6, tracking: 5000, justification: Justification.LEFT_ALIGN, leftIndent: 0, composer: ${literal(compositor())}, hyphenation: true, hyphenateAfterFirst: 2, hyphenateBeforeLast: 2, hyphenateWordsLongerThan: 3, hyphenateLadderLimit: 0, hyphenationZone: 0, hyphenateCapitalizedWords: true, hyphenateLastWord: true, balanceRaggedLines: BalanceLinesStyle.NO_BALANCING };
      A.appliedLanguage = app.languagesWithVendors.itemByID(${lingua}); for (k in P) A[k] = P[k];
      var m = 0; for (i = 0; i < W.length; i++) { r.push({}); if (W[i].length > m) m = W[i].length; }
      for (var x = 20; x < Math.min(590, (m + 3) * 12.2); x += 10) { A.firstLineIndent = 600 - x; S.recompose(); var T = S.lines.everyItem().contents, q = 0; if (!(T instanceof Array)) T = [T];
        var V = []; for (i = 0; i < T.length; i++) if (/^i /.test(T[i])) V.push(T[i]); if (V.length !== W.length) continue;
        for (i = 0; i < V.length; i++) { q = V[i].replace(/\\r$/, "").length - 2; if (q > 0 && q < W[i].length) r[i][q] = 1; } }
      f.remove();
    } finally { sp.measurementUnit = u; }
    var o = []; for (i = 0; i < r.length; i++) { var l = []; for (k in r[i]) l.push(k); o.push(l.join(",")); } return o.join("|"); })()`;
}

/* ---------- planear: não altera nada no documento ---------- */
const soma1 = (o, k, n) => { o[k] = (o[k] || 0) + (n || 1); };
async function planeia(grupos, def, anda, parar) {
  const o = R.completa(def), prova = new Prova(), planos = [], salta = { ...(grupos.fora || {}) }; let feito = 0;
  try {
    const fila = [], porLing = new Map();
    for (const g of grupos) {
      const um = g.quais.length === 1, L0 = g.L = new Leitor(g.hist, um ? g.quais[0] : undefined); g.ts = textos(g.hist); g.regs = lerRegisto(g.hist); g.par = R.emparelha(g.regs, g.ts);
      for (const i of g.quais) {
        const dt = g.ts[i], lg = L0.lingua(i), m = triagem(dt, String(L0.v("justification", i)), lg);
        if (m) { if (m !== "vazio") soma1(salta, m); continue; }
        if (!porLing.has(lg)) porLing.set(lg, { L: L0.v("appliedLanguage", i), ps: new Set() });
        const est = L0.letras(i, dt.length), e = g.par.get(i), n = nosso(e, dt, est.trk), t = semQ(dt, n.q);
        /* quem desligou a hifenização no estilo (títulos, citações) não quer palavras partidas ali */
        const op = o.partir && !(e ? e.g.k[0] : L0.v("hyphenation", i)) ? { ...o, partir: false } : o;
        if (op.partir) t.split(/[ \n\u00A0\u202F\u2007]/).forEach(w => { const h = R.hifenizavel(w, o.nomes); if (h) porLing.get(lg).ps.add(h.t); });
        fila.push({ g, i, dt, t, n, est, op, L: lg });
        if (fila.length % 20 === 0) { await pausa(); if (parar && parar()) return null; }
      }
      await pausa(); if (parar && parar()) return null;
    }
    const mapas = new Map();
    for (const [n, x] of porLing) { mapas.set(n, o.partir ? await prova.silabas(x.L, x.ps, v => anda && anda("A ver as sílabas", v)) : new Map()); if (parar && parar()) return null; }
    for (const q of fila) {
      const { g, i, dt, t, n, est, op } = q, L = g.L, pt = L.v("pointSize", i), e = g.par.get(i);
      if (!e && herdado(g.regs, dt, est.preso)) n.r.push([0, i + 1 < g.ts.length ? dt.length : dt.length - 1]);
      const pd = est.preso.slice(), td = est.trk.slice(); n.r.forEach(([a, b]) => { for (let k = a; k <= b && k < dt.length; k++) pd[k] = false; }); n.e.forEach(([a, b, x]) => { for (let k = a; k <= b; k++) td[k] = x; });
      let corpo = est.corpo; const md = medidas(L, i, dt, n.e, corpo);
      if (!md || md.fora) soma1(salta, md ? md.fora : "não cabe na caixa");
      else {
        const tira = v => v && v.filter((_, k) => !n.q.includes(k)).slice(0, t.length), preso = tira(pd), trk = tira(td); md.larg = tira(md.larg); corpo = tira(corpo); md.li = md.li.map(x => paraLimpo(x, n.q));
        const s = R.calcula({ texto: t, larg: md.larg, corpo, W: md.W, W1: md.W1, hifW: op.partir ? prova.hifen(L.v("appliedFont", i), L.v("fontStyle", i), pt) : pt * .33, preso }, { ...op, silabas: mapas.get(q.L) });
        if (!s) soma1(salta, "há palavras mais largas do que a coluna");
        else planos.push({ hist: g.hist, i, t, dt, preso, trk, n, k: e ? e.g.k : null, g1: g.quais.length === 1, md, s, o: op });
      }
      feito++; if (anda) anda("A calcular as linhas", feito / fila.length); if (feito % 4 === 0) { await pausa(); if (parar && parar()) return null; }
    }
  } finally { prova.fecha(); }
  return { grupos, planos, salta };
}

/* intervalos que ainda não estavam presos por quem fez o documento */
function livres(rs, preso) {
  const r = []; rs.forEach(([a, b]) => { let s = -1; for (let i = a; i <= b + 1; i++) { const v = i <= b && !preso[i]; if (v && s < 0) s = i; if (!v && s >= 0) { r.push([s, i - 1]); s = -1; } } }); return r;
}
const marca = (P, rs, v) => rs.forEach(([a, b]) => { P.characters.itemByRange(a, b).noBreak = v; });
/* quantas letras leva a última linha visível: se levar mais do que devia, o InDesign engoliu linhas */
const ultima = P => { try { return P.lines.item(-1).characters.length; } catch (e) { return 0; } };
const inicios = P => { try { const b = P.index; return lista(P.lines.everyItem().index).map(v => v - b); } catch (e) { return [0]; } };
/* tira tudo o que é nosso, do fim para o princípio */
function limpa(P, n) {
  marca(P, n.r, false); n.e.forEach(([a, b, o]) => { P.characters.itemByRange(a, b).tracking = o; });
  for (let k = n.q.length - 1; k >= 0; k--) P.characters.item(n.q[k]).remove();
}
/* espaços e letras de cada linha: [de, até, tracking que tinha, tracking novo] */
function espacos(p) {
  const r = []; p.s.linhas.forEach(l => { if (!l.e && !l.l) return; let b = l.b; for (let i = l.a; i <= b; i++) { const d = (/[ \u00A0]/.test(p.t.charAt(i)) ? l.e : l.l) || 0; if (!d) continue; const o = p.trk[i], u = r[r.length - 1]; if (u && u[1] === i - 1 && u[2] === o && u[3] === o + d) u[1] = i; else r.push([i, i, o, o + d]); } }); return r;
}
/* só as ligações do português, sem equilíbrio */
function soLigacoes(P, p) { limpa(P, p.f); p.f = { r: livres(p.s.base, p.preso), e: [], q: [] }; marca(P, p.f.r, true); p.soBase = true; }

/* ---------- aplicar: um só passo de anular ---------- */
function aplica(pl) {
  for (const g of pl.grupos) if (!g.hist.isValid || textos(g.hist).join("\r") !== g.ts.join("\r")) throw new Aviso("O texto mudou a meio. Arruma outra vez.");
  const res = { feitos: 0, simples: 0, linhas: 0, rever: [], excedente: false, salta: pl.salta }, par = p => p.hist.paragraphs.item(p.i);
  app.doScript(() => {
    for (const g of pl.grupos) {
      const ps = pl.planos.filter(p => p.hist === g.hist); if (!ps.length) continue;
      if (ps.some(p => !p.k)) { const v = propsDe(g.hist); ps.forEach(p => { p.k = p.k || v[p.i]; }); }
      ps.forEach(p => limpa(par(p), p.n));
      porProps(g.hist, ps.map(p => [p.i, propsNossas(p.o.partir, p.o.nomes)]));
      for (const p of ps) {
        const P = par(p); p.f = { r: [], e: [], q: [] }; if (!p.md.certa) { soLigacoes(P, p); continue; }
        if (p.o.fixar === "final") {
          const c = p.s.linhas.slice(0, -1).filter(l => !l.h && p.t.charAt(l.prox - 1) !== "\n").map(l => l.prox);
          for (let k = c.length - 1; k >= 0; k--) P.insertionPoints.item(c[k]).contents = "\n"; p.f.q = c.map((x, k) => x + k);
        }
        const d = i => paraDoc(i, p.f.q);
        p.f.r = livres(p.s.presos, p.preso).map(([a, b]) => [d(a), d(b)]); marca(P, p.f.r, true);
        p.f.e = espacos(p).map(([a, b, x, v]) => [d(a), d(b), x, v]); p.f.e.forEach(([a, b, x, v]) => { P.characters.itemByRange(a, b).tracking = v; });
      }
      g.hist.recompose();
    }
    let vistas = new Map(); const linhasDe = p => { if (!vistas.has(p.hist)) vistas.set(p.hist, new Leitor(p.hist, p.g1 ? p.i : undefined)); return vistas.get(p.hist).linhas(p.i); };
    /* confirma; se o InDesign partiu noutro sítio, ficam só as ligações do português */
    for (const p of pl.planos) if (!p.soBase) {
      const P = par(p), l = linhasDe(p).map(x => paraLimpo(x, p.f.q)), c = p.s.linhas.map(x => x.a);
      if (l.some((v, k) => v !== c[k]) || l.length !== c.length && !(p.hist.overflows && l.length < c.length && l.length && ultima(P) <= c[l.length] - c[l.length - 1] + 2)) { p.lidas = l; soLigacoes(P, p); }
    }
    pl.grupos.forEach(g => g.hist.recompose()); vistas = new Map();
    /* última rede: nenhuma linha pode levar mais texto do que a coluna. Se acontecer, o parágrafo fica sem ligações e vai para rever */
    for (const p of pl.planos) if (p.soBase) {
      const P = par(p), l = linhasDe(p), cabe = l.every((a, k) => { let v = 0; for (let i = a, e = k + 1 < l.length ? l[k + 1] : k ? 0 : p.t.length; i < e && i < p.t.length; i++) if (i < e - 1 || p.t.charAt(i) !== " ") v += p.md.larg[i]; return v <= p.md.W * 1.03 + 1; });
      if (!cabe) { limpa(P, p.f); p.f = { r: [], e: [], q: [] }; p.solto = true; }
    }
    pl.grupos.forEach(g => g.hist.recompose()); vistas = new Map();
    for (const p of pl.planos) {
      const P = par(p), q = p.f.q, l = linhasDe(p).map(x => paraLimpo(x, q)); p.fim = l; res.feitos++; res.linhas += l.length - p.md.li.length; if (p.soBase) res.simples++;
      p.novo = q.length || p.n.q.length ? String(P.contents).replace(/\r$/, "") : p.dt;
      R.verifica(p.t, l, p.o).forEach(f => res.rever.push({ hist: p.hist, i: p.i, t: p.novo, a: paraDoc(l[f.linha], q), b: paraDoc(f.pos, q), motivo: f.motivo }));
    }
    for (const g of pl.grupos) {
      const novos = new Map(pl.planos.filter(p => p.hist === g.hist).map(p => [p.i, { t: p.novo, r: p.f.r, k: p.k, ...(p.f.e.length ? { e: p.f.e } : {}), ...(p.f.q.length ? { q: p.f.q } : {}) }]));
      const todos = []; g.ts.forEach((t, i) => { if (novos.has(i)) todos.push(novos.get(i)); else if (g.par.has(i)) todos.push(g.par.get(i).g); });
      gravarRegisto(g.hist, todos); if (g.hist.overflows) res.excedente = true;
    }
  }, ScriptLanguage.UXPSCRIPT, [], UndoModes.ENTIRE_SCRIPT, "Arrumar margem");
  return res;
}

/* ---------- repor ---------- */
function repoe(grupos) {
  const res = { feitos: 0, editados: 0, sem: 0, salta: { ...(grupos.fora || {}) } };
  app.doScript(() => {
    for (const g of grupos) {
      const regs = lerRegisto(g.hist); if (!regs.length) continue;
      const ts = textos(g.hist), par = R.emparelha(regs, ts), q = new Set(g.quais), ficam = [], volta = [], L = new Leitor(g.hist, g.quais.length === 1 ? g.quais[0] : undefined), ests = new Map(); g.quais.forEach(i => { if (ts[i] && ts[i].trim()) ests.set(i, L.letras(i, ts[i].length)); });
      ts.forEach((t, i) => {
        const e = par.get(i); if (e && !q.has(i)) { ficam.push(e.g); return; } if (!q.has(i) || !t.trim()) return;
        const P = g.hist.paragraphs.item(i), est = ests.get(i);
        if (!e) { if (herdado(regs, t, est.preso)) marca(P, [[0, Math.min(t.length, P.characters.length - 1)]], false); res.sem++; return; }
        limpa(P, nosso(e, t, est.trk)); volta.push([i, e.g.k]); res.feitos++; if (!e.igual) res.editados++;
      });
      porProps(g.hist, volta); gravarRegisto(g.hist, ficam); g.hist.recompose();
    }
  }, ScriptLanguage.UXPSCRIPT, [], UndoModes.ENTIRE_SCRIPT, "Repor margem");
  return res;
}

/* medidas de leitura por estilo: só parágrafos com quatro linhas ou mais, sem contar a primeira nem a última */
function juntaLeitura(L, Z, i, t, l) {
  if (l.length < 4) return; const P = new Proxy({}, { get: (_, k) => Z.v(k, i) }); let nome = ""; try { nome = P.appliedParagraphStyle.name; } catch (e) { }
  const corpo = P.pointSize, e = P.leading, entre = typeof e === "number" ? e : corpo * P.autoLeading / 100, just = !/LEFT_ALIGN|RIGHT_ALIGN|CENTER_ALIGN|SPINE/.test(String(P.justification)) && String(P.justification) !== String(Justification.LEFT_ALIGN) && ![Justification.CENTER_ALIGN, Justification.RIGHT_ALIGN, Justification.TO_BINDING_SIDE, Justification.AWAY_FROM_BINDING_SIDE].some(v => String(v) === String(P.justification));
  const k = [nome, corpo, entre, just].join("|"); if (!L.has(k)) L.set(k, { nome, corpo, entre, c: [], w: [], just: just ? { pal: [P.minimumWordSpacing, P.desiredWordSpacing, P.maximumWordSpacing], let: [P.minimumLetterSpacing, P.desiredLetterSpacing, P.maximumLetterSpacing], gli: [P.minimumGlyphScaling, P.desiredGlyphScaling, P.maximumGlyphScaling], hif: P.hyphenation, seguidos: P.hyphenateLadderLimit, linhaALinha: P.composer === compositor() } : null });
  const g = L.get(k); for (let i = 1; i < l.length - 1; i++) { const x = t.slice(l[i], l[i + 1]).trim(); if (!x || t.charAt(l[i + 1] - 1) === "\n") continue; g.c.push(x.length); g.w.push(x.split(/[ \u00A0]+/).length); }
}
const meio = v => v.sort((a, b) => a - b)[v.length >> 1];
const fechaLeitura = L => [...L.values()].filter(g => g.c.length > 1).sort((a, b) => b.c.length - a.c.length).map(g => { const linhas = g.c.length, x = { nome: g.nome, corpo: g.corpo, entre: g.entre, just: g.just, linhas, letras: meio(g.c), palavras: meio(g.w) }; x.avisos = R.leitura(x); return x; });

/* ---------- só verificar: não altera nada, serve para qualquer alinhamento ---------- */
async function verificaTudo(grupos, def, anda, parar) {
  const o = R.completa(def), L = new Map(), res = { vistos: 0, rever: [], salta: { ...(grupos.fora || {}) } }; let n = 0, total = 0; grupos.forEach(g => total += g.quais.length);
  for (const g of grupos) {
    const ts = textos(g.hist), par = R.emparelha(lerRegisto(g.hist), ts), Z = new Leitor(g.hist, g.quais.length === 1 ? g.quais[0] : undefined);
    for (const i of g.quais) {
      const dt = ts[i], m = triagem(dt, "", Z.lingua(i), true); n++;
      if (m) { if (m !== "vazio") soma1(res.salta, m); }
      else {
        const e = par.get(i), q = e && e.g.q ? nosso(e, dt, []).q : [], l = Z.linhas(i).map(x => paraLimpo(x, q)); res.vistos++; juntaLeitura(L, Z, i, semQ(dt, q), l);
        R.examina(semQ(dt, q), l, o).forEach(f => res.rever.push({ hist: g.hist, i, t: dt, a: paraDoc(l[f.linha], q), b: paraDoc(f.pos, q), motivo: f.motivo }));
      }
      if (n % 25 === 0) { if (anda) anda("A verificar", n / total); await pausa(); if (parar && parar()) return null; }
    }
  }
  res.leitura = fechaLeitura(L); return res;
}

/* antes e depois do parágrafo onde está o cursor, sem mexer no documento */
async function antesDepois(o) {
  const g = alvo("selecao").slice(0, 1); let r = null, motivo = "";
  for (const i of g[0].quais.slice(0, 40)) {
    const x = [{ hist: g[0].hist, quais: [i] }], pl = await planeia(x, o);
    if (pl.planos.length) { const p = pl.planos[0]; if (!r || p.s.linhas.length > r.s.linhas.length) r = p; if (p.md.li.length > 2) break; } else motivo = Object.keys(pl.salta)[0] || motivo;
  }
  if (!r) throw new Aviso(motivo ? "Este parágrafo fica de fora: " + motivo + "." : "Escolhe um parágrafo com texto.");
  const { t, md, s } = r, larg = (a, b) => { while (b > a && /[ \n]/.test(t.charAt(b))) b--; let v = 0; for (let i = a; i <= b; i++) v += md.larg[i]; return v; }, mau = l => new Set(R.verifica(t, l, r.o).map(f => f.linha));
  const monta = (ini, h) => { const m = mau(ini); return ini.map((a, k) => { const b = (k + 1 < ini.length ? ini[k + 1] : t.length) - 1, meio = b + 1 < t.length && !/[ \n]/.test(t.charAt(b)); return { t: t.slice(a, b + 1).trim() + (meio ? "-" : ""), v: Math.min(1, (h ? md.W * (1 - (s.linhas[k].d * (k ? 1 : md.W1 / md.W)) / 100) : larg(a, b) + (k ? 0 : md.W - md.W1)) / md.W), mau: m.has(k) }; }); };
  return { antes: monta(md.li), depois: monta(s.linhas.map(x => x.a), true), certa: md.certa };
}
function vaiA(x) {
  const h = x.hist; if (!h.isValid) throw new Aviso("Esse texto já não existe.");
  const P = h.paragraphs.item(x.i); if (!P.isValid || String(P.contents).replace(/\r$/, "") !== x.t) throw new Aviso("O texto mudou entretanto. Arruma outra vez.");
  const c = P.characters.itemByRange(x.a, x.b); app.select(c); try { c.showText(); } catch (e) { }
}
module.exports = { alvo, planeia, aplica, repoe, antesDepois, vaiA, comPontos, Aviso, lerRegisto, textos, lerProps, inicios, estilos, verificaTudo };
