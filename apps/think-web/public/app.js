"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
};
const state = { user: null, authMode: "register", sessions: [], sessionId: null, messages: [], busy: false, tab: "mentor", mode: "Learning first", toastTimer: null, generation: 0 };
const authDialog = $("#auth-dialog");
const appView = $("#app-view");

async function api(path, { method = "GET", body } = {}) {
  const options = { method, credentials: "same-origin", headers: { "Accept": "application/json" } };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  let response;
  try { response = await fetch(path, options); }
  catch { throw new Error("Could not connect to THINK. Check your connection and try again."); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof data.error === "string" ? data.error : typeof data.message === "string" ? data.message : typeof data.error?.message === "string" ? data.error.message : "";
    const err = new Error(detail || (response.status === 401 ? "Please sign in again." : "Something went wrong. Try again."));
    err.status = response.status;
    throw err;
  }
  return data;
}

function showError(node, error) {
  node.textContent = error instanceof Error ? error.message : String(error ?? "");
  node.hidden = !node.textContent;
}
function toast(message) {
  const node = $("#app-toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { node.hidden = true; }, 6000);
}
function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}
function closeDialog(dialog) {
  if (dialog.open) dialog.close();
}
for (const button of $$("[data-close]")) button.addEventListener("click", () => closeDialog($("#" + button.dataset.close)));

function setAuthMode(mode) {
  state.authMode = mode;
  const register = mode === "register";
  $("#auth-title").textContent = register ? "Start thinking." : "Welcome back.";
  $("#auth-description").textContent = register ? "Create your free learning account." : "Continue your learning journey.";
  $("#auth-submit").textContent = register ? "Create account ↗" : "Sign in ↗";
  $("#auth-password").autocomplete = register ? "new-password" : "current-password";
  $("#auth-password").minLength = register ? 10 : 1;
  for (const button of $$("[data-auth-mode]")) button.setAttribute("aria-pressed", String(button.dataset.authMode === mode));
  showError($("#auth-error"), "");
}
for (const button of $$("[data-auth-mode]")) button.addEventListener("click", () => setAuthMode(button.dataset.authMode));

function start() {
  if (state.user) {
    location.hash = "app";
    showApp();
  } else {
    openDialog(authDialog);
  }
}
for (const button of $$("[data-start], #header-action")) button.addEventListener("click", start);
function setUser(user) {
  state.user = user;
  $("#header-action").textContent = user ? "Open THINK ↗" : "Start thinking ↗";
  if (!user) return;
  $("#account-email").textContent = user.email;
  $("#account-avatar").textContent = user.email.slice(0, 1).toUpperCase();
  $("#settings-email").textContent = user.email;
  $("#settings-plan").textContent = user.analyticsEnabled ? "THINK Analytics enabled" : "Free plan";
}
$("#auth-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = $("#auth-submit");
  button.disabled = true;
  showError($("#auth-error"), "");
  try {
    const result = await api("/api/auth/" + state.authMode, { method: "POST", body: { email: $("#auth-email").value.trim(), password: $("#auth-password").value } });
    const data = result.user ? result : await api("/api/me");
    setUser(data.user);
    $("#auth-password").value = "";
    closeDialog(authDialog);
    location.hash = "app";
    showApp();
  } catch (error) { showError($("#auth-error"), error); }
  finally { button.disabled = false; }
});

