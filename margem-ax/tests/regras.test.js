const assert = require("assert"), R = require("../panel/src/regras.js"), P = new Set(R.PEQUENAS); let n = 0;
const t = (nome, f) => { f(); n++; console.log("ok  " + nome); };
t("ligações do português", () => {
  for (const [a, b] of ["Concerto|de", "de|Ano"].slice(1).concat(["25|de", "15|€", "10|000", "Dr.|Silva", "S.|Torcato", "n.º|5", "palavra|–", "século|XX", "João|V,", "«a|casa", "2027|de", "J.|Silva", "O|Concerto", "300|pessoas"]).map(x => x.split("|"))) assert(R.liga(a, b, P), a + " " + b);
  for (const [a, b] of ["Concerto|de", "a,|casa", "2027|a", "casa.|O", "fim|Vila", "2027.|Depois", "–|casa", "entrada|livre"].map(x => x.split("|"))) assert(!R.liga(a, b, P), a + " " + b);
});
const T = "A programação de janeiro abre com o Concerto de Ano Novo no Centro Cultural Casa Nova, a que se seguem visitas às exposições, oficinas para famílias e conversas sobre o património da cidade. A entrada é livre, mas os lugares são limitados e convém reservar o guarda-chuva com antecedência na bilheteira do século XXI, perto das 300 pessoas do n.º 5 da rua.";
const sil = new Map([["programação", [3, 5, 7]], ["exposições", [2, 4, 6]], ["património", [2, 5, 8]], ["antecedência", [2, 4, 7, 10]], ["guarda-chuva", [4, 6, 10]], ["conversas", [3, 6]], ["bilheteira", [3, 6, 8]], ["famílias", [2, 4]], ["século", [2, 4]], ["pessoas", [3, 5]]]);
const faz = (x, W, o = {}) => R.calcula({ texto: x, larg: [...x].map(c => /[ilj.,]/.test(c) ? 2.6 : c === " " ? 2.8 : 5.4), W, W1: W, hifW: 3.4, preso: [] , ...o.p }, { margem: "equilibrada", partir: true, silabas: sil, pequenas: P, ...o });
/* imita o InDesign: enche cada linha até à última quebra permitida que caiba */
function enche(x, W, presos, partir) {
  const L = [...x].map(c => /[ilj.,]/.test(c) ? 2.6 : c === " " ? 2.8 : 5.4), nb = []; presos.forEach(([a, b]) => { for (let i = a; i <= b; i++) nb[i] = 1; });
  const Q = []; R.palavras(x, 0, x.length - 1).forEach(w => { const h = R.hifenizavel(w.t); if (h && partir) (sil.get(h.t) || []).forEach(k => Q.push([w.a + h.d + k, 3.4, w.a + h.d + k - 1])); Q.push([w.b + 2, 0, w.b]); });
  const r = [0]; let i = 0; for (;;) { let m = 0; for (const [q, hw, f] of Q) if (q > i && !(q < x.length && nb[q - 1] && nb[q])) { let s = hw; for (let c = i; c <= f; c++) s += L[c]; if (s <= W) m = q; } if (!m || m >= x.length) return r; r.push(i = m); }
}
t("o InDesign parte onde foi calculado, em todas as larguras e margens", () => {
  let c = 0; for (const margem of ["suave", "equilibrada", "viva"]) for (const partir of [true, false]) for (let W = 110; W < 420; W += 7) {
    const s = faz(T, W, { margem, partir }); assert(s, "sem solução " + W); assert.deepStrictEqual(enche(T, W, s.presos, partir), s.linhas.map(l => l.a), margem + " " + partir + " " + W); c++;
    if (W > 170) assert.strictEqual(s.falhas.length, 0); assert.strictEqual(R.verifica(T, s.linhas.map(l => l.a), P).length, s.falhas.length); }
  console.log("    " + c + " combinações");
});
t("sem partir, as palavras com hífen ficam inteiras", () => { const s = faz(T, 180, { partir: false }); assert(s.linhas.every(l => !l.h)); assert(s.presos.some(([a, b]) => T.slice(a, b + 1).includes("guarda-chuva"))); });
t("nomes e siglas nunca se partem", () => { for (const x of ["Barcelona", "UNICEF", "Trás-os-Montes", "21h30"]) assert.strictEqual(R.hifenizavel(x), null); });
t("respeita Shift + Enter", () => { const x = "Uma linha curta\n" + T, s = faz(x, 200); assert(s.linhas.some(l => l.a === 16)); });
t("margens diferentes dão recortes diferentes", () => { const v = m => { const l = faz(T, 260, { margem: m, partir: false }).linhas.slice(0, -1).map(x => x.d); let s = 0; for (let i = 1; i < l.length; i++) s += Math.abs(l[i] - l[i - 1]); return s / (l.length - 1); }; console.log("    desnível médio: " + ["suave", "equilibrada", "viva"].map(m => m + " " + v(m).toFixed(1) + "%").join(", ")); assert(v("suave") < v("viva")); });
t("registo acompanha texto editado", () => {
  assert.deepStrictEqual(R.transpoe("o Concerto de Ano", "o belo Concerto de Ano", [[0, 2], [11, 14]]), [[0, 7], [16, 19]]);
  const e = R.emparelha([{ t: "primeiro parágrafo" }, { t: "segundo parágrafo aqui" }, { t: "terceiro" }], ["novo", "primeiro parágrafo", "segundo parágrafo mudado aqui", "terceiro"]); assert(e.get(1).igual && !e.get(2).igual && e.get(3).igual && !e.has(0));
});
t("uma palavra ligada à seguinte fica presa inteira", () => { for (let W = 110; W < 420; W += 7) { const s = faz(T, W), ps = R.palavras(T, 0, T.length - 1); ps.forEach((w, k) => { const v = ps[k + 1]; if (v && R.liga(w.t, v.t, P) && !s.falhas.some(f => f.pos === w.b)) assert(s.presos.some(([a, b]) => a <= w.a && b >= v.a), w.t + " " + W); }); } });
const des = l => { const x = l.slice(0, -1).map(y => y.d); let v = 0; for (let i = 1; i < x.length; i++) v += Math.abs(x[i] - x[i - 1]); return v / (x.length - 1); };
t("definições da Avançada: o InDesign continua a partir onde foi calculado", () => { let c = 0; for (const x of [{ prof: 5 }, { prof: 25 }, { ritmo: "alternado" }, { margem: "viva", ritmo: "livre" }, { primLonga: true }, { antes: 3, depois: 4, minPal: 8 }, { seguidos: 1 }, { inteiras: "conversas, Casa Nova" }]) for (let W = 150; W < 400; W += 11) { const s = faz(T, W, x); assert(s); assert.deepStrictEqual(enche(T, W, s.presos, true), s.linhas.map(l => l.a), JSON.stringify(x) + " " + W); c++; } console.log("    " + c + " combinações"); });
t("mínimos de letras e hífenes seguidos", () => { for (let W = 150; W < 400; W += 5) { const s = faz(T, W, { antes: 4, depois: 4, seguidos: 1 }); let g = 0; s.linhas.forEach(l => { g = l.h ? g + 1 : 0; assert(g < 2); if (l.h && T[l.prox] !== "-") { const a = T.lastIndexOf(" ", l.b) + 1; assert(l.prox - a >= 4); } }); } });
t("nomes com espaço ficam juntos", () => { for (let W = 170; W < 400; W += 5) { const s = faz(T, W, { inteiras: "Casa Nova, Centro Cultural" }), i = T.indexOf("Nova"); assert(!s.linhas.some(l => l.a === i), "" + W); } });
t("primeira linha longa", () => { let a = 0, b = 0; for (let W = 180; W < 400; W += 7) { a += faz(T, W).linhas[0].d; b += faz(T, W, { primLonga: true }).linhas[0].d; } assert(b < a); });
t("variar os espaços aproxima as linhas e respeita os limites", () => { const p = { corpo: [...T].map(() => 10) }; let a = 0, b = 0; for (let W = 180; W < 400; W += 7) { const x = faz(T, W, { margem: "suave", p }), y = faz(T, W, { margem: "suave", esp: 60, letras: 5, p }); a += des(x.linhas); b += des(y.linhas); y.linhas.forEach(l => { assert(Math.abs(l.e || 0) <= 60 && Math.abs(l.l || 0) <= 5 && l.d > 0); }); } console.log("    desnível " + (a / 32).toFixed(1) + "% -> " + (b / 32).toFixed(1) + "%"); assert(b < a); });
t("Final não precisa de prender o que vem a seguir", () => { const s = faz(T, 240, { fixar: "final", partir: false }), f = faz(T, 240, { partir: false }); assert(s.presos.length <= f.presos.length); });
t("só verificar", () => { const x = "Um texto de guarda-chuva em Barcelona", m = R.examina(x, [0, 12, 19, 32], { seguidos: 2 }).map(f => f.motivo); assert(m.includes("palavra pequena no fim da linha") && m.includes("hífen por repetir na linha seguinte") && m.includes("nome, sigla ou número partido")); });
t("espaço preso à mão: a unidade fica presa desde a primeira letra", () => { const x = "Um texto com uma palavra ligada e outra", i = x.indexOf(" ligada"), pr = [...x].map((_, k) => k === i), s = faz(x, 90, { p: { preso: pr } }); assert(!s.linhas.some(l => l.a === i + 1)); assert(s.base.some(([a, b]) => a <= x.indexOf("palavra") && b >= i + 1)); });
t("nomes próprios só partem se a opção for desligada; siglas nunca", () => { assert(R.hifenizavel("Henriques", false)); assert(R.hifenizavel("Trás-os-Montes", false)); assert.strictEqual(R.hifenizavel("Henriques"), null); for (const x of ["UNICEF", "21h30", "McCoy"]) assert.strictEqual(R.hifenizavel(x, false), null); });
t("nenhuma linha parte onde a anterior prendeu", () => { let c = 0; for (const margem of ["suave", "equilibrada", "viva"]) for (const partir of [true, false]) for (let W = 70; W < 260; W += 1) { const s = faz(T, W, { margem, partir }); if (!s) continue; const x = s.linhas.map(l => l.a); x.slice(1).forEach(i => assert(!s.presos.some(([a, b]) => a < i && b >= i && !s.falhas.some(f => f.pos === i - 2 || f.pos === i - 1)), margem + W + " " + i)); c++; } console.log("    " + c + " combinações"); });
t("espaços inquebráveis: cada palavra da unidade pode partir, e as regras olham para a palavra encostada", () => {
  const x = T.replace(/ (a|o|e) /g, " $1\u00A0"); let c = 0; for (let W = 150; W < 400; W += 7) { const s = faz(x, W); assert(s); assert(!s.linhas.some(l => /[\u00A0]/.test(x.charAt(l.a - 1)))); c++; }
  assert.strictEqual(R.liga("livro\u00A0de", "Ano", P), "palavra pequena no fim da linha"); assert.strictEqual(R.liga("a\u00A0reposição", "veio", P), "");
  assert(!R.examina("ver a\u00A0reposição", [0, 8], {}).some(f => /partido/.test(f.motivo))); assert(R.hifenizavel("conversa.\u0004")); });
