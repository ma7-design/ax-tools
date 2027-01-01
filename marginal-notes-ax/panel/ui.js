// Interface do painel de notas marginais (Fase 2).
// Usa o núcleo (nucleo.js) para tudo o que mexe no documento.
// Medidas na interface: milímetros (distâncias e áreas) e pontos (letra, filete, sombra).

const { app } = require("indesign");
const N = require("./nucleo.js");

const VERSAO = "0.7.1";
const MM = 72 / 25.4;
const aMM = (pt) => (pt === null || pt === undefined ? null : Math.round((pt / MM) * 100) / 100);
const aPT = (mm) => (mm === null || mm === undefined ? null : mm * MM);

// ---------- utilitários de DOM ----------

function el(tag, props, ...filhos) {
  const e = document.createElement(tag);
  const p = props || {};
  for (const k of Object.keys(p)) {
    if (k === "class") e.className = p[k];
    else if (k === "texto") e.textContent = p[k];
    else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), p[k]);
    else e.setAttribute(k, p[k]);
  }
  for (const f of [].concat(...filhos)) {
    if (f === null || f === undefined) continue;
    e.appendChild(typeof f === "string" ? document.createTextNode(f) : f);
  }
  return e;
}

// Marca um elemento como "só no modo Avançada" (no modo Simples fica escondido, mas mantém o valor).
function adv(e) { if (e && e.classList) e.classList.add("so-avancado"); return e; }

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- estado e entradas ----------

const entradas = {};   // nome -> { ler(), escrever(v) }
let paginasEstado = {}; // exceções por página
let regrasEstado = [];  // regras de alinhamento por texto
let fontes = null;      // { familias: [...], estilos: { familia: [...] } }
let ocupado = false;
let docAtual = null;
let docEspelhado = true;

function caminho(obj, c, valor) {
  const partes = c.split(".");
  let o = obj;
  for (let i = 0; i < partes.length - 1; i++) { o[partes[i]] = o[partes[i]] || {}; o = o[partes[i]]; }
  if (valor !== undefined) o[partes[partes.length - 1]] = valor;
  return o[partes[partes.length - 1]];
}

// ---------- criadores de campos ----------

function campoNum(nome, rotulo, unid, o) {
  o = o || {};
  const inp = el("input", { type: "text", class: "num", placeholder: o.placeholder || "" });
  let escrito = null; // texto que o painel escreveu; se o utilizador não o mudou, mantém-se o valor exato
  entradas[nome] = {
    rotulo,
    intacto() { return escrito !== null && inp.value === escrito; },
    original: null,
    ler() {
      const s = inp.value.trim().replace(",", ".");
      if (s === "") return o.nulo ? { ok: true, valor: null } : { ok: false };
      const n = Number(s);
      if (!isFinite(n)) return { ok: false };
      if (o.min !== undefined && n < o.min) return { ok: false };
      if (o.max !== undefined && n > o.max) return { ok: false };
      return { ok: true, valor: n };
    },
    el: inp,
    escrever(v) { inp.value = v === null || v === undefined ? "" : String(v).replace(".", ","); escrito = inp.value; },
    ativar(sim) { if (sim) inp.removeAttribute("disabled"); else inp.setAttribute("disabled", "true"); }
  };
  return el("div", { class: "linha" }, el("label", { texto: rotulo }), el("div", { class: "ctl" }, inp, el("span", { class: "unid", texto: unid || "" })));
}

// Lista própria em vez do <select> nativo: no UXP a roda do rato por cima de um <select> muda o
// valor sem aviso e sem forma de o distinguir de uma escolha. Aqui só um clique numa opção muda o valor.
// A lista abre por baixo do botão (empurra o que está abaixo, sem sobreposições).
function campoSel(nome, rotulo, opcoes, aoMudar) {
  let ops = [];
  let valor = "";
  let aberta = false;
  let desativada = false;
  const texto = el("span", { class: "sel-texto" });
  const lista = el("div", { class: "sel-lista" });
  lista.style.display = "none";
  const botao = el("div", { class: "sel-botao", onclick: () => {
    if (desativada) return;
    aberta = !aberta;
    lista.style.display = aberta ? "block" : "none";
  } }, texto, el("span", { class: "sel-seta", texto: "\u25BE" }));
  const fechar = () => { aberta = false; lista.style.display = "none"; };
  const mostrar = () => { const o = ops.find((x) => x[0] === valor); texto.textContent = o ? o[1] : valor; };
  const desenhar = () => {
    lista.innerHTML = "";
    for (const [v, t] of ops) {
      lista.appendChild(el("div", { class: "sel-op" + (v === valor ? " ativo" : ""), texto: t, onclick: () => {
        fechar();
        if (v === valor) return;
        valor = v; mostrar(); desenhar();
        if (aoMudar) aoMudar(v);
      } }));
    }
  };
  const preencher = (novas) => { ops = novas.map((x) => [String(x[0]), String(x[1])]); valor = ops.length ? ops[0][0] : ""; mostrar(); desenhar(); };
  preencher(opcoes);
  entradas[nome] = {
    rotulo,
    ler() { return { ok: true, valor }; },
    ativar(sim) { desativada = !sim; botao.className = sim ? "sel-botao" : "sel-botao desativado"; if (!sim) fechar(); },
    escrever(v) {
      const k = v === null || v === undefined ? "" : String(v);
      if (k !== "" && !ops.some((o) => o[0] === k)) { ops.push([k, k]); }
      valor = k; mostrar(); desenhar();
    },
    escolherPrimeira() { if (ops.length) { valor = ops[0][0]; mostrar(); desenhar(); } },
    opcoes: preencher,
    el: botao
  };
  return el("div", { class: "linha" }, el("label", { texto: rotulo }), el("div", { class: "ctl ctl-sel" }, el("div", { class: "sel" }, botao, lista)));
}

function campoChk(nome, rotulo, aoMudar) {
  const c = el("input", { type: "checkbox", onchange: () => { if (aoMudar) aoMudar(c.checked); } });
  entradas[nome] = {
    rotulo,
    ler() { return { ok: true, valor: !!c.checked }; },
    ativar(sim) { if (sim) c.removeAttribute("disabled"); else c.setAttribute("disabled", "true"); },
    escrever(v) { c.checked = !!v; if (aoMudar) aoMudar(!!v); }
  };
  return el("div", { class: "chk" }, c, el("label", { texto: rotulo, onclick: () => { c.checked = !c.checked; if (aoMudar) aoMudar(c.checked); } }));
}

function segmentado(nome, opcoes, aoMudar) {
  const grupo = el("div", { class: "seg-grupo" });
  let valor = opcoes[0][0];
  const botoes = {};
  const desativados = {};
  const marcar = () => { for (const v of Object.keys(botoes)) botoes[v].className = "seg" + (v === valor ? " ativo" : "") + (desativados[v] ? " desativado" : ""); };
  for (const [v, t] of opcoes) {
    const b = el("div", { class: "seg", texto: t, onclick: () => { if (desativados[v]) return; valor = v; marcar(); if (aoMudar) aoMudar(v); } });
    botoes[v] = b; grupo.appendChild(b);
  }
  marcar();
  entradas[nome] = {
    ler() { return { ok: true, valor }; },
    escrever(v) { if (botoes[v]) { valor = v; marcar(); if (aoMudar) aoMudar(v); } },
    rotular(v, t) { if (botoes[v]) botoes[v].textContent = t; },
    desativar(v, sim) { desativados[v] = !!sim; marcar(); }
  };
  return grupo;
}

function secao(titulo, aberta, corpo, alternar) {
  const raiz = el("div", { class: "sec" + (aberta ? " aberta" : "") });
  const seta = el("div", { class: "seta", texto: aberta ? "−" : "+" });
  const cab = el("div", { class: "sec-cab", onclick: () => { raiz.classList.toggle("aberta"); seta.textContent = raiz.classList.contains("aberta") ? "−" : "+"; } },
    seta, el("div", { class: "sec-titulo", texto: titulo }), alternar || null);
  raiz.appendChild(cab);
  raiz.appendChild(el("div", { class: "sec-corpo" }, corpo));
  return raiz;
}

// ---------- predefinições ----------

