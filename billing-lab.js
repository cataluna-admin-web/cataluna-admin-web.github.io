export function createBillingLabModule({supabase,content,$,esc,toast,money,openModal,closeModal}){
  const KEY='cataluna_billing_lab_v1';

  const defaults=()=>({
    testEmail:'',
    date:new Date().toISOString().slice(0,10),
    player:'JUGADOR DE PRUEBA',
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
      return raw?{...defaults(),...JSON.parse(raw)}:defaults();
    }catch{return defaults();}
  }

  function save(s){localStorage.setItem(KEY,JSON.stringify(s));}
  function stamp(){return new Date().toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short'});}
  function event(s,text,type='info'){
    s.events.unshift({text,type,at:stamp()});
    s.events=s.events.slice(0,30);
  }

  function validEmail(v){return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(String(v||''));}

  async function prepareMail(s,kind,receipt=null){
    if(!validEmail(s.testEmail)){toast('Cargá un email de prueba válido.','error');return;}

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

  function render(){
    const s=load();
    content.innerHTML=
      '<div class="lab-safety-banner"><div class="lab-safety-icon">🧪</div><div><strong>LABORATORIO AISLADO DE COBRANZAS</strong>'+
      '<div>Usa datos ficticios guardados solo en este navegador. No modifica Supabase, jugadores, pagos ni emails reales.</div></div>'+
      '<span class="badge green">AISLADO</span></div>'+
      '<div class="metrics">'+
      '<div class="metric '+(s.enabled?'green':'red')+'"><div class="label">Estado simulado</div><div class="value">'+(s.enabled?'HABILITADO':'NO HABILITADO')+'</div><div class="sub">'+(s.financeBlocked?'Por deuda simulada':'Sin bloqueo financiero')+'</div></div>'+
      '<div class="metric '+(s.debt>0?'red':'green')+'"><div class="label">Deuda simulada</div><div class="value">'+(s.debt>0?money(s.debt):'SIN DEUDA')+'</div><div class="sub">Nunca impacta cuentas reales</div></div>'+
      '<div class="metric brand"><div class="label">Cuota de prueba</div><div class="value">'+money(s.amount)+'</div><div class="sub">Vence día '+s.dueDay+'</div></div>'+
      '<div class="metric"><div class="label">Comprobantes</div><div class="value">'+s.receipts.length+'</div><div class="sub">Solo laboratorio</div></div></div>'+
      '<div class="grid-2 lab-grid">'+
      '<div class="card"><h3>1. Configuración de prueba</h3><form id="labConfig" class="form-grid">'+
      '<label>Email de prueba<input type="email" name="email" value="'+esc(s.testEmail)+'" placeholder="tu-email@correo.com"></label>'+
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
      '<div class="card lab-production-note" style="margin-top:18px"><h3>Producción permanece apagada</h3><p>Después de validar este laboratorio conectaremos el proceso real de vencimientos, emails y bloqueo financiero. Hasta entonces no hay automatizaciones sobre familias reales.</p></div>';

    $('#labConfig').onsubmit=e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      s.testEmail=String(f.get('email')||'').trim();s.date=String(f.get('date')||'');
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
