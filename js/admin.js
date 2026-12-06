/* ============================================================
   لوحة المدير — إدارة المنتجات والإعدادات والنشر
   ============================================================ */
(function () {
  "use strict";

  const CFG = window.APP_CONFIG;
  const Shop = window.Shop;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const state = {
    tab: "products",
    editingId: null,
    editingImage: "",
    editingExtras: []
  };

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

  async function compressImage(file) {
    if (!file.type || !file.type.startsWith("image/")) {
      throw new Error("الملف المختار ليس صورة.");
    }
    if (file.size > 15 * 1024 * 1024) {
      throw new Error("حجم الصورة كبير جداً، اختار صورة أصغر من 15 ميجابايت.");
    }
    const dataUrl = await readFileAsDataURL(file);
    const image = await loadImage(dataUrl);
    const maxDimension = 1000;
    const ratio = Math.min(1, maxDimension / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((image.naturalWidth || image.width) * ratio));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || image.height) * ratio));
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    let quality = 0.82;
    let output = canvas.toDataURL("image/jpeg", quality);
    while (output.length > 680000 && quality > 0.45) {
      quality -= 0.08;
      output = canvas.toDataURL("image/jpeg", quality);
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
    if (tab === "settings") fillSettings();
    if (tab === "backup") renderBackupMeta();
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
      return `<div class="admin-product ${product.available ? "" : "is-hidden"}" data-id="${escapeHtml(product.id)}">
        <img class="admin-thumb" src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" data-fallback data-name="${escapeHtml(product.name)}">
        <div class="admin-info">
          <strong>${escapeHtml(product.name)}</strong>
          <span>${escapeHtml(product.category)}${escapeHtml(description)}${product.extras && product.extras.length ? ` · ${product.extras.length} إضافة` : ""}</span>
        </div>
        <span class="admin-price">${Shop.formatPrice(product.price)}</span>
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
    element.textContent = ok ? "محفوظ على هذا الجهاز" : "تعذّر الحفظ — المساحة ممتلئة";
    element.classList.toggle("is-error", !ok);
  }

  function persistCatalog(successMessage) {
    const result = Shop.applyCatalog(Shop.getCatalog(), { persist: true });
    setSaveState(result.saved);
    renderAdminProducts();
    fillSettings();
    renderBackupMeta();
    if (result.saved && successMessage) Shop.toast(successMessage, "success");
    return result.saved;
  }

  function moveProduct(id, direction) {
    const catalog = Shop.getCatalog();
    const index = catalog.products.findIndex((product) => product.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= catalog.products.length) return;
    const temp = catalog.products[index];
    catalog.products[index] = catalog.products[target];
    catalog.products[target] = temp;
    persistCatalog();
  }

  function deleteProduct(id) {
    const catalog = Shop.getCatalog();
    const product = catalog.products.find((item) => item.id === id);
    if (!product) return;
    if (!window.confirm(`حذف «${product.name}» نهائياً من القائمة؟`)) return;
    catalog.products = catalog.products.filter((item) => item.id !== id);
    if (persistCatalog()) Shop.toast("تم حذف المنتج", "success");
  }

  function toggleAvailability(id, available) {
    const catalog = Shop.getCatalog();
    const product = catalog.products.find((item) => item.id === id);
    if (!product) return;
    product.available = available;
    if (persistCatalog()) {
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
    const defaultCategory = state.editingId ? "" : (Shop.state.filter !== "all" ? Shop.state.filter : "");
    $("#prodCategory").value = product ? product.category : defaultCategory;
    $("#prodDesc").value = product ? product.description : "";
    const imageUrl = product && product.image && !product.image.startsWith("data:") ? product.image : "";
    $("#prodImageUrl").value = imageUrl;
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

  function saveProduct(event) {
    event.preventDefault();
    const name = $("#prodName").value.trim();
    const priceValue = Shop.parsePrice($("#prodPrice").value);
    if (!name) {
      $("#prodName").focus();
      return;
    }
    if (!Number.isFinite(priceValue) || priceValue < 0) {
      Shop.toast("اكتب سعراً صحيحاً للمنتج", "error");
      $("#prodPrice").focus();
      return;
    }

    const extras = collectExtras();
    if (!extras) return;

    const catalog = Shop.getCatalog();
    const product = {
      id: state.editingId || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      description: $("#prodDesc").value.trim(),
      price: Math.max(0, priceValue),
      category: $("#prodCategory").value.trim() || "عام",
      image: state.editingImage || "",
      available: $("#prodAvailable").checked,
      extras
    };

    if (state.editingId) {
      const index = catalog.products.findIndex((item) => item.id === state.editingId);
      if (index >= 0) catalog.products[index] = product;
      else catalog.products.push(product);
    } else {
      catalog.products.push(product);
    }

    const saved = persistCatalog(state.editingId ? "تم حفظ تعديلات المنتج" : "تمت إضافة المنتج");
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

  function saveSettings(event) {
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

    const result = Shop.applyCatalog(catalog, { persist: true });
    setSaveState(result.saved);
    renderAdminProducts();
    fillSettings();
    renderBackupMeta();
    if (result.saved) Shop.toast("تم حفظ إعدادات المتجر", "success");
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
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const candidate = parsed && parsed.catalog && Array.isArray(parsed.catalog.products) ? parsed.catalog : parsed;
        if (!candidate || !Array.isArray(candidate.products)) {
          throw new Error("الملف لا يحتوي على قائمة منتجات صالحة.");
        }
        if (!window.confirm("سيتم استبدال المنتجات والإعدادات الحالية على هذا الجهاز بمحتوى الملف. متابعة؟")) {
          return;
        }
        const result = Shop.applyCatalog(candidate, { persist: true });
        setSaveState(result.saved);
        renderAdminProducts();
        fillSettings();
        renderBackupMeta();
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

  function restorePublished() {
    if (!window.confirm("سيتم حذف التعديلات المحلية على هذا الجهاز وإعادة تحميل النسخة المنشورة من products.json. متابعة؟")) return;
    Shop.storage.remove(CFG.storage.catalog);
    window.location.reload();
  }

  function resetAll() {
    if (!window.confirm("سيتم حذف كل التعديلات المحلية والسلة وكلمة المرور المخصصة من هذا الجهاز. هل أنت متأكد؟")) return;
    ["catalog", "cart", "password", "customerName"].forEach((key) => {
      Shop.storage.remove(CFG.storage[key]);
    });
    setSession(false);
    window.location.reload();
  }

  /* ============================ الأحداث ============================ */

  function bindEvents() {
    $$("[data-admin-open]").forEach((button) => button.addEventListener("click", open));
    $$("[data-admin-close]").forEach((button) => button.addEventListener("click", closePanel));
    $$("[data-admin-logout]").forEach((button) => button.addEventListener("click", logout));

    $$("[data-admin-tab]").forEach((button) => {
      button.addEventListener("click", () => switchTab(button.dataset.adminTab));
    });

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
        const box = $("#imagePreview");
        if (box) box.innerHTML = "<span>جارٍ معالجة الصورة...</span>";
        try {
          const compressed = await compressImage(file);
          state.editingImage = compressed;
          $("#prodImageUrl").value = "";
          setPreview(compressed);
          Shop.toast("تم تجهيز الصورة وضغطها", "success");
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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.Admin = { open, closePanel, logout, sha256 };
})();
