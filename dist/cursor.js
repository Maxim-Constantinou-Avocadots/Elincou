const pointer = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
const nativeControls = "input, textarea, select, iframe, dialog[open], [contenteditable]:not([contenteditable='false'])";
const interactiveControls = "a:any-link, button:enabled, summary, [role='button']:not([aria-disabled='true'])";

const cursor = document.createElement("div");
cursor.className = "elincou-cursor";
cursor.setAttribute("aria-hidden", "true");
cursor.hidden = true;
cursor.innerHTML = `
  <div class="elincou-cursor__glow"></div>
  <div class="elincou-cursor__arrow">
    <svg viewBox="0 0 27 30" focusable="false">
      <path d="M4.6 3.2 23 11.6c.8.4.7 1.5-.2 1.7l-7.9 2.2-3.8 7.3c-.4.8-1.6.7-1.8-.2L3.2 4.5c-.3-1 .5-1.8 1.4-1.3Z"
        fill="#101010" stroke="#fff" stroke-width="1.45" stroke-linejoin="round"/>
    </svg>
  </div>`;
document.body.append(cursor);
const [glow, arrow] = cursor.children;

let target;
let pointerX = 0;
let pointerY = 0;
let glowX = 0;
let glowY = 0;
let frame = 0;
let previousTime = 0;

function positionCursor() {
  // Keep the arrow tip aligned with the actual click point.
  arrow.style.transform = `translate3d(${pointerX - 4}px, ${pointerY - 3}px, 0)`;
  glow.style.transform = `translate3d(${glowX - 16}px, ${glowY - 15}px, 0)`;
}

function render(time) {
  const elapsed = previousTime ? time - previousTime : 16;
  const blend = 1 - Math.exp(-elapsed / 36);
  previousTime = time;
  glowX += (pointerX - glowX) * blend;
  glowY += (pointerY - glowY) * blend;
  positionCursor();
  frame = Math.hypot(pointerX - glowX, pointerY - glowY) > 0.25
    ? requestAnimationFrame(render)
    : 0;
}

function hide() {
  target?.classList.remove("elincou-cursor-target");
  target = undefined;
  cursor.classList.remove("is-visible", "is-pressed", "is-interactive");
  cancelAnimationFrame(frame);
  frame = 0;
  previousTime = 0;
}

function move(event) {
  if (!pointer.matches || event.pointerType !== "mouse" || !(event.target instanceof Element)) {
    if (target) hide();
    return;
  }

  if (cursor.hidden && getComputedStyle(cursor).position !== "fixed") return;

  pointerX = event.clientX;
  pointerY = event.clientY;
  if (target !== event.target) {
    target?.classList.remove("elincou-cursor-target");
    const next = event.target;
    const native = getComputedStyle(next).cursor;
    if (next.closest(nativeControls) || !["auto", "default", "pointer"].includes(native)) {
      hide();
      return;
    }
    target = next;
    target.classList.add("elincou-cursor-target");
    cursor.classList.toggle("is-interactive", native === "pointer" || Boolean(next.closest(interactiveControls)));
  }
  if (!cursor.classList.contains("is-visible")) {
    glowX = pointerX;
    glowY = pointerY;
    cursor.hidden = false;
    positionCursor();
    cursor.classList.add("is-visible");
  }
  if (!frame) {
    previousTime = 0;
    frame = requestAnimationFrame(render);
  }
}

const passive = { passive: true };
window.addEventListener("pointermove", move, passive);
window.addEventListener("pointerover", move, passive);
window.addEventListener("pointerout", (event) => {
  if (!event.relatedTarget) hide();
}, passive);
window.addEventListener("pointerdown", (event) => {
  if (target && event.pointerType === "mouse" && event.button === 0) cursor.classList.add("is-pressed");
}, passive);
window.addEventListener("pointerup", () => cursor.classList.remove("is-pressed"), passive);
window.addEventListener("pointercancel", hide, passive);
window.addEventListener("blur", hide);
window.addEventListener("pagehide", hide);
pointer.addEventListener("change", hide);
