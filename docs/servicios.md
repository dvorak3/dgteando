# Servicios de aplicación

Esta guía describe el comportamiento actual de los módulos de `js/servicios/`: qué caso de uso coordina cada uno, qué consume y qué persiste. Es una referencia para mantener los flujos existentes y retomar trabajo en la capa de servicios.

La arquitectura general está en [`ARQUITECTURA.md`](../ARQUITECTURA.md). La regla de dependencias sigue siendo **UI → servicios → motor/infra → datos**: la UI coordina interacciones, los servicios reúnen reglas del motor y operaciones de infraestructura, y las reglas puras permanecen en `js/motor/`.

## Mapa de módulos

| Servicio | Responsabilidad | Consumidores principales | Pruebas relacionadas |
| --- | --- | --- | --- |
| [`flags.js`](../js/servicios/flags.js) | Guarda reportes/correcciones de preguntas en el dispositivo y sincroniza lotes con Supabase. | `test_engine.js`, modal de corrección, flujos de examen y repaso. | [`flags.test.js`](../tests/flags.test.js), [`06-parches.spec.js`](../e2e/06-parches.spec.js) |
| [`mazo.js`](../js/servicios/mazo.js) | Construye, migra y actualiza las tarjetas Anki a partir de los tests publicados. | Composición del dashboard y del motor de tests. | [`mazo.test.js`](../tests/mazo.test.js), pruebas E2E del dashboard y repaso. |
| [`notas.js`](../js/servicios/notas.js) | Guarda o elimina notas personales de tarjetas. | Controles de notas de examen y repaso. | [`servicio-notas.test.js`](../tests/servicio-notas.test.js), [`progreso-fusion.test.js`](../tests/progreso-fusion.test.js) |
| [`parches.js`](../js/servicios/parches.js) | Lee, normaliza y fusiona parches de preguntas guardados con el progreso. | Composición del dashboard y `test_engine.js`. | [`parches.test.js`](../tests/parches.test.js), [`progreso-fusion.test.js`](../tests/progreso-fusion.test.js) |
| [`progreso.js`](../js/servicios/progreso.js) | Coordina configuración, resultados, actividad, exportación e importación del progreso. | Dashboard, examen, repaso y otros servicios. | [`progreso-puro.test.js`](../tests/progreso-puro.test.js), [`progreso-fusion.test.js`](../tests/progreso-fusion.test.js) |
| [`revision.js`](../js/servicios/revision.js) | Construye colas de repaso, calcula estadísticas y coordina la calificación FSRS. | `test_engine.js` y la UI de repaso. | [`srs.test.js`](../tests/srs.test.js), [`cola-repaso.test.js`](../tests/cola-repaso.test.js), [`estadisticas.test.js`](../tests/estadisticas.test.js), E2E de repaso. |

> El inventario de servicios de `ARQUITECTURA.md` se actualiza junto con esta guía. `notas.js` es un módulo vigente aunque no forme parte de aquella lista histórica de archivos.

## Datos y persistencia compartidos

El estado funcional se guarda principalmente en el objeto `progreso_tests` de `localStorage`, gestionado por [`infra/almacen-local.js`](../js/infra/almacen-local.js). Sus propiedades más relevantes para estos servicios son:

| Propiedad | Uso |
| --- | --- |
| `test_NNN` | Resultado, número de intentos e historial de cada test. |
| `_meta` | Configuración Anki, fecha de examen, marca de inicialización del mazo y otros metadatos. |
| `_tarjetas` | Mapa de tarjetas Anki por clave estable, por ejemplo `007_01`. |
| `_parchesPreguntas` | Parches locales de preguntas, indexados por clave estable. |

Hay dos operaciones de sincronización distintas y complementarias:

1. **Progreso completo:** `guardarProgreso` escribe inmediatamente en `localStorage` y deja una sincronización pendiente. `esperarGuardadoProgreso` intenta vaciarla a Supabase; al abandonar la página también se intenta con `keepalive`. La navegación no espera la confirmación remota: la marca pendiente se conserva localmente si la red falla o se interrumpe la petición. Esta persistencia y sus conflictos se implementan en `infra/almacen-local.js`.
2. **Lote de correcciones:** `flags.js` conserva una cola aparte en `localStorage` y envía sus filas a `flags_preguntas`, seguidas de un marcador en `flags_sesiones`. Este flujo activa el procesamiento automatizado documentado en [`supabase/README.md`](../supabase/README.md).

