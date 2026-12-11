'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Database=require('better-sqlite3');

function setup(){
 const db=new Database(':memory:');
 db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,is_prospect INTEGER);"+
  "CREATE TABLE prospect_crm(user_id INTEGER PRIMARY KEY,cta_click_count INTEGER,lead_status TEXT,"+
  "outreach_response TEXT,outreach_question TEXT,outreach_response_reason TEXT,"+
  "outreach_responded_at TEXT,updated_at TEXT);"+
  "CREATE TABLE prospect_cta_followups(user_id INTEGER PRIMARY KEY,stage TEXT,notes TEXT,"+
  "next_contact_at TEXT,updated_at TEXT);");
 db.exec("INSERT INTO users(id,is_prospect) VALUES(1,1),(2,1);"+
  "INSERT INTO prospect_crm(user_id,cta_click_count,lead_status) VALUES(1,2,'contactado'),(2,0,'contactado');");
 let route;
 const mod={exports:{}};
 const src=fs.readFileSync(path.join(__dirname,'prospect-cta-reply-action.js'),'utf8');
 vm.runInNewContext(src,{module:mod,exports:mod.exports,console,require:name=>{
  if(name==='./db')return db;
  if(name==='./auth')return {requireAdmin:()=>{}};
  throw Error('Unsupported require: '+name);
 }},{filename:'prospect-cta-reply-action.js'});
 mod.exports({post:(name,_auth,cb)=>{if(name.includes('register-reply'))route=cb;}});
 const invoke=(id,body)=>{
  const response={status:200,body:null};
  const res={status(n){response.status=n;return this;},json(x){response.body=x;return this;}};
  route({params:{id:String(id)},body},res);
  return response;
 };
 return {db,invoke};
}
test('A CTA click cannot become Lead without a verified real reply',()=>{
 const {db,invoke}=setup();
 try{
  const result=invoke(1,{service:'Design',reply:'A empresa manifestou interesse.'});
  assert.equal(result.status,400);
  assert.equal(db.prepare('SELECT outreach_response FROM prospect_crm WHERE user_id=1').get().outreach_response,null);
 }finally{db.close();}
});
test('Real reply creates one CRM Lead and an overdue follow-up without modifying original LP',()=>{
 const {db,invoke}=setup();
 try{
  const body={service:'Design',reply:'A empresa pediu informações para o novo logótipo.',real_reply_confirmed:true};
  const one=invoke(1,body);assert.equal(one.status,200);
  assert.equal(one.body.lead_created,true);
  const c=db.prepare('SELECT outreach_response,lead_status,outreach_response_reason FROM prospect_crm WHERE user_id=1').get();
  assert.equal(c.outreach_response,'interessado');
  assert.equal(c.lead_status,'respondeu');
  assert.match(c.outreach_response_reason,/Resposta ao seguimento CTA/);
  const f=db.prepare('SELECT stage FROM prospect_cta_followups WHERE user_id=1').get();
  assert.equal(f.stage,'em_conversa');
  assert.equal(db.prepare('SELECT status FROM crm_lead_state WHERE user_id=1').get().status,'novo');
  assert.equal(invoke(1,body).status,409);
 }finally{db.close();}
});
test('Not clicked: cannot fabricate a CTA conversion',()=>{
 const {db,invoke}=setup();
 try{
  const result=invoke(2,{service:'Design',reply:'A empresa pediu informações.',real_reply_confirmed:true});
  assert.equal(result.status,404);
 }finally{db.close();}
});
