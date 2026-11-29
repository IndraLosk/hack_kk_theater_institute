const COLORS_LIGHT = [
  "#b11419",
  "#ec915c",
  "#8f5aa8",
  "#1f7a4d",
  "#0f8fa8",
  "#c9a227",
  "#6d1f24",
  "#4a5a8f",
];

const COLORS_DARK = [
  "#ff5a60",
  "#ffb178",
  "#c48fe0",
  "#5fd39a",
  "#54c8dd",
  "#e8c65e",
  "#ff8f95",
  "#93a5e8",
];

const COLORS = [...COLORS_LIGHT];

function refreshPalette() {
  const dark = document.documentElement.dataset.theme === "dark";
  const source = dark ? COLORS_DARK : COLORS_LIGHT;
  COLORS.forEach((_, index) => {
    COLORS[index] = source[index % source.length];
  });
}

refreshPalette();

const CHART_TYPES = [
  { value: "line", label: "Линия с маркерами" },
  { value: "spline", label: "Плавная линия с маркерами" },
  { value: "step", label: "Ступенчатая линия с маркерами" },
  { value: "area", label: "Площадь с маркерами" },
  { value: "scatter", label: "Точки (маркеры)" },
  { value: "bar", label: "Столбцы с маркерами" },
];

const SVG_NS = "http://www.w3.org/2000/svg";

const numberFmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const numberFmtPrecise = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

const app = { dataset: null, merged: null };
const charts = [];
let chartSeq = 0;
const compare = { active: false, mode: "dates" };
let compareCard = null;

const els = {
  uploadView: document.getElementById("view-upload"),
  chartsView: document.getElementById("view-charts"),
  input: document.getElementById("file-input"),
  pick: document.getElementById("pick-button"),
  upload: document.getElementById("upload-button"),
  fileName: document.getElementById("file-name"),
  status: document.getElementById("status"),
  fileLabel: document.getElementById("file-label"),
  fileMeta: document.getElementById("file-meta"),
  newFile: document.getElementById("new-file-button"),
  fileList: document.getElementById("file-list"),
  fileListEmpty: document.getElementById("file-list-empty"),
  rangeHint: document.getElementById("range-hint"),
  periods: document.getElementById("periods"),
  charts: document.getElementById("charts"),
  addChartButton: document.getElementById("add-chart-button"),
  compareBlock: document.getElementById("compare-block"),
  compareButton: document.getElementById("compare-button"),
  addButton: document.getElementById("add-data-button"),
  addModal: document.getElementById("add-modal"),
  addClose: document.getElementById("add-close"),
  addCancel: document.getElementById("add-cancel"),
  addSave: document.getElementById("add-save"),
  addFileInput: document.getElementById("add-file-input"),
  addFileButton: document.getElementById("add-file-button"),
  addFileHint: document.getElementById("add-file-hint"),
  addSheetNameField: document.getElementById("add-sheet-name-field"),
  addSheetName: document.getElementById("add-sheet-name"),
  addColumns: document.getElementById("add-columns"),
  addColumnsTitle: document.getElementById("add-columns-title"),
  addStatusEl: document.getElementById("add-status"),
};

/* ---------- выпадающий список ---------- */

class Picker {
  constructor(root, { multiple = false, onChange } = {}) {
    this.root = root;
    this.multiple = multiple;
    this.onChange = onChange;
    this.options = [];
    this.value = multiple ? [] : null;

    root.classList.add("picker");
    if (multiple) root.classList.add("is-multiple");
    root.innerHTML = `
      <button class="picker-button" type="button" aria-haspopup="listbox" aria-expanded="false">
        <span class="picker-value"></span>
        <span class="picker-arrow">&#9650;</span>
      </button>
      <div class="picker-menu hidden" role="listbox"></div>`;

    this.button = root.querySelector(".picker-button");
    this.label = root.querySelector(".picker-value");
    this.menu = root.querySelector(".picker-menu");

    this.button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggle();
    });

    this.menu.addEventListener("click", (event) => {
      const option = event.target.closest(".picker-option");
      if (option) this.pick(option.dataset.value);
    });

    document.addEventListener("click", (event) => {
      if (!root.contains(event.target)) this.close();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.close();
    });
  }

  setOptions(options, value) {
    this.options = options;
    const values = options.map((option) => option.value);

    if (this.multiple) {
      const list = Array.isArray(value) ? value : [value];
      this.value = list.filter((item) => values.includes(item));
      if (!this.value.length && values.length) this.value = [values[0]];
    } else {
      this.value = values.includes(value) ? value : values[0] ?? null;
    }

    this.render();
  }

  pick(value) {
    if (this.multiple) {
      this.value = this.value.includes(value)
        ? this.value.filter((item) => item !== value)
        : [...this.value, value];
      this.render();
      this.notify();
      return;
    }

    this.value = value;
    this.render();
    this.close();
    this.notify();
  }

  setValue(value) {
    if (this.multiple) return;
    this.value = value;
    this.render();
  }

  notify() {
    if (this.onChange) this.onChange(this.value);
  }

  labels() {
    const map = new Map(this.options.map((option) => [option.value, option.label]));
    return (this.multiple ? this.value : [this.value]).map((value) => map.get(value) || value);
  }

  render() {
    if (this.multiple) {
      const names = this.labels();
      this.label.textContent = names.length
        ? names.length === 1
          ? names[0]
          : `${names[0]} +${names.length - 1}`
        : "не выбрано";
    } else {
      this.label.textContent = this.labels()[0] || "—";
    }

    this.menu.innerHTML = this.options
      .map((option) => {
        const active = this.multiple
          ? this.value.includes(option.value)
          : this.value === option.value;
        return `<button class="picker-option${active ? " is-active" : ""}" type="button" data-value="${escapeHtml(option.value)}">
            <span class="picker-mark">${active ? (this.multiple ? "&#10003;" : "&#9679;") : ""}</span>
            <span>${escapeHtml(option.label)}</span>
          </button>`;
      })
      .join("");
  }

  toggle() {
    if (this.root.classList.contains("is-open")) this.close();
    else this.open();
  }

  open() {
    document.querySelectorAll(".picker.is-open").forEach((node) => {
      if (node !== this.root) {
        node.classList.remove("is-open");
        node.querySelector(".picker-menu")?.classList.add("hidden");
      }
    });

    this.root.classList.add("is-open");

    const rect = this.button.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const desired = Math.min(260, this.options.length * 34 + 12);
    const openDown = spaceBelow >= desired || spaceBelow > spaceAbove;

    this.root.classList.toggle("is-down", openDown);
    this.menu.style.maxHeight = `${Math.max(120, Math.min(260, openDown ? spaceBelow : spaceAbove))}px`;

    this.menu.classList.remove("hidden");
    this.button.setAttribute("aria-expanded", "true");
  }

  close() {
    this.root.classList.remove("is-open");
    this.menu.classList.add("hidden");
    this.button.setAttribute("aria-expanded", "false");
  }
}

/* ---------- утилиты ---------- */

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

function formatValue(value) {
  return Math.abs(value) >= 1000 ? numberFmt.format(value) : numberFmtPrecise.format(value);
}

function formatDay(iso) {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}

function shortLabel(key, isDate, withYear) {
  if (isDate) {
    const [year, month, day] = key.split("-");
    return withYear ? `${day}.${month}.${String(year).slice(2)}` : `${day}.${month}`;
  }
  const text = String(key);
  return text.length > 14 ? text.slice(0, 13) + "…" : text;
}

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

function formatStamp(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* ---------- загрузка файла ---------- */

function setStatus(text, kind) {
  els.status.textContent = text;
  els.status.className = "status" + (kind ? " " + kind : "");
}

function syncPickedFile() {
  const file = els.input.files[0];
  els.fileName.textContent = file ? file.name : "Файл не выбран";
  els.upload.disabled = !file;
}

els.pick.addEventListener("click", () => {
  setStatus("");
  els.input.click();
});

els.input.addEventListener("change", syncPickedFile);

els.upload.addEventListener("click", async () => {
  const file = els.input.files[0];
  if (!file) {
    setStatus("Сначала выберите файл .xlsx", "error");
    return;
  }

  const body = new FormData();
  body.append("file", file);

  els.upload.disabled = true;
  setStatus("Загружаем и разбираем файл…");

  try {
    const response = await fetch("/upload", { method: "POST", body });
    if (!response.ok) {
      let detail = "Не удалось загрузить файл";
      try {
        const data = await response.json();
        if (data.detail) detail = data.detail;
      } catch (_) {}
      throw new Error(detail);
    }

    const result = await response.json();
    if (!result.file) throw new Error("Сервер не сохранил файл");

    els.input.value = "";
    syncPickedFile();
    setStatus("");
    await openFile(result.file);
  } catch (error) {
    setStatus(error.message || "Ошибка загрузки", "error");
    els.upload.disabled = false;
  }
});

async function fetchFiles() {
  const response = await fetch("/api/files");
  if (!response.ok) throw new Error("Не удалось получить список файлов");
  const data = await response.json();
  return data.files || [];
}

async function fetchDataset(name) {
  const response = await fetch(`/api/data?file=${encodeURIComponent(name)}`);
  if (!response.ok) {
    let detail = "Не удалось разобрать файл";
    try {
      const data = await response.json();
      if (data.detail) detail = data.detail;
    } catch (_) {}
    throw new Error(detail);
  }
  return response.json();
}

function renderFiles(files) {
  els.fileList.innerHTML = files
    .map(
      (file) => `
        <li>
          <button class="file-item" type="button" data-name="${escapeHtml(file.name)}">
            <span class="file-item-name">${escapeHtml(file.name)}</span>
            <span class="file-item-meta">${formatSize(file.size)} · ${formatStamp(file.modified)}</span>
          </button>
        </li>`,
    )
    .join("");

  els.fileListEmpty.classList.toggle("hidden", files.length > 0);
}

async function loadFiles() {
  try {
    renderFiles(await fetchFiles());
  } catch (error) {
    renderFiles([]);
    setStatus(error.message || "Не удалось получить список файлов", "error");
  }
}

els.fileList.addEventListener("click", async (event) => {
  const button = event.target.closest(".file-item");
  if (!button) return;

  setStatus("Открываем файл…");
  try {
    await openFile(button.dataset.name);
    setStatus("");
  } catch (error) {
    setStatus(error.message || "Не удалось открыть файл", "error");
  }
});

async function openFile(name) {
  const closed = curtainClose();

  let dataset;
  try {
    dataset = await fetchDataset(name);
  } catch (error) {
    await closed;
    curtainOpen();
    throw error;
  }

  await closed;
  openCharts(dataset);
  curtainOpen();
}

function showUpload(message, kind) {
  const dashView = document.getElementById("view-dash");
  const reveal = () => {
    els.chartsView.classList.add("hidden");
    if (dashView) dashView.classList.add("hidden");
    els.uploadView.classList.remove("hidden");
    if (message) setStatus(message, kind);
  };

  const chartsHidden = els.chartsView.classList.contains("hidden");
  const dashHidden = !dashView || dashView.classList.contains("hidden");
  if (chartsHidden && dashHidden) {
    reveal();
    return;
  }

  curtainClose().then(() => {
    reveal();
    curtainOpen();
  });
}

/* ---------- объединение листов ---------- */

function buildMergedSheet(dataset) {
  const columns = [];
  const position = new Map();
  const keyOf = (column) => (column.type === "date" ? "Дата" : column.name);

  for (const sheet of dataset.sheets) {
    for (const column of sheet.columns) {
      if (column.hidden) continue;
      const key = keyOf(column);
      if (position.has(key)) continue;
      position.set(key, columns.length);
      columns.push({ name: key, type: column.type });
    }
  }

  const rows = [];
  for (const sheet of dataset.sheets) {
    const mapping = sheet.columns.map((column) =>
      column.hidden ? null : position.get(keyOf(column)),
    );
    for (const row of sheet.rows || []) {
      const merged = new Array(columns.length).fill(null);
      mapping.forEach((target, source) => {
        if (target === null || target === undefined) return;
        if (row[source] !== undefined) merged[target] = row[source];
      });
      rows.push(merged);
    }
  }

  return { name: "Все листы", columns, rows };
}

/* ---------- данные графика ---------- */

function columnsWithIndexes(sheet) {
  return sheet.columns
    .map((column, index) => ({
      name: column.name,
      type: column.type,
      hidden: Boolean(column.hidden),
      index,
    }))
    .filter((column) => !column.hidden);
}

function columnIndex(sheet, name) {
  if (!sheet) return -1;
  return sheet.columns.findIndex((column) => column.name === name && !column.hidden);
}

function monthColumn(sheet) {
  if (!sheet?.columns) return null;
  return (
    sheet.columns.find((column) => String(column.source || "").toLowerCase() === "лист") ||
    sheet.columns.find((column) => String(column.name || "").trim().toLowerCase() === "лист") ||
    null
  );
}

function monthLabel(value) {
  const match = /^(.+?)_(\d{4})$/.exec(String(value || "").trim());
  return match ? `${match[1]} ${match[2]}` : String(value || "");
}

function datasetMonths() {
  const firstDate = new Map();
  for (const sheet of app.dataset?.sheets || []) {
    const column = monthColumn(sheet);
    if (!column) continue;
    const index = sheet.columns.indexOf(column);
    const dateColumn = sheet.columns.find((item) => item.type === "date");
    for (const row of sheet.rows || []) {
      const value = row[index];
      if (typeof value !== "string" || !value.trim()) continue;
      const iso = dateColumn ? String(row[dateColumn.index] || "") : "";
      const known = firstDate.get(value);
      if (known === undefined || (iso && iso < known)) firstDate.set(value, iso || known || "");
    }
  }
  return [...firstDate.entries()]
    .sort((a, b) => (a[1] || "9999").localeCompare(b[1] || "9999"))
    .map(([value]) => value);
}

function chartSheet(chart) {
  if (!app.dataset) return null;
  if (chart.sheet === "all") return app.merged;

  const key = String(chart.sheet);
  if (/^\d+$/.test(key)) return app.dataset.sheets[Number(key)];

  const column = monthColumn(app.merged);
  if (!column) return app.merged;

  const index = app.merged.columns.indexOf(column);
  const rows = (app.merged.rows || []).filter((row) => row[index] === chart.sheet);
  return { name: monthLabel(chart.sheet), columns: app.merged.columns, rows };
}

function dateRangeFor(sheet, xIndex) {
  if (!sheet || xIndex < 0 || sheet.columns[xIndex]?.type !== "date") return null;

  let min = null;
  let max = null;
  for (const row of sheet.rows) {
    const value = row[xIndex];
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) continue;
    const day = value.slice(0, 10);
    if (!min || day < min) min = day;
    if (!max || day > max) max = day;
  }

  return min && max ? { min, max } : null;
}

