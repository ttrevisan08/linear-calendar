/* /api/keepalive — mantém o banco do Upstash "ativo".
 *
 * O plano Free do Upstash arquiva bancos que passam algumas semanas sem
 * receber comandos. Como a sincronização só fala com o banco quando o app está
 * aberto, semanas sem abrir o Linear deixariam o banco parado. Um cron da
 * Vercel (vercel.json) chama esta rota uma vez por dia, e ela grava um
 * carimbo de data/hora numa chave separada — os marcos não são tocados.
 *
 * A Vercel envia "Authorization: Bearer <CRON_SECRET>" nas chamadas do cron;
 * qualquer outra chamada sem esse cabeçalho recebe 401.
 */

const crypto = require('crypto');

function autorizado(cabecalho) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return false;
  const a = crypto.createHash('sha256').update(String(cabecalho || '')).digest();
  const b = crypto.createHash('sha256').update('Bearer ' + segredo).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (!autorizado(req.headers.authorization)) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ erro: 'Não autorizado.' }));
  }

  const ns = process.env.SYNC_NAMESPACE || 'lc';
  const agora = new Date().toISOString();

  try {
    const r = await fetch(process.env.KV_REST_API_URL, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.KV_REST_API_TOKEN,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['SET', ns + ':keepalive', agora])
    });
    const corpo = await r.json();
    if (!r.ok || corpo.error) throw new Error(corpo.error || 'Upstash respondeu ' + r.status);
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, em: agora }));
  } catch (err) {
    console.error('[keepalive]', err.message);
    res.statusCode = 502;
    return res.end(JSON.stringify({ erro: 'Falha ao falar com o armazenamento.' }));
  }
};
