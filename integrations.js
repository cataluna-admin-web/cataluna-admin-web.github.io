// OT-001 configuration only. All providers remain locked OFF on the server.
export function createIntegrationsModule({supabase,content,$,esc,toast}){
 const money=n=>Number(n||0).toLocaleString('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2});
 const labels={mercado_pago:'Mercado Pago',whatsapp:'WhatsApp Business',notification_routing:'Enrutamiento de avisos'};
 const example={jugador:'MESSI PRUEBA',adulto:'ADULTO PRUEBA',concepto:'Cuota mensual',importe:'$40.000',deuda:'$80.000',vencimiento:'10/02/2027',cuotas:'2',club:'CATALUÑA',estado:'NO HABILITADO',comprobante:'RAQUEL-001'};
 const preview=v=>String(v||'').replace(/\{\{([^{}]+)\}\}/g,(m,k)=>example[k]??m);
 async function render(){
  content.innerHTML='<div class="card">Cargando integraciones...</div>';
  const {data,error}=await supabase.rpc('admin_integrations_get');
  if(error){content.textContent='No se pudo cargar Integraciones: '+error.message;return;}
  const d=data||{}, rules=Array.isArray(d.rules)?d.rules:[], subs=Array.isArray(d.subscriptions)?d.subscriptions:[];
  content.innerHTML='<div class="card" style="margin-bottom:16px"><h3>INTEGRACIONES · Orden 001</h3><p>Preparación sin cobros ni envíos reales. El sistema actual de Brevo y App sigue funcionando normalmente. Guardar esta configuración no activa ningún canal.</p></div>'+
   '<div class="metrics">'+(d.providers||[]).map(p=>'<div class="metric"><div class="label">'+esc(labels[p.provider]||p.provider)+'</div><div class="value">DESACTIVADO</div><div class="sub">Credenciales y validación pendientes</div></div>').join('')+'</div>'+
   '<div class="card"><h3>Mercado Pago · Débito automático por jugador</h3><p>Una única adhesión abierta por jugador. La cancelación solo se habilitará después de verificar las credenciales y la confirmación remota.</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Jugador</th><th>Estado</th><th>Cuota</th><th>Acción</th></tr></thead><tbody>'+subs.map(s=>'<tr><td>'+esc(s.student)+'</td><td>'+esc(s.state)+'</td><td>'+money(s.amount)+'</td><td><button class="btn light" disabled>CANCELAR ADHESIÓN</button></td></tr>').join('')+'</tbody></table></div>'+(subs.length?'':'<p>Sin adhesiones registradas.</p>')+'</div>'+
   '<div class="card" style="margin-top:16px"><h3>Canales por aviso</h3><p>Configuración preliminar independiente. Los cambios se guardan en Supabase, sin alterar los envíos actuales.</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Aviso</th><th>Email (Brevo)</th><th>App</th><th>WhatsApp</th><th></th></tr></thead><tbody>'+rules.map((r,i)=>'<tr><td>'+esc(r.label)+'</td><td><input type="checkbox" data-rule="'+i+'" data-channel="email" '+(r.email?'checked':'')+'></td><td><input type="checkbox" data-rule="'+i+'" data-channel="app" '+(r.app?'checked':'')+'></td><td><input type="checkbox" data-rule="'+i+'" data-channel="whatsapp" '+(r.whatsapp?'checked':'')+'></td><td><button class="btn light small" data-edit-rule="'+i+'">Editar mensaje</button> <button class="btn primary small" data-save-rule="'+i+'">Guardar</button></td></tr>').join('')+'</tbody></table></div><div id="integrationRuleEditor"></div></div>'+
   '<div class="card" style="margin-top:16px"><h3>WhatsApp · Presupuesto mensual</h3><p>Estimación en pesos; no representa tarifas verificadas de Meta ni realiza compras. Cero significa que no se autoriza gasto.</p><form id="integrationBudget" class="form-grid"><label>Límite mensual ARS<input type="number" min="0" step="0.01" name="limit" value="'+esc(String(d.budget?.monthly_limit_ars||0))+'" required></label><label>Costo estimado por mensaje ARS<input type="number" min="0" step="0.0001" name="unit" value="'+esc(String(d.budget?.estimated_unit_ars||0))+'" required></label><button class="btn primary" type="submit">Guardar presupuesto</button></form></div>'+
   '<div class="card" style="margin-top:16px"><h3>Historial</h3><p>Adhesiones: '+Number(d.counts?.subscriptions||0)+' · Webhooks: '+Number(d.counts?.webhooks||0)+' · Avisos: '+Number(d.counts?.notifications||0)+'</p><p>La conexión y los envíos quedan desactivados.</p></div>';
  async function save(i,button){
   const r=rules[i]; if(!r)return;
   const checked=k=>content.querySelector('[data-rule="'+i+'"][data-channel="'+k+'"]')?.checked===true;
   button.disabled=true;
   try{
    const res=await supabase.rpc('admin_integrations_save_rule',{p_event_key:r.event_key,p_email:checked('email'),p_app:checked('app'),p_whatsapp:checked('whatsapp'),p_subject:r.email_subject||'',p_message:r.message_template||'',p_template:r.whatsapp_template||'',p_language:r.whatsapp_language||'es_AR',p_from:r.send_from||'08:00',p_until:r.send_until||'20:00'});
    if(res.error)throw res.error;
    rules[i]=res.data;toast('Configuración guardada. Canales nuevos desactivados.');
   }catch(e){toast(e.message||'Error al guardar','error');}
   finally{if(button.isConnected)button.disabled=false;}
  }
  content.querySelectorAll('[data-save-rule]').forEach(b=>b.onclick=()=>save(Number(b.dataset.saveRule),b));
  content.querySelectorAll('[data-edit-rule]').forEach(b=>b.onclick=()=>{
    const i=Number(b.dataset.editRule),r=rules[i],editor=$('#integrationRuleEditor');
    editor.innerHTML='<div class="card" style="margin-top:12px"><h3>'+esc(r.label)+'</h3><form id="integrationMessage" class="form-grid"><label class="span-2">Asunto de correo<input name="subject" maxlength="200" value="'+esc(r.email_subject||'')+'"></label><label class="span-2">Mensaje<textarea name="message" rows="4" maxlength="2000">'+esc(r.message_template||'')+'</textarea></label><p class="span-2">Variables: {{jugador}}, {{adulto}}, {{concepto}}, {{importe}}, {{deuda}}, {{vencimiento}}, {{cuotas}}, {{club}}, {{estado}}, {{comprobante}}</p><label>Plantilla aprobada Meta<input name="template" value="'+esc(r.whatsapp_template||'')+'"></label><label>Idioma<input name="language" value="'+esc(r.whatsapp_language||'es_AR')+'"></label><label>Desde<input type="time" name="from" required value="'+esc((r.send_from||'08:00').slice(0,5))+'"></label><label>Hasta<input type="time" name="until" required value="'+esc((r.send_until||'20:00').slice(0,5))+'"></label><button type="button" class="btn light" id="integrationPreview">Vista previa ficticia</button><button class="btn primary" type="submit">Guardar mensaje y canales</button><pre id="integrationPreviewText" class="span-2" style="white-space:pre-wrap"></pre></form></div>';
    const form=$('#integrationMessage');
    $('#integrationPreview').onclick=()=>{$('#integrationPreviewText').textContent=preview(form.subject.value)+'\n'+preview(form.message.value);};
    form.onsubmit=async e=>{e.preventDefault();Object.assign(r,{email_subject:form.subject.value,message_template:form.message.value,whatsapp_template:form.template.value.trim(),whatsapp_language:form.language.value.trim(),send_from:form.from.value,send_until:form.until.value});await save(i,form.querySelector('button[type="submit"]'));};
  });
  $('#integrationBudget').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),b=e.currentTarget.querySelector('button');b.disabled=true;try{const r=await supabase.rpc('admin_integrations_save_budget',{p_limit:Number(f.get('limit')),p_unit:Number(f.get('unit'))});if(r.error)throw r.error;toast('Presupuesto preliminar guardado');}catch(ex){toast(ex.message,'error');}finally{b.disabled=false;}};
 }
 return {render};
}
