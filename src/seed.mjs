import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CATALOGUE_JSON_PATH = path.join(__dirname, "catalogue-data.json");

function loadCatalogueData() {
  try {
    const raw = fs.readFileSync(CATALOGUE_JSON_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.products) && parsed.products.length > 0) {
      return parsed;
    }
  } catch (err) {
    console.warn("Catalogue data not loaded yet:", err?.message || err);
  }
  return { categories: [], products: [] };
}

function buildHeroSlideFromProduct(p, fallbackTitle, badge, catLabel) {
  return {
    id: `hero-${p.category}`,
    productId: p.id,
    productSlug: p.slug,
    category: p.category,
    categoryLabel: catLabel,
    sku: p.sku,
    price: p.price,
    originalPrice: p.originalPrice,
    badge,
    title: fallbackTitle || p.name,
    subtitle: p.shortDescription || p.description,
    ctaText: "Inspect in 3D",
    secondaryCtaText: `Shop ${catLabel}`,
    image: p.image,
    alt: `${p.name} — 3D Showcase | Livo Furniture Nepal (10% OFF)`
  };
}

export function createSeedData() {
  const now = new Date().toISOString();
  const catalogue = loadCatalogueData();

  const pickBest = (cat) =>
    catalogue.products.find((p) => p.category === cat && p.price > 0) ||
    catalogue.products.find((p) => p.category === cat);

  const heroSpecs = [
    ["sofas", "Signature Luxury Sofas — 10% OFF", "Flat 10% OFF · Sofa Collection", "Sofas"],
    ["dining", "Elegant Dining Sets for Modern Homes", "Flat 10% OFF · Dining Collection", "Dining"],
    ["mattresses", "Orthopedic, Latex & Spring Mattresses", "Flat 10% OFF · Up to 10-Yr Warranty", "Mattresses"],
    ["steel", "Heavy-Gauge Steel Almirahs & Lockers", "Flat 10% OFF · Livo Steel Series", "Steel Storage"],
    ["decor", "Modern Geometric Vase & Plant Stands", "Flat 10% OFF · Home Decor", "Plant Stands"],
    ["home-office", "Tables, Beds & Executive Office Chairs", "Flat 10% OFF · Home & Office", "Home & Office"]
  ];

  const heroSlides = heroSpecs
    .map(([cat, title, badge, label]) => {
      const p = pickBest(cat);
      return p ? buildHeroSlideFromProduct(p, title, badge, label) : null;
    })
    .filter(Boolean);

  return {
    settings: {
      brandName: "Livo Furniture",
      tagline: "Better Spaces. Better Living.",
      logoUrl: "/images/livo-logo.webp",
      logoPngUrl: "/images/livo-logo.png",
      discountPercent: 10,
      announcement: "Flat 10% OFF Every Catalogue Product · Bharatpur, Chitwan Showroom · All-Nepal Delivery",
      phone: "+977 9855079612",
      whatsapp: "9779855079612",
      email: "contact@livofurniture.com",
      address: "Bhagwati Tole 04, Bharatpur, Chitwan, Nepal",
      landmark: "5 mins from Narayangarh Chowk · Free Customer Parking",
      hours: "Sun–Fri: 9:30 AM – 7:30 PM",
      facebookUrl: "https://www.facebook.com/profile.php?id=61591801259123",
      instagramUrl: "https://www.instagram.com/livofurniture",
      siteUrl: "https://www.livofurniture.com",
      seoTitle: "Livo Furniture Nepal | Flat 10% OFF Sofas, Dining Sets, Mattresses, Steel Almirahs & Home Furniture",
      seoDescription:
        "Shop the official Livo Furniture Nepal catalogue with flat 10% OFF every product and interactive 3D view. Luxury sofas, dining sets, orthopedic mattresses, steel almirahs, plant stands & office furniture from Bharatpur, Chitwan with all-Nepal delivery.",
      updatedAt: now
    },

    heroSlides,
    categories: catalogue.categories,
    products: catalogue.products,

    faqs: [
      {
        id: "faq-1",
        question: "Is the 10% discount valid on every product in the Livo Furniture catalogue?",
        answer:
          "Yes! Every product listed across our Sofas, Dining Sets, Mattresses, Steel Almirahs, Vase & Plant Stands, and Home & Office catalogues automatically includes a flat 10% discount off official MRP."
      },
      {
        id: "faq-2",
        question: "Are the photos on this website from the actual Livo Furniture catalogue?",
        answer:
          "Yes. Every single image on this website is extracted directly from our official Livo Furniture product catalogues, presented with an interactive 3D View so you can inspect every design closely."
      },
      {
        id: "faq-3",
        question: "Do you deliver outside Bharatpur & Chitwan?",
        answer:
          "Yes. Showroom pickup at Bhagwati Tole 04, Bharatpur is free, Chitwan Valley delivery is fast and safe, and we ship nationwide to Kathmandu, Pokhara, Butwal, Hetauda, Birgunj, and across Nepal."
      },
      {
        id: "faq-4",
        question: "Can I order custom sizes or different fabric colours?",
        answer:
          "Yes! Sofas, mattresses, and many furniture pieces can be customized in dimensions and upholstery colour. Tap WhatsApp on any product or submit the quick inquiry form with the model code."
      }
    ],

    inquiries: [
      {
        id: "inq-1001",
        name: "Ramesh Poudel",
        phone: "+977 9845012345",
        city: "Bharatpur-11, Chitwan",
        roomType: "Living Room",
        furnitureType: "Sofa Model LF-008 (Custom Colour)",
        dimensions: "Standard 3+2+1",
        notes: "Interested in 10% off catalogue pricing with beige fabric.",
        status: "new",
        createdAt: now
      }
    ],

    orders: []
  };
}
