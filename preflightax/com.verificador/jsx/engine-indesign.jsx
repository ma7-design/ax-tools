/* Coletor InDesign — lê o documento aberto e devolve os FACTOS em JSON.
   ExtendScript é ES3 e não tem JSON nativo, por isso levamos um serializador
   mínimo (J). Tudo defensivo: um erro numa secção não derruba o resto. */
(function () {

  function esc(s) {
    s = String(s); var r = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i), n = s.charCodeAt(i);
      if (c === '"') r += '\\"';
      else if (c === '\\') r += '\\\\';
      else if (n < 32) r += ' ';
      else r += c;
    }
    return r;
  }
  function J(v) {
    if (v === null || v === undefined) return "null";
    var t = typeof v;
    if (t === "number") return isFinite(v) ? String(v) : "null";
    if (t === "boolean") return v ? "true" : "false";
    if (t === "string") return '"' + esc(v) + '"';
    if (v instanceof Array) { var a = []; for (var i = 0; i < v.length; i++) a.push(J(v[i])); return "[" + a.join(",") + "]"; }
    var o = []; for (var k in v) { if (v.hasOwnProperty(k)) o.push('"' + esc(k) + '":' + J(v[k])); } return "{" + o.join(",") + "}";
  }

  var out = { ok: true, host: "indesign", nome: "", factos: [] };
  var old = null;

  try {
    if (app.documents.length === 0) return J({ ok: false, erro: "Nenhum documento aberto no InDesign." });
    var doc = app.activeDocument;
    out.nome = doc.name;
    var F = out.factos;

    try { old = app.scriptPreferences.measurementUnit; app.scriptPreferences.measurementUnit = MeasurementUnits.MILLIMETERS; } catch (e) {}

    F.push({ tipo: "documento", nome: doc.name, paginas: doc.pages.length });
    F.push({ tipo: "paginas", paginas: doc.pages.length, verificarMultiplo4: (doc.pages.length > 2) });

    // Sangria (em mm, graças à unidade definida acima)
    try {
      var dp = doc.documentPreferences;
      F.push({
        tipo: "sangria",
        top: Number(dp.documentBleedTopOffset),
        bottom: Number(dp.documentBleedBottomOffset),
        left: Number(dp.documentBleedInsideOrLeftOffset),
        right: Number(dp.documentBleedOutsideOrRightOffset)
      });
    } catch (e) {}

    // Ligações das imagens
    try {
      for (var i = 0; i < doc.links.length; i++) {
        var lk = doc.links[i], estado = "ok", pag = "";
        try {
          if (lk.status == LinkStatus.LINK_MISSING) estado = "falta";
          else if (lk.status == LinkStatus.LINK_OUT_OF_DATE) estado = "desatualizada";
        } catch (e1) {}
        try { var pp = lk.parent.parentPage; if (pp) pag = "pág. " + pp.name; } catch (e2) {}
        F.push({ tipo: "ligacao", nome: lk.name, estado: estado, incorporada: false, pagina: pag });
      }
    } catch (e) {}

    // Imagens: resolução efetiva (effectivePpi é real no InDesign)
    try {
      var gs = doc.allGraphics;
      for (var j = 0; j < gs.length; j++) {
        var gp = gs[j], ppi = 0, nm = "imagem", pag2 = "";
        try { var ep = gp.effectivePpi; if (ep && ep.length) ppi = Math.min(ep[0], ep[1]); } catch (e3) {}
        try { if (gp.itemLink) nm = gp.itemLink.name; } catch (e4) {}
        try { var pp2 = gp.parentPage; if (pp2) pag2 = "pág. " + pp2.name; } catch (e5) {}
        if (ppi > 0) F.push({ tipo: "imagem", nome: nm, ppi: ppi, pagina: pag2 });
      }
    } catch (e) {}

    // Fontes (em falta, substituídas, Type 1)
    try {
      for (var k = 0; k < doc.fonts.length; k++) {
        var ft = doc.fonts[k], est = "ok", tp = "";
        try { if (ft.status == FontStatus.NOT_AVAILABLE) est = "indisponivel"; else if (ft.status == FontStatus.SUBSTITUTED) est = "substituida"; } catch (e6) {}
        try { if (ft.fontType == FontTypes.TYPE1) tp = "Type 1"; } catch (e7) {}
        F.push({ tipo: "fonte", nome: ft.name, estado: est, fontType: tp });
      }
    } catch (e) {}

    // Cores: diretas (Pantone) e RGB (importa para destinos de impressão).
    // Só contam as cores REALMENTE usadas na arte. As amostras de processo por
    // omissão do InDesign (Cyan/Magenta/Yellow…) ficam em doc.colors mesmo quando
    // não estão no painel Amostras nem são usadas — não devem ser assinaladas.
    try {
      var usadas = {};
      (function () {
        function marca(c) { try { if (c && c.isValid && c.name) usadas[c.name] = true; } catch (e) {} }
        function fs(col) { try { for (var i = 0; i < col.length; i++) { try { marca(col[i].fillColor); } catch (e) {} try { marca(col[i].strokeColor); } catch (e) {} } } catch (e) {} }
        try { fs(doc.allPageItems); } catch (e) {}
        try { for (var s = 0; s < doc.stories.length; s++) fs(doc.stories[s].textStyleRanges); } catch (e) {}
        try { fs(doc.paragraphStyles); fs(doc.characterStyles); fs(doc.objectStyles); fs(doc.cellStyles); fs(doc.tableStyles); } catch (e) {}
        try { for (var g = 0; g < doc.gradients.length; g++) { var st = doc.gradients[g].gradientStops; for (var j = 0; j < st.length; j++) marca(st[j].stopColor); } } catch (e) {}
        try { for (var s2 = 0; s2 < doc.stories.length; s2++) { var tbs = doc.stories[s2].tables; for (var t = 0; t < tbs.length; t++) fs(tbs[t].cells); } } catch (e) {}
        try { for (var ti = 0; ti < doc.tints.length; ti++) marca(doc.tints[ti].baseColor); } catch (e) {}
      })();
      for (var c = 0; c < doc.colors.length; c++) {
        var col = doc.colors[c], nome = "";
        try { nome = col.name; } catch (e8a) {}
        if (!nome || nome.charAt(0) === "[") continue; // ignora [Registo], [Papel], [Preto], etc.
        if (!usadas[nome]) continue; // não usada na arte — ignora (a limpeza de amostras trata disso)
        var low = nome.toLowerCase();
        if (low === "registration" || low === "registo" || low === "paper" || low === "papel" ||
            low === "none" || low === "nenhuma" || low === "black" || low === "preto") continue;
        try { if (col.model == ColorModel.REGISTRATION) continue; } catch (ereg) {}
        try { if (col.model == ColorModel.SPOT) F.push({ tipo: "corDireta", nome: nome }); } catch (e8b) {}
        try {
          if (col.space == ColorSpace.RGB) {
            var v = null; try { v = col.colorValue; } catch (evv) {}
            var ePreto = false;
            if (v && v.length >= 3) {
              var mx = Math.max(v[0], Math.max(v[1], v[2])), mn = Math.min(v[0], Math.min(v[1], v[2]));
              if (mx <= 50 && (mx - mn) <= 20) ePreto = true; // neutro e escuro => preto falso
            }
            if (ePreto) F.push({ tipo: "pretoFalso", nome: nome });
            else F.push({ tipo: "corRGB", nome: nome });
          }
        } catch (e8c) {}
        try { if (col.space == ColorSpace.CMYK) F.push({ tipo: "corCMYK", nome: nome }); } catch (e8d) {}
        try {
          if (col.space == ColorSpace.CMYK) {
            var cv = col.colorValue;
            if (cv && cv.length >= 4) {
              var tac = cv[0] + cv[1] + cv[2] + cv[3];
              if (tac > 280) F.push({ tipo: "tac", nome: nome, valor: Math.round(tac) });
            }
          }
        } catch (e8e) {}
      }
    } catch (e) {}

    // Texto em excesso (overset)
    try {
      for (var t = 0; t < doc.stories.length; t++) {
        if (doc.stories[t].overflows) F.push({ tipo: "overset", onde: "história " + (t + 1), historia: t });
      }
    } catch (e) {}

    // Espessura mínima de linha (lê strokeWeight em pontos)
    try {
      var u0 = app.scriptPreferences.measurementUnit;
      try { app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS; } catch (eu0) {}
      var itens = doc.allPageItems, minLin = 9999, nLin = 0;
      for (var li = 0; li < itens.length; li++) {
        try {
          var it = itens[li], sc = it.strokeColor;
          var temTraco = sc && sc.isValid && sc.name !== "None" && sc.name !== "[None]";
          var sw = it.strokeWeight;
          if (temTraco && sw > 0 && sw < 0.125) { nLin++; if (sw < minLin) minLin = sw; }
        } catch (e) {}
      }
      try { app.scriptPreferences.measurementUnit = u0; } catch (eu1) {}
      if (nLin > 0) F.push({ tipo: "linhaFina", pt: minLin, n: nLin });
    } catch (e) {}

    // Texto: corpo mínimo e preto rico em texto pequeno
    try {
      // IMPORTANTE: o tamanho do texto TEM de ser lido em PONTOS. Noutro ponto do motor
      // as unidades estão em milímetros, e aí pointSize vinha em mm (10 pt lia-se "3,5"),
      // marcando texto normal como minúsculo por engano. Forçamos pontos neste bloco.
      var uTxt = app.scriptPreferences.measurementUnit;
      try { app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS; } catch (eut) {}
      var minPt = 9999, pretos = {}, texto2min = 0;
      try {
      for (var si = 0; si < doc.stories.length; si++) {
        var ranges = doc.stories[si].textStyleRanges;
        for (var ri = 0; ri < ranges.length; ri++) {
          var rg = ranges[ri], ps = 0;
          try { ps = rg.pointSize; } catch (e) {}
          if (!ps) continue;
          // Ignora intervalos vazios/só-espaços (um "enter" ou espaço solto é invisível —
          // não é texto pequeno de verdade e não se consegue "Ver").
          var cont = ""; try { cont = String(rg.contents); } catch (e) {}
          if (!/[^\s ]/.test(cont)) continue;
          if (ps < minPt) minPt = ps;
          var fc = null; try { fc = rg.fillColor; } catch (e) {}
          if (fc && fc.isValid && fc.space == ColorSpace.CMYK) {
            var fv = fc.colorValue;
            if (fv && fv.length >= 4) {
              // preto rico em texto < 12 pt
              if (ps < 12 && fv[3] >= 70 && (fv[0] + fv[1] + fv[2]) >= 20) pretos[fc.name] = true;
              // texto a 2+ cores (não-preto) abaixo de 9 pt
              if (ps < 9 && fv[3] < 70) {
                var nz = 0; for (var q = 0; q < 4; q++) if (fv[q] > 0) nz++;
                if (nz >= 2 && (!texto2min || ps < texto2min)) texto2min = ps;
              }
            }
          }
        }
      }
      } finally { try { app.scriptPreferences.measurementUnit = uTxt; } catch (eut2) {} }
      // Reporta até 12 (ecrã usa 12 px; impressão usa 5 pt). O perfil decide em regras.js.
      if (minPt < 12) F.push({ tipo: "corpoMinimo", pt: Math.round(minPt * 10) / 10 });
      for (var pn in pretos) { if (pretos.hasOwnProperty(pn)) F.push({ tipo: "pretoRicoTexto", nome: pn }); }
      if (texto2min) F.push({ tipo: "texto2cores", pt: Math.round(texto2min * 10) / 10 });
    } catch (e) {}

    // Cor [Registo] usada na arte (só deve servir para marcas de impressão)
    try {
      var usouReg = false;
      var itR = doc.allPageItems;
      for (var ir = 0; ir < itR.length && !usouReg; ir++) {
        try {
          var itm = itR[ir];
          if ((itm.fillColor && itm.fillColor.isValid && itm.fillColor.name === "Registration") ||
              (itm.strokeColor && itm.strokeColor.isValid && itm.strokeColor.name === "Registration")) usouReg = true;
        } catch (e) {}
      }
      for (var sr = 0; sr < doc.stories.length && !usouReg; sr++) {
        var rrg = doc.stories[sr].textStyleRanges;
        for (var rj = 0; rj < rrg.length && !usouReg; rj++) {
          try {
            if ((rrg[rj].fillColor && rrg[rj].fillColor.isValid && rrg[rj].fillColor.name === "Registration") ||
                (rrg[rj].strokeColor && rrg[rj].strokeColor.isValid && rrg[rj].strokeColor.name === "Registration")) usouReg = true;
          } catch (e) {}
        }
      }
      if (usouReg) F.push({ tipo: "registoUsado" });
    } catch (e) {}

    // Branco em sobreimpressão (desaparece na impressão)
    try {
      var itB = doc.allPageItems, brancoOv = 0;
      for (var bi = 0; bi < itB.length; bi++) {
        try {
          var ob = itB[bi];
          if (ob.overprintFill === true) {
            var fcb = ob.fillColor;
            if (fcb && fcb.isValid) {
              var branco = false, fn = fcb.name;
              if (fn === "Paper" || fn === "[Paper]") branco = true;
              else {
                try {
                  var sb = fcb.space, vb = fcb.colorValue;
                  if (sb == ColorSpace.CMYK && vb && vb[0] === 0 && vb[1] === 0 && vb[2] === 0 && vb[3] === 0) branco = true;
                  else if (sb == ColorSpace.RGB && vb && vb[0] >= 250 && vb[1] >= 250 && vb[2] >= 250) branco = true;
                } catch (e) {}
              }
              if (branco) brancoOv++;
            }
          }
        } catch (e) {}
      }
      if (brancoOv > 0) F.push({ tipo: "brancoSobreimpressao", n: brancoOv });
    } catch (e) {}

    // Elementos/imagens que tocam o corte mas não chegam à sangria
    try {
      var dp2 = doc.documentPreferences;
      var blT = Number(dp2.documentBleedTopOffset), blB = Number(dp2.documentBleedBottomOffset),
          blL = Number(dp2.documentBleedInsideOrLeftOffset), blR = Number(dp2.documentBleedOutsideOrRightOffset);
      if (blT > 0 || blB > 0 || blL > 0 || blR > 0) {
        var itS = doc.allPageItems, naoSangra = 0, eps = 0.1;
        for (var gi = 0; gi < itS.length; gi++) {
          try {
            var it = itS[gi], pg = it.parentPage;
            if (!pg) continue;
            var temFill = false; try { var fcS = it.fillColor; temFill = fcS && fcS.isValid && fcS.name !== "None" && fcS.name !== "[None]"; } catch (e) {}
            var ehImg = false; try { ehImg = it.allGraphics && it.allGraphics.length > 0; } catch (e) {}
            if (!temFill && !ehImg) continue;
            var pb = pg.bounds, ib = it.geometricBounds; // [y1,x1,y2,x2] em mm
            var bad = false;
            if (ib[0] <= pb[0] + eps && ib[0] > (pb[0] - blT) + eps) bad = true; // topo
            if (ib[1] <= pb[1] + eps && ib[1] > (pb[1] - blL) + eps) bad = true; // esquerda
            if (ib[2] >= pb[2] - eps && ib[2] < (pb[2] + blB) - eps) bad = true; // baixo
            if (ib[3] >= pb[3] - eps && ib[3] < (pb[3] + blR) - eps) bad = true; // direita
            if (bad) naoSangra++;
          } catch (e) {}
        }
        if (naoSangra > 0) F.push({ tipo: "naoSangra", n: naoSangra });
      }
    } catch (e) {}

    // Margem de segurança: distância (em mm) das caixas de texto ao corte. O painel decide o limite.
    // Em páginas espelhadas não conta o lado da lombada.
    try {
      var facingM = false; try { facingM = doc.documentPreferences.facingPages; } catch (e) {}
      var distM = [], tfsM = doc.textFrames;
      for (var mi = 0; mi < tfsM.length; mi++) {
        try {
          var tfm = tfsM[mi], pgm = tfm.parentPage;
          if (!pgm) continue;
          var ctm = ""; try { ctm = String(tfm.contents); } catch (e) {}
          if (!/[^\s ]/.test(ctm)) continue;
          var pbm = pgm.bounds, ibm = tfm.geometricBounds, sidem = null;
          try { sidem = pgm.side; } catch (e) {}
          var dm = Math.min(ibm[0] - pbm[0], pbm[2] - ibm[2]);
          if (!(facingM && sidem == PageSideOptions.RIGHT_HAND)) dm = Math.min(dm, ibm[1] - pbm[1]);
          if (!(facingM && sidem == PageSideOptions.LEFT_HAND)) dm = Math.min(dm, pbm[3] - ibm[3]);
          if (dm < 20) distM.push(Math.round(dm * 10) / 10);
        } catch (e) {}
      }
      if (distM.length) { distM.sort(function (a, b) { return a - b; }); F.push({ tipo: "margemSeguranca", dist: distM.slice(0, 100) }); }
    } catch (e) {}

    // Objetos esquecidos fora da página (na área de trabalho): podem sair no PDF ou pesar.
    try {
      var nFora = 0, spsF = doc.spreads;
      for (var sf = 0; sf < spsF.length; sf++) {
        var itsF = spsF[sf].pageItems;
        for (var fi = 0; fi < itsF.length; fi++) {
          try {
            var oF = itsF[fi];
            if (oF.parentPage) continue;
            if (oF.visible === false) continue;
            try { if (oF.nonprinting === true) continue; } catch (e) {}
            try { if (oF.itemLayer && (oF.itemLayer.visible === false || oF.itemLayer.printable === false)) continue; } catch (e) {}
            nFora++;
          } catch (e) {}
        }
      }
      if (nFora > 0) F.push({ tipo: "foraPagina", n: nFora });
    } catch (e) {}

    // Texto branco pequeno: tamanhos (pt) do texto branco abaixo de 12 pt. O painel decide o limite.
    try {
      var uW = app.scriptPreferences.measurementUnit;
      try { app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS; } catch (eu) {}
      var ptsW = [];
      try {
        for (var sw = 0; sw < doc.stories.length; sw++) {
          var rgsW = doc.stories[sw].textStyleRanges;
          for (var rw = 0; rw < rgsW.length; rw++) {
            try {
              var rW = rgsW[rw], psW = rW.pointSize;
              if (typeof psW !== "number" || psW >= 12) continue;
              var ctW = ""; try { ctW = String(rW.contents); } catch (e) {}
              if (!/[^\s ]/.test(ctW)) continue;
              var fcW = rW.fillColor, brW = false;
              if (fcW && fcW.isValid) {
                var fnW = fcW.name;
                if (fnW === "Paper" || fnW === "[Paper]") brW = true;
                else { try { var spW = fcW.space, vW = fcW.colorValue; if (spW == ColorSpace.CMYK && vW && vW[0] === 0 && vW[1] === 0 && vW[2] === 0 && vW[3] === 0) brW = true; else if (spW == ColorSpace.RGB && vW && vW[0] >= 250 && vW[1] >= 250 && vW[2] >= 250) brW = true; } catch (e) {} }
              }
              if (brW) ptsW.push(Math.round(psW * 10) / 10);
            } catch (e) {}
          }
        }
      } finally { try { app.scriptPreferences.measurementUnit = uW; } catch (eu2) {} }
      if (ptsW.length) { ptsW.sort(function (a, b) { return a - b; }); F.push({ tipo: "textoBrancoPequeno", pts: ptsW.slice(0, 100) }); }
    } catch (e) {}

    // Informação (não são alertas): imagens em RGB e camadas ocultas com conteúdo.
    try {
      var nRGB = 0, gsR = doc.allGraphics;
      for (var gr = 0; gr < gsR.length; gr++) { try { if (String(gsR[gr].space).toUpperCase() === "RGB") nRGB++; } catch (e) {} }
      if (nRGB > 0) F.push({ tipo: "imagensRGB", n: nRGB });
    } catch (e) {}
    try {
      var nCO = 0;
      for (var lo = 0; lo < doc.layers.length; lo++) {
        try { var lyo = doc.layers[lo]; if (lyo.visible === false && lyo.allPageItems.length > 0) nCO++; } catch (e) {}
      }
      if (nCO > 0) F.push({ tipo: "camadasOcultas", n: nCO });
    } catch (e) {}

    // Só sugerir limpeza se houver MESMO amostras por usar (senão reaparecia sempre,
    // mesmo com "Corrigido"). Usa a API do InDesign, ignorando as reservadas ([…]).
    try {
      var temNaoUsada = false;
      var us = doc.unusedSwatches;
      for (var u = 0; u < us.length; u++) {
        try { var un = us[u].name; if (un && un.charAt(0) !== "[") { temNaoUsada = true; break; } } catch (e) {}
      }
      if (temNaoUsada) F.push({ tipo: "limparCores" });
    } catch (e) {}

  } catch (e) {
    return J({ ok: false, erro: String(e) });
  } finally {
    try { if (old !== null) app.scriptPreferences.measurementUnit = old; } catch (e) {}
  }

  return J(out);
})();
