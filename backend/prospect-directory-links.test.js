'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {companyLinks}=require('./prospect-directory-links');

test('reads actual company profile URLs from a Portuguese public district directory',()=>{
 const html='<main>'+
  '<a href="/empresas/oficina-silva">Oficina Silva</a>'+
  '<a href="/empresas/clinica-alfa">Clínica Alfa</a>'+
  '<a href="/categorias/remodelacoes">Remodelações</a>'+
  '<a href="mailto:geral@empresa.pt">Contacto</a>'+
  '<a href="/empresas/oficina-silva">Repetido</a>'+
  '<a href="/locais/porto">Porto</a>'+
  '</main>';
 const links=companyLinks(html,'https://www.ligaempresas.pt/locais/lisboa',{limit:20});
 assert.deepEqual(links.map(x=>x.url),[
  'https://www.ligaempresas.pt/empresas/oficina-silva',
  'https://www.ligaempresas.pt/empresas/clinica-alfa'
 ]);
});
test('does not crawl external domains or nested paths',()=>{
 const html='<a href="https://other.example/empresas/empresa-falsa">A</a>'+
  '<a href="/empresas/empresa-falsa/privado">B</a>'+
  '<a href="https://www.ligaempresas.pt/empresas/oficina-lisboa">C</a>';
 const links=companyLinks(html,'https://www.ligaempresas.pt/locais/lisboa');
 assert.equal(links.length,1);
});
