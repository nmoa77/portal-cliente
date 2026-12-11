'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {identify}=require('./prospect-identify');

test('accepts a company with one public email and mainland district',()=>{
 const html='<ul><li><h3>ABC Construções, Lda</h3><span>Lisboa</span><a href="mailto:geral@abc.pt">geral@abc.pt</a></li></ul>';
 const rows=identify(html,{url:'https://example.org/diretorio',sector:'Construção'});
 assert.equal(rows.length,1);
 assert.equal(rows[0].company,'ABC Construções, Lda');
 assert.equal(rows[0].email,'geral@abc.pt');
 assert.equal(rows[0].location,'Lisboa');
});
test('extracts first-cell company from public table with plaintext email',()=>{
 const html='<table><tr><th>Nome</th><th>Email</th></tr><tr><td>Quinta Ribeira</td><td>254 000 111</td><td>info@quintaribeira.pt</td></tr></table>';
 const rows=identify(html,{url:'https://example.org/produtores',location:'Tabuaço, Viseu',sector:'Vitivinicultura'});
 assert.equal(rows.length,1);
 assert.equal(rows[0].company,'Quinta Ribeira');
});
test('rejects Madeira or Açores and listings without mainland location',()=>{
 const source={url:'https://example.org/lista'};
 assert.equal(identify('<li><h3>Hotel Atlântico</h3>Funchal <a href="mailto:info@atlantico.pt">Email</a></li>',source).length,0);
 assert.equal(identify('<li><h3>Serviços Exemplo</h3><a href="mailto:info@exemplo.pt">Email</a></li>',source).length,0);
});
test('rejects ambiguous cards and deduplicates one email',()=>{
 const source={url:'https://example.org/lista',location:'Benedita'};
 const ambiguous='<li><h3>Empresa Dupla</h3><a href="mailto:um@exemplo.pt">a</a><a href="mailto:outro@exemplo.pt">b</a></li>';
 assert.equal(identify(ambiguous,source).length,0);
 const one='<li><h3>Empresa Única</h3><a href="mailto:geral@empresa.pt">Email</a></li>';
 assert.equal(identify(one+one,source).length,1);
});

test('mainland postal codes are valid even with street names such as Flores or Santa Maria',()=>{
 const {mainlandLocation}=require('./prospect-identify');
 assert.match(mainlandLocation('Travessa das Flores 2500-123',{}),/2500-123/);
 assert.match(mainlandLocation('Rua de Santa Maria 2900-100',{}),/2900-100/);
 assert.equal(mainlandLocation('Funchal, Madeira 9000-020',{}),'');
 assert.equal(mainlandLocation('Ilha das Flores 9970-000',{}),'');
});
