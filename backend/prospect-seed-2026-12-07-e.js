// DUIT — 2026-12-07. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Serralharia dos Arcos",
    "email_area": "Construção & Engenharia",
    "sector": "Serralharia",
    "location": "Lisboa",
    "website": "https://serralhariadosarcos.pt/",
    "email": "geral@serralhariadosarcos.pt",
    "phone": "",
    "source": "https://serralhariadosarcos.pt/contactos/",
    "instagram": "",
    "observation": "Serralharia em Lisboa.",
    "opportunity": "Portefólio visual de trabalhos e apresentações comerciais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://serralhariadosarcos.pt/contactos/"
  },
  {
    "company": "Dança Leiria",
    "email_area": "Estúdios de Dança",
    "sector": "Escola de dança",
    "location": "Leiria",
    "website": "https://www.dancaleiria.pt/",
    "email": "geral@dancaleiria.pt",
    "phone": "",
    "source": "https://www.dancaleiria.pt/contactos/",
    "instagram": "",
    "observation": "Escola de dança em Leiria.",
    "opportunity": "Criativos de divulgação de modalidades, horários e inscrições.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.dancaleiria.pt/contactos/"
  },
  {
    "company": "NCN Automóveis",
    "email_area": "Automóvel",
    "sector": "Comércio automóvel",
    "location": "Fundão, Castelo Branco",
    "website": "https://www.ncnautomoveis.pt/",
    "email": "geral@ncnautomoveis.pt",
    "phone": "",
    "source": "https://www.ncnautomoveis.pt/contactos/",
    "instagram": "",
    "observation": "Comércio automóvel em Fundão, Castelo Branco.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.ncnautomoveis.pt/contactos/"
  },
  {
    "company": "DTD Automatismos",
    "email_area": "Construção & Engenharia",
    "sector": "Automatismos e portas",
    "location": "Viana do Castelo",
    "website": "https://www.dtdautomatismos.pt/",
    "email": "geral@dtdautomatismos.pt",
    "phone": "",
    "source": "https://www.dtdautomatismos.pt/contactos",
    "instagram": "",
    "observation": "Automatismos e portas em Viana do Castelo.",
    "opportunity": "Portefólio visual de trabalhos e apresentações comerciais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.dtdautomatismos.pt/contactos"
  },
  {
    "company": "Conta G",
    "email_area": "Serviços Profissionais",
    "sector": "Contabilidade e seguros",
    "location": "Mirandela, Bragança",
    "website": "https://contag.pt/",
    "email": "geral@contag.pt",
    "phone": "",
    "source": "https://contag.pt/contabilidade/",
    "instagram": "",
    "observation": "Contabilidade e seguros em Mirandela, Bragança.",
    "opportunity": "Materiais informativos de apresentação dos serviços e conteúdos de divulgação.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://contag.pt/contabilidade/"
  },
  {
    "company": "Topcar Covilhã",
    "email_area": "Automóvel",
    "sector": "Oficina, reboque e stand",
    "location": "Covilhã, Castelo Branco",
    "website": "https://www.topcarcovilha.pt/",
    "email": "geral@topcarcovilha.pt",
    "phone": "",
    "source": "https://www.topcarcovilha.pt/contactos/",
    "instagram": "",
    "observation": "Oficina, reboque e stand em Covilhã, Castelo Branco.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.topcarcovilha.pt/contactos/"
  },
  {
    "company": "Artur Pais",
    "email_area": "Construção & Engenharia",
    "sector": "Serralharia de alumínios",
    "location": "Ponte de Lima, Viana do Castelo",
    "website": "https://www.arturpais.pt/",
    "email": "geral@arturpais.pt",
    "phone": "965253775",
    "source": "https://www.arturpais.pt/contactos/",
    "instagram": "",
    "observation": "Serralharia de alumínios em Ponte de Lima, Viana do Castelo.",
    "opportunity": "Portefólio visual de trabalhos e apresentações comerciais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.arturpais.pt/contactos/"
  },
  {
    "company": "EQ Auto",
    "email_area": "Automóvel",
    "sector": "Importação automóvel",
    "location": "Guarda",
    "website": "https://eqauto.pt/",
    "email": "geral@eqauto.pt",
    "phone": "",
    "source": "https://eqauto.pt/contactos/",
    "instagram": "",
    "observation": "Importação automóvel em Guarda.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://eqauto.pt/contactos/"
  },
  {
    "company": "HPmotors",
    "email_area": "Automóvel",
    "sector": "Reparação e manutenção automóvel multimarca",
    "location": "Guarda",
    "website": "https://www.hpmotors.pt/",
    "email": "geral@hpmotors.pt",
    "phone": "",
    "source": "https://www.hpmotors.pt/",
    "instagram": "",
    "observation": "Reparação e manutenção automóvel multimarca em Guarda.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.hpmotors.pt/"
  },
  {
    "company": "Auto Mecânica dos Galegos",
    "email_area": "Automóvel",
    "sector": "Oficina de reparação automóvel",
    "location": "Guarda",
    "website": "https://automecanicagalegos.pt/",
    "email": "geral@automecanicagalegos.pt",
    "phone": "",
    "source": "https://automecanicagalegos.pt/",
    "instagram": "",
    "observation": "Oficina de reparação automóvel em Guarda.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://automecanicagalegos.pt/"
  },
  {
    "company": "Agropec Ponte de Lima",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Comércio agropecuário",
    "location": "Ponte de Lima, Viana do Castelo",
    "website": "https://agropereira.pt/",
    "email": "geral@agropec.com.pt",
    "phone": "",
    "source": "https://agropereira.pt/contactos",
    "instagram": "",
    "observation": "Comércio agropecuário em Ponte de Lima, Viana do Castelo.",
    "opportunity": "Catálogos e materiais de divulgação da oferta agrícola.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://agropereira.pt/contactos"
  },
  {
    "company": "Gardunhacar",
    "email_area": "Automóvel",
    "sector": "Comércio de viaturas",
    "location": "Fundão, Castelo Branco",
    "website": "https://gardunhacar.pt/",
    "email": "geral@gardunhacar.com",
    "phone": "",
    "source": "https://gardunhacar.pt/",
    "instagram": "",
    "observation": "Comércio de viaturas em Fundão, Castelo Branco.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://gardunhacar.pt/"
  },
  {
    "company": "Irmãos Pinheiro Centro Automotivo",
    "email_area": "Automóvel",
    "sector": "Oficina multimarca",
    "location": "Covilhã, Castelo Branco",
    "website": "https://irmaospinheiroautomotivo.pt/",
    "email": "geral@irmaospinheiroautomotivo.pt",
    "phone": "",
    "source": "https://irmaospinheiroautomotivo.pt/",
    "instagram": "",
    "observation": "Oficina multimarca em Covilhã, Castelo Branco.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://irmaospinheiroautomotivo.pt/"
  },
  {
    "company": "Wisekey",
    "email_area": "Serviços Profissionais",
    "sector": "Contabilidade",
    "location": "Bragança",
    "website": "https://wkey.pt/",
    "email": "geral@wkey.pt",
    "phone": "",
    "source": "https://wkey.pt/contabilidade",
    "instagram": "",
    "observation": "Contabilidade em Bragança.",
    "opportunity": "Materiais informativos de apresentação dos serviços e conteúdos de divulgação.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://wkey.pt/contabilidade"
  },
  {
    "company": "Fundapeças",
    "email_area": "Automóvel",
    "sector": "Comércio de peças automóveis",
    "location": "Fundão, Castelo Branco",
    "website": "https://fundapecas.pt/",
    "email": "geral@fundapecas.pt",
    "phone": "",
    "source": "https://fundapecas.pt/contactos/",
    "instagram": "",
    "observation": "Comércio de peças automóveis em Fundão, Castelo Branco.",
    "opportunity": "Materiais visuais e conteúdos comerciais para divulgar a oferta automóvel.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fundapecas.pt/contactos/"
  },
  {
    "company": "Gomes & Canoso",
    "email_area": "Educação & Formação",
    "sector": "Formação profissional",
    "location": "Viseu",
    "website": "https://gomesecanoso.pt/",
    "email": "geral@gomesecanoso.pt",
    "phone": "",
    "source": "https://gomesecanoso.pt/index.php/site/contactos",
    "instagram": "",
    "observation": "Formação profissional em Viseu.",
    "opportunity": "Criativos para divulgação da oferta formativa e inscrições.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://gomesecanoso.pt/index.php/site/contactos"
  },
  {
    "company": "Selmape",
    "email_area": "Transportes & Logística",
    "sector": "Transporte rodoviário de mercadorias de grande volume",
    "location": "Pombal, Leiria",
    "website": "https://selmape.pt/",
    "email": "geral@selmape.pt",
    "phone": "",
    "source": "https://selmape.pt/contactos/",
    "instagram": "",
    "observation": "Transporte rodoviário de mercadorias de grande volume em Pombal, Leiria.",
    "opportunity": "Apresentações comerciais dos serviços de transporte.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://selmape.pt/contactos/"
  },
  {
    "company": "Pombalog",
    "email_area": "Transportes & Logística",
    "sector": "Serviços transitários nacionais e internacionais",
    "location": "Pombal, Leiria",
    "website": "https://www.pombalog.pt/",
    "email": "geral@pombalog.pt",
    "phone": "",
    "source": "https://www.pombalog.pt/",
    "instagram": "",
    "observation": "Serviços transitários nacionais e internacionais em Pombal, Leiria.",
    "opportunity": "Apresentações comerciais dos serviços de transporte.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.pombalog.pt/"
  },
  {
    "company": "Clínica ABC",
    "email_area": "Saúde",
    "sector": "Clínica",
    "location": "Santarém",
    "website": "https://clinicaabc.pt/",
    "email": "geral@clinicaabc.pt",
    "phone": "",
    "source": "https://clinicaabc.pt/contactos/",
    "instagram": "",
    "observation": "Clínica em Santarém.",
    "opportunity": "Materiais informativos de apresentação dos serviços clínicos.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://clinicaabc.pt/contactos/"
  },
  {
    "company": "Transportes Central Pombalense",
    "email_area": "Transportes & Logística",
    "sector": "Transporte rodoviário nacional e internacional",
    "location": "Pombal, Leiria",
    "website": "https://www.tcp.pt/",
    "email": "geral@tcp.pt",
    "phone": "",
    "source": "https://www.tcp.pt/contactos/",
    "instagram": "",
    "observation": "Transporte rodoviário nacional e internacional em Pombal, Leiria.",
    "opportunity": "Apresentações comerciais dos serviços de transporte.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.tcp.pt/contactos/"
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