function setSidebar(open) {
  appView.classList.toggle("sidebar-open", open);
  $("#sidebar-toggle").setAttribute("aria-expanded", String(open));
}
$("#sidebar-toggle").addEventListener("click", () => setSidebar(!appView.classList.contains("sidebar-open")));
$(".app-main").addEventListener("click", event => { if (event.target === $(".app-main") && appView.classList.contains("sidebar-open")) setSidebar(false); });
function showLanding() {
  $("#landing").hidden = false;
  appView.hidden = true;
  document.body.classList.remove("app-mode");
  document.title = "THINK — Think beyond the answer.";
  setSidebar(false);
}
let appOpened = false;
async function showApp() {
  if (!state.user) { openDialog(authDialog); return; }
  $("#landing").hidden = true;
  appView.hidden = false;
  document.body.classList.add("app-mode");
  document.title = "THINK — Your learning workspace";
  if (!appOpened) {
    appOpened = true;
    selectTab("mentor");
    refreshModelStatus();
    await refreshSessions().catch(handleAppError);
    if (state.sessions.length && !state.sessionId) await openSession(state.sessions[0].id).catch(handleAppError);
  }
}
window.addEventListener("hashchange", () => {
  if (location.hash === "#app") { if (state.user) showApp(); else openDialog(authDialog); }
  else showLanding();
});
function handleAppError(error) {
  if (error.status === 401) {
    resetClient();
    location.hash = "";
    setAuthMode("login");
    openDialog(authDialog);
    showError($("#auth-error"), error);
  } else toast(error.message || String(error));
}
function resetClient() {
  state.generation++;
  setBusy(false);
  state.sessions = [];
  state.sessionId = null;
  state.messages = [];
  state.mode = "Learning first";
  setUser(null);
  appOpened = false;
  renderSessions();
  renderMessages();
  showToken("");
  showLanding();
}
$("#logout").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
    resetClient();
    location.hash = "";
  } catch (error) { handleAppError(error); }
});