// Cada predefinição descreve o aspeto (posição, medidas, número, caixa). Não mexem no tipo de
// letra, na numeração (estilo e reinício), nas exceções por página nem nas regras: isso fica como
// está. Usam só as cores Black e Paper, que existem em todos os documentos; a cor da área pintada
// e do contorno muda-se depois à vontade.
const PREDEFINICOES = [
  { grupo: "Clássicas", nome: "Livro clássico", desc: "Nota de margem discreta, 7,5/9,5 pt, junto à palavra, como numa edição tipográfica cuidada. Margem exterior: pelo menos 45 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 113, distancia: 14, margemInterna: 0, espacoEntreNotas: 3, tamanho: 7.5, entrelinha: 9.5, alinhamentoTexto: "esquerda", hifenizar: true,
      numero: { posicao: "indice", tamanho: 5 } } },
  { grupo: "Clássicas", nome: "Sidenote à Tufte", desc: "Nota larga (50 mm), 8/11 pt, sem hifenização, número pendurado na linha de base. Margem exterior: pelo menos 55 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 142, distancia: 14, margemInterna: 0, espacoEntreNotas: 6, tamanho: 8, entrelinha: 11, alinhamentoTexto: "esquerda", hifenizar: false,
      numero: { posicao: "normal", pendurado: 9, referencia: { igual: false, posicao: "indice" } } } },
  { grupo: "Clássicas", nome: "Glosa de margem", desc: "Margem estreita (30 mm), 6,5/8 pt justificado, a partir do topo da caixa de texto, com filete fino entre glosas. Margem exterior: pelo menos 33 mm.",
    cfg: { posicao: "exterior", alinhamento: "inicio", largura: 85, distancia: 8, margemInterna: 0, espacoEntreNotas: 6, tamanho: 6.5, entrelinha: 8, alinhamentoTexto: "justificado", hifenizar: true,
      filete: { ativo: true, espessura: 0.25, desvio: 5 }, tamanhoMinimo: 6, numero: { posicao: "indice", tamanho: 4.5 } } },
  { grupo: "Clássicas", nome: "Académico com filete", desc: "7/9 pt com filete fino por cima de cada nota e número pendurado. Margem exterior: pelo menos 50 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 128, distancia: 12, margemInterna: 0, espacoEntreNotas: 5, tamanho: 7, entrelinha: 9, alinhamentoTexto: "esquerda",
      filete: { ativo: true, espessura: 0.25, desvio: 6 }, numero: { posicao: "indice", tamanho: 5, pendurado: 7 } } },
  { grupo: "Editoriais", nome: "Editorial sóbrio", desc: "8/10,5 pt, número e referência a negrito, número pendurado. Limpo, para revista e relatório. Margem exterior: pelo menos 48 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 120, distancia: 14, margemInterna: 0, espacoEntreNotas: 5, tamanho: 8, entrelinha: 10.5, alinhamentoTexto: "esquerda",
      numero: { posicao: "normal", negrito: true, pendurado: 9, referencia: { igual: false, posicao: "indice", negrito: true } } } },
  { grupo: "Editoriais", nome: "Duas colunas de margem", desc: "Margem larga com duas colunas de notas, de fora para dentro: enche a primeira e só depois passa à segunda. Margem exterior: pelo menos 80 mm.",
    cfg: { posicao: "exterior", alinhamento: "inicio", colunas: 2, ordemColunas: "foraDentro", largura: 100, distancia: 12, margemInterna: 0, espacoEntreNotas: 8, tamanho: 7.5, entrelinha: 9.5, alinhamentoTexto: "esquerda",
      numero: { posicao: "indice", tamanho: 5, pendurado: 6 } } },
  { grupo: "Editoriais", nome: "Faixa em baixo", desc: "Notas por baixo do texto, com a largura da caixa de texto e um filete por cima. Precisa de espaço livre por baixo da caixa de texto.",
    cfg: { posicao: "baixo", alinhamento: "inicio", largura: null, distancia: 10, margemInterna: 0, espacoEntreNotas: 3, tamanho: 7.5, entrelinha: 9.5, alinhamentoTexto: "esquerda",
      filete: { ativo: true, espessura: 0.5, desvio: 6 }, numero: { posicao: "indice", tamanho: 5, pendurado: 8 } } },
  { grupo: "Ousadas", nome: "Bloco invertido", desc: "Caixa preta com texto branco (automático). Mude a cor em Área pintada: o texto adapta-se. Margem exterior: pelo menos 48 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 122, distancia: 12, margemInterna: 7, espacoEntreNotas: 5, tamanho: 8, entrelinha: 10.5, alinhamentoTexto: "esquerda", corTexto: "auto",
      fundo: { ativo: true, cor: "Black", saturacao: 100, opacidade: 100 },
      numero: { posicao: "normal", negrito: true, referencia: { igual: false, posicao: "indice", negrito: true } } } },
  { grupo: "Ousadas", nome: "Cartão com sombra", desc: "Cartão de cantos redondos, contorno fino e sombra suave. Usa transparência: exporte em PDF/X-4. Margem exterior: pelo menos 48 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 120, distancia: 14, margemInterna: 7, espacoEntreNotas: 8, tamanho: 8, entrelinha: 10.5, forma: "arredondado", raioCantos: 6,
      fundo: { ativo: true, cor: "Paper", saturacao: 100, opacidade: 100 }, sombra: { ativa: true, opacidade: 30, x: 2, y: 3, tamanho: 5, cor: "Black" },
      contorno: { ativo: true, espessura: 0.5, cor: "Black", tipo: "solido" } } },
  { grupo: "Ousadas", nome: "Etiqueta tracejada", desc: "Contorno tracejado, como uma etiqueta de atelier. Sem fundo nem sombra. Margem exterior: pelo menos 47 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 118, distancia: 14, margemInterna: 6, espacoEntreNotas: 7, tamanho: 7.5, entrelinha: 10, alinhamentoTexto: "esquerda",
      contorno: { ativo: true, espessura: 0.75, cor: "Black", tipo: "tracejado" }, numero: { posicao: "indice", tamanho: 5 } } },
  { grupo: "Ousadas", nome: "Nota vertical", desc: "Notas rodadas a 90° nas duas margens: na esquerda lê-se de baixo para cima, na direita de cima para baixo. A partir do topo. Para notas curtas e poucas por página (cerca de 4). Margem exterior: pelo menos 20 mm.",
    cfg: { posicao: "exterior", alinhamento: "inicio", rotacao: 90, rotacaoEspelhada: true, largura: 130, distancia: 10, margemInterna: 0, espacoEntreNotas: 10, tamanho: 7.5, entrelinha: 9.5, alinhamentoTexto: "esquerda",
      numero: { posicao: "indice", tamanho: 5 } } },
  { grupo: "Ousadas", nome: "Post-it inclinado", desc: "Cartão ligeiramente inclinado (−3°), com contorno e sombra suave. Usa transparência: exporte em PDF/X-4. Margem exterior: pelo menos 50 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", rotacao: -3, largura: 118, distancia: 14, margemInterna: 7, espacoEntreNotas: 10, tamanho: 8, entrelinha: 10.5, forma: "retangulo",
      fundo: { ativo: true, cor: "Paper", saturacao: 100, opacidade: 100 }, sombra: { ativa: true, opacidade: 30, x: 2, y: 3, tamanho: 5, cor: "Black" },
      contorno: { ativo: true, espessura: 0.5, cor: "Black", tipo: "solido" } } },
  { grupo: "Ousadas", nome: "Balão oval", desc: "Ovais com texto centrado e contorno. A forma come espaço, por isso é larga. Margem exterior: pelo menos 57 mm.",
    cfg: { posicao: "exterior", alinhamento: "referencia", largura: 150, distancia: 10, margemInterna: 12, espacoEntreNotas: 8, tamanho: 7.5, entrelinha: 9.5, forma: "oval", alinhamentoTexto: "centro",
      contorno: { ativo: true, espessura: 0.75, cor: "Black", tipo: "solido" }, numero: { posicao: "indice", tamanho: 5 } } }
];

// As minhas predefinições ficam guardadas no próprio painel (localStorage), para todos os documentos.
function lerMinhas() {
  try { return JSON.parse(localStorage.getItem("nm_minhas") || "{}") || {}; } catch (e) { return {}; }
}
function gravarMinhas(o) {
  try { localStorage.setItem("nm_minhas", JSON.stringify(o)); return true; } catch (e) { return false; }
}

async function aplicarPredefinicao(p) {
  if (ocupado) return;
  const f = lerFormulario();
  const atual = f.erro ? {} : f.cfg;
  const novo = N.fundir(N.PADRAO, p.cfg);
  // o que não é "aspeto" fica como está (nas minhas predefinições, a letra vai com elas)
  if (!p.minha) novo.fonte = atual.fonte || novo.fonte;
  novo.numeracao = atual.numeracao || novo.numeracao;
  novo.paginas = atual.paginas || {};
  novo.regras = atual.regras || [];
  if (atual.numero && atual.numero.origem) novo.numero.origem = atual.numero.origem;
  const doc = documentoAtivo();
  if (doc) {
    try { if (!doc.documentPreferences.facingPages) { if (novo.posicao === "exterior") novo.posicao = "esquerda"; else if (novo.posicao === "interior") novo.posicao = "direita"; } } catch (e) { /* mantém */ }
  }
  escreverFormulario(novo);
  if (doc) { preencherCores(doc); escreverFormulario(novo); ajustarPosicoes(doc); }
  const c = doc ? contar(doc) : { caixas: 0 };
  if (c.caixas > 0) {
    await acao("atualizar");
    const e = document.getElementById("estado");
    e.insertBefore(el("div", { class: "linha-estado ok", texto: "Predefinição «" + p.nome + "» aplicada." }), e.firstChild);
  } else {
    mostrar([{ t: "ok", m: "Predefinição «" + p.nome + "» posta no formulário. Carregue em Converter para a aplicar às notas." }]);
  }
}

