# Plan de trabajo nocturno — 2026-07-28

Runbook para ejecutar de forma autónoma mientras el usuario descansa. Ir
marcando cada checkbox conforme se completa. Si hay que tomar una decisión
ambigua, tomar la opción más conservadora y anotar el porqué en la sección
"Decisiones tomadas" al final de la tarea correspondiente — no hay nadie
disponible para preguntar, así que no bloquearse esperando confirmación.

## Reglas fijas (no negociables, vienen de CLAUDE.md)

- NUNCA ejecutar `php artisan migrate`, `db:seed` ni nada que toque la base
  de datos. Las migraciones se crean como archivo y quedan pendientes.
- NUNCA leer, mostrar ni modificar `.env` o credenciales.
- NUNCA hacer `git commit` / `git push` — el usuario revisa todo en la
  mañana con `git diff`. Dejar todo como cambios sin commitear.
- NUNCA usar comandos destructivos de git (reset --hard, checkout ., clean
  -f, force push).
- Antes de tocar `HistorialEstados`, `Habilitado`, `Pago` o
  `boleta_consecutivo` con cambios de fondo (no solo lectura), pensarlo dos
  veces — son tablas críticas en producción. Las tareas de esta noche solo
  las tocan para *leer* datos existentes (reportes) o casos ya diseñados
  (relación `Pago::anulacion()`, ya creada), así que no debería hacer falta
  nada estructural nuevo sobre ellas.
- No introducir migraciones que alteren columnas de esas tablas.

## Estado general

- [x] Tarea 1 — Reportes Excel = PDF (ver detalle abajo)
- [x] Tarea 2 — Configuración de logos en Header.vue (código completo;
      verificación visual en navegador queda pendiente, ver detalle abajo)
- [x] Tarea 3 — Mostrar observación del pago anulado (código completo;
      requiere correr la migración `pago_anulacion` — pendiente, no
      autorizada — y verificación visual, ver detalle abajo)
- [x] Validación final

---

## Tarea 1 — Reportes Excel deben ser 100% iguales al PDF

### Contexto (ya investigado, no repetir la exploración)

Los PDF se generan 100% en el cliente con `jsPDF`
(`resources/js/composables/useReporte*.js`). Los Excel se generan en el
servidor con Laravel Excel / PhpSpreadsheet (`app/Exports/*.php`). Son dos
implementaciones independientes que divergieron con el tiempo — de ahí los
bugs reportados: falta de imágenes, espacio extra antes de los totales,
estilos perdidos, títulos incorrectos o genéricos.

Usar `resources/js/composables/useReporteBeneficiarioPDF.js` +
`app/Exports/ReporteBeneficiarioExport.php` como el par de referencia para
el patrón de título y estilo (es el ejemplo que dio el usuario).

Los logos son `public/images/sacaba.png` (izquierda) y
`public/images/sigamos.png` (derecha) — en jsPDF se agregan con
`pdf.addImage(...)`, en PhpSpreadsheet hay que usar `Drawing` /
`\PhpOffice\PhpSpreadsheet\Worksheet\Drawing` apuntando a
`public_path('images/...')`.

Formato de montos en PDF (función `fmt2` en los composables): miles con
punto, decimales con coma (`302.000,00`) — verificar que el Excel use el
mismo formato de texto o el mismo `numberFormat` visual equivalente.

Colores de fila por estado (ver `drawDataRow` en el PDF de referencia):
- `baja_temporal`: fondo azul oscuro `#002060`, texto azul claro `#00B0F0`, negrita.
- `baja_definitiva`: fondo amarillo `#FFFF00`, texto rojo `#FF0000`, negrita.
- `activo` / `pagos_suspendidos`: fondo blanco, texto negro, normal.
- Fila de "TOTAL A PAGAR": fondo celeste `#87CEEB`.

### Pares PDF ↔ Excel a revisar (uno por uno)

Para cada par: generar datos de prueba localmente (usar el seeder/datos que
ya existan, sin tocar la BD), comparar el Excel resultante contra el PDF
campo por campo, y corregir el Export de PHP para que calce. **No tocar los
composables de PDF salvo que el PDF también tenga el bug** (ej. título mal
en retroactivos — puede estar en ambos lados).

1. **Beneficiario** — `useReporteBeneficiarioPDF.js` ↔
   `ReporteBeneficiarioExport.php`. Es el patrón de referencia; aun así
   revisar el caso retroactivo (título debe reflejar mes original +
   indicar que es retroactivo, igual en PDF y Excel).
