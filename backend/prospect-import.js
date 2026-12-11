'use strict';
const crypto=require('node:crypto');
const bcrypt=require('bcryptjs');
const db=require('./db');
const {wasDeleted}=require('./prospect-deleted-guard');

const normal=s=>String(s||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
const emailNormal=s=>String(s||'').trim().toLowerCase();
const urlNormal=s=>{try {const u=new URL(String(s||''));return u.hostname.replace(/^www\./,'').toLowerCase()}catch(_){return ''}};
const clamp=(s,n)=>String(s||'').trim().slice(0,n);
const validEmail=s=>/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s);
function insertInto(table,row){
 const keys=Object.keys(row);
 const marks=keys.map(()=>'?').join(',');
 db.prepare('INSERT INTO '+table+' ('+keys.join(',')+') VALUES ('+marks+')').run(...keys.map(k=>row[k]));
}
function importCandidates(entries,{limit=100}={}){
 const max=Math.min(100,Math.max(1,Number(limit)||100));
 const cols=new Set(db.prepare('PRAGMA table_info(prospect_crm)').all().map(x=>x.name));
 const users=db.prepare('SELECT email,company FROM users').all();
 const seenEmails=new Set(users.map(x=>emailNormal(x.email)));
 const seenCompanies=new Set(users.map(x=>normal(x.company)).filter(Boolean));
 const seenWebsites=new Set(db.prepare("SELECT website FROM prospect_crm WHERE COALESCE(website,'')<>''").all().map(x=>urlNormal(x.website)).filter(Boolean));
 const deleted=db.prepare('SELECT email,company FROM deleted_prospects').all();
 const deletedCompanies=new Set(deleted.map(x=>normal(x.company)).filter(Boolean));
 const deletedEmails=new Set(deleted.map(x=>emailNormal(x.email)).filter(Boolean));
 const lp=cols.has('landing_page_id')?db.prepare("SELECT id FROM landing_pages WHERE is_default=1 AND is_active=1 AND slug<>'site-duit' ORDER BY id LIMIT 1").get():null;
 const tpl=cols.has('email_template_id')?db.prepare('SELECT id FROM prospect_email_templates WHERE is_default=1 AND is_active=1 ORDER BY id LIMIT 1').get():null;
 if(cols.has('landing_page_id')&&!lp)throw Error('Landing Page predefinida ativa em falta');
 if(cols.has('email_template_id')&&!tpl)throw Error('Abordagem de email predefinida ativa em falta');
 let imported=0,skipped=0;const issues=[];
 const reasons={invalid:0,existingEmail:0,existingCompany:0,existingWebsite:0,previouslyDeleted:0};
 const skip=(reason)=>{skipped++;reasons[reason]=(reasons[reason]||0)+1;};
 // A conta fica inativa e com password aleatória desconhecida: não abre acesso ao portal.
 const passwordHash=bcrypt.hashSync(crypto.randomBytes(32).toString('hex'),10);
 db.transaction(()=>{
  for(const entry of Array.isArray(entries)?entries:[]){
   if(imported>=max)break;
   const company=clamp(entry.company,160),email=emailNormal(entry.email);
   const location=clamp(entry.location,120),sector=clamp(entry.sector,100)||'Serviços';
   const website=clamp(entry.website,250);
   const cn=normal(company),wn=urlNormal(website);
   const source=clamp(entry.source,700);
   // Só empresas com nome, localidade continental confirmada, prova pública e email profissional.
   if(company.length<4||!validEmail(email)||!location||!source||
      !/^https:\/\//i.test(source)||entry.status!=='verified_public_listing'){
    skip('invalid');continue;
   }
   if(deletedEmails.has(email)||deletedCompanies.has(cn)||wasDeleted(email)){
    skip('previouslyDeleted');continue;
   }
   if(seenEmails.has(email)){skip('existingEmail');continue;}
   if(seenCompanies.has(cn)){skip('existingCompany');continue;}
   if(wn&&seenWebsites.has(wn)){skip('existingWebsite');continue;}
   try{
    const result=db.prepare("INSERT INTO users (name,email,password_hash,role,company,phone,is_prospect,is_active) VALUES (?,?,?,'client',?,NULL,1,0)")
      .run(company,email,passwordHash,company);
    const notes='Recolha pública automática DUIT. Fonte: '+source+'\nExcerto: '+clamp(entry.evidence,650);
    const values={
     user_id:result.lastInsertRowid,
     sector,location,website,instagram:clamp(entry.instagram,200),
     email_area:sector,
     opportunity:'Avaliar oportunidades de melhoria da comunicação visual e digital.',
     idea:'Propor uma análise de design e comunicação adaptada ao setor.',
     recommended_plan:'',solution_text:'',monthly_value:0,offer_value:0,
     lead_status:'por_contactar',priority:'possivel',
     notes,email_observation:'Contacto profissional publicado em '+source,
     outreach_channel:'email',
     landing_page_id:lp?lp.id:null,email_template_id:tpl?tpl.id:null
    };
    const filtered={};
    for(const [key,value] of Object.entries(values))if(cols.has(key))filtered[key]=value;
    insertInto('prospect_crm',filtered);
    seenEmails.add(email);seenCompanies.add(cn);if(wn)seenWebsites.add(wn);
    imported++;
   }catch(e){issues.push({company,error:String(e.message||e).slice(0,160)});throw e;}
  }
 })();
 return {imported,skipped,issues,reasons};
}
module.exports={importCandidates};
