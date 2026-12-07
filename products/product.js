// Product page — renders every section from the product's data and leaves out anything the product
// doesn't have. First paint comes from the snapshot embedded at build time; the live CMS item then
// replaces it if it was edited in the Wix dashboard since.
import {
  esc, imageUrl, imageSize, pad, cardHTML, productHref, fetchProduct, slim, sameContent, ARROW, PLACEHOLDER,
} from "/js/products-shared.js?v=20261202-6";
import { getForm } from "/js/wix/wix-forms.js";
import { toSubmissionValues, createSubmission } from "/js/wix/wix-forms-submissions.js";
import { errorsForField, mapSubmissionErrors } from "/js/wix/wix-form-validate.js";
import * as read from "/js/wix/wix-form-schema-utils.js";
import { WIX_FORMS } from "/js/wix/wix-forms.config.js";

const RENDERED = ["title", "discipline", "installation", "manufacturer", "manufacturerLogo", "manufacturerUrl",
  "intro", "overview", "mainImage", "gallery", "specifications", "highlights", "youtubeUrl", "videoUrl", "related"];
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const root = document.getElementById("product");
const snapshot = JSON.parse(document.getElementById("product-data").textContent);
const built = new Set(snapshot.built);
let product = snapshot.product;
let cleanup = [];

const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
  print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>',
};

// ---------- data helpers ----------

const images = (p) => {
  const list = (p.gallery || []).filter((g) => g && g.src && (!g.type || g.type === "image")).map((g) => g.src);
  if (p.mainImage && !list.includes(p.mainImage)) list.unshift(p.mainImage);
  return list;
};

function youtubeId(url) {
  const m = /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(url || "");
  return m ? m[1] : "";
}

/**
 * Series products list their models in a "Models" row and write values as "Model: value" lines.
 * Two optional rows in the same format describe each model on its card instead of in the table:
 * "Tagline" (one line on what the model is) and "Best for" (who it suits).
 */
const META = { tagline: /^(tagline|summary)$/i, bestFor: /^best\s*for$/i };
const same = (v) => String(v).toLowerCase().replace(/\s+/g, "");

function seriesOf(specs) {
  const modelsRow = specs.find((s) => /^models?$/i.test(s.label.trim()));
  if (!modelsRow) return null;
  const models = modelsRow.value.split(/,|\n/).map((m) => m.trim()).filter(Boolean);
  if (models.length < 2) return null;
  const key = (m) => m.toLowerCase().replace(/[^a-z0-9]/g, "");
  const meta = { tagline: {}, bestFor: {} };
  const rows = [];
  for (const s of specs) {
    if (s === modelsRow) continue;
    const lines = s.value.split("\n").map((l) => l.trim()).filter(Boolean);
    let byModel = {};
    for (const line of lines) {
      const m = /^([^:]+):\s*(.*)$/.exec(line);
      const model = m && models.find((name) => key(name) === key(m[1]));
      if (!model) { byModel = null; break; }
      byModel[model] = m[2];
    }
    const metaKey = byModel && Object.keys(META).find((k) => META[k].test(s.label.trim()));
    if (metaKey) { meta[metaKey] = byModel; continue; }
    if (!byModel) { rows.push({ label: s.label, value: s.value, differs: false }); continue; }
    const values = models.map((m) => byModel[m] ?? "");
    rows.push({ label: s.label, values, differs: new Set(values.map(same)).size > 1 });
  }
  return { models, rows, meta };
}

const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// The model the visitor picked (by name, so it survives a re-render with fresh CMS data). "" = none.
let pickedModel = (() => {
  const wanted = new URLSearchParams(location.search).get("model");
  const series = seriesOf((snapshot.product.specifications || []).filter((s) => s && s.label && s.value));
  return (wanted && series && series.models.find((m) => slugOf(m) === wanted)) || "";
})();

const lines = (value) => esc(value).split("\n").map((l) => `<span>${l}</span>`).join("");

// ---------- section templates ----------

