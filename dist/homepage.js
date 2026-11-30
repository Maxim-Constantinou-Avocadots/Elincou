const motion = matchMedia("(prefers-reduced-motion: reduce)");
const mobile = matchMedia("(max-width: 960px)");
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const byId = (id) => document.getElementById(id);

function revealPage() {
  const loader = byId("loader");
  const count = byId("loader-count");
  const bar = byId("loader-bar");
  const body = document.body;

  if (motion.matches || location.hash) {
    body.classList.add("is-loaded", "intro-skip");
    loader.remove();
    return;
  }

  let duration = 860;
  try {
    if (sessionStorage.getItem("elincou-intro-seen")) duration = 540;
    sessionStorage.setItem("elincou-intro-seen", "true");
  } catch {
    // The same entrance works when session storage is unavailable.
  }
  loader.style.setProperty("--intro-time", duration + "ms");

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    count.textContent = "100%";
    bar.style.transform = "scaleX(1)";
    body.classList.add("is-loaded");
    loader.classList.add("is-done");
    const cleanup = () => loader.remove();
    if (motion.matches) {
      cleanup();
      return;
    }
    loader.addEventListener("transitionend", (event) => {
      if (event.target === loader && event.propertyName === "transform") cleanup();
    });
    setTimeout(cleanup, 950);
  }

  const start = performance.now();
  function tick(now) {
    if (finished) return;
    const fraction = clamp((now - start) / duration);
    const progress = 1 - (1 - fraction) ** 1.8;
    count.textContent = String(Math.round(progress * 100)).padStart(3, "0") + "%";
    bar.style.transform = `scaleX(${progress})`;
    if (fraction < 1 && !motion.matches) requestAnimationFrame(tick);
    else finish();
  }
  requestAnimationFrame(tick);
  setTimeout(finish, duration + 120);
}

function setupMenu() {
  const toggle = byId("menu-toggle");
  const menu = byId("menu-panel");
  toggle.addEventListener("click", () => {
    menu.showModal();
    toggle.setAttribute("aria-expanded", "true");
  });

  // The native dialog handles Escape, focus containment and focus restoration.
  menu.addEventListener("close", () => toggle.setAttribute("aria-expanded", "false"));
  menu.querySelector('a[aria-current="page"]')?.addEventListener("click", (event) => {
    if (event.currentTarget.hash !== "#top") event.preventDefault();
    menu.close();
  });
}

function setupReveals() {
  const reveal = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("in");
      reveal.unobserve(entry.target);
    }
  }, { threshold: .13, rootMargin: "0px 0px -6% 0px" });
  for (const section of document.querySelectorAll("[data-reveal]")) reveal.observe(section);

  const counts = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      counts.unobserve(element);
      const total = Number(element.dataset.count);
      if (motion.matches) continue;
      const start = performance.now();
      const tick = (now) => {
        const fraction = motion.matches ? 1 : clamp((now - start) / 1250);
        element.textContent = Math.round(total * (1 - (1 - fraction) ** 4)).toLocaleString("en-US");
        if (fraction < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }, { threshold: .4 });
  document.querySelectorAll("[data-count]").forEach((element) => counts.observe(element));
}

