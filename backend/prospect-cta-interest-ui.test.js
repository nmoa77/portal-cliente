'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('Interesse CTA renders HTML email preview and campaign controls even with zero daily sends',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../public/js/prospect-cta-interest-admin.js'),'utf8');
 const elements=new Map();
 function el(selector){
  if(!elements.has(selector))elements.set(selector,{
   innerHTML:'',textContent:'',value:'',checked:false,disabled:false,srcdoc:'',
   addEventListener(){}
  });
  return elements.get(selector);
 }
 const main={innerHTML:''};
 const page={querySelector:el,addEventListener(){}};
 const doc={
  head:{appendChild(){}},
  getElementById(id){return id==='main'?main:id==='cta-interest-page'?page:null;},
  createElement(){return {textContent:'',id:''};}
 };
 const dataset={
  count:36,eligible:12,excluded:24,offers_accepted:0,converted:0,
  rows:[],
  draft:{subject:'DUIT Design — Quer avançar?',body:'Já visitou a apresentação DUIT Design. A oferta continua disponível.'},
  suggested:{subject:'Oferta DUIT',body:'Texto do seguimento.'},
  send_limit:{daily_remaining:0,daily_cap:25,remaining_reason:'Limite global de 100 emails por dia atingido.'},
  example_html:'<html><body><strong>DUIT Design</strong> · 84 €</body></html>'
 };
 const browser={};
 vm.runInNewContext(source,{
  window:browser,document:doc,
  fetch:async()=>({ok:true,json:async()=>dataset}),
  console:{log(){},warn(){},error(){}}
 },{filename:'prospect-cta-interest-admin.js'});
 assert.equal(typeof browser.duitViewCtaInterest,'function');
 await browser.duitViewCtaInterest(main);
 for(const marker of ['data-preview','data-mail-preview','data-preview-btn','data-suggested',
  'data-save-draft','data-send-btn','data-legal']){
  assert.ok(main.innerHTML.includes(marker),'Missing UI control: '+marker);
 }
 assert.equal(el('[data-mail-preview]').srcdoc,dataset.example_html);
 assert.match(main.innerHTML,/Limite global de 100 emails/);
 assert.doesNotMatch(main.innerHTML,/<\/button>\+|<\/div>\+/);
 assert.ok(main.innerHTML.indexOf('data-preview-btn')<main.innerHTML.indexOf('data-mail-preview'),
  'Os botões da campanha devem aparecer antes do iframe comprido.');
 assert.match(main.innerHTML,/<\/section><\/div>$/);
});
