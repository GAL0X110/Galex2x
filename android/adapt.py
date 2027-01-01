from pathlib import Path
import os
os.chdir('out/web')
def edit(name,old,new):
    p=Path(name)
    s=p.read_text()
    assert old in s,old
    p.write_text(s.replace(old,new))
edit('player.html','<div class="import-options">','''<button class="btn" id="signin" type="button"></button>
<div class="import-options">''')
edit('player.html','</head>','''<style>
#signin{margin:10px auto;display:block;color:inherit;border:1px solid #bd953c;border-radius:14px}
button,.filelink,#seek{min-height:44px;touch-action:manipulation}
#url{font-size:16px}
#speeds button{min-width:40px}
@media(max-width:600px){.url-kbd{display:none}#speeds{flex-wrap:wrap}body.is-player{overflow:auto}}
</style></head>''')
edit('lib/deck.js','chrome.runtime.sendMessage','Promise.resolve')
edit('lib/deck.js','chrome.runtime.onMessage.addListener(', 'window.galexReceive = (')
edit('player.js','S.host = url.origin;',"""if (!ANDROID.select(url.href)) throw Error('HTTPS');
  S.host = url.origin;""")
edit('player.js','else await startFromZip(await fetchZip(zip));',"""else {
      toast(I.lang==='fa'?'دریافت کامل فایل ضبط':'Downloading the full recording','info');
      await startFromZip(await fetchZip(zip));
    }""")
edit('player.js','    offline ||','    ANDROID || offline ||')
edit('player.js','const image = S.slideImgs[ct]?.[st.slide];','const image = S.slideImgs[key] || S.slideImgs[ct]?.[st.slide];')
edit('player.js','async function downloadClass(file, filename, signal) {','''async function downloadClass(file, filename, signal) {
  if(ANDROID) return exportMobile(file,filename,signal);''')
edit('player.js','  I.apply();','  I.apply();\n  mobileLabels();')
edit('player.js',"""$('fsBtn').onclick = async () => {""","""$('fsBtn').onclick = async () => {
  if (ANDROID) return cinema();""")
edit('player.js','const ANDROID =',Path('../../mobile.js').read_text().split('// END FETCH')[0]+'\nconst ANDROID =')
with open('player.js','a') as f:f.write('\n'+Path('../../mobile.js').read_text().split('// END FETCH')[1])
# Older WebViews lack the typed-array helpers used by PDF.js 5.4.
for name in ['lib/pdf/pdf.min.mjs','lib/pdf/pdf.worker.min.mjs']:
    p=Path(name)
    p.write_text("""if(!Uint8Array.prototype.toHex)Object.defineProperty(Uint8Array.prototype,'toHex',{value:function(){return Array.from(this,x=>x.toString(16).padStart(2,'0')).join('')}});
if(!Uint8Array.prototype.toBase64)Object.defineProperty(Uint8Array.prototype,'toBase64',{value:function(){let s='';for(let i=0;i<this.length;i+=8192)s+=String.fromCharCode(...this.subarray(i,i+8192));return btoa(s)}});
""" +p.read_text())
edit('lib/unzip.js','    const range = response.headers',"""    if ([401,403].includes(response.status)) throw Object.assign(new Error('HTTP '+response.status),{denied:true});
    const range = response.headers""")
edit('player.js','    } catch {\n      // Older Connect','    } catch (e) {\n      if(e.denied)throw e;\n      // Older Connect')
for before,after in [('افزونه','برنامه'),('مرورگر','برنامه'),("extension's","app's"),('this browser','this app'),('your browser','your device')]:
    edit('i18n.js',before,after)
# Only the user may confirm university dialogs.
edit('lib/deck.js','if (ok) ok.click();','if (ok && ok.getClientRects().length && !items().length) return;')
# /get has the local WebView origin. Validate that endpoint, then resolve links
# against the final same-origin remote path verified by Player.request().
edit('player.js','if (!response.ok || new URL(response.url).origin !== S.host) continue;',"""const via = new URL(response.url);
      if(via.origin!==location.origin || via.pathname!=='/get') throw Error('ROUTE');
      traceSlide('PDF',0,0,'HTTP '+response.status);
      if([401,403].includes(response.status)) throw Error('AUTH');
      if(!response.ok) continue;
      const base=new URL(response.headers.get('X-Galex-Path')||url.href,url);
      if(base.origin!==S.host) throw Error('ROUTE');""")