function buildSeries(sheet, xIndex, yIndexes, from, to) {
  if (!sheet || xIndex < 0) return { series: [], keys: [], xIsDate: false };

  const xIsDate = sheet.columns[xIndex]?.type === "date";

  const series = yIndexes.map((yIndex, order) => {
    const column = sheet.columns[yIndex];
    const numeric = column.type === "number";
    const buckets = new Map();

    for (const row of sheet.rows) {
      const rawX = row[xIndex];
      const value = row[yIndex];

      if (rawX === null || rawX === undefined || rawX === "") continue;

      let amount;
      if (numeric) {
        if (typeof value !== "number" || Number.isNaN(value)) continue;
        amount = value;
      } else {
        if (value === null || value === undefined || value === "") continue;
        amount = 1;
      }

      const key = xIsDate ? String(rawX).slice(0, 10) : String(rawX);
      if (xIsDate && from && key < from) continue;
      if (xIsDate && to && key > to) continue;

      buckets.set(key, (buckets.get(key) || 0) + amount);
    }

    return {
      name: numeric ? column.name : `${column.name} · кол-во`,
      color: COLORS[order % COLORS.length],
      buckets,
    };
  });

  const keys = [];
  const seen = new Set();
  for (const item of series) {
    for (const key of item.buckets.keys()) {
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }
  if (xIsDate) keys.sort((a, b) => a.localeCompare(b));

  return {
    xIsDate,
    keys,
    series: series.map((item) => ({
      name: item.name,
      color: item.color,
      points: keys
        .filter((key) => item.buckets.has(key))
        .map((key) => ({ key, value: item.buckets.get(key) })),
    })),
  };
}

function chartSeries(chart) {
  const sheet = chartSheet(chart);
  if (!sheet) return { series: [], keys: [], xIsDate: false };

  const xIndex = columnIndex(sheet, chart.xName);
  const yIndexes = chart.yNames
    .map((name) => columnIndex(sheet, name))
    .filter((index) => index >= 0);

  return buildSeries(sheet, xIndex, yIndexes, chart.from, chart.to);
}

/* ---------- отрисовка ---------- */

function createSvg(tag, attributes) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  return node;
}

function svgText(x, y, text, attributes) {
  const node = createSvg("text", { x, y, ...attributes });
  node.textContent = text;
  return node;
}

function niceStep(maxValue, targetTicks) {
  const rough = maxValue / targetTicks || 1;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const normalized = rough / power;
  const multiplier = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * power;
}

function chartYDomain(series) {
  let minValue = 0;
  let maxValue = 0;
  for (const item of series) {
    for (const point of item.points) {
      if (!Number.isFinite(point.value)) continue;
      minValue = Math.min(minValue, point.value);
      maxValue = Math.max(maxValue, point.value);
    }
  }

  if (minValue === maxValue) maxValue = minValue + 1;
  const step = niceStep(maxValue - minValue, 5);
  const bottom = Math.floor(minValue / step) * step;
  let top = Math.ceil(maxValue / step) * step;
  if (top === bottom) top += step;
  return { bottom, top, step };
}

function pickTicks(count) {
  if (count <= 8) return [...Array(count).keys()];
  const ticks = [];
  const stride = Math.ceil((count - 1) / 7);
  for (let index = 0; index < count; index += stride) ticks.push(index);
  if (ticks[ticks.length - 1] !== count - 1) ticks.push(count - 1);
  return ticks;
}

function linePath(points) {
  return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
}

function splinePath(points) {
  if (points.length < 3) return linePath(points);

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] || points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] || p2;

    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;

    path += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return path;
}

function stepPath(points) {
  if (!points.length) return "";
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    path += ` H ${points[index].x} V ${points[index].y}`;
  }
  return path;
}

function marker(x, y, color, label, value) {
  const circle = createSvg("circle", {
    cx: x,
    cy: y,
    r: 4,
    fill: color,
    stroke: "var(--marker)",
    "stroke-width": 1.5,
  });
  const title = document.createElementNS(SVG_NS, "title");
  title.textContent = `${label}: ${formatValue(value)}`;
  circle.appendChild(title);
  return circle;
}

function renderLegend(container, series) {
  container.innerHTML = series
    .map((item) => {
      const swatch = item.dashed
        ? `background:var(--card);border:2px dashed ${item.color}`
        : `background:${item.color}`;
      return `<span class="legend-item"><span class="legend-swatch" style="${swatch}"></span>${escapeHtml(item.name)}</span>`;
    })
    .join("");
}

