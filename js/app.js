/* ============================================================
   متجر الطلبات — منطق الواجهة والسلة والطلب
   ============================================================ */
(function () {
  "use strict";

  const CFG = window.APP_CONFIG;
  const DEFAULT_CATALOG = window.DEFAULT_CATALOG;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const LOYALTY_TARGET = 10;

  const state = {
    catalog: null,
    cart: [],
    customizer: { productId: null, qty: 1, reward: false, extras: {} },
    filter: "all",
    search: "",
    customer: { name: "", phone: "" },
    currentOrder: { message: "", channel: "whatsapp" },
    lastFocus: null,
    ready: false,
    loyalty: { orders: 0, rewardsClaimed: 0 },
    freePickActive: false
  };

  const storage = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (error) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (error) {
        return false;
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(key);
      } catch (error) {
        /* تجاهل */
      }
    }
  };

  /* ============================================================
     تخزين القائمة في IndexedDB — مساحة أكبر بكثير من localStorage
     (الصور المرفوعة كانت تملأ الحد ~5 ميجابايت بسرعة)
     ============================================================ */
  const CATALOG_DB = { name: "eclat-sweet", version: 1, store: "kv", key: "catalog" };
  let catalogPersistRequested = false;

  const catalogDB = (() => {
    let dbPromise = null;
    let supported = typeof indexedDB !== "undefined";

    function open() {
      if (!supported) return Promise.reject(new Error("IndexedDB غير متاح"));
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve, reject) => {
        let request;
        try {
          request = indexedDB.open(CATALOG_DB.name, CATALOG_DB.version);
        } catch (error) {
          supported = false;
          reject(error);
          return;
        }
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(CATALOG_DB.store)) {
            db.createObjectStore(CATALOG_DB.store);
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => db.close();
          resolve(db);
        };
        request.onerror = () => {
          supported = false;
          reject(request.error || new Error("تعذّر فتح قاعدة البيانات"));
        };
        request.onblocked = () => {
          reject(new Error("قاعدة البيانات مشغولة في نافذة أخرى"));
        };
      });
      return dbPromise;
    }

    function run(mode, action) {
      return open().then((db) => new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(CATALOG_DB.store, mode);
        } catch (error) {
          reject(error);
          return;
        }
        const store = tx.objectStore(CATALOG_DB.store);
        let request;
        try {
          request = action(store);
        } catch (error) {
          reject(error);
          return;
        }
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onerror = () => reject(tx.error || new Error("خطأ في قاعدة البيانات"));
        tx.onabort = () => reject(tx.error || new Error("أُلغيت عملية الحفظ"));
      }));
    }

    return {
      get available() { return supported; },
      get: () => run("readonly", (store) => store.get(CATALOG_DB.key)),
      set: (value) => run("readwrite", (store) => store.put(value, CATALOG_DB.key)),
      remove: () => run("readwrite", (store) => store.delete(CATALOG_DB.key))
    };
  })();

  function isValidCatalog(value) {
    return Boolean(value && typeof value === "object" && Array.isArray(value.products) && value.store);
  }

  async function readStoredCatalog() {
    let stored = null;
    if (catalogDB.available) {
      try {
        stored = await catalogDB.get();
      } catch (error) {
        stored = null;
      }
    }
    const legacy = storage.get(CFG.storage.catalog, null);
    if (isValidCatalog(stored)) return stored;
    if (!isValidCatalog(legacy)) return null;

    /* ترحيل تلقائي مرة واحدة من localStorage إلى IndexedDB */
    if (catalogDB.available) {
      try {
        await catalogDB.set(legacy);
        storage.remove(CFG.storage.catalog);
      } catch (error) {
        /* نبقى على localStorage إذا فشل الترحيل */
      }
    }
    return legacy;
  }

  async function saveCatalog(value) {
    if (catalogDB.available) {
      try {
        await catalogDB.set(value);
        storage.remove(CFG.storage.catalog);
        return true;
      } catch (error) {
        /* نحاول localStorage كخطة بديلة */
      }
    }
    return storage.set(CFG.storage.catalog, value);
  }

  async function removeCatalog() {
    if (catalogDB.available) {
      try {
        await catalogDB.remove();
      } catch (error) {
        /* تجاهل */
      }
    }
    storage.remove(CFG.storage.catalog);
  }

  function requestPersistentStorage() {
    if (catalogPersistRequested) return;
    catalogPersistRequested = true;
    try {
      if (navigator.storage && typeof navigator.storage.persist === "function") {
        navigator.storage.persist().catch(() => {});
      }
    } catch (error) {
      /* تجاهل */
    }
  }

  const escapeHtml = (value) =>
    String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));

  const escapeXml = (value) =>
    String(value == null ? "" : value).replace(/[<>&"']/g, (char) => ({
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      '"': "&quot;",
      "'": "&apos;"
    }[char]));

  const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

  function toNumber(value, fallback = 0) {
    if (value === "" || value === null || value === undefined) return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function parsePrice(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) && value >= 0 ? value : NaN;
    }
    let text = String(value == null ? "" : value)
      .replace(/[\u200e\u200f\u061c]/g, "")
      .trim();
    if (!text || text.includes("-")) return NaN;
    text = text
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
      .replace(/[٫،,]/g, ".")
      .replace(/[^\d.]/g, "");
    if (!text || !/\d/.test(text)) return NaN;
    const number = Number(text);
    return Number.isFinite(number) && number >= 0 ? number : NaN;
  }

  function formatAmount(value) {
    const number = round2(toNumber(value));
    return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  }

  function formatPrice(value) {
    const currency = state.catalog && state.catalog.store ? state.catalog.store.currency : CFG.currency;
    return currency ? `${formatAmount(value)} ${currency}` : formatAmount(value);
  }

  function normalizePhone(value) {
    let digits = String(value == null ? "" : value).replace(/[^\d]/g, "");
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (digits.startsWith("0") && digits.length === 10) digits = "970" + digits.slice(1);
    return digits || CFG.whatsapp;
  }

  function formatPhoneDisplay(value) {
    const digits = normalizePhone(value);
    if (digits.length === 12 && digits.startsWith("970")) {
      return `+970 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
    }
    return "+" + digits;
  }

  function waLink(text) {
    const phone = normalizePhone(state.catalog.store.whatsapp);
    return `https://wa.me/${phone}${text ? "?text=" + encodeURIComponent(text) : ""}`;
  }

  function messengerLink(text) {
    const handle = String(CFG.messenger || "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?(m\.me|facebook\.com)\//i, "").replace(/\/+$/, "");
    return `https://m.me/${encodeURIComponent(handle)}${text ? "?text=" + encodeURIComponent(text) : ""}`;
  }

  const normalizeText = (value) =>
    String(value == null ? "" : value)
      .toLowerCase()
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ـ/g, "")
      .replace(/\s+/g, " ")
      .trim();

  function normalizeExtras(raw) {
    if (!Array.isArray(raw)) return [];
    const used = new Set();
    return raw.map((extra, index) => {
      const item = extra && typeof extra === "object" ? extra : {};
      const name = String(item.name || "").trim().slice(0, 40);
      if (!name) return null;
      let id = String(item.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
      if (!id || used.has(id)) id = `x_${index}_${used.size}`;
      used.add(id);
      const price = parsePrice(item.price);
      return {
        id,
        name,
        price: Number.isFinite(price) ? Math.round(price * 100) / 100 : 0,
        available: item.available !== false
      };
    }).filter(Boolean).slice(0, 20);
  }

  function normalizeCatalog(raw) {
    const base = DEFAULT_CATALOG;
    const source = raw && typeof raw === "object" ? raw : {};
    const rawStore = source.store && typeof source.store === "object" ? source.store : {};

    const store = {
      name: String(rawStore.name || base.store.name).trim() || base.store.name,
      tagline: String(rawStore.tagline == null ? base.store.tagline : rawStore.tagline).trim(),
      whatsapp: normalizePhone(rawStore.whatsapp || base.store.whatsapp || CFG.whatsapp),
      currency: String(rawStore.currency == null ? base.store.currency : rawStore.currency).trim().slice(0, 4),
      deliveryFee: Math.max(0, toNumber(rawStore.deliveryFee, base.store.deliveryFee)),
      hours: String(rawStore.hours == null ? base.store.hours : rawStore.hours).trim(),
      note: String(rawStore.note == null ? base.store.note : rawStore.note).trim(),
      reportSync: {
        url: isValidReportUrl(rawStore.reportSync && rawStore.reportSync.url) ? String(rawStore.reportSync.url).trim() : "",
        writeKey: String(rawStore.reportSync && rawStore.reportSync.writeKey || "").trim().slice(0, 80)
      }
    };

    const products = (Array.isArray(source.products) ? source.products : []).map((product, index) => {
      const item = product && typeof product === "object" ? product : {};
      const name = String(item.name || "").trim() || `منتج ${index + 1}`;
      const price = Math.max(0, toNumber(item.price, 0));
      const oldPrice = Math.max(0, toNumber(item.oldPrice ?? item.compareAtPrice, 0));
      return {
        id: String(item.id || "").trim() || `p_${Date.now().toString(36)}_${index}`,
        name,
        description: String(item.description || "").trim(),
        note: String(item.note == null ? "" : item.note).trim().slice(0, 280),
        price,
        oldPrice: oldPrice > price ? oldPrice : 0,
        category: String(item.category || "عام").trim() || "عام",
        image: String(item.image || "").trim(),
        available: item.available !== false,
        extras: normalizeExtras(item.extras),
        extrasRequired: Math.max(0, Math.min(99, Math.floor(toNumber(item.extrasRequired, 0))))
      };
    });

    return {
      updatedAt: Number(source.updatedAt) || 0,
      store,
      products
    };
  }

  async function fetchPublishedCatalog() {
    try {
      const response = await fetch(`products.json?ts=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) return null;
      const data = await response.json();
      if (!data || typeof data !== "object" || !Array.isArray(data.products)) return null;
      return data;
    } catch (error) {
      return null;
    }
  }

  async function loadCatalog() {
    const local = await readStoredCatalog();
    const remote = await fetchPublishedCatalog();

    const localCatalog = isValidCatalog(local) ? normalizeCatalog(local) : null;
    const remoteCatalog = isValidCatalog(remote) ? normalizeCatalog(remote) : null;

    if (remoteCatalog) {
      const localTime = localCatalog ? Number(localCatalog.updatedAt) || 0 : 0;
      const remoteTime = Number(remoteCatalog.updatedAt) || 0;
      const publishSettings = storage.get(CFG.storage.publish, null);
      const hasPublishSetup = Boolean(publishSettings && typeof publishSettings === "object");
      const hasPendingLocal = Boolean(publishSettings && publishSettings.dirty === true);
      /* نسخة محفوظة أحدث من المنشور على جهاز فيه إعدادات نشر = تعديلات مدير لم تُنشر بعد، تبقى له فقط */
      const hasUnpublishedLocal = Boolean(
        localCatalog && localTime > remoteTime && (hasPendingLocal || hasPublishSetup)
      );
      if (hasUnpublishedLocal) return localCatalog;
      /* المنشور هو المرجع: الزبون الذي عنده نسخة قديمة محفوظة يرى التحديث ويُحدَّث مخزنه */
      if (!localCatalog || localTime < remoteTime) {
        try {
          await saveCatalog(remoteCatalog);
        } catch (error) {
          /* العرض يتم من الذاكرة حتى لو فشل الحفظ */
        }
      }
      return remoteCatalog;
    }
    if (localCatalog) return localCatalog;
    return normalizeCatalog(DEFAULT_CATALOG);
  }

  /* كميات الإضافات في السلة: الشكل الجديد [{id, qty}]، مع قبول الشكل القديم ["x1"] (= كمية 1) */
  function clampExtraQty(value) {
    return Math.max(0, Math.min(99, Math.floor(toNumber(value, 0))));
  }

  function normalizeCartExtras(raw) {
    let entries = [];
    if (Array.isArray(raw)) {
      entries = raw;
    } else if (raw && typeof raw === "object") {
      entries = Object.keys(raw).map((id) => ({ id, qty: raw[id] }));
    }
    const byId = new Map();
    entries.forEach((entry) => {
      let id = "";
      let qty = 1;
      if (typeof entry === "string") {
        id = entry.trim();
        qty = 1;
      } else if (entry && typeof entry === "object") {
        id = String(entry.id || "").trim();
        qty = clampExtraQty(entry.qty != null ? entry.qty : entry.quantity);
        if (entry.qty == null && entry.quantity == null) qty = 1;
      } else {
        return;
      }
      if (!id) return;
      const amount = clampExtraQty(qty);
      if (amount <= 0) return;
      byId.set(id, Math.min(99, (byId.get(id) || 0) + amount));
    });
    return Array.from(byId.entries())
      .map(([id, qty]) => ({ id, qty }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function extrasKeyPart(extras) {
    return normalizeCartExtras(extras).map((extra) => `${extra.id}:${extra.qty}`).join("+");
  }

  function filterAllowedCartExtras(raw, allowed) {
    return normalizeCartExtras(raw).filter((extra) => allowed.has(extra.id));
  }

  function lineKey(productId, extras) {
    return `${productId}@@${extrasKeyPart(extras)}`;
  }

  function productById(id) {
    return state.catalog ? state.catalog.products.find((item) => item.id === id) : null;
  }

  function availableExtras(product) {
    if (!product || !Array.isArray(product.extras)) return [];
    return product.extras.filter((extra) => extra && extra.available !== false);
  }

  function extrasRequiredTotal(product) {
    if (!product) return 0;
    return Math.max(0, Math.min(99, Math.floor(toNumber(product.extrasRequired, 0))));
  }

  function extrasSelectionCount(extras) {
    return (Array.isArray(extras) ? extras : []).reduce((sum, item) => sum + clampExtraQty(item && item.qty), 0);
  }

  function extrasRequirementProgress(product, selectedExtras) {
    const required = extrasRequiredTotal(product);
    const count = extrasSelectionCount(selectedExtras);
    const hasExtras = availableExtras(product).length > 0;
    const active = required > 0 && hasExtras;
    return {
      required: active ? required : 0,
      rawRequired: required,
      count,
      met: !active || count === required,
      remaining: active ? Math.max(0, required - count) : 0
    };
  }

  function extraPrice(extra) {
    return Math.max(0, toNumber(extra && extra.price, 0));
  }

  function mergeCartLines(lines) {
    const merged = [];
    (lines || []).forEach((line) => {
      if (!line || !line.productId || !(line.qty > 0)) return;
      const extras = normalizeCartExtras(line.extras);
      const isReward = Boolean(line.isReward);
      const key = isReward ? `reward@@${line.productId}@@${extrasKeyPart(extras)}` : lineKey(line.productId, extras);
      const qty = isReward ? 1 : Math.min(99, Math.floor(toNumber(line.qty, 0)));
      if (qty <= 0) return;
      const existing = merged.find((item) => item.key === key);
      if (existing) {
        if (!isReward) existing.qty = Math.min(99, existing.qty + qty);
      } else {
        merged.push({ key, productId: line.productId, qty, extras, isReward });
      }
    });
    return merged;
  }

  function sanitizeCart(raw) {
    if (raw && typeof raw === "object" && !Array.isArray(raw) && Array.isArray(raw.lines)) {
      return sanitizeCart(raw.lines);
    }
    const lines = [];
    if (Array.isArray(raw)) {
      raw.forEach((line) => {
        if (!line || typeof line !== "object") return;
        const qty = Math.floor(toNumber(line.qty, 0));
        if (qty <= 0) return;
        lines.push({
          productId: String(line.productId || "").trim(),
          qty,
          extras: normalizeCartExtras(line.extras),
          isReward: Boolean(line.isReward)
        });
      });
    } else if (raw && typeof raw === "object") {
      Object.keys(raw).forEach((id) => {
        const qty = Math.floor(toNumber(raw[id], 0));
        if (qty > 0) lines.push({ productId: id, qty, extras: [], isReward: false });
      });
    }
    return mergeCartLines(lines);
  }

  function normalizeLoyalty(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    return {
      orders: Math.max(0, Math.floor(toNumber(source.orders, 0))),
      rewardsClaimed: Math.max(0, Math.floor(toNumber(source.rewardsClaimed, 0)))
    };
  }

  function loadLoyalty() {
    state.loyalty = normalizeLoyalty(storage.get(CFG.storage.loyalty, null));
  }

  function saveLoyalty() {
    storage.set(CFG.storage.loyalty, state.loyalty);
  }

  /* ============================ سجل الطلبات (تقارير محلية) ============================ */

  function normalizeOrderLogEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    const at = String(raw.at || "").trim();
    const date = at ? new Date(at) : null;
    const validDate = date && !Number.isNaN(date.getTime()) ? date : null;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.day || "")) ? String(raw.day) : (validDate ? toDateInputValue(validDate) : "");
    if (!day) return null;
    const total = round2(Math.max(0, toNumber(raw.total, 0)));
    const count = Math.max(0, Math.floor(toNumber(raw.count, 0)));
    return {
      id: String(raw.id || "").trim() || `o_${Date.now().toString(36)}`,
      at: validDate ? validDate.toISOString() : `${day}T00:00:00.000Z`,
      day,
      total,
      count,
      deliveryDate: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.deliveryDate || "")) ? String(raw.deliveryDate) : ""
    };
  }

  function loadOrderLog() {
    const raw = storage.get(CFG.storage.orderLog, []);
    const list = Array.isArray(raw) ? raw : [];
    return list.map(normalizeOrderLogEntry).filter(Boolean).slice(-1000);
  }

  function saveOrderLog(entries) {
    return storage.set(CFG.storage.orderLog, Array.isArray(entries) ? entries.slice(-1000) : []);
  }

  function clearOrderLog() {
    return saveOrderLog([]);
  }

  function updateOrderLogEntry(id, patch) {
    const key = String(id || "");
    if (!key) return false;
    const entries = loadOrderLog();
    let changed = false;
    const next = entries.map((entry) => {
      if (String(entry.id) !== key) return entry;
      const updated = normalizeOrderLogEntry(Object.assign({}, entry, patch || {}, { id: entry.id, at: entry.at }));
      if (updated) changed = true;
      return updated || entry;
    });
    if (changed) saveOrderLog(next);
    return changed;
  }

  function deleteOrderLogEntry(id) {
    const key = String(id || "");
    if (!key) return false;
    const entries = loadOrderLog();
    const next = entries.filter((entry) => String(entry.id) !== key);
    if (next.length === entries.length) return false;
    saveOrderLog(next);
    return true;
  }

  function isValidReportUrl(value) {
    return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\/?$/.test(String(value || "").trim());
  }

  function getReportSyncSettings() {
    const store = state.catalog && state.catalog.store ? state.catalog.store : {};
    const sync = store.reportSync && typeof store.reportSync === "object" ? store.reportSync : {};
    return {
      url: isValidReportUrl(sync.url) ? String(sync.url).trim() : "",
      writeKey: String(sync.writeKey || "").trim()
    };
  }

  /* إرسال الطلب المؤكد إلى الجدول المشترك (من أي جهاز) مع قراءة نتيجة التسجيل */
  function postRemoteOrderLog(entry) {
    const sync = getReportSyncSettings();
    if (!sync.url || !sync.writeKey || !entry) return Promise.resolve(false);
    try {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), 12000) : null;
      return fetch(sync.url, {
        method: "POST",
        mode: "cors",
        signal: controller ? controller.signal : undefined,
        body: new URLSearchParams({
          action: "log",
          writeKey: sync.writeKey,
          id: entry.id,
          day: entry.day,
          at: entry.at,
          total: String(entry.total || 0),
          count: String(entry.count || 1),
          deliveryDate: entry.deliveryDate || "",
          source: "site"
        })
      })
        .then((response) => response.ok ? response.json() : null)
        .then((data) => Boolean(data && data.ok && data.id))
        .catch(() => false)
        .finally(() => { if (timer) window.clearTimeout(timer); });
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  let reportJsonpSeq = 0;
  function remoteReportRequest(url, readKey, action, params, callback) {
    if (!isValidReportUrl(url) || !String(readKey || "").trim()) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const cbName = `__eclatReport_${Date.now().toString(36)}_${++reportJsonpSeq}`;
      const script = document.createElement("script");
      let done = false;
      const cleanup = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        delete window[cbName];
        if (script.parentNode) script.parentNode.removeChild(script);
      };
      const timer = window.setTimeout(() => {
        cleanup();
        resolve(null);
      }, 10000);
      window[cbName] = (data) => {
        cleanup();
        if (callback) callback(data);
        resolve(data && data.ok ? data : null);
      };
      script.onerror = () => {
        cleanup();
        resolve(null);
      };
      const query = new URLSearchParams({
        action: action || "stats",
        readKey: String(readKey).trim(),
        callback: cbName,
        _: String(Date.now())
      });
      Object.keys(params || {}).forEach((key) => {
        if (params[key] !== undefined && params[key] !== null) query.set(key, String(params[key]));
      });
      const sep = String(url).includes("?") ? "&" : "?";
      script.src = `${url}${sep}${query.toString()}`;
      document.head.appendChild(script);
    });
  }

  function fetchRemoteOrderLog(url, readKey) {
    return remoteReportRequest(url, readKey, "stats").then((data) =>
      data && Array.isArray(data.entries) ? data.entries : null
    );
  }

  function fetchRemoteReportInfo(url, readKey) {
    return remoteReportRequest(url, readKey, "info").then((data) =>
      data && data.ok && Number.isFinite(Number(data.rows)) ? data : null
    );
  }

  function clearRemoteOrderLog(url, readKey) {
    return remoteReportRequest(url, readKey, "clear").then((data) => Boolean(data && data.ok));
  }

  function editRemoteOrderLog(url, readKey, id, patch) {
    return remoteReportRequest(url, readKey, "edit", Object.assign({ id }, patch || {}))
      .then((data) => Boolean(data && data.ok));
  }

  function deleteRemoteOrderLog(url, readKey, id) {
    return remoteReportRequest(url, readKey, "delete", { id })
      .then((data) => Boolean(data && data.ok));
  }

  const RECORD_DEDUPE_MS = 10 * 60 * 1000;
  function recordOrderLog(summary, onRemoteResult) {
    const source = summary && typeof summary === "object" ? summary : {};
    const now = new Date();
    const today = toDateInputValue(now);
    const manualDay = /^\d{4}-\d{2}-\d{2}$/.test(String(source.day || "")) ? String(source.day) : "";
    const day = manualDay || today;
    const dedupeKey = String(source.dedupeKey || "").trim();
    if (dedupeKey) {
      const last = storage.get(CFG.storage.orderLogLast, null);
      if (last && typeof last === "object" && String(last.key || "") === dedupeKey
        && now.getTime() - (Number(last.at) || 0) < RECORD_DEDUPE_MS) {
        return null;
      }
    }
    const entry = normalizeOrderLogEntry({
      id: `o_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      at: day === today ? now.toISOString() : `${day}T12:00:00.000Z`,
      day,
      total: round2(Math.max(0, toNumber(source.total, 0))),
      count: Math.max(0, Math.floor(toNumber(source.count, 0))),
      deliveryDate: String(source.deliveryDate || "")
    });
    if (!entry) return null;
    const entries = loadOrderLog();
    entries.push(entry);
    saveOrderLog(entries);
    if (dedupeKey) storage.set(CFG.storage.orderLogLast, { key: dedupeKey, at: now.getTime() });
    postRemoteOrderLog(entry).then((ok) => {
      if (typeof onRemoteResult === "function") onRemoteResult(ok);
    });
    return entry;
  }

  function orderEntrySignature(entry) {
    return [
      String(entry.day || ""),
      String(entry.at || ""),
      String(round2(toNumber(entry.total, 0))),
      String(Math.max(0, Math.floor(toNumber(entry.count, 0))))
    ].join("|");
  }

  /* الجدول المشترك هو المرجع عند وجوده، عشان تعديل/حذف طلب ما يرجع يظهر من نسخة محلية قديمة */
  function mergeOrderEntries(localList, remoteList) {
    const remote = [];
    const seenIds = new Set();
    const seenKeys = new Set();
    (Array.isArray(remoteList) ? remoteList : []).forEach((raw) => {
      const entry = normalizeOrderLogEntry(raw);
      if (!entry) return;
      const key = orderEntrySignature(entry);
      if (seenIds.has(entry.id) || seenKeys.has(key)) return;
      seenIds.add(entry.id);
      seenKeys.add(key);
      remote.push(entry);
    });
    (Array.isArray(localList) ? localList : []).forEach((raw) => {
      const entry = normalizeOrderLogEntry(raw);
      if (!entry) return;
      const key = orderEntrySignature(entry);
      if (seenIds.has(entry.id) || seenKeys.has(key)) return;
      seenIds.add(entry.id);
      seenKeys.add(key);
      remote.push(entry);
    });
    return remote;
  }

  function getMergedOrderEntries(remoteEntries) {
    return mergeOrderEntries(loadOrderLog(), remoteEntries)
      .sort((a, b) => String(b.at).localeCompare(String(a.at)) || String(b.id).localeCompare(String(a.id)));
  }

  function getOrderDailyStats(windowDays = 30, remoteEntries = null) {
    const entries = mergeOrderEntries(loadOrderLog(), remoteEntries)
      .sort((a, b) => String(a.day).localeCompare(String(b.day)) || String(a.at).localeCompare(String(b.at)));
    const byDay = new Map();
    entries.forEach((entry) => {
      const current = byDay.get(entry.day) || { day: entry.day, orders: 0, revenue: 0, items: 0 };
      current.orders += 1;
      current.revenue = round2(current.revenue + Math.max(0, toNumber(entry.total, 0)));
      if (entry.count > 0) current.items += entry.count;
      byDay.set(entry.day, current);
    });

    const allDays = Array.from(byDay.values()).sort((a, b) => a.day.localeCompare(b.day));
    let best = null;
    let totalRevenue = 0;
    let totalOrders = 0;
    allDays.forEach((day) => {
      day.revenue = round2(day.revenue);
      totalRevenue = round2(totalRevenue + day.revenue);
      totalOrders += day.orders;
      if (!best || day.revenue > best.revenue || (day.revenue === best.revenue && day.orders > best.orders)) best = day;
    });

    /* نافذة متصلة (بما فيها الأيام بدون طلبات) عشان المقارنة تكون مع اليوم السابق فعلاً */
    const minSpan = Math.max(1, Math.min(365, Math.floor(toNumber(windowDays, 30)) || 30));
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    let startOffset = minSpan - 1;
    if (allDays.length) {
      const first = parseDateInputValue(allDays[0].day);
      const last = parseDateInputValue(allDays[allDays.length - 1].day);
      if (first) {
        const diff = Math.round((end.getTime() - first.getTime()) / 86400000);
        if (diff > startOffset) startOffset = diff;
      }
      if (last && last.getTime() > end.getTime()) end.setTime(last.getTime());
    }
    const span = Math.max(1, Math.min(365, startOffset + 1));
    const days = [];
    for (let offset = span - 1; offset >= 0; offset -= 1) {
      const date = new Date(end.getFullYear(), end.getMonth(), end.getDate() - offset);
      const key = toDateInputValue(date);
      const found = byDay.get(key);
      days.push({
        day: key,
        orders: found ? found.orders : 0,
        revenue: found ? found.revenue : 0,
        items: found ? found.items : 0,
        isBest: Boolean(best && best.day === key),
        hasPrev: false,
        change: 0,
        changePct: null
      });
    }
    for (let index = 1; index < days.length; index += 1) {
      days[index].hasPrev = true;
      const prev = days[index - 1].revenue;
      const current = days[index].revenue;
      days[index].change = round2(current - prev);
      days[index].changePct = prev > 0 ? Math.round(((current - prev) / prev) * 100) : (current > 0 ? 100 : 0);
    }

    return { entries, days, allDays, best, totalRevenue: round2(totalRevenue), totalOrders, windowDays: span };
  }

  function loyaltyEarnedCount() {
    return Math.floor(Math.max(0, Math.floor(toNumber(state.loyalty && state.loyalty.orders, 0))) / LOYALTY_TARGET);
  }

  function loyaltyAvailableCount() {
    return Math.max(0, loyaltyEarnedCount() - Math.max(0, Math.floor(toNumber(state.loyalty && state.loyalty.rewardsClaimed, 0))) - rewardLinesInCart());
  }

  function loyaltyProgress() {
    const orders = Math.max(0, Math.floor(toNumber(state.loyalty && state.loyalty.orders, 0)));
    const cycle = orders % LOYALTY_TARGET;
    return {
      orders,
      target: LOYALTY_TARGET,
      cycle,
      remaining: cycle === 0 ? 0 : (LOYALTY_TARGET - cycle),
      unlocked: loyaltyAvailableCount() > 0
    };
  }

  function rewardLinesInCart() {
    return state.cart.filter((line) => line && line.isReward).length;
  }

  function canPickFreeReward() {
    return loyaltyAvailableCount() > 0;
  }

  function pruneCart() {
    if (!state.catalog) return;
    const available = new Map();
    state.catalog.products.forEach((product) => {
      if (product.available) available.set(product.id, product);
    });
    const next = [];
    let rewardKept = 0;
    const maxRewards = Math.max(0, loyaltyEarnedCount() - Math.max(0, Math.floor(toNumber(state.loyalty && state.loyalty.rewardsClaimed, 0))));
    state.cart.forEach((line) => {
      const product = available.get(line.productId);
      if (!product) return;
      const allowed = new Set(availableExtras(product).map((extra) => extra.id));
      const extras = filterAllowedCartExtras(line.extras, allowed);
      const isReward = Boolean(line && line.isReward);
      if (isReward) {
        if (rewardKept >= maxRewards) return;
        rewardKept += 1;
        next.push({ productId: line.productId, qty: 1, extras, isReward: true });
        return;
      }
      next.push({ productId: line.productId, qty: line.qty, extras, isReward: false });
    });
    state.cart = mergeCartLines(next);
  }

  function saveCart() {
    storage.set(CFG.storage.cart, { version: 3, lines: state.cart });
  }

  function getCartItems() {
    const byId = new Map(state.catalog.products.map((product) => [product.id, product]));
    return state.cart
      .map((line, index) => {
        const product = byId.get(line.productId);
        const qty = Math.min(99, Math.max(0, Math.floor(toNumber(line.qty, 0))));
        if (!product || qty <= 0) return null;
        const extras = normalizeCartExtras(line.extras)
          .map((chosen) => {
            const extra = (product.extras || []).find((item) => item.id === chosen.id);
            if (!extra || extra.available === false) return null;
            return {
              id: extra.id,
              name: extra.name,
              price: extraPrice(extra),
              qty: chosen.qty,
              available: extra.available !== false
            };
          })
          .filter(Boolean);
        const isReward = Boolean(line.isReward);
        const unit = isReward ? 0 : round2(Number(product.price || 0) + extras.reduce((sum, extra) => sum + extraPrice(extra) * extra.qty, 0));
        return {
          key: line.key || (isReward ? `reward@@${product.id}@@${extrasKeyPart(extras)}` : lineKey(product.id, extras)),
          product,
          qty,
          extras,
          unit,
          line: round2(unit * qty),
          isReward,
          order: index
        };
      })
      .filter(Boolean);
  }

  function cartQtyForProduct(productId) {
    return state.cart.reduce((sum, line) => sum + (!line.isReward && line.productId === productId ? line.qty : 0), 0);
  }

  function cartCount() {
    return state.cart.reduce((sum, line) => sum + line.qty, 0);
  }

  function cartSubtotal() {
    return round2(getCartItems().reduce((sum, item) => sum + item.line, 0));
  }

  function placeholderImage(name) {
    const initial = String(name || "?").trim().charAt(0) || "?";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8e9d5"/><stop offset="1" stop-color="#e8c9a3"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><circle cx="400" cy="300" r="175" fill="#fffdf9" opacity=".55"/><text x="400" y="365" text-anchor="middle" font-family="Cairo, Tahoma, sans-serif" font-size="160" font-weight="700" fill="#b3401d">${escapeXml(initial)}</text></svg>`;
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  }

  function attachImageFallbacks(root) {
    $$("img[data-fallback]", root || document).forEach((img) => {
      if (img.dataset.fallbackReady === "1") return;
      img.dataset.fallbackReady = "1";
      img.addEventListener("error", () => {
        const name = img.dataset.name || img.alt || "";
        img.src = placeholderImage(name);
      });
    });
  }

  /* ============================ رسم المتجر ============================ */

  function renderStore() {
    const store = state.catalog.store;
    $$("[data-store-name]").forEach((element) => { element.textContent = store.name; });
    $$("[data-store-tagline]").forEach((element) => { element.textContent = store.tagline; });
    $$("[data-store-hours]").forEach((element) => {
      element.textContent = store.hours || "تواصل معنا لمعرفة أوقات العمل";
    });
    $$("[data-store-note]").forEach((element) => { element.textContent = store.note; });
    $$("[data-phone-display]").forEach((element) => { element.textContent = formatPhoneDisplay(store.whatsapp); });

    const message = `مرحباً ${store.name} 👋\nبدي أستفسر عن القائمة والطلبات.`;
    $$("[data-wa-link]").forEach((link) => { link.href = waLink(message); });
    $$("[data-messenger-link]").forEach((link) => { link.href = messengerLink(message); });

    document.title = `${store.name} — اطلب عبر واتساب`;
    const metaDescription = document.querySelector('meta[name="description"]');
    if (metaDescription) metaDescription.setAttribute("content", store.tagline || `${store.name} — صفحة طلبات سريعة عبر واتساب.`);
  }

  function categories() {
    const seen = new Set();
    const list = [];
    state.catalog.products.forEach((product) => {
      const category = product.category || "عام";
      if (!seen.has(category)) {
        seen.add(category);
        list.push(category);
      }
    });
    return list;
  }

  function renderCategories() {
    const container = $("#categoryChips");
    if (!container) return;
    const list = categories();
    if (state.filter !== "all" && !list.includes(state.filter)) state.filter = "all";

    container.innerHTML = [
      `<button class="chip ${state.filter === "all" ? "is-active" : ""}" type="button" role="tab" aria-selected="${state.filter === "all"}" data-cat="all">الكل</button>`,
      ...list.map((category) =>
        `<button class="chip ${state.filter === category ? "is-active" : ""}" type="button" role="tab" aria-selected="${state.filter === category}" data-cat="${escapeHtml(category)}">${escapeHtml(category)}</button>`
      )
    ].join("");
  }

  function filteredProducts() {
    let list = state.catalog.products.slice();
    if (state.filter !== "all") {
      list = list.filter((product) => product.category === state.filter);
    }
    const query = normalizeText(state.search);
    if (query) {
      list = list.filter((product) =>
        normalizeText(`${product.name} ${product.description} ${product.category}`).includes(query)
      );
    }
    return list;
  }

  function addButtonMarkup(product) {
    if (!product.available) {
      return `<button class="add-btn" type="button" disabled>غير متوفر حالياً</button>`;
    }
    if (state.freePickActive && canPickFreeReward()) {
      return `<button class="add-btn reward-btn" type="button" data-reward aria-label="اختر ${escapeHtml(product.name)} كهدية مجانية">
        🎁 اختر كهدية
      </button>`;
    }
    return `<button class="add-btn" type="button" data-add aria-label="أضف ${escapeHtml(product.name)} إلى السلة">
      <svg><use href="#i-plus"/></svg> أضف للسلة
    </button>`;
  }

  function stepperMarkup(qty) {
    return `<div class="stepper">
      <button type="button" data-act="dec" aria-label="تقليل الكمية"><svg><use href="#i-minus"/></svg></button>
      <span class="qty" aria-live="polite">${qty}</span>
      <button type="button" data-act="inc" aria-label="زيادة الكمية"><svg><use href="#i-plus"/></svg></button>
    </div>`;
  }

  function discountPercent(product) {
    const price = Math.max(0, toNumber(product && product.price, 0));
    const oldPrice = Math.max(0, toNumber(product && product.oldPrice, 0));
    if (!(oldPrice > price) || oldPrice <= 0) return 0;
    return Math.round(((oldPrice - price) / oldPrice) * 100);
  }

  function hasDiscount(product) {
    return discountPercent(product) > 0;
  }

  function priceMarkup(product, currency) {
    const current = `<span class="price-current">${formatAmount(product.price)}${currency ? `<small>${escapeHtml(currency)}</small>` : ""}</span>`;
    if (!hasDiscount(product)) {
      return `<span class="price">${current}</span>`;
    }
    const percent = discountPercent(product);
    return `<span class="price has-discount">
      ${current}
      <span class="price-old">${formatAmount(product.oldPrice)}${currency ? `<small>${escapeHtml(currency)}</small>` : ""}</span>
      <span class="price-save">-${percent}%</span>
    </span>`;
  }

  function productCardMarkup(product, index) {
    const extras = availableExtras(product);
    const qty = cartQtyForProduct(product.id);
    const currency = state.catalog.store.currency;
    const rewardSelected = state.cart.some((line) => line.isReward && line.productId === product.id);
    const image = product.image || placeholderImage(product.name);
    const foot = extras.length ? addButtonMarkup(product) : (qty > 0 ? stepperMarkup(qty) : addButtonMarkup(product));
    const extrasHint = extras.length && product.available
      ? `<p class="product-extras-hint">＋ ${extras.length === 1 ? "إضافة متاحة" : `${extras.length} إضافات متاحة`}</p>`
      : "";
    const noteText = productNote(product);
    const noteMarkup = noteText ? `<p class="product-note">${escapeHtml(noteText)}</p>` : "";
    const percent = discountPercent(product);
    const discountBadge = percent > 0 && product.available
      ? `<span class="sale-badge">خصم ${percent}%</span>`
      : "";
    const rewardBadge = rewardSelected ? `<span class="reward-badge">🎁 هديتك</span>` : "";
    return `<article class="product-card ${product.available ? "" : "is-unavailable"} ${percent > 0 ? "has-sale" : ""} ${rewardSelected ? "is-reward" : ""}" data-id="${escapeHtml(product.id)}" style="--i:${Math.min(index, 14)}">
      <div class="product-media">
        <img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" loading="lazy" data-fallback data-name="${escapeHtml(product.name)}">
        <span class="cat-badge">${escapeHtml(product.category)}</span>
        ${discountBadge}
        ${rewardBadge}
        ${product.available ? "" : '<div class="unavailable-overlay">غير متوفر حالياً</div>'}
        <button class="image-zoom-btn" type="button" data-zoom aria-label="تكبير صورة ${escapeHtml(product.name)}" title="شوف الصورة أكبر"><svg><use href="#i-eye"/></svg> تكبير</button>
      </div>
      <div class="product-body">
        <div class="product-top">
          <h3>${escapeHtml(product.name)}</h3>
          ${priceMarkup(product, currency)}
        </div>
        ${product.description ? `<p class="product-desc">${escapeHtml(product.description)}</p>` : ""}
        ${extrasHint}
        <div class="product-foot">${foot}</div>
        ${noteMarkup}
      </div>
    </article>`;
  }

  function renderProducts(options) {
    const opts = options || {};
    const grid = $("#productGrid");
    const empty = $("#menuEmpty");
    if (!grid) return;

    const list = filteredProducts();
    grid.classList.toggle("is-animating", Boolean(opts.animate));
    grid.innerHTML = list.map(productCardMarkup).join("");
    if (empty) empty.hidden = list.length > 0;
    if (opts.animate) {
      window.setTimeout(() => grid.classList.remove("is-animating"), 900);
    }
    attachImageFallbacks(grid);
  }

  function refreshProductCard(id) {
    const grid = $("#productGrid");
    if (!grid) return;
    const card = grid.querySelector(`.product-card[data-id="${CSS.escape(id)}"]`);
    if (!card) return;
    const product = productById(id);
    if (!product) return;
    const foot = card.querySelector(".product-foot");
    if (!foot) return;
    const extras = availableExtras(product);
    const qty = cartQtyForProduct(id);
    foot.innerHTML = (extras.length || state.freePickActive || state.cart.some((line) => line.isReward && line.productId === id))
      ? addButtonMarkup(product)
      : (qty > 0 ? stepperMarkup(qty) : addButtonMarkup(product));
  }

  /* ============================ السلة ============================ */

  function updateCartBadges() {
    const count = cartCount();
    const subtotal = cartSubtotal();
    const cartCountEl = $("#cartCount");
    const cartBtn = $("#cartBtn");
    const cartBar = $("#cartBar");
    const cartBarCount = $("#cartBarCount");
    const cartBarTotal = $("#cartBarTotal");
    const subtitle = $("#cartSubtitle");

    if (cartCountEl) {
      cartCountEl.textContent = count > 99 ? "99+" : String(count);
      cartCountEl.hidden = count === 0;
    }
    if (cartBtn) cartBtn.setAttribute("aria-label", count ? `فتح السلة، ${count} أصناف` : "فتح السلة");
    if (cartBarCount) cartBarCount.textContent = count > 99 ? "99+" : String(count);
    if (cartBarTotal) cartBarTotal.textContent = formatPrice(subtotal);
    if (subtitle) subtitle.textContent = count ? `${count} ${count === 1 ? "صنف" : "أصناف"}` : "0 أصناف";
    if (cartBar) {
      cartBar.hidden = count === 0;
      document.body.classList.toggle("has-cart-bar", count > 0);
    }
  }

  function renderCart() {
    const items = getCartItems();
    const list = $("#cartItems");
    const empty = $("#cartEmpty");
    const foot = $("#cartFoot");
    const subtotalEl = $("#cartSubtotal");
    const deliveryHint = $("#deliveryHint");
    if (!list || !empty || !foot) return;

    const scrollTop = list.scrollTop;
    list.innerHTML = items.map((item) => {
      const image = item.product.image || placeholderImage(item.product.name);
      const unit = item.isReward ? "مجاناً" : `${formatPrice(item.unit)} للوحدة`;
      const extras = item.extras.length
        ? `<p class="cart-extras">${item.extras.map((extra) => {
            const qty = Math.max(1, Math.floor(toNumber(extra.qty, 1)) || 1);
            const label = qty > 1 ? `${escapeHtml(extra.name)} ×${qty}` : escapeHtml(extra.name);
            const priceText = item.isReward ? "مجاناً" : formatPrice(extraPrice(extra) * qty);
            return `<span>${label} <b>${priceText}</b></span>`;
          }).join("")}</p>`
        : "";
      const itemNote = productNote(item.product);
      const noteMarkup = itemNote ? `<p class="product-note cart-product-note">${escapeHtml(itemNote)}</p>` : "";
      const qtyControl = item.isReward ? "" : `<div class="qty-control">
          <button type="button" data-cart-act="dec" aria-label="تقليل الكمية"><svg><use href="#i-minus"/></svg></button>
          <span aria-live="polite">${item.qty}</span>
          <button type="button" data-cart-act="inc" aria-label="زيادة الكمية"><svg><use href="#i-plus"/></svg></button>
        </div>`;
      return `<div class="cart-item ${item.isReward ? "is-reward" : ""}" data-key="${escapeHtml(item.key)}">
        <img class="cart-thumb" src="${escapeHtml(image)}" alt="${escapeHtml(item.product.name)}" data-fallback data-name="${escapeHtml(item.product.name)}">
        <div class="cart-info">
          <h4>${item.isReward ? "🎁 " : ""}${escapeHtml(item.product.name)}</h4>
          ${extras}
          ${noteMarkup}
          <span>${unit}</span>
        </div>
        <button class="cart-remove" type="button" data-cart-remove aria-label="حذف ${escapeHtml(item.product.name)}"><svg><use href="#i-trash"/></svg></button>
        ${qtyControl}
        <span class="cart-line-price">${item.isReward ? "مجاناً" : formatPrice(item.line)}</span>
      </div>`;
    }).join("");
    list.scrollTop = scrollTop;

    const progress = loyaltyProgress();
    const rewardBanner = $("#loyaltyBanner");
    if (rewardBanner) {
      const available = loyaltyAvailableCount();
      rewardBanner.hidden = false;
      rewardBanner.classList.toggle("is-unlocked", available > 0);
      rewardBanner.innerHTML = available > 0
        ? `<strong>🎁 عندك هدية مجانية!</strong><span>اختار أي صنف من المنيو (أو غيّر اختيارك من السلة).</span>
           <button type="button" class="btn btn-sm ${state.freePickActive ? "btn-outline" : "btn-primary"}" data-loyalty-pick>${state.freePickActive ? "إلغاء الاختيار" : "اختر هديتك"}</button>`
        : rewardLinesInCart() > 0
          ? `<strong>🎁 هديتك في السلة</strong><span>الصنف المختار مجاناً — أكمِل الطلب لتثبيته.</span>`
          : `<strong>طلباتك: ${progress.orders}</strong><span>باقي ${Math.max(0, LOYALTY_TARGET - (progress.orders % LOYALTY_TARGET))} طلب وبتقدر تختار أي صنف مجاني.</span>
           <span class="loyalty-dots">${Array.from({ length: LOYALTY_TARGET }, (_, i) => `<i class="${i < (progress.orders % LOYALTY_TARGET) ? "is-on" : ""}"></i>`).join("")}</span>`;
    }

    const hasItems = items.length > 0;
    list.hidden = !hasItems;
    empty.hidden = hasItems;
    foot.hidden = !hasItems;
    if (subtotalEl) subtotalEl.textContent = formatPrice(cartSubtotal());

    if (deliveryHint) {
      const fee = state.catalog.store.deliveryFee;
      deliveryHint.textContent = fee > 0
        ? `رسوم التوصيل ${formatPrice(fee)} تُضاف عند اختيار التوصيل.`
        : "التوصيل مجاني 🎉";
    }

    attachImageFallbacks(list);
    updateCartBadges();
  }

  /* ============================ نافذة اختيار الإضافات ============================ */

  function selectedCustomizerExtras() {
    /* من حالة الـ customizer (كمية كل إضافة)، مع قراءة احتياطية من الـ DOM إن وُجدت */
    const fromState = state.customizer && state.customizer.extras && typeof state.customizer.extras === "object"
      ? Object.keys(state.customizer.extras)
          .map((id) => ({ id, qty: clampExtraQty(state.customizer.extras[id]) }))
          .filter((extra) => extra.qty > 0)
      : [];
    if (fromState.length || (state.customizer && state.customizer.extras)) {
      return normalizeCartExtras(fromState);
    }
    return $$("[data-extra-qty]").map((el) => ({ id: el.getAttribute("data-extra-qty"), qty: clampExtraQty(el.textContent) })).filter((extra) => extra.qty > 0);
  }

  function syncCustomizerExtraRow(id) {
    const qty = clampExtraQty(state.customizer.extras ? state.customizer.extras[id] : 0);
    const qtyEl = $(`[data-extra-qty="${CSS.escape(id)}"]`);
    if (qtyEl) qtyEl.textContent = String(qty);
    const row = $(`[data-extra-row="${CSS.escape(id)}"]`);
    if (row) row.classList.toggle("is-selected", qty > 0);
    const dec = $(`[data-extra-dec="${CSS.escape(id)}"]`);
    if (dec) dec.disabled = qty <= 0;
    const inc = $(`[data-extra-inc="${CSS.escape(id)}"]`);
    if (inc) inc.disabled = qty >= 99;
    const subtotalEl = $(`[data-extra-subtotal="${CSS.escape(id)}"]`);
    if (subtotalEl) {
      const product = productById(state.customizer.productId);
      const extra = product ? (product.extras || []).find((item) => item.id === id) : null;
      subtotalEl.textContent = qty > 0 && extra ? formatPrice(extraPrice(extra) * qty) : "";
      subtotalEl.hidden = qty <= 0;
    }
  }

  function changeCustomizerExtraQty(id, delta) {
    if (!state.customizer.extras || !(id in state.customizer.extras)) return;
    state.customizer.extras[id] = Math.max(0, Math.min(99, clampExtraQty(state.customizer.extras[id]) + delta));
    syncCustomizerExtraRow(id);
    updateCustomizerTotal();
  }

  function updateCustomizerRequirement() {
    const product = productById(state.customizer.productId);
    const hint = $("#customizerExtrasHint");
    const meta = $("#customizerExtrasMeta");
    const addBtn = $("#customizerAdd");
    if (!product) return { required: 0, count: 0, met: true, remaining: 0 };
    const progress = extrasRequirementProgress(product, selectedCustomizerExtras());
    if (meta) {
      meta.textContent = progress.required > 0 ? `إجباري — اختر ${progress.required}` : "اختياري";
      meta.classList.toggle("is-required", progress.required > 0);
    }
    if (hint) {
      if (progress.required > 0) {
        hint.hidden = false;
        if (progress.met) {
          hint.textContent = `✅ تم اختيار ${progress.count} / ${progress.required} (مجموع الكمية) — جاهز للإضافة.`;
        } else if (progress.count > progress.required) {
          hint.textContent = `اخترت ${progress.count} وهذا أكثر من المطلوب (${progress.required}). قلّل الكمية حتى يصير المجموع ${progress.required}.`;
        } else {
          hint.textContent = `لازم تختار ${progress.required} إضافة بالمجموع (ممكن أكثر من قطعة من نفس النوع). اخترت ${progress.count} / ${progress.required}.`;
        }
        hint.classList.toggle("is-error", !progress.met);
        hint.classList.toggle("is-ok", progress.met);
      } else {
        const hasExtras = availableExtras(product).length > 0;
        hint.hidden = !hasExtras;
        hint.textContent = hasExtras ? "اختياري — حدّد كمية كل إضافة تريدها." : "";
        hint.classList.remove("is-error", "is-ok");
      }
    }
    if (addBtn) addBtn.disabled = !progress.met;
    return progress;
  }

  function updateCustomizerTotal() {
    const product = productById(state.customizer.productId);
    if (!product) return;
    const extras = selectedCustomizerExtras();
    const unit = Number(product.price || 0) + extras.reduce((sum, chosen) => {
      const extra = (product.extras || []).find((item) => item.id === chosen.id);
      return sum + (extra ? extraPrice(extra) * chosen.qty : 0);
    }, 0);
    const totalEl = $("#customizerTotal");
    if (totalEl) totalEl.textContent = state.customizer.reward ? "مجاناً" : formatPrice(round2(unit * state.customizer.qty));
    const qtyEl = $("#customizerQty");
    if (qtyEl) qtyEl.textContent = String(state.customizer.qty);
    updateCustomizerRequirement();
  }

  function openCustomizer(productId, options) {
    const product = productById(productId);
    if (!product) return;
    if (!product.available) {
      toast("هذا الصنف غير متوفر حالياً", "error");
      return;
    }
    const extras = availableExtras(product);
    if (!extras.length) {
      addToCart(productId, [], 1);
      return;
    }

    const initialExtras = {};
    extras.forEach((extra) => { initialExtras[extra.id] = 0; });
    state.customizer = { productId, qty: 1, reward: Boolean(options && options.reward), extras: initialExtras };

    const image = $("#customizerImage");
    if (image) {
      image.alt = product.name;
      image.dataset.name = product.name;
      image.src = product.image || placeholderImage(product.name);
    }
    const category = $("#customizerCategory");
    if (category) category.textContent = product.category;
    const title = $("#customizerTitle");
    if (title) title.textContent = product.name;
    const description = $("#customizerDesc");
    if (description) {
      description.textContent = product.description || "";
      description.hidden = !product.description;
    }
    const base = $("#customizerBase");
    if (base) base.textContent = state.customizer.reward ? "🎁 هدية مجانية — اختار الإضافات" : `${formatPrice(product.price)} للأساس`;
    const customizerNote = $("#customizerNote");
    if (customizerNote) {
      const noteText = productNote(product);
      customizerNote.textContent = noteText;
      customizerNote.hidden = !noteText;
    }
    const qtyControls = $("#customizerQtyControls");
    if (qtyControls) qtyControls.hidden = state.customizer.reward;
    const addLabel = $("#customizerAdd");
    if (addLabel) {
      const textNode = addLabel.querySelector("[data-customizer-add-label]");
      if (textNode) textNode.textContent = state.customizer.reward ? "أضف الهدية" : "أضف للسلة";
      else addLabel.lastChild.textContent = state.customizer.reward ? "أضف الهدية" : "أضف للسلة";
    }

    const list = $("#customizerExtras");
    if (list) {
      list.innerHTML = extras.map((extra) => `<div class="extra-option" data-extra-row="${escapeHtml(extra.id)}" data-customizer-extra-row="${escapeHtml(extra.id)}">
        <span class="extra-option-main">
          <span class="extra-option-name">${escapeHtml(extra.name)}</span>
          <span class="extra-option-price">+ ${formatPrice(extra.price)}<span class="extra-option-subtotal" data-extra-subtotal="${escapeHtml(extra.id)}" hidden></span></span>
        </span>
        <span class="extra-qty" role="group" aria-label="كمية إضافة ${escapeHtml(extra.name)}">
          <button type="button" data-extra-dec="${escapeHtml(extra.id)}" aria-label="تقليل كمية ${escapeHtml(extra.name)}" disabled><svg><use href="#i-minus"/></svg></button>
          <span data-extra-qty="${escapeHtml(extra.id)}" aria-live="polite">0</span>
          <button type="button" data-extra-inc="${escapeHtml(extra.id)}" aria-label="زيادة كمية ${escapeHtml(extra.name)}"><svg><use href="#i-plus"/></svg></button>
        </span>
      </div>`).join("");
    }

    updateCustomizerTotal();
    attachImageFallbacks($("#customizerModal"));
    openModal($("#customizerModal"), $("#customizerAdd"));
  }

  function changeCustomizerQty(delta) {
    state.customizer.qty = Math.max(1, Math.min(99, state.customizer.qty + delta));
    updateCustomizerTotal();
  }

  function confirmCustomizer() {
    const productId = state.customizer.productId;
    if (!productId) return;
    const product = productById(productId);
    const extras = selectedCustomizerExtras();
    const progress = extrasRequirementProgress(product, extras);
    if (!progress.met) {
      const msg = progress.count > progress.required
        ? `لازم تختار ${progress.required} بالضبط (اخترت ${progress.count}). قلّل الكمية.`
        : `لازم تختار ${progress.required} إضافة بالمجموع (اخترت ${progress.count} من ${progress.required}).`;
      toast(msg, "error");
      updateCustomizerRequirement();
      return;
    }
    if (state.customizer.reward) {
      if (addRewardToCart(productId, extras)) {
        closeModal($("#customizerModal"));
        renderProducts({ animate: false });
      }
      return;
    }
    addToCart(productId, extras, state.customizer.qty);
    closeModal($("#customizerModal"));
  }

  /* ============================ عمليات السلة ============================ */

  function productNote(product) {
    return String(product && product.note != null ? product.note : "").trim();
  }

  function showProductNote(product) {
    const note = productNote(product);
    if (!note) return;
    toast(`ملاحظة عن «${product.name}»: ${note}`, "info", 5200);
  }

  function addRewardToCart(id, extras) {
    const product = productById(id);
    if (!product || !product.available) {
      toast("اختار صنف متاح من المنيو", "error");
      return false;
    }
    if (!canPickFreeReward()) {
      toast("ما عندك هدية متاحة حالياً", "error");
      return false;
    }
    const allowed = new Set(availableExtras(product).map((extra) => extra.id));
    const chosen = filterAllowedCartExtras(extras, allowed);
    const key = `reward@@${product.id}@@${extrasKeyPart(chosen)}`;
    const existing = state.cart.find((line) => line.key === key);
    if (existing) {
      toast("هذه الهدية موجودة في السلة بالفعل — اختر صنفاً آخر أو نفس الصنف بإضافات مختلفة", "error");
      return false;
    }
    state.cart.push({ key, productId: id, qty: 1, extras: chosen, isReward: true });
    state.freePickActive = canPickFreeReward();
    saveCart();
    renderProducts({ animate: false });
    renderCart();
    toast(`🎁 هديتك: «${product.name}» مجاناً`, "success");
    showProductNote(product);
    return true;
  }

  function addToCart(id, extras, qty) {
    const product = productById(id);
    if (!product) return;
    if (!product.available) {
      toast("هذا الصنف غير متوفر حالياً", "error");
      return;
    }
    const allowed = new Set(availableExtras(product).map((extra) => extra.id));
    const chosen = filterAllowedCartExtras(extras, allowed);
    const amount = Math.max(1, Math.min(99, Math.floor(toNumber(qty, 1))));
    const key = lineKey(id, chosen);
    const existing = state.cart.find((line) => line.key === key);
    if (existing) {
      existing.qty = Math.min(existing.qty + amount, 99);
    } else {
      state.cart.push({ key, productId: id, qty: amount, extras: chosen });
    }
    saveCart();
    refreshProductCard(id);
    renderCart();

    const badge = $("#cartCount");
    if (badge) {
      badge.classList.remove("is-bumped");
      void badge.offsetWidth;
      badge.classList.add("is-bumped");
    }
    if (navigator.vibrate) {
      try { navigator.vibrate(8); } catch (error) { /* تجاهل */ }
    }
    toast(chosen.length ? `أضفنا «${product.name}» مع الإضافات` : `أضفنا «${product.name}» إلى السلة`, "success");
    showProductNote(product);
  }

  function changeLineQty(key, delta) {
    const line = state.cart.find((item) => item.key === key);
    if (!line) return;
    if (line.isReward) return;
    const next = line.qty + delta;
    if (next <= 0) {
      state.cart = state.cart.filter((item) => item.key !== key);
    } else {
      line.qty = Math.min(next, 99);
    }
    saveCart();
    refreshProductCard(line.productId);
    renderCart();
  }

  function changeProductQty(id, delta) {
    const key = lineKey(id, []);
    if (!state.cart.some((line) => line.key === key)) return;
    changeLineQty(key, delta);
  }

  function removeCartLine(key) {
    const line = state.cart.find((item) => item.key === key);
    if (!line) return;
    const product = productById(line.productId);
    const hadExtras = Array.isArray(line.extras) && line.extras.length > 0;
    state.cart = state.cart.filter((item) => item.key !== key);
    saveCart();
    refreshProductCard(line.productId);
    renderCart();
    if (product) {
      toast(hadExtras ? `أزلنا «${product.name}» مع إضافاته من السلة` : `أزلنا «${product.name}» من السلة`);
    }
  }

  function clearCart() {
    state.cart = [];
    state.freePickActive = false;
    saveCart();
    renderProducts({ animate: false });
    renderCart();
  }

  /* ============================ السلة المنبثقة ============================ */

  function setInert(element, value) {
    if (!element) return;
    if (value) {
      element.setAttribute("inert", "");
      element.setAttribute("aria-hidden", "true");
    } else {
      element.removeAttribute("inert");
      element.removeAttribute("aria-hidden");
    }
  }

  function topModal() {
    const modals = $$(".modal-layer").filter((modal) => !modal.hidden);
    return modals.length ? modals[modals.length - 1] : null;
  }

  function updateInertState() {
    const modal = topModal();
    const panel = $("#adminPanel");
    const drawer = $("#cartDrawer");
    const drawerOpen = drawer && drawer.classList.contains("is-open");
    const adminOpen = panel && !panel.hidden;
    const overlayOpen = Boolean(modal || drawerOpen || adminOpen);

    [$(".skip-link"), $(".site-header"), $("main"), $(".site-footer"), $("#cartBar")].forEach((element) => {
      setInert(element, overlayOpen);
    });
    setInert(panel, Boolean(modal) && adminOpen);
    setInert(drawer, Boolean(modal));
  }

  function focusablesIn(root) {
    if (!root) return [];
    const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return $$(selector, root).filter((element) =>
      element.getClientRects().length > 0 &&
      !element.closest("[hidden]") &&
      window.getComputedStyle(element).visibility !== "hidden"
    );
  }

  function trapFocus(event, root) {
    const list = focusablesIn(root);
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (!root.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function syncBodyLock() {
    const anyModal = $$(".modal-layer").some((modal) => !modal.hidden);
    const drawer = $("#cartDrawer");
    const panel = $("#adminPanel");
    const drawerOpen = drawer && drawer.classList.contains("is-open");
    const adminOpen = panel && !panel.hidden;
    document.body.classList.toggle("no-scroll", Boolean(anyModal || drawerOpen || adminOpen));
    updateInertState();
  }

  function openModal(modal, focusElement) {
    if (!modal) return;
    modal.__lastFocus = document.activeElement;
    modal.hidden = false;
    syncBodyLock();
    if (focusElement) {
      window.setTimeout(() => {
        try { focusElement.focus(); } catch (error) { /* تجاهل */ }
      }, 80);
    }
  }

  function closeModal(modal) {
    if (!modal) return;
    const lastFocus = modal.__lastFocus;
    modal.hidden = true;
    modal.__lastFocus = null;
    syncBodyLock();
    if (lastFocus && typeof lastFocus.focus === "function" && !lastFocus.closest("[inert]")) {
      window.setTimeout(() => {
        try { lastFocus.focus(); } catch (error) { /* تجاهل */ }
      }, 0);
    }
  }

  function openImageLightbox(product) {
    if (!product) return;
    const modal = $("#imageLightbox");
    const img = $("#lightboxImage");
    const caption = $("#lightboxCaption");
    if (!modal || !img) return;
    const name = String(product.name || "المنتج");
    delete img.dataset.placeholder;
    img.dataset.name = name;
    img.alt = name;
    img.src = product.image || placeholderImage(name);
    if (caption) caption.textContent = name;
    openModal(modal, $(".lightbox-close", modal));
  }

  function openCart() {
    const drawer = $("#cartDrawer");
    const scrim = $("#scrim");
    if (!drawer || !scrim) return;
    state.lastFocus = document.activeElement;
    renderCart();
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    scrim.hidden = false;
    syncBodyLock();
    const closeButton = drawer.querySelector("[data-close-cart]");
    if (closeButton) window.setTimeout(() => closeButton.focus(), 120);
  }

  function closeCart() {
    const drawer = $("#cartDrawer");
    const scrim = $("#scrim");
    if (!drawer || !scrim) return;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    scrim.hidden = true;
    syncBodyLock();
    if (state.lastFocus && typeof state.lastFocus.focus === "function") {
      try { state.lastFocus.focus(); } catch (error) { /* تجاهل */ }
    }
  }

  /* ============================ إتمام الطلب ============================ */

  function loadCustomer() {
    const saved = storage.get(CFG.storage.customerName, null);
    if (saved && typeof saved === "object") {
      state.customer.name = String(saved.name || "");
      state.customer.phone = String(saved.phone || "");
    } else if (typeof saved === "string") {
      state.customer.name = saved;
    }
  }

  function saveCustomer(name, phone) {
    state.customer = { name, phone };
    storage.set(CFG.storage.customerName, state.customer);
  }

  const pad2 = (number) => String(number).padStart(2, "0");

  function toDateInputValue(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function parseDateInputValue(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return null;
    const [year, month, day] = String(value).split("-").map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
  }

  function formatDateDisplay(value) {
    const date = parseDateInputValue(value);
    return date ? `${date.getFullYear()}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}` : "";
  }

  function deliveryDateBounds() {
    const min = new Date();
    min.setHours(0, 0, 0, 0);
    /* لحد نهاية السنة القادمة (مثلاً اليوم 2026 → لحد 2027/12/31) */
    const max = new Date(min.getFullYear() + 1, 11, 31);
    return { min: toDateInputValue(min), max: toDateInputValue(max) };
  }

  function setupDeliveryDate() {
    const input = $("#deliveryDate");
    if (!input) return;
    const { min, max } = deliveryDateBounds();
    input.min = min;
    input.max = max;
    if (!input.value || input.value < min || input.value > max) input.value = min;
  }

  function resetCheckoutView() {
    const view = $("#checkoutView");
    const success = $("#checkoutSuccess");
    const form = $("#checkoutForm");
    if (view) view.hidden = false;
    if (success) success.hidden = true;
    if (!form) return;
    form.reset();
    const deliveryRadio = form.querySelector('input[name="orderType"][value="delivery"]');
    if (deliveryRadio) deliveryRadio.checked = true;
    const address = $("#customerAddress");
    if (address) address.required = true;
    $("#addressField").hidden = false;
    $("#customerName").value = state.customer.name || "";
    $("#customerPhone").value = state.customer.phone || "";
    $("#customerAddress").value = "";
    $("#customerNotes").value = "";
    setupDeliveryDate();
    $("#coSubtotal").textContent = formatPrice(cartSubtotal());
    updateCheckoutTotals();
  }

  function openCheckout() {
    if (!getCartItems().length) return;
    closeCart();
    renderCheckoutSummary();
    resetCheckoutView();
    openModal($("#checkoutModal"), $("#customerName"));
  }

  function renderCheckoutSummary() {
    const summary = $("#checkoutSummary");
    if (!summary) return;
    const items = getCartItems();
    summary.innerHTML = items.map((item) => {
      const extras = item.extras.length
        ? `<span class="sum-extras">+ ${item.extras.map((extra) => {
            const qty = Math.max(1, Math.floor(toNumber(extra.qty, 1)) || 1);
            const label = qty > 1 ? `${escapeHtml(extra.name)} ×${qty}` : escapeHtml(extra.name);
            const priceText = item.isReward ? "مجاناً" : formatPrice(extraPrice(extra) * qty);
            return `${label}: ${priceText}`;
          }).join("، ")}</span>`
        : "";
      return `<div class="sum-row has-extras ${item.isReward ? "is-reward" : ""}"><span>${item.isReward ? "🎁 هدية: " : ""}${escapeHtml(item.product.name)} ${extras} <span class="sum-qty">× ${item.qty}</span></span><span>${item.isReward ? "مجاناً" : formatPrice(item.line)}</span></div>`;
    }).join("") + `<div class="sum-row"><span>عدد الأصناف</span><span>${items.reduce((sum, item) => sum + item.qty, 0)}</span></div>`;
  }

  function currentOrderType() {
    const form = $("#checkoutForm");
    const checked = form && form.querySelector('input[name="orderType"]:checked');
    return checked ? checked.value : "delivery";
  }

  function updateCheckoutTotals() {
    const subtotal = cartSubtotal();
    const type = currentOrderType();
    const fee = type === "delivery" ? round2(state.catalog.store.deliveryFee) : 0;
    const total = round2(subtotal + fee);
    const deliveryEl = $("#coDelivery");
    if (deliveryEl) deliveryEl.textContent = fee > 0 ? formatPrice(fee) : "مجاناً";
    const subtotalEl = $("#coSubtotal");
    if (subtotalEl) subtotalEl.textContent = formatPrice(subtotal);
    const totalEl = $("#coTotal");
    if (totalEl) totalEl.textContent = formatPrice(total);
    return { subtotal, fee, total, type };
  }

  function buildOrderMessage(details) {
    const store = state.catalog.store;
    const now = new Date();
    const lines = [];
    lines.push(`*طلب جديد — ${store.name}*`);
    lines.push("");
    details.items.forEach((item, index) => {
      lines.push(`${index + 1}. ${item.isReward ? "🎁 هدية ولاء: " : ""}${item.product.name} × ${item.qty} = ${item.isReward ? "مجاناً" : formatPrice(item.line)}`);
      if (item.extras.length) {
        item.extras.forEach((extra) => {
          const qty = Math.max(1, Math.floor(toNumber(extra.qty, 1)) || 1);
          const label = qty > 1 ? `${extra.name} ×${qty}` : extra.name;
          lines.push(`   + ${label}: ${item.isReward ? "مجاناً" : formatPrice(extraPrice(extra) * qty)}`);
        });
      }
    });
    lines.push("");
    lines.push(`المجموع الفرعي: ${formatPrice(details.subtotal)}`);
    if (details.type === "delivery") {
      lines.push(`رسوم التوصيل: ${details.fee > 0 ? formatPrice(details.fee) : "مجاناً"}`);
    }
    lines.push(`*الإجمالي: ${formatPrice(details.total)}*`);
    lines.push("");
    lines.push("طريقة الاستلام: توصيل للعنوان");
    if (details.deliveryDateDisplay) {
      const isToday = details.deliveryDate === toDateInputValue(now);
      lines.push(`تاريخ التوصيل المطلوب: ${details.deliveryDateDisplay}${isToday ? " (اليوم)" : ""}`);
    }
    lines.push(`الاسم: ${details.name}`);
    if (details.phone) lines.push(`رقم التواصل: ${details.phone}`);
    if (details.type === "delivery" && details.address) lines.push(`العنوان: ${details.address}`);
    if (details.notes) lines.push(`ملاحظات: ${details.notes}`);
    lines.push("");
    const pad = (number) => String(number).padStart(2, "0");
    lines.push(`وقت الطلب: ${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())} — ${pad(now.getHours())}:${pad(now.getMinutes())}`);
    return lines.join("\n");
  }

  function prepareOrder() {
    const items = getCartItems();
    if (!items.length) {
      closeModal($("#checkoutModal"));
      toast("سلتك فاضية، اختار صنف أولاً", "error");
      return null;
    }

    const nameInput = $("#customerName");
    const phoneInput = $("#customerPhone");
    const addressInput = $("#customerAddress");
    const dateInput = $("#deliveryDate");
    const notesInput = $("#customerNotes");
    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    const address = addressInput.value.trim();
    const deliveryDate = dateInput ? dateInput.value.trim() : "";
    const notes = notesInput.value.trim();
    const type = currentOrderType();
    const totals = updateCheckoutTotals();
    const bounds = deliveryDateBounds();

    if (name.length < 2) {
      nameInput.focus();
      nameInput.reportValidity();
      toast("اكتب اسمك من فضلك", "error");
      return null;
    }
    const phoneDigits = phone.replace(/[^\d]/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      phoneInput.focus();
      phoneInput.reportValidity();
      toast("اكتب رقم تواصل صحيح من فضلك (مثل 05...)", "error");
      return null;
    }
    if (type === "delivery" && address.length < 4) {
      addressInput.focus();
      addressInput.reportValidity();
      toast("اكتب عنوان التوصيل من فضلك", "error");
      return null;
    }
    if (!parseDateInputValue(deliveryDate) || deliveryDate < bounds.min || deliveryDate > bounds.max) {
      setupDeliveryDate();
      if (dateInput) {
        dateInput.focus();
        dateInput.reportValidity();
      }
      toast("اختار تاريخ توصيل من اليوم ولحد نهاية السنة الجاية", "error");
      return null;
    }

    const message = buildOrderMessage({
      items, name, phone, address, notes, deliveryDate,
      deliveryDateDisplay: formatDateDisplay(deliveryDate),
      type, subtotal: totals.subtotal, fee: totals.fee, total: totals.total
    });
    saveCustomer(name, phone);
    const totalItems = items.reduce((sum, item) => sum + (Math.max(0, Math.floor(toNumber(item.qty, 0))) || 0), 0);
    const signature = JSON.stringify({
      items: items.map((item) => [
        item.product.id, item.qty, Boolean(item.isReward),
        item.extras.map((extra) => [extra.id, extra.qty])
      ]),
      total: totals.total,
      deliveryDate,
      name,
      phoneDigits
    });
    return { message, summary: { total: totals.total, count: totalItems, deliveryDate, dedupeKey: signature } };
  }

  function fallbackCopy(text) {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch (error) {
      return false;
    }
  }

  function copyOrderText(text) {
    if (!text) return Promise.resolve(false);
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function showOrderSuccess(channel, opened) {
    const isMessenger = channel === "messenger";
    const reopenWa = $("#reopenWa");
    const reopenMsg = $("#reopenMsg");
    const copyButton = $("#copyOrder");
    const title = $("#successTitle");
    const text = $("#successText");
    if (reopenWa) reopenWa.hidden = isMessenger;
    if (reopenMsg) reopenMsg.hidden = !isMessenger;
    if (copyButton) copyButton.hidden = !isMessenger;
    if (title) title.textContent = isMessenger ? "طلبك جاهز على ماسنجر!" : "طلبك جاهز للإرسال!";
    if (text) {
      if (isMessenger) {
        text.textContent = opened
          ? "فتحنا ماسنجر برسالة الطلب. اضغط إرسال داخل المحادثة، وإذا ما ظهرت الرسالة استخدم زر نسخ تفاصيل الطلب."
          : "المتصفح منع فتح ماسنجر تلقائياً. اضغط الزر تحت، وإذا ما ظهرت الرسالة استخدم نسخ تفاصيل الطلب.";
      } else {
        text.textContent = opened
          ? "فتحنا لك واتساب برسالة الطلب. إذا الرسالة ما فتحت، اضغط الرابط تحت."
          : "المتصفح منع فتح واتساب تلقائياً. اضغط الزر تحت لإرسال طلبك.";
      }
    }
    const view = $("#checkoutView");
    const success = $("#checkoutSuccess");
    if (view) view.hidden = true;
    if (success) success.hidden = false;
    const modalCard = $("#checkoutModal .modal-card");
    if (modalCard) modalCard.scrollTop = 0;
  }

  function sendOrder(order, channel) {
    const payload = order && typeof order === "object" && typeof order.message === "string"
      ? order
      : { message: String(order || ""), summary: null };
    const message = payload.message;
    const isMessenger = channel === "messenger";
    const url = isMessenger ? messengerLink(message) : waLink(message);
    state.currentOrder = { message, channel, summary: payload.summary || null };
    if (payload.summary) {
      const sync = getReportSyncSettings();
      recordOrderLog(payload.summary, (ok) => {
        if (!sync.url || !sync.writeKey) return;
        toast(
          ok ? "تم تسجيل طلبك في التقارير ✅" : "تعذّر تسجيل الطلب بالجدول المشترك — أبلغي صاحبة المتجر",
          ok ? "success" : "error",
          3800
        );
      });
    }
    if (isMessenger) {
      copyOrderText(message).then((copied) => {
        if (copied) toast("نسخنا تفاصيل الطلب — الصقها في ماسنجر إذا ما ظهرت", "success");
      });
    }

    let opened = null;
    try {
      opened = window.open(url, "_blank");
      if (opened) opened.opener = null;
    } catch (error) {
      opened = null;
    }

    const reopen = $("#" + (isMessenger ? "reopenMsg" : "reopenWa"));
    if (reopen) reopen.href = url;
    showOrderSuccess(channel, Boolean(opened));
  }

  /* يُستدعى مرة واحدة عند تأكيد الزبون أنه أرسل الطلب فعلاً:
     الطلب نفسه سُجّل لحظة الضغط على «إرسال»، وهنا يُحتسب الولاء وتُفرَّغ السلة فقط. */
  function finalizeSentOrder() {
    const rewardCount = rewardLinesInCart();
    state.loyalty.orders += 1;
    if (rewardCount > 0) {
      state.loyalty.rewardsClaimed += rewardCount;
    }
    saveLoyalty();
    clearCart();
    if (loyaltyAvailableCount() > 0) {
      toast("🎁 وصلت 10 طلبات! افتح السلة واختار أي صنف مجاني", "success");
    }
  }

  function submitOrder(event) {
    event.preventDefault();
    const order = prepareOrder();
    if (!order) return;
    sendOrder(order, "whatsapp");
  }

  function sendOrderViaMessenger() {
    const order = prepareOrder();
    if (!order) return;
    sendOrder(order, "messenger");
  }

  /* ============================ التنبيهات ============================ */

  function toast(message, type, duration) {
    const container = $("#toasts");
    if (!container) return;
    const element = document.createElement("div");
    element.className = "toast" + (type === "success" ? " is-success" : type === "error" ? " is-error" : type === "info" ? " is-info" : "");
    element.innerHTML = `<span class="dot"></span><span>${escapeHtml(message)}</span>`;
    container.appendChild(element);
    while (container.children.length > 3) {
      container.firstElementChild.remove();
    }
    const timeout = Number.isFinite(duration) && duration > 0 ? duration : 2600;
    window.setTimeout(() => {
      element.classList.add("is-out");
      window.setTimeout(() => element.remove(), 240);
    }, timeout);
  }

  /* ============================ الأحداث ============================ */

  function bindEvents() {
    const cartBtn = $("#cartBtn");
    const cartBar = $("#cartBar");
    if (cartBtn) cartBtn.addEventListener("click", openCart);
    if (cartBar) cartBar.addEventListener("click", openCart);

    const scrim = $("#scrim");
    if (scrim) scrim.addEventListener("click", closeCart);

    $$("[data-close-cart]").forEach((button) => button.addEventListener("click", closeCart));
    $$("[data-browse]").forEach((button) => button.addEventListener("click", () => {
      closeCart();
      const menu = $("#menu");
      if (menu) menu.scrollIntoView({ behavior: "smooth", block: "start" });
    }));

    const grid = $("#productGrid");
    if (grid) {
      grid.addEventListener("click", (event) => {
        const card = event.target.closest(".product-card");
        if (!card) return;
        const id = card.dataset.id;
        if (event.target.closest("[data-zoom], .product-media")) {
          openImageLightbox(productById(id));
          return;
        }
        const actionButton = event.target.closest("[data-act]");
        if (actionButton) {
          event.stopPropagation();
          changeProductQty(id, actionButton.dataset.act === "inc" ? 1 : -1);
          return;
        }
        const rewardButton = event.target.closest("[data-reward]");
        if (rewardButton) {
          const product = productById(id);
          if (!product || !product.available) return;
          if (availableExtras(product).length) {
            openCustomizer(id, { reward: true });
          } else {
            addRewardToCart(id, []);
          }
          return;
        }
        const addButton = event.target.closest("[data-add]");
        if (addButton && addButton.disabled) return;
        openCustomizer(id);
      });
    }

    const chips = $("#categoryChips");
    if (chips) {
      chips.addEventListener("click", (event) => {
        const chip = event.target.closest(".chip");
        if (!chip) return;
        state.filter = chip.dataset.cat === "all" ? "all" : chip.dataset.cat;
        renderCategories();
        renderProducts({ animate: true });
      });
    }

    const search = $("#searchInput");
    if (search) {
      let searchTimer = null;
      search.addEventListener("input", () => {
        window.clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => {
          state.search = search.value;
          renderProducts({ animate: false });
        }, 120);
      });
    }

    const clearFilters = $("#clearFilters");
    if (clearFilters) {
      clearFilters.addEventListener("click", () => {
        state.search = "";
        state.filter = "all";
        if (search) search.value = "";
        renderCategories();
        renderProducts({ animate: true });
      });
    }

    const loyaltyBanner = $("#loyaltyBanner");
    if (loyaltyBanner) {
      loyaltyBanner.addEventListener("click", (event) => {
        if (!event.target.closest("[data-loyalty-pick]")) return;
        state.freePickActive = !state.freePickActive;
        renderProducts({ animate: false });
        renderCart();
        const menu = $("#menu");
        if (state.freePickActive && menu) {
          closeCart();
          menu.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }

    const cartItems = $("#cartItems");
    if (cartItems) {
      cartItems.addEventListener("click", (event) => {
        const item = event.target.closest(".cart-item");
        if (!item) return;
        const key = item.dataset.key;
        if (event.target.closest("[data-cart-remove]")) {
          removeCartLine(key);
          return;
        }
        const action = event.target.closest("[data-cart-act]");
        if (action) {
          changeLineQty(key, action.dataset.cartAct === "inc" ? 1 : -1);
        }
      });
    }

    const customizerExtras = $("#customizerExtras");
    if (customizerExtras) {
      customizerExtras.addEventListener("click", (event) => {
        const inc = event.target.closest("[data-extra-inc]");
        if (inc) {
          changeCustomizerExtraQty(inc.getAttribute("data-extra-inc"), 1);
          return;
        }
        const dec = event.target.closest("[data-extra-dec]");
        if (dec) {
          changeCustomizerExtraQty(dec.getAttribute("data-extra-dec"), -1);
        }
      });
      customizerExtras.addEventListener("change", updateCustomizerTotal);
    }
    const customizerQty = $("#customizerQtyControls");
    if (customizerQty) {
      customizerQty.addEventListener("click", (event) => {
        const action = event.target.closest("[data-customizer-act]");
        if (!action) return;
        changeCustomizerQty(action.dataset.customizerAct === "inc" ? 1 : -1);
      });
    }
    const customizerHero = $("#customizerModal .customizer-hero");
    if (customizerHero) {
      customizerHero.addEventListener("click", (event) => {
        if (!event.target.closest("#customizerImage")) return;
        openImageLightbox(productById(state.customizer.productId));
      });
    }
    const lightboxImg = $("#lightboxImage");
    if (lightboxImg) {
      lightboxImg.addEventListener("error", () => {
        if (lightboxImg.dataset.placeholder === "1") return;
        lightboxImg.dataset.placeholder = "1";
        lightboxImg.src = placeholderImage(lightboxImg.dataset.name || "");
      });
      lightboxImg.addEventListener("click", () => closeModal($("#imageLightbox")));
    }
    const customizerAdd = $("#customizerAdd");
    if (customizerAdd) customizerAdd.addEventListener("click", confirmCustomizer);

    const checkoutBtn = $("#checkoutBtn");
    if (checkoutBtn) checkoutBtn.addEventListener("click", openCheckout);

    const checkoutForm = $("#checkoutForm");
    if (checkoutForm) {
      checkoutForm.addEventListener("submit", submitOrder);
      checkoutForm.addEventListener("change", (event) => {
        if (event.target.name !== "orderType") return;
        const type = currentOrderType();
        const addressField = $("#addressField");
        const addressInput = $("#customerAddress");
        const isDelivery = type === "delivery";
        if (addressField) addressField.hidden = !isDelivery;
        if (addressInput) addressInput.required = isDelivery;
        updateCheckoutTotals();
      });
    }

    const confirmSent = $("#confirmSent");
    if (confirmSent) {
      confirmSent.addEventListener("click", () => {
        finalizeSentOrder();
        closeModal($("#checkoutModal"));
        toast("تم تفريغ السلة، شكراً لطلبك!", "success");
      });
    }

    const messengerOrderBtn = $("#messengerOrderBtn");
    if (messengerOrderBtn) {
      messengerOrderBtn.addEventListener("click", sendOrderViaMessenger);
    }

    const copyOrderBtn = $("#copyOrder");
    if (copyOrderBtn) {
      copyOrderBtn.addEventListener("click", () => {
        copyOrderText(state.currentOrder.message).then((copied) => {
          toast(
            copied ? "تم نسخ تفاصيل الطلب — الصقها في محادثة ماسنجر" : "تعذّر النسخ، حدّد نص الطلب وانسخه يدوياً",
            copied ? "success" : "error"
          );
        });
      });
    }

    document.addEventListener("click", (event) => {
      const closer = event.target.closest("[data-close-modal]");
      if (!closer) return;
      const modal = closer.closest(".modal-layer");
      if (modal) closeModal(modal);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Tab") {
        const modal = topModal();
        const panel = $("#adminPanel");
        const drawer = $("#cartDrawer");
        if (modal) {
          trapFocus(event, $(".modal-card", modal));
        } else if (panel && !panel.hidden) {
          trapFocus(event, panel);
        } else if (drawer && drawer.classList.contains("is-open")) {
          trapFocus(event, drawer);
        }
        return;
      }
      if (event.key !== "Escape") return;
      const openModals = $$(".modal-layer").filter((modal) => !modal.hidden);
      if (openModals.length) {
        closeModal(openModals[openModals.length - 1]);
        return;
      }
      const drawer = $("#cartDrawer");
      if (drawer && drawer.classList.contains("is-open")) closeCart();
    });
  }

  function updateYear() {
    const year = $("#year");
    if (year) year.textContent = String(new Date().getFullYear());
  }

  /* ============================ التهيئة ============================ */

  function renderAll(options) {
    const opts = options || {};
    renderStore();
    renderCategories();
    renderProducts({ animate: Boolean(opts.animate) });
    renderCart();
    updateYear();
  }

  async function applyCatalog(raw, options) {
    const opts = options || {};
    const normalized = normalizeCatalog(raw);
    if (opts.persist) {
      normalized.updatedAt = Date.now();
      const saved = await saveCatalog(normalized);
      if (!saved) {
        toast("تعذّر الحفظ: مساحة التخزين ممتلئة. جرّب صورة أصغر أو احذف صوراً قديمة.", "error");
        state.catalog = normalized;
        pruneCart();
        refreshStoreOnly();
        return { catalog: state.catalog, saved: false };
      }
    }
    state.catalog = normalized;
    pruneCart();
    saveCart();
    refreshStoreOnly();
    return { catalog: state.catalog, saved: true };
  }

  function refreshStoreOnly() {
    renderStore();
    renderCategories();
    renderProducts({ animate: false });
    renderCart();
  }

  async function init() {
    state.catalog = await loadCatalog();
    state.cart = sanitizeCart(storage.get(CFG.storage.cart, {}));
    loadLoyalty();
    loadCustomer();
    pruneCart();
    saveCart();
    renderAll({ animate: true });
    bindEvents();
    state.ready = true;
    requestPersistentStorage();
  }

  /* واجهة مشتركة مع لوحة المدير */
  window.Shop = {
    config: CFG,
    state,
    storage,
    getCatalog: () => state.catalog,
    applyCatalog,
    saveCatalog,
    removeCatalog,
    requestPersistentStorage,
    normalizeCatalog,
    normalizePhone,
    formatPhoneDisplay,
    formatPrice,
    formatAmount,
    parsePrice,
    toast,
    placeholderImage,
    openModal,
    closeModal,
    syncBodyLock,
    refreshStore: refreshStoreOnly,
    renderAll,
    fetchPublishedCatalog,
    getOrderDailyStats,
    getMergedOrderEntries,
    loadOrderLog,
    recordOrderLog,
    updateOrderLogEntry,
    deleteOrderLogEntry,
    clearOrderLog,
    isValidReportUrl,
    getReportSyncSettings,
    fetchRemoteOrderLog,
    fetchRemoteReportInfo,
    clearRemoteOrderLog,
    editRemoteOrderLog,
    deleteRemoteOrderLog
  };

  init();
})();
