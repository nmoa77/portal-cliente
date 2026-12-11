'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('CTA follow-up uses the editable email subject as the HTML heading without repeating benefits',()=>{
 const source=fs.readFileSync(path.join(__dirname,'email.js'),'utf8');
 const module={exports:{}};
 new Function('module','require','process',source)(
  module,name=>{if(name==='crypto')return require('node:crypto');throw Error('Unexpected dependency: '+name);},
  {env:{PORTAL_URL:'https://cliente.duit.pt'}}
 );
 const subject='DUIT Design — visitou a nossa página. Quer avançar?';
 const url='https://cliente.duit.pt/duit-design-interesse.html?token='+'a'.repeat(48);
 const followup=module.exports.T.designPriceConfirmation('Joana','','',{
  variant:'cta_followup',subject,message:'Já visitou a página. Quer avançar?',ctaUrl:url
 });
 assert.equal(followup.subject,subject);
 assert.ok(followup.html.includes(subject));
 assert.ok(followup.html.includes('84 €'));
 assert.ok(followup.html.includes(url));
 assert.ok(followup.html.includes('logo-proposta.png'));
 assert.ok(followup.html.includes('Design? We DUIT.'));
 assert.doesNotMatch(followup.html,/Tem um negócio para gerir\. Do design trato eu\./);
 assert.doesNotMatch(followup.html,/O que ganha com a DUIT Design\?/);
 assert.doesNotMatch(followup.html,/O serviço destina-se às necessidades gráficas correntes/);
 assert.doesNotMatch(followup.body,/O que está incluído:/);

 // O email original de confirmação continua intocado.
 const original=module.exports.T.designPriceConfirmation('Joana');
 assert.match(original.html,/Tem um negócio para gerir\. Do design trato eu\./);
 assert.match(original.html,/O que ganha com a DUIT Design\?/);
 assert.match(original.html,/O serviço destina-se às necessidades gráficas correntes/);
});