function paintChart({ box, legendEl, emptyEl, series, keys, xIsDate, isDay = false, type = "line" }) {
  box.innerHTML = "";
  renderLegend(legendEl, series);

  const hasData = series.some((item) => item.points.length > 0);
  emptyEl.classList.toggle("hidden", hasData);
  if (!hasData) return;

  const width = Math.max(box.clientWidth, 360);
  const height = Math.max(box.clientHeight, 260);
  const padding = { top: 18, right: 22, bottom: 44, left: 76 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const { bottom, top, step } = chartYDomain(series);

  const xAt = (index) => padding.left + (plotWidth / Math.max(keys.length, 1)) * (index + 0.5);
  const yAt = (value) => padding.top + ((top - value) / (top - bottom)) * plotHeight;

  const withYear = xIsDate && keys[0].slice(0, 4) !== keys[keys.length - 1].slice(0, 4);

  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img" });

  for (let value = bottom; value <= top + step * 0.001; value += step) {
    const y = yAt(value);
    svg.appendChild(
      createSvg("line", {
        x1: padding.left,
        x2: padding.left + plotWidth,
        y1: y,
        y2: y,
        stroke: "var(--grid)",
        "stroke-width": 1,
      }),
    );
    svg.appendChild(
      svgText(padding.left - 10, y + 4, formatValue(value), {
        "text-anchor": "end",
        fill: "var(--muted)",
        "font-size": 11,
      }),
    );
  }

  const baseline = yAt(0);
  svg.appendChild(
    createSvg("line", {
      x1: padding.left,
      x2: padding.left + plotWidth,
      y1: baseline,
      y2: baseline,
      stroke: "var(--axis)",
      "stroke-width": 1,
    }),
  );

  for (const index of pickTicks(keys.length)) {
    svg.appendChild(
      svgText(
        xAt(index),
        padding.top + plotHeight + 22,
        isDay ? keys[index] : shortLabel(keys[index], xIsDate, withYear),
        {
          "text-anchor": "middle",
          fill: "var(--muted)",
          "font-size": 11,
        },
      ),
    );
  }

  const indexOfKey = new Map(keys.map((key, index) => [key, index]));

  series.forEach((item, seriesIndex) => {
    if (!item.points.length) return;

    const points = item.points.map((point) => ({
      x: xAt(indexOfKey.get(point.key)),
      y: yAt(point.value),
      key: point.key,
      value: point.value,
    }));

    const label = (key) => (xIsDate ? formatDay(key) : key);

    if (type === "bar") {
      const groupWidth = plotWidth / Math.max(keys.length, 1);
      const barWidth = Math.max(1.5, Math.min(26, (groupWidth * 0.62) / series.length));

      points.forEach((point) => {
        const offset = point.x - (barWidth * series.length) / 2 + seriesIndex * barWidth;
        const rect = createSvg("rect", {
          x: offset + 1,
          y: Math.min(point.y, baseline),
          width: Math.max(barWidth - 2, 1),
          height: Math.abs(baseline - point.y),
          fill: item.color,
          opacity: 0.35,
          rx: 2,
        });
        const title = document.createElementNS(SVG_NS, "title");
        title.textContent = `${label(point.key)}: ${formatValue(point.value)}`;
        rect.appendChild(title);
        svg.appendChild(rect);
        svg.appendChild(marker(point.x, point.y, item.color, label(point.key), point.value));
      });

      return;
    }

    if (type === "area") {
      const path = linePath(points);
      svg.appendChild(
        createSvg("path", {
          d: `${path} L ${points[points.length - 1].x} ${baseline} L ${points[0].x} ${baseline} Z`,
          fill: item.color,
          opacity: 0.15,
          stroke: "none",
        }),
      );
    }

    if (type !== "scatter") {
      const path = type === "spline" ? splinePath(points) : type === "step" ? stepPath(points) : linePath(points);

      svg.appendChild(
        createSvg("path", {
          d: path,
          fill: "none",
          stroke: item.color,
          "stroke-width": 2,
          "stroke-linejoin": "round",
          "stroke-linecap": "round",
          ...(item.dashed ? { "stroke-dasharray": "6 4" } : {}),
        }),
      );
    }

    const radius = keys.length > 120 ? 2.5 : 4;
    points.forEach((point) => {
      const circle = marker(point.x, point.y, item.color, label(point.key), point.value);
      circle.setAttribute("r", radius);
      if (item.dashed) {
        circle.setAttribute("fill", "var(--marker)");
        circle.setAttribute("stroke", item.color);
        circle.setAttribute("stroke-width", 2);
      }
      svg.appendChild(circle);
    });
  });

  box.appendChild(svg);
}

/* ---------- графики ---------- */

function chartDefaults() {
  const last = charts[charts.length - 1];
  if (last) {
    return { sheet: last.sheet, xName: last.xName, yNames: [...last.yNames], type: last.type };
  }

  const sheet = app.merged;
  const columns = columnsWithIndexes(sheet);
  const x = columns.find((column) => column.type === "date") ?? columns[0];
  const y =
    columns.find((column) => column.type === "number" && column.name !== x?.name) ??
    columns.find((column) => column.name !== x?.name);

  return { sheet: "all", xName: x?.name ?? "", yNames: y ? [y.name] : [], type: "line" };
}

function reloadChartOptions(chart) {
  const months = datasetMonths();
  const useMonths = months.length > 0;
  const sheetOptions = useMonths
    ? [
        { value: "all", label: `Все месяцы (${months.length})` },
        ...months.map((month) => ({ value: month, label: monthLabel(month) })),
      ]
    : [
        { value: "all", label: `Все листы (${app.dataset.sheets.length})` },
        ...app.dataset.sheets.map((sheet, index) => ({ value: String(index), label: sheet.name })),
      ];

  if (!sheetOptions.some((option) => option.value === chart.sheet)) chart.sheet = "all";
  chart.sheetPicker.setOptions(sheetOptions, chart.sheet);

  const sheetLabel = chart.card.querySelector(".chart-settings .field span");
  if (sheetLabel) sheetLabel.textContent = useMonths ? "Месяц" : "Лист";

  const sheet = chartSheet(chart);
  const columns = columnsWithIndexes(sheet);
  const names = columns.map((column) => column.name);
  const numeric = columns
    .filter((column) => column.type === "number")
    .map((column) => column.name);

  const defaultX = columns.find((column) => column.type === "date")?.name ?? names[0] ?? "";
  if (!names.includes(chart.xName)) chart.xName = defaultX;

  chart.yNames = chart.yNames.filter((name) => names.includes(name) && name !== chart.xName);

  const xOptions = columns.filter((column) => !chart.yNames.includes(column.name));
  if (!xOptions.some((column) => column.name === chart.xName)) {
    chart.xName = xOptions[0]?.name ?? "";
  }

  if (!chart.yNames.length) {
    const fallback =
      numeric.find((name) => name !== chart.xName) ??
      names.find((name) => name !== chart.xName);
    if (fallback) chart.yNames = [fallback];
  }

  const yOptions = columns.filter((column) => column.name !== chart.xName);

  chart.xPicker.setOptions(
    xOptions.map((column) => ({ value: column.name, label: column.name })),
    chart.xName,
  );
  chart.yPicker.setOptions(
    yOptions.map((column) => ({ value: column.name, label: column.name })),
    chart.yNames,
  );

  chart.typePicker.setOptions(CHART_TYPES, chart.type);
}

function syncChartBounds(chart, reset) {
  const sheet = chartSheet(chart);
  const xIndex = columnIndex(sheet, chart.xName);
  const isDate = sheet?.columns[xIndex]?.type === "date";
  const range = isDate ? dateRangeFor(sheet, xIndex) : null;

  chart.fromInput.disabled = !isDate;
  chart.toInput.disabled = !isDate;

  if (!range) {
    chart.from = "";
    chart.to = "";
    chart.fromInput.value = "";
    chart.toInput.value = "";
    return;
  }

  for (const input of [chart.fromInput, chart.toInput]) {
    input.min = range.min;
    input.max = range.max;
  }

  if (reset || !chart.from || chart.from < range.min || chart.from > range.max) {
    chart.from = range.min;
  }
  if (reset || !chart.to || chart.to < range.min || chart.to > range.max) {
    chart.to = range.max;
  }
  if (chart.from > chart.to) {
    chart.from = range.min;
    chart.to = range.max;
  }

  chart.fromInput.value = chart.from;
  chart.toInput.value = chart.to;
}

function addChart(settings) {
  chartSeq += 1;
  const base = settings || chartDefaults();

  const card = document.createElement("section");
  card.className = "chart-card";
  card.innerHTML = `
    <header class="chart-head">
      <span class="chart-title"></span>
      <button class="icon-button chart-remove" type="button" aria-label="Убрать график">&times;</button>
    </header>
    <div class="legend"></div>
    <div class="chart-box"></div>
    <p class="empty hidden">Нет числовых данных за выбранный период</p>
    <div class="chart-settings">
      <div class="field"><span>Лист</span><div data-role="sheet"></div></div>
      <div class="field"><span>Ось X</span><div data-role="x"></div></div>
      <div class="field"><span>Ось Y</span><div data-role="y"></div></div>
      <div class="field"><span>Тип</span><div data-role="type"></div></div>
    </div>`;
  els.charts.appendChild(card);

  const block = document.createElement("div");
  block.className = "period";
  block.innerHTML = `
    <div class="period-head"><span>График ${charts.length + 1}</span></div>
    <label class="field"><span>С</span><input type="date" data-kind="from"></label>
    <label class="field"><span>По</span><input type="date" data-kind="to"></label>`;
  els.periods.appendChild(block);

  const chart = {
    id: chartSeq,
    from: "",
    to: "",
    sheet: base.sheet,
    xName: base.xName,
    yNames: [...base.yNames],
    type: base.type,
    card,
    block,
    title: card.querySelector(".chart-title"),
    legend: card.querySelector(".legend"),
    box: card.querySelector(".chart-box"),
    empty: card.querySelector(".empty"),
    fromInput: block.querySelector('input[data-kind="from"]'),
    toInput: block.querySelector('input[data-kind="to"]'),
  };

  chart.sheetPicker = new Picker(card.querySelector('[data-role="sheet"]'), {
    onChange: (value) => {
      chart.sheet = value;
      reloadChartOptions(chart);
      syncChartBounds(chart, true);
      renderAll();
    },
  });

  chart.xPicker = new Picker(card.querySelector('[data-role="x"]'), {
    onChange: (value) => {
      chart.xName = value;
      chart.yNames = chart.yNames.filter((name) => name !== value);
      reloadChartOptions(chart);
      syncChartBounds(chart, false);
      renderAll();
    },
  });

  chart.yPicker = new Picker(card.querySelector('[data-role="y"]'), {
    multiple: true,
    onChange: (values) => {
      chart.yNames = values;
      reloadChartOptions(chart);
      syncChartBounds(chart, false);
      renderAll();
    },
  });

  chart.typePicker = new Picker(card.querySelector('[data-role="type"]'), {
    onChange: (value) => {
      chart.type = value;
      renderAll();
    },
  });

  chart.fromInput.addEventListener("change", () => {
    chart.from = chart.fromInput.value;
    if (chart.from && chart.to && chart.from > chart.to) {
      chart.to = chart.from;
      chart.toInput.value = chart.to;
    }
    renderAll();
  });

  chart.toInput.addEventListener("change", () => {
    chart.to = chart.toInput.value;
    if (chart.from && chart.to && chart.from > chart.to) {
      chart.from = chart.to;
      chart.fromInput.value = chart.from;
    }
    renderAll();
  });

  card.querySelector(".chart-remove").addEventListener("click", () => removeChart(chart.id));

  charts.push(chart);
  reloadChartOptions(chart);
  syncChartBounds(chart, true);
  syncCompareUi();
  renderAll();

  return chart;
}

function removeChart(id) {
  if (charts.length <= 1) return;

  const index = charts.findIndex((chart) => chart.id === id);
  if (index < 0) return;

  charts[index].card.remove();
  charts[index].block.remove();
  charts.splice(index, 1);

  charts.forEach((chart, position) => {
    chart.block.querySelector(".period-head span").textContent = `График ${position + 1}`;
  });

  syncCompareUi();
  renderAll();
}

function resetCharts(count) {
  charts.length = 0;
  els.charts.innerHTML = "";
  els.periods.innerHTML = "";
  compareCard = null;
  compare.active = false;

  for (let index = 0; index < count; index += 1) addChart();
  syncCompareUi();
}

function drawChart(chart) {
  const { series, keys, xIsDate } = chartSeries(chart);

  chart.title.textContent =
    chart.from && chart.to
      ? `${formatDay(chart.from)} — ${formatDay(chart.to)}`
      : chartSheet(chart)?.name ?? "";

  paintChart({
    box: chart.box,
    legendEl: chart.legend,
    emptyEl: chart.empty,
    series,
    keys,
    xIsDate,
    type: chart.type,
  });
}

function updateRangeHint() {
  const chart = charts[0];
  if (!chart) return;

  const sheet = chartSheet(chart);
  const xIndex = columnIndex(sheet, chart.xName);
  const isDate = sheet?.columns[xIndex]?.type === "date";
  const range = isDate ? dateRangeFor(sheet, xIndex) : null;

  if (!isDate) {
    els.rangeHint.textContent = "Ось X — текстовые значения, фильтр по дате недоступен";
    return;
  }

  els.rangeHint.textContent = range
    ? `Доступно: ${formatDay(range.min)} — ${formatDay(range.max)}`
    : "В этом столбце нет дат";
}

function renderAll() {
  const comparing = compare.active && charts.length > 1;

  if (compareCard) compareCard.card.classList.add("hidden");

  for (const chart of charts) {
    chart.card.classList.toggle("hidden", comparing);
    if (!comparing) drawChart(chart);
  }

  updateRangeHint();

  if (!comparing) return;

  const card = ensureCompareCard();
  card.card.classList.remove("hidden");
  renderCompare();
}

function periodLabel(chart) {
  return chart.from && chart.to ? `${formatDay(chart.from)}–${formatDay(chart.to)}` : "";
}

function compareSeries() {
  const built = charts.slice(0, 2).map((chart) => ({ chart, data: chartSeries(chart) }));

  if (compare.mode === "dates") {
    const keys = [];
    const seen = new Set();

    for (const item of built) {
      for (const key of item.data.keys) {
        if (seen.has(key)) continue;
        seen.add(key);
        keys.push(key);
      }
    }

    const allDates = built.every((item) => item.data.xIsDate);
    if (allDates) keys.sort((a, b) => a.localeCompare(b));

    const series = [];
    built.forEach((item, chartIndex) => {
      item.data.series.forEach((entry, seriesIndex) => {
        series.push({
          name: `${entry.name} · ${periodLabel(item.chart)}`,
          color: COLORS[(seriesIndex * 2 + chartIndex) % COLORS.length],
          dashed: chartIndex === 1,
          points: entry.points,
        });
      });
    });

    return { series, keys, xIsDate: allDates, isDay: false };
  }

  const series = [];
  let longest = 0;

  built.forEach((item, chartIndex) => {
    item.data.series.forEach((entry, seriesIndex) => {
      longest = Math.max(longest, entry.points.length);
      series.push({
        name: `${entry.name} · ${periodLabel(item.chart)}`,
        color: COLORS[(seriesIndex * 2 + chartIndex) % COLORS.length],
        dashed: chartIndex === 1,
        points: entry.points.map((point, index) => ({ key: String(index + 1), value: point.value })),
      });
    });
  });

  return {
    series,
    keys: Array.from({ length: longest }, (_, index) => String(index + 1)),
    xIsDate: false,
    isDay: true,
  };
}

function ensureCompareCard() {
  if (compareCard) return compareCard;

  const card = document.createElement("section");
  card.className = "chart-card is-compare";
  card.innerHTML = `
    <header class="chart-head"><span class="chart-title"></span></header>
    <p class="hint muted small">Оси и столбцы берутся из настроек графика 1 и графика 2</p>
    <div class="legend"></div>
    <div class="chart-box"></div>
    <p class="empty hidden">Нет данных для сравнения</p>`;
  els.charts.appendChild(card);

  compareCard = {
    card,
    title: card.querySelector(".chart-title"),
    legend: card.querySelector(".legend"),
    box: card.querySelector(".chart-box"),
    empty: card.querySelector(".empty"),
  };

  return compareCard;
}

function renderCompare() {
  const card = ensureCompareCard();
  const { series, keys, xIsDate, isDay } = compareSeries();

  card.title.textContent =
    compare.mode === "day" ? "Сравнение по дням периода" : "Сравнение по датам";

  paintChart({
    box: card.box,
    legendEl: card.legend,
    emptyEl: card.empty,
    series,
    keys,
    xIsDate,
    isDay,
    type: charts[0]?.type ?? "line",
  });
}

function syncCompareUi() {
  const canCompare = charts.length > 1;
  els.compareBlock.classList.toggle("hidden", !canCompare);

  if (!canCompare) compare.active = false;

  els.compareButton.textContent = compare.active ? "Раздельно" : "Сравнить";
  els.compareButton.classList.toggle("primary", !compare.active);
  els.compareButton.classList.toggle("secondary", compare.active);
}

function plural(count, one, few, many) {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}
function openCharts(dataset) {
  app.dataset = dataset;
  app.merged = buildMergedSheet(dataset);

  const sheetsCount = dataset.sheets.length;
  const rowsCount = dataset.rows;
  const metaText = `${sheetsCount} ${plural(sheetsCount, "лист", "листа", "листов")} · ${rowsCount} ${plural(rowsCount, "строка", "строки", "строк")}`;
  els.fileLabel.textContent = dataset.filename;
  els.fileMeta.textContent = metaText;
  const dashLabel = document.getElementById("dash-file-label");
  const dashMeta = document.getElementById("dash-file-meta");
  if (dashLabel) dashLabel.textContent = dataset.filename;
  if (dashMeta) dashMeta.textContent = metaText;

  els.uploadView.classList.add("hidden");
  resetCharts(1);
  showDash();
}

const compareModePicker = new Picker(document.getElementById("compare-mode-picker"), {
  onChange: (value) => {
    compare.mode = value;
    if (compare.active) renderAll();
  },
});

compareModePicker.setOptions(
  [
    { value: "dates", label: "По датам" },
    { value: "day", label: "По дню периода" },
  ],
  compare.mode,
);

/* ---------- добавление данных ---------- */

const addFilePicker = new Picker(document.getElementById("add-file-picker"), {
  onChange: (value) => loadAddFile(value),
});

const addSheetPicker = new Picker(document.getElementById("add-sheet-picker"), {
  onChange: () => renderAddColumns(),
});

const addState = { dataset: null, file: null, customStructure: false };

function setAddStatus(text, kind) {
  els.addStatusEl.textContent = text;
  els.addStatusEl.className = "status" + (kind ? " " + kind : "");
}

function openAddModal() {
  els.addModal.classList.remove("hidden");
  els.addSave.disabled = false;
  els.addSheetName.value = "";
  addState.customStructure = false;
  setAddStatus("");
  refreshAddFiles();
}

function closeAddModal() {
  els.addModal.classList.add("hidden");
}

async function refreshAddFiles(preferred) {
  try {
    const files = await fetchFiles();
    if (!files.length) {
      addFilePicker.setOptions([], null);
      addSheetPicker.setOptions([], null);
      els.addColumns.innerHTML = "";
      els.addFileHint.textContent = "Нет загруженных файлов — загрузите .xlsx";
      return;
    }

    els.addFileHint.textContent = "";
    const names = files.map((file) => file.name);
    const current = preferred || app.dataset?.filename || names[0];
    addFilePicker.setOptions(
      names.map((name) => ({ value: name, label: name })),
      current,
    );
    await loadAddFile(addFilePicker.value);
  } catch (error) {
    setAddStatus(error.message || "Не удалось получить список файлов", "error");
  }
}

async function loadAddFile(name) {
  if (!name) return;

  setAddStatus("Читаем файл…");
  try {
    const dataset = await fetchDataset(name);
    addState.dataset = { ...dataset, sheets: dataset.source_sheets ?? dataset.sheets };
    addState.file = name;

    const options = addState.dataset.sheets.map((sheet, index) => ({
      value: String(index),
      label: sheet.name,
    }));
    options.push({ value: "new", label: "Новый лист" });

    addSheetPicker.setOptions(options, options[0]?.value ?? "new");
    renderAddColumns();
    setAddStatus("");
  } catch (error) {
    setAddStatus(error.message || "Не удалось прочитать файл", "error");
  }
}

function smallButton(text, onClick, extraClass) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = "button secondary small" + (extraClass ? " " + extraClass : "");
  node.textContent = text;
  node.addEventListener("click", onClick);
  return node;
}

