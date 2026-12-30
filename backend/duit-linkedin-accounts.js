'use strict';
// Separate LinkedIn apps; authorization and account management.
const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { requireAdmin } = require('./auth');
const { encrypt, decrypt } = require('./duit-meta-accounts');
const version=process.env.LINKEDIN_API_VERSION||'202609';
const scopes={personal:'openid profile w_member_social',business:'rw_organization_admin w_organization_social'};
function cfg(type){
  if(!Object.hasOwn(scopes,type))return null;
  const prefix='LINKEDIN_'+type.toUpperCase();
  const id=process.env[prefix+'_CLIENT_ID'], secret=process.env[prefix+'_CLIENT_SECRET'];
  const root=Buffer.from(process.env.DUIT_META_ENCRYPTION_KEY||'','base64url');
  if(!id||!secret||root.length!==32||!/^20\d{2}(0[1-9]|1[0-2])$/.test(version))return null;
  const key=crypto.createHmac('sha256',root).update('duit-linkedin-v1').digest();
  return {id,secret,key,callback:'https://cliente.duit.pt/api/linkedin/'+type+'/callback'};
}
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const failure=(message)=>Object.assign(new Error(message),{safe:true});
const client=id=>Number.isSafeInteger(id)&&id>0&&db.prepare("SELECT id FROM users WHERE id=? AND role='client' AND parent_user_id IS NULL AND COALESCE(is_prospect,0)=0").get(id);
async function json(url,options={}){
  const res=await fetch(url,{...options,signal:AbortSignal.timeout(15000),redirect:'error'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){
    if(res.status===401||res.status===403)throw failure('LinkedIn recusou o acesso. Verifique a aprovação da aplicação e as permissões no separador Auth.');
    if(res.status===429)throw failure('Limite temporário da API LinkedIn. Tente mais tarde.');
    throw failure('LinkedIn devolveu erro HTTP '+res.status+'. Verifique a configuração da aplicação.');
  }
  return data;
}
function api(path,token){
  return json('https://api.linkedin.com/'+path,{headers:{Authorization:'Bearer '+token,'LinkedIn-Version':version,'X-Restli-Protocol-Version':'2.0.0',Accept:'application/json'}});
}
async function candidates(type,token){
  if(type==='personal'){
    const p=await api('v2/userinfo',token);
    if(!p.sub||!/^[a-zA-Z0-9_-]+$/.test(p.sub))throw failure('LinkedIn não devolveu a identificação do perfil.');
    return [{urn:'urn:li:person:'+p.sub,name:String(p.name||'Perfil LinkedIn')}];
  }
  const ids=new Set();
  for(let start=0;start<1000;start+=100){
    const data=await api('rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=100&start='+start,token);
    for(const a of data.elements||[]){
      const urn=a.organization||a.organizationTarget;
      if(a.state==='APPROVED'&&a.role==='ADMINISTRATOR'&&/^urn:li:organization:\d+$/.test(urn||''))ids.add(urn);
    }
    if(!data.paging?.links?.some(x=>x.rel==='next'))break;
    if(start===900)throw failure('Demasiadas páginas disponíveis. Contacte o suporte.');
  }
  if(!ids.size)throw failure('Não foram encontradas páginas onde tenha o papel de administrador.');
  const result=[];
  // Resolve names individually; do not allow an unidentified page to be selected accidentally.
  for(const urn of ids){
    const p=await api('rest/organizations/'+urn.split(':').pop(),token);
    if(p.localizedName)result.push({urn,name:String(p.localizedName)});
  }
  if(!result.length)throw failure('Não foi possível identificar as páginas autorizadas.');
  return result;
}
function register(app){
  db.exec(`
    CREATE TABLE IF NOT EXISTS duit_linkedin_states (state TEXT PRIMARY KEY,admin_id INTEGER NOT NULL,client_id INTEGER NOT NULL,type TEXT NOT NULL,expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS duit_linkedin_pending (admin_id INTEGER NOT NULL,type TEXT NOT NULL,client_id INTEGER NOT NULL,payload TEXT NOT NULL,expires_at INTEGER NOT NULL, PRIMARY KEY(admin_id,type));
    CREATE TABLE IF NOT EXISTS duit_linkedin_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT,client_id INTEGER NOT NULL,type TEXT NOT NULL,author_urn TEXT NOT NULL,name TEXT NOT NULL,credentials TEXT NOT NULL,expires_at INTEGER NOT NULL,connected_at TEXT NOT NULL DEFAULT (datetime('now')),UNIQUE(type,author_urn));
    CREATE TABLE IF NOT EXISTS duit_linkedin_notices (admin_id INTEGER PRIMARY KEY,message TEXT NOT NULL,expires_at INTEGER NOT NULL);
  `);
  const router=express.Router();
  router.use(requireAdmin);
  router.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(req.get('origin')&&req.get('origin')!=='https://cliente.duit.pt')return res.status(403).json({error:'Origem não autorizada'});
    next();
  });
  const clean=()=>{
    for(const table of ['duit_linkedin_states','duit_linkedin_pending','duit_linkedin_notices'])db.prepare('DELETE FROM '+table+' WHERE expires_at<=?').run(Date.now());
  };
  router.get('/accounts',(req,res)=>{
    clean();
    const accounts=db.prepare(`SELECT a.id,a.client_id,a.type,a.author_urn,a.name,a.expires_at,a.connected_at,u.name AS client_name,u.company AS client_company FROM duit_linkedin_accounts a JOIN users u ON a.client_id=u.id ORDER BY a.client_id,a.type,a.name`).all();
    const pending=[];
    for(const row of db.prepare('SELECT * FROM duit_linkedin_pending WHERE admin_id=?').all(req.user.id)){
      try{const p=JSON.parse(decrypt(row.payload,cfg(row.type).key));pending.push({type:row.type,client_id:row.client_id,candidates:p.candidates});}catch(_){}
    }
    const notice=db.prepare('SELECT message FROM duit_linkedin_notices WHERE admin_id=?').get(req.user.id);
    db.prepare('DELETE FROM duit_linkedin_notices WHERE admin_id=?').run(req.user.id);
    res.json({configured:{personal:!!cfg('personal'),business:!!cfg('business')},accounts,pending,notice:notice?.message||null});
  });
  router.post('/:type/connect',(req,res)=>{
    const type=req.params.type,c=cfg(type),clientId=Number(req.body?.client_id);
    if(!c)return res.status(503).json({error:'Aplicação LinkedIn não configurada no Railway.'});
    if(!client(clientId))return res.status(400).json({error:'Selecione um cliente válido.'});
    clean();
    const state=crypto.randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM duit_linkedin_states WHERE admin_id=? AND type=?').run(req.user.id,type);
    db.prepare('DELETE FROM duit_linkedin_pending WHERE admin_id=? AND type=?').run(req.user.id,type);
    db.prepare('INSERT INTO duit_linkedin_states VALUES(?,?,?,?,?)').run(hash(state),req.user.id,clientId,type,Date.now()+600000);
    const url=new URL('https://www.linkedin.com/oauth/v2/authorization');
    for(const [k,v] of Object.entries({response_type:'code',client_id:c.id,redirect_uri:c.callback,state,scope:scopes[type]}))url.searchParams.set(k,v);
    res.json({url:url.href});
  });
  router.post('/:type/select',(req,res)=>{
    clean();
    const type=req.params.type,c=cfg(type);
    const row=db.prepare('SELECT * FROM duit_linkedin_pending WHERE admin_id=? AND type=?').get(req.user.id,type);
    if(!row||!c||!client(row.client_id))return res.status(410).json({error:'Autorização expirada. Volte a ligar.'});
    let p;
    try{p=JSON.parse(decrypt(row.payload,c.key));}catch(_){return res.status(410).json({error:'Autorização inválida. Volte a ligar.'});}
    const picked=p.candidates.find(x=>x.urn===req.body?.urn);
    if(!picked||p.expires_at<=Date.now())return res.status(400).json({error:'Conta inválida ou autorização expirada.'});
    const owner=db.prepare('SELECT client_id FROM duit_linkedin_accounts WHERE type=? AND author_urn=?').get(type,picked.urn);
    if(owner&&owner.client_id!==row.client_id)return res.status(409).json({error:'Esta conta já está ligada a outro cliente.'});
    const credentials=encrypt(JSON.stringify({access_token:p.access_token,refresh_token:p.refresh_token||null,refresh_expires_at:p.refresh_expires_at||null}),c.key);
    db.transaction(()=>{
      db.prepare(`INSERT INTO duit_linkedin_accounts (client_id,type,author_urn,name,credentials,expires_at) VALUES(?,?,?,?,?,?)
       ON CONFLICT(type,author_urn) DO UPDATE SET name=excluded.name,credentials=excluded.credentials,expires_at=excluded.expires_at,connected_at=datetime('now')`).run(row.client_id,type,picked.urn,picked.name,credentials,p.expires_at);
      db.prepare('DELETE FROM duit_linkedin_pending WHERE admin_id=? AND type=?').run(req.user.id,type);
    })();
    res.json({ok:true});
  });
  router.delete('/accounts/:id',(req,res)=>{
    const id=Number(req.params.id);
    if(db.prepare("SELECT id FROM duit_linkedin_posts WHERE account_id=? AND status IN ('draft','scheduled','processing','review') LIMIT 1").get(id))return res.status(409).json({error:'Existem publicações LinkedIn pendentes. Resolva-as antes de desligar o perfil.'});
    const out=db.prepare('DELETE FROM duit_linkedin_accounts WHERE id=?').run(id);
    if(!out.changes)return res.status(404).json({error:'Conta não encontrada.'});
    res.json({ok:true});
  });
  app.use('/api/linkedin',router);
  app.get('/api/linkedin/:type/callback',requireAdmin,async(req,res)=>{
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    const type=req.params.type,c=cfg(type);
    const state=String(req.query.state||'');
    const row=db.prepare('SELECT * FROM duit_linkedin_states WHERE state=?').get(hash(state));
    if(!c||!row||row.type!==type||row.admin_id!==req.user.id||row.expires_at<=Date.now())return res.status(403).send('Autorização LinkedIn inválida ou expirada. Volte ao Duit Media.');
    db.prepare('DELETE FROM duit_linkedin_states WHERE state=?').run(row.state);
    try{
      if(req.query.error||!req.query.code){
        const code=typeof req.query.error==='string'?req.query.error:'';
        const kind=type==='business'?'Página de empresa':'Perfil pessoal';
        const expected=scopes[type].split(' ').join(', ');
        const messages={
          unauthorized_scope_error:'A aplicação não tem todas as permissões pedidas ('+expected+'). Verifique Auth → OAuth 2.0 scopes.',
          invalid_scope:'A aplicação não tem todas as permissões pedidas ('+expected+'). Verifique Auth → OAuth 2.0 scopes.',
          access_denied:'O acesso foi recusado no LinkedIn. Confirme a autorização e o estado do produto no separador Products.',
          user_cancelled_authorize:'Autorização cancelada. Volte a ligar a conta e aceite o pedido.',
          user_cancelled_login:'Login cancelado. Volte a ligar a conta.',
          invalid_request:'Pedido inválido. Confirme o Client ID e o URL de redirecionamento no separador Auth.',
          temporarily_unavailable:'Serviço temporariamente indisponível. Tente novamente.',
          server_error:'Erro temporário do LinkedIn. Tente novamente.'
        };
        // Do not display or log provider descriptions, OAuth codes, or tokens.
        const known=Object.hasOwn(messages,code);
        throw failure(kind+': '+(known?messages[code]+' ('+code+')':'Autorização não concluída. Confirme Products e Auth → OAuth 2.0 scopes: '+expected+'.'));
      }
      const t=await json('https://www.linkedin.com/oauth/v2/accessToken',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code:String(req.query.code),redirect_uri:c.callback,client_id:c.id,client_secret:c.secret})});
      if(!t.access_token||!Number.isFinite(Number(t.expires_in))||Number(t.expires_in)<=0)throw failure('LinkedIn não devolveu um token válido.');
      if(t.scope){const granted=new Set(String(t.scope).split(/[ ,]+/));if(!scopes[type].split(' ').every(s=>granted.has(s)))throw failure('As permissões necessárias não foram concedidas.');}
      const list=await candidates(type,t.access_token);
      const payload={candidates:list,access_token:t.access_token,expires_at:Date.now()+Number(t.expires_in)*1000,refresh_token:t.refresh_token||null,refresh_expires_at:t.refresh_token_expires_in?Date.now()+Number(t.refresh_token_expires_in)*1000:null};
      db.prepare('INSERT OR REPLACE INTO duit_linkedin_pending VALUES(?,?,?,?,?)').run(req.user.id,type,row.client_id,encrypt(JSON.stringify(payload),c.key),Date.now()+900000);
    }catch(e){
      db.prepare('INSERT OR REPLACE INTO duit_linkedin_notices VALUES(?,?,?)').run(req.user.id,e.safe?e.message:'Não foi possível concluir a ligação LinkedIn. Tente novamente.',Date.now()+900000);
    }
    res.redirect(303,'/admin.html#duit-media');
  });
}
module.exports={register,cfg};
