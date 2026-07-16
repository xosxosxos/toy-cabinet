const state = {
  toys: [],
  progress: [],
  manuals: [],
  manual_drawers: [],
  supplies: [],
  sales: [],
  statuses: [],
  curated_lists: [],
  page: 1,
  density: "medium",
  selected: null,
  selectedImage: "",
  detailImageToken: 0,
  featuredIndex: 0,
  featuredTimer: null,
  featuredKey: "",
  featuredOrder: [],
  featuredPaused: false,
  featuredManuallyPaused: false,
  featuredSwapTimer: null,
  featuredSwapToken: 0,
  featuredActiveLayer: 0,
  featuredSwapFinalize: null,
  featuredWarmTimer: null,
  featureAssetCache: {},
  featureAssetPromises: {},
  featuredSource: "all",
  logs: [],
  syncTimer: null,
  wasDragging: false,
  bindTarget: null,
  overviewMode: "admire",
  spendMonthOffset: 0,
  cabinetScope: "all",
  cabinetPreferences: null,
  cabinetPreferencesApplied: false,
  kanbanFocusStatus: "",
  kanbanOverdueOnly: false,
  cosmicQuality: "high",
  pendingProgressDelete: null,
  pendingProgressMove: null,
  kanbanDragSnapshot: null,
  progressMenuId: null,
  kanbanGrabbedId: null,
  kanbanGrabSnapshot: null,
  modalOpeners: new Map(),
  manualQuery: "",
  manualSearchTimer: null,
  curationEditingId: "new",
  dialogResolve: null
};

const $ = (id) => document.getElementById(id);
const CABINET_PREFS_KEY = "toyCabinetViewPreferencesV1";
const pageTitles = { dashboard: "总览", cabinet: "展示柜", kanban: "机库流程", tools: "资料库" };
const pageSubtitles = {
  dashboard: "浏览收藏、整理封面、推进机库和资料收纳。",
  cabinet: "封面是主角，平台、分类、价格都只做辅助判断。",
  kanban: "把模型从入库推进到完成，拖到哪里就保存到哪里。",
  tools: "用抽屉和盒子的方式管理说明书、水贴和补件。"
};
const densityRows = { large: 2, medium: 3, small: 4 };
const densityMinWidths = { large: 310, medium: 250, small: 190 };
const densityGaps = { large: 24, medium: 22, small: 18 };

const platformIcons = [
  { keys: ["pdd", "拼多多"], cls: "platform-pdd", label: "PDD", src: "/static/icons/pdd.svg" },
  { keys: ["抖音", "douyin"], cls: "platform-douyin", label: "抖音", src: "/static/icons/douyin.svg" },
  { keys: ["淘宝", "taobao"], cls: "platform-taobao", label: "淘宝", src: "/static/icons/taobao.svg" },
  { keys: ["闲鱼", "咸鱼", "xianyu", "goofish"], cls: "platform-xianyu", label: "闲鱼", src: "/static/icons/xianyu.svg" },
  { keys: ["京东", "jd"], cls: "platform-jd", label: "京东", src: "/static/icons/jd.svg" },
  { keys: ["小红书", "red", "xiaohongshu", "xhs"], cls: "platform-xiaohongshu", label: "小红书", src: "/static/icons/xiaohongshu.svg" },
  { keys: ["b站", "bilibili", "哔哩哔哩"], cls: "platform-bilibili", label: "B站", src: "/static/icons/bilibili.svg" },
  { keys: ["微信", "wx", "weixin"], cls: "platform-wechat", label: "微信", src: "/static/icons/wechat.svg" }
];

async function api(url, options = {}) {
  const csrf = document.cookie.split("; ").find(item => item.startsWith("toy_csrf="))?.split("=").slice(1).join("=") || "";
  const headers = options.body instanceof FormData ? {} : { "Content-Type": "application/json" };
  if (!/^(GET|HEAD|OPTIONS)$/i.test(options.method || "GET") && csrf) headers["X-CSRF-Token"] = decodeURIComponent(csrf);
  const res = await fetch(url, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (error) {
    data = {};
  }
  if (!res.ok) throw new Error(data.error || text || `请求失败 (${res.status})`);
  return data;
}

async function load({ keepPage = false, quiet = false } = {}) {
  if (!quiet) setSync("同步中");
  const data = await api("/api/bootstrap");
  Object.assign(state, data);
  if (!keepPage) state.page = 1;
  renderAll();
  if (!quiet) setSync("已同步");
}

function mergeToy(updated) {
  if (!updated?.id) return null;
  const index = state.toys.findIndex(item => item.id === updated.id);
  if (index >= 0) state.toys[index] = { ...state.toys[index], ...updated };
  else state.toys.unshift(updated);
  if (state.selected?.id === updated.id) state.selected = state.toys.find(item => item.id === updated.id);
  return state.toys.find(item => item.id === updated.id);
}

function loadCosmicBackground() {
  if (document.querySelector("script[data-cosmic-runtime]")) return;
  const script = document.createElement("script");
  const runtime = $("cosmicBackdropRoot")?.dataset || {};
  script.src = runtime.cosmicUrl || "/static/cosmic-background.js";
  script.dataset.cosmicRuntime = "";
  script.async = true;
  document.body.appendChild(script);
  if (!document.querySelector("script[data-stellar-runtime]")) {
    const stellar = document.createElement("script");
    stellar.type = "module";
    stellar.src = runtime.stellarUrl || "/static/dist/stellar-scene.js";
    stellar.dataset.stellarRuntime = "";
    document.body.appendChild(stellar);
  }
}

function setSync(text, settle = true) {
  const el = $("syncState");
  el.textContent = text;
  el.classList.add("active");
  if (state.syncTimer) clearTimeout(state.syncTimer);
  if (settle) {
    state.syncTimer = setTimeout(() => {
      el.textContent = "NAS 私有库";
      el.classList.remove("active");
    }, 1400);
  }
}

function loadOverviewMode() {
  try {
    const saved = localStorage.getItem("toyCabinetOverviewMode");
    return saved === "manage" ? "manage" : "admire";
  } catch (error) {
    return "admire";
  }
}

function loadCabinetPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(CABINET_PREFS_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    return {};
  }
}

function saveCabinetPreferences() {
  try {
    localStorage.setItem(CABINET_PREFS_KEY, JSON.stringify({
      density: state.density,
      scope: state.cabinetScope,
      search: $("search")?.value || "",
      category: $("categoryFilter")?.value || "All",
      platform: $("platformFilter")?.value || "All",
      sort: $("sortBy")?.value || "dateDesc"
    }));
  } catch (error) {
    setSync("筛选条件将在本次访问中保留");
  }
}

function applySavedCabinetPreferences() {
  const saved = state.cabinetPreferences || {};
  if (["large", "medium", "small"].includes(saved.density)) state.density = saved.density;
  state.cabinetScope = typeof saved.scope === "string" ? saved.scope : "all";
}

function detectCosmicQuality() {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const preferred = localStorage.getItem("toyCabinetCosmicQuality") || "auto";
  const memory = Number(navigator.deviceMemory || 8);
  const cores = Number(navigator.hardwareConcurrency || 8);
  const compact = window.matchMedia?.("(max-width: 760px)").matches;
  if (reduced) return "static";
  if (["high", "balanced", "eco", "static"].includes(preferred)) return preferred;
  if (memory <= 2 || cores <= 2) return "eco";
  if (compact || memory <= 4 || cores <= 4) return "balanced";
  return "high";
}

function applyCosmicQuality() {
  state.cosmicQuality = detectCosmicQuality();
  document.body.dataset.cosmicQuality = state.cosmicQuality;
}

