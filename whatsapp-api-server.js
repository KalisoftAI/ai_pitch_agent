/**
 * WhatsApp Send API - reference server for WHATSAPP_API_SPEC.md
 *
 * No new dependencies: Node's built-in `http` + the project's existing
 * `@whiskeysockets/baileys`. Uses the SAME send semantics as index.js,
 * bulkMessage.js and bulkReplySystem.js:
 *
 *   sock.sendMessage(`${number}@s.whatsapp.net`, { text } | { image, caption })
 *
 * Run:  npm run api
 *       node whatsapp-api-server.js
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  delay,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Config (see WHATSAPP_API_SPEC.md §6)
// ---------------------------------------------------------------------------
const CONFIG = {
  port: Number(process.env.PORT || 3001),
  apiKey: process.env.API_KEY || '',
  authDir: path.resolve(__dirname, process.env.AUTH_DIR || 'auth_info_baileys'),
  mediaRoot: path.resolve(__dirname, process.env.MEDIA_ROOT || 'data'),
  allowLocalPaths: process.env.ALLOW_LOCAL_PATHS !== 'false',
  webhookUrl: process.env.WEBHOOK_URL || '',
  sendDelayMs: Math.max(1000, Number(process.env.SEND_DELAY_MS || 3000)),
  maxRetries: Number(process.env.MAX_SEND_RETRIES || 2),
  maxBodyBytes: Number(process.env.MAX_BODY_BYTES || 25 * 1024 * 1024),
  maxReconnectAttempts: Number(process.env.MAX_RECONNECT_ATTEMPTS || 5),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  // Auth backend: 'file' (default, useMultiFileAuthState) or 'gcs'
  // (Cloud Run: persistent auth objects, singleton lease, idempotency store).
  authBackend: process.env.AUTH_BACKEND || 'file',
  gcsBucket: process.env.GCS_AUTH_BUCKET || '',
  gcsPrefix: process.env.GCS_AUTH_PREFIX || 'whatsapp/auth',
  instanceId: process.env.INSTANCE_ID || crypto.randomUUID(),
};

// Baileys' MIMETYPE_MAP defaults (lib/Utils/messages.js)
const DEFAULT_MIMETYPE = {
  image: 'image/jpeg',
  video: 'video/mp4',
  document: 'application/pdf',
  audio: 'audio/ogg; codecs=opus',
  sticker: 'image/webp',
};
const CAPTION_TYPES = new Set(['image', 'video', 'document']);

// Silences Baileys' pino logger. `child()` is mandatory (Baileys calls it).
const silentLogger = {
  level: 'silent',
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  fatal: () => {},
  child: () => silentLogger,
};

// ---------------------------------------------------------------------------
// Runtime state
// ---------------------------------------------------------------------------
const runtime = {
  sock: null,
  connection: 'connecting',
  me: null,
  qr: null,
  lastDisconnect: null,
  startedAt: Date.now(),
  reconnectAttempts: 0,
  baileysVersion: null,
  jobs: new Map(),
  sentMessageIds: new Map(), // key.id -> { jid, jobId }
  gcsAuth: null,             // populated when AUTH_BACKEND=gcs
  shuttingDown: false,
};

class ApiError extends Error {
  constructor(code, message, status = 400, retryable = false, details = undefined) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.details = details;
  }
}

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

// ---------------------------------------------------------------------------
// Webhooks (optional)
// ---------------------------------------------------------------------------
async function emit(type, data) {
  if (!CONFIG.webhookUrl) return;
  const body = JSON.stringify({ id: crypto.randomUUID(), type, timestamp: new Date().toISOString(), data });
  const headers = { 'content-type': 'application/json' };
  if (CONFIG.apiKey) {
    headers['x-webhook-signature'] = crypto.createHmac('sha256', CONFIG.apiKey).update(body).digest('hex');
  }
  try {
    await fetch(CONFIG.webhookUrl, { method: 'POST', headers, body, signal: AbortSignal.timeout(5000) });
  } catch (err) {
    log(`⚠️  webhook ${type} failed: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// WhatsApp connection lifecycle
// ---------------------------------------------------------------------------
async function connect() {
  log('🔌 Initializing WhatsApp connection...');
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
    runtime.baileysVersion = version;
  } catch (err) {
    log(`⚠️  Could not fetch latest Baileys version, using library default: ${err.message}`);
  }

  let state, saveCreds;
  if (CONFIG.authBackend === 'gcs') {
    // Lazy import so local 'file' mode needs no GCS SDK / credentials.
    const { createGcsAuthBackend } = await import('./baileys_gcs_auth.mjs');
    if (!runtime.gcsAuth) {
      runtime.gcsAuth = await createGcsAuthBackend({
        bucket: CONFIG.gcsBucket,
        prefix: CONFIG.gcsPrefix,
        instanceId: CONFIG.instanceId,
      });
    }
    ({ state, saveCreds } = runtime.gcsAuth);
  } else {
    ({ state, saveCreds } = await useMultiFileAuthState(CONFIG.authDir));
  }
  const sock = makeWASocket({
    auth: state,
    version,
    logger: silentLogger,
    printQRInTerminal: false,
    browser: ['WhatsApp Send API', 'Chrome', '1.0.0'],
    markOnlineOnConnect: true,
    syncFullHistory: false,
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 60000,
    keepAliveIntervalMs: 10000,
    emitOwnEvents: false,
    getMessage: async () => undefined,
  });

  runtime.sock = sock;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      runtime.qr = qr;
      console.log('\n📱 Scan the QR code below to log in:');
      qrcode.generate(qr, { small: true });
      emit('qr', { qr }).catch(() => {});
    }

    if (connection === 'open') {
      runtime.connection = 'open';
      runtime.qr = null;
      runtime.reconnectAttempts = 0;
      runtime.me = sock.user
        ? { id: sock.user.id, name: sock.user.name || null, number: String(sock.user.id || '').split(':')[0] }
        : null;
      log('✅ Connected to WhatsApp');
      emit('connection.update', { connection: 'open', me: runtime.me }).catch(() => {});
    }

    if (connection === 'close') {
      runtime.connection = 'close';
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const reason = lastDisconnect?.error?.data?.reason;
      runtime.lastDisconnect = { statusCode: statusCode ?? null, reason: reason ?? null };
      log(`⚠️  Connection closed (status=${statusCode}, reason=${reason || 'unknown'})`);
      emit('connection.update', { connection: 'close', ...runtime.lastDisconnect }).catch(() => {});

      const loggedOut = statusCode === DisconnectReason.loggedOut;
      if (loggedOut) {
        log('❌ Logged out. Call POST /api/session/clear then scan the new QR.');
        return;
      }
      // A 408 is just an unscanned QR expiring (~30s). Keep generating fresh QR
      // codes indefinitely instead of burning the finite reconnect budget.
      const timedOut = statusCode === DisconnectReason.timedOut;
      if (timedOut) runtime.qr = null;
      if (timedOut || runtime.reconnectAttempts < CONFIG.maxReconnectAttempts) {
        const backoff = Math.min(1000 * 2 ** runtime.reconnectAttempts, 30000);
        if (!timedOut) runtime.reconnectAttempts++;
        setTimeout(() => connect().catch((err) => log('❌ Reconnect failed:', err.message)), backoff);
      } else {
        log('❌ Max reconnection attempts reached. Restart the server.');
      }
    }
  });

  // Delivery / read receipts
  sock.ev.on('message-receipt.update', (updates) => {
    for (const { key, receipt } of updates) {
      const meta = runtime.sentMessageIds.get(key.id);
      emit('message.status', {
        messageId: key.id,
        jid: key.remoteJid || meta?.jid || null,
        jobId: meta?.jobId || null,
        status: receipt.type, // 'delivery' | 'read' | 'played' ...
        receiptUserJid: receipt.userJid,
        timestamp: new Date().toISOString(),
      }).catch(() => {});
    }
  });

  // Inbound messages / campaign responses
  sock.ev.on('messages.upsert', (m) => {
    if (m.type !== 'notify') return;
    for (const msg of m.messages || []) {
      if (!msg.message || msg.key?.fromMe) continue;
      const from = msg.key.remoteJid;
      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        (msg.message.imageMessage ? '[Image]' :
          msg.message.videoMessage ? '[Video]' :
            msg.message.audioMessage ? '[Audio]' :
              msg.message.documentMessage ? '[Document]' : '[Media]');
      emit('message.received', {
        messageId: msg.key.id,
        from,
        participant: msg.key.participant || null,
        isGroup: Boolean(from?.endsWith('@g.us')),
        text,
        timestamp: new Date().toISOString(),
      }).catch(() => {});
    }
  });

  return sock;
}

function assertConnected() {
  if (!runtime.sock || runtime.connection !== 'open') {
    throw new ApiError('NOT_CONNECTED', 'WhatsApp session is not open. Check GET /api/status and GET /api/qr.', 503, true);
  }
}

// ---------------------------------------------------------------------------
// Number normalization (mirrors bulkMessage.js sanitizer + validation)
// ---------------------------------------------------------------------------
function normalizeJid(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new ApiError('INVALID_TO', '"to" must be a non-empty string', 400);
  }
  const value = input.trim();
  if (value.includes('@')) {
    if (/^\d{5,}@g\.us$/.test(value) || /^\d{7,15}@(s\.whatsapp\.net|lid)$/.test(value)) return value;
    throw new ApiError('INVALID_TO', `Unsupported JID: ${value}`, 400);
  }
  const digits = value.replace(/[^0-9]/g, '');
  if (digits.length < 11 || digits.length > 15) {
    throw new ApiError('INVALID_NUMBER', 'Number must be full international format without "+" (e.g. 919876543210), 11-15 digits', 422);
  }
  return `${digits}@s.whatsapp.net`;
}

/**
 * USync's LID protocol returns attrs.val, which may be a bare LID user,
 * "<user>@lid" or "<user>:<device>@lid". Normalise to a Baileys send JID.
 */
