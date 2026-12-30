// Accès au stockage clé-valeur. Production : Upstash Redis (API REST), configuré par la
// Vercel Marketplace (KV_REST_API_URL / KV_REST_API_TOKEN) ou directement
// (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). Tests et dev : mémoire.
// Interface minimale : pipeline([[cmd, ...args], ...]) → résultats.

export function kvFromEnv(env = process.env, fetchImpl = fetch) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return {
    async pipeline(cmds) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      try {
        const r = await fetchImpl(`${url.replace(/\/$/, '')}/pipeline`, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify(cmds),
        });
        if (!r.ok) throw new Error(`kv ${r.status}`);
        const out = await r.json();
        return out.map((x) => { if (x.error) throw new Error('kv error'); return x.result; });
      } finally {
        clearTimeout(t);
      }
    },
  };
}

/** Implémentation mémoire des quelques commandes Redis utilisées (avec expiration). */
export function memoryKv(now = () => Date.now()) {
  const data = new Map(); // key -> { v, exp }
  const live = (k) => { const e = data.get(k); if (e && e.exp && e.exp <= now()) { data.delete(k); return undefined; } return e; };
  const run = ([cmd, ...a]) => {
    switch (cmd.toUpperCase()) {
      case 'SET': {
        const [k, v, ...opt] = a;
        const nx = opt.includes('NX');
        if (nx && live(k)) return null;
        const exi = opt.findIndex((o) => String(o).toUpperCase() === 'EX');
        data.set(k, { v: String(v), exp: exi >= 0 ? now() + Number(opt[exi + 1]) * 1000 : 0 });
        return 'OK';
      }
      case 'GET': return live(a[0])?.v ?? null;
      case 'DEL': return a.reduce((n, k) => n + (data.delete(k) ? 1 : 0), 0);
      case 'RPUSH': { const e = live(a[0]) ?? { v: [], exp: 0 }; e.v.push(...a.slice(1).map(String)); data.set(a[0], e); return e.v.length; }
      case 'LRANGE': { const e = live(a[0]); if (!e) return []; const end = Number(a[2]) === -1 ? undefined : Number(a[2]) + 1; return e.v.slice(Number(a[1]), end); }
      case 'LLEN': return live(a[0])?.v.length ?? 0;
      case 'PEXPIREAT': { const e = live(a[0]); if (!e) return 0; e.exp = Number(a[1]); return 1; }
      case 'PTTL': { const e = live(a[0]); if (!e) return -2; return e.exp ? e.exp - now() : -1; }
      default: throw new Error(`commande non gérée : ${cmd}`);
    }
  };
  return { data, async pipeline(cmds) { return cmds.map(run); } };
}