function insertAddRow(row) {
  const actions = els.addColumns.querySelector(".add-actions");
  els.addColumns.insertBefore(row, actions || null);
}

/* ---------- маски и проверки полей «Добавить данные» ---------- */

const WEEKDAY_LABELS = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

function columnKind(name) {
  const value = String(name || "").toLowerCase();
  if (value.startsWith("дата")) return "date";
  if (value.includes("день недели")) return "weekday";
  if (value.startsWith("время")) return "time";
  if (value.includes("%") || value.includes("заполняемост")) return "percent";
  if (/(кол-во|количество|сумма|гонорар|прибыль|расходы|сбор|реализовано|рао)/.test(value)) return "number";
  return "text";
}

function maskDate(value) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  let out = digits.slice(0, 2);
  if (digits.length > 2) out += "." + digits.slice(2, 4);
  if (digits.length > 4) out += "." + digits.slice(4, 8);
  return out;
}

function parseDateText(value) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  const ok =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return ok ? date : null;
}

function maskTime(value) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function isValidTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return false;
  return Number(match[1]) < 24 && Number(match[2]) < 60;
}

function parseNumber(value) {
  const text = String(value || "")
    .replace(/\s|\u00a0/g, "")
    .replace(",", ".");
  if (!text || !/^-?\d+(\.\d+)?$/.test(text)) return NaN;
  return Number(text);
}

function normalizeWeekday(value) {
  const text = String(value || "").replace(/[^а-яё]/gi, "").slice(0, 2).toLowerCase();
  if (!text) return "";
  return text[0].toUpperCase() + text.slice(1);
}

function weekdayFromDate(date) {
  return date ? WEEKDAY_LABELS[date.getDay()] : "";
}

function fieldHint(kind) {
  switch (kind) {
    case "date":
      return { placeholder: "ДД.ММ.ГГГГ", max: 10, mode: "numeric" };
    case "time":
      return { placeholder: "ЧЧ:ММ", max: 5, mode: "numeric" };
    case "weekday":
      return { placeholder: "Пн", max: 2, mode: "text" };
    case "percent":
      return { placeholder: "0–100", max: 12, mode: "decimal" };
    case "number":
      return { placeholder: "0", max: 15, mode: "decimal" };
    default:
      return { placeholder: "—", max: 120, mode: "text" };
  }
}

function refreshFieldHints(input) {
  const kind = input.dataset.kind || "text";
  const hint = fieldHint(kind);
  input.placeholder = hint.placeholder;
  input.maxLength = hint.max;
  input.inputMode = hint.mode;
}

function setFieldError(input, message) {
  input.classList.toggle("is-invalid", Boolean(message));
  input.setCustomValidity(message || "");
  input.title = message || "";
}

function validateField(input) {
  const kind = input.dataset.kind || "text";
  const value = input.value.trim();

  if (!value) {
    setFieldError(input, "");
    return true;
  }

  if (kind === "date" && !parseDateText(value)) {
    setFieldError(input, "Дата в формате ДД.ММ.ГГГГ, например 30.09.2025");
    return false;
  }
  if (kind === "time" && !isValidTime(value)) {
    setFieldError(input, "Время в формате ЧЧ:ММ, например 19:00");
    return false;
  }
  if (kind === "weekday" && !WEEKDAY_LABELS.includes(value)) {
    setFieldError(input, "День недели: Пн, Вт, Ср, Чт, Пт, Сб или Вс");
    return false;
  }
  if (kind === "percent") {
    const number = parseNumber(value);
    if (!Number.isFinite(number) || number < 0 || number > 100) {
      setFieldError(input, "Процент — число от 0 до 100");
      return false;
    }
  }
  if (kind === "number") {
    const number = parseNumber(value);
    if (!Number.isFinite(number) || number < 0) {
      setFieldError(input, "Только число, не меньше нуля");
      return false;
    }
  }
  if (kind === "text" && value.length < 2) {
    setFieldError(input, "Слишком короткое значение");
    return false;
  }

  setFieldError(input, "");
  return true;
}

function autofillWeekday(dateInput) {
  const date = parseDateText(dateInput.value.trim());
  if (!date) return;
  const weekdayInput = els.addColumns.querySelector('input[data-kind="weekday"]');
  if (!weekdayInput || weekdayInput.disabled) return;
  if (weekdayInput.value.trim()) return;
  weekdayInput.value = weekdayFromDate(date);
}

function decorateField(input, kind) {
  input.dataset.kind = kind;
  refreshFieldHints(input);

  input.addEventListener("input", () => {
    const current = input.dataset.kind || "text";
    if (current === "date") input.value = maskDate(input.value);
    if (current === "time") input.value = maskTime(input.value);
    if (current === "weekday") input.value = normalizeWeekday(input.value);
    if (current === "number" || current === "percent") {
      input.value = input.value.replace(/[^\d\s,.]/g, "");
    }
    validateField(input);
    if (current === "date") autofillWeekday(input);
  });

  input.addEventListener("blur", () => {
    const current = input.dataset.kind || "text";
    if (current === "number" || current === "percent") {
      const number = parseNumber(input.value);
      if (Number.isFinite(number)) input.value = String(number).replace(".", ",");
    }
    validateField(input);
  });
}

function validateAddForm() {
  const inputs = [...els.addColumns.querySelectorAll(".add-row:not(.is-removed) input")].filter(
    (input) => !input.classList.contains("add-new-name") && !input.disabled,
  );
  const invalid = inputs.filter((input) => !validateField(input));
  if (!invalid.length) return true;

  const row = invalid[0].closest(".add-row");
  const title = row?.dataset.column || row?.querySelector(".add-new-name")?.value?.trim() || "поле";
  setAddStatus(`Проверьте «${title}»: ${invalid[0].title}`, "error");
  invalid[0].focus();
  invalid[0].scrollIntoView({ block: "center" });
  return false;
}

function columnRow(name) {
  const row = document.createElement("div");
  row.className = "add-row";
  row.dataset.column = name;

  const title = document.createElement("div");
  title.className = "add-col-title";

  const label = document.createElement("span");
  label.className = "add-col-name";
  label.textContent = name;

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "add-col-remove";
  remove.title = "Удалить столбец из файла";
  remove.textContent = "×";
  remove.addEventListener("click", () => toggleColumnRemove(row));

  title.append(label, remove);

  const input = document.createElement("input");
  input.type = "text";
  decorateField(input, columnKind(name));

  row.append(title, input);
  return row;
}

function toggleColumnRemove(row) {
  const removed = row.classList.toggle("is-removed");
  const button = row.querySelector(".add-col-remove");
  const input = row.querySelector("input");

  if (removed) {
    row.dataset.saved = input.value;
    input.value = "";
    input.disabled = true;
    button.textContent = "↺";
    button.title = "Оставить столбец";
  } else {
    input.value = row.dataset.saved || "";
    input.disabled = false;
    button.textContent = "×";
    button.title = "Удалить столбец из файла";
  }
}

