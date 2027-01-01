// Run in the Presenter WebView only. Never read cross-origin frames.
function findPresenter(w,depth=0){
  try{
    const d=w.document;
    if(!d.body || depth>4)return;
    if(d.querySelector('input[type=password]'))return 'AUTH';
    if(d.querySelector('#id_contentview canvas,#id_contentview img')&&d.querySelector('#outlinelist li')){
      if(!w.galexReceive)deckDriver(w,d,w.location);
      if(w.galexReceive)return w;
    }
    for(let i=0;i<Math.min(12,w.frames.length);i++){
      const inner=findPresenter(w.frames[i],depth+1);
      if(inner)return inner;
    }
  }catch{}
}
window.galexPoll=(id,slide,animMs)=>{
  const frame=findPresenter(window);
  if(!frame)return 'LOADING';
  if(frame==='AUTH')return 'AUTH';
  if(frame.job!==id){
    frame.job=id;
    frame.jpg='SEEK';
    frame.galexReceive({type:'galex-capture',slide,animMs},null,x=>{
      if(frame.job===id)frame.jpg=x||'CAPTURE';
    });
  }
  return frame.jpg;
};