function setupSmoothWheel() {
  const menu = byId("menu-panel");
  let frame = 0;
  let position = 0;
  let destination = 0;
  let lastWritten = 0;
  let lastTime = 0;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function step(time) {
    // Yield immediately if the browser moved the page through another input.
    if (motion.matches || Math.abs(window.scrollY - lastWritten) > 2) {
      stop();
      return;
    }
    const elapsed = Math.max(0, time - lastTime);
    lastTime = time;
    position += (destination - position) * (1 - Math.exp(-elapsed / 82));
    const settled = Math.abs(destination - position) < .75;
    window.scrollTo({ top: settled ? destination : position, behavior: "instant" });
    lastWritten = window.scrollY;
    frame = settled ? 0 : requestAnimationFrame(step);
  }

  window.addEventListener("wheel", (event) => {
    const localScroll = event.target.closest?.("[data-native-scroll]");
    if (motion.matches || menu.open || event.defaultPrevented || !event.cancelable
        || (localScroll && localScroll.scrollHeight > localScroll.clientHeight)
        || event.ctrlKey || event.metaKey || event.shiftKey
        || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
      stop();
      return;
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    const current = window.scrollY;
    const limit = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const distance = event.deltaY * unit;
    const continuing = frame && Math.abs(current - lastWritten) <= 2;
    const reversing = continuing && distance * (destination - current) < 0;
    const next = clamp((continuing && !reversing ? destination : current) + distance, 0, limit);
    if (next === current && !continuing) return;
    event.preventDefault();
    destination = next;
    if (!continuing || reversing) {
      position = current;
      lastWritten = current;
    }
    if (!frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(step);
    }
  }, { passive: false });
  window.addEventListener("pointerdown", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  window.addEventListener("keydown", stop);
  window.addEventListener("hashchange", stop);
  window.addEventListener("resize", stop);
  motion.addEventListener("change", stop);
}

function setupDirectionalNavigation() {
  const header = byId("site-head");
  const expertise = byId("expertise");
  let directionAnchor = Math.max(0, window.scrollY);
  let scrollingDown = false;
  let frame = 0;

  function update() {
    frame = 0;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const position = clamp(scrollY, 0, maxScroll);
    const delta = position - directionAnchor;
    if (Math.abs(delta) >= 5) {
      scrollingDown = delta > 0;
      directionAnchor = position;
    }
    const expertiseBox = expertise?.getBoundingClientRect();
    const inExpertise = expertiseBox && expertiseBox.top < header.offsetHeight && expertiseBox.bottom > 0;
    header.classList.toggle("elincou-nav--hidden", inExpertise || (position >= 5 && scrollingDown));
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule, { passive: true });
  document.fonts?.ready.then(schedule);
  schedule();
}

function setupScroll() {
  const expertise = byId("expertise");
  const track = byId("hs-track");
  const current = byId("hs-current");
  const expertiseProgress = byId("hs-progress");
  const cards = [...document.querySelectorAll(".pcard")];
  const vision = byId("vision");
  const visionText = byId("fill-text");
  const visionBar = byId("fill-bar");
  const highlights = new Set(["trusted", "scientific", "partner", "progress."]);
  const words = visionText.textContent.trim().split(/\s+/).map((word) => {
    const span = document.createElement("span");
    span.className = highlights.has(word.toLowerCase()) ? "fw fw--hl" : "fw";
    span.textContent = word;
    return span;
  });
  visionText.replaceChildren(...words.flatMap((word, index) => index ? [" ", word] : [word]));

  let frame = 0;
  let trackOffset = 0;
  let visibleWords = -1;
  const update = () => {
    frame = 0;
    const height = window.innerHeight;
    const noMotion = motion.matches;
    const stacked = mobile.matches || noMotion;
    const expertiseBox = expertise.getBoundingClientRect();
    const extent = Math.max(1, expertiseBox.height - height);
    const expertiseFraction = clamp(-expertiseBox.top / extent);
    const gutter = Number.parseFloat(getComputedStyle(track).paddingLeft) || 0;
    const trackDistance = Math.max(0, track.scrollWidth - document.documentElement.clientWidth + gutter);
    const target = stacked ? 0 : -expertiseFraction * trackDistance;
    trackOffset = stacked ? 0 : trackOffset + (target - trackOffset) * .14;
    if (Math.abs(target - trackOffset) < .4) trackOffset = target;
    track.style.transform = stacked ? "" : `translate3d(${trackOffset}px,0,0)`;
    expertiseProgress.style.width = `${expertiseFraction * 100}%`;
    current.textContent = String(clamp(Math.floor(cards.length * expertiseFraction) + 1, 1, cards.length)).padStart(2, "0");

    const cardPositions = stacked ? [] : cards.map((card) => card.getBoundingClientRect());
    cards.slice(0, -1).forEach((card, index) => {
      const box = cardPositions[index];
      const next = cardPositions[index + 1];
      const overlap = stacked ? 0 : clamp(1 - (next.top - box.top) / box.height);
      card.style.transform = overlap ? `scale(${1 - .05 * overlap}) translateY(${-14 * overlap}px)` : "";
      card.style.filter = overlap ? `brightness(${1 - .12 * overlap})` : "";
    });

    const visionBox = vision.getBoundingClientRect();
    const visionDistance = Math.max(1, .82 * (visionBox.height - height));
    const visionFraction = noMotion || visionBox.height <= height + 20
      ? 1 : clamp(-visionBox.top / visionDistance);
    const count = Math.round(visionFraction * words.length);
    if (count !== visibleWords) {
      words.forEach((word, index) => word.classList.toggle("on", index < count));
      visibleWords = count;
    }
    visionBar.style.transform = `scaleX(${visionFraction})`;

    if (trackOffset !== target) schedule();
  };
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule, { passive: true });
  motion.addEventListener("change", schedule);
  document.fonts?.ready.then(schedule);
  schedule();
}

function setupVideos() {
  const playing = new Set();
  const sync = (video) => {
    if (playing.has(video) && !motion.matches && !document.hidden && !video.hasAttribute("data-paused")) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) playing.add(target);
      else playing.delete(target);
      sync(target);
    }
  }, { threshold: .24 });
  const videos = [...document.querySelectorAll("video")];
  videos.forEach((video) => {
    video.muted = true;
    observer.observe(video);
    video.addEventListener("footer-motion-change", () => sync(video));
  });
  document.addEventListener("visibilitychange", () => videos.forEach(sync));
  motion.addEventListener("change", () => videos.forEach(sync));
}

