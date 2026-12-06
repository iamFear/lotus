import { cache } from "react";
import { getSupabaseAnon } from "@/lib/supabase/anon";
import { isFrequency, type Frequency, type LinkStatus } from "./model";

export interface PublicLink {
  slug: string;
  title: string;
  description: string | null;
  amountCop: number;
  frequency: Frequency;
  installments: number | null;
  totalCop: number | null;
  status: Exclude<LinkStatus, "archivado">;
  merchantName: string;
}

/** Slug válido (10 hex generados por la base). Evita consultas con basura. */
export function isWellFormedSlug(slug: unknown): slug is string {
  return typeof slug === "string" && /^[a-z0-9]{8,32}$/.test(slug);
}

/** Lee un link público por función de base de datos. null = no existe, está archivado o no hay base. */
export const loadPublicLink = cache(async (slug: string): Promise<PublicLink | null> => {
  if (!isWellFormedSlug(slug)) return null;
  const sb = getSupabaseAnon();
  if (!sb) return null;
  const { data, error } = await sb.rpc("get_public_link", { p_slug: slug });
  if (error || !data || data.length === 0) return null;
  const r = data[0] as {
    slug: string; title: string; description: string | null; amount_cop: number; frequency: string;
    installments: number | null; total_cop: number | null; status: string; merchant_name: string;
  };
  if (!isFrequency(r.frequency) || (r.status !== "activo" && r.status !== "pausado")) return null;
  return {
    slug: r.slug, title: r.title, description: r.description,
    amountCop: Number(r.amount_cop), frequency: r.frequency, installments: r.installments,
    totalCop: r.total_cop === null ? null : Number(r.total_cop),
    status: r.status, merchantName: r.merchant_name,
  };
});
