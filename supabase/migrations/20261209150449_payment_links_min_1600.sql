-- El mínimo por cuota sube de $1.500 a $1.600 (mínimo de Mercado Pago Colombia).
-- La restricción nueva se crea NOT VALID a propósito: los links existentes con monto < 1600 no se
-- revalidan (no fallan ni se modifican), pero toda fila nueva o actualizada sí debe cumplirla.
alter table public.payment_links drop constraint payment_links_amount_range;
alter table public.payment_links
  add constraint payment_links_amount_range check (amount_cop between 1600 and 20000000) not valid;