function construirPredefinicoes() {
  const caixa = el("div", { id: "lista-predefinicoes" });
  const minhasCaixa = el("div", { id: "lista-minhas" });
  const nome = el("input", { type: "text", class: "texto-entrada", placeholder: "Nome da minha predefinição" });
  let ultimoGrupo = "";
  for (const p of PREDEFINICOES) {
    if (p.grupo !== ultimoGrupo) { caixa.appendChild(el("div", { class: "subtitulo", texto: p.grupo })); ultimoGrupo = p.grupo; }
    caixa.appendChild(el("div", { class: "pre-item", onclick: () => aplicarPredefinicao(p) },
      el("div", { class: "pre-nome", texto: p.nome }), el("div", { class: "pre-desc", texto: p.desc })));
  }
  const desenhar = () => {
    minhasCaixa.innerHTML = "";
    const m = lerMinhas();
    const nomes = Object.keys(m);
    if (!nomes.length) { minhasCaixa.appendChild(el("div", { class: "vazio", texto: "Ainda não guardou nenhuma." })); return; }
    for (const n of nomes) {
      let pedir = false;
      const apagar = el("div", { class: "pre-apagar", texto: "Apagar", onclick: (ev) => {
        ev.stopPropagation();
        if (!pedir) { pedir = true; apagar.textContent = "Confirmar?"; return; }
        const todas = lerMinhas(); delete todas[n]; gravarMinhas(todas); desenhar();
      } });
      minhasCaixa.appendChild(el("div", { class: "pre-item", onclick: () => aplicarPredefinicao({ nome: n, cfg: m[n], minha: true }) },
        el("div", { class: "pre-nome", texto: n }), apagar));
    }
  };
  desenharMinhas = desenhar;
  const guardar = el("button", { "uxp-variant": "secondary", texto: "Guardar o aspeto atual", onclick: () => {
    const n = nome.value.trim();
    if (!n) return mostrar([{ t: "erro", m: "Escreva um nome para a predefinição." }]);
    const f = lerFormulario();
    if (f.erro) return mostrar([{ t: "erro", m: f.erro }]);
    const cfg = JSON.parse(JSON.stringify(f.cfg));
    delete cfg.paginas; delete cfg.regras;
    const todas = lerMinhas();
    if (todas[n] && !confirmarSubstituir[n]) { confirmarSubstituir[n] = true; return mostrar([{ t: "aviso", m: "Já existe «" + n + "». Carregue outra vez em Guardar para a substituir." }]); }
    todas[n] = cfg;
    if (!gravarMinhas(todas)) return mostrar([{ t: "erro", m: "Não consegui guardar no painel." }]);
    confirmarSubstituir = {};
    nome.value = "";
    desenhar();
    mostrar([{ t: "ok", m: "Predefinição «" + n + "» guardada." }]);
  } });
  desenhar();
  return [
    el("div", { class: "dica", texto: "Um clique muda o aspeto das notas (e atualiza as que já estão no documento). Não mexe no tipo de letra, na numeração nem nas exceções por página. Desfazer volta atrás." }),
    caixa,
    el("div", { class: "subtitulo", texto: "As minhas" }),
    minhasCaixa, nome, guardar
  ];
}
let desenharMinhas = () => {};
let confirmarSubstituir = {};

// ---------- verificação para impressão ----------

function construirVerificacao() {
  const res = el("div", { id: "res-impressao", class: "res-impressao" });
  return [
    el("div", { class: "dica", texto: "Lê as notas e avisa do que pode dar problemas na gráfica: distância ao corte, letra abaixo do tamanho mínimo (em Texto), filetes finos, cores RGB, transparência e texto justificado em colunas estreitas. Não muda nada no documento." }),
    adv(campoNum("vSeguranca", "Distância mínima ao corte", "mm", { min: 0, max: 50 })),
    adv(campoNum("vMinFilete", "Filete mínimo", "pt", { min: 0.05, max: 5 })),
    el("button", { "uxp-variant": "secondary", texto: "Verificar para impressão", onclick: verificarImpressaoUI }),
    res
  ];
}

function verificarImpressaoUI() {
  const res = document.getElementById("res-impressao");
  res.innerHTML = "";
  const doc = documentoAtivo();
  const linha = (t, m) => res.appendChild(el("div", { class: "linha-estado " + t, texto: m }));
  if (!doc) return linha("erro", "Abra um documento do InDesign primeiro.");
  const a = entradas.vSeguranca.ler(), b = entradas.tamanhoMinimo.ler(), c = entradas.vMinFilete.ler();
  if (!a.ok || !b.ok || !c.ok) return linha("erro", "Há um valor inválido nas medidas da verificação.");
  try {
    const r = N.verificarImpressao(doc, { seguranca: aPT(a.valor), minTexto: b.valor, minFilete: c.valor });
    linha(r.erros ? "erro" : r.avisos ? "aviso" : "ok", r.erros + " erro(s), " + r.avisos + " aviso(s).");
    for (const i of r.itens) linha(i.nivel === "erro" ? "erro" : i.nivel === "aviso" ? "aviso" : "ok", i.texto);
  } catch (e) { linha("erro", "Erro na verificação: " + String(e).replace(/^Error: /, "")); }
}

// ---------- modo Simples / Avançada ----------

function aplicarModo(v) {
  try { document.body.classList.toggle("modo-simples", v === "simples"); } catch (e) { /* sem corpo */ }
  try { localStorage.setItem("nm_modo", v); } catch (e) { /* sem armazenamento */ }
}
function lerModoGuardado() {
  try { return localStorage.getItem("nm_modo") === "avancada" ? "avancada" : "simples"; } catch (e) { return "simples"; }
}

// ---------- construir a interface ----------

const OPCOES_ALIN_TEXTO = [
  ["esquerda", "À esquerda"], ["centro", "Centrado"], ["direita", "À direita"],
  ["justificado", "Justificado"], ["justificadoCentro", "Justificado, última centrada"], ["justificadoDireita", "Justificado, última à direita"], ["justificadoTudo", "Justificado total"],
  ["lombada", "Para a lombada"], ["contraLombada", "Contra a lombada"]
];

const ALIN_LATERAL = { referencia: "Junto à palavra", inicio: "Topo da caixa de texto", fim: "Base da caixa de texto" };
const ALIN_HORIZ = { referencia: "Junto à palavra", inicio: "Início da caixa de texto", fim: "Fim da caixa de texto" };

function rotularAlinhamento(posicao) {
  const m = posicao === "cima" || posicao === "baixo" ? ALIN_HORIZ : ALIN_LATERAL;
  for (const k of Object.keys(m)) entradas.alinhamento.rotular(k, m[k]);
}

