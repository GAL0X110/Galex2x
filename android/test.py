import base64, mimetypes, subprocess, zipfile, re, time, tempfile, threading, os
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
from reportlab.pdfgen.canvas import Canvas
apk=zipfile.ZipFile(next(Path('out').glob('Galex*apk')))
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
class H(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_GET(self):
        u=urlparse(self.path);p=u.path
        status=200;headers={}
        if p=='/get':
            q=parse_qs(u.query);m=re.search(r'(\d+)-(\d+)',q.get('range',[''])[0])
            body=data;typ='application/octet-stream'
            if 'deny' in q['url'][0]:status=403;body=b''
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
    page.add_init_script("""window.parts=[];window.GalexAndroid={select:()=>true,create:(name,id)=>setTimeout(()=>__galexCb(id,window.cancel?0:1),10),write:s=>parts.push(s)>0,finishFile:ok=>window.complete=ok}""")
    ev=page.evaluate
    def waitfor(expr,timeout=12000):
        for i in range(timeout//100):
            if ev(expr):return
            page.wait_for_timeout(100)
        raise TimeoutError(expr)
    for mode in ['local','offline','range','full','light','deny']:
        hits=[]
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
    <button style="width:1011px;height:40px" onclick="paint('blue')">Seek</button>
    <div id="label">Slide 1 / 2</div>
    <ul id="outlinelist"><li>00:10</li><li onclick="label.textContent='Slide 2 / 2'">00:10</li></ul>
    <script>function paint(color){let c=document.querySelector('canvas').getContext('2d');c.fillStyle=color;c.fillRect(0,0,1011,569)}paint('red')</script>"""))
    deck.goto('https://example.org/output/index.htm')
    deck.evaluate(apk.read('assets/lib/deck.js').decode())
    for n,ms in [(0,0),(0,5000),(1,5000)]:
        result=deck.evaluate("""([slide,animMs])=>new Promise(done=>galexReceive({type:'galex-capture',slide,animMs},null,async jpg=>{
        if(!jpg)return done(null);
        let img=new Image;img.src=jpg;await img.decode();
        let c=document.createElement('canvas').getContext('2d');c.drawImage(img,0,0);
        done([label.textContent,...c.getImageData(10,10,1,1).data])}))""",[n,ms])
        print('Presenter',n,ms,result)
        assert result and result[0].startswith('Slide '+str(n+1)) and result[3 if ms else 1]>230
    browser.close()
