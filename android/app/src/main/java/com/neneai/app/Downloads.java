package com.neneai.app;

import android.content.Intent;
import android.content.ContentValues;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import java.security.MessageDigest;
import java.util.Locale;
import android.net.Uri;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.*;
import java.io.*;
import java.util.Collections;
import java.util.concurrent.*;
import org.json.JSONObject;

/** User-selected destinations only. The web page never receives a filesystem handle. */
final class Downloads {
    private final MainActivity activity;
    private final WebView web;
    private final ActivityResultLauncher<Intent> save;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private OutputStream output;
    private JavaScriptReplyProxy channel;
    private volatile boolean closed;
    private volatile VerifiedSave verified;
    private Uri destination;
    private boolean pendingMedia;
    private long written;
    private static final long MAX_VERIFIED=160L*1024*1024;
    private static final class VerifiedSave {
        final String id,name,mime,sha;
        final long size;
        VerifiedSave(JSONObject j) throws Exception {
            id=j.getString("id"); name=j.getString("name");
            mime=j.getString("mime"); sha=j.getString("sha256"); size=j.getLong("size");
            if (!id.matches("[a-f0-9-]{36}") || !sha.matches("[a-f0-9]{64}") ||
                size<=0 || size>MAX_VERIFIED || name.length()>150 ||
                !name.matches("[A-Za-z0-9][A-Za-z0-9._ -]*") ||
                !((mime.equals("video/mp4") && name.toLowerCase(Locale.ROOT).endsWith(".mp4")) ||
                  (mime.equals("video/webm") && name.toLowerCase(Locale.ROOT).endsWith(".webm")) ||
                  (mime.equals("image/jpeg") && name.toLowerCase(Locale.ROOT).endsWith(".jpg") && size<=20L*1024*1024) ||
                  (mime.equals("image/png") && name.toLowerCase(Locale.ROOT).endsWith(".png") && size<=20L*1024*1024) ||
                  (mime.equals("image/webp") && name.toLowerCase(Locale.ROOT).endsWith(".webp") && size<=20L*1024*1024))) throw new IOException();
        }
    }