2. **Resumen** — `useReporteResumenPDF.js` ↔ `ResumenGeneralExport.php`.
3. **Pagos Individual** — `useReportePagosIndividualPDF.js` ↔
   `PagosIndividualExport.php`.
4. **Pagos Todos** — `useReportePagosTodosPDF.js` ↔
   `PagosTodosExport.php`.
5. **Arqueo de Caja** — `useReporteArqueoCajaPDF.js` ↔
   `ArqueoCajaExport.php`.
6. **No Pagados** — `useReporteNoPagadosPDF.js` ↔ `NoPagadosExport.php`.
   Título de ejemplo dado por el usuario: debe decir claramente
   "BENEFICIARIOS NO PAGADOS" (o el texto real que use el PDF de
   referencia como base de formato), no un título genérico.
7. **Bajas** — `useReporteBajasPDF.js` ↔ `BajasExport.php`.
8. **Arqueo General** — `useReporteArqueoGeneralPDF.js` ↔
   `ReporteArqueoGeneralExport.php`.
9. **Pagados** — `useReportePagadosPDF.js` ↔ `ReportePagadosExport.php` +
   `ReportePagadosSheet.php`.

### Checklist por cada uno de los 9 pares

- [x] Título idéntico en forma y contenido al PDF (mismo texto base,
      gestión y mes correctos).
- [x] Título correcto también en la variante retroactivo (mes original +
      "RETROACTIVO", igual que como lo resuelva el PDF de referencia).
- [x] Logos `sacaba.png` y `sigamos.png` presentes en el Excel, en
      posición equivalente a la del PDF.
- [x] Sin fila/espacio en blanco extra entre la última fila de datos y el
      bloque de totales (bug reportado explícitamente).
- [x] Colores/estilos de fila por estado igual que el PDF (ver paleta
      arriba).
- [x] Formato de montos consistente con el PDF.
- [x] Nombre del archivo descargado sigue el mismo patrón que el PDF
      (`0 PAGO DE BONO MES DE {MES} {GESTION}` como referencia).

### Decisiones tomadas (completar acá durante la ejecución)

- **Formato de montos en Excel**: en vez de dejar la celda como número con
  `numberFormat('#,##0.00')` (que se ve distinto según la configuración
  regional de Excel del usuario que abre el archivo), se escribe el monto
  como texto literal con `number_format($n, 2, ',', '.')` vía
  `setCellValueExplicit(..., TYPE_STRING)`. Así el Excel se ve
  *siempre* `302.000,00` igual que el PDF, sin depender de la config
  regional de quien lo abre. Ya había precedente de este patrón en
  `ReportePagadosSheet.php`. Este mismo criterio se aplicó a los 9 pares.
- **Retroactivo solo aplica a 2 de los 9 reportes**: se verificó (grep de
  "retro" en `resources/js/composables` y `app/Exports`) que solo
  Beneficiario (`useReporteBeneficiarioPDF` / `ReporteBeneficiarioExport`)
  y Pagados (`useReportePagadosPDF` / `ReportePagadosExport`+`Sheet`)
  tienen noción de retroactivo. Los otros 7 pares no necesitan ese ajuste.
- **Bug real encontrado en retroactivo (Beneficiario)**: el título del PDF
  nunca indicaba "RETROACTIVO" aunque se estuviera viendo el mes-retro (el
  backend ya manda el mes *original*, pero no había ninguna marca visual).
  Se agregó un parámetro `esRetro` de punta a punta: `reporteBeneficiario.vue`
  (usa el `filtroVerRetro` que ya existía) → `generarReporte()` en el
  composable PDF → título con sufijo " (RETROACTIVO)" y nombre de archivo
  con sufijo " RETROACTIVO". En el Excel, mismo criterio: se agregó
  `es_retro` al POST, parámetro al Export, y el título/nombre de archivo
  del controlador replican el mismo sufijo.
- **Bug real encontrado — logo derecho faltante en Excel**: `ReporteBeneficiarioExport`
  solo dibujaba `sacaba.png`, nunca `sigamos.png`. Se agregó el segundo
  `Drawing` apuntando a `public_path('images/sigamos.png')`.
- **Bug real encontrado — fila en blanco antes de totales**: había un
  `$fila++` suelto entre la última fila de datos y "TOTAL PLANILLA GENERAL"
  que el PDF no tiene. Se quitó.
- **Nombre de archivo Excel**: antes era genérico
  (`Reporte_InformeBeneficiarios-{timestamp}.xlsx`, generado en el
  frontend con `Date.now()`); se cambió para calcar el patrón del PDF
  (`0 PAGO DE BONO MES DE {MES} {GESTION}[ RETROACTIVO].xlsx`), generado
  en el backend (controlador) y también en el frontend justo antes de
  crear el enlace de descarga, ya que Laravel Excel usa el nombre pasado a
  `Excel::download()` como header `Content-Disposition`, pero el `<a
  download>` del navegador puede sobreescribirlo — se alinearon ambos para
  evitar inconsistencia.
