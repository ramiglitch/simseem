#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

const BASE = "https://www.simseem.com";
const delayMs = Math.max(300, Number(process.env.SIMSEEM_IMPORT_DELAY_MS || 700));
const dryRun = process.argv.includes("--dry-run");
const noDetails = process.argv.includes("--no-details");
const reportPath = path.resolve(process.env.SIMSEEM_IMPORT_REPORT || "reports/simseem-import-report.json");
const checkpointPath = path.resolve(process.env.SIMSEEM_IMPORT_CHECKPOINT || "reports/simseem-import-progress.json");
const resume = process.argv.includes("--resume");
const categories = [
  ["Littérature algérienne", "litterature-algerienne", "/litt-ratures-nouvelles", 10],
  ["Littérature étrangère", "litterature-etrangere", "/litt-rature-trang-re", 20],
  ["Bien-être et vie pratique", "bien-etre-et-vie-pratique", "/bien%C3%AAtreetviepratique", 30],
  ["Essais et témoignages", "essais-et-temoignages", "/essais-t-moignages", 40],
  ["Jeunesse", "jeunesse", "/jeunesse", 50],
  ["Books in English", "books-in-english", "/books-in-english", 60],
  ["Livres universitaires", "livres-universitaires", "/livres-universitaires", 70],
];
const requestedPages = [
  { url: "/catalogue", collection: "catalogue" },
  { url: "/nouveaut-s", collection: "new" },
  ...categories.map(([name, slug, url]) => ({ url, categorySlug: slug, collection: name })),
  // The bare /livres-en-arabe route is the source site's A propos page.
  { url: "/livres-en-arabe-1", categorySlug: "livres-en-arabe", collection: "Livres en arabe" },
];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const slugify = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "book";
const bookSlug = (title, url) => `${slugify(title)}-${sha(url).slice(0, 8)}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let checkpoint = { version: 1, source: BASE, listing_done: [], records: [], details: {} };
async function saveCheckpoint() {
  checkpoint.updated_at = new Date().toISOString();
  await mkdir(path.dirname(checkpointPath), { recursive: true });
  const tempPath = `${checkpointPath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(checkpoint, null, 2)}\n`, "utf8");
  await rename(tempPath, checkpointPath);
}
const report = {
  source: BASE, started_at: new Date().toISOString(), mode: dryRun ? "dry-run" : "import",
  discovered: 0, imported: 0, dry_run_ready: 0, duplicated: 0, incomplete: 0, missing_covers: 0,
  categories_imported: 0, inaccessible_pages: [], products_missing_required_fields: [], products: [],
};

function parsePrice(text = "") {
  const match = text.match(/(?:prix\s*)?([\d\s\u00a0\u202f.,]+)\s*(?:DA|DZD)\b/i);
  if (!match) return null;
  const value = Number(match[1].replace(/[\s\u00a0\u202f]/g, "").replace(/,(?=\d{1,2}$)/, ".").replace(/\.(?=\d{3}(?:\D|$))/g, ""));
  return Number.isFinite(value) ? Math.round(value) : null;
}

function authorTitle(value = "") {
  const text = value.replace(/\s+/g, " ").trim();
  const pair = text.match(/^(.+?)\s+[—–-]\s+(.+)$/u);
  return pair ? { author: pair[1].trim(), title: pair[2].trim() } : { author: null, title: text || null };
}

function dateValue(value) {
  if (!value) return null;
  let match = value.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (match) {
    const date = new Date(`${match[0]}T00:00:00Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === match[0] ? match[0] : null;
  }
  match = value.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (match) {
    const iso = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
    const date = new Date(`${iso}T00:00:00Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === iso ? iso : null;
  }
  return null;
}

async function listPages(page, startUrl, context) {
  const queue = [startUrl], visited = new Set(), cards = [];
  while (queue.length) {
    const url = queue.shift();
    if (!url || visited.has(url)) continue;
    visited.add(url);
    try {
      const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(900);
      if (!response?.ok()) throw new Error(`HTTP ${response?.status() ?? "no response"}`);
      const bodyText = await page.locator("body").innerText();
      if (/access denied|page not found|page is unavailable/i.test(bodyText.slice(0, 1800))) throw new Error("Page reports unavailable content.");
      // Catalogue uses an incremental Wix "Voir plus" control.
      for (let i = 0; i < 100; i += 1) {
        const before = await page.locator('a[href*="/product-page/"]').count();
        const more = page.getByRole("button", { name: /voir plus|show more|load more/i }).first();
        if (!(await more.count())) break;
        await more.click({ timeout: 2500 }).catch(() => {});
        await page.waitForTimeout(750);
        if (await page.locator('a[href*="/product-page/"]').count() <= before) break;
      }
      const extracted = await page.locator('a[href*="/product-page/"]').evaluateAll((anchors) => anchors.map((anchor) => {
        let card = null, node = anchor;
        for (let depth = 0; node && depth < 9 && node !== document.body; depth += 1, node = node.parentElement) {
          if (node.querySelectorAll('a[href*="/product-page/"]').length > 1) break;
          const text = node.innerText || "";
          if (/\b(?:DA|DZD)\b|rupture de stock|ajouter au panier/i.test(text) && node.querySelector("img")) card = node;
        }
        card ||= anchor.parentElement;
        const text = (card?.innerText || anchor.innerText || "").replace(/\s+/g, " ").trim();
        const titleNode = card?.querySelector('[data-hook*="product-title"], [data-hook*="product-name"], h2, h3, [class*="product-title"]');
        const rawTitle = (titleNode?.textContent || anchor.getAttribute("aria-label") || anchor.textContent || "").replace(/\s+/g, " ").trim();
        const img = [...(card?.querySelectorAll("img") || [])].find((image) => (image.naturalWidth || image.width || 0) >= 50);
        return {
          href: new URL(anchor.getAttribute("href"), location.href).href.split("?")[0].replace(/\/$/, ""),
          rawTitle, text,
          imageUrl: img?.currentSrc || img?.getAttribute("data-src") || img?.getAttribute("src") || null,
          availabilityText: /rupture de stock/i.test(text) ? "Rupture de stock" : /ajouter au panier/i.test(text) ? "Ajouter au panier" : null,
        };
      }));
      cards.push(...extracted.map((item) => ({ ...item, ...context })));
      const nextUrls = await page.locator("a").evaluateAll((links) => links
        .filter((link) => /^\s*\d+\s*$/.test(link.textContent || "") || /page|pagination/i.test(link.getAttribute("aria-label") || ""))
        .map((link) => link.href).filter(Boolean));
      for (const next of nextUrls) {
        const target = new URL(next);
        if (target.hostname === new URL(BASE).hostname && target.pathname === new URL(url).pathname && !visited.has(target.href)) queue.push(target.href);
      }
    } catch (error) {
      report.inaccessible_pages.push({ url, section: context.collection, reason: error instanceof Error ? error.message : String(error) });
    }
    await sleep(delayMs);
  }
  return cards;
}

async function detail(page, product) {
  try {
    const response = await page.goto(product.href, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(350);
    if (!response?.ok()) throw new Error(`HTTP ${response?.status() ?? "no response"}`);
    return await page.evaluate(() => {
      const text = document.body.innerText || "";
      const clean = (value) => value?.replace(/\s+/g, " ").trim() || null;
      const match = (expression) => clean(text.match(expression)?.[1]);
      const title = clean(document.querySelector('[data-hook="product-title"], h1')?.textContent);
      const description = clean(document.querySelector('[data-hook="product-description"], [data-hook*="description"], [class*="product-description"]')?.textContent);
      const images = [...document.querySelectorAll("img")].map((img) => img.currentSrc || img.getAttribute("data-src") || img.src).filter(Boolean);
      const imageUrl = images.find((src) => /wixstatic|parastorage|static/i.test(src));
      return {
        title, description, imageUrl,
        author: match(/(?:auteur|author)\s*[:：]?\s*([^\n]+)/i),
        publisher: match(/(?:éditeur|publisher)\s*[:：]?\s*([^\n]+)/i),
        isbn: match(/ISBN\s*[:：]?\s*([\dXx-]+)/i),
        pageCount: Number(match(/(?:pages|nombre de pages)\s*[:：]?\s*(\d+)/i)) || null,
        publicationDate: match(/(?:date de publication|publication)\s*[:：]?\s*([^\n]+)/i),
        availabilityText: /rupture de stock|épuisé|out of stock/i.test(text) ? "Rupture de stock" : /ajouter au panier|add to cart/i.test(text) ? "Ajouter au panier" : null,
      };
    });
  } catch (error) {
    report.inaccessible_pages.push({ url: product.href, section: "product detail", reason: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

async function uploadCover(supabase, page, src, productId, slug, prior) {
  if (prior?.cover_storage_path) return { path: prior.cover_storage_path, url: supabase.storage.from("book-covers").getPublicUrl(prior.cover_storage_path).data.publicUrl };
  if (prior?.cover_image_url) return { path: null, url: prior.cover_image_url };
  if (!src) return { path: null, url: null };
  try {
    const response = await page.request.get(src, { timeout: 20000 });
    if (!response.ok()) return { path: null, url: null };
    const type = (response.headers()["content-type"] || "").split(";")[0].toLowerCase();
    const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" })[type];
    if (!ext) return { path: null, url: null };
    const objectPath = `products/${productId}/${slug}.${ext}`;
    const { error } = await supabase.storage.from("book-covers").upload(objectPath, await response.body(), { contentType: type, upsert: true, cacheControl: "3600" });
    if (error) throw error;
    return { path: objectPath, url: supabase.storage.from("book-covers").getPublicUrl(objectPath).data.publicUrl };
  } catch (error) {
    return { path: null, url: null, uploadError: error instanceof Error ? error.message : String(error) };
  }
}

async function main() {
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!dryRun && (!projectUrl || !serviceKey)) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY), or pass --dry-run.");
  const supabase = dryRun ? null : createClient(projectUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ locale: "fr-FR", userAgent: "SimseemCatalogueImporter/1.0 (public catalogue import)" });
  const categoryIds = new Map(), existing = new Map(), existingSlugs = new Set();
  try {
    if (resume) {
      try {
        const saved = JSON.parse(await readFile(checkpointPath, "utf8"));
        if (saved.version === 1 && saved.source === BASE) checkpoint = { ...checkpoint, ...saved };
        else throw new Error("Checkpoint version or source does not match this importer.");
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
    if (supabase) {
      const { data: oldCategories, error: readCategoriesError } = await supabase.from("categories").select("id,name,slug,description,image_url,display_order,is_active");
      if (readCategoriesError) throw readCategoriesError;
      for (const [name, slug, , display_order] of categories) {
        const old = oldCategories.find((entry) => entry.slug === slug);
        if (old) {
          categoryIds.set(slug, old.id);
          continue;
        }
        const { data, error } = await supabase.from("categories").insert({ name, slug, display_order }).select("id").single();
        if (error) {
          if (error.code !== "23505") throw error;
          const { data: found, error: lookupError } = await supabase.from("categories").select("id").eq("slug", slug).single();
          if (lookupError) throw lookupError;
          categoryIds.set(slug, found.id);
          continue;
        }
        categoryIds.set(slug, data.id);
        report.categories_imported += 1;
      }
      const arabicCategory = oldCategories.find((entry) => entry.slug === "livres-en-arabe");
      if (arabicCategory) categoryIds.set("livres-en-arabe", arabicCategory.id);
      // Arabic is only inserted if an accessible listing was found.
      const { data: oldProducts, error: readProductsError } = await supabase.from("products").select("id,slug,source_url,cover_storage_path,cover_image_url");
      if (readProductsError) throw readProductsError;
      for (const record of oldProducts) {
        existingSlugs.add(record.slug);
        if (record.source_url) existing.set(record.source_url.split("?")[0].replace(/\/$/, ""), record);
      }
    }

    const gathered = [...(checkpoint.records || [])];
    for (const request of requestedPages) {
      if (checkpoint.listing_done.includes(request.url)) continue;
      const context = { collection: request.collection, categorySlug: request.categorySlug || null, isNew: request.collection === "new" };
      const before = report.inaccessible_pages.length;
      const results = await listPages(page, new URL(request.url, BASE).href, context);
      if (request.categorySlug === "livres-en-arabe" && results.length && supabase && !categoryIds.has("livres-en-arabe")) {
        const { data: foundCategory, error } = await supabase.from("categories").insert({ name: "Livres en arabe", slug: "livres-en-arabe", display_order: 80 }).select("id").single();
        if (error) {
          if (error.code !== "23505") throw error;
          const { data: existingCategory, error: lookupError } = await supabase.from("categories").select("id").eq("slug", "livres-en-arabe").single();
          if (lookupError) throw lookupError;
          categoryIds.set("livres-en-arabe", existingCategory.id);
        } else {
          categoryIds.set("livres-en-arabe", foundCategory.id);
          report.categories_imported += 1;
        }
      }
      if (report.inaccessible_pages.length === before && !results.length && request.categorySlug === "livres-en-arabe") {
        report.inaccessible_pages.push({ url: new URL(request.url, BASE).href, section: request.collection, reason: "No public product listings were found on this page." });
      }
      const byHref = new Map(gathered.map((item) => [item.href, item]));
      for (const item of results) {
        const previous = byHref.get(item.href);
        if (previous) {
          previous.isNew ||= item.isNew;
          previous.categorySlug ||= item.categorySlug;
        } else {
          byHref.set(item.href, item);
        }
      }
      gathered.splice(0, gathered.length, ...byHref.values());
      checkpoint.records = gathered;
      if (report.inaccessible_pages.length === before) checkpoint.listing_done.push(request.url);
      await saveCheckpoint();
    }

    const unique = new Map();
    for (const item of gathered) {
      const key = item.href;
      if (unique.has(key)) {
        report.duplicated += 1;
        const previous = unique.get(key);
        previous.isNew ||= item.isNew;
        previous.categorySlug ||= item.categorySlug;
      } else unique.set(key, { ...item });
    }
    const records = [...unique.values()];
    report.discovered = records.length;
    if (!noDetails) {
      for (const record of records) {
        const fields = checkpoint.details[record.href] || await detail(page, record);
        if (fields) {
          Object.assign(record, fields);
          checkpoint.details[record.href] = fields;
        }
        await saveCheckpoint();
        await sleep(delayMs);
      }
    }

    let featured = 0;
    for (const item of records) {
      const parsed = authorTitle(item.title || item.rawTitle);
      const title = item.title || parsed.title;
      const author = item.author || parsed.author;
      const sourceAvailability = item.availabilityText || "";
      const availability = /rupture|épuisé|out of stock/i.test(sourceAvailability) ? "out_of_stock" : /ajouter au panier|add to cart/i.test(sourceAvailability) ? "available" : "unavailable";
      const price = parsePrice(item.text || "");
      if (!title) {
        report.incomplete += 1;
        report.products_missing_required_fields.push({ url: item.href, missing: ["title"] });
        continue;
      }
      const sourceUrl = item.href.split("?")[0].replace(/\/$/, "");
      const prior = existing.get(sourceUrl);
      const slug = prior?.slug || bookSlug(title, sourceUrl);
      if (prior) {
        report.duplicated += 1;
        if (!prior.cover_storage_path && !prior.cover_image_url && item.imageUrl && supabase) {
          const cover = await uploadCover(supabase, page, item.imageUrl, prior.id, prior.slug, prior);
          if (cover.url) {
            const { error } = await supabase.from("products").update({ cover_image_url: cover.url, cover_storage_path: cover.path }).eq("id", prior.id).is("cover_image_url", null).is("cover_storage_path", null);
            if (error) throw new Error(`Cover retry failed for "${title}": ${error.message}`);
            prior.cover_image_url = cover.url;
            prior.cover_storage_path = cover.path;
          } else {
            report.missing_covers += 1;
          }
          if (cover.uploadError) report.inaccessible_pages.push({ url: item.imageUrl, section: "cover image", reason: cover.uploadError });
        }
        continue;
      }
      if (existingSlugs.has(slug)) {
        report.duplicated += 1;
        continue;
      }
      const productId = randomUUID();
      const cover = supabase ? await uploadCover(supabase, page, item.imageUrl, productId, slug, null) : { path: null, url: item.imageUrl || null };
      const product = {
        id: productId, title, slug, author: author || null, description: item.description || null,
        price, cover_image_url: cover.url, cover_storage_path: cover.path || prior?.cover_storage_path || null,
        isbn: item.isbn || null, publication_date: dateValue(item.publicationDate),
        page_count: item.pageCount || null, publisher: item.publisher || null,
        category_id: item.categorySlug ? categoryIds.get(item.categorySlug) || null : null,
        stock_quantity: prior?.stock_quantity ?? (availability === "out_of_stock" ? 0 : null),
        availability, source_url: item.href, is_active: prior?.is_active ?? true,
        is_published: prior?.is_published ?? true, is_demo: false, is_new: Boolean(item.isNew),
        is_featured: Boolean(item.isNew && featured < 8),
      };
      if (product.is_featured) featured += 1;
      const missing = ["author", "description", "price", "isbn", "publisher", "publication_date", "page_count", "cover_image_url", "stock_quantity"]
        .filter((field) => product[field] === null || product[field] === undefined);
      if (missing.length) {
        report.incomplete += 1;
        report.products_missing_required_fields.push({ url: item.href, title, missing });
      }
      if (!product.cover_image_url) report.missing_covers += 1;
      if (cover.uploadError) report.inaccessible_pages.push({ url: item.imageUrl, section: "cover image", reason: cover.uploadError });
      if (supabase) {
        const { error } = await supabase.from("products").insert(product);
        if (error) {
          if (cover.path) {
            try { await supabase.storage.from("book-covers").remove([cover.path]); } catch {}
          }
          if (error.code === "23505") {
            report.duplicated += 1;
            continue;
          }
          throw new Error(`Import failed for "${title}": ${error.message}`);
        }
        existing.set(sourceUrl, { id: productId, slug, source_url: sourceUrl, cover_storage_path: cover.path, cover_image_url: cover.url });
        existingSlugs.add(slug);
      }
      if (dryRun) report.dry_run_ready += 1;
      else report.imported += 1;
      report.products.push({ title, slug, source_url: item.href, category_slug: item.categorySlug, availability, missing, cover_storage_path: product.cover_storage_path });
      await sleep(150);
    }
  } finally {
    await browser.close();
  }
  report.finished_at = new Date().toISOString();
  report.listing_pages_completed = checkpoint.listing_done.length;
  report.detail_pages_completed = Object.keys(checkpoint.details).length;
  report.checkpoint_path = checkpointPath;
  await saveCheckpoint();
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ ...report, products: `[${report.products.length} rows in report]` }, null, 2));
  console.log(`Report saved to ${reportPath}`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
