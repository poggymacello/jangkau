/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Key Google Maps untuk peramban (Embed + Street View), dibatasi ke domain Jangkau. */
  /** Sumber data dasbor: `api` (bawaan, backend Jangkau) atau `simulasi` (skenario Merapi berlabel). */
  readonly VITE_JANGKAU_SUMBER?: 'api' | 'simulasi'
}
