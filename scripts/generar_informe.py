#!/usr/bin/env python3
"""Genera Lotus-Informe-Ejecutivo.pdf"""
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, HRFlowable
from reportlab.lib.enums import TA_LEFT, TA_JUSTIFY

OUT = "/Users/ibrejcha/Documents/Lotus/Lotus-Informe-Ejecutivo-para-equipo.pdf"

NAVY = HexColor("#0A1628")
EMERALD = HexColor("#00C389")
EMERALD_D = HexColor("#00885E")
GREY = HexColor("#64748B")
LIGHT = HexColor("#F1F5F9")

styles = getSampleStyleSheet()
sTitle = ParagraphStyle("Title2", parent=styles["Title"], textColor=NAVY, fontSize=26, leading=30, alignment=TA_LEFT)
sH1 = ParagraphStyle("H1", parent=styles["Heading1"], textColor=NAVY, fontSize=15, leading=19, spaceBefore=14, spaceAfter=6)
sH2 = ParagraphStyle("H2", parent=styles["Heading2"], textColor=EMERALD_D, fontSize=12, leading=15, spaceBefore=10, spaceAfter=4)
sBody = ParagraphStyle("Body2", parent=styles["BodyText"], fontSize=9.5, leading=13.5, alignment=TA_JUSTIFY, textColor=HexColor("#1E293B"))
sBullet = ParagraphStyle("Bullet2", parent=sBody, leftIndent=14, bulletIndent=4, spaceBefore=2)
sSmall = ParagraphStyle("Small", parent=styles["BodyText"], fontSize=8.5, leading=11, textColor=GREY)
sCell = ParagraphStyle("Cell", parent=styles["BodyText"], fontSize=8, leading=10)
sCellH = ParagraphStyle("CellH", parent=sCell, textColor=HexColor("#FFFFFF"), fontName="Helvetica-Bold")

