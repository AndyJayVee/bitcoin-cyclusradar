package nl.cyclusradar.app;

import android.content.Context;
import android.net.Uri;
import android.util.AtomicFile;
import android.webkit.WebResourceResponse;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;

final class Site {
    static final String BASE = "https://andyjayvee.github.io/bitcoin-cyclusradar/";
    static final int BLUE = 0xff08182e, LIGHT = 0xff92ccff, ORANGE = 0xffffa061;
    static boolean belongs(Uri u) {
        return "https".equals(u.getScheme()) && "andyjayvee.github.io".equals(u.getHost()) &&
               u.getPort() == -1 && u.getPath() != null && u.getPath().startsWith("/bitcoin-cyclusradar/");
    }
    static HttpURLConnection connect(String address) throws IOException {
        HttpURLConnection c = (HttpURLConnection)new URL(address).openConnection();
        c.setConnectTimeout(5000); c.setReadTimeout(8000);
        c.setRequestProperty("User-Agent","Cyclusradar-Android/1.0"); c.setInstanceFollowRedirects(false);
        return c;
    }
    static byte[] read(InputStream source,int limit) throws IOException {
        try(InputStream in=source; ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf=new byte[16384]; int n;
            while((n=in.read(buf))!=-1) {
                if(out.size()+n>limit)throw new IOException("Response too large");
                out.write(buf,0,n);
            }
            return out.toByteArray();
        }
    }
    static String json(String address) throws IOException {
        HttpURLConnection c=connect(address); try {
            if(c.getResponseCode()!=200)throw new IOException("HTTP "+c.getResponseCode());
            return new String(read(c.getInputStream(),2097152),StandardCharsets.UTF_8);
        } finally { c.disconnect(); }
    }
    private static File cached(Context context,String path) {
        try {
            byte[] hash=MessageDigest.getInstance("SHA-256").digest(path.getBytes(StandardCharsets.UTF_8));
            String key=android.util.Base64.encodeToString(hash,android.util.Base64.NO_WRAP|android.util.Base64.URL_SAFE);
            File dir=new File(context.getFilesDir(),"radar-offline");dir.mkdirs();
            return new File(dir,key);
        } catch(NoSuchAlgorithmException e){throw new AssertionError(e);}
    }
    static String mime(String path) {
        if(path.endsWith(".json"))return "application/json";
        if(path.endsWith(".js")||path.endsWith(".mjs"))return "text/javascript";
        if(path.endsWith(".css"))return "text/css";
        if(path.endsWith(".svg"))return "image/svg+xml";
        if(path.endsWith(".png"))return "image/png";
        if(path.endsWith(".woff2"))return "font/woff2";
        if(path.endsWith(".woff"))return "font/woff";
        if(path.endsWith(".webmanifest"))return "application/manifest+json";
        return "text/html";
    }
    interface Status { void used(boolean offline, long timestamp); }
    static WebResourceResponse intercept(Context ctx,Uri uri, boolean main, Status status) {
        // Ignore cache-busting query parameters in the persisted key. This bounds offline storage.
        File file=cached(ctx,uri.getPath()); String type=mime(uri.getPath());
        HttpURLConnection c=null;
        try {
            c=connect(uri.toString());
            if(c.getResponseCode()!=200)throw new IOException();
            byte[] content=read(c.getInputStream(),16*1024*1024);
            String header=c.getContentType(); if(header!=null)type=header.split(";")[0];
            synchronized(Site.class){
                AtomicFile atomic=new AtomicFile(file); FileOutputStream out=null;
                try {out=atomic.startWrite();out.write(content);atomic.finishWrite(out);}
                catch(IOException ex){ if(out!=null)atomic.failWrite(out); }
            }
            if(main)status.used(false,System.currentTimeMillis());
            return response(type,content);
        }catch(IOException ex){
            try{
                byte[] content; synchronized(Site.class){content=read(new AtomicFile(file).openRead(),16*1024*1024);}
                if(main||type.equals("application/json"))status.used(true,file.lastModified());
                return response(type,content);
            }catch(IOException noCache){
                String relative=uri.getPath().substring("/bitcoin-cyclusradar/".length());
                if(relative.isEmpty())relative="index.html";
                if(!relative.contains("..")&&relative.matches("[A-Za-z0-9._/-]+"))try{
                    byte[] content=read(ctx.getAssets().open("site/"+relative),16*1024*1024);
                    if(main||type.equals("application/json"))status.used(true,-1);
                    return response(type,content);
                }catch(IOException ignored){}
                if(main)status.used(true,0);
                String msg=main?"<meta name='viewport' content='width=device-width'><body style='background:#08182e;color:#b9daff;font:18px sans-serif;padding:24px'><h2>Cyclusradar</h2>De website is niet bereikbaar en er is nog geen offline kopie. Probeer straks Opnieuw.</body>":"";
                return new WebResourceResponse(main?"text/html":"text/plain","UTF-8",503,"Offline",Collections.emptyMap(),new ByteArrayInputStream(msg.getBytes(StandardCharsets.UTF_8)));
            }
        }finally{if(c!=null)c.disconnect();}
    }
    private static WebResourceResponse response(String t,byte[] content){
        return new WebResourceResponse(t,(t.startsWith("text/")||t.contains("json"))?"UTF-8":null,new ByteArrayInputStream(content));
    }
}
