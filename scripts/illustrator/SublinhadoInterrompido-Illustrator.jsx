// SublinhadoInterrompido-Illustrator.jsx 2.2 - só para o Illustrator
// Sublinhado que abre à volta das letras com cauda, com espessura e cor à escolha.
// Sublinhar ou mudar: selecionar palavras com a ferramenta de texto (ou a caixa, com a seta preta) e correr.
// Atualizar depois de mudar o texto ou a caixa: correr, com a caixa selecionada ou sem nada selecionado; refaz as linhas do documento.
// Se a linha da caixa selecionada já estiver certa, abre a janela.
// O texto continua editável. As palavras ficam marcadas com um estilo de carácter "Sublinhado Ax ...".
(function () {
var SL_NOME = "Sublinhado interrompido", SL_ETI = "SublinhadoAx", SL_PRE = "Sublinhado Ax ";
function slErro(m) { return { ok: false, msg: m }; }
function slDoc() { return app.documents.length ? app.activeDocument : null; }
function slN(x) { return Math.round(x * 100) / 100; }

/* ---- opções <-> nome do estilo ---- */
function slParaNome(o) { return SL_PRE + slN(o.esp) + " pt | " + slN(o.dist) + " | " + slN(o.folga) + " | " + (o.abre ? "palavras" : "seguida") + " | " + (o.cor || "texto"); }
function slDeNome(n) {
  var k = /^Sublinhado Ax ([\d.]+) pt \| (-?[\d.]+) \| ([\d.]+) \| (palavras|seguida) \| ([\s\S]+)$/.exec(n);
  return k ? { esp: Number(k[1]), dist: Number(k[2]), folga: Number(k[3]), abre: k[4] === "palavras", cor: k[5] } : null;
}
function slEstilo(doc, nome) { var i, e = doc.characterStyles; for (i = 0; i < e.length; i++) if (e[i].name === nome) return e[i]; return e.add(nome); }
function slNomeEm(r) { var e = r.characterStyles; return e.length ? e[0].name : ""; }

/* ---- cor ---- */
/* preto puro fica só em K, para a linha fina não levar quatro tintas */
function slParaCMYK(v) { return v[0] + v[1] + v[2] === 0 ? [0, 0, 0, 100] : app.convertSampleColor(ImageColorSpace.RGB, [v[0], v[1], v[2]], ImageColorSpace.CMYK, ColorConvertPurpose.defaultpurpose); }
function slCMYK(v) { var c = new CMYKColor(); c.cyan = v[0]; c.magenta = v[1]; c.yellow = v[2]; c.black = v[3]; return c; }
function slRGB(v) { var c = new RGBColor(); c.red = v[0]; c.green = v[1]; c.blue = v[2]; return c; }
function slLeRGB(t) {   /* "R0 G0 B0", "H0 S0 L0" ou "#RRGGBB" */
  var k = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(t); if (k) return [parseInt(k[1], 16), parseInt(k[2], 16), parseInt(k[3], 16)];
  k = /^R([\d.]+) G([\d.]+) B([\d.]+)$/.exec(t); if (k) return [Number(k[1]), Number(k[2]), Number(k[3])];
  k = /^H([\d.]+) S([\d.]+) L([\d.]+)$/.exec(t); if (!k) return null;
  var h = Number(k[1]) % 360 / 30, s = k[2] / 100, l = k[3] / 100, a = s * Math.min(l, 1 - l), f = function (n) { var q = (n + h) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); }; return [f(0), f(8), f(4)];
}
function slHSL(v) { var r = v[0] / 255, g = v[1] / 255, b = v[2] / 255, M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2, h = 0; if (d) { if (M === r) h = ((g - b) / d + 6) % 6; else if (M === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; } return [Math.round(h * 60) % 360, d ? Math.round(100 * d / (1 - Math.abs(2 * l - 1))) : 0, Math.round(l * 100)]; }
function slHex(v) { var i, r = "#", h; for (i = 0; i < 3; i++) { h = Math.round(v[i]).toString(16).toUpperCase(); r += h.length < 2 ? "0" + h : h; } return r; }
function slCor(doc, cor, doTexto) {
  var k, c, r;
  if (cor.indexOf("paleta:") === 0) { try { c = doc.swatches.getByName(cor.substr(7)).color; if (c.typename !== "GradientColor" && c.typename !== "PatternColor" && c.typename !== "NoColor") return c; } catch (e) { } return doTexto; }
  k = /^C([\d.]+) M([\d.]+) Y([\d.]+) K([\d.]+)$/.exec(cor);
  if (k) {
    k = [Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4])];
    if (doc.documentColorSpace !== DocumentColorSpace.CMYK) { r = app.convertSampleColor(ImageColorSpace.CMYK, k, ImageColorSpace.RGB, ColorConvertPurpose.defaultpurpose); return slRGB(r); }
    return slCMYK(k);
  }
  r = slLeRGB(cor);
  if (r) return doc.documentColorSpace === DocumentColorSpace.CMYK ? slCMYK(slParaCMYK(r)) : slRGB(r);
  return doTexto;
}
function slVer(c) {   /* cor para mostrar na janela */
  var v, t = 1;
  try {
    if (c.typename === "SpotColor") { t = c.tint / 100; c = c.spot.color; }
    if (c.typename === "CMYKColor") v = app.convertSampleColor(ImageColorSpace.CMYK, [c.cyan, c.magenta, c.yellow, c.black], ImageColorSpace.RGB, ColorConvertPurpose.defaultpurpose);
    else if (c.typename === "RGBColor") v = [c.red, c.green, c.blue];
    else if (c.typename === "GrayColor") { v = 255 - c.gray * 2.55; v = [v, v, v]; }
    else return null;
    return "rgb(" + Math.round(255 - (255 - v[0]) * t) + "," + Math.round(255 - (255 - v[1]) * t) + "," + Math.round(255 - (255 - v[2]) * t) + ")";
  } catch (e) { return null; }
}
function slCorTexto(c) { var r = [c.typename], k = ["cyan", "magenta", "yellow", "black", "red", "green", "blue", "gray", "tint"], i; for (i = 0; i < k.length; i++) { var v; try { v = c[k[i]]; } catch (e) { v = null; } if (typeof v === "number") r.push(slN(v)); } if (c.typename === "SpotColor") r.push(c.spot.name); return r.join(","); }

