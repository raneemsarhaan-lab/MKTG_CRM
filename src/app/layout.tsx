import type { Metadata, Viewport } from 'next'
import { Montserrat, Inter, Caveat } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale } from 'next-intl/server'
import { MessagesAr } from '@/components/i18n/MessagesAr'
import { MessagesEn } from '@/components/i18n/MessagesEn'
import { Providers } from '@/components/shared/Providers'
import { BootCheck } from '@/components/shared/BootCheck'
import './globals.css'

/**
 * Watchdog for a page whose JavaScript never starts.
 *
 * When a chunk fails to load — a build served by one replica while another
 * answers for its assets, a proxy that mangles /_next/static, an extension
 * blocking scripts — React never hydrates. Every button then does nothing at
 * all: no error, no loading state, no message. It is indistinguishable from a
 * wrong password, and it cost this project several days.
 *
 * This is written inline into the HTML precisely so that it survives the
 * failure it reports on. Anything loaded from a file would be silenced by the
 * same problem. It waits for BootCheck to raise the flag (8 s on screen after a
 * failed script, 20 s otherwise), and if it never comes, says so on the page along
 * with the URL that failed.
 */
const BOOT_WATCHDOG = `
(function () {
  var failed = [];
  addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT' && t.src) failed.push(t.src);
  }, true);

  function show(msg, detail) {
    if (document.getElementById('fx-boot-alert')) return;
    var d = document.createElement('div');
    d.id = 'fx-boot-alert';
    d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;' +
      'background:#C0453E;color:#fff;font:13px/1.5 system-ui,sans-serif;padding:12px 16px';
    d.innerHTML = '<strong>' + msg + '</strong><br>' +
      '<span style="opacity:.85;word-break:break-all">' + detail + '</span>';
    document.body.appendChild(d);
  }

  // Only time the page is on screen counts: a tab opened in the background, or a phone app
  // put to sleep while loading, isn't starting late (users saw this banner on pages that worked).
  // A failed script is reported after 8 s on screen; "never started" waits 20 s, as a big page
  // on a slow computer can take that long. BootCheck removes the banner if React starts after all.
  var seen = 0;
  var timer = setInterval(function () {
    if (window.__fluxoHydrated) { clearInterval(timer); return; }
    if (document.visibilityState !== 'visible') return;
    seen += 1;
    if (failed.length && seen >= 8) {
      clearInterval(timer);
      show('This page could not load its code, so nothing on it works.',
           'Failed to load: ' + failed.join(', ') + ' — send this line on.');
    } else if (seen >= 20) {
      clearInterval(timer);
      show('This page loaded its code but it never started, so nothing on it works.',
           'Scripts fetched without error; React did not run. Open the console and send the first red line.');
    }
  }, 1000);
})();
`

// Self-hosted by next/font — the handoff forbids shipping the Google Fonts
// CDN link. Weights are exactly those the spec calls for (§11).
const montserrat = Montserrat({
  subsets:  ['latin'],
  weight:   ['600', '700', '800', '900'],
  variable: '--font-montserrat',
  display:  'swap',
})

const inter = Inter({
  subsets:  ['latin'],
  weight:   ['400', '500', '600', '700', '800'],
  variable: '--font-inter',
  display:  'swap',
})

const caveat = Caveat({
  subsets:  ['latin'],
  weight:   ['700'],
  variable: '--font-caveat',
  display:  'swap',
})

export const metadata: Metadata = {
  title: 'Momentum — Creative Operations',
  description: 'Marketing CRM for Forefront Consulting',
  // Next serves app/icon.svg as the favicon automatically; naming it here as
  // well keeps the tab icon working when a browser prefers an explicit link.
  // Naming icons here replaces what Next would infer from the app directory,
  // so apple-icon.png has to be named too — without it there is no
  // <link rel="apple-touch-icon">, and iOS puts a screenshot of the login
  // page on the home screen instead of the mark.
  icons: {
    icon: '/icon.svg',
    apple: '/apple-icon.png',
  },
  // Installed from the home screen there is no address bar, so this is the
  // only place the app's name appears. Next serves the manifest from
  // app/manifest.ts; naming it here is what puts the <link> in the head.
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Momentum',
    // The status bar sits over the page rather than beside it, which is what
    // makes the safe-area insets below matter. Anything else leaves an opaque
    // band in a colour that is not ours.
    statusBarStyle: 'default',
  },
  // Next emits the standardised `mobile-web-app-capable`, which iOS has only
  // honoured since 16.4. The old spelling is what anything older reads, and
  // without it those phones open the home-screen icon in a Safari tab with
  // the address bar still there.
  other: { 'apple-mobile-web-app-capable': 'yes' },
}

/**
 * Installed, there is no browser chrome — the page runs to all four edges of
 * the screen, under the notch and over the home indicator. viewportFit cover
 * is what makes env(safe-area-inset-*) return real numbers instead of zero;
 * globals.css spends them.
 *
 * maximumScale and userScalable are deliberately left alone. Locking zoom is
 * the usual companion to this and it takes pinch-to-zoom away from anyone who
 * needs it, to fix a problem — iOS zooming on a focused field — that the
 * 16px rule in globals.css already fixed properly.
 */
export const viewport: Viewport = {
  themeColor: '#F6F6F4',
  viewportFit: 'cover',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale   = await getLocale()
  const dir      = locale === 'ar' ? 'rtl' : 'ltr'

  return (
    <html
      lang={locale}
      dir={dir}
      className={`${montserrat.variable} ${inter.variable} ${caveat.variable}`}
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: BOOT_WATCHDOG }} />
        <BootCheck />
        <Providers>
          {/* Spec 034 follow-up: locale, time zone and formats from the server; the messages come with their own
              script, kept by the browser, rather than inside every page (src/components/i18n). */}
          <NextIntlClientProvider messages={null}>
            {locale === 'ar' ? <MessagesAr>{children}</MessagesAr> : <MessagesEn>{children}</MessagesEn>}
          </NextIntlClientProvider>
        </Providers>
      </body>
    </html>
  )
}
