import { ITEM_ALIASES, MEZANINOS } from "./shared/constants.js";
import {
  detectItemsColumnIndex,
  mezaninoFromAddress,
  toNumber
} from "./shared/utils.js";
import { ensureXlsxLoaded, readFirstSheetMatrix } from "./shared/xlsx.js";

const CONFIG = Object.freeze({
  xls: Object.freeze({
    addressColumnIndex: 5,
    collectedColumnIndex: 9,
    itemAliases: ITEM_ALIASES
  })
});

const DOM = {};
const state = {
  imported: false,
  fileName: "",
  totalPlanejado: 0,
  totalSeparado: 0,
  mezaninos: {}
};

function setupState() {
  MEZANINOS.forEach((id) => {
    state.mezaninos[id] = {
      planejado: 0,
      separado: 0,
      enderecos: 0
    };
  });
}

function cacheDom() {
  DOM.inputPlanilha = document.getElementById("inputPlanilha");
  DOM.btnImportar = document.getElementById("btnImportar");
  DOM.statusImportacao = document.getElementById("statusImportacao");
  DOM.kpisGerais = document.getElementById("kpisGerais");
  DOM.barraGeral = document.getElementById("barraGeral");
  DOM.percentualTexto = document.getElementById("percentualTexto");
  DOM.cardsMZ = document.getElementById("cardsMZ");
}

function calcPercent(parcial, total) {
  if (total <= 0) return 0;
  const pct = (parcial / total) * 100;
  return Math.max(0, Math.min(100, pct));
}

function statusTag(percent) {
  if (percent >= 80) return { label: "Bom", className: "tag tag-ok" };
  if (percent >= 40) return { label: "Atencao", className: "tag tag-warn" };
  return { label: "Critico", className: "tag tag-danger" };
}

function kpiCard(label, value) {
  return `
    <article class="kpi-card">
      <div class="kpi-label">${label}</div>
      <div class="kpi-value">${value}</div>
    </article>
  `;
}

function effectiveTarget() {
  return Math.max(0, state.totalPlanejado);
}

function renderKpis() {
  const target = effectiveTarget();
  const pct = calcPercent(state.totalSeparado, target);
  const pendente = Math.max(0, target - state.totalSeparado);

  DOM.kpisGerais.innerHTML = [
    kpiCard("Itens Separados", state.totalSeparado.toFixed(2)),
    kpiCard("Itens Planejados", target.toFixed(2)),
    kpiCard("Itens Pendentes", pendente.toFixed(2)),
    kpiCard("Concluido", pct.toFixed(2) + "%")
  ].join("");

  DOM.barraGeral.style.width = pct.toFixed(2) + "%";
  DOM.percentualTexto.textContent = pct.toFixed(2) + "%";
}

function renderMezaninos() {
  DOM.cardsMZ.innerHTML = MEZANINOS.map((mzId) => {
    const item = state.mezaninos[mzId];
    const target = item.planejado > 0 ? item.planejado : 0;
    const pct = calcPercent(item.separado, target);
    const tag = statusTag(pct);

    return `
      <article class="mz-card">
        <h3>${mzId}<span class="${tag.className}">${tag.label}</span></h3>
        <p class="mz-meta">Enderecos identificados: <strong>${item.enderecos}</strong></p>
        <p class="mz-meta">Separado (coluna J): <strong>${item.separado.toFixed(2)}</strong></p>
        <p class="mz-meta">Planejado: <strong>${target.toFixed(2)}</strong></p>
        <div class="progress-track" style="margin-top:8px;">
          <div class="progress-bar" style="width:${pct.toFixed(2)}%"></div>
        </div>
        <p class="mz-meta" style="margin-top:8px;">Concluido: <strong>${pct.toFixed(2)}%</strong></p>
      </article>
    `;
  }).join("");
}

function renderStatus() {
  if (!state.imported) {
    DOM.statusImportacao.textContent = "Nenhum relatorio importado.";
    return;
  }

  DOM.statusImportacao.textContent =
    "Relatorio importado: " + state.fileName + ". Coluna J lida como separado.";
}

function render() {
  renderStatus();
  renderKpis();
  renderMezaninos();
}

function resetAggregation() {
  state.totalPlanejado = 0;
  state.totalSeparado = 0;
  MEZANINOS.forEach((id) => {
    state.mezaninos[id] = {
      planejado: 0,
      separado: 0,
      enderecos: 0
    };
  });
}

function aggregateFromMatrix(matrix) {
  const headerRow = matrix[0] || [];
  const itemsColIndex = detectItemsColumnIndex(headerRow, CONFIG.xls.itemAliases);
  const addressSets = {};
  MEZANINOS.forEach((id) => {
    addressSets[id] = new Set();
  });

  matrix.forEach((row) => {
    const endereco = String(row[CONFIG.xls.addressColumnIndex] || "").trim();
    const mz = mezaninoFromAddress(endereco, MEZANINOS);
    const separado = Math.max(0, toNumber(row[CONFIG.xls.collectedColumnIndex], 0));
    const planejado = itemsColIndex >= 0 ? Math.max(0, toNumber(row[itemsColIndex], 0)) : 0;

    state.totalSeparado += separado;
    state.totalPlanejado += planejado;

    if (!mz) return;
    state.mezaninos[mz].separado += separado;
    state.mezaninos[mz].planejado += planejado;
    if (endereco) addressSets[mz].add(endereco);
  });

  MEZANINOS.forEach((id) => {
    state.mezaninos[id].enderecos = addressSets[id].size;
  });
}

async function importSheet(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  try {
    ensureXlsxLoaded();
  } catch (error) {
    alert("Biblioteca XLS nao carregada. Verifique sua conexao.");
    return;
  }

  try {
    const matrix = await readFirstSheetMatrix(file);
    if (!matrix.length) {
      alert("A planilha esta vazia.");
      return;
    }

    resetAggregation();
    aggregateFromMatrix(matrix);
    state.imported = true;
    state.fileName = file.name;
    render();
  } catch (error) {
    alert("Nao foi possivel ler a planilha. Verifique o formato.");
  } finally {
    event.target.value = "";
  }
}

function bindEvents() {
  DOM.btnImportar.addEventListener("click", () => DOM.inputPlanilha.click());
  DOM.inputPlanilha.addEventListener("change", importSheet);
}

setupState();
cacheDom();
bindEvents();
render();
