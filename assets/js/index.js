import { ITEM_ALIASES, MEZANINOS } from "./shared/constants.js";
import {
  detectItemsColumnIndex,
  extractWaveNumbers,
  formatDateTime,
  formatDuration,
  mezaninoFromAddress,
  toNumber
} from "./shared/utils.js";
import { ensureXlsxLoaded, readFirstSheetMatrix } from "./shared/xlsx.js";

const CONFIG = Object.freeze({
  defaults: Object.freeze({
    enderecos: 0,
    itens: 0,
    fatorDificuldade: 1,
    horas: 0
  }),
  fixedValues: Object.freeze({
    produtividade: 95,
    atleta: 1
  }),
  shifts: Object.freeze({
    "1": Object.freeze({
      label: "1o turno",
      startHour: 6,
      startMinute: 0,
      endHour: 14,
      endMinute: 20,
      overnight: false
    }),
    "2": Object.freeze({
      label: "2o turno",
      startHour: 14,
      startMinute: 0,
      endHour: 22,
      endMinute: 20,
      overnight: false
    }),
    "3": Object.freeze({
      label: "3o turno",
      startHour: 20,
      startMinute: 0,
      endHour: 6,
      endMinute: 0,
      overnight: true
    })
  }),
  resumoRealDefaults: Object.freeze({
    atletas: 1
  }),
  farolThresholds: Object.freeze({
    verde: 60,
    amarelo: 40
  }),
  xls: Object.freeze({
    waveColumnIndex: 2,
    addressColumnIndex: 5,
    itemAliases: ITEM_ALIASES
  })
});

const DOM = {};
const state = createInitialState();

function createMezaninoRow(overrides = {}) {
  return {
    enderecos: CONFIG.defaults.enderecos,
    itens: CONFIG.defaults.itens,
    fatorDificuldade: CONFIG.defaults.fatorDificuldade,
    horas: CONFIG.defaults.horas,
    ...overrides
  };
}

function createInitialState() {
  const mezaninos = {};
  MEZANINOS.forEach((id) => {
    mezaninos[id] = [createMezaninoRow()];
  });

  return {
    mezaninos,
    resumoReal: {
      atletas: CONFIG.resumoRealDefaults.atletas
    },
    planning: {
      selectedShift: "1",
      importedAt: null,
      waveNumbers: []
    }
  };
}

function cacheDom() {
  DOM.inputPanel = document.getElementById("painelEntrada");
  DOM.resultPanel = document.getElementById("painelResultado");
  DOM.summaryPanel = document.getElementById("resumoGeral");
  DOM.summaryTitle = document.getElementById("resumoTitulo");
  DOM.realSummaryPanel = document.getElementById("resumoRealResultado");
  DOM.statusImport = document.getElementById("statusImportacao");
  DOM.fileInput = document.getElementById("inputPlanilha");
  DOM.atletasReais = document.getElementById("atletasReais");
  DOM.shiftMeta = document.getElementById("shiftMeta");
  DOM.shiftChecks = Array.from(document.querySelectorAll(".shift-check"));
  DOM.btnImportar = document.getElementById("btnImportar");
}

function getMezaninoRow(mezaninoId) {
  return state.mezaninos[mezaninoId][0];
}

function calcRow(row) {
  const itens = Math.max(0, toNumber(row.itens));
  const fator = Math.max(0.01, toNumber(row.fatorDificuldade, 1));
  const horas = Math.max(0.01, toNumber(row.horas, 1));
  const produtividadeBase = (CONFIG.fixedValues.atleta / fator) * CONFIG.fixedValues.produtividade;
  const atletasBruto = produtividadeBase > 0 ? (itens / produtividadeBase) / horas : 0;

  return {
    itens,
    atletasBruto,
    atletasSugeridos: Math.max(0, Math.round(atletasBruto)),
    cargaAtletaHora: produtividadeBase > 0 ? itens / produtividadeBase : 0
  };
}

