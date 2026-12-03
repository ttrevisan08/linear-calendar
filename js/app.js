/* LC.app — toolbar, painel de categorias, backup JSON, tema e inicialização. */
window.LC = window.LC || {};

LC.app = (function () {
  const D = LC.dates;
  const $ = function (id) { return document.getElementById(id); };

  let importPendente = null;

  /* ---------- tema ---------- */

  function aplicarTema() {
    const t = LC.store.settings().theme;
    document.documentElement.dataset.theme = t;
    $('btn-tema').textContent = t === 'dark' ? '☾' : '☀';
    $('btn-tema').title = t === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro';
  }

  /* ---------- preferências de visualização ---------- */

  /** Espelha as preferências em data-* no <body>; o CSS faz todo o resto. */
  function aplicarView() {
    const v = LC.store.view();
    const d = document.body.dataset;
    d.numDia = v.numeroDia ? 'on' : 'off';
    d.diaSemana = v.diaSemana ? 'on' : 'off';
    d.semana = v.semana;
    d.weekend = v.fimDeSemana ? 'on' : 'off';
    d.divisor = v.divisorSemana ? 'on' : 'off';
    d.hoje = v.hoje ? 'on' : 'off';
    d.regua = v.regua ? 'on' : 'off';
    d.rotulo = v.rotuloBarra ? 'on' : 'off';
    d.densidade = v.densidade;
    d.estilo = v.estiloMarco;
    d.barra = v.altBarra;
  }

  const CHECKS = ['numeroDia', 'diaSemana', 'fimDeSemana', 'divisorSemana', 'hoje', 'regua', 'rotuloBarra'];

  function sincronizarControlesView() {
    const v = LC.store.view();
    CHECKS.forEach(function (k) {
      const el = $('v-' + k);
      if (el) el.checked = !!v[k];
    });
    document.querySelectorAll('#painel-visual .seg-btn[data-v]').forEach(function (b) {
      const atual = String(v[b.dataset.v]);
      const ativo = b.dataset.val === atual;
      b.classList.toggle('ativo', ativo);
      b.setAttribute('aria-pressed', ativo);
    });
    const n = v.anos;
    $('visual-nota-anos').textContent = n === 1
      ? '12 meses na tela. Aumente para comparar anos seguidos numa só rolagem.'
      : (12 * n) + ' meses contínuos a partir do ano selecionado, com um divisor a cada virada.';

    $('visual-nota-estilo').textContent = v.estiloMarco === 'escrito'
      ? 'O nome atravessa os dias do intervalo, como escrito à mão por cima deles. Melhor para poucos marcos longos.'
      : 'Faixa fina abaixo dos dias. Cabe mais marco sobreposto na mesma altura.';
  }

  function abrirPainelVisual(abrir) {
    const p = $('painel-visual');
    const aberto = abrir === undefined ? p.hidden : abrir;
    if (aberto) { abrirPainel(false); abrirPainelSync(false); }
    p.hidden = !aberto;
    $('btn-visual').classList.toggle('ativo', aberto);
    if (aberto) sincronizarControlesView();
  }

  function alternarTema() {
    LC.store.setSettings({ theme: LC.store.settings().theme === 'dark' ? 'light' : 'dark' });
  }

  /* ---------- toolbar ---------- */

  function atualizarToolbar() {
    const st = LC.store.settings();
    const anos = LC.store.view().anos;
    const meses = D.janelaMeses(st.mode, st.year, anos);
    const primeiro = meses[0], ultimo = meses[meses.length - 1];

    $('btn-civil').classList.toggle('ativo', st.mode === 'civil');
    $('btn-academico').classList.toggle('ativo', st.mode === 'academico');
    $('btn-civil').setAttribute('aria-pressed', st.mode === 'civil');
    $('btn-academico').setAttribute('aria-pressed', st.mode === 'academico');

    $('ano-btn').textContent = st.year;
    // no modo civil de 1 ano o próprio botão já diz tudo; o rótulo só agrega além disso
    $('periodo-label').textContent =
      (st.mode === 'academico' || anos > 1) ? D.rotuloPeriodo(st.mode, st.year, anos) : '';

    const totalDias = meses.reduce(function (acc, m) { return acc + D.diasNoMes(m.ano, m.mes); }, 0);
    const visiveis = contarVisiveis(primeiro, ultimo);

    $('resumo').textContent =
      D.MESES_LONGO[primeiro.mes] + ' ' + primeiro.ano + ' – ' +
      D.MESES_LONGO[ultimo.mes] + ' ' + ultimo.ano +
      ' · ' + totalDias + ' dias · ' +
      visiveis + (visiveis === 1 ? ' marco visível' : ' marcos visíveis') +
      ' de ' + LC.store.eventos().length;
  }

  function contarVisiveis(primeiro, ultimo) {
    const ini = D.serial(D.iso(primeiro.ano, primeiro.mes, 1));
    const fim = D.serial(D.iso(ultimo.ano, ultimo.mes, D.diasNoMes(ultimo.ano, ultimo.mes)));
    return LC.store.eventos().filter(function (e) {
      return D.serial(e.fim) >= ini && D.serial(e.inicio) <= fim;
    }).length;
  }

  function mudarModo(modo) {
    const st = LC.store.settings();
    if (st.mode === modo) return;
    // mantém a janela ancorada no mesmo ponto do tempo ao alternar
    let ano = st.year;
    if (modo === 'academico' && st.mode === 'civil') {
      const hoje = D.parseISO(D.hojeISO());
      ano = (st.year === hoje.ano && hoje.mes < 6) ? st.year - 1 : st.year;
    }
    LC.store.setSettings({ mode: modo, year: ano });
  }

  function mudarAno(delta) {
    LC.store.setSettings({ year: LC.store.settings().year + delta });
  }

  /* ---------- popover de seleção de ano ---------- */

  let anoPopBase = null;   // primeiro ano da grade de 16

  function abrirAnoPop(abrir) {
    const p = $('ano-pop');
    const aberto = abrir === undefined ? p.hidden : abrir;
    p.hidden = !aberto;
    $('ano-btn').setAttribute('aria-expanded', String(aberto));
    if (aberto) {
      anoPopBase = LC.store.settings().year - 7;
      renderAnoPop();
      $('ano-pop-input').value = '';
    }
  }

  function renderAnoPop() {
    const st = LC.store.settings();
    const grade = $('ano-pop-grade');
    const comMarcos = LC.store.anosComMarcos();
    const anoHoje = D.parseISO(D.hojeISO()).ano;

    grade.innerHTML = '';
    $('ano-pop-faixa').textContent = anoPopBase + ' – ' + (anoPopBase + 15);

    for (let i = 0; i < 16; i++) {
      const ano = anoPopBase + i;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ano-cel' +
        (ano === st.year ? ' ativo' : '') +
        (ano === anoHoje ? ' eh-hoje' : '') +
        (comMarcos.has(ano) ? ' tem-marcos' : '');
      b.textContent = ano;
      if (comMarcos.has(ano)) b.title = ano + ' tem marcos';
      b.addEventListener('click', function () {
        LC.store.setSettings({ year: ano });
        abrirAnoPop(false);
      });
      grade.appendChild(b);
    }
  }

  function irDigitado() {
    const v = parseInt($('ano-pop-input').value, 10);
    if (Number.isInteger(v) && v > 1900 && v < 2200) {
      LC.store.setSettings({ year: v });
      abrirAnoPop(false);
    } else {
      aviso('Informe um ano entre 1901 e 2199.', true);
    }
  }

  function irParaHoje() {
    const st = LC.store.settings();
    LC.store.setSettings({ year: D.anoBaseDe(st.mode, D.hojeISO()) });
    centralizarHoje(true);
  }

  /* ---------- painel de categorias ---------- */

  function abrirPainel(abrir) {
    const p = $('painel');
    const aberto = abrir === undefined ? p.hidden : abrir;
    if (aberto) { abrirPainelVisual(false); abrirPainelSync(false); }
    p.hidden = !aberto;
    $('btn-categorias').classList.toggle('ativo', aberto);
    if (aberto) renderPainel();
  }

  function renderPainel() {
    const lista = $('cat-lista');
    lista.innerHTML = '';

    LC.store.categorias().forEach(function (cat) {
      const linha = document.createElement('div');
      linha.className = 'cat-item';

      const cor = document.createElement('input');
      cor.type = 'color';
      cor.value = cat.cor;
      cor.className = 'cat-cor';
      cor.title = 'Cor de ' + cat.nome;
      cor.addEventListener('input', function () {
        LC.store.atualizarCategoria(cat.id, { cor: cor.value });
      });

      const nome = document.createElement('input');
      nome.type = 'text';
      nome.value = cat.nome;
      nome.className = 'cat-nome';
      nome.addEventListener('input', function () {
        if (nome.value.trim()) LC.store.atualizarCategoria(cat.id, { nome: nome.value });
      });

      const usos = LC.store.eventos().filter(function (e) { return e.categoriaId === cat.id; }).length;
      const badge = document.createElement('span');
      badge.className = 'cat-usos';
      badge.textContent = usos;
      badge.title = usos + (usos === 1 ? ' marco usa esta categoria' : ' marcos usam esta categoria');

      const del = document.createElement('button');
      del.className = 'icon-btn';
      del.innerHTML = '✕';
      del.title = 'Excluir categoria (os marcos são mantidos)';
      del.addEventListener('click', function () {
        const msg = usos
          ? 'Excluir "' + cat.nome + '"? Os ' + usos + ' marcos vinculados serão mantidos, sem categoria.'
          : 'Excluir "' + cat.nome + '"?';
        if (!window.confirm(msg)) return;
        LC.store.excluirCategoria(cat.id);
        renderPainel();
      });

      linha.appendChild(cor);
      linha.appendChild(nome);
      linha.appendChild(badge);
      linha.appendChild(del);
      lista.appendChild(linha);
    });

    const semCat = LC.store.eventos().filter(function (e) { return !e.categoriaId; }).length;
    $('cat-sem').textContent = semCat
      ? semCat + (semCat === 1 ? ' marco sem categoria' : ' marcos sem categoria')
      : '';
  }

  /* ---------- backup ---------- */

  function exportar() {
    // no iPhone, baixar arquivo pela tela de início não funciona bem; a folha de
    // compartilhamento permite salvar no Arquivos/iCloud Drive ou mandar por AirDrop
    const toque = window.matchMedia('(pointer: coarse)').matches;
    if (toque && navigator.share && window.File) {
      const b = LC.store.backup();
      const arq = new File([b.texto], b.nome, { type: 'application/json' });
      if (!navigator.canShare || navigator.canShare({ files: [arq] })) {
        navigator.share({ files: [arq], title: b.nome })
          .then(function () { aviso('Backup compartilhado: ' + b.nome); })
          .catch(function (err) {
            if (err && err.name === 'AbortError') return;      // o usuário fechou a folha
            aviso('Backup salvo como ' + LC.store.exportar());
          });
        return;
      }
    }
    const nome = LC.store.exportar();
    aviso('Backup salvo como ' + nome);
  }

  /* ---------- menu "⋯" (telas pequenas) ---------- */

  function abrirMenu(abrir) {
    const m = $('menu-acoes');
    const aberto = abrir === undefined ? !m.classList.contains('aberto') : abrir;
    m.classList.toggle('aberto', aberto);
    $('btn-mais').setAttribute('aria-expanded', String(aberto));
  }

  /** Leva o dia de hoje para o meio da tela (a grade rola de lado em tela estreita). */
  function centralizarHoje(suave) {
    const cel = LC.render.celulaPorData(D.hojeISO());
    if (cel) cel.scrollIntoView({ block: 'center', inline: 'center', behavior: suave ? 'smooth' : 'auto' });
  }

  /** Só a rolagem lateral da grade, sem mexer na página — para a abertura no celular. */
  function centralizarHojeNaGrade() {
    const cel = LC.render.celulaPorData(D.hojeISO());
    const palco = document.querySelector('.palco');
    if (!cel || !palco || palco.scrollWidth <= palco.clientWidth) return;
    palco.scrollLeft = cel.offsetLeft + cel.offsetWidth / 2 - palco.clientWidth / 2;
  }

  function escolherArquivo() {
    $('file-importar').click();
  }

  function aoEscolherArquivo(e) {
    const arq = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!arq) return;
    const leitor = new FileReader();
    leitor.onload = function () {
      let dados;
      try {
        dados = JSON.parse(leitor.result);
      } catch (err) {
        aviso('Arquivo inválido: não é um JSON legível.', true);
        return;
      }
      if (!dados || !Array.isArray(dados.events) || !Array.isArray(dados.categories)) {
        aviso('Arquivo inválido: não parece um backup do Linear Calendar.', true);
        return;
      }
      importPendente = dados;
      $('import-resumo').textContent =
        dados.events.length + (dados.events.length === 1 ? ' marco' : ' marcos') + ' e ' +
        dados.categories.length + (dados.categories.length === 1 ? ' categoria' : ' categorias') +
        ' no arquivo. Você tem hoje ' + LC.store.eventos().length +
        (LC.store.eventos().length === 1 ? ' marco.' : ' marcos.');
      $('overlay-import').hidden = false;
      document.body.classList.add('modal-aberto');
    };
    leitor.onerror = function () { aviso('Não foi possível ler o arquivo.', true); };
    leitor.readAsText(arq);
  }

  function fecharImport() {
    $('overlay-import').hidden = true;
    document.body.classList.remove('modal-aberto');
    importPendente = null;
  }

  function aplicarImport(modo) {
    if (!importPendente) return;
    try {
      const r = LC.store.importar(importPendente, modo);
      aviso(modo === 'mesclar'
        ? 'Backup mesclado: ' + r.eventos + ' marcos avaliados.'
        : 'Dados substituídos: ' + r.eventos + ' marcos carregados.');
      renderPainel();
    } catch (err) {
      aviso(err.message, true);
    }
    fecharImport();
  }

  function apagarTudo() {
    const n = LC.store.eventos().length;
    if (!n) { aviso('Não há marcos para apagar.'); return; }
    if (!window.confirm('Apagar todos os ' + n + ' marcos? Exporte um backup antes se quiser recuperá-los.')) return;
    LC.store.apagarTudo();
    renderPainel();
    aviso(n + ' marcos apagados.');
  }

  /* ---------- sincronização ---------- */

  const STATUS_TEXTO = {
    desligado: ['Sincronizar', 'Sincronização desligada'],
    sincronizando: ['Sincronizando…', 'Sincronizando…'],
    ok: ['Sincronizado', 'Sincronizado'],
    offline: ['Offline', 'Sem internet — as mudanças estão guardadas aqui'],
    erro: ['Erro', 'Não deu para falar com o servidor — tentando de novo'],
    conflito: ['Divergência', 'Os aparelhos estão diferentes — escolha o que fazer'],
    chave: ['Chave recusada', 'A chave deste aparelho não vale mais — informe a nova']
  };

  function quandoFoi(iso) {
    if (!iso) return 'ainda não sincronizou';
    const seg = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (seg < 60) return 'última sincronização agora há pouco';
    const min = Math.round(seg / 60);
    if (min < 60) return 'última sincronização há ' + min + ' min';
    const d = new Date(iso);
    return 'última sincronização em ' + d.toLocaleDateString('pt-BR') + ' às ' +
      d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function renderSync(i) {
    i = i || LC.sync.info();
    const st = i.ativo ? i.status : 'desligado';
    const txt = STATUS_TEXTO[st] || STATUS_TEXTO.erro;

    $('btn-sync').dataset.status = st;
    $('btn-sync-menu').dataset.status = st;
    $('btn-mais').dataset.status = st;      // selo no "⋯" quando o indicador some (celular em pé)
    $('sync-texto').textContent = txt[0];
    $('btn-sync').title = txt[1];
    document.querySelectorAll('#painel-sync .sync-estado').forEach(function (el) { el.dataset.status = st; });

    // a chave recusada volta para a tela de digitar
    const mostrarOn = i.ativo && st !== 'chave';
    $('sync-off').hidden = mostrarOn;
    $('sync-on').hidden = !mostrarOn;
    $('sync-indisponivel').hidden = i.disponivel;
    $('sync-ativar').disabled = !i.disponivel;
    $('sync-status-titulo').textContent = txt[1];
    $('sync-status-detalhe').textContent = quandoFoi(i.ultimoSync) +
      (i.pendente && st !== 'ok' ? ' · há mudanças esperando envio' : '');

    if (st === 'chave') mostrarErroSync('A chave salva neste aparelho foi recusada. Digite a chave atual.');

    // divergência bloqueia a tela até a escolha
    const c = i.conflito;
    $('overlay-conflito').hidden = !c;
    document.body.classList.toggle('modal-aberto', !!c || !$('overlay').hidden || !$('overlay-import').hidden);
    if (c) {
      const n = c.dados && Array.isArray(c.dados.events) ? c.dados.events.length : 0;
      $('conflito-resumo').textContent =
        'Este aparelho tem mudanças que ainda não foram enviadas, e outro aparelho também mudou os marcos ' +
        (c.atualizadoEm ? 'em ' + new Date(c.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nesse meio-tempo') +
        '. Aqui: ' + LC.store.eventos().length + ' marcos · na nuvem: ' + n + ' marcos.';
    }
  }

  function mostrarErroSync(msg) {
    const el = $('sync-erro');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function abrirPainelSync(abrir) {
    const p = $('painel-sync');
    const aberto = abrir === undefined ? p.hidden : abrir;
    if (aberto) { abrirPainel(false); abrirPainelVisual(false); }
    p.hidden = !aberto;
    $('btn-sync').classList.toggle('ativo', aberto);
    if (aberto) { mostrarErroSync(''); renderSync(); }
  }

  function ativarSync() {
    const botao = $('sync-ativar');
    mostrarErroSync('');
    botao.disabled = true;
    botao.textContent = 'Conectando…';
    LC.sync.ativar($('sync-chave').value)
      .then(function () {
        $('sync-chave').value = '';
        aviso('Sincronização ativada neste aparelho.');
      })
      .catch(function (err) { mostrarErroSync(err.message); })
      .then(function () {
        botao.disabled = false;
        botao.textContent = 'Ativar neste aparelho';
        renderSync();
      });
  }

  function desativarSync() {
    if (!window.confirm('Desativar a sincronização neste aparelho? Os marcos daqui continuam salvos, mas deixam de acompanhar os outros aparelhos.')) return;
    LC.sync.desativar();
    aviso('Sincronização desativada neste aparelho.');
  }

  /* ---------- avisos ---------- */

  let avisoTimer = null;
  function aviso(texto, erro) {
    const el = $('aviso');
    el.textContent = texto;
    el.classList.toggle('erro', !!erro);
    el.classList.add('visivel');
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(function () { el.classList.remove('visivel'); }, 4000);
  }

  /* ---------- init ---------- */

  function aoMudarEstado() {
    aplicarTema();
    aplicarView();
    LC.render.tudo();
    LC.interactions.reaplicar();
    atualizarToolbar();
    if (!$('painel-visual').hidden) sincronizarControlesView();
    if (!$('ano-pop').hidden) renderAnoPop();
  }

  function init() {
    LC.store.carregar();

    LC.render.init($('grade'), $('regua'));
    LC.interactions.init({
      grade: $('grade'),
      dica: $('dica-selecao'),
      modal: {
        overlay: $('overlay'),
        tituloModal: $('modal-titulo'),
        titulo: $('f-titulo'),
        descricao: $('f-descricao'),
        inicio: $('f-inicio'),
        fim: $('f-fim'),
        duracao: $('f-duracao'),
        categorias: $('f-categorias'),
        salvar: $('modal-salvar'),
        excluir: $('modal-excluir'),
        cancelar: $('modal-cancelar'),
        fechar: $('modal-fechar')
      }
    });

    $('btn-civil').addEventListener('click', function () { mudarModo('civil'); });
    $('btn-academico').addEventListener('click', function () { mudarModo('academico'); });
    $('ano-prev').addEventListener('click', function () { mudarAno(-1); });
    $('ano-next').addEventListener('click', function () { mudarAno(1); });
    $('ano-btn').addEventListener('click', function (e) { e.stopPropagation(); abrirMenu(false); abrirAnoPop(); });
    $('ano-pop').addEventListener('click', function (e) { e.stopPropagation(); });
    $('ano-pop-prev').addEventListener('click', function () { anoPopBase -= 16; renderAnoPop(); });
    $('ano-pop-next').addEventListener('click', function () { anoPopBase += 16; renderAnoPop(); });
    $('ano-pop-ir').addEventListener('click', irDigitado);
    $('ano-pop-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); irDigitado(); }
    });
    document.addEventListener('click', function () {
      if (!$('ano-pop').hidden) abrirAnoPop(false);
      abrirMenu(false);
    });
    $('btn-mais').addEventListener('click', function (e) {
      e.stopPropagation();
      abrirAnoPop(false);
      abrirMenu();
    });
    // escolher uma ação fecha o menu (o clique segue até o documento)
    $('menu-acoes').addEventListener('click', function (e) {
      if (e.target.closest('button')) return;              // deixa propagar e fechar
      e.stopPropagation();
    });

    $('btn-hoje').addEventListener('click', irParaHoje);

    // painel de visualização
    $('btn-visual').addEventListener('click', function () { abrirPainelVisual(); });
    $('visual-fechar').addEventListener('click', function () { abrirPainelVisual(false); });
    CHECKS.forEach(function (k) {
      $('v-' + k).addEventListener('change', function (e) {
        const patch = {};
        patch[k] = e.target.checked;
        LC.store.setView(patch);
      });
    });
    document.querySelectorAll('#painel-visual .seg-btn[data-v]').forEach(function (b) {
      b.addEventListener('click', function () {
        const patch = {};
        patch[b.dataset.v] = b.dataset.v === 'anos' ? parseInt(b.dataset.val, 10) : b.dataset.val;
        LC.store.setView(patch);
      });
    });
    $('visual-reset').addEventListener('click', function () {
      LC.store.resetView();
      aviso('Visualização restaurada ao padrão.');
    });

    $('btn-tema').addEventListener('click', alternarTema);
    $('btn-categorias').addEventListener('click', function () { abrirPainel(); });
    $('painel-fechar').addEventListener('click', function () { abrirPainel(false); });
    $('cat-nova').addEventListener('click', function () {
      LC.store.criarCategoria('Nova categoria');
      renderPainel();
      const inputs = $('cat-lista').querySelectorAll('.cat-nome');
      const ultimo = inputs[inputs.length - 1];
      if (ultimo) { ultimo.focus(); ultimo.select(); }
    });
    $('btn-exportar').addEventListener('click', exportar);
    $('btn-importar').addEventListener('click', escolherArquivo);
    $('file-importar').addEventListener('change', aoEscolherArquivo);
    $('import-mesclar').addEventListener('click', function () { aplicarImport('mesclar'); });
    $('import-substituir').addEventListener('click', function () { aplicarImport('substituir'); });
    $('import-cancelar').addEventListener('click', fecharImport);
    $('btn-apagar-tudo').addEventListener('click', apagarTudo);

    document.addEventListener('keydown', function (e) {
      if (!$('overlay-conflito').hidden) return;
      if (LC.interactions.modalAberto() || !$('overlay-import').hidden) {
        if (e.key === 'Escape' && !$('overlay-import').hidden) fecharImport();
        return;
      }
      if (e.key === 'Escape' && !$('ano-pop').hidden) { abrirAnoPop(false); return; }
      if (e.key === 'Escape') abrirMenu(false);
      const editando = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (editando) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); mudarAno(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); mudarAno(1); }
      else if (e.key === 't' || e.key === 'T') irParaHoje();
      else if (e.key === 'v' || e.key === 'V') abrirPainelVisual();
      else if (e.key === 'm' || e.key === 'M') {
        mudarModo(LC.store.settings().mode === 'civil' ? 'academico' : 'civil');
      }
    });

    // a largura dos marcos muda com a janela, e o nome escrito é dimensionado
    // a partir dela — reajusta depois que o redimensionamento assenta
    let resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(LC.render.ajustarEscrita, 150);
    });

    LC.store.aoMudar(aoMudarEstado);
    aoMudarEstado();

    // sincronização
    $('btn-sync').addEventListener('click', function () { abrirMenu(false); abrirPainelSync(); });
    $('btn-sync-menu').addEventListener('click', function () { abrirPainelSync(true); });
    $('sync-fechar').addEventListener('click', function () { abrirPainelSync(false); });
    $('sync-ativar').addEventListener('click', ativarSync);
    $('sync-chave').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); ativarSync(); }
    });
    $('sync-agora').addEventListener('click', function () { LC.sync.agora(); });
    $('sync-desativar').addEventListener('click', desativarSync);
    $('conflito-juntar').addEventListener('click', function () { LC.sync.resolver('juntar'); });
    $('conflito-nuvem').addEventListener('click', function () { LC.sync.resolver('nuvem'); });
    $('conflito-local').addEventListener('click', function () { LC.sync.resolver('local'); });
    LC.sync.aoMudarStatus(renderSync);
    LC.sync.init();
    renderSync();
    // mantém o "há X min" do painel atualizado
    setInterval(function () { if (!$('painel-sync').hidden) renderSync(); }, 30000);

    // no celular em pé a grade rola de lado; abre já mostrando hoje
    if (window.matchMedia('(max-width: 960px)').matches) {
      requestAnimationFrame(centralizarHojeNaGrade);
    }

    // a medição inicial usa a fonte de fallback; refaz quando a Caveat chega
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { LC.render.ajustarEscrita(); });
    }
  }

  return { init: init };
})();

document.addEventListener('DOMContentLoaded', LC.app.init);
