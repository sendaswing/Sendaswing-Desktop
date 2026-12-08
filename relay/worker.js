/**
 * Sendaswing phone relay — Cloudflare Worker + R2 bucket (binding: RELAY).
 *
 * The desktop app opens a session (needs APP_TOKEN), shows its link as a QR
 * code, the phone uploads videos here in 50 MB parts (R2 multipart, so files
 * bigger than the 100 MB request limit work), and the desktop app downloads
 * each finished video and deletes it. Works across any networks.
 *
 * Limits (keep costs at $0): 400 MB per code (all videos together), 40 videos
 * per code, codes expire after 2 h, 5 GB waiting on the relay in total. An R2
 * lifecycle rule also deletes anything older than 1 day.
 *
 * Cheap polling: each session keeps its waiting-file list inside
 * s/<id>/session.json, so the PC's "anything new?" check is one R2 read
 * (Class B) instead of a bucket listing (Class A, 10x pricier).
 *
 * Secret: APP_TOKEN (Settings → Variables and Secrets). Same value as
 * MAIN_VITE_RELAY_TOKEN in the desktop app's .env.
 *
 * Send a Swing lessons (Dec 4 2026): /l/… holds the swings a golfer sends with
 * a lesson (l/<lesson>/in/) and the coach's analysis video (l/<lesson>/out/).
 * Every call carries an X-Lesson-Ticket signed by sendaswing.com (Sendaswing
 * Connect 0.4.0, lessons.php) with the secret LESSON_SECRET, so only the
 * golfer who paid and the coach can touch a lesson's files; tickets last 6 h.
 * Lesson files are kept until the coach deletes them (R2 lifecycle: keep the
 * 1-day rule on the s/ prefix only and give l/ 30 days).
 */

const MAX_TOTAL_BYTES = 5 * 1024 ** 3
const MAX_SESSION_BYTES = 400 * 1024 ** 2
const MAX_PART_BYTES = 95 * 1024 ** 2
const MAX_FILES_PER_SESSION = 40
const SESSION_TTL_MS = 2 * 60 * 60 * 1000
const VIDEO_EXT = /\.(mp4|mov|m4v|3gp|webm|mkv|avi)$/i
const ID_RE = /^[a-f0-9]{32}$/
const MAX_LESSON_TOTAL_BYTES = 9 * 1024 ** 3 // R2 free tier is 10 GB; leave room for phone uploads

export default {
  async fetch(request, env) {
    try {
      return await route(request, env)
    } catch (err) {
      return json({ ok: false, error: 'Relay error: ' + (err && err.message ? err.message : String(err)) }, 500)
    }
  }
}

