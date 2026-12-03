/* LC.render — desenha a grade 12×31 e as barras de marcos. */
window.LC = window.LC || {};

LC.render = (function () {
  const D = LC.dates;

  let elGrade = null;
  let elRegua = null;
  const cache = { celulas: new Map() };

  function init(gradeEl, reguaEl) {
    elGrade = gradeEl;
    elRegua = reguaEl;
    montarRegua();
  }

  /* ---------- régua superior (1..31) ---------- */

  function montarRegua() {
    elRegua.innerHTML = '';
    const canto = document.createElement('div');
    canto.className = 'regua-canto';
    elRegua.appendChild(canto);
    for (let d = 1; d <= 31; d++) {
      const c = document.createElement('div');
      c.className = 'regua-cel';
      c.textContent = d;
      elRegua.appendChild(c);
    }
  }

  /* ---------- cor de texto legível sobre a cor da categoria ---------- */

  function canalLinear(c) {
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function luminancia(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    return 0.2126 * canalLinear(r) + 0.7152 * canalLinear(g) + 0.0722 * canalLinear(b);
  }

  /**
   * Preto ou branco, o que der mais contraste sobre a cor da categoria.
   * O ponto de virada sai da própria fórmula da WCAG: os contrastes com branco
   * e com preto se igualam quando (L + 0.05)² = 1.05 × 0.05, ou seja L ≈ 0.179.
   * Chutar um limiar acima disso (0.5, por exemplo) escolhe branco em cores
   * médias como laranja, onde o preto contrasta mais que o dobro.
   */
  function corTexto(hex) {
    return luminancia(hex) > 0.179 ? '#0b0c0f' : '#ffffff';
  }

  /* ---------- packing de faixas ---------- */

  /**
   * Recebe segmentos { colIni, colFim, ev } de um mês e devolve o mesmo array
   * com .lane preenchido, empilhando marcos sobrepostos sem escondê-los.
   */
  function distribuirFaixas(segs) {
    segs.sort(function (a, b) {
      if (a.colIni !== b.colIni) return a.colIni - b.colIni;
      const durA = a.colFim - a.colIni, durB = b.colFim - b.colIni;
      if (durA !== durB) return durB - durA;
      return a.ev.id < b.ev.id ? -1 : 1;
    });
    const fimDaFaixa = [];
    segs.forEach(function (s) {
      let lane = 0;
      while (lane < fimDaFaixa.length && fimDaFaixa[lane] >= s.colIni) lane++;
      fimDaFaixa[lane] = s.colFim;
      s.lane = lane;
    });
    return { segs: segs, total: fimDaFaixa.length };
  }

  /** Recorta os eventos contra um mês e devolve os segmentos visíveis nele. */
  function segmentosDoMes(ano, mes, eventos) {
    const nDias = D.diasNoMes(ano, mes);
    const iniMes = D.serial(D.iso(ano, mes, 1));
    const fimMes = D.serial(D.iso(ano, mes, nDias));
    const out = [];

    eventos.forEach(function (ev) {
      const a = D.serial(ev.inicio);
      const b = D.serial(ev.fim);
      if (b < iniMes || a > fimMes) return;
      const ini = Math.max(a, iniMes);
      const fim = Math.min(b, fimMes);
      out.push({
        ev: ev,
        colIni: ini - iniMes + 1,          // 1..31
        colFim: fim - iniMes + 1,
        cortadoEsq: a < iniMes,
        cortadoDir: b > fimMes
      });
    });
    return out;
  }

  /* ---------- grade ---------- */

  function montarLinhaMes(ano, mes, eventos, hoje) {
    const linha = document.createElement('div');
    linha.className = 'mes-linha';
    linha.dataset.ano = ano;
    linha.dataset.mes = mes;

    const rotulo = document.createElement('div');
    rotulo.className = 'mes-rotulo';
    rotulo.innerHTML = '<span class="mes-nome">' + D.MESES_CURTO[mes] + '</span>' +
                       '<span class="mes-ano">' + String(ano % 100).padStart(2, '0') + '</span>';
    rotulo.title = D.MESES_LONGO[mes] + ' de ' + ano;
    linha.appendChild(rotulo);

    const nDias = D.diasNoMes(ano, mes);
    const celPorDia = [];                  // 1..31 → célula, para marcar o que fica sob um marco
    for (let dia = 1; dia <= 31; dia++) {
      const cel = document.createElement('div');
      if (dia > nDias) {
        cel.className = 'dia is-void';
        cel.setAttribute('aria-hidden', 'true');
        linha.appendChild(cel);
        continue;
      }
      const isoDia = D.iso(ano, mes, dia);
      const classes = ['dia'];
      if (D.ehFimDeSemana(ano, mes, dia)) classes.push('is-weekend');
      if (D.ehSegunda(ano, mes, dia)) classes.push('is-inicio-semana');
      if (isoDia === hoje) classes.push('is-today');
      cel.className = classes.join(' ');
      cel.dataset.date = isoDia;
      cel.setAttribute('role', 'gridcell');
      cel.setAttribute('aria-label', D.formatExtenso(isoDia) + ' · semana ' + D.semanaISO(ano, mes, dia));

      // O badge da semana ISO é sempre gerado; qual aparece é decisão do CSS,
      // conforme a preferência 'off' | 'segundas' | 'todos'.
      const iso = document.createElement('span');
      iso.className = 'dia-iso';
      iso.textContent = 'S' + D.semanaISO(ano, mes, dia);   // o "S" evita confundir com o nº do dia
      cel.appendChild(iso);

      const num = document.createElement('span');
      num.className = 'dia-num';
      num.textContent = dia;
      const wk = document.createElement('span');
      wk.className = 'dia-sem';
      wk.textContent = D.abrevSemana(ano, mes, dia);
      cel.appendChild(num);
      cel.appendChild(wk);

      linha.appendChild(cel);
      celPorDia[dia] = cel;
      cache.celulas.set(isoDia, cel);
    }

    // camada de barras
    const camada = document.createElement('div');
    camada.className = 'barras';

    const segs = segmentosDoMes(ano, mes, eventos);
    const pack = distribuirFaixas(segs);
    linha.style.setProperty('--lanes', pack.total);

    pack.segs.forEach(function (s) {
      camada.appendChild(montarBarra(s));
      // no estilo "escrito" a primeira faixa cai sobre os dias; marcar as células
      // cobertas deixa o CSS recuar os números para o nome ficar legível
      if (s.lane === 0) {
        for (let d = s.colIni; d <= s.colFim; d++) {
          if (celPorDia[d]) celPorDia[d].className += ' sob-marco';
        }
      }
    });
    linha.appendChild(camada);

    return linha;
  }

  function montarBarra(s) {
    const ev = s.ev;
    const cor = LC.store.corDoEvento(ev);
    const span = s.colFim - s.colIni + 1;
    const b = document.createElement('div');
    b.className = 'barra' +
      (s.cortadoEsq ? ' cortado-esq' : '') +
      (s.cortadoDir ? ' cortado-dir' : '');
    b.dataset.id = ev.id;
    b.dataset.span = span;
    b.style.gridColumn = s.colIni + ' / span ' + span;
    b.style.gridRow = String(s.lane + 1);
    // a cor vai como custom property; cada estilo de marco a usa do seu jeito
    b.style.setProperty('--cor', cor);
    b.style.setProperty('--cor-texto', corTexto(cor));
    b.setAttribute('role', 'button');
    b.setAttribute('tabindex', '0');

    const cat = LC.store.categoriaPorId(ev.categoriaId);
    const titulo = ev.titulo || 'Sem título';
    b.title = titulo +
      '\n' + D.formatBR(ev.inicio) + ' → ' + D.formatBR(ev.fim) +
      ' (' + D.duracao(ev.inicio, ev.fim) + ' dias)' +
      (cat ? '\n' + cat.nome : '') +
      (ev.descricao ? '\n\n' + ev.descricao : '');

    const rot = document.createElement('span');
    rot.className = 'barra-rotulo';
    rot.textContent = titulo;
    b.appendChild(rot);
    return b;
  }

  function tudo() {
    if (!elGrade) return;
    const st = LC.store.settings();
    const eventos = LC.store.eventos();
    const hoje = D.hojeISO();
    const meses = D.janelaMeses(st.mode, st.year, LC.store.view().anos);

    cache.celulas.clear();
    const mesInicial = meses[0].mes;
    const frag = document.createDocumentFragment();
    meses.forEach(function (m, i) {
      const linha = montarLinhaMes(m.ano, m.mes, eventos, hoje);
      // separador mais forte a cada volta de 12 meses, quando a janela é multi-ano
      if (i > 0 && m.mes === mesInicial) linha.className += ' vira-ano';
      frag.appendChild(linha);
    });
    elGrade.innerHTML = '';
    elGrade.appendChild(frag);
    ajustarEscrita();
  }

  /**
   * No estilo "escrito", o nome é grande por definição. Aqui ele é reduzido de
   * uma vez só (uma medição, um ajuste) quando não couber no intervalo de dias —
   * sem loop, para não custar reflow por marco.
   */
  function ajustarEscrita() {
    if (!elGrade.querySelectorAll) return;                  // ambiente sem DOM real
    if (LC.store.view().estiloMarco !== 'escrito') return;

    const barras = elGrade.querySelectorAll('.barra');
    if (!barras.length) return;

    // três passadas: limpa, mede, aplica — nunca intercalando leitura e escrita
    const pares = [];
    barras.forEach(function (b) {
      const rot = b.querySelector('.barra-rotulo');
      if (!rot) return;
      rot.style.fontSize = '';
      pares.push({ b: b, rot: rot });
    });

    const medidas = pares.map(function (p) {
      return {
        rot: p.rot,
        base: parseFloat(getComputedStyle(p.rot).fontSize) || 20,
        precisa: p.rot.scrollWidth,
        cabe: p.b.clientWidth - 12
      };
    });

    medidas.forEach(function (m) {
      if (m.precisa <= m.cabe || m.cabe <= 0) return;
      const novo = Math.max(8, Math.floor(m.base * m.cabe / m.precisa));
      m.rot.style.fontSize = novo + 'px';
    });
  }

  function celulaPorData(isoStr) {
    return cache.celulas.get(isoStr) || null;
  }

  /** Todas as células visíveis no intervalo [a, b] (aceita ordem invertida). */
  function celulasNoIntervalo(a, b) {
    let ini = D.serial(a), fim = D.serial(b);
    if (fim < ini) { const t = ini; ini = fim; fim = t; }
    const out = [];
    for (let s = ini; s <= fim; s++) {
      const cel = cache.celulas.get(D.deSerial(s));
      if (cel) out.push(cel);
    }
    return out;
  }

  function limparClasse(nome) {
    elGrade.querySelectorAll('.' + nome).forEach(function (el) {
      el.classList.remove(nome);
    });
  }

  return {
    init: init,
    tudo: tudo,
    ajustarEscrita: ajustarEscrita,
    corTexto: corTexto,
    celulaPorData: celulaPorData,
    celulasNoIntervalo: celulasNoIntervalo,
    limparClasse: limparClasse
  };
})();
