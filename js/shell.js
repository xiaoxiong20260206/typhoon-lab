import {describe,beaufort,displayName,summaryName,formatWind} from './rules.js?v=b55dcb9a169f';
import {sourceLabel,sourceNote} from './provenance.js?v=b55dcb9a169f';

// Reuse the original controls: one ID, one handler and one simulation frame.
export function initShell({select}){
  if(new URLSearchParams(location.search).get('layout')==='classic')return {update(){},close(){}};
  const $=id=>document.getElementById(id),drawer=$('workspaceDrawer'),body=$('drawerBody');
  document.body.classList.add('immersive');
  const actions=$('sceneActions'),siteQuick=$('siteQuick'),fictional=$('fictionalScenarios');
  siteQuick.addEventListener('toggle',()=>actions.classList.toggle('site-menu-open',siteQuick.open));
  const fictionLabel=document.createElement('h3');fictionLabel.textContent='虚构演示 · 非实况';
  fictional.append(fictionLabel,$('cityDemoButton'),$('japanDemoButton'));
  siteQuick.addEventListener('click',event=>{
    if(event.target.closest('a,button')){
      siteQuick.open=false;siteQuick.querySelector('summary').focus({preventScroll:true});
    }
  },true);
  siteQuick.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&siteQuick.open){
      event.stopPropagation();siteQuick.open=false;siteQuick.querySelector('summary').focus();
    }
  });
  document.addEventListener('pointerdown',event=>{if(!siteQuick.contains(event.target))siteQuick.open=false;});
  const experiment=document.querySelector('.experiment-panel'),observation=document.querySelector('.observation-panel'),display=document.createElement('section');
  display.className='display-settings';
  for(const [title,selectors] of [['地图与图层',['.layer-toolbar']],['画质与声音',['.sound-controls']],['视图',['.view-toolbar','.map-navigation','#cinemaButton']],['资料',['#namesButton']]]){
    const section=document.createElement('section'),h=document.createElement('h3');h.textContent=title;section.append(h);
    for(const selector of selectors)section.append(document.querySelector(selector));display.append(section);
  }
  body.append(experiment,observation,display);
  const panels={experiment,observation,display},triggers={experiment:$('experimentButton'),observation:$('detailsButton'),display:$('displayButton')};
  Object.values(panels).forEach(p=>p.hidden=true);
  let opener=null;
  function close(){if(drawer.open)drawer.close();}
  function open(key){
    Object.entries(panels).forEach(([k,p])=>p.hidden=k!==key);
    drawer.dataset.panel=key;$('drawerTitle').textContent={experiment:'实验与系统',observation:'详细观测',display:'显示设置'}[key];
    Object.entries(triggers).forEach(([k,b])=>b.setAttribute('aria-expanded',String(k===key)));
    opener=triggers[key];drawer.showModal();document.dispatchEvent(new Event('lab:panel-open'));$('drawerClose').focus();
  }
  Object.entries(triggers).forEach(([key,button])=>button.addEventListener('click',()=>open(key)));
  $('drawerClose').addEventListener('click',close);
  drawer.addEventListener('click',e=>{if(e.target===drawer){const r=drawer.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
  drawer.addEventListener('close',()=>{Object.values(triggers).forEach(b=>b.setAttribute('aria-expanded','false'));opener?.focus();});
  // Close before another native dialog or map action is opened.
  for(const id of ['createButton','namesButton','cinemaButton'])$(id).addEventListener('click',close);
  $('namesDialog').addEventListener('close',()=>$('displayButton').focus());
  actions.prepend($('forgeButton'));document.querySelector('.sound-controls').prepend($('soundButton'));
  const cinemaHome=$('cinemaButton').parentElement;
  document.addEventListener('lab:cinema-change',()=>{(document.body.classList.contains('cinema')?actions:cinemaHome).append($('cinemaButton'));});
  $('forgeButton').textContent='＋ 创造台风';
  const advanced=document.createElement('details'),summary=document.createElement('summary'),grid=document.createElement('div');
  advanced.className='forge-advanced';summary.textContent='位置与强度 · 进阶设置';grid.className='forge-grid';advanced.append(summary,grid);
  for(const id of ['forgeWind','forgeLon','forgeLat','forgeSize'])grid.append($(id).closest('label'));
  $('forgeForm').insertBefore(advanced,$('forgePreview'));
  $('forgePick').addEventListener('click',()=>advanced.open=true);
  $('cameraSelect').addEventListener('change',e=>document.querySelector(`[data-view="${e.target.value}"]`).click());
  $('stormSwitcher').addEventListener('change',e=>select(Number(e.target.value)));
  let listSignature='';
  return {close,update(frame,selected){
    if(!frame.storms.length){
      $('summaryCategory').textContent='展示筛选';
      $('summaryName').textContent='当前时刻暂无展示系统';
      $('summaryNumbers').textContent='时间轴前后移动可查看其他阶段';
      $('summaryStatus').textContent='展示名单不会被自动改写';
      $('stormSwitcher').replaceChildren();
      listSignature='';
      return;
    }
    const s=frame.storms.find(s=>s.id===selected)||frame.storms[0],c=describe(s);
    $('summaryCategory').textContent=`${c.name} · ${sourceLabel(s)} / ${s.number||s.invest}${s.retired?' · 已停编':''}`;
    $('summaryCategory').style.color=c.color;$('summaryName').textContent=summaryName(s);
    $('summaryNumbers').textContent=`${s.status==='dissipated'?'—':s.infinite?'∞':beaufort(s.wind)} 级　${s.officialEnded?'—':formatWind(s.wind,s.infinite)} m/s　${s.pressure??'—'} hPa`;
    $('summaryStatus').textContent=`${s.officialEnded?'档案结束 · 无后续记录':s.official?'最佳路径 · 局地风雨为估算':s.status==='dissipated'?'已消散 · 可回放它的一生':s.onLand?'中心在陆地':s.retired?'温带气旋 · 风雨仍在持续':'西北太平洋 · 海上活动'} · ${sourceNote(s)}`;
    const signature=frame.storms.map(s=>`${s.id}:${s.name?.cn||s.number||s.invest}`).join('|');
    if(signature!==listSignature){$('stormSwitcher').replaceChildren(...frame.storms.map(s=>new Option(displayName(s)+(s.name?'':' · 未命名'),s.id)));listSignature=signature;}
    $('stormSwitcher').value=selected;
  }};
}
