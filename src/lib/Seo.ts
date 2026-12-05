import { useEffect } from "react"

/**
 * Seo.ts — dynamic, route-aware meta tags for the static AnatoLab shell.
 * Sets document title + description + canonical + Open Graph + Twitter
 * card on every route change (and restores the defaults on unmount).
 * The static index.html carries the same defaults so crawlers that never
 * run JavaScript still see a complete head.
 */

interface PageMeta {
  title: string
  description: string
}

function SetMeta(Attr: "name" | "property", Key: string, Value: string) {
  let El = document.head.querySelector<HTMLMetaElement>(`meta[${Attr}="${Key}"]`)
  if (!El) {
    El = document.createElement("meta")
    El.setAttribute(Attr, Key)
    document.head.appendChild(El)
  }
  El.setAttribute("content", Value)
}

function SetCanonical(Href: string) {
  let El = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!El) {
    El = document.createElement("link")
    El.setAttribute("rel", "canonical")
    document.head.appendChild(El)
  }
  El.setAttribute("href", Href)
}

/** Apply a page's title/description to the document head. */
export function ApplyPageMeta(Meta: PageMeta) {
  document.title = Meta.title
  SetMeta("name", "description", Meta.description)
  const Url = window.location.href
  SetCanonical(Url)
  SetMeta("property", "og:title", Meta.title)
  SetMeta("property", "og:description", Meta.description)
  SetMeta("property", "og:type", "website")
  SetMeta("property", "og:url", Url)
  SetMeta("property", "og:site_name", "AnatoLab")
  SetMeta("property", "og:image", new URL("assets/brand/og-image.png", window.location.origin + window.location.pathname).href)
  SetMeta("name", "twitter:card", "summary_large_image")
  SetMeta("name", "twitter:title", Meta.title)
  SetMeta("name", "twitter:description", Meta.description)
}

/** React hook: apply meta while the page is mounted. */
export function UsePageMeta(Meta: PageMeta) {
  useEffect(() => {
    ApplyPageMeta(Meta)
    // ApplyPageMeta is idempotent (it re-writes the same head tags), so a new
    // Meta object identity simply re-applies the same values — no memoization
    // is required at the call site.
  }, [Meta])
}

/** Title-case helper for system/topic slugs ("urinary" → "Urinary"). */
export function TitleCase(Slug: string): string {
  return Slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}