function getFarolByPercentage(percentual) {
  if (percentual >= CONFIG.farolThresholds.verde) {
    return { classe: "traffic-green", label: "Verde" };
  }
  if (percentual >= CONFIG.farolThresholds.amarelo) {
    return { classe: "traffic-yellow", label: "Amarelo" };
  }
  return { classe: "traffic-red", label: "Vermelho" };
}

function getFarolThemeClass(farolClass) {
  if (farolClass === "traffic-green") return "farol-theme-green";
  if (farolClass === "traffic-yellow") return "farol-theme-yellow";
  return "farol-theme-red";
}

function getTimeBalanceClass(value) {
  if (value < 0) return "time-balance-negative";
  if (value > 0) return "time-balance-positive";
  return "time-balance-neutral";
}

function formatSignedDuration(hoursValue) {
  const absolute = formatDuration(Math.abs(hoursValue));
  if (hoursValue > 0) return "+" + absolute;
  if (hoursValue < 0) return "-" + absolute;
  return absolute;
}

function kpiCard(label, value) {
  return `
    <article class="kpi-card">
      <div class="kpi-label">${label}</div>
      <div class="kpi-value">${value}</div>
    </article>
  `;
}

function buildDashboard() {
  const byMezanino = {};
  const total = {
    enderecos: 0,
    itens: 0,
    atletasBruto: 0,
    cargaAtletaHora: 0,
    horasPlanejadas: 0
  };

  let itensFatorUm = 0;
  const fatorBuckets = {};
  let produtividadePonderadaTotal = 0;

  MEZANINOS.forEach((mezaninoId) => {
    const row = getMezaninoRow(mezaninoId);
    const calc = calcRow(row);
    byMezanino[mezaninoId] = { row, calc };

    const enderecos = Math.max(0, toNumber(row.enderecos));
    total.enderecos += enderecos;
    total.itens += calc.itens;
    total.atletasBruto += calc.atletasBruto;
    total.cargaAtletaHora += calc.cargaAtletaHora;
    total.horasPlanejadas = Math.max(total.horasPlanejadas, Math.max(0, toNumber(row.horas)));

    const fator = Math.max(0.01, toNumber(row.fatorDificuldade, 1));
    const fatorKey = fator.toFixed(2);
    const produtividadeDoFator = CONFIG.fixedValues.produtividade / fator;

    if (!fatorBuckets[fatorKey]) {
      fatorBuckets[fatorKey] = {
        fator,
        itens: 0,
        produtividadeMedia: produtividadeDoFator
      };
    }

    fatorBuckets[fatorKey].itens += calc.itens;
    produtividadePonderadaTotal += calc.itens * produtividadeDoFator;

    if (Math.abs(fator - 1) < 0.0001) {
      itensFatorUm += calc.itens;
    }
  });

  const percentualFatorUm = total.itens > 0 ? (itensFatorUm / total.itens) * 100 : 0;
  const farol = getFarolByPercentage(percentualFatorUm);
  const mediaProdutivaGeral = total.itens > 0 ? produtividadePonderadaTotal / total.itens : 0;
  const fatoresDetalhados = Object.values(fatorBuckets).sort((a, b) => a.fator - b.fator);

  return {
    byMezanino,
    total,
    percentualFatorUm,
    farol,
    mediaProdutivaGeral,
    fatoresDetalhados
  };
}

function formatWaveTitle(waveNumbers) {
  const wavePill = (value) => `<span class="wave-pill">${value}</span>`;

  if (!Array.isArray(waveNumbers) || waveNumbers.length === 0) {
    return `Resumo Geral <span class="wave-meta">| Onda:</span> ${wavePill("-")}`;
  }

  if (waveNumbers.length === 1) {
    return `Resumo Geral <span class="wave-meta">| Onda:</span> ${wavePill(waveNumbers[0])}`;
  }

  return `Resumo Geral <span class="wave-meta">| Ondas:</span> ${waveNumbers.map((value) => wavePill(value)).join(" ")}`;
}

function updateSummaryTitle() {
  DOM.summaryTitle.innerHTML = formatWaveTitle(state.planning.waveNumbers);
}