function setupFooter() {
  const carousel = byId("footer-values");
  const controls = carousel.querySelector(".elincou-footer__controls");
  const pause = carousel.querySelector(".elincou-footer__pause");
  const slides = [...carousel.querySelectorAll(".elincou-footer__slide")];
  const buttons = [...carousel.querySelectorAll(".elincou-footer__pages button")];
  const slideGroup = carousel.querySelector(".elincou-footer__slides");
  const video = document.querySelector("[data-footer-video]");
  let active = 0;
  let timer;
  let visible = false;
  let paused = false;
  let hover = false;

  function showSlide(index) {
    active = index;
    slides.forEach((slide, position) => {
      const selected = position === index;
      slide.setAttribute("aria-hidden", String(!selected));
      slide.inert = !selected;
      if (selected) buttons[position].setAttribute("aria-current", "true");
      else buttons[position].removeAttribute("aria-current");
    });
  }

  function syncRotation() {
    clearInterval(timer);
    const manual = paused || motion.matches || hover || carousel.contains(document.activeElement);
    slideGroup.setAttribute("aria-live", manual ? "polite" : "off");
    if (manual || !visible || document.hidden) return;
    timer = setInterval(() => showSlide((active + 1) % slides.length), 6000);
  }

  buttons.forEach((button, index) => button.addEventListener("click", () => {
    slideGroup.setAttribute("aria-live", "polite");
    showSlide(index);
    syncRotation();
  }));
  pause.addEventListener("click", () => {
    paused = !paused;
    pause.classList.toggle("is-paused", paused);
    pause.setAttribute("aria-label", paused ? "Resume footer animation" : "Pause footer animation");
    video.toggleAttribute("data-paused", paused);
    video.dispatchEvent(new Event("footer-motion-change"));
    syncRotation();
  });
  carousel.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    hover = true;
    syncRotation();
  });
  carousel.addEventListener("pointerleave", () => {
    hover = false;
    syncRotation();
  });
  carousel.addEventListener("focusin", syncRotation);
  carousel.addEventListener("focusout", () => requestAnimationFrame(syncRotation));
  document.addEventListener("visibilitychange", syncRotation);
  function updatePreference() {
    pause.hidden = motion.matches;
    syncRotation();
  }
  motion.addEventListener("change", updatePreference);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncRotation();
  }, { threshold: .2 }).observe(carousel);
  controls.hidden = false;
  updatePreference();
}

function setupFaq() {
  const list = byId("faq-list");
  const questions = [...list.querySelectorAll(".faq__q")];
  const number = byId("faq-big-num");
  let updateNumber = 0;

  function setExpanded(question, expanded) {
    const panel = byId(question.getAttribute("aria-controls"));
    question.setAttribute("aria-expanded", String(expanded));
    question.closest(".faq").classList.toggle("is-open", expanded);
    panel.inert = !expanded;
    panel.setAttribute("aria-hidden", String(!expanded));
  }

  questions.forEach((question, index) => question.addEventListener("click", () => {
    const expanding = question.getAttribute("aria-expanded") !== "true";
    for (const item of questions) setExpanded(item, expanding && item === question);
    if (!expanding) return;
    clearTimeout(updateNumber);
    const next = String(index + 1).padStart(2, "0");
    if (motion.matches) {
      number.textContent = next;
      return;
    }
    number.classList.remove("is-settled", "is-entering");
    number.classList.add("is-rolling");
    updateNumber = setTimeout(() => {
      number.textContent = next;
      number.classList.remove("is-rolling");
      number.classList.add("is-entering");
      requestAnimationFrame(() => requestAnimationFrame(() => {
        number.classList.remove("is-entering");
        number.classList.add("is-settled");
      }));
    }, 220);
  }));
}

function setupMarquee() {
  const marquee = document.querySelector(".el-marquee");
  if (!marquee) return;

  const track = marquee.querySelector(".el-marquee__track");
  const groups = track.children;
  const motif = groups[0].firstElementChild;

  function fitTrack() {
    const motifWidth = motif.getBoundingClientRect().width;
    if (motifWidth === 0) return;

    // Either half of the track must cover the viewport at the loop boundary.
    const repetitions = Math.max(1, Math.ceil(marquee.clientWidth / motifWidth));
    for (const group of groups) {
      while (group.childElementCount < repetitions) group.append(motif.cloneNode(true));
      while (group.childElementCount > repetitions) group.lastElementChild.remove();
    }
    track.style.setProperty("--marquee-duration", repetitions * 30 + "s");
    track.classList.add("is-ready");
  }

  fitTrack();
  const observer = new ResizeObserver(fitTrack);
  observer.observe(marquee);
  observer.observe(motif);
}

revealPage();
setupMenu();
setupReveals();
setupDirectionalNavigation();
if (byId("expertise")) setupScroll();
if (!document.documentElement.classList.contains("portfolio-scroll")) setupSmoothWheel();
setupVideos();
if (byId("faq-list")) setupFaq();
setupFooter();
setupMarquee();
