import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { applyMeta, metaForPath } from '@/lib/meta'
import { fieldErrors } from '@/lib/formValidation'
import { NetworkStatus } from './NetworkStatus'
import { CookieConsent } from './CookieConsent'
import { Toaster } from './Toaster'
import { PageSkeleton } from './ui'

/** Enveloppe de toutes les pages : titre, réseau, cookies, notifications. */
export function RootLayout() {
  const { pathname } = useLocation()

  useEffect(() => {
    const meta = metaForPath(pathname)
    if (meta) applyMeta(meta)
    fieldErrors.clear()
    window.scrollTo({ top: 0 })
  }, [pathname])

  return (
    <>
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium">
        Aller au contenu
      </a>
      <NetworkStatus />
      <Suspense fallback={<div className="p-6"><PageSkeleton /></div>}>
        <Outlet />
      </Suspense>
      <Toaster />
      <CookieConsent />
    </>
  )
}
