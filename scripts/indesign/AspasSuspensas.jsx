// AspasSuspensas.jsx - InDesign
// Põe as aspas de abertura fora da margem e alinha as letras.
// Uso: selecionar uma ou mais caixas de texto (ou pôr o cursor numa) e correr o script.
// As letras ficam onde estavam: a caixa cresce para a esquerda a largura das aspas.
// Pode ser corrido de novo se a fonte, o corpo ou o texto mudarem.
// Anular: Cmd+Z (Mac) ou Ctrl+Z (Windows), uma só vez.

(function () {
    if (app.name.indexOf("InDesign") === -1) {
        alert("Este script é só para o InDesign.");
        return;
    }

    var ETIQUETA = "aspasSuspensasPt";
    // “ " « „ ‘ ' ‹ ‚
    var ASPAS = "\u201C\u0022\u00AB\u201E\u2018\u0027\u2039\u201A";

    if (app.documents.length === 0 || app.selection.length === 0) {
        alert("Seleciona primeiro uma caixa de texto.");
        return;
    }

    // Quantos caracteres ficam fora: as aspas e um eventual espaço a seguir
    function contaAspas(texto) {
        var n = 0;
        while (n < texto.length && ASPAS.indexOf(texto.charAt(n)) !== -1) { n++; }
        if (n === 0) { return 0; }
        while (n < texto.length && /[ \u00A0\u2009\u200A\u202F]/.test(texto.charAt(n))) { n++; }
        return n;
    }

    function alinhadoAEsquerda(p) {
        return p.justification === Justification.LEFT_ALIGN ||
               p.justification === Justification.LEFT_JUSTIFIED ||
               p.justification === Justification.FULLY_JUSTIFIED;
    }

    function alargaParaEsquerda(caixa, valor) {
        var b = caixa.geometricBounds;
        caixa.geometricBounds = [b[0], b[1] - valor, b[2], b[3]];
    }

    // Caixas a tratar, sem repetir
    function recolheCaixas() {
        var lista = [], vistos = {}, i, s, c;
        for (i = 0; i < app.selection.length; i++) {
            s = app.selection[i];
            c = null;
            if (s.constructor.name === "TextFrame") {
                c = s;
            } else if (s.hasOwnProperty("parentTextFrames") && s.parentTextFrames.length > 0) {
                c = s.parentTextFrames[0];
            }
            if (c !== null && !vistos[c.id]) { vistos[c.id] = true; lista.push(c); }
        }
        return lista;
    }

    function trataCaixa(caixa) {
        var ps, i, p, n, ip, largura, larguras = [], maior = 0, antigo;

        if (caixa.previousTextFrame !== null || caixa.nextTextFrame !== null) { return "está ligada a outra caixa"; }
        if (caixa.textFramePreferences.textColumnCount > 1) { return "tem mais de uma coluna"; }
        if (caixa.locked) { return "está bloqueada"; }
        if (caixa.absoluteRotationAngle !== 0) { return "está rodada"; }
        if (caixa.overflows) { return "tem texto a mais, que não cabe"; }

        ps = caixa.paragraphs.everyItem().getElements();

        // 1. Medir as aspas de cada parágrafo
        for (i = 0; i < ps.length; i++) {
            p = ps[i];
            larguras[i] = 0;
            n = alinhadoAEsquerda(p) ? contaAspas(String(p.contents)) : 0;
            if (n > 0 && p.insertionPoints.length > n) {
                ip = p.insertionPoints;
                largura = ip[n].horizontalOffset - ip[0].horizontalOffset;
                if (largura > 0) { larguras[i] = largura; }
            }
            if (larguras[i] > maior) { maior = larguras[i]; }
        }
        if (maior === 0) { return "não tem aspas no início de um parágrafo alinhado à esquerda"; }

        // 2. Desfazer uma passagem anterior deste script
        antigo = parseFloat(caixa.extractLabel(ETIQUETA));
        if (!isNaN(antigo) && antigo > 0) {
            for (i = 0; i < ps.length; i++) {
                if (larguras[i] > 0) { ps[i].firstLineIndent = 0; }
                ps[i].leftIndent = Math.max(0, ps[i].leftIndent - antigo);
            }
            alargaParaEsquerda(caixa, -antigo);
        }

        // 3. Alargar a caixa e recuar o texto o mesmo valor
        alargaParaEsquerda(caixa, maior);
        for (i = 0; i < ps.length; i++) {
            ps[i].leftIndent = ps[i].leftIndent + maior;
            if (larguras[i] > 0) { ps[i].firstLineIndent = -larguras[i]; }
        }
        caixa.insertLabel(ETIQUETA, String(maior));
        return "";
    }

    function principal() {
        var unidade = app.scriptPreferences.measurementUnit;
        var caixas, i, motivo, feitas = 0, avisos = [];
        app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS;
        try {
            caixas = recolheCaixas();
            for (i = 0; i < caixas.length; i++) {
                motivo = trataCaixa(caixas[i]);
                if (motivo === "") { feitas++; } else { avisos.push("- Uma caixa " + motivo + "."); }
            }
        } finally {
            app.scriptPreferences.measurementUnit = unidade;
        }
        if (caixas.length === 0) {
            alert("Seleciona uma caixa de texto ou põe o cursor dentro dela.");
        } else if (avisos.length > 0) {
            alert("Caixas alinhadas: " + feitas + "\nFicaram como estavam:\n" + avisos.join("\n"));
        }
    }

    app.doScript(principal, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, "Aspas suspensas");
})();