function selectTab(tab) {
  state.tab = tab;
  for (const button of $$("[data-tab]")) {
    if (button.dataset.tab === tab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  for (const panel of $$(".app-panel")) panel.hidden = panel.id !== "tab-" + tab;
  setSidebar(false);
  if (tab === "analytics") loadAnalytics();
}
for (const button of $$("[data-tab]")) button.addEventListener("click", () => selectTab(button.dataset.tab));

async function refreshSessions() {
  const data = await api("/api/sessions");
  if (!state.user) return;
  state.sessions = data.sessions || [];
  renderSessions();
}
function renderSessions() {
  const container = $("#session-list");
  container.replaceChildren();
  if (!state.sessions.length) {
    const empty = element("p", "quiet", "No sessions yet");
    empty.style.cssText = "font-size:.76rem;padding:.5rem .7rem";
    container.append(empty);
  }
  for (const session of state.sessions) {
    const button = element("button", "session-button", session.title || "Untitled session");
    button.title = session.title || "Untitled session";
    button.setAttribute("aria-current", String(session.id === state.sessionId));
    button.disabled = state.busy;
    button.addEventListener("click", () => openSession(session.id).catch(handleAppError));
    container.append(button);
  }
}
async function openSession(id) {
  if (state.busy) return;
  const currentGeneration = ++state.generation;
  selectTab("mentor");
  const data = await api("/api/sessions/" + encodeURIComponent(id));
  if (currentGeneration !== state.generation || !state.user) return;
  state.sessionId = data.session.id;
  state.messages = data.messages || [];
  state.mode = "Learning first";
  $("#session-title").textContent = data.session.title || "Learning session";
  $("#mode-display").textContent = state.mode;
  renderMessages();
  renderSessions();
  setSidebar(false);
}
async function createSession(title) {
  const result = await api("/api/sessions", { method: "POST", body: { title } });
  if (!state.user) throw new Error("Please sign in again.");
  state.sessionId = result.session.id;
  state.messages = [];
  state.mode = "Learning first";
  $("#session-title").textContent = result.session.title || title;
  $("#mode-display").textContent = state.mode;
  await refreshSessions();
  return result.session;
}
$("#new-session").addEventListener("click", async () => {
  if (state.busy) return;
  ++state.generation;
  state.sessionId = null;
  state.messages = [];
  state.mode = "Learning first";
  $("#session-title").textContent = "A little more curious.";
  $("#mode-display").textContent = state.mode;
  selectTab("mentor");
  renderMessages();
  renderSessions();
  $("#chat-input").focus();
});
const welcomeTemplate = $("#chat-messages .welcome").cloneNode(true);

function appendRichText(container, content) {
  // Only text nodes are inserted; fenced code is handled without parsing trusted HTML.
  const parts = String(content ?? "").split(/(```[^\n]*\n[\s\S]*?```)/g);
  for (const part of parts) {
    if (!part) continue;
    const match = /^```([^\n]*)\n([\s\S]*?)```$/.exec(part);
    if (!match) { container.append(element("p", "", part)); continue; }
    const wrapper = element("div", "code-container");
    const header = element("div", "code-header");
    header.append(element("span", "", match[1].trim().slice(0, 36) || "Code"));
    const copy = element("button", "text-button", "Copy");
    copy.type = "button";
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(match[2]); copy.textContent = "Copied"; }
      catch { toast("Clipboard unavailable. Select the code and copy it."); }
      setTimeout(() => { copy.textContent = "Copy"; }, 1600);
    });
    header.append(copy);
    const pre = element("pre");
    pre.append(element("code", "", match[2]));
    wrapper.append(header, pre);
    container.append(wrapper);
  }
}
function makeMessage(message) {
  const isUser = message.role === "user";
  const row = element("div", "message " + (isUser ? "user" : "assistant"));
  row.setAttribute("aria-label", isUser ? "You" : "THINK");
  if (!isUser) row.append(element("span", "message-symbol", "✳"));
  const body = element("div", "message-body");
  appendRichText(body, message.content ?? message.text ?? "");
  row.append(body);
  return row;
}
function renderMessages() {
  const container = $("#chat-messages");
  container.replaceChildren();
  if (!state.messages.length && !state.busy) {
    const welcome = welcomeTemplate.cloneNode(true);
    container.append(welcome);
    for (const prompt of $$("[data-prompt]", welcome)) prompt.addEventListener("click", () => {
      $("#chat-input").value = prompt.dataset.prompt;
      $("#chat-input").focus();
    });
  } else {
    for (const message of state.messages) {
      if (message.role === "user" || message.role === "assistant") container.append(makeMessage(message));
    }
    if (state.busy) {
      const loading = element("div", "message assistant loading-message");
      loading.append(element("span", "message-symbol", "✳"), element("div", "message-body dots", "Thinking"));
      container.append(loading);
    }
  }
  requestAnimationFrame(() => { const scroll = $("#chat-scroll"); scroll.scrollTop = scroll.scrollHeight; });
}
function setBusy(busy) {
  state.busy = busy;
  $("#send-message").disabled = busy;
  $("#new-session").disabled = busy;
  $("#record-attempt").disabled = busy;
  for (const button of $$("[data-chat-action]")) button.disabled = busy;
  renderSessions();
}
async function sendMessage(action) {
  if (state.busy || !state.user) return;
  const input = $("#chat-input");
  let text = input.value.trim();
  if (action === "ask" && !text) { input.focus(); return; }
  if (!text && !state.sessionId) { toast("Ask a programming question first."); input.focus(); return; }
  if (!text && action !== "ask") text = action === "hint" ? "Please give me another hint." : "Please reveal the complete solution.";
  const currentGeneration = ++state.generation;
  setBusy(true);
  const previous = [...state.messages];
  state.messages.push({ role: "user", content: text });
  input.value = "";
  renderMessages();
  try {
    let session = state.sessionId;
    if (!session) {
      const title = text.replace(/\s+/g, " ").slice(0, 90);
      const created = await createSession(title);
      if (currentGeneration !== state.generation) return;
      session = created.id;
      state.messages = [{ role: "user", content: text }];
      renderMessages();
    }
    const data = await api("/api/sessions/" + encodeURIComponent(session) + "/messages", { method: "POST", body: { text, action } });
    if (currentGeneration !== state.generation || !state.user) return;
    if (data.message) state.messages.push(data.message);
    state.mode = data.mode === "solution" || action === "solution" ? "Solution requested" : data.mode === "hint" || action === "hint" ? "Guided hint" : "Learning first";
    $("#mode-display").textContent = state.mode;
    // Refresh authoritative persistence, but don't discard a received answer if a subsequent read fails.
    try {
      const detail = await api("/api/sessions/" + encodeURIComponent(session));
      if (currentGeneration === state.generation && Array.isArray(detail.messages)) state.messages = detail.messages;
      await refreshSessions();
    } catch (error) { if (error.status === 401) handleAppError(error); }
  } catch (error) {
    if (currentGeneration !== state.generation) return;
    state.messages = previous;
    input.value = text;
    // Server may have persisted an unanswered user message, so refresh if possible.
    if (state.sessionId) {
      try {
        const detail = await api("/api/sessions/" + encodeURIComponent(state.sessionId));
        if (currentGeneration === state.generation && Array.isArray(detail.messages)) state.messages = detail.messages;
      } catch { /* keep local previous messages */ }
    }
    handleAppError(error);
  } finally {
    if (currentGeneration === state.generation) {
      setBusy(false);
      renderMessages();
    }
  }
}
$("#chat-form").addEventListener("submit", event => { event.preventDefault(); sendMessage("ask"); });
$("#chat-input").addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); sendMessage("ask"); }
});
for (const button of $$("[data-chat-action]")) button.addEventListener("click", () => sendMessage(button.dataset.chatAction));

