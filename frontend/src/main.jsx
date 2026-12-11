import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, ArrowLeft, ArrowUpRight, BarChart3, Bell, Bot, BriefcaseBusiness, Calculator, CalendarDays, Check, ChevronDown,
  CircleAlert, Clock, Database, FileText, Link2, LogOut, Mail, MapPin, Menu, MessageSquarePlus, Mic, Plus, RefreshCw,
  ScanLine, Search, Send, Settings2, ShieldCheck, Sparkles, Square, Star, Trash2, UploadCloud, Users, Video, X,
} from "lucide-react";
import { FieldSalesTracker, GcsUiAssetsPanel, InstoreSummaryCard, KnowledgeGraphReview, MarketingCompanies, MarketingData, SalesBi, SalesOpsStudio, TallySalesPanel } from "./features.jsx";
import { KALIKA_LOGO, KALISOFT_LOGO } from "./branding.js";
import "./styles.css";

const API = "/api";
const readToken = () => sessionStorage.getItem("sales_token") || "";

async function request(path, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  if (response.status === 401) {
    sessionStorage.removeItem("sales_token");
    window.dispatchEvent(new Event("auth-expired"));
  }
  if (!response.ok) {
    let message = "Request failed";
    try { message = (await response.json()).detail || message; } catch { /* response may not be JSON */ }
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}

function App() {
  const [config, setConfig] = useState(null);
  const [user, setUser] = useState(null);
  const [health, setHealth] = useState(null);
  const [tab, setTab] = useState("overview");
  const [notice, setNotice] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [tour, setTour] = useState(() => !sessionStorage.getItem(TOUR_KEY));

  useEffect(() => {
    requestPublicConfig().then(setConfig).catch((error) => setNotice({ type: "error", text: error.message }));
    const expire = () => setUser(null);
    window.addEventListener("auth-expired", expire);
    return () => window.removeEventListener("auth-expired", expire);
  }, []);

  useEffect(() => {
    const navigate = (event) => {
      if (["marketing", "marketing-data", "contacts", "outreach", "graph-review"].includes(event.detail)) {
        setTab(event.detail);
        setMobileNav(false);
      }
    };
    window.addEventListener("sales:navigate", navigate);
    return () => window.removeEventListener("sales:navigate", navigate);
  }, []);

  useEffect(() => {
    if (!config) return;
    if (readToken()) request("/auth/me").then(setUser).catch(() => setUser(null));
  }, [config]);

  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(null), 4200);
      return () => clearTimeout(timer);
    }
  }, [notice]);

  if (!config || (readToken() && !user)) return <LoadingScreen />;
  if (!user) return <SignInPage config={config} onLogin={setUser} onNotice={setNotice} />;

  const logout = () => { sessionStorage.removeItem("sales_token"); setUser(null); };
  const userEmail = (user.email || "").toLowerCase();
  const isKalikaUser = userEmail === "kalikaenterprises@gmail.com" || userEmail.endsWith("@kalika.local");
  const brandLogo = isKalikaUser ? KALIKA_LOGO : KALISOFT_LOGO;
  const brandName = isKalikaUser ? "Kalika" : "Kalisoft";
  const brandSubtext = isKalikaUser ? "Enterprises" : "AI";
  return (
    <div className="shell">
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="sidebar-brand-row">
          <div className="brand"><img src={brandLogo} alt={brandName} className="brand-logo" /><span>{brandName} <b>{brandSubtext}</b></span></div>
          <button className="icon-button sidebar-close" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={22} /></button>
        </div>
        <div className="workspace-label">Revenue workspace</div>
        <nav>
          <NavItem icon={Activity} label="Overview" active={tab === "overview"} onClick={() => { setTab("overview"); setMobileNav(false); }} />
          <NavItem icon={BarChart3} label="Sales analytics" active={tab === "sales-bi"} onClick={() => { setTab("sales-bi"); setMobileNav(false); }} />
          <NavItem icon={Send} label="Outreach" active={tab === "outreach"} onClick={() => { setTab("outreach"); setMobileNav(false); }} />
          <NavItem icon={ScanLine} label="Sales Ops" active={tab === "sales-ops"} onClick={() => { setTab("sales-ops"); setMobileNav(false); }} />
          <NavItem icon={Database} label="Marketing data" active={tab === "marketing-data"} onClick={() => { setTab("marketing-data"); setMobileNav(false); }} />
          {config.knowledge_graph_review_enabled && <NavItem icon={Link2} label="Graph review" active={tab === "graph-review"} onClick={() => { setTab("graph-review"); setMobileNav(false); }} />}
          <NavItem icon={Users} label="Contacts" active={tab === "contacts"} onClick={() => { setTab("contacts"); setMobileNav(false); }} />
          <NavItem icon={Mic} label="Field desk" active={tab === "field"} onClick={() => { setTab("field"); setMobileNav(false); }} />
          <NavItem icon={MapPin} label="Field Tracker" active={tab === "visits"} onClick={() => { setTab("visits"); setMobileNav(false); }} />
          <NavItem icon={Mail} label="Email connections" active={tab === "email"} onClick={() => { setTab("email"); setMobileNav(false); }} />
          <NavItem icon={Clock} label="Scheduler" active={tab === "scheduler"} onClick={() => { setTab("scheduler"); setMobileNav(false); }} />
          <NavItem icon={BarChart3} label="KPIs" active={tab === "kpis"} onClick={() => { setTab("kpis"); setMobileNav(false); }} />
          <NavItem icon={MessageSquarePlus} label="Feedback" active={tab === "feedback"} onClick={() => { setTab("feedback"); setMobileNav(false); }} />
          {config.knowledge_graph_review_enabled && <NavItem icon={ShieldCheck} label="UAT & ops" active={tab === "uat"} onClick={() => { setTab("uat"); setMobileNav(false); }} />}
        </nav>
        <div className="sidebar-bottom">
          <div className="security-note"><ShieldCheck size={16} /><span>Private workspace<br /><small>Google verified access</small></span></div>
          <button className="profile-row" onClick={logout}><span className="avatar">{user.name?.[0] || user.email[0]}</span><span className="profile-copy"><b>{user.name || "Workspace user"}</b><small>{user.email}</small></span><LogOut size={16} /></button>
        </div>
      </aside>
      {mobileNav && <button className="scrim" aria-label="Close menu" onClick={() => setMobileNav(false)} />}
      <main className="main">
        <header className="topbar"><div className="topbar-left"><button className="icon-button menu-button" onClick={() => setMobileNav(true)} aria-label="Open navigation menu"><Menu size={25} /><span>Menu</span></button><button className="icon-button" onClick={() => setTab("overview")} aria-label="Back"><ArrowLeft size={18} /></button><button className="icon-button" onClick={() => window.location.reload()} aria-label="Refresh"><RefreshCw size={18} /></button></div><div className="topbar-title"><div className="eyebrow">{isKalikaUser ? "KALIKA ENTERPRISES" : "KALISOFT AI"} / SALES PIPELINE</div><h1>{tab === "overview" ? "Good work starts with a clear signal." : tab === "sales-bi" ? "Sales analytics & BI" : tab === "graph-review" ? "Knowledge graph review" : tab === "contacts" ? "Contacts" : tab === "email" ? "Email connections" : tab === "scheduler" ? "Scheduler" : tab === "kpis" ? "Business KPIs" : tab === "feedback" ? "Feedback" : tab === "field" ? "Field desk" : tab === "sales-ops" ? "Sales Ops & AI Studio" : tab === "marketing-data" ? "Customer Engagement Desk" : tab === "uat" ? "UAT & operations" : tab === "visits" ? "Company visits" : "Outreach - templates - contacts - mail"}</h1></div><div className="topbar-actions"><EnvBadge env={health?.env} /><button className="text-button" onClick={() => setTour(true)}><Sparkles size={15} /> Take the tour</button><span className="live-dot"><i /> API healthy</span><button className="icon-button" aria-label="Email connections" title="Email connections" onClick={() => setTab("email")}><Settings2 size={18} /></button></div></header>
        {tab === "overview" && <Overview config={config} onNavigate={setTab} onNotice={setNotice} health={health} setHealth={setHealth} />}
        {tab === "sales-bi" && <SalesBi onNotice={setNotice} />}
        {tab === "graph-review" && config.knowledge_graph_review_enabled && <KnowledgeGraphReview onNotice={setNotice} user={user} config={config} />}
        {tab === "contacts" && <Contacts onNotice={setNotice} onNavigate={setTab} />}
        {tab === "email" && <EmailConnections onNotice={setNotice} config={config} />}
        {tab === "outreach" && <MarketingCompanies onNotice={setNotice} />}
        {tab === "sales-ops" && <SalesOpsStudio onNotice={setNotice} user={user} />}
        {tab === "marketing-data" && <MarketingData onNotice={setNotice} />}
        {tab === "scheduler" && <Scheduler onNotice={setNotice} />}
        {tab === "kpis" && <Kpis onNotice={setNotice} />}
        {tab === "feedback" && <Feedback onNotice={setNotice} />}
        {tab === "field" && <FieldDesk onNotice={setNotice} user={user} onNavigate={setTab} />}
        {tab === "visits" && <FieldSalesTracker onNotice={setNotice} user={user} />}
        {tab === "uat" && config.knowledge_graph_review_enabled && <UatOps onNotice={setNotice} />}
      </main>
      {tour && <Walkthrough onClose={() => setTour(false)} />}
      {notice && <div className={`toast ${notice.type === "error" ? "error" : ""}`}><span>{notice.type === "error" ? <CircleAlert size={17} /> : <Check size={17} />}</span>{notice.text}<button onClick={() => setNotice(null)} aria-label="Dismiss"><X size={15} /></button></div>}
    </div>
  );
}

async function requestPublicConfig() { const response = await fetch(`${API}/config`); if (!response.ok) throw new Error("API configuration unavailable"); return response.json(); }

function LoadingScreen() { return <div className="loading-screen"><img src={KALISOFT_LOGO} alt="Kalisoft AI" className="brand-logo" /><span>Preparing your workspace...</span></div>; }

