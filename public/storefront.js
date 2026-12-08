const PAGE_SIZE = 24;

const state = {
  settings: null,
  heroSlides: [],
  heroIndex: 0,
  categories: [],
  products: [],
  faqs: [],
  activeCategory: "all",
  activeRoom: "all",
  searchQuery: "",
  sortBy: "featured",
  visibleCount: PAGE_SIZE,
  wishlist: JSON.parse(localStorage.getItem("livo_wishlist") || "[]"),
  cart: JSON.parse(localStorage.getItem("livo_cart") || "[]")
};

let heroAutoTimer = null;
let heroPaused = false;
let hero3dRaf = null;
let heroDragging = false;
let heroRotY = -10;
let heroRotX = 5;
let heroSpinPhase = 0;

let modalOrbitRaf = null;

function formatNPR(amount) {
  const num = Math.round(Number(amount || 0));
  return "Rs. " + num.toLocaleString("en-IN");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2500);
}

function getWhatsappLink(message) {
  const num = (state.settings?.whatsapp || "9779855079612").replace(/[^\d]/g, "");
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

function saveStorage() {
  localStorage.setItem("livo_wishlist", JSON.stringify(state.wishlist));
  localStorage.setItem("livo_cart", JSON.stringify(state.cart));
}

function applySettings() {
  const s = state.settings;
  if (!s) return;

  const setText = (id, v) => {
    const el = document.getElementById(id);
    if (el && v) el.textContent = v;
  };
  setText("announcement-text", s.announcement);
  setText("top-phone", s.phone);
  setText("top-hours", s.hours);
  setText("showroom-address", s.address);
  setText("showroom-hours", s.hours);
  setText("showroom-phone", s.phone);
  setText("showroom-email", s.email);
  setText("year-now", String(new Date().getFullYear()));

  const telHref = `tel:${String(s.phone || "").replace(/\s+/g, "")}`;
  ["top-phone", "showroom-phone"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = telHref;
  });
  const emailEl = document.getElementById("showroom-email");
  if (emailEl) emailEl.href = `mailto:${s.email}`;

  const waHref = getWhatsappLink("Hello Livo Furniture! I saw your 10% OFF online catalogue and would like to inquire.");
  ["header-wa-btn", "showroom-wa-btn", "mobile-wa-bar"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = waHref;
  });
}

/* =========================================================
   HOME PAGE 3D SHOWCASE SLIDER
   ========================================================= */
function applyHero3DTransform() {
  const obj = document.getElementById("hero-3d-object");
  const shadow = document.getElementById("hero-3d-shadow");
  const sheen = document.getElementById("hero-3d-sheen");
  if (!obj) return;
  obj.style.transform = `rotateX(${heroRotX.toFixed(2)}deg) rotateY(${heroRotY.toFixed(2)}deg)`;
  if (shadow) shadow.style.transform = `translateX(${(-heroRotY * 1.1).toFixed(1)}px)`;
  if (sheen) {
    const angle = 115 + heroRotY * 2.2;
    sheen.style.background = `linear-gradient(${angle.toFixed(0)}deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 46%, rgba(15,29,47,0.14) 100%)`;
  }
}

function startHero3DLoop() {
  if (hero3dRaf) cancelAnimationFrame(hero3dRaf);
  const loop = () => {
    if (!heroDragging) {
      heroSpinPhase += 0.014;
      heroRotY = Math.sin(heroSpinPhase) * 14;
      heroRotX = 4 + Math.cos(heroSpinPhase * 0.7) * 4;
      applyHero3DTransform();
    }
    hero3dRaf = requestAnimationFrame(loop);
  };
  hero3dRaf = requestAnimationFrame(loop);
}

