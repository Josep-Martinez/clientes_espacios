# BuqFit — documentación funcional y técnica

**Estado:** primera versión local funcional  
**Alcance:** aplicación local de desarrollo; no es una plataforma de producción.

## 1. Producto y arquitectura

BuqFit conecta clientes que buscan sesiones o clases de bienestar con profesionales y gestores de salas o gimnasios. La versión local conserva React, Vite y TypeScript, y usa una API Fastify propia y PostgreSQL 17 en Docker Compose.

El navegador se comunica únicamente con `/api`. Fastify resuelve la sesión, permisos por objeto, disponibilidad, precios, retenciones, reservas, pagos simulados, preferencias, métricas y solicitudes de información. PostgreSQL conserva las reservas y el historial de pago al reiniciar la aplicación. No se usa `localStorage` para el estado de negocio.

El acceso actual usa perfiles y sesiones de demostración en Fastify. Todavía no hay registro de clientes ni proveedor de identidad conectado. La decisión sobre autenticación real queda para una fase futura.

## 2. Perfiles semilla

El selector de perfiles locales permite probar sin registro. Los nombres y datos son sintéticos.

| Perfil | Rol | Recorrido principal |
|---|---|---|
| Nerea Soler y Alex Vidal | Cliente | Buscar servicios, revisar horarios, reservar, pagar con el simulador, ver agenda, cancelar fechas y apuntarse a clases llenas. |
| Marina Ortega, Nora Vidal, Leo Ferrer y otros perfiles | Profesional | Consultar agenda y preferencias; enviar solicitudes de información vinculadas a una reserva. |
| Gestión Senda | Gestor de espacio | Consultar reservas y métricas de los espacios asignados. |
| Leo Ferrer | Profesional y gestor | Probar la combinación de roles y comprobar que la agenda no duplica eventos. |

La exploración pública no necesita sesión. Los cambios de rol se gestionan con una sesión opaca en el servidor; la sesión de perfil semilla es solo para desarrollo local.

## 3. Flujos disponibles

### Exploración y búsqueda

La aplicación presenta el catálogo público de profesionales, servicios, clases y espacios. La búsqueda filtra la oferta y la disponibilidad se consulta al servidor. El cliente ve franjas viables, no los eventos privados ni los motivos de bloqueo del profesional.

La disponibilidad considera horarios, bloqueos, modalidad, duración, desplazamiento y margen entre citas, además de apertura, capacidad y equipamiento del espacio cuando corresponda. Las fechas se validan como fechas reales y se limitan al horizonte de reserva configurado. Se rechazan horas inexistentes o ambiguas por el cambio horario de `Europe/Madrid`.

### Reserva, retención y pago de prueba

El servidor calcula el precio a partir del servicio, fechas, plazas, modalidad y espacio. Al iniciar el checkout, crea una retención de diez minutos. Las transacciones y restricciones PostgreSQL protegen la disponibilidad de profesionales, salas y plazas ante solicitudes simultáneas.

El proveedor `FakePaymentProvider` permite simular éxito, fallo y caducidad. Los intentos y eventos se guardan en la base de datos y se procesan de manera idempotente. El cliente puede reintentar sin duplicar el cobro simulado ni la reserva. Las reservas confirmadas permanecen después de reiniciar la aplicación. No se recogen datos de tarjeta.

Las rutas de perfiles semilla y pagos falsos no están disponibles en producción; el servidor rechaza el arranque si se intenta habilitarlos con `NODE_ENV=production`. El contrato del proveedor deja preparado el límite para una integración futura con Stripe.

### Agenda, cancelación y lista de espera

Cada rol ve únicamente sus objetos autorizados: el cliente sus reservas, el profesional sus citas y el gestor las de sus espacios. La cuenta con doble rol ve la unión deduplicada. La cancelación afecta a la fecha elegida y libera solo los recursos de esa ocurrencia; no elimina la asignación permanente del profesional a una clase.

La lista de espera solo acepta inscripciones cuando la clase está llena. No reserva plaza ni inicia un cobro. El servidor vuelve a comprobar el aforo dentro de una transacción.

### Preferencias y métricas

Los profesionales pueden consultar y actualizar sus preferencias de modalidad, zona base, radio, desplazamiento y margen. Los gestores consultan métricas de sus espacios; la API limita cada consulta a los espacios asociados a su actor.

**Límite actual de la demo:** las zonas usan coordenadas sintéticas `x_km/y_km` y el viaje se estima con una fórmula según distancia; todavía no son tiempos de ruta reales. La especificación de ubicaciones precisas, mapa, privacidad y filtros de viaje está en el [plan de geolocalización y desplazamientos](implementacion/PLAN_GEOLOCALIZACION_Y_DESPLAZAMIENTOS.md). No presentar esos minutos de demo como una estimación real.

