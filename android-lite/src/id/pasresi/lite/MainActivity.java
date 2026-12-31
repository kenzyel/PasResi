package id.pasresi.lite;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.print.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.UUID;
import java.util.LinkedHashSet;

public class MainActivity extends Activity {
 private static final String HOST="pasresi-ronin.workspace-m-1652.chatgpt.site", SITE="https://"+HOST+"/";
 private static final int PICK=41,CAMERA=42,SAVE=43;
 private WebView web;
 private ValueCallback<Uri[]> chooser;
 private PermissionRequest camera;
 private volatile boolean trusted=false;
 private File saveFile;
 private final PdfBridge pdf=new PdfBridge();
 private boolean allowed(Uri uri){return uri!=null&&"https".equals(uri.getScheme())&&HOST.equals(uri.getHost())&&(uri.getPort()==-1||uri.getPort()==443);}
 @Override public void onCreate(Bundle b){
  super.onCreate(b);
  getWindow().setStatusBarColor(0xff112f37);getWindow().setNavigationBarColor(0xff112f37);
  web=new WebView(this);setContentView(web);
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);
  s.setMediaPlaybackRequiresUserGesture(true);s.setUserAgentString(s.getUserAgentString()+" PasResiAndroid");
  if(Build.VERSION.SDK_INT>=26)s.setSafeBrowsingEnabled(true);
  web.addJavascriptInterface(pdf,"PasResiNative");
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
    Uri u=req.getUrl();if(allowed(u))return false;
    return true;
   }
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
    Uri u=req.getUrl();if("https".equals(u.getScheme())&&!allowed(u))return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
    return null;
   }
   @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap favicon){trusted=allowed(Uri.parse(url));}
   @Override public void onPageFinished(WebView v,String url){trusted=allowed(Uri.parse(url));}
   @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError e){if(req.isForMainFrame()){trusted=false;new AlertDialog.Builder(MainActivity.this).setTitle("PasResi belum terbuka").setMessage("Periksa koneksi internet, lalu coba lagi.").setPositiveButton("Coba lagi",(d,w)->web.loadUrl(SITE)).setNegativeButton("Tutup",(d,w)->finish()).show();}}
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
    if(!trusted){cb.onReceiveValue(null);return true;}
    if(chooser!=null)chooser.onReceiveValue(null);chooser=cb;
    try{
     boolean multiple=params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE;
     String type="*/*";
     for(String accept:params.getAcceptTypes()){
      if(accept==null)continue;String a=accept.toLowerCase(java.util.Locale.ROOT);
      if(a.contains("pdf")){type="application/pdf";break;}
      if(a.contains("image")||a.contains("heic")||a.contains("heif"))type="image/*";
     }
     Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type)
       .putExtra(Intent.EXTRA_ALLOW_MULTIPLE,multiple).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
     try{startActivityForResult(pick,PICK);}catch(ActivityNotFoundException ex){
      pick.setAction(Intent.ACTION_GET_CONTENT);startActivityForResult(pick,PICK);
     }
    }catch(Exception e){chooser.onReceiveValue(null);chooser=null;toast("Pemilih file tidak tersedia.");}
    return true;
   }
   @Override public void onPermissionRequest(PermissionRequest req){runOnUiThread(()->{
    if(!trusted||!allowed(req.getOrigin())){req.deny();return;}
    boolean video=false;for(String r:req.getResources())if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r))video=true;
    if(!video){req.deny();return;}
    if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
    else{if(camera!=null)camera.deny();camera=req;requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA);}
   });}
   @Override public void onPermissionRequestCanceled(PermissionRequest req){if(camera==req)camera=null;}
   @Override public boolean onJsConfirm(WebView v,String url,String msg,JsResult result){if(!allowed(Uri.parse(url))){result.cancel();return true;}new AlertDialog.Builder(MainActivity.this).setMessage(msg).setPositiveButton("Ya",(d,w)->result.confirm()).setNegativeButton("Batal",(d,w)->result.cancel()).setOnCancelListener(d->result.cancel()).show();return true;}
  });
  web.setDownloadListener((u,a,c,m,n)->toast("Gunakan tombol Unduh PDF di PasResi."));
  web.loadUrl(SITE);
 }
 @Override public void onRequestPermissionsResult(int code,String[] p,int[] r){super.onRequestPermissionsResult(code,p,r);if(code==CAMERA&&camera!=null){PermissionRequest req=camera;camera=null;if(trusted&&r.length>0&&r[0]==PackageManager.PERMISSION_GRANTED)req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else req.deny();}}
 @Override protected void onActivityResult(int code,int result,Intent data){super.onActivityResult(code,result,data);
  if(code==PICK&&chooser!=null){
   ValueCallback<Uri[]> cb=chooser;chooser=null;
   if(result!=RESULT_OK||data==null){cb.onReceiveValue(null);}
   else{
    LinkedHashSet<Uri> selected=new LinkedHashSet<>();
    ClipData clip=data.getClipData();
    if(clip!=null)for(int i=0;i<clip.getItemCount();i++){Uri u=clip.getItemAt(i).getUri();if(u!=null&&"content".equals(u.getScheme()))selected.add(u);}
    Uri one=data.getData();if(one!=null&&"content".equals(one.getScheme()))selected.add(one);
    if(selected.isEmpty()){cb.onReceiveValue(null);toast("Tidak ada file yang dapat dibaca. Coba pilih dari penyimpanan perangkat.");}
    else{cb.onReceiveValue(selected.toArray(new Uri[0]));toast(selected.size()+" file dipilih. PasResi memprosesnya.");}
   }
  }
  if(code==SAVE){File f=saveFile;saveFile=null;if(f!=null){if(result==RESULT_OK&&data!=null&&data.getData()!=null){Uri dest=data.getData();new Thread(()->{try(InputStream in=new FileInputStream(f);OutputStream out=getContentResolver().openOutputStream(dest,"w")){if(out==null)throw new IOException();copy(in,out);toast("PDF disimpan.");}catch(Exception e){toast("PDF belum tersimpan.");}finally{f.delete();}}).start();}else f.delete();}}
 }
 private void toast(String s){runOnUiThread(()->Toast.makeText(this,s,Toast.LENGTH_SHORT).show());}
 private static void copy(InputStream in,OutputStream out)throws IOException{byte[] buf=new byte[65536];for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);}
 private String safeName(String name){String s=(name==null?"Resi.pdf":name).replaceAll("[^\\p{L}\\p{N} ._()-]","_");if(s.length()>100)s=s.substring(0,100);if(!s.toLowerCase().endsWith(".pdf"))s+=".pdf";return s;}
 private void output(File file,String action,String name){
  if("save".equals(action)){
   if(saveFile!=null){file.delete();toast("Selesaikan penyimpanan PDF sebelumnya.");return;}
   saveFile=file;Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/pdf").putExtra(Intent.EXTRA_TITLE,name);
   try{startActivityForResult(intent,SAVE);}catch(Exception e){saveFile=null;file.delete();toast("Penyimpanan file tidak tersedia.");}
  }else{
   PrintManager pm=(PrintManager)getSystemService(PRINT_SERVICE);
   if(pm==null){file.delete();toast("Layanan cetak Android tidak tersedia.");return;}
   try{pm.print(name,new OriginalPdfAdapter(file,name),null);}catch(Exception e){file.delete();toast("Tidak dapat membuka pratinjau cetak.");}
  }
 }
 @Override public void onBackPressed(){new AlertDialog.Builder(this).setTitle("Tutup PasResi?").setMessage("File yang sedang dibuka akan ditutup. Centang packing tersimpan di perangkat ini.").setNegativeButton("Lanjut",null).setPositiveButton("Tutup",(d,w)->finish()).show();}
 @Override protected void onDestroy(){trusted=false;pdf.abort();if(chooser!=null)chooser.onReceiveValue(null);if(camera!=null)camera.deny();web.removeJavascriptInterface("PasResiNative");web.destroy();super.onDestroy();}

 private final class PdfBridge {
  private File file;private FileOutputStream stream;private String id,action,name;private long expected,written;
  @JavascriptInterface public synchronized String begin(String op,String title,long size){
   if(!trusted||size<5||size>256L*1024*1024||(!"save".equals(op)&&!"print".equals(op)))return "";
   abort();
   try{file=File.createTempFile("pasresi-", ".pdf",getCacheDir());stream=new FileOutputStream(file);id=UUID.randomUUID().toString();action=op;name=safeName(title);expected=size;written=0;return id;}catch(Exception e){abort();return "";}
  }
  @JavascriptInterface public synchronized boolean chunk(String token,String b64){
   if(!trusted||id==null||!id.equals(token)||b64==null||b64.length()>400000)return false;
   try{byte[] data=android.util.Base64.decode(b64,android.util.Base64.DEFAULT);if(written+data.length>expected)throw new IOException();stream.write(data);written+=data.length;return true;}catch(Exception e){abort();return false;}
  }
  @JavascriptInterface public synchronized boolean end(String token){
   if(!trusted||id==null||!id.equals(token)||written!=expected){abort();return false;}
   try{stream.close();stream=null;try(InputStream in=new FileInputStream(file)){byte[] magic=new byte[5];if(in.read(magic)!=5||!new String(magic,java.nio.charset.StandardCharsets.US_ASCII).equals("%PDF-"))throw new IOException();}
    File done=file;String op=action,title=name;file=null;id=null;runOnUiThread(()->output(done,op,title));return true;
   }catch(Exception e){abort();return false;}
  }
  @JavascriptInterface public synchronized void cancel(String token){if(id!=null&&id.equals(token))abort();}
  synchronized void abort(){try{if(stream!=null)stream.close();}catch(Exception e){}stream=null;if(file!=null)file.delete();file=null;id=null;}
 }
 private final class OriginalPdfAdapter extends PrintDocumentAdapter {
  private final File file;private final String title;
  OriginalPdfAdapter(File f,String t){file=f;title=t;}
  @Override public void onLayout(PrintAttributes oldA,PrintAttributes newA,CancellationSignal cancel,LayoutResultCallback cb,Bundle extra){
   if(cancel.isCanceled()){cb.onLayoutCancelled();return;}
   try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY);android.graphics.pdf.PdfRenderer render=new android.graphics.pdf.PdfRenderer(fd)){
    cb.onLayoutFinished(new PrintDocumentInfo.Builder(title).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(render.getPageCount()).build(),!newA.equals(oldA));
   }catch(Exception e){cb.onLayoutFailed("PDF tidak dapat dibaca.");}
  }
  @Override public void onWrite(PageRange[] pages,ParcelFileDescriptor dest,CancellationSignal cancel,WriteResultCallback cb){
   new Thread(()->{try(InputStream in=new FileInputStream(file);OutputStream out=new FileOutputStream(dest.getFileDescriptor())){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;){if(cancel.isCanceled()){cb.onWriteCancelled();return;}out.write(b,0,n);}out.flush();cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});}catch(Exception e){cb.onWriteFailed("PDF tidak dapat dicetak.");}}).start();
  }
  @Override public void onFinish(){file.delete();}
 }
}


