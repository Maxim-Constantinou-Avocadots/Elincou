const contents = document.querySelector(".legal-contents");
const contentsList = contents.querySelector("nav");
const contentsBreakpoint = matchMedia("(max-width: 780px)");
const entries = [...contents.querySelectorAll("a")].map((link) => ({
  link,
  heading: document.getElementById(link.hash.slice(1)),
}));
let active = null;
let sectionFrame = 0;

function updateCurrentSection() {
  sectionFrame = 0;
  const offset = document.getElementById("site-head").offsetHeight + 26;
  const current = entries.findLast(({ heading }) => heading.getBoundingClientRect().top <= offset);
  if (active === current) return;
  active?.link.removeAttribute("aria-current");
  current?.link.setAttribute("aria-current", "location");
  active = current;
  if (!current || !contents.open || contentsBreakpoint.matches) return;
  const panel = contentsList.getBoundingClientRect();
  const item = current.link.getBoundingClientRect();
  if (item.bottom > panel.bottom) contentsList.scrollTop += item.bottom - panel.bottom + 6;
  if (item.top < panel.top) contentsList.scrollTop -= panel.top - item.top + 6;
}

function scheduleCurrentSection() {
  if (!sectionFrame) sectionFrame = requestAnimationFrame(updateCurrentSection);
}

function fitContents() {
  contents.open = !contentsBreakpoint.matches;
  scheduleCurrentSection();
}

contents.addEventListener("click", (event) => {
  if (contentsBreakpoint.matches && event.target.closest("a")) contents.open = false;
});
contentsBreakpoint.addEventListener("change", fitContents);
addEventListener("scroll", scheduleCurrentSection, { passive: true });
addEventListener("resize", scheduleCurrentSection, { passive: true });
document.fonts?.ready.then(scheduleCurrentSection);
fitContents();