function newColumnRow() {
  const row = document.createElement("div");
  row.className = "add-row add-row--new";

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "add-new-name";
  nameInput.placeholder = "Название нового столбца";

  const valueInput = document.createElement("input");
  valueInput.type = "text";
  valueInput.className = "add-new-value";
  valueInput.placeholder = "Значение";
  decorateField(valueInput, "text");

  nameInput.addEventListener("input", () => {
    valueInput.dataset.kind = columnKind(nameInput.value);
    refreshFieldHints(valueInput);
    validateField(valueInput);
  });

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "add-col-remove";
  remove.title = "Убрать";
  remove.textContent = "×";
  remove.addEventListener("click", () => row.remove());

  row.append(nameInput, valueInput, remove);
  insertAddRow(row);
  nameInput.focus();
  return row;
}

function isManualStructure() {
  return addSheetPicker.value === "new" && addState.customStructure;
}

function addColumnPair(name = "", value = "") {
  const row = document.createElement("div");
  row.className = "add-row";

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "add-new-name";
  nameInput.placeholder = "Название столбца";
  nameInput.value = name;

  const valueInput = document.createElement("input");
  valueInput.type = "text";
  valueInput.className = "add-new-value";
  valueInput.placeholder = "Значение";
  valueInput.value = value;
  decorateField(valueInput, columnKind(name));

  nameInput.addEventListener("input", () => {
    valueInput.dataset.kind = columnKind(nameInput.value);
    refreshFieldHints(valueInput);
    validateField(valueInput);
  });

  row.append(nameInput, valueInput);
  insertAddRow(row);
  return row;
}

function renderAddColumns() {
  const isNew = addSheetPicker.value === "new";
  const manual = isManualStructure();

  els.addSheetNameField.classList.toggle("hidden", !isNew);
  els.addColumnsTitle.textContent = manual ? "Столбцы нового листа" : "Значения по столбцам";
  els.addColumns.innerHTML = "";

  const actions = document.createElement("div");
  actions.className = "add-actions";
  els.addColumns.appendChild(actions);

  if (manual) {
    addColumnPair();
    addColumnPair();

    actions.appendChild(smallButton("+ столбец", () => addColumnPair()));
    actions.appendChild(
      smallButton(
        "Обычные столбцы",
        () => {
          addState.customStructure = false;
          renderAddColumns();
        },
        "link",
      ),
    );
    return;
  }

  const columns = (
    isNew
      ? addState.dataset
        ? buildMergedSheet(addState.dataset).columns
        : []
      : addState.dataset?.sheets[Number(addSheetPicker.value)]?.columns ?? []
  ).filter((column) => !column.hidden);

  for (const column of columns) {
    insertAddRow(columnRow(column.name));
  }

  if (isNew) {
    actions.appendChild(
      smallButton("Новая структура таблицы", () => {
        addState.customStructure = true;
        renderAddColumns();
      }),
    );
  } else {
    actions.appendChild(smallButton("+ столбец", () => newColumnRow()));
  }
}

function collectAddColumns() {
  const columns = [];
  const addColumns = [];
  const removeColumns = [];

  if (isManualStructure()) {
    for (const row of els.addColumns.querySelectorAll(".add-row")) {
      const name = row.querySelector(".add-new-name").value.trim();
      const value = row.querySelector(".add-new-value").value;
      if (name) columns.push({ name, value });
    }
    return { columns, addColumns, removeColumns };
  }

  for (const row of els.addColumns.querySelectorAll(".add-row")) {
    if (row.classList.contains("add-row--new")) {
      const name = row.querySelector(".add-new-name").value.trim();
      const value = row.querySelector(".add-new-value").value;
      if (name) addColumns.push({ name, value });
      continue;
    }

    const name = row.dataset.column;
    if (!name) continue;

    if (row.classList.contains("is-removed")) {
      removeColumns.push(name);
      continue;
    }

    const input = row.querySelector("input");
    if (!input || !input.value.trim()) continue;
    columns.push({ name, value: input.value });
  }

  return { columns, addColumns, removeColumns };
}

async function saveAddRow() {
  if (!addState.file) {
    setAddStatus("Выберите файл", "error");
    return;
  }

  const isNew = addSheetPicker.value === "new";
  const sheet = isNew
    ? els.addSheetName.value.trim()
    : addState.dataset?.sheets[Number(addSheetPicker.value)]?.name || "";

  if (!sheet) {
    setAddStatus(isNew ? "Укажите название листа" : "Выберите лист", "error");
    return;
  }

  if (!validateAddForm()) return;

  const { columns, addColumns, removeColumns } = collectAddColumns();
  if (!columns.length && !addColumns.length && !removeColumns.length) {
    setAddStatus("Заполните хотя бы одно поле", "error");
    return;
  }

  els.addSave.disabled = true;
  setAddStatus("Сохраняем…");

  try {
    const response = await fetch("/api/rows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        file: addState.file,
        sheet,
        new: isNew,
        columns,
        add_columns: addColumns,
        remove_columns: removeColumns,
      }),
    });

    if (!response.ok) {
      let detail = "Не удалось сохранить";
      try {
        const data = await response.json();
        if (data.detail) detail = data.detail;
      } catch (_) {}
      throw new Error(detail);
    }

    const result = await response.json();
    closeAddModal();
    await afterSave(result.file, result.sheet);
  } catch (error) {
    setAddStatus(error.message || "Ошибка сохранения", "error");
    els.addSave.disabled = false;
  }
}

async function afterSave(file, sheet) {
  const dataset = await fetchDataset(file);
  openCharts(dataset);

  const index = dataset.sheets.findIndex((item) => item.name === sheet);
  if (index >= 0) {
    for (const chart of charts) {
      chart.sheet = String(index);
      reloadChartOptions(chart);
      syncChartBounds(chart, true);
    }
    // После создания дополнительного листа сразу показываем его данные,
    // а не оставляем пользователя на дашборде исходного отчёта.
    showCharts();
    renderAll();
  }

  await loadFiles();
}

/* ---------- события ---------- */

els.addButton.addEventListener("click", openAddModal);
els.addClose.addEventListener("click", closeAddModal);
els.addCancel.addEventListener("click", closeAddModal);
els.addSave.addEventListener("click", saveAddRow);

els.addModal.addEventListener("click", (event) => {
  if (event.target === els.addModal) closeAddModal();
});

els.addFileButton.addEventListener("click", () => els.addFileInput.click());

els.addFileInput.addEventListener("change", async () => {
  const file = els.addFileInput.files[0];
  if (!file) return;

  els.addFileHint.textContent = "Загружаем…";

  try {
    const body = new FormData();
    body.append("file", file);

    const response = await fetch("/upload", { method: "POST", body });
    if (!response.ok) throw new Error("Не удалось загрузить файл");

    const result = await response.json();
    els.addFileInput.value = "";
    els.addFileHint.textContent = "";
    await refreshAddFiles(result.file);
    await loadFiles();
  } catch (error) {
    els.addFileHint.textContent = error.message || "Ошибка загрузки";
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !els.addModal.classList.contains("hidden")) closeAddModal();
});

els.addChartButton.addEventListener("click", () => {
  addChart();
});

els.compareButton.addEventListener("click", () => {
  if (charts.length < 2) return;
  compare.active = !compare.active;
  syncCompareUi();
  renderAll();
});

function goToUpload() {
  showUpload();
  loadFiles();
}

els.newFile.addEventListener("click", goToUpload);
document.getElementById("dash-new-file")?.addEventListener("click", goToUpload);
document.getElementById("dash-add-data")?.addEventListener("click", () => openAddModal());

let frame = 0;
const observer = new ResizeObserver(() => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!els.chartsView.classList.contains("hidden")) renderAll();
  });
});
observer.observe(els.charts);

/* ---------- тема ---------- */

const THEME_KEY = "theme";
const SUN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>`;
const MOON_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.6 6.6 0 0 0 10.7 10.7Z"></path></svg>`;

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function storedTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch (error) {
    return null;
  }
}

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function syncThemeButtons() {
  const dark = currentTheme() === "dark";
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.innerHTML = dark ? SUN_ICON : MOON_ICON;
    button.setAttribute("aria-pressed", String(dark));
    button.title = dark ? "Включить светлую тему" : "Включить тёмную тему";
  });
}

function applyTheme(theme, persist) {
  if (theme === "dark") {
    document.documentElement.dataset.theme = "dark";
  } else {
    delete document.documentElement.dataset.theme;
  }

  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
      /* приватный режим — выбор просто не запомнится */
    }
  }

  syncThemeButtons();

  if (typeof window.__onThemeChange === "function") window.__onThemeChange();
}

document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    applyTheme(currentTheme() === "dark" ? "light" : "dark", true);
  });
});

systemDark.addEventListener("change", (event) => {
  if (!storedTheme()) applyTheme(event.matches ? "dark" : "light", false);
});

syncThemeButtons();

/* ---------- занавес между экранами ---------- */

const CURTAIN_CLOSE_MS = 920;
const CURTAIN_OPEN_MS = 1380;

const curtainEl = document.getElementById("curtain");

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function curtainClose() {
  if (!curtainEl || reducedMotion()) return Promise.resolve();

  curtainEl.classList.remove("is-parting");
  curtainEl.classList.add("is-active");
  void curtainEl.offsetWidth;
  curtainEl.classList.add("is-shut");

  return new Promise((resolve) => window.setTimeout(resolve, CURTAIN_CLOSE_MS));
}

function curtainOpen() {
  if (!curtainEl || reducedMotion()) return;

  curtainEl.classList.remove("is-shut");
  curtainEl.classList.add("is-parting");
  window.setTimeout(
    () => curtainEl.classList.remove("is-parting", "is-active"),
    CURTAIN_OPEN_MS,
  );
}

/* ---------- случайный портрет ---------- */

const PORTRAIT_WEIGHT = 100;

const PORTRAITS = [
  { name: "Мария Аронова", src: "/static/assets/faces/aronova.jpg", pos: "50% 20%" },
  { name: "Ролан Быков", src: "/static/assets/faces/bykov.jpg", pos: "50% 25%" },
  { name: "Эммануил Виторган", src: "/static/assets/faces/vitorgan.jpg", pos: "50% 18%" },
  { name: "Наталья Гундарева", src: "/static/assets/faces/gundareva.jpg", pos: "50% 20%" },
  { name: "Алла Демидова", src: "/static/assets/faces/demidova.jpg", pos: "50% 12%" },
  { name: "Александр Збруев", src: "/static/assets/faces/zbruev.jpg", pos: "50% 18%" },
  { name: "Александр Калягин", src: "/static/assets/faces/kalyagin.jpg", pos: "50% 15%" },
  { name: "Евгений Князев", src: "/static/assets/faces/knyazev.jpg", pos: "50% 30%" },
  { name: "Василий Лановой", src: "/static/assets/faces/lanovoy.jpg", pos: "50% 15%" },
  { name: "Василий Ливанов", src: "/static/assets/faces/livanov.jpg", pos: "50% 15%" },
  { name: "Юрий Любимов", src: "/static/assets/faces/lyubimov.jpg", pos: "50% 30%" },
  { name: "Андрей Миронов", src: "/static/assets/faces/mironov.jpg", pos: "50% 18%" },
  { name: "Юрий Назаров", src: "/static/assets/faces/nazarov.jpg", pos: "50% 20%" },
  { name: "Евгений Симонов", src: "/static/assets/faces/simonov.jpg", pos: "50% 15%" },
  { name: "Евгения Симонова", src: "/static/assets/faces/simonova.jpg", pos: "50% 18%" },
  { name: "Олег Стриженов", src: "/static/assets/faces/strizhenov.jpg", pos: "50% 20%" },
  { name: "Михаил Ульянов", src: "/static/assets/faces/ulyanov.jpg", pos: "50% 15%" },
  { name: "Альберт Филозов", src: "/static/assets/faces/filozov.jpg", pos: "50% 25%" },
  { name: "Владимир Этуш", src: "/static/assets/faces/etush.jpg", pos: "50% 15%" },
  { name: "Юрий Яковлев", src: "/static/assets/faces/yakovlev.jpg", pos: "50% 25%" },
  { name: "Борис Щукин", src: "/static/assets/shchukin.jpg?v=2", pos: "50% 18%" },
];

