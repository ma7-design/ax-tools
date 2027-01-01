/* Margem Ax: painel, modos Simples e Avançada */
const M = require("./src/ponte.js"), R = require("./src/regras.js");
const $ = id => document.getElementById(id);
const VERSAO = (() => { try { return require("uxp").versions.plugin || "1.0.2"; } catch (e) { return "1.0.2"; } })();
const DEF = Object.keys(R.ORIGEM), LISTAS = ["pequenas", "inteiras"];

/* ---------- estado, lembrado entre sessões ---------- */
const est = { modo: "simples", onde: "selecao", estilo: null, abertas: [], ...R.ORIGEM };
const LIM = { prof: [3, 30], esp: [0, 100], letras: [0, 20], antes: [2, 6], depois: [2, 6], minPal: [4, 14], seguidos: [1, 4] };
const VAL = { modo: ["simples", "avancada"], onde: ["selecao", "texto"], margem: ["suave", "equilibrada", "viva"], ritmo: [null, "livre", "alternado"], fixar: ["fluido", "final"] };
/* só entra o que faz sentido: um valor estragado volta ao de origem */
function acolhe(g, ks) { ks.forEach(k => { const v = g[k]; if (v === undefined) return; if (LIM[k] ? v === null && k === "prof" || typeof v === "number" && v >= LIM[k][0] && v <= LIM[k][1] : VAL[k] ? VAL[k].includes(v) : typeof v === typeof R.ORIGEM[k]) est[k] = v; }); }
const le = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }, grava = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
{ const g = le("margem-ax", {}); acolhe(g, ["modo", "onde", ...DEF]); if (Array.isArray(g.abertas)) est.abertas = g.abertas; }
let meus = le("margem-ax-estilos", []); if (!Array.isArray(meus)) meus = []; meus = meus.filter(x => x && typeof x.nome === "string" && x.def);
const guarda = () => grava("margem-ax", est);
const definicoes = () => { const o = {}; DEF.forEach(k => { o[k] = est[k]; }); return o; };

const DICA = { suave: "As linhas ficam o mais parecidas possível.", equilibrada: "Recorte natural, sem degraus nem buracos.", viva: "Linhas longas e curtas, com um recorte marcado." };
let ocupado = false, parar = false, visto = false;

/* ---------- peças ---------- */
function el(tag, cl, t) { const e = document.createElement(tag); if (cl) e.className = cl; if (t !== undefined) e.textContent = t; return e; }
function carrega(e, f, papel) { e.setAttribute("tabindex", "0"); e.setAttribute("role", papel || "button"); e.addEventListener("click", f); e.addEventListener("keydown", k => { if (k.key === "Enter" || k.key === " ") { k.preventDefault(); f(); } }); return e; }
const limpaEl = e => { while (e.firstChild) e.removeChild(e.firstChild); return e; };
const pinturas = [];
function muda(k, v) { if (ocupado || est[k] === v) return; est[k] = v; if (k === "margem") { est.prof = null; est.ritmo = null; } guarda(); pinta(); if (visto && DEF.includes(k)) ver(); }
function grupo(g, chave, ops, le1) {
  g.setAttribute("role", "radiogroup");
  const bs = ops.map(([v, n]) => { const b = carrega(el("div", "op", n), () => muda(chave, v), "radio"); g.appendChild(b); return [v, b]; });
  pinturas.push(() => { const a = le1 ? le1() : est[chave]; bs.forEach(([v, b]) => { b.className = v === a ? "op ativo" : "op"; b.setAttribute("aria-checked", String(v === a)); }); }); return g;
}
function campo(pai, nome, e) { const c = el("div", "campo"); c.appendChild(el("div", "nome", nome)); c.appendChild(e); pai.appendChild(c); return c; }
function passo(pai, nome, chave, ps, unid, le1) {
  const [mn, mx] = LIM[chave], p = el("div", "passo"), v = el("div", "valor"), atual = () => le1 ? le1() : est[chave], anda1 = d => muda(chave, Math.max(mn, Math.min(mx, atual() + d)));
  const m = carrega(el("div", "tecla", "−"), () => anda1(-ps)), n = carrega(el("div", "tecla", "+"), () => anda1(ps)); m.setAttribute("aria-label", nome + ": menos"); n.setAttribute("aria-label", nome + ": mais");
  [m, v, n].forEach(x => p.appendChild(x)); campo(pai, nome, p); pinturas.push(() => { v.textContent = atual() + (unid || ""); });
}
function seccao(id, titulo, resumo) {
  const s = el("div", "sec"), c = el("div", "sec-cab"), r = el("div", "sec-res"), k = el("div", "sec-corpo"); c.appendChild(el("div", "", titulo)); c.appendChild(r); s.appendChild(c); s.appendChild(k); $("avancada").appendChild(s);
  carrega(c, () => { est.abertas = est.abertas.includes(id) ? est.abertas.filter(x => x !== id) : est.abertas.concat(id); guarda(); pinta(); });
  pinturas.push(() => { const a = est.abertas.includes(id); s.className = a ? "sec aberta" : "sec"; c.setAttribute("aria-expanded", String(a)); r.textContent = resumo() + (a ? "  –" : "  +"); }); return k;
}
const dica = (pai, t) => { const d = el("div", "dica", t); pai.appendChild(d); return d; };
const perfil = () => R.PERFIS[est.margem], ritmo = () => est.ritmo || perfil().ritmo, prof = () => est.prof || perfil().prof;

