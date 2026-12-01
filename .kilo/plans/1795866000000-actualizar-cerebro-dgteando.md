# Plan: Actualizar CEREBRO_DGTEANDO.md con el estado actual del proyecto

## Contexto
El documento `CEREBRO_DGTEANDO.md` no refleja:
- El archivo `js/aplicar_flags.js` (script que lee `flags_preguntas` en Supabase, aplica correcciones a `data/test_XXX.json` y marca filas como aplicadas).
- La funcionalidad de corrección de preguntas con flag (botón `btn-bandera`, modal de edición, parches locales en `progreso._parchesPreguntas`, tabla `flags_preguntas`).
- Las versiones `?v=` reales del HTML (coinciden mal con lo que dice CEREBRO).

**Nota verificada:** la funcionalidad de flags vive en archivos `.tmp` (`storage.js.tmp`, `test_engine.js.tmp`), no en los archivos principales comprometidos. Esto se documentará como tal.

## Decisiones tomadas
- El flujo de GitHub Action se documenta como existente (según indicación del usuario), aunque no haya `.github/` en el repo. Se describe como: marcar flag → `flags_preguntas` → Action ejecuta `aplicar_flags.js` → modifica `data/test_XXX.json` → marca `aplicado=true` en Supabase.
- **No incluir en el árbol de archivos:** archivos `.tmp` ni `data/zip/`.

## Cambios a realizar en CEREBRO_DGTEANDO.md

### 1. Sección 2 — Stack y Reglas de Arquitectura
- Añadir párrafo sobre `js/aplicar_flags.js`: script Node 18+ que lee filas pendientes (`aplicado=eq.false`) de `flags_preguntas` en Supabase, valida cada corrección, aplica sobre `data/test_XXX.json` (escritura atómica: archivo temporal + rename) y marca filas como `aplicado=true` en Supabase. Opciones `--dry-run` y `--data-dir`. Requiere `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (nunca en el navegador ni en git).
- Corregir versiones de cache busting para coincidir con el HTML real:
  - `css/variables.css?v=3` (HTML real; CEREBRO decía v=4)
  - `css/componentes.css?v=2` (coincide)
  - `css/index.css?v=4` (HTML real; CEREBRO decía v=3)
  - `css/test.css?v=9` (HTML real; CEREBRO decía v=8)
  - `js/categorias.js?v=1` (coincide, pendiente refactor)
  - `js/storage.js?v=12` (coincide; pendiente merge de storage.js.tmp con flags)
  - `js/test_engine.js?v=10` (coincide; pendiente merge de test_engine.js.tmp con bandera)
  - `js/index.js?v=6` (faltaba en CEREBRO)

### 2. Sección 4 — Estructura y Responsabilidad Única (SRP)
- Actualizar árbol de archivos añadiendo únicamente `js/aplicar_flags.js` como script de aplicación de flags.
- **No incluir** archivos `.tmp` ni `data/zip/` en el árbol.
- Añadir nota: la funcionalidad de flags/bandera está implementada en archivos `.tmp` pendientes de merge a los principales.

### 3. Sección 5 — Especificaciones del Motor Anki DGT
- Añadir subsección "Corrección de preguntas con flag / parches locales":
  - `MODOS_BANDERA = ['repaso', 'falladas']`; `btn-bandera` solo visible en esos modos.
  - Botón `btn-bandera` en `repaso-topbar-acciones` de la barra superior del repaso. Muestra punto `corregida` si ya existe parche para esa pregunta.
  - Click en `#btnBandera` → `abrirCorreccionActual()` → `abrirModalCorreccion()`.
  - Modal de corrección: campos enunciado, opciones a/b/c, correcta (radio), explicación opcional, nota opcional. Validación antes de guardar.
  - `guardarFlagPregunta(payload)` en storage.js.tmp: parche local inmediato en `progreso._parchesPreguntas["XXX_YY"]` + `.upsert()` en `flags_preguntas` (`aplicado=false`, conflicto `user_id,pregunta_id`) si hay sesión de Auth.
  - `sincronizarFlagsPendientes()` reenvía parches no sincronizados al recuperar sesión (llamado en arranque de repaso).
  - `aplicarParcheAPregunta()` / `aplicarParchesATest()` en test_engine.js.tmp: aplican parches locales al cargar el test antes de renderizar.
  - Flujo completo (documentado como existente): usuario marca flag → parche local inmediato → `flags_preguntas` en Supabase → GitHub Action ejecuta `aplicar_flags.js` → modifica `data/test_XXX.json` → marca `aplicado=true` en Supabase.

### 4. Sección 6 — Roadmap Actual
- Fase 1 (Motor Anki y Analítica): marcar completados los ítems ya en código (test.html dinámico, tarjeta Anki, atajos 1-3/1-4, categorización DGT, migración silenciosa, selección ponderada, Top 3 flojas, modal configuración Anki, cronómetro y sugerencia 65%/35%). Mantener pendientes: validar test.html en vivo, modularizar categorización, pestaña "Más falladas".
- Fase 2 (Limpieza CSS): marcar completados (paleta única, separación en componentes/index/test.css). Mantener pendiente: higiene inmediata de `?v=` en HTML.
- Añadir ítems: "Corrección de preguntas con flag (parches locales + flags_preguntas + aplicar_flags.js)" — estado: implementado en `.tmp`, pendiente de merge.
- Fase 4 (Seguridad, Supabase y Despliegue): anotar que `flags_preguntas` usa `UNIQUE (user_id, pregunta_id)` y `.upsert()`, y que `aplicar_flags.js` opera con `SUPABASE_SERVICE_ROLE_KEY`.

## Criterios de aceptación
- CEREBRO_DGTEANDO.md menciona `js/aplicar_flags.js` y su propósito exacto.
- Las versiones `?v=` coinciden con el HTML real de `index.html` y `test.html`.
- El árbol de archivos en la sección 4 incluye `js/aplicar_flags.js` y NO incluye `.tmp` ni `data/zip/`.
- Existe una sección documentando el flujo de corrección de preguntas con flag (parche local → flags_preguntas → GitHub Action/aplicar_flags.js → data/ → aplicado=true).
- Se aclara que la funcionalidad de flags vive en `.tmp` (pendiente de merge).
- El roadmap refleja el estado actual de implementación.

## Archivos de referencia (no modificar en este plan)
- `js/aplicar_flags.js` — script de aplicación de flags
- `js/storage.js.tmp` — `guardarFlagPregunta`, `sincronizarFlagsPendientes`, `obtenerParchePregunta`, `_parchesPreguntas`
- `js/test_engine.js.tmp` — `btn-bandera`, modal de corrección, `aplicarParcheAPregunta`, `aplicarParchesATest`
- `css/*.tmp` — tokens `--bandera-*`, clases `.btn-bandera`, `.modal-correccion`
- `rebase_ia.diff` — diff completo entre archivos principales y sus versiones `.tmp`