function construir() {
  const raiz = document.getElementById("conteudo");

  // Modo: Simples (o essencial) ou Avançada (tudo o resto)
  raiz.appendChild(el("div", { class: "modo" },
    segmentado("modo", [["simples", "Simples"], ["avancada", "Avançada"]], aplicarModo),
    el("div", { class: "dica", texto: "Simples: o essencial. Avançada: formas, rotação, colunas, cores, sombra e exceções por página. O que definir na Avançada continua a valer quando voltar à Simples." })));

  // Predefinições
  raiz.appendChild(secao("Predefinições", false, construirPredefinicoes()));

  // Posição
  const posicao = segmentado("posicao", [["exterior", "Exterior"], ["interior", "Interior"], ["esquerda", "Esquerda"], ["direita", "Direita"], ["cima", "Em cima"], ["baixo", "Em baixo"]], (v) => rotularAlinhamento(v));
  const alin = segmentado("alinhamento", [["referencia", ALIN_LATERAL.referencia], ["inicio", ALIN_LATERAL.inicio], ["fim", ALIN_LATERAL.fim]]);
  raiz.appendChild(secao("Posição", true, [
    posicao,
    el("div", { class: "subtitulo", texto: "Alinhamento das notas" }),
    alin,
    el("div", { class: "dica", id: "dica-espelhado", texto: "" }),
    adv(el("div", { class: "subtitulo", texto: "Ordem das notas (laterais)" })),
    adv(segmentado("ordemNotas", [["cima", "1 em cima"], ["baixo", "1 em baixo"]])),
    adv(el("div", { class: "subtitulo", texto: "Colunas de notas (laterais)" })),
    adv(segmentado("colunas", [["1", "Uma coluna"], ["2", "Duas (quando enche)"]])),
    adv(campoSel("ordemColunas", "Ordem das colunas", [["foraDentro", "De fora para dentro"], ["dentroFora", "De dentro para fora"]])),
    adv(el("div", { class: "dica", texto: "Com duas colunas, a primeira enche até à altura da caixa de texto e só então começa a segunda. Cada coluna começa na primeira linha da caixa de texto (ou na última, com 1 em baixo). Substitui \u201Cjunto à palavra\u201D." })),
    adv(campoChk("linhaBase", "1.ª linha da nota na linha de base do texto")),
    adv(el("div", { class: "dica", texto: "Em \u201Cjunto à palavra\u201D, a primeira linha da nota fica ao nível da linha onde está a chamada. Com a grelha de linha de base ligada não se aplica." }))
  ]));

  // Caixa
  const autoAltura = campoChk("alturaAuto", "Altura automática (cresce com o texto)", (sim) => { if (entradas.altura) entradas.altura.ativar(!sim); });
  raiz.appendChild(secao("Caixa", true, [
    campoNum("largura", "Largura", "mm", { nulo: true, min: 1, placeholder: "da coluna" }),
    el("div", { class: "dica", texto: "Em branco: largura da caixa de texto (útil em cima e em baixo)." }),
    el("button", { "uxp-variant": "secondary", texto: "Alargar para caber", onclick: () => acao("alargar") }),
    el("div", { class: "dica", texto: "Só nas páginas em que as notas passam do fundo: alarga a caixa até à menor largura que faz caber, dentro da margem. Guarda-a como exceção dessa página." }),
    adv(autoAltura),
    adv(campoNum("altura", "Altura", "mm", { min: 1 })),
    campoNum("distancia", "Distância ao texto", "mm", { min: -200, max: 400 }),
    adv(campoNum("desvioX", "Desvio horizontal", "mm", { min: -400, max: 400 })),
    adv(campoNum("desvioY", "Desvio vertical", "mm", { min: -400, max: 400 })),
    adv(campoNum("espacoEntreNotas", "Espaço entre notas", "mm", { min: 0, max: 100 })),
    adv(campoNum("margemInterna", "Margem interna", "mm", { min: 0, max: 50 })),
    adv(campoSel("forma", "Forma", [["retangulo", "Retângulo"], ["arredondado", "Cantos arredondados"], ["biselado", "Cantos biselados"], ["oval", "Oval"], ["triangulo", "Triângulo"]])),
    adv(campoNum("raioCantos", "Raio dos cantos", "mm", { min: 0, max: 50 })),
    adv(campoNum("rotacao", "Rotação", "°", { min: -180, max: 180 })),
    adv(campoChk("rotacaoEspelhada", "Espelhar o sentido nos dois lados")),
    adv(el("div", { class: "dica", texto: "Só nas notas laterais. 90: lê-se de baixo para cima; −90: de cima para baixo; um ângulo pequeno (−3) dá uma nota pousada de lado. Rodada, a Largura passa a ser o comprimento da nota ao longo da margem, e a primeira linha de todas as notas fica numa linha comum (a nota mais grossa decide). Use em notas curtas." }))
  ]));

  // Texto
  const filtro = el("input", { type: "text", class: "texto-entrada", placeholder: "Procurar tipo de letra…", oninput: () => preencherFamilias(filtro.value) });
  raiz.appendChild(secao("Texto", true, [
    el("div", { class: "subtitulo", texto: "Tipo de letra das notas" }),
    filtro,
    campoSel("familia", "Família", [["", "Predefinida do documento"]], (v) => preencherEstilos(v, null)),
    campoSel("estiloFonte", "Estilo", [["Regular", "Regular"]]),
    campoNum("tamanho", "Tamanho", "pt", { min: 1, max: 200 }),
    campoNum("entrelinha", "Entrelinha", "pt", { min: 1, max: 300 }),
    adv(campoNum("tamanhoMinimo", "Tamanho mínimo", "pt", { min: 3, max: 30 })),
    adv(el("div", { class: "dica", texto: "Só avisa, nunca reduz a letra sozinho. Referência de boas práticas: as notas ficam cerca de 2 pt abaixo do corpo do texto e não descem de 7 pt em letra com serifas." })),
    campoSel("alinhamentoTexto", "Alinhamento do texto", OPCOES_ALIN_TEXTO),
    campoChk("hifenizar", "Hifenizar"),
    adv(campoSel("corTexto", "Cor", [["Black", "Black"]])),
    adv(campoChk("alinharNotasGrelha", "Alinhar notas à grelha de linha de base"))
  ]));

  // Filete
  const aFilete = el("input", { type: "checkbox" });
  entradas["filete.ativo"] = { rotulo: "Filete", ler: () => ({ ok: true, valor: !!aFilete.checked }), escrever: (v) => { aFilete.checked = !!v; } };
  raiz.appendChild(adv(secao("Filete separador", false, [
    el("div", { class: "dica", texto: "Filete por cima de cada nota (guardado no estilo de parágrafo)." }),
    el("div", { class: "chk" }, aFilete, el("label", { texto: "Usar filete", onclick: () => { aFilete.checked = !aFilete.checked; } })),
    campoNum("filete.espessura", "Espessura", "pt", { min: 0.1, max: 50 }),
    campoNum("filete.desvio", "Espaço filete / texto", "pt", { min: 0, max: 100 }),
    el("div", { class: "dica", texto: "Espaço livre entre o filete e o topo das letras da primeira linha. Mais espaço, mais ar." }),
    campoSel("filete.cor", "Cor", [["Black", "Black"]])
  ])));

  // Sombra
  const aSombra = el("input", { type: "checkbox" });
  entradas["sombra.ativa"] = { rotulo: "Sombra", ler: () => ({ ok: true, valor: !!aSombra.checked }), escrever: (v) => { aSombra.checked = !!v; } };
  raiz.appendChild(adv(secao("Área pintada, contorno e sombra", false, [
    el("div", { class: "subtitulo", texto: "Área pintada da nota" }),
    campoChk("fundo.ativo", "Pintar a área da nota (em vez de branco)"),
    campoSel("fundo.cor", "Cor", [["Paper", "Paper"]]),
    campoNum("fundo.saturacao", "Saturação", "%", { min: 0, max: 100 }),
    campoNum("fundo.opacidade", "Opacidade", "%", { min: 0, max: 100 }),
    el("div", { class: "dica", texto: "A saturação clareia a cor; a opacidade deixa ver o que está por baixo. Nenhuma afeta o texto da nota. A sombra cai na área da nota: se ligar a sombra sem pintar a área, usa-se a cor do papel (Paper)." }),
    el("div", { class: "subtitulo", texto: "Contorno da caixa" }),
    campoChk("contorno.ativo", "Usar contorno"),
    campoNum("contorno.espessura", "Espessura", "pt", { min: 0.05, max: 50 }),
    campoSel("contorno.cor", "Cor", [["Black", "Black"]]),
    campoSel("contorno.tipo", "Traço", [["solido", "Contínuo"], ["tracejado", "Tracejado"], ["pontilhado", "Pontilhado"]]),
    el("div", { class: "subtitulo", texto: "Sombra" }),
    el("div", { class: "chk" }, aSombra, el("label", { texto: "Usar sombra", onclick: () => { aSombra.checked = !aSombra.checked; } })),
    campoNum("sombra.opacidade", "Opacidade", "%", { min: 0, max: 100 }),
    campoNum("sombra.x", "Desvio X", "pt", { min: -144, max: 144 }),
    campoNum("sombra.y", "Desvio Y", "pt", { min: -144, max: 144 }),
    campoNum("sombra.tamanho", "Tamanho", "pt", { min: 0, max: 144 }),
    campoSel("sombra.cor", "Cor", [["Black", "Black"]])
  ])));

  // Numeração
  const POS_NUM = [["indice", "Em índice (reduzido)"], ["normal", "Na linha de base"], ["elevado", "Elevado (tamanho do texto)"]];
  raiz.appendChild(secao("Numeração", false, [
    adv(campoSel("numero.origem", "Numeração", [["painel", "Escolher aqui"], ["original", "Original do documento"]], () => numeroUI())),
    adv(el("div", { class: "dica", id: "dica-original", texto: "A original usa o estilo, o reinício e o marcador das Opções de notas de rodapé do documento." })),
    campoSel("numeracao.formato", "Estilo", [["ARABIC", "1, 2, 3"], ["LOWER_ROMAN", "i, ii, iii"], ["UPPER_ROMAN", "I, II, III"], ["LOWER_LETTERS", "a, b, c"], ["UPPER_LETTERS", "A, B, C"]]),
    campoSel("numeracao.reinicio", "Reiniciar", [["documento", "Em todo o documento"], ["seccao", "Em cada secção"], ["spread", "Em cada spread"], ["pagina", "Em cada página"]]),
    adv(el("div", { class: "subtitulo", texto: "Número dentro da nota" })),
    adv(campoSel("numero.posicao", "Posição", POS_NUM)),
    adv(campoNum("numero.tamanho", "Tamanho", "pt", { nulo: true, min: 1, max: 200, placeholder: "do texto" })),
    adv(campoNum("numero.desvio", "Elevação", "pt", { min: -50, max: 50 })),
    adv(campoSel("numero.cor", "Cor", [["", "Igual ao texto"]])),
    adv(campoChk("numero.negrito", "Negrito")),
    adv(campoNum("numero.pendurado", "Número pendurado", "pt", { min: 0, max: 60 })),
    adv(el("div", { class: "dica", texto: "Pendurado: o texto da nota avança esta medida e o número fica à esquerda, como numa lista. 0 desliga." })),
    adv(el("div", { class: "subtitulo", texto: "Referência no texto" })),
    adv(campoChk("numero.referencia.igual", "Igual ao número da nota", () => numeroUI())),
    adv(campoSel("numero.referencia.posicao", "Posição", POS_NUM)),
    adv(campoNum("numero.referencia.tamanho", "Tamanho", "pt", { nulo: true, min: 1, max: 200, placeholder: "do texto" })),
    adv(campoNum("numero.referencia.desvio", "Elevação", "pt", { min: -50, max: 50 })),
    adv(campoSel("numero.referencia.cor", "Cor", [["", "Igual ao texto"]])),
    adv(campoChk("numero.referencia.negrito", "Negrito")),
    adv(el("div", { class: "dica", texto: "Tamanho em branco: igual ao do texto. Em índice, o tamanho é o que se vê, já com a redução." }))
  ]));

  // Exceções por página
  raiz.appendChild(adv(secao("Exceções por página", false, construirPaginas())));

  // Alinhamento por nota
  raiz.appendChild(adv(secao("Alinhamento por nota", false, construirNotas())));

  // Verificação para impressão
  raiz.appendChild(secao("Verificar para impressão", false, construirVerificacao()));

  // Histórico
  raiz.appendChild(adv(secao("Histórico", false, [
    el("div", { class: "dica", texto: "Desfazer volta atrás nos passos do painel, até 50 de cada vez. Só desfaz passos do painel: nunca as suas edições." }),
    campoNum("passosDesfazer", "Passos a desfazer", "", { min: 1, max: 50 })
  ])));

  // Botões
  const b = document.getElementById("botoes");
  const botao = (idb, variante, texto, nome) => el("button", { "uxp-variant": variante, id: idb, texto, onclick: () => acao(nome) });
  b.appendChild(botao("b-converter", "cta", "Converter", "converter"));
  b.appendChild(botao("b-atualizar", "secondary", "Atualizar", "atualizar"));
  b.appendChild(botao("b-reverter", "secondary", "Reverter", "reverter"));
  b.appendChild(botao("b-desfazer", "secondary", "Desfazer", "desfazer"));

  entradas.modo.escrever(lerModoGuardado());
  entradas.vSeguranca.escrever(5);
  entradas.vMinFilete.escrever(0.25);

  // quantos passos o Desfazer volta atrás (1 a 50); o botão mostra o número quando é maior que 1
  entradas.passosDesfazer.escrever(1);
  entradas.passosDesfazer.el.addEventListener("input", () => {
    const r = entradas.passosDesfazer.ler();
    const n = r.ok ? Math.floor(r.valor) : 1;
    const bd = document.getElementById("b-desfazer");
    if (bd) bd.textContent = n > 1 ? "Desfazer " + n : "Desfazer";
  });

  // As listas que nunca recebem valor inicial ficavam em branco: marca a primeira opção.
  for (const k of Object.keys(entradas)) {
    const e = entradas[k];
    if (e && e.escolherPrimeira && e.ler().valor === "") e.escolherPrimeira();
  }
  entradas.pgAplica.escolherPrimeira();
  entradas.pgNumero.ativar(true);
  desenharPaginas();
  desenharRegras();
}