/* ---------- Avançada ---------- */
function monta() {
  let c = seccao("recorte", "Recorte", () => prof() + "%, " + ritmo());
  passo(c, "Profundidade", "prof", 1, "%", prof); campo(c, "Ritmo", grupo(el("div", "grupo"), "ritmo", [["livre", "Livre"], ["alternado", "Alternado"]], ritmo));
  campo(c, "Primeira linha longa", grupo(el("div", "grupo"), "primLonga", [[true, "Sim"], [false, "Não"]])); dica(c, "A profundidade é até onde uma linha curta pode recuar, em percentagem da coluna. Escolher outra margem repõe a profundidade e o ritmo dela.");

  c = seccao("espacos", "Espaços", () => est.esp || est.letras ? "± " + est.esp + " e ± " + est.letras : "sem variação");
  passo(c, "Entre palavras, até ±", "esp", 5); passo(c, "Entre letras, até ±", "letras", 1); dica(c, "Em milésimos de eme, como o tracking do InDesign. Soma-se ao que lá tiveres. Com 0, os espaços não mudam.");

  c = seccao("hifen", "Hifenização", () => est.partir ? est.antes + " antes, " + est.depois + " depois" : "desligada");
  passo(c, "Letras antes do hífen", "antes", 1); passo(c, "Letras depois do hífen", "depois", 1); passo(c, "Só palavras a partir de", "minPal", 1, " letras"); passo(c, "Hífenes seguidos, no máximo", "seguidos", 1); campo(c, "Nomes próprios inteiros", grupo(el("div", "grupo"), "nomes", [[true, "Sim"], [false, "Não"]])); dica(c, "As palavras que já têm hífen podem partir sempre nele. As siglas nunca se partem.");

  c = seccao("palavras", "Palavras", () => LISTAS.some(k => est[k] !== R.ORIGEM[k]) ? "listas tuas" : "listas de origem");
  [["pequenas", "Descem com a palavra seguinte"], ["inteiras", "Nunca se partem"]].forEach(([k, n]) => {
    const t = el("textarea"); t.setAttribute("aria-label", n); c.appendChild(el("div", "sub", n)); c.appendChild(t); t.addEventListener("change", () => { if (est[k] !== t.value) { est[k] = t.value; guarda(); pinta(); if (visto && !ocupado) ver(); } });
    if (k === "inteiras") dica(c, "Separa com vírgulas. Um nome com espaço, como Casa Nova, fica todo na mesma linha.");
    const o = carrega(el("div", "ligacao", "Voltar à lista de origem"), () => muda(k, R.ORIGEM[k])); c.appendChild(o); pinturas.push(() => { t.value = est[k]; o.style.display = est[k] === R.ORIGEM[k] ? "none" : "block"; });
  });

  c = seccao("fixar", "Como fixar", () => est.fixar === "final" ? "Final" : "Fluido");
  c.appendChild(grupo(el("div", "grupo"), "fixar", [["fluido", "Fluido"], ["final", "Final"]])); const df = dica(c, ""); pinturas.push(() => { df.textContent = est.fixar === "final" ? "Acrescenta um Shift + Enter no fim das linhas. Para texto fechado: se mudar, arruma outra vez. Repor tira só estes." : "O texto continua a correr se o mudares. Nada entra no texto."; });

  c = seccao("meus", "Estilos teus", () => meus.length ? String(meus.length) : "nenhum");
  const ls = el("div"), nl = el("input", "texto"); nl.setAttribute("type", "text"); nl.setAttribute("placeholder", "Nome, por exemplo Agenda"); nl.setAttribute("aria-label", "Nome do estilo"); let apaga = "";
  const junta = () => { const n = nl.value.trim(); if (!n) { diz("Escreve um nome para o estilo.", "aviso"); return; } const d = definicoes(); LISTAS.forEach(k => delete d[k]); const ja = meus.some(x => x.nome === n); meus = meus.filter(x => x.nome !== n).concat({ nome: n, def: d }).sort((a, b) => a.nome.localeCompare(b.nome, "pt")); grava("margem-ax-estilos", meus); nl.value = ""; pinta(); diz((ja ? "Estilo atualizado: " : "Estilo guardado: ") + n + "."); };
  c.appendChild(ls); c.appendChild(nl); c.appendChild(carrega(el("div", "ligacao", "Guardar as definições atuais"), junta)); dica(c, "Guarda tudo menos as listas de palavras, que são comuns.");
  pinturas.push(() => { limpaEl(ls); meus.forEach(x => { const l = el("div", "linha-item"); l.appendChild(carrega(el("div", "item", x.nome), () => { if (ocupado) return; const p = est.pequenas, i = est.inteiras; Object.assign(est, R.ORIGEM); acolhe(x.def, DEF); est.pequenas = p; est.inteiras = i; guarda(); pinta(); diz("Estilo em uso: " + x.nome + "."); if (visto) ver(); })); l.appendChild(carrega(el("div", "ligacao", apaga === x.nome ? "Apagar mesmo?" : "Apagar"), () => { if (apaga === x.nome) { meus = meus.filter(y => y !== x); grava("margem-ax-estilos", meus); apaga = ""; } else apaga = x.nome; pinta(); })); ls.appendChild(l); }); });
}

