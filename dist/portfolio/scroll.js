(() => {
  const panels = [...document.querySelectorAll(".portfolio-case, .portfolio-close")];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const menu = document.getElementById("menu-panel");
  const supportsScrollEnd = "onscrollend" in document;
  let previousPosition = window.scrollY;
  let direction = 0;
  let settleTimer;

  function alignNearbyPanel() {
    if (!direction || reducedMotion.matches || menu.open) return;

    const maxDistance = Math.min(window.innerHeight * 0.16, 144);
    const distance = panels
      .map(panel => panel.getBoundingClientRect().top)
      .find(top => top * direction > 1 && Math.abs(top) <= maxDistance);

    if (distance !== undefined) window.scrollBy({ top: distance, behavior: "smooth" });
  }

  window.addEventListener("scroll", () => {
    const position = window.scrollY;
    direction = Math.sign(position - previousPosition);
    previousPosition = position;
    if (!supportsScrollEnd) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(alignNearbyPanel, 160);
    }
  }, { passive: true });

  if (supportsScrollEnd) document.addEventListener("scrollend", alignNearbyPanel);
})();
