/**
 * WhatsApp/WeChat gateway transports.
 *
 * - MockTransport: zero-dependency simulator. Logs in immediately and records
 *   outbound messages (with optional imageUrl) + simulated inbound messages.
 * - LiveTransport: real Wechaty bot (https://github.com/wechaty/wechaty).
 * - BaileysTransport: minimal WhatsApp Web socket via @whiskeysockets/baileys
 *   with QR pairing, 49-msg/day safety cap, and image attachment support.
 */

export class MockTransport {
  constructor() {
    this.mode = "mock";
    this.loggedIn = false;
    this.qr = null;
    this.statusText = "mock-ready";
    this.user = { id: "mock-bot", name: "Kalisoft Mock Bot" };
    this._inbound = null;
  }

  onInbound(handler) {
    this._inbound = handler;
  }

  async start() {
    this.loggedIn = true;
    this.statusText = "mock-logged-in";
    return this;
  }

  async stop() {
    this.loggedIn = false;
    this.statusText = "mock-stopped";
  }

  async send(to, text, imageUrl = "") {
    return {
      id: `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      to,
      text,
      image_url: imageUrl || "",
      status: "sent",
      provider: "mock",
    };
  }

  async simulateInbound({ from = "mock-contact", text = "", room = null } = {}) {
    const record = {
      id: `mock-in-${Date.now()}`,
      from,
      from_name: from,
      room,
      text,
      timestamp: Date.now(),
      provider: "mock",
    };
    if (this._inbound) await this._inbound(record);
    return record;
  }

  status() {
    return {
      mode: this.mode,
      puppet: "mock",
      logged_in: this.loggedIn,
      status_text: this.statusText,
      user: this.user,
      qr_available: Boolean(this.qr),
    };
  }
}

export class LiveTransport {
  constructor({ puppet } = {}) {
    this.mode = "live";
    this.puppet = puppet || "wechaty-puppet-wechat4u";
    this.loggedIn = false;
    this.qr = null;
    this.statusText = "starting";
    this.user = null;
    this.wechaty = null;
    this._inbound = null;
  }

  onInbound(handler) {
    this._inbound = handler;
  }

  async start() {
    const { WechatyBuilder } = await import("wechaty");
    this.wechaty = WechatyBuilder.build({ name: "kalisoft-gateway", puppet: this.puppet });

    this.wechaty
      .on("scan", (qrcode, status) => {
        this.qr = qrcode;
        this.statusText = `scan:${status}`;
      })
      .on("login", (user) => {
        this.loggedIn = true;
        this.qr = null;
        this.statusText = "logged-in";
        this.user = { id: user.id, name: typeof user.name === "function" ? user.name() : user.name };
      })
      .on("logout", () => {
        this.loggedIn = false;
        this.statusText = "logged-out";
      })
      .on("message", async (message) => {
        if (message.self()) return;
        const from = message.from();
        const room = message.room();
        const record = {
          id: message.id,
          from: from ? from.id : "",
          from_name: from && from.name ? from.name() : "",
          room: room ? room.id : null,
          text: message.text(),
          timestamp: Date.now(),
          provider: "wechaty",
        };
        if (this._inbound) await this._inbound(record);
      });

    await this.wechaty.start();
    return this;
  }

  async stop() {
    if (this.wechaty) await this.wechaty.stop();
    this.loggedIn = false;
  }

  async send(to, text, imageUrl = "") {
    if (!this.wechaty) throw new Error("wechaty is not started");
    const contact = this.wechaty.Contact.load(to);
    if (imageUrl) {
      try {
        const { FileBox } = await import("file-box");
        await contact.say(FileBox.fromUrl(imageUrl));
      } catch {
        // Fallback to appending image link if file-box is unavailable
        text = `${text}\n${imageUrl}`.trim();
      }
    }
    const sent = await contact.say(text);
    return {
      id: (sent && sent.id) || `live-${Date.now()}`,
      to,
      text,
      image_url: imageUrl || "",
      status: "sent",
      provider: "wechaty",
    };
  }

  status() {
    return {
      mode: this.mode,
      puppet: this.puppet,
      logged_in: this.loggedIn,
      status_text: this.statusText,
      user: this.user,
      qr_available: Boolean(this.qr),
    };
  }
}

export class BaileysTransport {
  constructor({ authDir = "./baileys_auth", dailyCap = 49 } = {}) {
    this.mode = "baileys";
    this.puppet = "baileys";
    this.authDir = authDir;
    this.dailyCap = Math.min(49, Math.max(1, Number(dailyCap) || 49));
    this.loggedIn = false;
    this.qr = null;
    this.statusText = "starting";
    this.user = null;
    this.sock = null;
    this._inbound = null;
    this._sentDay = new Date().toISOString().slice(0, 10);
    this._sentCount = 0;
  }

  onInbound(handler) {
    this._inbound = handler;
  }

  async start() {
    const baileys = await import("@whiskeysockets/baileys");
    const makeWASocket = baileys.default || baileys.makeWASocket;
    const { useMultiFileAuthState, DisconnectReason } = baileys;
    const { state, saveCreds } = await useMultiFileAuthState(this.authDir);

    this.sock = makeWASocket({
      auth: state,
      printQRInTerminal: false,
    });
    this.sock.ev.on("creds.update", saveCreds);
    this.sock.ev.on("connection.update", (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        this.qr = qr;
        this.loggedIn = false;
        this.statusText = "scan_qr";
      }
      if (connection === "open") {
        this.loggedIn = true;
        this.qr = null;
        this.statusText = "logged-in";
        this.user = this.sock.user ? { id: this.sock.user.id, name: this.sock.user.name || "" } : null;
      } else if (connection === "close") {
        this.loggedIn = false;
        const code = lastDisconnect?.error?.output?.statusCode;
        this.statusText = code === DisconnectReason?.loggedOut ? "logged-out" : "reconnecting";
      }
    });
    this.sock.ev.on("messages.upsert", async ({ messages }) => {
      for (const msg of messages || []) {
        if (msg.key?.fromMe) continue;
        const text =
          msg.message?.conversation ||
          msg.message?.extendedTextMessage?.text ||
          msg.message?.imageMessage?.caption ||
          "";
        if (!text) continue;
        const record = {
          id: msg.key?.id || `baileys-in-${Date.now()}`,
          from: String(msg.key?.remoteJid || "").replace(/@s\.whatsapp\.net$/, ""),
          from_name: msg.pushName || "",
          room: null,
          text,
          timestamp: Date.now(),
          provider: "baileys",
        };
        if (this._inbound) await this._inbound(record);
      }
    });
    return this;
  }

  async stop() {
    if (this.sock) {
      try { this.sock.end(); } catch { /* ignore */ }
    }
    this.loggedIn = false;
  }

  async send(to, text, imageUrl = "") {
    if (!this.sock || !this.loggedIn) throw new Error("baileys session is not connected");
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this._sentDay) {
      this._sentDay = today;
      this._sentCount = 0;
    }
    if (this._sentCount >= this.dailyCap) {
      const err = new Error(`Daily anti-ban cap reached (${this.dailyCap} messages/day)`);
      err.statusCode = 429;
      throw err;
    }
    const digits = String(to || "").replace(/\D/g, "");
    const normalized = digits.length === 10 ? `91${digits}` : digits;
    const jid = String(to).includes("@") ? to : `${normalized}@s.whatsapp.net`;
    const payload = imageUrl ? { image: { url: imageUrl }, caption: text } : { text };
    const sent = await this.sock.sendMessage(jid, payload);
    this._sentCount += 1;
    return {
      id: sent?.key?.id || `baileys-${Date.now()}`,
      to: normalized || to,
      text,
      image_url: imageUrl || "",
      status: "sent",
      provider: "baileys",
      sent_today: this._sentCount,
      daily_cap: this.dailyCap,
    };
  }

  status() {
    return {
      mode: this.mode,
      puppet: this.puppet,
      logged_in: this.loggedIn,
      status_text: this.statusText,
      user: this.user,
      qr_available: Boolean(this.qr),
      daily_cap: this.dailyCap,
      sent_today: this._sentCount,
    };
  }
}

export function createTransport(config = {}) {
  if (config.mode === "baileys") {
    return new BaileysTransport({ authDir: config.authDir, dailyCap: config.dailyCap });
  }
  if (config.mode === "live") return new LiveTransport({ puppet: config.puppet });
  return new MockTransport();
}