function renderHeroSlider() {
  if (!state.heroSlides.length) return;
  const idx = ((state.heroIndex % state.heroSlides.length) + state.heroSlides.length) % state.heroSlides.length;
  state.heroIndex = idx;
  const slide = state.heroSlides[idx];

  document.getElementById("hero-badge").textContent = slide.badge || "FLAT 10% OFF";
  document.getElementById("hero-title").textContent = slide.title;
  document.getElementById("hero-sku").textContent = slide.sku || "LIVO";
  document.getElementById("hero-price-now").textContent = slide.price ? formatNPR(slide.price) : "10% OFF Offer";
  const mrpEl = document.getElementById("hero-price-mrp");
  if (slide.originalPrice && slide.originalPrice > slide.price) {
    mrpEl.textContent = formatNPR(slide.originalPrice);
    mrpEl.classList.remove("hidden");
  } else {
    mrpEl.classList.add("hidden");
  }

  const img = document.getElementById("hero-3d-img");
  img.src = slide.image;
  img.alt = slide.alt || slide.title;

  document.getElementById("hero-3d-cta").textContent = slide.ctaText || "Inspect in 3D";
  document.getElementById("hero-cat-cta").textContent = slide.secondaryCtaText || "Shop Category";
  document.getElementById("hero-counter").textContent = `${String(idx + 1).padStart(2, "0")} / ${String(state.heroSlides.length).padStart(2, "0")}`;

  // Dots
  const dotsWrap = document.getElementById("hero-dots");
  dotsWrap.innerHTML = state.heroSlides
    .map((_, i) => `<button type="button" class="hero-dot ${i === idx ? "active" : ""}" data-slide-idx="${i}" aria-label="Slide ${i + 1}"></button>`)
    .join("");
  dotsWrap.querySelectorAll("[data-slide-idx]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.heroIndex = Number(btn.dataset.slideIdx);
      renderHeroSlider();
      restartHeroAutoPlay();
    })
  );

  // Visual Thumbnail Rail
  const thumbsWrap = document.getElementById("hero-thumbs");
  thumbsWrap.innerHTML = state.heroSlides
    .map(
      (s, i) => `
      <button type="button" class="hero-thumb-btn ${i === idx ? "active" : ""}" data-thumb-idx="${i}" aria-label="Show ${escapeHtml(s.categoryLabel || s.title)}">
        <img src="${escapeHtml(s.image)}" alt="${escapeHtml(s.categoryLabel || s.title)}" loading="lazy" />
        <span>${escapeHtml(s.categoryLabel || s.sku)}</span>
      </button>`
    )
    .join("");
  thumbsWrap.querySelectorAll("[data-thumb-idx]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.heroIndex = Number(btn.dataset.thumbIdx);
      renderHeroSlider();
      restartHeroAutoPlay();
    })
  );
}

function restartHeroAutoPlay() {
  clearInterval(heroAutoTimer);
  if (state.heroSlides.length > 1) {
    heroAutoTimer = setInterval(() => {
      const modalOpen = !document.getElementById("product-modal")?.classList.contains("hidden");
      if (!heroDragging && !heroPaused && !modalOpen) {
        state.heroIndex = (state.heroIndex + 1) % state.heroSlides.length;
        renderHeroSlider();
      }
    }, 5500);
  }
}

function wireHero3DInteractions() {
  const sliderSection = document.getElementById("hero-slider");
  sliderSection.addEventListener("mouseenter", () => { heroPaused = true; });
  sliderSection.addEventListener("mouseleave", () => { heroPaused = false; });

  const stage = document.getElementById("hero-3d-stage");
  let startX = 0;
  let startY = 0;
  let moved = 0;

  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#hero-stage-expand")) return;
    heroDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    moved = 0;
  });

  stage.addEventListener("pointermove", (e) => {
    if (!heroDragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    moved += Math.abs(dx) + Math.abs(dy);
    startX = e.clientX;
    startY = e.clientY;
    heroRotY = Math.max(-28, Math.min(28, heroRotY + dx * 0.3));
    heroRotX = Math.max(-16, Math.min(16, heroRotX - dy * 0.2));
    applyHero3DTransform();
  });

  const finishDrag = (e) => {
    if (!heroDragging) return;
    heroDragging = false;
    // On touch swipe > 45px horizontally, switch slides!
    if (e.pointerType === "touch" && moved > 45) {
      if (heroRotY < -10) state.heroIndex = (state.heroIndex + 1) % state.heroSlides.length;
      else if (heroRotY > 10) state.heroIndex = (state.heroIndex - 1 + state.heroSlides.length) % state.heroSlides.length;
      renderHeroSlider();
      restartHeroAutoPlay();
    }
  };
  stage.addEventListener("pointerup", finishDrag);
  stage.addEventListener("pointercancel", finishDrag);
  stage.addEventListener("pointerleave", () => { heroDragging = false; });

  const openCurrentSlide3D = () => {
    const slide = state.heroSlides[state.heroIndex];
    if (slide?.productId) openProductModal(slide.productId);
  };

  document.getElementById("hero-3d-cta").addEventListener("click", openCurrentSlide3D);
  document.getElementById("hero-stage-expand").addEventListener("click", openCurrentSlide3D);
  stage.addEventListener("dblclick", openCurrentSlide3D);

  document.getElementById("hero-cat-cta").addEventListener("click", () => {
    const slide = state.heroSlides[state.heroIndex];
    if (slide?.category) {
      selectCategory(slide.category, true);
    }
  });

  document.getElementById("hero-prev").addEventListener("click", () => {
    state.heroIndex = (state.heroIndex - 1 + state.heroSlides.length) % state.heroSlides.length;
    renderHeroSlider();
    restartHeroAutoPlay();
  });

  document.getElementById("hero-next").addEventListener("click", () => {
    state.heroIndex = (state.heroIndex + 1) % state.heroSlides.length;
    renderHeroSlider();
    restartHeroAutoPlay();
  });
}

/* =========================================================
   VISUAL CATEGORY STRIP + PILL TABS
   ========================================================= */
function selectCategory(slug, shouldScroll = false) {
  state.activeCategory = slug;
  state.visibleCount = PAGE_SIZE;
  const targetUrl = slug === "all" ? "/" : `/category/${encodeURIComponent(slug)}`;
  history.replaceState({}, "", targetUrl);
  renderCategoryVisualStrip();
  renderCategoryTabs();
  renderCatalog();
  if (shouldScroll) {
    document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
  }
}

