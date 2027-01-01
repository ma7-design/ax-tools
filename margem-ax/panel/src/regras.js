/* Margem Ax: regras do português e cálculo das linhas. Sem nada do InDesign, para se poder testar à parte.
   Ideia: o InDesign enche cada linha com o que couber. Para uma palavra descer, prende-se ("sem quebra")
   ao que vem a seguir, até o conjunto já não caber. Nunca se mete nada no texto. */
const PEQUENAS = "a à ao aos às as com da das de do dos e em na nas no nos o os ou para pela pelas pelo pelos por um uma num numa".split(" ");
const ABREV = "dr dra drs sr sra srs prof profa eng engª arq s sto sta st d n p pp art arts séc av r lg pç cf vol vols fig figs exmo exma exmos exmas ilmo ilma tel telm ext pág págs trav urb edif freg pe".split(" ");
const LETRA = /[A-Za-zÀ-ÖØ-öø-ÿŒœŠšŽž]/;
/* \u0004 é a chamada da nota de rodapé. Os espaços fixos não separam linhas, mas separam palavras */
const ABRE = /^[«“"'‘(\[]+/, FECHA = /[»”"'’)\],.;:!?…\u0004]+$/, FIXOS = /[\u00A0\u202F\u2007]/;
const pedacos = w => { const r = []; let s = 0; for (let i = 0; i <= w.t.length; i++) if (i === w.t.length || FIXOS.test(w.t.charAt(i))) { if (i > s) r.push({ a: w.a + s, b: w.a + i - 1, t: w.t.slice(s, i) }); s = i + 1; } return r; };
const nucleo = t => t.replace(ABRE, "").replace(FECHA, "");

/* A quebra entre duas palavras seguidas é proibida? Devolve o motivo ou "" */
function liga(a, b, pequenas) {
  a = a.split(FIXOS).filter(Boolean).pop() || a; b = b.split(FIXOS).filter(Boolean)[0] || b;
  if (/^[–—-]$/.test(b)) return "travessão no início da linha";
  if (/^[%‰€$£°º.,;:!?…»”)\]]+$/.test(b)) return "sinal separado do que o antecede";
  if (/^[«“(\[]+$/.test(a)) return "sinal separado do que se segue";
  const n = a.replace(ABRE, "");
  if (pequenas.has(n.toLowerCase())) return "palavra pequena no fim da linha";
  if (/^(n\.?[ºª]|N\.?[ºª]|St\.ª|Eng\.ª|Prof\.ª|Dr\.ª|Sr\.ª)$/.test(n)) return "abreviatura separada";
  if (/\.$/.test(n)) {
    const s = n.slice(0, -1);
    if (ABREV.includes(s.toLowerCase()) && (s.length > 1 || /^[SDnpR]$/.test(s))) return "abreviatura separada do nome";
    if (/^[A-ZÀ-Ý]$/.test(s) && /^[A-ZÀ-Ý]/.test(b)) return "inicial separada do nome";
  }
  if (/^\d[\d.,]*[ºª]?$/.test(n) && !/[.,]$/.test(n)) {
    const c = b.replace(ABRE, ""), ano = /^(19|20)\d\d$/.test(n);
    if (/^\d{3}([.,;:]|$)/.test(c) && !ano) return "número partido";
    if (LETRA.test(c.charAt(0)) && (!ano || /^de$/i.test(c))) return "número separado do que conta";
  }
  if (/^[IVXLCDM]+[.,;:!?)»”]*$/.test(b) && (/^s[ée]c/i.test(n) || /^[A-ZÀ-Ý][a-zà-ÿ]+$/.test(n))) return "numeração separada do nome";
  return "";
}

/* Palavras de um troço [a, b] do texto. Só o espaço normal separa */
function palavras(texto, a, b) {
  const r = [];
  for (let i = a; i <= b;) {
    while (i <= b && texto.charAt(i) === " ") i++;
    if (i > b) break;
    const s = i;
    while (i <= b && texto.charAt(i) !== " ") i++;
    r.push({ a: s, b: i - 1, t: texto.slice(s, i) });
  }
  return r;
}

