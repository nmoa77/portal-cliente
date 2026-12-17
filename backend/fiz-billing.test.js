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
