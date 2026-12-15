export function createBillingLabModule({supabase,content,$,esc,toast,money,openModal,closeModal}){
  const KEY='cataluna_billing_lab_v1';
  const RAQUEL_EMAIL='dohgentech@gmail.com';
  let raquelSending=false;

  const defaults=()=>({
    testEmail:RAQUEL_EMAIL,
    date:new Date().toISOString().slice(0,10),
    player:'MESSI PRUEBA',
    dni:'TEST-0001',
    concept:'Cuota mensual',
    amount:35000,
    dueDay:10,
    debt:0,
    enabled:true,
    financeBlocked:false,
    events:[],
    receipts:[]
  });

  function load(){
    try{
      const raw=localStorage.getItem(KEY);
      return raw?{...defaults(),...JSON.parse(raw),testEmail:RAQUEL_EMAIL}:defaults();
    }catch{return defaults();}
  }

  function save(s){localStorage.setItem(KEY,JSON.stringify(s));}
  function stamp(){return new Date().toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short'});}
  function event(s,text,type='info'){
    s.events.unshift({text,type,at:stamp()});
    s.events=s.events.slice(0,30);
  }

  function validEmail(v){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v||''));}

  async function prepareMail(s,kind,receipt=null){
    if(s.testEmail!==RAQUEL_EMAIL){toast('Destinatario de prueba no autorizado.','error');return;}

    const payload=kind==='debt'
      ?{
        player:s.player,
        dni:s.dni,
        concept:s.concept,
        debt:Number(s.debt||0),
        enabled:s.enabled===true
      }
      :{
        id:receipt.id,
        player:s.player,
        dni:s.dni,
        concept:s.concept,
        method:receipt.method,
        amount:Number(receipt.amount||0),
        remaining:Number(receipt.remaining||0)
      };

    toast('Enviando email de prueba...');

    try{
      const {data,error}=await supabase.functions.invoke('send-billing-test-email',{
        body:{
          mode:'test',
          to:s.testEmail,
          kind,
          payload
        }
      });

      if(error){
        console.error('BILLING TEST EMAIL ERROR',error);
        openModal('Error enviando email',
          '<p>No se pudo completar el envío.</p>'+
          '<div class="lab-email-body"><strong>Detalle técnico:</strong><br>'+esc(error.message||String(error))+'</div>'+
          '<div class="form-actions"><button class="btn light" id="labCloseError">Cerrar</button></div>'
        );
        $('#labCloseError').onclick=closeModal;
        return;
      }

      if(!data?.ok){
        openModal('Error enviando email',
          '<p>El servidor respondió, pero rechazó el envío.</p>'+
          '<div class="lab-email-body"><strong>Detalle:</strong><br>'+esc(data?.error||'Respuesta inesperada')+'</div>'+
          '<div class="form-actions"><button class="btn light" id="labCloseError">Cerrar</button></div>'
        );
        $('#labCloseError').onclick=closeModal;
        return;
      }

      event(s,'Email de prueba enviado a '+s.testEmail+' ('+(kind==='debt'?'aviso de deuda':'comprobante')+').','email');
      save(s);
      openModal('Email enviado',
        '<div class="lab-email-ribbon">ENVÍO CONFIRMADO</div>'+
        '<p>El servidor confirmó el envío por Brevo a:</p>'+
        '<p><strong>'+esc(s.testEmail)+'</strong></p>'+
        '<div class="form-actions"><button class="btn primary" id="labCloseSuccess">Aceptar</button></div>'
      );
      $('#labCloseSuccess').onclick=closeModal;
    }catch(ex){
      console.error('BILLING TEST EMAIL EXCEPTION',ex);
      openModal('Error enviando email',
        '<p>La web no pudo iniciar la llamada al servidor.</p>'+
        '<div class="lab-email-body"><strong>Detalle técnico:</strong><br>'+esc(ex?.message||String(ex))+'</div>'+
        '<div class="form-actions"><button class="btn light" id="labCloseError">Cerrar</button></div>'
      );
      $('#labCloseError').onclick=closeModal;
    }
  }

  function previewDebt(s){
    openModal('Aviso de deuda · PRUEBA',
      '<div class="lab-email-ribbon">SOLO EMAIL DE PRUEBA</div>'+
      '<div class="kpi-line"><span>Para</span><strong>'+esc(s.testEmail||'Sin configurar')+'</strong></div>'+
      '<div class="lab-email-body"><h3>ASOCIACIÓN DEPORTIVA CATALUÑA</h3>'+
      '<p><strong>AVISO DE DEUDA</strong></p>'+
      '<p>Jugador: '+esc(s.player)+'</p>'+
      '<p>Concepto: '+esc(s.concept)+'</p>'+
      '<p>Deuda total: <strong>'+money(s.debt)+'</strong></p>'+
      '<p>Estado simulado: <strong>'+(s.enabled?'HABILITADO':'NO HABILITADO')+'</strong></p>'+
      '<p class="section-note">No se envía a familias reales.</p></div>'+
      '<div class="form-actions"><button class="btn light" id="labClose">Cerrar</button>'+
      '<button class="btn primary" id="labMail">ENVIAR EMAIL DE PRUEBA</button></div>'
    );
    $('#labClose').onclick=closeModal;
    $('#labMail').onclick=()=>prepareMail(s,'debt');
  }

  function previewReceipt(s,r){
    openModal('Comprobante Cataluña · PRUEBA',
      '<div class="lab-receipt"><div class="lab-receipt-brand">ASOCIACIÓN DEPORTIVA CATALUÑA</div>'+
      '<div class="lab-receipt-title">COMPROBANTE DE PAGO</div>'+
      '<div class="lab-test-stamp">MODO PRUEBA · SIN VALIDEZ CONTABLE</div>'+
      '<div class="lab-receipt-grid">'+
      '<span>Comprobante</span><strong>'+esc(r.id)+'</strong>'+
      '<span>Jugador</span><strong>'+esc(s.player)+'</strong>'+
      '<span>DNI</span><strong>'+esc(s.dni)+'</strong>'+
      '<span>Concepto</span><strong>'+esc(s.concept)+'</strong>'+
      '<span>Forma de pago</span><strong>'+esc(r.method)+'</strong>'+
      '<span>Importe</span><strong>'+money(r.amount)+'</strong>'+
      '<span>Saldo restante</span><strong>'+money(r.remaining)+'</strong></div>'+
      '<div class="form-actions"><button class="btn light" id="labClose">Cerrar</button>'+
      '<button class="btn primary" id="labMail">ENVIAR EMAIL DE PRUEBA</button></div></div>'
    );
    $('#labClose').onclick=closeModal;
    $('#labMail').onclick=()=>prepareMail(s,'receipt',r);
  }

  function forceDue(s){
    if(Number(s.debt)>0){toast('Ya existe una deuda simulada.','error');return;}
    s.debt=Number(s.amount||0);
    s.enabled=false;
    s.financeBlocked=true;
    event(s,'Venció '+s.concept+'. Deuda simulada '+money(s.debt)+' y jugador NO HABILITADO solo en laboratorio.','debt');
    save(s);render();
  }

  function daily(s){
    const d=new Date(String(s.date)+'T12:00:00');
    if(Number.isNaN(d.getTime())){toast('Fecha inválida.','error');return;}
    if(d.getDate()<=Number(s.dueDay||10)){
      event(s,'Proceso diario ejecutado: todavía no venció el día '+s.dueDay+'.');
      save(s);render();return;
    }
    forceDue(s);
  }

  function pay(s,amount,method){
    const n=Number(amount||0);
    if(!Number.isFinite(n)||n<=0){toast('Importe inválido.','error');return;}
    if(Number(s.debt)<=0){toast('No hay deuda simulada.','error');return;}
    const applied=Math.min(n,Number(s.debt));
    s.debt=Math.max(0,Number(s.debt)-applied);
    if(s.debt===0&&s.financeBlocked){s.enabled=true;s.financeBlocked=false;}
    const r={id:'LAB-'+String(Date.now()).slice(-8),method,amount:applied,remaining:s.debt,at:stamp()};
    s.receipts.unshift(r);
    s.receipts=s.receipts.slice(0,15);
    event(s,'Pago simulado '+money(applied)+' vía '+method+'. Saldo '+money(s.debt)+(s.debt===0?' · jugador HABILITADO nuevamente.':''),'payment');
    save(s);render();previewReceipt(s,r);
  }

  async function raquelMail(kind,action){
    if(raquelSending)return;
    if(action==='send'&&!confirm('¿Enviar un correo de prueba únicamente a '+RAQUEL_EMAIL+'?'))return;
    raquelSending=true;
    const status=$('#raquelMailStatus');
    const buttons=[...document.querySelectorAll('[data-raquel-mail]')];
    buttons.forEach(b=>b.disabled=true);
    if(status)status.textContent=action==='preview'?'Generando diseño real y PDF...':'Contactando a Brevo...';
    try{
      const {data,error}=await supabase.functions.invoke('raquel-test-finance-email',{body:{action,test_type:kind}});
      if(error){
        let detail=error.message||String(error);
        try{const body=await error.context?.json();if(body?.error)detail=body.error;}catch{}
        throw new Error(detail);
      }
      if(!data?.ok||data.recipient!==RAQUEL_EMAIL)throw new Error(data?.error||'Respuesta no válida');
      if(action==='preview'){
        if(status)status.textContent='Diseño generado sin envío. '+(data.attachment?'PDF generado: '+data.attachment.name:data.push_preview?'Vista previa push (sin envío): '+data.push_preview.title+' · '+data.push_preview.body:'Aviso de deuda preparado.');
      }else{
        if(!data.accepted)throw new Error('Brevo no confirmó aceptación');
        if(status)status.textContent='Aceptado por Brevo. Falta confirmar recepción en Gmail. ID: '+(data.messageId||'No informado');
      }
    }catch(e){if(status)status.textContent='Error: '+(e?.message||String(e));toast(e?.message||String(e),'error');}
    finally{raquelSending=false;buttons.forEach(b=>b.disabled=false);}
  }
  async function runEligibilityAudit(){
    const button=$('#raquelRunEligibility'), output=$('#raquelEligibilityResults');
    if(!button||button.disabled)return;
    button.disabled=true;
    output.textContent='Ejecutando pruebas SQL aisladas con MESSI PRUEBA...';
    try{
      const {data,error}=await supabase.rpc('admin_raquel_test_eligibility_full');
      if(error)throw error;
      const cases=Array.isArray(data?.cases)?data.cases:[];
      const names={future_not_debt:'Cuotas futuras sin deuda',first_month_enabled:'Una cuota vencida no inhabilita',still_one_before_second_due:'Previo al segundo vencimiento',second_month_blocks:'Segunda cuota inhabilita',two_month_override_denied:'Bloqueo de autorización con dos cuotas',parent_override_denied:'Adulto responsable no puede autorizar',pending_proof_not_payment:'Comprobante pendiente no cancela deuda',one_left_stays_blocked:'Queda una cuota: sigue inhabilitado',admin_exception:'Autorización administrativa',exception_audited:'Registro de autorización',exception_persists:'Excepción se mantiene',new_second_month_reblocks:'Nuevo vencimiento vuelve a bloquear',one_left_again_stays_blocked:'Pago parcial de deuda no rehabilita',full_clear_auto_enabled:'Rehabilitación automática con saldo cero',extra_alone_not_block:'Extraordinario no inicia bloqueo',one_month_plus_extra_not_block:'Una cuota más extraordinario no inicia bloqueo',two_months_plus_extra_blocks:'Dos cuotas más extraordinario bloquean',one_month_plus_extra_no_exception:'Excepción no disponible con deuda extra',extra_prevents_exception:'Servidor rechaza excepción con deuda extra',extra_debt_keeps_existing_block:'Deuda extra pendiente mantiene bloqueo previo',all_overdue_cleared:'Cancelación de toda deuda vencida',injury_not_block:'Lesión no inhabilita',only_actual_transitions_logged:'Historial de transiciones',execution_blocker:'Error de ejecución'};
      output.innerHTML='<p><strong>'+Number(data?.passed||0)+'/'+Number(data?.total||0)+' aprobadas</strong> · '+Number(data?.failed||0)+' fallidas</p><p class="muted">ID: '+esc((data?.run_ids||[]).join(' · '))+'</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Prueba</th><th>Resultado</th></tr></thead><tbody>'+cases.map(t=>'<tr><td>'+esc(names[String(t.case_key||'').replace(/^(release_)?eligibility_/,'')]||t.case_key)+'</td><td>'+ (t.outcome==='passed'?'APROBADA':'FALLIDA') + (t.outcome==='passed'?'':'<br><small>'+esc(JSON.stringify(t.evidence||{}))+'</small>')+'</td></tr>').join('')+'</tbody></table></div>';
    }catch(e){output.textContent='Error: '+(e?.message||String(e));toast(e?.message||String(e),'error');}
    finally{if(button.isConnected)button.disabled=false;}
  }
  function render(){
    const s=load();
    content.innerHTML=
      '<div class="card" style="margin-bottom:18px"><h3>AUDITORÍA RAQUEL · Habilitaciones</h3><p>Ejecuta 62 pruebas SQL del servidor con Messi Prueba: regla de habilitación, código de producción aislado, recordatorios y cola de avisos. Sin modificar jugadores reales ni enviar correos.</p><button class="btn primary" id="raquelRunEligibility">EJECUTAR PRUEBAS DE HABILITACIÓN</button><div id="raquelEligibilityResults" role="status" aria-live="polite" style="margin-top:12px"></div></div>'+
      '<div class="card" style="margin-bottom:18px"><h3>AUDITORÍA RAQUEL · Correo financiero real</h3><p>MESSI PRUEBA · EQUIPO PRUEBA · Único destinatario: '+esc(RAQUEL_EMAIL)+'</p><p>Usa el diseño y PDF del servicio financiero. No procesa la cola real. Aceptación de Brevo no equivale a recepción en Gmail.</p><div class="form-actions lab-action-stack"><button class="btn light" data-raquel-mail="debt_due" data-action="preview">GENERAR AVISO SIN ENVIAR</button><button class="btn light" data-raquel-mail="payment_registered" data-action="preview">GENERAR PDF SIN ENVIAR</button><button class="btn primary" data-raquel-mail="debt_due" data-action="send">ENVIAR AVISO DE PRUEBA</button><button class="btn primary" data-raquel-mail="payment_registered" data-action="send">ENVIAR COMPROBANTE PDF</button></div><hr><h4>Recordatorios y cambios de habilitación</h4><label>Tipo de aviso<select id="raquelEligibilityMailType"><option value="pre_due">Próximo vencimiento</option><option value="first_due">Primera cuota vencida</option><option value="reminder_7d">Recordatorio de deuda</option><option value="second_warning">Advertencia antes de segunda cuota</option><option value="blocked">Jugador no habilitado</option><option value="admin_exception">Habilitación excepcional</option><option value="auto_enabled">Rehabilitación automática</option></select></label><div class="form-actions"><button class="btn light" data-raquel-mail="eligibility_selection" data-action="preview">PREVISUALIZAR AVISO Y PUSH</button><button class="btn primary" data-raquel-mail="eligibility_selection" data-action="send">ENVIAR CORREO DE PRUEBA</button></div><p class="muted">La notificación push solo se previsualiza; no se contactan dispositivos reales.</p><p id="raquelMailStatus" role="status" aria-live="polite">Listo para iniciar una prueba manual.</p></div>'+
      '<div class="lab-safety-banner"><div class="lab-safety-icon">🧪</div><div><strong>SIMULACIÓN LOCAL DE COBRANZAS</strong>'+
      '<div>Los movimientos de esta sección se simulan en el navegador; no constituyen pruebas del motor financiero del servidor. Los envíos de prueba se limitan al correo autorizado.</div></div>'+
      '<span class="badge green">AISLADO</span></div>'+
      '<div class="metrics">'+
      '<div class="metric '+(s.enabled?'green':'red')+'"><div class="label">Estado simulado</div><div class="value">'+(s.enabled?'HABILITADO':'NO HABILITADO')+'</div><div class="sub">'+(s.financeBlocked?'Por deuda simulada':'Sin bloqueo financiero')+'</div></div>'+
      '<div class="metric '+(s.debt>0?'red':'green')+'"><div class="label">Deuda simulada</div><div class="value">'+(s.debt>0?money(s.debt):'SIN DEUDA')+'</div><div class="sub">Nunca impacta cuentas reales</div></div>'+
      '<div class="metric brand"><div class="label">Cuota de prueba</div><div class="value">'+money(s.amount)+'</div><div class="sub">Vence día '+s.dueDay+'</div></div>'+
      '<div class="metric"><div class="label">Comprobantes</div><div class="value">'+s.receipts.length+'</div><div class="sub">Solo laboratorio</div></div></div>'+
      '<div class="grid-2 lab-grid">'+
      '<div class="card"><h3>1. Configuración de prueba</h3><form id="labConfig" class="form-grid">'+
      '<label>Email de prueba autorizado<input type="email" name="email" value="'+esc(RAQUEL_EMAIL)+'" readonly></label>'+
      '<label>Fecha simulada<input type="date" name="date" value="'+esc(s.date)+'"></label>'+
      '<label>Jugador ficticio<input name="player" value="'+esc(s.player)+'"></label>'+
      '<label>DNI ficticio<input name="dni" value="'+esc(s.dni)+'"></label>'+
      '<label>Concepto<input name="concept" value="'+esc(s.concept)+'"></label>'+
      '<label>Importe<input type="number" min="1" name="amount" value="'+Number(s.amount)+'"></label>'+
      '<label>Día vencimiento<input type="number" min="1" max="28" name="dueDay" value="'+Number(s.dueDay)+'"></label>'+
      '<div class="form-actions span-2"><button class="btn primary">Guardar prueba</button></div></form></div>'+
      '<div class="card"><h3>2. Vencimiento automático</h3><div class="lab-flow">'+
      '<div class="lab-flow-step"><span>1</span><div><strong>Vence concepto</strong><small>'+esc(s.concept)+'</small></div></div>'+
      '<div class="lab-flow-arrow">↓</div><div class="lab-flow-step"><span>2</span><div><strong>Genera deuda</strong><small>'+money(s.amount)+'</small></div></div>'+
      '<div class="lab-flow-arrow">↓</div><div class="lab-flow-step"><span>3</span><div><strong>Inhabilita</strong><small>Solo jugador ficticio</small></div></div>'+
      '<div class="lab-flow-arrow">↓</div><div class="lab-flow-step"><span>4</span><div><strong>Prepara aviso</strong><small>Solo email de prueba</small></div></div></div>'+
      '<div class="form-actions lab-action-stack"><button class="btn primary" id="labDaily">SIMULAR PROCESO DIARIO</button>'+
      '<button class="btn light" id="labDue">FORZAR VENCIMIENTO</button>'+
      '<button class="btn light" id="labDebtMail" '+(s.debt<=0?'disabled':'')+'>VER AVISO DE DEUDA</button></div></div></div>'+
      '<div class="grid-2 lab-grid" style="margin-top:18px"><div class="card"><h3>3. Cargar pago de prueba</h3>'+
      '<form id="labPay" class="form-grid"><label>Importe<input type="number" min="1" name="amount" value="'+(s.debt>0?s.debt:s.amount)+'"></label>'+
      '<label>Forma de pago<select name="method"><option>Transferencia</option><option>Efectivo</option><option>Tarjeta</option><option>Otro</option></select></label>'+
      '<div class="form-actions span-2"><button class="btn green" '+(s.debt<=0?'disabled':'')+'>REGISTRAR PAGO DE PRUEBA</button></div></form>'+
      (s.receipts.length?'<div class="lab-receipt-list">'+s.receipts.slice(0,5).map((r,i)=>'<button class="lab-receipt-row" data-i="'+i+'"><div><strong>'+esc(r.id)+'</strong><span>'+esc(r.at)+' · '+esc(r.method)+'</span></div><strong>'+money(r.amount)+'</strong></button>').join('')+'</div>':'<div class="empty">Sin comprobantes simulados.</div>')+
      '</div><div class="card"><div class="card-head"><div><h3>4. Historial</h3><div class="card-sub">Podés repetir la prueba todas las veces que quieras.</div></div><button class="btn danger small" id="labReset">Restablecer</button></div>'+
      '<div class="lab-event-list">'+(s.events.length?s.events.map(e=>'<div class="lab-event '+esc(e.type)+'"><span class="lab-event-dot"></span><div><strong>'+esc(e.text)+'</strong><small>'+esc(e.at)+'</small></div></div>').join(''):'<div class="empty">Sin simulaciones todavía.</div>')+'</div></div></div>'+
      '<div class="card lab-production-note" style="margin-top:18px"><h3>Producción separada del laboratorio</h3><p>Los procesos reales mantienen su configuración. Esta pantalla no ejecuta inhabilitaciones ni pagos reales. La simulación local no demuestra que exista una automatización de morosidad en producción.</p></div>';

    $('#raquelRunEligibility').onclick=runEligibilityAudit;
    document.querySelectorAll('[data-raquel-mail]').forEach(b=>{b.onclick=()=>raquelMail(b.dataset.raquelMail==='eligibility_selection'?$('#raquelEligibilityMailType').value:b.dataset.raquelMail,b.dataset.action);});
    $('#labConfig').onsubmit=e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      s.testEmail=RAQUEL_EMAIL;s.date=String(f.get('date')||'');
      s.player=String(f.get('player')||'JUGADOR DE PRUEBA').trim();s.dni=String(f.get('dni')||'TEST-0001').trim();
      s.concept=String(f.get('concept')||'Cuota mensual').trim();s.amount=Math.max(1,Number(f.get('amount')||0));
      s.dueDay=Math.min(28,Math.max(1,Number(f.get('dueDay')||10)));
      event(s,'Configuración de laboratorio actualizada.');save(s);toast('Prueba guardada.');render();
    };
    $('#labDaily').onclick=()=>daily(s);
    $('#labDue').onclick=()=>forceDue(s);
    $('#labDebtMail').onclick=()=>previewDebt(s);
    $('#labPay').onsubmit=e=>{e.preventDefault();const f=new FormData(e.currentTarget);pay(s,f.get('amount'),String(f.get('method')||'Transferencia'));};
    $('#labReset').onclick=()=>{if(confirm('¿Restablecer solo el laboratorio?')){localStorage.removeItem(KEY);toast('Laboratorio restablecido.');render();}};
    document.querySelectorAll('.lab-receipt-row').forEach(b=>b.onclick=()=>{const r=s.receipts[Number(b.dataset.i||0)];if(r)previewReceipt(s,r);});
  }

  return {render};
}