function applyOverviewMode(mode, { persist = true } = {}) {
  const next = mode === "manage" ? "manage" : "admire";
  state.overviewMode = next;
  document.body.dataset.overviewMode = next;
  $("admireOverview").hidden = next !== "admire";
  $("manageOverview").hidden = next !== "manage";
  $("sideMetrics").classList.toggle("is-hidden", document.body.dataset.activeView !== "dashboard" || next === "admire");
  document.querySelectorAll("[data-overview-mode]").forEach(button => {
    const active = button.dataset.overviewMode === next;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  if (persist) {
    try {
      localStorage.setItem("toyCabinetOverviewMode", next);
    } catch (error) {
      setSync("模式将在本次访问中保留");
    }
  }
  if (next === "admire") renderFeaturedToy();
}

function setControlBusy(control, busy, busyText = "处理中") {
  if (!control) return;
  if (busy) {
    control.dataset.originalText = control.textContent;
    control.textContent = busyText;
    control.disabled = true;
    control.setAttribute("aria-busy", "true");
  } else {
    control.textContent = control.dataset.originalText || control.textContent;
    control.disabled = false;
    control.removeAttribute("aria-busy");
  }
}

function openModal(id, focusSelector = ".close") {
  const modal = $(id);
  if (!modal) return;
  state.modalOpeners.set(id, document.activeElement);
  modal.classList.remove("hidden");
  document.querySelector(".shell")?.setAttribute("inert", "");
  requestAnimationFrame(() => modal.querySelector(focusSelector)?.focus());
}

function closeModal(id) {
  const modal = $(id);
  if (!modal || modal.classList.contains("hidden")) return;
  if (id === "createModal") closeNewToyCalendar();
  modal.classList.add("hidden");
  if (!document.querySelector(".modal:not(.hidden)")) {
    document.querySelector(".shell")?.removeAttribute("inert");
  }
  const opener = state.modalOpeners.get(id);
  state.modalOpeners.delete(id);
  if (opener?.isConnected) requestAnimationFrame(() => opener.focus());
}

function themedDialog({ title, message = "", fields = [], confirmLabel = "确认", danger = false }) {
  $("dialogTitle").textContent = title;
  $("dialogMessage").textContent = message;
  $("dialogMessage").hidden = !message;
  $("dialogFields").innerHTML = fields.map((field, index) => `
    <label>${escapeHtml(field.label)}<input name="field-${index}" value="${escapeHtml(field.value || "")}" placeholder="${escapeHtml(field.placeholder || "")}" ${field.required === false ? "" : "required"}></label>
  `).join("");
  $("dialogConfirm").textContent = confirmLabel;
  $("dialogConfirm").classList.toggle("is-danger", danger);
  openModal("dialogModal", fields.length ? "#dialogFields input" : "#dialogConfirm");
  return new Promise(resolve => { state.dialogResolve = resolve; });
}

function finishThemedDialog(value) {
  const resolve = state.dialogResolve;
  state.dialogResolve = null;
  closeModal("dialogModal");
  resolve?.(value);
}

function trapModalFocus(event) {
  if (event.key !== "Tab") return;
  const modal = [...document.querySelectorAll(".modal:not(.hidden)")].pop();
  if (!modal) return;
  const focusable = [...modal.querySelectorAll("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")]
    .filter(element => element.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function renderAll() {
  renderSideMetrics();
  renderFilters();
  renderDatalists();
  renderDensity();
  renderFeaturedSources();
  renderDashboard();
  renderCabinet();
  renderKanban();
  renderTools();
  enhanceSelects();
  applyOverviewMode(state.overviewMode, { persist: false });
}

function renderFeaturedSources() {
  const select = $("featuredSourceSelect");
  if (!select) return;
  const currentExists = state.featuredSource === "all" || state.curated_lists.some(item => item.id === state.featuredSource);
  if (!currentExists) state.featuredSource = "all";
  select.innerHTML = `<option value="all">全部藏品 · 随机</option>` + state.curated_lists.map(item =>
    `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)} · ${curationToys(item).filter(toy => toy.cover_image).length} 件</option>`
  ).join("");
  select.value = state.featuredSource;
  refreshCustomSelect(select);
}

function renderSideMetrics() {
  const total = state.toys.length;
  const backlog = state.progress.filter(x => ["预定中", "未拼装"].includes(x.status)).length;
  const covers = state.toys.filter(x => x.cover_image).length;
  const rate = total ? Math.round(covers / total * 100) : 0;
  $("sideMetrics").innerHTML = `
    <div><span>总藏品</span><strong>${total}</strong><small>件</small></div>
    <div><span>待清机库</span><strong>${backlog}</strong><small>项</small></div>
    <div><span>封面覆盖</span><strong>${rate}</strong><small>%</small></div>
  `;
}

function renderDashboard() {
  const missingCovers = state.toys.length - state.toys.filter(x => x.cover_image).length;
  const modelTotal = state.toys.filter(isModelToy).length;
  const notInHangar = state.toys.filter(x => isModelToy(x) && !getToyProgress(x) && !x.kanban_ignored).length;
  const manuals = state.manuals.length;
  const incompletePurchaseData = state.toys.filter(toy => !String(toy.purchased_on || "").trim() || Number(toy.price || 0) <= 0).length;
  const recentCutoff = new Date();
  recentCutoff.setDate(recentCutoff.getDate() - 30);
  const recentCount = state.toys.filter(toy => {
    const date = new Date(toy.purchased_on || "");
    return !Number.isNaN(date.getTime()) && date >= recentCutoff;
  }).length;
  $("dashboardHeroStats").innerHTML = [
    ["cube", "藏品", `${state.toys.length}`, "件", "cabinet:all"],
    ["kanban", "待处理", `${state.progress.filter(x => x.status !== "已完成").length}`, "项", "tab:kanban"],
    ["image", "缺封面", `${missingCovers}`, "件", "cabinet:missingCover"],
    ["sparkle", "近 30 天", `${recentCount}`, "件", "cabinet:recent30"]
  ].map(([icon, k, v, unit, action]) => `<button type="button" data-dashboard-action="${action}">${uiIcon(icon)}<span>${k}</span><strong>${v}</strong>${unit ? `<small>${unit}</small>` : ""}</button>`).join("");

  renderMonthlySpend();

  renderFeaturedToy();
  $("healthList").innerHTML = [
    healthItem("封面缺口", missingCovers, state.toys.length, missingCovers ? "需要补图" : "已经完整", "cabinet:missingCover"),
    healthItem("未入机库", notInHangar, modelTotal || 1, notInHangar ? "待决定流程" : "流程清晰", "cabinet:notInHangar"),
    healthItem("说明书", manuals, Math.max(1, state.toys.length), manuals ? "已有收纳" : "可开始整理", "tab:tools"),
    healthItem("资料缺口", incompletePurchaseData, Math.max(1, state.toys.length), incompletePurchaseData ? "缺少日期或价格" : "购入资料完整", "cabinet:incompleteData")
  ].join("");

  $("recentGrid").innerHTML = [...state.toys]
    .sort((a, b) => String(b.purchased_on || "").localeCompare(String(a.purchased_on || "")))
    .slice(0, 6)
    .map(toyCard)
    .join("");
  bindToyCards($("recentGrid"));

  renderBars("statusBars", countBy(state.progress, x => x.status), state.progress.length, 6, null, "kanban");
  renderBars("categoryBars", countBy(state.toys, x => x.category || "未分类"), state.toys.length, 8, categoryDot, "category");
  const platforms = Object.entries(countBy(state.toys, x => x.platform || "未知"))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  $("platformStats").innerHTML = platforms.map(([name, count]) => `
    <button class="metric-row" type="button" data-platform="${escapeHtml(name)}">${platformIcon(name)}<span>${escapeHtml(name)}</span><strong>${count}</strong></button>
  `).join("");
  $("platformStats").querySelectorAll("[data-platform]").forEach(row => {
    row.addEventListener("click", () => {
      activateTab("cabinet");
      $("platformFilter").value = row.dataset.platform;
      state.page = 1;
      renderCabinet();
    });
  });
}

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

function monthPurchaseStats(date) {
  const key = monthKey(date);
  const items = state.toys.filter(toy => String(toy.purchased_on || "").slice(0, 7) === key);
  const priced = items.filter(toy => Number(toy.price || 0) > 0);
  const amount = priced.reduce((sum, toy) => sum + Number(toy.price || 0), 0);
  return { key, items, priced, amount, missingPrice: items.length - priced.length };
}

function formatMoney(value) {
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(Number(value || 0));
}

function monthlyCurvePath(points) {
  if (!points.length) return "";
  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const middle = (previous.x + current.x) / 2;
    path += ` C ${middle.toFixed(2)} ${previous.y.toFixed(2)}, ${middle.toFixed(2)} ${current.y.toFixed(2)}, ${current.x.toFixed(2)} ${current.y.toFixed(2)}`;
  }
  return path;
}

function renderMonthlySpend() {
  const amountEl = $("monthlySpendAmount");
  const chartEl = $("monthlySpendChart");
  if (!amountEl || !chartEl) return;

  const now = new Date();
  const focusDate = new Date(now.getFullYear(), now.getMonth() + state.spendMonthOffset, 1);
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(focusDate.getFullYear(), focusDate.getMonth() - 11 + index, 1);
    return { date, ...monthPurchaseStats(date) };
  });
  const current = months[months.length - 1];
  const previous = monthPurchaseStats(new Date(focusDate.getFullYear(), focusDate.getMonth() - 1, 1));
  const average = current.priced.length ? current.amount / current.priced.length : 0;
  const missingDate = state.toys.filter(toy => !String(toy.purchased_on || "").trim()).length;
  let comparison = "与上月持平";
  if (previous.amount > 0) {
    const change = (current.amount - previous.amount) / previous.amount * 100;
    comparison = `${change >= 0 ? "+" : ""}${change.toFixed(1)}% 较上月`;
  } else if (current.amount > 0) {
    comparison = `较上月新增 ¥${formatMoney(current.amount)}`;
  }

  $("monthlySpendLabel").textContent = monthLabel(focusDate);
  $("monthlySpendPrevious").disabled = false;
  $("monthlySpendNext").disabled = state.spendMonthOffset >= 0;
  amountEl.textContent = `¥${formatMoney(current.amount)}`;
  $("monthlySpendMeta").textContent = "近 12 个月每月支出曲线";
  $("monthlySpendFacts").innerHTML = [
    ["本月入库", `${current.items.length} 件`],
    ["平均单价", `¥${formatMoney(average)}`],
    ["月度变化", comparison]
  ].map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join("")
    + `<button class="monthly-spend-open" type="button">查看当月藏品</button>`;
  $("monthlySpendFacts").querySelector(".monthly-spend-open").addEventListener("click", () => openCabinetScope(`month:${current.key}`));

  const noticeParts = [];
  if (current.missingPrice) noticeParts.push(`${current.missingPrice} 件缺少价格`);
  if (missingDate) noticeParts.push(`${missingDate} 件缺少日期未计入曲线`);
  const notice = $("monthlySpendNotice");
  notice.hidden = !noticeParts.length;
  notice.textContent = noticeParts.join("，");

  const width = 760;
  const height = 220;
  const left = 24;
  const right = 18;
  const top = 18;
  const bottom = 176;
  const maxAmount = Math.max(1, ...months.map(month => month.amount));
  const points = months.map((month, index) => ({
    ...month,
    x: left + (width - left - right) * index / Math.max(1, months.length - 1),
    y: bottom - (bottom - top) * month.amount / maxAmount
  }));
  const linePath = monthlyCurvePath(points);
  const areaPath = `${linePath} L ${points.at(-1).x.toFixed(2)} ${bottom} L ${points[0].x.toFixed(2)} ${bottom} Z`;
  const empty = months.every(month => month.amount === 0);
  chartEl.setAttribute("aria-label", `${monthLabel(focusDate)}支出 ¥${formatMoney(current.amount)}，最近 12 个月支出曲线`);
  chartEl.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <linearGradient id="monthlySpendStroke" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#4ad8e8"/><stop offset=".58" stop-color="#7194ff"/><stop offset="1" stop-color="#ff70a0"/></linearGradient>
        <linearGradient id="monthlySpendArea" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4ad8e8" stop-opacity=".28"/><stop offset="1" stop-color="#4ad8e8" stop-opacity="0"/></linearGradient>
      </defs>
      <line class="spend-axis" x1="${left}" y1="${bottom}" x2="${width - right}" y2="${bottom}"/>
      ${empty ? "" : `<path class="spend-area" d="${areaPath}"/><path class="spend-line" d="${linePath}"/>`}
      ${points.map((point, index) => `
        <g class="spend-point${index === points.length - 1 ? " is-current" : ""}" transform="translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})">
          <circle r="${index === points.length - 1 ? 5.5 : 3.5}"><title>${monthLabel(point.date)}：¥${formatMoney(point.amount)}，${point.items.length} 件</title></circle>
        </g>
        <text class="spend-month-label" x="${point.x.toFixed(2)}" y="205" text-anchor="middle">${point.date.getMonth() + 1}月</text>
      `).join("")}
      ${empty ? `<text class="spend-empty" x="${width / 2}" y="105" text-anchor="middle">该周期暂无支出记录</text>` : ""}
    </svg>`;
}

function renderFeaturedToy() {
  const featured = getFeaturedToys();
  const fallback = state.toys[0];
  const toy = featured.length ? featured[state.featuredIndex % featured.length] : fallback;
  const activeIndex = featured.length ? state.featuredIndex % featured.length : 0;
  const card = $("featuredCard");
  const stack = $("featuredImageStack");
  const image = $("featuredImage");
  const nextImage = $("featuredImageNext");
  if (state.featuredSwapFinalize) state.featuredSwapFinalize();
  const layers = [image, nextImage].filter(Boolean);
  const activeLayerIndex = Math.min(state.featuredActiveLayer, layers.length - 1);
  const standbyLayerIndex = activeLayerIndex === 0 ? 1 : 0;
  const activeLayer = layers[activeLayerIndex] || image;
  const standbyLayer = layers[standbyLayerIndex] || nextImage;
  if (!toy) {
    state.featuredSwapToken += 1;
    state.featuredActiveLayer = 0;
    clearFeatureLayers(layers);
    if (stack) stack.style.display = "none";
    $("featuredName").textContent = "暂无藏品";
    $("featuredMeta").textContent = "";
    $("featuredFacts").innerHTML = `<div><dt>状态</dt><dd>等待录入藏品</dd></div>`;
    $("featuredPosition").textContent = "0 / 0";
    $("featuredProgress").innerHTML = "";
    updateFeaturedPlayback();
    $("featuredDots").innerHTML = "";
    $("featuredOrbit").innerHTML = "";
    $("featuredOpenDetail").disabled = true;
    $("featuredFullscreen").disabled = true;
    return;
  }
  const nextSrc = toy.cover_image
    ? (toy.cover_url || `/media/${encodeURIComponent(toy.cover_image)}`)
    : "";
  const nextThumb = toy.cover_image
    ? (toy.cover_thumb_url || `/thumb/${encodeURIComponent(toy.cover_image)}`)
    : "";
  const previousSrc = activeLayer?.dataset.src || "";
  if (stack) stack.style.display = toy.cover_image ? "" : "none";
  if (!nextSrc) {
    state.featuredSwapToken += 1;
    state.featuredActiveLayer = 0;
    clearFeatureLayers(layers);
    applyFeatureAsset(card, null);
  } else if (!previousSrc || !standbyLayer) {
    const loadToken = ++state.featuredSwapToken;
    activeLayer.classList.remove("is-feature-active", "is-feature-incoming", "is-feature-retiring");
    Promise.all([
      prepareFeatureAsset(nextSrc, nextThumb),
      prepareFeatureImageElement(activeLayer, nextSrc, `${toy.name} 封面`)
    ]).then(([asset]) => {
      if (loadToken !== state.featuredSwapToken || activeLayer.dataset.src !== nextSrc) return;
      applyFeatureAsset(card, asset);
      activeLayer.classList.add("is-feature-active");
      activeLayer.setAttribute("aria-hidden", "false");
    });
  } else if (previousSrc !== nextSrc) {
    const swapToken = ++state.featuredSwapToken;
    card.classList.remove("swap-in", "stage-swap", "is-image-swapping", "is-caption-swapping", "is-switching");
    Promise.all([
      prepareFeatureAsset(nextSrc, nextThumb),
      prepareFeatureImageElement(standbyLayer, nextSrc, `${toy.name} 封面`)
    ]).then(([asset]) => {
      if (swapToken !== state.featuredSwapToken) return;
      standbyLayer.setAttribute("aria-hidden", "true");
      standbyLayer.classList.remove("is-feature-active", "is-feature-incoming", "is-feature-retiring");
      activeLayer.classList.remove("is-feature-incoming", "is-feature-retiring");
      activeLayer.classList.add("is-feature-active");
      requestAnimationFrame(() => {
        if (swapToken !== state.featuredSwapToken) return;
        requestAnimationFrame(() => {
          if (swapToken !== state.featuredSwapToken) return;
          applyFeatureAsset(card, asset);
          let finished = false;
          const finalizeSwap = () => {
            if (finished) return;
            finished = true;
            standbyLayer.removeEventListener("animationend", finalizeSwap);
            document.removeEventListener("visibilitychange", finishWhenHidden);
            state.featuredActiveLayer = standbyLayerIndex;
            standbyLayer.classList.remove("is-feature-incoming", "is-feature-retiring");
            standbyLayer.classList.add("is-feature-active");
            standbyLayer.setAttribute("aria-hidden", "false");
            activeLayer.classList.remove("is-feature-active", "is-feature-incoming", "is-feature-retiring");
            activeLayer.setAttribute("aria-hidden", "true");
            card.classList.remove("swap-in", "stage-swap", "is-image-swapping", "is-caption-swapping", "is-switching");
            if (state.featuredSwapFinalize === finalizeSwap) state.featuredSwapFinalize = null;
          };
          const finishWhenHidden = () => {
            if (document.hidden) finalizeSwap();
          };
          state.featuredSwapFinalize = finalizeSwap;
          activeLayer.classList.add("is-feature-retiring");
          standbyLayer.classList.add("is-feature-incoming");
          if (!prefersReducedMotion() && !document.hidden) {
            standbyLayer.addEventListener("animationend", finalizeSwap, { once: true });
            document.addEventListener("visibilitychange", finishWhenHidden);
          }
          card.classList.add("is-switching", "stage-swap", "is-image-swapping", "is-caption-swapping");
          if (prefersReducedMotion() || document.hidden) finalizeSwap();
        });
      });
    });
  } else {
    Promise.all([
      prepareFeatureAsset(nextSrc, nextThumb),
      prepareFeatureImageElement(activeLayer, nextSrc, `${toy.name} 封面`)
    ]).then(([asset]) => {
      if (activeLayer.dataset.src !== nextSrc) return;
      applyFeatureAsset(card, asset);
      activeLayer.classList.add("is-feature-active");
    });
  }
  $("featuredName").textContent = toy.name;
  $("featuredMeta").textContent = [toy.category, platformLabel(toy.platform)].filter(Boolean).join(" / ");
  $("featuredFacts").innerHTML = [
    ["购入日期", toy.purchased_on || "未知"],
    ["收藏价格", `¥${toy.price_text || toy.price || "0"}`],
    ["图库", `${(toy.gallery?.length || 0) + (toy.cover_image ? 1 : 0)} 张`]
  ].map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("");
  $("featuredPosition").textContent = `${activeIndex + 1} / ${featured.length || 1}`;
  $("featuredOpenDetail").disabled = false;
  $("featuredOpenDetail").dataset.toyId = toy.id;
  $("featuredFullscreen").disabled = false;
  $("featuredProgress").innerHTML = featured.length > 1
    ? `<span style="--featured-progress:${((activeIndex + 1) / featured.length * 100).toFixed(3)}%"></span>`
    : "";
  $("featuredOrbit").innerHTML = featured.length > 1
    ? Array.from({ length: Math.min(7, featured.length) }, (_, slot) => {
      const center = Math.floor(Math.min(7, featured.length) / 2);
      const index = (activeIndex + slot - center + featured.length) % featured.length;
      const item = featured[index];
      if (!item) return "";
      return `
        <button class="filmstrip-item${index === activeIndex ? " active" : ""}" type="button" data-index="${index}" aria-label="展映 ${escapeHtml(item.name)}" title="${escapeHtml(item.name)}" style="--delay:${slot * 42}ms;--relative:${slot - center}">
          <img src="/thumb/${encodeURIComponent(item.cover_image)}" alt="${escapeHtml(item.name)} 封面" loading="${index === activeIndex ? "eager" : "lazy"}" decoding="async">
        </button>`;
    }).join("")
    : "";
  $("featuredOrbit").querySelectorAll(".filmstrip-item").forEach(btn => {
    btn.addEventListener("click", event => {
      event.stopPropagation();
      showFeaturedIndex(Number(btn.dataset.index || 0), true);
    });
  });
  $("featuredDots").innerHTML = "";
  updateFeaturedPlayback();
  warmFeaturedNeighbors(featured, activeIndex);
}

function showFeaturedIndex(index, manual = false) {
  const featured = getFeaturedToys();
  if (!featured.length) return;
  state.featuredIndex = (index + featured.length) % featured.length;
  renderFeaturedToy();
  if (manual) restartFeaturedCarousel();
}

function restartFeaturedCarousel() {
  startFeaturedCarousel();
}

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function updateFeaturedPlayback() {
  const button = $("featuredPlayback");
  if (!button) return;
  const unavailable = getFeaturedToys().length < 2 || prefersReducedMotion();
  const paused = state.featuredManuallyPaused || unavailable;
  button.disabled = unavailable;
  button.dataset.state = paused ? "play" : "pause";
  const label = $("featuredPlaybackLabel");
  if (label) label.textContent = paused ? "播放" : "暂停";
  button.setAttribute("aria-pressed", String(state.featuredManuallyPaused));
  button.setAttribute("aria-label", paused ? "继续自动展映" : "暂停自动展映");
}

function toggleFeaturedPlayback() {
  if (prefersReducedMotion() || getFeaturedToys().length < 2) return;
  state.featuredManuallyPaused = !state.featuredManuallyPaused;
  updateFeaturedPlayback();
  if (!state.featuredManuallyPaused) restartFeaturedCarousel();
}

function clearFeatureLayers(layers) {
  layers.forEach(layer => {
    layer.removeAttribute("src");
    layer.dataset.src = "";
    layer.style.display = "none";
    layer.classList.remove("is-feature-active", "is-feature-incoming", "is-feature-retiring");
  });
  layers.forEach((layer, index) => layer.setAttribute("aria-hidden", String(index !== 0)));
}

function prepareFeatureImageElement(layer, src, alt) {
  if (!layer) return Promise.resolve();
  layer.style.display = "block";
  layer.alt = alt;
  layer.decoding = "async";
  if (layer.dataset.src === src && layer.complete && layer.naturalWidth) {
    return layer.decode?.().catch(() => {}) || Promise.resolve();
  }
  return new Promise(resolve => {
    let settled = false;
    const finish = async () => {
      if (settled) return;
      settled = true;
      layer.removeEventListener("load", finish);
      layer.removeEventListener("error", finish);
      if (layer.decode && layer.naturalWidth) await layer.decode().catch(() => {});
      resolve();
    };
    layer.addEventListener("load", finish);
    layer.addEventListener("error", finish);
    layer.dataset.src = src;
    layer.src = src;
    if (layer.complete) queueMicrotask(finish);
  });
}

function applyFeatureAsset(card, asset) {
  if (!asset) {
    card.style.removeProperty("--feature-rgb");
    card.style.removeProperty("--feature-title-rgb");
    card.style.removeProperty("--feature-accent-rgb");
    card.style.removeProperty("--feature-glow-rgb");
    card.style.removeProperty("--feature-backdrop");
    card.dataset.mediaShape = "portrait";
    return;
  }
  card.dataset.mediaShape = asset.shape;
  card.style.setProperty("--feature-backdrop", `url("${String(asset.backdropSrc || asset.src).replace(/"/g, "%22")}")`);
  applyFeatureToneVars(card, asset.tone);
}

function prepareFeatureAsset(src, backdropSrc = src) {
  if (!src) return Promise.resolve(null);
  const cacheKey = `${src}|${backdropSrc}`;
  if (state.featureAssetCache[cacheKey]) return Promise.resolve(state.featureAssetCache[cacheKey]);
  if (state.featureAssetPromises[cacheKey]) return state.featureAssetPromises[cacheKey];
  const pending = new Promise(resolve => {
    const img = new Image();
    img.decoding = "async";
    img.onload = async () => {
      if (img.decode) await img.decode().catch(() => {});
      const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
      const shape = ratio >= 1.18 ? "landscape" : ratio <= .82 ? "portrait" : "square";
      let tone;
      try {
        const canvas = document.createElement("canvas");
        const size = 28;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, size, size);
        tone = extractFeatureTone(ctx.getImageData(0, 0, size, size).data);
      } catch {
        tone = defaultFeatureTone();
      }
      const asset = { src, backdropSrc, shape, tone };
      state.featureAssetCache[cacheKey] = asset;
      resolve(asset);
    };
    img.onerror = () => {
      const asset = { src, backdropSrc, shape: "portrait", tone: defaultFeatureTone() };
      state.featureAssetCache[cacheKey] = asset;
      resolve(asset);
    };
    img.src = backdropSrc;
  }).finally(() => {
    delete state.featureAssetPromises[cacheKey];
  });
  state.featureAssetPromises[cacheKey] = pending;
  return pending;
}

function warmFeaturedNeighbors(featured, activeIndex) {
  window.clearTimeout(state.featuredWarmTimer);
  if (featured.length < 2) return;
  state.featuredWarmTimer = window.setTimeout(() => {
    [-1, 1].forEach(offset => {
      const toy = featured[(activeIndex + offset + featured.length) % featured.length];
      if (!toy?.cover_image) return;
      prepareFeatureAsset(
        toy.cover_url || `/media/${encodeURIComponent(toy.cover_image)}`,
        toy.cover_thumb_url || `/thumb/${encodeURIComponent(toy.cover_image)}`
      );
    });
  }, 120);
}

function applyFeatureToneVars(card, tone) {
  const resolved = typeof tone === "string"
    ? { primary: tone, title: featureTitleRgb(tone), accent: featureAccentRgb(tone), glow: featureGlowRgb(tone) }
    : { ...defaultFeatureTone(), ...tone };
  card.style.setProperty("--feature-rgb", resolved.primary);
  card.style.setProperty("--feature-title-rgb", resolved.title || featureTitleRgb(resolved.primary));
  card.style.setProperty("--feature-accent-rgb", resolved.accent || featureAccentRgb(resolved.primary));
  card.style.setProperty("--feature-glow-rgb", resolved.glow || featureGlowRgb(resolved.primary));
  const gallery = $("admireOverview");
  if (gallery) {
    gallery.style.setProperty("--feature-rgb", resolved.primary);
    gallery.style.setProperty("--feature-title-rgb", resolved.title || featureTitleRgb(resolved.primary));
    gallery.style.setProperty("--feature-accent-rgb", resolved.accent || featureAccentRgb(resolved.primary));
    gallery.style.setProperty("--feature-glow-rgb", resolved.glow || featureGlowRgb(resolved.primary));
  }
}

function defaultFeatureTone() {
  return {
    primary: "83 109 254",
    title: "33 78 188",
    accent: "37 201 192",
    glow: "105 132 255"
  };
}

function extractFeatureTone(data) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 24) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    const light = (max + min) / 2;
    if (light < 28 || light > 238 || chroma < 24) continue;
    const [h, s, l] = rgbToHsl(r, g, b);
    if (s < 0.16) continue;
    const key = [r, g, b].map(value => Math.round(value / 24) * 24).join(" ");
    const current = bins.get(key) || { rgb: [r, g, b], count: 0, saturation: 0, lightness: 0, hue: h };
    current.count += 1;
    current.saturation += s;
    current.lightness += l;
    bins.set(key, current);
  }
  const candidates = [...bins.values()].map(item => {
    const s = item.saturation / item.count;
    const l = item.lightness / item.count;
    const lightBalance = 1 - Math.min(1, Math.abs(l - 0.52) / 0.52);
    return {
      ...item,
      s,
      l,
      score: s * 150 + lightBalance * 44 + Math.min(42, item.count * 1.8)
    };
  }).sort((a, b) => b.score - a.score);
  const primaryCandidate = candidates[0];
  if (!primaryCandidate) return defaultFeatureTone();
  const accentCandidate = candidates.find(item =>
    hueDistance(item.hue, primaryCandidate.hue) > 0.12 && item.count >= Math.max(1, primaryCandidate.count * 0.18)
  ) || candidates[1] || primaryCandidate;
  const primary = primaryCandidate.rgb.join(" ");
  const accent = featureAccentRgb(accentCandidate.rgb.join(" "));
  return {
    primary,
    title: featureTitleRgb(primary),
    accent,
    glow: featureGlowRgb(accentCandidate.rgb.join(" "))
  };
}

