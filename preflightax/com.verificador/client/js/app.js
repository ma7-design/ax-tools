/* Verificador de Arte Final — lógica do painel (PROTÓTIPO VISUAL)
   Os resultados aqui são EXEMPLOS fixos, para quem usa reagir ao aspeto e ao
   comportamento. A recolha real (coletores Illustrator/InDesign/PDF) e o
   avaliador (regras.js) entram quando o visual estiver aprovado. */
(function () {
  "use strict";

  var host = (typeof CSInterface !== "undefined") ? new CSInterface() : null;
  var estado = { perfil: "offset-naocouche" }; // papel não couché por defeito (o valor de origem)

  /* ---- Exemplos de achados, por modo ---- */
  // Cada área: { area, achados:[{ sev:'erro'|'aviso'|'sugestao', titulo, loc, desc, corrigir:bool }] }
  var EXEMPLOS = {
    live: [
      { area:"Cor", achados:[
        { sev:"erro",  titulo:"Cobertura de tinta a 340%", loc:"Prancheta 1 · retângulo de fundo", desc:"Acima do limite de 320% para couché. Pode borratar e secar mal.", corrigir:true, acao:"Converte o retângulo para o perfil de destino e baixa a cobertura para ≤ 320%. Reversível." },
        { sev:"erro",  titulo:"Texto pequeno em preto rico", loc:"Prancheta 1 · «Ficha técnica»", desc:"Texto a menos de 12 pt deve ser só K100, para não desregistar na impressão.", corrigir:true, acao:"Muda o preto do texto para K100 (só tinta preta). Reversível." },
        { sev:"aviso", titulo:"2 cores diretas (Pantone)", loc:"Pantone 032 C · Pantone 871 C", desc:"O trabalho parece ser só a quatro cores. Converter em processo?", corrigir:true, acao:"Converte os Pantone 032 C e 871 C em quadricromia. A cor pode mudar — rever depois." },
        { sev:"aviso", titulo:"Imagem em RGB", loc:"Prancheta 2 · «foto-pracas.jpg»", desc:"Será convertida para o perfil de destino na exportação.", corrigir:false },
        { sev:"aviso", titulo:"Cor em RGB: Azul claro", loc:"Amostras", desc:"Num trabalho de impressão (CMYK) a cor RGB vai ser convertida. Para gráfica não deve ir em RGB.", corrigir:true, acao:"Converte «Azul claro» para CMYK (perfil do destino). Rever a cor depois." }
      ]},
      { area:"Imagens", achados:[
        { sev:"erro",  titulo:"Resolução a 110 ppi", loc:"Prancheta 2 · «mapa-centro.png»", desc:"Abaixo de 150 ppi. Vai sair com falta de definição.", corrigir:false },
        { sev:"erro",  titulo:"Imagem não chega à sangria", loc:"Prancheta 1 · «fundo-topo.jpg»", desc:"Está encostada ao corte mas acaba antes do fim da sangria. Pode deixar um fio branco ao cortar.", corrigir:true, acao:"Estica a imagem «fundo-topo.jpg» até ao fim da sangria (3 mm). Reversível." },
        { sev:"aviso", titulo:"Resolução a 180 ppi", loc:"Prancheta 3 · «selo.tif»", desc:"Abaixo do recomendado (225 ppi).", corrigir:false },
        { sev:"aviso", titulo:"Imagem incorporada", loc:"Prancheta 2 · «foto-pracas.jpg»", desc:"Está incorporada em vez de ligada.", corrigir:false }
      ]},
      { area:"Linhas e texto", achados:[
        { sev:"erro",  titulo:"Texto a 4,5 pt", loc:"Prancheta 3 · rodapé", desc:"Abaixo do corpo mínimo de 5 pt.", corrigir:false },
        { sev:"aviso", titulo:"Linha a 0,1 pt", loc:"Prancheta 1 · moldura", desc:"Abaixo de 0,125 pt. Pode desaparecer na impressão.", corrigir:true, acao:"Sobe a espessura da moldura para 0,125 pt. Reversível." }
      ]},
      { area:"Fontes", achados:[
        { sev:"erro",  titulo:"Fonte Type 1 (PostScript)", loc:"«Helvetica LT» · Prancheta 2", desc:"A Adobe deixou de suportar Type 1. Substituir por OpenType.", corrigir:false }
      ]},
      { area:"Documento / Sangria", achados:[
        { sev:"erro",  titulo:"Sangria a 2 mm", loc:"Documento", desc:"O destino pede 3 mm de sangria.", corrigir:true, acao:"Define a sangria do documento para 3 mm em todos os lados. Reversível." },
        { sev:"aviso", titulo:"Perfil do documento em RGB", loc:"Documento", desc:"O destino é CMYK (couché). Confirmar o perfil de cor.", corrigir:true, acao:"Muda o modo de cor do documento para CMYK (perfil do destino). Rever cores depois." }
      ]},
      { area:"Paginação", editorial:true, achados:[
        { sev:"ok",    titulo:"88 páginas — múltiplo de 4", loc:"Documento (InDesign)", desc:"Correto para dobrar e agrafar ou coser.", corrigir:false },
        { sev:"aviso", titulo:"Sobra um caderno de 8 páginas", loc:"Cadernos de 16 (editável)", desc:"88 = 5 cadernos de 16 + 1 de 8. Confirmar com a gráfica se o caderno incompleto é aceitável.", corrigir:false },
        { sev:"sugestao", titulo:"Capa separada do miolo", loc:"Documento", desc:"A capa não está neste ficheiro (não é autocapa).", corrigir:false }
      ]},
      { area:"Lombada", editorial:true, tipo:"lombada" }
    ]
  };

  /* ---- Ajudantes ---- */
  function $(id){ return document.getElementById(id); }
  function el(tag, cls){ var e=document.createElement(tag); if(cls) e.className=cls; return e; }
  function icon(id){ return '<svg><use href="#'+id+'"/></svg>'; }

  /* ---- Preferências guardadas (ficam de uma sessão para a outra) ---- */
  function lerJSON(k){ try{ return JSON.parse(localStorage.getItem(k)||"{}")||{}; }catch(e){ return {}; } }
  function gravarJSON(k,o){ try{ localStorage.setItem(k, JSON.stringify(o)); }catch(e){} }
  function pref(nome){ return lerJSON("verificador.prefs")[nome]; }
  function prefGravar(nome,v){ var o=lerJSON("verificador.prefs"); o[nome]=v; gravarJSON("verificador.prefs",o); }

  // Limites que podem ser afinados nas Definições (por destino).
  var CAMPOS_PERFIL=[
    ["sangria","Sangria","mm"],
    ["margemSeg","Margem de segurança (texto ao corte)","mm"],
    ["brancoMinPt","Texto branco: tamanho mínimo","pt"],
    ["tacAviso","Cobertura de tinta — aviso","%"],
    ["tacErro","Cobertura de tinta — erro","%"],
    ["ppiErro","Resolução de imagem — erro","ppi"],
    ["ppiAviso","Resolução de imagem — aviso","ppi"]
  ];
  function perfilFabrica(){ for(var i=0;i<window.PERFIS.length;i++){ if(window.PERFIS[i].id===estado.perfil) return window.PERFIS[i]; } return window.PERFIS[0]; }
  // Perfil ativo = valores de fábrica + os ajustes guardados pelo utilizador nas Definições.
  function perfilAtivo(){
    var base=perfilFabrica(), meu=lerJSON("verificador.perfis")[base.id]||{}, p={}, k;
    for(k in base){ if(base.hasOwnProperty(k)) p[k]=base[k]; }
    for(k in meu){ if(meu.hasOwnProperty(k) && typeof meu[k]==="number" && !isNaN(meu[k])) p[k]=meu[k]; }
    return p;
  }

  /* ---- Preencher o seletor de destino ---- */
  function montarDestinos(){
    var sel=$("destino"); sel.innerHTML="";
    window.PERFIS.forEach(function(p){
      var o=el("option"); o.value=p.id; o.textContent=p.nome; sel.appendChild(o);
    });
    sel.value=estado.perfil;
  }

  /* ---- Validações do utilizador ("Manter assim") ----
     Avisos deliberados (ex.: um Pantone num trabalho CMYK) que ela aceita.
     Guardados por documento, para não voltarem a aparecer na próxima verificação. */
  function aceitesLer(){ try{ return JSON.parse(localStorage.getItem("verificador.aceites")||"{}"); }catch(e){ return {}; } }
  function aceitesGravar(o){ try{ localStorage.setItem("verificador.aceites", JSON.stringify(o)); }catch(e){} }
  function assinatura(a){ return (estado.docNome||"")+"|"+(a._area||"")+"|"+a.titulo; }
  function aceite(a){ return !!aceitesLer()[assinatura(a)]; }
  function aceitarAchado(a){ var o=aceitesLer(); o[assinatura(a)]=true; aceitesGravar(o); setStatus("Mantido de propósito: "+a.titulo,"ok"); render(estado.ultimoDados); }
  function reporAchado(a){ var o=aceitesLer(); delete o[assinatura(a)]; aceitesGravar(o); render(estado.ultimoDados); }

  /* ---- Render da lista de achados ---- */
  function render(dados){
    var cont=$("resultados");
    if(!dados){
      // Dentro do Illustrator/InDesign nunca se mostram exemplos: só resultados verdadeiros.
      if(temHostReal()){ estado.ultimoDados=null; cont.innerHTML=""; cont.appendChild(estadoInicial()); contadores(0,0,0); return; }
      dados = EXEMPLOS.live;
    }
    estado.ultimoDados = dados;
    // Modo Simples: sem filtros (os contadores só contam) e sem sugestões nem confirmações.
    var filtro = estado.avancado ? (estado.filtro || null) : null; // "erro" | "aviso" | "sugestao"
    // Preserva a posição do scroll para a lista não "saltar" para o topo ao redesenhar
    // (ex.: depois de Aplicar + re-verificação automática).
    var scrollAnterior=0; try{ scrollAnterior=cont.scrollTop||0; }catch(e){}
    cont.innerHTML="";
    var nErr=0,nWarn=0,nSug=0;

    dados.forEach(function(grupo){
      if(grupo.tipo==="lombada"){ if(!filtro) cont.appendChild(grupoLombada(grupo.paginas)); return; }
      var gErr=0,gWarn=0,gOk=0;
      grupo.achados.forEach(function(a){
        a._area = grupo.area;
        if(a.sev!=="ok" && aceite(a)) return; // aceite por ti — não conta
        if(a.sev==="erro")gErr++; else if(a.sev==="aviso")gWarn++; else gOk++;
      });
      nErr+=gErr; nWarn+=gWarn;
      grupo.achados.forEach(function(a){ if(a.sev==="sugestao" && !aceite(a))nSug++; });

      var g=el("div","group");
      var head=el("button","group-head");
      head.innerHTML=icon("i-chev").replace("<svg>","<svg class='chev'>")
        +'<span class="group-name">'+grupo.area+'</span><span class="counts"></span>';
      var counts=head.querySelector(".counts");
      if(gErr) counts.innerHTML+='<span class="badge err"><span class="badge-dot"></span>'+gErr+'</span>';
      if(gWarn)counts.innerHTML+='<span class="badge warn"><span class="badge-dot"></span>'+gWarn+'</span>';
      if(!gErr&&!gWarn&&gOk) counts.innerHTML+='<span class="badge ok">'+icon("i-check").replace(/width=\"16\"/,'')+'</span>';
      head.addEventListener("click",function(){ g.classList.toggle("collapsed"); });
      g.appendChild(head);

      var body=el("div","group-body");
      var visiveis=0;
      grupo.achados.forEach(function(a){
        a._area = grupo.area;
        if(!estado.avancado && (a.sev==="sugestao" || a.sev==="ok")) return; // Simples: só erros e avisos
        if(filtro && (a.sev!==filtro || aceite(a))) return; // filtro ativo: só esse tipo, por resolver
        visiveis++;
        var f=el("div","finding");
        var sevClass = a.sev==="ok" ? "sugestao" : a.sev;

        // Já aceite por ti: mostra em surdina, com opção de repor o aviso.
        if(a.sev!=="ok" && aceite(a)){
          f.classList.add("accepted");
          f.innerHTML='<span class="sev '+sevClass+'"></span>'
            +'<div class="f-main"><div class="f-title">'+a.titulo+'</div>'
            +'<div class="f-loc">'+icon("i-pin")+a.loc+'</div>'
            +'<div class="f-actions"><span class="accepted-tag">'+icon("i-check")+' Mantido de propósito</span>'
            +'<button class="link repor">Repor aviso</button></div></div>';
          f.querySelector(".repor").addEventListener("click",function(){ reporAchado(a); });
          body.appendChild(f);
          return;
        }

        var desc = a.desc ? '<div class="f-desc">'+a.desc+'</div>' : '';
        var proposta="", acts="";
        if(a.sev!=="ok" && !a.diag){
          // Todos os alertas têm os mesmos três gestos: Ver (mostra onde), Alterar (muda, ou abre
          // onde mudar) e Manter assim (aceito de propósito). A sugestão fica sempre à vista.
          var podeAceitar = true;
          var podeAplicar = true;
          var podeVer = true;
          // A linha de ajuda fica sempre à vista: nos cartões com correção automática é a
          // "Proposta" (botão Aplicar); nos restantes é "O que fazer" (à mão). Assim nenhum
          // cartão fica só com o título — vê-se sempre o que fazer a seguir.
          if(a.acao){
            var lbl = "Sugestão";
            proposta='<div class="proposta"><span class="fix-lbl">'+lbl+'</span>'+a.acao+'</div>';
          }
          var botoes = ""
            + (podeVer?'<button class="link ver">'+icon("i-pin")+'Ver</button>':'')
            + (podeAplicar?'<button class="btn primary sm aplicar">Alterar</button>':'')
            + (podeAceitar?'<button class="link aceitar">'+icon("i-check")+'Manter assim</button>':'');
          if(botoes){
            acts='<div class="f-actions">'+botoes+'<span class="resolved-tag">'+icon("i-check")+' Corrigido</span></div>';
          }
        }
        f.innerHTML='<span class="sev '+sevClass+'"></span>'
          +'<div class="f-main"><div class="f-title">'+a.titulo+'</div>'
          +'<div class="f-loc">'+icon("i-pin")+a.loc+'</div>'+desc+proposta+acts+'</div>';
        var ap=f.querySelector(".aplicar");
        if(ap){ ap.addEventListener("click",function(){ aplicarCorrecao(a, f); }); }
        var acc=f.querySelector(".aceitar");
        if(acc){ acc.addEventListener("click",function(){ aceitarAchado(a); }); }
        var vbtn=f.querySelector(".ver");
        if(vbtn){ vbtn.addEventListener("click",function(){ verNoDocumento(a); }); }
        body.appendChild(f);
      });
      if(!visiveis) return; // com filtro, as áreas sem nada desse tipo não aparecem
      g.appendChild(body);
      cont.appendChild(g);
    });

    contadores(nErr,nWarn,nSug);
    atualizarChapas();
    if(!filtro){ var ce=cartaoExportar(); if(ce) cont.appendChild(ce); }

    if(filtro && !cont.firstChild){
      var v=el("div","empty"); v.innerHTML=icon("i-check")+'<div class="big">Nada deste tipo</div><div class="small">Toca outra vez no contador para veres tudo.</div>';
      cont.appendChild(v);
    } else if(!filtro && !nErr && !nWarn){
      cont.insertBefore(estadoLimpo(), cont.firstChild);
    }
    // Repõe a posição do scroll (evita o "saltinho" ao redesenhar).
    try{ cont.scrollTop=scrollAnterior; }catch(e){}
  }

  // Contadores do topo: mostram os totais e funcionam como filtro (tocar = ver só esse tipo).
  function contadores(nErr,nWarn,nSug){
    $("nErr").textContent=nErr; $("nWarn").textContent=nWarn; $("nSug").textContent=nSug;
    var tipos=["erro","aviso","sugestao"], ids=["statErr","statWarn","statSug"];
    for(var i=0;i<ids.length;i++){ var s=$(ids[i]); if(s) s.classList.toggle("selected", estado.filtro===tipos[i]); }
  }
  function alternarFiltro(tipo){
    if(!estado.avancado) return; // no Simples os contadores não filtram
    estado.filtro = (estado.filtro===tipo) ? null : tipo;
    try{ $("resultados").scrollTop=0; }catch(e){}
    render(estado.ultimoDados);
  }

  // Linha informativa (não é um alerta): as chapas que o trabalho vai usar. Ajuda a pedir orçamento.
  function atualizarChapas(){
    var el=$("infoChapas"); if(!el) return;
    var p=perfilAtivo(), fs=estado.factos;
    if(!estado.avancado || !temHostReal() || !fs || p.exigeRGB || p.aceitaRGB){ el.style.display="none"; return; }
    var nomes=[];
    for(var i=0;i<fs.length;i++){ if(fs[i].tipo==="corDireta" && nomes.indexOf(fs[i].nome)<0) nomes.push(fs[i].nome); }
    var txt = nomes.length
      ? ("CMYK + "+nomes.length+(nomes.length>1?" cores diretas":" cor direta")+" ("+nomes.join(", ")+")")
      : "só CMYK (4 chapas)";
    // Illustrator: as imagens incorporadas perdem os metadados, por isso a resolução não se mede.
    for(var j=0;j<fs.length;j++){ if(fs[j].tipo==="incorporadas" && fs[j].n>0){ txt+=" · "+fs[j].n+(fs[j].n>1?" imagens incorporadas":" imagem incorporada")+": a resolução não se mede (só nas ligadas)"; break; } }
    // Outras informações (não são alertas): imagens em RGB e camadas ocultas com conteúdo.
    for(var k=0;k<fs.length;k++){
      if(fs[k].tipo==="imagensRGB" && fs[k].n>0) txt+=" · "+fs[k].n+(fs[k].n>1?" imagens em RGB":" imagem em RGB")+" (convertidas para o perfil do destino ao exportar)";
      if(fs[k].tipo==="camadasOcultas" && fs[k].n>0) txt+=" · "+fs[k].n+(fs[k].n>1?" camadas ocultas":" camada oculta")+" com conteúdo (não imprime)";
    }
    el.innerHTML=""; var a=el.appendChild(document.createElement("span")); a.className="strong"; a.textContent="Sobre o trabalho: ";
    el.appendChild(document.createTextNode(txt));
    el.style.display="";
  }

  // Lista de verificação antes de exportar o PDF (não é um alerta: é um lembrete que ficas a marcar).
  function itensExportar(p){
    var l=["Predefinição PDF/X-4 (ou a que a gráfica indicar)"];
    if(p.sangria>0) l.push("Marcas de corte e sangria de "+p.sangria+" mm ligadas");
    l.push("Perfil de cor do destino: "+p.icc);
    l.push("Fontes incorporadas (ou texto em curvas)");
    l.push("Imagens com qualidade máxima (sem compressão agressiva)");
    l.push("Abre o PDF no Acrobat e confirma páginas, cores e fontes");
    return l;
  }
  function cartaoExportar(){
    var p=perfilAtivo();
    if(p.exigeRGB || p.aceitaRGB) return null; // só para impressão profissional
    var itens=itensExportar(p), chave=(estado.docNome||"")+"|"+p.id;
    var todos=lerJSON("verificador.exportar"), marcados=todos[chave]||[];
    var g=el("div","group collapsed");
    var head=el("button","group-head");
    head.innerHTML=icon("i-chev").replace("<svg>","<svg class='chev'>")+'<span class="group-name">Antes de exportar o PDF</span><span class="counts"><span class="badge est" id="expCont"></span></span>';
    head.addEventListener("click",function(){ g.classList.toggle("collapsed"); });
    g.appendChild(head);
    var body=el("div","group-body");
    function contar(){ var n=0; for(var i=0;i<itens.length;i++){ if(marcados[i]) n++; } var c=head.querySelector("#expCont"); if(c) c.textContent=n+"/"+itens.length; }
    itens.forEach(function(txt,i){
      var lb=el("label","chk-item"), cb=document.createElement("input"); cb.type="checkbox"; cb.checked=!!marcados[i];
      cb.addEventListener("change",function(){ marcados[i]=cb.checked; var t=lerJSON("verificador.exportar"); t[chave]=marcados; gravarJSON("verificador.exportar",t); contar(); });
      var sp=document.createElement("span"); sp.textContent=txt;
      lb.appendChild(cb); lb.appendChild(sp); body.appendChild(lb);
    });
    g.appendChild(body); contar();
    return g;
  }

  function estadoLimpo(){
    var e=el("div","empty");
    e.innerHTML=icon("i-check")+'<div class="big">Sem erros nem avisos</div><div class="small">Para este destino, a arte está pronta a seguir.</div>';
    return e;
  }
  // Antes da primeira verificação (ou sem documento aberto).
  function estadoInicial(msg){
    var e=el("div","empty neutral");
    e.innerHTML=icon("i-doc")+'<div class="big">'+(msg||"Pronto a verificar")+'</div><div class="small">Abre o documento, escolhe o destino e carrega em «Verificar documento».</div>';
    return e;
  }

  /* ---- Grupo especial: Lombada (calculadora) ---- */
  function grupoLombada(paginas){
    // Desligada por defeito: muitos trabalhos são agrafados e não têm lombada.
    // Liga-se o interruptor só quando a publicação é colada, cosida ou de capa dura.
    var g=el("div","group");
    var head=el("div","group-head opt-head");
    head.innerHTML='<span class="group-name">Lombada<span class="opt-sub">colado, cosido ou capa dura</span></span>'
      +'<label class="switch" title="Ligar a calculadora de lombada"><input type="checkbox" id="lmOn"><span></span></label>';
    g.appendChild(head);
    var body=el("div","group-body");
    g.appendChild(body);
    var chk=head.querySelector("#lmOn");
    function mostrar(on){
      body.innerHTML="";
      if(on) body.appendChild(cartaoLombada(paginas));
      body.style.display = on ? "" : "none";
    }
    // A escolha é por documento: um livro fica ligado, o próximo trabalho agrafado começa desligado.
    var lmDocs=lerJSON("verificador.lombada"), lmChave=estado.docNome||"(sem nome)";
    chk.checked = lmDocs[lmChave]===true;
    mostrar(chk.checked);
    chk.addEventListener("change",function(){ var d=lerJSON("verificador.lombada"); if(chk.checked) d[lmChave]=true; else delete d[lmChave]; gravarJSON("verificador.lombada",d); mostrar(chk.checked); });
    return g;
  }

  // Papéis de miolo mais usados + volume ("mão") típico. Valores indicativos:
  // o couché é mais compacto, o papel de livro é mais "fofo" (volume alto).
  // Papéis de referência (fichas técnicas). vol = volume/bulk real (cm³/g).
  var PAPEIS=[
    { nome:"Fedrigoni Arena (não revestido, FSC)",       vol:1.15 },
    { nome:"Inaset Plus Offset (não revestido PT, FSC)", vol:1.30 },
    { nome:"Munken Lynx (não revestido, FSC)",           vol:1.13 },
    { nome:"Cyclus Offset (100% reciclado, FSC)",        vol:1.20 },
    { nome:"Couché (revestido)",                         vol:0.90 },
    { nome:"Outro…",                                     vol:null }
  ];

  // Sugestões por tipo de produto (gramagens-padrão de offset em PT/EU; indicativas).
  // papel: índice em PAPEIS · enc: índice no seletor de encadernação.
  var PRODUTOS=[
    { nome:"Livro",    gram:90,  papel:2, enc:0, capa:"Capa sugerida: cartolina extra branca ~300 g/m² (brochada) ou cartão (capa dura)." },
    { nome:"Catálogo", gram:120, papel:1, enc:0, capa:"Capa sugerida: Arena / cartolina 250–300 g/m²." },
    { nome:"Brochura", gram:120, papel:1, enc:0, capa:"Capa sugerida: Arena / cartolina 250 g/m²." },
    { nome:"Revista",  gram:100, papel:1, enc:0, capa:"Capa sugerida: offset branco 200–250 g/m²." }
  ];

  function cartaoLombada(paginas){
    var pag = (paginas && paginas > 0) ? paginas : 88;
    var c=el("div","set-card"); c.style.margin="6px 0 4px";
    var ops=""; for(var i=0;i<PAPEIS.length;i++){ ops+='<option value="'+i+'"'+(i===0?" selected":"")+'>'+PAPEIS[i].nome+'</option>'; }
    var prods=""; for(var j=0;j<PRODUTOS.length;j++){ prods+='<option value="'+j+'">'+PRODUTOS[j].nome+'</option>'; }
    c.innerHTML='<div class="set-sub">Escolhe o produto para sugerir papel e gramagem.'+((paginas&&paginas>0)?' As páginas do miolo vêm do teu documento.':'')+'</div>'
      +'<div class="rowline"><label>Tipo de produto</label><select id="lmProd">'+prods+'</select></div>'
      +'<div class="rowline"><label>Páginas do miolo</label><input type="number" id="lmPag" value="'+pag+'"></div>'
      +'<div class="rowline"><label>Gramagem do miolo</label><span><input type="number" id="lmGram" value="90"><span class="unit">g/m²</span></span></div>'
      +'<div class="rowline"><label>Tipo de papel</label><select id="lmPapel">'+ops+'</select></div>'
      +'<div class="rowline"><label>Volume (mão)</label><span><input type="number" id="lmVol" value="1.20" step="0.05"><span class="unit">cm³/g</span></span></div>'
      +'<div class="rowline"><label>Encadernação</label><select id="lmEnc"><option selected>Colado (hotmelt / PUR)</option><option>Cosido</option><option>Capa dura</option></select></div>'
      +'<div class="lombada-out"><span>Lombada estimada</span><b id="lmOut">—</b></div>'
      +'<div class="note" id="lmHint" style="padding:9px 2px 0">Capa sugerida: cartolina 300 g/m² (brochada) ou cartão para capa dura.</div>'
      +'<div class="ressalva">Estimativa. A lombada definitiva é confirmada pela gráfica.</div>';

    function q(id){ return c.querySelector("#"+id); }
    function calc(){
      var enc=q("lmEnc").value;
      var pag=parseFloat(q("lmPag").value)||0;
      var gram=parseFloat(q("lmGram").value)||0;
      var vol=parseFloat(q("lmVol").value)||0;
      var miolo=(pag/2)*(gram*vol)/1000;           // mm (espessura folha = gramagem × volume, em µm)
      var capa = enc.indexOf("dura")>=0 ? 4 : 0;   // capa dura soma o cartão (exemplo)
      var total=miolo+capa;
      q("lmOut").textContent = total>0 ? total.toFixed(1).replace(".",",")+" mm" : "—";
    }
    q("lmProd").addEventListener("change",function(){
      var p=PRODUTOS[+this.value];
      q("lmGram").value=p.gram;
      q("lmPapel").value=p.papel;
      var vol=PAPEIS[p.papel].vol; if(vol!==null) q("lmVol").value=vol;
      q("lmEnc").selectedIndex=p.enc;
      q("lmHint").textContent=p.capa;
      calc();
    });
    q("lmPapel").addEventListener("change",function(){
      var p=PAPEIS[+this.value];
      if(p.vol!==null){ q("lmVol").value=p.vol; } else { q("lmVol").value=""; q("lmVol").focus(); }
      calc();
    });
    ["lmPag","lmGram","lmVol","lmEnc"].forEach(function(id){
      q(id).addEventListener("input",calc); q(id).addEventListener("change",calc);
    });
    // Aplica o preset do produto inicial (Livro) para os valores baterem certo de início.
    var pe=q("lmProd"); pe.selectedIndex=0; pe.dispatchEvent(new Event("change"));
    return c;
  }

  /* ---- Estado / status ---- */
  function setStatus(txt,cls){ var s=$("status"); s.textContent=txt; s.className="status"+(cls?" "+cls:""); }

  /* ---- Verificar ---- */
  // Há host real (CEP dentro do Illustrator/InDesign)? O esboço de CSInterface não tem getSystemPath.
  function temHostReal(){ return !!(host && typeof window.__adobe_cep__!=="undefined" && typeof host.getSystemPath==="function" && typeof host.evalScript==="function"); }

  function verificar(){
    setStatus("A verificar…","busy");
    $("btnVerify").disabled=true;
    if(temHostReal()){
      verificarAoVivo();
    } else {
      // Protótipo no browser: mostra os exemplos.
      setTimeout(function(){
        render(EXEMPLOS.live);
        $("btnVerify").disabled=false;
        setStatus(perfilAtivo().nome);
      }, 500);
    }
  }

  function verificarAoVivo(){
    var appName=""; try{ appName=host.getHostEnvironment().appName||""; }catch(e){}
    var engine = appName.indexOf("ILST")>=0 ? "engine-illustrator.jsx" : "engine-indesign.jsx";
    var root=""; try{ root=host.getSystemPath((typeof SystemPath!=="undefined")?SystemPath.EXTENSION:"extension"); }catch(e){}
    // Em alguns CEP o caminho vem como file://…%20…; o ExtendScript precisa do caminho normal.
    if(root.indexOf("file://")===0){ root=root.replace(/^file:\/\//,""); }
    try{ root=decodeURI(root); }catch(e){}
    var caminho = root + "/jsx/" + engine;
    // Usa File (lida com espaços) + apanha erros do ExtendScript com o nº da linha.
    var chamada = 'var __f=File("'+caminho+'"); var __r;'
      + ' if(!__f.exists){ __r="SEM_FICHEIRO: "+__f.fsName; }'
      + ' else { try{ __r=$.evalFile(__f); }catch(e){ __r="ERRO_JSX: "+e+(e.line?(" (linha "+e.line+")"):""); } }'
      + ' __r;';
    host.evalScript(chamada, function(res){
      $("btnVerify").disabled=false;
      var data=null; try{ data=JSON.parse(res); }catch(e){}
      if(data && !data.ok && /nenhum documento/i.test(data.erro||"")){
        // Sem documento aberto não é um erro: é só o ponto de partida.
        estado.factos=null; estado.docNome=""; estado.filtro=null;
        render(null);
        $("resultados").innerHTML=""; $("resultados").appendChild(estadoInicial("Nenhum documento aberto"));
        setStatus(perfilAtivo().nome);
        return;
      }
      if(!data || !data.ok){
        estado.factos=null;
        var msg = (data && data.erro) ? data.erro : "Não consegui ler o documento";
        var resp = (res===undefined || res===null || res==="") ? "(resposta vazia)" : String(res).substring(0,400);
        render([{ area:"Diagnóstico", achados:[
          { sev:"erro",  titulo:msg, loc:(appName||"host"), desc:"Caminho usado: "+caminho, corrigir:false, diag:true },
          { sev:"aviso", titulo:"Resposta do motor", loc:"", desc:resp, corrigir:false, diag:true }
        ]}]);
        setStatus(msg, "err");
        return;
      }
      if((data.nome||"")!==estado.docNome) estado.filtro=null; // outro documento: volta a mostrar tudo
      estado.docNome = data.nome || "";
      estado.factos = data.factos;
      reavaliar();
    });
  }

  // Volta a aplicar as regras aos factos já recolhidos (sem reler o documento).
  // Serve quando muda o destino ou um limite nas Definições: o resultado atualiza logo.
  function reavaliar(){
    if(!estado.factos){ setStatus(perfilAtivo().nome); return; }
    render(window.Regras.avaliar(perfilAtivo(), estado.factos));
    setStatus(perfilAtivo().nome + (estado.docNome ? " · " + estado.docNome : ""));
  }

  function caminhoExtensao(){
    var root=""; try{ root=host.getSystemPath((typeof SystemPath!=="undefined")?SystemPath.EXTENSION:"extension"); }catch(e){}
    if(root.indexOf("file://")===0) root=root.replace(/^file:\/\//,"");
    try{ root=decodeURI(root); }catch(e){}
    return root;
  }

  // "Ver": seleciona no documento os objetos relacionados com o achado (por agora, por amostra de cor).
  function verNoDocumento(a){
    if(!temHostReal()){ setStatus("Só funciona dentro do Illustrator ou do InDesign.","busy"); return; }
    if(!a.ver){ setStatus("Não há onde ir para este aviso.","busy"); return; }
    var nome=(a.ver.nome||"").replace(/\\/g,"\\\\").replace(/"/g,'\\"');
    var appName=""; try{ appName=host.getHostEnvironment().appName||""; }catch(e){}
    var applier = appName.indexOf("ILST")>=0 ? "appliers-illustrator.jsx" : "appliers-indesign.jsx";
    var ap=caminhoExtensao()+"/jsx/"+applier;
    var call='var __f=File("'+ap+'"); var __o="";'
      +' if(!__f.exists){ __o="SEM_FICHEIRO"; } else { try{ $.evalFile(__f); __o=$.global.__verificadorVer("'+a.ver.tipo+'","'+nome+'"); }catch(e){ __o="ERRO_JSX: "+e+(e.line?(" (linha "+e.line+")"):""); } }'
      +' __o;';
    setStatus("A mostrar…","busy");
    host.evalScript(call, function(res){
      var d=null; try{ d=JSON.parse(res); }catch(e){}
      if(d && d.ok){
        var dn = d.nomeDoc ? (" no documento «"+d.nomeDoc+"»") : " no documento ativo";
        var t = a.ver.tipo;
        if(d.msg){
          setStatus(d.msg, d.n>0?"ok":"busy");
        } else if(t==="textoPequeno"){
          setStatus(d.n>0 ? ("Encontrei o texto pequeno"+dn+" e dei zoom.") : ("Não há texto abaixo do mínimo"+dn+". Este aviso pode ser de outro ficheiro — volta a Verificar."), d.n>0?"ok":"busy");
        } else if(t==="overset"){
          setStatus(d.n>0 ? ("Fui para a caixa com texto em excesso"+dn+".") : ("Não encontrei texto em excesso"+dn+". Pode ser de outro ficheiro — volta a Verificar."), d.n>0?"ok":"busy");
        } else {
          setStatus(d.n>0 ? ("Selecionei "+d.n+" objeto(s) com «"+a.ver.nome+"»") : ("«"+a.ver.nome+"» não está aplicada em nenhum objeto"+dn+". Pode ser de outro ficheiro — volta a Verificar."), d.n>0?"ok":"busy");
        }
      } else {
        setStatus((d&&d.erro)?("Não consegui mostrar: "+d.erro):"Não consegui mostrar no documento","err");
      }
    });
  }

  // Aplica a correção: no InDesign real chama o applier; no protótipo só marca.
  function aplicarCorrecao(a, f){
    if(temHostReal()){
      if(!a.fix){ setStatus("Não há alteração automática para este aviso — segue a sugestão.","busy"); return; }
      var nome=(a.fix.nome||"").replace(/\\/g,"\\\\").replace(/"/g,'\\"');
      var appName=""; try{ appName=host.getHostEnvironment().appName||""; }catch(e){}
      var applier = appName.indexOf("ILST")>=0 ? "appliers-illustrator.jsx" : "appliers-indesign.jsx";
      var ap=caminhoExtensao()+"/jsx/"+applier;
      var call='var __f=File("'+ap+'"); var __o="";'
        +' if(!__f.exists){ __o="SEM_FICHEIRO"; } else { try{ $.evalFile(__f); __o=$.global.__verificadorAplicar("'+a.fix.tipo+'","'+nome+'"); }catch(e){ __o="ERRO_JSX: "+e+(e.line?(" (linha "+e.line+")"):""); } }'
        +' __o;';
      setStatus("A alterar…","busy");
      host.evalScript(call, function(res){
        var d=null; try{ d=JSON.parse(res); }catch(e){}
        if(d && d.ok && d.cancelado){ setStatus("Cancelado — nada foi alterado.","busy"); return; }
        if(d && d.ok && d.aberto){ setStatus("Abri a janela do programa — muda lá e depois carrega em «Verificar documento».","ok"); return; }
        if(d && d.ok && d.mudados===0){ setStatus("Já estava assim — nada a alterar. A verificar de novo…","busy"); estado._reVerif=setTimeout(function(){ estado._reVerif=null; verificar(); }, 400); return; }
        if(d && d.ok){
          f.classList.add("resolved");
          var tf=a.fix.tipo, msgOk;
          if(d.removidas!==undefined) msgOk="Removidas "+d.removidas+" amostra(s) não usada(s)";
          else if(tf==="sangriaDoc") msgOk="Sangria definida em "+d.mm+" mm";
          else if(tf==="paginasCompletar") msgOk="Acrescentei "+d.mudados+" página(s) em branco — agora são "+d.total;
          else if(tf==="oversetAjustar") msgOk=d.resolvido ? "Caixa aumentada — o texto já cabe" : "Aumentei a caixa, mas ainda há texto a mais: corta texto ou liga outra caixa";
          else if(d.mudados!==undefined) msgOk="Alterado ("+d.mudados+"): "+a.titulo;
          else msgOk="Corrigido no documento: "+a.titulo;
          setStatus(msgOk,"ok");
          // Cada correção fica já aplicada no documento e a lista volta a ser verificada,
          // para os cartões que deixaram de fazer sentido (ex.: cores já eliminadas) desaparecerem.
          // Debounce: se o utilizador aplicar várias correções seguidas, re-verifica só uma vez.
          try{ if(estado._reVerif) clearTimeout(estado._reVerif); }catch(e){}
          estado._reVerif = setTimeout(function(){ estado._reVerif=null; verificar(); }, 650);
        }
        else { setStatus((d&&d.erro)?("Não alterei: "+d.erro):("Não alterei — "+String(res).substring(0,80)),"err"); }
      });
    } else {
      f.classList.add("resolved"); setStatus("Corrigido: "+a.titulo,"ok");
    }
  }

  /* ---- Vista de definições ---- */
  function montarDefinicoes(){
    var p=perfilAtivo(), fab=perfilFabrica();
    var b=$("settingsBody"); b.innerHTML="";

    // Só os limites que este destino usa (ex.: web não tem sangria nem cobertura de tinta).
    var linhas="";
    CAMPOS_PERFIL.forEach(function(c){
      if(typeof fab[c[0]]!=="number" || fab[c[0]]<=0) return;
      linhas+='<div class="rowline"><label>'+c[1]+'</label><span><input type="number" min="0" data-campo="'+c[0]+'" value="'+p[c[0]]+'"><span class="unit">'+c[2]+'</span></span></div>';
    });
    var c1=el("div","set-card");
    c1.innerHTML='<div class="set-title">'+p.nome+'</div>'
      +'<div class="set-sub">Perfil de cor: '+p.icc+'. Os valores de fábrica vêm das normas europeias; o que mudares fica guardado.</div>'
      +(linhas||'<div class="note" style="padding:0">Este destino não tem limites para afinar.</div>')
      +'<div class="set-foot"><button class="link" id="btnRepor">Repor valores de fábrica</button></div>';
    b.appendChild(c1);

    // Guarda ao sair de cada campo — sem botão «Guardar» — e atualiza logo os resultados.
    var campos=c1.querySelectorAll("input[data-campo]");
    for(var i=0;i<campos.length;i++){
      campos[i].addEventListener("change",function(){
        var v=parseFloat(this.value), campo=this.getAttribute("data-campo");
        var todos=lerJSON("verificador.perfis"), meu=todos[fab.id]||{};
        if(isNaN(v) || v<0 || v===fab[campo]){ delete meu[campo]; if(isNaN(v)||v<0) this.value=fab[campo]; }
        else { meu[campo]=v; }
        todos[fab.id]=meu; gravarJSON("verificador.perfis",todos);
        $("setStatus").textContent="Guardado"; $("setStatus").className="status ok";
        reavaliar();
      });
    }
    c1.querySelector("#btnRepor").addEventListener("click",function(){
      var todos=lerJSON("verificador.perfis"); delete todos[fab.id]; gravarJSON("verificador.perfis",todos);
      montarDefinicoes(); reavaliar();
      $("setStatus").textContent="Valores de fábrica repostos"; $("setStatus").className="status ok";
    });
  }

  /* ---- Caixa de consulta: Papéis ---- */
  // Papéis das fichas técnicas dos fabricantes (validados como atuais).
  var PAPEIS_CONSULTA=[
    { n:"Fedrigoni Arena",    d:"não revestido · FSC · White/Natural/Ivory/Extra White · 70–580 g/m² · volume 1,15", url:"https://specialpapers.fedrigoni.com/fle/brand/arena/" },
    { n:"Inaset Plus Offset", d:"não revestido · Portugal (Navigator) · FSC/PEFC · 60–350 g/m²", url:"https://inaset-paper.com/pt/product/plus-offset-pt/" },
    { n:"Munken Lynx",        d:"não revestido · FSC/PEFC/Ecolabel · branco natural · 70–300 g/m² · volume 1,13", url:"https://www.arcticpaper.com/our-products/our-brands/munken/munken-design-range/munken-lynx/" },
    { n:"Cyclus Offset",      d:"100% reciclado · FSC/Blue Angel/Ecolabel · branco natural · 70–350 g/m² · volume 1,20", url:"https://www.antalis.co.uk/eshop/paper-boards-envelopes/strategic-brands/cyclus/brd-hq07729" },
    { n:"Supralbor · Loyal · Coral Book White", d:"não revestido branco (Polyedra) · offset standard · 70–350 g/m²", url:"https://www.polyedra.pt/Open-Catalogue/Graphic-Print/Offset/Offset-Standard/c/1005054" },
    { n:"Recytal Offset White", d:"reciclado branco (Polyedra) · FSC/Ecolabel · 70–350 g/m²", url:"https://www.polyedra.pt/Open-Catalogue/Graphic-Print/Offset/Offset-Reciclado/c/1005056" }
  ];
  var PRODUTO_PAPEL=[
    ["Flyer / folheto","Arena / Inaset · 120–170 g/m²"],
    ["Postal / cartão","cartolina extra branca · 250–350 g/m²"],
    ["Cartaz","offset branco · 150–190 g/m²"],
    ["Brochura","miolo offset branco 100–150 · capa 250 g/m²"],
    ["Catálogo","miolo offset branco 120–170 · capa 250–300 g/m²"],
    ["Revista","miolo offset branco ou reciclado 90–120 · capa 200–250 g/m²"],
    ["Livro","miolo Munken Lynx / Arena 80–100 · capa cartolina"]
  ];
  function linhaPP(n,d){
    return '<div class="pp-item" data-text="'+(n+" "+d).toLowerCase()+'"><span class="pp-n">'+n+'</span><span class="pp-v">'+d+'</span></div>';
  }
  function linhaPapel(p){
    return '<div class="pp-item" data-text="'+(p.n+" "+p.d).toLowerCase()+'">'
      +'<a class="pp-n pp-link" href="'+p.url+'" target="_blank" rel="noopener">'+p.n+' '+icon("i-ext")+'</a>'
      +'<span class="pp-v">'+p.d+'</span></div>';
  }
  function montarPapeis(){
    var b=$("papeisBody"); b.innerHTML="";
    var c1=el("div","set-card");
    var l1=""; PRODUTO_PAPEL.forEach(function(it){ l1+=linhaPP(it[0],it[1]); });
    c1.innerHTML='<div class="set-title">Por produto</div><div class="set-sub">Sugestão de papel e gramagem — indicativas, confirmar com a gráfica.</div>'+l1;
    b.appendChild(c1);
    var c2=el("div","set-card");
    var l2=""; PAPEIS_CONSULTA.forEach(function(p){ l2+=linhaPapel(p); });
    c2.innerHTML='<div class="set-title">Papéis (não revestido branco e reciclado FSC)</div><div class="set-sub">Toca no nome para abrir a página oficial do papel. Só papéis atuais (os não confirmados foram retirados).</div>'+l2;
    b.appendChild(c2);
    var pf=$("papelFiltro"); if(pf && pf.value) filtrarPapeis(pf.value);
  }
  function filtrarPapeis(q){
    q=(q||"").toLowerCase().trim();
    var items=document.querySelectorAll("#papeisBody .pp-item");
    for(var i=0;i<items.length;i++){
      var ok = !q || items[i].getAttribute("data-text").indexOf(q)>=0;
      items[i].style.display = ok ? "" : "none";
    }
  }

  function mostrar(vista){
    $("viewMain").classList.toggle("hidden", vista!=="main");
    $("viewSettings").classList.toggle("hidden", vista!=="settings");
    $("viewPapeis").classList.toggle("hidden", vista!=="papeis");
    $("btnSettings").classList.toggle("active", vista==="settings");
    $("btnPapeis").classList.toggle("active", vista==="papeis");
    if(vista==="settings") montarDefinicoes();
    if(vista==="papeis") montarPapeis();
  }

  /* ---- Modo Simples | Avançado ---- */
  // Simples (por defeito): erros, avisos, lombada e lista antes do PDF.
  // Avançado: junta sugestões, filtros, «Sobre o trabalho», limites por destino e papéis.
  function aplicarModo(avancado, gravar){
    estado.avancado = !!avancado;
    if(gravar) prefGravar("modo", estado.avancado ? "avancado" : "simples");
    document.body.classList.toggle("modo-simples", !estado.avancado);
    var bs=document.querySelectorAll("#modo button");
    for(var i=0;i<bs.length;i++){
      var on = (bs[i].getAttribute("data-modo")==="avancado")===estado.avancado;
      bs[i].classList.toggle("on", on); bs[i].setAttribute("aria-pressed", on?"true":"false");
    }
    if(!estado.avancado){ estado.filtro=null; if($("viewMain").classList.contains("hidden")) mostrar("main"); }
    if(gravar) render(estado.ultimoDados);
  }

  /* ---- Tema ---- */
  function alternarTema(){
    document.body.classList.toggle("theme-light"); document.body.classList.toggle("theme-dark");
    prefGravar("tema", document.body.classList.contains("theme-light") ? "claro" : "escuro");
  }

  /* ---- Ligações ---- */
  function ligar(){
    // Mudar o destino atualiza logo os resultados (não é preciso voltar a verificar).
    $("destino").addEventListener("change",function(){ estado.perfil=this.value; prefGravar("perfil2",this.value); if(temHostReal()) reavaliar(); else setStatus(perfilAtivo().nome); });
    [["statErr","erro"],["statWarn","aviso"],["statSug","sugestao"]].forEach(function(s){
      var b=$(s[0]); if(b) b.addEventListener("click",function(){ alternarFiltro(s[1]); });
    });
    $("btnVerify").addEventListener("click",verificar);
    $("btnSettings").addEventListener("click",function(){ mostrar("settings"); });
    $("btnPapeis").addEventListener("click",function(){ mostrar("papeis"); });
    $("btnBack").addEventListener("click",function(){ mostrar("main"); });
    $("btnBackP").addEventListener("click",function(){ mostrar("main"); });
    var pf=$("papelFiltro"); if(pf) pf.addEventListener("input",function(){ filtrarPapeis(this.value); });
    $("papeisBody").addEventListener("click",function(e){
      var a=e.target; while(a && a!==this && a.tagName!=="A"){ a=a.parentNode; }
      // No CEP real, abrir no browser do sistema; no protótipo, o target _blank trata disto.
      if(a && a.tagName==="A" && host && typeof host.openURLInDefaultBrowser==="function"){ e.preventDefault(); try{ host.openURLInDefaultBrowser(a.href); }catch(_){} }
    });
    $("btnTheme").addEventListener("click",alternarTema);
    $("modo").addEventListener("click",function(e){
      var b=e.target; if(!b || !b.getAttribute) return;
      var m=b.getAttribute("data-modo"); if(!m) return;
      aplicarModo(m==="avancado", true);
    });
  }

  /* ---- Arranque ---- */
  // Lembra o último destino e o tema escolhidos.
  (function(){
    var pg=pref("perfil2"); if(pg){ for(var i=0;i<window.PERFIS.length;i++){ if(window.PERFIS[i].id===pg) estado.perfil=pg; } }
    if(pref("tema")==="claro"){ document.body.classList.add("theme-light"); document.body.classList.remove("theme-dark"); }
  })();
  montarDestinos();
  aplicarModo(pref("modo")==="avancado", false); // começa em Simples; lembra a última escolha
  ligar();
  render();
  setStatus(perfilAtivo().nome);
  // Dentro do programa, verifica logo ao abrir o painel (se houver documento).
  if(temHostReal()) verificar();

  // No CEP real, aqui sincronizaríamos o tema com o host (claro/escuro).
  if(host){ try{ /* host.getHostEnvironment() … */ }catch(e){} }
})();
