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
