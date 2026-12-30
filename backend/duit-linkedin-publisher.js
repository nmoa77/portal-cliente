'use strict';
// LinkedIn personal publishing: isolated queue, no changes to Meta jobs.
const express=require('express');
const db=require('./db');
const {requireAdmin}=require('./auth');
const {cfg}=require('./duit-linkedin-accounts');
const {decrypt}=require('./duit-meta-accounts');
const MAX_IMAGE=8*1024*1024;
const now=()=>Date.now();
const iso=()=>new Date().toISOString();
const validUrn=s=>/^urn:li:(share|ugcPost):\d+$/.test(String(s||''));
const safeError=message=>Object.assign(new Error(message),{safe:true});
function validImage(buf,mime){
 return Buffer.isBuffer(buf)&&buf.length>=12&&buf.length<=MAX_IMAGE&&
 ((mime==='image/jpeg'&&buf[0]===255&&buf[1]===216&&buf[2]===255)||
 (mime==='image/png'&&buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))));
}
function uploadUrl(raw){
 let u;
 try{u=new URL(raw);}catch(_){throw safeError('LinkedIn não devolveu um URL de upload válido. Não foi enviado o conteúdo.');}
 // Both official Assets API upload locations are documented by LinkedIn.
 // Restrict the bearer token to HTTPS, exact hosts and upload paths; never follow redirects.
 const allowed=(u.hostname==='api.linkedin.com'&&u.pathname.startsWith('/mediaUpload/'))||
               (u.hostname==='www.linkedin.com'&&u.pathname.startsWith('/dms-uploads/'));
 if(u.protocol!=='https:'||!allowed||u.port||u.username||u.password||u.hash)
   throw safeError('URL de upload LinkedIn não reconhecido. Não foi enviado o conteúdo.');
 return u.href;
}
async function request(url,token,options,stage){
 let r;
 try{r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(45000),
  headers:{Authorization:'Bearer '+token,'X-Restli-Protocol-Version':'2.0.0',...options.headers}});}
 catch(_){throw safeError(stage+': ligação interrompida. Verifique a publicação no LinkedIn antes de repetir.');}
 if(!r.ok)throw safeError(stage+': LinkedIn devolveu HTTP '+r.status+(r.status===401||r.status===403?' (volte a autorizar a conta e verifique as permissões).':'.'));
 return r;
}
async function send(job,account,token){
 const share={shareCommentary:{text:job.caption},shareMediaCategory:'NONE'};
 if(job.image){
  const init=await request('https://api.linkedin.com/v2/assets?action=registerUpload',token,
   {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({registerUploadRequest:{
     recipes:['urn:li:digitalmediaRecipe:feedshare-image'],owner:account.author_urn,
     serviceRelationships:[{relationshipType:'OWNER',identifier:'urn:li:userGeneratedContent'}],
     supportedUploadMechanism:['SYNCHRONOUS_UPLOAD']
   }})},'Preparação da imagem');
  const data=(await init.json()).value;
  const asset=data?.asset;
  if(!/^urn:li:digitalmediaAsset:[a-zA-Z0-9_-]+$/.test(asset||''))throw safeError('LinkedIn não devolveu uma imagem válida.');
  const mechanism=data?.uploadMechanism?.['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'];
  const url=uploadUrl(mechanism?.uploadUrl);
  const headers={'Content-Type':job.image_mime};
  // LinkedIn's current upload response can request this image-only header.
  if(Object.entries(mechanism?.headers||{}).some(([k,v])=>k.toLowerCase()==='media-type-family'&&v==='STILLIMAGE'))
    headers['media-type-family']='STILLIMAGE';
  await request(url,token,{method:'PUT',headers,body:job.image},'Upload da imagem');
  share.shareMediaCategory='IMAGE';
  share.media=[{status:'READY',media:asset}];
 }
 const response=await request('https://api.linkedin.com/v2/ugcPosts',token,
  {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    author:account.author_urn,lifecycleState:'PUBLISHED',specificContent:{'com.linkedin.ugc.ShareContent':share},
    visibility:{'com.linkedin.ugc.MemberNetworkVisibility':'PUBLIC'}
  })},'Publicação');
 const id=response.headers.get('x-restli-id');
 if(response.status!==201||!validUrn(id))throw safeError('LinkedIn não confirmou o identificador do post. Verifique manualmente antes de repetir.');
 return id;
}
function register(app){
 db.exec(`CREATE TABLE IF NOT EXISTS duit_linkedin_posts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,client_id INTEGER NOT NULL,account_id INTEGER NOT NULL,
  author_urn TEXT NOT NULL,account_name TEXT NOT NULL,caption TEXT NOT NULL,scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',image BLOB,image_mime TEXT,remote_id TEXT,error TEXT,
  processing_at INTEGER,created_at TEXT NOT NULL,updated_at TEXT NOT NULL
 ); CREATE INDEX IF NOT EXISTS duit_linkedin_posts_queue ON duit_linkedin_posts(status,scheduled_at);`);
 const router=express.Router();
 router.use(requireAdmin);
 router.use((req,res,next)=>{
  res.set('Cache-Control','no-store');
  const origin=req.get('origin');
  if(origin&&origin!=='https://cliente.duit.pt')return res.status(403).json({error:'Origem não autorizada'});
  next();
 });
 const accountFor=(id)=>db.prepare("SELECT a.* FROM duit_linkedin_accounts a JOIN users u ON a.client_id=u.id WHERE a.id=? AND a.type='personal' AND u.role='client' AND COALESCE(u.is_prospect,0)=0 AND u.parent_user_id IS NULL").get(id);
 const jobFor=id=>db.prepare('SELECT * FROM duit_linkedin_posts WHERE id=?').get(id);
 const active=(account,date)=>!!account&&!!cfg('personal')&&account.expires_at>Math.max(now(),Date.parse(date))+60000;
 const metadata=`p.id,p.client_id,p.account_id,p.account_name,p.caption,p.scheduled_at,p.status,
  p.remote_id,p.error,p.image_mime,p.created_at,p.updated_at,u.name AS client_name,u.company AS client_company`;
 const getMeta=id=>db.prepare('SELECT '+metadata+' FROM duit_linkedin_posts p JOIN users u ON u.id=p.client_id WHERE p.id=?').get(id);
 function validInput(body){
  const account=accountFor(Number(body.account_id));
  const caption=String(body.caption??'').trim();
  const date=Date.parse(body.scheduled_at);
  if(!account||typeof body.caption!=='string'||caption.length>3000||!Number.isFinite(date))return null;
  return {account,caption,date:new Date(date).toISOString()};
 }
 router.get('/accounts',(_req,res)=>{
  res.json(db.prepare("SELECT a.id,a.client_id,a.name,a.expires_at,u.name AS client_name,u.company AS client_company FROM duit_linkedin_accounts a JOIN users u ON a.client_id=u.id WHERE a.type='personal' AND u.role='client' AND COALESCE(u.is_prospect,0)=0 AND u.parent_user_id IS NULL ORDER BY u.company,a.name").all());
 });
 router.get('/calendar',(req,res)=>{
  const start=String(req.query.start||''),end=String(req.query.end||'');
  const s=Date.parse(start),e=Date.parse(end);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||!Number.isFinite(s)||!Number.isFinite(e)||e<s||e-s>65*86400000)return res.status(400).json({error:'Intervalo inválido'});
  const client=req.query.client_id===undefined?null:Number(req.query.client_id);
  if(client!==null&&(!Number.isSafeInteger(client)||client<=0))return res.status(400).json({error:'Cliente inválido'});
  const rows=db.prepare('SELECT '+metadata+' FROM duit_linkedin_posts p JOIN users u ON u.id=p.client_id WHERE p.scheduled_at>=? AND p.scheduled_at<? AND (? IS NULL OR p.client_id=?) ORDER BY p.scheduled_at LIMIT 1000').all(new Date(s-86400000).toISOString(),new Date(e+172800000).toISOString(),client,client);
  res.json(rows.map(x=>({...x,networks:['linkedin'],kind:'post',linkedin:true})));
 });
 router.get('/posts/:id',(req,res)=>{
  const job=getMeta(Number(req.params.id));if(!job)return res.status(404).json({error:'Publicação não encontrada'});
  res.json(job);
 });
 router.post('/posts',(req,res)=>{
  const v=validInput(req.body||{});if(!v)return res.status(400).json({error:'Conta, texto ou data inválidos (máximo 3000 caracteres).'});
  const result=db.prepare('INSERT INTO duit_linkedin_posts(client_id,account_id,author_urn,account_name,caption,scheduled_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
   .run(v.account.client_id,v.account.id,v.account.author_urn,v.account.name,v.caption,v.date,iso(),iso());
  res.status(201).json(getMeta(result.lastInsertRowid));
 });
 router.patch('/posts/:id',(req,res)=>{
  const id=Number(req.params.id),v=validInput(req.body||{}),job=jobFor(id);
  if(!job||job.status!=='draft')return res.status(409).json({error:'Cancele primeiro o agendamento para editar.'});
  if(!v||v.account.client_id!==job.client_id||v.account.id!==job.account_id||v.account.author_urn!==job.author_urn)return res.status(400).json({error:'Não é possível trocar o perfil de um rascunho. Crie outro post.'});
  const result=db.prepare("UPDATE duit_linkedin_posts SET caption=?,scheduled_at=?,updated_at=? WHERE id=? AND status='draft'").run(v.caption,v.date,iso(),id);
  if(!result.changes)return res.status(409).json({error:'Estado alterado'});
  res.json(getMeta(id));
 });
 router.put('/posts/:id/image',express.raw({type:['image/jpeg','image/png'],limit:MAX_IMAGE}),(req,res)=>{
  const mime=req.get('content-type'),id=Number(req.params.id);
  if(!validImage(req.body,mime))return res.status(400).json({error:'Imagem JPG ou PNG válida, até 8 MB.'});
  const updated=db.prepare("UPDATE duit_linkedin_posts SET image=?,image_mime=?,updated_at=? WHERE id=? AND status='draft'").run(req.body,mime,iso(),id);
  if(!updated.changes)return res.status(409).json({error:'Apenas rascunhos podem ser alterados.'});
  res.json(getMeta(id));
 });
 router.get('/posts/:id/image',(req,res)=>{
  const row=jobFor(Number(req.params.id));if(!row?.image)return res.sendStatus(404);
  res.set('X-Content-Type-Options','nosniff');res.type(row.image_mime).send(row.image);
 });
 router.delete('/posts/:id/image',(req,res)=>{
  const result=db.prepare("UPDATE duit_linkedin_posts SET image=NULL,image_mime=NULL,updated_at=? WHERE id=? AND status='draft'").run(iso(),Number(req.params.id));
  if(!result.changes)return res.status(409).json({error:'Apenas rascunhos podem ser alterados.'});
  res.json({ok:true});
 });
 router.post('/posts/:id/queue',(req,res)=>{
  const id=Number(req.params.id),job=jobFor(id);
  if(!job||job.status!=='draft')return res.status(409).json({error:'Apenas rascunhos podem ser publicados.'});
  const mode=req.body?.mode;
  if(!['now','schedule'].includes(mode)||req.body?.confirm!==true)return res.status(400).json({error:'Confirme a publicação pública no LinkedIn.'});
  const date=mode==='now'?iso():job.scheduled_at;
  if(mode==='schedule'&&Date.parse(date)<=now())return res.status(400).json({error:'Escolha uma data futura.'});
  const a=accountFor(job.account_id);
  if(!active(a,date)||a.author_urn!==job.author_urn||a.client_id!==job.client_id)return res.status(409).json({error:'Autorização expirada, desligada ou insuficiente para a data escolhida. Volte a ligar o perfil.'});
  if(!job.caption&&!job.image)return res.status(400).json({error:'Introduza texto ou uma imagem.'});
  const result=db.prepare("UPDATE duit_linkedin_posts SET status='scheduled',scheduled_at=?,updated_at=?,error=NULL WHERE id=? AND status='draft'").run(date,iso(),id);
  if(!result.changes)return res.status(409).json({error:'Estado alterado'});
  res.json(getMeta(id));
 });
 router.post('/posts/:id/cancel',(req,res)=>{
  const updated=db.prepare("UPDATE duit_linkedin_posts SET status='draft',updated_at=? WHERE id=? AND status='scheduled'").run(iso(),Number(req.params.id));
  if(!updated.changes)return res.status(409).json({error:'O envio já não está agendado.'});
  res.json({ok:true});
 });
 router.post('/posts/:id/reconcile',(req,res)=>{
  const id=Number(req.params.id),action=req.body?.action,remote=String(req.body?.remote_id||'').trim();
  if(req.body?.confirm!==true||!['published','not_published'].includes(action)||(action==='published'&&!validUrn(remote)))return res.status(400).json({error:'Confirmação inválida. Indique o URN do post publicado.'});
  const changed=action==='published'
   ?db.prepare("UPDATE duit_linkedin_posts SET status='published',remote_id=?,error=NULL,image=NULL,image_mime=NULL,updated_at=? WHERE id=? AND status='review'").run(remote,iso(),id)
   :db.prepare("UPDATE duit_linkedin_posts SET status='draft',error=NULL,updated_at=? WHERE id=? AND status='review'").run(iso(),id);
  if(!changed.changes)return res.status(409).json({error:'Apenas publicações em revisão.'});
  res.json(getMeta(id));
 });
 router.delete('/posts/:id',(req,res)=>{
  const updated=db.prepare("DELETE FROM duit_linkedin_posts WHERE id=? AND status='draft'").run(Number(req.params.id));
  if(!updated.changes)return res.status(409).json({error:'Apenas rascunhos podem ser apagados.'});
  res.json({ok:true});
 });
 app.use('/api/linkedin-publisher',router);
 let busy=false;
 async function tick(){
  if(busy)return;busy=true;
  try{
   db.prepare("UPDATE duit_linkedin_posts SET status='review',error='Processamento interrompido. Verifique no LinkedIn antes de repetir.',updated_at=? WHERE status='processing' AND processing_at<?").run(iso(),now()-10*60000);
   const ids=db.prepare("SELECT id FROM duit_linkedin_posts WHERE status='scheduled' AND scheduled_at<=? ORDER BY scheduled_at LIMIT 3").all(iso());
   for(const {id} of ids){
    const changed=db.prepare("UPDATE duit_linkedin_posts SET status='processing',processing_at=?,updated_at=? WHERE id=? AND status='scheduled'").run(now(),iso(),id);
    if(!changed.changes)continue;
    const job=jobFor(id);
    try{
     const account=accountFor(job.account_id);
     if(!active(account,iso())||account.author_urn!==job.author_urn||account.client_id!==job.client_id)throw safeError('Autorização inválida. Volte a ligar o mesmo perfil.');
     const token=JSON.parse(decrypt(account.credentials,cfg('personal').key)).access_token;
     if(!token)throw safeError('Token inválido. Volte a autorizar.');
     const remote=await send(job,account,token);
     db.prepare("UPDATE duit_linkedin_posts SET status='published',remote_id=?,image=NULL,image_mime=NULL,error=NULL,updated_at=? WHERE id=? AND status='processing'").run(remote,iso(),id);
    }catch(e){db.prepare("UPDATE duit_linkedin_posts SET status='review',error=?,updated_at=? WHERE id=? AND status='processing'").run(e.safe?e.message:'Falha no processamento. Verifique a publicação diretamente no LinkedIn.',iso(),id);}
   }
  }catch(_){console.error('[duit-linkedin] erro na fila');}finally{busy=false;}
 }
 setInterval(tick,30000).unref?.();setTimeout(tick,5000).unref?.();
}
module.exports={register,validImage,uploadUrl,validUrn,send};
