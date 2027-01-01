#targetengine "sublinhadoAoVivo"
// SublinhadoAoVivo.jsx - só para o InDesign
// Um painel que faz tudo: sublinha a seleção, com a linha aberta nas caudas e nos
// espaços, e muda a cor, a espessura e a distância com efeito imediato.
// Cria estilos de caractere por tamanho de letra; ao mudar os valores, mudam todas
// as palavras do documento com o mesmo tamanho sublinhadas por este painel.
// Pensado para fundo branco (o corte é um contorno da cor do papel).

(function () {
    if (app.name.indexOf("InDesign") === -1) { alert("Este script é só para o InDesign."); return; }
    if (app.documents.length === 0) { alert("Abre primeiro um documento."); return; }

    var ESPESSURA = 0.055, DISTANCIA = 0.13, FOLGA = 0.06;   // em proporção do corpo
    var LACOS  = /[gj]/;
    var CAUDAS = /[pqy\u00E7\u00FD\u00FFQ\u00C7,;()\[\]{}]/;
    var NOSSO  = /^Sublinhado (cauda |la\u00E7o )?[\d.]+ pt$/;
    var COR_TEXTO = "(Cor do texto)";

    function pt(n) { return (Math.round(n * 100) / 100) + " pt"; }
    function passo(nome, f) {
        app.doScript(function () {
            var u = app.scriptPreferences.measurementUnit;
            app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS;
            try { f(); } finally { app.scriptPreferences.measurementUnit = u; }
        }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, nome);
    }

    // Letras da seleção. Com o cursor só pousado no texto: a caixa toda, se cursorServe
    function letrasDaSelecao(cursorServe) {
        var saida = [], i, s, t;
        if (app.documents.length === 0) { return saida; }
        for (i = 0; i < app.selection.length; i++) {
            s = app.selection[i];
            if (s.constructor.name === "TextFrame") { t = s.texts[0]; }
            else if (s.constructor.name === "InsertionPoint") {
                if (!cursorServe || s.parentTextFrames.length === 0) { continue; }
                t = s.parentTextFrames[0].texts[0];
            }
            else if (s.hasOwnProperty("characters")) { t = s; }
            else { continue; }
            if (t.characters.length > 0) { saida = saida.concat(t.characters.everyItem().getElements()); }
        }
        return saida;
    }

    function nomes(n) { return ["Sublinhado " + n + " pt", "Sublinhado cauda " + n + " pt", "Sublinhado la\u00E7o " + n + " pt"]; }

    // Os três estilos de um tamanho; cria os que faltarem
    function trio(doc, n) {
        var nm = nomes(n), r = [], i, papel = doc.swatches.itemByName("Paper");
        var base = { underline: true, underlineWeight: pt(n * ESPESSURA), underlineOffset: pt(n * DISTANCIA) };
        for (i = 0; i < 3; i++) {
            r[i] = doc.characterStyles.itemByName(nm[i]);
            if (r[i].isValid) { continue; }
            r[i] = doc.characterStyles.add({ name: nm[i] });
            r[i].properties = i < 2 ? base : { underline: false };
            if (i > 0) {
                r[i].properties = { strokeColor: papel, strokeWeight: pt(n * FOLGA), strokeAlignment: TextStrokeAlign.OUTSIDE_ALIGNMENT };
            }
        }
        return r;
    }

    // Valores do estilo, para repor na letra e apagar restos de acertos antigos
    function valores(e, tipo, papel, nenhumaCor, tinhaContorno) {
        var p = { underline: tipo < 2 };
        if (tipo < 2) {
            p.underlineWeight = pt(Number(e.underlineWeight));
            p.underlineOffset = pt(Number(e.underlineOffset));
            p.underlineColor = e.underlineColor && e.underlineColor.name ? e.underlineColor : "Text Color";
        }
        if (tipo > 0) {
            p.strokeColor = papel; p.strokeWeight = pt(Number(e.strokeWeight));
            p.strokeAlignment = TextStrokeAlign.OUTSIDE_ALIGNMENT;
        } else if (tinhaContorno) { p.strokeColor = nenhumaCor; }
        return p;
    }

    function temContornoPapel(c) { return !!(c.strokeColor && c.strokeColor.name === "Paper"); }

    function sublinhar() {
        var letras = letrasDaSelecao(false), ultimo = null;
        if (letras.length === 0) { alert("Seleciona palavras com a ferramenta de texto, ou uma caixa de texto."); return; }
        passo("Sublinhar", function () {
            var doc = app.activeDocument, papel = doc.swatches.itemByName("Paper"), sem = doc.swatches.itemByName("None");
            var nenhum = doc.characterStyles[0], cache = {}, i, c, t, tipo, est, livre, contorno, n;
            for (i = 0; i < letras.length; i++) {
                c = letras[i]; t = String(c.contents); n = c.pointSize;
                est = c.appliedCharacterStyle;
                livre = est.id === nenhum.id || NOSSO.test(est.name);
                contorno = temContornoPapel(c);
                if (/^\s$/.test(t)) {
                    if (livre && est.id !== nenhum.id) { c.appliedCharacterStyle = nenhum; }
                    if (c.underline) { c.underline = false; }
                    continue;
                }
                if (!cache[n]) { cache[n] = trio(doc, n); }
                tipo = LACOS.test(t) ? 2 : (CAUDAS.test(t) ? 1 : 0);
                if (livre) { c.appliedCharacterStyle = cache[n][tipo]; }
                c.properties = valores(cache[n][tipo], tipo, papel, sem, contorno);
                ultimo = n;
            }
        });
        atualiza(ultimo);
    }

    function retirar() {
        var letras = letrasDaSelecao(false);
        if (letras.length === 0) { alert("Seleciona o texto de onde queres tirar o sublinhado."); return; }
        passo("Retirar sublinhado", function () {
            var doc = app.activeDocument, sem = doc.swatches.itemByName("None"), i, c, contorno;
            for (i = 0; i < letras.length; i++) {
                c = letras[i]; contorno = temContornoPapel(c);
                if (NOSSO.test(c.appliedCharacterStyle.name)) { c.appliedCharacterStyle = doc.characterStyles[0]; }
                if (c.underline) { c.underline = false; }
                if (contorno && temContornoPapel(c)) { c.strokeColor = sem; }
            }
        });
    }

    // ---- Painel ----
    if ($.global.painelSublinhado) { try { $.global.painelSublinhado.close(); } catch (e) {} }
    var w = new Window("palette", "Sublinhado ao vivo");
    $.global.painelSublinhado = w;
    w.orientation = "column"; w.alignChildren = "fill";

    var bS = w.add("button", undefined, "Aplicar à seleção");
    function fila(texto) {
        var g = w.add("group"), t = g.add("statictext", undefined, texto);
        t.preferredSize.width = 120;
        return g;
    }
    var gC = fila("Tamanho da letra"), dCorpo = gC.add("dropdownlist", undefined, []);
    dCorpo.preferredSize.width = 100;
    var gE = fila("Espessura"), sE = gE.add("slider"), vE = gE.add("statictext", undefined, "");
    var gD = fila("Dist\u00E2ncia"), sD = gD.add("slider"), vD = gD.add("statictext", undefined, "");
    sE.preferredSize.width = 190; sD.preferredSize.width = 190;
    vE.preferredSize.width = 60; vD.preferredSize.width = 60;
    var gK = fila("Cor"), dCor = gK.add("dropdownlist", undefined, [COR_TEXTO]);
    dCor.preferredSize.width = 190;
    var gB = w.add("group"), bR = gB.add("button", undefined, "Retirar da seleção"), bF = gB.add("button", undefined, "Fechar");
    gB.alignment = "right";

    var lista = [], aLer = false;
    function arred(n) { return Math.round(n * 100) / 100; }
    function corpo() { return dCorpo.selection === null ? null : lista[dCorpo.selection.index]; }
    function mostra() { vE.text = arred(sE.value) + " pt"; vD.text = arred(sD.value) + " pt"; }

    function atualiza(preferido) {
        var doc = app.activeDocument, st = doc.characterStyles.everyItem().getElements(), am = doc.swatches.everyItem().getElements(), i, m;
        aLer = true;
        lista = [];
        for (i = 0; i < st.length; i++) { m = /^Sublinhado ([\d.]+) pt$/.exec(st[i].name); if (m) { lista.push(m[1]); } }
        lista.sort(function (a, b) { return parseFloat(a) - parseFloat(b); });
        dCorpo.removeAll();
        for (i = 0; i < lista.length; i++) { dCorpo.add("item", lista[i] + " pt"); }
        dCor.removeAll(); dCor.add("item", COR_TEXTO);
        for (i = 0; i < am.length; i++) {
            if (am[i].name !== "" && am[i].name !== "None" && am[i].name !== "Registration") { dCor.add("item", am[i].name); }
        }
        gC.enabled = gE.enabled = gD.enabled = gK.enabled = lista.length > 0;
        if (lista.length > 0) {
            var k = lista.length - 1;
            for (i = 0; i < lista.length; i++) { if (lista[i] === String(preferido)) { k = i; } }
            dCorpo.selection = k;
        }
        aLer = false;
        le();
    }

    function le() {
        if (corpo() === null) { return; }
        var n = parseFloat(corpo()), e = app.activeDocument.characterStyles.itemByName(nomes(corpo())[0]), nome, k, u;
        if (!e.isValid) { return; }
        aLer = true;
        sE.minvalue = 0.25; sE.maxvalue = n * 0.2;
        sD.minvalue = 0;    sD.maxvalue = n * 0.4;
        u = app.scriptPreferences.measurementUnit;
        app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS;
        try { sE.value = Number(e.underlineWeight); sD.value = Number(e.underlineOffset); }
        finally { app.scriptPreferences.measurementUnit = u; }
        nome = e.underlineColor && e.underlineColor.name ? e.underlineColor.name : COR_TEXTO;
        dCor.selection = 0;
        for (k = 0; k < dCor.items.length; k++) { if (dCor.items[k].text === nome) { dCor.selection = k; } }
        mostra();
        aLer = false;
    }

    function aplica(props) {
        if (aLer || corpo() === null || app.documents.length === 0) { return; }
        passo("Acertar sublinhado", function () {
            var doc = app.activeDocument, nm = nomes(corpo()), k, e, letras, i, nome;
            for (k = 0; k < 2; k++) { e = doc.characterStyles.itemByName(nm[k]); if (e.isValid) { e.properties = props; } }
            letras = letrasDaSelecao(true);
            for (i = 0; i < letras.length; i++) {
                nome = letras[i].appliedCharacterStyle.name;
                if (nome === nm[0] || nome === nm[1]) { letras[i].properties = props; }
            }
        });
    }

    bS.onClick = sublinhar;
    bR.onClick = retirar;
    bF.onClick = function () { w.close(); };
    dCorpo.onChange = function () { if (!aLer) { le(); } };
    sE.onChanging = sE.onChange = function () { mostra(); aplica({ underlineWeight: pt(sE.value) }); };
    sD.onChanging = sD.onChange = function () { mostra(); aplica({ underlineOffset: pt(sD.value) }); };
    dCor.onChange = function () {
        if (aLer || dCor.selection === null) { return; }
        var n = dCor.selection.text;
        aplica({ underlineColor: n === COR_TEXTO ? "Text Color" : app.activeDocument.swatches.itemByName(n) });
    };

    var ini = letrasDaSelecao(true);
    atualiza(ini.length > 0 ? ini[0].pointSize : null);
    w.show();
})();
