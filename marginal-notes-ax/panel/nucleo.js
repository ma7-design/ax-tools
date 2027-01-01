// Núcleo do painel de notas marginais (Fase 1). Sem interface.
// Escrito de raiz. Não usa código de terceiros.
// Todas as medidas são em pontos (o núcleo muda temporariamente as unidades do documento).
//
// Fluxo: as notas de rodapé nativas do InDesign (criadas no InDesign ou importadas do
// Word, que o InDesign converte em notas de rodapé nativas) são convertidas em caixas
// de texto ancoradas. Cada operação (converter, atualizar, reverter) é UM passo de desfazer.

const id = require("indesign");
const app = id.app;

const NOMES = {
  paragrafo: "NM_nota",
  caracter: "NM_numero",
  referencia: "NM_referencia",
  objeto: "NM_caixa",
  lista: "NM_lista",
  formatoRef: "NM_ref",
  italico: "NM_italico",
  negrito: "NM_negrito",
  negritoItalico: "NM_negrito_italico",
  etiquetaCaixa: "NM_nota",
  etiquetaConfig: "NM_config"
};

const PASSOS = {
  converter: "Converter notas em notas marginais",
  atualizar: "Atualizar notas marginais",
  reverter: "Reverter notas marginais para notas de rodapé",
  alinhar: "Alinhar notas marginais",
  editarNota: "Mudar notas marginais",
  alargar: "Alargar notas marginais para caber"
};

const PADRAO = {
  // posicao: exterior | interior | esquerda | direita | cima | baixo
  posicao: "exterior",
  // referencia = acompanha a palavra; inicio = topo da caixa de texto (laterais)
  // ou início da caixa de texto (em cima/em baixo); fim = base / fim.
  alinhamento: "referencia",
  // Área da caixa em pontos. largura null = largura da caixa de texto (em cima/em baixo).
  largura: 110,
  // altura null = automática (cresce com o texto); número = altura fixa
  altura: null,
  margemInterna: 2,
  // forma: retangulo | arredondado | biselado | oval | triangulo
  forma: "retangulo",
  raioCantos: 6,
  distancia: 12,
  desvioX: 0,
  desvioY: 0,
  espacoEntreNotas: 4,
  fonte: { familia: null, estilo: null },
  tamanho: 8,
  entrelinha: 10,
  // Alinhar o texto das notas à grelha de linha de base do documento (desligado por omissão)
  alinharNotasGrelha: false,
  // Alinhamento do texto dentro da nota: esquerda | centro | direita | justificado |
  // justificadoCentro | justificadoDireita | justificadoTudo | lombada | contraLombada
  alinhamentoTexto: "esquerda",
  hifenizar: true,
  // "auto" = Paper (branco) se a área pintada for escura, preto se for clara.
  corTexto: "Black",
  // Rotação da caixa em graus (só nas notas laterais). 90 = o texto lê-se de baixo para cima;
  // -90 = de cima para baixo; ângulos pequenos (por exemplo -3) dão uma nota "pousada" de lado.
  // Com a caixa rodada, "largura" passa a ser o comprimento da nota ao longo da margem.
  rotacao: 0,
  // true: o sentido da rotação inverte-se na margem direita (90 à esquerda lê-se de baixo para
  // cima; à direita passa a -90, de cima para baixo). Útil com 90 em livros de páginas espelhadas.
  rotacaoEspelhada: false,
  // Notas laterais: ordem e colunas.
  // ordemNotas: "cima" (a 1 em cima, as seguintes para baixo) | "baixo" (a 1 em baixo, as seguintes para cima).
  // colunas: 1 | 2. Com 2, as notas enchem a primeira coluna (a altura da caixa de texto) e só então passam
  // à segunda. Cada coluna começa na primeira linha da caixa de texto (ou na última, com "baixo").
  // ordemColunas: "foraDentro" (a primeira coluna é a de fora) | "dentroFora".
  ordemNotas: "cima",
  colunas: 1,
  ordemColunas: "foraDentro",
  // Tamanho mínimo de letra das notas (pt): serve de aviso; o painel não reduz a letra sozinho.
  tamanhoMinimo: 7,
  // Alinha a primeira linha da nota pela linha de base da linha onde está a chamada
  // (só nas notas laterais "junto à palavra").
  linhaBase: true,
  // Número da nota. origem: "painel" (escolhas abaixo) ou "original" (usa a numeração, o
  // estilo do marcador e o reinício das Opções de notas de rodapé do documento).
  // posicao: "indice" (reduzido, acima da linha de base), "normal" (na linha de base) ou
  // "elevado" (do tamanho do texto, deslocado para cima "desvio" pt).
  // tamanho: null = igual ao texto; número = tamanho visível em pt.
  // referencia: o número no corpo do texto; igual: true usa as mesmas escolhas da nota.
  // cor: null = igual ao texto; negrito: usa o estilo Bold da letra das notas.
  // pendurado: pt de avanço do texto da nota, com o número à esquerda (0 = desligado).
  numero: {
    origem: "painel", posicao: "indice", tamanho: null, desvio: 3, cor: null, negrito: false, pendurado: 0,
    referencia: { igual: true, posicao: "indice", tamanho: null, desvio: 3, cor: null, negrito: false }
  },
  // desvio = espaço livre entre o filete e o topo das letras da primeira linha (pt).
  filete: { ativo: false, espessura: 0.5, desvio: 6, cor: "Black" },
  // Fundo da caixa. A sombra cai sobre a ÁREA da nota, por isso a caixa precisa de fundo:
  // com a sombra ligada e sem fundo escolhido, usa-se a cor do papel (Paper).
  fundo: { ativo: false, cor: "Paper", saturacao: 100, opacidade: 100 },
  sombra: { ativa: false, opacidade: 35, x: 2, y: 2, tamanho: 4, cor: "Black" },
  // Contorno da caixa. tipo: solido | tracejado | pontilhado
  contorno: { ativo: false, espessura: 0.5, cor: "Black", tipo: "solido" },
  // reinicio: documento | pagina | spread | seccao
  numeracao: { formato: "ARABIC", reinicio: "documento", inicio: 1 },
  // Exceções por página. Chaves: "3" (página 3 do documento), "3-5" (intervalo),
  // "pares", "impares". Valor: só as definições que mudam (ex.: { posicao: "interior" }).
  // Precedência: página > intervalo > pares/ímpares. A numeração e o estilo do
  // número são sempre globais.
  paginas: {},
  // Regras automáticas de alinhamento por nota, aplicadas ao converter. Cada regra:
  // { comecaPor: "Fig.", alinhamento: "inicio" | "fim" | "referencia" }.
  // O alinhamento de cada nota também se pode mudar à mão (definirAlinhamentoNota).
  regras: []
};

function fundir(base, extra) {
  const r = {};
  for (const k of Object.keys(base)) {
    const b = base[k];
    const e = extra ? extra[k] : undefined;
    if (k === "paginas") r[k] = (e && typeof e === "object") ? e : b; // dicionário livre
    else if (b && typeof b === "object" && !Array.isArray(b)) r[k] = fundir(b, e && typeof e === "object" ? e : {});
    else r[k] = e === undefined ? b : e;
  }
  return r;
}

// ---------- utilitários ----------

function existe(item) {
  try { return item && item.isValid; } catch (e) { return false; }
}

function obterOuCriar(colecao, nome) {
  const it = colecao.itemByName(nome);
  return existe(it) ? it : colecao.add({ name: nome });
}

// A cor com esse nome (doc.colors), que é onde o InDesign dá o espaço (CMYK/RGB) e os valores.
// Devolve null para amostras que não são cores simples (tons, gradientes, tintas mistas).
function corDe(doc, nome) {
  try { const c = doc.colors.itemByName(nome); return existe(c) ? c : null; } catch (e) { return null; }
}

function amostra(doc, nome) {
  const s = doc.swatches.itemByName(nome);
  if (existe(s)) return s;
  return doc.swatches.itemByName("Black");
}

function emPontos(doc, fn) {
  const vp = doc.viewPreferences;
  const h = vp.horizontalMeasurementUnits, v = vp.verticalMeasurementUnits;
  vp.horizontalMeasurementUnits = id.MeasurementUnits.POINTS;
  vp.verticalMeasurementUnits = id.MeasurementUnits.POINTS;
  try { return fn(); } finally {
    vp.horizontalMeasurementUnits = h;
    vp.verticalMeasurementUnits = v;
  }
}

function comDesfazer(nome, fn) {
  let resultado;
  app.doScript(() => { resultado = fn(); }, id.ScriptLanguage.UXPSCRIPT, [], id.UndoModes.ENTIRE_SCRIPT, nome);
  return resultado;
}

// Executa uma etapa sobre uma nota; se falhar, regista um aviso com a etapa e segue.
// Assim uma nota problemática não deita abaixo as restantes.
function seguro(avisos, etapa, fn) {
  try { return fn(); } catch (e) {
    avisos.push("Etapa '" + etapa + "' falhou numa nota: " + String(e).replace(/^Error: /, ""));
    return undefined;
  }
}