function hueDistance(a, b) {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1 - diff);
}

function featureTitleRgb(rgbText) {
  const [r, g, b] = String(rgbText).split(/\s+/).map(Number);
  if ([r, g, b].some(Number.isNaN)) return "150 190 255";
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToRgb(
    h,
    Math.min(0.92, Math.max(0.58, s + 0.2)),
    Math.min(0.8, Math.max(0.66, l + 0.2))
  ).join(" ");
}

function featureAccentRgb(rgbText) {
  const [r, g, b] = String(rgbText).split(/\s+/).map(Number);
  if ([r, g, b].some(Number.isNaN)) return "37 201 192";
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToRgb(h, Math.min(0.92, Math.max(0.58, s + 0.24)), Math.min(0.58, Math.max(0.44, l + 0.12))).join(" ");
}

function featureGlowRgb(rgbText) {
  const [r, g, b] = String(rgbText).split(/\s+/).map(Number);
  if ([r, g, b].some(Number.isNaN)) return "83 109 254";
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToRgb(h, Math.min(0.9, Math.max(0.5, s + 0.2)), Math.min(0.68, Math.max(0.46, l + 0.14))).join(" ");
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (s === 0) {
    const value = Math.round(l * 255);
    return [value, value, value];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
  ];
}

function getFeaturedToys() {
  const curated = state.curated_lists.find(item => item.id === state.featuredSource);
  const items = curated
    ? curationToys(curated).filter(toy => toy?.cover_image)
    : state.toys.filter(x => x.cover_image);
  const key = `${state.featuredSource}|${curationCategories(curated).join(",")}|${items.map(x => `${x.id}:${x.cover_image}`).join("|")}`;
  if (state.featuredKey !== key) {
    state.featuredKey = key;
    state.featuredOrder = shuffle(items.map(x => x.id));
    state.featuredIndex = 0;
  }
  return state.featuredOrder
    .map(id => state.toys.find(x => x.id === id))
    .filter(x => x?.cover_image);
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

async function openLogModal() {
  openModal("logModal", "#refreshLogs");
  $("logList").innerHTML = `<div class="empty-list">正在读取日志...</div>`;
  try {
    await loadLogs();
  } catch (error) {
    $("logList").innerHTML = `<div class="empty-list">日志读取失败：${escapeHtml(error.message || "请稍后重试")}</div>`;
  }
}

async function loadLogs() {
  const params = new URLSearchParams({ limit: "180" });
  if ($("logSearch")?.value.trim()) params.set("q", $("logSearch").value.trim());
  if ($("logAreaFilter")?.value) params.set("area", $("logAreaFilter").value);
  if ($("logActionFilter")?.value) params.set("action", $("logActionFilter").value);
  const data = await api(`/api/logs?${params}`);
  state.logs = data.logs || [];
  const areas = unique(state.logs.map(log => log.area));
  const actions = unique(state.logs.map(log => log.action));
  if ($("logAreaFilter").options.length <= 1) $("logAreaFilter").innerHTML = `<option value="">全部区域</option>${areas.map(value => `<option>${escapeHtml(value)}</option>`).join("")}`;
  if ($("logActionFilter").options.length <= 1) $("logActionFilter").innerHTML = `<option value="">全部操作</option>${actions.map(value => `<option>${escapeHtml(value)}</option>`).join("")}`;
  renderLogs();
}

function renderLogs() {
  $("logList").innerHTML = state.logs.length
    ? state.logs.map(log => `
      <article class="log-item${log.entity_type === "toy" ? " is-linked" : ""}" ${log.entity_type === "toy" && log.target_exists ? `data-log-toy="${escapeHtml(log.target_id)}" tabindex="0" role="button"` : ""}>
        <div class="log-badge">${escapeHtml(log.area || "记录")}</div>
        <div class="log-body">
          <div>
            <strong>${escapeHtml(log.action || "")}</strong>
            <span>${escapeHtml(log.target || "")}</span>
          </div>
          ${log.detail ? `<p>${escapeHtml(log.detail)}</p>` : ""}
          ${renderLogDiff(log.before, log.after)}
          ${log.entity_type === "toy" && !log.target_exists ? `<small class="log-missing">藏品已不存在</small>` : ""}
        </div>
        <time>${formatLogTime(log.created_at)}</time>
      </article>
    `).join("")
    : `<div class="empty-list">暂无操作日志</div>`;
  $("logList").querySelectorAll("[data-log-toy]").forEach(item => {
    const open = () => { closeModal("logModal"); openDetail(item.dataset.logToy); };
    item.addEventListener("click", open);
    item.addEventListener("keydown", event => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); open(); } });
  });
}

function renderLogDiff(before, after) {
  if (!before && !after) return "";
  const keys = unique([...Object.keys(before || {}), ...Object.keys(after || {})]).filter(key => !["updated_at", "created_at"].includes(key));
  const changed = keys.filter(key => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key])).slice(0, 6);
  return changed.length ? `<dl class="log-diff">${changed.map(key => `<div><dt>${escapeHtml(key)}</dt><dd><del>${escapeHtml(before?.[key] ?? "—")}</del><span>→</span><ins>${escapeHtml(after?.[key] ?? "—")}</ins></dd></div>`).join("")}</dl>` : "";
}

function formatLogTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).replace("T", " ");
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function openCurationModal() {
  if (state.curationEditingId !== "new" && !state.curated_lists.some(item => item.id === state.curationEditingId)) {
    state.curationEditingId = state.curated_lists[0]?.id || "new";
  }
  renderCurationModal();
  openModal("curationModal", "#curationName");
}

function curationCategories(curated) {
  if (!curated) return [];
  if (Array.isArray(curated.categories) && curated.categories.length) return [...new Set(curated.categories.filter(Boolean))];
  const legacyIds = new Set(curated.toy_ids || []);
  return unique(state.toys.filter(toy => legacyIds.has(toy.id)).map(toy => toy.category));
}

function curationToys(curated) {
  if (!curated) return [];
  const categories = new Set(curationCategories(curated));
  if (categories.size) return state.toys.filter(toy => categories.has(toy.category));
  const legacyIds = new Set(curated.toy_ids || []);
  return state.toys.filter(toy => legacyIds.has(toy.id));
}

function renderCurationModal() {
  const current = state.curationEditingId === "new" ? null : state.curated_lists.find(item => item.id === state.curationEditingId);
  const selected = new Set(curationCategories(current));
  const categoryCounts = countBy(state.toys, toy => toy.category || "未分类");
  const categories = Object.keys(categoryCounts).filter(name => name && name !== "未分类").sort((a, b) => categoryCounts[b] - categoryCounts[a] || a.localeCompare(b, "zh-Hans-CN"));

  $("curationList").innerHTML = state.curated_lists.length ? state.curated_lists.map(curated => `
    <button class="curation-nav-item${curated.id === state.curationEditingId ? " active" : ""}${curated.id === state.featuredSource ? " is-featured" : ""}" type="button" data-curation-id="${escapeHtml(curated.id)}">
      <strong>${escapeHtml(curated.name)}</strong>
      <small>${curationToys(curated).length} 件 · ${curationCategories(curated).join("、") || "尚未选择类型"}</small>
      ${curated.id === state.featuredSource ? `<em class="curation-live">正在展映</em>` : ""}
    </button>
  `).join("") : `<p class="curation-nav-empty">还没有专题方案</p>`;
  $("newCuration").classList.toggle("active", state.curationEditingId === "new");

  const selectedCount = state.toys.filter(toy => selected.has(toy.category)).length;
  $("curationEditor").innerHTML = `
    <form id="curationEditorForm" data-curation-id="${escapeHtml(current?.id || "new")}">
      <div class="curation-editor-heading">
        <div><span>${current ? "编辑专题" : "创建专题"}</span><h3>${escapeHtml(current?.name || "新的展映方案")}</h3></div>
        ${current ? `<button type="button" class="curation-delete" data-delete-curation>删除方案</button>` : ""}
      </div>
      <div class="curation-fields">
        <label><span>专题名称</span><input id="curationName" type="text" maxlength="80" value="${escapeHtml(current?.name || "")}" placeholder="例如：高达专题"></label>
        <label><span>可选说明</span><input id="curationDescription" type="text" maxlength="160" value="${escapeHtml(current?.description || "")}" placeholder="这一组藏品的展映主题"></label>
      </div>
      <fieldset class="curation-types">
        <legend>包含玩具类型</legend>
        <p>选择一个或多个类型，新入库的同类型藏品会自动进入该专题。</p>
        <div class="curation-type-grid">
          ${categories.map(category => `
            <label class="curation-type-option">
              <input type="checkbox" name="curationCategory" value="${escapeHtml(category)}" ${selected.has(category) ? "checked" : ""}>
              <span class="curation-type-visual">${categoryPill(category)}<b>${categoryCounts[category]}</b></span>
            </label>
          `).join("") || `<div class="empty-list">展示柜还没有可用的玩具类型。</div>`}
        </div>
      </fieldset>
      <div class="curation-summary"><span>预计展映</span><strong id="curationEstimate">${selectedCount}</strong><small>件藏品</small></div>
      <div class="curation-actions">
        ${current ? `<button type="button" class="console-action console-action-secondary curation-play" data-play-curation>设为当前展映</button>` : ""}
        <button type="submit" class="console-action curation-save" ${categories.length ? "" : "disabled"}>${current ? "保存专题" : "创建专题"}</button>
      </div>
    </form>`;

  $("curationList").querySelectorAll("[data-curation-id]").forEach(button => button.addEventListener("click", () => {
    state.curationEditingId = button.dataset.curationId;
    renderCurationModal();
  }));
  const form = $("curationEditorForm");
  form.addEventListener("change", () => {
    const categories = new Set([...form.querySelectorAll("[name='curationCategory']:checked")].map(input => input.value));
    $("curationEstimate").textContent = state.toys.filter(toy => categories.has(toy.category)).length;
  });
  form.addEventListener("submit", saveCurationEditor);
  form.querySelector("[data-delete-curation]")?.addEventListener("click", deleteCurrentCuration);
  form.querySelector("[data-play-curation]")?.addEventListener("click", () => useCurationAsFeatured(current.id));
}

async function saveCurationEditor(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const listId = form.dataset.curationId;
  const name = $("curationName").value.trim();
  const categories = [...form.querySelectorAll("[name='curationCategory']:checked")].map(input => input.value);
  if (!name) return $("curationName").focus();
  if (!categories.length) {
    form.querySelector(".curation-types")?.focus?.();
    setSync("请至少选择一种玩具类型");
    return;
  }
  const payload = { name, description: $("curationDescription").value.trim(), categories };
  const result = listId === "new"
    ? await api("/api/curated-lists", { method: "POST", body: JSON.stringify(payload) })
    : await api(`/api/curated-lists/${encodeURIComponent(listId)}`, { method: "PATCH", body: JSON.stringify(payload) });
  const index = state.curated_lists.findIndex(item => item.id === result.list.id);
  if (index >= 0) state.curated_lists[index] = result.list;
  else state.curated_lists.unshift(result.list);
  state.curationEditingId = result.list.id;
  renderCurationModal();
  renderFeaturedSources();
  renderFeaturedToy();
  setSync(listId === "new" ? "专题已创建" : "专题已保存");
}

async function deleteCurrentCuration() {
  const listId = state.curationEditingId;
  const current = state.curated_lists.find(item => item.id === listId);
  if (!current || !await themedDialog({ title: "删除策展方案", message: "只删除专题规则，不会删除任何藏品。", confirmLabel: "删除", danger: true })) return;
  await api(`/api/curated-lists/${encodeURIComponent(listId)}`, { method: "DELETE" });
  state.curated_lists = state.curated_lists.filter(item => item.id !== listId);
  if (state.featuredSource === listId) {
    state.featuredSource = "all";
    try { localStorage.setItem("toyCabinetFeaturedSource", "all"); } catch {}
  }
  state.curationEditingId = state.curated_lists[0]?.id || "new";
  renderCurationModal();
  renderFeaturedSources();
  renderFeaturedToy();
}

function useCurationAsFeatured(listId) {
  state.featuredSource = listId;
  state.featuredKey = "";
  try { localStorage.setItem("toyCabinetFeaturedSource", listId); } catch {}
  renderFeaturedSources();
  renderFeaturedToy();
  closeModal("curationModal");
  activateTab("dashboard");
  setSync("已切换展映序列");
}

function startFeaturedCarousel() {
  if (state.featuredTimer) clearInterval(state.featuredTimer);
  state.featuredTimer = setInterval(() => {
    const featured = getFeaturedToys();
    if (featured.length < 2 || document.hidden || document.querySelector(".modal:not(.hidden)") || prefersReducedMotion() || state.featuredPaused || state.featuredManuallyPaused || state.overviewMode !== "admire" || document.body.dataset.activeView !== "dashboard") return;
    state.featuredIndex = (state.featuredIndex + 1) % featured.length;
    if (state.featuredIndex === 0) {
      state.featuredOrder = shuffle(featured.map(x => x.id));
    }
    renderFeaturedToy();
  }, 8000);
  updateFeaturedPlayback();
}

function openFeaturedDetail() {
  const id = $("featuredOpenDetail").dataset.toyId;
  if (id) openDetail(id);
}

async function toggleFeaturedFullscreen() {
  const panel = $("admireOverview");
  if (!document.fullscreenElement) {
    if (!panel.requestFullscreen) return setSync("当前浏览器不支持全屏展映");
    try {
      await panel.requestFullscreen();
    } catch (error) {
      setSync("无法进入全屏展映");
    }
  } else {
    await document.exitFullscreen();
  }
}

function setupFeaturedStage() {
  const card = $("featuredCard");
  if (!card) return;
  card.addEventListener("mouseenter", () => {
    state.featuredPaused = true;
    card.classList.add("is-inspecting");
  });
  card.addEventListener("mouseleave", () => {
    state.featuredPaused = false;
    card.classList.remove("is-inspecting");
  });
  card.addEventListener("focusin", () => {
    state.featuredPaused = true;
    card.classList.add("is-inspecting");
  });
  card.addEventListener("focusout", () => {
    state.featuredPaused = false;
    card.classList.remove("is-inspecting");
  });
  card.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    showFeaturedIndex(state.featuredIndex + step, true);
  });
}

function healthItem(label, value, total, note, action = "") {
  const pct = total ? Math.min(100, Math.round(Number(value || 0) / total * 100)) : 0;
  const tone = value ? "warn" : "good";
  return `
    <button class="health-item ${tone}" type="button" data-dashboard-action="${escapeHtml(action)}">
      <div><span>${label}</span><strong>${value}</strong></div>
      <i><em style="width:${pct}%"></em></i>
      <small>${note}</small>
    </button>`;
}

function renderBars(id, data, total, limit = 6, badgeFn = null, action = "") {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]).slice(0, limit);
  $(id).innerHTML = entries.length ? entries.map(([name, count]) => {
    const pct = total ? Math.round(count / total * 100) : 0;
    const badge = badgeFn ? badgeFn(name) : "";
    const tag = action ? "button" : "div";
    const attributes = action ? ` type="button" data-dashboard-action="${action}:${escapeHtml(name)}"` : "";
    return `<${tag} class="bar-row"${attributes}>
      <div><span>${badge}${escapeHtml(name)}</span><b>${count}</b></div>
      <i><em style="width:${pct}%"></em></i>
    </${tag}>`;
  }).join("") : `<div class="empty-compact">暂无数据</div>`;
}

function renderFilters() {
  fillSelect("categoryFilter", "全部分类", unique(state.toys.map(x => x.category)));
  fillSelect("platformFilter", "全部平台", unique(state.toys.map(x => x.platform)));
  if (!state.cabinetPreferencesApplied) {
    const saved = state.cabinetPreferences || {};
    $("search").value = typeof saved.search === "string" ? saved.search : "";
    if ([...$("categoryFilter").options].some(option => option.value === saved.category)) $("categoryFilter").value = saved.category;
    if ([...$("platformFilter").options].some(option => option.value === saved.platform)) $("platformFilter").value = saved.platform;
    if ([...$("sortBy").options].some(option => option.value === saved.sort)) $("sortBy").value = saved.sort;
    state.cabinetPreferencesApplied = true;
  }
}

