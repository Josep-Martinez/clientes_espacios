# Encargo de implementación para BuqFit V1

Conserva React, Vite, TypeScript y pnpm. Usa Fastify y node-postgres para crear una API propia. El frontend y las futuras aplicaciones móviles llaman a `/api`; Fastify controla permisos, precios, disponibilidad, reservas y pagos. PostgreSQL 17 se ejecuta en Docker Compose y nunca recibe conexiones directas desde las aplicaciones cliente. Cualquier sistema de identidad futuro debe conectarse a Fastify.

1. Comprueba el estado de Git, Node, pnpm y Docker. No descartes cambios locales ni alteres volúmenes existentes. Usa `compose.yaml` con healthcheck, volumen persistente y puerto local enlazado a loopback.
2. Mantén migraciones SQL en `db/migrations/` y semillas ficticias reproducibles en `db/seed.sql`. Modela actores, roles, profesionales, servicios, espacios, horarios, pedidos, retenciones, reservas, plazas, pagos y solicitudes. Separa la conexión administrativa de migraciones de la conexión restringida de la API.
3. Guarda contraseñas en `.env.docker.local`, ignorado por Git; no pongas secretos en `VITE_*`, logs, commits ni documentación. `.env.example` solo contiene marcadores.
4. Mantén la API modular y valida entrada y salida. Usa SQL parametrizado, transacciones y restricciones PostgreSQL para proteger concurrencia y permisos.
5. Documenta comandos reales para iniciar, parar, migrar y crear copias. No añadas un `reset` que elimine datos sin confirmación y respaldo.
6. Conserva los flujos de producto y la interfaz existente. No uses servicios externos, cuentas de pago ni despliegues públicos salvo que se autoricen explícitamente.
7. Informa qué comandos de comprobación ejecutaste y cuáles quedaron pendientes. Mantén la guía de principiantes sincronizada con los archivos del repositorio.
