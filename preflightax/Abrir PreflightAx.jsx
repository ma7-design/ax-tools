/* Abrir PreflightAx — Illustrator.
   Dispara o evento com.verificador.open, que o ajudante invisível ouve e usa
   para abrir o painel PreflightAx. Contorno para quando Janela → Extensões está a
   cinzento. Instalar em: Illustrator → Presets → [locale] → Scripts. Aparece em
   Ficheiro → Scripts → Abrir PreflightAx. */
(function () {
  try {
    var lib = new ExternalObject("lib:PlugPlugExternalObject");
  } catch (e) {
    alert("Não consegui carregar o motor de eventos do Illustrator.\n" + e);
    return;
  }
  try {
    var ev = new CSXSEvent();
    ev.type = "com.verificador.open";
    ev.data = "";
    ev.dispatch();
  } catch (e2) {
    alert("Não consegui abrir o PreflightAx.\n" + e2);
  }
})();
