import type { Metadata } from "next";
import { LegalPage, LegalSection, Pendiente } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Términos (borrador) — Lotus",
  description: "Quién cobra, cómo cancelar y condiciones de la beta de Lotus. Borrador sujeto a revisión legal.",
  robots: { index: false },
};

export default function TerminosPage() {
  return (
    <LegalPage title="Términos de las suscripciones" other={{ href: "/legal/privacidad", label: "Tratamiento de datos personales" }}>
      <LegalSection title="1. Quiénes participan">
        <ul>
          <li><strong>Lotus</strong>: el software de cobros recurrentes. Razón social: <Pendiente />. NIT: <Pendiente />. Dirección: <Pendiente />. Correo de contacto: <Pendiente />.</li>
          <li><strong>El comercio</strong>: quien crea el link de cobro y ofrece el producto o servicio. Su nombre aparece en la página de pago.</li>
          <li><strong>Tú, como pagador</strong>: quien se suscribe desde un link.</li>
        </ul>
        <p>Reparto de responsabilidades entre Lotus y el comercio por el producto o servicio: <Pendiente />.</p>
      </LegalSection>

      <LegalSection title="2. Quién cobra">
        <p>El cobro con tarjeta lo procesa Mercado Pago a través de una sola cuenta, la de Lotus. Lotus recauda por cuenta del comercio, lleva su saldo y se lo liquida después. El comercio no recibe tu tarjeta.</p>
        <p>En algunos entornos de prueba el checkout es simulado: no interviene Mercado Pago y no se pide tarjeta.</p>
      </LegalSection>

      <LegalSection title="3. Qué aceptas al suscribirte">
        <ul>
          <li>El valor de cada cuota en pesos colombianos, la frecuencia y el número de cobros que muestra la página antes de pagar. Si el cobro no tiene número de cuotas, continúa hasta que se cancele.</li>
          <li>La primera cuota se cobra al suscribirte. Las siguientes las cobra Mercado Pago según ese calendario.</li>
          <li>Por ahora solo se acepta <strong>tarjeta de crédito</strong>.</li>
          <li>Lotus no ve ni guarda el número de tu tarjeta ni el código de seguridad: los escribes en un formulario de Mercado Pago.</li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Cómo cancelar">
        <ul>
          <li>Desde la página de tu suscripción, con el enlace que se abre al terminar el pago. Guárdalo: quien lo tenga puede ver y cancelar la suscripción.</li>
          <li>El correo de confirmación también lleva ese enlace. Durante la beta de pruebas ese correo no llega a los pagadores.</li>
          <li>Si no tienes el enlace, pídele al comercio que cancele desde su panel. Canal de contacto con Lotus: <Pendiente />.</li>
          <li>La cancelación también se envía a Mercado Pago. Si no la confirma de inmediato verás «Cancelación en curso»: la suscripción sigue vigente y se reintenta cuando vuelves a abrir la página o cuando el comercio consulta sus suscriptores.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Cobros ya realizados y reembolsos">
        <p>Cancelar detiene los cobros siguientes. Lo ya cobrado no se reembolsa automáticamente; escríbele al comercio.</p>
        <p>Política de reembolsos: <Pendiente />. Derecho de retracto y reversión del pago: <Pendiente />. Este borrador no limita los derechos que la ley colombiana te dé como consumidor.</p>
      </LegalSection>

      <LegalSection title="6. Si usas Lotus como comercio">
        <ul>
          <li>Tu cuenta empieza vacía. Puedes crear links, ver suscriptores y cobros, y cancelar suscripciones.</li>
          <li>Pausar o archivar un link detiene las altas nuevas, pero no cancela las suscripciones que ya existen.</li>
          <li>Durante la beta no se cobra ningún plan ni comisión de Lotus, y las liquidaciones son simuladas: no se transfiere dinero.</li>
          <li>Precios, comisiones, plazos de retiro e impuestos fuera de la beta: <Pendiente />.</li>
          <li>Los datos de tus pagadores que veas en Lotus solo puedes usarlos para gestionar sus suscripciones. Acuerdo de tratamiento de datos entre Lotus y el comercio: <Pendiente />.</li>
        </ul>
      </LegalSection>

      <LegalSection title="7. Beta, cambios y ley aplicable">
        <p>La beta puede tener fallas, cambios o interrupciones. Forma de avisar cambios a estos términos: <Pendiente />. Ley aplicable y solución de controversias: <Pendiente />.</p>
      </LegalSection>
    </LegalPage>
  );
}
