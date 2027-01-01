// SublinhadoInterrompido.jsx 2.0 - só para o InDesign
// Sublinhado que abre à volta das letras com cauda, com espessura e cor à escolha.
// Sublinhar ou mudar: selecionar palavras com a ferramenta de texto (ou a caixa, com a seta preta) e correr.
// Atualizar depois de escrever pelo meio: correr sem nada selecionado; acerta as caudas em todo o documento.
// Usa estilos de carácter "Sublinhado Ax ...". As caudas levam um contorno da cor do fundo:
// em papel branco nada a fazer; noutra cor lisa, escolher o Fundo em Avançada.
(function () {
var SL_PRE = "Sublinhado Ax ", SL_PASSO = "Sublinhado interrompido", SL_CAUDA = /[gjpqy\u00E7\u00FD\u00FFQ\u00C7,;()\[\]{}]/;
function slN(x) { return Math.round(x * 100) / 100; }
function slPt(x) { return slN(x) + " pt"; }
function slBranco(c) { return /^\s*$/.test(String(c.contents)) || typeof c.contents !== "string"; }

/* ---- opções <-> nome do estilo ---- */
function slParaNome(o) { return SL_PRE + slN(o.esp) + " pt | " + slN(o.dist) + " | " + slN(o.folga) + " | " + (o.abre ? "palavras" : "seguida") + " | " + o.fundo + " | " + o.cor; }
function slDeNome(n) { var k = /^Sublinhado Ax ([\d.]+) pt \| (-?[\d.]+) \| ([\d.]+) \| (palavras|seguida) \| (.+?) \| ([\s\S]+?)( \(cauda\))?$/.exec(n); return k ? { esp: Number(k[1]), dist: Number(k[2]), folga: Number(k[3]), abre: k[4] === "palavras", fundo: k[5], cor: k[6], cauda: !!k[7] } : null; }
function slMeu(n) { return !!slDeNome(n) || /^Sublinhado (cauda )?[\d.,]+ pt$/.test(n); }

/* ---- cor ---- */
function slLeRGB(t) {   /* "R0 G0 B0", "H0 S0 L0" ou "#RRGGBB" */
  var k = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(t); if (k) return [parseInt(k[1], 16), parseInt(k[2], 16), parseInt(k[3], 16)];
  k = /^R([\d.]+) G([\d.]+) B([\d.]+)$/.exec(t); if (k) return [Number(k[1]), Number(k[2]), Number(k[3])];
  k = /^H([\d.]+) S([\d.]+) L([\d.]+)$/.exec(t); if (!k) return null;
  var h = Number(k[1]) % 360 / 30, s = k[2] / 100, l = k[3] / 100, a = s * Math.min(l, 1 - l), f = function (n) { var q = (n + h) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); }; return [f(0), f(8), f(4)];
}
function slHSL(v) { var r = v[0] / 255, g = v[1] / 255, b = v[2] / 255, M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2, h = 0; if (d) { if (M === r) h = ((g - b) / d + 6) % 6; else if (M === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; } return [Math.round(h * 60) % 360, d ? Math.round(100 * d / (1 - Math.abs(2 * l - 1))) : 0, Math.round(l * 100)]; }
function slHex(v) { var i, r = "#", h; for (i = 0; i < 3; i++) { h = Math.round(v[i]).toString(16).toUpperCase(); r += h.length < 2 ? "0" + h : h; } return r; }
function slAprox(v) { var k = 1 - v[3] / 100; return [Math.round(255 * (1 - v[0] / 100) * k), Math.round(255 * (1 - v[1] / 100) * k), Math.round(255 * (1 - v[2] / 100) * k)]; }
/* cor aproximada para a janela; null se não se sabe, undefined se não serve para uma linha */
function slVer(c) { var v; try { if (c.name === "Paper") return "rgb(255,255,255)"; if (c.constructor.name === "Gradient" || c.constructor.name === "MixedInkGroup") return undefined; if (c.constructor.name === "Tint") return null; v = c.colorValue; if (c.space === ColorSpace.CMYK) v = slAprox(v); else if (c.space !== ColorSpace.RGB) return null; return "rgb(" + Math.round(v[0]) + "," + Math.round(v[1]) + "," + Math.round(v[2]) + ")"; } catch (e) { return null; } }
function slVerTexto(t) { var k = /^C([\d.]+) M([\d.]+) Y([\d.]+) K([\d.]+)$/.exec(t), v = k ? slAprox([Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4])]) : slLeRGB(t); return v ? "rgb(" + Math.round(v[0]) + "," + Math.round(v[1]) + "," + Math.round(v[2]) + ")" : null; }
function slAmostra(doc, cor) {
  var k, c, v, n; if (cor === "texto") return null; if (cor.indexOf("paleta:") === 0) { c = doc.swatches.itemByName(cor.substr(7)); return c.isValid ? c : null; }
  k = /^C([\d.]+) M([\d.]+) Y([\d.]+) K([\d.]+)$/.exec(cor); v = k ? [Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4])] : slLeRGB(cor); if (!v) return null;
  n = k ? "C=" + v[0] + " M=" + v[1] + " Y=" + v[2] + " K=" + v[3] : "R=" + v[0] + " G=" + v[1] + " B=" + v[2]; c = doc.colors.itemByName(n); if (c.isValid) return c;
  return doc.colors.add({ name: n, model: ColorModel.PROCESS, space: k ? ColorSpace.CMYK : ColorSpace.RGB, colorValue: v });
}

