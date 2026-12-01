import { useI18n } from "../i18n/index.tsx";
import type { MessageKey } from "../i18n/messages.ts";

export function HowItWorksView() {
  const { t } = useI18n();
  const copy = (key: string) => t(key as MessageKey);
  const bookingSteps = [
    {
      number: "01",
      title: copy("Explora sin cuenta"),
      body: t(
        "Busca profesionales, servicios y espacios disponibles en el catálogo público.",
      ),
    },
    {
      number: "02",
      title: t("Elige una opción viable"),
      body: copy(
        "Selecciona servicio, modalidad y horario. El servidor comprueba la agenda, el desplazamiento y la compatibilidad del espacio.",
      ),
    },
    {
      number: "03",
      title: t("Revisa el total"),
      body: copy(
        "El precio se calcula en el servidor y se muestra desglosado antes de confirmar. La plaza queda retenida durante diez minutos.",
      ),
    },
    {
      number: "04",
      title: copy("Prueba el checkout"),
      body: copy(
        "Con un perfil cliente puedes simular un pago correcto, fallido o caducado. Las reservas confirmadas permanecen en la agenda.",
      ),
    },
  ];
  return (
    <div className="how-it-works-page">
      <section className="how-hero">
        <div>
          <span className="eyebrow">{t("GUÍA DE LA DEMO")}</span>
          <h1>
            {t("Una reserva conecta el servicio, el horario y el espacio.")}
          </h1>
          <p>
            {t(
              "Descubre cómo pueden probar el recorrido clientes, profesionales y gestores con perfiles y datos locales.",
            )}
          </p>
        </div>
        <div
          className="how-hero-stamp"
          aria-label={t("Servicio, horario y espacio")}
        >
          <span>{t("UNA SOLA")}</span>
          <strong>{t("reserva")}</strong>
          <span>{t("Servicio · horario · espacio")}</span>
        </div>
      </section>

      <section className="how-client-flow" aria-labelledby="how-client-title">
        <div className="how-section-heading">
          <span className="eyebrow">{t("EL RECORRIDO")}</span>
          <h2 id="how-client-title">
            {t("De la búsqueda a la confirmación.")}
          </h2>
          <p>
            {t(
              "Explora en abierto. Para guardar una reserva de prueba, inicia sesión con uno de los perfiles semilla.",
            )}
          </p>
        </div>
        <ol className="how-steps-grid">
          {bookingSteps.map((step) => (
            <li className="how-step-card" key={step.number}>
              <span className="how-step-number">{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="how-price-panel">
          <div>
            <span className="eyebrow">{t("ANTES DE PAGAR")}</span>
            <h3>{t("El servidor deja claro qué estás reservando.")}</h3>
          </div>
          <ul>
            <li>
              <span>{t("Servicio profesional")}</span>
              <strong>{t("Incluido")}</strong>
            </li>
            <li>
              <span>{t("Espacio, si se necesita")}</span>
              <strong>{t("Desglosado")}</strong>
            </li>
            <li>
              <span>{t("Precio final")}</span>
              <strong>{t("Calculado en servidor")}</strong>
            </li>
            <li>
              <span>{t("Retención del horario")}</span>
              <strong>{copy("10 minutos")}</strong>
            </li>
            <li className="how-total">
              <span>{t("Pago")}</span>
              <strong>{t("Simulado en local")}</strong>
            </li>
          </ul>
        </div>
      </section>

      <section
        className="how-roles-grid"
        aria-label={t("Qué puede probar cada perfil")}
      >
        <article className="how-role-card how-role-client">
          <span className="how-role-index">
            01 / {t("Cliente").toUpperCase()}
          </span>
          <h2>{t("Encuentra y reserva.")}</h2>
          <p>
            {t(
              "Consulta opciones, prueba el checkout y revisa tus sesiones desde el calendario.",
            )}
          </p>
          <ul>
            <li>{t("Explorar sin iniciar sesión")}</li>
            <li>{t("Simular pagos correctos, fallidos o caducados")}</li>
            <li>{t("Cancelar una fecha concreta")}</li>
            <li>{t("Apuntarse a la lista de espera de una clase llena")}</li>
          </ul>
        </article>
        <article className="how-role-card how-role-professional">
          <span className="how-role-index">
            02 / {t("Profesional").toUpperCase()}
          </span>
          <h2>{t("Organiza tu actividad.")}</h2>
          <p>
            {t(
              "Consulta las sesiones vinculadas a tu perfil y ajusta tus preferencias de zona y modalidad.",
            )}
          </p>
          <ul>
            <li>{t("Ver agenda de mes, semana y día")}</li>
            <li>{t("Revisar detalles de las reservas autorizadas")}</li>
            <li>
              {t("Enviar solicitudes de información vinculadas a una reserva")}
            </li>
            <li>{t("Consultar métricas si también gestiona un espacio")}</li>
          </ul>
        </article>
        <article className="how-role-card how-role-space">
          <span className="how-role-index">
            03 / {t("Gestor de espacio").toUpperCase()}
          </span>
          <h2>{t("Consulta la actividad del espacio.")}</h2>
          <p>
            {t(
              "Revisa las reservas relacionadas con las salas que gestiona tu perfil y consulta sus métricas.",
            )}
          </p>
          <ul>
            <li>{t("Ver calendario de reservas autorizadas")}</li>
            <li>{t("Consultar ocupación e ingresos estimados")}</li>
            <li>{t("Leer solicitudes de información del profesional")}</li>
            <li>{t("Compartir la agenda con otros roles de tu perfil")}</li>
          </ul>
        </article>
      </section>

      <section
        className="how-demo-limits"
        aria-labelledby="how-demo-limit-title"
      >
        <div>
          <span className="eyebrow">{t("ENTORNO LOCAL")}</span>
          <h2 id="how-demo-limit-title">
            {t("Una demo navegable con datos de prueba.")}
          </h2>
        </div>
        <div className="how-demo-limit-copy">
          <p>
            {t(
              "Los perfiles y la actividad son sintéticos. Las sesiones se guardan en la base local y los pagos son simulados: no se mueve dinero ni se crean reservas reales.",
            )}
          </p>
          <p>
            {t(
              "Los mensajes son solicitudes unidireccionales: solo el profesional puede enviarlas al cliente o al gestor relacionado con su reserva. El destinatario puede leerlas, pero no hay chat ni respuesta abierta.",
            )}
          </p>
        </div>
      </section>
    </div>
  );
}
