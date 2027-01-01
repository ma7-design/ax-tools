/* Appliers Illustrator — aplicam UMA correção no documento, só com confirmação.
   Define $.global.__verificadorAplicar(tipo, nome). As operações de script no
   Illustrator são desfazíveis com Cmd+Z. ES3, com serializador mínimo (J). */
(function () {

  function esc(s) { s = String(s); var r = ""; for (var i = 0; i < s.length; i++) { var c = s.charAt(i), n = s.charCodeAt(i); if (c === '"') r += '\\"'; else if (c === '\\') r += '\\\\'; else if (n < 32) r += ' '; else r += c; } return r; }
  function J(v) {
    if (v === null || v === undefined) return "null";
    var t = typeof v;
    if (t === "number") return isFinite(v) ? String(v) : "null";
    if (t === "boolean") return v ? "true" : "false";
    if (t === "string") return '"' + esc(v) + '"';
    if (v instanceof Array) { var a = []; for (var i = 0; i < v.length; i++) a.push(J(v[i])); return "[" + a.join(",") + "]"; }
    var o = []; for (var k in v) { if (v.hasOwnProperty(k)) o.push('"' + esc(k) + '":' + J(v[k])); } return "{" + o.join(",") + "}";
  }
  function rgbParaCmyk(r, g, b) {
    r = r / 255; g = g / 255; b = b / 255;
    var k = 1 - Math.max(r, Math.max(g, b));
    if (k >= 1) return [0, 0, 0, 100];
    return [Math.round((1 - r - k) / (1 - k) * 100), Math.round((1 - g - k) / (1 - k) * 100), Math.round((1 - b - k) / (1 - k) * 100), Math.round(k * 100)];
  }
  function cmykParaRgb(c, m, y, k) {
    c = c / 100; m = m / 100; y = y / 100; k = k / 100;
    return [Math.round(255 * (1 - c) * (1 - k)), Math.round(255 * (1 - m) * (1 - k)), Math.round(255 * (1 - y) * (1 - k))];
  }
  function achaSwatch(doc, nome) { try { return doc.swatches.getByName(nome); } catch (e) { return null; } }

  // Chave de cor para comparar uso. Spot/global pela marca; processo pelos valores.
  // Lab → RGB (sRGB, D65). As Pantone modernas guardam a cor em Lab; para converter
  // em quadricromia/RGB é preciso passar por aqui primeiro.
  function labParaRgb(L, a, b) {
    try {
      var y = (L + 16) / 116, x = a / 500 + y, z = y - b / 200;
      function f(t) { var t3 = t * t * t; return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787; }
      var X = 95.047 * f(x) / 100, Y = 100.0 * f(y) / 100, Z = 108.883 * f(z) / 100;
      var r = X * 3.2406 + Y * -1.5372 + Z * -0.4986;
      var g = X * -0.9689 + Y * 1.8758 + Z * 0.0415;
      var bb = X * 0.0557 + Y * -0.2040 + Z * 1.0570;
      function gam(c) { c = c > 0.0031308 ? 1.055 * Math.pow(c, 1 / 2.4) - 0.055 : 12.92 * c; return Math.max(0, Math.min(1, c)); }
      return [Math.round(gam(r) * 255), Math.round(gam(g) * 255), Math.round(gam(bb) * 255)];
    } catch (e) { return [0, 0, 0]; }
  }

  // À prova de idioma: a cor de registo tem colorType REGISTRATION em qualquer língua.
  // Reforço pelo nome só da amostra de SISTEMA (sempre entre parênteses retos), nunca
  // uma cor do utilizador chamada "Registo de cor".
  var RE_REGISTO = /^\[\s*(registration|registo|registro|registraci[oó]n|registrazione|passermarken|rep[eé]rage)\s*\]$/i;
  function ehRegistoAp(c) {
    try {
      if (!c || c.typename !== "SpotColor" || !c.spot) return false;
      try { if (c.spot.colorType === ColorModel.REGISTRATION) return true; } catch (e) {}
      return RE_REGISTO.test(c.spot.name);
    } catch (e) { return false; }
  }

  // Preto K100 GLOBAL: tudo global (como no InDesign). As correções que
  // pintam preto (unir pretos, registo→K100, preto-rico→K100) devem usar uma amostra
  // GLOBAL (Spot+PROCESS) de K100 — senão criam um preto sem Global e o verificador
  // volta a pedir «ligar Global». Encontra a amostra global de K100 ou cria-a ("Preto").
  function achaSpotK100(doc) {
    try {
      for (var i = 0; i < doc.spots.length; i++) {
        try {
          var sp = doc.spots[i];
          if (sp.colorType !== ColorModel.PROCESS) continue;
          var bc = sp.color;
          if (bc && bc.typename === "CMYKColor" && Math.round(bc.black) === 100 &&
              Math.round(bc.cyan) === 0 && Math.round(bc.magenta) === 0 && Math.round(bc.yellow) === 0) return sp;
        } catch (e) {}
      }
      var base = new CMYKColor(); base.cyan = 0; base.magenta = 0; base.yellow = 0; base.black = 100;
      var ns = doc.spots.add();
      try { ns.colorType = ColorModel.PROCESS; } catch (e) {}
      try { ns.color = base; } catch (e) {}
      try { ns.name = "Preto"; } catch (e) {}
      return ns;
    } catch (e) { return null; }
  }
  // Devolve uma cor de preto K100 já ligada à amostra global (SpotColor tint 100).
  // Se por algum motivo não der para criar o spot, cai num CMYK K100 simples.
  function corPretoGlobal(doc, spK) {
    try { if (spK) { var s = new SpotColor(); s.spot = spK; s.tint = 100; return s; } } catch (e) {}
    var cc = new CMYKColor(); cc.cyan = 0; cc.magenta = 0; cc.yellow = 0; cc.black = 100; return cc;
  }

  function corKey(c) {
    try {
      var tn = c.typename;
      if (tn === "SpotColor") return "S:" + (c.spot ? c.spot.name : "");
      if (tn === "CMYKColor") return "C:" + Math.round(c.cyan) + "," + Math.round(c.magenta) + "," + Math.round(c.yellow) + "," + Math.round(c.black);
      if (tn === "RGBColor") return "R:" + Math.round(c.red) + "," + Math.round(c.green) + "," + Math.round(c.blue);
      if (tn === "GrayColor") return "G:" + Math.round(c.gray);
    } catch (e) {}
    return null;
  }

  function limparNaoUsadas(doc) {
    var used = {}, usedGrad = {}, usedPat = {};
    function mark(c) {
      try {
        if (!c) return;
        var tn = c.typename;
        if (tn === "GradientColor") { try { usedGrad[c.gradient.name] = true; } catch (e) {} return; }
        if (tn === "PatternColor") { try { usedPat[c.pattern.name] = true; } catch (e) {} return; }
        var k = corKey(c); if (k) used[k] = true;
      } catch (e) {}
    }
    // Caminhos
    try { for (var i = 0; i < doc.pathItems.length; i++) { var p = doc.pathItems[i]; try { if (p.filled) mark(p.fillColor); } catch (e) {} try { if (p.stroked) mark(p.strokeColor); } catch (e) {} } } catch (e) {}
    // Caminhos compostos
    try { for (var j = 0; j < doc.compoundPathItems.length; j++) { try { var pp = doc.compoundPathItems[j].pathItems; for (var k2 = 0; k2 < pp.length; k2++) { try { if (pp[k2].filled) mark(pp[k2].fillColor); } catch (e) {} try { if (pp[k2].stroked) mark(pp[k2].strokeColor); } catch (e) {} } } catch (e) {} } } catch (e) {}
    // Texto
    try { for (var t = 0; t < doc.textFrames.length; t++) { try { var ca = doc.textFrames[t].textRange.characterAttributes; try { mark(ca.fillColor); } catch (e) {} try { mark(ca.strokeColor); } catch (e) {} } catch (e) {} } } catch (e) {}

    var removidas = 0;
    try {
      for (var s = doc.swatches.length - 1; s >= 0; s--) {
        try {
          var sw = doc.swatches[s], nm = sw.name;
          if (!nm || nm === "[None]" || nm === "[Nenhuma]" || nm === "[Registration]" || nm === "[Registo]") continue;
          var col = sw.color, tn = col ? col.typename : "";
          // Gradientes e padrões (texturas): remover se não estiverem a ser usados.
          if (tn === "GradientColor") { try { if (col.gradient && !usedGrad[col.gradient.name]) { sw.remove(); removidas++; } } catch (e) {} continue; }
          if (tn === "PatternColor") { try { if (col.pattern && !usedPat[col.pattern.name]) { sw.remove(); removidas++; } } catch (e) {} continue; }
          if (tn === "NoColor" || tn === "") continue;
          if (ehRegistoAp(col)) continue; // nunca remover a cor de registo (o Illustrator também não deixa)
          var key = corKey(col);
          if (key && !used[key]) { sw.remove(); removidas++; }
        } catch (e) {}
      }
    } catch (e) {}
    try { removidas += removeGruposVazios(doc); } catch (e) {}
    return J({ ok: true, removidas: removidas });
  }

  // Remove grupos de cor (pastas) vazios — menos o grupo por omissão (sem nome).
  function removeGruposVazios(doc) {
    var n = 0;
    try {
      for (var i = doc.swatchGroups.length - 1; i >= 0; i--) {
        try {
          var gr = doc.swatchGroups[i], gn = "";
          try { gn = gr.name; } catch (e) {}
          if (!gn) continue;
          var sws = null; try { sws = gr.getAllSwatches(); } catch (e) {}
          if (sws && sws.length === 0) { try { gr.remove(); n++; } catch (e) {} }
        } catch (e) {}
      }
    } catch (e) {}
    return n;
  }


  // ===== 0.4.0 — ajudantes partilhados (Illustrator) =====
  function multiCorIL(fc) {
    try {
      if (!fc || fc.typename !== "CMYKColor" || fc.black >= 70) return false;
      var z = 0; if (fc.cyan > 0) z++; if (fc.magenta > 0) z++; if (fc.yellow > 0) z++; if (fc.black > 0) z++;
      return z >= 2;
    } catch (e) { return false; }
  }
  function rgbAproxV(c) {
    try {
      if (!c) return null;
      var tn = c.typename;
      if (tn === "SpotColor") { try { return rgbAproxV(c.spot.color); } catch (e) { return null; } }
      if (tn === "RGBColor") return [c.red, c.green, c.blue];
      if (tn === "CMYKColor") { var k = c.black / 100; return [255 * (1 - c.cyan / 100) * (1 - k), 255 * (1 - c.magenta / 100) * (1 - k), 255 * (1 - c.yellow / 100) * (1 - k)]; }
      if (tn === "GrayColor") { var v = 255 * (1 - c.gray / 100); return [v, v, v]; }
    } catch (e) {}
    return null;
  }
  function ehPretoV(c) {
    var rgb = rgbAproxV(c); if (!rgb) return false;
    var mx = Math.max(rgb[0], Math.max(rgb[1], rgb[2])), mn = Math.min(rgb[0], Math.min(rgb[1], rgb[2]));
    return (mx <= 65 && (mx - mn) <= 22);
  }
  // Nomes das amostras que não estão a ser usadas (mesma regra de «limparNaoUsadas», sem remover).
  function nomesNaoUsadas(doc) {
    var used = {}, usedGrad = {}, usedPat = {}, nomes = [];
    function mark(c) {
      try {
        if (!c) return;
        var tn = c.typename;
        if (tn === "GradientColor") { try { usedGrad[c.gradient.name] = true; } catch (e) {} return; }
        if (tn === "PatternColor") { try { usedPat[c.pattern.name] = true; } catch (e) {} return; }
        var k = corKey(c); if (k) used[k] = true;
      } catch (e) {}
    }
    try { for (var i = 0; i < doc.pathItems.length; i++) { var p = doc.pathItems[i]; try { if (p.filled) mark(p.fillColor); } catch (e) {} try { if (p.stroked) mark(p.strokeColor); } catch (e) {} } } catch (e) {}
    try { for (var j = 0; j < doc.compoundPathItems.length; j++) { try { var pp = doc.compoundPathItems[j].pathItems; for (var k2 = 0; k2 < pp.length; k2++) { try { if (pp[k2].filled) mark(pp[k2].fillColor); } catch (e) {} try { if (pp[k2].stroked) mark(pp[k2].strokeColor); } catch (e) {} } } catch (e) {} } } catch (e) {}
    try { for (var t = 0; t < doc.textFrames.length; t++) { try { var ca = doc.textFrames[t].textRange.characterAttributes; try { mark(ca.fillColor); } catch (e) {} try { mark(ca.strokeColor); } catch (e) {} } catch (e) {} } } catch (e) {}
    try {
      for (var s = 0; s < doc.swatches.length; s++) {
        try {
          var sw = doc.swatches[s], nm = sw.name;
          if (!nm || nm === "[None]" || nm === "[Nenhuma]" || nm === "[Registration]" || nm === "[Registo]") continue;
          var col = sw.color, tn2 = col ? col.typename : "";
          if (tn2 === "GradientColor") { try { if (col.gradient && !usedGrad[col.gradient.name]) nomes.push(nm); } catch (e) {} continue; }
          if (tn2 === "PatternColor") { try { if (col.pattern && !usedPat[col.pattern.name]) nomes.push(nm); } catch (e) {} continue; }
          if (tn2 === "NoColor" || tn2 === "") continue;
          if (ehRegistoAp(col)) continue;
          var key = corKey(col);
          if (key && !used[key]) nomes.push(nm);
        } catch (e) {}
      }
    } catch (e) {}
    return nomes;
  }


  // ===== 0.5.0 — margem de segurança e objetos fora das pranchetas (Illustrator) =====
  // Caixas de texto com texto a menos de mPt pontos do limite da prancheta.
  function achaMargemIL(doc, mPt) {
    var r = [], tfs = doc.textFrames, abs = doc.artboards;
    for (var i = 0; i < tfs.length; i++) {
      try {
        var tf = tfs[i], ct = ""; try { ct = String(tf.contents); } catch (e) {}
        if (!/[^\s ]/.test(ct)) continue;
        var b = tf.visibleBounds, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, ar = null;
        for (var a = 0; a < abs.length; a++) {
          var rr = abs[a].artboardRect;
          if (cx >= rr[0] && cx <= rr[2] && cy <= rr[1] && cy >= rr[3]) { ar = rr; break; }
        }
        if (!ar) continue;
        var xMin = ar[0] + mPt, xMax = ar[2] - mPt, yMax = ar[1] - mPt, yMin = ar[3] + mPt;
        var dx = 0, dy = 0;
        if (b[0] < xMin) dx = xMin - b[0]; else if (b[2] > xMax) dx = xMax - b[2];
        if (b[1] > yMax) dy = yMax - b[1]; else if (b[3] < yMin) dy = yMin - b[3];
        var perto = (b[0] < xMin - 0.1) || (b[2] > xMax + 0.1) || (b[1] > yMax + 0.1) || (b[3] < yMin - 0.1);
        if (!perto) continue;
        var cabe = (b[0] + dx >= xMin - 0.1) && (b[2] + dx <= xMax + 0.1) && (b[1] + dy <= yMax + 0.1) && (b[3] + dy >= yMin - 0.1);
        r.push({ tf: tf, dx: dx, dy: dy, cabe: cabe });
      } catch (e) {}
    }
    return r;
  }
  // Objetos (de topo) que não tocam nenhuma prancheta: visíveis, em camadas visíveis que imprimem.
  function achaForaIL(doc) {
    var r = [], abs = doc.artboards;
    function varre(layer) {
      try { if (!layer.visible) return; } catch (e) {}
      try { if (layer.printable === false) return; } catch (e) {}
      try {
        var pis = layer.pageItems;
        for (var p = 0; p < pis.length; p++) {
          try {
            var it = pis[p];
            if (it.hidden) continue;
            try { if (it.guides) continue; } catch (e) {}
            var bf = it.visibleBounds, dentro = false;
            for (var k = 0; k < abs.length; k++) {
              var rf = abs[k].artboardRect;
              if (!(bf[2] < rf[0] || bf[0] > rf[2] || bf[1] < rf[3] || bf[3] > rf[1])) { dentro = true; break; }
            }
            if (!dentro) r.push(it);
          } catch (e) {}
        }
      } catch (e) {}
      try { for (var s2 = 0; s2 < layer.layers.length; s2++) varre(layer.layers[s2]); } catch (e) {}
    }
    for (var l = 0; l < doc.layers.length; l++) varre(doc.layers[l]);
    return r;
  }


  // ===== 0.6.0 — fontes (Illustrator) =====
  // Nome da fonte de uma palavra ("?" se não der para ler).
  function nomeFonteIL(w) { try { var n = w.characterAttributes.textFont.name; return n ? n : "?"; } catch (e) { return "?"; } }
  // Troca a fonte "orig" por "dest" (objeto TextFont) em todas as palavras que a usam.
  function trocaFonteIL(doc, orig, dest) {
    var n = 0, tfs = doc.textFrames;
    for (var i = 0; i < tfs.length; i++) {
      try {
        var tf = tfs[i], ct = ""; try { ct = String(tf.contents); } catch (e) {}
        if (!/[^\s ]/.test(ct)) continue;
        var ws = tf.textRange.words;
        for (var k = 0; k < ws.length; k++) {
          try { if (nomeFonteIL(ws[k]) === orig) { ws[k].characterAttributes.textFont = dest; n++; } } catch (e) {}
        }
      } catch (e) {}
    }
    return n;
  }


  // ===== 0.7.0 — branco, texto branco pequeno e sangria curta (Illustrator) =====
  function ehBrancoAp(c) {
    try {
      if (!c) return false;
      var tn = c.typename;
      if (tn === "CMYKColor") return c.cyan < 0.5 && c.magenta < 0.5 && c.yellow < 0.5 && c.black < 0.5;
      if (tn === "RGBColor") return c.red >= 250 && c.green >= 250 && c.blue >= 250;
      if (tn === "GrayColor") return c.gray < 0.5;
      // Cor global (amostra): branca se o tom for 0 por cento ou se a cor-base for branca.
      if (tn === "SpotColor") { if (c.tint < 0.5) return true; return ehBrancoAp(c.spot.color); }
    } catch (e) {}
    return false;
  }
  // Objetos (e texto) brancos com sobreimpressão ligada.
  function achaBrancoOverIL(doc) {
    var r = [];
    try { for (var i = 0; i < doc.pathItems.length; i++) { try { var p = doc.pathItems[i]; if (p.filled && p.fillOverprint === true && ehBrancoAp(p.fillColor)) r.push({ it: p, txt: false }); } catch (e) {} } } catch (e) {}
    try { for (var t = 0; t < doc.textFrames.length; t++) { try { var ca = doc.textFrames[t].textRange.characterAttributes; if (ca.overprintFill === true && ehBrancoAp(ca.fillColor)) r.push({ it: doc.textFrames[t], txt: true }); } catch (e) {} } } catch (e) {}
    return r;
  }
  // Caixas de texto branco abaixo de lim pt (tamanho uniforme).
  function achaTextoBrancoIL(doc, lim) {
    var r = [];
    for (var i = 0; i < doc.textFrames.length; i++) {
      try {
        var tf = doc.textFrames[i], ct = ""; try { ct = String(tf.contents); } catch (e) {}
        if (!/[^\s ]/.test(ct)) continue;
        var ca = tf.textRange.characterAttributes, sz = ca.size;
        if (sz && sz < lim && ehBrancoAp(ca.fillColor)) r.push(tf);
      } catch (e) {}
    }
    return r;
  }
  // Elementos que tocam o limite da prancheta mas não passam sMm mm para lá. Devolve também quanto falta em cada lado (pt).
  function achaNaoSangraIL(doc, sMm) {
    var r = [], sPt = sMm * 72 / 25.4, abs = doc.artboards, eps = 0.5, cand = [];
    try { for (var c1 = 0; c1 < doc.pathItems.length && c1 < 4000; c1++) { var p1 = doc.pathItems[c1]; try { if (p1.filled && !p1.guides && !p1.clipping && !p1.hidden) cand.push(p1); } catch (e) {} } } catch (e) {}
    try { for (var c2 = 0; c2 < doc.placedItems.length; c2++) cand.push(doc.placedItems[c2]); } catch (e) {}
    try { for (var c3 = 0; c3 < doc.rasterItems.length; c3++) cand.push(doc.rasterItems[c3]); } catch (e) {}
    for (var i = 0; i < cand.length; i++) {
      try {
        var it = cand[i], gb = it.geometricBounds, cx = (gb[0] + gb[2]) / 2, cy = (gb[1] + gb[3]) / 2, ar = null;
        for (var a = 0; a < abs.length; a++) { var rr = abs[a].artboardRect; if (cx >= rr[0] && cx <= rr[2] && cy <= rr[1] && cy >= rr[3]) { ar = rr; break; } }
        if (!ar) continue;
        var eL = 0, eR = 0, eT = 0, eB = 0, falta = false;
        if (gb[0] <= ar[0] + eps) { var bL = ar[0] - gb[0]; if (bL < sPt - 0.3) { eL = sPt - bL; falta = true; } }
        if (gb[2] >= ar[2] - eps) { var bR = gb[2] - ar[2]; if (bR < sPt - 0.3) { eR = sPt - bR; falta = true; } }
        if (gb[1] >= ar[1] - eps) { var bT = gb[1] - ar[1]; if (bT < sPt - 0.3) { eT = sPt - bT; falta = true; } }
        if (gb[3] <= ar[3] + eps) { var bB = ar[3] - gb[3]; if (bB < sPt - 0.3) { eB = sPt - bB; falta = true; } }
        if (falta) r.push({ it: it, eL: eL, eR: eR, eT: eT, eB: eB });
      } catch (e) {}
    }
    return r;
  }

  $.global.__verificadorAplicar = function (tipo, nome) {
    try {
      if (app.documents.length === 0) return J({ ok: false, erro: "Nenhum documento aberto." });
      var doc = app.activeDocument;

      // Compatibilidade: se o painel aberto ainda tiver nomes antigos em memória
      // (acontece quando não foi reaberto depois de uma atualização), traduz para os novos.
      var ALIAS = {
        "limparCores": "limparCoresNaoUsadas",
        "corGlobalProcesso": "corParaGlobal",
        "corGlobalParaCMYK": "corParaGlobal",
        "corSemGlobal": "corParaGlobal",
        "pretoRico": "pretoRicoParaK100",
        "registoUsado": "registoParaK100"
      };
      if (ALIAS.hasOwnProperty(tipo)) tipo = ALIAS[tipo];

      if (tipo === "corParaCMYK" || tipo === "corParaRGB" || tipo === "pretoParaK100") {
        var sw = achaSwatch(doc, nome);
        if (!sw) return J({ ok: false, erro: "Amostra não encontrada: " + nome });
        var col = sw.color;

        if (tipo === "corParaCMYK") {
          if (!col || col.typename !== "RGBColor") return J({ ok: false, erro: "A amostra já não está em RGB." });
          var cmyk = rgbParaCmyk(col.red, col.green, col.blue);
          var cc = new CMYKColor(); cc.cyan = cmyk[0]; cc.magenta = cmyk[1]; cc.yellow = cmyk[2]; cc.black = cmyk[3];
          sw.color = cc; return J({ ok: true });
        }
        if (tipo === "corParaRGB") {
          if (!col || col.typename !== "CMYKColor") return J({ ok: false, erro: "A amostra já não está em CMYK." });
          var rgb = cmykParaRgb(col.cyan, col.magenta, col.yellow, col.black);
          var rc = new RGBColor(); rc.red = rgb[0]; rc.green = rgb[1]; rc.blue = rgb[2];
          sw.color = rc; return J({ ok: true });
        }
        if (tipo === "pretoParaK100") {
          var kc = new CMYKColor(); kc.cyan = 0; kc.magenta = 0; kc.yellow = 0; kc.black = 100;
          sw.color = kc; return J({ ok: true });
        }
      }

      // Cor direta (Pantone) → processo real. corDiretaParaProcesso → CMYK (quadricromia);
      // corDiretaParaRGB → RGB. Lê a cor por baixo do spot (CMYK/RGB/Lab), recolore os
      // objetos que a usam (respeitando o tom de cada um) e converte a amostra em processo
      // puro (não-global). Assim o aspeto mantém-se e a cor passa a separar em processo.
      if (tipo === "corDiretaParaProcesso" || tipo === "corDiretaParaRGB") {
        var swD = achaSwatch(doc, nome);
        if (!swD) return J({ ok: false, erro: "Amostra não encontrada: " + nome });
        var colD = swD.color;
        if (!colD || colD.typename !== "SpotColor") return J({ ok: false, erro: "A amostra já não é cor direta." });
        var spotD = null; try { spotD = colD.spot; } catch (e) {}
        if (!spotD) return J({ ok: false, erro: "Cor direta não encontrada." });
        var spNameD = spotD.name;
        var baseD = spotD.color, baseTnD = baseD ? baseD.typename : "";
        var querRGB = (tipo === "corDiretaParaRGB");
        function baseRGBd() {
          if (baseTnD === "RGBColor") return [baseD.red, baseD.green, baseD.blue];
          if (baseTnD === "CMYKColor") return cmykParaRgb(baseD.cyan, baseD.magenta, baseD.yellow, baseD.black);
          if (baseTnD === "LabColor") { try { return labParaRgb(baseD.l, baseD.a, baseD.b); } catch (e) { return [0, 0, 0]; } }
          if (baseTnD === "GrayColor") { var v = Math.round(255 - 255 * baseD.gray / 100); return [v, v, v]; }
          return [0, 0, 0];
        }
        function baseCMYKd() {
          if (baseTnD === "CMYKColor") return [baseD.cyan, baseD.magenta, baseD.yellow, baseD.black];
          var rb = baseRGBd(); return rgbParaCmyk(rb[0], rb[1], rb[2]);
        }
        function puraD(tint) {
          var f = (tint === undefined || tint === null) ? 1 : (tint / 100);
          if (querRGB) { var rb = baseRGBd(); var rc = new RGBColor(); rc.red = 255 - (255 - rb[0]) * f; rc.green = 255 - (255 - rb[1]) * f; rc.blue = 255 - (255 - rb[2]) * f; return rc; }
          var cb = baseCMYKd(); var cc = new CMYKColor(); cc.cyan = cb[0] * f; cc.magenta = cb[1] * f; cc.yellow = cb[2] * f; cc.black = cb[3] * f; return cc;
        }
        function recolorD(it) {
          try { if (it.filled && it.fillColor && it.fillColor.typename === "SpotColor" && it.fillColor.spot && it.fillColor.spot.name === spNameD) it.fillColor = puraD(it.fillColor.tint); } catch (e) {}
          try { if (it.stroked && it.strokeColor && it.strokeColor.typename === "SpotColor" && it.strokeColor.spot && it.strokeColor.spot.name === spNameD) it.strokeColor = puraD(it.strokeColor.tint); } catch (e) {}
        }
        try { for (var di = 0; di < doc.pathItems.length; di++) recolorD(doc.pathItems[di]); } catch (e) {}
        try { for (var dj = 0; dj < doc.compoundPathItems.length; dj++) { var dpp = doc.compoundPathItems[dj].pathItems; for (var dk = 0; dk < dpp.length; dk++) recolorD(dpp[dk]); } } catch (e) {}
        try {
          for (var dt = 0; dt < doc.textFrames.length; dt++) {
            try {
              var dca = doc.textFrames[dt].textRange.characterAttributes;
              try { if (dca.fillColor && dca.fillColor.typename === "SpotColor" && dca.fillColor.spot && dca.fillColor.spot.name === spNameD) dca.fillColor = puraD(dca.fillColor.tint); } catch (e) {}
              try { if (dca.strokeColor && dca.strokeColor.typename === "SpotColor" && dca.strokeColor.spot && dca.strokeColor.spot.name === spNameD) dca.strokeColor = puraD(dca.strokeColor.tint); } catch (e) {}
            } catch (e) {}
          }
        } catch (e) {}
        // Converter a própria amostra em processo puro. Se não bastar, substituir.
        try { swD.color = puraD(100); } catch (e) {}
        var aindaSpot = false; try { aindaSpot = (swD.color.typename === "SpotColor"); } catch (e) {}
        if (aindaSpot) {
          try { swD.remove(); } catch (e) {}
          try { var nsD = doc.swatches.add(); nsD.color = puraD(100); nsD.name = spNameD; } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        return J({ ok: true, via: querRGB ? "rgb" : "cmyk" });
      }

      // Ligar o "Global" em todas as cores de processo (CMYK e RGB) que ainda não o têm.
      // Fica como no InDesign: editar a amostra muda em todos os objetos. Converte cada
      // amostra em global (Spot + PROCESS) e religa os objetos por valor. As cores
      // diretas/Pantone (SpotColor+SPOT) e as do sistema ficam de fora.
      if (tipo === "corParaGlobal") {
        function keyCor(c) {
          try {
            if (!c) return null;
            if (c.typename === "CMYKColor") return "C" + Math.round(c.cyan) + "," + Math.round(c.magenta) + "," + Math.round(c.yellow) + "," + Math.round(c.black);
            if (c.typename === "RGBColor") return "R" + Math.round(c.red) + "," + Math.round(c.green) + "," + Math.round(c.blue);
          } catch (e) {}
          return null;
        }
        function ehSistema(n) {
          var b = ("" + n).toLowerCase().replace(/^\[|\]$/g, "");
          return (b === "none" || b === "nenhuma" || b === "registration" || b === "registo" || b === "paper" || b === "papel" || b === "");
        }
        // 1) Recolher as cores elegíveis (processo não-global) e os seus valores.
        var alvos = [];
        try {
          for (var gi = 0; gi < doc.swatches.length; gi++) {
            try {
              var gsw = doc.swatches[gi], gnm = gsw.name;
              if (!gnm || ehSistema(gnm)) continue;
              var gcol = gsw.color, gtn = gcol ? gcol.typename : "";
              if (gtn !== "CMYKColor" && gtn !== "RGBColor") continue; // já global/Pantone/outro
              var gk = keyCor(gcol); if (!gk) continue;
              var gvals = (gtn === "CMYKColor") ? [gcol.cyan, gcol.magenta, gcol.yellow, gcol.black] : [gcol.red, gcol.green, gcol.blue];
              alvos.push({ nome: gnm, tn: gtn, vals: gvals, key: gk });
            } catch (e) {}
          }
        } catch (e) {}
        if (alvos.length === 0) return J({ ok: true, ligadas: 0 });
        // 2) Converter cada amostra em global (Spot + PROCESS). Objetos mantêm a cor por valor.
        var mapa = {}, ligadas = 0;
        for (var a = 0; a < alvos.length; a++) {
          try {
            var al = alvos[a], old = achaSwatch(doc, al.nome);
            if (old) { try { old.remove(); } catch (e) {} }
            var baseCol;
            if (al.tn === "CMYKColor") { baseCol = new CMYKColor(); baseCol.cyan = al.vals[0]; baseCol.magenta = al.vals[1]; baseCol.yellow = al.vals[2]; baseCol.black = al.vals[3]; }
            else { baseCol = new RGBColor(); baseCol.red = al.vals[0]; baseCol.green = al.vals[1]; baseCol.blue = al.vals[2]; }
            var sp = doc.spots.add();
            try { sp.colorType = ColorModel.PROCESS; } catch (e) {}
            try { sp.color = baseCol; } catch (e) {}
            try { sp.name = al.nome; } catch (e) {}
            mapa[al.key] = sp;
            ligadas++;
          } catch (e) {}
        }
        // 3) Religar os objetos: cada cor por valor passa a apontar para a amostra global.
        function aplicaG(c) {
          try { var k = keyCor(c); if (!k || !mapa[k]) return null; var sc = new SpotColor(); sc.spot = mapa[k]; sc.tint = 100; return sc; } catch (e) {}
          return null;
        }
        function religa(it) {
          try { if (it.filled) { var nf = aplicaG(it.fillColor); if (nf) it.fillColor = nf; } } catch (e) {}
          try { if (it.stroked) { var ns = aplicaG(it.strokeColor); if (ns) it.strokeColor = ns; } } catch (e) {}
        }
        try { for (var oi = 0; oi < doc.pathItems.length; oi++) religa(doc.pathItems[oi]); } catch (e) {}
        try { for (var oj = 0; oj < doc.compoundPathItems.length; oj++) { var opp = doc.compoundPathItems[oj].pathItems; for (var ok = 0; ok < opp.length; ok++) religa(opp[ok]); } } catch (e) {}
        try {
          for (var ot = 0; ot < doc.textFrames.length; ot++) {
            try {
              var oca = doc.textFrames[ot].textRange.characterAttributes;
              try { var tf2 = aplicaG(oca.fillColor); if (tf2) oca.fillColor = tf2; } catch (e) {}
              try { var ts2 = aplicaG(oca.strokeColor); if (ts2) oca.strokeColor = ts2; } catch (e) {}
            } catch (e) {}
          }
        } catch (e) {}
        try { app.redraw(); } catch (e) {}
        return J({ ok: true, ligadas: ligadas });
      }

      // Unir os pretos num só (K100). Deteta pretos pelo VALOR (escuro e neutro),
      // recolore os objetos para K100 e funde as amostras pretas numa só ("Black").
      if (tipo === "unirPretos") {
        // Preto GLOBAL (tudo global): uma só amostra K100 Spot+PROCESS.
        var spK = achaSpotK100(doc);
        function rgbAproxP(c) {
          try {
            if (!c) return null;
            var tn = c.typename;
            if (tn === "SpotColor") { try { return rgbAproxP(c.spot.color); } catch (e) { return null; } }
            if (tn === "RGBColor") return [c.red, c.green, c.blue];
            if (tn === "CMYKColor") { var k = c.black / 100; return [255 * (1 - c.cyan / 100) * (1 - k), 255 * (1 - c.magenta / 100) * (1 - k), 255 * (1 - c.yellow / 100) * (1 - k)]; }
            if (tn === "GrayColor") { var v = 255 * (1 - c.gray / 100); return [v, v, v]; }
          } catch (e) {}
          return null;
        }
        function ehPretoP(c) {
          var rgb = rgbAproxP(c); if (!rgb) return false;
          var mx = Math.max(rgb[0], Math.max(rgb[1], rgb[2])), mn = Math.min(rgb[0], Math.min(rgb[1], rgb[2]));
          return (mx <= 65 && (mx - mn) <= 22);
        }
        // Já é o nosso preto global? (não voltar a pintar)
        function ehPretoGlobal(c) { try { return c && c.typename === "SpotColor" && c.spot === spK; } catch (e) { return false; } }
        function trataP(it) {
          try { if (it.filled && !ehRegistoAp(it.fillColor) && ehPretoP(it.fillColor) && !ehPretoGlobal(it.fillColor)) it.fillColor = corPretoGlobal(doc, spK); } catch (e) {}
          try { if (it.stroked && !ehRegistoAp(it.strokeColor) && ehPretoP(it.strokeColor) && !ehPretoGlobal(it.strokeColor)) it.strokeColor = corPretoGlobal(doc, spK); } catch (e) {}
        }
        try { for (var pi = 0; pi < doc.pathItems.length; pi++) trataP(doc.pathItems[pi]); } catch (e) {}
        try { for (var pj = 0; pj < doc.compoundPathItems.length; pj++) { var ppp = doc.compoundPathItems[pj].pathItems; for (var pk = 0; pk < ppp.length; pk++) trataP(ppp[pk]); } } catch (e) {}
        try {
          for (var pt = 0; pt < doc.textFrames.length; pt++) {
            try {
              var pca = doc.textFrames[pt].textRange.characterAttributes;
              try { if (ehPretoP(pca.fillColor) && !ehPretoGlobal(pca.fillColor)) pca.fillColor = corPretoGlobal(doc, spK); } catch (e) {}
              try { if (ehPretoP(pca.strokeColor) && !ehPretoGlobal(pca.strokeColor)) pca.strokeColor = corPretoGlobal(doc, spK); } catch (e) {}
            } catch (e) {}
          }
        } catch (e) {}
        // Remove as OUTRAS amostras pretas (mantém só a nossa global).
        var unidas = 0;
        try {
          for (var sp = doc.swatches.length - 1; sp >= 0; sp--) {
            try {
              var spw = doc.swatches[sp], spn = spw.name, scol = spw.color;
              if (!spn || spn === "[None]" || spn === "[Nenhuma]") continue;
              if (ehRegistoAp(scol)) continue;
              if (scol && scol.typename === "SpotColor" && scol.spot === spK) continue; // mantém a global
              if (ehPretoP(scol)) { try { spw.remove(); unidas++; } catch (e) {} }
            } catch (e) {}
          }
        } catch (e) {}
        try { removeGruposVazios(doc); } catch (e) {}
        try { app.redraw(); } catch (e) {}
        return J({ ok: true, unidas: unidas });
      }

      // Cor [Registo] usada na arte → K100. Recolore os objetos/texto que usam a cor de registo.
      if (tipo === "registoParaK100") {
        var alvoR = corPretoGlobal(doc, achaSpotK100(doc)); // K100 GLOBAL (tudo global)
        function ehReg(c) { return ehRegistoAp(c); }
        var mudR = 0;
        function trataR(it) {
          try { if (it.filled && ehReg(it.fillColor)) { it.fillColor = alvoR; mudR++; } } catch (e) {}
          try { if (it.stroked && ehReg(it.strokeColor)) { it.strokeColor = alvoR; mudR++; } } catch (e) {}
        }
        try { for (var ri = 0; ri < doc.pathItems.length; ri++) trataR(doc.pathItems[ri]); } catch (e) {}
        try { for (var rj = 0; rj < doc.compoundPathItems.length; rj++) { var rpp = doc.compoundPathItems[rj].pathItems; for (var rk = 0; rk < rpp.length; rk++) trataR(rpp[rk]); } } catch (e) {}
        try {
          for (var rt = 0; rt < doc.textFrames.length; rt++) {
            try {
              var rca = doc.textFrames[rt].textRange.characterAttributes;
              try { if (ehReg(rca.fillColor)) { rca.fillColor = alvoR; mudR++; } } catch (e) {}
              try { if (ehReg(rca.strokeColor)) { rca.strokeColor = alvoR; mudR++; } } catch (e) {}
            } catch (e) {}
          }
        } catch (e) {}
        try { app.redraw(); } catch (e) {}
        return J({ ok: true, mudados: mudR });
      }

      // Preto rico em texto pequeno → K100. Só os caracteres pequenos e com preto rico.
      if (tipo === "pretoRicoParaK100") {
        var limPR = Number(nome); if (!limPR || limPR <= 0) limPR = 12;
        var alvoPR = corPretoGlobal(doc, achaSpotK100(doc)); // K100 GLOBAL (tudo global)
        function ehRico(c) { try { return c && c.typename === "CMYKColor" && c.black >= 70 && (c.cyan + c.magenta + c.yellow) >= 20; } catch (e) { return false; } }
        var mudPR = 0;
        for (var pt = 0; pt < doc.textFrames.length; pt++) {
          try {
            var ptf = doc.textFrames[pt], pchars = ptf.characters, plim = Math.min(pchars.length, 8000);
            for (var pci = 0; pci < plim; pci++) {
              try {
                var pca = pchars[pci].characterAttributes, psz = pca.size;
                if (psz && psz < limPR && ehRico(pca.fillColor)) { pca.fillColor = alvoPR; mudPR++; }
              } catch (e) {}
            }
          } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        return J({ ok: true, mudados: mudPR });
      }

      if (tipo === "limparCoresNaoUsadas") {
        return limparNaoUsadas(doc);
      }


      // ===== 0.4.0 — Alterar em todos os alertas =====
      // Documento em RGB → CMYK (o Illustrator converte as cores do documento).
      if (tipo === "docParaCMYK") {
        try { if (doc.documentColorSpace === DocumentColorSpace.CMYK) return J({ ok: true, mudados: 0 }); } catch (e) {}
        try { app.executeMenuCommand("doc-color-cmyk"); } catch (e) { return J({ ok: false, erro: "Não consegui mudar o modo de cor: " + e }); }
        // O Illustrator demora um instante a refletir a mudança: espera até ~3 s.
        var okCM = false;
        for (var espera = 0; espera < 10 && !okCM; espera++) {
          try { app.redraw(); } catch (e) {}
          try { $.sleep(300); } catch (e) {}
          try { okCM = (app.activeDocument.documentColorSpace === DocumentColorSpace.CMYK); } catch (e) {}
        }
        return okCM ? J({ ok: true, mudados: 1 }) : J({ ok: false, erro: "O Illustrator não mudou o modo de cor. Usa Ficheiro → Modo de cor do documento → CMYK." });
      }

      // Imagem em falta → escolhe o ficheiro e volta a ligar.
      if (tipo === "ligacao" || tipo === "ligacaoSubstituir") {
        var piA = null;
        for (var plA = 0; plA < doc.placedItems.length; plA++) {
          try {
            var cdA = doc.placedItems[plA], nmA = ""; try { nmA = cdA.file ? cdA.file.name : ""; } catch (e) {}
            if (nmA === nome) { piA = cdA; break; }
          } catch (e) {}
        }
        if (!piA) return J({ ok: false, erro: "Não encontrei a imagem «" + nome + "» no documento." });
        var flA = File.openDialog("Escolhe o ficheiro da imagem «" + nome + "»");
        if (!flA) return J({ ok: true, cancelado: true });
        try { piA.relink(flA); } catch (e) { return J({ ok: false, erro: String(e) }); }
        return J({ ok: true, mudados: 1 });
      }

      // Cobertura de tinta: baixa C, M e Y na mesma proporção até a soma caber no limite (o preto fica).
      // Só funciona em cores com «Global» (senão os objetos não acompanham a amostra).
      if (tipo === "tacReduzir") {
        var bT = String(nome).indexOf("|");
        var limT = parseFloat(String(nome).substring(0, bT)), nmT = String(nome).substring(bT + 1);
        if (bT < 0 || isNaN(limT)) return J({ ok: false, erro: "Pedido inválido." });
        var swT = achaSwatch(doc, nmT); if (!swT) return J({ ok: false, erro: "Amostra não encontrada: " + nmT });
        var cT = swT.color, spT = null, baseT = cT;
        if (cT.typename === "SpotColor") { try { spT = cT.spot; baseT = spT.color; } catch (e) {} }
        if (!baseT || baseT.typename !== "CMYKColor") return J({ ok: false, erro: "A amostra já não é CMYK." });
        var tc = baseT.cyan, tm = baseT.magenta, ty = baseT.yellow, tk = baseT.black;
        var corpoT = tc + tm + ty;
        if (corpoT + tk <= limT) return J({ ok: true, mudados: 0 });
        if (corpoT <= 0 || limT - tk <= 0) return J({ ok: false, erro: "Não dá para baixar sem mexer no preto — ajusta a amostra à mão." });
        if (!spT) return J({ ok: false, erro: "Esta cor não tem «Global». Liga o «Global» primeiro (cartão «cores sem Global») para a mudança chegar aos objetos." });
        var fT = (limT - tk) / corpoT;
        var ncT = new CMYKColor(); ncT.cyan = Math.floor(tc * fT); ncT.magenta = Math.floor(tm * fT); ncT.yellow = Math.floor(ty * fT); ncT.black = tk;
        try { spT.color = ncT; } catch (e) { return J({ ok: false, erro: String(e) }); }
        return J({ ok: true, mudados: 1 });
      }

      // Linhas finas → espessura mínima.
      if (tipo === "linhaFinaSubir") {
        var limLF = parseFloat(nome); if (isNaN(limLF) || limLF <= 0) limLF = 0.125;
        var nLF = 0;
        for (var iLF = 0; iLF < doc.pathItems.length; iLF++) {
          try {
            var pLF = doc.pathItems[iLF];
            if (pLF.stroked && pLF.strokeWidth > 0 && pLF.strokeWidth < limLF) { pLF.strokeWidth = limLF; nLF++; }
          } catch (e) {}
        }
        return J({ ok: true, mudados: nLF });
      }

      // Texto pequeno → tamanho mínimo. «texto2coresSubir» só mexe no texto a 2+ cores.
      if (tipo === "textoSubir" || tipo === "texto2coresSubir") {
        var limTX = parseFloat(nome); if (isNaN(limTX) || limTX <= 0) limTX = (tipo === "texto2coresSubir") ? 9 : 5;
        var soMCX = (tipo === "texto2coresSubir"), nTX = 0;
        for (var tx = 0; tx < doc.textFrames.length; tx++) {
          try {
            var tfx = doc.textFrames[tx], contx = ""; try { contx = String(tfx.contents); } catch (e) {}
            if (!/[^\s ]/.test(contx)) continue;
            var cax = tfx.textRange.characterAttributes, szx = 0; try { szx = cax.size; } catch (e) {}
            if (szx) {
              if (szx < limTX && (!soMCX || multiCorIL(cax.fillColor))) { cax.size = limTX; nTX++; }
            } else {
              var chx = tfx.characters, lcx = Math.min(chx.length, 4000);
              for (var cx = 0; cx < lcx; cx++) {
                try { var cax2 = chx[cx].characterAttributes, scx = cax2.size; if (scx && scx < limTX && (!soMCX || multiCorIL(cax2.fillColor))) { cax2.size = limTX; nTX++; } } catch (e) {}
              }
            }
          } catch (e) {}
        }
        return J({ ok: true, mudados: nTX });
      }


      // ===== 0.5.0 =====
      // Margem de segurança: move para dentro da margem as caixas de texto demasiado perto do limite.
      if (tipo === "margemAplicar") {
        var mmM = parseFloat(nome); if (isNaN(mmM) || mmM <= 0) mmM = 5;
        var lsM = achaMargemIL(doc, mmM * 72 / 25.4), nMov = 0, nNao = 0;
        for (var iM = 0; iM < lsM.length; iM++) {
          if (!lsM[iM].cabe) { nNao++; continue; }
          try { lsM[iM].tf.translate(lsM[iM].dx, lsM[iM].dy); nMov++; } catch (e) { nNao++; }
        }
        if (nMov === 0 && nNao > 0) return J({ ok: false, erro: "As caixas são largas demais para caber na margem (ou estão bloqueadas) — ajusta-as à mão." });
        return J({ ok: true, mudados: nMov, naoCabem: nNao });
      }

      // Objetos fora das pranchetas: apaga-os (Cmd+Z desfaz).
      if (tipo === "foraApagar") {
        var lsF = achaForaIL(doc), nAp = 0, nBloq = 0;
        for (var iF = lsF.length - 1; iF >= 0; iF--) { try { lsF[iF].remove(); nAp++; } catch (e) { nBloq++; } }
        if (nAp === 0 && nBloq > 0) return J({ ok: false, erro: "Os objetos estão bloqueados — desbloqueia a camada e tenta outra vez." });
        return J({ ok: true, mudados: nAp });
      }


      // ===== 0.6.0 =====
      // Fonte em falta: troca por outra fonte (já escolhida: nome = "origem|destino").
      if (tipo === "fonteTrocar") {
        var sepT = String(nome).indexOf("|");
        var origT = String(nome).substring(0, sepT), destT = String(nome).substring(sepT + 1), fdT = null;
        try { fdT = app.textFonts.getByName(destT); } catch (e) {}
        if (sepT < 0 || !fdT) return J({ ok: false, erro: "Não encontrei a fonte «" + destT + "» instalada." });
        return J({ ok: true, mudados: trocaFonteIL(doc, origT, fdT), destino: fdT.name });
      }
      // Fonte em falta: pergunta o nome da fonte nova e troca-a em todo o texto.
      if (tipo === "fonteProcurar") {
        var respF = null;
        try { respF = prompt("Escreve o nome da fonte que vai substituir «" + nome + "»\n(por exemplo: Myriad Pro Regular)", "", "Trocar fonte"); } catch (e) { return J({ ok: false, erro: "Não consegui abrir a pergunta. Usa Tipo → Procurar fonte." }); }
        if (respF === null || !/\S/.test(String(respF))) return J({ ok: true, cancelado: true });
        var qF = String(respF).toLowerCase().replace(/^\s+|\s+$/g, ""), melhorF = null, ptsF = 0;
        for (var fiF = 0; fiF < app.textFonts.length; fiF++) {
          try {
            var fF = app.textFonts[fiF], famF = String(fF.family).toLowerCase(), styF = String(fF.style).toLowerCase(), nmF = String(fF.name).toLowerCase(), fullF = famF + " " + styF, pF = 0;
            if (qF === fullF || qF === nmF) pF = 100;
            else if (famF === qF) pF = (styF === "regular" || styF === "roman" || styF === "normal") ? 90 : 80;
            else if (fullF.indexOf(qF) === 0) pF = 60;
            else if (famF.indexOf(qF) === 0) pF = 50;
            if (pF > ptsF) { ptsF = pF; melhorF = fF; if (pF === 100) break; }
          } catch (e) {}
        }
        if (!melhorF) return J({ ok: false, erro: "Não encontrei nenhuma fonte instalada chamada «" + respF + "»." });
        return J({ ok: true, mudados: trocaFonteIL(doc, String(nome), melhorF), destino: melhorF.name });
      }


      // ===== 0.7.0 =====
      // Branco com sobreimpressão → desliga a sobreimpressão.
      if (tipo === "brancoSobreimpressaoOff") {
        var lsBO = achaBrancoOverIL(doc), nBO = 0;
        for (var iBO = 0; iBO < lsBO.length; iBO++) {
          try {
            if (lsBO[iBO].txt) lsBO[iBO].it.textRange.characterAttributes.overprintFill = false;
            else lsBO[iBO].it.fillOverprint = false;
            nBO++;
          } catch (e) {}
        }
        return J({ ok: true, mudados: nBO });
      }

      // Texto branco pequeno → tamanho mínimo.
      if (tipo === "textoBrancoSubir") {
        var limTB = parseFloat(nome); if (isNaN(limTB) || limTB <= 0) limTB = 7;
        var lsTB = achaTextoBrancoIL(doc, limTB), nTB = 0;
        for (var iTB = 0; iTB < lsTB.length; iTB++) { try { lsTB[iTB].textRange.characterAttributes.size = limTB; nTB++; } catch (e) {} }
        return J({ ok: true, mudados: nTB });
      }

      // Elementos que não chegam à sangria → estica os lados que tocam o limite até à sangria (nome = mm).
      if (tipo === "naoSangraEsticar") {
        var mmNS = parseFloat(nome); if (isNaN(mmNS) || mmNS <= 0) mmNS = 3;
        var lsNS = achaNaoSangraIL(doc, mmNS), nNS = 0;
        for (var iNS = 0; iNS < lsNS.length; iNS++) {
          try {
            var dNS = lsNS[iNS], itNS = dNS.it;
            var L0 = itNS.left, T0 = itNS.top, W0 = itNS.width, H0 = itNS.height;
            itNS.width = W0 + dNS.eL + dNS.eR;
            itNS.height = H0 + dNS.eT + dNS.eB;
            itNS.left = L0 - dNS.eL;
            itNS.top = T0 + dNS.eT;
            nNS++;
          } catch (e) {}
        }
        return J({ ok: true, mudados: nNS });
      }

      return J({ ok: false, erro: "Correção desconhecida: " + tipo });
    } catch (e) {
      return J({ ok: false, erro: String(e) });
    }
  };

  // "Ver": seleciona no documento os objetos que usam uma amostra de cor.
  $.global.__verificadorVer = function (tipo, nome) {
    try {
      if (app.documents.length === 0) return J({ ok: false, erro: "Nenhum documento aberto." });
      var doc = app.activeDocument;

      // Aproxima a vista à seleção atual (senão a seleção fica fora do ecrã e não se vê).
      function zoomSelecao() {
        try {
          var sel = app.selection; if (!sel || !sel.length) return;
          var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, any = false;
          for (var i = 0; i < sel.length; i++) {
            try {
              var b = sel[i].geometricBounds; // [esq, topo, dir, fundo] (y para cima)
              if (b[0] < minX) minX = b[0]; if (b[2] > maxX) maxX = b[2];
              if (b[3] < minY) minY = b[3]; if (b[1] > maxY) maxY = b[1]; any = true;
            } catch (e) {}
          }
          if (!any) return;
          var v = doc.views[0];
          var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
          var bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
          var cur = 1; try { cur = v.zoom; } catch (e) {}
          var z;
          try { var vb = v.bounds; var vw = Math.max(1, vb[2] - vb[0]), vh = Math.max(1, vb[1] - vb[3]); z = cur * Math.min(vw / (bw * 1.8), vh / (bh * 1.8)); }
          catch (e) { z = Math.min(32, 500 / Math.max(bw, bh)); }
          if (z < 0.03) z = 0.03; if (z > 32) z = 32;
          try { v.zoom = z; } catch (e) {}
          try { v.centerPoint = [cx, cy]; } catch (e) {}
        } catch (e) {}
      }

      if (tipo === "amostra") {
        var sw = achaSwatch(doc, nome); if (!sw) return J({ ok: true, n: 0 });
        var key = corKey(sw.color);
        try { app.selection = null; } catch (e) {}
        var n = 0;
        function marcaSe(it) {
          var hit = false;
          try { if (it.filled && corKey(it.fillColor) === key) hit = true; } catch (e) {}
          try { if (!hit && it.stroked && corKey(it.strokeColor) === key) hit = true; } catch (e) {}
          if (hit) { try { it.selected = true; n++; } catch (e) {} }
        }
        try { for (var i = 0; i < doc.pathItems.length; i++) marcaSe(doc.pathItems[i]); } catch (e) {}
        // Texto: casa a cor do caractere e seleciona a caixa de texto.
        try {
          for (var t = 0; t < doc.textFrames.length; t++) {
            try {
              var ca = doc.textFrames[t].textRange.characterAttributes, hitT = false;
              try { if (corKey(ca.fillColor) === key) hitT = true; } catch (e) {}
              try { if (!hitT && corKey(ca.strokeColor) === key) hitT = true; } catch (e) {}
              if (hitT) { try { doc.textFrames[t].selected = true; n++; } catch (e) {} }
            } catch (e) {}
          }
        } catch (e) {}
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: n });
      }

      // Texto abaixo do corpo mínimo: seleciona as caixas de texto que têm texto pequeno.
      // nome = limite em pt (ou px); ignora caixas vazias/só-espaços.
      if (tipo === "textoPequeno") {
        var lim = Number(nome); if (!lim || lim <= 0) lim = 5;
        try { app.selection = null; } catch (e) {}
        var nt = 0;
        for (var tp = 0; tp < doc.textFrames.length; tp++) {
          try {
            var tf = doc.textFrames[tp];
            var cont = ""; try { cont = String(tf.contents); } catch (e) {}
            if (!/[^\s ]/.test(cont)) continue; // caixa vazia — ignora
            var pequeno = false, chars = tf.characters, lim2 = Math.min(chars.length, 6000);
            for (var ci = 0; ci < lim2; ci++) {
              try { var s = chars[ci].characterAttributes.size; if (s && s < lim) { pequeno = true; break; } } catch (e) {}
            }
            if (pequeno) { try { tf.selected = true; nt++; } catch (e) {} }
          } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nt });
      }

      // Linha fina: seleciona os traços abaixo do limite (nome = limite em pt) e aproxima.
      if (tipo === "linhaFina") {
        var limL = Number(nome); if (!limL || limL <= 0) limL = 0.125;
        try { app.selection = null; } catch (e) {}
        var nl = 0;
        for (var li = 0; li < doc.pathItems.length; li++) {
          try {
            var pl = doc.pathItems[li];
            if (pl.stroked && pl.strokeWidth > 0 && pl.strokeWidth < limL) { try { pl.selected = true; nl++; } catch (e) {} }
          } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nl });
      }

      // Cor [Registo] usada na arte: seleciona os objetos/texto com cor de registo.
      if (tipo === "registo") {
        function ehReg2(c) { return ehRegistoAp(c); }
        try { app.selection = null; } catch (e) {}
        var nr = 0;
        function marcaR(it) {
          var h = false;
          try { if (it.filled && ehReg2(it.fillColor)) h = true; } catch (e) {}
          try { if (!h && it.stroked && ehReg2(it.strokeColor)) h = true; } catch (e) {}
          if (h) { try { it.selected = true; nr++; } catch (e) {} }
        }
        try { for (var i = 0; i < doc.pathItems.length; i++) marcaR(doc.pathItems[i]); } catch (e) {}
        try {
          for (var t = 0; t < doc.textFrames.length; t++) {
            try { var ca = doc.textFrames[t].textRange.characterAttributes; if (ehReg2(ca.fillColor) || ehReg2(ca.strokeColor)) { doc.textFrames[t].selected = true; nr++; } } catch (e) {}
          }
        } catch (e) {}
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nr });
      }

      // Preto rico em texto pequeno: seleciona as caixas com texto pequeno em preto rico.
      if (tipo === "pretoRicoTexto") {
        var limP = Number(nome); if (!limP || limP <= 0) limP = 12;
        function ehRico2(c) { try { return c && c.typename === "CMYKColor" && c.black >= 70 && (c.cyan + c.magenta + c.yellow) >= 20; } catch (e) { return false; } }
        try { app.selection = null; } catch (e) {}
        var np = 0;
        for (var tpp = 0; tpp < doc.textFrames.length; tpp++) {
          try {
            var tfp = doc.textFrames[tpp], contp = ""; try { contp = String(tfp.contents); } catch (e) {}
            if (!/[^\s ]/.test(contp)) continue;
            var achouP = false, charsp = tfp.characters, limp2 = Math.min(charsp.length, 6000);
            for (var cip = 0; cip < limp2; cip++) {
              try { var cap = charsp[cip].characterAttributes; if (cap.size && cap.size < limP && ehRico2(cap.fillColor)) { achouP = true; break; } } catch (e) {}
            }
            if (achouP) { try { tfp.selected = true; np++; } catch (e) {} }
          } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: np });
      }


      // ===== 0.4.0 — Ver em todos os alertas =====
      // Modo de cor: abre «Configurar documento».
      if (tipo === "documento") {
        try { app.executeMenuCommand("document"); } catch (e) { return J({ ok: false, erro: "Não consegui abrir «Configurar documento»: " + e }); }
        return J({ ok: true, n: 1, msg: "Abri «Configurar documento»." });
      }

      // Imagem em falta: seleciona-a.
      if (tipo === "ligacao") {
        try { app.selection = null; } catch (e) {}
        var nLg = 0;
        for (var plV = 0; plV < doc.placedItems.length; plV++) {
          try {
            var pcV = doc.placedItems[plV], nmV = ""; try { nmV = pcV.file ? pcV.file.name : ""; } catch (e) {}
            if (nmV === nome) { pcV.selected = true; nLg++; }
          } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nLg, msg: nLg ? "Selecionei a imagem «" + nome + "»." : "Não encontrei a imagem «" + nome + "» no documento ativo." });
      }

      // Texto pequeno a 2+ cores: seleciona as caixas.
      if (tipo === "texto2cores") {
        var limV2 = Number(nome); if (!limV2 || limV2 <= 0) limV2 = 9;
        try { app.selection = null; } catch (e) {}
        var nV2 = 0;
        for (var tV2 = 0; tV2 < doc.textFrames.length; tV2++) {
          try {
            var tfV2 = doc.textFrames[tV2], cV2 = ""; try { cV2 = String(tfV2.contents); } catch (e) {}
            if (!/[^\s ]/.test(cV2)) continue;
            var hitV2 = false, chV2 = tfV2.characters, lV2 = Math.min(chV2.length, 4000);
            for (var iV2 = 0; iV2 < lV2; iV2++) {
              try { var aV2 = chV2[iV2].characterAttributes; if (aV2.size && aV2.size < limV2 && multiCorIL(aV2.fillColor)) { hitV2 = true; break; } } catch (e) {}
            }
            if (hitV2) { try { tfV2.selected = true; nV2++; } catch (e) {} }
          } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nV2, msg: nV2 ? "Selecionei o texto pequeno a cores." : "Não encontrei esse texto (pode ser de outro ficheiro — volta a Verificar)." });
      }

      // Cores sem «Global»: seleciona os objetos pintados com cores CMYK/RGB soltas.
      if (tipo === "semGlobal") {
        function soltaV(c) { try { return c && (c.typename === "CMYKColor" || c.typename === "RGBColor"); } catch (e) { return false; } }
        try { app.selection = null; } catch (e) {}
        var nSG = 0;
        for (var pSG = 0; pSG < doc.pathItems.length; pSG++) {
          try {
            var oSG = doc.pathItems[pSG], hSG = false;
            try { if (oSG.filled && soltaV(oSG.fillColor)) hSG = true; } catch (e) {}
            try { if (!hSG && oSG.stroked && soltaV(oSG.strokeColor)) hSG = true; } catch (e) {}
            if (hSG) { oSG.selected = true; nSG++; }
          } catch (e) {}
        }
        for (var tSG = 0; tSG < doc.textFrames.length; tSG++) {
          try { var cSG = doc.textFrames[tSG].textRange.characterAttributes; if (soltaV(cSG.fillColor) || soltaV(cSG.strokeColor)) { doc.textFrames[tSG].selected = true; nSG++; } } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nSG, msg: nSG ? "Selecionei " + nSG + " objeto(s) com cores sem «Global»." : "Nenhum objeto usa cores sem «Global» — só há amostras soltas. «Alterar» liga o «Global»." });
      }

      // Pretos a mais: seleciona os objetos pintados com algum preto (menos a cor de registo).
      if (tipo === "pretos") {
        try { app.selection = null; } catch (e) {}
        var nPT = 0;
        for (var pPT = 0; pPT < doc.pathItems.length; pPT++) {
          try {
            var oPT = doc.pathItems[pPT], hPT = false;
            try { if (oPT.filled && !ehRegistoAp(oPT.fillColor) && ehPretoV(oPT.fillColor)) hPT = true; } catch (e) {}
            try { if (!hPT && oPT.stroked && !ehRegistoAp(oPT.strokeColor) && ehPretoV(oPT.strokeColor)) hPT = true; } catch (e) {}
            if (hPT) { oPT.selected = true; nPT++; }
          } catch (e) {}
        }
        for (var tPT = 0; tPT < doc.textFrames.length; tPT++) {
          try { var cPT = doc.textFrames[tPT].textRange.characterAttributes; if ((!ehRegistoAp(cPT.fillColor) && ehPretoV(cPT.fillColor))) { doc.textFrames[tPT].selected = true; nPT++; } } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nPT, msg: nPT ? "Selecionei " + nPT + " objeto(s) pintados de preto." : "Nenhum objeto usa pretos — só há amostras a mais." });
      }

      // Amostras por usar: lista os nomes (não há como as «selecionar» no documento).
      if (tipo === "naoUsadas") {
        var nomesNU = nomesNaoUsadas(doc);
        var txtNU = nomesNU.slice(0, 6).join(", ") + (nomesNU.length > 6 ? "…" : "");
        return J({ ok: true, n: nomesNU.length, msg: nomesNU.length ? ("Por usar (" + nomesNU.length + "): " + txtNU) : "Não há amostras por usar." });
      }


      // ===== 0.5.0 =====
      // Margem de segurança: seleciona as caixas de texto demasiado perto do limite.
      if (tipo === "margemSeguranca") {
        var mmV = parseFloat(nome); if (isNaN(mmV) || mmV <= 0) mmV = 5;
        var lsMg = achaMargemIL(doc, mmV * 72 / 25.4), nMg = 0;
        try { app.selection = null; } catch (e) {}
        for (var iMg = 0; iMg < lsMg.length; iMg++) { try { lsMg[iMg].tf.selected = true; nMg++; } catch (e) {} }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nMg, msg: nMg ? "Selecionei " + nMg + " caixa(s) de texto a menos de " + mmV + " mm do limite da prancheta." : "Não encontrei texto tão perto do limite (pode ser de outro ficheiro — volta a Verificar)." });
      }

      // Objetos fora das pranchetas: seleciona-os e mostra-os.
      if (tipo === "foraPagina") {
        var lsFp = achaForaIL(doc), nFp = 0;
        try { app.selection = null; } catch (e) {}
        for (var iFp = 0; iFp < lsFp.length; iFp++) { try { lsFp[iFp].selected = true; nFp++; } catch (e) {} }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nFp, msg: nFp ? "Selecionei " + nFp + " objeto(s) fora das pranchetas." : "Não encontrei objetos fora das pranchetas (pode ser de outro ficheiro — volta a Verificar)." });
      }


      // ===== 0.6.0 =====
      // Fonte: seleciona as caixas de texto que usam essa fonte.
      if (tipo === "fonte") {
        try { app.selection = null; } catch (e) {}
        var nFo = 0;
        for (var tFo = 0; tFo < doc.textFrames.length; tFo++) {
          try {
            var tfFo = doc.textFrames[tFo], cFo = ""; try { cFo = String(tfFo.contents); } catch (e) {}
            if (!/[^\s ]/.test(cFo)) continue;
            var wsFo = tfFo.textRange.words, achou = false;
            for (var kFo = 0; kFo < wsFo.length && !achou; kFo++) {
              var nmFo = nomeFonteIL(wsFo[kFo]);
              if (nmFo === nome || (nome === "(fonte desconhecida)" && nmFo === "?")) achou = true;
            }
            if (achou) { tfFo.selected = true; nFo++; }
          } catch (e) {}
        }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nFo, msg: nFo ? "Selecionei " + nFo + " caixa(s) de texto com a fonte «" + nome + "»." : "Não encontrei texto com a fonte «" + nome + "» (pode ser de outro ficheiro — volta a Verificar)." });
      }


      // ===== 0.7.0 =====
      if (tipo === "brancoSobreimpressao") {
        var lsBV = achaBrancoOverIL(doc), nBV = 0;
        try { app.selection = null; } catch (e) {}
        for (var iBV = 0; iBV < lsBV.length; iBV++) { try { lsBV[iBV].it.selected = true; nBV++; } catch (e) {} }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nBV, msg: nBV ? "Selecionei " + nBV + " objeto(s) brancos com sobreimpressão." : "Não encontrei branco em sobreimpressão (pode ser de outro ficheiro — volta a Verificar)." });
      }
      if (tipo === "textoBrancoPequeno") {
        var limTV = parseFloat(nome); if (isNaN(limTV) || limTV <= 0) limTV = 7;
        var lsTV = achaTextoBrancoIL(doc, limTV), nTV = 0;
        try { app.selection = null; } catch (e) {}
        for (var iTV = 0; iTV < lsTV.length; iTV++) { try { lsTV[iTV].selected = true; nTV++; } catch (e) {} }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nTV, msg: nTV ? "Selecionei " + nTV + " caixa(s) de texto branco abaixo de " + limTV + " pt." : "Não encontrei esse texto (pode ser de outro ficheiro — volta a Verificar)." });
      }
      if (tipo === "naoSangra") {
        var mmNV = parseFloat(nome); if (isNaN(mmNV) || mmNV <= 0) mmNV = 3;
        var lsNV = achaNaoSangraIL(doc, mmNV), nNV = 0;
        try { app.selection = null; } catch (e) {}
        for (var iNV = 0; iNV < lsNV.length; iNV++) { try { lsNV[iNV].it.selected = true; nNV++; } catch (e) {} }
        try { app.redraw(); } catch (e) {}
        zoomSelecao();
        return J({ ok: true, n: nNV, msg: nNV ? "Selecionei " + nNV + " elemento(s) que tocam o limite mas não chegam à sangria de " + mmNV + " mm." : "Não encontrei elementos curtos de sangria (pode ser de outro ficheiro — volta a Verificar)." });
      }

      return J({ ok: false, erro: "Pedido desconhecido: " + tipo });
    } catch (e) {
      return J({ ok: false, erro: String(e) });
    }
  };

  "ok";
})();
