/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Jarvis Cloud address the page offers first. Without it, the page's own origin. */
  readonly VITE_JARVIS_SERVER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