function lidJidFrom(value) {
  if (!value || typeof value !== 'string') return null;
  const user = String(value).trim().split('@')[0].split(':')[0];
  if (!/^\d{5,}$/.test(user)) return null;
  return `${user}@lid`;
}

/**
 * Since Dec 2026 WhatsApp rejects prekey/usync IQs for phone-number (PN) JIDs
 * with `<error code="400" text="bad-request"/>`. `onWhatsApp()` uses the USync
 * LID protocol, so use the returned LID JID for sending when available.
 */
function resolveSendJid(pnJid, verification, forcePn) {
  if (forcePn || !pnJid.endsWith('@s.whatsapp.net')) return pnJid;
  const candidate =
    lidJidFrom(verification?.lid) ||
    (String(verification?.jid || '').endsWith('@lid') ? lidJidFrom(verification.jid) : null);
  return candidate || pnJid;
}

// ---------------------------------------------------------------------------
// Media resolution -> Baileys WAMediaUpload (Buffer | { url })
// ---------------------------------------------------------------------------
function resolveMedia(media) {
  if (!media) return null;
  if (typeof media !== 'object' || Array.isArray(media)) {
    throw new ApiError('INVALID_MEDIA', '"media" must be an object', 400);
  }

  const key = media.type || 'image';
  if (!DEFAULT_MIMETYPE[key]) {
    throw new ApiError('UNSUPPORTED_MEDIA_TYPE', `media.type must be one of ${Object.keys(DEFAULT_MIMETYPE).join(', ')}`, 422);
  }

  let source = media.source;
  let value = media.value;
  if (!source) {
    if (media.url) { source = 'url'; value = media.url; }
    else if (media.path) { source = 'path'; value = media.path; }
    else if (media.base64) { source = 'base64'; value = media.base64; }
    else throw new ApiError('INVALID_MEDIA', 'Provide media.source ("url" | "path" | "base64") and media.value', 400);
  }
  if (typeof value !== 'string' || !value) {
    throw new ApiError('INVALID_MEDIA', 'media.value must be a non-empty string', 400);
  }

  let upload;
  let inferredMimetype = null;

  if (source === 'url') {
    if (!/^https?:\/\//i.test(value)) {
      throw new ApiError('INVALID_MEDIA_URL', 'media.source="url" requires an http:// or https:// URL', 422);
    }
    upload = { url: value };
  } else if (source === 'path') {
    if (!CONFIG.allowLocalPaths) {
      throw new ApiError('LOCAL_PATHS_DISABLED', 'Local file paths are disabled on this server (ALLOW_LOCAL_PATHS=false)', 403);
    }
    const resolved = path.resolve(CONFIG.mediaRoot, value);
    // Sandbox: never allow reading outside MEDIA_ROOT
    if (resolved !== CONFIG.mediaRoot && !resolved.startsWith(CONFIG.mediaRoot + path.sep)) {
      throw new ApiError('PATH_OUTSIDE_MEDIA_ROOT', `Local media must live under ${CONFIG.mediaRoot}`, 403);
    }
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      throw new ApiError('MEDIA_NOT_FOUND', `File not found: ${value}`, 404);
    }
    upload = fs.readFileSync(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const EXT_MIME = {
      '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
      '.gif': 'image/gif', '.mp4': 'video/mp4', '.pdf': 'application/pdf',
      '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.opus': 'audio/ogg',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
    inferredMimetype = EXT_MIME[ext] || null;
    if (key === 'document' && !media.fileName) media.fileName = path.basename(resolved);
  } else if (source === 'base64') {
    const match = /^data:([^;,]+)?(;base64)?,/i.exec(value);
    if (match?.[1]) inferredMimetype = match[1];
    const raw = match ? value.slice(match[0].length) : value;
    const buffer = Buffer.from(raw, 'base64');
    if (!buffer.length || buffer.length > CONFIG.maxBodyBytes) {
      throw new ApiError('MEDIA_TOO_LARGE', `Decoded media exceeds ${CONFIG.maxBodyBytes} bytes`, 413);
    }
    upload = buffer;
  } else {
    throw new ApiError('INVALID_MEDIA_SOURCE', 'media.source must be "url" | "path" | "base64"', 422);
  }

  return {
    key,
    upload,
    mimetype: media.mimetype || inferredMimetype || DEFAULT_MIMETYPE[key],
    fileName: media.fileName || null,
    caption: media.caption ?? null,
  };
}

function buildContent(body, resolvedMedia) {
  const message = typeof body.message === 'string' ? body.message : '';
  if (!resolvedMedia) {
    if (!message) throw new ApiError('EMPTY_MESSAGE', 'Provide "message" or "media"', 400);
    return { kind: 'text', content: { text: message } };
  }
  const content = { [resolvedMedia.key]: resolvedMedia.upload, mimetype: resolvedMedia.mimetype };
  if (CAPTION_TYPES.has(resolvedMedia.key)) {
    content.caption = resolvedMedia.caption ?? message ?? '';
  }
  if (resolvedMedia.key === 'document' && resolvedMedia.fileName) {
    content.fileName = resolvedMedia.fileName;
  }
  if (Array.isArray(body.options?.mentions)) content.mentions = body.options.mentions;
  return { kind: resolvedMedia.key, content };
}

function isSessionError(error) {
  const message = String(error?.message || error || '').toLowerCase();
  return /bad mac|connection replaced|session.*corrupt|session.*invalid|failed to decrypt/i.test(message);
}

// ---------------------------------------------------------------------------
// Core send (mirrors index.js sendMessage + bulkMessage.js retry/verify)
// ---------------------------------------------------------------------------
async function sendOne(body, resolvedMedia, jobId = null) {
  // Validate the payload first so 4xx errors are deterministic even while offline.
  const jid = normalizeJid(body.to);
  const { kind, content } = buildContent(body, resolvedMedia);
  assertConnected();

  let verification = null;
  if (body.options?.verifyNumber !== false && jid.endsWith('@s.whatsapp.net')) {
    try {
      [verification] = await runtime.sock.onWhatsApp(jid);
    } catch (err) {
      if (isSessionError(err)) {
        throw new ApiError('SESSION_CORRUPT', 'Session crypto error ("Bad MAC"/decrypt). Clear auth and re-scan QR.', 503, false);
      }
      throw new ApiError(
        'NUMBER_CHECK_FAILED',
        `Unable to verify ${jid} on WhatsApp (code=${err?.data ?? 'n/a'}, text=${err.message})`,
        502,
        true,
        err.message,
      );
    }
    if (!verification?.exists) throw new ApiError('NOT_ON_WHATSAPP', `${jid} is not registered on WhatsApp`, 422);
  }

  // WhatsApp now addresses many accounts by LID; sending to the PN JID triggers
  // a 400 "bad-request" on the encrypt/usync IQ. onWhatsApp() resolves the LID.
  const primaryJid = resolveSendJid(jid, verification, body.options?.usePnJid === true);
  const fallbackJid = primaryJid === jid ? lidJidFrom(verification?.lid) : jid;
  let currentJid = primaryJid;

  const maxRetries = Math.max(0, Math.min(5, Number(body.options?.retries ?? CONFIG.maxRetries)));
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const sent = await runtime.sock.sendMessage(currentJid, content);
      const messageId = sent?.key?.id || null;
      if (messageId) {
        runtime.sentMessageIds.set(messageId, { jid: currentJid, jobId });
        // Bound the receipt-correlation map (oldest entries are useless anyway).
        if (runtime.sentMessageIds.size > 10000) {
          runtime.sentMessageIds.delete(runtime.sentMessageIds.keys().next().value);
        }
      }
      const payload = {
        success: true,
        messageId,
        jid: currentJid,
        type: kind,
        hasMedia: Boolean(resolvedMedia),
        caption: content.caption ?? null,
        timestamp: new Date().toISOString(),
      };
      emit('message.sent', payload).catch(() => {});
      return payload;
    } catch (err) {
      lastError = err;
      const text = String(err?.message || err);
      // Never swallow the original WhatsApp/Baileys error: log it with context.
      log(`❌ sendOne failed: jid=${currentJid} attempt=${attempt + 1} code=${err?.data ?? 'n/a'} text=${text}`);
      if (isSessionError(err)) {
        throw new ApiError('SESSION_CORRUPT', 'Session crypto error ("Bad MAC"/decrypt). Clear auth and re-scan QR.', 503, false, text);
      }
      // bad-request on the PN JID is the LID addressing issue; swap JIDs once.
      if (/bad-request/i.test(text) && fallbackJid && currentJid !== fallbackJid) {
        log(`↔️  retrying with alternate JID ${fallbackJid} (original ${jid})`);
        currentJid = fallbackJid;
      }
      if (attempt < maxRetries) await delay(1000 * (attempt + 1));
    }
  }
  const msg = String(lastError?.message || lastError);
  if (/429|too many/i.test(msg)) {
    throw new ApiError('RATE_LIMITED', msg, 429, true);
  }
  const code = lastError?.data ?? 'n/a';
  throw new ApiError(
    'SEND_FAILED',
    `WhatsApp send failed for ${currentJid} (original ${jid}, code=${code}, text=${msg})`,
    502,
    true,
    `jid=${currentJid}; original=${jid}; code=${code}; text=${msg}`,
  );
}

