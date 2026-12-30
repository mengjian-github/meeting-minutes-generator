"use client";

import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
    __shipsiteAnalyticsLoaded?: boolean;
  }
}

function appendScript(src: string): void {
  if (!src || Array.from(document.scripts).some((el) => el.src === src)) return;
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  document.head.appendChild(script);
}

export function AnalyticsLoader() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    if (typeof document === "undefined" || window.__shipsiteAnalyticsLoaded) return;
    window.__shipsiteAnalyticsLoaded = true;

    const tags = siteConfig.analyticsTags;
    if (!tags) return;

    if (tags.ga4) {
      const ga4 = tags.ga4;
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer!.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
    }

    if (tags.clarity) {
      const id = tags.clarity;
      window.clarity = window.clarity || function () {
        (window.clarity!.q = window.clarity!.q || []).push(arguments);
      };
      appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(id)}`);
    }

    if (tags.gtm) {
      const gtm = tags.gtm;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
    }

    if (tags.cloudflare) {
      const token = tags.cloudflare;
      if (!Array.from(document.scripts).some((el) => el.src.includes("beacon.min.js"))) {
        const script = document.createElement("script");
        script.src = "https://static.cloudflareinsights.com/beacon.min.js";
        script.async = true;
        script.setAttribute("data-cf-beacon", JSON.stringify({ token }));
        document.head.appendChild(script);
      }
    }

    const plausible = tags.plausible;
    if (plausible?.src && plausible.domain) {
      try {
        if (new URL(plausible.src).protocol === "https:") {
          const src = plausible.src;
          if (!Array.from(document.scripts).some((el) => el.src === src)) {
            const script = document.createElement("script");
            script.src = src;
            script.defer = true;
            script.setAttribute("data-domain", plausible.domain);
            document.head.appendChild(script);
          }
        }
      } catch {
        // Skip an invalid Plausible URL from config.
      }
    }
  }, []);

  return null;
}
