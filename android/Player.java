package app.galex2x.mobile;
import android.app.*;
import android.os.*;
import android.net.Uri;
import android.content.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.*;

public class Player extends Activity {
    static final String HOME="https://galex.invalid";
    FrameLayout root;
    WebView player, login, deck;
    LinearLayout panel;
    volatile String origin="";
    String driver;
    ValueCallback<Uri[]> picker;
    OutputStream output;
    Uri target;
    int ticket;
    boolean full;
    WebView web(){
        WebView v=new WebView(this);
        WebSettings s=v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMediaPlaybackRequiresUserGesture(v!=player && player!=null);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        return v;
    }
    public void onCreate(Bundle b){
        super.onCreate(b);
        if(Build.VERSION.SDK_INT>=28){
            android.view.WindowManager.LayoutParams lp=getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode=android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_NEVER;
            getWindow().setAttributes(lp);
        }
        root=new FrameLayout(this);
        setContentView(root);
        player=web();
        root.addView(player);
        player.setBackgroundColor(0xff171717);
        player.addJavascriptInterface(new Bridge(),"GalexAndroid");
        player.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !r.getUrl().toString().equals(HOME+"/player.html");}
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if(!u.toString().startsWith(HOME+"/"))return error(403);
                String p=u.getPath().substring(1);
                if(p.equals("get"))return request(u);
                if(p.contains(".."))return error(403);
                String mime=p.endsWith(".js")||p.endsWith(".mjs")?"application/javascript":p.endsWith(".html")?"text/html":p.endsWith(".css")?"text/css":p.endsWith(".wasm")?"application/wasm":p.endsWith(".woff2")?"font/woff2":"application/octet-stream";
                try{
                    Map<String,String> h=new HashMap<>();
                    if(p.equals("player.html"))h.put("Content-Security-Policy","default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; img-src 'self' data: blob:; media-src blob:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
                    return new WebResourceResponse(mime,mime.startsWith("text")?"UTF-8":null,200,"OK",h,getAssets().open(p));
                }catch(Exception e){return error(404);}
            }
        });
        player.setWebChromeClient(new WebChromeClient(){
            public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(picker!=null)return false;
                picker=cb;
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),1);
                return true;
            }
        });
        player.loadUrl(HOME+"/player.html");
    }
    static String host(String url){
        try{
            URL u=new URL(url);
            if(!"https".equals(u.getProtocol())||u.getUserInfo()!=null||url.contains("\\")||!u.getHost().matches("[A-Za-z0-9.-]+")||u.getHost().equalsIgnoreCase("galex.invalid"))return "";
            return "https://"+u.getAuthority();
        }catch(Exception e){return "";}
    }
    WebResourceResponse error(int code){
        return new WebResourceResponse("text/plain","UTF-8",code,"Unavailable",null,new ByteArrayInputStream(new byte[0]));
    }
    WebResourceResponse request(Uri u){
        String url=u.getQueryParameter("url"), range=u.getQueryParameter("range");
        CookieManager jar=CookieManager.getInstance();
        try{
            for(int i=0;i<6;i++){
                if(origin.isEmpty()||!origin.equals(host(url)))return error(403);
                HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();
                c.setInstanceFollowRedirects(false);
                c.setUseCaches(false);
                c.setConnectTimeout(15000); c.setReadTimeout(45000);
                c.setRequestProperty("Accept-Encoding","identity");
                String cookie=jar.getCookie(url);
                if(cookie!=null)c.setRequestProperty("Cookie",cookie);
                if(range!=null&&range.matches("bytes=[0-9]+-[0-9]+"))c.setRequestProperty("Range",range);
                int code=c.getResponseCode();
                for(Map.Entry<String,List<String>> h:c.getHeaderFields().entrySet())
                    if("Set-Cookie".equalsIgnoreCase(h.getKey()))for(String val:h.getValue())jar.setCookie(url,val);
                if(code>=300&&code<400){
                    url=new URL(new URL(url),c.getHeaderField("Location")).toString();
                    c.disconnect();continue;
                }
                if(code!=200&&code!=206){c.disconnect();return error(code>=400?code:502);}
                Map<String,String> h=new HashMap<>();
                for(String k:new String[]{"Content-Length","Content-Range"})if(c.getHeaderField(k)!=null)h.put(k,c.getHeaderField(k));
                h.put("Cache-Control","no-store");
                h.put("X-Galex-Path",new URL(url).toURI().getRawPath());
                h.put("X-Content-Type-Options","nosniff");
                h.put("Content-Security-Policy","default-src 'none'; sandbox");
                String type=String.valueOf(c.getContentType()).contains("text/html")?"text/html":"application/octet-stream";
                return new WebResourceResponse(type,null,code,"OK",h,c.getInputStream());
            }
        }catch(Exception ignored){}
        return error(502);
    }
    void js(String s){player.evaluateJavascript(s,null);}
    void reply(int id,String result){js("window.__galexCb("+id+","+result+")");}
    class Bridge {
        @JavascriptInterface public boolean select(String url){origin=host(url);return !origin.isEmpty();}
        @JavascriptInterface public void login(String url){if(!host(url).isEmpty())runOnUiThread(()->signIn(url));}
        @JavascriptInterface public void immersive(boolean enabled){runOnUiThread(()->{
            full=enabled;getWindow().getDecorView().setSystemUiVisibility(full?5894:0);
        });}
        @JavascriptInterface public void create(String name,int id){runOnUiThread(()->{
            ticket=id;
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name),2);
        });}
        @JavascriptInterface public synchronized boolean write(String bytes){
            try{output.write(android.util.Base64.decode(bytes,0));return true;}catch(Exception e){return false;}
        }
        @JavascriptInterface public synchronized boolean finishFile(boolean ok){return closeFile(ok);}
        @JavascriptInterface public void stage(String url,int slide,double ms,int id){
            runOnUiThread(()->capture(url,slide,ms,id));
        }
        @JavascriptInterface public void release(){runOnUiThread(()->dropDeck());}
    }
    boolean closeFile(boolean ok){
        try{if(output!=null)output.close();}catch(Exception e){ok=false;}
        if(!ok&&target!=null)try{android.provider.DocumentsContract.deleteDocument(getContentResolver(),target);}catch(Exception ignored){}
        output=null;target=null;return ok;
    }
    protected void onActivityResult(int code,int result,Intent data){
        Uri u=result==RESULT_OK&&data!=null?data.getData():null;
        if(u!=null&&!"content".equals(u.getScheme()))u=null;
        if(code==1&&picker!=null){picker.onReceiveValue(u==null?null:new Uri[]{u});picker=null;}
        if(code==2){
            target=u;
            try{if(u!=null)output=getContentResolver().openOutputStream(u,"wt");}catch(Exception ignored){}
            reply(ticket,output!=null?"1":u==null?"0":"-1");
        }
    }
    class Remote extends WebViewClient {
        public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
            String h=host(r.getUrl().toString());
            return h.isEmpty()||(v==deck&&!origin.equals(h));
        }
    }
    void signIn(String url){
        if(login!=null)return;
        panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);
        Button done=new Button(this);done.setText("بازگشت  •  Return");
        done.setOnClickListener(v->dismissLogin());
        panel.addView(done);
        TextView site=new TextView(this);panel.addView(site);
        login=web();
        login.setWebViewClient(new Remote(){
            public void onPageStarted(WebView v,String s,android.graphics.Bitmap icon){site.setText(host(s));}
        });
        panel.addView(login,new LinearLayout.LayoutParams(-1,0,1));
        root.addView(panel);login.loadUrl(url);
    }
    void dismissLogin(){
        root.removeView(panel);panel.removeView(login);login.destroy();login=null;
    }
    String presentation, deckError;
    String lastDeckState="";
    void state(String code){
        if(activeJob!=0&&!lastDeckState.equals(code)){
            lastDeckState=code;
            js("window.nativeDeckStatus?.("+activeJob+","+org.json.JSONObject.quote(code)+")");
        }
    }
    int activeJob;
    void failStage(int id,String code){
        activeJob=0;
        reply(id,org.json.JSONObject.quote(code));
    }
    void dropDeck(){
        activeJob=0;
        if(deck!=null){root.removeView(deck);deck.destroy();deck=null;}
    }
    void capture(String url,int slide,double ms,int id){
        if(origin.isEmpty()||!origin.equals(host(url))||!Uri.parse(url).getPath().matches(".*/output/index\\.html?")){
            failStage(id,"PATH");return;
        }
        if(deck==null||!url.equals(presentation)){
            dropDeck();presentation=url;deckError=null;
            deck=web();
            deck.getSettings().setUseWideViewPort(true);
            // Presenter needs the desktop outline and timeline. The sign-in
            // WebView keeps its platform identity and its normal cookie jar.
            WebSettings ds=deck.getSettings();
            String ua=ds.getUserAgentString().replaceFirst("\\([^)]*Android[^)]*\\)","(X11; Linux x86_64)")
                .replace(" Mobile "," ").replace("Version/4.0 ","");
            ds.setUserAgentString(ua);
            deck.setInitialScale(100);
            root.addView(deck,0,new FrameLayout.LayoutParams(1011,800));
            deck.setBackgroundColor(0xffffffff);
            deck.setWebChromeClient(new WebChromeClient(){
                public boolean onConsoleMessage(ConsoleMessage msg){
                    if(msg.messageLevel()==ConsoleMessage.MessageLevel.ERROR)state("JS_ERROR");
                    return true;
                }
            });
            deck.setWebViewClient(new Remote(){
                public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                    boolean blocked=super.shouldOverrideUrlLoading(v,r);
                    if(v==deck&&r.isForMainFrame()){
                        state(blocked?"BLOCKED":"REDIRECT");if(blocked)deckError="BLOCKED";
                    }
                    return blocked;
                }
                public void onPageStarted(WebView v,String u,android.graphics.Bitmap b){
                    if(v==deck)state("START");
                }
                public void onPageCommitVisible(WebView v,String u){
                    if(v==deck)state("VISIBLE");
                }
                public void onPageFinished(WebView v,String u){
                    if(v==deck)state("FINISHED");
                }
                public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                    if(deck==v){failStage(activeJob,"RENDER");dropDeck();}
                    return true;
                }
                public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse resp){
                    if(v!=deck)return;
                    if(r.isForMainFrame())deckError="HTTP "+resp.getStatusCode();
                    else state("RESOURCE "+resp.getStatusCode());
                }
                public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError err){
                    if(v!=deck)return;
                    if(r.isForMainFrame())deckError=err.getErrorCode()==ERROR_FAILED_SSL_HANDSHAKE?"TLS":"WEB "+err.getErrorCode();
                    else state("RESOURCE "+err.getErrorCode());
                }
            });
            deck.loadUrl(url);
        }
        if(driver==null)try(InputStream in=getAssets().open("lib/deck.js")){
            try(Scanner sc=new Scanner(in,"UTF-8")){driver=sc.useDelimiter("\\A").next();}
        }catch(Exception e){reply(id,"null");return;}
        activeJob=id;state("NAV");poll(deck,slide,ms,id,580,"LOADING");
    }
    void poll(WebView v,int slide,double ms,int id,int left,String state){
        if(v!=deck||id!=activeJob)return;
        if(deckError!=null){failStage(id,deckError);return;}
        if(left<=0){failStage(id,state);return;}
        if(v.getUrl()==null||origin.isEmpty()||!origin.equals(host(v.getUrl()))){
            player.postDelayed(()->poll(v,slide,ms,id,left-1,state),220);
            return;
        }
        // A pending analytics request must not block an already interactive deck.
        String script="(function(){if(!window.galexPoll){"+driver+"\n}return window.galexPoll("+id+","+slide+","+ms+")})()";
        v.evaluateJavascript(script,json->{
            if(v!=deck||id!=activeJob)return;
            String value="";
            try{
                Object decoded=new org.json.JSONTokener(json).nextValue();
                if(decoded instanceof String)value=(String)decoded;
            }catch(Exception ignored){}
            if(value.equals("AUTH")||value.equals("CAPTURE")){
                failStage(id,value);return;
            }
            String prefix="data:image/jpeg;base64,";
            if(value.startsWith(prefix)){
                if(value.length()>5000000||!value.substring(prefix.length()).matches("[A-Za-z0-9+/=]+")){
                    failStage(id,"INVALID");return;
                }
                activeJob=0;
                reply(id,org.json.JSONObject.quote(value));return;
            }
            if(value.equals("SEEK"))state("DOM");
            String next=value.equals("SEEK")?"SEEK":value.equals("LOADING")?"LOADING":"SCRIPT";
            player.postDelayed(()->poll(v,slide,ms,id,left-1,next),220);
        });
    }
    public void onBackPressed(){
        if(login!=null)dismissLogin();
        else if(full)js("window.exitCinema()");
        else super.onBackPressed();
    }
    protected void onPause(){js("window.mobilePause?.()");player.onPause();super.onPause();}
    protected void onResume(){super.onResume();player.onResume();}
    protected void onDestroy(){
        dropDeck();if(login!=null)dismissLogin();
        root.removeView(player);player.destroy();closeFile(false);super.onDestroy();
    }
}