function heroHTML(p) {
  const heroImage = p.mainImage || images(p)[0];
  const chip = [p.discipline, p.installation].filter(Boolean).join(" · ");
  const maker = p.manufacturer
    ? `<div class="ip-maker">${p.manufacturerLogo ? `<img src="${esc(imageUrl(p.manufacturerLogo, 260, 90))}" alt="${esc(p.manufacturer)}" height="28">` : `<span class="ip-maker__name">${esc(p.manufacturer)}</span>`}<span class="ip-maker__by">Manufacturer</span></div>`
    : "";
  const main = heroImage
    ? `<img class="ip-stage__img" src="${esc(imageUrl(heroImage, 1600, 1600))}" alt="${esc(p.title)}" width="${imageSize(heroImage).width}" height="${imageSize(heroImage).height}" fetchpriority="high">`
    : `<div class="ip-stage__empty">${PLACEHOLDER}</div>`;
  const video = p.youtubeUrl || p.videoUrl;
  return `
  <nav class="ip-crumbs" aria-label="Breadcrumb"><ol>
    <li><a href="/products/index.html">Products</a></li>
    ${p.discipline ? `<li><a href="/products/index.html?discipline=${encodeURIComponent(p.discipline)}#instruments">${esc(p.discipline)}</a></li>` : ""}
    <li aria-current="page">${esc(p.title)}</li>
  </ol><span class="ip-crumbs__idx" aria-hidden="true">P.${pad(snapshot.index)}</span></nav>
  <section class="ip-hero" aria-labelledby="ip-title">
    <div class="ip-hero__copy">
      ${chip ? `<p class="ip-chip"><span class="ip-chip__dot" aria-hidden="true"></span>${esc(chip)}</p>` : ""}
      ${maker}
      <span class="el-keyline ip-hero__keyline" aria-hidden="true"></span>
      <h1 class="ip-title" id="ip-title">${esc(p.title)}<em>.</em></h1>
      ${p.intro ? `<p class="ip-lead">${esc(p.intro)}</p>` : ""}
      <div class="ip-actions">
        <a href="#quote" data-request="Quotation" data-brand-button="primary">Request a quote <span class="brand-button-dot" aria-hidden="true"></span></a>
        <a href="#quote" data-request="Product demonstration" data-brand-button="secondary">Book a demonstration <span class="brand-button-dot" aria-hidden="true"></span></a>
      </div>
      <ul class="ip-quick">
        ${(p.specifications || []).length ? `<li><a href="#specifications">Technical specifications</a></li>` : ""}
        ${video ? `<li><a href="#video">Watch the video</a></li>` : ""}
        ${p.manufacturerUrl ? `<li><a href="${esc(p.manufacturerUrl)}" target="_blank" rel="noopener">Manufacturer page ${ICON.out}</a></li>` : ""}
      </ul>
    </div>
    <div class="ip-stage">
      <figure class="ip-stage__product">${main}</figure>
      ${thumbsHTML(p)}
    </div>
  </section>
  ${railHTML(p)}`;
}

/** Small gallery strip on the hero image when the product has more than one picture. */
function thumbsHTML(p) {
  const pics = images(p).slice(0, 5);
  if (pics.length < 2) return "";
  return `<div class="ip-thumbs" role="group" aria-label="Product images">${pics.map((src, i) =>
    `<button type="button" data-thumb="${esc(imageUrl(src, 1600, 1600))}" aria-pressed="${i === 0}" aria-label="Show image ${i + 1} of ${pics.length}"><img src="${esc(imageUrl(src, 160, 160))}" alt="" loading="lazy"></button>`).join("")}</div>`;
}

const specsOf = (p) => (p.specifications || []).filter((s) => s && s.label && s.value);

/** A one-line note per model for the rail: its tagline, else its first spec that differs. */
function modelNote(series, i) {
  const name = series.models[i];
  if (series.meta.tagline[name]) return series.meta.tagline[name];
  const row = series.rows.find((r) => r.differs);
  return row ? `${row.label.replace(/\s*\(.*\)\s*$/, "")}: ${row.values[i]}` : "";
}

/** Series only: the models in the series, right under the hero. Picking one carries through the page. */
function railHTML(p) {
  const series = seriesOf(specsOf(p));
  if (!series) return "";
  return `<nav class="ip-rail" aria-label="Models in the ${esc(p.title)}" style="--n:${series.models.length}">
    <p class="ip-rail__label"><span>${series.models.length} models</span> in this series</p>
    <div class="ip-rail__list">${series.models.map((m, i) => `<button type="button" data-pick="${esc(m)}" aria-pressed="false">
      <small>M.${pad(i + 1)}</small><strong>${esc(m)}</strong><span>${esc(modelNote(series, i))}</span></button>`).join("")}</div>
  </nav>`;
}