async function route(request, env) {
  const url = new URL(request.url)
  const parts = url.pathname.split('/').filter(Boolean)
  const method = request.method

  // ── Desktop app API (Bearer APP_TOKEN) ──
  if (parts[0] === 'api') {
    if (!authorized(request, env)) return json({ ok: false, error: 'unauthorized' }, 401)

    if (method === 'POST' && parts[1] === 'session' && parts.length === 2) {
      const body = await request.json().catch(() => ({}))
      const id = randomHex(16)
      const session = { created: Date.now(), pcName: String(body.pcName || '').slice(0, 60), sent: 0, count: 0, files: [] }
      await env.RELAY.put(`s/${id}/session.json`, JSON.stringify(session))
      return json({ ok: true, id, url: `${url.origin}/p/${id}`, expiresAt: session.created + SESSION_TTL_MS })
    }

    if (parts[1] === 'session' && ID_RE.test(parts[2] || '')) {
      const id = parts[2]
      if (method === 'GET' && parts[3] === 'files') {
        const s = await readSession(env, id)
        return json({ ok: true, files: s ? s.data.files || [] : [], activeAt: s ? s.data.activeAt || 0 : 0, gone: !s })
      }
      if (method === 'DELETE' && parts.length === 3) {
        const objs = await listAll(env, `s/${id}/`)
        if (objs.length) await env.RELAY.delete(objs.map((o) => o.key))
        return json({ ok: true, deleted: objs.length })
      }
    }

    if (parts[1] === 'file') {
      const key = url.searchParams.get('key') || ''
      if (!/^s\/[a-f0-9]{32}\/f\//.test(key)) return json({ ok: false, error: 'bad key' }, 400)
      if (method === 'GET') {
        const obj = await env.RELAY.get(key)
        if (!obj) return json({ ok: false, error: 'not found' }, 404)
        return new Response(obj.body, {
          headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(obj.size), 'Cache-Control': 'no-store' }
        })
      }
      if (method === 'DELETE') {
        await env.RELAY.delete(key)
        await updateSession(env, key.slice(2, 34), (s) => { s.files = (s.files || []).filter((f) => f.key !== key) })
        return json({ ok: true })
      }
    }

    if (method === 'GET' && parts[1] === 'usage') {
      const objs = await listAll(env, '')
      const bytes = objs.reduce((n, o) => n + o.size, 0)
      return json({ ok: true, objects: objs.length, bytes, limitBytes: MAX_TOTAL_BYTES })
    }

    return json({ ok: false, error: 'not found' }, 404)
  }

  // ── Phone side (/p/<session id>) ──
  if (parts[0] === 'p' && ID_RE.test(parts[1] || '')) {
    const id = parts[1]
    const session = await getSession(env, id)
    if (!session) {
      if (method === 'GET') return html(expiredPage(), 410)
      return json({ ok: false, error: 'This link has expired. Scan the QR code on the PC again.' }, 410)
    }

    if (method === 'GET' && parts.length === 2) {
      // Phone opened the link: tell the PC to keep the code open.
      await updateSession(env, id, (s) => { s.activeAt = Date.now() })
      return html(phonePage(session.pcName))
    }

    if (method === 'POST' && parts[2] === 'start') {
      const name = safeName(url.searchParams.get('name') || '')
      const size = Number(url.searchParams.get('size') || 0)
      if (!VIDEO_EXT.test(name)) return json({ ok: false, error: 'Only video files can be sent.' }, 415)
      if (!(size > 0)) return json({ ok: false, error: 'Empty file.' }, 400)
      if (size > MAX_SESSION_BYTES) return json({ ok: false, error: 'That video is over 400 MB. Trim it on the phone first.' }, 413)
      if ((session.sent || 0) + size > MAX_SESSION_BYTES) return json({ ok: false, error: 'This code has reached its 400 MB limit. Make a new code on the PC.' }, 413)
      if ((session.count || 0) >= MAX_FILES_PER_SESSION) return json({ ok: false, error: 'Too many videos for one code. Make a new code on the PC.' }, 429)
      const total = (await listAll(env, '')).reduce((n, o) => n + o.size, 0)
      if (total + size > MAX_TOTAL_BYTES) return json({ ok: false, error: 'The relay is full right now. Try again after the PC imports the videos waiting.' }, 507)
      const key = `s/${id}/f/${Date.now()}-${name}`
      const upload = await env.RELAY.createMultipartUpload(key)
      await updateSession(env, id, (s) => { s.activeAt = Date.now() })
      return json({ ok: true, key, uploadId: upload.uploadId })
    }

    if (method === 'PUT' && parts[2] === 'part') {
      const key = url.searchParams.get('key') || ''
      const uploadId = url.searchParams.get('uploadId') || ''
      const n = Number(url.searchParams.get('n') || 0)
      if (!key.startsWith(`s/${id}/f/`) || !uploadId || !(n >= 1 && n <= 10000)) return json({ ok: false, error: 'bad part' }, 400)
      const len = Number(request.headers.get('content-length') || 0)
      if (!(len > 0) || len > MAX_PART_BYTES) return json({ ok: false, error: 'bad part size' }, 400)
      const upload = env.RELAY.resumeMultipartUpload(key, uploadId)
      const part = await upload.uploadPart(n, request.body)
      return json({ ok: true, partNumber: part.partNumber, etag: part.etag })
    }

    if (method === 'POST' && (parts[2] === 'complete' || parts[2] === 'abort')) {
      const body = await request.json().catch(() => ({}))
      const key = String(body.key || '')
      const uploadId = String(body.uploadId || '')
      if (!key.startsWith(`s/${id}/f/`) || !uploadId) return json({ ok: false, error: 'bad request' }, 400)
      const upload = env.RELAY.resumeMultipartUpload(key, uploadId)
      if (parts[2] === 'abort') {
        await upload.abort().catch(() => {})
        return json({ ok: true })
      }
      const done = await upload.complete((body.parts || []).map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) })))
      let over = false
      await updateSession(env, id, (s) => {
        if ((s.sent || 0) + done.size > MAX_SESSION_BYTES) { over = true; return }
        s.sent = (s.sent || 0) + done.size
        s.count = (s.count || 0) + 1
        s.files = (s.files || []).concat({ key, name: key.slice(`s/${id}/f/`.length).replace(/^\d+-/, ''), size: done.size })
      })
      if (over) {
        await env.RELAY.delete(key)
        return json({ ok: false, error: 'This code has reached its 400 MB limit. Make a new code on the PC.' }, 413)
      }
      return json({ ok: true, size: done.size })
    }

    return json({ ok: false, error: 'not found' }, 404)
  }

  // ── Send a Swing lessons (ticket signed by sendaswing.com) ──
  if (parts[0] === 'l') return lessonRoute(request, env, url, parts.slice(1), method)

  if (method === 'GET' && url.pathname === '/') return new Response('Sendaswing relay', { headers: { 'Content-Type': 'text/plain' } })
  return new Response('Not found', { status: 404 })
}

