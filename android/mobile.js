const browserFetch=window.fetch.bind(window);
window.fetch=(input,opts={})=>{
  const u=new URL(input,location.href);
  if(u.protocol==='https:' && u.origin!==location.origin){
    const q=new URLSearchParams({url:u.href,range:opts.headers?.Range||''});
    return browserFetch('/get?'+q,{signal:opts.signal,cache:'no-store'});
  }
  return browserFetch(input,opts);
};
// END FETCH
function mobileLabels(){
  $('signin').textContent=I.lang==='fa'?'ورود به سامانه با لینک بالا':'Sign in using the link above';
  $('aboutVersion').textContent=tr('about.version','0.4.2 Android · 4');
}
function updateSkipLabels(){
  for (const id of ['backSkipLabel','forwardSkipLabel']) $(id).textContent=skipSeconds;
  $('skipSeconds').value=skipSeconds;
}
function setSkip(v){
  skipSeconds=Math.min(MAX_SKIP_SECONDS,Math.max(1,Math.round(+v)||DEFAULT_SKIP_SECONDS));
  localStorage.setItem(SKIP_SECONDS_KEY,skipSeconds);
  updateSkipLabels();
}
setSkip(localStorage.getItem(SKIP_SECONDS_KEY));
$('skipSeconds').onchange=e=>setSkip(e.target.value);
mobileLabels();
$('signin').onclick=()=>{
  try{
    const {url}=recordingUrls($('url').value);
    if(url.protocol!=='https:')throw Error();
    ANDROID.login(url.href);
  }catch{setStatus('err.firstLink',true);}
};
window.mobilePause=()=>{
  if(!audio.paused)$('play').click();
};
const slideLog=document.createElement('details');
const summary=document.createElement('summary');
const trace=document.createElement('pre');
trace.style.cssText='max-height:9em;overflow:auto;direction:ltr;text-align:left;font-size:12px';
slideLog.append(summary,trace);
const notice=document.createElement('div');
notice.className='slideNotice';
notice.setAttribute('role','status');
$('player').prepend(notice,slideLog);
let failures=[];
function traceSlide(kind,slide,ms,code){
  summary.textContent=I.lang==='fa'?'گزارش محلی اسلایدها':'Local slide diagnostics';
  const safe=validCode(code);
  trace.textContent=(trace.textContent+kind+' '+(Number(slide)+1)+' · '+Number(ms)+'ms · '+safe+'\n').split('\n').slice(-101).join('\n');
}
function slideFailure(kind,slide,ms,code,retry){
  traceSlide(kind,slide,ms,code);
  failures.push({kind,slide,ms,code,retry});
  renderFailure();
}
function renderFailure(){
  notice.replaceChildren();
  if(!failures.length)return;
  const {kind,slide,code,retry}=failures[0];
  const fa=I.lang==='fa';
  const line=document.createElement('div');
  line.textContent=kind+' · '+(Number(slide)+1)+' · '+code+' — '+(fa?'اسلاید دریافت نشد. دسترسی را بررسی کن و دوباره امتحان کن.':'Slide unavailable. Check access and retry.');
  notice.append(line);
  function button(label,fn){
    const b=document.createElement('button');
    b.className='btn btn-primary';b.textContent=label;b.onclick=fn;
    notice.append(b);
  }
  if(S.host)button(fa?'ورود به سامانه':'Sign in',()=>$('signin').click());
  button(fa?'تلاش دوباره':'Retry',async()=>{

    failures=failures.filter(f=>f.kind!==kind);
    renderFailure();
    await retry();
  });
}
import {createRenderer} from './assets.js';
const renderLayers=createRenderer();
let requested='',job,saveStages=false;
const blocked=new Set();
const waitLine=document.createElement('div');
waitLine.className='stageWait';
waitLine.setAttribute('role','status');
waitLine.hidden=true;
$('player').prepend(waitLine);
function validCode(c){
  return /^(?:HTTP [0-9]{3}|READY|OPEN|AUTH|MISSING|RENDER|CAPTURE|INVALID|LOADING|SEEK|NETWORK|PATH|SCRIPT|TIMEOUT|HTML|DECODE|INDEX|PROJECT|LAYERS|FORMAT|EMPTY|ROUTE|NATIVE|SUPERSEDED|SAVE_CANCEL|CACHED|NAV|VISIBLE|START|REDIRECT|BLOCKED|TLS|RESOURCE [0-9-]{1,4}|WEB [0-9-]{1,4}|JS_ERROR|DIRECT|FINISHED|DOM)$/i.test(c)?c:'INVALID';
}
window.nativeDeckStatus=(id,code)=>{
  if(job?.nativeId===id)traceSlide('WV',job.st.slide,job.st.animMs,validCode(code));
};
async function fromView(url,st,task){
  const pending=bridgeCall('stage',url.href,st.slide,st.animMs||0);
  task.nativeId=bridgeSeq;
  const stop=()=>{ANDROID.release();window.__galexCb(task.nativeId,'SUPERSEDED')};
  const timer=setTimeout(()=>{ANDROID.release();window.__galexCb(task.nativeId,'TIMEOUT')},26000);
  task.controller.signal.addEventListener('abort',stop);
  try{
    const value=await pending;
    if(typeof value!=='string'||!value.startsWith('data:image/jpeg;base64,'))throw Error(validCode(value));
    const blob=await(await fetch(value)).blob();
    const bitmap=await createImageBitmap(blob);bitmap.close();
    return URL.createObjectURL(blob);
  }finally{
    clearTimeout(timer);
    task.controller.signal.removeEventListener('abort',stop);
    task.nativeId=null;
  }
}
function displayWait(st,code){
  if(job?.st!==st||stageKey(st)!==requested)return;
  const fa=I.lang==='fa';
  const names={INDEX:['صفحه','page'],PROJECT:['ساختار','layout'],LAYERS:['تصاویر','images'],NATIVE:['نمایشگر','Presenter']};
  waitLine.textContent=(fa?'آماده‌سازی اسلاید ':'Loading slide ')+(st.slide+1)+' · '+(names[code]?.[fa?0:1]||code);
  waitLine.hidden=false;
  waitLine.classList.toggle('holdingFrame',!!$('slide').naturalWidth&&$('slide').style.display!=='none');
}
async function obtain(task){
  const {st,controller}=task,signal=controller.signal;
  let code='PATH';
  const note=c=>{traceSlide('PPT',st.slide,st.animMs,c);displayWait(st,c)};
  for(const path of S.info.docs[st.ct].presenterPaths||[]){
    const url=new URL(path,S.host);
    if(url.origin!==S.host||url.protocol!=='https:')continue;
    if(S.session)url.searchParams.set('session',S.session);
    try{
      const result=await renderLayers(url,st.slide,st.animMs,signal,note);
      signal.throwIfAborted();note('DIRECT');
      return result;
    }catch(e){
      signal.throwIfAborted();
      code=validCode(e.message);note(code);
      if(!['FORMAT','EMPTY','RENDER','DECODE'].includes(code))throw Error(code);
    }
    note('NATIVE');
    try{return await fromView(url,st,task)}
    catch(e){
      signal.throwIfAborted();
      code=validCode(e.message);
      if(['AUTH','HTTP 401','HTTP 403'].includes(code))throw e;
    }
  }
  throw Error(code);
}
function fetchStage(st){
  const key=stageKey(st);
  if(S.slideImgs[key]||blocked.has(key))return Promise.resolve();
  if(job?.key===key)return job.promise;
  job?.controller.abort();
  const task=job={key,st,controller:new AbortController()};
  task.promise=(async()=>{
    try{
      const result=await obtain(task);
      if(job!==task||task.controller.signal.aborted)return;
      await decodeSlide(result);
      if(job!==task||task.controller.signal.aborted)return;
      S.slideImgs[key]=result;
      traceSlide('PPT',st.slide,st.animMs,'READY');
      if(requested===key){
        S.lastVisualKey='';updateUI(currentTime());scheduleNext(st);
      }
    }catch(e){
      if(task.controller.signal.aborted){
        traceSlide('PPT',st.slide,st.animMs,task.saving?'SAVE_CANCEL':'SUPERSEDED');
        return;
      }
      blocked.add(key);
      const code=validCode(e.message);
      if(requested===key)slideFailure('PPT',st.slide,st.animMs,code,()=>{blocked.delete(key);return fetchStage(st)});
      else traceSlide('PPT',st.slide,st.animMs,code);
    }finally{
      if(job===task){job=null;waitLine.hidden=true;}
    }
  })();
  return task.promise;
}
const decoded=new Map();
async function decodeSlide(src){
  if(decoded.has(src))return;
  const img=new Image();
  img.src=src;
  try{await img.decode()}catch{throw Error('DECODE')}
  if(decoded.size>=3)decoded.delete(decoded.keys().next().value);
  decoded.set(src,img);
}
let aheadTimer,ahead;
function scheduleNext(st){
  clearTimeout(aheadTimer);
  if(S.light||saveStages||S.offline||!S.host)return;
  aheadTimer=setTimeout(async()=>{
    if(job||saveStages||!S.playing||audio.paused||S.wantTime!=null||requested!==stageKey(st))return;
    const i=S.snaps.indexOf(st);
    if(i<0)return;
    const next=S.snaps.slice(i+1,i+25).find(x=>stageKey(x)!==requested);
    if(!next||next.ct!==st.ct||next.t-st.t>90)return;
    const key=stageKey(next);
    if(blocked.has(key)||S.slideImgs[key])return;
    const path=S.info.docs[st.ct]?.presenterPaths?.[0];
    if(!path)return;
    const url=new URL(path,S.host);
    if(url.origin!==S.host)return;
    if(S.session)url.searchParams.set('session',S.session);
    const controller=ahead=new AbortController();
    try{
      const src=await renderLayers(url,next.slide,next.animMs,controller.signal,()=>{});
      await decodeSlide(src);
      if(!controller.signal.aborted)S.slideImgs[key]=src;
    }catch{}finally{if(ahead===controller)ahead=null}
  },550);
}
function needSlide(st){
  if(!S.host||S.offline||!S.info.docs[st.ct]||S.info.docs[st.ct].pdf)return;
  const key=stageKey(st);
  if(requested!==key){
    ahead?.abort();clearTimeout(aheadTimer);
    requested=key;
    if(S.slideImgs[key])scheduleNext(st);
    failures=failures.filter(x=>x.kind!=='PPT');renderFailure();
    waitLine.hidden=true;
    if(job&&!job.saving&&job.key!==key)job.controller.abort();
  }
  if(!S.slideImgs[key]&&!saveStages)fetchStage(st);
}
async function fillOffline(signal){
  if(!S.host||S.offline)return;
  const seen=new Set();
  const todo=[];
  for(const st of S.snaps){
    const key=stageKey(st);
    if(S.info.docs[st.ct]&&!S.info.docs[st.ct].pdf&&!seen.has(key)&&!S.slideImgs[key])todo.push(st);
    seen.add(key);
  }
  if(!todo.length)return;
  ahead?.abort();clearTimeout(aheadTimer);
  saveStages=true;
  const stop=()=>{if(job?.saving)job.controller.abort()};
  signal.addEventListener('abort',stop);
  const denied=new Set();
  try{
    for(const [i,st] of todo.entries()){
      signal.throwIfAborted();
      if(denied.has(st.ct))continue;
      setSaveStatus('save.part','busy',i+1,todo.length);
      const pending=fetchStage(st);
      if(job)job.saving=true;
      await pending;
      if(!S.slideImgs[stageKey(st)])denied.add(st.ct);
    }
  }finally{
    signal.removeEventListener('abort',stop);saveStages=false;
    const current=stateAt(S.snaps,trimToOrig(S.iv,currentTime()));
    needSlide(current);
  }
}
async function exportMobile(file,name,signal){
  const result=await bridgeCall('create',name);
  if(!result){saveController.abort();signal.throwIfAborted();}
  if(result<0)throw Error('Storage');
  let ok=false;
  try{
    for(let i=0;i<file.size;i+=196608){
      signal.throwIfAborted();
      const data=await new Promise((resolve,reject)=>{
        const r=new FileReader();
        r.onload=()=>resolve(r.result.split(',')[1]);
        r.onerror=()=>reject(r.error);
        r.readAsDataURL(file.slice(i,i+196608));
      });
      if(!ANDROID.write(data))throw Error('Storage');
    }
    signal.throwIfAborted();
    ok=true;
  }finally{if(!ANDROID.finishFile(ok)&&ok)throw Error('Storage');}
}

