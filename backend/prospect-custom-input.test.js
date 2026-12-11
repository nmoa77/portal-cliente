'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseCustomInput}=require('./prospect-custom-input');

test('custom search accepts arbitrary district, sector and words',()=>{
 const p=parseCustomInput('  imobiliária Vila Real empresa email contactos Portugal  ');
 assert.deepEqual(p,{type:'query',value:'imobiliária Vila Real empresa email contactos Portugal',
  display:'imobiliária Vila Real empresa email contactos Portugal'});
 const p2=parseCustomInput('arquitetos Matosinhos');
 assert.equal(p2.value,'arquitetos Matosinhos');
});
test('custom analysis accepts an HTTPS company page directly',()=>{
 const p=parseCustomInput('https://empresa.pt/contactos');
 assert.deepEqual(p,{type:'url',value:'https://empresa.pt/contactos',display:'https://empresa.pt/contactos'});
});
test('www addresses are normalized to HTTPS',()=>{
 const p=parseCustomInput('www.empresa.pt');
 assert.equal(p.type,'url');
 assert.equal(p.value,'https://www.empresa.pt/');
});
test('private, non-HTTPS, malformed and empty inputs are rejected',()=>{
 for(const bad of ['', 'a', 'http://empresa.pt', 'https://127.0.0.1/', 'https://localhost/', 'https://empresa.local', 'https://empresa.test']){
  assert.throws(()=>parseCustomInput(bad));
 }
});
