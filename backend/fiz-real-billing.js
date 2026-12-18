'use strict';
const {randomUUID}=require('node:crypto');
const {connect,settings,validNif}=require('./fiz-real-preflight');
const {makeSnapshot,toPayment}=require('./fiz-billing');
const {validId}=require('./fiz-client');
const {fiscalMismatch,billingRecipient}=require('./client-fiscal');
const emailTracking=require('./fiz-real-email-status');
const cents=x=>typeof x==='number'&&Number.isFinite(x)?Math.round(x*100):null;
const text=x=>String(x||'').trim();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const date=x=>{const s=text(x).slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s?s:null;};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const issued=r=>['ISSUED','PAID'].includes(r?.status)&&!!r.number;
const methods={'Transferência':'bankTransfer','MB Way':'mbWay','Numerário':'cash','Outro':'other','Multibanco':'multibanco','Cartão':'card','SPIN':'spin'};
const snapshot=row=>JSON.parse(row.snapshot);
const fiscalCustomer=c=>({id:c.id,name:text(c.name||c.companyName),nif:text(c.taxpayerNumber),email:text(c.email).toLowerCase(),address:text(c.address),postalCode:text(c.postalCode),city:text(c.city),country:text(c.country)});
function verifiedCustomer(c,nif){
 const x=fiscalCustomer(c);
 if(!validId(x.id)||!validNif(nif)||x.nif!==nif||c.isArchived===true||x.country!=='PT'||!x.name||!x.address||!x.postalCode||!x.city)throw Error('Ficha fiscal portuguesa do cliente incompleta ou divergente.');
 return x;
}
function invoiceMatch(r,s){
 const c=r?.customer?.data||{};
 return r?.documentType==='INVOICE'&&r.customer?.ref===s.customer.id&&text(c.taxpayerNumber)===s.customer.nif&&text(c.name)===s.customer.name&&text(c.address)===s.customer.address&&text(c.postalCode)===s.customer.postalCode&&text(c.city)===s.customer.city&&text(c.country)===s.customer.country&&r.notes===s.ref&&r.series?.ref===s.series&&r.cae===s.cae&&r.currency==='EUR'&&Boolean(r.isAdvance)===s.advance&&(!s.supplyDate||date(r.taxPointDate||r.date)===s.supplyDate)&&cents(r.summary?.amountWithoutTax)===s.net&&cents(r.summary?.taxAmount)===s.tax&&cents(r.summary?.total)===s.total&&cents(r.summary?.withholdingTaxAmount||0)===0&&Array.isArray(r.items)&&r.items.length===1+s.deductions.length&&r.items.some(i=>i.data?.name===s.description)&&s.deductions.every(d=>r.items.some(i=>i.kind==='ADVANCE_DEDUCTION'&&i.advanceRef?.invoiceId===d.id&&cents(i.meta?.amountWithoutTax)===-d.net));
}
function register(app,{db=require('./db'),requireAdmin=require('./auth').requireAdmin,env=process.env,fetcher=globalThis.fetch,deliver=(...a)=>require('./email').deliver(...a)}={}){
 db.exec('CREATE TABLE IF NOT EXISTS fiz_real_invoices(id INTEGER PRIMARY KEY,quote_id INTEGER NOT NULL,company_id TEXT NOT NULL,attempt TEXT NOT NULL UNIQUE,snapshot TEXT NOT NULL,state TEXT NOT NULL,remote_id TEXT UNIQUE,number TEXT,error TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP); CREATE INDEX IF NOT EXISTS fiz_real_invoice_quote ON fiz_real_invoices(quote_id,id); CREATE TABLE IF NOT EXISTS fiz_real_receipts(id INTEGER PRIMARY KEY,invoice_id INTEGER NOT NULL,quote_id INTEGER NOT NULL,payment_id INTEGER NOT NULL,attempt TEXT NOT NULL UNIQUE,snapshot TEXT NOT NULL,state TEXT NOT NULL,remote_id TEXT UNIQUE,number TEXT,UNIQUE(invoice_id,payment_id)); CREATE TABLE IF NOT EXISTS fiz_real_emails(id INTEGER PRIMARY KEY,quote_id INTEGER NOT NULL,remote_id TEXT NOT NULL,attempt TEXT NOT NULL UNIQUE,state TEXT NOT NULL,recipient TEXT NOT NULL,provider_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);');
 emailTracking.ensureSchema(db);
 const route=(method,path,fn)=>app[method]('/api/fiz/real/quotes/:id'+path,requireAdmin,async(req,res)=>{res.set('Cache-Control','no-store');try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)throw Error('Orçamento inválido.');res.json(await fn(id,req));}catch(e){res.status(409).json({error:String(e.message||'Operação indisponível.').slice(0,240)});}});
 const load=id=>{const q=db.prepare('SELECT q.*,u.name,u.company,u.email,u.is_prospect,u.nif,u.fiscal_name,u.fiscal_address,u.fiscal_postal_code,u.fiscal_city,u.fiscal_country,u.billing_email FROM quotes q JOIN users u ON u.id=q.user_id WHERE q.id=?').get(id);if(!q||q.status!=='accepted'||q.is_prospect)throw Error('Orçamento adjudicado e cliente ativo necessários.');return {q,items:db.prepare('SELECT id,label,amount FROM quote_items WHERE quote_id=? ORDER BY id').all(id),payments:db.prepare('SELECT id,amount,paid_at,method FROM quote_payments WHERE quote_id=? ORDER BY id').all(id)};};
 const rows=id=>db.prepare('SELECT * FROM fiz_real_invoices WHERE quote_id=? ORDER BY id').all(id);
 const receipts=id=>db.prepare('SELECT * FROM fiz_real_receipts WHERE invoice_id=? ORDER BY id').all(id);
 const allReceipts=id=>db.prepare('SELECT * FROM fiz_real_receipts WHERE quote_id=? ORDER BY id').all(id);
 const rowFor=(id,invoiceId)=>{const r=db.prepare('SELECT * FROM fiz_real_invoices WHERE id=? AND quote_id=?').get(Number(invoiceId),id);if(!r)throw Error('Fatura real não associada a este orçamento.');return r;};
 const alloc=(id,pid)=>allReceipts(id).filter(r=>r.payment_id===pid).reduce((n,r)=>n+snapshot(r).cents,0);
 const tally=rr=>rr.reduce((n,r)=>n+snapshot(r).total,0);
 const update=(r,state,error=null,number=null)=>db.prepare('UPDATE fiz_real_invoices SET state=?,error=?,number=COALESCE(?,number) WHERE id=?').run(state,error,number,r.id);
 const confirmed=req=>{if(req.body?.confirm!==true)throw Error('Confirmação manual necessária.');};
 const active=()=>{if(!settings(env).manualEnabled)throw Error('Emissão real bloqueada.');};
 const connection=async()=>{const c=await connect({env,fetcher});if(c.company.readiness.ready!==true||!['STANDARD_MONTHLY','STANDARD_QUARTERLY'].includes(c.company.vatRegime))throw Error('Empresa não pronta ou regime de IVA não suportado por este fluxo. Utilize o FIZ.');return c;};
 const checkCompany=(c,r)=>{if(c.company.id!==r.company_id)throw Error('Empresa FIZ divergente.');};
 const quoteBase=(data,cae)=>makeSnapshot(data.q,data.items,[],'INVOICE',cae);
 const unchanged=(r,data)=>{if(!same(snapshot(r).quoteBase,quoteBase(data,snapshot(r).cae)))throw Error('Orçamento alterado. Reconcilie no FIZ antes de continuar.');};
 const currentFiscal=async(c,s)=>{const customer=verifiedCustomer(await c.get('/customers/'+encodeURIComponent(s.customer.id)),s.customer.nif);if(!same(customer,s.customer)||!c.company.cae.includes(s.cae)||!c.series.some(x=>x.id===s.series))throw Error('Ficha fiscal, CAE ou série alterados.');};
 const emailInfo=(id,remote)=>{const entries=emailTracking.history(db,id,remote);return {email_status:entries[0]?.status||'unsent',email_history:entries};};
 route('get','/state',async(id,req)=>{
  const data=load(id),rr=rows(id),registered=allReceipts(id),config=settings(env);
  let tracking_warning=null;if(req.query?.refresh_email==='1'){try{tracking_warning=await emailTracking.refreshQuote(db,id,{env,fetcher});}catch(_){tracking_warning='Não foi possível atualizar os estados de email.';}}
  // Reconcile drafts issued in the FIZ and unknown issues by reading remote only.
  if(rr.some(r=>r.remote_id&&['DRAFT','ISSUING','ISSUE_REVIEW'].includes(r.state))&&config.keyConfigured){try{const c=await connection();for(const r of rr.filter(r=>r.remote_id&&['DRAFT','ISSUING','ISSUE_REVIEW'].includes(r.state))){checkCompany(c,r);const remote=await c.get('/invoices/'+r.remote_id);if(issued(remote)&&invoiceMatch(remote,snapshot(r)))update(r,'ISSUED',null,remote.number);}}catch(_){}}
  const finalRows=rows(id),total=quoteBase(data,finalRows[0]?snapshot(finalRows[0]).cae:'preview').total;
  const docs=finalRows.map(r=>{const s=snapshot(r),rs=receipts(r.id),balance=Math.max(0,s.total-rs.reduce((n,x)=>n+snapshot(x).cents,0));return {id:r.id,state:r.state,number:r.number,remote_id:r.remote_id,description:s.description,mode:s.mode,total:s.total,net:s.net,tax:s.tax,customer:s.customer,series:s.series,cae:s.cae,supplyDate:s.supplyDate,error:r.error,receipt_remaining:balance,...emailInfo(id,r.remote_id),receipt_options:r.state==='ISSUED'&&balance>0&&!registered.some(x=>x.state!=='ISSUED')?data.payments.filter(p=>!rs.some(x=>x.payment_id===p.id)&&toPayment(p)).map(p=>({id:p.id,date:date(p.paid_at),method:p.method,max_cents:Math.min(balance,Math.max(0,cents(Number(p.amount))-alloc(id,p.id)))})).filter(p=>p.max_cents>0):[],receipts:rs.map(x=>({id:x.id,state:x.state,remote_id:x.remote_id,number:x.number,total:snapshot(x).cents,...emailInfo(id,x.remote_id)}))};});
  const billed=tally(finalRows.filter(r=>r.state==='ISSUED')),reserved=tally(finalRows.filter(r=>r.state!=='ISSUED'));
  const can_prepare=finalRows.every(r=>r.state==='ISSUED'&&same(snapshot(r).quoteBase,quoteBase(data,snapshot(r).cae)))&&!finalRows.some(r=>snapshot(r).mode==='final')&&(total>billed||total===billed&&finalRows.some(r=>snapshot(r).advance));
  return {config,total,tracking_warning,client_nif:text(data.q.nif),billing_email:billingRecipient(data.q),billing_email_custom:!!text(data.q.billing_email),billed,reserved,can_prepare,documents:docs};
 });
 route('post','/nif',async(id,req)=>{
  confirmed(req);
  const nif=text(req.body.nif),data=load(id);
  if(!validNif(nif))throw Error('Indique um NIF português válido.');
  if(text(data.q.nif)&&text(data.q.nif)!==nif)throw Error('Já existe um NIF na ficha. Edite-o em Clientes.');
  if(!text(data.q.nif)&&!db.prepare("UPDATE users SET nif=? WHERE id=? AND role='client' AND (nif IS NULL OR TRIM(nif)='')").run(nif,data.q.user_id).changes)throw Error('Ficha do cliente alterada. Atualize.');
  return {ok:true,nif};
 });
 route('post','/prepare',async(id,req)=>{
  confirmed(req);const body=req.body,data=load(id),mode=body.mode;
  if(!['service','advance','final'].includes(mode)||body.tax_confirmed!==true||body.no_external_invoice!==true)throw Error('Confirme o tipo de faturação, IVA sem retenção e inexistência de documentos externos por conciliar.');
  if(!validId(body.customer_id)||!validId(body.series)||!validNif(body.nif))throw Error('Selecione cliente fiscal e série válidos.');
  const desc=text(body.description);if(!desc||desc.length>120||/[\x00-\x1f\x7f]/.test(desc))throw Error('Descrição inválida.');
  const c=await connection(),cae=text(body.cae);
  if(!c.company.cae.includes(cae)||!c.series.some(s=>s.id===body.series&&s.receiptVerified))throw Error('Selecione CAE e série verificada para FT e RG.');
  if(text(data.q.nif)!==text(body.nif))throw Error('NIF diferente da ficha do cliente.');
  const cust=verifiedCustomer(await c.get('/customers/'+encodeURIComponent(body.customer_id)),body.nif);
  const mismatches=fiscalMismatch(data.q,cust);if(mismatches.length)throw Error('Dados fiscais diferentes no FIZ: '+mismatches.join(', ')+'. Corrija a ficha antes de continuar.');
  if(text(body.customer_name)!==cust.name)throw Error('Confirme o nome fiscal do cliente.');
  const base=quoteBase(data,cae),existing=rows(id);
  if(existing.some(r=>r.state!=='ISSUED'||r.company_id!==c.company.id||!same(snapshot(r).quoteBase,base)||snapshot(r).customer.id!==cust.id))throw Error('Documentos anteriores por reconciliar ou orçamento alterado.');
  const advances=existing.filter(r=>snapshot(r).advance),normal=existing.filter(r=>!snapshot(r).advance);
  if(existing.some(r=>snapshot(r).mode==='final'))throw Error('Fatura final já emitida.');
  if(mode==='service'&&advances.length)throw Error('Existem adiantamentos; utilize a fatura final com dedução.');
  if(mode==='final'&&!advances.length)throw Error('Não existem adiantamentos para deduzir.');
  const remaining=base.total-tally(existing), gross=Number(body.gross_cents);
  if(!Number.isSafeInteger(gross)||gross<0||gross>remaining||mode!=='final'&&gross===0||mode==='final'&&gross!==remaining)throw Error('Valor superior ao saldo ou valor final divergente.');
  const supplyDate=mode==='advance'?null:date(body.supply_date);
  if(mode!=='advance'&&(!supplyDate||supplyDate>today()))throw Error('Indique a data real da prestação do serviço.');
  if(mode==='advance'&&data.payments.reduce((n,p)=>n+(cents(Number(p.amount))||0),0)<tally(advances)+gross)throw Error('O adiantamento tem de corresponder a um pagamento já registado.');
  const attempt=randomUUID(),ref='DUIT-ORC-'+id+'-'+attempt.slice(0,12);
  let net=Math.round(gross*100/123),tax=gross-net,lineNet=net,deductions=[];
  if(mode==='final'){
   lineNet=base.net-normal.reduce((n,r)=>n+snapshot(r).net,0);
   net=lineNet-advances.reduce((n,r)=>n+snapshot(r).net,0);tax=gross-net;
   if(lineNet<=0||net<0||tax<0)throw Error('Valores de adiantamentos por reconciliar.');
   for(const a of advances){const remote=await c.get('/invoices/'+a.remote_id),s=snapshot(a);if(!invoiceMatch(remote,s)||remote.status!=='PAID'||cents(remote.advanceBalance?.remaining)!==s.net||!Array.isArray(remote.advanceBalance?.byRate)||remote.advanceBalance.byRate.length!==1||cents(remote.advanceBalance.byRate[0].base)!==s.net)throw Error('Adiantamento não pago, alterado ou já deduzido. Reconcilie-o no FIZ.');deductions.push({id:a.remote_id,net:s.net});}
  }
  if(mode!=='final'&&net<=0)throw Error('Valor demasiado baixo.');
  const s={quoteBase:base,description:desc,customer:cust,series:body.series,cae,mode,advance:mode==='advance',ref,net,tax,total:gross,lineNet,deductions,supplyDate};
  const realId=db.transaction(()=>{const now=rows(id);if(!same(now,existing)||!same(quoteBase(load(id),cae),base)||fiscalMismatch(load(id).q,cust).length||text(load(id).q.nif)!==cust.nif)throw Error('Orçamento ou faturação alterados. Atualize.');return Number(db.prepare("INSERT INTO fiz_real_invoices(quote_id,company_id,attempt,snapshot,state) VALUES(?,?,?,?,'PREPARING')").run(id,c.company.id,attempt,JSON.stringify(s)).lastInsertRowid);})();
  try{const item=await c.post('/items',{name:desc,type:'SERVICE',...(mode==='final'?{unitPrice:lineNet/100}:{unitPriceWithVat:gross/100}),vatRate:'NORMAL'},attempt+'-item');if(!validId(item?.id))throw Error('Artigo não confirmado.');
   const lines=[{id:item.id,quantity:1,withholdingTaxEnabled:false,...(deductions.length?{lineId:'servico'}:{})},...deductions.map(a=>({kind:'ADVANCE_DEDUCTION',advanceInvoiceId:a.id,parentLineId:'servico',amount:a.net/100}))];
   const draft=await c.post('/invoices',{type:'INVOICE',customerId:cust.id,cae,seriesId:s.series,notes:ref,items:lines,...(s.advance?{isAdvance:true}:{}),...(supplyDate?{taxPointDate:supplyDate+'T00:00:00Z'}:{})},attempt+'-draft');
   if(!validId(draft?.id))throw Error('Rascunho não confirmado.');
   db.prepare("UPDATE fiz_real_invoices SET state='DRAFT',remote_id=? WHERE id=?").run(draft.id,realId);
   const remote=await c.get('/invoices/'+draft.id);
   if(remote.status!=='DRAFT'||!invoiceMatch(remote,s))throw Error('Rascunho criado mas dados/valores não conciliados. Consulte o FIZ.');
   return {ok:true,id:realId};
  }catch(e){db.prepare("UPDATE fiz_real_invoices SET state='REVIEW',error=? WHERE id=?").run('Verifique no FIZ antes de repetir. '+e.message,realId);throw e;}
 });
 route('post','/issue',async(id,req)=>{
  active();confirmed(req);if(req.body.fiscal_confirmation!=='EMITIR FATURA REAL')throw Error('Confirmação fiscal explícita necessária.');
  const r=rowFor(id,req.body.invoice_id),s=snapshot(r),data=load(id),c=await connection();checkCompany(c,r);unchanged(r,data);await currentFiscal(c,s);
  if(text(load(id).q.nif)!==s.customer.nif||fiscalMismatch(load(id).q,s.customer).length)throw Error('Dados fiscais da ficha do cliente alterados; reveja o rascunho.');
  if(!r.remote_id||!['DRAFT','ISSUING','ISSUE_REVIEW'].includes(r.state))throw Error('Rascunho real indisponível.');
  const remote=await c.get('/invoices/'+r.remote_id);
  if(!invoiceMatch(remote,s))throw Error('Rascunho alterado ou divergente.');
  if(issued(remote)){update(r,'ISSUED',null,remote.number);return {ok:true};}
  if(r.state!=='DRAFT'||remote.status!=='DRAFT'||!remote.updatedAt)throw Error('Tentativa anterior por confirmar. Consulte o FIZ.');
  if(s.advance&&data.payments.reduce((n,p)=>n+(cents(Number(p.amount))||0),0)<tally(rows(id).filter(x=>snapshot(x).advance)))throw Error('Adiantamento sem pagamento registado suficiente.');
  for(const d of s.deductions){const a=rows(id).find(x=>x.remote_id===d.id);const ar=await c.get('/invoices/'+d.id);if(!a||!invoiceMatch(ar,snapshot(a))||ar.status!=='PAID'||cents(ar.advanceBalance?.remaining)!==d.net)throw Error('Adiantamento alterado. Reconcilie no FIZ.');}
  if(!db.prepare("UPDATE fiz_real_invoices SET state='ISSUING' WHERE id=? AND state='DRAFT'").run(r.id).changes)throw Error('Emissão já em curso.');
  try{await c.post('/invoices/'+r.remote_id+'/issue',{expectedUpdatedAt:remote.updatedAt},r.attempt+'-issue');const result=await c.get('/invoices/'+r.remote_id);if(!issued(result)||!invoiceMatch(result,s))throw Error('Emissão por confirmar.');update(r,'ISSUED',null,result.number);return {ok:true};}
  catch(e){update(r,'ISSUE_REVIEW','Confirme no FIZ antes de repetir.');throw e;}
 });
 route('post','/receipt',async(id,req)=>{
  active();confirmed(req);if(req.body.fiscal_confirmation!=='EMITIR RECIBO REAL')throw Error('Confirme a emissão fiscal do recibo.');
  const r=rowFor(id,req.body.invoice_id),s=snapshot(r),data=load(id),c=await connection();checkCompany(c,r);unchanged(r,data);await currentFiscal(c,s);
  const p=data.payments.find(p=>p.id===Number(req.body.payment_id)),payment=p&&toPayment(p),value=Number(req.body.receipt_cents);
  if(r.state!=='ISSUED'||!payment||!Number.isSafeInteger(value)||value<=0)throw Error('Pagamento registado e válido necessário.');
  const remote=await c.get('/invoices/'+r.remote_id),all=allReceipts(id),own=receipts(r.id),done=own.reduce((n,x)=>n+snapshot(x).cents,0);
  if(!invoiceMatch(remote,s)||remote.status!=='ISSUED'||cents(remote.summary?.creditNotesTotal||0)!==0||!Array.isArray(remote.payments||[])||(remote.payments||[]).reduce((n,x)=>n+(cents(x.amount)??-1),0)!==done||all.some(x=>x.state!=='ISSUED')||own.some(x=>x.payment_id===p.id)||value>Math.min(s.total-done,payment.cents-alloc(id,p.id)))throw Error('Pagamento indisponível, duplicado ou valores por reconciliar.');
  const attempt=randomUUID(),record={...payment,cents:value};
  const rid=db.transaction(()=>{if(!same(allReceipts(id),all)||!same(load(id).payments,data.payments))throw Error('Pagamento alterado.');return Number(db.prepare("INSERT INTO fiz_real_receipts(invoice_id,quote_id,payment_id,attempt,snapshot,state) VALUES(?,?,?,?,?,'PAYING')").run(r.id,id,p.id,attempt,JSON.stringify(record)).lastInsertRowid);})();
  try{const result=await c.post('/invoices/'+r.remote_id+'/pay',{amount:value/100,method:payment.method,date:payment.date},attempt+'-receipt');if(!validId(result?.receipt?.id))throw Error('Recibo por confirmar.');const rec=await c.get('/invoices/'+result.receipt.id);if(rec.documentType!=='RECEIPT'||rec.parentInvoiceId!==r.remote_id||!rec.number||cents(rec.summary?.total)!==value)throw Error('Recibo não conciliado.');db.prepare("UPDATE fiz_real_receipts SET state='ISSUED',remote_id=?,number=? WHERE id=?").run(rec.id,rec.number,rid);return {ok:true};}catch(e){db.prepare("UPDATE fiz_real_receipts SET state='REVIEW' WHERE id=?").run(rid);throw e;}
 });
 const pdfUrl=async(c,remote)=>{const value=await c.get('/invoices/'+encodeURIComponent(remote)+'/pdf?isDuplicate=false'),raw=typeof value==='string'?value:value?.url;const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!u.search||!(u.hostname==='storage.googleapis.com'||/^[a-z0-9._-]+\.storage\.googleapis\.com$/.test(u.hostname))||u.hostname.includes('sandbox')||u.pathname.includes('fiz-sandbox-userdata'))throw Error('URL PDF inválida.');return raw;};
 route('get','/pdf',async(id,req)=>{
  const r=rowFor(id,req.query.invoice_id),remote=text(req.query.remote_id);if(remote!==r.remote_id&&!receipts(r.id).some(x=>x.remote_id===remote&&x.state==='ISSUED'))throw Error('Documento não associado.');
  const c=await connect({env,fetcher});checkCompany(c,r);return {url:await pdfUrl(c,remote)};
 });
 route('post','/email',async(id,req)=>{
  active();confirmed(req);const r=rowFor(id,req.body.invoice_id),s=snapshot(r),data=load(id),remote=text(req.body.remote_id),c=await connection();checkCompany(c,r);await currentFiscal(c,s);
  const rec=receipts(r.id).find(x=>x.remote_id===remote&&x.state==='ISSUED'),kind=remote===r.remote_id&&r.state==='ISSUED'?'INVOICE':rec?'RECEIPT':null;
  if(!kind)throw Error('Documento real emitido não associado.');
  const doc=await c.get('/invoices/'+remote);
  if(!doc.number||doc.documentType!==kind||kind==='INVOICE'&&!invoiceMatch(doc,s)||kind==='RECEIPT'&&(doc.parentInvoiceId!==r.remote_id||cents(doc.summary?.total)!==snapshot(rec).cents))throw Error('Documento fiscal não conciliado.');
  const to=billingRecipient(data.q);
  if(!to||text(req.body.recipient).toLowerCase()!==to||!text(env.RESEND_API_KEY))throw Error('Confirme o email de faturação registado na ficha do cliente.');
  const attempt=randomUUID();
  db.transaction(()=>{if(billingRecipient(load(id).q)!==to)throw Error('Email de faturação alterado. Atualize e confirme o destinatário.');if(db.prepare("SELECT 1 FROM fiz_real_emails WHERE quote_id=? AND remote_id=? AND state IN ('SENDING','REVIEW')").get(id,remote))throw Error('Envio anterior por confirmar. Consulte o Resend.');db.prepare("INSERT INTO fiz_real_emails(quote_id,remote_id,attempt,state,recipient) VALUES(?,?,?,'SENDING',?)").run(id,remote,attempt,to);})();
  let pdf;
  try{const response=await fetcher(await pdfUrl(c,remote),{headers:{accept:'application/pdf'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});if(!response.ok||!response.body)throw Error('PDF indisponível.');const reader=response.body.getReader(),parts=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>10*1024*1024)throw Error('PDF superior a 10 MB.');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}pdf=Buffer.concat(parts);if(pdf.subarray(0,5).toString()!=='%PDF-')throw Error('PDF inválido.');}catch(e){db.prepare("UPDATE fiz_real_emails SET state='FAILED' WHERE attempt=?").run(attempt);throw e;}
  if(billingRecipient(load(id).q)!==to){db.prepare("UPDATE fiz_real_emails SET state='FAILED' WHERE attempt=?").run(attempt);throw Error('Email de faturação alterado. Nenhum PDF enviado.');}
  try{const template=require('./email').T.fizDocument({kind,number:doc.number,sandbox:false,name:s.customer.name});const result=await deliver(db,{to,...template,kind:'fiz_real_document',force:true,fileAttachments:[{filename:String(doc.number).replace(/[^a-zA-Z0-9_-]+/g,'-')+'.pdf',content:pdf.toString('base64')}],idempotencyKey:'duit-fiz-real-'+attempt});if(result?.status==='suppressed'){db.prepare("UPDATE fiz_real_emails SET state='FAILED',provider_event='suppressed',provider_checked_at=CURRENT_TIMESTAMP WHERE attempt=?").run(attempt);throw Error('Envio bloqueado pela preferência de email do destinatário.');}if(!result?.sent)throw Error('Envio por confirmar.');db.prepare("UPDATE fiz_real_emails SET state='ACCEPTED',provider_id=? WHERE attempt=?").run(result.id||null,attempt);return {ok:true};}catch(e){db.prepare("UPDATE fiz_real_emails SET state='REVIEW' WHERE attempt=? AND state='SENDING'").run(attempt);throw e;}
 });
}
module.exports=register;
module.exports.invoiceMatch=invoiceMatch;
