package com.neneai.app;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/** A versioned, bundled copy of public website files. Never handles user/API/payment data. */
final class StartupShell {
    private static final String PREFIX = "startup/";
    private final Context context;
    private final Map<String,String> paths;

    StartupShell(Context context) {
        this.context = context.getApplicationContext();
        Map<String,String> entries = new HashMap<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                context.getAssets().open(PREFIX + "manifest.tsv"), StandardCharsets.UTF_8))) {
            String line;
            while ((line=reader.readLine()) != null) {
                String[] parts=line.split("\t",-1);
                if (parts.length==2 && parts[0].startsWith("/") && !parts[1].startsWith("/")
                    && !parts[1].contains("..") && !parts[1].isEmpty()) {
                    entries.put(parts[0],parts[1]);
                }
            }
        } catch (IOException ignored) { entries.clear(); }
        paths = Collections.unmodifiableMap(entries);
    }

    boolean ready() { return paths.containsKey("/"); }

    // Only the public, signed-in-package home snapshot. Never a remote,
    // user-generated, or callback document.
    String bundledHomeHtml() throws IOException {
        try (BufferedReader reader=new BufferedReader(new InputStreamReader(
                context.getAssets().open(PREFIX+"index.html"),StandardCharsets.UTF_8))) {
            StringBuilder html=new StringBuilder();
            char[] buf=new char[8192];
            for(int n;(n=reader.read(buf))!=-1;) html.append(buf,0,n);
            return html.toString();
        }
    }

    static boolean plainHome(Uri uri) {
        return MainActivity.internal(uri) && ("/".equals(uri.getEncodedPath()) ||
                "/index.html".equals(uri.getEncodedPath())) && uri.getEncodedQuery()==null &&
                uri.getEncodedFragment()==null;
    }

    WebResourceResponse respond(WebResourceRequest request) {
        Uri uri=request.getUrl();
        if (!"GET".equals(request.getMethod()) || !MainActivity.internal(uri)) return null;
        // Only this fixed public allowlist is eligible; no API, payments,
        // callback parameters, private media URLs or arbitrary file paths.
        String route=uri.getEncodedPath();
        if (route==null) return null;
        if (uri.getEncodedQuery()!=null) route+="?"+uri.getEncodedQuery();
        String file=paths.get(route);
        if (file==null || (request.isForMainFrame()&&!plainHome(uri))) return null;
        try {
            InputStream stream=context.getAssets().open(PREFIX+file);
            String mime=mime(file);
            String encoding=mime.startsWith("text/")||mime.contains("javascript")||
                    mime.contains("json")||mime.contains("svg")?"UTF-8":null;
            Map<String,String> headers=new HashMap<>();
            headers.put("Cache-Control","no-store");
            headers.put("X-Content-Type-Options","nosniff");
            return new WebResourceResponse(mime,encoding,200,"OK",headers,stream);
        } catch (IOException ignored) { return null; }
    }

    /** Only the pinned public editor wrapper / worker. Available even when
     * the page is served online or the old service-worker shell is active. */
    WebResourceResponse respondEditTool(WebResourceRequest request) {
        Uri uri=request.getUrl();
        if (request.isForMainFrame() || !"GET".equals(request.getMethod()) ||
                !MainActivity.internal(uri)) return null;
        String path=uri.getEncodedPath();
        String query=uri.getEncodedQuery();
        boolean wrapper="/vendor/ffmpeg/ffmpeg.js".equals(path) &&
                (query==null || "v=0.12.15".equals(query));
        boolean worker="/vendor/ffmpeg/814.ffmpeg.js".equals(path) && query==null;
        if (!wrapper && !worker) return null;
        return respond(request);
    }

    private static String mime(String file) {
        if(file.endsWith(".html"))return "text/html";
        if(file.endsWith(".css"))return "text/css";
        if(file.endsWith(".js"))return "application/javascript";
        if(file.endsWith(".webmanifest"))return "application/manifest+json";
        if(file.endsWith(".svg"))return "image/svg+xml";
        if(file.endsWith(".webp"))return "image/webp";
        if(file.endsWith(".png"))return "image/png";
        return "application/octet-stream";
    }
}
