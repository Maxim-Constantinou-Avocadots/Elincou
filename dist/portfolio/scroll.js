(() => {
  const cases = [...document.querySelectorAll(".po-stop, .portfolio-case")];
  const footer = document.querySelector(".elincou-footer");
  const menu = document.getElementById("menu-panel");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const nativeTouchSnap = matchMedia("(hover: none) and (pointer: coarse)");
  const gestureThreshold = 96;
  const gesturePause = 185;
  const transitionDuration = 720;
  const edgeTolerance = 2;
  let frame = 0;
  let wheelTotal = 0;
  let lastWheelTime = -Infinity;
  let gestureUsed = false;

  function destinationFor(direction, distance) {
    const position = window.scrollY;
    const starts = cases.map(panel => panel.getBoundingClientRect().top + position);
    const footerTop = footer.getBoundingClientRect().top + position;
    const scrollLimit = document.documentElement.scrollHeight - window.innerHeight;
    const footerStop = Math.min(footerTop, scrollLimit);
    const first = starts[0];
    const projected = position + direction * distance;

    if (position < first - edgeTolerance) {
      return direction > 0 && projected >= first - edgeTolerance ? first : null;
    }
    if (position >= footerStop - edgeTolerance) {
      if (direction > 0 || projected >= footerStop - edgeTolerance) return null;
      return starts.at(-1);
    }

    const index = starts.findLastIndex(top => top <= position + edgeTolerance);
    const nextTop = starts[index + 1] ?? footerTop;
    const lastReadablePosition = nextTop - window.innerHeight;

    // Keep all text reachable when zoom or a short viewport makes a panel taller than the screen.
    if (lastReadablePosition > starts[index] + edgeTolerance) {
      if (direction > 0 && position < lastReadablePosition - edgeTolerance) return null;
      if (direction < 0 && position > starts[index] + edgeTolerance) return null;
    }
    return direction > 0 ? Math.min(nextTop, footerStop) : starts[index - 1] ?? 0;
  }

  function cancelTransition() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function glideTo(destination) {
    const from = window.scrollY;
    const start = performance.now();
    function step(now) {
      const progress = Math.min(1, (now - start) / transitionDuration);
      const eased = (1 - Math.cos(Math.PI * progress)) / 2;
      window.scrollTo({ top: from + (destination - from) * eased, behavior: "instant" });
      frame = progress < 1 ? requestAnimationFrame(step) : 0;
    }
    frame = requestAnimationFrame(step);
  }

  window.addEventListener("wheel", event => {
    if (reducedMotion.matches || nativeTouchSnap.matches || menu.open || event.defaultPrevented
        || !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey
        || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;

    const now = performance.now();
    if (now - lastWheelTime > gesturePause) {
      gestureUsed = false;
      wheelTotal = 0;
    }
    lastWheelTime = now;
    if (frame || gestureUsed) {
      event.preventDefault();
      gestureUsed = true;
      return;
    }

    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    const delta = event.deltaY * unit;
    const direction = Math.sign(delta);
    if (wheelTotal * delta < 0) wheelTotal = 0;

    const destination = destinationFor(direction, Math.abs(delta));
    if (destination === null) {
      wheelTotal = 0;
      return;
    }

    event.preventDefault();
    wheelTotal += delta;
    if (Math.abs(wheelTotal) < gestureThreshold) return;
    gestureUsed = true;
    glideTo(destination);
  }, { passive: false });

  window.addEventListener("keydown", event => {
    if (reducedMotion.matches || nativeTouchSnap.matches || menu.open || event.defaultPrevented
        || event.altKey || event.ctrlKey || event.metaKey
        || document.activeElement?.closest("a, button, input, textarea, select, [contenteditable]")) return;
    const directions = { ArrowDown: 1, ArrowUp: -1, PageDown: 1, PageUp: -1, " ": event.shiftKey ? -1 : 1 };
    const direction = directions[event.key];
    if (!direction) return;
    const distance = event.key.startsWith("Arrow") ? 40 : window.innerHeight;
    const destination = destinationFor(direction, distance);
    if (destination === null) return;
    event.preventDefault();
    if (!frame && !event.repeat) glideTo(destination);
  });

  window.addEventListener("pointerdown", cancelTransition);
  window.addEventListener("hashchange", cancelTransition);
  window.addEventListener("resize", cancelTransition);
  reducedMotion.addEventListener("change", cancelTransition);
})();
