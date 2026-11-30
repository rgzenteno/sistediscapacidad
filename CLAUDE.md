# Instrucciones para Claude Code en este proyecto

- Este es un sistema en producción (Laravel + Vue). No modificar directamente ningún archivo sin mostrarme antes el diff o explicarme el cambio.
- Cualquier código de ejemplo o sugerencia debe entregarse comentado o en un archivo aparte, no sobrescribiendo el original, salvo que yo confirme explícitamente.
- No ejecutar migraciones, seeders, ni comandos que toquen la base de datos sin mi confirmación explícita.
- No leer ni mostrar contenido de archivos .env o credenciales.
- Las migraciones nuevas se crean como archivo, pero NUNCA se ejecutan (`php artisan migrate`) automáticamente ni contra la base de datos de producción. Yo decido cuándo y cómo se corren.

## Funcionalidad de retroactivos
Antes de trabajar en cualquier tarea relacionada a "retroactivos", lee primero
docs/diseno-retroactivos.md — ahí está todo el diseño ya acordado con el usuario
(modelo de datos, casos especiales, y qué falta implementar). No hace falta
rediscutir el diseño desde cero, solo pasar a implementar lo que ahí se detalla.