function renderCategoryVisualStrip() {
  const wrap = document.getElementById("cat-visual-grid");
  wrap.innerHTML = state.categories
    .map(
      (c) => `
      <article class="cat-visual-card ${state.activeCategory === c.slug ? "active" : ""}" data-vcat="${escapeHtml(c.slug)}" tabindex="0" role="button" aria-label="Browse ${escapeHtml(c.name)}">
        <img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.name)} — Livo Furniture" loading="lazy" />
        <div class="cat-visual-overlay">
          <strong>${escapeHtml(c.name)}</strong>
          <span>${c.count || 0} models · 10% OFF</span>
        </div>
      </article>`
    )
    .join("");

  wrap.querySelectorAll("[data-vcat]").forEach((card) => {
    const trigger = () => selectCategory(card.dataset.vcat, true);
    card.addEventListener("click", trigger);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        trigger();
      }
    });
  });
}

function renderCategoryTabs() {
  const wrap = document.getElementById("category-tabs");
  const allTabs = [{ slug: "all", name: "All Products", count: state.products.length }, ...state.categories];

  wrap.innerHTML = allTabs
    .map(
      (c) => `
      <button class="cat-tab ${state.activeCategory === c.slug ? "active" : ""}" data-cat="${escapeHtml(c.slug)}">
        <span>${escapeHtml(c.name)}</span>
        <small>(${c.count || 0})</small>
      </button>`
    )
    .join("");

  wrap.querySelectorAll(".cat-tab").forEach((btn) =>
    btn.addEventListener("click", () => selectCategory(btn.dataset.cat, false))
  );

  const footerLinks = document.getElementById("footer-cat-links");
  if (footerLinks) {
    footerLinks.innerHTML = state.categories
      .map((c) => `<li><a href="/category/${encodeURIComponent(c.slug)}" data-fcat="${escapeHtml(c.slug)}">${escapeHtml(c.name)} (${c.count})</a></li>`)
      .join("");
    footerLinks.querySelectorAll("[data-fcat]").forEach((a) =>
      a.addEventListener("click", (e) => {
        e.preventDefault();
        selectCategory(a.dataset.fcat, true);
      })
    );
  }
}

/* =========================================================
   IMAGE-FOCUSED 3D PRODUCT GRID
   ========================================================= */
function getFilteredProducts() {
  let list = [...state.products];

  if (state.activeCategory === "wishlist") {
    list = list.filter((p) => state.wishlist.includes(p.id));
  } else if (state.activeCategory !== "all") {
    list = list.filter((p) => p.category === state.activeCategory);
  }

  if (state.activeRoom !== "all") {
    list = list.filter((p) => p.room.toLowerCase() === state.activeRoom.toLowerCase());
  }

  if (state.searchQuery.trim()) {
    const q = state.searchQuery.toLowerCase().trim();
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.subCategory || "").toLowerCase().includes(q) ||
        p.room.toLowerCase().includes(q) ||
        (p.shortDescription || "").toLowerCase().includes(q)
    );
  }

  if (state.sortBy === "price-asc") list.sort((a, b) => (a.price || 99999999) - (b.price || 99999999));
  else if (state.sortBy === "price-desc") list.sort((a, b) => (b.price || 0) - (a.price || 0));
  else if (state.sortBy === "name-asc") list.sort((a, b) => a.name.localeCompare(b.name));
  else list.sort((a, b) => Number(b.featured) - Number(a.featured));

  return list;
}

function buildCardHtml(p) {
  const isSaved = state.wishlist.includes(p.id);
  const hasPrice = p.price > 0 && p.originalPrice > 0;
  const savings = hasPrice ? p.originalPrice - p.price : 0;
  const pricePrefix = p.variants?.length ? "From " : "";

  return `
    <article class="product-card" data-pid="${escapeHtml(p.id)}">
      <div class="product-media" data-open-product="${escapeHtml(p.id)}">
        <div class="product-media-inner">
          <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)} — Livo Furniture Nepal" loading="lazy" decoding="async" />
          <div class="card-sheen"></div>
        </div>
        <div class="card-top-left">
          <span class="pill-off">-10%</span>
        </div>
        <button class="wish-btn ${isSaved ? "saved" : ""}" data-wish="${escapeHtml(p.id)}" aria-label="Save ${escapeHtml(p.name)}">${isSaved ? "♥" : "♡"}</button>
        <button class="btn-3d-chip" data-open-product="${escapeHtml(p.id)}" aria-label="Inspect ${escapeHtml(p.name)} in 3D">
          <span>3D View</span>
        </button>
      </div>
      <div class="product-body">
        <div class="meta-row">
          <span>${escapeHtml(p.sku)}</span>
          <span>${escapeHtml(p.room)}</span>
        </div>
        <h3 class="product-title" data-open-product="${escapeHtml(p.id)}">${escapeHtml(p.name)}</h3>
        <div class="price-block">
          ${
            hasPrice
              ? `<div class="price-line">
                   <span class="price-now">${pricePrefix}${formatNPR(p.price)}</span>
                   <span class="price-mrp">${formatNPR(p.originalPrice)}</span>
                 </div>
                 <span class="save-line">Save ${formatNPR(savings)}</span>`
              : `<div class="price-line"><span class="price-now">10% OFF Showroom Price</span></div>`
          }
        </div>
        <div class="card-actions">
          <button class="btn btn-navy btn-sm" data-add-bag="${escapeHtml(p.id)}">Add to Bag</button>
          <button class="btn btn-soft btn-sm" data-open-product="${escapeHtml(p.id)}">3D</button>
        </div>
      </div>
    </article>`;
}

