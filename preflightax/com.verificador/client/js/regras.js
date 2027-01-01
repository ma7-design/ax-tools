/* Motor de regras (avaliador puro) — a única definição de cada regra.
   Recebe o perfil de destino e uma lista de FACTOS recolhidos pelos coletores
   (InDesign, Illustrator, PDF) e devolve os ACHADOS agrupados por área, na
   mesma forma que o painel desenha. Sem DOM, testável isoladamente. */
(function (g) {
  "use strict";

  function avaliar(perfil, factos) {
    var areas = {};
    var paginasDoc = 0;
    function add(area, ach) { (areas[area] = areas[area] || []).push(ach); }
    factos = factos || [];

    for (var i = 0; i < factos.length; i++) {
      var f = factos[i];
      switch (f.tipo) {

        case "sangria":
          if (perfil.sangria > 0) {
            var lados = [["topo", f.top], ["baixo", f.bottom], ["esquerda", f.left], ["direita", f.right]];
            var faltam = [];
            for (var s = 0; s < lados.length; s++) {
              if ((lados[s][1] || 0) < perfil.sangria - 0.01) faltam.push(lados[s][0]);
            }
            if (faltam.length) {
              add("Documento / Sangria", {
                sev: "erro", titulo: "Sangria insuficiente", loc: "Documento",
                desc: "O destino pede " + perfil.sangria + " mm; em falta em: " + faltam.join(", ") + ".",
                corrigir: true, acao: "Define a sangria do documento para " + perfil.sangria + " mm em todos os lados. Reversível.",
                fix: { tipo: "sangriaDoc", nome: String(perfil.sangria) }, ver: { tipo: "sangria", nome: "" }
              });
            }
          }
          break;

        case "perfilDoc":
          if (f.espaco === "RGB" && !perfil.aceitaRGB) {
            add("Documento / Sangria", {
              sev: "aviso", titulo: "Documento em RGB", loc: "Documento",
              desc: "O destino é CMYK. Confirmar o perfil de cor.",
              corrigir: true, acao: "Muda o modo de cor do documento para CMYK (perfil do destino). Rever cores depois.",
              fix: { tipo: "docParaCMYK", nome: "" }, ver: { tipo: "documento", nome: "" }
            });
          }
          break;

        case "fonte":
          if (f.estado === "indisponivel" || f.estado === "substituida") {
            add("Fontes", {
              sev: "erro", titulo: "Fonte " + (f.estado === "substituida" ? "substituída" : "em falta"),
              loc: f.nome, desc: "A fonte não está disponível — o texto pode mudar.", corrigir: false,
              acao: "Instala ou volta a ativar a fonte «" + f.nome + "» no computador e verifica outra vez. Se não a tiveres, «Alterar» abre a troca de fonte (no Illustrator pergunta-te o nome da fonte nova, por exemplo «Myriad Pro Regular») e troca-a em todo o texto.",
              fix: { tipo: "fonteProcurar", nome: f.nome }, ver: { tipo: "fonte", nome: f.nome }
            });
          } else if (f.fontType && /type\s*1|postscript/i.test(f.fontType)) {
            add("Fontes", {
              sev: "erro", titulo: "Fonte Type 1 (PostScript)", loc: f.nome,
              desc: "A Adobe deixou de suportar Type 1. Substituir por OpenType.", corrigir: false,
              acao: "Substitui a «" + f.nome + "» por uma versão OpenType da mesma letra. «Alterar» abre o «Procurar fonte» para fazeres a troca.",
              fix: { tipo: "fonteProcurar", nome: f.nome }, ver: { tipo: "fonte", nome: f.nome }
            });
          }
          break;

        case "ligacao":
          if (f.estado === "falta" || f.estado === "desatualizada") {
            add("Imagens", {
              sev: "erro", titulo: f.estado === "falta" ? "Imagem em falta" : "Imagem desatualizada",
              loc: f.nome + (f.pagina ? " · " + f.pagina : ""),
              desc: f.estado === "falta" ? "O ficheiro foi movido ou apagado." : "O original mudou depois de colocado.",
              corrigir: false,
              acao: f.estado === "falta"
                ? "«Alterar» pede-te o ficheiro de «" + f.nome + "» e volta a ligá-lo."
                : "«Alterar» atualiza a imagem «" + f.nome + "» para a versão mais recente do ficheiro.",
              fix: { tipo: "ligacao", nome: f.nome }, ver: { tipo: "ligacao", nome: f.nome }
            });
          }
          break;

        case "imagem":
          if (f.ppi && perfil.ppiErro) {
            var loc = f.nome + (f.pagina ? " · " + f.pagina : "");
            if (f.ppi < perfil.ppiErro) {
              add("Imagens", { sev: "erro", titulo: "Resolução a " + Math.round(f.ppi) + " ppi", loc: loc,
                desc: "Abaixo de " + perfil.ppiErro + " ppi. Vai sair com falta de definição.", corrigir: false,
                acao: "Substitui por uma imagem com mais resolução (≥ " + perfil.ppiErro + " ppi no tamanho final). Ampliar a que tens não resolve. «Alterar» pede-te a nova imagem.",
                fix: { tipo: "ligacaoSubstituir", nome: f.nome }, ver: { tipo: "ligacao", nome: f.nome } });
            } else if (f.ppi < perfil.ppiAviso) {
              add("Imagens", { sev: "aviso", titulo: "Resolução a " + Math.round(f.ppi) + " ppi", loc: loc,
                desc: "Abaixo do recomendado (" + perfil.ppiAviso + " ppi).", corrigir: false,
                acao: "Se der, usa uma imagem com ≥ " + perfil.ppiAviso + " ppi no tamanho final, para ficar bem nítida. «Alterar» pede-te a nova imagem.",
                fix: { tipo: "ligacaoSubstituir", nome: f.nome }, ver: { tipo: "ligacao", nome: f.nome } });
            } else if (f.ppi > 450) {
              add("Imagens", { sev: "aviso", titulo: "Resolução a " + Math.round(f.ppi) + " ppi", loc: loc,
                desc: "Acima de 450 ppi — ficheiro desnecessariamente pesado.", corrigir: false,
                acao: "Opcional: podes baixar a imagem para ~300 ppi para aliviar o ficheiro. «Alterar» pede-te a versão mais leve.",
                fix: { tipo: "ligacaoSubstituir", nome: f.nome }, ver: { tipo: "ligacao", nome: f.nome } });
            }
          }
          break;

        case "corDireta":
          // O destino manda: offset/impressão → quadricromia (CMYK); web/redes → RGB.
          var drParaRGB = !!perfil.exigeRGB;
          add("Cor", {
            sev: "aviso", titulo: "Cor direta: " + f.nome, loc: "Amostras",
            desc: drParaRGB
              ? "Para web/redes a cor deve ser RGB — a cor direta (Pantone) não serve para ecrã."
              : "Se o trabalho é só a quatro cores, converter em processo.",
            corrigir: true,
            acao: drParaRGB
              ? "Converte " + f.nome + " em RGB. A cor pode mudar — rever depois."
              : "Converte " + f.nome + " em quadricromia. A cor pode mudar — rever depois.",
            fix: { tipo: drParaRGB ? "corDiretaParaRGB" : "corDiretaParaProcesso", nome: f.nome },
            ver: { tipo: "amostra", nome: f.nome }
          });
          break;

        case "corSemGlobal":
          add("Cor", {
            sev: "sugestao",
            titulo: f.n === 1 ? "1 cor sem «Global»" : (f.n + " cores sem «Global»"),
            loc: "Amostras",
            desc: "Há cores de processo (CMYK/RGB) sem o «Global» ligado. Com o «Global» ligado, mexer na cor muda em todos os objetos — tal como no InDesign.",
            corrigir: true,
            acao: "Liga o «Global» em todas as cores de processo e liga os objetos a essas amostras. As cores diretas/Pantone e as do sistema ficam como estão.",
            fix: { tipo: "corParaGlobal" }, ver: { tipo: "semGlobal", nome: "" }
          });
          break;

        case "corRGB":
          if (!perfil.aceitaRGB) {
            add("Cor", {
              sev: "aviso", titulo: "Cor em RGB: " + f.nome, loc: "Amostras",
              desc: "Num trabalho de impressão (CMYK) a cor RGB vai ser convertida. Para gráfica não deve ir em RGB.",
              corrigir: true, acao: "Converte «" + f.nome + "» para CMYK, na própria amostra do documento. Rever a cor depois.",
              fix: { tipo: "corParaCMYK", nome: f.nome }, ver: { tipo: "amostra", nome: f.nome }
            });
          }
          break;

        case "pretoFalso":
          if (!perfil.aceitaRGB) {
            add("Cor", {
              sev: "aviso", titulo: "Preto falso: «" + f.nome + "»", loc: "Amostras",
              desc: "Preto (ou quase) em RGB. Na impressão o preto deve ser K100 — o preto rico/RGB desregista e suja.",
              corrigir: true, acao: "Une «" + f.nome + "» ao preto verdadeiro [Black] (K100). Reversível.",
              fix: { tipo: "pretoParaK100", nome: f.nome }, ver: { tipo: "amostra", nome: f.nome }
            });
          }
          break;

        case "corCMYK":
          if (perfil.exigeRGB) {
            add("Cor", {
              sev: "aviso", titulo: "Cor em CMYK: " + f.nome, loc: "Amostras",
              desc: "Para web/redes (sRGB) a cor deve ser RGB. O CMYK aqui vai ser convertido.",
              corrigir: true, acao: "Converte «" + f.nome + "» para RGB, na própria amostra do documento. Rever a cor depois.",
              fix: { tipo: "corParaRGB", nome: f.nome }, ver: { tipo: "amostra", nome: f.nome }
            });
          }
          break;

        case "limparCores":
          add("Cor", {
            sev: "sugestao", titulo: "Eliminar amostras de cor não usadas", loc: "Amostras",
            desc: "Remove as cores que não estão a ser usadas no documento.",
            corrigir: true, acao: "Remove as amostras que não estão a ser usadas no documento. Reversível com Cmd+Z.",
            fix: { tipo: "limparCoresNaoUsadas" }, ver: { tipo: "naoUsadas", nome: "" }
          });
          break;

        case "unirPretos":
          add("Cor", {
            sev: "sugestao", titulo: "Unir os pretos num só (K100)", loc: "Amostras",
            desc: "Há " + (f.n || "vários") + " pretos no documento. Para gráfica o preto deve ser um só, K100 — vários pretos sujam e desregistam na impressão.",
            corrigir: true,
            acao: "Junta todos os pretos (ricos/globais) num único preto K100. Muda a cor nos objetos, como no InDesign. Reversível com Cmd+Z.",
            fix: { tipo: "unirPretos" }, ver: { tipo: "pretos", nome: "" }
          });
          break;

        case "overset":
          add("Documento / Sangria", {
            sev: "erro", titulo: "Texto em excesso (overset)", loc: f.pagina ? f.pagina : (f.onde || "Documento"),
            desc: "Há texto que não cabe na caixa.", corrigir: false,
            acao: "Aumenta a caixa de texto, ou reduz/corta o texto, até deixar de haver texto escondido. «Alterar» aumenta a caixa até caber o texto.",
            fix: { tipo: "oversetAjustar", nome: (f.historia != null ? String(f.historia) : "") },
            ver: { tipo: "overset", nome: (f.historia != null ? String(f.historia) : "") }
          });
          break;

        case "tac":
          if (perfil.tacErro) {
            if (f.valor > perfil.tacErro) {
              add("Cor", { sev: "erro", titulo: "Cobertura de tinta a " + f.valor + "%: «" + f.nome + "»", loc: "Amostras",
                desc: "Acima de " + perfil.tacErro + "%. Pode borratar e secar mal.", corrigir: false,
                acao: "Baixa a mistura de «" + f.nome + "» para a soma de C+M+Y+K ficar abaixo de " + perfil.tacAviso + "%. «Alterar» tira cor a C, M e Y na mesma proporção e mantém o preto.",
                fix: { tipo: "tacReduzir", nome: perfil.tacAviso + "|" + f.nome }, ver: { tipo: "amostra", nome: f.nome } });
            } else if (f.valor > perfil.tacAviso) {
              add("Cor", { sev: "aviso", titulo: "Cobertura de tinta a " + f.valor + "%: «" + f.nome + "»", loc: "Amostras",
                desc: "Acima de " + perfil.tacAviso + "% (recomendado para este destino).", corrigir: false,
                acao: "Se puderes, baixa «" + f.nome + "» abaixo de " + perfil.tacAviso + "% de soma de tintas. «Alterar» tira cor a C, M e Y na mesma proporção e mantém o preto.",
                fix: { tipo: "tacReduzir", nome: perfil.tacAviso + "|" + f.nome }, ver: { tipo: "amostra", nome: f.nome } });
            }
          }
          break;

        case "linhaFina":
          var digL = !!perfil.exigeRGB;
          add("Linhas e texto", {
            sev: "aviso", titulo: "Linha fina (" + (Math.round(f.pt * 1000) / 1000) + " " + (digL ? "px" : "pt") + ")",
            loc: f.n > 1 ? (f.n + " traços") : "1 traço",
            desc: digL ? "Linha muito fina — no ecrã pode ficar quase invisível." : "Abaixo de 0,125 pt — pode desaparecer na impressão.",
            corrigir: false,
            acao: digL ? "Engrossa o traço para pelo menos 1 px. «Alterar» sobe todos os traços finos para 1 px." : "Engrossa o traço para pelo menos 0,125 pt (0,25 pt fica mais seguro). «Alterar» sobe todos os traços finos para 0,125 pt.",
            fix: { tipo: "linhaFinaSubir", nome: digL ? "1" : "0.125" },
            ver: { tipo: "linhaFina", nome: digL ? "1" : "0.125" }
          });
          break;

        case "corpoMinimo":
          // Ecrã (web/redes) → px, mínimo 12 px. Impressão → pt, mínimo 5 pt.
          var digC = !!perfil.exigeRGB;
          var limC = digC ? 12 : 5;
          if (f.pt < limC) {
            add("Linhas e texto", {
              sev: "erro", titulo: "Texto a " + f.pt + " " + (digC ? "px" : "pt"), loc: "Documento",
              desc: digC ? "Abaixo do mínimo recomendado de 12 px para ecrã." : "Abaixo do corpo mínimo de 5 pt para impressão.",
              corrigir: false,
              acao: digC ? "Aumenta o texto para pelo menos 12 px, para se ler no ecrã. «Alterar» sobe todo o texto pequeno para 12 px." : "Aumenta o texto para pelo menos 5 pt — abaixo disso a gráfica pode não imprimir bem. «Alterar» sobe todo o texto pequeno para 5 pt.",
              fix: { tipo: "textoSubir", nome: String(limC) },
              ver: { tipo: "textoPequeno", nome: String(limC) }
            });
          } else if (!digC && perfil.sangria > 0 && f.pt < 7) {
            // Acima de 5 pt imprime-se bem, mas pode não se ler: a distância de leitura de uma folha na mão
            // (cerca de 40 cm) pede perto de 1,4 mm de altura do x, uns 7 a 8 pt conforme a letra.
            add("Linhas e texto", {
              sev: "sugestao", titulo: "Texto a " + f.pt + " pt: imprime-se, mas custa a ler", loc: "Documento",
              desc: "Abaixo de 7 pt muitas pessoas leem com esforço. Aceita-se em textos legais ou fichas técnicas.",
              corrigir: false,
              acao: "Se for texto para ler, sobe-o para 7 pt ou mais. «Alterar» sobe todo o texto pequeno para 7 pt: confirma depois se coube.",
              fix: { tipo: "textoSubir", nome: "7" },
              ver: { tipo: "textoPequeno", nome: "7" }
            });
          }
          break;

        case "pretoRicoTexto":
          if (!perfil.aceitaRGB) {
            add("Cor", {
              sev: "aviso", titulo: "Preto rico em texto pequeno: «" + f.nome + "»", loc: "Amostras",
              desc: "Em texto pequeno o preto deve ser K100 — o preto rico desregista e suja.",
              corrigir: true,
              acao: "Muda o preto do texto pequeno para K100 (só tinta preta). Reversível.",
              fix: { tipo: "pretoRicoParaK100", nome: "12" },
              ver: { tipo: "pretoRicoTexto", nome: "12" }
            });
          }
          break;

        case "paginas":
          paginasDoc = f.paginas;
          if (perfil.exigeRGB) break; // paginação/cadernos é de impressão — não se aplica a ecrã (web/redes)
          if (f.verificarMultiplo4 && (f.paginas % 4 !== 0)) {
            add("Paginação", {
              sev: "sugestao", titulo: f.paginas + " páginas — não é múltiplo de 4", loc: "Documento",
              desc: "Se for publicação dobrada/agrafada, o total deve ser múltiplo de 4.", corrigir: false,
              acao: "Acrescenta ou tira páginas até o total ser múltiplo de 4 (ex.: 4, 8, 12, 16…). «Alterar» acrescenta as páginas em branco que faltam.",
              fix: { tipo: "paginasCompletar", nome: "4" }, ver: { tipo: "paginas", nome: "" }
            });
          }
          if (f.paginas >= 8 && (f.paginas % 16) !== 0) {
            var cad = Math.floor(f.paginas / 16), resto = f.paginas % 16;
            add("Paginação", {
              sev: "sugestao", titulo: "Cadernos: " + f.paginas + " páginas", loc: "16 por caderno",
              desc: resto === 0
                ? ("= " + cad + " cadernos de 16, divisão certa.")
                : ("= " + cad + " caderno(s) de 16 + " + resto + " páginas (caderno incompleto — confirmar com a gráfica)."),
              corrigir: false,
              acao: "Confirma com a gráfica se o caderno incompleto é aceitável, ou ajusta o número de páginas. «Alterar» acrescenta as páginas em branco para fechar o caderno de 16.",
              fix: { tipo: "paginasCompletar", nome: "16" }, ver: { tipo: "paginas", nome: "" }
            });
          }
          break;

        case "brancoSobreimpressao":
          add("Cor", {
            sev: "erro", titulo: "Branco em sobreimpressão", loc: f.n > 1 ? (f.n + " objetos") : "1 objeto",
            desc: "Objeto branco com sobreimpressão ligada — desaparece na impressão.", corrigir: false,
            acao: "Desliga a sobreimpressão dos objetos brancos (senão desaparecem na impressão). «Alterar» desliga-a em todos.",
            fix: { tipo: "brancoSobreimpressaoOff", nome: "" }, ver: { tipo: "brancoSobreimpressao", nome: "" }
          });
          break;

        case "naoSangra":
          if (perfil.sangria > 0) {
            // InDesign devolve só a contagem (n, já com a sangria do documento); o Illustrator devolve
            // quanto cada elemento passa para lá do limite (extra, em mm) e é aqui que se compara com o destino.
            var nNS = f.n || 0;
            if (f.extra) { nNS = 0; for (var xs = 0; xs < f.extra.length; xs++) { if (f.extra[xs] < perfil.sangria - 0.1) nNS++; } }
            if (nNS > 0) {
              add("Documento / Sangria", {
                sev: "erro", titulo: "Elemento não chega à sangria", loc: nNS > 1 ? (nNS + " elementos") : "1 elemento",
                desc: "Imagem/preenchimento que toca o corte mas não chega ao fim da sangria — pode deixar um fio branco ao cortar.", corrigir: true,
                acao: "Estica a imagem/fundo até ao fim da sangria (" + perfil.sangria + " mm para lá do corte). «Alterar» estica os lados que tocam o corte.",
                fix: { tipo: "naoSangraEsticar", nome: String(perfil.sangria) }, ver: { tipo: "naoSangra", nome: String(perfil.sangria) }
              });
            }
          }
          break;

        case "textoBrancoPequeno":
          if (perfil.brancoMinPt > 0) {
            var pq = f.pts || [], nBP = 0, mBP = perfil.brancoMinPt;
            for (var bp = 0; bp < pq.length; bp++) { if (pq[bp] < mBP - 0.05) nBP++; }
            if (nBP > 0) {
              add("Linhas e texto", {
                sev: "aviso", titulo: "Texto branco muito pequeno", loc: nBP > 1 ? (nBP + " blocos de texto") : "1 bloco de texto",
                desc: "Texto branco (vazado) abaixo de " + mBP + " pt (o mais pequeno tem " + pq[0] + " pt). Sobre fundo de cor, com a mínima falha de registo as letras enchem ou desaparecem.",
                corrigir: true,
                acao: "Aumenta o texto branco para pelo menos " + mBP + " pt (ou usa uma letra mais grossa). «Alterar» sobe todo o texto branco pequeno para " + mBP + " pt.",
                fix: { tipo: "textoBrancoSubir", nome: String(mBP) }, ver: { tipo: "textoBrancoPequeno", nome: String(mBP) }
              });
            }
          }
          break;

        case "margemSeguranca":
          if (perfil.margemSeg > 0) {
            var dist = f.dist || [], perto = [], mSeg = perfil.margemSeg;
            for (var dk = 0; dk < dist.length; dk++) { if (dist[dk] < mSeg - 0.05) perto.push(dist[dk]); }
            if (perto.length) {
              var maisPerto = perto[0];
              add("Documento / Sangria", {
                sev: "aviso", titulo: "Texto muito perto do corte", loc: perto.length > 1 ? (perto.length + " caixas de texto") : "1 caixa de texto",
                desc: "Há texto a menos de " + mSeg + " mm do limite (o mais perto está a " + (Math.round(maisPerto * 10) / 10) + " mm). Na guilhotina pode ser cortado ou ficar encostado.",
                corrigir: true,
                acao: "Afasta o texto para pelo menos " + mSeg + " mm do limite. «Alterar» move cada caixa para dentro da margem, sem a redimensionar.",
                fix: { tipo: "margemAplicar", nome: String(mSeg) }, ver: { tipo: "margemSeguranca", nome: String(mSeg) }
              });
            }
          }
          break;

        case "foraPagina":
          add("Documento / Sangria", {
            sev: "aviso", titulo: "Objetos fora da página", loc: f.n > 1 ? (f.n + " objetos") : "1 objeto",
            desc: "Há objetos esquecidos fora da página (ou da prancheta). Podem aparecer no PDF ou deixar o ficheiro mais pesado.",
            corrigir: true,
            acao: "Se não são precisos, apaga-os. «Alterar» apaga todos os que estão fora (Cmd+Z desfaz). Se algum é uma nota tua, usa «Manter assim».",
            fix: { tipo: "foraApagar", nome: "" }, ver: { tipo: "foraPagina", nome: "" }
          });
          break;

        case "registoUsado":
          add("Cor", {
            sev: "erro", titulo: "Cor [Registo] usada na arte", loc: "Documento",
            desc: "A cor de registo só serve para as marcas de impressão — na arte sai em todas as chapas e satura.",
            corrigir: true,
            acao: "Muda os objetos com cor de registo para K100 (só tinta preta). Reversível.",
            fix: { tipo: "registoParaK100" },
            ver: { tipo: "registo" }
          });
          break;

        case "texto2cores":
          add("Linhas e texto", {
            sev: "aviso", titulo: "Texto a 2+ cores a " + f.pt + " pt", loc: "Documento",
            desc: "Abaixo de 9 pt, texto em duas ou mais cores pode desregistar. Mínimo 9 pt para texto a cores.", corrigir: false,
            acao: "Aumenta o texto a cores para pelo menos 9 pt, ou passa-o a uma só cor (K100). «Alterar» sobe esse texto para 9 pt.",
            fix: { tipo: "texto2coresSubir", nome: "9" }, ver: { tipo: "texto2cores", nome: "9" }
          });
          break;
      }
    }

    // "Eliminar amostras não usadas" primeiro na área Cor: limpar antes de converter, para não converter em vão.
    if (areas["Cor"]) {
      var cor = areas["Cor"], limpar = [], resto = [];
      for (var ci = 0; ci < cor.length; ci++) {
        if (cor[ci].fix && cor[ci].fix.tipo === "limparCoresNaoUsadas") limpar.push(cor[ci]);
        else resto.push(cor[ci]);
      }
      areas["Cor"] = limpar.concat(resto);
    }

    var ordem = ["Cor", "Imagens", "Linhas e texto", "Fontes", "Documento / Sangria", "Paginação", "Lombada", "Exportação"];
    var out = [];
    for (var k = 0; k < ordem.length; k++) { if (areas[ordem[k]]) out.push({ area: ordem[k], achados: areas[ordem[k]] }); }
    for (var a in areas) { if (areas.hasOwnProperty(a) && ordem.indexOf(a) < 0) out.push({ area: a, achados: areas[a] }); }
    // Lombada: calculadora, só para documentos com miolo (4+ páginas), pré-preenchida com as páginas do documento.
    if (paginasDoc >= 4) out.push({ area: "Lombada", tipo: "lombada", paginas: paginasDoc });
    return out;
  }

  g.Regras = { avaliar: avaliar };
})(typeof window !== "undefined" ? window : this);