// ----- exceções por página -----

function construirPaginas() {
  const lista = el("div", { id: "lista-paginas" });
  const aplicaA = campoSel("pgAplica", "Aplica-se a", [["pagina", "Uma página"], ["intervalo", "Um intervalo"], ["pares", "Páginas pares"], ["impares", "Páginas ímpares"]], (v) => {
    entradas.pgNumero.ativar(v === "pagina" || v === "intervalo");
  });
  const numero = el("input", { type: "text", class: "texto-entrada", placeholder: "Ex.: 5   ou   3-8" });
  entradas.pgNumero = { ler: () => ({ ok: true, valor: numero.value.trim() }), escrever: (v) => { numero.value = v || ""; }, ativar: (sim) => { if (sim) numero.removeAttribute("disabled"); else numero.setAttribute("disabled", "true"); } };
  const igual = ["", "Igual ao geral"];
  const corpo = [
    el("div", { class: "dica", texto: "Mude só o que for diferente nessas páginas. O número é o da página no documento (1.ª, 2.ª…)." }),
    lista,
    el("div", { class: "bloco-entrada" },
      aplicaA, numero,
      campoSel("pgPosicao", "Posição", [igual, ["exterior", "Exterior"], ["interior", "Interior"], ["esquerda", "Esquerda"], ["direita", "Direita"], ["cima", "Em cima"], ["baixo", "Em baixo"]]),
      campoSel("pgAlin", "Alinhamento", [igual, ["referencia", "Junto à palavra"], ["inicio", "Topo / início"], ["fim", "Base / fim"]]),
      campoSel("pgForma", "Forma", [igual, ["retangulo", "Retângulo"], ["arredondado", "Cantos arredondados"], ["biselado", "Cantos biselados"], ["oval", "Oval"], ["triangulo", "Triângulo"]]),
      campoSel("pgAlinTexto", "Alinhamento do texto", [igual].concat(OPCOES_ALIN_TEXTO)),
      campoSel("pgOrdem", "Ordem das notas", [igual, ["cima", "1 em cima"], ["baixo", "1 em baixo"]]),
      campoSel("pgColunas", "Colunas", [igual, ["1", "Uma coluna"], ["2", "Duas colunas"]]),
      campoSel("pgOrdemCol", "Ordem das colunas", [igual, ["foraDentro", "De fora para dentro"], ["dentroFora", "De dentro para fora"]]),
      campoNum("pgLargura", "Largura", "mm", { nulo: true, min: 1, placeholder: "igual" }),
      el("button", { "uxp-variant": "secondary", texto: "Adicionar exceção", onclick: adicionarPagina })
    )
  ];
  return corpo;
}

function descreverExcecao(chave, ex) {
  const nomes = { exterior: "exterior", interior: "interior", esquerda: "esquerda", direita: "direita", cima: "em cima", baixo: "em baixo", referencia: "junto à palavra", inicio: "topo/início", fim: "base/fim" };
  const rotuloChave = chave === "pares" ? "Páginas pares" : chave === "impares" ? "Páginas ímpares" : chave.indexOf("-") >= 0 ? "Páginas " + chave : "Página " + chave;
  const partes = [];
  if (ex.posicao) partes.push(nomes[ex.posicao]);
  if (ex.alinhamento) partes.push(nomes[ex.alinhamento]);
  if (ex.forma) partes.push(ex.forma);
  if (ex.alinhamentoTexto) { const o = OPCOES_ALIN_TEXTO.find((x) => x[0] === ex.alinhamentoTexto); partes.push("texto " + (o ? o[1].toLowerCase() : ex.alinhamentoTexto)); }
  if (ex.largura !== undefined && ex.largura !== null) partes.push(aMM(ex.largura) + " mm");
  if (ex.ordemNotas) partes.push(ex.ordemNotas === "baixo" ? "1 em baixo" : "1 em cima");
  if (ex.colunas) partes.push(ex.colunas + (ex.colunas === 1 ? " coluna" : " colunas"));
  if (ex.ordemColunas) partes.push(ex.ordemColunas === "dentroFora" ? "de dentro para fora" : "de fora para dentro");
  return rotuloChave + ": " + (partes.join(", ") || "sem alterações");
}

function desenharPaginas() {
  const lista = document.getElementById("lista-paginas");
  lista.innerHTML = "";
  const chaves = Object.keys(paginasEstado);
  if (!chaves.length) { lista.appendChild(el("div", { class: "vazio", texto: "Sem exceções." })); return; }
  for (const k of chaves) {
    lista.appendChild(el("div", { class: "item-lista" }, el("div", { class: "txt", texto: descreverExcecao(k, paginasEstado[k]) }),
      el("button", { "uxp-variant": "secondary", texto: "Remover", onclick: () => { delete paginasEstado[k]; desenharPaginas(); } })));
  }
}

function adicionarPagina() {
  const tipo = entradas.pgAplica.ler().valor;
  let chave = tipo;
  if (tipo === "pagina") {
    const n = entradas.pgNumero.ler().valor;
    if (!/^\d+$/.test(n) || Number(n) < 1) return mostrar([{ t: "erro", m: "Escreva o número da página (por exemplo 5)." }]);
    chave = String(Number(n));
  } else if (tipo === "intervalo") {
    const n = entradas.pgNumero.ler().valor.replace(/\s+/g, "");
    const m = /^(\d+)-(\d+)$/.exec(n);
    if (!m || Number(m[1]) < 1 || Number(m[2]) < Number(m[1])) return mostrar([{ t: "erro", m: "Escreva um intervalo válido, por exemplo 3-8." }]);
    chave = Number(m[1]) + "-" + Number(m[2]);
  }
  const ex = {};
  const pos = entradas.pgPosicao.ler().valor; if (pos) ex.posicao = pos;
  const al = entradas.pgAlin.ler().valor; if (al) ex.alinhamento = al;
  const fm = entradas.pgForma.ler().valor; if (fm) ex.forma = fm;
  const at = entradas.pgAlinTexto.ler().valor; if (at) ex.alinhamentoTexto = at;
  const od = entradas.pgOrdem.ler().valor; if (od) ex.ordemNotas = od;
  const cl = entradas.pgColunas.ler().valor; if (cl) ex.colunas = Number(cl);
  const oc = entradas.pgOrdemCol.ler().valor; if (oc) ex.ordemColunas = oc;
  const lg = entradas.pgLargura.ler();
  if (!lg.ok) return mostrar([{ t: "erro", m: "Largura da exceção inválida." }]);
  if (lg.valor !== null) ex.largura = aPT(lg.valor);
  if (!Object.keys(ex).length) return mostrar([{ t: "erro", m: "Escolha pelo menos uma definição diferente do geral." }]);
  paginasEstado[chave] = Object.assign(paginasEstado[chave] || {}, ex);
  desenharPaginas();
  mostrar([{ t: "ok", m: "Exceção guardada na lista. Use Atualizar para a aplicar." }]);
}