function toDateAtTime(baseDate, hour, minute, dayOffset = 0) {
  const date = new Date(baseDate);
  date.setSeconds(0, 0);
  date.setHours(hour, minute, 0, 0);
  date.setDate(date.getDate() + dayOffset);
  return date;
}

function computePlannedHours(importedAt, shiftId) {
  if (!(importedAt instanceof Date)) return 0;
  const shift = CONFIG.shifts[shiftId];
  if (!shift) return 0;

  const now = new Date(importedAt);

  if (!shift.overnight) {
    const end = toDateAtTime(now, shift.endHour, shift.endMinute);
    return Math.max(0, (end - now) / 3600000);
  }

  const todayEnd = toDateAtTime(now, shift.endHour, shift.endMinute);
  const todayStart = toDateAtTime(now, shift.startHour, shift.startMinute);
  const tomorrowEnd = toDateAtTime(now, shift.endHour, shift.endMinute, 1);

  if (now <= todayEnd) return Math.max(0, (todayEnd - now) / 3600000);
  if (now >= todayStart) return Math.max(0, (tomorrowEnd - now) / 3600000);
  return Math.max(0, (tomorrowEnd - now) / 3600000);
}

function setShiftSelection(shiftId) {
  state.planning.selectedShift = shiftId;
  DOM.shiftChecks.forEach((check) => {
    check.checked = check.dataset.shift === shiftId;
  });
}

function applyPlannedHoursFromShift() {
  const plannedHours = computePlannedHours(state.planning.importedAt, state.planning.selectedShift);
  const plannedRounded = Number(plannedHours.toFixed(2));

  MEZANINOS.forEach((mezaninoId) => {
    state.mezaninos[mezaninoId][0].horas = plannedRounded;
  });

  const shift = CONFIG.shifts[state.planning.selectedShift];
  if (!(state.planning.importedAt instanceof Date)) {
    DOM.shiftMeta.textContent = "Selecione o turno e importe o relatorio para calcular horas planejadas.";
    return;
  }

  DOM.shiftMeta.textContent =
    "Importado em " + formatDateTime(state.planning.importedAt) +
    " | " + shift.label +
    " | Horas planejadas: " + formatDuration(plannedRounded) +
    " (" + plannedRounded.toFixed(2) + "h).";
}

