package com.neneai.app;

/** Read only the public asset versions, never account state or credentials.
 * Minimum current versions; accept newer versions without reloading. */
final class StartupScreen {
    private StartupScreen() {}
    static final String PUBLIC_VERSION_CHECK =
        "(function(){try{"+
        "if(location.origin!=='https://neneai.app'||(location.pathname!=='/'&&location.pathname!=='/index.html')||location.search||location.hash)return 'skip';"+
        "const scripts=Array.from(document.scripts);"+
        "function version(name){for(const s of scripts){if(!s.src)continue;const u=new URL(s.src,location.href);"+
        "if(u.origin===location.origin&&u.pathname==='/'+name){const n=Number(u.searchParams.get('v'));if(Number.isFinite(n))return n;}}return 0;}"+
        "return version('photo-design.js')>=19&&version('ai-video-edit.js')>=6&&version('ai-video-section.js')>=2&&version('creation-assistant.js')>=3"+
        "&&version('video-editor.js')>=63&&version('video-studio.js')>=83&&version('lip-sync.js')>=4&&version('auth.js')>=66&&version('feedback.js')>=3"+
        "&&typeof window.neneFeedback?.openAssistant==='function'&&typeof window.neneCreationRecovery==='function'&&typeof window.neneOpenAiVideoEdit==='function'&&typeof window.neneOpenMediaEditing==='function'?'current':'outdated';"+
        "}catch(_){return 'skip';}})()";
}