/* Parte da palavra que pode ser hifenizada: { d: desvio, t } ou null (nomes, siglas, números, endereços) */
/* nomes = false: os nomes próprios também podem partir. As siglas nunca */
function hifenizavel(tok, nomes) {
  const d = (ABRE.exec(tok) || [""])[0].length, t = nucleo(tok);
  if (t.length < 4 || !(nomes === false ? /^[A-ZÀ-ÖØ-ÞŒŠŽ]?[a-zà-öø-ÿœšž\u00AD]+(-[A-ZÀ-ÖØ-ÞŒŠŽ]?[a-zà-öø-ÿœšž\u00AD]*)*$/ : /^[a-zà-öø-ÿœšž][a-zà-öø-ÿœšž\u00AD-]*$/).test(t)) return null;
  return { d, t };
}

/* Palavras que não se partem: estrangeirismos. Cada pessoa pode juntar os nomes próprios do seu trabalho.
   Uma entrada com espaço ("Casa Nova") fica toda na mesma linha */
const INTEIRAS = "website websites streaming podcast podcasts hashtag hashtags newsletter newsletters smartphone feedback briefing branding coworking startup startups lettering merchandising offline trailer playlist layout layouts template templates moodboard brainstorming workflow dashboard e-mail e-mails wi-fi".split(" ");

/* definições de origem. null = o que a margem escolhida disser */
const ORIGEM = { margem: "equilibrada", partir: true, nomes: true, prof: null, ritmo: null, primLonga: false, esp: 0, letras: 0, antes: 2, depois: 3, minPal: 4, seguidos: 2, fixar: "fluido", pequenas: PEQUENAS.join(", "), inteiras: INTEIRAS.join(", ") };
const listaDe = v => Array.isArray(v) ? v : v instanceof Set ? [...v] : String(v || "").split(/[,;\n]+/).map(x => x.trim().toLowerCase().replace(/\s+/g, " ")).filter(Boolean);
function completa(o) {
  if (o && o.pronto) return o; const r = { ...ORIGEM, ...(o instanceof Set ? { pequenas: o } : o) }, i = listaDe(r.inteiras);
  r.pequenas = new Set(listaDe(r.pequenas)); r.inteiras = new Set(i.filter(x => !x.includes(" "))); r.juntos = i.filter(x => x.includes(" ")).map(x => x.split(" ")); r.pronto = true; return r;
}

const PERFIS = {
  suave: { prof: 4, ritmo: "livre", hifen: 12, linha: d => .5 * d * d, viz: d => .25 * d * d, escada: 4 },
  equilibrada: { prof: 9, ritmo: "livre", hifen: 34, linha: d => .03 * d * d + (d > 9 ? .9 * (d - 9) ** 2 : 0), viz: d => d < 1.5 ? 4 : d > 9 ? .6 * (d - 9) ** 2 : 0, escada: 10 },
  viva: { prof: 17, ritmo: "alternado", hifen: 60, linha: d => d > 17 ? .9 * (d - 17) ** 2 : 0, viz: d => d < 6 ? 1.3 * (6 - d) ** 2 : d > 15 ? .6 * (d - 15) ** 2 : 0, escada: 26 }
};
/* profundidade e ritmo escolhidos à mão esticam ou trocam a forma da margem */
function perfil(o) {
  const b = PERFIS[o.margem] || PERFIS.equilibrada, f = o.ritmo && o.ritmo !== b.ritmo ? (o.ritmo === "alternado" ? PERFIS.viva : PERFIS.equilibrada) : b, prof = o.prof || b.prof, k = prof / b.prof, kv = prof / f.prof, alt = f.ritmo === "alternado";
  return { hifen: b.hifen, linha: d => b.linha(d / k), viz: d => f.viz(d / kv), escada: f.escada, alvos: alt ? [1.5, prof * .7] : [Math.min(3, prof * .4)] };
}

/* motivo que impede partir depois de cada palavra (ou "") */
function motivosDe(ps, o, cabe) {
  const m = ps.map((w, k) => ps[k + 1] ? liga(w.t, ps[k + 1].t, o.pequenas) : "");
  if (o.juntos.length) { const n = [], de = []; ps.forEach((w, k) => pedacos(w).forEach(x => { n.push(nucleo(x.t).toLowerCase()); de.push(k); })); o.juntos.forEach(j => { for (let k = 0; k + j.length <= n.length; k++) if (j.every((x, i) => n[k + i] === x) && (!cabe || cabe(ps[de[k]].a, ps[de[k + j.length - 1]].b))) for (let i = de[k]; i < de[k + j.length - 1]; i++) m[i] = m[i] || "nome separado em duas linhas"; }); }
  return m;
}

