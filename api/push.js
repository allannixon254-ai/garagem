// Notificações: guarda os celulares e, à noite, envia o resumo das voltas rápidas
const webpush = require('web-push');
module.exports = async (req, res) => {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  res.setHeader('Cache-Control', 'no-store');
  if (!url || !token) return res.status(503).json({ erro: 'Banco não configurado' });
  const redis = async (cmd) => {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(cmd) });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  };
  const hash = async (k) => ((await redis(['HGETALL', k])) || []).filter((_, i) => i % 2).map((s) => JSON.parse(s));
  try {
    // chaves criadas automaticamente na primeira vez
    await redis(['SET', 'ranger:vapid', JSON.stringify(webpush.generateVAPIDKeys()), 'NX']);
    const k = JSON.parse(await redis(['GET', 'ranger:vapid']));
    webpush.setVapidDetails('https://' + req.headers.host, k.publicKey, k.privateKey);
    const enviar = async (p, msg) => {
      try { await webpush.sendNotification(p.sub, JSON.stringify(msg)); }
      catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) await redis(['HDEL', 'ranger:push', p.sub.endpoint]);
      }
    };
    const cron = String(req.headers['user-agent']).startsWith('vercel-cron');
    if (!cron) {
      const pin = process.env.PIN;
      if (pin && req.headers['x-pin'] !== encodeURIComponent(pin)) return res.status(401).json({ erro: 'PIN incorreto' });
      if (req.method === 'POST') {
        const { quem, sub } = req.body;
        const p = { quem, sub };
        await redis(['HSET', 'ranger:push', sub.endpoint, JSON.stringify(p)]);
        await enviar(p, { texto: 'Notificações ativadas para ' + quem + '.', url: '/' });
      }
      return res.status(200).json({ chave: k.publicKey });
    }
    // dia que acabou de terminar (Bahia, UTC-3)
    const dia = new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);
    if (!(await redis(['SET', 'ranger:enviado:' + dia, '1', 'NX', 'EX', '172800']))) return res.status(200).json({ ok: 'já enviado' });
    const itens = (await hash('ranger')).filter((i) => i.id !== 'cfg');
    const brl = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');
    for (const p of await hash('ranger:push')) {
      const voltas = itens.filter((i) => i.quem === p.quem && i.rapida && i.dataP.startsWith(dia));
      const partes = [];
      let link = '';
      for (const v of ['ranger', 'xre']) {
        const doDia = voltas.filter((i) => (i.veic || 'ranger') === v);
        const saldo = itens.filter((i) => i.quem === p.quem && (i.veic || 'ranger') === v).reduce((t, i) => t + (i.custo || 0) - (i.pago || 0), 0);
        const valor = Math.min(saldo, doDia.reduce((t, i) => t + i.custo, 0));
        if (valor < 0.01) continue;
        const litros = doDia.reduce((t, i) => t + i.litros, 0).toFixed(2).replace('.', ',');
        partes.push(brl(valor) + ' na ' + (v === 'xre' ? 'XRE' : 'Ranger') + ' (' + litros + ' L)');
        if (!link) link = '/?v=' + v + '&valor=' + valor.toFixed(2) + '&quem=' + encodeURIComponent(p.quem);
      }
      if (partes.length) await enviar(p, { texto: `Você fez ${voltas.length} volta(s) rápida(s) e precisa abastecer ${partes.join(' e ')}. Você já fez isso?`, url: link });
    }
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(500).json({ erro: 'Erro ao notificar' });
  }
};