Por tanto, una corrección puede existir a la vez como parche local dentro del progreso y como fila pendiente/enviada del sistema de flags. La cola de flags no sustituye al guardado del progreso.

## Grafo de dependencias de servicios

```text
UI / raíces de composición
  ├─ flags
  ├─ parches
  ├─ progreso ── infra/almacen-local
  │      └────── motor/notas (configura la fusión de notas)
  ├─ mazo ────── progreso
  │      └────── infra/tests-remotos
  ├─ revision ── progreso + mazo
  └─ notas ───── mazo + infra/almacen-local + motor/notas

flags ────────── datos/parche-pregunta + datos/tarjeta + infra/supabase
parches ──────── datos/parche-pregunta + datos/tarjeta + infra/supabase
```

La relación entre `progreso.js` y `infra/almacen-local.js` es deliberada: el servicio registra una función de fusión de dominio al cargar el módulo, y la infraestructura la usa cuando incorpora el progreso remoto. El código de red/localStorage permanece en infraestructura; las reglas de notas y tarjetas permanecen en el motor y los datos.

## Servicio de progreso

[`progreso.js`](../js/servicios/progreso.js) ofrece operaciones de alto nivel sobre resultados, configuración y actividad. Al inicializarse, registra `fusionarNotasEnProgreso` en el almacenamiento local para que la sincronización remota combine correctamente las notas.

### Fecha de examen y configuración

- `obtenerFechaExamen()` lee `_meta.fechaExamen` si tiene forma `AAAA-MM-DD`; si falta o no tiene ese formato devuelve `2026-12-10`, fecha por defecto definida en el servicio.
- `guardarFechaExamen(fechaISO)` escribe la fecha en `_meta` y llama a `guardarProgreso`. El llamador debe proporcionar una fecha válida; la función no valida el calendario.
- `calcularDiasHastaExamen()` compara la fecha actual con la fecha configurada y devuelve al menos un día.
- `obtenerConfigAnki()` normaliza `_meta.ankiConfig`, incluyendo los valores por defecto definidos por [`datos/config-anki.js`](../js/datos/config-anki.js).
- `guardarConfigAnki(cambios)` mezcla los cambios con la configuración normalizada actual, normaliza el resultado y lo guarda. Devuelve el resultado de `guardarProgreso`.

### Resultados y actividad

- `guardarResultadoTest(claveTest, aciertos, fallos, total = 30, indicesFallados = null, preguntas = null)` registra un intento nuevo.
- `actualizarResultadoTest(...)` recalcula y reemplaza el último resultado, por ejemplo después de editar una respuesta y corregir de nuevo.
- Ambas funciones pasan el estado por las reglas de [`motor/resultados.js`](../js/motor/resultados.js), añaden los fallos al mazo cuando corresponde y guardan el resultado localmente. Las categorías de los fallos se obtienen de `categoriaDePregunta`.
- `obtenerHistorialTest(claveTest)` devuelve el historial existente o adapta al vuelo el formato antiguo de un único resultado.
- `calcularRachaEstudio()` delega el cómputo en `motor/racha.js`, a partir del progreso actual y la fecha de hoy.
- `registrarActividadRepasoInteligente()` añade la fecha actual a `_meta.diasRepasoInteligente` solo si aún no está registrada y guarda el progreso.

`categoriaDePregunta(pregunta)` respeta/clasifica la categoría de una pregunta mediante `motor/categorias.js`; si no puede obtener una categoría usa `Normativa general`.

### Copias de seguridad y borrado

- `exportarJSON()` genera y descarga `resultados_tests.json` con el progreso completo del dispositivo.
- `importarJSON(archivo, callback?)` lee un archivo, analiza JSON, guarda el contenido y ejecuta el callback de refresco. Un archivo inválido o un error de guardado muestra un aviso y se registra en consola.
- `borrarProgreso()` borra resultados y tarjetas, pero conserva `_meta` (excepto `_meta.ankiInicializado`) y `_parchesPreguntas`. No equivale a borrar absolutamente todo el estado local.

### API exportada

Además de las operaciones descritas arriba, las exportaciones de este módulo son:

| Función | Resultado/efecto |
| --- | --- |
| `obtenerFechaExamen`, `guardarFechaExamen`, `calcularDiasHastaExamen` | Leer/guardar la fecha y calcular los días restantes. |
| `obtenerConfigAnki`, `guardarConfigAnki` | Leer o actualizar la configuración normalizada. |
| `calcularRachaEstudio`, `registrarActividadRepasoInteligente` | Consultar la racha o registrar actividad diaria de repaso. |
| `categoriaDePregunta` | Calcular la categoría de dominio de una pregunta. |
| `guardarResultadoTest`, `actualizarResultadoTest`, `obtenerHistorialTest` | Registrar/recalcular un resultado o consultar su historial. |
| `exportarJSON`, `importarJSON`, `borrarProgreso` | Exportar, importar o limpiar parcialmente el progreso. |

