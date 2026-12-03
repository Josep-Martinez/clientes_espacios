# Paleta de color actual de BuqFit

Este documento describe los colores que utiliza actualmente la interfaz de la aplicación. La referencia principal es `src/styles/app.css`; algunos componentes de `src/styles/buqfit.css` todavía declaran colores directamente.

## Identidad visual

La interfaz actual utiliza una gama natural: verdes oscuros para la marca y el texto, fondos cálidos casi blancos y un verde lima como acento.

| Nombre | Color | Uso actual |
|---|---|---|
| Tinta | `#19332E` | Texto principal y elementos de marca |
| Tinta suave | `#31554C` | Texto secundario destacado e iconos |
| Verde bosque | `#1F483C` | Elementos de marca y bordes con transparencia |
| Verde bosque oscuro | `#15382F` | Fondos oscuros y estados de alto contraste |
| Lima | `#D8EF83` | Acento, selección y contadores |
| Lienzo | `#F4F3EC` | Fondo general de la aplicación |
| Superficie | `#FFFEFA` | Tarjetas, controles y paneles claros |
| Superficie suave | `#F7F7F1` | Fondos secundarios |
| Línea | `#DBE1D7` | Bordes y separadores |
| Línea fuerte | `#C0CEC2` | Bordes con más contraste |
| Texto secundario | `#5B6E68` | Texto auxiliar y descripciones |

## Colores de estado y apoyo

| Uso | Fondo | Texto / acento |
|---|---|---|
| Éxito | `#E8F4E9` | `#245A36` (alerta); `#18633E` (token) |
| Error | `#FFF0E9` | `#873D2E` (alerta); `#9B3029` (token) |
| Información | `#E8EFF6` | `#315571` |
| Foco de teclado | — | `#245FE6` |
| Coral de apoyo | — | `#F18E70` |
| Lila de apoyo | — | `#D9D4F5` |

Los colores de estado y apoyo son secundarios. Para mantener la interfaz coherente, los componentes nuevos deberían reutilizar primero los tokens globales definidos en `src/styles/app.css`.

## Variables CSS actuales

```css
--ink: #19332e;
--ink-soft: #31554c;
--muted: #5b6e68;
--canvas: #f4f3ec;
--surface: #fffefa;
--surface-muted: #f7f7f1;
--line: #dbe1d7;
--line-strong: #c0cec2;
--forest: #1f483c;
--forest-dark: #15382f;
--lime: #d8ef83;
--coral: #f18e70;
--lilac: #d9d4f5;
--success: #18633e;
--danger: #9b3029;
--focus: #245fe6;
```

## Relación con el logo nuevo

El kit oficial del logo usa verde bosque `#1E372F` y lima `#DCEE90`, coherentes con la gama que ya utiliza la app. El cambio actual sustituye los recursos de marca; mantiene los tokens y colores existentes de la interfaz en `src/styles/app.css` y `src/styles/buqfit.css`.