// ----- alinhamento por nota e regras -----

function construirNotas() {
  const lista = el("div", { id: "lista-regras" });
  const texto = el("input", { type: "text", class: "texto-entrada", placeholder: "Ex.: Fig." });
  entradas.regraTexto = { ler: () => ({ ok: true, valor: texto.value }), escrever: (v) => { texto.value = v || ""; } };
  return [
    el("div", { class: "subtitulo", texto: "Notas selecionadas no documento" }),
    el("div", { class: "dica", texto: "Selecione uma ou mais notas marginais (a caixa ou o texto dentro dela)." }),
    el("div", { class: "subtitulo", texto: "Alinhamento" }),
    el("div", { class: "seg-grupo" },
      el("div", { class: "seg", texto: "Topo", onclick: () => acao("alinharNota", "inicio") }),
      el("div", { class: "seg", texto: "Base", onclick: () => acao("alinharNota", "fim") })),
    el("div", { class: "seg-grupo" },
      el("div", { class: "seg", texto: "Junto à palavra", onclick: () => acao("alinharNota", "referencia") }),
      el("div", { class: "seg", texto: "Repor", onclick: () => acao("alinharNota", null) })),
    el("div", { class: "subtitulo", texto: "Passar só estas notas para outra margem" }),
    el("div", { class: "seg-grupo" },
      el("div", { class: "seg", id: "seg-nota-esquerda", texto: "Esquerda", onclick: () => acao("notaLado", "esquerda") }),
      el("div", { class: "seg", id: "seg-nota-direita", texto: "Direita", onclick: () => acao("notaLado", "direita") })),
    el("div", { class: "seg-grupo" },
      el("div", { class: "seg", id: "seg-nota-exterior", texto: "Exterior", onclick: () => acao("notaLado", "exterior") }),
      el("div", { class: "seg", id: "seg-nota-interior", texto: "Interior", onclick: () => acao("notaLado", "interior") })),
    el("div", { class: "seg-grupo" },
      el("div", { class: "seg", texto: "Margem geral", onclick: () => acao("notaLado", null) })),
    el("div", { class: "subtitulo", texto: "Posição à mão" }),
    el("div", { class: "dica", texto: "Arraste a nota no documento e carregue em Fixar posição. O Atualizar passa a respeitá-la e as outras notas contornam-na. Soltar devolve-a à posição automática." }),
    el("div", { class: "seg-grupo" },
      el("div", { class: "seg", texto: "Fixar posição", onclick: () => acao("notaFixa", true) }),
      el("div", { class: "seg", texto: "Soltar", onclick: () => acao("notaFixa", false) })),
    el("div", { class: "subtitulo", texto: "Regras ao converter" }),
    el("div", { class: "dica", texto: "As notas que começam por este texto ficam com o alinhamento indicado." }),
    lista,
    el("div", { class: "bloco-entrada" },
      texto,
      campoSel("regraAlin", "Alinhamento", [["fim", "Base / fim"], ["inicio", "Topo / início"], ["referencia", "Junto à palavra"]]),
      el("button", { "uxp-variant": "secondary", texto: "Adicionar regra", onclick: adicionarRegra }))
  ];
}

function desenharRegras() {
  const lista = document.getElementById("lista-regras");
  lista.innerHTML = "";
  if (!regrasEstado.length) { lista.appendChild(el("div", { class: "vazio", texto: "Sem regras." })); return; }
  const nomes = { fim: "base/fim", inicio: "topo/início", referencia: "junto à palavra" };
  regrasEstado.forEach((r, i) => {
    lista.appendChild(el("div", { class: "item-lista" }, el("div", { class: "txt", texto: "Começa por «" + r.comecaPor + "»: " + nomes[r.alinhamento] }),
      el("button", { "uxp-variant": "secondary", texto: "Remover", onclick: () => { regrasEstado.splice(i, 1); desenharRegras(); } })));
  });
}

function adicionarRegra() {
  const t = entradas.regraTexto.ler().valor;
  if (!t.trim()) return mostrar([{ t: "erro", m: "Escreva o texto com que as notas começam." }]);
  regrasEstado.push({ comecaPor: t, alinhamento: entradas.regraAlin.ler().valor });
  entradas.regraTexto.escrever("");
  desenharRegras();
  mostrar([{ t: "ok", m: "Regra guardada na lista. Aplica-se às notas ao converter." }]);
}

// ---------- tipos de letra e cores ----------

async function carregarFontes() {
  if (fontes) return;
  mostrar([{ t: "ok", m: "A carregar a lista de tipos de letra (cerca de 5 segundos)…" }]);
  await esperar(50);
  const fam = app.fonts.everyItem().fontFamily;
  const est = app.fonts.everyItem().fontStyleName;
  const mapa = {};
  for (let i = 0; i < fam.length; i++) { (mapa[fam[i]] = mapa[fam[i]] || []).push(est[i]); }
  fontes = { familias: Object.keys(mapa).sort((a, b) => a.localeCompare(b)), estilos: mapa };
  mostrar([]);
}

function preencherFamilias(filtro, manter) {
  if (!fontes) return;
  const f = (filtro || "").toLowerCase();
  const atual = manter !== undefined ? manter : entradas.familia.ler().valor;
  const ops = [["", "Predefinida do documento"]];
  let n = 0;
  for (const fam of fontes.familias) {
    if (f && fam.toLowerCase().indexOf(f) < 0) continue;
    ops.push([fam, fam]);
    if (++n >= 300) break;
  }
  if (atual && !ops.some((o) => o[0] === atual)) ops.push([atual, atual]);
  entradas.familia.opcoes(ops);
  entradas.familia.escrever(atual || "");
}

function preencherEstilos(familia, estilo) {
  const lista = familia && fontes && fontes.estilos[familia] ? fontes.estilos[familia] : ["Regular"];
  const ops = lista.map((s) => [s, s]);
  entradas.estiloFonte.opcoes(ops);
  const alvo = estilo && lista.indexOf(estilo) >= 0 ? estilo : (lista.indexOf("Regular") >= 0 ? "Regular" : lista[0]);
  entradas.estiloFonte.escrever(alvo);
}

function preencherCores(doc) {
  let nomes = [];
  try { nomes = doc.swatches.everyItem().name; } catch (e) { nomes = ["Black"]; }
  const todas = nomes.filter((n) => n !== "None" && n !== "Registration");
  nomes = todas.filter((n) => n !== "Paper");
  if (!nomes.length) nomes = ["Black"];
  const comPapel = todas.length ? todas : ["Paper"];
  const definir = (k, ops, padrao) => {
    if (!entradas[k]) return;
    const atual = entradas[k].ler().valor;
    const valores = ops.map((o) => o[0]);
    entradas[k].opcoes(ops);
    entradas[k].escrever(atual !== undefined && atual !== null && valores.indexOf(atual) >= 0 ? atual : padrao);
  };
  const simples = nomes.map((n) => [n, n]);
  // o texto pode ser branco (Paper) ou escolher sozinho pelo contraste com a área pintada
  definir("corTexto", simples.concat([["Paper", "Paper (branco)"], ["auto", "Automática (contraste)"]]), nomes[0]);
  for (const k of ["filete.cor", "sombra.cor", "contorno.cor"]) definir(k, simples, nomes[0]);
  // o número e a referência podem ter cor própria (ou a do texto)
  for (const k of ["numero.cor", "numero.referencia.cor"]) definir(k, [["", "Igual ao texto"]].concat(comPapel.map((n) => [n, n])), "");
  // o fundo pode ser a cor do papel
  definir("fundo.cor", comPapel.map((n) => [n, n]), comPapel.indexOf("Paper") >= 0 ? "Paper" : comPapel[0]);
}

// ---------- formulário <-> configuração ----------