## Servicio del mazo

[`mazo.js`](../js/servicios/mazo.js) combina datos de tests, categorías, reglas puras del mazo y persistencia. Descarga los tests mediante [`infra/tests-remotos.js`](../js/infra/tests-remotos.js), que intenta los IDs del 1 al 90 y tolera nombres con o sin ceros iniciales.

### Consultas y creación

- `crearTarjeta(testId, preguntaIdx, hoy?, categoria?)` delega la forma inicial de una tarjeta en `motor/mazo.js`.
- `obtenerTarjetas()` lee `_tarjetas` y normaliza cada tarjeta con `datos/tarjeta.js`. Si detecta una conversión necesaria, programa el guardado del formato normalizado.
- `necesitaInicializarMazo()` devuelve `true` si no hay tarjetas o falta `_meta.ankiInicializado`.
- `incorporarPreguntasAlMazo(progreso, cargas, hoy)` es una operación síncrona sobre el progreso recibido. Calcula las categorías y delega la incorporación en `motor/mazo.js`; añade solo preguntas que puedan estudiarse (incluyen respuesta correcta), conserva el estado de tarjetas existentes y devuelve contadores como `anadidas`, `testsNuevos`, `omitidas` y `categorizadas`.

### Sincronización e inicialización

- `inicializarMazoAnkiDesdeTests()` descarga los tests disponibles, vuelve a leer el progreso **después** de la descarga para no pisar cambios concurrentes, incorpora tarjetas, marca `ankiInicializado` cuando hay tarjetas y guarda el progreso.
- `sincronizarNuevosTestsAlMazo()` incorpora preguntas/test nuevos y completa categorías pendientes sin reiniciar el historial. Solo guarda si hubo altas, categorizaciones o si tuvo que marcar el mazo como inicializado. Devuelve el resumen y `guardadoLocal`.
- `asegurarCategoriasDGT()` inicializa o migra el mazo según haga falta. Usa `sessionStorage.anki_sync_tests` para no repetir el trabajo en la misma pestaña; si la carga no aporta tests, lanza un error.
- `sincronizarTestsSiToca()` realiza una sincronización como máximo una vez por pestaña, si el mazo ya está inicializado. Si hay un error lo registra y devuelve `null`, dejando que pueda reintentarse en otra ocasión.
- `reiniciarProgresoAnki()` vacía `_tarjetas`, elimina el indicador de inicialización y reconstruye el mazo; conserva el resto del progreso.

En la práctica, el dashboard inicia una sincronización de tests después de cargar el progreso. El catálogo de temas primero sincroniza el progreso remoto y luego asegura que las tarjetas estén preparadas. Esta separación permite iniciar la app sin descargar todos los tests en cada vista.

### API exportada

El módulo exporta `categoriaDePregunta` (reexportada desde `progreso.js`), `crearTarjeta`, `obtenerTarjetas`, `necesitaInicializarMazo`, `incorporarPreguntasAlMazo`, `inicializarMazoAnkiDesdeTests`, `sincronizarNuevosTestsAlMazo`, `asegurarCategoriasDGT`, `sincronizarTestsSiToca` y `reiniciarProgresoAnki`.

## Servicio de revisión

[`revision.js`](../js/servicios/revision.js) coordina el estado de las tarjetas, la programación FSRS, las estadísticas y la selección de preguntas. Las reglas de intervalo y el adaptador de `ts-fsrs` se describen con más detalle en [`fsrs.md`](./fsrs.md).

### Programación y calificación

- `previsualizarIntervalosTarjeta(clave)` devuelve `null` si no existe la tarjeta; en caso contrario calcula los intervalos propuestos para `hard`, `medium`, `easy` y `again`.
- Previsualización y calificación usan la misma tarjeta, configuración, fecha, retención preexamen y contexto de días fáciles. El azar se siembra con clave, número de revisiones, fecha y nivel; así se mantienen estables las propuestas que se muestran.
- `calificarTarjetaAnki(clave, nivelConfianza, tiempoSegundos, acierto?)` calcula la transición mediante `motor/srs.js` y `infra/fsrs.js`, guarda el progreso y devuelve la tarjeta actualizada. Si la tarjeta no existe o el nivel no es válido, el motor genera un error. El guardado del progreso es local; no es una llamada directa a Supabase.
- `registrarFallosEnMazo(progreso, testId, indicesFallados, preguntas?)` actualiza las tarjetas falladas **en el objeto de progreso recibido**, sin guardarlo por sí mismo. Se usa al registrar un resultado de test; la operación que invoca el servicio debe persistir el progreso resultante.