// ── Lessons ──

async function lessonRoute(request, env, url, parts, method) {
  const t = await readTicket(request, env)
  if (!t) return json({ ok: false, error: 'This upload link has expired. Try again from the app.' }, 401)
  const prefix = `l/${t.l}/${t.b}/`
  const keyOk = (k) => typeof k === 'string' && k.startsWith(prefix) && k.length < 300 && !/[\x00-\x1f]/.test(k)
  const need = (op) => t.o === op

  if (method === 'GET' && parts[0] === 'list' && (need('get') || need('del'))) {
    const objs = await listAll(env, prefix)
    return json({ ok: true, files: objs.map((o) => ({ key: o.key, size: o.size })) })
  }

  if (method === 'POST' && parts[0] === 'start' && need('put')) {
    const name = safeName(url.searchParams.get('name') || '')
    const size = Number(url.searchParams.get('size') || 0)
    if (!VIDEO_EXT.test(name)) return json({ ok: false, error: 'Only video files can be sent.' }, 415)
    if (!(size > 0)) return json({ ok: false, error: 'Empty file.' }, 400)
    const mine = (await listAll(env, prefix)).reduce((n, o) => n + o.size, 0)
    if (mine + size > Number(t.m || 0)) return json({ ok: false, error: 'These videos are too big for one lesson. Trim them first.' }, 413)
    const total = (await listAll(env, '')).reduce((n, o) => n + o.size, 0)
    if (total + size > MAX_LESSON_TOTAL_BYTES) return json({ ok: false, error: 'The lesson inbox is full right now. Try again later.' }, 507)
    const key = `${prefix}${Date.now()}-${name}`
    const upload = await env.RELAY.createMultipartUpload(key)
    return json({ ok: true, key, uploadId: upload.uploadId })
  }

  if (method === 'PUT' && parts[0] === 'part' && need('put')) {
    const key = url.searchParams.get('key') || ''
    const uploadId = url.searchParams.get('uploadId') || ''
    const n = Number(url.searchParams.get('n') || 0)
    if (!keyOk(key) || !uploadId || !(n >= 1 && n <= 10000)) return json({ ok: false, error: 'bad part' }, 400)
    const len = Number(request.headers.get('content-length') || 0)
    if (!(len > 0) || len > MAX_PART_BYTES) return json({ ok: false, error: 'bad part size' }, 400)
    const part = await env.RELAY.resumeMultipartUpload(key, uploadId).uploadPart(n, request.body)
    return json({ ok: true, partNumber: part.partNumber, etag: part.etag })
  }

  if (method === 'POST' && (parts[0] === 'complete' || parts[0] === 'abort') && need('put')) {
    const body = await request.json().catch(() => ({}))
    const key = String(body.key || '')
    const uploadId = String(body.uploadId || '')
    if (!keyOk(key) || !uploadId) return json({ ok: false, error: 'bad request' }, 400)
    const upload = env.RELAY.resumeMultipartUpload(key, uploadId)
    if (parts[0] === 'abort') {
      await upload.abort().catch(() => {})
      return json({ ok: true })
    }
    const done = await upload.complete((body.parts || []).map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) })))
    return json({ ok: true, key, size: done.size })
  }

  if (parts[0] === 'file') {
    const key = url.searchParams.get('key') || ''
    if (!keyOk(key)) return json({ ok: false, error: 'bad key' }, 400)
    if (method === 'GET' && need('get')) {
      const obj = await env.RELAY.get(key)
      if (!obj) return json({ ok: false, error: 'not found' }, 404)
      return new Response(obj.body, {
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(obj.size), 'Cache-Control': 'no-store' }
      })
    }
    if (method === 'DELETE' && need('del')) {
      await env.RELAY.delete(key)
      return json({ ok: true })
    }
  }

  return json({ ok: false, error: 'not allowed' }, 403)
}

