'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validateEmail,structurallyValid}=require('./prospect-validator');
const {headingCards}=require('./prospect-directory');

test('accepts clearly listed business emails even when their domain has no DNS confirmation',async()=>{
 assert.equal(await validateEmail('geral@joaosousaseguros.com'),true);
 assert.equal(await validateEmail('giftland.benedita@gmail.com'),true);
 assert.equal(await validateEmail('noreply@empresa.pt'),false);
 assert.equal(structurallyValid('not-an-email'),false);
});
test('extracts multiple distinct public business contacts from a mainland directory page',async()=>{
 const source={url:'https://benedita.pt/diretorio/',location:'Benedita, Leiria',sector:'Comércio'};
 const html='<main>'+
  '<h4>GIFTLAND - ARTIGOS PARA PRESENTES</h4><p>morada: Benedita, Portugal, 2475</p><p>e-mail: giftland.benedita@gmail.com</p>'+
  '<h4>GiraChave - Mediação Imobiliária</h4><p>morada: Benedita</p><p>e-mail: geral@girachave.pt</p>'+
  '<h4>HAF ELECTRICIDADE - ARTIGOS ELÉTRICOS</h4><p>morada: Benedita</p><p>email: geral.haf@gmail.com</p>'+
  '</main>';
 const entries=headingCards(html,source);
 assert.equal(entries.length,3);
 for(const entry of entries){
  assert.equal(entry.location,'Benedita, Leiria');
  assert.equal(entry.status,'verified_public_listing');
  assert.equal(await validateEmail(entry.email),true);
 }
});
