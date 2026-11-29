const STORE_CONFIG = {
  brandName: "VOREX MART",
  tagline: "Smart Storefront + Partner & Affiliate Drops",
  notice:
    "VOREX MART Notice: Direct store picks & partner affiliate links; partner links may earn a commission at no extra cost."
};

const CATEGORIES = [
  { id: "all", label: "🔥 All Picks" },
  { id: "flash", label: "⚡ Flash Deals" },
  { id: "apparel", label: "👕 Apparel / ඇඳුම්" },
  { id: "perfume", label: "🧴 Perfume" },
  { id: "shoes", label: "👟 Shoes" },
  { id: "watch", label: "⌚ Watch" },
  { id: "essentials", label: "🧺 Necessary Items" },
  { id: "tech", label: "🎧 Tech & EDC" },
  { id: "home", label: "🖥️ Workspace" }
];

const INITIAL_ITEMS = [
  {
    id: "vm-101",
    title: "Breathable Micro-Mesh Performance Tee",
    listingType: "affiliate",
    merchant: "VOREX Partner",
    category: "apparel",
    sizes: ["S", "M", "L", "XL"],
    flash: true,
    price: 14.99,
    compareAt: 29.99,
    currency: "USD",
    discount: "-50%",
    coupon: "VOREX10",
    rating: 4.8,
    orders: "4.2K+ sold",
    shipping: "Free shipping",
    image:
      "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80",
    affiliateUrl: "https://www.aliexpress.com/item/1005000001.html",
    clicks: 0
  },
  {
    id: "vm-102",
    title: "Woody Citrus Eau De Parfum Spray (100ml)",
    listingType: "shop",
    merchant: "VOREX Mart Direct",
    category: "perfume",
    sizes: [],
    flash: true,
    price: 4850,
    compareAt: 6500,
    currency: "LKR",
    discount: "-25%",
    coupon: "",
    rating: 4.9,
    orders: "1.8K+ sold",
    shipping: "Islandwide delivery",
    image:
      "https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=600&q=80",
    affiliateUrl: "https://example.com/vortex-perfume-102",
    clicks: 0
  },
  {
    id: "vm-103",
    title: "Air Cushion Everyday Running Sneakers",
    listingType: "affiliate",
    merchant: "Partner Footwear",
    category: "shoes",
    sizes: ["40", "41", "42", "43", "44"],
    flash: true,
    price: 22.5,
    compareAt: 44.0,
    currency: "USD",
    discount: "-49%",
    coupon: "RUN20",
    rating: 4.7,
    orders: "5.1K+ sold",
    shipping: "Fast delivery",
    image:
      "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=80",
    affiliateUrl: "https://www.aliexpress.com/item/1005000006.html",
    clicks: 0
  },
  {
    id: "vm-104",
    title: "Minimalist Steel Quartz Wristwatch",
    listingType: "shop",
    merchant: "VOREX Mart Direct",
    category: "watch",
    sizes: [],
    flash: false,
    price: 5900,
    compareAt: 7800,
    currency: "LKR",
    discount: "-24%",
    coupon: "",
    rating: 4.8,
    orders: "2.6K+ sold",
    shipping: "Free delivery",
    image:
      "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80",
    affiliateUrl: "https://example.com/vortex-watch-104",
    clicks: 0
  },
  {
    id: "vm-105",
    title: "Daily Travel & Home Essentials Organizer Pack",
    listingType: "shop",
    merchant: "VOREX Mart Direct",
    category: "essentials",
    sizes: [],
    flash: false,
    price: 2450,
    compareAt: 3200,
    currency: "LKR",
    discount: "-23%",
    coupon: "",
    rating: 4.7,
    orders: "1.9K+ sold",
    shipping: "In stock",
    image:
      "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=600&q=80",
    affiliateUrl: "https://example.com/vortex-essentials-105",
    clicks: 0
  },
  {
    id: "vm-106",
    title: "10000mAh Magnetic Wireless PD Power Bank",
    listingType: "affiliate",
    merchant: "Tech Partner",
    category: "tech",
    sizes: [],
    flash: true,
    price: 19.5,
    compareAt: 38.0,
    currency: "USD",
    discount: "-49%",
    coupon: "",
    rating: 4.7,
    orders: "8.9K+ sold",
    shipping: "Fast delivery",
    image:
      "https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=600&q=80",
    affiliateUrl: "https://www.aliexpress.com/item/1005000002.html",
    clicks: 0
  },
  {
    id: "vm-107",
    title: "CNC Aluminum Desk Cable & Gear Dock",
    listingType: "affiliate",
    merchant: "Workspace Partner",
    category: "home",
    sizes: [],
    flash: false,
    price: 9.8,
    compareAt: 16.5,
    currency: "USD",
    discount: "-41%",
    coupon: "",
    rating: 4.6,
    orders: "1.7K+ sold",
    shipping: "Free over $10",
    image:
      "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=600&q=80",
    affiliateUrl: "https://www.aliexpress.com/item/1005000003.html",
    clicks: 0
  }
];

module.exports = { STORE_CONFIG, CATEGORIES, INITIAL_ITEMS };
