import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSeedData } from "./seed.mjs";
import { getStorageMode, readDb, readMediaBlob, saveUploadedImage, writeDb } from "./store.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INDEX_HTML_PATH = path.resolve(__dirname, "..", "public", "index.html");

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@livofurniture.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "livo2026";
const TOKEN_SECRET = process.env.JWT_SECRET || "livo-furniture-chitwan-cms-secret-2026";

function jsonResponse(status, payload, extraHeaders = {}) {
  return {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    },
    body: JSON.stringify(payload)
  };
}

function textResponse(status, text, contentType = "text/plain; charset=utf-8") {
  return {
    status,
    headers: { "Content-Type": contentType },
    body: text
  };
}

function escapeXml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function escapeHtmlAttr(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function formatNPR(n) {
  return "Rs. " + Math.round(Number(n || 0)).toLocaleString("en-IN");
}

function createAuthToken(email) {
  const payload = {
    email,
    role: "admin",
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyAuthToken(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac("sha256", TOKEN_SECRET).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function normalizeProductInput(input, existing = null) {
  const name = String(input.name ?? existing?.name ?? "").trim();
  if (!name) throw new Error("Product name is required.");

  const rawOriginal = Number(input.originalPrice ?? existing?.originalPrice ?? input.price ?? existing?.price ?? 0);
  const originalPrice = Math.max(0, Math.round(rawOriginal));
  // Default 10% discount off MRP unless explicit lower price provided
  const computedDiscounted = originalPrice > 0 ? Math.round(originalPrice * 0.9) : 0;
  const price =
    input.price !== undefined && input.price !== "" && Number(input.price) >= 0
      ? Math.round(Number(input.price))
      : existing?.price ?? computedDiscounted;

  const category = slugify(input.category ?? existing?.category ?? "sofas") || "sofas";
  const slug = slugify(input.slug || name) || `product-${Date.now()}`;

  const rawMaterials = input.materials ?? existing?.materials ?? ["Livo Craftsmanship"];
  const materials = Array.isArray(rawMaterials)
    ? rawMaterials.map((m) => String(m).trim()).filter(Boolean)
    : String(rawMaterials)
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean);

  const image = String(input.image ?? existing?.image ?? "/images/livo-logo.webp").trim() || "/images/livo-logo.webp";
  const gallery =
    Array.isArray(input.gallery) && input.gallery.length
      ? input.gallery.map((g) => String(g).trim()).filter(Boolean)
      : existing?.gallery?.length
        ? [image, ...existing.gallery.filter((g) => g !== image)]
        : [image];

  return {
    id: existing?.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    slug,
    sku: String(input.sku ?? existing?.sku ?? `LV-${Math.floor(1000 + Math.random() * 9000)}`).trim(),
    name,
    category,
    subCategory: String(input.subCategory ?? existing?.subCategory ?? "").trim(),
    room: String(input.room ?? existing?.room ?? "Living Room").trim(),
    price,
    originalPrice: Math.max(price, originalPrice),
    discountPercent: originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 10,
    inStock: Boolean(input.inStock ?? existing?.inStock ?? true),
    stockCount: Math.max(0, Number(input.stockCount ?? existing?.stockCount ?? 8)),
    featured: Boolean(input.featured ?? existing?.featured ?? false),
    trending: Boolean(input.trending ?? existing?.trending ?? false),
    badge: String(input.badge ?? existing?.badge ?? "10% OFF").trim(),
    image,
    gallery,
    shortDescription: String(input.shortDescription ?? existing?.shortDescription ?? "").trim(),
    description: String(input.description ?? existing?.description ?? "").trim(),
    materials,
    variants: Array.isArray(input.variants) ? input.variants : existing?.variants || [],
    dimensions: String(input.dimensions ?? existing?.dimensions ?? "Standard showroom dimensions").trim(),
    warranty: String(input.warranty ?? existing?.warranty ?? "Official Livo Warranty").trim(),
    leadTime: String(input.leadTime ?? existing?.leadTime ?? "Available at Bharatpur Showroom · All-Nepal Delivery").trim(),
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function buildCategoriesWithCounts(db) {
  const counts = {};
  for (const p of db.products) {
    counts[p.category] = (counts[p.category] || 0) + 1;
  }
  return [...db.categories]
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((c) => ({ ...c, count: counts[c.slug] || 0 }));
}

function buildSitemapXml(db, origin) {
  const base = (origin || db.settings.siteUrl || "https://www.livofurniture.com").replace(/\/+$/, "");
  const today = new Date().toISOString().slice(0, 10);

  const entries = [
    `  <url>
    <loc>${escapeXml(base)}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>`
  ];

  for (const c of db.categories) {
    const imgLoc = c.image?.startsWith("http") ? c.image : `${base}${c.image}`;
    entries.push(`  <url>
    <loc>${escapeXml(`${base}/category/${encodeURIComponent(c.slug)}`)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.85</priority>
    <image:image>
      <image:loc>${escapeXml(imgLoc)}</image:loc>
      <image:title>${escapeXml(`${c.name} — Livo Furniture Nepal (10% OFF)`)}</image:title>
    </image:image>
  </url>`);
  }

  for (const p of db.products) {
    const imgLoc = p.image?.startsWith("http") ? p.image : `${base}${p.image}`;
    entries.push(`  <url>
    <loc>${escapeXml(`${base}/product/${encodeURIComponent(p.slug)}`)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
    <image:image>
      <image:loc>${escapeXml(imgLoc)}</image:loc>
      <image:title>${escapeXml(`${p.name} — ${p.price ? formatNPR(p.price) : "10% OFF"} | Livo Furniture Nepal`)}</image:title>
    </image:image>
  </url>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries.join("\n")}
</urlset>`;
}

export async function renderSeoPageHtml(pathname, origin = "") {
  const db = await readDb();
  const base = (origin || db.settings.siteUrl || "https://www.livofurniture.com").replace(/\/+$/, "");
  let html = await fs.readFile(INDEX_HTML_PATH, "utf8");

  let title = db.settings.seoTitle || "Livo Furniture Nepal | Flat 10% OFF Catalogue";
  let description = db.settings.seoDescription || "";
  let canonical = `${base}/`;
  let ogImage = `${base}${db.products[0]?.image || "/images/livo-logo.png"}`;
  let ogType = "website";

  const graph = [
    {
      "@type": "FurnitureStore",
      "@id": `${base}/#store`,
      name: db.settings.brandName || "Livo Furniture",
      url: base,
      logo: `${base}/images/livo-logo.png`,
      image: ogImage,
      description: db.settings.seoDescription,
      telephone: db.settings.phone,
      email: db.settings.email,
      priceRange: "NPR 3,000 - NPR 3,50,000",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Bhagwati Tole 04",
        addressLocality: "Bharatpur",
        addressRegion: "Chitwan, Bagmati Province",
        postalCode: "44207",
        addressCountry: "NP"
      },
      geo: { "@type": "GeoCoordinates", latitude: 27.6885563, longitude: 84.4165437 },
      openingHoursSpecification: [
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
          opens: "09:30",
          closes: "19:30"
        }
      ],
      sameAs: [db.settings.facebookUrl].filter(Boolean)
    },
    {
      "@type": "WebSite",
      "@id": `${base}/#website`,
      url: base,
      name: `${db.settings.brandName} Nepal`,
      potentialAction: {
        "@type": "SearchAction",
        target: `${base}/?q={search_term_string}`,
        "query-input": "required name=search_term_string"
      }
    }
  ];

  const prodMatch = pathname.match(/^\/product\/([^/]+)$/);
  const catMatch = pathname.match(/^\/category\/([^/]+)$/);

  if (prodMatch) {
    const slug = decodeURIComponent(prodMatch[1]);
    const p = db.products.find((x) => x.slug === slug || x.id === slug);
    if (p) {
      const cat = db.categories.find((c) => c.slug === p.category);
      title = `${p.name} — 10% OFF (${p.price ? formatNPR(p.price) : "Showroom Offer"}) | Livo Furniture Nepal`;
      description = `${p.shortDescription || p.description} Official Livo catalogue price ${p.originalPrice ? formatNPR(p.originalPrice) : ""} now 10% OFF${p.price ? ` at ${formatNPR(p.price)}` : ""}. Interactive 3D view & all-Nepal delivery from Bharatpur, Chitwan.`;
      canonical = `${base}/product/${encodeURIComponent(p.slug)}`;
      ogImage = p.image?.startsWith("http") ? p.image : `${base}${p.image}`;
      ogType = "product";

      graph.push(
        {
          "@type": "Product",
          name: p.name,
          sku: p.sku,
          image: [ogImage],
          description: p.description || p.shortDescription,
          category: cat?.name || p.category,
          brand: { "@type": "Brand", name: db.settings.brandName || "Livo Furniture" },
          offers: {
            "@type": "Offer",
            url: canonical,
            priceCurrency: "NPR",
            price: p.price || undefined,
            availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
            seller: { "@id": `${base}/#store` }
          }
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: cat?.name || p.category, item: `${base}/category/${encodeURIComponent(p.category)}` },
            { "@type": "ListItem", position: 3, name: p.name, item: canonical }
          ]
        }
      );
    }
  } else if (catMatch) {
    const slug = decodeURIComponent(catMatch[1]);
    const c = db.categories.find((x) => x.slug === slug);
    if (c) {
      const catProducts = db.products.filter((p) => p.category === c.slug);
      title = `${c.name} — Flat 10% OFF (${catProducts.length} Models) | Livo Furniture Nepal`;
      description = `Browse ${catProducts.length} official ${c.name} from Livo Furniture Nepal with flat 10% OFF MRP and interactive 3D view. ${c.description}`;
      canonical = `${base}/category/${encodeURIComponent(c.slug)}`;
      ogImage = c.image?.startsWith("http") ? c.image : `${base}${c.image}`;

      graph.push(
        {
          "@type": "CollectionPage",
          name: `${c.name} — Livo Furniture Nepal`,
          url: canonical,
          description
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
            { "@type": "ListItem", position: 2, name: c.name, item: canonical }
          ]
        }
      );
    }
  } else {
    graph.push(
      {
        "@type": "ItemList",
        name: "Livo Furniture Official Catalogue — Flat 10% OFF",
        numberOfItems: db.products.length,
        itemListElement: db.products.slice(0, 24).map((p, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          url: `${base}/product/${encodeURIComponent(p.slug)}`,
          name: p.name
        }))
      },
      {
        "@type": "FAQPage",
        mainEntity: (db.faqs || []).map((f) => ({
          "@type": "Question",
          name: f.question,
          acceptedAnswer: { "@type": "Answer", text: f.answer }
        }))
      }
    );
  }

  const ldJson = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/<\/script/gi, "<\\/script");

  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/i, `<meta name="description" content="${escapeHtmlAttr(description)}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${escapeHtmlAttr(canonical)}" />`)
    .replace(/<meta property="og:type" content="[^"]*"\s*\/?>/i, `<meta property="og:type" content="${escapeHtmlAttr(ogType)}" />`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`)
    .replace(/<meta property="og:image" content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`)
    .replace(/<meta name="twitter:title" content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`)
    .replace(/<meta name="twitter:description" content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`)
    .replace(/<meta name="twitter:image" content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`)
    .replace(
      /<script id="ld-ssr" type="application\/ld\+json">[\s\S]*?<\/script>/i,
      `<script id="ld-ssr" type="application/ld+json">${ldJson}</script>`
    );

  return html;
}