/** Series only: one card per model with what sets it apart, so visitors can choose before the full table. */
function modelsHTML(p, n) {
  const series = seriesOf(specsOf(p));
  if (!series) return "";
  const diffs = series.rows.filter((r) => r.differs).slice(0, 3);
  return `<section class="ip-section ip-models" id="models" aria-labelledby="models-title">
    <div class="ip-models__head">
      <div>
        <p class="ip-label">${pad(n)} — Choose your model</p>
        <h2 id="models-title">${series.models.length} models, one platform<em>.</em></h2>
      </div>
      <p>Every model in the ${esc(p.title)} shares the same core. Here is what sets each one apart.</p>
    </div>
    <ol class="ip-models__grid" style="--n:${series.models.length}">${series.models.map((m, i) => `
      <li class="ip-model" data-model-card="${esc(m)}">
        <p class="ip-model__idx"><span>M.${pad(i + 1)}</span></p>
        <h3>${esc(m)}</h3>
        ${series.meta.tagline[m] ? `<p class="ip-model__tagline">${esc(series.meta.tagline[m])}</p>` : ""}
        ${diffs.length ? `<dl class="ip-model__specs">${diffs.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${r.values[i] ? esc(r.values[i]) : "—"}</dd></div>`).join("")}</dl>` : ""}
        ${series.meta.bestFor[m] ? `<div class="ip-model__best"><p>Best for</p><p>${esc(series.meta.bestFor[m])}</p></div>` : ""}
        <div class="ip-model__actions">
          <button type="button" data-pick="${esc(m)}" aria-pressed="false"><span data-pick-label>Select</span></button>
          <a href="#quote" data-pick="${esc(m)}" data-pick-only data-request="Quotation">Enquire about the ${esc(m)} <span aria-hidden="true">${ARROW}</span></a>
        </div>
      </li>`).join("")}
    </ol>
    <p class="ip-models__help">Not sure which model fits? <a href="#quote" data-request="Technical information">Ask our application specialists</a>, and we'll match it to your test menu and sample volumes.</p>
  </section>`;
}

function figuresHTML(p) {
  const list = (p.highlights || []).filter((h) => h && h.value).slice(0, 4);
  if (list.length < 2) return "";
  return `<section class="ip-figures" aria-label="Key figures"><dl class="ip-figures__grid" style="--n:${list.length}">
    ${list.map((h) => {
      const m = /^(up to\s+)?(.*)$/i.exec(String(h.value));
      return `<div><dt>${esc(h.label || "")}</dt><dd>${m[1] ? `<small>Up to</small>` : ""}<strong data-count="${esc(m[2])}">${esc(m[2])}</strong>${h.unit ? `<span>${esc(h.unit)}</span>` : ""}</dd></div>`;
    }).join("")}
  </dl></section>`;
}

function overviewHTML(p, n) {
  if (!p.overview) return "";
  const pics = images(p);
  const figure = pics[1]
    ? `<figure class="ip-figure"><img src="${esc(imageUrl(pics[1], 1600, 1600))}" alt="${esc(p.title)}" loading="lazy"><figcaption>Fig. 01 — ${esc(p.title)}</figcaption></figure>`
    : "";
  const maker = p.manufacturer
    ? `<aside class="ip-makercard">
        ${p.manufacturerLogo ? `<img src="${esc(imageUrl(p.manufacturerLogo, 300, 100))}" alt="${esc(p.manufacturer)}" loading="lazy">` : `<strong>${esc(p.manufacturer)}</strong>`}
        <p>Manufactured by ${esc(p.manufacturer)}. Supplied, installed and supported by Elincou.</p>
        ${p.manufacturerUrl ? `<a href="${esc(p.manufacturerUrl)}" target="_blank" rel="noopener">Official product page ${ICON.out}</a>` : ""}
      </aside>`
    : "";
  return `<section class="ip-section ip-overview" id="overview" aria-labelledby="overview-title">
    <div class="ip-overview__head">
      <p class="ip-label">${pad(n)} — Overview</p>
      <h2 id="overview-title">How it works<em>.</em></h2>
      ${maker}
    </div>
    <div class="ip-overview__body">
      <div class="ip-prose">${p.overview}</div>
      ${figure}
    </div>
  </section>`;
}

function specsHTML(p, n) {
  const specs = (p.specifications || []).filter((s) => s && s.label && s.value);
  if (!specs.length) return "";
  const series = seriesOf(specs);
  let body;
  if (series) {
    const { models, rows } = series;
    const head = models.map((m, i) => `<th scope="col" data-col="${i}">${esc(m)}</th>`).join("");
    const group = (label, cls) => `<tr class="ip-cmp__group ${cls}"><th scope="colgroup" colspan="${models.length + 1}">${label}</th></tr>`;
    const diffRows = rows.filter((r) => r.differs).map((r) =>
      `<tr data-diff><th scope="row">${esc(r.label)}</th>${r.values.map((v, i) => `<td data-col="${i}">${v ? esc(v) : '<span class="ip-na">—</span>'}</td>`).join("")}</tr>`).join("");
    const sameRows = rows.filter((r) => !r.differs).map((r) => {
      const value = r.values ? r.values.find(Boolean) || "" : r.value;
      const allModels = r.values ? `<small class="ip-cmp__all">All models</small>` : "";
      return `<tr class="ip-cmp__same"><th scope="row">${esc(r.label)}</th><td colspan="${models.length}" class="ip-cmp__span">${lines(value)}${allModels}</td></tr>`;
    }).join("");
    body = `<div class="ip-cmp">
      <div class="ip-cmp__bar">
        <div class="ip-seg" role="group" aria-label="Highlight a model">
          <button type="button" data-pick="" aria-pressed="true">All ${models.length} models</button>
          ${models.map((m) => `<button type="button" data-pick="${esc(m)}" aria-pressed="false">${esc(m)}</button>`).join("")}
        </div>
        ${diffRows && sameRows ? `<label class="ip-toggle"><input type="checkbox" data-diff-only><span aria-hidden="true"></span>Differences only</label>` : ""}
      </div>
      <div class="ip-cmp__scroll" tabindex="0" aria-label="Model comparison table">
        <table class="ip-cmp__table" style="--models:${models.length}"><thead><tr><th scope="col">Specification</th>${head}</tr></thead>
          <tbody>${diffRows ? group("What's different", "is-diff") + diffRows : ""}${sameRows ? group("Same on every model", "is-same") + sameRows : ""}</tbody></table>
      </div>
    </div>`;
  } else {
    body = `<dl class="ip-spec">${specs.map((s, i) => `<div class="ip-spec__row"><dt><span class="ip-spec__idx">${pad(i + 1)}</span>${esc(s.label)}</dt><dd>${lines(s.value.replace(/\s\|\s/g, "\n"))}</dd></div>`).join("")}</dl>`;
  }
  return `<section class="ip-section ip-specs" id="specifications" aria-labelledby="specs-title">
    <div class="ip-specs__head">
      <div>
        <p class="ip-label">${pad(n)} — Specifications</p>
        <h2 id="specs-title">${series ? "Compare the models" : "Technical specifications"}<em>.</em></h2>
      </div>
      <div class="ip-tools">
        <button type="button" data-print>${ICON.print}<span>Print spec sheet</span></button>
        <button type="button" data-copy>${ICON.link}<span>Copy link</span></button>
      </div>
    </div>
    ${body}
    <p class="ip-specs__foot">Specifications are provided by the manufacturer and may vary by configuration. <a href="#quote" data-request="Technical information">Ask our application specialists</a> for details on your setup.</p>
  </section>`;
}

function videoHTML(p, n) {
  const id = youtubeId(p.youtubeUrl);
  if (!id && !p.videoUrl) return "";
  const player = id
    ? `<button type="button" class="ip-video__facade" data-youtube="${esc(id)}" aria-label="Play video: ${esc(p.title)}">
        <img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" loading="lazy">
        <span class="ip-video__play">${ICON.play}</span>
        <span class="ip-video__hint">Plays from YouTube</span>
      </button>`
    : `<video controls preload="metadata" playsinline ${images(p)[0] ? `poster="${esc(imageUrl(images(p)[0], 1280, 720))}"` : ""}><source src="${esc(p.videoUrl)}" type="video/mp4"></video>`;
  return `<section class="ip-section ip-video" id="video" aria-labelledby="video-title">
    <div class="ip-video__head">
      <p class="ip-label">${pad(n)} — In action</p>
      <h2 id="video-title">See the ${esc(p.title)} at work<em>.</em></h2>
    </div>
    <div class="ip-video__frame">${player}</div>
  </section>`;
}

const SUPPORT = [
  ["Installation & calibration", "Certified engineers handle delivery, installation, calibration and validation."],
  ["On-site training", "We train your team on-site until they operate the instrument with confidence."],
  ["24/7 technical support", "Specialist help around the clock, with guaranteed response times."],
  ["Preventive maintenance", "Scheduled maintenance and genuine spare parts for the life of the system."],
];

function supportHTML(n) {
  return `<section class="ip-section ip-support" aria-labelledby="support-title">
    <div class="ip-support__head">
      <p class="ip-label">${pad(n)} — With Elincou</p>
      <h2 id="support-title">Supported from day one<em>.</em></h2>
    </div>
    <ol class="ip-support__grid">${SUPPORT.map(([t, d], i) => `<li><span class="ip-support__idx">S.${pad(i + 1)}</span><h3>${t}</h3><p>${d}</p></li>`).join("")}</ol>
  </section>`;
}

function quoteHTML(p, n) {
  return `<section class="ip-quote" id="quote" aria-labelledby="quote-title">
    <div class="ip-quote__intro">
      <p class="ip-label">${pad(n)} — Request a quote</p>
      <h2 id="quote-title">Talk to us about the <span data-product-name>${esc(p.title)}</span><em>.</em></h2>
      <ul class="ip-quote__points">
        <li>Reply within one business day</li>
        <li>Quotation, demonstration or technical information</li>
        <li>Installation, training and service by our own engineers</li>
      </ul>
      <dl class="ip-quote__direct">
        <div><dt>Email</dt><dd><a href="mailto:hello@elincou.com?subject=${encodeURIComponent(p.title + " enquiry")}">hello@elincou.com</a></dd></div>
        <div><dt>Phone</dt><dd><a href="tel:+35799123456">+357 99 123 456</a></dd></div>
      </dl>
    </div>
    <div class="ip-quote__panel">
      <form class="ip-form" id="quote-form" data-wix-form="product_enquiry" novalidate>
        <input type="hidden" name="instrument_76xcrz" value="${esc(p.title)}">
        <p class="ip-form__product"><span>Instrument</span><strong data-product-name>${esc(p.title)}</strong></p>
        ${modelChoiceHTML(p)}
        <fieldset class="ip-form__group">
          <legend>I'd like</legend>
          <div class="ip-form__choices">
            ${["Quotation", "Product demonstration", "Technical information"].map((v, i) => `<label><input type="radio" name="request_xka1s7" value="${v}"${i === 0 ? " checked" : ""}><span><small>R.${pad(i + 1)}</small>${v === "Product demonstration" ? "Demonstration" : v === "Technical information" ? "Technical info" : "A quotation"}</span></label>`).join("")}
          </div>
        </fieldset>
        <div class="ip-form__grid">
          ${field("First name", "first_name_i7lflb", "given-name")}
          ${field("Last name", "last_name_p6npdc", "family-name")}
          ${field("Email", "email_1yhean", "email", "email")}
          ${field("Phone", "phone_5586pw", "tel", "tel", true)}
          ${field("Organisation", "organisation_0t19vv", "organization", "text", true, true)}
        </div>
        <label class="ip-field ip-field--area">Anything we should know? <small>(optional)</small>
          <textarea name="message_rookz1" rows="4" maxlength="1500" placeholder="Sample volumes, current setup, timeline…" aria-describedby="err-message_rookz1"></textarea>
          <span class="ip-error" id="err-message_rookz1"></span>
        </label>
        <div class="ip-form__submit">
          <button type="submit" data-brand-button="primary"><span data-submit-label>Request a quote</span> <span class="brand-button-dot" aria-hidden="true"></span></button>
          <p>We use your details only to answer this enquiry.</p>
        </div>
        <p class="ip-form__error" role="alert" data-form-error></p>
      </form>
      <div class="ip-done" data-form-done hidden>
        <span class="ip-done__mark" aria-hidden="true"></span>
        <p class="ip-label">Enquiry received</p>
        <h3 tabindex="-1" data-done-title>Thank you.</h3>
        <p>We've received your request about the <strong data-product-name>${esc(p.title)}</strong> and will reply within one business day.</p>
        <button type="button" data-brand-button="secondary" data-done-again>Send another request <span class="brand-button-dot" aria-hidden="true"></span></button>
      </div>
    </div>
  </section>`;
}

/** Series only: which model the enquiry is about. Sent inside the instrument field, so the Wix form is unchanged. */
function modelChoiceHTML(p) {
  const series = seriesOf(specsOf(p));
  if (!series) return "";
  const options = [...series.models, ""];
  return `<fieldset class="ip-form__group">
    <legend>Model</legend>
    <div class="ip-form__choices ip-form__choices--models" style="--n:${options.length}">
      ${options.map((m, i) => `<label><input type="radio" name="series_model" value="${esc(m)}"${m === pickedModel ? " checked" : ""}><span><small>${m ? `M.${pad(i + 1)}` : "?"}</small>${m ? esc(m) : "Not sure yet"}</span></label>`).join("")}
    </div>
  </fieldset>`;
}

function field(label, name, autocomplete, type = "text", optional = false, wide = false) {
  return `<label class="ip-field${wide ? " ip-field--wide" : ""}">${label}${optional ? " <small>(optional)</small>" : ""}
    <input type="${type}" name="${name}" autocomplete="${autocomplete}"${optional ? "" : ' required aria-required="true"'} aria-describedby="err-${name}">
    <span class="ip-error" id="err-${name}"></span></label>`;
}

function relatedHTML(p, n) {
  const list = (p.related || []).filter((r) => r && r.slug).slice(0, 3);
  if (!list.length) return "";
  return `<section class="ip-section ip-related" id="related" aria-labelledby="related-title">
    <div class="ip-related__head">
      <div><p class="ip-label">${pad(n)} — Related</p><h2 id="related-title">You may also consider<em>.</em></h2></div>
      ${p.discipline ? `<a href="/products/index.html?discipline=${encodeURIComponent(p.discipline)}#instruments" class="ip-related__all">All ${esc(p.discipline)} instruments <span aria-hidden="true">${ARROW}</span></a>` : ""}
    </div>
    <ul class="catalogue-grid ip-related__grid" style="--count:${list.length}">${list.map((r) => `<li>${cardHTML(r, r.sortOrder || 0, built.has(r.slug), 3)}</li>`).join("")}</ul>
  </section>`;
}

function tabsHTML(p) {
  const tabs = [
    seriesOf(specsOf(p)) && ["models", "Models"],
    p.overview && ["overview", "Overview"],
    (p.specifications || []).length && ["specifications", "Specifications"],
    (p.youtubeUrl || p.videoUrl) && ["video", "Video"],
    (p.related || []).length && ["related", "Related"],
  ].filter(Boolean);
  return `<nav class="ip-tabs" aria-label="On this page"><div class="ip-tabs__inner">
    <span class="ip-tabs__title">${esc(p.title)}</span>
    <ul>${tabs.map(([id, label]) => `<li><a href="#${id}" data-tab="${id}">${label}</a></li>`).join("")}</ul>
    <a href="#quote" class="ip-tabs__cta" data-request="Quotation" data-brand-button="primary"><span data-cta-label>Request a quote</span> <span class="brand-button-dot" aria-hidden="true"></span></a>
  </div></nav>`;
}

function render(p) {
  cleanup.forEach((fn) => fn());
  cleanup = [];
  let n = 0;
  const next = () => ++n;
  const sections = [
    modelsHTML(p, seriesOf(specsOf(p)) ? next() : 0),
    overviewHTML(p, p.overview ? next() : 0),
    specsHTML(p, (p.specifications || []).length ? next() : 0),
    videoHTML(p, p.youtubeUrl || p.videoUrl ? next() : 0),
    supportHTML(next()),
  ];
  const quoteN = next();
  const related = relatedHTML(p, (p.related || []).length ? next() : 0);
  root.innerHTML = heroHTML(p) + figuresHTML(p) + tabsHTML(p) + sections.join("") + quoteHTML(p, quoteN) + related
    + `<div class="ip-mobilebar" aria-hidden="true"><a href="#quote" data-request="Quotation" tabindex="-1" data-brand-button="primary">Request a quote <span class="brand-button-dot"></span></a></div>`;
  wire(p);
}

// ---------- behaviour ----------

function wire(p) {
  // Key figures count up once when they scroll into view.
  const counters = [...root.querySelectorAll(".ip-figures [data-count]")];
  if (counters.length && !reduceMotion.matches && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        const el = entry.target;
        const m = /^([^\d]*)(\d+(?:\.\d+)?)(.*)$/.exec(el.dataset.count);
        if (!m || /[–~\-+±]/.test(m[3])) continue;
        const target = parseFloat(m[2]);
        const decimals = (m[2].split(".")[1] || "").length;
        const start = performance.now();
        const tick = (t) => {
          const k = Math.min(1, (t - start) / 1100);
          const eased = 1 - (1 - k) ** 4;
          el.textContent = m[1] + (target * eased).toFixed(decimals) + m[3];
          if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    }, { threshold: 0.5 });
    counters.forEach((c) => io.observe(c));
    cleanup.push(() => io.disconnect());
  }

  // Sticky section nav: highlights the section in view; shows once the hero has scrolled past.
  const tabs = root.querySelector(".ip-tabs");
  const links = [...root.querySelectorAll("[data-tab]")];
  const mobilebar = root.querySelector(".ip-mobilebar");
  if ("IntersectionObserver" in window) {
    const sections = links.map((l) => document.getElementById(l.dataset.tab)).filter(Boolean);
    const spy = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        links.forEach((l) => l.toggleAttribute("aria-current", l.dataset.tab === entry.target.id));
      }
    }, { rootMargin: "-45% 0px -50% 0px" });
    sections.forEach((s) => spy.observe(s));
    const hero = root.querySelector(".ip-hero");
    const quote = root.querySelector("#quote");
    let heroVisible = true;
    let quoteVisible = false;
    const sync = () => {
      tabs.classList.toggle("is-stuck", !heroVisible);
      mobilebar.classList.toggle("is-shown", !heroVisible && !quoteVisible);
    };
    const watch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === hero) heroVisible = entry.isIntersecting;
        if (entry.target === quote) quoteVisible = entry.isIntersecting;
      }
      sync();
    });
    watch.observe(hero);
    watch.observe(quote);
    cleanup.push(() => { spy.disconnect(); watch.disconnect(); });
  }

  // Every quote button preselects what the visitor asked for.
  root.querySelectorAll("[data-request]").forEach((a) => a.addEventListener("click", () => {
    const radio = root.querySelector(`#quote-form input[name="request_xka1s7"][value="${a.dataset.request}"]`);
    if (radio) radio.checked = true;
    setTimeout(() => root.querySelector("#quote-form input[name='first_name_i7lflb']")?.focus({ preventScroll: true }), 600);
  }));

  // Series: one picked model carries through the rail, the cards, the table and the quote form.
  const series = seriesOf(specsOf(p));
  if (series) {
    const instrument = root.querySelector('#quote-form input[name="instrument_76xcrz"]');
    const apply = (name, { updateUrl = true } = {}) => {
      pickedModel = series.models.includes(name) ? name : "";
      const col = String(series.models.indexOf(pickedModel));
      root.querySelectorAll("[data-pick]").forEach((b) => {
        const on = b.dataset.pick === pickedModel;
        if (!b.hasAttribute("data-pick-only")) b.setAttribute("aria-pressed", String(on));
        const label = b.querySelector("[data-pick-label]");
        if (label) label.textContent = on ? "Selected" : "Select";
      });
      root.querySelectorAll("[data-model-card]").forEach((c) => c.classList.toggle("is-picked", c.dataset.modelCard === pickedModel));
      root.querySelectorAll(".ip-cmp [data-col]").forEach((cell) => cell.classList.toggle("is-picked", cell.dataset.col === col));
      root.querySelectorAll('input[name="series_model"]').forEach((r) => { r.checked = r.value === pickedModel; });
      const label = pickedModel || p.title;
      root.querySelectorAll("[data-product-name]").forEach((el) => { el.textContent = label; });
      if (instrument) instrument.value = pickedModel ? `${p.title}: ${pickedModel}` : `${p.title} (model not decided)`;
      const cta = root.querySelector("[data-cta-label]");
      if (cta) cta.textContent = pickedModel ? `Enquire about the ${pickedModel}` : "Request a quote";
      if (updateUrl) {
        const url = new URL(location.href);
        if (pickedModel) url.searchParams.set("model", slugOf(pickedModel));
        else url.searchParams.delete("model");
        history.replaceState(history.state, "", url);
      }
    };
    root.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => apply(b.dataset.pick)));
    root.querySelectorAll('input[name="series_model"]').forEach((r) => r.addEventListener("change", () => apply(r.value)));
    apply(pickedModel, { updateUrl: false });
    root.querySelector("#quote-form")?.addEventListener("reset", () => setTimeout(() => apply(pickedModel, { updateUrl: false })));
    const cmp = root.querySelector(".ip-cmp");
    cmp?.querySelector("[data-diff-only]")?.addEventListener("change", (e) => cmp.classList.toggle("is-diff-only", e.target.checked));
  }

  // Hero gallery: thumbnails swap the main picture.
  const stageImg = root.querySelector(".ip-stage__img");
  root.querySelectorAll("[data-thumb]").forEach((t, _, all) => t.addEventListener("click", () => {
    if (stageImg) { stageImg.src = t.dataset.thumb; stageImg.removeAttribute("width"); stageImg.removeAttribute("height"); }
    all.forEach((x) => x.setAttribute("aria-pressed", String(x === t)));
  }));

  root.querySelector("[data-print]")?.addEventListener("click", () => print());
  const copy = root.querySelector("[data-copy]");
  copy?.addEventListener("click", async () => {
    const label = copy.querySelector("span");
    try {
      await navigator.clipboard.writeText(location.href.split("#")[0]);
      label.textContent = "Link copied";
    } catch {
      label.textContent = "Copy failed";
    }
    setTimeout(() => { label.textContent = "Copy link"; }, 2200);
  });

  // YouTube loads only when asked for (no third-party requests on page load).
  root.querySelector("[data-youtube]")?.addEventListener("click", (e) => {
    const btn = e.currentTarget;
    const frame = document.createElement("iframe");
    frame.src = `https://www.youtube-nocookie.com/embed/${btn.dataset.youtube}?autoplay=1&rel=0&modestbranding=1`;
    frame.title = `${p.title} video`;
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    btn.replaceWith(frame);
  });

  setupForm(root.querySelector("#quote-form"));
}

