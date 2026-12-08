/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `off` disables the weather module (src/modules/weather) at build time */
  readonly VITE_MODULE_WEATHER?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
