'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const DB=require('better-sqlite3');
const extra=require('./fiz-billing-extra');
test('credit note must match original, customer and full amount',()=>{
 const r={documentType:'CREDIT_NOTE',parentInvoiceId:'inv1',customer:{ref:'c1'},summary:{total:-123}};
 assert.equal(extra.creditMatches(r,'inv1','c1',12300),true);
 assert.equal(extra.creditMatches(r,'inv2','c1',12300),false);
 assert.equal(extra.creditMatches(r,'inv1','c2',12300),false);
 assert.equal(extra.creditMatches(r,'inv1','c1',12000),false);
});
test('client documents require explicit share, matching email, active owner and revocation',async()=>{
 const db=new DB(':memory:');
 try{
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,company TEXT,email TEXT,role TEXT,is_active INTEGER,is_prospect INTEGER,parent_user_id INTEGER,is_account_owner INTEGER);
  INSERT INTO users VALUES(1,'One','A','a@example.test','client',1,0,NULL,1),(2,'Two','B','b@example.test','client',1,0,NULL,1),(3,'Staff','A','a@example.test','client',1,0,1,0);`);
  const routes={},app=Object.fromEntries(['get','post','delete'].map(m=>[m,(path,...h)=>routes[m+' '+path]=h.at(-1)]));
  let enabled=true;
  const r={id:'inv1',status:'ISSUED',documentType:'INVOICE',number:'FT1',date:'2026-12-17',customer:{ref:'cust1',data:{email:'A@example.test'}},summary:{total:123}};
  extra(app,{db,requireAdmin:()=>{},requireAuth:()=>{},config:()=>({clientDocumentsEnabled:enabled}),connect:async mode=>{assert.equal(mode,'production');return {company:{id:'org1'},getInvoice:async()=>r,pdf:async()=> 'https://storage.googleapis.com/test?signature=x'};}});
  const call=async(method,path,id=1,body={})=>{const out={status:200};await routes[method+' '+path]({params:{id:'inv1'},query:{},body,user:{id,role:'client'}},{set(){},status(s){out.status=s;return this;},json(v){out.data=v;},redirect(s,url){out.status=s;out.url=url;}});return out;};
  const list='/api/client/fiz/documents',pdf=list+'/:id/pdf',share='/api/fiz/documents/:id/share';
  assert.equal((await call('get',list)).data.rows.length,0);
  assert.equal((await call('post',share,1,{confirm:true,user_id:2})).status,409);
  assert.equal((await call('post',share,1,{confirm:true,user_id:3})).status,409);
  assert.equal((await call('post',share,1,{user_id:1})).status,409);
  assert.equal((await call('post',share,1,{confirm:true,user_id:1})).status,200);
  assert.equal((await call('get',list)).data.rows.length,1);
  assert.equal((await call('get',pdf,1)).status,302);
  assert.equal((await call('get',pdf,2)).status,404);
  assert.equal((await call('get',list,3)).status,403);
  r.customer.data.email='changed@example.test';
  assert.equal((await call('get',pdf,1)).status,404);
  assert.equal((await call('get',list)).data.rows.length,0);
  r.customer.data.email='a@example.test';
  enabled=false;assert.equal((await call('get',list)).data.enabled,false);
  enabled=true;assert.equal((await call('delete',share,1,{confirm:true})).status,200);
  assert.equal((await call('get',pdf,1)).status,404);
 }finally{db.close();}
});

test('only the confirmed DUIT sender mailbox bypasses registered client block',()=>{
 const db=new DB(':memory:');
 try{
  db.exec("CREATE TABLE users(role TEXT,email TEXT); INSERT INTO users VALUES('client','info@duit.pt'),('client','other@example.test')");
  assert.equal(extra.sandboxRecipientAllowed(db,'info@duit.pt',{EMAIL_FROM:'DUIT <info@duit.pt>'}),true);
  assert.equal(extra.sandboxRecipientAllowed(db,'info@duit.pt',{EMAIL_FROM:'other@example.test'}),false);
  assert.equal(extra.sandboxRecipientAllowed(db,'other@example.test',{EMAIL_FROM:'other@example.test'}),false);
  assert.equal(extra.sandboxRecipientAllowed(db,'internal@example.test',{}),true);
  assert.equal(extra.sandboxRecipientAllowed(db,'not-an-email',{}),false);
 }finally{db.close();}
});

test('FIZ test emails use DUIT layout with document title and explicit sandbox notice',()=>{
 const {T}=require('./email');
 const f=T.fizDocument({kind:'INVOICE',number:'FT TEST/1',sandbox:true});
 assert.match(f.subject,/\[TESTE FIZ\] Fatura FT TEST\/1/);
 assert.match(f.html,/logo-branco\.png/);
 assert.match(f.html,/assinatura-email\.png/);
 assert.match(f.html,/não tem validade fiscal/);
 assert.match(f.body,/não tem validade fiscal/);
 const r=T.fizDocument({kind:'RECEIPT',number:'RG <script>',sandbox:true});
 assert.match(r.html,/RG &lt;script&gt;/);
 assert.doesNotMatch(r.html,/<script>/);
 assert.match(r.subject,/Recibo/);
});
test('credit notes and extra details are scoped to a selected invoice of the same quote',async()=>{
 const db=new DB(':memory:');
 try{
  const billing=require('./fiz-billing');
  const handlers={},app=Object.fromEntries(['get','post','delete'].map(m=>[m,(path,...h)=>handlers[m+' '+path]=h.at(-1)]));
  const remote=new Map();
  const client={company:{id:'org'},getInvoice:async id=>remote.get(id),credit:async(parent)=>{remote.set('nc1',{id:'nc1',documentType:'CREDIT_NOTE',parentInvoiceId:parent,customer:{ref:'c1'},summary:{total:-50},status:'DRAFT',updatedAt:'rev'});return remote.get('nc1');}};
  billing(app,{db,requireAdmin:()=>{},connect:async()=>client,config:()=>({sandboxReady:true})});
  extra(app,{db,requireAdmin:()=>{},requireAuth:()=>{},connect:async()=>client,config:()=>({sandboxReady:true})});
  for(const [id,q] of [[1,1],[2,1],[3,2]]){
   const ref='REF'+id,customer='c1',snapshot={type:'INVOICE',ref,net:4065,tax:935,total:5000};
   remote.set('i'+id,{id:'i'+id,documentType:'INVOICE',status:'ISSUED',number:'FT'+id,notes:ref,customer:{ref:customer},summary:{amountWithoutTax:40.65,taxAmount:9.35,total:50}});
   db.prepare("INSERT INTO fiz_invoices(id,quote_id,company_id,attempt,snapshot,remote_id,customer_id,state) VALUES(?,?, 'org',?,?,?,?,'ISSUED')").run(id,q,'a'+id,JSON.stringify(snapshot),'i'+id,customer);
  }
  const call=async(method,path,body={},query={})=>{const out={status:200};await handlers[method+' /api/fiz/quotes/:id/'+path]({params:{id:'1'},query,body},{set(){},status(s){out.status=s;return this;},json(v){out.data=v;}});return out;};
  const form={confirm:true,reasonCode:'OPERATION_CANCELLATION',reason:'Teste'};
  assert.equal((await call('post','credit-prepare',{...form,invoice_id:3})).status,409);
  assert.equal((await call('post','credit-prepare',{...form,invoice_id:1})).status,200);
  assert.equal((await call('get','extra',{}, {invoice_id:1})).data.credit.remote_id,'nc1');
  assert.equal((await call('get','extra',{}, {invoice_id:2})).data.credit,null);
 }finally{db.close();}
});
test('email delivery status is read only, scoped to quote and matched to recipient',async()=>{
 const db=new DB(':memory:');
 try{
  const routes={},app=Object.fromEntries(['get','post','delete'].map(m=>[m,(path,...h)=>routes[m+' '+path]=h.at(-1)]));
  let calls=0,response={id:'provider1',to:['info@duit.pt'],last_event:'delivered'};
  extra(app,{db,requireAdmin:()=>{},requireAuth:()=>{},env:{RESEND_API_KEY:'fake'},
   fetcher:async(url,opts)=>{calls++;assert.equal(url,'https://api.resend.com/emails/provider1');assert.equal(opts.method,undefined);return {ok:true,json:async()=>response};}});
  db.prepare("INSERT INTO fiz_document_emails(quote_id,remote_id,kind,attempt,recipient,state,provider_id) VALUES(8,'inv1','INVOICE','a1','info@duit.pt','ACCEPTED','provider1')").run();
  const call=async(id,emailId)=>{const out={status:200};await routes['get /api/fiz/quotes/:id/email-status/:emailId']({params:{id,emailId}},{set(){},status(s){out.status=s;return this;},json(v){out.data=v;}});return out;};
  assert.equal((await call('9','1')).status,409);assert.equal(calls,0);
  assert.equal((await call('8','1')).data.event,'delivered');
  assert.equal(db.prepare('SELECT provider_event FROM fiz_document_emails WHERE id=1').get().provider_event,'delivered');
  response={...response,to:['different@example.test'],last_event:'bounced'};
  assert.equal((await call('8','1')).status,409);
  assert.equal(db.prepare('SELECT provider_event FROM fiz_document_emails WHERE id=1').get().provider_event,'delivered');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM fiz_document_emails').get().n,1);
 }finally{db.close();}
});
