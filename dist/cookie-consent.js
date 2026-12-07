(() => {
  const storageKey = "elincou:cookie-consent:v1";
  const lifetime = 180 * 24 * 60 * 60 * 1000;
  const optional = ["functional", "analytics", "advertising", "dataToThirdParty"];
  const minimal = { essential: true, functional: false, analytics: false, advertising: false, dataToThirdParty: false };
  let saved;
  try {
    const record = JSON.parse(localStorage.getItem(storageKey));
    if (record?.version === 1 && record.expiresAt > Date.now()
      && optional.every((key) => typeof record.policy?.[key] === "boolean")) saved = record;
  } catch { /* Show the banner when storage is unavailable or invalid. */ }

  const panel = document.createElement("section");
  panel.className = "el-consent";
  panel.setAttribute("aria-label", "Cookie choices");
  panel.hidden = Boolean(saved);
  panel.innerHTML = `
    <div class="el-consent__copy">
      <h2>Cookies at Elincou<span aria-hidden="true">.</span></h2>
      <p>Essential cookies keep this site working. Choose whether to allow optional cookies for preferences, analytics and marketing.
      <a href="/cookie-policy/index.html">Cookie policy</a></p>
    </div>
    <div class="el-consent__actions">
      <button type="button" data-consent="preferences">Preferences</button>
      <button type="button" data-consent="reject">Reject optional</button>
      <button type="button" data-consent="accept" class="el-consent__accept">Accept all<span aria-hidden="true"></span></button>
    </div>
    <p class="el-consent__status" role="status"></p>`;
  const dialog = document.createElement("dialog");
  dialog.className = "el-consent-settings";
  dialog.setAttribute("aria-labelledby", "el-consent-title");
  const categories = [
    ["functional", "Preferences", "Remember settings and enable personalised site features."],
    ["analytics", "Analytics", "Help us understand how the site is used. This also enables the functional cookies Wix Analytics needs."],
    ["advertising", "Marketing", "Allow advertising measurement and relevant marketing."],
    ["dataToThirdParty", "Third-party services", "Allow data sharing with connected analytics and marketing services. These services also require their relevant category above."]
  ];
  dialog.innerHTML = `
    <div class="el-consent-settings__head"><img src="/assets/Logo/elincou-nav.svg" width="118" height="40" alt="Elincou">
      <button type="button" data-consent="close" aria-label="Close cookie preferences">×</button></div>
    <h2 id="el-consent-title">Cookie preferences<span aria-hidden="true">.</span></h2>
    <p>Choose what you allow. You can change your choice using Cookie settings in the footer.</p>
    <label class="el-consent-category"><span><strong>Essential</strong><small>Required for security, forms and storing your cookie choices.</small></span><input type="checkbox" checked disabled aria-label="Essential cookies, always enabled"></label>
    ${categories.map(([key, title, description]) => `<label class="el-consent-category"><span><strong>${title}</strong><small>${description}</small></span><input type="checkbox" name="${key}" aria-label="${title} cookies"></label>`).join("")}
    <p class="el-consent__status" role="status"></p>
    <div class="el-consent__actions">
      <button type="button" data-consent="reject">Reject optional</button>
      <button type="button" data-consent="save" class="el-consent__accept">Save preferences<span aria-hidden="true"></span></button>
    </div>`;
  document.body.append(panel, dialog);

  const reopen = document.createElement("button");
  reopen.type = "button";
  reopen.className = "el-cookie-settings-link";
  reopen.textContent = "Cookie settings";
  const legal = document.querySelector(".elincou-footer__legal ul");
  if (legal) {
    const item = document.createElement("li");
    item.append(reopen);
    legal.append(item);
  } else document.body.append(reopen);

  const managerReady = new Promise((resolve) => {
    if (window.consentPolicyManager) resolve(window.consentPolicyManager);
    else window.addEventListener("consentPolicyManagerReady",
      () => resolve(window.consentPolicyManager), { once: true });
  });

  function status(message) {
    for (const element of [panel, dialog]) element.querySelector('[role="status"]').textContent = message;
  }

  function preferences() {
    const policy = saved?.policy || minimal;
    for (const key of optional) dialog.querySelector(`[name="${key}"]`).checked = policy[key];
    dialog.showModal();
  }

  async function save(policy) {
    const controls = [...panel.querySelectorAll("button"), ...dialog.querySelectorAll("button")];
    controls.forEach((button) => { button.disabled = true; });
    status("Saving your choice…");
    try {
      const manager = await Promise.race([
        managerReady,
        new Promise((_, reject) => setTimeout(() => reject(new Error("Consent service unavailable")), 8000))
      ]);
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Consent update timed out")), 10000);
        const complete = (callback, value) => { clearTimeout(timeout); callback(value); };
        const result = manager.setConsentPolicy(policy,
          (value) => complete(resolve, value), (error) => complete(reject, error));
        if (result?.then) result.then((value) => complete(resolve, value), (error) => complete(reject, error));
      });
      const current = manager.getCurrentConsentPolicy();
      if (optional.some((key) => current.policy[key] !== policy[key])) throw new Error("Consent was not applied");
      const record = { version: 1, policy, expiresAt: Date.now() + lifetime };
      localStorage.setItem(storageKey, JSON.stringify(record));
      saved = record;
      // Wix applies changed consent categories fully on a fresh page load.
      location.reload();
    } catch (error) {
      console.warn("Elincou cookie choice could not be saved.", error);
      status("We couldn’t save your choice. Please try again.");
      controls.forEach((button) => { button.disabled = false; });
    }
  }

  function handle(event) {
    const action = event.target.closest("[data-consent]")?.dataset.consent;
    if (action === "preferences") preferences();
    if (action === "close") dialog.close();
    if (action === "reject") save({ ...minimal });
    if (action === "accept") save(Object.fromEntries(["essential", ...optional].map((key) => [key, true])));
    if (action === "save") {
      const policy = { ...minimal };
      for (const key of optional) policy[key] = dialog.querySelector(`[name="${key}"]`).checked;
      if (policy.analytics) policy.functional = true;
      save(policy);
    }
  }
  panel.addEventListener("click", handle);
  dialog.addEventListener("click", handle);
  reopen.addEventListener("click", preferences);
  managerReady.then((manager) => {
    // Restore only this banner's explicit visitor choice, never infer agreement from Wix defaults.
    const expected = saved?.policy || minimal;
    const current = manager.getCurrentConsentPolicy().policy;
    if (optional.some((key) => current[key] !== expected[key])) {
      manager.setConsentPolicy(expected, () => {}, (error) => console.warn("Elincou consent sync failed.", error));
    }
  });
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey) location.reload();
  });
})();
