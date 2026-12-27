# WhatsApp Send API — Porting Specification (v1)

> **Purpose:** This document is the hand-off contract for another project's OpenCode agent.
> It describes exactly how `Kaliagents-New` sends WhatsApp messages (text, images, bulk,
> campaigns, receipts), and defines an HTTP API that reproduces that behaviour.
> Give this file (plus `whatsapp-api-server.js`) to the other agent and say:
> *"Implement this API in this project, keeping the contract unchanged."*

---

## 0. Ground truth about the source project

| Item | Value |
|---|---|
| Repo | `C:\Whatsapp_automation\Kaliagents-New`, branch `bailey-whatsapp`, HEAD `52029ce` |
| Runtime | Node.js ESM (`"type": "module"`), Node 14+ (tested on Node 24) |
| WhatsApp library | `@whiskeysockets/baileys` **^6.7.9** (WhatsApp **Web multi-device** protocol) |
| NOT used | WhatsApp Business Cloud API, whatsapp-web.js, `@c.us` JIDs, Selenium, pywhatkit, Twilio |
| Existing HTTP API | **None.** No express/fastify/http server, no routes, no API keys, no `.env`, no `process.env`, no webhooks, no test suite, no Postman/OpenAPI collection |
| Interface | CLI only (`readline` terminal prompts) — `index.js`, `bulkMessage.js`, `bulkReplySystem.js`, `whatsapp-qr.js`, `test-connection.js` |
| Auth | QR code only (no pairing code), persisted in `auth_info_baileys/` via `useMultiFileAuthState()` |
| Message types actually sent | **only** `{ text: ... }` and `{ image: ..., caption: ... }` |

**So "the API" is the contract defined below**, implemented in this repo by
`whatsapp-api-server.js` (runnable, zero new dependencies). The other project can either
(a) call this server over HTTP, or (b) re-implement the same contract in its own stack.

### Source files and their roles

| File | Role | Key lines |
|---|---|---|
| `index.js` | Main bot + generic `sendMessage(sock, to, message, options)` helper, terminal menu, auto-replies, reconnect | `117-170` send, `180-336` connect, `267-324` inbound |
| `bulkMessage.js` | Bulk send: multi-line caption, optional image, contact file, `onWhatsApp` verification, retries, 3s throttle, failed-contact export | `13-28` sanitizer, `106-137` socket, `220-415` loop |
| `bulkReplySystem.js` | Campaign manager: create/send campaign with image, follow-ups with image, receipts, responses, analytics (JSON files) | `52-185` connect/events, `227-318` create, `321-398` send, `653-869` follow-up |
| `whatsapp-qr.js` | Standalone QR login / `--clear` session wipe | `23-30`, `193-204` |
| `test-connection.js` | Connection smoke test | `1-90` |
| `package.json` | deps + `npm start` | `1-18` |
| `README.md` | Docs incl. "Image Sending" section | `141-165` |

---

## 1. Core send semantics (must be preserved)

Every send in the source project is one line:

```js
await sock.sendMessage(jid, messageContent);
```

with exactly these two shapes (`index.js:128-141`):

```js
// Adds @s.whatsapp.net if not present
const jid = to.includes('@') ? to : `${to}@s.whatsapp.net`;

let messageContent;
if (options.image) {
  const imageInput = options.image;
  let imageData;
  if (imageInput.startsWith('http://') || imageInput.startsWith('https://')) {
    imageData = { url: imageInput };          // URL  -> Baileys fetches via axios stream
  } else {
    imageData = fs.readFileSync(imageInput);  // LOCAL PATH -> Node Buffer
  }
  messageContent = { image: imageData, caption: message || '' };
} else {
  messageContent = { text: message };
}
```

**Rules:**
- The text becomes the image **caption** — image and text are NOT two messages.
- If no text, caption is `''`.
- Image input is a **local file path** (relative to `process.cwd()`) or a **direct `http(s)` URL**.
- `mimetype` is never set by the source; Baileys defaults to `image/jpeg` for ALL images
  (`lib/Utils/messages.js` `MIMETYPE_MAP`), even `.png` files. Baileys auto-generates the JPEG
  thumbnail + width/height, encrypts and uploads to WhatsApp's MMS host.