/* estilo de parágrafo do documento */
let aberta = false, nomeEstilo = "";
function pintaEstilo() {
  const c = limpaEl($("caixa-estilo")); if (est.onde !== "estilo") return;
  c.appendChild(carrega(el("div", "escolha", nomeEstilo || "Escolher o estilo de parágrafo"), () => { aberta = !aberta; pintaEstilo(); })); if (!aberta) return;
  let es = []; try { es = M.estilos(); } catch (e) { } const l = el("div", "lista-ops"); if (!es.length) l.appendChild(el("div", "lista-op", "Abre um documento."));
  es.forEach(e => l.appendChild(carrega(el("div", "lista-op", e.nome), () => { est.estilo = e.id; nomeEstilo = e.nome; aberta = false; pintaEstilo(); }, "option"))); c.appendChild(l);
}
/* no Simples, avisa que há definições da Avançada a valer */
function pintaNota() {
  const n = limpaEl($("nota")), nomes = { prof: "recorte", ritmo: "recorte", primLonga: "recorte", esp: "espaços", letras: "espaços", antes: "hifenização", depois: "hifenização", minPal: "hifenização", seguidos: "hifenização", nomes: "hifenização", pequenas: "palavras", inteiras: "palavras", fixar: "Final" }, m = [...new Set(Object.keys(nomes).filter(k => est[k] !== R.ORIGEM[k]).map(k => nomes[k]))];
  n.className = est.modo === "simples" && m.length ? "cheia" : ""; if (!n.className) return; n.appendChild(el("div", "", "A valer, definido na Avançada: " + m.join(", ") + "."));
  n.appendChild(carrega(el("div", "ligacao", "Voltar às definições de origem"), () => { if (ocupado) return; const a = est.margem, p = est.partir; Object.assign(est, R.ORIGEM, { margem: a, partir: p }); guarda(); pinta(); if (visto) ver(); }));
}
const classe = () => { document.body.className = "modo-" + est.modo + (ocupado ? " ocupado" : ""); };
function pinta() {
  classe(); pinturas.forEach(f => f()); $("d-margem").textContent = DICA[est.margem]; $("d-partir").textContent = est.partir ? (est.nomes ? "Nomes próprios e siglas ficam sempre inteiros." : "As siglas ficam sempre inteiras.") + " Nos estilos sem hifenização, como os títulos, nada se parte." : "As palavras com hífen também ficam inteiras."; pintaEstilo(); pintaNota();
}

