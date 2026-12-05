import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { Home } from "lucide-react"
import { cn, type SystemId } from "@/lib/utils"

/**
 * AtlasBreadcrumbs — the atlas location line: Home › Atlas › system (or
 * Whole Body) › structure. The system crumb links back to its overview
 * while a structure is open, and becomes the active leaf otherwise.
 */
export function AtlasBreadcrumbs({ system, structureName }: {
  /** the system whose atlas is open, the Eyes study view, or null in Whole Body mode */
  system: SystemId | "eyes" | null
  /** display name of the open structure, when one is selected */
  structureName?: string | null
}) {
  const { t } = useTranslation()
  // the middle crumb: "Whole Body" in body mode, the system name otherwise
  const leaf = system === "eyes" ? t("atlas.nav.eyes") : system ? system.replace(/-/g, " ") : t("atlas.crumbs.body")
  const leafHref = system === "eyes" ? "/atlas/eyes" : system ? `/atlas/${system}` : "/atlas/body"
  return (
    <nav aria-label={t("atlas.crumbs.atlas")}>
      <ol className="breadcrumb mb-0 min-w-0 flex-wrap text-[0.6875rem] font-semibold">
        <li className="breadcrumb-item">
          <Link to="/" className="d-inline-flex align-items-center gap-1">
            <Home className="size-3 shrink-0" aria-hidden />
            {t("atlas.crumbs.home")}
          </Link>
        </li>
        <li className="breadcrumb-item whitespace-nowrap">
          <Link to="/atlas/body">{t("atlas.crumbs.atlas")}</Link>
        </li>
        <li className={cn("breadcrumb-item capitalize", !structureName && "active")}>
          {structureName ? (
            <Link to={leafHref}>{leaf}</Link>
          ) : (
            <span aria-current="page">{leaf}</span>
          )}
        </li>
        {structureName && (
          <li className="breadcrumb-item active" aria-current="page">
            {/* the truncating crumb carries the FULL name in its title (and
                label) so a long structure name stays readable (LAY-06). */}
            <span
              className="max-w-[9rem] truncate sm:max-w-[16rem]"
              title={structureName}
              aria-label={structureName}
            >
              {structureName}
            </span>
          </li>
        )}
      </ol>
    </nav>
  )
}