function pickPortrait() {
  const total = PORTRAITS.reduce((sum, item) => sum + (item.weight ?? PORTRAIT_WEIGHT), 0);
  let ticket = Math.random() * total;
  for (const item of PORTRAITS) {
    ticket -= item.weight ?? PORTRAIT_WEIGHT;
    if (ticket <= 0) return item;
  }
  return PORTRAITS[PORTRAITS.length - 1];
}

function applyPortrait() {
  const img = document.getElementById("portrait-img");
  const caption = document.getElementById("portrait-caption");
  if (!img || !caption) return;

  const portrait = pickPortrait();
  img.src = portrait.src;
  img.style.objectPosition = portrait.pos;
  img.alt = portrait.name;
  caption.textContent = portrait.name;
}

/* ---------- старт ---------- */

async function boot() {
  applyPortrait();
  syncPickedFile();
  showUpload();
  await loadFiles();
}

/* ---------- дашборд ---------- */

const dashEls = {
  view: document.getElementById("view-dash"),
  label: document.getElementById("dash-file-label"),
  back: document.getElementById("dash-back"),
  kpi: document.getElementById("dash-kpi"),
  month: document.getElementById("dash-month"),
  plays: document.getElementById("dash-plays"),
  weekday: document.getElementById("dash-weekday"),
};

const dashState = { data: null, file: null, loading: false };

async function loadDashboard(file) {
  if (!file || dashState.loading) return;
  dashState.loading = true;
  dashState.file = file;
  dashEls.label.textContent = file;

  try {
    const response = await fetch(`/api/dashboard?file=${encodeURIComponent(file)}`);
    if (!response.ok) throw new Error("Не удалось загрузить дашборд");
    dashState.data = await response.json();
    renderDashboard();
  } catch (error) {
    dashEls.kpi.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  } finally {
    dashState.loading = false;
  }
}

function kpiCard(label, value, sub, extraClass = "") {
  return `<div class="kpi-card ticket${extraClass ? " " + extraClass : ""}">
    <div class="ticket-frame"></div>
    <div class="ticket-tear"></div>
    <div class="kpi-label">${escapeHtml(label)}</div>
    <div class="kpi-value">${escapeHtml(String(value ?? "—"))}</div>
    ${sub ? `<div class="kpi-sub">${escapeHtml(sub)}</div>` : ""}
  </div>`;
}

function renderDashboard() {
  const { kpi, plays, weekday, month, heatmap } = dashState.data || {};
  if (!kpi) return;

  const split = dashState.data?.plays_split;
  if (split) {
    repertoireBlock.fill(split.repertoire || []);
    repertoireBlock.load(repertoireBlock.picker.value);
    renderSingleList(split.single || []);
  }

  dashEls.kpi.innerHTML = [
    kpiCard(
      "Показов",
      kpi.shows,
      kpi.commercial_shows != null
        ? `${kpi.commercial_shows} коммерческих · ${kpi.special_shows} специальных · ${kpi.free_shows} бесплатных`
        : "коммерческих + специальных",
    ),
    kpiCard("Продано билетов", formatValue(kpi.tickets)),
    kpiCard("Выручка", formatValue(kpi.revenue), "₽"),
    kpiCard("Прибыль", formatValue(kpi.profit), "сборы - расходы", "kpi-profit"),
    kpiCard("Ср. заполняемость", kpi.avg_fill != null ? `${kpi.avg_fill}%` : "—"),
    kpiCard("Ср. цена билета", kpi.avg_ticket_price != null ? formatValue(kpi.avg_ticket_price) : "-", "₽ / билет"),
    ].join("");

  const plans = document.getElementById("dash-plans");
  plans.innerHTML = [
    planRow("План по сборам", kpi.revenue_plan_pct),
    planRow("План по билетам", kpi.tickets_plan_pct),
  ].join("");

  renderMonthChart(month || []);
  renderPlaysChart(plays || []);
  //renderScatterChart(plays || []);
  renderWeekdayChart(weekday || []);
}

const MONTH_METRICS = [
  { value: "revenue", label: "Выручка, ₽", allowCumulative: true, planField: "plan_revenue", planLabel: "План, ₽" },
  { value: "profit", label: "Прибыль, ₽", allowCumulative: true, planField: null },
  { value: "tickets", label: "Продано билетов", allowCumulative: true, planField: "plan_tickets", planLabel: "План, билетов" },
  { value: "avg_fill", label: "Средняя заполняемость, %", allowCumulative: false, planField: null },
  { value: "avg_ticket_price", label: "Средняя цена билета, ₽", allowCumulative: false, planField: null },
];

const MONTH_TYPES = [
  { value: "line", label: "Линия" },
  { value: "bar", label: "Столбцы" },
  { value: "area", label: "Область" },
];

const monthState = { metric: "revenue", type: "line", cumulative: false, comparePlan: false };

const monthMetricPicker = new Picker(document.getElementById("month-metric"), {
  onChange: (v) => { monthState.metric = v; renderMonthChart(dashState.data?.month || []); },
});
const monthTypePicker = new Picker(document.getElementById("month-type"), {
  onChange: (v) => { monthState.type = v; renderMonthChart(dashState.data?.month || []); },
});

monthMetricPicker.setOptions(MONTH_METRICS, monthState.metric);
monthTypePicker.setOptions(MONTH_TYPES, monthState.type);

document.getElementById("month-cumulative").addEventListener("change", (e) => {
  monthState.cumulative = e.target.checked;
  renderMonthChart(dashState.data?.month || []);
});
document.getElementById("month-plan").addEventListener("change", (e) => {
  monthState.comparePlan = e.target.checked;
  renderMonthChart(dashState.data?.month || []);
});

function updateMonthControls(metricCfg) {
  const cumWrap = document.getElementById("month-cumulative").closest(".field");
  const planWrap = document.getElementById("month-plan").closest(".field");
  const cumCb = document.getElementById("month-cumulative");
  const planCb = document.getElementById("month-plan");

  const cumAllowed = Boolean(metricCfg?.allowCumulative);
  cumWrap.classList.toggle("is-disabled", !cumAllowed);
  cumCb.disabled = !cumAllowed;
  if (!cumAllowed) { cumCb.checked = false; monthState.cumulative = false; }

  const planAllowed = Boolean(metricCfg?.planField);
  planWrap.classList.toggle("is-disabled", !planAllowed);
  planCb.disabled = !planAllowed;
  if (!planAllowed) { planCb.checked = false; monthState.comparePlan = false; }
}