/* ---------- ações ---------- */
const plural = (n, a, b) => n + " " + (n === 1 ? a : b);
function diz(t, cl) { const e = limpaEl($("estado")); if (t) e.appendChild(el("div", cl, t)); return e; }
function anda(t, v) { $("estado").textContent = t + "…"; $("cheio").style.width = Math.round(Math.min(1, v) * 100) + "%"; }
async function faz(f) {
  if (ocupado) return; ocupado = true; parar = false; classe(); $("cheio").style.width = "0"; diz("");
  await new Promise(r => setTimeout(r, 20));
  try { await M.comPontos(f); } catch (e) { diz(e instanceof M.Aviso ? e.message : "Algo correu mal: " + (e.message || e), "aviso"); if (!(e instanceof M.Aviso)) console.error(e); }
  finally { ocupado = false; classe(); }
}
const alvo = () => M.alvo(est.onde, est.estilo), CANCELADO = "Cancelado. O documento não foi alterado.";
const arrumar = () => faz(async () => {
  const pl = await M.planeia(alvo(), definicoes(), anda, () => parar);
  if (!pl) { diz(CANCELADO); return; }
  if (!pl.planos.length) { resumo({ feitos: 0, simples: 0, rever: [], salta: pl.salta }); return; }
  anda("A aplicar", 1); await new Promise(r => setTimeout(r, 30));
  resumo(M.aplica(pl));
});
const verificar = () => faz(async () => {
  const r = await M.verificaTudo(alvo(), definicoes(), anda, () => parar); if (!r) { diz(CANCELADO); return; }
  const e = diz(plural(r.vistos, "parágrafo verificado. ", "parágrafos verificados. ") + (r.rever.length ? plural(r.rever.length, "linha a rever:", "linhas a rever:") : r.vistos ? "Está tudo certo." : "")); mostra(e, r); mostraLeitura(e, r.leitura || []);
});
function mostra(e, r) {
  r.rever.slice(0, 30).forEach(x => { const b = carrega(el("div", "rever"), () => { if (ocupado) return; try { M.vaiA(x); } catch (er) { diz(er.message, "aviso"); } }); b.appendChild(el("b", "", "…" + x.t.slice(Math.max(x.a, x.b - 22), x.b + 1))); b.appendChild(el("span", "", "  " + x.motivo)); e.appendChild(b); });
  if (r.rever.length > 30) e.appendChild(el("div", "", "E mais " + (r.rever.length - 30) + "."));
  Object.keys(r.salta || {}).forEach(k => e.appendChild(el("div", "aviso", plural(r.salta[k], "parágrafo de fora: ", "parágrafos de fora: ") + k + ".")));
}
const num = v => String(Math.round(v * 10) / 10).replace(".", ",");
function mostraLeitura(e, ls) {
  if (!ls.length) return; e.appendChild(el("div", "sub", "Conforto de leitura, por estilo"));
  ls.slice(0, 12).forEach(x => { const b = el("div", x.avisos.length ? "leitura aviso" : "leitura"); b.appendChild(el("b", "", x.nome)); b.appendChild(el("span", "", "  " + x.letras + " letras e " + x.palavras + " palavras por linha, " + num(x.corpo) + "/" + num(x.entre) + " pt")); if (x.avisos.length) x.avisos.forEach(a => b.appendChild(el("div", "", a.charAt(0).toUpperCase() + a.slice(1) + "."))); else b.appendChild(el("span", "", ". Bem.")); e.appendChild(b); });
}
function resumo(r) {
  const e = diz(r.feitos ? plural(r.feitos, "parágrafo arrumado.", "parágrafos arrumados.") + (r.rever.length ? " " + plural(r.rever.length, "linha a rever:", "linhas a rever:") : "") : "Nada foi alterado."); mostra(e, r);
  if (r.excedente) e.appendChild(el("div", "aviso", "O texto não cabe todo na caixa. Aumenta-a ou liga-a a outra."));
  if (r.simples) e.appendChild(el("div", "", plural(r.simples, "parágrafo ficou", "parágrafos ficaram") + " só com as ligações do português, sem equilíbrio da margem."));
  if (r.linhas) e.appendChild(el("div", r.linhas > 0 ? "aviso" : "", "O texto ficou com " + plural(Math.abs(r.linhas), "linha", "linhas") + (r.linhas > 0 ? " a mais. Confirma o fim das páginas." : " a menos.")));
  if (r.feitos) e.appendChild(el("div", "", "Se mudares o texto, arruma outra vez."));
}
const repor = () => faz(async () => {
  const r = M.repoe(alvo()), e = diz(r.feitos ? plural(r.feitos, "parágrafo reposto.", "parágrafos repostos.") : "Não há nada para repor aqui.");
  if (r.editados) e.appendChild(el("div", "aviso", plural(r.editados, "parágrafo tinha", "parágrafos tinham") + " texto mudado depois de arrumar. Confirma-" + (r.editados === 1 ? "o." : "os."))); mostra(e, { rever: [], salta: r.salta });
});
function folha(titulo, ls) {
  const c = el("div"), n = ls.filter(l => l.mau).length; c.appendChild(el("div", "sub", titulo + (n ? ": " + plural(n, "linha contra as regras", "linhas contra as regras") : ""))); const f = el("div", "folha");
  ls.slice(0, 14).forEach(l => { const d = el("div", l.mau ? "lin mau" : "lin"); d.style.width = Math.round(l.v * 1000) / 10 + "%"; d.appendChild(el("span", "", l.t.split(" ").slice(-3).join(" "))); f.appendChild(d); });
  c.appendChild(f); if (ls.length > 14) c.appendChild(el("div", "sub", "E mais " + (ls.length - 14) + " linhas.")); return c;
}
const ver = () => faz(async () => { const r = await M.antesDepois(definicoes()), p = limpaEl($("previa")); p.appendChild(folha("Antes", r.antes)); p.appendChild(folha("Depois", r.depois)); visto = true; });

