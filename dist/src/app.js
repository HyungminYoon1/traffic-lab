import {createWorld,parameters,step,metrics,brakeCar,LENGTH,DT} from "./model.js";
import {MISSIONS,createChallenge,intervene,advanceChallenge,windowMetrics,evaluateTargets} from "./challenge.js";
import {expose,tool,number,canvasPointer,clamp} from "./ui.js";
import {policyFromRun,parsePolicy,createReplay,advanceReplay,MAX_POLICY_BYTES} from "./policy.js";
import {STORE_KEY,readPolicies,savePolicy,deletePolicy,clearPolicies,withPolicyLock} from "./storage.js";
const $=s=>document.querySelector(s),road=$("#road"),ctx=road.getContext("2d"),chart=$("#chart"),graph=chart.getContext("2d");
let run=createChallenge(),world=run.world,selected=0,running=false,pace=4,last=0,accumulator=0;
let replay=null,saved=[],importGeneration=0;

function confirmRemoval(message, remove, label = "전체 삭제") {
  if (!window.HTMLDialogElement?.prototype.showModal) {
    if (window.confirm(message)) remove();
    return;
  }
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "removal-question");
  const question = document.createElement("p");
  question.id = "removal-question";
  question.textContent = message;
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "취소";
  cancel.autofocus = true;
  cancel.onclick = () => dialog.close();
  const accept = document.createElement("button");
  accept.type = "button";
  accept.textContent = label;
  accept.onclick = () => { dialog.close(); remove(); };
  dialog.append(question, cancel, accept);
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.showModal();
}

