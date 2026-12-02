// Product page — renders every section from the product's data and leaves out anything the product
// doesn't have. First paint comes from the snapshot embedded at build time; the live CMS item then
// replaces it if it was edited in the Wix dashboard since.
import {
  esc, imageUrl, imageSize, pad, cardHTML, productHref, fetchProduct, slim, sameContent, ARROW, PLACEHOLDER,
} from "/js/products-shared.js";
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
  zoom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20 12H5M11 6l-6 6 6 6"/></svg>',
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

/** Series products list their models in a "Models" row and write values as "Model: value" lines. */
function seriesOf(specs) {
  const modelsRow = specs.find((s) => /^models?$/i.test(s.label.trim()));
  if (!modelsRow) return null;
  const models = modelsRow.value.split(/,|\n/).map((m) => m.trim()).filter(Boolean);
  if (models.length < 2) return null;
  const key = (m) => m.toLowerCase().replace(/[^a-z0-9]/g, "");
  const rows = specs.filter((s) => s !== modelsRow).map((s) => {
    const lines = s.value.split("\n").map((l) => l.trim()).filter(Boolean);
    const byModel = {};
    for (const line of lines) {
      const m = /^([^:]+):\s*(.*)$/.exec(line);
      const model = m && models.find((name) => key(name) === key(m[1]));
      if (!model) return { label: s.label, value: s.value };
      byModel[model] = m[2];
    }
    return { label: s.label, byModel };
  });
  return { models, rows };
}

const lines = (value) => esc(value).split("\n").map((l) => `<span>${l}</span>`).join("");

// ---------- section templates ----------

