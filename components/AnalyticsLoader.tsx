"use client";

// The owner's analytics tags, from lib/site-config.json analyticsTags, loaded
// once per page on the production build only. Renders nothing: the effect
// appends the vendor scripts to <head> in ordinary code (never script text),
// after hydration. A preview build (and every non-production environment)
// loads no tag at all, and a guard flag keeps a re-mounted layout from
// appending the same tag twice.
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

type Tags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

declare global {
  interface Window {
    __shipsiteAnalyticsLoaded?: boolean;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

export function AnalyticsLoader() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    if (typeof document === "undefined" || window.__shipsiteAnalyticsLoaded) return;
    window.__shipsiteAnalyticsLoaded = true;

    const tags = (siteConfig.analyticsTags ?? {}) as Tags;
    const head = document.head;

    const addScript = (src: string, attrs: Record<string, string> = {}) => {
      if (!src || head.querySelector(`script[src="${src}"]`)) return;
      const el = document.createElement("script");
      el.src = src;
      el.async = true;
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
      head.appendChild(el);
    };

    // Google Analytics 4
    if (typeof tags.ga4 === "string" && /^G-[A-Za-z0-9_-]+$/.test(tags.ga4)) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag() {
        window.dataLayer!.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      addScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    // Microsoft Clarity
    if (typeof tags.clarity === "string" && tags.clarity) {
      window.clarity =
        window.clarity ||
        function (...args: unknown[]) {
          (window.clarity!.q = window.clarity!.q || []).push(args);
        };
      addScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    // Google Tag Manager
    if (typeof tags.gtm === "string" && tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    // Cloudflare Web Analytics beacon
    if (typeof tags.cloudflare === "string" && tags.cloudflare) {
      addScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    // Plausible (self-hosted src from the config, never written here)
    const plausible = tags.plausible;
    if (plausible && typeof plausible.src === "string" && plausible.src) {
      try {
        if (new URL(plausible.src).protocol === "https:") {
          addScript(plausible.src, {
            ...(typeof plausible.domain === "string" && plausible.domain
              ? { "data-domain": plausible.domain }
              : {}),
          });
        }
      } catch {
        // An unparseable src contributes nothing.
      }
    }
  }, []);

  return null;
}
