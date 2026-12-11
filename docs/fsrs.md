# Implementación de FSRS

Esta guía describe cómo dgt-eando utiliza FSRS para programar las tarjetas del modo repaso, cómo se adapta el algoritmo a la fecha del examen y qué transformaciones se aplican antes de guardar o mostrar un intervalo.

El diseño sigue las capas descritas en [`ARQUITECTURA.md`](../ARQUITECTURA.md): el dominio se calcula en `js/motor/`, el paquete externo se adapta en `js/infra/`, y los casos de uso los coordina `js/servicios/`.

## Módulos involucrados

| Módulo | Responsabilidad |
| --- | --- |
| [`js/datos/tarjeta.js`](../js/datos/tarjeta.js) | Normaliza las tarjetas guardadas, conserva campos FSRS y deduce el estado para datos de versiones anteriores. |
| [`js/datos/config-anki.js`](../js/datos/config-anki.js) | Normaliza la configuración Anki. La retención deseada base es `0.9` (90 %) y se valida en el rango `(0, 1]`. |
| [`js/motor/srs.js`](../js/motor/srs.js) | Calcula las transiciones de tarjetas, ajusta la retención según el examen, aplica el límite de fecha y distribuye algunos intervalos entre días fáciles. Las reglas son deterministas con fechas y azar inyectados. |
| [`js/infra/fsrs.js`](../js/infra/fsrs.js) | Adapta las tarjetas del dominio al formato de `ts-fsrs`, ejecuta el scheduler y convierte su resultado al modelo guardado por la aplicación. |
| [`js/servicios/revision.js`](../js/servicios/revision.js) | Coordina configuración, fecha del examen, mazo, previsualización, calificación y persistencia. |
| [`js/ui/test/repaso-vistas.js`](../js/ui/test/repaso-vistas.js) | Muestra los intervalos calculados para los botones Hard, Medium, Easy y Again. No implementa reglas de planificación. |

## Algoritmo y configuración del scheduler

La dependencia instalada es `ts-fsrs` 6.0.1. El adaptador selecciona explícitamente el modelo **FSRS-5** (`FSRS5Model`) y sus pesos predeterminados (`FSRS5_DEFAULT_WEIGHTS`); no selecciona el modelo FSRS-6 que también distribuye esa versión de la biblioteca.

El scheduler se compone, en este orden, de los middleware de:

1. retención deseada;
2. pasos de aprendizaje;
3. días programados;
4. fuzzing de la biblioteca;
5. intervalo máximo;
6. monotonía de intervalos;
7. estadísticas.

La configuración del scheduler fija:

| Parámetro | Valor | Efecto |
| --- | --- | --- |
| `enableShortTerm` | `true` | Habilita los pasos de aprendizaje de corto plazo. |
| `learningSteps` | `["1m", "10m"]` | Pasos configurados para tarjetas en aprendizaje. |
| `relearningSteps` | `["10m"]` | Paso configurado tras un olvido. |
| `graduatingInterval` | `1` | Umbral de graduación en días. |
| `enableFuzz` | `false` | Desactiva el fuzz aleatorio propio de `ts-fsrs`; la aplicación tiene una redistribución diaria determinista para Reviews. |
| `maximumInterval` | `36500` | Límite general de la biblioteca, anterior al límite específico de examen. |
| `fractionalDays` | `false` | Los intervalos se expresan en días enteros. |

Antes de cada llamada de revisión, `calcularSiguienteEstadoFsrs` configura la retención efectiva en los cuatro grados de FSRS. Si el contexto no proporciona una retención, se utiliza `0.9`.

Los vencimientos de pasos de aprendizaje y reaprendizaje se conservan como instantes ISO completos, no como fechas truncadas. Así se respetan los pasos de `1m` y `10m` tanto al construir la cola diaria como al filtrar un tema. Los vencimientos antiguos `AAAA-MM-DD` siguen interpretándose como disponibles durante ese día.

## Calificaciones y estados

Los botones del repaso se traducen a los grados de `ts-fsrs` así:

| Botón | Grado FSRS |
| --- | --- |
| Again | `Rating.Again` |
| Hard | `Rating.Hard` |
| Medium | `Rating.Good` |
| Easy | `Rating.Easy` |

El estado FSRS (`New`, `Learning`, `Review` o `Relearning`) y el estado de planificación `scheduleStatus` son campos distintos. `ts-fsrs` acepta para `scheduleStatus` los valores `new`, `learning` y `review`; por eso el adaptador representa `Relearning` como `learning` en ese campo, pero conserva `Relearning` como estado FSRS. Esta distinción evita enviar al scheduler un valor de estado de planificación que su esquema no admite.

Los campos de estabilidad, dificultad, lapses, repeticiones, pasos de aprendizaje, fechas y estado se convierten en [`tarjetaScheduler`](../js/infra/fsrs.js). Las tarjetas antiguas sin todos los campos se completan mediante [`tarjetaDesdeJSON`](../js/datos/tarjeta.js), que usa su historial y madurez para inferir valores compatibles.

## Retención dinámica según la fecha del examen

La retención deseada no modifica directamente el intervalo final. Se pasa a FSRS antes de calcularlo para que el propio algoritmo genere intervalos más cortos al exigir una probabilidad de recuerdo mayor.

Se define:

- `R₀`: retención base normalizada de la configuración (por defecto `0.9`);
- `D`: días naturales restantes hasta el examen, con mínimo de uno;
- `Rmax = max(R₀, 0.99)`: objetivo de retención del periodo preexamen;
- `p = clamp((30 - D) / 29, 0, 1)`: progreso de la rampa;
- `R = R₀ + (Rmax - R₀) × p`: retención efectiva usada por FSRS.