function stageSVG() {
  const nodes = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 - Math.PI / 2;
    const x = 400 + Math.cos(a) * 318;
    const y = 360 + Math.sin(a) * 318;
    const fill = ["#61bb78", "#3777ff", "#ffe156"][i % 3];
    return `<rect x="${(x - 5).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="10" height="10" fill="${fill}" transform="rotate(45 ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  }).join("");
  const ry = [217, 174, 131, 88, 45].map((r) => `<ellipse pathLength="1" cx="400" cy="360" rx="262" ry="${r}"/>`).join("");
  return `<svg class="ip-stage__art" viewBox="0 0 800 720" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <g class="ip-stage__orbit"><circle cx="400" cy="360" r="318" fill="none" stroke="#0e0e0e" stroke-opacity=".22" stroke-width="1.2" stroke-dasharray="1 9" stroke-linecap="round"/>${nodes}</g>
    <g class="ip-stage__globe" fill="none" stroke="#61bb78" stroke-width="1.4" transform="rotate(-18 400 360)">
      <circle pathLength="1" cx="400" cy="360" r="262"/>${ry}<line pathLength="1" x1="138" y1="360" x2="662" y2="360"/>
    </g>
  </svg>`;
}

function heroHTML(p) {
  const pics = images(p);
  const chip = [p.discipline, p.installation].filter(Boolean).join(" · ");
  const maker = p.manufacturer
    ? `<div class="ip-maker">${p.manufacturerLogo ? `<img src="${esc(imageUrl(p.manufacturerLogo, 260, 90))}" alt="${esc(p.manufacturer)}" height="28">` : `<span class="ip-maker__name">${esc(p.manufacturer)}</span>`}<span class="ip-maker__by">Manufacturer</span></div>`
    : "";
  const main = pics[0]
    ? `<img class="ip-stage__img" src="${esc(imageUrl(pics[0], 1100, 1000))}" alt="${esc(p.title)}" width="${imageSize(pics[0]).width}" height="${imageSize(pics[0]).height}" fetchpriority="high">`
    : `<div class="ip-stage__empty">${PLACEHOLDER}</div>`;
  const thumbs = pics.length > 1
    ? `<ol class="ip-thumbs" aria-label="Product images">${pics.map((src, i) => `<li><button type="button" data-image="${i}" aria-label="Show image ${i + 1} of ${pics.length}"${i === 0 ? ' aria-current="true"' : ""}><img src="${esc(imageUrl(src, 160, 140))}" alt="" loading="lazy"><span>${pad(i + 1)}</span></button></li>`).join("")}</ol>`
    : "";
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
    <div class="ip-stage" data-count="${pics.length}">
      ${stageSVG()}
      <figure class="ip-stage__product">${main}<span class="ip-stage__shadow" aria-hidden="true"></span></figure>
      ${pics.length ? `<button class="ip-zoom" type="button" aria-label="View larger image">${ICON.zoom}</button>` : ""}
      ${thumbs}
    </div>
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
    ? `<figure class="ip-figure"><img src="${esc(imageUrl(pics[1], 1100, 900))}" alt="${esc(p.title)}" loading="lazy"><figcaption>Fig. 01 — ${esc(p.title)}</figcaption></figure>`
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
    const trs = rows.map((r) => {
      if (!r.byModel) return `<tr><th scope="row">${esc(r.label)}</th><td colspan="${models.length}" class="ip-cmp__span">${lines(r.value)}</td></tr>`;
      const values = models.map((m) => r.byModel[m] ?? "");
      const differs = new Set(values).size > 1;
      return `<tr${differs ? " data-diff" : ""}><th scope="row">${esc(r.label)}</th>${values.map((v, i) => `<td data-col="${i}">${v ? esc(v) : '<span class="ip-na">—</span>'}</td>`).join("")}</tr>`;
    }).join("");
    body = `<div class="ip-cmp" data-show="all">
      <div class="ip-cmp__bar">
        <div class="ip-seg" role="group" aria-label="Show model">
          <button type="button" data-model="all" aria-pressed="true">All ${models.length} models</button>
          ${models.map((m, i) => `<button type="button" data-model="${i}" aria-pressed="false">${esc(m)}</button>`).join("")}
        </div>
        <label class="ip-toggle"><input type="checkbox" data-diff-only><span aria-hidden="true"></span>Differences only</label>
      </div>
      <div class="ip-cmp__scroll" tabindex="0" aria-label="Model comparison table">
        <table class="ip-cmp__table" style="--models:${models.length}"><thead><tr><th scope="col">Specification</th>${head}</tr></thead><tbody>${trs}</tbody></table>
      </div>
      <p class="ip-cmp__note">Rows that differ between models are marked <span class="ip-cmp__mark" aria-hidden="true"></span>.</p>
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
    p.overview && ["overview", "Overview"],
    (p.specifications || []).length && ["specifications", "Specifications"],
    (p.youtubeUrl || p.videoUrl) && ["video", "Video"],
    (p.related || []).length && ["related", "Related"],
  ].filter(Boolean);
  return `<nav class="ip-tabs" aria-label="On this page"><div class="ip-tabs__inner">
    <span class="ip-tabs__title">${esc(p.title)}</span>
    <ul>${tabs.map(([id, label]) => `<li><a href="#${id}" data-tab="${id}">${label}</a></li>`).join("")}</ul>
    <a href="#quote" class="ip-tabs__cta" data-request="Quotation" data-brand-button="primary">Request a quote <span class="brand-button-dot" aria-hidden="true"></span></a>
  </div></nav>`;
}

function render(p) {
  cleanup.forEach((fn) => fn());
  cleanup = [];
  let n = 0;
  const next = () => ++n;
  const sections = [
    overviewHTML(p, p.overview ? next() : 0),
    specsHTML(p, (p.specifications || []).length ? next() : 0),
    videoHTML(p, p.youtubeUrl || p.videoUrl ? next() : 0),
    supportHTML(next()),
  ];
  const quoteN = next();
  const related = relatedHTML(p, (p.related || []).length ? next() : 0);
  root.innerHTML = heroHTML(p) + figuresHTML(p) + tabsHTML(p) + sections.join("") + quoteHTML(p, quoteN) + related
    + `<div class="ip-mobilebar" aria-hidden="true"><a href="#quote" data-request="Quotation" tabindex="-1" data-brand-button="primary">Request a quote <span class="brand-button-dot"></span></a></div>
       <dialog class="ip-lightbox" aria-label="${esc(p.title)} images"><div class="ip-lightbox__inner">
         <img alt="">
         <p class="ip-lightbox__count" aria-live="polite"></p>
         <button type="button" class="ip-lightbox__prev" aria-label="Previous image">${ICON.prev}</button>
         <button type="button" class="ip-lightbox__next" aria-label="Next image">${ICON.prev}</button>
         <button type="button" class="ip-lightbox__close" aria-label="Close">${ICON.close}</button>
       </div></dialog>`;
  wire(p);
}

