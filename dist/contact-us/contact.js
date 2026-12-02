// Contact page — sends the enquiry form to the live "Contact enquiry" form in Wix Forms, and shows
// the office-hours status in the hero. The Wix schema is the source of truth: labels, required
// flags and length limits are read from it at load, and the submission is built from it.
import { getForm } from "/js/wix/wix-forms.js";
import { toSubmissionValues, createSubmission } from "/js/wix/wix-forms-submissions.js";
import { errorsForField, mapSubmissionErrors } from "/js/wix/wix-form-validate.js";
import * as read from "/js/wix/wix-form-schema-utils.js";
import { WIX_FORMS } from "/js/wix/wix-forms.config.js";

const FALLBACK = "Please try again in a moment, or email hello@elincou.com.";
const PHONE_HINT = "Include your country code, for example +357 followed by your number.";
const PROMPTS = {
  Instruments: "Which instrument or application are you interested in?",
  "Technical support": "Which instrument do you use, and what do you need help with?",
  Partnerships: "Tell us about your organisation and the partnership you have in mind.",
  "General enquiry": "How can our team help?",
};

officeStatus();
setupEnquiry(document.getElementById("enquiry-form"));

async function setupEnquiry(form) {
  if (!form) return;
  const done = document.querySelector("[data-form-done]");
  const formError = form.querySelector("[data-form-error]");
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton.querySelector("[data-submit-label]");
  const message = form.querySelector("textarea");
  const count = document.querySelector("#enquiry-count span");
  const topicName = form.querySelector('input[type="radio"]').name;
  const config = WIX_FORMS[form.dataset.wixForm];

  // The form is usable straight away; the schema only sharpens validation and wording.
  form.hidden = false;

  form.addEventListener("change", (event) => {
    if (event.target.name === topicName) message.placeholder = PROMPTS[event.target.value] || "";
  });
  message.addEventListener("input", () => {
    count.textContent = message.value.length;
  });

  let fields = [];
  let defaultSubmit = submitLabel.textContent;
  let ready = false;
  const loaded = getForm(config.formId)
    .then((schema) => {
      fields = read.orderedInputs(schema).filter((field) => form.elements[read.targetOf(field)]);
      const missing = read.orderedInputs(schema).filter((field) => !form.elements[read.targetOf(field)]);
      if (missing.some(read.isRequired)) throw new Error("Required fields have no control: " + missing.map(read.targetOf));
      const submitText = read.submitTextOf(schema);
      if (submitText) defaultSubmit = submitLabel.textContent = submitText;
      ready = true;
    })
    .catch((error) => console.error("Contact form: could not load the Wix form", error));

  const valueOf = (target) => {
    const control = form.elements[target];
    return control instanceof RadioNodeList ? control.value : control.value;
  };
  const collect = () => Object.fromEntries(fields.map((field) => [read.targetOf(field), valueOf(read.targetOf(field))]));

  const check = (field, values) => {
    const target = read.targetOf(field);
    const errors = errorsForField(field, values);
    if (errors[target] && read.validationOf(field).format === "PHONE") return PHONE_HINT;
    return errors[target] || "";
  };

  const show = (target, text) => {
    const node = form.querySelector(`#err-${target}`);
    const control = form.elements[target];
    if (node) node.textContent = text;
    if (!(control instanceof RadioNodeList)) {
      if (text) control.setAttribute("aria-invalid", "true");
      else control.removeAttribute("aria-invalid");
    }
  };

  // Clear a field's error as soon as it is fixed; validate again when leaving a touched field.
  const touched = new Set();
  form.addEventListener("input", (event) => {
    const field = fields.find((f) => read.targetOf(f) === event.target.name);
    if (field && touched.has(event.target.name) && !check(field, collect())) show(event.target.name, "");
  });
  form.addEventListener("focusout", (event) => {
    const field = fields.find((f) => read.targetOf(f) === event.target.name);
    if (!field || !event.target.value) return;
    touched.add(event.target.name);
    show(event.target.name, check(field, collect()));
  });

  const setBusy = (busy) => {
    submitButton.disabled = busy;
    form.setAttribute("aria-busy", String(busy));
    submitLabel.textContent = busy ? "Sending…" : defaultSubmit;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.textContent = "";
    await loaded;
    if (!ready) {
      formError.textContent = "The enquiry form isn't available right now. " + FALLBACK;
      return;
    }

    const values = collect();
    let firstInvalid = null;
    for (const field of fields) {
      const target = read.targetOf(field);
      const text = check(field, values);
      show(target, text);
      touched.add(target);
      if (text && !firstInvalid) firstInvalid = form.elements[target];
    }
    if (firstInvalid) {
      (firstInvalid instanceof RadioNodeList ? firstInvalid[0] : firstInvalid).focus();
      return;
    }

    setBusy(true);
    try {
      await createSubmission(config.formId, toSubmissionValues(fields, values));
      showDone(values);
    } catch (error) {
      console.error("Contact form: submission failed", error);
      const mapped = mapSubmissionErrors(error, fields);
      const paths = Object.keys(mapped);
      if (paths.length) {
        for (const [path, text] of Object.entries(mapped)) show(path.split("/")[0], text);
        form.elements[paths[0].split("/")[0]]?.focus?.();
      } else {
        formError.textContent = "Your enquiry couldn't be sent. " + FALLBACK;
      }
    } finally {
      setBusy(false);
    }
  });

  function showDone(values) {
    const first = form.querySelector('[autocomplete="given-name"]').value.trim();
    done.querySelector("[data-done-title]").textContent = first ? `Thank you, ${first}.` : "Thank you.";
    done.querySelector("[data-done-topic]").textContent = String(values[topicName] || "your request").toLowerCase();
    form.hidden = true;
    done.hidden = false;
    done.querySelector("[data-done-title]").focus();
  }

  done.querySelector("[data-done-again]").addEventListener("click", () => {
    form.reset();
    count.textContent = "0";
    message.placeholder = PROMPTS.Instruments;
    touched.clear();
    for (const field of fields) show(read.targetOf(field), "");
    done.hidden = true;
    form.hidden = false;
    form.querySelector('input[type="radio"]').focus();
  });
}

// Office hours are Mon–Fri, 08:00–17:00 in Cyprus; technical assistance runs around the clock.
function officeStatus() {
  const status = document.getElementById("office-status");
  if (!status) return;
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
}
