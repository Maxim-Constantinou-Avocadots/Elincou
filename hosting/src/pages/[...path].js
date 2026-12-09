import pages from "../generated/pages.json";
import { appId } from "../../wix.config.json";

const wixSiteScript = `<script id="wix-site-script" src="https://www.wixapis.com/headless-business-setup/v1/headless-business/site-script.js" data-client-id="${appId}" async data-fallback-src="https://manage.wix.com/_api/headless-business-setup/v1/headless-business/site-script.js" onerror="const fallback = document.createElement('script'); fallback.id = this.id; fallback.dataset.clientId = this.dataset.clientId; fallback.async = true; fallback.src = this.dataset.fallbackSrc; this.replaceWith(fallback)"></script>`;

function htmlResponse(html, status = 200) {
  const headers = { "Content-Type": "text/html; charset=utf-8" };
  if (status === 404) headers["X-Robots-Tag"] = "noindex";
  return new Response(html, { status, headers });
}

export function GET({ url }) {
  const path = url.pathname;
  const indexPath = `${path.replace(/\/$/, "")}/index.html`;
  const html = pages[path] ?? pages[indexPath];

  if (!html || path === "/404.html") return htmlResponse(pages["/404.html"], 404);
  return htmlResponse(html.replace(/<head\b[^>]*>/i, (head) => head + wixSiteScript));
}

export function HEAD(context) {
  const { headers, status } = GET(context);
  return new Response(null, { headers, status });
}