### Colas y estadísticas

- `obtenerColaRepasoHoy()` lee tarjetas, configuración y días hasta el examen; usa estadísticas por categoría y delega el orden, cuotas y muestreo en `motor/cola-repaso.js`.
- `obtenerColaPorTema(temaId)` crea una cola temática sin escribir progreso: incluye tarjetas nuevas y ya vencidas, y respeta el instante de vencimiento de los pasos cortos FSRS. Lanza un error si el tema no existe o está inactivo.
- `obtenerTarjetasDeTema(temaId)` devuelve todas las tarjetas de la categoría, incluidas las que siguen en cooldown; se usa para calcular el progreso global del tema, no para construir su cola de práctica.
- `calcularEstadisticasCategorias(tarjetas?)` calcula conteos, fallos, revisiones y tasa de fallo por categoría; si no recibe una lista usa todo el mazo.
- `obtenerCategoriasDebiles(max = 3, minRevisiones = 3)` devuelve las categorías con mayor tasa de fallos que cumplen el mínimo de revisiones.
- `barajarListaAnki`, `barajarEvitandoMismoTest` y `muestrearPonderado` son adaptadores del motor puro que inyectan `Math.random`.

### API exportada

El módulo exporta `previsualizarIntervalosTarjeta`, `calificarTarjetaAnki`, `registrarFallosEnMazo`, `calcularEstadisticasCategorias`, `obtenerCategoriasDebiles`, `barajarListaAnki`, `barajarEvitandoMismoTest`, `muestrearPonderado`, `obtenerColaRepasoHoy` y `obtenerColaPorTema`.

## Servicio de parches de preguntas

[`parches.js`](../js/servicios/parches.js) proporciona lecturas normalizadas de `_parchesPreguntas` y una sincronización de lectura del documento de progreso remoto.

- `obtenerParchesPreguntas()` devuelve un mapa nuevo con los parches locales válidos; las entradas inválidas se omiten.
- `obtenerParchePregunta(testId, preguntaIdx)` devuelve un parche normalizado o `null`.
- `conservarParchesLocalesMasRecientes(datosNube)` mezcla en el objeto remoto los parches locales que no existan allí o cuya fecha `actualizadoEn` sea más reciente. Los datos remotos de los demás campos no se reescriben.
- `sincronizarDesdeNube()` lee `progreso.datos` de Supabase, conserva los parches locales más recientes y guarda el resultado en `localStorage`. Si Supabase devuelve error, lo registra y devuelve el progreso local disponible.

Este `sincronizarDesdeNube()` es una sincronización específica de parches y **no es la misma función** que `infra/almacen-local.js::sincronizarDesdeNube()`. La primera descarga/fusiona el documento de progreso para asegurar que la UI vea parches actuales; la segunda compara marcas de sincronización y fusiona el progreso remoto con las reglas configuradas. Las raíces de composición importan explícitamente el servicio de parches para la carga inicial de examen/dashboard.

Las cuatro exportaciones son `sincronizarDesdeNube`, `obtenerParchesPreguntas`, `obtenerParchePregunta` y `conservarParchesLocalesMasRecientes`.

## Servicio de flags y correcciones

[`flags.js`](../js/servicios/flags.js) conserva cada corrección primero en el dispositivo y mantiene una cola independiente para enviarla. El esquema y el disparador del procesamiento remoto se explican en [`supabase/README.md`](../supabase/README.md) y [`supabase/flags_preguntas.sql`](../supabase/flags_preguntas.sql).

### Guardado local y cola pendiente

El parche pasa por `normalizarParchePregunta`, que valida el test, el índice, el enunciado, las opciones y la respuesta correcta. `guardarFlagPregunta(payload)` luego:

1. actualiza `progreso_tests._parchesPreguntas[clave]`;
2. añade o reemplaza la entrada de la clave en `flags_sesion_pendientes`;
3. marca la corrección como pendiente de sincronización;
4. prepara la sesión Supabase en segundo plano.