/* ---- seleção ---- */
function slSel(doc) {
  var s = doc.selection, c;
  if (s && s.typename === "TextRange") {
    if (s.length === 0) return { cursor: true };
    if (s.story.textFrames.length > 1) return { msg: "O texto está ligado a outra caixa. Usa uma caixa solta." };
    c = s.story.textFrames[0]; return { quais: [{ caixa: c, a: s.start, b: s.end }], texto: true, faixa: s };
  }
  if (!s || !s.length) return { msg: "" };
  var q = [], i, m = ""; for (i = 0; i < s.length; i++) if (s[i].typename === "TextFrame" && s[i].contents.length) { if (s[i].story.textFrames.length > 1) m = "O texto está ligado a outra caixa. Usa uma caixa solta."; else q.push({ caixa: s[i], a: 0, b: s[i].textRange.length }); }
  return q.length ? { quais: q, texto: false, itens: s } : { msg: m };
}
function slServe(caixa) {
  if (caixa.kind === TextType.PATHTEXT || caixa.orientation === TextOrientation.VERTICAL || Math.abs(caixa.matrix.mValueB) > 0.0001 || caixa.matrix.mValueA < 0 || caixa.matrix.mValueD < 0) return "Só funciona com texto horizontal, sem rotação e fora de um traçado.";
  var p = caixa; while (p && p.typename !== "Document") { if (p.locked === true || p.typename === "Layer" && !p.visible) return "O texto está numa camada ou objeto bloqueado."; p = p.parent; }
  return "";
}