/* peso de cada linha a mais: num texto já paginado, crescer empurra páginas */
const POUPA = 100;
/* p: { texto, larg[], corpo[], W, W1, hifW, preso[] (sem quebra já existente) }   o: definições (ver ORIGEM) + silabas: Map
   Devolve { linhas, presos: [[a, b]], base: [[a, b]], falhas: [{ pos, motivo }] } ou null se não houver solução.
   Cada linha pode trazer e (espaços) e l (letras), em milésimos de eme */
function calcula(p, o) {
  o = completa(o); const { texto } = p, saida = { linhas: [], base: [], extra: [], falhas: [] };
  let a = 0, prim = true;
  for (let i = 0; i <= texto.length; i++) if (i === texto.length || texto.charAt(i) === "\n") {
    if (i > a) { const s = troco(p, o, a, i - 1, prim ? p.W1 : p.W, prim); if (!s) return null; for (const k in saida) saida[k].push(...s[k]); }
    else if (i < texto.length) saida.linhas.push({ a, b: a, d: 100, prox: i + 1 });
    if (saida.linhas.length) saida.linhas[saida.linhas.length - 1].prox = i + 1;
    a = i + 1; prim = false;
  }
  saida.base = junta(saida.base); saida.presos = junta(saida.base.concat(saida.extra)); delete saida.extra;
  return saida;
}

function junta(rs) {
  const r = []; rs.slice().sort((x, y) => x[0] - y[0] || x[1] - y[1]).forEach(([a, b]) => { const u = r[r.length - 1]; if (u && a <= u[1]) u[1] = Math.max(u[1], b); else r.push([a, b]); });
  return r;
}

