// Lock-In notifications. The database calls this whenever something is waiting in push_queue.
// Standard web push (RFC 8291 + 8292) using the built-in crypto, so there are no packages to install.
// It makes its own signing keys the first time it runs and keeps them in the database.

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const EC = { name: 'ECDH', namedCurve: 'P-256' };

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// Encrypts so only the person's phone can read it.
export async function encrypt(text, p256dh, auth, salt = crypto.getRandomValues(new Uint8Array(16)), pair = null) {
  const theirs = unb64u(p256dh);
  const mine = pair || await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  const myPublic = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const theirKey = await crypto.subtle.importKey('raw', theirs, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, mine.privateKey, 256));
  const ikm = await hkdf(unb64u(auth), shared, join(enc.encode('WebPush: info\0'), theirs, myPublic), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, myPublic.length]), myPublic, body);
}

// Proves to Apple or Google that the message comes from this app.
export async function vapid(endpoint, publicKey, privateJwk) {
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://mswq.github.io/Lock-In/',
  });
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${publicKey}`;
}

export async function makeKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)), privateJwk: { kty, crv, x, y, d } };
}

function serverKey() {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const key = keys.default || Object.values(keys)[0];
    if (typeof key === 'string') return key;
  } catch { /* older projects don't have this */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}

async function rpc(name, args) {
  const key = serverKey();
  const headers = { 'content-type': 'application/json', apikey: key };
  if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`; // the older kind of key also goes here
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${name} ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

// Returns the endpoint if that phone is no longer subscribed.
async function send(job, publicKey, privateJwk) {
  try {
    const res = await fetch(job.endpoint, {
      method: 'POST',
      headers: {
        authorization: await vapid(job.endpoint, publicKey, privateJwk),
        'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '43200', urgency: 'normal',
      },
      body: await encrypt(JSON.stringify({ title: job.title, body: job.body, tag: job.tag }), job.p256dh, job.auth),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 404 || res.status === 410) return job.endpoint;
    if (!res.ok) console.error('send failed', new URL(job.endpoint).host, res.status, await res.text());
  } catch (e) { console.error('send failed', e.message); }
  return null;
}

export async function handle(req) {
  const secret = req.headers.get('x-push-secret');
  if (!secret) return new Response('not allowed', { status: 401 });
  try {
    let sent = 0;
    for (let round = 0; round < 5; round++) {
      const { publicKey, privateJwk, jobs } = await rpc('push_claim', { p_secret: secret });
      if (!publicKey) {
        const keys = await makeKeys();
        await rpc('push_set_keys', { p_secret: secret, p_public: keys.publicKey, p_private: keys.privateJwk });
        break;
      }
      if (!jobs.length) break;
      const gone = (await Promise.all(jobs.map((j) => send(j, publicKey, privateJwk)))).filter(Boolean);
      if (gone.length) await rpc('push_drop', { p_secret: secret, p_endpoints: gone });
      sent += jobs.length - gone.length;
    }
    return Response.json({ sent });
  } catch (e) {
    console.error(e.message);
    return new Response('failed', { status: 500 });
  }
}

if (globalThis.Deno?.serve) Deno.serve(handle);