function attachCard3DTilt(grid) {
  grid.querySelectorAll(".product-media").forEach((box) => {
    const inner = box.querySelector(".product-media-inner");
    if (!inner) return;
    box.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const rect = box.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      inner.style.transform = `rotateY(${x * 16}deg) rotateX(${-y * 12}deg) scale(1.06)`;
    });
    box.addEventListener("pointerleave", () => {
      inner.style.transform = "rotateY(0deg) rotateX(0deg) scale(1)";
    });
  });
}

function renderCatalog() {
  const allFiltered = getFilteredProducts();
  const visible = allFiltered.slice(0, state.visibleCount);

  const grid = document.getElementById("product-grid");
  const empty = document.getElementById("empty-state");
  const loadWrap = document.getElementById("load-more-wrap");
  const catObj = state.categories.find((c) => c.slug === state.activeCategory);

  const label =
    state.activeCategory === "wishlist"
      ? `Saved Wishlist: ${allFiltered.length} item${allFiltered.length === 1 ? "" : "s"}`
      : catObj
        ? `${catObj.name}: ${allFiltered.length} model${allFiltered.length === 1 ? "" : "s"} (All 10% OFF)`
        : `Showing ${visible.length} of ${allFiltered.length} official catalogue models (All 10% OFF)`;

  document.getElementById("result-count").textContent = label;

  const chip = document.getElementById("active-filter-chip");
  if (state.searchQuery.trim() || state.activeCategory !== "all" || state.activeRoom !== "all") {
    chip.textContent = "Clear filters ×";
    chip.classList.remove("hidden");
  } else {
    chip.classList.add("hidden");
  }

  if (!allFiltered.length) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    loadWrap.classList.add("hidden");
    return;
  }

  empty.classList.add("hidden");
  grid.innerHTML = visible.map(buildCardHtml).join("");
  attachCard3DTilt(grid);

  grid.querySelectorAll("[data-open-product]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openProductModal(el.dataset.openProduct);
    })
  );
  grid.querySelectorAll("[data-add-bag]").forEach((btn) =>
    btn.addEventListener("click", () => addToCart(btn.dataset.addBag))
  );
  grid.querySelectorAll("[data-wish]").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleWishlist(btn.dataset.wish);
    })
  );

  if (visible.length < allFiltered.length) {
    loadWrap.classList.remove("hidden");
    document.getElementById("load-more-meta").textContent = `Showing ${visible.length} of ${allFiltered.length} products`;
  } else {
    loadWrap.classList.add("hidden");
  }
}

function renderFaqs() {
  const wrap = document.getElementById("faq-list");
  wrap.innerHTML = state.faqs
    .map(
      (f, idx) => `
      <details class="faq-item" ${idx === 0 ? "open" : ""}>
        <summary>${escapeHtml(f.question)}</summary>
        <p>${escapeHtml(f.answer)}</p>
      </details>`
    )
    .join("");
}

function toggleWishlist(id) {
  if (state.wishlist.includes(id)) {
    state.wishlist = state.wishlist.filter((x) => x !== id);
    showToast("Removed from saved");
  } else {
    state.wishlist.push(id);
    showToast("Saved ♥");
  }
  saveStorage();
  updateCounters();
  renderCatalog();
}

function addToCart(productId, options = {}) {
  const p = state.products.find((x) => x.id === productId);
  if (!p) return;

  const variant = options.variant || p.variants?.[0]?.label || "";
  const unitPrice = options.price ?? p.variants?.[0]?.price ?? p.price;
  const customDimensions = options.customDimensions || "";
  const key = `${p.id}__${variant}__${customDimensions}`;
  const existing = state.cart.find((c) => c.key === key);

  if (existing) existing.quantity += 1;
  else {
    state.cart.push({
      key,
      productId: p.id,
      sku: p.sku,
      name: p.name,
      price: unitPrice,
      image: p.image,
      variant,
      customDimensions,
      quantity: 1
    });
  }

  saveStorage();
  updateCounters();
  renderCart();
  showToast(`Added ${p.sku} to bag`);
}

