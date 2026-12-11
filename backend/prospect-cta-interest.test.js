'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Database=require('better-sqlite3');
function setup(){
 const db=new Database(':memory:');
 db.exec(
  "CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,company TEXT,email TEXT,phone TEXT,is_prospect INTEGER);"+
  "CREATE TABLE prospect_crm(user_id INTEGER PRIMARY KEY,sector TEXT,location TEXT,lead_status TEXT,"+
  "outreach_response TEXT,outreach_question TEXT,cta_click_count INTEGER,cta_first_clicked_at TEXT,"+
  "cta_last_clicked_at TEXT,cta_target_url TEXT,proposal_view_count INTEGER,email_open_count INTEGER,"+
  "email_sent_at TEXT,resend_status TEXT,outreach_response_reason TEXT,updated_at TEXT);"+
  "CREATE TABLE landing_page_leads(user_id INTEGER);"+
  "CREATE TABLE deleted_prospects(email TEXT,company TEXT);"
 );
 db.prepare("INSERT INTO users(id,name,company,email,phone,is_prospect) VALUES (1,'Empresa A','Empresa A','geral@a.pt','',1),(2,'Empresa B','Empresa B','geral@b.pt','',1),(3,'Empresa C','Empresa C','geral@c.pt','',1)").run();
 db.prepare("INSERT INTO prospect_crm(user_id,lead_status,cta_click_count) VALUES (1,'contactado',2),(2,'contactado',1),(3,'contactado',0)").run();

 const handlers={};let sends=0;
 const source=fs.readFileSync(path.join(__dirname,'prospect-cta-interest.js'),'utf8');
 const mod={exports:{}};
 vm.runInNewContext(source,{
  module:mod,exports:mod.exports,console,process:{env:{PORTAL_URL:'https://cliente.duit.pt'}},
  require:name=>{
   if(name==='node:crypto')return require('node:crypto');
   if(name==='./db')return db;
   if(name==='./auth')return {requireAdmin:(_req,_res,next)=>next&&next()};
   if(name==='./email')return {T:require('./email').T,deliver:async()=>{sends++;return {sent:true,status:'sent',id:'mock-send'}}};
   throw Error('Dependency unexpected: '+name);
  }
 },{filename:'prospect-cta-interest.js'});
 // A tabela email_unsubscribes é criada no registo, depois do seed inicial.
 mod.exports({
  get:(route,...callbacks)=>{handlers['GET '+route]=callbacks.at(-1)},
  post:(route,...callbacks)=>{handlers['POST '+route]=callbacks.at(-1)},
  put:(route,...callbacks)=>{handlers['PUT '+route]=callbacks.at(-1)},
  patch:(route,...callbacks)=>{handlers['PATCH '+route]=callbacks.at(-1)}
 });
 db.prepare("INSERT INTO email_unsubscribes(email) VALUES ('geral@b.pt')").run();
 const call=async(method,route,body={},params={})=>{
  const result={code:200,body:null};
  const res={status(code){result.code=code;return this;},json(obj){result.body=obj;return this;}};
  await handlers[method+' '+route]({body,params},res);
  return result;
 };
 return {db,call,get sends(){return sends;}};
}
test('CTA segment counts unique clicked prospects without treating clickers as confirmed leads',async()=>{
 const x=setup();
 try{
  const result=await x.call('GET','/api/crm/cta-interest');
  assert.equal(result.code,200);
  assert.equal(result.body.count,2);
  assert.equal(result.body.eligible,1);
  assert.equal(result.body.excluded,1);
  assert.match(result.body.rows.find(r=>r.id===2).blocked_reason,/Cancelou/);
 }finally{x.db.close();}
});
test('email draft can be saved without sending any messages',async()=>{
 const x=setup();
 try{
  const result=await x.call('PUT','/api/crm/cta-interest/draft',{
   subject:'Comunicação da {empresa}',
   body:'Olá, sou o Nuno da DUIT. Gostaria de partilhar algumas ideias sobre como podemos melhorar a comunicação da {empresa}.'
  });
  assert.equal(result.code,200);
  const loaded=await x.call('GET','/api/crm/cta-interest');
  assert.match(loaded.body.draft.subject,/Comunicação/);
  assert.equal(x.sends,0);
 }finally{x.db.close();}
});
test('preview never sends emails and excludes unsubscribe recipients',async()=>{
 const x=setup();
 try{
  const r=await x.call('POST','/api/crm/cta-interest/preview',{
   ids:[1,2],subject:'Uma ideia para a {empresa}',
   body:'Olá, sou o Nuno da DUIT. Responda se fizer sentido conhecer a nossa abordagem à comunicação da {empresa}.'
  });
  assert.equal(r.code,200);
  assert.equal(r.body.ready_count,1);
  assert.equal(r.body.blocked.length,1);
  assert.match(r.body.example.html,/logo-proposta\.png/);
  assert.match(r.body.example.html,/assinatura-email\.png/);
  assert.match(r.body.example.html,/Oferta de adesão/);
  assert.match(r.body.example.html,/84 €/);
  assert.match(r.body.example.html,/Design\? We DUIT\./);
  assert.match(r.body.example.html,/QUERO AVANÇAR COM A OFERTA/);
  assert.equal(x.sends,0);
 }finally{x.db.close();}
});
test('no campaign send without explicit approval and an independent legal basis confirmation',async()=>{
 const x=setup();
 try{
  const row={id:1,subject:'Uma ideia para a {empresa}',
   body:'Olá, sou o Nuno da DUIT. Responda se fizer sentido conhecer a nossa abordagem à comunicação da {empresa}.'};
  const blocked=await x.call('POST','/api/crm/cta-interest/send-one',row);
  assert.equal(blocked.code,400);
  assert.equal(x.sends,0);
 }finally{x.db.close();}
});
test('confirmed follow-up is logged and a second send to same contact is blocked',async()=>{
 const x=setup();
 try{
  const row={id:1,subject:'Uma ideia para a {empresa}',
   body:'Olá, sou o Nuno da DUIT. Responda se fizer sentido conhecer a nossa abordagem à comunicação da {empresa}.',
   confirm:'ENVIAR',legal_basis_confirmed:true};
  const first=await x.call('POST','/api/crm/cta-interest/send-one',row);
  assert.equal(first.code,200);
  assert.equal(x.sends,1);
  const second=await x.call('POST','/api/crm/cta-interest/send-one',row);
  assert.equal(second.code,409);
  assert.equal(x.sends,1);
  const r=await x.call('GET','/api/crm/cta-interest');
  assert.equal(r.body.eligible,0);
 }finally{x.db.close();}
});