// ---------- quote form (Wix Forms: "Product enquiry") ----------

const FALLBACK = "Please try again in a moment, or email hello@elincou.com.";
const PHONE_HINT = "Include your country code, for example +357 followed by your number.";
let formTouched = false;

function setupForm(form) {
  const config = WIX_FORMS[form.dataset.wixForm];
  const done = root.querySelector("[data-form-done]");
  const formError = form.querySelector("[data-form-error]");
  const button = form.querySelector('button[type="submit"]');
  const label = button.querySelector("[data-submit-label]");
  const defaultLabel = label.textContent;
  let fields = [];
  let ready = false;
  const loaded = getForm(config.formId).then((schema) => {
    fields = read.orderedInputs(schema).filter((f) => form.elements[read.targetOf(f)]);
    ready = true;
  }).catch((error) => console.error("Quote form: could not load the Wix form", error));

  const valueOf = (name) => form.elements[name].value;
  const collect = () => Object.fromEntries(fields.map((f) => [read.targetOf(f), valueOf(read.targetOf(f))]));
  const check = (f, values) => {
    const t = read.targetOf(f);
    const errors = errorsForField(f, values);
    if (errors[t] && read.validationOf(f).format === "PHONE") return PHONE_HINT;
    return errors[t] || "";
  };
  const show = (name, text) => {
    const node = form.querySelector(`#err-${name}`);
    const control = form.elements[name];
    if (node) node.textContent = text;
    if (control && !(control instanceof RadioNodeList)) {
      if (text) control.setAttribute("aria-invalid", "true");
      else control.removeAttribute("aria-invalid");
    }
  };
  const touched = new Set();
  form.addEventListener("input", (e) => {
    formTouched = true;
    const f = fields.find((x) => read.targetOf(x) === e.target.name);
    if (f && touched.has(e.target.name) && !check(f, collect())) show(e.target.name, "");
  });
  form.addEventListener("focusout", (e) => {
    const f = fields.find((x) => read.targetOf(x) === e.target.name);
    if (!f || !e.target.value) return;
    touched.add(e.target.name);
    show(e.target.name, check(f, collect()));
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.textContent = "";
    await loaded;
    if (!ready) {
      formError.textContent = "The request form isn't available right now. " + FALLBACK;
      return;
    }
    const values = collect();
    let first = null;
    for (const f of fields) {
      const t = read.targetOf(f);
      const text = check(f, values);
      show(t, text);
      touched.add(t);
      if (text && !first) first = form.elements[t];
    }
    if (first) {
      (first instanceof RadioNodeList ? first[0] : first).focus();
      return;
    }
    button.disabled = true;
    form.setAttribute("aria-busy", "true");
    label.textContent = "Sending…";
    try {
      await createSubmission(config.formId, toSubmissionValues(fields, values));
      const name = form.elements.first_name_i7lflb.value.trim();
      done.querySelector("[data-done-title]").textContent = name ? `Thank you, ${name}.` : "Thank you.";
      form.hidden = true;
      done.hidden = false;
      done.querySelector("[data-done-title]").focus();
    } catch (error) {
      console.error("Quote form: submission failed", error);
      const mapped = mapSubmissionErrors(error, fields);
      const paths = Object.keys(mapped);
      if (paths.length) {
        for (const [path, text] of Object.entries(mapped)) show(path.split("/")[0], text);
      } else {
        formError.textContent = "Your request couldn't be sent. " + FALLBACK;
      }
    } finally {
      button.disabled = false;
      form.removeAttribute("aria-busy");
      label.textContent = defaultLabel;
    }
  });

  done.querySelector("[data-done-again]").addEventListener("click", () => {
    form.reset();
    touched.clear();
    form.querySelectorAll(".ip-error").forEach((e) => { e.textContent = ""; });
    done.hidden = true;
    form.hidden = false;
    form.elements.first_name_i7lflb.focus();
  });
}

// ---------- boot ----------

render(product);
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
document.documentElement.classList.add("ip-ready");

fetchProduct(product.slug).then((live) => {
  if (!live) return;
  const fresh = { ...live, related: (live.relatedProducts || []).map(slim) };
  if (!fresh.related.length) fresh.related = product.related; // keep the build-time fallback picks
  if (sameContent(product, fresh, RENDERED) || formTouched) return;
  const y = scrollY;
  product = fresh;
  render(product);
  scrollTo(0, y);
}).catch((error) => console.warn("Products: showing the published snapshot;", error?.message || error));

export { productHref };
