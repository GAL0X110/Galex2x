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
edit('player.js','S.liveDeck = IS_EXT',"""if (!offline && S.host) await mobileSlides();
  S.liveDeck = IS_EXT""")
edit('player.js','    offline ||','    ANDROID || offline ||')
edit('player.js','const image = S.slideImgs[ct]?.[st.slide];','const image = S.slideImgs[key] || S.slideImgs[ct]?.[st.slide];')
edit('player.js','async function downloadClass(file, filename, signal) {','''async function downloadClass(file, filename, signal) {
  if(ANDROID) return exportMobile(file,filename,signal);''')
edit('player.js','  I.apply();','  I.apply();\n  mobileLabels();')
edit('player.js',"""$('fsBtn').onclick = async () => {""","""$('fsBtn').onclick = async () => {
  if (ANDROID) return ANDROID.fullscreen();""")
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
edit('lib/deck.js','if (ok) ok.click();','if (ok) return;')
