/* LC.dates — utilitários de data em pt-BR, sem dependências.
   Todas as contas usam UTC para evitar deslocamento por fuso/horário de verão. */
window.LC = window.LC || {};

LC.dates = (function () {
  const MESES_CURTO = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const MESES_LONGO = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
                       'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  // índice = Date#getUTCDay()
  const SEMANA_CURTO = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

  const MS_DIA = 86400000;

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /** Quantidade de dias do mês (mês 0-indexado). Cobre bissexto automaticamente. */
  function diasNoMes(ano, mes) {
    return new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  }

  /** Dia da semana 0..6 (domingo = 0). */
  function diaDaSemana(ano, mes, dia) {
    return new Date(Date.UTC(ano, mes, dia)).getUTCDay();
  }

  function abrevSemana(ano, mes, dia) {
    return SEMANA_CURTO[diaDaSemana(ano, mes, dia)];
  }

  function ehFimDeSemana(ano, mes, dia) {
    const d = diaDaSemana(ano, mes, dia);
    return d === 0 || d === 6;
  }

  function ehSegunda(ano, mes, dia) {
    return diaDaSemana(ano, mes, dia) === 1;
  }

  /**
   * Número da semana no padrão ISO-8601 (semana começa na segunda; a semana 1 é
   * a que contém a primeira quinta-feira do ano). Retorna 1..53.
   */
  function semanaISO(ano, mes, dia) {
    const d = new Date(Date.UTC(ano, mes, dia));
    const desloc = (d.getUTCDay() + 6) % 7;          // segunda = 0
    d.setUTCDate(d.getUTCDate() - desloc + 3);        // quinta-feira da mesma semana
    const quintaBase = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    const deslocBase = (quintaBase.getUTCDay() + 6) % 7;
    quintaBase.setUTCDate(quintaBase.getUTCDate() - deslocBase + 3);
    return 1 + Math.round((d - quintaBase) / (7 * MS_DIA));
  }

  /** "2026-07-15" */
  function iso(ano, mes, dia) {
    return ano + '-' + pad(mes + 1) + '-' + pad(dia);
  }

  /** "2026-07-15" -> { ano, mes, dia } (mes 0-indexado) */
  function parseISO(s) {
    const p = String(s).split('-');
    return { ano: +p[0], mes: +p[1] - 1, dia: +p[2] };
  }

  function ehISOValido(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const { ano, mes, dia } = parseISO(s);
    if (mes < 0 || mes > 11) return false;
    if (dia < 1 || dia > diasNoMes(ano, mes)) return false;
    return true;
  }

  /** Número serial do dia — permite comparar e subtrair datas com segurança. */
  function serial(isoStr) {
    const { ano, mes, dia } = parseISO(isoStr);
    return Date.UTC(ano, mes, dia) / MS_DIA;
  }

  function deSerial(n) {
    const d = new Date(n * MS_DIA);
    return iso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  function somaDias(isoStr, n) {
    return deSerial(serial(isoStr) + n);
  }

  function diffDias(isoA, isoB) {
    return serial(isoB) - serial(isoA);
  }

  /** Duração inclusiva do intervalo, em dias. */
  function duracao(inicio, fim) {
    return diffDias(inicio, fim) + 1;
  }

  function hojeISO() {
    const d = new Date();
    return iso(d.getFullYear(), d.getMonth(), d.getDate());
  }

  /** "2026-07-15" -> "15/07/2026" */
  function formatBR(isoStr) {
    const { ano, mes, dia } = parseISO(isoStr);
    return pad(dia) + '/' + pad(mes + 1) + '/' + ano;
  }

  /** "15 de julho de 2026" */
  function formatExtenso(isoStr) {
    const { ano, mes, dia } = parseISO(isoStr);
    return dia + ' de ' + MESES_LONGO[mes].toLowerCase() + ' de ' + ano;
  }

  /**
   * Janela de meses renderizada na grade.
   * civil:     começa em Janeiro do ano informado.
   * academico: começa em Julho do ano informado.
   * `anos` (1..n) estende a janela em blocos de 12 meses contínuos.
   * Retorna [{ ano, mes }] em ordem cronológica.
   */
  function janelaMeses(modo, ano, anos) {
    const total = 12 * Math.max(1, anos || 1);
    const mesInicial = modo === 'academico' ? 6 : 0;
    const out = [];
    for (let i = 0; i < total; i++) {
      const abs = ano * 12 + mesInicial + i;
      out.push({ ano: Math.floor(abs / 12), mes: abs % 12 });
    }
    return out;
  }

  /** Compatibilidade: janela de exatamente 12 meses. */
  function janela12(modo, ano) {
    return janelaMeses(modo, ano, 1);
  }

  /** Rótulo do período para a toolbar: "2026", "2026/27", "2026–2028". */
  function rotuloPeriodo(modo, ano, anos) {
    const n = Math.max(1, anos || 1);
    const meses = janelaMeses(modo, ano, n);
    const fim = meses[meses.length - 1];
    if (modo === 'academico') {
      return n === 1
        ? ano + '/' + String((ano + 1) % 100).padStart(2, '0')
        : ano + '–' + fim.ano;
    }
    return n === 1 ? String(ano) : ano + '–' + fim.ano;
  }

  /** Ano-base cuja janela contém a data informada, para o botão "Hoje". */
  function anoBaseDe(modo, isoStr) {
    const { ano, mes } = parseISO(isoStr);
    if (modo === 'academico') return mes >= 6 ? ano : ano - 1;
    return ano;
  }

  return {
    MESES_CURTO: MESES_CURTO,
    MESES_LONGO: MESES_LONGO,
    SEMANA_CURTO: SEMANA_CURTO,
    pad: pad,
    diasNoMes: diasNoMes,
    diaDaSemana: diaDaSemana,
    abrevSemana: abrevSemana,
    ehFimDeSemana: ehFimDeSemana,
    ehSegunda: ehSegunda,
    semanaISO: semanaISO,
    iso: iso,
    parseISO: parseISO,
    ehISOValido: ehISOValido,
    serial: serial,
    deSerial: deSerial,
    somaDias: somaDias,
    diffDias: diffDias,
    duracao: duracao,
    hojeISO: hojeISO,
    formatBR: formatBR,
    formatExtenso: formatExtenso,
    janela12: janela12,
    janelaMeses: janelaMeses,
    rotuloPeriodo: rotuloPeriodo,
    anoBaseDe: anoBaseDe
  };
})();
