package com.neneai.app;

import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Isolated explicit long-movie bridge; no URL, credential, or file handle crosses it. */
final class MovieGalleryDownloads {
    private static final int MAX_PART=96*1024;
    private static final long MAX_SIZE=8L*1024*1024*1024;
    private final MainActivity activity;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ActivityResultLauncher<Intent> picker;
    private volatile boolean closed,picking,cancelled;
    private volatile Job job;
    private final Object publishGate=new Object();
    private RandomAccessFile stage;
    private java.nio.channels.FileLock lock;
    private JavaScriptReplyProxy pickerReply;
    private String pickerId;
    private static final class Job {
        final String owner,movie,key,filename,sha;
        final long size;
        Job(JSONObject j) throws Exception {
            owner=j.getString("owner_id"); movie=j.getString("movie_id");
            key=j.getString("resume_key"); filename=j.getString("filename");
            sha=j.getString("sha256"); size=j.getLong("size_bytes");
            if(!owner.matches("[A-Za-z0-9_-]{1,128}") || !movie.matches("[A-Za-z0-9_-]{1,128}") ||
                !key.matches("[0-9a-f]{32,64}") || !sha.matches("[0-9a-f]{64}") || size<=0 || size>MAX_SIZE ||
                filename.length()>150 || !filename.matches("[A-Za-z0-9][A-Za-z0-9._ -]*") ||
                !filename.toLowerCase(Locale.ROOT).endsWith(".mp4")) throw new IOException("invalid-manifest");
        }
        File privateStage(File root) throws Exception {
            String stamp=owner+"\n"+movie+"\n"+key+"\n"+filename+"\n"+sha+"\n"+size;
            return new File(root,hex(MessageDigest.getInstance("SHA-256").digest(stamp.getBytes(StandardCharsets.UTF_8)))+".part");
        }
    }
    MovieGalleryDownloads(MainActivity a, WebView web) {
        activity=a;
        picker=a.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if(!picking || closed) return;
            Uri target=result.getData()==null?null:result.getData().getData();
            final boolean ok=result.getResultCode()==MainActivity.RESULT_OK && target!=null && "content".equals(target.getScheme());
            try { worker.execute(() -> {
                try {
                    if(!ok || cancelled || job==null) { respond(pickerReply,pickerId,status("cancelled")); return; }
                    JSONObject receipt=commit(target,false);
                    respond(pickerReply,pickerId,receipt);
                } catch(Exception e) { respond(pickerReply,pickerId,status("failed")); }
                finally { picking=false; pickerReply=null; pickerId=null; }
            }); } catch(RejectedExecutionException ignored) {}
        });
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        java.util.Set<String> origins=Collections.singleton("https://neneai.app");
        WebViewCompat.addWebMessageListener(web,"NeneMovieFiles",origins,(view,message,origin,main,reply) -> {
            if(!main || closed || message.getType()!=WebMessageCompat.TYPE_STRING) return;
            String data=message.getData();
            if(data==null || data.length()>200000) return;
            try {
                JSONObject request=new JSONObject(data);
                if(("abort".equals(request.optString("method")) || "pause".equals(request.optString("method"))) &&
                    owned(request.optJSONObject("args"))) {
                    synchronized(publishGate) { cancelled=true; }
                }
                worker.execute(() -> handle(data,reply));
            } catch(Exception ignored) {}
        });
        try(InputStream in=a.getAssets().open("movie-downloads.js"); java.util.Scanner reader=new java.util.Scanner(in,"UTF-8")) {
            WebViewCompat.addDocumentStartJavaScript(web,reader.useDelimiter("\\A").next(),origins);
        } catch(IOException ignored) { /* Existing download flows unaffected. */ }
    }
    private void handle(String data,JavaScriptReplyProxy reply) {
        String id="";
        try {
            if(closed) return;
            JSONObject req=new JSONObject(data);
            id=req.getString("id");
            if(!id.matches("[a-f0-9-]{36}")) return;
            String method=req.getString("method");
            JSONObject args=req.getJSONObject("args");
            if(picking && !("abort".equals(method)||"pause".equals(method))) throw new IOException("busy");
            switch(method) {
                case "begin": {
                    if(job!=null) throw new IOException("busy");
                    Job next=new Job(args);
                    File root=new File(activity.getNoBackupFilesDir(),"movie-staging");
                    if(!root.isDirectory() && !root.mkdirs()) throw new IOException("no-stage");
                    RandomAccessFile opened=new RandomAccessFile(next.privateStage(root),"rw");
                    java.nio.channels.FileLock acquired=null;
                    try {
                        acquired=opened.getChannel().tryLock();
                        if(acquired==null || opened.length()>next.size) throw new IOException("invalid-stage");
                        if(root.getUsableSpace()<next.size-opened.length()+next.size) throw new IOException("insufficient-space");
                        cancelled=false; job=next; stage=opened; lock=acquired;
                        respond(reply,id,offset(stage.length()));
                    } catch(Exception e) {
                        if(acquired!=null) acquired.release(); opened.close(); throw e;
                    }
                    break;
                }
                case "append": {
                    active(args);
                    if(cancelled) throw new IOException("cancelled");
                    long position=args.getLong("offset");
                    byte[] bytes=Base64.decode(args.getString("bytes"),Base64.DEFAULT);
                    String sha=args.getString("sha256");
                    if(bytes.length==0 || bytes.length>MAX_PART || position!=stage.length() ||
                       position>job.size-bytes.length || !hex(MessageDigest.getInstance("SHA-256").digest(bytes)).equals(sha))
                        throw new IOException("invalid-part");
                    stage.seek(position);
                    try { stage.write(bytes); stage.getFD().sync(); }
                    catch(IOException error) { stage.setLength(position); stage.getFD().sync(); throw error; }
                    respond(reply,id,offset(stage.length()));
                    break;
                }
                case "finish": {
                    active(args);
                    if(args.getLong("size_bytes")!=job.size || !args.getString("sha256").equals(job.sha) ||
                        !verifyStage()) throw new IOException("invalid-stage-checksum");
                    if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.Q) {
                        ContentValues values=new ContentValues();
                        values.put(MediaStore.MediaColumns.DISPLAY_NAME,job.filename);
                        values.put(MediaStore.MediaColumns.MIME_TYPE,"video/mp4");
                        values.put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_MOVIES+"/NENE AI");
                        values.put(MediaStore.MediaColumns.IS_PENDING,1);
                        Uri target=activity.getContentResolver().insert(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),values);
                        if(target==null) throw new IOException("no-gallery");
                        boolean published=false;
                        try { JSONObject receipt=commit(target,true); published=true; respond(reply,id,receipt); }
                        finally { if(!published) try { activity.getContentResolver().delete(target,null,null); } catch(Exception ignored) {} }
                    } else {
                        // Android 9 system document picker, only after private stage verification.
                        picking=true; pickerReply=reply; pickerId=id;
                        final String name=job.filename;
                        activity.runOnUiThread(() -> {
                            if(closed || cancelled) { picking=false; pickerReply=null; pickerId=null; return; }
                            try {
                                picker.launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                                    .setType("video/mp4").putExtra(Intent.EXTRA_TITLE,name));
                            } catch(RuntimeException error) {
                                respond(pickerReply,pickerId,status("failed")); picking=false; pickerReply=null; pickerId=null;
                            }
                        });
                    }
                    break;
                }
                case "pause": { active(args); cancelPicker(); release(false); respond(reply,id,status("paused")); break; }
                case "abort": { active(args); cancelPicker(); release(true); respond(reply,id,status("aborted")); break; }
                default: throw new IOException("invalid-method");
            }
        } catch(Exception e) { respond(reply,id,status("failed")); }
    }
    private boolean owned(JSONObject args) {
        Job current=job;
        return args!=null && current!=null && current.owner.equals(args.optString("owner_id")) &&
            current.movie.equals(args.optString("movie_id")) && current.key.equals(args.optString("resume_key"));
    }
    private void active(JSONObject args) throws Exception {
        if(stage==null || !owned(args)) throw new IOException("wrong-owner");
    }
    private void cancelPicker() {
        if(picking) {
            // Keep old picker outstanding until system result; never attach it to a new job.
            respond(pickerReply,pickerId,status("cancelled")); pickerReply=null; pickerId=null;
        }
    }
    private boolean verifyStage() throws Exception {
        if(cancelled || stage.length()!=job.size) return false;
        stage.seek(0);
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        byte[] bytes=new byte[256*1024]; int n; long count=0;
        while((n=stage.read(bytes))!=-1) { if(closed || cancelled || (count+=n)>job.size) return false; digest.update(bytes,0,n); }
        return !closed && !cancelled && count==job.size && hex(digest.digest()).equals(job.sha);
    }
    private JSONObject commit(Uri target,boolean gallery) throws Exception {
        if(closed || cancelled || stage==null || job==null) throw new IOException("closed");
        stage.seek(0); byte[] bytes=new byte[256*1024]; long count=0; int n;
        try(OutputStream out=activity.getContentResolver().openOutputStream(target,"wt")) {
            if(out==null) throw new IOException("no-destination");
            while((n=stage.read(bytes))!=-1) {
                if(closed || cancelled || (count+=n)>job.size) throw new IOException("invalid-copy");
                out.write(bytes,0,n);
            }
            out.flush();
        }
        if(count!=job.size || closed || cancelled) throw new IOException("incomplete-copy");
        MessageDigest digest=MessageDigest.getInstance("SHA-256"); count=0;
        try(InputStream in=activity.getContentResolver().openInputStream(target)) {
            if(in==null) throw new IOException("no-readback");
            while((n=in.read(bytes))!=-1) {
                if(closed || cancelled || (count+=n)>job.size) throw new IOException("invalid-readback");
                digest.update(bytes,0,n);
            }
        }
        if(count!=job.size || !hex(digest.digest()).equals(job.sha) || closed || cancelled) throw new IOException("bad-readback");
        if(gallery && Build.VERSION.SDK_INT>=Build.VERSION_CODES.Q) {
            synchronized(publishGate) {
                if(closed || cancelled) throw new IOException("cancelled");
                ContentValues values=new ContentValues(); values.put(MediaStore.MediaColumns.IS_PENDING,0);
                if(activity.getContentResolver().update(target,values,null,null)!=1) throw new IOException("not-published");
            }
        }
        JSONObject receipt=status("saved"); receipt.put("sha256",job.sha); receipt.put("size_bytes",job.size);
        receipt.put("location",gallery?"gallery-videos":"selected-folder");
        try { release(true); } catch(Exception ignored) {}
        return receipt;
    }
    private void release(boolean remove) throws Exception {
        File file=job==null?null:job.privateStage(new File(activity.getNoBackupFilesDir(),"movie-staging"));
        try { if(remove && file!=null) file.delete(); if(lock!=null) lock.release(); }
        finally { try { if(stage!=null) stage.close(); } finally { lock=null; stage=null; job=null; } }
    }
    private void respond(JavaScriptReplyProxy reply,String id,JSONObject result) {
        if(closed || reply==null || id==null || id.isEmpty()) return;
        try { result.put("id",id); activity.runOnUiThread(() -> { if(!closed) reply.postMessage(result.toString()); }); }
        catch(Exception ignored) {}
    }
    private static JSONObject status(String value) {
        JSONObject result=new JSONObject(); try { result.put("status",value); } catch(Exception ignored) {} return result;
    }
    private static JSONObject offset(long n) throws Exception { JSONObject result=status("ready"); result.put("offset",n); return result; }
    private static String hex(byte[] bytes) {
        StringBuilder result=new StringBuilder(bytes.length*2);
        for(byte b:bytes) result.append(String.format(Locale.ROOT,"%02x",b&255)); return result.toString();
    }
    void close() {
        closed=true;
        try { worker.execute(() -> { try { release(false); } catch(Exception ignored) {} }); }
        catch(RejectedExecutionException ignored) {}
        worker.shutdown();
    }
}
