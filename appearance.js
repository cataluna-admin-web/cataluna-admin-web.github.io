const SPRITE='data:image/webp;base64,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';
export const ICONS=[
 {id:'original',name:'Escudo original',description:'Identidad habitual de Cataluña'},
 {id:'christmas',name:'Navidad',description:'Gorro de Papá Noel'},
 {id:'argentina',name:'Fechas patrias',description:'25 de Mayo y 9 de Julio · celeste, blanco y C dorada'},
 {id:'new_year',name:'Año Nuevo',description:'Fuegos artificiales'},
 {id:'anniversary',name:'Aniversario',description:'Gorro de cumpleaños y confeti'}
];
export function createAppearanceModule({supabase,content,$,$$,esc,toast}){
 let state=null,selected='original',busy=false;
 const valid=id=>ICONS.some(i=>i.id===id);
 const label=id=>ICONS.find(i=>i.id===id)?.name||'Escudo original';
 function draw(){
  content.innerHTML='<div class="card"><h2>Apariencia de la app</h2><p class="section-note">Elegí el icono de Cataluña para la próxima festividad. Podés volver al escudo original en cualquier momento.</p><p><strong>Configuración guardada:</strong> '+esc(label(state.selected_icon))+'</p><p class="section-note">'+(state.native_enabled?'Los dispositivos compatibles consultarán la selección al abrir la app.':'Preparación para la próxima build. La selección se guarda, pero todavía no modifica los iconos de los teléfonos.')+'</p></div><div class="card" style="margin-top:14px"><h3>Elegir icono</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">'+ICONS.map((i,n)=>'<label style="display:flex;align-items:center;gap:12px;border:1px solid #ddd;border-radius:12px;padding:14px;cursor:pointer;background:#fff;color:#111"><input type="radio" name="appearanceIcon" value="'+i.id+'" '+(selected===i.id?'checked':'')+' '+(busy?'disabled':'')+'><span aria-hidden="true" style="display:block;flex:0 0 48px;height:48px;background-image:url('+SPRITE+');background-size:240px 48px;background-position:-'+n*48+'px 0;background-repeat:no-repeat"></span><span><strong>'+esc(i.name)+'</strong><br><small>'+esc(i.description)+'</small></span></label>').join('')+'</div><p id="appearancePreview" style="margin-top:16px"><strong>Vista previa:</strong> '+esc(label(selected))+'</p><div class="form-actions"><button class="btn primary" id="appearanceSave" '+(busy||selected===state.selected_icon?'disabled':'')+'>'+(busy?'Guardando...':'Guardar selección')+'</button><button class="btn light" id="appearanceOriginal" '+(busy?'disabled':'')+'>Restablecer original</button><button class="btn light" id="appearanceDiscard" '+(busy?'disabled':'')+'>Descartar cambios</button></div></div>';
  $$('input[name="appearanceIcon"]',content).forEach(el=>el.onchange=()=>{if(valid(el.value)){selected=el.value;draw();}});
  $('#appearanceOriginal').onclick=()=>{selected='original';draw();};
  $('#appearanceDiscard').onclick=()=>{selected=state.selected_icon;draw();};
  $('#appearanceSave').onclick=save;
 }
 async function save(){
  if(busy||!valid(selected)||selected===state.selected_icon)return;
  if(!confirm('¿Guardar '+label(selected)+' como icono seleccionado? '+(state.native_enabled?'':'No cambiará los teléfonos hasta la activación de la función nativa.')))return;
  const next=selected;busy=true;draw();
  try{
   const {data,error}=await supabase.rpc('admin_app_appearance_set',{p_icon:next,p_revision:state.revision});
   if(error)throw error;
   if(!data||!valid(data.selected_icon))throw Error('Respuesta inválida');
   state=data;selected=data.selected_icon;toast(data.native_enabled?'Configuración actualizada':'Selección guardada para la próxima build');
  }catch(ex){toast(ex.message?.includes('appearance_conflict')?'Otro administrador modificó la selección. Volvé a abrir esta sección antes de guardar.':ex.message||'No se pudo guardar','error');}
  finally{busy=false;if($('#appearanceSave'))draw();}
 }
 async function render(){
  const {data,error}=await supabase.rpc('admin_app_appearance_get');
  if(error)throw error;
  if(!data||!valid(data.selected_icon))throw Error('No se pudo consultar la apariencia');
  state=data;selected=data.selected_icon;draw();
 }
 return {render};
}