function fillSelect(id, first, options) {
  const el = $(id);
  const current = el.value || "All";
  el.innerHTML = `<option value="All">${first}</option>` + options.map(x => `<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join("");
  el.value = [...options, "All"].includes(current) ? current : "All";
  refreshCustomSelect(el);
}

function enhanceSelects() {
  document.querySelectorAll("select:not([data-native-select])").forEach(select => {
    if (!select.dataset.enhanced) {
      const custom = document.createElement("div");
      custom.className = "custom-select";
      custom.innerHTML = `
        <button class="custom-select-trigger" type="button" aria-haspopup="listbox" aria-expanded="false">
          <span></span><i aria-hidden="true"></i>
        </button>
        <div class="custom-select-menu" role="listbox"></div>
      `;
      select.classList.add("native-select");
      select.dataset.enhanced = "true";
      select.insertAdjacentElement("afterend", custom);

      const triggerButton = custom.querySelector(".custom-select-trigger");
      const menu = custom.querySelector(".custom-select-menu");
      menu.id = `${select.id || `select-${Math.random().toString(16).slice(2)}`}-listbox`;
      triggerButton.setAttribute("aria-controls", menu.id);
      triggerButton.addEventListener("click", event => {
        event.stopPropagation();
        const isOpen = custom.classList.contains("open");
        closeCustomSelects();
        if (!isOpen) {
          custom.classList.add("open");
          triggerButton.setAttribute("aria-expanded", "true");
        }
      });
      triggerButton.addEventListener("keydown", event => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        closeCustomSelects();
        custom.classList.add("open");
        triggerButton.setAttribute("aria-expanded", "true");
        const options = [...custom.querySelectorAll(".custom-select-option")];
        const selectedIndex = Math.max(0, options.findIndex(option => option.classList.contains("selected")));
        const index = event.key === "End" ? options.length - 1 : event.key === "ArrowUp" ? Math.max(0, selectedIndex - 1) : event.key === "ArrowDown" ? Math.min(options.length - 1, selectedIndex + 1) : 0;
        options[index]?.focus();
      });
    }
    refreshCustomSelect(select);
  });
}

function refreshCustomSelect(select) {
  const custom = select.nextElementSibling?.classList?.contains("custom-select") ? select.nextElementSibling : null;
  if (!custom) return;
  const trigger = custom.querySelector(".custom-select-trigger span");
  const menu = custom.querySelector(".custom-select-menu");
  const selected = select.options[select.selectedIndex];
  trigger.innerHTML = selectOptionContent(select, selected);
  menu.innerHTML = [...select.options].map(option => `
    <button class="custom-select-option${option.value === select.value ? " selected" : ""}" type="button" role="option" data-value="${escapeHtml(option.value)}" aria-selected="${option.value === select.value}">
      ${selectOptionContent(select, option)}
    </button>
  `).join("");
  menu.querySelectorAll(".custom-select-option").forEach(option => {
    option.addEventListener("click", event => {
      event.stopPropagation();
      select.value = option.dataset.value;
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
      refreshCustomSelect(select);
      closeCustomSelects();
    });
    option.addEventListener("keydown", event => {
      const options = [...menu.querySelectorAll(".custom-select-option")];
      const current = options.indexOf(option);
      let next = current;
      if (event.key === "ArrowDown") next = Math.min(options.length - 1, current + 1);
      else if (event.key === "ArrowUp") next = Math.max(0, current - 1);
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = options.length - 1;
      else if (event.key === "Escape") {
        event.preventDefault();
        closeCustomSelects();
        custom.querySelector(".custom-select-trigger").focus();
        return;
      } else return;
      event.preventDefault();
      options[next]?.focus();
    });
  });
}

function selectOptionContent(select, option) {
  const text = option?.textContent || "请选择";
  const value = option?.value || "";
  if (value === "__NEW__") return `<span class="option-plus">+</span><span>${escapeHtml(text.replace("+ ", ""))}</span>`;
  if (select.id.toLowerCase().includes("platform") && value && value !== "All") {
    return `${platformIcon(text)}<span>${escapeHtml(platformLabel(text))}</span>`;
  }
  if (select.id.toLowerCase().includes("category") && value && value !== "All") {
    return `${categoryPill(text)}`;
  }
  if (select.id === "supplyKind") {
    const cls = value === "part" ? "category-part" : "category-model";
    return `<span class="category-dot ${cls}"></span><span>${escapeHtml(text)}</span>`;
  }
  return `<span>${escapeHtml(text)}</span>`;
}

function closeCustomSelects() {
  document.querySelectorAll(".custom-select.open").forEach(custom => {
    custom.classList.remove("open");
    custom.querySelector(".custom-select-trigger")?.setAttribute("aria-expanded", "false");
  });
}

function renderDatalists() {
  $("platformOptions").innerHTML = unique(state.toys.map(x => x.platform)).map(x => `<option value="${escapeHtml(x)}"></option>`).join("");
  $("categoryOptions").innerHTML = unique(state.toys.map(x => x.category)).map(x => `<option value="${escapeHtml(x)}"></option>`).join("");
}

function filteredToys() {
  const kw = $("search").value.trim().toLowerCase();
  const category = $("categoryFilter").value;
  const platform = $("platformFilter").value;
  const sortBy = $("sortBy").value;
  let toys = [...state.toys];

  if (state.cabinetScope === "missingCover") toys = toys.filter(toy => !toy.cover_image);
  else if (state.cabinetScope === "incompleteData") toys = toys.filter(toy => !String(toy.purchased_on || "").trim() || Number(toy.price || 0) <= 0);
  else if (state.cabinetScope === "notInHangar") toys = toys.filter(toy => isModelToy(toy) && !getToyProgress(toy) && !toy.kanban_ignored);
  else if (state.cabinetScope === "recent30") {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    toys = toys.filter(toy => {
      const date = new Date(toy.purchased_on || "");
      return !Number.isNaN(date.getTime()) && date >= cutoff;
    });
  } else if (state.cabinetScope === "uncategorized") toys = toys.filter(toy => !String(toy.category || "").trim());
  else if (state.cabinetScope.startsWith("month:")) {
    const month = state.cabinetScope.slice(6);
    toys = toys.filter(toy => String(toy.purchased_on || "").slice(0, 7) === month);
  }

  if (kw) toys = toys.filter(x => [x.name, x.platform, x.category].join(" ").toLowerCase().includes(kw));
  if (category !== "All") toys = toys.filter(x => x.category === category);
  if (platform !== "All") toys = toys.filter(x => x.platform === platform);

  toys.sort((a, b) => {
    const pa = Number(a.price || 0);
    const pb = Number(b.price || 0);
    if (sortBy === "priceDesc") return pb - pa;
    if (sortBy === "priceAsc") return pa - pb;
    if (sortBy === "dateAsc") return String(a.purchased_on || "").localeCompare(String(b.purchased_on || ""));
    if (sortBy === "nameAsc") return String(a.name || "").localeCompare(String(b.name || ""), "zh-Hans-CN");
    return String(b.purchased_on || "").localeCompare(String(a.purchased_on || ""));
  });
  return toys;
}

function renderDensity() {
  document.querySelectorAll(".density").forEach(btn => btn.classList.toggle("active", btn.dataset.density === state.density));
  $("toyGrid").className = `toy-grid density-${state.density}`;
}

function renderCabinet() {
  const toys = filteredToys();
  const pageSize = getCabinetPageSize();
  const pages = Math.max(1, Math.ceil(toys.length / pageSize));
  state.page = Math.min(Math.max(1, state.page), pages);
  const start = (state.page - 1) * pageSize;
  const visible = toys.slice(start, start + pageSize);

  $("toyGrid").innerHTML = visible.map((toy, index) => toyCard(toy, index)).join("") || `<div class="empty-list">这里暂时没有匹配的玩具</div>`;
  $("pageInfo").textContent = `${state.page} / ${pages}，共 ${toys.length} 款`;
  $("prevPage").disabled = state.page <= 1;
  $("nextPage").disabled = state.page >= pages;
  bindToyCards($("toyGrid"));
  renderCabinetFilterSummary();
}

function cabinetScopeLabel(scope) {
  if (scope === "missingCover") return "缺封面";
  if (scope === "incompleteData") return "资料缺口";
  if (scope === "notInHangar") return "未入机库";
  if (scope === "recent30") return "近 30 天购入";
  if (scope === "uncategorized") return "未分类";
  if (scope.startsWith("month:")) return `${scope.slice(6)} 购入`;
  return "";
}

function renderCabinetFilterSummary() {
  const root = $("cabinetFilterSummary");
  if (!root) return;
  const labels = [];
  const scopeLabel = cabinetScopeLabel(state.cabinetScope);
  const search = $("search").value.trim();
  if (scopeLabel) labels.push(scopeLabel);
  if (search) labels.push(`搜索：${search}`);
  if ($("categoryFilter").value !== "All") labels.push(`分类：${$("categoryFilter").value}`);
  if ($("platformFilter").value !== "All") labels.push(`平台：${$("platformFilter").value}`);
  root.hidden = labels.length === 0;
  root.innerHTML = labels.length ? `
    <span>当前视图</span>
    ${labels.map(label => `<b>${escapeHtml(label)}</b>`).join("")}
    <button type="button" data-clear-cabinet-filters>清除筛选</button>` : "";
  root.querySelector("[data-clear-cabinet-filters]")?.addEventListener("click", clearCabinetFilters);
}

function clearCabinetFilters() {
  state.cabinetScope = "all";
  state.page = 1;
  $("search").value = "";
  $("categoryFilter").value = "All";
  $("platformFilter").value = "All";
  $("sortBy").value = "dateDesc";
  ["categoryFilter", "platformFilter", "sortBy"].forEach(id => refreshCustomSelect($(id)));
  saveCabinetPreferences();
  renderCabinet();
}

function openCabinetScope(scope = "all", { category = "All", platform = "All" } = {}) {
  state.cabinetScope = scope;
  state.page = 1;
  $("search").value = "";
  $("categoryFilter").value = [...$("categoryFilter").options].some(option => option.value === category) ? category : "All";
  $("platformFilter").value = [...$("platformFilter").options].some(option => option.value === platform) ? platform : "All";
  ["categoryFilter", "platformFilter"].forEach(id => refreshCustomSelect($(id)));
  saveCabinetPreferences();
  activateTab("cabinet");
  renderCabinet();
}

function getCabinetPageSize() {
  const grid = $("toyGrid");
  if (!$("cabinet").classList.contains("active")) return 48;
  const measuredWidth = grid.clientWidth || grid.parentElement?.clientWidth || 0;
  const width = window.innerWidth <= 560 ? Math.max(measuredWidth, window.innerWidth - 28) : Math.max(measuredWidth, 960);
  const gap = densityGaps[state.density] || densityGaps.medium;
  const minWidth = densityMinWidths[state.density] || densityMinWidths.medium;
  const columns = getCabinetColumnCount(grid, width, gap, minWidth);
  const rows = getCabinetVisibleRows(gap);
  return columns * rows;
}

function getCabinetColumnCount(grid, width, gap, minWidth) {
  const template = getComputedStyle(grid).gridTemplateColumns;
  if (template && template !== "none") {
    const columns = template.split(/\s+/).filter(Boolean).length;
    if (columns > 0) return columns;
  }
  return Math.max(1, Math.floor((width + gap) / (minWidth + gap)));
}

function getCabinetVisibleRows(gap) {
  const grid = $("toyGrid");
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 900;
  const gridTop = grid.getBoundingClientRect().top || 260;
  const pagerHeight = document.querySelector(".pager")?.getBoundingClientRect().height || 54;
  const reserved = pagerHeight + 48;
  const available = Math.max(360, viewportHeight - gridTop - reserved);
  const fallbackHeights = { large: 456, medium: 386, small: 308 };
  const measuredCard = grid.querySelector(".toy-card")?.getBoundingClientRect().height;
  const cardHeight = Math.max(220, measuredCard || fallbackHeights[state.density] || fallbackHeights.medium);
  const rows = Math.floor((available + gap) / (cardHeight + gap));
  const minimumRows = ({ large: 3, medium: 4, small: 5 })[state.density] || densityRows.medium;
  return Math.max(minimumRows, rows);
}

function bindToyCards(root) {
  root.querySelectorAll(".toy-card").forEach(card => {
    card.addEventListener("click", () => openDetail(card.dataset.id));
    card.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openDetail(card.dataset.id);
    });
    card.addEventListener("pointerenter", () => {
      root.classList.add("is-focusing");
      card.classList.add("is-focused");
    });
    card.addEventListener("pointermove", event => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--focus-x", `${event.clientX - rect.left}px`);
      card.style.setProperty("--focus-y", `${event.clientY - rect.top}px`);
    });
    card.addEventListener("pointerleave", () => {
      card.classList.remove("is-focused");
      root.classList.remove("is-focusing");
    });
  });
}

function toyCard(toy, index = null) {
  const image = toy.cover_image
    ? `<img src="/thumb/${encodeURIComponent(toy.cover_image)}" alt="${escapeHtml(toy.name)} 封面" loading="lazy" decoding="async">`
    : starPlaceholder(toy);
  const layoutClass = toyCardLayout(toy, index);
  return `
    <article class="toy-card interactive ${layoutClass}${toy.cover_image ? "" : " no-cover"}" data-id="${escapeHtml(toy.id)}" role="button" tabindex="0" aria-label="打开藏品：${escapeHtml(toy.name)}">
      <div class="cover">${toy.cover_image ? `<span class="cover-backdrop" style="background-image:url('/thumb/${encodeURIComponent(toy.cover_image)}')" aria-hidden="true"></span>` : ""}${image}</div>
      <div class="card-actions" aria-hidden="true">
        <span>${uiIcon("magnifying-glass")}</span>
        <span>${uiIcon("pencil-simple")}</span>
      </div>
      <div class="toy-body">
        <div class="toy-tags">
          ${toy.platform ? `<span class="platform-tag">${platformIcon(toy.platform)}<span>${escapeHtml(platformLabel(toy.platform))}</span></span>` : ""}
          ${toy.category ? categoryPill(toy.category) : ""}
        </div>
        <h3>${escapeHtml(toy.name)}</h3>
        <div class="toy-meta">
          <span>${escapeHtml((toy.purchased_on || "").slice(0, 7) || "未知")}</span>
          <strong>¥${escapeHtml(toy.price_text || toy.price || "0")}</strong>
        </div>
      </div>
    </article>`;
}

const starPlaceholderCatalog = [
  { accent: "117 218 255", core: "243 252 255", name: "蓝白恒星" },
  { accent: "151 169 255", core: "246 247 255", name: "青蓝恒星" },
  { accent: "255 213 157", core: "255 250 235", name: "暖白恒星" },
  { accent: "255 164 185", core: "255 241 246", name: "玫色恒星" },
  { accent: "176 238 224", core: "245 255 252", name: "青白恒星" }
];

function starPlaceholder(toy) {
  const seed = stableNumber(`${toy.id || ""}:${toy.name || ""}`);
  const star = starPlaceholderCatalog[seed % starPlaceholderCatalog.length];
  const duration = 7 + seed % 6;
  const x = 43 + seed % 15;
  const y = 35 + Math.floor(seed / 17) % 16;
  const angle = -18 + seed % 37;
  return `
    <div class="star-fallback" role="img" aria-label="${escapeHtml(toy.name)} 暂无封面，使用${star.name}标记"
      style="--star-accent:${star.accent};--star-core:${star.core};--star-duration:${duration}s;--star-orbit-duration:${duration * 3}s;--star-x:${x}%;--star-y:${y}%;--star-angle:${angle}deg">
      <span class="star-fallback-cluster" aria-hidden="true"></span>
      <span class="star-fallback-marker" aria-hidden="true"><i></i></span>
      <span class="star-fallback-copy"><b>暂无封面</b><small>点击进入详情补充图片</small></span>
    </div>`;
}

function toyCardLayout(toy, index = null) {
  return state.density === "large" && index === 0 ? "feature-card" : "";
}

function stableNumber(value) {
  return String(value || "").split("").reduce((sum, ch) => ((sum * 31) + ch.charCodeAt(0)) >>> 0, 7);
}

function renderKanban() {
  if (!$("progressMenu")?.classList.contains("hidden")) closeProgressMenu();
  const kw = $("progressSearch").value.trim().toLowerCase();
  renderProgressStatusOptions();
  const unbound = state.progress.filter(x => !x.toy_id).length;
  $("kanbanSummary").textContent = `${state.progress.length} 个机库项目${unbound ? `，${unbound} 个待绑定` : "，点击卡片可打开模型详情"}`;
  $("toggleOverdueProgress").classList.toggle("active", state.kanbanOverdueOnly);
  $("toggleOverdueProgress").setAttribute("aria-pressed", String(state.kanbanOverdueOnly));
  $("kanbanBoard").innerHTML = state.statuses.map((status, index) => {
    const items = state.progress
      .filter(x => x.status === status && (!kw || x.name.toLowerCase().includes(kw)))
      .filter(x => !state.kanbanOverdueOnly || progressDwellDays(x) > 30)
      .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
    return `
      <section class="kanban-column status-${index}" data-status="${escapeHtml(status)}">
        <header><small>${statusIcon(index)}</small><span>${escapeHtml(status)}</span><b>${items.length}</b></header>
        <div class="dropzone" data-status="${escapeHtml(status)}">${items.map(progressCard).join("")}</div>
      </section>`;
  }).join("");
  bindKanbanDrag();
}

function renderProgressStatusOptions() {
  const el = $("progressStatus");
  const current = el.value || "未拼装";
  el.innerHTML = state.statuses.map(status => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("");
  el.value = state.statuses.includes(current) ? current : "未拼装";
  refreshCustomSelect(el);
  const jump = $("kanbanColumnJump");
  if (jump) {
    const selected = state.kanbanFocusStatus || jump.value || state.statuses[0] || "";
    jump.innerHTML = state.statuses.map(status => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("");
    jump.value = state.statuses.includes(selected) ? selected : state.statuses[0] || "";
  }
}

function statusIcon(index) {
  const icons = ["clock-counter-clockwise", "package", "wrench", "sparkle", "drop", "check"];
  return uiIcon(icons[index] || "cube");
}

function progressCard(item) {
  const toy = getBoundToyForProgress(item);
  const image = toy?.cover_image ? `/thumb/${encodeURIComponent(toy.cover_image)}` : "";
  const bound = Boolean(toy);
  const grabbed = state.kanbanGrabbedId === item.id;
  return `
    <div class="progress-card interactive ${bound ? "is-bound" : "unbound"}${grabbed ? " is-grabbed" : ""}" draggable="${grabbed ? "false" : "true"}" data-id="${escapeHtml(item.id)}" tabindex="0" aria-grabbed="${grabbed}" aria-roledescription="可拖动的机库项目" aria-label="${escapeHtml(item.name)}，当前状态 ${escapeHtml(item.status)}">
      <div class="progress-thumb">${image ? `<img src="${image}" alt="${escapeHtml(item.name)} 封面" loading="lazy" decoding="async">` : `<span></span>`}</div>
      <div class="progress-copy">
        <strong>${escapeHtml(item.name)}</strong>
        <small>${bound ? `${platformLabel(toy.platform)}${toy.category ? ` · ${toy.category}` : ""}` : "未绑定 · 点击选择展示柜藏品"} · 停留 ${progressDwellDays(item)} 天</small>
      </div>
      <div class="progress-actions">
        <button class="progress-more" type="button" aria-haspopup="menu" aria-expanded="${state.progressMenuId === item.id}" aria-label="${escapeHtml(item.name)} 的更多操作">•••</button>
      </div>
    </div>`;
}

function progressDwellDays(item) {
  const date = new Date(item.updated_at || item.created_at || "");
  if (Number.isNaN(date.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
}

function bindKanbanDrag() {
  document.querySelectorAll(".progress-card").forEach(card => {
    card.querySelector(".progress-more")?.addEventListener("click", event => {
      event.stopPropagation();
      toggleProgressMenu(card.dataset.id, event.currentTarget);
    });
    card.addEventListener("click", event => {
      if (event.target.closest(".progress-more")) return;
      if (state.wasDragging) return;
      const item = state.progress.find(x => x.id === card.dataset.id);
      const toy = item ? getBoundToyForProgress(item) : null;
      if (toy) openDetail(toy.id);
      else openBindModal(card.dataset.id);
    });
    card.addEventListener("keydown", event => {
      if (event.target.closest("button")) return;
      handleKanbanKeyboard(event, card.dataset.id);
    });
    card.addEventListener("dragstart", event => {
      state.wasDragging = true;
      state.kanbanDragSnapshot = state.progress.map(entry => ({ ...entry }));
      card.classList.add("dragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", card.dataset.id);
      setTimeout(() => card.classList.add("drag-float"), 0);
    });
    card.addEventListener("dragend", () => {
      card.classList.remove("dragging", "drag-float");
      document.querySelectorAll(".dropzone.over").forEach(zone => zone.classList.remove("over"));
      syncStateFromDom();
      const previous = state.kanbanDragSnapshot;
      state.kanbanDragSnapshot = null;
      saveKanbanOrder();
      if (previous && JSON.stringify(previous.map(item => [item.id, item.status, item.sort_order])) !== JSON.stringify(state.progress.map(item => [item.id, item.status, item.sort_order]))) {
        if (state.pendingProgressMove?.timer) clearTimeout(state.pendingProgressMove.timer);
        state.pendingProgressMove = {
          kind: "reorder",
          previous,
          timer: window.setTimeout(() => {
            state.pendingProgressMove = null;
            $("undoToast").classList.add("hidden");
          }, 6500)
        };
        $("undoMessage").textContent = "已调整机库位置";
        $("undoToast").classList.remove("hidden");
        setSync("机库位置已保存，可撤销");
      }
      setTimeout(() => { state.wasDragging = false; }, 180);
    });
  });

  document.querySelectorAll(".dropzone").forEach(zone => {
    zone.addEventListener("dragenter", () => zone.classList.add("over"));
    zone.addEventListener("dragleave", event => {
      if (!zone.contains(event.relatedTarget)) zone.classList.remove("over");
    });
    zone.addEventListener("dragover", event => {
      event.preventDefault();
      moveDraggingInZone(zone, event.clientY);
    });
    zone.addEventListener("drop", event => {
      event.preventDefault();
      zone.classList.remove("over");
      const id = event.dataTransfer.getData("text/plain");
      const item = state.progress.find(x => x.id === id);
      if (item) item.status = zone.dataset.status;
      syncStateFromDom();
    });
  });

  document.querySelectorAll(".kanban-column").forEach(column => {
    column.addEventListener("dragover", event => {
      event.preventDefault();
      const zone = column.querySelector(".dropzone");
      if (!zone) return;
      zone.classList.add("over");
      moveDraggingInZone(zone, event.clientY);
    });
    column.addEventListener("drop", event => {
      event.preventDefault();
      const zone = column.querySelector(".dropzone");
      if (!zone) return;
      zone.classList.remove("over");
      const id = event.dataTransfer.getData("text/plain");
      const item = state.progress.find(x => x.id === id);
      if (item) item.status = zone.dataset.status;
      syncStateFromDom();
    });
  });
}

function announceKanban(message) {
  const live = $("kanbanLive");
  if (!live) return;
  live.textContent = "";
  requestAnimationFrame(() => { live.textContent = message; });
}

function focusKanbanCard(id) {
  requestAnimationFrame(() => document.querySelector(`.progress-card[data-id="${CSS.escape(id)}"]`)?.focus());
}

function normalizeKanbanOrder(status) {
  state.progress
    .filter(item => item.status === status)
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
    .forEach((item, index) => { item.sort_order = index; });
}

function handleKanbanKeyboard(event, id) {
  const item = state.progress.find(entry => entry.id === id);
  if (!item) return;
  const grabbed = state.kanbanGrabbedId === id;
  if (!grabbed) {
    if (event.key === " ") {
      event.preventDefault();
      closeProgressMenu();
      state.kanbanGrabbedId = id;
      state.kanbanGrabSnapshot = state.progress.map(entry => ({ ...entry }));
      renderKanban();
      focusKanbanCard(id);
      announceKanban(`已抓取${item.name}。使用方向键移动，回车放下，Escape 取消。`);
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    const toy = getBoundToyForProgress(item);
    if (toy) openDetail(toy.id);
    else openBindModal(id);
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    state.progress = state.kanbanGrabSnapshot || state.progress;
    state.kanbanGrabbedId = null;
    state.kanbanGrabSnapshot = null;
    renderKanban();
    focusKanbanCard(id);
    announceKanban(`已取消移动${item.name}。`);
    return;
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    state.kanbanGrabbedId = null;
    state.kanbanGrabSnapshot = null;
    renderKanban();
    focusKanbanCard(id);
    saveKanbanOrder();
    announceKanban(`已放下${item.name}，当前位置已保存。`);
    return;
  }
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault();

  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    const current = state.statuses.indexOf(item.status);
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextStatus = state.statuses[Math.max(0, Math.min(state.statuses.length - 1, current + delta))];
    if (nextStatus && nextStatus !== item.status) {
      const previousStatus = item.status;
      item.status = nextStatus;
      item.sort_order = state.progress.filter(entry => entry.status === nextStatus && entry.id !== id).length;
      normalizeKanbanOrder(previousStatus);
      normalizeKanbanOrder(nextStatus);
      announceKanban(`${item.name}已移动到${nextStatus}。`);
    }
  } else {
    const siblings = state.progress
      .filter(entry => entry.status === item.status)
      .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
    const current = siblings.findIndex(entry => entry.id === id);
    const target = Math.max(0, Math.min(siblings.length - 1, current + (event.key === "ArrowDown" ? 1 : -1)));
    if (target !== current) {
      [siblings[current], siblings[target]] = [siblings[target], siblings[current]];
      siblings.forEach((entry, index) => { entry.sort_order = index; });
      announceKanban(`${item.name}已移动到第${target + 1}位。`);
    }
  }
  renderKanban();
  focusKanbanCard(id);
}

function toggleProgressMenu(id, anchor) {
  if (state.progressMenuId === id && !$("progressMenu").classList.contains("hidden")) {
    closeProgressMenu({ restoreFocus: true });
    return;
  }
  const item = state.progress.find(entry => entry.id === id);
  if (!item) return;
  state.progressMenuId = id;
  const menu = $("progressMenu");
  $("progressMenuTitle").textContent = item.name;
  $("progressMoveOptions").innerHTML = state.statuses.map(status => `
    <button type="button" role="menuitemradio" aria-checked="${status === item.status}" data-status="${escapeHtml(status)}"${status === item.status ? " disabled" : ""}>${escapeHtml(status)}</button>
  `).join("");
  $("progressMoveOptions").querySelectorAll("[data-status]").forEach(button => {
    button.addEventListener("click", async () => {
      const status = button.dataset.status;
      closeProgressMenu();
      await moveProgressFromControl(id, status);
      announceKanban(`${item.name}已移动到${status}。`);
    });
  });
  $("progressBindAction").textContent = item.toy_id ? "更换绑定藏品" : "绑定展示柜藏品";
  $("progressBindAction").onclick = () => {
    closeProgressMenu();
    openBindModal(id);
  };
  $("progressHistoryAction").onclick = () => {
    closeProgressMenu();
    openProgressHistory(id);
  };
  $("progressDeleteAction").onclick = () => {
    closeProgressMenu();
    deleteProgress(id);
  };
  menu.classList.remove("hidden");
  document.querySelectorAll(".progress-more").forEach(button => button.setAttribute("aria-expanded", String(button === anchor)));
  const rect = anchor.getBoundingClientRect();
  const width = Math.min(292, window.innerWidth - 24);
  menu.style.width = `${width}px`;
  const menuHeight = Math.min(menu.scrollHeight || 360, window.innerHeight - 24);
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width));
  const top = rect.bottom + menuHeight + 12 <= window.innerHeight ? rect.bottom + 8 : Math.max(12, rect.top - menuHeight - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.querySelector("button:not(:disabled)")?.focus();
}

function closeProgressMenu({ restoreFocus = false } = {}) {
  const id = state.progressMenuId;
  state.progressMenuId = null;
  $("progressMenu")?.classList.add("hidden");
  document.querySelectorAll(".progress-more[aria-expanded='true']").forEach(button => button.setAttribute("aria-expanded", "false"));
  if (restoreFocus && id) document.querySelector(`.progress-card[data-id="${CSS.escape(id)}"] .progress-more`)?.focus();
}

function moveDraggingInZone(zone, y) {
  const dragging = document.querySelector(".progress-card.dragging");
  if (!dragging) return;
  const after = getDragAfterElement(zone, y);
  if (after == null) zone.appendChild(dragging);
  else zone.insertBefore(dragging, after);
}

async function deleteProgress(id) {
  if (!id) return;
  if (state.pendingProgressDelete) await commitPendingProgressDelete();
  const index = state.progress.findIndex(x => x.id === id);
  if (index < 0) return;
  const item = state.progress[index];
  state.progress.splice(index, 1);
  renderKanban();
  state.pendingProgressDelete = {
    id,
    item,
    index,
    timer: setTimeout(commitPendingProgressDelete, 6500)
  };
  $("undoMessage").textContent = `已从机库移除「${item.name}」`;
  $("undoToast").classList.remove("hidden");
  setSync("已移除，可撤销");
}

async function commitPendingProgressDelete() {
  const pending = state.pendingProgressDelete;
  if (!pending) return;
  clearTimeout(pending.timer);
  state.pendingProgressDelete = null;
  $("undoToast").classList.add("hidden");
  try {
    await api(`/api/progress/${encodeURIComponent(pending.id)}`, { method: "DELETE" });
  } catch (error) {
    state.progress.splice(Math.min(pending.index, state.progress.length), 0, pending.item);
    renderKanban();
    setSync("删除失败，请重试");
    return;
  }
  setSync("机库项已删除");
}

async function undoProgressDelete() {
  if (state.pendingProgressMove) {
    const pendingMove = state.pendingProgressMove;
    clearTimeout(pendingMove.timer);
    state.pendingProgressMove = null;
    if (pendingMove.kind === "reorder") {
      state.progress = pendingMove.previous.map(item => ({ ...item }));
      renderKanban();
      $("undoToast").classList.add("hidden");
      try {
        await api("/api/progress/reorder", {
          method: "POST",
          body: JSON.stringify({ columns: collectKanbanColumns() })
        });
        setSync("已撤销机库位置调整");
      } catch (error) {
        setSync("撤销失败，请刷新后重试");
      }
      return;
    }
    const item = state.progress.find(entry => entry.id === pendingMove.id);
    if (item) item.status = pendingMove.previous;
    renderKanban();
    $("undoToast").classList.add("hidden");
    try {
      await api(`/api/progress/${encodeURIComponent(pendingMove.id)}`, { method: "PATCH", body: JSON.stringify({ status: pendingMove.previous }) });
      setSync("已撤销机库移动");
    } catch (error) {
      if (item) item.status = pendingMove.status;
      renderKanban();
      setSync("撤销失败");
    }
    return;
  }
  const pending = state.pendingProgressDelete;
  if (!pending) return;
  clearTimeout(pending.timer);
  state.pendingProgressDelete = null;
  state.progress.splice(Math.min(pending.index, state.progress.length), 0, pending.item);
  $("undoToast").classList.add("hidden");
  renderKanban();
  setSync("已恢复机库项");
}

async function moveProgressFromControl(id, status) {
  const item = state.progress.find(x => x.id === id);
  if (!item || !state.statuses.includes(status) || item.status === status) return;
  const previous = item.status;
  item.status = status;
  renderKanban();
  setSync(`移动到${status}`, false);
  try {
    await api(`/api/progress/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    state.pendingProgressMove = { id, previous, status, timer: window.setTimeout(() => { state.pendingProgressMove = null; $("undoToast").classList.add("hidden"); }, 6500) };
    $("undoMessage").textContent = `已将「${item.name}」移动到${status}`;
    $("undoToast").classList.remove("hidden");
    setSync(`已移动到${status}，可撤销`);
  } catch (error) {
    item.status = previous;
    renderKanban();
    setSync(`移动失败：${error.message}`);
  }
}

