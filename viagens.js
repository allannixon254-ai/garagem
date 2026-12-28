// Banco compartilhado: Upstash Redis (conectado pela Vercel) + PIN da família
module.exports = async (req, res) => {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const pin = process.env.PIN;
  res.setHeader('Cache-Control', 'no-store');
  if (!url || !token || !pin) return res.status(503).json({ erro: 'Falta configurar o banco ou o PIN' });
  if (req.headers['x-pin'] !== encodeURIComponent(pin)) return res.status(401).json({ erro: 'PIN incorreto' });
  const redis = async (cmd) => {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(cmd) });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  };
  try {
    if (req.method === 'GET' && req.query.fotos) {
      return res.status(200).json(JSON.parse((await redis(['GET', 'ranger:f:' + req.query.fotos])) || '[]'));
    }
    if (req.method === 'POST') {
      const d = req.body;
      if (!d || !d.id) return res.status(400).json({ erro: 'Dados inválidos' });
      if (d.fotos) {
        await redis(['SET', 'ranger:f:' + d.id, JSON.stringify(d.fotos)]);
        d.nfotos = d.fotos.length;
        delete d.fotos;
      }
      await redis(['HSET', 'ranger', String(d.id), JSON.stringify(d)]);
    } else if (req.method === 'DELETE') {
      await redis(['DEL', 'ranger:f:' + req.query.id]);
      await redis(['HDEL', 'ranger', String(req.query.id)]);
    }
    const a = (await redis(['HGETALL', 'ranger'])) || [];
    res.status(200).json(a.filter((_, i) => i % 2).map((s) => JSON.parse(s)));
  } catch (e) {
    res.status(500).json({ erro: 'Erro no banco de dados' });
  }
};
