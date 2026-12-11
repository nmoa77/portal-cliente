'use strict';
// Cada entrada é uma página pública de um diretório ou ficha empresarial.
// URLs inválidos são registados como erros na pesquisa, nunca geram contactos inventados.
const defaults=[
 {name:'Associados M2UP',url:'https://m2up.pt/associados',sector:'Serviços profissionais e empresas locais',maxDetails:12},
 {name:'Associados ANEFA',url:'https://anefa.pt/associados/',sector:'Florestas, agricultura e ambiente',maxDetails:20},
 {name:'Empresas da Benedita',url:'https://benedita.pt/diretorio/',sector:'Comércio e serviços',location:'Benedita, Leiria',follow:false,maxDetails:0},
 {name:'Diretório APCOR',url:'https://apcor.pt/pt/diretorio',sector:'Indústria da cortiça',maxDetails:16},
 {name:'Produtores de Tabuaço',url:'https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas',sector:'Vitivinicultura',location:'Tabuaço, Viseu',maxDetails:22},
 {name:'Enoturismo Tabuaço',url:'https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo',sector:'Turismo e vinhos',location:'Tabuaço, Viseu',maxDetails:28},
 {name:'Alojamento Alcobaça',url:'https://cm-alcobaca.pt/50108/alojamento',sector:'Turismo e alojamento',location:'Alcobaça, Leiria',maxDetails:24},
 {name:'Produtores ViniPortugal',url:'https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/',sector:'Vitivinicultura',maxDetails:15},
 {name:'RUMO Garrafeira e Turismo',url:'https://www.cm-tabuaco.pt/rumo-distribuicao-garrafeira-turismo-28',sector:'Comércio e turismo',location:'Tabuaço, Viseu',follow:false},
 {name:'Quinta do Monte Travesso',url:'https://www.cm-tabuaco.pt/quinta-do-monte-travesso-75',sector:'Vitivinicultura',location:'Tabuaço, Viseu',follow:false},
 {name:'Quinta do Pôpa',url:'https://www.cm-tabuaco.pt/quinta-do-popa',sector:'Vitivinicultura',location:'Tabuaço, Viseu',follow:false},
 {name:'Hotel Douro Inn',url:'https://www.cm-tabuaco.pt/hotel-douro-inn-20',sector:'Alojamento',location:'Tabuaço, Viseu',follow:false},
 {name:'Casa Cimeira',url:'https://www.cm-tabuaco.pt/casa-cimeira-6',sector:'Alojamento',location:'Tabuaço, Viseu',follow:false},
 {name:'Restaurante Tábua D’Aço',url:'https://www.cm-tabuaco.pt/tabua-d-aco',sector:'Restauração',location:'Tabuaço, Viseu',follow:false}
];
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
  location:String(s.location||'').slice(0,120),
  follow:s.follow!==false,maxDetails:Math.min(28,Math.max(0,Number(s.maxDetails)||16))
 }));
}
module.exports={getSources};
