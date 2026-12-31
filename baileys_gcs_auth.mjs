/**
 * GCS-backed Baileys authentication state for the single-container Cloud Run service.
 *
 * WHY THIS EXISTS
 * ---------------
 * `useMultiFileAuthState(folder)` (Baileys 6.7.24,
 * lib/Utils/use-multi-file-auth-state.js) stores auth as flat JSON files:
 *   - `creds.json`                       full creds, rewritten on `creds.update`
 *   - `<type>-<id>.json`                 one object per Signal key
 * It uses `stat`, `mkdir -p`, `readFile`, `writeFile`, `unlink` and JSON with
 * `BufferJSON.replacer` / `BufferJSON.reviver`. Its own per-path Mutex is
 * IN-PROCESS ONLY (fileLocks Map), and Baileys' source comment explicitly says:
 * "I wouldn't endorse this for any production level use ... Would recommend
 * writing an auth state for use with a proper SQL or No-SQL DB".
 *
 * Cloud Run's filesystem is an in-memory FS (wiped on instance stop) and
 * Cloud Storage FUSE has no file locking, last-write-wins on concurrent
 * writers, whole-object rewrites and high small-file latency. So we implement
 * the same `AuthenticationState` contract directly against GCS objects, using
 * generation preconditions (CAS) for the objects that must never be lost or
 * written by two instances.
 *
 * CONTRACT (identical to useMultiFileAuthState)
 *   state.creds              mutable creds object Baileys mutates in place
 *   state.keys.get(type,ids) -> { [id]: value }  (app-state-sync-key -> proto)
 *   state.keys.set(data)     -> write/delete key objects
 *   saveCreds()              -> persist state.creds
 *
 * OBJECT LAYOUT under gs://<bucket>/<prefix>/
 *   creds.json                        full creds (CAS)
 *   keys/<type>-<id>.json             one object per Signal key
 *   session-lease.json                singleton lease (CAS, heartbeated)
 *   dedupe/<sha256(key)>.json         persistent send idempotency records
 *
 * Auth is resolved from Application Default Credentials (the Cloud Run service
 * account). No credentials are ever stored in the container or in the bucket.
 */
import crypto from 'node:crypto';

import { Storage } from '@google-cloud/storage';
// Import from the package entry point (not deep paths): Baileys 6.7.24 has a
// circular ESM init order that throws "Cannot access 'WAMessageStubType' before
// initialization" when lib/Utils/generics.js is imported directly on Node 24.
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

export class SessionConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SessionConflictError';
    this.code = 'SESSION_CONFLICT';
  }
}

const storage = new Storage();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isNotFound = (err) => err?.code === 404;
const isRateLimited = (err) =>
  err?.code === 429 ||
  err?.code === 503 ||
  String(err?.message || '').includes('gcs429') ||
  String(err?.message || '').includes('exceeded the rate limit');
const isPreconditionFailed = (err) =>
  err?.code === 412 ||
  err?.code === 409 ||
  String(err?.message || '').includes('conditionNotMet') ||
  String(err?.message || '').includes('precondition');

