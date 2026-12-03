/* SAT Estate API — общая база для сайта sat-estate.com и CRM.
   Cloudflare Worker + D1 (привязка DB). Таблицы создаются сами при первом запросе. */
const PASS = '8074fe7e403275736764693025fb8e121f0e330f65b1118d4f81329143369a02'; // sha256 пароля CRM
const ORIGINS = ['https://sat-estate.com', 'https://www.sat-estate.com', 'https://sat-estate.github.io'];
const COLS = ['settings', 'agents', 'services', 'objects', 'reviews', 'leads'];
let ready = false;

function cors(req) {
  const o = req.headers.get('Origin') || '';
  const ok = ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return {
    'Access-Control-Allow-Origin': ok ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Pass',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
const json = (d, s, h) => new Response(JSON.stringify(d), { status: s || 200, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
async function sha(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function authed(req) {
  const p = req.headers.get('X-Pass');
  return !!p && p.length < 200 && (await sha(p)) === PASS;
}
async function init(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS items(col TEXT NOT NULL, id TEXT NOT NULL, pos INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, upd INTEGER, PRIMARY KEY(col, id))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, mime TEXT, data BLOB, created INTEGER)')
  ]);
  ready = true;
}
const s = (v, n) => String(v ?? '').slice(0, n);

export default {
  async fetch(req, env, ctx) {
    const h = cors(req), url = new URL(req.url), path = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      if (!env.DB) return json({ error: 'Нет привязки базы DB' }, 500, h);
      await init(env);

      // Фото: отдаются всем, кэшируются надолго
      if (req.method === 'GET' && path.startsWith('/p/')) {
        const id = path.slice(3).replace(/[^a-z0-9]/gi, '');
        const key = new Request(url.origin + '/p/' + id);
        const hit = await caches.default.match(key);
        if (hit) return hit;
        const r = await env.DB.prepare('SELECT mime, data FROM photos WHERE id = ?').bind(id).first();
        if (!r) return new Response('not found', { status: 404, headers: h });
        const res = new Response(new Uint8Array(r.data), { headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': r.mime || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
        ctx.waitUntil(caches.default.put(key, res.clone()));
        return res;
      }

      // Данные для сайта (без заявок). ?all=1 с паролем — вместе с заявками (CRM)
      if (req.method === 'GET' && path === '/data') {
        const all = url.searchParams.has('all');
        if (all && !(await authed(req))) return json({ error: 'auth' }, 401, h);
        const { results } = await env.DB.prepare(all ? 'SELECT col, data FROM items ORDER BY pos' : "SELECT col, data FROM items WHERE col <> 'leads' ORDER BY pos").all();
        if (!results.some((r) => r.col === 'settings')) return json({ empty: true }, 200, h);
        const out = { settings: null, agents: [], services: [], objects: [], reviews: [] };
        if (all) out.leads = [];
        for (const r of results) {
          const d = JSON.parse(r.data);
          if (r.col === 'settings') out.settings = d; else if (out[r.col]) out[r.col].push(d);
        }
        if (out.leads) out.leads.sort((a, b) => (b.created || 0) - (a.created || 0));
        return json(out, 200, h);
      }

      // Заявка с сайта — без пароля
      if (req.method === 'POST' && path === '/lead') {
        const l = await req.json();
        if (!s(l.phone, 40).trim()) return json({ error: 'Нет телефона' }, 400, h);
        const lead = {
          id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          status: 'new', note: '', follow: '', created: Date.now(),
          source: s(l.source, 40) || 'сайт', name: s(l.name, 120), phone: s(l.phone, 40),
          need: s(l.need, 1000), agent: s(l.agent, 40), object: s(l.object, 40)
        };
        await env.DB.prepare('INSERT INTO items(col, id, pos, data, upd) VALUES(?, ?, 0, ?, ?)').bind('leads', lead.id, JSON.stringify(lead), Date.now()).run();
        return json({ ok: true, id: lead.id }, 200, h);
      }

      if (req.method === 'GET' && path === '/') return json({ ok: true, name: 'sat-estate-api' }, 200, h);

      // Дальше — только с паролем CRM
      if (!(await authed(req))) return json({ error: 'auth' }, 401, h);

      if (req.method === 'POST' && path === '/photo') {
        const mime = (req.headers.get('Content-Type') || 'image/jpeg').split(';')[0];
        if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return json({ error: 'Не картинка' }, 400, h);
        const buf = await req.arrayBuffer();
        if (!buf.byteLength || buf.byteLength > 1800000) return json({ error: 'Фото слишком большое' }, 413, h);
        const id = crypto.randomUUID().replace(/-/g, '');
        await env.DB.prepare('INSERT INTO photos(id, mime, data, created) VALUES(?, ?, ?, ?)').bind(id, mime, buf, Date.now()).run();
        return json({ url: url.origin + '/p/' + id }, 200, h);
      }

      if (req.method === 'POST' && path === '/sync') {
        const b = await req.json(), st = [], now = Date.now();
        for (const u of b.up || []) {
          if (!COLS.includes(u.col) || !u.id || !u.data) continue;
          st.push(env.DB.prepare('INSERT INTO items(col, id, pos, data, upd) VALUES(?, ?, ?, ?, ?) ON CONFLICT(col, id) DO UPDATE SET pos = excluded.pos, data = excluded.data, upd = excluded.upd')
            .bind(u.col, String(u.id), u.pos | 0, JSON.stringify(u.data), now));
        }
        for (const d of b.del || []) {
          if (!COLS.includes(d.col) || !d.id) continue;
          st.push(env.DB.prepare('DELETE FROM items WHERE col = ? AND id = ?').bind(d.col, String(d.id)));
        }
        for (let i = 0; i < st.length; i += 50) await env.DB.batch(st.slice(i, i + 50));
        return json({ ok: true, n: st.length }, 200, h);
      }

      return json({ error: 'not found' }, 404, h);
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500, h);
    }
  }
};
