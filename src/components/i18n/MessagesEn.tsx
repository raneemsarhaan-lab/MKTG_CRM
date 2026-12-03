'use client'

/**
 * Spec 034 follow-up: the English messages travel as a script of their own, which the browser keeps, instead
 * of inside every page (186 KB on each full load). The server's provider above this one still gives the
 * locale, time zone and formats; this adds the messages. MessagesAr is the Arabic twin, so a page downloads
 * only its own language.
 */
import { NextIntlClientProvider } from 'next-intl'
import en from '../../../messages/en.json'

export function MessagesEn({ children }: { children: React.ReactNode }) {
  return <NextIntlClientProvider locale="en" messages={en}>{children}</NextIntlClientProvider>
}
