/* Appliers InDesign — aplicam UMA correção no documento, só quando o utilizador
   confirma (Aplicar). Define $.global.__verificadorAplicar(tipo, nome) e devolve
   JSON {ok:true} ou {ok:false, erro}. Tudo no próprio InDesign, sem dependências. */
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
    var c = (1 - r - k) / (1 - k), m = (1 - g - k) / (1 - k), y = (1 - b - k) / (1 - k);
    return [Math.round(c * 100), Math.round(m * 100), Math.round(y * 100), Math.round(k * 100)];
  }
  function cmykParaRgb(c, m, y, k) {
    c = c / 100; m = m / 100; y = y / 100; k = k / 100;
    return [Math.round(255 * (1 - c) * (1 - k)), Math.round(255 * (1 - m) * (1 - k)), Math.round(255 * (1 - y) * (1 - k))];
  }


  // ===== 0.4.0 — ajudantes partilhados (InDesign) =====
  function comUnid(u, fn) {
    var antes = null;
    try { antes = app.scriptPreferences.measurementUnit; app.scriptPreferences.measurementUnit = u; } catch (e) {}
    try { return fn(); } finally { try { if (antes !== null) app.scriptPreferences.measurementUnit = antes; } catch (e2) {} }
  }
  function selZoom(arr) {
    if (!arr || !arr.length) return;
    try { app.select(arr); } catch (e1) { try { app.select(arr[0]); } catch (e2) {} }
    try { app.activeWindow.zoom(ZoomOptions.FIT_SELECTION); } catch (e3) {}
  }
  // Itens com preenchimento branco e sobreimpressão ligada (desaparecem na impressão).
  function achaBranco(doc) {
    var r = [];
    try {
      var itB = doc.allPageItems;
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
              if (branco) r.push(ob);
            }
          }
        } catch (e) {}
      }
    } catch (e) {}
    return r;
  }
  // Itens que tocam o corte mas não chegam à sangria. Chamar com unidades em mm.
  function achaNaoSangra(doc) {
    var r = [];
    try {
      var dp2 = doc.documentPreferences;
      var blT = Number(dp2.documentBleedTopOffset), blB = Number(dp2.documentBleedBottomOffset),
          blL = Number(dp2.documentBleedInsideOrLeftOffset), blR = Number(dp2.documentBleedOutsideOrRightOffset);
      if (blT > 0 || blB > 0 || blL > 0 || blR > 0) {
        var itS = doc.allPageItems, eps = 0.1;
        for (var gi = 0; gi < itS.length; gi++) {
          try {
            var it = itS[gi], pg = it.parentPage;
            if (!pg) continue;
            var temFill = false; try { var fcS = it.fillColor; temFill = fcS && fcS.isValid && fcS.name !== "None" && fcS.name !== "[None]"; } catch (e) {}
            var ehImg = false; try { ehImg = it.allGraphics && it.allGraphics.length > 0; } catch (e) {}
            if (!temFill && !ehImg) continue;
            var pb = pg.bounds, ib = it.geometricBounds; // [y1,x1,y2,x2]
            var fT = (ib[0] <= pb[0] + eps && ib[0] > (pb[0] - blT) + eps);
            var fL = (ib[1] <= pb[1] + eps && ib[1] > (pb[1] - blL) + eps);
            var fB = (ib[2] >= pb[2] - eps && ib[2] < (pb[2] + blB) - eps);
            var fR = (ib[3] >= pb[3] - eps && ib[3] < (pb[3] + blR) - eps);
            if (fT || fL || fB || fR) r.push({ it: it, pb: pb, ib: ib, t: fT, l: fL, b: fB, r: fR, bl: [blT, blL, blB, blR], img: ehImg });
          } catch (e) {}
        }
      }
    } catch (e) {}
    return r;
  }
  function multiCorI(fc) {
    try {
      if (!fc || !fc.isValid || fc.space != ColorSpace.CMYK) return false;
      var fv = fc.colorValue; if (!fv || fv.length < 4 || fv[3] >= 70) return false;
      var nz = 0; for (var q = 0; q < 4; q++) if (fv[q] > 0) nz++;
      return nz >= 2;
    } catch (e) { return false; }
  }
  // Intervalos de texto abaixo de um tamanho (chamar com unidades em pontos).
  function rangesPequenos(doc, lim, soMultiCor) {
    var r = [];
    try {
      for (var si = 0; si < doc.stories.length; si++) {
        var ranges = doc.stories[si].textStyleRanges;
        for (var ri = 0; ri < ranges.length; ri++) {
          try {
            var rg = ranges[ri], ps = rg.pointSize;
            if (typeof ps !== "number" || ps >= lim) continue;
            var ct = ""; try { ct = String(rg.contents); } catch (e) {}
            if (!/[^\s ]/.test(ct)) continue;
            if (soMultiCor && !multiCorI(rg.fillColor)) continue;
            r.push(rg);
          } catch (e) {}
        }
      }
    } catch (e) {}
    return r;
  }
  function nomeFonteDe(rg) {
    var fn = "";
    try { fn = rg.appliedFont.name; } catch (e) { try { fn = String(rg.appliedFont); } catch (e2) {} }
    return fn;
  }


  // ===== 0.5.0 — margem de segurança e objetos fora da página (InDesign) =====
  // Caixas de texto com texto a menos de m mm do corte (chamar com unidades em mm).
  // Em páginas espelhadas não conta o lado da lombada.
  function achaMargem(doc, m) {
    var r = [], facing = false;
    try { facing = doc.documentPreferences.facingPages; } catch (e) {}
    var tfs = doc.textFrames;
    for (var i = 0; i < tfs.length; i++) {
      try {
        var tf = tfs[i], pg = tf.parentPage;
        if (!pg) continue;
        var ct = ""; try { ct = String(tf.contents); } catch (e) {}
        if (!/[^\s ]/.test(ct)) continue;
        var pb = pg.bounds, ib = tf.geometricBounds, side = null;
        try { side = pg.side; } catch (e) {}
        var ignL = (facing && side == PageSideOptions.RIGHT_HAND), ignR = (facing && side == PageSideOptions.LEFT_HAND);
        var xMin = ignL ? -1e9 : pb[1] + m, xMax = ignR ? 1e9 : pb[3] - m, yMin = pb[0] + m, yMax = pb[2] - m;
        var dx = 0, dy = 0;
        if (ib[1] < xMin) dx = xMin - ib[1]; else if (ib[3] > xMax) dx = xMax - ib[3];
        if (ib[0] < yMin) dy = yMin - ib[0]; else if (ib[2] > yMax) dy = yMax - ib[2];
        var perto = (ib[1] < xMin - 0.05) || (ib[3] > xMax + 0.05) || (ib[0] < yMin - 0.05) || (ib[2] > yMax + 0.05);
        if (!perto) continue;
        var cabe = (ib[1] + dx >= xMin - 0.05) && (ib[3] + dx <= xMax + 0.05) && (ib[0] + dy >= yMin - 0.05) && (ib[2] + dy <= yMax + 0.05);
        r.push({ tf: tf, dx: dx, dy: dy, cabe: cabe });
      } catch (e) {}
    }
    return r;
  }
  // Objetos na área de trabalho (fora de qualquer página), visíveis e que imprimem.
  function achaForaPagina(doc) {
    var r = [];
    try {
      var sps = doc.spreads;
      for (var sf = 0; sf < sps.length; sf++) {
        var its = sps[sf].pageItems;
        for (var fi = 0; fi < its.length; fi++) {
          try {
            var o = its[fi];
            if (o.parentPage) continue;
            if (o.visible === false) continue;
            try { if (o.nonprinting === true) continue; } catch (e) {}
            try { if (o.itemLayer && (o.itemLayer.visible === false || o.itemLayer.printable === false)) continue; } catch (e) {}
            r.push(o);
          } catch (e) {}
        }
      }
    } catch (e) {}
    return r;
  }


  // ===== 0.7.0 — texto branco pequeno (InDesign) =====
  function ehBrancoI(fc) {
    try {
      if (!fc || !fc.isValid) return false;
      var fn = fc.name; if (fn === "Paper" || fn === "[Paper]") return true;
      var sp = fc.space, v = fc.colorValue;
      if (sp == ColorSpace.CMYK && v && v[0] === 0 && v[1] === 0 && v[2] === 0 && v[3] === 0) return true;
      if (sp == ColorSpace.RGB && v && v[0] >= 250 && v[1] >= 250 && v[2] >= 250) return true;
    } catch (e) {}
    return false;
  }
  // Intervalos de texto branco abaixo de lim pt (chamar com unidades em pontos).
  function rangesBrancoPequeno(doc, lim) {
    var r = [];
    try {
      for (var si = 0; si < doc.stories.length; si++) {
        var ranges = doc.stories[si].textStyleRanges;
        for (var ri = 0; ri < ranges.length; ri++) {
          try {
            var rg = ranges[ri], ps = rg.pointSize;
            if (typeof ps !== "number" || ps >= lim) continue;
            var ct = ""; try { ct = String(rg.contents); } catch (e) {}
            if (!/[^\s ]/.test(ct)) continue;
            if (ehBrancoI(rg.fillColor)) r.push(rg);
          } catch (e) {}
        }
      }
    } catch (e) {}
    return r;
  }

  $.global.__verificadorAplicar = function (tipo, nome) {
    try {
      if (app.documents.length === 0) return J({ ok: false, erro: "Nenhum documento aberto." });
      var doc = app.activeDocument;

      // Compatibilidade: se o painel aberto ainda tiver nomes antigos em memória
      // (acontece quando não foi reaberto depois de uma atualização), traduz para os novos.
      // (Sem chaves de "Global": no InDesign as amostras já são globais de origem.)
      var ALIAS = {
        "limparCores": "limparCoresNaoUsadas",
        "pretoRico": "pretoRicoParaK100",
        "registoUsado": "registoParaK100"
      };
      if (ALIAS.hasOwnProperty(tipo)) tipo = ALIAS[tipo];

      if (tipo === "corParaCMYK") {
        var col = null;
        try { var c = doc.colors.itemByName(nome); if (c.isValid) col = c; } catch (e1) {}
        if (!col) return J({ ok: false, erro: "Amostra não encontrada: " + nome });
        var sp; try { sp = col.space; } catch (e2) { sp = null; }
        if (sp != ColorSpace.RGB) return J({ ok: false, erro: "A amostra já não está em RGB." });
        var v = col.colorValue; // [r, g, b]
        var cmyk = rgbParaCmyk(v[0], v[1], v[2]);
        // uma só ação de desfazer (Cmd+Z) para toda a conversão
        app.doScript(function () { col.space = ColorSpace.CMYK; col.colorValue = cmyk; },
          ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Converter cor para CMYK");
        return J({ ok: true, cmyk: cmyk });
      }

      if (tipo === "corParaRGB") {
        var colR = null;
        try { var cR = doc.colors.itemByName(nome); if (cR.isValid) colR = cR; } catch (e3) {}
        if (!colR) return J({ ok: false, erro: "Amostra não encontrada: " + nome });
        var spR; try { spR = colR.space; } catch (e4) { spR = null; }
        if (spR != ColorSpace.CMYK) return J({ ok: false, erro: "A amostra já não está em CMYK." });
        var vR = colR.colorValue; // [c, m, y, k]
        var rgb = cmykParaRgb(vR[0], vR[1], vR[2], vR[3]);
        app.doScript(function () { colR.space = ColorSpace.RGB; colR.colorValue = rgb; },
          ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Converter cor para RGB");
        return J({ ok: true, rgb: rgb });
      }

      if (tipo === "pretoParaK100") {
        var fake = null;
        try { var fk = doc.colors.itemByName(nome); if (fk.isValid) fake = fk; } catch (ea) {}
        if (!fake) return J({ ok: false, erro: "Amostra não encontrada: " + nome });
        var black = null;
        try { var bk = doc.colors.itemByName("Black"); if (bk.isValid) black = bk; } catch (eb) {}
        // 1.ª via: unir ao [Black] (remapeia os usos e remove a amostra falsa)
        if (black) {
          try {
            app.doScript(function () { black.merge([fake]); },
              ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Unir preto falso ao K100");
            return J({ ok: true, via: "merge" });
          } catch (em) {}
        }
        // 2.ª via (se a união falhar): converter a própria amostra para K100
        try {
          app.doScript(function () { fake.space = ColorSpace.CMYK; fake.colorValue = [0, 0, 0, 100]; },
            ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Preto para K100");
          return J({ ok: true, via: "k100" });
        } catch (em2) { return J({ ok: false, erro: String(em2) }); }
      }

      if (tipo === "corDiretaParaProcesso") {
        var sc = null;
        try { var s0 = doc.colors.itemByName(nome); if (s0.isValid) sc = s0; } catch (ec) {}
        if (!sc) return J({ ok: false, erro: "Amostra não encontrada: " + nome });
        var mdl; try { mdl = sc.model; } catch (emd) { mdl = null; }
        if (mdl != ColorModel.SPOT) return J({ ok: false, erro: "A amostra já não é cor direta." });
        // Converte a cor direta (Pantone) em processo (quadricromia CMYK), mantendo os valores.
        app.doScript(function () { sc.model = ColorModel.PROCESS; },
          ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Cor direta para quadricromia");
        return J({ ok: true, via: "process" });
      }

      if (tipo === "corDiretaParaRGB") {
        var sr = null;
        try { var sr0 = doc.colors.itemByName(nome); if (sr0.isValid) sr = sr0; } catch (er) {}
        if (!sr) return J({ ok: false, erro: "Amostra não encontrada: " + nome });
        // Valor atual (normalmente CMYK no caso de uma Pantone) → RGB.
        var rgbD = [0, 0, 0];
        try {
          var vD = sr.colorValue, spD = sr.space;
          if (spD == ColorSpace.CMYK && vD.length >= 4) rgbD = cmykParaRgb(vD[0], vD[1], vD[2], vD[3]);
          else if (vD.length >= 3) rgbD = [vD[0], vD[1], vD[2]];
        } catch (e) {}
        // Cor direta → processo em RGB (destino web/redes).
        app.doScript(function () { sr.model = ColorModel.PROCESS; sr.space = ColorSpace.RGB; sr.colorValue = rgbD; },
          ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Cor direta para RGB");
        return J({ ok: true, via: "rgb", rgb: rgbD });
      }

      if (tipo === "limparCoresNaoUsadas") {
        // Varredura de uso: só remove o que de certeza NÃO está a ser usado.
        var usados = {};
        function marca(c) { try { if (c && c.isValid) { var nm = c.name; if (nm) usados[nm] = true; } } catch (e) {} }
        function fillStroke(col) {
          try { for (var i = 0; i < col.length; i++) { try { marca(col[i].fillColor); } catch (e) {} try { marca(col[i].strokeColor); } catch (e) {} } } catch (e) {}
        }

        // 1. Objetos da página
        try { fillStroke(doc.allPageItems); } catch (e) {}
        // 2. Texto (intervalos de estilo)
        try { for (var s = 0; s < doc.stories.length; s++) { fillStroke(doc.stories[s].textStyleRanges); } } catch (e) {}
        // 3. Estilos
        fillStroke(doc.paragraphStyles); fillStroke(doc.characterStyles); fillStroke(doc.objectStyles);
        fillStroke(doc.cellStyles); fillStroke(doc.tableStyles);
        // 4. Gradientes (stops)
        try { for (var g = 0; g < doc.gradients.length; g++) { var st = doc.gradients[g].gradientStops; for (var j = 0; j < st.length; j++) { try { marca(st[j].stopColor); } catch (e) {} } } } catch (e) {}
        // 5. Tabelas (células: preenchimento e traço)
        try { for (var s2 = 0; s2 < doc.stories.length; s2++) { var tbs = doc.stories[s2].tables; for (var t = 0; t < tbs.length; t++) { fillStroke(tbs[t].cells); } } } catch (e) {}
        // 6. Tintas e gradientes usam cores-base: contam como usadas
        try { for (var ti = 0; ti < doc.tints.length; ti++) { marca(doc.tints[ti].baseColor); } } catch (e) {}

        // Decide o que remover: cores de processo/diretas, gradientes e tintas mistas
        // (texturas) — tudo o que não é reservado ([…]) e não está a ser usado na arte.
        var remCor = [], remGrad = [], remMix = [];
        try {
          for (var k = 0; k < doc.colors.length; k++) {
            var c = doc.colors[k], nm = "";
            try { nm = c.name; } catch (e) { continue; }
            if (!nm || nm.charAt(0) === "[") continue;
            var mdl = null; try { mdl = c.model; } catch (e) {}
            if (mdl != ColorModel.PROCESS && mdl != ColorModel.SPOT) continue;
            if (!usados[nm]) remCor.push(nm);
          }
        } catch (e) {}
        // Gradientes não usados
        try {
          for (var kg = 0; kg < doc.gradients.length; kg++) {
            var gnm = ""; try { gnm = doc.gradients[kg].name; } catch (e) { continue; }
            if (!gnm || gnm.charAt(0) === "[") continue;
            if (!usados[gnm]) remGrad.push(gnm);
          }
        } catch (e) {}
        // Tintas mistas / texturas não usadas
        try {
          for (var km = 0; km < doc.mixedInks.length; km++) {
            var mnm = ""; try { mnm = doc.mixedInks[km].name; } catch (e) { continue; }
            if (!mnm || mnm.charAt(0) === "[") continue;
            if (!usados[mnm]) remMix.push(mnm);
          }
        } catch (e) {}

        var removidas = 0;
        var ui = null;
        try { ui = app.scriptPreferences.userInteractionLevel; app.scriptPreferences.userInteractionLevel = UserInteractionLevels.NEVER_INTERACT; } catch (eu) {}
        try {
          app.doScript(function () {
            for (var p = 0; p < remCor.length; p++) { try { doc.colors.itemByName(remCor[p]).remove(); removidas++; } catch (e) {} }
            for (var pg = 0; pg < remGrad.length; pg++) { try { doc.gradients.itemByName(remGrad[pg]).remove(); removidas++; } catch (e) {} }
            for (var pm = 0; pm < remMix.length; pm++) { try { doc.mixedInks.itemByName(remMix[pm]).remove(); removidas++; } catch (e) {} }
          }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Eliminar amostras não usadas");
        } catch (ed) {
          try { if (ui !== null) app.scriptPreferences.userInteractionLevel = ui; } catch (e) {}
          return J({ ok: false, erro: String(ed) });
        }
        try { if (ui !== null) app.scriptPreferences.userInteractionLevel = ui; } catch (e) {}
        return J({ ok: true, removidas: removidas });
      }

      // Cor [Registo] usada na arte → K100 ([Black]). Recolore objetos e texto.
      if (tipo === "registoParaK100") {
        var blackR = null;
        try { var bkR = doc.swatches.itemByName("[Black]"); if (bkR.isValid) blackR = bkR; } catch (e) {}
        if (!blackR) { try { var bkR2 = doc.colors.itemByName("Black"); if (bkR2.isValid) blackR = bkR2; } catch (e) {} }
        if (!blackR) return J({ ok: false, erro: "Amostra [Black] não encontrada." });
        function ehRegI(c) { try { if (!c || !c.isValid) return false; try { if (c.model == ColorModel.REGISTRATION) return true; } catch (e) {} return /^\[\s*(registration|registo|registro|registraci[oó]n|registrazione|passermarken|rep[eé]rage)\s*\]$/i.test(c.name); } catch (e) { return false; } }
        var mudR = 0, uiR = null;
        try { uiR = app.scriptPreferences.userInteractionLevel; app.scriptPreferences.userInteractionLevel = UserInteractionLevels.NEVER_INTERACT; } catch (e) {}
        try {
          app.doScript(function () {
            var items = doc.allPageItems;
            for (var i = 0; i < items.length; i++) {
              var it = items[i];
              try { if (ehRegI(it.fillColor)) { it.fillColor = blackR; mudR++; } } catch (e) {}
              try { if (ehRegI(it.strokeColor)) { it.strokeColor = blackR; mudR++; } } catch (e) {}
            }
            for (var s = 0; s < doc.stories.length; s++) {
              var tsr = doc.stories[s].textStyleRanges;
              for (var t = 0; t < tsr.length; t++) {
                try { if (ehRegI(tsr[t].fillColor)) { tsr[t].fillColor = blackR; mudR++; } } catch (e) {}
                try { if (ehRegI(tsr[t].strokeColor)) { tsr[t].strokeColor = blackR; mudR++; } } catch (e) {}
              }
            }
          }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Registo para K100");
        } catch (ed) { try { if (uiR !== null) app.scriptPreferences.userInteractionLevel = uiR; } catch (e) {} return J({ ok: false, erro: String(ed) }); }
        try { if (uiR !== null) app.scriptPreferences.userInteractionLevel = uiR; } catch (e) {}
        return J({ ok: true, mudados: mudR });
      }

      // Preto rico em texto pequeno → K100 ([Black]). Só os intervalos pequenos com preto rico.
      if (tipo === "pretoRicoParaK100") {
        var limPR = parseFloat(nome); if (isNaN(limPR) || limPR <= 0) limPR = 12;
        var blackP = null;
        try { var bkP = doc.swatches.itemByName("[Black]"); if (bkP.isValid) blackP = bkP; } catch (e) {}
        if (!blackP) { try { var bkP2 = doc.colors.itemByName("Black"); if (bkP2.isValid) blackP = bkP2; } catch (e) {} }
        if (!blackP) return J({ ok: false, erro: "Amostra [Black] não encontrada." });
        function ehRicoI(col) { try { if (!col || !col.isValid) return false; if (col.model != ColorModel.PROCESS || col.space != ColorSpace.CMYK) return false; var v = col.colorValue; return v && v.length >= 4 && v[3] >= 70 && (v[0] + v[1] + v[2]) >= 20; } catch (e) { return false; } }
        var mudP = 0, uiP = null;
        try { uiP = app.scriptPreferences.userInteractionLevel; app.scriptPreferences.userInteractionLevel = UserInteractionLevels.NEVER_INTERACT; } catch (e) {}
        try {
          app.doScript(function () {
            for (var s = 0; s < doc.stories.length; s++) {
              var tsr = doc.stories[s].textStyleRanges;
              for (var t = 0; t < tsr.length; t++) {
                try { var r = tsr[t], psz = r.pointSize; if (typeof psz === "number" && psz < limPR && ehRicoI(r.fillColor)) { r.fillColor = blackP; mudP++; } } catch (e) {}
              }
            }
          }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Preto rico pequeno para K100");
        } catch (ed) { try { if (uiP !== null) app.scriptPreferences.userInteractionLevel = uiP; } catch (e) {} return J({ ok: false, erro: String(ed) }); }
        try { if (uiP !== null) app.scriptPreferences.userInteractionLevel = uiP; } catch (e) {}
        return J({ ok: true, mudados: mudP });
      }


      // ===== 0.4.0 — Alterar em todos os alertas =====
      // Sangria do documento → medida do destino (em mm, nos 4 lados).
      if (tipo === "sangriaDoc") {
        var mmS = parseFloat(nome);
        if (isNaN(mmS) || mmS <= 0) return J({ ok: false, erro: "Medida de sangria inválida." });
        return comUnid(MeasurementUnits.MILLIMETERS, function () {
          try {
            app.doScript(function () {
              var dpS = doc.documentPreferences;
              try { dpS.documentBleedUniformSize = false; } catch (e) {}
              dpS.documentBleedTopOffset = mmS; dpS.documentBleedBottomOffset = mmS;
              dpS.documentBleedInsideOrLeftOffset = mmS; dpS.documentBleedOutsideOrRightOffset = mmS;
              try { dpS.documentBleedUniformSize = true; } catch (e) {}
            }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Sangria do documento");
          } catch (ed) { return J({ ok: false, erro: String(ed) }); }
          return J({ ok: true, mudados: 1, mm: mmS });
        });
      }

      // Fontes: abre «Procurar fonte» para substituir (é uma janela do InDesign).
      if (tipo === "fonteProcurar") {
        var miF = null;
        try {
          var masF = app.menuActions.everyItem().getElements();
          for (var maF = 0; maF < masF.length; maF++) {
            try { if (/find font|procurar fonte|localizar fonte|encontrar fonte/i.test(masF[maF].name)) { miF = masF[maF]; break; } } catch (e) {}
          }
        } catch (e) {}
        if (!miF) return J({ ok: false, erro: "Não encontrei «Procurar fonte» no menu. Abre-o em Tipo → Procurar fonte." });
        try { miF.invoke(); } catch (e) { return J({ ok: false, erro: String(e) }); }
        return J({ ok: true, aberto: true });
      }

      // Ligações: desatualizada → atualiza; em falta (ou «substituir») → pede o ficheiro e volta a ligar.
      if (tipo === "ligacao" || tipo === "ligacaoSubstituir") {
        var lkA = null;
        for (var liA = 0; liA < doc.links.length; liA++) { try { if (doc.links[liA].name === nome) { lkA = doc.links[liA]; break; } } catch (e) {} }
        if (!lkA) return J({ ok: false, erro: "Ligação não encontrada: " + nome });
        var desatA = false; try { desatA = (lkA.status == LinkStatus.LINK_OUT_OF_DATE); } catch (e) {}
        if (tipo === "ligacao" && desatA) {
          try { lkA.update(); } catch (e) { return J({ ok: false, erro: String(e) }); }
          return J({ ok: true, mudados: 1 });
        }
        var flA = File.openDialog("Escolhe o ficheiro da imagem «" + nome + "»");
        if (!flA) return J({ ok: true, cancelado: true });
        try {
          app.doScript(function () { lkA.relink(flA); }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Ligar imagem");
        } catch (e) { return J({ ok: false, erro: String(e) }); }
        return J({ ok: true, mudados: 1 });
      }

      // Texto em excesso: aumenta a última caixa da história até caber o texto.
      if (tipo === "oversetAjustar") {
        var hiO = parseInt(nome, 10);
        if (isNaN(hiO) || hiO < 0) {
          for (var soO = 0; soO < doc.stories.length; soO++) { try { if (doc.stories[soO].overflows) { hiO = soO; break; } } catch (e) {} }
        }
        var stO = null; try { stO = doc.stories[hiO]; } catch (e) {}
        if (!stO) return J({ ok: false, erro: "Não encontrei o texto em excesso." });
        try {
          var tcO = stO.textContainers, ultO = tcO[tcO.length - 1];
          app.doScript(function () { ultO.fit(FitOptions.FRAME_TO_CONTENT); }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Ajustar caixa de texto");
        } catch (e) { return J({ ok: false, erro: String(e) }); }
        var aindaO = false; try { aindaO = stO.overflows; } catch (e) {}
        return J({ ok: true, mudados: 1, resolvido: !aindaO });
      }

      // Cobertura de tinta: baixa C, M e Y na mesma proporção até a soma caber no limite (o preto fica).
      if (tipo === "tacReduzir") {
        var bT = String(nome).indexOf("|");
        var limT = parseFloat(String(nome).substring(0, bT)), nmT = String(nome).substring(bT + 1);
        if (bT < 0 || isNaN(limT)) return J({ ok: false, erro: "Pedido inválido." });
        var cIT = null; try { cIT = doc.colors.itemByName(nmT); if (!cIT.isValid) cIT = null; } catch (e) {}
        if (!cIT) return J({ ok: false, erro: "Amostra não encontrada: " + nmT });
        var vT = null; try { vT = cIT.colorValue; } catch (e) {}
        if (!vT || vT.length < 4 || cIT.space != ColorSpace.CMYK) return J({ ok: false, erro: "A amostra já não é CMYK." });
        var corpoT = vT[0] + vT[1] + vT[2];
        if (corpoT + vT[3] <= limT) return J({ ok: true, mudados: 0 });
        if (corpoT <= 0 || limT - vT[3] <= 0) return J({ ok: false, erro: "Não dá para baixar sem mexer no preto — ajusta a amostra à mão." });
        var fT2 = (limT - vT[3]) / corpoT;
        var novoT = [Math.floor(vT[0] * fT2), Math.floor(vT[1] * fT2), Math.floor(vT[2] * fT2), vT[3]];
        try {
          app.doScript(function () { cIT.colorValue = novoT; }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Baixar cobertura de tinta");
        } catch (e) { return J({ ok: false, erro: String(e) }); }
        return J({ ok: true, mudados: 1 });
      }

      // Linhas finas → espessura mínima (em pontos).
      if (tipo === "linhaFinaSubir") {
        var limLF = parseFloat(nome); if (isNaN(limLF) || limLF <= 0) limLF = 0.125;
        var nLF = 0;
        return comUnid(MeasurementUnits.POINTS, function () {
          try {
            app.doScript(function () {
              var itsLF = doc.allPageItems;
              for (var iLF = 0; iLF < itsLF.length; iLF++) {
                try {
                  var oLF = itsLF[iLF], scLF = oLF.strokeColor;
                  var temLF = scLF && scLF.isValid && scLF.name !== "None" && scLF.name !== "[None]";
                  var swLF = oLF.strokeWeight;
                  if (temLF && swLF > 0 && swLF < limLF) { oLF.strokeWeight = limLF; nLF++; }
                } catch (e) {}
              }
            }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Linhas finas");
          } catch (ed) { return J({ ok: false, erro: String(ed) }); }
          return J({ ok: true, mudados: nLF });
        });
      }

      // Texto pequeno → tamanho mínimo. «texto2coresSubir» só mexe no texto a 2+ cores.
      if (tipo === "textoSubir" || tipo === "texto2coresSubir") {
        var limTX = parseFloat(nome); if (isNaN(limTX) || limTX <= 0) limTX = (tipo === "texto2coresSubir") ? 9 : 5;
        var soMCX = (tipo === "texto2coresSubir"), nTX = 0;
        return comUnid(MeasurementUnits.POINTS, function () {
          try {
            app.doScript(function () {
              for (var passe = 0; passe < 4; passe++) {
                var rgX = rangesPequenos(doc, limTX, soMCX);
                if (!rgX.length) break;
                for (var rx = rgX.length - 1; rx >= 0; rx--) { try { rgX[rx].pointSize = limTX; nTX++; } catch (e) {} }
              }
            }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Texto ao tamanho mínimo");
          } catch (ed) { return J({ ok: false, erro: String(ed) }); }
          return J({ ok: true, mudados: nTX });
        });
      }

      // Páginas a mais ao fim para completar um múltiplo (4 ou 16).
      if (tipo === "paginasCompletar") {
        var multP = parseInt(nome, 10); if (isNaN(multP) || multP < 2) multP = 4;
        var nPg = doc.pages.length, faltaP = (multP - (nPg % multP)) % multP;
        if (faltaP === 0) return J({ ok: true, mudados: 0 });
        try {
          app.doScript(function () { for (var kp = 0; kp < faltaP; kp++) { doc.pages.add(LocationOptions.AT_END); } }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Completar páginas");
        } catch (e) { return J({ ok: false, erro: String(e) }); }
        return J({ ok: true, mudados: faltaP, total: doc.pages.length });
      }

      // Branco em sobreimpressão → desliga a sobreimpressão.
      if (tipo === "brancoSobreimpressaoOff") {
        var nBO = 0;
        try {
          app.doScript(function () {
            var lsB = achaBranco(doc);
            for (var ib2 = 0; ib2 < lsB.length; ib2++) { try { lsB[ib2].overprintFill = false; nBO++; } catch (e) {} }
          }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Branco sem sobreimpressão");
        } catch (e) { return J({ ok: false, erro: String(e) }); }
        return J({ ok: true, mudados: nBO });
      }

      // Elementos que não chegam à sangria → estica os lados que tocam o corte até ao fim da sangria.
      if (tipo === "naoSangraEsticar") {
        var nNS = 0;
        return comUnid(MeasurementUnits.MILLIMETERS, function () {
          try {
            app.doScript(function () {
              var lsN = achaNaoSangra(doc);
              for (var iN = 0; iN < lsN.length; iN++) {
                try {
                  var d = lsN[iN], g = [d.ib[0], d.ib[1], d.ib[2], d.ib[3]];
                  if (d.t) g[0] = d.pb[0] - d.bl[0];
                  if (d.l) g[1] = d.pb[1] - d.bl[1];
                  if (d.b) g[2] = d.pb[2] + d.bl[2];
                  if (d.r) g[3] = d.pb[3] + d.bl[3];
                  d.it.geometricBounds = g;
                  if (d.img) { try { d.it.fit(FitOptions.FILL_PROPORTIONALLY); } catch (e) {} }
                  nNS++;
                } catch (e) {}
              }
            }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Esticar até à sangria");
          } catch (ed) { return J({ ok: false, erro: String(ed) }); }
          return J({ ok: true, mudados: nNS });
        });
      }


      // ===== 0.5.0 =====
      // Margem de segurança: move para dentro da margem as caixas de texto que estão demasiado perto do corte.
      if (tipo === "margemAplicar") {
        var mmM = parseFloat(nome); if (isNaN(mmM) || mmM <= 0) mmM = 5;
        var nMov = 0, nNao = 0;
        return comUnid(MeasurementUnits.MILLIMETERS, function () {
          try {
            app.doScript(function () {
              var lsM = achaMargem(doc, mmM);
              for (var iM = 0; iM < lsM.length; iM++) {
                var dM = lsM[iM];
                if (!dM.cabe) { nNao++; continue; }
                try { dM.tf.move(undefined, [dM.dx, dM.dy]); nMov++; } catch (e) { nNao++; }
              }
            }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Margem de segurança");
          } catch (ed) { return J({ ok: false, erro: String(ed) }); }
          if (nMov === 0 && nNao > 0) return J({ ok: false, erro: "As caixas são largas demais para caber na margem — encurta-as à mão." });
          return J({ ok: true, mudados: nMov, naoCabem: nNao });
        });
      }

      // Objetos fora da página: apaga-os (Cmd+Z desfaz).
      if (tipo === "foraApagar") {
        var nAp = 0;
        try {
          app.doScript(function () {
            var lsF = achaForaPagina(doc);
            for (var iF = lsF.length - 1; iF >= 0; iF--) { try { lsF[iF].remove(); nAp++; } catch (e) {} }
          }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Apagar objetos fora da página");
        } catch (ed) { return J({ ok: false, erro: String(ed) }); }
        return J({ ok: true, mudados: nAp });
      }


      // ===== 0.7.0 =====
      // Texto branco pequeno → tamanho mínimo.
      if (tipo === "textoBrancoSubir") {
        var limTB = parseFloat(nome); if (isNaN(limTB) || limTB <= 0) limTB = 7;
        var nTB = 0;
        return comUnid(MeasurementUnits.POINTS, function () {
          try {
            app.doScript(function () {
              for (var passe = 0; passe < 4; passe++) {
                var rgB = rangesBrancoPequeno(doc, limTB);
                if (!rgB.length) break;
                for (var rb = rgB.length - 1; rb >= 0; rb--) { try { rgB[rb].pointSize = limTB; nTB++; } catch (e) {} }
              }
            }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Texto branco ao tamanho mínimo");
          } catch (ed) { return J({ ok: false, erro: String(ed) }); }
          return J({ ok: true, mudados: nTB });
        });
      }

      return J({ ok: false, erro: "Correção desconhecida: " + tipo });
    } catch (e) {
      return J({ ok: false, erro: String(e) });
    }
  };

  // "Ver": seleciona no documento os objetos (e texto) que usam uma amostra de cor.
  $.global.__verificadorVer = function (tipo, nome) {
    try {
      if (app.documents.length === 0) return J({ ok: false, erro: "Nenhum documento aberto." });
      var doc = app.activeDocument;
      if (tipo === "amostra") {
        // Uma cor pode ser usada diretamente, dentro de um gradiente (stop) ou como
        // base de uma tinta — reconhecemos os três casos (igual ao que o motor conta).
        function usaCor(c) {
          try {
            if (!c || !c.isValid) return false;
            try { if (c.name === nome) return true; } catch (e) {}
            try { var st = c.gradientStops; if (st) { for (var k = 0; k < st.length; k++) { try { if (st[k].stopColor && st[k].stopColor.name === nome) return true; } catch (e) {} } } } catch (e) {}
            try { if (c.baseColor && c.baseColor.name === nome) return true; } catch (e) {}
          } catch (e) {}
          return false;
        }
        var itensSel = [], textoSel = [];
        try {
          var items = doc.allPageItems;
          for (var i = 0; i < items.length; i++) {
            var it = items[i], hit = false;
            try { if (usaCor(it.fillColor)) hit = true; } catch (e) {}
            try { if (!hit && usaCor(it.strokeColor)) hit = true; } catch (e) {}
            if (hit) itensSel.push(it);
          }
        } catch (e) {}
        // Texto com essa cor (intervalos de estilo)
        try {
          for (var s = 0; s < doc.stories.length; s++) {
            var tsr = doc.stories[s].textStyleRanges;
            for (var t = 0; t < tsr.length; t++) {
              try { if (usaCor(tsr[t].fillColor) || usaCor(tsr[t].strokeColor)) textoSel.push(tsr[t]); } catch (e) {}
            }
          }
        } catch (e) {}
        // Selecionar: itens de página de uma vez; se não houver, o texto encontrado.
        var alvo = itensSel.length ? itensSel : textoSel;
        if (alvo.length) {
          try { app.select(alvo); } catch (e1) { try { app.select(alvo[0]); } catch (e2) {} }
          try { app.activeWindow.zoom(ZoomOptions.FIT_SELECTION); } catch (e) {}
        }
        return J({ ok: true, n: itensSel.length + textoSel.length });
      }

      // Ver: texto em excesso (overset) — seleciona as caixas da história em causa.
      if (tipo === "overset") {
        var hi = parseInt(nome, 10);
        if (isNaN(hi) || hi < 0) {
          for (var so = 0; so < doc.stories.length; so++) { try { if (doc.stories[so].overflows) { hi = so; break; } } catch (e) {} }
        }
        var frames = [];
        try { var tc = doc.stories[hi].textContainers; for (var fc = 0; fc < tc.length; fc++) frames.push(tc[fc]); } catch (e) {}
        if (frames.length) {
          try { app.select(frames); } catch (e1) { try { app.select(frames[frames.length - 1]); } catch (e2) {} }
          try { app.activeWindow.zoom(ZoomOptions.FIT_SELECTION); } catch (e) {}
        }
        var dnO = ""; try { dnO = doc.name; } catch (e) {}
        return J({ ok: true, n: frames.length, nomeDoc: dnO });
      }

      // Ver: texto abaixo do corpo mínimo — seleciona a CAIXA que o contém (navega e dá
      // zoom de certeza; selecionar só o bocado de texto nem sempre muda a vista).
      if (tipo === "textoPequeno") {
        var lim = parseFloat(nome); if (isNaN(lim) || lim <= 0) lim = 5;
        var frames = [], ranges = [];
        try {
          for (var sp2 = 0; sp2 < doc.stories.length; sp2++) {
            var tsr2 = doc.stories[sp2].textStyleRanges;
            for (var tt = 0; tt < tsr2.length; tt++) {
              try {
                var psz = tsr2[tt].pointSize;
                var ct2 = ""; try { ct2 = String(tsr2[tt].contents); } catch (e) {}
                if (typeof psz === "number" && psz < lim && /[^\s ]/.test(ct2)) {
                  ranges.push(tsr2[tt]);
                  try {
                    var pf = tsr2[tt].parentTextFrames;
                    for (var q = 0; q < pf.length; q++) {
                      var dup = false;
                      for (var d = 0; d < frames.length; d++) { if (frames[d] === pf[q]) { dup = true; break; } }
                      if (!dup) frames.push(pf[q]);
                    }
                  } catch (e) {}
                }
              } catch (e) {}
            }
          }
        } catch (e) {}
        var alvo = frames.length ? frames : ranges; // se estiver em overset, sem caixa visível, cai no texto
        if (alvo.length) {
          try { app.select(alvo); } catch (e1) { try { app.select(alvo[0]); } catch (e2) {} }
          try { app.activeWindow.zoom(ZoomOptions.FIT_SELECTION); } catch (e) {}
        }
        var dnT = ""; try { dnT = doc.name; } catch (e) {}
        return J({ ok: true, n: alvo.length, nomeDoc: dnT });
      }

      // Ver: cor [Registo] usada — seleciona os objetos/texto com cor de registo.
      if (tipo === "registo") {
        function ehRegV(c) { try { if (!c || !c.isValid) return false; try { if (c.model == ColorModel.REGISTRATION) return true; } catch (e) {} return /^\[\s*(registration|registo|registro|registraci[oó]n|registrazione|passermarken|rep[eé]rage)\s*\]$/i.test(c.name); } catch (e) { return false; } }
        var selR = [], tselR = [];
        try { var items = doc.allPageItems; for (var i = 0; i < items.length; i++) { var it = items[i], h = false; try { if (ehRegV(it.fillColor)) h = true; } catch (e) {} try { if (!h && ehRegV(it.strokeColor)) h = true; } catch (e) {} if (h) selR.push(it); } } catch (e) {}
        try { for (var s = 0; s < doc.stories.length; s++) { var tsr = doc.stories[s].textStyleRanges; for (var t = 0; t < tsr.length; t++) { try { if (ehRegV(tsr[t].fillColor) || ehRegV(tsr[t].strokeColor)) tselR.push(tsr[t]); } catch (e) {} } } } catch (e) {}
        var alvoR = selR.length ? selR : tselR;
        if (alvoR.length) { try { app.select(alvoR); } catch (e1) { try { app.select(alvoR[0]); } catch (e2) {} } try { app.activeWindow.zoom(ZoomOptions.FIT_SELECTION); } catch (e) {} }
        var dnR = ""; try { dnR = doc.name; } catch (e) {}
        return J({ ok: true, n: selR.length + tselR.length, nomeDoc: dnR });
      }

      // Ver: preto rico em texto pequeno — seleciona as caixas com esse texto.
      if (tipo === "pretoRicoTexto") {
        var limV = parseFloat(nome); if (isNaN(limV) || limV <= 0) limV = 12;
        function ehRicoV(col) { try { if (!col || !col.isValid) return false; if (col.model != ColorModel.PROCESS || col.space != ColorSpace.CMYK) return false; var v = col.colorValue; return v && v.length >= 4 && v[3] >= 70 && (v[0] + v[1] + v[2]) >= 20; } catch (e) { return false; } }
        var framesV = [], rangesV = [];
        try {
          for (var s = 0; s < doc.stories.length; s++) {
            var tsr = doc.stories[s].textStyleRanges;
            for (var t = 0; t < tsr.length; t++) {
              try {
                var r = tsr[t], psz = r.pointSize, ct = ""; try { ct = String(r.contents); } catch (e) {}
                if (typeof psz === "number" && psz < limV && /[^\s ]/.test(ct) && ehRicoV(r.fillColor)) {
                  rangesV.push(r);
                  try { var pf = r.parentTextFrames; for (var q = 0; q < pf.length; q++) { var dup = false; for (var d = 0; d < framesV.length; d++) { if (framesV[d] === pf[q]) { dup = true; break; } } if (!dup) framesV.push(pf[q]); } } catch (e) {}
                }
              } catch (e) {}
            }
          }
        } catch (e) {}
        var alvoV = framesV.length ? framesV : rangesV;
        if (alvoV.length) { try { app.select(alvoV); } catch (e1) { try { app.select(alvoV[0]); } catch (e2) {} } try { app.activeWindow.zoom(ZoomOptions.FIT_SELECTION); } catch (e) {} }
        var dnV = ""; try { dnV = doc.name; } catch (e) {}
        return J({ ok: true, n: alvoV.length, nomeDoc: dnV });
      }


      // ===== 0.4.0 — Ver em todos os alertas =====
      // Sangria: mostra a área da sangria e a página inteira.
      if (tipo === "sangria") {
        try { app.activeWindow.screenMode = ScreenModeOptions.PREVIEW_TO_BLEED; } catch (e) {}
        try { app.activeWindow.zoom(ZoomOptions.FIT_SPREAD); } catch (e) { try { app.activeWindow.zoom(ZoomOptions.FIT_PAGE); } catch (e2) {} }
        return J({ ok: true, n: 1, msg: "Mostrei a página com a sangria. Para voltar ao normal, carrega em W." });
      }

      // Fonte: seleciona as caixas com essa fonte.
      if (tipo === "fonte") {
        var frF = [], rgF = [];
        try {
          for (var sF = 0; sF < doc.stories.length; sF++) {
            var trF = doc.stories[sF].textStyleRanges;
            for (var tF = 0; tF < trF.length; tF++) {
              try {
                if (nomeFonteDe(trF[tF]) !== nome) continue;
                rgF.push(trF[tF]);
                var pfF = trF[tF].parentTextFrames;
                for (var qF = 0; qF < pfF.length; qF++) { var dF = false; for (var xF = 0; xF < frF.length; xF++) { if (frF[xF] === pfF[qF]) { dF = true; break; } } if (!dF) frF.push(pfF[qF]); }
              } catch (e) {}
            }
          }
        } catch (e) {}
        var alvoF = frF.length ? frF : rgF;
        selZoom(alvoF);
        return J({ ok: true, n: alvoF.length, msg: alvoF.length ? "Selecionei o texto com a fonte «" + nome + "»." : "Não encontrei texto com a fonte «" + nome + "» (pode estar só em estilos ou em texto escondido)." });
      }

      // Ligação / imagem: seleciona a imagem.
      if (tipo === "ligacao") {
        var lkV = null;
        for (var liV = 0; liV < doc.links.length; liV++) { try { if (doc.links[liV].name === nome) { lkV = doc.links[liV]; break; } } catch (e) {} }
        var selV = [];
        if (lkV) {
          try { var gV = lkV.parent; var fV = null; try { fV = gV.parent; } catch (e) {} selV.push((fV && fV.isValid && fV.constructor.name !== "Page" && fV.constructor.name !== "Spread") ? fV : gV); } catch (e) {}
        }
        selZoom(selV);
        return J({ ok: true, n: selV.length, msg: selV.length ? "Fui à imagem «" + nome + "»." : "Não encontrei a imagem «" + nome + "»." });
      }

      // Linha fina: seleciona os traços abaixo do limite.
      if (tipo === "linhaFina") {
        var limVL = parseFloat(nome); if (isNaN(limVL) || limVL <= 0) limVL = 0.125;
        var selL = [];
        comUnid(MeasurementUnits.POINTS, function () {
          try {
            var itsL = doc.allPageItems;
            for (var iL = 0; iL < itsL.length; iL++) {
              try {
                var oL = itsL[iL], scL = oL.strokeColor;
                var temL = scL && scL.isValid && scL.name !== "None" && scL.name !== "[None]";
                var swL = oL.strokeWeight;
                if (temL && swL > 0 && swL < limVL) selL.push(oL);
              } catch (e) {}
            }
          } catch (e) {}
        });
        selZoom(selL);
        return J({ ok: true, n: selL.length, msg: selL.length ? "Selecionei " + selL.length + " traço(s) fino(s)." : "Não encontrei linhas finas (pode ser de outro ficheiro — volta a Verificar)." });
      }

      // Texto a 2+ cores pequeno: seleciona as caixas.
      if (tipo === "texto2cores") {
        var limV2 = parseFloat(nome); if (isNaN(limV2) || limV2 <= 0) limV2 = 9;
        var frV2 = [], rgV2 = [];
        comUnid(MeasurementUnits.POINTS, function () {
          rgV2 = rangesPequenos(doc, limV2, true);
          for (var rV = 0; rV < rgV2.length; rV++) {
            try { var pfV = rgV2[rV].parentTextFrames; for (var qV = 0; qV < pfV.length; qV++) { var dV = false; for (var xV = 0; xV < frV2.length; xV++) { if (frV2[xV] === pfV[qV]) { dV = true; break; } } if (!dV) frV2.push(pfV[qV]); } } catch (e) {}
          }
        });
        var alvoV2 = frV2.length ? frV2 : rgV2;
        selZoom(alvoV2);
        return J({ ok: true, n: alvoV2.length, msg: alvoV2.length ? "Selecionei o texto pequeno a cores." : "Não encontrei esse texto (pode ser de outro ficheiro — volta a Verificar)." });
      }

      // Páginas: vai à última página.
      if (tipo === "paginas") {
        try { app.activeWindow.activePage = doc.pages.lastItem(); } catch (e) {}
        try { app.activeWindow.zoom(ZoomOptions.FIT_PAGE); } catch (e) {}
        return J({ ok: true, n: doc.pages.length, msg: "O documento tem " + doc.pages.length + " páginas. Fui à última." });
      }

      // Branco em sobreimpressão: seleciona esses objetos.
      if (tipo === "brancoSobreimpressao") {
        var lsBV = achaBranco(doc);
        selZoom(lsBV);
        return J({ ok: true, n: lsBV.length, msg: lsBV.length ? "Selecionei " + lsBV.length + " objeto(s) brancos com sobreimpressão." : "Não encontrei branco em sobreimpressão (pode ser de outro ficheiro — volta a Verificar)." });
      }

      // Não chega à sangria: seleciona esses elementos e mostra a sangria.
      if (tipo === "naoSangra") {
        var selNS = [];
        comUnid(MeasurementUnits.MILLIMETERS, function () { var lsNS = achaNaoSangra(doc); for (var iNS = 0; iNS < lsNS.length; iNS++) selNS.push(lsNS[iNS].it); });
        try { app.activeWindow.screenMode = ScreenModeOptions.PREVIEW_TO_BLEED; } catch (e) {}
        selZoom(selNS);
        return J({ ok: true, n: selNS.length, msg: selNS.length ? "Selecionei " + selNS.length + " elemento(s) que não chegam à sangria." : "Não encontrei elementos curtos de sangria (pode ser de outro ficheiro — volta a Verificar)." });
      }

      // Amostras por usar: lista os nomes (não há como as «selecionar» no documento).
      if (tipo === "naoUsadas") {
        var nomesNU = [];
        try {
          var usV = doc.unusedSwatches;
          for (var uV = 0; uV < usV.length; uV++) { try { var unV = usV[uV].name; if (unV && unV.charAt(0) !== "[") nomesNU.push(unV); } catch (e) {} }
        } catch (e) {}
        var txtNU = nomesNU.slice(0, 6).join(", ") + (nomesNU.length > 6 ? "…" : "");
        return J({ ok: true, n: nomesNU.length, msg: nomesNU.length ? ("Por usar (" + nomesNU.length + "): " + txtNU) : "Não há amostras por usar." });
      }


      // ===== 0.5.0 =====
      // Margem de segurança: seleciona as caixas de texto demasiado perto do corte.
      if (tipo === "margemSeguranca") {
        var mmV = parseFloat(nome); if (isNaN(mmV) || mmV <= 0) mmV = 5;
        var selMg = [];
        comUnid(MeasurementUnits.MILLIMETERS, function () { var lsMg = achaMargem(doc, mmV); for (var iMg = 0; iMg < lsMg.length; iMg++) selMg.push(lsMg[iMg].tf); });
        selZoom(selMg);
        return J({ ok: true, n: selMg.length, msg: selMg.length ? "Selecionei " + selMg.length + " caixa(s) de texto a menos de " + mmV + " mm do corte." : "Não encontrei texto tão perto do corte (pode ser de outro ficheiro — volta a Verificar)." });
      }

      // Objetos fora da página: seleciona-os e mostra-os.
      if (tipo === "foraPagina") {
        var lsFp = achaForaPagina(doc);
        try { app.activeWindow.zoom(ZoomOptions.SHOW_ALL); } catch (e) {}
        selZoom(lsFp);
        return J({ ok: true, n: lsFp.length, msg: lsFp.length ? "Selecionei " + lsFp.length + " objeto(s) fora da página." : "Não encontrei objetos fora da página (pode ser de outro ficheiro — volta a Verificar)." });
      }


      // ===== 0.7.0 =====
      if (tipo === "textoBrancoPequeno") {
        var limTV = parseFloat(nome); if (isNaN(limTV) || limTV <= 0) limTV = 7;
        var frTV = [], rgTV = [];
        comUnid(MeasurementUnits.POINTS, function () {
          rgTV = rangesBrancoPequeno(doc, limTV);
          for (var rV = 0; rV < rgTV.length; rV++) {
            try { var pfT = rgTV[rV].parentTextFrames; for (var qT = 0; qT < pfT.length; qT++) { var dT = false; for (var xT = 0; xT < frTV.length; xT++) { if (frTV[xT] === pfT[qT]) { dT = true; break; } } if (!dT) frTV.push(pfT[qT]); } } catch (e) {}
          }
        });
        var alvoTV = frTV.length ? frTV : rgTV;
        selZoom(alvoTV);
        return J({ ok: true, n: alvoTV.length, msg: alvoTV.length ? "Selecionei o texto branco abaixo de " + limTV + " pt." : "Não encontrei esse texto (pode ser de outro ficheiro — volta a Verificar)." });
      }

      return J({ ok: false, erro: "Pedido desconhecido: " + tipo });
    } catch (e) {
      return J({ ok: false, erro: String(e) });
    }
  };

  "ok";
})();