    Downloads(MainActivity a, WebView w) {
        activity=a;
        web=w;
        save=a.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (channel==null) return;
            Uri uri=result.getData()==null ? null : result.getData().getData();
            if (result.getResultCode()!=MainActivity.RESULT_OK || uri==null || !"content".equals(uri.getScheme())) {
                finish(0);
                return;
            }
            worker.execute(() -> {
                try {
                    destination=uri;
                    written=0;
                    output=a.getContentResolver().openOutputStream(uri,"wt");
                    if (output==null) throw new IOException();
                    next();
                } catch (Exception e) { fail(); }
            });
        });
        w.setDownloadListener((url,ua,disposition,mime,length) -> {
            if (url.startsWith("https://") || url.startsWith("blob:"+MainActivity.HOME)) {
                w.evaluateJavascript("window.neneSave ? window.neneSave(" + JSONObject.quote(url) + "," +
                    JSONObject.quote(URLUtil.guessFileName(url,disposition,mime)) + ") : false",
                    ok -> { if (!"true".equals(ok)) toast(R.string.save_error); });
            } else toast(R.string.save_error);
        });
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        java.util.Set<String> origins=Collections.singleton("https://neneai.app");
        WebViewCompat.addWebMessageListener(w,"NeneFiles",origins,(view,message,origin,main,reply) -> {
            if (!main || closed || message.getType()!=WebMessageCompat.TYPE_STRING) return;
            String data=message.getData();
            if (data==null || data.length()>200000) return;
            if (data.startsWith("savev2:")) {
                if (channel!=null) { toast(R.string.busy); return; }
                try {
                    verified=new VerifiedSave(new JSONObject(data.substring(7)));
                } catch (Exception error) { reply.postMessage("verified-result:"+failureJson("invalid")); return; }
                channel=reply;
                written=0;
                if (Build.VERSION.SDK_INT>=Build.VERSION_CODES.Q) {
                    worker.execute(() -> {
                        try {
                            VerifiedSave job=verified;
                            if (closed || job==null) throw new IOException();
                            ContentValues values=new ContentValues();
                            values.put(MediaStore.MediaColumns.DISPLAY_NAME,job.name);
                            values.put(MediaStore.MediaColumns.MIME_TYPE,job.mime);
                            boolean picture=job.mime.startsWith("image/");
                            // Gallery collections store real user-visible media, not app-private files.
                            values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                                (picture?Environment.DIRECTORY_PICTURES:Environment.DIRECTORY_MOVIES)+"/NENE AI");
                            values.put(MediaStore.MediaColumns.IS_PENDING,1);
                            Uri collection=picture
                                ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                                : MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                            destination=a.getContentResolver().insert(collection,values);
                            if (destination==null) throw new IOException();
                            pendingMedia=true;
                            output=a.getContentResolver().openOutputStream(destination,"wt");
                            if (output==null) throw new IOException();
                            next();
                        } catch (Exception error) { fail(); }
                    });
                } else {
                    // Android 9 uses the normal system document picker, with
                    // the correct video MIME type. Never request broad storage permission.
                    try {
                        save.launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(verified.mime).putExtra(Intent.EXTRA_TITLE,verified.name));
                    } catch (RuntimeException error) { finish(R.string.save_error); }
                }
            } else if (data.startsWith("save:")) {
                if (channel!=null) { toast(R.string.busy); return; }
                channel=reply;
                String name=data.substring(5).replaceAll("[^a-zA-Z0-9._ -]","_");
                if (name.isEmpty() || name.length()>150 || name.startsWith(".")) name="NENE-AI-download";
                try {
                    save.launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name));
                } catch (RuntimeException e) { finish(R.string.save_error); }
            } else if (channel==reply && awaiting) {
                awaiting=false;
                worker.execute(() -> {
                    try {
                        if ("done".equals(data)) {
                            output.close();
                            output=null;
                            VerifiedSave job=verified;
                            if (job!=null) {
                                if (written!=job.size || !verifyReadback(job) || closed) throw new IOException();
                                if (pendingMedia && Build.VERSION.SDK_INT>=Build.VERSION_CODES.Q) {
                                    ContentValues publish=new ContentValues();
                                    publish.put(MediaStore.MediaColumns.IS_PENDING,0);
                                    if (a.getContentResolver().update(destination,publish,null,null)!=1) throw new IOException();
                                    pendingMedia=false;
                                }
                                JSONObject receipt=new JSONObject();
                                receipt.put("status","saved"); receipt.put("id",job.id);
                                receipt.put("size",job.size); receipt.put("sha256",job.sha);
                                receipt.put("location",Build.VERSION.SDK_INT>=Build.VERSION_CODES.Q?(job.mime.startsWith("image/")?"gallery-pictures":"gallery-videos"):"selected-folder");
                                a.runOnUiThread(() -> finishVerified(receipt));
                            } else a.runOnUiThread(() -> finish(R.string.saved));
                        } else if (data.startsWith("part:")) {
                            byte[] chunk=Base64.decode(data.substring(5),Base64.DEFAULT);
                            if (verified!=null && (chunk.length==0 || written+chunk.length>verified.size)) throw new IOException();
                            output.write(chunk);
                            written+=chunk.length;
                            next();
                        } else fail();
                    } catch (Exception e) { fail(); }
                });
            }
        });
        try (InputStream in=a.getAssets().open("downloads.js"); java.util.Scanner reader=new java.util.Scanner(in,"UTF-8")) {
            WebViewCompat.addDocumentStartJavaScript(w,reader.useDelimiter("\\A").next(),origins);
        } catch (IOException e) { toast(R.string.save_error); }
    }
    private static String failureJson(String state) {
        return "{\"status\":"+JSONObject.quote(state)+"}";
    }
    private boolean verifyReadback(VerifiedSave job) throws Exception {
        if (destination==null || closed) return false;
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        long count=0;
        try (InputStream input=activity.getContentResolver().openInputStream(destination)) {
            if (input==null) return false;
            byte[] bytes=new byte[64*1024]; int n;
            while ((n=input.read(bytes))!=-1) {
                if (closed || (count+=n)>job.size) return false;
                digest.update(bytes,0,n);
            }
        }
        StringBuilder hex=new StringBuilder(64);
        for (byte b:digest.digest()) hex.append(String.format(Locale.ROOT,"%02x",b&0xff));
        return count==job.size && hex.toString().equals(job.sha);
    }
    private void finishVerified(JSONObject receipt) {
        awaiting=false;
        if (!closed && channel!=null) channel.postMessage("verified-result:"+receipt);
        channel=null; verified=null; destination=null; written=0;
        toast(R.string.saved);
    }
    private void discardPending() {
        // Only remove the unpublished row that this operation created.
        if (pendingMedia && destination!=null) try { activity.getContentResolver().delete(destination,null,null); } catch (Exception ignored) {}
        pendingMedia=false; destination=null;
    }
    private boolean awaiting;
    private void next() {
        activity.runOnUiThread(() -> {
            if (closed || channel==null) return;
            awaiting=true;
            channel.postMessage("next");
        });
    }
    private void dispose() {
        try { if (output!=null) output.close(); } catch (IOException ignored) {}
        output=null;
    }
    private void fail() {
        dispose();
        discardPending();
        activity.runOnUiThread(() -> finish(R.string.save_error));
    }
    private void toast(int message) {
        if (!closed) Toast.makeText(activity,message,Toast.LENGTH_LONG).show();
    }
    private void finish(int message) {
        awaiting=false;
        if (!closed && channel!=null) {
            if (verified!=null) channel.postMessage("verified-result:"+failureJson(message==0?"cancelled":"failed"));
            else channel.postMessage("stop");
        }
        channel=null; verified=null; destination=null; written=0;
        if (message!=0) toast(message);
    }
    void close() {
        closed=true;
        worker.execute(() -> { dispose(); discardPending(); });
        worker.shutdown();
    }
}
