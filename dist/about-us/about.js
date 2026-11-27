function setupPartnershipReveal() {
  const section = byId("partnership");
  const pin = section.querySelector(".about-statement__pin");
  const heading = byId("statement-text");
  const words = [];
  let textLength = 0;
  let frame = 0;
  let pinned = false;

  function wrapWords() {
    const label = heading.textContent;
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    for (const node of textNodes) {
      const fragment = document.createDocumentFragment();
      for (const token of node.textContent.match(/\s+|\S+/g) || []) {
        const start = textLength;
        textLength += token.length;
        if (/^\s/.test(token)) {
          fragment.append(token);
          continue;
        }
        const word = document.createElement("span");
        const ink = document.createElement("span");
        word.className = "about-statement__word";
        word.setAttribute("aria-hidden", "true");
        ink.dataset.ink = token;
        word.append(token, ink);
        fragment.append(word);
        words.push({ ink, start, length: token.length, fill: -1 });
      }
      node.replaceWith(fragment);
    }
    heading.setAttribute("aria-label", label);
  }

  function update() {
    frame = 0;
    if (!pinned) return;
    const box = section.getBoundingClientRect();
    const progress = clamp((-box.top / Math.max(1, box.height - pin.offsetHeight) - .04) / .86);
    const cursor = progress * textLength;
    for (const word of words) {
      const fill = Math.round(clamp((cursor - word.start) / word.length) * 100);
      if (word.fill === fill) continue;
      word.fill = fill;
      word.ink.style.setProperty("--fill", fill + "%");
    }
  }

  function schedule() {
    if (!frame && pinned) frame = requestAnimationFrame(update);
  }

  function layout() {
    const availableHeight = window.innerHeight;
    pinned = !motion.matches && heading.offsetHeight + 72 <= availableHeight;
    section.classList.toggle("is-pinned", pinned);
    schedule();
  }

  wrapWords();
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", layout, { passive: true });
  motion.addEventListener("change", layout);
  document.fonts?.ready.then(layout);
  layout();
}

setupPartnershipReveal();

function setupHistoryCarousel() {
  const section = byId("history");
  const track = byId("history-milestones");
  const controls = section.querySelector(".about-history__controls");
  const range = byId("history-range");
  const milestones = Array.from(track.children);
  const arrows = Array.from(controls.querySelectorAll("[data-history-step]"));
  const yearList = controls.querySelector(".about-history__years");
  let visibleCount = 1;
  let first = 0;
  let destination = null;
  let cardStep = 0;
  let frame = 0;

  const maxStart = () => milestones.length - visibleCount;
  const number = (index) => String(index).padStart(2, "0");
  const years = milestones.map((milestone, index) => {
    const year = milestone.querySelector("time").textContent;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = year;
    button.setAttribute("aria-label", "Show " + year + " milestone");
    button.setAttribute("aria-controls", track.id);
    button.addEventListener("click", () => goTo(index));
    return button;
  });

  function update() {
    frame = 0;
    if (!cardStep) return;
    first = clamp(Math.round(track.scrollLeft / cardStep), 0, maxStart());
    const end = first + visibleCount;
    const label = visibleCount === 1 ? number(end) : number(first + 1) + "–" + number(end);
    const status = label + " / " + number(milestones.length);
    if (range.textContent !== status) range.textContent = status;
    years.forEach((button, index) => {
      const visible = index >= first && index < end;
      button.toggleAttribute("data-visible", visible);
      milestones[index].inert = !visible;
    });
    arrows[0].setAttribute("aria-disabled", String(first === 0));
    arrows[1].setAttribute("aria-disabled", String(first >= maxStart()));
  }

  function goTo(index, instant = false) {
    const next = clamp(index, 0, maxStart());
    const position = Math.min(cardStep * next, track.scrollWidth - track.clientWidth);
    if (Math.abs(track.scrollLeft - position) < 1 && destination === null) return;
    destination = next;
    track.scrollTo({ left: position, behavior: instant || motion.matches ? "instant" : "smooth" });
    if (instant || motion.matches) destination = null;
  }

  function layout() {
    visibleCount = Number(getComputedStyle(track).getPropertyValue("--history-columns"));
    cardStep = milestones[1].getBoundingClientRect().left - milestones[0].getBoundingClientRect().left;
    goTo(first, true);
    update();
  }

  yearList.append(...years);
  section.classList.add("is-carousel");
  controls.hidden = false;
  for (const arrow of arrows) {
    arrow.addEventListener("click", () => goTo((destination ?? first) + Number(arrow.dataset.historyStep)));
  }
  track.addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(update);
  }, { passive: true });
  for (const event of ["scrollend", "pointerdown", "wheel"]) {
    track.addEventListener(event, () => { destination = null; }, { passive: true });
  }
  new ResizeObserver(layout).observe(track);
  layout();
}

setupHistoryCarousel();
