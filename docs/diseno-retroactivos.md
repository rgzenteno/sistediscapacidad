# Diseño de funcionalidad: Retroactivos

> Documento de contexto para retomar el desarrollo sin perder las decisiones ya tomadas.
> Sistema: registro y seguimiento de pago de bonos a personas con discapacidad (Laravel + Vue).
> Restricción principal: **no modificar tablas existentes en producción salvo adiciones aditivas** (nuevas columnas nullable/con default, o tablas nuevas). Nunca romper ni migrar de forma destructiva.

---

## 1. Contexto del sistema actual

- Existen los conceptos **gestión** (año, con presupuesto) y **mes** (mes dentro de una gestión, con monto y presupuesto propio).
- Cada mes requiere cargar un PDF que envía La Paz con los beneficiarios que cobran ese mes.
- UMADIS filtra de esa lista a fallecidos y a quienes trabajan en institución pública (esto último se modela como `baja_temporal`, ya que representa "el padre es funcionario público con ítem").
- Cada beneficiario (`persona`) tiene un **estado** vigente en todo momento, gestionado en `historial_estados` como una línea de tiempo (`fecha_inicio` / `fecha_fin`). Estados posibles: `activo`, `baja_temporal`, `baja_definitiva`, `depurado`, `pagos_suspendidos`.
- Regla de negocio clave: **si el beneficiario no aparece en el PDF de un mes**:
  - Si su estado es `activo` → simplemente no se le habilita ese mes (no se crea registro en `habilitado`).
  - Si su estado es `baja_temporal` o `baja_definitiva` → su estado cambia a `depurado`.
- Al cargar el PDF, el sistema crea registros en `habilitado` solo para quienes tienen estado `activo`. Ese registro es el que habilita el pago de ese mes.
- Al registrar el pago, se crea una fila en `pago` y se genera un `numero_boleta` correlativo por mes/gestión, usando la tabla `boleta_consecutivo` (correlativo con lock para evitar duplicados, formato `ABREV-AÑO-000001`).
- Existe funcionalidad de **anular pago**: pone `pago.pago = 0` y `habilitado.habilitado = 0` sin borrar filas. Existe también **reactivar pago** (inverso).
- Existe cascada automática: al cambiar el estado de una persona a una baja, los `habilitado` de meses posteriores (misma gestión) se ponen en `habilitado = 0` automáticamente (marcados con `observaciones_habilitado = 'Deshabilitación automática'`), para no obligar al usuario a deshabilitar mes por mes. Al volver a `activo`, se reactivan solo los que tenían esa marca automática.
- Existe una validación (a corregir, ver sección 6) que impide cambiar el estado de un mes si ya tiene un pago registrado.

### Tablas relevantes existentes (resumen de columnas clave)

- `gestion`: `id_gestion`, `gestion` (año, ej. 2025), `presupuesto_anual`.
- `mes`: `id_mes`, `mes` (tinyint 1-12), `monto`, `presupuesto`, `id_gestion`. Unique: `(mes, id_gestion)`.
- `habilitado`: `id_habilitado`, `habilitado` (bool), `observaciones_habilitado`, `fecha_habilitado`, `id` (usuario), `id_persona`, `id_gestion`, `id_mes`.
- `pago`: `id_pago`, `fecha_pago`, `pago` (bool), `monto`, `comprobante`, `numero_boleta`, `tipo_pago`, `id_habilitado`, `id` (usuario).
- `historial_estados`: `id`, `id_persona`, `estado`, `fecha_inicio`, `fecha_fin` (nullable), `fecha_registro`, `usuario_modificacion`, `observaciones`.
- `persona`: `id_persona` (uuid), datos personales, `fecha_registro`.
- `boleta_consecutivo`: `id_mes`, `id_gestion`, `ultimo_numero`. Unique: `(id_mes, id_gestion)`.

---

## 2. Qué son los "retroactivos" (requerimiento nuevo)

Cada fin de año (ciclo diciembre→noviembre), SIGEP envía **12 listas** (una por cada mes del ciclo cerrado) con beneficiarios que **no cobraron ese mes** por carnet vencido u otro motivo. A esos se les debe pagar como "retroactivo".

Requisitos del negocio:

- El número de boleta debe ser una secuencia **independiente**, empezando en 1 por cada mes, con formato tipo `ENE-RETRO-...` (formato exacto pendiente de confirmar con el usuario, pero la lógica de generación ya está resuelta — ver sección 4).
- Los montos y reportes de retroactivos **no deben mezclarse** con los pagos normales del mes (se filtran por prefijo/marca de retro).
- Un mismo beneficiario podría tener retroactivos de varios meses distintos en la misma gestión.
- Las 12 listas llegan todas juntas a fin de año (no una por mes durante el año).
- Se sube **un archivo por mes** (12 cargas independientes), no un archivo único con los 12 meses. La carga se hace desde el mismo "card" de mes que ya existe en la vista de gestión, habilitando una sección de retro cuando corresponda.
- Formato del archivo de retro (PDF/Excel) aún no confirmado — no bloquea el diseño de datos/lógica.

---

## 3. Decisiones de modelado de datos

### 3.1 Tabla `mes`: dos columnas nuevas + offset

Migración **aditiva** sobre `mes`:

```php
$table->boolean('es_retroactivo')->default(false);
$table->tinyInteger('mes_original')->nullable(); // 1-12, mes real que representa
```

Para no romper el unique `(mes, id_gestion)`, los meses-retro se crean con **offset +100** en la columna `mes`:
- Retro de enero → `mes = 101`, `mes_original = 1`, `es_retroactivo = true`.
- Retro de febrero → `mes = 102`, `mes_original = 2`. Etc. (rango 101-112).

`id_gestion` de estos meses-retro: **la misma gestión que se está cerrando** (no la gestión nueva que empieza en diciembre), porque los retros corresponden a meses de esa gestión.

### 3.2 Tabla nueva `retroactivo_evaluacion`

Registra el resultado de evaluar cada persona de cada lista de retro. Es el mecanismo de **auditoría completa** del proceso (evita crear registros basura en `habilitado` para quienes no correspondan).

```php
Schema::create('retroactivo_evaluacion', function (Blueprint $table) {
    $table->id();
    $table->uuid('id_persona');
    $table->unsignedInteger('id_gestion');
    $table->tinyInteger('mes_original'); // 1-12
    $table->boolean('pagable'); // true = se generó habilitado; false = excluido
    $table->string('motivo', 255)->nullable();
    $table->unsignedInteger('id_habilitado')->nullable(); // FK solo si pagable = true
    $table->boolean('es_correccion_manual')->default(false);
    $table->string('usuario_correccion')->nullable();
    $table->timestamp('fecha_evaluacion')->useCurrent();

    $table->foreign('id_persona')->references('id_persona')->on('persona')->onDelete('cascade');
    $table->foreign('id_gestion')->references('id_gestion')->on('gestion')->onDelete('cascade');
    $table->foreign('id_habilitado')->references('id_habilitado')->on('habilitado')->onDelete('set null');

    $table->index(['id_gestion', 'mes_original']);
    $table->unique(['id_persona', 'id_gestion', 'mes_original']);
});
```

Motivos posibles guardados en `motivo` (texto libre pero con convención):
- `"Excluido de retroactivo: baja_definitiva vigente desde 2025-02-10"` (o `baja_temporal`).
- `"Ya pagado en enero con boleta ENE-2025-000087"` (caso de alguien con pago válido en el mes normal).
- `"Pago original anulado (boleta ENE-2025-000087), reprocesado como retroactivo"` (caso tipo "X", ver sección 5).
- `null` cuando es pagable sin observación especial.

### 3.3 `boleta_consecutivo`

Se crea una fila nueva por cada mes-retro (mismo patrón que hoy se usa para meses normales), con `ultimo_numero = 0`. La generación de boleta ya soporta esto sin cambios de lógica, solo ajustando el formato del prefijo (ver sección 4).

### 3.4 `habilitado`

**No se crean registros basura.** Solo se crea un `habilitado` (con `id_mes` = el mes-retro correspondiente) cuando la evaluación determina que la persona SÍ es pagable. Para los excluidos, todo el detalle queda solo en `retroactivo_evaluacion`, sin tocar `habilitado`.

---

## 4. Algoritmo de evaluación por persona (al cargar una lista de retro de un mes X)

Para cada persona en la lista de retro del mes histórico X (de la gestión que se cierra):

1. **¿Ya existe un `habilitado` para esa persona en el mes normal X de esa gestión, con un `pago` válido (`pago.pago = 1`) asociado?**
   - Si SÍ → se registra en `retroactivo_evaluacion` con `pagable = false`, `motivo = "Ya pagado en mes X con boleta [numero_boleta]"`. No se crea nada en `habilitado`.
   - Si NO (no existe habilitado, o existe pero sin pago válido — incluye el caso de pago anulado) → continuar al paso 2.