// Reuse the actual play, seek and skip controls across rotations.
const movie=document.body.classList;
const landscape=matchMedia('(orientation: landscape)');
const exitMovie=document.createElement('button');
exitMovie.id='movieExit';exitMovie.textContent='⤢';exitMovie.setAttribute('aria-label','Exit fullscreen / خروج');
const rate=document.createElement('select');
rate.id='movieSpeed';rate.setAttribute('aria-label','Speed / سرعت');
for(const sp of SPEEDS)rate.add(new Option(sp+'×',sp));
$('controls').append(rate,exitMovie);
let fadeTimer,holding=false;
function reveal(){
  clearTimeout(fadeTimer);
  movie.remove('quiet');
  if(movie.contains('movie')&&!holding&&!audio.paused&&!audio.ended)
    fadeTimer=setTimeout(()=>{if(!audio.paused&&!holding)movie.add('quiet')},3000);
}
function cinema(on){
  if(on==null)on=!movie.contains('movie');
  movie.toggle('movie',on);
  rate.value=String(S.speed);
  holding=false;reveal();
  ANDROID.immersive(on);
}
window.exitCinema=()=>cinema(false);
exitMovie.onclick=window.exitCinema;
rate.onchange=()=>{document.querySelector('#speeds [data-speed="'+rate.value+'"]').click();reveal()};
landscape.addEventListener('change',()=>{if(!$('player').hidden)cinema(landscape.matches)});
for(const event of ['playing','pause','ended','seeking'])audio.addEventListener(event,reveal);
$('player').addEventListener('pointerdown',()=>{holding=true;reveal()},{passive:true});
for(const name of ['pointerup','pointercancel'])window.addEventListener(name,()=>{holding=false;reveal()},{passive:true});
$('player').addEventListener('keydown',reveal);
function fitPicture(){
  const image=$('screen').hidden?$('slide'):$('screen');
  if(!image.naturalWidth||image.style.display==='none')return;
  setStageRatio(image.naturalWidth+' / '+image.naturalHeight,image.naturalWidth/image.naturalHeight);
}
for(const id of ['slide','screen'])$(id).addEventListener('load',fitPicture);
new MutationObserver(fitPicture).observe($('screen'),{attributes:true,attributeFilter:['hidden']});
