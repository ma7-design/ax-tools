/* Coletor Illustrator — lê o documento aberto e devolve os FACTOS em JSON, para
   o mesmo motor de regras (regras.js). ES3, defensivo, com serializador mínimo (J).
   Nota: sangria e resolução efetiva das imagens não são fiáveis por script no
   Illustrator (confirmam-se na verificação do PDF), por isso não são recolhidas aqui. */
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
  // Reforço pelo nome: só a amostra de SISTEMA (sempre entre parênteses retos), nunca uma
  // cor do utilizador chamada "Registo de cor". A deteção real é por colorType (abaixo).
  var RE_REGISTO = /^\[\s*(registration|registo|registro|registraci[oó]n|registrazione|passermarken|rep[eé]rage)\s*\]$/i;
  function ehRegisto(color) {
    try {
      if (!color || color.typename !== "SpotColor" || !color.spot) return false;
      // À prova de idioma: a cor de registo tem colorType REGISTRATION em qualquer língua.
      try { if (color.spot.colorType === ColorModel.REGISTRATION) return true; } catch (e) {}
      return RE_REGISTO.test(color.spot.name);
    } catch (e) { return false; }
  }

  // Pixels (largura, altura) de uma imagem LIGADA: primeiro pelos metadados (XMP) e, se faltarem,
  // pelo cabeçalho do próprio ficheiro (PNG ou JPEG). Nas imagens incorporadas não há como saber.
  function dimsImagem(pq, fq) {
    try {
      var x = ""; try { x = String(pq.xmpMetadata); } catch (e) {}
      var mw = x.match(/(?:exif|tiff):(?:PixelXDimension|ImageWidth)(?:[^>]*>([0-9]+)<|="([0-9]+)")/);
      var mh = x.match(/(?:exif|tiff):(?:PixelYDimension|ImageLength)(?:[^>]*>([0-9]+)<|="([0-9]+)")/);
      if (mw && mh) {
        var w0 = parseInt(mw[1] || mw[2], 10), h0 = parseInt(mh[1] || mh[2], 10);
        if (w0 > 0 && h0 > 0) return { w: w0, h: h0 };
      }
    } catch (e) {}
    var res = null;
    try {
      fq.encoding = "BINARY";
      if (!fq.open("r")) return null;
      var head = fq.read(24);
      if (head.length >= 24 && head.charCodeAt(0) === 0x89 && head.substr(1, 3) === "PNG") {
        var pw = head.charCodeAt(16) * 16777216 + head.charCodeAt(17) * 65536 + head.charCodeAt(18) * 256 + head.charCodeAt(19);
        var ph = head.charCodeAt(20) * 16777216 + head.charCodeAt(21) * 65536 + head.charCodeAt(22) * 256 + head.charCodeAt(23);
        if (pw > 0 && ph > 0) res = { w: pw, h: ph };
      } else if (head.length >= 2 && head.charCodeAt(0) === 0xFF && head.charCodeAt(1) === 0xD8) {
        fq.seek(2);
        for (var g = 0; g < 400; g++) {
          var b = fq.read(1); if (!b.length) break;
          if (b.charCodeAt(0) !== 0xFF) continue;
          var mk = fq.read(1); if (!mk.length) break;
          var c = mk.charCodeAt(0);
          if (c === 0xFF) { fq.seek(fq.tell() - 1); continue; }
          if (c === 0xD8 || c === 0x01 || (c >= 0xD0 && c <= 0xD7)) continue;
          var lb = fq.read(2); if (lb.length < 2) break;
          var len = lb.charCodeAt(0) * 256 + lb.charCodeAt(1);
          if ((c >= 0xC0 && c <= 0xC3) || (c >= 0xC5 && c <= 0xC7) || (c >= 0xC9 && c <= 0xCB) || (c >= 0xCD && c <= 0xCF)) {
            var sof = fq.read(5);
            if (sof.length >= 5) {
              var jh = sof.charCodeAt(1) * 256 + sof.charCodeAt(2), jw = sof.charCodeAt(3) * 256 + sof.charCodeAt(4);
              if (jw > 0 && jh > 0) res = { w: jw, h: jh };
            }
            break;
          }
          fq.seek(fq.tell() + len - 2);
        }
      }
    } catch (e) {}
    try { fq.close(); } catch (e2) {}
    return res;
  }

  // Branco? (CMYK 0/0/0/0, RGB quase branco, cinzento 0%).
  function ehBrancoIL(c) {
    try {
      if (!c) return false;
      var tn = c.typename;
      if (tn === "CMYKColor") return c.cyan < 0.5 && c.magenta < 0.5 && c.yellow < 0.5 && c.black < 0.5;
      if (tn === "RGBColor") return c.red >= 250 && c.green >= 250 && c.blue >= 250;
      if (tn === "GrayColor") return c.gray < 0.5;
      // Cor global (amostra): branca se o tom for 0 por cento ou se a cor-base for branca.
      if (tn === "SpotColor") { if (c.tint < 0.5) return true; return ehBrancoIL(c.spot.color); }
    } catch (e) {}
    return false;
  }

  var out = { ok: true, host: "illustrator", nome: "", factos: [] };

  try {
    if (app.documents.length === 0) return J({ ok: false, erro: "Nenhum documento aberto no Illustrator." });
    var doc = app.activeDocument;
    out.nome = doc.name;
    var F = out.factos;

    F.push({ tipo: "documento", nome: doc.name, pranchetas: doc.artboards.length });

    // Modo de cor do documento (RGB vs CMYK) — crítico para impressão
    try {
      var esp = (doc.documentColorSpace == DocumentColorSpace.RGB) ? "RGB" : "CMYK";
      F.push({ tipo: "perfilDoc", espaco: esp });
    } catch (e) {}

    // Assinatura de uma cor (para comparar amostra vs cor aplicada: no Illustrator
    // os objetos referem as cores por VALOR, não pelo nome da amostra).
    function sigCor(c) {
      try {
        if (!c) return null;
        var tn = c.typename;
        if (tn === "SpotColor") { try { return "spot:" + c.spot.name; } catch (e) { return null; } }
        if (tn === "CMYKColor") return "cmyk:" + Math.round(c.cyan) + "," + Math.round(c.magenta) + "," + Math.round(c.yellow) + "," + Math.round(c.black);
        if (tn === "RGBColor") return "rgb:" + Math.round(c.red) + "," + Math.round(c.green) + "," + Math.round(c.blue);
        if (tn === "GrayColor") return "gray:" + Math.round(c.gray);
      } catch (e) {}
      return null;
    }
    // Varredura de uso: que cores estão aplicadas (direto, em texto, ou nos stops de
    // um gradiente). As amostras por omissão do Illustrator (CMYK Red/Cyan…, White,
    // Black) existem sempre; não devem ser assinaladas se não estão a ser usadas.
    var usadas = {}, usadasGrad = {}, usadasPat = {};
    try {
      function marcaUso(c) {
        try {
          if (!c) return;
          if (c.typename === "GradientColor") { try { usadasGrad[c.gradient.name] = true; } catch (e) {} try { var gs = c.gradient.gradientStops; for (var gi = 0; gi < gs.length; gi++) { var s2 = sigCor(gs[gi].color); if (s2) usadas[s2] = true; } } catch (e) {} return; }
          if (c.typename === "PatternColor") { try { usadasPat[c.pattern.name] = true; } catch (e) {} return; }
          var ps = sigCor(c); if (ps) usadas[ps] = true;
        } catch (e) {}
      }
      try { var pitU = doc.pathItems; for (var iu = 0; iu < pitU.length; iu++) { try { var paU = pitU[iu]; if (paU.filled) marcaUso(paU.fillColor); if (paU.stroked) marcaUso(paU.strokeColor); } catch (e) {} } } catch (e) {}
      try { var cpU = doc.compoundPathItems; for (var cu = 0; cu < cpU.length; cu++) { try { var ppU = cpU[cu].pathItems; for (var cp = 0; cp < ppU.length; cp++) { try { if (ppU[cp].filled) marcaUso(ppU[cp].fillColor); if (ppU[cp].stroked) marcaUso(ppU[cp].strokeColor); } catch (e) {} } } catch (e) {} } } catch (e) {}
      try { var tfU = doc.textFrames; for (var tu = 0; tu < tfU.length; tu++) { try { var caU = tfU[tu].textRange.characterAttributes; marcaUso(caU.fillColor); try { marcaUso(caU.strokeColor); } catch (e) {} } catch (e) {} } } catch (e) {}
    } catch (e) {}

    // Amostras: diretas (Pantone), RGB/CMYK, TAC, preto falso
    try {
      for (var s = 0; s < doc.swatches.length; s++) {
        try {
          var sw = doc.swatches[s], nome = sw.name;
          if (!nome || nome === "[None]" || nome === "[Nenhuma]") continue;
          var low = ("" + nome).toLowerCase();
          if (low === "registration" || low === "registo" || low === "[registration]" || low === "[registo]" ||
              low === "paper" || low === "papel" || low === "none" || low === "nenhuma" ||
              low === "black" || low === "preto" || low === "white" || low === "branco") continue;
          var col = sw.color, tn = col ? col.typename : "";
          var ssw = sigCor(col);
          if (!ssw || !usadas[ssw]) continue; // amostra não usada na arte — ignora (a limpeza trata disso)
          // No Illustrator, uma cor de PROCESSO GLOBAL também tem typename "SpotColor"
          // (ex.: "Black 2"). Só é cor direta/Pantone se o colorType do spot for SPOT.
          // Se for PROCESS, avaliamos a cor real por baixo (CMYK/RGB), como qualquer outra.
          var eff = col, effTn = tn;
          if (tn === "SpotColor") {
            var sp = null, ct = null;
            try { sp = col.spot; ct = sp.colorType; } catch (e) {}
            var sn = ""; try { sn = sp.name; } catch (e) {}
            if (ct === ColorModel.REGISTRATION || RE_REGISTO.test(sn)) continue; // tratado em "registo usado"
            if (ct === ColorModel.SPOT) { F.push({ tipo: "corDireta", nome: sn || nome }); continue; }
            // Cor de PROCESSO GLOBAL (quadradinho cinzento). É o estado desejado — não é erro.
            // (O "ligar Global" trata-se à parte, mais abaixo.)
            // Mas a COBERTURA DE TINTA conta na mesma: lê o CMYK por baixo do global.
            // (Sem isto, com tudo global, o aviso de tinta a mais nunca aparecia.)
            try {
              var baseG = sp.color;
              if (baseG && baseG.typename === "CMYKColor") {
                var tacG = baseG.cyan + baseG.magenta + baseG.yellow + baseG.black;
                if (tacG > 280) F.push({ tipo: "tac", nome: nome, valor: Math.round(tacG) });
              }
            } catch (e) {}
            continue;
          }
          if (effTn === "RGBColor") {
            var r = eff.red, g = eff.green, b = eff.blue;
            var mx = Math.max(r, Math.max(g, b)), mn = Math.min(r, Math.min(g, b));
            if (mx <= 50 && (mx - mn) <= 20) F.push({ tipo: "pretoFalso", nome: nome });
            else F.push({ tipo: "corRGB", nome: nome });
          } else if (effTn === "CMYKColor") {
            F.push({ tipo: "corCMYK", nome: nome });
            var tac = eff.cyan + eff.magenta + eff.yellow + eff.black;
            if (tac > 280) F.push({ tipo: "tac", nome: nome, valor: Math.round(tac) });
          }
        } catch (e) {}
      }
    } catch (e) {}

    var regUsado = false;

    // Caminhos: linhas finas + [Registo] usado (um só ciclo)
    try {
      var minLin = 9999, nLin = 0, pit = doc.pathItems;
      for (var p = 0; p < pit.length; p++) {
        try {
          var pa = pit[p];
          if (pa.stroked && pa.strokeWidth > 0 && pa.strokeWidth < 0.125) { nLin++; if (pa.strokeWidth < minLin) minLin = pa.strokeWidth; }
          if (!regUsado && ((pa.filled && ehRegisto(pa.fillColor)) || (pa.stroked && ehRegisto(pa.strokeColor)))) regUsado = true;
        } catch (e) {}
      }
      if (nLin > 0) F.push({ tipo: "linhaFina", pt: minLin, n: nLin });
    } catch (e) {}

    // Texto: corpo mínimo, preto rico pequeno, 2+ cores pequeno, e [Registo]
    try {
      var minPt = 9999, pretos = {}, texto2min = 0, tf = doc.textFrames;
      for (var t = 0; t < tf.length; t++) {
        try {
          var ca = tf[t].textRange.characterAttributes, ps = ca.size;
          var fc = null; try { fc = ca.fillColor; } catch (e) {}
          if (!regUsado && ehRegisto(fc)) regUsado = true;
          if (!ps) continue;
          // Ignora caixas vazias/só-espaços (invisíveis — não são texto pequeno de verdade).
          var cont = ""; try { cont = String(tf[t].contents); } catch (e) {}
          if (!/[^\s ]/.test(cont)) continue;
          if (ps < minPt) minPt = ps;
          if (fc && fc.typename === "CMYKColor") {
            var c = fc.cyan, m = fc.magenta, y = fc.yellow, k = fc.black;
            if (ps < 12 && k >= 70 && (c + m + y) >= 20) pretos["cor do texto"] = true;
            if (ps < 9 && k < 70) {
              var nz = 0; if (c > 0) nz++; if (m > 0) nz++; if (y > 0) nz++; if (k > 0) nz++;
              if (nz >= 2 && (!texto2min || ps < texto2min)) texto2min = ps;
            }
          }
        } catch (e) {}
      }
      // Reporta até 12 (ecrã usa 12 px; impressão usa 5 pt). O perfil decide em regras.js.
      if (minPt < 12) F.push({ tipo: "corpoMinimo", pt: Math.round(minPt * 10) / 10 });
      for (var pn in pretos) { if (pretos.hasOwnProperty(pn)) F.push({ tipo: "pretoRicoTexto", nome: pn }); }
      if (texto2min) F.push({ tipo: "texto2cores", pt: Math.round(texto2min * 10) / 10 });
    } catch (e) {}

    if (regUsado) F.push({ tipo: "registoUsado" });

    // Ligações: imagens colocadas em falta + imagens incorporadas (agregadas)
    try {
      for (var pl = 0; pl < doc.placedItems.length; pl++) {
        try {
          var plc = doc.placedItems[pl], nm3 = "imagem colocada", falta = false;
          try { nm3 = plc.file ? plc.file.name : "imagem colocada"; } catch (e) {}
          try { falta = plc.file ? !plc.file.exists : true; } catch (e) { falta = true; }
          if (falta) F.push({ tipo: "ligacao", nome: nm3, estado: "falta", incorporada: false });
        } catch (e) {}
      }
      // (Imagens incorporadas deixaram de dar aviso: no Illustrator imprimem bem e não há como mudar por script.)
    } catch (e) {}

    // Fontes em falta: compara as fontes usadas no texto (palavra a palavra) com as instaladas.
    // (O Illustrator não diz se uma fonte é Type 1, por isso esse aviso só existe no InDesign.)
    try {
      var vistas = {}, nPal = 0, tfsF = doc.textFrames;
      for (var fi = 0; fi < tfsF.length && nPal < 4000; fi++) {
        try {
          var tff = tfsF[fi], cf = ""; try { cf = String(tff.contents); } catch (e) {}
          if (!/[^\s ]/.test(cf)) continue;
          var wf = tff.textRange.words, nw = Math.min(wf.length, 300);
          for (var wi = 0; wi < nw; wi++) {
            nPal++;
            var fnm = ""; try { fnm = wf[wi].characterAttributes.textFont.name; } catch (e) { fnm = "?"; }
            vistas[fnm ? fnm : "?"] = true;
          }
        } catch (e) {}
      }
      for (var nomeF in vistas) {
        if (!vistas.hasOwnProperty(nomeF)) continue;
        if (nomeF === "?") { F.push({ tipo: "fonte", nome: "(fonte desconhecida)", estado: "indisponivel", fontType: "" }); continue; }
        var instalada = true; try { app.textFonts.getByName(nomeF); } catch (e) { instalada = false; }
        if (!instalada) F.push({ tipo: "fonte", nome: nomeF, estado: "indisponivel", fontType: "" });
      }
    } catch (e) {}

    // Resolução efetiva das imagens LIGADAS = pixels do ficheiro / tamanho em que está colocada
    // (a escala vem da matriz, por isso conta mesmo com rotação). As incorporadas perdem os
    // metadados e não se conseguem medir: só se conta quantas são.
    try {
      for (var qi = 0; qi < doc.placedItems.length; qi++) {
        try {
          var pq = doc.placedItems[qi], fq = null; try { fq = pq.file; } catch (e) {}
          if (!fq || !fq.exists) continue;
          var dims = dimsImagem(pq, fq); if (!dims) continue;
          var bq = pq.boundingBox, mq = pq.matrix;
          var nw0 = bq[2] - bq[0], nh0 = bq[1] - bq[3];
          var sxq = Math.sqrt(mq.mValueA * mq.mValueA + mq.mValueB * mq.mValueB), syq = Math.sqrt(mq.mValueC * mq.mValueC + mq.mValueD * mq.mValueD);
          if (!(nw0 > 0 && nh0 > 0 && sxq > 0 && syq > 0)) continue;
          var ppiX = dims.w * 72 / (nw0 * sxq), ppiY = dims.h * 72 / (nh0 * syq);
          F.push({ tipo: "imagem", nome: fq.name, ppi: Math.min(ppiX, ppiY) });
        } catch (e) {}
      }
      var nInc = doc.rasterItems.length;
      if (nInc > 0) F.push({ tipo: "incorporadas", n: nInc });
    } catch (e) {}

    // Margem de segurança: distância (em mm) das caixas de texto ao limite da prancheta. O painel decide o limite.
    try {
      var distM = [], tfsM = doc.textFrames, abM = doc.artboards;
      for (var mi = 0; mi < tfsM.length; mi++) {
        try {
          var tfm = tfsM[mi], ctm = ""; try { ctm = String(tfm.contents); } catch (e) {}
          if (!/[^\s ]/.test(ctm)) continue;
          var bm = tfm.visibleBounds, cxm = (bm[0] + bm[2]) / 2, cym = (bm[1] + bm[3]) / 2, arm = null;
          for (var ai = 0; ai < abM.length; ai++) {
            var rr = abM[ai].artboardRect;
            if (cxm >= rr[0] && cxm <= rr[2] && cym <= rr[1] && cym >= rr[3]) { arm = rr; break; }
          }
          if (!arm) continue;
          var dpt = Math.min(bm[0] - arm[0], arm[2] - bm[2], arm[1] - bm[1], bm[3] - arm[3]);
          var dmm = dpt * 25.4 / 72;
          if (dmm < 20) distM.push(Math.round(dmm * 10) / 10);
        } catch (e) {}
      }
      if (distM.length) { distM.sort(function (a, b) { return a - b; }); F.push({ tipo: "margemSeguranca", dist: distM.slice(0, 100) }); }
    } catch (e) {}

    // Objetos esquecidos fora das pranchetas: podem sair no PDF ou pesar.
    try {
      var nFora = 0, abF = doc.artboards;
      function contaFora(layer) {
        try { if (!layer.visible) return; } catch (e) {}
        try { if (layer.printable === false) return; } catch (e) {}
        try {
          var pis = layer.pageItems;
          for (var pi = 0; pi < pis.length; pi++) {
            try {
              var it = pis[pi];
              if (it.hidden) continue;
              try { if (it.guides) continue; } catch (e) {}
              var bf = it.visibleBounds, dentro = false;
              for (var ak = 0; ak < abF.length; ak++) {
                var rf = abF[ak].artboardRect;
                if (!(bf[2] < rf[0] || bf[0] > rf[2] || bf[1] < rf[3] || bf[3] > rf[1])) { dentro = true; break; }
              }
              if (!dentro) nFora++;
            } catch (e) {}
          }
        } catch (e) {}
        try { for (var sl = 0; sl < layer.layers.length; sl++) contaFora(layer.layers[sl]); } catch (e) {}
      }
      for (var li = 0; li < doc.layers.length; li++) contaFora(doc.layers[li]);
      if (nFora > 0) F.push({ tipo: "foraPagina", n: nFora });
    } catch (e) {}

    // Branco com sobreimpressão (desaparece na impressão): preenchimentos brancos e texto branco.
    try {
      var nBO = 0, pitB = doc.pathItems;
      for (var bo = 0; bo < pitB.length; bo++) {
        try { var pbo = pitB[bo]; if (pbo.filled && pbo.fillOverprint === true && ehBrancoIL(pbo.fillColor)) nBO++; } catch (e) {}
      }
      var tfB = doc.textFrames;
      for (var bt = 0; bt < tfB.length; bt++) {
        try { var cab = tfB[bt].textRange.characterAttributes; if (cab.overprintFill === true && ehBrancoIL(cab.fillColor)) nBO++; } catch (e) {}
      }
      if (nBO > 0) F.push({ tipo: "brancoSobreimpressao", n: nBO });
    } catch (e) {}

    // Texto branco pequeno: tamanhos (pt) do texto branco abaixo de 12 pt. O painel decide o limite.
    try {
      var ptsW = [], tfW = doc.textFrames;
      for (var wt = 0; wt < tfW.length; wt++) {
        try {
          var tfw = tfW[wt], cw = ""; try { cw = String(tfw.contents); } catch (e) {}
          if (!/[^\s ]/.test(cw)) continue;
          var caw = tfw.textRange.characterAttributes, szw = caw.size;
          if (szw && szw < 12 && ehBrancoIL(caw.fillColor)) ptsW.push(Math.round(szw * 10) / 10);
        } catch (e) {}
      }
      if (ptsW.length) { ptsW.sort(function (a, b) { return a - b; }); F.push({ tipo: "textoBrancoPequeno", pts: ptsW.slice(0, 100) }); }
    } catch (e) {}

    // Elementos que tocam o limite da prancheta: quanto passam para lá (mm). O painel compara com a sangria do destino.
    try {
      var extraS = [], abS = doc.artboards, epsS = 0.5, candS = [];
      try { for (var c1 = 0; c1 < doc.pathItems.length && c1 < 4000; c1++) { var p1 = doc.pathItems[c1]; try { if (p1.filled && !p1.guides && !p1.clipping && !p1.hidden) candS.push(p1); } catch (e) {} } } catch (e) {}
      try { for (var c2 = 0; c2 < doc.placedItems.length; c2++) candS.push(doc.placedItems[c2]); } catch (e) {}
      try { for (var c3 = 0; c3 < doc.rasterItems.length; c3++) candS.push(doc.rasterItems[c3]); } catch (e) {}
      for (var cs = 0; cs < candS.length; cs++) {
        try {
          var gbs = candS[cs].geometricBounds, cxs = (gbs[0] + gbs[2]) / 2, cys = (gbs[1] + gbs[3]) / 2, ars = null;
          for (var as2 = 0; as2 < abS.length; as2++) { var rs = abS[as2].artboardRect; if (cxs >= rs[0] && cxs <= rs[2] && cys <= rs[1] && cys >= rs[3]) { ars = rs; break; } }
          if (!ars) continue;
          var exs = 1e9, toca = false;
          if (gbs[0] <= ars[0] + epsS) { toca = true; exs = Math.min(exs, ars[0] - gbs[0]); }
          if (gbs[2] >= ars[2] - epsS) { toca = true; exs = Math.min(exs, gbs[2] - ars[2]); }
          if (gbs[1] >= ars[1] - epsS) { toca = true; exs = Math.min(exs, gbs[1] - ars[1]); }
          if (gbs[3] <= ars[3] + epsS) { toca = true; exs = Math.min(exs, ars[3] - gbs[3]); }
          if (toca) extraS.push(Math.round(exs * 25.4 / 72 * 10) / 10);
        } catch (e) {}
      }
      if (extraS.length) { extraS.sort(function (a, b) { return a - b; }); F.push({ tipo: "naoSangra", extra: extraS.slice(0, 100) }); }
    } catch (e) {}

    // Informação (não são alertas): imagens incorporadas em RGB e camadas ocultas com conteúdo.
    try {
      var nRGB = 0, rIs = doc.rasterItems;
      for (var ri2 = 0; ri2 < rIs.length; ri2++) { try { if (rIs[ri2].imageColorSpace == ImageColorSpace.RGB) nRGB++; } catch (e) {} }
      if (nRGB > 0) F.push({ tipo: "imagensRGB", n: nRGB });
    } catch (e) {}
    try {
      var nCO = 0;
      function scanOculta(layer) {
        try { if (!layer.visible) { var cnt = 0; try { cnt = layer.pageItems.length; } catch (e) {} if (cnt > 0) nCO++; } } catch (e) {}
        try { for (var sl2 = 0; sl2 < layer.layers.length; sl2++) scanOculta(layer.layers[sl2]); } catch (e) {}
      }
      for (var lo = 0; lo < doc.layers.length; lo++) scanOculta(doc.layers[lo]);
      if (nCO > 0) F.push({ tipo: "camadasOcultas", n: nCO });
    } catch (e) {}

    // Só sugerir limpeza se houver MESMO amostras por usar (senão reaparecia sempre,
    // mesmo quando o botão Aplicar não tinha nada para remover). Mesma lógica do applier.
    try {
      var haNaoUsadas = false;
      for (var sv = 0; sv < doc.swatches.length && !haNaoUsadas; sv++) {
        try {
          var svw = doc.swatches[sv], svn = svw.name;
          if (!svn || svn === "[None]" || svn === "[Nenhuma]" || svn === "[Registration]" || svn === "[Registo]") continue;
          var cv = svw.color, cvt = cv ? cv.typename : "";
          if (cvt === "NoColor" || cvt === "") continue;
          if (cvt === "GradientColor") { try { if (cv.gradient && !usadasGrad[cv.gradient.name]) haNaoUsadas = true; } catch (e) {} continue; }
          if (cvt === "PatternColor") { try { if (cv.pattern && !usadasPat[cv.pattern.name]) haNaoUsadas = true; } catch (e) {} continue; }
          if (ehRegisto(cv)) continue;
          var kv = sigCor(cv);
          if (kv && !usadas[kv]) haNaoUsadas = true;
        } catch (e) {}
      }
      // Também há que limpar se existirem grupos de cor (pastas) vazios com nome.
      if (!haNaoUsadas) {
        try {
          for (var eg = 0; eg < doc.swatchGroups.length; eg++) {
            try {
              var egg = doc.swatchGroups[eg], egn = "";
              try { egn = egg.name; } catch (e) {}
              if (!egn) continue;
              var egs = egg.getAllSwatches();
              if (egs && egs.length === 0) { haNaoUsadas = true; break; }
            } catch (e) {}
          }
        } catch (e) {}
      }
      if (haNaoUsadas) F.push({ tipo: "limparCores" });
    } catch (e) {}

    // Cores de processo SEM "Global" → sugerir LIGAR o Global (como no InDesign:
    // mexer na amostra muda em todos os objetos). Apanha CMYK e RGB. As Pantone/diretas
    // (SpotColor+SPOT) já são globais de origem e as já-globais (SpotColor+PROCESS) ficam
    // de fora; as amostras do sistema ([Nenhuma]/[Registo]/Papel) também.
    try {
      var nSemGlobal = 0;
      for (var gg = 0; gg < doc.swatches.length; gg++) {
        try {
          var ggw = doc.swatches[gg], ggn = ggw.name;
          if (!ggn) continue;
          var bare = ("" + ggn).toLowerCase().replace(/^\[|\]$/g, "");
          if (bare === "none" || bare === "nenhuma" || bare === "registration" || bare === "registo" ||
              bare === "paper" || bare === "papel" || bare === "") continue;
          var ggc = ggw.color, ggtn = ggc ? ggc.typename : "";
          // Já global ou Pantone (ambas SpotColor) → não precisa.
          if (ggtn === "SpotColor") continue;
          if (ggtn === "CMYKColor" || ggtn === "RGBColor") nSemGlobal++;
        } catch (e) {}
      }
      if (nSemGlobal > 0) F.push({ tipo: "corSemGlobal", n: nSemGlobal });
    } catch (e) {}

    // Unir os pretos: se houver 2+ amostras pretas (pretos a mais no documento).
    // Deteta pelo VALOR da cor (escuro e neutro) — apanha pretos ricos, K, globais, etc.
    try {
      function rgbAprox(c) {
        try {
          if (!c) return null;
          var tn = c.typename;
          if (tn === "SpotColor") { try { return rgbAprox(c.spot.color); } catch (e) { return null; } }
          if (tn === "RGBColor") return [c.red, c.green, c.blue];
          if (tn === "CMYKColor") { var k = c.black / 100; return [255 * (1 - c.cyan / 100) * (1 - k), 255 * (1 - c.magenta / 100) * (1 - k), 255 * (1 - c.yellow / 100) * (1 - k)]; }
          if (tn === "GrayColor") { var v = 255 * (1 - c.gray / 100); return [v, v, v]; }
        } catch (e) {}
        return null;
      }
      function ehPreto(c) {
        var rgb = rgbAprox(c); if (!rgb) return false;
        var mx = Math.max(rgb[0], Math.max(rgb[1], rgb[2])), mn = Math.min(rgb[0], Math.min(rgb[1], rgb[2]));
        return (mx <= 65 && (mx - mn) <= 22);
      }
      var nPretos = 0;
      for (var pb = 0; pb < doc.swatches.length; pb++) {
        try {
          var pbw = doc.swatches[pb], pbn = pbw.name;
          if (!pbn || pbn === "[None]" || pbn === "[Nenhuma]") continue;
          if (ehRegisto(pbw.color)) continue; // a cor de registo não é um preto para fundir (qualquer idioma)
          if (ehPreto(pbw.color)) nPretos++;
        } catch (e) {}
      }
      if (nPretos >= 2) F.push({ tipo: "unirPretos", n: nPretos });
    } catch (e) {}

  } catch (e) {
    return J({ ok: false, erro: String(e) });
  }

  return J(out);
})();
