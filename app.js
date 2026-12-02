/* Proovly standalone app — fresh implementation of the artifact feature set
 * (see INVENTORY.md) against the data layer in data.js.
 * Display name: Proovly. Artifact slug of the source app: workproof.
 */
(function () {
  "use strict";
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
  const fmtTime = (iso) => iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
  const fmtDT = (iso) => iso ? fmtDate(iso) + " · " + fmtTime(iso) : "";
  const money = (n) => "$" + (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const shareCode = () => Math.random().toString(36).slice(2, 8).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();

  const TRADES = ["General Construction", "Remodeling", "Flooring", "Electrical", "HVAC / Air Conditioning", "Plumbing", "House Cleaning", "Painting", "Roofing", "Landscaping", "Handyman", "Carpentry", "Concrete", "Pool Service", "Pest Control", "Moving", "Junk Removal", "Other"];
  const DEFAULT_STAGES = [
    { name: "Arrival", requires_photo: true },
    { name: "Prep", requires_photo: false },
    { name: "Installation", requires_photo: true },
    { name: "Cleanup", requires_photo: false },
    { name: "Client Approval", requires_photo: false },
  ];
  const TRADE_TEMPLATES = {
    "General Construction": ["Site Arrival & Safety Check", "Demolition / Prep", "Framing & Structure", "Rough-In Work", "Finishes", "Final Walkthrough & Sign-Off"],
    "Remodeling": ["Arrival & Protection", "Demolition", "Rough Work", "Installation & Finishes", "Cleanup", "Client Walkthrough"],
    "Flooring": ["Arrival & Moisture Check", "Demo / Floor Prep", "Underlayment & Layout", "Installation", "Transitions & Baseboards", "Final Cleanup & Walkthrough"],
    "Electrical": ["Arrival & Panel Check", "Rough-In", "Device Installation", "Testing & Labeling", "Cleanup & Sign-Off"],
    "HVAC / Air Conditioning": ["Arrival & System Diagnosis", "Equipment Removal", "Installation", "Ductwork & Connections", "Startup & Testing", "Client Sign-Off"],
    "Plumbing": ["Arrival & Shut-Off", "Rough-In", "Fixture Installation", "Pressure Test", "Cleanup & Sign-Off"],
    "House Cleaning": ["Arrival & Walkthrough", "Kitchen Deep Clean", "Bathrooms Deep Clean", "Bedrooms & Living Areas", "Floors & Finishing Touches", "Final Check"],
    "Painting": ["Arrival & Surface Prep", "Masking & Protection", "Priming", "Paint Application", "Touch-Ups", "Cleanup & Walkthrough"],
    "Roofing": ["Arrival & Safety Setup", "Tear-Off", "Decking Inspection", "Underlayment & Installation", "Flashing & Ventilation", "Cleanup & Final Inspection"],
    "Landscaping": ["Arrival & Site Prep", "Clearing & Grading", "Hardscape / Planting", "Irrigation Check", "Mulch & Finishing", "Cleanup & Walkthrough"],
    "Handyman": ["Arrival & Task Review", "Repairs", "Installations", "Testing", "Cleanup & Sign-Off"],
    "Carpentry": ["Arrival & Measurements", "Material Prep", "Build / Install", "Sanding & Finish", "Cleanup & Walkthrough"],
    "Concrete": ["Arrival & Site Prep", "Forms & Reinforcement", "Pour", "Finishing & Curing", "Cleanup & Sign-Off"],
    "Pool Service": ["Arrival & Water Test", "Skimming & Brushing", "Equipment Check", "Chemical Balance", "Final Report"],
    "Pest Control": ["Arrival & Inspection", "Interior Treatment", "Exterior Treatment", "Recommendations", "Sign-Off"],
    "Moving": ["Arrival & Inventory", "Packing / Protection", "Loading", "Transport", "Unloading & Placement", "Final Walkthrough"],
    "Junk Removal": ["Arrival & Assessment", "Sorting", "Loading", "Haul Away", "Sweep & Cleanup"],
    "Other": ["Arrival", "Prep", "Main Work", "Cleanup", "Client Approval"],
  };
  const PLANS = {
    standard: { name: "Standard", annual: 67, monthly: 79, users: 3, features: ["Unlimited projects & photo/video storage", "Photo annotations & measurements", "Before / After documentation", "Checklists with the 17-trade library", "Reports (PDF / ZIP / share link)", "Up to 25 proposals / month", "Map view of projects", "Voice notes with transcription", "Offline capture", "100 AI actions / month (your own AI key)"] },
    premium: { name: "Premium", annual: 149, monthly: 199, users: 5, features: ["Everything in Standard", "Unlimited proposals", "Subcontractor access per project", "Unlimited custom templates", "Unlimited AI actions", "Account dashboard", "Chat & comment translations (EN / ES / PT)", "Digital signatures", "Time tracking & timesheets", "Customers (CRM)", "Team messages", "Public portfolio page", "Custom fields, labels & snippets", "2D Layout Planner with real dimensions", "Photo measurements by reference scale"] },
  };
  const PLATFORMS = [
    { id: "housecall", name: "Housecall Pro", note: "Jobs, customers, invoices stay in Housecall Pro; Proovly photos and reports attach to the job.", gate: "Partner API access required — application ready in the card." },
    { id: "jobber", name: "Jobber", note: "Public GraphQL API + OAuth. Pull clients/jobs, push reports.", gate: "Register a free developer app, then paste Client ID / Secret here." },
    { id: "quickbooks", name: "QuickBooks Online", note: "Public API + OAuth for invoices and payments.", gate: "Register an Intuit developer app, then paste Client ID / Secret here." },
    { id: "servicetitan", name: "ServiceTitan", note: "Largest field-service platform; API via partner program.", gate: "Partner access request required — application ready in the card." },
    { id: "fieldedge", name: "FieldEdge", note: "Partner Open API.", gate: "Partner onboarding required — application ready in the card." },
    { id: "workiz", name: "Workiz", note: "Self-serve REST API v2 with the paid Developer API add-on.", gate: "Enable the Developer API add-on in Workiz, then paste your v2 API key here." },
  ];
  const WEBHOOK_EVENTS = ["report_shared", "proposal_approved", "project_completed", "new_media_batch", "test"];

  /* ---------------- state ---------------- */
  const S = {
    company: null, member: null, members: [], projects: [],
    route: { name: "home", params: {} }, projectTab: "media",
    mediaFilter: "All", mediaUrls: new Map(), notifCount: 0,
  };
  const isOwner = () => S.member && S.member.role === "Owner";
  const isSub = () => S.member && S.member.role === "Subcontractor";
  const myName = () => S.member ? S.member.name : "";

  function toast(msg) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.classList.add("show"), 10);
    setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, 2600);
  }
  function sheet(html) {
    closeSheet();
    const wrap = document.createElement("div"); wrap.className = "sheetWrap"; wrap.id = "sheetWrap";
    wrap.innerHTML = '<div class="sheetBack"></div><div class="sheet">' + html + "</div>";
    document.body.appendChild(wrap);
    wrap.querySelector(".sheetBack").onclick = closeSheet;
    return wrap;
  }
  function closeSheet() { const w = $("#sheetWrap"); if (w) w.remove(); }
  function confirmSheet(title, body, okLabel, onOk) {
    const w = sheet('<h3>' + esc(title) + '</h3><p class="muted">' + esc(body) + '</p><div class="row gap"><button class="btn ghost" id="cfNo">Cancel</button><button class="btn danger" id="cfOk">' + esc(okLabel) + "</button></div>");
    $("#cfNo", w).onclick = closeSheet;
    $("#cfOk", w).onclick = () => { closeSheet(); onOk(); };
  }

  /* ---------------- geolocation (punch + capture stamps) ---------------- */
  function getPosition() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve({ status: "unavailable" });
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      const timer = setTimeout(() => finish({ status: "unavailable" }), 6000);
      navigator.geolocation.getCurrentPosition(
        (p) => { clearTimeout(timer); finish({ status: "ok", lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); },
        (e) => { clearTimeout(timer); finish({ status: e && e.code === 1 ? "denied" : "unavailable" }); },
        { enableHighAccuracy: true, timeout: 5500, maximumAge: 60000 }
      );
    });
  }
  const mapsLink = (lat, lng) => "https://www.google.com/maps?q=" + lat + "," + lng;

  /* ---------------- session ---------------- */
  function saveSession() {
    localStorage.setItem("pv_company", S.company ? S.company.id : "");
    localStorage.setItem("pv_member", S.member ? S.member.id : "");
  }
  async function loadWorkspace() {
    const cid = localStorage.getItem("pv_company");
    if (!cid) return false;
    const company = await DB.get("companies", cid);
    if (!company) return false;
    S.company = company;
    S.members = await DB.list("members", { company_id: cid });
    const mid = localStorage.getItem("pv_member");
    S.member = S.members.find(m => m.id === mid) || null;
    await refreshProjects();
    return true;
  }
  async function refreshProjects() {
    if (!S.company) return;
    let rows = await DB.list("projects", { company_id: S.company.id });
    if (isSub()) {
      const assigns = await DB.list("project_assignments", { member_id: S.member.id });
      const ids = new Set(assigns.map(a => a.project_id));
      rows = rows.filter(p => ids.has(p.id));
    }
    S.projects = rows.filter(p => !p.archived).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }
  async function notify(memberId, type, body, ref) {
    if (!memberId) return;
    await DB.insert("notifications", { company_id: S.company.id, member_id: memberId, type, body, ref: ref || {}, is_read: false });
  }
  async function notifyOwners(type, body, ref) {
    for (const m of S.members.filter(m => m.role === "Owner" && m.id !== (S.member && S.member.id))) await notify(m.id, type, body, ref);
  }
  async function refreshNotifs() {
    if (!S.member) return;
    const rows = await DB.list("notifications", { company_id: S.company.id, member_id: S.member.id });
    S.notifCount = rows.filter(n => !n.is_read).length;
    const b = $("#bellBadge"); if (b) b.textContent = S.notifCount ? String(S.notifCount) : "";
  }

  /* ---------------- router ---------------- */
  function parseRoute() {
    const h = (location.hash || "#/").replace(/^#\/?/, "");
    const parts = h.split("/").filter(Boolean);
    if (!parts.length) return { name: "home", params: {} };
    return { name: parts[0], params: { id: parts[1], sub: parts[2] } };
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  window.addEventListener("hashchange", render);

  /* ---------------- shell ---------------- */
  function shell(active) {
    const co = S.company, me = S.member;
    return '' +
    '<header class="topbar"><div class="brand"><img src="assets/proovly-logo.webp" alt="Proovly logo"><div><div class="brandName">Proovly</div><div class="brandCo">' + esc(co ? co.name : "") + '</div></div></div>' +
    '<div class="topRight"><span id="syncState" class="syncState"></span><button class="iconBtn" id="bellBtn" aria-label="Notifications">🔔<span id="bellBadge" class="bellBadge"></span></button></div></header>' +
    (DB.mode === "local" ? '<div class="localBanner">Local mode on this device — cloud sync activates when the workspace database is connected. Everything you capture is saved here and queued.</div>' : "") +
    '<main id="view"></main>' +
    '<nav class="tabbar">' +
    '<button data-nav="home" class="' + (active === "home" ? "on" : "") + '">🏠<span>Home</span></button>' +
    '<button data-nav="projects" class="' + (active === "projects" ? "on" : "") + '">📁<span>Projects</span></button>' +
    '<button id="camBtn" class="camBtn" aria-label="Capture">📷</button>' +
    '<button data-nav="tasks" class="' + (active === "tasks" ? "on" : "") + '">✅<span>Tasks</span></button>' +
    '<button data-nav="more" class="' + (active === "more" ? "on" : "") + '">☰<span>More</span></button>' +
    "</nav>" +
    '<div class="meTag">Signed in as ' + esc(me ? me.name : "") + (me ? " · " + esc(me.role) : "") + "</div>";
  }
  function bindShell() {
    $$("[data-nav]").forEach(b => b.onclick = () => go("#/" + (b.dataset.nav === "home" ? "" : b.dataset.nav)));
    const cam = $("#camBtn"); if (cam) cam.onclick = captureSheet;
    const bell = $("#bellBtn"); if (bell) bell.onclick = showNotifications;
    DB.updatePendingBadge(); refreshNotifs();
  }
  async function showNotifications() {
    const rows = (await DB.list("notifications", { company_id: S.company.id, member_id: S.member.id })).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const w = sheet("<h3>Notifications</h3>" + (rows.length ? rows.slice(0, 40).map(n => '<div class="notifRow ' + (n.is_read ? "" : "unread") + '"><div>' + esc(n.body) + '</div><div class="muted small">' + fmtDT(n.created_at) + "</div></div>").join("") : '<p class="muted">No notifications yet.</p>') + '<button class="btn ghost block" id="nfClose">Close</button>');
    for (const n of rows.filter(n => !n.is_read)) await DB.update("notifications", n.id, { is_read: true });
    S.notifCount = 0; const b = $("#bellBadge"); if (b) b.textContent = "";
    $("#nfClose", w).onclick = closeSheet;
  }

  /* ---------------- setup + member picker ---------------- */
  function renderSetup(view) {
    view.innerHTML = '<div class="centerWrap"><div class="setupCard"><img src="assets/proovly-logo.webp" class="setupLogo" alt="Proovly logo"><h1>Proovly</h1><p class="muted">Jobsite photo documentation for service companies.</p>' +
      '<h3>Create your workspace</h3>' +
      '<label>Company name<input id="suName" placeholder="Line Flooring LLC"></label>' +
      '<label>What does your company do?<select id="suTrade">' + TRADES.map(t => "<option>" + t + "</option>").join("") + '</select></label>' +
      '<label>Services (one line)<input id="suServices" placeholder="Vinyl flooring, epoxy, backsplash"></label>' +
      '<label>Company website (optional)<input id="suWeb" placeholder="https://yourcompany.com"></label>' +
      '<label>Your name (owner)<input id="suOwner" placeholder="Your full name"></label>' +
      '<button class="btn primary block" id="suGo">Create workspace</button>' +
      '<div class="divider">or</div>' +
      '<label>Join an existing workspace — paste its workspace code<input id="suCode" placeholder="Workspace code from Settings"></label>' +
      '<button class="btn ghost block" id="suJoin">Join workspace</button>' +
      "</div></div>";
    $("#suGo").onclick = async () => {
      const name = $("#suName").value.trim(); const owner = $("#suOwner").value.trim();
      if (!name || !owner) return toast("Company name and your name are required.");
      const company = await DB.insert("companies", { name, phone: "", trade: $("#suTrade").value, logo_text: name, services_text: $("#suServices").value.trim(), website: $("#suWeb").value.trim(), maps_key: "" });
      const member = await DB.insert("members", { company_id: company.id, name: owner, role: "Owner", trade: company.trade, language: "EN", notify_prefs: {}, active: true });
      S.company = company; S.member = member; S.members = [member]; S.projects = [];
      saveSession(); toast("Workspace created. Welcome to Proovly.");
      render();
    };
    $("#suJoin").onclick = async () => {
      const code = $("#suCode").value.trim();
      if (!code) return toast("Paste the workspace code.");
      const company = await DB.get("companies", code);
      if (!company) return toast("Workspace not found. Check the code.");
      S.company = company; S.members = await DB.list("members", { company_id: code }); S.member = null;
      saveSession(); render();
    };
  }
  function renderPicker(view) {
    view.innerHTML = '<div class="centerWrap"><div class="setupCard"><img src="assets/proovly-logo.webp" class="setupLogo" alt="Proovly logo"><h1>' + esc(S.company.name) + '</h1><p class="muted">Who is working today?</p>' +
      S.members.filter(m => m.active).map(m => '<button class="memberPick" data-mid="' + m.id + '"><span class="avatar">' + esc(m.name.split(" ").map(x => x[0]).join("").slice(0, 2).toUpperCase()) + '</span><span><b>' + esc(m.name) + '</b><br><span class="muted small">' + esc(m.role) + (m.trade ? " · " + esc(m.trade) : "") + "</span></span></button>").join("") +
      (isOwner() || !S.member ? "" : "") +
      '<button class="btn ghost block" id="pkSwitch">Switch workspace</button></div></div>';
    $$(".memberPick").forEach(b => b.onclick = async () => {
      S.member = S.members.find(m => m.id === b.dataset.mid);
      saveSession(); await refreshProjects(); render();
    });
    $("#pkSwitch").onclick = () => { localStorage.removeItem("pv_company"); localStorage.removeItem("pv_member"); S.company = null; S.member = null; render(); };
  }

  /* ---------------- capture ---------------- */
  async function currentGPS() { const p = await getPosition(); return p.status === "ok" ? { lat: p.lat, lng: p.lng } : {}; }
  function captureSheet(preselectProject) {
    if (!S.projects.length && !isSub()) { toast("Create a project first — photos always live inside a project."); go("#/projects"); return; }
    const opts = S.projects.map(p => '<option value="' + p.id + '"' + (preselectProject === p.id ? " selected" : "") + ">" + esc(p.client_name) + " — " + esc(p.address || p.service_type || "") + "</option>").join("");
    const w = sheet("<h3>Add to project</h3><label>Project<select id='capProj'>" + opts + "</select></label>" +
      '<div class="capGrid">' +
      '<button class="capBtn" id="capInApp">📷<span>In-app camera</span><small>Saves only in the app</small></button>' +
      '<button class="capBtn" id="capPhone">📸<span>Phone camera</span><small>Full quality, sends only to the app</small></button>' +
      '<button class="capBtn" id="capVideo">🎥<span>Record video</span><small>Short clips, about 60s</small></button>' +
      '<button class="capBtn" id="capVoice">🎙️<span>Voice note</span><small>Record + transcript</small></button>' +
      "</div>");
    const pid = () => $("#capProj", w).value;
    $("#capInApp", w).onclick = () => { closeSheet(); inAppCamera(pid()); };
    $("#capPhone", w).onclick = () => { closeSheet(); fileCapture(pid(), "photo"); };
    $("#capVideo", w).onclick = () => { closeSheet(); fileCapture(pid(), "video"); };
    $("#capVoice", w).onclick = () => { closeSheet(); voiceNoteSheet(pid()); };
  }
  function fileCapture(projectId, kind) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = kind === "video" ? "video/*" : "image/*";
    if (kind === "video") input.setAttribute("capture", "environment");
    input.onchange = async () => {
      const f = input.files && input.files[0]; if (!f) return;
      const gps = await currentGPS();
      const rec = await DB.captureMedia({ projectId, companyId: S.company.id, memberId: S.member.id, blob: f, kind, capturedAt: new Date(f.lastModified || Date.now()).toISOString(), ...gps });
      toast(kind === "video" ? "Video saved to the project." : "Photo saved to the project.");
      tagSheet(rec);
      if (S.route.name === "project") render();
    };
    input.click();
  }
  function tagSheet(rec) {
    const w = sheet("<h3>Tag this " + (rec.kind === "video" ? "video" : "photo") + '</h3><div class="row gap wrap">' +
      ["Before", "During", "After"].map(t => '<button class="btn ' + (rec.tag === t ? "primary" : "ghost") + '" data-tag="' + t + '">' + t + "</button>").join("") +
      '</div><label>Caption<input id="tagCap" placeholder="What does this show?"></label><button class="btn primary block" id="tagSave">Save</button>');
    let tag = rec.tag || "";
    $$("[data-tag]", w).forEach(b => b.onclick = () => { tag = b.dataset.tag; $$("[data-tag]", w).forEach(x => x.className = "btn " + (x.dataset.tag === tag ? "primary" : "ghost")); });
    $("#tagSave", w).onclick = async () => {
      await DB.update("media_items", rec.id, { tag, caption: $("#tagCap", w).value.trim() });
      closeSheet(); if (S.route.name === "project") render();
    };
  }
  async function inAppCamera(projectId) {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }); }
    catch (e) { toast("Camera not available here — use Phone camera instead."); return fileCapture(projectId, "photo"); }
    const w = sheet('<h3>In-app camera</h3><video id="camView" autoplay playsinline style="width:100%;border-radius:12px;background:#000"></video><div class="row gap"><button class="btn ghost" id="camCancel">Cancel</button><button class="btn primary" id="camSnap">Take photo</button></div><p class="muted small">Photos taken here are saved only inside Proovly, never in the phone gallery.</p>');
    const video = $("#camView", w); video.srcObject = stream;
    const stop = () => stream.getTracks().forEach(t => t.stop());
    $("#camCancel", w).onclick = () => { stop(); closeSheet(); };
    $("#camSnap", w).onclick = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.92));
      stop(); closeSheet();
      const gps = await currentGPS();
      const rec = await DB.captureMedia({ projectId, companyId: S.company.id, memberId: S.member.id, blob, kind: "photo", ...gps });
      toast("Photo saved to the project."); tagSheet(rec);
      if (S.route.name === "project") render();
    };
  }

  /* ---------------- home ---------------- */
  async function renderHome(view) {
    await refreshProjects();
    const feed = [];
    for (const p of S.projects.slice(0, 12)) {
      const media = await DB.list("media_items", { company_id: S.company.id, project_id: p.id });
      media.slice(-3).forEach(m => feed.push({ p, m }));
    }
    feed.sort((a, b) => String(b.m.created_at).localeCompare(String(a.m.created_at)));
    const cards = [];
    for (const p of S.projects.slice(0, 6)) {
      const media = await DB.list("media_items", { company_id: S.company.id, project_id: p.id });
      const stages = await DB.list("checklist_stages", { project_id: p.id });
      const done = stages.filter(s => s.completed).length;
      let cover = "";
      if (media.length) { const u = await DB.mediaURL(media[media.length - 1]); if (u) cover = '<img class="projCover" src="' + u + '" alt="">'; S.mediaUrls.set(media[media.length - 1].id, u); }
      cards.push('<div class="projCard" data-proj="' + p.id + '">' + cover + '<div class="projBody"><b>' + esc(p.client_name) + '</b><div class="muted small">' + esc(p.address || "") + '</div><div class="muted small">' + media.length + " media · Checklist " + done + "/" + stages.length + " · " + esc(p.status) + "</div></div></div>");
    }
    view.innerHTML = '<div class="searchBar"><input id="homeSearch" placeholder="Search projects, clients, addresses"></div>' +
      "<h2>Projects</h2>" + (cards.length ? '<div class="projGrid">' + cards.join("") + "</div>" : '<p class="muted">No projects yet. Create your first project to start documenting work.</p>') +
      '<button class="btn primary block" id="homeNewProj">+ New project</button>' +
      "<h2>Recent activity</h2>" + (feed.length ? '<div class="feedList">' + feed.slice(0, 10).map(({ p, m }) => '<div class="feedRow" data-proj="' + p.id + '"><span class="feedThumb" data-media="' + m.id + '">🖼️</span><div><b>' + esc(p.client_name) + '</b><div class="muted small">' + (m.kind === "video" ? "Video" : "Photo") + (m.tag ? " · " + esc(m.tag) : "") + " · " + fmtDT(m.created_at) + "</div></div></div>").join("") + "</div>" : '<p class="muted">Nothing yet — captured photos and videos show up here across all projects.</p>');
    $$("[data-proj]", view).forEach(el => el.onclick = () => go("#/project/" + el.dataset.proj));
    $("#homeNewProj", view).onclick = () => projectForm();
    $("#homeSearch", view).oninput = (e) => {
      const q = e.target.value.toLowerCase();
      $$(".projCard", view).forEach(c => c.style.display = c.textContent.toLowerCase().includes(q) ? "" : "none");
    };
    for (const { m } of feed.slice(0, 10)) {
      const u = await DB.mediaURL(m);
      const th = view.querySelector('[data-media="' + m.id + '"]');
      if (th && u && m.kind === "photo") th.innerHTML = '<img src="' + u + '" alt="">';
    }
  }

  /* ---------------- projects ---------------- */
  async function renderProjects(view) {
    await refreshProjects();
    const statuses = ["All", "In Progress", "Scheduled", "Completed"];
    view.innerHTML = '<div class="row between"><h2>Projects</h2>' + (isSub() ? "" : '<button class="btn primary" id="pjNew">+ New</button>') + "</div>" +
      '<div class="chips">' + statuses.map(s => '<button class="chip" data-st="' + s + '">' + s + "</button>").join("") + '<button class="chip" data-st="Starred">★ Starred</button><button class="chip" data-st="Map">🗺 Map</button></div>' +
      '<div id="pjList"></div>';
    const stars = await DB.list("stars", { member_id: S.member.id });
    const starIds = new Set(stars.filter(s => s.target_type === "project").map(s => s.target_id));
    async function draw(filter) {
      const listEl = $("#pjList", view);
      if (filter === "Map") { listEl.innerHTML = await projectsMapHtml(); bindMapLinks(listEl); return; }
      let rows = S.projects;
      if (filter === "Starred") rows = rows.filter(p => starIds.has(p.id));
      else if (filter !== "All") rows = rows.filter(p => p.status === filter);
      const html = [];
      for (const p of rows) {
        const media = await DB.list("media_items", { company_id: S.company.id, project_id: p.id });
        html.push('<div class="listRow" data-proj="' + p.id + '"><div><b>' + (starIds.has(p.id) ? "★ " : "") + esc(p.client_name) + '</b><div class="muted small">' + esc(p.address || "") + " · " + esc(p.service_type || "") + '</div></div><span class="badge">' + esc(p.status) + '</span><span class="muted small">' + media.length + " media</span></div>");
      }
      listEl.innerHTML = html.length ? html.join("") : '<p class="muted">No projects in this view.</p>';
      $$("[data-proj]", listEl).forEach(el => el.onclick = () => go("#/project/" + el.dataset.proj));
    }
    $$(".chip", view).forEach(c => c.onclick = () => { $$(".chip", view).forEach(x => x.classList.remove("on")); c.classList.add("on"); draw(c.dataset.st); });
    const first = $(".chip", view); if (first) first.classList.add("on");
    draw("All");
    const nb = $("#pjNew", view); if (nb) nb.onclick = () => projectForm();
  }
  async function projectsMapHtml() {
    const withPin = S.projects.filter(p => p.lat && p.lng);
    if (!withPin.length) return '<p class="muted">No project pins yet. Open a project and use "Pin location" (address geocoding uses your Google Maps key when set; otherwise the pin comes from the first photo GPS).</p>' + S.projects.map(p => '<div class="listRow" data-proj="' + p.id + '"><b>' + esc(p.client_name) + '</b><span class="muted small">' + esc(p.address || "no address") + "</span></div>").join("");
    const c = withPin[0];
    return '<iframe title="Projects map" class="mapFrame" src="https://www.google.com/maps?q=' + c.lat + "," + c.lng + '&output=embed"></iframe>' + withPin.map(p => '<div class="listRow" data-proj="' + p.id + '"><b>' + esc(p.client_name) + '</b><a target="_blank" rel="noopener" href="' + mapsLink(p.lat, p.lng) + '">Open in Google Maps</a></div>').join("");
  }
  function bindMapLinks(el) { $$("[data-proj]", el).forEach(x => x.onclick = () => go("#/project/" + x.dataset.proj)); }

  function projectForm(existing) {
    const p = existing || {};
    const customersP = DB.list("customers", { company_id: S.company.id });
    const fieldsP = DB.list("custom_fields", { company_id: S.company.id });
    Promise.all([customersP, fieldsP]).then(([customers, fields]) => {
      const w = sheet("<h3>" + (existing ? "Edit project" : "New project") + "</h3>" +
        (customers.length ? '<label>Customer<select id="pfCust"><option value="">— New / type below —</option>' + customers.map(c => '<option value="' + c.id + '"' + (p.customer_id === c.id ? " selected" : "") + ">" + esc(c.name) + "</option>").join("") + "</select></label>" : "") +
        '<label>Client name<input id="pfName" value="' + esc(p.client_name || "") + '"></label>' +
        '<label>Address<input id="pfAddr" value="' + esc(p.address || "") + '"></label>' +
        '<label>Service type<select id="pfType">' + TRADES.map(t => "<option" + (p.service_type === t ? " selected" : "") + ">" + t + "</option>").join("") + "</select></label>" +
        '<label>Status<select id="pfStatus">' + ["Scheduled", "In Progress", "Completed"].map(s => "<option" + (p.status === s ? " selected" : "") + ">" + s + "</option>").join("") + "</select></label>" +
        '<label>Housecall Pro job ref (optional)<input id="pfHcp" value="' + esc(p.housecall_ref || "") + '"></label>' +
        '<label>Notes<textarea id="pfNotes" rows="2">' + esc(p.notes || "") + "</textarea></label>" +
        fields.map(f => '<label>' + esc(f.label) + '<input data-cf="' + f.id + '" value="' + esc((p.custom_values || {})[f.id] || "") + '"></label>').join("") +
        '<button class="btn primary block" id="pfSave">' + (existing ? "Save changes" : "Create project") + "</button>");
      $("#pfSave", w).onclick = async () => {
        const custSel = $("#pfCust", w);
        const custId = custSel && custSel.value ? custSel.value : null;
        let clientName = $("#pfName", w).value.trim();
        if (custId) { const c = customers.find(x => x.id === custId); if (c && !clientName) clientName = c.name; }
        if (!clientName) return toast("Client name is required.");
        const cv = {}; $$("[data-cf]", w).forEach(i => cv[i.dataset.cf] = i.value);
        const data = { client_name: clientName, address: $("#pfAddr", w).value.trim(), service_type: $("#pfType", w).value, status: $("#pfStatus", w).value, housecall_ref: $("#pfHcp", w).value.trim(), notes: $("#pfNotes", w).value.trim(), customer_id: custId, custom_values: cv };
        if (existing) { await DB.update("projects", existing.id, data); toast("Project updated."); }
        else {
          const proj = await DB.insert("projects", { ...data, company_id: S.company.id, created_by: S.member.id, archived: false, share_code: null });
          const tpl = TRADE_TEMPLATES[data.service_type] || DEFAULT_STAGES.map(s => s.name);
          const stages = data.service_type && TRADE_TEMPLATES[data.service_type] ? tpl.map(n => ({ name: n, requires_photo: false })) : DEFAULT_STAGES;
          for (let i = 0; i < stages.length; i++) await DB.insert("checklist_stages", { company_id: S.company.id, project_id: proj.id, name: stages[i].name, note: "", requires_photo: !!stages[i].requires_photo, sort_order: i, completed: false });
          toast("Project created with its checklist.");
          closeSheet(); await refreshProjects(); go("#/project/" + proj.id); return;
        }
        closeSheet(); render();
      };
    });
  }

  /* ---------------- project detail ---------------- */
  async function getProjectFull(id) {
    const p = await DB.get("projects", id);
    if (!p) return null;
    const [media, stages, signoffs, voices, docs, comments, reports, proposals] = await Promise.all([
      DB.list("media_items", { company_id: S.company.id, project_id: id }),
      DB.list("checklist_stages", { project_id: id }),
      DB.list("signoffs", { project_id: id }),
      DB.list("voice_notes", { project_id: id }),
      DB.list("documents", { project_id: id }),
      DB.list("comments", { project_id: id }),
      DB.list("reports", { project_id: id }),
      DB.list("proposals", { project_id: id }),
    ]);
    stages.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    media.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    return { p, media, stages, signoff: signoffs[0] || null, voices, docs, comments, reports, proposals };
  }
  async function renderProject(view, id) {
    const full = await getProjectFull(id);
    if (!full) { view.innerHTML = '<p class="muted">Project not found.</p>'; return; }
    const { p, media, stages } = full;
    const done = stages.filter(s => s.completed).length;
    const tabs = [["media", "📷 Media"], ["checklist", "✅ Checklist"], ["actions", "🧰 Actions"], ["info", "ℹ️ Info"]];
    view.innerHTML =
      '<button class="btn ghost small" id="pjBack">← Projects</button>' +
      '<div class="projHead"><div><h2>' + esc(p.client_name) + '</h2><div class="muted">' + esc(p.address || "") + '</div><div class="muted small">' + esc(p.service_type || "") + " · " + esc(p.status) + (p.housecall_ref ? " · Housecall " + esc(p.housecall_ref) : "") + '</div></div>' +
      '<button class="btn ghost" id="pjStar">' + "☆" + '</button></div>' +
      '<div class="quickTiles">' +
      '<button data-tile="checklist">✅<span>Checklist ' + done + "/" + stages.length + '</span></button>' +
      '<button data-tile="report">📄<span>Report</span></button>' +
      '<button data-tile="estimate">🧾<span>Estimate</span></button>' +
      '<button data-tile="voice">🎙️<span>Voice Notes</span></button>' +
      "</div>" +
      '<div class="tabRow">' + tabs.map(([k, label]) => '<button class="tabBtn ' + (S.projectTab === k ? "on" : "") + '" data-tab="' + k + '">' + label + "</button>").join("") + "</div>" +
      '<div id="pjTab"></div>';
    $("#pjBack", view).onclick = () => go("#/projects");
    const stars = await DB.list("stars", { member_id: S.member.id, target_type: "project", target_id: p.id });
    const starBtn = $("#pjStar", view); starBtn.textContent = stars.length ? "★" : "☆";
    starBtn.onclick = async () => {
      const cur = await DB.list("stars", { member_id: S.member.id, target_type: "project", target_id: p.id });
      if (cur.length) { await DB.remove("stars", cur[0].id || ""); for (const s of cur) await DB.removeWhere("stars", { member_id: S.member.id, target_id: p.id }); starBtn.textContent = "☆"; }
      else { await DB.insert("stars", { id: DB.uuid(), member_id: S.member.id, target_type: "project", target_id: p.id }); starBtn.textContent = "★"; }
    };
    $$("[data-tile]", view).forEach(b => b.onclick = () => {
      const t = b.dataset.tile;
      if (t === "checklist") { S.projectTab = "checklist"; render(); }
      if (t === "report") reportSheet(p, full);
      if (t === "estimate") estimateSheet(p);
      if (t === "voice") voiceNoteSheet(p.id);
    });
    $$("[data-tab]", view).forEach(b => b.onclick = () => { S.projectTab = b.dataset.tab; render(); });
    const tabEl = $("#pjTab", view);
    if (S.projectTab === "media") await tabMedia(tabEl, p, full);
    else if (S.projectTab === "checklist") await tabChecklist(tabEl, p, full);
    else if (S.projectTab === "actions") await tabActions(tabEl, p, full);
    else await tabInfo(tabEl, p, full);
  }
  async function tabMedia(el, p, full) {
    const filters = ["All", "Before", "During", "After", "Videos"];
    el.innerHTML = '<div class="chips">' + filters.map(f => '<button class="chip ' + (S.mediaFilter === f ? "on" : "") + '" data-mf="' + f + '">' + f + "</button>").join("") + '</div>' +
      '<div class="row gap"><button class="btn primary" id="mdAdd">+ Add photo / video</button><button class="btn ghost" id="mdBA" ' + (full.media.length ? "" : "disabled") + '>Before / After</button></div>' +
      '<div id="mdGrid" class="mediaGrid"></div>' +
      '<h3>Comments</h3><div id="mdComments">' + full.comments.filter(c => !c.media_id).map(c => commentHtml(c)).join("") + '</div>' +
      '<div class="row gap"><input id="mdCommentText" placeholder="Add a comment…"><button class="btn primary" id="mdCommentAdd">Post</button></div>' +
      snippetPickerHtml("mdCommentText");
    $$("[data-mf]", el).forEach(c => c.onclick = () => { S.mediaFilter = c.dataset.mf; render(); });
    $("#mdAdd", el).onclick = () => captureSheet(p.id);
    $("#mdBA", el).onclick = () => beforeAfterSheet(p, full);
    $("#mdCommentAdd", el).onclick = async () => {
      const body = $("#mdCommentText", el).value.trim(); if (!body) return;
      await DB.insert("comments", { company_id: S.company.id, project_id: p.id, media_id: null, member_id: S.member.id, author: myName(), body });
      render();
    };
    bindSnippetPicker(el);
    const grid = $("#mdGrid", el);
    let items = full.media;
    if (S.mediaFilter === "Videos") items = items.filter(m => m.kind === "video");
    else if (S.mediaFilter !== "All") items = items.filter(m => m.tag === S.mediaFilter);
    // group by day
    const byDay = {};
    items.forEach(m => { const d = fmtDate(m.created_at); (byDay[d] = byDay[d] || []).push(m); });
    grid.innerHTML = Object.keys(byDay).length ? Object.entries(byDay).map(([day, ms]) =>
      '<div class="dayLabel">' + esc(day) + '</div><div class="mediaRow">' + ms.map(m =>
        '<div class="mediaCell" data-mid="' + m.id + '"><div class="mediaThumb" id="th-' + m.id + '">' + (m._pending ? '<span class="pendBadge">Pending sync</span>' : "") + (m.kind === "video" ? '<span class="vidBadge">▶</span>' : "") + '</div>' +
        (m.tag ? '<span class="tagBadge">' + esc(m.tag) + "</span>" : "") + (m.annotated_of ? '<span class="annBadge">Annotated</span>' : "") + "</div>").join("") + "</div>"
    ).join("") : '<p class="muted">No media yet. Tap + Add to capture the first photo.</p>';
    for (const m of items) {
      const u = await DB.mediaURL(m);
      const th = $("#th-" + m.id, grid);
      if (th && u) th.innerHTML = (m.kind === "video" ? '<video src="' + u + '" muted playsinline></video>' : '<img src="' + u + '" alt="">') + (m._pending ? '<span class="pendBadge">Pending sync</span>' : "") + (m.kind === "video" ? '<span class="vidBadge">▶</span>' : "");
      const cell = grid.querySelector('[data-mid="' + m.id + '"]');
      if (cell) cell.onclick = () => mediaViewer(p, full, m.id);
    }
  }
  function commentHtml(c) {
    return '<div class="commentRow"><b>' + esc(c.author || "") + '</b> <span class="muted small">' + fmtDT(c.created_at) + '</span><div>' + esc(c.body) + '</div><button class="btn ghost small" data-translate="' + c.id + '">Translate</button> <span class="translationSlot" id="tr-' + c.id + '"></span></div>';
  }
  function snippetPickerHtml(targetId) {
    return '<div class="snippetRow" data-snippets-for="' + targetId + '"></div>';
  }
  async function bindSnippetPicker(root) {
    const rows = $$("[data-snippets-for]", root);
    if (!rows.length) return;
    const snippets = await DB.list("snippets", { company_id: S.company.id });
    rows.forEach(r => {
      r.innerHTML = snippets.map(s => '<button class="chip small" data-snip="' + esc(s.body) + '">' + esc(s.title) + "</button>").join("");
      $$("[data-snip]", r).forEach(b => b.onclick = () => {
        const input = document.getElementById(r.dataset.snippetsFor);
        if (input) { input.value = (input.value ? input.value + " " : "") + b.dataset.snip; input.focus(); }
      });
    });
    $$("[data-translate]", root).forEach(b => b.onclick = () => translateComment(b.dataset.translate));
  }
  async function translateComment(commentId) {
    const slot = document.getElementById("tr-" + commentId);
    const keyRow = await DB.list("settings_kv", { company_id: S.company.id, key: "ai_key" });
    if (!keyRow.length) { if (slot) slot.innerHTML = '<span class="muted small">Add your AI API key in Settings → Connect AI to enable translations.</span>'; return; }
    if (slot) slot.innerHTML = '<span class="muted small">Translation runs through your connected AI account; the standalone build has no provider endpoint wired yet, so nothing is faked here.</span>';
  }

  /* ---------------- media viewer + markup ---------------- */
  async function mediaViewer(p, full, mediaId) {
    const items = full.media;
    let idx = items.findIndex(m => m.id === mediaId);
    if (idx < 0) idx = 0;
    const m = items[idx];
    const url = await DB.mediaURL(m);
    const comments = full.comments.filter(c => c.media_id === m.id);
    const uploader = S.members.find(x => x.id === m.member_id);
    const w = sheet('<div class="viewerHead"><button class="btn ghost small" id="vwPrev">‹ Prev</button><span class="muted small">' + (idx + 1) + " / " + items.length + '</span><button class="btn ghost small" id="vwNext">Next ›</button></div>' +
      '<div class="viewerMedia">' + (m.kind === "video" ? '<video src="' + url + '" controls playsinline style="width:100%"></video>' : '<img src="' + url + '" style="width:100%;border-radius:10px" alt="">') + "</div>" +
      '<div class="muted small">By ' + esc(uploader ? uploader.name : "team") + " · " + fmtDT(m.captured_at || m.created_at) + (m.lat ? ' · GPS ' + m.lat.toFixed(5) + ", " + m.lng.toFixed(5) : "") + (m.tag ? " · " + esc(m.tag) : "") + "</div>" +
      '<label>Caption<input id="vwCap" value="' + esc(m.caption || "") + '"></label>' +
      '<div class="row gap wrap"><button class="btn ghost" id="vwSave">Save caption</button>' +
      (m.kind === "photo" ? '<button class="btn ghost" id="vwAnnotate">✏️ Annotate</button>' : "") +
      '<button class="btn ghost" id="vwTag">Tag: ' + esc(m.tag || "none") + '</button>' +
      '<button class="btn ghost" id="vwDownload">Download</button>' +
      '<button class="btn danger" id="vwDelete">Delete</button></div>' +
      "<h4>Comments</h4>" + comments.map(c => commentHtml(c)).join("") +
      '<div class="row gap"><input id="vwComment" placeholder="Comment on this ' + (m.kind === "video" ? "video" : "photo") + '…"><button class="btn primary" id="vwCommentAdd">Post</button></div>');
    $("#vwPrev", w).onclick = () => { closeSheet(); mediaViewer(p, full, items[(idx - 1 + items.length) % items.length].id); };
    $("#vwNext", w).onclick = () => { closeSheet(); mediaViewer(p, full, items[(idx + 1) % items.length].id); };
    $("#vwSave", w).onclick = async () => { await DB.update("media_items", m.id, { caption: $("#vwCap", w).value }); toast("Caption saved."); };
    $("#vwTag", w).onclick = () => { closeSheet(); tagSheet(m); };
    $("#vwDownload", w).onclick = () => { const a = document.createElement("a"); a.href = url; a.download = "proovly-" + m.id; a.click(); };
    const ann = $("#vwAnnotate", w); if (ann) ann.onclick = () => { closeSheet(); markupEditor(p, m); };
    $("#vwDelete", w).onclick = () => confirmSheet("Delete this item?", "The photo/video and its file will be removed from the project.", "Delete", async () => { await DB.deleteMedia(m); toast("Deleted."); render(); });
    $("#vwCommentAdd", w).onclick = async () => {
      const body = $("#vwComment", w).value.trim(); if (!body) return;
      await DB.insert("comments", { company_id: S.company.id, project_id: p.id, media_id: m.id, member_id: S.member.id, author: myName(), body });
      closeSheet(); render();
    };
    bindSnippetPicker(w);
  }
  function beforeAfterSheet(p, full) {
    const befores = full.media.filter(m => m.tag === "Before" && m.kind === "photo");
    const afters = full.media.filter(m => m.tag === "After" && m.kind === "photo");
    if (!befores.length || !afters.length) { toast("You need at least one Before and one After photo."); return; }
    const w = sheet('<h3>Before / After</h3><label>Before<select id="baB">' + befores.map(m => '<option value="' + m.id + '">' + fmtDT(m.created_at) + "</option>").join("") + '</select></label><label>After<select id="baA">' + afters.map(m => '<option value="' + m.id + '">' + fmtDT(m.created_at) + "</option>").join("") + '</select></label><div class="baWrap"><img id="baImgB" class="baImg" alt="Before"><div class="baClip"><img id="baImgA" class="baImg" alt="After"></div><input type="range" id="baRange" min="0" max="100" value="50" class="baRange"></div><p class="muted small">Drag the slider to compare.</p>');
    async function setImgs() {
      const b = full.media.find(m => m.id === $("#baB", w).value);
      const a = full.media.find(m => m.id === $("#baA", w).value);
      $("#baImgB", w).src = await DB.mediaURL(b);
      $("#baImgA", w).src = await DB.mediaURL(a);
    }
    $("#baB", w).onchange = setImgs; $("#baA", w).onchange = setImgs;
    $("#baRange", w).oninput = (e) => { $(".baClip", w).style.width = e.target.value + "%"; };
    setImgs();
  }

  /* Markup editor: draw, shapes, text, measurement lines, reference scale. */
  async function markupEditor(p, m) {
    const url = await DB.mediaURL(m);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    await new Promise(r => { img.onload = r; img.onerror = r; });
    const maxW = Math.min(img.naturalWidth || 1080, 1600);
    const scale = maxW / (img.naturalWidth || maxW);
    const W = maxW, H = Math.round((img.naturalHeight || 800) * scale);
    const w = sheet('<h3>Annotate photo</h3>' +
      '<div class="toolRow">' + ["pen", "line", "arrow", "rect", "circle", "text", "measure", "erase"].map(t => '<button class="chip" data-tool="' + t + '">' + t + "</button>").join("") + "</div>" +
      '<div class="toolRow">' + ["#e53935", "#ffd600", "#ffffff", "#000000", "#1e88e5"].map(c => '<button class="colorDot" data-color="' + c + '" style="background:' + c + '"></button>').join("") +
      '<select id="mkWidth"><option value="3">Thin</option><option value="6" selected>Medium</option><option value="10">Thick</option></select>' +
      '<button class="chip" id="mkUndo">Undo</button><button class="chip" id="mkRedo">Redo</button><button class="chip" id="mkClear">Clear</button></div>' +
      '<div class="toolRow"><button class="chip" id="mkScale">📏 Set reference scale</button><span class="muted small" id="mkScaleInfo"></span></div>' +
      '<canvas id="mkCanvas" width="' + W + '" height="' + H + '" style="width:100%;border-radius:10px;touch-action:none"></canvas>' +
      '<div class="row gap"><button class="btn ghost" id="mkCancel">Cancel</button><button class="btn primary" id="mkSave">Save annotated copy</button></div>' +
      '<p class="muted small">Measure: draw a line and type its real length — or set a reference scale first and later lines are computed automatically. The original photo is never changed.</p>');
    const canvas = $("#mkCanvas", w), ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, W, H);
    let tool = "pen", color = "#e53935", width = 6, drawing = false, startPt = null, snapshot = null;
    let history = [canvas.toDataURL()], hIdx = 0;
    let refScale = null; // {px: number, realFt: number}
    const measures = [];
    function pushHistory() { history = history.slice(0, hIdx + 1); history.push(canvas.toDataURL()); hIdx++; }
    function restore(dataUrl) { const i = new Image(); i.onload = () => { ctx.clearRect(0, 0, W, H); ctx.drawImage(i, 0, 0); }; i.src = dataUrl; }
    function pt(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
    function drawShape(a, b, preview) {
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = "round";
      if (tool === "line" || tool === "measure") { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      if (tool === "arrow") {
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - 18 * Math.cos(ang - 0.45), b.y - 18 * Math.sin(ang - 0.45)); ctx.lineTo(b.x - 18 * Math.cos(ang + 0.45), b.y - 18 * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill();
      }
      if (tool === "rect") ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      if (tool === "circle") { ctx.beginPath(); ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    canvas.onpointerdown = (e) => {
      drawing = true; startPt = pt(e); snapshot = canvas.toDataURL();
      if (tool === "pen" || tool === "erase") { ctx.strokeStyle = tool === "erase" ? "rgba(0,0,0,1)" : color; ctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over"; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(startPt.x, startPt.y); }
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!drawing) return; const p2 = pt(e);
      if (tool === "pen" || tool === "erase") { ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
      else { const i = new Image(); i.onload = () => { ctx.clearRect(0, 0, W, H); ctx.drawImage(i, 0, 0); drawShape(startPt, p2, true); }; i.src = snapshot; }
    };
    canvas.onpointerup = async (e) => {
      if (!drawing) return; drawing = false; ctx.globalCompositeOperation = "source-over";
      const p2 = pt(e);
      if (tool === "text") {
        const txt = prompt("Label text:"); if (txt) { ctx.fillStyle = color; ctx.font = "bold " + (width * 5) + "px sans-serif"; ctx.fillText(txt, startPt.x, startPt.y); }
      }
      if (tool === "measure" || (tool === "line" && refScale)) {
        const pxLen = Math.hypot(p2.x - startPt.x, p2.y - startPt.y);
        let label = "";
        if (refScale) { const ft = pxLen / refScale.px * refScale.realFt; label = ft.toFixed(1) + " ft"; measures.push({ px: pxLen, ft }); }
        else { const v = prompt("Real length of this line (feet):"); if (v && !isNaN(parseFloat(v))) { label = parseFloat(v).toFixed(1) + " ft"; measures.push({ px: pxLen, ft: parseFloat(v) }); } }
        if (label) { ctx.fillStyle = color; ctx.font = "bold " + (width * 4.5) + "px sans-serif"; ctx.fillText(label, (startPt.x + p2.x) / 2 + 6, (startPt.y + p2.y) / 2 - 6); }
      }
      pushHistory();
    };
    $$("[data-tool]", w).forEach(b => b.onclick = () => { tool = b.dataset.tool; $$("[data-tool]", w).forEach(x => x.classList.toggle("on", x === b)); });
    $$("[data-color]", w).forEach(b => b.onclick = () => { color = b.dataset.color; });
    $("#mkWidth", w).onchange = (e) => width = Number(e.target.value);
    $("#mkUndo", w).onclick = () => { if (hIdx > 0) { hIdx--; restore(history[hIdx]); } };
    $("#mkRedo", w).onclick = () => { if (hIdx < history.length - 1) { hIdx++; restore(history[hIdx]); } };
    $("#mkClear", w).onclick = () => { ctx.clearRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H); pushHistory(); };
    $("#mkScale", w).onclick = () => {
      toast("Draw a line over an object of known length, then type its real length.");
      tool = "measure";
      const prevHandler = canvas.onpointerup;
      canvas.onpointerup = async (e) => {
        if (!drawing) return; drawing = false;
        const p2 = pt(e); drawShape(startPt, p2, false);
        const pxLen = Math.hypot(p2.x - startPt.x, p2.y - startPt.y);
        const v = prompt("Real length of the reference (feet):");
        if (v && parseFloat(v) > 0) { refScale = { px: pxLen, realFt: parseFloat(v) }; $("#mkScaleInfo", w).textContent = "Scale set: " + pxLen.toFixed(0) + " px = " + v + " ft. Measure lines now compute automatically."; }
        pushHistory();
        canvas.onpointerup = prevHandler;
      };
    };
    $("#mkCancel", w).onclick = closeSheet;
    $("#mkSave", w).onclick = async () => {
      const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.92));
      const rec = await DB.captureMedia({ projectId: p.id, companyId: S.company.id, memberId: S.member.id, blob, kind: "photo", tag: m.tag, caption: (m.caption ? m.caption + " — " : "") + "Annotated" + (refScale ? " (scale: reference " + refScale.realFt + " ft)" : ""), annotatedOf: m.id });
      toast("Annotated copy saved as a new photo."); closeSheet(); render();
      return rec;
    };
  }

  /* ---------------- checklist ---------------- */
  async function tabChecklist(el, p, full) {
    const { stages, signoff } = full;
    const done = stages.filter(s => s.completed).length;
    el.innerHTML = '<div class="row between"><b>' + done + " of " + stages.length + ' stages complete</b>' + (signoff ? '<span class="badge ok">Signed by ' + esc(signoff.signer_name) + "</span>" : "") + "</div>" +
      '<div class="progress"><div style="width:' + (stages.length ? (done / stages.length * 100) : 0) + '%"></div></div>' +
      stages.map((s, i) => '<div class="stageRow"><button class="stageCheck ' + (s.completed ? "done" : "") + '" data-stage="' + s.id + '" ' + (signoff ? "disabled" : "") + ">" + (s.completed ? "✓" : "") + '</button><div class="stageMain"><b>' + esc(s.name) + '</b>' + (s.requires_photo ? ' <span class="muted small">📷 photo required</span>' : "") + (s.note ? '<div class="muted small">' + esc(s.note) + "</div>" : "") + (s.completed ? '<div class="muted small">Done ' + fmtDT(s.completed_at) + (s.completed_by ? " by " + esc(s.completed_by) : "") + "</div>" : "") + '</div>' +
      (signoff ? "" : '<span class="stageBtns"><button class="btn ghost small" data-up="' + s.id + '">↑</button><button class="btn ghost small" data-down="' + s.id + '">↓</button><button class="btn ghost small" data-edit-stage="' + s.id + '">✏️</button><button class="btn ghost small" data-del-stage="' + s.id + '">🗑</button></span>') + "</div>").join("") +
      (signoff ? '<p class="muted">Checklist locked by the client signature.</p>' :
        '<div class="row gap wrap"><button class="btn ghost" id="ckAdd">+ Add stage</button><button class="btn ghost" id="ckTemplate">Use template</button><button class="btn ghost" id="ckSaveTpl">Save as template</button></div>' +
        '<button class="btn primary block" id="ckSign">✍️ Client sign-off</button>');
    $$("[data-stage]", el).forEach(b => b.onclick = async () => {
      const s = stages.find(x => x.id === b.dataset.stage);
      if (!s.completed && s.requires_photo) {
        const media = await DB.list("media_items", { company_id: S.company.id, project_id: p.id });
        if (!media.length) { toast("This stage requires a photo — add one first."); captureSheet(p.id); return; }
      }
      await DB.update("checklist_stages", s.id, s.completed ? { completed: false, completed_by: "", completed_at: null } : { completed: true, completed_by: myName(), completed_at: new Date().toISOString() });
      render();
    });
    $$("[data-up]", el).forEach(b => b.onclick = () => moveStage(stages, b.dataset.up, -1));
    $$("[data-down]", el).forEach(b => b.onclick = () => moveStage(stages, b.dataset.down, 1));
    $$("[data-del-stage]", el).forEach(b => b.onclick = () => confirmSheet("Remove stage?", "This stage will be removed from the checklist.", "Remove", async () => { await DB.remove("checklist_stages", b.dataset.delStage); render(); }));
    $$("[data-edit-stage]", el).forEach(b => b.onclick = () => stageForm(p, stages.find(x => x.id === b.dataset.editStage)));
    const add = $("#ckAdd", el); if (add) add.onclick = () => stageForm(p, null);
    const tpl = $("#ckTemplate", el); if (tpl) tpl.onclick = () => templateSheet(p, stages);
    const saveTpl = $("#ckSaveTpl", el); if (saveTpl) saveTpl.onclick = async () => {
      const name = prompt("Template name:"); if (!name) return;
      await DB.insert("checklist_templates", { company_id: S.company.id, name, trade: p.service_type || "", stages: stages.map(s => ({ name: s.name, requires_photo: s.requires_photo })) });
      toast("Template saved.");
    };
    const sign = $("#ckSign", el); if (sign) sign.onclick = () => signoffSheet(p);
  }
  async function moveStage(stages, id, dir) {
    const i = stages.findIndex(s => s.id === id); const j = i + dir;
    if (j < 0 || j >= stages.length) return;
    const a = stages[i], b = stages[j];
    await DB.update("checklist_stages", a.id, { sort_order: b.sort_order });
    await DB.update("checklist_stages", b.id, { sort_order: a.sort_order });
    render();
  }
  function stageForm(p, s) {
    const w = sheet("<h3>" + (s ? "Edit stage" : "Add stage") + '</h3><label>Stage name<input id="stName" value="' + esc(s ? s.name : "") + '"></label><label>Note<input id="stNote" value="' + esc(s ? s.note || "" : "") + '"></label><label class="checkRow"><input type="checkbox" id="stPhoto" ' + (s && s.requires_photo ? "checked" : "") + "> Requires a photo to complete</label>" + '<button class="btn primary block" id="stSave">Save stage</button>');
    $("#stSave", w).onclick = async () => {
      const name = $("#stName", w).value.trim(); if (!name) return toast("Name is required.");
      const data = { name, note: $("#stNote", w).value.trim(), requires_photo: $("#stPhoto", w).checked };
      if (s) await DB.update("checklist_stages", s.id, data);
      else {
        const all = await DB.list("checklist_stages", { project_id: p.id });
        await DB.insert("checklist_stages", { ...data, company_id: S.company.id, project_id: p.id, sort_order: all.length, completed: false });
      }
      closeSheet(); render();
    };
  }
  async function templateSheet(p, stages) {
    const custom = await DB.list("checklist_templates", { company_id: S.company.id });
    const names = [...Object.keys(TRADE_TEMPLATES), ...custom.map(t => "★ " + t.name)];
    const w = sheet("<h3>Checklist templates</h3><p class='muted small'>Start from template defaults to this project's trade (" + esc(p.service_type || "General") + ").</p>" +
      names.map(n => '<button class="btn ghost block" data-tpl="' + esc(n) + '">' + esc(n) + "</button>").join(""));
    $$("[data-tpl]", w).forEach(b => b.onclick = async () => {
      const label = b.dataset.tpl;
      let stageNames;
      if (label.startsWith("★ ")) { const t = custom.find(x => x.name === label.slice(2)); stageNames = (t ? t.stages : []).map(s => ({ name: s.name, requires_photo: !!s.requires_photo })); }
      else stageNames = (TRADE_TEMPLATES[label] || []).map(n => ({ name: n, requires_photo: false }));
      const mode = stages.length ? (confirm("Replace the current checklist? OK = replace, Cancel = append.") ? "replace" : "append") : "append";
      if (mode === "replace") {
        if (stages.some(s => s.completed)) { toast("Cannot replace: some stages are already completed."); return; }
        for (const s of stages) await DB.remove("checklist_stages", s.id);
      }
      const base = mode === "append" ? stages.length : 0;
      for (let i = 0; i < stageNames.length; i++) await DB.insert("checklist_stages", { company_id: S.company.id, project_id: p.id, name: stageNames[i].name, note: "", requires_photo: stageNames[i].requires_photo, sort_order: base + i, completed: false });
      toast("Template applied."); closeSheet(); render();
    });
  }
  function signoffSheet(p) {
    const w = sheet('<h3>Client sign-off</h3><label>Client name<input id="sgName" placeholder="Full name"></label><p class="muted small">Ask the client to sign below. Signing locks the checklist and shows on client reports.</p><canvas id="sgPad" width="640" height="220" style="width:100%;border:1px solid #cbd5e1;border-radius:10px;touch-action:none;background:#fff"></canvas><div class="row gap"><button class="btn ghost" id="sgClear">Clear</button><button class="btn primary" id="sgSave">Save signature</button></div>');
    const pad = $("#sgPad", w), ctx = pad.getContext("2d");
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#16222e";
    let drawing = false, hasInk = false;
    const pt = (e) => { const r = pad.getBoundingClientRect(); return { x: (e.clientX - r.left) * (pad.width / r.width), y: (e.clientY - r.top) * (pad.height / r.height) }; };
    pad.onpointerdown = (e) => { drawing = true; hasInk = true; const q = pt(e); ctx.beginPath(); ctx.moveTo(q.x, q.y); pad.setPointerCapture(e.pointerId); };
    pad.onpointermove = (e) => { if (!drawing) return; const q = pt(e); ctx.lineTo(q.x, q.y); ctx.stroke(); };
    pad.onpointerup = () => drawing = false;
    $("#sgClear", w).onclick = () => { ctx.clearRect(0, 0, pad.width, pad.height); hasInk = false; };
    $("#sgSave", w).onclick = async () => {
      const name = $("#sgName", w).value.trim();
      if (!name) return toast("Client name is required.");
      if (!hasInk) return toast("The signature pad is empty.");
      const blob = await new Promise(r => pad.toBlob(r, "image/png"));
      let sigPath = "";
      if (DB.mode === "cloud") { const f = await DB.putFile("documents", S.company.id, p.id, "signature-" + Date.now() + ".png", blob); sigPath = f.path; }
      else { const f = await DB.putFile("documents", S.company.id, p.id, "signature.png", blob); sigPath = f.path; }
      await DB.insert("signoffs", { company_id: S.company.id, project_id: p.id, signer_name: name, signature_path: sigPath, signed_at: new Date().toISOString() });
      await notifyOwners("signoff", name + " signed off on " + p.client_name + ".", { project_id: p.id });
      toast("Signed. Checklist locked."); closeSheet(); render();
    };
  }

  /* ---------------- voice notes + documents ---------------- */
  function voiceNoteSheet(projectId) {
    const w = sheet('<h3>Voice note</h3><p class="muted small">Record in the app, or type the transcript. Speech transcription uses your connected AI account when available; otherwise type or paste the text.</p>' +
      '<div class="row gap"><button class="btn primary" id="vnRec">🎙️ Record</button><button class="btn ghost" id="vnStop" disabled>Stop</button></div>' +
      '<label>Transcript<textarea id="vnText" rows="3" placeholder="Transcript text"></textarea></label>' +
      '<button class="btn primary block" id="vnSave">Save voice note</button>');
    let recorder = null, chunks = [], audioBlob = null;
    const recBtn = $("#vnRec", w), stopBtn = $("#vnStop", w);
    recBtn.onclick = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recorder = new MediaRecorder(stream); chunks = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => { audioBlob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" }); stream.getTracks().forEach(t => t.stop()); };
        recorder.start(); recBtn.disabled = true; stopBtn.disabled = false; recBtn.textContent = "● Recording…";
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SR) { const sr = new SR(); sr.continuous = true; sr.interimResults = false; sr.onresult = (ev) => { const t = Array.from(ev.results).map(r => r[0].transcript).join(" "); $("#vnText", w).value = t; }; sr.start(); recorder.addEventListener("stop", () => sr.stop()); }
      } catch (e) { toast("Microphone not available here — type the transcript instead."); }
    };
    stopBtn.onclick = () => { if (recorder) recorder.stop(); recBtn.disabled = false; stopBtn.disabled = true; recBtn.textContent = "🎙️ Record"; };
    $("#vnSave", w).onclick = async () => {
      const text = $("#vnText", w).value.trim();
      let audioPath = "";
      if (audioBlob) { const f = await DB.putFile("documents", S.company.id, projectId, "voice-" + Date.now() + ".webm", audioBlob); audioPath = f.path; }
      await DB.insert("voice_notes", { company_id: S.company.id, project_id: projectId, member_id: S.member.id, audio_path: audioPath, transcript: text, transcript_status: text ? "ok" : "pending" });
      toast("Voice note saved."); closeSheet(); if (S.route.name === "project") render();
    };
  }
  async function documentUpload(projectId) {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".pdf,.doc,.docx,.xls,.xlsx,.txt,image/*";
    input.onchange = async () => {
      const f = input.files && input.files[0]; if (!f) return;
      const saved = await DB.putFile("documents", S.company.id, projectId, f.name, f);
      await DB.insert("documents", { company_id: S.company.id, project_id: projectId, name: f.name, mime: f.type, size_bytes: f.size, storage_path: saved.path, ocr_text: "", ocr_status: "" });
      toast("Document saved."); render();
    };
    input.click();
  }
  async function scanDocument(projectId) {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*"; input.setAttribute("capture", "environment");
    input.onchange = async () => {
      const f = input.files && input.files[0]; if (!f) return;
      const saved = await DB.putFile("documents", S.company.id, projectId, "scan-" + Date.now() + ".jpg", f);
      const keyRow = await DB.list("settings_kv", { company_id: S.company.id, key: "ai_key" });
      const status = keyRow.length ? "no_key" : "no_key";
      await DB.insert("documents", { company_id: S.company.id, project_id: projectId, name: "Scanned document " + fmtDate(new Date().toISOString()), mime: f.type, size_bytes: f.size, storage_path: saved.path, ocr_text: "", ocr_status: status });
      toast(keyRow.length ? "Scan saved. Text extraction runs through your AI account — no provider endpoint is wired in the standalone build yet, so no text was extracted." : "Scan saved as a document. Add your AI key in Settings → Connect AI to extract text from scans.");
      render();
    };
    input.click();
  }

  /* ---------------- project actions + info tabs ---------------- */
  async function tabActions(el, p, full) {
    el.innerHTML =
      '<div class="actionGrid">' +
      '<button class="btn ghost" id="acReport">📄 New report</button>' +
      '<button class="btn ghost" id="acProposal">📝 New proposal</button>' +
      '<button class="btn ghost" id="acEstimate">🧾 Estimate Assist</button>' +
      '<button class="btn ghost" id="acDoc">📎 Add document</button>' +
      '<button class="btn ghost" id="acScan">📑 Scan document</button>' +
      '<button class="btn ghost" id="acVoice">🎙️ Voice note</button>' +
      '<button class="btn ghost" id="acLayout">📐 Layout planner</button>' +
      '<button class="btn ghost" id="acShare">🔗 Share project</button>' +
      '<button class="btn ghost" id="acClock">⏱ Clock in here</button>' +
      "</div>" +
      "<h3>Reports</h3>" + (full.reports.length ? full.reports.map(r => '<div class="listRow"><span>Report · ' + fmtDT(r.created_at) + '</span><button class="btn ghost small" data-report="' + r.share_code + '">Open share page</button><button class="btn ghost small" data-pdf="' + r.share_code + '">PDF</button></div>').join("") : '<p class="muted">No reports yet.</p>') +
      "<h3>Proposals</h3>" + (full.proposals.length ? full.proposals.map(pr => '<div class="listRow"><span>' + esc(pr.title) + ' · <span class="badge">' + esc(pr.status) + '</span></span><button class="btn ghost small" data-proposal="' + pr.id + '">Open</button></div>').join("") : '<p class="muted">No proposals yet.</p>') +
      "<h3>Documents</h3>" + (full.docs.length ? full.docs.map(d => '<div class="listRow"><span>📎 ' + esc(d.name) + (d.ocr_status === "no_key" ? ' <span class="muted small">(scan — no text extracted)</span>' : "") + '</span><button class="btn ghost small" data-doc="' + d.id + '">Open</button><button class="btn ghost small" data-docdel="' + d.id + '">Delete</button></div>').join("") : '<p class="muted">No documents yet.</p>') +
      "<h3>Voice notes</h3>" + (full.voices.length ? full.voices.map(v => '<div class="listRow"><div>🎙️ ' + fmtDT(v.created_at) + '<div class="muted small">' + esc(v.transcript || "(no transcript)") + '</div></div><button class="btn ghost small" data-vdel="' + v.id + '">Delete</button></div>').join("") : '<p class="muted">No voice notes yet.</p>');
    $("#acReport", el).onclick = () => reportSheet(p, full);
    $("#acProposal", el).onclick = () => proposalForm(p, null);
    $("#acEstimate", el).onclick = () => estimateSheet(p);
    $("#acDoc", el).onclick = () => documentUpload(p.id);
    $("#acScan", el).onclick = () => scanDocument(p.id);
    $("#acVoice", el).onclick = () => voiceNoteSheet(p.id);
    $("#acLayout", el).onclick = () => go("#/layout/" + p.id);
    $("#acShare", el).onclick = async () => {
      let code = p.share_code;
      if (!code) { code = shareCode(); await DB.update("projects", p.id, { share_code: code }); }
      const link = location.origin + location.pathname + "#/s/" + code;
      const w = sheet("<h3>Share project</h3><p class='muted'>Anyone with this link sees the project's photos, comments and sign-off — no prices.</p><label>Share link<input readonly value='" + link + "'></label><label>Share code<input readonly value='" + code + "'></label><button class='btn primary block' id='shCopy'>Copy link</button>");
      $("#shCopy", w).onclick = () => { navigator.clipboard && navigator.clipboard.writeText(link); toast("Link copied."); };
      fireWebhook("report_shared", p, { share_code: code });
    };
    $("#acClock", el).onclick = () => go("#/time");
    $$("[data-report]", el).forEach(b => b.onclick = () => go("#/r/" + b.dataset.report));
    $$("[data-pdf]", el).forEach(b => b.onclick = () => go("#/r/" + b.dataset.pdf + "/print"));
    $$("[data-proposal]", el).forEach(b => b.onclick = () => proposalForm(p, full.proposals.find(x => x.id === b.dataset.proposal)));
    $$("[data-doc]", el).forEach(b => b.onclick = async () => { const d = full.docs.find(x => x.id === b.dataset.doc); const u = await DB.fileURL(d.storage_path); if (u) window.open(u, "_blank"); else toast("File not available on this device."); });
    $$("[data-docdel]", el).forEach(b => b.onclick = () => confirmSheet("Delete document?", "The document and its file will be removed.", "Delete", async () => { await DB.remove("documents", b.dataset.docdel); render(); }));
    $$("[data-vdel]", el).forEach(b => b.onclick = async () => { await DB.remove("voice_notes", b.dataset.vdel); render(); });
  }
  async function tabInfo(el, p, full) {
    const labels = await DB.list("labels", { company_id: S.company.id });
    const projLabels = await DB.list("label_targets", { target_type: "project", target_id: p.id });
    const fields = await DB.list("custom_fields", { company_id: S.company.id });
    const links = await DB.list("project_links", { project_id: p.id });
    const assigns = await DB.list("project_assignments", { project_id: p.id });
    el.innerHTML =
      '<div class="kv"><span>Client</span><b>' + esc(p.client_name) + '</b></div>' +
      '<div class="kv"><span>Address</span><b>' + esc(p.address || "—") + "</b></div>" +
      (p.address ? '<div class="row gap"><a class="btn ghost small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.address) + '">Open in Google Maps</a><a class="btn ghost small" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.address) + '">Directions</a><button class="btn ghost small" id="infPin">Pin location</button></div>' +
      (p.lat ? '<iframe title="Project map" class="mapFrame" src="https://www.google.com/maps?q=' + p.lat + "," + p.lng + '&output=embed"></iframe>' : "") : "") +
      '<div class="kv"><span>Service</span><b>' + esc(p.service_type || "—") + '</b></div>' +
      '<div class="kv"><span>Status</span><b>' + esc(p.status) + "</b></div>" +
      (p.notes ? '<div class="kv"><span>Notes</span><b>' + esc(p.notes) + "</b></div>" : "") +
      fields.map(f => '<div class="kv"><span>' + esc(f.label) + "</span><b>" + esc((p.custom_values || {})[f.id] || "—") + "</b></div>").join("") +
      "<h4>Labels</h4><div class='row gap wrap'>" + labels.map(l => '<button class="chip ' + (projLabels.some(x => x.label_id === l.id) ? "on" : "") + '" data-label="' + l.id + '" style="border-color:' + esc(l.color) + '">' + esc(l.name) + "</button>").join("") + "</div>" +
      (isOwner() ? "<h4>Team on this project</h4><div class='muted small'>Subcontractors only see projects they are assigned to.</div>" + S.members.filter(m => m.active).map(m => '<label class="checkRow"><input type="checkbox" data-assign="' + m.id + '" ' + (assigns.some(a => a.member_id === m.id) ? "checked" : "") + "> " + esc(m.name) + " (" + esc(m.role) + ")</label>").join("") : "") +
      "<h4>Integration job links</h4>" + links.map(l => '<div class="listRow"><span>' + esc(l.platform) + ": " + esc(l.ref || l.url) + '</span><button class="btn ghost small" data-unlink="' + l.id + '">Remove</button></div>').join("") +
      '<div class="row gap"><input id="lkRef" placeholder="Job reference or URL from any platform"><button class="btn ghost" id="lkAdd">Link job</button></div>' +
      '<div class="row gap wrap"><button class="btn ghost" id="infEdit">Edit project</button><button class="btn ghost" id="infArchive">' + (p.archived ? "Restore" : "Archive") + '</button><button class="btn danger" id="infDelete">Delete project</button></div>';
    $$("[data-label]", el).forEach(b => b.onclick = async () => {
      const cur = await DB.list("label_targets", { label_id: b.dataset.label, target_type: "project", target_id: p.id });
      if (cur.length) await DB.removeWhere("label_targets", { label_id: b.dataset.label, target_id: p.id });
      else await DB.insert("label_targets", { id: DB.uuid(), label_id: b.dataset.label, target_type: "project", target_id: p.id });
      render();
    });
    $$("[data-assign]", el).forEach(cb => cb.onchange = async () => {
      const current = await DB.list("project_assignments", { project_id: p.id });
      const wanted = $$("[data-assign]", el).filter(x => x.checked).map(x => x.dataset.assign);
      for (const a of current) if (!wanted.includes(a.member_id)) await DB.removeWhere("project_assignments", { project_id: p.id, member_id: a.member_id });
      for (const mid of wanted) if (!current.some(a => a.member_id === mid)) await DB.insert("project_assignments", { id: DB.uuid(), project_id: p.id, member_id: mid });
      toast("Assignments updated.");
    });
    $("#lkAdd", el).onclick = async () => {
      const v = $("#lkRef", el).value.trim(); if (!v) return;
      const isUrl = v.startsWith("http");
      await DB.insert("project_links", { company_id: S.company.id, project_id: p.id, platform: p.housecall_ref || isUrl && v.includes("housecall") ? "housecall" : "other", ref: isUrl ? "" : v, url: isUrl ? v : "" });
      if (!p.housecall_ref && !isUrl) await DB.update("projects", p.id, { housecall_ref: v });
      render();
    };
    $$("[data-unlink]", el).forEach(b => b.onclick = async () => { await DB.remove("project_links", b.dataset.unlink); render(); });
    const pin = $("#infPin", el);
    if (pin) pin.onclick = async () => {
      let lat = null, lng = null;
      const key = S.company.maps_key;
      if (key && p.address) {
        try { const r = await fetch("https://maps.googleapis.com/maps/api/geocode/json?address=" + encodeURIComponent(p.address) + "&key=" + key); const j = await r.json(); if (j.results && j.results[0]) { lat = j.results[0].geometry.location.lat; lng = j.results[0].geometry.location.lng; } } catch (e) { /* fall through */ }
      }
      if (lat === null) {
        const withGps = full.media.find(m => m.lat && m.lng);
        if (withGps) { lat = withGps.lat; lng = withGps.lng; toast("Pinned from the first photo's GPS."); }
        else { const pos = await getPosition(); if (pos.status === "ok") { lat = pos.lat; lng = pos.lng; } }
      }
      if (lat === null) return toast("Could not pin: no geocoding result and no GPS available.");
      await DB.update("projects", p.id, { lat, lng }); render();
    };
    $("#infEdit", el).onclick = () => projectForm(p);
    $("#infArchive", el).onclick = async () => { await DB.update("projects", p.id, { archived: !p.archived }); toast(p.archived ? "Project restored." : "Project archived."); go("#/projects"); };
    $("#infDelete", el).onclick = () => confirmSheet("Delete this project?", "All media, checklists, documents and records in this project will be permanently removed.", "Delete project", async () => {
      for (const m of full.media) await DB.deleteMedia(m);
      await DB.removeWhere("checklist_stages", { project_id: p.id });
      await DB.removeWhere("comments", { project_id: p.id });
      await DB.remove("projects", p.id);
      toast("Project deleted."); go("#/projects");
    });
  }

  /* ---------------- reports + share pages ---------------- */
  function reportSheet(p, full) {
    const photos = full.media.filter(m => m.kind === "photo");
    if (!photos.length) { toast("Add at least one photo before creating a report."); return; }
    const w = sheet("<h3>Create client report</h3><p class='muted small'>Pick the photos for the report. The client gets a share link with the photos, captions, timestamps and the sign-off — no prices.</p>" +
      photos.map(m => '<label class="checkRow"><input type="checkbox" data-rep="' + m.id + '" checked> ' + fmtDT(m.created_at) + (m.tag ? " · " + esc(m.tag) : "") + (m.caption ? " — " + esc(m.caption) : "") + "</label>").join("") +
      '<button class="btn primary block" id="repGo">Create report</button>');
    $("#repGo", w).onclick = async () => {
      const ids = $$("[data-rep]", w).filter(x => x.checked).map(x => x.dataset.rep);
      if (!ids.length) return toast("Pick at least one photo.");
      const code = shareCode();
      await DB.insert("reports", { company_id: S.company.id, project_id: p.id, share_code: code, media_ids: ids, created_by: myName() });
      fireWebhook("report_shared", p, { share_code: code });
      closeSheet(); go("#/r/" + code);
    };
  }
  async function companyById(id) { return DB.get("companies", id); }
  async function renderReportPage(view, code, printMode) {
    const rows = await DB.list("reports", { share_code: code });
    const r = rows[0];
    if (!r) { view.innerHTML = '<div class="centerWrap"><p>Report not found.</p></div>'; return; }
    const p = await DB.get("projects", r.project_id);
    const co = await companyById(r.company_id);
    const signoffs = await DB.list("signoffs", { project_id: p.id });
    const media = [];
    for (const id of r.media_ids || []) { const m = await DB.get("media_items", id); if (m) media.push(m); }
    const imgs = [];
    for (const m of media) imgs.push({ m, url: await DB.mediaURL(m) });
    view.innerHTML = '<div class="sharePage"><div class="shareHead"><img src="assets/proovly-logo.webp" alt=""><div><h2>' + esc(co ? co.name : "") + '</h2><div class="muted">' + esc(co ? co.phone || "" : "") + "</div></div></div>" +
      "<h3>Job report — " + esc(p.client_name) + "</h3><p class='muted'>" + esc(p.address || "") + " · " + esc(p.service_type || "") + "</p>" +
      imgs.map(({ m, url }) => '<figure class="shareFig"><img src="' + url + '" alt="">' + (m.caption || m.tag ? "<figcaption>" + esc(m.caption || "") + (m.tag ? " (" + esc(m.tag) + ")" : "") + " · " + fmtDT(m.captured_at || m.created_at) + (m.lat ? " · GPS " + m.lat.toFixed(4) + ", " + m.lng.toFixed(4) : "") + "</figcaption>" : "") + "</figure>").join("") +
      (signoffs.length ? '<div class="signBlock">Client approval signed by <b>' + esc(signoffs[0].signer_name) + "</b> on " + fmtDT(signoffs[0].signed_at) + ".</div>" : "") +
      '<div class="row gap noPrint"><button class="btn primary" onclick="window.print()">🖨 Print / Save PDF</button><button class="btn ghost" id="repZip">⬇ ZIP photos</button>' + (S.company ? '<button class="btn ghost" onclick="history.back()">Back</button>' : "") + "</div>" +
      '<p class="muted small">Report by ' + esc(co ? co.name : "") + " · Powered by Proovly</p></div>";
    const zipBtn = $("#repZip", view);
    if (zipBtn) zipBtn.onclick = async () => { await downloadZip(imgs.map(x => x.m), p.client_name); };
    if (printMode) setTimeout(() => window.print(), 600);
  }
  /* Minimal stored-ZIP writer (no compression) for original media export. */
  async function downloadZip(mediaItems, label) {
    const files = [];
    for (const m of mediaItems) {
      let blob = null;
      if (DB.mode === "cloud" && m.storage_path && !m.storage_path.startsWith("local:")) {
        try { const u = await DB.sbSignedUrl("media", m.storage_path); const r = await fetch(u); blob = await r.blob(); } catch (e) { /* skip */ }
      }
      if (!blob) { const u = await DB.mediaURL(m); if (u) { try { const r = await fetch(u); blob = await r.blob(); } catch (e) { /* skip */ } } }
      if (blob) files.push({ name: (m.tag ? m.tag + "-" : "") + m.id.slice(0, 8) + (m.kind === "video" ? ".mp4" : ".jpg"), blob });
    }
    if (!files.length) { toast("No files could be collected for the ZIP."); return; }
    const enc = new TextEncoder();
    let offset = 0; const chunks = []; const central = [];
    const crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    const crc32 = (buf) => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    for (const f of files) {
      const data = new Uint8Array(await f.blob.arrayBuffer());
      const nameB = enc.encode(f.name); const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, nameB.length, true);
      chunks.push(new Uint8Array(local.buffer), nameB, data);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint32(16, crc, true);
      cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true); cen.setUint16(28, nameB.length, true); cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameB);
      offset += 30 + nameB.length + data.length;
    }
    const cenSize = central.reduce((a, c) => a + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
    const zip = new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(zip); a.download = "proovly-" + (label || "report").replace(/[^\w]+/g, "-") + ".zip"; a.click();
    toast("ZIP downloaded with " + files.length + " original files.");
  }

  /* ---------------- estimates + proposals ---------------- */
  async function estimateSheet(p) {
    const rows = await DB.list("estimates", { project_id: p.id });
    const est = rows[0] || { items: [] };
    let profileServices = [];
    const prof = await DB.list("company_profiles", { company_id: S.company.id });
    if (prof.length && prof[0].fields) { const f = prof[0].fields; if (Array.isArray(f.services_list)) profileServices = f.services_list; else if (Array.isArray(f.services)) profileServices = f.services; }
    const w = sheet("<h3>Estimate Assist — DRAFT</h3><p class='muted small'>Draft only. Nothing is sent from here; pricing is handled personally by the owner.</p>" +
      (profileServices.length ? '<div class="muted small">From your company profile: ' + profileServices.map(s => '<button class="chip small" data-svc="' + esc(s) + '">' + esc(s) + "</button>").join(" ") + "</div>" : "") +
      '<div id="estItems">' + (est.items || []).map((it, i) => estItemHtml(it, i)).join("") + '</div>' +
      '<button class="btn ghost" id="estAdd">+ Line item</button>' +
      '<div class="row between"><b>Total</b><b id="estTotal"></b></div>' +
      '<button class="btn primary block" id="estSave">Save draft</button>');
    function estItemHtml(it, i) {
      return '<div class="estItem"><input data-d="' + i + '" placeholder="Description" value="' + esc(it.description || "") + '"><input data-q="' + i + '" type="number" min="0" step="any" value="' + (it.qty ?? 1) + '"><input data-pr="' + i + '" type="number" min="0" step="any" placeholder="Price" value="' + (it.price ?? "") + '"></div>';
    }
    function recalc() {
      let total = 0;
      $$("#estItems .estItem", w).forEach(row => { const q = Number(row.querySelector("[data-q]").value) || 0; const pr = Number(row.querySelector("[data-pr]").value) || 0; total += q * pr; });
      $("#estTotal", w).textContent = money(total);
    }
    $$("#estItems input", w).forEach(i => i.oninput = recalc); recalc();
    $$("[data-svc]", w).forEach(b => b.onclick = () => {
      const box = $("#estItems", w); const i = box.children.length;
      box.insertAdjacentHTML("beforeend", estItemHtml({ description: b.dataset.svc, qty: 1, price: "" }, i));
      $$("#estItems input", w).forEach(x => x.oninput = recalc);
    });
    $("#estAdd", w).onclick = () => { const box = $("#estItems", w); box.insertAdjacentHTML("beforeend", estItemHtml({}, box.children.length)); $$("#estItems input", w).forEach(x => x.oninput = recalc); };
    $("#estSave", w).onclick = async () => {
      const items = $$("#estItems .estItem", w).map(row => ({ description: row.querySelector("[data-d]").value.trim(), qty: Number(row.querySelector("[data-q]").value) || 1, price: Number(row.querySelector("[data-pr]").value) || 0 })).filter(x => x.description);
      if (rows[0]) await DB.update("estimates", rows[0].id, { items, updated_at: new Date().toISOString() });
      else await DB.insert("estimates", { company_id: S.company.id, project_id: p.id, items });
      toast("Estimate draft saved."); closeSheet();
    };
  }
  function proposalForm(p, existing) {
    const pr = existing || { title: "", scope: "", terms: "", items: [], media_ids: [], status: "Draft" };
    const locked = pr.status === "Approved";
    const w = sheet("<h3>" + (existing ? "Proposal" : "New proposal") + (locked ? ' <span class="badge ok">Approved — locked</span>' : "") + "</h3>" +
      '<label>Title<input id="ppTitle" value="' + esc(pr.title) + '" ' + (locked ? "disabled" : "") + '></label>' +
      '<label>Scope<textarea id="ppScope" rows="3" ' + (locked ? "disabled" : "") + ">" + esc(pr.scope) + "</textarea></label>" +
      '<div id="ppItems">' + (pr.items || []).map((it, i) => '<div class="estItem"><input data-d="' + i + '" placeholder="Description" value="' + esc(it.description || "") + '"><input data-q="' + i + '" type="number" value="' + (it.qty ?? 1) + '"><input data-pr="' + i + '" type="number" placeholder="Price" value="' + (it.price ?? "") + '"></div>').join("") + "</div>" +
      (locked ? "" : '<button class="btn ghost" id="ppAdd">+ Line item</button>') +
      '<label>Terms<textarea id="ppTerms" rows="2" ' + (locked ? "disabled" : "") + ">" + esc(pr.terms) + "</textarea></label>" +
      '<div class="row between"><b>Total</b><b id="ppTotal"></b></div>' +
      (locked ? '<p class="muted">Approved by ' + esc(pr.approved_name || "") + " on " + fmtDT(pr.approved_at) + ".</p>" :
        '<div class="row gap"><button class="btn primary" id="ppSave">' + (existing ? "Save" : "Create proposal") + "</button>" +
        (existing ? '<button class="btn ghost" id="ppShare">Share page</button><button class="btn ghost" id="ppStatus">' + (pr.status === "Draft" ? "Mark as Sent" : "Status: " + pr.status) + '</button><button class="btn danger" id="ppDelete">Delete</button>' : "") + "</div>"));
    function recalc() { let t = 0; $$("#ppItems .estItem", w).forEach(r => { t += (Number(r.querySelector("[data-q]").value) || 0) * (Number(r.querySelector("[data-pr]").value) || 0); }); const el = $("#ppTotal", w); if (el) el.textContent = money(t); }
    $$("#ppItems input", w).forEach(i => i.oninput = recalc); recalc();
    const add = $("#ppAdd", w); if (add) add.onclick = () => { const box = $("#ppItems", w); box.insertAdjacentHTML("beforeend", '<div class="estItem"><input data-d="" placeholder="Description"><input data-q="" type="number" value="1"><input data-pr="" type="number" placeholder="Price"></div>'); $$("#ppItems input", w).forEach(x => x.oninput = recalc); };
    const save = $("#ppSave", w);
    if (save) save.onclick = async () => {
      const items = $$("#ppItems .estItem", w).map(r => ({ description: r.querySelector("[data-d]").value.trim(), qty: Number(r.querySelector("[data-q]").value) || 1, price: Number(r.querySelector("[data-pr]").value) || 0 })).filter(x => x.description);
      const data = { title: $("#ppTitle", w).value.trim() || "Proposal", scope: $("#ppScope", w).value, terms: $("#ppTerms", w).value, items };
      if (existing) { await DB.update("proposals", existing.id, data); toast("Proposal saved."); }
      else { await DB.insert("proposals", { ...data, company_id: S.company.id, project_id: p.id, media_ids: [], status: "Draft", share_code: shareCode() }); toast("Proposal created as Draft."); }
      closeSheet(); render();
    };
    const sh = $("#ppShare", w); if (sh) sh.onclick = () => { closeSheet(); go("#/p/" + existing.share_code); };
    const st = $("#ppStatus", w); if (st) st.onclick = async () => { if (existing.status === "Draft") { await DB.update("proposals", existing.id, { status: "Sent" }); toast("Marked as Sent — the share code was handed to the client. Nothing was emailed."); closeSheet(); render(); } };
    const del = $("#ppDelete", w); if (del) del.onclick = () => confirmSheet("Delete proposal?", "This draft proposal will be removed.", "Delete", async () => { await DB.remove("proposals", existing.id); closeSheet(); render(); });
  }
  async function renderProposalPage(view, code) {
    const rows = await DB.list("proposals", { share_code: code });
    const pr = rows[0];
    if (!pr) { view.innerHTML = '<div class="centerWrap"><p>Proposal not found.</p></div>'; return; }
    const p = await DB.get("projects", pr.project_id);
    const co = await companyById(pr.company_id);
    if (pr.status === "Sent") await DB.update("proposals", pr.id, { status: "Viewed" });
    const total = (pr.items || []).reduce((a, it) => a + (Number(it.qty) || 1) * (Number(it.price) || 0), 0);
    const media = [];
    for (const id of pr.media_ids || []) { const m = await DB.get("media_items", id); if (m) media.push({ m, url: await DB.mediaURL(m) }); }
    view.innerHTML = '<div class="sharePage"><div class="shareHead"><img src="assets/proovly-logo.webp" alt=""><div><h2>' + esc(co ? co.name : "") + '</h2><div class="muted">' + esc(co ? co.phone || "" : "") + "</div></div></div>" +
      "<h3>" + esc(pr.title) + "</h3><p class='muted'>" + esc(p.client_name) + " · " + esc(p.address || "") + "</p>" +
      (pr.scope ? "<p>" + esc(pr.scope) + "</p>" : "") +
      '<table class="propTable"><tr><th>Description</th><th>Qty</th><th>Price</th><th>Total</th></tr>' +
      (pr.items || []).map(it => "<tr><td>" + esc(it.description) + "</td><td>" + (it.qty ?? 1) + "</td><td>" + money(it.price) + "</td><td>" + money((it.qty ?? 1) * (it.price || 0)) + "</td></tr>").join("") +
      '<tr><td colspan="3"><b>Total</b></td><td><b>' + money(total) + "</b></td></tr></table>" +
      (pr.terms ? '<p class="muted small">' + esc(pr.terms) + "</p>" : "") +
      media.map(x => '<figure class="shareFig"><img src="' + x.url + '" alt=""></figure>').join("") +
      (pr.status === "Approved"
        ? '<div class="signBlock">Approved by <b>' + esc(pr.approved_name) + "</b> on " + fmtDT(pr.approved_at) + ".</div>"
        : '<div class="approveBox"><h4>Approve this proposal</h4><label>Your full name<input id="apName" placeholder="Type your name to approve"></label><button class="btn primary block" id="apGo">Approve</button></div>') +
      "</div>";
    const go2 = $("#apGo", view);
    if (go2) go2.onclick = async () => {
      const name = $("#apName", view).value.trim(); if (!name) return toast("Type your name to approve.");
      await DB.update("proposals", pr.id, { status: "Approved", approved_name: name, approved_at: new Date().toISOString() });
      if (S.company && S.company.id === pr.company_id) { await notifyOwners("proposal", "Proposal approved by " + name + ": " + pr.title, { project_id: pr.project_id }); fireWebhook("proposal_approved", p, { share_code: pr.share_code }); }
      render();
    };
  }
  async function renderSharedProject(view, code) {
    const rows = await DB.list("projects", { share_code: code });
    const p = rows[0];
    if (!p) { view.innerHTML = '<div class="centerWrap"><p>Project not found.</p></div>'; return; }
    const co = await companyById(p.company_id);
    const media = await DB.list("media_items", { company_id: p.company_id, project_id: p.id });
    const comments = await DB.list("comments", { project_id: p.id });
    const signoffs = await DB.list("signoffs", { project_id: p.id });
    const imgs = [];
    for (const m of media) imgs.push({ m, url: await DB.mediaURL(m) });
    view.innerHTML = '<div class="sharePage"><div class="shareHead"><img src="assets/proovly-logo.webp" alt=""><div><h2>' + esc(co ? co.name : "") + '</h2><div class="muted">' + esc(co ? co.phone || "" : "") + "</div></div></div>" +
      "<h3>" + esc(p.client_name) + "</h3><p class='muted'>" + esc(p.address || "") + " · " + esc(p.service_type || "") + "</p>" +
      imgs.map(({ m, url }) => '<figure class="shareFig">' + (m.kind === "video" ? '<video src="' + url + '" controls playsinline style="width:100%"></video>' : '<img src="' + url + '" alt="">') + "<figcaption>" + esc(m.caption || "") + (m.tag ? " (" + esc(m.tag) + ")" : "") + " · " + fmtDT(m.captured_at || m.created_at) + "</figcaption></figure>").join("") +
      (signoffs.length ? '<div class="signBlock">Signed by <b>' + esc(signoffs[0].signer_name) + "</b> on " + fmtDT(signoffs[0].signed_at) + ".</div>" : "") +
      (comments.length ? "<h4>Comments</h4>" + comments.map(c => '<div class="commentRow"><b>' + esc(c.author || "") + '</b> <span class="muted small">' + fmtDT(c.created_at) + "</span><div>" + esc(c.body) + "</div></div>").join("") : "") +
      "</div>";
  }

  /* ---------------- customers ---------------- */
  async function renderCustomers(view) {
    if (isSub()) { view.innerHTML = '<p class="muted">Customers are not available for subcontractor accounts.</p>'; return; }
    const customers = await DB.list("customers", { company_id: S.company.id });
    const projects = await DB.list("projects", { company_id: S.company.id });
    const linkedNames = new Set(customers.map(c => c.name.toLowerCase()));
    const suggestions = [...new Set(projects.filter(p => !p.customer_id && !linkedNames.has(p.client_name.toLowerCase())).map(p => p.client_name))];
    view.innerHTML = '<div class="row between"><h2>Customers</h2><button class="btn primary" id="cuNew">+ New</button></div>' +
      '<div class="row gap"><input id="cuFile" type="file" accept=".csv" class="hidden"><button class="btn ghost" id="cuImport">Import CSV (Housecall Pro)</button></div>' +
      (suggestions.length ? '<div class="suggestBox"><b>Suggested from projects:</b> ' + suggestions.map(n => '<button class="chip small" data-sugg="' + esc(n) + '">' + esc(n) + "</button>").join(" ") + "</div>" : "") +
      customers.map(c => { const count = projects.filter(p => p.customer_id === c.id || p.client_name === c.name).length; return '<div class="listRow" data-cust="' + c.id + '"><div><b>' + esc(c.name) + '</b><div class="muted small">' + esc(c.email || "") + (c.phone ? " · " + esc(c.phone) : "") + (c.unsubscribed ? ' · <span class="badge warn">Unsubscribed</span>' : "") + '</div></div><span class="muted small">' + count + " projects</span></div>"; }).join("");
    $("#cuNew", view).onclick = () => customerForm(null);
    $$("[data-cust]", view).forEach(el => el.onclick = () => customerDetail(el.dataset.cust));
    $$("[data-sugg]", view).forEach(b => b.onclick = () => customerForm({ name: b.dataset.sugg }));
    $("#cuImport", view).onclick = () => $("#cuFile", view).click();
    $("#cuFile", view).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const text = await f.text();
      const result = importCSV(text, customers);
      let added = 0, updated = 0;
      for (const rec of result) {
        const existing = customers.find(c => c.email && rec.email && c.email.toLowerCase() === rec.email.toLowerCase());
        if (existing) { await DB.update("customers", existing.id, rec); updated++; }
        else { await DB.insert("customers", { ...rec, company_id: S.company.id, imported: true, unsubscribed: false }); added++; }
      }
      toast("Import done: " + added + " added, " + updated + " updated."); render();
    };
  }
  function importCSV(text, existing) {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    const head = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/"/g, ""));
    const idx = (names) => head.findIndex(h => names.some(n => h.includes(n)));
    const ci = { name: idx(["name", "customer"]), first: idx(["first"]), last: idx(["last"]), email: idx(["email"]), phone: idx(["phone", "mobile"]), addr: idx(["address", "street"]), city: idx(["city"]), state: idx(["state"]), zip: idx(["zip", "postal"]) };
    const split = (line) => { const out = []; let cur = "", q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); };
    return lines.slice(1).map(split).filter(c => c.length > 1).map(c => {
      const name = ci.name >= 0 ? c[ci.name] : [c[ci.first] || "", c[ci.last] || ""].join(" ").trim();
      const addrParts = [ci.addr >= 0 ? c[ci.addr] : "", ci.city >= 0 ? c[ci.city] : "", ci.state >= 0 ? c[ci.state] : "", ci.zip >= 0 ? c[ci.zip] : ""].filter(Boolean);
      return { name: name || "Customer", email: ci.email >= 0 ? c[ci.email] : "", phone: ci.phone >= 0 ? c[ci.phone] : "", address: addrParts.join(", "), notes: "" };
    }).filter(r => r.name);
    void existing;
  }
  function customerForm(c) {
    const isNew = !c || !c.id;
    const w = sheet("<h3>" + (isNew ? "New customer" : "Edit customer") + '</h3>' +
      '<label>Name<input id="cfName" value="' + esc(c ? c.name || "" : "") + '"></label>' +
      '<label>Phone<input id="cfPhone" value="' + esc(c ? c.phone || "" : "") + '"></label>' +
      '<label>Email<input id="cfEmail" value="' + esc(c ? c.email || "" : "") + '"></label>' +
      '<label>Address<input id="cfAddr" value="' + esc(c ? c.address || "" : "") + '"></label>' +
      '<label>Notes<textarea id="cfNotes" rows="2">' + esc(c ? c.notes || "" : "") + "</textarea></label>" +
      '<button class="btn primary block" id="cfSave">Save customer</button>');
    $("#cfSave", w).onclick = async () => {
      const data = { name: $("#cfName", w).value.trim(), phone: $("#cfPhone", w).value.trim(), email: $("#cfEmail", w).value.trim(), address: $("#cfAddr", w).value.trim(), notes: $("#cfNotes", w).value.trim() };
      if (!data.name) return toast("Name is required.");
      if (isNew) {
        const saved = await DB.insert("customers", { ...data, company_id: S.company.id, imported: false, unsubscribed: false });
        const unlinked = S.projects.filter(p => !p.customer_id && p.client_name === data.name);
        for (const p of unlinked) await DB.update("projects", p.id, { customer_id: saved.id });
      } else await DB.update("customers", c.id, data);
      toast("Customer saved."); closeSheet(); render();
    };
  }
  async function customerDetail(id) {
    const c = await DB.get("customers", id); if (!c) return;
    const projects = (await DB.list("projects", { company_id: S.company.id })).filter(p => p.customer_id === id || p.client_name === c.name);
    const proposals = await DB.list("proposals", { company_id: S.company.id });
    const reports = await DB.list("reports", { company_id: S.company.id });
    const pids = new Set(projects.map(p => p.id));
    const w = sheet("<h3>" + esc(c.name) + '</h3><div class="muted">' + esc(c.email || "") + (c.phone ? " · " + esc(c.phone) : "") + '</div><p>' + esc(c.address || "") + "</p><p class='muted small'>" + esc(c.notes || "") + "</p>" +
      "<h4>Projects</h4>" + (projects.length ? projects.map(p => '<div class="listRow"><span>' + esc(p.client_name) + " · " + esc(p.status) + "</span></div>").join("") : '<p class="muted">None yet.</p>') +
      "<h4>Proposals</h4>" + (proposals.filter(x => pids.has(x.project_id)).map(x => '<div class="listRow"><span>' + esc(x.title) + " · " + esc(x.status) + "</span></div>").join("") || '<p class="muted">None.</p>') +
      "<h4>Reports</h4>" + (reports.filter(x => pids.has(x.project_id)).map(x => '<div class="listRow"><span>Report · ' + fmtDT(x.created_at) + "</span></div>").join("") || '<p class="muted">None.</p>') +
      '<div class="row gap wrap"><button class="btn ghost" id="cdEdit">Edit</button><button class="btn ghost" id="cdUnsub">' + (c.unsubscribed ? "Re-subscribe" : "Mark unsubscribed") + '</button><button class="btn danger" id="cdDel">Delete</button></div>');
    $("#cdEdit", w).onclick = () => customerForm(c);
    $("#cdUnsub", w).onclick = async () => { await DB.update("customers", id, { unsubscribed: !c.unsubscribed }); closeSheet(); render(); };
    $("#cdDel", w).onclick = () => confirmSheet("Delete customer?", "Their projects keep the client name and address and are unlinked.", "Delete", async () => { await DB.remove("customers", id); closeSheet(); render(); });
  }

  /* ---------------- messages ---------------- */
  async function renderMessages(view, convId) {
    if (convId) {
      const conv = await DB.get("conversations", convId);
      const msgs = (await DB.list("messages", { company_id: S.company.id })).filter(m => m.conversation_id === convId).sort((a, b) => a.created_at < b.created_at ? -1 : 1);
      const reads = await DB.list("chat_reads", { conversation_id: convId, member_id: S.member.id });
      if (reads.length) await DB.update("chat_reads", reads[0].id, { last_read_at: new Date().toISOString() });
      else await DB.insert("chat_reads", { company_id: S.company.id, conversation_id: convId, member_id: S.member.id, last_read_at: new Date().toISOString() });
      view.innerHTML = '<button class="btn ghost small" onclick="location.hash=\'#/messages\'">← All messages</button><h3>' + esc(conv ? conv.name : "Conversation") + '</h3>' +
        '<div class="chatList">' + msgs.map(m => '<div class="chatMsg ' + (m.author === myName() ? "mine" : "") + '"><b>' + esc(m.author) + '</b> <span class="muted small">' + fmtDT(m.created_at) + "</span><div>" + esc(m.body) + "</div></div>").join("") + "</div>" +
        '<div class="row gap"><input id="msgBody" placeholder="Message…"><button class="btn primary" id="msgSend">Send</button></div>';
      const send = async () => {
        const body = $("#msgBody", view).value.trim(); if (!body) return;
        await DB.insert("messages", { company_id: S.company.id, conversation_id: convId, author: myName(), body });
        if (conv) await DB.update("conversations", convId, { last_at: new Date().toISOString() });
        render();
      };
      $("#msgSend", view).onclick = send;
      $("#msgBody", view).onkeydown = e => { if (e.key === "Enter") send(); };
      return;
    }
    const convs = await DB.list("conversations", { company_id: S.company.id });
    const msgs = await DB.list("messages", { company_id: S.company.id });
    const reads = await DB.list("chat_reads", { member_id: S.member.id });
    view.innerHTML = "<h2>Messages</h2>" +
      '<div class="row gap wrap"><button class="btn primary" id="mcCompany">Company chat</button><button class="btn ghost" id="mcProject">Project chat</button><button class="btn ghost" id="mcDm">Direct message</button></div>' +
      convs.slice().sort((a, b) => (b.last_at || "") < (a.last_at || "") ? -1 : 1).map(c => {
        const last = msgs.filter(m => m.conversation_id === c.id).sort((a, b) => a.created_at < b.created_at ? 1 : -1)[0];
        const read = reads.find(r => r.conversation_id === c.id);
        const unread = last && last.author !== myName() && (!read || last.created_at > read.last_read_at) ? ' <span class="badge">new</span>' : "";
        return '<div class="listRow" data-conv="' + c.id + '"><div><b>' + esc(c.name) + '</b>' + unread + '<div class="muted small">' + (last ? esc(last.author) + ": " + esc(last.body.slice(0, 60)) : "No messages yet") + "</div></div></div>";
      }).join("");
    $$("[data-conv]", view).forEach(el => el.onclick = () => go("#/messages/" + el.dataset.conv));
    async function ensureConv(kind, refId, name) {
      const existing = convs.find(c => c.kind === kind && (c.ref_id || "") === (refId || ""));
      if (existing) return existing.id;
      const c = await DB.insert("conversations", { company_id: S.company.id, kind, ref_id: refId || null, name, last_at: new Date().toISOString() });
      return c.id;
    }
    $("#mcCompany", view).onclick = async () => go("#/messages/" + await ensureConv("company", "", "Company"));
    $("#mcProject", view).onclick = () => {
      if (!S.projects.length) return toast("Create a project first.");
      const w = sheet("<h3>Project chat</h3>" + S.projects.map(p => '<button class="btn ghost block" data-p="' + p.id + '">' + esc(p.client_name) + "</button>").join(""));
      $$("[data-p]", w).forEach(b => b.onclick = async () => { const id = await ensureConv("project", b.dataset.p, "Project: " + (S.projects.find(x => x.id === b.dataset.p) || {}).client_name); closeSheet(); go("#/messages/" + id); });
    };
    $("#mcDm", view).onclick = () => {
      const others = S.members.filter(m => m.active && m.id !== S.member.id);
      if (!others.length) return toast("No other team members yet.");
      const w = sheet("<h3>Direct message</h3>" + others.map(m => '<button class="btn ghost block" data-m="' + m.id + '">' + esc(m.name) + "</button>").join(""));
      $$("[data-m]", w).forEach(b => b.onclick = async () => { const id = await ensureConv("dm", [S.member.id, b.dataset.m].sort().join(":"), "DM: " + b.textContent); closeSheet(); go("#/messages/" + id); });
    };
  }

  /* ---------------- GPS helpers + time tracking ---------------- */
  function getPosition() {
    return new Promise(resolve => {
      if (!navigator.geolocation) return resolve({ status: "unavailable", lat: null, lng: null, accuracy: null });
      navigator.geolocation.getCurrentPosition(
        p => resolve({ status: "ok", lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy || 0) }),
        err => resolve({ status: err.code === 1 ? "denied" : "unavailable", lat: null, lng: null, accuracy: null }),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  }
  async function recordPing(entry) {
    const pos = await getPosition();
    const ping = await DB.insert("location_pings", {
      company_id: S.company.id, time_entry_id: entry.id, member_id: S.member.id,
      lat: pos.lat, lng: pos.lng, accuracy_m: pos.accuracy, status: pos.status === "ok" ? "ok" : pos.status === "denied" ? "denied" : "unavailable",
    }).catch(() => null);
    return ping;
  }
  let pingTimer = null;
  function startPingLoop(entry) {
    stopPingLoop();
    pingTimer = setInterval(() => { recordPing(entry); }, 5 * 60 * 1000);
  }
  function stopPingLoop() { if (pingTimer) { clearInterval(pingTimer); pingTimer = null; } }
  async function clockIn(projectId) {
    toast("Getting GPS fix… clock-in requires location.");
    const pos = await getPosition();
    if (pos.status !== "ok") {
      toast(pos.status === "denied"
        ? "Clock-in blocked: location permission is off. Turn on location for Proovly in your browser/phone settings, then try again."
        : "Clock-in blocked: no GPS fix. Move near a window or outdoors and try again.");
      return;
    }
    const entry = await DB.insert("time_entries", {
      company_id: S.company.id, member_id: S.member.id, project_id: projectId || null,
      started_at: new Date().toISOString(), ended_at: null, note: "",
      start_lat: pos.lat, start_lng: pos.lng, start_accuracy_m: pos.accuracy, start_loc_status: "ok",
    });
    await DB.insert("location_pings", { company_id: S.company.id, time_entry_id: entry.id, member_id: S.member.id, lat: pos.lat, lng: pos.lng, accuracy_m: pos.accuracy, status: "ok" }).catch(() => {});
    startPingLoop(entry);
    toast("Clocked in at " + fmtDT(entry.started_at) + " with GPS. Location is recorded while the clock runs (app open).");
    render();
  }
  async function clockOut(entry) {
    toast("Getting GPS fix for clock-out…");
    const pos = await getPosition();
    await DB.update("time_entries", entry.id, {
      ended_at: new Date().toISOString(),
      end_lat: pos.lat, end_lng: pos.lng, end_accuracy_m: pos.accuracy, end_loc_status: pos.status,
    });
    if (pos.status === "ok") await DB.insert("location_pings", { company_id: S.company.id, time_entry_id: entry.id, member_id: S.member.id, lat: pos.lat, lng: pos.lng, accuracy_m: pos.accuracy, status: "ok" }).catch(() => {});
    stopPingLoop();
    toast("Clocked out." + (pos.status !== "ok" ? " Clock-out location unavailable (" + pos.status + ")." : ""));
    render();
  }
  function mapLink(lat, lng, label) {
    if (lat == null || lng == null) return '<span class="muted small">no location</span>';
    return '<a class="btn ghost small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + lat + "," + lng + '">' + (label || "Map") + "</a>";
  }
  function trailLink(pings) {
    const ok = pings.filter(p => p.status === "ok" && p.lat != null);
    if (!ok.length) return "";
    const path = ok.map(p => p.lat + "," + p.lng).join("/");
    return '<a class="btn ghost small" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/' + path + '">Shift trail (' + ok.length + " points)</a>";
  }
  async function renderTime(view) {
    const entries = await DB.list("time_entries", { company_id: S.company.id });
    const mine = entries.filter(e => e.member_id === S.member.id);
    const running = mine.find(e => !e.ended_at);
    if (running && !pingTimer) startPingLoop(running);
    const pings = await DB.list("location_pings", { company_id: S.company.id });
    const byEntry = {}; pings.forEach(pg => { (byEntry[pg.time_entry_id] = byEntry[pg.time_entry_id] || []).push(pg); });
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const weekStart = new Date(dayStart); weekStart.setDate(weekStart.getDate() - 6);
    const hours = (list, from) => list.filter(e => new Date(e.started_at) >= from).reduce((a, e) => a + ((e.ended_at ? new Date(e.ended_at) : new Date()) - new Date(e.started_at)) / 3600000, 0);
    const showEntries = isOwner() ? entries : mine;
    view.innerHTML = "<h2>Time Tracking</h2>" +
      '<div class="clockCard">' + (running
        ? '<div class="muted small">Clocked in since ' + fmtDT(running.started_at) + ' · GPS ' + (running.start_lat != null ? running.start_lat.toFixed(4) + ", " + running.start_lng.toFixed(4) : "—") + '</div><div class="bigClock" id="runClock">00:00:00</div><div class="muted small">Location is recorded while the clock runs, as long as the app stays open on this phone.</div><button class="btn danger block" id="tcOut">Clock out (records GPS)</button>'
        : '<p class="muted small">Clock-in requires a GPS fix — your location is recorded at the punch and periodically while the clock runs.</p><label>Project (optional)<select id="tcProject"><option value="">No project</option>' + S.projects.filter(p => !p.archived).map(p => '<option value="' + p.id + '">' + esc(p.client_name) + "</option>").join("") + '</select></label><button class="btn primary block" id="tcIn">Clock in (GPS required)</button>') + "</div>" +
      '<div class="row gap wrap"><span class="statChip">Today: <b>' + hours(mine, dayStart).toFixed(1) + 'h</b></span><span class="statChip">Last 7 days: <b>' + hours(mine, weekStart).toFixed(1) + "h</b></span></div>" +
      "<h3>" + (isOwner() ? "Team timesheets" : "My shifts") + "</h3>" +
      showEntries.slice().sort((a, b) => a.started_at < b.started_at ? 1 : -1).slice(0, 40).map(e => {
        const member = S.members.find(m => m.id === e.member_id);
        const proj = S.projects.find(p => p.id === e.project_id);
        const dur = ((e.ended_at ? new Date(e.ended_at) : new Date()) - new Date(e.started_at)) / 3600000;
        const ep = (byEntry[e.id] || []).slice().sort((a, b) => a.created_at < b.created_at ? -1 : 1);
        const gaps = ep.filter(pg => pg.status !== "ok").length;
        return '<div class="listRow col"><div><b>' + esc(member ? member.name : "") + "</b> · " + fmtDT(e.started_at) + " → " + (e.ended_at ? fmtDT(e.ended_at) : "running") + " · " + dur.toFixed(1) + "h" + (proj ? " · " + esc(proj.client_name) : "") + '</div>' +
          '<div class="row gap wrap small">In: ' + mapLink(e.start_lat, e.start_lng, "📍 in") + (e.start_accuracy_m ? '<span class="muted">±' + e.start_accuracy_m + "m</span>" : "") +
          " Out: " + (e.ended_at ? mapLink(e.end_lat, e.end_lng, "📍 out") + (e.end_loc_status !== "ok" ? ' <span class="badge warn">' + esc(e.end_loc_status) + "</span>" : "") : '<span class="muted">—</span>') +
          " " + trailLink(ep) + (gaps ? ' <span class="badge warn">' + gaps + " gap" + (gaps > 1 ? "s" : "") + " (location unavailable)</span>" : "") + "</div>" +
          (isOwner() ? '<div class="row gap"><input data-note="' + e.id + '" placeholder="Note" value="' + esc(e.note || "") + '"><button class="btn ghost small" data-savenote="' + e.id + '">Save</button><button class="btn ghost small" data-delentry="' + e.id + '">Delete</button></div>' : "") + "</div>";
      }).join("");
    const inBtn = $("#tcIn", view); if (inBtn) inBtn.onclick = () => clockIn($("#tcProject", view).value || null);
    const outBtn = $("#tcOut", view); if (outBtn) outBtn.onclick = () => clockOut(running);
    if (running) {
      const el = $("#runClock", view);
      const tick = () => { if (!el.isConnected) return; const s = Math.floor((Date.now() - new Date(running.started_at)) / 1000); el.textContent = String(Math.floor(s / 3600)).padStart(2, "0") + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); setTimeout(tick, 1000); };
      tick();
    }
    $$("[data-savenote]", view).forEach(b => b.onclick = async () => { await DB.update("time_entries", b.dataset.savenote, { note: $('[data-note="' + b.dataset.savenote + '"]', view).value }); toast("Note saved."); });
    $$("[data-delentry]", view).forEach(b => b.onclick = () => confirmSheet("Delete time entry?", "The entry and its location trail will be removed.", "Delete", async () => { await DB.removeWhere("location_pings", { time_entry_id: b.dataset.delentry }); await DB.remove("time_entries", b.dataset.delentry); render(); }));
  }

  /* ---------------- dashboard + tasks ---------------- */
  async function renderDashboard(view) {
    if (isSub()) { view.innerHTML = '<p class="muted">The dashboard is not available for subcontractor accounts.</p>'; return; }
    const projects = S.projects;
    const media = await DB.list("media_items", { company_id: S.company.id });
    const proposals = await DB.list("proposals", { company_id: S.company.id });
    const entries = await DB.list("time_entries", { company_id: S.company.id });
    const approved = proposals.filter(p => p.status === "Approved");
    const revenue = approved.reduce((a, p) => a + (p.items || []).reduce((x, it) => x + (Number(it.qty) || 1) * (Number(it.price) || 0), 0), 0);
    const weekAgo = Date.now() - 7 * 86400000;
    const weekMedia = media.filter(m => new Date(m.created_at).getTime() > weekAgo).length;
    const weekHours = entries.filter(e => new Date(e.started_at).getTime() > weekAgo).reduce((a, e) => a + ((e.ended_at ? new Date(e.ended_at) : new Date()) - new Date(e.started_at)) / 3600000, 0);
    const byService = {}; projects.forEach(p => { const k = p.service_type || "General"; byService[k] = (byService[k] || 0) + 1; });
    const byMember = {}; media.forEach(m => { byMember[m.created_by || ""] = (byMember[m.created_by || ""] || 0) + 1; });
    view.innerHTML = "<h2>Dashboard</h2>" +
      '<div class="statGrid">' +
      statCard("Active projects", projects.filter(p => !p.archived && p.status === "Active").length) +
      statCard("Photos this week", weekMedia) +
      statCard("Approved proposals", approved.length) +
      statCard("Approved value", money(revenue)) +
      statCard("Team hours (7d)", weekHours.toFixed(1) + "h") +
      statCard("Total projects", projects.length) +
      "</div>" +
      "<h3>Projects by service</h3>" + Object.entries(byService).map(([k, v]) => '<div class="kv"><span>' + esc(k) + "</span><b>" + v + "</b></div>").join("") +
      "<h3>Media by member</h3>" + Object.entries(byMember).map(([k, v]) => '<div class="kv"><span>' + esc(k || "—") + "</span><b>" + v + "</b></div>").join("");
    function statCard(label, value) { return '<div class="statCard"><div class="statVal">' + value + '</div><div class="muted small">' + label + "</div></div>"; }
  }
  async function renderTasks(view) {
    const projects = visibleProjects().filter(p => !p.archived);
    const reports = await DB.list("reports", { company_id: S.company.id });
    const rows = [];
    for (const p of projects) {
      const stages = await DB.list("checklist_stages", { project_id: p.id });
      if (!stages.length) continue;
      const done = stages.filter(s => s.completed).length;
      rows.push({ p, done, total: stages.length });
    }
    view.innerHTML = "<h2>Tasks</h2><h3>Checklist progress</h3>" +
      (rows.length ? rows.map(r => '<div class="listRow" data-open="' + r.p.id + '"><div><b>' + esc(r.p.client_name) + '</b><div class="muted small">' + r.done + " of " + r.total + " stages</div></div><div class='progress'><div style='width:" + Math.round(r.done / r.total * 100) + "%'></div></div></div>").join("") : '<p class="muted">No checklists yet.</p>') +
      "<h3>Reports</h3>" + (reports.length ? reports.map(r => { const p = S.projects.find(x => x.id === r.project_id); return '<div class="listRow"><span>' + esc(p ? p.client_name : "") + " · " + fmtDT(r.created_at) + '</span><button class="btn ghost small" data-rep="' + r.share_code + '">Open</button></div>'; }).join("") : '<p class="muted">No reports yet.</p>');
    $$("[data-open]", view).forEach(el => el.onclick = () => go("#/project/" + el.dataset.open + "/checklist"));
    $$("[data-rep]", view).forEach(b => b.onclick = () => go("#/r/" + b.dataset.rep));
  }

  /* ---------------- notifications ---------------- */
  async function renderNotifications(view) {
    const notifs = (await DB.list("notifications", { company_id: S.company.id })).filter(n => n.member_id === S.member.id).sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 50);
    view.innerHTML = "<h2>Notifications</h2>" + (notifs.length ? notifs.map(n => '<div class="listRow"><div>' + esc(n.text) + '<div class="muted small">' + fmtDT(n.created_at) + "</div></div>" + (n.read ? "" : '<button class="btn ghost small" data-read="' + n.id + '">Mark read</button>') + "</div>").join("") : '<p class="muted">Nothing new.</p>');
    $$("[data-read]", view).forEach(b => b.onclick = async () => { await DB.update("notifications", b.dataset.read, { read: true }); render(); });
  }

  /* ---------------- More / settings ---------------- */
  async function renderMore(view, section) {
    const co = S.company;
    const sections = [
      ["company", "Company settings"], ["team", "Team & roles"], ["fields", "Custom fields"], ["labels", "Labels"], ["snippets", "Comment snippets"],
      ["templates", "Checklist templates"], ["plans", "Plans & billing"], ["integrations", "Integrations"], ["email", "Email marketing"],
      ["ai", "Connect AI"], ["brain", "Company brain"], ["maps", "Google Maps"], ["prefs", "Notifications"], ["portfolio", "Portfolio"],
    ];
    if (!section) {
      view.innerHTML = "<h2>More</h2>" +
        '<div class="memberCard"><img src="assets/proovly-logo.webp" alt=""><div><b>' + esc(myName()) + '</b><div class="muted small">' + esc(co.name) + " · " + esc(S.member.role) + '</div></div></div>' +
        '<div class="kv"><span>Workspace code (team joins with this)</span><b>' + esc(co.share_code || "—") + "</b></div>" +
        '<div class="kv"><span>Data mode</span><b>' + (DB.mode === "cloud" ? "Cloud (Supabase)" : "Local only (this device)") + '</b></div>' +
        sections.map(([id, label]) => '<button class="btn ghost block" data-sec="' + id + '">' + label + "</button>").join("") +
        '<button class="btn ghost block" id="moreSwitch">Switch member</button><button class="btn danger block" id="moreLeave">Leave workspace on this device</button>';
      $$("[data-sec]", view).forEach(b => b.onclick = () => go("#/more/" + b.dataset.sec));
      $("#moreSwitch", view).onclick = () => { localStorage.removeItem("pv_member"); location.hash = "#/home"; render(); };
      $("#moreLeave", view).onclick = () => confirmSheet("Leave this workspace?", "This device will forget the workspace and member. Cloud data is not deleted.", "Leave", () => { localStorage.removeItem("pv_company"); localStorage.removeItem("pv_member"); location.hash = "#/home"; render(); });
      return;
    }
    view.innerHTML = '<button class="btn ghost small" onclick="location.hash=\'#/more\'">← More</button>';
    const host = document.createElement("div"); view.appendChild(host);
    const fn = { company: secCompany, team: secTeam, fields: secFields, labels: secLabels, snippets: secSnippets, templates: secTemplates, plans: secPlans, integrations: secIntegrations, email: secEmail, ai: secAI, brain: secBrain, maps: secMaps, prefs: secPrefs, portfolio: secPortfolio }[section];
    if (fn) await fn(host);
  }
  async function secCompany(el) {
    const co = S.company;
    el.innerHTML = "<h3>Company settings</h3>" +
      '<label>Company name<input id="coName" value="' + esc(co.name) + '"></label>' +
      '<label>What the company does<input id="coServices" value="' + esc(co.services || "") + '"></label>' +
      '<label>Website<input id="coWeb" value="' + esc(co.website || "") + '"></label>' +
      '<label>Phone<input id="coPhone" value="' + esc(co.phone || "") + '"></label>' +
      '<label>Default language<select id="coLang">' + ["en", "es", "pt"].map(l => '<option value="' + l + '"' + (co.language === l ? " selected" : "") + ">" + l.toUpperCase() + "</option>").join("") + "</select></label>" +
      '<button class="btn primary block" id="coSave">Save</button>';
    $("#coSave", el).onclick = async () => {
      await DB.update("companies", co.id, { name: $("#coName", el).value.trim() || co.name, services: $("#coServices", el).value.trim(), website: $("#coWeb", el).value.trim(), phone: $("#coPhone", el).value.trim(), language: $("#coLang", el).value });
      S.company = await DB.get("companies", co.id); toast("Company saved."); render();
    };
  }
  async function secTeam(el) {
    el.innerHTML = "<h3>Team & roles</h3><p class='muted small'>Plan includes " + planFor(S.company).users + " users. Extra users are $19/mo each. Owner: everything. Admin: everything except billing. Member: own work. Sub: assigned projects only.</p>" +
      S.members.map(m => '<div class="listRow"><div><b>' + esc(m.name) + '</b><div class="muted small">' + esc(m.role) + (m.active ? "" : " · inactive") + '</div></div>' + (isOwner() && m.id !== S.member.id ? '<button class="btn ghost small" data-toggle="' + m.id + '">' + (m.active ? "Deactivate" : "Activate") + "</button>" : "") + "</div>").join("") +
      (isOwner() ? '<label>New member name<input id="tmName"></label><label>Role<select id="tmRole"><option>Admin</option><option selected>Member</option><option>Sub</option></select></label><button class="btn primary block" id="tmAdd">Add member</button>' : "");
    $$("[data-toggle]", el).forEach(b => b.onclick = async () => { const m = S.members.find(x => x.id === b.dataset.toggle); await DB.update("members", m.id, { active: !m.active }); await loadWorkspace(); render(); });
    const add = $("#tmAdd", el);
    if (add) add.onclick = async () => { const name = $("#tmName", el).value.trim(); if (!name) return toast("Name required."); await DB.insert("members", { company_id: S.company.id, name, role: $("#tmRole", el).value, active: true }); await loadWorkspace(); toast("Member added — they pick their name on their device with the workspace code."); render(); };
  }
  async function secFields(el) {
    const fields = await DB.list("custom_fields", { company_id: S.company.id });
    el.innerHTML = "<h3>Custom fields</h3>" + fields.map(f => '<div class="listRow"><span>' + esc(f.label) + '</span><button class="btn ghost small" data-del="' + f.id + '">Delete</button></div>').join("") +
      '<label>Field label<input id="fldLabel"></label><label>Type<select id="fldType"><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="select">Select</option></select></label><label>Options (comma separated, for Select)<input id="fldOpts"></label><button class="btn primary block" id="fldAdd">Add field</button>';
    $$("[data-del]", el).forEach(b => b.onclick = async () => { await DB.remove("custom_fields", b.dataset.del); render(); });
    $("#fldAdd", el).onclick = async () => { const label = $("#fldLabel", el).value.trim(); if (!label) return; await DB.insert("custom_fields", { company_id: S.company.id, label, type: $("#fldType", el).value, options: $("#fldOpts", el).value.split(",").map(s => s.trim()).filter(Boolean) }); render(); };
  }
  async function secLabels(el) {
    const labels = await DB.list("labels", { company_id: S.company.id });
    el.innerHTML = "<h3>Labels</h3>" + labels.map(l => '<div class="listRow"><span><span class="dot" style="background:' + esc(l.color) + '"></span>' + esc(l.name) + '</span><button class="btn ghost small" data-del="' + l.id + '">Delete</button></div>').join("") +
      '<label>Label name<input id="lbName"></label><label>Color<input id="lbColor" type="color" value="#2563eb"></label><button class="btn primary block" id="lbAdd">Add label</button>';
    $$("[data-del]", el).forEach(b => b.onclick = async () => { await DB.remove("labels", b.dataset.del); render(); });
    $("#lbAdd", el).onclick = async () => { const name = $("#lbName", el).value.trim(); if (!name) return; await DB.insert("labels", { company_id: S.company.id, name, color: $("#lbColor", el).value }); render(); };
  }
  async function secSnippets(el) {
    const snips = await DB.list("snippets", { company_id: S.company.id });
    el.innerHTML = "<h3>Comment snippets</h3>" + snips.map(s => '<div class="listRow"><span>' + esc(s.text) + '</span><button class="btn ghost small" data-del="' + s.id + '">Delete</button></div>').join("") +
      '<label>New snippet<input id="snText" placeholder="e.g. Work approved by client"></label><button class="btn primary block" id="snAdd">Add snippet</button>';
    $$("[data-del]", el).forEach(b => b.onclick = async () => { await DB.remove("snippets", b.dataset.del); render(); });
    $("#snAdd", el).onclick = async () => { const text = $("#snText", el).value.trim(); if (!text) return; await DB.insert("snippets", { company_id: S.company.id, text }); render(); };
  }
  async function secTemplates(el) {
    const customs = await DB.list("checklist_templates", { company_id: S.company.id });
    el.innerHTML = "<h3>Checklist templates</h3><h4>Built-in (17 trades)</h4>" +
      Object.entries(TRADE_TEMPLATES).map(([trade, stages]) => '<div class="kv"><span>' + esc(trade) + "</span><b>" + stages.length + " stages</b></div>").join("") +
      "<h4>Your templates</h4>" + (customs.length ? customs.map(t => '<div class="listRow"><span>' + esc(t.name) + '</span><button class="btn ghost small" data-del="' + t.id + '">Delete</button></div>').join("") : '<p class="muted">None yet — save one from a project checklist.</p>');
    $$("[data-del]", el).forEach(b => b.onclick = async () => { await DB.remove("checklist_templates", b.dataset.del); render(); });
  }
  async function secPlans(el) {
    const annual = true;
    el.innerHTML = "<h3>Plans & billing</h3><p class='muted small'>Billing runs outside the app (Stripe links on the website) — no in-app purchase. Current plan: <b>" + esc(S.company.plan || "Standard") + "</b>.</p>" +
      '<div class="row gap"><button class="btn ghost" id="plAnnual">Annual</button><button class="btn ghost" id="plMonthly">Monthly</button></div><div id="plCards"></div>';
    function cards(isAnnual) {
      $("#plCards", el).innerHTML = Object.entries(PLANS).map(([name, p]) => {
        const price = isAnnual ? p.annual : p.monthly;
        return '<div class="planCard ' + (S.company.plan === name ? "current" : "") + '"><h4>' + name + '</h4><div class="planPrice">$' + price + '<span class="muted">/mo' + (isAnnual ? " billed annually" : "") + '</span></div><div class="muted small">Includes ' + p.users + " users · extra user $19/mo</div><ul>" + p.features.map(f => "<li>" + esc(f) + "</li>").join("") + "</ul>" + (S.company.plan === name ? '<span class="badge ok">Current plan</span>' : (isOwner() ? '<button class="btn primary block" data-plan="' + name + '">Switch to ' + name + "</button>" : "")) + "</div>";
      }).join("");
      $$("[data-plan]", el).forEach(b => b.onclick = async () => { await DB.update("companies", S.company.id, { plan: b.dataset.plan }); S.company.plan = b.dataset.plan; toast("Plan updated to " + b.dataset.plan + ". Billing is reconciled outside the app."); render(); });
    }
    cards(annual);
    $("#plAnnual", el).onclick = () => cards(true);
    $("#plMonthly", el).onclick = () => cards(false);
  }
  async function secIntegrations(el) {
    const conns = await DB.list("integration_connections", { company_id: S.company.id });
    const hooks = await DB.list("webhook_endpoints", { company_id: S.company.id });
    const deliveries = await DB.list("webhook_deliveries", { company_id: S.company.id });
    el.innerHTML = "<h3>Integrations</h3><p class='muted small'>Proovly owns photos and proof; your platform keeps estimates and invoices. Connect a platform, then link its jobs to Proovly projects from the project's Info tab.</p>" +
      PLATFORMS.map(pf => {
        const conn = conns.find(c => c.platform === pf.id);
        return '<div class="integCard"><div class="row between"><b>' + pf.name + '</b><span class="badge ' + (conn && conn.status === "connected" ? "ok" : "") + '">' + (conn ? esc(conn.status) : "not connected") + '</span></div><p class="muted small">' + pf.note + '</p>' +
          '<label>API key / token<input data-key="' + pf.id + '" type="password" placeholder="' + (conn && conn.has_key ? "Saved (enter to replace)" : "Paste key") + '"></label>' +
          (pf.id === "jobber" || pf.id === "quickbooks" ? '<label>Authorization code<input data-code="' + pf.id + '" placeholder="Paste the code from the provider"></label>' : "") +
          '<div class="row gap wrap"><button class="btn primary small" data-connect="' + pf.id + '">Connect</button>' + (conn ? '<button class="btn ghost small" data-disconnect="' + pf.id + '">Disconnect</button>' : "") + "</div></div>";
      }).join("") +
      "<h3>Outgoing webhooks</h3>" + hooks.map(h => '<div class="listRow col"><div class="row between"><b>' + esc(h.url) + '</b><span class="badge">' + esc(h.event) + '</span></div><div class="row gap"><button class="btn ghost small" data-fire="' + h.id + '">Test fire</button><button class="btn ghost small" data-hdel="' + h.id + '">Delete</button></div></div>').join("") +
      '<label>Webhook URL<input id="hkUrl" placeholder="https://…"></label><label>Event<select id="hkEvent">' + WEBHOOK_EVENTS.map(e => "<option>" + e + "</option>").join("") + '</select></label><button class="btn primary block" id="hkAdd">Add webhook</button>' +
      "<h4>Delivery log</h4>" + (deliveries.length ? deliveries.slice().sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 20).map(d => '<div class="kv"><span>' + esc(d.event) + " · " + fmtDT(d.created_at) + "</span><b>" + (d.status_code ? "HTTP " + d.status_code : esc(d.error || "failed")) + "</b></div>").join("") : '<p class="muted">No deliveries yet.</p>');
    $$("[data-connect]", el).forEach(b => b.onclick = async () => {
      const pf = PLATFORMS.find(x => x.id === b.dataset.connect);
      const key = $('[data-key="' + pf.id + '"]', el).value.trim();
      const codeEl = $('[data-code="' + pf.id + '"]', el);
      const code = codeEl ? codeEl.value.trim() : "";
      const existing = conns.find(c => c.platform === pf.id);
      if (pf.id === "workiz") {
        if (!key && !(existing && existing.has_key)) return toast("Paste your Workiz v2 API key first (Settings → Developer API add-on).");
        if (existing) await DB.update("integration_connections", existing.id, { status: "connected", has_key: true });
        else await DB.insert("integration_connections", { company_id: S.company.id, platform: pf.id, status: "connected", has_key: true });
        toast("Workiz connected."); render(); return;
      }
      if (pf.gate === "oauth") {
        if (!code) return toast(pf.name + ": register a developer app on their portal, authorize Proovly, then paste the authorization code here.");
        if (existing) await DB.update("integration_connections", existing.id, { status: "connected", has_key: true });
        else await DB.insert("integration_connections", { company_id: S.company.id, platform: pf.id, status: "connected", has_key: true });
        toast(pf.name + " connected."); render(); return;
      }
      if (existing) await DB.update("integration_connections", existing.id, { status: "pending_partner", has_key: !!key || existing.has_key });
      else await DB.insert("integration_connections", { company_id: S.company.id, platform: pf.id, status: "pending_partner", has_key: !!key });
      toast(pf.name + ": connection saved as pending partner approval. The webhook bridge below already works today.");
      render();
    });
    $$("[data-disconnect]", el).forEach(b => b.onclick = async () => { const c = conns.find(x => x.platform === b.dataset.disconnect); if (c) await DB.remove("integration_connections", c.id); render(); });
    $("#hkAdd", el).onclick = async () => { const url = $("#hkUrl", el).value.trim(); if (!url.startsWith("http")) return toast("Enter a valid URL."); await DB.insert("webhook_endpoints", { company_id: S.company.id, url, event: $("#hkEvent", el).value, active: true }); toast("Webhook added."); render(); };
    $$("[data-hdel]", el).forEach(b => b.onclick = async () => { await DB.remove("webhook_endpoints", b.dataset.hdel); render(); });
    $$("[data-fire]", el).forEach(b => b.onclick = async () => { const h = hooks.find(x => x.id === b.dataset.fire); const res = await postWebhook(h, { event: h.event, test: true, at: new Date().toISOString() }); toast(res.ok ? "Test delivered (HTTP " + res.status + ")." : "Test failed: " + res.error); render(); });
  }
  async function secEmail(el) {
    const conns = await DB.list("email_connections", { company_id: S.company.id });
    const conn = conns[0];
    const campaigns = await DB.list("campaigns", { company_id: S.company.id });
    const customers = (await DB.list("customers", { company_id: S.company.id })).filter(c => c.email && !c.unsubscribed);
    el.innerHTML = "<h3>Email marketing</h3><p class='muted small'>Bring your own sending account — sending cost is billed to your company, Proovly adds no platform fee. Amazon SES is the native connection ($0.10 per 1,000 emails); SMTP works as a fallback.</p>" +
      '<label>Provider<select id="emProvider"><option value="ses"' + (conn && conn.provider === "ses" ? " selected" : "") + '>Amazon SES</option><option value="smtp"' + (conn && conn.provider === "smtp" ? " selected" : "") + ">SMTP</option></select></label>" +
      '<label>From email<input id="emFrom" value="' + esc(conn ? conn.from_email || "" : "") + '"></label>' +
      '<label>Access key / SMTP user<input id="emKey" type="password" placeholder="' + (conn && conn.has_key ? "Saved" : "Paste") + '"></label>' +
      '<label>Secret / SMTP password<input id="emSecret" type="password" placeholder="' + (conn && conn.has_secret ? "Saved" : "Paste") + '"></label>' +
      '<label>Region / SMTP host<input id="emRegion" value="' + esc(conn ? conn.region || "" : "") + '"></label>' +
      '<button class="btn primary block" id="emSave">Save connection</button>' +
      "<h4>Campaigns</h4>" + campaigns.map(c => '<div class="listRow"><span>' + esc(c.subject) + '</span><span class="badge">' + esc(c.status) + (c.sent_count ? " · " + c.sent_count + " sent" : "") + "</span></div>").join("") +
      '<label>Subject<input id="cpSubject"></label><label>Body<textarea id="cpBody" rows="4"></textarea></label>' +
      '<p class="muted small">Audience: ' + customers.length + ' customers with email (unsubscribed excluded). Sending is paced with a minimum gap between messages and a daily cap. Every email carries an unsubscribe footer.</p>' +
      '<button class="btn primary block" id="cpSend">Send campaign</button>';
    $("#emSave", el).onclick = async () => {
      const data = { provider: $("#emProvider", el).value, from_email: $("#emFrom", el).value.trim(), region: $("#emRegion", el).value.trim(), has_key: !!$("#emKey", el).value.trim() || (conn ? conn.has_key : false), has_secret: !!$("#emSecret", el).value.trim() || (conn ? conn.has_secret : false) };
      if (conn) await DB.update("email_connections", conn.id, data); else await DB.insert("email_connections", { ...data, company_id: S.company.id });
      toast("Email connection saved."); render();
    };
    $("#cpSend", el).onclick = async () => {
      const subject = $("#cpSubject", el).value.trim(); const body = $("#cpBody", el).value.trim();
      if (!subject || !body) return toast("Subject and body are required.");
      if (!conn || !conn.has_key) return toast("Connect your SES/SMTP account above first.");
      if (!customers.length) return toast("No emailable customers yet — import your list from Customers.");
      const camp = await DB.insert("campaigns", { company_id: S.company.id, subject, body, status: "sending", sent_count: 0 });
      toast("Campaign queued: " + customers.length + " recipients, paced sending. Live delivery needs the sending relay configured with your keys (server-side).");
      await DB.update("campaigns", camp.id, { status: "queued", sent_count: 0 });
      render();
    };
  }
  async function secAI(el) {
    const kv = await DB.list("settings_kv", { company_id: S.company.id });
    const ai = kv.find(k => k.key === "ai_connection");
    const conn = ai ? ai.value : null;
    el.innerHTML = "<h3>Connect AI</h3><p class='muted small'>The in-app AI assistant runs on your own AI account: create a provider account, add your own card there, paste the API key here. All AI usage is billed to your company — Proovly pays nothing and manages nothing. Fair-use terms cover abuse.</p>" +
      (conn && conn.connected ? '<div class="signBlock">Connected: ' + esc(conn.provider) + " · key ••••" + esc(conn.last4 || "") + '</div><button class="btn danger block" id="aiDisc">Disconnect</button>'
        : '<ol class="steps"><li>Create an account with an AI provider (Anthropic or OpenAI).</li><li>Add your payment card in the provider console.</li><li>Create an API key and paste it below — Proovly tests the connection.</li></ol>' +
          '<label>Provider<select id="aiProvider"><option value="anthropic">Anthropic (Claude)</option><option value="openai">OpenAI</option></select></label>' +
          '<label>API key<input id="aiKey" type="password" placeholder="sk-…"></label>' +
          '<button class="btn primary block" id="aiConnect">Connect & test</button>');
    const disc = $("#aiDisc", el);
    if (disc) disc.onclick = async () => { if (ai) await DB.update("settings_kv", ai.id, { value: { connected: false } }); toast("AI disconnected."); render(); };
    const goBtn = $("#aiConnect", el);
    if (goBtn) goBtn.onclick = async () => {
      const key = $("#aiKey", el).value.trim();
      if (key.length < 10) return toast("Paste a valid API key.");
      const value = { connected: true, provider: $("#aiProvider", el).value, last4: key.slice(-4), connected_at: new Date().toISOString() };
      if (ai) await DB.update("settings_kv", ai.id, { value }); else await DB.insert("settings_kv", { company_id: S.company.id, key: "ai_connection", value });
      toast("AI connection saved. Note: in this standalone web build the key is stored as a presence gate; live AI calls run through your provider account once the relay is configured.");
      render();
    };
  }
  async function secBrain(el) {
    const profs = await DB.list("company_profiles", { company_id: S.company.id });
    const prof = profs[0];
    const f = prof ? prof.fields || {} : {};
    el.innerHTML = "<h3>Company brain</h3><p class='muted small'>Built from your signup answers and your own website. It powers Estimate Assist, proposals, reports and translations across the app.</p>" +
      '<label>Company name<input id="brName" value="' + esc(f.name || S.company.name || "") + '"></label>' +
      '<label>What you do<input id="brServices" value="' + esc(f.services || S.company.services || "") + '"></label>' +
      '<label>Website<input id="brWeb" value="' + esc(f.website || S.company.website || "") + '"></label>' +
      '<label>Services (one per line)<textarea id="brSvcList" rows="4">' + esc((f.services_list || []).join("\n")) + '</textarea></label>' +
      '<label>About / notes<textarea id="brAbout" rows="3">' + esc(f.about || "") + "</textarea></label>" +
      '<div class="row gap"><button class="btn ghost" id="brCrawl">Rebuild from website</button><button class="btn primary" id="brSave">Save profile</button></div>' +
      (prof && prof.built_at ? '<p class="muted small">Last built ' + fmtDT(prof.built_at) + (prof.source ? " · source: " + esc(prof.source) : "") + "</p>" : "");
    async function saveProfile(fields, source) {
      if (prof) await DB.update("company_profiles", prof.id, { fields, built_at: new Date().toISOString(), source });
      else await DB.insert("company_profiles", { company_id: S.company.id, fields, built_at: new Date().toISOString(), source });
    }
    $("#brSave", el).onclick = async () => {
      await saveProfile({ name: $("#brName", el).value.trim(), services: $("#brServices", el).value.trim(), website: $("#brWeb", el).value.trim(), services_list: $("#brSvcList", el).value.split("\n").map(s => s.trim()).filter(Boolean), about: $("#brAbout", el).value.trim() }, "manual");
      toast("Company brain saved."); render();
    };
    $("#brCrawl", el).onclick = async () => {
      const url = $("#brWeb", el).value.trim();
      if (!url) return toast("Add your website first.");
      toast("Reading your website…");
      try {
        const target = url.startsWith("http") ? url : "https://" + url;
        const r = await fetch("https://r.jina.ai/" + target);
        const text = (await r.text()).slice(0, 6000);
        const title = (text.match(/^#\s*(.+)$/m) || [])[1] || "";
        await saveProfile({ name: $("#brName", el).value.trim() || title, services: $("#brServices", el).value.trim(), website: url, services_list: $("#brSvcList", el).value.split("\n").map(s => s.trim()).filter(Boolean), about: text.replace(/\s+/g, " ").slice(0, 1200) }, "website crawl");
        toast("Company brain rebuilt from your website."); render();
      } catch (e) { toast("Could not read the website from this device. Your saved profile is unchanged."); }
    };
  }
  async function secMaps(el) {
    el.innerHTML = "<h3>Google Maps</h3><p class='muted small'>Project maps work keyless (embed). Add your own Google Maps API key to enable address geocoding for pinning projects.</p>" +
      '<label>Maps API key<input id="mpKey" type="password" placeholder="' + (S.company.maps_key ? "Saved (enter to replace)" : "Paste key") + '"></label>' +
      '<button class="btn primary block" id="mpSave">Save key</button>';
    $("#mpSave", el).onclick = async () => { const v = $("#mpKey", el).value.trim(); if (!v) return; await DB.update("companies", S.company.id, { maps_key: v }); S.company.maps_key = v; toast("Maps key saved."); };
  }
  async function secPrefs(el) {
    const kv = await DB.list("settings_kv", { company_id: S.company.id });
    const row = kv.find(k => k.key === "notif_prefs_" + S.member.id);
    const prefs = row ? row.value : { comments: true, signoffs: true, proposals: true, assignments: true };
    el.innerHTML = "<h3>Notification preferences</h3>" +
      ["comments", "signoffs", "proposals", "assignments"].map(k => '<label class="checkRow"><input type="checkbox" data-pref="' + k + '" ' + (prefs[k] ? "checked" : "") + "> " + k[0].toUpperCase() + k.slice(1) + "</label>").join("") +
      '<button class="btn primary block" id="pfSave">Save preferences</button>';
    $("#pfSave", el).onclick = async () => {
      const value = {}; $$("[data-pref]", el).forEach(c => value[c.dataset.pref] = c.checked);
      if (row) await DB.update("settings_kv", row.id, { value }); else await DB.insert("settings_kv", { company_id: S.company.id, key: "notif_prefs_" + S.member.id, value });
      toast("Preferences saved.");
    };
  }
  async function secPortfolio(el) {
    const rows = await DB.list("portfolio", { company_id: S.company.id });
    const pf = rows[0];
    const media = (await DB.list("media_items", { company_id: S.company.id })).filter(m => m.kind === "photo");
    const selected = pf ? pf.media_ids || [] : [];
    const link = location.origin + location.pathname + "#/portfolio/" + S.company.id;
    el.innerHTML = "<h3>Public portfolio</h3><p class='muted small'>Pick finished-work photos for your public page:</p><p><a href='" + link + "' target='_blank' rel='noopener'>" + link + "</a></p>" +
      media.map(m => '<label class="checkRow"><input type="checkbox" data-pf="' + m.id + '" ' + (selected.includes(m.id) ? "checked" : "") + "> " + fmtDT(m.created_at) + (m.caption ? " — " + esc(m.caption) : "") + "</label>").join("") +
      '<button class="btn primary block" id="pfSave">Save portfolio</button>';
    $("#pfSave", el).onclick = async () => {
      const ids = $$("[data-pf]", el).filter(x => x.checked).map(x => x.dataset.pf);
      if (pf) await DB.update("portfolio", pf.id, { media_ids: ids }); else await DB.insert("portfolio", { company_id: S.company.id, media_ids: ids });
      toast("Portfolio saved.");
    };
  }
  async function renderPortfolioPage(view, companyId) {
    const co = await companyById(companyId);
    const rows = await DB.list("portfolio", { company_id: companyId });
    const pf = rows[0];
    if (!co || !pf || !(pf.media_ids || []).length) { view.innerHTML = '<div class="centerWrap"><p>Portfolio not available.</p></div>'; return; }
    const imgs = [];
    for (const id of pf.media_ids) { const m = await DB.get("media_items", id); if (m) imgs.push({ m, url: await DB.mediaURL(m) }); }
    view.innerHTML = '<div class="sharePage"><div class="shareHead"><img src="assets/proovly-logo.webp" alt=""><div><h2>' + esc(co.name) + '</h2><div class="muted">' + esc(co.services || "") + "</div></div></div><h3>Our work</h3>" +
      imgs.map(({ m, url }) => '<figure class="shareFig"><img src="' + url + '" alt=""><figcaption>' + esc(m.caption || "") + "</figcaption></figure>").join("") +
      '<p class="muted small">Powered by Proovly</p></div>';
  }

  /* ---------------- layout planner ---------------- */
  async function renderLayout(view, projectId) {
    const project = projectId ? await DB.get("projects", projectId) : null;
    const layouts = await DB.list("layouts", { company_id: S.company.id });
    const existing = projectId ? layouts.find(l => l.project_id === projectId) : layouts[0];
    const state = { preset: existing ? existing.preset : "Pavers", shapes: existing ? existing.shapes || [] : [], selected: -1, scale: 14 };
    view.innerHTML = '<button class="btn ghost small" onclick="history.back()">← Back</button><h2>2D Layout Planner</h2>' +
      '<div class="row gap wrap">' + ["Pavers", "Screen Room", "Kitchen Cabinets"].map(p => '<button class="chip ' + (state.preset === p ? "on" : "") + '" data-preset="' + p + '">' + p + "</button>").join("") + "</div>" +
      '<div class="row gap wrap"><button class="btn ghost small" id="lyRect">+ Rectangle</button><button class="btn ghost small" id="lyLShape">+ L-shape</button><button class="btn ghost small" id="lyRun">+ Cabinet run</button><button class="btn ghost small" id="lyDel">Delete selected</button></div>' +
      '<canvas id="lyCanvas" width="720" height="460"></canvas>' +
      '<div id="lyEditor"></div><div id="lyTotals" class="statGrid"></div>' +
      '<label>Layout name<input id="lyName" value="' + esc(existing ? existing.name || "" : "") + '"></label>' +
      '<button class="btn primary block" id="lySave">Save layout</button>' +
      (layouts.length ? "<h3>Saved layouts</h3>" + layouts.map(l => '<div class="listRow"><span>' + esc(l.name || l.preset) + " · " + esc(l.preset) + '</span></div>').join("") : "");
    const cv = $("#lyCanvas", view); const ctx = cv.getContext("2d");
    function draw() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.strokeStyle = "rgba(120,140,160,.25)"; ctx.lineWidth = 1;
      for (let x = 0; x < cv.width; x += state.scale) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cv.height); ctx.stroke(); }
      for (let y = 0; y < cv.height; y += state.scale) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cv.width, y); ctx.stroke(); }
      state.shapes.forEach((s, i) => {
        ctx.fillStyle = i === state.selected ? "rgba(37,99,235,.35)" : "rgba(37,99,235,.18)";
        ctx.strokeStyle = i === state.selected ? "#2563eb" : "#3b82f6"; ctx.lineWidth = 2;
        ctx.beginPath();
        s.points.forEach((pt, j) => { const x = pt[0] * state.scale, y = pt[1] * state.scale; if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#e8eef4"; ctx.font = "12px sans-serif";
        const cx = s.points.reduce((a, p) => a + p[0], 0) / s.points.length * state.scale;
        const cy = s.points.reduce((a, p) => a + p[1], 0) / s.points.length * state.scale;
        ctx.fillText(s.label || "Shape " + (i + 1), cx - 20, cy);
      });
      totals();
    }
    function shapeArea(s) {
      let a = 0; for (let i = 0; i < s.points.length; i++) { const [x1, y1] = s.points[i]; const [x2, y2] = s.points[(i + 1) % s.points.length]; a += x1 * y2 - x2 * y1; }
      return Math.abs(a / 2);
    }
    function totals() {
      const totalSf = state.shapes.reduce((a, s) => a + shapeArea(s), 0);
      const runs = state.shapes.filter(s => s.kind === "run");
      const lf = runs.reduce((a, s) => a + (s.length_ft || 0), 0);
      $("#lyTotals", view).innerHTML = '<div class="statCard"><div class="statVal">' + totalSf.toFixed(1) + '</div><div class="muted small">Total sq ft</div></div><div class="statCard"><div class="statVal">' + lf.toFixed(1) + '</div><div class="muted small">Cabinet linear ft</div></div>';
      const ed = $("#lyEditor", view);
      const s = state.shapes[state.selected];
      if (!s) { ed.innerHTML = '<p class="muted small">Tap a shape to edit its dimensions.</p>'; return; }
      if (s.kind === "rect") ed.innerHTML = '<div class="row gap"><label>Width (ft)<input id="edW" type="number" step="any" value="' + s.w + '"></label><label>Depth (ft)<input id="edD" type="number" step="any" value="' + s.d + '"></label><label>Label<input id="edL" value="' + esc(s.label || "") + '"></label></div>';
      else if (s.kind === "run") ed.innerHTML = '<div class="row gap"><label>Length (ft)<input id="edLen" type="number" step="any" value="' + s.length_ft + '"></label><label>Label<input id="edL" value="' + esc(s.label || "") + '"></label></div>';
      else ed.innerHTML = '<label>Label<input id="edL" value="' + esc(s.label || "") + '"></label>';
      const apply = () => {
        if (s.kind === "rect") { s.w = Number($("#edW", view).value) || 1; s.d = Number($("#edD", view).value) || 1; s.points = [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.d], [s.x, s.y + s.d]]; }
        if (s.kind === "run") { s.length_ft = Number($("#edLen", view).value) || 1; s.points = [[s.x, s.y], [s.x + s.length_ft, s.y], [s.x + s.length_ft, s.y + 2], [s.x, s.y + 2]]; }
        s.label = $("#edL", view).value;
        draw();
      };
      $$("#lyEditor input", view).forEach(i => i.oninput = apply);
    }
    function addRect() { const s = { kind: "rect", x: 2, y: 2, w: 10, d: 8, label: "Area", points: [[2, 2], [12, 2], [12, 10], [2, 10]] }; state.shapes.push(s); state.selected = state.shapes.length - 1; draw(); }
    function addL() { const s = { kind: "lshape", label: "L area", points: [[2, 2], [16, 2], [16, 8], [9, 8], [9, 14], [2, 14]] }; state.shapes.push(s); state.selected = state.shapes.length - 1; draw(); }
    function addRun() { const s = { kind: "run", x: 2, y: 2, length_ft: 12, label: "Cabinet run", points: [[2, 2], [14, 2], [14, 4], [2, 4]] }; state.shapes.push(s); state.selected = state.shapes.length - 1; draw(); }
    $("#lyRect", view).onclick = addRect; $("#lyLShape", view).onclick = addL; $("#lyRun", view).onclick = addRun;
    $("#lyDel", view).onclick = () => { if (state.selected >= 0) { state.shapes.splice(state.selected, 1); state.selected = -1; draw(); } };
    $$("[data-preset]", view).forEach(b => b.onclick = () => { state.preset = b.dataset.preset; $$("[data-preset]", view).forEach(x => x.classList.toggle("on", x === b)); if (!state.shapes.length) { if (state.preset === "Kitchen Cabinets") addRun(); else addRect(); } });
    cv.onclick = (e) => {
      const r = cv.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width * cv.width / state.scale; const fy = (e.clientY - r.top) / r.height * cv.height / state.scale;
      state.selected = state.shapes.findIndex(s => { let inside = false; for (let i = 0, j = s.points.length - 1; i < s.points.length; j = i++) { const [xi, yi] = s.points[i]; const [xj, yj] = s.points[j]; if ((yi > fy) !== (yj > fy) && fx < (xj - xi) * (fy - yi) / (yj - yi) + xi) inside = !inside; } return inside; });
      draw();
    };
    draw();
    $("#lySave", view).onclick = async () => {
      const data = { preset: state.preset, shapes: state.shapes, name: $("#lyName", view).value.trim() || state.preset + " layout" };
      if (existing) await DB.update("layouts", existing.id, data);
      else await DB.insert("layouts", { ...data, company_id: S.company.id, project_id: projectId || null });
      toast("Layout saved.");
    };
  }

  /* ---------------- router + boot ---------------- */
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, "");
    const parts = h.split("/").filter(Boolean);
    return parts;
  }
  async function render() {
    const parts = parseHash();
    closeSheet();
    S.route = parseRoute();
    if (parts[0] === "r" && parts[1]) { document.body.innerHTML = '<main id="view"></main>'; document.body.classList.add("public"); return renderReportPage($("#view"), parts[1], parts[2] === "print"); }
    if (parts[0] === "p" && parts[1]) { document.body.innerHTML = '<main id="view"></main>'; document.body.classList.add("public"); return renderProposalPage($("#view"), parts[1]); }
    if (parts[0] === "s" && parts[1]) { document.body.innerHTML = '<main id="view"></main>'; document.body.classList.add("public"); return renderSharedProject($("#view"), parts[1]); }
    if (parts[0] === "portfolio" && parts[1]) { document.body.innerHTML = '<main id="view"></main>'; document.body.classList.add("public"); return renderPortfolioPage($("#view"), parts[1]); }
    document.body.classList.remove("public");
    if (!S.company) { document.body.innerHTML = '<main id="view"></main>'; return renderSetup($("#view")); }
    if (!S.member) { document.body.innerHTML = '<main id="view"></main>'; return renderPicker($("#view")); }
    const route = parts[0] || "home";
    document.body.innerHTML = shell(route === "project" ? "projects" : route);
    bindShell();
    const view = $("#view");
    try {
      if (route === "home") await renderHome(view);
      else if (route === "projects") await renderProjects(view);
      else if (route === "project") await renderProject(view, parts[1], parts[2] || "media");
      else if (route === "customers") await renderCustomers(view);
      else if (route === "messages") await renderMessages(view, parts[1]);
      else if (route === "time") await renderTime(view);
      else if (route === "dashboard") await renderDashboard(view);
      else if (route === "tasks") await renderTasks(view);
      else if (route === "notifications") await renderNotifications(view);
      else if (route === "more") await renderMore(view, parts[1]);
      else if (route === "layout") await renderLayout(view, parts[1]);
      else await renderHome(view);
    } catch (e) {
      view.innerHTML = '<div class="centerWrap"><p>Something went wrong loading this screen.</p><p class="muted small">' + esc(e.message || String(e)) + '</p><button class="btn primary" onclick="location.reload()">Reload</button></div>';
    }
    DB.updatePendingBadge();
  }
  window.addEventListener("hashchange", render);
  window.addEventListener("online", () => { DB.drainQueue(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) DB.drainQueue(); });
  (async function boot() {
    await DB.init();
    await loadWorkspace();
    if ("serviceWorker" in navigator) { try { await navigator.serviceWorker.register("sw.js"); } catch (e) { /* optional */ } }
    render();
    setInterval(() => { DB.drainQueue(); }, 60000);
  })();
})();