2. **Determinar el estado real que tenía la persona en el mes X**, usando `historial_estados`:
   - Buscar el registro `depurado` cuya `fecha_inicio` corresponda al evento de depuración de ese mes.
   - Si existe → tomar el registro **inmediatamente anterior** (mismo `id_persona`, por `fecha_inicio`/`id` descendente) → ese es el estado real (`baja_temporal` o `baja_definitiva`) que causó la depuración.
   - Si NO existe evento `depurado` para ese periodo (la persona sigue apareciendo como `activo` en la línea de tiempo) → se considera que la omisión fue una excepción sobre alguien activo.

3. **Decisión final:**
   - Si el estado real determinado en el paso 2 fue `activo` → crear `habilitado` nuevo con `id_mes` = mes-retro correspondiente (offset +100), generar boleta con la secuencia retro. Registrar en `retroactivo_evaluacion` con `pagable = true`, `motivo = null` (o el motivo de corrección si vino del caso de pago anulado).
   - Si el estado real fue `baja_temporal`/`baja_definitiva` → **no crear `habilitado`**. Registrar en `retroactivo_evaluacion` con `pagable = false`, `motivo = "Excluido de retroactivo: [estado] vigente desde [fecha]"`.

### 4.1 Caso: el mes no tuvo ninguna lista de retro

Como la carga es secuencial (no se puede crear la posición N+1 sin que exista
la N), un mes sin retroactivo real (SIGEP no envió pendientes ese mes) no
tiene archivo que subir y bloquearía toda la secuencia siguiente si no se
contempla.

**Decisión:** en el modal de carga del mes-retro (`RetroactivoMesCard.vue`),
mientras no se cargó ningún archivo, se ofrece un link secundario "Este mes no
tuvo retroactivo — marcar como 'sin retroactivo'". Al confirmarlo, el
frontend manda `sin_retroactivo: true` al mismo endpoint `store`, con
`registros: []` y `presupuesto: 0`.

En el backend (`RetroactivoService::confirmarSinRetroactivo`), este camino:
- Sigue validando que sea la `siguiente_posicion` exacta (respeta la
  secuencia igual que una carga normal).
- Crea la fila `mes`-retro (offset +100) + su `boleta_consecutivo` en 0,
  únicamente para destrabar la posición siguiente, con `mes.sin_retroactivo =
  true` (columna nueva, migración aditiva `2026_07_30_130000_...`).
- No procesa ningún registro: no crea `Persona`, `HistorialEstados`,
  `Habilitado` ni filas en `retroactivo_evaluacion`.