Sin imagen, el guardado local se completa y devuelve `{ ok: true, parche, nube: "pendiente", loteId }`. El guardado no espera a que Supabase confirme la fila.

La cola serializada tiene esta forma:

```json
{
  "id": "uuid-del-lote",
  "flags": []
}
```

El ID se reutiliza mientras el lote siga activo. Una corrección nueva con la misma clave reemplaza a la anterior dentro de la cola. `leerColaFlagsSesion()` valida el formato y normaliza cada parche; si los datos guardados no son válidos, lanza un error en vez de descartarlos silenciosamente.

### Imágenes

Si hay un `imagenArchivo`, el servicio solo acepta JPG, PNG o WebP de entre 1 byte y 5 MB. Se obtiene una sesión Supabase, se sube el archivo al bucket `preguntas-pendientes` bajo una ruta asociada al usuario/test/pregunta y se conserva la URL pública y la ruta de Storage en el parche.

En este camino, el guardado del parche local ocurre después de que la subida haya concluido. Si la autenticación o la subida de imagen falla, la promesa falla y la UI recibe el error; no se guarda una corrección local sin imagen como fallback automático.

### Envío e idempotencia

- `filaFlagDesdeParche(parche, userId)` adapta los nombres de dominio al esquema de `flags_preguntas`. `es_nueva` siempre se envía como booleano explícito: `true` para altas y `false` para correcciones normales. No se debe omitir; las filas del mismo `upsert` pueden combinar columnas y una columna ausente podía acabar como `NULL`, violando el `NOT NULL` de la base de datos.
- `sincronizarFlagsSesion({ keepalive? })` comparte una promesa si ya hay una sincronización activa. Si no hay filas devuelve `{ ok: true, enviados: 0, sinCambios: true }`.
- `ejecutarSincronizacionFlagsSesion(keepalive)` sube primero todas las filas a `flags_preguntas` con conflicto `(user_id, pregunta_id)` y después inserta el marcador único en `flags_sesiones`. El trigger SQL genera el único dispatch del lote al insertar ese marcador.
- Con `keepalive: false`, usa el cliente Supabase. Con `keepalive: true`, usa `fetch` con `keepalive` y el token de sesión, para el cierre de página.
- Solo después de que ambas peticiones hayan tenido éxito marca como sincronizados los parches locales que no hayan cambiado mientras se subía el lote. Luego retira de la cola únicamente las versiones enviadas; correcciones nuevas concurrentes permanecen pendientes.
- Si Supabase rechaza una petición, lanza el error y no vacía la cola. El usuario puede reintentar; el marcador con UUID evita volver a disparar el mismo lote.

La UI inicia la sincronización de flags en segundo plano al terminar/corregir un examen. Al salir del examen o del repaso solo espera a que concluya un guardado local de corrección que siga activo; no espera a Supabase. Durante `beforeunload` también intenta enviar con `keepalive`. Si falla o la navegación interrumpe la petición, la cola y el parche permanecen en el dispositivo para un reintento posterior.

### API exportada

| Función | Responsabilidad |
| --- | --- |
| `filaFlagDesdeParche(parche, userId)` | Serializar un parche para `flags_preguntas`. |
| `nuevoIdLoteFlags()` | Crear el UUID del lote. |
| `leerColaFlagsSesion()`, `guardarColaFlagsSesion(cola)` | Leer/validar o persistir la cola activa. |
| `encolarFlagSesion(payload)` | Normalizar y añadir/reemplazar una entrada por clave. |
| `obtenerSesionExistente()`, `iniciarSesionAnonimaSiHaceFalta()`, `prepararSesionFlags()` | Consultar o preparar y compartir la promesa de sesión. |
| `guardarParcheLocal(parche)`, `guardarFlagPregunta(payload)` | Persistir directamente el parche o ejecutar el flujo completo de guardado de corrección. |
| `upsertFlagsConKeepalive(filas, marcador, accessToken)` | Enviar filas y marcador mediante `fetch` con `keepalive`. |
| `sincronizarFlagsSesion(opciones?)`, `ejecutarSincronizacionFlagsSesion(keepalive)` | Coordinar o ejecutar el envío completo de la cola. |

## Servicio de notas

[`notas.js`](../js/servicios/notas.js) guarda anotaciones personales dentro de cada tarjeta (`_tarjetas[clave].nota`). Expone la fábrica `crearGuardarNotaTarjeta(dependencias)` para poder sustituir lectores, persistencia y reloj durante pruebas, y la instancia de producción `guardarNotaTarjeta`.

