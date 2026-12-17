import builtins from './targets.json';
import {createScorer,to16k} from 'pronunciada';

const $=id=>document.getElementById(id);
async function boot(){
const LEVELS=['A1.1','A1.2','A2.1','A2.2','B1.1','B1.2'];
const KEY='drill-v13';
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const pct=n=>Number.isFinite(n)?clamp(Math.round(n*100),0,100):null;
const color=n=>n==null?'#aab9cf':n<50?'#f87171':n<70?'#fb923c':n<80?'#facc15':n<90?'#86efac':'#4ade80';
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}};
const uuid=()=>globalThis.crypto?.randomUUID?.()||('local-'+Date.now()+'-'+Math.random().toString(36).slice(2));
const safeId=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const str=(s,max=1000)=>typeof s==='string'?s.trim().slice(0,max):'';
const hasTarget=x=>x?.target!=null&&typeof x.target==='object'&&Object.keys(x.target).length>0;
const targetCompatible=x=>hasTarget(x)&&x.target.format==='pronunciada-target'&&x.target.version===1&&x.target.lang==='de'&&x.target.text===x.text&&Array.isArray(x.target.words)&&x.target.words.length>0&&x.target.words.every(w=>typeof w.text==='string'&&Array.isArray(w.syllables)&&typeof w.uncertain==='boolean'&&typeof w.oov==='boolean');
const fresh=(id,name)=>({id,name,position:builtins[0].id,goal:90,adaptive:false,speed:1,repeats:1,sound:true,history:{}});
function attemptsOf(value){
 if(!Array.isArray(value))return [];
 return value.filter(a=>a&&Number.isFinite(a.score)&&a.score>=0&&a.score<=100).map(a=>({
   score:Math.round(a.score), goal:Number.isFinite(a.goal)?clamp(Math.round(a.goal),50,100):null, date:str(a.date,40), completeness:Number.isFinite(a.completeness)?clamp(a.completeness,0,100):null,
   words:Array.isArray(a.words)?a.words.slice(0,200).filter(w=>w&&typeof w.text==='string').map(w=>({text:str(w.text,100),score:Number.isFinite(w.score)?clamp(Math.round(w.score),0,100):null,omitted:!!w.omitted,phones:Array.isArray(w.phones)?w.phones.slice(0,100).filter(p=>p&&typeof p.ipa==='string').map(p=>({ipa:str(p.ipa,30),score:Number.isFinite(p.score)?clamp(Math.round(p.score),0,100):null})):[]})):[]
 }));
}
function cleanProfile(p){
 if(!p||!safeId(p.id)||!str(p.name,40))return null;
 const h={};if(p.history&&typeof p.history==='object')for(const [k,v] of Object.entries(p.history))if(safeId(k))h[k]=attemptsOf(v);
 return {...fresh(p.id,str(p.name,40)),position:safeId(p.position)?p.position:builtins[0].id,goal:clamp(Math.round(Number(p.goal)||90),50,100),adaptive:!!p.adaptive,speed:[.75,1,1.15].includes(Number(p.speed))?Number(p.speed):1,repeats:[1,2,3,5].includes(Number(p.repeats))?Number(p.repeats):1,sound:p.sound!==false,history:h};
}
function cleanItem(x){
 if(!x||!safeId(x.id)||!safeId(x.lesson)||!LEVELS.includes(x.level)||!str(x.title,100)||!str(x.text,500)||x.text.trim().length>500)return null;
 const item={id:x.id,lesson:x.lesson,level:x.level,title:str(x.title,100),text:str(x.text,500),ipa:str(x.ipa),ar:str(x.ar)};
 if(targetCompatible(x))item.target=x.target;
 return item;
}
function cleanState(x){
 if(!x||!Array.isArray(x.profiles)||!Array.isArray(x.extra))return null;
 const profiles=x.profiles.map(cleanProfile).filter(Boolean).filter((p,i,a)=>a.findIndex(q=>q.id===p.id)===i);
 if(!profiles.length)return null;
 const extra=x.extra.map(cleanItem).filter(Boolean).filter((p,i,a)=>!builtins.some(q=>q.id===p.id)&&a.findIndex(q=>q.id===p.id)===i);
 return {version:13,profiles,extra,active:profiles.some(p=>p.id===x.active)?x.active:profiles[0].id};
}
// V1.6: leave the old localStorage value intact. Import it only if the
// IndexedDB state does not already exist. Never reset data after a read error.
const STATE_DB='deutsch-drill-state';
const STATE_STORE='state';
const STATE_KEY='current';
function fromLegacy(){
 const raw=localStorage.getItem(KEY);
 if(raw!==null){
  const original=JSON.parse(raw), migrated=cleanState(original);
  if(!migrated||migrated.extra.length!==original.extra.length||migrated.profiles.length!==original.profiles.length)
   throw Error('تعذر التحقق من بيانات الإصدار السابق. لم تُحذف البيانات الأصلية.');
  return {state:migrated,migrated:true};
 }
 const p=fresh('ramadan','Ramadan'),old=read('drill-v1',{});
 for(let i=0;i<3;i++){const scores=old?.[i];if(Array.isArray(scores))p.history['legacy-'+i]=scores.filter(x=>Number.isFinite(x)&&x>=0&&x<=100).map(score=>({score:Math.round(score),date:'',completeness:null,words:[]}))}
 p.position=builtins[clamp(Number(localStorage.getItem('drill-position'))||0,0,2)]?.id||p.position;
 p.sound=localStorage.getItem('drill-sound')!=='off';
 return {state:{version:13,active:p.id,profiles:[p],extra:[]},migrated:false};
}
function openStateDB(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(STATE_DB,1);let blocked=false;
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STATE_STORE))req.result.createObjectStore(STATE_STORE)};
  req.onsuccess=()=>{if(blocked){req.result.close();return}resolve(req.result)};
  req.onerror=()=>reject(req.error||Error('تعذر فتح قاعدة البيانات.'));
  req.onblocked=()=>{blocked=true;reject(Error('أغلق جميع نوافذ التطبيق الأخرى ثم أعد فتحه.'))};
 });
}
const db=await openStateDB();
db.onversionchange=()=>{db.close();storageError('أغلق التطبيق وأعد فتحه لتحديث قاعدة البيانات.')};
function initializeState(){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STATE_STORE,'readwrite'), store=tx.objectStore(STATE_STORE);
  let result, failure;
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(failure||tx.error||Error('تعذر حفظ قاعدة البيانات.'));
  const req=store.get(STATE_KEY);
  req.onsuccess=()=>{
   try{
    if(req.result!==undefined){
     const record=req.result, cleaned=cleanState(record?.state);
     if(!cleaned||!Number.isSafeInteger(record.revision)||record.revision<1||cleaned.extra.length!==record.state.extra.length||cleaned.profiles.length!==record.state.profiles.length)
      throw Error('تعذر التحقق من البيانات المخزنة. لم تُستبدل بنسخة فارغة.');
     result={...record,state:cleaned};return;
    }
    const legacy=fromLegacy();
    result={state:legacy.state,revision:1,migrated:legacy.migrated};
    store.add(result,STATE_KEY);
   }catch(e){failure=e;tx.abort()}
  };
 });
}
const initial=await initializeState();
let state=initial.state, revision=initial.revision;
let writeQueue=Promise.resolve();
function storageError(message){const el=$('storage-error');el.textContent=message;el.hidden=!message}
function storageStatus(){
 $('storage-status').textContent=(initial.migrated?'تم نقل بيانات الإصدار السابق بنجاح. ':'')+
 'الحفظ المحلي جاهز · '+state.extra.length+' جملة مضافة · '+state.profiles.length+' متدرب. المقاطع البشرية محفوظة في مخزنها المحلي.';
}
function writeState(snapshot){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STATE_STORE,'readwrite'), store=tx.objectStore(STATE_STORE);
  let failure, nextRevision;
  tx.oncomplete=()=>{revision=nextRevision;resolve()};
  tx.onabort=()=>reject(failure||tx.error||Error('تعذر حفظ البيانات.'));
  const req=store.get(STATE_KEY);
  req.onsuccess=()=>{
   try{
    if(req.result?.revision!==revision)throw Error('تغيرت البيانات في نافذة أخرى. صدّر نسخة احتياطية عند الحاجة ثم أغلق النوافذ وأعد فتح التطبيق.');
    nextRevision=revision+1;
    store.put({state:snapshot,revision:nextRevision,migrated:initial.migrated},STATE_KEY);
   }catch(e){failure=e;tx.abort()}
  };
 });
}
function save(candidate=state){
 // Capture the data at the moment of the action, not later in the queue.
 let snapshot;
 try{snapshot=structuredClone(candidate)}catch(e){storageError('تعذر حفظ البيانات. صدّر نسخة احتياطية قبل إغلاق التطبيق.');return Promise.resolve(false)}
 const job=writeQueue.then(async()=>{
  try{await writeState(snapshot);storageError('');return true}
  catch(e){storageError('تعذر الحفظ: '+String(e.message||e)+' احتفظ بنسخة احتياطية قبل إغلاق التطبيق.');return false}
 });
 writeQueue=job.then(()=>undefined,()=>undefined);
 return job;
}
const profile=()=>state.profiles.find(p=>p.id===state.active);
const all=()=>[...builtins,...state.extra];
const groups=()=>{const map=new Map();for(const x of all()){const k=x.level+'|'+x.lesson;if(!map.has(k))map.set(k,{key:k,level:x.level,title:x.title,items:[]});map.get(k).items.push(x)}return [...map.values()].sort((a,b)=>LEVELS.indexOf(a.level)-LEVELS.indexOf(b.level))};
let current=all().find(x=>x.id===profile().position)||builtins[0];
let libraryLevel=current.level,phase='idle',engine=null,rec=null,stream=null,timer=null,started=0,recordingURL=null,activeTab='practice',speechToken=0,fx=null,animation=0,showSummary=false;
const group=()=>groups().find(g=>g.key===current.level+'|'+current.lesson);
const hist=(x=current,p=profile())=>p.history[x.id]||[];
const best=(x=current,p=profile())=>{const h=hist(x,p);return h.length?Math.max(...h.map(a=>a.score)):null};
const attained=x=>(best(x)??-1)>=profile().goal;
function goalFor(x=current){const p=profile(),b=best(x);return p.adaptive&&b!==null?Math.min(p.goal,Math.max(Math.min(65,p.goal),b+5)):p.goal}
const point=(n,r)=>[150-r*Math.cos(n*Math.PI/100),145-r*Math.sin(n*Math.PI/100)];
for(let n=0;n<100;n+=2){const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',`M${point(n,120)} A120 120 0 0 1 ${point(n+2,120)}`);p.setAttribute('stroke',color(n));p.setAttribute('stroke-width',20);p.setAttribute('fill','none');$('arcs').append(p)}
function gauge(n){$('score').textContent=n==null?'—':n+'%';$('score').setAttribute('fill',n==null?'#f4f7fb':color(n));const p=n==null?[150,145]:point(n,100);$('needle').setAttribute('x2',p[0]);$('needle').setAttribute('y2',p[1])}
function status(s){$('status').textContent=s}
function statusAt(where){const slot=$(where+'-status-slot');if($('status').parentNode!==slot)slot.append($('busy'),$('status'))}
function scrollPanel(id){$(id).scrollIntoView({behavior:'auto',block:'start',inline:'nearest'})}
function scoringView(){statusAt('result');scrollPanel('result-panel')}
function settingsStatus(s){$('settings-status').textContent=s}
function silence(){if(fx){const old=fx;fx=null;old.close().catch(()=>{})}}
function unlockSound(){if(!profile().sound)return;try{fx??=new AudioContext();if(fx.state==='suspended')fx.resume().catch(()=>{})}catch{}}
function tone(freq,delay,duration,volume=.04){if(!profile().sound||!fx||fx.state!=='running')return;try{const o=fx.createOscillator(),g=fx.createGain(),t=fx.currentTime+delay;o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.018);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(fx.destination);o.start(t);o.stop(t+duration+.01)}catch{}}
function animateScore(n,goal){const token=++animation,start=performance.now(),duration=750;for(let j=0;j<7;j++)tone(250+j*n*.65,j*.09,.075,.018);const notes=n>=goal?[523,659,784,1047]:n>=80?[523,659,784]:n>=70?[440,587]:[392,494];notes.forEach((f,j)=>tone(f,.77+j*.13,.20));return new Promise(resolve=>{function frame(now){if(token!==animation){resolve();return}const t=Math.min(1,(now-start)/duration);gauge(Math.round(n*(1-(1-t)**2)));if(t<1)requestAnimationFrame(frame);else resolve()}requestAnimationFrame(frame);setTimeout(()=>{if(token===animation)gauge(n);resolve()},1000)})}
// Human reference audio is private, local, and stored separately from profile history.
let referenceDBPromise=null,reference=null,referenceLoading=false,referenceRequest=0,activeReference=null;
function referenceDB(){
 if(!referenceDBPromise)referenceDBPromise=new Promise((resolve,reject)=>{
  const req=indexedDB.open('deutsch-drill-reference-audio',1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('clips'))req.result.createObjectStore('clips',{keyPath:'id'})};
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();referenceDBPromise=null};resolve(db)};
  req.onerror=()=>reject(req.error||Error('تعذر فتح مخزن الصوت.'));
 }).catch(e=>{referenceDBPromise=null;throw e});
 return referenceDBPromise;
}
async function getReference(id){
 const db=await referenceDB();return new Promise((resolve,reject)=>{
  const req=db.transaction('clips','readonly').objectStore('clips').get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);
 });
}
function decodeReference(x,item){
 const a=x.referenceAudio;if(a==null)return null;
 if(a.mime!=='audio/mpeg'||typeof a.base64!=='string'||!a.base64.length||a.base64.length>4*1024*1024||!/^([A-Za-z0-9+/]+={0,2})$/.test(a.base64))throw Error('مقطع صوتي غير صالح: '+item.text);
 let bytes;try{bytes=Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0))}catch{throw Error('تعذر قراءة مقطع صوتي.')}
 if(bytes.length<30||!(bytes[0]===73&&bytes[1]===68&&bytes[2]===51)&&!(bytes[0]===255&&(bytes[1]&224)===224))throw Error('ملف الصوت ليس MP3 صالحًا.');
 return {id:item.id,text:item.text,source:str(a.source,160)||'تسجيل بشري محلي',blob:new Blob([bytes],{type:'audio/mpeg'})};
}
async function storeReferences(clips){
 if(!clips.length)return;
 const db=await referenceDB();await new Promise((resolve,reject)=>{
  const tx=db.transaction('clips','readwrite');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('تعذر حفظ الصوت.'));tx.onabort=()=>reject(tx.error||Error('أُلغي حفظ الصوت.'));
  for(const clip of clips)tx.objectStore('clips').put(clip);
 });
}
function renderReference(){
 const ready=!!reference;const label=$('reference-source');
 label.textContent=referenceLoading?'جارٍ التحقق من الصوت الأصلي…':ready?'🎧 الصوت البشري الأصلي · '+reference.source:'الصوت الآلي';
 label.classList.toggle('good',ready);$('listen-tts').hidden=!ready;$('listen-tts').disabled=phase!=='idle';
 $('listen').disabled=phase!=='idle'||referenceLoading;
}
async function refreshReference(){
 const token=++referenceRequest,item=current;reference=null;referenceLoading=true;renderReference();
 try{const clip=await getReference(item.id);if(token!==referenceRequest)return;if(clip?.text===item.text&&clip.blob instanceof Blob&&clip.blob.size>0)reference=clip}
 catch{/* Existing pronunciation remains usable if local audio storage is unavailable. */}
 finally{if(token===referenceRequest){referenceLoading=false;renderReference()}}
}
function releaseReference(){
 if(!activeReference)return;
 const {player,url}=activeReference;activeReference=null;player.onended=null;player.onerror=null;player.pause();player.removeAttribute('src');player.load();URL.revokeObjectURL(url);
}
function cancelSpeech(){speechToken++;releaseReference();try{window.speechSynthesis?.cancel()}catch{}}
function playReference(count){
 if(phase!=='idle'||!reference)return;
 silence();$('audio').pause();cancelSpeech();const token=speechToken;
 const url=URL.createObjectURL(reference.blob),player=new Audio(url);activeReference={player,url};
 const failed=()=>{if(token!==speechToken)return;releaseReference();status('تعذر تشغيل التسجيل الأصلي. يمكنك اختيار الصوت الآلي.')};
 function once(n){
  if(token!==speechToken||phase!=='idle'||n<1)return;
  player.currentTime=0;player.playbackRate=profile().speed;player.preservesPitch=true;
  player.onended=()=>{if(token!==speechToken)return;if(n>1)setTimeout(()=>once(n-1),300);else releaseReference()};
  player.onerror=failed;player.play().catch(failed);
 }
 once(count);
}
function speak(text,count=1){
 if(phase!=='idle')return;
 if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){status('النطق الآلي غير متاح في هذا المتصفح.');return}
 if(!str(text))return;
 silence();$('audio').pause();cancelSpeech();const token=speechToken;
 function once(n){if(token!==speechToken||phase!=='idle'||n<=0)return;const u=new SpeechSynthesisUtterance(text);u.lang='de-DE';u.rate=profile().speed;const voices=speechSynthesis.getVoices();const v=voices.find(v=>v.lang.toLowerCase()==='de-de')||voices.find(v=>v.lang.toLowerCase().startsWith('de'));if(v)u.voice=v;u.onend=()=>{if(n>1)setTimeout(()=>once(n-1),300)};u.onerror=e=>{if(token===speechToken&&e.error!=='interrupted'&&e.error!=='canceled')status('تعذر تشغيل الصوت الألماني. تحقق من أصوات Android.')};speechSynthesis.speak(u)}
 once(count);
}
function clearAudio(){$('audio').pause();$('audio').removeAttribute('src');$('audio').load();$('audio').hidden=true;if(recordingURL)URL.revokeObjectURL(recordingURL);recordingURL=null}
function renderProfiles(){const el=$('profile');el.replaceChildren();for(const p of state.profiles){const o=document.createElement('option');o.value=p.id;o.textContent=p.name;el.append(o)}el.value=state.active}
function renderSettings(){const p=profile();$('goal').value=p.goal;$('adaptive').checked=p.adaptive;$('sound').checked=p.sound;$('speed').value=p.speed;$('repeats').value=p.repeats}
function showTab(tab){if(phase!=='idle')return;cancelSpeech();activeTab=tab;for(const t of ['practice','library','settings']){$(t).hidden=t!==tab;$('tab-'+t).classList.toggle('active',t===tab)}if(tab==='library'){renderLibrary();scrollPanel('library')}if(tab==='settings'){renderSettings();scrollPanel('settings')}if(tab==='practice')scrollPanel('prompt-panel')}
function choose(x){if(phase!=='idle'||!x)return;current=x;libraryLevel=x.level;profile().position=x.id;showSummary=false;save();render();showTab('practice')}
function controls(){
 const g=group(),idx=g.items.findIndex(x=>x.id===current.id),idle=phase==='idle',h=hist(),b=best(),threshold=goalFor();
 for(const id of ['profile','tab-practice','tab-library','tab-settings','speed','repeats','jump-number','jump-button'])$(id).disabled=!idle;
 $('record').disabled=!idle||!engine||!hasTarget(current);$('retry').disabled=$('record').disabled;
 $('stop').disabled=phase!=='recording';$('load').disabled=!idle||!!engine||!hasTarget(current);
 $('load').textContent=engine?'✓ المحرك جاهز':'تحميل المحرك';
 renderReference();$('listen-stop').disabled=!idle;$('busy').hidden=!['loading','scoring','starting'].includes(phase);
 $('prev').disabled=!idle||idx===0;
 // An achieved final goal or explicitly reached interim goal unlocks Weiter, including lesson end.
 const unlocked=attained(current)||lastReached||(profile().adaptive&&h.some(a=>a.goal!==null&&Number.isFinite(a.goal)&&a.score>=a.goal));
 $('next').disabled=!idle||!unlocked;
 $('next').textContent=idx===g.items.length-1?'Ergebnis · نتيجة الدرس':'Weiter · التالي';
 $('skip').disabled=!idle;$('skip').textContent=idx===g.items.length-1?'عرض نتيجة الدرس دون إتقان هذه الجملة':'تجاوز مؤقتًا · مراجعة لاحقًا';
 $('attempts').textContent=h.length;$('best').textContent=b===null?'—':b+'%';$('target-score').textContent=(lastReached?lastAttemptGoal:threshold)+'%';
 $('goal-label').textContent='الهدف النهائي '+profile().goal+'%';
 $('nav-note').textContent=unlocked?'يمكنك المتابعة أو إعادة المحاولة.':'حقّق الهدف الحالي للمتابعة، أو اختر التجاوز المؤقت.';
 const n=g.items.filter(attained).length;$('mastered').textContent=`${n}/${g.items.length} متقنة`;$('lesson-progress').style.width=(n/g.items.length*100)+'%';
 if(showSummary)renderSummary();
}
let lastReached=false,lastAttemptGoal=90;
function renderWords(attempt){
 $('words').replaceChildren();$('focus-words').replaceChildren();$('focus').hidden=true;$('feedback').textContent='';
 if(!attempt||!attempt.words.length)return;
 if(attempt.completeness!==null)$('feedback').textContent='اكتمال النطق بحسب المحرك: '+attempt.completeness+'%';
 const title=document.createElement('h3');title.textContent='تقييم الكلمات والأصوات';$('words').append(title);
 const bad=[];
 for(const w of attempt.words){
  const d=document.createElement('div');d.className='word';const row=document.createElement('div');row.className='between';row.dir='ltr';const b=document.createElement('button');b.textContent='🔊 '+w.text;b.lang='de';b.onclick=()=>speak(w.text);const score=document.createElement('strong');score.textContent=w.omitted?'لم تُنطق':w.score===null?'—':w.score+'%';score.style.color=color(w.score);row.append(b,score);d.append(row);
  const phones=document.createElement('div');phones.className='phones';for(const p of w.phones){const s=document.createElement('span');s.className='phone';s.textContent=p.ipa+' '+(p.score===null?'—':p.score+'%');s.style.color=color(p.score);phones.append(s)}d.append(phones);$('words').append(d);
  if(w.omitted||w.score!==null&&w.score<profile().goal)bad.push(w);
 }
 const unique=[...new Map(bad.sort((a,b)=>(a.omitted?-1:a.score??100)-(b.omitted?-1:b.score??100)).map(w=>[w.text,w])).values()].slice(0,8);
 for(const w of unique){const b=document.createElement('button');b.textContent=w.text+' 🔊';b.dir='ltr';b.onclick=()=>speak(w.text,3);$('focus-words').append(b)}
 $('focus').hidden=!unique.length;
}
function render(){
 animation++;cancelSpeech();silence();clearAudio();statusAt('prompt');const g=group(),idx=g.items.findIndex(x=>x.id===current.id);
 $('level').textContent=current.level;$('position').textContent=`الجملة ${idx+1} من ${g.items.length}`;$('lesson-name').textContent=g.title;
 $('jump-label').textContent='رقم الجملة (من '+g.items.length+')';
 $('jump-number').value=String(idx+1);clearJumpError();
 $('de').textContent=current.text;$('ipa').textContent=current.ipa?'['+current.ipa+']':'';$('ar').textContent=current.ar;
 $('unprepared').hidden=hasTarget(current);$('reward').hidden=true;
 const h=hist();lastReached=false;lastAttemptGoal=goalFor();gauge(h.at(-1)?.score??null);renderWords(h.at(-1));
 status(!hasTarget(current)?'الاستماع فقط حتى تجهيز الهدف الفونيمي.':engine?'المحرك جاهز':'حمّل المحرك قبل أول تسجيل.');
 renderProfiles();renderSettings();controls();refreshReference();
}
function renderSummary(){
 const g=group(),done=g.items.filter(attained).length,next=groups()[groups().findIndex(s=>s.key===g.key)+1];$('reward').hidden=false;
 $('reward-title').textContent=done===g.items.length?'🎉 أحسنت! أتقنت الدرس.':'أنهيت جمل الدرس';
 $('reward-text').textContent=done===g.items.length?`حققت هدف ${profile().goal}% في جميع الجمل.`:`أتقنت ${done} من ${g.items.length}. يمكنك مراجعة الباقي لاحقًا.`;
 $('next-lesson').hidden=!next;$('review').textContent=done===g.items.length?'أعد الدرس':'راجع غير المتقن';
}
// Navigate only inside the current lesson and use the same path as Previous/Skip.
// Neither the pronunciation results nor the reference-audio store is changed.
function clearJumpError(){
 $('jump-error').textContent='';$('jump-number').removeAttribute('aria-invalid');
}
function jumpToSentence(event){
 event.preventDefault();
 if(phase!=='idle')return;
 const input=$('jump-number'),g=group();
 const digits=input.value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x6f0?0x6f0:0x660)));
 const n=/^[0-9]+$/.test(digits)?Number(digits):NaN;
 if(!Number.isSafeInteger(n)||n<1||n>g.items.length){
  input.setAttribute('aria-invalid','true');$('jump-error').textContent='أدخل رقمًا من 1 إلى '+g.items.length+'.';
  input.focus();input.select();return;
 }
 clearJumpError();input.blur();choose(g.items[n-1]);
}
$('jump-form').addEventListener('submit',jumpToSentence);
$('jump-number').addEventListener('input',clearJumpError);
$('jump-number').addEventListener('focus',()=>{$('jump-number').select()});
function forward(){const g=group(),idx=g.items.findIndex(x=>x.id===current.id);if(idx<g.items.length-1)choose(g.items[idx+1]);else{showSummary=true;renderSummary();$('reward').scrollIntoView({behavior:'smooth',block:'nearest'});if(g.items.every(attained)){unlockSound();[523,659,784,1047].forEach((f,i)=>tone(f,i*.13,.20))}}}
$('prev').onclick=()=>{const g=group();choose(g.items[g.items.findIndex(x=>x.id===current.id)-1])};
$('next').onclick=forward;$('skip').onclick=forward;$('reward-library').onclick=()=>showTab('library');
$('review').onclick=()=>choose(group().items.find(x=>!attained(x))||group().items[0]);
$('next-lesson').onclick=()=>{const g=groups(),next=g[g.findIndex(x=>x.key===group().key)+1];if(next)choose(next.items.find(x=>!attained(x))||next.items[0])};
$('listen').onclick=()=>{if(reference)playReference(profile().repeats);else speak(current.text,profile().repeats)};$('listen-tts').onclick=()=>speak(current.text,profile().repeats);$('listen-stop').onclick=cancelSpeech;
async function loadEngine(){
 if(engine||phase!=='idle')return;phase='loading';statusAt('prompt');status('جارٍ تحميل المحرك. قد يستغرق التحميل الأول وقتًا.');controls();cancelSpeech();
 try{engine=await createScorer({lang:'de',threads:1,onProgress:({url,loaded,total})=>{const part=url.includes('model.onnx')?'النموذج':'ملف الألمانية';status(`تحميل ${part}: ${(loaded/1048576).toFixed(1)} MB${total>0?' / '+(total/1048576).toFixed(1)+' MB':''}`)}});status('المحرك جاهز. اضغط تسجيل.')}catch(e){status('تعذر تحميل المحرك: '+String(e.message||e))}finally{phase='idle';controls()}
}
$('load').onclick=loadEngine;
async function record(){
 if(!engine||phase!=='idle'||!hasTarget(current))return;
 statusAt('prompt');scrollPanel('prompt-panel');
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){status('التسجيل يحتاج HTTPS ومتصفحًا يدعم الميكروفون.');return}
 phase='starting';animation++;lastReached=false;showSummary=false;$('reward').hidden=true;silence();cancelSpeech();clearAudio();renderWords(null);gauge(null);status('جارٍ فتح الميكروفون…');controls();
 const item=current,who=profile(),goal=goalFor(item);lastAttemptGoal=goal;
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:true});const localStream=stream;rec=new MediaRecorder(localStream);const localRec=rec,chunks=[];
  localRec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  localRec.onstop=async()=>{
   clearInterval(timer);localStream.getTracks().forEach(t=>t.stop());stream=null;phase='scoring';scoringView();status('جارٍ تحليل النطق…');controls();let ctx;const begin=performance.now();
   try{
    const blob=new Blob(chunks,{type:localRec.mimeType});if(!blob.size)throw Error('لم يتم تسجيل صوت.');
    recordingURL=URL.createObjectURL(blob);$('audio').src=recordingURL;$('audio').hidden=false;
    ctx=new AudioContext();const a=await ctx.decodeAudioData(await blob.arrayBuffer());const samples=await to16k(a);if(samples.length<1600)throw Error('التسجيل قصير جدًا.');
    let peak=0;for(let j=0;j<samples.length;j++)peak=Math.max(peak,Math.abs(samples[j]));if(peak<.001)throw Error('لم يظهر صوت واضح في التسجيل.');
    await new Promise(r=>setTimeout(r,80));const r=engine.score(samples,item.target);const n=pct(r.prob);if(n===null)throw Error('نتيجة غير صالحة');
    const words=(Array.isArray(r.words)?r.words:[]).map(w=>({text:str(w.text,100),score:pct(w.prob),omitted:!!w.omitted,phones:(Array.isArray(w.phones)?w.phones:[]).map(p=>({ipa:str(p.ipa,30),score:pct(p.prob)}))}));
    const attempt={score:n,goal,date:new Date().toISOString(),completeness:pct(r.completeness),words};
    // Save before animation, so an interrupted animation cannot lose a completed result.
    (who.history[item.id]??=[]).push(attempt);const saved=await save();lastReached=n>=goal;lastAttemptGoal=goal;
    gauge(0);scoringView();await new Promise(r=>setTimeout(r,70));await animateScore(n,goal);renderWords(attempt);const elapsed=((performance.now()-begin)/1000).toFixed(1);
    status((n>=who.goal?'حققت الهدف النهائي!':n>=goal?'حققت الهدف المرحلي!':'أعد المحاولة بهدوء.')+' · '+elapsed+' ثانية'+(saved?'':' · تعذر حفظ النتيجة'));
   }catch(e){status('لم يكتمل التقييم: '+String(e.message||e))}finally{if(ctx)try{await ctx.close()}catch{}rec=null;phase='idle';controls()}
  };
  localRec.onerror=e=>{status('حدث خطأ في التسجيل: '+(e.error?.message||''));if(localRec.state==='recording')localRec.stop()};
  localRec.start();phase='recording';started=performance.now();status('تحدث الآن · 0 ث');timer=setInterval(()=>{const sec=Math.floor((performance.now()-started)/1000);status('تحدث الآن · '+sec+' ث');if(sec>=90)stopRecord()},250);controls();
 }catch(e){stream?.getTracks().forEach(t=>t.stop());stream=null;rec=null;phase='idle';controls();status('تعذر التسجيل: '+String(e.message||e))}
}
function stopRecord(){if(rec?.state==='recording'){clearInterval(timer);unlockSound();phase='scoring';scoringView();status('جارٍ تحليل النطق…');controls();rec.stop()}}
$('record').onclick=record;$('retry').onclick=record;$('stop').onclick=stopRecord;$('audio').addEventListener('play',()=>{cancelSpeech();silence()});
window.addEventListener('pagehide',()=>{cancelSpeech();clearInterval(timer);stream?.getTracks().forEach(t=>t.stop())});
// The lesson search is only a view filter. It never writes to the training
// state, reference-audio database, or card data.
function normalizeLessonSearch(value){
 return value.toLowerCase().replace(/ß/g,'ss').normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/[أإآٱ]/g,'ا').replace(/[ى]/g,'ي')
  .replace(/ـ/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function lessonTitleMatches(title,query){
 // Match prefixes at word boundaries, in either part of a bilingual title.
 // Also recognize normal German keyboard substitutions (Ue, Ae, Oe).
 const forms=[title,title.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')];
 return forms.some(form=>{
  const normalized=normalizeLessonSearch(form);
  return normalized.startsWith(query)||normalized.includes(' '+query);
 });
}
function renderLessonList(){
 const raw=$('lesson-search').value,query=normalizeLessonSearch(raw);
 const searching=!!query,across=searching&&$('lesson-search-all').checked;
 const matches=groups().filter(g=>(across||g.level===libraryLevel)&&(!searching||lessonTitleMatches(g.title,query)));
 $('lesson-search-clear').hidden=raw.length===0;
 $('library-title').textContent=searching?(across?'نتائج البحث في جميع المستويات':'نتائج البحث في '+libraryLevel):'دروس '+libraryLevel;
 $('lesson-search-results').textContent=searching?(matches.length?'عدد الدروس المطابقة: '+matches.length:'لا توجد دروس مطابقة. جرّب حروفًا أخرى.'):'';
 const list=$('lesson-list');list.replaceChildren();
 for(const g of matches){const b=document.createElement('button');b.className='lesson';const name=document.createElement('span');name.className='name';name.textContent=g.title;const sub=document.createElement('span');sub.className='sub';const count=g.items.filter(attained).length,ready=g.items.filter(hasTarget).length;sub.textContent=`${across?g.level+' · ':''}${g.items.length} جمل · ${count} متقنة · ${ready} جاهزة للتقييم`;b.append(name,sub);b.onclick=()=>choose(g.items.find(x=>!attained(x))||g.items[0]);list.append(b)}
}
function clearLessonSearch(){
 $('lesson-search').value='';renderLessonList();$('lesson-search').focus();
}
$('lesson-search-form').addEventListener('submit',event=>{event.preventDefault();renderLessonList()});
$('lesson-search').addEventListener('input',renderLessonList);
$('lesson-search').addEventListener('search',renderLessonList);
$('lesson-search').addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();clearLessonSearch()}});
$('lesson-search-clear').onclick=clearLessonSearch;
$('lesson-search-all').onchange=renderLessonList;
function renderLibrary(){
 const levels=$('levels');levels.replaceChildren();for(const l of LEVELS){const b=document.createElement('button');b.textContent=l;b.setAttribute('aria-pressed',String(l===libraryLevel));b.onclick=()=>{libraryLevel=l;if(normalizeLessonSearch($('lesson-search').value))$('lesson-search-all').checked=false;renderLibrary()};levels.append(b)}
 renderLessonList();
 const attempted=all().filter(x=>hist(x).length),total=all().filter(attained).length;$('library-stats').textContent=`${profile().name}: ${total} متقنة من ${all().length} · ${attempted.length} جملة جُرّبت`;
 const rev=$('review-list');rev.replaceChildren();const pending=attempted.filter(x=>!attained(x)).sort((a,b)=>best(a)-best(b));
 if(!pending.length){rev.textContent='لا توجد جمل من محاولات سابقة تحتاج إلى مراجعة.';return}
 for(const x of pending.slice(0,30)){const b=document.createElement('button');b.className='lesson';const a=document.createElement('span');a.className='name';a.dir='ltr';a.textContent=x.text;const s=document.createElement('span');s.className='sub';s.textContent=x.level+' · أفضل نتيجة '+best(x)+'%';b.append(a,s);b.onclick=()=>choose(x);rev.append(b)}
}
for(const t of ['practice','library','settings'])$('tab-'+t).onclick=()=>showTab(t);
$('profile').onchange=()=>{if(phase!=='idle')return;state.active=$('profile').value;current=all().find(x=>x.id===profile().position)||builtins[0];libraryLevel=current.level;showSummary=false;save();render();showTab(activeTab)};
$('add-profile').onclick=async()=>{const name=str($('new-profile').value,40);if(!name){settingsStatus('اكتب الاسم أولًا.');return}if(state.profiles.some(p=>p.name.toLowerCase()===name.toLowerCase())){settingsStatus('هذا الاسم موجود.');return}const p=fresh(uuid(),name);state.profiles.push(p);state.active=p.id;current=builtins[0];libraryLevel=current.level;showSummary=false;$('new-profile').value='';const saving=save();render();const saved=await saving;storageStatus();settingsStatus(saved?'تمت إضافة المتدرب.':'أضيف في الجلسة الحالية فقط: تعذر الحفظ.')};
async function updateSettings(){const p=profile();p.goal=clamp(Math.round(Number($('goal').value)||90),50,100);p.adaptive=$('adaptive').checked;p.sound=$('sound').checked;p.speed=Number($('speed').value);p.repeats=Number($('repeats').value);lastReached=false;lastAttemptGoal=goalFor();if(!p.sound)silence();const saving=save();renderSettings();controls();const saved=await saving;if(!saved)settingsStatus('تعذر حفظ الإعدادات.')}
for(const id of ['goal','adaptive','sound','speed','repeats'])$(id).onchange=updateSettings;
$('custom-add').onclick=async()=>{const text=str($('custom-text').value,500),level=$('custom-level').value;if(!text){settingsStatus('اكتب الجملة بالألمانية أولًا.');return}if(all().some(x=>x.level===level&&x.text===text)){settingsStatus('هذه الجملة موجودة في هذا المستوى.');return}const x={id:uuid(),level,lesson:'custom-'+level.replace('.',''),title:'جملي الخاصة – Meine Sätze',text,ipa:str($('custom-ipa').value),ar:str($('custom-ar').value)};state.extra.push(x);const saving=save();for(const id of ['custom-text','custom-ipa','custom-ar'])$(id).value='';const saved=await saving;storageStatus();settingsStatus(saved?'تم الحفظ في المكتبة · جملي الخاصة.':'أضيفت مؤقتًا؛ تعذر الحفظ.')};
function download(name,data,compact=false){const blob=new Blob([JSON.stringify(data,null,compact?0:2)],{type:'application/json'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('export-pack').onclick=()=>download('Deutsch-Drill-Lessons.json',{format:'deutsch-drill-pack-v1',lessons:all()});
$('export-pending').onclick=()=>download('Deutsch-Drill-Pending.json',{format:'deutsch-drill-pack-v1',lessons:all().filter(x=>!hasTarget(x))});
$('backup').onclick=()=>download('Deutsch-Drill-Backup.json',{format:'deutsch-drill-backup-v1',state},true);
async function fileJSON(input,limitMB=20){const f=input.files?.[0];if(!f)throw Error('لم يتم اختيار ملف.');if(f.size>limitMB*1024*1024)throw Error('حجم الملف أكبر من '+limitMB+' ميغابايت.');return JSON.parse(await f.text())}
$('import-pack').onchange=async()=>{const input=$('import-pack');if(phase!=='idle')return;input.disabled=true;$('app-content').inert=true;try{
 settingsStatus('جارٍ استيراد الدروس وحفظها…');
 const pack=await fileJSON(input),raw=Array.isArray(pack)?pack:pack?.format==='deutsch-drill-pack-v1'?pack.lessons:null;
 if(!Array.isArray(raw)||!raw.length||raw.length>5000)throw Error('ملف دروس غير صالح.');
 const entries=raw.map(cleanItem);if(entries.some(x=>!x))throw Error('يوجد درس غير صالح. لم يتم تغيير المكتبة.');
 const audios=raw.map((x,i)=>decodeReference(x,entries[i]));
 let added=0,updated=0,ignored=0;const clips=[],extra=state.extra.slice();
 for(let i=0;i<entries.length;i++){
  const x=entries[i],audio=audios[i],b=builtins.find(y=>y.id===x.id);
  if(b){if(audio&&b.text===x.text)clips.push(audio);else ignored++;continue}
  const index=extra.findIndex(y=>y.id===x.id);
  if(index>=0){const prev=extra[index];if(prev.text===x.text){if(hasTarget(x)){extra[index]={...prev,target:x.target,ipa:x.ipa||prev.ipa,ar:x.ar||prev.ar};updated++}else if(!audio)ignored++;if(audio)clips.push(audio)}else ignored++;continue}
  extra.push(x);if(audio)clips.push(audio);added++;
 }
 await storeReferences(clips);
 if(!await save({...state,extra}))throw Error('تعذر حفظ الدروس؛ تحقق من المساحة المتاحة.');state.extra=extra;storageStatus();
 settingsStatus(`أضيفت ${added} جملة · جُهّزت ${updated} جملة · تم تجاهل ${ignored} مكررة أو متعارضة.`+(clips.length?` حُفظ ${clips.length} مقطع صوت بشري على الجهاز.`:''));if(current.id){current=all().find(x=>x.id===current.id)||current;render()}
 }catch(e){settingsStatus('تعذر الاستيراد: '+String(e.message||e))}finally{input.value='';input.disabled=false;$('app-content').inert=false}};
$('restore').onchange=async()=>{const input=$('restore');if(phase!=='idle')return;input.disabled=true;$('app-content').inert=true;try{
 const pack=await fileJSON(input,100),restored=pack?.format==='deutsch-drill-backup-v1'?cleanState(pack.state):null;
 if(!restored||restored.extra.length!==pack.state.extra.length||restored.profiles.length!==pack.state.profiles.length)throw Error('نسخة احتياطية غير صالحة.');
 if(!confirm('ستستبدل هذه النسخة النتائج والدروس الخاصة الحالية. هل تريد المتابعة؟'))return;
 if(!await save(restored))throw Error('تعذر حفظ النسخة المستعادة؛ بقيت البيانات الحالية كما هي.');
 state=restored;current=all().find(x=>x.id===profile().position)||builtins[0];libraryLevel=current.level;showSummary=false;render();storageStatus();settingsStatus('تمت استعادة النسخة الاحتياطية.');
 }catch(e){settingsStatus('تعذر الاستعادة: '+String(e.message||e))}finally{input.value='';input.disabled=false;$('app-content').inert=false}};
render();storageStatus();
$('app-content').hidden=false;$('boot-status').hidden=true;

// Installation and app-shell caching are separate from recording/scoring and local data.
let installPrompt=null;
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches===true||navigator.standalone===true;
function updateInstall(){
 const installed=standalone();
 $('install-app').disabled=installed;
 $('install-app').textContent=installed?'✓ التطبيق في وضع مستقل':'تثبيت التطبيق على الهاتف';
 $('install-status').textContent=installed?'أنت تفتح التطبيق من أيقونته.':installPrompt?'التثبيت جاهز. اضغط الزر.':'إذا لم يظهر طلب التثبيت، افتح قائمة Chrome (⋮) واختر Installer l’application أو Ajouter à l’écran d’accueil.';
}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;updateInstall()});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('install-app').disabled=true;$('install-app').textContent='✓ تم التثبيت';$('install-status').textContent='افتح Deutsch Drill من أيقونته على الشاشة الرئيسية.'});
$('install-app').onclick=async()=>{
 if(standalone())return;
 if(!installPrompt){updateInstall();return}
 const prompt=installPrompt;installPrompt=null;
 try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted'){$('install-status').textContent='تم قبول التثبيت. ابحث عن الأيقونة على الشاشة الرئيسية.';$('install-app').disabled=true}else updateInstall()}
 catch{updateInstall()}
};
updateInstall();
if(typeof location!=='undefined'){
 const icon=$('install-icon');icon.src=new URL('./icon-192.png',location.href).href;icon.onload=()=>icon.hidden=false;
}
if('serviceWorker' in navigator&&typeof location!=='undefined'){
 navigator.serviceWorker.register('./sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).then(()=>{
  $('offline-status').textContent='أصبحت واجهة التطبيق محفوظة على الجهاز. التقييم دون اتصال يتطلب أن تكون ملفات النموذج الألماني محفوظة أيضًا، والتسجيلات البشرية المستوردة تعمل محليًا؛ الصوت الآلي يعتمد على توافر الصوت الألماني على هاتفك.';
 }).catch(()=>{$('offline-status').textContent='لم يتم حفظ الواجهة للعمل دون اتصال. يمكنك الاستمرار باستخدام التطبيق مع الإنترنت.'});
}

}
boot().catch(error=>{
 const notice=$('boot-status');
 notice.hidden=false;
 notice.textContent='تعذر فتح بيانات التطبيق: '+String(error?.message||error)+' أغلق التطبيق وافتحه مجددًا. لا تمسح بيانات المتصفح ولا تعِد تثبيت التطبيق.';
 $('app-content').hidden=true;
 console.error(error);
});
