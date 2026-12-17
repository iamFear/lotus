import type { Metadata } from "next";
import { LegalPage, LegalSection, Pendiente } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Tratamiento de datos (borrador) — Lotus",
  description: "Qué datos pide y guarda Lotus, quién los trata y tus derechos según la Ley 1581 de 2012. Borrador sujeto a revisión legal.",
  robots: { index: false },
};

export default function PrivacidadPage() {
  return (
    <LegalPage title="Tratamiento de datos personales" other={{ href: "/legal/terminos", label: "Términos de las suscripciones" }}>
      <p className="mt-4">Este borrador describe qué hace hoy la aplicación con tus datos, con referencia a la Ley 1581 de 2012. No es una certificación de cumplimiento.</p>

      <LegalSection title="1. Responsable">
        <p>Lotus. Razón social: <Pendiente />. NIT: <Pendiente />. Dirección: <Pendiente />. Correo para consultas y reclamos: <Pendiente />.</p>
        <p>Papel del comercio frente a los datos de sus pagadores (responsable o encargado): <Pendiente />.</p>
      </LegalSection>

      <LegalSection title="2. Qué datos se piden y se guardan">
        <p><strong>Si pagas un link:</strong></p>
        <ul>
          <li>Nombre, correo y celular (opcional).</li>
          <li>La fecha en que aceptaste las condiciones, los datos de la suscripción y de cada cobro (valor, fecha, estado) e identificadores de Mercado Pago.</li>
          <li>De tu tarjeta, Lotus solo recibe un código de un solo uso que genera Mercado Pago. No recibe el número ni el código de seguridad. Mercado Pago puede pedir otros datos en su formulario y recoger información del dispositivo para prevenir fraude, según sus propias políticas.</li>
        </ul>
        <p><strong>Si tienes cuenta de comercio:</strong></p>
        <ul>
          <li>Nombre, apellido, correo, celular, nombre del negocio (opcional) y contraseña (la gestiona el servicio de autenticación de Supabase).</li>
          <li>Datos de liquidación: titular, tipo y número de documento, banco, tipo y número de cuenta. En pantalla solo se muestran los últimos 4 dígitos de la cuenta.</li>
          <li>Tus links, suscriptores, cobros, liquidaciones y, si lo pides, tu interés en un plan.</li>
        </ul>
        <p>La cuenta demo usa datos ficticios que se guardan solo en tu navegador.</p>
      </LegalSection>

      <LegalSection title="3. Para qué se usan">
        <ul>
          <li>Crear y gestionar la suscripción, cobrar las cuotas y permitir cancelarla.</li>
          <li>Enviar un correo de confirmación cuando se aprueba la primera cuota.</li>
          <li>Mostrarle al comercio sus suscriptores y movimientos, y calcular su saldo y liquidaciones.</li>
          <li>Iniciar sesión y proteger el servicio contra abusos.</li>
        </ul>
        <p>Otras finalidades (por ejemplo, publicidad): la aplicación no las tiene hoy.</p>
      </LegalSection>

      <LegalSection title="4. Quién los ve o los procesa">
        <ul>
          <li><strong>El comercio</strong> al que te suscribes ve tu nombre, correo, celular y tus cobros.</li>
          <li><strong>Mercado Pago</strong> (pagos): recibe tu correo, el nombre del cobro, el valor y los datos de la tarjeta que escribes en su formulario.</li>
          <li><strong>Supabase</strong> (base de datos y cuentas) y <strong>Vercel</strong> (alojamiento de la aplicación; como todo alojamiento, recibe la dirección IP de cada visita).</li>
          <li><strong>Resend</strong> (envío del correo de confirmación): recibe el destinatario y el contenido del correo. En cobros de prueba el correo se envía a una dirección interna de pruebas, no al pagador.</li>
          <li><strong>hCaptcha</strong> (verificación contra bots), cuando está activa en el registro y el inicio de sesión.</li>
          <li>Las personas administradoras de Lotus, para operar el servicio y las liquidaciones.</li>
        </ul>
        <p>Estos proveedores pueden tratar datos fuera de Colombia. Países, contratos de transmisión o transferencia: <Pendiente />.</p>
      </LegalSection>

      <LegalSection title="5. Seguridad, registros y cookies">
        <ul>
          <li>Cada comercio solo puede leer sus propios datos, mediante reglas en la base de datos.</li>
          <li>Los registros de la aplicación están hechos para guardar códigos de error e identificadores internos, no correos, teléfonos ni datos de tarjeta.</li>
          <li>Para limitar los intentos repetidos se cuenta por dirección IP, correo o enlace usando un resumen irreversible (hash), no el dato en claro. Esos contadores se borran periódicamente, pasados unos dos días.</li>
          <li>La aplicación usa cookies para mantener la sesión de los comercios. No incluye herramientas de analítica ni de publicidad. Mercado Pago y hCaptcha pueden usar sus propias cookies.</li>
        </ul>
        <p>Ningún sistema es infalible. Procedimiento ante incidentes de seguridad: <Pendiente />.</p>
      </LegalSection>

      <LegalSection title="6. Cuánto tiempo se conservan">
        <p>Plazo de conservación: <Pendiente />. Hoy la aplicación no borra automáticamente cuentas, suscripciones ni cobros (cancelar una suscripción no borra sus datos), y no tiene un botón para eliminarlos.</p>
      </LegalSection>

      <LegalSection title="7. Tus derechos como titular">
        <ul>
          <li>Conocer, actualizar y rectificar tus datos.</li>
          <li>Pedir prueba de la autorización que diste y saber qué uso se les ha dado.</li>
          <li>Pedir que se supriman o revocar la autorización, cuando no exista un deber legal o contractual de conservarlos.</li>
          <li>Acceder gratuitamente a tus datos.</li>
          <li>Presentar quejas ante la Superintendencia de Industria y Comercio (SIC), después de haber hecho la consulta o el reclamo ante el responsable.</li>
        </ul>
        <p>Para ejercerlos: canal <Pendiente />, área encargada <Pendiente />, procedimiento y tiempos de respuesta <Pendiente />.</p>
      </LegalSection>

      <LegalSection title="8. Otros puntos por definir">
        <p>Tratamiento de datos de menores de edad: <Pendiente />. Registro de la base de datos ante la SIC (si aplica): <Pendiente />. Cómo se avisarán los cambios a esta política: <Pendiente />.</p>
      </LegalSection>
    </LegalPage>
  );
}
