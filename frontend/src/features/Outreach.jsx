import React, { useEffect, useState } from "react";
import {
  Activity, BarChart3, Bot, BriefcaseBusiness, Building2, CalendarDays, Calculator, Check, Clock,
  Copy, Database, Edit2, ExternalLink, Eye, Film, FileDown, FileText, Link2, Mail, MapPin, MessageCircle, MessageSquarePlus, Mic, Package, PhoneCall, Plus, RefreshCw, Save, Search, Send, ShieldCheck,
  Sparkles, Target, Trash2, TrendingUp, Truck, UploadCloud, Users, Video, X,
} from "lucide-react";
import { filterByChannel, normalizeEmail, validEmail, validPhone } from "../validation";
import { OutreachWhatsApp } from "./OutreachWhatsApp";

const API = "/api";
const readToken = () => sessionStorage.getItem("sales_token") || "";

async function request(path, options = {}) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = { ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  if (response.status === 401) {
    sessionStorage.removeItem("sales_token");
    window.dispatchEvent(new Event("auth-expired"));
  }
  if (!response.ok) {
    let message = `Request failed (HTTP ${response.status} on ${path})`;
    try { message = (await response.json()).detail || message; } catch { /* not JSON */ }
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }
  return response.status === 204 ? null : response.json();
}

const fmtNum = (value) => Number(value || 0).toLocaleString("en-IN");
const fmtMoney = (value) => `Rs ${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

// ---------------------------------------------------------------- Marketing companies
const DIWALI_REEL = "https://www.instagram.com/reel/DejmP7AMb5j/?utm_source=ig_web_copy_link&psln=MzRlODBiNWFlZA==&srtk=MzRlODBiNWFlZA==";
const INSTAGRAM_PROFILE = "https://www.instagram.com/kalikaenterprises1667/";
const PACKAGING_SHOWCASE = "https://www.instagram.com/reel/DejmP7AMb5j/?utm_source=ig_web_copy_link&psln=MzRlODBiNWFlZA==&srtk=MzRlODBiNWFlZA==";

const CURATED_MESSAGES = [
  {
    id: "diwali-2026",
    category: "Diwali",
    title: "Diwali greetings + festive reel",
    text: `âœ¨ Happy Diwali from Kalika Enterprises! âœ¨\n\nMay this festival of lights bring growth, prosperity and new partnerships to your business. Thank you for trusting us with your flexible packaging needs.\n\nðŸŽ¬ Watch our festive reel: ${DIWALI_REEL}\n\nWarm wishes,\nKalika Enterprises\nðŸ“ž Reply to this message for a quick quote.`,
    video: DIWALI_REEL,
  },
  {
    id: "growth-partner",
    category: "Business growth",
    title: "Grow faster with a packaging partner",
    text: `Hi {name},\n\nEvery order is a chance to grow. At Kalika Enterprises we help brands cut packaging cost, improve shelf appeal and deliver on time  -  every time.\n\nâœ… Custom poly bags & films\nâœ… Fast sampling and quotes\nâœ… Reliable dispatch from our plant\n\nReply YES and we will share a growth plan for {company}.`,
  },
  {
    id: "short-packaging",
    category: "Packaging",
    title: "Short packaging pitch",
    text: `Hi {name}, need stronger, lighter, better-looking packaging?\n\nKalika Enterprises makes custom poly bags & films that protect your product and lift your brand  -  at the right price.\n\nSend us your size and quantity for a same-day estimate. ðŸ“¦`,
  },
  {
    id: "feedback-recent-order",
    category: "Feedback",
    title: "Feedback on recent order",
    text: `Hi {name},\n\nThank you for your recent order {order_no} with Kalika Enterprises. We would love your feedback:\n\n1ï¸âƒ£ Product quality (1-5)\n2ï¸âƒ£ Delivery timeliness (1-5)\n3ï¸âƒ£ Anything we can improve?\n\nYour feedback helps us serve you better. ðŸ™`,
  },
  {
    id: "new-customer",
    category: "New customer",
    title: "Welcome a new customer",
    text: `Welcome to Kalika Enterprises, {name}! ðŸŽ‰\n\nWe are excited to partner with {company} for flexible packaging. Here is what you can expect:\n\n-¢ Dedicated support\n-¢ Fast quotes and samples\n-¢ Consistent quality and dispatch\n\nReply with your requirement and we will get started today.`,
  },
  {
    id: "reorder",
    category: "Follow-up",
    title: "Reorder / follow-up",
    text: `Hi {name}, hope your last batch from Kalika Enterprises is working well.\n\nRunning low on stock? Reply with your quantity and we will reserve production for {company} this week.\n\nðŸŽ¬ See our packaging in action: {video}`,
    video: DIWALI_REEL,
  },
  {
    id: "rate-quote",
    category: "Business growth",
    title: "Share a rate quote",
    text: `Hi {name}, here is our latest quote for {company}:\n\n-¢ Product: {product}\n-¢ Rate: {rate}\n-¢ Validity: 7 days\n\nReply to confirm and we will block capacity for you. Thank you for choosing Kalika Enterprises.`,
  },
  {
    id: "catalogue",
    category: "Packaging",
    title: "Share catalogue / samples",
    text: `Hi {name}, sharing the Kalika Enterprises packaging range for {company}. We can customise size, micron, print and finish.\n\nWant physical samples? Reply with your address and we will courier them. ðŸ“¬`,
  },
];

const CHANNEL_VIDEOS = [
  { title: "Diwali festive reel", link: DIWALI_REEL, tag: "Instagram", note: "Share with Diwali greetings" },
  { title: "Packaging showcase", link: PACKAGING_SHOWCASE, tag: "Instagram", note: "Kalika Enterprises packaging reel" },
  { title: "Plant & capacity tour", link: "https://www.youtube.com/@kalikaenterprises", tag: "YouTube", note: "Build trust with new customers" },
  { title: "Product demo", link: "https://www.youtube.com/@kalikaenterprises", tag: "YouTube", note: "Attach to follow-ups" },
];

const KALIKA_TEMPLATE_CATEGORIES = ["Products", "ERP", "Automation", "Sales", "Customer Feedback", "Instagram"];
// Manual template form: same categories as the curated library plus "Other".
const MANUAL_TEMPLATE_CATEGORIES = [...KALIKA_TEMPLATE_CATEGORIES, "Other"];
const TEMPLATE_VARIABLES = ["{{CONTACT_NAME}}", "{{COMPANY_NAME}}", "{{PRODUCT_NAME}}", "{{PHONE}}", "{{ORDER_NUMBER}}"];
const QUICK_EMOJIS = ["😀", "👍", "🎉", "📦", "✅", "🙏", "📞", "💼", "🚀", "⭐"];
const OUTREACH_STEPS = [
  ["template", "Template"],
  ["preview", "Preview"],
  ["contacts", "Contacts"],
  ["channel", "Channel"],
  ["review", "Review"],
  ["insights", "Insights"],
];
const MISSING_LABELS = {
  contact_name: "Contact name", name: "Contact name", company: "Company",
  product_name: "Product", product: "Product", product_or_solution: "Product",
  order_number: "Order number", order_no: "Order number", order_date: "Order date",
  review_url: "Review link", review_link: "Review link", feedback_form_url: "Feedback link",
  meeting_or_enquiry_url: "Meeting/enquiry link", email: "Email", phone: "Mobile",
};

const escapeHtml = (value) => String(value || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function formatWhatsAppText(text) {
  const safe = escapeHtml(text).replace(/\r\n/g, "\n");
  return safe
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noreferrer">$1</a>')
    .replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>")
    .replace(/_([^_\n]+)_/g, "<em>$1</em>")
    .replace(/~([^~\n]+)~/g, "<s>$1</s>")
    .replace(/\n/g, "<br/>");
}

function whatsappHref(text, phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  const base = digits ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text || "")}`;
}

const looksHtml = (v) => /<\s*\/?\s*(?:br|p|div|span|html|body|head|a|img|table|tr|td|ul|ol|li|h[1-6]|strong|b|i|em|u|font|pre|blockquote|hr)\b[^>]*>/i.test(String(v || ""));