// [nome, caminho no cfg, conversão]  (mm = converte de/para pontos)
const MAPA = [
  ["posicao", "posicao"], ["alinhamento", "alinhamento"],
  ["largura", "largura", "mm"], ["distancia", "distancia", "mm"], ["desvioX", "desvioX", "mm"], ["desvioY", "desvioY", "mm"],
  ["espacoEntreNotas", "espacoEntreNotas", "mm"], ["margemInterna", "margemInterna", "mm"], ["forma", "forma"], ["raioCantos", "raioCantos", "mm"],
  ["rotacao", "rotacao"], ["rotacaoEspelhada", "rotacaoEspelhada"], ["ordemNotas", "ordemNotas"], ["colunas", "colunas"], ["ordemColunas", "ordemColunas"], ["tamanhoMinimo", "tamanhoMinimo"], ["tamanho", "tamanho"], ["entrelinha", "entrelinha"], ["corTexto", "corTexto"], ["alinharNotasGrelha", "alinharNotasGrelha"], ["linhaBase", "linhaBase"],
  ["numero.cor", "numero.cor"], ["numero.negrito", "numero.negrito"], ["numero.pendurado", "numero.pendurado"],
  ["numero.referencia.cor", "numero.referencia.cor"], ["numero.referencia.negrito", "numero.referencia.negrito"],
  ["contorno.ativo", "contorno.ativo"], ["contorno.espessura", "contorno.espessura"], ["contorno.cor", "contorno.cor"], ["contorno.tipo", "contorno.tipo"],
  ["numero.origem", "numero.origem"], ["numero.posicao", "numero.posicao"], ["numero.tamanho", "numero.tamanho"], ["numero.desvio", "numero.desvio"],
  ["numero.referencia.igual", "numero.referencia.igual"], ["numero.referencia.posicao", "numero.referencia.posicao"],
  ["numero.referencia.tamanho", "numero.referencia.tamanho"], ["numero.referencia.desvio", "numero.referencia.desvio"],
  ["alinhamentoTexto", "alinhamentoTexto"], ["hifenizar", "hifenizar"],
  ["filete.ativo", "filete.ativo"], ["filete.espessura", "filete.espessura"], ["filete.desvio", "filete.desvio"], ["filete.cor", "filete.cor"],
  ["fundo.ativo", "fundo.ativo"], ["fundo.cor", "fundo.cor"], ["fundo.saturacao", "fundo.saturacao"], ["fundo.opacidade", "fundo.opacidade"],
  ["sombra.ativa", "sombra.ativa"], ["sombra.opacidade", "sombra.opacidade"], ["sombra.x", "sombra.x"], ["sombra.y", "sombra.y"], ["sombra.tamanho", "sombra.tamanho"], ["sombra.cor", "sombra.cor"],
  ["numeracao.formato", "numeracao.formato"], ["numeracao.reinicio", "numeracao.reinicio"]
];
// os campos "filete.ativo" e "sombra.ativa" usam o mesmo nome nas entradas

function lerFormulario() {
  const cfg = {};
  for (const [nome, c, conv] of MAPA) {
    const e = entradas[nome];
    if (!e) continue;
    const r = e.ler();
    if (!r.ok) return { erro: "Valor inválido em «" + (e.rotulo || nome) + "»." };
    // campo em mm que o utilizador não mexeu: usa o valor exato em pontos
    if (conv === "mm" && e.intacto && e.intacto() && e.original !== null && e.original !== undefined) caminho(cfg, c, e.original);
    else caminho(cfg, c, conv === "mm" ? aPT(r.valor) : r.valor);
  }
  // altura
  const auto = entradas.alturaAuto.ler().valor;
  if (auto) cfg.altura = null;
  else { const r = entradas.altura.ler(); if (!r.ok) return { erro: "Valor inválido em «Altura»." }; cfg.altura = aPT(r.valor); }
  // letra
  const fam = entradas.familia.ler().valor;
  cfg.fonte = { familia: fam || null, estilo: fam ? entradas.estiloFonte.ler().valor : null };
  cfg.paginas = JSON.parse(JSON.stringify(paginasEstado));
  cfg.regras = JSON.parse(JSON.stringify(regrasEstado));
  return { cfg };
}

function escreverFormulario(cfg) {
  for (const [nome, c, conv] of MAPA) {
    const e = entradas[nome];
    if (!e) continue;
    let v = caminho(cfg, c);
    const exato = v;
    if (conv === "mm") v = aMM(v);
    e.escrever(v);
    if (conv === "mm") e.original = exato;
  }
  entradas.alturaAuto.escrever(cfg.altura === null || cfg.altura === undefined);
  entradas.altura.escrever(cfg.altura === null || cfg.altura === undefined ? aMM(30) : aMM(cfg.altura));
  rotularAlinhamento(cfg.posicao);
  if (cfg.fonte && cfg.fonte.familia) {
    if (fontes) preencherFamilias("", cfg.fonte.familia);
    else entradas.familia.escrever(cfg.fonte.familia);
    preencherEstilos(cfg.fonte.familia, cfg.fonte.estilo);
  } else {
    entradas.familia.escrever("");
    preencherEstilos("", null);
  }
  paginasEstado = JSON.parse(JSON.stringify(cfg.paginas || {}));
  regrasEstado = JSON.parse(JSON.stringify(cfg.regras || []));
  desenharPaginas();
  desenharRegras();
  numeroUI();
}

// Com a numeração original, as escolhas do número ficam desativadas; com a referência
// igual à nota, as escolhas da referência também.
function numeroUI() {
  const lerV = (k) => (entradas[k] ? entradas[k].ler().valor : null);
  const original = lerV("numero.origem") === "original";
  const igual = !!lerV("numero.referencia.igual");
  for (const k of ["numeracao.formato", "numeracao.reinicio", "numero.posicao", "numero.tamanho", "numero.desvio", "numero.cor", "numero.negrito", "numero.referencia.igual"]) {
    if (entradas[k] && entradas[k].ativar) entradas[k].ativar(!original);
  }
  for (const k of ["numero.referencia.posicao", "numero.referencia.tamanho", "numero.referencia.desvio", "numero.referencia.cor", "numero.referencia.negrito"]) {
    if (entradas[k] && entradas[k].ativar) entradas[k].ativar(!original && !igual);
  }
}

// ---------- estado e mensagens ----------

// Mensagens: a primeira vê-se sempre. Se houver mais de uma a seguir, ficam recolhidas atrás de um
// resumo ("N aviso(s). Mostrar"); os avisos iguais de várias páginas juntam-se numa só linha.
function mostrar(linhas) {
  const e = document.getElementById("estado");
  e.innerHTML = "";
  const grupos = [];
  const mapa = {};
  for (const l of linhas) {
    const m = /^Página (\S+): (.*)$/.exec(l.m);
    if (m) {
      const k = l.t + "|" + m[2];
      if (mapa[k]) { mapa[k].paginas.push(m[1]); continue; }
      mapa[k] = { t: l.t, resto: m[2], paginas: [m[1]] };
      grupos.push(mapa[k]);
    } else grupos.push({ t: l.t, m: l.m });
  }
  const todas = grupos.map((g) => g.paginas ? { t: g.t, m: (g.paginas.length > 1 ? "Páginas " : "Página ") + g.paginas.join(", ") + ": " + g.resto } : g);
  if (!todas.length) return;
  e.appendChild(el("div", { class: "linha-estado " + todas[0].t, texto: todas[0].m }));
  const resto = todas.slice(1);
  if (resto.length <= 1) { for (const l of resto) e.appendChild(el("div", { class: "linha-estado " + l.t, texto: l.m })); return; }
  const grave = resto.some((l) => l.t === "erro") ? "erro" : "aviso";
  const detalhe = el("div", { class: "estado-detalhe" });
  detalhe.style.display = "none";
  for (const l of resto) detalhe.appendChild(el("div", { class: "linha-estado " + l.t, texto: l.m }));
  let aberto = false;
  const resumo = el("div", { class: "estado-resumo linha-estado " + grave }, "");
  const rotular = () => { resumo.textContent = "\u26A0 " + resto.length + (grave === "erro" ? " mensagem(ns) com erros" : " aviso(s)") + ". " + (aberto ? "Esconder" : "Mostrar"); };
  resumo.addEventListener("click", () => { aberto = !aberto; detalhe.style.display = aberto ? "block" : "none"; rotular(); });
  rotular();
  e.appendChild(resumo);
  e.appendChild(detalhe);
}

function ativarBotoes(sim) {
  for (const id of ["b-converter", "b-atualizar", "b-reverter", "b-desfazer"]) {
    const b = document.getElementById(id);
    if (!b) continue;
    if (sim) b.removeAttribute("disabled"); else b.setAttribute("disabled", "true");
  }
}

function contar(doc) {
  let rodape = 0, caixas = 0;
  try { rodape = doc.stories.everyItem().footnotes.length; } catch (e) { rodape = 0; }
  try { caixas = N.caixasDeNotas(doc).length; } catch (e) { caixas = 0; }
  return { rodape, caixas };
}

function atualizarInfo(doc) {
  const info = document.getElementById("info");
  if (!doc) { info.textContent = "Não há nenhum documento aberto." + (motivoSemDocumento ? " (" + motivoSemDocumento + ")" : ""); return; }
  const c = contar(doc);
  info.textContent = doc.name + " · " + c.rodape + " nota(s) de rodapé · " + c.caixas + " nota(s) marginal(is)";
  ajustarPosicoes(doc);
}

