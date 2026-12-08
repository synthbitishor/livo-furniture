const cms = {
  token: localStorage.getItem("livo_admin_token") || "",
  data: null,
  activeTab: "overview"
};

function fmtNPR(n) {
  return "Rs. " + Math.round(Number(n || 0)).toLocaleString("en-IN");
}

function esc(v) {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function toast(msg) {
  const el = document.getElementById("cms-toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (cms.token) headers.Authorization = `Bearer ${cms.token}`;
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(path, {
    ...options,
    headers,
    body: options.body && typeof options.body !== "string" ? JSON.stringify(options.body) : options.body
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) {
    signOut();
    throw new Error(json.error || "Session expired. Please sign in again.");
  }
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}

function signOut() {
  cms.token = "";
  localStorage.removeItem("livo_admin_token");
  document.getElementById("cms-shell").classList.add("hidden");
  document.getElementById("auth-screen").classList.remove("hidden");
}

const TAB_META = {
  overview: ["Dashboard Overview", "Live metrics, incoming orders & custom furniture requests."],
  products: ["Furniture Catalog CMS", "Add, edit, upload real photos, or adjust prices & stock."],
  orders: ["Customer Orders", "Track shopping bag orders and reply directly on WhatsApp."],
  inquiries: ["Custom Furniture Inquiries", "Review custom-size requests from your storefront."],
  categories: ["Categories Manager", "Organize storefront collections and navigation pills."],
  hero: ["Homepage Hero Banners", "Edit headline copy, CTAs, and photography live."],
  settings: ["SEO & Store Settings", "Update phone, showroom address, WhatsApp & search metadata."]
};

function switchTab(tab) {
  cms.activeTab = tab;
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".cms-panel").forEach((p) => p.classList.toggle("hidden", p.id !== `panel-${tab}`));
  const [title, sub] = TAB_META[tab] || ["CMS", ""];
  document.getElementById("tab-heading").textContent = title;
  document.getElementById("tab-subheading").textContent = sub;
}

async function loadOverview() {
  const data = await api("/api/admin/overview");
  cms.data = data;

  document.getElementById("storage-badge").textContent = `Storage: ${data.storageMode}`;
  document.getElementById("nav-prod-count").textContent = String(data.products.length);
  document.getElementById("nav-ord-count").textContent = String(data.orders.length);
  document.getElementById("nav-inq-count").textContent = String(data.inquiries.length);

  renderOverview();
  renderProductsTable();
  renderOrders();
  renderInquiries();
  renderCategories();
  renderHeroEditor();
  fillSettingsForm();
}

function renderOverview() {
  const s = cms.data.stats;
  document.getElementById("kpi-grid").innerHTML = `
    <div class="kpi-card"><span>Total Furniture Pieces</span><strong>${s.totalProducts}</strong><small>${s.inStockProducts} in stock</small></div>
    <div class="kpi-card"><span>Customer Orders</span><strong>${s.totalOrders}</strong><small>${s.pendingOrders} awaiting action</small></div>
    <div class="kpi-card"><span>Custom Size Inquiries</span><strong>${s.totalInquiries}</strong><small>${s.pendingInquiries} new quotes</small></div>
    <div class="kpi-card"><span>Catalog Inventory Value</span><strong>${fmtNPR(s.inventoryValue)}</strong><small>${s.totalCategories} active categories</small></div>
  `;

  document.getElementById("overview-orders").innerHTML = cms.data.orders.length
    ? cms.data.orders
        .slice(0, 4)
        .map(
          (o) => `
          <div class="record-box" style="margin-bottom:0.65rem">
            <div class="record-top">
              <strong>${esc(o.orderNumber)} · ${esc(o.customerName)}</strong>
              <span class="tag gold">${esc(o.status)}</span>
            </div>
            <div class="record-meta">${esc(o.phone)} · ${esc(o.city)} · <strong>${fmtNPR(o.total)}</strong></div>
          </div>`
        )
        .join("")
    : `<p class="record-meta">No orders yet.</p>`;

  document.getElementById("overview-inquiries").innerHTML = cms.data.inquiries.length
    ? cms.data.inquiries
        .slice(0, 4)
        .map(
          (i) => `
          <div class="record-box" style="margin-bottom:0.65rem">
            <div class="record-top">
              <strong>${esc(i.name)} · ${esc(i.furnitureType)}</strong>
              <span class="tag green">${esc(i.status)}</span>
            </div>
            <div class="record-meta">${esc(i.phone)} · ${esc(i.roomType)} (${esc(i.dimensions)})</div>
          </div>`
        )
        .join("")
    : `<p class="record-meta">No custom inquiries yet.</p>`;
}

function renderProductsTable() {
  const q = (document.getElementById("cms-product-search").value || "").toLowerCase().trim();
  const list = cms.data.products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.room.toLowerCase().includes(q)
  );

  const tbody = document.getElementById("cms-products-tbody");
  tbody.innerHTML = list
    .map(
      (p) => `
      <tr>
        <td>
          <div class="prod-cell">
            <img src="${esc(p.image)}" alt="" />
            <div><strong>${esc(p.name)}</strong><small>${esc(p.sku)}</small></div>
          </div>
        </td>
        <td><div>${esc(p.category)}</div><small style="color:var(--muted)">${esc(p.room)}</small></td>
        <td><strong>${fmtNPR(p.price)}</strong>${p.originalPrice > p.price ? `<div style="font-size:0.74rem;color:var(--muted);text-decoration:line-through">${fmtNPR(p.originalPrice)}</div>` : ""}</td>
        <td><span class="tag ${p.inStock ? "green" : ""}">${p.inStock ? `${p.stockCount} in stock` : "Made to order"}</span></td>
        <td>
          ${p.featured ? `<span class="tag gold">Featured</span>` : ""}
          ${p.trending ? `<span class="tag">Trending</span>` : ""}
        </td>
        <td>
          <div style="display:flex;gap:0.4rem">
            <button class="cms-btn cms-btn-outline cms-btn-sm" data-edit-prod="${esc(p.id)}">Edit</button>
            <button class="cms-btn cms-btn-danger cms-btn-sm" data-del-prod="${esc(p.id)}">Delete</button>
          </div>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("[data-edit-prod]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const p = cms.data.products.find((item) => item.id === btn.dataset.editProd);
      if (p) openProductModal(p);
    })
  );

  tbody.querySelectorAll("[data-del-prod]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this furniture item from the catalog?")) return;
      await api(`/api/admin/products/${btn.dataset.delProd}`, { method: "DELETE" });
      toast("Product deleted");
      await loadOverview();
    })
  );
}

function renderOrders() {
  const wrap = document.getElementById("cms-orders-list");
  if (!cms.data.orders.length) {
    wrap.innerHTML = `<p class="record-meta">No customer orders yet.</p>`;
    return;
  }

  wrap.innerHTML = cms.data.orders
    .map(
      (o) => `
      <div class="record-box">
        <div class="record-top">
          <div>
            <strong>${esc(o.orderNumber)} — ${esc(o.customerName)}</strong>
            <div class="record-meta">${esc(o.phone)} · ${esc(o.city)} · ${esc(o.deliveryZone)} · ${esc(o.paymentMethod)}</div>
          </div>
          <strong style="color:var(--gold-dark);font-size:1.05rem">${fmtNPR(o.total)}</strong>
        </div>
        <div style="font-size:0.84rem;margin:0.45rem 0">
          ${(o.items || []).map((i) => `• ${esc(i.name)} (${esc(i.sku)}) × ${i.quantity} ${i.finish ? `[${esc(i.finish)}]` : ""}`).join("<br/>")}
        </div>
        <div class="record-actions">
          <select data-order-status="${esc(o.id)}" class="cms-search" style="min-width:150px;flex:0">
            ${["new", "confirmed", "in_production", "delivered", "cancelled"]
              .map((st) => `<option value="${st}" ${o.status === st ? "selected" : ""}>Status: ${st}</option>`)
              .join("")}
          </select>
          <a class="cms-btn cms-btn-outline cms-btn-sm" target="_blank" rel="noopener" href="https://wa.me/${esc(o.phone.replace(/[^\d]/g, ""))}?text=${encodeURIComponent(`Hello ${o.customerName}, thank you for your Livo Furniture order ${o.orderNumber}!`)}">Reply on WhatsApp</a>
          <button class="cms-btn cms-btn-danger cms-btn-sm" data-del-order="${esc(o.id)}">Remove</button>
        </div>
      </div>`
    )
    .join("");

  wrap.querySelectorAll("[data-order-status]").forEach((sel) =>
    sel.addEventListener("change", async () => {
      await api(`/api/admin/orders/${sel.dataset.orderStatus}`, {
        method: "PATCH",
        body: { status: sel.value }
      });
      toast("Order status updated");
      await loadOverview();
    })
  );

  wrap.querySelectorAll("[data-del-order]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      await api(`/api/admin/orders/${btn.dataset.delOrder}`, { method: "DELETE" });
      toast("Order removed");
      await loadOverview();
    })
  );
}

function renderInquiries() {
  const wrap = document.getElementById("cms-inquiries-list");
  if (!cms.data.inquiries.length) {
    wrap.innerHTML = `<p class="record-meta">No custom inquiries yet.</p>`;
    return;
  }

  wrap.innerHTML = cms.data.inquiries
    .map(
      (i) => `
      <div class="record-box">
        <div class="record-top">
          <div>
            <strong>${esc(i.name)} — ${esc(i.furnitureType)}</strong>
            <div class="record-meta">${esc(i.phone)} · ${esc(i.city)} · Room: ${esc(i.roomType)} · Size: ${esc(i.dimensions)}</div>
          </div>
          <span class="tag gold">${esc(i.status)}</span>
        </div>
        ${i.notes ? `<p style="margin:0.4rem 0;font-size:0.86rem">${esc(i.notes)}</p>` : ""}
        <div class="record-actions">
          <select data-inq-status="${esc(i.id)}" class="cms-search" style="min-width:150px;flex:0">
            ${["new", "contacted", "quoted", "completed"]
              .map((st) => `<option value="${st}" ${i.status === st ? "selected" : ""}>Status: ${st}</option>`)
              .join("")}
          </select>
          <a class="cms-btn cms-btn-outline cms-btn-sm" target="_blank" rel="noopener" href="https://wa.me/${esc(i.phone.replace(/[^\d]/g, ""))}?text=${encodeURIComponent(`Hello ${i.name}, regarding your custom ${i.furnitureType} request with Livo Furniture:`)}">WhatsApp Customer</a>
          <button class="cms-btn cms-btn-danger cms-btn-sm" data-del-inq="${esc(i.id)}">Delete</button>
        </div>
      </div>`
    )
    .join("");

  wrap.querySelectorAll("[data-inq-status]").forEach((sel) =>
    sel.addEventListener("change", async () => {
      await api(`/api/admin/inquiries/${sel.dataset.inqStatus}`, {
        method: "PATCH",
        body: { status: sel.value }
      });
      toast("Inquiry status updated");
      await loadOverview();
    })
  );

  wrap.querySelectorAll("[data-del-inq]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      await api(`/api/admin/inquiries/${btn.dataset.delInq}`, { method: "DELETE" });
      toast("Inquiry deleted");
      await loadOverview();
    })
  );
}

function renderCategories() {
  const wrap = document.getElementById("cms-categories-list");
  wrap.innerHTML = cms.data.categories
    .map(
      (c) => `
      <div class="record-box">
        <div class="record-top">
          <div style="display:flex;align-items:center;gap:0.75rem">
            <img src="${esc(c.image)}" alt="" style="width:52px;height:40px;object-fit:cover;border-radius:8px" />
            <div>
              <strong>${esc(c.name)}</strong>
              <div class="record-meta">/${esc(c.slug)} · ${c.count || 0} products</div>
            </div>
          </div>
          <button class="cms-btn cms-btn-danger cms-btn-sm" data-del-cat="${esc(c.id)}">Remove</button>
        </div>
      </div>`
    )
    .join("");

  wrap.querySelectorAll("[data-del-cat]").forEach((b) =>
    b.addEventListener("click", async () => {
      await api(`/api/admin/categories/${b.dataset.delCat}`, { method: "DELETE" });
      toast("Category removed");
      await loadOverview();
    })
  );
}

function renderHeroEditor() {
  const wrap = document.getElementById("cms-hero-editor");
  wrap.innerHTML = cms.data.heroSlides
    .map(
      (s, i) => `
      <div class="record-box hero-slide-row" data-idx="${i}">
        <div class="record-top"><strong>Slide ${i + 1}</strong><span class="tag">${esc(s.id)}</span></div>
        <div class="form-2">
          <label class="cms-field"><span>Badge</span><input data-h="badge" value="${esc(s.badge)}" /></label>
          <label class="cms-field"><span>Image Path / URL</span><input data-h="image" value="${esc(s.image)}" /></label>
        </div>
        <label class="cms-field"><span>Hero Headline</span><input data-h="title" value="${esc(s.title)}" /></label>
        <label class="cms-field"><span>Subtitle</span><textarea data-h="subtitle" rows="2">${esc(s.subtitle)}</textarea></label>
        <div class="form-2">
          <label class="cms-field"><span>Primary Button Text</span><input data-h="ctaText" value="${esc(s.ctaText)}" /></label>
          <label class="cms-field"><span>Secondary Button Text</span><input data-h="secondaryCtaText" value="${esc(s.secondaryCtaText)}" /></label>
        </div>
      </div>`
    )
    .join("");
}

function fillSettingsForm() {
  const form = document.getElementById("settings-form");
  const s = cms.data.settings || {};
  Object.keys(s).forEach((key) => {
    if (form.elements[key]) form.elements[key].value = s[key] ?? "";
  });
}

function openProductModal(product = null) {
  const form = document.getElementById("product-form");
  form.reset();

  const catSel = document.getElementById("prod-category-select");
  catSel.innerHTML = cms.data.categories
    .map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`)
    .join("");

  document.getElementById("prod-modal-title").textContent = product
    ? `Edit: ${product.name}`
    : "Add New Furniture Piece";

  if (product) {
    form.elements.id.value = product.id;
    form.elements.name.value = product.name;
    form.elements.sku.value = product.sku;
    form.elements.category.value = product.category;
    form.elements.room.value = product.room;
    form.elements.badge.value = product.badge || "";
    form.elements.price.value = product.price;
    form.elements.originalPrice.value = product.originalPrice || product.price;
    form.elements.stockCount.value = product.stockCount ?? 5;
    form.elements.image.value = product.image;
    form.elements.shortDescription.value = product.shortDescription || "";
    form.elements.description.value = product.description || "";
    form.elements.dimensions.value = product.dimensions || "";
    form.elements.materials.value = (product.materials || []).join(", ");
    form.elements.warranty.value = product.warranty || "";
    form.elements.leadTime.value = product.leadTime || "";
    form.elements.inStock.checked = Boolean(product.inStock);
    form.elements.featured.checked = Boolean(product.featured);
    form.elements.trending.checked = Boolean(product.trending);
    document.getElementById("prod-image-preview").src = product.image;
  } else {
    form.elements.id.value = "";
    const fallbackImg = cms.data.products?.[0]?.image || "/images/livo-logo.webp";
    form.elements.image.value = fallbackImg;
    form.elements.badge.value = "10% OFF";
    document.getElementById("prod-image-preview").src = fallbackImg;
  }

  document.getElementById("prod-modal-backdrop").classList.remove("hidden");
  document.getElementById("prod-modal").classList.remove("hidden");
}

function closeProductModal() {
  document.getElementById("prod-modal-backdrop").classList.add("hidden");
  document.getElementById("prod-modal").classList.add("hidden");
}

function wireEvents() {
  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("login-error");
    errEl.classList.add("hidden");
    const vals = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vals)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Login failed");
      cms.token = json.token;
      localStorage.setItem("livo_admin_token", cms.token);
      await enterCms();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  document.getElementById("logout-btn").addEventListener("click", signOut);

  document.querySelectorAll(".nav-item").forEach((btn) =>
    btn.addEventListener("click", () => switchTab(btn.dataset.tab))
  );
  document.querySelectorAll("[data-jump]").forEach((btn) =>
    btn.addEventListener("click", () => switchTab(btn.dataset.jump))
  );

  document.getElementById("cms-product-search").addEventListener("input", renderProductsTable);
  document.getElementById("quick-add-product").addEventListener("click", () => openProductModal());
  document.getElementById("add-product-btn").addEventListener("click", () => openProductModal());
  document.getElementById("close-prod-modal").addEventListener("click", closeProductModal);
  document.getElementById("cancel-prod-modal").addEventListener("click", closeProductModal);
  document.getElementById("prod-modal-backdrop").addEventListener("click", closeProductModal);

  document.getElementById("prod-mrp-input")?.addEventListener("input", (e) => {
    const mrp = Number(e.target.value || 0);
    if (mrp > 0) {
      document.getElementById("prod-price-input").value = String(Math.round(mrp * 0.9));
    }
  });

  document.getElementById("prod-image-url").addEventListener("input", (e) => {
    if (e.target.value.trim()) document.getElementById("prod-image-preview").src = e.target.value.trim();
  });

  document.getElementById("prod-image-file").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const status = document.getElementById("upload-status");
    status.textContent = "Uploading image to backend...";
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api("/api/admin/upload", {
          method: "POST",
          body: { dataUrl: reader.result, filename: file.name }
        });
        document.getElementById("prod-image-url").value = res.url;
        document.getElementById("prod-image-preview").src = res.url;
        status.textContent = "Image uploaded successfully!";
      } catch (err) {
        status.textContent = `Upload failed: ${err.message}`;
      }
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("product-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = {
      name: f.elements.name.value,
      sku: f.elements.sku.value,
      category: f.elements.category.value,
      room: f.elements.room.value,
      badge: f.elements.badge.value,
      price: Number(f.elements.price.value),
      originalPrice: Number(f.elements.originalPrice.value || f.elements.price.value),
      stockCount: Number(f.elements.stockCount.value || 0),
      image: f.elements.image.value,
      shortDescription: f.elements.shortDescription.value,
      description: f.elements.description.value,
      dimensions: f.elements.dimensions.value,
      materials: f.elements.materials.value,
      warranty: f.elements.warranty.value,
      leadTime: f.elements.leadTime.value,
      inStock: f.elements.inStock.checked,
      featured: f.elements.featured.checked,
      trending: f.elements.trending.checked
    };

    const id = f.elements.id.value;
    if (id) {
      await api(`/api/admin/products/${id}`, { method: "PUT", body: payload });
      toast("Product updated live!");
    } else {
      await api("/api/admin/products", { method: "POST", body: payload });
      toast("New furniture piece added!");
    }
    closeProductModal();
    await loadOverview();
  });

  document.getElementById("add-category-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const vals = Object.fromEntries(new FormData(e.target).entries());
    await api("/api/admin/categories", { method: "POST", body: vals });
    e.target.reset();
    toast("Category created!");
    await loadOverview();
  });

  document.getElementById("save-hero-btn").addEventListener("click", async () => {
    const slides = [...document.querySelectorAll(".hero-slide-row")].map((row, idx) => {
      const orig = cms.data.heroSlides[idx] || {};
      const getVal = (k) => row.querySelector(`[data-h="${k}"]`)?.value ?? orig[k];
      return {
        ...orig,
        badge: getVal("badge"),
        image: getVal("image"),
        title: getVal("title"),
        subtitle: getVal("subtitle"),
        ctaText: getVal("ctaText"),
        secondaryCtaText: getVal("secondaryCtaText")
      };
    });
    await api("/api/admin/hero", { method: "PUT", body: { heroSlides: slides } });
    toast("Hero slides updated live!");
    await loadOverview();
  });

  document.getElementById("settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const vals = Object.fromEntries(new FormData(e.target).entries());
    await api("/api/admin/settings", { method: "PUT", body: vals });
    toast("SEO & Storefront settings saved!");
    await loadOverview();
  });
}

async function enterCms() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("cms-shell").classList.remove("hidden");
  await loadOverview();
}

async function boot() {
  wireEvents();
  if (cms.token) {
    try {
      await api("/api/auth/me");
      await enterCms();
    } catch {
      signOut();
    }
  }
}

boot();