async function openProgressHistory(id) {
  const data = await api(`/api/progress/${encodeURIComponent(id)}/history`);
  $("progressHistoryTitle").textContent = `${data.item.name} · 状态历史`;
  $("progressHistoryList").innerHTML = data.history?.length ? data.history.map(item => `
    <article><time>${formatLogTime(item.changed_at)}</time><p><span>${escapeHtml(item.from_status || "加入机库")}</span><b>→</b><strong>${escapeHtml(item.to_status)}</strong></p></article>
  `).join("") : `<div class="empty-list">暂无状态变更</div>`;
  openModal("progressHistoryModal", "#closeProgressHistory");
}

function findToyForProgress(item) {
  if (!item?.toy_id) return null;
  return state.toys.find(x => x.id === item.toy_id) || null;
}

function getBoundToyForProgress(item) {
  if (!item?.toy_id) return null;
  return state.toys.find(x => x.id === item.toy_id) || null;
}

function compactText(value) {
  return normalizeText(value).replace(/[^\p{L}\p{N}]+/gu, "");
}

function toyBindScore(item, toy, query = "") {
  const source = compactText(item?.name);
  const target = compactText(toy?.name);
  const q = compactText(query);
  let score = 0;
  if (source && target && source === target) score += 120;
  else if (source && target && (source.includes(target) || target.includes(source))) score += 82;
  if (q) {
    const haystack = compactText([toy.name, toy.platform, toy.category].join(" "));
    if (haystack.includes(q)) score += 96;
    else score -= 28;
  }
  if (isModelToy(toy)) score += 8;
  if (toy.cover_image) score += 4;
  return score;
}

function openBindModal(progressId) {
  const item = state.progress.find(x => x.id === progressId);
  if (!item) return;
  state.bindTarget = progressId;
  $("bindSourceName").textContent = item.name;
  $("bindSearch").value = item.name || "";
  renderBindToyList();
  openModal("bindModal", "#bindSearch");
}

function closeBindModal() {
  state.bindTarget = null;
  closeModal("bindModal");
}

function renderBindToyList() {
  const item = state.progress.find(x => x.id === state.bindTarget);
  const query = $("bindSearch").value.trim();
  if (!item) {
    $("bindToyList").innerHTML = `<div class="empty-list">没有可绑定的机库项目</div>`;
    return;
  }
  const candidates = state.toys
    .map(toy => ({ toy, score: toyBindScore(item, toy, query) }))
    .filter(x => !query || x.score > 0)
    .sort((a, b) => b.score - a.score || String(a.toy.name).localeCompare(String(b.toy.name), "zh-Hans-CN"))
    .slice(0, 48);
  $("bindToyList").innerHTML = candidates.length ? candidates.map(({ toy, score }) => {
    const image = toy.cover_image ? `<img src="/thumb/${encodeURIComponent(toy.cover_image)}" alt="" loading="lazy" decoding="async">` : `<span></span>`;
    return `
      <button class="bind-card" type="button" data-toy-id="${escapeHtml(toy.id)}">
        <span class="bind-cover">${image}</span>
        <span class="bind-copy">
          <strong>${escapeHtml(toy.name)}</strong>
          <small>${[platformLabel(toy.platform), toy.category].filter(Boolean).join(" · ") || "展示柜藏品"}</small>
        </span>
        <em>${score >= 100 ? "最佳" : score >= 70 ? "相似" : "选择"}</em>
      </button>`;
  }).join("") : `<div class="empty-list">没有找到匹配项，换个关键词试试</div>`;
  $("bindToyList").querySelectorAll(".bind-card").forEach(card => {
    card.addEventListener("click", () => bindProgressToToy(card.dataset.toyId));
  });
}

async function bindProgressToToy(toyId) {
  const progressId = state.bindTarget;
  if (!progressId || !toyId) return;
  const previous = state.progress.map(x => ({ ...x }));
  const item = state.progress.find(x => x.id === progressId);
  const toy = state.toys.find(x => x.id === toyId);
  if (item && toy) {
    item.toy_id = toy.id;
    item.name = toy.name;
    renderKanban();
  }
  closeBindModal();
  setSync("绑定机库项目", false);
  try {
    const data = await api(`/api/progress/${encodeURIComponent(progressId)}/bind`, {
      method: "PATCH",
      body: JSON.stringify({ toy_id: toyId })
    });
    if (data.item) {
      const index = state.progress.findIndex(x => x.id === progressId);
      if (index >= 0) state.progress[index] = data.item;
    }
    renderKanban();
    setSync("机库项目已绑定");
  } catch (error) {
    state.progress = previous;
    renderKanban();
    setSync("绑定失败，请重试");
    throw error;
  }
}

function getDragAfterElement(container, y) {
  const elements = [...container.querySelectorAll(".progress-card:not(.dragging)")];
  return elements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) return { offset, element: child };
    return closest;
  }, { offset: Number.NEGATIVE_INFINITY }).element;
}

function syncStateFromDom() {
  const byId = Object.fromEntries(state.progress.map(x => [x.id, x]));
  document.querySelectorAll(".dropzone").forEach(zone => {
    [...zone.querySelectorAll(".progress-card")].forEach((card, index) => {
      const item = byId[card.dataset.id];
      if (item) {
        item.status = zone.dataset.status;
        item.sort_order = index;
      }
    });
  });
}