/** X-Lesson-Ticket = base64url(JSON {l, b, o, x, m}) + '.' + base64url(HMAC-SHA256(that, LESSON_SECRET)) */
async function readTicket(request, env) {
  const secret = String(env.LESSON_SECRET || '')
  const raw = request.headers.get('x-lesson-ticket') || ''
  const dot = raw.indexOf('.')
  if (!secret || dot < 1) return null
  const payload = raw.slice(0, dot)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)))
  const want = b64url(sig)
  const got = raw.slice(dot + 1)
  if (want.length !== got.length) return null
  let diff = 0
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i)
  if (diff !== 0) return null
  let t
  try { t = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) } catch { return null }
  if (!t || !/^\d+$/.test(String(t.l)) || (t.b !== 'in' && t.b !== 'out') || !['put', 'get', 'del'].includes(t.o)) return null
  if (!(Number(t.x) * 1000 > Date.now())) return null
  return t
}

function b64url(bytes) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// ── Helpers ──

function authorized(request, env) {
  const want = String(env.APP_TOKEN || '')
  const got = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!want || got.length !== want.length) return false
  let diff = 0
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i)
  return diff === 0
}

/** session.json with its etag (no expiry check; the PC may still be collecting files). */
async function readSession(env, id) {
  const obj = await env.RELAY.get(`s/${id}/session.json`)
  if (!obj) return null
  const data = await obj.json().catch(() => null)
  return data ? { data, etag: obj.etag } : null
}

/** For the phone: null once the code has expired. */
async function getSession(env, id) {
  const s = await readSession(env, id)
  if (!s || Date.now() - s.data.created > SESSION_TTL_MS) return null
  return s.data
}

/** Read-modify-write session.json; the etag check stops an upload and a pickup overwriting each other. */
async function updateSession(env, id, change) {
  for (let i = 0; i < 6; i++) {
    const s = await readSession(env, id)
    if (!s) return false
    change(s.data)
    const put = await env.RELAY.put(`s/${id}/session.json`, JSON.stringify(s.data), { onlyIf: { etagMatches: s.etag } })
    if (put) return true
  }
  return false
}

async function listAll(env, prefix) {
  const out = []
  let cursor
  for (let page = 0; page < 20; page++) {
    const res = await env.RELAY.list({ prefix, cursor, limit: 1000 })
    out.push(...res.objects)
    if (!res.truncated) break
    cursor = res.cursor
  }
  return out
}

function randomHex(bytes) {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('')
}

function safeName(name) {
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120)
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
}