function troco(p, o, c0, c1, W1, inicio) {
  const { texto, larg, W, hifW } = p, ps = palavras(texto, c0, c1), pf = perfil(o), tolG = W * .002 + .15, tol = .08, final = o.fixar === "final", folga = o.esp > 0 || o.letras > 0;
  if (!ps.length) return { linhas: [{ a: c0, b: c1, d: 100 }], base: [], extra: [], falhas: [] };
  const C = [0], Ce = [0], Cl = [0], pr = p.preso || [];
  for (let i = c0; i <= c1; i++) { const z = i - c0, k = folga ? p.corpo[i] / 1000 : 0, e = /[ \u00A0]/.test(texto.charAt(i)); C.push(C[z] + larg[i]); Ce.push(Ce[z] + (e ? k : 0)); Cl.push(Cl[z] + (e ? 0 : k)); }
  const soma = (V, a, b) => V[b + 1 - c0] - V[a - c0], mede = (a, b) => soma(C, a, b), flex = (a, b) => folga ? o.esp * soma(Ce, a, b) + o.letras * soma(Cl, a, b) : 0;
  const motivos = motivosDe(ps, o, (a, b) => mede(a, b) < W * .45);
  /* sítios possíveis para partir. nao: o InDesign podia partir ali, mas as definições não deixam */
  const Q = [], base = [];
  ps.forEach((w, k) => {
    /* um espaço fixo junta várias palavras numa só unidade, mas cada uma pode partir por sílabas */
    let pts = [], presa = false;
    pedacos(w).forEach(x => {
      const inteira = /[-‐–—\/\u00AD]/.test(x.t.slice(1, -1)), h = hifenizavel(x.t, o.nomes), mao = !!h && h.t.includes("\u00AD"); let v = null;
      if (h && o.inteiras.has(h.t.toLowerCase())) v = null;
      else if (h && o.partir) v = o.silabas.get(h.t) || (inteira ? null : []);
      else if (mao) v = [...h.t].map((c, i) => c === "\u00AD" ? i + 1 : 0).filter(Boolean);
      else if (!inteira) v = [];
      if (!v) presa = true; else v.forEach(n => pts.push({ x, h, n, mao }));
    });
    if (presa) { if (w.b > w.a && mede(w.a, w.b) < W * .6) base.push([w.a, w.b]); pts = []; }
    /* espaço preso à mão: a unidade tem de ficar presa desde a primeira letra, senão o InDesign também se perde */
    const s = ps[k + 1], dela = s && pr[s.a - 1]; if (dela) base.push([w.a, s.a]);
    if (motivos[k] || dela) pts = []; /* ligada à seguinte: fica presa inteira. Com um intervalo solto a meio, o InDesign perde-se */
    pts.forEach(({ x, h, n, mao }) => {
      const q = x.a + h.d + n, fora = h.t.length - n, comp = h.t.charAt(n) === "-"; if (q > x.b || pr[q - 1] && pr[q]) return;
      Q.push({ fim: q - 1, ini: q, h: 1, nao: !comp && !mao && (n < o.antes || fora < o.depois || h.t.length < o.minPal), feio: (n < 3 || fora < 3) && !h.t.includes("-") ? 25 : 0 });
    });
    if (!s || dela) return;
    Q.push({ fim: w.b, ini: s.a, h: 0, w: k, mot: motivos[k] });
  });
  const n = Q.length; Q.push({ fim: c1, ini: c1 + 1, h: 0, ult: 1 });
  const E = Q.map(() => new Map()), arranque = new Map([["", { c: 0, d: -1, s: 0, r: 0, i: -2 }]]);
  const poe = (j, ch, S) => { const m = E[j].get(ch); if (!m || m.c > S.c) E[j].set(ch, S); };
  for (let i = -1; i < n; i++) {
    const ant = i < 0 ? arranque : E[i]; if (!ant.size) continue;
    const ini = i < 0 ? ps[0].a : Q[i].ini, L = i < 0 ? W1 : W, cabe = [];
    for (let j = i + 1; j <= n; j++) { const m = mede(ini, Q[j].fim); if (m - flex(ini, Q[j].fim) > L + tol) break; cabe.push([j, m + (Q[j].h ? hifW : 0)]); }
    /* na última linha cabe tudo: não há mais nada a decidir */
    const u = cabe[cabe.length - 1];
    if (u && u[0] === n && u[1] <= L - tol) {
      const pc = u[1] / L * 100, x = i < 0 ? 0 : (pc < 12 || texto.slice(ini, c1 + 1).trim().length <= 6 ? 120 : pc < 25 ? 10 : 0) + (Q[i].h ? 80 : 0);
      ant.forEach(S => poe(n, "" + i, { c: S.c + x, d: 100 - pc, s: 0, r: 0, i, de: S }));
      continue;
    }
    for (let z = cabe.length - 1; z >= 0; z--) {
      const [j, v] = cabe[z], q = Q[j]; if (q.ult || q.nao) continue;
      const d = (L - v) / L * 100, f = flex(ini, q.fim) / L * 100, min = (q.h ? tolG : tol) / L * 100; if (d + f < min) continue; if (d > 45 && z < cabe.length - 12) break;
      const ops = d >= min ? [d] : []; if (f > 0) pf.alvos.forEach(x => { const y = Math.min(d + f, Math.max(d - f, min, x)); if (!ops.some(w => Math.abs(w - y) < .05)) ops.push(y); });
      ops.forEach((y, op) => {
        /* o que ainda caberia a seguir tem de ficar preso; com Shift + Enter não é preciso */
        const dep = [], r0 = y / 100 * L; let ma = 0, certos = 0;
        if (!final || q.h) for (let x = j + 1; x <= n; x++) { const g = mede(q.ini, Q[x].fim) + (q.h ? -hifW : mede(q.fim + 1, q.ini - 1)); if (g - flex(q.ini, Q[x].fim) > r0 + tolG * 4) break; /* folga: prender o que quase cabe não custa nada */ if (x === n && g <= r0 + tolG) { ma = 1; break; } if (!Q[x].mot) { dep.push(x); if (g - flex(q.ini, Q[x].fim) <= r0 + tolG) certos = dep.length; } }
        if (ma) return;
        /* as que quase cabem prendem-se também, por segurança, mas só se isso não impedir a linha seguinte */
        (certos < dep.length ? [dep, dep.slice(0, certos)] : [dep]).forEach((pd, seg) => {
          const ate = pd.length ? pd[pd.length - 1] : -1; if (q.h && ate >= 0 && Q[ate].ini < q.ini + 2) return;
          let cl = Math.min(pf.linha(y), 2500) + (q.mot ? 5000 : 0) + (q.h ? pf.hifen + q.feio : 0) + pd.length + (o.poupa === undefined ? POUPA : o.poupa) + seg * 60 + (f > 0 ? 4 * ((y - d) / f) ** 2 : 0);
          if (i < 0 && inicio && o.primLonga && y > 2) cl += Math.min(3 * (y - 2) ** 2, 1500);
          ant.forEach(S => {
            if (S.ate >= j) return; /* esta quebra está presa pela linha anterior */
            let c = S.c + cl, s = 0; const r = q.h ? S.r + 1 : 0;
            if (S.d >= 0) { const e = y - S.d; c += Math.min(pf.viz(Math.abs(e)), 800); s = Math.abs(e) > 1.5 ? Math.sign(e) : 0; if (s && s === S.s) c += pf.escada; }
            if (r > o.seguidos) c += 2500; else if (r > 1) c += 25;
            poe(j, i + ":" + op + ":" + seg, { c, d: y, s, r, i, de: S, dep: pd, ate, aj: (d - y) / 100 * L, ini });
          });
        });
      });
    }
  }
  let S = null; E[n].forEach(x => { if (!S || x.c < S.c) S = x; });
  if (!S) return null;
  const linhas = [], extra = [], falhas = [], partidas = new Set();
  for (let j = n; j >= 0; j = S.i, S = S.de) {
    const q = Q[j], l = { a: S.i < 0 ? ps[0].a : Q[S.i].ini, b: q.fim, d: S.d, h: !!q.h, prox: q.ini };
    if (S.aj) { const e = soma(Ce, l.a, l.b), t = soma(Cl, l.a, l.b), lim = (v, m) => Math.max(-m, Math.min(m, v)); l.e = e ? lim(S.aj / e, o.esp) : 0; l.l = t ? Math.round(lim((S.aj - l.e * e) / t, o.letras)) : 0; l.e = Math.round(l.e); }
    linhas.unshift(l);
    if (S.dep && S.dep.length) extra.push([q.ini + (q.h ? 1 : 0), Math.min(c1, Q[S.dep[S.dep.length - 1]].ini)]);
    if (q.mot) { falhas.unshift({ pos: q.fim, motivo: q.mot }); partidas.add(j); }
  }
  Q.forEach((q, j) => { if (q.mot && !partidas.has(j)) base.push([ps[q.w].a, q.ini]); });
  return { linhas, base, extra, falhas };
}