function renderEntradas(byMezanino) {
  const linhas = MEZANINOS.map((mezaninoId) => {
    const row = byMezanino[mezaninoId].row;
    return `
      <tr>
        <td><strong>${mezaninoId}</strong></td>
        <td><input type="number" min="0" data-field="enderecos" data-mz="${mezaninoId}" data-idx="0" value="${row.enderecos}" readonly title="Campo informativo (importado da planilha)" /></td>
        <td><input type="text" inputmode="decimal" data-field="itens" data-mz="${mezaninoId}" data-idx="0" value="${row.itens}" /></td>
        <td><input type="text" inputmode="decimal" data-field="fatorDificuldade" data-mz="${mezaninoId}" data-idx="0" value="${row.fatorDificuldade}" /></td>
        <td><input type="text" data-field="horas" data-mz="${mezaninoId}" data-idx="0" value="${formatDuration(toNumber(row.horas))}" readonly title="Calculado automaticamente pelo turno selecionado (${toNumber(row.horas).toFixed(2)}h)" /></td>
      </tr>
    `;
  }).join("");

  DOM.inputPanel.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Mezanino</th>
          <th>Enderecos</th>
          <th>Itens</th>
          <th>Fator Dificuldade</th>
          <th>Horas (Planejado)</th>
        </tr>
      </thead>
      <tbody>${linhas}</tbody>
    </table>
  `;
}

function renderResultados(byMezanino) {
  DOM.resultPanel.innerHTML = MEZANINOS.map((mezaninoId) => {
    const { row, calc } = byMezanino[mezaninoId];
    return `
      <article class="result-card">
        <h3>${mezaninoId}</h3>
        <p class="result-line">Enderecos: <strong>${toNumber(row.enderecos).toFixed(0)}</strong></p>
        <p class="result-line">Itens: <strong>${calc.itens.toFixed(2)}</strong></p>
        <p class="result-line">Atletas (decimal): <strong>${calc.atletasBruto.toFixed(2)}</strong></p>
        <p class="result-line">Atletas (arred.): <strong>${calc.atletasSugeridos}</strong></p>
      </article>
    `;
  }).join("");
}

function renderGlobalSummary(dashboard) {
  const { total, percentualFatorUm, farol, mediaProdutivaGeral, fatoresDetalhados } = dashboard;
  const farolThemeClass = getFarolThemeClass(farol.classe);
  const horasPlanejadasResumo = formatDuration(total.horasPlanejadas) +
    `<span class="kpi-inline">${total.horasPlanejadas.toFixed(2)}h</span>`;
  const fatoresHtml = fatoresDetalhados.length > 0
    ? fatoresDetalhados.map((item) => `
      <div class="factor-chip">
        <div><strong>Fator ${item.fator.toFixed(2)}</strong></div>
        <div>Itens: <strong>${item.itens.toFixed(0)}</strong></div>
        <div>Produtividade: <strong>${item.produtividadeMedia.toFixed(2)}</strong></div>
      </div>
    `).join("")
    : '<div class="factor-chip">Sem dados de fator.</div>';

  DOM.summaryPanel.innerHTML = `
    <div class="summary-kpis">
      ${kpiCard("Total Enderecos", total.enderecos.toFixed(0))}
      ${kpiCard("Total Itens", total.itens.toFixed(0))}
      ${kpiCard("Atletas Decimal", total.atletasBruto.toFixed(2))}
      ${kpiCard("Horas (Planejado)", horasPlanejadasResumo)}
      ${kpiCard("Atletas Arred.", Math.round(total.atletasBruto))}
    </div>
    <div class="insight-group ${farolThemeClass}">
      <div class="insight-metrics">
        <div class="insight-item">
          <p class="insight-label">Demanda Fator 1.0</p>
          <p class="insight-value">${percentualFatorUm.toFixed(2)}%</p>
        </div>
        <div class="insight-item">
          <p class="insight-label">Media Produtiva Geral</p>
          <p class="insight-value">${mediaProdutivaGeral.toFixed(2)}</p>
        </div>
      </div>
      <span class="traffic-badge ${farol.classe}">
        <span class="traffic-dot"></span>
        Farol: ${farol.label}
      </span>
    </div>
    <div class="factor-breakdown">
      ${fatoresHtml}
    </div>
  `;
}

function renderResumoReal(dashboard) {
  const atletasDisponiveis = Math.max(0.01, toNumber(state.resumoReal.atletas, CONFIG.resumoRealDefaults.atletas));
  const tempoEstimadoHoras = dashboard.total.cargaAtletaHora / atletasDisponiveis;
  const tempoEstimadoDuracao = formatDuration(tempoEstimadoHoras);
  const horasPlanejadas = dashboard.total.horasPlanejadas;
  const diferencaHoras = tempoEstimadoHoras - horasPlanejadas;
  const diferencaClass = getTimeBalanceClass(diferencaHoras);
  const diferencaDuracao = formatDuration(Math.abs(diferencaHoras));
  const horasPlanejadasResumo = formatDuration(horasPlanejadas) +
    `<span class="kpi-inline">${horasPlanejadas.toFixed(2)}h</span>`;

  DOM.realSummaryPanel.innerHTML = `
    <div class="summary-kpis">
      ${kpiCard("Tempo Estimado", tempoEstimadoDuracao)}
      ${kpiCard("Horas (Planejado)", horasPlanejadasResumo)}
      ${kpiCard("Atletas Disponiveis", atletasDisponiveis.toFixed(0))}
      ${kpiCard("Tempo (decimal)", tempoEstimadoHoras.toFixed(2) + "h")}
    </div>
    <div class="time-balance ${diferencaClass}">
      <p class="time-balance-label">Duracao (Estimado - Planejado)</p>
      <p class="time-balance-value">${formatSignedDuration(diferencaHoras)}</p>
      <p class="time-balance-note">Duracao total da diferenca: ${diferencaDuracao}</p>
    </div>
  `;
}

function renderApp() {
  applyPlannedHoursFromShift();
  updateSummaryTitle();
  const dashboard = buildDashboard();
  renderEntradas(dashboard.byMezanino);
  renderResultados(dashboard.byMezanino);
  renderGlobalSummary(dashboard);
  renderResumoReal(dashboard);
}

function parseAndCommitMezaninoField(target) {
  const { mz, idx, field } = target.dataset;
  if (!mz || idx === undefined || !field) return false;

  const row = state.mezaninos[mz][Number(idx)];
  row[field] = toNumber(target.value);
  return true;
}

function bindEvents() {
  document.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;

    const { mz, idx, field } = target.dataset;
    if (mz && idx !== undefined && field) {
      state.mezaninos[mz][Number(idx)][field] = target.value;
    }

    if (target.id === "atletasReais") {
      state.resumoReal.atletas = target.value;
    }
  });

  document.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;

    if (target.classList.contains("shift-check")) {
      setShiftSelection(target.dataset.shift);
      renderApp();
      return;
    }

    if (parseAndCommitMezaninoField(target)) {
      renderApp();
      return;
    }

    if (target.id === "atletasReais") {
      state.resumoReal.atletas = toNumber(target.value, CONFIG.resumoRealDefaults.atletas);
      renderApp();
    }
  });

  DOM.btnImportar.addEventListener("click", () => DOM.fileInput.click());
  DOM.fileInput.addEventListener("change", importSheet);
}

function aggregateImportData(matrix) {
  const grouped = {};
  MEZANINOS.forEach((id) => {
    grouped[id] = { totalItens: 0, enderecosSet: new Set() };
  });

  const itemsColumnIndex = detectItemsColumnIndex(matrix[0] || [], CONFIG.xls.itemAliases);
  matrix.forEach((row) => {
    const endereco = String(row[CONFIG.xls.addressColumnIndex] || "").trim();
    const mezanino = mezaninoFromAddress(endereco, MEZANINOS);
    if (!mezanino) return;

    const itens = itemsColumnIndex >= 0 ? Math.max(0, toNumber(row[itemsColumnIndex], 1)) : 1;
    grouped[mezanino].totalItens += itens;
    grouped[mezanino].enderecosSet.add(endereco);
  });

  return grouped;
}

function applyImportData(grouped) {
  MEZANINOS.forEach((mezaninoId) => {
    const current = getMezaninoRow(mezaninoId);
    const imported = grouped[mezaninoId];
    state.mezaninos[mezaninoId] = [createMezaninoRow({
      enderecos: imported.enderecosSet.size,
      itens: imported.totalItens,
      fatorDificuldade: current.fatorDificuldade,
      horas: current.horas
    })];
  });
}

async function importSheet(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  try {
    ensureXlsxLoaded();
  } catch (error) {
    alert("Biblioteca de leitura XLS nao carregada. Verifique sua conexao.");
    return;
  }

  try {
    const matrix = await readFirstSheetMatrix(file);
    if (!matrix.length) {
      alert("A planilha esta vazia.");
      return;
    }

    state.planning.waveNumbers = extractWaveNumbers(matrix, CONFIG.xls.waveColumnIndex);
    const grouped = aggregateImportData(matrix);
    applyImportData(grouped);
    state.planning.importedAt = new Date();

    DOM.statusImport.textContent =
      "Planilha importada: " + file.name + ". Enderecos lidos da coluna F e contados por MZ1-MZ4.";
    renderApp();
  } catch (error) {
    alert("Nao foi possivel ler a planilha. Verifique o formato e os cabecalhos.");
  } finally {
    event.target.value = "";
  }
}

cacheDom();
bindEvents();
renderApp();
