const COLORS = [
  "#2f5bd3",
  "#e0711c",
  "#1f9d61",
  "#b03ca8",
  "#c02b2b",
  "#0f8fa8",
  "#7a5af8",
  "#8a6d1f",
];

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

const state = {
  dataset: null,
  sheet: "all",
  x: 0,
  ys: [],
  type: "line",
  from: "",
  to: "",
};

let mergedSheet = null;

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
  dateFrom: document.getElementById("date-from"),
  dateTo: document.getElementById("date-to"),
  rangeHint: document.getElementById("range-hint"),
  resetDates: document.getElementById("reset-dates"),
  legend: document.getElementById("legend"),
  chartBox: document.getElementById("chart-box"),
  chartEmpty: document.getElementById("chart-empty"),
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

/* ---------- выпадающий список (всегда раскрывается вверх) ---------- */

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
  const dataset = await fetchDataset(name);
  openCharts(dataset);
}

function showUpload(message, kind) {
  els.chartsView.classList.add("hidden");
  els.uploadView.classList.remove("hidden");
  if (message) setStatus(message, kind);
}

/* ---------- объединение листов ---------- */

function buildMergedSheet(dataset) {
  const columns = [];
  const position = new Map();

  for (const sheet of dataset.sheets) {
    for (const column of sheet.columns) {
      if (position.has(column.name)) continue;
      position.set(column.name, columns.length);
      columns.push({ name: column.name, type: column.type });
    }
  }

  const rows = [];
  for (const sheet of dataset.sheets) {
    const mapping = sheet.columns.map((column) => position.get(column.name));
    for (const row of sheet.rows) {
      const merged = new Array(columns.length).fill(null);
      mapping.forEach((target, source) => {
        if (row[source] !== undefined) merged[target] = row[source];
      });
      rows.push(merged);
    }
  }

  return { name: "Все листы", columns, rows };
}

/* ---------- экран графиков ---------- */

const sheetPicker = new Picker(document.getElementById("sheet-picker"), {
  onChange: (value) => {
    state.sheet = value;
    configureSheet();
  },
});

const xPicker = new Picker(document.getElementById("x-picker"), {
  onChange: (value) => {
    state.x = Number(value);
    syncDateBounds(true);
    renderChart();
  },
});

const yPicker = new Picker(document.getElementById("y-picker"), {
  multiple: true,
  onChange: (values) => {
    state.ys = values.map(Number);
    renderChart();
  },
});

const typePicker = new Picker(document.getElementById("type-picker"), {
  onChange: (value) => {
    state.type = value;
    renderChart();
  },
});

typePicker.setOptions(CHART_TYPES, state.type);

function currentSheet() {
  if (!state.dataset) return null;
  return state.sheet === "all" ? mergedSheet : state.dataset.sheets[Number(state.sheet)];
}

function columnsWithIndexes(sheet) {
  return sheet.columns.map((column, index) => ({
    name: column.name,
    type: column.type,
    index,
  }));
}

function openCharts(dataset) {
  state.dataset = dataset;
  mergedSheet = buildMergedSheet(dataset);

  els.fileLabel.textContent = dataset.filename;
  els.fileMeta.textContent = `${dataset.sheets.length} листов · ${dataset.rows} строк`;

  sheetPicker.setOptions(
    [
      { value: "all", label: `Все листы (${dataset.sheets.length})` },
      ...dataset.sheets.map((sheet, index) => ({ value: String(index), label: sheet.name })),
    ],
    "all",
  );
  state.sheet = "all";

  els.uploadView.classList.add("hidden");
  els.chartsView.classList.remove("hidden");

  configureSheet();
}

function configureSheet() {
  const sheet = currentSheet();
  const columns = columnsWithIndexes(sheet);
  const xCandidates = columns.filter((column) => column.type === "date" || column.type === "text");
  const yCandidates = columns.filter((column) => column.type === "number");

  state.x = xCandidates.length ? xCandidates[0].index : 0;
  state.ys = yCandidates.length ? [yCandidates[0].index] : [];

  xPicker.setOptions(
    xCandidates.map((column) => ({ value: String(column.index), label: column.name })),
    String(state.x),
  );
  yPicker.setOptions(
    yCandidates.map((column) => ({ value: String(column.index), label: column.name })),
    state.ys.map(String),
  );

  state.from = "";
  state.to = "";
  syncDateBounds(true);
  renderChart();
}

function dateRange() {
  const sheet = currentSheet();
  if (!sheet || sheet.columns[state.x]?.type !== "date") return null;

  let min = null;
  let max = null;
  for (const row of sheet.rows) {
    const value = row[state.x];
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) continue;
    const day = value.slice(0, 10);
    if (!min || day < min) min = day;
    if (!max || day > max) max = day;
  }

  return min && max ? { min, max } : null;
}

