/* NENE AI sign-in UI. Requires public values in auth-config.js. */
(function () {
  "use strict";

  const config = window.NENE_AUTH_CONFIG || {};
  let client = null;
  let authSubscription = null;
  let currentAuthUser = null;
  let accountOwnerEpoch = 0;
  const accountRefreshes = new Map();
  const verificationEmailCooldown = new Map();
  const installedEntry = window.NENE_INSTALLED_ENTRY === true;
  const recoveryKey = "nene_password_recovery_v1";
  let authReady = false, authFormBusy = false, recoveryUser = null;
  // Capture only recovery intent before the SDK removes its callback fragment.
  // The URL does NOT authorize password changes: only a verified SDK recovery
  // event, or a matching server-validated session, can unlock the reset form.
  const callbackParams = new URLSearchParams(window.location.hash.slice(1));
  let recoveryCallback = callbackParams.get("type") === "recovery"
    ? { token: callbackParams.get("access_token") || "" } : null;
  let recoveryCallbackError = false, verifyingRecoveryCode = false;
  callbackParams.delete("access_token");
  callbackParams.delete("refresh_token");
  function setEntryGate(state) {
    const root = document.documentElement;
    if (state) root.dataset.neneAuthGate = state;
    else root.removeAttribute("data-nene-auth-gate");
    for (const node of document.querySelectorAll(".app > header, .app > #screen, .app > .bottom")) {
      if (state) node.setAttribute("inert", "");
      else node.removeAttribute("inert");
    }
    if (state === "welcome" && !navigator.connection?.saveData) {
      const picture = document.querySelector("#neneWelcomeContent picture");
      const source = picture?.querySelector("source[data-srcset]");
      const img = picture?.querySelector("img");
      if (source && img && !source.srcset) {
        img.addEventListener("error", () => source.removeAttribute("srcset"), {once:true});
        source.srcset = source.dataset.srcset;
      }
    }
    const status = document.getElementById("neneEntryStatusText");
    if (status) status.textContent = state === "recovery" ? "Finish resetting your password to continue." :
      state === "retry" ? "Could not check your session. Check your connection and try again." : "Opening NENE AI…";
  }
  function reconcileEntry() {
    if (recoveryCallback || verifyingRecoveryCode) { setEntryGate("checking"); return; }
    if (!authReady) return;
    if (recoveryUser && currentAuthUser?.id === recoveryUser) setEntryGate("recovery");
    else if (installedEntry && !currentAuthUser) setEntryGate("welcome");
    else setEntryGate(null);
  }
  function rememberRecovery(user) {
    recoveryUser = user?.id || null;
    try {
      if (recoveryUser) sessionStorage.setItem(recoveryKey, recoveryUser);
      else sessionStorage.removeItem(recoveryKey);
    } catch (_) {}
  }
  function restoreRecovery(user) {
    try {
      if (user && sessionStorage.getItem(recoveryKey) === user.id) recoveryUser = user.id;
      else if (!recoveryUser) sessionStorage.removeItem(recoveryKey);
    } catch (_) {}
  }
  function brandMarkup() {
    return '<div class="nene-entry-brand"><img src="./brand-mark.svg?v=50" alt=""><div><b>NENE AI</b><small>Create. Imagine. Bring it to life.</small></div></div>' +
      '<span class="nene-entry-portrait"><picture>' + (!navigator.connection?.saveData ? '<source media="(prefers-reduced-motion: no-preference)" srcset="./nene-guide-wink.webp?v=1">' : '') + '<img src="./nene-still.webp" alt="Nene, your AI assistant"></picture></span>';
  }
  function legalMarkup() {
    return '<div class="nene-entry-legal"><a href="./privacy.html" target="_blank" rel="noopener">Privacy Policy</a> · <a href="./terms.html" target="_blank" rel="noopener">Terms of Use</a></div>';
  }


  function configured() {
    return typeof config.supabaseUrl === "string" &&
      /^https:\/\//i.test(config.supabaseUrl) &&
      typeof config.supabaseAnonKey === "string" &&
      config.supabaseAnonKey.length > 10;
  }

  function initClient() {
    if (client) return client;
    if (!configured()) return null;
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      throw new Error("The sign-in library could not load. Check your connection and try again.");
    }
    client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        // Persist sign-in across closing/reopening the same browser. Supabase refreshes the saved session automatically.
        storage: window.localStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    if (!authSubscription) {
      const result = client.auth.onAuthStateChange((event, session) => {
        // INITIAL_SESSION may arrive after an explicit session lookup. Only
        // currentUser() owns restoration; actual sign-in/out events still apply.
        if (event === "INITIAL_SESSION") return;
        const user = session?.user || null;
        if (event === "PASSWORD_RECOVERY" && user) {
          recoveryCallback = null; recoveryCallbackError = false;
          // Only the SDK's verified recovery session starts the reset flow.
          rememberRecovery(user);
          setEntryGate("recovery");
          window.setTimeout(() => {
            if (recoveryUser === user.id && currentAuthUser?.id === user.id) window.neneOpenAuth("update");
          }, 0);
        } else if (event === "SIGNED_OUT" || (recoveryUser && user && recoveryUser !== user.id)) {
          rememberRecovery(null);
        }
        const entryWasOpen = !!document.querySelector(".nene-auth-entry");
        const changed = currentAuthUser?.id !== user?.id;
        if (event === "SIGNED_IN" && user) authReady = true;
        updateAuthUi(user);
        if (event === "SIGNED_IN" && changed && session && !recoveryUser && !recoveryCallback && !verifyingRecoveryCode && window.neneAccountSetup) {
          window.setTimeout(() => {
            if (currentAuthUser?.id === user.id && !recoveryUser) void window.neneAccountSetup.sync(session).catch(() => {});
          }, 0);
        }
        if (event === "SIGNED_IN" && user && !recoveryUser && !recoveryCallback && !verifyingRecoveryCode && entryWasOpen && !authFormBusy) {
          // A confirmation link opened in another same-origin browser tab can
          // finish signing in here without asking for the password a second time.
          window.setTimeout(() => {
            if (!authFormBusy && currentAuthUser?.id === user.id && !recoveryUser && document.querySelector(".nene-auth-entry")) closeModal();
          }, 0);
        }
      });
      authSubscription = result?.data?.subscription || null;
    }
    return client;
  }

  function setMessage(message, isError) {
    const node = document.getElementById("neneAuthMessage");
    if (!node) return;
    node.textContent = message || "";
    node.style.color = isError ? "#ffb0a8" : "#d7c28f";
  }

  function updateAuthUi(user) {
    const previousOwner=currentAuthUser?.id;
    const changed = previousOwner !== user?.id;
    if (changed) accountOwnerEpoch++;
    currentAuthUser = user || null;
    // The restored workspace can already belong to this session before the SDK's first callback.
    if (changed && !(!previousOwner && user?.id && window.neneWorkspaceOwnerMatches?.(user.id))) window.dispatchEvent(new CustomEvent('nene-auth-changed', {detail:{owner:user?.id||null}}));
    const button = document.getElementById("neneAuthHeaderButton");
    if (button) button.textContent = user ? "Account" : "Sign in";
    const summary = document.getElementById("neneAuthSummary");
    if (summary) {
      summary.textContent = user
        ? "Signed in as " + (user.email || "NENE AI user") + "."
        : configured()
          ? "You are not signed in. Sign in to connect your NENE AI account."
          : "Sign-in is unavailable. Please reopen NENE AI and try again.";
    }
    const accountName = document.getElementById("neneAuthAccountName");
    if (accountName) accountName.textContent = user?.email || "Not signed in";
    reconcileEntry();
  }

  async function currentUser() {
    const auth = initClient();
    if (!auth) return null;
    const { data, error } = await auth.auth.getSession();
    if (error) throw error;
    restoreRecovery(data.session?.user || null);
    // Some mobile browsers restore the session but the recovery event arrives
    // late or is not delivered. Require the exact callback token to be the
    // SDK session, and verify it with the auth server before allowing reset.
    const callback = recoveryCallback;
    if (callback) {
      let recovered = null;
      if (callback.token && data.session?.access_token === callback.token) {
        try {
          const verified = await auth.auth.getUser(callback.token);
          if (!verified.error && verified.data?.user?.id === data.session.user?.id) recovered = verified.data.user;
        } catch (_) { /* Never use an unrelated existing session. */ }
      }
      if (recoveryCallback === callback) {
        recoveryCallback = null;
        if (recovered) rememberRecovery(recovered);
        else recoveryCallbackError = true;
      }
    }
    updateAuthUi(data.session?.user || null);
    if (data.session && !recoveryUser && !recoveryCallbackError && window.neneAccountSetup) {
      // Startup can display the signed-in shell while the agreement is checked.
      // Protected creation still awaits require() and server-side validation.
      void window.neneAccountSetup.sync(data.session).catch(() => {});
    }
    return data.session?.user || null;
  }

  window.neneAuthGetUserId = async function () {
    const auth=initClient();if(!auth)return null;
    const {data,error}=await auth.auth.getSession();if(error)throw error;
    return data.session?.user?.id || null;
  };

  // Recover only a rejected account-setup read, using the SDK's existing
  // refresh credential. Never switch accounts, bypass a revoked session,
  // clear phone data or ask for another password.
  window.neneAuthRefreshAccountSession = async function (expectedOwner, rejectedToken) {
    const auth = initClient();
    if (!auth || !expectedOwner || !rejectedToken || recoveryCallback || verifyingRecoveryCode || recoveryUser) return null;
    const before = await auth.auth.getSession();
    const existing = before?.data?.session;
    if (before.error || existing?.user?.id !== expectedOwner || !existing.access_token) return null;
    const epoch = accountOwnerEpoch;
    const active = () => accountOwnerEpoch === epoch && !recoveryCallback && !verifyingRecoveryCode && !recoveryUser
      && (!currentAuthUser || currentAuthUser.id === expectedOwner);
    if (!active()) return null;
    // Automatic refresh may already have completed while the request was in flight.
    if (existing.access_token !== rejectedToken) return existing;
    const inFlight = accountRefreshes.get(expectedOwner);
    if (inFlight && inFlight.rejectedToken === rejectedToken) return inFlight.task;
    if (inFlight || typeof auth.auth.refreshSession !== 'function') return null;
    const task = (async () => {
      try {
        if (!active()) return null;
        const refreshed = await auth.auth.refreshSession();
        if (refreshed.error || !active() || refreshed.data?.session?.user?.id !== expectedOwner) return null;
        const now = await auth.auth.getSession();
        const session = now?.data?.session;
        if (now.error || !active() || session?.user?.id !== expectedOwner || !session.access_token || session.access_token === rejectedToken) return null;
        return session;
      } catch (_) { return null; }
    })();
    const entry = {rejectedToken,task};
    accountRefreshes.set(expectedOwner,entry);
    try { return await task; }
    finally { if (accountRefreshes.get(expectedOwner) === entry) accountRefreshes.delete(expectedOwner); }
  };

  window.neneAuthGetAccessToken = async function () {
    const auth = initClient();
    if (!auth) return null;
    const { data, error } = await auth.auth.getSession();
    if (error) throw error;
    const owner = data.session?.user?.id;
    if (recoveryCallback || verifyingRecoveryCode || (recoveryUser && owner === recoveryUser)) return null;
    if (!owner) return null;
    if (window.neneAccountSetup) await window.neneAccountSetup.sync(data.session);
    // Account setup may have made a bounded refresh. Return only the SDK's
    // latest same-account session rather than the rejected token.
    const latest = await auth.auth.getSession();
    if (latest.error) throw latest.error;
    if (recoveryCallback || verifyingRecoveryCode || recoveryUser || latest.data?.session?.user?.id !== owner) return null;
    return latest.data.session.access_token || null;
  };

  // Narrow authenticator actions used only by the private feedback dashboard.
  // The backend independently checks the actual owner, pinned factor and AAL2.
  window.neneSupportMfaEnroll = async function (expectedOwner) {
    const auth = initClient();
    if (!auth?.auth?.mfa) throw Error("Authenticator setup is unavailable.");
    const current = await auth.auth.getSession();
    if (current.error || current.data?.session?.user?.id !== expectedOwner) throw Error("Account changed. Reopen the dashboard.");
    const result = await auth.auth.mfa.enroll({factorType:"totp",friendlyName:"NENE AI Admin "+crypto.randomUUID().slice(0,8),issuer:"NENE AI"});
    if (result.error || !result.data) throw Error("Could not set up the authenticator. Try again.");
    return result.data;
  };
  window.neneSupportMfaVerify = async function (expectedOwner, factorId, code) {
    const auth = initClient();
    if (!auth?.auth?.mfa || !/^[0-9a-f-]{36}$/i.test(factorId) || !/^\d{6}$/.test(code)) throw Error("Invalid authenticator request.");
    const current = await auth.auth.getSession();
    if (current.error || current.data?.session?.user?.id !== expectedOwner) throw Error("Account changed. Reopen the dashboard.");
    const result = await auth.auth.mfa.challengeAndVerify({factorId,code});
    if (result.error || !result.data) throw Error("Authenticator code was not accepted. Check the latest code and try again.");
    return true;
  };

  // Account erasure must not require accepting terms or opening a creative tool.
  window.neneAuthGetAccountToken = async function(){const auth=initClient();if(!auth)return null;const {data,error}=await auth.auth.getSession();if(error)throw error;return data.session?.access_token||null;};
  window.nenePrivacyLocalSignOut = async function(){const auth=initClient();if(auth){try{await auth.auth.signOut({scope:'local'});}finally{updateAuthUi(null);}}};

  window.neneAuthHeaders = async function (headers) {
    const output = Object.assign({}, headers || {});
    const token = await window.neneAuthGetAccessToken();
    if (token) output.Authorization = "Bearer " + token;
    return output;
  };

  window.neneOpenAuth = function (mode, initialEmail = "", initialMessage = "") {
    if (!mode && currentAuthUser) {
      showModal(
        '<div class="eyebrow">NENE AI account</div><h2>Your account</h2>' +
        '<p class="subtitle">Signed in as <span id="neneAuthModalEmail"></span></p>' +
        '<div class="list" style="margin-top:12px"><button class="btn" onclick="neneOpenAccountAgreement()">Account setup &amp; terms</button><button class="btn" onclick="neneSignOut()">Sign out</button><button class="btn gold" onclick="closeModal()">Close</button></div>'
      );
      const email = document.getElementById("neneAuthModalEmail");
      if (email) email.textContent = currentAuthUser.email || "NENE AI user";
      return;
    }
    mode = ["signin", "signup", "reset", "reset-code", "verify", "update"].includes(mode) ? mode : "signin";
    if (recoveryUser && currentAuthUser?.id === recoveryUser) mode = "update";
    if (!configured()) {
      showModal(
        '<div class="eyebrow">Secure account</div>' +
        '<h2>Sign-in is unavailable</h2>' +
        '<p class="subtitle">Please reopen NENE AI and try again. Your password has not been collected.</p>' +
        '<button class="btn gold" style="margin-top:12px" onclick="closeModal()">Close</button>'
      );
      return;
    }

    try { initClient(); }
    catch (error) {
      showModal('<h2>Sign-in unavailable</h2><p class="subtitle">The secure sign-in library did not load. Please try again later.</p><button class="btn gold" onclick="closeModal()">Close</button>');
      return;
    }

    const title = mode === "signup" ? "Create your account" :
      mode === "reset" ? "Forgot password?" :
      mode === "reset-code" ? "Reset your password" :
      mode === "update" ? "Choose a new password" :
      mode === "verify" ? "Verify your email address" : "Welcome back";
    const submit = mode === "signup" ? "Create account" :
      mode === "reset" ? "Send reset link" :
      mode === "reset-code" ? "Verify reset code" :
      mode === "update" ? "Update password" :
      mode === "verify" ? "Verify email" : "Sign in";
    const emailField = mode === "update" ? "" :
      '<div class="block"><label class="label" for="neneAuthEmail">Email address</label><input class="field" id="neneAuthEmail" type="email" autocomplete="email" placeholder="Enter your email address" maxlength="254" required></div>';
    const passwordField = mode === "reset" || mode === "reset-code" || mode === "verify" ? "" :
      '<div class="block"><label class="label" for="neneAuthPassword">' +
      (mode === "update" ? "New password" : "Password") +
      '</label><div style="position:relative"><input class="field" id="neneAuthPassword" style="padding-right:54px" type="password" autocomplete="' +
      (mode === "signup" || mode === "update" ? "new-password" : "current-password") +
      '" placeholder="' + (mode === "signin" ? "Enter your password" : "Create a password") + '" minlength="12" required><button type="button" id="neneAuthPasswordToggle" aria-label="Show password" aria-controls="neneAuthPassword" aria-pressed="false" title="Show password" style="position:absolute;right:2px;top:2px;bottom:2px;width:46px;min-height:40px;display:flex;align-items:center;justify-content:center;background:transparent;color:#d7b45d;border:0;border-radius:8px;cursor:pointer"></button></div></div>';

    const subtitle = mode === "signup" ? "Start creating with Nene." :
      mode === "reset" ? "Enter your registered email address. We’ll send you a secure reset link and code." :
      mode === "reset-code" ? "Open the latest reset email, or enter its eight-digit code here without leaving NENE AI." :
      mode === "update" ? "Choose a strong new password to continue to NENE AI." :
      mode === "verify" ? "Open the confirmation link in your email to verify and sign in, or enter the code below." :
      "Sign in to continue creating with Nene.";
    showModal(
      '<section class="nene-auth-entry" data-mode="' + mode + '">' +
      (mode === "update" && recoveryUser ? "" : '<button class="nene-entry-back" type="button" aria-label="Back" onclick="neneAuthBack()">‹</button>') +
      brandMarkup() + '<div class="nene-auth-heading"><h2>' + title + '</h2><p class="subtitle">' + subtitle + '</p></div>' +
      '<form id="neneAuthForm" novalidate>' + emailField + passwordField +
      ((mode === "signup" || mode === "update") ? '<p class="subtitle" style="text-align:left;font-size:11px">Use at least 12 characters, including uppercase and lowercase letters, a number and a symbol.</p>' : '') +
      (mode === "signin" ? '<button type="button" class="nene-auth-link nene-auth-forgot" onclick="neneOpenAuth(\'reset\',document.getElementById(\'neneAuthEmail\').value)">Forgot password?</button>' : '') +
      (mode === "reset-code" ? '<div class="block"><label class="label" for="neneRecoveryCode">Reset code</label><input class="field" id="neneRecoveryCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></div>' : '') +
      (mode === "verify" ? '<p class="subtitle">Enter the verification code from your latest NENE AI confirmation email. You can still use the confirmation link. Never share your code.</p><div class="block"><label class="label" for="neneVerificationCode">Verification code</label><input class="field" id="neneVerificationCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></div>' : '') +
      (mode === "signup" ? '<label class="notice" style="display:block;margin:12px 0"><input type="checkbox" id="neneSignupAgreement" required> I agree to the <a href="./terms.html" target="_blank" rel="noopener" style="color:#ffe7a1">Terms of Service and Refund Policy</a>. <a href="./privacy.html" target="_blank" rel="noopener" style="color:#ffe7a1">Privacy Policy</a></label>' : '') +
      '<button class="btn gold" id="neneAuthSubmit" type="submit">' + submit + '</button>' +
      (mode === "reset" ? '<button class="btn" id="neneOpenResetCode" type="button" style="margin-top:8px">I have a reset code</button>' : '') +
      (mode === "reset-code" ? '<button class="btn" id="neneRequestNewReset" type="button" style="margin-top:8px">Request a new reset email</button>' : '') +
      (mode === "verify" ? '<button class="btn" id="neneResendVerification" type="button" style="margin-top:8px">Resend confirmation email</button>' : '') +
      '</form>' +
      '<div id="neneAuthMessage" role="status" aria-live="polite" style="font-size:12px;line-height:1.5;margin-top:12px"></div>' +
      // The fallback only appears after a real unconfirmed-email response.
      (mode === "signin" ? '<button class="btn" type="button" id="neneOpenVerification" hidden>Verify email with a code</button>' : '') +
      (mode === "signin" ? '<div class="nene-auth-switch"><p>Don’t have an account?</p><button class="nene-auth-link" type="button" onclick="neneOpenAuth(\'signup\')">Create Account</button></div>' :
        mode === "update" && recoveryUser ? "" :
        '<div class="nene-auth-switch"><button class="nene-auth-link" type="button" onclick="neneOpenAuth(\'signin\')">' +
          (mode === "signup" ? "Already have an account? Sign In" : "Back to Sign In") + '</button></div>') +
      legalMarkup() + '</section>'
    );

    const passwordInput = document.getElementById("neneAuthPassword");
    const visibilityButton = document.getElementById("neneAuthPasswordToggle");
    if (passwordInput && visibilityButton) {
      const eye = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>';
      const renderVisibility = function (visible) {
        passwordInput.type = visible ? "text" : "password";
        const label = visible ? "Hide password" : "Show password";
        visibilityButton.setAttribute("aria-label", label);
        visibilityButton.setAttribute("title", label);
        visibilityButton.setAttribute("aria-pressed", String(visible));
        visibilityButton.innerHTML = eye + (visible ? '<path d="m3 3 18 18"/>' : '') + '</svg>';
      };
      renderVisibility(false);
      visibilityButton.addEventListener("click", function () {
        const start = passwordInput.selectionStart;
        const end = passwordInput.selectionEnd;
        renderVisibility(passwordInput.type === "password");
        passwordInput.focus();
        if (start !== null && end !== null) passwordInput.setSelectionRange(start, end);
      });
      passwordInput.addEventListener("blur", function (event) {
        if (event.relatedTarget !== visibilityButton) renderVisibility(false);
      });
    }

    const form = document.getElementById("neneAuthForm");
    const submitButton = document.getElementById("neneAuthSubmit");
    if (!form) return;
    const emailInput = document.getElementById("neneAuthEmail");
    if (emailInput) emailInput.value = initialEmail;
    if (initialMessage) setMessage(initialMessage, false);
    const openResetCode = document.getElementById("neneOpenResetCode");
    if (openResetCode) openResetCode.onclick = () => window.neneOpenAuth("reset-code", emailInput?.value || "");
    const newReset = document.getElementById("neneRequestNewReset");
    if (newReset) newReset.onclick = () => window.neneOpenAuth("reset", emailInput?.value || "");
    const openVerification = document.getElementById("neneOpenVerification");
    if (openVerification) openVerification.onclick = () => window.neneOpenAuth("verify", emailInput?.value || "");
    const resend = document.getElementById("neneResendVerification");
    const emailValue = () => (emailInput?.value || "").trim().toLowerCase();
    const validEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    let busy = false, cooldownTimer;
    function updateResend() {
      if (!resend || !form.isConnected) return;
      window.clearTimeout(cooldownTimer);
      const seconds = Math.max(0, Math.ceil(((verificationEmailCooldown.get(emailValue()) || 0) - Date.now()) / 1000));
      resend.disabled = busy || seconds > 0;
      resend.textContent = seconds ? "Resend confirmation email (" + seconds + "s)" : "Resend confirmation email";
      if (seconds) cooldownTimer = window.setTimeout(updateResend, 1000);
    }
    if (resend) {
      emailInput.addEventListener("input", updateResend);
      updateResend();
      resend.addEventListener("click", async () => {
        if (busy) return;
        const email = emailValue();
        if (!validEmail(email)) { setMessage("Enter a valid email address.", true); return; }
        if ((verificationEmailCooldown.get(email) || 0) > Date.now()) { updateResend(); return; }
        busy = true; submitButton.disabled = true; updateResend(); setMessage("", false);
        try {
          const result = await initClient().auth.resend({ type: "signup", email,
            options: { emailRedirectTo: config.redirectTo || window.location.origin } });
          if (result.error) throw result.error;
          verificationEmailCooldown.set(email, Date.now() + 60000);
          if (form.isConnected) setMessage("If your account is awaiting verification, a new confirmation email has been sent. Check your inbox or spam folder.", false);
        } catch (error) {
          const rateLimited = error?.status === 429 || error?.code === "over_email_send_rate_limit";
          if (rateLimited) verificationEmailCooldown.set(email, Date.now() + 60000);
          if (form.isConnected) setMessage(rateLimited ? "Please wait a minute before requesting another confirmation email." :
            /network|fetch/i.test(String(error?.message || "")) ? "Could not reach the sign-in service. Check your connection and try again." :
            "Could not resend the confirmation email. Check the address and try again.", true);
        } finally {
          busy = false;
          if (form.isConnected) { submitButton.disabled = false; updateResend(); }
        }
      });
    }
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (busy) return;
      const emailNode = document.getElementById("neneAuthEmail");
      const passwordNode = document.getElementById("neneAuthPassword");
      const email = (emailNode?.value || "").trim().toLowerCase();
      const password = passwordNode?.value || "";
      if (mode !== "update" && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
        setMessage("Enter a valid email address.", true);
        return;
      }
      if ((mode === "signup" || mode === "update") && password.length < 12) {
        setMessage("Use a password with at least 12 characters.", true);
        return;
      }
      if ((mode === "signup" || mode === "update") &&
          (!/[a-z]/.test(password) || !/[A-Z]/.test(password) ||
           !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password))) {
        setMessage("Use uppercase and lowercase letters, a number, and a symbol.", true);
        return;
      }
      const code = (document.getElementById("neneVerificationCode")?.value || "").trim();
      const resetCode = (document.getElementById("neneRecoveryCode")?.value || "").trim();
      if (mode === "reset-code" && !/^\d{8}$/.test(resetCode)) {
        setMessage("Enter the eight-digit code from your latest password-reset email.", true);
        return;
      }
      if (mode === "verify" && !/^\d{8}$/.test(code)) {
        setMessage("Enter the eight-digit code from your latest confirmation email.", true);
        return;
      }
      if (mode === "signin" && !password) {
        setMessage("Enter your password.", true);
        return;
      }
      if (mode === "signup" && (!document.getElementById("neneSignupAgreement")?.checked || !window.neneAccountSetup?.version)) {
        setMessage("Read and accept the Terms of Service and Refund Policy to create your account.", true);
        return;
      }
      busy = true;
      authFormBusy = true;
      submitButton.disabled = true;
      updateResend();
      submitButton.textContent = "Please wait…";
      setMessage("", false);
      try {
        const auth = initClient();
        let result;
        if (mode === "signup") {
          result = await auth.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: config.redirectTo || window.location.origin,
              data: {nene_terms_accepted:true,nene_terms_version:window.neneAccountSetup.version} }
          });
          if (!result.error && !result.data.session) {
            verificationEmailCooldown.set(email, Date.now() + 60000);
            if (form.isConnected) window.neneOpenAuth("verify", email, "Check your email. Tap the latest NENE AI confirmation link to verify and sign in automatically, or use the eight-digit code below.");
            return;
          }
        } else if (mode === "verify") {
          result = await auth.auth.verifyOtp({ email, token: code, type: "email" });
          if (!result.error && (!result.data?.session || !result.data?.user)) throw new Error("Verification did not establish a session.");
        } else if (mode === "reset-code") {
          // A recovery code is never a general sign-in/confirmation code.
          verifyingRecoveryCode = true;
          reconcileEntry();
          result = await auth.auth.verifyOtp({ email, token: resetCode, type: "recovery" });
          if (result.error) throw result.error;
          const recovered = result.data?.session?.user;
          if (!recovered || recovered.id !== result.data?.user?.id ||
              String(recovered.email || "").toLowerCase() !== email) {
            throw new Error("Recovery did not establish the requested account session.");
          }
          rememberRecovery(recovered);
          verifyingRecoveryCode = false;
          authReady = true;
          updateAuthUi(recovered);
          window.neneOpenAuth("update", "", "Reset code verified. Choose your new password below.");
          return;
        } else if (mode === "reset") {
          // The installed Android app claims only the "/" app link. A recovery
          // redirect to that route can reopen its welcome screen and lose the
          // verified URL fragment. The already allowlisted explicit index path
          // stays in the browser until Supabase confirms PASSWORD_RECOVERY.
          // Never change signup confirmation or normal sign-in destinations.
          const recoveryRedirect = window.location.origin === "https://neneai.app"
            ? "https://neneai.app/index.html"
            : config.redirectTo || window.location.origin;
          result = await auth.auth.resetPasswordForEmail(email, {
            redirectTo: recoveryRedirect
          });
          if (!result.error) {
            window.neneOpenAuth("reset-code", email, "If an account exists, a reset email will arrive shortly. Use its link or code, and never share either.");
            return;
          }
        } else if (mode === "update") {
          result = await auth.auth.updateUser({ password });
        } else {
          result = await auth.auth.signInWithPassword({ email, password });
        }
        if (result.error) throw result.error;
        // updateUser returns a user, not a session. The SDK retains the
        // authenticated recovery session; verify it before returning to Home.
        let session = result.data?.session;
        if (mode === "update") {
          const actual = await auth.auth.getSession();
          if (actual.error || !actual.data?.session?.user ||
              actual.data.session.user.id !== result.data?.user?.id ||
              (recoveryUser && actual.data.session.user.id !== recoveryUser)) {
            throw new Error("Password changed but no authenticated session was established.");
          }
          session = actual.data.session;
          rememberRecovery(null);
        }
        if (!session?.user) throw new Error("No authenticated session was established.");
        updateAuthUi(session.user);
        if (!form.isConnected) return;
        let setupRetry = false;
        if (session && window.neneAccountSetup) {
          try { await window.neneAccountSetup.sync(session); } catch (_) { setupRetry = true; }
        }
        setMessage(mode === "update" ? "Your NENE AI password has been updated." :
          mode === "verify" ? "Your email is verified. You are signed in to NENE AI." :
          setupRetry ? "Signed in. Account verification needs another try." : "You are signed in to NENE AI.", false);
        window.setTimeout(() => {
          if (!form.isConnected) return;
          closeModal();
          if (mode === "update" || mode === "verify" || mode === "signup") window.renderHome?.();
        }, 900);
      } catch (error) {
        const raw = String(error?.message || "");
        const rateLimited = error?.status === 429 || error?.code === "over_email_send_rate_limit";
        if (rateLimited && mode === "signup") verificationEmailCooldown.set(email, Date.now() + 60000);
        const safeMessage = rateLimited ? "Too many requests. Please wait a minute and check your latest email." :
          error?.code === "email_not_confirmed" || /email not confirmed/i.test(raw) ? "Confirm your email first. Use the verification link or Verify email with a code." :
          mode === "reset-code" && (error?.code === "otp_expired" || /expired|invalid.*token/i.test(raw)) ? "This reset code is incorrect or expired. Request a new reset email." :
          mode === "verify" && (error?.code === "otp_expired" || /expired|invalid.*token/i.test(raw)) ? "This code is incorrect or expired. Enter the latest code or resend the confirmation email." :
          /invalid login credentials/i.test(raw)
          ? "Email or password is incorrect."
          : /already registered/i.test(raw)
            ? "An account may already exist. Try signing in or resetting your password."
            : /network|fetch/i.test(raw)
              ? "Could not reach the sign-in service. Check your connection and try again."
              : "We could not complete that request. Check the details and try again.";
        if (form.isConnected) {
          setMessage(safeMessage, true);
          if (mode === "signin" && (error?.code === "email_not_confirmed" || /email not confirmed/i.test(raw)) && openVerification) openVerification.hidden = false;
        }
      } finally {
        busy = false;
        authFormBusy = false;
        if (verifyingRecoveryCode) { verifyingRecoveryCode = false; reconcileEntry(); }
        if (form.isConnected) {
          submitButton.disabled = false;
          submitButton.textContent = submit;
          updateResend();
        }
      }
    });
  };

  window.neneAuthBack = function () {
    if (recoveryUser && currentAuthUser?.id === recoveryUser) {
      window.neneOpenAuth("update"); return;
    }
    const mode = document.querySelector(".nene-auth-entry")?.dataset.mode;
    if (mode === "reset-code") { window.neneOpenAuth("reset", document.getElementById("neneAuthEmail")?.value || ""); return; }
    if (mode === "reset" || mode === "verify") {
      window.neneOpenAuth("signin", document.getElementById("neneAuthEmail")?.value || ""); return;
    }
    closeModal();
    reconcileEntry();
  };

  window.neneOpenAccountAgreement = async function () {
    try {
      const {data,error}=await initClient().auth.getSession();
      if (error || !data.session) {window.neneOpenAuth("signin");return;}
      if (await window.neneAccountSetup.sync(data.session)) {
        showModal('<h2>Account agreement</h2><p class="subtitle">Your agreement is recorded. You do not need to accept again at sign-in or purchase.</p><p>'+window.neneAccountSetup.link+'</p><button class="btn gold" onclick="closeModal()">Close</button>');
      } else window.neneAccountSetup.open(data.session);
    } catch (_) {if (typeof toast === "function") toast("Could not verify account setup. Please try again.");}
  };

  window.neneSignOut = async function () {
    try {
      const auth = initClient();
      if (!auth) {
        window.neneOpenAuth("signin");
        return;
      }
      const { error } = await auth.auth.signOut();
      if (error) throw error;
      rememberRecovery(null);
      updateAuthUi(null);
      closeModal();
      if (typeof toast === "function") toast("You have signed out.");
    } catch (_error) {
      if (typeof toast === "function") toast("Sign-out failed. Please try again.");
    }
  };


  // Mandatory-account access gate. The homepage and account/help screens remain
  // viewable, but creation workflows and personal libraries require a verified session.
  // Only allowlisted screens that are actually implemented as informational
  // screens remain public. Unknown feature keys must fail closed (openFeature's
  // fallback is a creative workflow, not a public help page).
  const PUBLIC_FEATURES = new Set(["account", "privacy", "safety"]);

  window.neneRequireAccount = async function (reason) {
    let session;
    try {
      const auth = initClient();
      if (!auth) throw new Error('Account service unavailable');
      const { data, error } = await auth.auth.getSession();
      if (error) throw error;
      session = data.session;
    } catch (_) {
      toast('Could not check your session. Check your connection and reopen the tool.');
      return false;
    }
    updateAuthUi(session?.user || null);
    if (recoveryCallback || verifyingRecoveryCode) return false;
    if (recoveryUser && session?.user?.id === recoveryUser) {
      window.neneOpenAuth("update"); return false;
    }
    if (session?.user) {
      if (!window.neneAccountSetup) {
        toast('Account setup is still loading. Please reopen the tool.');
        return false;
      }
      return window.neneAccountSetup.require(session);
    }
    window.neneOpenAuth("signup");
    window.setTimeout(() => {
      setMessage(
        reason || "Create a NENE AI account or sign in to continue. Email confirmation is required.",
        false
      );
    }, 0);
    return false;
  };

  function protectAction(name, isPublic) {
    const original = window[name];
    if (typeof original !== "function" || original.__neneAccountProtected) return;
    const guarded = async function (...args) {
      if (isPublic && isPublic(args)) return original.apply(this, args);
      const allowed = await window.neneRequireAccount();
      if (!allowed) return;
      return original.apply(this, args);
    };
    guarded.__neneAccountProtected = true;
    guarded.__neneOriginal = original;
    window[name] = guarded;
  }

  // Keep account management and safety/help screens accessible to signed-out users.
  protectAction("openFeature", args => PUBLIC_FEATURES.has(String(args[0] || "").toLowerCase()));
  // Creating, generating, and viewing a personal workspace require account access.
  [
    "renderCreateHub",
    "renderCreations",
    "createProject",
    "confirmCreateProject",
    "renderProjects",
    "openProject",
    "runFeature",
    "generate",
    "generateStoryScenes",
    "renderJobCenter"
  ].forEach(name => protectAction(name));

  // Restore the SDK's existing session in this document. Retry a temporary
  // startup failure without reloading the shell or asking for a new password.
  let entryCheck = null;
  async function checkEntrySession() {
    if (entryCheck) return entryCheck;
    if (installedEntry && !currentAuthUser && !recoveryUser) setEntryGate("checking");
    const task = (async () => {
      try {
        if (!configured()) throw new Error("Account service unavailable");
        const user = await currentUser();
        authReady = true;
        reconcileEntry();
        if (recoveryUser && user?.id === recoveryUser && !document.querySelector('.nene-auth-entry[data-mode="update"]')) window.neneOpenAuth("update");
        else if (recoveryCallbackError) window.neneOpenAuth("reset", "", "This reset link could not be verified. Request a fresh email and use its reset code instead.");
      } catch (_error) {
        // A failed session lookup is not a sign-out. Never restore or copy a
        // rejected token; only the SDK can establish a usable session.
        if (currentAuthUser) { authReady = true; reconcileEntry(); }
        else if (installedEntry || recoveryCallback) setEntryGate("retry");
      }
    })();
    entryCheck = task;
    try { await task; } finally { if (entryCheck === task) entryCheck = null; }
  }
  window.neneRetryEntrySession = function () {
    // Explicit retry may reload once if the actual library did not load.
    if (!configured() || typeof window.supabase?.createClient !== "function") { window.location.reload(); return; }
    return checkEntrySession();
  };
  function retryWhenReady() {
    if (document.documentElement.dataset.neneAuthGate === "retry" && !authFormBusy && !verifyingRecoveryCode) void checkEntrySession();
  }
  window.addEventListener("online", retryWhenReady);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") retryWhenReady();
  });

  // Start the SDK early; its initial notification is not a separate session
  // decision. The same getSession check owns startup, including offline retry.
  if (recoveryCallback) setEntryGate("checking");
  try { if (configured()) initClient(); } catch (_) { /* Retry after parsing. */ }
  document.addEventListener("DOMContentLoaded", async function () {
    await checkEntrySession();
    const screen = document.getElementById("screen");
    if (screen && window.MutationObserver) {
      const observer = new MutationObserver(() => updateAuthUi(currentAuthUser));
      observer.observe(screen, { childList: true, subtree: false });
    }
  });
})();
