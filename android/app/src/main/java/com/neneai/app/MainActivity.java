package com.neneai.app;

import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.graphics.Insets;
import androidx.core.view.*;
import java.util.*;

public final class MainActivity extends ComponentActivity {
    static final String HOME = "https://neneai.app/";
    private FrameLayout root;
    private WebView web;
    private Button retry;
    private View movie;
    private WebChromeClient.CustomViewCallback exitMovie;
    private ValueCallback<Uri[]> upload;
    private Downloads downloads;
    private boolean clearAfterLoad;

    static boolean internal(Uri u) {
        return u != null && "https".equals(u.getScheme()) &&
                "neneai.app".equalsIgnoreCase(u.getEncodedAuthority());
    }

    private final ActivityResultLauncher<Intent> picker = registerForActivityResult(
        new ActivityResultContracts.StartActivityForResult(), result -> {
            ValueCallback<Uri[]> pending = upload;
            upload = null;
            if (pending == null) return;
            ArrayList<Uri> files = new ArrayList<>();
            Intent data = result.getData();
            if (result.getResultCode() == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip == null) addFile(files, data.getData());
                else for (int i=0; i<clip.getItemCount(); i++) addFile(files, clip.getItemAt(i).getUri());
            }
            pending.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
        });

    private void addFile(List<Uri> files, Uri uri) {
        if (uri != null && "content".equals(uri.getScheme()) && uri.getAuthority()!=null
                && !uri.getAuthority().startsWith(getPackageName())) files.add(uri);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        // Supply an explicit bitmap for the recent-apps card as well as the launcher.
        setTaskDescription(new ActivityManager.TaskDescription(
                getString(R.string.app_name), R.drawable.nene_recents_icon, Color.rgb(7, 7, 7)));
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, w) -> {
            Insets i = w.getInsets(WindowInsetsCompat.Type.systemBars() |
                WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(v -> recreate());
        root.addView(retry, new FrameLayout.LayoutParams(-2,-2, Gravity.CENTER));
        if (WebView.getCurrentWebViewPackage() == null) {
            retry.setText(R.string.webview_missing);
            return;
        }
        web = new WebView(this);
        root.addView(web,0,new FrameLayout.LayoutParams(-1,-1));
        retry.setVisibility(View.GONE);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        downloads = new Downloads(this,web);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri u = request.getUrl();
                if (internal(u)) return false;
                if (u.toString().startsWith("blob:" + HOME)) return false;
                if (request.hasGesture() && ("https".equals(u.getScheme()) || "mailto".equals(u.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (ActivityNotFoundException e) { Toast.makeText(MainActivity.this,R.string.link_error,Toast.LENGTH_LONG).show(); }
                }
                return true;
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) failed();
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse response) {
                if (req.isForMainFrame()) failed();
            }
            @Override public void onPageFinished(WebView view,String url) {
                if (clearAfterLoad && internal(Uri.parse(url))) {
                    view.clearHistory();
                    clearAfterLoad=false;
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (upload!=null || !internal(Uri.parse(String.valueOf(v.getUrl())))) return false;
                upload=cb;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,p.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                ArrayList<String> types = new ArrayList<>();
                for (String t:p.getAcceptTypes()) if (t.contains("/")) types.add(t);
                if (!types.isEmpty()) intent.putExtra(Intent.EXTRA_MIME_TYPES,types.toArray(new String[0]));
                try { picker.launch(intent); }
                catch (ActivityNotFoundException e) { upload=null; cb.onReceiveValue(null); }
                return true;
            }
            @Override public void onShowCustomView(View v,CustomViewCallback cb) {
                if (movie!=null) { cb.onCustomViewHidden(); return; }
                movie=v;
                exitMovie=cb;
                root.addView(v,new FrameLayout.LayoutParams(-1,-1));
                bars().setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                bars().hide(WindowInsetsCompat.Type.systemBars());
            }
            @Override public void onHideCustomView() { closeMovie(); }
        });
        getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (movie!=null) closeMovie();
                else if (web.canGoBack()) web.goBack();
                else moveTaskToBack(true);
            }
        });
        open(getIntent());
    }

    private WindowInsetsControllerCompat bars() {
        return WindowCompat.getInsetsController(getWindow(),root);
    }
    private void closeMovie() {
        if (movie==null) return;
        root.removeView(movie);
        movie=null;
        bars().show(WindowInsetsCompat.Type.systemBars());
        exitMovie.onCustomViewHidden();
    }
    private void failed() {
        web.setVisibility(View.INVISIBLE);
        retry.setVisibility(View.VISIBLE);
        retry.setOnClickListener(v -> {
            retry.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            web.reload();
        });
    }
    private void open(Intent intent) {
        Uri u=intent.getData();
        boolean valid=Intent.ACTION_VIEW.equals(intent.getAction()) && internal(u) && "/".equals(u.getEncodedPath());
        clearAfterLoad=true;
        web.loadUrl(valid ? u.toString() : HOME);
        setIntent(new Intent(Intent.ACTION_MAIN));
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (web!=null && Intent.ACTION_VIEW.equals(intent.getAction()) && internal(intent.getData())) {
            closeMovie();
            retry.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            open(intent);
        }
    }
    @Override protected void onPause() {
        if (web!=null) { web.onPause(); CookieManager.getInstance().flush(); }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (web!=null) web.onResume();
    }
    @Override protected void onDestroy() {
        if (upload!=null) upload.onReceiveValue(null);
        if (web!=null) {
            closeMovie();
            downloads.close();
            root.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
