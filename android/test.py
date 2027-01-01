import base64, mimetypes, subprocess, zipfile, re, time, tempfile, threading, os
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
from reportlab.pdfgen.canvas import Canvas
apk=zipfile.ZipFile(os.environ.get("TEST_ASSETS") or next(Path('out').glob('Galex*mobile.4.apk')))
csp=Path('Player.java').read_text().split('Policy","')[1].split('"')[0]
tmp=tempfile.TemporaryDirectory()
os.chdir(tmp.name)
for name,src,codec in [('audio','sine=frequency=450:duration=14','-c:a nellymoser -ar 22050'),('screenshare','testsrc2=size=240x180:rate=4:duration=3','-c:v flv')]:
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i',src,*codec.split(),name+'.flv'],check=True)
pdf=Canvas('demo.pdf')
for n in ['red','blue']:
    pdf.setFillColor(n);pdf.rect(0,0,600,850,fill=1);pdf.showPage()
pdf.save()
def event(t,e,k,v):
    return f'<Message><a/><Object><time>{t}</time></Object><String>{e}</String><Array><Object><name>{k}</name><newValue>{v}</newValue></Object></Array></Message>'
main=event(0,'setContentSo','doc','<ctID>A</ctID><documentDescriptor><theName>demo.pdf</theName></documentDescriptor>')+event(0,'setContentSo','ctID','A')+event(4000,'setPdfContentSo','pageIndex',1)+event(5000,'set_WB_So_1','box','<type>rect</type><width>300</width><height>200</height>')
with zipfile.ZipFile('demo.zip','w',8) as z:
    idx=''
    for name,start in [('audio',0),('screenshare',8000)]:
        z.write(name+'.flv')
        idx+=f'<Message><a/><Object><time>{11000 if start else 14000}</time></Object><String>streamRemoved</String><Object><streamName>{name}</streamName><startTime>{start}</startTime></Object></Message>'
    z.write('demo.pdf');z.writestr('indexstream.xml','<r>'+idx+'</r>');z.writestr('mainstream.xml','<r>'+main+'</r>');z.writestr('ftcontent.xml','<r>'+main+'</r>')
data=Path('demo.zip').read_bytes()
with zipfile.ZipFile('demo.zip') as src,zipfile.ZipFile('remote.zip','w') as dst:
    for path in src.namelist():
        if path!='demo.pdf':
            dst.writestr(path,src.read(path).replace(b'<documentDescriptor>',b'<documentDescriptor><theUrl>/course/demo.pdf</theUrl>'))
remote=Path('remote.zip').read_bytes()
with zipfile.ZipFile('remote.zip') as src,zipfile.ZipFile('ppt.zip','w') as dst:
    for path in src.namelist():
        data=src.read(path).replace(b'/course/demo.pdf',b'/_a1/demo/default/viewer.swf').replace(b'demo.pdf',b'demo.pptx')
        if path=='ftcontent.xml':
            data=('<r>'+event(0,'setContentSo','ctID','A')+event(0,'setPptLoaderSo','slideIndex',6)+event(4000,'setPptLoaderSo','animationState','0_5000')+'</r>').encode()
        dst.writestr(path,data)
ppt=Path('ppt.zip').read_bytes()
with zipfile.ZipFile('ppt.zip') as src,zipfile.ZipFile('race.zip','w',8) as dst:
    for path in src.namelist():
        data=src.read(path)
        if path=='ftcontent.xml':
            data=data.replace(event(4000,'setPptLoaderSo','animationState','0_5000').encode(),
                (event(4000,'setPptLoaderSo','slideIndex',7)+event(4000,'setPptLoaderSo','animationState','0_1300')+
                 event(4250,'setPptLoaderSo','animationState','0_1833.3333333333333')).encode())
        dst.writestr(path,data)
race=Path('race.zip').read_bytes()
blue=[]
from PIL import Image,ImageDraw
for color in ['red','blue']:
    im=Image.new('RGB',(1280,720),color)
    ImageDraw.Draw(im).rectangle((0,0,60,60),fill='black')
    im.save(color+'.png')
