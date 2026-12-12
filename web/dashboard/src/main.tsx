import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { DirectionProvider } from './context/direction-provider'
import { FontProvider } from './context/font-provider'
import { ThemeProvider } from './context/theme-provider'
// Generated Routes
import { routeTree } from './routeTree.gen'
// Styles
// Font disimpan di bundle sendiri (Fontsource, OFL-1.1), tanpa Google Fonts.
import '@fontsource-variable/inter/opsz.css'
import '@fontsource-variable/manrope'
import './styles/index.css'
import { registerSW } from 'virtual:pwa-register'

// PWA: service worker untuk mode tanpa sinyal. Diperbarui otomatis saat ada versi baru.
if ('serviceWorker' in navigator && import.meta.env.PROD) registerSW({ immediate: true })

const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const rootElement = document.getElementById('root')!
if (!rootElement.innerHTML) {
  ReactDOM.createRoot(rootElement).render(
    <StrictMode>
      <ThemeProvider defaultTheme='light'>
        <FontProvider>
          <DirectionProvider>
            <RouterProvider router={router} />
          </DirectionProvider>
        </FontProvider>
      </ThemeProvider>
    </StrictMode>
  )
}