function collectKanbanColumns() {
  const columns = {};
  document.querySelectorAll(".dropzone").forEach(zone => {
    columns[zone.dataset.status] = [...zone.querySelectorAll(".progress-card")].map(x => x.dataset.id);
  });
  return columns;
}

let orderTimer = null;
function saveKanbanOrder() {
  syncStateFromDom();
  if (orderTimer) clearTimeout(orderTimer);
  setSync("保存排序", false);
  orderTimer = setTimeout(async () => {
    try {
      await api("/api/progress/reorder", {
        method: "POST",
        body: JSON.stringify({ columns: collectKanbanColumns() })
      });
      setSync("排序已保存");
    } catch (error) {
      setSync("排序保存失败");
      await load({ keepPage: true, quiet: true });
      activateTab("kanban");
    }
  }, 120);
}

function renderTools() {
  const allDrawerNames = unique([
    ...state.manual_drawers.map(x => x.folder),
    ...state.manuals.map(x => x.folder || "未分类")
  ]);
  const query = normalizeText(state.manualQuery);
  const matchingManuals = query ? state.manuals.filter(item => normalizeText(`${item.folder} ${item.name}`).includes(query)) : state.manuals;
  const matchedFolders = new Set(matchingManuals.map(item => item.folder || "未分类"));
  const drawerNames = query
    ? allDrawerNames.filter(folder => normalizeText(folder).includes(query) || matchedFolders.has(folder))
    : allDrawerNames;
  $("manualCount").textContent = `${state.manuals.length} 本`;
  $("manualSearchSummary").textContent = query ? `找到 ${matchingManuals.length} 本，共 ${state.manuals.length} 本` : `共 ${state.manuals.length} 本`;
  $("supplyCount").textContent = `${state.supplies.filter(x => x.kind === "water" || x.kind === "part").length} 项`;
  $("manualFolderSelect").innerHTML = allDrawerNames.map(folder => `<option value="${escapeHtml(folder)}">${escapeHtml(folder)}</option>`).join("") ||
    `<option value="默认抽屉">默认抽屉</option>`;

  const byFolder = groupBy(matchingManuals, x => x.folder || "未分类");
  $("manuals").innerHTML = drawerNames.map(folder => {
    const items = byFolder[folder] || [];
    return `
      <section class="drawer-card" data-folder="${escapeHtml(folder)}">
        <header>
          <span>${escapeHtml(folder)}</span>
          <div class="mini-actions">
            <b>${items.length}</b>
            <span class="row-actions">
              <button type="button" data-action="rename-drawer" data-folder="${escapeHtml(folder)}" title="重命名" aria-label="重命名">✎</button>
              <button type="button" data-action="delete-drawer" data-folder="${escapeHtml(folder)}" title="删除" aria-label="删除">×</button>
            </span>
          </div>
        </header>
        <div>${items.length ? items.slice(0, 24).map(x => `
          <p>
            <span></span>
            <em>${escapeHtml(x.name)}</em>
            <span class="row-actions">
              <button type="button" data-action="edit-manual" data-id="${x.id}" title="编辑" aria-label="编辑">✎</button>
              <button type="button" data-action="delete-manual" data-id="${x.id}" title="删除" aria-label="删除">×</button>
            </span>
          </p>`).join("") : `<p class="muted"><span></span><em>空抽屉</em></p>`}</div>
      </section>`;
  }).join("") || `<div class="empty-list">${query ? `没有找到“${escapeHtml(state.manualQuery)}”相关说明书 <button type="button" id="emptyClearManualSearch">清空搜索</button>` : "暂无说明书记录"}</div>`;
  $("emptyClearManualSearch")?.addEventListener("click", clearManualSearch);

  const water = state.supplies.filter(x => x.kind === "water");
  const parts = state.supplies.filter(x => x.kind === "part");
  $("supplies").innerHTML = `
    <section class="supply-card water-box"><header><span>水贴盒</span><b>${water.length}</b></header>${water.map(x => supplyRow(x)).join("") || `<p class="muted"><em>暂无</em></p>`}</section>
    <section class="supply-card part-box"><header><span>补件盒</span><b>${parts.length}</b></header>${parts.map(x => supplyRow(x)).join("") || `<p class="muted"><em>暂无</em></p>`}</section>
  `;
  bindToolActions();
}

function clearManualSearch() {
  state.manualQuery = "";
  $("manualSearch").value = "";
  renderTools();
  $("manualSearch").focus();
}

function supplyRow(item) {
  return `
    <p>
      <em>${escapeHtml(item.name)}</em>
      <span class="row-actions">
        <button type="button" data-action="edit-supply" data-id="${item.id}" title="编辑" aria-label="编辑">✎</button>
        <button type="button" data-action="delete-supply" data-id="${item.id}" title="删除" aria-label="删除">×</button>
      </span>
    </p>`;
}

function bindToolActions() {
  document.querySelectorAll("[data-action='rename-drawer']").forEach(btn => btn.addEventListener("click", () => renameManualDrawer(btn.dataset.folder)));
  document.querySelectorAll("[data-action='delete-drawer']").forEach(btn => btn.addEventListener("click", () => deleteManualDrawer(btn.dataset.folder)));
  document.querySelectorAll("[data-action='edit-manual']").forEach(btn => btn.addEventListener("click", () => editManual(Number(btn.dataset.id))));
  document.querySelectorAll("[data-action='delete-manual']").forEach(btn => btn.addEventListener("click", () => deleteManual(Number(btn.dataset.id))));
  document.querySelectorAll("[data-action='edit-supply']").forEach(btn => btn.addEventListener("click", () => editSupply(Number(btn.dataset.id))));
  document.querySelectorAll("[data-action='delete-supply']").forEach(btn => btn.addEventListener("click", () => deleteSupply(Number(btn.dataset.id))));
}

function openDetail(id, preferredUrl = "") {
  const toy = state.toys.find(x => x.id === id);
  if (!toy) return;
  state.selected = toy;
  renderDetailGallery(toy, preferredUrl);

  $("detailChips").innerHTML = [
    toy.platform ? `<span class="platform-tag detail-chip">${platformIcon(toy.platform)}<span>${escapeHtml(toy.platform)}</span></span>` : "",
    toy.category ? categoryPill(toy.category, "detail-chip") : ""
  ].join("");
  $("detailName").textContent = toy.name;
  const progress = getToyProgress(toy);
  const isModel = isModelToy(toy);
  $("detailMeta").innerHTML = `
    <dt>购入日期</dt><dd>${escapeHtml(toy.purchased_on || "未知")}</dd>
    <dt>价格</dt><dd>¥${escapeHtml(toy.price_text || toy.price || "0")}</dd>
    ${isModel ? `<dt>机库状态</dt><dd>${escapeHtml(progress?.status || (toy.kanban_ignored ? "成品" : "未加入"))}</dd>` : ""}
    <dt>图库</dt><dd>${getToyImages(toy).length} 张</dd>
  `;
  populatePlainSelect("editPlatform", unique(state.toys.map(x => x.platform)), toy.platform || "");
  populatePlainSelect("editCategory", unique(state.toys.map(x => x.category)), toy.category || "");
  $("editName").value = toy.name || "";
  $("editPrice").value = toy.price_text || toy.price || "";
  $("editDate").value = toy.purchased_on || "";
  $("notes").value = toy.notes || "";
  $("workflowSection").classList.toggle("hidden", !isModel);
  $("sendKanban").classList.toggle("active", Boolean(progress));
  $("ignoreKanban").classList.toggle("active", Boolean(!progress && toy.kanban_ignored));
  $("sendKanban").textContent = "加入机库";
  $("ignoreKanban").textContent = "成品";
  openModal("detailModal", "#closeModal");
  loadDetailChanges(toy.id);
}

function renderDetailGallery(toy, preferredUrl = "") {
  const images = getToyImages(toy);
  const active = images.find(image => image.url === preferredUrl) || images[0];
  setDetailImage(active?.url || "", active?.thumb_url || "");

  $("thumbStrip").innerHTML = images.map((x, index) => `
    <button type="button" class="gallery-thumb interactive ${x.url === active?.url ? "active" : ""}" data-url="${escapeHtml(x.url)}" data-thumb-url="${escapeHtml(x.thumb_url || "")}" aria-label="查看${escapeHtml(toy.name)}的第 ${index + 1} 张图片">
      <img src="/thumb/${encodeURIComponent(x.filename)}" alt="${escapeHtml(toy.name)}，图片 ${index + 1}" loading="lazy" decoding="async">
    </button>`).join("");
  $("thumbStrip").querySelectorAll(".gallery-thumb").forEach(btn => {
    btn.addEventListener("click", () => {
      $("thumbStrip").querySelectorAll(".gallery-thumb").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");
      setDetailImage(btn.dataset.url, btn.dataset.thumbUrl);
    });
  });
  $("galleryManager").innerHTML = images.map((image, index) => `
    <div class="gallery-manage-row${image.kind === "cover" ? " is-cover" : ""}" data-gallery-id="${image.id || ""}">
      <img src="${escapeHtml(image.thumb_url || image.url)}" alt=""><span>${image.kind === "cover" ? "当前封面" : `图库 ${index}`}</span>
      ${image.kind === "gallery" ? `<div><button type="button" data-gallery-move="up" ${index <= 1 ? "disabled" : ""} aria-label="上移">↑</button><button type="button" data-gallery-move="down" ${index === images.length - 1 ? "disabled" : ""} aria-label="下移">↓</button><button type="button" data-gallery-delete aria-label="删除">×</button></div>` : ""}
    </div>`).join("") || `<p class="muted">上传图片后可在这里排序。</p>`;
  bindGalleryManager(toy);
}

function updateOpenDetail(toy) {
  if (!toy || $("detailModal").classList.contains("hidden")) return;
  const images = getToyImages(toy);
  const progress = getToyProgress(toy);
  const isModel = isModelToy(toy);
  $("detailChips").innerHTML = [
    toy.platform ? `<span class="platform-tag detail-chip">${platformIcon(toy.platform)}<span>${escapeHtml(toy.platform)}</span></span>` : "",
    toy.category ? categoryPill(toy.category, "detail-chip") : ""
  ].join("");
  $("detailName").textContent = toy.name || "";
  $("editName").value = toy.name || "";
  $("detailMeta").innerHTML = `
    <dt>购入日期</dt><dd>${escapeHtml(toy.purchased_on || "未知")}</dd>
    <dt>价格</dt><dd>¥${escapeHtml(toy.price_text || toy.price || "0")}</dd>
    ${isModel ? `<dt>机库状态</dt><dd>${escapeHtml(progress?.status || (toy.kanban_ignored ? "成品" : "未加入"))}</dd>` : ""}
    <dt>图库</dt><dd>${images.length} 张</dd>
  `;
  $("workflowSection").classList.toggle("hidden", !isModel);
  $("sendKanban").classList.toggle("active", Boolean(progress));
  $("ignoreKanban").classList.toggle("active", Boolean(!progress && toy.kanban_ignored));
  $("sendKanban").textContent = "加入机库";
  $("ignoreKanban").textContent = "成品";
}

function getToyImages(toy) {
  return [
    ...(toy.cover_image ? [{ kind: "cover", filename: toy.cover_image, url: toy.cover_url || `/media/${encodeURIComponent(toy.cover_image)}`, thumb_url: toy.cover_thumb_url || `/thumb/${encodeURIComponent(toy.cover_image)}` }] : []),
    ...(toy.gallery || []).map(x => ({ kind: "gallery", id: x.id, filename: x.filename, url: x.url || `/media/${encodeURIComponent(x.filename)}`, thumb_url: x.thumb_url || `/thumb/${encodeURIComponent(x.filename)}` }))
  ];
}

async function setDetailImage(url, thumbUrl = "") {
  const token = ++state.detailImageToken;
  state.selectedImage = url;
  if (thumbUrl) $("stageBackdrop").style.backgroundImage = `url("${thumbUrl}")`;
  if (url) {
    const next = new Image();
    next.src = url;
    try { await next.decode?.(); } catch {}
    if (token !== state.detailImageToken) return;
  }
  $("detailImage").src = url;
  $("detailImage").alt = url && state.selected ? `${state.selected.name} 大图` : "";
  $("detailImage").style.display = url ? "block" : "none";
  $("emptyStage").style.display = url ? "none" : "grid";
  $("stageBackdrop").style.backgroundImage = url ? `url("${thumbUrl || url}")` : "none";
}

function bindGalleryManager(toy) {
  $("galleryManager").querySelectorAll("[data-gallery-move]").forEach(button => {
    button.addEventListener("click", async () => {
      const row = button.closest("[data-gallery-id]");
      const id = Number(row?.dataset.galleryId);
      const gallery = [...(toy.gallery || [])];
      const index = gallery.findIndex(image => Number(image.id) === id);
      const target = index + (button.dataset.galleryMove === "up" ? -1 : 1);
      if (index < 0 || target < 0 || target >= gallery.length) return;
      [gallery[index], gallery[target]] = [gallery[target], gallery[index]];
      setSync("保存图库排序", false);
      const result = await api(`/api/toys/${encodeURIComponent(toy.id)}/gallery/reorder`, {
        method: "POST",
        body: JSON.stringify({ image_ids: gallery.map(image => image.id) })
      });
      const updated = mergeToy(result.toy);
      renderDetailGallery(updated, state.selectedImage);
      setSync("图库排序已保存");
    });
  });
  $("galleryManager").querySelectorAll("[data-gallery-delete]").forEach(button => {
    button.addEventListener("click", async () => {
      const row = button.closest("[data-gallery-id]");
      const id = Number(row?.dataset.galleryId);
      const image = (toy.gallery || []).find(item => Number(item.id) === id);
      if (!image) return;
      const confirmed = await themedDialog({ title: "删除图库图片", message: "删除后不会自动恢复，是否继续？", confirmLabel: "删除", danger: true });
      if (!confirmed) return;
      const result = await api(`/api/toys/${encodeURIComponent(toy.id)}/gallery/${id}`, { method: "DELETE" });
      const updated = mergeToy(result.toy);
      const remaining = getToyImages(updated);
      const preferred = remaining.some(item => item.url === state.selectedImage) ? state.selectedImage : remaining[0]?.url || "";
      renderDetailGallery(updated, preferred);
      updateOpenDetail(updated);
      renderCabinet();
      setSync("图库图片已删除");
    });
  });
}

async function loadDetailChanges(toyId) {
  $("detailChanges").innerHTML = `<p class="muted">正在读取…</p>`;
  try {
    const data = await api(`/api/toys/${encodeURIComponent(toyId)}/changes?limit=8`);
    $("detailChanges").innerHTML = data.logs?.length ? data.logs.map(log => `
      <article><span>${escapeHtml(log.action)}</span><small>${formatLogTime(log.created_at)}</small>${log.detail ? `<p>${escapeHtml(log.detail)}</p>` : ""}</article>
    `).join("") : `<p class="muted">暂无变更记录</p>`;
  } catch (error) {
    $("detailChanges").innerHTML = `<p class="muted">暂时无法读取变更记录</p>`;
  }
}

function stepDetailImage(direction) {
  if ($("detailModal").classList.contains("hidden")) return;
  const thumbs = [...$("thumbStrip").querySelectorAll(".gallery-thumb")];
  if (thumbs.length < 2) return;
  const current = Math.max(0, thumbs.findIndex(x => x.classList.contains("active")));
  const next = (current + direction + thumbs.length) % thumbs.length;
  thumbs[next].click();
}

function getToyProgress(toy) {
  return state.progress.find(x => x.toy_id === toy.id);
}

function isModelToy(toy) {
  return normalizeText(toy?.category || "").includes("模型");
}

async function uploadFiles(input, type) {
  const toy = state.selected;
  if (!toy || !input.files.length) return;
  const label = input.closest("label");
  input.disabled = true;
  label?.setAttribute("aria-busy", "true");
  setSync("上传图片", false);
  let uploaded = 0;
  const failed = [];
  const originalSelected = state.selectedImage;
  const originalCover = toy.cover_url || (toy.cover_image ? `/media/${encodeURIComponent(toy.cover_image)}` : "");
  let updatedToy = toy;
  try {
    for (const file of input.files) {
      const form = new FormData();
      form.append("image", file);
      form.append("type", type);
      try {
        const result = await api(`/api/upload/${encodeURIComponent(toy.id)}`, { method: "POST", body: form });
        updatedToy = mergeToy(result.toy) || updatedToy;
        uploaded += 1;
      } catch (error) {
        failed.push(`${file.name}：${error.message}`);
      }
    }
    if (uploaded) {
      const preferred = type === "cover" && originalSelected === originalCover
        ? updatedToy.cover_url
        : originalSelected;
      renderDetailGallery(updatedToy, preferred);
      updateOpenDetail(updatedToy);
      renderDashboard();
      renderCabinet();
      loadDetailChanges(updatedToy.id);
    }
    setSync(failed.length ? `已上传 ${uploaded} 张；失败 ${failed.length} 张：${failed.join("；")}` : "图片已更新");
  } catch (error) {
    setSync(`上传失败：${error.message}`);
  } finally {
    input.value = "";
    input.disabled = false;
    label?.removeAttribute("aria-busy");
  }
}

function openCreateModal() {
  $("newToyName").value = "";
  setNewToyDate(localIsoDate(new Date()));
  $("newToyPrice").value = "";
  $("newToyNotes").value = "";
  $("newToyCover").value = "";
  $("newToyCoverPreview").innerHTML = `<span>封面预览</span>`;
  $("newToySimilar").textContent = "";
  populateCreateSelect("newToyPlatform", valuesByUsage("platform"), "选择平台");
  populateCreateSelect("newToyCategory", valuesByUsage("category"), "选择分类");
  toggleCustomFields();
  enhanceSelects();
  openModal("createModal", "#newToyName");
}