- No base64, no multipart, no `data:` URI, no `fileName`, no quoted/reply, no mentions.
- `WAMediaUpload = Buffer | { stream: Readable } | { url: URL | string }`.

Baileys supports more content than the source uses (`video`, `audio`, `sticker`, `document`
(requires `mimetype`), `poll`, `location`, `contacts`, `react`, `buttons`, `lists`, …).
The API below exposes those as an **optional extension** but keeps `image` as the default
so behaviour stays 1:1.

### Number / JID rules
- Individual chats: `<digits>@s.whatsapp.net` (NOT `@c.us`), groups: `<digits>@g.us`.
- Sanitizer (`bulkMessage.js:20`): `line.trim().replace(/[^0-9]/g, '')` — strips `+`, spaces, dashes.
- Validation (`bulkMessage.js:286-290`): 11–15 digits, full international format, e.g. `919876543210`.
- Registration check before sending (`bulkMessage.js:293-307`):
  ```js
  [result] = await sock.onWhatsApp(phoneNumber);
  if (!result || !result.exists) throw new Error('Number not on WhatsApp');
  ```
- Inbound sender: `msg.key.remoteJid`; group = `.endsWith('@g.us')`; participant = `msg.key.participant`.

### Session / connection
```js
const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
const sock = makeWASocket({
  auth: state,
  logger: silentLogger,          // MUST implement child() -> logger
  printQRInTerminal: false,
  browser: ['Kali Bulk Sender', 'Safari', '15.0.0'],
  syncFullHistory: false,
  markOnlineOnConnect: true,
  connectTimeoutMs: 60000,
  defaultQueryTimeoutMs: 60000,
  keepAliveIntervalMs: 10000,
  emitOwnEvents: false,
  getMessage: async () => undefined,
});
sock.ev.on('creds.update', saveCreds);
sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => { /* ... */ });
```
- Only ONE process may use `auth_info_baileys/` at a time (405 / `connectionReplaced` / "Bad MAC" otherwise).
- `fetchLatestBaileysVersion()` → `version` is used by `bulkMessage.js`, `whatsapp-qr.js`, `test-connection.js`.
- QR rendered with `qrcode-terminal`: `qrcode.generate(qr, { small: true | false })`.
- Reconnect on close unless `statusCode === DisconnectReason.loggedOut`; exponential backoff
  `min(1000 * 2^n, 30000)`, max 5 attempts (`index.js:242-260`).
- Session recovery: delete `auth_info_baileys/`, re-run `node whatsapp-qr.js --clear`, re-scan.

### Reliability (source values)
| Concern | Source behaviour |
|---|---|
| Send retries | `index.js` 2 attempts, 1s apart; `bulkMessage.js` up to 3 attempts, 2s apart |
| Throttle | 3s between bulk messages (`bulkMessage.js:346-365`), 2s campaign (`bulkReplySystem.js:373-383`), 1s follow-up (`:820-823`) |
| Rate limit | `429` / "too many" → wait 30s then continue (`bulkMessage.js:372-374`) |
| Session errors | regex `/bad mac|connection replaced|session.*corrupt|session.*invalid|failed to decrypt/i` → abort with recovery instructions |
| Queue | None. Sequential `for` + `await` + `setTimeout` |
| Receipts | `sock.ev.on('message-receipt.update', ...)` → `receipt.type` = `delivery` / `read`; written to campaign JSON (`bulkReplySystem.js:90-127`) |
| Inbound | `sock.ev.on('messages.upsert', ...)` → commands + campaign responses (`responses.json`) |
| Webhooks | **None** (only Baileys EventEmitter events) |

---

## 2. HTTP API contract (v1)

**Base URL:** `http://localhost:3001` (configurable via `PORT`)
**Content-Type:** `application/json` for all requests/responses (no multipart in v1)
**Auth:** `x-api-key: <API_KEY>` (or `Authorization: Bearer <API_KEY>`). If `API_KEY` is unset,
the reference server allows **loopback only** — set it before exposing the port.
**Errors:** all non-2xx responses use the same envelope:

```json
{
  "success": false,
  "error": { "code": "NOT_ON_WHATSAPP", "message": "...", "retryable": false, "details": "optional" }
}
```

### Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness + uptime |
| GET | `/api/status` | Connection state, `me`, pending QR, config, active jobs |
| GET | `/api/qr` | Raw QR string (for rendering in another UI) |
| POST | `/api/session/clear` | Delete auth folder + reconnect → new QR |
| POST | `/api/numbers/check` | `sock.onWhatsApp()` registration check |
| POST | `/api/messages/send` | **Send one message (text or media)** |
| POST | `/api/messages/bulk` | **Enqueue throttled bulk/campaign send** → `202` + job |
| GET | `/api/jobs` | List jobs |
| GET | `/api/jobs/:id` | Job progress + per-recipient results |
| POST | `/api/jobs/:id/cancel` | Cooperative cancel |

---

### `GET /api/status` → 200
```json
{
  "connected": true,
  "connection": "open",
  "me": { "id": "919930184580:12@s.whatsapp.net", "name": null, "number": "919930184580" },
  "qrAvailable": false,
  "qr": null,
  "lastDisconnect": null,
  "baileysVersion": [2, 3000, 1023223821],
  "uptimeSeconds": 3612,
  "activeJobs": 0,
  "config": {
    "sendDelayMs": 3000,
    "maxRetries": 2,
    "webhookConfigured": false,
    "mediaRoot": "C:\\Whatsapp_automation\\Kaliagents-New\\data",
    "allowLocalPaths": true
  }
}
```
`connection` ∈ `connecting | open | close`.

### `GET /api/qr` → 200
```json
{ "qr": "2@abc...", "expiresHint": "QR refreshes roughly every 30s" }
```
or `{ "qr": null, "message": "No QR pending - session is already authenticated or connecting." }`

### `POST /api/numbers/check`
```json
// request
{ "number": "919876543210" }
// response 200
{ "number": "919876543210@s.whatsapp.net", "exists": true, "jid": "919876543210@s.whatsapp.net" }
```

### `POST /api/messages/send` — THE main endpoint

Request (text-only):
```json
{ "to": "919876543210", "message": "Hello from the API" }
```

Request (image from local path — 1:1 with source project):
```json
{
  "to": "919876543210",
  "message": "Workshop invitation",
  "media": { "type": "image", "source": "path", "value": "workshop invitation.png" }
}
```

Request (image from URL):
```json
{
  "to": "919876543210@s.whatsapp.net",
  "message": "Check this out",
  "media": { "type": "image", "source": "url", "value": "https://example.com/photo.jpg" }
}
```

Request (base64 / data URI — extension, not in source project):
```json
{
  "to": "919876543210",
  "media": {
    "type": "image",
    "source": "base64",
    "value": "data:image/png;base64,iVBORw0KGgo...",
    "mimetype": "image/png",
    "caption": "Only the caption"
  }
}
```

Request (document — optional Baileys extension):
```json
{
  "to": "919876543210",
  "message": "Your invoice",
  "media": {
    "type": "document", "source": "path", "value": "invoice.pdf",
    "mimetype": "application/pdf", "fileName": "invoice.pdf"
  }
}
```

Request with options:
```json
{
  "to": "919876543210",
  "message": "Hi",
  "options": { "verifyNumber": true, "retries": 2, "mentions": ["919876543210@s.whatsapp.net"] }
}
```