$("#record-attempt").addEventListener("click", () => {
  if (!state.sessionId) { toast("Start a learning session before recording an attempt."); return; }
  $("#attempt-form").reset();
  showError($("#attempt-error"), "");
  openDialog($("#attempt-dialog"));
});
$("#attempt-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  showError($("#attempt-error"), "");
  try {
    const chosen = $('input[name="attempt-correct"]:checked');
    await api("/api/sessions/" + encodeURIComponent(state.sessionId) + "/attempt", {
      method: "POST", body: { topic: $("#attempt-topic").value.trim(), correct: chosen.value === "yes" }
    });
    closeDialog($("#attempt-dialog"));
    toast("Attempt recorded.");
  } catch (error) { showError($("#attempt-error"), error); }
  finally { button.disabled = false; }
});

const BASIC_STATS = [
  ["sessions","Learning sessions"],["questions","Mentor interactions"],["attempts","Recorded attempts"],
  ["independentSolves","Independent solves"],["assistedSolves","Assisted solves"],["hints","Hints requested"],["solutions","Solutions requested"]
];
function toDisplay(value) { return value === null || value === undefined ? "—" : typeof value === "number" ? value.toLocaleString() : String(value); }
function detailTable(title, data) {
  const wrap = element("div");
  wrap.append(element("h3", "", title));
  if (!data || !Object.keys(data).length) { wrap.append(element("p", "", "Not enough recorded activity yet.")); return wrap; }
  let rows;
  if (Array.isArray(data)) rows = data.filter(row => row && typeof row === "object");
  else rows = Object.entries(data).map(([key, val]) => typeof val === "object" && val !== null ? ({ label:key,...val }) : ({ label:key,value:val }));
  if (!rows.length) return wrap;
  const keys = [...new Set(rows.flatMap(row => Object.keys(row)))].filter(k => rows.some(row => typeof row[k] !== "object")).slice(0, 8);
  const table=element("table","detail-table");
  const head=element("thead"), header=element("tr");
  for (const key of keys) header.append(element("th","",key.replace(/([a-z])([A-Z])/g,"$1 $2").replaceAll("_"," ")));
  head.append(header);table.append(head);
  const body=element("tbody");
  for (const row of rows.slice(0, 100)) {
    const tr=element("tr");
    for (const key of keys) tr.append(element("td","",toDisplay(row[key])));
    body.append(tr);
  }
  table.append(body);wrap.append(table);return wrap;
}
async function loadAnalytics() {
  const button = $("#refresh-analytics");
  button.disabled = true;
  showError($("#analytics-error"), "");
  try {
    const {basic,premium} = await api("/api/analytics");
    const container = $("#basic-stats");
    container.replaceChildren();
    for (const [key,label] of BASIC_STATS) {
      const stat = element("div","stat");
      stat.append(element("span","stat-label",label),element("strong","stat-value",toDisplay(basic?.[key])));
      container.append(stat);
    }
    const premiumContent = $("#premium-content");
    premiumContent.replaceChildren(element("h2","","THINK Analytics"));
    if (!premium) {
      premiumContent.append(element("p","","Detailed learning insights are part of the optional premium analytics plan. Your free mentor and basic history are still available."));
      premiumContent.append(element("p","rose","Premium access is not enabled on your account."));
    } else {
      const rate = premium.independentRate;
      premiumContent.append(element("p","","Independent problem-solving rate"));
      premiumContent.append(element("strong","detail-number",typeof rate === "number" ? Math.round(rate) + "%" : "Not enough attempts"));
      premiumContent.append(element("p","",premium.activeMinutes == null ? "Active learning time is not available." : "Active learning estimate: " + toDisplay(premium.activeMinutes) + " min"));
      premiumContent.append(detailTable("Topics",premium.byTopic), detailTable("Weekly activity",premium.weekly));
      if (premium.measurement) premiumContent.append(element("p","fine-print",premium.measurement));
    }
  } catch (error) {
    if (error.status === 401) handleAppError(error);
    else showError($("#analytics-error"), error);
  }
  finally { button.disabled = false; }
}
$("#refresh-analytics").addEventListener("click", loadAnalytics);
async function refreshModelStatus() {
  const status = $("#model-status");
  try {
    const info = await api("/api/health");
    status.textContent = info.modelConfigured === false ? "The mentor model is not configured on this server yet. You can still view sessions and record attempts." : "";
  } catch { status.textContent = "Could not check the mentor service. Try refreshing."; }
  status.hidden = !status.textContent;
}
function showToken(token) {
  $("#token-value").textContent = token || "";
  $("#token-result").hidden = !token;
}
$("#create-token").addEventListener("click", async event => {
  const button=event.currentTarget;
  button.disabled=true;
  try { const data = await api("/api/tokens",{method:"POST"}); showToken(data.token); toast("Token created."); }
  catch(error) { handleAppError(error); }
  finally{button.disabled=false;}
});
$("#copy-token").addEventListener("click",async()=> {
  try { await navigator.clipboard.writeText($("#token-value").textContent); toast("Token copied."); } catch { toast("Select and copy the token manually."); }
});
$("#hide-token").addEventListener("click",()=>showToken(""));
$("#revoke-tokens").addEventListener("click",async event=>{
  if (!window.confirm("Revoke all your personal API tokens? Connected clients will need a new token.")) return;
  event.currentTarget.disabled=true;
  const button=event.currentTarget;
  try { await api("/api/tokens",{method:"DELETE"}); showToken(""); toast("All tokens revoked."); }
  catch(error) { handleAppError(error); }
  finally{button.disabled=false;}
});
$("#export-data").addEventListener("click",async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try {
    const data = await api("/api/export");
    const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const link = element("a");
    link.href=url;link.download="think-learning-data.json";document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  } catch(error) { handleAppError(error); } finally{button.disabled=false;}
});
$("#delete-account").addEventListener("click",()=>{
  $("#delete-form").reset();showError($("#delete-error"),"");openDialog($("#delete-dialog"));
});
$("#delete-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=event.submitter;button.disabled=true;showError($("#delete-error"),"");
  try {
    await api("/api/me",{method:"DELETE",body:{password:$("#delete-password").value}});
    $("#delete-form").reset();closeDialog($("#delete-dialog"));resetClient();location.hash="";
  } catch(error) {showError($("#delete-error"),error);} finally{button.disabled=false;}
});
// Public teaching demonstration; no server/model request or account data.
const demoValues = [2,7,11,15];
let selectedNumbers=[], hintCount=0, demoResolved=false;
for (const [index,value] of demoValues.entries()) {
  const button=element("button","number-button",value);button.type="button";button.setAttribute("aria-pressed","false");button.dataset.index=String(index);
  button.addEventListener("click",()=>{
    if (demoResolved) return;
    if (selectedNumbers.includes(index)) selectedNumbers=selectedNumbers.filter(x=>x!==index);
    else if (selectedNumbers.length<2) selectedNumbers.push(index);
    else selectedNumbers=[selectedNumbers[1],index];
    updateDemo();
  });
  $("#demo-numbers").append(button);
}
function updateDemo() {
  for (const button of $$(".number-button")) {
    const idx=Number(button.dataset.index);button.setAttribute("aria-pressed",String(selectedNumbers.includes(idx)));
    button.dataset.correct=String(demoResolved&&idx<2);
  }
  const status=$("#demo-status"),thought=$("#demo-thought");
  if (selectedNumbers.length===2) {
    const sum=selectedNumbers.reduce((n,index)=>n+demoValues[index],0);
    if (sum===9) {
      demoResolved=true;status.textContent="Exactly. 2 + 7 = 9.";
      thought.textContent=hintCount?"You've connected the pieces. Try the same reasoning with a different target next.":"You found the pair! Now, how could you find it in a much larger array?";
      for (const b of $$(".number-button")) b.dataset.correct=String(Number(b.dataset.index)<2);
    } else {status.textContent="Those add to "+sum+". Try a different pair.";thought.textContent="What number would you need if you started with 2?";}
  } else status.textContent=selectedNumbers.length ? "Choose one more number." : "Select two numbers to try.";
  $("#demo-progress-bar").style.width=demoResolved?"100%":(15+selectedNumbers.length*20+hintCount*9)+"%";
  $("#demo-hint").disabled=demoResolved;
  $("#demo-answer").disabled=demoResolved;
}
$("#demo-hint").addEventListener("click",()=>{
  hintCount=Math.min(hintCount+1,3);
  $("#demo-thought").textContent=["","A complement equals the target minus your chosen number.","Calculate 9 − 2. Is that result in the array?","The complement of 2 is 7. Select both to finish."][hintCount];
  $("#demo-progress-bar").style.width=(15+selectedNumbers.length*20+hintCount*9)+"%";
});
$("#demo-answer").addEventListener("click",()=>{
  demoResolved=true;selectedNumbers=[0,1];updateDemo();
  $("#demo-thought").textContent="The pair is 2 and 7. A hash map makes it possible to look up each number's complement efficiently.";
});
$("#demo-reset").addEventListener("click",()=>{
  selectedNumbers=[];hintCount=0;demoResolved=false;$("#demo-thought").textContent="What number would you need if you started with 2?";updateDemo();
});
updateDemo();

