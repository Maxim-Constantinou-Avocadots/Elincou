// Careers application form — wires the branded markup on the role pages and the general application
// page to the live "Careers application" form in Wix Forms. The schema is the source of truth: labels,
// required flags, length limits and dropdown options are read from it at load, and the submission is
// built from it, so a field the markup doesn't render can never be sent and vice versa.
import { getForm } from "/js/wix/wix-forms.js";
import { getMediaUploadUrl, toSubmissionValues, createSubmission } from "/js/wix/wix-forms-submissions.js";
import { errorsForField, mapSubmissionErrors } from "/js/wix/wix-form-validate.js";
import * as read from "/js/wix/wix-form-schema-utils.js";
import { WIX_FORMS } from "/js/wix/wix-forms.config.js";

const FILE_TYPES = ["pdf", "doc", "docx"];
const FILE_ACCEPT = ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PHONE_HINT = "Include your country code, for example +357 followed by your number.";
const FALLBACK = "Please try again in a moment, or email hello@elincou.com.";

for (const form of document.querySelectorAll("form[data-wix-form]")) setup(form);

async function setup(form) {
  const wrap = form.closest(".cr-formwrap");
  const loading = wrap.querySelector("[data-form-loading]");
  const done = wrap.querySelector("[data-form-done]");
  const formError = form.querySelector("[data-form-error]");
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton.querySelector("[data-submit-label]");
  const config = WIX_FORMS[form.dataset.wixForm];

  let schema;
  let fields = [];
  try {
    schema = await getForm(config.formId);
    fields = read.orderedInputs(schema);
  } catch (error) {
    console.error("Careers form: could not load the Wix form", error);
    loading.textContent = "The application form isn't available right now. " + FALLBACK;
    loading.setAttribute("role", "alert");
    return;
  }

  // Every input field in the schema needs a control here, or its value would be lost.
  const missing = fields.filter((field) => !form.elements[read.targetOf(field)]);
  if (missing.some(read.isRequired)) {
    console.error("Careers form: required fields have no control", missing.map(read.targetOf));
    loading.textContent = "The application form isn't available right now. " + FALLBACK;
    loading.setAttribute("role", "alert");
    return;
  }
  fields = fields.filter((field) => form.elements[read.targetOf(field)]);

  for (const field of fields) applySchema(form, field);
  for (const field of fields) if (read.componentTypeOf(field) === "DROPDOWN") enhanceSelect(form.elements[read.targetOf(field)]);
  const submitText = read.submitTextOf(schema);
  if (submitText) submitLabel.textContent = submitText;

  const values = {};
  const touched = new Set();
  const collect = () => {
    for (const field of fields) {
      const target = read.targetOf(field);
      const control = form.elements[target];
      values[target] = read.isFile(field) ? [...control.files] : control.value;
    }
    return values;
  };

  const check = (field) => {
    const target = read.targetOf(field);
    const errors = errorsForField(field, values);
    if (!errors[target] && read.isFile(field)) {
      const wrong = values[target].find((file) => !FILE_TYPES.includes(file.name.split(".").pop().toLowerCase()));
      if (wrong) errors[target] = `${read.labelOf(field)} must be a PDF or Word document.`;
    }
    if (errors[target] && read.validationOf(field).format === "PHONE") errors[target] = PHONE_HINT;
    return errors[target] || "";
  };

  const show = (target, message) => {
    const control = form.elements[target];
    const node = form.querySelector(`#err-${target}`);
    if (node) node.textContent = message;
    if (message) control.setAttribute("aria-invalid", "true");
    else control.removeAttribute("aria-invalid");
  };

  for (const field of fields) {
    const target = read.targetOf(field);
    const control = form.elements[target];
    const validateNow = () => {
      collect();
      show(target, check(field));
    };
    control.addEventListener("blur", () => {
      touched.add(target);
      validateNow();
    });
    control.addEventListener(read.isFile(field) ? "change" : "input", () => {
      if (read.isFile(field)) {
        const name = form.querySelector(`[data-file-name="${target}"]`);
        name.textContent = control.files[0]?.name || name.dataset.empty;
        name.classList.toggle("is-picked", Boolean(control.files[0]));
        touched.add(target);
      }
      if (touched.has(target) && (control.getAttribute("aria-invalid") || read.isFile(field))) validateNow();
    });
    if (read.componentTypeOf(field) === "DROPDOWN") control.addEventListener("change", () => {
      touched.add(target);
      validateNow();
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.textContent = "";
    collect();

    let firstInvalid = null;
    for (const field of fields) {
      const target = read.targetOf(field);
      const message = check(field);
      show(target, message);
      touched.add(target);
      if (message && !firstInvalid) firstInvalid = form.elements[target];
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    setBusy(true, "Uploading files…");
    try {
      const submission = toSubmissionValues(fields, { ...values });
      for (const field of fields.filter(read.isFile)) {
        const target = read.targetOf(field);
        const uploads = [];
        for (const file of values[target]) uploads.push(await uploadFile(config.formId, file));
        if (uploads.length) submission[target] = uploads;
      }
      setBusy(true, "Sending…");
      await createSubmission(config.formId, submission);
      showDone();
    } catch (error) {
      console.error("Careers form: submission failed", error);
      const mapped = mapSubmissionErrors(error, fields);
      const targets = Object.keys(mapped);
      if (targets.length) {
        for (const [path, message] of Object.entries(mapped)) show(path.split("/")[0], message);
        form.elements[targets[0].split("/")[0]]?.focus();
      } else {
        const upload = /^Could not (upload|get an upload URL)/.test(error.message);
        formError.textContent = upload
          ? `${error.message} Use a PDF or Word document and try again.`
          : "We couldn't send your application. " + FALLBACK;
      }
    } finally {
      setBusy(false);
    }
  });

  function setBusy(busy, text) {
    submitButton.disabled = busy;
    form.setAttribute("aria-busy", String(busy));
    submitLabel.textContent = busy ? text : submitText || "Submit application";
  }

  function showDone() {
    const first = form.querySelector('[autocomplete="given-name"]')?.value.trim();
    const position = form.querySelector("select")?.value;
    done.querySelector("[data-done-name]").textContent = first ? `Thank you, ${first}.` : "Thank you.";
    done.querySelector("[data-done-position]").textContent = position || "this position";
    form.hidden = true;
    done.hidden = false;
    done.querySelector("h3").focus();
  }

  loading.hidden = true;
  form.hidden = false;
}

// A file field submits an ARRAY of file objects — { fileId, displayName, url, fileType } — taken from
// the Media upload response. (The live API rejects a bare upload URL with "must be array" and an array
// of URLs with "must be object", so the shipped uploadFormFiles/toSubmissionValues file path is not
// used here; their other behaviour is.)
async function uploadFile(formId, file) {
  const mimeType = file.type || "application/octet-stream";
  const uploadUrl = await getMediaUploadUrl(formId, file.name, mimeType);
  const response = await fetch(`${uploadUrl}?filename=${encodeURIComponent(file.name)}`, {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: file,
  });
  if (!response.ok) throw new Error(`Could not upload "${file.name}" (${response.status}).`);
  const media = (await response.json()).file;
  if (!media?.id) throw new Error(`Could not upload "${file.name}" (no file returned).`);
  return { fileId: media.id, displayName: media.displayName || file.name, url: media.url, fileType: media.mediaType };
}

function applySchema(form, field) {
  const target = read.targetOf(field);
  const control = form.elements[target];
  const label = form.querySelector(`[data-label="${target}"]`);
  const rules = read.validationOf(field);
  if (label) label.textContent = read.labelOf(field);
  const required = read.isRequired(field);
  control.required = required;
  const star = form.querySelector(`[data-required="${target}"]`);
  if (star) star.hidden = !required;
  if (rules.maxLength) control.maxLength = rules.maxLength;
  if (rules.minLength) control.minLength = rules.minLength;
  if (read.isFile(field)) {
    control.accept = FILE_ACCEPT;
    control.multiple = (rules.fileLimit || 1) > 1;
  }
  if (read.componentTypeOf(field) === "DROPDOWN") {
    const preset = form.dataset.position;
    const placeholder = read.componentOf(field).placeholder || "Select an option";
    control.replaceChildren(new Option(placeholder, "", false, false));
    control.options[0].disabled = true;
    for (const { value, label: text } of read.choicesOf(field)) control.add(new Option(text, value));
    control.value = read.choicesOf(field).some((choice) => choice.value === preset) ? preset : "";
  }
}

// Branded dropdown. The native <select> stays in the form as the value the submission reads; this
// draws a button and an option list over it and keeps the two in sync. The list follows the
// listbox pattern: arrows/Home/End move, Enter/Space pick, Escape closes, letters jump to a match.
function enhanceSelect(select) {
  const wrap = select.closest(".cr-select");
  if (!wrap || wrap.classList.contains("is-enhanced")) return;
  const id = select.id;
  const label = document.querySelector(`label[for="${id}"]`);
  const choices = [...select.options].filter((option) => !option.disabled && option.value);
  const placeholder = [...select.options].find((option) => option.disabled)?.text || "Select an option";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = `${id}-trigger`;
  trigger.className = "cr-dd__trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", `${id}-list`);
  const value = document.createElement("span");
  value.className = "cr-dd__value";
  value.id = `${id}-value`;
  trigger.append(value);
  if (label) {
    label.id ||= `${id}-label`;
    label.htmlFor = trigger.id;
    trigger.setAttribute("aria-labelledby", `${label.id} ${value.id}`);
  }
  const describedBy = select.getAttribute("aria-describedby");
  if (describedBy) trigger.setAttribute("aria-describedby", describedBy);

  const list = document.createElement("ul");
  list.id = `${id}-list`;
  list.className = "cr-dd__list";
  list.setAttribute("role", "listbox");
  list.dataset.nativeScroll = ""; // the site's smooth wheel leaves this list to scroll on its own
  list.tabIndex = -1;
  if (label) list.setAttribute("aria-labelledby", label.id);
  list.hidden = true;
  const items = choices.map((option, index) => {
    const item = document.createElement("li");
    item.id = `${id}-opt-${index}`;
    item.className = "cr-dd__option";
    item.setAttribute("role", "option");
    item.dataset.value = option.value;
    item.innerHTML = '<span class="cr-dd__idx" aria-hidden="true"></span><span class="cr-dd__text"></span><span class="cr-dd__mark" aria-hidden="true"></span>';
    item.querySelector(".cr-dd__idx").textContent = String(index + 1).padStart(2, "0");
    item.querySelector(".cr-dd__text").textContent = option.text;
    list.append(item);
    return item;
  });

  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  select.focus = () => trigger.focus(); // submit focuses the first invalid control
  wrap.classList.add("is-enhanced");
  wrap.append(trigger, list);

  let active = -1;
  const sync = () => {
    const picked = choices.findIndex((option) => option.value === select.value);
    value.textContent = picked >= 0 ? choices[picked].text : placeholder;
    trigger.classList.toggle("is-placeholder", picked < 0);
    items.forEach((item, index) => item.setAttribute("aria-selected", String(index === picked)));
    return picked;
  };
  const setActive = (index) => {
    active = Math.max(0, Math.min(items.length - 1, index));
    items.forEach((item, i) => item.classList.toggle("is-active", i === active));
    list.setAttribute("aria-activedescendant", items[active].id);
    // Keep the active option visible by scrolling the list only, never the page.
    const item = items[active];
    if (item.offsetTop < list.scrollTop + 3) list.scrollTop = item.offsetTop - 3;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  };
  const isOpen = () => !list.hidden;
  const open = () => {
    if (isOpen()) return;
    list.hidden = false;
    const room = window.innerHeight - trigger.getBoundingClientRect().bottom;
    wrap.classList.toggle("opens-up", room < list.offsetHeight + 16 && trigger.getBoundingClientRect().top > room);
    wrap.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    setActive(Math.max(0, sync()));
    list.focus({ preventScroll: true });
  };
  const close = (refocus = true) => {
    if (!isOpen()) return;
    list.hidden = true;
    wrap.classList.remove("is-open");
    trigger.setAttribute("aria-expanded", "false");
    if (refocus) trigger.focus();
    select.dispatchEvent(new Event("blur")); // marks the field touched and validates it
  };
  const choose = (index) => {
    const changed = select.value !== choices[index].value;
    select.value = choices[index].value;
    sync();
    if (changed) {
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    close();
  };

  trigger.addEventListener("click", () => (isOpen() ? close() : open()));
  trigger.addEventListener("keydown", (event) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      open();
    }
  });
  let typed = "";
  let typedAt = 0;
  list.addEventListener("keydown", (event) => {
    const keys = {
      ArrowDown: () => setActive(active + 1),
      ArrowUp: () => setActive(active - 1),
      Home: () => setActive(0),
      End: () => setActive(items.length - 1),
      Enter: () => choose(active),
      " ": () => choose(active),
      Escape: () => close(),
    };
    if (keys[event.key]) {
      event.preventDefault();
      keys[event.key]();
    } else if (event.key === "Tab") {
      close(false);
    } else if (event.key.length === 1 && /\S/.test(event.key)) {
      typed = event.timeStamp - typedAt > 700 ? event.key : typed + event.key;
      typedAt = event.timeStamp;
      const match = choices.findIndex((option) => option.text.toLowerCase().startsWith(typed.toLowerCase()));
      if (match >= 0) setActive(match);
    }
  });
  list.addEventListener("pointermove", (event) => {
    const item = event.target.closest(".cr-dd__option");
    if (item) setActive(items.indexOf(item));
  });
  list.addEventListener("click", (event) => {
    const item = event.target.closest(".cr-dd__option");
    if (item) choose(items.indexOf(item));
  });
  document.addEventListener("pointerdown", (event) => {
    if (isOpen() && !wrap.contains(event.target)) close(false);
  });
  list.addEventListener("focusout", (event) => {
    if (isOpen() && !wrap.contains(event.relatedTarget)) close(false);
  });
  select.form?.addEventListener("reset", () => setTimeout(sync));
  sync();
}
