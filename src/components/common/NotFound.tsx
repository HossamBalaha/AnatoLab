import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

export function NotFound() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
      <p className="text-6xl font-black tracking-tight text-primary">404</p>
      <p className="text-lg font-semibold">{t('common.notFound')}</p>
      <Link
        to="/"
        className="mt-2 inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-ink hover:brightness-110"
      >
        {t('common.back')}
      </Link>
    </div>
  )
}
