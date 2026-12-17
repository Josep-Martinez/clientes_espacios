# Preparar BuqFit para producción

Esta guía explica el camino propuesto para publicar BuqFit cuando el código esté listo. Está escrita para poder avanzar paso a paso, pero **el despliegue no se puede ejecutar todavía**. No se ha creado ninguna cuenta ni servicio y no se ha publicado la aplicación.

## 1. La arquitectura prevista

La opción considerada para una primera versión compartida es Neon para PostgreSQL y Railway para la API propia. La web necesitará un alojamiento estático o un proxy HTTPS. Ese proveedor todavía no está elegido.

```text
Navegador / futura app móvil
            ↓ HTTPS
Web y API Fastify
            ↓ conexión privada con TLS
PostgreSQL gestionado en Neon
```

La web y el móvil solo llaman a la API. Las credenciales de PostgreSQL viven en el backend. No se ponen en el navegador ni en variables `VITE_*`.

## 2. Estado real del repositorio

El proyecto sirve para desarrollo local con PostgreSQL 17 en Docker y Fastify. Antes de desplegar hay que resolver estos puntos técnicos:

1. **Puerto y dirección de la API.** `server/config.ts` solo permite escuchar en `127.0.0.1` y usa `API_PORT`. Railway necesita que la aplicación escuche en `0.0.0.0` y en el puerto `PORT` que asigna a cada servicio.
2. **Migraciones remotas.** `pnpm db:migrate` valida que las URLs de PostgreSQL sean locales. Es una protección deliberada para no escribir por accidente en un servidor remoto. Hace falta diseñar un comando separado para migrar cada entorno con credenciales controladas.
3. **Inicio de producción.** `pnpm start:api` ejecuta TypeScript mediante `tsx`. No hay todavía un paquete de producción compilado ni un comando de arranque de producción separado de las herramientas de desarrollo.
4. **Ruta de la web a la API.** El navegador hace solicitudes relativas a `/api`. Vite las redirige a Fastify durante el desarrollo. En producción hay que configurar el alojamiento web para enviar `/api` a la API bajo HTTPS, o preparar una URL pública de API y adaptar el cliente, sus cookies y la protección CSRF.
5. **Funciones de producto.** La identidad de usuarios y los pagos reales siguen pendientes. El modo de pago actual es falso o desactivado. No se deben aceptar reservas ni documentos de clientes reales hasta completar y revisar esas funciones.
6. **Copias.** `pnpm db:backup` copia PostgreSQL local en Docker. No crea una copia de Neon. Hace falta un procedimiento remoto de copia y restauración probado antes de alojar datos reales.

Por estos motivos, **no pegues todavía una URL de Neon en `.env.docker.local`, no cambies las validaciones locales y no pulses Deploy en Railway**. La aplicación local puede seguir desarrollándose y sus datos quedan en Docker.

## 3. Cómo separar los entornos

`main` es la única rama permanente. Las ramas `feature/...`, `fix/...`, `docs/...` y `chore/...` se crean para cada tarea y se integran mediante PR después de las comprobaciones y la aprobación de otra persona.

| Entorno | Origen de código | Datos | Uso |
| --- | --- | --- | --- |
| Desarrollo local | Rama temporal de trabajo | PostgreSQL en Docker | Trabajo diario, normalmente con datos de ejemplo |
| Pruebas desplegadas, opcional | Vista previa de una PR o versión candidata | Base separada con datos ficticios | Ensayar cambios antes de producción |
| Producción | `main` | Base privada separada con datos reales | Servicio público después de completar las revisiones |

Un entorno de pruebas desplegado no requiere una rama Git permanente. Si se configura, nunca debe usar las credenciales de producción ni datos personales reales.

El flujo de código es `rama de trabajo → pull request a main → checks y aprobación → merge`. La publicación desde `main` se configuraría más adelante. Aceptar un pull request no publica por sí mismo una web salvo que se haya configurado una integración de despliegue.

## 4. Preparación de la base Neon

Cuando se autorice iniciar el despliegue:

1. Consultar los [planes y límites actuales de Neon](https://neon.com/pricing) y confirmar presupuesto, copias, capacidad y límites para el uso previsto.
2. Si se necesita un entorno de pruebas, crear una base separada de la de producción. Elegir la región de la Unión Europea después de revisar latencia, tratamiento de datos y requisitos aplicables. La región no se debe elegir deprisa porque puede ser difícil o imposible cambiarla después.
3. Activar conexión cifrada TLS. Usar una URL de conexión agrupada (*pooled*) para el tráfico normal del backend si la configuración de Neon así lo recomienda.
4. Mantener separada la credencial de ejecución de la credencial que puede cambiar el esquema. La API solo necesita los permisos necesarios para sus consultas. Las migraciones requieren permisos adicionales y se ejecutan como un paso controlado.
5. Guardar las URLs y contraseñas en el gestor de variables privadas del backend. No guardarlas en GitHub, en `.env.example`, en el frontend ni en mensajes.
6. Revisar la [documentación de conexiones PostgreSQL de Neon](https://neon.com/docs/connect/connect-from-any-app) y probar el acceso solo desde un entorno desechable.

La configuración de roles y permisos para el esquema `buqfit` todavía debe implementarse y revisarse junto con el comando de migración remota. No ejecutes SQL de permisos improvisado sobre una base de producción.

## 5. Preparación de la API en Railway

Cuando el código esté adaptado para producción:

1. Conectar Railway al repositorio GitHub correcto de BuqFit. No crear un repositorio duplicado.
2. Crear un entorno separado de pruebas solo si hace falta y otro para producción. El entorno de pruebas debe desplegar una versión candidata o una vista previa de PR. Producción usa `main`.
3. Definir el comando de compilación y el comando de arranque de producción después de que existan en `package.json`. Los comandos actuales no se deben copiar como configuración de producción.
4. Guardar las variables privadas en la configuración del servicio, no en archivos versionados. El conjunto previsto incluye `NODE_ENV=production`, `DATABASE_URL`, `APP_ORIGINS`, `BUQFIT_DEV_PROFILES=false` y `BUQFIT_PAYMENT_MODE=disabled`. La API también debe respetar `PORT` y enlazarse a `0.0.0.0` una vez implementado ese soporte.
5. Asignar un dominio HTTPS y restringir la base para que solo acepte las conexiones necesarias. La base no debe publicarse como una API accesible por el navegador.
6. Revisar la guía actual de [precios de Railway](https://docs.railway.com/pricing) y de [despliegues](https://docs.railway.com/deployments). Los límites, regiones y condiciones pueden cambiar.

La disponibilidad de la región depende del plan de Railway. Antes de elegirla, comparar la región asignada al backend con la región de Neon y medir la latencia. Elegir el plan gratuito puede implicar que el servicio duerma o se detenga al alcanzar sus límites.

## 6. Publicación de la web

El proveedor de alojamiento de la web sigue pendiente. La aplicación usa `/api` para sus solicitudes, así que la configuración más sencilla de cara al navegador sería publicar web y API bajo el mismo dominio HTTPS y configurar un proxy `/api` hacia Fastify.

Si se usan dominios separados, habrá que adaptar y revisar el cliente de API, CORS, cookies, CSRF, dominios permitidos y la política CSP. No basta con cambiar una variable del frontend. Las variables `VITE_*` son públicas y no pueden contener credenciales privadas.

Las instrucciones de este apartado no activan servicios. Primero hay que decidir el alojamiento web y probar el enrutamiento en una vista previa aislada con cuentas ficticias.

## 7. Migraciones sin poner los datos en riesgo

Una migración es un archivo SQL versionado que cambia el esquema. Para cada entorno:

1. Añadir una migración nueva en `db/migrations/`. No editar una migración que ya se aplicó.
2. Revisar el SQL y probarlo con una base temporal que use la misma versión de PostgreSQL.
3. Hacer una copia antes de una migración con riesgo y comprobar que la copia se puede restaurar.
4. Ejecutar el comando remoto de migración que se implemente para ese entorno. **Ese comando todavía no existe.** No uses `pnpm db:migrate` contra Neon porque está limitado intencionalmente a PostgreSQL local.
5. Comprobar la versión del esquema y el estado de la API antes de enviar tráfico.

Las migraciones deben preferir cambios compatibles que permitan desplegar primero la base y después la API. Si una operación pudiera borrar o transformar datos, preparar antes un plan de copia, validación y reversión. No existe todavía una migración de vuelta automática.

## 8. Lista de comprobación antes de aceptar usuarios

- [ ] Revisión de privacidad, región y tratamiento de datos.
- [ ] Inicio de producción compilado, puerto de plataforma y escucha pública segura.
- [ ] API y web conectadas bajo HTTPS, con orígenes, cookies y CSRF revisados.
- [ ] Usuarios con autenticación real y permisos comprobados. Los perfiles de demostración están apagados.
- [ ] Pagos reales implementados y revisados. Mientras no existan, los pagos están desactivados.
- [ ] Migraciones remotas con rol separado y permisos mínimos.
- [ ] Copias automáticas o controladas y una restauración ensayada.
- [ ] Si existe un entorno de pruebas, usa una base y secretos diferentes de producción.
- [ ] El entorno de pruebas no contiene datos personales reales ni documentos reales. Se permiten datos y cuentas ficticios.
- [ ] Alertas de consumo y coste revisadas. Un aviso de gasto no siempre detiene el servicio.
- [ ] Ruta de salud de la API comprobada y registros revisados para evitar secretos o datos personales.

## 9. Qué comandos sirven hoy

Estos comandos son exclusivamente para desarrollo local:

```bash
pnpm db:start
pnpm db:status
pnpm dev
```

Detén la aplicación con `Ctrl+C` y PostgreSQL, si quieres apagarlo, con:

```bash
pnpm db:stop
```

El volumen `buqfit_postgres_data` conserva la base local. `pnpm db:stop` conserva los datos. No uses `docker compose down -v`, `docker volume rm` ni borres archivos de `backups/` para solucionar un problema.

## 10. Documentación oficial y costes

Los precios y límites cambian. Antes de crear un servicio, vuelve a consultar las páginas oficiales de [Neon](https://neon.com/pricing), [planes de Neon](https://neon.com/docs/introduction/plans), [Railway](https://docs.railway.com/pricing) y [planes gratuitos de Railway](https://docs.railway.com/pricing/free-plan). La [guía para principiantes](../guia-buqfit-desarrollo-para-principiantes.md) recoge los límites y costes consultados durante la preparación del proyecto.

No se ha creado una cuenta, habilitado facturación, desplegado el backend ni publicado la web. El siguiente paso de infraestructura solo debe llegar después de implementar y verificar los bloqueos técnicos de la sección 2.