**Request schema**
| Field | Type | Required | Notes |
|---|---|---|---|
| `to` | string | ✅ | `919876543210`, `+91 98765-43210`, or full JID (`@s.whatsapp.net`, `@g.us`) |
| `message` | string | ◐ | Text, or caption when `media` present. Required if no `media` |
| `media` | object | — | See below |
| `media.type` | enum | — | `image` (default), `video`, `audio`, `document`, `sticker` |
| `media.source` | enum | ◐ | `url` \| `path` \| `base64`. Auto-detected from `media.url` / `media.path` / `media.base64` shorthand |
| `media.value` | string | ◐ | URL, path (relative to `MEDIA_ROOT`, default `data/`), or base64/data-URI |
| `media.mimetype` | string | — | Overrides Baileys default (`image/jpeg`, `video/mp4`, `application/pdf`, `audio/ogg; codecs=opus`, `image/webp`) |
| `media.fileName` | string | — | Used for `document` (auto-filled from path) |
| `media.caption` | string | — | Overrides `message` as caption (image/video/document only) |
| `options.verifyNumber` | bool | — | default `true`; calls `onWhatsApp()` first |
| `options.retries` | int 0-5 | — | default `2` |
| `options.mentions` | string[] | — | JIDs to mention |

**Success → 200**
```json
{
  "success": true,
  "messageId": "3EB0ABC123DEF456",
  "jid": "919876543210@s.whatsapp.net",
  "type": "image",
  "hasMedia": true,
  "caption": "Workshop invitation",
  "timestamp": "2026-12-09T10:15:30.000Z"
}
```

### `POST /api/messages/bulk`
```json
// request
{
  "contacts": ["919876543210", "919876543211", "919876543212"],
  "message": "New batch is live!",
  "media": { "type": "image", "source": "path", "value": "workshop invitation.png" },
  "delayMs": 3000,
  "options": { "verifyNumber": true, "retries": 2 }
}
// response 202
{ "success": true, "jobId": "uuid", "status": "queued", "total": 3, "pollUrl": "/api/jobs/uuid" }
```
- Media is resolved/prepared **once** before the loop (source project does this too).
- Sequential sends, `delayMs` clamped to ≥ `SEND_DELAY_MS` (default 3000ms); max 5000 contacts.
- `429` → 30s pause, matching `bulkMessage.js`.

### `GET /api/jobs/:id` → 200
```json
{
  "id": "uuid", "status": "running", "total": 3, "sent": 2, "failed": 0,
  "current": "919876543212", "createdAt": "...", "completedAt": null,
  "delayMs": 3000, "cancelled": false,
  "failedContacts": [],
  "results": [
    { "to": "919876543210", "status": "sent", "messageId": "3EB0..." },
    { "to": "919876543211", "status": "sent", "messageId": "3EB0..." }
  ]
}
```
`status` ∈ `queued | running | completed | cancelled`.

### Error codes (implement all of these)
| code | HTTP | retryable | Meaning |
|---|---|---|---|
| `UNAUTHORIZED` | 401 | false | bad/missing API key, or remote access with no key set |
| `INVALID_JSON` / `PAYLOAD_TOO_LARGE` | 400 / 413 | false | body parse / size |
| `INVALID_TO` / `INVALID_NUMBER` | 400 / 422 | false | bad recipient |
| `EMPTY_MESSAGE` | 400 | false | neither message nor media |
| `INVALID_MEDIA` / `INVALID_MEDIA_SOURCE` / `INVALID_MEDIA_URL` | 400/422 | false | bad media spec |
| `UNSUPPORTED_MEDIA_TYPE` | 422 | false | media.type not in enum |
| `MEDIA_NOT_FOUND` | 404 | false | local file missing |
| `PATH_OUTSIDE_MEDIA_ROOT` / `LOCAL_PATHS_DISABLED` | 403 | false | path sandbox violation |
| `MEDIA_TOO_LARGE` | 413 | false | decoded base64 too big |
| `NOT_CONNECTED` | 503 | **true** | socket not `open` |
| `NOT_ON_WHATSAPP` | 422 | false | `onWhatsApp` says not registered |
| `NUMBER_CHECK_FAILED` | 502 | true | verification call failed |
| `SESSION_CORRUPT` | 503 | false | "Bad MAC"/decrypt → clear auth, re-scan QR |
| `RATE_LIMITED` | 429 | **true** | WhatsApp 429 / "too many" |
| `SEND_FAILED` | 502 | **true** | retries exhausted |
| `INVALID_CONTACTS` / `TOO_MANY_CONTACTS` | 400 / 413 | false | bulk payload |
| `JOB_NOT_FOUND` / `JOB_NOT_RUNNING` | 404 / 409 | false | job ops |
| `NOT_FOUND` | 404 | false | unknown route |