function updateNewToySimilarity() {
  const query = compactText($("newToyName").value);
  const matches = query ? state.toys.filter(toy => {
    const name = compactText(toy.name);
    return name === query || (query.length >= 3 && (name.includes(query) || query.includes(name)));
  }).slice(0, 4) : [];
  $("newToySimilar").innerHTML = matches.length
    ? `可能相似：${matches.map(toy => `<button type="button" data-similar-toy="${escapeHtml(toy.id)}">${escapeHtml(toy.name)}</button>`).join("、")}`
    : "";
  $("newToySimilar").querySelectorAll("[data-similar-toy]").forEach(button => button.addEventListener("click", () => {
    closeModal("createModal");
    openDetail(button.dataset.similarToy);
  }));
}

function previewNewToyCover(file) {
  const root = $("newToyCoverPreview");
  if (!file) {
    root.innerHTML = `<span>封面预览</span>`;
    return;
  }
  const url = URL.createObjectURL(file);
  root.innerHTML = `<img src="${url}" alt="待上传封面预览"><span>${escapeHtml(file.name)}</span>`;
  root.querySelector("img").addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
}

const newToyCalendarState = {
  year: new Date().getFullYear(),
  month: new Date().getMonth()
};

function localIsoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function setNewToyDate(value) {
  const date = parseIsoDate(value);
  $("newToyDate").value = date ? localIsoDate(date) : "";
  $("newToyDateText").textContent = date
    ? `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}`
    : "选择日期";
  $("newToyDateButton").classList.toggle("has-value", Boolean(date));
}

function populateCalendarYears(selectedYear) {
  const select = $("calendarYear");
  const currentYear = new Date().getFullYear();
  const firstYear = Math.min(1990, selectedYear);
  const lastYear = Math.max(currentYear + 5, selectedYear);
  select.innerHTML = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => {
    const year = firstYear + index;
    return `<option value="${year}">${year}年</option>`;
  }).join("");
  select.value = String(selectedYear);
}

function renderNewToyCalendar() {
  const { year, month } = newToyCalendarState;
  populateCalendarYears(year);
  $("calendarMonth").value = String(month);
  const selected = parseIsoDate($("newToyDate").value);
  const today = localIsoDate(new Date());
  const firstWeekday = new Date(year, month, 1).getDay();
  const dayCount = new Date(year, month + 1, 0).getDate();
  const blanks = Array.from({ length: firstWeekday }, () => `<span class="date-day-blank" aria-hidden="true"></span>`);
  const days = Array.from({ length: dayCount }, (_, index) => {
    const value = localIsoDate(new Date(year, month, index + 1));
    const isSelected = selected && value === localIsoDate(selected);
    const isToday = value === today;
    return `<button type="button" role="gridcell" data-date="${value}" aria-selected="${isSelected ? "true" : "false"}" class="date-day${isSelected ? " is-selected" : ""}${isToday ? " is-today" : ""}">${index + 1}</button>`;
  });
  $("calendarDays").innerHTML = [...blanks, ...days].join("");
}

function positionNewToyCalendar() {
  const calendar = $("newToyCalendar");
  const trigger = $("newToyDateButton");
  if (!calendar || !trigger) return;
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(356, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
  calendar.style.width = `${width}px`;
  calendar.style.left = `${left}px`;
  calendar.style.top = `${Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 430))}px`;
}

function openNewToyCalendar() {
  const selected = parseIsoDate($("newToyDate").value) || new Date();
  newToyCalendarState.year = selected.getFullYear();
  newToyCalendarState.month = selected.getMonth();
  renderNewToyCalendar();
  positionNewToyCalendar();
  const calendar = $("newToyCalendar");
  if (calendar.showPopover) {
    if (!calendar.matches(":popover-open")) calendar.showPopover();
  } else {
    calendar.classList.add("is-open");
  }
  $("newToyDateButton").setAttribute("aria-expanded", "true");
}

function closeNewToyCalendar() {
  const calendar = $("newToyCalendar");
  if (!calendar) return;
  if (calendar.hidePopover && calendar.matches(":popover-open")) calendar.hidePopover();
  calendar.classList.remove("is-open");
  $("newToyDateButton")?.setAttribute("aria-expanded", "false");
}

function changeCalendarMonth(offset) {
  const date = new Date(newToyCalendarState.year, newToyCalendarState.month + offset, 1);
  newToyCalendarState.year = date.getFullYear();
  newToyCalendarState.month = date.getMonth();
  renderNewToyCalendar();
}

function setupNewToyDatePicker() {
  $("calendarMonth").innerHTML = Array.from({ length: 12 }, (_, month) => `<option value="${month}">${month + 1}月</option>`).join("");
  $("newToyDateButton").addEventListener("click", () => {
    const calendar = $("newToyCalendar");
    const isOpen = calendar.matches?.(":popover-open") || calendar.classList.contains("is-open");
    if (isOpen) closeNewToyCalendar(); else openNewToyCalendar();
  });
  $("newToyCalendar").addEventListener("toggle", event => {
    $("newToyDateButton").setAttribute("aria-expanded", String(event.newState === "open"));
  });
  $("calendarPreviousMonth").addEventListener("click", () => changeCalendarMonth(-1));
  $("calendarNextMonth").addEventListener("click", () => changeCalendarMonth(1));
  $("calendarYear").addEventListener("change", event => {
    newToyCalendarState.year = Number(event.target.value);
    renderNewToyCalendar();
  });
  $("calendarMonth").addEventListener("change", event => {
    newToyCalendarState.month = Number(event.target.value);
    renderNewToyCalendar();
  });
  $("calendarDays").addEventListener("click", event => {
    const day = event.target.closest("[data-date]");
    if (!day) return;
    setNewToyDate(day.dataset.date);
    closeNewToyCalendar();
    $("newToyDateButton").focus();
  });
  $("calendarDays").addEventListener("keydown", event => {
    const day = event.target.closest("[data-date]");
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!day || offset === undefined) return;
    event.preventDefault();
    const next = parseIsoDate(day.dataset.date);
    next.setDate(next.getDate() + offset);
    newToyCalendarState.year = next.getFullYear();
    newToyCalendarState.month = next.getMonth();
    renderNewToyCalendar();
    requestAnimationFrame(() => $("calendarDays").querySelector(`[data-date="${localIsoDate(next)}"]`)?.focus());
  });
  $("calendarToday").addEventListener("click", () => {
    setNewToyDate(localIsoDate(new Date()));
    closeNewToyCalendar();
    $("newToyDateButton").focus();
  });
  $("calendarClear").addEventListener("click", () => {
    setNewToyDate("");
    closeNewToyCalendar();
    $("newToyDateButton").focus();
  });
}

function populateCreateSelect(id, values, label) {
  $(id).innerHTML = `<option value="">${label}</option>` +
    values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("") +
    `<option value="__NEW__">+ 新增</option>`;
  refreshCustomSelect($(id));
}

function populatePlainSelect(id, values, current) {
  const merged = unique([current, ...values]);
  $(id).innerHTML = `<option value="">未设置</option>` +
    merged.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  $(id).value = current;
  refreshCustomSelect($(id));
}

function toggleCustomFields() {
  $("newToyPlatformCustomWrap").classList.toggle("hidden", $("newToyPlatform").value !== "__NEW__");
  $("newToyCategoryCustomWrap").classList.toggle("hidden", $("newToyCategory").value !== "__NEW__");
}

async function saveNewToy() {
  const name = $("newToyName").value.trim();
  if (!name) {
    $("newToyName").focus();
    setSync("请先填写名称");
    return;
  }
  const platform = $("newToyPlatform").value === "__NEW__" ? $("newToyPlatformCustom").value.trim() : $("newToyPlatform").value;
  const category = $("newToyCategory").value === "__NEW__" ? $("newToyCategoryCustom").value.trim() : $("newToyCategory").value;
  const priceText = $("newToyPrice").value.trim();
  const payload = {
    name,
    platform,
    category,
    purchased_on: $("newToyDate").value,
    price_text: priceText,
    price: parsePrice(priceText),
    notes: $("newToyNotes").value.trim()
  };
  const button = $("saveCreateToy");
  setControlBusy(button, true, "保存中");
  setSync("录入新玩具", false);
  try {
    const created = await api("/api/toys", { method: "POST", body: JSON.stringify(payload) });
    let createdToy = mergeToy({ ...created.toy, gallery: [] });
    if (created.toy?.id && $("newToyCover").files.length) {
      const form = new FormData();
      form.append("image", $("newToyCover").files[0]);
      form.append("type", "cover");
      const uploaded = await api(`/api/upload/${encodeURIComponent(created.toy.id)}`, { method: "POST", body: form });
      createdToy = mergeToy(uploaded.toy) || createdToy;
    }
    closeModal("createModal");
    renderAll();
    if (createdToy?.id) openDetail(createdToy.id, createdToy.cover_url || "");
    setSync("已入库");
  } catch (error) {
    setSync(`入库失败：${error.message}`);
  } finally {
    setControlBusy(button, false);
  }
}

async function saveDetail() {
  const toy = state.selected;
  if (!toy) return;
  const name = $("editName").value.trim();
  if (!name) {
    $("editName").focus();
    setSync("请先填写名称");
    return;
  }
  const priceText = $("editPrice").value.trim();
  const payload = {
    name,
    price_text: priceText,
    price: parsePrice(priceText),
    purchased_on: $("editDate").value,
    platform: $("editPlatform").value.trim(),
    category: $("editCategory").value.trim()
  };
  const button = $("saveDetail");
  setControlBusy(button, true, "保存中");
  setSync("保存参数", false);
  try {
    const result = await api(`/api/toys/${encodeURIComponent(toy.id)}`, { method: "PATCH", body: JSON.stringify(payload) });
    Object.assign(toy, payload, result.toy || {});
    syncToyProgressNames(toy, result.progress);
    updateOpenDetail(toy);
    renderFilters();
    renderDatalists();
    renderDashboard();
    renderCabinet();
    renderKanban();
    setSync(result.synced_progress ? `参数已保存，机库同步 ${result.synced_progress} 项` : "参数已保存");
  } catch (error) {
    setSync(`保存失败：${error.message}`);
  } finally {
    setControlBusy(button, false);
  }
}

function syncToyProgressNames(toy, updatedProgress = null) {
  const updates = Array.isArray(updatedProgress) ? updatedProgress : null;
  if (updates) {
    updates.forEach(item => {
      const index = state.progress.findIndex(x => x.id === item.id);
      if (index >= 0) state.progress[index] = item;
    });
    return;
  }
  state.progress.forEach(item => {
    if (item.toy_id === toy.id) item.name = toy.name;
  });
}

async function batchUploadCovers(input) {
  if (!input.files.length) return;
  const form = new FormData();
  for (const file of input.files) form.append("images", file);
  const label = input.closest("label");
  input.disabled = true;
  label?.setAttribute("aria-busy", "true");
  setSync(`匹配 ${input.files.length} 张封面`, false);
  try {
    const result = await api("/api/batch-covers", { method: "POST", body: form });
    (result.matched_items || []).forEach(item => {
      const toy = state.toys.find(entry => entry.name === item.toy);
      if (!toy) return;
      toy.cover_image = item.filename;
      toy.cover_url = `/media/${encodeURIComponent(item.filename)}`;
      toy.cover_thumb_url = `/thumb/${encodeURIComponent(item.filename)}`;
    });
    renderDashboard();
    renderCabinet();
    setSync(`匹配完成：${result.matched} 成功，${result.skipped} 跳过${result.failed ? `，${result.failed} 失败` : ""}`);
  } catch (error) {
    setSync(`批量匹配失败：${error.message}`);
  } finally {
    input.value = "";
    input.disabled = false;
    label?.removeAttribute("aria-busy");
  }
}

async function addManualDrawer() {
  const folder = $("manualDrawerName").value.trim();
  if (!folder) return $("manualDrawerName").focus();
  await api("/api/manual-drawers", { method: "POST", body: JSON.stringify({ folder }) });
  $("manualDrawerName").value = "";
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("抽屉已新增");
}

async function addManual() {
  const folder = $("manualFolderSelect").value.trim();
  const name = $("manualName").value.trim();
  if (!folder || !name) return $("manualName").focus();
  await api("/api/manuals", { method: "POST", body: JSON.stringify({ folder, name }) });
  $("manualName").value = "";
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("说明书已新增");
}

async function addSupply() {
  const kind = $("supplyKind").value;
  const name = $("supplyName").value.trim();
  if (!name) return $("supplyName").focus();
  await api("/api/supplies", { method: "POST", body: JSON.stringify({ kind, name }) });
  $("supplyName").value = "";
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("资料已新增");
}

async function renameManualDrawer(folder) {
  const values = await themedDialog({ title: "重命名说明书抽屉", fields: [{ label: "抽屉名称", value: folder }] });
  const next = values?.[0];
  if (!next || next.trim() === folder) return;
  setSync("更新抽屉", false);
  await api(`/api/manual-drawers/${encodeURIComponent(folder)}`, {
    method: "PATCH",
    body: JSON.stringify({ folder: next.trim() })
  });
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("抽屉已更新");
}

async function deleteManualDrawer(folder) {
  if (!await themedDialog({ title: "删除说明书抽屉", message: `将删除「${folder}」及其中全部说明书。`, confirmLabel: "删除", danger: true })) return;
  setSync("删除抽屉", false);
  await api(`/api/manual-drawers/${encodeURIComponent(folder)}`, { method: "DELETE" });
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("抽屉已删除");
}

async function editManual(id) {
  const item = state.manuals.find(x => Number(x.id) === id);
  if (!item) return;
  const values = await themedDialog({ title: "编辑说明书", fields: [{ label: "说明书名称", value: item.name }, { label: "所在抽屉", value: item.folder || "默认抽屉" }] });
  const [name, folder] = values || [];
  if (!name || !folder) return;
  setSync("更新说明书", false);
  await api(`/api/manuals/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name: name.trim(), folder: folder.trim() })
  });
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("说明书已更新");
}

async function deleteManual(id) {
  const item = state.manuals.find(x => Number(x.id) === id);
  if (!item || !await themedDialog({ title: "删除说明书", message: `确认删除「${item.name}」？`, confirmLabel: "删除", danger: true })) return;
  setSync("删除说明书", false);
  await api(`/api/manuals/${id}`, { method: "DELETE" });
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("说明书已删除");
}

async function editSupply(id) {
  const item = state.supplies.find(x => Number(x.id) === id);
  if (!item) return;
  const values = await themedDialog({ title: "编辑水贴 / 补件", fields: [{ label: "名称", value: item.name }, { label: "位置（water 或 part）", value: item.kind }] });
  const [name, kind] = values || [];
  if (!name) return;
  if (!["water", "part"].includes(kind)) return setSync("位置只能是 water 或 part");
  setSync("更新资料", false);
  await api(`/api/supplies/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name: name.trim(), kind })
  });
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("资料已更新");
}

async function deleteSupply(id) {
  const item = state.supplies.find(x => Number(x.id) === id);
  if (!item || !await themedDialog({ title: "删除资料", message: `确认删除「${item.name}」？`, confirmLabel: "删除", danger: true })) return;
  setSync("删除资料", false);
  await api(`/api/supplies/${id}`, { method: "DELETE" });
  await load({ keepPage: true, quiet: true });
  activateTab("tools");
  setSync("资料已删除");
}

async function addProgress() {
  const name = $("progressName").value.trim();
  if (!name) return $("progressName").focus();
  setSync("加入机库", false);
  const result = await api("/api/progress", {
    method: "POST",
    body: JSON.stringify({ name, status: $("progressStatus").value || "未拼装" })
  });
  $("progressName").value = "";
  await load({ keepPage: true, quiet: true });
  activateTab("kanban");
  setSync(result.matched ? "已关联展示柜" : "已加入机库");
}

function platformIcon(name) {
  const icon = getPlatformIcon(name);
  return `<span class="platform-icon ${icon.cls}" aria-hidden="true"><img src="${icon.src}" alt="" loading="lazy"></span>`;
}

function uiIcon(name) {
  return `<img class="ui-icon" src="/static/icons/ui/${name}.svg" alt="" loading="lazy">`;
}

function platformLabel(name) {
  return getPlatformIcon(name).label || name;
}

function getPlatformIcon(name) {
  const key = normalizeText(name);
  return platformIcons.find(item => item.keys.some(k => key.includes(k))) ||
    { cls: "platform-other", label: name || "平台", src: "/static/icons/store.svg" };
}

const categoryPresentations = [
  { keys: ["数码宝贝", "digimon"], cls: "category-digimon", icon: "数码宝贝.svg" },
  { keys: ["宝可梦", "pokemon", "pokémon"], cls: "category-pokemon", icon: "宝可梦.svg" },
  { keys: ["模型", "高达", "拼装"], cls: "category-model", icon: "模型.svg" },
  { keys: ["手办", "景品", "公仔"], cls: "category-figure", icon: "手办.svg" },
  { keys: ["盲盒"], cls: "category-blind", icon: "盲盒.svg" },
  { keys: ["杂货"], cls: "category-goods", icon: "杂货.svg" },
  { keys: ["工具"], cls: "category-tool", icon: "工具.svg" },
  { keys: ["补件", "配件"], cls: "category-part", icon: "配件.svg" }
];

function getCategoryPresentation(name) {
  const key = normalizeText(name);
  return categoryPresentations.find(item => item.keys.some(alias => key.includes(alias))) || {
    cls: "category-other",
    icon: "sparkle.svg",
    fallback: true
  };
}

function categoryPill(name, extraClass = "") {
  const category = getCategoryPresentation(name);
  const iconSrc = category.fallback
    ? "/static/icons/ui/sparkle.svg"
    : `/static/icons/category/${encodeURIComponent(category.icon)}`;
  const className = ["category-pill", category.cls, extraClass].filter(Boolean).join(" ");
  return `<span class="${className}"><span class="category-icon" aria-hidden="true"><img src="${iconSrc}" alt="" loading="lazy"></span><span>${escapeHtml(name)}</span></span>`;
}

function categoryDot(name) {
  return `<span class="category-dot ${categoryClass(name)}"></span>`;
}

function categoryClass(name) {
  return getCategoryPresentation(name).cls;
}