function updateCounters() {
  const wEl = document.getElementById("wishlist-count");
  wEl.textContent = String(state.wishlist.length);
  wEl.classList.toggle("hidden", state.wishlist.length === 0);

  const qty = state.cart.reduce((s, i) => s + i.quantity, 0);
  document.getElementById("cart-count").textContent = String(qty);
  const mob = document.getElementById("mobile-cart-count");
  if (mob) mob.textContent = String(qty);
}

function renderCart() {
  const list = document.getElementById("cart-items-list");
  const total = state.cart.reduce((s, i) => s + (i.price || 0) * i.quantity, 0);
  document.getElementById("cart-total-price").textContent = formatNPR(total);

  if (!state.cart.length) {
    list.innerHTML = `<div class="empty-state"><p style="color:var(--muted)">Your order bag is empty. Add any 10% OFF product to get started.</p></div>`;
    return;
  }

  list.innerHTML = state.cart
    .map(
      (item, idx) => `
      <div class="cart-item-row">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
        <div>
          <strong style="font-size:0.84rem;display:block;line-height:1.25">${escapeHtml(item.name)}</strong>
          <small style="color:var(--muted)">${escapeHtml(item.sku)}${item.variant ? ` · ${escapeHtml(item.variant)}` : ""}</small>
          <div style="font-weight:800;color:var(--navy);font-size:0.84rem">${item.price ? formatNPR(item.price) : "10% OFF Quote"}</div>
          <div class="qty-bar">
            <button data-minus="${idx}">−</button>
            <span>${item.quantity}</span>
            <button data-plus="${idx}">+</button>
          </div>
        </div>
        <button class="close-btn" style="width:28px;height:28px" data-rem="${idx}" aria-label="Remove">&times;</button>
      </div>`
    )
    .join("");

  list.querySelectorAll("[data-minus]").forEach((b) =>
    b.addEventListener("click", () => {
      const i = Number(b.dataset.minus);
      if (state.cart[i].quantity > 1) state.cart[i].quantity -= 1;
      else state.cart.splice(i, 1);
      saveStorage();
      updateCounters();
      renderCart();
    })
  );
  list.querySelectorAll("[data-plus]").forEach((b) =>
    b.addEventListener("click", () => {
      state.cart[Number(b.dataset.plus)].quantity += 1;
      saveStorage();
      updateCounters();
      renderCart();
    })
  );
  list.querySelectorAll("[data-rem]").forEach((b) =>
    b.addEventListener("click", () => {
      state.cart.splice(Number(b.dataset.rem), 1);
      saveStorage();
      updateCounters();
      renderCart();
    })
  );
}

/* =========================================================
   PRODUCT MODAL WITH FULL INTERACTIVE 3D STUDIO
   ========================================================= */
function stopModalOrbit() {
  if (modalOrbitRaf) {
    cancelAnimationFrame(modalOrbitRaf);
    modalOrbitRaf = null;
  }
}