function deviceStorage(){try{return window.localStorage;}catch{throw new RangeError("기기 저장소를 사용할 수 없습니다");}}
function describeAction(a){
  return `${Math.round(a.tick*DT*10)/10}초에 ${a.speed} km/h · 차간 ${a.timeGap}초 · ${a.duration}초간`;
}
function showPolicyDetails(){
  const entry=saved[$("#savedPolicies").selectedIndex];
  $("#savedDetails").textContent=entry ? entry.policy.actions.map(describeAction).join(" → ")||"개입 없음" : "";
}
$("#savedPolicies").addEventListener("change",showPolicyDetails);
function refreshPolicies(preferred){
  const list=$("#savedPolicies"),previous=preferred??saved[list.selectedIndex]?.policy;list.replaceChildren();saved=[];
  try{saved=readPolicies(deviceStorage());$("#clearPolicies").disabled=!saved.length;}catch(error){
    const blocked=error?.name==="SecurityError"||error?.message==="기기 저장소를 사용할 수 없습니다";
    $("#clearPolicies").disabled=blocked;
    announce(blocked?"기기 저장이 차단됐습니다. 권한을 확인하거나 현재 개입을 내보내세요.":"저장 데이터를 읽을 수 없습니다. 저장 형식을 확인하세요.");
  }
  saved.forEach(({policy},i)=>{
    const option=document.createElement("option"),first=policy.actions[0];
    const mission=MISSIONS.find(m=>m.id===policy.mission);
    option.value=i;
    option.textContent=`${i+1}. ${mission?.name??policy.mission} · ${first?describeAction(first):"개입 없음"} · 시드 ${policy.seed} · 개입 ${policy.actions.length}개`;
    list.append(option);
  });
  if(!saved.length){const option=document.createElement("option");option.textContent="저장 정책 없음";option.value="";list.append(option);}
  else if(previous){
    const match=saved.findIndex(e=>JSON.stringify(e.policy)===JSON.stringify(previous));
    if(match>=0)list.selectedIndex=match;
  }
  showPolicyDetails();
  $("#savedCount").textContent=`${saved.length} / 10개`;
  for(const id of ["replayPolicy","exportSaved","deletePolicy"])$("#"+id).disabled=!saved.length;
}
function selectedPolicy(){const e=saved[Number($("#savedPolicies").value)];if(!e)throw new RangeError("저장 정책을 선택하세요");return e.policy;}
function updatePolicies(action) {
  return withPolicyLock(()=>guard(action));
}
function saveCurrent(){
  const policy=policyFromRun(run),independent=!!run?.done&&run.result.success&&!replay;
  updatePolicies(()=>{
    let result;
    try {
      result=savePolicy(deviceStorage(),policy,independent);
    } catch(error) {
      if(error?.name==="QuotaExceededError"){
        announce("저장 공간이 부족합니다. 현재 개입을 파일로 내보내세요.");
      } else if(error?.name==="SecurityError"||error?.message==="기기 저장소를 사용할 수 없습니다"){
        announce("브라우저에서 저장을 차단했습니다. 저장 권한을 확인하거나 현재 개입을 내보내세요.");
      } else {
        announce(error instanceof RangeError ? error.message : "정책을 저장하지 못했습니다. 현재 개입을 파일로 내보내세요.");
      }
      return;
    }
    refreshPolicies(policy);announce(result.summaryWritten?"정책 저장됨":"정책 저장됨 · 완료 요약 갱신 불가");
  });
}
function mayLeaveRun(message){
  if(!run?.log.length || replay)return true;
  const current=JSON.stringify(policyFromRun(run));
  return saved.some(entry=>JSON.stringify(entry.policy)===current) || confirm(message);
}
function startReplay(){
  if(!mayLeaveRun("정책을 재생하면 저장하지 않은 개입 기록이 사라집니다. 재생할까요?"))return;
  const next=createReplay(selectedPolicy());replay=next;run=next.run;world=run.world;selected=0;running=false;accumulator=0;
  $("#mission").value=run.mission.id;$("#seed").value=run.seed;sync();render();announce("정책 재생 준비 · 재생 또는 10초 진행");
}
function exportPolicy(policy){
  const blob=new Blob([JSON.stringify(policy,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=`traffic-${policy.mission}-${policy.seed}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);announce("정책 내보냄");
}
function announce(message){$("#status").textContent=message;}
function prepare(id=$("#mission").value,seed=Number($("#seed").value)) {
  const next=createChallenge(id,seed);
  if(!mayLeaveRun("새 도전을 시작하면 저장하지 않은 개입 기록이 사라집니다. 시작할까요?")){
    $("#mission").value=run.mission.id;
    $("#seed").value=run.seed;
    announce("기존 도전과 개입 기록을 유지했습니다.");
    return summary();
  }
  replay=null;run=next;world=run.world;selected=0;running=false;accumulator=0;
  $("#mission").value=id;$("#seed").value=seed;sync();render();
  announce("도전 준비됨");
  return summary();
}
function enterFree(input={}) {
  const next=createWorld(input);replay=null;run=null;world=next;selected=0;running=false;accumulator=0;sync();render();
  announce("자유 실험");return summary();
}
function configure(input) {
  if(run) throw new RangeError("도로 조건 변경은 자유 실험에서 가능합니다. 도전에서는 예산 개입을 사용하세요.");
  const p=parameters({...world.p,...input});
  if(p.count!==world.p.count) {world=createWorld(p);selected=0;} else world.p=p;
  sync(); render(); return summary();
}
function summary(){const m=metrics(world);return {mode:replay?"replay":run?"challenge":"free",running,time:Number(world.time.toFixed(2)),...world.p,selected,braking:world.brake?.index??null,averageSpeed:m.speed,slow:m.slow,flow:m.flow,passes:world.passes,
  challenge:run?{id:run.mission.id,seed:run.seed,remaining:run.mission.budget-run.spent,active:run.active,done:run.done,checkpoint:run.checkpoint,measured:windowMetrics(run),result:run.result}:null};}
function sync(){
  $("#count").value=world.p.count;$("#speed").value=world.p.speed;$("#timeGap").value=world.p.timeGap;
  $("#countOut").textContent=world.p.count+"대";$("#speedOut").textContent=world.p.speed+" km/h";$("#gapOut").textContent=world.p.timeGap.toFixed(1)+"초";
  $("#selectedCar").textContent=String(selected+1).padStart(2,"0");$("#play").textContent=running?"일시 정지":"재생";
  for(const key of ["count","speed","timeGap","brake","free","dense"]) $("#"+key).disabled=!!run;
  $("#challengePanel").hidden=!run;$("#freeSettings").hidden=!!run;
  $(".policy-controls").hidden=!run;
  $("#saveCurrent").disabled=!run?.log.length;$("#exportCurrent").disabled=!run?.log.length;
  $("#challengeMode").setAttribute("aria-pressed",String(!!run));$("#freeMode").setAttribute("aria-pressed",String(!run));
  $("#play").disabled=!!run?.done;$("#advance").disabled=!!run?.done;
  $("#road").setAttribute("aria-label",run?"원형 도로. 클릭으로 차량 선택. 방향키로 선택을 바꿀 수 있습니다. 제동 사건은 도전 일정에 따라 발생합니다.":"원형 도로. 클릭 또는 Enter로 차량 급제동. 방향키로 차량 선택.");
  $("#roadHelp").textContent=run?"차량 클릭·방향키로 선택 / 사건은 일정에 따라 자동 발생":"차량 클릭·Enter로 급제동 / 방향키로 선택";
}
function brake(index=selected) {
  if(run) throw new RangeError("도전의 급제동은 정해진 사건 일정에 따릅니다.");
  brakeCar(world,index);selected=index;sync();render();
  announce(`${index+1}번 차량 · 3초 제동`);
  return summary();
}
function render(){
  const m=metrics(world);$("#meanSpeed").textContent=m.speed.toFixed(1);$("#slowCars").textContent=m.slow;$("#flow").textContent=Math.round(m.flow).toLocaleString("ko-KR");$("#time").textContent=world.time.toFixed(1);
  renderChallenge();
  ctx.clearRect(0,0,920,620);ctx.save();ctx.translate(460,310);ctx.scale(1,.76);
  ctx.beginPath();ctx.arc(0,0,248,0,Math.PI*2);ctx.strokeStyle="#282e31";ctx.lineWidth=46;ctx.stroke();
  ctx.beginPath();ctx.arc(0,0,248,0,Math.PI*2);ctx.strokeStyle="#bec5bf";ctx.lineWidth=2;ctx.setLineDash([12,13]);ctx.stroke();ctx.setLineDash([]);
  if(world.zone){ctx.beginPath();ctx.arc(0,0,248,world.zone.start/LENGTH*Math.PI*2-Math.PI/2,world.zone.end/LENGTH*Math.PI*2-Math.PI/2);ctx.strokeStyle="#ef9761";ctx.lineWidth=49;ctx.stroke();}
  ctx.beginPath();ctx.moveTo(0,-274);ctx.lineTo(0,-225);ctx.strokeStyle="#f2cb43";ctx.lineWidth=4;ctx.stroke();
  for(let i=0;i<world.cars.length;i++){
    const c=world.cars[i],angle=c.x/LENGTH*Math.PI*2-Math.PI/2,active=world.brake?.index===i;
    ctx.save();ctx.rotate(angle);ctx.translate(248,0);ctx.rotate(Math.PI/2);
    ctx.fillStyle=active?"#cf3543":c.v<2?"#dc7049":`hsl(${clamp(c.v/(world.p.speed/3.6),0,1)*180+20} 55% 62%)`;
    if(i===selected){ctx.strokeStyle="#f2cb43";ctx.lineWidth=3;ctx.strokeRect(-7,-14,14,28);}
    ctx.fillRect(-5,-11,10,22);ctx.fillStyle="#202a2f";ctx.fillRect(-3,-6,6,4);ctx.restore();
  }
  ctx.restore();ctx.textAlign="center";ctx.fillStyle="#28352d";ctx.font="800 56px system-ui";ctx.fillText(m.speed.toFixed(1),460,295);ctx.font="18px system-ui";ctx.fillStyle="#717b73";ctx.fillText("km/h · 평균 속도",460,330);ctx.font="13px system-ui";ctx.fillText(world.zone?`420–580 m · ${world.zone.speed} km/h 병목`:"차량은 시계 방향으로 이동",460,365);
  graph.clearRect(0,0,920,160);graph.font="11px system-ui";graph.textAlign="right";
  for(let v=0;v<=120;v+=40){const y=137-v;graph.strokeStyle="#e5e8df";graph.beginPath();graph.moveTo(40,y);graph.lineTo(910,y);graph.stroke();graph.fillStyle="#7a847a";graph.fillText(v,31,y+4);}
  if(world.history.length){const first=world.history[0].time;
    for(const [history,color] of [[run?.baseline.history,"#9ba4a0"],[world.history,"#b78e16"]]){if(!history)continue;graph.strokeStyle=color;graph.lineWidth=2.5;graph.beginPath();history.forEach((p,i)=>{const x=40+(p.time-first)/120*870,y=137-p.speed;i?graph.lineTo(x,y):graph.moveTo(x,y);});graph.stroke();}}
}
function renderChallenge(){
  if(!run) return;
  const {mission}=run,m=windowMetrics(run),grade=run.result??evaluateTargets(mission.targets,m),time=run.tick*.05;
  $("#missionTitle").textContent=mission.name;$("#missionDescription").textContent=mission.description;
  $("#progress").value=time;$("#progress").max=mission.duration;
  $("#progressText").textContent=`${time.toFixed(1)} / ${mission.duration}초`;
  $("#initialConditions").textContent=`시드 ${run.seed} · ${mission.p.count}대 · 희망 ${mission.p.speed} km/h · 차간 ${mission.p.timeGap}초 / 출발 평균 ${run.initial.speed.toFixed(1)} km/h, 흐름 ${run.initial.flow.toFixed(0)}대/시간`;
  $("#budget").textContent=`${mission.budget-run.spent} / ${mission.budget}점 남음`;
  $("#activePolicy").textContent=run.active?`${run.active.speed} km/h · ${run.active.timeGap}초 / ${Math.max(0,run.active.untilTick*.05-time).toFixed(1)}초 뒤 원래 조건 복귀`:"개입 없음 · 원래 도로 조건";
  const cost=Number($("#duration").value)/30;$("#applyPolicy").disabled=!!replay||run.done||!!run.active||run.spent+cost>mission.budget;
  $("#applyPolicy").textContent=`${$("#duration").value}초 개입 · ${cost}점 사용`;
  $("#windowLabel").textContent=`${run.done?"최종":"최근"} ${m.seconds.toFixed(1)}초 · ${replay?"정책 재생":"직접 개입"}`;
  for(const [key,places] of [["speed",1],["flow",0],["spread",1],["slow",1],["passes",0],["detectorFlow",0],["stopped",1],["loss",1]]){
    $("#trial"+key).textContent=m[key].toFixed(places);$("#base"+key).textContent=m["base"+key[0].toUpperCase()+key.slice(1)].toFixed(places);
  }
  $("#detector").textContent=`시작점 누적 통과: 내 도로 ${world.passes}대 / 무개입 ${run.baseline.passes}대`;
  const delta=(a,b)=>`${a-b>=0?"+":""}${(a-b).toFixed(1)}`;
  $("#intervalFeedback").textContent=m.seconds?`무개입 대비: 검지기 ${delta(m.passes,m.basePasses)}대 · 정지 ${delta(m.stopped,m.baseStopped)}대·초 · 시간 손실 ${delta(m.loss,m.baseLoss)}대·초`:"구간 측정 대기";
  $("#outcome").textContent=run.done?(grade.success?"목표 달성":"종료 · 목표 미달"):"평가 중";
  $("#outcome").dataset.success=String(run.done&&grade.success);
  const cp=mission.checkpoint,measured=run.checkpoint;
  $("#checkpointGoal").textContent=`${cp.at}초 중간 검사 · 직전 20초 흐름 ≥ ${cp.flow}, 속도 편차 ≤ ${cp.spread} km/h: ${measured?`${measured.pass?"통과":"미달"} (${measured.flow.toFixed(0)} / ${measured.spread.toFixed(1)})`:"대기"}`;
  for(const goal of grade.goals){const el=$("#goal"+goal.key);el.textContent=`${goal.label} ${goal.key==="spread"?"≤":"≥"} ${goal.target} ${goal.unit} · 현재 ${Number.isFinite(goal.value)?goal.value.toFixed(1):"—"} (${goal.pass?"충족":m.seconds<60?"집계 중":"미달"})`;el.dataset.pass=String(goal.pass);}
  $("#events").textContent=run.events.map((e,i)=>`${i<run.eventIndex?"✓":"○"} ${e.at}초 ${e.type==="brake"?`${e.index+1}번 차량 제동`:e.type==="zone"?"35 km/h 병목 시작":"병목 해제"}`).join(" → ");
  $("#policyLog").textContent=run.log.length?run.log.map(p=>`${p.start.toFixed(0)}초: ${p.speed} km/h·${p.timeGap}초 (${p.duration}초/${p.cost}점)`).join(" → "):"사용한 개입 없음";
}
function advanceOne(){
  if(run){const wasDone=run.done;if(replay)advanceReplay(replay);else advanceChallenge(run);world=run.world;if(run.done&&!wasDone){running=false;accumulator=0;sync();announce(run.result.success?"목표 달성":"종료 · 목표 미달");
    if(run.result.success&&!replay){
      const policy=policyFromRun(run);
      updatePolicies(()=>{try{const result=savePolicy(deviceStorage(),policy,true);refreshPolicies();announce(`직접 완료 ${result.completed} / 3 · 정책 저장됨${result.summaryWritten?"":" · 완료 요약 갱신 불가"}`);}catch{announce("목표 달성 · 완료 저장 불가. 저장 공간을 확인하세요.");}});
    }
  }}
  else step(world);
}
function applyPolicy(input={speed:Number($("#policySpeed").value),timeGap:Number($("#policyGap").value),duration:Number($("#duration").value)}){
  if(!run)throw new RangeError("도전을 먼저 준비하세요.");if(replay)throw new RangeError("정책 재생 중에는 개입할 수 없습니다");intervene(run,input);sync();render();announce("개입 적용됨");return summary();
}
function guard(action){try{return action();}catch(error){announce(error.message);}}
for(const key of ["count","speed","timeGap"]) $("#"+key).addEventListener("input",e=>configure({[key]:Number(e.target.value)}));
$("#free").addEventListener("click",()=>enterFree({count:18,speed:100,timeGap:1.4}));
$("#dense").addEventListener("click",()=>enterFree({count:52,speed:100,timeGap:1.2}));
for(const mission of MISSIONS){const option=document.createElement("option");option.value=mission.id;option.textContent=mission.name;$("#mission").append(option);}
$("#mission-setup").addEventListener("submit",event=>{
  event.preventDefault();
  guard(()=>prepare());
});
$("#challengeMode").addEventListener("click",()=>{if(!run)guard(()=>prepare());});
$("#freeMode").addEventListener("click",()=>guard(()=>{
  if(!run)return;
  if(!mayLeaveRun("자유 실험으로 이동하면 저장하지 않은 개입 기록이 사라집니다. 이동할까요?"))return;
  enterFree();
}));
$("#applyPolicy").addEventListener("click",()=>guard(()=>applyPolicy()));$("#duration").addEventListener("change",()=>renderChallenge());
$("#advance").addEventListener("click",()=>{running=false;accumulator=0;for(let i=0;i<200;i++)advanceOne();sync();render();});
$("#pace").addEventListener("change",e=>pace=Number(e.target.value));
$("#play").addEventListener("click",()=>{running=!running;accumulator=0;sync();});
$("#reset").addEventListener("click",()=>run?prepare(run.mission.id,run.seed):enterFree(world.p));
$("#saveCurrent").addEventListener("click",()=>guard(saveCurrent));
$("#replayPolicy").addEventListener("click",()=>guard(startReplay));
$("#exportCurrent").addEventListener("click",()=>guard(()=>exportPolicy(policyFromRun(run))));
$("#exportSaved").addEventListener("click",()=>guard(()=>exportPolicy(selectedPolicy())));
$("#deletePolicy").addEventListener("click", event =>{
  event.currentTarget.focus({preventScroll:true});
  const list=$("#savedPolicies"),index=list.selectedIndex,displayed=saved;
  if(!displayed[index])return;
  confirmRemoval(`${list.options[index].textContent} 정책을 지울까요?`,()=>updatePolicies(()=>{
    let result;
    try{result=deletePolicy(deviceStorage(),index,displayed);}
    finally{refreshPolicies();}
    announce(result.summaryWritten?"정책 삭제됨":"정책 삭제됨 · 완료 요약 갱신 불가");
  }),"선택 삭제");
});
function refreshOnChange() {
  try {
    if (JSON.stringify(readPolicies(deviceStorage())) !== JSON.stringify(saved)) refreshPolicies();
  } catch { refreshPolicies(); }
}
window.addEventListener("storage", e => { if (e.key === STORE_KEY || e.key === null) refreshOnChange(); });
window.addEventListener("focus", refreshOnChange);
window.addEventListener("pageshow", refreshOnChange);
$("#clearPolicies").addEventListener("click", event => guard(() => {
  event.currentTarget.focus({preventScroll:true});
  const storage = deviceStorage();
  const snapshot = storage.getItem(STORE_KEY);
  const changed = () => {
    refreshPolicies();
    announce("저장 목록이 바뀌었습니다. 다시 확인한 뒤 삭제하세요.");
  };
  let current;
  try { current = readPolicies(storage); } catch { current = null; }
  if (current && JSON.stringify(current) !== JSON.stringify(saved)) return changed();
  const description = current ? "저장 정책 " + current.length + "개와 완료 기록" : "읽을 수 없는 저장 정책과 완료 기록";
  const message = current?.length === 0 ? "진행 중인 가져오기를 취소하고 완료 기록을 지울까요?" : description + "을 모두 지울까요?";
  confirmRemoval(message, () => {
    importGeneration++;
    updatePolicies(() => {
      if (storage.getItem(STORE_KEY) !== snapshot) return changed();
      const ok = clearPolicies(storage);
      refreshPolicies();
      announce(ok ? "저장 정책·완료 기록 삭제됨" : "저장 정책 삭제됨 · 완료 요약 삭제 불가");
    });
  });
}));
$("#importPolicy").addEventListener("change",async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  const generation=importGeneration;
  $("#clearPolicies").disabled=false;
  try{if(file.size>MAX_POLICY_BYTES)throw new RangeError("정책 파일은 4 KB 이하입니다");const text=await file.text();if(generation!==importGeneration)return;const policy=parsePolicy(text);await withPolicyLock(()=>{if(generation!==importGeneration)return;const result=savePolicy(deviceStorage(),policy);refreshPolicies(policy);announce(result.summaryWritten?"정책 가져옴":"정책 가져옴 · 완료 요약 갱신 불가");});}catch{if(generation===importGeneration)announce("가져오기 실패 · 형식·크기·예산·저장 공간을 확인하세요");}
  finally{if(!saved.length&&generation===importGeneration)$("#clearPolicies").disabled=true;}
});
window.addEventListener("pagehide",()=>{importGeneration++;});
$("#brake").addEventListener("click",()=>brake());
road.addEventListener("click",event=>{const p=canvasPointer(road,event),angle=(Math.atan2((p.y-310)/.76,p.x-460)+Math.PI/2+Math.PI*2)%(Math.PI*2),position=angle/(Math.PI*2)*LENGTH;
  let distance=Infinity,index=0;world.cars.forEach((c,i)=>{const d=Math.min(Math.abs(c.x-position),LENGTH-Math.abs(c.x-position));if(d<distance){distance=d;index=i;}});if(run){selected=index;sync();render();}else brake(index);});
road.addEventListener("keydown",e=>{
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if(e.key==="Enter"&&!run){e.preventDefault();brake();}else if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();selected=(selected+(e.key==="ArrowRight"?1:world.cars.length-1))%world.cars.length;sync();render();}});
document.addEventListener("visibilitychange",()=>{if(document.hidden){running=false;accumulator=0;sync();}});
function frame(now){if(running){accumulator+=Math.min(.1,(now-last)/1000)*pace;let n=0;while(running&&accumulator>=.05&&n++<20){advanceOne();accumulator=Math.max(0,accumulator-.05);}render();}last=now;requestAnimationFrame(frame);}
sync();refreshPolicies();render();requestAnimationFrame(frame);
expose([
  tool("read_traffic_state","Read current controls and computed traffic metrics; no external data.",{},()=>summary(),true),
  tool("configure_traffic","Set bounded traffic conditions using the same controls as the page.",{count:{type:"integer",minimum:12,maximum:60},speed:{type:"number",minimum:60,maximum:120},timeGap:{type:"number",minimum:.7,maximum:2.5}},input=>configure(input)),
  tool("brake_traffic_car","Apply the page's three-second brake in free experiment only.",{index:{type:"integer",minimum:0,maximum:59}},input=>{number(input.index,0,world.cars.length-1,"index");return brake(input.index);}),
  tool("prepare_traffic_challenge","Prepare a paused seeded mission; replaces the current transient run.",{id:{type:"string",enum:MISSIONS.map(m=>m.id)},seed:{type:"integer",minimum:1,maximum:9999}},input=>prepare(input.id??"wave",input.seed??4)),
  tool("intervene_traffic","Apply the same budgeted, temporary policy as the challenge controls.",{speed:{type:"number",minimum:60,maximum:120},timeGap:{type:"number",minimum:.7,maximum:2.5},duration:{type:"integer",enum:[30,60]}},input=>applyPolicy(input))
]);
