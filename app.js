import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import Chart from 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/auto/+esm';
import * as XLSX from 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm';
import { createRegistration2027Module } from './registration-2027.js?v=20261022-excel-metrics';
import { createControlPanelModule } from './control-panel.js?v=20261215-nav-groups-1';
import { createIntegrationsModule } from './integrations.js?v=20261215-002';
import { createSeasonPlannerModule } from './season-planner.js?v=20261215-1';
import { createAppearanceModule } from './appearance.js?v=20261215-1';
import { createBillingLabModule } from './billing-lab.js?v=20261215-raquel-3';

const SUPABASE_URL = 'https://vhemodjxrtjahnpplsyp.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wIPCLQsZsHeJW1aNpEOabw_JMxkYzLM';
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const BRAND = '#E1262C';
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const content = $('#content');
const appView = $('#appView');
const loginView = $('#loginView');
const titleEl = $('#sectionTitle');
const eyebrowEl = $('#sectionEyebrow');
const lastUpdatedEl = $('#lastUpdated');
let activeSection = 'dashboard';
let charts = [];
let profile = null;
let webAccess = null;
const restrictedSections=new Set(['dashboard','controlPanel','billingLab','integrations','balances','seasonPlanner','appearance']);
let catalogs = { teams: [], leagues: [], coaches: [] };
let playerFilters = { team:'all', status:'all', injury:'all', debt:'all' };
let playerAdminCache = null;
let adminHourlyInterval = null;
let paymentAdminCache = null;
let paymentFilters = { team:'all', activity:'all', discount:'all', debt:'all' };

const sectionTitles = {
  dashboard:'Dashboard', players:'Jugadores', teams:'Equipos', matches:'Partidos',
  attendance:'Asistencia', citations:'Citaciones', commitment:'Compromiso', users:'Usuarios',
  leagues:'Ligas', news:'Novedades', sponsors:'Sponsors', benefits:'Beneficios',
  controlPanel:'Panel de control', registration2027:'Preinscripción 2027', payments:'Pagos', concepts:'Conceptos', billingLab:'Auditoría Raquel', integrations:'Integraciones', expenses:'Gastos', balances:'Balances', seasonPlanner:'Cambio de temporada', appearance:'Apariencia de la app', files:'Archivos'
};

function friendlyErrorText(message) {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();

  if (
    lower.includes('students_dni_key') ||
    (lower.includes('duplicate key value') && lower.includes('dni'))
  ) {
    return 'Ya existe un jugador registrado con ese DNI. Buscalo en Jugadores y editá su ficha.';
  }

  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'No tenés permisos para realizar esta acción. Volvé a iniciar sesión y probá nuevamente.';
  }

  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'No pudimos comunicarnos con el servidor. Revisá tu conexión e intentá nuevamente.';
  }

  if(lower.includes('eligibility_managed_by_finance')) return 'La habilitación se gestiona por deuda desde Cuenta o Pagos. No se puede cambiar manualmente.';
  if(lower.includes('eligibility_policy_not_active')) return 'La nueva política de habilitación todavía no está activa.';
  if(lower.includes('eligibility_exception_not_allowed')) return 'Solo se puede autorizar excepcionalmente cuando queda una única cuota vencida y ninguna otra deuda vencida.';
  if (lower.includes('not_authorized')) {
    return 'Tu usuario no está autorizado para realizar esta acción.';
  }

  if (lower.includes('student_not_found')) {
    return 'No encontramos ese jugador. Actualizá la pantalla e intentá nuevamente.';
  }

  return text || 'Ocurrió un inconveniente. Intentá nuevamente.';
}

function toast(message, type='success') {
  const el = $('#toast');
  el.textContent = type === 'error' ? friendlyErrorText(message) : message;
  el.className = `toast show ${type}`;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.className='toast', 4200);
}
function money(v){return new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:0}).format(Number(v||0));}
function dateLabel(v){ if(!v) return '-'; const [y,m,d]=String(v).slice(0,10).split('-'); return `${d}/${m}/${y}`; }

function storageRefParts(reference){
  const ref=String(reference||'').trim();
  if(!ref.startsWith('storage://')) return null;
  const rest=ref.slice('storage://'.length);
  const slash=rest.indexOf('/');
  if(slash<=0) return null;
  return {bucket:rest.slice(0,slash),path:rest.slice(slash+1)};
}

async function getPrivateFileUrl(reference){
  const ref=String(reference||'').trim();
  if(!ref) throw new Error('No hay archivo disponible.');
  if(/^https?:\/\//i.test(ref)) return ref;

  const parts=storageRefParts(ref);
  if(!parts) throw new Error('La referencia del archivo no es válida.');

  const {data,error}=await supabase.storage
    .from(parts.bucket)
    .createSignedUrl(parts.path,900);

  if(error || !data?.signedUrl) throw error||new Error('No pudimos abrir el archivo.');
  return data.signedUrl;
}

async function openPaymentProof(file){
  try{
    const url=await getPrivateFileUrl(file?.storage_ref||file?.proof_path);
    const mime=String(file?.mime_type||'');
    const name=String(file?.file_name||'Comprobante');

    if(mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name)){
      openModal('Comprobante',`
        <div class="proof-viewer">
          <img src="${esc(url)}" alt="${esc(name)}">
          <div class="form-actions">
            <a class="btn light" href="${esc(url)}" target="_blank" rel="noopener">Abrir en otra pestaña</a>
          </div>
        </div>
      `);
      return;
    }

    window.open(url,'_blank','noopener');
  }catch(ex){
    console.error('OPEN PAYMENT PROOF ERROR:',ex);
    toast(ex?.message||'No pudimos abrir el comprobante.','error');
  }
}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function loading(text='Cargando información...'){ content.innerHTML=`<div class="loading"><div><div class="spinner"></div>${esc(text)}</div></div>`; }
function destroyCharts(){ charts.forEach(c=>{try{c.destroy()}catch{}}); charts=[]; }
function setUpdated(){ lastUpdatedEl.textContent=`Actualizado ${new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})}`; }
function statusBadge(label, kind='gray'){return `<span class="badge ${kind}">${esc(label)}</span>`;}
function activeStatus(row){
  if(row.is_injured) return statusBadge('LESIONADO','red');
  if(row.is_enabled===false) return statusBadge('NO HABILITADO','red');
  return statusBadge('HABILITADO','green');
}
function openModal(title, html){ $('#modalTitle').textContent=title; $('#modalBody').innerHTML=html; $('#modalBackdrop').classList.remove('hidden'); }
function closeModal(){ $('#modalBackdrop').classList.add('hidden'); $('#modalBody').innerHTML=''; }
const registration2027Module=createRegistration2027Module({supabase,content,$,$$:$$,esc,statusBadge,openPaymentProof,openModal,closeModal,toast});
const controlPanelModule=createControlPanelModule({supabase,content,$,$$:$$,esc,toast});
const integrationsModule=createIntegrationsModule({supabase,content,$,esc,toast});
const seasonPlannerModule=createSeasonPlannerModule({supabase,content,$,$$:$$,esc,toast,XLSX,openModal,closeModal});
const appearanceModule=createAppearanceModule({supabase,content,$,$$:$$,esc,toast});
const billingLabModule=createBillingLabModule({supabase,content,$,esc,toast,money,openModal,closeModal});
async function renderRegistration2027(search='',statusFilter='all'){return registration2027Module.render(search,statusFilter);}
$('#modalClose').onclick=closeModal;
$('#modalBackdrop').addEventListener('click',e=>{ if(e.target.id==='modalBackdrop') closeModal(); });

async function invokeDniLogin(dni,password){
  const res = await fetch(`${SUPABASE_URL}/functions/v1/login-by-dni`,{
    method:'POST', headers:{'Content-Type':'application/json',apikey:SUPABASE_PUBLISHABLE_KEY},
    body:JSON.stringify({dni:dni.replace(/\D/g,''),password,role:'administrativo'})
  });
  const data = await res.json().catch(()=>({}));
  if(!res.ok || !data?.session?.access_token) throw new Error(data?.message||'No pudimos iniciar sesión.');
  const {error}=await supabase.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
  if(error) throw error;
}

async function loadWebAccess(){
  const {data,error}=await supabase.rpc('admin_web_access_context');
  if(error||!data||!['full','operational'].includes(data.level)||data.user_id!==profile?.id){
    webAccess=null;
    $$('#mainNav [data-section]').forEach(b=>b.classList.add('hidden'));
    $$('#mainNav .nav-group').forEach(g=>g.classList.add('hidden'));
    throw new Error('No se pudo verificar el acceso administrativo.');
  }
  webAccess=data;
  $$('#mainNav [data-section]').forEach(b=>b.classList.toggle('hidden',data.level!=='full'&&restrictedSections.has(b.dataset.section)));
  $$('#mainNav .nav-group').forEach(g=>g.classList.toggle('hidden',!g.querySelector('[data-section]:not(.hidden)')));
  return data;
}
async function verifyAdmin(){
  const {data:{session}}=await supabase.auth.getSession();
  if(!session) return false;
  const {data:p,error}=await supabase.from('profiles').select('*').eq('id',session.user.id).single();
  if(error || !p) return false;
  let admin = p.role==='administrativo';
  if(!admin){
    const {data:r}=await supabase.from('profile_roles').select('role,is_enabled').eq('profile_id',p.id).eq('role','administrativo').eq('is_enabled',true).maybeSingle();
    admin=!!r;
  }
  if(!admin) return false;
  profile=p;
  try{await loadWebAccess();return true;}catch(e){profile=null;return false;}
}


async function triggerFinanceWorker(){
  try{
    const {error}=await supabase.functions.invoke('send-finance-emails',{body:{}});
    if(error) console.warn('FINANCE EMAIL WORKER ERROR',error);
  }catch(ex){
    console.warn('FINANCE EMAIL WORKER ERROR',ex);
  }
}

function startHourlyAdminRefresh(){
  if(adminHourlyInterval) return;

  adminHourlyInterval=setInterval(async()=>{
    if(document.hidden) return;
    if(appView.classList.contains('hidden')) return;
    if(!$('#modalBackdrop').classList.contains('hidden')) return;
    // Do not interrupt a person currently typing in a search box.
    if(document.activeElement?.matches('#playerSearch,#paySearch')) return;

    try{
      playerAdminCache=null;
      paymentAdminCache=null;
      await loadCatalogs();
      await triggerFinanceWorker();
      await navigate(activeSection,true);
    }catch(ex){
      console.warn('HOURLY ADMIN REFRESH ERROR',ex);
    }
  },60*60*1000);
}


async function showApp(){
  if(!webAccess) await loadWebAccess();
  if(webAccess.level!=='full')activeSection='players';
  loginView.classList.add('hidden'); appView.classList.remove('hidden');
  const name=[profile?.first_name,profile?.last_name].filter(Boolean).join(' ')||'Administración';
  $('#sidebarUserName').textContent=name; $('#sidebarAvatar').textContent=(profile?.first_name?.[0]||'A').toUpperCase();
  await loadCatalogs();
  void triggerFinanceWorker();
  startHourlyAdminRefresh();
  navigate(activeSection,true);
}

$('#loginForm').addEventListener('submit',async e=>{
  e.preventDefault(); const btn=$('#loginButton'); const err=$('#loginError');
  err.textContent=''; btn.disabled=true; btn.textContent='Ingresando...';
  try{ await invokeDniLogin($('#loginDni').value,$('#loginPassword').value); if(!(await verifyAdmin())) throw new Error('Este usuario no tiene rol Administrativo habilitado.'); await showApp(); }
  catch(ex){ err.textContent=ex.message||'Error de ingreso.'; await supabase.auth.signOut(); }
  finally{ btn.disabled=false; btn.textContent='Ingresar al panel'; }
});
$('#logoutButton').onclick=async()=>{await supabase.auth.signOut(); location.reload();};


async function loadAllStaffUsers(){
  const pageSize=100;
  let offset=0;
  const rows=[];

  while(true){
    const {data,error}=await supabase.rpc('admin_get_staff_users_page',{
      p_search:'',
      p_limit:pageSize,
      p_offset:offset
    });

    if(error){
      console.warn('STAFF USERS RPC ERROR',error);
      break;
    }

    const page=Array.isArray(data)?data:[];
    rows.push(...page);
    offset+=page.length;

    const total=page.length?Number(page[0]?.total_count||rows.length):rows.length;
    if(page.length===0 || page.length<pageSize || rows.length>=total) break;
  }

  const unique=new Map();
  rows.forEach(row=>{
    if(row?.id) unique.set(String(row.id),row);
  });
  return [...unique.values()];
}

async function loadCatalogs(){
  const [teams,leagues,staffUsers] = await Promise.all([
    supabase.from('teams').select('*').eq('is_enabled',true).order('name'),
    supabase.from('leagues').select('*').eq('is_enabled',true).order('name'),
    loadAllStaffUsers()
  ]);

  catalogs.teams=teams.data||[];
  catalogs.leagues=leagues.data||[];
  catalogs.coaches=(staffUsers||[])
    .filter(user=>String(user.role||'').toLowerCase()==='entrenador')
    .sort((a,b)=>{
      const last=String(a.last_name||'').localeCompare(String(b.last_name||''),'es',{sensitivity:'base'});
      if(last!==0) return last;
      return String(a.first_name||'').localeCompare(String(b.first_name||''),'es',{sensitivity:'base'});
    });
}

