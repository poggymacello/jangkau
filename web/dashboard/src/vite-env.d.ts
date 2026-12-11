/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Key Google Maps untuk peramban (Embed + Street View), dibatasi ke domain Jangkau. */
  readonly VITE_GOOGLE_MAPS_KEY?: string
}