/* ---- seleção ---- */
function slSel(doc) {
  var q = app.selection, i, L = [], esp = [], x, t, c, f, tem = false;
  if (!q.length) return { nada: true };
  for (i = 0; i < q.length; i++) {
    x = q[i]; if (x.constructor.name === "InsertionPoint") return { msg: "Seleciona as palavras, não só o cursor." };
    if (x.constructor.name === "TextFrame") t = x.texts[0]; else if (x.hasOwnProperty("characters") && x.hasOwnProperty("pointSize")) t = x; else continue;
    if (!t.characters.length) continue; f = t.parentTextFrames; if (f.length && f[0] && (f[0].locked || f[0].itemLayer.locked)) return { msg: "O texto está numa caixa ou camada bloqueada." };
    c = t.characters.everyItem().getElements(); L = L.concat(c); esp.push(t.toSpecifier());
  }
  if (!L.length) return { msg: "Seleciona palavras com a ferramenta de texto, ou uma caixa de texto com a seta preta." };
  for (i = 0; i < L.length && !tem; i++) if (L[i].underline) tem = true;
  return { letras: L, espec: esp, tem: tem };
}

/* ---- aplicar ---- */
function slProps(doc, o, cauda) {
  var c = slAmostra(doc, o.cor), f = doc.swatches.itemByName(o.fundo), p = { underline: true, underlineWeight: slPt(o.esp), underlineOffset: slPt(o.dist) }; p.underlineColor = c || "Text Color";
  if (cauda) { p.strokeColor = f.isValid ? f : doc.swatches.itemByName("Paper"); p.strokeWeight = slPt(o.folga); p.strokeAlignment = TextStrokeAlign.OUTSIDE_ALIGNMENT; } return p;
}
function slEstilo(doc, o, cauda) { var n = slParaNome(o) + (cauda ? " (cauda)" : ""), e = doc.characterStyles.itemByName(n); if (!e.isValid) { e = doc.characterStyles.add({ name: n }); e.properties = slProps(doc, o, cauda); } return e; }
/* depois de anular, as letras têm de ser procuradas outra vez */
function slLetras(s) { var L = [], i; for (i = 0; i < s.espec.length; i++) L = L.concat(resolve(s.espec[i]).characters.everyItem().getElements()); return L; }
/* [Nenhum] deixa a formatação antiga como local: repõe-se a do estilo de parágrafo */
function slNu(doc, c) { var p = c.appliedParagraphStyle, cauda = slMeu(c.appliedCharacterStyle.name) && /cauda/.test(c.appliedCharacterStyle.name); c.appliedCharacterStyle = doc.characterStyles[0]; c.underline = false; if (cauda) { c.strokeColor = p.strokeColor; c.strokeWeight = p.strokeWeight; } }
function slVeste(doc, c, e, o, cauda) {
  if (!cauda && /cauda/.test(c.appliedCharacterStyle.name)) slNu(doc, c); c.appliedCharacterStyle = e;
  if (!c.underline || c.underlineWeight !== e.underlineWeight || c.underlineOffset !== e.underlineOffset || slNomeCor(c.underlineColor) !== slNomeCor(e.underlineColor) || (cauda && (c.strokeWeight !== e.strokeWeight || slNomeCor(c.strokeColor) !== slNomeCor(e.strokeColor)))) c.properties = slProps(doc, o, cauda);
}
function slNomeCor(c) { return c && c.name !== undefined ? c.name : String(c); }
function slPoe(doc, letras, op) {
  var i, o, c, n, e, cache = {}, nenhum = doc.characterStyles[0], outros = 0, t, cauda, k;
  for (i = 0; i < letras.length; i++) {
    c = letras[i]; e = c.appliedCharacterStyle; n = e.name; t = c.pointSize; cauda = SL_CAUDA.test(String(c.contents));
    if (!cache[t]) { o = { esp: op.esp || slN(t * 0.055), dist: op.dist === null ? slN(t * 0.13) : op.dist, folga: op.folga === null ? slN(t * 0.06) : op.folga, abre: op.abre, fundo: op.fundo, cor: op.cor }; cache[t] = { o: o, l: slEstilo(doc, o, false), c: slEstilo(doc, o, true) }; }
    k = cache[t];
    if (op.abre && slBranco(c)) { if (slMeu(n)) slNu(doc, c); else if (c.underline) c.underline = false; continue; }
    if (e.id === nenhum.id || slMeu(n)) slVeste(doc, c, cauda ? k.c : k.l, k.o, cauda);
    else { slLimpaDireto(c); c.properties = slProps(doc, k.o, cauda); outros++; }   /* já tem um estilo: mantém-no e leva o sublinhado por cima */
  }
  return outros;
}
function slLimpaDireto(c) { if (!c.underline) return; c.underline = false; if (SL_CAUDA.test(String(c.contents))) c.strokeWeight = 0; }
function slTiraDe(doc, letras) { var i, c; for (i = 0; i < letras.length; i++) { c = letras[i]; if (slMeu(c.appliedCharacterStyle.name)) slNu(doc, c); else slLimpaDireto(c); } }
/* estilos deste script que já ninguém usa */
function slUso(doc, e) { app.findTextPreferences = NothingEnum.NOTHING; app.findTextPreferences.appliedCharacterStyle = e; var f = doc.findText(); app.findTextPreferences = NothingEnum.NOTHING; return f; }
function slLimpaEstilos(doc) { var E = doc.characterStyles.everyItem().getElements(), i; for (i = E.length - 1; i > 0; i--) if (slDeNome(E[i].name) && !slUso(doc, E[i]).length) E[i].remove(); }
function slProcura(f) { var g = app.findTextPreferences.properties, w = app.findChangeTextOptions.properties, r; try { app.findChangeTextOptions.includeFootnotes = true; app.findChangeTextOptions.includeMasterPages = true; app.findChangeTextOptions.includeHiddenLayers = true; app.findChangeTextOptions.includeLockedLayersForFind = true; app.findChangeTextOptions.includeLockedStoriesForFind = true; r = f(); } finally { app.findTextPreferences = NothingEnum.NOTHING; try { app.findChangeTextOptions.properties = w; } catch (e) { } } return r; }
function slPasso(f, nome) { var r; $.global.slFaz = function () { r = f(); }; app.doScript("$.global.slFaz()", ScriptLanguage.JAVASCRIPT, [], UndoModes.ENTIRE_SCRIPT, nome || SL_PASSO); $.global.slFaz = null; return r; }
function slMuda(doc, s, op) { return slPasso(function () { var n = 0; if (op) n = slPoe(doc, slLetras(s), op); else slTiraDe(doc, slLetras(s)); slProcura(function () { slLimpaEstilos(doc); }); return n; }); }
/* acerta as caudas do texto escrito pelo meio */
function slAtualiza(doc) {
  return slPasso(function () { return slProcura(function () {
    var E = doc.characterStyles.everyItem().getElements(), i, j, k, f, L, o, n = 0, tem = 0, c; for (i = 0; i < E.length; i++) { o = slDeNome(E[i].name); if (!o) continue; f = slUso(doc, E[i]); tem += f.length;
      for (j = 0; j < f.length; j++) { L = f[j].characters.everyItem().getElements(); for (k = 0; k < L.length; k++) { c = SL_CAUDA.test(String(L[k].contents)); if (o.abre && slBranco(L[k])) { slNu(doc, L[k]); n++; } else if (c !== o.cauda) { slVeste(doc, L[k], slEstilo(doc, o, c), o, c); n++; } } } }
    slLimpaEstilos(doc); return { n: n, tem: tem };
  }); });
}