function openProductModal(idOrSlug) {
  const p = state.products.find((x) => x.id === idOrSlug || x.slug === idOrSlug);
  if (!p) return;

  stopModalOrbit();
  history.replaceState({}, "", `/product/${encodeURIComponent(p.slug)}`);
  document.title = `${p.name} — 10% OFF | Livo Furniture Nepal`;

  let activePrice = p.variants?.[0]?.price ?? p.price;
  let activeMrp = p.variants?.[0]?.originalPrice ?? p.originalPrice;
  let activeVariant = p.variants?.[0]?.label || "";

  const content = document.getElementById("product-modal-content");
  content.innerHTML = `
    <div class="viewer-wrap">
      <div class="viewer-mode-bar">
        <div class="mode-pills">
          <button type="button" class="mode-pill active" id="mode-3d-btn">Interactive 3D View</button>
          <button type="button" class="mode-pill" id="mode-2d-btn">Flat 2D Photo</button>
        </div>
        <span class="pill-off">-10% OFF CATALOGUE</span>
      </div>

      <div class="stage-3d" id="stage-3d">
        <div class="stage-floor-shadow" id="stage-shadow"></div>
        <div class="object-3d" id="object-3d">
          <div class="slab-depth-back"></div>
          <div class="slab-face">
            <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)} 3D view" />
            <div class="slab-sheen" id="slab-sheen"></div>
          </div>
        </div>
        <span class="stage-hint" id="stage-hint">Drag to rotate in 3D</span>
      </div>

      <div class="controls-3d" id="controls-3d">
        <label>Zoom <input type="range" id="zoom-3d" min="1" max="1.65" step="0.05" value="1" /></label>
        <div class="ctrl-btns">
          <button type="button" class="btn btn-soft btn-sm" id="orbit-3d-btn">Auto-Spin: ON</button>
          <button type="button" class="btn btn-soft btn-sm" id="reset-3d-btn">Reset</button>
        </div>
      </div>
    </div>

    <div>
      <div class="meta-row" style="margin-bottom:0.3rem">
        <span>Model ${escapeHtml(p.sku)}</span>
        <span>${escapeHtml(p.room)}</span>
      </div>
      <h2 id="modal-product-title" style="margin:0 0 0.5rem;font-size:1.45rem;color:var(--navy);line-height:1.22">${escapeHtml(p.name)}</h2>

      <div class="price-block" id="modal-price-block" style="margin-bottom:0.7rem"></div>
      <p style="margin:0 0 0.8rem;font-size:0.88rem;color:var(--muted)">${escapeHtml(p.description || p.shortDescription)}</p>

      ${
        p.variants?.length
          ? `<div>
               <strong style="font-size:0.8rem;color:var(--navy)">Select Size &amp; Thickness (10% OFF applied):</strong>
               <div class="variant-list" id="variant-list">
                 ${p.variants
                   .map(
                     (v, idx) => `
                     <button type="button" class="variant-opt ${idx === 0 ? "active" : ""}" data-vidx="${idx}">
                       <span>${escapeHtml(v.label)}</span>
                       <span><strong>${formatNPR(v.price)}</strong> <s style="color:#8f8a83;font-size:0.74rem">${formatNPR(v.originalPrice)}</s></span>
                     </button>`
                   )
                   .join("")}
               </div>
             </div>`
          : ""
      }

      <div class="spec-box">
        <div><strong>Dimensions:</strong> ${escapeHtml(p.dimensions)}</div>
        <div><strong>Materials:</strong> ${escapeHtml((p.materials || []).join(" · "))}</div>
        <div><strong>Warranty:</strong> ${escapeHtml(p.warranty)}</div>
        <div><strong>Availability:</strong> ${escapeHtml(p.leadTime)}</div>
      </div>

      <input type="text" id="modal-custom-note" class="custom-note-input" placeholder="Optional: custom size or fabric colour note..." />

      <div style="display:grid;gap:0.55rem">
        <button class="btn btn-primary full-width" id="modal-add-bag">Add to Order Bag</button>
        <a class="btn btn-whatsapp full-width" id="modal-wa-link" target="_blank" rel="noopener">Order on WhatsApp (10% OFF)</a>
      </div>
    </div>`;

  function syncModalPrice() {
    const block = document.getElementById("modal-price-block");
    if (activePrice > 0 && activeMrp > 0) {
      block.innerHTML = `
        <div class="price-line">
          <span class="price-now" style="font-size:1.45rem">${formatNPR(activePrice)}</span>
          <span class="price-mrp" style="font-size:0.95rem">${formatNPR(activeMrp)}</span>
          <span class="pill-off">-10% OFF</span>
        </div>
        <span class="save-line">You save ${formatNPR(activeMrp - activePrice)} off catalogue MRP</span>`;
    } else {
      block.innerHTML = `<div class="price-line"><span class="price-now" style="font-size:1.25rem">Flat 10% OFF Showroom Price</span></div>`;
    }

    const note = document.getElementById("modal-custom-note")?.value.trim() || "";
    const msg = `Hello Livo Furniture! I want to order (10% OFF):\n• ${p.name}\n• Model: ${p.sku}${activeVariant ? `\n• Size: ${activeVariant}` : ""}${activePrice ? `\n• Offer Price: ${formatNPR(activePrice)} (MRP ${formatNPR(activeMrp)})` : ""}${note ? `\n• Note: ${note}` : ""}`;
    document.getElementById("modal-wa-link").href = getWhatsappLink(msg);
  }
  syncModalPrice();

  content.querySelectorAll("[data-vidx]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const v = p.variants[Number(btn.dataset.vidx)];
      activePrice = v.price;
      activeMrp = v.originalPrice;
      activeVariant = v.label;
      content.querySelectorAll("[data-vidx]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      syncModalPrice();
    })
  );

  document.getElementById("modal-custom-note").addEventListener("input", syncModalPrice);
  document.getElementById("modal-add-bag").addEventListener("click", () => {
    addToCart(p.id, {
      price: activePrice,
      variant: activeVariant,
      customDimensions: document.getElementById("modal-custom-note").value.trim()
    });
    closeProductModal();
    openCartDrawer();
  });

  const stage = document.getElementById("stage-3d");
  const obj3d = document.getElementById("object-3d");
  const shadow = document.getElementById("stage-shadow");
  const sheen = document.getElementById("slab-sheen");
  const zoomInput = document.getElementById("zoom-3d");
  const orbitBtn = document.getElementById("orbit-3d-btn");
  const resetBtn = document.getElementById("reset-3d-btn");
  const mode3dBtn = document.getElementById("mode-3d-btn");
  const mode2dBtn = document.getElementById("mode-2d-btn");
  const hint = document.getElementById("stage-hint");

  let rotY = -12;
  let rotX = 6;
  let zoom = 1;
  let isDragging = false;
  let autoSpin = true;
  let is3DMode = true;
  let startX = 0;
  let startY = 0;
  let spinPhase = 0;

  function apply3DTransform() {
    if (!is3DMode) return;
    obj3d.style.transform = `scale(${zoom}) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    shadow.style.transform = `translateX(${(-rotY * 0.9).toFixed(1)}px) scale(${(1 + (zoom - 1) * 0.35).toFixed(2)})`;
    const sheenAngle = 115 + rotY * 2.2;
    sheen.style.background = `linear-gradient(${sheenAngle.toFixed(0)}deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 46%, rgba(15,29,47,0.12) 100%)`;
  }

  function animateOrbit() {
    if (autoSpin && is3DMode && !isDragging) {
      spinPhase += 0.018;
      rotY = Math.sin(spinPhase) * 20;
      rotX = 5 + Math.cos(spinPhase * 0.7) * 5;
      apply3DTransform();
    }
    modalOrbitRaf = requestAnimationFrame(animateOrbit);
  }
  apply3DTransform();
  modalOrbitRaf = requestAnimationFrame(animateOrbit);

  stage.addEventListener("pointerdown", (e) => {
    if (!is3DMode) return;
    isDragging = true;
    autoSpin = false;
    orbitBtn.textContent = "Auto-Spin: OFF";
    startX = e.clientX;
    startY = e.clientY;
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener("pointermove", (e) => {
    if (!isDragging || !is3DMode) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    startX = e.clientX;
    startY = e.clientY;
    rotY = Math.max(-38, Math.min(38, rotY + dx * 0.32));
    rotX = Math.max(-22, Math.min(22, rotX - dy * 0.25));
    apply3DTransform();
  });

  const endDrag = () => { isDragging = false; };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  zoomInput.addEventListener("input", () => {
    zoom = Number(zoomInput.value);
    apply3DTransform();
  });

  orbitBtn.addEventListener("click", () => {
    autoSpin = !autoSpin;
    orbitBtn.textContent = `Auto-Spin: ${autoSpin ? "ON" : "OFF"}`;
  });

  resetBtn.addEventListener("click", () => {
    rotY = -12;
    rotX = 6;
    zoom = 1;
    zoomInput.value = "1";
    autoSpin = true;
    orbitBtn.textContent = "Auto-Spin: ON";
    apply3DTransform();
  });

  mode3dBtn.addEventListener("click", () => {
    is3DMode = true;
    mode3dBtn.classList.add("active");
    mode2dBtn.classList.remove("active");
    obj3d.classList.remove("is-flat");
    document.getElementById("controls-3d").classList.remove("hidden");
    shadow.classList.remove("hidden");
    hint.classList.remove("hidden");
    apply3DTransform();
  });

  mode2dBtn.addEventListener("click", () => {
    is3DMode = false;
    mode2dBtn.classList.add("active");
    mode3dBtn.classList.remove("active");
    obj3d.classList.add("is-flat");
    document.getElementById("controls-3d").classList.add("hidden");
    shadow.classList.add("hidden");
    hint.classList.add("hidden");
  });

  document.getElementById("product-modal-backdrop").classList.remove("hidden");
  document.getElementById("product-modal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeProductModal() {
  stopModalOrbit();
  document.getElementById("product-modal-backdrop").classList.add("hidden");
  document.getElementById("product-modal").classList.add("hidden");
  document.body.style.overflow = "";
  const backPath = state.activeCategory === "all" ? "/" : `/category/${encodeURIComponent(state.activeCategory)}`;
  history.replaceState({}, "", backPath);
  if (state.settings?.seoTitle) document.title = state.settings.seoTitle;
}

function openCartDrawer() {
  renderCart();
  document.getElementById("cart-backdrop").classList.remove("hidden");
  document.getElementById("cart-drawer").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeCartDrawer() {
  document.getElementById("cart-backdrop").classList.add("hidden");
  document.getElementById("cart-drawer").classList.add("hidden");
  document.body.style.overflow = "";
}

function resetAllFilters() {
  state.activeCategory = "all";
  state.activeRoom = "all";
  state.searchQuery = "";
  state.visibleCount = PAGE_SIZE;
  document.getElementById("global-search").value = "";
  document.getElementById("clear-search-x").classList.add("hidden");
  document.getElementById("room-select").value = "all";
  history.replaceState({}, "", "/");
  renderCategoryVisualStrip();
  renderCategoryTabs();
  renderCatalog();
}

function wireEvents() {
  wireHero3DInteractions();

  const searchInput = document.getElementById("global-search");
  const clearX = document.getElementById("clear-search-x");

  searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    state.visibleCount = PAGE_SIZE;
    clearX.classList.toggle("hidden", !state.searchQuery.trim());
    renderCatalog();
  });

  clearX.addEventListener("click", () => {
    searchInput.value = "";
    state.searchQuery = "";
    clearX.classList.add("hidden");
    renderCatalog();
  });

  document.getElementById("home-logo-link").addEventListener("click", (e) => {
    e.preventDefault();
    resetAllFilters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.getElementById("room-select").addEventListener("change", (e) => {
    state.activeRoom = e.target.value;
    state.visibleCount = PAGE_SIZE;
    renderCatalog();
  });

  document.getElementById("sort-select").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderCatalog();
  });

  document.getElementById("load-more-btn").addEventListener("click", () => {
    state.visibleCount += PAGE_SIZE;
    renderCatalog();
  });

  document.getElementById("reset-filters-btn").addEventListener("click", resetAllFilters);
  document.getElementById("active-filter-chip").addEventListener("click", resetAllFilters);

  document.getElementById("wishlist-toggle").addEventListener("click", () => {
    if (!state.wishlist.length) {
      showToast("Tap ♡ on any product to save it");
      return;
    }
    state.activeCategory = state.activeCategory === "wishlist" ? "all" : "wishlist";
    state.visibleCount = PAGE_SIZE;
    renderCategoryVisualStrip();
    renderCategoryTabs();
    renderCatalog();
    document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("cart-toggle").addEventListener("click", openCartDrawer);
  document.getElementById("mobile-cart-trigger").addEventListener("click", openCartDrawer);
  document.getElementById("mobile-focus-search").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => searchInput.focus(), 200);
  });

  document.getElementById("close-cart-btn").addEventListener("click", closeCartDrawer);
  document.getElementById("cart-backdrop").addEventListener("click", closeCartDrawer);
  document.getElementById("close-product-modal").addEventListener("click", closeProductModal);
  document.getElementById("product-modal-backdrop").addEventListener("click", closeProductModal);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeProductModal();
      closeCartDrawer();
    }
  });

  // Quick Inquiry -> POST /api/inquiries
  const inquiryForm = document.getElementById("custom-order-form");
  inquiryForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("inquiry-submit-btn");
    const fb = document.getElementById("inquiry-feedback");
    btn.disabled = true;
    btn.textContent = "Sending...";
    const data = Object.fromEntries(new FormData(inquiryForm).entries());
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Submission failed");
      fb.className = "form-feedback success";
      fb.textContent = `Received! Thank you, ${data.name}. Our Bharatpur showroom team will call you shortly.`;
      fb.classList.remove("hidden");
      inquiryForm.reset();
    } catch (err) {
      fb.className = "form-feedback error";
      fb.textContent = err.message;
      fb.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Send Inquiry";
    }
  });

  // Cart Checkout -> POST /api/orders
  const checkoutForm = document.getElementById("checkout-form");
  checkoutForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.cart.length) {
      showToast("Add a product to your bag first");
      return;
    }
    const btn = document.getElementById("place-order-btn");
    const fb = document.getElementById("order-feedback");
    btn.disabled = true;
    btn.textContent = "Placing Order...";
    const vals = Object.fromEntries(new FormData(checkoutForm).entries());
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...vals, items: state.cart })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Order failed");
      fb.className = "form-feedback success";
      fb.textContent = `Order Confirmed (${json.order.orderNumber}) — ${formatNPR(json.order.total)}. We will call ${vals.phone} shortly.`;
      fb.classList.remove("hidden");
      state.cart = [];
      saveStorage();
      updateCounters();
      renderCart();
      checkoutForm.reset();
    } catch (err) {
      fb.className = "form-feedback error";
      fb.textContent = err.message;
      fb.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Confirm Order";
    }
  });

  document.getElementById("checkout-wa-btn").addEventListener("click", () => {
    if (!state.cart.length) {
      showToast("Add items to your bag first");
      return;
    }
    const lines = state.cart.map(
      (i) => `• ${i.name} (${i.sku})${i.variant ? ` [${i.variant}]` : ""} × ${i.quantity} — ${i.price ? formatNPR(i.price * i.quantity) : "10% OFF Quote"}`
    );
    const total = state.cart.reduce((s, i) => s + (i.price || 0) * i.quantity, 0);
    window.open(
      getWhatsappLink(`Hello Livo Furniture! I'd like to order (10% OFF):\n${lines.join("\n")}\nTotal: ${formatNPR(total)}`),
      "_blank",
      "noopener"
    );
  });
}

async function init() {
  wireEvents();
  updateCounters();

  try {
    const res = await fetch("/api/bootstrap");
    if (!res.ok) throw new Error("Failed to load catalogue");
    const data = await res.json();

    state.settings = data.settings;
    state.heroSlides = data.heroSlides || [];
    state.categories = data.categories || [];
    state.products = data.products || [];
    state.faqs = data.faqs || [];

    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    if (params.get("q")) {
      state.searchQuery = params.get("q");
      document.getElementById("global-search").value = state.searchQuery;
      document.getElementById("clear-search-x").classList.remove("hidden");
    }
    const catMatch = path.match(/^\/category\/([^/]+)$/);
    if (catMatch) state.activeCategory = decodeURIComponent(catMatch[1]);

    applySettings();
    renderHeroSlider();
    startHero3DLoop();
    restartHeroAutoPlay();
    renderCategoryVisualStrip();
    renderCategoryTabs();
    renderCatalog();
    renderFaqs();

    const prodMatch = path.match(/^\/product\/([^/]+)$/);
    if (prodMatch) {
      openProductModal(decodeURIComponent(prodMatch[1]));
    }
  } catch (err) {
    console.error(err);
    showToast("Could not connect to backend API");
  }
}

init();