function syncDateBounds(reset) {
  const sheet = currentSheet();
  const isDate = sheet?.columns[state.x]?.type === "date";
  const range = dateRange();

  els.dateFrom.disabled = !isDate;
  els.dateTo.disabled = !isDate;
  els.resetDates.disabled = !isDate;

  if (!range) {
    state.from = "";
    state.to = "";
    els.dateFrom.value = "";
    els.dateTo.value = "";
    els.rangeHint.textContent = isDate
      ? "В этом столбце нет дат"
      : "Ось X — текстовые значения, фильтр по дате недоступен";
    return;
  }

  for (const input of [els.dateFrom, els.dateTo]) {
    input.min = range.min;
    input.max = range.max;
  }

  if (reset || !state.from || state.from < range.min || state.from > range.max) {
    state.from = range.min;
  }
  if (reset || !state.to || state.to < range.min || state.to > range.max) {
    state.to = range.max;
  }

  els.dateFrom.value = state.from;
  els.dateTo.value = state.to;
  els.rangeHint.textContent = `Доступно: ${formatDay(range.min)} — ${formatDay(range.max)}`;
}

/* ---------- данные для графика ---------- */

function buildSeries() {
  const sheet = currentSheet();
  if (!sheet) return { series: [], keys: [], xIsDate: false };

  const xIsDate = sheet.columns[state.x]?.type === "date";

  const series = state.ys.map((yIndex, order) => {
    const buckets = new Map();

    for (const row of sheet.rows) {
      const rawX = row[state.x];
      const value = row[yIndex];

      if (rawX === null || rawX === undefined || rawX === "") continue;
      if (typeof value !== "number" || Number.isNaN(value)) continue;

      const key = xIsDate ? String(rawX).slice(0, 10) : String(rawX);
      if (xIsDate && state.from && key < state.from) continue;
      if (xIsDate && state.to && key > state.to) continue;

      buckets.set(key, (buckets.get(key) || 0) + value);
    }

    return {
      name: sheet.columns[yIndex].name,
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
    stroke: "#fff",
    "stroke-width": 1.5,
  });
  const title = document.createElementNS(SVG_NS, "title");
  title.textContent = `${label}: ${formatValue(value)}`;
  circle.appendChild(title);
  return circle;
}

function renderLegend(series) {
  els.legend.innerHTML = series
    .map(
      (item) =>
        `<span class="legend-item"><span class="legend-swatch" style="background:${item.color}"></span>${escapeHtml(item.name)}</span>`,
    )
    .join("");
}

function renderChart() {
  const box = els.chartBox;
  box.innerHTML = "";

  const { series, keys, xIsDate } = buildSeries();
  renderLegend(series);

  const hasData = series.some((item) => item.points.length > 0);
  els.chartEmpty.classList.toggle("hidden", hasData);
  if (!hasData) return;

  const width = Math.max(box.clientWidth, 360);
  const height = Math.max(box.clientHeight, 260);
  const padding = { top: 18, right: 22, bottom: 44, left: 76 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  let maxValue = 0;
  for (const item of series) {
    for (const point of item.points) maxValue = Math.max(maxValue, point.value);
  }
  if (maxValue === 0) maxValue = 1;

  const step = niceStep(maxValue, 5);
  const top = Math.ceil(maxValue / step) * step;

  const xAt = (index) => padding.left + (plotWidth / Math.max(keys.length, 1)) * (index + 0.5);
  const yAt = (value) => padding.top + plotHeight - (value / top) * plotHeight;

  const withYear = xIsDate && keys[0].slice(0, 4) !== keys[keys.length - 1].slice(0, 4);

  const svg = createSvg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img" });

  for (let value = 0; value <= top + step * 0.001; value += step) {
    const y = yAt(value);
    svg.appendChild(
      createSvg("line", {
        x1: padding.left,
        x2: padding.left + plotWidth,
        y1: y,
        y2: y,
        stroke: "#eceff4",
        "stroke-width": 1,
      }),
    );
    svg.appendChild(
      svgText(padding.left - 10, y + 4, formatValue(value), {
        "text-anchor": "end",
        fill: "#6b7480",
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
      stroke: "#d7dce5",
      "stroke-width": 1,
    }),
  );

  for (const index of pickTicks(keys.length)) {
    svg.appendChild(
      svgText(xAt(index), padding.top + plotHeight + 22, shortLabel(keys[index], xIsDate, withYear), {
        "text-anchor": "middle",
        fill: "#6b7480",
        "font-size": 11,
      }),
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

    if (state.type === "bar") {
      const groupWidth = plotWidth / Math.max(keys.length, 1);
      const barWidth = Math.max(1.5, Math.min(26, (groupWidth * 0.62) / series.length));

      points.forEach((point) => {
        const offset = point.x - (barWidth * series.length) / 2 + seriesIndex * barWidth;
        const rect = createSvg("rect", {
          x: offset + 1,
          y: point.y,
          width: Math.max(barWidth - 2, 1),
          height: Math.max(baseline - point.y, 0),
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

    if (state.type === "area") {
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

    if (state.type !== "scatter") {
      const path =
        state.type === "spline" ? splinePath(points) : state.type === "step" ? stepPath(points) : linePath(points);

      svg.appendChild(
        createSvg("path", {
          d: path,
          fill: "none",
          stroke: item.color,
          "stroke-width": 2,
          "stroke-linejoin": "round",
          "stroke-linecap": "round",
        }),
      );
    }

    const radius = keys.length > 120 ? 2.5 : 4;
    points.forEach((point) => {
      const circle = marker(point.x, point.y, item.color, label(point.key), point.value);
      circle.setAttribute("r", radius);
      svg.appendChild(circle);
    });
  });

  box.appendChild(svg);
}

/* ---------- добавление данных ---------- */

const addFilePicker = new Picker(document.getElementById("add-file-picker"), {
  onChange: (value) => loadAddFile(value),
});

const addSheetPicker = new Picker(document.getElementById("add-sheet-picker"), {
  onChange: () => renderAddColumns(),
});

const addState = { dataset: null, file: null };

function setAddStatus(text, kind) {
  els.addStatusEl.textContent = text;
  els.addStatusEl.className = "status" + (kind ? " " + kind : "");
}

function openAddModal() {
  els.addModal.classList.remove("hidden");
  els.addSave.disabled = false;
  els.addSheetName.value = "";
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
    const current = preferred || state.dataset?.filename || names[0];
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
    addState.dataset = dataset;
    addState.file = name;

    const options = dataset.sheets.map((sheet, index) => ({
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

  row.append(nameInput, valueInput);

  const addButton = els.addColumns.querySelector("button");
  els.addColumns.insertBefore(row, addButton || null);
}

function renderAddColumns() {
  const isNew = addSheetPicker.value === "new";
  els.addSheetNameField.classList.toggle("hidden", !isNew);
  els.addColumnsTitle.textContent = isNew ? "Столбцы нового листа" : "Значения по столбцам";
  els.addColumns.innerHTML = "";

  if (isNew) {
    addColumnPair();
    addColumnPair();

    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "button secondary small";
    addButton.textContent = "+ столбец";
    addButton.addEventListener("click", () => addColumnPair());
    els.addColumns.appendChild(addButton);
    return;
  }

  const sheet = addState.dataset?.sheets[Number(addSheetPicker.value)];
  if (!sheet) return;

  for (const column of sheet.columns) {
    const row = document.createElement("div");
    row.className = "add-row";

    const label = document.createElement("span");
    label.className = "add-col-name";
    label.textContent = column.name;

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "—";
    input.dataset.column = column.name;

    row.append(label, input);
    els.addColumns.appendChild(row);
  }
}

function collectAddColumns() {
  const columns = [];

  if (addSheetPicker.value === "new") {
    for (const row of els.addColumns.querySelectorAll(".add-row")) {
      const name = row.querySelector(".add-new-name").value.trim();
      const value = row.querySelector(".add-new-value").value;
      if (name) columns.push({ name, value });
    }
    return columns;
  }

  for (const input of els.addColumns.querySelectorAll("input[data-column]")) {
    if (!input.value.trim()) continue;
    columns.push({ name: input.dataset.column, value: input.value });
  }

  return columns;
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

  const columns = collectAddColumns();
  if (!columns.length) {
    setAddStatus("Заполните хотя бы одно поле", "error");
    return;
  }

  els.addSave.disabled = true;
  setAddStatus("Сохраняем…");

  try {
    const response = await fetch("/api/rows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file: addState.file, sheet, new: isNew, columns }),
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
    state.sheet = String(index);
    sheetPicker.setValue(String(index));
    configureSheet();
  }

  await loadFiles();
}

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

/* ---------- события ---------- */

els.dateFrom.addEventListener("change", () => {
  state.from = els.dateFrom.value;
  if (state.from && state.to && state.from > state.to) {
    state.to = state.from;
    els.dateTo.value = state.to;
  }
  renderChart();
});

els.dateTo.addEventListener("change", () => {
  state.to = els.dateTo.value;
  if (state.from && state.to && state.from > state.to) {
    state.from = state.to;
    els.dateFrom.value = state.from;
  }
  renderChart();
});

els.resetDates.addEventListener("click", () => {
  syncDateBounds(true);
  renderChart();
});

els.newFile.addEventListener("click", () => {
  showUpload();
  loadFiles();
});

let frame = 0;
const observer = new ResizeObserver(() => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!els.chartsView.classList.contains("hidden")) renderChart();
  });
});
observer.observe(els.chartBox);

/* ---------- старт ---------- */

async function boot() {
  syncPickedFile();
  showUpload();
  await loadFiles();
}

boot();