// Exterior e Interior dependem da lombada. Num documento sem páginas espelhadas não
// fazem sentido (é tudo o mesmo que esquerda/direita): ficam desativados e passam a
// Esquerda e Direita.
function ajustarPosicoes(doc) {
  let esp = true;
  try { esp = doc.documentPreferences.facingPages; } catch (e) { esp = true; }
  const p = entradas.posicao;
  if (!p) return;
  docEspelhado = esp;
  p.desativar("exterior", !esp);
  p.desativar("interior", !esp);
  for (const k of ["seg-nota-exterior", "seg-nota-interior"]) {
    const e = document.getElementById(k);
    if (e) e.className = "seg" + (esp ? "" : " desativado");
  }
  const dica = document.getElementById("dica-espelhado");
  if (!esp) {
    const atual = p.ler().valor;
    if (atual === "exterior") p.escrever("esquerda");
    else if (atual === "interior") p.escrever("direita");
    if (dica) dica.textContent = "Este documento não tem páginas espelhadas, por isso Exterior e Interior não se aplicam: use Esquerda ou Direita.";
  } else if (dica) {
    dica.textContent = "Exterior e Interior contam a partir da lombada e alternam de página para página. Esquerda e Direita são sempre o mesmo lado.";
  }
}

let motivoSemDocumento = "";

function documentoAtivo() {
  try {
    motivoSemDocumento = "";
    if (app.documents.length === 0) { motivoSemDocumento = "0 documentos"; return null; }
    const d = app.activeDocument;
    if (!d || !d.isValid) { motivoSemDocumento = "documento ativo inválido"; return null; }
    return d;
  } catch (e) { motivoSemDocumento = String(e); return null; }
}

// ---------- ações ----------

function notasDaSelecao() {
  const r = [];
  let sel = [];
  try { sel = app.selection || []; } catch (e) { sel = []; }
  for (const s of sel) {
    try {
      if (s.constructorName === "TextFrame" && s.label === N.NOMES.etiquetaCaixa) { r.push(s); continue; }
      const tfs = s.parentTextFrames;
      if (tfs && tfs.length && tfs[0].label === N.NOMES.etiquetaCaixa) r.push(tfs[0]);
    } catch (e) { /* seleção sem texto */ }
  }
  return Array.from(new Set(r));
}

async function acao(nome, arg) {
  if (ocupado) return;
  const doc = documentoAtivo();
  if (!doc) return mostrar([{ t: "erro", m: "Abra um documento do InDesign primeiro." }]);
  if (nome === "notaLado" && !docEspelhado && (arg === "exterior" || arg === "interior")) {
    return mostrar([{ t: "aviso", m: "Este documento não tem páginas espelhadas: use Esquerda ou Direita." }]);
  }
  const f = lerFormulario();
  if (f.erro && nome !== "reverter" && nome !== "desfazer") return mostrar([{ t: "erro", m: f.erro }]);
  ocupado = true; ativarBotoes(false);
  mostrar([{ t: "ok", m: "A trabalhar…" }]);
  await esperar(60);
  const linhas = [];
  try {
    if (nome === "converter") {
      const r = N.converter(doc, f.cfg);
      linhas.push({ t: r.erros.length ? "aviso" : "ok", m: r.convertidas + " nota(s) convertida(s)." });
      for (const a of r.avisos) linhas.push({ t: "aviso", m: a });
      for (const e of r.erros.slice(0, 3)) linhas.push({ t: "erro", m: e });
    } else if (nome === "atualizar") {
      const c = contar(doc);
      if (c.caixas === 0) linhas.push({ t: "aviso", m: "Não há notas marginais para atualizar. Use Converter." });
      else {
        const r = N.atualizar(doc, f.cfg);
        linhas.push({ t: "ok", m: r.notas + " nota(s) atualizada(s)." });
        for (const a of r.avisos) linhas.push({ t: "aviso", m: a });
      }
    } else if (nome === "reverter") {
      const c = contar(doc);
      if (c.caixas === 0) linhas.push({ t: "aviso", m: "Não há notas marginais para reverter." });
      else {
        const r = N.reverter(doc);
        linhas.push({ t: r.erros.length ? "aviso" : "ok", m: r.revertidas + " nota(s) devolvida(s) a notas de rodapé." });
        for (const a of r.avisos) linhas.push({ t: "aviso", m: a });
        for (const e of r.erros.slice(0, 3)) linhas.push({ t: "erro", m: e });
      }
    } else if (nome === "desfazer") {
      const pn = entradas.passosDesfazer.ler();
      const quantos = pn.ok ? Math.max(1, Math.min(50, Math.floor(pn.valor))) : 1;
      const r = N.desfazerVarios(doc, quantos);
      if (r.desfeitos.length === 1) linhas.push({ t: "ok", m: "Desfeito: " + r.desfeitos[0] + "." });
      else if (r.desfeitos.length > 1) linhas.push({ t: "ok", m: r.desfeitos.length + " passos desfeitos." });
      if (r.parou) linhas.push({ t: "aviso", m: r.desfeitos.length ? "Parei porque " + r.parou.charAt(0).toLowerCase() + r.parou.slice(1) : r.parou });
    } else if (nome === "alargar") {
      const c = contar(doc);
      if (c.caixas === 0) linhas.push({ t: "aviso", m: "Não há notas marginais. Use Converter primeiro." });
      else {
        const mm1 = (pt) => String(Math.round(aMM(pt) * 10) / 10).replace(".", ",");
        const r = N.alargarParaCaber(doc, f.cfg);
        for (const a of r.alargadas) linhas.push({ t: "ok", m: "Página " + a.pagina + ": largura de " + mm1(a.antes) + " para " + mm1(a.largura) + " mm." });
        for (const s of r.semSolucao) {
          let m = "Página " + s.pagina + ": " + s.motivo;
          if (s.max) m += " Máximo " + mm1(s.max) + " mm; faltam cerca de " + mm1(s.excesso) + " mm de altura. Reduza a letra ou encurte as notas.";
          linhas.push({ t: "aviso", m });
        }
        if (!r.alargadas.length && !r.semSolucao.length) linhas.push({ t: "ok", m: "As notas já cabem em todas as páginas." });
        await lerDoDocumento(); // mostra as exceções novas no formulário
      }
    } else if (nome === "alinharNota" || nome === "notaLado" || nome === "notaFixa") {
      const frames = notasDaSelecao();
      if (!frames.length) linhas.push({ t: "aviso", m: "Selecione primeiro uma ou mais notas marginais no documento." });
      else {
        const mud = nome === "alinharNota" ? { alinhamento: arg } : nome === "notaLado" ? { lado: arg } : { fixa: !!arg };
        const r = N.definirNota(doc, frames, mud, f.cfg);
        const msgs = {
          alinharNota: frames.length + " nota(s) alinhada(s).",
          notaLado: frames.length + " nota(s) " + (arg ? "passada(s) para outra margem." : "de volta à margem geral."),
          notaFixa: arg ? frames.length + " nota(s) com a posição fixa. O Atualizar respeita-a." : frames.length + " nota(s) solta(s): voltam à posição automática."
        };
        linhas.push({ t: "ok", m: msgs[nome] });
        for (const a of r.avisos) linhas.push({ t: "aviso", m: a });
      }
    }
  } catch (e) {
    linhas.push({ t: "erro", m: "Erro: " + String(e).replace(/^Error: /, "") });
  } finally {
    ocupado = false; ativarBotoes(true);
  }
  atualizarInfo(doc);
  mostrar(linhas);
}

// ---------- ligação ao documento ----------

async function lerDoDocumento() {
  const doc = documentoAtivo();
  docAtual = doc;
  atualizarInfo(doc);
  if (!doc) { ativarBotoes(false); return; }
  ativarBotoes(true);
  preencherCores(doc);
  try { escreverFormulario(N.lerConfig(doc)); } catch (e) { mostrar([{ t: "erro", m: "Não consegui ler as definições: " + e }]); }
  preencherCores(doc);
  ajustarPosicoes(doc);
}

let idDocUltimo = undefined;

async function iniciar() {
  document.getElementById("versao").textContent = "Versão " + VERSAO;
  construir();
  await lerDoDocumento();
  // Acompanha o documento ativo: quando muda, volta a ler as definições.
  setInterval(() => {
    if (ocupado) return;
    const d = documentoAtivo();
    let idAtual = null;
    try { idAtual = d ? d.id : null; } catch (e) { idAtual = null; }
    if (idDocUltimo === undefined) { idDocUltimo = idAtual; return; }
    if (idAtual !== idDocUltimo) { idDocUltimo = idAtual; mostrar([]); lerDoDocumento(); }
  }, 1500);
  // carrega a lista de tipos de letra quando o utilizador a pede (ao escrever no filtro)
  const filtro = document.querySelector("input.texto-entrada");
  if (filtro) filtro.addEventListener("focus", async () => { if (!fontes) { await carregarFontes(); preencherFamilias(filtro.value); } });
}

try {
  const { entrypoints } = require("uxp");
  entrypoints.setup({ panels: { notasMarginais: { show() { lerDoDocumento(); } } } });
} catch (e) { /* sem evento de mostrar */ }

iniciar().catch((e) => { mostrar([{ t: "erro", m: "Erro ao iniciar o painel: " + e }]); });