function Login({ config, onLogin, onNotice }) {
  const [email, setEmail] = useState("ai.solutions@kalisoftiai.in");
  const [busy, setBusy] = useState(false);
  const [pwForm, setPwForm] = useState({ username: "", password: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [gisFailed, setGisFailed] = useState(false);
  const login = async (idToken) => {
    setBusy(true);
    try { const result = await request("/auth/google", { method: "POST", body: JSON.stringify({ id_token: idToken }) }); sessionStorage.setItem("sales_token", result.access_token); onLogin(await request("/auth/me")); }
    catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  const passwordLogin = async (event) => {
    event.preventDefault();
    setPwBusy(true);
    try {
      const result = await request("/auth/password", { method: "POST", body: JSON.stringify(pwForm) });
      sessionStorage.setItem("sales_token", result.access_token);
      onLogin(await request("/auth/me"));
    } catch (error) {
      onNotice({ type: "error", text: error.message });
      setPwError(error.message || "Invalid username or password");
    }
    finally { setPwBusy(false); }
  };
  useEffect(() => {
    if (!config.google_client_id) return undefined;
    if (!document.querySelector('script[src*="accounts.google.com/gsi/client"]')) {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onerror = () => setGisFailed(true);
      document.head.appendChild(script);
    }
    let cancelled = false;
    let attempts = 0;
    let timer;
    const tryRender = () => {
      if (cancelled) return;
      if (!window.google?.accounts?.id) {
        attempts += 1;
        if (attempts > 300) { setGisFailed(true); return; }
        timer = window.setTimeout(tryRender, 100);
        return;
      }
      window.google.accounts.id.initialize({ client_id: config.google_client_id, callback: (response) => login(response.credential), ux_mode: "popup" });
      const el = document.getElementById("google-button");
      if (el && !el.hasChildNodes()) {
        const width = Math.max(200, Math.min(400, el.parentElement?.clientWidth || 320));
        window.google.accounts.id.renderButton(el, { theme: "outline", size: "large", width, shape: "pill", text: "signin_with", logo_alignment: "center" });
      }
    };
    tryRender();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.google_client_id]);
  return (
    <div className="login-page">
      <div className="login-art">
        <div className="art-grid" />
        <div className="art-copy">
          <div className="brand">
            <img src={KALISOFT_LOGO} alt="Kalisoft AI" className="brand-logo" />
            <span>Kalisoft <b>AI</b></span>
            <span className="brand-divider" />
            <img src={KALIKA_LOGO} alt="Kalika Enterprises" className="brand-logo kalika-mark" />
            <span className="kalika-word">Kalika</span>
          </div>
          <h1>Turn scattered signals into your next best conversation.</h1>
          <p>A focused workspace for the people, companies, and market cues that move your pipeline forward.</p>
          <div className="art-stat"><span><b>01</b> verified workspace</span><span><b>02</b> live signal streams</span></div>
        </div>
      </div>
      <section className="login-panel">
        <div className="panel-inner">
          <div className="eyebrow">PRIVATE SALES WORKSPACE</div>
          <h2>Welcome back.</h2>
          <p className="muted">Sign in with your Kalika username &amp; password, or a verified Google account.</p>
          {config.google_client_id ? (
            <>
              <div className={`gsi-wrap${busy ? " busy" : ""}`}>
                <div className="gsi-custom" aria-hidden="true">
                  <svg className="gsi-logo" viewBox="0 0 18 18">
                    <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.58 2.68-3.9 2.68-6.62z" />
                    <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
                    <path fill="#FBBC05" d="M3.97 10.72a5.41 5.41 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
                    <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.42 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
                  </svg>
                  <span>{busy ? "Signing in..." : "Sign in with Google"}</span>
                </div>
                <div id="google-button" className="gsi-native" />
              </div>
              {gisFailed && <div className="config-warning"><CircleAlert size={18} /><span>Google Sign-In could not load. Check your network/ad-blocker, or use username &amp; password below.</span></div>}
            </>
          ) : (
            <div className="config-warning"><CircleAlert size={18} /><span>Google Sign-In is not configured on this environment. Use username &amp; password below.</span></div>
          )}
          <form className="pw-login" onSubmit={passwordLogin}>
            <label>Username or email</label>
            <input value={pwForm.username} onChange={(event) => { setPwForm({ ...pwForm, username: event.target.value }); setPwError(""); }} placeholder="kalikaenterprises@gmail.com" autoComplete="username" required />
            <label>Password</label>
            <input type="password" value={pwForm.password} onChange={(event) => { setPwForm({ ...pwForm, password: event.target.value }); setPwError(""); }} placeholder="password" autoComplete="current-password" required />
            <button className="primary-button" type="submit" disabled={pwBusy}>{pwBusy ? "Signing in..." : "Sign in"}</button>
            <small>Use your Kalika email or account name.</small>
            {pwError && <div className="config-warning" style={{ marginTop: 8 }}><CircleAlert size={16} /><span>{pwError}</span></div>}
          </form>
          {config.dev_mode && (
            <div className="dev-login">
              <label>Local development access</label>
              <div className="input-action">
                <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" />
                <button onClick={() => login(`dev:${email}`)} disabled={busy}>{busy ? "Checking..." : "Enter"}<ArrowUpRight size={16} /></button>
              </div>
              <small>Enabled only when AUTH_DEV_MODE is true.</small>
            </div>
          )}
          <div className="login-footer"><ShieldCheck size={16} /> Your session is protected with short-lived tokens.</div>
        </div>
      </section>
    </div>
  );
}

function NavItem({ icon: Icon, label, active, onClick }) { return <button className={`nav-item ${active ? "active" : ""}`} onClick={onClick}><Icon size={18} /><span>{label}</span>{active && <ChevronDown size={15} className="nav-caret" />}</button>; }

function EnvBadge({ env }) {
  const normalized = (env || "development").toLowerCase();
  const style = normalized === "production" ? { background: "#e5f6e5", color: "#187a2f", borderColor: "#187a2f" } : normalized === "staging" ? { background: "#fff4d6", color: "#8a5a00", borderColor: "#8a5a00" } : { background: "#e0ecff", color: "#1d4fa3", borderColor: "#1d4fa3" };
  const label = normalized === "production" ? "PROD" : normalized === "staging" ? "UAT" : "DEV";
  return <span title={`Environment: ${normalized}`} style={{ ...style, border: "1px solid", borderRadius: 999, padding: "2px 10px", fontSize: 11, fontWeight: 700, letterSpacing: 0.5 }}>{label}</span>;
}

function HowItWorks({ stats, onNavigate }) {
  const [marketing, setMarketing] = useState(null);
  const navigate = onNavigate || ((target) => window.dispatchEvent(new CustomEvent("sales:navigate", { detail: target })));
  useEffect(() => {
    request("/marketing-companies/stats").then(setMarketing).catch(() => {});
  }, []);
  const steps = [
    { icon: UploadCloud, label: "Import", value: stats ? `${stats.total ?? 0} contacts` : "—", tab: "contacts" },
    { icon: Sparkles, label: "Classified", value: stats ? `${Object.keys(stats.by_intent || {}).length} intents` : "—", tab: "contacts" },
    { icon: Search, label: "Signals", value: "LinkedIn · Reddit · YouTube", tab: "signals" },
    { icon: Send, label: "Outreach", value: "Human-approved", tab: "outreach" },
  ];
  return (
    <div className="panel" style={{ marginBottom: 16, padding: "12px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className="section-kicker" style={{ marginRight: 8 }}>HOW IT WORKS</span>
        {steps.map((s, i) => (
          <span key={s.label} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }} title={s.label}>
              <s.icon size={15} /><b>{s.label}</b><small className="muted">{s.value}</small>
            </span>
            {i < steps.length - 1 && <ArrowUpRight size={14} className="muted" />}
          </span>
        ))}
      </div>
      {marketing && <div className="overview-pipeline">
        <div><b>Marketing funnel</b><small>{marketing.total} companies · {marketing.follow_up_due} follow-ups due</small></div>
        <div className="overview-stage-list">
          {["awareness", "interest", "decision", "action"].map((stage) => (
            <button key={stage} onClick={() => { sessionStorage.setItem("marketing_funnel_filter", stage); navigate("marketing"); }}>
              <span>{stage}</span><b>{marketing.by_funnel_stage?.[stage] || 0}</b>
            </button>
          ))}
        </div>
        <button className="overview-followups" onClick={() => { sessionStorage.setItem("marketing_due_follow_up", "true"); navigate("marketing"); }}>
          Review due follow-ups <ArrowUpRight size={14} />
        </button>
      </div>}
    </div>
  );
}

function CriticalAlertsBar({ notifications, onNavigate }) {
  if (!notifications || !notifications.length) return null;
  return (
    <div className="critical-alerts-container">
      {notifications.map((n) => (
        <div key={n.id} className={`critical-alert-card ${n.priority || "medium"}`}>
          <div className="critical-alert-left">
            <CircleAlert size={16} />
            <div>
              <b>{n.title}:</b> <span>{n.message}</span>
            </div>
          </div>
          <div className="critical-alert-actions">
            <button
              className="alert-cta-btn"
              onClick={() => {
                const target = (n.route || "").replace("/", "");
                if (target) onNavigate(target);
              }}
            >
              {n.cta_action || "Review"} <ArrowUpRight size={12} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function StoryPointsHub({ fieldHub, onNavigate }) {
  const [open, setOpen] = useState(true);
  const stories = fieldHub?.executive_story_points || [];
  const summary = fieldHub?.summary || {};
  return (
    <div className="storypoint-hub">
      <div className="abstraction-toggle-bar" onClick={() => setOpen(!open)}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <BriefcaseBusiness size={16} style={{ color: "var(--orange)" }} />
          <span className="section-kicker" style={{ margin: 0, color: "var(--deep)" }}>
            FIELD OPERATIONS &amp; STORY POINTS
          </span>
          <span className="badge-pill">4,000+ Plant Visits Milestone</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <small className="muted">{open ? "Collapse" : "Expand"}</small>
          <ChevronDown size={15} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .2s ease" }} />
        </div>
      </div>
      {open && (
        <>
          <div className="storypoint-grid">
            {stories.map((st, idx) => (
              <div key={idx} className={`storypoint-card ${st.executive?.includes("Pooja") || st.executive?.includes("Vishal") ? "highlight" : ""}`}>
                <div className="storypoint-header">
                  <b>{st.executive}</b>
                  <span className={`storypoint-badge ${st.status?.includes("Completed") ? "done" : st.status?.includes("In Progress") ? "progress" : "active"}`}>
                    {st.status?.includes("Completed") ? "Completed" : st.status?.includes("In Progress") ? "In Progress" : "Active"}
                  </span>
                </div>
                <div className="storypoint-body">
                  <small style={{ color: "var(--muted)", display: "block" }}>{st.role}</small>
                  <span>{st.status}</span>
                </div>
                <div className="storypoint-next">
                  <ArrowUpRight size={12} /> <span>{st.next_milestone}</span>
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
            <small className="muted">
              Active Corridors: Chakan, Talegaon, Sambhajinagar, Ranjangaon IndoSpace &amp; Supa MIDC
            </small>
            <button className="text-button" onClick={() => onNavigate("visits")}>
              View all visits history <ArrowUpRight size={13} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function SyncDetailsModal({ open, onClose, summary, onNotice }) {
  const [syncing, setSyncing] = useState(false);
  if (!open) return null;

  const triggerGcsSync = async () => {
    setSyncing(true);
    try {
      const res = await request("/gcs/sync", { method: "POST" });
      onNotice({ type: "success", text: `GCS sync triggered: ${res.synced || 0} objects checked.` });
    } catch (e) {
      onNotice({ type: "error", text: e.message });
    } finally {
      setSyncing(false);
    }
  };

  const triggerSchedulerSweep = async () => {
    setSyncing(true);
    try {
      const res = await request("/scheduler/run", { method: "POST", body: JSON.stringify({ notify_email: true }) });
      onNotice({ type: "success", text: `Scheduler sweep ran: ${res.enqueued || 0} tasks queued.` });
    } catch (e) {
      onNotice({ type: "error", text: e.message });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Database size={18} style={{ color: "var(--mint-strong)" }} />
            <h3>GCS Buckets &amp; Automated Cron Schedules</h3>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <div className="section-kicker" style={{ marginBottom: 8 }}>GCP STORAGE MEDALLION DATA LAKE</div>
          <div className="gcs-path-grid">
            <div className="gcs-path-card">
              <b>gs://sales-crm/</b>
              <p>Gold Production Lake: Curated CRM registries, verified company profiles, and BI aggregations.</p>
              <div className="gcs-tag-row">
                <span className="gcs-tag">Sales_Intelligence_Analysis/</span>
                <span className="gcs-tag">Gold Layer</span>
              </div>
            </div>
            <div className="gcs-path-card">
              <b>gs://kalika_enterprises/</b>
              <p>Silver Staging &amp; Intake: Contacts, raw catalogs, sales logs, and video scripts.</p>
              <div className="gcs-tag-row">
                <span className="gcs-tag">Contacts/Sales-new/</span>
                <span className="gcs-tag">Silver Lake</span>
              </div>
            </div>
            <div className="gcs-path-card">
              <b>gs://kalisoftai-datahub/</b>
              <p>Bronze Raw Lake: Unstructured marketing scrapes, export dumps, and audit logs.</p>
              <div className="gcs-tag-row">
                <span className="gcs-tag">raw-exports/</span>
                <span className="gcs-tag">Bronze Lake</span>
              </div>
            </div>
          </div>

          <div className="section-kicker" style={{ margin: "20px 0 8px" }}>ACTIVE CRON AUTOMATION SCHEDULES</div>
          <div style={{ display: "grid", gap: 8 }}>
            <div className="gcs-path-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <b style={{ fontFamily: "inherit" }}>Daily Contact &amp; ERP Reconciliation</b>
                <p style={{ margin: 0 }}>Syncs Tally ERP and cleans 8.7k multi-tenant contact directories.</p>
              </div>
              <span className="badge-pill">04:00 AM UTC (09:30 AM IST)</span>
            </div>
            <div className="gcs-path-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <b style={{ fontFamily: "inherit" }}>YouTube &amp; Social Signal Scanner</b>
                <p style={{ margin: 0 }}>Google Data API v3 token-efficient industrial keyword sweep.</p>
              </div>
              <span className="badge-pill">06:30 AM UTC (12:00 PM IST)</span>
            </div>
            <div className="gcs-path-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <b style={{ fontFamily: "inherit" }}>Expressive WhatsApp Jitter Dispatch</b>
                <p style={{ margin: 0 }}>Anti-ban rate-limiting queue (49 msgs/day hard cap with 4-12 min jitter).</p>
              </div>
              <span className="badge-pill">09:00 AM UTC (02:30 PM IST)</span>
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <button className="secondary-button" onClick={triggerGcsSync} disabled={syncing}>
            <UploadCloud size={15} /> {syncing ? "Syncing..." : "Sync GCS Now"}
          </button>
          <button className="primary-button" onClick={triggerSchedulerSweep} disabled={syncing}>
            <RefreshCw size={15} /> {syncing ? "Running..." : "Run Scheduler Sweep"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Overview({ config, onNavigate, onNotice, health, setHealth }) {
  const [stats, setStats] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [showSyncModal, setShowSyncModal] = useState(false);

  const refresh = async () => {
    try {
      const [nextStats, nextContacts, nextHealth, nextSummary] = await Promise.all([
        request("/contacts/stats"),
        request("/contacts?q="),
        request("/health"),
        request("/dashboard/summary").catch(() => null),
      ]);
      setStats(nextStats);
      setContacts(nextContacts.slice(0, 5));
      setHealth(nextHealth);
      setSummary(nextSummary);
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  return (
    <div className="content">
      <div className="welcome-row">
        <div>
          <div className="section-kicker">MONDAY, SEPTEMBER 14, 2026</div>
          <h2>Pipeline at a glance</h2>
          <p className="muted">A quiet, focused view of what needs your attention next.</p>
        </div>
        <div className="button-row">
          <button className="secondary-button" onClick={() => setShowSyncModal(true)}>
            <Database size={15} /> Sync &amp; Schedules
          </button>
          <button className="primary-button" onClick={() => onNavigate("contacts")}>
            <Plus size={17} /> Add contact
          </button>
        </div>
      </div>

      <CriticalAlertsBar
        notifications={summary?.critical_chat_notifications}
        onNavigate={onNavigate}
      />

      <StoryPointsHub
        fieldHub={summary?.field_hub}
        onNavigate={onNavigate}
      />

      <HowItWorks stats={stats} onNavigate={onNavigate} />

      <div className="metric-grid">
        <Metric label="Total contacts" value={stats?.total ?? "--"} detail="across master workspace" icon={Users} />
        <Metric
          label="Ready to reach"
          value={stats ? Object.values(stats.by_intent || {}).reduce((sum, value) => sum + value, 0) : "--"}
          detail="classified signals"
          icon={Sparkles}
          accent
        />
        <Metric
          label="API status"
          value={health?.status === "healthy" ? "Live" : "--"}
          detail={health?.database === "ok" ? "database connected" : "checking services"}
          icon={Activity}
        />
      </div>

      <div className="two-column">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">RECENTLY ADDED</div>
              <h3>Latest contacts</h3>
            </div>
            <button className="text-button" onClick={() => onNavigate("contacts")}>
              View all <ArrowUpRight size={15} />
            </button>
          </div>
          <ContactRows contacts={contacts} />
        </section>
        <section className="panel signal-panel">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">SYSTEM PULSE</div>
              <h3>Connected services</h3>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="icon-button" onClick={() => setShowSyncModal(true)} title="View GCS and Schedule details" aria-label="GCS details">
                <Database size={17} />
              </button>
              <button className="icon-button" onClick={refresh} aria-label="Refresh services">
                <RefreshCw size={17} />
              </button>
            </div>
          </div>
          <Service status={health?.database === "ok"} icon={Database} label="PostgreSQL / SQLite" value={health?.database === "ok" ? "Connected" : "Degraded"} />
          <Service status={health?.gcs_available} icon={UploadCloud} label="Google Cloud Storage" value={health?.gcs_available ? "Available (sales-crm / datahub)" : "Optional"} />
          <Service status={health?.google_signin_configured} icon={ShieldCheck} label="Google Sign-In" value={health?.google_signin_configured ? "Configured (ai.solutions@kalisoftai.in)" : "Not configured"} />
        </section>
      </div>

      <div className="two-column">
        <TallySalesPanel onNotice={onNotice} compact />
        <InstoreSummaryCard onNotice={onNotice} />
      </div>

      <GcsUiAssetsPanel enabled={Boolean(config?.ui_assets_enabled)} onNotice={onNotice} />
      <SecurityTrust />

      <SyncDetailsModal
        open={showSyncModal}
        onClose={() => setShowSyncModal(false)}
        summary={summary}
        onNotice={onNotice}
      />
    </div>
  );
}

function Metric({ label, value, detail, icon: Icon, accent }) { return <div className={`metric ${accent ? "accent" : ""}`}><div className="metric-icon"><Icon size={18} /></div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-detail">{detail}</div></div>; }
function Events({ onNotice }) {
  const [summary, setSummary] = useState(null);
  const [events, setEvents] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [messages, setMessages] = useState({ items: [], counts: {} });
  const [selectedId, setSelectedId] = useState(null);
  const [filters, setFilters] = useState({ q: "", status: "", mode: "" });
  const [picked, setPicked] = useState(() => new Set());
  const [recipientQuery, setRecipientQuery] = useState("");
  const [template, setTemplate] = useState("");
  const [preview, setPreview] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = events.find((event) => event.id === selectedId) || null;

  const load = async () => {
    try {
      const params = new URLSearchParams();
      if (filters.q) params.set("q", filters.q);
      if (filters.status) params.set("status", filters.status);
      if (filters.mode) params.set("mode", filters.mode);
      const query = params.toString();
      const [nextSummary, nextEvents, nextRecipients, nextMessages] = await Promise.all([
        request("/events/summary"),
        request(query ? `/events?${query}` : "/events"),
        request("/events/recipients?limit=300"),
        request("/events/messages/all?limit=60"),
      ]);
      setSummary(nextSummary);
      setEvents(nextEvents);
      setRecipients(nextRecipients);
      setMessages(nextMessages);
      setSelectedId((current) => (nextEvents.some((event) => event.id === current) ? current : nextEvents[0]?.id ?? null));
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  useEffect(() => { load(); }, [filters]);
  useEffect(() => { if (selectedId) refreshTemplate(); }, [selectedId]);

  const importWorkbook = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", files[0]);
      const token = readToken();
      const response = await fetch(`${API}/events/import`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body,
      });
      if (!response.ok) {
        let message = "Workbook import failed";
        try { message = (await response.json()).detail || message; } catch { /* non-JSON error */ }
        throw new Error(message);
      }
      const result = await response.json();
      onNotice({
        type: "success",
        text: `Imported ${result.events_imported} events and ${result.contacts_imported} contacts (${result.events_updated + result.contacts_updated} updated).`,
      });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const importLocal = async () => {
    setBusy(true);
    try {
      const body = new FormData();
      body.append("include_contacts", "true");
      const token = readToken();
      const response = await fetch(`${API}/events/import`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body,
      });
      if (!response.ok) {
        let message = "Workbook import failed";
        try { message = (await response.json()).detail || message; } catch { /* non-JSON error */ }
        throw new Error(message);
      }
      const result = await response.json();
      onNotice({ type: "success", text: `Loaded ${result.source}: ${result.events_imported} new events, ${result.contacts_imported} new contacts.` });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const refreshTemplate = async (recipientId) => {
    if (!selectedId) return;
    const params = new URLSearchParams();
    if (recipientId) params.set("recipient_id", String(recipientId));
    try {
      const result = await request(`/events/${selectedId}/message-template?${params.toString()}`);
      setTemplate(result.template);
      setPreview(result.preview);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  const previewFor = async (recipientId) => {
    if (!selectedId) return;
    const params = new URLSearchParams({ template });
    if (recipientId) params.set("recipient_id", String(recipientId));
    try {
      const result = await request(`/events/${selectedId}/message-template?${params.toString()}`);
      setPreview(result.preview);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  const queueMessages = async () => {
    if (!selectedId || !picked.size) return onNotice({ type: "error", text: "Select at least one recipient." });
    setBusy(true);
    try {
      const body = { recipient_ids: [...picked], template };
      if (scheduledAt) body.scheduled_at = new Date(scheduledAt).toISOString();
      const result = await request(`/events/${selectedId}/schedule`, { method: "POST", body: JSON.stringify(body) });
      onNotice({
        type: "success",
        text: result.queued
          ? `Queued ${result.queued} message(s) for ${new Date(result.scheduled_at).toLocaleString()}. Review them before sending.`
          : "Nothing new to queue — these recipients are already queued for this event.",
      });
      setPicked(new Set());
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const sendMessage = async (message) => {
    if (!window.confirm(`Send this WhatsApp message to ${message.phone} now?`)) return;
    try {
      const result = await request(`/events/messages/${message.id}/send`, { method: "POST", body: "{}" });
      onNotice({ type: result.ok ? "success" : "error", text: result.ok ? `Message sent to ${message.phone}.` : result.error });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  const cancelMessage = async (message) => {
    try {
      await request(`/events/messages/${message.id}/cancel`, { method: "POST", body: "{}" });
      onNotice({ type: "success", text: "Queued message cancelled." });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  const sendDue = async () => {
    if (!window.confirm("Send every queued message whose schedule time has passed?")) return;
    setBusy(true);
    try {
      const result = await request("/events/messages/send-due", { method: "POST", body: "{}" });
      onNotice({ type: "success", text: `Dispatched ${result.sent} message(s); ${result.failed} failed.` });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const togglePicked = (id) => setPicked((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const visibleRecipients = recipients.filter((recipient) => {
    const needle = recipientQuery.trim().toLowerCase();
    if (!needle) return true;
    return `${recipient.name} ${recipient.company} ${recipient.phone} ${recipient.notes}`.toLowerCase().includes(needle);
  });

  return (
    <div className="content">
      <div className="page-heading">
        <div>
          <div className="section-kicker">EVENTS &amp; OUTREACH</div>
          <h2>Events</h2>
          <p className="muted">Every exhibition, webinar and meetup from the event workbook, with WhatsApp outreach queued per recipient.</p>
        </div>
        <div className="button-row">
          <label className="secondary-button upload-button">
            <UploadCloud size={16} /> {busy ? "Importing..." : "Upload workbook"}
            <input type="file" accept=".xlsx" hidden onChange={importWorkbook} />
          </label>
          <button className="primary-button" onClick={importLocal} disabled={busy}><Database size={16} /> Load local workbook</button>
        </div>
      </div>

      <div className="metric-grid">
        <Metric icon={CalendarDays} label="Events tracked" value={String(summary?.events ?? 0)} detail={`${summary?.upcoming ?? 0} upcoming · ${summary?.past ?? 0} past`} />
        <Metric icon={Clock} label="Next 30 days" value={String(summary?.next_30_days ?? 0)} detail={`${summary?.unscheduled ?? 0} without a confirmed date`} />
        <Metric icon={Users} label="Recipients" value={String(summary?.recipients ?? 0)} detail="Contacts sheet from the workbook" />
        <Metric icon={Send} label="Queued messages" value={String(summary?.queued_messages ?? 0)} detail={`${summary?.sent_messages ?? 0} sent · ${summary?.failed_messages ?? 0} failed`} />
      </div>

      <div className="filter-grid">
        <label className="search-field"><Search size={15} /><input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="Search events, organiser, venue" /></label>
        <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
          <option value="">All statuses</option>
          <option value="upcoming">Upcoming</option>
          <option value="past">Past</option>
          <option value="unscheduled">Unscheduled</option>
        </select>
        <select value={filters.mode} onChange={(event) => setFilters({ ...filters, mode: event.target.value })}>
          <option value="">All formats</option>
          <option value="in_person">In person</option>
          <option value="online">Online</option>
          <option value="hybrid">Hybrid</option>
        </select>
      </div>


        <section className="panel" style={{marginBottom:14}}>
          <div className="panel-heading"><div><div className="section-kicker">LAST VISIT DATA (KALIKA SALES TRACKER)</div><h3>Recent visits</h3></div><button className="secondary-button" onClick={syncVisits} title="Inserts the built-in sample visit records (no live tracker connection)"><RefreshCw size={14}/> Load samples</button></div>
          <div className="contact-table" style={{overflowX:'auto'}}><table><thead><tr><th>Date</th><th>Company</th><th>Contact / Mobile</th><th>Purpose</th><th>Outcome</th><th>Location</th><th>Follow-up</th><th>Notes</th></tr></thead><tbody>
            {visits.map(v => (<tr key={v.id}><td><small>{v.visit_date||'-'}</small></td><td><b>{v.company}</b><br/><small className="muted">{v.sales_person||''}</small></td><td><small>{v.meet_person||v.contact_name||'-'}</small><br/><small>{v.contact_phone||'-'}</small></td><td><small>{v.purpose||'-'}</small></td><td><small>{v.outcome||'-'}</small></td><td><small>{(v.meet_home_location||v.map_location||'-').slice(0,40)}</small></td><td><small>{v.follow_up_date||'-'}</small></td><td><small title={v.notes}>{(v.notes||'-').slice(0,60)}</small></td></tr>))}
            {!visits.length && <tr><td colSpan={8}><small className="muted">No visit records. Click Sync to import from Sales Tracker.</small></td></tr>}
          </tbody></table></div>
        </section>
      <div className="two-column">
        <section className="panel">
          <div className="panel-heading">
            <div><div className="section-kicker">SHOWCASE</div><h3>{events.length} event(s)</h3></div>
            <button className="icon-button" onClick={load} aria-label="Refresh events"><RefreshCw size={17} /></button>
          </div>
          <div className="contact-list" role="list">
            {events.map((event) => (
              <button
                className={`contact-row event-row ${event.id === selectedId ? "selected" : ""}`}
                key={event.id}
                role="listitem"
                onClick={() => setSelectedId(event.id)}
              >
                <span className={`event-date-badge ${event.status}`}>
                  <b>{event.starts_at ? new Date(event.starts_at).getDate() : "--"}</b>
                  <small>{event.starts_at ? new Date(event.starts_at).toLocaleString("en", { month: "short" }) : "TBA"}</small>
                </span>
                <span className="contact-main">
                  <b>{event.title}</b>
                  <small>
                    {[
                      event.starts_at ? new Date(event.starts_at).toLocaleString() : event.when_text || "Date to be confirmed",
                      event.location,
                      event.mode === "in_person" ? "In person" : event.mode === "online" ? "Online" : event.mode === "hybrid" ? "Hybrid" : "",
                      event.attendance,
                    ].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <span className={`event-status ${event.status}`}>{event.status}</span>
              </button>
            ))}
            {!events.length && (
              <div className="empty-state">
                <CalendarDays size={22} />
                <p>No events found.</p>
                <small>Upload the event workbook or adjust the filters.</small>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          {!selected ? (
            <div className="empty-state"><CalendarDays size={22} /><p>Select an event.</p><small>Event details and outreach appear here.</small></div>
          ) : (
            <EventSchedulePanel
              event={selected}
              recipients={visibleRecipients}
              recipientQuery={recipientQuery}
              setRecipientQuery={setRecipientQuery}
              picked={picked}
              togglePicked={togglePicked}
              template={template}
              setTemplate={setTemplate}
              preview={preview}
              onPreview={() => previewFor(visibleRecipients.find((recipient) => picked.has(recipient.id))?.id)}
              scheduledAt={scheduledAt}
              setScheduledAt={setScheduledAt}
              onQueue={queueMessages}
              busy={busy}
            />
          )}
        </section>
      </div>

      <section className="panel table-panel" style={{ marginTop: 14 }}>
        <div className="table-toolbar">
          <div><div className="section-kicker">OUTREACH QUEUE</div><h3>WhatsApp messages</h3></div>
          <div className="button-row">
            <button className="secondary-button" onClick={sendDue} disabled={busy || !messages.counts.queued}><RefreshCw size={15} /> Send due now</button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Recipient</th><th>Message</th><th>Status</th><th>Scheduled (UTC)</th><th /></tr>
            </thead>
            <tbody>
              {messages.items.map((message) => {
                const due = message.scheduled_at && new Date(message.scheduled_at) <= new Date();
                return (
                  <tr key={message.id}>
                    <td className="table-person">{message.phone}</td>
                    <td><span className="message-snippet">{message.body}</span></td>
                    <td><span className={`event-status ${message.status}`}>{message.status}</span>{message.error && <small className="message-error">{message.error}</small>}</td>
                    <td>{message.scheduled_at ? new Date(message.scheduled_at).toLocaleString() : "—"}</td>
                    <td>
                      {message.status === "queued" && (
                        <div className="button-row">
                          <button className="text-button" onClick={() => sendMessage(message)} disabled={!due} title={due ? "Send now" : "Scheduled for later — cancel to change"}><Send size={14} /> Send</button>
                          <button className="text-button danger-button" onClick={() => cancelMessage(message)}><X size={14} /> Cancel</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!messages.items.length && (
                <tr><td colSpan={5}><div className="empty-state"><Send size={22} /><p>No messages queued yet.</p><small>Select an event and queue a WhatsApp message for your contacts.</small></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function EventSchedulePanel({ event, recipients, recipientQuery, setRecipientQuery, picked, togglePicked, template, setTemplate, preview, onPreview, scheduledAt, setScheduledAt, onQueue, busy }) {
  return (
    <div className="event-detail">
      <div className="panel-heading">
        <div><div className="section-kicker">EVENT</div><h3>{event.title}</h3></div>
        <span className={`event-status ${event.status}`}>{event.status}</span>
      </div>
      <ul className="event-facts">
        <li><Clock size={14} /> {event.starts_at ? new Date(event.starts_at).toLocaleString() : event.when_text || "Date to be confirmed"}</li>
        {event.location && <li><MapPin size={14} /> {event.location}</li>}
        {event.organiser && <li><BriefcaseBusiness size={14} /> {event.organiser}</li>}
        {event.attendance && <li><Users size={14} /> {event.attendance}</li>}
        {event.event_url && <li><Link2 size={14} /> <a href={event.event_url} target="_blank" rel="noreferrer noopener">Event page</a></li>}
      </ul>
      {event.about && <p className="event-about">{event.about.slice(0, 420)}{event.about.length > 420 ? "…" : ""}</p>}
      {event.todo && <p className="event-todo"><b>To do:</b> {event.todo}</p>}

      <div className="form-heading" style={{ marginTop: 20 }}>
        <div><div className="section-kicker">STEP 1</div><h3>Choose recipients</h3></div>
        <span className="muted">{picked.size} selected</span>
      </div>
      <div className="search-field" style={{ width: "100%", margin: "11px 0" }}>
        <Search size={15} />
        <input value={recipientQuery} onChange={(event) => setRecipientQuery(event.target.value)} placeholder="Filter contacts" />
      </div>
      <div className="recipient-picker">
        {recipients.slice(0, 60).map((recipient) => (
          <label className="recipient-row" key={recipient.id}>
            <input type="checkbox" checked={picked.has(recipient.id)} onChange={() => togglePicked(recipient.id)} />
            <span className="contact-avatar">{(recipient.name || recipient.company || "?").slice(0, 1).toUpperCase()}</span>
            <span className="contact-main">
              <b>{recipient.name || recipient.company || "Unnamed contact"}</b>
              <small>{[recipient.company, recipient.phone].filter(Boolean).join(" · ")}</small>
            </span>
          </label>
        ))}
        {!recipients.length && <div className="empty-state"><Users size={20} /><p>No contacts match.</p><small>Import the workbook contacts sheet first.</small></div>}
      </div>

      <div className="form-heading" style={{ marginTop: 20 }}>
        <div><div className="section-kicker">STEP 2</div><h3>Message &amp; schedule</h3></div>
        <button className="text-button" onClick={onPreview}>Refresh preview</button>
      </div>
      <textarea className="event-template" value={template} onChange={(event) => setTemplate(event.target.value)} rows={9} />
      <div className="muted" style={{ margin: "7px 0 12px" }}>Variables: {"{{name}}"}, {"{{company}}"}, {"{{event_title}}"}, {"{{event_dates}}"}, {"{{where_lines}}"}</div>
      {preview && <pre className="message-preview">{preview}</pre>}
      <label className="switch-row" style={{ marginTop: 14 }}>
        Send at (UTC)
        <input className="inline-input" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} />
      </label>
      <button className="primary-button" style={{ width: "100%", justifyContent: "center", marginTop: 12 }} onClick={onQueue} disabled={busy || !picked.size}>
        <Send size={16} /> Queue {picked.size || ""} message(s)
      </button>
      <p className="muted" style={{ marginTop: 10 }}>Queued messages never send on their own — review each one, then use “Send” or “Send due now”.</p>
    </div>
  );
}

function Service({ status, icon: Icon, label, value }) { return <div className="service-row"><span className="service-icon"><Icon size={16} /></span><span className="service-name">{label}</span><span className={`status ${status ? "ok" : "muted-status"}`}><i />{value}</span></div>; }
function ContactRows({ contacts, compact = false, onDelete }) { if (!contacts.length) return <div className="empty-state"><Users size={22} /><p>No contacts yet.</p><small>Add your first contact to start building the pipeline.</small></div>; return <div className="contact-list">{contacts.map((contact) => <div className="contact-row" key={contact.id}><span className="contact-avatar">{(contact.name || contact.company || "?")[0].toUpperCase()}</span><span className="contact-main"><b>{contact.name || "Unnamed contact"}</b><small>{contact.company || contact.email}</small></span><span className="contact-tag">{contact.intent || "unclassified"}</span>{!compact && onDelete && <button className="icon-button danger-button" onClick={() => onDelete(contact.id)} aria-label="Delete contact"><Trash2 size={15} /></button>}</div>)}</div>; }

function Contacts({ onNotice, onNavigate }) {
  const [contacts, setContacts] = useState([]); const [query, setQuery] = useState(""); const [stats, setStats] = useState(null); const [showForm, setShowForm] = useState(false); const [busy, setBusy] = useState(false); const [uploadPrefix, setUploadPrefix] = useState("");
  const [form, setForm] = useState({ company: "", name: "", email: "", phone: "", intent: "", context: "" });
  const load = async () => { try { const params = query ? `?q=${encodeURIComponent(query)}` : ""; const [rows, nextStats] = await Promise.all([request(`/contacts${params}`), request("/contacts/stats")]); setContacts(rows); setStats(nextStats); } catch (error) { onNotice({ type: "error", text: error.message }); } };
  useEffect(() => { load(); }, [query]);
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const add = async (event) => { event.preventDefault(); setBusy(true); try { await request("/contacts", { method: "POST", body: JSON.stringify(form) }); setForm({ company: "", name: "", email: "", phone: "", intent: "", context: "" }); setShowForm(false); onNotice({ type: "success", text: "Contact added to your workspace." }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setBusy(false); } };
  const remove = async (id) => { if (!window.confirm("Remove this contact?")) return; try { await request(`/contacts/${id}`, { method: "DELETE" }); onNotice({ type: "success", text: "Contact removed." }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } };
  const emailViaOutreach = (contact) => {
    sessionStorage.setItem("outreach_contact_source", "contacts");
    sessionStorage.setItem("outreach_contact_ids", JSON.stringify([contact.id]));
    sessionStorage.setItem("outreach_open_send", "1");
    (onNavigate || ((tab) => window.dispatchEvent(new CustomEvent("sales:navigate", { detail: tab }))))("outreach");
  };
  const importGcs = async () => { try { const result = await request("/contacts/import/gcs", { method: "POST" }); onNotice({ type: "success", text: `Imported ${result.imported}; skipped ${result.skipped}.` }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } };
  const uploadContacts = async (event) => { const files = Array.from(event.target.files || []); event.target.value = ""; if (!files.length && !uploadPrefix.trim()) return; const body = new FormData(); files.forEach((file) => body.append("files", file)); if (uploadPrefix.trim()) body.append("gcs_prefix", uploadPrefix.trim()); try { const token = readToken(); const response = await fetch(`${API}/contacts/upload`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body }); if (!response.ok) { let message = "Upload failed"; try { message = (await response.json()).detail || message; } catch { /* non-JSON error */ } throw new Error(message); } const result = await response.json(); onNotice({ type: "success", text: `Imported ${result.total_imported} contacts, skipped ${result.skipped + result.gcs_skipped}.` }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } };
  const syncGcsPath = async () => { if (!uploadPrefix.trim()) return onNotice({ type: "error", text: "Enter a GCS prefix first." }); const body = new FormData(); body.append("gcs_prefix", uploadPrefix.trim()); try { const token = readToken(); const response = await fetch(`${API}/contacts/upload`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body }); if (!response.ok) { let message = "GCS sync failed"; try { message = (await response.json()).detail || message; } catch { /* non-JSON error */ } throw new Error(message); } const result = await response.json(); onNotice({ type: "success", text: `Synced ${result.gcs_imported} from GCS, skipped ${result.gcs_skipped}.` }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } };
  return <div className="content"><div className="page-heading"><div><div className="section-kicker">YOUR PIPELINE</div><h2>Contacts</h2><p className="muted">Search, classify, and keep every relationship useful.</p></div><div className="button-row"><label className="secondary-button upload-button"><UploadCloud size={16} /> Upload files<input type="file" multiple accept=".csv,.xlsx,.xls,.vcf,.json" onChange={uploadContacts} hidden /></label><button className="secondary-button" onClick={importGcs}><Database size={16} /> Import GCS</button><button className="primary-button" onClick={() => setShowForm(!showForm)}><Plus size={17} /> New contact</button></div></div><div className="panel form-panel" style={{ marginBottom: 16 }}><div className="form-grid"><input placeholder="GCS prefix, e.g. all-sales-contacts-data/" value={uploadPrefix} onChange={(event) => setUploadPrefix(event.target.value)} /><button type="button" className="secondary-button" onClick={syncGcsPath}><Database size={16} /> Sync GCS path</button></div><small className="muted">Upload multiple CSV / Excel / VCF / JSON files above, or sync a GCS prefix into your workspace.</small></div>{stats && <div className="mini-stats"><span><b>{stats.total}</b> total</span><span><b>{Object.keys(stats.by_domain || {}).length}</b> domains</span><span><b>{Object.keys(stats.by_intent || {}).length}</b> intents</span></div>}{showForm && <form className="panel form-panel" onSubmit={add}><div className="form-heading"><div><div className="section-kicker">NEW RECORD</div><h3>Capture a contact</h3></div><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={18} /></button></div><div className="form-grid"><input required placeholder="Email address *" type="email" value={form.email} onChange={(event) => update("email", event.target.value)} /><input placeholder="Full name" value={form.name} onChange={(event) => update("name", event.target.value)} /><input placeholder="Company" value={form.company} onChange={(event) => update("company", event.target.value)} /><input placeholder="Phone" value={form.phone} onChange={(event) => update("phone", event.target.value)} /><select value={form.intent} onChange={(event) => update("intent", event.target.value)}><option value="">Intent, auto-classify</option><option>procurement</option><option>sales</option><option>hiring</option><option>partnership</option><option>support</option><option>general</option></select><input placeholder="Context or note" value={form.context} onChange={(event) => update("context", event.target.value)} /></div><button className="primary-button" disabled={busy}>{busy ? "Saving..." : "Save contact"}<ArrowUpRight size={16} /></button></form>}<section className="panel table-panel"><div className="table-toolbar"><div className="search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, company, email" /></div><span className="muted">{contacts.length} shown</span></div><div className="table-wrap"><table><thead><tr><th>Contact</th><th>Company</th><th>Email</th><th>Signal</th><th>Source</th><th /></tr></thead><tbody>{contacts.map((contact) => <tr key={contact.id}><td><div className="table-person"><span className="contact-avatar small">{(contact.name || contact.company || "?")[0].toUpperCase()}</span><span><b>{contact.name || "Unnamed"}</b><small>{contact.domain || "Unclassified"}</small></span></div></td><td>{contact.company || "—"}</td><td>{contact.email}</td><td><span className="contact-tag">{contact.intent || "general"}</span></td><td className="muted">{contact.source}</td><td><div className="button-row"><button className="secondary-button" onClick={() => emailViaOutreach(contact)} title="Choose this saved contact in Outreach"><Mail size={14}/> Email via Outreach</button><button className="icon-button danger-button" onClick={() => remove(contact.id)} aria-label="Delete contact"><Trash2 size={15} /></button></div></td></tr>)}</tbody></table>{!contacts.length && <div className="empty-state"><Search size={22} /><p>No matching contacts.</p><small>Try another search or add a new record.</small></div>}</div></section></div>;
}

function LegacyEmailConnections({ onNotice }) { const [connections, setConnections] = useState([]); const [form, setForm] = useState({ email_address: "", imap_host: "imap.gmail.com", imap_port: 993, smtp_host: "smtp.gmail.com", smtp_port: 587, password: "" }); const [show, setShow] = useState(false); const load = () => request("/email/connections").then(setConnections).catch((error) => onNotice({ type: "error", text: error.message })); useEffect(() => { load(); }, []); const add = async (event) => { event.preventDefault(); try { await request("/email/connections", { method: "POST", body: JSON.stringify(form) }); setShow(false); setForm({ email_address: "", imap_host: "imap.gmail.com", imap_port: 993, smtp_host: "smtp.gmail.com", smtp_port: 587, password: "" }); onNotice({ type: "success", text: "Email connection saved encrypted." }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } }; const test = async (id) => { try { const result = await request(`/email/connections/${id}/test`, { method: "POST" }); onNotice({ type: result.is_connected ? "success" : "error", text: result.is_connected ? "IMAP and SMTP are connected." : "Connection test failed." }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } }; return <div className="content"><div className="page-heading"><div><div className="section-kicker">OUTREACH INFRASTRUCTURE</div><h2>Email connections</h2><p className="muted">Credentials are encrypted before they are stored.</p></div><button className="primary-button" onClick={() => setShow(!show)}><Plus size={17} /> Add mailbox</button></div>{show && <form className="panel form-panel" onSubmit={add}><div className="form-grid"><input required type="email" placeholder="Mailbox email" value={form.email_address} onChange={(event) => setForm({ ...form, email_address: event.target.value })} /><input required type="password" placeholder="App password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><input placeholder="IMAP host" value={form.imap_host} onChange={(event) => setForm({ ...form, imap_host: event.target.value })} /><input placeholder="SMTP host" value={form.smtp_host} onChange={(event) => setForm({ ...form, smtp_host: event.target.value })} /></div><button className="primary-button">Save encrypted connection</button></form>}<section className="panel"><div className="panel-heading"><div><div className="section-kicker">CONNECTED MAILBOXES</div><h3>Sender accounts</h3></div><Mail size={19} className="muted" /></div>{connections.length ? connections.map((connection) => <div className="connection-row" key={connection.id}><span className="mail-icon"><Mail size={17} /></span><span><b>{connection.email_address}</b><small>{connection.smtp_host} / {connection.imap_host}</small></span><span className={`status ${connection.is_connected ? "ok" : "muted-status"}`}><i />{connection.is_connected ? "Connected" : "Not tested"}</span><button className="secondary-button compact" onClick={() => test(connection.id)}><RefreshCw size={15} /> Test</button></div>) : <div className="empty-state"><Mail size={22} /><p>No mailboxes connected.</p><small>Use a Gmail app password, never your primary password.</small></div>}</section></div>; }

function EmailConnections({ onNotice, config }) {
  const emptyForm = { email_address: "", imap_host: "imap.gmail.com", imap_port: 993, smtp_host: "smtp.gmail.com", smtp_port: 587, password: "" };
  const initialOptions = { query: "", sender: "", intent: "", since: "", until: "", unread_only: false, include_context: true, include_body: false, context_chars: 280, limit: 15 };
  const [connections, setConnections] = useState([]);
  const [googleMailboxes, setGoogleMailboxes] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [show, setShow] = useState(false);
  const [selected, setSelected] = useState({ source: "imap", id: null });
  const [options, setOptions] = useState(initialOptions);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [gmailBusy, setGmailBusy] = useState(false);

  const load = async () => {
    try {
      const [nextConnections, nextMailboxes] = await Promise.all([
        request("/email/connections"),
        request("/email/google/mailboxes"),
      ]);
      setConnections(nextConnections);
      setGoogleMailboxes(nextMailboxes);
      setSelected((current) => current.id ? current : { source: "imap", id: nextConnections[0]?.id || null });
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };

  useEffect(() => {
    load();
    const status = new URLSearchParams(window.location.search).get("gmail");
    if (status) {
      window.history.replaceState({}, "", window.location.pathname);
      onNotice({ type: status === "connected" ? "success" : "error", text: status === "connected" ? "Gmail connected." : "Gmail connection was not completed." });
      load();
    }
  }, []);

  const updateOption = (key, value) => setOptions((current) => ({ ...current, [key]: value }));
  const add = async (event) => {
    event.preventDefault();
    try {
      await request("/email/connections", { method: "POST", body: JSON.stringify(form) });
      setShow(false);
      setForm(emptyForm);
      onNotice({ type: "success", text: "Email connection saved encrypted." });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const test = async (id) => {
    try {
      const response = await request(`/email/connections/${id}/test`, { method: "POST" });
      onNotice({ type: response.is_connected ? "success" : "error", text: response.is_connected ? "IMAP and SMTP are connected." : "Connection test failed." });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const connectGmail = async () => {
    setGmailBusy(true);
    try {
      const response = await request("/email/google/authorize");
      window.open(response.authorization_url, "_blank", "noopener,noreferrer");
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setGmailBusy(false); }
  };
  const useEnvMailbox = async () => {
    setGmailBusy(true);
    try { const conn = await request("/email/default-connection", { method: "POST" }); onNotice({ type: "success", text: `Workspace mailbox ${conn.email_address} configured from .env (password encrypted, never exposed).` }); setSelected({ source: "imap", id: conn.id }); load(); }
    catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setGmailBusy(false); }
  };
  const runFetch = async () => {
    if (!selected.id) return onNotice({ type: "error", text: "Select a mailbox first." });
    setBusy(true);
    setResult(null);
    try {
      const path = selected.source === "gmail" ? `/email/google/mailboxes/${selected.id}/fetch` : `/email/connections/${selected.id}/fetch`;
      const response = await request(path, { method: "POST", body: JSON.stringify({ ...options, since: options.since || null, until: options.until || null }) });
      setResult(response);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  const selectedLabel = selected.source === "gmail" ? googleMailboxes.find((mailbox) => mailbox.id === selected.id)?.email_address : connections.find((connection) => connection.id === selected.id)?.email_address;

  return <div className="content">
    <div className="page-heading"><div><div className="section-kicker">OUTREACH INFRASTRUCTURE</div><h2>Email connections</h2><p className="muted">Test a mailbox, filter a small sample, and keep only the context you need.</p></div><button className="secondary-button" onClick={useEnvMailbox} disabled={gmailBusy}><Database size={16} /> Use .env mailbox</button><button className="primary-button" onClick={() => setShow(!show)}><Plus size={17} /> Add IMAP mailbox</button></div>
    {show && <form className="panel form-panel" onSubmit={add}><div className="form-heading"><div><div className="section-kicker">IMAP / SMTP</div><h3>Add an encrypted mailbox</h3></div><button type="button" className="icon-button" onClick={() => setShow(false)} aria-label="Close"><X size={18} /></button></div><div className="form-grid"><input required type="email" placeholder="Mailbox email" value={form.email_address} onChange={(event) => setForm({ ...form, email_address: event.target.value })} /><input required type="password" placeholder="App password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><input placeholder="IMAP host" value={form.imap_host} onChange={(event) => setForm({ ...form, imap_host: event.target.value })} /><input type="number" placeholder="IMAP port" value={form.imap_port} onChange={(event) => setForm({ ...form, imap_port: Number(event.target.value) })} /><input placeholder="SMTP host" value={form.smtp_host} onChange={(event) => setForm({ ...form, smtp_host: event.target.value })} /><input type="number" placeholder="SMTP port" value={form.smtp_port} onChange={(event) => setForm({ ...form, smtp_port: Number(event.target.value) })} /></div><small className="muted">Use a Google app password for Gmail IMAP/SMTP. It is encrypted before storage.</small><button className="primary-button" type="submit">Save mailbox</button></form>}
    <section className="panel email-source-panel"><div className="panel-heading"><div><div className="section-kicker">MAILBOX SOURCES</div><h3>Choose a source to inspect</h3></div><span className="muted">Read-only test mode</span></div><div className="mailbox-source-list">{connections.map((connection) => <button key={`imap-${connection.id}`} className={`mailbox-source ${selected.source === "imap" && selected.id === connection.id ? "active" : ""}`} onClick={() => { setSelected({ source: "imap", id: connection.id }); setResult(null); }}><Mail size={16} /><span><b>{connection.email_address}</b><small>IMAP · {connection.is_connected ? "connected" : "not tested"}</small></span><ArrowUpRight size={15} /></button>)}{googleMailboxes.map((mailbox) => <button key={`gmail-${mailbox.id}`} className={`mailbox-source ${selected.source === "gmail" && selected.id === mailbox.id ? "active" : ""}`} onClick={() => { setSelected({ source: "gmail", id: mailbox.id }); setResult(null); }}><ShieldCheck size={16} /><span><b>{mailbox.email_address}</b><small>Gmail OAuth · {mailbox.is_connected ? "connected" : "reconnect"}</small></span><ArrowUpRight size={15} /></button>)}</div><div className="button-row"><button className="secondary-button" onClick={connectGmail} disabled={gmailBusy || !config.google_gmail_oauth_configured}><ShieldCheck size={16} /> {gmailBusy ? "Opening Google..." : "Connect Gmail with OAuth"}</button>{selected.source === "imap" && selected.id && <button className="secondary-button" onClick={() => test(selected.id)}><Activity size={16} /> Test IMAP / SMTP</button>}</div>{!config.google_gmail_oauth_configured && <small className="muted">Gmail OAuth is available after the server client secret and redirect URI are configured.</small>}</section>
    {selected.id && selected.source === "imap" && <MailSyncPanel key={`sync-${selected.id}`} connId={selected.id} accountEmail={selectedLabel || ""} onNotice={onNotice} />}
    {selected.id && <EmailFetchInspector selectedLabel={selectedLabel} options={options} updateOption={updateOption} runFetch={runFetch} busy={busy} result={result} />}
  </div>;
}


function MailSyncPanel({ connId, accountEmail, onNotice }) {
  const [state, setState] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [retention, setRetention] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [testForm, setTestForm] = useState({ template_id: "", contact_id: "", to: "" });
  const [testResult, setTestResult] = useState(null);
  const [testError, setTestError] = useState("");

  const loadState = () => request(`/email/connections/${connId}/sync/state`).then(setState).catch(() => {});
  useEffect(() => {
    loadState();
    request("/templates").then((rows) => setTemplates(Array.isArray(rows) ? rows : [])).catch(() => {});
    request("/marketing-companies?has_email=1&limit=100").then((rows) => setContacts(Array.isArray(rows) ? rows : [])).catch(() => {});
  }, [connId]);

  const runSync = async (opts = {}) => {
    setBusy(true); setResult(null);
    try {
      const r = await request(`/email/connections/${connId}/sync`, { method: "POST", body: JSON.stringify({ batch: 25, ...opts }) });
      setResult(r); loadState();
      onNotice({ type: "success", text: `Sync: ${r.new} new, ${r.duplicates_skipped} deduped, ${r.raw_uploaded} raw + ${r.processed_uploaded} processed to GCS.` });
    } catch (e) { onNotice({ type: "error", text: e.message }); loadState(); }
    finally { setBusy(false); }
  };
  const runRetention = async () => {
    setBusy(true);
    try { const r = await request("/email/retention/cleanup", { method: "POST" }); setRetention(r); onNotice({ type: "success", text: `Retention: removed ${r.removed.raw} raw, ${r.removed.processed} processed, ${r.removed.attachments} attachments, ${r.removed.logs} log rows.` }); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
    finally { setBusy(false); }
  };
  const runTestSend = async (event) => {
    event.preventDefault(); setTestResult(null); setTestError("");
    setBusy(true);
    try {
      const body = { to: testForm.to, subject: "", body: "", html: true };
      if (testForm.template_id) body.template_id = Number(testForm.template_id);
      if (testForm.contact_id) body.contact_id = Number(testForm.contact_id);
      const r = await request(`/email/connections/${connId}/test-send`, { method: "POST", body: JSON.stringify(body) });
      setTestResult(r); onNotice({ type: "success", text: `Test sent to ${r.to}${r.rendered_for ? ` (personalized for ${r.rendered_for})` : ""}.` });
    } catch (e) { setTestError(e.message); onNotice({ type: "error", text: e.message }); }
    finally { setBusy(false); }
  };

  const cp = state && (state.stats ? { last_uid: state.last_uid, uidvalidity: state.uidvalidity, dedup: state.dedup_ids } : null);
  return <section className="panel mail-sync-panel">
    <div className="panel-heading"><div><div className="section-kicker">IMAP SYNC / CHECKPOINTS / GCS</div><h3>Mail sync & test send</h3><p className="muted">Read-only incremental fetch (20-50 per batch) - original mailbox is never modified.</p></div>
      <div className="button-row">
        <button className="primary-button" onClick={() => runSync({})} disabled={busy}>{busy ? "Working..." : "Sync new mail"}</button>
        <button className="secondary-button" onClick={() => runSync({ full: true })} disabled={busy}>Full resync</button>
        {result?.checkpoint?.next_before_uid > 0 && <button className="secondary-button" onClick={() => runSync({ before_uid: result.checkpoint.next_before_uid, last_uid_ignore: true })} disabled={busy}>Load older</button>}
        <button className="secondary-button" onClick={runRetention} disabled={busy}>Retention cleanup</button>
      </div>
    </div>
    <div className="mini-stats">
      <span><b>{state?.last_uid ?? 0}</b> last UID</span>
      <span><b>{state?.uidvalidity ?? 0}</b> UIDVALIDITY</span>
      <span><b>{state?.dedup_ids ?? 0}</b> Message-IDs cached</span>
      <span><b>{state?.totals?.fetched ?? 0}</b> fetched (all time)</span>
      <span><b>{state?.totals?.processed ?? 0}</b> processed</span>
      <span><b>{state?.totals?.duplicates_skipped ?? 0}</b> deduped</span>
      <span>Last sync: <b>{state?.last_sync_at ? String(state.last_sync_at).slice(0, 16) : "never"}</b> <span className="contact-tag">{state?.last_status || "idle"}</span></span>
      {state?.last_error && <span className="status-pill error">{state.last_error.slice(0, 80)}</span>}
    </div>
    {result && <div className="fetch-result"><div className="result-summary"><b>Batch: {result.fetched} fetched / {result.new} new</b><span>{result.duplicates_skipped} duplicates skipped - raw {result.raw_uploaded} EML + {result.attachments_uploaded} attachments + {result.processed_uploaded} processed docs uploaded{result.gcs_available ? "" : " (GCS unavailable)"}</span></div>
      {(result.errors || []).length > 0 && <p className="status-pill error">{result.errors.join("; ").slice(0, 200)}</p>}
      {(result.sample || []).length > 0 && <div className="table-wrap" style={{ marginTop: 8 }}><table><thead><tr><th>Date</th><th>From</th><th>Subject</th><th>Intent</th><th>Client/Company</th></tr></thead><tbody>{result.sample.map((m, i) => <tr key={m.id || i}><td><small>{String(m.date || "").slice(0, 16)}</small></td><td><small>{m.from_email || "-"}</small></td><td><small>{m.subject || "(no subject)"}</small></td><td><span className="contact-tag">{m.intent || "general"}</span></td><td><small>{m.client_name || m.company || "-"}</small></td></tr>)}</tbody></table></div>}
    </div>}
    {retention && <p className="muted" style={{ marginTop: 6 }}>Retention removed: {retention.removed.raw} raw (&gt;180d), {retention.removed.processed} processed (&gt;365d), {retention.removed.attachments} attachments (&gt;90d), {retention.removed.logs} log rows (&gt;365d). Mailbox untouched.</p>}
    <form onSubmit={runTestSend} className="form-panel" style={{ marginTop: 12 }}>
      <div className="form-heading"><div><div className="section-kicker">TEST SEND</div><h3>Preview = exactly what gets sent</h3></div></div>
      <div className="form-grid">
        <label>Template<select value={testForm.template_id} onChange={(e) => setTestForm({ ...testForm, template_id: e.target.value })}><option value="">Custom message</option>{templates.map((tpl) => <option key={tpl.id} value={tpl.id}>{tpl.name} ({tpl.channel})</option>)}</select></label>
        <label>Personalize for (email contact)<select value={testForm.contact_id} onChange={(e) => setTestForm({ ...testForm, contact_id: e.target.value })}><option value="">No contact</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.company} - {c.contact_name || "n/a"}</option>)}</select></label>
        <label>Send to<input value={testForm.to} onChange={(e) => setTestForm({ ...testForm, to: e.target.value })} placeholder={accountEmail || "defaults to your mailbox"} /></label>
        <button className="primary-button" disabled={busy || !testForm.template_id}>{busy ? "Sending..." : "Render + send test"}</button>
      </div>
      <small className="muted">Runs the same personalization pipeline as campaigns (fallbacks applied, unresolved placeholders blocked). Needs a template; add subject/body in the library first.</small>
      {testError && <p className="status-pill error">{testError}</p>}
      {testResult && <div className="fetch-result"><div className="result-summary"><b>Sent to {testResult.to}</b><span>{testResult.rendered_for ? `personalized for ${testResult.rendered_for} - ` : ""}Message-ID {testResult.message_id || "ok"}</span></div>
        <p><b>{testResult.subject}</b></p><details open><summary>Rendered body preview</summary><pre style={{ whiteSpace: "pre-wrap", maxHeight: 240, overflow: "auto" }}>{String(testResult.preview_body || "").replace(/<[^>]+>/g, " ").slice(0, 1200)}</pre></details>
      </div>}
    </form>
    {!!state?.recent_runs?.length && <details className="marketing-breakdown" style={{ marginTop: 10 }}><summary>Recent sync runs ({state.recent_runs.length})</summary><div className="table-wrap"><table><thead><tr><th>When</th><th>Job</th><th>Status</th><th>Detail</th></tr></thead><tbody>{state.recent_runs.map((r) => <tr key={r.id}><td><small>{String(r.started_at).slice(0, 16)}</small></td><td><small>{r.job}</small></td><td><span className="contact-tag">{r.status}</span></td><td><small>{r.detail.slice(0, 120)}</small></td></tr>)}</tbody></table></div></details>}
  </section>;
}

function EmailFetchInspector({ selectedLabel, options, updateOption, runFetch, busy, result }) {
  return <section className="panel email-inspector"><div className="panel-heading"><div><div className="section-kicker">FILTERED MAIL TEST</div><h3>{selectedLabel || "Select a mailbox"}</h3><p className="muted">Returns at most 50 messages. Full bodies stay hidden unless explicitly enabled.</p></div><button className="primary-button" onClick={runFetch} disabled={busy}><Search size={16} /> {busy ? "Fetching..." : "Fetch context"}</button></div><div className="filter-grid"><label>Search text<input value={options.query} onChange={(event) => updateOption("query", event.target.value)} placeholder="e.g. quotation" /></label><label>Sender contains<input value={options.sender} onChange={(event) => updateOption("sender", event.target.value)} placeholder="name or company" /></label><label>Intent<select value={options.intent} onChange={(event) => updateOption("intent", event.target.value)}><option value="">Any intent</option><option value="procurement">Procurement</option><option value="sales">Sales</option><option value="hiring">Hiring</option><option value="partnership">Partnership</option><option value="support">Support</option><option value="general">General</option></select></label><label>From date<input type="date" value={options.since} onChange={(event) => updateOption("since", event.target.value)} /></label><label>To date<input type="date" value={options.until} onChange={(event) => updateOption("until", event.target.value)} /></label><label>Limit<input type="number" min="1" max="50" value={options.limit} onChange={(event) => updateOption("limit", Math.min(50, Math.max(1, Number(event.target.value))))} /></label></div><div className="switch-row"><label><input type="checkbox" checked={options.unread_only} onChange={(event) => updateOption("unread_only", event.target.checked)} /> Unread only</label><label><input type="checkbox" checked={options.include_context} onChange={(event) => updateOption("include_context", event.target.checked)} /> Show short context</label><label><input type="checkbox" checked={options.include_body} onChange={(event) => updateOption("include_body", event.target.checked)} /> Include full body</label><label>Context chars<input type="number" min="80" max="1000" value={options.context_chars} onChange={(event) => updateOption("context_chars", Math.min(1000, Math.max(80, Number(event.target.value))))} /></label></div>{result && <div className="fetch-result"><div className="result-summary"><b>{result.count} matched</b><span>{result.scanned} scanned · {result.source}</span></div>{result.messages.length ? result.messages.map((message) => <article className="message-card" key={message.uid}><div className="message-heading"><b>{message.subject || "(no subject)"}</b><span className="contact-tag">{message.intent}</span></div><small>{message.sender || "Unknown sender"} · {message.date || "No date"}</small>{message.context && <p>{message.context}</p>}{message.body && <details><summary>Full body requested</summary><pre>{message.body}</pre></details>}</article>) : <div className="empty-state"><Search size={20} /><p>No messages matched these filters.</p></div>}</div>}</section>;
}

function Signals({ onNotice }) { const [output, setOutput] = useState(null); const [busy, setBusy] = useState(false); const run = async (path, body, label) => { setBusy(true); try { setOutput({ label, data: await request(path, { method: "POST", body: JSON.stringify(body) }) }); } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setBusy(false); } }; return <div className="content"><div className="page-heading"><div><div className="section-kicker">MARKET INTELLIGENCE</div><h2>Signal desk</h2><p className="muted">Queue the searches and background work that sharpen your next move.</p></div></div><div className="signal-actions"><button className="signal-action" onClick={() => run("/social/linkedin/search", { keywords: ["procurement", "scm", "hiring"] }, "LinkedIn hiring search")}><span><BriefcaseBusiness size={20} /></span><b>LinkedIn hiring search</b><small>Find hiring signals in procurement and SCM.</small><ArrowUpRight size={16} /></button><button className="signal-action" onClick={() => run("/social/reddit/search", {}, "Reddit hiring search")}><span><Search size={20} /></span><b>Reddit hiring search</b><small>Scan communities for useful conversations.</small><ArrowUpRight size={16} /></button><button className="signal-action" onClick={() => run("/social/youtube/search", { queries: ["hiring procurement", "supply chain"], max_results: 10 }, "YouTube signal scan")}><span><Video size={20} /></span><b>YouTube signal scan</b><small>Google-secured Data API v3 company/tech signals.</small><ArrowUpRight size={16} /></button><button className="signal-action" onClick={() => run("/scheduler/run", {}, "Cron sweep")}><span><RefreshCw size={20} /></span><b>Run cron sweep</b><small>Queue the scheduled pipeline tasks.</small><ArrowUpRight size={16} /></button></div>{busy && <div className="panel loading-inline"><RefreshCw size={18} className="spin" /> Working through the signal stream...</div>}{output && <section className="panel output-panel"><div className="panel-heading"><h3>{output.label}</h3><button className="icon-button" onClick={() => setOutput(null)} aria-label="Close"><X size={17} /></button></div><pre>{JSON.stringify(output.data, null, 2)}</pre></section>}</div>; }

function Scheduler({ onNotice }) {
  const [status, setStatus] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [nextStatus, nextTasks] = await Promise.all([request("/scheduler/status"), request("/scheduler/tasks")]);
      setStatus(nextStatus);
      setTasks(nextTasks.tasks || []);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, []);
  const runNow = async () => {
    setBusy(true);
    try {
      const result = await request("/scheduler/run", { method: "POST", body: JSON.stringify({ notify_email: true }) });
      const mailStatus = result.notification?.status === "sent"
        ? ` Email sent to ${result.notification.to}.`
        : result.notification?.status === "not_configured"
          ? " Add an SMTP connection to receive the run details by email."
          : "";
      onNotice({ type: "success", text: `Enqueued ${result.enqueued} tasks (${result.backend}).${mailStatus}` });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  const clearQueue = async () => {
    if (!window.confirm("Clear this workspace's queued tasks?")) return;
    setBusy(true);
    try {
      const result = await request("/scheduler/clear", { method: "POST", body: "{}" });
      onNotice({ type: "success", text: `Cleared ${result.cleared} queued tasks.` });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  return (
    <div className="content">
      <div className="page-heading">
        <div><div className="section-kicker">AUTOMATION</div><h2>Scheduler</h2><p className="muted">Customized cron queue, scoped to your workspace. Cloud Scheduler triggers the same endpoint in production.</p></div>
        <div className="button-row">
          <button className="secondary-button" onClick={clearQueue} disabled={busy}><Trash2 size={16} /> Clear queue</button>
          <button className="primary-button" onClick={runNow} disabled={busy}><Clock size={16} /> {busy ? "Queueing..." : "Run now"}</button>
        </div>
      </div>
      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">REGISTERED</div><h3>Recurring tasks</h3></div><button className="icon-button" onClick={load} aria-label="Refresh scheduler"><RefreshCw size={17} /></button></div>
          <div className="contact-list" role="list">
            {tasks.map((task) => (
              <div className="contact-row" key={task.name} role="listitem">
                <span className="contact-main"><b>{task.name}</b><small>{task.description}</small></span>
                <span className="contact-tag" title="Cron expression">{task.cron}</span>
              </div>
            ))}
            {!tasks.length && <div className="empty-state"><Clock size={22} /><p>No tasks registered.</p></div>}
          </div>
        </section>
        <section className="panel signal-panel">
          <div className="panel-heading"><div><div className="section-kicker">QUEUE</div><h3>Status</h3></div></div>
          <Service status={status?.scheduler === "running"} icon={Clock} label="Scheduler" value={status?.scheduler || "--"} />
          <Service status={status?.backend === "redis"} icon={Database} label="Queue backend" value={status?.backend || "--"} />
          <Service status icon={RefreshCw} label="Queued (you)" value={String(status?.queued_count ?? 0)} />
          <Service status icon={BriefcaseBusiness} label="Registered tasks" value={String(status?.registered_tasks ?? 0)} />
          {!!status?.queued_tasks?.length && <pre style={{ marginTop: 10, maxHeight: 220, overflow: "auto" }}>{JSON.stringify(status.queued_tasks, null, 2)}</pre>}
        </section>
      </div>
    </div>
  );
}

function Kpis({ onNotice }) {
  const [overview, setOverview] = useState(null);
  const [pipeline, setPipeline] = useState(null);
  const [outreach, setOutreach] = useState(null);
  const [costs, setCosts] = useState(null);
  const [web, setWeb] = useState(null);
  const load = async () => {
    try {
      const [o, p, out, c, w] = await Promise.all([request("/kpi/overview"), request("/kpi/pipeline"), request("/kpi/outreach"), request("/kpi/costs"), request("/kpi/website")]);
      setOverview(o); setPipeline(p); setOutreach(out); setCosts(c); setWeb(w);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, []);
  const rate = outreach?.delivery_rate == null ? "--" : `${Math.round(outreach.delivery_rate * 100)}%`;
  return (
    <div className="content">
      <div className="page-heading">
        <div><div className="section-kicker">BUSINESS KPI MONITORING</div><h2>Business KPIs</h2><p className="muted">Workspace-level funnel, outreach performance, and AI cost control.</p></div>
        <button className="icon-button" onClick={load} aria-label="Refresh KPIs"><RefreshCw size={17} /></button>
      </div>
      <div className="metric-grid">
        <Metric label="Total contacts" value={overview?.contacts_total ?? "--"} detail={`+${pipeline?.new_last_7_days ?? 0} last 7 days`} icon={Users} />
        <Metric label="Signals captured" value={overview ? overview.signals.linkedin + overview.signals.reddit : "--"} detail={`LinkedIn ${overview?.signals?.linkedin ?? 0} · Reddit ${overview?.signals?.reddit ?? 0}`} icon={Sparkles} accent />
        <Metric label="Messages sent" value={overview?.messages_sent ?? "--"} detail={`delivery ${rate}`} icon={Send} />
        <Metric label="AI spend" value={costs ? `$${costs.total_cost_usd}` : "--"} detail="all-time, micro-USD ledger" icon={BarChart3} />
      </div>
      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">PIPELINE FUNNEL</div><h3>Contacts by intent</h3></div></div>
          <div className="contact-list" role="list">
            {Object.entries(pipeline?.by_intent || {}).map(([intent, count]) => (
              <div className="contact-row" key={intent} role="listitem"><span className="contact-main"><b>{intent}</b></span><span className="contact-tag">{count}</span></div>
            ))}
            {!Object.keys(pipeline?.by_intent || {}).length && <div className="empty-state"><Users size={22} /><p>No contacts yet.</p></div>}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">OUTREACH & COST</div><h3>Campaign funnel</h3></div></div>
          <div className="contact-list" role="list">
            {Object.entries(outreach?.campaigns_by_status || {}).map(([status, count]) => (
              <div className="contact-row" key={status} role="listitem"><span className="contact-main"><b>{status}</b></span><span className="contact-tag">{count}</span></div>
            ))}
            {!Object.keys(outreach?.campaigns_by_status || {}).length && <div className="empty-state"><Send size={22} /><p>No campaigns yet.</p></div>}
          </div>
          {!!Object.keys(costs?.by_task || {}).length && (
            <pre style={{ marginTop: 10, maxHeight: 180, overflow: "auto" }}>{JSON.stringify(costs.by_task, null, 2)}</pre>
          )}
        </section>
      </div>
      <section className="panel" style={{ marginTop: 16 }} aria-label="Website traffic">
        <div className="panel-heading">
          <div><div className="section-kicker">WEBSITE TRAFFIC · GA4</div><h3>kalisoftai.com at a glance</h3></div>
          <span className="muted">{web?.available ? `${web.period.start} → ${web.period.end}` : "snapshot unavailable"}</span>
        </div>
        {!web?.available && <div className="empty-state"><BarChart3 size={22} /><p>No GA4 snapshot found.</p><small>Drop a Reports snapshot CSV in the GCS bucket to light this panel up.</small></div>}
        {web?.available && (
          <>
            <div className="metric-grid" style={{ marginBottom: 14 }}>
              <Metric label="Active users" value={web.totals.active_users} detail={`${web.totals.new_users} new`} icon={Users} accent />
              <Metric label="Engagement" value={`${web.totals.avg_engagement_seconds}s`} detail="avg per active user" icon={Activity} />
              <Metric label="Event count" value={web.totals.event_count} detail="all interactions" icon={Sparkles} />
              <Metric label="Top city" value={web.cities[0]?.city || "—"} detail={`${web.cities[0]?.active_users ?? 0} active users`} icon={Search} />
            </div>
            <div className="two-column">
              <div className="contact-list" role="list" aria-label="Top pages">
                <div className="section-kicker" style={{ padding: "4px 2px" }}>TOP PAGES</div>
                {web.pages.slice(0, 5).map((p) => (
                  <div className="contact-row" key={p.title} role="listitem">
                    <span className="contact-main"><b>{p.title}</b><small>{p.active_users} users · bounce {Math.round(p.bounce_rate * 100)}%</small></span>
                    <span className="contact-tag">{p.views} views</span>
                  </div>
                ))}
              </div>
              <div className="contact-list" role="list" aria-label="Traffic sources">
                <div className="section-kicker" style={{ padding: "4px 2px" }}>TRAFFIC SOURCES</div>
                {web.sources.slice(0, 5).map((s) => (
                  <div className="contact-row" key={s.source} role="listitem">
                    <span className="contact-main"><b>{s.source}</b></span>
                    <span className="contact-tag">{s.active_users} users</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function UatOps({ onNotice }) {
  const [uat, setUat] = useState(null);
  const [models, setModels] = useState(null);
  const [prompts, setPrompts] = useState(null);
  const [selectedPrompt, setSelectedPrompt] = useState("");
  const [stories, setStories] = useState([]);
  const [beh, setBeh] = useState(null);
  const [logs, setLogs] = useState(null);
  const [preflight, setPreflight] = useState(null);
  const [reviews, setReviews] = useState({ items: [], pending: 0, is_admin: false });
  const [reviewForm, setReviewForm] = useState({ comment: "", proposed_change: "" });
  const [reviewBusy, setReviewBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatBody, setChatBody] = useState("");
  const [chatModel, setChatModel] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatEndRef = React.useRef(null);

  const load = async () => {
    try {
      const [u, m, p, s, b, l, r] = await Promise.all([
        request("/ops/uat"), request("/ops/models"), request("/ops/prompt-samples"),
        request("/journey/stories?limit=8"), request("/journey/behaviours?days=30"),
        request("/ops/logs?limit=12"), request("/ops/prompt-reviews?limit=20"),
      ]);
      setUat(u); setModels(m); setPrompts(p); setStories(s); setBeh(b); setLogs(l); setReviews(r);
      setSelectedPrompt((cur) => cur || p.prompts?.[0]?.id || "");
      setChatModel((cur) => cur || m.chat_default || m.default || "");
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages, chatBusy]);

  const sendChat = async (event) => {
    event.preventDefault();
    const text = chatBody.trim();
    if (!text || chatBusy) return;
    const history = chatMessages.map((m) => ({ role: m.role, content: m.content }));
    setChatMessages((prev) => [...prev, { role: "user", content: text, at: new Date().toISOString() }]);
    setChatBody("");
    setChatBusy(true);
    try {
      const r = await request("/ops/chat", { method: "POST", body: JSON.stringify({ message: text, model: chatModel, history }) });
      setChatMessages((prev) => [...prev, { role: "assistant", content: r.reply, meta: r, at: new Date().toISOString() }]);
      if (r.notice) onNotice({ type: "error", text: r.notice });
    } catch (error) {
      onNotice({ type: "error", text: error.message });
      setChatMessages((prev) => [...prev, { role: "assistant", content: `Could not answer: ${error.message}`, meta: { error: true }, at: new Date().toISOString() }]);
    } finally { setChatBusy(false); }
  };

  const runChecks = async () => {
    setBusy(true);
    try {
      const r = await request("/ops/run-checks", { method: "POST" });
      setPreflight(r);
      onNotice({ type: r.summary.ready ? "success" : "error",
        text: `Checks: ${r.summary.pass} pass · ${r.summary.warn} warn · ${r.summary.fail} fail` });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  const submitReview = async (event) => {
    event.preventDefault();
    if (!selectedPrompt || !reviewForm.comment.trim()) return;
    setReviewBusy(true);
    try {
      await request("/ops/prompt-reviews", {
        method: "POST",
        body: JSON.stringify({ prompt_id: selectedPrompt, ...reviewForm }),
      });
      setReviewForm({ comment: "", proposed_change: "" });
      onNotice({ type: "success", text: "Prompt comment sent for human review." });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setReviewBusy(false); }
  };

  const decideReview = async (id, status) => {
    setReviewBusy(true);
    try {
      await request(`/ops/prompt-reviews/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ status, review_note: status === "approved" ? "Approved in UAT." : "Rejected in UAT." }),
      });
      onNotice({ type: "success", text: `Prompt review ${status}.` });
      await load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setReviewBusy(false); }
  };

  const prompt = prompts?.prompts?.find((p) => p.id === selectedPrompt);
  const enabledFeatures = uat ? uat.features.filter((f) => f.status === "enabled").length : 0;
  const totalFeatures = uat?.features?.length || 0;
  const nextScope = totalFeatures - enabledFeatures;
  const checksPass = preflight?.summary?.pass;

  return (
    <div className="content">
      <div className="page-heading">
        <div>
          <div className="section-kicker">PHASE · ERP-UAT</div>
          <h2>UAT &amp; operations</h2>
          <p className="muted">Guardrail checks, model selection, prompt samples, journey stories and logs.</p>
        </div>
        <div className="button-row">
          <button className="icon-button" onClick={load} aria-label="Refresh"><RefreshCw size={17} /></button>
          {uat?.is_admin && <button className="primary-button" onClick={runChecks} disabled={busy}><ShieldCheck size={16} /> {busy ? "Checking..." : "Run guardrail checks"}</button>}
        </div>
      </div>

      {uat && (
        <div className="kpi-strip">
          <div className="kpi brand"><div className="k-label">UAT window</div><div className="k-value">{uat.days_left ?? "—"}<span className="k-unit"> days</span></div><div className="k-sub">until {uat.enabled_until}</div></div>
          <div className="kpi"><div className="k-label">Features enabled</div><div className="k-value">{enabledFeatures}/{totalFeatures}</div><div className="k-sub">{nextScope} in next scope</div></div>
          <div className="kpi"><div className="k-label">Catalog models</div><div className="k-value">{models?.models?.length ?? "—"}</div><div className="k-sub">default SLM {models?.chat_default || "—"}</div></div>
          <div className="kpi"><div className="k-label">Guardrail checks</div><div className="k-value">{checksPass != null ? `${checksPass}/${preflight?.checks?.length ?? 0}` : "not run"}</div><div className="k-sub">{preflight ? (preflight.summary.ready ? "ready to deploy" : "needs attention") : "run to verify"}</div></div>
        </div>
      )}

      {uat && (
        <div className="panel" style={{ marginBottom: 14 }}>
          <div className="panel-heading">
            <div>
              <div className="section-kicker">ROLLOUT</div>
              <h3>{uat.uat_active ? "UAT active" : "UAT closed"} · {uat.deploy_env} · {uat.erp_master}</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>{uat.features.filter((f) => f.status === "enabled").length} of {uat.features.length} features enabled · window ends {uat.enabled_until}</p>
            </div>
            <span className={uat.uat_active ? "pill-ok" : "pill-warn"}>{uat.days_left ?? "?"} day(s) left · until {uat.enabled_until}</span>
          </div>
          <div className="uat-progress">
            <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, ((uat.days_left ?? 0) / 7) * 100))}%` }} /></div>
            <small>{uat.days_left ?? 0} of 7 days remaining</small>
          </div>
          <div className="funnel" style={{ marginTop: 10 }}>
            {uat.features.map((f) => (
              <div className={`funnel-step feature-chip ${f.status === "enabled" ? "on" : "next"}`} key={f.name}>
                <small>{f.status}</small><b style={{ fontSize: 12.5 }}>{f.name}</b>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">MODEL SELECTION</div><h3>Models &amp; human review</h3></div><Sparkles size={16} className="muted" /></div>
          <p className="muted" style={{ fontSize: 11, marginTop: -4 }}>Default: <b>{models?.default}</b> · human review {models?.human_review_required ? "required" : "optional"}</p>
          <div className="contact-list">
            {(models?.models || []).map((m) => (
              <div className="contact-row" key={m.id}>
                <span className="contact-avatar">{m.provider.slice(0, 1).toUpperCase()}</span>
                <span className="contact-main">
                  <b>{m.label}{m.id === models?.default && <span className="default-badge">default</span>}</b>
                  <small>{m.tier} · {m.context} context · {m.best_for.join(" · ")}</small>
                  <small>₹{m.cost_inr_per_1k[0]}/₹{m.cost_inr_per_1k[1]} per 1K in/out · PII {m.pii_allowed ? "allowed" : "blocked"}</small>
                </span>
                <span className={m.human_review ? "pill-warn" : "pill-ok"}>{m.human_review ? "review" : "auto"}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">PROMPT SAMPLES · {prompts?.version}</div><h3>Weekly prompts (20:00–22:00 IST)</h3></div><Database size={16} className="muted" /></div>
          <select value={selectedPrompt} onChange={(e) => setSelectedPrompt(e.target.value)}>
            {(prompts?.prompts || []).map((p) => <option key={p.id} value={p.id}>{p.id} — {p.task}</option>)}
          </select>
          {prompts?.schedule && (
            <p className="muted prompt-meta">
              Schedule <b>{prompts.schedule.window}</b> ({prompts.schedule.timezone}) · default <b>{prompts.models?.default}</b> · fallback {prompts.models?.fallback_chain?.join(" → ")}
            </p>
          )}
          {prompt && (
            <>
              <div className="muted" style={{ fontSize: 11, margin: "8px 0 4px" }}>
                model <b>{prompt.model}</b> · {prompt.tier} · json {prompt.json_mode ? "yes" : "no"} · human review {prompt.human_review ? "yes" : "no"}
              </div>
              <pre className="message-preview" style={{ maxHeight: 140, overflow: "auto" }}>{prompt.template}</pre>
              <div className="section-kicker" style={{ marginTop: 8 }}>SAMPLE INPUT</div>
              <pre className="message-preview" style={{ maxHeight: 110, overflow: "auto", fontSize: 11 }}>{JSON.stringify(prompt.sample_input, null, 1)}</pre>
              <div className="section-kicker" style={{ marginTop: 8 }}>EXPECTED OUTPUT</div>
              <pre className="message-preview" style={{ maxHeight: 130, overflow: "auto", fontSize: 11 }}>{JSON.stringify(prompt.expected_output, null, 1)}</pre>
              <div className="section-kicker" style={{ marginTop: 12 }}>HUMAN REVIEW / REFINEMENT</div>
              <form onSubmit={submitReview}>
                <textarea className="voice-text" rows={2} placeholder="What should change in this prompt?" value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} />
                <input placeholder="Proposed change (optional)" value={reviewForm.proposed_change} onChange={(e) => setReviewForm({ ...reviewForm, proposed_change: e.target.value })} />
                <button className="secondary-button" disabled={reviewBusy || !reviewForm.comment.trim()}><Send size={14} /> {reviewBusy ? "Sending..." : "Send comment"}</button>
              </form>
              <div className="section-kicker" style={{ marginTop: 12 }}>REVIEW QUEUE ({reviews.pending || 0} pending)</div>
              {(reviews.items || []).slice(0, 4).map((item) => (
                <div className="review-card" key={item.id}>
                  <div className="chat-head"><b>{item.prompt_id} / {item.status}</b><small>{String(item.created_at).slice(0, 16)}</small></div>
                  <p>{item.comment}</p>
                  {item.proposed_change && <small className="muted">{item.proposed_change}</small>}
                  <small className="muted">by {item.submitted_by}{item.reviewed_by ? ` / reviewed by ${item.reviewed_by}` : ""}</small>
                  {uat?.is_admin && item.status === "pending" && (
                    <div className="button-row" style={{ marginTop: 8 }}>
                      <button className="primary-button" onClick={() => decideReview(item.id, "approved")} disabled={reviewBusy}><Check size={14} /> Approve</button>
                      <button className="secondary-button danger-button" onClick={() => decideReview(item.id, "rejected")} disabled={reviewBusy}><X size={14} /> Reject</button>
                    </div>
                  )}
                </div>
              ))}
              {!(reviews.items || []).length && <small className="muted">No prompt comments yet.</small>}
            </>
          )}
        </section>
      </div>

      {uat?.is_admin && (
        <section className="panel chat-panel" style={{ marginTop: 14 }}>
          <div className="panel-heading">
            <div>
              <div className="section-kicker">DAILY RATE CHAT</div>
              <h3>Ask the sales copilot</h3>
              <p className="muted chat-sub">Signed-in Kalika users can ask about rates, film costing and dispatch. The Gemma local SLM runs first; pick a cloud model only when needed.</p>
            </div>
            <div className="chat-model-picker">
              <label htmlFor="uat-chat-model">Model</label>
              <select id="uat-chat-model" value={chatModel} onChange={(e) => setChatModel(e.target.value)} disabled={chatBusy}>
                {(models?.models || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}{m.is_default ? " · default SLM" : ""}{m.available ? "" : " · offline"}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="chat-status-row">
            <span className={models?.providers?.ollama ? "pill-ok" : "pill-warn"}>Ollama {models?.providers?.ollama ? "live" : "offline"}</span>
            <span className={models?.providers?.gemini ? "pill-ok" : "pill-warn"}>Gemini {models?.providers?.gemini ? "configured" : "not configured"}</span>
            <span className={models?.providers?.gemma ? "pill-ok" : "pill-warn"}>Gemma {models?.providers?.gemma ? "configured" : "not configured"}</span>
            <span className="chat-hint">PII is redacted by guardrails before any prompt leaves the server.</span>
          </div>
          <div className="uat-chat-thread">
            {!chatMessages.length && (
              <div className="chat-welcome">
                <Bot size={22} />
                <div><b>Try a live prompt</b><p>“Which dispatch lines need follow-up today?” · “Draft a short rate follow-up for a packaging buyer.”</p></div>
              </div>
            )}
            {chatMessages.map((m, i) => (
              <div className={`uat-chat-msg ${m.role}`} key={i}>
                <span className="chat-avatar">{m.role === "user" ? "You" : "AI"}</span>
                <div className="uat-chat-bubble">
                  <div className="uat-chat-meta">
                    <b>{m.role === "user" ? "You" : (m.meta?.model || "Assistant")}</b>
                    <span>{m.role === "user" ? "admin" : (m.meta?.provider || "")}{m.meta?.latency_ms ? ` · ${m.meta.latency_ms}ms` : ""}</span>
                    {m.meta?.fallback_used && <span className="status-pill pending">fallback</span>}
                  </div>
                  <p>{m.content}</p>
                  {m.meta && !m.meta.error && (
                    <div className="uat-chat-facts">
                      <span>in {m.meta.input_tokens ?? "—"} tok</span>
                      <span>out {m.meta.output_tokens ?? "—"} tok</span>
                      <span>cost ${((m.meta.cost_micros || 0) / 1e6).toFixed(4)}</span>
                      {m.meta?.guardrails?.prompt?.pii?.length > 0 && <span className="pill-warn">PII redacted</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {chatBusy && <div className="uat-chat-msg assistant"><span className="chat-avatar">AI</span><div className="uat-chat-bubble typing"><i /><i /><i /></div></div>}
            <div ref={chatEndRef} />
          </div>
          <form className="uat-chat-input" onSubmit={sendChat}>
            <input value={chatBody} onChange={(e) => setChatBody(e.target.value)} placeholder="Ask about dispatch, orders, rates, field updates..." disabled={chatBusy} />
            <button className="primary-button" disabled={chatBusy || !chatBody.trim()}><Send size={15} /> {chatBusy ? "Thinking..." : "Send"}</button>
            <button type="button" className="secondary-button" onClick={() => setChatMessages([])} disabled={chatBusy || !chatMessages.length}>Clear</button>
          </form>
        </section>
      )}

      {preflight && (
        <section className="panel table-panel" style={{ marginTop: 14 }}>
          <div className="table-toolbar">
            <div><div className="section-kicker">GUARDRAIL CHECKS</div><h3>{preflight.summary.pass} pass · {preflight.summary.warn} warn · {preflight.summary.fail} fail</h3></div>
            <span className={preflight.summary.ready ? "pill-ok" : "pill-warn"}>{preflight.summary.ready ? "ready to deploy" : "needs attention"}</span>
          </div>
          <div className="check-summary">
            <span className="check-tile pass"><b>{preflight.summary.pass}</b> pass</span>
            <span className="check-tile warn"><b>{preflight.summary.warn}</b> warn</span>
            <span className="check-tile fail"><b>{preflight.summary.fail}</b> fail</span>
            <span className="check-tile total"><b>{preflight.checks.length}</b> total checks</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Layer</th><th>Check</th><th>Status</th><th>Detail</th><th>Remediation</th></tr></thead>
              <tbody>
                {preflight.checks.map((c) => (
                  <tr key={c.layer + c.id}>
                    <td>{c.layer}</td><td className="table-person">{c.id}</td>
                    <td><span className={c.status === "pass" ? "pill-ok" : "pill-warn"}>{c.status}</span></td>
                    <td><small>{c.detail}</small></td>
                    <td><small className="muted">{c.remediation || "—"}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="two-column" style={{ marginTop: 14 }}>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">CUSTOMER JOURNEY</div><h3>Recent stories</h3></div><span className="muted">{beh?.total ?? 0} events / {beh?.days ?? 30}d</span></div>
          <div className="contact-list">
            {stories.map((s) => (
              <div className="contact-row" key={s.contact_id}>
                <span className="contact-avatar">{(s.customer_type_label || "?")[0]}</span>
                <span className="contact-main">
                  <b>{s.customer_type_label} · contact #{s.contact_id}</b>
                  <small>{s.current_stage} · next: {s.next_action_template || "—"} · {s.timeline.length} events</small>
                  <small className="muted">{s.feedback_prompt}</small>
                </span>
              </div>
            ))}
            {!stories.length && <div className="empty-state"><Users size={20} /><p>No journey events yet.</p><small>Events are recorded from the feedback pipeline and manual logging.</small></div>}
          </div>
        </section>

        <section className="panel table-panel">
          <div className="table-toolbar"><div><div className="section-kicker">LOGS</div><h3>Sync runs &amp; model usage</h3></div></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Type</th><th>Job / model</th><th>Status</th><th>When</th></tr></thead>
              <tbody>
                {(logs?.sync_runs || []).slice(0, 6).map((r) => (
                  <tr key={"s" + r.id}><td>sync</td><td className="table-person">{r.job}</td><td>{r.status}</td><td><small>{r.finished_at || r.started_at}</small></td></tr>
                ))}
                {(logs?.model_usage || []).slice(0, 6).map((u) => (
                  <tr key={"u" + u.id}><td>llm</td><td className="table-person">{u.model} · {u.task}</td><td>{u.fallback_used === "True" ? "fallback" : "ok"}</td><td><small>{u.created_at}</small></td></tr>
                ))}
                {(logs?.audit || []).slice(0, 4).map((a) => (
                  <tr key={"a" + a.id}><td>audit</td><td className="table-person">{a.action}{a.resource_type ? ` · ${a.resource_type}` : ""}</td><td>{a.status}</td><td><small>{a.created_at}</small></td></tr>
                ))}
                {!(logs?.sync_runs?.length || logs?.model_usage?.length || logs?.audit?.length) && <tr><td colSpan={4}><small className="muted">No logs yet — run checks or use the pipeline.</small></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function FieldDesk({ onNotice, user, onNavigate }) {
  const [team, setTeam] = useState(null);
  const [note, setNote] = useState("");
  const [recording, setRecording] = useState(false);
  const [recSupported, setRecSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [visits, setVisits] = useState([]);
  const [activeView, setActiveView] = useState("voice");
  const recogRef = React.useRef(null);

  const load = async () => {
    try {
      const [tm, vs] = await Promise.all([
        request("/team/messages?limit=40"),
        request("/visits?limit=20").catch(() => []),
      ]);
      setTeam(tm);
      setVisits(Array.isArray(vs) ? vs : []);
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };
  const syncVisits = async () => {
    try {
      const r = await request("/visits/samples", { method: "POST" });
      onNotice({
        type: "success",
        text: `Sample tracker records loaded: ${r.created} new, ${r.existing} existing.`,
      });
      load();
    } catch (e) {
      onNotice({ type: "error", text: e.message });
    }
  };
  useEffect(() => {
    load();
  }, []);

  const startVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setRecSupported(false);
      onNotice({
        type: "error",
        text: "Speech-to-text not supported in this browser — type the update instead.",
      });
      return;
    }
    const recog = new SR();
    recog.lang = "en-IN";
    recog.interimResults = true;
    recog.continuous = true;
    recog.onresult = (event) => {
      let text = "";
      for (const result of event.results) text += result[0].transcript + " ";
      setNote(text.trim());
    };
    recog.onerror = () => {
      setRecording(false);
    };
    recog.onend = () => setRecording(false);
    recogRef.current = recog;
    recog.start();
    setRecording(true);
  };
  const stopVoice = () => {
    recogRef.current?.stop();
    setRecording(false);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try {
      await request("/team/messages", {
        method: "POST",
        body: JSON.stringify({
          kind: "field_update",
          body: note.trim(),
          meta: { source: "field_desk", via: recording ? "voice" : "voice-or-text" },
        }),
      });
      setNote("");
      onNotice({ type: "success", text: "Field update sent for approval." });
      load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const review = async (id, decision) => {
    try {
      await request(`/team/messages/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      });
      onNotice({ type: "success", text: `Update ${decision}.` });
      load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const isField = (user?.email || "").startsWith("field@");
  const pending = (team?.messages || []).filter((m) => m.status === "pending");
  const reviewed = (team?.messages || []).filter((m) => m.status !== "pending");

  return (
    <div className="content dash">
      <div className="page-heading">
        <div>
          <div className="section-kicker">FIELD → SALES · VOICE ENABLED</div>
          <h2>Field desk</h2>
          <p className="muted">
            Record voice notes or review industrial plant visit milestones across Chakan, Supa &amp; Ranjangaon.
          </p>
        </div>
        <div className="button-row">
          <button className="secondary-button" onClick={() => onNavigate?.("visits")}>
            <MapPin size={15} /> Company history
          </button>
          <button className="secondary-button" onClick={syncVisits} title="Inserts sample visit records">
            <RefreshCw size={15} /> Load sample visits
          </button>
          <button className="secondary-button" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <button
          className={activeView === "voice" ? "primary-button" : "secondary-button"}
          onClick={() => setActiveView("voice")}
          style={{ flex: 1, minHeight: 38 }}
        >
          <Mic size={15} /> Voice Intake &amp; Approvals ({pending.length})
        </button>
        <button
          className={activeView === "visits" ? "primary-button" : "secondary-button"}
          onClick={() => setActiveView("visits")}
          style={{ flex: 1, minHeight: 38 }}
        >
          <MapPin size={15} /> Plant Visits Tracker ({visits.length})
        </button>
      </div>

      {activeView === "voice" ? (
        <div className="two-column">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <div className="section-kicker">NEW FIELD UPDATE</div>
                <h3>Voice note → text</h3>
              </div>
              <Mic size={19} className="muted" />
            </div>
            <form onSubmit={submit}>
              <div className="voice-recorder">
                <button
                  type="button"
                  className={`record-button ${recording ? "recording" : ""}`}
                  onClick={recording ? stopVoice : startVoice}
                >
                  {recording ? <Square size={20} /> : <Mic size={20} />}
                </button>
                <div>
                  <b>{recording ? "Listening... speak now" : "Tap to record"}</b>
                  <p className="muted">
                    {recSupported
                      ? "Speech converts to text below — edit before sending."
                      : "Browser speech-to-text unavailable — type below."}
                  </p>
                </div>
              </div>
              <textarea
                className="voice-text"
                rows={5}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Visited Mahindra Accelo, Supa — met SCM head, they need 2,000 kg HDPE rolls by next Friday..."
              />
              <div className="button-row">
                <button className="primary-button" disabled={busy || !note.trim()}>
                  <Send size={15} /> Send for approval
                </button>
                <button type="button" className="secondary-button" onClick={() => setNote("")}>
                  Clear
                </button>
              </div>
            </form>

            <div className="panel-heading" style={{ marginTop: 22 }}>
              <div>
                <div className="section-kicker">REVIEW QUEUE · TWO-OPTION</div>
                <h3>Pending approval ({pending.length})</h3>
              </div>
              <ShieldCheck size={19} className="muted" />
            </div>
            {pending.map((m) => (
              <div className="review-card" key={m.id}>
                <div className="chat-head">
                  <b>{m.author_name}</b>
                  <small>{String(m.created_at).slice(5, 16)}</small>
                </div>
                <p>{m.body}</p>
                {m.meta?.transcript && <small className="chat-transcript">🎙 {m.meta.transcript.slice(0, 200)}</small>}
                <div className="button-row" style={{ marginTop: 10 }}>
                  <button className="primary-button" onClick={() => review(m.id, "approved")}>
                    <Check size={15} /> Approve
                  </button>
                  <button className="secondary-button danger-button" onClick={() => review(m.id, "rejected")}>
                    <X size={15} /> Reject
                  </button>
                </div>
              </div>
            ))}
            {!pending.length && (
              <div className="empty-state">
                <Check size={22} />
                <p>Queue is clear.</p>
                <small>
                  {isField ? "Your updates will appear here until approved." : "New field updates land here for your review."}
                </small>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <div className="section-kicker">TEAM FEED</div>
                <h3>Reviewed updates</h3>
              </div>
              <Users size={19} className="muted" />
            </div>
            <div className="chat-thread">
              {reviewed.map((m) => (
                <div className={`chat-row kind-${m.kind}`} key={m.id}>
                  <span className="contact-avatar small">{(m.author_name || "?")[0].toUpperCase()}</span>
                  <div className="chat-main">
                    <div className="chat-head">
                      <b>{m.author_name}</b>
                      <small>{String(m.created_at).slice(5, 16)}</small>
                      <span className={`status-pill ${m.status}`}>{m.status}</span>
                    </div>
                    <p>{m.body}</p>
                    {m.reviewed_by && <small className="muted">reviewed by {m.reviewed_by}</small>}
                  </div>
                </div>
              ))}
              {!reviewed.length && (
                <div className="empty-state">
                  <Users size={22} />
                  <p>Nothing reviewed yet.</p>
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">INDUSTRIAL PLANT VISITS (4,000+ MILESTONE)</div>
              <h3>Recent Field Visits</h3>
            </div>
            <button className="secondary-button" onClick={syncVisits}>
              <RefreshCw size={14} /> Load sample visits
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Company</th>
                  <th>Contact</th>
                  <th>Purpose</th>
                  <th>Outcome</th>
                  <th>Location</th>
                  <th>Follow-up</th>
                </tr>
              </thead>
              <tbody>
                {visits.map((v) => (
                  <tr key={v.id}>
                    <td><small>{v.visit_date || "-"}</small></td>
                    <td>
                      <b>{v.company}</b>
                      <br />
                      <small className="muted">{v.sales_person || ""}</small>
                    </td>
                    <td>
                      <small>{v.meet_person || v.contact_name || "-"}</small>
                      <br />
                      <small>{v.contact_phone || "-"}</small>
                    </td>
                    <td><small>{v.purpose || "-"}</small></td>
                    <td><small>{v.outcome || "-"}</small></td>
                    <td><small>{(v.meet_home_location || v.map_location || "-").slice(0, 35)}</small></td>
                    <td><small>{v.follow_up_date || "-"}</small></td>
                  </tr>
                ))}
                {!visits.length && (
                  <tr>
                    <td colSpan={7}>
                      <small className="muted">No visit records found. Click Load sample visits.</small>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}


function Visits({ onNotice }) {
  const [rows, setRows] = React.useState([]);
  const [q, setQ] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const load = async () => {
    setBusy(true);
    try { setRows(await request(`/visits?company=${encodeURIComponent(q)}&limit=100`)); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
    finally { setBusy(false); }
  };
  const syncSamples = async () => {
    try { const r = await request("/visits/samples", { method: "POST" }); onNotice({ type: "success", text: `Sample tracker records loaded: ${r.created} new, ${r.existing} existing.` }); load(); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  React.useEffect(() => { load(); }, []);
  return (
    <div className="content">
      <div className="page-heading"><div><div className="section-kicker">FIELD-DESK / LAST VISIT DATA</div><h2>Company visit history</h2><p className="muted">Latest visit records with contact, outcome, follow-up and notes. The live Sales Tracker feed is not connected yet; "Load sample records" inserts a small curated set so the format can be reviewed.</p></div>
        <div className="button-row"><button className="secondary-button" onClick={syncSamples} title="Inserts the built-in sample visit records (no live tracker connection)"><RefreshCw size={15} /> Load sample records</button><button className="secondary-button" onClick={load} disabled={busy}><RefreshCw size={15} /> Refresh</button></div></div>
      <section className="panel">
        <div className="search-field" style={{maxWidth:360, marginBottom:10}}><Search size={16} /><input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search company" onKeyDown={(e)=>{ if(e.key==='Enter') load(); }} /></div>
        <div className="contact-table" role="region" tabIndex={0}><table><thead><tr><th>Visit date</th><th>Company</th><th>Contact / Mobile</th><th>Purpose</th><th>Outcome</th><th>Location</th><th>Follow-up</th><th>Notes</th></tr></thead><tbody>
          {rows.map(v => (
            <tr key={v.id}>
              <td><small>{v.visit_date||"-"}</small></td>
              <td><b>{v.company}</b><br/><small className="muted">{v.sales_person||""}</small></td>
              <td><small>{v.meet_person||v.contact_name||"-"}</small><br/><small>{v.contact_phone||"-"}</small></td>
              <td><small>{v.purpose||"-"}</small></td>
              <td><small>{v.outcome||"-"}</small></td>
              <td><small>{v.meet_home_location||v.map_location||"-"}</small></td>
              <td><small>{v.follow_up_date||"-"}</small></td>
              <td><small title={v.notes}>{(v.notes||"-").slice(0,80)}{(v.notes||"").length>80?"...":""}</small></td>
            </tr>))}
          {!rows.length && <tr><td colSpan={8}><div className="empty-state"><p>No visit records yet. Use "Sync tracker records".</p></div></td></tr>}
        </tbody></table></div>
      </section>
    </div>);
}

function Outreach({ onNotice }) {
  const [templates, setTemplates] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [meta, setMeta] = useState({ channels: [], strategies: [], funnel_stages: [] });
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "Outreach campaign", channel: "email", strategy: "cold_outreach", limit: 10, intent: "", contact_type: "contacts", q: "", category: "", call_status: "", funnel_stage: "" });

  const load = async () => {
    try {
      const [tpls, camps, m] = await Promise.all([request("/templates"), request("/campaigns"), request("/templates/meta")]);
      setTemplates(tpls); setCampaigns(camps); setMeta(m);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  useEffect(() => { load(); }, []);
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const seed = async () => { setBusy(true); try { const result = await request("/templates/seed", { method: "POST" }); onNotice({ type: "success", text: `Seeded ${result.created} templates.` }); load(); } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setBusy(false); } };
  const pickTemplate = (template) => { setSelected(template); setForm((current) => ({ ...current, channel: template.channel, strategy: template.strategy })); };
  const createCampaign = async () => {
    if (!selected) return onNotice({ type: "error", text: "Select a template first." });
    setBusy(true);
    try {
      const body = {
        name: form.name,
        channel: form.channel,
        strategy: form.strategy,
        template_id: selected.id,
        use_ai: true,
        filter: {
          limit: Number(form.limit) || 10,
          intent: form.intent,
          contact_type: form.contact_type,
          q: form.q,
          category: form.category,
          call_status: form.call_status,
          funnel_stage: form.funnel_stage,
        },
      };
      const campaign = await request("/campaigns", { method: "POST", body: JSON.stringify(body) });
      setDetail(campaign); onNotice({ type: "success", text: `Generated ${campaign.total} messages for review.` }); load();
    } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setBusy(false); }
  };
  const openCampaign = async (id) => { try { setDetail(await request(`/campaigns/${id}`)); } catch (error) { onNotice({ type: "error", text: error.message }); } };
  const approve = async () => { if (!detail) return; setBusy(true); try { setDetail(await request(`/campaigns/${detail.id}/approve`, { method: "POST" })); onNotice({ type: "success", text: "Approved — ready to send." }); } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setBusy(false); } };
  const send = async () => {
    if (!detail || detail.status !== "approved") return;
    if (!window.confirm(`Send ${detail.total} approved messages in ${detail.name}?`)) return;
    setBusy(true);
    try {
      const result = await request(`/campaigns/${detail.id}/send`, { method: "POST" });
      onNotice({ type: "success", text: `Sent ${result.sent}, failed ${result.failed}, queued ${result.skipped}.` });
      setDetail(await request(`/campaigns/${detail.id}`));
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };

  return (
    <div className="content">
      <div className="page-heading">
        <div>
          <div className="section-kicker">TEMPLATES & BULK OUTREACH</div>
          <h2>Outreach</h2>
          <p className="muted">Pick a sales strategy, personalise with Gemma, review, then send by email, WhatsApp or WeChat.</p>
        </div>
        <button className="secondary-button" onClick={seed} disabled={busy}><Sparkles size={16} /> Seed templates</button>
      </div>

      <section className="panel" aria-label="Templates">
        <div className="panel-heading"><h3>Templates ({templates.length})</h3><span className="muted">Channel &amp; funnel strategy</span></div>
        <div className="contact-list" role="list">
          {templates.map((template) => (
            <button key={template.id} role="listitem" className={`contact-row ${selected?.id === template.id ? "selected" : ""}`} style={{ width: "100%", textAlign: "left", border: 0, background: selected?.id === template.id ? "#eef6ef" : "transparent" }} onClick={() => pickTemplate(template)} aria-pressed={selected?.id === template.id}>
              <span className="contact-main"><b>{template.name}</b><small>{template.subject || template.body.slice(0, 70)}</small></span>
              <span className="contact-tag">{template.channel}</span>
              <span className="contact-tag">{template.strategy}</span>
            </button>
          ))}
          {!templates.length && <div className="empty-state"><Sparkles size={22} /><p>No templates yet.</p><small>Click "Seed templates" to load Kalisoft defaults.</small></div>}
        </div>
        {selected && <details className="outreach-template-preview">
          <summary><span>View selected template</span><b>{selected.name}</b></summary>
          <div className="template-preview-body">
            {selected.subject && <p><b>Subject:</b> {selected.subject}</p>}
            <pre>{selected.body}</pre>
            {!!selected.variables?.length && <small>Personalization fields: {selected.variables.join(", ")}</small>}
          </div>
        </details>}
      </section>

      <section className="panel" style={{ marginTop: 16 }} aria-label="Build campaign">
        <div className="panel-heading"><h3>Build a campaign</h3><span className="muted">{selected ? `Using: ${selected.name}` : "Select a template above"}</span></div>
        <div className="form-grid">
          <label>Campaign name<input value={form.name} onChange={(event) => update("name", event.target.value)} /></label>
          <label>Channel
            <select value={form.channel} onChange={(event) => update("channel", event.target.value)}>
              {(meta.channels.length ? meta.channels : ["email", "whatsapp", "linkedin", "wechat"]).map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label>Strategy
            <select value={form.strategy} onChange={(event) => update("strategy", event.target.value)}>
              {(meta.strategies.length ? meta.strategies : ["cold_outreach", "follow_up", "nurture"]).map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label>Recipient list
            <select value={form.contact_type} onChange={(event) => update("contact_type", event.target.value)}>
              <option value="contacts">My contacts</option>
              <option value="marketing_companies">Marketing companies</option>
            </select>
          </label>
          <label>Search recipients<input placeholder="Company, contact, email, phone or requirement" value={form.q} onChange={(event) => update("q", event.target.value)} /></label>
          {form.contact_type === "marketing_companies" ? <>
            <label>Company category<input placeholder="Any category" value={form.category} onChange={(event) => update("category", event.target.value)} /></label>
            <label>Call status<input placeholder="Any call status" value={form.call_status} onChange={(event) => update("call_status", event.target.value)} /></label>
            <label>Funnel stage
              <select value={form.funnel_stage} onChange={(event) => update("funnel_stage", event.target.value)}>
                <option value="">All stages</option><option value="awareness">Awareness</option><option value="interest">Interest</option><option value="decision">Decision</option><option value="action">Action / purchase</option>
              </select>
            </label>
          </> : <>
          <label>Intent filter<input placeholder="e.g. procurement" value={form.intent} onChange={(event) => update("intent", event.target.value)} /></label>
          </>}
          <label>Maximum recipients<input type="number" min="1" max="1000" value={form.limit} onChange={(event) => update("limit", event.target.value)} /></label>
          <button className="primary-button" onClick={createCampaign} disabled={busy || !selected}>{busy ? "Working..." : "Generate for review"}</button>
        </div>
        <small className="muted">Messages are generated for human review first. Nothing sends until you approve.</small>
      </section>

      {detail && (
        <section className="panel" style={{ marginTop: 16 }} aria-label="Review and send">
          <div className="panel-heading">
            <h3>Review — {detail.name} (#{detail.id})</h3>
            <span className="contact-tag">{detail.status}</span>
          </div>
          <p className="campaign-recipient-count">{Math.min(detail.sent_count + detail.failed_count, detail.total)}/{detail.total} sent · Viewed {detail.opened_count || 0} ({detail.sent_count ? Math.round(((detail.opened_count || 0) / detail.sent_count) * 100) : 0}%)</p>
          <div className="bar-track" style={{ margin: "4px 0 8px" }}><div className="bar-fill" style={{ width: `${detail.total ? Math.min(100, Math.round(((detail.sent_count + detail.failed_count) / detail.total) * 100)) : 0}%` }} /></div>
          <div className="button-row" style={{ marginBottom: 10 }}>
            <button className="secondary-button" onClick={approve} disabled={busy || detail.status !== "pending_review"}>Approve all</button>
            <button className="primary-button" onClick={send} disabled={busy || detail.status !== "approved"}><Send size={16} /> Send approved</button>
          </div>
          <div className="campaign-recipient-list" role="list">
            {detail.messages.map((message) => (
              <details className="campaign-recipient" key={message.id} role="listitem">
                <summary><span><b>{message.contact_name || "(no name)"}</b><small>{message.to_address || "(no address)"}</small></span><span className="contact-tag">{message.status}</span>{message.status === "opened" && <span className="contact-tag">viewed {message.opened_at ? String(message.opened_at).slice(0, 16) : ""}</span>}</summary>
                <div className="campaign-message-detail">
                  <b>{message.rendered_subject || "(no subject)"}</b>
                  <p style={{ whiteSpace: "pre-wrap" }}>{message.rendered_body}</p>
                  <small className="muted">Sent: {message.sent_at ? String(message.sent_at).slice(0, 16) : "—"} · Viewed: {message.opened_at ? `${String(message.opened_at).slice(0, 16)} sighted` : "not yet"}</small>
                  {message.error && <small className="message-error">{message.error}</small>}
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      <section className="panel" style={{ marginTop: 16 }} aria-label="Campaign history">
        <div className="panel-heading"><h3>Campaign history ({campaigns.length})</h3><button className="icon-button" onClick={load} aria-label="Refresh campaigns"><RefreshCw size={16} /></button></div>
        <div className="contact-list" role="list">
          {campaigns.map((campaign) => (
            <button key={campaign.id} role="listitem" className="contact-row" style={{ width: "100%", textAlign: "left", border: 0, background: "transparent" }} onClick={() => openCampaign(campaign.id)}>
              <span className="contact-main"><b>{campaign.name}</b><small>{campaign.channel} · {campaign.strategy} · {campaign.total} messages · viewed {campaign.opened_count || 0}</small><span className="bar-track" style={{ display: "block", marginTop: 4 }}><span className="bar-fill" style={{ width: `${campaign.total ? Math.min(100, Math.round((campaign.sent_count / campaign.total) * 100)) : 0}%` }} /></span></span>
              <span className="contact-tag">{campaign.status}</span>
              <span className="contact-tag">{campaign.sent_count} sent · {campaign.failed_count} failed</span>
            </button>
          ))}
          {!campaigns.length && <div className="empty-state"><Send size={22} /><p>No campaigns yet.</p><small>Build your first campaign above.</small></div>}
        </div>
      </section>
    </div>
  );
}

function Feedback({ onNotice }) {
  const [form, setForm] = useState({ category: "general", rating: 5, message: "" });
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = async () => { try { setItems(await request("/feedback")); } catch (error) { onNotice({ type: "error", text: error.message }); } };
  useEffect(() => { load(); }, []);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const saved = await request("/feedback", { method: "POST", body: JSON.stringify({ ...form, page: "feedback" }) });
      onNotice({ type: "success", text: saved.notified ? "Thanks! Feedback sent and our team was notified by mail." : "Thanks! Feedback saved (mail notification not configured here)." });
      setForm({ category: "general", rating: 5, message: "" });
      load();
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  };
  return (
    <div className="content">
      <div className="page-heading">
        <div><div className="section-kicker">WE LISTEN</div><h2>Feedback</h2><p className="muted">Tell us what to improve — every submission notifies the team by mail.</p></div>
      </div>
      <div className="two-column">
        <form className="panel form-panel" onSubmit={submit}>
          <div className="form-heading"><div><div className="section-kicker">NEW</div><h3>Share feedback</h3></div></div>
          <div className="form-grid">
            <label>Category
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="general">General</option><option value="bug">Bug report</option><option value="feature">Feature request</option><option value="ux">Experience</option>
              </select>
            </label>
            <label>Rating
              <span style={{ display: "flex", gap: 6, padding: "8px 0" }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button type="button" key={n} onClick={() => setForm({ ...form, rating: n })} aria-label={`Rate ${n}`} style={{ background: "none", border: 0, cursor: "pointer", color: n <= form.rating ? "#e6a817" : "#c8cdd6" }}><Star size={20} fill={n <= form.rating ? "#e6a817" : "none"} /></button>
                ))}
              </span>
            </label>
            <label style={{ gridColumn: "1 / -1" }}>Message
              <textarea required rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="What's working? What's missing?" style={{ width: "100%", resize: "vertical" }} />
            </label>
          </div>
          <button className="primary-button" disabled={busy}><Send size={16} /> {busy ? "Sending..." : "Send feedback"}</button>
        </form>
        <section className="panel">
          <div className="panel-heading"><div><div className="section-kicker">HISTORY</div><h3>Your feedback ({items.length})</h3></div><button className="icon-button" onClick={load} aria-label="Refresh feedback"><RefreshCw size={17} /></button></div>
          <div className="contact-list" role="list">
            {items.map((item) => (
              <div className="contact-row" key={item.id} role="listitem">
                <span className="contact-main"><b>{item.category} · {item.rating}/5</b><small>{item.message.slice(0, 90)}</small></span>
                <span className="contact-tag">{item.notified ? "mailed" : "saved"}</span>
                <span className="contact-tag">{item.status}</span>
              </div>
            ))}
            {!items.length && <div className="empty-state"><MessageSquarePlus size={22} /><p>No feedback yet.</p><small>Your suggestions shape the roadmap.</small></div>}
          </div>
        </section>
      </div>
    </div>
  );
}

const TOUR_KEY = "kalisoft_tour_done";
const TOUR_STEPS = [
  { icon: UploadCloud, title: "1. Import your contacts", text: "Bring CSV / Excel / VCF files or sync the GCS bucket (kalisoftai-datahub). Real exports with blank first rows are handled automatically — sector, turnover and exporter fields land as tags." },
  { icon: Sparkles, title: "2. Auto-classification", text: "Every contact is segregated by domain, intent (hiring / procurement / sales) and context the moment it enters your workspace." },
  { icon: Search, title: "3. Catch live signals", text: "LinkedIn, Reddit and YouTube scans surface hiring and procurement cues — secured by your Google account (ADC)." },
  { icon: Send, title: "4. Review, approve, send", text: "Gemma-personalised campaigns stay human-in-the-loop: nothing sends until you approve. Email, WhatsApp, LinkedIn or WeChat." },
  { icon: BarChart3, title: "5. Watch the KPIs", text: "Funnel, delivery rate and AI spend update in real time on the KPIs tab. Nightly snapshots keep the history." },
];

function Walkthrough({ onClose }) {
  const [step, setStep] = useState(0);
  const current = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;
  const finish = () => { sessionStorage.setItem(TOUR_KEY, "1"); onClose(); };
  return (
    <div className="scrim" style={{ display: "grid", placeItems: "center", zIndex: 50 }} role="dialog" aria-modal="true" aria-label="Product walkthrough">
      <div className="panel" style={{ maxWidth: 440, padding: 24, background: "var(--panel, #fff)" }}>
        <div className="panel-heading">
          <div><div className="section-kicker">WELCOME TOUR</div><h3>How Kalisoft AI works</h3></div>
          <button className="icon-button" onClick={finish} aria-label="Skip tour"><X size={17} /></button>
        </div>
        <div style={{ textAlign: "center", padding: "8px 0 4px" }}>
          <div className="metric-icon" style={{ margin: "0 auto 10px" }}><current.icon size={22} /></div>
          <h3 style={{ margin: "0 0 6px" }}>{current.title}</h3>
          <p className="muted" style={{ minHeight: 66 }}>{current.text}</p>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
          <span style={{ display: "flex", gap: 5 }}>
            {TOUR_STEPS.map((s, i) => <span key={s.title} style={{ width: 8, height: 8, borderRadius: 99, background: i <= step ? "#1d4fa3" : "#d5dae3" }} />)}
          </span>
          <span style={{ display: "flex", gap: 8 }}>
            {step > 0 && <button className="secondary-button" onClick={() => setStep(step - 1)}>Back</button>}
            <button className="primary-button" onClick={() => (last ? finish() : setStep(step + 1))}>{last ? "Start working" : "Next"}</button>
          </span>
        </div>
      </div>
    </div>
  );
}

function SecurityTrust() {
  const [data, setData] = useState(null);
  useEffect(() => { request("/security/status").then(setData).catch(() => setData(null)); }, []);
  if (!data) return null;
  return (
    <section className="panel" style={{ marginTop: 16 }} aria-label="Data security">
      <div className="panel-heading"><div><div className="section-kicker">DATA SECURITY</div><h3>Your data, guarded</h3></div><ShieldCheck size={18} /></div>
      <div className="contact-list" role="list">
        {data.guardrails.map((g) => (
          <div className="contact-row" key={g.key} role="listitem">
            <span className="service-icon" style={{ color: g.on ? "#187a2f" : "#8a5a00" }}>{g.on ? <ShieldCheck size={16} /> : <CircleAlert size={16} />}</span>
            <span className="contact-main"><b>{g.label}</b></span>
            <span className={`status ${g.on ? "ok" : "muted-status"}`}><i />{g.on ? "On" : "Off"}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

const FUTURE_SCOPE = [
  { icon: Sparkles, title: "Gemma 4 personalisation", text: "Every outreach message written by gemma-4-27b-it, tuned to each contact's intent and history." },
  { icon: Database, title: "Knowledge catalog + graph DB", text: "Contacts, companies, signals and outcomes connected as a queryable entity graph." },
  { icon: Video, title: "YouTube signal scan", text: "Google-secured Data API v3 watches for company and tech signals in your market." },
  { icon: Bell, title: "Smart mail notifications", text: "Hot leads and KPI changes pushed to your inbox the moment they happen." },
  { icon: BarChart3, title: "BigQuery KPI warehouse", text: "Nightly analytics snapshots power trend lines and forecasts on your dashboard." },
  { icon: ShieldCheck, title: "Multi-tenant RLS", text: "PostgreSQL row-level security for enterprise workspaces and audit export." },
  { icon: BriefcaseBusiness, title: "Account catalog + billing", text: "Gemma 4-assisted service matching, quote drafts, and invoice templates from the project matrices." },
];

function FutureScope() {
  return (
    <section className="pricing" aria-label="What's next">
      <div className="pricing-head">
        <div className="section-kicker">NEXT SCOPE</div>
        <h2>Where Kalisoft AI is heading</h2>
        <p className="muted">A preview of what's already in build — secured by your Google account (ADC), guarded end to end.</p>
      </div>
      <div className="plan-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {FUTURE_SCOPE.map((f) => (
          <article key={f.title} className="plan-card">
            <div className="metric-icon" style={{ marginBottom: 8 }}><f.icon size={18} /></div>
            <h3>{f.title}</h3>
            <p className="muted">{f.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

const PLANS = [
  { name: "Free", price: 0, period: "forever", tagline: "Start with 2 AI users", features: ["2 AI users", "250 contacts", "50 AI credits / month", "Email + WhatsApp templates", "CSV / Excel / GCS import"], cta: "Create free account" },
  { name: "Starter", price: 499, period: "/ month", tagline: "Small tier-2 teams", features: ["5 users", "5,000 contacts", "1,000 AI credits / month", "Automated follow-ups", "1 WhatsApp number"], cta: "Choose Starter" },
  { name: "Growth", price: 1499, period: "/ month", tagline: "Most popular", popular: true, features: ["15 users", "50,000 contacts", "10,000 AI credits / month", "Sales funnels + A/B templates", "3 WhatsApp numbers", "Priority support"], cta: "Choose Growth" },
  { name: "Scale", price: 3999, period: "/ month", tagline: "High volume", features: ["Unlimited users", "Unlimited contacts", "50,000 AI credits / month", "SSO + audit export", "10 WhatsApp numbers"], cta: "Choose Scale" },
];

const WHATSAPP_RATES = [
  { category: "Marketing", rate: 0.8631, note: "Promotions, offers, re-engagement" },
  { category: "Utility", rate: 0.115, note: "Order / delivery / payment updates" },
  { category: "Authentication", rate: 0.115, note: "OTP / login verification (domestic)" },
  { category: "Authentication (international)", rate: 2.3, note: "OTP to non-India numbers" },
  { category: "Service", rate: 0, note: "Replies inside the 24h window — free" },
];

const PLATFORM_FEE_PER_MESSAGE = 0.05;
const inr = (value) => "₹" + Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function SignInPage({ config, onLogin, onNotice }) {
  return (
    <div className="signin-shell">
      <Login config={config} onLogin={onLogin} onNotice={onNotice} />
      <PricingSection />
      <FutureScope />
    </div>
  );
}

function PricingSection() {
  const [annual, setAnnual] = useState(false);
  const displayPrice = (plan) => (plan.price === 0 ? "₹0" : inr(annual ? plan.price * 10 : plan.price).replace(".00", ""));
  const displayPeriod = (plan) => (plan.price === 0 ? plan.period : annual ? "/ year" : plan.period);
  return (
    <section className="pricing" aria-label="Plans and pricing">
      <div className="pricing-head">
        <div className="section-kicker">PLANS &amp; PRICING</div>
        <h2>Built for tier-2 Indian businesses</h2>
        <p className="muted">Nashik · Ahmedabad · Indore · Coimbatore · Nagpur · Ahmednagar. Prices in INR, exclusive of 18% GST. Annual billing gives 2 months free.</p>
        <div className="billing-toggle" role="group" aria-label="Billing period">
          <button className={!annual ? "active" : ""} onClick={() => setAnnual(false)}>Monthly</button>
          <button className={annual ? "active" : ""} onClick={() => setAnnual(true)}>Annual (2 months free)</button>
        </div>
      </div>
      <div className="plan-grid">
        {PLANS.map((plan) => (
          <article key={plan.name} className={`plan-card ${plan.popular ? "popular" : ""}`}>
            {plan.popular && <span className="plan-badge">Most popular</span>}
            <h3>{plan.name}</h3>
            <p className="muted">{plan.tagline}</p>
            <div className="plan-price"><b>{displayPrice(plan)}</b><span>{displayPeriod(plan)}</span></div>
            <ul>{plan.features.map((feature) => <li key={feature}><Check size={14} />{feature}</li>)}</ul>
            <button className={plan.popular ? "primary-button" : "secondary-button"}>{plan.cta}</button>
          </article>
        ))}
      </div>
      <p className="muted plan-note">WhatsApp usage is billed at Meta's published rate (pass-through) plus a {inr(PLATFORM_FEE_PER_MESSAGE)} / message platform fee. Email is included. AI credits cover Gemma-powered personalisation.</p>
      <WhatsAppCosts />
    </section>
  );
}

function WhatsAppCosts() {
  const [volume, setVolume] = useState(1000);
  const marketingRate = WHATSAPP_RATES[0].rate;
  const meta = marketingRate * volume;
  const gst = meta * 0.18;
  const fee = PLATFORM_FEE_PER_MESSAGE * volume;
  const total = meta + gst + fee;
  return (
    <section className="wa-costs" aria-label="WhatsApp cost transparency">
      <div className="section-kicker">FUTURE SCOPE · COST TRANSPARENCY</div>
      <h3>What one WhatsApp message really costs</h3>
      <p className="muted">
        Meta charges <b>per delivered template message</b> (not per conversation) and the price is set by the
        recipient's country. Official India INR rate card, effective 1 January 2026. Source:{" "}
        <a href="https://developers.facebook.com/docs/whatsapp/pricing" target="_blank" rel="noreferrer">developers.facebook.com/docs/whatsapp/pricing</a>.
      </p>
      <table className="wa-table">
        <caption>Meta India per-message rates (INR), exclusive of 18% GST</caption>
        <thead><tr><th>Category</th><th>Meta rate / message</th><th>When it applies</th></tr></thead>
        <tbody>
          {WHATSAPP_RATES.map((row) => (
            <tr key={row.category}>
              <td>{row.category}</td>
              <td>{row.rate === 0 ? "Free" : "₹" + row.rate.toFixed(4)}</td>
              <td>{row.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="wa-calc">
        <label htmlFor="wa-volume">Marketing messages / month
          <input id="wa-volume" type="number" min="1" max="1000000" value={volume} onChange={(event) => setVolume(Math.max(1, Number(event.target.value) || 1))} />
        </label>
        <ul>
          <li><span>Meta marketing charge ({volume.toLocaleString("en-IN")} × ₹{marketingRate.toFixed(4)})</span><b>{inr(meta)}</b></li>
          <li><span>18% GST</span><b>{inr(gst)}</b></li>
          <li><span>Kalisoft platform fee ({inr(PLATFORM_FEE_PER_MESSAGE)}/message)</span><b>{inr(fee)}</b></li>
          <li className="wa-total"><span>Total you pay</span><b>{inr(total)}</b></li>
          <li className="wa-per"><span>All-in per message</span><b>{inr(total / volume)}</b></li>
        </ul>
      </div>
      <table className="wa-table">
        <caption>Channel cost per message (transparency)</caption>
        <thead><tr><th>Channel</th><th>Per message</th><th>Notes</th></tr></thead>
        <tbody>
          <tr><td>WhatsApp — marketing</td><td>₹0.8631 + GST</td><td>Meta pass-through</td></tr>
          <tr><td>WhatsApp — utility / auth</td><td>₹0.1150 + GST</td><td>Utility free inside the 24h window</td></tr>
          <tr><td>Email (SMTP)</td><td>Included</td><td>Your mailbox, no per-message fee</td></tr>
          <tr><td>WeChat / WhatsApp (Wechaty)</td><td>Infra only</td><td>Self-hosted gateway</td></tr>
          <tr><td>LinkedIn</td><td>Manual</td><td>Queued for human action</td></tr>
        </tbody>
      </table>
      <p className="muted">Rates are Meta's published India rate card and may change quarterly; verify before budgeting. Volume tiers discount utility / authentication by up to 30% at scale.</p>
    </section>
  );
}

createRoot(document.getElementById("root")).render(<App />);