export async function handleApiRequest({ method, pathname, query = {}, headers = {}, body = null, origin = "" }) {
  const normalizedMethod = String(method || "GET").toUpperCase();
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";

  // Dynamic SEO endpoints
  if (normalizedMethod === "GET" && normalizedPath === "/sitemap.xml") {
    const db = await readDb();
    return textResponse(200, buildSitemapXml(db, origin), "application/xml; charset=utf-8");
  }

  if (normalizedMethod === "GET" && normalizedPath === "/robots.txt") {
    const db = await readDb();
    const base = (origin || db.settings.siteUrl || "https://www.livofurniture.com").replace(/\/+$/, "");
    const robots = [
      "User-agent: *",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /admin.html",
      "Disallow: /api/admin",
      `Sitemap: ${base}/sitemap.xml`
    ].join("\n");
    return textResponse(200, robots);
  }

  // Server-rendered SEO HTML for /, /category/:slug, /product/:slug (works on Netlify Functions too!)
  if (
    normalizedMethod === "GET" &&
    (normalizedPath === "/" || normalizedPath.startsWith("/product/") || normalizedPath.startsWith("/category/"))
  ) {
    const html = await renderSeoPageHtml(normalizedPath, origin);
    return {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=60"
      },
      body: html
    };
  }

  if (normalizedMethod === "GET" && normalizedPath.startsWith("/api/media/")) {
    const fileName = normalizedPath.replace("/api/media/", "");
    const media = await readMediaBlob(fileName);
    if (!media) return jsonResponse(404, { error: "Media not found" });
    return {
      status: 200,
      isBinary: true,
      headers: {
        "Content-Type": media.contentType,
        "Cache-Control": "public, max-age=31536000, immutable"
      },
      body: media.buffer
    };
  }

  if (normalizedMethod === "GET" && normalizedPath === "/api/health") {
    const db = await readDb();
    return jsonResponse(200, {
      ok: true,
      service: "Livo Furniture Backend & CMS API",
      storage: getStorageMode(),
      totalProducts: db.products.length,
      timestamp: new Date().toISOString()
    });
  }

  if (normalizedMethod === "GET" && normalizedPath === "/api/bootstrap") {
    const db = await readDb();
    return jsonResponse(200, {
      settings: db.settings,
      heroSlides: db.heroSlides,
      categories: buildCategoriesWithCounts(db),
      products: db.products,
      faqs: db.faqs || [],
      storageMode: getStorageMode()
    });
  }

  if (normalizedMethod === "GET" && normalizedPath === "/api/products") {
    const db = await readDb();
    let list = [...db.products];
    if (query.category && query.category !== "all") {
      list = list.filter((p) => p.category === query.category);
    }
    if (query.room && query.room !== "all") {
      list = list.filter((p) => p.room.toLowerCase() === String(query.room).toLowerCase());
    }
    if (query.q) {
      const term = String(query.q).toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(term) ||
          p.sku.toLowerCase().includes(term) ||
          p.room.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          (p.shortDescription || "").toLowerCase().includes(term)
      );
    }
    if (query.sort === "price-asc") list.sort((a, b) => (a.price || 9999999) - (b.price || 9999999));
    else if (query.sort === "price-desc") list.sort((a, b) => (b.price || 0) - (a.price || 0));

    const total = list.length;
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 24)));
    const paged = query.all === "true" ? list : list.slice((page - 1) * limit, page * limit);
    return jsonResponse(200, { total, page, limit, products: paged });
  }

  if (normalizedMethod === "GET" && normalizedPath.startsWith("/api/products/")) {
    const slugOrId = decodeURIComponent(normalizedPath.replace("/api/products/", ""));
    const db = await readDb();
    const product = db.products.find((p) => p.slug === slugOrId || p.id === slugOrId);
    if (!product) return jsonResponse(404, { error: "Product not found" });
    return jsonResponse(200, { product });
  }

  if (normalizedMethod === "POST" && normalizedPath === "/api/inquiries") {
    const payload = body || {};
    const name = String(payload.name || "").trim();
    const phone = String(payload.phone || "").trim();
    if (!name || !phone) {
      return jsonResponse(400, { error: "Please provide your name and phone / WhatsApp number." });
    }
    const db = await readDb();
    const inquiry = {
      id: `inq-${Date.now()}`,
      name,
      phone,
      city: String(payload.city || "Chitwan").trim(),
      roomType: String(payload.roomType || "Living Room").trim(),
      furnitureType: String(payload.furnitureType || "Custom Furniture").trim(),
      dimensions: String(payload.dimensions || "Standard").trim(),
      notes: String(payload.notes || "").trim(),
      status: "new",
      createdAt: new Date().toISOString()
    };
    db.inquiries.unshift(inquiry);
    await writeDb(db);
    return jsonResponse(201, { ok: true, inquiry });
  }

  if (normalizedMethod === "POST" && normalizedPath === "/api/orders") {
    const payload = body || {};
    const customerName = String(payload.customerName || "").trim();
    const phone = String(payload.phone || "").trim();
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (!customerName || !phone || items.length === 0) {
      return jsonResponse(400, { error: "Customer name, phone number, and at least one item are required." });
    }

    const db = await readDb();
    const normalizedItems = items.map((item) => {
      const found = db.products.find((p) => p.id === item.productId || p.sku === item.sku);
      const variantMatch = found?.variants?.find((v) => v.label === item.variant);
      const unitPrice = variantMatch
        ? variantMatch.price
        : found
          ? found.price
          : Math.max(0, Number(item.price || 0));
      const qty = Math.max(1, Number(item.quantity || 1));
      return {
        productId: found?.id || item.productId || "custom",
        sku: found?.sku || item.sku || "CUSTOM",
        name: found?.name || String(item.name || "Furniture Item"),
        price: unitPrice,
        quantity: qty,
        variant: String(item.variant || "").trim(),
        customDimensions: String(item.customDimensions || "").trim()
      };
    });

    const total = normalizedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const orderNumber = `LIVO-${new Date().getFullYear()}-${String(1000 + db.orders.length + 1)}`;

    const order = {
      id: `ord-${Date.now()}`,
      orderNumber,
      customerName,
      phone,
      city: String(payload.city || "Bharatpur, Chitwan").trim(),
      deliveryZone: String(payload.deliveryZone || "Chitwan Valley").trim(),
      paymentMethod: String(payload.paymentMethod || "Cash on Delivery").trim(),
      notes: String(payload.notes || "").trim(),
      items: normalizedItems,
      total,
      status: "new",
      createdAt: new Date().toISOString()
    };

    db.orders.unshift(order);
    await writeDb(db);
    return jsonResponse(201, { ok: true, order });
  }

  if (normalizedMethod === "POST" && normalizedPath === "/api/auth/login") {
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");
    if (email !== ADMIN_EMAIL.toLowerCase() || password !== ADMIN_PASSWORD) {
      return jsonResponse(401, { error: "Invalid admin email or password." });
    }
    const token = createAuthToken(ADMIN_EMAIL);
    return jsonResponse(200, { ok: true, token, admin: { email: ADMIN_EMAIL, role: "admin" } });
  }

  if (normalizedMethod === "GET" && normalizedPath === "/api/auth/me") {
    const user = verifyAuthToken(headers.authorization || headers.Authorization);
    if (!user) return jsonResponse(401, { error: "Unauthorized" });
    return jsonResponse(200, { ok: true, admin: user });
  }

  if (normalizedPath.startsWith("/api/admin")) {
    const admin = verifyAuthToken(headers.authorization || headers.Authorization);
    if (!admin) return jsonResponse(401, { error: "Admin authentication required." });

    const db = await readDb();

    if (normalizedMethod === "GET" && normalizedPath === "/api/admin/overview") {
      const inventoryValue = db.products.reduce((s, p) => s + (p.price || 0) * (p.stockCount || 1), 0);
      return jsonResponse(200, {
        stats: {
          totalProducts: db.products.length,
          inStockProducts: db.products.filter((p) => p.inStock).length,
          totalCategories: db.categories.length,
          totalInquiries: db.inquiries.length,
          pendingInquiries: db.inquiries.filter((i) => i.status === "new").length,
          totalOrders: db.orders.length,
          pendingOrders: db.orders.filter((o) => o.status === "new").length,
          inventoryValue
        },
        storageMode: getStorageMode(),
        settings: db.settings,
        heroSlides: db.heroSlides,
        categories: buildCategoriesWithCounts(db),
        products: db.products,
        inquiries: db.inquiries,
        orders: db.orders,
        faqs: db.faqs || []
      });
    }

    if (normalizedMethod === "POST" && normalizedPath === "/api/admin/products") {
      try {
        const product = normalizeProductInput(body || {});
        if (db.products.some((p) => p.slug === product.slug)) {
          product.slug = `${product.slug}-${Date.now().toString().slice(-4)}`;
        }
        db.products.unshift(product);
        await writeDb(db);
        return jsonResponse(201, { ok: true, product });
      } catch (err) {
        return jsonResponse(400, { error: err.message });
      }
    }

    if (normalizedMethod === "PUT" && normalizedPath.startsWith("/api/admin/products/")) {
      const id = decodeURIComponent(normalizedPath.replace("/api/admin/products/", ""));
      const index = db.products.findIndex((p) => p.id === id);
      if (index === -1) return jsonResponse(404, { error: "Product not found" });
      try {
        db.products[index] = normalizeProductInput(body || {}, db.products[index]);
        await writeDb(db);
        return jsonResponse(200, { ok: true, product: db.products[index] });
      } catch (err) {
        return jsonResponse(400, { error: err.message });
      }
    }

    if (normalizedMethod === "DELETE" && normalizedPath.startsWith("/api/admin/products/")) {
      const id = decodeURIComponent(normalizedPath.replace("/api/admin/products/", ""));
      const before = db.products.length;
      db.products = db.products.filter((p) => p.id !== id);
      if (db.products.length === before) return jsonResponse(404, { error: "Product not found" });
      await writeDb(db);
      return jsonResponse(200, { ok: true });
    }

    if (normalizedMethod === "POST" && normalizedPath === "/api/admin/categories") {
      const name = String(body?.name || "").trim();
      if (!name) return jsonResponse(400, { error: "Category name is required." });
      const slug = slugify(body?.slug || name);
      if (db.categories.some((c) => c.slug === slug)) {
        return jsonResponse(400, { error: "Category slug already exists." });
      }
      const category = {
        id: `cat-${Date.now()}`,
        slug,
        name,
        description: String(body?.description || "").trim(),
        image: String(body?.image || db.products[0]?.image || "/images/livo-logo.webp").trim(),
        order: Number(body?.order || db.categories.length + 1)
      };
      db.categories.push(category);
      await writeDb(db);
      return jsonResponse(201, { ok: true, category });
    }

    if (normalizedMethod === "DELETE" && normalizedPath.startsWith("/api/admin/categories/")) {
      const id = decodeURIComponent(normalizedPath.replace("/api/admin/categories/", ""));
      db.categories = db.categories.filter((c) => c.id !== id && c.slug !== id);
      await writeDb(db);
      return jsonResponse(200, { ok: true });
    }

    if (normalizedMethod === "PUT" && normalizedPath === "/api/admin/hero") {
      if (!Array.isArray(body?.heroSlides) || body.heroSlides.length === 0) {
        return jsonResponse(400, { error: "Provide at least one hero slide." });
      }
      db.heroSlides = body.heroSlides;
      await writeDb(db);
      return jsonResponse(200, { ok: true, heroSlides: db.heroSlides });
    }

    if (normalizedMethod === "PUT" && normalizedPath === "/api/admin/settings") {
      db.settings = { ...db.settings, ...body, updatedAt: new Date().toISOString() };
      await writeDb(db);
      return jsonResponse(200, { ok: true, settings: db.settings });
    }

    if (normalizedMethod === "PATCH" && normalizedPath.startsWith("/api/admin/inquiries/")) {
      const id = decodeURIComponent(normalizedPath.replace("/api/admin/inquiries/", ""));
      const item = db.inquiries.find((i) => i.id === id);
      if (!item) return jsonResponse(404, { error: "Inquiry not found" });
      if (body?.status) item.status = String(body.status);
      await writeDb(db);
      return jsonResponse(200, { ok: true, inquiry: item });
    }

    if (normalizedMethod === "DELETE" && normalizedPath.startsWith("/api/admin/inquiries/")) {
      const id = decodeURIComponent(normalizedPath.replace("/api/admin/inquiries/", ""));
      db.inquiries = db.inquiries.filter((i) => i.id !== id);
      await writeDb(db);
      return jsonResponse(200, { ok: true });
    }

    if (normalizedMethod === "PATCH" && normalizedPath.startsWith("/api/admin/orders/")) {
      const id = decodeURIComponent(normalizedPath.replace("/api/admin/orders/", ""));
      const order = db.orders.find((o) => o.id === id);
      if (!order) return jsonResponse(404, { error: "Order not found" });
      if (body?.status) order.status = String(body.status);
      await writeDb(db);
      return jsonResponse(200, { ok: true, order });
    }

    if (normalizedMethod === "DELETE" && normalizedPath.startsWith("/api/admin/orders/")) {
      const id = decodeURIComponent(normalizedPath.replace("/api/admin/orders/", ""));
      db.orders = db.orders.filter((o) => o.id !== id);
      await writeDb(db);
      return jsonResponse(200, { ok: true });
    }

    if (normalizedMethod === "POST" && normalizedPath === "/api/admin/upload") {
      try {
        const url = await saveUploadedImage(body?.dataUrl, body?.filename || "furniture");
        return jsonResponse(201, { ok: true, url });
      } catch (err) {
        return jsonResponse(400, { error: err.message });
      }
    }

    if (normalizedMethod === "POST" && normalizedPath === "/api/admin/reset-demo") {
      const fresh = createSeedData();
      await writeDb(fresh);
      return jsonResponse(200, { ok: true, message: "Catalog restored from official PDFs." });
    }
  }

  return jsonResponse(404, { error: `Route not found: ${normalizedMethod} ${normalizedPath}` });
}