/* ---- pré-visualização: aplica e anula, para o documento ficar como estava ---- */
var slFeita = "", slVez = 0;
function slLimpaPrevia(doc) { if (slFeita && doc.undoName === slFeita) doc.undo(); slFeita = ""; }
function slPrevia(doc, s, op) { slLimpaPrevia(doc); slPasso(function () { slPoe(doc, slLetras(s), op); }, SL_PASSO + " (ver " + (++slVez) + ")"); slFeita = SL_PASSO + " (ver " + slVez + ")"; }

/* ---- janela ---- */
function slLembra(op, av, corpo) { try { app.insertLabel("sublinhadoAx", [op.esp ? Math.round(op.esp / corpo * 1e5) / 1e5 : 0, op.abre ? 1 : 0, av ? 1 : 0, op.cor].join("|")); } catch (e) { } }
function slUltimo() { var k; try { k = /^([\d.]+)\|([01])\|([01])\|([\s\S]+)$/.exec(app.extractLabel("sublinhadoAx")); } catch (e) { } return k ? { esp: Number(k[1]) || null, abre: k[2] === "1", av: k[3] === "1", cor: k[4] } : { esp: null, abre: false, av: false, cor: "texto" }; }
function slTxt(x) { return String(slN(x)).replace(".", ","); }
function slJanela(doc, s) {
  var C = s.letras, a = 0, ul = slUltimo(), jaTem, corpo, cores = [["Cor do texto", "texto", null]], fundos = [], i, sw, v, esf = 0;
  while (a < C.length - 1 && slBranco(C[a])) a++;
  corpo = C[a].pointSize; jaTem = slDeNome(C[a].appliedCharacterStyle.name); var corT = slVer(C[a].fillColor), S0 = doc.swatches.everyItem().getElements();
  for (i = 0; i < S0.length; i++) { sw = S0[i]; if (sw.name === "None" || sw.name === "Registration") continue; v = slVer(sw); if (v === undefined) continue; cores.push([sw.name, "paleta:" + sw.name, v]); fundos.push(sw.name); }
  cores.push(["Outra: CMYK", "=cmyk", null], ["Outra: RGB", "=rgb", null], ["Outra: HSL (web)", "=hsl", null], ["Outra: código web #", "=hex", null]);
  var op = jaTem || { esp: ul.esp ? slN(ul.esp * corpo) : null, dist: null, folga: null, abre: ul.abre, cor: ul.cor, fundo: "Paper" }, auto = !jaTem && !ul.esp;
  var w = new Window("dialog", "Sublinhado interrompido 2.1"); w.orientation = "column"; w.alignChildren = "fill"; w.spacing = 12; w.margins = 18;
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
  function deRGB(v, menos) { ult = v; if (menos !== "rgb") escreve("rgb", v); if (menos !== "hsl") escreve("hsl", slHSL(v)); escreve("hex", slHex(v)); }
  function emRGB(t) { var k = /^C([\d.]+) M([\d.]+) Y([\d.]+) K([\d.]+)$/.exec(t); return k ? slAprox([Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4])]) : slLeRGB(t); }
  function sincroniza(m) { deRGB(emRGB(ler(m)), m); }
  function comeca(t) { var m = "hex"; if (/^C/.test(t)) m = "cmyk"; if (/^R/.test(t)) m = "rgb"; if (/^H/.test(t)) m = "hsl"; var v = [], k, re = /[A-Z]([\d.]+)/g; if (m === "hex") escreve("hex", t); else { while ((k = re.exec(t)) !== null) v.push(Number(k[1])); escreve(m, v); } sincroniza(m); return m; }
  var ehLivre = /^(#|[CRH][\d.])/.test(op.cor), md0 = comeca(ehLivre ? op.cor : "C0 M0 Y0 K100");
  for (i = 0; i < cores.length; i++) if (cores[i][1] === (ehLivre ? "=" + md0 : op.cor)) esc = i; dd.selection = esc;
  if (md0 !== "cmyk") escreve("cmyk", [0, 0, 0, 100]);
  function cor() { var c = cores[dd.selection.index][1]; return c.charAt(0) === "=" ? ler(c.substr(1)) : c; }
  function pinta() {
    var c = cores[dd.selection.index][1], livre = c.charAt(0) === "=", m = livre ? c.substr(1) : "cmyk", n, v, k; for (n = 0; n < MODOS.length; n++) CP[MODOS[n][0]].g.visible = MODOS[n][0] === m; pilha.enabled = livre;
    v = c === "texto" ? corT : (cores[dd.selection.index][2] || slVerTexto(cor())); k = /rgb\((\d+),(\d+),(\d+)\)/.exec(v || ""); am.visible = !!k; if (k) am.graphics.backgroundColor = am.graphics.newBrush(am.graphics.BrushType.SOLID_COLOR, [k[1] / 255, k[2] / 255, k[3] / 255]);
  }
  var ga = linha(""), ab = ga.add("checkbox", undefined, "Interromper também entre palavras"); ab.value = op.abre;
  var pa = w.add("group"); pa.orientation = "column"; pa.alignChildren = "fill";
  var mD = medida("Distância", op.dist === null ? slN(corpo * 0.13) : op.dist, slN(corpo * 0.4), pa), mF = medida("Folga", op.folga === null ? slN(corpo * 0.06) : op.folga, slN(corpo * 0.25), pa);
  var gf = linha("Fundo", pa), df = gf.add("dropdownlist"); df.preferredSize.width = 200; for (i = 0; i < fundos.length; i++) { df.add("item", fundos[i]); if (fundos[i] === op.fundo) esf = i; } df.selection = esf;
  function modo() { pa.visible = ra.value; } rs.onClick = ra.onClick = modo;
  var pv = w.add("checkbox", undefined, "Pré-visualizar"); pv.value = true;
  var gb = w.add("group"), bt = gb.add("button", undefined, "Retirar"), es = gb.add("group"), bc = gb.add("button", undefined, "Cancelar", { name: "cancel" }), bo = gb.add("button", undefined, "Aplicar", { name: "ok" }); gb.alignment = "fill"; es.alignment = ["fill", "fill"]; bt.enabled = s.tem;
  function escolha() { return { esp: auto && !mE.mexeu ? null : Math.max(0.05, mE.v), dist: jaTem || mD.mexeu ? mD.v : null, folga: jaTem || mF.mexeu ? mF.v : null, abre: ab.value, cor: cor(), fundo: df.selection ? fundos[df.selection.index] : "Paper" }; }
  function ve() { try { if (pv.value) slPrevia(doc, s, escolha()); else slLimpaPrevia(doc); } catch (e) { slLimpaPrevia(doc); } }
  df.onChange = function () { if (!df.selection) df.selection = esf; ve(); }; dd.onChange = function () { if (!dd.selection) dd.selection = 0; pinta(); ve(); }; ab.onClick = pv.onClick = ve; bt.onClick = function () { w.close(3); };
  w.onShow = function () { modo(); pinta(); ve(); };
  if (SL_ENSAIO) (SL_ENSAIO.apanha || SL_ENSAIO)({ w: w, dd: dd, mE: mE, ab: ab, ve: ve, escolha: escolha, cores: cores, CP: CP });
  var r = w.show(); if (SL_ENSAIO && SL_ENSAIO.fim) r = SL_ENSAIO.fim; slLimpaPrevia(doc); if (r === 1) { op = escolha(); slLembra(op, ra.value, corpo); return { op: op }; } return r === 3 ? { op: null } : null;
}
function slCorre() {
  if (app.name.indexOf("InDesign") === -1) { alert("Este script é só para o InDesign."); return; }
  if (!app.documents.length) { alert("Abre primeiro um documento."); return; }
  var d = app.activeDocument, s = slSel(d), r, e;
  if (s.msg) { alert(s.msg); return; }
  if (s.nada) { r = slAtualiza(d); if (r.n) alert("Acertei " + r.n + (r.n === 1 ? " letra" : " letras") + " nos sublinhados."); else if (r.tem) alert("Os sublinhados já estão certos."); else alert("Seleciona palavras com a ferramenta de texto, ou uma caixa de texto com a seta preta."); return; }
  e = slJanela(d, s); if (e) slMuda(d, s, e.op);
}
var SL_ENSAIO = $.global.slEnsaio || null;
if (SL_ENSAIO) { SL_ENSAIO.api({ muda: slMuda, at: slAtualiza, sel: slSel, janela: slJanela, deNome: slDeNome, previa: slPrevia, limpa: slLimpaPrevia, letras: function (t) { return { letras: t.characters.everyItem().getElements(), espec: [t.toSpecifier()], tem: false }; } }); return; }
try { slCorre(); } catch (e) { try { slLimpaPrevia(app.activeDocument); } catch (e1) { } alert("Não consegui terminar: " + e.message + " (linha " + e.line + ")"); }
})();
