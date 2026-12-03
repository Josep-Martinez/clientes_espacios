# BuqFit — Kit de Activos de Marca Ultra HD (Verde Bosque `#1E372F` & Lima `#DCEE90`)

Todos los logotipos e iconos están reconstruidos con geometría vectorial exacta (arcos circulares y rectas puras en SVG) y renderizados en ultra alta definición (hasta 4K / `3600×1200 px` y `2048×2048 px`), centrados y organizados en **tres variantes de fondo**:

1. **`sin-fondo/` (Transparente):** Para integrar libremente en cabeceras, _navbars_, vídeos o componentes UI. Incluye la versión **Lima + Blanco** (ideal sobre fondos oscuros) y **Lima + Verde Bosque** (ideal sobre fondos claros).
2. **`fondo-verde/` (`#1E372F`):** Versión principal de marca sobre fondo verde bosque sólido.
3. **`fondo-blanco/` (`#FFFFFF`):** Versión adaptada sobre fondo blanco puro (sustituyendo los elementos blancos por verde bosque `#1E372F` para garantizar máximo contraste y legibilidad).
4. **`webapp-favicons/`:** Favicons `.ico` / `.png`, Apple Touch Icon e imagen Open Graph (`1200×630 px`). El manifiesto `site.webmanifest` está en la raíz del paquete.

## Paleta de Colores Oficial

- **Verde Bosque (Fondo / Oscuro):** `#1E372F` (`rgb(30, 55, 47)`)
- **Verde Lima (Acento / Tipografía):** `#DCEE90` (`rgb(220, 238, 144)`)
- **Blanco Puro (Contraste):** `#FFFFFF` (`rgb(255, 255, 255)`)

---

## Código HTML (`<head>`)

```html
<!-- Favicons estándar y vectorial -->
<link rel="icon" type="image/svg+xml" href="/icon.svg" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
<link rel="shortcut icon" href="/favicon.ico" />

<!-- Apple Touch Icon (iOS / iPadOS) -->
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />

<!-- PWA Manifest y color de tema -->
<link rel="manifest" href="/site.webmanifest" />
<meta name="theme-color" content="#1E372F" />

<!-- Open Graph / Vista previa al compartir enlaces -->
<meta property="og:title" content="BuqFit" />
<meta property="og:image" content="/og-image.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="/og-image.png" />
```

---

## Código JSON (`site.webmanifest`)

```json
{
  "name": "BuqFit",
  "short_name": "BuqFit",
  "icons": [
    {
      "src": "/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ],
  "theme_color": "#1E372F",
  "background_color": "#1E372F",
  "display": "standalone"
}
```
