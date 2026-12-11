'use strict';
// A pesquisa por palavras-chave é exclusiva Google. Estes diretórios são
// páginas públicas de empresas usadas para confirmar os contactos.
const hubs=[
 {name:'Empresas de Lisboa',url:'https://www.ligaempresas.pt/locais/lisboa',sector:'Comércio e serviços',location:'Lisboa',directory:'ligaempresas',maxDetails:35},
 {name:'Empresas do Porto',url:'https://www.ligaempresas.pt/locais/porto',sector:'Comércio e serviços',location:'Porto',directory:'ligaempresas',maxDetails:35},
 {name:'Empresas de Braga',url:'https://www.ligaempresas.pt/locais/braga',sector:'Comércio e serviços',location:'Braga',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de Aveiro',url:'https://www.ligaempresas.pt/locais/aveiro',sector:'Comércio e serviços',location:'Aveiro',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de Faro',url:'https://www.ligaempresas.pt/locais/faro',sector:'Comércio e serviços',location:'Faro',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de Setúbal',url:'https://www.ligaempresas.pt/locais/setubal',sector:'Comércio e serviços',location:'Setúbal',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de Sintra',url:'https://www.ligaempresas.pt/locais/lisboa/sintra',sector:'Comércio e serviços',location:'Sintra, Lisboa',directory:'ligaempresas',maxDetails:28},
 {name:'Empresas de remodelações',url:'https://www.ligaempresas.pt/categorias/remodelacoes',sector:'Construção e remodelações',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de canalização',url:'https://www.ligaempresas.pt/categorias/canalizacao',sector:'Construção e manutenção',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de mudanças',url:'https://www.ligaempresas.pt/categorias/mudancas',sector:'Transportes e mudanças',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de limpeza',url:'https://www.ligaempresas.pt/categorias/limpezas-domesticas',sector:'Limpeza e serviços',directory:'ligaempresas',maxDetails:30},
 {name:'Empresas de comércio online',url:'https://www.ligaempresas.pt/categorias/comercio-eletronico',sector:'Comércio',directory:'ligaempresas',maxDetails:30},
 {name:'Diretório de empresas',url:'https://www.ligaempresas.pt/empresas',sector:'Serviços',directory:'ligaempresas',maxDetails:35},
 {name:'Diretório Grande Lisboa',url:'https://marketingportugal.pt/diretorio',sector:'Serviços locais',follow:true,maxDetails:15}
];
// Páginas reais do diretório NERA: fichas com nome, atividade, morada e email.
// sf_paged é o parâmetro de paginação pública usado pelo próprio diretório.
const neraPages=Array.from({length:24},(_,index)=>({
 name:'NERA Algarve · página '+(index+1),
 url:'https://nera.pt/diretorio-de-empresas'+(index?'?sf_paged='+(index+1):''),
 sector:'Empresas e serviços regionais',
 location:'Região do Algarve (diretório NERA)',
 follow:false,
 maxDetails:0
}));
const others=[
 {name:'Associados M2UP',url:'https://m2up.pt/associados',sector:'Serviços profissionais e empresas locais',maxDetails:12},
 {name:'Associados ANEFA',url:'https://anefa.pt/associados/',sector:'Florestas, agricultura e ambiente',maxDetails:20},
 {name:'Empresas da Benedita',url:'https://benedita.pt/diretorio/',sector:'Comércio e serviços',location:'Benedita, Leiria',follow:false},
 {name:'Diretório APCOR',url:'https://apcor.pt/pt/diretorio',sector:'Indústria da cortiça',maxDetails:16},
 {name:'Alojamento Alcobaça',url:'https://cm-alcobaca.pt/50108/alojamento',sector:'Turismo e alojamento',location:'Alcobaça, Leiria',maxDetails:16},
 {name:'Produtores ViniPortugal',url:'https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/',sector:'Vitivinicultura',maxDetails:15}
];
// Fontes com erros conhecidos de certificado TLS ficam fora da fila automática,
// sem desativar a verificação de certificados HTTPS.
// Dar prioridade a diretórios com emails visíveis na própria listagem.
// Os agregadores de fichas ficam como fontes adicionais.
const defaults=[...neraPages,...others,...hubs];
function valid(s){
 if(!s||typeof s.url!=='string')return false;
 try{
  const u=new URL(s.url);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!/^(\d{1,3}\.){3}\d{1,3}$/.test(u.hostname)&&
   !/(?:^localhost$|\.local$|\.internal$)/i.test(u.hostname);
 }catch(_){return false;}
}
function getSources(){
 const extra=process.env.PROSPECT_SOURCES_JSON;
 if(!extra)return defaults.map(s=>({...s}));
 const parsed=JSON.parse(extra);
 if(!Array.isArray(parsed))throw Error('PROSPECT_SOURCES_JSON deve ser um array');
 return [...defaults,...parsed].filter(valid).map(s=>({
  name:String(s.name||s.sector||'Diretório público').slice(0,100),
  url:s.url,sector:String(s.sector||'Serviços').slice(0,100),
  location:String(s.location||'').slice(0,120),directory:s.directory==='ligaempresas'?'ligaempresas':null,
  follow:s.follow!==false,maxDetails:Math.min(50,Math.max(0,Number(s.maxDetails)||16))
 }));
}
module.exports={getSources};
