/* Faturação DUIT — operações manuais de teste, consulta FIZ real separada. */
(()=>{
 const safe=v=>escapeHtml(v??'');
 const money=v=>v==null?'—':fmtMoney(v);
 const euros=c=>c==null?'—':fmtMoney(c/100);
 const labels={INVOICE:'Fatura',INVOICE_RECEIPT:'Fatura-recibo',RECEIPT:'Recibo',CREDIT_NOTE:'Nota de crédito',DEBIT_NOTE:'Nota de débito',SIMPLIFIED_INVOICE:'Fatura simplificada',DRAFT:'Rascunho',ISSUED:'Emitido',PAID:'Pago',SCHEDULED:'Agendado',CANCELED:'Anulado',PREPARING:'A preparar',REVIEW:'Por reconciliar',ISSUE_REVIEW:'Emissão por confirmar',ISSUING:'A emitir',PAYING:'A registar'};
 const label=v=>safe(labels[v]||v||'—');
 let section='quotes',environment='sandbox',offset=0,search='',scheduleFilter='',selectedQuote=null,requestSeq=0;
 const base='/api/fiz/';
 const pdf=(id,env)=>'<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="/api/fiz/pdf/'+encodeURIComponent(id)+'?environment='+encodeURIComponent(env)+'">PDF</a>';
 const button=(act,txt,cls='ghost',disabled=false,extra='')=>'<button type="button" class="btn btn-'+cls+' btn-sm" data-fiz-action="'+act+'" '+(disabled?'disabled ':'')+extra+'>'+txt+'</button>';
 const warning=txt=>'<div class="card" style="border-left:3px solid #e3a72d;margin-bottom:12px;padding:14px">'+safe(txt)+'</div>';
 const headers=()=>'<div class="page-head"><div><div class="eyebrow">Finanças · FIZ</div><h1>Faturação</h1><p class="lede">Documentos de orçamentos, recibos e avenças existentes no FIZ.</p></div></div>'+
  '<div class="seg" style="margin-bottom:16px;flex-wrap:wrap">'+[['quotes','Orçamentos'],['documents','Documentos'],['schedules','Subscrições FIZ'],['settings','Configuração']].map(([key,title])=>'<button class="seg-btn '+(section===key?'active':'')+'" data-fiz-action="section" data-key="'+key+'">'+title+'</button>').join('')+'</div>';
 const envSelect=()=>'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px"><label for="fiz-env">Ambiente</label><select id="fiz-env" style="max-width:230px"><option value="sandbox" '+(environment==='sandbox'?'selected':'')+'>Sandbox — teste</option><option value="production" '+(environment==='production'?'selected':'')+'>Real — apenas consulta</option></select></div>';
 const table=(head,rows)=>'<div class="card table-card" style="overflow:auto"><table class="table"><thead><tr>'+head.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>'+(rows.length?'':'<div class="empty">Sem registos.</div>')+'</div>';
 const pagination=more=>'<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px">'+button('prev','Anterior','ghost',offset===0)+button('next','Seguinte','ghost',!more)+'</div>';
 function quoteDetail(data){
  const q=data.q,d=data.document,r=data.remote,config=data.config,rs=data.receipts||[];
  const valid=!!data.snapshot&&!data.blocker;
  const rows=data.items.map(i=>'<tr><td>'+safe(i.label)+'</td><td>'+money(i.amount)+'</td></tr>');
  let html='<div style="margin-bottom:14px">'+button('backquotes','‹ Orçamentos')+'</div>'+
   '<div class="card" style="margin-bottom:15px"><div class="eyebrow">Orçamento '+safe(q.number)+'</div><h2>'+safe(q.title)+'</h2><p>'+safe(q.company||q.name)+'</p>'+table(['Serviço','Valor sem IVA'],rows)+
   '<div style="display:flex;flex-wrap:wrap;gap:24px;padding-top:16px"><div>Base <strong>'+euros(data.snapshot?.net)+'</strong></div><div>IVA <strong>'+euros(data.snapshot?.tax)+'</strong></div><div>Total <strong>'+euros(data.snapshot?.total)+'</strong></div></div></div>';
  if(data.blocker)html+=warning(data.blocker);
  if(!config.sandboxReady)html+=warning('Configuração FIZ de teste em falta. Abra Configuração. Nenhum documento real será emitido.');
  if(data.connectionError)html+=warning(data.connectionError);
  html+='<div class="card" style="margin-bottom:15px"><h3>Fatura / Fatura-recibo · Sandbox</h3><p class="lede">Sem validade fiscal. O FIZ recebe um cliente fictício e serviços de teste com os mesmos valores.</p>';
  if(!d){
   const paid=data.payments.length===1&&Math.round(Number(data.payments[0].amount)*100)===data.snapshot?.total&&!!data.payments[0].method;
   html+='<div class="grid g-2"><div class="field"><label>Documento</label><select id="fiz-type"><option value="INVOICE">Fatura</option><option value="INVOICE_RECEIPT" '+(paid?'':'disabled')+'>Fatura-recibo</option></select></div><div class="field"><label>CAE</label><select id="fiz-cae">'+(data.caes||[]).map(c=>'<option>'+safe(c)+'</option>').join('')+'</select></div></div>'+
   button('prepare','Preparar rascunho de teste','yellow',!valid||!config.sandboxReady||!data.caes.length)+'<p class="lede">A fatura-recibo exige um único pagamento integral registado. Para pagamentos parciais, use fatura e recibos separados.</p>';
  }else{
   html+='<p><strong>'+label(d.snapshot.type)+'</strong> · '+label(d.state)+(d.number?' · '+safe(d.number):'')+'</p>'+
   (d.error?warning(d.error):'')+(d.remote_id?pdf(d.remote_id,'sandbox'):'');
   if(r){
    html+='<p>FIZ: <strong>'+label(r.status)+'</strong> · '+money(r.total)+'</p><p>'+ (r.matches&&r.unchanged?'✓ Valores conciliados e orçamento inalterado':'Emissão bloqueada: valores, cliente ou orçamento divergentes.')+'</p>';
    if(d.state==='DRAFT'&&r.status==='DRAFT')html+=button('issue','Emitir documento de teste','yellow',!r.matches||!r.unchanged||!r.revision);
   }
  }
  html+='</div><div class="card"><h3>Pagamentos e recibos</h3><p class="lede">Cada recibo é uma operação manual, associada a um pagamento já registado no orçamento.</p>';
  html+=table(['Data','Meio','Valor','Recibo'],data.payments.map(p=>{
   const receipt=rs.find(x=>x.payment_id===p.id);
   const can=d?.state==='ISSUED'&&d?.snapshot.type==='INVOICE'&&r?.matches&&r?.unchanged&&r?.status==='ISSUED'&&!rs.some(x=>x.state!=='ISSUED')&&!!p.method;
   return '<tr><td>'+safe(fmtDate(p.paid_at))+'</td><td>'+safe(p.method||'—')+'</td><td>'+money(p.amount)+'</td><td>'+(receipt?label(receipt.state)+(receipt.number?' · '+safe(receipt.number):'')+(receipt.remote_id?' '+pdf(receipt.remote_id,'sandbox'):''):(d?.snapshot.type==='INVOICE_RECEIPT'?'Incluído na fatura-recibo':button('receipt','Emitir recibo de teste','ghost',!can,'data-payment="'+Number(p.id)+'"')))+'</td></tr>';
  }))+ '</div>';
  return html;
 }
 async function view(main){
  const seq=++requestSeq;
  main.innerHTML=headers()+'<div class="empty">A carregar…</div>';
  let html='',detail=null;
  try{
   if(section==='settings'){
    const c=await api(base+'settings');
    html='<div class="grid g-2"><div class="card"><h3>Sandbox</h3><p>'+ (c.sandboxReady?'Variáveis configuradas.':'Configuração pendente.')+'</p><p>Variáveis Railway: <code>FIZ_API_KEY</code> (chave de teste própria), <code>FIZ_MODE=sandbox</code>, <code>FIZ_AUTO_INVOICE=false</code>.</p>'+button('checkSandbox','Testar ligação','yellow',!c.sandboxReady)+'</div><div class="card"><h3>Consulta de documentos reais</h3><p>'+(c.productionReadReady?'Chave de consulta configurada.':'Configuração pendente.')+'</p><p><code>FIZ_READ_API_KEY</code> da conta DUIT. Esta integração só permite leitura em produção.</p>'+button('checkProduction','Testar ligação','yellow',!c.productionReadReady)+'</div></div>'+warning('A emissão real e automática está bloqueada. Não cole chaves nesta página.');
   }else if(section==='quotes'){
    if(selectedQuote){detail=await api(base+'quotes/'+Number(selectedQuote));html=quoteDetail(detail);}
    else{
     const rows=(await api('/api/quotes')).filter(q=>q.status==='accepted');
     html=warning('Emissão exclusivamente manual, em sandbox. Nenhum documento de teste é disponibilizado ao cliente.')+table(['Orçamento','Cliente','Total','Pago',''],rows.map(q=>'<tr><td><strong>'+safe(q.number)+'</strong><div>'+safe(q.title)+'</div></td><td>'+safe(q.client_company||q.client_name)+'</td><td>'+money(q.total)+'</td><td>'+money(q.paid_total)+'</td><td>'+button('quote','Faturar','yellow',false,'data-id="'+Number(q.id)+'"')+'</td></tr>'));
    }
   }else{
    const c=await api(base+'settings');
    html=envSelect();
    if(!(environment==='sandbox'?c.sandboxReady:c.productionReadReady))html+=warning('Ligação FIZ indisponível. Configure a chave correspondente em Configuração.');
    else if(section==='documents'){
     const params=new URLSearchParams({environment,offset:String(offset),search,schedule:scheduleFilter});
     const result=await api(base+'documents?'+params);
     html+='<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap"><input id="fiz-search" placeholder="Pesquisar cliente ou documento" value="'+safe(search)+'">'+button('search','Pesquisar')+(scheduleFilter?button('clearSchedule','Remover filtro de agendamento'):'')+button('refresh','Atualizar')+'</div>'+
      table(['Documento','Cliente','Data','Valor','Estado','Origem',''],result.rows.map(x=>'<tr><td><strong>'+safe(x.number||'—')+'</strong><div>'+label(x.type)+'</div></td><td>'+safe(x.customer)+'</td><td>'+safe(fmtDate(x.date))+'</td><td>'+money(x.total)+'</td><td>'+label(x.status)+'</td><td>'+(x.scheduleTemplateId?'Subscrição'+(x.subscriptionId?' #'+Number(x.subscriptionId):' · por associar'):'Manual')+'</td><td>'+pdf(x.id,environment)+'</td></tr>'))+pagination(result.more);
    }else{
     const result=await api(base+'schedules?'+new URLSearchParams({environment,offset:String(offset)}));
     html+=warning('Estes agendamentos são geridos no FIZ. Aqui apenas os consulta e associa a uma subscrição, sem criar novas faturas recorrentes.')+
      table(['Agendamento','Cliente FIZ','Periodicidade','Estado','Subscrição DUIT',''],result.rows.map(x=>{
       const key=encodeURIComponent(x.id);
       return '<tr><td><strong>'+safe(x.schedule?.name||x.number||'—')+'</strong></td><td>'+safe(x.customer)+'</td><td>'+safe(x.schedule?.frequency||'—')+'</td><td>'+safe(x.schedule?.status||x.status)+'</td><td><select id="fiz-link-'+safe(key)+'"><option value="">Escolher</option>'+result.subscriptions.map(s=>'<option value="'+Number(s.id)+'" '+(x.subscriptionId===s.id?'selected':'')+'>'+safe((s.company||s.client_name)+' · '+s.name)+'</option>').join('')+'</select> '+button('link','Associar','ghost',false,'data-key="'+safe(key)+'"')+'</td><td>'+button('scheduledDocs','Ver faturas','ghost',false,'data-key="'+safe(key)+'"')+'</td></tr>';
      }))+pagination(result.more);
    }
   }
  }catch(e){html=warning(e.message||'Falha ao carregar o FIZ.')+(section==='documents'||section==='schedules'?envSelect():'');}
  if(seq!==requestSeq||state.view!=='faturacao')return;
  main.innerHTML=headers()+html;
  main.querySelector('#fiz-env')?.addEventListener('change',e=>{environment=e.target.value;offset=0;scheduleFilter='';view(main);});
  main.querySelectorAll('[data-fiz-action]').forEach(b=>b.onclick=async()=>{
   const action=b.dataset.fizAction;
   if(action==='section'){section=b.dataset.key;offset=0;selectedQuote=null;scheduleFilter='';return view(main);}
   if(action==='backquotes'){selectedQuote=null;return view(main);}
   if(action==='quote'){selectedQuote=Number(b.dataset.id);return view(main);}
   if(action==='prev'||action==='next'){offset=Math.max(0,offset+(action==='next'?20:-20));return view(main);}
   if(action==='search'){search=main.querySelector('#fiz-search').value.trim();offset=0;return view(main);}
   if(action==='clearSchedule'){scheduleFilter='';offset=0;return view(main);}
   if(action==='refresh')return view(main);
   if(action==='scheduledDocs'){scheduleFilter=decodeURIComponent(b.dataset.key);section='documents';offset=0;search='';return view(main);}
   b.disabled=true;
   try{
    if(action==='checkSandbox'||action==='checkProduction'){
     const c=await api(base+'connection?environment='+(action==='checkSandbox'?'sandbox':'production'));
     toast('Ligação confirmada: '+c.company.name+' · '+c.environment,'check');return;
    }
    if(action==='link'){
     const key=b.dataset.key,sub=Number(document.getElementById('fiz-link-'+key).value);
     if(!sub)throw Error('Escolha uma subscrição.');
     if(!await window.duitConfirm('Associar este agendamento FIZ a esta subscrição DUIT? Não será emitido nenhum documento.'))return;
     await api(base+'schedules/'+key+'/link?environment='+environment,{method:'POST',body:{subscription_id:sub,confirm:true}});
    }else if(['prepare','issue','receipt'].includes(action)){
     const messages={prepare:'Preparar rascunho de teste no FIZ?',issue:'Emitir este documento exclusivamente na sandbox, sem validade fiscal?',receipt:'Registar este pagamento e emitir o recibo apenas na sandbox?'};
     if(!await window.duitConfirm(messages[action]))return;
     const body={confirm:true};
     if(action==='prepare'){body.type=main.querySelector('#fiz-type').value;body.cae=main.querySelector('#fiz-cae').value;}
     if(action==='issue')body.revision=detail?.remote?.revision;
     if(action==='receipt')body.payment_id=Number(b.dataset.payment);
     await api(base+'quotes/'+Number(selectedQuote)+'/'+action,{method:'POST',body});
    }
    toast('Operação concluída.','check');await view(main);
   }catch(e){toast(e.message,'cancel');await view(main);}
   finally{b.disabled=false;}
  });
 }
 window.duitViewFizBilling=view;
 window.duitOpenFizQuote=id=>{section='quotes';selectedQuote=Number(id);go('faturacao');};
})();
