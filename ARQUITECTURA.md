# Arquitectura

## Capas y composición

- **datos** (`js/datos/`): modelos, tipos y normalización de estructuras del dominio.
- **motor** (`js/motor/`): reglas de dominio deterministas; fechas, SRS, examen, mazo y estadísticas.
- **infra** (`js/infra/`): persistencia local, Supabase y carga de tests remotos.
- **servicios** (`js/servicios/`): coordina casos de uso entre motor, datos e infraestructura.
- **ui** (`js/ui/`): componentes de presentación e interacción con el DOM.
- Las raíces de composición son `js/index.js`, `js/test_engine.js` y `js/test-mode.js`; son los únicos `.js` permitidos directamente en `js/` y están exentos de las reglas de imports.

## Dependencias

Regla general: **ui → servicios → motor/infra → datos**. `motor` e `infra` dependen de `datos`; `servicios` puede coordinar `datos`, `motor` e `infra`. La UI consume servicios para ejecutar casos de uso. No invertir estas dependencias ni hacer que una capa inferior dependa de una superior.

## Convenciones

- Cero `extends` y cero `class`; usar funciones y composición.
- Las fábricas `crearX(deps)` reciben explícitamente sus dependencias por parámetro.
- Las fábricas devuelven objetos con forma y orden de propiedades fijos.
- Mantener puros los núcleos del dominio: inyectar `hoy` y la fuente de azar en vez de leer el reloj o `Math.random` dentro del núcleo.
- Para dependencias cuyo valor puede cambiar, inyectar una función lectora (`get...`) y leer el valor al usarlo; no capturar una instantánea.

## Cómo añadir código

- Dato nuevo → `js/datos/`.
- Regla de negocio → `js/motor/`, con `hoy` y `azar` por parámetro cuando corresponda.
- Acceso a red o `localStorage` → `js/infra/`.
- Caso de uso → `js/servicios/`.
- DOM → `js/ui/`.
- Cada módulo exporta lo mínimo necesario.

## Árbol resumido

Árbol versionado según `git ls-files js scripts tests tools e2e` (sufijos omitidos):

- `js/`: `index.js`, `test_engine.js`, `test-mode.js`.
- `js/datos/`: `config-anki`, `config-repaso`, `estado-tarjeta`, `parche-pregunta`, `pregunta`, `resultado-test`, `sesion-repaso`, `tarjeta`, `tipos`.
- `js/motor/`: `azar`, `categorias`, `cola-repaso`, `estadisticas`, `examen`, `fechas`, `mazo`, `parches`, `racha`, `resultados`, `srs`.
- `js/infra/`: `almacen-local`, `fsrs`, `supabase`, `tests-remotos`.
- `js/servicios/`: `flags`, `mazo`, `notas`, `parches`, `progreso`, `revision`.
- `js/ui/comun/`: `dom`, `formato`, `transiciones`; `js/ui/correccion/`: `modal-correccion`.
- `js/ui/dashboard/`: `copia-seguridad`, `grafica`, `modal-anki`, `paneles`, `tabla`, `temas`.
- `js/ui/test/`: `examen`, `plantillas`, `presentacion`, `repaso`, `repaso-vistas`, `repaso-flujo`, `temporizador`.
- `scripts/`: `aplicar_flags`, `copy-static-assets`, `correcciones`, `mensaje_commit`, `generar_test.py`, `procesar_capturas.py`.
- `tests/`: `call_graph`, `capas`, `categorias`, `cola-repaso`, `correcciones`, `datos`, `dom`, `estadisticas`, `estructuras`, `examen`, `fechas`, `flags`, `formato`, `mazo`, `mensaje_commit`, `parches`, `plantillas`, `progreso-puro`, `proyecto`, `sesion-repaso`, `srs` (`*.test.js`).
- `tools/`: `comprobar-capas`, `generate-call-graph`.
- `e2e/`: `01-persistencia`, `02-dashboard`, `03-grafica`, `04-modo-examen`, `05-modo-repaso-srs`, `06-parches` (`*.spec.js`), `fixtures`, `helpers` (`*.js`).

Decisión de cierre: se conserva la composición existente y solo se reubica `transiciones.js` en `js/ui/comun/`.

## Verificación

- `npm run verificar`: ejecuta pruebas, build y comprobación de capas (`npm test && npm run build && npm run capas`).
- El test de proyecto ejecuta `tsc -p tsconfig.json --checkJs --noEmit`; filtra `TS2304`, `TS2305`, `TS2307`, `TS2552` y `TS2503`. Para ejecutarlo aislado: `node --test tests/proyecto.test.js`. La salida filtrada esperada no contiene errores.
- Para la descripción detallada de responsabilidades, dependencias, APIs y flujos de los servicios: [`docs/servicios.md`](docs/servicios.md).