- Queda auditado con un mensaje de log distinto ("confirmó que
  {mes} no tuvo retroactivo"), para diferenciarlo de una carga real y de un
  archivo vacío por error de lectura — este último sigue bloqueado porque
  `preview`/`store` sin el flag siguen exigiendo `registros` con al menos 1
  fila.

`mes.sin_retroactivo` existe porque no basta con inferir este caso a partir
de "0 habilitados y 0 bajas": una carga real también puede terminar así si
todos los CI de la lista ya estaban pagados/habilitados en el mes normal (esos
casos no se persisten en `retroactivo_evaluacion`, ver 3.4). Con la columna,
tanto la franja del card como el modal de detalle (`detalleMesRetro`) pueden
distinguir sin ambigüedad "no había nada que subir" de "se subió una lista
pero no generó movimientos", y mostrar un mensaje en vez de un desglose en
cero que se lee como una carga rota.

### Generación de boleta retro

`generarNumeroBoleta()` ya funciona por `(id_mes, id_gestion)` vía `boleta_consecutivo`. Solo necesita:
- Detectar si `id_mes` es un mes-retro (leer `mes.es_retroactivo` o el offset).
- Si es retro, usar `mes.mes_original` para resolver la abreviación del mes (ENE, FEB, etc.) en vez de `mes.mes`.
- Ajustar el formato del string final para incluir "RETRO" (formato exacto pendiente, es una variable fácil de cambiar después).

El correlativo en sí **ya nace en 0 automáticamente** porque cada mes-retro tiene su propia fila en `boleta_consecutivo`, sin tocar la lógica de lock/incremento existente.

---

## 5. Caso de estudio resuelto: beneficiario "X" (error de filtro de SIGEP)

**Escenario:** en enero, SIGEP marcó por error a X como `baja_definitiva` en su filtro interno (nunca se tocó el estado de X en el sistema, que siguió como `activo`). Por eso SIGEP no giró dinero para X ese mes, pero en el sistema X ya tenía su `habilitado` de enero y terminó cobrándose con el dinero destinado a otro beneficiario ("Y"), generándose su `pago` y `numero_boleta` normales.

**Decisión tomada:**
- **No se toca el `estado` de X en ningún momento.** Su estado siempre fue y sigue siendo `activo` — es correcto y no debe alterarse.
- Se **anula** el pago de enero de X (funcionalidad ya existente: `pago.pago = 0`, `habilitado.habilitado = 0`). El hueco de numeración de boleta se justifica con el reporte existente de pagos anulados.
- A fin de año, X aparece en la lista de retro de SIGEP. Como su pago de enero fue anulado (no hay pago válido) y su estado real en enero fue `activo`, el algoritmo de la sección 4 lo procesa normalmente: se le crea un `habilitado`-retro nuevo y se le paga con la numeración `ENE-RETRO-...`.
- Resultado final: X tiene un solo pago válido en el sistema (el retro); su pago original de enero queda anulado y auditable. No hay estados falsos ni pagos duplicados.

**Beneficiario Y** (a quien le "robaron" el pago de enero sin querer): tiene su `habilitado` de enero normal, sin pago asociado (el hueco real). Se resuelve automáticamente por la **"Puerta 2"** (sección 5.1), sin necesitar que Y aparezca en ninguna lista de SIGEP.

### 5.1 "Puerta 2": pagos pendientes por error interno (no relacionados a la lista de SIGEP)

Además del flujo de la sección 4 (que depende de las listas de SIGEP), el sistema debe ofrecer una vista adicional a fin de año que muestre **todos los `habilitado` pagables de la gestión que nunca tuvieron un `pago` asociado** (`LEFT JOIN pago WHERE pago.id_pago IS NULL`, o sin pago válido). Esto cubre casos como Y, que nunca van a aparecer en la lista de SIGEP (porque para SIGEP, Y si fue incluido en el giro), pero que igual quedaron sin cobrar por error interno de manejo de caja.

Desde esa vista, se paga directamente sobre el `habilitado` **ya existente** de esa persona/mes (no se crea uno nuevo), usando la numeración retro. Esto mantiene los reportes de "pendientes de enero" coherentes apenas se les pague.

### 5.2 Ajuste a la regla de "¿ya tiene habilitado para ese mes, se omite?"

La condición correcta no es "¿existe un habilitado?" sino **"¿existe un habilitado con un pago VÁLIDO (no anulado)?"**. Esto permite que casos como X (pago original anulado) se reprocesen correctamente como retro en vez de omitirse en silencio.

---

## 6. Bug detectado y a corregir: validación de "ya tiene pago" en cambio de estado

En el método `estado()` (cambio de estado de beneficiario), esta verificación:

```php
$tienePago = Pago::whereHas('habilitado', function ($q) use ($request, $mesVerificacion, $anioVerificacion) {
    $q->where('id_persona', $request->id_persona)
        ->whereHas('mes', fn($q) => $q->where('mes', $mesVerificacion))
        ->whereHas('gestion', fn($q) => $q->where('gestion', $anioVerificacion));
})->exists();
```

No filtra por `pago.pago = 1`, por lo que un pago **anulado** sigue contando como "tiene pago" y bloquea el cambio de estado. Corrección: agregar `->where('pago', 1)` (o el scope equivalente) a la subconsulta.

> Nota: esta corrección es correcta y necesaria en general, pero **no se necesita aplicarla para "arreglar" el caso de X**, porque se decidió explícitamente NO tocar el estado de X (ver sección 5). Sí es relevante para otros casos legítimos donde alguien tuvo una baja real no registrada a tiempo y su pago posterior fue anulado.

### 6.1 Cascada de deshabilitación automática — falta verificar pagos válidos

En el mismo flujo, al marcar una baja, el cascade que deshabilita `habilitado` de meses posteriores:

```php
foreach ($habilitados as $hab) {
    if ($esBaja && $hab->habilitado) {
        $hab->habilitado = false;
        ...
    }
}
```

Debe verificar que ese `habilitado` **no tenga ya un pago válido asociado** antes de deshabilitarlo, para no generar una contradicción (habilitado=false pero con un pago=1 real ya registrado):

```php
foreach ($habilitados as $hab) {
    $tienePagoValido = Pago::where('id_habilitado', $hab->id_habilitado)
        ->where('pago', 1)
        ->exists();

    if ($esBaja && $hab->habilitado && !$tienePagoValido) {
        $hab->habilitado = false;
        $hab->observaciones_habilitado = 'Deshabilitación automática';
        $hab->save();
    }
}
```

### 6.2 Caso de corrección histórica (baja real no registrada a tiempo) — pendiente, no bloquea retro

Si en el futuro se necesita registrar una baja real con `fecha_inicio` retroactiva sobre un mes que ya tiene meses posteriores pagados y activos, el flujo estándar de `estado()` no es adecuado (cierra la línea de tiempo hacia adelante y rompe meses ya pagados correctamente). Se definió que esto requeriría una acción de corrección separada (fuera del alcance inmediato de la funcionalidad de retroactivos), que:
- Inserte un intervalo cerrado (`fecha_inicio` y `fecha_fin` ambas en el pasado) sin disparar cascada sobre meses con pago válido.
- Quede marcado como corrección histórica auditable.

**Esto se deja pendiente para después de tener retroactivos funcionando** — no es parte del alcance actual.

---

## 7. UI de pago de retroactivos

- No se necesita una pantalla de pago nueva: se reutiliza el flujo/acción de pago existente (`store()`), que ya genera la boleta según el `id_mes` del `habilitado` — si ese `id_mes` es un mes-retro, automáticamente sale con el formato retro (una vez ajustada `generarNumeroBoleta`, ver sección 4).
- Se necesita sí una **vista de listado** de los `habilitado` cuyo `id_mes` sea un mes-retro (mismo patrón que la vista actual de habilitados-por-mes, pero filtrando por el mes-retro), apuntando al mismo botón de pago existente.
- **Reactivar un pago normal**: debe bloquearse si existe un pago-retro válido asociado a esa persona/gestión/`mes_original` (evita que X, por ejemplo, termine con dos pagos válidos simultáneos — el normal reactivado y el retro). Validar cruzando por `retroactivo_evaluacion.id_habilitado`.
- **Anular/reactivar un pago-retro**: se comporta igual que cualquier pago normal, sin reglas especiales adicionales.

---

## 8. Escenarios pendientes (deliberadamente pospuestos)

Se decidió **no diseñar todavía** (retomar una vez el flujo base de retroactivos esté funcionando):

- **"Puerta 3"**: alguien que ni siquiera aparece en la lista de SIGEP pero un beneficiario reclama que le corresponde cobrar. Se aclaró que, en ese caso, el pago saldría del bolsillo del encargado de UMADIS (SIGEP solo gira lo que figura en su lista), por lo que probablemente no requiera modelado en el sistema — pendiente de confirmar si se necesita algún registro igual.
- Casos de "retroactivo con baja que igual debía cobrar por error" (puerta trasera / corrección manual de una evaluación ya hecha en `retroactivo_evaluacion`). Ya se dejó preparado el terreno con las columnas `es_correccion_manual` y `usuario_correccion`, pero la UI/lógica de corrección manual se implementará después.
- Formato exacto del string de `numero_boleta` para retros (ej. `ENE-RETRO-2025-000001` vs otras variantes) — pendiente de que el usuario confirme con el área correspondiente.
- Formato del archivo (PDF/Excel) que envía SIGEP para las listas de retro — pendiente de revisión antes de construir el parser.

---

## 9. Resumen ejecutivo de lo que falta construir

1. Migración: columnas `es_retroactivo`, `mes_original` en `mes`.
2. Migración: tabla nueva `retroactivo_evaluacion`.
3. Lógica de creación de "mes retroactivo" (12 filas potenciales por gestión, con offset +100, más su fila correspondiente en `boleta_consecutivo`) — disparada desde un botón nuevo en la vista de gestión cuando el último mes creado sea noviembre.
4. Parser de carga de lista de retro por mes (PDF/Excel, formato pendiente) + servicio que ejecute el algoritmo de la sección 4 por cada persona de la lista.
5. Ajuste de `generarNumeroBoleta()` para reconocer meses-retro y usar `mes_original` + prefijo distinto.
6. Vista de listado de habilitados-retro por mes (reutilizando componente/acción de pago existente).
7. Validación nueva en "reactivar pago normal" (bloquear si existe pago-retro asociado).
8. Corrección del bug de `$tienePago` (sección 6) y de la cascada de deshabilitación automática (sección 6.1).
9. Vista de "pendientes sin pago" (Puerta 2) para casos tipo Y.