// ---------------------------------------------------------------------------
// Bulk job queue (sequential, throttled — mirrors bulkMessage.js startSending)
// ---------------------------------------------------------------------------
function createJob(payload) {
  if (!Array.isArray(payload.contacts) || payload.contacts.length === 0) {
    throw new ApiError('INVALID_CONTACTS', '"contacts" must be a non-empty array of numbers/JIDs', 400);
  }
  if (payload.contacts.length > 5000) {
    throw new ApiError('TOO_MANY_CONTACTS', 'Maximum 5000 contacts per job', 413);
  }
  const job = {
    id: crypto.randomUUID(),
    status: 'queued',
    total: payload.contacts.length,
    sent: 0,
    failed: 0,
    current: null,
    createdAt: new Date().toISOString(),
    completedAt: null,
    delayMs: Math.max(CONFIG.sendDelayMs, Number(payload.delayMs || 0)),
    failedContacts: [],
    results: [],
    cancelled: false,
  };
  runtime.jobs.set(job.id, job);
  runJob(job, payload).catch((err) => log('❌ Job crashed:', err.message));
  return job;
}

async function runJob(job, payload) {
  job.status = 'running';
  emit('job.started', publicJob(job)).catch(() => {});
  const resolvedMedia = resolveMedia(payload.media); // prepared ONCE (like the source project)

  for (let i = 0; i < payload.contacts.length; i++) {
    if (job.cancelled) break;
    const contact = payload.contacts[i];
    job.current = contact;
    try {
      const result = await sendOne(
        { to: contact, message: payload.message, media: payload.media, options: payload.options },
        resolvedMedia,
        job.id,
      );
      job.sent++;
      job.results.push({ to: contact, status: 'sent', messageId: result.messageId });
    } catch (err) {
      job.failed++;
      job.failedContacts.push(contact);
      job.results.push({ to: contact, status: 'failed', code: err.code || 'SEND_FAILED', error: err.message });
      if (err.code === 'RATE_LIMITED') await delay(30000);
    }
    emit('job.progress', publicJob(job)).catch(() => {});
    if (i < payload.contacts.length - 1 && !job.cancelled) await delay(job.delayMs);
  }

  job.current = null;
  job.status = job.cancelled ? 'cancelled' : 'completed';
  job.completedAt = new Date().toISOString();
  emit('job.completed', publicJob(job)).catch(() => {});
}

