/* LC.interactions — seleção de intervalo (arrastar ou dois cliques) e modal de edição. */
window.LC = window.LC || {};

LC.interactions = (function () {
  const D = LC.dates;

  let elGrade = null;
  let elDica = null;
  let el = {};                 // referências do modal

  let arrasto = null;          // { ancora, ultimo, moveu }
  let armado = null;           // data inicial aguardando a data final
  let ultimoFoiToque = false;  // a última interação na grade veio do dedo
  let edicaoId = null;         // evento em edição no modal (null = criação)
  let rascunho = { inicio: null, fim: null, categoriaId: null };

  /* ---------- dica da toolbar ---------- */

  function dica(texto) {
    if (!elDica) return;
    elDica.textContent = texto || '';
    elDica.classList.toggle('visivel', !!texto);
  }

  /* ---------- seleção ---------- */

  /**
   * Célula de dia sob o ponteiro, atravessando a camada de marcos. No estilo
   * "escrito" os nomes cobrem os dias, então olhar só o elemento do topo não
   * basta — é preciso varrer a pilha até achar o dia.
   */
  function celulaSob(x, y) {
    const pilha = document.elementsFromPoint(x, y);
    for (let i = 0; i < pilha.length; i++) {
      const el = pilha[i];
      if (el.classList && el.classList.contains('dia') && el.dataset.date) return el;
    }
    return null;
  }

  function dataDoEvento(e) {
    const cel = celulaSob(e.clientX, e.clientY);
    return cel ? cel.dataset.date : null;
  }

  function pintarPreview(a, b) {
    LC.render.limparClasse('is-preview');
    if (!a || !b) return;
    LC.render.celulasNoIntervalo(a, b).forEach(function (c) {
      c.classList.add('is-preview');
    });
  }

  function limparSelecao() {
    arrasto = null;
    armado = null;
    document.body.classList.remove('arrastando');
    LC.render.limparClasse('is-preview');
    LC.render.limparClasse('is-armado');
    dica('');
  }

  function armar(data) {
    armado = data;
    const cel = LC.render.celulaPorData(data);
    if (cel) cel.classList.add('is-armado');
    dica(ultimoFoiToque
      ? 'Início em ' + D.formatBR(data) + ' — toque na data final · toque aqui para cancelar'
      : 'Início em ' + D.formatBR(data) + ' — clique na data final · Esc cancela');
  }

  function aoPointerDown(e) {
    if (e.pointerType === 'touch') { iniciarToque(e); return; }
    ultimoFoiToque = false;
    if (e.button !== 0) return;

    const barra = e.target.closest('.barra');
    const cel = celulaSob(e.clientX, e.clientY);

    // sem dia embaixo (célula morta ou fora da grade): só resta editar o marco
    if (!cel) {
      if (barra) { e.preventDefault(); abrirEdicao(barra.dataset.id); }
      return;
    }

    e.preventDefault();
    // o marco sob o ponteiro só abre no clique; se houver arrasto, vira seleção
    arrasto = { ancora: cel.dataset.date, ultimo: cel.dataset.date, moveu: false, barraId: barra ? barra.dataset.id : null };
    document.body.classList.add('arrastando');
    document.addEventListener('pointermove', aoPointerMove);
    document.addEventListener('pointerup', aoPointerUp, { once: true });
  }

  function aoPointerMove(e) {
    if (!arrasto) return;
    const data = dataDoEvento(e);
    if (!data || data === arrasto.ultimo) return;
    arrasto.ultimo = data;
    if (data !== arrasto.ancora) arrasto.moveu = true;
    pintarPreview(arrasto.ancora, arrasto.ultimo);
    if (arrasto.moveu) {
      const n = Math.abs(D.diffDias(arrasto.ancora, arrasto.ultimo)) + 1;
      dica(n + (n === 1 ? ' dia selecionado' : ' dias selecionados'));
    }
  }

  function aoPointerUp() {
    document.removeEventListener('pointermove', aoPointerMove);
    document.removeEventListener('pointercancel', cancelarArrasto);
    document.body.classList.remove('arrastando');
    if (!arrasto) return;

    const { ancora, ultimo, moveu, barraId } = arrasto;
    arrasto = null;

    if (moveu) {
      LC.render.limparClasse('is-armado');
      armado = null;
      abrirCriacao(ancora, ultimo);
      return;
    }

    cliqueParado(ancora, barraId);
  }

  /** Clique (ou toque) sem arrasto: abre o marco, arma o início ou fecha o intervalo. */
  function cliqueParado(data, barraId) {
    LC.render.limparClasse('is-preview');

    // clique parado sobre um marco: abre para edição (abrirEdicao já limpa a seleção)
    if (barraId) { abrirEdicao(barraId); return; }
    if (!data) return;

    // clique simples num dia livre: arma o início, ou fecha o intervalo
    if (armado) {
      const inicio = armado;
      armado = null;
      LC.render.limparClasse('is-armado');
      dica('');
      abrirCriacao(inicio, data);
    } else {
      armar(data);
    }
  }

  /* ---------- toque ----------
   No dedo, arrastar precisa continuar rolando a página. Então:
   - toque rápido = clique (dois toques criam o marco; tocar num marco o abre);
   - deslizar logo de cara = rolagem normal, nada é selecionado;
   - segurar ~0,4 s e depois deslizar = desenhar o intervalo, com a rolagem travada. */

  const TOQUE_FOLGA = 10;        // px que o dedo pode tremer sem virar rolagem
  const TOQUE_LONGO = 400;       // ms até o toque parado virar arrasto
  let toque = null;              // { x, y, id, data, barraId, timer }

  function iniciarToque(e) {
    if (toque || arrasto) return;                 // segundo dedo: ignora
    ultimoFoiToque = true;
    const barra = e.target.closest('.barra');
    const cel = celulaSob(e.clientX, e.clientY);
    if (!cel && !barra) return;

    toque = {
      x: e.clientX, y: e.clientY, id: e.pointerId,
      data: cel ? cel.dataset.date : null,
      barraId: barra ? barra.dataset.id : null,
      timer: null
    };
    if (cel) toque.timer = setTimeout(comecarArrastoToque, TOQUE_LONGO);
    document.addEventListener('pointermove', aoToqueMove);
    document.addEventListener('pointerup', aoToqueFim);
    document.addEventListener('pointercancel', encerrarToque);
  }

  function encerrarToque() {
    if (toque) clearTimeout(toque.timer);
    toque = null;
    document.removeEventListener('pointermove', aoToqueMove);
    document.removeEventListener('pointerup', aoToqueFim);
    document.removeEventListener('pointercancel', encerrarToque);
  }

  function aoToqueMove(e) {
    if (!toque || e.pointerId !== toque.id) return;
    // o dedo andou antes do toque longo: é rolagem, não seleção
    if (Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > TOQUE_FOLGA) encerrarToque();
  }

  function aoToqueFim(e) {
    if (!toque || e.pointerId !== toque.id) return;
    const t = toque;
    encerrarToque();
    cliqueParado(t.data, t.barraId);
  }

  function comecarArrastoToque() {
    const t = toque;
    encerrarToque();
    if (!t || !t.data) return;
    arrasto = { ancora: t.data, ultimo: t.data, moveu: false, barraId: t.barraId };
    document.body.classList.add('arrastando');
    pintarPreview(t.data, t.data);
    if (navigator.vibrate) navigator.vibrate(12);
    dica('Arraste até a data final');
    document.addEventListener('pointermove', aoPointerMove);
    document.addEventListener('pointerup', aoPointerUp, { once: true });
    document.addEventListener('pointercancel', cancelarArrasto, { once: true });
  }

  function cancelarArrasto() {
    document.removeEventListener('pointermove', aoPointerMove);
    document.removeEventListener('pointerup', aoPointerUp);
    limparSelecao();
  }

  /** Com o arrasto do dedo em curso, segura a rolagem nativa da página. */
  function travarRolagem(e) {
    if (arrasto && ultimoFoiToque) e.preventDefault();
  }

  function aoKeyDownGrade(e) {
    const barra = e.target.closest && e.target.closest('.barra');
    if (barra && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      abrirEdicao(barra.dataset.id);
    }
  }

  /** Reaplica destaques visuais depois que a grade é reconstruída. */
  function reaplicar() {
    if (armado) {
      const cel = LC.render.celulaPorData(armado);
      if (cel) cel.classList.add('is-armado');
      else { armado = null; dica(''); }
    }
  }

  /* ---------- modal ---------- */

  function ordenar(a, b) {
    return D.serial(b) < D.serial(a) ? [b, a] : [a, b];
  }

  function abrirCriacao(a, b) {
    const par = ordenar(a, b);
    edicaoId = null;
    rascunho = {
      inicio: par[0],
      fim: par[1],
      categoriaId: (LC.store.categorias()[0] || {}).id || null
    };
    preencherModal({ titulo: '', descricao: '' });
    el.tituloModal.textContent = 'Novo marco';
    el.excluir.hidden = true;
    abrir();
    el.titulo.focus();
  }

  function abrirEdicao(id) {
    const ev = LC.store.eventoPorId(id);
    if (!ev) return;
    limparSelecao();
    edicaoId = id;
    rascunho = { inicio: ev.inicio, fim: ev.fim, categoriaId: ev.categoriaId };
    preencherModal(ev);
    el.tituloModal.textContent = 'Editar marco';
    el.excluir.hidden = false;
    abrir();
    // no celular, focar abriria o teclado por cima do marco que se quer ler
    if (!ultimoFoiToque) {
      el.titulo.focus();
      el.titulo.select();
    }
  }

  function preencherModal(ev) {
    el.titulo.value = ev.titulo || '';
    el.descricao.value = ev.descricao || '';
    el.inicio.value = rascunho.inicio;
    el.fim.value = rascunho.fim;
    montarPills();
    atualizarDuracao();
  }

  function montarPills() {
    el.categorias.innerHTML = '';
    const lista = LC.store.categorias().concat([{ id: null, nome: 'Sem categoria', cor: '#64748b' }]);
    lista.forEach(function (cat) {
      const p = document.createElement('button');
      p.type = 'button';
      p.className = 'pill' + (cat.id === rascunho.categoriaId ? ' ativa' : '');
      p.style.setProperty('--pill-cor', cat.cor);
      p.innerHTML = '<span class="pill-dot"></span>' + cat.nome;
      p.addEventListener('click', function () {
        rascunho.categoriaId = cat.id;
        montarPills();
      });
      el.categorias.appendChild(p);
    });
  }

  function atualizarDuracao() {
    const a = el.inicio.value, b = el.fim.value;
    if (!D.ehISOValido(a) || !D.ehISOValido(b)) {
      el.duracao.textContent = 'Informe datas válidas.';
      el.duracao.classList.add('erro');
      return;
    }
    el.duracao.classList.remove('erro');
    const par = ordenar(a, b);
    const n = D.duracao(par[0], par[1]);
    el.duracao.textContent = D.formatBR(par[0]) + ' → ' + D.formatBR(par[1]) +
      ' · ' + n + (n === 1 ? ' dia' : ' dias');
  }

  function abrir() {
    el.overlay.hidden = false;
    document.body.classList.add('modal-aberto');
  }

  function fechar() {
    el.overlay.hidden = true;
    document.body.classList.remove('modal-aberto');
    edicaoId = null;
    limparSelecao();          // cancelar não deixa o intervalo nem a dica para trás
  }

  function salvar() {
    const a = el.inicio.value, b = el.fim.value;
    if (!D.ehISOValido(a) || !D.ehISOValido(b)) {
      el.inicio.focus();
      return;
    }
    const par = ordenar(a, b);
    const dados = {
      titulo: el.titulo.value.trim(),
      descricao: el.descricao.value.trim(),
      categoriaId: rascunho.categoriaId,
      inicio: par[0],
      fim: par[1]
    };
    if (edicaoId) LC.store.atualizarEvento(edicaoId, dados);
    else LC.store.criarEvento(dados);
    fechar();
    limparSelecao();
  }

  function excluir() {
    if (!edicaoId) return;
    const ev = LC.store.eventoPorId(edicaoId);
    const nome = ev && ev.titulo ? '"' + ev.titulo + '"' : 'este marco';
    if (!window.confirm('Excluir ' + nome + '? Essa ação não pode ser desfeita.')) return;
    LC.store.excluirEvento(edicaoId);
    fechar();
  }

  /* ---------- init ---------- */

  function init(refs) {
    elGrade = refs.grade;
    elDica = refs.dica;
    el = refs.modal;

    elGrade.addEventListener('pointerdown', aoPointerDown);
    elGrade.addEventListener('keydown', aoKeyDownGrade);
    document.addEventListener('touchmove', travarRolagem, { passive: false });
    // no celular a dica flutua sobre a grade; tocar nela desarma a seleção
    if (elDica) elDica.addEventListener('click', function () { if (armado) limparSelecao(); });

    el.fechar.addEventListener('click', fechar);
    el.cancelar.addEventListener('click', fechar);
    el.salvar.addEventListener('click', salvar);
    el.excluir.addEventListener('click', excluir);
    el.inicio.addEventListener('change', atualizarDuracao);
    el.fim.addEventListener('change', atualizarDuracao);
    el.overlay.addEventListener('pointerdown', function (e) {
      if (e.target === el.overlay) fechar();
    });
    el.overlay.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        salvar();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!el.overlay.hidden) fechar();
      else limparSelecao();
    });
  }

  return {
    init: init,
    reaplicar: reaplicar,
    limparSelecao: limparSelecao,
    abrirEdicao: abrirEdicao,
    abrirCriacao: abrirCriacao,
    modalAberto: function () { return el.overlay && !el.overlay.hidden; }
  };
})();
