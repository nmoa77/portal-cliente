'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fiz=require('./fiz-client');
const register=require('./fiz-billing');
const Database=require('better-sqlite3');

test('produção apenas consulta, mesmo com chave configurada',async()=>{
 const requested=[];
 const c=await fiz.connect('production',{env:{FIZ_READ_API_KEY:'fake-read'},fetcher:async(url,opts)=>{
  requested.push([url,opts.method]);
  return {ok:true,json:async()=>({id:'account1',environment:'production',cae:['1234']})};
 }});
 await assert.rejects(c.issue('invoice','revision','attempt'),/apenas consulta/);
 await assert.rejects(c.pay('invoice',{cents:100,date:'2026-12-17',method:'cash'},'attempt'),/apenas consulta/);
 assert.equal(requested.length,1);
});
test('sandbox exige chave de teste + emissão automática desativada e confirma ambiente',async()=>{
 const env={FIZ_API_KEY:'fiz_test_fake',FIZ_MODE:'sandbox',FIZ_AUTO_INVOICE:'false'};
 assert.equal(fiz.settings(env).sandboxReady,true);
 assert.equal(fiz.settings({...env,FIZ_AUTO_INVOICE:'true'}).sandboxReady,false);
 await assert.rejects(fiz.connect('sandbox',{env,fetcher:async()=>({ok:true,json:async()=>({id:'account1',environment:'production'})})}),/ambiente/);
});
test('orçamento adjudicado, valores e fatura-recibo integral',()=>{
 const q={id:1,user_id:2,status:'accepted'},items=[{id:1,label:'Design',amount:100}];
 const s=register.makeSnapshot(q,items,[],'INVOICE','1234');
 assert.equal(s.total,12300);
 assert.throws(()=>register.makeSnapshot({...q,status:'sent'},items,[],'INVOICE','1234'),/adjudicado/);
 assert.throws(()=>register.makeSnapshot(q,items,[{id:1,amount:50,paid_at:'2026-12-17',method:'Transferência'}],'INVOICE_RECEIPT','1234'),/único pagamento/);
 const fr=register.makeSnapshot(q,items,[{id:1,amount:123,paid_at:'2026-12-17',method:'Transferência'}],'INVOICE_RECEIPT','1234');
 assert.equal(fr.payment.method,'bankTransfer');
});
test('fluxo manual: preparar, bloquear duplicados, conferir revisão e emitir recibos parciais',async()=>{
 const db=new Database(':memory:');
 try{
  db.exec(`
   CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,company TEXT);
   CREATE TABLE quotes(id INTEGER PRIMARY KEY,user_id INTEGER,number TEXT,title TEXT,status TEXT);
   CREATE TABLE quote_items(id INTEGER PRIMARY KEY,quote_id INTEGER,label TEXT,amount REAL);
   CREATE TABLE quote_payments(id INTEGER PRIMARY KEY,quote_id INTEGER,amount REAL,paid_at TEXT,method TEXT);
   CREATE TABLE subscriptions(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,status TEXT);
   INSERT INTO users VALUES(1,'Cliente teste','Empresa teste');
   INSERT INTO quotes VALUES(1,1,'ORC-1','Design','accepted');
   INSERT INTO quote_items VALUES(1,1,'Design',100);
   INSERT INTO quote_payments VALUES(1,1,50,'2026-12-17',NULL),(2,1,73,'2026-12-17','MB Way');
  `);
  const routes={},app=Object.fromEntries(['get','post'].map(m=>[m,(path,...h)=>routes[m+' '+path]=h.at(-1)]));
  let remote,creates=0,issues=0,pays=0;
  const remoteReceipts=new Map();
  const client={company:{id:'sandbox1',cae:['1234']},environment:'sandbox',
   createDraft:async(s)=>{creates++;remote={id:'inv1',documentType:s.type,customer:{ref:'cust1'},notes:s.ref,summary:{amountWithoutTax:100,taxAmount:23,total:123},status:'DRAFT',updatedAt:'rev1',payments:[]};return {id:'inv1',customerId:'cust1'};},
   getInvoice:async(id)=>id==='inv1'?remote:remoteReceipts.get(id),
   issue:async()=>{issues++;remote.status='ISSUED';remote.number='TEST-1';},
   pay:async(id,p)=>{pays++;remote.payments.push({amount:p.cents/100});if(remote.payments.reduce((a,x)=>a+x.amount,0)===123)remote.status='PAID';
    const receipt={id:'r'+pays,documentType:'RECEIPT',parentInvoiceId:id,number:'RG-'+pays,summary:{total:p.cents/100}};
    remoteReceipts.set(receipt.id,receipt);return {receipt};}
  };
  register(app,{db,requireAdmin:()=>{},connect:async()=>client,config:()=>({sandboxReady:true})});
  const call=async(method,path,body={})=>{
   const result={status:200};await routes[method+' /api/fiz/quotes/:id'+path]({params:{id:'1'},query:{},body},{set(){},status(s){result.status=s;return this;},json(v){result.data=v;}});return result;
  };
  assert.equal((await call('post','/prepare',{type:'INVOICE',cae:'1234'})).status,409);
  assert.equal((await call('post','/prepare',{type:'INVOICE_RECEIPT',cae:'1234',confirm:true})).status,409);
  assert.equal(creates,0);
  assert.equal((await call('post','/prepare',{type:'INVOICE',cae:'1234',confirm:true})).status,200);
  assert.equal((await call('post','/prepare',{type:'INVOICE',cae:'1234',confirm:true})).status,409);
  assert.equal(creates,1);
  assert.equal((await call('get','')).data.remote.matches,true);
  assert.equal((await call('post','/issue',{confirm:true,revision:'wrong'})).status,409);
  remote.summary.total=124;
  assert.equal((await call('post','/issue',{confirm:true,revision:'rev1'})).status,409);
  remote.summary.total=123;
  assert.equal((await call('post','/issue',{confirm:true,revision:'rev1'})).status,200);
  assert.equal(issues,1);
  assert.equal((await call('post','/receipt',{confirm:true,payment_id:1})).status,409);
  assert.equal((await call('post','/receipt',{confirm:true,payment_id:1,payment_method:'fake'})).status,409);
  assert.equal((await call('post','/receipt',{confirm:true,payment_id:1,payment_method:'Transferência'})).status,200);
  assert.equal(db.prepare('SELECT method FROM quote_payments WHERE id=1').get().method,null);
  assert.equal((await call('post','/receipt',{confirm:true,payment_id:1})).status,409);
  assert.equal((await call('post','/receipt',{confirm:true,payment_id:2})).status,200);
  assert.equal(pays,2);
  assert.equal((await call('get','')).data.receipts.length,2);
 }finally{db.close();}
});
test('partial invoices reserve gross total and allocate one payment across invoices without double-counting',async()=>{
 const db=new Database(':memory:');
 try{
  db.exec(`
   CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,company TEXT);
   CREATE TABLE quotes(id INTEGER PRIMARY KEY,user_id INTEGER,number TEXT,title TEXT,status TEXT);
   CREATE TABLE quote_items(id INTEGER PRIMARY KEY,quote_id INTEGER,label TEXT,amount REAL);
   CREATE TABLE quote_payments(id INTEGER PRIMARY KEY,quote_id INTEGER,amount REAL,paid_at TEXT,method TEXT);
   CREATE TABLE subscriptions(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,status TEXT);
   INSERT INTO users VALUES(1,'Cliente teste','Empresa teste');
   INSERT INTO quotes VALUES(1,1,'ORC-1','Design','accepted'),(2,1,'ORC-2','Design','accepted');
   INSERT INTO quote_items VALUES(1,1,'Design',1000),(2,2,'Design',1000);
   INSERT INTO quote_payments VALUES(1,1,1230,'2026-12-17','Transferência');
  `);
  const routes={},app=Object.fromEntries(['get','post'].map(m=>[m,(path,...h)=>routes[m+' '+path]=h.at(-1)]));
  const remote=new Map();let seq=0,rc=0;
  const client={company:{id:'s1',cae:['1234']},environment:'sandbox',
   createDraft:async(s)=>{const id='i'+(++seq);remote.set(id,{id,documentType:s.type,customer:{ref:'cust1'},notes:s.ref,summary:{amountWithoutTax:s.net/100,taxAmount:s.tax/100,total:s.total/100},status:'DRAFT',updatedAt:'rev',payments:[]});return {id,customerId:'cust1'};},
   getInvoice:async id=>remote.get(id),
   issue:async id=>{const r=remote.get(id);r.status='ISSUED';r.number='FT-'+id;},
   pay:async(id,p)=>{const r=remote.get(id);r.payments.push({amount:p.cents/100});if(r.payments.reduce((n,x)=>n+x.amount,0)===r.summary.total)r.status='PAID';const receipt={id:'r'+(++rc),documentType:'RECEIPT',parentInvoiceId:id,number:'RG-'+rc,summary:{total:p.cents/100}};remote.set(receipt.id,receipt);return {receipt};}
  };
  register(app,{db,requireAdmin:()=>{},connect:async()=>client,config:()=>({sandboxReady:true})});
  const call=async(method,path,body={},query={},quote='1')=>{const out={status:200};await routes[method+' /api/fiz/quotes/:id'+path]({params:{id:quote},query,body},{set(){},status(s){out.status=s;return this;},json(v){out.data=v;}});return out;};
  const prep=gross=>call('post','/prepare',{confirm:true,type:'INVOICE',cae:'1234',gross_cents:gross,description:'Design · Orç. ORC-1'});
  assert.equal((await call('post','/prepare',{confirm:true,type:'INVOICE',cae:'1234',gross_cents:50000,description:'x'.repeat(121)})).status,409);
  const first=await prep(50000);assert.equal(first.status,200);const a=first.data.invoice_id;
  assert.equal((await prep(10000)).status,409);
  let view=(await call('get','',{}, {invoice_id:a})).data;
  assert.equal(view.remaining,73000);assert.equal(view.reserved,50000);assert.equal(view.billed,0);
  assert.equal(view.document.snapshot.description,'Design · Orç. ORC-1');assert.equal(view.document.snapshot.lines[0].label,'Design · Orç. ORC-1');assert.equal(view.document.snapshot.lines[0].grossCents,50000);assert.equal(view.document.snapshot.net,40650);assert.equal(view.document.snapshot.tax,9350);assert.equal(view.document.snapshot.total,50000);
  assert.equal((await call('post','/issue',{confirm:true,invoice_id:a,revision:'rev'}, {},'2')).status,409);
  assert.equal((await call('post','/issue',{confirm:true,invoice_id:a,revision:'rev'})).status,200);
  assert.equal((await prep(73001)).status,409);
  const second=await prep(73000);assert.equal(second.status,200);const b=second.data.invoice_id;assert.notEqual(a,b);
  assert.equal((await call('post','/issue',{confirm:true,invoice_id:b,revision:'rev'})).status,200);
  view=(await call('get','',{}, {invoice_id:'new'})).data;assert.equal(view.billed,123000);assert.equal(view.remaining,0);assert.equal(view.documents.length,2);
  assert.equal((await prep(1)).status,409);
  assert.equal((await call('post','/receipt',{confirm:true,invoice_id:a,payment_id:1,receipt_cents:50001})).status,409);
  assert.equal((await call('post','/receipt',{confirm:true,invoice_id:a,payment_id:1,receipt_cents:50000})).status,200);
  assert.equal((await call('post','/receipt',{confirm:true,invoice_id:b,payment_id:1,receipt_cents:73001})).status,409);
  assert.equal((await call('post','/receipt',{confirm:true,invoice_id:b,payment_id:1,receipt_cents:73000})).status,200);
  view=(await call('get','',{}, {invoice_id:b})).data;assert.equal(view.payments[0].available_cents,0);assert.equal(view.receipts.length,1);assert.equal(view.receipts[0].snapshot.cents,73000);
  assert.equal(rc,2);
  assert.equal((await call('post','/receipt',{confirm:true,invoice_id:b,payment_id:1,receipt_cents:1})).status,409);
  // A finished sandbox cycle can be repeated without modifying the quote or prior documents.
  assert.equal(view.canStartCycle,true);
  assert.equal((await call('post','/new-cycle',{test_cycle:1})).status,409);
  assert.equal((await call('post','/new-cycle',{confirm:true,test_cycle:1})).status,200);
  assert.equal((await call('post','/new-cycle',{confirm:true,test_cycle:1})).status,409);
  view=(await call('get','')).data;
  assert.equal(view.test_cycle,2);assert.equal(view.remaining,123000);assert.equal(view.billed,0);
  assert.equal(view.payments[0].available_cents,123000);assert.equal(view.documents.length,2);assert.equal(view.document,null);
  assert.equal((await call('post','/receipt',{confirm:true,invoice_id:b,payment_id:1,receipt_cents:1})).status,409);
  assert.equal((await call('post','/prepare',{confirm:true,type:'INVOICE',cae:'1234',gross_cents:123000,test_cycle:1})).status,409);
  const third=await call('post','/prepare',{confirm:true,type:'INVOICE',cae:'1234',gross_cents:123000,test_cycle:2,description:'Design integral · Orç. ORC-1'});
  assert.equal(third.status,200);const c=third.data.invoice_id;
  assert.equal((await call('post','/new-cycle',{confirm:true,test_cycle:2,archive:true})).status,409);
  assert.equal((await call('post','/issue',{confirm:true,invoice_id:c,revision:'rev'})).status,200);
  assert.equal((await call('post','/receipt',{confirm:true,invoice_id:c,payment_id:1,receipt_cents:123000})).status,200);
  assert.equal((await call('post','/new-cycle',{confirm:true,test_cycle:2,archive:true})).status,200);
  view=(await call('get','')).data;
  assert.equal(view.test_cycle,3);assert.equal(view.archived_through,2);assert.equal(view.remaining,123000);
  assert.equal(view.documents.length,3);assert.equal(view.payments[0].available_cents,123000);assert.equal(view.document,null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM fiz_invoice_receipts').get().n,3);
  assert.equal(db.prepare('SELECT amount FROM quote_payments WHERE id=1').get().amount,1230);
  assert.equal((await call('get','',{}, {invoice_id:b})).data.historical,true);
  assert.equal((await call('get','',{}, {invoice_id:b})).data.receipts.length,1);

 }finally{db.close();}
});
test('migration preserves original invoice and receipt rows idempotently',()=>{
 const db=new Database(':memory:');
 try{
  const app={get(){},post(){}},opts={db,requireAdmin:()=>{},connect:async()=>{},config:()=>({})};
  register(app,opts);
  db.prepare("INSERT INTO fiz_quote_documents(quote_id,company_id,attempt,snapshot,remote_id,state) VALUES(1,'org','old-a',?,'remote-a','ISSUED')").run(JSON.stringify({total:12300}));
  db.prepare("INSERT INTO fiz_quote_receipts(quote_id,payment_id,attempt,snapshot,remote_id,state) VALUES(1,5,'old-r',?,'remote-r','ISSUED')").run(JSON.stringify({cents:5000}));
  register(app,opts);register(app,opts);
  const d=db.prepare("SELECT * FROM fiz_invoices WHERE attempt='old-a'").all();
  assert.equal(d.length,1);
  const r=db.prepare("SELECT * FROM fiz_invoice_receipts WHERE attempt='old-r'").all();assert.equal(r.length,1);assert.equal(r[0].invoice_id,d[0].id);
 }finally{db.close();}
});

 test('editable invoice description is sent as the sandbox service name without changing gross amount',async()=>{
 const calls=[];
 const c=await fiz.connect('sandbox',{env:{FIZ_API_KEY:'fiz_test_fake',FIZ_MODE:'sandbox',FIZ_AUTO_INVOICE:'false'},fetcher:async(url,opts)=>{
  calls.push({url,body:opts.body?JSON.parse(opts.body):null});return {ok:true,json:async()=>url.endsWith('/company')?{id:'sandbox1',environment:'sandbox',cae:['1234']}:{id:'id'+calls.length}};
 }});
 const description='Branding · 50% · Orç. 2026-106';
 await c.createDraft({type:'INVOICE',cae:'1234',ref:'DUIT-TESTE',description,lines:[{label:description,cents:1000,grossCents:1230}]},'attempt');
 assert.equal(calls.find(x=>x.url.endsWith('/items')).body.name,description);
 assert.equal(calls.find(x=>x.url.endsWith('/items')).body.unitPriceWithVat,12.3);
 assert.equal(calls.find(x=>x.url.endsWith('/invoices')).body.notes,'DUIT-TESTE');
});