const STYLE = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 -apple-system, system-ui, Segoe UI, Roboto, sans-serif; background: #0b0d0c; color: #e8ece9; padding: 24px 18px 40px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .sub { color: #8c9690; font-size: 14px; margin: 0 0 22px; }
  .pick { display: block; width: 100%; padding: 18px; border: 0; border-radius: 14px; background: #4ade80; color: #06210f; font-size: 18px; font-weight: 700; text-align: center; }
  input[type=file] { display: none; }
  ul { list-style: none; padding: 0; margin: 22px 0 0; }
  li { background: #161a18; border: 1px solid #232926; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
  .row { display: flex; justify-content: space-between; gap: 10px; font-size: 14px; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .st { flex-shrink: 0; color: #8c9690; }
  .ok .st { color: #4ade80; } .err .st { color: #f87171; }
  .bar { height: 6px; border-radius: 3px; background: #232926; margin-top: 8px; overflow: hidden; }
  .bar i { display: block; height: 100%; width: 0; background: #4ade80; transition: width .15s; }
  .tip { color: #6b746f; font-size: 13px; margin-top: 18px; }
`

function expiredPage() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Link expired</title><style>${STYLE}</style></head>
<body><h1>This link has expired</h1><p class="sub">Scan the QR code on the Sendaswing PC again to get a new one.</p></body></html>`
}

function phonePage(pcName) {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Send to Sendaswing</title>
<style>${STYLE}</style></head>
<body>
  <h1>Send swings to Sendaswing</h1>
  <p class="sub">Sending to <b>${esc(pcName || 'your PC')}</b>. Videos are imported for the player picked on the PC.</p>
  <label class="pick" for="f">Choose videos</label>
  <input id="f" type="file" accept="video/*" multiple>
  <ul id="list"></ul>
  <p class="tip">Keep this page open until every video says Sent. Up to 400 MB per code. Works on any Wi-Fi or cellular.</p>
<script>
(function () {
  var PART = 50 * 1024 * 1024;
  var base = location.pathname.replace(/\\/$/, '');
  var input = document.getElementById('f');
  var list = document.getElementById('list');
  var queue = [];
  var busy = false;

  function item(file) {
    var li = document.createElement('li');
    li.innerHTML = '<div class="row"><span class="name"></span><span class="st">Waiting</span></div><div class="bar"><i></i></div>';
    li.querySelector('.name').textContent = file.name;
    list.appendChild(li);
    return li;
  }

  function req(method, url, body, onProgress) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(method, url);
      if (onProgress) x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded); };
      x.onload = function () {
        var data = {};
        try { data = JSON.parse(x.responseText); } catch (e) {}
        if (x.status >= 200 && x.status < 300 && data.ok !== false) resolve(data);
        else reject(new Error(data.error || ('Error ' + x.status)));
      };
      x.onerror = function () { reject(new Error('No connection')); };
      if (body !== undefined && !(body instanceof Blob)) x.setRequestHeader('Content-Type', 'application/json');
      x.send(body instanceof Blob ? body : (body === undefined ? null : JSON.stringify(body)));
    });
  }

  async function sendFile(job) {
    var file = job.file, st = job.st, bar = job.bar;
    var name = file.name || 'video.mov';
    var start = await req('POST', base + '/start?name=' + encodeURIComponent(name) + '&size=' + file.size);
    var parts = [];
    var sent = 0;
    var count = Math.max(1, Math.ceil(file.size / PART));
    try {
      for (var n = 1; n <= count; n++) {
        var chunk = file.slice((n - 1) * PART, Math.min(file.size, n * PART));
        var tries = 0, res;
        for (;;) {
          try {
            res = await req('PUT', base + '/part?key=' + encodeURIComponent(start.key) + '&uploadId=' + encodeURIComponent(start.uploadId) + '&n=' + n, chunk, function (loaded) {
              var p = Math.round((sent + loaded) / file.size * 100);
              bar.style.width = p + '%'; st.textContent = p + '%';
            });
            break;
          } catch (e) { if (++tries >= 3) throw e; }
        }
        parts.push({ partNumber: res.partNumber, etag: res.etag });
        sent += chunk.size;
      }
      await req('POST', base + '/complete', { key: start.key, uploadId: start.uploadId, parts: parts });
    } catch (e) {
      req('POST', base + '/abort', { key: start.key, uploadId: start.uploadId }).catch(function () {});
      throw e;
    }
  }

  async function next() {
    if (busy || !queue.length) return;
    busy = true;
    var job = queue.shift();
    job.st.textContent = 'Sending\\u2026';
    try {
      await sendFile(job);
      job.li.className = 'ok'; job.st.textContent = 'Sent \\u2713'; job.bar.style.width = '100%';
    } catch (e) {
      job.li.className = 'err'; job.st.textContent = e.message;
    }
    busy = false;
    next();
  }

  input.addEventListener('change', function () {
    for (var i = 0; i < input.files.length; i++) {
      var file = input.files[i];
      var li = item(file);
      queue.push({ file: file, li: li, st: li.querySelector('.st'), bar: li.querySelector('.bar i') });
    }
    input.value = '';
    next();
  });
})();
</script>
</body></html>`
}
