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

test('NERA pages: extract independent companies when each card has h2 title and h6 E-mail',()=>{
 const source={url:'https://nera.pt/diretorio-de-empresas?sf_paged=2',
  location:'Região do Algarve (diretório NERA)',sector:'Comércio, indústria e serviços'};
 const html='<main>'+
  '<article><h2><a href="/empresa/alvarsol">Alvarsol – Soc. Lavandarias do Algarve, Lda.</a></h2>'+
   '<h6>Atividade</h6><p>Serviços de Limpeza e Manutenção</p>'+
   '<h6>Morada</h6><p>Rua Vasco da Gama, 61-A</p>'+
   '<h6>E-mail</h6><p><a href="mailto:ana.fernandes@garvetur.pt">ana.fernandes@garvetur.pt</a></p></article>'+
  '<article><h2><a href="/empresa/ambileve">AMBILEVE - Equipamentos de Limpeza, Lda.</a></h2>'+
   '<h6>Atividade</h6><p>Produtos de Higiene e Equipamentos Hoteleiros</p>'+
   '<h6>Morada</h6><p>Apt. 653</p>'+
   '<h6>E-mail</h6><p>geral@ambileve.com</p></article></main>'+
  '<footer><p>nera@nera.pt</p></footer>';
 const rows=headingCards(html,source);
 assert.equal(rows.length,2);
 assert.equal(rows[0].company,'Alvarsol – Soc. Lavandarias do Algarve, Lda.');
 assert.equal(rows[1].email,'geral@ambileve.com');
 assert.equal(rows[1].location,'Região do Algarve (diretório NERA)');
});
