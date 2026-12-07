// DUIT — 2026-12-07. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Construtora Jerónimo Reis e Afonso",
    "email_area": "Construção & Engenharia",
    "sector": "Construção civil e obras públicas",
    "location": "Castelo Branco",
    "website": "https://www.construtorajra.pt/",
    "email": "geral@construtorajra.pt",
    "phone": "272323394",
    "source": "https://www.construtorajra.pt/contactos.php",
    "instagram": "",
    "observation": "Construção civil e obras públicas em Castelo Branco.",
    "opportunity": "Apresentação visual do portefólio de obras públicas e particulares.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.construtorajra.pt/contactos.php"
  },
  {
    "company": "Eliseu & Farinha",
    "email_area": "Construção & Engenharia",
    "sector": "Construção civil",
    "location": "Castelo Branco",
    "website": "https://efconstrucoes.pt/",
    "email": "geral@eliseuefarinha.pt",
    "phone": "272347365",
    "source": "https://efconstrucoes.pt/contactos/",
    "instagram": "",
    "observation": "Construção civil em Castelo Branco.",
    "opportunity": "Portefólio de obras e apresentações comerciais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://efconstrucoes.pt/contactos/"
  },
  {
    "company": "RTC Rumo Tecnológico Consultores",
    "email_area": "Tecnologia & Digital",
    "sector": "Consultoria e suporte informático B2B",
    "location": "Bragança",
    "website": "https://www.rtc.pt/",
    "email": "geral@rtc.pt",
    "phone": "273332409",
    "source": "https://www.rtc.pt/contactos",
    "instagram": "",
    "observation": "Consultoria e suporte informático B2B em Bragança.",
    "opportunity": "Materiais de apresentação dos serviços de suporte e avenças.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.rtc.pt/contactos"
  },
  {
    "company": "Civil On",
    "email_area": "Construção & Engenharia",
    "sector": "Certificação energética e projetos de especialidades",
    "location": "Castelo Branco",
    "website": "https://www.civilon.pt/",
    "email": "geral@civilon.pt",
    "phone": "272034458",
    "source": "https://www.civilon.pt/contactos/",
    "instagram": "",
    "observation": "Certificação energética e projetos de especialidades em Castelo Branco.",
    "opportunity": "Guias visuais explicativos sobre certificação energética e projetos.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.civilon.pt/contactos/"
  },
  {
    "company": "PCMAT",
    "email_area": "Tecnologia & Digital",
    "sector": "Comercialização de informática e suporte técnico",
    "location": "Bragança",
    "website": "https://www.pcmat.com.pt/",
    "email": "geral@pcmat.com.pt",
    "phone": "919193632",
    "source": "https://www.pcmat.com.pt/contactos/",
    "instagram": "",
    "observation": "Comercialização de informática e suporte técnico em Bragança.",
    "opportunity": "Divulgação de soluções informáticas e serviços de suporte.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.pcmat.com.pt/contactos/"
  },
  {
    "company": "Véstia Santos",
    "email_area": "Comércio & Retalho",
    "sector": "Comércio de equipamentos e peças",
    "location": "Portalegre",
    "website": "https://vestiasantos.pt/",
    "email": "geral@vestiasantos.pt",
    "phone": "969709433",
    "source": "https://vestiasantos.pt/contacte-nos",
    "instagram": "",
    "observation": "Comércio de equipamentos e peças em Portalegre.",
    "opportunity": "Catálogos de produtos e divulgação da assistência técnica.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://vestiasantos.pt/contacte-nos"
  },
  {
    "company": "EVO CASA",
    "email_area": "Construção & Engenharia",
    "sector": "Construção e soluções habitacionais",
    "location": "Castelo Branco",
    "website": "https://www.evocasa.pt/",
    "email": "geral@evocasa.pt",
    "phone": "911150834",
    "source": "https://www.evocasa.pt/contactos/",
    "instagram": "",
    "observation": "Construção e soluções habitacionais em Castelo Branco.",
    "opportunity": "Apresentações de projetos habitacionais e soluções de construção.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.evocasa.pt/contactos/"
  },
  {
    "company": "Metalúrgica do Fundão",
    "email_area": "Automóvel",
    "sector": "Oficina e peças automóveis",
    "location": "Fundão, Castelo Branco",
    "website": "https://www.metalurgicadofundao.pt/",
    "email": "geral@metalurgicafundao.pt",
    "phone": "275750710",
    "source": "https://www.metalurgicadofundao.pt/contactos",
    "instagram": "",
    "observation": "Oficina e peças automóveis em Fundão, Castelo Branco.",
    "opportunity": "Divulgação dos serviços de oficina e departamento de peças.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.metalurgicadofundao.pt/contactos"
  },
  {
    "company": "Albicasa",
    "email_area": "Construção & Engenharia",
    "sector": "Construção e promoção imobiliária",
    "location": "Castelo Branco",
    "website": "https://www.albicasa.pt/",
    "email": "geral@albicasa.pt",
    "phone": "272326329",
    "source": "https://www.albicasa.pt/contactos.php",
    "instagram": "",
    "observation": "Construção e promoção imobiliária em Castelo Branco.",
    "opportunity": "Materiais visuais para apresentação de empreendimentos e imóveis.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.albicasa.pt/contactos.php"
  },
  {
    "company": "Agro-Ribatejo",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Comércio de peças para tratores",
    "location": "Várzea, Santarém",
    "website": "https://www.agroribatejo.com/",
    "email": "geral@agroribatejo.com",
    "phone": "",
    "source": "https://www.agroribatejo.com/contactos/",
    "instagram": "",
    "observation": "Comércio de peças para tratores em Várzea, Santarém.",
    "opportunity": "Materiais comerciais para apresentação de peças e acessórios.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.agroribatejo.com/contactos/"
  },
  {
    "company": "Benamáquina",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Comércio e reparação de máquinas agrícolas e industriais",
    "location": "Benavente, Santarém",
    "website": "https://www.facebook.com/benamaquina/",
    "email": "geral@benamaquina.com",
    "phone": "263516641",
    "source": "https://compronoribatejo.pt/empresa/benamaquina-lda",
    "instagram": "",
    "observation": "Comércio e reparação de máquinas agrícolas e industriais em Benavente, Santarém.",
    "opportunity": "Apresentação comercial dos serviços de manutenção e reparação.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://compronoribatejo.pt/empresa/benamaquina-lda"
  },
  {
    "company": "Hidro-Iberica",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Estudo e montagem de regas",
    "location": "Salvaterra de Magos, Santarém",
    "website": "https://www.hidroiberica.pt/pt",
    "email": "geral@hidroiberica.pt",
    "phone": "263500320",
    "source": "https://compronoribatejo.pt/empresa/hidro-iberica-lda",
    "instagram": "",
    "observation": "Estudo e montagem de regas em Salvaterra de Magos, Santarém.",
    "opportunity": "Apresentações técnicas de soluções de rega.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://compronoribatejo.pt/empresa/hidro-iberica-lda"
  },
  {
    "company": "Missão Arrojada",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Comércio de equipamentos agrícolas",
    "location": "Tomar, Santarém",
    "website": "https://www.missaoarrojada.pt/",
    "email": "geral@missaoarrojada.pt",
    "phone": "249101216",
    "source": "https://compronoribatejo.pt/empresa/missao-arrojada-lda",
    "instagram": "",
    "observation": "Comércio de equipamentos agrícolas em Tomar, Santarém.",
    "opportunity": "Catálogo e conteúdos de divulgação de maquinaria agrícola.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://compronoribatejo.pt/empresa/missao-arrojada-lda"
  },
  {
    "company": "Bernardos",
    "email_area": "Indústria & Produção",
    "sector": "Máquinas oleícolas e metalomecânica",
    "location": "Alferrarede, Santarém",
    "website": "https://bernardos.pt/metalomecanica/",
    "email": "geral@bernardoslagares.pt",
    "phone": "241362274",
    "source": "https://compronoribatejo.pt/empresa/bernardos-lda",
    "instagram": "",
    "observation": "Máquinas oleícolas e metalomecânica em Alferrarede, Santarém.",
    "opportunity": "Catálogos técnicos de maquinaria para lagares.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://compronoribatejo.pt/empresa/bernardos-lda"
  },
  {
    "company": "Etelgra",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Comércio e reparação de máquinas agrícolas",
    "location": "Vendas Novas, Évora",
    "website": "https://etelgra.pt/",
    "email": "geral@etelgra.pt",
    "phone": "265809040",
    "source": "https://etelgra.pt/contactos.php",
    "instagram": "",
    "observation": "Comércio e reparação de máquinas agrícolas em Vendas Novas, Évora.",
    "opportunity": "Divulgação da manutenção e dos equipamentos agrícolas.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://etelgra.pt/contactos.php"
  },
  {
    "company": "Refúgios do Pinhal",
    "email_area": "Turismo & Alojamento",
    "sector": "Turismo rural",
    "location": "Oleiros, Castelo Branco",
    "website": "https://refugiosdopinhal.pt/",
    "email": "reservas@refugiosdopinhal.pt",
    "phone": "924330620",
    "source": "https://cm-oleiros.pt/locais-visitar/onde-dormir/",
    "instagram": "",
    "observation": "Turismo rural em Oleiros, Castelo Branco.",
    "opportunity": "Materiais visuais de promoção de escapadinhas rurais.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://cm-oleiros.pt/locais-visitar/onde-dormir/"
  },
  {
    "company": "São Torcato Moradal",
    "email_area": "Turismo & Alojamento",
    "sector": "Turismo rural",
    "location": "Estreito, Castelo Branco",
    "website": "https://www.storcatomoradal.com/",
    "email": "geral@s-torcatomoradal.com",
    "phone": "964437401",
    "source": "https://cm-oleiros.pt/locais-visitar/onde-dormir/",
    "instagram": "",
    "observation": "Turismo rural em Estreito, Castelo Branco.",
    "opportunity": "Divulgação de estadias e experiências na região.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://cm-oleiros.pt/locais-visitar/onde-dormir/"
  },
  {
    "company": "Martins & Irmão",
    "email_area": "Construção & Engenharia",
    "sector": "Construção e reabilitação imobiliária",
    "location": "Castelo Branco",
    "website": "https://martinsirmao.pt/",
    "email": "geral@martinsirmao.pt",
    "phone": "272344273",
    "source": "https://martinsirmao.pt/index.php",
    "instagram": "",
    "observation": "Construção e reabilitação imobiliária em Castelo Branco.",
    "opportunity": "Portefólio de obras e materiais de promoção imobiliária.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://martinsirmao.pt/index.php"
  },
  {
    "company": "Marques e Nunes",
    "email_area": "Construção & Engenharia",
    "sector": "Construção e remodelação",
    "location": "Castelo Branco",
    "website": "https://www.marquesenunes.pt/",
    "email": "geral@marquesenunes.pt",
    "phone": "",
    "source": "https://www.marquesenunes.pt/contactos/",
    "instagram": "",
    "observation": "Construção e remodelação em Castelo Branco.",
    "opportunity": "Apresentação visual dos projetos de construção e remodelação.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.marquesenunes.pt/contactos/"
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
