import { useState } from "react"
import { useTranslation } from "react-i18next"
import { FileText, Globe, Search, Share2 } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { useThemeStore } from "@/stores/theme"
import { asset } from "@/lib/utils"

/**
 * SeoTab — the Settings → SEO surface: how the app presents itself to
 * search engines and social previews. Indexing can be turned off for
 * private deployments; the shipped robots.txt / sitemap.xml and the live
 * meta tags are surfaced so the state is inspectable, not magic.
 */
export function SeoTab() {
  const { t } = useTranslation()
  const store = useThemeStore()
  const [origin] = useState(() => (typeof window !== "undefined" ? window.location.origin : ""))

  return (
    <div className="grid gap-3">
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Search className="size-3.5" />
          {t("settings.seo.title")}
        </p>

        <div className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 transition-colors hover:border-primary/50">
          <span className="grid min-w-0 gap-0.5" onClick={() => store.setPref("seoIndexing", !store.seoIndexing)}>
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <Globe className="size-3.5 text-primary" />
              {t("settings.seo.indexing.label")}
            </span>
            <span className="text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.seo.indexing.hint")}</span>
          </span>
          <Switch
            checked={store.seoIndexing}
            onCheckedChange={(v) => store.setPref("seoIndexing", v)}
            aria-label={t("settings.seo.indexing.label")}
          />
        </div>

        {/* honest hint (SET-05): the toggle only rewrites the live meta tag —
            a static deployment's robots.txt/sitemap.xml must be updated at
            hosting time to fully block crawlers */}
        <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
          {t("settings.seo.indexing.note")}
        </p>

        <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/50 p-3">
          <p className="mb-0 flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            <Share2 className="size-3.5" />
            {t("settings.seo.assetsTitle")}
          </p>
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.seo.assetsHint")}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={asset("robots.txt")}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              <FileText className="size-3.5" />
              robots.txt
            </a>
            <a
              href={asset("sitemap.xml")}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              <FileText className="size-3.5" />
              sitemap.xml
            </a>
          </div>
          <p className="mb-0 break-all pt-1 font-mono text-[0.5625rem] leading-relaxed text-ink-faint">
            meta robots: {store.seoIndexing ? "index, follow" : "noindex, nofollow"} · canonical: {origin || "—"}
          </p>
        </div>
      </section>
      <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.seo.note")}</p>
    </div>
  )
}
