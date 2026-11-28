const COLORS = [
  "#b11419",
  "#ec915c",
  "#8f5aa8",
  "#1f7a4d",
  "#0f8fa8",
  "#c9a227",
  "#6d1f24",
  "#4a5a8f",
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
  const reveal = () => {
    els.chartsView.classList.add("hidden");
    els.uploadView.classList.remove("hidden");
    if (message) setStatus(message, kind);
  };

  if (els.chartsView.classList.contains("hidden")) {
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
    for (const row of sheet.rows) {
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

function chartSheet(chart) {
  if (!app.dataset) return null;
  return chart.sheet === "all" ? app.merged : app.dataset.sheets[Number(chart.sheet)];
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
  const sheetOptions = [
    { value: "all", label: `Все листы (${app.dataset.sheets.length})` },
    ...app.dataset.sheets.map((sheet, index) => ({ value: String(index), label: sheet.name })),
  ];
  chart.sheetPicker.setOptions(sheetOptions, chart.sheet);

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
      syncChartBounds(chart, false);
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

function openCharts(dataset) {
  app.dataset = dataset;
  app.merged = buildMergedSheet(dataset);

  els.fileLabel.textContent = dataset.filename;
  els.fileMeta.textContent = `${dataset.sheets.length} листов · ${dataset.rows} строк`;

  els.uploadView.classList.add("hidden");
  els.chartsView.classList.remove("hidden");

  resetCharts(1);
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
  input.placeholder = "—";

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

els.newFile.addEventListener("click", () => {
  showUpload();
  loadFiles();
});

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
const SHCHUKIN_WEIGHT = 30;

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
  {
    name: "Борис Щукин",
    src: "/static/assets/shchukin.jpg?v=2",
    pos: "50% 18%",
    weight: SHCHUKIN_WEIGHT,
  },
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

boot();