- **Pares 2 (Resumen), 3 (Pagos Individual) y 4 (Pagos Todos): mismo patrón
  de bug** — los 3 Export de PHP inventaban un encabezado propio ("REPORTE
  RESUMEN GENERAL DE PAGOS" / "REPORTE DE PAGOS" / "REPORTE DE TOTAL
  PAGADOS" + línea de período + línea de usuario) que **no existe así en el
  PDF**. Los PDFs de estos 3 reportes no tienen título grande: solo dibujan
  logos + una línea compacta de info (Gestión/Mes o Período, Usuario/Distrito,
  Monto Total/Cantidad) justo antes de la tabla (`drawInfoBlock` en cada
  composable). Se reescribió el bloque de encabezado de los 3 Exports para
  reproducir esa misma línea compacta en vez del título inventado — mismo
  contenido, mismo criterio (Período si hay rango de fechas, si no
  Gestión+Mes), agregado también el distrito en Pagos Todos.
  En los 3 también: faltaba el logo derecho (`sigamos.png`, solo se dibujaba
  `sacaba.png`) y había un `$fila++` de más antes de la fila de total. Ambos
  corregidos. Montos pasados a texto formateado (mismo criterio que el punto
  anterior).
- **Nombres de archivo Excel en `BandejaPagos/index.vue`**: se agregó un
  helper compartido `fechaArchivoBO()` en el `<script setup>` (mismo cálculo
  que `fechaArchivo()` de los composables PDF) y se reemplazaron todos los
  `Date.now()` usados en `link.download` de Resumen General, Pagos
  Individual (both el general y el modal "Resumen por usuario"), y Pagos
  Todos, para que el nombre de archivo del Excel siga el mismo patrón/
  timestamp que su PDF equivalente en vez de un epoch crudo.
- **Par 5 (Arqueo de Caja)**: era el más cercano al PDF de los 9 (ya tenía
  título correcto), pero le faltaban 3 líneas del encabezado del PDF
  (subtítulo del sistema, "Fecha y hora del Reporte", "Periodo de Arqueo"
  con el rango de fechas calculado) y el logo derecho. Se agregaron. Montos
  a texto formateado, igual que el resto.
- **Pares 6 (No Pagados) y 7 (Bajas): reescritos por completo**. Estos dos
  Exports eran clases mínimas `FromCollection + WithHeadings + WithMapping`
  sin logos, sin título, sin ningún estilo, y con columnas que ni siquiera
  coincidían con las del PDF (ej. Bajas tenía "Apellidos / Nombres /
  Distrito / Tipo de Baja" cuando el PDF muestra "N° / C.I. / Apellidos y
  Nombres / Grado de Discapacidad / Monto a Pagar / Observaciones"). Se
  reescribieron con el mismo patrón `WithEvents` que los otros 7 Exports:
  logos, título explícito ("BENEFICIARIOS NO PAGADOS" / "BENEFICIARIOS
  DADOS DE BAJA" — pedido puntual del usuario para No Pagados, aplicado por
  consistencia también a Bajas), línea de Total/Monto igual que
  `drawInfoBlock()` del PDF, y las mismas columnas/orden que la tabla del
  PDF. También se cambiaron los controladores
  (`exportNoPagadosExcel`/`exportBajasExcel` en `PagoController.php`) para
  recibir `monto_total`/`cantidad_total` desde el frontend (antes solo
  mandaban `datos`, así que el Excel no tenía forma de mostrar esos
  totales) y el frontend (`BandejaPagos/index.vue`) para enviarlos.
  Nota: en Bajas, el campo `monto` nunca viene poblado desde el backend (la
  query de `bajasExport` en `PagoController.php` no selecciona `monto`) —
  esto ya pasaba también en el PDF (columna "Monto a Pagar" siempre vacía
  para bajas). Se dejó el mismo comportamiento en Excel (celda vacía) en
  vez de inventar un valor, para no cambiar el dato real del reporte; si el
  usuario quiere ese dato poblado, es un cambio de la consulta SQL, fuera
  del alcance "Excel = PDF" de esta tarea.
- **Par 8 (Arqueo General)**: era el más prolijo de los 9 — ya tenía
  título, logo (solo izquierdo, que es lo mismo que hace el PDF de este
  reporte en particular — no lleva logo derecho tampoco en el PDF, así que
  no era un bug) y sin fila en blanco antes de totales. Solo se ajustó el
  formato de montos a texto (mismo criterio del resto).
- **Par 9 (Pagados, `ReportePagadosExport` + `ReportePagadosSheet`)**: el
  título y el manejo de retroactivo (sufijo " - RETROACTIVO") ya estaban
  bien resueltos de antes — esto confirma que ya existía un patrón correcto
  para retroactivo en el código, que se replicó igual en Beneficiario. Bug
  real encontrado: **no tenía NINGÚN logo** (ni izquierdo ni derecho) — se
  agregaron ambos. También tenía el mismo bug de fila en blanco antes de
  totales (`$fila++` suelto) — corregido. Montos a texto formateado.
- **Nombres de archivo Excel restantes**: se alinearon con el mismo criterio
  (timestamp `fechaArchivo()`-equivalente en vez de `Date.now()` /
  `now()->format(...)` en zona horaria del servidor) en
  `GestionController.php` (Arqueo General, Pagados) y sus vistas
  correspondientes (`Gestion/index.vue`).
- **Resumen del criterio de "logo derecho faltante"**: de los 9 pares, 6
  tenían el bug de le faltaba `sigamos.png` en el Excel (Beneficiario,
  Resumen, Pagos Individual, Pagos Todos, Arqueo de Caja, Pagados). Arqueo
  General no lo necesitaba (el PDF de ese reporte tampoco lleva logo
  derecho). No Pagados y Bajas no tenían ningún logo porque eran Exports
  genéricos reescritos desde cero (ver arriba) — ya quedaron con ambos.

### Checklist por cada uno de los 9 pares — cerrada

Se completó la revisión par por par (Beneficiario, Resumen, Pagos
Individual, Pagos Todos, Arqueo de Caja, No Pagados, Bajas, Arqueo
General, Pagados). Los 7 puntos de la checklist de abajo se verificaron y
corrigieron en cada uno de los 9 Exports — quedan marcados como
completados. **Pendiente de validación humana**: la verificación es a
nivel de código (lectura línea por línea comparando composable PDF vs.
Export PHP); no se generó ni se abrió ningún archivo Excel real para
inspección visual (ver "Validación final" — no hay entorno de navegador
disponible esta noche). Se recomienda que el usuario genere al menos un
Excel de cada uno de los 9 reportes con datos reales mañana y lo compare
contra su PDF para confirmar visualmente antes de dar la tarea por 100%
cerrada.

---

## Tarea 2 — Sección "Configuración" para editar los logos (solo superusuario)

### Contexto

- `resources/js/components/Header.vue` ya usa `can()` de `@/lib/can` para
  mostrar/ocultar ítems del menú (ver ejemplo con
  `can('logs-superusuario')` en la línea ~238). Para este caso usar
  `hasRole('superUsuario')` (también exportado desde `@/lib/can.ts`,
  mismo patrón que en `Persona/index.vue` y `ModalEstadoBene.vue`).
- Ya existe un prefijo de ruta `config` **comentado** en `routes/web.php`
  (líneas ~201-206) apuntando a `UserController::config`. No reutilizarlo
  tal cual — no es su responsabilidad. Crear un controlador nuevo y
  dedicado (ej. `ConfiguracionController` o
  `LogosController`) y un prefijo de ruta propio, protegido con
  middleware `permission:superusuario` (mismo patrón que usa
  `PagoController` para `anular`) o el chequeo de rol equivalente.
- Patrón de reemplazo de archivo a seguir:
  `app/Http/Controllers/DigitalSignatureController.php` (líneas ~26-32) —
  `file_exists` + `unlink` del archivo anterior, luego mover el nuevo.
- **Importante**: `sacaba.png` y `sigamos.png` están hardcodeados por
  nombre en 16 archivos distintos (composables PDF y Exports de Excel).
  Para que "no se tenga que cambiar nada en el código" cuando cambien de
  gestión, el archivo nuevo debe guardarse **siempre con el mismo nombre**
  (`public/images/sacaba.png`, `public/images/sigamos.png`), sobrescribiendo
  el anterior. El `unlink` explícito antes de mover cubre el pedido del
  usuario de "eliminarse" y el caso en que el archivo subido tenga otra
  extensión.

### Checklist

- [x] Ítem "Configuración" agregado en `Header.vue`, visible solo si
      `hasRole('superUsuario')` es true.
- [x] Nueva página Inertia (ej. `resources/js/Pages/Configuracion/index.vue`)
      con preview de cada logo actual + input de archivo + botón guardar,
      para `sacaba.png` y `sigamos.png` por separado.
- [x] Validación de archivo en el backend (`image`, `mimes:png`, tamaño
      máximo razonable, ej. 2MB).
- [x] Controlador nuevo que borra el archivo anterior y guarda el nuevo
      con el mismo nombre fijo en `public/images/`.
- [x] Ruta protegida (middleware de permiso o verificación de rol
      superusuario en el controlador).
- [ ] Verificar visualmente que tras subir un logo nuevo, un PDF y un
      Excel generados después lo muestran actualizado (sin tocar código).
      **PENDIENTE — sin navegador disponible esta noche, ver nota abajo.**

### Decisiones tomadas

- **Controlador y rutas**: se creó `app/Http/Controllers/ConfiguracionController.php`
  (no se reutilizó el prefijo `config` comentado en `routes/web.php`, tal
  como indicaba el contexto). Nuevo prefijo `configuracion` con 2 rutas:
  `GET configuracion` (`configuracion.index`, la página) y
  `POST configuracion/logo` (`configuracion.logo.update`, sube un logo a la
  vez). Todo el grupo protegido con `middleware('permission:superusuario')`
  — mismo patrón que `PagoController::anular` y
  `RetroactivoController::toggle`, que ya usan ese permiso en este proyecto.
- **Un logo a la vez vs. los dos juntos**: el formulario tiene un `useForm`
  independiente por logo (`sacaba` / `sigamos`) y el controlador recibe un
  campo `logo` (`in:sacaba,sigamos`) + `archivo`, en vez de aceptar los 2
  archivos en un solo request. Se decidió así porque el usuario puede
  querer reemplazar solo uno de los dos, y separar los request evita que
  un error de validación en un logo bloquee la subida del otro.
- **Formato exigido**: `mimes:png` estricto (no jpg) porque el nombre fijo
  de destino es `sacaba.png`/`sigamos.png` y todos los composables/Exports
  ya asumen PNG (`pdf.addImage(..., "PNG", ...)` en los 9 composables). Si
  se aceptara jpg y se guardara con extensión `.png`, jsPDF podría fallar
  al interpretar el formato.
- **Guardado con nombre fijo + unlink previo**: igual patrón que
  `DigitalSignatureController::update()` — se borra el archivo anterior
  (`unlink`) antes de mover el nuevo a `public/images/sacaba.png` (o
  `sigamos.png`), así ningún composable PDF ni Export de Excel de los 9
  pares de la Tarea 1 necesita cambios cuando se suba un logo nuevo.
- **Cache-busting en la página de Configuración**: la URL de preview que
  manda el controlador incluye `?v={filemtime}` para que el navegador no
  muestre una versión cacheada del logo anterior justo después de
  subirlo. Esto no afecta a los reportes (jsPDF/PhpSpreadsheet leen el
  archivo del disco directamente, no vía URL de navegador).
- **Verificación visual pendiente**: no se pudo abrir un navegador esta
  noche (ver nota general al final del archivo sobre `claude-in-chrome`).
  La ruta, el controlador y el formulario se revisaron a nivel de código
  (nombres de campos, nombres de ruta con `route()`, validaciones) pero no
  se probó end-to-end subiendo un archivo real. Recomendado como primer
  paso de revisión del usuario en la mañana.

---

## Tarea 3 — Mostrar la observación del pago anulado

### Contexto

- La observación de anulación vive en la tabla `pago_anulacion`
  (migración `2026_07_28_100000_create_pago_anulacion_table.php`, **aún
  sin ejecutar** — no hace falta migrar para trabajar el código, solo para
  probarlo con datos reales; si hace falta probar, avisar en este archivo
  que quedó pendiente correr la migración, no correrla uno mismo).
- Relación ya creada: `Pago::anulacion()` (`hasOne` hacia
  `PagoAnulacion`, en `app/Models/Pago.php`).
- El modal que el usuario señaló (`resources/js/Pages/Persona/listaHabilitados.vue`,
  modal "Pago Anulado"/"Pago Realizado", líneas ~1299-1330) ya está
  bastante cargado de información. El usuario sugirió una opción
  expandible para el motivo si se usa ese lugar, pero dejó abierta la
  posibilidad de usar otro lugar si se ve mejor — **decisión a tomar
  libremente según lo que se vea mejor en el navegador**, probar y
  quedarse con lo que quede más limpio. Alternativas a considerar:
  - Expandir el bloque "Aviso de anulación" (línea ~1320) con un
    botón/chevron "Ver motivo" que despliega el texto completo, quién
    anuló (`usuario_modificacion`) y cuándo (`created_at`).
  - Un tooltip/popover sobre el badge "ANULADO" en la tabla, sin abrir el
    modal.
  - Una columna u observación adicional en la tabla de
    `resources/js/Pages/BandejaPagos/index.vue`, donde de hecho vive el
    botón "Anular pago" — puede ser un lugar más natural.
- Para que el frontend tenga el dato disponible, el backend debe cargar
  la relación. El punto donde se arma `datosHabilitado` para
  `listaHabilitados.vue` está en
  `app/Http/Controllers/HabilitadoController.php`, líneas ~190-205,
  donde hoy se hace `->with('pago')` dentro del `with(['habilitados' =>
  fn($q) => ...])` — cambiar a `->with('pago.anulacion')` (dos lugares,
  ~192 y ~205). Revisar también si `BandejaPagos` necesita el mismo
  cambio en su propio controlador/consulta si se termina usando esa
  vista en su lugar.

### Checklist

- [x] Backend: `pago.anulacion` disponible en los datos que llegan a la
      vista elegida.
- [x] Frontend: la observación de anulación es visible en algún lugar
      razonable. **Probado solo a nivel de código — sin navegador
      disponible esta noche, ver nota abajo.**
- [x] Confirmar que la UI elegida no rompe el layout existente del modal
      o tabla donde se agregó (revisado a nivel de código: el bloque es
      colapsable y solo agrega altura cuando el usuario lo expande).

### Decisiones tomadas

- **Lugar elegido: expandir el bloque "Aviso de anulación" en el modal
  "Pago Anulado" de `listaHabilitados.vue`** (la primera opción que
  sugirió el usuario). Se descartaron las otras 2 alternativas:
  - Tooltip/popover sobre el badge "ANULADO" en la tabla: se prefirió no
    agregar otro punto de entrada nuevo cuando ya existe el modal
    dedicado que el usuario señaló como lugar natural.
  - Columna en `BandejaPagos/index.vue`: esa vista arma sus datos con
    `DB::table('pago')` (query builder crudo, no Eloquent), no con el
    modelo `Pago`, así que mostrar la observación ahí requeriría un JOIN
    nuevo contra `pago_anulacion` en varias consultas SQL de
    `PagoController::bandejaPago()`. Se optó por no tocar esas consultas
    esta noche — es más superficie de cambio en un controlador grande que
    ya maneja `Pago` (tabla crítica) para pocas líneas de beneficio extra,
    cuando `listaHabilitados.vue` ya cubre el pedido usando la relación
    Eloquent que ya estaba lista (`Pago::anulacion()`). Si el usuario
    prefiere tenerlo también en Bandeja de Pagos, queda como posible
    mejora futura.
- **Implementación**: se agregó un botón/chevron dentro del aviso rojo de
  anulación (`resources/js/Pages/Persona/listaHabilitados.vue`, bloque
  "Aviso de anulación", ~línea 1319 antes de la edición) que expande un
  panel con el motivo completo (`observaciones`), quién anuló
  (`usuario_modificacion`) y cuándo (`created_at`, vía `formatDateTime()`
  que ya existía en el archivo). Se agregó `mostrarMotivoAnulacion` (ref)
  con un `watch` sobre `openModalPagado` para que se colapse solo al
  cerrar el modal o cambiar de beneficiario, así no queda expandido por
  error al abrir el siguiente. El chevron/botón se deshabilita
  (sin cursor de expandir) si `selectedItem.pago.anulacion` no existe
  todavía (dato viejo sin fila en `pago_anulacion`, o migración aún no
  corrida).
- **Bug real encontrado y corregido — `usuario_modificacion` siempre
  quedaba NULL**: `PagoController::anular()` guardaba
  `Auth::user()?->name`, pero el modelo `User` no tiene una columna ni
  accessor `name` (usa `nombre` + `apellido` por separado — ver
  `app/Models/User.php`), así que ese campo se guardaba siempre vacío. Se
  corrigió a `trim("{$usuario->nombre} {$usuario->apellido}")`. Este
  cambio toca `PagoController::anular()`, que sí maneja la tabla `Pago`
  (crítica) — pero la corrección es puntual: **solo** la línea que arma
  el string para `pago_anulacion.usuario_modificacion` (una tabla nueva,
  sin datos en producción todavía). No se tocó la lógica de anulación del
  pago en sí (`$pago->update(['pago' => 0])`), ni la de `habilitado`. Sin
  este fix, la parte "quién anuló" de la UI nunca habría mostrado nada
  incluso después de correr la migración y anular pagos nuevos.
- **`PagoAnulacion` ahora extiende `BaseModel` en vez de `Model`**: el
  modelo original extendía `Illuminate\Database\Eloquent\Model`
  directamente, por lo que `created_at` se serializaba en formato ISO8601
  (`2026-07-28T10:00:00.000000Z`) al mandarlo a Inertia. La función
  `formatDateTime()` del frontend (ya usada en este mismo archivo para
  `fecha_habilitado` y `fecha_pago`) espera el formato
  `'YYYY-MM-DD HH:MM:SS'` que sí produce `BaseModel::serializeDate()`
  (mismo override que ya usan `Pago`, `Role`, `User`) — con el formato
  ISO8601 el código haría `undefined.split(':')` y rompería el modal al
  expandir el motivo. Cambio de una palabra (`Model` → `BaseModel`), sin
  tocar columnas ni fillable.
- **Migración `pago_anulacion` sigue sin correr** (regla fija — no se
  ejecuta `php artisan migrate` sin autorización explícita). Todo lo de
  esta tarea es código listo para funcionar en cuanto el usuario corra la
  migración; hasta entonces, `pago.anulacion` siempre será `null` para
  pagos anulados anteriormente a hoy (no hay fila en la tabla porque la
  tabla no existe aún), y el bloque expandible del modal seguirá
  mostrando solo el aviso genérico sin motivo (el chevron queda
  deshabilitado en ese caso, no rompe nada).
- **Bonus fuera de lo pedido explícitamente**: se agregó `pago.anulacion`
  también en `HabilitadoController::showHabilitado()` (líneas ~456 y
  ~497, la otra acción que también renderiza `Persona/listaHabilitados`),
  no solo en `show()` (líneas ~192 y ~205, las que señalaba el plan) —
  para que el motivo se vea sin importar por cuál de las 2 rutas se llegó
  a la misma vista.
- **Verificación visual pendiente**: no se pudo abrir un navegador esta
  noche para confirmar que el layout del modal se ve bien con el panel
  expandido y que no se corta contenido. Recomendado que el usuario, tras
  correr la migración, anule un pago de prueba y revise el modal en la
  mañana.

---

## Validación final (antes de dar todo por terminado)

- [x] `npm run build` sin errores (compiló en 18.71s, incluyendo la nueva
      página `Configuracion/index.vue` — confirmada en `manifest.json`).
- [x] `php -l` sin errores en cada archivo PHP tocado (17 archivos,
      verificados uno por uno y todos juntos al final).
- [x] No se ejecutó ningún `php artisan migrate` en ningún momento.
- [x] No se tocó ni se leyó `.env` (solo `.env.example`, que ya venía
      modificado desde antes de empezar esta sesión — no se tocó acá).
- [x] No se hizo ningún `git commit` ni `git push`.
- [x] Resumen final agregado abajo.

## Resumen final

### Tarea 1 — Reportes Excel = PDF

Se revisaron los 9 pares uno por uno (Beneficiario, Resumen, Pagos
Individual, Pagos Todos, Arqueo de Caja, No Pagados, Bajas, Arqueo General,
Pagados), comparando composable PDF (`resources/js/composables/useReporte*PDF.js`)
contra su Export de Excel (`app/Exports/*.php`) campo por campo. Bugs reales
encontrados y corregidos (detalle completo con el porqué de cada uno en
"Decisiones tomadas" de la Tarea 1, arriba):

- **Logo derecho (`sigamos.png`) faltante** en 6 de los 9 Exports
  (Beneficiario, Resumen, Pagos Individual, Pagos Todos, Arqueo de Caja,
  Pagados) — agregado en todos.
- **Fila en blanco extra antes del bloque de totales** en varios Exports
  (bug reportado explícitamente por el usuario) — corregido en todos los
  que lo tenían.
- **No Pagados y Bajas eran Exports genéricos** (`FromCollection` sin
  logos, sin título, sin estilos, con columnas que ni coincidían con el
  PDF) — reescritos por completo con el mismo patrón que los otros 7,
  título explícito ("BENEFICIARIOS NO PAGADOS" / "BENEFICIARIOS DADOS DE
  BAJA") y las mismas columnas que su PDF.
- **Resumen, Pagos Individual y Pagos Todos inventaban un encabezado**
  ("REPORTE X" + período + usuario) que no existe así en el PDF — se
  reescribió para reproducir la línea compacta real que dibuja cada PDF.
- **Retroactivo en Beneficiario**: el título nunca indicaba "RETROACTIVO"
  al ver el mes-retro — se agregó de punta a punta (frontend → composable
  PDF → Export → controlador Excel), replicando el patrón que ya existía
  (y funcionaba bien) en Pagados.
- **Formato de montos**: unificado en todos los Exports a texto literal
  (`number_format($n, 2, ',', '.')`) en vez de `numberFormat` de Excel,
  para que se vea igual (`302.000,00`) sin depender de la configuración
  regional de quien abre el archivo.
- **Nombres de archivo**: se alinearon todos al mismo patrón que su PDF
  (mismo prefijo/timestamp), en vez de nombres genéricos con
  `Date.now()`.

**Pendiente de revisión humana**: todo lo anterior se verificó a nivel de
código (lectura línea por línea), no se generó ni se abrió ningún Excel
real. Se recomienda generar cada uno de los 9 reportes con datos reales y
compararlo visualmente contra su PDF.

### Tarea 2 — Configuración de logos

Se creó `ConfiguracionController` (nuevo, dedicado — no se reutilizó el
prefijo `config` comentado), rutas bajo `configuracion/` protegidas con
`permission:superusuario`, y la página `resources/js/Pages/Configuracion/index.vue`
con preview + input + botón guardar para cada logo por separado. Se agregó
el ítem "Configuración" en `Header.vue`, visible solo con
`hasRole('superUsuario')`. El archivo subido siempre se guarda como
`sacaba.png` / `sigamos.png` (unlink del anterior primero, mismo patrón que
`DigitalSignatureController`), así que los 9 pares de reportes de la Tarea
1 no necesitan ningún cambio cuando se suba un logo nuevo.

**Pendiente de revisión humana**: verificación visual completa en
navegador (subir un logo de prueba y confirmar que un PDF/Excel generado
después lo muestra actualizado) — no había navegador disponible esta
noche.

### Tarea 3 — Observación del pago anulado

Se eligió expandir el bloque "Aviso de anulación" del modal "Pago Anulado"
en `resources/js/Pages/Persona/listaHabilitados.vue` (primera opción
sugerida por el usuario), con un chevron que despliega motivo, quién anuló
y cuándo. Backend: `pago.anulacion` ahora se carga en
`HabilitadoController::show()` (los 2 lugares que señalaba el plan) y
también en `showHabilitado()` (mismo view, otra ruta — bonus). Se
encontraron y corrigieron 2 bugs reales en el camino:

- `PagoController::anular()` guardaba `Auth::user()?->name`, pero `User`
  no tiene columna/accessor `name` — `usuario_modificacion` quedaba
  siempre `NULL`. Corregido a `nombre` + `apellido`.
- `PagoAnulacion` extendía `Model` en vez de `BaseModel`, así que
  `created_at` se serializaba en ISO8601 en vez del formato que espera
  `formatDateTime()` del frontend — habría roto el modal al expandir el
  motivo. Corregido (`Model` → `BaseModel`).

**Pendiente — no autorizado a ejecutar por las reglas fijas**: correr
`php artisan migrate` para crear la tabla `pago_anulacion`. Hasta que el
usuario la corra manualmente, `pago.anulacion` será siempre `null` y el
chevron del modal queda deshabilitado (no rompe nada, solo no hay nada que
expandir todavía).

**Pendiente de revisión humana**: verificación visual del modal expandido
en navegador — no probado hoy por falta de navegador disponible. Se
recomienda, después de correr la migración, anular un pago de prueba y
revisar que el panel expandido se vea bien.

### Decisión NO tomada / fuera de alcance de esta noche

`BandejaPagos/index.vue` (donde vive el botón "Anular pago") no muestra la
observación de anulación — se decidió no tocarlo porque esa vista arma sus
datos con `DB::table('pago')` (query builder crudo), no con el modelo
`Pago`, y hubiera requerido agregar JOINs nuevos contra `pago_anulacion` en
varias consultas de `PagoController::bandejaPago()`. Se prefirió no ampliar
la superficie de cambio sobre una tabla crítica (`Pago`) para esto cuando
`listaHabilitados.vue` ya cubre el pedido con la relación Eloquent que ya
estaba lista. Queda como posible mejora futura si el usuario la quiere
también ahí.

### Resumen ejecutivo de lo que falta para el usuario

1. Revisar el `git diff` completo (nada fue commiteado).
2. Generar los 9 reportes (PDF + Excel) de la Tarea 1 con datos reales y
   compararlos visualmente.
3. Probar la página de Configuración: subir un logo de prueba, confirmar
   que un PDF/Excel posterior lo usa.
4. Decidir cuándo correr la migración `2026_07_28_100000_create_pago_anulacion_table.php`
   (no se corrió), y después probar el flujo de anular un pago + ver el
   motivo en el modal.
5. Considerar si se quiere el mismo dato de anulación también en
   `BandejaPagos/index.vue` (no implementado, ver arriba el porqué).
