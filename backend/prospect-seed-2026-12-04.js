// DUIT — 2026-12-04. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Prime Physio",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Caldas da Rainha, Leiria",
    "website": "https://primephysio.pt/",
    "email": "geral@primephysio.pt",
    "phone": "912634782",
    "source": "https://primephysio.pt/",
    "instagram": "",
    "observation": "Fisioterapia, nutrição e treino.",
    "opportunity": "folhetos de serviços de reabilitação.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://primephysio.pt/"
  },
  {
    "company": "Serralharia Inovadora",
    "sector": "Serralharia",
    "email_area": "Construção & Engenharia",
    "location": "Bragança",
    "website": "https://serralhariainovadora.pt/",
    "email": "geral@serralhariainovadora.pt",
    "phone": "273381071",
    "source": "https://serralhariainovadora.pt/",
    "instagram": "",
    "observation": "Portas, estores e portões.",
    "opportunity": "portefólio de trabalhos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://serralhariainovadora.pt/"
  },
  {
    "company": "ForPhysio",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Marinha Grande, Leiria",
    "website": "https://www.forphysio.pt/",
    "email": "geral@forphysio.pt",
    "phone": "917730222",
    "source": "https://www.forphysio.pt/pt/contactos",
    "instagram": "",
    "observation": "Unidades em Marinha Grande, Caldas e Lisboa.",
    "opportunity": "materiais informativos de serviços.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.forphysio.pt/pt/contactos"
  },
  {
    "company": "Centro Diagnóstico e Tratamento de Tomar",
    "sector": "Clínica",
    "email_area": "Saúde",
    "location": "Tomar, Santarém",
    "website": "https://cdtonline.pt/",
    "email": "geral@cdtonline.pt",
    "phone": "249329030",
    "source": "https://cdtonline.pt/agendamento/",
    "instagram": "",
    "observation": "Agendamento de consultas por especialidade.",
    "opportunity": "folhetos de consultas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://cdtonline.pt/agendamento/"
  },
  {
    "company": "Serralharia Geral",
    "sector": "Serralharia",
    "email_area": "Construção & Engenharia",
    "location": "Caldas da Rainha, Leiria",
    "website": "https://serralhariageral.pt/",
    "email": "info@serralhariageral.pt",
    "phone": "262098900",
    "source": "https://serralhariageral.pt/contactos/",
    "instagram": "",
    "observation": "Estruturas metálicas e automatismos.",
    "opportunity": "catálogos de soluções.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://serralhariageral.pt/contactos/"
  },
  {
    "company": "Physioclem",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Alcobaça, Leiria",
    "website": "https://www.physioclem.pt/",
    "email": "info.alcobaca@physioclem.pt",
    "phone": "262598239",
    "source": "https://www.physioclem.pt/pt/contactos",
    "instagram": "",
    "observation": "Unidades de fisioterapia e bem-estar.",
    "opportunity": "materiais gráficos de serviços.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.physioclem.pt/pt/contactos"
  },
  {
    "company": "Serralharia Lima",
    "sector": "Serralharia",
    "email_area": "Construção & Engenharia",
    "location": "Esposende, Braga",
    "website": "https://www.serralharialima.com/",
    "email": "geral@serralharialima.com",
    "phone": "253872264",
    "source": "https://www.serralharialima.com/contactos",
    "instagram": "",
    "observation": "Serviços de serralharia.",
    "opportunity": "apresentações comerciais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.serralharialima.com/contactos"
  },
  {
    "company": "Reconectar",
    "sector": "Terapias integrativas",
    "email_area": "Bem-estar",
    "location": "Caldas da Rainha, Leiria",
    "website": "https://www.reconectar-terapias-integrativas.pt/",
    "email": "geral@reconectar.pt",
    "phone": "926794204",
    "source": "https://www.reconectar-terapias-integrativas.pt/contact",
    "instagram": "",
    "observation": "Consultas de terapias integrativas.",
    "opportunity": "folhetos informativos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.reconectar-terapias-integrativas.pt/contact"
  },
  {
    "company": "Autoalegre",
    "sector": "Comércio automóvel",
    "email_area": "Automóvel",
    "location": "Portalegre",
    "website": "https://autoalegre.pt/",
    "email": "geral@autoalegre.pt",
    "phone": "245300900",
    "source": "https://autoalegre.pt/contactos/",
    "instagram": "",
    "observation": "Comercialização e pós-venda automóvel.",
    "opportunity": "materiais promocionais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://autoalegre.pt/contactos/"
  },
  {
    "company": "OSG Car",
    "sector": "Comércio automóvel",
    "email_area": "Automóvel",
    "location": "Portalegre",
    "website": "https://osgcar.pt/",
    "email": "geral@osgcar.pt",
    "phone": "927691558",
    "source": "https://osgcar.pt/",
    "instagram": "",
    "observation": "Venda de veículos usados e seminovos.",
    "opportunity": "materiais gráficos de divulgação de viaturas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://osgcar.pt/"
  },
  {
    "company": "EDAC",
    "sector": "Escola de dança",
    "email_area": "Estúdios de Dança",
    "location": "Coimbra",
    "website": "",
    "email": "geral@edac.pt",
    "phone": "911191593",
    "source": "https://www.aprevidenciaportuguesa.pt/siteapp/wp-content/uploads/2021/03/precario2020_2021.pdf#page=1",
    "instagram": "",
    "observation": "Aulas de ballet e dança contemporânea.",
    "opportunity": "cartazes de aulas e inscrições.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.aprevidenciaportuguesa.pt/siteapp/wp-content/uploads/2021/03/precario2020_2021.pdf#page=1"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-04).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-04:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-04:',e.message)}
