/* LC.store — estado da aplicação, persistência em localStorage e backup JSON. */
window.LC = window.LC || {};

LC.store = (function () {
  const CHAVE = 'linear-calendar:v1';
  const VERSAO = 1;

  const PALETA = [
    '#5b7cfa', '#8b5cf6', '#ec4899', '#ef4444', '#f97316',
    '#eab308', '#22c55e', '#14b8a6', '#06b6d4', '#64748b'
  ];

  const ouvintes = [];
  const ouvintesDados = [];   // só mudanças em marcos/categorias — é o que a sincronização envia
  let salvarTimer = null;
  let estado = null;

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function categoriasPadrao() {
    return [
      { id: 'cat-academico',  nome: 'Acadêmico',            cor: '#5b7cfa' },
      { id: 'cat-viagens',    nome: 'Viagens/Recessos',     cor: '#22c55e' },
      { id: 'cat-projetos',   nome: 'Projetos',             cor: '#f97316' },
      { id: 'cat-pessoal',    nome: 'Transições Pessoais',  cor: '#8b5cf6' }
    ];
  }

  /* Preferências de visualização. Cada chave é independente e puramente visual —
     nenhuma delas altera os dados. */
  function viewPadrao() {
    return {
      numeroDia: true,        // número do dia na célula
      diaSemana: true,        // abreviação do dia da semana ("QUI")
      semana: 'off',          // número da semana ISO: 'off' | 'segundas' | 'todos'
      fimDeSemana: true,      // tint em sábados e domingos
      divisorSemana: true,    // borda mais forte nas segundas
      hoje: true,             // realce do dia atual
      regua: true,            // régua superior 1–31
      rotuloBarra: true,      // título dentro das barras
      densidade: 'confortavel', // 'compacta' | 'confortavel' | 'espacosa'
      estiloMarco: 'escrito', // 'escrito' (nome sobre os dias) | 'barra' (faixa fina abaixo)
      altBarra: 'normal',     // 'fina' | 'normal' | 'alta' — só afeta o estilo 'barra'
      anos: 1                 // quantos blocos de 12 meses exibir (1–3)
    };
  }

  const VIEW_ENUM = {
    semana: ['off', 'segundas', 'todos'],
    densidade: ['compacta', 'confortavel', 'espacosa'],
    estiloMarco: ['escrito', 'barra'],
    altBarra: ['fina', 'normal', 'alta']
  };

  function normalizaView(bruto) {
    const base = viewPadrao();
    if (!bruto || typeof bruto !== 'object') return base;
    const out = {};
    Object.keys(base).forEach(function (k) {
      const v = bruto[k];
      if (k === 'anos') {
        out[k] = Number.isInteger(v) && v >= 1 && v <= 3 ? v : base[k];
      } else if (VIEW_ENUM[k]) {
        out[k] = VIEW_ENUM[k].indexOf(v) !== -1 ? v : base[k];
      } else {
        out[k] = typeof v === 'boolean' ? v : base[k];
      }
    });
    return out;
  }

  function estadoPadrao() {
    const hoje = LC.dates.parseISO(LC.dates.hojeISO());
    return {
      version: VERSAO,
      settings: { mode: 'civil', year: hoje.ano, theme: 'dark' },
      view: viewPadrao(),
      categories: categoriasPadrao(),
      events: []
    };
  }

  /* ---------- validação / normalização ---------- */

  function normalizaCategoria(c) {
    if (!c || typeof c !== 'object') return null;
    const nome = typeof c.nome === 'string' ? c.nome.trim() : '';
    const cor = /^#[0-9a-fA-F]{6}$/.test(c.cor) ? c.cor : PALETA[0];
    if (!nome) return null;
    return { id: typeof c.id === 'string' && c.id ? c.id : uid(), nome: nome, cor: cor };
  }

  function normalizaEvento(e) {
    if (!e || typeof e !== 'object') return null;
    if (!LC.dates.ehISOValido(e.inicio) || !LC.dates.ehISOValido(e.fim)) return null;
    let inicio = e.inicio, fim = e.fim;
    if (LC.dates.serial(fim) < LC.dates.serial(inicio)) { const t = inicio; inicio = fim; fim = t; }
    return {
      id: typeof e.id === 'string' && e.id ? e.id : uid(),
      titulo: typeof e.titulo === 'string' ? e.titulo : '',
      descricao: typeof e.descricao === 'string' ? e.descricao : '',
      categoriaId: typeof e.categoriaId === 'string' ? e.categoriaId : null,
      inicio: inicio,
      fim: fim,
      criadoEm: typeof e.criadoEm === 'string' ? e.criadoEm : new Date().toISOString(),
      editadoEm: typeof e.editadoEm === 'string' ? e.editadoEm : new Date().toISOString()
    };
  }

  /** Aceita um objeto cru (localStorage ou arquivo importado) e devolve estado válido, ou null. */
  function normalizaEstado(bruto) {
    if (!bruto || typeof bruto !== 'object') return null;
    if (!Array.isArray(bruto.events) || !Array.isArray(bruto.categories)) return null;

    const base = estadoPadrao();
    const cats = bruto.categories.map(normalizaCategoria).filter(Boolean);
    const evs = bruto.events.map(normalizaEvento).filter(Boolean);
    const s = bruto.settings && typeof bruto.settings === 'object' ? bruto.settings : {};

    return {
      version: VERSAO,
      settings: {
        mode: s.mode === 'academico' ? 'academico' : 'civil',
        year: Number.isInteger(s.year) && s.year > 1900 && s.year < 2200 ? s.year : base.settings.year,
        theme: s.theme === 'light' ? 'light' : 'dark'
      },
      view: normalizaView(bruto.view),
      categories: cats.length ? cats : base.categories,
      events: evs
    };
  }

  /* ---------- persistência ---------- */

  function carregar() {
    let bruto = null;
    try {
      const txt = localStorage.getItem(CHAVE);
      if (txt) bruto = JSON.parse(txt);
    } catch (err) {
      console.warn('Não foi possível ler os dados salvos; começando do zero.', err);
    }
    estado = normalizaEstado(bruto) || estadoPadrao();
    return estado;
  }

  function gravarAgora() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(estado));
    } catch (err) {
      console.error('Falha ao salvar no localStorage.', err);
    }
  }

  function agendarGravacao() {
    clearTimeout(salvarTimer);
    salvarTimer = setTimeout(gravarAgora, 200);
  }

  /**
   * Notifica a UI e persiste. `dados` diz se marcos/categorias mudaram (e não só
   * preferências de tela); `remoto` diz se a mudança veio da sincronização.
   */
  function commit(dados, remoto) {
    // o que veio da nuvem é gravado na hora: a revisão já foi anotada, e fechar
    // o app nos 200 ms seguintes deixaria aqui uma cópia velha tida como atual
    if (remoto) { clearTimeout(salvarTimer); gravarAgora(); }
    else agendarGravacao();
    ouvintes.forEach(function (fn) { fn(estado); });
    if (dados) ouvintesDados.forEach(function (fn) { fn({ remoto: !!remoto }); });
  }

  // fechar ou esconder o app (comum no iPhone) não pode perder a última gravação
  window.addEventListener('pagehide', function () { clearTimeout(salvarTimer); if (estado) gravarAgora(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && estado) { clearTimeout(salvarTimer); gravarAgora(); }
  });

  function aoMudar(fn) {
    ouvintes.push(fn);
  }

  function aoMudarDados(fn) {
    ouvintesDados.push(fn);
  }

  /* ---------- leitura ---------- */

  function get() { return estado; }
  function settings() { return estado.settings; }
  function view() { return estado.view; }
  function categorias() { return estado.categories; }
  function eventos() { return estado.events; }

  function categoriaPorId(id) {
    if (!id) return null;
    return estado.categories.find(function (c) { return c.id === id; }) || null;
  }

  function eventoPorId(id) {
    return estado.events.find(function (e) { return e.id === id; }) || null;
  }

  function corDoEvento(ev) {
    const cat = categoriaPorId(ev.categoriaId);
    return cat ? cat.cor : '#64748b';
  }

  /* ---------- escrita ---------- */

  function setSettings(patch) {
    Object.assign(estado.settings, patch);
    commit();
  }

  function setView(patch) {
    estado.view = normalizaView(Object.assign({}, estado.view, patch));
    commit();
  }

  function resetView() {
    estado.view = viewPadrao();
    commit();
  }

  /** Anos cobertos por pelo menos um marco — usado para marcar o seletor de ano. */
  function anosComMarcos() {
    const set = new Set();
    estado.events.forEach(function (e) {
      const a = LC.dates.parseISO(e.inicio).ano;
      const b = LC.dates.parseISO(e.fim).ano;
      for (let y = a; y <= b; y++) set.add(y);
    });
    return set;
  }

  function criarEvento(dados) {
    const ev = normalizaEvento(Object.assign({ id: uid() }, dados));
    if (!ev) return null;
    estado.events.push(ev);
    commit(true);
    return ev;
  }

  function atualizarEvento(id, patch) {
    const idx = estado.events.findIndex(function (e) { return e.id === id; });
    if (idx === -1) return null;
    const merged = Object.assign({}, estado.events[idx], patch, { editadoEm: new Date().toISOString() });
    const ev = normalizaEvento(merged);
    if (!ev) return null;
    estado.events[idx] = ev;
    commit(true);
    return ev;
  }

  function excluirEvento(id) {
    const antes = estado.events.length;
    estado.events = estado.events.filter(function (e) { return e.id !== id; });
    if (estado.events.length !== antes) commit(true);
  }

  function criarCategoria(nome, cor) {
    const cat = normalizaCategoria({ id: uid(), nome: nome || 'Nova categoria', cor: cor || proximaCor() });
    estado.categories.push(cat);
    commit(true);
    return cat;
  }

  function proximaCor() {
    const usadas = estado.categories.map(function (c) { return c.cor.toLowerCase(); });
    const livre = PALETA.find(function (c) { return usadas.indexOf(c) === -1; });
    return livre || PALETA[estado.categories.length % PALETA.length];
  }

  function atualizarCategoria(id, patch) {
    const idx = estado.categories.findIndex(function (c) { return c.id === id; });
    if (idx === -1) return;
    const merged = Object.assign({}, estado.categories[idx], patch);
    const cat = normalizaCategoria(merged);
    if (!cat) return;
    cat.id = id;
    estado.categories[idx] = cat;
    commit(true);
  }

  /** Excluir categoria NÃO exclui eventos — eles caem para "Sem categoria". */
  function excluirCategoria(id) {
    estado.categories = estado.categories.filter(function (c) { return c.id !== id; });
    estado.events.forEach(function (e) {
      if (e.categoriaId === id) e.categoriaId = null;
    });
    commit(true);
  }

  /* ---------- backup ---------- */

  /** O backup como texto, com o nome de arquivo do dia. */
  function backup() {
    return {
      nome: 'linear-calendar-' + LC.dates.hojeISO() + '.json',
      texto: JSON.stringify(estado, null, 2)
    };
  }

  function exportar() {
    const nome = backup().nome;
    const blob = new Blob([backup().texto], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return nome;
  }

  /**
   * Aplica um backup. modo = 'substituir' | 'mesclar'.
   * Na mesclagem, eventos e categorias com id repetido são ignorados (o local vence).
   */
  function importar(bruto, modo) {
    const novo = normalizaEstado(bruto);
    if (!novo) throw new Error('Arquivo inválido: não parece um backup do Linear Calendar.');

    if (modo === 'mesclar') {
      const idsCat = new Set(estado.categories.map(function (c) { return c.id; }));
      novo.categories.forEach(function (c) {
        if (!idsCat.has(c.id)) { estado.categories.push(c); idsCat.add(c.id); }
      });
      const idsEv = new Set(estado.events.map(function (e) { return e.id; }));
      novo.events.forEach(function (e) {
        if (!idsEv.has(e.id)) { estado.events.push(e); idsEv.add(e.id); }
      });
    } else {
      estado = novo;
    }
    commit(true);
    return { categorias: novo.categories.length, eventos: novo.events.length };
  }

  /* ---------- sincronização ----------
     Só marcos e categorias viajam entre aparelhos; ano, modo, tema e
     preferências de visualização são de cada tela. */

  function dadosSync() {
    return {
      categories: JSON.parse(JSON.stringify(estado.categories)),
      events: JSON.parse(JSON.stringify(estado.events))
    };
  }

  function normalizaDados(d) {
    if (!d || !Array.isArray(d.categories) || !Array.isArray(d.events)) return null;
    return {
      categories: d.categories.map(normalizaCategoria).filter(Boolean),
      events: d.events.map(normalizaEvento).filter(Boolean)
    };
  }

  /** Substitui marcos e categorias pelos do outro aparelho. */
  function aplicarSync(d) {
    const n = normalizaDados(d);
    if (!n) return false;
    estado.categories = n.categories.length ? n.categories : categoriasPadrao();
    estado.events = n.events;
    commit(true, true);
    return true;
  }

  /**
   * Junta os dois lados: tudo o que existe em qualquer um deles fica; quando o
   * mesmo marco foi editado nos dois, vence a edição mais recente.
   */
  function mesclarSync(d) {
    const n = normalizaDados(d);
    if (!n) return false;
    const cats = new Map(estado.categories.map(function (c) { return [c.id, c]; }));
    n.categories.forEach(function (c) { if (!cats.has(c.id)) cats.set(c.id, c); });
    const evs = new Map(estado.events.map(function (e) { return [e.id, e]; }));
    n.events.forEach(function (e) {
      const meu = evs.get(e.id);
      if (!meu || e.editadoEm > meu.editadoEm) evs.set(e.id, e);
    });
    estado.categories = Array.from(cats.values());
    estado.events = Array.from(evs.values());
    commit(true);           // resultado novo: precisa voltar para a nuvem
    return true;
  }

  function apagarTudo() {
    estado.events = [];
    commit(true);
  }

  return {
    PALETA: PALETA,
    uid: uid,
    carregar: carregar,
    aoMudar: aoMudar,
    aoMudarDados: aoMudarDados,
    dadosSync: dadosSync,
    aplicarSync: aplicarSync,
    mesclarSync: mesclarSync,
    get: get,
    settings: settings,
    view: view,
    setView: setView,
    resetView: resetView,
    viewPadrao: viewPadrao,
    anosComMarcos: anosComMarcos,
    categorias: categorias,
    eventos: eventos,
    categoriaPorId: categoriaPorId,
    eventoPorId: eventoPorId,
    corDoEvento: corDoEvento,
    setSettings: setSettings,
    criarEvento: criarEvento,
    atualizarEvento: atualizarEvento,
    excluirEvento: excluirEvento,
    criarCategoria: criarCategoria,
    atualizarCategoria: atualizarCategoria,
    excluirCategoria: excluirCategoria,
    exportar: exportar,
    backup: backup,
    importar: importar,
    apagarTudo: apagarTudo
  };
})();
