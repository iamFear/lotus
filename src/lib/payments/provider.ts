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
}

export type StartSubscriptionResult =
  | { status: "approved"; /** id de la suscripción en el proveedor */ providerRef: string; /** id del primer cobro */ chargeRef: string }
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
  /** Crea la suscripción y cobra la cuota 1. */
  startSubscription(input: StartSubscriptionInput): Promise<StartSubscriptionResult>;
  /** Cobra una cuota posterior. En un proveedor real lo dispara la tarea programada de Lotus (o la pasarela y llega por webhook). */
  chargeInstallment(input: ChargeInput): Promise<ChargeResult>;
  /** Detiene los cobros futuros. Debe ser idempotente. */
  cancelSubscription(providerRef: string): Promise<void>;
}
