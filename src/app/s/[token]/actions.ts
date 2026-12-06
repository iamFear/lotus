"use server";

import { revalidatePath } from "next/cache";
import { cancelByToken } from "@/lib/checkout/manage";

export async function cancelMySubscriptionAction(token: string): Promise<void> {
  await cancelByToken(token);
  revalidatePath(`/s/${token}`);
}