def header(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.rect(0, A4[1]-14*mm, A4[0], 14*mm, stroke=0, fill=1)
    canvas.setFillColor(HexColor("#FFFFFF"))
    canvas.setFont("Helvetica-Bold", 10)
    canvas.drawString(15*mm, A4[1]-9*mm, "LOTUS  —  Informe ejecutivo para equipo")
    canvas.setFont("Helvetica", 8)
    canvas.drawRightString(A4[0]-15*mm, A4[1]-9*mm, "Colombia · Nov 2026 · Confidencial")
    canvas.restoreState()

def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(GREY)
    canvas.drawCentredString(A4[0]/2, 12*mm, f"Lotus · MVP simulado sin pagos reales · Página {doc.page}")
    canvas.restoreState()

doc = SimpleDocTemplate(OUT, pagesize=A4, topMargin=20*mm, bottomMargin=15*mm, leftMargin=15*mm, rightMargin=15*mm,
                        title="Lotus - Informe ejecutivo", author="Lotus")
story = []

story.append(Paragraph("Lotus: el Stripe colombiano", sTitle))
story.append(Paragraph("Conclusiones de investigación + propuesta de negocio y tecnología · Versión para discutir con el equipo", sSmall))
story.append(Spacer(1, 3*mm))
story.append(HRFlowable(width="100%", thickness=1, color=EMERALD))
story.append(Paragraph("1 · Resumen ejecutivo (TL;DR)", sH1))
story.append(Paragraph("Colombia no necesita otro botón de PSE. Necesita un <b>Stripe colombiano</b>: developer experience de primera + cobertura local real (PSE, Nequi, Bre-B, tarjetas internacionales, efectivo) + desembolso T+1 sin enredos de retenciones. Stripe no opera en Colombia; Wompi, Bold, MercadoPago y PayU ganan por distribución bancaria pero pierden en DX, analytics y onboarding para freelancers y hoteles. La ventana es ahora: <b>Bre-B interoperable del Banco de la República (2025-2026)</b>, +20M usuarios Nequi, boom de turismo receptivo y freelancers exportadores. Propuesta: empezar como <b>SaaS freemium + take rate futuro</b> sobre rieles existentes (Wompi sandbox + LLC vía Atlas para USD), MVP simulado en <b>Next.js + Supabase</b> con login real y 12 meses de datos ficticios.", sBody))

story.append(Paragraph("2 · Stack tecnológico recomendado", sH1))
story.append(Paragraph("Decisión del equipo: <b>Next.js 14 + Supabase + Vercel (híbrido con Astryx para UI)</b>.", sBody))
story.append(Paragraph("Etapa A — MVP simulado (actual, 2-3 semanas): Next.js App Router + TypeScript + Tailwind + shadcn-style + Recharts. Auth email/password con Supabase Auth (fallback local demo). Postgres con RLS. Seed determinista de ~1.800 transacciones 12 meses. Deploy Vercel + Supabase Cloud. Objetivo: validar UX del dashboard.", sBullet, bulletText="•"))
story.append(Paragraph("Etapa B — Beta conectada (2-3 meses): mismo stack + Wompi API sandbox para PSE/Nequi test + Stripe Atlas para cobro USD internacional. Webhooks firmados + cola (Inngest/Trigger.dev). Facturación electrónica DIAN vía Alegra/Siigo API.", sBullet, bulletText="•"))
story.append(Paragraph("Etapa C — Producción agregador (12-18 meses): separar backend a NestJS + Postgres + Redis + adquirencia propia. Requiere S.A.S., cuenta agregadora, cumplimiento Superfinanciera, PCI-DSS L1, SARLAFT y oficial de cumplimiento. No hacerlo ahora.", sBullet, bulletText="•"))
story.append(Paragraph("Descartados: MERN puro (más DevOps), Firebase (lock-in y queries pobres para analytics), NestJS desde día 1 (overkill para simular).", sBody))

story.append(Paragraph("3 · Competidores (tarifas públicas oct-nov 2026)", sH1))
data = [
    [Paragraph("<b>Pasarela</b>", sCellH), Paragraph("<b>Tarifa online</b>", sCellH), Paragraph("<b>Desembolso</b>", sCellH), Paragraph("<b>Pro / Contra</b>", sCellH)],
    [Paragraph("Wompi (Bancolombia)", sCell), Paragraph("2,65% + $700 + IVA. QR 1%", sCell), Paragraph("Día hábil siguiente", sCell), Paragraph("Pro: confianza banco, sin recargo intl. Contra: dashboard básico.", sCell)],
    [Paragraph("Bold", sCell), Paragraph("2,99%+$900 Visa/MC; 3,29% otras; PSE 2,89%+$900", sCell), Paragraph("Día siguiente en Cuenta Bold; instantáneo 3,59%", sCell), Paragraph("Pro: mejor onboarding pyme + datáfono. Contra: obliga Cuenta Bold, +1% intl.", sCell)],
    [Paragraph("MercadoPago CO", sCell), Paragraph("3,29%+$800 instant.; 2,79%+$800 a 14 días", sCell), Paragraph("Instantáneo / 7 / 14 días", sCell), Paragraph("Pro: conversión alta, link sin web. Contra: caro si quieres plata ya.", sCell)],
    [Paragraph("PayU / Rapyd", sCell), Paragraph("3,29% + $300 + IVA", sCell), Paragraph("~3 días hábiles", sCell), Paragraph("Pro: enterprise/antifraude. Contra: docs viejas, nada startup-friendly.", sCell)],
    [Paragraph("ePayco / Davipay", sCell), Paragraph("2,64%+$690 con Davivienda; si no 3,29%+$700", sCell), Paragraph("24-72h", sCell), Paragraph("Pro: barato con Davivienda. Contra: UX 2015, PSE <$60k cuesta $2.000.", sCell)],
    [Paragraph("Stripe", sCell), Paragraph("No opera en CO. Solo BR/MX en Latam", sCell), Paragraph("N/A", sCell), Paragraph("Workaround LLC Delaware: 5,4%+$0.30 + $500 Atlas + doble contador.", sCell)],
]
t = Table(data, colWidths=[32*mm, 42*mm, 36*mm, 60*mm])
t.setStyle(TableStyle([
    ("BACKGROUND", (0,0), (-1,0), NAVY),
    ("TEXTCOLOR", (0,0), (-1,0), HexColor("#FFFFFF")),
    ("GRID", (0,0), (-1,-1), 0.5, HexColor("#CBD5E1")),
    ("ROWBACKGROUNDS", (0,1), (-1,-1), [HexColor("#FFFFFF"), HexColor("#F8FAFC")]),
    ("VALIGN", (0,0), (-1,-1), "TOP"),
    ("TOPPADDING", (0,0), (-1,-1), 4),
    ("BOTTOMPADDING", (0,0), (-1,-1), 4),
    ("LEFTPADDING", (0,0), (-1,-1), 4),
    ("RIGHTPADDING", (0,0), (-1,-1), 4),
]))
story.append(t)
story.append(Paragraph("Fuente: páginas oficiales de tarifas consultadas oct-nov 2026 + comparadores (Mentora, Orbitlab, Zeroazul, Dardo Studio). Verificar el día de la firma: cambian sin aviso. Más IVA 19% sobre comisión + retenciones de ley.", sSmall))

story.append(Paragraph("4 · Patrones UI/UX + guía de diseño Lotus (lista para Astryx)", sH1))
story.append(Paragraph("Patrones que se repiten y debemos copiar:", sBody))
story.append(Paragraph("Dashboard estilo Stripe: sidebar izquierda oscura, topbar con búsqueda + botón 'Nuevo cobro', KPIs (volumen, neto, aprobación, ticket), gráfico de área principal + tabla de transacciones con estados.", sBullet, bulletText="•"))
story.append(Paragraph("Onboarding KYC progresivo: deja entrar con email y pide RUT/Cámara solo al retirar. Wompi/Bold lo hacen bien; PayU no.", sBullet, bulletText="•"))
story.append(Paragraph("Checkout en 1 paso: tabs Tarjeta / PSE (selector banco) / Nequi push / Bre-B QR. Link/QR para WhatsApp: el 70% de freelancers y hoteles pequeños cobra sin web.", sBullet, bulletText="•"))
story.append(Paragraph("Sistema Lotus: fondo #F7F8FA, cards blancas radio 12, sidebar #0A1628 navy, acento Emerald #00C389, alerta #FFB020, error #F04452. Tipografía Inter (13px tablas, 28px KPIs). Evitar morado Wompi y amarillo Bold para diferenciarse.", sBody))

story.append(Paragraph("5 · ICP (Ideal Customer Profile)", sH1))
story.append(Paragraph("<b>1. Freelancer exportador (25-35, Bogotá/Medellín):</b> cobra USD 500-3.000 a USA/EU. Dolor: PayPal 5,4% + mala TRM, LLC compleja. Quiere link en USD que le caiga en Nequi.", sBullet, bulletText="•"))
story.append(Paragraph("<b>2. Hotel boutique / turismo (Cartagena, Santa Marta, Eje):</b> 10-40 habitaciones, 60% cliente extranjero. Dolor: datáfono + Booking 15%. Quiere pre-autorización, no-show y link multi-moneda.", sBullet, bulletText="•"))
story.append(Paragraph("<b>3. E-commerce Shopify/Woo (ticket $80k-$400k):</b> dolor: conciliación de retenciones (renta 1,5% + IVA 15% + ICA) incomprensible.", sBullet, bulletText="•"))
story.append(Paragraph("Empezar por 1 y 2: ignorados por Wompi (foco retail) y MercadoPago (foco marketplace).", sBody))

story.append(Paragraph("6 · Por qué no existe un 'Stripe' para freelancers y hoteles en Colombia", sH1))
story.append(Paragraph("<b>Fragmentación:</b> USA es 90% tarjeta. CO es PSE (~32% ecom) + tarjetas (bancarización ~30%) + Nequi/Daviplata + Efecty/Baloto + Bre-B. Integrar todo es caro.", sBullet, bulletText="1."))
story.append(Paragraph("<b>Fiscalidad confusa:</b> IVA 19% sobre la comisión + retenciones que reducen lo consignado (ej. venta $150k tarjeta: ~$6.230 comisión con IVA + ~$6.005 retenciones = llegan ~$137k). Ningún dashboard lo explica.", sBullet, bulletText="2."))
story.append(Paragraph("<b>KYC bancario:</b> agregación pide RUT, Cámara e historial. Un freelancer sin empresa queda fuera; en USA abres con EIN en 10 min.", sBullet, bulletText="3."))
story.append(Paragraph("<b>Desembolsos T+1 / 72h:</b> nadie adelanta fondos como Stripe Instant Payouts. Para un hotel con tarifa $1M, esperar mata flujo.", sBullet, bulletText="4."))
story.append(Paragraph("<b>DX pobre:</b> docs desactualizadas, SDKs sin TypeScript, sandboxes inútiles. Los devs prefieren montar LLC antes que integrar PayU.", sBullet, bulletText="5."))

story.append(Paragraph("7 · Modelo de negocio: Freemium SaaS (decisión del equipo)", sH1))
story.append(Paragraph("No pelear solo por basis points contra Bancolombia. Cobrar por software: <b>Starter $0</b> (50 tx/mes, dashboard 12 meses, 1 link, fee 2,99%+$900 cuando haya procesador real; $0 en MVP simulado). <b>Grow $49k COP/mes</b> (ilimitado, payouts instantáneos +1%, facturación DIAN, suscripciones, multi-usuario, API keys). <b>Scale 1,2% + custom</b> (hoteles/cadenas, split payments, conciliación multi-sede, SLA). Extras: FX markup 1,5% USD→COP, adelanto de payouts, add-on contable $99k/mes con certificado de retenciones. Objetivo: CAC &lt;$120k vía SEO dev + agencias Shopify; LTV &gt;$1,2M con churn &lt;4%. 1.000 Grow = $49M MRR sin contar take rate.", sBody))

story.append(Paragraph("8 · Viabilidad y oportunidad (lente YC)", sH1))
story.append(Paragraph("TAM: ecom CO ~$10-12B (2025) + 6,6M visitantes + ~200k freelancers exportando. SAM pyme digital ~$1,8B. SOM 0,5% = $9M TPV año 2 ≈ $270k net take. Moat: abstracción PSE/Bre-B + ledger de retenciones DIAN + red de links WhatsApp + datos de riesgo local. Riesgos: capital regulatorio, fraude PSE, dependencia de rieles bancarios. Mitigación: empezar como facilitador SaaS sobre Wompi, no como adquirente. Why now: Bre-B obligatorio, Nequi +20M, turismo +40%, cuentas en dólares más fáciles. Veredicto: <b>viable como wedge SaaS; no intentar ser banco el día 1</b>.", sBody))

story.append(Paragraph("9 · MVP actual: alcance funcional", sH1))
story.append(Paragraph("Login real y funcional por cliente (email/password, con fallback local demo + Supabase listo para producción). Si la cuenta no existe, se ofrece crearla. Almacenamiento de transacciones recibidas/enviadas de los últimos 12 meses (seed ficticio determinista por usuario). Dashboard con KPIs, gráfico de área, donut por método, barras recibidas vs enviadas y tabla con buscador. Filtros por día / semana / mes / año que recalculan todo. Datos ficticios generados para 2026. Credencial demo: demo@lotus.co / lotus123.", sBody))
story.append(Paragraph("Cómo correrlo: 1) npm install  2) npm run dev  3) abrir http://localhost:3000  4) entrar con demo o crear cuenta. Para producción Supabase: copiar .env.example a .env.local, pegar URL + anon key, ejecutar supabase/schema.sql en SQL Editor.", sBody))

story.append(Paragraph("10 · Plan de sprints validado y siguientes pasos", sH1))
story.append(Paragraph("Sprint 0 — Setup: Next.js + Tailwind + Supabase client + Vercel + schema. Hecho. Sprint 1 — Auth real: login/registro con validación y RLS. Hecho (modo local + schema prod). Sprint 2 — Data 12 meses: seed + API de agregación. Hecho. Sprint 3 — Dashboard y gráficos con filtros. Hecho. Sprint 4 — Polish demo + deploy + informe PDF. En curso. Siguiente (requiere decisión): conectar Supabase real (5 min), deploy en Vercel, luego beta con Wompi sandbox + facturación DIAN.", sBody))
story.append(Paragraph("Acuerdos pendientes con el equipo: 1) ¿Creamos proyecto Supabase hoy o seguimos en local? 2) ¿Dominio y nombre comercial definitivos? 3) ¿Priorizamos link WhatsApp o API primero para la beta? 4) ¿Quién lleva cumplimiento/DIAN?", sBody))

story.append(Spacer(1, 5*mm))
story.append(HRFlowable(width="100%", thickness=1, color=EMERALD))
story.append(Paragraph("Anexo: credenciales y rutas — demo@lotus.co / lotus123 · Rutas: / (landing) · /login · /register · /dashboard · Archivos: src/lib/demo.ts (auth+seed), src/app/dashboard/page.tsx, supabase/schema.sql, .env.example. Contacto build: repo local /Users/ibrejcha/Documents/Lotus.", sSmall))

doc.build(story, onFirstPage=lambda c,d: (header(c,d), footer(c,d)), onLaterPages=lambda c,d: (header(c,d), footer(c,d)))
print(f"OK -> {OUT}")