function renderMonthChart(rows) {
  const box = dashEls.month;
  box.innerHTML = "";

  const metricCfg = MONTH_METRICS.find((m) => m.value === monthState.metric) || MONTH_METRICS[0];
  updateMonthControls(metricCfg);

  if (!rows.length) { box.innerHTML = `<p class="empty">Нет данных</p>`; return; }

  // серия основной метрики
  let series = [];
  let acc = 0;
  const mainPoints = rows.map((r) => {
    const v = r[monthState.metric] ?? 0;
    if (monthState.cumulative) acc += v;
    return { month: r.month, value: monthState.cumulative ? acc : v };
  });
  series.push({ name: metricCfg.label, color: COLORS[0], points: mainPoints });

  // План и факт всегда показываем в одних единицах. При накопительном
  // итоге накапливаем обе серии, иначе линии нельзя корректно сравнивать.
  if (monthState.comparePlan && metricCfg.planField) {
    let planAcc = 0;
    series.push({
      name: metricCfg.planLabel || "План",
      color: COLORS[1],
      points: rows.map((r) => {
        const value = r[metricCfg.planField] ?? 0;
        if (monthState.cumulative) planAcc += value;
        return { month: r.month, value: monthState.cumulative ? planAcc : value };
      }),
      dashed: true,
    });
  }

  // Общая ось Y: учитывает план, факт и отрицательную прибыль.
  const { bottom, top, step } = chartYDomain(series);

  const width = Math.max(box.clientWidth, 360);
  const height = 320;
  const pad = { top: 36, right: 30, bottom: 60, left: 90 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const xAt = (i) => pad.left + (pw / Math.max(rows.length, 1)) * (i + 0.5);
  const yAt = (v) => pad.top + ((top - v) / (top - bottom)) * ph;
  const baseline = yAt(0);

  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img" });

  // сетка и деления
  for (let v = bottom; v <= top + step * 0.001; v += step) {
    const y = yAt(v);
    svg.appendChild(createSvg("line", { x1: pad.left, x2: pad.left + pw, y1: y, y2: y, stroke: "var(--grid)" }));
    svg.appendChild(svgText(pad.left - 10, y + 4, formatValue(v), { "text-anchor": "end", fill: "var(--muted)", "font-size": 11 }));
  }
  svg.appendChild(createSvg("line", { x1: pad.left, x2: pad.left + pw, y1: baseline, y2: baseline, stroke: "var(--axis)" }));

  // ось X — месяцы
  rows.forEach((r, i) => {
    svg.appendChild(svgText(xAt(i), height - 30, r.month, { "text-anchor": "middle", fill: "var(--muted)", "font-size": 11 }));
  });
  svg.appendChild(svgText(pad.left + pw / 2, height - 8, "Месяц", { "text-anchor": "middle", fill: "var(--muted)", "font-size": 11 }));
  const yLbl = svgText(20, pad.top + ph / 2, metricCfg.label, { "text-anchor": "middle", fill: "var(--muted)", "font-size": 11 });
  yLbl.setAttribute("transform", `rotate(-90 20 ${pad.top + ph / 2})`);
  svg.appendChild(yLbl);

  // отрисовка серий
  series.forEach((s) => {
    const pts = s.points.map((p, i) => ({ x: xAt(i), y: yAt(p.value), value: p.value, label: p.month }));

    if (monthState.type === "bar" && !s.dashed) {
      const bw = Math.max(6, (pw / rows.length) * 0.55);
      pts.forEach((pt) => {
        const rect = createSvg("rect", {
          x: pt.x - bw / 2,
          y: Math.min(pt.y, baseline),
          width: bw,
          height: Math.abs(baseline - pt.y),
          fill: s.color,
          opacity: 0.85,
          rx: 2,
        });
        const t = document.createElementNS(SVG_NS, "title");
        t.textContent = `${pt.label}: ${formatValue(pt.value)}`;
        rect.appendChild(t);
        svg.appendChild(rect);
      });
      return;
    }

    if (monthState.type === "area" && !s.dashed && series.length === 1) {
      const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
      svg.appendChild(createSvg("path", { d: `${d} L ${pts[pts.length - 1].x} ${baseline} L ${pts[0].x} ${baseline} Z`, fill: s.color, opacity: 0.15 }));
    }

    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
    svg.appendChild(createSvg("path", {
      d, fill: "none", stroke: s.color, "stroke-width": 2,
      ...(s.dashed ? { "stroke-dasharray": "6 4" } : {}),
    }));
    pts.forEach((p) => {
      const c = createSvg("circle", { cx: p.x, cy: p.y, r: 3, fill: s.color });
      const t = document.createElementNS(SVG_NS, "title");
      t.textContent = `${p.label}: ${formatValue(p.value)}`;
      c.appendChild(t);
      svg.appendChild(c);
    });
  });

  box.appendChild(svg);
}

function renderPlaysChart(rows) {
  const box = dashEls.plays;
  box.innerHTML = "";
  const top = [...rows].sort((a, b) => b.tickets - a.tickets).slice(0, 12);
  if (!top.length) { box.innerHTML = `<p class="empty">Нет данных</p>`; return; }

  const width = Math.max(box.clientWidth, 360);
  const rowH = 22;
  const height = top.length * rowH + 40;
  const pad = { top: 10, right: 70, bottom: 40, left: 220 };
  const pw = width - pad.left - pad.right;
  const max = Math.max(...top.map((r) => r.tickets), 1);
  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img" });
  top.forEach((r, i) => {
    const y = pad.top + i * rowH;
    const w = (r.tickets / max) * pw;
    svg.appendChild(createSvg("rect", { x: pad.left, y: y + 2, width: Math.max(w, 1), height: rowH - 6, fill: COLORS[i % COLORS.length], rx: 2 }));
    svg.appendChild(svgText(pad.left - 8, y + rowH - 6, r.name.slice(0, 32), { "text-anchor": "end", fill: "var(--text)", "font-size": 11 }));
    svg.appendChild(svgText(pad.left + w + 6, y + rowH - 6, formatValue(r.tickets), { fill: "var(--muted)", "font-size": 11 }));
  });

  svg.appendChild(svgText(pad.left + pw / 2, height - 4, "Зрителей, чел.", {
    "text-anchor": "middle", fill: "var(--muted)", "font-size": 11,
  }));
  box.appendChild(svg);
}

function renderScatterChart(rows) {
  const box = dashEls.scatter;
  box.innerHTML = "";
  const pts = rows.filter((r) => r.avg_fill != null && r.revenue_per_show != null);
  if (!pts.length) { box.innerHTML = `<p class="empty">Нет данных</p>`; return; }

  const wrap = document.createElement("div");
  wrap.className = "scatter-wrap";
  box.appendChild(wrap);

  const width = Math.max(box.clientWidth, 520);
  const height = 400;
  const pad = { top: 30, right: 30, bottom: 56, left: 90 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const maxX = Math.max(...pts.map((r) => r.revenue_per_show), 1);
  const maxY = Math.max(...pts.map((r) => r.avg_fill), 100);

  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };
  const midX = median(pts.map((r) => r.revenue_per_show));
  const midY = median(pts.map((r) => r.avg_fill));

  const sx = (v) => pad.left + (v / maxX) * pw;
  const sy = (v) => pad.top + ph - (v / maxY) * ph;

  // разбиваем точки на 4 квадранта
  const zones = {
    stars: pts.filter((r) => r.revenue_per_show >= midX && r.avg_fill >= midY),
    cheap: pts.filter((r) => r.revenue_per_show < midX && r.avg_fill >= midY),
    empty: pts.filter((r) => r.revenue_per_show >= midX && r.avg_fill < midY),
    drop:  pts.filter((r) => r.revenue_per_show < midX && r.avg_fill < midY),
  };

  const zoneStat = (list) => {
    if (!list.length) return { count: 0, avgRev: 0 };
    return {
      count: list.length,
      avgRev: list.reduce((s, r) => s + r.revenue_per_show, 0) / list.length,
    };
  };

  const stats = {
    stars: zoneStat(zones.stars),
    cheap: zoneStat(zones.cheap),
    empty: zoneStat(zones.empty),
    drop:  zoneStat(zones.drop),
  };

  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img" });

  // подписи квадрантов — крупные, с количеством и средней выручкой
  const zoneLabel = (x, y, title, stat, color, anchor = "start") => {
    svg.appendChild(svgText(x, y, title, {
      fill: color, "font-size": 13, "font-weight": 800, "text-anchor": anchor, opacity: 0.9,
    }));
    svg.appendChild(svgText(x, y + 16, `${stat.count} постановок · ср. ${formatValue(stat.avgRev)} ₽`, {
      fill: color, "font-size": 11, "text-anchor": anchor, opacity: 0.7,
    }));
  };

  zoneLabel(pad.left + pw - 12, pad.top + 20, "ЗВЁЗДЫ", stats.stars, COLORS[2], "end");
  zoneLabel(pad.left + 12, pad.top + 20, "АНШЛАГ, НО ДЁШЕВО", stats.cheap, COLORS[5], "start");
  zoneLabel(pad.left + pw - 12, pad.top + ph - 28, "ДОРОГО, НО ПУСТО", stats.empty, COLORS[1], "end");
  zoneLabel(pad.left + 12, pad.top + ph - 28, "КАНДИДАТЫ НА СНЯТИЕ", stats.drop, COLORS[4], "start");

  // оси
  svg.appendChild(createSvg("line", { x1: pad.left, x2: pad.left + pw, y1: pad.top + ph, y2: pad.top + ph, stroke: "var(--grid)" }));
  svg.appendChild(createSvg("line", { x1: pad.left, x2: pad.left, y1: pad.top, y2: pad.top + ph, stroke: "var(--grid)" }));

  // медианы
  svg.appendChild(createSvg("line", { x1: sx(midX), x2: sx(midX), y1: pad.top, y2: pad.top + ph, stroke: "var(--axis)", "stroke-dasharray": "4 4" }));
  svg.appendChild(createSvg("line", { x1: pad.left, x2: pad.left + pw, y1: sy(midY), y2: sy(midY), stroke: "var(--axis)", "stroke-dasharray": "4 4" }));

  // подписи осей
  svg.appendChild(svgText(pad.left + pw / 2, height - 14, "Средняя выручка с показа, ₽", { "text-anchor": "middle", fill: "var(--muted)", "font-size": 12 }));
  const yLabel = svgText(20, pad.top + ph / 2, "Средняя заполняемость, %", { "text-anchor": "middle", fill: "var(--muted)", "font-size": 12 });
  yLabel.setAttribute("transform", `rotate(-90 20 ${pad.top + ph / 2})`);
  svg.appendChild(yLabel);

  // деления
  for (let i = 0; i <= 4; i += 1) {
    const vx = (maxX / 4) * i;
    svg.appendChild(svgText(sx(vx), pad.top + ph + 18, formatValue(vx), { "text-anchor": "middle", fill: "var(--muted)", "font-size": 10 }));
    const vy = (maxY / 4) * i;
    svg.appendChild(svgText(pad.left - 8, sy(vy) + 3, Math.round(vy) + "%", { "text-anchor": "end", fill: "var(--muted)", "font-size": 10 }));
  }

  // точки — без подписей, только цвет по квадранту
  const colorOf = (r) => {
    if (r.revenue_per_show >= midX && r.avg_fill >= midY) return COLORS[2];
    if (r.revenue_per_show < midX && r.avg_fill >= midY) return COLORS[5];
    if (r.revenue_per_show >= midX && r.avg_fill < midY) return COLORS[1];
    return COLORS[4];
  };

  pts.forEach((r) => {
    const cx = sx(r.revenue_per_show);
    const cy = sy(r.avg_fill);
    const c = createSvg("circle", {
      cx, cy, r: 6, fill: colorOf(r), opacity: 0.75, stroke: "var(--card)", "stroke-width": 1,
    });
    const t = document.createElementNS(SVG_NS, "title");
    t.textContent = `${r.name}: ${formatValue(r.revenue_per_show)} ₽/показ, ${r.avg_fill}%, ${r.shows} показов`;
    c.appendChild(t);
    svg.appendChild(c);
  });

  wrap.appendChild(svg);

  // таблица «топ-10» под графиком — чтобы заказчик мог увидеть названия
  const top = [...pts].sort((a, b) => b.revenue_per_show - a.revenue_per_show).slice(0, 10);
  const table = document.createElement("div");
  table.className = "scatter-legend";
  table.innerHTML = `
    <div class="scatter-legend-title">Топ-10 по выручке с показа</div>
    <table>
      <thead>
        <tr><th>Постановка</th><th>₽ / показ</th><th>Заполняемость</th><th>Показов</th></tr>
      </thead>
      <tbody>
        ${top.map((r) => `
          <tr>
            <td>${escapeHtml(r.name)}</td>
            <td>${formatValue(r.revenue_per_show)}</td>
            <td>${r.avg_fill}%</td>
            <td>${r.shows}</td>
          </tr>`).join("")}
      </tbody>
    </table>`;
  wrap.appendChild(table);
}

function renderWeekdayChart(rows) {
  const box = dashEls.weekday;
  box.innerHTML = "";
  if (!rows.length) { box.innerHTML = `<p class="empty">Нет данных</p>`; return; }

  const width = Math.max(box.clientWidth, 360);
  const height = 230;
  const pad = { top: 14, right: 20, bottom: 56, left: 70 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;
  const max = Math.max(...rows.map((r) => r.avg_fill || 0), 1);
  const bw = Math.max(10, (pw / rows.length) * 0.6);

  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img" });
  rows.forEach((r, i) => {
    const x = pad.left + (pw / rows.length) * (i + 0.5);
    const h = ((r.avg_fill || 0) / max) * ph;
    svg.appendChild(createSvg("rect", { x: x - bw / 2, y: pad.top + ph - h, width: bw, height: Math.max(h, 0), fill: COLORS[i % COLORS.length], rx: 3 }));
    svg.appendChild(svgText(x, height - 30, r.weekday, { "text-anchor": "middle", fill: "var(--muted)", "font-size": 11 }));
  });
  svg.appendChild(svgText(pad.left + pw / 2, height - 8, "День недели", {
    "text-anchor": "middle", fill: "var(--muted)", "font-size": 11,
  }));
  const weekdayYLabel = svgText(16, pad.top + ph / 2, "Заполняемость, %", {
    "text-anchor": "middle", fill: "var(--muted)", "font-size": 11,
  });
  weekdayYLabel.setAttribute("transform", `rotate(-90 16 ${pad.top + ph / 2})`);

  svg.appendChild(weekdayYLabel);
  box.appendChild(svg);
}

function renderHeatmap(rows) {
  const box = dashEls.heatmap;
  box.innerHTML = "";
  if (!rows.length) { box.innerHTML = `<p class="empty">Нет данных</p>`; return; }

  const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const slots = [...new Set(rows.map((r) => r.slot))].sort();
  const index = new Map(rows.map((r) => [`${r.weekday}-${r.slot}`, r.avg_fill]));
  const max = Math.max(...rows.map((r) => r.avg_fill || 0), 1);

  const cell = 34;
  const width = slots.length * cell + 60;
  const height = days.length * cell + 30;

  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height });
  days.forEach((d, i) => {
    svg.appendChild(svgText(40, 20 + i * cell + cell / 2, d, { "text-anchor": "middle", fill: "var(--muted)", "font-size": 11 }));
    slots.forEach((s, j) => {
      const v = index.get(`${d}-${s}`);
      const intensity = v != null ? v / max : 0;
      const fill = v != null ? "var(--accent)" : "var(--heat-empty)";
      const fillOpacity = v != null ? 0.15 + intensity * 0.75 : 1;
      svg.appendChild(createSvg("rect", { x: 60 + j * cell, y: 8 + i * cell, width: cell - 2, height: cell - 2, fill, opacity: fillOpacity, rx: 3 }));
      if (v != null) svg.appendChild(svgText(60 + j * cell + cell / 2 - 1, 8 + i * cell + cell / 2 + 4, `${v}%`, { "text-anchor": "middle", fill: "#fff", "font-size": 10 }));
    });
  });
  slots.forEach((s, j) => {
    svg.appendChild(svgText(60 + j * cell + cell / 2 - 1, height - 8, s, { "text-anchor": "middle", fill: "var(--muted)", "font-size": 11 }));
  });
  box.appendChild(svg);
}

