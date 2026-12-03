/* LC.sync — mantém marcos e categorias iguais entre aparelhos via /api/sync.
 *
 * Modelo: o servidor guarda uma cópia com um número de revisão. Cada aparelho
 * lembra a última revisão que viu e se tem mudanças ainda não enviadas.
 *   - abriu o app / voltou para ele → busca; se a nuvem andou e aqui não há
 *     nada pendente, adota a versão da nuvem;
 *   - mudou algo aqui → envia (com a revisão que conhecia);
 *   - os dois lados mudaram → pergunta ao usuário o que fazer antes de seguir.
 * Sem internet, tudo continua funcionando localmente e é enviado depois.
 */
window.LC = window.LC || {};

LC.sync = (function () {
  const CHAVE_META = 'linear-calendar:sync';
  const ESPERA_ENVIO = 1200;         // ms depois da última mudança
  const INTERVALO_BUSCA = 60 * 1000; // com o app aberto e visível

  const disponivel = /^https?:$/.test(location.protocol);

  let meta = { chave: null, rev: 0, pendente: false, ultimoSync: null };
  let status = 'desligado';          // desligado | sincronizando | ok | offline | erro | conflito | chave
  let emCurso = false;
  let deNovo = false;                // outra rodada pedida enquanto uma estava em curso
  let versaoLocal = 0;               // conta mudanças locais, para saber se algo mudou durante o envio
  let envioTimer = null;
  let conflito = null;               // documento remoto aguardando decisão
  const ouvintes = [];

  /* ---------- estado persistido ---------- */

  function lerMeta() {
    try {
      const txt = localStorage.getItem(CHAVE_META);
      if (txt) Object.assign(meta, JSON.parse(txt));
    } catch (err) { /* sem storage: sincronização fica desligada */ }
  }

  function gravarMeta() {
    try { localStorage.setItem(CHAVE_META, JSON.stringify(meta)); } catch (err) { /* ignora */ }
  }

  function mudarStatus(s) {
    status = s;
    ouvintes.forEach(function (fn) { fn(info()); });
  }

  function info() {
    return {
      disponivel: disponivel,
      ativo: !!meta.chave,
      status: status,
      pendente: meta.pendente,
      ultimoSync: meta.ultimoSync,
      conflito: conflito
    };
  }

  /* ---------- rede ---------- */

  function req(metodo, corpo) {
    return fetch('api/sync', {
      method: metodo,
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'x-sync-key': meta.chave },
      body: corpo ? JSON.stringify(corpo) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return { status: r.status, corpo: j };
      });
    });
  }

  function falhaDeRede() {
    mudarStatus(navigator.onLine === false ? 'offline' : 'erro');
  }

  /* ---------- ciclo ---------- */

  /** Uma rodada completa: busca a nuvem, decide, e envia se houver algo pendente. */
  function rodada() {
    if (!meta.chave || conflito) return Promise.resolve();
    if (emCurso) { deNovo = true; return Promise.resolve(); }
    emCurso = true;
    mudarStatus('sincronizando');

    return req('GET')
      .then(function (r) {
        if (r.status === 401) return chaveRecusada();
        if (r.status !== 200) throw new Error('GET ' + r.status);
        return decidir(r.corpo);
      })
      .catch(falhaDeRede)
      .then(function () {
        emCurso = false;
        if (deNovo) { deNovo = false; return rodada(); }
      });
  }

  function decidir(remoto) {
    const revRemota = remoto.rev || 0;

    if (revRemota === meta.rev) {
      return meta.pendente ? enviar() : concluido();
    }

    if (revRemota < meta.rev) {
      // a nuvem foi zerada ou recriada: este aparelho recoloca o que tem
      meta.rev = revRemota;
      meta.pendente = true;
      gravarMeta();
      return enviar();
    }

    // a nuvem andou
    if (!meta.pendente) {
      adotar(remoto);
      return concluido();
    }
    abrirConflito(remoto);
  }

  function enviar() {
    const versaoEnviada = versaoLocal;
    return req('PUT', { baseRev: meta.rev, dados: LC.store.dadosSync() }).then(function (r) {
      if (r.status === 401) return chaveRecusada();
      if (r.status === 409) return decidirAposRecusa(r.corpo);
      if (r.status !== 200) throw new Error('PUT ' + r.status);
      meta.rev = r.corpo.rev;
      // se algo mudou aqui enquanto o envio viajava, continua pendente
      meta.pendente = versaoLocal !== versaoEnviada;
      gravarMeta();
      if (meta.pendente) agendarEnvio();
      return concluido();
    });
  }

  /** O servidor recusou o envio porque outro aparelho gravou antes. */
  function decidirAposRecusa(remoto) {
    abrirConflito(remoto);
  }

  function adotar(remoto) {
    if (remoto.dados) LC.store.aplicarSync(remoto.dados);
    meta.rev = remoto.rev || 0;
    meta.pendente = false;
    gravarMeta();
  }

  function concluido() {
    meta.ultimoSync = new Date().toISOString();
    gravarMeta();
    mudarStatus(meta.pendente ? 'sincronizando' : 'ok');
  }

  function chaveRecusada() {
    mudarStatus('chave');
  }

  function abrirConflito(remoto) {
    conflito = remoto;
    mudarStatus('conflito');
  }

  /**
   * Resolve o conflito aberto.
   *   'juntar' → mantém tudo dos dois lados e envia o resultado
   *   'nuvem'  → descarta as mudanças deste aparelho
   *   'local'  → sobrescreve a nuvem com este aparelho
   */
  function resolver(escolha) {
    const remoto = conflito;
    if (!remoto) return Promise.resolve();
    conflito = null;
    meta.rev = remoto.rev || 0;

    if (escolha === 'nuvem') {
      adotar(remoto);
      concluido();
      return Promise.resolve();
    }
    if (escolha === 'juntar' && remoto.dados) {
      LC.store.mesclarSync(remoto.dados);    // dispara aoMudarDados → pendente
    }
    meta.pendente = true;
    gravarMeta();
    return rodada();
  }

  function agendarEnvio() {
    clearTimeout(envioTimer);
    envioTimer = setTimeout(rodada, ESPERA_ENVIO);
  }

  function aoMudarDadosLocais(origem) {
    if (origem.remoto) return;
    versaoLocal++;
    if (!meta.chave) return;
    meta.pendente = true;
    gravarMeta();
    if (status === 'ok') mudarStatus('sincronizando');
    agendarEnvio();
  }

  /* ---------- ativar / desativar ---------- */

  function limparChave(k) {
    return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /**
   * Liga a sincronização com a chave informada. Se este aparelho já tem marcos
   * e a nuvem também, o conflito aparece na primeira rodada para o usuário escolher.
   */
  function ativar(chave) {
    const k = limparChave(chave);
    if (k.length < 12) return Promise.reject(new Error('Chave curta demais.'));
    const anterior = meta.chave;
    meta.chave = k;
    meta.rev = 0;
    meta.pendente = LC.store.eventos().length > 0;
    meta.ultimoSync = null;
    conflito = null;

    return req('GET').then(function (r) {
      if (r.status === 401) { meta.chave = anterior; throw new Error('Chave incorreta.'); }
      if (r.status !== 200) { meta.chave = anterior; throw new Error('Servidor indisponível (' + r.status + ').'); }
      gravarMeta();
      const remoto = r.corpo;
      // nuvem vazia, ou aparelho vazio: não há o que perguntar
      if (!remoto.rev) { meta.pendente = true; gravarMeta(); return rodada(); }
      if (!meta.pendente) { adotar(remoto); concluido(); return; }
      abrirConflito(remoto);
    }, function (err) {
      meta.chave = anterior;
      throw new Error('Sem conexão com o servidor.');
    });
  }

  function desativar() {
    clearTimeout(envioTimer);
    meta = { chave: null, rev: 0, pendente: false, ultimoSync: null };
    conflito = null;
    gravarMeta();
    mudarStatus('desligado');
  }

  /* ---------- init ---------- */

  function init() {
    LC.store.aoMudarDados(aoMudarDadosLocais);
    if (!disponivel) { mudarStatus('desligado'); return; }
    lerMeta();
    // os gatilhos ficam sempre ligados; sem chave, a rodada simplesmente não faz nada
    if (meta.chave) rodada();
    else mudarStatus('desligado');

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') rodada();
    });
    window.addEventListener('online', rodada);
    window.addEventListener('offline', function () { if (meta.chave) mudarStatus('offline'); });
    setInterval(function () {
      if (document.visibilityState === 'visible') rodada();
    }, INTERVALO_BUSCA);
  }

  return {
    init: init,
    info: info,
    aoMudarStatus: function (fn) { ouvintes.push(fn); },
    ativar: ativar,
    desativar: desativar,
    agora: rodada,
    resolver: resolver
  };
})();
