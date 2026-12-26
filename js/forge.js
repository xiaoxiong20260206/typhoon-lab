import {$} from './panels.js?v=430e4f285216';
import {describe,beaufort,formatWind} from './rules.js?v=430e4f285216';
import {cleanCustomName,isCustomNameTaken,MAX_CUSTOM_NAME_LENGTH} from './naming.js?v=430e4f285216';

export function bindForge({create,onOpen,onPick}){
  const dialog=$('forgeDialog'),form=$('forgeForm');
  const api={picking:false,locate(lon,lat){
    api.picking=false;$('forgeLon').value=lon.toFixed(2);$('forgeLat').value=lat.toFixed(2);dialog.showModal();
  }};
  let nextDefaultName='',currentState=null;
  const syncNameMode=()=>{
    const custom=$('forgeNameMode').value==='custom',label=$('forgeCustomNameLabel'),input=$('forgeCustomName');
    label.hidden=!custom;input.required=false;input.setAttribute('aria-invalid','false');
    if(!custom){input.value='';$('forgeNameHint').textContent='按固定命名表领取；名称只在达到热带风暴且尚未命名时分配。';}
    else $('forgeNameHint').textContent=`已为你准备默认名称，可直接修改；留空会再次自动生成。最多 ${MAX_CUSTOM_NAME_LENGTH} 个字符，不占用官方 140 名命名表。`;
  };
  const preview=()=>{
    const infinite=$('forgePreset').value==='infinite',wind=infinite?75:Number($('forgeWind').value);
    const sst=Number($('forgeSst').value),shear=Number($('forgeShear').value);
    const category=describe({wind,infinite,status:'tropical'});
    const presets={INVEST:'9',TD:'14',TS:'20',STS:'28',TY:'35',STY:'45',SuperTY:'60',Infinite:'infinite'};
    const custom=$('forgeNameMode').value==='custom',customName=cleanCustomName($('forgeCustomName').value);
    $('forgePreset').value=presets[category.code];
    $('forgePreview').textContent=Number.isFinite(wind)&&wind>=1&&wind<=75&&Number.isFinite(sst)&&Number.isFinite(shear)
      ?custom
        ?`${category.name} · ${infinite?'∞':beaufort(wind)}级 · ${formatWind(wind,infinite)} m/s · 海温 ${sst}°C · 风切 ${shear} m/s。${customName?`名称「${customName}」将立即生效。`:`将自动使用「${nextDefaultName}」。`}`
        :`${category.name} · ${infinite?'∞':beaufort(wind)}级 · ${formatWind(wind,infinite)} m/s · 海温 ${sst}°C · 风切 ${shear} m/s。${infinite||wind>=17.2?'创建时按固定表命名。':'未命名，增强到热带风暴时才领取名字。'}`
      :'请输入 1—75 m/s 的初始风速。';
  };
  $('forgeButton').addEventListener('click',()=>{
    const state=onOpen();currentState=state;api.picking=false;
    $('forgeScenario').value=state.scenario;$('forgeSize').value=state.env.size;
    $('forgeSst').value=state.env.sst;$('forgeShear').value=state.env.shear;nextDefaultName=state.nextName||'';
    $('forgeNameMode').value='custom';$('forgeCustomName').value=nextDefaultName;
    $('forgeTime').textContent=`在 +${Math.floor(state.hour)}h 加入新系统。此前历史不变，此后的演化重新计算。`;
    $('forgeError').textContent='';syncNameMode();preview();dialog.showModal();
  });
  $('closeForge').addEventListener('click',()=>dialog.close());
  $('forgeWind').addEventListener('input',preview);
  $('forgeSst').addEventListener('input',preview);
  $('forgeShear').addEventListener('input',preview);
  $('forgeCustomName').addEventListener('input',e=>{e.target.setAttribute('aria-invalid','false');preview();});
  $('forgeNameMode').addEventListener('change',()=>{syncNameMode();$('forgeError').textContent='';preview();if($('forgeNameMode').value==='custom')$('forgeCustomName').focus();});
  $('forgePreset').addEventListener('change',e=>{
    const infinite=e.target.value==='infinite';
    $('forgeWind').disabled=infinite;
    $('forgeWind').value=infinite?'75':e.target.value;
    preview();
  });
  $('forgePick').addEventListener('click',()=>{api.picking=true;dialog.close();onPick();});
  form.addEventListener('submit',e=>{
    e.preventDefault();
    if(!form.reportValidity())return;
    const lon=Number($('forgeLon').value),lat=Number($('forgeLat').value);
    const nameMode=$('forgeNameMode').value;
    const customName=nameMode==='custom'?cleanCustomName($('forgeCustomName').value):'';
    if(nameMode==='custom'&&customName&&isCustomNameTaken(customName,currentState?.history)){
      $('forgeCustomName').setAttribute('aria-invalid','true');$('forgeError').textContent='这个名称已经属于另一个自建台风，请换一个名称。';$('forgeCustomName').focus();return;
    }
    const infinite=$('forgePreset').value==='infinite';
    if(create(lon,lat,{wind:Number($('forgeWind').value),infinite,size:Number($('forgeSize').value),sst:Number($('forgeSst').value),shear:Number($('forgeShear').value),scenario:$('forgeScenario').value,nameMode,customName})){
      dialog.close();api.picking=false;
    }else $('forgeError').textContent='无法创建：请检查数值范围，并将出生点放在海面上。';
  });
  return api;
}
