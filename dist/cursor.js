const pointer = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
const nativeControls = "input, textarea, select, iframe, dialog[open], [contenteditable]:not([contenteditable='false'])";

const cursor = document.createElement("div");
cursor.className = "elincou-cursor";
cursor.setAttribute("aria-hidden", "true");
cursor.hidden = true;
cursor.innerHTML = `
  <div class="elincou-cursor__arrow">
    <svg viewBox="0 0 27 30" focusable="false">
      <path d="M4.6 3.2 23 11.6c.8.4.7 1.5-.2 1.7l-7.9 2.2-3.8 7.3c-.4.8-1.6.7-1.8-.2L3.2 4.5c-.3-1 .5-1.8 1.4-1.3Z"
        fill="#101010" stroke="#fff" stroke-width="1.45" stroke-linejoin="round"/>
    </svg>
  </div>`;
document.body.append(cursor);
const arrow = cursor.firstElementChild;

let target;

function hide() {
  target?.classList.remove("elincou-cursor-target");
  target = undefined;
  cursor.classList.remove("is-visible", "is-pressed");
}

function move(event) {
  if (!pointer.matches || event.pointerType !== "mouse" || !(event.target instanceof Element)) {
    if (target) hide();
    return;
  }

  if (cursor.hidden && getComputedStyle(cursor).position !== "fixed") return;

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
  }
  // Keep the arrow tip aligned with the actual click point.
  arrow.style.transform = `translate3d(${event.clientX - 4}px, ${event.clientY - 3}px, 0)`;
  cursor.hidden = false;
  cursor.classList.add("is-visible");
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
