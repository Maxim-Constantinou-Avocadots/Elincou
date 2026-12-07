(() => {
  const root = document.documentElement;
  const navigationType = performance.getEntriesByType("navigation")[0]?.type;
  const isHome = location.pathname === "/" || location.pathname === "/index.html";
  const referrer = document.referrer ? new URL(document.referrer) : null;
  const isInternal = navigationType !== "reload"
    && (navigationType === "back_forward" || referrer?.origin === location.origin);

  if (isInternal) root.classList.add("route-entry");
  if (isHome && !isInternal && !location.hash && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("home-intro");
  }

  document.addEventListener("DOMContentLoaded", () => {
    import("/cookie-consent.js?v=2").catch((error) => console.warn("Cookie choices could not load.", error));
  }, { once: true });

  window.addEventListener("pagereveal", (event) => {
    if (event.viewTransition) root.classList.add("has-page-transition");
  });
})();
