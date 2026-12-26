package com.neneai.app;

import android.content.Intent;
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
    private boolean closed;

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
            if (data.startsWith("save:")) {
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
                            a.runOnUiThread(() -> finish(R.string.saved));
                        } else if (data.startsWith("part:")) {
                            output.write(Base64.decode(data.substring(5),Base64.DEFAULT));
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
        activity.runOnUiThread(() -> finish(R.string.save_error));
    }
    private void toast(int message) {
        if (!closed) Toast.makeText(activity,message,Toast.LENGTH_LONG).show();
    }
    private void finish(int message) {
        awaiting=false;
        if (!closed && channel!=null) channel.postMessage("stop");
        channel=null;
        if (message!=0) toast(message);
    }
    void close() {
        closed=true;
        worker.execute(this::dispose);
        worker.shutdown();
    }
}