function htmlToText(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function MessageStudio_UNUSED({ onNotice }) {
  const [category, setCategory] = useState("All");
  const [phone, setPhone] = useState("");
  const [orders, setOrders] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request("/erp/orders?limit=5")
      .then((rows) => setOrders(Array.isArray(rows) ? rows.slice(0, 5) : []))
      .catch(() => setOrders([]));
  }, []);

  const categories = ["All", ...Array.from(new Set(CURATED_MESSAGES.map((m) => m.category)))];
  const visible = category === "All" ? CURATED_MESSAGES : CURATED_MESSAGES.filter((m) => m.category === category);

  const fill = (text, order) => {
    let out = text;
    if (order) {
      out = out
        .replaceAll("{name}", order.customer || "there")
        .replaceAll("{company}", order.customer || "your business")
        .replaceAll("{order_no}", order.order_no || "recent order");
    }
    return out.replaceAll("{video}", DIWALI_REEL);
  };

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotice({ type: "success", text: "Message copied  -  paste it in WhatsApp." });
    } catch {
      onNotice({ type: "error", text: "Clipboard unavailable  -  select and copy manually." });
    }
  };

  const openWhatsApp = (text) => {
    window.open(whatsappHref(text, phone), "_blank", "noopener");
  };

  return (
    <section className="panel studio-panel">
      <div className="panel-heading">
        <div>
          <div className="section-kicker">CURATED OUTREACH / COPY &amp; WHATSAPP</div>
          <h3>Message studio</h3>
        </div>
        <div className="studio-phone">
          <MessageCircle size={16} />
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="WhatsApp number (optional)"
            inputMode="tel"
          />
        </div>
      </div>

      <div className="studio-funnel">
        <div className="studio-funnel-head"><Target size={15} /><b>Refine your funnel</b><span className="muted">turn the marketing list into conversations</span></div>
        <div className="studio-chips">
          {categories.map((item) => (
            <button key={item} className={`chip ${category === item ? "active" : ""}`} onClick={() => setCategory(item)}>{item}</button>
          ))}
        </div>
      </div>

      <div className="studio-grid">
        {visible.map((message) => {
          const text = fill(message.text);
          return (
            <article className="studio-card" key={message.id}>
              <div className="studio-card-top">
                <span className="template-channel">{message.category}</span>
                <b>{message.title}</b>
              </div>
              <p className="studio-text">{text}</p>
              <div className="button-row studio-actions">
                <button className="secondary-button" onClick={() => copy(text)}><Copy size={14} /> Copy</button>
                <button className="primary-button" onClick={() => openWhatsApp(text)}><MessageCircle size={14} /> WhatsApp</button>
                {message.video && <a className="text-button" href={message.video} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Reel</a>}
              </div>
            </article>
          );
        })}
      </div>

      <div className="studio-section">
        <div className="section-kicker"><Film size={13} /> CHANNEL VIDEO LIBRARY</div>
        <div className="studio-videos">
          {CHANNEL_VIDEOS.map((video) => (
            <div className="studio-video" key={video.title}>
              <span className="mail-icon"><Video size={16} /></span>
              <div>
                <b>{video.title}</b>
                <small>{video.tag}  -  {video.note}</small>
              </div>
              <div className="button-row">
                <button className="icon-button" title="Copy link" onClick={() => copy(video.link)}><Copy size={15} /></button>
                <a className="icon-button" title="Open video" href={video.link} target="_blank" rel="noreferrer"><ExternalLink size={15} /></a>
                <button className="icon-button" title="Share on WhatsApp" onClick={() => openWhatsApp(`${video.title}: ${video.link}`)}><MessageCircle size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="studio-section">
        <div className="section-kicker"><TrendingUp size={13} /> RECENT ERP ORDERS  -  ASK FOR FEEDBACK</div>
        {orders.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>No recent ERP orders available yet.</p>
        ) : (
          <div className="studio-videos">
            {orders.map((order) => {
              const feedback = fill(CURATED_MESSAGES.find((m) => m.id === "feedback-recent-order").text, order);
              return (
                <div className="studio-video" key={order.order_no}>
                  <span className="mail-icon"><BriefcaseBusiness size={16} /></span>
                  <div>
                    <b>{order.customer}</b>
                    <small>{order.order_no}  -  â‚¹{fmtNum(order.total_value)}  -  {order.status}</small>
                  </div>
                  <div className="button-row">
                    <button className="icon-button" title="Copy feedback request" onClick={() => copy(feedback)}><Copy size={15} /></button>
                    <button className="icon-button" title="Send feedback request on WhatsApp" onClick={() => openWhatsApp(feedback)}><MessageCircle size={15} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}


function MarketingLibrary({ onNotice, orders, videos }) {
  const copy = async (text) => { try { await navigator.clipboard.writeText(text||""); onNotice({type:"success",text:"Copied."}); } catch { onNotice({type:"error",text:"Copy failed."}); } };
  const wa = (text) => window.open(`https://wa.me/?text=${encodeURIComponent(text||"")}`, "_blank", "noopener");
  const feedbackText = (o) => `Hi ${o.customer||"there"},\n\nThank you for your recent order ${o.order_no||""} with Kalika Enterprises. We would love your feedback:\n1) Product quality (1-5)\n2) Delivery timeliness (1-5)\n3) Anything we can improve?\n\nThank you.`;
  return (<>
    <section className="panel studio-panel">
      <div className="section-kicker"><Film size={13} /> CHANNEL VIDEO LIBRARY</div>
      <div className="studio-videos">
        {(videos?.length ? videos : CHANNEL_VIDEOS.map(v=>({title:v.title,url:v.link,platform:v.tag,description:v.note}))).map((v) => (
          <div className="studio-video" key={v.title||v.url}>
            <span className="mail-icon"><Video size={16} /></span>
            <div><b>{v.title}</b><small>{v.platform||v.tag||""} - {v.description||v.note||""}</small></div>
            <div className="button-row">
              <button className="icon-button" title="Copy link" onClick={() => copy(v.url||v.link)}><Copy size={15} /></button>
              <a className="icon-button" title="Open" href={v.url||v.link} target="_blank" rel="noreferrer"><ExternalLink size={15} /></a>
              <button className="icon-button" title="WhatsApp" onClick={() => wa(`${v.title}: ${v.url||v.link}`)}><MessageCircle size={15} /></button>
            </div>
          </div>
        ))}
      </div>
    </section>
    <section className="panel studio-panel">
      <div className="section-kicker"><TrendingUp size={13} /> RECENT ERP ORDERS - ASK FOR FEEDBACK</div>
      {!orders?.length ? <p className="muted" style={{fontSize:12}}>No recent ERP orders available yet.</p> : (
        <div className="studio-videos">
          {orders.map((o) => (
            <div className="studio-video" key={o.order_no}>
              <span className="mail-icon"><BriefcaseBusiness size={16} /></span>
              <div><b>{o.customer}</b><small>{o.order_no} - Rs {fmtNum(o.total_value)} - {o.status}</small></div>
              <div className="button-row">
                <button className="icon-button" title="Copy feedback request" onClick={() => copy(feedbackText(o))}><Copy size={15} /></button>
                <button className="icon-button" title="WhatsApp" onClick={() => wa(feedbackText(o))}><MessageCircle size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  </>);
}

function MarketingSignals({ onNotice }) {
  const [out, setOut] = useState(null); const [busy, setBusy] = useState(false);
  const run = async (path, body, label) => { setBusy(true); try { setOut({ label, data: await request(path, { method: "POST", body: JSON.stringify(body) }) }); } catch (e) { onNotice({type:"error",text:e.message}); } finally { setBusy(false); } };
  return (<div className="panel studio-panel">
    <div className="panel-heading"><div><div className="section-kicker">MARKET INTELLIGENCE</div><h3>Signal desk</h3></div></div>
    <div className="signal-actions">
      <button className="signal-action" onClick={() => run("/social/linkedin/search", { keywords: ["procurement", "scm", "hiring"] }, "LinkedIn")}><span><BriefcaseBusiness size={20} /></span><b>LinkedIn hiring search</b><small>Procurement & SCM signals.</small></button>
      <button className="signal-action" onClick={() => run("/social/reddit/search", {}, "Reddit")}><span><Search size={20} /></span><b>Reddit search</b><small>Useful conversations.</small></button>
      <button className="signal-action" onClick={() => run("/social/youtube/search", { queries: ["hiring procurement", "supply chain"], max_results: 10 }, "YouTube")}><span><Video size={20} /></span><b>YouTube scan</b><small>Company/tech signals.</small></button>
      <button className="signal-action" onClick={() => run("/scheduler/run", {}, "Cron sweep")}><span><RefreshCw size={20} /></span><b>Run cron sweep</b><small>Scheduled tasks.</small></button>
    </div>
    {busy && <p className="muted">Working...</p>}
    {out && <section className="panel output-panel" style={{marginTop:12}}><div className="panel-heading"><h3>{out.label}</h3><button className="icon-button" onClick={() => setOut(null)}><X size={17} /></button></div><pre>{JSON.stringify(out.data, null, 2)}</pre></section>}
  </div>);
}

function MarketingEvents({ onNotice }) {
  const [events, setEvents] = useState([]); const [busy, setBusy] = useState(false);
  const load = () => request("/events?limit=50").then((r)=>setEvents(Array.isArray(r)?r:[])).catch(()=>setEvents([]));
  useEffect(()=>{ load(); }, []);
  const importLocal = async () => { setBusy(true); try { const body=new FormData(); body.append("include_contacts","true"); const token=sessionStorage.getItem("sales_token"); const res=await fetch(`${API}/events/import`,{method:"POST",headers:token?{Authorization:`Bearer ${token}`}:{},body}); if(!res.ok) throw new Error((await res.json().catch(()=>({}))).detail||"Import failed"); const result=await res.json(); onNotice({type:"success",text:`Loaded ${result.source||"workbook"}: ${result.events_imported} events.`}); load(); } catch(e){ onNotice({type:"error",text:e.message}); } finally{ setBusy(false);} };
  return (<div className="panel studio-panel">
    <div className="panel-heading"><div><div className="section-kicker">EVENTS &amp; OUTREACH</div><h3>Events</h3></div><div className="button-row"><button className="secondary-button" onClick={importLocal} disabled={busy}><Database size={15}/> {busy?"Loading?":"Load workbook"}</button><button className="icon-button" onClick={load}><RefreshCw size={16}/></button></div></div>
    <div className="contact-list" role="list">
      {events.map((ev)=> <div key={ev.id} className="contact-row"><span className="contact-main"><b>{ev.title}</b><small>{ev.starts_at?new Date(ev.starts_at).toLocaleString():(ev.when_text||"Date TBC")} - {ev.location||ev.organiser||""}</small></span><span className={`event-status ${ev.status||""}`}>{ev.status||""}</span></div>)}
      {!events.length && <div className="empty-state"><CalendarDays size={22}/><p>No events loaded.</p><small>Load the workbook to populate events and outreach.</small></div>}
    </div>
  </div>);
}



function OutreachDashboard({ initialData = null, goSend }) {
  const [days, setDays] = useState(14);
  const [data, setData] = useState(initialData);
  const [camps, setCamps] = useState(null);
  const [sales, setSales] = useState(null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState("");
  const [drill, setDrill] = useState(null); // {title, columns, rows, note}
  const [drillBusy, setDrillBusy] = useState(false);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const [an, ca, sa] = await Promise.all([
        request(`/email/sync/analytics?days=${days}`),
        request(`/campaigns/analytics?days=${days}`).catch(() => null),
        request(`/sales-activity/summary?days=${days}`).catch(() => null),
      ]);
      setData(an); setCamps(ca); setSales(sa);
    } catch (e) { setError(e.message || "Analytics unavailable"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [days]);

  const mail = data?.mail || {};
  const out = data?.outreach || {};
  const dailySent = {}; (out.daily_sent || []).forEach((d) => { dailySent[d.day] = d; });
  const dayRows = (() => { const m = {}; (mail.daily || []).forEach((d) => { m[d.day] = { ...d, ...(dailySent[d.day] || {}) }; }); Object.keys(dailySent).forEach((day) => { if (!m[day]) m[day] = { day, fetched: 0, processed: 0, duplicates_skipped: 0, ...dailySent[day] }; }); return Object.values(m).filter((d) => d.day >= cutoffDay(days)).sort((a, b) => a.day.localeCompare(b.day)); })();
  const maxV = Math.max(1, ...dayRows.map((d) => Math.max(d.fetched || 0, d.processed || 0, d.sent || 0, d.failed || 0)));
  const chRows = (camps?.by_channel || []);
  const maxCh = Math.max(1, ...chRows.map((c) => Math.max(c.sent || 0, c.failed || 0, c.pending || 0)));
  const topCamps = (camps?.by_campaign || []).slice(0, 8);
  const maxCamp = Math.max(1, ...topCamps.map((c) => Math.max(c.sent || 0, c.total || 0)));

  // Real sales-activity aggregation (single cached backend call).
  const sa = sales?.totals || {};
  const funnelRows = sales?.sales_conversion_funnel || [];
  const maxFunnel = Math.max(1, ...funnelRows.map((f) => f.count || 0));
  const execRows = sales?.executives || [];
  const maxExec = Math.max(1, ...execRows.map((e) => e.activities || 0));
  const milestoneRows = sales?.milestones || [];
  const activityDaily = sales?.daily || [];
  const maxActivityDay = Math.max(1, ...activityDaily.map((d) => d.total || 0));
  const salesKpis = [
    { label: "Marketing companies", value: sa.total_marketing_companies || 0, sub: "master contact table", key: "companies" },
    { label: "Total contacts", value: sa.total_contacts || 0, sub: "imported contact records", key: "contacts" },
    { label: "Calls made", value: sa.calls_made || 0, sub: "call log + logged calls", key: "calls" },
    { label: "WhatsApp sent", value: sa.whatsapp_sent || 0, sub: `pending ${sa.whatsapp_pending || 0} / failed ${sa.whatsapp_failed || 0}`, key: "wa" },
    { label: "Follow-ups due", value: sa.follow_ups_due || 0, sub: `overdue ${sa.follow_ups_overdue || 0}`, key: "followups" },
    { label: "Deals won", value: sa.deals_won || 0, sub: `lost ${sa.deals_lost || 0}`, key: "deals" },
    { label: "Total deal value", value: fmtMoney(sa.total_deal_value || 0), sub: "won deal value", key: "dealvalue", text: true },
    { label: "Call-to-deal", value: `${sa.call_to_deal_conversion_pct || 0}%`, sub: "conversion rate", key: "conversion", text: true },
    { label: "Milestone progress", value: `${sa.milestone_progress_pct || 0}%`, sub: `${milestoneRows.length} goal(s)`, key: "milestones", text: true },
  ];
  const drillSales = (kpi) => {
    let columns = ["Metric", "Value"]; let rows = []; let note = "Real activity records.";
    if (kpi.key === "companies" || kpi.key === "contacts") { columns = ["Funnel stage", "Companies"]; rows = funnelRows.map((f) => [f.stage, String(f.count)]); }
    else if (kpi.key === "calls") { columns = ["Outcome", "Calls"]; rows = Object.entries(sales?.call_outcomes || {}).map(([k, v]) => [k, String(v)]); if (!rows.length) rows = [["Daily call log", String(sa.calls_made || 0)]]; }
    else if (kpi.key === "wa") { columns = ["Status", "Messages"]; rows = Object.entries(sales?.whatsapp_status || {}).map(([k, v]) => [k, String(v)]); }
    else if (kpi.key === "followups") { columns = ["Metric", "Value"]; rows = [["Due", String(sa.follow_ups_due || 0)], ["Overdue", String(sa.follow_ups_overdue || 0)], ["Completed", String(sa.follow_ups_completed || 0)]]; }
    else if (kpi.key === "deals" || kpi.key === "dealvalue") { columns = ["Sales progress", "Companies"]; rows = Object.entries(sales?.sales_progress || {}).map(([k, v]) => [k, String(v)]); }
    else if (kpi.key === "conversion") { columns = ["Stage", "Companies"]; rows = funnelRows.map((f) => [f.stage, String(f.count)]); }
    else if (kpi.key === "milestones") { columns = ["Goal", "Executive", "Target", "Actual", "Progress"]; rows = milestoneRows.map((m) => [m.title, m.sales_person, String(m.target_value), String(m.activity_value), `${m.progress_pct}%`]); }
    setDrill({ title: `${kpi.label} - real data (last ${days} days)`, columns, rows, note });
  };

  const kpis = [
    { label: "Emails fetched", value: mail.fetched || 0, sub: "IMAP sync", color: "#3b82f6", key: "fetched" },
    { label: "Processed", value: mail.processed || 0, sub: "normalized + GCS", color: "#8b5cf6", key: "processed" },
    { label: "Sent", value: out.sent || 0, sub: "email + WhatsApp accepted", color: "#22c55e", key: "sent" },
    { label: "Opened", value: out.delivered || 0, sub: "tracking-pixel opens", color: "#0ea5e9", key: "opened" },
    { label: "Failed", value: out.failed || 0, sub: "send errors", color: "#ef4444", key: "failed" },
    { label: "Pending", value: out.pending || 0, sub: "awaiting review/send", color: "#f59e0b", key: "pending" },
  ];

  const drillKpi = (kpi) => {
    if (kpi.key === "fetched" || kpi.key === "processed") {
      setDrill({ title: `Daily mail ${kpi.label.toLowerCase()} (last ${days} days)`, columns: ["Day", "Fetched", "Processed", "Duplicates skipped"], rows: dayRows.map((d) => [d.day, String(d.fetched || 0), String(d.processed || 0), String(d.duplicates_skipped || 0)]), note: "From IMAP sync checkpoints - real counters." });
      return;
    }
    if (!camps) { setDrill({ title: kpi.label, columns: ["Info"], rows: [["Campaign analytics not loaded yet"]], note: "" }); return; }
    const rows = camps.by_campaign.map((c) => [c.name, c.channel, c.status, `${c.sent}/${c.total}`, String(c.opened || 0), String(c.pending || 0), String(c.failed), c.day]);
    setDrill({ title: `${kpi.label} - campaign breakdown (last ${days} days)`, columns: ["Campaign", "Channel", "Status", "Sent/Total", "Opened", "Pending", "Failed", "Created"], rows, note: "Real campaign/message records." });
  };

  const drillCampaign = async (c) => {
    setDrillBusy(true);
    try {
      const detail = await request(`/campaigns/${c.id}`);
      setDrill({ title: `Campaign #${c.id} - ${c.name}`, columns: ["Contact", "Address", "Status", "Error", "Sent"], rows: (detail.messages || []).map((m) => [m.contact_name || "-", m.to_address || "-", m.status, (m.error || "-").slice(0, 60), String(m.sent_at || "").slice(0, 16)]), note: `${detail.total} messages - live per-recipient log.` });
    } catch (e) { setDrill({ title: "Error", columns: ["Detail"], rows: [[e.message]], note: "" }); }
    finally { setDrillBusy(false); }
  };

  const health = data?.sync_health || {};
  const conns = data?.connections || [];
  const trendPath = (() => {
    if (dayRows.length < 2) return "";
    const w = 100, h = 40;
    const maxP = Math.max(1, ...dayRows.map((d) => d.processed || 0));
    return dayRows.map((d, i) => `${i ? "L" : "M"}${(i / (dayRows.length - 1)) * w},${h - ((d.processed || 0) / maxP) * h}`).join(" ");
  })();

  return (
    <section className="panel outreach-dashboard" aria-label="Outreach dashboard">
      <div className="panel-heading">
        <div><div className="section-kicker">LIVE OUTREACH OVERVIEW</div><h3>Dashboard</h3></div>
        <div className="button-row">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range"><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option><option value="90">90 days</option></select>
          <button className="secondary-button" onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""} /> {loading ? "Loading..." : "Refresh"}</button>
          <button className="primary-button" onClick={goSend}><Send size={14} /> New campaign</button>
        </div>
      </div>
      {error && <div className="empty-state"><X size={20} /><p>{error}</p><small>Check that the API is reachable, then Refresh.</small></div>}
      {!error && loading && <div className="loading-inline"><RefreshCw size={18} className="spin" /> Loading real outreach data...</div>}
      {!error && !loading && (<>
        <div className="kpi-grid">
          {kpis.map((k) => (
            <button type="button" className={`kpi-card ${k.key === "failed" ? "kpi-warn" : ""}`} key={k.key} onClick={() => drillKpi(k)} title="Click for drill-down">
              <small>{k.label}</small><b style={{ color: k.color }}>{k.value.toLocaleString()}</b><span className="muted">{k.sub}</span>
            </button>
          ))}
        </div>

        <div className="dash-health">
          <span className={`status ${conns.some((c) => c.is_connected) ? "ok" : "muted-status"}`}><i /> {conns.length ? `${conns.filter((c) => c.is_connected).length}/${conns.length} mailboxes connected` : "No mailbox - use Email connections"}</span>
          <span>IMAP: {conns[0]?.imap_host || "-"}</span>
          <span>Last sync: <b>{mail.last_sync_at ? String(mail.last_sync_at).slice(0, 16) : "never"}</b> ({health.last_status || "never"})</span>
          <span>GCS: <b>{health.gcs_prefix ? `gs://kalika_enterprises/${health.gcs_prefix}` : "not set"}</b></span>
          <span>Retention: raw {health.retention_days?.raw ?? "-"}d / proc {health.retention_days?.processed ?? "-"}d / attach {health.retention_days?.attachments ?? "-"}d / logs {health.retention_days?.logs ?? "-"}d</span>
          {!!mail.duplicates_skipped && <span>Dedup skipped: {mail.duplicates_skipped}</span>}
        </div>

        <div className="dash-charts">
          <div className="dash-chart">
            <b>Daily mail &amp; outreach activity</b>
            {dayRows.length ? (
              <div className="chart-bars" role="img" aria-label="Daily mail and outreach bar chart">
                {dayRows.map((d) => (
                  <button type="button" className="chart-col" key={d.day} title={`${d.day}: ${d.fetched || 0} fetched / ${d.processed || 0} processed / ${d.sent || 0} sent / ${d.failed || 0} failed / ${d.opened || 0} opened`} onClick={() => setDrill({ title: `Day ${d.day}`, columns: ["Metric", "Count"], rows: [["Fetched", String(d.fetched || 0)], ["Processed", String(d.processed || 0)], ["Duplicates skipped", String(d.duplicates_skipped || 0)], ["Sent", String(d.sent || 0)], ["Failed", String(d.failed || 0)], ["Opened", String(d.opened || 0)]], note: "Real sync + campaign counters." })}>
                    <span className="stack"><i className="b-fetched" style={{ height: `${((d.fetched || 0) / maxV) * 100}%` }} /><i className="b-processed" style={{ height: `${((d.processed || 0) / maxV) * 100}%` }} /><i className="b-sent" style={{ height: `${((d.sent || 0) / maxV) * 100}%` }} /><i className="b-failed" style={{ height: `${((d.failed || 0) / maxV) * 100}%` }} /></span>
                    <small>{d.day.slice(5)}</small>
                  </button>
                ))}
              </div>
            ) : <small className="muted">No activity in range - sync mail or send a campaign.</small>}
            <div className="chart-legend"><span><i className="b-fetched" /> Fetched</span><span><i className="b-processed" /> Processed</span><span><i className="b-sent" /> Sent</span><span><i className="b-failed" /> Failed</span></div>
          </div>

          <div className="dash-chart">
            <b>WhatsApp vs Email outreach</b>
            {chRows.length ? (
              <div className="chart-hbars">
                {chRows.map((c) => (
                  <button type="button" className="hbar-row" key={c.channel} onClick={() => setDrill({ title: `${c.channel} campaigns`, columns: ["Campaign", "Status", "Sent/Total", "Opened", "Pending", "Failed", "Created"], rows: (camps?.by_campaign || []).filter((x) => x.channel === c.channel).map((x) => [x.name, x.status, `${x.sent}/${x.total}`, String(x.opened || 0), String(x.pending || 0), String(x.failed), x.day]), note: "Real campaign records." })}>
                    <span className="hbar-label">{c.channel}</span>
                    <span className="hbar-track"><i className="b-sent" style={{ width: `${((c.sent || 0) / maxCh) * 100}%` }} /><i className="b-failed" style={{ width: `${((c.failed || 0) / maxCh) * 100}%` }} /><i className="b-pending" style={{ width: `${((c.pending || 0) / maxCh) * 100}%` }} /></span>
                    <small>{c.sent} ok / {c.failed} fail / {c.pending || 0} pending</small>
                  </button>
                ))}
              </div>
            ) : <small className="muted">No campaigns yet.</small>}
            {dayRows.length > 1 && (
              <div className="trend-line" title="Processed trend">
                <b className="muted">Processing trend</b>
                <svg viewBox="0 0 100 40" preserveAspectRatio="none"><path d={trendPath} fill="none" stroke="#8b5cf6" strokeWidth="1.5" /></svg>
              </div>
            )}
          </div>

          <div className="dash-chart">
            <b>Campaign performance (top {topCamps.length})</b>
            {topCamps.length ? (
              <div className="chart-hbars">
                {topCamps.map((c) => (
                  <button type="button" className="hbar-row" key={c.id} onClick={() => drillCampaign(c)} disabled={drillBusy}>
                    <span className="hbar-label" title={c.name}>{c.name.slice(0, 16)}</span>
                    <span className="hbar-track"><i className="b-sent" style={{ width: `${((c.sent || 0) / maxCamp) * 100}%` }} /><i className="b-failed" style={{ width: `${((c.failed || 0) / maxCamp) * 100}%` }} /><i className="b-pending" style={{ width: `${((Math.max(0, (c.total || 0) - (c.sent || 0) - (c.failed || 0))) / maxCamp) * 100}%` }} /></span>
                    <small>{c.sent}/{c.total}</small>
                  </button>
                ))}
              </div>
            ) : <small className="muted">Run a campaign to see performance.</small>}
          </div>
        </div>

        {/* Real sales-activity analytics (journey_events + marketing_companies + goals) */}
        <div className="dash-charts" style={{ marginTop: 14 }}>
          <div className="dash-chart" style={{ gridColumn: "1 / -1" }}>
            <b>Sales activity - real data (last {days} days)</b>
            <div className="kpi-grid" style={{ marginTop: 10 }}>
              {salesKpis.map((k) => (
                <button type="button" className="kpi-card" key={k.key} onClick={() => drillSales(k)} title="Click for drill-down">
                  <small>{k.label}</small><b>{k.text ? k.value : Number(k.value || 0).toLocaleString("en-IN")}</b><span className="muted">{k.sub}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="dash-chart">
            <b>Sales conversion funnel</b>
            {funnelRows.length ? <div className="chart-hbars">
              {funnelRows.map((f) => <div className="hbar-row" key={f.stage}><span className="hbar-label">{f.stage}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${((f.count || 0) / maxFunnel) * 100}%` }} /></span><small>{f.count}</small></div>)}
            </div> : <small className="muted">No funnel data.</small>}
          </div>

          <div className="dash-chart">
            <b>Executive-wise performance</b>
            {execRows.length ? <div className="chart-hbars">
              {execRows.map((e) => <div className="hbar-row" key={e.executive}><span className="hbar-label" title={e.executive}>{e.executive.slice(0, 16)}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${((e.activities || 0) / maxExec) * 100}%` }} /></span><small>{e.calls} calls / {e.whatsapp_sent} WA</small></div>)}
            </div> : <small className="muted">No attributed activity yet.</small>}
          </div>

          <div className="dash-chart">
            <b>Daily activity (real events)</b>
            {activityDaily.length ? <div className="chart-bars">
              {activityDaily.slice(-14).map((d) => <div className="chart-col" key={d.day} title={`${d.day}: ${d.total}`}><i style={{ height: `${Math.max(4, ((d.total || 0) / maxActivityDay) * 100)}%` }} /><small>{d.day.slice(5)}</small></div>)}
            </div> : <small className="muted">No activity in range.</small>}
          </div>

          <div className="dash-chart">
            <b>Milestone progress</b>
            {milestoneRows.length ? <div className="chart-hbars">
              {milestoneRows.map((m) => <div className="hbar-row" key={m.id}><span className="hbar-label" title={m.title}>{m.title.slice(0, 16)}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${m.progress_pct}%` }} /></span><small>{m.progress_pct}%</small></div>)}
            </div> : <small className="muted">No goals yet - add them in Field Tracker / Goals.</small>}
          </div>

          <div className="dash-chart">
            <b>Campaign performance (sales activity)</b>
            {(sales?.campaign_performance || []).length ? <div className="chart-hbars">
              {sales.campaign_performance.slice(0, 8).map((c) => <div className="hbar-row" key={c.id}><span className="hbar-label" title={c.name}>{c.name.slice(0, 16)}</span><span className="hbar-track"><i className="b-sent" style={{ width: `${Math.min(100, c.total ? (c.sent / c.total) * 100 : 0)}%` }} /></span><small>{c.sent}/{c.total}</small></div>)}
            </div> : <small className="muted">No campaigns recorded.</small>}
          </div>
        </div>
      </>)}

      {drill && (
        <div className="modal-overlay" onClick={() => setDrill(null)}>
          <div className="modal-content drill-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2>{drill.title}</h2><button className="icon-button" onClick={() => setDrill(null)}><X size={20} /></button></div>
            {drill.note && <p className="muted" style={{ margin: "6px 0" }}>{drill.note}</p>}
            <div className="table-wrap" style={{ maxHeight: "55vh" }}><table><thead><tr>{drill.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{drill.rows.length ? drill.rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j}><small>{cell}</small></td>)}</tr>) : <tr><td colSpan={drill.columns.length}><small className="muted">No rows in range (real data, nothing fabricated).</small></td></tr>}</tbody>
            </table></div>
          </div>
        </div>
      )}
    </section>
  );
}

function cutoffDay(days) { const d = new Date(); d.setDate(d.getDate() - (Number(days) - 1)); return d.toISOString().slice(0, 10); }

function mapSavedContact(contact) {
  return {
    ...contact,
    id: contact.id,
    company: contact.company || "",
    contact_name: contact.name || contact.purchase_contact_name || "",
    email: normalizeEmail(contact.email || contact.purchase_contact_email || ""),
    phone: contact.phone || contact.purchase_contact_phone || "",
    category: contact.intent || "",
    call_status: contact.source || "saved",
    requirements: contact.context || contact.notes || "",
    designation: contact.purchase_contact_role || "",
    source_file: contact.source || "",
    updated_at: contact.updated_at,
  };
}

function readOutreachHandoff() {
  const openSend = sessionStorage.getItem("outreach_open_send") === "1";
  sessionStorage.removeItem("outreach_open_send");
  const source = sessionStorage.getItem("outreach_contact_source") === "contacts" ? "contacts" : "marketing_companies";
  sessionStorage.removeItem("outreach_contact_source");
  let ids = [];
  try {
    const raw = JSON.parse(sessionStorage.getItem("outreach_contact_ids") || "[]");
    if (Array.isArray(raw)) ids = raw.map(Number).filter(Boolean);
  } catch { }
  sessionStorage.removeItem("outreach_contact_ids");
  return { openSend, source, ids };
}

function ContactActivity({ contactId, row, onNotice, onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [call, setCall] = useState({ occurred_at: "", outcome: "", detail: "", executive: "" });
  const [deal, setDeal] = useState({ deal_status: "", deal_value: "", closing_date: "", deal_remarks: "", funnel_stage: "", sales_progress: "", executive: "" });

  const load = () => {
    setLoading(true);
    request(`/sales-activity/timeline?contact_id=${contactId}&limit=100`)
      .then((d) => setItems(Array.isArray(d?.items) ? d.items : []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  };
  useEffect(load, [contactId]);

  const act = async (path, body, message) => {
    setBusy(true);
    try {
      await request(path, { method: "POST", body: JSON.stringify(body) });
      onNotice?.({ type: "success", text: message });
      load();
      onChanged?.();
    } catch (e) { onNotice?.({ type: "error", text: e.message }); }
    finally { setBusy(false); }
  };

  const logCall = () => act("/sales-activity/events", {
    activity_type: "call", event: "call_logged", contact_id: contactId, channel: "call",
    outcome: call.outcome || "reached", executive: call.executive,
    occurred_at: call.occurred_at, detail: call.detail, stage: "interest",
  }, "Call logged.");
  const completeFollowUp = () => act(`/sales-activity/follow-ups/${contactId}/complete`, { note: "Marked completed in Contacts" }, "Follow-up marked completed.");
  const saveDeal = () => act(`/sales-activity/deals/${contactId}/stage`, {
    ...deal, deal_value: Number(deal.deal_value || 0),
  }, "Deal / sales stage updated.");
  const milestone = () => act("/sales-activity/milestones", {
    title: `Milestone: ${row.company || "contact"}`, contact_id: contactId,
    executive: deal.executive, detail: deal.deal_remarks || "Milestone recorded from Contacts",
  }, "Milestone recorded.");

  return (
    <div className="wx-activity-panel" aria-label="Contact activity">
      <div className="wx-activity-head"><b>Activity history</b><small className="muted">{items.length} event(s)</small><button className="link-button" onClick={load} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button></div>
      {!items.length && <div className="empty-state"><Clock size={18} /><p>No activity recorded yet.</p></div>}
      {!!items.length && <div className="wx-activity-list">
        {items.slice(0, 20).map((it) => (
          <div className="wx-activity-item" key={it.id}>
            <span className="contact-tag">{it.activity_type || "event"}</span>
            <b>{it.outcome || it.event}</b>
            <small className="muted">{String(it.occurred_at || it.created_at || "").slice(0, 16)}</small>
            {it.executive && <small> · {it.executive}</small>}
            {it.detail && <small className="wx-activity-detail">{it.detail.slice(0, 180)}</small>}
          </div>
        ))}
      </div>}

      <div className="wx-activity-forms">
        <div className="wx-activity-form">
          <b>Log call</b>
          <div className="row-edit-grid">
            <label>Date<input type="date" value={call.occurred_at} onChange={(e) => setCall({ ...call, occurred_at: e.target.value })} /></label>
            <label>Outcome<select value={call.outcome} onChange={(e) => setCall({ ...call, outcome: e.target.value })}><option value="">reached</option>{["not answered", "invalid number", "busy", "switched off", "not interested", "call later", "no requirement", "details sent", "reached", "quotation sent"].map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
            <label>Calling executive<input value={call.executive} onChange={(e) => setCall({ ...call, executive: e.target.value })} /></label>
            <label className="wide">Remarks<input value={call.detail} onChange={(e) => setCall({ ...call, detail: e.target.value })} /></label>
          </div>
          <div className="button-row"><button className="primary-button" onClick={logCall} disabled={busy}>Log call</button><button className="secondary-button" onClick={completeFollowUp} disabled={busy}>Complete follow-up</button></div>
        </div>
        <div className="wx-activity-form">
          <b>Deal / sales stage</b>
          <div className="row-edit-grid">
            <label>Deal status<select value={deal.deal_status} onChange={(e) => setDeal({ ...deal, deal_status: e.target.value })}><option value="">unchanged</option><option value="open">open</option><option value="won">won</option><option value="lost">lost</option></select></label>
            <label>Deal value<input type="number" min="0" value={deal.deal_value} onChange={(e) => setDeal({ ...deal, deal_value: e.target.value })} /></label>
            <label>Closing date<input type="date" value={deal.closing_date} onChange={(e) => setDeal({ ...deal, closing_date: e.target.value })} /></label>
            <label>Executive<input value={deal.executive} onChange={(e) => setDeal({ ...deal, executive: e.target.value })} /></label>
            <label>Funnel stage<select value={deal.funnel_stage} onChange={(e) => setDeal({ ...deal, funnel_stage: e.target.value })}><option value="">unchanged</option>{["awareness", "interest", "decision", "action"].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label>Sales progress<select value={deal.sales_progress} onChange={(e) => setDeal({ ...deal, sales_progress: e.target.value })}><option value="">unchanged</option>{["new", "contacted", "interested", "quoted", "negotiating", "video_sent", "catalog_sent", "requirements_requested", "rate_requested", "quote_sent", "material_sent", "won", "lost"].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label className="wide">Deal remarks<input value={deal.deal_remarks} onChange={(e) => setDeal({ ...deal, deal_remarks: e.target.value })} /></label>
          </div>
          <div className="button-row"><button className="primary-button" onClick={saveDeal} disabled={busy}>Save deal / stage</button><button className="secondary-button" onClick={milestone} disabled={busy}>Record milestone</button></div>
        </div>
      </div>
    </div>
  );
}

export function MarketingCompanies({ onNotice }) {
  const handoff = React.useMemo(readOutreachHandoff, []);
  const [mTab, setMTab] = useState(handoff.openSend ? "send" : "dashboard");
  const [contactSource, setContactSource] = useState(handoff.source);
  const [unifiedView, setUnifiedView] = useState("all");
  const [salesProgressOptions, setSalesProgressOptions] = useState([
    { value: "new", label: "New" },
    { value: "video_sent", label: "Video Sent" },
    { value: "catalog_sent", label: "Catalog Sent" },
    { value: "requirements_requested", label: "Requirements Requested" },
    { value: "rate_requested", label: "Rate Requested" },
    { value: "quote_sent", label: "Quote Sent" },
    { value: "material_sent", label: "Material Sent" },
    { value: "won", label: "Won" },
    { value: "lost", label: "Lost" },
  ]);
  const [dupWarning, setDupWarning] = useState(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogMeta, setCatalogMeta] = useState(null);
  const [catalogForm, setCatalogForm] = useState({
    company_name: "",
    to: "",
    cc: "",
    bcc: "",
    subject: "Introduction to Kalika Enterprises | Stretch Film Manufacturer & Supplier",
    body: "Dear Sir,\n\nGreetings from Kalika Enterprises!\n\nWe are pleased to introduce Kalika Enterprises, a manufacturer and supplier of high-quality Stretch Film solutions for industrial and packaging applications.\n\nWe offer a wide range of Stretch Films designed to ensure secure packaging, excellent stretchability, strong load holding and tear resistance.\n\nOur Product Highlights:\n- High-quality Stretch Film\n- Multiple sizes and micron specifications\n- Plain and printed stretch films\n- Customized packaging solutions\n- Bulk supply capabilities\n\nWe have attached our Company Profile for your reference.\n\nWe would appreciate an opportunity to understand your packaging requirements and explore potential business collaboration with {{company_name}}.\n\nLooking forward to your response.\n\nBest Regards,\nKalika Enterprises",
  });
  const [catalogPreview, setCatalogPreview] = useState(false);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogResult, setCatalogResult] = useState(null);
  const [sendStep, setSendStep] = useState(handoff.openSend ? "contacts" : "template");
  const [multiSelect, setMultiSelect] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const sendingRef = React.useRef(false);
  const selCache = React.useRef(new Map());
  const pressRef = React.useRef({ timer: null, x: 0, y: 0, moved: false });
  const [sources, setSources] = useState([]);
  const [imageTemplates, setImageTemplates] = useState([]);
  const [attachImage, setAttachImage] = useState("");
  const [attachVideo, setAttachVideo] = useState(CHANNEL_VIDEOS[0]?.link || "");
  const [attachCatalog, setAttachCatalog] = useState("");
  const [waCategory, setWaCategory] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewRows, setPreviewRows] = useState(null);
  const catalogUploadRef = React.useRef(null);
  const imgUploadRef = React.useRef(null);
  const [showTplPicker, setShowTplPicker] = useState(false);
  const [tplSearch, setTplSearch] = useState("");
  const [tplSort, setTplSort] = useState("recent");
  const [editTplId, setEditTplId] = useState(null);
  const [tplEdit, setTplEdit] = useState({ subject: "", body: "" });
  const [mOrders, setMOrders] = useState([]);
  const [mVideos, setMVideos] = useState([]);
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState(null);
  const [savedTotal, setSavedTotal] = useState(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [emailOnly, setEmailOnly] = useState(false);
  const [phoneOnly, setPhoneOnly] = useState(false);
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("");
  const [funnelStageFilter, setFunnelStageFilter] = useState(() => {
    const saved = sessionStorage.getItem("marketing_funnel_filter") || "";
    sessionStorage.removeItem("marketing_funnel_filter");
    return saved;
  });
  const [salesProgressFilter, setSalesProgressFilter] = useState("");
  const [dueFollowupsOnly, setDueFollowupsOnly] = useState(() => {
    const saved = sessionStorage.getItem("marketing_due_follow_up") === "true";
    sessionStorage.removeItem("marketing_due_follow_up");
    return saved;
  });
  const [editing, setEditing] = useState({});
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [tsCategory, setTsCategory] = useState("");
  const [tsQuery, setTsQuery] = useState("");
  const [studioEdit, setStudioEdit] = useState(null);
  // Manual template creation + template -> WhatsApp Automation handoff.
  const [newTpl, setNewTpl] = useState(null);
  const [newTplBusy, setNewTplBusy] = useState(false);
  const [waHandoff, setWaHandoff] = useState(null);
  const [personalization, setPersonalization] = useState(null);
  const [personalizationBusy, setPersonalizationBusy] = useState(false);
  const [limit, setLimit] = useState(25);
  const [requirementsOnly, setRequirementsOnly] = useState(false);
  const [sendTarget, setSendTarget] = useState(null);
  const [sendTemplateId, setSendTemplateId] = useState("");
  const [sendSubject, setSendSubject] = useState("");
  const [sendText, setSendText] = useState("");
  const [sortBy, setSortBy] = useState("company");
  const [page, setPage] = useState(1);
  const [missingEmailOnly, setMissingEmailOnly] = useState(false);
  const [missingPhoneOnly, setMissingPhoneOnly] = useState(false);
  const [segments, setSegments] = useState([]);
  const [dupInfo, setDupInfo] = useState(null);
  const [dupBusy, setDupBusy] = useState(false);
  const [expandRow, setExpandRow] = useState(null);
  const [rowEdit, setRowEdit] = useState(null);
  const [newCompany, setNewCompany] = useState(null);
  const [syncPath, setSyncPath] = useState("");
  const [activity, setActivity] = useState({});
  const [outreachAn, setOutreachAn] = useState(null);
  const [totalFiltered, setTotalFiltered] = useState(null);
  const [formLinks, setFormLinks] = useState(null);
  const [formLinksEdit, setFormLinksEdit] = useState({ feedback_url: "", review_url: "", meeting_url: "" });
  const [formSubmissions, setFormSubmissions] = useState([]);
  const [formsBusy, setFormsBusy] = useState(false);

  const loadActivity = async () => {
    try {
      const rows = await request("/marketing-companies/activity");
      const map = {};
      (Array.isArray(rows) ? rows : []).forEach((a) => { map[a.contact_id] = a; });
      setActivity(map);
    } catch { /* activity is best-effort */ }
  };

  // Legacy "marketing" deep-link from Overview (funnel stage / due follow-ups).
  useEffect(() => {
    const apply = () => {
      const stage = sessionStorage.getItem("marketing_funnel_filter") || "";
      const due = sessionStorage.getItem("marketing_due_follow_up") === "true";
      sessionStorage.removeItem("marketing_funnel_filter");
      sessionStorage.removeItem("marketing_due_follow_up");
      if (stage) setFunnelStageFilter(stage);
      if (due) setDueFollowupsOnly(true);
      setMTab("send"); setSendStep("contacts");
    };
    window.addEventListener("sales:marketing-filter", apply);
    return () => window.removeEventListener("sales:marketing-filter", apply);
  }, []);

  const addCompany = async () => {
    if (!newCompany?.company?.trim()) { onNotice?.({ type: "error", text: "Company name is required." }); return; }
    setBusy(true);
    try {
      const checkParams = new URLSearchParams({
        company: newCompany.company.trim(),
        phone: newCompany.phone || "",
        email: normalizeEmail(newCompany.email || ""),
      });
      const dupRes = await request(`/marketing-companies/check-duplicate?${checkParams}`);
      if (dupRes?.duplicate && dupRes.matches?.length && !newCompany._forceUpdate) {
        setDupWarning({ form: newCompany, matches: dupRes.matches, kind: "company" });
        onNotice?.({ type: "error", text: `Duplicate detected (${dupRes.matches[0].matched_on.join(", ")}): review existing record below.` });
        return;
      }
      await request("/marketing-companies", { method: "POST", body: JSON.stringify({ ...newCompany, email: normalizeEmail(newCompany.email || ""), company: newCompany.company.trim() }) });
      setNewCompany(null);
      setDupWarning(null);
      onNotice?.({ type: "success", text: "Company added." });
      await load(); await loadActivity();
    } catch (e) { onNotice?.({ type: "error", text: e.message }); }
    finally { setBusy(false); }
  };
  const fileInputRef = React.useRef(null);

  const filterParams = () => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (categoryFilter) params.set("category", categoryFilter);
    if (statusFilter) params.set("call_status", statusFilter);
    if (funnelStageFilter) params.set("funnel_stage", funnelStageFilter);
    if (emailOnly && !phoneOnly) params.set("has_email", "true");
    if (phoneOnly && !emailOnly) params.set("has_phone", "true");
    if (missingEmailOnly) params.set("missing_email", "true");
    if (missingPhoneOnly) params.set("missing_phone", "true");
    if (salesProgressFilter) params.set("sales_progress", salesProgressFilter);
    if (dueFollowupsOnly) params.set("due_follow_up", "true");
    if (requirementsOnly) params.set("requirements_only", "true");
    if (sortBy) params.set("sort", sortBy);
    if (channelFilter !== "all") params.set("channel", channelFilter);
    return params;
  };

  const savedContactParams = () => {
    const params = new URLSearchParams();
    if (categoryFilter) params.set("intent", categoryFilter);
    if (statusFilter) params.set("source", statusFilter);
    return params;
  };

  const filterSavedRows = (list) => {
    let found = Array.isArray(list) ? list.map(mapSavedContact) : [];
    const needle = query.trim().toLowerCase();
    if (needle) found = found.filter((r) => [r.company, r.contact_name, r.email, r.phone, r.category, r.requirements, r.source_file].some((v) => String(v || "").toLowerCase().includes(needle)));
    if (emailOnly && !phoneOnly) found = found.filter((r) => validEmail(r.email));
    if (phoneOnly && !emailOnly) found = found.filter((r) => validPhone(r.phone));
    if (missingEmailOnly) found = found.filter((r) => !r.email);
    if (missingPhoneOnly) found = found.filter((r) => !r.phone);
    if (requirementsOnly) found = found.filter((r) => !!r.requirements);
    if (channelFilter !== "all") found = filterByChannel(found, channelFilter);
    if (sortBy === "contact") found.sort((a, b) => String(a.contact_name || a.company).localeCompare(String(b.contact_name || b.company)));
    else if (sortBy === "category") found.sort((a, b) => String(a.category).localeCompare(String(b.category)));
    else if (sortBy === "updated") found.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
    else found.sort((a, b) => String(a.company).localeCompare(String(b.company)));
    return found;
  };

  const loadSavedContacts = async () => {
    try {
      const params = savedContactParams();
      const [all, nextStats] = await Promise.all([
        request(`/contacts${params.toString() ? `?${params.toString()}` : ""}`),
        request("/contacts/stats"),
      ]);
      const mapped = Array.isArray(all) ? all.map(mapSavedContact) : [];
      const filtered = filterSavedRows(mapped);
      const offset = Math.max(0, (page - 1) * limit);
      const pageRows = filtered.slice(offset, offset + limit);
      setRows(pageRows);
      setStats({
        total: nextStats?.total ?? mapped.length,
        by_domain: nextStats?.by_domain || {},
        by_category: nextStats?.by_intent || {},
        by_call_status: nextStats?.by_source || {},
        with_email: mapped.filter((r) => validEmail(r.email)).length,
        with_phone: mapped.filter((r) => validPhone(r.phone)).length,
        with_requirements: mapped.filter((r) => !!r.requirements).length,
        follow_up_due: 0,
      });
      setTotalFiltered(filtered.length);
      filtered.forEach((r) => { if (selectedIds.has(r.id)) selCache.current.set(r.id, r); });
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const loadUnifiedContacts = async () => {
    try {
      const params = new URLSearchParams({
        view: unifiedView,
        limit: String(limit),
        offset: String(Math.max(0, (page - 1) * limit)),
      });
      if (query.trim()) params.set("q", query.trim());
      if (categoryFilter) params.set("category", categoryFilter);
      if (statusFilter) params.set("call_status", statusFilter);
      const data = await request(`/contacts/unified?${params.toString()}`);
      const mapped = (data?.items || []).map((item) => ({
        id: item.original_id,
        company: item.company_name || item.person_name || "Unnamed",
        contact_name: item.person_name || "",
        email: item.email || "",
        phone: item.phone || item.whatsapp_number || "",
        category: item.category || "",
        region: item.region || "",
        address: item.address || "",
        call_status: item.contact_status || "",
        raw_call_status: item.raw_call_status || "",
        linked_sources: item.linked_sources || [],
        source_file: item.source_file || "",
        source_sheet: item.source_sheet || "",
        funnel_stage: "",
        sales_progress: "",
        requirements: "",
      }));
      const filtered = mapped.filter((r) => {
        if (emailOnly && !validEmail(r.email)) return false;
        if (phoneOnly && !validPhone(r.phone)) return false;
        return true;
      });
      setRows(filtered);
      const st = data?.stats || {};
      setStats({
        total: st.total_unique_contacts ?? data?.total ?? filtered.length,
        by_domain: {},
        by_category: {},
        by_call_status: {},
        with_email: filtered.filter((r) => validEmail(r.email)).length,
        with_phone: filtered.filter((r) => validPhone(r.phone)).length,
        with_requirements: 0,
        follow_up_due: 0,
      });
      setTotalFiltered(typeof data?.total === "number" ? data.total : filtered.length);
      filtered.forEach((r) => { if (selectedIds.has(r.id)) selCache.current.set(r.id, r); });
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const load = async () => {
    if (contactSource === "contacts") return loadSavedContacts();
    if (contactSource === "unified") return loadUnifiedContacts();
    const params = filterParams();
    const countQuery = params.toString();
    params.set("offset", String(Math.max(0, (page - 1) * limit)));
    params.set("limit", String(limit));
    try {
      const [nextRows, nextStats, count] = await Promise.all([
        request(`/marketing-companies?${params.toString()}`),
        request("/marketing-companies/stats"),
        request(`/marketing-companies/count${countQuery ? `?${countQuery}` : ""}`),
      ]);
      setRows(nextRows);
      setStats(nextStats);
      setTotalFiltered(typeof count?.total === "number" ? count.total : null);
      nextRows.forEach((r) => { if (selectedIds.has(r.id)) selCache.current.set(r.id, r); });
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const addRowsToSelection = (fetched) => {
    fetched.forEach((r) => selCache.current.set(r.id, r));
    setSelectedIds((prev) => { const n = new Set(prev); fetched.forEach((r) => n.add(r.id)); return n; });
    return fetched.length;
  };

  const addIdsToSelection = async (ids) => {
    if (!ids.length) return 0;
    if (contactSource === "contacts") {
      const wanted = new Set(ids);
      const all = await request("/contacts");
      return addRowsToSelection((Array.isArray(all) ? all : []).filter((r) => wanted.has(r.id)).map(mapSavedContact));
    }
    const fetched = [];
    for (let i = 0; i < ids.length; i += 250) {
      const chunk = ids.slice(i, i + 250);
      const rows = await request(`/marketing-companies?ids=${chunk.join(",")}&limit=${Math.min(250, chunk.length)}`);
      fetched.push(...rows);
    }
    return addRowsToSelection(fetched);
  };

  const loadSegments = () => request("/marketing-companies/segments").then((d) => setSegments(Array.isArray(d?.segments) ? d.segments : [])).catch(() => setSegments([]));
  const checkDuplicates = async () => { setDupBusy(true); try { setDupInfo(await request("/marketing-companies/duplicates")); } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setDupBusy(false); } };
  const dupIds = () => { const set = new Set(); (dupInfo ? [dupInfo.by_email, dupInfo.by_phone, dupInfo.by_company] : []).forEach((g) => (g || []).forEach((grp) => grp.ids.slice(1).forEach((id) => set.add(id)))); return set; };
  const applySegment = (seg) => { const f = seg.filters || {}; setQuery(f.q || ""); setCategoryFilter(f.category || ""); setStatusFilter(f.call_status || ""); setFunnelStageFilter(f.funnel_stage || ""); setSalesProgressFilter(f.sales_progress || ""); setDueFollowupsOnly(!!f.due_follow_up); setRequirementsOnly(!!f.requirements_only); setEmailOnly(!!f.has_email); setPhoneOnly(!!f.has_phone); setSortBy(f.sort || "company"); setPage(1); };
  const saveSegment = async () => {
    const name = (window.prompt("Name this segment (saved to your workspace):") || "").trim();
    if (!name) return;
    try { const d = await request("/marketing-companies/segments", { method: "POST", body: JSON.stringify({ name, filters: { q: query, category: categoryFilter, call_status: statusFilter, funnel_stage: funnelStageFilter, sales_progress: salesProgressFilter, due_follow_up: dueFollowupsOnly, requirements_only: requirementsOnly, has_email: emailOnly, has_phone: phoneOnly, sort: sortBy } }) }); setSegments(d.segments || []); onNotice({ type: "success", text: `Segment "${name}" saved.` }); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const deleteSegment = async (name) => { try { const d = await request(`/marketing-companies/segments/${encodeURIComponent(name)}`, { method: "DELETE" }); setSegments(d.segments || []); } catch (e) { onNotice({ type: "error", text: e.message }); } };
  const selectGroup = async (cat) => {
    try {
      if (contactSource === "contacts") {
        const params = savedContactParams();
        params.delete("intent");
        params.set("intent", cat);
        const found = await request(`/contacts${params.toString() ? `?${params.toString()}` : ""}`);
        const count = addRowsToSelection(filterSavedRows(found));
        onNotice({ type: "success", text: `Selected ${count} saved contact(s) in group "${cat}".` });
        return;
      }
      const params = filterParams();
      params.delete("category");
      params.set("category", cat);
      const result = await request(`/marketing-companies/ids?${params.toString()}`);
      const count = await addIdsToSelection(result.ids || []);
      onNotice({ type: "success", text: `Selected ${count} contacts in group "${cat}"${result.truncated ? " (capped at 5000 - narrow the filters)" : ""}.` });
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const selectMatching = async () => {
    try {
      if (contactSource === "contacts") {
        const found = await request(`/contacts${savedContactParams().toString() ? `?${savedContactParams().toString()}` : ""}`);
        const count = addRowsToSelection(filterSavedRows(found));
        onNotice({ type: "success", text: `Selected ${count} matching saved contact(s).` });
        return;
      }
      const result = await request(`/marketing-companies/ids?${filterParams().toString()}`);
      const count = await addIdsToSelection(result.ids || []);
      onNotice({ type: "success", text: `Selected ${count} matching contact(s)${result.truncated ? " (capped at 5000)" : ""}.` });
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const exportSelectedCsv = () => {
    if (!selectedRows.length) return onNotice({ type: "error", text: "Nothing selected." });
    const head = "company,contact_name,email,phone,category,call_status";
    const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const csv = [head, ...selectedRows.map((r) => [r.company, r.contact_name, r.email, r.phone, r.category, r.call_status].map(esc).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "selected_contacts.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const startRowEdit = (row) => setRowEdit({
    id: row.id, company: row.company || "", contact_name: row.contact_name || "", email: row.email || "",
    phone: row.phone || "", category: row.category || "", segment: row.segment || "",
    region: row.region || "", address: row.address || "",
    call_status: row.call_status || "", raw_call_status: row.raw_call_status || "",
    details_sent: row.details_sent || "", whatsapp_status: row.whatsapp_status || "", quotation_status: row.quotation_status || "",
    requirements: row.requirements || "",
    follow_up_date: row.follow_up_date || "", next_action: row.next_action || "",
    funnel_stage: row.funnel_stage || "", sales_progress: row.sales_progress || "",
    deal_status: row.deal_status || "", deal_value: row.deal_value || 0,
    closing_date: row.closing_date || "", deal_remarks: row.deal_remarks || "",
  });
  const saveRowEdit = async () => {
    if (!rowEdit) return;
    setBusy(true);
    try {
      const isSaved = contactSource === "contacts" || String(rowEdit.id).startsWith("contact:");
      const numericId = String(rowEdit.id).includes(":") ? String(rowEdit.id).split(":")[1] : rowEdit.id;
      let body;
      if (isSaved) {
        body = JSON.stringify({ name: rowEdit.contact_name, phone: rowEdit.phone, intent: rowEdit.category, context: rowEdit.requirements, address: rowEdit.address });
      } else {
        const fields = {
          company: rowEdit.company, phone: rowEdit.phone, email: normalizeEmail(rowEdit.email),
          contact_name: rowEdit.contact_name, category: rowEdit.category, segment: rowEdit.segment,
          region: rowEdit.region, address: rowEdit.address,
          call_status: rowEdit.call_status, details_sent: rowEdit.details_sent,
          whatsapp_status: rowEdit.whatsapp_status, quotation_status: rowEdit.quotation_status,
          requirements: rowEdit.requirements, follow_up_date: rowEdit.follow_up_date,
          next_action: rowEdit.next_action, funnel_stage: rowEdit.funnel_stage,
          sales_progress: rowEdit.sales_progress, deal_status: rowEdit.deal_status,
          deal_value: Number(rowEdit.deal_value || 0), closing_date: rowEdit.closing_date,
          deal_remarks: rowEdit.deal_remarks,
        };
        // Enumerated/date fields are only sent when the user actually picked a value.
        ["funnel_stage", "sales_progress", "deal_status", "follow_up_date", "closing_date"].forEach((k) => { if (!fields[k]) delete fields[k]; });
        body = JSON.stringify(fields);
      }
      const saved = await request(`${isSaved ? "/contacts" : "/marketing-companies"}/${numericId}`, { method: "PATCH", body });
      const updated = isSaved ? mapSavedContact(saved) : saved;
      setRows((prev) => prev.map((r) => (r.id === rowEdit.id ? { ...r, ...updated, id: rowEdit.id } : r)));
      selCache.current.set(rowEdit.id, { ...rowEdit, ...updated, id: rowEdit.id });
      setRowEdit(null); setExpandRow(rowEdit.id);
      onNotice({ type: "success", text: "Contact details updated." });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); }
  };
  const loadSources = () => request("/marketing-companies/sources").then((d) => setSources(Array.isArray(d?.items) ? d.items : [])).catch(() => setSources([]));
  const loadImageTemplates = () => request("/media/image-templates")
    .then((d) => { const items = Array.isArray(d?.items) ? d.items : []; setImageTemplates(items); setAttachImage((prev) => prev || items[0]?.url || ""); })
    .catch(() => setImageTemplates([]));
  const loadFormLinks = async () => {
    try {
      const links = await request("/outreach-forms/links");
      setFormLinks(links);
      setFormLinksEdit({ feedback_url: links.feedback_url || "", review_url: links.review_url || "", meeting_url: links.meeting_url || "" });
    } catch { setFormLinks(null); }
  };
  const loadFormSubmissions = async () => {
    try { setFormSubmissions(await request("/outreach-forms/submissions?limit=50")); }
    catch { setFormSubmissions([]); }
  };
  const saveFormLinks = async () => {
    setFormsBusy(true);
    try {
      const links = await request("/outreach-forms/links", { method: "PUT", body: JSON.stringify(formLinksEdit) });
      setFormLinks(links);
      onNotice({ type: "success", text: "Customer form links saved." });
      await loadFormSubmissions();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setFormsBusy(false); }
  };
  const openFormLink = (url) => {
    if (/^https?:\/\//i.test(String(url || ""))) window.open(url, "_blank", "noopener");
    else onNotice({ type: "error", text: "Enter a valid http(s) form URL first." });
  };
  const uploadImageTemplate = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setBusy(true);
    try {
      const res = await fetch(`${API}/media/upload?kind=image_template`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
      if (!res.ok) { let m = "Image upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json();
      onNotice({ type: "success", text: `Poster uploaded to ${data.gcs_path}` });
      await loadImageTemplates();
      if (data.url) setAttachImage(data.url);
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); if (imgUploadRef.current) imgUploadRef.current.value = ""; }
  };
  useEffect(() => {
    const initialise = async () => {
      try {
        const result = await request("/marketing-companies/normalize-emails", { method: "POST" });
        if (result.normalized) onNotice({ type: "success", text: `${result.normalized} contact email(s) normalized. Syntax only; no verification status was changed.` });
      } catch { }
      await Promise.all([load(), loadActivity(), loadSources(), loadImageTemplates(), loadFormLinks(), loadFormSubmissions(), request("/contacts/stats").then((d) => setSavedTotal(d?.total ?? 0)).catch(() => setSavedTotal(0))]);
    };
    initialise();
  }, []);


  const importKalikaLibrary = async (quiet = false) => {
    setCBusy(true);
    try {
      const result = await request("/templates/import-kalika", { method: "POST" });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
      if (!quiet) onNotice({ type: "success", text: `Kalika library ready: ${result.created} added, ${result.updated} refreshed (5 email + 19 WhatsApp).` });
    } catch (error) {
      if (!quiet) onNotice({ type: "error", text: error.message });
    } finally { setCBusy(false); }
  };

  useEffect(() => {
    request("/customer-engagement/marketing-constants")
      .then((d) => { if (Array.isArray(d?.sales_progress) && d.sales_progress.length) setSalesProgressOptions(d.sales_progress); })
      .catch(() => {});
    request("/templates")
      .then(async (rows) => {
        const list = Array.isArray(rows) ? rows : [];
        setTemplates(list);
        const inLibrary = list.filter((t) => KALIKA_TEMPLATE_CATEGORIES.includes(t.category));
        const hasLibrary = inLibrary.filter((t) => t.channel === "email").length >= 5 && inLibrary.filter((t) => t.channel === "whatsapp").length >= 19;
        if (!hasLibrary) await importKalikaLibrary(true);
      })
      .catch(() => setTemplates([]));
  }, []);

  const debounced = query;
  useEffect(() => {
    const id = setTimeout(() => load(), 250);
    return () => clearTimeout(id);
  }, [debounced, categoryFilter, statusFilter, funnelStageFilter, salesProgressFilter, dueFollowupsOnly, requirementsOnly, emailOnly, phoneOnly, missingEmailOnly, missingPhoneOnly, limit, sortBy, page, contactSource, unifiedView, channelFilter]);

  useEffect(() => { if (mTab === "insights") loadOutreachAn(); }, [mTab]);

  const updateField = async (id, field, value) => {
    try {
      await request(`/marketing-companies/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ [field]: value }),
      });
      setRows((previous) => previous.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
      setEditing((previous) => ({ ...previous, [id]: { ...(previous[id] || {}), [field]: undefined } }));
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    }
  };

  const uploadFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      
      const response = await fetch("/api/marketing-companies/import", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem("sales_token")}`,
        },
        body: formData,
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Upload failed");
      }
      
      const result = await response.json();
      onNotice({
        type: "success",
        text: `File uploaded successfully! Imported ${result.imported}, updated ${result.updated}, skipped ${result.skipped}.`,
      });
      await load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const runImport = async () => {
    setBusy(true);
    try {
      const result = await request("/marketing-companies/import", { method: "POST" });
      onNotice({
        type: "success",
        text: `Marketing import: ${result.imported} added, ${result.updated} updated, ${result.skipped} unchanged (${result.source}).`,
      });
      await load();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const syncAllSources = async () => {
    setBusy(true);
    try {
      let imported = 0, updated = 0, done = 0, fail = 0;
      for (const f of sources.filter((x) => x.in_gcs)) {
        try {
          const r = await request(`/marketing-companies/sync?path=${encodeURIComponent(f.path)}`, { method: "POST" });
          imported += r.imported || 0; updated += r.updated || 0; done += 1;
        } catch { fail += 1; }
      }
      onNotice({ type: fail ? "error" : "success", text: `Synced ${done} file(s): ${imported} new, ${updated} updated${fail?`, ${fail} failed`:""}.` });
      load(); loadSources();
    } finally { setBusy(false); }
  };
  const syncOne = async (path) => {
    setBusy(true);
    try {
      const result = await request(`/marketing-companies/sync?path=${encodeURIComponent(path)}`, { method: "POST" });
      onNotice({ type: result.ok ? "success" : "error", text: result.ok ? `Synced ${path.split("/").pop()} (${result.imported} new, ${result.updated} updated).` : (result.detail || "Sync failed.") });
      load(); loadSources();
    } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setBusy(false); }
  };
  const syncFromGCS = async () => {
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (syncPath.trim()) params.set("path", syncPath.trim());
      const suffix = params.toString() ? `?${params.toString()}` : "";
      const result = await request(`/marketing-companies/sync${suffix}`, { method: "POST" });
      onNotice({
        type: result.ok ? "success" : "error",
        text: `Synced ${result.sources?.length || 0} GCS file(s): ${result.imported} new, ${result.updated} refreshed, ${result.skipped} unchanged.${result.warnings?.length ? ` ${result.warnings.join("; ")}` : ""}`,
      });
      await load(); await loadActivity();
    } catch (error) {
      onNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const categories = stats ? Object.keys(stats.by_category || {}).sort() : [];
  const statuses = stats ? Object.keys(stats.by_call_status || {}).sort() : [];
  const funnelStages = ["awareness", "interest", "decision", "action"];
  const progressOptions = ["new", "video_sent", "catalog_sent", "requirements_requested", "rate_requested", "quote_sent", "material_sent"];
  const copyPhone = async (phone) => {
    try {
      await navigator.clipboard.writeText(phone);
      onNotice({ type: "success", text: "Phone number copied." });
    } catch {
      onNotice({ type: "error", text: "Clipboard unavailable  -  copy the number manually." });
    }
  };

  const openSend = (row) => {
    setSendTarget(row);
    setSendTemplateId("");
    setSendSubject("");
    setSendText("");
  };

  const applyTemplate = (id) => {
    setSendTemplateId(id);
    const template = templates.find((item) => String(item.id) === String(id));
    if (!template) return;
    setSendSubject(template.subject || "");
    setSendText(htmlToText(template.body));
  };

  const copySendText = async () => {
    try {
      await navigator.clipboard.writeText(sendText);
      onNotice({ type: "success", text: "Message copied." });
    } catch {
      onNotice({ type: "error", text: "Clipboard unavailable  -  copy the message manually." });
    }
  };

  const sendWhatsApp = () => {
    if (!sendTarget?.phone) return;
    window.open(whatsappHref(sendText, sendTarget.phone), "_blank", "noopener");
  };

  const sendEmail = () => {
    if (!sendTarget?.email) return;
    const subject = encodeURIComponent(sendSubject || `Kalika Enterprises  -  ${sendTarget.company}`);
    const body = encodeURIComponent(sendText || "");
    window.location.href = `mailto:${sendTarget.email}?subject=${subject}&body=${body}`;
  };

  const [campaigns, setCampaigns] = useState([]);
  const [tplMeta, setTplMeta] = useState({ channels: [], strategies: [], funnel_stages: [] });
  const [selTemplate, setSelTemplate] = useState(null);
  const [cName, setCName] = useState("Marketing campaign");
  const [cChannel, setCChannel] = useState("email");
  const [cStrategy, setCStrategy] = useState("cold_outreach");
  const [useAi, setUseAi] = useState(true);
  const [cLimit, setCLimit] = useState(50);
  const [cDetail, setCDetail] = useState(null);
  const [cBusy, setCBusy] = useState(false);
  const [senderOptions, setSenderOptions] = useState([]);
  const [senderKey, setSenderKey] = useState("");
  const loadOutreachAn = async () => { try { setOutreachAn(await request("/campaigns/analytics")); } catch {} };
  const loadSenders = async () => {
    try {
      const options = await request("/email/senders");
      const list = Array.isArray(options) ? options : [];
      setSenderOptions(list);
      setSenderKey((current) => {
        if (list.some((option) => option.key === current)) return current;
        const kalikaOpt = list.find((o) => (o.email_address || "").toLowerCase() === "kalikaenterprises@gmail.com");
        return kalikaOpt?.key || list.find((option) => option.is_default)?.key || list[0]?.key || "";
      });
    } catch {
      setSenderOptions([]);
      setSenderKey("");
    }
  };
  const loadCampaigns = async () => {
    try {
      const [camps, m] = await Promise.all([request("/campaigns"), request("/templates/meta")]);
      setCampaigns(Array.isArray(camps) ? camps : []);
      setTplMeta(m || { channels: [], strategies: [], funnel_stages: [] });
    } catch { setCampaigns([]); }
  };
  useEffect(() => { loadCampaigns(); loadOutreachAn(); loadSenders(); }, []);
  useEffect(() => { loadSegments(); }, []);
  useEffect(() => { setPage(1); }, [query, categoryFilter, statusFilter, funnelStageFilter, salesProgressFilter, dueFollowupsOnly, requirementsOnly, emailOnly, phoneOnly, channelFilter, missingEmailOnly, missingPhoneOnly, limit, sortBy, contactSource]);
  const pickTemplate = (t) => { setSelTemplate(t); if (t) { setCChannel(t.channel || "email"); setCStrategy(t.strategy || "cold_outreach"); setComposeSubject(t.subject || ""); setComposeBody(t.body || ""); } else { setComposeSubject(""); setComposeBody(""); } };

  // Templates tab content (preview/edit/delete) folded in, minus the giant page heading
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [editTemplate, setEditTemplate] = useState(null);
  const [newTemplate, setNewTemplate] = useState(null);
  const [newContact, setNewContact] = useState(null);
  const [defaultVideos, setDefaultVideos] = useState([]);
  const [ga, setGa] = useState(null);
  const [gaBusy, setGaBusy] = useState(false);
  const tplUploadRef = React.useRef(null);
  const mediaUploadRef = React.useRef(null);
  const mediaKindRef = React.useRef("image");

  const loadDefaultVideos = async () => {
    try { setDefaultVideos(await request("/media/default-videos")); } catch { setDefaultVideos([]); }
  };
  const loadGa = async () => {
    try { setGa(await request("/analytics/google")); } catch (e) { setGa({ data_available: false, message: e.message, insights: [], stats: {} }); }
  };
  const gaSync = async (force = false) => {
    setGaBusy(true);
    try {
      const result = await request(`/analytics/google/sync${force ? "?force=true" : ""}`, { method: "POST" });
      setGa(result);
      if (result.status === "no_new_files") onNotice({ type: "success", text: result.message || "No new file detected." });
      else if (result.status === "processed") onNotice({ type: "success", text: `Processed ${result.new_files?.length || 0} new GA file(s) - insights updated.` });
      else onNotice({ type: "error", text: result.message || "GA sync failed." });
    } catch (error) { onNotice({ type: "error", text: error.message }); } finally { setGaBusy(false); }
  };
  useEffect(() => { loadDefaultVideos(); loadGa(); }, []);
  const pickDefaultVideo = (video) => {
    const url = video?.url || "";
    setSendText((prev) => {
      if (!url || (prev || "").includes(url)) return prev || "";
      return prev ? `${prev}\n\nWatch our manufacturing process: ${url}` : `Watch our manufacturing process: ${url}`;
    });
    onNotice({ type: "success", text: "Default video link added to the message." });
  };
  const deleteTemplate = async (id) => {
    if (!window.confirm("Delete this template?")) return;
    try { await request(`/templates/${id}`, { method: "DELETE" }); onNotice({ type: "success", text: "Template deleted" }); loadCampaigns(); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const updateTemplate = async (id, updates) => {
    try { await request(`/templates/${id}`, { method: "PATCH", body: JSON.stringify(updates) }); onNotice({ type: "success", text: "Template updated" }); setEditTemplate(null); loadCampaigns(); }
    catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const createTemplateFromForm = async (e) => {
    e.preventDefault();
    const form = newTemplate || {};
    if (!form.name?.trim() || !form.body?.trim()) return onNotice({ type: "error", text: "Template name and body are required." });
    setCBusy(true);
    try {
      const created = await request("/templates", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(), channel: form.channel || "email", strategy: form.strategy || "cold_outreach",
          funnel_stage: "awareness", subject: form.subject || "", body: form.body,
        }),
      });
      onNotice({ type: "success", text: `Template "${created.name}" created. Uploading it to Mail_templates on next sync keeps it in GCS.` });
      setNewTemplate(null); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const uploadTemplateFile = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setCBusy(true);
    try {
      const res = await fetch(`${API}/templates/upload?channel=${encodeURIComponent((newTemplate?.channel || "email"))}`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd,
      });
      if (!res.ok) { let m = "Template upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json();
      onNotice({ type: "success", text: `${data.message || "Template uploaded"}${data.gcs_path ? `  -  stored ${data.gcs_path}` : ""}` });
      setNewTemplate(null); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally {
      setCBusy(false); if (tplUploadRef.current) tplUploadRef.current.value = "";
    }
  };
  const uploadMedia = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const kind = mediaKindRef.current || "image";
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setBusy(true);
    try {
      const res = await fetch(`${API}/media/upload?kind=${encodeURIComponent(kind)}`, {
        method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd,
      });
      if (!res.ok) { let m = "Media upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json();
      setSendText((prev) => {
        const url = data.url || data.gcs_path || "";
        if (!url) return prev || "";
        return prev ? `${prev}\n${url}` : url;
      });
      onNotice({ type: "success", text: `Uploaded to ${data.gcs_path}` });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally {
      setBusy(false); if (mediaUploadRef.current) mediaUploadRef.current.value = "";
    }
  };
  const resolveVars = (text, sample) => {
    const s = sample || {};
    const name = s.contact_name || s.name || s.company || "there";
    const company = s.company || "your organization";
    const mobile = s.phone || s.mobile || "";
    const email = s.email || "";
    const designation = s.designation || s.purchase_contact_role || s.role || "Team";
    const product = "Kalika Enterprises packaging";
    const map = {
      name, contact_name: name, contact: name, full_name: name, person: name,
      company, company_name: company, organisation: company, organization: company, org: company,
      email, mail: email, email_address: email,
      phone: mobile, mobile, mobile_number: mobile, phone_number: mobile,
      designation, role: designation, title: designation, position: designation,
      product_name: product, product,
    };
    return String(text || "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, key) => {
      const value = map[key] != null ? map[key] : map[key.toLowerCase()];
      return value != null && value !== "" ? String(value) : match;
    });
  };
  const waTemplates = (templates || []).filter((x) => (x.channel || "").toLowerCase() === "whatsapp");
  const waCategories = Array.from(new Set(waTemplates.map((x) => x.category || "General")));
  const importWhatsapp = async () => {
    setCBusy(true);
    try { const r = await request("/templates/import-whatsapp", { method: "POST" }); onNotice({ type: "success", text: `Imported ${r.imported} WhatsApp templates (${r.updated} updated, ${r.skipped} unchanged).` }); request("/templates").then((rows) => setTemplates(Array.isArray(rows) ? rows : [])).catch(() => {}); }
    catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const uploadCatalog = async (ev) => {
    const file = ev.target.files?.[0]; if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    const token = sessionStorage.getItem("sales_token") || "";
    setBusy(true);
    try {
      const res = await fetch(`${API}/media/upload?kind=catalogue`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
      if (!res.ok) { let m = "Catalogue upload failed"; try { m = (await res.json()).detail || m; } catch {} throw new Error(m); }
      const data = await res.json(); setAttachCatalog(data.url || data.gcs_path || ""); onNotice({ type: "success", text: `Catalogue uploaded to ${data.gcs_path}` });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); if (catalogUploadRef.current) catalogUploadRef.current.value = ""; }
  };
  const addContactManually = async (e) => {
    e.preventDefault();
    const form = newContact || {};
    if (!form.company?.trim()) return onNotice({ type: "error", text: "Company is required." });
    setBusy(true);
    try {
      const normEmail = normalizeEmail(form.email || "");
      const checkParams = new URLSearchParams({
        company: form.company.trim(),
        phone: form.phone || "",
        email: normEmail,
      });
      const dupRes = await request(`/marketing-companies/check-duplicate?${checkParams}`);
      if (dupRes?.duplicate && dupRes.matches?.length) {
        setDupWarning({ form: { ...form, email: normEmail }, matches: dupRes.matches, kind: "manual" });
        onNotice({ type: "error", text: `Duplicate contact found (${dupRes.matches[0].matched_on.join(", ")}). Update existing record instead.` });
        return;
      }
      await request("/marketing-companies", {
        method: "POST",
        body: JSON.stringify({
          company: form.company.trim(), contact_name: form.contact_name || "", phone: form.phone || "", email: normEmail,
          category: form.category || "", call_status: form.call_status || "", requirements: form.requirements || "",
          follow_up_date: form.follow_up_date || "", next_action: form.next_action || "",
        }),
      });
      onNotice({ type: "success", text: "Contact added manually." });
      setNewContact(null); setDupWarning(null); load(); loadActivity();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); }
  };

  const linkOrUpdateDuplicate = async (match) => {
    if (!dupWarning?.form) return;
    setBusy(true);
    try {
      const f = dupWarning.form;
      if (match.source_table === "marketing_companies") {
        const patch = {};
        if (f.contact_name) patch.contact_name = f.contact_name;
        if (f.phone) patch.phone = f.phone;
        if (f.email) patch.email = normalizeEmail(f.email);
        if (f.category) patch.category = f.category;
        if (f.requirements) patch.requirements = f.requirements;
        if (f.next_action) patch.next_action = f.next_action;
        if (f.follow_up_date) patch.follow_up_date = f.follow_up_date;
        await request(`/marketing-companies/${match.id}`, { method: "PATCH", body: JSON.stringify(patch) });
      } else if (match.source_table === "contacts") {
        await request(`/contacts/${match.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name: f.contact_name || undefined, phone: f.phone || undefined, company: f.company || undefined, context: f.requirements || undefined }),
        });
      }
      onNotice({ type: "success", text: `Linked and updated existing ${match.source_table} record #${match.id}.` });
      setDupWarning(null); setNewContact(null); setNewCompany(null);
      load(); loadActivity();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); }
  };
  const runTaskPreset = async (type) => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "Select contacts (checkbox) first, or the table filters will be used." });
    const presets = {
      bulk: { name: "Bulk marketing", strategy: "cold_outreach" },
      followup: { name: "Follow-up", strategy: "follow_up" },
      catalog: { name: "Product catalog", strategy: "catalog" },
      video: { name: "Manufacturing video", strategy: "manufacturing_video" },
    };
    const p = presets[type] || presets.bulk;
    setCName(p.name); setCStrategy(p.strategy);
    await createCampaign(selectedRows);
  };
  const syncTemplates = async () => {
    setCBusy(true);
    try { const r = await request("/templates/sync-gcs", { method: "POST" }); onNotice({ type: "success", text: r.message || `Synced ${r.synced} templates` }); await loadCampaigns(); }
    catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };

  const fillSendArea = (row) => {
    const t = templates.find((x) => x.channel === "email") || templates[0];
    if (t) {
      pickTemplate(t);
      setSendTemplateId(String(t.id));
      setSendSubject(t.subject || "");
      setSendText(t.body ? htmlToText(t.body) : "");
    }
    setActiveRow(row);
    setSendTarget(row);
  };

  const createCampaign = async (targetRows, autoSend = false) => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    const targetCount = (targetRows || []).length;
    setCBusy(true);
    try {
      const detail = await request("/campaigns", {
        method: "POST",
        body: JSON.stringify({
          name: cName, channel: cChannel, strategy: cStrategy,
          template_id: selTemplate.id, use_ai: useAi, auto_send: !!autoSend, image_url: attachImage || "", video_url: attachVideo || "", catalog_url: attachCatalog || "", subject_override: composeSubject || null, body_override: composeBody || null,
          ...(cChannel === "email" && senderKey ? { sender_key: senderKey } : {}),
          filter: {
            limit: targetCount || Number(cLimit) || 50,
            contact_type: contactSource,
            q: query,
            ...(contactSource === "contacts" ? { intent: categoryFilter, source: statusFilter } : { category: categoryFilter, call_status: statusFilter, funnel_stage: funnelStageFilter }),
            contact_ids: (targetRows || []).map((r) => r.id),
          },
        }),
      });
      setCDetail(detail);
      onNotice({ type: "success", text: autoSend ? `Sending ${detail.total} message(s) - ${detail.sent_count || 0} accepted.` : `Generated ${detail.total} messages for review.` });
      loadCampaigns(); loadOutreachAn();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const createSelectedCampaign = async () => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "Tick at least one contact checkbox, or use Select for a single contact." });
    await createCampaign(selectedRows);
  };
  const openCampaign = async (id) => { try { setCDetail(await request(`/campaigns/${id}`)); } catch (e) { onNotice({ type: "error", text: e.message }); } };

  useEffect(() => {
    if (!cDetail) return undefined;
    const id = setInterval(() => openCampaign(cDetail.id), 12000);
    return () => clearInterval(id);
  }, [cDetail?.id, cDetail?.status, cDetail?.sent_count, cDetail?.opened_count]);
  const approveCampaign = async () => {
    if (!cDetail) return; setCBusy(true);
    try { setCDetail(await request(`/campaigns/${cDetail.id}/approve`, { method: "POST" })); onNotice({ type: "success", text: "Approved  -  ready to send." }); }
    catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const senderQuery = senderKey ? `?sender_key=${encodeURIComponent(senderKey)}` : "";
  const sendCampaign = async () => {
    if (!cDetail || cDetail.status !== "approved") return;
    if (!window.confirm(`Send ${cDetail.total} approved messages in ${cDetail.name}?`)) return;
    setCBusy(true);
    try {
      const result = await request(`/campaigns/${cDetail.id}/send${senderQuery}`, { method: "POST" });
      onNotice({ type: "success", text: `Sent ${result.sent}, failed ${result.failed}, queued ${result.skipped}.` });
      setCDetail(await request(`/campaigns/${cDetail.id}`)); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };
  const progressPct = cDetail && cDetail.total ? Math.round(((cDetail.sent_count + cDetail.failed_count) / cDetail.total) * 100) : 0;
  const openRate = cDetail && cDetail.sent_count ? Math.round(((cDetail.opened_count || 0) / cDetail.sent_count) * 100) : 0;
  const clickRate = cDetail && cDetail.sent_count ? Math.round(((cDetail.clicked_count || 0) / cDetail.sent_count) * 100) : 0;
  const [selectedIds, setSelectedIds] = useState(() => new Set(handoff.ids));
  const visibleRows = channelFilter === "all" ? rows : filterByChannel(rows, channelFilter);
  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every((r) => selectedIds.has(r.id));
  const toggleSelectAll = (check) => setSelectedIds((prev) => {
    const next = new Set(prev);
    const wantAll = check === undefined ? !visibleRows.every((r) => next.has(r.id)) : check;
    visibleRows.forEach((r) => {
      if (wantAll) { next.add(r.id); selCache.current.set(r.id, r); }
      else next.delete(r.id);
    });
    return next;
  });
  const selectPage = () => toggleSelectAll(true);
  const clearSelection = () => { setSelectedIds(new Set()); selCache.current.clear(); };
  const switchContactSource = (source) => {
    if (source === contactSource) return;
    clearSelection();
    setContactSource(source);
    setPage(1);
    setTotalFiltered(null);
    setRowEdit(null);
    setExpandRow(null);
    setCategoryFilter("");
    setStatusFilter("");
    setQuery("");
    setEmailOnly(false);
    setPhoneOnly(false);
    setMissingEmailOnly(false);
    setMissingPhoneOnly(false);
    setRequirementsOnly(false);
    setChannelFilter("all");
    setFunnelStageFilter("");
    setSalesProgressFilter("");
    setDueFollowupsOnly(false);
  };
  const normalizeEmails = async () => {
    setBusy(true);
    try {
      const result = await request("/marketing-companies/normalize-emails", { method: "POST" });
      await load();
      onNotice({ type: "success", text: result.normalized ? `${result.normalized} email(s) normalized. Syntax only; no verification status changed.` : "All contact emails are already normalized." });
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setBusy(false); }
  };
  const [activeRow, setActiveRow] = useState(null);
  const toggleSelect = (id, row) => setSelectedIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) { next.delete(id); selCache.current.delete(id); }
    else { next.add(id); if (row) selCache.current.set(id, row); }
    return next;
  });
  const selectedRows = Array.from(selectedIds).map((id) => rows.find((r) => r.id === id) || selCache.current.get(id)).filter(Boolean);
  const selectedEmail = selectedRows.filter((r) => validEmail(r.email)).length;
  const selectedPhone = selectedRows.filter((r) => validPhone(r.phone)).length;
  const selectedForChannel = cChannel === "email"
    ? selectedEmail
    : cChannel === "whatsapp"
      ? selectedPhone
      : selectedRows.filter((r) => validEmail(r.email) || validPhone(r.phone)).length;
  const selectRowForSend = (row) => fillSendArea(row);

  useEffect(() => {
    if (!["preview", "channel", "review"].includes(sendStep) || !selTemplate) {
      setPersonalization(null);
      return undefined;
    }
    const channel = ["both", "phone"].includes(cChannel) ? "email" : cChannel;
    const sample = filterByChannel(rows, channel).slice(0, 1);
    const ids = selectedRows.length ? selectedRows.map((row) => row.id) : sample.map((row) => row.id);
    if (!ids.length) {
      setPersonalization(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      setPersonalizationBusy(true);
      try {
        const result = await request("/templates/personalize-preview", {
          method: "POST",
          body: JSON.stringify({
            template_id: selTemplate.id,
            channel,
            contact_type: contactSource,
            contact_ids: ids,
            subject_override: composeSubject || "",
            body_override: composeBody || "",
            limit: Math.min(200, ids.length),
          }),
        });
        setPersonalization(result);
      } catch {
        setPersonalization(null);
      } finally { setPersonalizationBusy(false); }
    }, 350);
    return () => clearTimeout(timer);
  }, [sendStep, selTemplate?.id, cChannel, selectedIds, composeSubject, composeBody, rows.length, contactSource]);


  // mobile long-press multi-select (movement threshold keeps normal scrolling intact)
  const pressStart = (row, ev) => {
    const p = ev.touches?.[0] || { clientX: 0, clientY: 0 };
    pressRef.current = { x: p.clientX, y: p.clientY, moved: false, timer: setTimeout(() => {
      if (!pressRef.current.moved) { setMultiSelect(true); if (!selectedIds.has(row.id)) toggleSelect(row.id, row); }
    }, 450) };
  };
  const pressMove = (ev) => {
    const p = ev.touches?.[0]; if (!p || !pressRef.current.timer) return;
    if (Math.abs(p.clientY - pressRef.current.y) > 10 || Math.abs(p.clientX - pressRef.current.x) > 10) {
      pressRef.current.moved = true; clearTimeout(pressRef.current.timer); pressRef.current.timer = null;
    }
  };
  const pressEnd = () => { if (pressRef.current.timer) { clearTimeout(pressRef.current.timer); pressRef.current.timer = null; } };

  const goToStep = (step) => {
    if ((step === "preview" || step === "contacts" || step === "channel" || step === "review") && !selTemplate) {
      return onNotice({ type: "error", text: "Choose a template first." });
    }
    if ((step === "channel" || step === "review") && !selectedRows.length) {
      return onNotice({ type: "error", text: "Select at least one contact first." });
    }
    setSendStep(step);
  };
  const continueToConfig = () => goToStep("channel");
  const chooseChannel = (channel) => {
    setCChannel(channel);
    if (selTemplate && (channel === "whatsapp" || channel === "both") && looksHtml(selTemplate.body || "")) {
      onNotice({ type: "error", text: "This template contains HTML. Pick a WhatsApp text template or convert it in Preview." });
    }
  };
  const retryCampaign = async () => {
    if (!cDetail) return; setRetrying(true);
    try {
      const result = await request(`/campaigns/${cDetail.id}/retry${senderQuery}`, { method: "POST" });
      onNotice({ type: "success", text: `Retried: ${result.sent} sent, ${result.failed} failed.` });
      setCDetail(await request(`/campaigns/${cDetail.id}`)); loadCampaigns();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setRetrying(false); }
  };
  const effectiveBody = (composeBody && composeBody.trim()) ? composeBody : (selTemplate?.body || "");
  const waBodyHtml = (cChannel === "whatsapp" || cChannel === "both") && looksHtml(effectiveBody);
  const saveWaVersion = async () => {
    const name = (window.prompt("Save as WhatsApp template - name:") || "").trim();
    if (!name) return;
    const plain = htmlToText(effectiveBody);
    try {
      await request("/templates", { method: "POST", body: JSON.stringify({ name, channel: "whatsapp", strategy: cStrategy, funnel_stage: "awareness", subject: "", body: plain }) });
      setComposeBody(plain);
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
      onNotice({ type: "success", text: `Saved WhatsApp template "${name}" and converted this message to plain text.` });
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const savePickerTpl = async (tt) => {
    const channel = tplEdit.channel || tt.channel || "email";
    if ((channel === "whatsapp" || channel === "wechat") && looksHtml(tplEdit.body)) {
      return onNotice({ type: "error", text: "WhatsApp/WeChat templates must be plain text - remove the HTML tags first." });
    }
    try {
      await request(`/templates/${tt.id}`, { method: "PATCH", body: JSON.stringify({ subject: tplEdit.subject, body: tplEdit.body, channel }) });
      onNotice({ type: "success", text: "Template saved." });
      setEditTplId(null);
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (e) { onNotice({ type: "error", text: e.message }); }
  };
  const saveStudioTemplate = async () => {
    if (!studioEdit) return;
    const channel = studioEdit.channel || "email";
    if (!String(studioEdit.name || "").trim()) return onNotice({ type: "error", text: "Template name is required." });
    if ((channel === "whatsapp" || channel === "wechat") && looksHtml(studioEdit.body)) {
      return onNotice({ type: "error", text: "WhatsApp/WeChat templates must stay plain text." });
    }
    try {
      await request(`/templates/${studioEdit.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: studioEdit.name, channel, category: studioEdit.category || "",
          subject: studioEdit.subject || "", body: studioEdit.body || "",
        }),
      });
      onNotice({ type: "success", text: "Template saved." });
      setStudioEdit(null);
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const duplicateTemplate = async (tt) => {
    try {
      const created = await request("/templates", {
        method: "POST",
        body: JSON.stringify({
          name: `${tt.name} (copy)`.slice(0, 128), channel: tt.channel || "email",
          strategy: tt.strategy || "cold_outreach", funnel_stage: tt.funnel_stage || "awareness",
          subject: tt.subject || "", body: tt.body || "", category: tt.category || "",
        }),
      });
      onNotice({ type: "success", text: `Duplicated as "${created.name}".` });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const selectStudioTemplate = (tt) => {
    pickTemplate(tt);
    setShowTplPicker(false);
  };

  // ----- Manual template creation / Send handoff (additive to the library) -----
  const openNewTemplate = () => setNewTpl({
    name: "", category: "Other", channel: studioChannel === "whatsapp" ? "whatsapp" : "email",
    subject: "", body: "",
  });
  const insertIntoNewTemplate = (text) => setNewTpl((form) => form ? { ...form, body: `${form.body || ""}${text}` } : form);
  const insertIntoStudioEdit = (text) => setStudioEdit((form) => form ? { ...form, body: `${form.body || ""}${text}` } : form);
  const saveNewTemplate = async (event) => {
    event?.preventDefault?.();
    const form = newTpl || {};
    const name = String(form.name || "").trim();
    const body = String(form.body || "");
    if (!name) return onNotice({ type: "error", text: "Template name is required." });
    if (!body.trim()) return onNotice({ type: "error", text: "Message content is required." });
    if (form.channel === "whatsapp" && looksHtml(body)) return onNotice({ type: "error", text: "WhatsApp templates must stay plain text (variables and emojis are supported)." });
    setNewTplBusy(true);
    try {
      await request("/templates", {
        method: "POST",
        body: JSON.stringify({
          name, channel: form.channel, category: form.category || "Other",
          strategy: "cold_outreach", funnel_stage: "awareness",
          subject: form.channel === "email" ? (String(form.subject || "").trim() || name) : "",
          body,
        }),
      });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []); // newly created template appears immediately
      setNewTpl(null);
      onNotice({ type: "success", text: `Template "${name}" saved to the library.` });
    } catch (error) { onNotice({ type: "error", text: error.message }); }
    finally { setNewTplBusy(false); }
  };
  const deleteStudioTemplate = async (tt) => {
    if (!window.confirm(`Delete user-created template "${tt.name}"? This cannot be undone.`)) return;
    try {
      await request(`/templates/${tt.id}`, { method: "DELETE" });
      const rows = await request("/templates");
      setTemplates(Array.isArray(rows) ? rows : []);
      if (selTemplate?.id === tt.id) setSelTemplate(null);
      onNotice({ type: "success", text: `Deleted "${tt.name}".` });
    } catch (error) { onNotice({ type: "error", text: error.message }); }
  };
  const sendTemplateToAutomation = (tt) => {
    // Navigation + preparation ONLY. No message is sent here.
    setWaHandoff({
      template: { id: tt.id, name: tt.name, body: tt.body, category: tt.category, channel: tt.channel },
      at: Date.now(),
    });
    setMTab("whatsapp");
    onNotice({ type: "success", text: `"${tt.name}" loaded in WhatsApp Automation - review and confirm before sending.` });
  };

  const sendNow = async () => {
    if (!selTemplate) return onNotice({ type: "error", text: "Select a template first." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "No recipients selected." });
    if (waBodyHtml) return onNotice({ type: "error", text: "WhatsApp cannot send HTML - pick a WhatsApp template or convert the message to plain text." });
    if (cChannel === "email" && selectedEmail === 0) return onNotice({ type: "error", text: "No selected contact has a valid email." });
    if (cChannel === "whatsapp" && selectedPhone === 0) return onNotice({ type: "error", text: "No selected contact has a valid mobile number." });
    if (cChannel === "email" && !String(composeSubject || selTemplate.subject || "").trim()) return onNotice({ type: "error", text: "Add a subject before sending email." });
    if (sendingRef.current) return onNotice({ type: "error", text: "A send is already in progress." });
    const missingCount = personalization?.recipients_with_missing || 0;
    const missingNote = missingCount
      ? `\n\nPersonalization check: ${missingCount} of ${personalization?.total || selectedRows.length} recipient(s) are missing some auto-filled values (${Object.keys(personalization?.missing_fields || {}).slice(0, 5).join(", ")}). Safe fallbacks will be used.`
      : "\n\nPersonalization check: all recipients have contact/order values.";
    const ok = window.confirm(`Send to ${selectedForChannel || selectedRows.length} recipient(s) via ${cChannel}? This cannot be undone.${missingNote}`);
    if (!ok) return;
    sendingRef.current = true;
    setSendStep("progress");
    try {
      if (cChannel === "both") await sendBoth(true);
      else await createCampaign(selectedRows, true);
    } finally { sendingRef.current = false; }
  };
  const scheduleReview = async () => {
    if (!selTemplate || !selectedRows.length) return onNotice({ type: "error", text: "Select a template and contacts first." });
    if (waBodyHtml) return onNotice({ type: "error", text: "WhatsApp cannot send HTML - pick a WhatsApp template or convert the message to plain text." });
    setSendStep("progress");
    if (cChannel === "both") await sendBoth(false); else await createCampaign(selectedRows, false);
  };
  const sumWith = (key) => stats ? (stats[key] || 0) : 0;
  const totalCompanies = stats?.total || 0;

  const curatedFor = (ch) => ch === "whatsapp" || ch === "both" ? CURATED_MESSAGES : [];
  const tplFor = (ch) => (templates || []).filter((t) => { const tc = (t.channel || "email").toLowerCase(); return ch === "both" ? (tc === "email" || tc === "whatsapp") : tc === ch; });
  const visibleTemplates = tplFor(cChannel);
  const studioChannel = cChannel === "whatsapp" ? "whatsapp" : "email";
  const studioTemplates = (templates || []).filter((tt) => {
    if ((tt.channel || "email").toLowerCase() !== studioChannel) return false;
    if (tsCategory && (tt.category || "") !== tsCategory) return false;
    const needle = tsQuery.trim().toLowerCase();
    if (!needle) return true;
    return [tt.name, tt.subject, tt.body, tt.category].some((value) => String(value || "").toLowerCase().includes(needle));
  });
  const studioCategoryCounts = (templates || []).reduce((acc, tt) => {
    if ((tt.channel || "email").toLowerCase() !== studioChannel) return acc;
    const key = tt.category || "General";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const previewById = new Map(((personalization && personalization.previews) || []).map((item) => [item.contact_id, item]));
  const previewSourceRows = selectedRows.length ? selectedRows : filterByChannel(rows, cChannel).slice(0, 1);
  const setStudioChannel = (channel) => {
    setCChannel(channel);
    setTsCategory("");
    if ((selTemplate?.channel || "email") !== channel) {
      setSelTemplate(null);
      setComposeSubject("");
      setComposeBody("");
    }
  };
  const fillMsg = (raw, row) => resolveVars(String(raw || "").replaceAll("{name}", row?.contact_name || row?.company || "there").replaceAll("{company}", row?.company || "your business").replaceAll("{email}", row?.email || "").replaceAll("{phone}", row?.phone || "").replaceAll("{video}", DIWALI_REEL), row);
  const quickWaText = (row) => {
    const src = composeBody && composeBody.trim() ? composeBody : (selTemplate && !looksHtml(selTemplate.body) ? selTemplate.body : null);
    if (!src || looksHtml(src)) return null; // never auto-convert HTML for WhatsApp
    return fillMsg(src, row) + (attachImage ? `\n\nPoster: ${attachImage}` : "") + (attachVideo ? `\n\nVideo: ${attachVideo}` : "") + (attachCatalog ? `\n\nCatalogue: ${attachCatalog}` : "");
  };
  const quickEmailText = (row) => {
    const src = composeBody && composeBody.trim() ? composeBody : (selTemplate ? selTemplate.body : "Hi from Kalika Enterprises");
    return fillMsg(src, row);
  };
  const copyText = async (value) => { try { await navigator.clipboard.writeText(value || ""); onNotice({ type: "success", text: "Copied." }); } catch { onNotice({ type: "error", text: "Copy failed." }); } };
  const bucketStatus = (list) => { const b = { Reached: 0, Pending: 0, Invalid: 0, Other: 0 }; (list||[]).forEach((r) => { const s = String(r.call_status||"").toLowerCase(); if (/answer|done|sent|reach|connect|interested|converted|positive/.test(s)) b.Reached++; else if (!s || /pending|follow|later|call|new|na|n\/a/.test(s)) b.Pending++; else if (/invalid|wrong|bounce|dnd|closed|no\b/.test(s)) b.Invalid++; else b.Other++; }); return b; };
  const statusBuckets = bucketStatus(rows);
  const topDomains = Object.entries(stats?.by_domain || {}).slice(0, 5);
  const maxDomain = Math.max(1, ...topDomains.map(([, n]) => n));
  const bar = (value, max) => <span className="mini-bar"><i style={{ width: `${Math.max(4, Math.round((value / (max || 1)) * 100))}%` }} /></span>;
  const sendBoth = async (autoSend = false) => {
    if (!selTemplate || selTemplate._curated) return onNotice({ type: "error", text: "Select a saved template for bulk send." });
    if (!selectedRows.length) return onNotice({ type: "error", text: "Select contacts." });
    const byCh = [["email", selectedRows.filter((r)=>validEmail(r.email))],["whatsapp", selectedRows.filter((r)=>validPhone(r.phone))]].filter(([,l])=>l.length);
    if (!byCh.length) return onNotice({ type: "error", text: "Selected contacts have no valid email/phone." });
    setCBusy(true);
    try {
      const details = [];
      for (const [channel, list] of byCh) details.push(await request("/campaigns", { method: "POST", body: JSON.stringify({ name: `${cName} (${channel})`, channel, strategy: cStrategy, template_id: selTemplate.id, use_ai: useAi, auto_send: !!autoSend, image_url: attachImage || "", video_url: attachVideo || "", catalog_url: attachCatalog || "", subject_override: composeSubject || null, body_override: composeBody || null, ...(channel === "email" && senderKey ? { sender_key: senderKey } : {}), filter: { limit: list.length, contact_type: contactSource, contact_ids: list.map((r)=>r.id), q: query, ...(contactSource === "contacts" ? { intent: categoryFilter, source: statusFilter } : { category: categoryFilter, call_status: statusFilter, funnel_stage: funnelStageFilter }) } }) }));
      if (details[0]) setCDetail(details[0]);
      const summary = details.map((d, i) => `${d.total} ${byCh[i][0]}`).join(" + ");
      onNotice({ type: "success", text: autoSend ? `Sending ${summary}: ${details.reduce((n, d) => n + (d.sent_count || 0), 0)} accepted so far.` : `Queued ${summary} for review.` });
      loadCampaigns(); loadOutreachAn();
    } catch (e) { onNotice({ type: "error", text: e.message }); } finally { setCBusy(false); }
  };

  const openCatalogComposer = async () => {
    setCatalogOpen(true);
    setCatalogResult(null);
    try {
      const meta = await request("/email/stretch-film-catalog");
      setCatalogMeta(meta);
      setCatalogForm((prev) => ({
        ...prev,
        subject: prev.subject || meta.default_subject,
        body: prev.body || meta.default_body,
      }));
    } catch (e) {
      setCatalogMeta({ attachment_available: false, attachment_filename: "Kalika_Enterprise_Stretch_Film_Catalog.pdf", error: e.message });
    }
  };

  const sendCatalogEmail = async (e) => {
    e.preventDefault();
    if (catalogBusy) return;
    const companyName = catalogForm.company_name.trim();
    const toEmail = normalizeEmail(catalogForm.to);
    if (!companyName) return onNotice({ type: "error", text: "Company Name is required." });
    if (!validEmail(toEmail)) return onNotice({ type: "error", text: "Please enter a valid Company Email Address." });
    setCatalogBusy(true);
    setCatalogResult(null);
    try {
      const res = await request("/email/send-catalog", {
        method: "POST",
        body: JSON.stringify({
          company_name: companyName,
          to: toEmail,
          cc: catalogForm.cc || "",
          bcc: catalogForm.bcc || "",
          subject: catalogForm.subject,
          body: catalogForm.body,
          sender_key: senderKey || "",
        }),
      });
      setCatalogResult({ ok: true, data: res });
      onNotice({ type: "success", text: `Stretch Film Catalog sent to ${res.to} (${res.attachment_name}).` });
      loadActivity();
      loadOutreachAn();
    } catch (err) {
      setCatalogResult({ ok: false, error: err.message });
      onNotice({ type: "error", text: err.message });
    } finally {
      setCatalogBusy(false);
    }
  };

  const dupSet = dupInfo ? dupIds() : null;
  const pageCount = totalFiltered != null ? Math.max(1, Math.ceil(totalFiltered / limit)) : null;
  const senderPicker = (
    <label className="sender-picker" style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--muted)" }}>
      Sending from
      {senderOptions.length ? (
        <select value={senderKey} onChange={(event) => setSenderKey(event.target.value)} aria-label="Sending email account">
          {senderOptions.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label ? `${option.label} - ${option.email_address}` : option.email_address}
              {option.configured === false ? " (not connected)" : ""}
            </option>
          ))}
        </select>
      ) : <small className="muted">No configured email sender</small>}
    </label>
  );

  return (
    <div className="content outreach-compact">
      <div className="page-heading">
        <div>
          <div className="section-kicker">OUTREACH &amp; CAMPAIGNS</div>
          <h2>Outreach workspace</h2>
          <p className="muted">Campaigns, templates, multi-channel sending (Email &amp; WhatsApp), and engagement tracking.</p>
        </div>
        <div className="button-row">
          <button className="primary-button" onClick={openCatalogComposer}><Send size={15}/> Send Product Catalog</button>
          <button className="secondary-button" onClick={() => { load(); loadActivity(); loadCampaigns(); loadOutreachAn(); }}><RefreshCw size={15}/> Refresh</button>
          {contactSource === "marketing_companies" && <button className="secondary-button" onClick={syncFromGCS} disabled={busy}><Database size={15}/> {busy ? "Syncing..." : "Sync GCS"}</button>}
        </div>
      </div>
      {catalogOpen && (
        <section
          className="panel"
          aria-label="Send Stretch Film Product Profile & Catalog"
          style={{
            marginBottom: 18,
            padding: 20,
            borderRadius: 14,
            border: "1px solid var(--border, #e2e8f0)",
            background: "var(--surface, #ffffff)",
            boxShadow: "0 8px 24px rgba(15, 23, 42, 0.06)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
              paddingBottom: 14,
              marginBottom: 16,
              borderBottom: "1px solid var(--border, #e2e8f0)",
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <span className="status-pill approved" style={{ fontSize: 11 }}>READY-MADE B2B TEMPLATE</span>
                <span className="contact-tag" style={{ fontSize: 11 }}>Stretch Film Catalog</span>
              </div>
              <h3 style={{ margin: 0, fontSize: 18 }}>Send Product Profile &amp; Catalog</h3>
              <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
                Enter the recipient company and email — greeting and PDF attachment are prepared automatically.
              </p>
            </div>
            <button type="button" className="icon-button" onClick={() => setCatalogOpen(false)} aria-label="Close"><X size={18}/></button>
          </div>

          <form onSubmit={sendCatalogEmail}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: catalogPreview ? "repeat(auto-fit, minmax(320px, 1fr))" : "1fr",
                gap: 18,
                alignItems: "start",
              }}
            >
              {/* Left: Clean Composer */}
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                    gap: 12,
                    padding: 14,
                    borderRadius: 10,
                    background: "var(--surface-alt, #f8fafc)",
                    border: "1px solid var(--border, #e2e8f0)",
                  }}
                >
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                    Company Name *
                    <input
                      required
                      placeholder="e.g. Varroc Engineering Ltd"
                      value={catalogForm.company_name}
                      onChange={(e) => setCatalogForm((p) => ({ ...p, company_name: e.target.value }))}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                    Company Email Address *
                    <input
                      required
                      type="email"
                      placeholder="e.g. procurement@company.com"
                      value={catalogForm.to}
                      onChange={(e) => setCatalogForm((p) => ({ ...p, to: e.target.value }))}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                    CC (optional)
                    <input
                      placeholder="comma-separated emails"
                      value={catalogForm.cc || ""}
                      onChange={(e) => setCatalogForm((p) => ({ ...p, cc: e.target.value }))}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                    BCC (optional)
                    <input
                      placeholder="comma-separated emails"
                      value={catalogForm.bcc || ""}
                      onChange={(e) => setCatalogForm((p) => ({ ...p, bcc: e.target.value }))}
                    />
                  </label>
                </div>

                <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                  Email Subject
                  <input
                    required
                    value={catalogForm.subject}
                    onChange={(e) => setCatalogForm((p) => ({ ...p, subject: e.target.value }))}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Email Body <small className="muted" style={{ fontWeight: 400 }}>(uses <code>{"{{company_name}}"}</code>)</small></span>
                    <button
                      type="button"
                      className="link-button"
                      style={{ fontSize: 12 }}
                      onClick={() => catalogMeta?.default_body && setCatalogForm((p) => ({ ...p, subject: catalogMeta.default_subject, body: catalogMeta.default_body }))}
                    >
                      Reset default template
                    </button>
                  </div>
                  <textarea
                    rows={10}
                    required
                    style={{ lineHeight: 1.5, fontFamily: "inherit" }}
                    value={catalogForm.body}
                    onChange={(e) => setCatalogForm((p) => ({ ...p, body: e.target.value }))}
                  />
                </label>

                {/* Attachment & Sender Card */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "var(--surface-alt, #f8fafc)",
                    border: "1px dashed var(--border, #cbd5e1)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span className="contact-tag" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                      <FileText size={14}/> {catalogMeta?.attachment_filename || "Kalika_Enterprise_Stretch_Film_Catalog.pdf"}
                    </span>
                    {catalogMeta?.attachment_available ? (
                      <span className="status-pill approved">GCS PDF Ready · {Math.max(1, Math.round((catalogMeta.size_bytes || 0) / 1024))} KB</span>
                    ) : (
                      <span className="status-pill rejected">{catalogMeta?.error || "Checking GCS PDF..."}</span>
                    )}
                  </div>
                  {senderPicker}
                </div>
              </div>

              {/* Right: Live Email Client Preview */}
              {catalogPreview && (
                <div
                  style={{
                    borderRadius: 12,
                    border: "1px solid var(--border, #e2e8f0)",
                    background: "#ffffff",
                    overflow: "hidden",
                    boxShadow: "0 4px 14px rgba(15, 23, 42, 0.05)",
                  }}
                >
                  <div style={{ padding: "12px 16px", background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                    <div className="section-kicker" style={{ marginBottom: 6 }}>LIVE EMAIL PREVIEW</div>
                    <div style={{ fontSize: 13, display: "grid", gap: 3 }}>
                      <div><span className="muted">To:</span> <b>{catalogForm.to || "recipient@company.com"}</b></div>
                      <div><span className="muted">Subject:</span> <b>{catalogForm.subject}</b></div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                        <span className="muted">Attachment:</span>
                        <span className="contact-tag" style={{ fontSize: 11 }}><FileText size={11}/> {catalogMeta?.attachment_filename || "Kalika_Enterprise_Stretch_Film_Catalog.pdf"}</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ padding: 16, fontSize: 13.5, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "#1e293b" }}>
                    {String(catalogForm.body || "").replaceAll("{{company_name}}", catalogForm.company_name.trim() || "{{company_name}}")}
                  </div>
                </div>
              )}
            </div>

            {catalogResult && (
              <div className={`so-notice ${catalogResult.ok ? "success" : "error"}`} style={{ marginTop: 14 }}>
                {catalogResult.ok
                  ? `Email sent to ${catalogResult.data.to} with ${catalogResult.data.attachment_name} (Message-ID: ${catalogResult.data.message_id}).`
                  : `Send failed: ${catalogResult.error}`}
              </div>
            )}

            <div
              className="button-row"
              style={{
                marginTop: 16,
                paddingTop: 14,
                borderTop: "1px solid var(--border, #e2e8f0)",
                justifyContent: "space-between",
              }}
            >
              <button type="button" className="secondary-button" onClick={() => setCatalogPreview((v) => !v)}>
                <Eye size={14}/> {catalogPreview ? "Hide Preview" : "Preview Email"}
              </button>
              <button type="submit" className="primary-button" disabled={catalogBusy}>
                <Send size={14}/> {catalogBusy ? "Sending..." : "Send Email"}
              </button>
            </div>
          </form>
        </section>
      )}
      <div className="outreach-tabs" role="tablist" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {[["dashboard","Dashboard",Activity],["send","Campaigns & Send",Send],["whatsapp","WhatsApp Automation",MessageCircle],["insights","Insights & Stats",TrendingUp]].map(([id,label,Icon])=>(
            <button key={id} role="tab" aria-selected={mTab===id} className={`secondary-button ${mTab===id?"primary-button":""}`} onClick={()=>setMTab(id)}><Icon size={14}/> {label}</button>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {[["forms","Forms"],["library","Videos & ERP"],["signals","Signals"],["events","Events"]].map(([id,label])=>(
            <button key={id} role="tab" aria-selected={mTab===id} className={`secondary-button compact ${mTab===id?"primary-button":""}`} onClick={()=>setMTab(id)}>{label}</button>
          ))}
        </div>
      </div>
      {mTab==="insights" && outreachAn && (() => { const oa=outreachAn; const t=oa.totals||{}; const maxDay=Math.max(1,...(oa.daily||[]).map(d=>Math.max(d.email_sent||0,d.whatsapp_sent||0,d.failed||0,1))); const mxC=Math.max(1,...(oa.by_campaign||[]).map(c=>Math.max(c.sent||0,1))); const mxG=Math.max(1,...(oa.by_group||[]).map(g=>Math.max((g.sent||0)+(g.failed||0),1))); const bar=(v,mx,c)=> <span className="mini-bar"><i style={{width:`${Math.max(3,Math.round(((v||0)/(mx||1))*100))}%`,background:c||undefined}} /></span>; return (
      <section className="panel studio-panel"><div className="panel-heading"><div><div className="section-kicker">OUTREACH ANALYTICS (REAL)</div><h3>Progress dashboard</h3></div><div className="button-row"><span className="muted">{oa.note}</span><button className="secondary-button" onClick={loadOutreachAn}><RefreshCw size={14}/> Refresh</button></div></div>
        <div className="marketing-stat-grid">
          <div className="marketing-stat"><small>Emails sent</small><b>{t.email_sent||0}</b></div>
          <div className="marketing-stat"><small>WhatsApp sent</small><b>{t.whatsapp_sent||0}</b></div>
          <div className="marketing-stat"><small>Accepted</small><b>{t.sent||0}</b></div>
          <div className="marketing-stat"><small>Opened</small><b>{t.opened||0}</b></div>
          <div className="marketing-stat"><small>Pending</small><b>{t.pending||0}</b></div>
          <div className="marketing-stat"><small>Failed</small><b>{t.failed||0}</b></div>
          <div className="marketing-stat"><small>Campaigns</small><b>{t.campaigns||0}</b></div>
        </div>
        <div className="mini-charts">
          <div><b>Daily activity (last {oa.days||14} days)</b>{(oa.daily||[]).length ? (oa.daily||[]).map(d=>(
            <div key={d.day} className="mini-chart-row"><span>{d.day.slice(5)}</span>{bar(d.email_sent,maxDay,'#3b82f6')}<small>E {d.email_sent||0}</small>{bar(d.whatsapp_sent,maxDay,'#22c55e')}<small>W {d.whatsapp_sent||0}</small>{bar(d.failed,maxDay,'#ef4444')}<small>F {d.failed||0}</small></div>
          )) : <small className="muted">No campaign activity yet.</small>}</div>
          <div><b>Campaign-wise</b>{(oa.by_campaign||[]).length ? (oa.by_campaign||[]).map(c=>(
            <div key={c.id} className="mini-chart-row"><span title={c.name}>{(c.channel||"e")[0].toUpperCase()} {String(c.name).slice(0,14)}</span>{bar(c.sent,mxC,'#22c55e')}<small>{c.sent}/{c.total} ok</small>{bar(c.failed,mxC,'#ef4444')}<small>{c.failed} fail</small></div>
          )) : <small className="muted">No campaigns.</small>}</div>
        </div>
        {(oa.by_group||[]).length > 0 && <div className="mini-charts" style={{marginTop:8}}><div><b>Contact group-wise progress</b>{(oa.by_group||[]).map(g=>(
          <div key={g.group} className="mini-chart-row"><span title={g.group}>{String(g.group).slice(0,18)}</span>{bar(g.sent,mxG,'#22c55e')}<small>{g.sent} sent</small>{bar(g.failed,mxG,'#ef4444')}<small>{g.failed} fail</small></div>
        ))}</div><div /></div>}
      </section>); })()}
      {mTab==="dashboard" && <OutreachDashboard goSend={() => setMTab("send")} />}
      {mTab==="whatsapp" && <OutreachWhatsApp onNotice={onNotice} handoff={waHandoff} />}
      {mTab==="insights" && <><section className="panel studio-panel"><div className="panel-heading"><div><div className="section-kicker">MARKETING HIGH-LEVEL</div><h3>Exact details for sending</h3></div><span className="muted">{fmtNum(totalCompanies)} companies - {fmtNum(sumWith("with_email"))} with email - {fmtNum(sumWith("with_phone"))} with phone</span></div>
        <div className="marketing-stat-grid">{stats ? [["Companies",stats.total,null],["Name + email",sumWith("with_email"),totalCompanies?Math.round(sumWith("with_email")/totalCompanies*100):0],["Phone",sumWith("with_phone"),totalCompanies?Math.round(sumWith("with_phone")/totalCompanies*100):0],["Templates",templates.length,null],["Follow-ups due",sumWith("follow_up_due"),null],["With requirements",sumWith("with_requirements"),totalCompanies?Math.round(sumWith("with_requirements")/totalCompanies*100):0]].map(([label,value,pct])=>(<div className="marketing-stat" key={label}><small>{label}</small><b>{fmtNum(value)}</b>{pct != null && <span>{pct}%</span>}</div>)) : <div className="marketing-stat"><small>Templates</small><b>{templates.length}</b></div>}</div>
        <div className="mini-charts"><div><b>Top domains</b>{topDomains.length?topDomains.map(([label,count])=>(<div key={label} className="mini-chart-row"><span>{label}</span>{bar(count,maxDomain)}<strong>{fmtNum(count)}</strong></div>)):<small className="muted">No domains.</small>}</div><div><b>Call status</b>{Object.entries(statusBuckets).map(([label,count])=>(<div key={label} className="mini-chart-row"><span>{label}</span>{bar(count,Math.max(1,...Object.values(statusBuckets)))}<strong>{fmtNum(count)}</strong></div>))}</div></div>
        <details className="marketing-breakdown"><summary>Domains / call status / categories</summary><div className="marketing-breakdown-grid"><div><b>Domains</b>{Object.entries(stats?.by_domain||{}).slice(0,12).map(([l,c])=><span key={l}>{l}<strong>{c}</strong></span>)}</div><div><b>Call status</b>{Object.entries(stats?.by_call_status||{}).map(([l,c])=><span key={l}>{l}<strong>{c}</strong></span>)}</div><div><b>Categories</b>{Object.entries(stats?.by_category||{}).slice(0,12).map(([l,c])=><span key={l}>{l}<strong>{c}</strong></span>)}</div></div></details></section>
      <section className="panel studio-panel"><div className="panel-heading"><div><div className="section-kicker">GOOGLE ANALYTICS SYNC</div><h3>Insights &amp; stats (city/country &amp; more)</h3></div><div className="button-row"><button className="secondary-button" onClick={loadGa} title="Reload cached insights"><RefreshCw size={14}/> Reload</button><button className="primary-button" onClick={()=>gaSync(false)} disabled={gaBusy}><Database size={14}/> {gaBusy?"Processing...":"GA Sync"}</button><button className="icon-button" title="Force reprocess all exports" onClick={()=>gaSync(true)} disabled={gaBusy}><RefreshCw size={14}/></button></div></div>
        {ga ? (<>
          <p className="muted">{ga.status === "no_new_files" ? (ga.message||"No new file detected.") : ga.data_available ? `${(ga.files||[]).length} file(s) - ${(ga.rows||0).toLocaleString()} rows - processed ${String(ga.synced_at||"").slice(0,10)}${ga.from_cache?" (cached)":""}` : (ga.message||"No analytics export processed yet - press GA Sync.")}</p>
          {(ga.range?.from) && <div className="outreach-chip-row"><span className="outreach-chip">Period: {ga.range.from} to {ga.range.to}</span>{ga.metric && <span className="outreach-chip">Weight: {ga.metric}</span>}</div>}
          <div className="marketing-stat-grid">{Object.entries(ga.stats||{}).slice(0,8).map(([k,v])=><div className="marketing-stat" key={k}><small>{k}</small><b>{typeof v === "number" ? v.toLocaleString() : String(v)}</b></div>)}</div>
          {Object.keys(ga.groups||{}).length ? <div className="mini-charts">{Object.entries(ga.groups).slice(0,6).map(([g,items]) => { const max = items?.[0]?.value || 1; return (<div key={g}><b>{g}</b>{items.slice(0,6).map((x) => (<div key={x.label} className="mini-chart-row"><span title={x.label}>{String(x.label).slice(0,18)}</span>{bar(x.value,max)}<strong>{x.value.toLocaleString()}<em className="muted"> {x.share}%</em></strong></div>))}</div>); })}</div> : (ga.data_available ? <small className="muted">No city/country dimensions in this export.</small> : null)}
          {(ga.insights||[]).length ? <details open className="marketing-breakdown"><summary>Auto insights</summary><div className="marketing-breakdown-grid"><div>{(ga.insights||[]).slice(0,12).map((x,i)=><span key={i}>{x}</span>)}</div></div></details> : null}
          {ga.warnings?.length ? <small className="muted">Warnings: {ga.warnings.slice(0,3).join("; ")}</small> : null}
          {Array.isArray(ga.sample)&&ga.sample[0] && <details className="marketing-breakdown"><summary>Sample fields ({(ga.files||[]).length} file{(ga.files||[]).length===1?"":"s"})</summary><div className="marketing-breakdown-grid"><div>{Object.keys(ga.sample[0]).slice(0,16).map((k)=><span key={k}>{k}</span>)}</div></div></details>}
        </>) : <p className="muted">Loading analytics...</p>}
      </section></>}
      {mTab==="library" && <MarketingLibrary onNotice={onNotice} orders={mOrders} videos={mVideos.length?mVideos:CHANNEL_VIDEOS} />}
      {mTab==="signals" && <MarketingSignals onNotice={onNotice} />}
      {mTab==="events" && <MarketingEvents onNotice={onNotice} />}
      {mTab==="forms" && <section className="panel" aria-label="Customer feedback forms">
        <div className="panel-heading"><div><div className="section-kicker">CUSTOMER FORMS</div><h2>Feedback and product reviews</h2><p className="muted">Edit the public links used in outreach templates and review submissions captured from customers.</p></div><button className="secondary-button" onClick={()=>{ loadFormLinks(); loadFormSubmissions(); }}><RefreshCw size={14}/> Refresh</button></div>
        <div className="form-link-grid">
          <label>Feedback form URL<input value={formLinksEdit.feedback_url} onChange={(e)=>setFormLinksEdit({...formLinksEdit, feedback_url:e.target.value})} aria-label="Feedback form URL" /></label>
          <label>Product review URL<input value={formLinksEdit.review_url} onChange={(e)=>setFormLinksEdit({...formLinksEdit, review_url:e.target.value})} aria-label="Product review URL" /></label>
          <label>Meeting / enquiry URL<input value={formLinksEdit.meeting_url} onChange={(e)=>setFormLinksEdit({...formLinksEdit, meeting_url:e.target.value})} aria-label="Meeting URL" /></label>
        </div>
        <div className="outreach-chip-row"><span className="contact-tag">Source: {formLinks?.source||"loading"}</span><span className="muted">Contact details are appended to http(s) links during personalization.</span></div>
        <div className="button-row" style={{margin:"10px 0"}}>
          <button className="primary-button" onClick={saveFormLinks} disabled={formsBusy}>{formsBusy?"Saving...":"Save links"}</button>
          <button className="secondary-button" onClick={()=>openFormLink(formLinksEdit.feedback_url)}><ExternalLink size={13}/> Open feedback form</button>
          <button className="secondary-button" onClick={()=>openFormLink(formLinksEdit.review_url)}><ExternalLink size={13}/> Open review form</button>
        </div>
        <details open className="marketing-breakdown"><summary>Submissions ({formSubmissions.length})</summary>
          <div className="form-submission-list">{formSubmissions.map((item)=>(<div className="form-submission" key={item.id}><div className="outreach-chip-row"><span className="contact-tag">{item.category==="product_review"?"Review":"Feedback"}</span><span className="contact-tag">Rating {item.rating}</span><small className="muted">{String(item.created_at||"").slice(0,16).replace("T"," ")}</small></div><p>{item.message||"-"}</p></div>))}{!formSubmissions.length && <p className="muted">No customer form submissions yet.</p>}</div>
        </details>
      </section>}
      {mTab==="send" && <div className="outreach-flow">
      <nav className="workflow-stepper" aria-label="Outreach workflow">
        {OUTREACH_STEPS.map(([key, label], index) => {
          const current = OUTREACH_STEPS.findIndex(([item]) => item === sendStep);
          return (<button type="button" key={key} className={`workflow-step ${sendStep===key?"active":""} ${index < current?"done":""}`} onClick={() => key === "insights" ? setMTab("insights") : goToStep(key)} aria-current={sendStep===key?"step":undefined}>
            <span className="workflow-step-num">{index + 1}</span><span>{label}</span>
          </button>);
        })}
      </nav>
      {sendStep === "contacts" && <section className="panel" aria-label="Select contacts">
        <div className="panel-heading">
          <div><div className="section-kicker">STEP 1: SYNC &amp; SELECT CONTACTS</div><h2>Outreach recipients</h2>
            <p className="muted">Total {fmtNum(totalCompanies)} - Matching {totalFiltered != null ? fmtNum(totalFiltered) : "-"} - Showing {rows.length} - <b>{selectedRows.length} selected</b></p></div>
          <div className="button-row">
            {contactSource === "marketing_companies" && <button className="secondary-button" onClick={syncAllSources} disabled={busy}><Database size={15}/> {busy?"Syncing...":"Sync all from GCS"}</button>}
            <button className="secondary-button" onClick={() => { load(); loadSources(); }}><RefreshCw size={15}/> Refresh</button>
          </div>
        </div>
        <div className="channel-filter-row" role="group" aria-label="Contact source">
          <button className={`channel-filter-chip ${contactSource==="contacts"?"active":""}`} onClick={()=>switchContactSource("contacts")} aria-pressed={contactSource==="contacts"}><Users size={13}/> Saved contacts ({fmtNum(savedTotal)})</button>
          <button className={`channel-filter-chip ${contactSource==="marketing_companies"?"active":""}`} onClick={()=>switchContactSource("marketing_companies")} aria-pressed={contactSource==="marketing_companies"}><Database size={13}/> Marketing contacts</button>
          <button className={`channel-filter-chip ${contactSource==="unified"?"active":""}`} onClick={()=>switchContactSource("unified")} aria-pressed={contactSource==="unified"}><Link2 size={13}/> Unified Contacts</button>
          {contactSource === "unified" && (
            <select value={unifiedView} onChange={(e) => { setUnifiedView(e.target.value); setPage(1); }} aria-label="Unified contact view">
              <option value="all">All Unified Contacts</option>
              <option value="marketing">Marketing Contacts</option>
              <option value="erp">ERP Customers</option>
              <option value="tally">Tally Customers</option>
              <option value="active_customers">Active Customers</option>
              <option value="directory">Directory Contacts</option>
              <option value="whatsapp">WhatsApp Contacts</option>
            </select>
          )}
        </div>
        {dupWarning && (
          <div className="so-notice error" style={{ margin: "10px 0" }}>
            <div><b>Duplicate contact detected</b> — existing record(s) matched on {dupWarning.matches[0]?.matched_on?.join(", ")}:</div>
            {dupWarning.matches.map((m) => (
              <div key={`${m.source_table}-${m.id}`} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                <span>[{m.source_table} #{m.id}] <b>{m.company || m.contact_name}</b> · {m.phone || "no phone"} · {m.email || "no email"}</span>
                {(m.source_table === "marketing_companies" || m.source_table === "contacts") && (
                  <button type="button" className="secondary-button compact" onClick={() => linkOrUpdateDuplicate(m)} disabled={busy}>Update existing</button>
                )}
              </div>
            ))}
            <button type="button" className="link-button" onClick={() => setDupWarning(null)} style={{ marginTop: 6 }}>Dismiss</button>
          </div>
        )}
        {contactSource === "contacts" ? (
          <p className="muted" style={{margin:"8px 0"}}>Showing saved CRM directory contacts. Templates, personalization, and sending use this source.</p>
        ) : contactSource === "marketing_companies" && (
          <details className="marketing-breakdown" style={{ margin: "8px 0" }}>
            <summary>GCS Source Workbooks ({sources.length}) — click to sync individual files</summary>
            <div className="source-tiles" aria-label="Contact source files" style={{ marginTop: 8 }}>
              {sources.map((f)=>(<div className={`source-tile ${f.processed?"done":""}`} key={f.file} title={f.path||f.file}>
                <b>{f.short}</b><small>{f.size_mb?`${f.size_mb} MB - `:""}{f.updated||"local sync"}</small>
                <span className="contact-tag">{f.processed?`${f.rows_in_db} rows in DB`:"not synced"}</span>
                {f.in_gcs && <button className="secondary-button" disabled={busy} onClick={()=>syncOne(f.path)}><Database size={12}/> Sync</button>}
              </div>))}
              {!sources.length && <small className="muted">No files in sales-contacts/ yet.</small>}
            </div>
          </details>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 }}>
          <div className="search-field" style={{ flex: "1 1 240px", margin: 0 }}><Search size={16}/><input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Search company, person, email or phone" aria-label="Search contacts" /></div>
          <div className="channel-filter-row" role="group" aria-label="Filter contacts by channel" style={{ margin: 0 }}>
            <button className={`channel-filter-chip ${channelFilter==="all"?"active":""}`} onClick={()=>setChannelFilter("all")} aria-pressed={channelFilter==="all"}>All</button>
            <button className={`channel-filter-chip ${channelFilter==="email"?"active":""}`} onClick={()=>setChannelFilter("email")} aria-pressed={channelFilter==="email"}><Mail size={13}/> Email</button>
            <button className={`channel-filter-chip ${channelFilter==="whatsapp"?"active":""}`} onClick={()=>setChannelFilter("whatsapp")} aria-pressed={channelFilter==="whatsapp"}><MessageCircle size={13}/> WhatsApp</button>
            <button className={`channel-filter-chip ${channelFilter==="phone"?"active":""}`} onClick={()=>setChannelFilter("phone")} aria-pressed={channelFilter==="phone"}><PhoneCall size={13}/> Phone</button>
          </div>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort contacts">
            <option value="company">Sort: Company</option>
            <option value="contact">Sort: Contact</option>
            <option value="category">Sort: Category</option>
            <option value="follow_up">Sort: Follow-up</option>
            <option value="updated">Sort: Recent</option>
          </select>
          <button className="secondary-button compact" onClick={()=>setFiltersOpen((v)=>!v)} aria-expanded={filtersOpen} aria-controls="outreach-filters">{filtersOpen?"Hide filters":"Filters"}</button>
        </div>
        {filtersOpen && <div id="outreach-filters" className="filter-row">
          <label>Category<select value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)} aria-label="Filter by category"><option value="">All categories</option>{categories.map((i)=><option key={i} value={i}>{i}</option>)}</select></label>
          <label>Status<select value={statusFilter} onChange={(e)=>setStatusFilter(e.target.value)} aria-label="Filter by status"><option value="">All statuses</option>{statuses.map((i)=><option key={i} value={i}>{i}</option>)}</select></label>
          {contactSource === "marketing_companies" && <>
          <label>Funnel stage<select value={funnelStageFilter} onChange={(e)=>setFunnelStageFilter(e.target.value)} aria-label="Funnel stage"><option value="">All stages</option><option value="awareness">Awareness</option><option value="interest">Interest</option><option value="decision">Decision</option><option value="action">Action / purchase</option></select></label>
          <label>Progress<select value={salesProgressFilter} onChange={(e)=>setSalesProgressFilter(e.target.value)} aria-label="Sales progress">
            <option value="">Any progress</option>
            {salesProgressOptions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            <optgroup label="Legacy aliases">
              {["contacted","interested","quoted","negotiating"].map((p)=><option key={p} value={p}>{p}</option>)}
            </optgroup>
          </select></label>
          </>}
          <label>Show<select value={limit} onChange={(e)=>setLimit(Number(e.target.value))} aria-label="Rows shown">{[25,50,100,250].map((n)=><option key={n} value={n}>{n}</option>)}</select></label>
          <label className="switch"><input type="checkbox" checked={emailOnly} onChange={(e)=>{setEmailOnly(e.target.checked); if (e.target.checked) setPhoneOnly(false);}} /> Only with email</label>
          <label className="switch"><input type="checkbox" checked={phoneOnly} onChange={(e)=>{setPhoneOnly(e.target.checked); if (e.target.checked) setEmailOnly(false);}} /> Only with mobile (WhatsApp)</label>
          {contactSource === "marketing_companies" && <label className="switch"><input type="checkbox" checked={dueFollowupsOnly} onChange={(e)=>setDueFollowupsOnly(e.target.checked)} /> Follow-up due</label>}
          <label className="switch"><input type="checkbox" checked={requirementsOnly} onChange={(e)=>setRequirementsOnly(e.target.checked)} /> Has requirements</label>
          <label className="switch"><input type="checkbox" checked={missingEmailOnly} onChange={(e)=>setMissingEmailOnly(e.target.checked)} /> Missing email (needs detail)</label>
          <label className="switch"><input type="checkbox" checked={missingPhoneOnly} onChange={(e)=>setMissingPhoneOnly(e.target.checked)} /> Missing mobile (needs detail)</label>
        </div>}

        {/* saved segments + category groups (collapsible to reduce clutter) */}
        <details className="marketing-breakdown" style={{ margin: "8px 0" }}>
          <summary>Segments, Groups &amp; Deduplication {categoryFilter ? `(Group: ${categoryFilter})` : ""}</summary>
          <div className="segment-bar" style={{ marginTop: 8 }}>
            {contactSource === "marketing_companies" && <>
            <select value="" onChange={(e)=>{const s=segments.find((x)=>x.name===e.target.value); if (s) applySegment(s);}} aria-label="Saved segment" disabled={!segments.length}>
              <option value="">{segments.length ? "Apply saved segment" : "No saved segments"}</option>
              {segments.map((s)=>(<option key={s.name} value={s.name}>{s.name}</option>))}
            </select>
            <button className="secondary-button compact" onClick={saveSegment}><Save size={13}/> Save filters</button>
            {segments.length>0 && <button className="icon-button" title="Delete last segment" onClick={()=>deleteSegment(segments[segments.length-1].name)}><Trash2 size={13}/></button>}
            <button className="secondary-button compact" onClick={checkDuplicates} disabled={dupBusy}><Copy size={13}/> {dupBusy?"Checking...":"Check duplicates"}</button>
            {dupInfo && <span className="contact-tag">{dupInfo.total_duplicate_rows} duplicate rows found</span>}
            </>}
          </div>
          {!!categories.length && <div className="group-chips" role="group" aria-label="Contact groups" style={{ marginTop: 8 }}>
            <button className={`contact-tag group-chip ${!categoryFilter?"tick-selected":""}`} onClick={()=>setCategoryFilter("")}>All groups</button>
            {categories.slice(0,14).map((c)=>(<span key={c} className="group-chip-wrap"><button className={`contact-tag group-chip ${categoryFilter===c?"tick-selected":""}`} onClick={()=>setCategoryFilter(categoryFilter===c?"":c)}>{c}</button><button className="icon-button" title={`Select all in ${c}`} onClick={()=>selectGroup(c)}><Check size={12}/></button></span>))}
          </div>}
        </details>

        <div className="select-toolbar" role="group" aria-label="Selection controls">
          <span className="selection-count" aria-live="polite"><Check size={14}/> Selected: {selectedRows.length}</span>
          <button className="secondary-button compact" onClick={()=>toggleSelectAll(true)} disabled={!rows.length}><Check size={13}/> Select page</button>
          <button className="secondary-button compact" onClick={selectMatching} disabled={!totalFiltered}><Check size={13}/> Select matching ({totalFiltered != null ? fmtNum(totalFiltered) : 0})</button>
          <button className="secondary-button compact" onClick={clearSelection} disabled={!selectedRows.length}>Clear</button>
          {contactSource === "marketing_companies" && <button className="secondary-button compact" onClick={()=>setNewCompany({ company:"", contact_name:"", phone:"", email:"", category:"", segment:"", requirements:"", next_action:"", follow_up_date:"" })}><Plus size={13}/> Add company</button>}
          <button className="secondary-button compact" onClick={exportSelectedCsv} disabled={!selectedRows.length}><FileDown size={13}/> CSV</button>
          {contactSource === "marketing_companies" && <>
          <button className="secondary-button compact" onClick={()=>{ const removed=[...selectedIds].filter((id)=>dupSet&&dupSet.has(id)); if (removed.length) { setSelectedIds((prev)=>{const n=new Set(prev); removed.forEach((id)=>n.delete(id)); return n;}); removed.forEach((id)=>selCache.current.delete(id)); } onNotice({ type: "success", text: removed.length ? `Removed ${removed.length} duplicate(s) from selection (kept first record).` : "No duplicates in selection - run Check duplicates first." }); }} disabled={!selectedRows.length || !dupSet}>Remove dupes</button>
          <button className="secondary-button compact" onClick={normalizeEmails} disabled={busy}><RefreshCw size={13}/> Normalize emails</button>
          </>}
          {multiSelect && <span className="contact-tag">Multi-select</span>}
          <button className="primary-button" onClick={continueToConfig} disabled={!selectedRows.length} style={{marginLeft:"auto"}}>Continue ({selectedRows.length})</button>
        </div>

        {selectedRows.length>0 && <div className="selected-names" aria-label="Selected contacts" aria-live="polite">
          {selectedRows.slice(0,40).map((r)=>(<span className="contact-tag" key={r.id}>{r.contact_name||r.company}{r.email&&!validEmail(r.email)?" (bad email)":r.phone&&!validPhone(r.phone)?" (bad mobile)":""}<button className="icon-button" style={{padding:"0 4px",marginLeft:4}} onClick={()=>toggleSelect(r.id)} aria-label={`Remove ${r.contact_name||r.company}`}>x</button></span>))}
          {selectedRows.length>40 && <small className="muted">+{selectedRows.length-40} more</small>}
        </div>}

        {/* Desktop: table */}
        <div className="contact-table" role="region" aria-label="Contact list (table)" tabIndex={0}>
          <table><thead><tr>
            <th aria-label="Select all visible"><input type="checkbox" checked={allVisibleSelected} onChange={(e)=>toggleSelectAll(e.target.checked)} /></th>
            <th>Contact</th><th>Company</th><th>Designation</th><th>Email</th><th>Mobile</th><th>Group / Status</th><th>Channels</th><th>Actions</th>
          </tr></thead><tbody>
            {visibleRows.map((row)=>{ const act=contactSource==="marketing_companies"?activity[row.id]:null; const waText=quickWaText(row); const emText=quickEmailText(row); const dups=contactSource==="marketing_companies"?dupSet:null; return (
              <React.Fragment key={row.id}>
              <tr className={`${selectedIds.has(row.id)?"tick-selected":""} ${expandRow===row.id?"row-open":""}`}>
                <td><input type="checkbox" checked={selectedIds.has(row.id)} onChange={()=>toggleSelect(row.id,row)} aria-label={`Select ${row.company}`} /></td>
                <td><b>{row.contact_name||"Not Available"}</b><br/><button className="link-button" onClick={()=>setExpandRow(expandRow===row.id?null:row.id)}>{expandRow===row.id?"Hide":"Details"}</button>{dups&&dups.has(row.id)&&<span className="contact-tag dup-tag">dupe</span>}</td>
                <td><small>{row.company}</small></td>
                <td><small>{row.designation||row.purchase_contact_role||"-"}</small></td>
                <td><small>{row.email||"Not Available"}</small></td>
                <td><small>{row.phone||"Not Available"}</small></td>
                <td><small>{row.category||"-"} / {row.call_status||"pending"}</small>{row.raw_call_status && row.raw_call_status.toLowerCase() !== (row.call_status || "").toLowerCase() && <><br/><span className="contact-tag" title="Original Excel status">Excel: {row.raw_call_status}</span></>}{(row.linked_sources || []).length > 0 && <><br/>{row.linked_sources.map((s) => <span key={s} className="contact-tag" style={{ marginRight: 3 }}>{s}</span>)}</>}<br/>{act && <span className="activity-badges"><span className="contact-tag">Sent {act.sent}</span><span className="contact-tag">Viewed {act.opened||0}</span></span>}</td>
                <td><span className="channel-flags"><span className={`ch-flag ${row.email&&validEmail(row.email)?"ok":""}`} title="Valid email" aria-label="Valid email"><Mail size={11}/></span><span className={`ch-flag ${row.phone&&validPhone(row.phone)?"ok":""}`} title="WhatsApp-ready mobile" aria-label="WhatsApp-ready mobile"><MessageCircle size={11}/></span></span></td>
                <td><div className="reach-actions">
                  {row.phone && validPhone(row.phone) && waText ? <a className="secondary-button" href={whatsappHref(waText,row.phone)} target="_blank" rel="noreferrer">Msg</a> : row.phone && validPhone(row.phone) ? <button className="secondary-button" onClick={()=>{ setCChannel("whatsapp"); setShowTplPicker(true); }} title="Selected template is HTML - choose/create a WhatsApp text">WA text?</button> : row.phone ? <span className="contact-tag" title="Invalid mobile number">Bad mobile</span> : null} {waText && <button type="button" className="secondary-button" onClick={()=>copyText(waText)} title="Copy personalized WhatsApp message"><Copy size={12}/> Copy</button>}
                  {row.email && validEmail(row.email) ? <a className="secondary-button" href={`mailto:${row.email}?subject=${encodeURIComponent(resolveVars(selTemplate?.subject||"Kalika Enterprises", row))}&body=${encodeURIComponent(looksHtml(emText) ? htmlToText(emText) : emText)}`}>Mail</a> : row.email ? <span className="contact-tag" title="Invalid email address">Bad email</span> : null}
                  {row.phone && validPhone(row.phone) && <a className="secondary-button" href={`tel:${row.phone}`} title="Call mobile"><PhoneCall size={12}/> Call</a>}
                </div></td>
              </tr>
              {expandRow===row.id && <tr className="row-detail"><td colSpan={9}>
                {rowEdit?.id===row.id ? (
                  <div className="row-edit-grid">
                    <label>Company<input value={rowEdit.company} onChange={(e)=>setRowEdit({...rowEdit, company:e.target.value})} /></label>
                    <label>Contact name<input value={rowEdit.contact_name} onChange={(e)=>setRowEdit({...rowEdit, contact_name:e.target.value})} /></label>
                    {contactSource === "marketing_companies" ? <label>Email<input value={rowEdit.email} onChange={(e)=>setRowEdit({...rowEdit, email:e.target.value})} /></label> : <label>Email<input value={rowEdit.email} disabled title="Edit the email address in the Contacts tab" /></label>}
                    <label>Mobile<input value={rowEdit.phone} onChange={(e)=>setRowEdit({...rowEdit, phone:e.target.value})} /></label>
                    <label>Group/Category<input value={rowEdit.category} onChange={(e)=>setRowEdit({...rowEdit, category:e.target.value})} /></label>
                    {contactSource === "marketing_companies" && <>
                    <label>Segment<input value={rowEdit.segment} onChange={(e)=>setRowEdit({...rowEdit, segment:e.target.value})} /></label>
                    <label>Call status<select value={rowEdit.call_status} onChange={(e)=>setRowEdit({...rowEdit, call_status:e.target.value})}><option value="">(none)</option>{["not answered","invalid number","busy","switched off","not interested","call later","no requirement","details sent","reached","quotation sent","pending"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Follow-up (YYYY-MM-DD)<input type="date" value={rowEdit.follow_up_date} onChange={(e)=>setRowEdit({...rowEdit, follow_up_date:e.target.value})} /></label>
                    <label>Next action<input value={rowEdit.next_action} onChange={(e)=>setRowEdit({...rowEdit, next_action:e.target.value})} /></label>
                    <label>Funnel stage<select value={rowEdit.funnel_stage} onChange={(e)=>setRowEdit({...rowEdit, funnel_stage:e.target.value})}><option value="">(keep)</option>{["awareness","interest","decision","action"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Sales progress<select value={rowEdit.sales_progress} onChange={(e)=>setRowEdit({...rowEdit, sales_progress:e.target.value})}><option value="">(keep)</option>{["new","video_sent","catalog_sent","requirements_requested","rate_requested","quote_sent","material_sent","won","lost"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Deal status<select value={rowEdit.deal_status} onChange={(e)=>setRowEdit({...rowEdit, deal_status:e.target.value})}><option value="">(keep)</option>{["open","won","lost"].map((o)=><option key={o} value={o}>{o}</option>)}</select></label>
                    <label>Deal value<input type="number" min="0" value={rowEdit.deal_value} onChange={(e)=>setRowEdit({...rowEdit, deal_value:e.target.value})} /></label>
                    <label>Closing date<input type="date" value={rowEdit.closing_date} onChange={(e)=>setRowEdit({...rowEdit, closing_date:e.target.value})} /></label>
                    <label>Region<input value={rowEdit.region} onChange={(e)=>setRowEdit({...rowEdit, region:e.target.value})} /></label>
                    <label>Address<input value={rowEdit.address} onChange={(e)=>setRowEdit({...rowEdit, address:e.target.value})} /></label>
                    <label>Details sent<input value={rowEdit.details_sent} onChange={(e)=>setRowEdit({...rowEdit, details_sent:e.target.value})} /></label>
                    <label>WhatsApp status<input value={rowEdit.whatsapp_status} onChange={(e)=>setRowEdit({...rowEdit, whatsapp_status:e.target.value})} /></label>
                    <label>Quotation status<input value={rowEdit.quotation_status} onChange={(e)=>setRowEdit({...rowEdit, quotation_status:e.target.value})} /></label>
                    {rowEdit.raw_call_status && <label>Original Excel status<input value={rowEdit.raw_call_status} disabled title="Preserved original workbook status" /></label>}
                    <label className="wide">Deal remarks<input value={rowEdit.deal_remarks} onChange={(e)=>setRowEdit({...rowEdit, deal_remarks:e.target.value})} /></label>
                    </>}
                    <label className="wide">Requirements<textarea rows={2} value={rowEdit.requirements} onChange={(e)=>setRowEdit({...rowEdit, requirements:e.target.value})} /></label>
                    <div className="button-row"><button className="primary-button" onClick={saveRowEdit} disabled={busy}>{busy?"Saving...":"Save details"}</button><button className="secondary-button" onClick={()=>setRowEdit(null)}>Cancel</button></div>
                  </div>
                ) : (
                  <div className="row-detail-grid">
                    <span><b>Requirements:</b> {row.requirements||"-"}</span>
                    <span><b>Next action:</b> {row.next_action||"-"}</span>
                    <span><b>Follow-up:</b> {row.follow_up_date||"-"} · <b>Progress:</b> {row.sales_progress||"-"} · <b>Stage:</b> {row.funnel_stage||"-"}</span>
                    <span><b>Details Sent:</b> {row.details_sent||"-"} · <b>WhatsApp:</b> {row.whatsapp_status||"-"} · <b>Quotation:</b> {row.quotation_status||"-"}</span>
                    <span><b>Region:</b> {row.region||"-"} · <b>Excel Status:</b> {row.raw_call_status||"-"}</span>
                    <span><b>Deal:</b> {row.deal_status||"-"} {row.deal_value ? fmtMoney(row.deal_value) : ""} {row.closing_date||""} · <b>Segment:</b> {row.segment||"-"}</span>
                    <span><b>Source:</b> {row.source_file||"-"} / {row.source_sheet||"-"} · <b>Updated:</b> {String(row.updated_at||"").slice(0,10)}</span>
                    <button className="secondary-button" onClick={()=>startRowEdit(row)}><Edit2 size={13}/> Edit details</button>
                  </div>
                )}
                {contactSource === "marketing_companies" && <ContactActivity contactId={row.id} row={row} onNotice={onNotice} onChanged={loadActivity} />}
              </td></tr>}
              </React.Fragment>); })}
            {!visibleRows.length && <tr><td colSpan={9}><div className="empty-state"><Users size={22}/><p>No contacts for this channel. Try another filter or sync from GCS.</p></div></td></tr>}
          </tbody></table>
          {/* pagination */}
          <div className="pagination-row">
            <button className="secondary-button" onClick={()=>setPage((p)=>Math.max(1,p-1))} disabled={page<=1}>Prev</button>
            <span>Page {page}{pageCount ? ` of ${pageCount}` : ""} - {totalFiltered != null ? `${fmtNum(totalFiltered)} matching` : `${rows.length} shown`}</span>
            <button className="secondary-button" onClick={()=>setPage((p)=>p+1)} disabled={pageCount ? page >= pageCount : rows.length<limit}>Next</button>
          </div>
        </div>

        {/* Mobile: cards */}
        <div className="contact-cards" aria-label="Contact list (cards)">
          {visibleRows.map((row)=>{ const act=contactSource==="marketing_companies"?activity[row.id]:null; const waText=quickWaText(row); const emText=quickEmailText(row); return (
            <div key={row.id} className={`contact-card ${selectedIds.has(row.id)?"tick-selected":""}`} onTouchStart={(ev)=>pressStart(row,ev)} onTouchMove={pressMove} onTouchEnd={pressEnd} onTouchCancel={pressEnd} onClick={()=>{ if(multiSelect) toggleSelect(row.id,row); }} role="button" tabIndex={0} aria-pressed={selectedIds.has(row.id)} onKeyDown={(e)=>{ if(e.key===" "||e.key==="Enter"){ e.preventDefault(); toggleSelect(row.id,row); } }}>
              <label className="contact-card-check" onClick={(e)=>e.stopPropagation()}>
                <input type="checkbox" checked={selectedIds.has(row.id)} onChange={()=>toggleSelect(row.id,row)} aria-label={`Select ${row.company}`} />
              </label>
              <div className="contact-card-body">
                <b>{row.contact_name||"Not Available"} - {row.company}</b>
                <small>Email: {row.email||"Not Available"} <span className={`ch-flag ${row.email&&validEmail(row.email)?"ok":""}`} title="Valid email"><Mail size={11}/></span> - Mobile: {row.phone||"Not Available"} <span className={`ch-flag ${row.phone&&validPhone(row.phone)?"ok":""}`} title="WhatsApp-ready mobile"><MessageCircle size={11}/></span></small>
                <small>Designation: {row.designation||row.purchase_contact_role||"-"} - Group: {row.category||"-"} - Status: {row.call_status||"pending"}</small>
                {act && <div className="activity-badges"><span className="contact-tag">Sent {act.sent}</span><span className="contact-tag">Viewed {act.opened||0}</span></div>}
                <div className="reach-actions" onClick={(e)=>e.stopPropagation()}>
                  {row.phone && validPhone(row.phone) && waText ? <a className="secondary-button" href={whatsappHref(waText,row.phone)} target="_blank" rel="noreferrer">Msg</a> : row.phone && validPhone(row.phone) ? <button className="secondary-button" onClick={()=>{ setCChannel("whatsapp"); setShowTplPicker(true); }}>WA text?</button> : null} {waText && <button type="button" className="secondary-button" onClick={()=>copyText(waText)}><Copy size={12}/> Copy</button>}
                  {row.email && validEmail(row.email) ? <a className="secondary-button" href={`mailto:${row.email}?subject=${encodeURIComponent(resolveVars(selTemplate?.subject||"Kalika Enterprises", row))}&body=${encodeURIComponent(looksHtml(emText) ? htmlToText(emText) : emText)}`}>Mail</a> : null}
                  {row.phone && validPhone(row.phone) && <a className="secondary-button" href={`tel:${row.phone}`} title="Call mobile"><PhoneCall size={12}/> Call</a>}
                  <button className="secondary-button" onClick={()=>setExpandRow(expandRow===row.id?null:row.id)}>{expandRow===row.id?"Hide":"Details"}</button>
                </div>
                {expandRow===row.id && <div className="row-detail-grid" onClick={(e)=>e.stopPropagation()}>
                  <span><b>Requirements:</b> {row.requirements||"-"}</span>
                  <span><b>Follow-up:</b> {row.follow_up_date||"-"}</span>
                  <button className="secondary-button" onClick={()=>startRowEdit(row)}><Edit2 size={13}/> Edit</button>
                </div>}
                {expandRow===row.id && contactSource === "marketing_companies" && <div onClick={(e)=>e.stopPropagation()}><ContactActivity contactId={row.id} row={row} onNotice={onNotice} onChanged={loadActivity} /></div>}
                {rowEdit?.id===row.id && <div className="row-edit-grid" onClick={(e)=>e.stopPropagation()}>
                  <label>Email<input value={rowEdit.email} disabled={contactSource==="contacts"} title={contactSource==="contacts"?"Edit the email address in the Contacts tab":undefined} onChange={(e)=>setRowEdit({...rowEdit, email:e.target.value})} /></label>
                  <label>Mobile<input value={rowEdit.phone} onChange={(e)=>setRowEdit({...rowEdit, phone:e.target.value})} /></label>
                  {contactSource === "contacts" && <label>Group<input value={rowEdit.category} onChange={(e)=>setRowEdit({...rowEdit, category:e.target.value})} /></label>}
                  <label className="wide">Requirements<textarea rows={2} value={rowEdit.requirements} onChange={(e)=>setRowEdit({...rowEdit, requirements:e.target.value})} /></label>
                  <div className="button-row"><button className="primary-button" onClick={saveRowEdit} disabled={busy}>Save</button><button className="secondary-button" onClick={()=>setRowEdit(null)}>Cancel</button></div>
                </div>}
              </div>
            </div>); })}
          {!visibleRows.length && <div className="empty-state"><Users size={22}/><p>No contacts for this channel.</p></div>}
        </div>
        {selectedRows.length>0 && <div className="sticky-selection-summary desktop-only" aria-label="Selection summary">
          <b>{selectedRows.length} selected</b>
          <span>{selectedEmail} email-ready - {selectedPhone} WhatsApp-ready</span>
          <button className="secondary-button" onClick={exportSelectedCsv}><FileDown size={13}/> CSV</button>
          <button className="primary-button" onClick={continueToConfig}>Configure campaign</button>
        </div>}
        <p className="mobile-hint muted">Tip: long-press a contact to start multi-select; tap the checkbox on any device.</p>
      </section>}

      {["template", "preview", "channel", "review"].includes(sendStep) && <section className="panel" aria-label="Configure campaign">
        <div className="panel-heading">
          <div><div className="section-kicker">STEP {OUTREACH_STEPS.findIndex(([key])=>key===sendStep)+1}: {sendStep.toUpperCase()}</div><h2>{sendStep==="template"?"Choose a template":sendStep==="preview"?"Preview & personalize":sendStep==="channel"?"Choose a channel":"Review & send"}</h2></div>
          <button className="secondary-button" onClick={()=>goToStep("template")}><Search size={14}/> Back to templates</button>
        </div>
        {sendStep === "channel" && <>
        <div className="form-row">
          <label>Campaign name<input className="campaign-name" value={cName} onChange={(e)=>setCName(e.target.value)} aria-label="Campaign name" /></label>
          <label className="switch"><input type="checkbox" checked={useAi} onChange={(e)=>setUseAi(e.target.checked)} /> Personalize with AI</label>
        </div>
        {(cChannel === "email" || cChannel === "both") && <div className="form-row">{senderPicker}</div>}
        <div className="channel-tiles" role="radiogroup" aria-label="Send channel">
          {[["email","Email","HTML design",Mail],["whatsapp","WhatsApp","Text + emojis",MessageCircle],["both","Both","Email + WhatsApp",Send]].map(([value,label,detail,Icon])=>(
            <button type="button" key={value} role="radio" aria-checked={cChannel===value} className={`channel-tile ${cChannel===value?"active":""}`} onClick={()=>chooseChannel(value)}>
              <Icon size={18}/><b>{label}</b><small>{detail}</small>
            </button>
          ))}
        </div>
        <div className="outreach-chip-row">
          <span className="outreach-chip"><b>Recipients:</b> {selectedRows.length}</span>
          <span className="outreach-chip"><Mail size={12}/> {selectedEmail} with email</span>
          <span className="outreach-chip"><MessageCircle size={12}/> {selectedPhone} with phone</span>
          <span className="outreach-chip"><b>Will send:</b> {selectedForChannel || selectedRows.length}</span>
          {(() => { const badEmails = selectedRows.filter((r)=>r.email && !validEmail(r.email)).length; const badPhones = selectedRows.filter((r)=>r.phone && !validPhone(r.phone)).length; return (badEmails + badPhones) > 0 ? <span className="outreach-chip" style={{"background":"#fee2e2"}}>Excluded invalid: {badEmails} email / {badPhones} mobile</span> : null; })()}
        </div>
        </>}

        {sendStep === "template" && <>
        <section className="template-studio" aria-label="Template library">
          <div className="ts-head">
            <div>
              <b className="sub-label">Choose a template</b>
              <p className="muted">{personalizationBusy ? "Checking personalization..." : `${studioTemplates.length} template${studioTemplates.length===1?"":"s"} for ${studioChannel === "whatsapp" ? "WhatsApp" : "Email"}`}</p>
            </div>
            <div className="button-row">
              <button className="primary-button" onClick={openNewTemplate}><Plus size={14}/> Add New Template</button>
              <button className="secondary-button" onClick={()=>importKalikaLibrary(false)} disabled={cBusy}><FileText size={14}/> {cBusy ? "Importing..." : "Import Kalika library"}</button>
            </div>
          </div>
          <div className="ts-tabs" role="tablist" aria-label="Template channel">
            <button type="button" role="tab" aria-selected={studioChannel==="email"} className={`ts-tab ${studioChannel==="email"?"active":""}`} onClick={()=>setStudioChannel("email")}>Email <small>HTML design</small></button>
            <button type="button" role="tab" aria-selected={studioChannel==="whatsapp"} className={`ts-tab ${studioChannel==="whatsapp"?"active":""}`} onClick={()=>setStudioChannel("whatsapp")}>WhatsApp <small>Plain text + emojis</small></button>
          </div>
          <div className="search-field"><Search size={16}/><input value={tsQuery} onChange={(e)=>setTsQuery(e.target.value)} placeholder="Search templates by name, subject or content" aria-label="Search templates" /></div>
          <div className="ts-cats" role="group" aria-label="Template categories">
            <button type="button" className={`ts-chip ${!tsCategory?"active":""}`} onClick={()=>setTsCategory("")}>All <span>{Object.values(studioCategoryCounts).reduce((n,v)=>n+v,0)}</span></button>
            {KALIKA_TEMPLATE_CATEGORIES.map((cat)=>(<button type="button" key={cat} className={`ts-chip ${tsCategory===cat?"active":""}`} onClick={()=>setTsCategory(tsCategory===cat?"":cat)} disabled={!studioCategoryCounts[cat]}>{cat} <span>{studioCategoryCounts[cat]||0}</span></button>))}
          </div>
          <div className="ts-grid">
            {studioTemplates.map((tt)=>(
              <div key={tt.id} className={`ts-card ${selTemplate?.id===tt.id?"selected":""}`} role="button" tabIndex={0} onClick={()=>selectStudioTemplate(tt)} onKeyDown={(e)=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); selectStudioTemplate(tt); } }}>
                <div className="ts-card-top"><span className="ts-cat">{tt.category||"General"}</span><span className="ts-ch">{tt.channel==="whatsapp"?"WhatsApp":"Email"}</span></div>
                <b>{tt.name}</b>
                <small className="ts-card-preview">{htmlToText(tt.body).slice(0,130)}</small>
                <div className="ts-actions" onClick={(e)=>e.stopPropagation()}>
                  <button type="button" className="secondary-button" onClick={()=>setPreviewTemplate(tt)} title="Preview template"><Eye size={13}/> Preview</button>
                  <button type="button" className="secondary-button" onClick={()=>setStudioEdit({...tt})} title="Edit template"><Edit2 size={13}/> Edit</button>
                  <button type="button" className="secondary-button" onClick={()=>duplicateTemplate(tt)} title="Duplicate template"><Copy size={13}/> Duplicate</button>
                  <button type="button" className={selTemplate?.id===tt.id?"primary-button":"secondary-button"} onClick={()=>selectStudioTemplate(tt)}>{selTemplate?.id===tt.id?"Selected":"Select"}</button>
                  {tt.channel === "whatsapp" && <button type="button" className="secondary-button" onClick={()=>sendTemplateToAutomation(tt)} title="Open WhatsApp Automation with this template"><Send size={13}/> Send</button>}
                  {(tt.is_user_created || tt.user_id) && <button type="button" className="secondary-button" onClick={()=>deleteStudioTemplate(tt)} title="Delete this user-created template"><Trash2 size={13}/> Delete</button>}
                </div>
              </div>
            ))}
            {!studioTemplates.length && <div className="empty-state"><FileText size={22}/><p>No templates in this category.</p><small>Clear the search or import the Kalika library.</small></div>}
          </div>
        </section>
        <div className="stage-actions">
          <button className="primary-button" onClick={()=>goToStep("preview")} disabled={!selTemplate}><Eye size={14}/> Continue to preview</button>
        </div>
        </>}

        {sendStep === "channel" && <>
        <div className="button-row" style={{margin:"8px 0"}}>
          <button className="secondary-button" onClick={()=>setShowTplPicker(true)}><FileText size={14}/> Advanced picker</button>
          <button className="secondary-button" onClick={()=>imgUploadRef.current&&imgUploadRef.current.click()} disabled={busy}><UploadCloud size={14}/> Image</button>
          <button className="secondary-button" onClick={()=>{ setAttachVideo(CHANNEL_VIDEOS[0]?.link||""); }}><Video size={14}/> Video</button>
        </div>
        <input ref={imgUploadRef} type="file" accept="image/*" hidden onChange={uploadImageTemplate} />
        <div className="outreach-chip-row">
          <span className="outreach-chip"><FileText size={12}/> Template: {selTemplate?.name || <b>none</b>}</span>
          <span className="outreach-chip">Image: {attachImage ? "attached" : "none"}</span>
          <span className="outreach-chip">Video: {attachVideo ? "attached" : "none"}</span>
        </div>
        </>}
        {sendStep === "preview" && selTemplate && (
          <div className={`personalization-check ${personalization?.recipients_with_missing ? "warn" : "ok"}`} aria-live="polite">
            <b>{personalizationBusy ? "Checking personalization..." : personalization?.recipients_with_missing ? `${personalization.recipients_with_missing} of ${personalization.total} recipient(s) need attention` : "Personalization ready"}</b>
            <div className="outreach-chip-row">
              {(personalization?.missing_fields ? Object.entries(personalization.missing_fields) : []).map(([key,count])=>(<span key={key} className="outreach-chip missing-chip">{MISSING_LABELS[key]||key}: {count}</span>))}
              {!personalization?.recipients_with_missing && <span className="outreach-chip">Name, company, product and order filled from contact records</span>}
            </div>
            <small className="muted">Values are auto-filled per recipient from the contact record and synced Tally/ERP orders. Nothing is typed by hand.</small>
          </div>
        )}
        {sendStep === "channel" && <>
        <div className="configure-sub">
          <b className="sub-label">Poster</b>
          <div className="image-strip">
            {imageTemplates.map((img)=>(<button type="button" className={`image-tile ${attachImage===img.url?"tick-selected":""}`} key={img.path} onClick={()=>setAttachImage(attachImage===img.url?"":img.url)} title={img.name}><img src={img.url} alt={img.name} loading="lazy"/><span>{img.name.replace(/\.[a-z]+$/i,"").slice(0,14)}</span></button>))}
            {!imageTemplates.length && <small className="muted">No posters in sales-image-templates — use Image above to upload.</small>}
          </div>
          <b className="sub-label">Video</b>
          <div className="video-strip">
            {[...CHANNEL_VIDEOS, ...(defaultVideos||[]).map((v)=>({ title: v.name||v.title, link: v.url||v.link }))].map((v,i)=>(<button type="button" key={`${v.link}-${i}`} className={`video-chip ${attachVideo===v.link?"tick-selected":""}`} onClick={()=>setAttachVideo(attachVideo===v.link?"":v.link)}><Video size={13}/> <span>{v.title}</span></button>))}
          </div>
        </div>
        <div className="stage-actions">
          <button className="secondary-button" onClick={()=>goToStep("contacts")}>Back to contacts</button>
          <button className="primary-button" onClick={()=>goToStep("review")}><Check size={14}/> Continue to review</button>
        </div>
        </>}
        {sendStep === "preview" && selTemplate && <div className="composer">
          <b className="sub-label">Message (edit before sending)</b>
          {cChannel !== "whatsapp" && <label className="field"><span>Subject</span><input value={composeSubject} onChange={(e)=>setComposeSubject(e.target.value)} aria-label="Email subject" /></label>}
          {(cChannel === "whatsapp" || cChannel === "both") && <small className="muted">WhatsApp formatting: *bold*, _italic_, ~strikethrough~, emojis and Instagram links are preserved.</small>}
          <textarea className="compose-body" rows={6} value={composeBody} onChange={(e)=>setComposeBody(e.target.value)} aria-label="Message body" placeholder="Edit the personalised message. Variables like {{contact_name}}, {{company_name}}, {{product_name}} resolve per recipient." />
          {waBodyHtml && <div className="compat-panel" role="alert">
            <b>WhatsApp cannot send HTML</b>
            <p className="muted">Choose a WhatsApp text template, convert this message to plain text (formatting is lost), or save it as a WhatsApp template first.</p>
            <div className="button-row">
              <button className="secondary-button" onClick={()=>setShowTplPicker(true)}><FileText size={13}/> Pick WhatsApp template</button>
              <button className="secondary-button" onClick={()=>setComposeBody(htmlToText(effectiveBody))}>Convert to plain text</button>
              <button className="secondary-button" onClick={saveWaVersion}><Save size={13}/> Save as WhatsApp template</button>
            </div>
          </div>}
          <div className="catalog-row">
            <button className="secondary-button" onClick={()=>catalogUploadRef.current&&catalogUploadRef.current.click()} disabled={busy}><UploadCloud size={13}/> Catalogue (PDF)</button>
            <button className="secondary-button" onClick={()=>setAttachCatalog(`${window.location.origin}/api/public/catalog/catalog`)}><FileText size={13}/> Public catalogue link</button>
            <input className="field-inline" value={attachCatalog} onChange={(e)=>setAttachCatalog(e.target.value)} placeholder="or paste a catalogue/PDF link" aria-label="Catalogue link" />
            <input ref={catalogUploadRef} type="file" accept="application/pdf" hidden onChange={uploadCatalog} />
          </div>
          {(() => {
            const pv = previewSourceRows.length ? previewSourceRows[Math.min(previewIdx, previewSourceRows.length - 1)] : null;
            const serverPv = pv ? previewById.get(pv.id) : null;
            const pvTo = serverPv?.to_address || (pv ? (cChannel === "whatsapp" ? (pv.phone || "no mobile") : (pv.email || "no email")) : "");
            const pvSubj = serverPv ? serverPv.subject : resolveVars(composeSubject, pv || {});
            const pvBody = serverPv ? serverPv.body : resolveVars(composeBody, pv || {});
            const missing = serverPv?.missing || [];
            const unresolved = (pvSubj + pvBody).includes("{{") || missing.some((key) => key.startsWith("review") || key.startsWith("meeting") || key.startsWith("feedback"));
            const channelOk = serverPv ? serverPv.channel_ok : pv ? (cChannel === "whatsapp" ? validPhone(pv.phone) : cChannel === "both" ? (validEmail(pv.email) || validPhone(pv.phone)) : validEmail(pv.email)) : true;
            const auto = serverPv?.auto_fields || {};
            return (<>
              <div className="preview-head">
                <b className="sub-label">Preview (personalized)</b>
                <div className="button-row">
                  <button className="secondary-button" disabled={previewSourceRows.length <= 1} onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}>Prev</button>
                  <span className="contact-tag">{previewSourceRows.length ? `${Math.min(previewIdx, previewSourceRows.length - 1) + 1} / ${previewSourceRows.length}` : "sample only"}</span>
                  <button className="secondary-button" disabled={previewSourceRows.length <= 1} onClick={() => setPreviewIdx((i) => Math.min(previewSourceRows.length - 1, i + 1))}>Next</button>
                </div>
              </div>
              {pv && <div className="preview-meta">
                <span><b>To:</b> {serverPv?.contact_name || pv.contact_name || pv.company || "(no name)"} &lt;{pvTo}&gt;</span>
                <span><b>Company:</b> {serverPv?.company || pv.company || "-"}</span>
                <span><b>Email:</b> {pv.email || "-"} &nbsp; <b>Mobile:</b> {pv.phone || "-"}</span>
                {!channelOk && <span className="status-pill error">No valid {cChannel === "whatsapp" ? "mobile" : "email"} for this channel</span>}
                {unresolved && <span className="status-pill error">Placeholder needs a link or value</span>}
                {waBodyHtml && <span className="status-pill error">HTML is not allowed for WhatsApp</span>}
              </div>}
              {pv && (auto.product_name || auto.order_number) && <small className="muted">Auto-filled: {[auto.product_name && `Product ${auto.product_name}`, auto.order_number && `Order ${auto.order_number}`].filter(Boolean).join(" | ")}</small>}
              {cChannel !== "whatsapp" && pvSubj !== composeSubject && <small className="muted">Subject preview: {pvSubj}</small>}
              {(cChannel === "whatsapp" || cChannel === "both") ? (
                <div className="wa-preview" aria-label="WhatsApp preview"><div className="wa-bubble">
                  <div dangerouslySetInnerHTML={{ __html: formatWhatsAppText(pvBody) }} />
                  {attachImage && <img className="wa-media" src={attachImage} alt="attachment" />}
                  {attachVideo && <div className="wa-link">Video: {attachVideo}</div>}
                  {attachCatalog && <div className="wa-link">Catalogue: {attachCatalog}</div>}
                </div></div>
              ) : (
                <div className="email-preview" aria-label="Email preview"><div className="ep-subject">{pvSubj || "(no subject)"}</div><iframe title="Email preview" sandbox="allow-same-origin" srcDoc={pvBody} /></div>
              )}
            </>);
          })()}
        <div className="stage-actions">
          <button className="secondary-button" onClick={()=>goToStep("template")}>Back to templates</button>
          <button className="primary-button" onClick={()=>goToStep("contacts")}><Users size={14}/> Continue to contacts</button>
        </div>
        </div>}
        {sendStep === "preview" && <>
          <details className="marketing-breakdown" open><summary>Preview recipients ({previewSourceRows.length})</summary>
            <div className="preview-list">{previewSourceRows.slice(0,8).map((r)=>{ const rp = previewById.get(r.id); const rmissing = rp?.missing || []; return (<div className="preview-item" key={r.id}><b>{rp?.contact_name || r.contact_name||r.company}</b><small>{r.email||"No email"}{r.phone?` - ${r.phone}`:""}</small>{rmissing.length > 0 && <small className="missing-note">Missing: {rmissing.slice(0,4).map((key)=>MISSING_LABELS[key]||key).join(", ")}</small>}{rp && !rp.channel_ok && <small className="missing-note">No valid {cChannel === "whatsapp" ? "mobile" : "email"}</small>}</div>); })}</div>
          </details>
          <details className="marketing-breakdown"><summary>Preview message</summary><div className="studio-text">{(fillMsg(looksHtml(effectiveBody) ? htmlToText(effectiveBody) : effectiveBody, previewSourceRows[0]||{})||"").slice(0,500)}</div></details>
        </>}
        {sendStep === "review" && <>
          <div className="review-summary">
            <span className="outreach-chip"><FileText size={12}/> Template: <b>{selTemplate?.name||"none"}</b></span>
            <span className="outreach-chip"><Send size={12}/> Channel: <b>{cChannel}</b></span>
            <span className="outreach-chip"><Users size={12}/> Contacts: <b>{selectedRows.length}</b></span>
            <span className="outreach-chip"><Check size={12}/> Eligible: <b>{selectedForChannel || selectedRows.length}</b></span>
            <span className="outreach-chip"><Mail size={12}/> Email-ready: <b>{selectedEmail}</b></span>
            <span className="outreach-chip"><MessageCircle size={12}/> WhatsApp-ready: <b>{selectedPhone}</b></span>
          </div>
          {personalization?.recipients_with_missing ? <div className="personalization-check warn" aria-live="polite"><b>{personalization.recipients_with_missing} recipient(s) have missing values</b><small className="muted">Safe fallbacks will be used. Review the preview before sending.</small></div> : <div className="personalization-check ok" aria-live="polite"><b>Personalization ready</b></div>}
          {waBodyHtml && <div className="compat-panel" role="alert"><b>WhatsApp cannot send HTML</b><p className="muted">Go back to Preview and convert this message to plain text, or choose a WhatsApp text template.</p></div>}
          {selectedRows.length>0 && <div className="selected-names" aria-label="Final recipients">{selectedRows.slice(0,40).map((r)=>(<span className="contact-tag" key={r.id}>{r.contact_name||r.company}</span>))}{selectedRows.length>40 && <small className="muted">+{selectedRows.length-40} more</small>}</div>}
          <div className="send-actions">
            <button className="secondary-button" onClick={()=>goToStep("channel")}>Back to channel</button>
            <button className="secondary-button" onClick={scheduleReview} disabled={cBusy || !selTemplate || waBodyHtml || !selectedRows.length}>Send for review</button>
            <button className="primary-button" onClick={sendNow} disabled={cBusy || !selTemplate || waBodyHtml || !selectedRows.length} title={waBodyHtml ? "WhatsApp cannot send HTML - convert the message first" : "Send now"}><Send size={15}/> Send now</button>
            {cChannel==="both" && <small className="muted">Creates an email + a WhatsApp campaign.</small>}
          </div>
        </>}
      </section>}

      {sendStep === "progress" && <section className="panel" aria-label="Campaign progress">
        <div className="panel-heading"><div><div className="section-kicker">SENDING PROGRESS</div><h2>{cDetail ? cDetail.name : "Campaign"}</h2>
          {cDetail?.channel === "email" && <div className="form-row" style={{ marginTop: 8 }}>{senderPicker}</div>}</div>
          <div className="button-row"><button className="secondary-button" onClick={()=>setSendStep("template")}>New campaign</button>
          {cDetail && <><button className="secondary-button" onClick={approveCampaign} disabled={cBusy||cDetail.status!=="pending_review"}>Approve</button><button className="primary-button" onClick={sendCampaign} disabled={cBusy||cDetail.status!=="approved"}><Send size={14}/> Send approved</button><button className="icon-button" onClick={()=>openCampaign(cDetail.id)} title="Refresh progress"><RefreshCw size={15}/></button></>}</div></div>
        {cDetail ? (<>
          <div aria-live="polite" className="visually-hidden">Sending {cDetail.sent_count} of {cDetail.total}, {cDetail.failed_count} failed, {cDetail.opened_count||0} viewed.</div>
          <div className="marketing-stat-grid">{[["Total",cDetail.total],["Sent",cDetail.sent_count],["Pending",Math.max(0,cDetail.total-cDetail.sent_count-cDetail.failed_count)],["Viewed",cDetail.opened_count||0],["Clicked",cDetail.clicked_count||0],["Failed",cDetail.failed_count]].map(([l,v])=><div className="marketing-stat" key={l}><small>{l}</small><b>{fmtNum(v)}</b></div>)}</div>
          <div className="mini-chart-row" style={{margin:"8px 0"}}><span>Progress</span><span className="mini-bar"><i style={{width:`${progressPct}%`}}/></span><strong>{progressPct}%</strong></div>
          <div className="mini-chart-row" style={{margin:"4px 0"}}><span>Open rate</span><span className="mini-bar"><i style={{width:`${openRate}%`,background:"#22c55e"}}/></span><strong>{openRate}%</strong></div>
          <div className="mini-chart-row" style={{margin:"4px 0"}}><span>Catalogue click rate</span><span className="mini-bar"><i style={{width:`${clickRate}%`,background:"#2b56a3"}}/></span><strong>{clickRate}%</strong></div>
          {cDetail.status==="pending_review" && <p className="muted">Messages generated for review. Approve then send, or go back and use "Send now".</p>}
          {cDetail.failed_count>0 && <div className="button-row" style={{margin:"6px 0"}}><button className="secondary-button" onClick={retryCampaign} disabled={retrying}><RefreshCw size={14}/> {retrying?"Retrying...":`Retry ${cDetail.failed_count} failed`}</button></div>}
          <div className="table-wrap"><table><thead><tr><th>Contact</th><th>Status</th><th>Sent</th><th>Viewed</th><th>Clicked</th><th>Error</th></tr></thead><tbody>
            {(cDetail.messages||[]).slice(0,80).map((m)=>(<tr key={m.id}><td><b>{m.contact_name||m.contact_id}</b></td><td><span className={`contact-tag status-${m.status}`}>{m.status}</span></td><td><small>{m.sent_at?String(m.sent_at).slice(5,16).replace("T"," "):"-"}</small></td><td><small>{m.opened_at?String(m.opened_at).slice(5,16).replace("T"," "):(m.status==="opened"?"yes":"-")}</small></td><td><small>{m.clicked_at?String(m.clicked_at).slice(5,16).replace("T"," "):"-"}</small></td><td><small className="muted">{m.error||"-"}</small></td></tr>))}
          </tbody></table></div>
          <small className="muted">Opened/viewed tracked via email open pixel where supported; delivery "received" is not verifiable for all channels. Progress auto-refreshes every 12s.</small>
        </>) : <p className="muted">No campaign yet. Go back, select contacts, configure and send.</p>}
        <h4 style={{margin:"12px 0 4px"}}>Campaign history</h4>
        <div className="contact-list" role="list">{campaigns.slice(0,10).map((cmp)=>(<button key={cmp.id} className="contact-row" style={{width:"100%",textAlign:"left",border:0,background:"transparent",padding:"4px 0"}} onClick={()=>openCampaign(cmp.id)}><span className="contact-main"><b>{cmp.name}</b><small>{cmp.channel} - sent {cmp.sent_count||0} - viewed {cmp.opened_count||0} - failed {cmp.failed_count||0}</small></span><span className="contact-tag">{cmp.status}</span></button>))}{!campaigns.length && <small className="muted">No campaigns.</small>}</div>
      </section>}

      {/* sticky mobile action bar */}
      {sendStep === "contacts" && selectedRows.length>0 && (
        <div className="mobile-actionbar" role="region" aria-label="Selected contacts">
          <span><b>{selectedRows.length}</b> selected - {selectedEmail} email, {selectedPhone} phone</span>
          <div className="button-row">
            <button className="secondary-button" onClick={clearSelection}>Clear</button>
            <button className="primary-button" onClick={continueToConfig}>Continue</button>
          </div>
        </div>)}
    </div>}

            {showTplPicker && (<div className="modal-overlay" onClick={()=>setShowTplPicker(false)}>
        <div className="modal-content template-picker" onClick={(e)=>e.stopPropagation()}>
          <div className="modal-header"><h2>Pick a template</h2>
            <div className="button-row"><select value={tplSort} onChange={(e)=>setTplSort(e.target.value)}><option value="recent">Recently added</option><option value="name">Name</option><option value="used">Most used</option></select><button className="icon-button" onClick={()=>setShowTplPicker(false)}><X size={20}/></button></div></div>
          <div className="modal-body">
            <div className="search-field"><Search size={15}/><input autoFocus value={tplSearch} onChange={(e)=>setTplSearch(e.target.value)} placeholder="Search templates"/></div>
            {(() => {
              const q = tplSearch.toLowerCase();
              let list = (templates||[]).filter((tt)=>!q || String(tt.name||"").toLowerCase().includes(q) || String(tt.subject||"").toLowerCase().includes(q));
              if (cChannel!=="both") list = list.filter((tt)=>(tt.channel||"email")===cChannel);
              if (tplSort==="name") list = [...list].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
              else if (tplSort==="used") list = [...list].sort((a,b)=>(b.used_count||0)-(a.used_count||0));
              else list = [...list].sort((a,b)=>String(b.updated_at||"").localeCompare(String(a.updated_at||"")));
              return list.map((tt)=>(
                <div className={`picker-row ${selTemplate?.id===tt.id?"tick-selected":""}`} key={tt.id}>
                  <div className="picker-main"><b>{tt.name}</b><small className="muted">{tt.channel} - used {tt.used_count||0} - {String(tt.updated_at||"").slice(0,10)}</small></div>
                  <div className="button-row">
                    <button className="secondary-button" onClick={()=>setPreviewTemplate(tt)}><Eye size={13}/> View</button>
                    <button className="secondary-button" onClick={()=>{ setEditTplId(editTplId===tt.id?null:tt.id); setTplEdit({ subject: tt.subject||"", body: tt.body||"", channel: tt.channel||"email" }); }}><FileText size={13}/> Edit</button>
                    <button className="primary-button" onClick={()=>{ pickTemplate(tt); setShowTplPicker(false); }}>{selTemplate?.id===tt.id?"Selected":"Select"}</button>
                  </div>
                  {editTplId===tt.id && <div className="picker-edit">
                    <select value={tplEdit.channel||"email"} onChange={(e)=>setTplEdit((x)=>({...x,channel:e.target.value}))} aria-label="Template channel">
                      <option value="email">email</option><option value="whatsapp">whatsapp</option><option value="wechat">wechat</option><option value="linkedin">linkedin</option>
                    </select>
                    <input value={tplEdit.subject} onChange={(e)=>setTplEdit((x)=>({...x,subject:e.target.value}))} placeholder="Subject" />
                    <textarea rows={5} value={tplEdit.body} onChange={(e)=>setTplEdit((x)=>({...x,body:e.target.value}))} placeholder="Body (HTML allowed for email; plain text for WhatsApp)" />
                    <div className="button-row"><button className="primary-button" onClick={()=>savePickerTpl(tt)}>Save</button><button className="secondary-button" onClick={()=>setEditTplId(null)}>Cancel</button></div>
                  </div>}
                </div>
              ));
            })()}
            {!(templates||[]).length && <small className="muted">No templates loaded - use Sync templates.</small>}
          </div>
        </div>
      </div>)}
      {previewTemplate && (<div className="modal-overlay" onClick={()=>setPreviewTemplate(null)}><div className="modal-content template-preview-modal" onClick={(e)=>e.stopPropagation()}><div className="modal-header"><h2>{previewTemplate.name}</h2><button className="icon-button" onClick={()=>setPreviewTemplate(null)}><X size={20}/></button></div><div className="modal-body">
        <div className="preview-meta"><span><b>Channel:</b> {previewTemplate.channel}</span>{previewTemplate.subject && <span><b>Subject:</b> {previewTemplate.subject}</span>}<span><b>Updated:</b> {String(previewTemplate.updated_at||"").slice(0,10)}</span></div>
        {(previewTemplate.channel === "whatsapp" || previewTemplate.channel === "wechat")
          ? <div className="wa-preview"><div className="wa-bubble">{String(previewTemplate.body||"").split("\n").map((line, i) => <span key={i}>{line}<br /></span>)}</div></div>
          : <iframe srcDoc={previewTemplate.body} title="Template Preview" sandbox="allow-same-origin" style={{width:"100%",height:"420px",border:"1px solid #ddd",borderRadius:"8px",background:"white"}}/>}
      </div></div></div>)}
      {newCompany && (<div className="modal-overlay" onClick={()=>setNewCompany(null)}><div className="modal-content template-editor-modal" onClick={(e)=>e.stopPropagation()}>
        <div className="modal-header"><h2>Add company / contact</h2><button className="icon-button" onClick={()=>setNewCompany(null)} aria-label="Close"><X size={20}/></button></div>
        <div className="modal-body">
          <div className="form-row">
            <label>Company (required)<input value={newCompany.company||""} onChange={(e)=>setNewCompany({...newCompany, company:e.target.value})} /></label>
            <label>Contact name<input value={newCompany.contact_name||""} onChange={(e)=>setNewCompany({...newCompany, contact_name:e.target.value})} /></label>
            <label>Phone<input value={newCompany.phone||""} onChange={(e)=>setNewCompany({...newCompany, phone:e.target.value})} /></label>
            <label>Email<input value={newCompany.email||""} onChange={(e)=>setNewCompany({...newCompany, email:e.target.value})} /></label>
            <label>Category<input value={newCompany.category||""} onChange={(e)=>setNewCompany({...newCompany, category:e.target.value})} /></label>
            <label>Segment<input value={newCompany.segment||""} onChange={(e)=>setNewCompany({...newCompany, segment:e.target.value})} /></label>
            <label>Next action<input value={newCompany.next_action||""} onChange={(e)=>setNewCompany({...newCompany, next_action:e.target.value})} /></label>
            <label>Follow-up date<input type="date" value={newCompany.follow_up_date||""} onChange={(e)=>setNewCompany({...newCompany, follow_up_date:e.target.value})} /></label>
          </div>
          <label className="field"><span>Requirements</span><textarea rows={3} value={newCompany.requirements||""} onChange={(e)=>setNewCompany({...newCompany, requirements:e.target.value})} /></label>
          <div className="button-row"><button className="primary-button" onClick={addCompany} disabled={busy}><Plus size={14}/> {busy?"Saving...":"Add company"}</button><button className="secondary-button" onClick={()=>setNewCompany(null)}>Cancel</button></div>
        </div>
      </div></div>)}
      {newTpl && (<div className="modal-overlay" onClick={()=>setNewTpl(null)}><div className="modal-content template-editor-modal" onClick={(e)=>e.stopPropagation()}>
        <div className="modal-header"><h2>Add New Template</h2><button className="icon-button" onClick={()=>setNewTpl(null)} aria-label="Close"><X size={20}/></button></div>
        <form className="modal-body" onSubmit={saveNewTemplate}>
          <div className="form-row">
            <label>Template name (required)<input value={newTpl.name||""} onChange={(e)=>setNewTpl({...newTpl, name:e.target.value})} maxLength={128} placeholder="e.g. Diwali offer" /></label>
            <label>Category<select value={newTpl.category||"Other"} onChange={(e)=>setNewTpl({...newTpl, category:e.target.value})}>{MANUAL_TEMPLATE_CATEGORIES.map((cat)=><option key={cat} value={cat}>{cat}</option>)}</select></label>
            <label>Channel<select value={newTpl.channel||"whatsapp"} onChange={(e)=>setNewTpl({...newTpl, channel:e.target.value})}><option value="whatsapp">WhatsApp</option><option value="email">Email</option></select></label>
          </div>
          {newTpl.channel === "email" && <label className="field"><span>Subject (optional)</span><input value={newTpl.subject||""} onChange={(e)=>setNewTpl({...newTpl, subject:e.target.value})} maxLength={255} /></label>}
          <label className="field"><span>Message Content (required)</span><textarea rows={10} value={newTpl.body||""} onChange={(e)=>setNewTpl({...newTpl, body:e.target.value})} placeholder="Hi {{CONTACT_NAME}}, here is an update from {{COMPANY_NAME}} 🎉" /></label>
          <div className="tpl-insert-row"><b className="sub-label">Dynamic variables</b>{TEMPLATE_VARIABLES.map((v)=><button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoNewTemplate(v)}>{v}</button>)}</div>
          <div className="tpl-insert-row"><b className="sub-label">Emojis</b>{QUICK_EMOJIS.map((emoji)=><button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoNewTemplate(emoji)} aria-label={`Insert ${emoji}`}>{emoji}</button>)}</div>
          <small className="muted">Variables are replaced per recipient by the existing personalization engine. WhatsApp templates stay plain text; emojis and *formatting* are preserved.</small>
          <div className="button-row"><button className="primary-button" type="submit" disabled={newTplBusy}><Save size={14}/> {newTplBusy ? "Saving..." : "Save Template"}</button><button className="secondary-button" type="button" onClick={()=>setNewTpl(null)}>Cancel</button></div>
        </form>
      </div></div>)}
      {studioEdit && (<div className="modal-overlay" onClick={()=>setStudioEdit(null)}><div className="modal-content template-editor-modal" onClick={(e)=>e.stopPropagation()}>
        <div className="modal-header"><h2>Edit template</h2><button className="icon-button" onClick={()=>setStudioEdit(null)} aria-label="Close"><X size={20}/></button></div>
        <div className="modal-body">
          <div className="form-row">
            <label>Template name<input value={studioEdit.name||""} onChange={(e)=>setStudioEdit({...studioEdit, name:e.target.value})} maxLength={128} /></label>
            <label>Channel<select value={studioEdit.channel||"email"} onChange={(e)=>setStudioEdit({...studioEdit, channel:e.target.value})}><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></label>
            <label>Category<select value={studioEdit.category||""} onChange={(e)=>setStudioEdit({...studioEdit, category:e.target.value})}><option value="">General</option>{[...new Set([...MANUAL_TEMPLATE_CATEGORIES, studioEdit.category].filter(Boolean))].map((cat)=><option key={cat} value={cat}>{cat}</option>)}</select></label>
          </div>
          {(studioEdit.channel||"email") === "email" && <label className="field"><span>Subject</span><input value={studioEdit.subject||""} onChange={(e)=>setStudioEdit({...studioEdit, subject:e.target.value})} /></label>}
          <label className="field"><span>Message body</span><textarea rows={14} value={studioEdit.body||""} onChange={(e)=>setStudioEdit({...studioEdit, body:e.target.value})} /></label>
          <div className="tpl-insert-row"><b className="sub-label">Dynamic variables</b>{TEMPLATE_VARIABLES.map((v)=><button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoStudioEdit(v)}>{v}</button>)}</div>
          <div className="tpl-insert-row"><b className="sub-label">Emojis</b>{QUICK_EMOJIS.map((emoji)=><button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={()=>insertIntoStudioEdit(emoji)} aria-label={`Insert ${emoji}`}>{emoji}</button>)}</div>
          <small className="muted">Placeholders such as {"{{contact_name}}"}, {"{{company_name}}"}, {"{{product_name}}"} and {"{{order_number}}"} are filled automatically per recipient. Missing values are flagged before sending. WhatsApp must remain plain text.</small>
          {studioEdit.is_user_created === false && <small className="muted">Predefined library template - use Duplicate to create an editable copy. The original is preserved.</small>}
          <div className="button-row"><button className="primary-button" onClick={saveStudioTemplate} disabled={cBusy || studioEdit.is_user_created === false}><Save size={14}/> Save template</button><button className="secondary-button" onClick={()=>setStudioEdit(null)}>Cancel</button></div>
        </div>
      </div></div>)}
    </div>
  );
}

