# PWA de DGT-eando

Esta guía describe la implementación de la Progressive Web App (PWA), sus
archivos de configuración, cómo se construye y publica, y qué tener en cuenta
al continuar su desarrollo.

## Alcance actual

La aplicación está preparada para instalarse y abrirse en modo independiente en
dispositivos compatibles. La PWA se compone de:

- Metadatos de instalación móvil en `index.html` y `test.html`.
- El manifiesto de instalación en `public/manifest.webmanifest`.
- Iconos de aplicación en `public/icons/`.
- Entradas de build declaradas en `vite.config.js`.
- Una prueba de contrato y recursos en `tests/pwa.test.js`.

No hay un service worker registrado ni una estrategia de caché offline en este
proyecto. La instalabilidad como aplicación independiente no implica que la
aplicación funcione sin conexión. Si se añade soporte offline en el futuro,
habrá que diseñar explícitamente las reglas de caché, actualización y
recuperación de recursos, además de probarlas.

## Entradas HTML y experiencia instalada

`index.html` es la entrada principal y `test.html` es la entrada para realizar
tests. Ambas páginas deben mantener los metadatos de PWA: los usuarios pueden
abrir cualquiera de las dos directamente, y el test no debe perder su
presentación móvil al navegar desde un acceso instalado.

Las dos páginas incluyen:

- `theme-color` con el color de la interfaz.
- `manifest` con una ruta relativa (`./manifest.webmanifest`).
- Metadatos de aplicación móvil para iOS y Android.
- `apple-touch-icon` con el icono de 180 × 180.
- `viewport-fit=cover` para aprovechar las áreas seguras de dispositivos con
  bordes o cámaras integradas.
- `maximum-scale=1.0` y `user-scalable=no` para impedir el zoom de página
  mediante gestos táctiles en los navegadores móviles que respetan estas
  directivas.

El bloqueo de zoom es una decisión de experiencia de usuario, no una garantía
universal del navegador: algunas plataformas pueden ignorar estas directivas
para respetar preferencias o ayudas de accesibilidad. No se interceptan
gestos, eventos táctiles ni atajos del navegador mediante JavaScript. Si se
modifica el `viewport`, hay que actualizar ambas páginas y mantener la prueba
de `tests/pwa.test.js`.

El `viewport` afecta también a la navegación web móvil normal; no se detecta
por JavaScript si la página se abrió instalada. En escritorio, el zoom del
navegador no queda deshabilitado por estas directivas.

Las páginas aplican `overscroll-behavior-x: none` a `html` y `body` para evitar
que un arrastre horizontal alcance el comportamiento de navegación o
retroceso del contenedor de la página. Solo se bloquea el overscroll
horizontal: se conserva el desplazamiento vertical y no se añaden
interceptores JavaScript de `touchstart`, `touchmove` ni gestos.

## Manifiesto

El archivo fuente es `public/manifest.webmanifest`. `vite.config.js` configura
`public/` como el directorio público, de modo que Vite sirve y copia el
manifiesto a la raíz del sitio como `manifest.webmanifest`.

Configuración vigente:

| Propiedad | Valor | Función |
| --- | --- | --- |
| `name` / `short_name` | `DGT-eando` | Nombre de la aplicación |
| `start_url` | `./` | Punto de entrada relativo a la ubicación del manifiesto |
| `scope` | `./` | Ámbito de navegación de la aplicación |
| `display` | `standalone` | Solicita una ventana sin la interfaz normal del navegador |
| `background_color` | `#f3f2ee` | Color de fondo durante la apertura |
| `theme_color` | `#f3f2ee` | Color de la interfaz del navegador/sistema |

El manifiesto declara dos iconos PNG:

- `public/icons/dgteando-192.png` (192 × 192).
- `public/icons/dgteando-512.png` (512 × 512), marcado para uso `any maskable`.

Además, las dos entradas HTML enlazan `public/icons/dgteando-180.png` como
icono de pantalla de inicio de Apple. Mantener el manifiesto y los enlaces HTML
sincronizados es importante cuando se cambien nombres, rutas o iconos.

## Build y publicación

`vite.config.js` establece:

- `publicDir: 'public'`, por lo que manifiesto e iconos se copian tal cual a
  `dist/`.
- `base: '/dgteando/'`, la ruta base utilizada al publicar en GitHub Pages.
- `index.html` y `test.html` como entradas HTML de producción.

El workflow `.github/workflows/deploy-pages.yml` instala dependencias con
`npm ci`, ejecuta `npm run build` y publica `dist/` en GitHub Pages. El build
ejecuta `vite build` y después `scripts/copy-static-assets.js` para copiar
datos JSON e imágenes de la aplicación; los recursos de `public/` los gestiona
Vite directamente.

Para comprobar la salida del build localmente, ejecutar:

```sh
npm run build
```

Después, verificar que `dist/manifest.webmanifest`, `dist/icons/` y las dos
páginas HTML están presentes. El directorio `dist/` es un artefacto generado,
no una fuente que deba editarse.

La publicación está configurada para GitHub Pages bajo `/dgteando/`. Si cambia
el dominio, el prefijo de despliegue o el hosting, revisar conjuntamente
`base`, `start_url`, `scope`, los enlaces relativos y el workflow. Para que el
navegador permita la instalación, se requiere un contexto seguro (normalmente
HTTPS; `localhost` se considera seguro para desarrollo) y que manifiesto,
iconos y páginas sean accesibles con sus rutas correctas.

## Pruebas y verificación

`tests/pwa.test.js` comprueba:

1. Los campos importantes del manifiesto, incluidas las rutas relativas,
   `scope`, modo de visualización, colores e iconos.
2. Las dimensiones PNG de los iconos para Android y Apple.
3. En `index.html` y `test.html`, los metadatos de viewport, manifiesto,
   capacidad de aplicación móvil, barra de estado y enlace al icono Apple.
4. Que no se permita el zoom mediante `maximum-scale=1.0` y
   `user-scalable=no` en ambas páginas.

Ejecutar solo estas pruebas con:

```sh
node --test tests/pwa.test.js
```

La verificación completa del proyecto está descrita en `ARQUITECTURA.md` y se
ejecuta mediante `npm run verificar` (pruebas, build y comprobación de capas).

## Puntos de continuación

- Si se añade una nueva página HTML que pueda abrirse en móvil o desde la PWA,
  decidir si necesita el mismo `viewport`, manifiesto y metadatos Apple; añadir
  su comprobación a `tests/pwa.test.js`.
- No documentar ni anunciar soporte offline hasta implementar y probar un
  service worker y su política de actualización.
- Si se adopta un plugin PWA o un service worker manual, comprobar que no
  duplique manifiestos ni altere la base `/dgteando/`, la salida de Vite o el
  workflow de GitHub Pages.
- Revalidar la instalación en navegadores objetivo después de cambiar
  manifiesto, iconos, `scope`, `start_url` o modo de visualización. Los
  navegadores pueden conservar en caché los metadatos de una instalación ya
  existente; para validar cambios, puede ser necesario volver a instalar la
  aplicación.
- El bloqueo de zoom puede afectar a personas que amplían el contenido para
  leerlo. Si el requisito cambia, retirar ambas directivas de las dos páginas
  y ajustar el test, evitando reemplazarlo por interceptores de gestos.
