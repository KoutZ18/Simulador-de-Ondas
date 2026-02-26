import { ITEM_ALIASES, MEZANINOS } from "./shared/constants.js";
import {
  detectItemsColumnIndex,
  extractWaveNumbers,
  mezaninoFromAddress,
  streetFromAddress,
  toNumber
} from "./shared/utils.js";
import { ensureXlsxLoaded, readFirstSheetMatrix } from "./shared/xlsx.js";

const CONFIG = Object.freeze({
  columns: Object.freeze({
    wave: 2,
    address: 5,
    sku: 25,
    type: 49
  }),
  itemAliases: ITEM_ALIASES,
  previewLimit: 10
});

const DOM = {};
const state = {
  imported: false,
  fileName: "",
  waveNumbers: [],
  kpis: {
    totalColetas: 0,
    totalItens: 0,
    totalSkusUnicos: 0,
    totalTiposUnicos: 0
  },
  topSkus: [],
  typeByMz: {},
  streetByMz: {},
  topSkuVisibleCount: 0,
  streetVisibleCountByMz: {}
};

function setupState() {
  MEZANINOS.forEach((mz) => {
    state.typeByMz[mz] = {};
    state.streetByMz[mz] = {};
    state.streetVisibleCountByMz[mz] = CONFIG.previewLimit;
  });
  state.topSkuVisibleCount = CONFIG.previewLimit;
}

function cacheDom() {
  DOM.pageTitle = document.getElementById("pageTitle");
  DOM.statusImportacao = document.getElementById("statusImportacao");
  DOM.kpisGerais = document.getElementById("kpisGerais");
  DOM.topSkuBody = document.getElementById("topSkuBody");
  DOM.topSkuActions = document.getElementById("topSkuActions");
  DOM.tiposPorMz = document.getElementById("tiposPorMz");
  DOM.ruasPorMz = document.getElementById("ruasPorMz");
  DOM.btnImportar = document.getElementById("btnImportar");
  DOM.inputPlanilha = document.getElementById("inputPlanilha");
}

function resetData() {
  state.kpis = {
    totalColetas: 0,
    totalItens: 0,
    totalSkusUnicos: 0,
    totalTiposUnicos: 0
  };
  state.topSkus = [];
  state.waveNumbers = [];
  state.topSkuVisibleCount = CONFIG.previewLimit;
  MEZANINOS.forEach((mz) => {
    state.typeByMz[mz] = {};
    state.streetByMz[mz] = {};
    state.streetVisibleCountByMz[mz] = CONFIG.previewLimit;
  });
}

function aggregateFromMatrix(matrix) {
  resetData();
  state.waveNumbers = extractWaveNumbers(matrix, CONFIG.columns.wave);

  const skuMap = {};
  const allTypeSet = new Set();
  const itemsColIndex = detectItemsColumnIndex(matrix[0] || [], CONFIG.itemAliases);

  matrix.forEach((row) => {
    const address = String(row[CONFIG.columns.address] || "").trim();
    const mz = mezaninoFromAddress(address, MEZANINOS);
    const street = streetFromAddress(address);
    const sku = String(row[CONFIG.columns.sku] || "").trim();
    const itemType = String(row[CONFIG.columns.type] || "").trim();
    const qty = itemsColIndex >= 0 ? Math.max(0, toNumber(row[itemsColIndex], 1)) : 1;

    if (sku) {
      if (!skuMap[sku]) {
        skuMap[sku] = { sku, itens: 0 };
      }
      skuMap[sku].itens += qty;
      state.kpis.totalColetas += 1;
    }

    state.kpis.totalItens += qty;

    if (mz && itemType) {
      if (!state.typeByMz[mz][itemType]) state.typeByMz[mz][itemType] = 0;
      state.typeByMz[mz][itemType] += qty;
      allTypeSet.add(itemType);
    }

    if (mz && street) {
      if (!state.streetByMz[mz][street]) state.streetByMz[mz][street] = 0;
      state.streetByMz[mz][street] += qty;
    }
  });

  state.topSkus = Object.values(skuMap)
    .sort((a, b) => (b.itens - a.itens) || a.sku.localeCompare(b.sku));

  state.kpis.totalSkusUnicos = Object.keys(skuMap).length;
  state.kpis.totalTiposUnicos = allTypeSet.size;
}

function kpiCard(label, value) {
  return `
    <article class="kpi-card">
      <div class="kpi-label">${label}</div>
      <div class="kpi-value">${value}</div>
    </article>
  `;
}

function renderTitle() {
  if (!state.waveNumbers.length) {
    DOM.pageTitle.textContent = "Metricas de SKUs da Onda | Onda: -";
    return;
  }
  if (state.waveNumbers.length === 1) {
    DOM.pageTitle.textContent = "Metricas de SKUs da Onda | Onda: " + state.waveNumbers[0];
    return;
  }
  DOM.pageTitle.textContent = "Metricas de SKUs da Onda | Ondas: " + state.waveNumbers.join(", ");
}

function renderStatus() {
  if (!state.imported) {
    DOM.statusImportacao.textContent = "Nenhum relatorio importado.";
    return;
  }
  DOM.statusImportacao.textContent = "Relatorio importado: " + state.fileName + ".";
}