---

## 3. Webhook events (optional, `WEBHOOK_URL`)

`POST <WEBHOOK_URL>` with `Content-Type: application/json`, plus
`x-webhook-signature: HMAC-SHA256(body, API_KEY)` when `API_KEY` is set (verify it!).
Fire-and-forget with 5s timeout; the sender does **not** wait for the consumer.

```json
{
  "id": "uuid",
  "type": "message.sent",
  "timestamp": "2026-12-09T10:15:30.000Z",
  "data": { "...": "event payload" }
}
```

| `type` | `data` |
|---|---|
| `qr` | `{ qr }` |
| `connection.update` | `{ connection, me }` or `{ connection, statusCode, reason }` |
| `message.sent` | `{ success, messageId, jid, type, hasMedia, caption, timestamp }` |
| `message.status` | `{ messageId, jid, jobId, status: "delivery"\|"read"\|"played", receiptUserJid, timestamp }` |
| `message.received` | `{ messageId, from, participant, isGroup, text, timestamp }` |
| `job.started` / `job.progress` / `job.completed` | public job object |

---

## 4. Config / environment

Source project has **no env vars** (everything hardcoded). The reference server introduces:

| Var | Default | Purpose |
|---|---|---|
| `PORT` | `3001` | HTTP port |
| `API_KEY` | *(empty)* | auth header; empty = loopback only |
| `AUTH_DIR` | `auth_info_baileys` | Baileys multi-file session folder |
| `MEDIA_ROOT` | `data` | sandbox root for `source: "path"` |
| `ALLOW_LOCAL_PATHS` | `true` | set `false` to force url/base64 only |
| `WEBHOOK_URL` | *(empty)* | event receiver |
| `SEND_DELAY_MS` | `3000` | minimum throttle between bulk sends |
| `MAX_SEND_RETRIES` | `2` | per-message retries |
| `MAX_BODY_BYTES` | `25MB` | JSON body / decoded base64 cap |
| `MAX_RECONNECT_ATTEMPTS` | `5` | reconnect cap |
| `CORS_ORIGIN` | `*` | CORS header |

Dependencies (already in `package.json`, **no new packages needed**):
`@whiskeysockets/baileys ^6.7.9`, `qrcode-terminal ^0.12.0`, plus Node built-ins.
Transitive: `@hapi/boom`, `axios` (used by Baileys for URL media).
The reference server uses built-in `fetch()` / `AbortSignal.timeout()`, so it needs **Node 18+**
(tested on Node 24). The original CLI scripts still work on Node 14+.

---

## 5. Reference implementation & verification

`whatsapp-api-server.js` implements §2 end-to-end using Node's built-in `http` module
(no express install required), sharing `auth_info_baileys/` with the CLI scripts.

```bash
# one-time login (if no session yet)
node whatsapp-qr.js

# start API (use a DIFFERENT process than the one holding the session — see §6)
set API_KEY=dev-secret
npm run api          # or: node whatsapp-api-server.js

curl http://localhost:3001/api/status -H "x-api-key: dev-secret"

curl -X POST http://localhost:3001/api/messages/send \
  -H "x-api-key: dev-secret" -H "content-type: application/json" \
  -d "{\"to\":\"919876543210\",\"message\":\"Hi\"}"

curl -X POST http://localhost:3001/api/messages/send \
  -H "x-api-key: dev-secret" -H "content-type: application/json" \
  -d "{\"to\":\"919876543210\",\"message\":\"Workshop invitation\",\"media\":{\"source\":\"path\",\"value\":\"workshop invitation.png\"}}"

curl -X POST http://localhost:3001/api/messages/bulk \
  -H "x-api-key: dev-secret" -H "content-type: application/json" \
  -d "{\"contacts\":[\"919876543210\",\"919876543211\"],\"message\":\"New batch\",\"media\":{\"source\":\"url\",\"value\":\"https://example.com/photo.jpg\"}}"

curl http://localhost:3001/api/jobs/<jobId> -H "x-api-key: dev-secret"
```