function parsePrice(value) {
  const number = String(value || "").replace(/[^\d.]/g, "");
  return number ? Number(number) || 0 : 0;
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "zh-Hans-CN"));
}

function valuesByUsage(field) {
  const counts = countBy(state.toys, toy => String(toy[field] || "").trim());
  return unique(state.toys.map(toy => String(toy[field] || "").trim()))
    .sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
}

function countBy(items, fn) {
  return items.reduce((acc, item) => {
    const key = fn(item);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function groupBy(items, fn) {
  return items.reduce((acc, item) => {
    const key = fn(item);
    acc[key] ||= [];
    acc[key].push(item);
    return acc;
  }, {});
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

function handleDashboardAction(action) {
  const [kind, ...parts] = String(action || "").split(":");
  const value = parts.join(":");
  if (kind === "tab") activateTab(value);
  else if (kind === "cabinet") openCabinetScope(value || "all");
  else if (kind === "category") openCabinetScope(value === "未分类" ? "uncategorized" : "all", { category: value });
  else if (kind === "kanban") focusKanbanStatus(value);
}

function focusKanbanStatus(status) {
  state.kanbanFocusStatus = status;
  activateTab("kanban");
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const board = $("kanbanBoard");
    const column = [...board.querySelectorAll(".kanban-column")].find(item => item.dataset.status === status);
    if (!column) return;
    board.scrollTo({ left: Math.max(0, column.offsetLeft - 18), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    column.classList.add("is-targeted");
    window.setTimeout(() => column.classList.remove("is-targeted"), 1200);
  }));
}

function commandCatalog() {
  const commands = [
    { icon: "gauge", label: "打开总览", meta: "欣赏与管理模式", kind: "tab", value: "dashboard" },
    { icon: "squares-four", label: "打开展示柜", meta: "浏览全部藏品", kind: "tab", value: "cabinet" },
    { icon: "kanban", label: "打开机库", meta: "查看装配流程", kind: "tab", value: "kanban" },
    { icon: "archive", label: "打开资料库", meta: "说明书、水贴与补件", kind: "tab", value: "tools" },
    { icon: "plus", label: "录入新玩具", meta: "打开新增藏品表单", kind: "create", value: "" },
    { icon: "image", label: "查看缺封面藏品", meta: "进入展示柜筛选结果", kind: "scope", value: "missingCover" },
    { icon: "sparkle", label: "查看近 30 天购入", meta: "进入展示柜筛选结果", kind: "scope", value: "recent30" },
    { icon: "kanban", label: "查看未入机库模型", meta: "进入展示柜筛选结果", kind: "scope", value: "notInHangar" }
  ];
  return commands;
}

function renderCommandResults() {
  const root = $("commandResults");
  const query = normalizeText($("commandSearch").value);
  const commands = commandCatalog().filter(item => !query || normalizeText(`${item.label} ${item.meta}`).includes(query));
  const toys = query ? state.toys
    .filter(toy => normalizeText(`${toy.name} ${toy.platform} ${toy.category}`).includes(query))
    .slice(0, 8)
    .map(toy => ({ icon: "cube", label: toy.name, meta: [toy.platform, toy.category].filter(Boolean).join(" · ") || "藏品", kind: "toy", value: toy.id })) : [];
  const items = [...commands.slice(0, query ? 6 : 8), ...toys];
  root.innerHTML = items.length ? items.map((item, index) => `
    <button type="button" class="command-result" data-command-kind="${item.kind}" data-command-value="${escapeHtml(item.value)}" ${index === 0 ? "data-command-first" : ""}>
      <span class="command-result-icon">${uiIcon(item.icon)}</span>
      <span><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.meta)}</small></span>
      <kbd>↵</kbd>
    </button>`).join("") : `<div class="command-empty">没有匹配的藏品或操作</div>`;
}

function openCommandPalette() {
  if (!$("commandPalette").classList.contains("hidden")) return;
  $("commandSearch").value = "";
  renderCommandResults();
  openModal("commandPalette", "#commandSearch");
}

function closeCommandPalette() {
  closeModal("commandPalette");
}

function executeCommand(kind, value) {
  closeCommandPalette();
  if (kind === "tab") activateTab(value);
  else if (kind === "scope") openCabinetScope(value);
  else if (kind === "create") openCreateModal();
  else if (kind === "toy") openDetail(value);
}

function activateTab(name) {
  closeProgressMenu();
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.tab === name));
  document.querySelectorAll(".view").forEach(x => x.classList.toggle("active", x.id === name));
  document.body.dataset.activeView = name;
  $("overviewModeSwitch").hidden = name !== "dashboard";
  $("sideMetrics").classList.toggle("is-hidden", name !== "dashboard" || state.overviewMode === "admire");
  $("pageTitle").textContent = pageTitles[name] || "模型展示柜";
  $("pageSubtitle").textContent = pageSubtitles[name] || pageSubtitles.dashboard;
  if (location.hash.slice(1) !== name) history.replaceState(null, "", `#${name}`);
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  if (name === "cabinet") requestAnimationFrame(() => requestAnimationFrame(renderCabinet));
  if (name === "dashboard") applyOverviewMode(state.overviewMode, { persist: false });
}

document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => activateTab(tab.dataset.tab)));
document.querySelectorAll("[data-jump]").forEach(btn => btn.addEventListener("click", () => activateTab(btn.dataset.jump)));
document.querySelectorAll("[data-overview-mode]").forEach(button => {
  button.addEventListener("click", () => applyOverviewMode(button.dataset.overviewMode));
});
$("featuredPrevious").addEventListener("click", () => showFeaturedIndex(state.featuredIndex - 1, true));
$("featuredNext").addEventListener("click", () => showFeaturedIndex(state.featuredIndex + 1, true));
$("featuredPlayback").addEventListener("click", toggleFeaturedPlayback);
$("featuredSourceSelect").addEventListener("change", event => {
  state.featuredSource = event.target.value || "all";
  state.featuredKey = "";
  try { localStorage.setItem("toyCabinetFeaturedSource", state.featuredSource); } catch {}
  renderFeaturedToy();
  if (!$("curationModal").classList.contains("hidden")) renderCurationModal();
  restartFeaturedCarousel();
});
$("featuredOpenDetail").addEventListener("click", openFeaturedDetail);
$("featuredFullscreen").addEventListener("click", toggleFeaturedFullscreen);
$("undoAction").addEventListener("click", undoProgressDelete);
$("bootRetry").addEventListener("click", () => location.reload());
["search", "categoryFilter", "platformFilter", "sortBy"].forEach(id => {
  $(id).addEventListener("input", () => {
    state.page = 1;
    renderCabinet();
    saveCabinetPreferences();
  });
});
document.querySelectorAll(".density").forEach(btn => {
  btn.addEventListener("click", () => {
    state.density = btn.dataset.density;
    state.page = 1;
    renderDensity();
    renderCabinet();
    saveCabinetPreferences();
  });
});
$("progressSearch").addEventListener("input", renderKanban);
$("toggleOverdueProgress").addEventListener("click", () => { state.kanbanOverdueOnly = !state.kanbanOverdueOnly; renderKanban(); });
$("kanbanColumnJump").addEventListener("change", event => focusKanbanStatus(event.target.value));
$("prevPage").addEventListener("click", () => { state.page--; renderCabinet(); });
$("nextPage").addEventListener("click", () => { state.page++; renderCabinet(); });
$("closeModal").addEventListener("click", () => closeModal("detailModal"));
$("detailModal").addEventListener("click", event => {
  if (event.target === $("detailModal")) closeModal("detailModal");
});
$("detailImage").addEventListener("click", () => {
  if (state.selectedImage) window.open(state.selectedImage, "_blank", "noopener");
});
$("coverUpload").addEventListener("change", event => uploadFiles(event.target, "cover"));
$("galleryUpload").addEventListener("change", event => uploadFiles(event.target, "gallery"));
$("batchCoverUpload").addEventListener("change", event => batchUploadCovers(event.target));
$("notes").addEventListener("blur", async () => {
  if (!state.selected) return;
  state.selected.notes = $("notes").value;
  $("notes").setAttribute("aria-busy", "true");
  setSync("保存备注", false);
  try {
    await api(`/api/toys/${encodeURIComponent(state.selected.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ notes: state.selected.notes })
    });
    setSync("备注已保存");
  } catch (error) {
    setSync(`备注保存失败：${error.message}`);
  } finally {
    $("notes").removeAttribute("aria-busy");
  }
});
$("saveDetail").addEventListener("click", saveDetail);
$("sendKanban").addEventListener("click", async () => {
  if (!state.selected) return;
  if (!isModelToy(state.selected)) return;
  const id = state.selected.id;
  if (state.selected.kanban_ignored) {
    await api(`/api/toys/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ kanban_ignored: 0 })
    });
  }
  const result = await api(`/api/toys/${encodeURIComponent(id)}/send-to-kanban`, { method: "POST", body: "{}" });
  if (!state.progress.some(item => item.id === result.id)) {
    const timestamp = new Date().toISOString();
    state.progress.push({ id: result.id, toy_id: id, name: state.selected.name, status: "未拼装", sort_order: state.progress.filter(item => item.status === "未拼装").length, created_at: timestamp, updated_at: timestamp });
  }
  state.selected.kanban_ignored = false;
  renderKanban();
  updateOpenDetail(state.selected);
  setSync("已加入机库");
});
$("ignoreKanban").addEventListener("click", async () => {
  if (!state.selected) return;
  if (!isModelToy(state.selected)) return;
  const id = state.selected.id;
  const progress = getToyProgress(state.selected);
  const ignored = progress ? true : !state.selected.kanban_ignored;
  if (progress) {
    await api(`/api/progress/${encodeURIComponent(progress.id)}`, { method: "DELETE" });
  }
  const result = await api(`/api/toys/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ kanban_ignored: ignored ? 1 : 0 })
  });
  if (progress) state.progress = state.progress.filter(item => item.id !== progress.id);
  mergeToy(result.toy);
  renderKanban();
  updateOpenDetail(state.selected);
  setSync(ignored ? "已设为成品" : "已取消成品");
});
$("openCreateToy").addEventListener("click", openCreateModal);
$("closeCreateToy").addEventListener("click", () => closeModal("createModal"));
$("cancelCreateToy").addEventListener("click", () => closeModal("createModal"));
$("createModal").addEventListener("click", event => {
  if (event.target === $("createModal")) closeModal("createModal");
});
$("openLogBook").addEventListener("click", openLogModal);
$("closeLogModal").addEventListener("click", () => closeModal("logModal"));
$("refreshLogs").addEventListener("click", async () => {
  $("logList").innerHTML = `<div class="empty-list">正在读取日志...</div>`;
  try {
    await loadLogs();
  } catch (error) {
    $("logList").innerHTML = `<div class="empty-list">日志读取失败：${escapeHtml(error.message || "请稍后重试")}</div>`;
  }
});
["logAreaFilter", "logActionFilter"].forEach(id => $(id).addEventListener("change", loadLogs));
$("logSearch").addEventListener("input", () => {
  window.clearTimeout(window.__logSearchTimer);
  window.__logSearchTimer = window.setTimeout(loadLogs, 150);
});
$("logModal").addEventListener("click", event => {
  if (event.target === $("logModal")) closeModal("logModal");
});
$("closeBindModal").addEventListener("click", closeBindModal);
$("bindModal").addEventListener("click", event => {
  if (event.target === $("bindModal")) closeBindModal();
});
$("bindSearch").addEventListener("input", renderBindToyList);
$("newToyPlatform").addEventListener("change", toggleCustomFields);
$("newToyCategory").addEventListener("change", toggleCustomFields);
$("newToyName").addEventListener("input", updateNewToySimilarity);
$("newToyCover").addEventListener("change", event => previewNewToyCover(event.target.files[0]));
$("saveCreateToy").addEventListener("click", saveNewToy);
$("openCommandPalette").addEventListener("click", openCommandPalette);
$("closeCommandPalette").addEventListener("click", closeCommandPalette);
$("commandPalette").addEventListener("click", event => {
  if (event.target === $("commandPalette")) closeCommandPalette();
});
$("commandSearch").addEventListener("input", renderCommandResults);
$("commandSearch").addEventListener("keydown", event => {
  if (event.key !== "ArrowDown") return;
  const first = $("commandResults").querySelector("[data-command-first]");
  if (!first) return;
  event.preventDefault();
  first.focus();
});
$("commandResults").addEventListener("click", event => {
  const result = event.target.closest("[data-command-kind]");
  if (result) executeCommand(result.dataset.commandKind, result.dataset.commandValue);
});
$("commandResults").addEventListener("keydown", event => {
  const result = event.target.closest("[data-command-kind]");
  if (!result) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    executeCommand(result.dataset.commandKind, result.dataset.commandValue);
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const items = [...$("commandResults").querySelectorAll("[data-command-kind]")];
  const index = items.indexOf(result);
  const next = event.key === "ArrowDown" ? Math.min(items.length - 1, index + 1) : Math.max(0, index - 1);
  event.preventDefault();
  items[next]?.focus();
});
$("monthlySpendPrevious").addEventListener("click", () => {
  state.spendMonthOffset -= 1;
  renderMonthlySpend();
});
$("monthlySpendNext").addEventListener("click", () => {
  if (state.spendMonthOffset >= 0) return;
  state.spendMonthOffset += 1;
  renderMonthlySpend();
});
$("addManualDrawer").addEventListener("click", addManualDrawer);
$("addManual").addEventListener("click", addManual);
$("addSupply").addEventListener("click", addSupply);
$("addProgress").addEventListener("click", addProgress);
$("manualSearch").addEventListener("input", event => {
  window.clearTimeout(state.manualSearchTimer);
  state.manualSearchTimer = window.setTimeout(() => { state.manualQuery = event.target.value.trim(); renderTools(); }, 150);
});
$("manualSearch").addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); clearManualSearch(); } });
$("clearManualSearch").addEventListener("click", clearManualSearch);
$("toggleCuration").addEventListener("click", openCurationModal);
$("closeCuration").addEventListener("click", () => closeModal("curationModal"));
$("newCuration").addEventListener("click", () => { state.curationEditingId = "new"; renderCurationModal(); $("curationName")?.focus(); });
$("curationModal").addEventListener("click", event => { if (event.target === $("curationModal")) closeModal("curationModal"); });
$("closeProgressHistory").addEventListener("click", () => closeModal("progressHistoryModal"));
$("progressHistoryModal").addEventListener("click", event => { if (event.target === $("progressHistoryModal")) closeModal("progressHistoryModal"); });
$("dialogCancel").addEventListener("click", () => finishThemedDialog(null));
$("dialogModal").addEventListener("click", event => { if (event.target === $("dialogModal")) finishThemedDialog(null); });
$("dialogForm").addEventListener("submit", event => {
  event.preventDefault();
  const values = [...$("dialogFields").querySelectorAll("input")].map(input => input.value.trim());
  finishThemedDialog(values.length ? values : true);
});
$("manualDrawerName").addEventListener("keydown", event => { if (event.key === "Enter") addManualDrawer(); });
$("manualName").addEventListener("keydown", event => { if (event.key === "Enter") addManual(); });
$("supplyName").addEventListener("keydown", event => { if (event.key === "Enter") addSupply(); });
$("progressName").addEventListener("keydown", event => { if (event.key === "Enter") addProgress(); });
window.addEventListener("resize", () => {
  applyCosmicQuality();
  closeProgressMenu();
  if ($("newToyCalendar").matches?.(":popover-open") || $("newToyCalendar").classList.contains("is-open")) {
    positionNewToyCalendar();
  }
  clearTimeout(window.__cabinetResizeTimer);
  window.__cabinetResizeTimer = setTimeout(renderCabinet, 160);
});
window.addEventListener("beforeunload", saveCabinetPreferences);
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openCommandPalette();
    return;
  }
  trapModalFocus(event);
  if (event.defaultPrevented) return;
  if (event.key === "Escape") {
    if (!$("progressMenu").classList.contains("hidden")) {
      closeProgressMenu({ restoreFocus: true });
      return;
    }
    const activeModal = [...document.querySelectorAll(".modal:not(.hidden)")].pop();
    if (activeModal) {
      if (activeModal.id === "bindModal") state.bindTarget = null;
      if (activeModal.id === "dialogModal") finishThemedDialog(null);
      else closeModal(activeModal.id);
    }
    closeCustomSelects();
  }
  if (event.key === "ArrowLeft") stepDetailImage(-1);
  if (event.key === "ArrowRight") stepDetailImage(1);
});
document.addEventListener("click", event => {
  const dashboardAction = event.target.closest("[data-dashboard-action]");
  if (dashboardAction) handleDashboardAction(dashboardAction.dataset.dashboardAction);
  closeCustomSelects();
  if (!event.target.closest("#progressMenu, .progress-more")) closeProgressMenu();
});
document.addEventListener("fullscreenchange", () => {
  $("featuredFullscreen").textContent = document.fullscreenElement ? "退出全屏" : "全屏展映";
});
window.addEventListener("unhandledrejection", event => {
  event.preventDefault();
  setSync(`操作失败：${event.reason?.message || "请稍后重试"}`);
});

setupNewToyDatePicker();
state.overviewMode = loadOverviewMode();
try { state.featuredSource = localStorage.getItem("toyCabinetFeaturedSource") || "all"; } catch {}
state.cabinetPreferences = loadCabinetPreferences();
applySavedCabinetPreferences();
applyCosmicQuality();
load().then(() => {
  const hashTab = location.hash.slice(1);
  activateTab(pageTitles[hashTab] ? hashTab : "dashboard");
  setupFeaturedStage();
  startFeaturedCarousel();
  $("bootState").classList.add("hidden");
  const scheduleCosmos = window.requestIdleCallback || (callback => window.setTimeout(callback, 120));
  scheduleCosmos(loadCosmicBackground, { timeout: 1200 });
}).catch(err => {
  $("bootState").classList.add("is-error");
  $("bootTitle").textContent = "收藏展厅暂时无法打开";
  $("bootMessage").textContent = err.message || "请检查 NAS 服务后重试。";
  $("bootRetry").classList.remove("hidden");
});
