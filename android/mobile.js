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
  $('aboutVersion').textContent=tr('about.version','0.4.2 Android · 2');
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
let preparing=false, failures=[];
function traceSlide(kind,slide,ms,code){
  summary.textContent=I.lang==='fa'?'گزارش محلی اسلایدها':'Local slide diagnostics';
  const safe=/^(HTTP [0-9]{3}|READY|OPEN|AUTH|MISSING|RENDER|CAPTURE|INVALID|LOADING|SEEK|NETWORK|PATH|SCRIPT|SKIP|TIMEOUT)$/.test(code)?code:'INVALID';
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
    if(preparing)return;
    failures=failures.filter(f=>f.kind!==kind);
    renderFailure();
    await retry();
  });
}
let slideTask;
async function mobileSlides(firstReady=()=>{}){
  if(preparing)return;
  let count=0,active=0;
  const todo=[...S.saveDocs].filter(([ct])=>!S.info.docs[ct].pdf);
  const total=todo.reduce((n,[,items])=>n+items.size,0);
  if(!total)return;
  preparing=true;
  const bar=document.createElement('button');
  bar.className='btn btn-primary stageWait';
  const manual=document.createElement('button');
  manual.className='btn stageWait';
  manual.textContent=I.lang==='fa'?'نمایش پنجرهٔ پاورپوینت':'Show Presenter';
  manual.onclick=()=>ANDROID.presenter();
  $('player').prepend(bar,manual);
  let stop=false;
  bar.onclick=()=>{
    stop=true;bar.disabled=true;ANDROID.release();
    if(active)window.__galexCb(active,'SKIP');
  };
  try{
    for(const [ct,items] of todo){
      const paths=S.info.docs[ct].presenterPaths||[];
      const queue=new Map(items);
      while(queue.size){
        const wanted=stageKey(stateAt(S.snaps,trimToOrig(S.iv,currentTime())));
        const key=queue.has(wanted)?wanted:queue.keys().next().value;
        const st=queue.get(key);queue.delete(key);
        if(stop)return;
        count++;
        if(S.slideImgs[key])continue;
        bar.textContent=(I.lang==='fa'?'رد کردن آماده‌سازی اسلایدها':'Skip slide preparation')+' · '+count+' / '+total;
        let code='PATH';
        for(const path of paths){
          const url=new URL(path,S.host);
          if(url.origin!==S.host||url.protocol!=='https:')continue;
          if(S.session)url.searchParams.set('session',S.session);
          const pending=bridgeCall('stage',url.href,st.slide,st.animMs||0);
          active=bridgeSeq;
          const timer=setTimeout(()=>{ANDROID.release();window.__galexCb(active,'TIMEOUT')},145000);
          let result;
          try{result=await pending;}finally{clearTimeout(timer);active=0;}
          if(typeof result==='string'&&result.startsWith('data:image/jpeg;base64,')){
            try{
              const blob=await (await fetch(result)).blob();
              const bitmap=await createImageBitmap(blob);bitmap.close();
              S.slideImgs[key]=URL.createObjectURL(blob);
              traceSlide('PPT',st.slide,st.animMs,'READY');
              S.lastVisualKey='';
              updateUI(currentTime());
              break;
            }catch{code='INVALID';}
          }else code=/^(HTTP [0-9]{3}|AUTH|CAPTURE|INVALID|LOADING|SEEK|NETWORK|PATH|SCRIPT|SKIP|TIMEOUT)$/.test(result)?result:'INVALID';
          traceSlide('PPT',st.slide,st.animMs,code);
          if(stop||['AUTH','HTTP 401','HTTP 403'].includes(code))break;
        }
        firstReady();
        if(!S.slideImgs[key]){
          slideFailure('PPT',st.slide,st.animMs,code,mobileSlides);
          if(code!=='CAPTURE')break;
        }
      }
    }
  }finally{preparing=false;bar.remove();manual.remove();ANDROID.release();}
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
