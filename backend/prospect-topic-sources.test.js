'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Database=require('better-sqlite3');
const {topicSources,matchCatalog,extractCategories,matchCategories}=require('./prospect-topic-sources');
const {headingCards}=require('./prospect-directory');

test('veterinários, dentistas and other sectors resolve to their correct public directories',()=>{
 assert.equal(matchCatalog('veterinários').id,'veterinarios');
 assert.equal(matchCatalog('clínicas veterinárias em Lisboa').id,'veterinarios');
 assert.equal(matchCatalog('dentistas em Braga').id,'dentistas');
 assert.equal(matchCatalog('imobiliárias em Vila Real').id,'imobiliarias');
 assert.equal(matchCatalog('serralharias').id,'serralharias');
 assert.equal(matchCatalog('fisioterapia').id,'fisioterapia');
});
test('repeating a subject advances to different pages rather than repeating an empty Google result',async()=>{
 const db=new Database(':memory:');
 try{
  const blockedFetch=()=>{throw Error('The Google HTTP search must not be required for a known sector');};
  const first=await topicSources(db,'veterinários',{count:12,fetcher:blockedFetch});
  const second=await topicSources(db,'veterinários',{count:12,fetcher:blockedFetch});
  assert.equal(first.sources.length,12);
  assert.equal(second.sources.length,12);
  assert.match(first.sources[0].url,/\/activity\/190\/86\?pg=1&sc=/);
  assert.match(second.sources[0].url,/\/activity\/190\/86\?pg=13&sc=/);
  assert.equal(new Set([...first.sources,...second.sources].map(x=>x.url)).size,24);
  assert.ok(first.sources.every(x=>x.location===''));
 }finally{db.close();}
});
test('directory category extraction allows other user-entered subjects without guessing URLs',()=>{
 const html='<nav><a href="/activity/190/86">Clínicas Veterinárias</a><a href="/activity/90/84">Clínicas Dentárias</a></nav>';
 const cats=extractCategories(html);
 assert.equal(cats.length,2);
 assert.equal(matchCategories('clínicas veterinárias',cats).name,'Clínicas Veterinárias');
 assert.equal(matchCategories('açougues',cats),null);
});
test('public company listing: separate name, address and professional email; reject islands',()=>{
 const source={url:'https://empresas.verportugal.net/activity/190/86?pg=2&sc=',sector:'Serviços médico-veterinários',location:''};
 const html='<div>'+
  '<h3><a href="/show/1">Clínica Veterinária De Mafra Lda</a></h3>'+
  '<p>Morada: Rua Major João Gomes 34-r Mafra</p><p>Email: geral@clinicaveterinariademafra.com</p>'+
  '<h3>Vetsete-Clínica Veterinária</h3>'+
  '<p>Morada: Avenida Liberdade Lote 4 Palmela</p><p>Email: vetset@vetsete.com</p>'+
  '<h3>Clínica Veterinária Ilha</h3><p>Morada: Funchal 9000-010 Madeira</p><p>Email: geral@ilha.pt</p>'+
  '<h3>Clínica Veterinária do Pinhal</h3>'+
  '<p>Morada: Travessa das Flores 2500-123</p><p>Email: geral@pinhalvet.pt</p>'+
  '</div>';
 const result=headingCards(html,source);
 assert.deepEqual(result.map(x=>x.email),[
  'geral@clinicaveterinariademafra.com','vetset@vetsete.com','geral@pinhalvet.pt'
 ]);
 assert.match(result[2].location,/2500-123/);
});
