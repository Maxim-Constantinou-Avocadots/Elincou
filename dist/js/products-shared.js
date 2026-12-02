// Shared by the catalogue (/products/) and every product page (/products/<slug>/).
// Pages render first from the snapshot embedded at build time, then refresh from the live
// "Products" CMS collection, so edits made in the Wix dashboard show without a republish.
import { queryDataItems } from "/js/wix/wix-cms.js";

export const COLLECTION = "Products";

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

// wix:image://v1/<mediaId>/<name>#originWidth=..  →  a resized Wix CDN URL. Plain URLs pass through.
export function imageUrl(src, width = 900, height = width) {
  if (!src) return "";
  const match = /^wix:image:\/\/v1\/([^/#]+)/.exec(src);
  if (!match) return src;
  const id = match[1];
  // Asking for the image at (or above) its own size: serve the original file untouched, so it isn't
  // resampled and re-compressed by the CDN.
  const { width: ow, height: oh } = imageSize(src);
  if (/originWidth=/.test(src) && width >= ow && height >= oh) return `https://static.wixstatic.com/media/${id}`;
  return `https://static.wixstatic.com/media/${id}/v1/fit/w_${width},h_${height},q_95/${id}`;
}

export function imageSize(src) {
  const w = /originWidth=(\d+)/.exec(src || "");
  const h = /originHeight=(\d+)/.exec(src || "");
  return w && h ? { width: +w[1], height: +h[1] } : { width: 900, height: 840 };
}

export const pad = (n) => String(n).padStart(2, "0");
export const productHref = (slug) => `/products/${slug}/index.html`;

export const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
export const PLACEHOLDER = '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#el-symbol-art"></use></svg>';

/** Catalogue / related card. `built` is false for products added in the CMS after the last build. */
export function cardHTML(product, index, built = true, headingLevel = 3) {
  const tags = [product.discipline, product.installation].filter(Boolean)
    .map((tag) => `<span>${esc(tag)}</span>`).join("");
  const art = product.mainImage
    ? `<img src="${esc(imageUrl(product.mainImage, 700, 620))}" alt="" loading="lazy" width="700" height="620">`
    : PLACEHOLDER;
  const link = built
    ? `<a href="${productHref(product.slug)}" aria-label="Explore instrument: ${esc(product.title)}" class="catalogue-card__cta">Explore instrument <span class="catalogue-card__arrow" aria-hidden="true">${ARROW}</span></a>`
    : `<a href="/contact-us/index.html" aria-label="Enquire about ${esc(product.title)}" class="catalogue-card__cta">Enquire about this instrument <span class="catalogue-card__arrow" aria-hidden="true">${ARROW}</span></a>`;
  return `<article class="catalogue-card">
    <div class="catalogue-card__art"><span class="catalogue-card__idx" aria-hidden="true">P.${pad(index)}</span>${art}</div>
    <div class="catalogue-card__body">
      ${tags ? `<div class="catalogue-card__tags">${tags}</div>` : ""}
      <h${headingLevel}>${esc(product.title)}</h${headingLevel}>
      ${product.cardDescription ? `<p>${esc(product.cardDescription)}</p>` : ""}
      ${link}
    </div>
  </article>`;
}

const CARD_FIELDS = ["title", "slug", "discipline", "installation", "cardDescription", "mainImage", "sortOrder"];
export const slim = (p) => Object.fromEntries(CARD_FIELDS.map((key) => [key, p[key] ?? ""]));

/** Every product, catalogue order. Pages through the collection (100 per request). */
export async function fetchProducts() {
  const all = [];
  let cursor;
  do {
    const page = await queryDataItems(COLLECTION, {
      sort: [{ fieldName: "sortOrder", order: "ASC" }],
      limit: 100,
      cursor,
    });
    all.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return all.filter((p) => p.title && p.slug);
}

/** One product by slug, with its related products expanded. */
export async function fetchProduct(slug) {
  const { items } = await queryDataItems(COLLECTION, {
    filter: { slug },
    limit: 1,
    includeReferences: [{ field: "relatedProducts", limit: 12 }],
  });
  return items[0] || null;
}

/** Stable comparison of the fields a page renders, so a refresh only redraws on a real change. */
export function sameContent(a, b, keys) {
  return keys.every((key) => JSON.stringify(a?.[key] ?? null) === JSON.stringify(b?.[key] ?? null));
}
