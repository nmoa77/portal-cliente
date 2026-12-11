'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Database=require('better-sqlite3');

const TOKEN='a'.repeat(48);
function setup(){
 const db=new Database(':memory:');
 db.exec(
 "CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,company TEXT,email TEXT,phone TEXT,is_active INTEGER,is_prospect INTEGER);"+
 "CREATE TABLE prospect_crm(user_id INTEGER PRIMARY KEY,lead_status TEXT,outreach_response TEXT,outreach_question TEXT,priority TEXT,notes TEXT,updated_at TEXT);"+
 "CREATE TABLE prospect_cta_followup_sends(id INTEGER PRIMARY KEY,user_id INTEGER,status TEXT,conversion_token TEXT,converted_at TEXT,conversion_service TEXT,conversion_message TEXT,updated_at TEXT);"+
 "CREATE TABLE landing_pages(id INTEGER PRIMARY KEY,slug TEXT,is_active INTEGER);"+
 "CREATE TABLE landing_page_leads(id INTEGER PRIMARY KEY,landing_page_id INTEGER,name TEXT,company TEXT,email TEXT,phone TEXT,"+
 "utm_source TEXT,utm_medium TEXT,utm_campaign TEXT,user_id INTEGER,source_type TEXT,source_prospect_user_id INTEGER,"+
 "message TEXT,plan TEXT,tracking_token TEXT,continued_at TEXT,design_offer_accepted_at TEXT,design_offer_version TEXT,design_offer_terms TEXT);"+
 "CREATE TABLE prospect_cta_followups(user_id INTEGER PRIMARY KEY,stage TEXT,notes TEXT,next_contact_at TEXT,updated_at TEXT);"+
 "CREATE TABLE crm_lead_state(user_id INTEGER PRIMARY KEY,status TEXT);"+
 "CREATE TABLE landing_page_events(id INTEGER PRIMARY KEY,landing_page_id INTEGER,event TEXT,utm_source TEXT,utm_medium TEXT,utm_campaign TEXT);"
 );
 db.prepare("INSERT INTO users(id,name,company,email,phone,is_active,is_prospect) VALUES(1,'Maria','Oficina da Maria','geral@oficina.pt','210000000',1,1)").run();
 db.prepare("INSERT INTO prospect_crm(user_id,lead_status) VALUES(1,'contactado')").run();
 db.prepare("INSERT INTO landing_pages(id,slug,is_active) VALUES(100,'duit-design',1)").run();
 db.prepare("INSERT INTO prospect_cta_followup_sends(id,user_id,status,conversion_token) VALUES(20,1,'sent',?)").run(TOKEN);
 const mod={exports:{}},sent=[];
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'prospect-cta-final-offer.js'),'utf8'),{
  module:mod,exports:mod.exports,console,process:{env:{PORTAL_URL:'https://cliente.duit.pt'}},Promise,
  require:name=>{
   if(name==='./db')return db;
   if(name==='./email')return {deliver:async(_db,m)=>{sent.push(m);return {sent:true}}};
   throw Error('Unexpected dependency: '+name);
  }
 },{filename:'prospect-cta-final-offer.js'});
 return {db,api:mod.exports,sent};
}
function request(){return {confirm:true,acceptCommitment:true,offerVersion:'duit-design-30-first-month-2-months-v1'};}

test('Opening final DUIT Design page never creates a Lead',()=>{
 const {db,api}=setup();
 try{
  assert.equal(api.status(TOKEN).confirmed,false);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM landing_page_leads').get().n,0);
  assert.equal(db.prepare('SELECT lead_status FROM prospect_crm').get().lead_status,'contactado');
 }finally{db.close();}
});
test('Rejects unknown tokens and offer without explicit acceptance',()=>{
 const {db,api}=setup();
 try{
  assert.equal(api.status('invalid'),null);
  assert.equal(api.confirm('invalid',request()).http,404);
  assert.equal(api.confirm(TOKEN,{confirm:true,acceptCommitment:false,offerVersion:request().offerVersion}).http,400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM landing_page_leads').get().n,0);
 }finally{db.close();}
});
test('Acceptance records pending onboarding, without creating a Lead or active client',()=>{
 const {db,api}=setup();
 try{
  const result=api.confirm(TOKEN,request());
  assert.equal(result.http,200);
  assert.equal(result.offerAccepted,true);
  assert.equal(api.status(TOKEN).confirmed,true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM landing_page_leads').get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM crm_lead_state').get().n,0);
  const accepted=db.prepare('SELECT converted_at,conversion_service,conversion_message FROM prospect_cta_followup_sends').get();
  assert.ok(accepted.converted_at);
  assert.equal(accepted.conversion_service,'duit_design_offer');
  assert.match(accepted.conversion_message,/84 €/);
  assert.equal(db.prepare('SELECT lead_status FROM prospect_crm').get().lead_status,'oferta_aceite');
  assert.equal(db.prepare('SELECT stage FROM prospect_cta_followups').get().stage,'adesao_pendente');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM landing_page_events').get().n,1);
  assert.equal(db.prepare('SELECT is_prospect FROM users').get().is_prospect,1);
  assert.equal(api.confirm(TOKEN,request()).http,200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM landing_page_leads').get().n,0);
 }finally{db.close();}
});
test('Existing Lead is never duplicated by a CTA follow-up offer',()=>{
 const {db,api}=setup();
 try{
  db.prepare("INSERT INTO landing_page_leads(landing_page_id,name,email,user_id) VALUES(100,'Maria','geral@oficina.pt',1)").run();
  assert.equal(api.confirm(TOKEN,request()).http,409);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM landing_page_leads').get().n,1);
  assert.equal(db.prepare('SELECT converted_at FROM prospect_cta_followup_sends').get().converted_at,null);
 }finally{db.close();}
});
test('Only correctly sent emails grant access to final offer',()=>{
 const {db,api}=setup();
 try{
  db.prepare("UPDATE prospect_cta_followup_sends SET status='failed' WHERE id=20").run();
  assert.equal(api.status(TOKEN),null);
  assert.equal(api.confirm(TOKEN,request()).http,404);
 }finally{db.close();}
});
