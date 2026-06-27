// Cloudflare Pages Function: guest-keyed player save/load backed by D1.
// One JSON blob per guest_id. If the D1 binding isn't present (e.g. local dev
// or a preview without the binding), it degrades gracefully and the client
// falls back to localStorage.

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

const validId = (id: unknown): id is string =>
  typeof id === 'string' && id.length > 0 && id.length <= 64;

export async function onRequestGet(context: any) {
  const { request, env } = context;
  const id = new URL(request.url).searchParams.get('id');
  if (!validId(id)) return json({ error: 'invalid id' }, 400);
  if (!env.DB) return json({ data: null }); // no binding -> client uses localStorage

  try {
    const row = await env.DB.prepare('SELECT data FROM saves WHERE guest_id = ?').bind(id).first();
    return json({ data: row?.data ? JSON.parse(row.data) : null });
  } catch (error) {
    console.warn('save load failed:', error);
    return json({ data: null });
  }
}

export async function onRequestPost(context: any) {
  const { request, env } = context;
  const body = await request.json().catch(() => null);
  const id = body?.id;
  if (!validId(id)) return json({ error: 'invalid id' }, 400);

  const data = JSON.stringify(body?.data ?? {});
  if (data.length > 100_000) return json({ error: 'payload too large' }, 413);
  if (!env.DB) return json({ ok: true, stored: false });

  try {
    await env.DB
      .prepare(
        `INSERT INTO saves (guest_id, data, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(guest_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
      )
      .bind(id, data, Date.now())
      .run();
    return json({ ok: true, stored: true });
  } catch (error) {
    console.warn('save write failed:', error);
    return json({ ok: false, error: 'write failed' }, 500);
  }
}
