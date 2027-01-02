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
    private static final String MOVIE_CHECK=HOME+"__movie_check__/index.html";
    private boolean movieCheckBuild(){return getPackageName().equals("com.neneai.app.moviecheck3");}
    private FrameLayout root;
    private WebView web;
    private Button retry;
    private View movie;
    private WebChromeClient.CustomViewCallback exitMovie;
    private ValueCallback<Uri[]> upload;
    private Downloads downloads;
    private MovieGalleryDownloads movieDownloads;
    private boolean clearAfterLoad;
    private StartupShell startupShell;
    private volatile boolean useBundledShell;
    private boolean initialScreenChecked;
    private boolean initialScreenRefreshed;
    private final java.util.concurrent.atomic.AtomicBoolean refreshingPublicShell =
            new java.util.concurrent.atomic.AtomicBoolean(false);
    private boolean fallbackAttempted, fallbackPending, ordinaryLaunch;
    private int startupProbe;
    private static final String STARTUP_PREFS = "nene_startup";
    private static final String CACHED_SHELL = "has_cached_public_shell_v1";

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
        movieDownloads = new MovieGalleryDownloads(this,web);
        startupShell = new StartupShell(this);
        // Keep the exact pinned local editor wrapper and worker available
        // to both page-controlled and service-worker-controlled requests.
        final StartupShell editAssets = startupShell;
        final java.util.concurrent.atomic.AtomicBoolean refreshShell = refreshingPublicShell;
        try {
            ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                    WebResourceResponse editor=editAssets.respondEditTool(request);
                    if(editor!=null) return editor;
                    return refreshShell.get() ? editAssets.respond(request) : null;
                }
            });
        } catch (RuntimeException ignored) { /* WebView network fallback still works. */ }
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if(movieCheckBuild() && request.getUrl().toString().equals(MOVIE_CHECK)) {
                    try {return new WebResourceResponse("text/html","UTF-8",getAssets().open("movie-check.html"));}
                    catch(java.io.IOException ignored){return new WebResourceResponse("text/plain","UTF-8",new java.io.ByteArrayInputStream("Test asset missing".getBytes(java.nio.charset.StandardCharsets.UTF_8)));}
                }
                if(movieCheckBuild())return new WebResourceResponse("text/plain","UTF-8",new java.io.ByteArrayInputStream(new byte[0]));
                if (startupShell!=null) {
                    WebResourceResponse editorTool=startupShell.respondEditTool(request);
                    if (editorTool!=null) return editorTool;
                }
                if (useBundledShell && startupShell!=null) {
                    WebResourceResponse response=startupShell.respond(request);
                    if (response!=null) return response;
                }
                return super.shouldInterceptRequest(view,request);
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap favicon) {
                if (useBundledShell && StartupShell.plainHome(Uri.parse(url))) fallbackPending=false;
                super.onPageStarted(view,url,favicon);
            }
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
                if (req.isForMainFrame()) failed(req.getUrl());
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse response) {
                if (req.isForMainFrame()) failed(req.getUrl());
            }
            @Override public void onPageFinished(WebView view,String url) {
                if (refreshingPublicShell.get() && internal(Uri.parse(url))) {
                    refreshingPublicShell.set(false);
                    view.setVisibility(View.VISIBLE);
                }
                if (clearAfterLoad && internal(Uri.parse(url))) {
                    view.clearHistory();
                    clearAfterLoad=false;
                }
                if (ordinaryLaunch && StartupShell.plainHome(Uri.parse(url))) {
                    retry.setVisibility(View.GONE);
                    // A normal app startup may still be controlled by a very old
                    // service worker even after Google installs a new package.
                    // Inspect only public entry versions, before any user interaction.
                    final int revision=++startupProbe;
                    if (!initialScreenChecked) {
                        initialScreenChecked=true;
                        verifyStartupScreen(revision);
                    } else {
                        refreshingPublicShell.set(false);
                        view.setVisibility(View.VISIBLE);
                        probeCachedShell(revision, 0);
                    }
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
    /** Only for the initial ordinary launch; do not touch authentication
     * callbacks, later navigation, editor drafts, or already-current screens. */
    private void verifyStartupScreen(int revision) {
        if (web==null || !ordinaryLaunch || revision!=startupProbe) return;
        // Keep the old screen from receiving taps while the short public check runs.
        web.setVisibility(View.INVISIBLE);
        final java.util.concurrent.atomic.AtomicBoolean resolved = new java.util.concurrent.atomic.AtomicBoolean(false);
        web.evaluateJavascript(StartupScreen.PUBLIC_VERSION_CHECK, value -> {
            if(!resolved.compareAndSet(false,true)) return;
            if (web==null || revision!=startupProbe || !ordinaryLaunch ||
                    !StartupShell.plainHome(Uri.parse(String.valueOf(web.getUrl())))) return;
            if ("\"outdated\"".equals(value) && !initialScreenRefreshed &&
                    startupShell!=null && startupShell.ready()) {
                try {
                    String publicHtml=startupShell.bundledHomeHtml();
                    initialScreenRefreshed=true;
                    useBundledShell=true;
                    fallbackAttempted=true;
                    refreshingPublicShell.set(true);
                    clearAfterLoad=true;
                    // Valid HTTPS base preserves the existing origin/storage;
                    // only the trusted packaged HTML replaces the stale document.
                    // No localStorage, IndexedDB, cookies, cache or user media cleared.
                    web.loadDataWithBaseURL(HOME,publicHtml,"text/html","UTF-8",HOME);
                    web.postDelayed(()->{
                        if(web!=null && revision==startupProbe && initialScreenRefreshed) {
                            web.setVisibility(View.VISIBLE);
                        }
                    },1500);
                    return;
                } catch (java.io.IOException ignored) { /* Keep currently visible content. */ }
            }
            web.setVisibility(View.VISIBLE);
            probeCachedShell(revision,0);
        });
        // Never strand the user behind a hidden WebView if JS callback is slow.
        web.postDelayed(()->{
            if(web!=null && revision==startupProbe && resolved.compareAndSet(false,true)) {
                web.setVisibility(View.VISIBLE);
                probeCachedShell(revision,0);
            }
        },750);
    }

    /** Observe only the public worker-controller boolean, never tokens or account data. */
    private void probeCachedShell(int revision,int attempt) {
        if (web==null||revision!=startupProbe||attempt>20||
                !StartupShell.plainHome(Uri.parse(String.valueOf(web.getUrl())))) return;
        web.evaluateJavascript("(function(){return !!(navigator.serviceWorker && navigator.serviceWorker.controller)})()", value -> {
            if (web==null||revision!=startupProbe) return;
            if ("true".equals(value)) {
                getSharedPreferences(STARTUP_PREFS,MODE_PRIVATE).edit().putBoolean(CACHED_SHELL,true).apply();
                // Future in-app navigations may use the normal live or SW cache.
                useBundledShell=false;
            } else web.postDelayed(()->probeCachedShell(revision,attempt+1),500);
        });
    }
    private void failed(Uri failedUri) {
        if (fallbackPending) return;
        // Cold or interrupted launches fall back to our own public snapshot,
        // keeping the same trusted HTTPS origin and existing login storage.
        if (ordinaryLaunch && StartupShell.plainHome(failedUri) && !fallbackAttempted &&
                startupShell!=null && startupShell.ready()) {
            fallbackAttempted=true;
            fallbackPending=true;
            useBundledShell=true;
            getSharedPreferences(STARTUP_PREFS,MODE_PRIVATE).edit().putBoolean(CACHED_SHELL,false).apply();
            web.post(()->{
                if (web==null) return;
                retry.setVisibility(View.GONE);web.setVisibility(View.VISIBLE);
                web.stopLoading();web.loadUrl(HOME);
            });
            return;
        }
        web.setVisibility(View.INVISIBLE);
        retry.setVisibility(View.VISIBLE);
        retry.setOnClickListener(v -> {
            retry.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            fallbackPending=false;
            if (ordinaryLaunch && startupShell!=null && startupShell.ready()) {
                fallbackAttempted=true;useBundledShell=true;web.loadUrl(HOME);
            } else web.reload();
        });
    }
    // Diagnostic build only: always provide a native screen, even if WebView
    // cannot render the offline HTML. An explicit trusted base origin preserves
    // the exact same origin-restricted native download bridge as the real app.
    private void openMovieCheck() {
        LinearLayout panel=new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(24,20,24,20);
        panel.setBackgroundColor(Color.rgb(7,7,7));
        TextView title=new TextView(this);title.setText("NENE AI Movie Check 3");
        title.setTextColor(Color.rgb(232,194,91));title.setTextSize(24);panel.addView(title);
        TextView status=new TextView(this);status.setText("Preparing secure download test…");
        status.setTextColor(Color.WHITE);status.setTextSize(16);panel.addView(status);
        Button start=new Button(this);start.setText("Download test movie");start.setEnabled(false);panel.addView(start);
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(-1,-2,Gravity.TOP);
        root.addView(panel,p);
        start.setOnClickListener(v->{
            start.setEnabled(false);status.setText("Downloading test movie…");
            web.evaluateJavascript("(function(){var b=document.getElementById('save'); if(b){b.click();return true}return false})()",value->{
                if(!"true".equals(value)){status.setText("Test page did not load. Close and reopen this test app.");}
            });
        });
        try(java.io.InputStream in=getAssets().open("movie-check.html");
            java.util.Scanner reader=new java.util.Scanner(in,"UTF-8")) {
            String html=reader.useDelimiter("\\A").next();
            web.loadDataWithBaseURL(MOVIE_CHECK,html,"text/html","UTF-8",MOVIE_CHECK);
            pollMovieCheck(status,start,0);
        } catch(Exception failure) {
            status.setText("Test screen could not load. NENE AI is unchanged.");
        }
    }
    private void pollMovieCheck(TextView status,Button start,int count) {
        if(web==null||isDestroyed())return;
        web.evaluateJavascript("(function(){var s=document.getElementById('status'),b=document.getElementById('save');return JSON.stringify({ready:!!window.NENEMovieNativeDownload,available:!!b&&!b.disabled,text:s?s.textContent:''})})()",value->{
            if(isDestroyed())return;
            try {
                Object decoded=new org.json.JSONTokener(value).nextValue();
                org.json.JSONObject state=new org.json.JSONObject(String.valueOf(decoded));
                if(state.optBoolean("ready")){
                    String message=state.optString("text");
                    if(!message.isEmpty())status.setText(message);
                    start.setEnabled(state.optBoolean("available"));
                    if(message.startsWith("Verified in "))return;
                } else if(count>=20) {
                    status.setText("This phone's WebView download bridge is unavailable. The native Gallery test is still separate and valid.");
                    return;
                }
            } catch(Exception ignored) {
                if(count>=20){status.setText("Offline test did not load. No credits or app data changed.");return;}
            }
            web.postDelayed(()->pollMovieCheck(status,start,count+1),500);
        });
    }
    private void open(Intent intent) {
        if(movieCheckBuild()){ordinaryLaunch=false;useBundledShell=false;openMovieCheck();return;}
        Uri u=intent.getData();
        boolean valid=Intent.ACTION_VIEW.equals(intent.getAction()) && internal(u) && "/".equals(u.getEncodedPath());
        clearAfterLoad=true;
        startupProbe++;
        ordinaryLaunch=!valid;
        initialScreenChecked=false;
        initialScreenRefreshed=false;
        refreshingPublicShell.set(false);
        boolean cached=getSharedPreferences(STARTUP_PREFS,MODE_PRIVATE).getBoolean(CACHED_SHELL,false);
        useBundledShell=ordinaryLaunch&&!cached&&startupShell!=null&&startupShell.ready();
        fallbackAttempted=useBundledShell;
        fallbackPending=false;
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
            startupProbe++;
            closeMovie();
            downloads.close();
            if (movieDownloads!=null) movieDownloads.close();
            root.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