/* ---------- arranque ---------- */
$("versao").textContent = "v" + VERSAO;
{ const g = $("g-modo"), bs = [["simples", "Simples"], ["avancada", "Avançada"]].map(([v, n]) => { const b = carrega(el("div", "op", n), () => { if (ocupado || est.modo === v) return; est.modo = v; if (v === "simples" && !["selecao", "texto"].includes(est.onde)) est.onde = "selecao"; guarda(); pinta(); }, "radio"); g.appendChild(b); return [v, b]; }); g.setAttribute("role", "radiogroup"); pinturas.push(() => bs.forEach(([v, b]) => { b.className = v === est.modo ? "op ativo" : "op"; b.setAttribute("aria-checked", String(v === est.modo)); })); }
grupo($("g-onde"), "onde", [["selecao", "Seleção"], ["texto", "Texto inteiro"]]); grupo($("g-onde2"), "onde", [["estilo", "Estilo de parágrafo"], ["documento", "Documento"]]);
grupo($("g-margem"), "margem", [["suave", "Suave"], ["equilibrada", "Equilibrada"], ["viva", "Viva"]]); grupo($("g-partir"), "partir", [[true, "Sim"], [false, "Não"]]);
monta(); carrega($("b-arrumar"), arrumar); carrega($("b-repor"), repor); carrega($("b-ver"), ver); carrega($("b-verificar"), verificar); carrega($("b-cancelar"), () => { parar = true; });
pinta(); diz("Põe o cursor num texto ou seleciona uma caixa.");
