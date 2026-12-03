'use client'

/**
 * Spec 034 follow-up: the Arabic messages travel as a script of their own, which the browser keeps, instead
 * of inside every page (256 KB on each full load). The server's provider above this one still gives the
 * locale, time zone and formats; this adds the messages. MessagesEn is the English twin, so a page downloads
 * only its own language.
 */
import { NextIntlClientProvider } from 'next-intl'
import ar from '../../../messages/ar.json'

export function MessagesAr({ children }: { children: React.ReactNode }) {
  return <NextIntlClientProvider locale="ar" messages={ar}>{children}</NextIntlClientProvider>
}
