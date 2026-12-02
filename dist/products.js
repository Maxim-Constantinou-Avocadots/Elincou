// Catalogue — filters, search and paging over the instrument cards. The cards are rendered at build
// time from the Products CMS snapshot; on load the live collection is fetched and, if anything was
// added or edited in the Wix dashboard since, the cards, filters and counts are redrawn from it.
import { cardHTML, fetchProducts, slim, esc, pad } from "/js/products-shared.js?v=20261202-6";

const filters = document.getElementById("catalogue-filters");
const search = filters.elements.q;
const filterPanel = filters.querySelector("details");
const selectedCount = document.getElementById("catalogue-active-filters");
const grid = document.getElementById("catalogue-grid");
const count = document.getElementById("catalogue-count");
const empty = document.getElementById("catalogue-empty");
const reset = document.getElementById("catalogue-reset");
const more = document.getElementById("catalogue-more");
const compactLayout = matchMedia("(max-width: 760px)");
const snapshot = JSON.parse(document.getElementById("catalogue-data").textContent);
const built = new Set(snapshot.built);
const pageSize = 12;
let limit = pageSize;
let filterGroups = [];
let products = [];

function normalize(value) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function collect() {
  filterGroups = ["discipline", "setup"].map((name) => ({
    name,
    options: [...filters.querySelectorAll(`[name="${name}"]`)],
  }));
  products = [...grid.querySelectorAll("[data-product]")].map((card) => ({
    card,
    text: normalize(card.querySelector(".catalogue-card__body").textContent),
    discipline: card.dataset.category.split("|"),
    setup: card.dataset.installation.split("|"),
  }));
}

function readFilters() {
  const query = new URLSearchParams(location.search);
  search.value = (query.get("q") || "").slice(0, search.maxLength);
  for (const { name, options } of filterGroups) {
    const values = query.getAll(name);
    options.forEach((option) => { option.checked = values.includes(option.value); });
  }
}

function render({ updateURL = true, focusNew = false } = {}) {
  const searchTerms = search.value.trim().split(/\s+/).map(normalize).filter(Boolean);
  const activeGroups = filterGroups.map(({ name, options }) => ({
    name,
    values: options.filter((option) => option.checked).map((option) => option.value),
  }));
  const selected = products.filter((product) => (
    searchTerms.every((term) => product.text.includes(term))
    && activeGroups.every(({ name, values }) => (
      values.length === 0 || values.some((value) => product[name].includes(value))
    ))
  ));
  const visible = new Set(selected.slice(0, limit));
  const next = focusNew && selected[limit - pageSize];
  const activeCount = activeGroups.reduce((total, group) => total + group.values.length, 0);
  products.forEach((product) => { product.card.hidden = !visible.has(product); });
  count.textContent = selected.length > limit
    ? `${visible.size} of ${selected.length} instruments`
    : `${selected.length} ${selected.length === 1 ? "instrument" : "instruments"}`;
  selectedCount.textContent = `${activeCount} selected`;
  selectedCount.hidden = activeCount === 0;
  empty.hidden = selected.length !== 0;
  reset.hidden = !(search.value || activeCount);
  more.hidden = selected.length <= limit;
  if (next) next.card.querySelector("a").focus();

  if (!updateURL) return;
  const url = new URL(location.href);
  if (search.value.trim()) url.searchParams.set("q", search.value.trim());
  else url.searchParams.delete("q");
  for (const { name, values } of activeGroups) {
    url.searchParams.delete(name);
    values.forEach((value) => url.searchParams.append(name, value));
  }
  history.replaceState(history.state, "", url);
}

function update() {
  limit = pageSize;
  render();
}

/** Redraw cards, discipline options and counts from a product list (live CMS data). */
function redraw(list) {
  const checked = new Set([...filters.querySelectorAll('[name="discipline"]:checked')].map((o) => o.value));
  grid.innerHTML = list.map((p, i) => `<li data-product data-category="${esc(p.discipline)}" data-installation="${esc(p.installation)}">${cardHTML(p, i + 1, built.has(p.slug))}</li>`).join("");
  const disciplines = [...new Set(list.map((p) => p.discipline).filter(Boolean))].sort();
  const fieldset = filters.querySelector('[name="discipline"]')?.closest("fieldset");
  if (fieldset) {
    fieldset.querySelectorAll("label").forEach((l) => l.remove());
    fieldset.insertAdjacentHTML("beforeend", disciplines.map((d) => `<label><input type="checkbox" name="discipline" value="${esc(d)}"${checked.has(d) ? " checked" : ""}>${esc(d)}</label>`).join(""));
  }
  const stats = document.querySelectorAll(".pg-stats__grid > div");
  stats.forEach((div) => {
    const dt = div.querySelector("dt")?.textContent.trim();
    if (dt === "Disciplines") div.querySelector("dd").textContent = pad(disciplines.length);
    if (dt === "Instruments") div.querySelector("dd").textContent = list.length;
  });
  collect();
  render({ updateURL: false });
}

filters.addEventListener("submit", (event) => event.preventDefault());
filters.addEventListener("input", update);
search.addEventListener("input", update);
reset.addEventListener("click", () => {
  filters.reset();
  search.focus({ preventScroll: true });
  update();
});
more.addEventListener("click", () => {
  limit += pageSize;
  render({ focusNew: true });
});
addEventListener("popstate", () => {
  readFilters();
  limit = pageSize;
  render({ updateURL: false });
});
compactLayout.addEventListener("change", ({ matches }) => {
  filterPanel.open = !matches;
});

collect();
readFilters();
render({ updateURL: false });
filterPanel.open = !compactLayout.matches;
filters.hidden = false;
document.getElementById("catalogue-toolbar").hidden = false;

fetchProducts().then((live) => {
  const fresh = live.map(slim);
  if (JSON.stringify(fresh) === JSON.stringify(snapshot.products)) return;
  redraw(fresh);
}).catch((error) => console.warn("Catalogue: showing the published snapshot;", error?.message || error));
