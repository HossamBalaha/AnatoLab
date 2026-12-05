import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BrandMark } from '@/components/layout/BrandMark'

const AUTHOR_URL = 'https://hossambalaha.github.io/'
const AUTHOR_REPO = 'https://github.com/HossamBalaha'

export function Footer() {
  const { t } = useTranslation()
  return (
    <footer className="mt-auto border-t border-line bg-surface">
      {/* the study-use disclaimer (DISCLAIMER-FOOTER) — the honest one-liner;
          "Read the full disclaimer" deep-links straight to the About page's
          dedicated disclaimer tab (about?tab=disclaimer), where the same
          eight sections DISCLAIMER.md carries are spelled out in the
          reader's own language */}
      <p
        className="mx-auto max-w-7xl px-4 pt-4 text-center text-[0.6875rem] leading-relaxed text-ink-faint sm:px-6"
        role="note"
      >
        {t('footer.disclaimer')}{' '}
        <Link className="font-semibold text-ink-soft underline decoration-line underline-offset-2 transition-colors hover:text-primary" to="/about?tab=disclaimer">
          {t('footer.disclaimerLink')}
        </Link>
      </p>
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2.5">
          {/* Brand mark (theme-aware) beside the footer wordmark. */}
          <BrandMark className="size-7 shrink-0 text-primary" />
          <div className="text-sm">
            <p className="font-bold">{t('app.name')}</p>
            <p className="text-ink-faint">
              {t('common.footerBuiltBy')}{' '}
              <a
                className="font-semibold text-ink-soft transition-colors hover:text-primary"
                href={AUTHOR_URL}
                rel="noreferrer noopener"
                target="_blank"
              >
                Hossam Magdy Balaha
              </a>
            </p>
          </div>
        </div>
        <nav aria-label={t("common.footerA11y")} className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-soft">
          <Link className="hover:text-primary" to="/about">
            {t('nav.about')}
          </Link>
          <a
            className="hover:text-primary"
            href={AUTHOR_REPO}
            rel="noreferrer noopener"
            target="_blank"
          >
            GitHub
          </a>
          <span className="text-ink-faint">{t('footer.license')}</span>
        </nav>
      </div>
    </footer>
  )
}
