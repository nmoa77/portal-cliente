// DUIT — 2026-12-07. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "TEXAUTO",
    "email_area": "Automóvel",
    "sector": "Mecânica móvel",
    "location": "Leiria",
    "website": "https://www.texauto.pt/",
    "email": "geral@texauto.pt",
    "phone": "",
    "source": "https://www.texauto.pt/contactos",
    "instagram": "",
    "observation": "Mecânica móvel em Leiria.",
    "opportunity": "Divulgação de serviços de mecânica ao domicílio.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.texauto.pt/contactos"
  },
  {
    "company": "Ondal",
    "email_area": "Automóvel",
    "sector": "Comércio automóvel",
    "location": "Leiria",
    "website": "https://www.ondal.pt/",
    "email": "geral@ondal.pt",
    "phone": "",
    "source": "https://www.ondal.pt/contactos",
    "instagram": "",
    "observation": "Comércio automóvel em Leiria.",
    "opportunity": "Apresentação de viaturas e campanhas comerciais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.ondal.pt/contactos"
  },
  {
    "company": "FH Rocha Marques",
    "email_area": "Automóvel",
    "sector": "Stand e oficina",
    "location": "Leiria",
    "website": "https://www.rochamarques.pt/",
    "email": "geral@rochamarques.pt",
    "phone": "",
    "source": "https://www.rochamarques.pt/contactos",
    "instagram": "",
    "observation": "Stand e oficina em Leiria.",
    "opportunity": "Divulgação de viaturas e serviços de oficina.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.rochamarques.pt/contactos"
  },
  {
    "company": "Parceirauto",
    "email_area": "Automóvel",
    "sector": "Serviços de oficina",
    "location": "Leiria",
    "website": "https://www.parceirauto.pt/",
    "email": "geral@parceirauto.pt",
    "phone": "",
    "source": "https://www.parceirauto.pt/pt/contactos",
    "instagram": "",
    "observation": "Serviços de oficina em Leiria.",
    "opportunity": "Materiais de divulgação de serviços de oficina.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.parceirauto.pt/pt/contactos"
  },
  {
    "company": "RCE Auto",
    "email_area": "Automóvel",
    "sector": "Stand automóvel",
    "location": "Seixal, Setúbal",
    "website": "https://www.rceauto.pt/",
    "email": "geral@rceauto.pt",
    "phone": "",
    "source": "https://www.rceauto.pt/contactos",
    "instagram": "",
    "observation": "Stand automóvel em Seixal, Setúbal.",
    "opportunity": "Criativos de apresentação de viaturas.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.rceauto.pt/contactos"
  },
  {
    "company": "ExclusivCar",
    "email_area": "Automóvel",
    "sector": "Stand automóvel",
    "location": "Setúbal",
    "website": "https://exclusivcar.pt/",
    "email": "geral@exclusivcar.pt",
    "phone": "",
    "source": "https://exclusivcar.pt/pagina/contactos/1719",
    "instagram": "",
    "observation": "Stand automóvel em Setúbal.",
    "opportunity": "Criativos de apresentação de viaturas.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://exclusivcar.pt/pagina/contactos/1719"
  },
  {
    "company": "Sebenta Triunfal",
    "email_area": "Centro de Estudos",
    "sector": "Apoio pedagógico",
    "location": "Viseu",
    "website": "https://www.sebentatriunfal.pt/",
    "email": "geral@sebentatriunfal.pt",
    "phone": "232416155",
    "source": "https://www.sebentatriunfal.pt/contactos",
    "instagram": "",
    "observation": "Apoio pedagógico em Viseu.",
    "opportunity": "Divulgação de inscrições e apoio pedagógico.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.sebentatriunfal.pt/contactos"
  },
  {
    "company": "Herdade Água d’Alte",
    "email_area": "Turismo & Alojamento",
    "sector": "Turismo rural",
    "location": "Redondo, Évora",
    "website": "https://herdadeaguadalte.pt/",
    "email": "geral@herdadeaguadalte.pt",
    "phone": "",
    "source": "https://herdadeaguadalte.pt/",
    "instagram": "",
    "observation": "Turismo rural em Redondo, Évora.",
    "opportunity": "Materiais de promoção de estadias em grupo.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://herdadeaguadalte.pt/"
  },
  {
    "company": "Herdadinha",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento rural",
    "location": "Évora",
    "website": "https://herdadinha.pt/",
    "email": "geral@herdadinha.pt",
    "phone": "",
    "source": "https://herdadinha.pt/contactos/",
    "instagram": "",
    "observation": "Alojamento rural em Évora.",
    "opportunity": "Conteúdos de promoção de estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://herdadinha.pt/contactos/"
  },
  {
    "company": "Casa de Baco",
    "email_area": "Turismo & Alojamento",
    "sector": "Turismo rural e restauração",
    "location": "Igrejinha, Évora",
    "website": "https://casadebaco.pt/",
    "email": "geral@casadebaco.pt",
    "phone": "",
    "source": "https://casadebaco.pt/pt/",
    "instagram": "",
    "observation": "Turismo rural e restauração em Igrejinha, Évora.",
    "opportunity": "Promoção visual de alojamento e gastronomia.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://casadebaco.pt/pt/"
  },
  {
    "company": "Valpatas",
    "email_area": "Serviços Profissionais",
    "sector": "Clínica veterinária",
    "location": "Valpaços, Vila Real",
    "website": "https://clinicaveterinariadevalpacos.pt/",
    "email": "geral@clinicaveterinariadevalpacos.pt",
    "phone": "",
    "source": "https://clinicaveterinariadevalpacos.pt/sobre-nos/",
    "instagram": "",
    "observation": "Clínica veterinária em Valpaços, Vila Real.",
    "opportunity": "Materiais informativos de serviços veterinários.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://clinicaveterinariadevalpacos.pt/sobre-nos/"
  },
  {
    "company": "Vet Póvoa",
    "email_area": "Serviços Profissionais",
    "sector": "Clínica veterinária",
    "location": "Coimbra",
    "website": "https://vetpovoa.pt/",
    "email": "geral@vetpovoa.pt",
    "phone": "239445454",
    "source": "https://vetpovoa.pt/contactos/",
    "instagram": "",
    "observation": "Clínica veterinária em Coimbra.",
    "opportunity": "Materiais informativos sobre serviços e urgências.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://vetpovoa.pt/contactos/"
  },
  {
    "company": "O Teu Mestre",
    "email_area": "Centro de Estudos",
    "sector": "Explicações e apoio ao estudo",
    "location": "Viseu",
    "website": "https://oteumestre.pt/",
    "email": "geral@oteumestre.pt",
    "phone": "",
    "source": "https://oteumestre.pt/?lang=en",
    "instagram": "",
    "observation": "Explicações e apoio ao estudo em Viseu.",
    "opportunity": "Campanhas de divulgação de explicações e inscrições.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://oteumestre.pt/?lang=en"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-07).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-07:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-07:',e.message)}
