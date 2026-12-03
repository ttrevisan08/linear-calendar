/* /api/sync — guarda e devolve o backup do Linear Calendar no Upstash Redis.
 *
 *   GET  → { rev, atualizadoEm, dados }        (rev 0 e dados null se ainda não há nada)
 *   PUT  { baseRev, dados } → { rev }          (200)
 *                           → { rev, atualizadoEm, dados } (409: outro aparelho gravou antes)
 *
 * Toda chamada exige o cabeçalho x-sync-key igual à variável SYNC_KEY.
 * A gravação só acontece se a revisão no servidor ainda for a que o aparelho
 * conhecia (baseRev) — a checagem e a escrita rodam juntas num script Lua,
 * então dois aparelhos gravando ao mesmo tempo nunca se atropelam.
 */

const crypto = require('crypto');

const LIMITE_BYTES = 512 * 1024;

const GRAVAR_SE_REV = `
local rev = tonumber(redis.call('GET', KEYS[1]) or '0')
if rev ~= tonumber(ARGV[1]) then
  return {0, rev, redis.call('GET', KEYS[2]) or ''}
end
redis.call('SET', KEYS[1], rev + 1)
redis.call('SET', KEYS[2], ARGV[2])
return {1, rev + 1}
`;

function chaves() {
  const ns = process.env.SYNC_NAMESPACE || 'lc';
  return { rev: ns + ':rev', doc: ns + ':doc' };
}

/** Normaliza a chave digitada: maiúsculas, sem espaços nem hífens. */
function limparChave(k) {
  return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function chaveConfere(recebida) {
  const certa = limparChave(process.env.SYNC_KEY);
  if (!certa) return false;
  // compara os hashes, não as strings, para o tempo não revelar nada
  const a = crypto.createHash('sha256').update(limparChave(recebida)).digest();
  const b = crypto.createHash('sha256').update(certa).digest();
  return crypto.timingSafeEqual(a, b);
}

async function redis(comando) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Upstash não configurado');
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(comando)
  });
  const corpo = await r.json();
  if (!r.ok || corpo.error) throw new Error(corpo.error || 'Upstash respondeu ' + r.status);
  return corpo.result;
}

function responder(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

function lerCorpo(req) {
  // na Vercel o corpo já pode vir lido; num servidor Node puro, lê do stream
  if (req.body !== undefined) {
    return Promise.resolve(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  }
  return new Promise(function (ok, falha) {
    let txt = '';
    req.on('data', function (p) {
      txt += p;
      if (txt.length > LIMITE_BYTES) { falha(new Error('grande demais')); req.destroy(); }
    });
    req.on('end', function () { ok(txt); });
    req.on('error', falha);
  });
}

function docVazio() {
  return { rev: 0, atualizadoEm: null, dados: null };
}

function dadosValidos(d) {
  return d && typeof d === 'object' && Array.isArray(d.categories) && Array.isArray(d.events);
}

module.exports = async function handler(req, res) {
  if (!chaveConfere(req.headers['x-sync-key'])) {
    return responder(res, 401, { erro: 'Chave de sincronização inválida.' });
  }

  const k = chaves();

  try {
    if (req.method === 'GET') {
      const txt = await redis(['GET', k.doc]);
      return responder(res, 200, txt ? JSON.parse(txt) : docVazio());
    }

    if (req.method === 'PUT') {
      let corpo;
      try {
        const txt = await lerCorpo(req);
        if (txt.length > LIMITE_BYTES) return responder(res, 413, { erro: 'Backup grande demais.' });
        corpo = JSON.parse(txt);
      } catch (err) {
        return responder(res, 400, { erro: 'Corpo inválido.' });
      }
      const baseRev = corpo && corpo.baseRev;
      if (!Number.isInteger(baseRev) || baseRev < 0 || !dadosValidos(corpo.dados)) {
        return responder(res, 400, { erro: 'Esperado { baseRev, dados: { categories, events } }.' });
      }

      const doc = {
        rev: baseRev + 1,
        atualizadoEm: new Date().toISOString(),
        dados: { categories: corpo.dados.categories, events: corpo.dados.events }
      };
      const r = await redis(['EVAL', GRAVAR_SE_REV, '2', k.rev, k.doc, String(baseRev), JSON.stringify(doc)]);

      if (r[0] === 1) return responder(res, 200, { rev: r[1], atualizadoEm: doc.atualizadoEm });
      // outro aparelho gravou antes: devolve o que está lá para o cliente decidir
      return responder(res, 409, r[2] ? JSON.parse(r[2]) : docVazio());
    }

    res.setHeader('Allow', 'GET, PUT');
    return responder(res, 405, { erro: 'Método não suportado.' });
  } catch (err) {
    console.error('[sync]', err.message);
    return responder(res, 502, { erro: 'Falha ao falar com o armazenamento.' });
  }
};
