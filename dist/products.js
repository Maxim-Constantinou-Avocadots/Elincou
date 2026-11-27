const filters = document.getElementById("catalogue-filters");
const search = filters.elements.q;
const filterPanel = filters.querySelector("details");
const selectedCount = document.getElementById("catalogue-active-filters");
const filterGroups = ["discipline", "setup"].map((name) => ({
  name,
  options: [...filters.querySelectorAll(`[name="${name}"]`)],
}));
const count = document.getElementById("catalogue-count");
const empty = document.getElementById("catalogue-empty");
const reset = document.getElementById("catalogue-reset");
const more = document.getElementById("catalogue-more");
const compactLayout = matchMedia("(max-width: 760px)");
const pageSize = 12;
let limit = pageSize;

function normalize(value) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

const products = [...document.querySelectorAll("[data-product]")].map((card) => ({
  card,
  text: normalize(card.querySelector(".catalogue-card__body").textContent),
  discipline: card.dataset.category.split("|"),
  setup: card.dataset.installation.split("|"),
}));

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

readFilters();
render({ updateURL: false });
filterPanel.open = !compactLayout.matches;
filters.hidden = false;
document.getElementById("catalogue-toolbar").hidden = false;
