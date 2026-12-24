// DUIT — 2026-12-24. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Resitec",
    "sector": "Componentes industriais",
    "email_area": "Indústria & Produção",
    "location": "Leiria",
    "email": "resitec@resitec.pt",
    "phone": "244800070",
    "website": "https://www.resitec.pt",
    "instagram": "",
    "source": "https://www.resitec.pt/pt/contactos",
    "observation": "Componentes de hidráulica, pneumática e automação",
    "opportunity": "Catálogos técnicos de componentes.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.resitec.pt/pt/contactos"
  },
  {
    "company": "Metalúrgica Figueirense",
    "sector": "Metalurgia",
    "email_area": "Indústria & Produção",
    "location": "Figueira da Foz, Coimbra",
    "email": "geral@mfmetalurgica.pt",
    "phone": "233435915",
    "website": "https://mfmetalurgica.pt",
    "instagram": "",
    "source": "https://mfmetalurgica.pt/contactos/",
    "observation": "Unidade metalúrgica no parque industrial",
    "opportunity": "Materiais de apresentação industrial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://mfmetalurgica.pt/contactos/"
  },
  {
    "company": "TCC",
    "sector": "Moldes e termoplásticos",
    "email_area": "Indústria & Produção",
    "location": "Marinha Grande, Leiria",
    "email": "info@tcc.pt",
    "phone": "244555900",
    "website": "https://www.tcc.pt",
    "instagram": "",
    "source": "https://www.tcc.pt/contactos",
    "observation": "Produção de moldes e injeção de termoplásticos",
    "opportunity": "Catálogos de capacidades produtivas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.tcc.pt/contactos"
  },
  {
    "company": "PEC Engenharia",
    "sector": "Engenharia",
    "email_area": "Construção & Engenharia",
    "location": "Castelo Branco",
    "email": "projectos@pecengenharia.pt",
    "phone": "272092964",
    "website": "https://pecengenharia.pt",
    "instagram": "",
    "source": "https://pecengenharia.pt/contactos/",
    "observation": "Gabinete de projetos e serviços de engenharia",
    "opportunity": "Brochuras de serviços de engenharia.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://pecengenharia.pt/contactos/"
  },
  {
    "company": "Civil On",
    "sector": "Engenharia",
    "email_area": "Construção & Engenharia",
    "location": "Castelo Branco",
    "email": "geral@civilon.pt",
    "phone": "272034458",
    "website": "https://www.civilon.pt",
    "instagram": "",
    "source": "https://www.civilon.pt/contactos/",
    "observation": "Certificados energéticos e projetos de especialidades",
    "opportunity": "Fichas informativas de certificação e projetos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.civilon.pt/contactos/"
  },
  {
    "company": "Construtora Jerónimo Reis e Afonso",
    "sector": "Construção civil",
    "email_area": "Construção & Engenharia",
    "location": "Castelo Branco",
    "email": "geral@construtorajra.pt",
    "phone": "272323394",
    "website": "https://www.construtorajra.pt",
    "instagram": "",
    "source": "https://www.construtorajra.pt/contactos.php",
    "observation": "Obras públicas e particulares",
    "opportunity": "Portefólio gráfico de obras.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.construtorajra.pt/contactos.php"
  },
  {
    "company": "Martins & Irmão",
    "sector": "Construção e imobiliário",
    "email_area": "Imobiliário",
    "location": "Castelo Branco",
    "email": "geral@martinsirmao.pt",
    "phone": "272344273",
    "website": "https://martinsirmao.pt",
    "instagram": "",
    "source": "https://martinsirmao.pt/contactos.php",
    "observation": "Promoção imobiliária e reabilitação",
    "opportunity": "Brochuras de empreendimentos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://martinsirmao.pt/contactos.php"
  },
  {
    "company": "FisioSpark",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Viseu",
    "email": "geral@fisiospark.pt",
    "phone": "911138677",
    "website": "https://www.fisiospark.pt",
    "instagram": "",
    "source": "https://www.fisiospark.pt/contactos/",
    "observation": "Clínica com atendimento em Viseu",
    "opportunity": "Materiais informativos de serviços clínicos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.fisiospark.pt/contactos/"
  },
  {
    "company": "TopoDuarte",
    "sector": "Topografia",
    "email_area": "Construção & Engenharia",
    "location": "Santarém",
    "email": "geral@topoduarte.pt",
    "phone": "243306115",
    "website": "https://www.topoduarte.pt",
    "instagram": "",
    "source": "https://www.topoduarte.pt/contacto/",
    "observation": "Topografia e infraestruturas",
    "opportunity": "Apresentações comerciais de serviços técnicos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.topoduarte.pt/contacto/"
  },
  {
    "company": "JS Clínica Médica",
    "sector": "Clínica médica",
    "email_area": "Saúde",
    "location": "Viseu",
    "email": "geral@jsclinicamedica.pt",
    "phone": "232448885",
    "website": "https://jsclinica.pt",
    "instagram": "",
    "source": "https://jsclinica.pt/contactos.php/1000",
    "observation": "Consultas, exames e reabilitação",
    "opportunity": "Guias gráficos de especialidades.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://jsclinica.pt/contactos.php/1000"
  },
  {
    "company": "Corpus Serenos",
    "sector": "Pilates e fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Viseu",
    "email": "geral@corpuserenos.pt",
    "phone": "938441446",
    "website": "https://corpuserenos.pt",
    "instagram": "",
    "source": "https://corpuserenos.pt/",
    "observation": "Pilates clínico e fisioterapia",
    "opportunity": "Materiais de divulgação de Pilates clínico.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://corpuserenos.pt/"
  },
  {
    "company": "Macrofal",
    "sector": "Materiais de construção",
    "email_area": "Comércio & Retalho",
    "location": "Santarém",
    "email": "santarem@macrofal.pt",
    "phone": "243351770",
    "website": "https://macrofal.pt",
    "instagram": "",
    "source": "https://macrofal.pt/contactos/",
    "observation": "Comércio de materiais de construção",
    "opportunity": "Catálogos de materiais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://macrofal.pt/contactos/"
  },
  {
    "company": "Craftrade",
    "sector": "Projetos",
    "email_area": "Construção & Engenharia",
    "location": "Santarém",
    "email": "geral@craftrade.pt",
    "phone": "243323934",
    "website": "https://www.craftrade.pt",
    "instagram": "",
    "source": "https://www.craftrade.pt/contactos/",
    "observation": "Gabinete de estudos e projetos",
    "opportunity": "Apresentação gráfica de soluções técnicas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.craftrade.pt/contactos/"
  },
  {
    "company": "R. Fisio",
    "sector": "Fisioterapia e osteopatia",
    "email_area": "Fisioterapia",
    "location": "Viseu",
    "email": "geral@rfisioviseu.pt",
    "phone": "938140418",
    "website": "https://rfisio.pt",
    "instagram": "",
    "source": "https://rfisio.pt/",
    "observation": "Fisioterapia e osteopatia",
    "opportunity": "Brochuras de serviços terapêuticos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://rfisio.pt/"
  },
  {
    "company": "Scalabis Obras",
    "sector": "Remodelações",
    "email_area": "Construção & Engenharia",
    "location": "Santarém",
    "email": "geral@scalabisobras.pt",
    "phone": "914379184",
    "website": "https://scalabisobras.pt",
    "instagram": "",
    "source": "https://scalabisobras.pt/contactos/",
    "observation": "Remodelações e manutenção de imóveis",
    "opportunity": "Portefólio de remodelações.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://scalabisobras.pt/contactos/"
  },
  {
    "company": "Planycorpo",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Nelas, Viseu",
    "email": "planycorpo@planycorpo.pt",
    "phone": "232945945",
    "website": "https://planycorpo.pt",
    "instagram": "",
    "source": "https://planycorpo.pt/contactos/",
    "observation": "Unidades de fisioterapia em Nelas e Viseu",
    "opportunity": "Materiais informativos para as unidades.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://planycorpo.pt/contactos/"
  },
  {
    "company": "Neuro In",
    "sector": "Reabilitação",
    "email_area": "Fisioterapia",
    "location": "Viseu",
    "email": "geral@neuroin.pt",
    "phone": "232452395",
    "website": "https://www.neuroin.pt",
    "instagram": "",
    "source": "https://www.neuroin.pt/",
    "observation": "Fisioterapia neurológica e musculoesquelética",
    "opportunity": "Guias de áreas de intervenção.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.neuroin.pt/"
  },
  {
    "company": "Luís Agostinho Fernandes",
    "sector": "Cofragens e betonagens",
    "email_area": "Construção & Engenharia",
    "location": "Castelo Branco",
    "email": "geral@cofragens.com",
    "phone": "969802293",
    "website": "https://www.cofragens.com",
    "instagram": "",
    "source": "https://www.cofragens.com/contactos.php",
    "observation": "Serviços de cofragens e betonagens",
    "opportunity": "Apresentação de serviços de construção.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cofragens.com/contactos.php"
  },
  {
    "company": "Casa da Marquinhas",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Valpaços, Vila Real",
    "email": "info@casadamarquinhas.com",
    "phone": "938538230",
    "website": "https://www.casadamarquinhas.com",
    "instagram": "",
    "source": "https://www.casadamarquinhas.com/contact",
    "observation": "Empresa de turismo rural em Lama de Ouriço",
    "opportunity": "Materiais promocionais de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.casadamarquinhas.com/contact"
  },
  {
    "company": "Foz Tua",
    "sector": "Enoturismo",
    "email_area": "Turismo & Alojamento",
    "location": "Carrazeda de Ansiães, Bragança",
    "email": "info@foztua.pt",
    "phone": "919995548",
    "website": "https://foztua.pt/",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/regioes-e-localidades/bragan%C3%A7a",
    "observation": "Visitas guiadas à adega e provas de vinho",
    "opportunity": "Brochuras de experiências de enoturismo.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/regioes-e-localidades/bragan%C3%A7a"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-24).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-24:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-24:',e.message)}