// Mirrors useMultiFileAuthState's fixFileName so object names stay flat & safe.
const fixFileName = (file) => String(file)?.replace(/\//g, '__')?.replace(/:/g, '-');
const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

export async function createGcsAuthBackend(options = {}) {
  const bucketName = options.bucket || process.env.GCS_AUTH_BUCKET;
  const prefix = String(options.prefix || process.env.GCS_AUTH_PREFIX || 'whatsapp/auth').replace(
    /^\/+|\/+$/g,
    '',
  );
  const instanceId =
    options.instanceId || process.env.INSTANCE_ID || process.env.K_REVISION || crypto.randomUUID();
  const leaseTtlMs = Math.max(
    15000,
    Number(options.leaseTtlMs || process.env.GCS_AUTH_LEASE_TTL_MS || 60000),
  );
  const dedupeStaleMs = Number(options.dedupeStaleMs || 10 * 60 * 1000);
  if (!bucketName) throw new Error('GCS_AUTH_BUCKET is required when AUTH_BACKEND=gcs');

  const bucket = storage.bucket(bucketName);
  const objectName = (...parts) => `${prefix}/${parts.join('/')}`;
  const credsName = objectName('creds.json');
  const leaseName = objectName('session-lease.json');
  const keyName = (type, id) =>
    objectName('keys', `${fixFileName(type)}-${fixFileName(id)}.json`);
  const dedupeName = (key) => objectName('dedupe', `${hashKey(key)}.json`);

  // In-flight writes, so graceful shutdown can wait for them (durability).
  const pending = new Set();
  const track = (promise) => {
    pending.add(promise);
    promise.finally(() => pending.delete(promise));
    return promise;
  };

  async function readJson(name) {
    const file = bucket.file(name);
    try {
      const [buffer] = await file.download();
      const [metadata] = await file.getMetadata();
      return {
        data: JSON.parse(buffer.toString('utf8'), BufferJSON.reviver),
        generation: Number(metadata.generation),
      };
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async function writeJson(name, data, ifGenerationMatch) {
    const file = bucket.file(name);
    const body = JSON.stringify(data, BufferJSON.replacer);
    for (let attempt = 0; attempt < 4; attempt++) {
      const opts = {
        resumable: false,
        contentType: 'application/json',
        metadata: { cacheControl: 'no-store' },
      };
      if (ifGenerationMatch !== undefined) {
        opts.preconditionOpts = { ifGenerationMatch };
      }
      try {
        await file.save(body, opts);
        const [metadata] = await file.getMetadata();
        return Number(metadata.generation);
      } catch (err) {
        if (isPreconditionFailed(err)) {
          throw new SessionConflictError(`GCS generation conflict on ${name}: another writer won`);
        }
        if (isRateLimited(err) && attempt < 3) {
          await sleep(1100 * (attempt + 1) + Math.floor(Math.random() * 400));
          continue;
        }
        throw err;
      }
    }
  }

  async function remove(name) {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await bucket.file(name).delete({ ignoreNotFound: true });
        return;
      } catch (err) {
        if (isNotFound(err)) return;
        if (isRateLimited(err) && attempt < 3) {
          await sleep(1100 * (attempt + 1) + Math.floor(Math.random() * 400));
          continue;
        }
        throw err;
      }
    }
  }

  // -------------------------------------------------------------------------
  // AuthenticationState (in-memory cache + per-object debounced GCS writes)
  // -------------------------------------------------------------------------
  const loaded = await readJson(credsName);
  const creds = loaded?.data || initAuthCreds();
  let credsGeneration = loaded?.generation ?? 0; // 0 => object does not exist yet

  const KEY_DEBOUNCE_MS = Math.max(1100, Number(process.env.GCS_KEY_DEBOUNCE_MS || 1500));
  const keyCache = new Map(); // name -> value | null
  const pendingKeyValues = new Map(); // name -> value | null
  const pendingKeyTimers = new Map(); // name -> Timeout

  const flushKey = (name) => {
    const timer = pendingKeyTimers.get(name);
    if (timer) {
      clearTimeout(timer);
      pendingKeyTimers.delete(name);
    }
    if (!pendingKeyValues.has(name)) return Promise.resolve();
    const val = pendingKeyValues.get(name);
    pendingKeyValues.delete(name);
    return track(
      (val ? writeJson(name, val).then(() => undefined) : remove(name)).catch((err) => {
        console.error(`[gcs-auth] key write failed for ${name}:`, err?.message || err);
      }),
    );
  };

  const state = {
    creds,
    keys: {
      get: async (type, ids) => {
        const data = {};
        await Promise.all(
          ids.map(async (id) => {
            const name = keyName(type, id);
            let value;
            if (keyCache.has(name)) {
              value = keyCache.get(name);
            } else {
              const entry = await readJson(name);
              value = entry?.data ?? null;
              keyCache.set(name, value);
            }
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            if (value !== undefined && value !== null) data[id] = value;
          }),
        );
        return data;
      },
      set: async (data) => {
        for (const category in data) {
          for (const id in data[category]) {
            const value = data[category][id];
            const name = keyName(category, id);
            keyCache.set(name, value ?? null);
            pendingKeyValues.set(name, value ?? null);
            const existingTimer = pendingKeyTimers.get(name);
            if (existingTimer) clearTimeout(existingTimer);
            pendingKeyTimers.set(
              name,
              setTimeout(() => {
                flushKey(name);
              }, KEY_DEBOUNCE_MS),
            );
          }
        }
      },
    },
  };

  let credsSaveQueue = Promise.resolve();
  let credsTimer = null;
  const writeCredsSerialized = () => {
    credsSaveQueue = credsSaveQueue.then(async () => {
      try {
        credsGeneration = await writeJson(credsName, creds, credsGeneration);
      } catch (err) {
        if (err instanceof SessionConflictError) {
          const latest = await readJson(credsName);
          credsGeneration = latest?.generation ?? 0;
          credsGeneration = await writeJson(credsName, creds, credsGeneration);
        } else {
          console.error('[gcs-auth] saveCreds failed:', err?.message || err);
        }
      }
    });
    return track(credsSaveQueue);
  };

  const saveCreds = () => {
    if (credsTimer) clearTimeout(credsTimer);
    return new Promise((resolve) => {
      credsTimer = setTimeout(() => {
        credsTimer = null;
        writeCredsSerialized().then(resolve, resolve);
      }, 1000);
    });
  };

  // -------------------------------------------------------------------------
  // Singleton session lease (prevents two WhatsApp Web sockets / "Bad MAC")
  // -------------------------------------------------------------------------
  let leaseGeneration = 0;
  let heartbeatTimer = null;
  let leaseLostHandler = null;

  const onLeaseLost = (handler) => {
    leaseLostHandler = handler;
  };

  const leaseBody = () => ({
    owner: instanceId,
    expiresAt: Date.now() + leaseTtlMs,
    updatedAt: new Date().toISOString(),
  });

  async function acquireLease() {
    const current = await readJson(leaseName);
    const now = Date.now();
    const holder = current?.data;
    if (holder && holder.owner !== instanceId && Number(holder.expiresAt) > now) {
      throw new SessionConflictError(
        `WhatsApp session lease held by ${holder.owner} until ${new Date(Number(holder.expiresAt)).toISOString()}`,
      );
    }
    leaseGeneration = current?.generation ?? 0;
    leaseGeneration = await writeJson(leaseName, leaseBody(), leaseGeneration);
    const interval = Math.max(5000, Math.floor(leaseTtlMs / 3));
    heartbeatTimer = setInterval(() => {
      extendLease().catch((err) => {
        console.error('[gcs-auth] lease heartbeat failed:', err.message);
        if (leaseLostHandler) leaseLostHandler(err);
        else process.exitCode = 1;
      });
    }, interval);
    heartbeatTimer.unref?.();
  }

  async function extendLease() {
    leaseGeneration = await writeJson(leaseName, leaseBody(), leaseGeneration);
  }

  async function releaseLease() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    const current = await readJson(leaseName);
    if (current?.data?.owner === instanceId) await remove(leaseName);
  }

  // -------------------------------------------------------------------------
  // Persistent idempotency store (prevents duplicate messages)
  // -------------------------------------------------------------------------
  const idempotency = {
    /** Claim a key. Returns {status:'claimed'|'duplicate'|'in_flight', ...}. */
    async claim(key) {
      const normalized = String(key).slice(0, 512);
      const name = dedupeName(normalized);
      const body = { key: normalized, status: 'in_flight', createdAt: Date.now(), owner: instanceId };
      try {
        const generation = await writeJson(name, body, 0);
        return { status: 'claimed', name, generation, key: normalized };
      } catch (err) {
        if (!(err instanceof SessionConflictError)) throw err;
      }
      const existing = await readJson(name);
      if (existing?.data?.status === 'done') {
        return { status: 'duplicate', name, key: normalized, result: existing.data.result };
      }
      const stale =
        !existing?.data || Date.now() - Number(existing.data.createdAt || 0) > dedupeStaleMs;
      if (!stale) return { status: 'in_flight', name, key: normalized };
      const generation = await writeJson(name, body, existing?.generation ?? 0);
      return { status: 'claimed', name, generation, key: normalized };
    },
    async complete(claim, result) {
      const current = await readJson(claim.name);
      await writeJson(
        claim.name,
        {
          key: claim.key,
          status: 'done',
          createdAt: current?.data?.createdAt ?? Date.now(),
          completedAt: Date.now(),
          result,
        },
        current?.generation ?? 0,
      );
    },
    /** Release a failed claim so the caller can legitimately retry later. */
    async fail(claim) {
      const current = await readJson(claim.name);
      if (current?.data?.status === 'in_flight' && current.data.owner === instanceId) {
        await remove(claim.name);
      }
    },
  };

  /** Wipe creds + keys only (keep the lease and the idempotency records). */
  async function clearSession() {
    const [files] = await bucket.getFiles({ prefix: `${prefix}/` });
    const keepPrefix = objectName('dedupe') + '/';
    await Promise.all(
      files
        .filter((f) => f.name !== leaseName && !f.name.startsWith(keepPrefix))
        .map((f) => f.delete({ ignoreNotFound: true })),
    );
  }

  const flush = async () => {
    // Flush any debounced key/creds writes immediately before draining pending.
    for (const name of [...pendingKeyTimers.keys()]) {
      flushKey(name);
    }
    if (credsTimer) {
      clearTimeout(credsTimer);
      credsTimer = null;
      writeCredsSerialized();
    }
    for (let pass = 0; pass < 3 && pending.size; pass++) {
      await Promise.allSettled([...pending]);
    }
  };

  return {
    state,
    saveCreds,
    acquireLease,
    releaseLease,
    clearSession,
    onLeaseLost,
    idempotency,
    flush,
    instanceId,
    bucket: bucketName,
    prefix,
  };
}
