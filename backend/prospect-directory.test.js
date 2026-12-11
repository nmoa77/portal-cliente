'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {headingCards}=require('./prospect-directory');
const {findLinks}=require('./prospect-detail');

test('Benedita: extract public business emails from one directory page including free email domains',()=>{
 const source={url:'https://benedita.pt/diretorio/',sector:'Comércio e serviços',location:'Benedita, Leiria'};
 const html='<main>'+
  '<h4>MERCADINHO AVENIDA - MERCEARIA</h4><p>email: mercadinhodaavenida2024@gmail.com</p>'+
  '<h4>CLÍNICA DO RIO</h4><p>email: geral@clinicadorio.pt</p>'+
  '<h4>ESTÚDIO VIDRO</h4><p>email: info@estudiovidro.pt</p>'+
  '<h4>MLP BARREIRO - ELECTRODOMÉSTICOS</h4><p>email: mlpbarreiro@gmail.com</p></main>';
 const result=headingCards(html,source);
 assert.deepEqual(result.map(x=>x.email),['mercadinhodaavenida2024@gmail.com','geral@clinicadorio.pt','info@estudiovidro.pt','mlpbarreiro@gmail.com']);
 assert.equal(result[0].company,'MERCADINHO AVENIDA - MERCEARIA');
 assert.equal(result[0].location,'Benedita, Leiria');
});
test('Reject directory links that are email addresses or tracking tokens',()=>{
 const html='<main>'+
  '<a href="inferno.oficial.bardisco">Inferno Oficial Bardisco</a>'+
  '<a href="geral@dentaldesigninstitute.com">Dental Design Institute</a>'+
  '<a href="lWz84hff8ALp32ask84MO5mpoD892uP03lANMkkArHR4d25Pfr8a0xD">Tracking</a>'+
  '<a href="https://benedita.pt/diretorio/empresa-decoracao">Empresa Decoração</a></main>';
 const links=findLinks(html,'https://benedita.pt/diretorio/');
 assert.deepEqual(links.map(x=>x.url),['https://benedita.pt/diretorio/empresa-decoracao']);
});
test('Do not infer company emails from municipal footer',()=>{
 const source={url:'https://benedita.pt/diretorio/',location:'Benedita, Leiria'};
 const html='<main><h4>Oficina Azevedo</h4><p>Oficina automóvel de reparação</p></main><footer><p>info@oficinaazevedo.pt</p></footer>';
 assert.equal(headingCards(html,source).length,0);
});
