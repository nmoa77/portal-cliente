'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseGoogleHTML,searchGoogle,googleTarget}=require('./prospect-web-discovery');

const googleHTML='<html><body>'+
 '<div class="MjjYud"><a href="https://alfa-estudos.pt/contactos"><h3>Centro de Estudos Alfa</h3></a></div>'+
 '<div class="MjjYud"><a href="/url?q=https%3A%2F%2Fconstrucaodelta.com%2Fempresa&amp;sa=U"><h3>Construção Delta</h3></a></div>'+
 '<div><a href="https://www.facebook.com/centroalfa"><h3>Facebook</h3></a></div>'+
 '<div><a href="https://alfa-estudos.pt/contactos"><h3>Duplicado</h3></a></div>'+
 '<div><a href="/search?q=teste">Outra pesquisa</a></div>'+
 '</body></html>';

test('Google: só resultados orgânicos únicos e externos',()=>{
 const rows=parseGoogleHTML(googleHTML);
 assert.deepEqual(rows.map(x=>x.url),[
  'https://alfa-estudos.pt/contactos',
  'https://construcaodelta.com/empresa'
 ]);
 assert.ok(rows.every(x=>typeof x.title==='string'&&!x.email));
});
test('Google: resolve links de redirecionamento sem abrir o redirecionador',()=>{
 assert.equal(googleTarget('/url?q=https%3A%2F%2Fempresa.pt%2Fcontactos&amp;sa=U'),'https://empresa.pt/contactos');
 assert.equal(googleTarget('https://www.google.com/search?q=empresa'),'');
 assert.equal(googleTarget('https://127.0.0.1/admin'),'');
});
test('Pesquisa Google utiliza apenas google.com e nunca Bing',async()=>{
 const requested=[];
 const fetcher=async url=>{
  requested.push(url);
  return {ok:true,status:200,headers:{get:()=> 'text/html'},text:async()=>googleHTML};
 };
 const rows=await searchGoogle('imobiliária Vila Real empresa email contactos Portugal',{fetcher,limit:8});
 assert.equal(rows.length,2);
 assert.equal(requested.length,1);
 assert.match(requested[0],/^https:\/\/www\.google\.com\/search\?/);
 assert.match(requested[0],/q=imobili%C3%A1ria%20Vila%20Real/);
 assert.equal(requested.some(url=>/bing/i.test(url)),false);
});
test('Google com consentimento/robot não ativa motor alternativo',async()=>{
 const requested=[];
 const fetcher=async url=>{
  requested.push(url);
  return {ok:true,status:200,headers:{get:()=> 'text/html'},
   text:async()=>'<html><body>Before you continue to Google</body></html>'};
 };
 await assert.rejects(searchGoogle('construção Braga',{fetcher}),/Google exige consentimento/);
 assert.equal(requested.length,1);
 assert.match(requested[0],/^https:\/\/www\.google\.com/);
});