/* Regras por cumprir em linhas que já existem. ini: índices onde começa cada linha */
function verifica(texto, ini, o) {
  o = completa(o); const r = [], onde = new Map(); let a = 0;
  for (let i = 0; i <= texto.length; i++) if (i === texto.length || texto.charAt(i) === "\n") { if (i > a) { const ps = palavras(texto, a, i - 1), m = motivosDe(ps, o); ps.forEach((w, k) => { if (m[k]) onde.set(ps[k + 1].a, { pos: w.b, motivo: m[k] }); }); } a = i + 1; }
  ini.forEach((i, k) => { if (k && onde.has(i)) r.push({ ...onde.get(i), linha: k - 1 }); });
  return r;
}
/* Exame completo, para "Só verificar" */
function examina(texto, ini, o) {
  o = completa(o); const r = verifica(texto, ini, o); let seg = 0;
  for (let k = 1; k < ini.length; k++) {
    const i = ini[k], c = texto.charAt(i - 1); if (/[ \n]/.test(c)) { seg = 0; continue; }
    const a = Math.max(texto.lastIndexOf(" ", i - 1), texto.lastIndexOf("\n", i - 1)) + 1, w = pedacos({ a, t: texto.slice(a).split(/[ \n]/)[0] }).find(x => i - 1 <= x.b) || { t: "" }, h = hifenizavel(w.t, o.nomes), poe = m => r.push({ pos: i - 1, motivo: m, linha: k - 1 });
    if (/[\/–—]/.test(c)) { seg = 0; continue; }
    seg++; if (c === "-") poe("hífen por repetir na linha seguinte"); else if (!h) poe("nome, sigla ou número partido"); else if (o.inteiras.has(h.t.toLowerCase())) poe("palavra da lista partida");
    if (seg === o.seguidos + 1) poe("mais de " + o.seguidos + (o.seguidos === 1 ? " hífen seguido" : " hífenes seguidos"));
  }
  if (ini.length > 1) { const u = texto.slice(ini[ini.length - 1]).trim(); if (u && u.length <= 6) r.push({ pos: texto.trimEnd().length - 1, motivo: "última linha muito curta", linha: ini.length - 1 }); }
  return r.sort((x, y) => x.linha - y.linha);
}

/* Conforto de leitura de um estilo. x: { letras, palavras (medianas por linha), corpo, entre, just: null ou { pal: [mín, desejado, máx], let, gli, hif, seguidos, linhaALinha } }
   Não há número ideal de letras por linha: só os extremos são maus. Os limites são prudência, não lei (Tinker não viu diferença entre cerca de 38 e 83 em corpo 10 com 12 de entrelinha).
   Texto justificado: abaixo de 45 letras, à esquerda; entre 45 e 55, decide a prova */