Por tanto:

| Días hasta el examen (`D`) | Retención efectiva si `R₀ = 0.9` |
| ---: | ---: |
| 45 | 90 % |
| 30 | 90 % |
| 15 | Aproximadamente 94,66 % |
| 6 | Aproximadamente 97,45 % |
| 1 (día anterior) | 99 % |

La rampa es lineal en **retención**, no en días de intervalo. FSRS calcula los intervalos de forma no lineal a partir del estado de memoria, el grado elegido y esa retención efectiva. Si la retención base configurada ya supera el 99 %, se conserva ese valor como objetivo; no se reduce.

La función pura [`calcularRetencionHastaExamen`](../js/motor/srs.js) implementa esta regla. Tanto [`previsualizarIntervalosTarjeta`](../js/servicios/revision.js) como la calificación usan la misma función y el mismo número de días restantes, para que los intervalos mostrados coincidan con los intervalos calculados al guardar.

## Límite de programación antes del examen

Después de recibir el resultado de FSRS, el motor aplica un límite de fecha adicional:

```text
maximoPreExamen = max(0, floor(diasRestantes) - 1)
intervaloFinal = min(maximoPreExamen, max(0, intervaloFSRS))
```

Así, ningún intervalo nuevo queda programado para el día del examen o después. Por ejemplo, si faltan seis días, el máximo es cinco días (el día anterior); si el examen es mañana, el máximo es cero y la tarjeta queda para hoy. El límite se aplica a todos los grados, incluso si FSRS originalmente propuso un intervalo más largo.

La fecha del examen se lee desde `_meta.fechaExamen`; si no hay una fecha válida guardada, el servicio usa `2026-12-10` como valor predeterminado. `calcularDiasHastaExamen` obtiene la diferencia entre la fecha local actual y la fecha configurada, con un mínimo de un día.

El límite se aplica cuando se calcula una nueva calificación. Cambiar la fecha del examen no reescribe automáticamente las fechas de revisión ya almacenadas en el progreso.

## Disponibilidad en prácticas por tema

La práctica por tema incluye todas las tarjetas nuevas de esa categoría y las tarjetas ya vistas cuyo vencimiento haya llegado. Una tarjeta revisada con vencimiento futuro permanece fuera de la cola aunque tenga fallos anteriores; los fallos solo ordenan las tarjetas elegibles. Los pasos con vencimiento horario se habilitan al alcanzar su instante exacto.

En una práctica por tema, calificar `Again` guarda el nuevo vencimiento FSRS, pero no vuelve a insertar inmediatamente esa tarjeta en la sesión. Podrá aparecer de nuevo en una sesión posterior cuando venza. La cola diaria también compara los instantes horarios; las tarjetas guardadas con la fecha antigua mantienen su semántica diaria.

## Distribución de Reviews entre días fáciles

Después del cálculo FSRS y del límite preexamen, el motor puede redistribuir un intervalo si se cumplen todas estas condiciones:

- el estado resultante es `Review`;
- el intervalo es de al menos tres días;
- existe el contexto de planificación con la configuración de días fáciles.

La redistribución usa el rango de fuzz definido por `limitesFuzzReview`, no el fuzz aleatorio interno de FSRS. El rango se vuelve a limitar al máximo preexamen. Cada fecha candidata recibe un peso:

| Estado del día | Peso |
| --- | ---: |
| `normal` | 1 |
| `suave` | 0.5 |
| `minimo` | 0 |

El peso también se divide por la carga de Reviews ya programadas para esa fecha más uno; por tanto, se favorecen días permitidos con menos tarjetas. Si todos los candidatos tienen estado `minimo`, se escoge entre las fechas con menor carga, en vez de dejar la tarjeta sin próxima revisión.

La selección es reproducible. El azar se siembra con la clave de tarjeta, el número de revisiones, la fecha actual y el grado. De ese modo la previsualización y el guardado obtienen el mismo intervalo, y las cuatro opciones pueden mostrar propuestas independientes.

Los estados de días fáciles no modifican las transiciones de memoria de FSRS (estabilidad y dificultad); solo influyen en la fecha elegida para determinadas tarjetas `Review`.

## Flujo de una revisión

1. El servicio carga el progreso, la configuración Anki y los días hasta el examen.
2. Para cada grado, crea un contexto con azar reproducible y retención dinámica.
3. El motor normaliza la tarjeta y prepara `due`, `last_review`, días transcurridos y campos de memoria para el adaptador.
4. El adaptador convierte el grado, prepara la tarjeta de `ts-fsrs`, actualiza la retención deseada y ejecuta `scheduler.review`.
5. El motor conserva los valores de memoria que devuelve FSRS, limita el intervalo al día anterior al examen y, cuando corresponde, redistribuye una Review por días fáciles.
6. La previsualización presenta el intervalo y su fecha; la calificación guarda el estado actualizado en el progreso local.

El servicio calcula la previsualización y la calificación a partir del mismo estado, día, configuración, retención y semilla. Una revisión nueva puede cambiar el siguiente cálculo porque FSRS recibe entonces el estado de memoria actualizado.

## Pruebas relacionadas

- `tests/srs.test.js`: transiciones FSRS, estados, retención preexamen, límite de fecha y distribución por días fáciles.
- `tests/progreso-puro.test.js`: cálculo puro de progreso y calificaciones.
- `e2e/05-modo-repaso-srs.spec.js`: integración del modo repaso, persistencia, botones y regresión del estado `Relearning`.

