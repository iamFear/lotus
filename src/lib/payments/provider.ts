// Contrato de un proveedor de pagos. Lotus habla SOLO con esta interfaz: integrar la pasarela real
// (Mercado Pago u otra) es implementar un adaptador y registrarlo en `index.ts`. Reglas del contrato:
//  * Lotus nunca recibe ni guarda datos de tarjeta. Si la pasarela los necesita, los captura ella
//    (checkout alojado o widget de tokenización) y aquí solo llegan referencias.
//  * Los importes que se envían al proveedor salen de la base de datos, nunca del navegador.
//  * Todo método devuelve un resultado; los rechazos de pago NO son excepciones. Una excepción es
//    un fallo técnico (red, credenciales) y el servicio lo trata como «inténtalo de nuevo».

export type ProviderId = "mock" | "mercadopago";

export interface PayerInfo {
  name: string;
  email: string;
  /** Celular normalizado (+573XXXXXXXXX) o null. */
  phone: string | null;
}

export interface StartSubscriptionInput {
  /** Clave de idempotencia de este intento (el proveedor no debe cobrar dos veces si se repite). */
  idempotencyKey: string;
  amountCop: number;
  frequency: string;
  /** null = sin fin. */
  installments: number | null;
  payer: PayerInfo;
  /** Solo el proveedor de prueba lo lee: fuerza el resultado de la simulación. */
  simulate?: "aprobado" | "rechazado";
  /** Solo Mercado Pago: token de un solo uso de la tarjeta (lo genera el formulario seguro de la pasarela). */
  cardToken?: string;
  /** Solo Mercado Pago: `lotus:<comercio>:<link>:<suscripción>`; la pasarela lo copia a cada pago. */
  externalReference?: string;
  /** Solo Mercado Pago: descripción visible para el pagador (máx. 60 caracteres; el adaptador la recorta). */
  reason?: string;
  /** Solo Mercado Pago: inicio del calendario (la cuota 1 se cobra en el acto). Por defecto, ahora. */
  startDate?: Date;
}

export type StartSubscriptionResult =
  | {
      status: "approved";
      /** id de la suscripción en el proveedor */
      providerRef: string;
      /** id del primer cobro */
      chargeRef: string;
      /** Comisión real de la pasarela (con IVA) si la informó; si no, el servicio usa su estimación. */
      feeCop?: number;
      /** Retenciones reales (en la fuente, ICA…) si la pasarela las informó. */
      withholdingCop?: number;
      /** Neto que informó la pasarela (solo para conciliar). */
      mpNetCop?: number;
      /** Fecha (ISO) en que el dinero queda disponible, si la pasarela la informó. */
      releaseAt?: string;
    }
  | {
      /** La suscripción quedó autorizada pero el primer pago aún no se pudo confirmar (se concilia después). */
      status: "pending";
      providerRef: string;
    }
  | { status: "rejected"; /** mensaje apto para mostrar al pagador */ reason: string };

export interface ChargeInput {
  providerRef: string;
  installmentNo: number;
  amountCop: number;
  idempotencyKey: string;
  simulate?: "aprobado" | "rechazado";
}

export type ChargeResult =
  | { status: "approved"; chargeRef: string }
  | { status: "rejected"; reason: string };

export interface PaymentProvider {
  readonly id: ProviderId;
  readonly label: string;
  /** true = ningún cargo es real (se muestra un aviso en el checkout). */
  readonly sandbox: boolean;
  /** true = el checkout puede ofrecer «simular aprobado / rechazado». Solo el mock. */
  readonly supportsSimulation: boolean;
  /**
   * true = la pasarela lleva el calendario de las cuotas siguientes y las cobra ella (llegan por
   * webhook o conciliación). Lotus no las cobra ni ofrece «cobrar siguiente cuota». El mock es false.
   */
  readonly managesSchedule: boolean;
  /** Crea la suscripción y cobra la cuota 1. */
  startSubscription(input: StartSubscriptionInput): Promise<StartSubscriptionResult>;
  /** Cobra una cuota posterior. Solo aplica si `managesSchedule` es false (el mock); con Mercado Pago lanza error. */
  chargeInstallment(input: ChargeInput): Promise<ChargeResult>;
  /** Detiene los cobros futuros. Debe ser idempotente. Lanza si la pasarela no confirma (el llamador reintenta). */
  cancelSubscription(providerRef: string): Promise<void>;
}
