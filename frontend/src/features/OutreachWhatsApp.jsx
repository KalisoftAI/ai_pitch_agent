import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3, Check, CheckCircle, Clock, Copy, Database, Eye, FileDown, Link2, Loader2, Mail, MessageCircle,
  Phone, PlugZap, QrCode, RefreshCw, Send, ShieldCheck, Smartphone, UploadCloud, Users, Wifi, WifiOff, X,
} from "lucide-react";
import QRCode from "qrcode";
import { normalizePhone } from "../validation";

const API = "/api/outreach-whatsapp";
const WA_API = "/api/whatsapp";
const readToken = () => sessionStorage.getItem("sales_token") || "";

async function request(path, options = {}, base = API) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = { ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, { ...options, headers });
  if (response.status === 401) {
    sessionStorage.removeItem("sales_token");
    window.dispatchEvent(new Event("auth-expired"));
  }
  if (!response.ok) {
    let message = "Request failed";
    try { message = (await response.json()).detail || message; } catch { /* response may not be JSON */ }
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }
  return response.status === 204 ? null : response.json();
}
const wa = (path, options = {}) => request(path, options, WA_API);

const emptyTemplate = { name: "", category: "general", body: "", variables: [] };
const MEDIA_TYPES = ["text", "image", "document", "video", "audio"];
// Guided "template -> recipients -> connection -> review -> results" workflow.
const FLOW_STEPS = [
  ["template", "Select template"], ["contacts", "Select contacts"],
  ["connection", "WhatsApp connection"], ["review", "Message review"], ["results", "Sending results"],
];
const FLOW_VARIABLES = ["{{CONTACT_NAME}}", "{{COMPANY_NAME}}", "{{PRODUCT_NAME}}", "{{PHONE}}", "{{ORDER_NUMBER}}"];
const FLOW_EMOJIS = ["😀", "👍", "🎉", "📦", "✅", "🙏", "📞", "💼", "🚀", "⭐"];

function statusTone(ok, warn = false) {
  if (ok) return "success";
  if (warn) return "warn";
  return "neutral";
}

function Badge({ tone = "neutral", children }) {
  return <span className={`wa-badge ${tone}`}>{children}</span>;
}

