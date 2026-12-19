/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Nombre visible de la app: pantalla de inicio, título, textos, PDF y nombres de archivo.
// Para cambiarlo, edita este valor (o define VITE_APP_NAME al compilar) y publica.
// Los identificadores internos ("freelancevet" en la base de datos, el cifrado y el formato de respaldo) no deben cambiar.
const APP_NAME = process.env.VITE_APP_NAME || 'FreelanceVet';
// Identidad interna (base de datos, cifrado, respaldos y sincronización). FreelanceVet: "freelancevet"; DaniVet: "vetcasa".
// Nunca cambiarla en una instalación publicada: sus datos y respaldos quedarían ilegibles.
const APP_ID = process.env.VITE_APP_ID || 'freelancevet';
if (!/^[a-z][a-z0-9]{2,30}$/.test(APP_ID)) throw new Error(`VITE_APP_ID inválido: ${APP_ID}`);
// Servicios externos autorizados por Isaac para cada instalación. DaniVet (vetcasa) no los tiene hasta que él lo autorice.
//  - maps: mapa de OpenStreetMap y búsqueda de direcciones de clínicas y del domicilio (18-12-2026, FreelanceVet).
//  - drive: sincronización cifrada con Google Drive (19-12-2026, FreelanceVet).
const SERVICES_BY_APP: Record<string, { maps: boolean; drive: boolean }> = {
  freelancevet: { maps: true, drive: true },
  vetcasa: { maps: false, drive: false },
};
const SERVICES = SERVICES_BY_APP[APP_ID] ?? { maps: false, drive: false };
// Ruta base del sitio. En GitHub Pages (sitio de proyecto) es "/<repositorio>/".
const BASE_PATH = process.env.BASE_PATH || '/';

/**
 * Política de seguridad de contenidos (CSP) aplicada solo a la compilación de producción.
 * Los datos se procesan en el dispositivo. Excepciones: la lectura opcional de informes con Claude (api.anthropic.com),
 * con la clave propia de la profesional, y el mapa de OpenStreetMap (mosaicos del mapa y búsqueda de direcciones de
 * clínicas y del domicilio).
 */
/** Reemplaza %APP_NAME% en index.html (título y nombre para la pantalla de inicio del iPhone). */
function appNameInHtml(): Plugin {
  const escaped = APP_NAME.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return { name: 'app-name', transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', escaped) };
}

function contentSecurityPolicy(): Plugin {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${SERVICES.maps ? ' https://tile.openstreetmap.org' : ''}`,
    "font-src 'self'",
    // Única conexión externa: la lectura opcional de informes con Claude (desactivada hasta que la profesional
    // ingresa su propia clave; autorizada por Isaac el 18-10-2026).
    // Mapa y rutas (autorizado por Isaac el 18-12-2026): búsqueda de direcciones de clínicas y del domicilio en
    // OpenStreetMap (Nominatim). Nunca se envían datos de pacientes ni tutores.
    // Sincronización cifrada con Google Drive (autorizada por Isaac el 19-12-2026): solo se suben datos ya cifrados
    // en el dispositivo, a archivos que la app crea en el Drive de la profesional (permiso drive.file).
    `connect-src 'self' blob: data: https://api.anthropic.com${SERVICES.maps ? ' https://nominatim.openstreetmap.org' : ''}${SERVICES.drive ? ' https://www.googleapis.com' : ''}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
  return {
    name: `${APP_ID}-csp`,
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<!--CSP-->',
        `<meta http-equiv="Content-Security-Policy" content="${csp}" />`,
      );
    },
  };
}

export default defineConfig({
  base: BASE_PATH,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
    __APP_NAME__: JSON.stringify(APP_NAME),
    __APP_ID__: JSON.stringify(APP_ID),
    __APP_SERVICES__: JSON.stringify(SERVICES),
  },
  plugins: [
    react(),
    tailwindcss(),
    appNameInHtml(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'icons/*.png'],
      manifest: {
        id: './',
        name: APP_NAME,
        short_name: APP_NAME,
        description: 'Gestión clínica para veterinaria que atiende en varias clínicas. Datos cifrados en el dispositivo.',
        lang: 'es-CL',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f7f4ef',
        theme_color: '#1f5f57',
        categories: ['medical', 'productivity', 'business'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/privacidad\.html$/],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: ['safari16', 'es2022'],
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['src/test/setup.ts'],
    testTimeout: 30000,
  },
});
