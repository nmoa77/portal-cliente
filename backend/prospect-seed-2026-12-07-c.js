// DUIT — 2026-12-07. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Transportes MEG",
    "email_area": "Transportes & Logística",
    "sector": "Transporte e logística",
    "location": "Tondela, Viseu",
    "website": "https://meg.pt/",
    "email": "geral@meg.pt",
    "phone": "",
    "source": "https://meg.pt/contactos/",
    "instagram": "",
    "observation": "Transporte e logística em Tondela, Viseu.",
    "opportunity": "Apresentação comercial dos serviços de transporte a potenciais clientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://meg.pt/contactos/"
  },
  {
    "company": "Carla Beca Rodrigues",
    "email_area": "Serviços Profissionais",
    "sector": "Arquitetura e decoração de interiores",
    "location": "Mêda, Guarda",
    "website": "https://carlabecarodrigues.pt/",
    "email": "geral@carlabecarodrigues.pt",
    "phone": "",
    "source": "https://carlabecarodrigues.pt/contactos/",
    "instagram": "",
    "observation": "Arquitetura e decoração de interiores em Mêda, Guarda.",
    "opportunity": "Portefólio visual de projetos e apresentação comercial dos serviços.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://carlabecarodrigues.pt/contactos/"
  },
  {
    "company": "Idealização",
    "email_area": "Construção & Engenharia",
    "sector": "Engenharia e arquitetura",
    "location": "Guarda",
    "website": "https://idealizacao.pt/",
    "email": "geral@idealizacao.pt",
    "phone": "",
    "source": "https://idealizacao.pt/contactos",
    "instagram": "",
    "observation": "Engenharia e arquitetura em Guarda.",
    "opportunity": "Portefólio visual de projetos e apresentação comercial dos serviços.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://idealizacao.pt/contactos"
  },
  {
    "company": "AINTERIORES",
    "email_area": "Serviços Profissionais",
    "sector": "Atelier de interiores",
    "location": "Guarda",
    "website": "https://ainteriores.pt/",
    "email": "geral@ainteriores.pt",
    "phone": "",
    "source": "https://ainteriores.pt/contactos/",
    "instagram": "",
    "observation": "Atelier de interiores em Guarda.",
    "opportunity": "Portefólio visual de projetos e apresentação comercial dos serviços.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://ainteriores.pt/contactos/"
  },
  {
    "company": "Seca",
    "email_area": "Construção & Engenharia",
    "sector": "Arquitetura e engenharia",
    "location": "Bragança",
    "website": "https://www.seca.pt/",
    "email": "geral@seca.pt",
    "phone": "",
    "source": "https://www.seca.pt/",
    "instagram": "",
    "observation": "Arquitetura e engenharia em Bragança.",
    "opportunity": "Portefólio visual de projetos e apresentação comercial dos serviços.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.seca.pt/"
  },
  {
    "company": "Magda Martins",
    "email_area": "Serviços Profissionais",
    "sector": "Design de interiores",
    "location": "Guarda",
    "website": "https://www.magdamartins.pt/",
    "email": "geral@magdamartins.pt",
    "phone": "961421216",
    "source": "https://www.magdamartins.pt/contactos",
    "instagram": "",
    "observation": "Design de interiores em Guarda.",
    "opportunity": "Portefólio visual de projetos e apresentação comercial dos serviços.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.magdamartins.pt/contactos"
  },
  {
    "company": "InteriorÚnico",
    "email_area": "Construção & Engenharia",
    "sector": "Construção civil",
    "location": "Guarda",
    "website": "https://www.interiorunico.pt/",
    "email": "geral@interiorunico.pt",
    "phone": "",
    "source": "https://www.interiorunico.pt/contactos/",
    "instagram": "",
    "observation": "Construção civil em Guarda.",
    "opportunity": "Portefólio visual de projetos e apresentação comercial dos serviços.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.interiorunico.pt/contactos/"
  },
  {
    "company": "Euroansião",
    "email_area": "Transportes & Logística",
    "sector": "Transporte nacional e internacional",
    "location": "Ansião, Leiria",
    "website": "https://euroansiao.pt/",
    "email": "geral@euroansiao.pt",
    "phone": "",
    "source": "https://euroansiao.pt/contactos/",
    "instagram": "",
    "observation": "Transporte nacional e internacional em Ansião, Leiria.",
    "opportunity": "Apresentação comercial dos serviços de transporte a potenciais clientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://euroansiao.pt/contactos/"
  },
  {
    "company": "Surpresa Total",
    "email_area": "Transportes & Logística",
    "sector": "Transporte de madeira e estilha",
    "location": "Viseu",
    "website": "https://www.surpresatotal.pt/",
    "email": "geral@surpresatotal.pt",
    "phone": "",
    "source": "https://www.surpresatotal.pt/",
    "instagram": "",
    "observation": "Transporte de madeira e estilha em Viseu.",
    "opportunity": "Apresentação comercial dos serviços de transporte a potenciais clientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.surpresatotal.pt/"
  },
  {
    "company": "RE+ Rearquiteturas",
    "email_area": "Construção & Engenharia",
    "sector": "Arquitetura e engenharia",
    "location": "Cabeceiras de Basto, Braga",
    "website": "https://www.rearquiteturas.pt/",
    "email": "geral@rearquiteturas.pt",
    "phone": "",
    "source": "https://www.rearquiteturas.pt/contactos/",
    "instagram": "",
    "observation": "Arquitetura e engenharia em Cabeceiras de Basto, Braga.",
    "opportunity": "Portefólio visual de projetos e apresentação comercial dos serviços.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.rearquiteturas.pt/contactos/"
  },
  {
    "company": "Neca Mudanças",
    "email_area": "Transportes & Logística",
    "sector": "Transporte e mudanças",
    "location": "Viseu",
    "website": "https://www.necamudancas.pt/",
    "email": "geral@necamudancas.pt",
    "phone": "232422819",
    "source": "https://www.necamudancas.pt/contactos.php",
    "instagram": "",
    "observation": "Transporte e mudanças em Viseu.",
    "opportunity": "Apresentação comercial dos serviços de transporte a potenciais clientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.necamudancas.pt/contactos.php"
  },
  {
    "company": "Serpa Hotel",
    "email_area": "Turismo & Alojamento",
    "sector": "Hotel rural",
    "location": "Serpa, Beja",
    "website": "https://www.serpahotel.pt/",
    "email": "geral@serpahotel.pt",
    "phone": "284243340",
    "source": "https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=10275",
    "instagram": "",
    "observation": "Hotel rural em Serpa, Beja.",
    "opportunity": "Materiais visuais e conteúdos sazonais para divulgar estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=10275"
  },
  {
    "company": "Quinta do Cabeçote",
    "email_area": "Turismo & Alojamento",
    "sector": "Casa de campo",
    "location": "Fronteira, Portalegre",
    "website": "https://www.quintadocabecote.com/",
    "email": "geral@quintadocabecote.com",
    "phone": "245634538",
    "source": "https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=8195",
    "instagram": "",
    "observation": "Casa de campo em Fronteira, Portalegre.",
    "opportunity": "Materiais visuais e conteúdos sazonais para divulgar estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=8195"
  },
  {
    "company": "Galle",
    "email_area": "Turismo & Alojamento",
    "sector": "Alojamento turístico",
    "location": "Beja",
    "website": "https://galle.com.pt/",
    "email": "geral@galle.com.pt",
    "phone": "",
    "source": "https://galle.com.pt/sobre-nos/",
    "instagram": "",
    "observation": "Alojamento turístico em Beja.",
    "opportunity": "Materiais visuais e conteúdos sazonais para divulgar estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://galle.com.pt/sobre-nos/"
  },
  {
    "company": "Hotel Melius",
    "email_area": "Turismo & Alojamento",
    "sector": "Hotel",
    "location": "Beja",
    "website": "https://www.hotelmelius.com/",
    "email": "geral@hotelmelius.com",
    "phone": "284313080",
    "source": "https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=140",
    "instagram": "",
    "observation": "Hotel em Beja.",
    "opportunity": "Materiais visuais e conteúdos sazonais para divulgar estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=140"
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