function publicJob(job) {
  return { ...job };
}

// ---------------------------------------------------------------------------
// HTTP layer (built-in http, no express)
// ---------------------------------------------------------------------------
function json(res, status, body) {
  const data = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'access-control-allow-origin': CONFIG.corsOrigin,
    'access-control-allow-headers': 'content-type, x-api-key, authorization',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  });
  res.end(data);
}

function errorBody(err) {
  return {
    success: false,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: err.message || 'Unexpected error',
      retryable: Boolean(err.retryable),
      ...(err.details ? { details: err.details } : {}),
    },
  };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > CONFIG.maxBodyBytes) {
        reject(new ApiError('PAYLOAD_TOO_LARGE', `Body exceeds ${CONFIG.maxBodyBytes} bytes`, 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new ApiError('INVALID_JSON', 'Request body must be valid JSON', 400));
      }
    });
    req.on('error', reject);
  });
}

function isLoopback(req) {
  const addr = req.socket.remoteAddress || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function authorize(req) {
  if (CONFIG.apiKey) {
    const provided = req.headers['x-api-key'] || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (provided !== CONFIG.apiKey) throw new ApiError('UNAUTHORIZED', 'Invalid or missing x-api-key', 401);
  } else if (!isLoopback(req)) {
    throw new ApiError('UNAUTHORIZED', 'No API_KEY configured: remote access is disabled (loopback only)', 401);
  }
}

function idempotencyKeyOf(req, body) {
  const raw =
    req.headers['x-idempotency-key'] || body?.options?.idempotencyKey || body?.idempotencyKey || '';
  return String(raw).trim().slice(0, 512);
}

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname.replace(/\/$/, '') || '/';
  const method = req.method;

  if (method === 'OPTIONS') return json(res, 204, {});
  authorize(req);
  if (runtime.shuttingDown) {
    throw new ApiError('SHUTTING_DOWN', 'Instance is shutting down; retry on the new instance.', 503, true);
  }

  // --- Health / status -----------------------------------------------------
  if (method === 'GET' && p === '/health') {
    return json(res, 200, { ok: true, uptimeSeconds: Math.floor((Date.now() - runtime.startedAt) / 1000) });
  }

  if (method === 'GET' && p === '/api/status') {
    return json(res, 200, {
      connected: runtime.connection === 'open',
      connection: runtime.connection,
      me: runtime.me,
      qrAvailable: Boolean(runtime.qr),
      qr: runtime.qr,
      lastDisconnect: runtime.lastDisconnect,
      baileysVersion: runtime.baileysVersion,
      uptimeSeconds: Math.floor((Date.now() - runtime.startedAt) / 1000),
      activeJobs: [...runtime.jobs.values()].filter((j) => j.status === 'running' || j.status === 'queued').length,
      config: {
        sendDelayMs: CONFIG.sendDelayMs,
        maxRetries: CONFIG.maxRetries,
        webhookConfigured: Boolean(CONFIG.webhookUrl),
        mediaRoot: CONFIG.mediaRoot,
        allowLocalPaths: CONFIG.allowLocalPaths,
      },
    });
  }

  if (method === 'GET' && p === '/api/qr') {
    if (!runtime.qr) return json(res, 200, { qr: null, message: 'No QR pending - session is already authenticated or connecting.' });
    return json(res, 200, { qr: runtime.qr, expiresHint: 'QR refreshes roughly every 30s' });
  }

  if (method === 'POST' && p === '/api/session/clear') {
    if (runtime.sock) {
      try { runtime.sock.ev.removeAllListeners('connection.update'); runtime.sock.ws.close(); } catch { /* ignore */ }
    }
    if (runtime.gcsAuth) {
      await runtime.gcsAuth.clearSession();
    } else {
      fs.rmSync(CONFIG.authDir, { recursive: true, force: true });
    }
    runtime.qr = null;
    runtime.me = null;
    runtime.connection = 'connecting';
    await connect();
    return json(res, 200, { success: true, message: 'Auth folder cleared. Scan the new QR from GET /api/qr.' });
  }

  // --- Numbers -------------------------------------------------------------
  if (method === 'POST' && p === '/api/numbers/check') {
    const body = await readJson(req);
    const jid = normalizeJid(body.number ?? body.to);
    assertConnected();
    const [result] = await runtime.sock.onWhatsApp(jid);
    return json(res, 200, { number: jid, exists: Boolean(result?.exists), jid: result?.jid || jid });
  }

  // --- Single send ---------------------------------------------------------
  if (method === 'POST' && p === '/api/messages/send') {
    const body = await readJson(req);
    if (!body.to) throw new ApiError('INVALID_TO', '"to" is required', 400);
    const media = resolveMedia(body.media);
    const key = idempotencyKeyOf(req, body);
    if (!key || !runtime.gcsAuth) return json(res, 200, await sendOne(body, media));
    const claim = await runtime.gcsAuth.idempotency.claim(key);
    if (claim.status === 'duplicate') return json(res, 200, { ...claim.result, duplicate: true });
    if (claim.status === 'in_flight') {
      throw new ApiError('DUPLICATE_IN_FLIGHT', 'Send with this idempotency key is still in flight', 409, true);
    }
    try {
      const result = await sendOne(body, media);
      await runtime.gcsAuth.idempotency.complete(claim, result);
      return json(res, 200, result);
    } catch (err) {
      await runtime.gcsAuth.idempotency.fail(claim).catch(() => {});
      throw err;
    }
  }

  // --- Bulk send -----------------------------------------------------------
  if (method === 'POST' && p === '/api/messages/bulk') {
    const body = await readJson(req);
    resolveMedia(body.media); // validate up-front so a bad payload fails fast (202 not returned)
    const key = idempotencyKeyOf(req, body);
    const makeResult = (job) => ({
      success: true,
      jobId: job.id,
      status: job.status,
      total: job.total,
      pollUrl: `/api/jobs/${job.id}`,
    });
    if (!key || !runtime.gcsAuth) {
      return json(res, 202, makeResult(createJob(body)));
    }
    const claim = await runtime.gcsAuth.idempotency.claim(key);
    if (claim.status === 'duplicate') return json(res, 202, { ...claim.result, duplicate: true });
    if (claim.status === 'in_flight') {
      throw new ApiError('DUPLICATE_IN_FLIGHT', 'Bulk job with this idempotency key is still in flight', 409, true);
    }
    try {
      const result = makeResult(createJob(body));
      await runtime.gcsAuth.idempotency.complete(claim, result);
      return json(res, 202, result);
    } catch (err) {
      await runtime.gcsAuth.idempotency.fail(claim).catch(() => {});
      throw err;
    }
  }

  if (method === 'GET' && p === '/api/jobs') {
    return json(res, 200, { jobs: [...runtime.jobs.values()].map(publicJob) });
  }

  const jobMatch = /^\/api\/jobs\/([^/]+)$/.exec(p);
  if (jobMatch && method === 'GET') {
    const job = runtime.jobs.get(jobMatch[1]);
    if (!job) throw new ApiError('JOB_NOT_FOUND', 'Unknown job id', 404);
    return json(res, 200, publicJob(job));
  }

  const cancelMatch = /^\/api\/jobs\/([^/]+)\/cancel$/.exec(p);
  if (cancelMatch && method === 'POST') {
    const job = runtime.jobs.get(cancelMatch[1]);
    if (!job) throw new ApiError('JOB_NOT_FOUND', 'Unknown job id', 404);
    if (job.status === 'completed' || job.status === 'cancelled') {
      throw new ApiError('JOB_NOT_RUNNING', `Job is already ${job.status}`, 409);
    }
    job.cancelled = true;
    return json(res, 200, { success: true, jobId: job.id, status: 'cancelling' });
  }

  throw new ApiError('NOT_FOUND', `No route for ${method} ${p}`, 404);
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    if (!(err instanceof ApiError)) log('❌ Unhandled:', err);
    json(res, err.status || 500, errorBody(err));
  });
});

