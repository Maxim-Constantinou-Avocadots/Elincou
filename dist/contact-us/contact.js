const form = document.getElementById("enquiry-form");
const message = form.elements.message;
const prompts = {
  Instruments: "Which instrument or application are you interested in?",
  "Technical support": "Which instrument do you use, and what do you need help with?",
  Partnerships: "Tell us about your organisation and the partnership you have in mind.",
  "General enquiry": "How can our team help?",
};

form.addEventListener("change", (event) => {
  if (event.target.name === "topic") message.placeholder = prompts[event.target.value];
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = new FormData(form);
  const signature = [fields.get("name").trim(), fields.get("organisation").trim()].filter(Boolean);
  const body = [fields.get("message").trim(), "", ...signature].join("\r\n");
  const subject = fields.get("topic") + " enquiry";
  form.querySelector("[role=status]").textContent = "Send your draft from your email app. You can also use the online form.";
  location.href = "mailto:hello@elincou.com?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
});
form.hidden = false;

const art = document.querySelector(".contact-art");
const stack = art.querySelector(".optic-stack");
const interactive = matchMedia("(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)");
art.addEventListener("pointermove", (event) => {
  if (!interactive.matches) return;
  const bounds = art.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  stack.style.setProperty("--tilt-x", x * 18 + "deg");
  stack.style.setProperty("--tilt-y", -y * 12 + "deg");
});
function resetTilt() {
  stack.style.removeProperty("--tilt-x");
  stack.style.removeProperty("--tilt-y");
}
art.addEventListener("pointerleave", resetTilt);
interactive.addEventListener("change", resetTilt);