El flujo de `guardarNotaTarjeta(clave, texto)` es:

1. busca la tarjeta en `obtenerTarjetas()`; si no existe, lanza un error sin escribir;
2. crea una copia con `motor/notas.js::conNota`, que recorta texto, limita a `NOTA_MAX`, convierte texto vacío a `undefined` y fija `notaActualizadaEn`;
3. copia `_tarjetas` al progreso y persiste el progreso;
4. devuelve `{ nota, notaActualizadaEn }`.

No elimina la tarjeta al borrar su nota: registra la eliminación como nota vacía (`undefined`) con una marca temporal nueva. La sincronización del documento de progreso usa `fusionarNotasEnProgreso`: las tarjetas exclusivas de cualquiera de los lados se conservan; para tarjetas compartidas gana la nota con marca temporal más reciente (con desempate determinista), mientras que los otros campos de la tarjeta compartida conservan los valores remotos. Esto evita que una sincronización reintroduzca una nota antigua o borre una tarjeta local exclusiva.

El módulo exporta `NOTA_MAX`, `crearGuardarNotaTarjeta(dependencias)` y `guardarNotaTarjeta(clave, texto)`.

## Flujos de extremo a extremo

### Alta o corrección de pregunta

```text
UI/modal
  → guardarFlagPregunta
  → normalizar y guardar _parchesPreguntas localmente
  → encolar en flags_sesion_pendientes
  → (opcional) subir imagen a Storage
  → sincronizarFlagsSesion
  → upsert flags_preguntas
  → insertar flags_sesiones
  → marcar parche sincronizado y retirar lo enviado
```

La corrección se aplica inmediatamente en la sesión a través del callback del modal. Si la red falla al sincronizar, el trabajo local queda disponible para un nuevo intento.

### Terminar un examen

```text
examen → esperar sincronización inicial del progreso/parches
       → guardarResultadoTest o actualizarResultadoTest
       → sincronizarFlagsSesion
       → presentar el estado del guardado y los fallos enviados
```

Los fallos del examen también actualizan el mazo por medio del servicio de progreso y las reglas de `motor/resultados.js`. El resultado local y el envío de flags son operaciones separadas.

### Iniciar el repaso

```text
repaso → asegurarCategoriasDGT / sincronizarTestsSiToca
       → obtenerColaRepasoHoy u obtenerColaPorTema
       → previsualizarIntervalosTarjeta
       → calificarTarjetaAnki
       → progreso local pendiente de sincronización
```

Al salir, la UI no espera la confirmación de los envíos remotos. `pagehide` intenta enviar el progreso con `keepalive` y `beforeunload` intenta hacer lo mismo con los flags. Los cambios ya están persistidos localmente; si una petición falla, sus marcas/colas pendientes se conservan para reintentar.

## Contratos de mantenimiento

- Mantener en `js/servicios/` la coordinación de casos de uso; no mover allí reglas deterministas que pertenecen a `js/motor/`.
- Mantener acceso a `localStorage`, Supabase, fetch y descargas en `js/infra/`, salvo servicios que ya coordinan explícitamente una operación existente.
- Para nuevas operaciones guardadas dentro de `progreso_tests`, conservar el patrón de leer/modificar/guardar el progreso completo y revisar qué fusión de nube requiere.
- No confundir “guardado local” con “sincronizado en nube”. Los métodos de progreso guardan localmente y la infraestructura sincroniza después; el servicio de flags tiene su propia cola y su propia confirmación.
- Si se añade una columna a los flags, actualizar juntos el serializador, las concesiones/políticas y la migración idempotente de [`flags_preguntas.sql`](../supabase/flags_preguntas.sql), así como sus pruebas.
- Si se modifica el estado de tarjeta, revisar el modelo de `datos/tarjeta.js`, los adaptadores de `infra/fsrs.js`, las reglas de `motor/` y la fusión de notas antes de tocar solo la UI.
- Los servicios `mazo`, `revision` y `progreso` se prueban junto con sus módulos puros del motor; una prueba E2E adicional valida el recorrido completo cuando cambian los eventos de UI o la sincronización.

## Validación

- `node --test tests/flags.test.js tests/mazo.test.js tests/servicio-notas.test.js tests/progreso-fusion.test.js`
- `npm run e2e -- --project=preview --grep "añade una pregunta"` para el flujo de alta y envío de flags; usa la suite E2E de repaso si cambian las colas o la calificación.
- `npm run verificar` para ejecutar la suite completa, build y comprobación estricta de capas.

