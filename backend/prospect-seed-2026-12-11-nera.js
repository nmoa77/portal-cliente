// DUIT — lote de empresas com email público diretamente verificado no diretório NERA em 2026-12-11.
// Contactos não são enviados automaticamente; importador bloqueia duplicados e empresas apagadas.
'use strict';
const {importCandidates}=require('./prospect-import');
const contacts=[
  {
    "company": "+TU, Unipessoal, Lda.",
    "email": "teresacampina@maistu.pt",
    "sector": "Comércio por grosso",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Comércio por grosso — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "A Industrial Farense, Lda.",
    "email": "industrial.farense@sapo.pt",
    "sector": "Indústria alimentar",
    "location": "Faro, Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Indústria alimentar — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Acabe com o Vicio, Lda.",
    "email": "faro@acabecomovicio.com",
    "sector": "Centro anti-tabágico",
    "location": "Faro, Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Centro anti-tabágico — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "ACL – Algarve Comércio e Prestação de Serviços, Lda.",
    "email": "acl.cps@net.novis.pt",
    "sector": "Contabilidade",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Contabilidade — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "ADMC – Electromecânica, Lda.",
    "email": "admc.lda@clix.pt",
    "sector": "Eletricidade",
    "location": "Loulé, Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Eletricidade — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Ala Sul – Comunicação, Audio-visuais e Produção de Eventos, Lda.",
    "email": "ala.sul@mail.telepac.pt",
    "sector": "Comunicação e eventos",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Comunicação e eventos — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Albombas – Sociedade Bombas Sul, Lda.",
    "email": "info@albombas.pt",
    "sector": "Comércio a retalho",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Comércio a retalho — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Alcione – Comércio Alimentar, Unipessoal, Lda.",
    "email": "alcione@mail.telepac.pt",
    "sector": "Análises clínicas (conforme diretório)",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Análises clínicas (conforme diretório) — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Algardata – Sistemas Informáticos, S. A.",
    "email": "claudio.correia@algardata.pt",
    "sector": "Informática",
    "location": "Loulé, Algarve",
    "source": "https://nera.pt/diretorio-de-empresas",
    "status": "verified_public_listing",
    "evidence": "Informática — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Aline Decor – Mobiliário e Decoração, Lda.",
    "email": "ana.fernandes@garvetur.pt",
    "sector": "Mobiliário e decoração",
    "location": "Vilamoura, Algarve",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=2",
    "status": "verified_public_listing",
    "evidence": "Mobiliário e decoração — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "AMBILEVE - Com. Equipamentos e Produtos de Limpeza, Lda.",
    "email": "geral@ambileve.com",
    "sector": "Equipamentos de limpeza",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=2",
    "status": "verified_public_listing",
    "evidence": "Equipamentos de limpeza — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Andrade & Andrade, Lda.",
    "email": "andrade.andrade@sapo.pt",
    "sector": "Artigos para hotelaria",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=2",
    "status": "verified_public_listing",
    "evidence": "Artigos para hotelaria — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Andrade & Filhos, Lda.",
    "email": "andrafil@mail.telepac.pt",
    "sector": "Serralharia civil",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=2",
    "status": "verified_public_listing",
    "evidence": "Serralharia civil — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "Andrés Lluis Bós, Herdeiros, Lda.",
    "email": "andres_lluis_bos@mail.pt",
    "sector": "Metalomecânica",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=2",
    "status": "verified_public_listing",
    "evidence": "Metalomecânica — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  },
  {
    "company": "António José Ramos, Lda.",
    "email": "ajramos.lda@clix.pt",
    "sector": "Construção civil e obras públicas",
    "location": "Algarve",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=2",
    "status": "verified_public_listing",
    "evidence": "Construção civil e obras públicas — Diretório NERA, publicação pública da ficha empresarial.",
    "website": "",
    "instagram": "",
    "outreach_channel": "email"
  }
];
try {const result=importCandidates(contacts,{limit:100});console.log('[crm] contactos NERA verificados:',result.imported,'importados,',result.skipped,'ignorados');}
catch(e){console.warn('[crm] lote NERA não importado:',e.code||'',e.message);}