project=b"""var projectdata={dx:['-','-','-','-','-','-','test','test'],test:{de:1280,df:720,
az:[{ba:'a'},{ba:'b'}],pxi_:[{ca:1,ip_:'red.png'},{ca:2,ip_:'blue.png'}],
a:{ax:['c']},b:{ax:['d']},c:{bk:[{bl:3,ca:1,cb:[1,1,0,0,0,0]}]},
d:{bk:[{bl:3,ca:2,cb:[1,1,0,0,0,0]}]},cc:{aa:[[0],[1000,'e']],ab:{e:{ac:'b',at:17,au:1}}}},};
window.shouldNeverExecute=true;"""
class H(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_GET(self):
        u=urlparse(self.path);p=u.path
        status=200;headers={}
        if p=='/get':
            q=parse_qs(u.query);m=re.search(r'(\d+)-(\d+)',q.get('range',[''])[0])
            data=race if mode=='direct' else ppt if mode=='ppt' else remote if mode in ('remote','retry') else Path('demo.zip').read_bytes();body=data;typ='application/octet-stream'
            endpoint=urlparse(q['url'][0]).path
            if mode=='direct' and endpoint.endswith('/index.htm'):
                body=b'<script src="./data/html/Project.js"></script>'
                headers['X-Galex-Path']='/resolved/output/index.htm'
            elif mode=='direct' and endpoint=='/resolved/output/data/html/Project.js':body=project
            elif mode=='direct' and endpoint.startswith('/resolved/output/data/resources/ha/'):
                if endpoint.endswith('blue.png'):
                    blue.append(1)
                    time.sleep(0.85)
                body=Path(endpoint.split('/')[-1]).read_bytes()
            elif '/course/demo.pdf'  in q['url'][0]:
                if mode=='retry' and not retry:status=403;body=b''
                else:body=Path('demo.pdf').read_bytes();typ='application/pdf';print('remote PDF',len(body))
            elif 'deny' in q['url'][0]:status=403;body=b''
            elif m and 'full' not in q['url'][0]:
                a,b=map(int,m.groups());status=206;body=data[a:b+1];headers['Content-Range']=f'bytes {a}-{b}/{len(data)}'
            hits.append(status)
        else:
            try:body=apk.read('assets'+p)
            except KeyError:print('404',p);self.send_error(404);return
            typ=mimetypes.guess_type(p)[0] or 'application/octet-stream'
            if p.endswith(".js") or p.endswith(".mjs"):typ="application/javascript"
            if p=='/player.html':headers['Content-Security-Policy']=csp
        self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(body)))
        for k,v in headers.items():self.send_header(k,v)
        self.end_headers();self.wfile.write(body)