t("conforto de leitura", () => {
  const bom = { letras: 66, corpo: 10, entre: 14, just: { pal: [80, 100, 125], let: [-2, 0, 2], gli: [99, 100, 101], hif: true, seguidos: 2 } }; assert.deepStrictEqual(R.leitura(bom), []);
  assert(/longa/.test(R.leitura({ ...bom, letras: 96 })[0])); assert(/apertada/.test(R.leitura({ ...bom, entre: 11 })[0])); assert.strictEqual(R.leitura({ ...bom, entre: 12 }).length, 0);
  assert.strictEqual(R.leitura({ ...bom, just: { pal: [80, 100, 133], let: [0, 0, 0], gli: [100, 100, 100], hif: true, seguidos: 2, linhaALinha: true } }).length, 2);
  assert(/à esquerda ou alarga/.test(R.leitura({ ...bom, letras: 44 })[0])); assert(/prova/.test(R.leitura({ ...bom, letras: 50 })[0])); assert.strictEqual(R.leitura({ ...bom, letras: 55 }).length, 0);
  assert.strictEqual(R.leitura({ ...bom, just: null, letras: 40 }).length, 0); assert(/curta/.test(R.leitura({ ...bom, just: null, letras: 33 })[0])); });
console.log(n + " testes certos");
