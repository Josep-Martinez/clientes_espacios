# BuqFit · guía para preparar PostgreSQL en producción

Esta guía describe decisiones que deberán cerrarse antes de guardar datos reales. El repositorio está preparado para desarrollo local con PostgreSQL 17 en Docker Compose y una API Fastify propia. No hay un proveedor de producción elegido ni configurado.

## Arquitectura necesaria

```text
Web React / apps móviles → API Fastify con HTTPS → PostgreSQL
```

La web y las apps móviles se conectan únicamente a Fastify. La base no debe aceptar conexiones directas desde Internet ni desde el navegador. Fastify usa credenciales de servidor con permisos mínimos; las migraciones usan una credencial administrativa separada.

## Antes de elegir proveedor

1. Confirmar región y requisitos de privacidad para datos personales y documentos profesionales.
2. Revisar disponibilidad, almacenamiento, conexiones máximas, límites de transferencia y costes de copias.
3. Confirmar cómo se cifran conexiones, cómo se rotan credenciales y cómo se restringe la red.
4. Probar una restauración en una base desechable y medir cuánto tarda.
5. Crear bases separadas para desarrollo/staging y producción. No usar semillas ficticias ni datos reales en staging.
6. Configurar alertas y límites de gasto; un presupuesto que solo alerta no siempre detiene cargos.

## Migraciones y despliegue

- Las migraciones SQL versionadas viven en `db/migrations/`.
- No se editan migraciones que ya se aplicaron en un entorno persistente; se crea una nueva.
- El backend debe migrar antes de recibir tráfico y fallar si la versión del esquema es incompatible.
- CI debe preparar una base temporal, aplicar migraciones y ejecutar las comprobaciones existentes antes de integrar un PR.
- No ejecutar una restauración sobre producción sin copia reciente y plan de reversión comprobado.

## Copias y recuperación

Programar copias automáticas cifradas, definir retención y separar las copias del proveedor principal. Hacer pruebas periódicas de recuperación. Para documentos privados, verificar que también se copia el contenido binario, no solo el esquema SQL. Registrar quién puede restaurar y cómo se valida la integridad tras recuperar.

## Decisiones pendientes

Falta elegir proveedor, región, configuración de disponibilidad, sistema de identidad real, correo transaccional, almacenamiento de documentos y presupuesto máximo mensual. Mantener el desarrollo local gratuito hasta tomar esas decisiones.