### Solicitudes de información unidireccionales

Solo el profesional puede crear una solicitud para el cliente de una reserva o para el gestor del espacio relacionado con esa reserva. El servidor deriva quién envía y quién recibe a partir de la sesión y la reserva; no acepta destinatarios arbitrarios. El destinatario solo puede leer y marcar como leída la solicitud. No hay respuesta, conversación ni chat.

## 4. API local

Todas las rutas se sirven bajo `/api` a través de Fastify. Las rutas de mutación exigen sesión cuando corresponde, validación de origen y token CSRF. El servidor valida cuerpos y parámetros antes de ejecutar consultas parametrizadas.

| Área | Rutas principales |
|---|---|
| Sesión y perfiles locales | `GET /api/me`, `GET /api/csrf`, `GET /api/dev/profiles`, `POST /api/dev/session`, `DELETE /api/dev/session` |
| Catálogo y disponibilidad | `GET /api/catalog`, `GET /api/classes`, `GET /api/classes/:id`, `GET /api/availability` |
| Reservas | `POST /api/checkouts`, `POST /api/dev/checkouts/:id/pay`, `GET /api/agenda`, `GET /api/bookings/:id`, `POST /api/occurrences/:id/cancel`, `POST /api/classes/:id/waitlist` |
| Preferencias y espacios | `GET/PATCH /api/professional/preferences`, `GET /api/my-spaces`, `GET /api/my-spaces/:id/metrics` |
| Solicitudes | `GET/POST /api/information-requests`, `PATCH /api/information-requests/:id/read` |

La ruta de pago de prueba se habilita solo con la configuración local prevista para desarrollo.

## 5. Datos y seguridad

Las migraciones crean el esquema privado `buqfit`. Modela actores, roles, identidades futuras, sesiones de desarrollo, profesionales, preferencias, servicios, ubicaciones, espacios, horarios, clases, pedidos, retenciones, reservas, plazas, pagos, listas de espera, solicitudes y auditoría.

La credencial administrativa se usa solo para migraciones, semillas y copias. Fastify usa el rol limitado `buqfit_runtime`. Ambas conexiones están en `.env.docker.local`, ignorado por Git y no enviado al cliente. PostgreSQL solo se publica en `127.0.0.1`; el acceso al negocio pasa por Fastify, no por una API de base de datos pública.

Además de los permisos por objeto, la API aplica cookies de sesión `HttpOnly` y `SameSite`, CSRF y validación del origen en mutaciones, límites de frecuencia, límites de tamaño, cabeceras de seguridad y errores que no exponen SQL ni secretos.

Los datos, perfiles, comisiones y pagos son de prueba. No introduzcas datos personales, información sanitaria, credenciales reales de acceso a espacios ni datos financieros.

## 6. Instalación, arranque y comprobaciones

Desde la raíz del repositorio:

```bash
pnpm install --frozen-lockfile
pnpm db:start
pnpm dev
```

`db:start` crea `.env.docker.local` si hace falta, inicia PostgreSQL con Compose, espera la comprobación de salud, aplica migraciones pendientes y carga semillas una vez en una base vacía. La persistencia está en el volumen `buqfit_postgres_data`.

Abre <http://127.0.0.1:5173>. Para detener la aplicación, usa `Ctrl+C`. Para detener PostgreSQL sin borrar los datos y volver a arrancarlo:

```bash
pnpm db:stop
pnpm db:start
pnpm dev
```

No hay un comando de reset destructivo. Las semillas solo se cargan automáticamente si la base no contiene actores. Las migraciones nuevas se guardan en `db/migrations/` y se aplican con `pnpm db:migrate`. Una copia local se crea con `pnpm db:backup` y queda en `backups/`, una carpeta privada ignorada por Git.

Comprobaciones disponibles:

```bash
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
```

Las pruebas de integración necesitan Docker local, migraciones aplicadas y `.env.docker.local`. Crean una base temporal, no alteran las reservas de desarrollo, y cubren permisos, solicitudes, CSRF, idempotencia de pagos, reservas y concurrencia. No se ejecutaron pruebas durante esta actualización.

## 7. Fuera del alcance de esta fase

Quedan para iteraciones futuras la elección de un sistema de identidad real, identidades verificadas, pagos reales con Stripe, reembolsos y liquidaciones, políticas comerciales definitivas y despliegue público. Si se crea un entorno de pruebas, deberá usar una base y secretos separados de producción, migraciones revisadas y datos ficticios. Antes de operar con personas reales habrá que revisar privacidad, obligaciones legales, fiscalidad, seguridad y recuperación de copias.

---

**Mantenimiento:** actualizar este documento junto con la API, las migraciones y la interfaz cuando cambien los flujos locales de BuqFit.