const LEITURA = { min: 38, just: 45, prova: 55, max: 75, entreMin: 1.2, entreMax: 1.5 };
function leitura(x) {
  const r = [], e = x.entre / x.corpo, j = x.just, pc = v => Math.round(v * 100) + "%";
  if (x.letras > LEITURA.max) r.push("linha longa: custa mais encontrar a linha seguinte. Estreita a coluna, aumenta o corpo ou abre a entrelinha");
  else if (j && x.letras < LEITURA.just) r.push("linha curta para texto justificado: abre buracos. Alinha à esquerda ou alarga a coluna");
  else if (j && x.letras < LEITURA.prova) r.push("linha no limite para texto justificado: procura buracos na prova impressa. Se os houver, alinha à esquerda");
  else if (x.letras < LEITURA.min) r.push("linha curta: muitas mudanças de linha. Serve para textos breves; em texto corrido, alarga a coluna");
  if (e < LEITURA.entreMin - .005) r.push("entrelinha apertada (" + pc(e) + " do corpo): sobe para 120% a 145%"); else if (e > LEITURA.entreMax + .005) r.push("entrelinha muito aberta (" + pc(e) + " do corpo)");
  if (j) {
    if (j.linhaALinha) r.push("compositor de linha a linha: em texto justificado usa o Adobe Paragraph Composer");
    if (j.pal[2] > 133 || j.pal[0] < 75) r.push("espaço entre palavras com limites largos: experimenta 80, 100 e 125%");
    if (j.let[0] === j.let[2] && j.gli[0] === j.gli[2]) r.push("só o espaço entre palavras varia: experimenta letras -2, 0 e 2% e glifos 99, 100 e 101%");
    if (!j.hif) r.push("texto justificado sem hifenização: abre buracos"); else if (!j.seguidos || j.seguidos > 3) r.push("sem limite de hífenes seguidos: usa 2");
  }
  return r;
}

/* Leva um intervalo do texto antigo para o texto editado (compara início e fim iguais) */
function transpoe(velho, novo, rs) {
  if (velho === novo) return rs;
  const mx = Math.min(velho.length, novo.length); let i = 0, f = 0;
  while (i < mx && velho.charAt(i) === novo.charAt(i)) i++;
  while (f < mx - i && velho.charAt(velho.length - 1 - f) === novo.charAt(novo.length - 1 - f)) f++;
  const D = novo.length - velho.length, lim = velho.length - f;
  return rs.map(([a, b]) => [a < i ? a : a >= lim ? a + D : i, b < i ? b : b >= lim ? b + D : novo.length - f - 1]).filter(([a, b]) => a <= b);
}
const parecido = (x, y) => { const m = Math.min(x.length, y.length); let i = 0, f = 0; while (i < m && x[i] === y[i]) i++; while (f < m - i && x[x.length - 1 - f] === y[y.length - 1 - f]) f++; return (i + f) / Math.max(x.length, y.length, 1); };

/* Emparelha registos com parágrafos: primeiro os iguais, por ordem; depois os editados, entre vizinhos certos */
function emparelha(regs, textos) {
  const r = new Map(), onde = new Map(); textos.forEach((t, i) => { if (!onde.has(t)) onde.set(t, []); onde.get(t).push(i); });
  const de = regs.map(g => { const l = onde.get(g.t); if (!l || !l.length) return -1; const i = l.shift(); r.set(i, { g, igual: true }); return i; });
  regs.forEach((g, k) => {
    if (de[k] >= 0) return;
    let x = -1, y = textos.length; for (let q = k - 1; q >= 0; q--) if (de[q] >= 0) { x = de[q]; break; } for (let q = k + 1; q < regs.length; q++) if (de[q] >= 0) { y = de[q]; break; }
    let m = -1, v = .5; for (let i = x + 1; i < y; i++) if (!r.has(i)) { const s = parecido(g.t, textos[i]); if (s >= v && (m < 0 || s > v)) { v = s; m = i; } }
    if (m >= 0) { de[k] = m; r.set(m, { g, igual: false }); }
  });
  return r;
}
module.exports = { PEQUENAS, INTEIRAS, ORIGEM, PERFIS, completa, examina, liga, palavras, hifenizavel, calcula, verifica, junta, transpoe, emparelha, nucleo, FIXOS, leitura };
