/* Perfis de destino com valores de fábrica (normas europeias).
   aceitaRGB: destino onde o RGB é aceitável (caseira/web). impressao implícito
   pelos campos (sangria>0, ppiErro>0). As edições do utilizador guardam-se à parte. */
window.PERFIS = [
  { id:"offset-couche",    nome:"Offset, papel couché",          icc:"PSO Coated v3 (FOGRA51)",   sangria:3, margemSeg:5, brancoMinPt:7, tacAviso:300, tacErro:320, ppiErro:150, ppiAviso:225 },
  { id:"offset-naocouche", nome:"Offset, papel não couché",       icc:"PSO Uncoated v3 (FOGRA52)", sangria:3, margemSeg:5, brancoMinPt:7, tacAviso:280, tacErro:300, ppiErro:150, ppiAviso:225 },
  { id:"digital",          nome:"Digital, pequeno formato",       icc:"conforme gráfica (couché)", sangria:3, margemSeg:5, brancoMinPt:7, tacAviso:300, tacErro:320, ppiErro:150, ppiAviso:225 },
  { id:"grande-formato",   nome:"Grande formato",                 icc:"conforme gráfica",          sangria:5, margemSeg:10, brancoMinPt:10, tacAviso:300, tacErro:320, ppiErro:50,  ppiAviso:100 },
  { id:"caseira",          nome:"Impressão caseira / escritório",  icc:"RGB ou CMYK",               sangria:0, margemSeg:5, aceitaRGB:true, ppiErro:150, ppiAviso:225 },
  { id:"web",              nome:"Web e redes sociais",            icc:"sRGB",                      sangria:0, aceitaRGB:true, exigeRGB:true, ppiErro:0, ppiAviso:0 }
];