export function OutreachWhatsApp({ onNotice, handoff }) {
  const [status, setStatus] = useState(null);
  const [waStatus, setWaStatus] = useState(null);
  const [integration, setIntegration] = useState("existing");
  const [integrationBusy, setIntegrationBusy] = useState(false);
  const [config, setConfig] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [rates, setRates] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [pendingContacts, setPendingContacts] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [templateForm, setTemplateForm] = useState(emptyTemplate);
  const [editingTemplate, setEditingTemplate] = useState(0);
  const [preview, setPreview] = useState(null);
  const [rateForm, setRateForm] = useState({ product_id: "", rate: "", effective_date: "", unit: "kg", notes: "" });
  const [campaignForm, setCampaignForm] = useState({ name: "", template_id: "", contact_ids: [], rate_ids: [] });
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);

  // Baileys / composer state
  const [baileysStatus, setBaileysStatus] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [qrImage, setQrImage] = useState("");
  const [qrBusy, setQrBusy] = useState(false);
  const [composer, setComposer] = useState({ to: "", type: "text", message: "", caption: "", mediaName: "", mediaMime: "", mediaData: "" });
  const [sendBusy, setSendBusy] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkJob, setBulkJob] = useState(null);
  const [bulkForm, setBulkForm] = useState({ contacts: "", message: "", delayMs: 3000 });
  const pollRef = useRef(null);

  // --- Guided template send workflow (additive; existing composer/campaigns untouched) ---
  const [flowStep, setFlowStep] = useState("template");
  const [flowTemplate, setFlowTemplate] = useState(null);
  const [flowMessage, setFlowMessage] = useState("");
  const [flowTemplates, setFlowTemplates] = useState([]);
  const [flowContacts, setFlowContacts] = useState([]);
  const [flowSelected, setFlowSelected] = useState(() => new Set());
  const [flowManual, setFlowManual] = useState("");
  const [flowGroup, setFlowGroup] = useState("");
  const [flowBusy, setFlowBusy] = useState(false);
  const [flowError, setFlowError] = useState("");
  const [flowDispatch, setFlowDispatch] = useState(null);
  const [flowPreviewOpen, setFlowPreviewOpen] = useState(false);

  const notifyError = (error) => onNotice?.({ type: "error", text: error?.message || "WhatsApp action failed" });
  const notifySuccess = (text) => onNotice?.({ type: "success", text });

  const loadAll = async () => {
    setBusy(true);
    try {
      const [s, t, r, c, p, camp, dash, cfg, waS, integ] = await Promise.all([
        request("/status").catch(() => null),
        request("/templates"),
        request("/rates"),
        request("/contacts?approved=true"),
        request("/contacts?approved=false"),
        request("/campaigns"),
        request("/dashboard"),
        request("/../admin/config-status").catch(() => null),
        wa("/status").catch(() => null),
        wa("/integration").catch(() => null),
      ]);
      setStatus(s);
      setTemplates(Array.isArray(t) ? t : []);
      setRates(Array.isArray(r?.items) ? r.items : Array.isArray(r) ? r : []);
      setContacts(Array.isArray(c) ? c : []);
      setPendingContacts(Array.isArray(p) ? p : []);
      setCampaigns(Array.isArray(camp) ? camp : []);
      setDashboard(dash || null);
      setConfig(cfg || null);
      setWaStatus(waS || null);
      const selected = integ?.integration || waS?.selected_integration || s?.selected_integration || "existing";
      setIntegration(selected);
      setCampaignForm((form) => ({ ...form, template_id: form.template_id || String((Array.isArray(t) ? t : []).find((row) => row.status === "approved")?.id || "") }));
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const refreshBaileys = async (showQr = false) => {
    try {
      const [s, q] = await Promise.all([
        wa("/baileys/status").catch((e) => ({ error: e.message, connected: false })),
        showQr ? wa("/baileys/qr").catch((e) => ({ qr: null, message: e.message })) : Promise.resolve(null),
      ]);
      setBaileysStatus(s || null);
      if (q !== null) setQrData(q || null);
      return { s, q };
    } catch (error) {
      setBaileysStatus({ error: error.message, connected: false });
      return { s: null, q: null };
    }
  };

  useEffect(() => { loadAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    const makeQr = async () => {
      const value = qrData?.qr;
      if (!value) { if (active) setQrImage(""); return; }
      try {
        const url = await QRCode.toDataURL(value, { margin: 1, width: 280, color: { dark: "#163d24", light: "#ffffff" } });
        if (active) setQrImage(url);
      } catch {
        if (active) setQrImage("");
      }
    };
    makeQr();
    return () => { active = false; };
  }, [qrData?.qr]);

  useEffect(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (integration !== "baileys") return undefined;
    refreshBaileys(true);
    pollRef.current = setInterval(async () => {
      const { s } = await refreshBaileys(false);
      const connected = Boolean(s?.connected);
      if (!connected) await refreshBaileys(true);
    }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [integration]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!bulkJob?.id || !["queued", "running", "cancelling"].includes(bulkJob.status)) return undefined;
    const t = setInterval(async () => {
      try {
        const job = await wa(`/baileys/jobs/${bulkJob.id}`);
        setBulkJob(job);
      } catch { /* keep last state */ }
    }, 3000);
    return () => clearInterval(t);
  }, [bulkJob?.id, bulkJob?.status]);

  const selectIntegration = async (next) => {
    if (next === integration) return;
    setIntegrationBusy(true);
    try {
      await wa("/integration", { method: "POST", body: JSON.stringify({ integration: next }) });
      setIntegration(next);
      const latest = await wa("/status").catch(() => null);
      if (latest) setWaStatus(latest);
      notifySuccess(`Active integration set to ${next === "baileys" ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}`);
    } catch (error) {
      notifyError(error);
    } finally {
      setIntegrationBusy(false);
    }
  };

  const approvedTemplates = useMemo(() => templates.filter((row) => row.status === "approved"), [templates]);
  const approvedRates = useMemo(() => rates.filter((row) => row.status === "approved"), [rates]);
  const selectedRateIds = useMemo(() => (campaignForm.rate_ids || []).map(Number).filter(Boolean), [campaignForm.rate_ids]);
  const selectedContactIds = useMemo(() => (campaignForm.contact_ids || []).map(Number).filter(Boolean), [campaignForm.contact_ids]);

  const saveTemplate = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const path = editingTemplate ? `/templates/${editingTemplate}` : "/templates";
      const method = editingTemplate ? "PATCH" : "POST";
      await request(path, { method, body: JSON.stringify(templateForm) });
      setTemplateForm(emptyTemplate);
      setEditingTemplate(0);
      notifySuccess(editingTemplate ? "Template updated" : "Template saved");
      await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };

  const editTemplate = (template) => { setEditingTemplate(template.id); setTemplateForm({ name: template.name, category: template.category || "general", body: template.body, variables: template.variables || [] }); };
  const approveTemplate = async (id) => { try { await request(`/templates/${id}/approve`, { method: "POST" }); notifySuccess("Template approved"); await loadAll(); } catch (error) { notifyError(error); } };
  const previewTemplate = async (id) => { try { setPreview(await request(`/templates/${id}/preview`, { method: "POST", body: JSON.stringify({ rate_ids: selectedRateIds }) })); } catch (error) { notifyError(error); } };

  const submitRate = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      await request("/rates", { method: "POST", body: JSON.stringify({ ...rateForm, product_id: Number(rateForm.product_id), rate: Number(rateForm.rate) }) });
      setRateForm({ product_id: "", rate: "", effective_date: "", unit: "kg", notes: "" });
      notifySuccess("Rate submitted for approval"); await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };
  const reviewRate = async (id, decision) => { try { await request(`/rates/${id}/review`, { method: "POST", body: JSON.stringify({ decision }) }); notifySuccess(`Rate ${decision}`); await loadAll(); } catch (error) { notifyError(error); } };
  const approveContact = async (id) => { try { await request(`/contacts/${id}/approve`, { method: "POST" }); notifySuccess("Contact approved for marketing"); await loadAll(); } catch (error) { notifyError(error); } };

  const toggleId = (key, id) => {
    setCampaignForm((form) => {
      const values = form[key].map(Number);
      return { ...form, [key]: (values.includes(id) ? values.filter((value) => value !== id) : [...values, id]).map(String) };
    });
  };

  const createCampaign = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const campaign = await request("/campaigns", { method: "POST", body: JSON.stringify({ ...campaignForm, template_id: Number(campaignForm.template_id), rate_ids: selectedRateIds, contact_ids: selectedContactIds }) });
      notifySuccess(`Campaign created with ${campaign.total} recipients`);
      setSelectedCampaign(await request(`/campaigns/${campaign.id}`));
      await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };
  const campaignAction = async (id, action) => {
    setBusy(true);
    try {
      const result = await request(`/campaigns/${id}/${action}`, { method: "POST" });
      notifySuccess(action === "approve" ? "Campaign approved" : `Sent ${result.sent || 0}, failed ${result.failed || 0}`);
      setSelectedCampaign(await request(`/campaigns/${id}`));
      await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };

  const importFiles = async (event) => {
    event.preventDefault();
    if (!files.length) { notifyError(new Error("Choose one or more ZIP/PDF files")); return; }
    setBusy(true);
    try {
      const body = new FormData();
      files.forEach((file) => body.append("files", file));
      const result = await request("/import/sales-data", { method: "POST", body });
      notifySuccess(`Imported ${result.created} new and ${result.updated} existing contacts`);
      setFiles([]); await loadAll();
    } catch (error) { notifyError(error); } finally { setBusy(false); }
  };

  const connectBaileys = async () => { setQrBusy(true); try { await refreshBaileys(true); notifySuccess("QR/status refreshed. Scan with WhatsApp if a QR is shown."); } catch (e) { notifyError(e); } finally { setQrBusy(false); } };
  const resetBaileysSession = async () => {
    if (!window.confirm("Clear Baileys session and generate a new QR?")) return;
    setQrBusy(true);
    try { await wa("/baileys/session/clear", { method: "POST" }); setQrImage(""); setQrData(null); await refreshBaileys(true); notifySuccess("Baileys session cleared. Scan the new QR."); }
    catch (e) { notifyError(e); } finally { setQrBusy(false); }
  };

  const onComposerFile = async (file) => {
    if (!file) { setComposer((c) => ({ ...c, mediaName: "", mediaMime: "", mediaData: "" })); return; }
    const reader = new FileReader();
    reader.onload = () => setComposer((c) => ({ ...c, mediaName: file.name, mediaMime: file.type || "application/octet-stream", mediaData: String(reader.result || "") }));
    reader.readAsDataURL(file);
  };

  const verifyNumber = async () => {
    if (!composer.to.trim()) { notifyError(new Error("Enter a phone number first")); return; }
    setCheckBusy(true); setCheckResult(null);
    try {
      const result = await wa("/baileys/numbers/check", { method: "POST", body: JSON.stringify({ number: composer.to.trim() }) });
      setCheckResult(result);
      notifySuccess(result?.exists ? "Number is available on WhatsApp" : "Number check completed");
    } catch (e) { notifyError(e); setCheckResult({ error: e.message }); } finally { setCheckBusy(false); }
  };

  const sendComposerMessage = async (event) => {
    event.preventDefault();
    setSendBusy(true); setSendResult(null);
    try {
      const to = composer.to.trim();
      if (!to) throw new Error("Recipient phone number is required");
      let result;
      if (integration === "baileys") {
        const payload = { to };
        if (composer.type === "text") {
          payload.message = composer.message;
        } else {
          if (!composer.mediaData) throw new Error("Select a media file for this message type");
          payload.message = composer.caption || composer.message || "";
          payload.media = { type: composer.type, source: "base64", value: composer.mediaData, mimetype: composer.mediaMime, fileName: composer.mediaName, caption: composer.caption || composer.message || "" };
        }
        result = await wa("/baileys/messages/send", { method: "POST", body: JSON.stringify(payload) });
      } else {
        if (composer.type !== "text") throw new Error("Existing integration currently supports text messages in this screen. Switch to Baileys for media.");
        result = await wa("/send", { method: "POST", body: JSON.stringify({ to, text: composer.message, integration: "existing" }) });
      }
      setSendResult(result);
      notifySuccess("Message sent successfully");
      setComposer((c) => ({ ...c, message: "", caption: "", mediaName: "", mediaMime: "", mediaData: "" }));
      await loadAll();
    } catch (e) { notifyError(e); setSendResult({ error: e?.message || "Send failed" }); } finally { setSendBusy(false); }
  };

  const startBaileysBulk = async (event) => {
    event.preventDefault();
    setBulkBusy(true); setBulkResult(null);
    try {
      const contactsList = bulkForm.contacts.split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean);
      if (!contactsList.length) throw new Error("Enter at least one recipient number");
      if (!bulkForm.message.trim()) throw new Error("Message is required");
      const result = await wa("/baileys/messages/bulk", { method: "POST", body: JSON.stringify({ contacts: contactsList, message: bulkForm.message, delayMs: Number(bulkForm.delayMs || 3000) }) });
      setBulkResult(result);
      setBulkJob({ id: result?.jobId || result?.job?.id, status: result?.status || "queued", total: result?.total || contactsList.length, sent: 0, failed: 0 });
      notifySuccess("Bulk job created");
    } catch (e) { notifyError(e); } finally { setBulkBusy(false); }
  };
  const cancelBulkJob = async () => {
    if (!bulkJob?.id) return;
    try { await wa(`/baileys/jobs/${bulkJob.id}/cancel`, { method: "POST" }); notifySuccess("Cancel requested"); } catch (e) { notifyError(e); }
  };

  const totals = dashboard?.totals || {};
  const products = Array.from(new Map(approvedRates.map((rate) => [rate.product_id, rate.product_name])).entries());
  const existingGateway = waStatus?.gateway || status?.existing?.gateway || status?.gateway || {};
  const existingEnabled = waStatus?.enabled ?? status?.enabled ?? settingsEnabled(status);
  const baileysGateway = waStatus?.baileys?.gateway || status?.baileys?.gateway || baileysStatus || {};
  const baileysConnected = Boolean(baileysGateway?.connected ?? baileysStatus?.connected);
  const selectedBaileys = integration === "baileys";
  const jobProgress = bulkJob?.total ? Math.round(((Number(bulkJob.sent || 0) + Number(bulkJob.failed || 0)) / Number(bulkJob.total)) * 100) : 0;

  // ----- Guided workflow: template -> contacts -> connection -> review -> results -----
  const loadFlowTemplates = async () => {
    try {
      const rows = await request("/templates?channel=whatsapp", {}, "/api");
      setFlowTemplates(Array.isArray(rows) ? rows : []);
    } catch { /* keep previous list */ }
  };
  const loadFlowContacts = async () => {
    try {
      const [contactsRows, marketingRows] = await Promise.all([
        request("/contacts?limit=500", {}, "/api").catch(() => []),
        request("/marketing-companies?limit=250", {}, "/api").catch(() => []),
      ]);
      const rows = [];
      (Array.isArray(contactsRows) ? contactsRows : []).forEach((c) => {
        const phone = normalizePhone(c.phone || c.purchase_contact_phone || "");
        if (!phone) return;
        rows.push({ key: `c-${c.id}`, contact_id: c.id, name: c.name || c.company || "", company: c.company || "", phone, email: c.email || "", category: c.intent || c.domain || "", source: "contacts" });
      });
      (Array.isArray(marketingRows) ? marketingRows : []).forEach((c) => {
        const phone = normalizePhone(c.phone || "");
        if (!phone) return;
        rows.push({ key: `m-${c.id}`, contact_id: null, name: c.contact_name || c.company || "", company: c.company || "", phone, email: c.email || "", category: c.category || "", source: "marketing_companies" });
      });
      setFlowContacts(rows);
    } catch { /* keep previous list */ }
  };
  useEffect(() => { loadFlowTemplates(); loadFlowContacts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A "Send" click on a WhatsApp template card lands here with the template.
  useEffect(() => {
    if (!handoff?.template) return;
    const t = handoff.template;
    setFlowTemplate({ id: t.id, name: t.name, body: t.body || "", category: t.category || "", channel: t.channel || "whatsapp" });
    setFlowMessage(t.body || "");
    setComposer((c) => ({ ...c, message: t.body || "" })); // existing composer is prepared too
    setFlowStep("template");
    setFlowDispatch(null);
    setFlowError("");
    notifySuccess(`Template "${t.name}" loaded. Review, select recipients and confirm before sending.`);
  }, [handoff?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const flowInsert = (text) => setFlowMessage((value) => `${value || ""}${text}`);
  const flowChangeTemplate = (id) => {
    const t = flowTemplates.find((row) => String(row.id) === String(id));
    if (!t) return;
    setFlowTemplate({ id: t.id, name: t.name, body: t.body || "", category: t.category || "", channel: t.channel || "whatsapp" });
    setFlowMessage(t.body || "");
    setComposer((c) => ({ ...c, message: t.body || "" }));
    notifySuccess(`Template changed to "${t.name}".`);
  };
  const flowToggleRecipient = (key) => setFlowSelected((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const flowToggleGroup = (group) => {
    setFlowGroup(group);
    setFlowSelected((prev) => {
      const next = new Set(prev);
      const rows = flowContacts.filter((c) => !group || c.category === group);
      const allOn = rows.length > 0 && rows.every((c) => next.has(c.key));
      rows.forEach((c) => { if (allOn) next.delete(c.key); else next.add(c.key); });
      return next;
    });
  };
  const flowValidPhone = (digits) => digits.length >= 11 && digits.length <= 15 && !digits.startsWith("0");
  const flowRecipients = useMemo(() => {
    const picked = flowContacts.filter((c) => flowSelected.has(c.key)).map((c) => ({
      contact_id: c.contact_id, name: c.name, company: c.company, phone: c.phone, email: c.email, category: c.category,
    }));
    const manual = String(flowManual || "").split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean).map((v) => ({
      contact_id: null, name: "", company: "", phone: normalizePhone(v), email: "", category: "manual",
    }));
    const out = [];
    const seen = new Set();
    [...picked, ...manual].forEach((r) => {
      if (r.phone && !seen.has(r.phone)) { seen.add(r.phone); out.push(r); }
    });
    return out;
  }, [flowSelected, flowContacts, flowManual]);
  const flowInvalid = useMemo(() => {
    const bad = flowContacts.filter((c) => flowSelected.has(c.key) && !flowValidPhone(c.phone)).map((c) => c.phone);
    String(flowManual || "").split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean).forEach((v) => {
      if (!flowValidPhone(normalizePhone(v))) bad.push(v);
    });
    return bad;
  }, [flowSelected, flowContacts, flowManual]); // eslint-disable-line react-hooks/exhaustive-deps
  const flowRender = (text, row) => {
    if (!row) return String(text || ""); // placeholders stay visible until contact data exists
    const values = {
      CONTACT_NAME: row.name || row.company || "there",
      COMPANY_NAME: row.company || "your organization",
      PRODUCT_NAME: "Kalika Enterprises packaging",
      PHONE: row.phone || "",
      ORDER_NUMBER: "",
    };
    return String(text || "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, key) => {
      const value = values[key.toUpperCase()];
      return value ? value : match;
    });
  };
  const flowPreviewText = flowRender(flowMessage, flowRecipients[0] || null);
  const flowConnectionLabel = selectedBaileys
    ? (baileysConnected ? "WhatsApp Web (Baileys) - Connected" : "WhatsApp Web (Baileys) - Disconnected")
    : (existingGateway?.available ? "Existing WhatsApp - Online" : "Existing WhatsApp - Offline");
  const flowValidate = () => {
    if (!flowTemplate) { setFlowError("Select a template first."); return false; }
    if (!String(flowMessage || "").trim()) { setFlowError("Message content is required."); return false; }
    if (!flowRecipients.length) { setFlowError("Select at least one recipient."); return false; }
    if (flowInvalid.length) {
      setFlowError(`Invalid phone numbers (use country code, 11-15 digits): ${flowInvalid.slice(0, 6).join(", ")}`);
      return false;
    }
    setFlowError("");
    return true;
  };
  const flowGoConnection = () => { if (flowValidate()) setFlowStep("connection"); };
  const flowGoReview = () => { if (flowValidate()) setFlowStep("review"); };
  const flowSend = async () => {
    if (!window.confirm(`Send "${flowTemplate?.name || "message"}" to ${flowRecipients.length} recipient(s) via ${selectedBaileys ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}? This cannot be undone.`)) return;
    setFlowBusy(true); setFlowError("");
    try {
      const result = await wa("/template-dispatch", {
        method: "POST",
        body: JSON.stringify({
          template_id: flowTemplate?.id, template_name: flowTemplate?.name || "Custom message",
          message: flowMessage, recipients: flowRecipients, integration,
        }),
      });
      setFlowDispatch(result);
      setFlowStep("results");
      notifySuccess(`Sent ${result.sent} of ${result.total}; ${result.failed} failed.`);
    } catch (e) { setFlowError(e.message); notifyError(e); }
    finally { setFlowBusy(false); }
  };
  const flowRefresh = async () => {
    if (!flowDispatch?.campaign_id) return;
    setFlowBusy(true);
    try { setFlowDispatch(await wa(`/template-dispatch/${flowDispatch.campaign_id}`)); }
    catch (e) { notifyError(e); } finally { setFlowBusy(false); }
  };
  const flowRetry = async () => {
    if (!flowDispatch?.campaign_id) return;
    setFlowBusy(true); setFlowError("");
    try {
      const result = await wa(`/template-dispatch/${flowDispatch.campaign_id}/retry`, { method: "POST" });
      setFlowDispatch(result);
      notifySuccess(`Retry finished: ${result.sent} sent, ${result.failed} failed. Already-sent messages were not repeated.`);
    } catch (e) { setFlowError(e.message); notifyError(e); } finally { setFlowBusy(false); }
  };
  const flowReconnect = async () => {
    setQrBusy(true);
    try {
      await refreshBaileys(true);
      connectBaileys();
      notifySuccess("Reconnect requested. Scan the refreshed QR if the session is offline.");
    } catch (e) { notifyError(e); } finally { setQrBusy(false); }
  };
  const flowGroups = Array.from(new Set(flowContacts.map((c) => c.category).filter(Boolean)));

  return (
    <section className="panel studio-panel outreach-whatsapp">
      <div className="panel-heading">
        <div>
          <div className="section-kicker">OUTREACH / WHATSAPP AUTOMATION</div>
          <h3>WhatsApp integration workspace</h3>
          <p className="muted">Choose an integration, connect your account, and manage outreach messages from one place. Existing Meta/Wechaty and Baileys QR sessions stay independent.</p>
        </div>
        <div className="button-row">
          <button className="secondary-button" onClick={loadAll} disabled={busy}><RefreshCw size={14}/> Refresh</button>
          <button className="primary-button" onClick={async ()=>{ try{ setBusy(true); await request('/bootstrap',{method:'POST'}); notifySuccess('Sample templates and rates are ready'); await loadAll(); } catch(e){ notifyError(e);} finally{ setBusy(false);} }} disabled={busy}><SparklesIcon/> Bootstrap samples</button>
        </div>
      </div>

      <div className="wa-kpi-grid">
        <div className="wa-kpi"><small>Connection</small><b style={{fontSize:16}}>{selectedBaileys ? (baileysConnected ? "Connected" : "Offline") : (existingGateway?.available ? "Online" : "Offline")}</b><span>{selectedBaileys ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}</span></div>
        <div className="wa-kpi"><small>Messages Sent</small><b>{totals.sent || 0}</b><span>campaign messages sent</span></div>
        <div className="wa-kpi"><small>Pending</small><b>{totals.pending || (campaigns.filter(c=>c.status==="pending_review"||c.status==="approved").length) || 0}</b><span>review/queued campaigns</span></div>
        <div className="wa-kpi"><small>Failed</small><b>{totals.failed || 0}</b><span>delivery failures recorded</span></div>
      </div>

      <div className="wa-divider" />
      <div className="wa-section-title">
        <div>
          <h4>Template send workflow</h4>
          <p>Select a template, choose recipients, check the connection, then review and confirm before sending.</p>
        </div>
        <Badge tone={flowTemplate ? "success" : "neutral"}>{flowTemplate ? flowTemplate.name : "No template selected"}</Badge>
      </div>
      <div className="wa-flow-steps" role="tablist" aria-label="Template send steps">
        {FLOW_STEPS.map(([key, label], index) => (
          <button key={key} type="button" role="tab" aria-selected={flowStep === key} className={`wa-flow-step ${flowStep === key ? "active" : ""}`} onClick={() => setFlowStep(key)}>
            <span>{index + 1}</span>{label}
          </button>
        ))}
      </div>
      {flowError && <div className="wa-status-banner error">{flowError}</div>}

      {flowStep === "template" && (
        <div className="wa-card wa-stack">
          <div className="wa-detail-grid">
            <div><small>Selected template</small><b>{flowTemplate?.name || "None - choose below"}</b></div>
            <div><small>Channel</small><b>WhatsApp</b></div>
            <div><small>Category</small><b>{flowTemplate?.category || "General"}</b></div>
            <div><small>Variables in message</small><b>{FLOW_VARIABLES.filter((v) => String(flowMessage || "").includes(v)).join(", ") || "None"}</b></div>
          </div>
          <label className="wa-form"><span>Change template</span>
            <select value={flowTemplate?.id || ""} onChange={(e) => flowChangeTemplate(e.target.value)} aria-label="Change WhatsApp template">
              <option value="">-- choose a WhatsApp template --</option>
              {flowTemplates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.category || "General"})</option>)}
            </select>
          </label>
          <label className="wa-form"><span>Message (edit before sending)</span>
            <textarea rows={7} value={flowMessage} onChange={(e) => setFlowMessage(e.target.value)} placeholder="Load a template or type a message. Placeholders stay until contact data is available." />
          </label>
          <div className="tpl-insert-row"><b className="sub-label">Insert variable</b>{FLOW_VARIABLES.map((v) => <button key={v} type="button" className="ts-chip tpl-insert-chip" onClick={() => flowInsert(v)}>{v}</button>)}</div>
          <div className="tpl-insert-row"><b className="sub-label">Insert emoji</b>{FLOW_EMOJIS.map((emoji) => <button key={emoji} type="button" className="ts-chip tpl-insert-chip" onClick={() => flowInsert(emoji)} aria-label={`Insert ${emoji}`}>{emoji}</button>)}</div>
          <div className="wa-inline-actions">
            <button type="button" className="secondary-button" onClick={() => setFlowPreviewOpen(!flowPreviewOpen)}><Eye size={14}/> {flowPreviewOpen ? "Hide preview" : "Preview message"}</button>
            <button type="button" className="primary-button" onClick={flowGoConnection} disabled={!flowTemplate || !flowMessage.trim()}><Users size={14}/> Select contacts</button>
          </div>
          {flowPreviewOpen && <div className="wa-preview-box"><div className="wa-bubble">{flowMessage || "No message yet"}</div><small className="muted">Placeholders are preserved until contact data is available; the backend replaces them per recipient when sending.</small></div>}
        </div>
      )}

      {flowStep === "contacts" && (
        <div className="wa-card wa-stack">
          <div className="wa-inline-actions">
            <button type="button" className="secondary-button" onClick={loadFlowContacts}><RefreshCw size={14}/> Refresh contacts</button>
            <span className="muted">{flowRecipients.length} selected · {flowInvalid.length} invalid</span>
          </div>
          <div className="tpl-insert-row"><b className="sub-label">Contact groups</b>
            <button type="button" className={`ts-chip ${!flowGroup ? "active" : ""}`} onClick={() => flowToggleGroup("")}>All groups</button>
            {flowGroups.slice(0, 12).map((group) => <button key={group} type="button" className={`ts-chip ${flowGroup === group ? "active" : ""}`} onClick={() => flowToggleGroup(group)}>{group}</button>)}
          </div>
          <div className="wa-recipient-list">
            {flowContacts.filter((c) => !flowGroup || c.category === flowGroup).slice(0, 200).map((c) => (
              <label key={c.key} className={`wa-recipient-row ${flowSelected.has(c.key) ? "selected" : ""}`}>
                <input type="checkbox" checked={flowSelected.has(c.key)} onChange={() => flowToggleRecipient(c.key)} />
                <span><b>{c.name || c.company || c.phone}</b><small>{c.company} · {c.phone} · {c.category || c.source}</small></span>
              </label>
            ))}
            {!flowContacts.length && <small className="muted">No contacts with phone numbers loaded yet.</small>}
          </div>
          <label className="wa-form"><span>Manual phone numbers (one per line or comma-separated, with country code)</span>
            <textarea rows={4} value={flowManual} onChange={(e) => setFlowManual(e.target.value)} placeholder={"919876543210\n919812345678"} />
          </label>
          {flowInvalid.length > 0 && <div className="wa-status-banner error">Invalid numbers: {flowInvalid.slice(0, 8).join(", ")}. Use 11-15 digits including country code.</div>}
          <div className="wa-inline-actions">
            <button type="button" className="secondary-button" onClick={() => setFlowStep("template")}>Back</button>
            <button type="button" className="primary-button" onClick={flowGoConnection}><PlugZap size={14}/> Continue to connection</button>
          </div>
        </div>
      )}

      {flowStep === "connection" && (
        <div className="wa-card wa-stack">
          <div className="wa-detail-grid">
            <div><small>Active integration</small><b>{selectedBaileys ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}</b></div>
            <div><small>Connection status</small><b>{flowConnectionLabel}</b></div>
            <div><small>Connected WhatsApp number</small><b>{selectedBaileys ? (baileysGateway?.me?.id || baileysGateway?.me?.number || "Not connected") : "Managed by existing gateway"}</b></div>
            <div><small>Session</small><b>{selectedBaileys ? (baileysGateway?.connection || "—") : (existingGateway?.available ? "Online" : "Offline")}</b></div>
          </div>
          {selectedBaileys && !baileysConnected && (
            <div className="wa-qr-wrap" style={{ maxWidth: 320 }}>
              <div className="wa-detail-label">QR code</div>
              {qrImage ? <img className="wa-qr-image" src={qrImage} alt="WhatsApp QR code" /> : <div className="wa-qr-placeholder">No QR available yet. Click Connect WhatsApp.</div>}
            </div>
          )}
          <div className="wa-inline-actions">
            <button type="button" className="secondary-button" onClick={() => setFlowStep("contacts")}>Back</button>
            <button type="button" className="primary-button" onClick={connectBaileys} disabled={qrBusy}><QrCode size={14}/> Connect WhatsApp</button>
            <button type="button" className="secondary-button" onClick={() => refreshBaileys(true)} disabled={qrBusy}><RefreshCw size={14}/> Refresh Status</button>
            <button type="button" className="secondary-button" onClick={flowReconnect} disabled={qrBusy}>Reconnect</button>
            <button type="button" className="secondary-button" onClick={flowGoReview}><Eye size={14}/> Review message</button>
          </div>
          <div className="wa-help">Integration options and the QR panel below are unchanged; this step only surfaces their live status.</div>
        </div>
      )}

      {flowStep === "review" && (
        <div className="wa-card wa-stack">
          <div className="wa-detail-grid">
            <div><small>Template name</small><b>{flowTemplate?.name || "Custom message"}</b></div>
            <div><small>Total recipient count</small><b>{flowRecipients.length}</b></div>
            <div><small>WhatsApp connection status</small><b>{flowConnectionLabel}</b></div>
            <div><small>Channel</small><b>WhatsApp</b></div>
          </div>
          <div><b className="sub-label">Selected recipients</b>
            <div className="outreach-chip-row">
              {flowRecipients.length ? flowRecipients.slice(0, 20).map((r) => <span key={r.phone} className="outreach-chip">{r.name || r.phone} · {r.phone}</span>) : <span className="muted">None selected</span>}
              {flowRecipients.length > 20 && <span className="outreach-chip">+{flowRecipients.length - 20} more</span>}
            </div>
          </div>
          <div><b className="sub-label">Final message preview</b><div className="wa-preview-box"><div className="wa-bubble">{flowPreviewText || "No message"}</div></div></div>
          {selectedBaileys && !baileysConnected && <div className="wa-status-banner info">WhatsApp Web is disconnected. Connect and scan the QR before sending.</div>}
          <div className="wa-inline-actions">
            <button type="button" className="secondary-button" onClick={() => setFlowStep("connection")}>Back</button>
            <button type="button" className="secondary-button" onClick={() => setFlowStep("template")}><EditIcon/> Edit Message</button>
            <button type="button" className="primary-button" onClick={flowSend} disabled={flowBusy}><Send size={14}/> {flowBusy ? "Sending..." : "Send Messages"}</button>
          </div>
        </div>
      )}

      {flowStep === "results" && (
        <div className="wa-card wa-stack">
          {flowDispatch ? <>
            <div className="wa-job-grid">
              <div><small>Total selected</small><b>{flowDispatch.total}</b></div>
              <div><small>Successfully sent</small><b>{flowDispatch.sent}</b></div>
              <div><small>Failed</small><b>{flowDispatch.failed}</b></div>
              <div><small>Pending</small><b>{flowDispatch.pending}</b></div>
            </div>
            <div className="wa-inline-actions">
              <button type="button" className="secondary-button" onClick={() => setFlowStep("review")}>Back</button>
              <button type="button" className="secondary-button" onClick={flowRefresh} disabled={flowBusy}><RefreshCw size={14}/> Refresh results</button>
              {flowDispatch.failed > 0 && <button type="button" className="primary-button" onClick={flowRetry} disabled={flowBusy}><RefreshCw size={14}/> Retry failed</button>}
            </div>
            <div><b className="sub-label">Recipient-wise sending status</b>
              <div className="wa-recipient-list">
                {(flowDispatch.results || []).map((r) => (
                  <div key={r.id} className="wa-recipient-row">
                    <span><b>{r.contact_name || r.phone}</b><small>{r.phone} · {r.status}{r.error ? ` · ${r.error}` : ""}</small></span>
                    <Badge tone={r.status === "sent" ? "success" : r.status === "failed" ? "error" : "warn"}>{r.status}</Badge>
                  </div>
                ))}
              </div>
            </div>
            <div className="wa-help">Retry re-sends only failed/pending recipients. Already-sent messages are never repeated (stable idempotency keys).</div>
          </> : <div className="empty-state"><p>No sending results yet.</p><small>Review and confirm a send to see per-recipient status.</small></div>}
        </div>
      )}
      <div className="wa-divider" />

      <div className="wa-section-title">
        <div>
          <h4>WhatsApp Integration</h4>
          <p>Choose how you want to connect and send WhatsApp messages.</p>
        </div>
        {integrationBusy && <span className="muted"><Loader2 size={14} className="spin"/> Saving selection...</span>}
      </div>

      <div className="wa-integration-grid">
        <button type="button" className={`wa-integration-card ${integration === "existing" ? "selected" : ""}`} onClick={() => selectIntegration("existing")}>
          <div className="wa-integration-head">
            <div style={{display:"flex",gap:12}}>
              <div className="wa-integration-icon"><PlugZap size={18}/></div>
              <div>
                <div className="section-kicker">INTEGRATION 1</div>
                <h4>Existing WhatsApp</h4>
              </div>
            </div>
            <Badge tone={integration === "existing" ? "success" : "neutral"}>{integration === "existing" ? <><CheckCircle size={12}/> Selected</> : "Select"}</Badge>
          </div>
          <p>Connect using the existing Meta WhatsApp Cloud API / Wechaty gateway.</p>
          <div className="wa-meta-list">
            <span><b>Type:</b> Meta Cloud / Wechaty gateway</span>
            <span><b>Status:</b> {existingGateway?.available ? "Connected/available" : (existingEnabled ? "Configured but offline" : "Disabled / not configured")}</span>
            <span><b>Gateway:</b> {waStatus?.gateway_url || status?.existing?.gateway_url || "Not available"}</span>
          </div>
          <div className="wa-inline-actions"><span className="secondary-button" style={{pointerEvents:"none"}}>Use Existing Integration</span></div>
        </button>

        <button type="button" className={`wa-integration-card ${integration === "baileys" ? "selected" : ""}`} onClick={() => selectIntegration("baileys")}>
          <div className="wa-integration-head">
            <div style={{display:"flex",gap:12}}>
              <div className="wa-integration-icon"><QrCode size={18}/></div>
              <div>
                <div className="section-kicker">INTEGRATION 2</div>
                <h4>WhatsApp Web (Baileys)</h4>
              </div>
            </div>
            <Badge tone={integration === "baileys" ? "success" : "neutral"}>{integration === "baileys" ? <><CheckCircle size={12}/> Selected</> : "Select"}</Badge>
          </div>
          <p>Connect your WhatsApp account by scanning a QR code.</p>
          <div className="wa-meta-list">
            <span><b>Auth:</b> QR-based WhatsApp Web session</span>
            <span><b>Status:</b> {baileysConnected ? "Connected" : (baileysGateway?.available === false ? "Disconnected / unavailable" : "Not connected")}</span>
            <span><b>Number:</b> {baileysGateway?.me?.name || baileysGateway?.me?.id || "Not connected"}</span>
          </div>
          <div className="wa-inline-actions"><span className="secondary-button" style={{pointerEvents:"none"}}>Use WhatsApp Web</span></div>
        </button>
      </div>

      <div className="wa-connection-panel">
        <div className="wa-connection-head">
          <div>
            <h4>{selectedBaileys ? "WhatsApp Web connection" : "Existing integration connection"}</h4>
            <p className="muted" style={{margin:0}}>{selectedBaileys ? "Manage the Baileys QR session used by the backend sidecar." : "Current Meta/Wechaty gateway configuration and health."}</p>
          </div>
          <Badge tone={selectedBaileys ? (baileysConnected ? "success" : (baileysGateway?.available ? "warn" : "error")) : (existingGateway?.available ? "success" : (existingEnabled ? "warn" : "error"))}>
            {selectedBaileys ? (baileysConnected ? "Connected" : (baileysGateway?.error ? "Error" : "Disconnected")) : (existingGateway?.available ? "Connected" : (existingEnabled ? "Disconnected" : "Not Configured"))}
          </Badge>
        </div>

        {!selectedBaileys && (
          <div className="wa-connection-grid">
            <div className="wa-detail-grid">
              <div><small>Connection status</small><b>{existingGateway?.available ? "Online" : "Offline"}</b></div>
              <div><small>Enabled</small><b>{String(existingEnabled)}</b></div>
              <div><small>Gateway URL</small><b>{waStatus?.gateway_url || status?.existing?.gateway_url || "—"}</b></div>
              <div><small>Provider</small><b>{existingGateway?.provider || "meta-cloud / wechaty"}</b></div>
              <div style={{gridColumn:"1 / -1"}}><small>Configuration / Error</small><b>{existingGateway?.error || (existingEnabled ? "Configured in backend settings" : "WhatsApp is disabled or missing configuration")}</b></div>
            </div>
            <div className="wa-muted-card">
              <b style={{display:"block", color:"var(--ink)", marginBottom:6}}>Existing integration preserved</b>
              Campaign sends and the `/api/whatsapp/send` flow continue to use the existing Meta/Wechaty integration when this option is selected. No Baileys settings are mixed into this view.
            </div>
          </div>
        )}

        {selectedBaileys && (
          <div className="wa-connection-grid">
            <div>
              {!baileysConnected ? (
                <div className="wa-stack">
                  <div className="wa-muted-card">
                    <b style={{display:"block", color:"var(--ink)", marginBottom:6}}>Connect Your WhatsApp</b>
                    Scan the QR code using WhatsApp on your mobile device to connect your account. The session is managed by the backend Baileys sidecar.
                  </div>
                  <div className="wa-detail-grid">
                    <div><small>API URL</small><b>{waStatus?.baileys?.api_url || status?.baileys?.api_url || "Not configured"}</b></div>
                    <div><small>Session</small><b>{baileysGateway?.connection || "disconnected"}</b></div>
                    <div style={{gridColumn:"1 / -1"}}><small>Status / Error</small><b>{baileysGateway?.error || qrData?.message || "Waiting for QR/authentication"}</b></div>
                  </div>
                  <div className="wa-inline-actions">
                    <button className="primary-button" onClick={connectBaileys} disabled={qrBusy}><QrCode size={14}/> {qrBusy ? "Refreshing..." : "Connect WhatsApp"}</button>
                    <button className="secondary-button" onClick={() => refreshBaileys(true)} disabled={qrBusy}><RefreshCw size={14}/> Refresh status</button>
                  </div>
                </div>
              ) : (
                <div className="wa-stack">
                  <div className="wa-detail-grid">
                    <div><small>Connected</small><b>Yes</b></div>
                    <div><small>Account</small><b>{baileysGateway?.me?.name || "WhatsApp Web"}</b></div>
                    <div><small>Number / ID</small><b>{baileysGateway?.me?.id || "Available"}</b></div>
                    <div><small>Active jobs</small><b>{baileysGateway?.activeJobs ?? 0}</b></div>
                  </div>
                  <div className="wa-inline-actions">
                    <button className="secondary-button" onClick={() => refreshBaileys(true)} disabled={qrBusy}><RefreshCw size={14}/> Refresh</button>
                    <button className="secondary-button" onClick={resetBaileysSession} disabled={qrBusy}><WifiOff size={14}/> Reset session</button>
                  </div>
                </div>
              )}
            </div>

            <div className="wa-qr-wrap">
              <div className="wa-detail-label">QR code</div>
              {qrImage ? <img className="wa-qr-image" src={qrImage} alt="WhatsApp QR code" /> : <div className="wa-qr-placeholder">{baileysConnected ? "Connected. No QR required." : (qrBusy ? "Loading QR..." : "No QR available yet. Click Connect WhatsApp.")}</div>}
              <div className="wa-help" style={{textAlign:"center"}}>
                {baileysConnected ? "Session is active. Reset only if you need to link a different phone." : "Open WhatsApp on your phone → Linked devices → Link a device → scan this QR."}
              </div>
              {!baileysConnected && <button className="secondary-button" onClick={connectBaileys} disabled={qrBusy}><RefreshCw size={14}/> Refresh QR</button>}
            </div>
          </div>
        )}
      </div>

      <div className="wa-divider" />
      <div className="wa-section-title">
        <div>
          <h4>Message composer</h4>
          <p>Send a real message through the selected integration. Baileys supports media payloads; existing integration uses the current text send endpoint.</p>
        </div>
        <Badge tone={selectedBaileys ? "success" : "neutral"}>{selectedBaileys ? "Using Baileys" : "Using Existing Integration"}</Badge>
      </div>

      <div className="wa-composer-grid">
        <form className="wa-card wa-stack" onSubmit={sendComposerMessage}>
          <label className="wa-form"><span>Recipient number</span>
            <input value={composer.to} onChange={(e) => setComposer({ ...composer, to: e.target.value })} placeholder="e.g. 919876543210" />
          </label>
          <div className="wa-help">Use country code. Baileys will normalize the JID server-side; existing gateway uses its configured format.</div>

          <div>
            <div className="wa-detail-label">Message type</div>
            <div className="wa-segmented">
              {MEDIA_TYPES.map((type) => (
                <button key={type} type="button" className={composer.type === type ? "active" : ""} onClick={() => setComposer({ ...composer, type })}>{type}</button>
              ))}
            </div>
            {!selectedBaileys && composer.type !== "text" && <div className="wa-status-banner info">Existing integration send is text-only in this screen. Select WhatsApp Web (Baileys) for media.</div>}
          </div>

          <label className="wa-form"><span>{composer.type === "text" ? "Message" : "Caption / message"}</span>
            <textarea rows={composer.type === "text" ? 6 : 4} value={composer.type === "text" ? composer.message : composer.caption} onChange={(e) => setComposer({ ...composer, [composer.type === "text" ? "message" : "caption"]: e.target.value })} placeholder={composer.type === "text" ? "Type your WhatsApp message..." : "Optional caption"} />
          </label>
          {composer.type === "text" && <div className="wa-help">{composer.message.length} characters</div>}

          {composer.type !== "text" && (
            <div className="wa-stack">
              <label className="wa-form"><span>Media file</span>
                <input type="file" accept={composer.type === "image" ? "image/*" : composer.type === "video" ? "video/*" : composer.type === "audio" ? "audio/*" : "*/*"} onChange={(e) => onComposerFile(e.target.files?.[0])} />
              </label>
              {composer.mediaData && (
                <div className="wa-preview-box">
                  <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}>
                    <small className="muted">{composer.mediaName || "Selected media"}</small>
                    <button type="button" className="secondary-button" onClick={() => setComposer((c) => ({ ...c, mediaName: "", mediaMime: "", mediaData: "" }))}>Remove</button>
                  </div>
                  {composer.type === "image" && <img src={composer.mediaData} alt="Selected media preview" />}
                </div>
              )}
            </div>
          )}

          <div className="wa-inline-actions">
            <button type="button" className="secondary-button" onClick={verifyNumber} disabled={checkBusy || !selectedBaileys}><Phone size={14}/> {checkBusy ? "Checking..." : "Verify Number"}</button>
            <button type="submit" className="primary-button" disabled={sendBusy}><Send size={14}/> {sendBusy ? "Sending..." : "Send Message"}</button>
          </div>
          {!selectedBaileys && <div className="wa-help">Number verification uses the Baileys sidecar endpoint; switch to Baileys to verify numbers before sending.</div>}

          {checkResult && (
            <div className={`wa-status-banner ${checkResult?.error ? "error" : (checkResult?.exists ? "success" : "info")}`}>
              {checkResult?.error ? checkResult.error : (checkResult?.exists ? `Number is on WhatsApp (${checkResult?.jid || checkResult?.number || composer.to})` : "Number was checked. No WhatsApp account was confirmed for this value.")}
            </div>
          )}
          {sendResult && (
            <div className={`wa-status-banner ${sendResult?.error ? "error" : "success"}`}>
              {sendResult?.error ? sendResult.error : `Message sent. ID: ${sendResult?.id || sendResult?.messageId || "N/A"}${sendResult?.status ? ` • Status: ${sendResult.status}` : ""}`}
            </div>
          )}
        </form>

        <div className="wa-card wa-stack">
          <div className="panel-heading" style={{padding:0}}><div><div className="section-kicker">DELIVERY CONTEXT</div><h4>Selected integration details</h4></div></div>
          <div className="wa-detail-grid">
            <div><small>Active integration</small><b>{selectedBaileys ? "WhatsApp Web (Baileys)" : "Existing WhatsApp"}</b></div>
            <div><small>Connection</small><b>{selectedBaileys ? (baileysConnected ? "Connected" : "Disconnected") : (existingGateway?.available ? "Online" : "Offline")}</b></div>
            <div><small>Text sending</small><b>Supported</b></div>
            <div><small>Media sending</small><b>{selectedBaileys ? "Supported (Baileys)" : "Not in this screen"}</b></div>
          </div>
          <div className="wa-muted-card">
            <b style={{display:"block", color:"var(--ink)", marginBottom:6}}>Safety / behavior</b>
            API keys are never exposed to the browser. The frontend calls backend `/api/whatsapp/*` endpoints only. Provider selection is explicit and does not auto-fallback.
          </div>
          <div className="wa-muted-card">
            <b style={{display:"block", color:"var(--ink)", marginBottom:6}}>Bulk messaging</b>
            Existing campaign/bulk workflow below is preserved. A Baileys bulk job panel is also available and uses the Baileys API when selected.
          </div>
        </div>
      </div>

      <div className="wa-divider" />
      <div className="wa-section-title">
        <div>
          <h4>Bulk messaging & campaigns</h4>
          <p>Existing outreach campaigns are preserved. For Baileys, you can also start a direct bulk job with progress tracking.</p>
        </div>
      </div>

      {selectedBaileys && (
        <div className="wa-card" style={{marginBottom:12}}>
          <div className="panel-heading" style={{padding:0, marginBottom:10}}>
            <div><div className="section-kicker">BAILEYS BULK JOB</div><h4>Send bulk WhatsApp messages</h4></div>
            <Badge tone={baileysConnected ? "success" : "warn"}>{baileysConnected ? "Baileys connected" : "Baileys not connected"}</Badge>
          </div>
          <form className="wa-grid" onSubmit={startBaileysBulk}>
            <label className="wa-form"><span>Recipients (one per line or comma-separated)</span>
              <textarea rows={6} value={bulkForm.contacts} onChange={(e) => setBulkForm({ ...bulkForm, contacts: e.target.value })} placeholder={"919876543210\n919812345678"} />
            </label>
            <div className="wa-stack">
              <label className="wa-form"><span>Message</span>
                <textarea rows={5} value={bulkForm.message} onChange={(e) => setBulkForm({ ...bulkForm, message: e.target.value })} placeholder="Bulk message..." />
              </label>
              <label className="wa-form"><span>Delay (ms)</span>
                <input type="number" min="1000" step="500" value={bulkForm.delayMs} onChange={(e) => setBulkForm({ ...bulkForm, delayMs: e.target.value })} />
              </label>
              <div className="wa-help">Uses backend Baileys bulk endpoint (`/api/whatsapp/baileys/messages/bulk`). No API key is exposed in the browser.</div>
              <div className="wa-inline-actions">
                <button className="primary-button" disabled={bulkBusy}><Send size={14}/> {bulkBusy ? "Starting..." : "Start Bulk Job"}</button>
                {bulkJob?.id && <button type="button" className="secondary-button" onClick={cancelBulkJob}>Cancel Job</button>}
              </div>
            </div>
          </form>
          {bulkResult?.error && <div className="wa-status-banner error">{bulkResult.error}</div>}
          {bulkJob?.id && (
            <div style={{marginTop:12}}>
              <div className="wa-inline-actions" style={{justifyContent:"space-between"}}>
                <b style={{fontSize:13}}>Job {bulkJob.id}</b>
                <Badge tone={bulkJob.status === "completed" ? "success" : (bulkJob.status === "failed" ? "error" : "warn")}>{bulkJob.status || "queued"}</Badge>
              </div>
              <div className="wa-progress"><span style={{width:`${Math.max(0, Math.min(100, jobProgress))}%`}} /></div>
              <div className="wa-job-grid">
                <div><small>Total</small><b>{bulkJob.total || 0}</b></div>
                <div><small>Sent</small><b>{bulkJob.sent || 0}</b></div>
                <div><small>Failed</small><b>{bulkJob.failed || 0}</b></div>
                <div><small>Pending</small><b>{Math.max(0, Number(bulkJob.total || 0) - Number(bulkJob.sent || 0) - Number(bulkJob.failed || 0))}</b></div>
              </div>
              {Array.isArray(bulkJob.failedContacts) && bulkJob.failedContacts.length > 0 && (
                <div className="wa-status-banner error">Failed recipients: {bulkJob.failedContacts.slice(0, 8).join(", ")}{bulkJob.failedContacts.length > 8 ? "…" : ""}</div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="wa-grid">
        <div className="wa-card">
          <div className="panel-heading"><div><div className="section-kicker">SALES DATA</div><h4>Import chats &amp; catalogues</h4></div></div>
          <form onSubmit={importFiles}>
            <input type="file" multiple accept=".zip,.pdf,.xlsx,.xls,.csv,.json,.vcf" onChange={(event) => setFiles(Array.from(event.target.files || []))} />
            <p className="muted">ZIP exports and PDF catalogues are stored as unapproved sources until a person reviews them.</p>
            <button className="primary-button" disabled={busy}><UploadCloud size={14}/> Import sales data</button>
          </form>
        </div>

        <div className="wa-card">
          <div className="panel-heading"><div><div className="section-kicker">DAILY RATES</div><h4>Submit a rate</h4></div></div>
          <form onSubmit={submitRate} className="wa-form">
            <label>Product
              <select value={rateForm.product_id} onChange={(event) => setRateForm({ ...rateForm, product_id: event.target.value })} required>
                <option value="">Select product</option>
                {products.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                {rates.map((rate) => <option key={`all-${rate.id}`} value={rate.product_id}>{rate.product_name || `Product ${rate.product_id}`}</option>)}
              </select>
            </label>
            <label>Rate (INR / kg)<input type="number" min="1" step="0.01" value={rateForm.rate} onChange={(event) => setRateForm({ ...rateForm, rate: event.target.value })} required /></label>
            <label>Effective date<input type="date" value={rateForm.effective_date} onChange={(event) => setRateForm({ ...rateForm, effective_date: event.target.value })} /></label>
            <label>Notes<input value={rateForm.notes} onChange={(event) => setRateForm({ ...rateForm, notes: event.target.value })} /></label>
            <button className="primary-button" disabled={busy}><Send size={14}/> Submit for approval</button>
          </form>
          <div className="wa-list">
            {rates.slice(0, 12).map((rate) => (
              <div key={rate.id} className="wa-row">
                <span><b>{rate.product_name || `Product ${rate.product_id}`}</b><small>₹{rate.rate}/{rate.unit} • {rate.effective_date} • {rate.status}</small></span>
                {rate.status === "pending" && <span className="button-row"><button className="secondary-button" onClick={() => reviewRate(rate.id, "approved")}>Approve</button><button className="secondary-button" onClick={() => reviewRate(rate.id, "rejected")}>Reject</button></span>}
              </div>
            ))}
            {!rates.length && <small className="muted">No rates yet. Bootstrap samples or submit a rate.</small>}
          </div>
        </div>

        <div className="wa-card">
          <div className="panel-heading"><div><div className="section-kicker">SMART TEMPLATES</div><h4>Template studio</h4></div></div>
          <form onSubmit={saveTemplate} className="wa-form">
            <label>Name<input value={templateForm.name} onChange={(event) => setTemplateForm({ ...templateForm, name: event.target.value })} required /></label>
            <label>Category<input value={templateForm.category} onChange={(event) => setTemplateForm({ ...templateForm, category: event.target.value })} /></label>
            <label>Message body<textarea rows="6" value={templateForm.body} onChange={(event) => setTemplateForm({ ...templateForm, body: event.target.value })} placeholder="Namaste {name} ji, today's rate for {product} is {rate}. Catalogue: {catalog_url}" required /></label>
            <div className="button-row">
              <button className="primary-button" disabled={busy}><Check size={14}/> {editingTemplate ? "Update" : "Save draft"}</button>
              {editingTemplate && <button type="button" className="secondary-button" onClick={() => { setEditingTemplate(0); setTemplateForm(emptyTemplate); }}>Cancel</button>}
            </div>
          </form>
          <div className="wa-list">
            {templates.map((template) => (
              <div key={template.id} className="wa-row">
                <span><b>{template.name}</b><small>{template.status} • v{template.version} • {template.category}</small></span>
                <span className="button-row">
                  <button className="secondary-button" onClick={() => editTemplate(template)}><EditIcon/></button>
                  <button className="secondary-button" onClick={() => previewTemplate(template.id)}><Eye size={14}/></button>
                  {template.status !== "approved" && <button className="secondary-button" onClick={() => approveTemplate(template.id)}>Approve</button>}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="wa-card">
          <div className="panel-heading"><div><div className="section-kicker">CONTACT APPROVAL</div><h4>Sales contacts</h4></div></div>
          <div className="wa-list">
            {pendingContacts.slice(0, 10).map((contact) => (
              <div key={contact.id} className="wa-row">
                <span><b>{contact.company || contact.contact_name || contact.phone}</b><small>{contact.phone} • {contact.segment || "new"} • {contact.source || "import"}</small></span>
                <button className="secondary-button" onClick={() => approveContact(contact.id)}>Approve</button>
              </div>
            ))}
            {!pendingContacts.length && <small className="muted">No pending contacts. Imported sales data appears here for review.</small>}
          </div>
          <div className="wa-subhead"><Users size={14}/> Approved contacts ({contacts.length})</div>
          <div className="wa-list">
            {contacts.slice(0, 8).map((contact) => (
              <label key={contact.id} className="wa-check">
                <input type="checkbox" checked={selectedContactIds.includes(contact.id)} onChange={() => toggleId("contact_ids", contact.id)} />
                <span><b>{contact.company || contact.phone}</b><small>{contact.phone}</small></span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="wa-grid wa-grid-bottom">
        <div className="wa-card">
          <div className="panel-heading"><div><div className="section-kicker">CAMPAIGN BUILDER</div><h4>Create &amp; approve</h4></div></div>
          <form onSubmit={createCampaign} className="wa-form">
            <label>Campaign name<input value={campaignForm.name} onChange={(event) => setCampaignForm({ ...campaignForm, name: event.target.value })} placeholder="Daily rate blast" required /></label>
            <label>Template
              <select value={campaignForm.template_id} onChange={(event) => setCampaignForm({ ...campaignForm, template_id: event.target.value })} required>
                <option value="">Select approved template</option>
                {approvedTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </label>
            <div className="wa-subhead">Approved rates to include</div>
            <div className="wa-list compact">
              {approvedRates.map((rate) => (
                <label key={rate.id} className="wa-check">
                  <input type="checkbox" checked={selectedRateIds.includes(rate.id)} onChange={() => toggleId("rate_ids", rate.id)} />
                  <span><b>{rate.product_name || rate.product_id}</b><small>₹{rate.rate}/{rate.unit}</small></span>
                </label>
              ))}
              {!approvedRates.length && <small className="muted">Approve a rate before creating a campaign.</small>}
            </div>
            <button className="primary-button" disabled={busy || !approvedTemplates.length}><MessageCircle size={14}/> Create review campaign</button>
          </form>

          {selectedCampaign && (
            <div className="wa-preview">
              <div className="wa-subhead"><BarChart3 size={14}/> {selectedCampaign.name} • {selectedCampaign.status}</div>
              <div className="button-row">
                {selectedCampaign.status === "pending_review" && <button className="primary-button" onClick={() => campaignAction(selectedCampaign.id, "approve")}>Approve campaign</button>}
                {selectedCampaign.status === "approved" && <button className="primary-button" onClick={() => campaignAction(selectedCampaign.id, "send")}>Send WhatsApp</button>}
              </div>
              {selectedCampaign.messages?.slice(0, 6).map((message) => (
                <details key={message.id} className="wa-message">
                  <summary>{message.company || message.name} • {message.status}</summary>
                  <pre>{message.rendered_body}</pre>
                  <div className="wa-links">
                    {message.links?.catalog && <a href={message.links.catalog} target="_blank" rel="noreferrer">Catalogue link</a>}
                    {message.links?.profile && <a href={message.links.profile} target="_blank" rel="noreferrer">Profile link</a>}
                  </div>
                </details>
              ))}
            </div>
          )}
        </div>

        <div className="wa-card">
          <div className="panel-heading"><div><div className="section-kicker">TRACKING</div><h4>Campaign results</h4></div></div>
          <div className="wa-list">
            {campaigns.map((campaign) => (
              <button key={campaign.id} className={`wa-row selectable ${selectedCampaign?.id === campaign.id ? "active" : ""}`} onClick={async () => setSelectedCampaign(await request(`/campaigns/${campaign.id}`))}>
                <span><b>{campaign.name}</b><small>{campaign.status} • {campaign.sent_count}/{campaign.total} sent • {campaign.read_count} read</small></span>
                <span className="outreach-chip">{campaign.delivered_count} delivered</span>
              </button>
            ))}
            {!campaigns.length && <small className="muted">No campaigns yet.</small>}
          </div>

          {preview && (
            <div className="wa-preview">
              <div className="wa-subhead"><Eye size={14}/> Template preview</div>
              <pre>{preview.rendered_body}</pre>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function SparklesIcon() { return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z"/><path d="M19 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1Z"/></svg>; }
function EditIcon() { return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>; }

function settingsEnabled(status){ return Boolean(status?.enabled); }
