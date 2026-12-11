"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cancelByToken } from "@/lib/checkout/manage";
import { isWellFormedToken } from "@/lib/payments/tokens";
import { guardRate } from "@/lib/security/guard";

export async function cancelMySubscriptionAction(token: string): Promise<void> {
  // B-27 (b): por IP y por token. Si se excede no se cancela: vuelve a la página con el aviso de «demasiados intentos»
  // y el pagador puede reintentar en unos minutos (el límite es holgado para uso humano).
  if (isWellFormedToken(token)) {
    const rate = await guardRate("manageCancel", { token });
    if (!rate.allowed) redirect(`/s/${token}?limite=1`);
  }
  await cancelByToken(token);
  revalidatePath(`/s/${token}`);
}