function renderKpis() {
  DOM.kpisGerais.innerHTML = [
    kpiCard("SKUs Unicos", state.kpis.totalSkusUnicos),
    kpiCard("Itens (estimado)", state.kpis.totalItens.toFixed(0))
  ].join("");
}

function renderTopSkus() {
  if (!state.topSkus.length) {
    DOM.topSkuBody.innerHTML = `<tr><td colspan="3" class="empty">Sem dados de SKU para exibir.</td></tr>`;
    DOM.topSkuActions.innerHTML = "";
    return;
  }

  const visibleCount = Math.min(state.topSkuVisibleCount, state.topSkus.length);
  const visibleItems = state.topSkus.slice(0, visibleCount);

  DOM.topSkuBody.innerHTML = visibleItems.map((item, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td><strong>${item.sku}</strong></td>
      <td>${item.itens.toFixed(0)}</td>
    </tr>
  `).join("");

  if (state.topSkus.length > CONFIG.previewLimit) {
    const remaining = Math.max(0, state.topSkus.length - visibleCount);
    const canExpand = remaining > 0;
    DOM.topSkuActions.innerHTML = `
      ${canExpand ? `<button class="btn btn-secondary" data-action="expand-sku-list">Ver mais (${Math.min(CONFIG.previewLimit, remaining)})</button>` : ""}
      ${visibleCount > CONFIG.previewLimit ? `<button class="btn btn-secondary" data-action="collapse-sku-list">Ver menos</button>` : ""}
    `;
    return;
  }

  DOM.topSkuActions.innerHTML = "";
}

function renderTypeByMz() {
  DOM.tiposPorMz.innerHTML = MEZANINOS.map((mz) => {
    const entries = Object.entries(state.typeByMz[mz])
      .sort((a, b) => b[1] - a[1]);

    const content = entries.length
      ? entries.map(([type, qty]) => `
        <p class="line-item"><span>${type}</span><strong>${qty.toFixed(2)}</strong></p>
      `).join("")
      : '<p class="empty">Sem tipos de item para este mezanino.</p>';

    return `
      <article class="mz-card">
        <h3>${mz}</h3>
        ${content}
      </article>
    `;
  }).join("");
}

function renderStreetByMz() {
  DOM.ruasPorMz.innerHTML = MEZANINOS.map((mz) => {
    const entries = Object.entries(state.streetByMz[mz])
      .sort((a, b) => b[1] - a[1]);
    const visibleCount = Math.min(
      state.streetVisibleCountByMz[mz] || CONFIG.previewLimit,
      entries.length
    );
    const visibleEntries = entries.slice(0, visibleCount);
    const maxValue = entries.length ? entries[0][1] : 0;

    const content = entries.length
      ? visibleEntries.map(([street, qty]) => {
        const pct = maxValue > 0 ? (qty / maxValue) * 100 : 0;
        return `
          <div class="street-row">
            <div class="street-head">
              <span>Rua ${street}</span>
              <strong>${qty.toFixed(2)}</strong>
            </div>
            <div class="street-bar-track">
              <div class="street-bar-fill" style="width:${pct.toFixed(2)}%"></div>
            </div>
          </div>
        `;
      }).join("")
      : '<p class="empty">Sem itens por rua para este mezanino.</p>';

    const remaining = Math.max(0, entries.length - visibleCount);
    const action = entries.length > CONFIG.previewLimit
      ? `
        ${remaining > 0 ? `<button class="btn btn-secondary inline-toggle" data-action="expand-street-list" data-mz="${mz}">Ver mais (${Math.min(CONFIG.previewLimit, remaining)})</button>` : ""}
        ${visibleCount > CONFIG.previewLimit ? `<button class="btn btn-secondary inline-toggle" data-action="collapse-street-list" data-mz="${mz}">Ver menos</button>` : ""}
      `
      : "";

    return `
      <article class="mz-card">
        <h3>${mz}</h3>
        ${content}
        ${action}
      </article>
    `;
  }).join("");
}

function render() {
  renderTitle();
  renderStatus();
  renderKpis();
  renderTopSkus();
  renderTypeByMz();
  renderStreetByMz();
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

  DOM.topSkuActions.addEventListener("click", (event) => {
    if (event.target.closest('[data-action="expand-sku-list"]')) {
      state.topSkuVisibleCount += CONFIG.previewLimit;
    } else if (event.target.closest('[data-action="collapse-sku-list"]')) {
      state.topSkuVisibleCount = CONFIG.previewLimit;
    } else {
      return;
    }
    renderTopSkus();
  });

  DOM.ruasPorMz.addEventListener("click", (event) => {
    const trigger = event.target.closest('[data-action="expand-street-list"], [data-action="collapse-street-list"]');
    if (!trigger) return;

    const mz = trigger.getAttribute("data-mz");
    if (!MEZANINOS.includes(mz)) return;

    if (trigger.getAttribute("data-action") === "expand-street-list") {
      state.streetVisibleCountByMz[mz] = (state.streetVisibleCountByMz[mz] || CONFIG.previewLimit) + CONFIG.previewLimit;
    } else {
      state.streetVisibleCountByMz[mz] = CONFIG.previewLimit;
    }
    renderStreetByMz();
  });
}

setupState();
cacheDom();
bindEvents();
render();
