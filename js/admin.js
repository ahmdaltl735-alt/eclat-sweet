/* ============================================================
   لوحة المدير — إدارة المنتجات والإعدادات والنشر
   ============================================================ */
(function () {
  "use strict";

  const CFG = window.APP_CONFIG;
  const Shop = window.Shop;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const PUBLISH_DEFAULTS = {
    owner: "ahmdaltl735-alt",
    repo: "eclat-sweet",
    branch: "main",
    auto: true,
    remember: true,
    lastPublishedAt: 0,
    lastCommit: "",
    dirty: false
  };
  const AUTO_PUBLISH_DELAY = 60000;
  const PUBLISH_OWNER_ERROR = "اكتب اسم مستخدم GitHub فقط (مثل ahmdaltl735-alt) وليس البريد الإلكتروني.";

  const state = {
    tab: "products",
    editingId: null,
    editingImage: "",
    editingExtras: [],
    publish: {
      settings: { ...PUBLISH_DEFAULTS },
      token: "",
      dirty: false,
      running: false,
      timer: null,
      lastPublishedAt: 0,
      lastCommit: "",
      status: "idle",
      message: "",
      lastWarnAt: 0
    },
    reportSync: { readKey: "" },
    reportEntries: [],
    editingOrderId: null
  };

  let reportRenderSeq = 0;

  /* ============================ SHA-256 ============================ */
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const SHA256_H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);

  function sha256(message) {
    const bytes = new TextEncoder().encode(String(message));
    const bitLength = bytes.length * 8;
    const paddedLength = (((bytes.length + 9) + 63) >> 6) << 6;
    const data = new Uint8Array(paddedLength);
    data.set(bytes);
    data[bytes.length] = 0x80;
    const view = new DataView(data.buffer);
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
    view.setUint32(paddedLength - 4, bitLength >>> 0);

    const H = new Uint32Array(SHA256_H);
    const w = new Uint32Array(64);
    const rotr = (value, amount) => (value >>> amount) | (value << (32 - amount));

    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let index = 0; index < 16; index++) {
        w[index] = view.getUint32(offset + index * 4);
      }
      for (let index = 16; index < 64; index++) {
        const s0 = rotr(w[index - 15], 7) ^ rotr(w[index - 15], 18) ^ (w[index - 15] >>> 3);
        const s1 = rotr(w[index - 2], 17) ^ rotr(w[index - 2], 19) ^ (w[index - 2] >>> 10);
        w[index] = (w[index - 16] + s0 + w[index - 7] + s1) >>> 0;
      }

      let a = H[0];
      let b = H[1];
      let c = H[2];
      let d = H[3];
      let e = H[4];
      let f = H[5];
      let g = H[6];
      let h = H[7];

      for (let index = 0; index < 64; index++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[index] + w[index]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }

    return Array.from(H).map((value) => value.toString(16).padStart(8, "0")).join("");
  }

  /* ============================ أدوات ============================ */

  const escapeHtml = (value) =>
    String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));

  const readFileAsDataURL = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("تعذّر قراءة الملف"));
    reader.readAsDataURL(file);
  });

  const loadImage = (src) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("تعذّر تحميل الصورة"));
    image.src = src;
  });

  let webpSupport = null;
  function supportsWebp() {
    if (webpSupport !== null) return webpSupport;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      webpSupport = canvas.toDataURL("image/webp", 0.8).startsWith("data:image/webp");
    } catch (error) {
      webpSupport = false;
    }
    return webpSupport;
  }

  function dataUrlBytes(dataUrl) {
    const base64 = String(dataUrl || "").split(",")[1] || "";
    return Math.max(0, Math.round((base64.length * 3) / 4));
  }

  async function compressImage(file) {
    if (!file.type || !file.type.startsWith("image/")) {
      throw new Error("الملف المختار ليس صورة.");
    }
    if (file.size > 15 * 1024 * 1024) {
      throw new Error("حجم الصورة كبير جداً، اختار صورة أصغر من 15 ميجابايت.");
    }
    const dataUrl = await readFileAsDataURL(file);
    const image = await loadImage(dataUrl);
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    if (!sourceWidth || !sourceHeight) throw new Error("تعذّر قراءة أبعاد الصورة");

    /* WebP يعطي جودة أعلى بحجم أصغر، ونرجع لـ JPEG إذا لم يدعمه المتصفح */
    const mime = supportsWebp() ? "image/webp" : "image/jpeg";
    const targetBytes = 220 * 1024;
    let dimension = 900;
    let output = "";

    for (let attempt = 0; attempt < 5; attempt++) {
      const ratio = Math.min(1, dimension / Math.max(sourceWidth, sourceHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(sourceWidth * ratio));
      canvas.height = Math.max(1, Math.round(sourceHeight * ratio));
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      let quality = 0.82;
      output = canvas.toDataURL(mime, quality);
      while (dataUrlBytes(output) > targetBytes && quality > 0.45) {
        quality -= 0.07;
        output = canvas.toDataURL(mime, quality);
      }
      if (dataUrlBytes(output) <= targetBytes) break;
      dimension = Math.max(360, Math.round(dimension * 0.8));
    }

    return output;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDate(timestamp) {
    if (!timestamp) return "—";
    try {
      return new Date(timestamp).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" });
    } catch (error) {
      return new Date(timestamp).toLocaleString();
    }
  }

  function downloadJson(filename, json) {
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function publishedPayload() {
    const catalog = Shop.getCatalog();
    return {
      store: catalog.store,
      products: catalog.products,
      updatedAt: Date.now()
    };
  }

  /* ============================ الدخول ============================ */

  function sessionLoggedIn() {
    try {
      return sessionStorage.getItem(CFG.storage.adminSession) === "1";
    } catch (error) {
      return false;
    }
  }

  function setSession(value) {
    try {
      if (value) sessionStorage.setItem(CFG.storage.adminSession, "1");
      else sessionStorage.removeItem(CFG.storage.adminSession);
    } catch (error) {
      /* تجاهل */
    }
  }

  function activePasswordHash() {
    const stored = Shop.storage.get(CFG.storage.password, null);
    return typeof stored === "string" && /^[a-f0-9]{64}$/.test(stored) ? stored : CFG.adminPasswordHash;
  }

  function showLoginError(message) {
    const error = $("#loginError");
    if (!error) return;
    error.textContent = message;
    error.hidden = false;
    error.classList.remove("is-shaking");
    void error.offsetWidth;
    error.classList.add("is-shaking");
  }

  function openLogin() {
    const form = $("#loginForm");
    if (form) form.reset();
    const error = $("#loginError");
    if (error) error.hidden = true;
    const password = $("#adminPassword");
    if (password) {
      password.type = "password";
      password.value = "";
    }
    Shop.openModal($("#loginModal"), password);
  }

  function open() {
    if (!Shop.getCatalog()) {
      Shop.toast("الصفحة لسا عم تحمّل، جرّب بعد لحظة.", "error");
      return;
    }
    if (sessionLoggedIn()) openPanel();
    else openLogin();
  }

  function openPanel() {
    const panel = $("#adminPanel");
    if (!panel) return;
    Shop.closeModal($("#loginModal"));
    panel.hidden = false;
    panel.scrollTop = 0;
    Shop.syncBodyLock();
    switchTab("products");
    renderAdminProducts();
    fillSettings();
    renderBackupMeta();
    refreshPublishDirtyState();
    fillPublishForm();
    renderPublishMeta();
    setSaveState(true);
    window.setTimeout(() => {
      const activeTab = panel.querySelector(".admin-tab.is-active");
      if (activeTab) activeTab.focus();
    }, 120);
  }

  function closePanel() {
    const panel = $("#adminPanel");
    if (!panel) return;
    panel.hidden = true;
    Shop.syncBodyLock();
    window.setTimeout(() => {
      const opener = document.querySelector("[data-admin-open]");
      if (opener) opener.focus();
    }, 120);
  }

  function logout() {
    setSession(false);
    closePanel();
    Shop.toast("تم تسجيل الخروج من لوحة المدير");
  }

  /* ============================ التبويبات ============================ */

  function switchTab(tab) {
    state.tab = tab;
    $$("[data-admin-tab]").forEach((button) => {
      const active = button.dataset.adminTab === tab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    $$("[data-admin-view]").forEach((view) => {
      view.hidden = view.dataset.adminView !== tab;
    });
    if (tab === "products") renderAdminProducts();
    if (tab === "reports") renderReports();
    if (tab === "settings") fillSettings();
    if (tab === "backup") {
      renderBackupMeta();
      refreshPublishDirtyState();
      fillPublishForm();
      renderPublishMeta();
    }
  }

  /* ============================ التقارير ============================ */

  function reportDayLabel(day) {
    const parts = String(day || "").split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}` : String(day || "");
  }

  function reportDeltaText(change, pct) {
    const amount = Number(change) || 0;
    const sign = amount > 0 ? "+" : amount < 0 ? "-" : "";
    const main = `${sign}${Shop.formatPrice(Math.abs(amount))}`;
    if (!Number.isFinite(pct) || pct === null || amount === 0) return main;
    return `${main} (${sign}${Math.abs(pct)}%)`;
  }

  function setReportSyncStatus(text, tone) {
    const node = $("#reportSyncStatus");
    if (!node) return;
    node.textContent = text || "";
    node.className = `report-sync-status is-${tone || "off"}`;
  }

  function currentReportSync() {
    const sync = Shop.getReportSyncSettings ? Shop.getReportSyncSettings() : { url: "", writeKey: "" };
    const readKey = String(state.reportSync.readKey || "").trim();
    return { url: sync.url, writeKey: sync.writeKey, readKey };
  }

  async function renderReports(extraEntries) {
    const seq = ++reportRenderSeq;
    const dateInput = $("#reportDate");
    if (dateInput) {
      const today = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
      dateInput.max = todayStr;
      if (!dateInput.value) dateInput.value = todayStr;
    }

    state.reportSync.readKey = String(Shop.storage.get(CFG.storage.reportReadKey, "") || "").trim();
    const sync = currentReportSync();
    const setVal = (selector, value) => {
      const node = $(selector);
      if (node) node.value = value;
    };
    setVal("#reportSyncUrl", sync.url);
    setVal("#reportSyncWriteKey", sync.writeKey);
    setVal("#reportSyncReadKey", sync.readKey);

    const clearShared = $("#clearSharedReportsBtn");
    let remoteEntries = [];
    if (sync.url && sync.writeKey && sync.readKey) {
      setReportSyncStatus("جاري قراءة الجدول المشترك…", "off");
      const fetched = Shop.fetchRemoteOrderLog ? await Shop.fetchRemoteOrderLog(sync.url, sync.readKey) : null;
      if (seq !== reportRenderSeq) return;
      if (Array.isArray(fetched)) {
        remoteEntries = fetched;
        let suffix = "";
        if (Shop.fetchRemoteReportInfo) {
          const info = await Shop.fetchRemoteReportInfo(sync.url, sync.readKey);
          if (seq !== reportRenderSeq) return;
          if (info) suffix = ` · الجدول الفعّال: ${info.sheetName || "طلبات اكلات سويت"} (${Number(info.rows) || 0} صفوف)`;
          else suffix = " · تنبيه: النسخة المنشورة من السكربت قديمة؛ حدّثيها بالكود الجديد في google-apps-script/Code.txt لإظهار تفاصيل الجدول.";
        }
        setReportSyncStatus("✅ الربط مفعّل: الطلبات تُسجَّل تلقائياً من أي جهاز أول ما تضغطي «إرسال الطلب»." + suffix, "ready");
        if (clearShared) clearShared.hidden = false;
      } else {
        setReportSyncStatus("تعذّر قراءة الجدول الآن. تأكدي من الرابط ومفتاح العرض، أو من إعداد «أي شخص» عند النشر. تُعرض حالياً بيانات هذا الجهاز.", "error");
        if (clearShared) clearShared.hidden = true;
      }
    } else if (sync.url && sync.writeKey) {
      setReportSyncStatus("التسجيل التلقائي مفعّل للزبائن، بس أضيفي «مفتاح العرض» على هذا الجهاز لتشوفي التقارير المشتركة.", "off");
      if (clearShared) clearShared.hidden = true;
    } else {
      setReportSyncStatus("التسجيل التلقائي غير مربوط بعد — تُحفظ الطلبات على هذا الجهاز فقط.", "off");
      if (clearShared) clearShared.hidden = true;
    }

    const mergedRemote = remoteEntries.concat(Array.isArray(extraEntries) ? extraEntries : []);
    const entries = typeof Shop.getMergedOrderEntries === "function"
      ? Shop.getMergedOrderEntries(mergedRemote)
      : [];
    state.reportEntries = entries;
    paintReports(typeof Shop.getOrderDailyStats === "function"
      ? Shop.getOrderDailyStats(30, mergedRemote)
      : { days: [], best: null, totalRevenue: 0, totalOrders: 0 }, entries);
  }

  function reportOrderTime(entry) {
    const date = new Date(entry.at);
    if (Number.isNaN(date.getTime())) return String(entry.day || "").replaceAll("-", "/");
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} — ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function paintReports(stats, entries) {
    const days = stats.days || [];
    const best = stats.best;

    const setText = (selector, text) => {
      const node = $(selector);
      if (node) node.textContent = text;
    };
    setText("#repOrders", String(stats.totalOrders || 0));
    setText("#repRevenue", Shop.formatPrice(stats.totalRevenue || 0));
    setText("#repBestDay", best ? best.day.replaceAll("-", "/") : "—");
    setText("#repBestValue", best ? `${Shop.formatPrice(best.revenue)} · ${best.orders} طلب` : "");

    const empty = $("#reportEmpty");
    const chart = $("#reportChart");
    const body = $("#reportTableBody");
    if (empty) empty.hidden = (stats.totalOrders || 0) > 0;

    if (chart) {
      if (!days.length || !(stats.totalOrders > 0)) {
        chart.innerHTML = "";
      } else {
        const max = Math.max(...days.map((day) => Number(day.revenue) || 0), 1);
        chart.innerHTML = days.slice().reverse().map((day) => {
          const revenue = Number(day.revenue) || 0;
          const height = revenue > 0 ? Math.max(6, Math.round((revenue / max) * 100)) : 2;
          const hasPrev = day.hasPrev !== false;
          const delta = hasPrev ? reportDeltaText(day.change, day.changePct) : "—";
          const deltaClass = !hasPrev || day.change === 0 ? "flat" : (day.change > 0 ? "up" : "down");
          const title = `${day.day.replaceAll("-", "/")} — ${day.orders} طلب — ${Shop.formatPrice(revenue)}`;
          return `<div class="report-col ${day.isBest ? "is-best" : ""}" title="${escapeHtml(title)}">
            ${day.isBest ? `<span class="report-best-tag">الأعلى</span>` : ""}
            <div class="report-bar-wrap">
              <div class="report-bar" style="height:${height}%">
                ${revenue > 0 ? `<span class="report-bar-val">${escapeHtml(Shop.formatAmount(revenue))}</span>` : ""}
              </div>
            </div>
            <span class="report-day">${escapeHtml(reportDayLabel(day.day))}</span>
            <span class="report-orders">${day.orders} طلب</span>
            <span class="report-delta ${deltaClass}">${escapeHtml(delta)}</span>
          </div>`;
        }).join("");
      }
    }

    if (body) {
      if (!days.length || !(stats.totalOrders > 0)) {
        body.innerHTML = `<tr><td colspan="4" class="report-empty">ما في طلبات مسجّلة بعد.</td></tr>`;
      } else {
        body.innerHTML = days.slice().reverse().map((day) => {
          const hasPrev = day.hasPrev !== false;
          const delta = hasPrev ? reportDeltaText(day.change, day.changePct) : "—";
          const deltaClass = !hasPrev || day.change === 0 ? "delta-flat" : (day.change > 0 ? "delta-up" : "delta-down");
          return `<tr class="${day.isBest ? "is-best" : ""}">
            <td>${escapeHtml(day.day.replaceAll("-", "/"))}${day.isBest ? " ⭐" : ""}</td>
            <td>${day.orders}</td>
            <td>${escapeHtml(Shop.formatPrice(day.revenue))}</td>
            <td class="${deltaClass}">${escapeHtml(delta)}</td>
          </tr>`;
        }).join("");
      }
    }

    const ordersBody = $("#reportOrdersBody");
    const ordersEmpty = $("#reportOrdersEmpty");
    if (ordersBody) {
      const list = (Array.isArray(entries) ? entries : []).slice(-150).reverse();
      if (ordersEmpty) ordersEmpty.hidden = list.length > 0;
      ordersBody.innerHTML = list.length
        ? list.map((entry) => `<tr data-order-id="${escapeHtml(entry.id)}">
            <td>${escapeHtml(reportOrderTime(entry))}<small class="report-order-delivery">${entry.deliveryDate ? `توصيل: ${escapeHtml(entry.deliveryDate.replaceAll("-", "/"))}` : ""}</small></td>
            <td>${entry.count}</td>
            <td>${escapeHtml(Shop.formatPrice(entry.total))}</td>
            <td>
              <div class="report-order-actions">
                <button class="btn btn-outline btn-sm" type="button" data-order-edit="${escapeHtml(entry.id)}">تعديل</button>
                <button class="btn btn-danger btn-sm" type="button" data-order-delete="${escapeHtml(entry.id)}">إلغاء</button>
              </div>
            </td>
          </tr>`).join("")
        : `<tr><td colspan="4" class="report-empty">ما في طلبات مسجّلة بعد.</td></tr>`;
    }
  }

  /* ============================ المنتجات ============================ */

  function renderAdminProducts() {
    const catalog = Shop.getCatalog();
    if (!catalog) return;
    const list = $("#adminProducts");
    const empty = $("#adminEmpty");
    if (!list || !empty) return;

    const products = catalog.products;
    list.innerHTML = products.map((product, index) => {
      const image = product.image || Shop.placeholderImage(product.name);
      const description = product.description ? ` · ${product.description}` : "";
      const oldPrice = Number(product.oldPrice) || 0;
      const hasDiscount = oldPrice > Number(product.price || 0) && oldPrice > 0;
      const percent = hasDiscount ? Math.round(((oldPrice - Number(product.price || 0)) / oldPrice) * 100) : 0;
      const priceMarkup = hasDiscount
        ? `<span class="admin-price has-discount"><s>${Shop.formatPrice(oldPrice)}</s><strong>${Shop.formatPrice(product.price)}</strong><em>-${percent}%</em></span>`
        : `<span class="admin-price">${Shop.formatPrice(product.price)}</span>`;
      return `<div class="admin-product ${product.available ? "" : "is-hidden"}" data-id="${escapeHtml(product.id)}">
        <img class="admin-thumb" src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" data-fallback data-name="${escapeHtml(product.name)}">
        <div class="admin-info">
          <strong>${escapeHtml(product.name)}</strong>
          <span>${escapeHtml(product.category)}${escapeHtml(description)}${product.extras && product.extras.length ? ` · ${product.extras.length} إضافة` : ""}${hasDiscount ? ` · خصم ${percent}%` : ""}</span>
        </div>
        ${priceMarkup}
        <label class="switch" title="${product.available ? "متوفر — اضغط لإخفائه" : "غير متوفر — اضغط لإتاحته"}">
          <input type="checkbox" data-toggle ${product.available ? "checked" : ""} aria-label="إتاحة ${escapeHtml(product.name)}">
          <span class="track"></span>
        </label>
        <div class="row-actions">
          <button class="icon-btn" type="button" data-move="up" aria-label="رفع ${escapeHtml(product.name)}" title="تحريك للأعلى" ${index === 0 ? "disabled" : ""}><svg><use href="#i-up"/></svg></button>
          <button class="icon-btn" type="button" data-move="down" aria-label="تنزيل ${escapeHtml(product.name)}" title="تحريك للأسفل" ${index === products.length - 1 ? "disabled" : ""}><svg><use href="#i-down"/></svg></button>
          <button class="icon-btn" type="button" data-edit aria-label="تعديل ${escapeHtml(product.name)}" title="تعديل"><svg><use href="#i-edit"/></svg></button>
          <button class="icon-btn is-danger" type="button" data-delete aria-label="حذف ${escapeHtml(product.name)}" title="حذف"><svg><use href="#i-trash"/></svg></button>
        </div>
      </div>`;
    }).join("");

    empty.hidden = products.length > 0;
    list.hidden = products.length === 0;
    renderCategoryOptions();
    attachAdminImageFallbacks();
  }

  function attachAdminImageFallbacks() {
    $$("#adminProducts .admin-thumb").forEach((image) => {
      image.addEventListener("error", () => {
        image.src = Shop.placeholderImage(image.dataset.name || image.alt || "");
      }, { once: true });
    });
  }

  function renderCategoryOptions() {
    const datalist = $("#categoryList");
    if (!datalist) return;
    const catalog = Shop.getCatalog();
    if (!catalog) return;
    const categories = Array.from(new Set(catalog.products.map((product) => product.category).filter(Boolean)));
    datalist.innerHTML = categories.map((category) => `<option value="${escapeHtml(category)}"></option>`).join("");
  }

  function setSaveState(ok) {
    const element = $("#saveState");
    if (!element) return;
    if (!ok) {
      element.textContent = "تعذّر الحفظ — المساحة ممتلئة";
      element.classList.add("is-error");
      return;
    }
    element.classList.remove("is-error");
    if (state.publish.dirty && !isPublishReady()) {
      element.textContent = "محفوظ على هذا الجهاز فقط — غير منشور للزبائن";
      element.classList.add("is-error");
    } else if (state.publish.dirty && isPublishReady() && state.publish.settings.auto) {
      element.textContent = "محفوظ محلياً — بانتظار النشر";
    } else if (state.publish.dirty) {
      element.textContent = "محفوظ محلياً — غير منشور بعد";
    } else {
      element.textContent = "محفوظ على هذا الجهاز";
    }
  }

  async function persistCatalog(successMessage) {
    const result = await Shop.applyCatalog(Shop.getCatalog(), { persist: true });
    renderAdminProducts();
    fillSettings();
    renderBackupMeta();
    if (result.saved) markCatalogDirty();
    setSaveState(result.saved);
    if (result.saved && successMessage) Shop.toast(successMessage, "success");
    return result.saved;
  }

  async function moveProduct(id, direction) {
    const catalog = Shop.getCatalog();
    const index = catalog.products.findIndex((product) => product.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= catalog.products.length) return;
    const temp = catalog.products[index];
    catalog.products[index] = catalog.products[target];
    catalog.products[target] = temp;
    await persistCatalog();
  }

  async function deleteProduct(id) {
    const catalog = Shop.getCatalog();
    const product = catalog.products.find((item) => item.id === id);
    if (!product) return;
    if (!window.confirm(`حذف «${product.name}» نهائياً من القائمة؟`)) return;
    catalog.products = catalog.products.filter((item) => item.id !== id);
    if (await persistCatalog()) Shop.toast("تم حذف المنتج", "success");
  }

  async function toggleAvailability(id, available) {
    const catalog = Shop.getCatalog();
    const product = catalog.products.find((item) => item.id === id);
    if (!product) return;
    product.available = available;
    if (await persistCatalog()) {
      Shop.toast(available ? `«${product.name}» صار متوفراً` : `«${product.name}» صار غير متوفر`, "success");
    }
  }

  /* ============================ محرر المنتج ============================ */

  function setPreview(src) {
    const box = $("#imagePreview");
    if (!box) return;
    if (!src) {
      box.innerHTML = "<span>لا توجد صورة</span>";
      return;
    }
    box.innerHTML = "";
    const image = document.createElement("img");
    image.src = src;
    image.alt = "معاينة الصورة";
    image.addEventListener("error", () => {
      box.innerHTML = "<span>تعذّر تحميل الصورة</span>";
    }, { once: true });
    box.appendChild(image);
  }

  function openProductEditor(id) {
    const catalog = Shop.getCatalog();
    if (!catalog) return;
    const product = id ? catalog.products.find((item) => item.id === id) : null;
    state.editingId = product ? product.id : null;
    state.editingImage = product ? product.image : "";
    state.editingExtras = product && Array.isArray(product.extras) ? product.extras.map((extra) => ({ ...extra })) : [];

    $("#productModalEyebrow").textContent = product ? "تعديل منتج" : "منتج جديد";
    $("#productModalTitle").textContent = product ? "تعديل المنتج" : "إضافة منتج";
    $("#saveProductBtn").textContent = product ? "حفظ التعديلات" : "إضافة المنتج";

    $("#prodName").value = product ? product.name : "";
    $("#prodPrice").value = product ? product.price : "";
    const oldPriceInput = $("#prodOldPrice");
    if (oldPriceInput) oldPriceInput.value = product && product.oldPrice > 0 ? product.oldPrice : "";
    const defaultCategory = state.editingId ? "" : (Shop.state.filter !== "all" ? Shop.state.filter : "");
    $("#prodCategory").value = product ? product.category : defaultCategory;
    updateDiscountHint();
    $("#prodDesc").value = product ? product.description : "";
    const noteInput = $("#prodNote");
    if (noteInput) noteInput.value = product && typeof product.note === "string" ? product.note : "";
    const imageUrl = product && product.image && !product.image.startsWith("data:") ? product.image : "";
    $("#prodImageUrl").value = imageUrl;
    const reqInput = $("#prodExtrasRequired");
    if (reqInput) {
      const req = product ? Math.max(0, Math.min(99, Math.floor(Number(product.extrasRequired) || 0))) : 0;
      reqInput.value = req > 0 ? String(req) : "";
    }
    $("#prodAvailable").checked = product ? product.available : true;
    $("#imageFile").value = "";
    setPreview(state.editingImage);
    renderExtrasEditor();
    renderCategoryOptions();
    Shop.openModal($("#productModal"), $("#prodName"));
  }

  /* ============================ محرر الإضافات ============================ */

  function extrasCurrency() {
    const catalog = Shop.getCatalog();
    return catalog && catalog.store ? catalog.store.currency : "₪";
  }

  function updateDiscountHint() {
    const hint = $("#discountHint");
    if (!hint) return;
    const price = Shop.parsePrice($("#prodPrice").value);
    const oldPrice = Shop.parsePrice($("#prodOldPrice").value);
    if (!Number.isFinite(oldPrice) || oldPrice <= 0) {
      hint.hidden = true;
      hint.textContent = "";
      hint.classList.remove("is-error");
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      hint.hidden = false;
      hint.textContent = "أدخل السعر بعد الخصم أولاً.";
      hint.classList.add("is-error");
      return;
    }
    if (oldPrice <= price) {
      hint.hidden = false;
      hint.textContent = "السعر قبل الخصم يجب أن يكون أكبر من السعر بعد الخصم.";
      hint.classList.add("is-error");
      return;
    }
    const percent = Math.round(((oldPrice - price) / oldPrice) * 100);
    const saved = Math.round((oldPrice - price) * 100) / 100;
    hint.hidden = false;
    hint.classList.remove("is-error");
    hint.textContent = `خصم ${percent}% — توفير ${Shop.formatAmount(saved)} ${extrasCurrency()}`;
  }

  function renderExtrasEditor() {
    const rows = $("#extrasRows");
    const empty = $("#extrasEmpty");
    if (!rows) return;
    const currency = extrasCurrency();
    rows.innerHTML = state.editingExtras.map((extra, index) => `<div class="extra-row" data-index="${index}">
      <label class="field extra-name-field">
        <span>اسم الإضافة</span>
        <input data-extra-field="name" maxlength="40" value="${escapeHtml(extra.name || "")}" placeholder="مثال: نوتيلا">
      </label>
      <label class="field extra-price-field">
        <span>السعر</span>
        <span class="price-input">
          <input data-extra-field="price" inputmode="decimal" value="${extra.price ? escapeHtml(Shop.formatAmount(extra.price)) : ""}" placeholder="0">
          <span>${escapeHtml(currency)}</span>
        </span>
      </label>
      <label class="switch-row extra-available">
        <span class="switch"><input type="checkbox" data-extra-field="available" ${extra.available !== false ? "checked" : ""}><span class="track"></span></span>
        <span>متوفرة</span>
      </label>
      <button class="icon-btn extra-remove" type="button" data-extra-remove aria-label="حذف الإضافة"><svg><use href="#i-trash"/></svg></button>
    </div>`).join("");
    if (empty) empty.hidden = state.editingExtras.length > 0;
    rows.hidden = state.editingExtras.length === 0;
  }

  function syncExtrasFromDom() {
    $$("#extrasRows .extra-row").forEach((row) => {
      const index = Number(row.dataset.index);
      const target = state.editingExtras[index];
      if (!target) return;
      const nameInput = row.querySelector("[data-extra-field=\"name\"]");
      const priceInput = row.querySelector("[data-extra-field=\"price\"]");
      const availableInput = row.querySelector("[data-extra-field=\"available\"]");
      target.name = nameInput ? nameInput.value : target.name;
      target.price = priceInput ? Shop.parsePrice(priceInput.value) : target.price;
      target.available = availableInput ? availableInput.checked : target.available;
    });
  }

  function addExtraRow() {
    syncExtrasFromDom();
    if (state.editingExtras.length >= 20) {
      Shop.toast("الحد الأقصى 20 إضافة للمنتج الواحد", "error");
      return;
    }
    state.editingExtras.push({
      id: `x_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: "",
      price: 0,
      available: true
    });
    renderExtrasEditor();
    const inputs = $$("#extrasRows [data-extra-field=\"name\"]");
    const last = inputs[inputs.length - 1];
    if (last) last.focus();
  }

  function removeExtraRow(index) {
    syncExtrasFromDom();
    state.editingExtras.splice(index, 1);
    renderExtrasEditor();
  }

  function collectExtras() {
    const rows = $$("#extrasRows .extra-row");
    const extras = [];
    for (const row of rows) {
      const nameInput = row.querySelector("[data-extra-field=\"name\"]");
      const priceInput = row.querySelector("[data-extra-field=\"price\"]");
      const availableInput = row.querySelector("[data-extra-field=\"available\"]");
      const name = (nameInput && nameInput.value.trim()) || "";
      const rawPrice = priceInput ? priceInput.value : "";
      if (!name && !String(rawPrice).trim()) continue;
      if (!name) {
        Shop.toast("اكتب اسم الإضافة أولاً", "error");
        if (nameInput) nameInput.focus();
        return null;
      }
      const price = Shop.parsePrice(rawPrice);
      if (!Number.isFinite(price)) {
        Shop.toast(`سعر إضافة «${name}» غير صحيح`, "error");
        if (priceInput) priceInput.focus();
        return null;
      }
      const index = Number(row.dataset.index);
      const original = state.editingExtras[index] || {};
      extras.push({
        id: original.id,
        name: name.slice(0, 40),
        price: Math.round(price * 100) / 100,
        available: availableInput ? availableInput.checked : true
      });
    }
    return extras;
  }

  async function saveProduct(event) {
    event.preventDefault();
    const name = $("#prodName").value.trim();
    const priceValue = Shop.parsePrice($("#prodPrice").value);
    const oldPriceRaw = $("#prodOldPrice") ? $("#prodOldPrice").value : "";
    const oldPriceValue = Shop.parsePrice(oldPriceRaw);
    const hasOldPrice = String(oldPriceRaw || "").trim() !== "";
    if (!name) {
      $("#prodName").focus();
      return;
    }
    if (!Number.isFinite(priceValue) || priceValue < 0) {
      Shop.toast("اكتب سعراً صحيحاً للمنتج", "error");
      $("#prodPrice").focus();
      return;
    }
    if (hasOldPrice && !Number.isFinite(oldPriceValue)) {
      Shop.toast("السعر قبل الخصم غير صحيح", "error");
      $("#prodOldPrice").focus();
      return;
    }
    if (Number.isFinite(oldPriceValue) && oldPriceValue > 0 && oldPriceValue <= priceValue) {
      Shop.toast("السعر قبل الخصم لازم يكون أكبر من السعر بعد الخصم", "error");
      $("#prodOldPrice").focus();
      return;
    }

    const extras = collectExtras();
    if (!extras) return;

    const reqRaw = $("#prodExtrasRequired") ? $("#prodExtrasRequired").value.trim() : "";
    const extrasRequired = reqRaw === "" ? 0 : Math.max(0, Math.min(99, Math.floor(Number(reqRaw) || 0)));
    if (extrasRequired > 0 && extras.length === 0) {
      Shop.toast("أضفت عدداً مطلوباً للإضافات، لكن ما في إضافات. أضف خيارات أولاً أو اترك العدد 0.", "error");
      const reqField = $("#prodExtrasRequired");
      if (reqField) reqField.focus();
      return;
    }

    const catalog = Shop.getCatalog();
    const product = {
      id: state.editingId || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      description: $("#prodDesc").value.trim(),
      note: $("#prodNote") ? $("#prodNote").value.trim().slice(0, 280) : "",
      price: Math.max(0, priceValue),
      oldPrice: Number.isFinite(oldPriceValue) && oldPriceValue > priceValue ? Math.max(0, oldPriceValue) : 0,
      category: $("#prodCategory").value.trim() || "عام",
      image: state.editingImage || "",
      available: $("#prodAvailable").checked,
      extras,
      extrasRequired
    };

    if (state.editingId) {
      const index = catalog.products.findIndex((item) => item.id === state.editingId);
      if (index >= 0) catalog.products[index] = product;
      else catalog.products.push(product);
    } else {
      catalog.products.push(product);
    }

    const saved = await persistCatalog(state.editingId ? "تم حفظ تعديلات المنتج" : "تمت إضافة المنتج");
    if (saved) {
      Shop.closeModal($("#productModal"));
      state.editingId = null;
      state.editingImage = "";
      state.editingExtras = [];
    } else {
      state.editingId = product.id;
      $("#productModalTitle").textContent = "تعديل المنتج";
      $("#productModalEyebrow").textContent = "تعديل منتج";
      $("#saveProductBtn").textContent = "حفظ التعديلات";
      Shop.toast("ما قدرنا نحفظ المنتج لأن مساحة المتصفح ممتلئة. جرّب صورة أصغر أو رابط صورة.", "error");
    }
  }

  /* ============================ الإعدادات ============================ */

  function fillSettings() {
    const catalog = Shop.getCatalog();
    if (!catalog) return;
    const store = catalog.store;
    const map = {
      setName: store.name,
      setTagline: store.tagline,
      setWhatsapp: store.whatsapp,
      setCurrency: store.currency,
      setDeliveryFee: store.deliveryFee,
      setHours: store.hours,
      setNote: store.note
    };
    Object.keys(map).forEach((id) => {
      const input = document.getElementById(id);
      if (input) input.value = map[id] == null ? "" : map[id];
    });
  }

  async function saveSettings(event) {
    event.preventDefault();
    const rawPhone = $("#setWhatsapp").value;
    const digits = Shop.normalizePhone(rawPhone);
    if (digits.replace(/\D/g, "").length < 8) {
      Shop.toast("رقم واتساب غير صحيح، أدخل الرقم مع رمز الدولة.", "error");
      $("#setWhatsapp").focus();
      return;
    }

    const catalog = Shop.getCatalog();
    catalog.store = Object.assign({}, catalog.store, {
      name: $("#setName").value.trim() || catalog.store.name,
      tagline: $("#setTagline").value.trim(),
      whatsapp: digits,
      currency: $("#setCurrency").value.trim(),
      deliveryFee: Math.max(0, Number($("#setDeliveryFee").value) || 0),
      hours: $("#setHours").value.trim(),
      note: $("#setNote").value.trim()
    });

    const result = await Shop.applyCatalog(catalog, { persist: true });
    setSaveState(result.saved);
    renderAdminProducts();
    fillSettings();
    renderBackupMeta();
    if (result.saved) {
      /* إعدادات المتجر تُنشر كغيرها من التعديلات */
      markCatalogDirty();
      Shop.toast("تم حفظ إعدادات المتجر", "success");
    }
  }

  function changePassword(event) {
    event.preventDefault();
    const current = $("#currentPass").value;
    const next = $("#newPass").value;
    const confirmation = $("#confirmPass").value;
    const error = $("#passError");

    const fail = (message) => {
      if (!error) return;
      error.textContent = message;
      error.hidden = false;
      error.classList.remove("is-shaking");
      void error.offsetWidth;
      error.classList.add("is-shaking");
    };

    if (sha256(current) !== activePasswordHash()) {
      fail("كلمة المرور الحالية غير صحيحة.");
      return;
    }
    if (next.length < 6) {
      fail("كلمة المرور الجديدة لازم تكون 6 أحرف على الأقل.");
      return;
    }
    if (next !== confirmation) {
      fail("تأكيد كلمة المرور غير مطابق.");
      return;
    }

    Shop.storage.set(CFG.storage.password, sha256(next));
    if (error) error.hidden = true;
    $("#passwordForm").reset();
    Shop.toast("تم تغيير كلمة المرور على هذا الجهاز", "success");
  }

  /* ============================ النشر والنسخ ============================ */

  function renderBackupMeta() {
    const element = $("#backupMeta");
    const catalog = Shop.getCatalog();
    if (!element || !catalog) return;
    const categories = new Set(catalog.products.map((product) => product.category).filter(Boolean));
    let size = 0;
    try {
      size = new Blob([JSON.stringify(catalog)]).size;
    } catch (error) {
      size = JSON.stringify(catalog).length;
    }
    const warning = size > 3.2 * 1024 * 1024 ? " · ⚠️ البيانات قريبة من حد المتصفح، استخدم روابط صور." : "";
    element.textContent = `${catalog.products.length} منتج · ${categories.size} أقسام · حجم البيانات ~ ${formatBytes(size)} · آخر تعديل: ${formatDate(catalog.updatedAt)}${warning}`;
  }

  /* ---------- إعدادات النشر ---------- */

  function textToBase64(text) {
    const bytes = new TextEncoder().encode(String(text));
    let binary = "";
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunkSize));
    }
    return btoa(binary);
  }

  function branchPath(branch) {
    return String(branch || "main").split("/").map(encodeURIComponent).join("/");
  }

  function readStoredToken(store) {
    try {
      const raw = store.getItem(CFG.storage.publishToken);
      if (!raw) return "";
      try {
        return String(JSON.parse(raw) || "");
      } catch (error) {
        return String(raw);
      }
    } catch (error) {
      return "";
    }
  }

  function writeStoredToken(store, token) {
    try {
      if (token) store.setItem(CFG.storage.publishToken, JSON.stringify(token));
      else store.removeItem(CFG.storage.publishToken);
    } catch (error) {
      /* تجاهل */
    }
  }

  function loadPublishSettings() {
    const stored = Shop.storage.get(CFG.storage.publish, null);
    const source = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
    const settings = { ...PUBLISH_DEFAULTS, ...source };
    settings.owner = String(settings.owner || "").trim();
    settings.repo = String(settings.repo || "").trim();
    settings.branch = String(settings.branch || "main").trim() || "main";
    settings.auto = settings.auto !== false;
    settings.remember = settings.remember !== false;
    settings.lastPublishedAt = Number(settings.lastPublishedAt) || 0;
    settings.lastCommit = String(settings.lastCommit || "");
    settings.dirty = settings.dirty === true;
    state.publish.settings = settings;
    state.publish.lastPublishedAt = settings.lastPublishedAt;
    state.publish.lastCommit = settings.lastCommit;
    /* تعديلات لم تُنشر قبل إغلاق الصفحة تبقى مُعلَّمة بعد إعادة التحميل */
    state.publish.dirty = settings.dirty;
    state.publish.token = settings.remember
      ? (readStoredToken(localStorage) || readStoredToken(sessionStorage))
      : readStoredToken(sessionStorage);
    state.publish.status = !isPublishReady() ? "unconfigured" : (state.publish.dirty ? "dirty" : "ready");
  }

  function persistPublishSettings() {
    const settings = state.publish.settings;
    Shop.storage.set(CFG.storage.publish, {
      owner: settings.owner,
      repo: settings.repo,
      branch: settings.branch,
      auto: settings.auto,
      remember: settings.remember,
      lastPublishedAt: settings.lastPublishedAt,
      lastCommit: settings.lastCommit,
      dirty: Boolean(state.publish.dirty)
    });
    if (state.publish.token) {
      if (settings.remember) {
        writeStoredToken(localStorage, state.publish.token);
        writeStoredToken(sessionStorage, "");
      } else {
        writeStoredToken(sessionStorage, state.publish.token);
        writeStoredToken(localStorage, "");
      }
    } else {
      writeStoredToken(localStorage, "");
      writeStoredToken(sessionStorage, "");
    }
    state.publish.lastPublishedAt = Number(settings.lastPublishedAt) || 0;
    state.publish.lastCommit = String(settings.lastCommit || "");
  }

  function isPublishReady() {
    const settings = state.publish.settings;
    return Boolean(state.publish.token && settings.owner && settings.repo && settings.branch);
  }

  function fillPublishForm() {
    const settings = state.publish.settings;
    const fields = {
      pubOwner: settings.owner,
      pubRepo: settings.repo,
      pubBranch: settings.branch
    };
    Object.keys(fields).forEach((id) => {
      const input = document.getElementById(id);
      if (input) input.value = fields[id];
    });
    const auto = document.getElementById("pubAuto");
    const remember = document.getElementById("pubRemember");
    if (auto) auto.checked = settings.auto;
    if (remember) remember.checked = settings.remember;
    const token = document.getElementById("pubToken");
    if (token) {
      token.value = "";
      token.placeholder = state.publish.token ? "رمز محفوظ — اتركه فارغاً للإبقاء عليه" : "github_pat_...";
    }
    const error = document.getElementById("publishError");
    if (error) error.hidden = true;
  }

  function publishOwnerError(owner) {
    const value = String(owner == null ? "" : owner).trim();
    if (!value) return "";
    const looksLikeEmailOrLink =
      value.includes("@") ||
      value.includes("://") ||
      value.includes("/") ||
      value.includes("\\") ||
      /^\s|[\s]/.test(value) ||
      /^www\./i.test(value) ||
      /\.github\.io($|[/?#])/i.test(value) ||
      /\.(com|net|org|io|co|me)($|[/?#])/i.test(value) ||
      /^github\.com($|[/?#])/i.test(value);
    return looksLikeEmailOrLink ? PUBLISH_OWNER_ERROR : "";
  }

  function readPublishForm() {
    return {
      owner: ($("#pubOwner") && $("#pubOwner").value.trim()) || "",
      repo: ($("#pubRepo") && $("#pubRepo").value.trim()) || "",
      branch: ($("#pubBranch") && $("#pubBranch").value.trim()) || "main",
      token: ($("#pubToken") && $("#pubToken").value.trim()) || "",
      auto: Boolean($("#pubAuto") && $("#pubAuto").checked),
      remember: Boolean($("#pubRemember") && $("#pubRemember").checked)
    };
  }

  function showPublishError(message) {
    const error = $("#publishError");
    if (error) {
      error.textContent = message;
      error.hidden = false;
    }
    Shop.toast(message, "error");
  }

  function applyPublishForm(options) {
    const opts = options || {};
    const form = readPublishForm();
    const ownerError = publishOwnerError(form.owner);
    if (ownerError) {
      state.publish.status = "error";
      state.publish.message = ownerError;
      renderPublishMeta();
      if (!opts.silent) {
        showPublishError(ownerError);
        const ownerInput = $("#pubOwner");
        if (ownerInput) ownerInput.focus();
      }
      return false;
    }
    if (!form.owner || !form.repo) {
      if (!opts.silent) showPublishError("اكتب اسم المستخدم واسم المستودع أولاً.");
      return false;
    }
    if (form.token) state.publish.token = form.token;
    if (!state.publish.token) {
      if (!opts.silent) showPublishError("أضف رمز GitHub أولاً حتى تعمل عملية النشر.");
      return false;
    }
    state.publish.settings = {
      ...state.publish.settings,
      owner: form.owner,
      repo: form.repo,
      branch: form.branch,
      auto: form.auto,
      remember: form.remember
    };
    state.publish.message = "";
    if (state.publish.status === "error") state.publish.status = state.publish.dirty ? "dirty" : "idle";
    persistPublishSettings();
    if (!form.auto) clearPublishTimer();
    if (!opts.skipSchedule && state.publish.dirty && form.auto && isPublishReady()) {
      scheduleAutoPublish();
    } else {
      renderPublishMeta();
    }
    if (!opts.silent) Shop.toast("تم حفظ إعدادات النشر", "success");
    return true;
  }

  function savePublishForm(event) {
    event.preventDefault();
    if (applyPublishForm()) {
      if (!state.publish.dirty) {
        state.publish.status = isPublishReady() ? "ready" : "unconfigured";
        state.publish.message = "";
      }
      renderPublishMeta();
    }
  }

  function savePublishToggles() {
    const auto = $("#pubAuto");
    const remember = $("#pubRemember");
    if (auto) state.publish.settings.auto = auto.checked;
    if (remember) state.publish.settings.remember = remember.checked;
    persistPublishSettings();
    if (!state.publish.settings.auto) {
      clearPublishTimer();
    } else if (state.publish.dirty && isPublishReady()) {
      scheduleAutoPublish();
      return;
    }
    renderPublishMeta();
  }

  function forgetPublishToken() {
    if (!window.confirm("حذف رمز GitHub من هذا الجهاز؟ سيتوقف النشر التلقائي حتى تضيف رمزاً جديداً.")) return;
    state.publish.token = "";
    clearPublishTimer();
    persistPublishSettings();
    state.publish.status = "unconfigured";
    state.publish.message = "";
    const input = $("#pubToken");
    if (input) {
      input.value = "";
      input.placeholder = "github_pat_...";
    }
    renderPublishMeta();
    Shop.toast("تم حذف الرمز من هذا الجهاز", "success");
  }

  /* ---------- حالة النشر ---------- */

  function refreshPublishDirtyState() {
    const catalog = Shop.getCatalog();
    const lastPublishedAt = Number(state.publish.settings.lastPublishedAt) || 0;
    /* حتى لو لم يُنشر من اللوحة أبداً: تعديل أحدث من آخر نشر معروف يبقى بانتظار النشر */
    if (catalog && lastPublishedAt > 0 && Number(catalog.updatedAt) > lastPublishedAt) {
      state.publish.dirty = true;
    }
    /* state.publish.dirty مُسترجع من الإعدادات المحفوظة عند التحميل */
    if (state.publish.dirty && isPublishReady() && state.publish.settings.auto && !state.publish.timer && !state.publish.running) {
      scheduleAutoPublish();
    } else {
      renderPublishMeta();
    }
  }

  function clearPublishTimer() {
    if (state.publish.timer) {
      window.clearTimeout(state.publish.timer);
      state.publish.timer = null;
    }
  }

  function scheduleAutoPublish() {
    clearPublishTimer();
    if (!isPublishReady() || !state.publish.settings.auto || state.publish.running) {
      renderPublishMeta();
      return;
    }
    state.publish.status = "dirty";
    state.publish.timer = window.setTimeout(() => {
      state.publish.timer = null;
      publishNow({ auto: true });
    }, AUTO_PUBLISH_DELAY);
    renderPublishMeta();
  }

  function warnNotLinked() {
    const now = Date.now();
    if (now - state.publish.lastWarnAt < 30000) return;
    state.publish.lastWarnAt = now;
    Shop.toast("تنبيه: التعديلات محفوظة على جهازك فقط ولن تصل للزبائن حتى تربط GitHub وتضيف الرمز من تبويب «النشر والنسخ».", "error");
  }

  function markCatalogDirty() {
    state.publish.dirty = true;
    state.publish.status = isPublishReady() ? "dirty" : "unconfigured";
    /* حفظ علامة «غير منشور» لتبقى بعد إغلاق الصفحة وإعادة فتحها */
    persistPublishSettings();
    setSaveState(true);
    if (isPublishReady() && state.publish.settings.auto) {
      scheduleAutoPublish();
    } else {
      renderPublishMeta();
      if (!isPublishReady()) warnNotLinked();
    }
  }

  function publishStatusInfo() {
    const publish = state.publish;
    if (publish.running || publish.status === "publishing") {
      return {
        key: "publishing",
        badge: "جاري النشر...",
        title: "جاري رفع التعديلات إلى GitHub",
        text: publish.message || "لا تغلق الصفحة حتى ينتهي النشر."
      };
    }
    if (!isPublishReady()) {
      return {
        key: "unconfigured",
        badge: "غير مربوط",
        title: "اربط اللوحة بـ GitHub مرة واحدة",
        text: publish.message || "أضف رمز GitHub أدناه، وبعدها كل تعديل يُنشر تلقائياً للزبائن. التعديلات الحالية محفوظة على جهازك فقط."
      };
    }
    if (publish.status === "error") {
      return {
        key: "error",
        badge: "فشل النشر",
        title: "تعذّر النشر",
        text: publish.message || "تحقق من الاتصال وإعدادات GitHub ثم أعد المحاولة."
      };
    }
    if (publish.dirty) {
      if (publish.settings.auto && publish.timer) {
        return {
          key: "pending",
          badge: "سيتم النشر قريباً",
          title: "توجد تعديلات غير منشورة",
          text: "سيتم رفعها تلقائياً خلال دقيقة تقريباً. أو اضغط «نشر الآن» للاستعجال."
        };
      }
      return {
        key: "dirty",
        badge: "غير منشور",
        title: "توجد تعديلات غير منشورة",
        text: "اضغط «نشر الآن» ليراها الزبائن، أو فعّل النشر التلقائي من الإعدادات."
      };
    }
    if (publish.lastPublishedAt) {
      return {
        key: "published",
        badge: "منشور للجميع",
        title: "آخر نسخة منشورة",
        text: publish.message || "الموقع محدّث. قد يحتاج الزوار تحديث الصفحة فقط."
      };
    }
    return {
      key: "ready",
      badge: "جاهز",
      title: "النشر جاهز",
      text: "أي تعديل جديد سيُنشر تلقائياً بعد دقيقة تقريباً."
    };
  }

  function liveSiteUrl() {
    if (/^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(location.hostname)) {
      return new URL(".", location.href).href;
    }
    const settings = state.publish.settings;
    return `https://${settings.owner}.github.io/${settings.repo}/`;
  }

  function renderPublishMeta() {
    const info = publishStatusInfo();
    const badge = $("#publishBadge");
    if (badge) {
      badge.textContent = info.badge;
      badge.className = `publish-badge is-${info.key}`;
    }
    const title = $("#publishStatusTitle");
    if (title) title.textContent = info.title;
    const text = $("#publishStatusText");
    if (text) text.textContent = info.text;
    const meta = $("#publishMeta");
    if (meta) {
      const settings = state.publish.settings;
      const parts = [];
      if (settings.owner && settings.repo) parts.push(`${settings.owner}/${settings.repo}`);
      if (settings.branch) parts.push(`الفرع ${settings.branch}`);
      parts.push(state.publish.lastPublishedAt
        ? `آخر نشر: ${formatDate(state.publish.lastPublishedAt)}`
        : "لم يتم النشر بعد");
      meta.textContent = parts.join(" · ");
    }
    const top = $("#publishState");
    if (top) {
      top.textContent = info.badge;
      top.className = `publish-state is-${info.key}`;
      top.hidden = false;
    }
    const retry = $("#publishRetry");
    if (retry) retry.hidden = info.key !== "error";
    $$("[data-publish-now]").forEach((button) => {
      button.disabled = state.publish.running;
    });
    const open = $("#openLiveSite");
    if (open) open.href = liveSiteUrl();
  }

  /* ---------- GitHub API ---------- */

  function githubApiBase() {
    return String(window.__GITHUB_API_BASE__ || "https://api.github.com").replace(/\/+$/, "");
  }

  function repoApiPath() {
    const settings = state.publish.settings;
    return `/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}`;
  }

  async function githubRequest(path, options) {
    const opts = options || {};
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${state.publish.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
      ...(opts.headers || {})
    };
    let response;
    try {
      response = await fetch(`${githubApiBase()}${path}`, {
        method: opts.method || "GET",
        headers,
        body: opts.body,
        cache: "no-store"
      });
    } catch (error) {
      const networkError = new Error("تعذّر الاتصال بـ GitHub. تحقق من الإنترنت ثم أعد المحاولة.");
      networkError.network = true;
      throw networkError;
    }
    const raw = await response.text();
    let data = null;
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch (error) {
        data = { message: raw };
      }
    }
    if (!response.ok) {
      const error = new Error((data && data.message) || `GitHub HTTP ${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  function publishErrorText(error) {
    if (error && error.network) return error.message;
    if (!navigator.onLine) return "لا يوجد اتصال بالإنترنت. التعديلات محفوظة محلياً، وجرّب النشر لاحقاً.";
    if (error && error.status === 401) return "رمز GitHub غير صحيح أو منتهي الصلاحية. حدّث الرمز من إعدادات النشر.";
    if (error && error.status === 403) return "الرمز لا يملك صلاحية الكتابة على هذا المستودع، أو تم تجاوز حد GitHub. تأكد من صلاحية Contents: Read and write.";
    if (error && error.status === 404) return "المستودع أو الفرع غير موجود. تأكد من اسم المستخدم والمستودع والفرع.";
    if (error && (error.status === 409 || error.status === 422)) return "تعارض مع تعديل آخر على المستودع. أعد المحاولة بعد لحظة.";
    if (error && error.status === 413) return "حجم الملفات أكبر من المسموح. جرّب صوراً أصغر.";
    if (error && error.status === 400) return "طلب النشر غير صالح. تأكد من اسم المستخدم والمستودع والفرع ثم أعد المحاولة.";
    /* رسائل GitHub الإنجليزية الخام لا تصل للمدير؛ تبقى الرسائل العربية المحلية فقط */
    if (error && error.message && /[\u0600-\u06FF]/.test(error.message)) return error.message;
    return `تعذّر النشر على GitHub${error && error.status ? ` (خطأ ${error.status})` : ""}. تحقق من رمز GitHub وصلاحياته ثم أعد المحاولة.`;
  }

  async function testPublishConnection() {
    const button = $("#testPublish");
    if (button) {
      button.disabled = true;
      button.textContent = "جاري الاختبار...";
    }
    const errorBox = $("#publishError");
    if (errorBox) errorBox.hidden = true;
    try {
      const ownerError = publishOwnerError(readPublishForm().owner);
      if (ownerError) throw new Error(ownerError);
      if (!applyPublishForm({ silent: true, skipSchedule: true })) {
        throw new Error("أكمل اسم المستودع ورمز GitHub أولاً.");
      }
      const repo = await githubRequest(repoApiPath());
      await githubRequest(`${repoApiPath()}/git/ref/heads/${branchPath(state.publish.settings.branch)}`);
      if (repo && repo.permissions && repo.permissions.push === false) {
        throw new Error("الرمز يقرأ المستودع لكن لا يملك صلاحية الكتابة. فعّل Contents: Read and write.");
      }
      await githubRequest(`${repoApiPath()}/git/blobs`, {
        method: "POST",
        body: JSON.stringify({ content: textToBase64("test"), encoding: "base64" })
      });
      state.publish.status = "ready";
      state.publish.message = "";
      renderPublishMeta();
      Shop.toast(`الاتصال ناجح — ${repo.full_name || state.publish.settings.repo}`, "success");
      if (state.publish.dirty && state.publish.settings.auto) scheduleAutoPublish();
    } catch (error) {
      state.publish.status = "error";
      state.publish.message = publishErrorText(error);
      renderPublishMeta();
      showPublishError(state.publish.message);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "اختبار الاتصال";
      }
    }
  }

  async function commitFiles(files, message) {
    const base = repoApiPath();
    const branch = state.publish.settings.branch;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const ref = await githubRequest(`${base}/git/ref/heads/${branchPath(branch)}`);
        const headSha = ref && ref.object && ref.object.sha;
        if (!headSha) throw new Error("تعذّر قراءة آخر Commit من GitHub.");
        const headCommit = await githubRequest(`${base}/git/commits/${headSha}`);
        const baseTree = headCommit && headCommit.tree && headCommit.tree.sha;
        if (!baseTree) throw new Error("تعذّر قراءة شجرة الملفات من GitHub.");

        const tree = [];
        for (const file of files) {
          const blob = await githubRequest(`${base}/git/blobs`, {
            method: "POST",
            body: JSON.stringify({ content: file.content, encoding: "base64" })
          });
          tree.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
        }

        const newTree = await githubRequest(`${base}/git/trees`, {
          method: "POST",
          body: JSON.stringify({ base_tree: baseTree, tree })
        });
        const commit = await githubRequest(`${base}/git/commits`, {
          method: "POST",
          body: JSON.stringify({ message, tree: newTree.sha, parents: [headSha] })
        });
        await githubRequest(`${base}/git/refs/heads/${branchPath(branch)}`, {
          method: "PATCH",
          body: JSON.stringify({ sha: commit.sha, force: false })
        });
        return commit;
      } catch (error) {
        lastError = error;
        if (attempt === 0 && (error.status === 409 || error.status === 422)) continue;
        throw error;
      }
    }
    throw lastError || new Error("تعذّر النشر.");
  }

  async function publishNow(options) {
    const opts = options || {};
    if (state.publish.running) return;
    const formOwner = $("#pubOwner") ? $("#pubOwner").value.trim() : "";
    const ownerError = publishOwnerError(formOwner) || publishOwnerError(state.publish.settings.owner);
    if (ownerError) {
      state.publish.status = "error";
      state.publish.message = ownerError;
      state.publish.dirty = true;
      persistPublishSettings();
      renderPublishMeta();
      showPublishError(ownerError);
      if (!opts.auto) {
        switchTab("backup");
        const ownerInput = $("#pubOwner");
        if (ownerInput) ownerInput.focus();
      }
      return;
    }
    if (!isPublishReady()) {
      const message = "لم يُنشر: رمز GitHub غير مضاف أو غير صالح. أضف الرمز من تبويب «النشر والنسخ» ثم انشر من جديد.";
      state.publish.status = "error";
      state.publish.message = message;
      state.publish.dirty = true;
      persistPublishSettings();
      renderPublishMeta();
      Shop.toast(message, "error");
      if (!opts.auto) {
        switchTab("backup");
        window.setTimeout(() => {
          const input = $("#pubToken");
          if (input) input.focus();
        }, 150);
      }
      return;
    }

    clearPublishTimer();
    state.publish.running = true;
    state.publish.status = "publishing";
    state.publish.message = opts.auto ? "النشر التلقائي بدأ..." : "جاري تجهيز البيانات...";
    renderPublishMeta();
    let scheduleAgain = false;

    try {
      const catalog = Shop.getCatalog();
      if (!catalog || !Array.isArray(catalog.products)) throw new Error("لا توجد بيانات لنشرها.");
      const publishedAt = Math.max(Date.now(), (Number(catalog.updatedAt) || 0) + 1);
      catalog.updatedAt = publishedAt;

      const imageFiles = [];
      const imagePaths = new Set();
      const imageUpdates = [];
      const productsForPublish = catalog.products.map((product) => ({ ...product }));
      const dataImages = productsForPublish.filter((product) => /^data:image\//i.test(String(product.image || "")));
      dataImages.forEach((product, index) => {
        const match = /^data:([^;]+);base64,([\s\S]+)$/i.exec(String(product.image || ""));
        if (!match) return;
        const mime = match[1].toLowerCase();
        const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
        const base64 = match[2].replace(/\s+/g, "");
        const hash = sha256(base64).slice(0, 12);
        const safeId = String(product.id || "product").replace(/[^a-zA-Z0-9_-]/g, "-");
        const path = `images/${safeId}-${hash}.${extension}`;
        if (!imagePaths.has(path)) {
          imageFiles.push({ path, content: base64 });
          imagePaths.add(path);
        }
        imageUpdates.push({ id: product.id, path });
        product.image = path;
        state.publish.message = `تجهيز الصور ${index + 1}/${dataImages.length}...`;
        renderPublishMeta();
      });

      const payload = {
        store: catalog.store,
        products: productsForPublish,
        updatedAt: publishedAt
      };
      const json = `${JSON.stringify(payload, null, 2)}\n`;
      const dataJs = `/* البيانات الافتراضية للمتجر — تُستخدم إذا تعذّر تحميل products.json */\nwindow.DEFAULT_CATALOG = ${JSON.stringify(payload, null, 2)};\n`;

      const files = imageFiles.map((file) => ({ path: file.path, content: file.content }));
      files.push({ path: "products.json", content: textToBase64(json) });
      files.push({ path: "js/data.js", content: textToBase64(dataJs) });

      state.publish.message = "جاري إنشاء Commit على GitHub...";
      renderPublishMeta();
      const commit = await commitFiles(files, `نشر تحديثات المتجر — ${formatDate(publishedAt)}`);

      state.publish.settings.lastPublishedAt = publishedAt;
      state.publish.settings.lastCommit = commit.sha;
      state.publish.lastPublishedAt = publishedAt;
      state.publish.lastCommit = commit.sha;
      /* تعديلات أُدخلت أثناء النشر تبقى محفوظة محلياً وبانتظار نشر تالٍ، ولا تُستبدل بالنسخة المنشورة */
      if (Shop.getCatalog() !== catalog) {
        state.publish.dirty = true;
        state.publish.status = "dirty";
        state.publish.message = "تم نشر النسخة السابقة، وبقيت تعديلات جديدة بانتظار النشر.";
        scheduleAgain = true;
        persistPublishSettings();
        renderAdminProducts();
        Shop.refreshStore();
        setSaveState(true);
        Shop.toast("تم النشر، وتوجد تعديلات جديدة بانتظار النشر", "success");
        renderPublishMeta();
      } else {
        imageUpdates.forEach(({ id, path }) => {
          const product = catalog.products.find((item) => item.id === id);
          if (product) product.image = path;
        });
        const localSaved = await Shop.saveCatalog(catalog);
        state.publish.dirty = false;
        state.publish.status = "published";
        state.publish.message = localSaved
          ? "تم النشر بنجاح. GitHub Pages يحدّث الموقع خلال دقيقة تقريباً."
          : "تم النشر على GitHub، لكن تعذّر تحديث النسخة المحلية. حدّث الصفحة لاحقاً.";
        persistPublishSettings();
        renderAdminProducts();
        Shop.refreshStore();
        setSaveState(true);
        Shop.toast("تم النشر للجميع — سيظهر التحديث خلال دقيقة", "success");
        renderPublishMeta();
        verifyPublished(publishedAt);
      }
    } catch (error) {
      state.publish.status = "error";
      state.publish.message = publishErrorText(error);
      state.publish.dirty = true;
      persistPublishSettings();
      Shop.toast(state.publish.message, "error");
      renderPublishMeta();
    } finally {
      state.publish.running = false;
      renderPublishMeta();
      if (scheduleAgain && state.publish.dirty && isPublishReady() && state.publish.settings.auto) {
        scheduleAutoPublish();
      }
    }
  }

  async function verifyPublished(publishedAt) {
    if (!/^https?:$/.test(location.protocol) || /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(location.hostname)) return;
    const url = new URL("products.json", location.href).href;
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 5000));
      if (state.publish.lastPublishedAt !== publishedAt) return;
      try {
        const response = await fetch(`${url}?ts=${Date.now()}`, { cache: "no-store" });
        if (!response.ok) continue;
        const data = await response.json();
        if (Number(data.updatedAt) >= publishedAt) {
          state.publish.status = "published";
          state.publish.message = "تم النشر ويظهر للزوار الآن.";
          renderPublishMeta();
          Shop.toast("تم التأكد من ظهور التحديث على الموقع", "success");
          return;
        }
      } catch (error) {
        /* نعيد المحاولة */
      }
    }
    if (state.publish.lastPublishedAt !== publishedAt) return;
    state.publish.message = "تم الحفظ على GitHub، لكن الموقع لم يحدّث بعد. انتظر دقيقة إضافية أو افتح الرابط.";
    renderPublishMeta();
  }

  function downloadCatalog() {
    const payload = publishedPayload();
    downloadJson("products.json", JSON.stringify(payload, null, 2) + "\n");
    Shop.toast("تم تنزيل products.json — استبدله في GitHub", "success");
  }

  async function copyCatalog() {
    const json = JSON.stringify(publishedPayload(), null, 2);
    try {
      await navigator.clipboard.writeText(json);
      Shop.toast("تم نسخ محتوى products.json", "success");
    } catch (error) {
      const textarea = document.createElement("textarea");
      textarea.value = json;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
        Shop.toast("تم نسخ محتوى products.json", "success");
      } catch (copyError) {
        Shop.toast("تعذّر النسخ، استخدم زر التنزيل بدلاً من ذلك", "error");
      }
      textarea.remove();
    }
  }

  function exportBackup() {
    const catalog = Shop.getCatalog();
    const payload = {
      app: CFG.appName,
      version: CFG.version,
      exportedAt: new Date().toISOString(),
      catalog
    };
    const date = new Date().toISOString().slice(0, 10);
    downloadJson(`نسخة-احتياطية-${date}.json`, JSON.stringify(payload, null, 2) + "\n");
    Shop.toast("تم تنزيل النسخة الاحتياطية", "success");
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const candidate = parsed && parsed.catalog && Array.isArray(parsed.catalog.products) ? parsed.catalog : parsed;
        if (!candidate || !Array.isArray(candidate.products)) {
          throw new Error("الملف لا يحتوي على قائمة منتجات صالحة.");
        }
        if (!window.confirm("سيتم استبدال المنتجات والإعدادات الحالية على هذا الجهاز بمحتوى الملف. متابعة؟")) {
          return;
        }
        const result = await Shop.applyCatalog(candidate, { persist: true });
        renderAdminProducts();
        fillSettings();
        renderBackupMeta();
        if (result.saved) markCatalogDirty();
        setSaveState(result.saved);
        Shop.toast(result.saved ? "تم استيراد البيانات بنجاح" : "تم الاستيراد لكن تعذّر الحفظ", result.saved ? "success" : "error");
      } catch (error) {
        Shop.toast(error.message || "تعذّر قراءة الملف", "error");
      } finally {
        const input = $("#importCatalog");
        if (input) input.value = "";
      }
    };
    reader.onerror = () => {
      Shop.toast("تعذّر قراءة الملف", "error");
      const input = $("#importCatalog");
      if (input) input.value = "";
    };
    reader.readAsText(file);
  }

  async function restorePublished() {
    if (!window.confirm("سيتم حذف التعديلات المحلية على هذا الجهاز وإعادة تحميل النسخة المنشورة من products.json. متابعة؟")) return;
    await Shop.removeCatalog();
    window.location.reload();
  }

  async function resetAll() {
    if (!window.confirm("سيتم حذف كل التعديلات المحلية والسلة وكلمة المرور المخصصة وإعدادات النشر ورمز GitHub من هذا الجهاز. هل أنت متأكد؟")) return;
    await Shop.removeCatalog();
    ["cart", "password", "customerName", "publish", "publishToken", "loyalty", "orderLog", "orderLogLast", "reportReadKey"].forEach((key) => {
      Shop.storage.remove(CFG.storage[key]);
    });
    try {
      sessionStorage.removeItem(CFG.storage.publishToken);
      sessionStorage.removeItem(CFG.storage.adminSession);
    } catch (error) {
      /* تجاهل */
    }
    clearPublishTimer();
    setSession(false);
    window.location.reload();
  }

  async function handleOrderEdit(id, patch) {
    const sync = currentReportSync();
    if (sync.url && sync.readKey && Shop.editRemoteOrderLog) {
      const ok = await Shop.editRemoteOrderLog(sync.url, sync.readKey, id, patch);
      if (!ok) {
        Shop.toast("تعذّر تعديل الجدول المشترك. تأكدي من تحديث كود Google Apps Script ونشره من جديد، ومن مفتاح العرض.", "error");
        return false;
      }
    }
    if (Shop.updateOrderLogEntry) Shop.updateOrderLogEntry(id, patch);
    await renderReports();
    return true;
  }

  async function handleOrderDelete(id) {
    const sync = currentReportSync();
    if (sync.url && sync.readKey && Shop.deleteRemoteOrderLog) {
      const ok = await Shop.deleteRemoteOrderLog(sync.url, sync.readKey, id);
      if (!ok) {
        Shop.toast("تعذّر حذف الطلب من الجدول المشترك. تأكدي من تحديث كود Google Apps Script ونشره من جديد، ومن مفتاح العرض.", "error");
        return false;
      }
    }
    if (Shop.deleteOrderLogEntry) Shop.deleteOrderLogEntry(id);
    await renderReports();
    Shop.toast("تم إلغاء الطلب وتحديث التقارير", "success");
  }

  /* ============================ الأحداث ============================ */

  function bindEvents() {
    $$("[data-admin-open]").forEach((button) => button.addEventListener("click", open));
    $$("[data-admin-close]").forEach((button) => button.addEventListener("click", closePanel));
    $$("[data-admin-logout]").forEach((button) => button.addEventListener("click", logout));

    $$("[data-admin-tab]").forEach((button) => {
      button.addEventListener("click", () => switchTab(button.dataset.adminTab));
    });

    const reportForm = $("#reportForm");
    if (reportForm) {
      reportForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const day = $("#reportDate").value;
        const count = Math.floor(Number($("#reportCount").value) || 0);
        const total = Number($("#reportTotal").value);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
          Shop.toast("اختار تاريخاً صحيحاً", "error");
          return;
        }
        if (count < 1 || count > 999) {
          Shop.toast("عدد الطلبات لازم يكون بين 1 و 999", "error");
          return;
        }
        if (!Number.isFinite(total) || total < 0) {
          Shop.toast("اكتب إجمالي مبيعات صحيح", "error");
          return;
        }
        const entry = typeof Shop.recordOrderLog === "function" ? Shop.recordOrderLog({ day, count, total }) : null;
        if (!entry) {
          Shop.toast("تعذّر حفظ البيانات على هذا الجهاز", "error");
          return;
        }
        $("#reportTotal").value = "";
        $("#reportCount").value = "1";
        renderReports([entry]);
        Shop.toast("أضفنا البيانات للتقارير", "success");
      });
    }

    const reportSyncForm = $("#reportSyncForm");
    if (reportSyncForm) {
      reportSyncForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const url = $("#reportSyncUrl").value.trim();
        const writeKey = $("#reportSyncWriteKey").value.trim();
        const readKey = $("#reportSyncReadKey").value.trim();
        if (!Shop.isValidReportUrl || !Shop.isValidReportUrl(url)) {
          Shop.toast("الرابط لازم يكون رابط «تطبيق الويب» من Google يبدأ بـ script.google.com وينتهي بـ /exec", "error");
          $("#reportSyncUrl").focus();
          return;
        }
        if (writeKey.length < 4 || readKey.length < 4) {
          Shop.toast("المفتاحين لازم يكون كل واحد 4 أحرف على الأقل", "error");
          return;
        }
        if (writeKey === readKey) {
          Shop.toast("مفتاح التسجيل ومفتاح العرض لازم يكونوا مختلفين", "error");
          return;
        }
        setReportSyncStatus("جاري اختبار الربط بالجدول…", "off");
        const data = Shop.fetchRemoteOrderLog ? await Shop.fetchRemoteOrderLog(url, readKey) : null;
        if (!data) {
          setReportSyncStatus("ما قدرت أتصل بالجدول. تأكدي إنك نشرتِه كـ «تطبيق ويب» ومن لديه حق الوصول «أي شخص»، وإن مفتاح العرض صحيح.", "error");
          Shop.toast("فشل اختبار الربط — راجعي الرابط ومفتاح العرض", "error");
          return;
        }
        Shop.storage.set(CFG.storage.reportReadKey, readKey);
        state.reportSync.readKey = readKey;
        const catalog = Shop.getCatalog();
        catalog.store = Object.assign({}, catalog.store, { reportSync: { url, writeKey } });
        const result = await Shop.applyCatalog(catalog, { persist: true });
        setSaveState(result.saved);
        markCatalogDirty();
        renderReports(data);
        if (result.saved) {
          Shop.toast(isPublishReady()
            ? "تم تفعيل التسجيل التلقائي! يُنشر للزبائن خلال حوالي دقيقة"
            : "تم اختبار الربط وحفظه، لكن لازم تربطي النشر مع GitHub وتنشريه عشان أجهزة الزبائن تسجّل تلقائياً",
          isPublishReady() ? "success" : "info");
        } else {
          Shop.toast("تم اختبار الربط، لكن تعذّر حفظ إعداداته على هذا الجهاز", "error");
        }
      });
    }

    const reportRefresh = $("#reportRefresh");
    if (reportRefresh) reportRefresh.addEventListener("click", () => renderReports());

    const clearReportsBtn = $("#clearReportsBtn");
    if (clearReportsBtn) {
      clearReportsBtn.addEventListener("click", () => {
        if (!window.confirm("سيتم مسح الطلبات المحفوظة على هذا الجهاز فقط. هل أنت متأكد؟")) return;
        if (typeof Shop.clearOrderLog === "function") Shop.clearOrderLog();
        renderReports();
        Shop.toast("مسحنا سجل هذا الجهاز");
      });
    }

    const clearSharedReportsBtn = $("#clearSharedReportsBtn");
    if (clearSharedReportsBtn) {
      clearSharedReportsBtn.addEventListener("click", async () => {
        const sync = currentReportSync();
        if (!sync.url || !sync.readKey) return;
        if (!window.confirm("سيتم مسح كل الطلبات من الجدول المشترك لكل الأجهزة. هل أنت متأكد؟")) return;
        const ok = Shop.clearRemoteOrderLog ? await Shop.clearRemoteOrderLog(sync.url, sync.readKey) : false;
        if (!ok) {
          Shop.toast("تعذّر مسح الجدول المشترك", "error");
          return;
        }
        if (typeof Shop.clearOrderLog === "function") Shop.clearOrderLog();
        renderReports([]);
        Shop.toast("مسحنا الجدول المشترك", "success");
      });
    }

    const ordersBody = $("#reportOrdersBody");
    if (ordersBody) {
      ordersBody.addEventListener("click", (event) => {
        const editBtn = event.target.closest("[data-order-edit]");
        if (editBtn) {
          const id = editBtn.dataset.orderEdit;
          const entry = state.reportEntries.find((item) => String(item.id) === String(id));
          if (!entry) return;
          state.editingOrderId = id;
          const dayNode = $("#editOrderDay");
          const countNode = $("#editOrderCount");
          const totalNode = $("#editOrderTotal");
          if (dayNode) dayNode.value = entry.day;
          if (countNode) countNode.value = String(entry.count);
          if (totalNode) totalNode.value = String(entry.total);
          Shop.openModal($("#orderEditModal"), totalNode);
          return;
        }
        const deleteBtn = event.target.closest("[data-order-delete]");
        if (deleteBtn) {
          const id = deleteBtn.dataset.orderDelete;
          if (!window.confirm("سيتم إلغاء هذا الطلب وحذفه من التقارير والجدول المشترك. متابعة؟")) return;
          handleOrderDelete(id);
        }
      });
    }

    const orderEditForm = $("#orderEditForm");
    if (orderEditForm) {
      orderEditForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const id = state.editingOrderId;
        if (!id) return;
        const day = $("#editOrderDay").value;
        const count = Math.floor(Number($("#editOrderCount").value) || 0);
        const total = Number($("#editOrderTotal").value);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || count < 1 || count > 999 || !Number.isFinite(total) || total < 0) {
          Shop.toast("تأكدي من التاريخ وعدد الطلبات والإجمالي", "error");
          return;
        }
        const patch = { day, count, total: Math.round(total * 100) / 100 };
        const ok = await handleOrderEdit(id, patch);
        if (!ok) return;
        Shop.closeModal($("#orderEditModal"));
        state.editingOrderId = null;
        Shop.toast("تم تعديل الطلب وتحديث التقارير", "success");
      });
    }

    const addButtons = ["#addProductBtn", "#addFirstProduct"];
    addButtons.forEach((selector) => {
      const button = $(selector);
      if (button) button.addEventListener("click", () => openProductEditor(null));
    });

    const loginForm = $("#loginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const password = $("#adminPassword").value;
        const error = $("#loginError");
        if (sha256(password) === activePasswordHash()) {
          setSession(true);
          Shop.closeModal($("#loginModal"));
          openPanel();
          Shop.toast("أهلاً بك في لوحة المدير", "success");
        } else {
          if (error) error.hidden = true;
          showLoginError("كلمة المرور غير صحيحة، حاول مرة ثانية.");
          $("#adminPassword").select();
        }
      });
      const passwordInput = $("#adminPassword");
      if (passwordInput) {
        passwordInput.addEventListener("input", () => {
          const error = $("#loginError");
          if (error) error.hidden = true;
        });
      }
    }

    const passToggle = $("#passToggle");
    if (passToggle) {
      passToggle.addEventListener("click", () => {
        const input = $("#adminPassword");
        if (!input) return;
        input.type = input.type === "password" ? "text" : "password";
        input.focus();
      });
    }

    const adminProducts = $("#adminProducts");
    if (adminProducts) {
      adminProducts.addEventListener("click", (event) => {
        const row = event.target.closest(".admin-product");
        if (!row) return;
        const id = row.dataset.id;
        if (event.target.closest("[data-edit]")) {
          openProductEditor(id);
          return;
        }
        if (event.target.closest("[data-delete]")) {
          deleteProduct(id);
          return;
        }
        const moveButton = event.target.closest("[data-move]");
        if (moveButton && !moveButton.disabled) {
          moveProduct(id, moveButton.dataset.move === "up" ? -1 : 1);
        }
      });

      adminProducts.addEventListener("change", (event) => {
        const toggle = event.target.closest("[data-toggle]");
        if (!toggle) return;
        const row = toggle.closest(".admin-product");
        if (!row) return;
        toggleAvailability(row.dataset.id, toggle.checked);
      });
    }

    const productForm = $("#productForm");
    if (productForm) productForm.addEventListener("submit", saveProduct);

    ["#prodPrice", "#prodOldPrice"].forEach((selector) => {
      const input = $(selector);
      if (input) input.addEventListener("input", updateDiscountHint);
    });

    const addExtraBtn = $("#addExtraBtn");
    if (addExtraBtn) addExtraBtn.addEventListener("click", addExtraRow);

    const extrasRows = $("#extrasRows");
    if (extrasRows) {
      extrasRows.addEventListener("click", (event) => {
        const removeButton = event.target.closest("[data-extra-remove]");
        if (!removeButton) return;
        const row = removeButton.closest(".extra-row");
        if (!row) return;
        removeExtraRow(Number(row.dataset.index));
      });
    }

    const imageFile = $("#imageFile");
    if (imageFile) {
      imageFile.addEventListener("change", async () => {
        const file = imageFile.files && imageFile.files[0];
        if (!file) return;
        Shop.requestPersistentStorage();
        const box = $("#imagePreview");
        if (box) box.innerHTML = "<span>جارٍ معالجة الصورة...</span>";
        try {
          const compressed = await compressImage(file);
          state.editingImage = compressed;
          $("#prodImageUrl").value = "";
          setPreview(compressed);
          Shop.toast(`تم تجهيز الصورة وضغطها (${formatBytes(dataUrlBytes(compressed))})`, "success");
        } catch (error) {
          setPreview(state.editingImage);
          Shop.toast(error.message || "تعذّر معالجة الصورة", "error");
        } finally {
          imageFile.value = "";
        }
      });
    }

    const imageUrl = $("#prodImageUrl");
    if (imageUrl) {
      imageUrl.addEventListener("input", () => {
        const value = imageUrl.value.trim();
        state.editingImage = value;
        setPreview(value);
      });
    }

    const removeImage = $("#removeImage");
    if (removeImage) {
      removeImage.addEventListener("click", () => {
        state.editingImage = "";
        $("#prodImageUrl").value = "";
        setPreview("");
      });
    }

    const settingsForm = $("#settingsForm");
    if (settingsForm) settingsForm.addEventListener("submit", saveSettings);

    const passwordForm = $("#passwordForm");
    if (passwordForm) passwordForm.addEventListener("submit", changePassword);

    const publishForm = $("#publishForm");
    if (publishForm) publishForm.addEventListener("submit", savePublishForm);

    const testPublishButton = $("#testPublish");
    if (testPublishButton) testPublishButton.addEventListener("click", testPublishConnection);

    const forgetTokenButton = $("#forgetToken");
    if (forgetTokenButton) forgetTokenButton.addEventListener("click", forgetPublishToken);

    $$("[data-publish-now]").forEach((button) => {
      button.addEventListener("click", () => publishNow({ auto: false }));
    });

    const publishRetry = $("#publishRetry");
    if (publishRetry) publishRetry.addEventListener("click", () => publishNow({ auto: false }));

    ["pubAuto", "pubRemember"].forEach((id) => {
      const input = document.getElementById(id);
      if (input) input.addEventListener("change", savePublishToggles);
    });

    /* تنبيه قبل إغلاق الصفحة وتعديلات لم تُنشر بعد، حتى لا تضيع بصمت */
    window.addEventListener("beforeunload", (event) => {
      if (state.publish.dirty && !state.publish.running) {
        event.preventDefault();
        event.returnValue = "";
      }
    });

    window.addEventListener("online", () => {
      if (state.publish.dirty && isPublishReady() && state.publish.settings.auto) {
        scheduleAutoPublish();
      }
    });

    const downloadButton = $("#downloadCatalog");
    if (downloadButton) downloadButton.addEventListener("click", downloadCatalog);

    const copyButton = $("#copyCatalog");
    if (copyButton) copyButton.addEventListener("click", copyCatalog);

    const exportButton = $("#exportBackup");
    if (exportButton) exportButton.addEventListener("click", exportBackup);

    const importInput = $("#importCatalog");
    if (importInput) {
      importInput.addEventListener("change", () => {
        const file = importInput.files && importInput.files[0];
        if (file) importBackup(file);
      });
    }

    const restoreButton = $("#restorePublished");
    if (restoreButton) restoreButton.addEventListener("click", restorePublished);

    const resetButton = $("#resetAll");
    if (resetButton) resetButton.addEventListener("click", resetAll);
  }

  loadPublishSettings();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.Admin = { open, closePanel, logout, sha256 };
})();