// Original generative artwork: a moving thought-knot with dozens of delicate individual filaments.
function setupArt() {
  const canvas=$("#thought-canvas"), hero=$(".hero");
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  let w=0,h=0,dpr=1,active=true,frameId=0,px=0,py=0,tx=0,ty=0,last=0;
  let gradient;
  function resize() {
    const bounds=canvas.getBoundingClientRect();
    w=bounds.width;h=bounds.height;if(w<2||h<2)return;
    dpr=Math.min(devicePixelRatio||1,1.6);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
    gradient=ctx.createLinearGradient(w*.15,h*.2,w*.83,h*.77);
    gradient.addColorStop(0,"#3f1023");gradient.addColorStop(.22,"#a92e4f");gradient.addColorStop(.47,"#f43f5e");
    gradient.addColorStop(.65,"#ffcbd3");gradient.addColorStop(.83,"#c84266");gradient.addColorStop(1,"#681b35");
    if(motion.matches||!frameId) draw(0);
  }
  function center(u,t) {
    const bulge=1.06+.32*Math.cos(3*u+t*.38);
    return [bulge*Math.cos(2*u),bulge*Math.sin(2*u)*.9,.52*Math.sin(3*u+t*.38)];
  }
  function normal(v){const norm=Math.hypot(...v)||1;return v.map(n=>n/norm);}
  function draw(now) {
    if(!w||!h)return;
    ctx.clearRect(0,0,w,h);
    px+=(tx-px)*.05;py+=(ty-py)*.05;
    const t=motion.matches?0:now*.00026,scroll=motion.matches?0:Math.min(1,Math.max(0,window.scrollY/(hero.clientHeight||1)));
    const cx=w*(w<500?.53:.55),cy=h*(w<500?.5:.49);
    const scale=Math.min(w*.29,h*.31)*(1+scroll*.13);
    const rx=.66+px*.18+Math.sin(t*.65)*.08,ry=-.42+py*.17+Math.sin(t)*.14,rz=-.62+scroll*.5+Math.sin(t*.7)*.11;
    const ax=Math.cos(rx),bx=Math.sin(rx),ay=Math.cos(ry),by=Math.sin(ry),az=Math.cos(rz),bz=Math.sin(rz);
    function project(x,y,z){
      const y1=y*ax-z*bx,z1=y*bx+z*ax;
      const x2=x*ay+z1*by,z2=-x*by+z1*ay;
      const x3=x2*az-y1*bz,y3=x2*bz+y1*az;
      const p=3.8/(3.8-z2);
      return [cx+x3*scale*p,cy+y3*scale*p,z2];
    }
    const segments=w<600?125:168,strands=w<600?45:73;
    const geometry=[];
    for(let i=0;i<=segments;i++){
      const u=i/segments*Math.PI*2,c=center(u,t),next=center(u+.001,t);
      const tangent=normal(next.map((n,j)=>n-c[j]));
      const n=normal([tangent[1],-tangent[0],0]);
      const b=[tangent[1]*n[2]-tangent[2]*n[1],tangent[2]*n[0]-tangent[0]*n[2],tangent[0]*n[1]-tangent[1]*n[0]];
      geometry.push({u,c,n,b});
    }
    ctx.globalCompositeOperation="screen";
    // Restrained field of small sparks adds depth without distracting from the sculpture.
    for(let i=0;i<46;i++){
      const a=i*2.3999632297,tiny=(i%7)/7;
      const rad=1.55+tiny*.62;
      const p=project(Math.cos(a+t*.045)*rad,Math.sin(a+t*.045)*rad*.85,Math.sin(i*2.5)*.7);
      ctx.globalAlpha=.10+.22*(i%3===0);ctx.fillStyle=i%6===0?"#ffe4e6":"#f43f5e";
      ctx.beginPath();ctx.arc(p[0],p[1],i%11===0?1.9:.7,0,Math.PI*2);ctx.fill();
    }
    // Each filament has its own twist, giving the form a sculptural, rather than spherical surface.
    ctx.lineCap="round";ctx.lineJoin="round";
    for(let s=0;s<strands;s++){
      const angle=s/strands*Math.PI*2;
      ctx.beginPath();
      for(const [i,g] of geometry.entries()){
        const spin=angle+g.u*.64+Math.sin(2*g.u+t)*.4;
        const radius=.08+.24*(.5+.5*Math.cos(g.u*2+t*.3))+.14*Math.sin(angle*.5)**2;
        const nr=radius*Math.cos(spin),br=radius*Math.sin(spin)*.78;
        const p=project(g.c[0]+g.n[0]*nr+g.b[0]*br,g.c[1]+g.n[1]*nr+g.b[1]*br,g.c[2]+g.n[2]*nr+g.b[2]*br);
        if(i===0)ctx.moveTo(p[0],p[1]);else ctx.lineTo(p[0],p[1]);
      }
      const shimmer=.5+.5*Math.cos(angle+t*.68);
      ctx.strokeStyle=gradient||"#f43f5e";
      ctx.globalAlpha=.10+shimmer*.29+(s%13===0?.18:0);
      ctx.lineWidth=s%13===0?1.5:.8+shimmer*.32;
      ctx.stroke();
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
  }
  function animate(now){
    frameId=0;if(!active||motion.matches||document.hidden||document.body.classList.contains("app-mode"))return;
    if(now-last>32){draw(now);last=now;}
    frameId=requestAnimationFrame(animate);
  }
  function schedule(){if(!frameId&&active&&!motion.matches&&!document.hidden&&!document.body.classList.contains("app-mode"))frameId=requestAnimationFrame(animate);}
  function stop(){cancelAnimationFrame(frameId);frameId=0;}
  hero.addEventListener("pointermove",event=>{const r=hero.getBoundingClientRect();tx=(event.clientX-r.left)/r.width-.5;ty=(event.clientY-r.top)/r.height-.5;});
  hero.addEventListener("pointerleave",()=>{tx=ty=0;});
  new ResizeObserver(()=>{resize();schedule();}).observe(canvas);
  motion.addEventListener("change",()=>{stop();draw(0);schedule();});
  new IntersectionObserver(entries=>{active=entries[0].isIntersecting;if(active)schedule();else stop();},{threshold:.01}).observe(hero);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();else schedule();});
  window.addEventListener("hashchange",()=>setTimeout(schedule,0));
  resize();schedule();
}
setupArt();
if (!matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
  document.documentElement.classList.add("motion");
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){entry.target.classList.add("visible");observer.unobserve(entry.target);}
  },{threshold:.12});
  for(const item of $$(".reveal")) observer.observe(item);
}
(async function init() {
  if (location.pathname === "/app" && !location.hash) history.replaceState(null,"","/app#app");
  renderMessages();
  try {
    const result = await api("/api/me");
    setUser(result.user);
    if (location.hash === "#app") showApp();
  } catch (error) {
    if (location.hash === "#app") {
      setAuthMode("login");
      openDialog(authDialog);
      if (error.status !== 401) showError($("#auth-error"), error);
    }
  }
})();
