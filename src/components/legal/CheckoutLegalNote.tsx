import { LegalLinks } from "./LegalLinks";

/** Resumen junto a la casilla de aceptación (B-27 f): quién cobra y cómo cancelar. */
export function CheckoutLegalNote({ merchantName, gateway }: { merchantName: string; gateway: "mercadopago" | "mock" }) {
  return (
    <div className="rounded-xl bg-[#F5F3FF] p-3 text-sm text-slate-700">
      <p>
        <strong>Quién cobra:</strong>{" "}
        {gateway === "mercadopago"
          ? `Lotus, con su cuenta de Mercado Pago, por cuenta de ${merchantName}.`
          : `en este checkout de prueba no se cobra nada; la suscripción es con ${merchantName} a través de Lotus.`}
      </p>
      <p className="mt-1">
        <strong>Cómo cancelar:</strong> desde la página de tu suscripción (guárdala al terminar) o pidiéndoselo a {merchantName}.
        Cancelar detiene los cobros siguientes; lo ya cobrado no se reembolsa automáticamente.
      </p>
      <LegalLinks />
    </div>
  );
}
