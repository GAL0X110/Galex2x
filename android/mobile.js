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
  $('aboutVersion').textContent=tr('about.version','0.4.2 Android');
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
async function mobileSlides(){
  let count=0;
  const todo=[...S.saveDocs].filter(([ct])=>S.info.docs[ct].presenterPath);
  const total=todo.reduce((n,[,items])=>n+items.size,0);
  if(!total)return;
  const bar=document.createElement('button');
  bar.className='btn btn-primary';
  $('player').prepend(bar);
  let stop=false;
  bar.onclick=()=>{stop=true;bar.disabled=true;ANDROID.release();window.__galexCb(bridgeSeq,null);};
  try{
    for(const [ct,items] of todo){
      const paths=S.info.docs[ct].presenterPaths;
      for(const [key,st] of items){
        if(stop)return;
        bar.textContent=(I.lang==='fa'?'رد کردن آماده‌سازی اسلایدها':'Skip slide preparation')+' · '+(++count)+' / '+total;
        for(const path of paths){
          const jpg=await bridgeCall('stage',S.host+path,st.slide,st.animMs||0);
          if(jpg){
            S.slideImgs[key]=URL.createObjectURL(await (await fetch(jpg)).blob());
            S.lastVisualKey='';
            break;
          }
        }
        if(stop)return;
        if(!S.slideImgs[key]){
          toast(tr('err.slideImage'),'error');
          break;
        }
      }
    }
  }finally{bar.remove();ANDROID.release();}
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
