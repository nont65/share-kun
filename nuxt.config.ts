import { version } from './package.json'

const baseURL = process.env.NUXT_APP_BASE_URL || '/'
const brand = '#2459c4'

export default defineNuxtConfig({
  compatibilityDate: '2026-07-01',
  ssr: false,
  devtools: { enabled: false },
  modules: ['@nuxt/ui', '@vite-pwa/nuxt'],
  ui: { fonts: false },
  icon: {
    provider: 'none',
    clientBundle: { scan: true }
  },
  colorMode: { preference: 'system', storageKey: 'share-kan-theme' },
  css: ['~/assets/css/main.css'],
  runtimeConfig: { public: { appVersion: version } },
  app: {
    baseURL,
    head: {
      title: 'Share กัน',
      htmlAttrs: { lang: 'th' },
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      meta: [{ name: 'theme-color', content: brand }],
      link: [
        { rel: 'icon', href: baseURL + 'mark.svg' },
        { rel: 'apple-touch-icon', href: baseURL + 'icon-192.png' }
      ]
    }
  },
  nitro: { prerender: { routes: ['/', '/subscriptions', '/history', '/settings'] } },
  pwa: {
    registerType: 'prompt',
    scope: baseURL,
    manifest: {
      name: 'Share กัน',
      short_name: 'Share กัน',
      lang: 'th',
      start_url: baseURL,
      scope: baseURL,
      display: 'standalone',
      theme_color: brand,
      background_color: '#f8fafc',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    },
    workbox: {
      globPatterns: ['index.html', '**/*.{css,js,json,woff2,svg,png,webmanifest}'],
      navigateFallback: baseURL
    }
  }
})