function setActiveTab(name) {
  document
    .querySelectorAll(".tab")
    .forEach((tab) => tab.classList.toggle("is-active", tab.dataset.tab === name));
}

function showDash() {
  setActiveTab("dash");
  els.chartsView.classList.add("hidden");
  dashEls.view.classList.remove("hidden");
  if (app.dataset) loadDashboard(app.dataset.filename);
  loadTicketSales();
}

function showCharts() {
  setActiveTab("chart");
  dashEls.view.classList.add("hidden");
  els.chartsView.classList.remove("hidden");
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document
      .querySelectorAll(".tab")
      .forEach((item) => item.classList.toggle("is-active", item.dataset.tab === tab.dataset.tab));
    if (tab.dataset.tab === "dash") showDash();
    else showCharts();
  });
});



/* ---------- жизненный цикл постановки (репертуар / единичные) ---------- */

function makeTimelineBlock({ pickerId, buttonId, boxId, emptyText }) {
  const picker = new Picker(document.getElementById(pickerId), { onChange: () => {} });
  const button = document.getElementById(buttonId);
  const box = document.getElementById(boxId);

  function fill(plays) {
    const options = plays.map((p) => ({
      value: p.name,
      label: `${p.name} (${p.shows})`,
    }));
    picker.setOptions(options, options[0]?.value ?? null);
  }

  async function load(name) {
    if (!name || !dashState.file) return;
    const response = await fetch(
      `/api/play-timeline?file=${encodeURIComponent(dashState.file)}&name=${encodeURIComponent(name)}`
    );
    if (!response.ok) {
      box.innerHTML = `<p class="empty">Не удалось загрузить</p>`;
      return;
    }
    const data = await response.json();
    renderTimeline(box, data.shows || [], emptyText);
  }

  button.addEventListener("click", () => load(picker.value));

  return { picker, fill, load };
}

const repertoireBlock = makeTimelineBlock({
  pickerId: "rep-picker",
  buttonId: "rep-load",
  boxId: "rep-timeline",
  emptyText: "Нет показов",
});

function renderSingleList(plays) {
  const box = document.getElementById("single-list");
  if (!box) return;
  box.innerHTML = "";
  if (!plays.length) {
    box.innerHTML = `<p class="empty">Нет единичных мероприятий</p>`;
    return;
  }

  // сортируем по дате — раньше показываем ближайшие/прошедшие
  const sorted = [...plays].sort((a, b) => (a.first_date || "").localeCompare(b.first_date || ""));

  box.innerHTML = sorted
    .map((p) => {
      const tag = p.is_premiere
        ? `<span class="single-tag is-premiere">ПРЕМЬЕРА</span>`
        : "";
      const fill = p.avg_fill != null ? `${p.avg_fill}%` : "—";
      const revenue = p.revenue != null ? formatValue(p.revenue) + " ₽" : "—";
      return `<div class="single-item">
        <div>
          <div class="single-name">${tag}${escapeHtml(p.name)}</div>
          <div class="single-date">${escapeHtml(p.first_date || "")}</div>
        </div>
        <div class="single-metrics">
          <div class="single-fill">${fill}</div>
          <div>${revenue}</div>
          <div class="muted">${p.tickets} бил.</div>
        </div>
      </div>`;
    })
    .join("");
}

function renderTimeline(box, shows, emptyText) {
  box.innerHTML = "";
  if (!shows.length) { box.innerHTML = `<p class="empty">${escapeHtml(emptyText)}</p>`; return; }

  const width = Math.max(box.clientWidth, 360);
  const height = 260;
  const pad = { top: 20, right: 20, bottom: 60, left: 70 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;
  const max = Math.max(...shows.map((s) => s.fill ?? 0), 100);
  const x = (i) => pad.left + (pw / Math.max(shows.length - 1, 1)) * i;
  const y = (v) => pad.top + ph - (v / max) * ph;
  const hasFill = (s) => typeof s.fill === "number" && Number.isFinite(s.fill);

  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img" });
  let d = "";
  let continues = false;
  shows.forEach((s, i) => {
    if (!hasFill(s)) {
      continues = false;
      return;
    }
    d += `${continues ? "L" : "M"} ${x(i)} ${y(s.fill)} `;
    continues = true;
  });
  if (d) {
    svg.appendChild(createSvg("path", { d, fill: "none", stroke: COLORS[0], "stroke-width": 2 }));
  }

  shows.forEach((s, i) => {
    if (!hasFill(s)) return;
    const c = createSvg("circle", {
      cx: x(i), cy: y(s.fill),
      r: s.is_premiere ? 7 : 4,
      fill: s.is_premiere ? COLORS[1] : COLORS[0],
      stroke: "var(--card)", "stroke-width": 1.5,
    });
    const t = document.createElementNS(SVG_NS, "title");
    const tickets = s.tickets == null ? "—" : s.tickets;
    const revenue = s.revenue == null ? "—" : `${formatValue(s.revenue)} ₽`;
    t.textContent = `${s.date}: ${s.fill}% · ${tickets} бил. · ${revenue}`;
    c.appendChild(t);
    svg.appendChild(c);
  });

    const stride = Math.max(1, Math.ceil(shows.length / 8));
  shows.forEach((s, i) => {
    if (i % stride !== 0) return;
    svg.appendChild(svgText(x(i), height - 30, (s.date || "").slice(5), {
      "text-anchor": "middle", fill: "var(--muted)", "font-size": 11,
    }));
  });
  svg.appendChild(svgText(pad.left + pw / 2, height - 8, "Дата показа", {
    "text-anchor": "middle", fill: "var(--muted)", "font-size": 11,
  }));
  const timelineYLabel = svgText(16, pad.top + ph / 2, "Заполняемость, %", {
    "text-anchor": "middle", fill: "var(--muted)", "font-size": 11,
  });
  timelineYLabel.setAttribute("transform", `rotate(-90 16 ${pad.top + ph / 2})`);
  svg.appendChild(timelineYLabel);
  box.appendChild(svg);
}

function planRow(label, value) {
  if (value == null) return `<div class="plan-item"><span class="plan-label">${escapeHtml(label)}</span><span class="muted">—</span></div>`;
  const width = Math.max(0, Math.min(100, value));
  return `<div class="plan-item">
    <span class="plan-label">${escapeHtml(label)}</span>
    <span class="plan-bar"><span style="width:${width}%"></span></span>
    <span class="plan-value">${value}%</span>
  </div>`;
}

boot();

/* ---------- заполняемость залов (снимки Intickets) ---------- */

const ticketState = { data: null };
const hallFillState = { open: false };

function upcomingDate(value) {
  const [year, month, day] = String(value || "").split("-");
  return day ? `${day}.${month}` : String(value || "");
}

function formatFillPercent(fill) {
  const value = Math.max(0, Math.min(100, Number(fill) || 0));
  const text = value.toFixed(1).replace(".", ",");
  return `${text.endsWith(",0") ? text.slice(0, -2) : text}%`;
}

async function loadTicketSales() {
  const total = document.getElementById("fill-total");
  if (!total) return;

  try {
    const response = await fetch("/api/ticket-sales");
    if (!response.ok) throw new Error("Не удалось загрузить снимки Intickets");
    ticketState.data = await response.json();
    renderHallFill();
  } catch (error) {
    total.textContent = "—";
    const meta = document.getElementById("fill-meta");
    if (meta) meta.textContent = error.message;
  }
}

function hallFillSessions() {
  const today = new Date().toISOString().slice(0, 10);
  const until = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const all = ticketState.data?.latest || [];

  // вместимость зала по названию спектакля — чтобы распроданные сеансы
  // тоже считались как 100 %, даже если виджета на них уже нет
  const capacityByTitle = new Map();
  all.forEach((row) => {
    const seats = Number(row.total) || 0;
    const key = (row.title || "").trim().toLowerCase();
    if (seats && key && !capacityByTitle.has(key)) capacityByTitle.set(key, seats);
  });

  return all
    .filter((row) => row.date_iso && row.date_iso >= today && row.date_iso <= until)
    .map((row) => {
      const key = (row.title || "").trim().toLowerCase();
      const ownSeats = Number(row.total) || 0;
      const seats = ownSeats || capacityByTitle.get(key) || 0;
      const soldOut = Boolean(row.sold_out) || (Number(row.fill) || 0) >= 99.95;
      const sold = soldOut ? seats : Number(row.sold) || 0;
      // «билетов нет» = 100 %, даже если виджета уже нет и вместимость неизвестна
      const fill = seats
        ? Math.max(0, Math.min(100, (sold / seats) * 100))
        : soldOut
          ? 100
          : null;
      return { ...row, seats, soldOut, sold, fill };
    })
    .sort((a, b) => `${a.date_iso} ${a.time}`.localeCompare(`${b.date_iso} ${b.time}`));
}

function hallFillRow(row) {
  const fill = row.fill == null ? 0 : Math.max(0, Math.min(100, row.fill));
  const trophy = fill >= 99.95 ? `<span class="upcoming-trophy" title="Зал выкуплен">🏆</span>` : "";
  const hasSeats = row.seats > 0;
  const full = fill >= 99.95;
  const fillText = hasSeats || full ? formatFillPercent(fill) : "нет данных";
  const classes = ["upcoming-row"];
  if (full) classes.push("is-soldout");

  return `<div class="${classes.join(" ")}">
    <div class="upcoming-date">${escapeHtml(upcomingDate(row.date_iso))}<span>${escapeHtml(row.time || "")}</span></div>
    <div class="upcoming-body">
      <div class="upcoming-head">
        <span class="upcoming-title">${escapeHtml(row.title || "Сеанс")}</span>
        <span class="upcoming-fill ${hasSeats ? "" : "muted"}">${escapeHtml(fillText)}</span>
        ${trophy}
      </div>
      <div class="upcoming-bar${hasSeats || full ? "" : " is-empty"}"><span style="width:${fill}%"></span></div>
    </div>
  </div>`;
}

function renderHallFill() {
  const total = document.getElementById("fill-total");
  const meta = document.getElementById("fill-meta");
  const toggle = document.getElementById("fill-toggle");
  const details = document.getElementById("fill-details");
  if (!total || !meta || !toggle || !details) return;

  const sessions = hallFillSessions();
  if (!sessions.length) {
    total.textContent = "—";
    meta.textContent = "Нет сеансов в снимках — запустите scripts/track_intickets.sh";
    toggle.hidden = true;
    details.classList.add("hidden");
    details.innerHTML = "";
    return;
  }

  const sold = sessions.reduce((sum, row) => sum + (Number(row.sold) || 0), 0);
  const seats = sessions.reduce((sum, row) => sum + (Number(row.seats) || 0), 0);
  const fill = seats ? (sold / seats) * 100 : 0;
  const soldOutCount = sessions.filter((row) => row.soldOut).length;

  total.textContent = formatFillPercent(fill);
  const parts = [
    `${sessions.length} ${plural(sessions.length, "сеанс", "сеанса", "сеансов")}`,
    `продано ${formatValue(sold)} из ${formatValue(seats)} мест`,
  ];
  if (soldOutCount) parts.push(`выкуплено полностью: ${soldOutCount}`);
  meta.textContent = parts.join(" · ");

  toggle.hidden = false;
  toggle.textContent = hallFillState.open ? "Свернуть" : "Развернуть";
  toggle.onclick = () => {
    hallFillState.open = !hallFillState.open;
    renderHallFill();
  };

  details.classList.toggle("hidden", !hallFillState.open);
  details.innerHTML = hallFillState.open ? sessions.map(hallFillRow).join("") : "";
}

/* ---------- реакция на смену темы ---------- */

window.__onThemeChange = function () {
  refreshPalette();
  if (app.dataset) renderAll();
  if (dashState.data) renderDashboard();
  renderHallFill();
};
