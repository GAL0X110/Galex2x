// Adobe Presenter publishes a literal project table and raster layers alongside
// its HTML player. Parse data only. Never execute remote JS in the bridge view.
export function projectData(text){
  if(text.length>12e6)throw Error('FORMAT');
  const start=/^\s*(?:var\s+)?projectdata\s*=\s*/i.exec(text);
  if(!start)throw Error('FORMAT');
  let at=start[0].length,nodes=0;
  const token=/\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|[a-zA-Z_$][\w$]*|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[{}[\],:])/iy;
  function next(){
    token.lastIndex=at;
    const m=token.exec(text);
    if(!m||++nodes>900000)throw Error('FORMAT');
    at=token.lastIndex;
    return m[1];
  }
  function value(v,depth){
    if(depth>32)throw Error('FORMAT');
    if(v==='{'||v==='['){
      const array=v==='[',end=array?']':'}',out=array?[]:Object.create(null);
      let k=next();
      while(k!==end){
        if(array)out.push(value(k,depth+1));
        else {
          if(next()!==':')throw Error('FORMAT');
          out[k.replace(/^['"]|['"]$/g,'')]=value(next(),depth+1);
        }
        k=next();
        if(k===',')k=next();else if(k!==end)throw Error('FORMAT');
      }
      return out;
    }
    if(/^['"]/.test(v))return v.slice(1,-1);
    if(Number.isFinite(Number(v)))return Number(v);
    if(['true','false','null'].includes(v))return JSON.parse(v);
    throw Error('FORMAT');
  }
  const project=value(next(),0);
  if(!Array.isArray(project?.dx))throw Error('FORMAT');
  return project;
}

export function stagePlan(project,index,ms){
  const slide=project[project.dx[index]];
  if(!slide||!Array.isArray(slide.az)||!Array.isArray(slide.pxi_))throw Error('FORMAT');
  const w=slide.de,h=slide.df;
  if(!(w>0&&h>0&&w<=4096&&h<=4096&&w*h<=8500000))throw Error('FORMAT');
  const visibility=new Map();
  const times=slide.cc?.aa||[];
  for(const [t,...ids] of times){
    for(const id of ids){
      const effect=slide.cc.ab?.[id];
      if(!effect?.ac)continue;
      const change=[effect,...(effect.an||[])].find(e=>e.at===17);
      if(!change)continue;
      const show=Number(change.au)!==0;
      if(!visibility.has(effect.ac))visibility.set(effect.ac,!show);
      if(t<=ms)visibility.set(effect.ac,show);
    }
  }
  const tiers=[project[slide.dj],slide].filter(Boolean);
  const layers=[];
  for(const tier of tiers){
    const names=new Map(tier.pxi_.map(x=>[x.ca,x.ip_]));
    for(const id of ['bg_',...tier.az.map(o=>o.ba)]){
      if(visibility.get(id)===false)continue;
      for(const key of tier[id]?.ax||[]){
        const obj=tier[key];
        for(const fill of obj?.bk||[]){
          if(fill.bl===3){
            const name=names.get(fill.ca);
            if(!/^[\w.-]+\.(png|jpe?g|webp)$/i.test(name)||!Array.isArray(fill.cb)||fill.cb.length!==6||!fill.cb.every(Number.isFinite))throw Error('FORMAT');
            layers.push({name,matrix:fill.cb});
          }else if(fill.bl===1&&/^[\d., ]+$/.test(fill.bf)){
            layers.push({color:fill.bf,paths:obj.bq||[]});
          }
        }
      }
    }
  }
  if(layers.length>400||!layers.some(l=>l.name))throw Error('FORMAT');
  return {w,h,layers,key:JSON.stringify([w,h,layers])};
}

export function createRenderer(){
  const projects=new Map(), images=new Map(), results=new Map();
  function cached(map,key,load,limit){
    if(!map.has(key)){
      if(map.size>=limit)map.delete(map.keys().next().value);
      const promise=load().catch(e=>{map.delete(key);throw e});
      map.set(key,promise);
    }
    return map.get(key);
  }
  async function read(url,origin,signal){
    if(url.origin!==origin||url.protocol!=='https:'||url.username||url.password)throw Error('ROUTE');
    const res=await fetch(url,{signal,credentials:'include'});
    if([401,403].includes(res.status))throw Error('AUTH');
    if(!res.ok)throw Error('HTTP '+res.status);
    const base=new URL(res.headers.get('X-Galex-Path')||url.href,url);
    if(base.origin!==origin)throw Error('ROUTE');
    return {res,base};
  }
  async function render(url,index,ms,signal,log){
    const origin=url.origin;
    const {data,root}=await cached(projects,url.href,async()=>{
      log('INDEX');
      const {res,base}=await read(url,origin,signal);
      const html=await res.text();
      if(/type\s*=\s*['"]?password/i.test(html))throw Error('AUTH');
      const src=html.match(/<script\b[^>]*\bsrc\s*=\s*['"]([^'"]*\/Project\.js(?:\?[^'"]*)?)['"]/i)?.[1];
      if(!src)throw Error('FORMAT');
      const file=new URL(src,base);
      if(!file.pathname.toLowerCase().endsWith('/data/html/project.js'))throw Error('FORMAT');
      log('PROJECT');
      const script=await read(file,origin,signal);
      const table=await script.res.text();
      if(/<input[^>]*type\s*=\s*['"]?password/i.test(table))throw Error('AUTH');
      return {data:projectData(table),root:new URL('../resources/ha/',file)};
    },8);
    const plan=stagePlan(data,index,ms);
    const key=root.href+plan.key;
    return cached(results,key,async()=>{
      log('LAYERS');
      const c=document.createElement('canvas');c.width=plan.w;c.height=plan.h;
      const ctx=c.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
      const chunks=plan.layers;
      for(let i=0;i<chunks.length;i+=4){
        const batch=chunks.slice(i,i+4);
        const decoded=await Promise.all(batch.map(async l=>{
          if(!l.name)return null;
          const image=new URL(l.name,root);
          return cached(images,image.href,async()=>{
            const {res}=await read(image,origin,signal);
            const blob=await res.blob();
            if(blob.size>16e6)throw Error('FORMAT');
            return createImageBitmap(blob);
          },34);
        }));
        signal.throwIfAborted();
        batch.forEach((l,j)=>{
          ctx.save();
          if(l.name){
            const [sx,sy,a,b,x,y]=l.matrix;
            ctx.setTransform(sx,a,b,sy,x,y);ctx.drawImage(decoded[j],0,0);
          }else{
            ctx.fillStyle='rgba('+l.color+')';
            for(const path of l.paths){
              ctx.beginPath();
              for(const [op,x,y] of path.bp||[]){
                if(op===0)ctx.moveTo(x,y);else if(op===1)ctx.lineTo(x,y);
              }
              ctx.fill();
            }
          }
          ctx.restore();
        });
      }
      const pixels=ctx.getImageData(0,0,c.width,c.height).data;
      let count=0;
      for(let i=0;i<pixels.length;i+=12)if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>50)count++;
      if(count<30)throw Error('EMPTY');
      const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',0.94));
      if(!blob)throw Error('RENDER');
      return URL.createObjectURL(blob);
    },128);
  }
  return render;
}
