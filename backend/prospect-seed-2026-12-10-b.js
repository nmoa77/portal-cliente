// DUIT — 2026-12-10. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Ares do Monte",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Cercal do Alentejo, Setúbal",
    "email": "geral@aresdomonte.com",
    "phone": "962535413",
    "website": "https://www.aresdomonte.com",
    "instagram": "",
    "source": "https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/",
    "observation": "Alojamento turístico em Cercal do Alentejo, Setúbal, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/"
  },
  {
    "company": "Bica da Matinha",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Cercal do Alentejo, Setúbal",
    "email": "reservas@herdadedamatinha.com",
    "phone": "933739245",
    "website": "https://www.herdadedamatinha.com",
    "instagram": "",
    "source": "https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/",
    "observation": "Alojamento turístico em Cercal do Alentejo, Setúbal, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/"
  },
  {
    "company": "Monte Vale Pereiro",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Cercal do Alentejo, Setúbal",
    "email": "info@montevalepereiro.com",
    "phone": "938277430",
    "website": "https://www.montevalepereiro.com",
    "instagram": "",
    "source": "https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/",
    "observation": "Alojamento turístico em Cercal do Alentejo, Setúbal, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/"
  },
  {
    "company": "Vale da Cassiopeia",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Cercal do Alentejo, Setúbal",
    "email": "geral@valedacassiopeia.com",
    "phone": "933674747",
    "website": "",
    "instagram": "",
    "source": "https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/",
    "observation": "Alojamento turístico em Cercal do Alentejo, Setúbal, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://turismo.cm-santiagocacem.pt/alojamento-cercal-do-alentejo/"
  },
  {
    "company": "Monte Novo",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Montargil, Portalegre",
    "email": "bookings@montargilmontenovo.pt",
    "phone": "915347236",
    "website": "http://www.montargilmontenovo.pt/",
    "instagram": "",
    "source": "https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1",
    "observation": "Alojamento turístico em Montargil, Portalegre, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1"
  },
  {
    "company": "Monte do Javali",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Foros do Mocho, Portalegre",
    "email": "info@montedojavali.pt",
    "phone": "938802808",
    "website": "http://www.montedojavali.pt/pt/",
    "instagram": "",
    "source": "https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1",
    "observation": "Alojamento turístico em Foros do Mocho, Portalegre, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1"
  },
  {
    "company": "Monte d'Água",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Foros do Mocho, Portalegre",
    "email": "geral@montedagua.com",
    "phone": "963935565",
    "website": "http://www.montedagua.com/",
    "instagram": "",
    "source": "https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1",
    "observation": "Alojamento turístico em Foros do Mocho, Portalegre, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1"
  },
  {
    "company": "Monte da Barragem",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Foros do Mocho, Portalegre",
    "email": "geral@montedabarragem.pt",
    "phone": "926534969",
    "website": "http://www.montedabarragem.pt/",
    "instagram": "",
    "source": "https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1",
    "observation": "Alojamento turístico em Foros do Mocho, Portalegre, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1"
  },
  {
    "company": "Monte de Portugal",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Farinha Branca, Portalegre",
    "email": "geral@montedeportugal.pt",
    "phone": "919952497",
    "website": "https://www.montedeportugal.pt/",
    "instagram": "",
    "source": "https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1",
    "observation": "Alojamento turístico em Farinha Branca, Portalegre, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1"
  },
  {
    "company": "Hotel Ponte Sor",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Ponte de Sor, Portalegre",
    "email": "geral@hotelpontesor.pt",
    "phone": "242203263",
    "website": "http://www.hotelpontesor.pt/",
    "instagram": "",
    "source": "https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1",
    "observation": "Alojamento turístico em Ponte de Sor, Portalegre, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fmj.pt/wp-content/uploads/Alojamentos.pdf#page=1"
  },
  {
    "company": "Camping Alentejo",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Évora Monte, Évora",
    "email": "info@campingalentejo.com",
    "phone": "268959283",
    "website": "",
    "instagram": "",
    "source": "https://www.cm-estremoz.pt/files/folheto-onde-dormir.pdf#page=2",
    "observation": "Alojamento turístico em Évora Monte, Évora, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-estremoz.pt/files/folheto-onde-dormir.pdf#page=2"
  },
  {
    "company": "Herdade dos Montes Bastos",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Ourique, Beja",
    "email": "geral@herdadedosmontesbastos.com",
    "phone": "967450310",
    "website": "",
    "instagram": "",
    "source": "https://acalgarve.pt/wp-content/uploads/2024/03/GUIA-TECNICO_OURIQUE-1.pdf#page=11",
    "observation": "Alojamento turístico em Ourique, Beja, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://acalgarve.pt/wp-content/uploads/2024/03/GUIA-TECNICO_OURIQUE-1.pdf#page=11"
  },
  {
    "company": "Monte do Alento",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Ourique, Beja",
    "email": "info@alentohotels.com",
    "phone": "910695378",
    "website": "",
    "instagram": "",
    "source": "https://acalgarve.pt/wp-content/uploads/2024/03/GUIA-TECNICO_OURIQUE-1.pdf#page=11",
    "observation": "Alojamento turístico em Ourique, Beja, identificado no guia indicado.",
    "opportunity": "materiais gráficos de apresentação do alojamento e comunicação de estadias nas redes sociais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://acalgarve.pt/wp-content/uploads/2024/03/GUIA-TECNICO_OURIQUE-1.pdf#page=11"
  }
];
try{
 const cols=db.prepare('PRAGMA table_info(prospect_crm)').all().map(c=>c.name);
 for(const col of ['email_area','email_observation','instagram','outreach_channel'])if(!cols.includes(col))db.exec('ALTER TABLE prospect_crm ADD COLUMN '+col+' TEXT');
 const normSite=s=>{try{return new URL(s).hostname.toLowerCase().replace(/^www\./,'')}catch(_){return ''}};
 const oldEmails=new Set(),oldCompanies=new Set(),oldSites=new Set();
 for(const f of fs.readdirSync(__dirname).filter(n=>/^prospect-seed-.*\.js$/i.test(n)&&n!==path.basename(__filename))){
  const txt=fs.readFileSync(path.join(__dirname,f),'utf8');
  for(const m of txt.matchAll(/["']email["']\s*:\s*["']([^"']+)["']/g))oldEmails.add(m[1].trim().toLowerCase());
  for(const m of txt.matchAll(/["']company["']\s*:\s*["']([^"']+)["']/g))oldCompanies.add(m[1].trim().toLowerCase());
  for(const m of txt.matchAll(/["']website["']\s*:\s*["']([^"']+)["']/g)){const site=normSite(m[1]);if(site)oldSites.add(site)}
 }
 const sites=new Set(db.prepare("SELECT website FROM prospect_crm WHERE website IS NOT NULL AND trim(website)<>''").all().map(x=>normSite(x.website)).filter(Boolean));
 const deletedCompany=db.prepare("SELECT 1 FROM deleted_prospects WHERE lower(trim(company))=? LIMIT 1");
 const hasEmail=db.prepare('SELECT 1 FROM users WHERE lower(trim(email))=? LIMIT 1'),hasCompany=db.prepare('SELECT 1 FROM users WHERE is_prospect=1 AND lower(trim(company))=? LIMIT 1');
 const addUser=db.prepare('INSERT INTO users(name,email,password_hash,role,company,phone,is_prospect,is_active) VALUES(?,?,?,?,?,?,1,0)');
 const addCrm=db.prepare("INSERT INTO prospect_crm(user_id,sector,email_area,location,website,instagram,opportunity,idea,email_observation,recommended_plan,solution_text,monthly_value,offer_value,lead_status,priority,notes,proposal_email,outreach_channel,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))");
 const pwd=bcrypt.hashSync(crypto.randomBytes(24).toString('hex'),10),seenE=new Set(),seenC=new Set(),seenS=new Set();let added=0,skipped=0;
 db.transaction(()=>{for(const x of L){const email=x.email.trim().toLowerCase(),company=x.company.trim().toLowerCase(),domain=email.split('@')[1],site=normSite(x.website);
  if(!domain||/^(gmail\.com|hotmail\.com|outlook\.com|yahoo\.[a-z.]+|icloud\.com|sapo\.pt)$/i.test(domain)||/^no-?reply@/i.test(email)||!x.source||!x.email_area||wasDeleted(email)||deletedCompany.get(company)||oldEmails.has(email)||oldCompanies.has(company)||(site&&oldSites.has(site))||seenE.has(email)||seenC.has(company)||(site&&seenS.has(site))||hasEmail.get(email)||hasCompany.get(company)||(site&&sites.has(site))){skipped++;continue}
  seenE.add(email);seenC.add(company);if(site)seenS.add(site);
  const service=x.service==='design'?'design gráfico e materiais comerciais':x.service==='redes'?'gestão de redes sociais':'design gráfico e comunicação nas redes sociais';
  const proposal='Olá, sou o Nuno, da DUIT. Estive a conhecer a '+x.company+'. Posso ajudar com '+service+', nomeadamente com '+x.opportunity.toLowerCase()+' Se fizer sentido para si, terei gosto em conversar consigo. Cumprimentos, Nuno.';
  const id=Number(addUser.run(x.company,email,pwd,'client',x.company,x.phone||'').lastInsertRowid);
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-10).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-10:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-10:',e.message)}
