'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseVerPortugal}=require('./prospect-verportugal');

test('custom veterinários: extract real-format mainland company cards with public emails',()=>{
 const source={url:'https://empresas.verportugal.net/activity/190/86?pg=2&sc=',
   sector:'Serviços médico-veterinários',directory:'verportugal'};
 const html='<div>'+
  '<h3><a href="/show/12">Clínica Veterinária De Mafra Lda</a></h3>'+
  '<p>Morada: Rua Major João Gomes 34-r Mafra</p><p>Telefone: 261 241 064</p>'+
  '<p>Email: geral@clinicaveterinariademafra.com</p>'+
  '<h3>Vetsete-Clínica Veterinária</h3>'+
  '<p>Morada: Avenida Liberdade Lote 4-lj 3 Palmela</p>'+
  '<p>Email: vetset@vetsete.com</p>'+
  '<h3>Clínica Veterinária de Água</h3>'+
  '<p>Morada: Rua Flores 2500-123</p><p>Email: info@vetagua.pt</p>'+
  '<h3>Clínica Veterinária Madeira</h3>'+
  '<p>Morada: Funchal 9000-020, Madeira</p><p>Email: geral@vetmadeira.pt</p>'+
  '<h3>Promova a sua empresa no Ver Portugal</h3>'+
  '<p>Morada: Porto</p><p>Email: info@verportugal.net</p></div>';
 const result=parseVerPortugal(html,source);
 assert.deepEqual(result.map(x=>x.email),[
  'geral@clinicaveterinariademafra.com','vetset@vetsete.com','info@vetagua.pt'
 ]);
 assert.match(result[2].location,/2500-123/);
 assert.equal(result[0].sector,'Serviços médico-veterinários');
});
test('rejects businesses without their own public address and email',()=>{
 const source={url:'https://empresas.verportugal.net/activity/190/86',sector:'Veterinária'};
 const html='<h3>Empresa sem morada</h3><p>Email: geral@teste.pt</p>'+
   '<h3>Empresa sem email</h3><p>Morada: Lisboa</p>';
 assert.equal(parseVerPortugal(html,source).length,0);
});