function slMesmo(a, b) { return a === b || a.uuid === b.uuid; }
/* ---- ligação entre o texto e a linha ---- */
function slEti(caixa) { try { return caixa.tags.getByName(SL_ETI).value; } catch (e) { return ""; } }
function slMarcaEti(caixa, id) { var t; try { t = caixa.tags.getByName(SL_ETI); } catch (e) { t = caixa.tags.add(); t.name = SL_ETI; } t.value = id; }
function slId() { return "s" + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
function slNota(g) { var k = /^sa1\|([^|]+)\|([\s\S]*)$/.exec(g.note); return k ? { id: k[1], imp: k[2] } : null; }
function slPares(doc) {   /* [{caixa, id, grupo|null}] */
  var T = doc.tags, F = [], G = [], i, j, n, t, r = [], cont = {};
  for (i = 0; i < T.length; i++) { t = T[i]; if (t.name === SL_ETI && t.parent.typename === "TextFrame") F.push({ caixa: t.parent, id: t.value, grupo: null }); }
  if (!F.length) return r;
  for (i = 0; i < doc.groupItems.length; i++) if (doc.groupItems[i].name === SL_NOME) { n = slNota(doc.groupItems[i]); if (n) G.push({ g: doc.groupItems[i], id: n.id, usado: false }); }
  /* cópias têm a mesma etiqueta: a linha mais perto fica com cada texto */
  for (i = 0; i < F.length; i++) {
    var m = null, dm = 1e9, b = F[i].caixa.geometricBounds;
    for (j = 0; j < G.length; j++) if (!G[j].usado && G[j].id === F[i].id) { var h = G[j].g.geometricBounds, d = Math.abs(h[0] - b[0]) + Math.abs(h[1] - b[1]) + (G[j].g.parent === F[i].caixa.parent ? 0 : 1); if (d < dm) { dm = d; m = G[j]; } }
    if (m) { m.usado = true; F[i].grupo = m.g; }
    if (cont[F[i].id]) { F[i].nova = true; } cont[F[i].id] = 1; r.push(F[i]);
  }
  return r;
}

/* ---- seguims marcados ---- */
function slTrocos(caixa) {
  var R = caixa.textRange, es = R.characterStyles, i, algum = false, r = [], u = null, n, o, N = caixa.characters.length;
  for (i = 0; i < es.length; i++) if (slDeNome(es[i].name)) algum = true;
  if (!algum) return r;
  if (es.length === 1) return [{ a: 0, b: N, nome: es[0].name, op: slDeNome(es[0].name) }];
  for (i = 0; i < N; i++) { n = slNomeEm(caixa.characters[i]); if (u && u.nome === n && u.b === i) { u.b = i + 1; continue; } o = slDeNome(n); u = o ? { a: i, b: i + 1, nome: n, op: o } : null; if (u) r.push(u); }
  return r;
}
/* impressão digital: muda se o texto, a letra, as linhas ou o lugar mudarem */
function slImp(caixa, trocos, grupo) {
  var h = 5381, i, j, p = [], b = caixa.geometricBounds, L = caixa.lines, C = caixa.characters;
  p.push(caixa.contents, slN(b[2] - b[0]), slN(b[1] - b[3]));
  for (i = 0; i < L.length; i++) p.push(L[i].start);
  for (i = 0; i < trocos.length; i++) {
    p.push(trocos[i].a, trocos[i].b, trocos[i].nome); var pas = Math.max(1, Math.ceil((trocos[i].b - trocos[i].a) / 60));
    for (j = trocos[i].a; j < trocos[i].b; j += pas) { var c = C[j].characterAttributes, f = ""; try { f = c.textFont.name; } catch (e) { } p.push(f, slN(c.size), slN(c.tracking), slN(c.horizontalScale), slN(c.leading), slN(c.baselineShift), slCorTexto(c.fillColor)); }
  }
  p = p.join("\u0001"); for (i = 0; i < p.length; i++) h = ((h * 33) ^ p.charCodeAt(i)) & 0x7fffffff;
  var g = grupo.geometricBounds; return { texto: h.toString(36), lugar: Math.round(g[0] - b[0]) + "," + Math.round(g[1] - b[1]) };
}

/* ---- desenho ---- */
function slMediana(v) { v.sort(function (a, b) { return a - b; }); return v[Math.floor(v.length / 2)]; }
function slFaixa(caminhos, y0, y1) {   /* largura que a letra ocupa entre y0 e y1 */
  var min = Infinity, max = -Infinity, c, i, s, P, n, p, q, t, u, x, y, xa, ya, k, F = [y0, y1], pa, pd, qe, qa;
  function pt(v) { if (v < min) min = v; if (v > max) max = v; }
  for (c = 0; c < caminhos.length; c++) {
    P = caminhos[c].pathPoints; n = P.length; var A = [], D = [], E = [];
    for (i = 0; i < n; i++) { A.push(P[i].anchor); D.push(P[i].rightDirection); E.push(P[i].leftDirection); }
    for (i = 0; i < n; i++) {
      pa = A[i]; pd = D[i]; qe = E[(i + 1) % n]; qa = A[(i + 1) % n];
      if (Math.min(pa[1], pd[1], qe[1], qa[1]) > y1 || Math.max(pa[1], pd[1], qe[1], qa[1]) < y0) continue;
      xa = pa[0]; ya = pa[1];
      for (s = 1; s <= 16; s++) {
        t = s / 16; u = 1 - t;
        x = u * u * u * pa[0] + 3 * u * u * t * pd[0] + 3 * u * t * t * qe[0] + t * t * t * qa[0];
        y = u * u * u * pa[1] + 3 * u * u * t * pd[1] + 3 * u * t * t * qe[1] + t * t * t * qa[1];
        if (ya >= y0 && ya <= y1) pt(xa); if (y >= y0 && y <= y1) pt(x);
        for (k = 0; k < 2; k++) if ((ya < F[k] && y > F[k]) || (ya > F[k] && y < F[k])) pt(xa + (F[k] - ya) / (y - ya) * (x - xa));
        xa = x; ya = y;
      }
    }
  }
  return min <= max ? [min, max] : null;
}
function slMarcaCor(cmyk, n) { var c; if (cmyk) { c = new CMYKColor(); c.cyan = n % 90; c.magenta = Math.floor(n / 90) % 90; c.yellow = 87; c.black = 3 + Math.floor(n / 8100); } else { c = new RGBColor(); c.red = n % 200; c.green = Math.floor(n / 200) % 200; c.blue = 187; } return c; }
function slLeCor(cmyk, c) { if (cmyk && c.typename === "CMYKColor" && Math.abs(c.yellow - 87) < 0.6) return Math.round(c.cyan) + 90 * Math.round(c.magenta) + 8100 * (Math.round(c.black) - 3); if (!cmyk && c.typename === "RGBColor" && Math.abs(c.blue - 187) < 0.6) return Math.round(c.red) + 200 * Math.round(c.green); return -1; }
function slRecolhe(it0, cmyk, M) {
  var i, it, k, n, P; for (i = 0; i < it0.pageItems.length; i++) {
    it = it0.pageItems[i]; if (it.typename === "GroupItem") { slRecolhe(it, cmyk, M); continue; }
    P = []; if (it.typename === "CompoundPathItem") for (k = 0; k < it.pathItems.length; k++) P.push(it.pathItems[k]); else if (it.typename === "PathItem") P.push(it);
    if (!P.length || !P[0].filled) continue; n = slLeCor(cmyk, P[0].fillColor); if (n >= 0 && M[n]) M[n].letras.push({ p: P, b: it.geometricBounds });
  }
}
function slDesenha(doc, caixa, trocos) {
  var cmyk = doc.documentColorSpace === DocumentColorSpace.CMYK, SENTA = /[a-fh-ik-or-xzA-IK-PR-Z0-9]/, M = [], copia = null, curvas = null, grupo = null, i, j, k, t, L = [], semBase = 0;
  for (i = 0; i < caixa.lines.length; i++) L.push([caixa.lines[i].start, caixa.lines[i].end]);
  var S = caixa.contents;
  try {
    copia = caixa.duplicate(); copia.note = "";
    var seguim = [];
    for (t = 0; t < trocos.length; t++) for (i = 0; i < L.length; i++) {
      var a = Math.max(trocos[t].a, L[i][0]), b = Math.min(trocos[t].b, L[i][1]); if (a >= b) continue;
      var seg = { t: t, linha: i, partes: [], base: [] }, pal = null, senta = false; seguim.push(seg);
      for (j = a; j < b; j++) {
        var ch = S.charAt(j); if (/\s/.test(ch)) { pal = null; continue; }
        var s1 = SENTA.test(ch); if (s1) senta = true;
        if (!pal) { pal = {}; seg.partes.push([]); }
        var ks = s1 ? "s" : "o"; if (pal[ks] === undefined) { M.push({ letras: [], senta: s1 }); pal[ks] = M.length - 1; seg.partes[seg.partes.length - 1].push(M.length - 1); }
        copia.characters[j].characterAttributes.fillColor = slMarcaCor(cmyk, pal[ks]);
      }
      if (seg.partes.length && !senta) {   /* só letras com cauda: a linha de base vem das vizinhas */
        M.push({ letras: [], senta: true }); seg.apoio = M.length - 1;
        for (j = L[i][0]; j < L[i][1]; j++) if ((j < a || j >= b) && SENTA.test(S.charAt(j))) copia.characters[j].characterAttributes.fillColor = slMarcaCor(cmyk, seg.apoio);
      }
    }
    if (M.length > 40000) throw new Error("O texto marcado é demasiado grande.");
    curvas = copia.createOutline(); copia = null; slRecolhe(curvas, cmyk, M);
    for (t = 0; t < seguim.length; t++) {
      seg = seguim[t]; if (!seg.partes.length) continue;
      var op = trocos[seg.t].op, X = [], bases = [], cortes = [], esq = Infinity, dir = -Infinity, meia = op.esp / 2, r, w, G, pe = null;
      if (seg.apoio !== undefined) { G = M[seg.apoio].letras; for (k = 0; k < G.length; k++) bases.push(G[k].b[3]); }
      for (w = 0; w < seg.partes.length; w++) for (k = 0; k < seg.partes[w].length; k++) { G = M[seg.partes[w][k]]; for (j = 0; j < G.letras.length; j++) { X.push(G.letras[j]); if (G.senta) bases.push(G.letras[j].b[3]); } }
      if (!X.length) continue; 
      if (!bases.length) { semBase++; continue; }
      var y = slMediana(bases) - op.dist;
      for (w = 0; w < seg.partes.length; w++) {
        var pe0 = Infinity, pd0 = -Infinity;
        for (k = 0; k < seg.partes[w].length; k++) { G = M[seg.partes[w][k]].letras; for (j = 0; j < G.length; j++) { pe0 = Math.min(pe0, G[j].b[0]); pd0 = Math.max(pd0, G[j].b[2]); if (G[j].b[3] < y + meia + op.folga) { r = slFaixa(G[j].p, y - meia - op.folga / 2, y + meia + op.folga / 2); if (r) cortes.push([r[0] - op.folga, r[1] + op.folga]); } } }
        if (pe0 > pd0) continue; if (pe !== null && op.abre) cortes.push([pe, pe0]); pe = pd0; esq = Math.min(esq, pe0); dir = Math.max(dir, pd0);
      }
      cortes.sort(function (p, q) { return p[0] - q[0]; }); cortes.push([dir, dir]);
      if (!grupo) { grupo = caixa.parent.groupItems.add(); grupo.name = "a fazer"; }
      var corT = null; for (j = Math.max(trocos[seg.t].a, L[seg.linha][0]); corT === null; j++) if (!/\s/.test(S.charAt(j))) corT = caixa.characters[j].characterAttributes.fillColor;
      var cor = slCor(doc, op.cor, corT), x = esq, tr;
      for (j = 0; j < cortes.length; j++) {
        if (Math.min(cortes[j][0], dir) - x > op.esp * 0.6) { tr = grupo.pathItems.add(); tr.setEntirePath([[x, y], [Math.min(cortes[j][0], dir), y]]); tr.filled = false; tr.stroked = true; tr.strokeColor = cor; tr.strokeWidth = op.esp; tr.strokeCap = StrokeCap.BUTTENDCAP; tr.strokeDashes = []; }
        x = Math.max(x, cortes[j][1]);
      }
    }
    if (grupo && !grupo.pathItems.length) { grupo.remove(); grupo = null; }
    if (grupo) grupo.move(caixa, ElementPlacement.PLACEAFTER);
    return { grupo: grupo, semBase: semBase };
  } catch (e) { if (grupo) grupo.remove(); throw e; }
  finally { if (copia) copia.remove(); if (curvas) curvas.remove(); }
}
/* refaz a linha de um texto; a antiga só sai depois de a nova estar feita */
function slRefaz(doc, par) {
  var tr = slTrocos(par.caixa), id = par.id, novo = null, i, r = { semBase: 0 };
  if (!id || par.nova) { id = slId(); slMarcaEti(par.caixa, id); par.id = id; par.nova = false; }
  if (tr.length) { r = slDesenha(doc, par.caixa, tr); novo = r.grupo; }
  if (par.grupo) par.grupo.remove();
  par.grupo = novo;
  if (novo) { slVelhas(par.caixa, novo); novo.name = SL_NOME; var m = slImp(par.caixa, tr, novo); novo.note = "sa1|" + id + "|" + m.texto + "|" + m.lugar; }
  else if (!tr.length) try { par.caixa.tags.getByName(SL_ETI).remove(); } catch (e) { }
  return r.semBase;
}
/* linhas feitas pelo script anterior, sem ligação ao texto, no mesmo sítio */
function slListaVelhas(caixa, novo) { var P = caixa.parent.groupItems, n = novo.geometricBounds, i, b, r = []; for (i = P.length - 1; i >= 0; i--) if (!slMesmo(P[i], novo) && P[i].name === SL_NOME && !P[i].note) { b = P[i].geometricBounds; if (b[0] < n[2] && b[2] > n[0] && b[3] < n[1] + 3 && b[1] > n[3] - 3) r.push(P[i]); } return r; }
function slVelhas(caixa, novo) { var v = slListaVelhas(caixa, novo), i; for (i = 0; i < v.length; i++) v[i].remove(); }
function slEstado(par) {   /* "" em dia, "muda" por refazer */
  var tr = slTrocos(par.caixa); if (!par.grupo) return tr.length ? "muda" : ""; if (!tr.length) return "muda";
  var m = slImp(par.caixa, tr, par.grupo), n = slNota(par.grupo); par.m = m.texto + "|" + m.lugar; return n.imp === par.m && !par.nova ? "" : "muda";
}
function slRepoe(doc, s) { try { if (s.texto) s.faixa.select(); else if (s.itens) { doc.selection = null; for (var i = 0; i < s.itens.length; i++) s.itens[i].selected = true; } } catch (e) { } }

/* ---- aplicar, retirar, atualizar ---- */
var SL_AT = ["textFont", "size", "horizontalScale", "verticalScale", "autoLeading", "leading", "tracking", "baselineShift", "capitalization", "fillColor", "strokeColor", "strokeWeight"];
/* outro estilo de carácter: o aspeto passa a formatação local, para nada mudar à vista */
function slPoeEstilo(r, e, normal) {
  var i, k, v = [], c, n = slNomeEm(r), outro = n && n !== normal.name && !slDeNome(n); if (outro) { c = r.characterAttributes; for (i = 0; i < SL_AT.length; i++) { try { v[i] = c[SL_AT[i]]; } catch (x) { v[i] = undefined; } } }
  e.applyTo(r, false); if (outro) { c = r.characterAttributes; for (i = 0; i < SL_AT.length; i++) if (v[i] !== undefined && !(SL_AT[i] === "leading" && v[4])) try { c[SL_AT[i]] = v[i]; } catch (y) { } } return outro ? 1 : 0;
}
function slMuda(op) {   /* op: null para retirar; esp/dist/folga null = conforme o corpo */
  var d = slDoc(), s, i, j, P, par, outros = 0, sem = 0, u, m;
  if (!d) return slErro("Abre primeiro um documento."); s = slSel(d); if (!s.quais) return slErro(s.msg || (s.cursor ? "Seleciona as palavras, não só o cursor." : "Seleciona palavras com a ferramenta de texto, ou uma caixa com a seta preta."));
  for (i = 0; i < s.quais.length; i++) { m = slServe(s.quais[i].caixa); if (m) return slErro(m); }
  for (i = 0; op && i < s.quais.length; i++) { m = slNormal(s.quais[i]); if (m) return slErro(m); }
  try {
    var normal = d.characterStyles[0]; P = slPares(d);
    for (i = 0; i < s.quais.length; i++) {
      u = s.quais[i]; par = null; for (j = 0; j < P.length; j++) if (slMesmo(P[j].caixa, u.caixa)) par = P[j]; if (!par) par = { caixa: u.caixa, id: "", grupo: null };
      var C = u.caixa.characters, S = u.caixa.contents, ini = u.a, est = null, o;
      if (op) {
        /* um estilo por corpo de letra, para a espessura automática acompanhar */
        o = slPartes(u.caixa, u.a, u.b, op); for (j = 0; j < o.length; j++) outros += slPorTroco(u.caixa, o[j].a, o[j].b, slEstilo(d, o[j].nome), normal);
      } else for (j = u.a; j <= u.b; j++) { var meu = j < u.b && !!slDeNome(slNomeEm(C[j])); if (est && !meu) slPorTroco(u.caixa, ini, j, normal, normal); if (meu && !est) ini = j; est = meu; }
      if (op || par.grupo || par.id) sem += slRefaz(d, par);
    }
    slLimpaEstilos(d); slRepoe(d, s); app.redraw(); return { ok: true, outros: outros, sem: sem };
  } catch (e) { slRepoe(d, s); return slErro("Não consegui terminar: " + e.message + " (linha " + e.line + ")"); }
}
function slPorTroco(caixa, a, b, e, normal) { var j, r = 0; if (a === 0 && b === caixa.characters.length) return slPoeEstilo(caixa.textRange, e, normal); for (j = a; j < b; j++) r += slPoeEstilo(caixa.characters[j], e, normal); return r ? 1 : 0; }
/* divide a seleção por corpo de letra e por estilo que lá esteja */
function slPartes(caixa, a, b, op) {
  var C = caixa.characters, r = [], j, t, n, ini = a, tam, est, o;
  for (j = a; j <= b; j++) {
    t = j < b ? C[j].characterAttributes.size : -1; n = j < b ? slNomeEm(C[j]) : "\u0000"; if (j === a) { tam = t; est = n; continue; } if (t === tam && n === est) continue;
    o = { esp: op.esp || slN(tam * 0.055), dist: op.dist === null ? slN(tam * 0.13) : op.dist, folga: op.folga === null ? slN(tam * 0.06) : op.folga, abre: op.abre, cor: op.cor };
    r.push({ a: ini, b: j, nome: slParaNome(o), op: o }); ini = j; tam = t; est = n;
  }
  return r;
}
/* tira da lista os estilos deste script que já ninguém usa */
function slLimpaEstilos(d) { var usados = {}, P = slPares(d), i, j, t; for (i = 0; i < P.length; i++) { t = slTrocos(P[i].caixa); for (j = 0; j < t.length; j++) usados[t[j].nome] = 1; } if (P.length > 60) return; for (i = d.characterStyles.length - 1; i > 0; i--) if (slDeNome(d.characterStyles[i].name) && !usados[d.characterStyles[i].name] && !slHaSolto(d, d.characterStyles[i].name)) d.characterStyles[i].remove(); }
function slHaSolto(d, nome) { var i, j, e; for (i = 0; i < d.textFrames.length; i++) { if (slEti(d.textFrames[i])) continue; e = d.textFrames[i].textRange.characterStyles; for (j = 0; j < e.length; j++) if (e[j].name === nome) return true; } return false; }
/* a pedido: refaz tudo o que não está em dia e liga textos marcados que vieram de outro documento */
function slAtualiza() {
  var d = slDoc(), P, i, n = 0, F, s; if (!d) return slErro("Abre primeiro um documento."); s = slSel(d);
  try { F = d.textFrames; for (i = 0; i < F.length; i++) if (!slEti(F[i]) && F[i].story.textFrames.length === 1 && !slServe(F[i]) && slTrocos(F[i]).length) slMarcaEti(F[i], slId());
    P = slPares(d); for (i = 0; i < P.length; i++) if (!slServe(P[i].caixa) && slEstado(P[i]) !== "") { slRefaz(d, P[i]); n++; } slRepoe(d, s); app.redraw(); return { ok: true, n: n };
  } catch (e) { slRepoe(d, s); return slErro("Não consegui terminar: " + e.message + " (linha " + e.line + ")"); }
}

/* ---- pré-visualização: desenha sem tocar no texto ---- */
var slPV = [], slEsc = [];
function slLimpaPrevia() { var i; for (i = 0; i < slPV.length; i++) try { slPV[i].remove(); } catch (e) { } for (i = 0; i < slEsc.length; i++) try { slEsc[i].hidden = false; } catch (e1) { } slPV = []; slEsc = []; }
function slPrevia(doc, quais, op) {
  slLimpaPrevia(); var P = slPares(doc), i, j, t, L, r, v;
  for (i = 0; i < quais.length; i++) {
    t = slTrocos(quais[i].caixa); L = [];
    for (j = 0; j < t.length; j++) { if (t[j].a < quais[i].a) L.push({ a: t[j].a, b: Math.min(t[j].b, quais[i].a), op: t[j].op }); if (t[j].b > quais[i].b) L.push({ a: Math.max(t[j].a, quais[i].b), b: t[j].b, op: t[j].op }); }
    L = L.concat(slPartes(quais[i].caixa, quais[i].a, quais[i].b, op)); r = slDesenha(doc, quais[i].caixa, L); if (r.grupo) { slPV.push(r.grupo); v = slListaVelhas(quais[i].caixa, r.grupo); for (j = 0; j < v.length; j++) { v[j].hidden = true; slEsc.push(v[j]); } }
    for (j = 0; j < P.length; j++) if (P[j].grupo && slMesmo(P[j].caixa, quais[i].caixa)) { P[j].grupo.hidden = true; slEsc.push(P[j].grupo); }
  }
  app.redraw();
}

/* ---- janela ---- */
var SL_PREF = "sublinhadoAx/escolha";
function slLembra(op, av, corpo) { try { app.preferences.setStringPreference(SL_PREF, [op.esp ? Math.round(op.esp / corpo * 1e5) / 1e5 : 0, op.abre ? 1 : 0, av ? 1 : 0, op.cor].join("|")); } catch (e) { } }
function slUltimo() { var k; try { k = /^([\d.]+)\|([01])\|([01])\|([\s\S]+)$/.exec(app.preferences.getStringPreference(SL_PREF)); } catch (e) { } return k ? { esp: Number(k[1]) || null, abre: k[2] === "1", av: k[3] === "1", cor: k[4] } : { esp: null, abre: false, av: false, cor: "texto" }; }
function slTxt(x) { return String(slN(x)).replace(".", ","); }
function slJanela(doc, s) {
  var u = s.quais[0], a = u.a, ul = slUltimo(), jaTem, corpo, C = u.caixa.characters, cores = [["Cor do texto", "texto", null]], i, sw, v;
  while (a < u.b - 1 && /\s/.test(u.caixa.contents.charAt(a))) a++;
  corpo = C[a].characterAttributes.size; jaTem = slDeNome(slNomeEm(C[a])); var corT = slVer(C[a].characterAttributes.fillColor);
  for (i = 0; i < doc.swatches.length; i++) { sw = doc.swatches[i]; if (sw.name === "[Registration]" || sw.name === "[None]") continue; v = slVer(sw.color); if (v) cores.push([sw.name, "paleta:" + sw.name, v]); }
  cores.push(["Outra: CMYK", "=cmyk", null], ["Outra: RGB", "=rgb", null], ["Outra: HSL (web)", "=hsl", null], ["Outra: código web #", "=hex", null]);
  var op = jaTem || { esp: ul.esp ? slN(ul.esp * corpo) : null, dist: null, folga: null, abre: ul.abre, cor: ul.cor }, auto = !jaTem && !ul.esp;
  var w = new Window("dialog", "Sublinhado interrompido 2.2"); w.orientation = "column"; w.alignChildren = "fill"; w.spacing = 12; w.margins = 18;
  function linha(rot, pai) { var g = (pai || w).add("group"); g.alignChildren = ["left", "center"]; var t = g.add("statictext", undefined, rot); t.preferredSize.width = 78; return g; }
  var gm = w.add("group"), rs = gm.add("radiobutton", undefined, "Simples"), ra = gm.add("radiobutton", undefined, "Avançada"); rs.value = !ul.av; ra.value = ul.av;
  function medida(rot, val, max, pai) {
    var g = linha(rot, pai), sl = g.add("slider", undefined, val, 0, max), ed = g.add("edittext", undefined, slTxt(val)); sl.preferredSize.width = 170; ed.characters = 6; g.add("statictext", undefined, "pt");
    var o = { v: val, mexeu: false, g: g }; sl.onChanging = function () { ed.text = slTxt(sl.value); }; sl.onChange = function () { o.v = slN(sl.value); o.mexeu = true; ed.text = slTxt(o.v); ve(); };
    ed.onChange = function () { var n = Number(ed.text.replace(",", ".").replace(/\s*pt\s*$/, "")); if (isNaN(n) || n < 0) { ed.text = slTxt(o.v); return; } if (n === o.v) return; o.v = n; o.mexeu = true; sl.value = Math.min(n, max); ve(); }; return o;
  }
  var mE = medida("Espessura", op.esp || slN(corpo * 0.055), Math.max(slN(corpo * 0.2), op.esp || 0));
  var gc = linha("Cor"), dd = gc.add("dropdownlist"), am = gc.add("group"); dd.preferredSize.width = 200; am.preferredSize = [26, 20];
  for (i = 0; i < cores.length; i++) dd.add("item", cores[i][0]);
  var gk = linha(""), pilha = gk.add("group"), CP = {}, MODOS = [["cmyk", "CMYK", [100, 100, 100, 100]], ["rgb", "RGB", [255, 255, 255]], ["hsl", "HSL", [360, 100, 100]], ["hex", "#", null]], esc = 0;
  pilha.orientation = "stack"; pilha.alignChildren = ["left", "center"];
  function campos(md) { var g = pilha.add("group"), q = { g: g, c: [], max: md[2] }, n; g.spacing = 5; for (n = 0; n < md[1].length; n++) { g.add("statictext", undefined, md[1].charAt(n)); var e = g.add("edittext", undefined, "0"); e.characters = md[2] ? 4 : 9; e.onChange = function () { sincroniza(md[0]); pinta(); ve(); }; q.c.push(e); } CP[md[0]] = q; }
  for (i = 0; i < MODOS.length; i++) campos(MODOS[i]);
  function num(m, n) { var v = Number(CP[m].c[n].text.replace(",", ".")); return isNaN(v) ? 0 : slN(Math.max(0, Math.min(CP[m].max[n], v))); }
  function ler(m) { var h; if (m === "cmyk") return "C" + num(m, 0) + " M" + num(m, 1) + " Y" + num(m, 2) + " K" + num(m, 3); if (m === "rgb") return "R" + num(m, 0) + " G" + num(m, 1) + " B" + num(m, 2); if (m === "hsl") return "H" + num(m, 0) + " S" + num(m, 1) + " L" + num(m, 2); h = CP.hex.c[0].text.replace(/[^0-9a-f]/gi, ""); if (h.length === 3) h = h.replace(/(.)/g, "$1$1"); return h.length === 6 ? "#" + h.toUpperCase() : slHex(ult); }
  function escreve(m, v) { var n; if (m === "hex") { CP.hex.c[0].text = v; return; } for (n = 0; n < v.length; n++) CP[m].c[n].text = slTxt(Math.round(v[n] * 10) / 10); }
  /* os campos dos outros modos mostram a mesma cor */
  var ult = [0, 0, 0];
  function deRGB(v, menos) { ult = v; if (menos !== "rgb") escreve("rgb", v); if (menos !== "hsl") escreve("hsl", slHSL(v)); escreve("hex", slHex(v)); if (menos !== "cmyk") escreve("cmyk", slParaCMYK(v)); }
  function emRGB(t) { var k = /^C([\d.]+) M([\d.]+) Y([\d.]+) K([\d.]+)$/.exec(t), v; if (!k) return slLeRGB(t); v = app.convertSampleColor(ImageColorSpace.CMYK, [Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4])], ImageColorSpace.RGB, ColorConvertPurpose.defaultpurpose); return [v[0], v[1], v[2]]; }
  function sincroniza(m) { deRGB(emRGB(ler(m)), m); }
  function comeca(t) { var m = "hex"; if (/^C/.test(t)) m = "cmyk"; if (/^R/.test(t)) m = "rgb"; if (/^H/.test(t)) m = "hsl"; var v = [], k, re = /[A-Z]([\d.]+)/g; if (m === "hex") escreve("hex", t); else { while ((k = re.exec(t)) !== null) v.push(Number(k[1])); escreve(m, v); } sincroniza(m); return m; }
  var ehLivre = /^(#|[CRH][\d.])/.test(op.cor), md0 = comeca(ehLivre ? op.cor : "C0 M0 Y0 K100");
  for (i = 0; i < cores.length; i++) if (cores[i][1] === (ehLivre ? "=" + md0 : op.cor)) esc = i; dd.selection = esc;
  function cor() { var c = cores[dd.selection.index][1]; return c.charAt(0) === "=" ? ler(c.substr(1)) : c; }
  function pinta() {
    var c = cores[dd.selection.index][1], livre = c.charAt(0) === "=", m = livre ? c.substr(1) : "cmyk", n, v, k; for (n = 0; n < MODOS.length; n++) CP[MODOS[n][0]].g.visible = MODOS[n][0] === m; pilha.enabled = livre;
    v = c === "texto" ? corT : (cores[dd.selection.index][2] || slVer(slCor(doc, cor(), null))); k = /rgb\((\d+),(\d+),(\d+)\)/.exec(v || ""); am.visible = !!k; if (k) am.graphics.backgroundColor = am.graphics.newBrush(am.graphics.BrushType.SOLID_COLOR, [k[1] / 255, k[2] / 255, k[3] / 255]);
  }
  var ga = linha(""), ab = ga.add("checkbox", undefined, "Interromper também entre palavras"); ab.value = op.abre;
  var pa = w.add("group"); pa.orientation = "column"; pa.alignChildren = "fill";
  var mD = medida("Distância", op.dist === null ? slN(corpo * 0.13) : op.dist, slN(corpo * 0.4), pa), mF = medida("Folga", op.folga === null ? slN(corpo * 0.06) : op.folga, slN(corpo * 0.25), pa);
  function modo() { pa.visible = ra.value; } rs.onClick = ra.onClick = modo;
  var pv = w.add("checkbox", undefined, "Pré-visualizar"); pv.value = true;
  var gb = w.add("group"), bt = gb.add("button", undefined, "Retirar"), es = gb.add("group"), bc = gb.add("button", undefined, "Cancelar", { name: "cancel" }), bo = gb.add("button", undefined, "Aplicar", { name: "ok" }); gb.alignment = "fill"; es.alignment = ["fill", "fill"]; bt.enabled = false;
  for (i = 0; i < s.quais.length; i++) if (slTrocos(s.quais[i].caixa).length) bt.enabled = true;
  function escolha() { return { esp: auto && !mE.mexeu ? null : Math.max(0.05, mE.v), dist: jaTem || mD.mexeu ? mD.v : null, folga: jaTem || mF.mexeu ? mF.v : null, abre: ab.value, cor: cor() }; }
  function ve() { try { if (pv.value) slPrevia(doc, s.quais, escolha()); else { slLimpaPrevia(); app.redraw(); } } catch (e) { slLimpaPrevia(); } }
  dd.onChange = function () { if (!dd.selection) dd.selection = 0; pinta(); ve(); }; ab.onClick = pv.onClick = ve; bt.onClick = function () { w.close(3); };
  w.onShow = function () { modo(); pinta(); ve(); };
  if (SL_ENSAIO) (SL_ENSAIO.apanha || SL_ENSAIO)({ w: w, dd: dd, mE: mE, ab: ab, ve: ve, escolha: escolha, cores: cores, CP: CP });
  var r = w.show(); if (SL_ENSAIO && SL_ENSAIO.fim) r = SL_ENSAIO.fim; slLimpaPrevia(); slRepoe(doc, s); if (r === 1) { op = escolha(); slLembra(op, ra.value, corpo); return { op: op }; } app.redraw(); return r === 3 ? { op: null } : null;
}
function slCorre() {
  if (app.name.indexOf("Illustrator") === -1) { alert("Este script é para o Illustrator."); return; }
  var d = slDoc(), s, r, e, i, m; if (!d) { alert("Abre primeiro um documento."); return; }
  s = slSel(d);
  if (!s.quais) {
    if (s.msg) { alert(s.msg); return; }
    if (s.cursor || (d.selection && d.selection.length)) { alert("Seleciona as palavras com a ferramenta de texto, ou a caixa de texto com a seta preta."); return; }
    r = slAtualiza(); if (!r.ok) alert(r.msg); else if (r.n) alert(r.n === 1 ? "Atualizei 1 texto sublinhado." : "Atualizei " + r.n + " textos sublinhados."); else alert(slPares(d).length ? "Os sublinhados já estão certos." : "Seleciona palavras com a ferramenta de texto, ou uma caixa de texto com a seta preta."); return;
  }
  for (i = 0; i < s.quais.length; i++) { m = slServe(s.quais[i].caixa) || slNormal(s.quais[i]); if (m) { alert(m); return; } }
  if (!s.texto && slFora(d, s)) { r = slAtualiza(); if (!r.ok) alert(r.msg); return; }
  e = slJanela(d, s); if (!e) return; r = slMuda(e.op); if (!r.ok) alert(r.msg); else if (r.sem) alert("Uma linha só com caudas ou pontuação ficou por sublinhar.");
}
/* alguma caixa selecionada tem a linha fora do sítio? */
function slFora(d, s) { var P = slPares(d), i, j; for (i = 0; i < P.length; i++) for (j = 0; j < s.quais.length; j++) if (slMesmo(P[i].caixa, s.quais[j].caixa) && slEstado(P[i]) !== "") return true; return false; }
function slNormal(q) { var j; for (j = q.a; j < q.b; j++) if (q.caixa.characters[j].characterAttributes.underline) return "Este texto tem o sublinhado normal ligado. Desliga-o no painel Character e corre o script de novo."; return ""; }
var SL_ENSAIO = $.global.slEnsaio || null;
if (SL_ENSAIO) { SL_ENSAIO.api(slMuda, slAtualiza, slPares, slTrocos, slEstilo, slParaNome, slEti, slN, slCorTexto, slJanela, slSel, slCorre, slLeRGB, slHSL, slHex, slFora); return; }
try { slCorre(); } catch (e) { try { slLimpaPrevia(); } catch (e1) { } alert("Não consegui terminar: " + e.message + " (linha " + e.line + ")"); }
})();
