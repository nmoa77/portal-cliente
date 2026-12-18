/* Faturação DUIT — operações manuais de teste, consulta FIZ real separada. */
(()=>{
 const safe=v=>escapeHtml(v??'');
 const money=v=>v==null?'—':fmtMoney(v);
 const euros=c=>c==null?'—':fmtMoney(c/100);
 const labels={INVOICE:'Fatura',INVOICE_RECEIPT:'Fatura-recibo',RECEIPT:'Recibo',CREDIT_NOTE:'Nota de crédito',DEBIT_NOTE:'Nota de débito',SIMPLIFIED_INVOICE:'Fatura simplificada',DRAFT:'Rascunho',ISSUED:'Emitido',PAID:'Pago',SCHEDULED:'Agendado',CANCELED:'Anulado',PREPARING:'A preparar',REVIEW:'Por reconciliar',ISSUE_REVIEW:'Emissão por confirmar',ISSUING:'A emitir',PAYING:'A registar'};
 const label=v=>safe(labels[v]||v||'—');
 let section='documents',environment='production',offset=0,search='',scheduleFilter='',selectedQuote=null,selectedInvoice=null,requestSeq=0;
 const base='/api/fiz/';
 const pdf=(id,env)=>'<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="/api/fiz/pdf/'+encodeURIComponent(id)+'?environment='+encodeURIComponent(env)+'">PDF</a>';
 const button=(act,txt,cls='ghost',disabled=false,extra='')=>'<button type="button" class="btn btn-'+cls+' btn-sm" data-fiz-action="'+act+'" '+(disabled?'disabled ':'')+extra+'>'+txt+'</button>';
 const deliveryLabel=event=>({delivered:'Entregue ao servidor de email',sent:'Enviado · entrega pendente',delivery_delayed:'Entrega atrasada',bounced:'Rejeitado pelo destino',complained:'Marcado como spam',suppressed:'Suprimido pelo Resend',failed:'Falha de entrega',opened:'Abertura registada',clicked:'Clique registado',scheduled:'Agendado',canceled:'Cancelado',queued:'Em fila'})[event]||event||'Por verificar';
 const warning=txt=>'<div class="card" style="border-left:3px solid #e3a72d;margin-bottom:12px;padding:14px">'+safe(txt)+'</div>';
 const headers=()=>section==='quote-detail'?'<div class="page-head"><div><h1>Faturação do orçamento</h1></div></div>':'<div class="page-head"><div><h1>Faturação</h1><p class="lede">Documentos, recibos e avenças existentes no FIZ.</p></div></div>'+
  '<div class="seg" style="margin-bottom:16px;flex-wrap:wrap">'+[['documents','Documentos'],['schedules','Subscrições FIZ'],['settings','Configuração']].map(([key,title])=>'<button class="seg-btn '+(section===key?'active':'')+'" data-fiz-action="section" data-key="'+key+'">'+title+'</button>').join('')+'</div>';
 const envSelect=()=>'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px"><label for="fiz-env">Ambiente</label><select id="fiz-env" style="max-width:230px"><option value="sandbox" '+(environment==='sandbox'?'selected':'')+'>Sandbox — teste</option><option value="production" '+(environment==='production'?'selected':'')+'>Real — apenas consulta</option></select></div>';
 const table=(head,rows)=>'<div class="card table-card" style="overflow:auto"><table class="table"><thead><tr>'+head.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>'+(rows.length?'':'<div class="empty">Sem registos.</div>')+'</div>';
 const pagination=more=>'<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px">'+button('prev','Anterior','ghost',offset===0)+button('next','Seguinte','ghost',!more)+'</div>';
 let showArchived=false;
 function quoteDetail(data){
  const q=data.q,d=data.document,r=data.remote,config=data.config,rs=data.receipts||[],extra=data.extra||{},note=extra.credit;
  const emailButton=id=>button('email','Enviar PDF de teste','ghost',!config.sandboxEmailReady,'data-remote="'+safe(id)+'"');
  const valid=!!data.snapshot&&!data.blocker;
  const allDocuments=data.documents||[], archivedCount=allDocuments.filter(x=>(x.test_cycle||1)<=data.archived_through).length;
  const documents=allDocuments.filter(x=>showArchived||(x.test_cycle||1)>data.archived_through);
  const selectedIds=new Set([d?.remote_id,...rs.map(x=>x.remote_id),note?.remote_id].filter(Boolean));
  const selectedEmails=(extra.emails||[]).filter(e=>selectedIds.has(e.remote_id));

  const rows=data.items.map(i=>'<tr><td>'+safe(i.label)+'</td><td>'+money(i.amount)+'</td></tr>');
  let html='<div style="margin-bottom:14px">'+button('backquotes','‹ Orçamentos')+'</div>'+
   '<div class="card" style="margin-bottom:15px"><div class="eyebrow">Orçamento '+safe(q.number)+'</div><h2>'+safe(q.title)+'</h2><p>'+safe(q.company||q.name)+'</p>'+table(['Serviço','Valor sem IVA'],rows)+
   '<div style="display:flex;flex-wrap:wrap;gap:24px;padding-top:16px"><div>Base <strong>'+euros(data.snapshot?.net)+'</strong></div><div>IVA <strong>'+euros(data.snapshot?.tax)+'</strong></div><div>Total <strong>'+euros(data.snapshot?.total)+'</strong></div></div></div>';
  html+='<div class="card" style="margin-bottom:15px"><h3>Ciclo de teste '+Number(data.test_cycle||1)+'</h3><div style="display:flex;flex-wrap:wrap;gap:24px;padding-bottom:12px"><div>Já faturado neste teste <strong>'+euros(data.billed)+'</strong></div><div>Em preparação <strong>'+euros(data.reserved)+'</strong></div><div>Por faturar <strong>'+euros(data.remaining)+'</strong></div></div>'+
   table(['Fatura','Ciclo de teste','Valor','Estado',''],documents.map(x=>'<tr><td>'+safe(x.number||'Rascunho')+'</td><td>'+Number(x.test_cycle||1)+((x.test_cycle||1)<=data.archived_through?' · Arquivado':'')+'</td><td>'+euros(x.snapshot.total)+'</td><td>'+label(x.state)+'</td><td>'+button('invoice','Consultar','ghost',x.id===d?.id,'data-id="'+Number(x.id)+'"')+'</td></tr>'))+
   '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">'+
   button('newInvoice','Nova fatura de teste','yellow',!data.remaining||!!data.reserved||!valid||!config.sandboxReady)+
   button('newCycle','Novo ciclo de teste','ghost',!data.canStartCycle||!config.sandboxReady)+
   button('clearSandbox','Limpar histórico Sandbox','ghost',!data.canClearHistory||!config.sandboxReady)+
   (archivedCount?button('toggleArchived',showArchived?'Ocultar arquivo':'Ver arquivo ('+archivedCount+')'):'')+'</div>'+
   (!data.remaining&&!data.reserved&&data.canStartCycle?'<p class="lede">Teste concluído. Inicie um novo ciclo para testar novamente, sem alterar o orçamento real.</p>':'')+'</div>';
  if(data.historical)html+=warning('Documento de um ciclo anterior. Pode consultar e enviar o PDF; para emitir novos documentos, utilize o ciclo atual.');
  if(data.reserved)html+=warning('O valor de rascunhos e tentativas pendentes está reservado. Conclua a fatura antes de criar outra.');
  if(data.blocker)html+=warning(data.blocker);
  if(!config.sandboxReady)html+=warning('Configuração FIZ de teste em falta. Abra Configuração. Nenhum documento real será emitido.');
  if(data.connectionError)html+=warning(data.connectionError);
  html+='<div class="card" style="margin-bottom:15px"><h3>Fatura · Sandbox</h3><p class="lede">Sem validade fiscal. O FIZ recebe um cliente fictício e serviços de teste com os mesmos valores.</p>';
  if(!d){
   html+='<div class="grid g-2"><div class="field"><label>Valor final com IVA</label><input id="fiz-gross" type="number" step="0.01" min="0.01" max="'+(data.remaining/100).toFixed(2)+'" value="'+(data.remaining/100).toFixed(2)+'"><p id="fiz-gross-preview" class="lede"></p></div><div class="field"><label>CAE</label><select id="fiz-cae">'+(data.caes||[]).map(c=>'<option>'+safe(c)+'</option>').join('')+'</select></div></div>'+
   button('prepare','Preparar rascunho de teste','yellow',!valid||!config.sandboxReady||!data.caes.length||!data.remaining||!!data.reserved)+'<p class="lede">Emita a fatura primeiro. Depois emita um recibo por cada pagamento registado.</p>';
  }else{
   html+='<p>Base '+euros(d.snapshot.net)+' · IVA '+euros(d.snapshot.tax)+' · Total <strong>'+euros(d.snapshot.total)+'</strong></p><p><strong>'+label(d.snapshot.type)+'</strong> · '+label(d.state)+(d.number?' · '+safe(d.number):'')+'</p>'+
   (d.error?warning(d.error):'')+(d.remote_id?pdf(d.remote_id,'sandbox'):'')+(d.state==='ISSUED'&&d.remote_id?' '+emailButton(d.remote_id):'');
   if(r){
    html+='<p>FIZ: <strong>'+label(r.status)+'</strong> · '+money(r.total)+'</p><p>'+ (r.matches&&r.unchanged?'✓ Valores conciliados e orçamento inalterado':'Emissão bloqueada: valores, cliente ou orçamento divergentes.')+'</p>';
    if(d.state==='DRAFT'&&r.status==='DRAFT')html+=d.snapshot.type==='INVOICE'?button('issue','Emitir fatura de teste','yellow',!r.matches||!r.unchanged||!r.revision):warning('Rascunho antigo de fatura-recibo. A emissão está desativada.');
   }
  }
  html+='</div>';
  if(d){html+='<div class="card"><h3>Pagamentos e recibos</h3><p class="lede">Cada recibo é associado a um pagamento registado. Pode distribuir um pagamento entre várias faturas, até ao saldo disponível. Apenas um recibo por pagamento em cada fatura.</p>';
  if(!data.payments.length)html+=warning('Ainda não há pagamentos registados neste orçamento. Registe primeiro o pagamento na área de Orçamentos.');
  const paymentMethods=data.paymentMethods||{};
  html+=table(['Data','Meio','Pagamento','Valor do recibo','Recibo'],data.payments.map(p=>{
   const receipt=rs.find(x=>x.payment_id===p.id);
   const can=!data.historical&&d?.state==='ISSUED'&&d?.snapshot.type==='INVOICE'&&r?.matches&&r?.unchanged&&r?.status==='ISSUED'&&!note&&!rs.some(x=>x.state!=='ISSUED');
   const max=Math.min(p.available_cents||0,Math.max(0,d.snapshot.total-data.paid));
   const known=Object.hasOwn(paymentMethods,p.method);
   const method=receipt?safe(Object.keys(paymentMethods).find(k=>paymentMethods[k]===receipt.snapshot?.method)||p.method||'—'):known?safe(p.method):'<select id="fiz-method-'+Number(p.id)+'" aria-label="Meio de pagamento do recibo de teste"><option value="">Escolher meio de pagamento</option>'+Object.keys(paymentMethods).map(m=>'<option>'+safe(m)+'</option>').join('')+'</select>';
   return '<tr><td>'+safe(fmtDate(p.paid_at))+'</td><td>'+method+'</td><td>'+money(p.amount)+'</td><td>'+(receipt?euros(receipt.snapshot.cents):max>0?'<input type="number" min="0.01" step="0.01" max="'+(max/100).toFixed(2)+'" value="'+(max/100).toFixed(2)+'" id="fiz-receipt-'+Number(p.id)+'" aria-label="Valor do recibo">':'—')+'</td><td>'+(receipt?label(receipt.state)+(receipt.number?' · '+safe(receipt.number):'')+(receipt.remote_id?' '+pdf(receipt.remote_id,'sandbox')+(receipt.state==='ISSUED'?' '+emailButton(receipt.remote_id):''):''):(d?.snapshot.type==='INVOICE_RECEIPT'?'Incluído na fatura-recibo':button('receipt','Emitir recibo de teste','ghost',!can||!max,'data-payment="'+Number(p.id)+'"')))+'</td></tr>';
  }))+ '</div>';}
  if(d?.state==='ISSUED'&&!data.historical){
   html+='<div class="card" style="margin-top:15px"><h3>Nota de crédito integral · Sandbox</h3><p class="lede">Ação de teste. Não efetua reembolsos nem altera pagamentos comerciais.</p>';
   if(!note){
    html+='<div class="field"><label>Motivo</label><select id="fiz-credit-code"><option value="RETURN_GOODS_SERVICES">Devolução integral</option><option value="OPERATION_CANCELLATION">Anulação do negócio</option></select></div><div class="field"><label>Observação interna</label><textarea id="fiz-credit-reason" maxlength="500" rows="2"></textarea></div>'+button('credit-prepare','Preparar nota de crédito de teste','ghost',!r?.matches||!config.sandboxReady);
   }else{
    html+='<p>'+label(note.state)+' · '+safe(note.number||'')+'</p>'+(note.error?warning(note.error):'')+(extra.error?warning(extra.error):'')+
     (note.remote_id?pdf(note.remote_id,'sandbox'):'')+(note.state==='ISSUED'&&note.remote_id?' '+emailButton(note.remote_id):'');
    if(note.state==='DRAFT'&&extra.remote?.status==='DRAFT')html+=button('credit-issue','Emitir nota de crédito de teste','yellow',!extra.remote.matches||!extra.remote.revision);
   }
   html+='</div>';
  }
  if(data.historical&&note?.remote_id)html+='<div class="card"><h3>Nota de crédito de teste</h3><p>'+safe(note.number||'')+' · '+label(note.state)+'</p>'+pdf(note.remote_id,'sandbox')+(note.state==='ISSUED'?' '+emailButton(note.remote_id):'')+'</div>';
  html+='<div class="card" style="margin-top:15px"><h3>Histórico de emails deste documento de teste</h3><p class="lede">Enviados exclusivamente para o endereço interno configurado. Aceitação pelo Resend não confirma entrega.</p>'+table(['Data','Documento','Destinatário','Envio','Entrega',''],selectedEmails.map(e=>'<tr><td>'+safe(fmtDate(e.created_at))+'</td><td>'+label(e.kind)+'</td><td>'+safe(e.recipient)+'</td><td>'+safe(({ACCEPTED:'Aceite pelo Resend',REVIEW:'Por confirmar',FAILED:'Falhou',SENDING:'Em envio'})[e.state]||e.state)+'</td><td><span id="fiz-email-event-'+Number(e.id)+'">'+safe(deliveryLabel(e.provider_event))+'</span></td><td>'+(e.provider_id&&e.state==='ACCEPTED'?button('emailStatus','Verificar entrega','ghost',false,'data-id="'+Number(e.id)+'"'):'')+'</td></tr>'))+'</div>';
  return html;
 }
 async function view(main){
  const seq=++requestSeq;
  main.innerHTML=headers()+'<div class="empty">A carregar…</div>';
  let html='',detail=null;
  try{
   if(section==='settings'){
    const c=await api(base+'settings');
    const real=await api(base+'real/settings');
    html='<div class="grid g-2"><div class="card"><h3>Sandbox</h3><p>'+ (c.sandboxReady?'Variáveis configuradas.':'Configuração pendente.')+'</p><p>Variáveis Railway: <code>FIZ_API_KEY</code> (chave de teste própria), <code>FIZ_MODE=sandbox</code>, <code>FIZ_AUTO_INVOICE=false</code>.</p><p><code>FIZ_SANDBOX_EMAIL_TO</code>: endereço interno para PDFs de teste ('+(c.sandboxEmailReady?'configurado':'por configurar')+').</p>'+button('checkSandbox','Testar ligação','yellow',!c.sandboxReady)+'</div><div class="card"><h3>Consulta de documentos reais</h3><p>'+(c.productionReadReady?'Chave de consulta configurada.':'Configuração pendente.')+'</p><p><code>FIZ_READ_API_KEY</code> da conta DUIT. Esta integração só permite leitura em produção.</p><p>Documentos na Área Cliente: '+(c.clientDocumentsEnabled?'ativados, com autorização individual':'desativados')+'. Variável <code>FIZ_CLIENT_DOCUMENTS_ENABLED</code>.</p>'+button('checkProduction','Testar ligação','yellow',!c.productionReadReady)+'</div></div>'+warning('A emissão automática está bloqueada. A emissão real depende da ativação e confirmação manual. Não cole chaves nesta página.')+'<div class="card" style="margin-top:12px;"><h3>Faturação real · Manual</h3><p>Chave dedicada: '+(real.config.keyConfigured?'configurada':'por configurar')+' · NIF DUIT: '+(real.config.companyConfigured?'configurado':'por configurar')+' · emissão automática: '+(real.config.automaticDisabled?'desativada':'configuração inválida')+'</p><p><code>FIZ_REAL_API_KEY</code>, <code>FIZ_REAL_COMPANY_NIF</code>, <code>FIZ_REAL_ISSUING_ENABLED='+String(real.config.manualEnabled)+'</code>. A verificação abaixo é apenas de leitura.</p>'+button('checkReal','Verificar empresa e séries','yellow',!real.config.keyConfigured||!real.config.companyConfigured||!real.config.automaticDisabled)+'<div id="fiz-real-connection" role="status" style="margin-top:8px"></div></div>';
   }else if(section==='quote-detail'){
    if(!selectedQuote)return go('quotes');
    const path=base+'quotes/'+Number(selectedQuote);
    const data=await api(path+(selectedInvoice!=null?'?invoice_id='+encodeURIComponent(selectedInvoice):''));
    const extra=await api(path+'/extra?invoice_id='+encodeURIComponent(data.document?.id||'new'));
    detail={...data,extra};html=quoteDetail(detail);
   }else{
    const c=await api(base+'settings');
    html=envSelect();
    if(!(environment==='sandbox'?c.sandboxReady:c.productionReadReady))html+=warning('Ligação FIZ indisponível. Configure a chave correspondente em Configuração.');
    else if(section==='documents'){
     const params=new URLSearchParams({environment,offset:String(offset),search,schedule:scheduleFilter});
     const result=await api(base+'documents?'+params);
     html+='<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap"><input id="fiz-search" placeholder="Pesquisar cliente ou documento" value="'+safe(search)+'">'+button('search','Pesquisar')+(scheduleFilter?button('clearSchedule','Remover filtro de agendamento'):'')+button('refresh','Atualizar')+'</div>'+
      table(['Documento','Cliente','Data','Valor','Estado','Origem',''],result.rows.map(x=>'<tr><td><strong>'+safe(x.number||'—')+'</strong><div>'+label(x.type)+'</div></td><td>'+safe(x.customer)+'</td><td>'+safe(fmtDate(x.date))+'</td><td>'+money(x.total)+'</td><td>'+label(x.status)+'</td><td>'+(x.scheduleTemplateId?'Subscrição'+(x.subscriptionId?' #'+Number(x.subscriptionId):' · por associar'):'Manual')+'</td><td>'+pdf(x.id,environment)+(environment==='production'&&c.clientDocumentsEnabled?' '+button('share','Gerir acesso','ghost',false,'data-remote="'+safe(x.id)+'"'):'')+'</td></tr>'))+pagination(result.more);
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
  if(seq!==requestSeq||state.view!==(section==='quote-detail'?'quote-billing':'faturacao'))return;
  main.innerHTML=headers()+html;
  const grossInput=main.querySelector('#fiz-gross');
  if(grossInput){
   const refreshGross=()=>{const v=Math.round(Number(grossInput.value)*100),net=Math.round(v*100/123);
    const p=main.querySelector('#fiz-gross-preview');if(p)p.textContent=Number.isSafeInteger(v)&&v>0?'Base '+euros(net)+' · IVA '+euros(v-net)+' · Saldo após fatura '+euros(Math.max(0,detail.remaining-v)):'Introduza o valor final.';
   };
   grossInput.addEventListener('input',refreshGross);refreshGross();
  }
  main.querySelector('#fiz-env')?.addEventListener('change',e=>{environment=e.target.value;offset=0;scheduleFilter='';view(main);});
  main.querySelectorAll('[data-fiz-action]').forEach(b=>b.onclick=async()=>{
   const action=b.dataset.fizAction;
   if(action==='section'){section=b.dataset.key;offset=0;selectedQuote=null;scheduleFilter='';return view(main);}
   if(action==='backquotes'){selectedQuote=null;selectedInvoice=null;section='documents';return go('quotes');}
   if(action==='newInvoice'){selectedInvoice='new';return view(main);}
   if(action==='toggleArchived'){showArchived=!showArchived;if(!showArchived&&detail?.document?.test_cycle<=detail.archived_through)selectedInvoice=null;return view(main);}
   if(action==='invoice'){selectedInvoice=Number(b.dataset.id);return view(main);}
   if(action==='prev'||action==='next'){offset=Math.max(0,offset+(action==='next'?20:-20));return view(main);}
   if(action==='search'){search=main.querySelector('#fiz-search').value.trim();offset=0;return view(main);}
   if(action==='clearSchedule'){scheduleFilter='';offset=0;return view(main);}
   if(action==='refresh')return view(main);
   if(action==='scheduledDocs'){scheduleFilter=decodeURIComponent(b.dataset.key);section='documents';offset=0;search='';return view(main);}
   b.disabled=true;
   try{
    if(action==='emailStatus'){
     const result=await api(base+'quotes/'+Number(selectedQuote)+'/email-status/'+Number(b.dataset.id));
     const el=main.querySelector('#fiz-email-event-'+Number(b.dataset.id));
     if(el)el.textContent=deliveryLabel(result.event);
     toast(deliveryLabel(result.event),'check');return;
    }
    if(action==='newCycle'||action==='clearSandbox'){
     const archive=action==='clearSandbox';
     const message=archive?'Limpar o histórico visível deste orçamento em Sandbox? Os documentos anteriores ficam arquivados no portal e não são apagados do FIZ. Nenhum documento real será alterado.':'Iniciar um novo ciclo de teste neste orçamento? Os documentos anteriores continuam no histórico. Nenhuma fatura ou pagamento real será alterado.';
     if(!await window.duitConfirm(message))return;
     await api(base+'quotes/'+Number(selectedQuote)+'/new-cycle',{method:'POST',body:{confirm:true,test_cycle:detail.test_cycle,archive}});
     selectedInvoice='new';showArchived=false;
     toast(archive?'Histórico arquivado. Pode começar outro teste.':'Novo ciclo de teste iniciado.','check');
     return await view(main);
    }
    if(action==='checkReal'){
     const r=await api(base+'real/connection');
     const el=main.querySelector('#fiz-real-connection');
     if(el)el.textContent=r.company.name+' · '+r.company.taxpayerNumber+' · '+(r.company.readiness?.ready?'Empresa pronta no FIZ':'Preparação pendente no FIZ')+' · Séries FT verificadas: '+r.series.length+' · Emissão real '+(r.emissionAvailable?'manual ativa.':'bloqueada.');
     return;
    }
    if(action==='checkSandbox'||action==='checkProduction'){
     const c=await api(base+'connection?environment='+(action==='checkSandbox'?'sandbox':'production'));
     toast('Ligação confirmada: '+c.company.name+' · '+c.environment,'check');return;
    }
    if(action==='share'){
     const key=encodeURIComponent(b.dataset.remote),info=await api(base+'documents/'+key+'/share');
     if(info.shared){
      if(!await window.duitConfirm('Este documento está partilhado com a conta #'+info.shared.user_id+'. Revogar o acesso?'))return;
      await api(base+'documents/'+key+'/share',{method:'DELETE',body:{confirm:true}});
     }else{
      if(info.candidates.length!==1)throw Error('Não existe uma única conta ativa DUIT com o mesmo email do cliente FIZ.');
      const candidate=info.candidates[0];
      if(!await window.duitConfirm('Disponibilizar este documento real de '+info.customer+' à conta '+(candidate.company||candidate.name)+' ('+candidate.email+')?'))return;
      await api(base+'documents/'+key+'/share',{method:'POST',body:{confirm:true,user_id:candidate.id}});
     }
    }else if(action==='link'){
     const key=b.dataset.key,sub=Number(document.getElementById('fiz-link-'+key).value);
     if(!sub)throw Error('Escolha uma subscrição.');
     if(!await window.duitConfirm('Associar este agendamento FIZ a esta subscrição DUIT? Não será emitido nenhum documento.'))return;
     await api(base+'schedules/'+key+'/link?environment='+environment,{method:'POST',body:{subscription_id:sub,confirm:true}});
    }else if(['prepare','issue','receipt','credit-prepare','credit-issue','email'].includes(action)){
     const messages={prepare:'Preparar rascunho de teste no FIZ?',issue:'Emitir este documento exclusivamente na sandbox, sem validade fiscal?',receipt:'Registar este pagamento e emitir o recibo apenas na sandbox?', 'credit-prepare':'Preparar nota de crédito integral de teste? Não efetua reembolso.', 'credit-issue':'Emitir a nota de crédito exclusivamente na sandbox?',email:'Enviar ou reenviar o PDF de teste apenas ao endereço interno configurado?'};
     const body={confirm:true};
     if(detail?.document)body.invoice_id=detail.document.id;
     if(action==='prepare'){
      const input=main.querySelector('#fiz-gross');
      body.gross_cents=Math.round(Number(input?.value)*100);
      if(!input?.value||!Number.isSafeInteger(body.gross_cents)||body.gross_cents<=0||body.gross_cents>detail.remaining)throw Error('Indique um valor final válido até '+euros(detail.remaining)+'.');
      messages.prepare='Preparar fatura de teste de '+euros(body.gross_cents)+' (IVA incluído)?';
     }
     if(action==='receipt'){
      body.payment_id=Number(b.dataset.payment);
      const selector=main.querySelector('#fiz-method-'+body.payment_id);
      if(selector&&!selector.value){toast('Escolha primeiro o meio de pagamento.','cancel');selector.focus();return;}
      if(selector)body.payment_method=selector.value;
      const amount=main.querySelector('#fiz-receipt-'+body.payment_id);
      body.receipt_cents=Math.round(Number(amount?.value)*100);
      if(!amount?.value||!Number.isSafeInteger(body.receipt_cents)||body.receipt_cents<=0||body.receipt_cents>Math.round(Number(amount.max)*100))throw Error('Valor de recibo inválido.');
      messages.receipt='Emitir recibo de teste de '+euros(body.receipt_cents)+(selector?' por '+selector.value:'')+'?';
     }
     if(!await window.duitConfirm(messages[action]))return;
     if(action==='prepare'){body.test_cycle=detail.test_cycle;body.type='INVOICE';body.cae=main.querySelector('#fiz-cae').value;}
     if(action==='issue')body.revision=detail?.remote?.revision;
     if(action==='credit-prepare'){body.reasonCode=main.querySelector('#fiz-credit-code').value;body.reason=main.querySelector('#fiz-credit-reason').value.trim();}
     if(action==='credit-issue')body.revision=detail?.extra?.remote?.revision;
     if(action==='email')body.remote_id=b.dataset.remote;
     const result=await api(base+'quotes/'+Number(selectedQuote)+'/'+action,{method:'POST',body});
     if(action==='prepare'&&result.invoice_id)selectedInvoice=result.invoice_id;
    }
    toast(action==='email'?'Email aceite pelo Resend. Consulte Verificar entrega no histórico.':'Operação concluída.','check');await view(main);
   }catch(e){toast(e.message,'cancel');await view(main);}
   finally{b.disabled=false;}
  });
 }
 window.duitViewFizBilling=main=>{if(section==='quote-detail'){section='documents';selectedQuote=null;offset=0;scheduleFilter='';}return view(main);};
 window.duitViewFizQuote=main=>{if(!selectedQuote)return go('quotes');section='quote-detail';return view(main);};
 window.duitOpenFizQuote=id=>{selectedQuote=Number(id);selectedInvoice=null;showArchived=false;section='quote-detail';go('quote-billing');};
})();