s=ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
    page=browser.new_page(viewport={'width':360,'height':800},has_touch=True,is_mobile=True)
    page.on('pageerror',lambda e:print('ERROR',e))
    page.on('console',lambda m:print(m.text[:150]) if m.type=='error' else None)
    page.add_init_script("""window.parts=[];window.GalexAndroid={select:()=>true,immersive:on=>window.full=on,create:(name,id)=>setTimeout(()=>__galexCb(id,window.cancel?0:1),10),write:s=>parts.push(s)>0,finishFile:ok=>window.complete=ok}""")
    ev=page.evaluate
    def waitfor(expr,timeout=12000):
        for i in range(timeout//100):
            if ev(expr):return
            page.wait_for_timeout(100)
        raise TimeoutError(expr)
    for mode in (['deny'] if os.getenv('DECK_ONLY') else ['retry','remote','local','offline','range','full','light','deny']):
        hits=[];retry=False
        page.goto(f'http://127.0.0.1:{s.server_port}/player.html')
        print(mode,ev('[document.body.scrollWidth,innerWidth,document.documentElement.lang]'))
        if mode in ['local','offline']:page.set_input_files('#zipfile','demo.zip' if mode=='local' else 'demo.galex')
        else:
            page.fill('#url','https://example.org/'+mode+'.zip')
            if mode=='light':ev("document.querySelector('#light').click()")
            page.tap('#go')
        if mode=='deny':
            page.wait_for_timeout(500);print(hits,page.inner_text('#status'));break
        try:waitfor('audio.currentTime>0.1',timeout=12000)
        except:
            print(page.inner_text('body')[-500:],hits);raise
        page.tap('[data-speed="2"]')
        print('playing',ev('[audio.playbackRate,document.body.scrollWidth]'),hits)
        if mode=='retry':
            waitfor("document.querySelector('.slideNotice').textContent.includes('AUTH')")
            assert hits.count(403)==1
            retry=True
            page.tap('.slideNotice button:last-child')
            waitfor('slide.naturalWidth>0')
            print('retry OK',hits)
        if mode=='remote':
            page.wait_for_timeout(900)
            print('remote image width',ev('slide.naturalWidth'),page.inner_text('#card'))
            assert ev('slide.naturalWidth')>0
            page.set_viewport_size({'width':850,'height':390})
            waitfor('window.full && stage.offsetHeight>370')
            print('landscape PDF',ev('[stage.offsetWidth,stage.offsetHeight,audio.currentTime,audio.playbackRate]'))
            assert not page.is_visible("#topbar")
            assert ev("document.elementFromPoint(innerWidth/2,5).closest('#stage')!==null")
            waitfor("document.body.classList.contains('quiet')",5000)
            page.touchscreen.tap(400,150)
            page.tap('#play')
            waitfor('audio.paused')
            page.wait_for_timeout(3300)
            assert page.is_visible('#play')
            for i in range(2):
                page.tap('#back15');page.wait_for_timeout(200)
            print('back',ev('audio.currentTime'))
            page.tap('#fwd15');page.wait_for_timeout(300)
            print('forward',ev('audio.currentTime'))
            ev("seek.value=650;seek.dispatchEvent(new Event('change'))")
            waitfor("!document.querySelector('#screen').hidden && document.querySelector('#screen').naturalWidth>0")
            print('landscape screen',ev('[stage.offsetWidth,stage.offsetHeight]'))
            page.tap('#movieExit')
            waitfor('!window.full')
            page.tap('#fsBtn')
            waitfor('window.full')
            page.set_viewport_size({'width':360,'height':800})
            waitfor('!window.full')
            assert ev('audio.paused && audio.playbackRate===2 && audio.currentTime>8')
        if mode=='local':
            for t in [2,6,9]:
                waitfor(f'audio.currentTime>{t}')
                print(ev("""()=>{let c=document.createElement('canvas').getContext('2d');if(slide.naturalWidth)c.drawImage(slide,0,0,5,5);return [audio.currentTime,[...c.getImageData(2,2,1,1).data],board.getContext('2d').getImageData(0,0,board.width,board.height).data.some(x=>x),document.querySelector('#screen').naturalWidth]}"""))
            ev("window.cancel=true;saveClass.click()");page.wait_for_timeout(350);print(page.inner_text('#saveStatus'))
            ev("window.cancel=false;saveClass.click()");waitfor('window.complete===true',timeout=5000)
            Path('demo.galex').write_bytes(b''.join(map(base64.b64decode,ev('parts'))))
            print(page.inner_text('#saveStatus'),Path('demo.galex').stat().st_size)
        if mode=='offline':
            ev("skipSeconds.value=23;skipSeconds.dispatchEvent(new Event('change'));document.querySelector('#langSeg [data-lang=en]').click()")
            print(ev('[forwardSkipLabel.textContent,document.documentElement.lang]'))
    assert hits==[403]
    # The Presenter driver runs in an unprivileged page. Exercise its own
    # position/seek/capture logic against a locally generated two-slide deck.
    deck=browser.new_page(viewport={'width':1100,'height':800})
    deck.route('https://example.org/output/index.htm',lambda r:r.fulfill(content_type='text/html',body="""<body style="margin:0"><div id="id_contentview" style="width:1011px;height:569px"><canvas width="1011" height="569"></canvas></div>
    <button style="width:1011px;height:40px" onclick="paint(event.clientX>160?'blue':'red')">Seek</button>
    <div id="label">Slide 1 / 2</div>
    <ul id="outlinelist"><li>00:10</li><li onclick="label.textContent='Slide 2 / 2'">00:10</li></ul>
    <script>function paint(color){let c=document.querySelector('canvas').getContext('2d');c.fillStyle=color;c.fillRect(0,0,1011,569);c.fillStyle='black';c.fillRect(50,50,100,60)}paint('red')</script>"""))
    deck.goto('https://example.org/output/index.htm')
    driver=apk.read('assets/lib/deck.js').decode()
    deck.evaluate('(()=>{'+driver+'\n})()')
    for n,ms in [(0,0),(0,5000),(1,5000)]:
        result=deck.evaluate("""([slide,animMs])=>new Promise(done=>{
        const id=slide*10000+animMs+1;
        const interval=setInterval(async()=>{
        const jpg=galexPoll(id,slide,animMs);
        if(jpg==='SEEK'||jpg==='LOADING')return;
        clearInterval(interval);
        if(!jpg)return done(null);
        let img=new Image;img.src=jpg;await img.decode();
        let c=document.createElement('canvas').getContext('2d');c.drawImage(img,0,0);
        done([label.textContent,...c.getImageData(10,10,1,1).data])},100)})""",[n,ms])
        print('Presenter',n,ms,result)
        assert result and result[0].startswith('Slide '+str(n+1)) and result[3 if ms else 1]>230
    # Exercise URL -> recording parser -> native poll script -> JPEG -> player.
    mode='ppt';hits=[]
    deck.evaluate("""()=>{label.textContent='Slide 7 / 8';paint('red');
        for(let i=0;i<6;i++){const li=document.createElement('li');li.textContent='00:10';outlinelist.appendChild(li)}}""")
    def native_stage(url,slide,ms,job):
        assert url=='https://example.org/_a1/demo/output/index.htm' and slide==6
        for _ in range(80):
            v=deck.evaluate('(function(){if(!window.galexPoll){'+driver+'\n}return window.galexPoll('+str(job+99999)+','+str(slide)+','+str(ms)+')})()')
            if v not in ['LOADING','SEEK']:return v
            deck.wait_for_timeout(100)
        return 'TIMEOUT'
    images=[native_stage('https://example.org/_a1/demo/output/index.htm',6,ms,i) for i,ms in enumerate([0,5000])]
    assert all(j.startswith('data:image/jpeg;base64,') for j in images)
    page.expose_function('runStage',lambda u,s,m,i:images[int(m==5000)] if s==6 and u.endswith('/_a1/demo/output/index.htm') else 'PATH')
    page.add_init_script("""addEventListener('DOMContentLoaded',()=>{
        GalexAndroid.stage=(u,s,m,id)=>runStage(u,s,m,id).then(j=>__galexCb(id,j));
        GalexAndroid.release=()=>{};
    })""")
    page.goto(f'http://127.0.0.1:{s.server_port}/player.html')
    page.fill('#url','https://example.org/ppt.zip')
    page.tap('#go')
    waitfor('audio.currentTime>0 && slide.naturalWidth>0')
    page.set_viewport_size({'width':850,'height':390})
    waitfor('window.full && stage.offsetHeight>370')
    def pixel():
        return ev("""()=>{const c=document.createElement('canvas').getContext('2d');c.drawImage(slide,0,0,5,5);return [...c.getImageData(2,2,1,1).data]}""")
    print('PPT landscape',ev('[stage.offsetWidth,stage.offsetHeight,slide.naturalWidth]'),pixel())
    assert pixel()[0]>230 and pixel()[2]<30 and not page.is_visible('#card')
    waitfor('audio.currentTime>4.3')
    print('PPT build',pixel())
    assert pixel()[2]>230 and pixel()[0]<30
    mode='direct';hits=[]
    page.set_viewport_size({'width':390,'height':850})
    page.goto(f'http://127.0.0.1:{s.server_port}/player.html')
    ev("()=>{GalexAndroid.stage=()=>{window.unexpected=true}}")
    page.fill('#url','https://example.org/ppt.zip')
    page.tap('#go')
    waitfor('audio.currentTime>0 && slide.naturalWidth===1280')
    assert pixel()[0]>230 and pixel()[2]<30
    ev("()=>{window.blanks=0;requestAnimationFrame(function check(){if(!slide.naturalWidth||!slide.offsetWidth||card.offsetWidth)blanks++;if(audio.currentTime<6)requestAnimationFrame(check)})}")
    page.tap('[data-speed="2"]')
    waitfor('audio.currentTime>7.1')
    print('blank frames, shared asset downloads',ev('blanks'),len(blue))
    assert ev('blanks===0') and len(blue)==1
    print(pixel(),ev("audio.currentTime"),page.locator("details pre").text_content())
    assert pixel()[2]>230 and pixel()[0]<30
    print("security",ev("[typeof window.unexpected,typeof window.shouldNeverExecute]"),page.locator("details pre").text_content())
    assert ev("!window.unexpected && !window.shouldNeverExecute")
    assert 'DIRECT' in page.locator('details pre').text_content()
    print('Direct layers and build PASS')
    browser.close()