function hash(txt) {
  let h = 5381;
  for (let i = 0; i < txt.length; i++) h = ((h * 33) ^ txt.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// ---------- configuração guardada no documento ----------

function lerConfig(doc) {
  try {
    const txt = doc.extractLabel(NOMES.etiquetaConfig);
    if (txt) return fundir(PADRAO, JSON.parse(txt));
  } catch (e) { /* usa o padrão */ }
  return fundir(PADRAO, {});
}

function gravarConfig(doc, cfg) {
  doc.insertLabel(NOMES.etiquetaConfig, JSON.stringify(cfg));
}

// ---------- exceções por página ----------

// Soma todas as exceções que se aplicam à página. Quando duas definem a mesma opção,
// manda a mais específica: página > intervalo > pares/ímpares.
function excecaoDaPagina(cfg, pg) {
  const pags = cfg.paginas || {};
  if (!pg) return null;
  const n = pg.documentOffset + 1;
  const partes = [];
  if (n % 2 === 0 && pags.pares) partes.push(pags.pares);
  if (n % 2 === 1 && pags.impares) partes.push(pags.impares);
  for (const k of Object.keys(pags)) {
    const m = /^(\d+)-(\d+)$/.exec(k);
    if (m && n >= Number(m[1]) && n <= Number(m[2])) partes.push(pags[k]);
  }
  if (pags[String(n)]) partes.push(pags[String(n)]);
  if (partes.length === 0) return null;
  return Object.assign({}, ...partes);
}

// Marcas próprias de uma nota. Guardam-se no nome do estilo de objeto da caixa, e não
// numa etiqueta, para que o desfazer do InDesign também as reponha:
//   "~fim"      alinhamento próprio (inicio | fim | referencia)
//   "#esquerda" margem própria (exterior | interior | esquerda | direita | cima | baixo)
//   "!fixa"     posição escolhida à mão: o Atualizar respeita-a
const ALINHAMENTOS = ["inicio", "fim", "referencia"];
const LADOS = ["exterior", "interior", "esquerda", "direita", "cima", "baixo"];

function lerMarcas(frame) {
  let nome = "";
  try { nome = String(frame.appliedObjectStyle.name); } catch (e) { nome = ""; }
  const a = /~(inicio|fim|referencia)/.exec(nome);
  const l = /#(exterior|interior|esquerda|direita|cima|baixo)/.exec(nome);
  return { alin: a ? a[1] : null, lado: l ? l[1] : null, fixa: /!fixa/.test(nome) };
}

function lerAlinhamentoNota(frame) { return lerMarcas(frame).alin; }

// Margem física (esquerda, direita, cima, baixo) onde fica uma nota. Sem páginas
// espelhadas, o exterior é a esquerda e o interior a direita.
function ladoFisico(pos, pg, espelhado) {
  if (pos !== "exterior" && pos !== "interior") return pos;
  let esq = true;
  if (espelhado) { try { esq = String(pg.side).indexOf("LEFT") >= 0; } catch (e) { esq = true; } }
  return pos === "exterior" ? (esq ? "esquerda" : "direita") : (esq ? "direita" : "esquerda");
}

// Em notas laterais, com 2 colunas ou com a 1 em baixo, as notas ficam presas ao topo (ou à base)
// da caixa de texto: o alinhamento "junto à palavra" não se combina com colunas.
function forcarAlinhamento(cfg) {
  const lateral = ["exterior", "interior", "esquerda", "direita"].indexOf(cfg.posicao) >= 0;
  if (!lateral) return cfg;
  if (cfg.ordemNotas === "baixo") return cfg.alinhamento === "fim" ? cfg : Object.assign({}, cfg, { alinhamento: "fim" });
  if (Number(cfg.colunas) === 2 && cfg.alinhamento === "referencia") return Object.assign({}, cfg, { alinhamento: "inicio" });
  return cfg;
}

// Devolve { cfg: definições efetivas, sufixo: parte da página (""|"_hash"),
// sufixoObj: sufixo + marcas da nota }. marcas pode ser só o alinhamento (texto).
function cfgDaPagina(cfgBase, pg, marcas) {
  if (typeof marcas === "string") marcas = { alin: marcas };
  marcas = marcas || {};
  const ex = excecaoDaPagina(cfgBase, pg);
  const temEx = ex && Object.keys(ex).length > 0;
  const sufixo = temEx ? "_" + hash(JSON.stringify(ex)) : "";
  let cfg = cfgBase;
  if (temEx) {
    const sem = Object.assign({}, cfgBase);
    delete sem.paginas;
    cfg = fundir(fundir(PADRAO, sem), ex);
    cfg.paginas = cfgBase.paginas;
  }
  let sufixoObj = sufixo;
  if (marcas.alin && ALINHAMENTOS.indexOf(marcas.alin) >= 0) {
    cfg = Object.assign({}, cfg, { alinhamento: marcas.alin });
    sufixoObj += "~" + marcas.alin;
  }
  if (marcas.lado && LADOS.indexOf(marcas.lado) >= 0) {
    cfg = Object.assign({}, cfg, { posicao: marcas.lado });
    sufixoObj += "#" + marcas.lado;
  }
  if (marcas.fixa) sufixoObj += "!fixa";
  cfg = forcarAlinhamento(cfg);
  return { cfg, sufixo, sufixoObj };
}

// ---------- estilos ----------

function posicaoParaAncora(cfg) {
  const d = cfg.distancia;
  const P = cfg.posicao;
  const r = {
    anchoredPosition: id.AnchorPosition.ANCHORED,
    spineRelative: false,
    pinPosition: true,
    lockPosition: false,
    horizontalReferencePoint: id.AnchoredRelativeTo.TEXT_FRAME,
    anchorXoffset: 0,
    anchorYoffset: cfg.desvioY
  };
  const lado = (alinhHor, ponto, x, spine) => {
    r.spineRelative = spine;
    r.horizontalAlignment = alinhHor;
    r.anchorXoffset = x + cfg.desvioX;
    const base = cfg.alinhamento === "fim";
    const topo = cfg.alinhamento === "inicio";
    if (topo || base) {
      r.verticalReferencePoint = id.VerticallyRelativeTo.TEXT_FRAME;
      r.verticalAlignment = base ? id.VerticalAlignment.BOTTOM_ALIGN : id.VerticalAlignment.TOP_ALIGN;
    } else {
      r.verticalReferencePoint = id.VerticallyRelativeTo.LINE_BASELINE;
      r.verticalAlignment = id.VerticalAlignment.TOP_ALIGN;
    }
    const v = base ? "BOTTOM" : "TOP";
    r.anchorPoint = id.AnchorPoint[v + "_" + ponto + "_ANCHOR"];
  };
  // Nota: com alinhamento à esquerda e ponto de ancoragem à direita, o InDesign
  // inverte o sentido do desvio (medido nos testes): +d afasta a caixa para a esquerda.
  if (P === "exterior") lado(id.HorizontalAlignment.LEFT_ALIGN, "RIGHT", d, true);
  else if (P === "interior") lado(id.HorizontalAlignment.RIGHT_ALIGN, "LEFT", d, true);
  else if (P === "esquerda") lado(id.HorizontalAlignment.LEFT_ALIGN, "RIGHT", d, false);
  else if (P === "direita") lado(id.HorizontalAlignment.RIGHT_ALIGN, "LEFT", d, false);
  else if (P === "cima" || P === "baixo") {
    r.spineRelative = false;
    r.anchorXoffset = cfg.desvioX;
    r.verticalReferencePoint = id.VerticallyRelativeTo.TEXT_FRAME;
    r.pinPosition = false;
    const fim = cfg.alinhamento === "fim";
    const refPalavra = cfg.alinhamento === "referencia";
    r.horizontalReferencePoint = refPalavra ? id.AnchoredRelativeTo.ANCHOR_LOCATION : id.AnchoredRelativeTo.TEXT_FRAME;
    r.horizontalAlignment = fim ? id.HorizontalAlignment.RIGHT_ALIGN : id.HorizontalAlignment.LEFT_ALIGN;
    const h = fim ? "RIGHT" : "LEFT";
    if (P === "cima") {
      r.verticalAlignment = id.VerticalAlignment.TOP_ALIGN;
      r.anchorPoint = id.AnchorPoint["BOTTOM_" + h + "_ANCHOR"];
      r.anchorYoffset = -d + cfg.desvioY;
    } else {
      r.verticalAlignment = id.VerticalAlignment.BOTTOM_ALIGN;
      r.anchorPoint = id.AnchorPoint["TOP_" + h + "_ANCHOR"];
      r.anchorYoffset = d + cfg.desvioY;
    }
  } else throw new Error("Posição desconhecida: " + P);
  return r;
}

// Cria ou atualiza os estilos. sufixo "" = estilos base; "_xxxx" = variante de uma
// exceção por página. O estilo de caráter, a lista numerada e o formato da referência
// cruzada são partilhados e só se atualizam a partir do estilo base.
// Numeração original do documento: as Opções de notas de rodapé.
function lerOriginal(doc) {
  const fo = doc.footnoteOptions;
  const nome = String(fo.footnoteNumberingStyle);
  const ok = id.NumberingStyle[nome] !== undefined;
  let marcador = null;
  try { const m = fo.footnoteMarkerStyle; if (m && m.isValid && m.name !== "[None]") marcador = m; } catch (e) { marcador = null; }
  const rs = String(fo.restartNumbering);
  return {
    formato: ok ? nome : "ARABIC",
    aviso: ok ? null : "O estilo de numeração original (" + nome + ") não existe nas listas numeradas: usei 1, 2, 3.",
    posicao: String(fo.markerPositioning) === "SUPERSCRIPT_MARKER" ? "indice" : "normal",
    marcador,
    reinicio: rs === "PAGE_RESTART" ? "pagina" : rs === "SPREAD_RESTART" ? "spread" : rs === "SECTION_RESTART" ? "seccao" : "documento",
    inicio: Number(fo.startAt) || 1
  };
}

// Definições efetivas: com a numeração "original", o estilo, o reinício e o início
// vêm das Opções de notas de rodapé do documento.
function cfgEfetivo(doc, cfg) {
  return forcarAlinhamento(cfgEfetivoNumero(doc, cfg));
}
function cfgEfetivoNumero(doc, cfg) {
  if (!cfg.numero || cfg.numero.origem !== "original") return cfg;
  const o = lerOriginal(doc);
  const r = Object.assign({}, cfg);
  r.numeracao = { formato: o.formato, reinicio: o.reinicio, inicio: o.inicio };
  return r;
}

// Posição e tamanho de um estilo de caráter de número. Tamanho null = herda o do texto.
// No índice o InDesign reduz o número (58,3 %): compensa-se para ficar com o tamanho pedido.
function formatarNumero(doc, cs, n, escalaIndice) {
  if (n.posicao === "indice") { cs.position = id.Position.SUPERSCRIPT; cs.baselineShift = 0; }
  else if (n.posicao === "elevado") { cs.position = id.Position.NORMAL; cs.baselineShift = Number(n.desvio) || 0; }
  else { cs.position = id.Position.NORMAL; cs.baselineShift = 0; }
  if (n.tamanho) cs.pointSize = n.posicao === "indice" ? n.tamanho / (escalaIndice / 100) : n.tamanho;
  else cs.pointSize = id.NothingEnum.NOTHING;
  try { cs.fillColor = n.cor ? amostra(doc, n.cor) : id.NothingEnum.NOTHING; } catch (e) { /* fica a cor do texto */ }
  try { cs.fontStyle = n.negrito ? "Bold" : id.NothingEnum.NOTHING; } catch (e) { /* a letra não tem negrito */ }
}

// Luminosidade aproximada (0 = preto, 1 = branco) de uma amostra, com saturação (tom) e
// opacidade, sobre papel branco. Serve para escolher texto claro ou escuro.
function luminosidade(doc, nome, tom, opac) {
  let l = 0.5;
  if (nome === "Paper") l = 1;
  else if (nome === "Black") l = 0;
  else {
    try {
      const s = corDe(doc, nome);
      const v = s.colorValue;
      const sp = String(s.space);
      if (sp.indexOf("CMYK") >= 0 && v.length >= 4) {
        const k = 1 - v[3] / 100;
        const r = (1 - v[0] / 100) * k, g = (1 - v[1] / 100) * k, b = (1 - v[2] / 100) * k;
        l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      } else if (sp.indexOf("RGB") >= 0 && v.length >= 3) {
        l = (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255;
      }
    } catch (e) { l = 0.5; }
  }
  const t = (tom === undefined || tom === null ? 100 : tom) / 100;
  const o = (opac === undefined || opac === null ? 100 : opac) / 100;
  l = l * t + (1 - t);
  return l * o + (1 - o);
}

// Cor efetiva do texto das notas. "auto": Paper sobre área escura, a cor "Black" sobre clara.
function corDoTexto(doc, cfg) {
  if (cfg.corTexto !== "auto") return cfg.corTexto;
  const f = cfg.fundo || {};
  if (!f.ativo) return "Black";
  return luminosidade(doc, f.cor, f.saturacao, f.opacidade) < 0.45 ? "Paper" : "Black";
}

function aplicarEstilos(doc, cfg, sufixo, sufixoObj) {
  sufixo = sufixo || "";
  if (sufixoObj === undefined) sufixoObj = sufixo;
  return emPontos(doc, () => {
    const out = { avisos: [] };

    // Estilos do número: um para o número dentro da nota, outro para a referência no texto.
    const orig = cfg.numero && cfg.numero.origem === "original" ? lerOriginal(doc) : null;
    if (orig && orig.aviso) out.avisos.push(orig.aviso);
    let car, refCar;
    if (orig && orig.marcador) { car = orig.marcador; refCar = orig.marcador; }
    else {
      car = obterOuCriar(doc.characterStyles, NOMES.caracter);
      refCar = obterOuCriar(doc.characterStyles, NOMES.referencia);
      if (sufixo === "") {
        const escala = Number(doc.textPreferences.superscriptSize) || 58.3;
        const nNota = orig ? { posicao: orig.posicao, tamanho: null, desvio: 0 } : cfg.numero;
        const nRef = (orig || cfg.numero.referencia.igual) ? nNota : cfg.numero.referencia;
        formatarNumero(doc, car, nNota, escala);
        formatarNumero(doc, refCar, nRef, escala);
      }
    }
    const lista = obterOuCriar(doc.numberingLists, NOMES.lista);
    if (sufixo === "") lista.continueNumbersAcrossStories = true;

    const par = obterOuCriar(doc.paragraphStyles, NOMES.paragrafo + sufixo);
    par.pointSize = cfg.tamanho;
    par.leading = cfg.entrelinha;
    par.alignToBaseline = !!cfg.alinharNotasGrelha;
    const J = id.Justification;
    const mapaJ = {
      esquerda: J.LEFT_ALIGN, centro: J.CENTER_ALIGN, direita: J.RIGHT_ALIGN,
      justificado: J.LEFT_JUSTIFIED, justificadoCentro: J.CENTER_JUSTIFIED, justificadoDireita: J.RIGHT_JUSTIFIED,
      justificadoTudo: J.FULLY_JUSTIFIED, lombada: J.TO_BINDING_SIDE, contraLombada: J.AWAY_FROM_BINDING_SIDE
    };
    par.justification = mapaJ[cfg.alinhamentoTexto] || J.LEFT_ALIGN;
    par.hyphenation = cfg.hifenizar !== false;
    par.fillColor = amostra(doc, corDoTexto(doc, cfg));
    if (cfg.fonte && cfg.fonte.familia) {
      try {
        const nomeFonte = cfg.fonte.familia + "\t" + (cfg.fonte.estilo || "Regular");
        const f = app.fonts.itemByName(nomeFonte);
        if (existe(f)) par.appliedFont = f;
        else out.avisos.push("Tipo de letra não encontrado: " + nomeFonte);
      } catch (e) { out.avisos.push("Tipo de letra: " + e); }
    }
    const pend = Number(cfg.numero && cfg.numero.pendurado) || 0;
    // Parágrafos seguintes da mesma nota: mesmo aspeto, sem número
    const parCont = obterOuCriar(doc.paragraphStyles, NOMES.paragrafo + "_cont" + sufixo);
    parCont.basedOn = par;
    parCont.bulletsAndNumberingListType = id.ListType.NO_LIST;
    parCont.leftIndent = pend;
    parCont.firstLineIndent = 0;

    par.bulletsAndNumberingListType = id.ListType.NUMBERED_LIST;
    par.appliedNumberingList = lista;
    par.numberingFormat = id.NumberingStyle[cfg.numeracao.formato] || id.NumberingStyle.ARABIC;
    // Número pendurado: o texto da nota avança "pend" pt e o número fica à esquerda, com
    // uma tabulação (que o InDesign leva ao avanço). Sem pendurado, número e espaço fino.
    par.leftIndent = pend;
    par.firstLineIndent = -pend;
    par.numberingExpression = pend > 0 ? "^#^t" : "^#^>";
    par.numberingCharacterStyle = car;
    par.numberingContinue = true;
    par.ruleAbove = !!cfg.filete.ativo;
    if (cfg.filete.ativo) {
      par.ruleAboveLineWeight = cfg.filete.espessura;
      // O InDesign mede o desvio do filete a partir da LINHA DE BASE da primeira linha: com 3 a 4 pt
      // o filete cortava as letras. Soma-se a altura das letras (cerca de 0,75 do corpo) para que
      // "desvio" seja o espaço livre entre o filete e o topo do texto.
      par.ruleAboveOffset = Number(cfg.filete.desvio) + Number(cfg.tamanho) * 0.75;
      par.ruleAboveWidth = id.RuleWidth.COLUMN_WIDTH;
      par.ruleAboveColor = amostra(doc, cfg.filete.cor);
    }

    const obj = obterOuCriar(doc.objectStyles, NOMES.objeto + sufixoObj);
    obj.enableParagraphStyle = true;
    obj.appliedParagraphStyle = par;
    obj.enableFill = true;
    // Sem fundo, a sombra de uma caixa transparente cai no texto e não na área da nota.
    const comFundo = !!(cfg.fundo && cfg.fundo.ativo) || !!cfg.sombra.ativa;
    obj.fillColor = comFundo
      ? amostra(doc, (cfg.fundo && cfg.fundo.ativo) ? cfg.fundo.cor : "Paper")
      : doc.swatches.itemByName("None");
    // Saturação (tom da cor, 0 a 100) e opacidade só do preenchimento (não afeta o texto).
    const pintada = !!(cfg.fundo && cfg.fundo.ativo);
    try { obj.fillTint = pintada ? (cfg.fundo.saturacao === undefined ? 100 : cfg.fundo.saturacao) : 100; } catch (e) { out.avisos.push("Não consegui definir a saturação do fundo."); }
    try { obj.fillTransparencySettings.blendingSettings.opacity = pintada ? (cfg.fundo.opacidade === undefined ? 100 : cfg.fundo.opacidade) : 100; } catch (e) { out.avisos.push("Não consegui definir a opacidade do fundo."); }
    obj.enableStroke = true;
    const ct = cfg.contorno || {};
    if (ct.ativo) {
      obj.strokeWeight = Number(ct.espessura) || 0.5;
      obj.strokeColor = amostra(doc, ct.cor);
      try { obj.strokeAlignment = id.StrokeAlignment.INSIDE_ALIGNMENT; } catch (e) { /* fica ao centro do traço */ }
      // "Dashed (4 and 4)" escala com a espessura do traço (o "Dashed" simples tem traços fixos de 12 pt).
      const tipos = { solido: ["Solid", "$ID/Solid"], tracejado: ["Dashed (4 and 4)", "Dashed", "$ID/Dashed"], pontilhado: ["Dotted", "$ID/Dotted"] };
      let ok = false;
      for (const n of (tipos[ct.tipo] || tipos.solido)) {
        try { const st = doc.strokeStyles.itemByName(n); if (existe(st)) { obj.strokeType = st; ok = true; break; } } catch (e) { /* tenta o seguinte */ }
      }
      if (ok && ct.tipo !== "solido") { try { obj.strokeCornerAdjustment = id.StrokeCornerAdjustment.DASHES_AND_GAPS; } catch (e) { /* fica sem ajuste */ } }
      if (!ok && ct.tipo && ct.tipo !== "solido") out.avisos.push("Não encontrei o tipo de traço pedido para o contorno: usei contínuo.");
    } else {
      obj.strokeWeight = 0;
    }
    obj.enableTextFrameAutoSizingOptions = true;
    obj.textFramePreferences.autoSizingType = (cfg.altura === null || cfg.altura === undefined)
      ? id.AutoSizingTypeEnum.HEIGHT_ONLY : id.AutoSizingTypeEnum.OFF;
    obj.textFramePreferences.autoSizingReferencePoint = id.AutoSizingReferenceEnum.TOP_LEFT_POINT;
    obj.enableTextFrameGeneralOptions = true;
    obj.textFramePreferences.insetSpacing = [cfg.margemInterna, cfg.margemInterna, cfg.margemInterna, cfg.margemInterna];
    obj.enableAnchoredObjectOptions = true;
    const a = obj.anchoredObjectSettings;
    const p = posicaoParaAncora(cfg);
    for (const k of Object.keys(p)) a[k] = p[k];

    const d = obj.transparencySettings.dropShadowSettings;
    if (cfg.sombra.ativa) {
      d.mode = id.ShadowMode.DROP;
      d.opacity = cfg.sombra.opacidade;
      d.xOffset = cfg.sombra.x;
      d.yOffset = cfg.sombra.y;
      d.size = cfg.sombra.tamanho;
      d.effectColor = amostra(doc, cfg.sombra.cor);
    } else {
      d.mode = id.ShadowMode.NONE;
    }

    // Ênfases (itálico, negrito) que vêm das notas originais: ficam em estilos de caráter,
    // para acompanharem a família de letra escolhida para as notas.
    const enf = {};
    for (const [chave, nome, estilo] of [["ital", NOMES.italico, "Italic"], ["neg", NOMES.negrito, "Bold"], ["negItal", NOMES.negritoItalico, "Bold Italic"]]) {
      const cs = obterOuCriar(doc.characterStyles, nome);
      if (sufixo === "") { try { cs.fontStyle = estilo; } catch (e) { out.avisos.push("Estilo de letra '" + estilo + "' indisponível."); } }
      enf[chave] = cs;
    }

    let fmt = doc.crossReferenceFormats.itemByName(NOMES.formatoRef);
    if (!existe(fmt)) {
      fmt = doc.crossReferenceFormats.add({ name: NOMES.formatoRef });
      fmt.buildingBlocks.add(id.BuildingBlockTypes.PARAGRAPH_NUMBER_BUILDING_BLOCK);
    }
    fmt.appliedCharacterStyle = refCar;

    out.estilos = { car, refCar, lista, par, parCont, obj, fmt, enf };
    return out;
  });
}

// Estilos e definições efetivas para uma página (com cache por execução)
function estilosDaPagina(doc, cfgBase, pg, cache, avisos, marcas) {
  const { cfg, sufixo, sufixoObj } = cfgDaPagina(cfgBase, pg, marcas);
  if (!cache[sufixoObj]) {
    const r = aplicarEstilos(doc, cfg, sufixo, sufixoObj);
    avisos.push(...r.avisos);
    cache[sufixoObj] = { cfg, est: r.estilos };
  }
  return cache[sufixoObj];
}

// Alinhamento definido por uma regra automática para o texto de uma nota
function alinhamentoPorRegra(cfg, texto) {
  for (const r of (cfg.regras || [])) {
    if (r && r.comecaPor && texto.indexOf(r.comecaPor) === 0 && ALINHAMENTOS.indexOf(r.alinhamento) >= 0) return r.alinhamento;
  }
  return null;
}

// ---------- notas ----------

function caixasDeNotas(doc) {
  // doc.textFrames não inclui as caixas ancoradas; doc.allPageItems inclui.
  const r = [];
  const todos = doc.allPageItems;
  for (let i = 0; i < todos.length; i++) {
    const it = todos[i];
    let ok = false;
    try { ok = it.constructorName === "TextFrame" && it.label === NOMES.etiquetaCaixa; } catch (e) { ok = false; }
    if (ok) r.push(it);
  }
  return r;
}

// A forma não se guarda em estilos: aplica-se a cada caixa.
function aplicarForma(frame, cfg) {
  const C = id.ConvertShapeOptions;
  const mapa = {
    retangulo: C.CONVERT_TO_RECTANGLE,
    arredondado: C.CONVERT_TO_ROUNDED_RECTANGLE,
    biselado: C.CONVERT_TO_BEVELED_RECTANGLE,
    oval: C.CONVERT_TO_OVAL,
    triangulo: C.CONVERT_TO_TRIANGLE
  };
  const alvo = mapa[cfg.forma] || C.CONVERT_TO_RECTANGLE;
  frame.convertShape(C.CONVERT_TO_RECTANGLE); // parte sempre de um retângulo
  if (alvo !== C.CONVERT_TO_RECTANGLE) {
    if (cfg.forma === "arredondado" || cfg.forma === "biselado") {
      try { frame.topLeftCornerRadius = cfg.raioCantos; } catch (e) { /* ver testes */ }
    }
    frame.convertShape(alvo);
  }
}

// As notas na ordem do texto: história a história, de trás para a frente
// (para não deslocar os índices ao converter).
function todasAsNotas(doc) {
  const r = [];
  for (let i = 0; i < doc.stories.length; i++) {
    const st = doc.stories.item(i);
    const n = st.footnotes.length;
    for (let j = n - 1; j >= 0; j--) r.push(st.footnotes.item(j));
  }
  return r;
}

function paginaDaNotaDeRodape(fn) {
  try {
    const tfs = fn.storyOffset.parentTextFrames;
    if (tfs && tfs.length) return tfs[0].parentPage || null;
  } catch (e) { /* sem página */ }
  return null;
}

// Lê onde o texto da nota tem itálico ou negrito (formatação local vinda do Word ou do
// InDesign). Se a nota inteira está a negrito, trata-o como estilo de base, não ênfase.
function lerEnfases(story) {
  const r = [];
  const rs = story.textStyleRanges;
  for (let i = 0; i < rs.length; i++) {
    const x = rs.item(i);
    let fs = "";
    try { fs = String(x.fontStyle); } catch (e) { fs = ""; }
    const n = x.characters.length;
    if (!n) continue;
    r.push({ ini: x.characters.item(0).index, n, it: /italic|oblique/i.test(fs), ng: /bold/i.test(fs) });
  }
  if (r.length && r.every((a) => a.ng)) r.forEach((a) => { a.ng = false; });
  return r.filter((a) => a.it || a.ng);
}

function aplicarEnfases(story, enf, est) {
  for (const a of enf) {
    const cs = a.it && a.ng ? est.enf.negItal : a.it ? est.enf.ital : est.enf.neg;
    story.characters.itemByRange(a.ini, a.ini + a.n - 1).applyCharacterStyle(cs);
  }
}

// O primeiro parágrafo leva o número; os seguintes (nota com vários parágrafos) não.
function aplicarEstilosDeParagrafo(frame, est) {
  const ps = frame.paragraphs;
  ps.item(0).appliedParagraphStyle = est.par;
  for (let i = 1; i < ps.length; i++) ps.item(i).appliedParagraphStyle = est.parCont;
}

function converterUma(doc, fn, est, cfg) {
  const ip = fn.storyOffset;
  const frame = ip.textFrames.add();
  frame.label = NOMES.etiquetaCaixa;
  const gb = frame.geometricBounds;
  let larg = cfg.largura;
  if (larg === null || larg === undefined) {
    try {
      const pb = ip.parentTextFrames[0].geometricBounds;
      larg = pb[3] - pb[1];
    } catch (e) { larg = 110; }
  }
  const alt = (cfg.altura === null || cfg.altura === undefined) ? 20 : cfg.altura;
  frame.geometricBounds = [gb[0], gb[1], gb[0] + alt, gb[1] + larg];

  // mover o texto da nota, sem o marcador nem a tabulação inicial
  const n = fn.characters.length;
  if (n > 2) fn.characters.itemByRange(2, n - 1).move(id.LocationOptions.AT_BEGINNING, frame.insertionPoints.item(0));
  // Tirar do início da nota o que sobra da nota original (espaços, tabulações e o
  // espaço de largura zero U+FEFF que o InDesign deixa em notas importadas).
  try {
    for (let i = 0; i < 6 && frame.characters.length > 0; i++) {
      const c = String(frame.characters.item(0).contents);
      if (c === "﻿" || c === " " || c === "\t" || c === " ") frame.characters.item(0).remove(); else break;
    }
  } catch (e) { /* o início fica como está */ }

  // ler as ênfases antes de aplicar os estilos (que limpam a formatação local)
  let enf = [];
  try { enf = lerEnfases(frame.parentStory); } catch (e) { enf = []; }
  try {
    frame.appliedObjectStyle = est.obj;
    aplicarEstilosDeParagrafo(frame, est);
    if (enf.length) aplicarEnfases(frame.parentStory, enf, est);
  } catch (e) {
    // ainda não se mexeu na nota: desfaz a caixa e deixa a nota como estava
    try { frame.remove(); } catch (e2) { /* nada */ }
    throw e;
  }
  fn.remove();
  if (cfg.forma && cfg.forma !== "retangulo") { try { aplicarForma(frame, cfg); } catch (e) { /* a forma volta a tentar-se ao atualizar */ } }
  return frame;
}

function ligarReferencia(doc, frame, est) {
  // O número no texto fica logo a seguir ao carácter de ancoragem.
  const ch = frame.parent;
  const story = ch.parentStory;
  const idx = ch.insertionPoints.item(0).index;
  const dest = doc.paragraphDestinations.add(frame.paragraphs.item(0));
  const src = doc.crossReferenceSources.add(story.insertionPoints.item(idx + 1), est.fmt);
  doc.hyperlinks.add(src, dest);
  try { src.appliedCharacterStyle = est.refCar; } catch (e) { /* o formato já tem o estilo */ }
  return src;
}

function converter(doc, cfgParcial) {
  const cfgGuardada = fundir(lerConfig(doc), cfgParcial || {});
  const cfg = cfgEfetivo(doc, cfgGuardada);
  return comDesfazer(PASSOS.converter, () => emPontos(doc, () => {
    const res = { convertidas: 0, avisos: [], erros: [] };
    const cache = {};
    // os estilos base existem sempre (o estilo do número e a lista são partilhados)
    const baseEst = aplicarEstilos(doc, cfg, "");
    cache[""] = { cfg, est: baseEst.estilos };
    res.avisos.push(...baseEst.avisos);
    gravarConfig(doc, cfgGuardada);
    let vazias = 0, foraDePagina = 0;
    for (const fn of todasAsNotas(doc)) {
      try {
        const pg = paginaDaNotaDeRodape(fn);
        const texto = String(fn.contents).replace(/^[\u0004\s]+/, "");
        // O InDesign não cria caixas ancoradas em texto sem página (texto em excesso)
        // nem consegue numerar uma caixa sem texto: ficam como notas de rodapé.
        if (!pg) { foraDePagina++; continue; }
        if (texto.length === 0) { vazias++; continue; }
        const { cfg: ef, est } = estilosDaPagina(doc, cfg, pg, cache, res.avisos, alinhamentoPorRegra(cfg, texto));
        const frame = converterUma(doc, fn, est, ef);
        ligarReferencia(doc, frame, est);
        res.convertidas++;
      } catch (e) {
        res.erros.push(String(e));
      }
    }
    if (foraDePagina) res.avisos.push(foraDePagina + " nota(s) não foram convertidas porque estão em texto em excesso ou fora de uma página. Continuam como notas de rodapé.");
    if (vazias) res.avisos.push(vazias + " nota(s) vazia(s) não foram convertidas. Continuam como notas de rodapé.");
    res.naoConvertidas = foraDePagina + vazias;
    reaplicarTudo(doc, cfg, res.avisos);
    res.avisos = Array.from(new Set(res.avisos));
    return res;
  }));
}

// ---------- renumerar e empilhar ----------

// A página da nota é a da caixa de texto onde está a âncora. frame.parentPage
// devolve null quando a caixa sai da página, por isso não serve para agrupar.
function paginaDaNota(frame) {
  try {
    const tfs = frame.parent.parentTextFrames;
    if (tfs && tfs.length) return tfs[0].parentPage || null;
  } catch (e) { /* tenta o método direto */ }
  try { return frame.parentPage || null; } catch (e) { return null; }
}

// Move a caixa na vertical (delta > 0 = para baixo). Se o InDesign mover em sentido
// contrário ao pretendido, corrige-se (medido pelo movimento real).
function moverVertical(frame, delta) {
  const a = frame.anchoredObjectSettings;
  const antes = frame.geometricBounds[0];
  a.anchorYoffset = a.anchorYoffset + delta;
  const feito = frame.geometricBounds[0] - antes;
  if (Math.abs(feito + delta) < Math.abs(feito - delta)) {
    a.anchorYoffset = a.anchorYoffset - 2 * delta;
  }
}

// Move a caixa na horizontal (delta > 0 = para a direita), corrigindo o sentido do desvio se for preciso.
function moverHorizontal(frame, delta) {
  const a = frame.anchoredObjectSettings;
  const antes = frame.geometricBounds[1];
  a.anchorXoffset = a.anchorXoffset + delta;
  const feito = frame.geometricBounds[1] - antes;
  if (Math.abs(feito + delta) < Math.abs(feito - delta)) a.anchorXoffset = a.anchorXoffset - 2 * delta;
}

// Notas rodadas a 90 ou -90: a primeira linha de cada nota fica numa linha comum, seja qual for a
// espessura (número de linhas). A nota mais grossa decide onde fica essa linha, para que a distância
// ao texto se respeite; as mais finas afastam-se do texto. Com +90 a primeira linha fica à esquerda
// da caixa; com -90, à direita.
function alinharPrimeiraLinha(notas) {
  const ang = (f) => { const a = Number(f.rotationAngle) || 0; return ((a + 180) % 360 + 360) % 360 - 180; };
  const rod = notas.filter((f) => !lerMarcas(f).fixa && Math.abs(Math.abs(ang(f)) - 90) < 1);
  for (const sinal of [1, -1]) {
    const gr = rod.filter((f) => (ang(f) > 0 ? 1 : -1) === sinal);
    if (gr.length < 2) continue;
    const borda = (f) => { const g = f.geometricBounds; return sinal > 0 ? g[1] : g[3]; };
    const esp = (f) => { const g = f.geometricBounds; return g[3] - g[1]; };
    const grossa = gr.reduce((m, f) => (esp(f) > esp(m) + 0.01 ? f : m), gr[0]);
    const alvo = borda(grossa);
    for (const f of gr) { const d = alvo - borda(f); if (Math.abs(d) > 0.05) moverHorizontal(f, d); }
  }
}

function chaveReinicio(frame, modo) {
  const pg = paginaDaNota(frame);
  if (!pg) return "?";
  if (modo === "pagina") return "p" + pg.documentOffset;
  if (modo === "spread") return "s" + pg.parent.index;
  if (modo === "seccao") { try { return "x" + pg.appliedSection.index; } catch (e) { return "x0"; } }
  return "doc";
}

function ordenar(frames) {
  // ordem do documento: página e depois posição da âncora no texto
  const v = frames.map((f) => {
    let pg = 0, idx = 0, sid = 0;
    try { const p = paginaDaNota(f); pg = p ? p.documentOffset : 99999; } catch (e) { pg = 99999; }
    try { idx = f.parent.insertionPoints.item(0).index; sid = f.parent.parentStory.id; } catch (e) { /* nada */ }
    return { f, pg, sid, idx };
  });
  v.sort((a, b) => a.pg - b.pg || a.sid - b.sid || a.idx - b.idx);
  return v.map((x) => x.f);
}

function renumerarEmpilhar(doc, cfgBase) {
  const cfg = cfgBase || lerConfig(doc);
  const res = { avisos: [], notas: 0, excessos: {} };
  const frames = ordenar(caixasDeNotas(doc));
  res.notas = frames.length;

  // 1) numeração (global)
  let chaveAnterior = null;
  let contador = 0;
  for (const f of frames) {
    seguro(res.avisos, "numeração", () => {
      const p = f.paragraphs.item(0);
      const k = chaveReinicio(f, cfg.numeracao.reinicio);
      if (cfg.numeracao.reinicio === "documento") {
        if (contador === 0) { p.numberingContinue = false; p.numberingStartAt = Number(cfg.numeracao.inicio) || 1; }
        else p.numberingContinue = true;
        contador++;
      } else if (k !== chaveAnterior) {
        p.numberingContinue = false;
        p.numberingStartAt = 1;
        chaveAnterior = k;
      } else {
        p.numberingContinue = true;
      }
    });
  }

  // 2) empilhar, por página e por margem física, com as definições efetivas dessa página.
  // Notas da mesma página mas de margens diferentes não se empilham umas com as outras.
  let espelhado = true;
  try { espelhado = doc.documentPreferences.facingPages; } catch (e) { espelhado = true; }
  const grupos = {};
  for (const f of frames) {
    const pg = paginaDaNota(f);
    if (!pg) { res.avisos.push("Uma nota está numa caixa de texto fora de qualquer página (texto em excesso?)."); continue; }
    const m = lerMarcas(f);
    const lado = ladoFisico(m.lado || cfgDaPagina(cfg, pg).cfg.posicao, pg, espelhado);
    const k = pg.documentOffset + "|" + lado;
    (grupos[k] = grupos[k] || { pg, lado, lista: [] }).lista.push(f);
  }
  for (const k of Object.keys(grupos)) {
    const { pg, lado, lista } = grupos[k];
    const ef = Object.assign({}, cfgDaPagina(cfg, pg).cfg, { posicao: lado });
    // O filete por cima de cada nota fica fora da caixa (à distância "desvio"): o espaço entre
    // notas nunca é menor do que isso, para o filete não tocar na nota de cima.
    const gap = Math.max(Number(ef.espacoEntreNotas) || 0,
      ef.filete && ef.filete.ativo ? Number(ef.filete.desvio) + Number(ef.filete.espessura) + 2 : 0);

    // Empilha uma pilha de caixas. Para baixo: da mais alta para a mais baixa. Para cima:
    // a última nota fica junto ao limite e as anteriores acima dela (ordem de leitura).
    const empilhar = (caixasTodas, parabaixo, inverter) => {
      const caixas = caixasTodas.filter((f) => seguro(res.avisos, "leitura da posição", () => { f.geometricBounds; return true; }));
      const lido = caixas.map((f) => ({ f, b: f.geometricBounds.slice(), ordem: frames.indexOf(f), fixa: lerMarcas(f).fixa }));
      lido.sort((a, b) => (parabaixo ? (a.b[0] - b.b[0]) || (a.ordem - b.ordem) : (inverter ? a.ordem - b.ordem : b.ordem - a.ordem)));
      let cursor = null;
      let limite = null; // lado da pilha virado para o centro da página
      for (const it of lido) {
        const f = it.f;
        let b = f.geometricBounds;
        if (it.fixa) {
          // posição escolhida à mão: não se move; as outras notas contornam-na
          const lim = parabaixo ? b[2] : b[0];
          cursor = cursor === null ? lim : (parabaixo ? Math.max(cursor, lim) : Math.min(cursor, lim));
          limite = cursor;
          continue;
        }
        if (cursor !== null) {
          const falta = parabaixo ? (cursor + gap) - b[0] : b[2] - (cursor - gap);
          if (falta > 0.01) {
            seguro(res.avisos, "empilhar", () => moverVertical(f, parabaixo ? falta : -falta));
            b = f.geometricBounds;
          }
        }
        cursor = parabaixo ? b[2] : b[0];
        limite = cursor;
        // quanto passa da página, na vertical e na horizontal
        try {
          const pb = pg.bounds;
          const g = f.geometricBounds;
          excVertical = Math.max(excVertical, pb[0] - g[0], g[2] - pb[2]);
          excHorizontal = Math.max(excHorizontal, pb[1] - g[1], g[3] - pb[3]);
        } catch (e) { /* sem aviso */ }
      }
      return limite;
    };
    let excVertical = 0, excHorizontal = 0;

    if (ef.posicao === "cima") empilhar(lista, false);
    else if (ef.posicao === "baixo") empilhar(lista, true);
    else if (Number(ef.colunas) === 2 && (ef.posicao === "esquerda" || ef.posicao === "direita")) {
      // Duas colunas: a primeira enche (altura da caixa de texto) e só então começa a segunda.
      seguro(res.avisos, "duas colunas", () => {
        const livres = lista.filter((f) => !lerMarcas(f).fixa).sort((a, b) => frames.indexOf(a) - frames.indexOf(b));
        if (!livres.length) return;
        const tb = livres[0].parent.parentTextFrames[0].geometricBounds;
        const altura = tb[2] - tb[0];
        const baixo = ef.ordemNotas === "baixo";
        const cols = [[], []];
        let usado = 0, c = 0;
        for (const f of livres) {
          const g = f.geometricBounds; const h = g[2] - g[0];
          if (c === 0 && cols[0].length && usado + gap + h > altura + 0.01) { c = 1; usado = 0; }
          usado = cols[c].length ? usado + gap + h : h;
          cols[c].push(f);
        }
        // horizontal: com duas colunas, a de fora afasta-se da de dentro (largura da de dentro + espaço)
        const foraPrimeiro = ef.ordemColunas !== "dentroFora";
        const iDentro = cols[1].length ? (foraPrimeiro ? 1 : 0) : 0;
        const iFora = 1 - iDentro;
        const larg = (fs) => fs.reduce((m, f) => { const g = f.geometricBounds; return Math.max(m, g[3] - g[1]); }, 0);
        const extra = cols[iFora].length ? larg(cols[iDentro]) + gap : 0;
        const baseX = (f) => { try { return f.appliedObjectStyle.anchoredObjectSettings.anchorXoffset; } catch (e) { return f.anchoredObjectSettings.anchorXoffset; } };
        for (const f of cols[iDentro]) f.anchoredObjectSettings.anchorXoffset = baseX(f);
        for (const f of cols[iFora]) f.anchoredObjectSettings.anchorXoffset = baseX(f) + extra;
        // o InDesign pode medir o desvio em sentido contrário: confirma-se que a de fora ficou mais longe do texto
        if (cols[iFora].length && cols[iDentro].length) {
          const dist = (f) => { const g = f.geometricBounds; return ef.posicao === "esquerda" ? tb[1] - g[3] : g[1] - tb[3]; };
          if (dist(cols[iFora][0]) < dist(cols[iDentro][0]) + extra / 2) for (const f of cols[iFora]) f.anchoredObjectSettings.anchorXoffset = baseX(f) - extra;
        }
        // vertical: cada coluna empilha-se à parte, a partir do topo (ou da base)
        for (const col of cols) {
          if (!col.length) continue;
          empilhar(col, !baixo, baixo);
          alinharPrimeiraLinha(col);
          const necessario = col.reduce((s, f) => { const g = f.geometricBounds; return s + (g[2] - g[0]); }, 0) + gap * (col.length - 1);
          excVertical = Math.max(excVertical, necessario - altura);
        }
      });
    } else {
      // Laterais: cada nota pode ter o seu alinhamento. As do topo (início ou palavra)
      // empilham-se para baixo; as da base (fim) empilham-se para cima. Podem coexistir.
      const daBase = lista.filter((f) => (lerAlinhamentoNota(f) || ef.alinhamento) === "fim");
      const doTopo = lista.filter((f) => (lerAlinhamentoNota(f) || ef.alinhamento) !== "fim");
      const fundoTopo = doTopo.length ? empilhar(doTopo, true) : null;
      const topoBase = daBase.length ? empilhar(daBase, false, ef.ordemNotas === "baixo") : null;
      if (fundoTopo !== null && topoBase !== null && fundoTopo + gap > topoBase + 0.5) {
        res.avisos.push("Página " + pg.name + ": as notas do topo e as da base chocam. Alargue a caixa das notas (menos linhas) ou reduza a letra.");
      }
    }
    if ((ef.posicao === "esquerda" || ef.posicao === "direita") && Number(ef.colunas) !== 2) {
      seguro(res.avisos, "alinhar a primeira linha", () => alinharPrimeiraLinha(lista));
    }
    // As notas laterais ficam presas dentro da caixa de texto: quando não cabem, em vez de
    // saírem da página, sobrepõem-se. Mede-se a altura que falta e a maior sobreposição.
    if ((ef.posicao === "esquerda" || ef.posicao === "direita") && Number(ef.colunas) !== 2) {
      seguro(res.avisos, "medir o espaço das notas", () => {
        const livres = lista.filter((f) => !lerMarcas(f).fixa);
        if (!livres.length) return;
        const tb = livres[0].parent.parentTextFrames[0].geometricBounds;
        const caixas = livres.map((f) => f.geometricBounds).sort((a, b) => a[0] - b[0]);
        const necessario = caixas.reduce((s, g) => s + (g[2] - g[0]), 0) + gap * Math.max(0, caixas.length - 1);
        excVertical = Math.max(excVertical, necessario - (tb[2] - tb[0]));
        for (let i = 1; i < caixas.length; i++) excVertical = Math.max(excVertical, caixas[i - 1][2] - caixas[i][0]);
      });
    }
    // guardar o excesso desta página (usado pelo "Alargar para caber")
    const anterior = res.excessos[pg.documentOffset] || { vertical: 0, horizontal: 0 };
    res.excessos[pg.documentOffset] = { nome: pg.name, vertical: Math.max(anterior.vertical, excVertical), horizontal: Math.max(anterior.horizontal, excHorizontal) };
    // Aviso com o que falta e o que ajuda: uma caixa mais larga tem menos linhas e é mais baixa.
    if (excVertical > 0.5) {
      res.avisos.push("Página " + pg.name + ": as notas passam " + Math.round(excVertical) + " pt para lá do limite da página. Alargue a caixa das notas (menos linhas), em Exceções por página, ou reduza a letra.");
    }
    if (excHorizontal > 0.5) {
      res.avisos.push("Página " + pg.name + ": as notas saem " + Math.round(excHorizontal) + " pt para o lado da página. Reduza a largura ou a distância ao texto.");
    }
  }

  try { doc.crossReferenceSources.everyItem().update(); } catch (e) { res.avisos.push("Referências não atualizadas: " + e); }
  res.avisos = Array.from(new Set(res.avisos));
  return res;
}

// Aplica a cada caixa as definições da página onde está agora, renumera e empilha.
// As caixas ocupam espaço no texto, por isso o texto pode refluir e mudar notas de
// página: repete-se (no máximo 4 vezes) até as páginas deixarem de mudar.
// Definições de ancoragem que formam a posição de uma nota
const CAMPOS_ANCORA = ["anchoredPosition", "spineRelative", "pinPosition", "lockPosition", "horizontalReferencePoint",
  "horizontalAlignment", "verticalReferencePoint", "verticalAlignment", "anchorPoint", "anchorXoffset", "anchorYoffset"];

function paginasDasCaixas(doc) {
  return caixasDeNotas(doc).map((f) => { const p = paginaDaNota(f); return p ? p.documentOffset : -1; }).join(",");
}

// Alinha a primeira linha da nota pela linha de base da linha onde está a chamada. Mede-se a
// diferença real (a letra, o filete e a margem interna mudam o resultado) e corrige-se com um
// desvio local, que o estilo de objeto volta a limpar em cada passagem.
function alinharLinhaBase(f, ef, marcas) {
  // Com a grelha de linha de base ligada, a nota já fica presa à grelha do texto: não se mexe.
  if (ef.linhaBase === false || ef.alinharNotasGrelha || marcas.fixa || Number(ef.rotacao)) return;
  if (ef.alinhamento !== "referencia") return;
  if (ef.posicao === "cima" || ef.posicao === "baixo") return;
  const ref = f.parent.baseline;
  const nota = f.paragraphs.item(0).lines.item(0).baseline;
  if (typeof ref !== "number" || typeof nota !== "number") return;
  const delta = nota - ref;
  if (Math.abs(delta) > 0.05 && Math.abs(delta) < 200) moverVertical(f, -delta);
}

function reaplicarTudo(doc, cfg, avisos) {
  let espelhadoDoc = true;
  try { espelhadoDoc = doc.documentPreferences.facingPages; } catch (e) { espelhadoDoc = true; }
  let anterior = paginasDasCaixas(doc); // se as páginas não mudarem, basta uma passagem
  let rn = { avisos: [], notas: 0 };
  for (let volta = 0; volta < 4; volta++) {
    const cache = {};
    const baseEst = aplicarEstilos(doc, cfg, "");
    cache[""] = { cfg, est: baseEst.estilos };
    avisos.push(...baseEst.avisos);
    for (const f of caixasDeNotas(doc)) {
      const pg = paginaDaNota(f);
      let ef = null, est = null;
      const marcas = lerMarcas(f);
      seguro(avisos, "estilos da página", () => {
        const r = estilosDaPagina(doc, cfg, pg, cache, avisos, marcas);
        ef = r.cfg; est = r.est;
      });
      if (!ef) continue;
      // Uma nota fixa guarda a posição escolhida à mão: lê-se antes de limpar os desvios
      // locais e repõe-se depois.
      let fixa = null;
      if (marcas.fixa) seguro(avisos, "ler a posição fixa", () => { const a = f.anchoredObjectSettings; fixa = {}; for (const c of CAMPOS_ANCORA) fixa[c] = a[c]; });
      // limpar os desvios locais (do empilhamento) para que o estilo volte a mandar
      seguro(avisos, "aplicar estilo de objeto", () => f.applyObjectStyle(est.obj, true));
      if (fixa) seguro(avisos, "repor a posição fixa", () => { const a = f.anchoredObjectSettings; for (const c of CAMPOS_ANCORA) a[c] = fixa[c]; });
      seguro(avisos, "aplicar estilo de parágrafo", () => aplicarEstilosDeParagrafo(f, est));
      // a rotação desfaz-se antes de mexer na área e na forma, e volta a aplicar-se no fim
      seguro(avisos, "repor a rotação", () => { if (Number(f.rotationAngle) !== 0) f.rotationAngle = 0; });
      // a área e a forma são por caixa
      seguro(avisos, "área da caixa", () => {
        let larg = ef.largura;
        if (larg === null || larg === undefined) {
          try { const pb = f.parent.parentTextFrames[0].geometricBounds; larg = pb[3] - pb[1]; } catch (e) { larg = 110; }
        }
        const b = f.geometricBounds;
        const alt = (ef.altura === null || ef.altura === undefined) ? (b[2] - b[0]) : ef.altura;
        f.geometricBounds = [b[0], b[1], b[0] + alt, b[1] + larg];
      });
      seguro(avisos, "forma da caixa", () => aplicarForma(f, ef));
      seguro(avisos, "alinhar à linha de base", () => alinharLinhaBase(f, ef, marcas));
      seguro(avisos, "rodar a caixa", () => {
        let ang = Number(ef.rotacao) || 0;
        if (!ang) return;
        if (ef.rotacaoEspelhada) {
          const lado = ladoFisico(marcas.lado || ef.posicao, pg, espelhadoDoc);
          if (lado === "direita") ang = -ang;
        }
        if (ef.posicao === "cima" || ef.posicao === "baixo") { avisos.push("A rotação só se aplica a notas laterais (esquerda, direita, exterior, interior)."); return; }
        f.rotationAngle = ang;
      });
    }
    rn = renumerarEmpilhar(doc, cfg);
    const fotografia = paginasDasCaixas(doc);
    if (fotografia === anterior) break;
    anterior = fotografia;
  }
  avisos.push(...rn.avisos);
  const mini = Number(cfg.tamanhoMinimo);
  if (mini > 0 && Number(cfg.tamanho) < mini) avisos.push("A letra das notas (" + cfg.tamanho + " pt) está abaixo do mínimo definido (" + mini + " pt).");
  return rn;
}

function atualizar(doc, cfgParcial) {
  const cfgGuardada = fundir(lerConfig(doc), cfgParcial || {});
  const cfg = cfgEfetivo(doc, cfgGuardada);
  return comDesfazer(PASSOS.atualizar, () => emPontos(doc, () => {
    const avisos = [];
    gravarConfig(doc, cfgGuardada);
    const rn = reaplicarTudo(doc, cfg, avisos);
    return { avisos: Array.from(new Set(avisos)), notas: rn.notas };
  }));
}

// Muda notas concretas. mudancas pode ter:
//   alinhamento: "inicio" | "fim" | "referencia" | null (null volta ao da página)
//   lado: "exterior" | "interior" | "esquerda" | "direita" | "cima" | "baixo" | null
//   fixa: true (fixa a posição em que a nota está, por exemplo depois de a arrastar) |
//         false (solta-a e volta à posição automática)
// Mudar o alinhamento ou a margem solta a nota. Um só passo de desfazer.
function definirNota(doc, frames, mudancas, cfgParcial, nomePasso) {
  const cfgGuardada = fundir(lerConfig(doc), cfgParcial || {});
  const cfg = cfgEfetivo(doc, cfgGuardada);
  return comDesfazer(nomePasso || PASSOS.editarNota, () => emPontos(doc, () => {
    const avisos = [];
    gravarConfig(doc, cfgGuardada);
    const m = mudancas || {};
    if (m.alinhamento && ALINHAMENTOS.indexOf(m.alinhamento) < 0) throw new Error("Alinhamento desconhecido: " + m.alinhamento);
    if (m.lado && LADOS.indexOf(m.lado) < 0) throw new Error("Margem desconhecida: " + m.lado);
    const cache = {};
    const baseEst = aplicarEstilos(doc, cfg, "");
    cache[""] = { cfg, est: baseEst.estilos };
    avisos.push(...baseEst.avisos);
    const lista = Array.isArray(frames) ? frames : [frames];
    for (const f of lista) {
      const novo = lerMarcas(f);
      let manterPosicao = false;
      if ("alinhamento" in m) { novo.alin = m.alinhamento || null; novo.fixa = false; }
      if ("lado" in m) { novo.lado = m.lado || null; novo.fixa = false; }
      if ("fixa" in m) { novo.fixa = !!m.fixa; manterPosicao = !!m.fixa; }
      const { est } = estilosDaPagina(doc, cfg, paginaDaNota(f), cache, avisos, novo);
      // fixar: mantém os desvios locais (a posição em que a nota está); o resto limpa-os
      f.applyObjectStyle(est.obj, !manterPosicao);
    }
    const rn = reaplicarTudo(doc, cfg, avisos);
    return { avisos: Array.from(new Set(avisos)), notas: rn.notas };
  }));
}

// Alarga a caixa das notas, página a página, só onde as notas passam do fundo da página.
// Para cada uma experimenta larguras maiores (até onde há margem) e fica com a menor que
// faz caber, guardando-a como exceção dessa página. Um só passo de desfazer.
// Não mexe nas páginas onde as notas já cabem.
function alargarParaCaber(doc, cfgParcial) {
  const cfgGuardada = fundir(lerConfig(doc), cfgParcial || {});
  const cfg = cfgEfetivo(doc, cfgGuardada);
  return comDesfazer(PASSOS.alargar, () => emPontos(doc, () => {
    const res = { alargadas: [], semSolucao: [], jaCabem: 0, avisos: [] };
    const baseEst = aplicarEstilos(doc, cfg, "");
    res.avisos.push(...baseEst.avisos);
    gravarConfig(doc, cfgGuardada);
    let espelhado = true;
    try { espelhado = doc.documentPreferences.facingPages; } catch (e) { espelhado = true; }
    const novasPaginas = JSON.parse(JSON.stringify(cfgGuardada.paginas || {}));

    const rn = renumerarEmpilhar(doc, cfg);
    const porPagina = {};
    for (const f of ordenar(caixasDeNotas(doc))) {
      const pg = paginaDaNota(f);
      if (!pg) continue;
      (porPagina[pg.documentOffset] = porPagina[pg.documentOffset] || { pg, lista: [] }).lista.push(f);
    }

    for (const k of Object.keys(porPagina)) {
      const { pg, lista } = porPagina[k];
      const exc = rn.excessos[pg.documentOffset];
      if (!exc || exc.vertical <= 0.5) { res.jaCabem++; continue; }
      const efPg = cfgDaPagina(cfg, pg).cfg;
      if (efPg.altura !== null && efPg.altura !== undefined) { res.semSolucao.push({ pagina: pg.name, motivo: "A altura das caixas está fixa: alargar não a reduz." }); continue; }
      const ladoDe = (f) => ladoFisico(lerMarcas(f).lado || efPg.posicao, pg, espelhado);
      if (Number(efPg.colunas) === 2) { res.semSolucao.push({ pagina: pg.name, motivo: "Com duas colunas, ajuste a largura à mão." }); continue; }
      if (Number(efPg.rotacao)) { res.semSolucao.push({ pagina: pg.name, motivo: "Com notas rodadas, ajuste o comprimento em Largura." }); continue; }
      const laterais = lista.filter((f) => ladoDe(f) === "esquerda" || ladoDe(f) === "direita");
      if (!laterais.length) { res.semSolucao.push({ pagina: pg.name, motivo: "Em cima ou em baixo, a largura é a da caixa de texto." }); continue; }

      // largura máxima que cabe na margem desta página
      let wMax = Infinity;
      for (const f of laterais) {
        const tb = f.parent.parentTextFrames[0].geometricBounds;
        const pb = pg.bounds;
        const dist = Number(efPg.distancia) + Number(efPg.desvioX || 0);
        const livre = ladoDe(f) === "direita" ? pb[3] - (tb[3] + dist) - 4 : (tb[1] - dist) - pb[1] - 4;
        wMax = Math.min(wMax, livre);
      }
      const g0 = laterais[0].geometricBounds;
      const wAtual = g0[3] - g0[1];
      if (!(wMax > wAtual + 1)) { res.semSolucao.push({ pagina: pg.name, motivo: "Não há mais margem para alargar.", max: wMax, excesso: exc.vertical }); continue; }

      // experimenta uma largura: aplica-a às notas da página, reempilha e vê se cabe
      const testar = (w) => {
        for (const f of laterais) {
          const g = f.geometricBounds;
          f.geometricBounds = [g[0], g[1], g[2], g[1] + w];
          if (!lerMarcas(f).fixa) {
            try { f.anchoredObjectSettings.anchorYoffset = f.appliedObjectStyle.anchoredObjectSettings.anchorYoffset; } catch (e) { /* mantém */ }
          }
        }
        const r2 = renumerarEmpilhar(doc, cfg);
        const e2 = r2.excessos[pg.documentOffset];
        return { cabe: !e2 || e2.vertical <= 0.5, excesso: e2 ? e2.vertical : 0 };
      };
      const maximo = testar(wMax);
      if (!maximo.cabe) {
        testar(wAtual);
        res.semSolucao.push({ pagina: pg.name, motivo: "Nem com a largura máxima da margem cabem.", max: wMax, excesso: maximo.excesso });
        continue;
      }
      let lo = wAtual, hi = wMax;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        if (testar(mid).cabe) hi = mid; else lo = mid;
      }
      const w = Math.min(Math.ceil(hi), Math.floor(wMax));
      const chave = String(pg.documentOffset + 1);
      novasPaginas[chave] = Object.assign({}, novasPaginas[chave] || {}, { largura: w });
      res.alargadas.push({ pagina: pg.name, numero: pg.documentOffset + 1, largura: w, antes: wAtual });
    }

    cfgGuardada.paginas = novasPaginas;
    gravarConfig(doc, cfgGuardada);
    const rf = reaplicarTudo(doc, cfgEfetivo(doc, cfgGuardada), res.avisos);
    res.avisos = Array.from(new Set(res.avisos));
    res.notas = rf.notas;
    return res;
  }));
}

// Muda o alinhamento de notas concretas (compatibilidade): "inicio" (topo), "fim" (base),
// "referencia" (junto à palavra) ou null para voltar ao alinhamento da página.
function definirAlinhamentoNota(doc, frames, valor, cfgParcial) {
  return definirNota(doc, frames, { alinhamento: valor }, cfgParcial, PASSOS.alinhar);
}

// ---------- reverter ----------

function ligacoesDaCaixa(doc, frame) {
  const sid = frame.parentStory.id;
  const r = [];
  for (let i = 0; i < doc.hyperlinks.length; i++) {
    const hl = doc.hyperlinks.item(i);
    try {
      const d = hl.destination;
      if (d.constructorName === "ParagraphDestination" && d.destinationText.parentStory.id === sid) r.push(hl);
    } catch (e) { /* ligação de outro tipo */ }
  }
  return r;
}

function reverter(doc) {
  return comDesfazer(PASSOS.reverter, () => emPontos(doc, () => {
    const res = { revertidas: 0, avisos: [], erros: [] };
    const frames = ordenar(caixasDeNotas(doc)).reverse();
    for (const frame of frames) {
      try {
        const ch = frame.parent;
        const story = ch.parentStory;
        const idx = ch.insertionPoints.item(0).index;
        for (const hl of ligacoesDaCaixa(doc, frame)) {
          const src = hl.source;
          const dst = hl.destination;
          try { src.sourceText.remove(); } catch (e) { /* ignora */ }
          try { hl.remove(); } catch (e) { /* ignora */ }
          try { src.remove(); } catch (e) { /* ignora */ }
          try { dst.remove(); } catch (e) { /* ignora */ }
        }
        const fn = story.insertionPoints.item(idx).footnotes.add();
        const txt = frame.parentStory.texts.item(0);
        txt.move(id.LocationOptions.AFTER, fn.insertionPoints.item(-1));
        // devolver o estilo de nota de rodapé do documento (sem numeração própria)
        try {
          const estiloNota = doc.footnoteOptions.footnoteTextStyle;
          for (let i = 0; i < fn.paragraphs.length; i++) fn.paragraphs.item(i).appliedParagraphStyle = estiloNota;
        } catch (e) { res.avisos.push("Não foi possível repor o estilo de nota de rodapé: " + e); }
        frame.remove();
        res.revertidas++;
      } catch (e) {
        res.erros.push(String(e));
      }
    }
    return res;
  }));
}

// ---------- desfazer ----------

// Desfaz o último passo do painel. Se o último passo do documento não foi do painel
// (por exemplo, o utilizador editou o texto depois), não desfaz nada e avisa.
function desfazer(doc) {
  const nome = doc.undoName;
  const nossos = Object.keys(PASSOS).map((k) => PASSOS[k]);
  if (nossos.some((n) => nome === n || String(nome).indexOf(n) >= 0)) {
    doc.undo();
    return { desfeito: nome, aviso: null };
  }
  return { desfeito: null, aviso: "O último passo no documento não foi do painel (" + nome + "). Use Editar > Desfazer." };
}

// Desfaz vários passos do painel seguidos (máximo 50). Pára no primeiro passo que não
// for do painel, para nunca desfazer edições da utilizadora.
function desfazerVarios(doc, quantos, teto) {
  const lim = Math.max(1, Math.min(teto || 50, Math.floor(Number(quantos)) || 1));
  const desfeitos = [];
  let parou = null;
  for (let i = 0; i < lim; i++) {
    const r = desfazer(doc);
    if (!r.desfeito) { parou = r.aviso; break; }
    desfeitos.push(r.desfeito);
  }
  return { desfeitos, parou };
}

// ---------- verificação para impressão ----------

// Só lê: não muda nada no documento. Devolve { itens: [{ nivel, texto }], erros, avisos }.
// nivel: "erro" (corrigir antes de enviar), "aviso" (rever), "info" (nota) ou "ok".
// opcoes (pt): seguranca (distância mínima ao corte), minTexto, minFilete.
function verificarImpressao(doc, opcoes) {
  const op = Object.assign({ seguranca: 14.17, minTexto: 6, minFilete: 0.25 }, opcoes || {});
  const itens = [];
  const add = (nivel, texto) => itens.push({ nivel, texto });
  const mm = (pt) => String(Math.round(pt / 72 * 25.4 * 10) / 10).replace(".", ",");
  const pt1 = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
  const pt2 = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
  return emPontos(doc, () => {
    const cfg = lerConfig(doc);
    const frames = ordenar(caixasDeNotas(doc));
    let rodape = 0;
    try { rodape = doc.stories.everyItem().footnotes.length; } catch (e) { rodape = 0; }
    if (!frames.length) {
      add("info", "Não há notas marginais para verificar." + (rodape ? " Há " + rodape + " nota(s) de rodapé normais (o InDesign trata-as na verificação de pré-impressão)." : ""));
      return { itens, erros: 0, avisos: 0 };
    }
    if (rodape) add("info", "Continuam " + rodape + " nota(s) de rodapé por converter.");

    // 1) Geometria: dentro da página, longe do corte, sem sobreposições, sem texto em excesso.
    const espelhado = (() => { try { return doc.documentPreferences.facingPages; } catch (e) { return true; } })();
    const porPagina = {};
    for (const f of frames) {
      seguro([], "geometria", () => {
        const pg = paginaDaNota(f);
        if (!pg) { add("erro", "Uma nota está fora de qualquer página (texto em excesso?)."); return; }
        const g = f.geometricBounds, pb = pg.bounds;
        let lombada = null;
        if (espelhado) { const sd = String(pg.side); lombada = sd.indexOf("LEFT") >= 0 ? "direita" : sd.indexOf("RIGHT") >= 0 ? "esquerda" : null; }
        const d = { esquerda: g[1] - pb[1], direita: pb[3] - g[3], cima: g[0] - pb[0], baixo: pb[2] - g[2] };
        let menor = Infinity;
        for (const k of Object.keys(d)) { if (k === lombada) continue; menor = Math.min(menor, d[k]); }
        const r = (porPagina[pg.name] = porPagina[pg.name] || { menor: Infinity, caixas: [] });
        r.menor = Math.min(r.menor, menor);
        r.caixas.push(g);
        let ex = false;
        try { ex = !!f.overflows; } catch (e) { ex = false; }
        if (ex) add("erro", "Página " + pg.name + ": há texto de uma nota em excesso (a caixa tem altura fixa e o texto não cabe).");
      });
    }
    for (const nome of Object.keys(porPagina)) {
      const r = porPagina[nome];
      if (r.menor < 0) add("erro", "Página " + nome + ": uma nota sai " + mm(-r.menor) + " mm da página.");
      else if (r.menor < op.seguranca) add("aviso", "Página " + nome + ": uma nota fica a " + mm(r.menor) + " mm do corte (recomendado: pelo menos " + mm(op.seguranca) + " mm).");
      const c = r.caixas;
      let sobre = 0;
      for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
        const x = Math.min(c[i][3], c[j][3]) - Math.max(c[i][1], c[j][1]);
        const y = Math.min(c[i][2], c[j][2]) - Math.max(c[i][0], c[j][0]);
        if (x > 0.5 && y > 0.5) sobre++;
      }
      if (sobre) add("erro", "Página " + nome + ": " + sobre + " par(es) de notas sobrepõem-se.");
    }

    // 2) Tamanhos de letra e filetes (nos estilos).
    const nomesPar = doc.paragraphStyles.everyItem().name.filter((n) => String(n).indexOf(NOMES.paragrafo) === 0);
    const corTexto = {};
    let menorTexto = Infinity, invertidoMenor = Infinity, regra = Infinity;
    for (const n of nomesPar) {
      seguro([], "estilo de parágrafo", () => {
        const ps = doc.paragraphStyles.itemByName(n);
        const tam = Number(ps.pointSize);
        if (!(tam > 0)) return;
        let cor = "";
        try { cor = String(ps.fillColor.name); } catch (e) { cor = ""; }
        if (cor === "Paper") invertidoMenor = Math.min(invertidoMenor, tam); else menorTexto = Math.min(menorTexto, tam);
        corTexto[cor] = Math.min(corTexto[cor] || Infinity, tam);
        if (ps.ruleAbove) regra = Math.min(regra, Number(ps.ruleAboveLineWeight));
      });
    }
    if (menorTexto < op.minTexto) add("aviso", "Letra das notas a " + pt1(menorTexto) + " pt: abaixo de " + pt1(op.minTexto) + " pt pode perder legibilidade em papel.");
    if (invertidoMenor < op.minTexto + 1.5) add("aviso", "Texto branco (invertido) a " + pt1(invertidoMenor) + " pt: abaixo de " + pt1(op.minTexto + 1.5) + " pt os fios finos enchem-se de tinta. Use mais corpo ou um tipo de letra mais robusto.");
    try {
      const cs = doc.characterStyles.itemByName(NOMES.caracter);
      if (existe(cs)) {
        let tam = Number(cs.pointSize);
        if (!(tam > 0)) {
          const base = Math.min(menorTexto === Infinity ? 99 : menorTexto, invertidoMenor);
          tam = String(cs.position).indexOf("SUPERSCRIPT") >= 0 ? base * (Number(doc.textPreferences.superscriptSize) || 58.3) / 100 : base;
        } else if (String(cs.position).indexOf("SUPERSCRIPT") >= 0) tam = tam * (Number(doc.textPreferences.superscriptSize) || 58.3) / 100;
        const minNum = Math.max(4.5, op.minTexto - 1.5);
        if (tam > 0 && tam < minNum) add("aviso", "O número da nota fica com cerca de " + pt1(tam) + " pt: muito pequeno para imprimir. Aumente-o em Numeração (tamanho).");
      }
    } catch (e) { /* sem estilo do número */ }

    const nomesObj = doc.objectStyles.everyItem().name.filter((n) => String(n).indexOf(NOMES.objeto) === 0);
    let sombra = false, opac = false, tomFraco = null, contornoFino = Infinity;
    const cores = {};
    const guardarCor = (sw, papel) => { try { if (sw && sw.isValid && sw.name !== "None") cores[sw.name] = cores[sw.name] || papel; } catch (e) { /* ignora */ } };
    for (const n of nomesObj) {
      seguro([], "estilo de objeto", () => {
        const os = doc.objectStyles.itemByName(n);
        if (String(os.transparencySettings.dropShadowSettings.mode) === "DROP") { sombra = true; guardarCor(os.transparencySettings.dropShadowSettings.effectColor, "sombra"); }
        try { if (Number(os.fillTransparencySettings.blendingSettings.opacity) < 100) opac = true; } catch (e) { /* sem opacidade */ }
        try { if (Number(os.transparencySettings.blendingSettings.opacity) < 100) opac = true; } catch (e) { /* sem opacidade */ }
        const fc = os.fillColor;
        if (existe(fc) && fc.name !== "None" && fc.name !== "Paper") {
          guardarCor(fc, "área pintada");
          const t = Number(os.fillTint);
          if (t >= 0 && t < 10) tomFraco = tomFraco === null ? t : Math.min(tomFraco, t);
        }
        if (Number(os.strokeWeight) > 0) { contornoFino = Math.min(contornoFino, Number(os.strokeWeight)); guardarCor(os.strokeColor, "contorno"); }
      });
    }
    if (regra < op.minFilete) add("aviso", "Filete a " + pt2(regra) + " pt: abaixo de " + pt2(op.minFilete) + " pt pode falhar em impressão.");
    if (contornoFino < op.minFilete) add("aviso", "Contorno a " + pt2(contornoFino) + " pt: abaixo de " + pt2(op.minFilete) + " pt pode falhar em impressão.");
    if (tomFraco !== null) add("aviso", "Área pintada com saturação de " + pt1(tomFraco) + " %: abaixo de 10 % a tinta quase não se vê e pode variar entre folhas.");

    // 3) Cores: RGB num trabalho de impressão, preto composto em letra pequena.
    for (const nome of Object.keys(corTexto)) {
      try { const sw = doc.swatches.itemByName(nome); if (existe(sw)) guardarCor(sw, "texto"); } catch (e) { /* ignora */ }
    }
    for (const nome of Object.keys(cores)) {
      seguro([], "cor " + nome, () => {
        const sw = corDe(doc, nome);
        if (!sw) return;
        const sp = String(sw.space);
        if (sp.indexOf("RGB") >= 0) add("aviso", "A cor \u00AB" + nome + "\u00BB (" + cores[nome] + ") é RGB. Em impressão a offset converta-a para CMYK ou para uma cor direta.");
        if (cores[nome] === "texto" && sp.indexOf("CMYK") >= 0) {
          const v = sw.colorValue;
          const tinta = [v[0], v[1], v[2], v[3]].filter((x) => x > 0).length;
          const tam = corTexto[nome];
          if (nome !== "Black" && tinta > 1 && tam < 9) add("aviso", "Texto das notas em cor composta (\u00AB" + nome + "\u00BB, " + tinta + " tintas) a " + pt1(tam) + " pt: um desregisto mínimo vê-se. Prefira uma só tinta (100 K ou uma cor direta).");
        }
      });
    }

    // 3b) Tipografia: a referência no texto ao tamanho do corpo e na linha de base fica
    // parecida com um número colado à palavra.
    try {
      const rf = doc.characterStyles.itemByName(NOMES.referencia);
      if (existe(rf)) {
        const normal = String(rf.position).indexOf("NORMAL") >= 0;
        const tam = Number(rf.pointSize);
        const desv = Number(rf.baselineShift) || 0;
        if (normal && !(tam > 0 && tam < 7) && Math.abs(desv) < 0.5) add("aviso", "A referência no texto está ao tamanho do corpo e na linha de base: parece um número colado à palavra. Em Numeração, ponha a referência em índice (ou eleve-a).");
      }
    } catch (e) { /* sem estilo da referência */ }

    // 4) Transparência.
    if (sombra || opac) {
      add("aviso", "As notas usam " + (sombra ? "sombra" : "") + (sombra && opac ? " e " : "") + (opac ? "opacidade" : "") + " (transparência). Exporte em PDF/X-4, que a mantém. Se a gráfica exigir PDF/X-1a, o InDesign acha-a: confirme a prova.");
    }

    // 4b) Notas longas rodadas: lê-se de lado.
    try {
      const longas = frames.filter((f) => Math.abs(Number(f.rotationAngle) || 0) >= 45 && String(f.parentStory.contents).length > 160).length;
      if (longas) add("aviso", longas + " nota(s) rodada(s) com mais de 160 caracteres: lê-se mal de lado. Use rotação só em notas curtas.");
    } catch (e) { /* sem aviso */ }

    // 5) Texto justificado em colunas muito estreitas.
    try {
      const j = String(cfg.alinhamentoTexto);
      if (j.indexOf("justificado") === 0) {
        for (const f of frames.slice(0, 1)) {
          const g = f.geometricBounds;
          const larg = g[3] - g[1] - 2 * Number(cfg.margemInterna) - (Number(cfg.numero.pendurado) || 0);
          const car = larg / (Number(cfg.tamanho) * 0.48);
          if (car < 24 && cfg.hifenizar === false) add("aviso", "Texto justificado sem hifenização numa coluna de cerca de " + Math.round(car) + " caracteres: vão aparecer espaços largos. Ative a hifenização ou alinhe à esquerda.");
          else if (car < 16) add("aviso", "Texto justificado numa coluna de cerca de " + Math.round(car) + " caracteres: fica irregular. Alargue a caixa ou alinhe à esquerda.");
        }
      }
    } catch (e) { /* sem aviso */ }

    const erros = itens.filter((i) => i.nivel === "erro").length;
    const avisos = itens.filter((i) => i.nivel === "aviso").length;
    if (!erros && !avisos) add("ok", "Tudo em ordem nas " + frames.length + " nota(s): geometria, letra, filetes, cores e transparência.");
    return { itens, erros, avisos };
  });
}

module.exports = {
  NOMES, PASSOS, PADRAO, fundir, lerConfig, gravarConfig,
  aplicarEstilos, converter, atualizar, reverter, desfazer, renumerarEmpilhar, caixasDeNotas,
  definirAlinhamentoNota, lerAlinhamentoNota, desfazerVarios, definirNota, lerMarcas, alargarParaCaber, verificarImpressao
};
