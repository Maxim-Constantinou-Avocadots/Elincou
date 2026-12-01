const form = document.getElementById("enquiry-form");
const message = form.elements.message;
const count = document.querySelector("#enquiry-count span");
const prompts = {
  Instruments: "Which instrument or application are you interested in?",
  "Technical support": "Which instrument do you use, and what do you need help with?",
  Partnerships: "Tell us about your organisation and the partnership you have in mind.",
  "General enquiry": "How can our team help?",
};

form.addEventListener("change", (event) => {
  if (event.target.name === "topic") message.placeholder = prompts[event.target.value];
});

message.addEventListener("input", () => {
  count.textContent = message.value.length;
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

// Office hours are Mon–Fri, 08:00–17:00 in Cyprus; technical assistance runs around the clock.
const status = document.getElementById("office-status");
try {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Nicosia", weekday: "short", hour: "numeric", hourCycle: "h23" })
      .formatToParts(new Date())
      .map(({ type, value }) => [type, value])
  );
  const hour = Number(parts.hour);
  const open = !["Sat", "Sun"].includes(parts.weekday) && hour >= 8 && hour < 17;
  status.classList.toggle("is-open", open);
  status.querySelector(".ct-status__text").textContent = open
    ? "Office open now · Mon–Fri, 08:00–17:00 EET"
    : "Office closed · 24/7 technical assistance";
} catch {
  // Keep the static support line when time zone data is unavailable.
}