edit('player.js','new URL(href, response.url)','new URL(href, base)')
edit('player.js','    } catch {\n      signal?.throwIfAborted();\n      // An unavailable',"""    } catch (err) {
      if(['AUTH','ROUTE'].includes(err.message)) throw err;
      signal?.throwIfAborted();
      // An unavailable""")
edit('player.js',"for (const link of html.querySelectorAll(", """if(html.querySelector('input[type=password]')) throw Error('AUTH');
        for (const link of html.querySelectorAll(""")
edit('player.js',"    card.appendChild(input);","""    card.appendChild(input);
    slideFailure('PDF',slide,0,problem?.message==='AUTH'?'AUTH':doc.pdfFile?'RENDER':'MISSING',()=>{
      doc.pdfDocument=null;
      S.lastVisualKey='';
      updateUI(currentTime());
    });""")
edit('player.js','  } catch {\n    if (S.pdfRequest !== request)', '  } catch (problem) {\n    if (S.pdfRequest !== request)')
edit('player.js','    data,\n    useWasm:', '    data:data.slice(),\n    useWasm:')
edit('player.js','    if (slide >= pdf.numPages)',"    traceSlide('PDF',slide,0,'OPEN');\n    if (slide >= pdf.numPages)")
edit('player.js',"    $('slide').src = canvas.toDataURL();","    traceSlide('PDF',slide,0,'READY');\n    $('slide').src = canvas.toDataURL();")
edit('lib/connect.js',"if (!value?.includes('/default/')) continue;", """if(typeof value!=='string' || !/\\/(default\\/|output\\/index\\.html?([?#]|$))/i.test(value))continue;""")
edit('lib/connect.js','[source, d.playbackFileName]', '[source, d.playbackFileName,d.contentOutputPath,d.playbackContentOutputPath]')
edit('lib/deck.js','function deckDriver() {','function deckDriver(window,document,location) {')
edit('lib/deck.js','deckDriver();',Path('../../frames.js').read_text())
edit('lib/deck.js',"window.__galexDeck || !location.pathname.includes('/output/index.htm')","window.__galexDeck")
edit('player.js',"document.body.classList.add('is-player');","document.body.classList.add('is-player');\n  cinema(landscape.matches);")
with open('player.css','a') as f:f.write('\n'+Path('../../cinema.css').read_text())
Path("assets.js").write_text(Path("../../assets.js").read_text())
edit('player.js','    const shot = S.slideImgs[stageKey(st)]', '    needSlide(st);\n    const shot = S.slideImgs[stageKey(st)]')
edit('player.js','    files = new Map(S.savedFiles);','    await fillOffline(signal);\n    signal.throwIfAborted();\n    files = new Map(S.savedFiles);')
# Avoid the wrong aspect ratio between consecutive screen frames.
edit('player.js',"      setStageRatio('16 / 9', 16 / 9);","      if(scr.naturalWidth)fitPicture();")
edit('lib/deck.js','    for (const layer of root.querySelectorAll', '    let drawn=0;\n    for (const layer of root.querySelectorAll')
edit('lib/deck.js',"    return canvas.toDataURL('image/jpeg', 0.9);","    if(!drawn)return null;\n    return canvas.toDataURL('image/jpeg', 0.9);")
edit('lib/deck.js','      ctx.drawImage(', '      drawn++;\n      ctx.drawImage(')
# Adobe may expose a new slide number before its image layers finish loading.
edit('lib/deck.js','performance.now() + 25000','performance.now() + 65000')
edit('lib/deck.js','    if(!drawn)return null;',"""    if(!drawn)return null;
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let different=0;
    for(let i=0;i<pixels.length;i+=16){
      if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>36 && ++different>=40)break;
    }
    if(different<40)return null;""")
edit('lib/deck.js','            return respond(captureImage());',"""            const jpeg=captureImage();
            if(jpeg)return respond(jpeg);
            stableSince=performance.now();""")
# Keep the last complete frame, including ink, until the new image decodes.
edit('player.js',"    img.style.display = shot ? '' : 'none';","""    if(!shot && doc && !doc.pdf && S.host && !S.offline &&
       img.naturalWidth && img.style.display!=='none'){
      card.style.display='none';
      return;
    }
    img.style.display = shot ? '' : 'none';""")
edit('player.js','      img.src = shot;', '      if(img.src!==shot)img.src=shot;')