$('#mainNav').addEventListener('click',e=>{ const b=e.target.closest('[data-section]'); if(b) navigate(b.dataset.section); });
$('#refreshButton').onclick=()=>navigate(activeSection,true);
async function navigate(section,force=false){
  try{
    const access=await loadWebAccess();
    if(!Object.hasOwn(sectionTitles,section))section='players';
    if(access.level!=='full'&&restrictedSections.has(section)){closeModal();section='players';}
  }catch(ex){
    closeModal();destroyCharts();content.innerHTML='<div class="card"><h3>Acceso no verificado</h3><p>Volvé a iniciar sesión o actualizá para verificar tus permisos.</p></div>';return;
  }
  const currentSearch=section===activeSection&&force?($('#'+(section==='players'?'playerSearch':section==='payments'?'paySearch':'noSearch'))?.value||''):'';
  activeSection=section; destroyCharts();
  if(force){ playerAdminCache=null; paymentAdminCache=null; }
  $$('#mainNav [data-section]').forEach(b=>{
    const selected=b.dataset.section===section;
    b.classList.toggle('active',selected);
    if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  $$('#mainNav .nav-group').forEach(group=>{
    const selected=!!group.querySelector('[data-section].active');
    group.classList.toggle('has-active',selected);
    if(selected)group.open=true;
  });
  titleEl.textContent=sectionTitles[section]||section; eyebrowEl.textContent='CATALUÑA · ADMIN WEB'; loading();
  try{
    if(['players','teams','matches','attendance','citations','users','leagues'].includes(section)){
      await loadCatalogs();
    }

    const fn={
      dashboard:renderDashboard,
      players:()=>renderPlayers(currentSearch,force),
      teams:renderTeams,
      matches:renderMatches,
      attendance:renderAttendance,
      citations:renderCitations,
      commitment:renderCommitment,
      users:renderUsers,
      leagues:renderLeagues,
      news:renderNews,
      sponsors:renderSponsors,
      benefits:renderBenefits,
      controlPanel:()=>controlPanelModule.render(),
      registration2027:renderRegistration2027,
      payments:()=>renderPayments(currentSearch,force),
      concepts:renderConcepts,
      billingLab:()=>billingLabModule.render(),
      integrations:()=>integrationsModule.render(),
      seasonPlanner:()=>seasonPlannerModule.render(),
      appearance:()=>appearanceModule.render(),
      expenses:renderExpenses,
      balances:renderBalances,
      files:renderFiles
    }[section];

    await (fn||renderDashboard)();
    setUpdated();
  }catch(ex){ console.error(ex); content.innerHTML=`<div class="card"><h3>No pudimos cargar esta sección</h3><p class="section-note">${esc(ex.message||ex)}</p></div>`; }
}

async function renderDashboard(){
  const {data,error}=await supabase.rpc('admin_web_financial_dashboard',{p_months:12});
  if(error) throw new Error(friendlyErrorText(error.message||'No se pudo consultar el Dashboard.'));
  if(!data||typeof data!=='object'||!data.kpis)throw new Error('Supabase no devolvió los indicadores del Dashboard.');
  const d=data||{}; const k=d.kpis||{};
  content.innerHTML=`
    <div class="hero"><div><h2>Control integral de CATALUÑA</h2><p>Jugadores, cobranzas, gastos y resultado económico en una sola pantalla.</p></div><div class="hero-badge">${new Date().toLocaleDateString('es-AR',{month:'long',year:'numeric'}).toUpperCase()}</div></div>
    <div class="metrics">
      <div class="metric brand"><div class="label">Cobrado este mes</div><div class="value">${money(k.income_month)}</div><div class="sub">Ingresos registrados</div></div>
      <div class="metric red"><div class="label">Gastos este mes</div><div class="value">${money(k.expenses_month)}</div><div class="sub">Egresos registrados</div></div>
      <div class="metric green"><div class="label">Resultado del mes</div><div class="value">${money(k.net_month)}</div><div class="sub">Ingresos - gastos</div></div>
      <div class="metric"><div class="label">Deuda vencida</div><div class="value">${money(k.total_debt)}</div><div class="sub">${Number(k.debtors||0)} jugadores con deuda</div></div>
      <div class="metric"><div class="label">Jugadores activos</div><div class="value">${Number(k.active_players||0)}</div><div class="sub">${Number(k.disabled_players||0)} no habilitados</div></div>
      <div class="metric"><div class="label">Ingreso esperado mensual</div><div class="value">${money(k.expected_monthly)}</div><div class="sub">Según actividades y descuentos</div></div>
      <div class="metric"><div class="label">Promedio ingresos</div><div class="value">${money(k.avg_income_month)}</div><div class="sub">Últimos 12 meses</div></div>
      <div class="metric"><div class="label">Promedio gastos</div><div class="value">${money(k.avg_expenses_month)}</div><div class="sub">Últimos 12 meses</div></div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-head"><div><h3>Ingresos vs. egresos</h3><div class="card-sub">Evolución mensual</div></div></div><div class="chart-wrap"><canvas id="cashFlowChart"></canvas></div></div>
      <div class="card"><div class="card-head"><div><h3>Composición de gastos</h3><div class="card-sub">Por categoría</div></div></div><div class="chart-wrap"><canvas id="expenseChart"></canvas></div></div>
    </div>
    <div class="grid-2" style="margin-top:18px">
      <div class="card"><div class="card-head"><div><h3>Estado de cobranza</h3><div class="card-sub">Indicadores principales</div></div></div>
        <div class="kpi-line"><span>Cuentas al día</span><strong>${Number(k.up_to_date||0)}</strong></div>
        <div class="kpi-line"><span>Jugadores con deuda</span><strong>${Number(k.debtors||0)}</strong></div>
        <div class="kpi-line"><span>Deuda +30 días</span><strong>${money(k.debt_over_30_days)}</strong></div>
        <div class="kpi-line"><span>Pagos a revisar</span><strong>${Number(k.pending_review||0)}</strong></div>
      </div>
      <div class="card"><div class="card-head"><div><h3>Resultado acumulado</h3><div class="card-sub">Últimos 12 meses</div></div></div>
        <div class="kpi-line"><span>Ingresos</span><strong class="money positive">${money(k.income_period)}</strong></div>
        <div class="kpi-line"><span>Gastos</span><strong class="money negative">${money(k.expenses_period)}</strong></div>
        <div class="kpi-line"><span>Resultado</span><strong>${money(k.net_period)}</strong></div>
        <div class="kpi-line"><span>Margen sobre ingresos</span><strong>${Number(k.margin_pct||0).toLocaleString('es-AR',{maximumFractionDigits:1})}%</strong></div>
      </div>
    </div>`;
  const months=Array.isArray(d.monthly)?d.monthly:[];
  try{
  charts.push(new Chart($('#cashFlowChart'),{type:'bar',data:{labels:months.map(x=>x.label),datasets:[{label:'Ingresos',data:months.map(x=>x.income),backgroundColor:'#E1262C'},{label:'Gastos',data:months.map(x=>x.expenses),backgroundColor:'#E1CADB'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'}},scales:{y:{beginAtZero:true}}}}));
  const cats=Array.isArray(d.expense_categories)?d.expense_categories:[];
  charts.push(new Chart($('#expenseChart'),{type:'doughnut',data:{labels:cats.map(x=>x.category),datasets:[{data:cats.map(x=>x.amount),backgroundColor:['#5A3686','#8a6aaa','#b497cc','#E1CADB','#302436','#9b6b83','#c6a7b9']}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'}}}}));
  }catch(error){
    console.warn('DASHBOARD CHART ERROR',error);
    if(activeSection==='dashboard'){
      const warning=document.createElement('p');
      warning.className='section-note';
      warning.textContent='Los indicadores están disponibles; no se pudieron mostrar todos los gráficos. Probá Actualizar.';
      content.appendChild(warning);
    }
  }
}



async function loadAllPlayers(){
  const pageSize=100;
  let offset=0;
  let items=[];
  let payload={};
  let total=0;
  let safety=0;

  while(safety<50){
    safety+=1;

    const {data,error}=await supabase.rpc('admin_get_students_page',{
      p_search:'',
      p_filter:'all',
      p_limit:pageSize,
      p_offset:offset
    });
    if(error) throw error;

    payload=data||payload||{};
    const page=Array.isArray(data?.items)?data.items:[];

    if(page.length===0) break;

    items.push(...page);
    total=Number(data?.total_count||data?.filtered_count||total||items.length);
    offset+=page.length;

    const uniqueCount=new Set(items.map(row=>String(row.id))).size;
    if(total>0 && uniqueCount>=total) break;
  }

  const unique=new Map();
  items.forEach(row=>{
    if(row?.id) unique.set(String(row.id),row);
  });

  return {
    items:[...unique.values()],
    payload:{...payload,total_count:Number(payload?.total_count||total||unique.size)}
  };
}

async function loadPlayerTeamMap(players){
  const ids=(players||[]).map(r=>r.id).filter(Boolean);
  const map=new Map();
  if(!ids.length) return map;

  const teamById=new Map((catalogs.teams||[]).map(team=>[String(team.id),team]));

  for(let i=0;i<ids.length;i+=75){
    const batch=ids.slice(i,i+75);
    const {data,error}=await supabase
      .from('team_students')
      .select('student_id,team_id,status')
      .in('student_id',batch)
      .eq('status','activo');

    if(error){
      console.warn('PLAYER TEAM MAP ERROR',error);
      continue;
    }

    (data||[]).forEach(link=>{
      const studentId=String(link.student_id||'');
      if(!studentId) return;
      if(!map.has(studentId)) map.set(studentId,[]);
      const team=teamById.get(String(link.team_id||''));
      map.get(studentId).push({
        id:String(link.team_id||''),
        name:team?.name||String(link.team_id||'')
      });
    });
  }

  return map;
}

async function loadPlayerDebtMap(players){
  const map=new Map();
  const rows=Array.isArray(players)?players:[];
  if(!rows.length) return map;

  const {data,error}=await supabase.rpc('admin_finance_get_accounts_summary',{});
  if(error) throw error;

  const accounts=new Map(
    (Array.isArray(data)?data:[]).map(item=>[String(item.student_id),item])
  );

  rows.forEach(row=>{
    const account=accounts.get(String(row.id));
    if(!account){
      map.set(String(row.id),null);
      return;
    }
    map.set(
      String(row.id),
      account.billing_configured===true ? Number(account.debt||0) : null
    );
  });

  return map;
}

async function getPlayerAdminData(force=false){
  if(playerAdminCache && !force) return playerAdminCache;

  const {items,payload}=await loadAllPlayers();
  const [teamMap,debtMap]=await Promise.all([
    loadPlayerTeamMap(items),
    loadPlayerDebtMap(items)
  ]);

  playerAdminCache={items,payload,teamMap,debtMap};
  return playerAdminCache;
}

function playerFiltersActiveCount(){
  return Object.values(playerFilters).filter(v=>v!=='all').length;
}

function playerFilterSummary(){
  const parts=[];
  if(playerFilters.team!=='all'){
    if(playerFilters.team==='none') parts.push('Sin equipo');
    else parts.push((catalogs.teams||[]).find(t=>String(t.id)===String(playerFilters.team))?.name||'Equipo');
  }
  if(playerFilters.status==='enabled') parts.push('Habilitados');
  if(playerFilters.status==='disabled') parts.push('No habilitados');
  if(playerFilters.injury==='injured') parts.push('Lesionados');
  if(playerFilters.injury==='healthy') parts.push('Sin lesión');
  if(playerFilters.debt==='with_debt') parts.push('Con deuda');
  if(playerFilters.debt==='no_debt') parts.push('Sin deuda');
  if(playerFilters.debt==='unconfigured') parts.push('Sin configurar');
  return parts.length?parts.join(' · '):'Todos';
}

function exportPlayersExcel(players,teamMap,debtMap){
  const rows=(players||[]).map(row=>({
    'Apellido':row.last_name||'',
    'Nombre':row.first_name||'',
    'DNI':row.dni||'',
    'Fecha de nacimiento':dateLabel(row.birth_date),
    'Género':row.gender||'',
    'Equipo/s':(teamMap.get(String(row.id))||[]).map(t=>t.name).join(', ')||'Sin equipo',
    'Habilitación':row.is_enabled===false?'NO HABILITADO':'HABILITADO',
    'Lesionado':row.is_injured?'SÍ':'NO',
    'Deuda':debtMap.get(String(row.id))==null?'':Number(debtMap.get(String(row.id))||0)
  }));

  const sheet=XLSX.utils.json_to_sheet(rows);
  sheet['!cols']=[
    {wch:22},{wch:22},{wch:14},{wch:20},{wch:14},{wch:38},{wch:18},{wch:12},{wch:16}
  ];
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,sheet,'Jugadores');
  const stamp=new Date().toISOString().slice(0,10);
  XLSX.writeFile(book,'Jugadores_Cataluna_'+stamp+'.xlsx');
}

function openPlayerFilters(search){
  const teams=(catalogs.teams||[]).slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'es',{sensitivity:'base'}));

  openModal('Filtrar jugadores',`
    <form id="playerFiltersForm" class="form-grid">
      <label class="span-2">Equipo
        <select name="team">
          <option value="all" ${playerFilters.team==='all'?'selected':''}>Todos los equipos</option>
          <option value="none" ${playerFilters.team==='none'?'selected':''}>Sin equipo</option>
          ${teams.map(t=>`<option value="${t.id}" ${String(playerFilters.team)===String(t.id)?'selected':''}>${esc(t.name)}</option>`).join('')}
        </select>
      </label>

      <label>Estado
        <select name="status">
          <option value="all" ${playerFilters.status==='all'?'selected':''}>Todos</option>
          <option value="enabled" ${playerFilters.status==='enabled'?'selected':''}>Habilitados</option>
          <option value="disabled" ${playerFilters.status==='disabled'?'selected':''}>No habilitados</option>
        </select>
      </label>

      <label>Lesión
        <select name="injury">
          <option value="all" ${playerFilters.injury==='all'?'selected':''}>Todos</option>
          <option value="injured" ${playerFilters.injury==='injured'?'selected':''}>Lesionados</option>
          <option value="healthy" ${playerFilters.injury==='healthy'?'selected':''}>Sin lesión</option>
        </select>
      </label>

      <label class="span-2">Deuda
        <select name="debt">
          <option value="all" ${playerFilters.debt==='all'?'selected':''}>Todos</option>
          <option value="with_debt" ${playerFilters.debt==='with_debt'?'selected':''}>Con deuda</option>
          <option value="no_debt" ${playerFilters.debt==='no_debt'?'selected':''}>Sin deuda</option>
          <option value="unconfigured" ${playerFilters.debt==='unconfigured'?'selected':''}>Sin configurar</option>
        </select>
      </label>

      <div class="form-actions span-2">
        <button type="button" class="btn light" id="clearPlayerFilters">Limpiar filtros</button>
        <button type="button" class="btn light" id="cancelPlayerFilters">Cancelar</button>
        <button class="btn primary" type="submit">Aplicar filtros</button>
      </div>
    </form>
  `);

  $('#cancelPlayerFilters').onclick=closeModal;
  $('#clearPlayerFilters').onclick=async()=>{
    playerFilters={team:'all',status:'all',injury:'all',debt:'all'};
    closeModal();
    await renderPlayers(search);
  };

  $('#playerFiltersForm').onsubmit=async e=>{
    e.preventDefault();
    const fd=new FormData(e.currentTarget);
    playerFilters={
      team:String(fd.get('team')||'all'),
      status:String(fd.get('status')||'all'),
      injury:String(fd.get('injury')||'all'),
      debt:String(fd.get('debt')||'all')
    };
    closeModal();
    await renderPlayers(search);
  };
}

async function openPlayerGuardians(row,teamMap){
  const playerName=[row.last_name,row.first_name].filter(Boolean).join(' ');
  const teams=(teamMap.get(String(row.id))||[]).map(t=>t.name);

  openModal('Adultos responsables',`
    <div class="card" style="box-shadow:none;margin-bottom:14px">
      <strong>${esc(playerName)}</strong>
      <div class="card-sub">DNI ${esc(row.dni||'-')} · ${esc(teams.join(', ')||'Sin equipo')}</div>
    </div>
    <div class="loading"><div><div class="spinner"></div>Cargando adultos responsables...</div></div>
  `);

  let result=await supabase.rpc('admin_get_student_guardians',{p_student_id:row.id});
  if(result.error){
    result=await supabase.rpc('coach_get_student_guardians',{p_student_id:row.id});
  }

  const body=$('#modalBody');
  if(!body) return;

  if(result.error){
    body.innerHTML='<div class="empty">No pudimos cargar los adultos responsables asociados.</div>';
    return;
  }

  const guardians=Array.isArray(result.data)?result.data:[];
  if(!guardians.length){
    body.innerHTML=`
      <div class="card" style="box-shadow:none;margin-bottom:14px">
        <strong>${esc(playerName)}</strong>
        <div class="card-sub">DNI ${esc(row.dni||'-')} · ${esc(teams.join(', ')||'Sin equipo')}</div>
      </div>
      <div class="empty">Este jugador todavía no tiene adultos responsables vinculados.</div>
    `;
    return;
  }

  body.innerHTML=`
    <div class="card" style="box-shadow:none;margin-bottom:14px">
      <strong>${esc(playerName)}</strong>
      <div class="card-sub">DNI ${esc(row.dni||'-')} · ${esc(teams.join(', ')||'Sin equipo')}</div>
    </div>
    <div style="display:grid;gap:12px">
      ${guardians.map(g=>`
        <div class="card" style="box-shadow:none">
          <strong>${esc([g.last_name,g.first_name].filter(Boolean).join(' ')||'Adulto responsable')}</strong>
          <div class="card-sub" style="margin-top:5px">${esc(g.relationship||'Vínculo sin cargar')}</div>
          ${g.dni?`<div style="margin-top:10px"><strong>DNI:</strong> ${esc(g.dni)}</div>`:''}
          ${g.phone?`<div style="margin-top:6px"><strong>Teléfono:</strong> <a href="tel:${esc(String(g.phone).replace(/[^0-9+]/g,''))}">${esc(g.phone)}</a></div>`:'<div style="margin-top:6px"><strong>Teléfono:</strong> Sin teléfono</div>'}
          ${g.email?`<div style="margin-top:6px"><strong>Email:</strong> <a href="mailto:${esc(g.email)}">${esc(g.email)}</a></div>`:''}
        </div>
      `).join('')}
    </div>
  `;
}

async function renderPlayers(search='',force=false){
  const {items:allRows,payload,teamMap,debtMap}=await getPlayerAdminData(force);

  const sorted=[...allRows].sort((a,b)=>{
    const last=String(a.last_name||'').localeCompare(String(b.last_name||''),'es',{sensitivity:'base'});
    if(last!==0) return last;
    return String(a.first_name||'').localeCompare(String(b.first_name||''),'es',{sensitivity:'base'});
  });

  const filterCount=playerFiltersActiveCount();

  content.innerHTML=`
    <div class="toolbar">
      <input id="playerSearch" class="grow" placeholder="Buscar por DNI, apellido, nombre o equipo" value="${esc(search)}">
      <button class="btn light" id="openPlayerFilters">⚙ Filtrar${filterCount? ` (${filterCount})`:''}</button>
      <button class="btn light" id="exportPlayers">📊 EXPORTAR EXCEL</button>
      <button class="btn primary" id="newPlayer">+ Nuevo jugador</button>
    </div>
    <div id="playerSearchResults"></div>
  `;
  const searchInput=$('#playerSearch');
  const resultsEl=$('#playerSearchResults');

  function updateResults(search){
  const q=String(search||'').trim().toLowerCase();
  const disabledCount=sorted.filter(r=>r.is_enabled===false).length;
  const noTeamCount=sorted.filter(r=>(teamMap.get(String(r.id))||[]).length===0).length;

  const rows=sorted.filter(r=>{
    const teams=teamMap.get(String(r.id))||[];
    const debt=debtMap.get(String(r.id));

    if(playerFilters.team==='none' && teams.length>0) return false;
    if(playerFilters.team!=='all' && playerFilters.team!=='none' && !teams.some(t=>String(t.id)===String(playerFilters.team))) return false;

    if(playerFilters.status==='enabled' && r.is_enabled===false) return false;
    if(playerFilters.status==='disabled' && r.is_enabled!==false) return false;

    if(playerFilters.injury==='injured' && !r.is_injured) return false;
    if(playerFilters.injury==='healthy' && r.is_injured) return false;

    if(playerFilters.debt==='with_debt' && (debt==null || !(Number(debt)>0))) return false;
    if(playerFilters.debt==='no_debt' && (debt==null || Number(debt)>0)) return false;
    if(playerFilters.debt==='unconfigured' && debt!=null) return false;

    if(!q) return true;
    const haystack=[
      r.last_name,r.first_name,r.dni,r.gender,dateLabel(r.birth_date),...teams.map(t=>t.name)
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q);
  });


  resultsEl.innerHTML=`

    <div class="metrics">
      <div class="metric player-metric" data-filter="all" style="cursor:pointer"><div class="label">Total</div><div class="value">${Number(payload?.total_count||sorted.length)}</div><div class="sub">Todos los jugadores</div></div>
      <div class="metric player-metric" data-filter="sin_equipo" style="cursor:pointer"><div class="label">Sin equipo</div><div class="value">${noTeamCount}</div><div class="sub">Sin equipo asignado</div></div>
      <div class="metric red player-metric" data-filter="disabled" style="cursor:pointer"><div class="label">No habilitados</div><div class="value">${disabledCount}</div><div class="sub">No habilitados para jugar</div></div>
    </div>

    <div style="margin:0 0 12px;color:#666;font-weight:700">Mostrando ${rows.length} · Filtro: ${esc(playerFilterSummary())}</div>

    <div class="table-wrap"><table class="data-table player-compact-table">
      <thead><tr><th>Jugador</th><th>DNI</th><th>Equipo/s</th><th>Nacimiento</th><th>Estado</th><th>Deuda</th><th>Acciones</th></tr></thead>
      <tbody>
        ${rows.length?rows.map(r=>{
          const teams=teamMap.get(String(r.id))||[];
          const debt=debtMap.get(String(r.id));
          const debtHtml=debt==null
            ? '<span style="color:#888;font-weight:800">-</span>'
            : Number(debt)>0
              ? `<span class="money negative">${money(debt)}</span>`
              : '<span class="money positive">SIN DEUDA</span>';

          return `<tr class="player-row" data-id="${r.id}" style="cursor:pointer">
            <td class="name-cell"><span style="text-decoration:underline;text-decoration-color:#ddd;text-underline-offset:3px">${esc(r.last_name)} ${esc(r.first_name)}</span></td>
            <td>${esc(r.dni)}</td>
            <td>${esc(teams.map(t=>t.name).join(', ')||'Sin equipo')}</td>
            <td>${dateLabel(r.birth_date)}</td>
            <td>${activeStatus(r)}</td>
            <td>${debtHtml}</td>
            <td><div class="actions">
              <button class="btn light small edit-player" data-id="${r.id}">Editar</button>
              <button class="btn light small account-player" data-id="${r.id}">Cuenta</button>
            </div></td>
          </tr>`;
        }).join(''):'<tr><td colspan="7"><div class="empty">No hay jugadores que coincidan con los filtros.</div></td></tr>'}
      </tbody>
    </table></div>
  `;
  $$('.player-metric').forEach(card=>card.onclick=async()=>{
    const type=card.dataset.filter||'all';
    if(type==='all') playerFilters={team:'all',status:'all',injury:'all',debt:'all'};
    if(type==='sin_equipo') playerFilters={...playerFilters,team:'none'};
    if(type==='disabled') playerFilters={...playerFilters,status:'disabled'};
    await renderPlayers($('#playerSearch').value.trim());
  });

  $$('.player-row').forEach(tr=>tr.onclick=()=>openPlayerGuardians(rows.find(r=>String(r.id)===String(tr.dataset.id)),teamMap));
  $$('.edit-player').forEach(b=>b.onclick=e=>{
    e.stopPropagation();
    editPlayer(rows.find(r=>String(r.id)===String(b.dataset.id)));
  });
  $$('.account-player').forEach(b=>b.onclick=e=>{
    e.stopPropagation();
    openPlayerAccount(rows.find(r=>String(r.id)===String(b.dataset.id)));
  });
  }

  searchInput.addEventListener('input',()=>updateResults(searchInput.value));
  $('#openPlayerFilters').onclick=()=>openPlayerFilters($('#playerSearch').value.trim());
  $('#exportPlayers').onclick=()=>exportPlayersExcel(sorted,teamMap,debtMap);
  $('#newPlayer').onclick=()=>editPlayer();

  updateResults(searchInput.value);
}

async function editPlayer(row=null){
  const memberships=row
    ? await supabase.from('team_students').select('team_id').eq('student_id',row.id).eq('status','activo')
    : {data:[]};

  const selected=new Set((memberships.data||[]).map(x=>x.team_id));

  let financePolicyActive=false;
  let financePolicyKnown=!row;
  if(row){
    const eligibility=await supabase.rpc('admin_finance_get_eligibility',{p_student_id:row.id});
    financePolicyKnown=!eligibility.error;
    financePolicyActive=eligibility.data?.policy_active===true;
  }
  openModal(row?'Editar jugador':'Nuevo jugador',`<form id="playerForm" class="form-grid">
    <label>Nombre<input name="first_name" required value="${esc(row?.first_name||'')}"></label>
    <label>Apellido<input name="last_name" required value="${esc(row?.last_name||'')}"></label>
    <label>DNI<input name="dni" required inputmode="numeric" autocomplete="off" value="${esc(row?.dni||'')}"></label>
    <label>Fecha de nacimiento<input type="date" name="birth_date" required value="${esc(row?.birth_date||'')}"></label>
    <label>Género<select name="gender">
      <option value="femenino" ${row?.gender==='femenino'?'selected':''}>Femenino</option>
      <option value="masculino" ${row?.gender==='masculino'?'selected':''}>Masculino</option>
      <option value="otro" ${row?.gender==='otro'?'selected':''}>Otro</option>
    </select></label>
    <label>Estado<select name="is_enabled" ${(!row||financePolicyActive||!financePolicyKnown)?'disabled':''}>
      <option value="true" ${row?.is_enabled!==false?'selected':''}>Habilitado</option>
      <option value="false" ${row?.is_enabled===false?'selected':''}>No habilitado</option>
    </select></label>
    <label class="span-2">Equipos<select name="teams" multiple size="${Math.min(6,Math.max(3,catalogs.teams.length))}">
      ${catalogs.teams.map(t=>`<option value="${t.id}" ${selected.has(t.id)?'selected':''}>${esc(t.name)}</option>`).join('')}
    </select></label>
    <label class="check-row span-2"><input type="checkbox" name="is_injured" ${row?.is_injured?'checked':''}> Marcar como lesionado</label>
    <div class="form-actions span-2">
      <button type="button" class="btn light" id="cancelModal">Cancelar</button>
      <button class="btn primary" type="submit">Guardar jugador</button>
    </div>
  </form>`);

  $('#cancelModal').onclick=closeModal;

  $('#playerForm').onsubmit=async e=>{
    e.preventDefault();

    const form=e.currentTarget;
    const submitButton=form.querySelector('button[type="submit"]');
    const fd=new FormData(form);
    const dni=String(fd.get('dni')||'').replace(/\D/g,'');

    if(!dni){
      toast('Ingresá un DNI válido.','error');
      form.dni.focus();
      return;
    }

    const payload={
      first_name:String(fd.get('first_name')||'').trim(),
      last_name:String(fd.get('last_name')||'').trim(),
      dni,
      birth_date:fd.get('birth_date'),
      gender:fd.get('gender'),
      ...(!row?{is_enabled:true}:(!financePolicyActive&&financePolicyKnown)?{is_enabled:fd.get('is_enabled')==='true'}:{}),
      is_injured:form.is_injured.checked,
      status:'activo'
    };

    submitButton.disabled=true;
    const originalLabel=submitButton.textContent;
    submitButton.textContent='Guardando...';

    try{
      const {data:existing,error:lookupError}=await supabase
        .from('students')
        .select('id,first_name,last_name,dni')
        .eq('dni',dni)
        .maybeSingle();

      if(lookupError) throw lookupError;

      if(existing && existing.id!==row?.id){
        const existingName=[existing.first_name,existing.last_name].filter(Boolean).join(' ');
        toast(
          `El DNI ${dni} ya está registrado${existingName? ` para ${existingName}` : ''}. Buscá ese jugador y editá su ficha.`,
          'error'
        );
        form.dni.focus();
        form.dni.select();
        return;
      }

      let id=row?.id;

      if(row){
        const {error}=await supabase.from('students').update(payload).eq('id',id);
        if(error) throw error;
      } else {
        const {data,error}=await supabase
          .from('students')
          .insert({...payload,created_by:profile.id,created_by_role:'administrativo'})
          .select('id')
          .single();

        if(error) throw error;
        id=data.id;
      }

      const teamIds=[...form.teams.selectedOptions].map(o=>o.value);
      const {error:teamErr}=await supabase.rpc('admin_set_student_teams',{
        p_student_id:id,
        p_team_ids:teamIds
      });

      if(teamErr) throw teamErr;

      closeModal();
      toast(row?'Jugador actualizado correctamente':'Jugador creado correctamente');
      playerAdminCache=null;
      await renderPlayers('',true);
    }catch(ex){
      console.error('SAVE PLAYER ERROR:',ex);
      toast(ex?.message||'No pudimos guardar el jugador.','error');
    }finally{
      if(submitButton?.isConnected){
        submitButton.disabled=false;
        submitButton.textContent=originalLabel;
      }
    }
  };
}

async function eligibilityCard(row){
  const {data,error}=await supabase.rpc('admin_finance_get_eligibility',{p_student_id:row.id});
  if(error)return '<div class="card"><h3>Habilitación financiera</h3><p>No se pudo verificar el estado desde el servidor: '+esc(error.message||'Error')+'</p></div>';
  const e=data||{}, months=Number(e.overdue_months||0);
  const active=e.policy_active===true, allowed=active&&e.can_admin_enable===true;
  const status=e.enabled?'HABILITADO':'NO HABILITADO';
  const message=!active?'Política nueva en preparación. Los estados actuales permanecen sin cambios.':months>=2?'No se permite habilitar con dos o más cuotas vencidas.':allowed?'El administrador puede autorizar la habilitación sin cancelar esta última cuota.':e.enabled?'Estado habilitado; la deuda, si existe, continúa pendiente.':'La rehabilitación automática requiere cancelar la deuda vencida.';
  return '<div class="card" style="margin:12px 0"><h3>Habilitación financiera</h3><div class="kpi-line"><span>Estado</span><strong>'+status+'</strong></div><div class="kpi-line"><span>Cuotas vencidas impagas</span><strong>'+months+'</strong></div><div class="kpi-line"><span>Deuda vencida</span><strong>'+money(e.overdue_total)+'</strong></div><p>'+esc(message)+'</p><button class="btn primary" id="financeEnableException" '+(allowed?'':'disabled')+'>HABILITAR EXCEPCIONALMENTE</button></div>';
}
function bindEligibilityButton(row,reopen){
  const b=$('#financeEnableException');
  if(!b||b.disabled)return;
  b.onclick=async()=>{
    if(!confirm('¿Habilitar a este jugador manteniendo una cuota vencida? La deuda no se elimina.'))return;
    b.disabled=true;
    try{
      const {data,error}=await supabase.rpc('admin_finance_enable_one_month',{p_student_id:row.id});
      if(error)throw error;
      if(data?.enabled!==true)throw new Error('El servidor no confirmó la habilitación.');
      toast('Habilitación excepcional registrada');
      playerAdminCache=null;paymentAdminCache=null;
      await reopen(row);
    }catch(ex){toast(ex?.message||'No se pudo habilitar.','error');if(b.isConnected)b.disabled=false;}
  };
}

async function openPlayerAccount(row){
  try{
    const [accountRes,settingsRes]=await Promise.all([
      supabase.rpc('admin_finance_get_account',{p_student_id:row.id}),
      supabase.rpc('admin_finance_get_settings',{})
    ]);

    if(accountRes.error) throw accountRes.error;
    if(settingsRes.error) throw settingsRes.error;

    const data=accountRes.data||{};
    const settings=settingsRes.data||{};
    const activities=settings.activities||[];
    const discounts=settings.discounts||[];
    const eligibilityHtml=await eligibilityCard(row);

    openModal(`Cuenta · ${row.first_name} ${row.last_name}`,`
      <div class="metrics account-metrics">
        <div class="metric ${!data?.activity_id?'brand':Number(data?.debt||0)>0?'red':'green'}">
          <div class="label">Estado de cuenta</div>
          <div class="value">${!data?.activity_id?'SIN CONFIGURAR':Number(data?.debt||0)>0?money(data.debt):'SIN DEUDA'}</div>
          <div class="sub">${!data?.activity_id?'Falta asignar actividad':'Deuda vencida a la fecha'}</div>
        </div>
        <div class="metric brand">
          <div class="label">Cuota mensual</div>
          <div class="value">${money(data?.monthly_final)}</div>
          <div class="sub">Según actividad y descuento</div>
        </div>
        <div class="metric">
          <div class="label">Pagos a revisar</div>
          <div class="value">${Number(data?.pending_review_count||0)}</div>
          <div class="sub">Informados por adultos responsables</div>
        </div>
      </div>

      ${eligibilityHtml}
      <div class="card account-config-card">
        <div class="card-head">
          <div>
            <h3>Actividad y descuento</h3>
            <div class="card-sub">Configuración económica de este jugador</div>
          </div>
        </div>

        <form id="billingProfileForm" class="form-grid">
          <label>Actividad
            <select name="activity" required>
              <option value="">Seleccionar actividad</option>
              ${activities.map(a=>`<option value="${a.id}" ${data?.activity_id===a.id?'selected':''}>${esc(a.name)} · ${money(a.amount)} · vence día ${a.billing_day}</option>`).join('')}
            </select>
          </label>

          <label>Descuento
            <select name="discount">
              <option value="" ${!data?.discount_id?'selected':''}>SIN DESCUENTO · 0%</option>
              ${discounts.map(d=>`<option value="${d.id}" ${data?.discount_id===d.id?'selected':''}>${esc(d.name)} · ${Number(d.percentage||0)}%</option>`).join('')}
            </select>
          </label>

          <div class="summary-box span-2">
            <div class="kpi-line"><span>Valor bruto actual</span><strong>${money(data?.monthly_base)}</strong></div>
            <div class="kpi-line"><span>Descuento aplicado</span><strong>${Number(data?.discount_percentage||0)}%</strong></div>
            <div class="kpi-line"><span>Cuota resultante</span><strong class="money positive">${money(data?.monthly_final)}</strong></div>
          </div>

          <div class="form-actions span-2">
            <button class="btn primary" type="submit">Guardar actividad y descuento</button>
          </div>
        </form>
      </div>

      <div class="account-actions">
        <button class="btn primary" id="accountLoadPayment">Cargar pago</button>
        <button class="btn light" id="accountReviewPayments">
          Revisar pagos ${Number(data?.pending_review_count||0)>0?`(${Number(data.pending_review_count)})`:''}
        </button>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Movimientos</h3>
            <div class="card-sub">Historial de pagos registrados</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Concepto</th><th>Fecha</th><th>Forma</th><th>Importe</th><th>Comprobante</th></tr>
            </thead>
            <tbody>
              ${(data?.movements||[]).map(m=>`<tr>
                <td class="name-cell">${esc(m.concept)}</td>
                <td>${dateLabel(m.paid_at)}</td>
                <td>${esc(m.payment_method)}</td>
                <td class="money positive">${money(m.amount)}</td>
                <td>${m.receipt_number?esc(m.receipt_number):'-'}</td>
              </tr>`).join('')||'<tr><td colspan="5" class="empty">Sin movimientos</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `);

    $('#billingProfileForm').onsubmit=async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      const btn=form.querySelector('button[type="submit"]');
      const fd=new FormData(form);
      const activityId=String(fd.get('activity')||'');
      const discountId=String(fd.get('discount')||'');

      if(!activityId){
        toast('Seleccioná una actividad para el jugador.','error');
        return;
      }

      btn.disabled=true;
      const old=btn.textContent;
      btn.textContent='Guardando...';

      try{
        const {error}=await supabase.rpc('admin_finance_set_student_profile',{
          p_student_id:row.id,
          p_activity_id:activityId,
          p_discount_id:discountId||null
        });
        if(error) throw error;

        toast('Actividad y descuento actualizados');
        paymentAdminCache=null;
        playerAdminCache=null;
        await openPlayerAccount(row);
      }catch(ex){
        console.error('SAVE BILLING PROFILE ERROR:',ex);
        toast(ex?.message||'No pudimos guardar la actividad y el descuento.','error');
      }finally{
        if(btn?.isConnected){
          btn.disabled=false;
          btn.textContent=old;
        }
      }
    };

    bindEligibilityButton(row,openPlayerAccount);
    $('#accountLoadPayment').onclick=()=>openPaymentEntry(row);
    $('#accountReviewPayments').onclick=()=>openPaymentReview(row);

  }catch(ex){
    console.error('OPEN PLAYER ACCOUNT ERROR:',ex);
    toast(ex?.message||'No se pudo cargar la cuenta.','error');
  }
}


async function renderTeams(){
  const {data,error}=await supabase.from('teams').select('*').order('name');
  if(error) throw error;
  const teams=data||[];

  content.innerHTML=`
    <div class="toolbar"><button class="btn primary" id="newTeam">+ Nuevo equipo</button></div>
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>Equipo</th><th>Categoría</th><th>Tira</th><th>Temporada</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>
        ${teams.map(t=>`<tr>
          <td class="name-cell">${esc(t.name)}</td>
          <td>${esc(t.category)}</td>
          <td>${esc(t.tira)}</td>
          <td>${t.season}</td>
          <td>${t.is_enabled?statusBadge('ACTIVO','green'):statusBadge('INACTIVO','gray')}</td>
          <td><button class="btn light small edit-team" data-id="${t.id}">Editar</button></td>
        </tr>`).join('')}
      </tbody>
    </table></div>
  `;

  $('#newTeam').onclick=()=>editTeam();
  $$('.edit-team').forEach(b=>b.onclick=()=>editTeam(teams.find(x=>x.id===b.dataset.id)));
}

async function editTeam(row=null){
  let currentCoach='',currentLeague='';

  if(row){
    const [coachRows,leagueRows]=await Promise.all([
      supabase
        .from('team_coaches')
        .select('coach_id,is_main_coach,created_at')
        .eq('team_id',row.id)
        .order('is_main_coach',{ascending:false})
        .order('created_at',{ascending:true})
        .limit(10),
      supabase
        .from('team_leagues')
        .select('league_id,created_at')
        .eq('team_id',row.id)
        .order('created_at',{ascending:true})
        .limit(1)
    ]);

    currentCoach=Array.isArray(coachRows.data)&&coachRows.data.length
      ? String(coachRows.data[0].coach_id||'')
      : '';
    currentLeague=Array.isArray(leagueRows.data)&&leagueRows.data.length
      ? String(leagueRows.data[0].league_id||'')
      : '';
  }

  let coachOptions=[...(catalogs.coaches||[])];

  // Mismo criterio de respaldo que la app: el RPC de staff también informa
  // los equipos asociados al entrenador en team_names.
  if(row && !currentCoach){
    const normalize=value=>String(value||'')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g,'')
      .trim()
      .toLowerCase();

    const teamName=normalize(row.name);
    const assignedByTeamName=coachOptions.find(coach=>
      String(coach.team_names||'')
        .split(',')
        .map(name=>normalize(name))
        .filter(Boolean)
        .includes(teamName)
    );

    if(assignedByTeamName) currentCoach=String(assignedByTeamName.id);
  }

  // Último respaldo para instalaciones antiguas que guardaban coach_name en teams.
  if(row && !currentCoach && row.coach_name){
    const normalize=value=>String(value||'')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g,'')
      .replace(/\s+/g,' ')
      .trim()
      .toLowerCase();

    const expected=normalize(row.coach_name);
    const assignedByName=coachOptions.find(coach=>{
      const firstLast=normalize([coach.first_name,coach.last_name].filter(Boolean).join(' '));
      const lastFirst=normalize([coach.last_name,coach.first_name].filter(Boolean).join(' '));
      return expected===firstLast || expected===lastFirst;
    });

    if(assignedByName) currentCoach=String(assignedByName.id);
  }

  if(currentCoach && !coachOptions.some(coach=>String(coach.id)===String(currentCoach))){
    const {data:assignedCoach}=await supabase
      .from('profiles')
      .select('id,first_name,last_name,role,is_enabled,is_active')
      .eq('id',currentCoach)
      .maybeSingle();
    if(assignedCoach) coachOptions.push(assignedCoach);
  }

  coachOptions.sort((a,b)=>{
    const last=String(a.last_name||'').localeCompare(String(b.last_name||''),'es',{sensitivity:'base'});
    if(last!==0) return last;
    return String(a.first_name||'').localeCompare(String(b.first_name||''),'es',{sensitivity:'base'});
  });

  const tiraValue=String(row?.tira||'UNICA').toUpperCase();
  const tiras=['ROJA','AMARILLA','AZUL','UNICA'];

  openModal(row?'Editar equipo':'Nuevo equipo',`
    <form id="teamForm" class="form-grid">
      <label>Nombre<input name="name" required value="${esc(row?.name||'')}"></label>
      <label>Categoría<input name="category" value="${esc(row?.category||'')}"></label>

      <label>Tira
        <select name="tira">
          ${tiras.map(t=>`<option value="${t}" ${tiraValue===t?'selected':''}>${t}</option>`).join('')}
        </select>
      </label>

      <label>Temporada<input name="season" type="number" value="${row?.season||new Date().getFullYear()}"></label>

      <label>Entrenador
        <select name="coach">
          <option value="">Sin asignar</option>
          ${coachOptions.map(coach=>`
            <option value="${coach.id}" ${String(currentCoach)===String(coach.id)?'selected':''}>
              ${esc([coach.last_name,coach.first_name].filter(Boolean).join(' '))}
            </option>
          `).join('')}
        </select>
      </label>

      <label>Liga
        <select name="league">
          <option value="">Sin asignar</option>
          ${catalogs.leagues.map(l=>`<option value="${l.id}" ${String(currentLeague)===String(l.id)?'selected':''}>${esc(l.name)}</option>`).join('')}
        </select>
      </label>

      <label>Estado
        <select name="enabled">
          <option value="true" ${row?.is_enabled!==false?'selected':''}>Activo</option>
          <option value="false" ${row?.is_enabled===false?'selected':''}>Inactivo</option>
        </select>
      </label>

      <div class="form-actions span-2">
        <button type="button" id="cancelModal" class="btn light">Cancelar</button>
        <button class="btn primary">Guardar</button>
      </div>
    </form>
  `);

  $('#cancelModal').onclick=closeModal;

  $('#teamForm').onsubmit=async e=>{
    e.preventDefault();
    const fd=new FormData(e.target);
    const payload={
      name:String(fd.get('name')||'').trim(),
      category:String(fd.get('category')||'').trim(),
      tira:String(fd.get('tira')||'UNICA'),
      season:Number(fd.get('season')),
      condition:'mixta',
      is_enabled:fd.get('enabled')==='true'
    };

    let id=row?.id;
    if(row){
      const {error}=await supabase.from('teams').update(payload).eq('id',id);
      if(error){toast(error.message,'error');return;}
    }else{
      const {data,error}=await supabase.from('teams').insert(payload).select('id').single();
      if(error){toast(error.message,'error');return;}
      id=data.id;
    }

    const coach=fd.get('coach')||null;
    const league=fd.get('league')||null;

    let r=await supabase.rpc('admin_set_team_single_coach',{p_team_id:id,p_coach_id:coach||null});
    if(r.error){toast(r.error.message,'error');return;}

    r=await supabase.rpc('admin_set_team_single_league',{p_team_id:id,p_league_id:league||null});
    if(r.error){toast(r.error.message,'error');return;}

    closeModal();
    toast('Equipo guardado');
    playerAdminCache=null;
    await loadCatalogs();
    renderTeams();
  };
}

async function renderLeagues(){
  const {data,error}=await supabase.from('leagues').select('*').order('name');if(error)throw error;const rows=data||[];
  content.innerHTML=`<div class="toolbar"><button id="newLeague" class="btn primary">+ Nueva liga</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Liga</th><th>Sitio web</th><th>Estado</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td class="name-cell">${esc(r.name)}</td><td>${r.website_url?`<a class="link" href="${esc(r.website_url)}" target="_blank">Abrir</a>`:'-'}</td><td>${r.is_enabled?statusBadge('ACTIVA','green'):statusBadge('INACTIVA','gray')}</td><td><button class="btn light small edit-league" data-id="${r.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;
  $('#newLeague').onclick=()=>editLeague();$$('.edit-league').forEach(b=>b.onclick=()=>editLeague(rows.find(r=>r.id===b.dataset.id)));
}
function editLeague(row=null){openModal(row?'Editar liga':'Nueva liga',`<form id="leagueForm" class="form-grid"><label>Nombre<input name="name" required value="${esc(row?.name||'')}"></label><label>Sitio web<input name="website" value="${esc(row?.website_url||'')}"></label><label>Estado<select name="enabled"><option value="true" ${row?.is_enabled!==false?'selected':''}>Activa</option><option value="false" ${row?.is_enabled===false?'selected':''}>Inactiva</option></select></label><div class="form-actions span-2"><button type="button" id="cancelModal" class="btn light">Cancelar</button><button class="btn primary">Guardar</button></div></form>`);$('#cancelModal').onclick=closeModal;$('#leagueForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);const payload={name:fd.get('name').trim(),website_url:fd.get('website').trim()||null,football_type:'11',is_enabled:fd.get('enabled')==='true'};const q=row?supabase.from('leagues').update(payload).eq('id',row.id):supabase.from('leagues').insert(payload);const {error}=await q;if(error){toast(error.message,'error');return;}closeModal();toast('Liga guardada');await loadCatalogs();renderLeagues();};}

async function renderMatches(){
  const {data,error}=await supabase.from('matches').select('*,teams:cataluna_team_id(name),leagues:league_id(name)').order('match_date',{ascending:false}).limit(100);if(error)throw error;const rows=data||[];
  content.innerHTML=`<div class="toolbar"><button id="newMatch" class="btn primary">+ Nuevo partido</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Fecha</th><th>Equipo</th><th>Rival</th><th>Condición</th><th>Liga</th><th>Estado</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td>${dateLabel(r.match_date)} ${esc(String(r.match_time||'').slice(0,5))}</td><td class="name-cell">${esc(r.teams?.name||'-')}</td><td>${esc(r.opponent_name||'-')}</td><td>${esc(r.match_side)}</td><td>${esc(r.leagues?.name||'-')}</td><td>${r.is_suspended?statusBadge('SUSPENDIDO','red'):statusBadge(r.status||'PROGRAMADO','green')}</td><td><button class="btn light small edit-match" data-id="${r.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;
  $('#newMatch').onclick=()=>editMatch();$$('.edit-match').forEach(b=>b.onclick=()=>editMatch(rows.find(r=>r.id===b.dataset.id)));
}
function editMatch(row=null){openModal(row?'Editar partido':'Nuevo partido',`<form id="matchForm" class="form-grid"><label>Equipo<select name="team" required><option value="">Seleccionar</option>${catalogs.teams.map(t=>`<option value="${t.id}" ${row?.cataluna_team_id===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><label>Rival<input name="opponent" required value="${esc(row?.opponent_name||'')}"></label><label>Fecha<input type="date" name="date" required value="${esc(row?.match_date||'')}"></label><label>Hora<input type="time" name="time" value="${esc(String(row?.match_time||'').slice(0,5))}"></label><label>Condición<select name="side"><option value="local" ${row?.match_side==='local'?'selected':''}>Local</option><option value="visitante" ${row?.match_side==='visitante'?'selected':''}>Visitante</option></select></label><label>Liga<select name="league"><option value="">Sin liga</option>${catalogs.leagues.map(l=>`<option value="${l.id}" ${row?.league_id===l.id?'selected':''}>${esc(l.name)}</option>`).join('')}</select></label><label>Ubicación<input name="location" value="${esc(row?.location||'')}"></label><label class="check-row"><input type="checkbox" name="suspended" ${row?.is_suspended?'checked':''}> Suspendido</label><label class="span-2">Notas<textarea name="notes" rows="3">${esc(row?.notes||'')}</textarea></label><div class="form-actions span-2"><button type="button" id="cancelModal" class="btn light">Cancelar</button><button class="btn primary">Guardar</button></div></form>`);$('#cancelModal').onclick=closeModal;$('#matchForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);const payload={cataluna_team_id:fd.get('team'),league_id:fd.get('league')||null,opponent_name:fd.get('opponent').trim(),match_side:fd.get('side'),match_date:fd.get('date'),match_time:fd.get('time')||null,location:fd.get('location').trim()||null,is_suspended:e.target.suspended.checked,status:e.target.suspended.checked?'suspendido':'programado',notes:fd.get('notes').trim()||null,is_enabled:true};const q=row?supabase.from('matches').update(payload).eq('id',row.id):supabase.from('matches').insert(payload);const {error}=await q;if(error){toast(error.message,'error');return;}closeModal();toast('Partido guardado');renderMatches();};}

async function renderAttendance(){
  const {data:sessions,error}=await supabase.from('attendance_sessions').select('*,teams:team_id(name)').order('session_date',{ascending:false}).limit(100);if(error)throw error;content.innerHTML=`<div class="toolbar"><select id="attTeam"><option value="">Todos los equipos</option>${catalogs.teams.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select><input id="attDate" type="date"><button id="openAttendance" class="btn primary">Abrir asistencia</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Fecha</th><th>Equipo</th><th>Tipo</th><th>Estado</th><th></th></tr></thead><tbody>${(sessions||[]).map(s=>`<tr><td>${dateLabel(s.session_date)}</td><td class="name-cell">${esc(s.teams?.name||'-')}</td><td>${esc(s.session_type)}</td><td>${s.is_suspended?statusBadge('SUSPENDIDO','red'):s.is_closed?statusBadge('CERRADO','gray'):statusBadge('ABIERTO','green')}</td><td><button class="btn light small load-session" data-id="${s.id}">Gestionar</button></td></tr>`).join('')}</tbody></table></div><div id="attendanceManager" style="margin-top:18px"></div>`;
  $('#openAttendance').onclick=async()=>{const team=$('#attTeam').value,date=$('#attDate').value;if(!team||!date){toast('Elegí equipo y fecha','error');return;}let {data:sess}=await supabase.from('attendance_sessions').select('*').eq('team_id',team).eq('session_date',date).eq('session_type','entrenamiento').maybeSingle();if(!sess){const r=await supabase.from('attendance_sessions').insert({team_id:team,session_date:date,session_type:'entrenamiento',title:'Entrenamiento'}).select('*').single();if(r.error){toast(r.error.message,'error');return;}sess=r.data;}manageAttendance(sess.id);};
  $$('.load-session').forEach(b=>b.onclick=()=>manageAttendance(b.dataset.id));
}
async function manageAttendance(sessionId){
  const {data:sess}=await supabase.from('attendance_sessions').select('*,teams:team_id(name)').eq('id',sessionId).single();const {data:members}=await supabase.from('team_students').select('student_id,students:student_id(id,first_name,last_name,is_injured)').eq('team_id',sess.team_id).eq('status','activo');const {data:records}=await supabase.from('attendance_records').select('*').eq('session_id',sessionId);const map=new Map((records||[]).map(r=>[r.student_id,r]));const el=$('#attendanceManager');el.innerHTML=`<div class="card"><div class="card-head"><div><h3>${esc(sess.teams?.name||'Equipo')} · ${dateLabel(sess.session_date)}</h3><div class="card-sub">Marcá la asistencia y guardá.</div></div><button id="saveAttendance" class="btn primary">Guardar asistencia</button></div><div class="roster">${(members||[]).map(m=>{const r=map.get(m.student_id);return `<div class="roster-row" data-student="${m.student_id}"><strong>${esc(m.students?.first_name)} ${esc(m.students?.last_name)}</strong><select class="status-select"><option value="presente" ${r?.status==='presente'?'selected':''}>Presente</option><option value="ausente" ${r?.status==='ausente'?'selected':''}>Ausente</option><option value="justificado" ${r?.status==='justificado'?'selected':''}>Justificado</option><option value="pendiente" ${!r||r.status==='pendiente'?'selected':''}>Pendiente</option></select><label class="switch"><input type="checkbox" class="injured" ${m.students?.is_injured||r?.is_injured_at_time?'checked':''}> Lesionado</label></div>`}).join('')}</div></div>`;$('#saveAttendance').onclick=async()=>{const items=$$('.roster-row',el).map(r=>({student_id:r.dataset.student,status:r.querySelector('select').value,notes:null,is_injured_at_time:r.querySelector('.injured').checked}));const {error}=await supabase.rpc('admin_save_attendance_records',{p_session_id:sessionId,p_records:items});if(error){toast(error.message,'error');return;}toast('Asistencia guardada');};
}

async function renderCitations(){
  const {data,error}=await supabase.from('matches').select('*,teams:cataluna_team_id(name)').gte('match_date',new Date(Date.now()-15*864e5).toISOString().slice(0,10)).order('match_date',{ascending:false}).limit(80);if(error)throw error;content.innerHTML=`<div class="table-wrap"><table class="data-table"><thead><tr><th>Fecha</th><th>Equipo</th><th>Rival</th><th></th></tr></thead><tbody>${(data||[]).map(m=>`<tr><td>${dateLabel(m.match_date)}</td><td>${esc(m.teams?.name||'-')}</td><td>${esc(m.opponent_name||'-')}</td><td><button class="btn primary small manage-citation" data-id="${m.id}" data-team="${m.cataluna_team_id}">Gestionar citación</button></td></tr>`).join('')}</tbody></table></div><div id="citationManager" style="margin-top:18px"></div>`;$$('.manage-citation').forEach(b=>b.onclick=()=>manageCitation(b.dataset.id,b.dataset.team));
}
async function manageCitation(matchId,teamId){const [{data:members},{data:records},{data:match}]=await Promise.all([supabase.from('team_students').select('student_id,students:student_id(id,first_name,last_name,is_injured)').eq('team_id',teamId).eq('status','activo'),supabase.from('citation_records').select('*').eq('match_id',matchId).eq('team_id',teamId),supabase.from('matches').select('*').eq('id',matchId).single()]);const map=new Map((records||[]).map(r=>[r.student_id,r]));const el=$('#citationManager');el.innerHTML=`<div class="card"><div class="card-head"><div><h3>Citación vs. ${esc(match?.opponent_name||'Rival')}</h3><div class="card-sub">${dateLabel(match?.match_date)}</div></div><button id="saveCitation" class="btn primary">Guardar citación</button></div><div class="roster">${(members||[]).map(m=>{const r=map.get(m.student_id);return `<div class="roster-row" data-student="${m.student_id}"><strong>${esc(m.students?.first_name)} ${esc(m.students?.last_name)}</strong><label class="switch"><input type="checkbox" class="called" ${r?.is_called?'checked':''}> Citado</label><label class="switch"><input type="checkbox" class="injured" ${m.students?.is_injured||r?.is_injured_at_time?'checked':''}> Lesionado</label></div>`}).join('')}</div></div>`;$('#saveCitation').onclick=async()=>{const items=$$('.roster-row',el).map(r=>({student_id:r.dataset.student,is_called:r.querySelector('.called').checked,is_injured_at_time:r.querySelector('.injured').checked}));const {error}=await supabase.rpc('admin_save_citation_records',{p_match_id:matchId,p_team_id:teamId,p_records:items});if(error){toast(error.message,'error');return;}toast('Citación guardada');};}

async function renderCommitment(){content.innerHTML=`<div class="toolbar"><input id="commitSearch" class="grow" placeholder="Buscar jugador"><button id="commitBtn" class="btn primary">Buscar</button></div><div id="commitResults"></div>`;$('#commitBtn').onclick=async()=>{const q=$('#commitSearch').value.trim();if(!q)return;const {data,error}=await supabase.rpc('admin_commitment_search_students',{p_search:q});if(error){toast(error.message,'error');return;}$('#commitResults').innerHTML=`<div class="table-wrap"><table class="data-table"><thead><tr><th>Jugador</th><th>DNI</th><th></th></tr></thead><tbody>${(data||[]).map(r=>`<tr><td class="name-cell">${esc(r.first_name)} ${esc(r.last_name)}</td><td>${esc(r.dni)}</td><td><button class="btn light small commitment-year" data-id="${r.id}">Ver compromiso</button></td></tr>`).join('')}</tbody></table></div>`;$$('.commitment-year').forEach(b=>b.onclick=()=>openCommitmentYear(b.dataset.id));};}
async function openCommitmentYear(id){
  const y=new Date().getFullYear();
  const {data,error}=await supabase.rpc('admin_get_student_commitment_year',{
    p_student_id:id,
    p_year:y
  });

  if(error){
    toast(error.message,'error');
    return;
  }

  const student=data?.student||{};
  const studentName=[student.first_name,student.last_name].filter(Boolean).join(' ')||'Jugador';
  const teams=Array.isArray(student.teams)?student.teams.filter(Boolean):[];

  const pickArray=(...values)=>{
    for(const value of values){
      if(Array.isArray(value) && value.length) return value;
    }
    return [];
  };

  const trainings=pickArray(
    data?.trainings,
    data?.training,
    data?.training_calendar,
    data?.training_sessions,
    data?.attendance,
    data?.attendances,
    data?.attendance_records,
    data?.sessions
  );

  const citations=Array.isArray(data?.citations)?data.citations:[];
  const matches=pickArray(data?.matches,data?.match_records);

  const rawStatus=(row)=>String(
    row?.attendance_status ??
    row?.status ??
    row?.result ??
    ''
  ).trim().toLowerCase();

  const trainingStatus=(row)=>{
    const s=rawStatus(row);

    if(
      row?.is_injured===true ||
      row?.injured===true ||
      s.includes('lesion')
    ){
      return {label:'LESIONADA',kind:'injured'};
    }

    if(
      row?.present===true ||
      row?.is_present===true ||
      row?.attended===true ||
      row?.was_present===true ||
      s.includes('presente') ||
      s==='present'
    ){
      return {label:'PRESENTE',kind:'present'};
    }

    if(
      row?.present===false ||
      row?.is_present===false ||
      row?.attended===false ||
      row?.was_present===false ||
      s.includes('ausente') ||
      s==='absent'
    ){
      return {label:'AUSENTE',kind:'absent'};
    }

    return {label:s?String(row?.attendance_status||row?.status||row?.result).toUpperCase():'SIN REGISTRO',kind:'neutral'};
  };

  const citationCallStatus=(row)=>{
    if(row?.is_suspended===true) return {label:'SUSPENDIDO',kind:'neutral'};
    if(row?.is_called===true || row?.called===true) return {label:'CITADA',kind:'called'};
    if(row?.is_called===false || row?.called===false) return {label:'NO CITADA',kind:'not-called'};
    return {label:'SIN DEFINIR',kind:'neutral'};
  };

  const matchAttendanceStatus=(row)=>{
    const s=String(
      row?.attendance_status ??
      row?.match_attendance_status ??
      ''
    ).trim().toLowerCase();

    if(
      row?.attended===true ||
      row?.match_attended===true ||
      row?.is_present===true ||
      row?.present===true ||
      s.includes('presente') ||
      s.includes('asist')
    ) return {label:'ASISTIÓ',kind:'present'};

    if(
      row?.attended===false ||
      row?.match_attended===false ||
      row?.is_present===false ||
      row?.present===false ||
      s.includes('ausente') ||
      s.includes('no asist')
    ) return {label:'NO ASISTIÓ',kind:'absent'};

    return {label:'SIN ASISTENCIA REGISTRADA',kind:'neutral'};
  };

  const rowDate=(row)=>row?.date||row?.session_date||row?.training_date||row?.attendance_date||row?.match_date||row?.created_at||'';
  const rowTime=(row)=>row?.match_time||row?.time||row?.start_time||'';

  const prettyDate=(value)=>{
    if(!value) return 'Sin fecha';
    const raw=String(value).slice(0,10);
    const [yy,mm,dd]=raw.split('-').map(Number);
    if(!yy||!mm||!dd) return esc(String(value));
    const d=new Date(yy,mm-1,dd);
    return d.toLocaleDateString('es-AR',{weekday:'short',day:'2-digit',month:'short'});
  };

  const monthKey=(value)=>{
    const raw=String(value||'').slice(0,7);
    return /^\d{4}-\d{2}$/.test(raw)?raw:'sin-fecha';
  };

  const monthLabel=(key)=>{
    if(key==='sin-fecha') return 'Sin fecha';
    const [yy,mm]=key.split('-').map(Number);
    return new Date(yy,mm-1,1).toLocaleDateString('es-AR',{month:'long',year:'numeric'});
  };

  const sortedTrainings=[...trainings].sort((a,b)=>String(rowDate(a)).localeCompare(String(rowDate(b))));
  const trainingGroups=new Map();
  sortedTrainings.forEach(row=>{
    const key=monthKey(rowDate(row));
    if(!trainingGroups.has(key)) trainingGroups.set(key,[]);
    trainingGroups.get(key).push(row);
  });

  const renderedTrainingGroups=[...trainingGroups.entries()].map(([key,rows])=>`
    <div class="commitment-month">
      <div class="commitment-month-title">${esc(monthLabel(key))}</div>
      <div class="commitment-events">
        ${rows.map(row=>{
          const status=trainingStatus(row);
          const team=row?.team_name||row?.team||row?.category||'';
          return `
            <div class="commitment-event">
              <div class="commitment-date-box">
                <div class="commitment-date-main">${esc(prettyDate(rowDate(row)))}</div>
                ${rowTime(row)?`<div class="commitment-date-time">${esc(rowTime(row))}</div>`:''}
              </div>
              <div class="commitment-event-info">
                <div class="commitment-event-title">Entrenamiento</div>
                ${team?`<div class="commitment-event-sub">${esc(team)}</div>`:''}
              </div>
              <span class="commitment-status ${status.kind}">${esc(status.label)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `).join('');

  const citationRows=citations.map(row=>{
    const call=citationCallStatus(row);
    const attendance=matchAttendanceStatus(row);
    const title=[row?.team_name,row?.league_name].filter(Boolean).join(' · ')||'Partido';
    const place=row?.location||row?.venue||'';
    return `
      <div class="commitment-match-card">
        <div class="commitment-match-top">
          <div>
            <div class="commitment-match-date">${esc(prettyDate(rowDate(row)))}${rowTime(row)?` · ${esc(rowTime(row))}`:''}</div>
            <div class="commitment-match-title">${esc(title)}</div>
            ${place?`<div class="commitment-event-sub">${esc(place)}</div>`:''}
          </div>
          <span class="commitment-status ${call.kind}">${esc(call.label)}</span>
        </div>
        <div class="commitment-match-bottom">
          <span class="commitment-status ${attendance.kind}">${esc(attendance.label)}</span>
        </div>
      </div>
    `;
  }).join('');

  const extraMatchRows=matches.filter(row=>!citations.some(c=>String(c.match_id||'')===String(row.match_id||row.id||''))).map(row=>{
    const attendance=matchAttendanceStatus(row);
    const title=[row?.team_name,row?.league_name].filter(Boolean).join(' · ')||'Partido';
    return `
      <div class="commitment-match-card">
        <div class="commitment-match-top">
          <div>
            <div class="commitment-match-date">${esc(prettyDate(rowDate(row)))}${rowTime(row)?` · ${esc(rowTime(row))}`:''}</div>
            <div class="commitment-match-title">${esc(title)}</div>
          </div>
        </div>
        <div class="commitment-match-bottom">
          <span class="commitment-status ${attendance.kind}">${esc(attendance.label)}</span>
        </div>
      </div>
    `;
  }).join('');

  const trainingPresent=sortedTrainings.filter(r=>trainingStatus(r).kind==='present').length;
  const trainingAbsent=sortedTrainings.filter(r=>trainingStatus(r).kind==='absent').length;
  const trainingInjured=sortedTrainings.filter(r=>trainingStatus(r).kind==='injured').length;
  const calledCount=citations.filter(r=>citationCallStatus(r).kind==='called').length;
  const attendedCount=[...citations,...matches].filter(r=>matchAttendanceStatus(r).kind==='present').length;

  const trainingTotal=Math.max(
    Number(data?.training_total??data?.attendance_total??0),
    sortedTrainings.length
  );
  const presentTotal=Math.max(
    Number(data?.training_present??data?.attendance_present??0),
    trainingPresent
  );
  const citationsTotal=Math.max(
    Number(data?.citations_total??0),
    calledCount
  );
  const matchesAttended=Math.max(
    Number(data?.matches_attended??0),
    attendedCount
  );

  openModal(`Compromiso ${y}`,`
    <div class="commitment-profile">
      <div>
        <div class="eyebrow purple">JUGADOR</div>
        <div class="commitment-player-name">${esc(studentName)}</div>
        <div class="commitment-player-meta">
          ${student?.dni?`DNI ${esc(student.dni)}`:''}
          ${teams.length?` · ${esc(teams.join(' · '))}`:''}
        </div>
      </div>
    </div>

    <div class="metrics commitment-summary">
      <div class="metric">
        <div class="label">Entrenamientos</div>
        <div class="value">${trainingTotal}</div>
      </div>
      <div class="metric green">
        <div class="label">Presentes</div>
        <div class="value">${presentTotal}</div>
      </div>
      <div class="metric">
        <div class="label">Citaciones</div>
        <div class="value">${citationsTotal}</div>
      </div>
      <div class="metric brand">
        <div class="label">Partidos asistidos</div>
        <div class="value">${matchesAttended}</div>
      </div>
    </div>

    <div class="commitment-mini-summary">
      <div><strong>${trainingAbsent}</strong><span>Ausencias</span></div>
      <div><strong>${trainingInjured}</strong><span>Lesionada</span></div>
      <div><strong>${calledCount}</strong><span>Partidos citada</span></div>
    </div>

    <div class="commitment-section">
      <div class="commitment-section-head">
        <div>
          <div class="eyebrow purple">ENTRENAMIENTOS</div>
          <h3>Calendario de asistencia</h3>
        </div>
      </div>
      ${renderedTrainingGroups || '<div class="empty">Todavía no hay entrenamientos registrados para este año.</div>'}
    </div>

    <div class="commitment-section">
      <div class="commitment-section-head">
        <div>
          <div class="eyebrow purple">PARTIDOS</div>
          <h3>Citaciones y asistencia</h3>
        </div>
      </div>
      <div class="commitment-match-list">
        ${citationRows || extraMatchRows || '<div class="empty">Todavía no hay partidos o citaciones registradas para este año.</div>'}
        ${citationRows ? extraMatchRows : ''}
      </div>
    </div>
  `);
}
async function renderUsers(){
  const rows=await loadAllStaffUsers();
  const access=webAccess;
  let levels=new Map();
  if(access?.can_manage){
    const r=await supabase.rpc('admin_web_access_list');
    if(r.error)throw r.error;
    levels=new Map((r.data||[]).map(x=>[String(x.profile_id),x.level]));
  }
  const editable=access?.can_manage===true;
  const roleLabel=v=>v==='full'?'ACCESO COMPLETO':'ACCESO OPERATIVO';
  const permissionsCell=r=>{
    const level=levels.get(String(r.id));
    if(!editable)return '<span class="pill">Solo consulta</span>';
    if(!level)return '<span class="pill">No corresponde</span>';
    if(String(r.id)===String(access.user_id))return '<span class="pill">'+roleLabel(level)+'</span> <small>Tu cuenta</small>';
    return '<button class="btn light small" data-access-user="'+esc(r.id)+'">'+roleLabel(level)+' · Editar</button>';
  };
  content.innerHTML='<div class="card"><h3>Usuarios y permisos administrativos</h3><p class="section-note">Completo: todas las secciones. Operativo: Escuela de Fútbol y Administración, sin Dashboard, Panel de control ni Directorio. Solo un usuario con acceso completo puede asignar permisos.</p>'+
    (access?.enabled?'':'<p class="section-note"><strong>Configuración preliminar:</strong> las asignaciones se guardan, pero todavía no se aplican. No cambia el acceso actual de ninguna cuenta hasta la activación.</p>')+
    '</div><div class="table-wrap" style="margin-top:16px"><table class="data-table"><thead><tr><th>Nombre</th><th>DNI</th><th>Email</th><th>Roles</th><th>Equipos</th><th>Acceso web</th></tr></thead><tbody>'+
    rows.map(r=>'<tr><td class="name-cell">'+esc(r.first_name)+' '+esc(r.last_name)+'</td><td>'+esc(r.dni)+'</td><td>'+esc(r.email||'-')+'</td><td><div class="pill-row">'+(r.roles||[r.role]).filter(Boolean).map(x=>'<span class="pill">'+esc(x)+'</span>').join('')+'</div></td><td>'+esc(r.team_names||'-')+'</td><td>'+permissionsCell(r)+'</td></tr>').join('')+'</tbody></table></div>';
  $$('[data-access-user]',content).forEach(b=>b.onclick=()=>{
    const id=b.dataset.accessUser,r=rows.find(x=>String(x.id)===id),level=levels.get(id);
    if(!r||!level||!editable)return;
    openModal('Permisos de '+[r.first_name,r.last_name].filter(Boolean).join(' '),`<form id="webAccessForm" class="form-grid">
      <label class="span-2">Nivel de acceso<select name="level"><option value="full" ${level==='full'?'selected':''}>ACCESO COMPLETO</option><option value="operational" ${level==='operational'?'selected':''}>ACCESO OPERATIVO</option></select></label>
      <p class="span-2 section-note">El operativo no puede acceder a Directorio, Dashboard ni Panel de control, ni cambiar permisos. ${access.enabled?'Se aplicará al usuario.':'Esta selección quedará preparada, sin modificar todavía el acceso efectivo.'}</p>
      <div class="form-actions span-2"><button class="btn primary" type="submit">Guardar permisos</button></div></form>`);
    $('#webAccessForm').onsubmit=async e=>{
      e.preventDefault();const button=e.currentTarget.querySelector('button');const next=new FormData(e.currentTarget).get('level');
      if(next===level){closeModal();return;}
      if(!confirm('¿Guardar el nivel '+roleLabel(next)+' para este usuario?'))return;
      button.disabled=true;
      try{
        const result=await supabase.rpc('admin_web_access_set',{p_profile_id:id,p_level:next});
        if(result.error)throw result.error;
        closeModal();toast(result.data?.effective?'Permisos actualizados.':'Asignación guardada, pendiente de activación.');
        await navigate('users',true);
      }catch(ex){toast(ex.message||'No se pudo guardar el permiso','error');}
      finally{if(button.isConnected)button.disabled=false;}
    };
  });
}

async function renderNews(){const {data,error}=await supabase.rpc('admin_get_news_current_month',{});if(error)throw error;content.innerHTML=`<div class="grid-2"><div class="card"><h3>Nueva novedad</h3><p class="card-sub">Se enviará también a la app según la configuración actual.</p><form id="newsForm" class="form-stack" style="margin-top:15px"><label>Mensaje<textarea name="message" rows="7" required></textarea></label><button class="btn primary">Publicar novedad</button></form></div><div class="card"><h3>Novedades del mes</h3><div style="margin-top:12px">${(data||[]).map(n=>`<div class="summary-box"><strong>${dateLabel(n.created_at)}</strong><p>${esc(n.message)}</p></div>`).join('')||'<div class="empty">Sin novedades este mes</div>'}</div></div></div>`;$('#newsForm').onsubmit=async e=>{e.preventDefault();const msg=e.target.message.value.trim();const {error}=await supabase.rpc('admin_send_news',{p_message:msg});if(error){toast(error.message,'error');return;}toast('Novedad publicada');renderNews();};}

async function renderSponsors(){const {data,error}=await supabase.from('sponsors').select('*').order('sort_order').order('name');if(error)throw error;const rows=data||[];content.innerHTML=`<div class="toolbar"><button id="newSponsor" class="btn primary">+ Nuevo sponsor</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Sponsor</th><th>Web</th><th>Orden</th><th>Estado</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td class="name-cell">${esc(r.name)}</td><td>${r.website_url?`<a class="link" href="${esc(r.website_url)}" target="_blank">Abrir</a>`:'-'}</td><td>${r.sort_order}</td><td>${r.is_enabled?statusBadge('ACTIVO','green'):statusBadge('INACTIVO','gray')}</td><td><button class="btn light small edit-sponsor" data-id="${r.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;$('#newSponsor').onclick=()=>editSponsor();$$('.edit-sponsor').forEach(b=>b.onclick=()=>editSponsor(rows.find(r=>r.id===b.dataset.id)));}
function editSponsor(r=null){openModal(r?'Editar sponsor':'Nuevo sponsor',`<form id="sponsorForm" class="form-grid"><label>Nombre<input name="name" required value="${esc(r?.name||'')}"></label><label>Orden<input type="number" name="order" value="${r?.sort_order||0}"></label><label>URL logo<input name="logo" value="${esc(r?.logo_url||'')}"></label><label>Sitio web<input name="web" value="${esc(r?.website_url||'')}"></label><label>Estado<select name="enabled"><option value="true" ${r?.is_enabled!==false?'selected':''}>Activo</option><option value="false" ${r?.is_enabled===false?'selected':''}>Inactivo</option></select></label><div class="form-actions span-2"><button type="button" id="cancelModal" class="btn light">Cancelar</button><button class="btn primary">Guardar</button></div></form>`);$('#cancelModal').onclick=closeModal;$('#sponsorForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);const {error}=await supabase.rpc('admin_save_sponsor',{p_sponsor_id:r?.id||'',p_name:fd.get('name'),p_logo_url:fd.get('logo'),p_website_url:fd.get('web'),p_is_enabled:fd.get('enabled')==='true',p_sort_order:Number(fd.get('order'))});if(error){toast(error.message,'error');return;}closeModal();toast('Sponsor guardado');renderSponsors();};}

async function renderBenefits(){const {data,error}=await supabase.from('benefits').select('*').order('created_at',{ascending:false});if(error)throw error;const rows=data||[];content.innerHTML=`<div class="toolbar"><button id="newBenefit" class="btn primary">+ Nuevo beneficio</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Beneficio</th><th>Marca</th><th>Descripción</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td class="name-cell">${esc(r.benefit)}</td><td>${esc(r.brand_name)}</td><td>${esc(r.description||'-')}</td><td><button class="btn light small edit-benefit" data-id="${r.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;$('#newBenefit').onclick=()=>editBenefit();$$('.edit-benefit').forEach(b=>b.onclick=()=>editBenefit(rows.find(r=>r.id===b.dataset.id)));}
function editBenefit(r=null){openModal(r?'Editar beneficio':'Nuevo beneficio',`<form id="benefitForm" class="form-grid"><label>Beneficio<input name="benefit" required value="${esc(r?.benefit||'')}"></label><label>Marca<input name="brand" required value="${esc(r?.brand_name||'')}"></label><label class="span-2">Descripción<textarea name="description" rows="3">${esc(r?.description||'')}</textarea></label><label>URL logo<input name="logo" value="${esc(r?.logo_url||'')}"></label><label>Sitio web<input name="web" value="${esc(r?.website_url||'')}"></label><div class="form-actions span-2"><button type="button" id="cancelModal" class="btn light">Cancelar</button><button class="btn primary">Guardar</button></div></form>`);$('#cancelModal').onclick=closeModal;$('#benefitForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);const {error}=await supabase.rpc('admin_save_benefit',{p_benefit_id:r?.id||'',p_benefit:fd.get('benefit'),p_description:fd.get('description'),p_brand_name:fd.get('brand'),p_logo_url:fd.get('logo'),p_website_url:fd.get('web')});if(error){toast(error.message,'error');return;}closeModal();toast('Beneficio guardado');renderBenefits();};}


async function loadPaymentsAdminData(force=false){
  if(paymentAdminCache && !force) return paymentAdminCache;

  const [{items:players},settingsRes,summaryRes]=await Promise.all([
    loadAllPlayers(),
    supabase.rpc('admin_finance_get_settings',{}),
    supabase.rpc('admin_finance_get_accounts_summary',{})
  ]);

  if(settingsRes.error) throw settingsRes.error;
  if(summaryRes.error) throw summaryRes.error;

  const teamMap=await loadPlayerTeamMap(players);
  const settings=settingsRes.data||{};
  const accountMap=new Map(
    (Array.isArray(summaryRes.data)?summaryRes.data:[]).map(item=>[
      String(item.student_id),
      item
    ])
  );

  paymentAdminCache={players,teamMap,settings,accountMap};
  return paymentAdminCache;
}

function openPaymentFilters(search){
  const teams=(catalogs.teams||[]).slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'es',{sensitivity:'base'}));
  const activities=paymentAdminCache?.settings?.activities||[];
  const discounts=paymentAdminCache?.settings?.discounts||[];

  openModal('Filtrar pagos',`
    <form id="paymentFiltersForm" class="form-grid">
      <label>Equipo
        <select name="team">
          <option value="all" ${paymentFilters.team==='all'?'selected':''}>Todos los equipos</option>
          <option value="none" ${paymentFilters.team==='none'?'selected':''}>Sin equipo</option>
          ${teams.map(t=>`<option value="${t.id}" ${String(paymentFilters.team)===String(t.id)?'selected':''}>${esc(t.name)}</option>`).join('')}
        </select>
      </label>

      <label>Actividad
        <select name="activity">
          <option value="all" ${paymentFilters.activity==='all'?'selected':''}>Todas las actividades</option>
          <option value="none" ${paymentFilters.activity==='none'?'selected':''}>Sin actividad</option>
          ${activities.map(a=>`<option value="${a.id}" ${String(paymentFilters.activity)===String(a.id)?'selected':''}>${esc(a.name)}</option>`).join('')}
        </select>
      </label>

      <label>Descuento
        <select name="discount">
          <option value="all" ${paymentFilters.discount==='all'?'selected':''}>Todos</option>
          <option value="none" ${paymentFilters.discount==='none'?'selected':''}>Sin descuento</option>
          ${discounts.map(d=>`<option value="${d.id}" ${String(paymentFilters.discount)===String(d.id)?'selected':''}>${esc(d.name)}</option>`).join('')}
        </select>
      </label>

      <label>Deuda
        <select name="debt">
          <option value="all" ${paymentFilters.debt==='all'?'selected':''}>Todos</option>
          <option value="with_debt" ${paymentFilters.debt==='with_debt'?'selected':''}>Con deuda</option>
          <option value="no_debt" ${paymentFilters.debt==='no_debt'?'selected':''}>Sin deuda</option>
          <option value="unconfigured" ${paymentFilters.debt==='unconfigured'?'selected':''}>Sin configurar</option>
        </select>
      </label>

      <div class="form-actions span-2">
        <button type="button" class="btn light" id="clearPaymentFilters">Limpiar filtros</button>
        <button type="button" class="btn light" id="cancelPaymentFilters">Cancelar</button>
        <button class="btn primary" type="submit">Aplicar filtros</button>
      </div>
    </form>
  `);

  $('#cancelPaymentFilters').onclick=closeModal;
  $('#clearPaymentFilters').onclick=async()=>{
    paymentFilters={team:'all',activity:'all',discount:'all',debt:'all'};
    closeModal();
    await renderPayments(search);
  };
  $('#paymentFiltersForm').onsubmit=async e=>{
    e.preventDefault();
    const fd=new FormData(e.currentTarget);
    paymentFilters={
      team:String(fd.get('team')||'all'),
      activity:String(fd.get('activity')||'all'),
      discount:String(fd.get('discount')||'all'),
      debt:String(fd.get('debt')||'all')
    };
    closeModal();
    await renderPayments(search);
  };
}


async function openPaymentNotification(row){
  try{
    const guardiansRes=await supabase.rpc('admin_get_student_guardians',{p_student_id:row.id});
    if(guardiansRes.error) throw guardiansRes.error;

    const guardians=Array.isArray(guardiansRes.data)?guardiansRes.data:[];
    const guardianIds=guardians.map(g=>g.id).filter(Boolean);

    let profilesById=new Map();
    if(guardianIds.length){
      const {data:guardianProfiles,error:profilesError}=await supabase
        .from('profiles')
        .select('id,first_name,last_name,email')
        .in('id',guardianIds);

      if(!profilesError){
        profilesById=new Map((guardianProfiles||[]).map(p=>[String(p.id),p]));
      }
    }

    const extraRes=await supabase
      .from('student_notification_contacts')
      .select('id,contact_name,email,created_at')
      .eq('student_id',row.id)
      .order('created_at',{ascending:true});

    const extraContacts=extraRes.error?[]:(extraRes.data||[]);
    const extraTableMissing=extraRes.error && String(extraRes.error.code||'')==='42P01';

    const registeredRows=guardians.map(g=>{
      const profileRow=profilesById.get(String(g.id))||{};
      return {
        first_name:profileRow.first_name||g.first_name||'',
        last_name:profileRow.last_name||g.last_name||'',
        email:profileRow.email||'',
        relationship:g.relationship||''
      };
    });

    openModal(`Notificación · ${row.last_name||''} ${row.first_name||''}`,`
      <div class="notification-contact-section">
        <div class="section-title">ADULTOS RESPONSABLES REGISTRADOS</div>
        <div class="section-note" style="margin-bottom:10px">Datos asociados al jugador desde la app.</div>

        <div class="notification-contact-list">
          ${registeredRows.length?registeredRows.map(item=>`
            <div class="notification-contact-card">
              <div>
                <strong>${esc([item.last_name,item.first_name].filter(Boolean).join(' ')||'Adulto responsable')}</strong>
                ${item.relationship?`<div class="card-sub">${esc(item.relationship)}</div>`:''}
              </div>
              <div class="notification-contact-email">
                ${item.email?`<a href="mailto:${esc(item.email)}">${esc(item.email)}</a>`:'<span class="section-note">Sin email cargado</span>'}
              </div>
            </div>
          `).join(''):'<div class="empty">Este jugador no tiene adultos responsables asociados.</div>'}
        </div>
      </div>

      <div class="notification-contact-section" style="margin-top:18px">
        <div class="section-title">EMAILS ADICIONALES DE CONTACTO</div>
        <div class="section-note" style="margin-bottom:10px">Estos contactos son solo para notificaciones administrativas y no crean una cuenta en la app.</div>

        ${extraTableMissing?'<div class="empty">Falta activar la tabla de contactos adicionales en Supabase.</div>':`
          <div class="notification-contact-list">
            ${extraContacts.length?extraContacts.map(item=>`
              <div class="notification-contact-card">
                <div><strong>${esc(item.contact_name||'Contacto adicional')}</strong></div>
                <div class="notification-contact-email"><a href="mailto:${esc(item.email)}">${esc(item.email)}</a></div>
              </div>
            `).join(''):'<div class="empty">No hay emails adicionales cargados.</div>'}
          </div>

          <form id="notificationContactForm" class="form-grid" style="margin-top:14px">
            <label>Nombre / referencia
              <input name="contact_name" placeholder="Ej. Mamá, Papá, Secretaría">
            </label>
            <label>Email
              <input name="email" type="email" required placeholder="nombre@correo.com">
            </label>
            <div class="form-actions span-2">
              <button class="btn primary" type="submit">Agregar email</button>
            </div>
          </form>
        `}
      </div>
    `);

    if(!extraTableMissing){
      $('#notificationContactForm').onsubmit=async e=>{
        e.preventDefault();
        const form=e.currentTarget;
        const fd=new FormData(form);
        const email=String(fd.get('email')||'').trim().toLowerCase();
        const contactName=String(fd.get('contact_name')||'').trim();

        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
          toast('Ingresá un email válido.','error');
          return;
        }

        const btn=form.querySelector('button[type="submit"]');
        btn.disabled=true;
        const old=btn.textContent;
        btn.textContent='Guardando...';

        const {error}=await supabase
          .from('student_notification_contacts')
          .insert({
            student_id:row.id,
            contact_name:contactName||null,
            email
          });

        if(error){
          btn.disabled=false;
          btn.textContent=old;
          if(String(error.code||'')==='23505'){
            toast('Ese email ya está agregado para este jugador.','error');
          }else{
            toast(error.message||'No pudimos agregar el email.','error');
          }
          return;
        }

        toast('Email de contacto agregado.');
        await openPaymentNotification(row);
      };
    }
  }catch(ex){
    console.error('PAYMENT NOTIFICATION CONTACTS ERROR',ex);
    toast(ex?.message||'No pudimos cargar los contactos de notificación.','error');
  }
}

async function openDebtDetail(row){
  try{
    const [accountRes,optionsRes]=await Promise.all([
      supabase.rpc('admin_finance_get_account',{p_student_id:row.id}),
      supabase.rpc('admin_finance_get_payment_options',{p_student_id:row.id})
    ]);

    if(accountRes.error) throw accountRes.error;
    if(optionsRes.error) throw optionsRes.error;

    const account=accountRes.data||{};
    const charges=Array.isArray(optionsRes.data?.pending_charges)?optionsRes.data.pending_charges:[];
    const debt=Number(account.debt||0);
    const eligibilityHtml=await eligibilityCard(row);

    const today=new Date();
    today.setHours(0,0,0,0);

    const dueDateOf=item=>{
      const raw=item?.due_date||item?.due_at||item?.billing_date||item?.period_due_date||null;
      if(!raw) return null;
      const date=new Date(String(raw).slice(0,10)+'T00:00:00');
      return Number.isNaN(date.getTime())?null:date;
    };

    let overdueCharges=[];
    let futureCharges=[];

    if(debt<=0){
      futureCharges=[...charges];
    }else{
      charges.forEach(item=>{
        const due=dueDateOf(item);
        const explicitlyOverdue=item?.is_overdue===true || item?.overdue===true;
        const explicitlyFuture=item?.is_overdue===false || item?.overdue===false;
        if(explicitlyOverdue || (due && due<today)) overdueCharges.push(item);
        else if(explicitlyFuture || (due && due>=today)) futureCharges.push(item);
        else overdueCharges.push(item);
      });
    }

    const conceptRows=items=>items.map(item=>`
      <tr>
        <td class="name-cell">${esc(item.concept||item.name||'Concepto')}</td>
        <td class="money ${debt>0?'negative':''}">${money(item.balance)}</td>
      </tr>
    `).join('');

    openModal(`Deuda · ${row.last_name||''} ${row.first_name||''}`,`
      <div class="metrics account-metrics">
        <div class="metric ${debt>0?'red':'green'}">
          <div class="label">Deuda vencida</div>
          <div class="value">${debt>0?money(debt):'SIN DEUDA'}</div>
          <div class="sub">${debt>0?'Conceptos ya vencidos':'No registra conceptos vencidos'}</div>
        </div>

        ${futureCharges.length?`
          <div class="metric future-metric">
            <div class="label">Próximos conceptos</div>
            <div class="value">${futureCharges.length}</div>
            <div class="sub">Conceptos todavía no vencidos</div>
          </div>
        `:''}
      </div>

      ${debt>0?`
        <div class="section-title" style="margin-top:16px">DEUDA VENCIDA</div>
        <div class="table-wrap" style="margin-top:8px">
          <table class="data-table">
            <thead><tr><th>Concepto</th><th>Importe pendiente</th></tr></thead>
            <tbody>
              ${overdueCharges.length?conceptRows(overdueCharges):`<tr><td colspan="2"><div class="empty">La deuda vencida total es ${money(debt)}.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      `:''}

      ${futureCharges.length?`
        <div class="future-concepts-card">
          <div class="future-concepts-head">
            <div>
              <div class="future-concepts-title">PRÓXIMOS CONCEPTOS</div>
              <div class="future-concepts-sub">Todavía no forman parte de la deuda vencida.</div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Concepto</th><th>Importe</th></tr></thead>
              <tbody>${conceptRows(futureCharges)}</tbody>
            </table>
          </div>
        </div>
      `:debt<=0?'<div class="empty" style="margin-top:16px">No tiene deuda ni próximos conceptos pendientes.</div>':''}

      ${eligibilityHtml}
      <div class="form-actions">
        <button class="btn primary" id="debtLoadPayment">Cargar pago</button>
      </div>
    `);

    bindEligibilityButton(row,openDebtDetail);
    $('#debtLoadPayment').onclick=()=>openPaymentEntry(row);
  }catch(ex){
    console.error('DEBT DETAIL ERROR',ex);
    toast(ex?.message||'No pudimos cargar el detalle de deuda.','error');
  }
}


async function renderPayments(search='',force=false){
  const {players,teamMap,settings,accountMap}=await loadPaymentsAdminData(force);
  const activities=settings.activities||[];
  const discounts=settings.discounts||[];
  const activityById=new Map(activities.map(a=>[String(a.id),a]));
  const discountById=new Map(discounts.map(d=>[String(d.id),d]));

  const sorted=[...players].sort((a,b)=>{
    const last=String(a.last_name||'').localeCompare(String(b.last_name||''),'es',{sensitivity:'base'});
    if(last!==0) return last;
    return String(a.first_name||'').localeCompare(String(b.first_name||''),'es',{sensitivity:'base'});
  });

  const activeFilters=Object.values(paymentFilters).filter(v=>v!=='all').length;

  content.innerHTML=`
    <div class="toolbar">
      <input id="paySearch" class="grow" placeholder="Buscar por DNI, apellido, nombre, equipo o actividad" value="${esc(search)}">
      <button id="payFilterBtn" class="btn light">⚙ Filtrar${activeFilters?` (${activeFilters})`:''}</button>
    </div>
    <div id="paymentSearchResults"></div>
  `;
  const searchInput=$('#paySearch');
  const resultsEl=$('#paymentSearchResults');

  function updateResults(search){
  const q=String(search||'').trim().toLowerCase();

  const rows=sorted.filter(row=>{
    const teams=teamMap.get(String(row.id))||[];
    const account=accountMap.get(String(row.id))||{};
    const debt=Number(account.debt||0);
    const configured=account.billing_configured===true;

    if(paymentFilters.team==='none' && teams.length>0) return false;
    if(paymentFilters.team!=='all' && paymentFilters.team!=='none' && !teams.some(t=>String(t.id)===String(paymentFilters.team))) return false;

    if(paymentFilters.activity==='none' && account.activity_id) return false;
    if(paymentFilters.activity!=='all' && paymentFilters.activity!=='none' && String(account.activity_id||'')!==String(paymentFilters.activity)) return false;

    if(paymentFilters.discount==='none' && account.discount_id) return false;
    if(paymentFilters.discount!=='all' && paymentFilters.discount!=='none' && String(account.discount_id||'')!==String(paymentFilters.discount)) return false;

    if(paymentFilters.debt==='with_debt' && (!configured || debt<=0)) return false;
    if(paymentFilters.debt==='no_debt' && (!configured || debt>0)) return false;
    if(paymentFilters.debt==='unconfigured' && configured) return false;

    if(!q) return true;
    const activity=activityById.get(String(account.activity_id||''))?.name||account.activity_name||'';
    const discount=discountById.get(String(account.discount_id||''))?.name||account.discount_name||'';
    const haystack=[
      row.last_name,row.first_name,row.dni,
      ...teams.map(t=>t.name),activity,discount
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q);
  });


  resultsEl.innerHTML=`

    <div style="margin:0 0 12px;color:#666;font-weight:700">Mostrando ${rows.length} de ${sorted.length} jugadores</div>

    <div class="table-wrap">
      <table class="data-table player-compact-table">
        <thead>
          <tr>
            <th>Jugador</th>
            <th>Equipo/s</th>
            <th>Notificación</th>
            <th>Actividad</th>
            <th>Descuento</th>
            <th>Deuda</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length?rows.map(row=>{
            const teams=teamMap.get(String(row.id))||[];
            const account=accountMap.get(String(row.id))||{};
            const activity=activityById.get(String(account.activity_id||''))?.name||account.activity_name||'SIN ACTIVIDAD';
            const discount=discountById.get(String(account.discount_id||''))?.name||account.discount_name||'SIN DESCUENTO';
            const discountPct=Number(account.discount_percentage||discountById.get(String(account.discount_id||''))?.percentage||0);
            const debt=Number(account.debt||0);
            const configured=account.billing_configured===true;
            return `
              <tr>
                <td class="name-cell">${esc(row.last_name)} ${esc(row.first_name)}</td>
                <td>${esc(teams.map(t=>t.name).join(', ')||'Sin equipo')}</td>
                <td><button class="btn light small pay-notification" data-id="${row.id}">NOTIFICACIÓN</button></td>
                <td>${esc(activity)}</td>
                <td>${esc(discount)}${discountPct>0?` · ${discountPct}%`:''}</td>
                <td>
                  <button class="debt-link ${!configured?'':' '+(debt>0?'has-debt':'no-debt')}" data-id="${row.id}">
                    ${!configured?'SIN CONFIGURAR':debt>0?money(debt):'SIN DEUDA'}
                  </button>
                </td>
                <td>
                  <div class="actions">
                    <button class="btn light small pay-account" data-id="${row.id}">Cuenta</button>
                    <button class="btn primary small pay-new" data-id="${row.id}">Cargar pago</button>
                    <button class="btn light small pay-review" data-id="${row.id}">Revisar pago</button>
                  </div>
                </td>
              </tr>
            `;
          }).join(''):'<tr><td colspan="7"><div class="empty">No hay jugadores que coincidan con los filtros.</div></td></tr>'}
        </tbody>
      </table>
    </div>
  `;
  const findRow=id=>rows.find(r=>String(r.id)===String(id));
  $$('.debt-link').forEach(b=>b.onclick=()=>openDebtDetail(findRow(b.dataset.id)));
  $$('.pay-notification').forEach(b=>b.onclick=()=>openPaymentNotification(findRow(b.dataset.id)));
  $$('.pay-account').forEach(b=>b.onclick=()=>openPlayerAccount(findRow(b.dataset.id)));
  $$('.pay-new').forEach(b=>b.onclick=()=>openPaymentEntry(findRow(b.dataset.id)));
  $$('.pay-review').forEach(b=>b.onclick=()=>openPaymentReview(findRow(b.dataset.id)));
  }

  searchInput.addEventListener('input',()=>updateResults(searchInput.value));
  $('#payFilterBtn').onclick=()=>openPaymentFilters($('#paySearch').value.trim());

  updateResults(searchInput.value);
}

async function openPaymentEntry(row){
  const {data,error}=await supabase.rpc('admin_finance_get_payment_options',{p_student_id:row.id});
  if(error){
    toast(error.message,'error');
    return;
  }

  const charges=data?.pending_charges||[];
  const extras=data?.extra_concepts||[];

  if(!charges.length && !extras.length){
    toast('Este jugador no tiene conceptos disponibles para cobrar.','error');
    return;
  }

  openModal(`Cargar pago · ${row.first_name} ${row.last_name}`,`
    <form id="paymentForm" class="form-grid">
      <label class="span-2">Concepto
        <select name="source" required>
          ${charges.length?`<optgroup label="Cuotas / conceptos pendientes">${charges.map(c=>`<option value="charge:${c.id}" data-amount="${c.balance}">${c.is_overdue?'DEUDA · ':'PRÓXIMO · '}${esc(c.concept)} · ${money(c.balance)}</option>`).join('')}</optgroup>`:''}
          ${extras.length?`<optgroup label="Otros conceptos">${extras.map(c=>`<option value="extra:${c.id}" data-amount="${c.default_amount}">${esc(c.name)} · ${money(c.default_amount)}</option>`).join('')}</optgroup>`:''}
        </select>
      </label>

      <label>Importe
        <input name="amount" type="number" step="0.01" min="0.01" required>
      </label>

      <label>Fecha
        <input name="date" type="date" value="${new Date().toISOString().slice(0,10)}" required>
      </label>

      <label>Forma de pago
        <select name="method">
          <option value="efectivo">Efectivo</option>
          <option value="transferencia">Transferencia</option>
          <option value="tarjeta">Tarjeta</option>
          <option value="otro">Otro</option>
        </select>
      </label>

      <div class="form-actions span-2">
        <button type="button" id="cancelModal" class="btn light">Cancelar</button>
        <button class="btn primary" type="submit">Registrar pago</button>
      </div>
    </form>
  `);

  $('#cancelModal').onclick=closeModal;
  const form=$('#paymentForm');
  const sel=form.source;

  const sync=()=>{
    const o=sel.selectedOptions[0];
    if(o) form.amount.value=o.dataset.amount||'';
  };

  sel.onchange=sync;
  sync();

  form.onsubmit=async e=>{
    e.preventDefault();
    const fd=new FormData(form);
    const [type,id]=String(fd.get('source')).split(':');
    const btn=form.querySelector('button[type="submit"]');
    btn.disabled=true;
    const old=btn.textContent;
    btn.textContent='Registrando...';

    try{
      const {error}=await supabase.rpc('admin_finance_record_payment',{
        p_student_id:row.id,
        p_charge_id:type==='charge'?id:null,
        p_extra_concept_id:type==='extra'?id:null,
        p_amount:Number(fd.get('amount')),
        p_payment_method:fd.get('method'),
        p_paid_at:fd.get('date')
      });

      if(error) throw error;

      closeModal();
      toast('Pago registrado correctamente');
      void triggerFinanceWorker();
      paymentAdminCache=null;
      playerAdminCache=null;
      if(activeSection==='payments') await renderPayments('',true);
    }catch(ex){
      console.error('RECORD PAYMENT ERROR:',ex);
      toast(ex?.message||'No pudimos registrar el pago.','error');
    }finally{
      if(btn?.isConnected){
        btn.disabled=false;
        btn.textContent=old;
      }
    }
  };
}

async function openPaymentReview(row){
  try{
    const {data,error}=await supabase.rpc('admin_finance_get_pending_submissions',{
      p_student_id:row.id
    });

    if(error) throw error;
    const items=Array.isArray(data)?data:[];

    openModal(`Revisar pagos · ${row.first_name} ${row.last_name}`,`
      <div class="review-list">
        ${items.length?items.map(item=>`
          <div class="review-card" data-submission-id="${item.id}">
            <div class="review-card-head">
              <div>
                <div class="eyebrow purple">${item.source_kind==='batch'?'PAGO ENVIADO POR FAMILIA':'PAGO INFORMADO'}</div>
                <div class="review-amount">${money(item.amount)}</div>
                <div class="card-sub">${dateLabel(item.paid_at)} · ${esc(item.payment_method||'transferencia')}</div>
              </div>
              ${statusBadge('PENDIENTE','amber')}
            </div>

            <div class="review-section-title">Conceptos</div>
            <div class="review-items">
              ${(item.items||[]).length?(item.items||[]).map(detail=>`
                <div class="kpi-line">
                  <span>${esc(detail.concept)}</span>
                  <strong>${money(detail.amount)}</strong>
                </div>
              `).join(''):`<div class="kpi-line"><span>${esc(item.concept||'Pago informado')}</span><strong>${money(item.amount)}</strong></div>`}
            </div>

            <div class="review-section-title">Comprobantes</div>
            <div class="proof-buttons">
              ${(item.files||[]).length?(item.files||[]).map((file,index)=>`
                <button
                  class="btn light small review-proof"
                  data-submission="${item.id}"
                  data-file-index="${index}">
                  Ver comprobante ${index+1}
                </button>
              `).join(''):'<span class="section-note">Sin archivo adjunto.</span>'}
            </div>

            <div class="review-actions">
              <button class="btn danger review-reject" data-id="${item.id}">Rechazar</button>
              <button class="btn green review-approve" data-id="${item.id}">Aprobar pago</button>
            </div>
          </div>
        `).join(''):'<div class="empty">No hay pagos pendientes de revisión para este jugador.</div>'}
      </div>
    `);

    const itemMap=new Map(items.map(item=>[String(item.id),item]));

    $$('.review-proof').forEach(button=>{
      button.onclick=()=>{
        const item=itemMap.get(String(button.dataset.submission));
        const file=item?.files?.[Number(button.dataset.fileIndex)];
        if(file) openPaymentProof(file);
      };
    });

    const resolve=async(id,action)=>{
      const label=action==='approve'?'aprobar':'rechazar';
      if(!confirm(`¿Confirmás ${label} este pago?`)) return;

      const buttons=$$('.review-approve,.review-reject');
      buttons.forEach(b=>b.disabled=true);

      try{
        const {error}=await supabase.rpc('admin_finance_resolve_submission',{
          p_submission_id:id,
          p_action:action
        });
        if(error) throw error;

        toast(action==='approve'?'Pago aprobado correctamente':'Pago rechazado');
        if(action==='approve') void triggerFinanceWorker();
        paymentAdminCache=null;
        playerAdminCache=null;
        await openPaymentReview(row);
      }catch(ex){
        console.error('RESOLVE PAYMENT ERROR:',ex);
        toast(ex?.message||'No pudimos procesar el pago.','error');
        buttons.forEach(b=>b.disabled=false);
      }
    };

    $$('.review-approve').forEach(b=>b.onclick=()=>resolve(b.dataset.id,'approve'));
    $$('.review-reject').forEach(b=>b.onclick=()=>resolve(b.dataset.id,'reject'));

  }catch(ex){
    console.error('LOAD PAYMENT REVIEW ERROR:',ex);
    toast(ex?.message||'No pudimos cargar los pagos a revisar.','error');
  }
}

async function renderConcepts(){
  const [financeResult,paymentSettingsResult]=await Promise.all([
    supabase.rpc('admin_finance_get_settings',{}),
    supabase.rpc('admin_finance_get_payment_settings',{})
  ]);
  if(financeResult.error) throw financeResult.error;
  if(paymentSettingsResult.error) throw paymentSettingsResult.error;

  const d=financeResult.data||{};
  const ps=paymentSettingsResult.data||{};

  content.innerHTML=`
    <div class="grid-3">
      <div class="card">
        <div class="card-head"><h3>Actividades</h3><button class="btn primary small" id="newActivity">+ Agregar</button></div>
        ${(d.activities||[]).map(x=>`<div class="kpi-line"><span>${esc(x.name)} · ${money(x.amount)} · día ${x.billing_day}</span><button class="btn light small edit-activity" data-id="${x.id}">Editar</button></div>`).join('')}
      </div>
      <div class="card">
        <div class="card-head"><h3>Descuentos</h3><button class="btn primary small" id="newDiscount">+ Agregar</button></div>
        <div class="kpi-line"><span>SIN DESCUENTO</span><strong>0%</strong></div>
        ${(d.discounts||[]).map(x=>`<div class="kpi-line"><span>${esc(x.name)}</span><button class="btn light small edit-discount" data-id="${x.id}">${x.percentage}% · Editar</button></div>`).join('')}
      </div>
      <div class="card">
        <div class="card-head"><h3>Otros conceptos</h3><button class="btn primary small" id="newExtra">+ Agregar</button></div>
        ${(d.concepts||[]).map(x=>`<div class="kpi-line"><span>${esc(x.name)} · ${money(x.default_amount)}</span><button class="btn light small edit-extra" data-id="${x.id}">Editar</button></div>`).join('')}
      </div>
    </div>

    <div class="card" style="margin-top:18px">
      <div class="card-head">
        <div>
          <h3>Configuración de pagos</h3>
          <div class="card-sub">Datos que verá el adulto responsable al momento de pagar</div>
        </div>
      </div>

      <form id="paymentSettingsForm" class="form-grid">
        <label class="span-2" style="display:flex;align-items:center;gap:10px">
          <input type="checkbox" name="installments_enabled" ${ps.installments_enabled?'checked':''} style="width:auto">
          Habilitar opción “Pago en cuotas”
        </label>

        <label class="span-2">Link de pago en cuotas
          <input name="installments_url" placeholder="https://..." value="${esc(ps.installments_url||'')}">
        </label>

        <label>Banco
          <input name="bank_name" value="${esc(ps.bank_name||'')}">
        </label>

        <label>Titular de la cuenta
          <input name="account_holder" value="${esc(ps.account_holder||'')}">
        </label>

        <label>CUIT
          <input name="tax_id" value="${esc(ps.tax_id||'')}">
        </label>

        <label>Alias
          <input name="alias" value="${esc(ps.alias||'')}">
        </label>

        <label class="span-2">CBU
          <input name="cbu" value="${esc(ps.cbu||'')}">
        </label>

        <div class="form-actions span-2">
          <button class="btn primary">Guardar configuración de pagos</button>
        </div>
      </form>
    </div>
  `;

  $('#newActivity').onclick=()=>editConceptItem('activity');
  $('#newDiscount').onclick=()=>editConceptItem('discount');
  $('#newExtra').onclick=()=>editConceptItem('extra');
  $$('.edit-activity').forEach(b=>b.onclick=()=>editConceptItem('activity',(d.activities||[]).find(x=>x.id===b.dataset.id)));
  $$('.edit-discount').forEach(b=>b.onclick=()=>editConceptItem('discount',(d.discounts||[]).find(x=>x.id===b.dataset.id)));
  $$('.edit-extra').forEach(b=>b.onclick=()=>editConceptItem('extra',(d.concepts||[]).find(x=>x.id===b.dataset.id)));

  $('#paymentSettingsForm').onsubmit=async e=>{
    e.preventDefault();
    const fd=new FormData(e.target);
    const payload={
      p_installments_enabled:fd.get('installments_enabled')==='on',
      p_installments_url:String(fd.get('installments_url')||''),
      p_bank_name:String(fd.get('bank_name')||''),
      p_account_holder:String(fd.get('account_holder')||''),
      p_tax_id:String(fd.get('tax_id')||''),
      p_alias:String(fd.get('alias')||''),
      p_cbu:String(fd.get('cbu')||'')
    };
    const {error}=await supabase.rpc('admin_finance_save_payment_settings',payload);
    if(error){toast(error.message,'error');return;}
    toast('Configuración de pagos guardada');
    await renderConcepts();
  };
}
function editConceptItem(type,r=null){const map={activity:{title:'actividad',fields:`<label>Nombre<input name="name" required value="${esc(r?.name||'')}"></label><label>Valor mensual<input type="number" step="0.01" name="amount" required value="${r?.amount??''}"></label><label>Día de vencimiento<input type="number" min="1" max="28" name="day" value="${r?.billing_day??10}"></label>`},discount:{title:'descuento',fields:`<label>Nombre<input name="name" required value="${esc(r?.name||'')}"></label><label>Porcentaje<input type="number" min="0.01" max="100" step="0.01" name="percentage" value="${r?.percentage??''}"></label>`},extra:{title:'concepto',fields:`<label>Nombre<input name="name" required value="${esc(r?.name||'')}"></label><label>Valor<input type="number" step="0.01" name="amount" value="${r?.default_amount??''}"></label>`}};const cfg=map[type];openModal(`${r?'Editar':'Nuevo'} ${cfg.title}`,`<form id="conceptForm" class="form-grid">${cfg.fields}<div class="form-actions span-2">${r?'<button type="button" id="deleteConcept" class="btn danger">Eliminar</button>':''}<button type="button" id="cancelModal" class="btn light">Cancelar</button><button class="btn primary">Guardar</button></div></form>`);$('#cancelModal').onclick=closeModal;$('#conceptForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);let fn,p;if(type==='activity'){fn=r?'admin_finance_update_activity':'admin_finance_create_activity';p=r?{p_id:r.id,p_name:fd.get('name'),p_amount:Number(fd.get('amount')),p_billing_day:Number(fd.get('day'))}:{p_name:fd.get('name'),p_amount:Number(fd.get('amount')),p_billing_day:Number(fd.get('day'))};}else if(type==='discount'){fn=r?'admin_finance_update_discount':'admin_finance_create_discount';p=r?{p_id:r.id,p_name:fd.get('name'),p_percentage:Number(fd.get('percentage'))}:{p_name:fd.get('name'),p_percentage:Number(fd.get('percentage'))};}else{fn=r?'admin_finance_update_extra_concept':'admin_finance_create_extra_concept';p=r?{p_id:r.id,p_name:fd.get('name'),p_default_amount:Number(fd.get('amount'))}:{p_name:fd.get('name'),p_default_amount:Number(fd.get('amount'))};}const {error}=await supabase.rpc(fn,p);if(error){toast(error.message,'error');return;}closeModal();toast('Concepto guardado');renderConcepts();};if(r)$('#deleteConcept').onclick=async()=>{if(!confirm('¿Eliminar este concepto para usos futuros? El historial se conserva.'))return;const fn=type==='activity'?'admin_finance_delete_activity':type==='discount'?'admin_finance_delete_discount':'admin_finance_delete_extra_concept';const {error}=await supabase.rpc(fn,{p_id:r.id});if(error){toast(error.message,'error');return;}closeModal();toast('Concepto eliminado');renderConcepts();};}

async function renderExpenses(){const {data,error}=await supabase.rpc('admin_expenses_list',{p_limit:200,p_offset:0,p_from:null,p_to:null,p_category:null});if(error)throw new Error('Falta ejecutar el SQL web de gastos y balances.');const rows=data?.items||[];content.innerHTML=`<div class="toolbar"><button id="newExpense" class="btn primary">+ Registrar gasto</button></div><div class="metrics"><div class="metric red"><div class="label">Total mostrado</div><div class="value">${money(rows.reduce((a,b)=>a+Number(b.amount||0),0))}</div></div><div class="metric"><div class="label">Movimientos</div><div class="value">${rows.length}</div></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Fecha</th><th>Categoría</th><th>Descripción</th><th>Proveedor</th><th>Forma</th><th>Importe</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td>${dateLabel(r.expense_date)}</td><td>${statusBadge(r.category,'purple')}</td><td class="name-cell">${esc(r.description)}</td><td>${esc(r.supplier||'-')}</td><td>${esc(r.payment_method||'-')}</td><td class="money negative">${money(r.amount)}</td><td><button class="btn light small edit-expense" data-id="${r.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;$('#newExpense').onclick=()=>editExpense();$$('.edit-expense').forEach(b=>b.onclick=()=>editExpense(rows.find(r=>r.id===b.dataset.id)));}
function editExpense(r=null){const cats=['Alquiler','Sueldos','Servicios','Indumentaria','Material deportivo','Mantenimiento','Torneos y ligas','Transporte','Publicidad','Impuestos','Otros'];openModal(r?'Editar gasto':'Registrar gasto',`<form id="expenseForm" class="form-grid"><label>Fecha<input type="date" name="date" required value="${esc(r?.expense_date||new Date().toISOString().slice(0,10))}"></label><label>Categoría<select name="category">${cats.map(c=>`<option ${r?.category===c?'selected':''}>${c}</option>`).join('')}</select></label><label class="span-2">Descripción<input name="description" required value="${esc(r?.description||'')}"></label><label>Proveedor<input name="supplier" value="${esc(r?.supplier||'')}"></label><label>Forma de pago<select name="method"><option value="transferencia" ${r?.payment_method==='transferencia'?'selected':''}>Transferencia</option><option value="efectivo" ${r?.payment_method==='efectivo'?'selected':''}>Efectivo</option><option value="tarjeta" ${r?.payment_method==='tarjeta'?'selected':''}>Tarjeta</option><option value="otro" ${r?.payment_method==='otro'?'selected':''}>Otro</option></select></label><label>Importe<input type="number" step="0.01" name="amount" required value="${r?.amount??''}"></label><label class="span-2">Notas<textarea name="notes" rows="3">${esc(r?.notes||'')}</textarea></label><div class="form-actions span-2">${r?'<button type="button" id="deleteExpense" class="btn danger">Eliminar</button>':''}<button type="button" id="cancelModal" class="btn light">Cancelar</button><button class="btn primary">Guardar gasto</button></div></form>`);$('#cancelModal').onclick=closeModal;$('#expenseForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);const {error}=await supabase.rpc('admin_expense_save',{p_expense_id:r?.id||null,p_expense_date:fd.get('date'),p_category:fd.get('category'),p_description:fd.get('description'),p_amount:Number(fd.get('amount')),p_payment_method:fd.get('method'),p_supplier:fd.get('supplier'),p_notes:fd.get('notes')});if(error){toast(error.message,'error');return;}closeModal();toast('Gasto guardado');renderExpenses();};if(r)$('#deleteExpense').onclick=async()=>{if(!confirm('¿Eliminar este gasto?'))return;const {error}=await supabase.rpc('admin_expense_delete',{p_expense_id:r.id});if(error){toast(error.message,'error');return;}closeModal();toast('Gasto eliminado');renderExpenses();};}

async function renderBalances(){const {data,error}=await supabase.rpc('admin_web_financial_dashboard',{p_months:12});if(error)throw error;const d=data||{},k=d.kpis||{},months=d.monthly||[];content.innerHTML=`<div class="metrics"><div class="metric green"><div class="label">Ingresos período</div><div class="value">${money(k.income_period)}</div></div><div class="metric red"><div class="label">Egresos período</div><div class="value">${money(k.expenses_period)}</div></div><div class="metric brand"><div class="label">Resultado</div><div class="value">${money(k.net_period)}</div></div><div class="metric"><div class="label">Margen</div><div class="value">${Number(k.margin_pct||0).toLocaleString('es-AR',{maximumFractionDigits:1})}%</div></div></div><div class="grid-2"><div class="card"><h3>Resultado mensual</h3><div class="chart-wrap"><canvas id="balanceBar"></canvas></div></div><div class="card"><h3>Ingresos, gastos y resultado</h3><div class="chart-wrap"><canvas id="balanceLine"></canvas></div></div></div><div class="grid-2" style="margin-top:18px"><div class="card"><h3>Gastos por categoría</h3><div class="chart-wrap small"><canvas id="balanceExpenseCat"></canvas></div></div><div class="card"><h3>Lectura del negocio</h3><div class="kpi-line"><span>Promedio ingreso mensual</span><strong>${money(k.avg_income_month)}</strong></div><div class="kpi-line"><span>Promedio gasto mensual</span><strong>${money(k.avg_expenses_month)}</strong></div><div class="kpi-line"><span>Deuda total vencida</span><strong>${money(k.total_debt)}</strong></div><div class="kpi-line"><span>Ingreso mensual esperado</span><strong>${money(k.expected_monthly)}</strong></div><div class="kpi-line"><span>Resultado promedio mensual</span><strong>${money(Number(k.avg_income_month||0)-Number(k.avg_expenses_month||0))}</strong></div></div></div>`;charts.push(new Chart($('#balanceBar'),{type:'bar',data:{labels:months.map(x=>x.label),datasets:[{label:'Ingresos',data:months.map(x=>x.income),backgroundColor:'#E1262C'},{label:'Gastos',data:months.map(x=>x.expenses),backgroundColor:'#F4D000'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'}}}}));charts.push(new Chart($('#balanceLine'),{type:'line',data:{labels:months.map(x=>x.label),datasets:[{label:'Resultado',data:months.map(x=>x.net),borderColor:'#168A39',backgroundColor:'rgba(22,138,57,.12)',fill:true,tension:.3}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'}}}}));const cats=d.expense_categories||[];charts.push(new Chart($('#balanceExpenseCat'),{type:'bar',data:{labels:cats.map(x=>x.category),datasets:[{label:'Gastos',data:cats.map(x=>x.amount),backgroundColor:'#E1262C'}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}}));}

async function renderFiles(){
  const {data:template,error}=await supabase.rpc('medical_get_current_template',{});
  if(error) throw new Error('Falta ejecutar CATALUNA_PANEL_CONTROL_Y_DOCUMENTACION.sql en Supabase.');

  content.innerHTML=`
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <div>
            <h3>Modelo de ficha médica</h3>
            <div class="card-sub">Archivo que las familias pueden descargar desde DOCUMENTACIÓN Y CARNET.</div>
          </div>
        </div>

        ${template?.storage_ref?`
          <div class="summary-box">
            <strong>${esc(template.file_name||'Ficha médica')}</strong>
            <div class="card-sub">Modelo vigente</div>
          </div>
          <div class="form-actions" style="justify-content:flex-start">
            <button id="downloadMedicalTemplate" class="btn light">Descargar modelo actual</button>
          </div>
        `:`
          <div class="empty">Todavía no hay un modelo de ficha médica cargado.</div>
        `}

        <form id="medicalTemplateForm" class="form-stack" style="margin-top:18px">
          <label>Nuevo modelo de ficha médica
            <input id="medicalTemplateFile" type="file" accept=".pdf,image/jpeg,image/png" required>
          </label>
          <button class="btn primary" type="submit">Cargar / reemplazar modelo</button>
        </form>
        <p class="section-note">Se guarda en Storage privado. Formatos permitidos: PDF, JPG o PNG.</p>
      </div>

      <div class="card">
        <h3>Documentación de jugadores</h3>
        <p class="section-note">Las familias pueden ver su carnet, descargar el modelo de ficha médica, cargar la ficha completa y consultar el archivo vigente de cada jugador.</p>
        <button class="btn primary" onclick="document.querySelector('[data-section=players]').click()">Ver jugadores</button>
      </div>
    </div>
  `;

  if(template?.storage_ref){
    $('#downloadMedicalTemplate').onclick=async()=>{
      try{
        const url=await getPrivateFileUrl(template.storage_ref);
        window.open(url,'_blank','noopener');
      }catch(ex){
        toast(ex?.message||'No pudimos abrir el modelo.','error');
      }
    };
  }

  $('#medicalTemplateForm').onsubmit=async e=>{
    e.preventDefault();
    const input=$('#medicalTemplateFile');
    const file=input?.files?.[0];
    if(!file){toast('Seleccioná un archivo.','error');return;}

    const allowed=['application/pdf','image/jpeg','image/png'];
    if(!allowed.includes(file.type)){
      toast('El archivo debe ser PDF, JPG o PNG.','error');
      return;
    }

    const btn=e.currentTarget.querySelector('button[type="submit"]');
    btn.disabled=true;
    const oldText=btn.textContent;
    btn.textContent='Cargando...';

    try{
      const clean=String(file.name||'ficha-medica')
        .replace(/[^a-zA-Z0-9._-]+/g,'_')
        .replace(/_+/g,'_');
      const path=`templates/${Date.now()}-${clean}`;
      const upload=await supabase.storage
        .from('medical-files')
        .upload(path,file,{contentType:file.type,upsert:false});

      if(upload.error) throw upload.error;

      const storageRef=`storage://medical-files/${path}`;
      const saved=await supabase.rpc('admin_medical_save_template',{
        p_storage_ref:storageRef,
        p_file_name:file.name||'Ficha médica',
        p_mime_type:file.type||'application/octet-stream'
      });

      if(saved.error) throw saved.error;
      toast('Modelo de ficha médica actualizado.');
      await renderFiles();
    }catch(ex){
      console.error('MEDICAL TEMPLATE UPLOAD ERROR:',ex);
      toast(ex?.message||'No pudimos cargar el modelo.','error');
    }finally{
      if(btn?.isConnected){
        btn.disabled=false;
        btn.textContent=oldText;
      }
    }
  };
}

(async function boot(){
  try{ if(await verifyAdmin()) await showApp(); else { await supabase.auth.signOut(); loginView.classList.remove('hidden'); appView.classList.add('hidden'); } }
  catch(e){ console.error(e); }
})();