Sample assets in this repo: `data/workshop invitation.png`, `data/ChatGPT Image May 17, 2026, 03_18_24 PM.png`.
Sample contacts: `data/contact_lists/my_contacts.txt`.

---

## 6. Implementation checklist for the other project's OpenCode agent

1. Install `@whiskeysockets/baileys@^6.7.9` (ESM project, or use dynamic `import()` from CJS).
2. Create a **single long-lived socket** per session folder; never create one per request.
3. `useMultiFileAuthState(AUTH_DIR)` + `sock.ev.on('creds.update', saveCreds)`.
4. Provide a logger object with `child()` — otherwise `logger.child is not a function`.
5. Handle `connection.update`: expose `qr`, `open`/`close`, reconnect with backoff unless `loggedOut`.
6. Implement `normalizeJid()` (§1) and `onWhatsApp()` verification.
7. Implement `resolveMedia()` (§2) with: URL check, path sandbox, base64/data-URI, mimetype map.
8. Build content as `{ text }` or `{ image, caption }` (and optional media extensions).
9. Return `sent.key.id` as `messageId`; store it for receipt correlation.
10. Add retry loop (2 retries, backoff), 429 handling, session-error detection.
11. Implement the throttled sequential bulk queue + job status endpoints.
12. Wire `messages.upsert` and `message-receipt.update` → webhook events.
13. Add `x-api-key` auth; never expose unauthenticated on a public interface.
14. Implement the exact error envelope + codes from §2.
15. Add curl/smoke tests equivalent to §5.

### Pitfalls found in the source (do NOT copy these)
- `index.js:230` assigns undeclared `qrTimeout` → `ReferenceError` when a QR appears in ESM strict mode.
- `bulkReplySystem.js:530,533` use undefined `campaignIdStr` → "View responses"/"Send follow-up" crash.
- `bulkReplySystem.js:366` blindly appends `@s.whatsapp.net`, producing `@s.whatsapp.net@s.whatsapp.net` for already-normalized contacts.
- `bulkReplySystem.js:100` receipt tracking reads `campaignData.messages` which is never written → `delivered`/`read` stats always 0.
- `index.js:162` `logger.error('msg:', error.message)` passes 2 args to a 1-arg logger → message dropped.
- Multiple processes on one `auth_info_baileys/` → 405 / `connectionReplaced` / "Bad MAC".
- `requirements.txt` is a misnamed list of **Node** packages, not Python requirements.
- `dotenv`, `pino`, `pino-pretty` are declared but unused; `colors` is used implicitly via String prototypes.

### Source data shapes (if campaigns/analytics must also be ported)
```
data/campaigns/<id>/campaign.json   { id, name, message, image, contactList, status, createdAt,
                                     recipients:[{number:"<num>@s.whatsapp.net"}],
                                     stats:{total,sent,delivered,read,responses,followUpsSent}, completedAt }
data/campaigns/<id>/recipients.json [{ number: "<num>@s.whatsapp.net" }]
data/campaigns/<id>/responses.json  [{ from, message, timestamp, isGroup, groupInfo }]
data/campaigns/<id>/followups.json  [{ id:"followup_<ts>", message, image, sentAt,
                                     recipients:[{number,status:'sent'|'failed',error?,timestamp}] }]
```
Campaign status ∈ `draft | sending | sent`. Analytics = aggregate over campaign JSON
(sent, delivered, read, responses, response rate, best campaign).

---

## 7. Copy-paste prompt for the other project's OpenCode

```
Read WHATSAPP_API_SPEC.md (and whatsapp-api-server.js as a working reference).
Implement the "WhatsApp Send API v1" contract in THIS project without changing the
endpoints, request/response schemas, error codes, webhook event names or config names.
Use @whiskeysockets/baileys ^6.7.9 with useMultiFileAuthState, one long-lived socket,
QR auth, @s.whatsapp.net JIDs, and {text} / {image, caption} content exactly as in §1.
Preserve the 3s bulk throttle, onWhatsApp verification, retries, 429 handling and
session-error detection. Add the curl smoke tests from §5 and report what you changed.
```