// ---------- behaviour ----------

function wire(p) {
  const pics = images(p);
  let current = 0;

  // Gallery: thumbnails swap the stage image; the zoom button opens the lightbox.
  const stageImg = root.querySelector(".ip-stage__img");
  const thumbs = [...root.querySelectorAll(".ip-thumbs button")];
  const show = (i) => {
    current = (i + pics.length) % pics.length;
    thumbs.forEach((t, k) => (k === current ? t.setAttribute("aria-current", "true") : t.removeAttribute("aria-current")));
    if (!stageImg) return;
    stageImg.classList.add("is-swapping");
    const next = new Image();
    next.onload = () => {
      stageImg.src = next.src;
      stageImg.removeAttribute("width");
      stageImg.removeAttribute("height");
      requestAnimationFrame(() => stageImg.classList.remove("is-swapping"));
    };
    next.src = imageUrl(pics[current], 1100, 1000);
  };
  thumbs.forEach((t) => t.addEventListener("click", () => show(+t.dataset.image)));

  const box = root.querySelector(".ip-lightbox");
  const boxImg = box.querySelector("img");
  const boxCount = box.querySelector(".ip-lightbox__count");
  const showBox = (i) => {
    current = (i + pics.length) % pics.length;
    boxImg.src = imageUrl(pics[current], 1800, 1600);
    boxImg.alt = `${p.title}, image ${current + 1} of ${pics.length}`;
    boxCount.textContent = `${pad(current + 1)} / ${pad(pics.length)}`;
    box.classList.toggle("is-single", pics.length < 2);
  };
  root.querySelector(".ip-zoom")?.addEventListener("click", () => { showBox(current); box.showModal(); });
  stageImg?.addEventListener("click", () => { showBox(current); box.showModal(); });
  box.querySelector(".ip-lightbox__close").addEventListener("click", () => box.close());
  box.querySelector(".ip-lightbox__prev").addEventListener("click", () => showBox(current - 1));
  box.querySelector(".ip-lightbox__next").addEventListener("click", () => showBox(current + 1));
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") showBox(current - 1);
    if (e.key === "ArrowRight") showBox(current + 1);
  });
  box.addEventListener("close", () => show(current));

  // Depth: the product and the globe drift in opposite directions with the pointer.
  const stage = root.querySelector(".ip-stage");
  if (stage && !reduceMotion.matches && matchMedia("(hover: hover)").matches) {
    const move = (e) => {
      const r = stage.getBoundingClientRect();
      stage.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      stage.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    };
    const leave = () => { stage.style.setProperty("--mx", 0); stage.style.setProperty("--my", 0); };
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerleave", leave);
  }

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

  // Model comparison: show one model or all, and optionally only the rows that differ.
  const cmp = root.querySelector(".ip-cmp");
  if (cmp) {
    const buttons = [...cmp.querySelectorAll("[data-model]")];
    buttons.forEach((b) => b.addEventListener("click", () => {
      buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      cmp.dataset.show = b.dataset.model;
      cmp.querySelectorAll("[data-col]").forEach((cell) => {
        cell.hidden = b.dataset.model !== "all" && cell.dataset.col !== b.dataset.model;
      });
    }));
    cmp.querySelector("[data-diff-only]").addEventListener("change", (e) => cmp.classList.toggle("is-diff-only", e.target.checked));
  }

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