async function bootstrap() {
  if (CONFIG.authBackend === 'gcs') {
    // Acquire the singleton lease BEFORE opening a WhatsApp Web socket. Two
    // Cloud Run instances can briefly coexist during deploy/maintenance, and
    // two sockets on one account cause 405 / "Bad MAC" / connectionReplaced.
    const { createGcsAuthBackend } = await import('./baileys_gcs_auth.mjs');
    runtime.gcsAuth = await createGcsAuthBackend({
      bucket: CONFIG.gcsBucket,
      prefix: CONFIG.gcsPrefix,
      instanceId: CONFIG.instanceId,
    });
    runtime.gcsAuth.onLeaseLost((err) => {
      log(`❌ Session lease lost (${err.message}); exiting so supervisor restarts cleanly`);
      shutdown(1).catch(() => process.exit(1));
    });
    await runtime.gcsAuth.acquireLease();
    log(`🔒 Session lease acquired by ${CONFIG.instanceId}`);
  }
  server.listen(CONFIG.port, () => {
    log(`🚀 WhatsApp Send API listening on http://localhost:${CONFIG.port}`);
    log(`   Spec: WHATSAPP_API_SPEC.md | API key: ${CONFIG.apiKey ? 'enabled' : 'disabled (loopback only)'}`);
    connect().catch((err) => log('❌ Initial connection failed:', err.message));
  });
}

let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  runtime.shuttingDown = true;
  log('👋 Shutting down');
  // Stop accepting new sends, let in-flight HTTP requests drain (bounded).
  const closed = new Promise((resolve) => {
    try { server.close(resolve); } catch { resolve(); }
  });
  try { runtime.sock?.ws.close(); } catch { /* ignore */ }
  // Persist any auth writes that are still in flight; Cloud Run gives ~10s
  // between SIGTERM and SIGKILL, so keep this path short and non-blocking-ish.
  if (runtime.gcsAuth) {
    try { await runtime.gcsAuth.flush(); } catch (err) { log(`⚠️  auth flush failed: ${err.message}`); }
    try { await runtime.gcsAuth.releaseLease(); } catch (err) { log(`⚠️  lease release failed: ${err.message}`); }
  }
  await Promise.race([closed, delay(2000)]);
  process.exit(code);
}

process.on('SIGTERM', () => { shutdown(0).catch(() => process.exit(0)); });
process.on('SIGINT', () => { shutdown(0).catch(() => process.exit(0)); });

bootstrap().catch((err) => {
  log(`❌ Startup failed: ${err.message}`);
  process.exit(1);
});
