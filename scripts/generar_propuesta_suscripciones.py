#!/usr/bin/env python3
"""Genera Lotus-Propuesta-Suscripciones.pdf (documento para el equipo de negocios).

Uso: python3 scripts/generar_propuesta_suscripciones.py  (requiere reportlab)
"""
from pathlib import Path

from reportlab.lib.colors import HexColor, white
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)

OUT = Path(__file__).resolve().parent.parent / "Lotus-Propuesta-Suscripciones.pdf"

PURPLE = HexColor("#7C3AED")
PURPLE_D = HexColor("#4C1D95")
TINT = HexColor("#F5F3FF")
TINT2 = HexColor("#EDE9FE")
INK = HexColor("#1E1B2E")
GREY = HexColor("#64748B")
AMBER_BG = HexColor("#FFF7E6")
AMBER = HexColor("#B26B00")
LINE = HexColor("#DDD6FE")

ss = getSampleStyleSheet()
sTitle = ParagraphStyle("T", parent=ss["Title"], fontName="Helvetica-Bold", fontSize=26, leading=31,
                        textColor=PURPLE_D, alignment=TA_LEFT, spaceAfter=4)
sSub = ParagraphStyle("Sub", parent=ss["BodyText"], fontSize=11, leading=15, textColor=GREY)
sH1 = ParagraphStyle("H1", parent=ss["Heading1"], fontName="Helvetica-Bold", fontSize=15, leading=19,
                     textColor=PURPLE_D, spaceBefore=12, spaceAfter=6)
sH2 = ParagraphStyle("H2", parent=ss["Heading2"], fontName="Helvetica-Bold", fontSize=11.5, leading=15,
                     textColor=PURPLE, spaceBefore=8, spaceAfter=3)
sBody = ParagraphStyle("B", parent=ss["BodyText"], fontSize=10, leading=14.5, textColor=INK, spaceAfter=4)
sBullet = ParagraphStyle("Bu", parent=sBody, leftIndent=14, bulletIndent=3, spaceAfter=2)
sSmall = ParagraphStyle("S", parent=sBody, fontSize=8.5, leading=11.5, textColor=GREY)
sCell = ParagraphStyle("C", parent=sBody, fontSize=9, leading=12, spaceAfter=0)
sCellB = ParagraphStyle("CB", parent=sCell, fontName="Helvetica-Bold")
sCellH = ParagraphStyle("CH", parent=sCell, fontName="Helvetica-Bold", textColor=white)
sCellR = ParagraphStyle("CR", parent=sCell, alignment=2)
sCellRB = ParagraphStyle("CRB", parent=sCellR, fontName="Helvetica-Bold")
sMock = ParagraphStyle("M", parent=sBody, fontSize=10, leading=15, textColor=INK, spaceAfter=0)

W = A4[0] - 36 * mm


def P(t, s=sBody):
    return Paragraph(t, s)


def bullets(items):
    return [Paragraph(i, sBullet, bulletText="•") for i in items]


def table(rows, widths, header=True, zebra=True, styles=None):
    data = []
    for r_i, row in enumerate(rows):
        cells = []
        for c in row:
            if isinstance(c, str):
                cells.append(P(c, sCellH if (header and r_i == 0) else sCell))
            else:
                cells.append(c)
        data.append(cells)
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    st = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
    ]
    if header:
        st.append(("BACKGROUND", (0, 0), (-1, 0), PURPLE))
    if zebra:
        for i in range(1 if header else 0, len(rows)):
            if (i % 2 == 0):
                st.append(("BACKGROUND", (0, i), (-1, i), TINT))
    if styles:
        st += styles
    t.setStyle(TableStyle(st))
    return t


def box(flowables, bg=TINT, border=PURPLE):
    t = Table([[flowables]], colWidths=[W])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), bg),
        ("LINEBEFORE", (0, 0), (0, -1), 3, border),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return t


def on_page(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(PURPLE)
    canvas.rect(0, A4[1] - 11 * mm, A4[0], 11 * mm, stroke=0, fill=1)
    canvas.setFillColor(white)
    canvas.setFont("Helvetica-Bold", 9.5)
    canvas.drawString(18 * mm, A4[1] - 7.2 * mm, "LOTUS  ·  Propuesta: suscripciones con tarjeta")
    canvas.setFont("Helvetica", 8)
    canvas.drawRightString(A4[0] - 18 * mm, A4[1] - 7.2 * mm, "Borrador para aprobación · Confidencial")
    canvas.setFillColor(GREY)
    canvas.setFont("Helvetica", 7.5)
    canvas.drawString(18 * mm, 10 * mm, "Lotus · 27 de noviembre de 2026")
    canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Página {doc.page}")
    canvas.restoreState()


def cop(n):
    return "$" + f"{n:,.0f}".replace(",", ".")


# ---------- ejemplo numérico ----------
CUOTA = 1_000_000
CUOTAS = 3
MP_PCT = 0.035  # supuesto ilustrativo, por confirmar con Mercado Pago
LOTUS_PCT, LOTUS_FIJO, IVA = 0.0299, 900, 0.19
mp_fee = round(CUOTA * MP_PCT)
lotus_fee = round(CUOTA * LOTUS_PCT) + LOTUS_FIJO
iva = round(lotus_fee * IVA)
neto = CUOTA - mp_fee - lotus_fee - iva

story = []

# ---------- portada / resumen ----------
story += [
    Spacer(1, 4 * mm),
    P("Lotus: suscripciones y pagos en cuotas con tarjeta", sTitle),
    P("Nuevo foco del producto · Qué es, cómo funciona, cómo gana dinero Lotus, riesgos y plan de trabajo", sSub),
    Spacer(1, 3 * mm),
    HRFlowable(width="100%", thickness=1.2, color=PURPLE),
    P("1 · Resumen", sH1),
    P("Lotus deja de ser principalmente un tablero de análisis y pasa a ser una <b>herramienta de cobro</b>: "
      "queremos ser <b>el Stripe colombiano</b>. Un negocio crea en minutos su propio plan de cobro con tarjeta "
      "(por ejemplo, <b>3 pagos mensuales de $1.000.000</b>), Lotus le entrega un <b>link de pago</b> que le explica "
      "todo a su cliente, y <b>Mercado Pago</b> realiza los cobros automáticos cada mes. Lotus recibe el dinero, "
      "descuenta sus comisiones y le paga al negocio, mostrando siempre cuánto se cobró, cuánto se descontó y por qué."),
    box([
        P("<b>Lo que pedimos aprobar</b>", sCellB),
        Spacer(1, 2),
        *bullets([
            "El nuevo foco: planes de suscripción y cuotas con tarjeta como funcionalidad principal.",
            "Mercado Pago como proveedor de cobros (reemplaza a Wompi en el plan anterior).",
            "Que el dinero entre a la cuenta de Lotus y Lotus le pague a cada negocio de forma manual al inicio.",
            "Construir y probar primero en <b>modo de pruebas</b> (sin dinero real) y salir con dinero real solo tras revisión legal.",
        ]),
    ]),
]

# ---------- problema ----------
story += [
    P("2 · El problema y la oportunidad", sH1),
    P("Cobrar en cuotas o de forma recurrente con tarjeta en Colombia es hoy engorroso para un negocio pequeño: "
      "requiere integraciones técnicas, perseguir al cliente cada mes o depender de transferencias manuales. "
      "Además, los procesadores de pago no explican con claridad cuánto le llega realmente al negocio después "
      "de comisiones e impuestos."),
    table([
        ["Para quién", "Ejemplo de uso"],
        ["Freelancers y consultores", "Mentoría trimestral: 3 cobros de $1.000.000, uno cada mes."],
        ["Hoteles boutique y turismo", "Reserva de temporada pagada en cuotas antes de la llegada."],
        ["Academias, gimnasios, servicios", "Membresía mensual sin fecha de fin hasta que el cliente cancele."],
        ["Comercio electrónico", "Producto de alto valor pagado en cuotas fijas con la tarjeta del cliente."],
    ], [W * 0.33, W * 0.67]),
    Spacer(1, 3),
    P("<b>Diferencial de Lotus:</b> configurar un plan es tan fácil como llenar un formulario de cuatro campos, "
      "el cliente final entiende exactamente qué va a pagar antes de poner su tarjeta, y el negocio ve en todo "
      "momento su neto explicado."),
]

# ---------- cómo funciona ----------
story += [
    PageBreak(),
    P("3 · Cómo funciona", sH1),
    table([
        ["Paso", "Quién", "Qué pasa"],
        ["1", "Negocio", "Crea un plan en Lotus: concepto, valor de cada cuota, número de cuotas (o sin fin) y "
                         "frecuencia (cada mes, cada 15 días, etc.). Ve una vista previa de lo que verá su cliente y "
                         "de cuánto recibirá."],
        ["2", "Lotus", "Registra el plan en Mercado Pago y genera un link para compartir por WhatsApp, correo o redes."],
        ["3", "Cliente final", "Abre el link: una página de Lotus le explica el plan. Pulsa «Suscribirme» y pone su "
                               "tarjeta en la página segura de Mercado Pago. Lotus nunca ve los datos de la tarjeta."],
        ["4", "Mercado Pago", "Cobra la primera cuota y las siguientes automáticamente en cada fecha, y reintenta si "
                              "un cobro falla. Avisa a Lotus de cada cobro."],
        ["5", "Lotus", "Registra cada cuota cobrada con su desglose: valor cobrado, comisión de Mercado Pago, "
                       "comisión de Lotus, IVA y neto para el negocio."],
        ["6", "Lotus", "El equipo de Lotus transfiere al negocio su saldo pendiente y lo marca como pagado. "
                       "El negocio ve el pago en su tablero."],
    ], [W * 0.08, W * 0.18, W * 0.74]),
    P("Lo que ve el cliente final al abrir el link", sH2),
    box([
        P("<b>Estudio Andrea Gómez</b> te invita a suscribirte", sMock),
        P("<font size=13><b>Mentoría trimestral</b></font>", sMock),
        Spacer(1, 3),
        P("<b>3 cobros de $1.000.000</b> · uno cada mes", sMock),
        P("Total a pagar: <b>$3.000.000</b>", sMock),
        P("Primer cobro: hoy, al suscribirte · Siguientes: el mismo día de cada mes", sMock),
        P("Pagas de forma segura en Mercado Pago · Puedes cancelar desde tu cuenta de Mercado Pago", sMock),
        Spacer(1, 4),
        P("<font color='#7C3AED'><b>[  Suscribirme  ]</b></font>", sMock),
    ], bg=white),
    P("Ejemplo ilustrativo. Mientras estemos en modo de pruebas, la página mostrará una etiqueta visible «Modo de pruebas».", sSmall),
    P("Lo que ve el negocio en Lotus", sH2),
    *bullets([
        "<b>Planes:</b> lista de sus planes, cuántos suscriptores activos tiene cada uno y cuánto se ha cobrado.",
        "<b>Suscriptores:</b> quién se suscribió, cuántas cuotas lleva y cuándo es el próximo cobro.",
        "<b>Saldo:</b> cobrado, comisiones (Mercado Pago, Lotus, IVA), neto, ya pagado y pendiente por pagar.",
        "<b>Tablero:</b> la vista de ingresos por día, semana, mes y año que ya existe, ahora con cobros reales.",
    ]),
]

# ---------- números ----------
story += [
    PageBreak(),
    P("4 · Ejemplo con números", sH1),
    P(f"Plan de <b>{CUOTAS} cuotas mensuales de {cop(CUOTA)}</b>. La comisión de Lotus usa la tarifa del plan Starter "
      f"del modelo de negocio (2,99 % + $900 por cobro) más IVA del 19 % sobre esa comisión."),
    table([
        ["Concepto", "Por cuota", f"Plan completo ({CUOTAS} cuotas)"],
        ["Valor cobrado al cliente", P(cop(CUOTA), sCellR), P(cop(CUOTA * CUOTAS), sCellR)],
        ["Comisión de Mercado Pago (supuesto 3,5 %, por confirmar)", P("−" + cop(mp_fee), sCellR), P("−" + cop(mp_fee * CUOTAS), sCellR)],
        ["Comisión de Lotus (2,99 % + $900)", P("−" + cop(lotus_fee), sCellR), P("−" + cop(lotus_fee * CUOTAS), sCellR)],
        ["IVA 19 % sobre la comisión de Lotus", P("−" + cop(iva), sCellR), P("−" + cop(iva * CUOTAS), sCellR)],
        [P("<b>Neto para el negocio</b>", sCell), P(cop(neto), sCellRB), P(cop(neto * CUOTAS), sCellRB)],
        [P("Ingreso para Lotus (sin IVA)", sCell), P(cop(lotus_fee), sCellR), P(cop(lotus_fee * CUOTAS), sCellR)],
    ], [W * 0.52, W * 0.20, W * 0.28],
        styles=[("BACKGROUND", (0, 5), (-1, 5), TINT2)]),
    P("La comisión de Mercado Pago es un <b>supuesto ilustrativo</b>: la tarifa real para suscripciones en Colombia debe "
      "confirmarse con Mercado Pago antes de fijar precios. En el producto se usará siempre la comisión real de cada cobro.", sSmall),

    P("5 · Cómo fluye el dinero y cómo gana Lotus", sH1),
    P("<b>Cliente final</b> (paga con tarjeta)  &gt;  <b>Mercado Pago</b> (cobra y descuenta su comisión)  &gt;  "
      "<b>cuenta de Lotus</b>  &gt;  Lotus descuenta su comisión e IVA  &gt;  <b>transferencia al negocio</b>."),
    *bullets([
        "Como el dinero pasa por la cuenta de Lotus, la comisión de Lotus se descuenta automáticamente de cada cuota "
        "antes de pagarle al negocio. No hay que facturarle ni perseguirlo.",
        "La comisión es <b>configurable por negocio</b>, lo que permite aplicar los planes Starter, Grow y Scale del "
        "modelo de negocio o acuerdos especiales.",
        "En la primera versión, los pagos a negocios se hacen <b>manualmente</b>: el equipo de Lotus ve el saldo de cada "
        "negocio, hace la transferencia (Bancolombia, Nequi, etc.) y la registra en un panel interno con su referencia. "
        "Todo queda trazable.",
    ]),
    P("Reembolsos y contracargos", sH2),
    P("Si una cuota ya cobrada se reembolsa o el titular de la tarjeta la desconoce (contracargo), <b>el neto de esa "
      "cuota se descuenta del saldo del negocio</b>, aunque ya se le haya pagado. Si el saldo queda negativo, se compensa "
      "con las cuotas siguientes. Lotus conserva su comisión."),
]

# ---------- alcance ----------
story += [
    PageBreak(),
    P("6 · Qué incluye la primera versión", sH1),
    table([
        ["Incluye", "No incluye todavía"],
        [P("Crear, ver, pausar y archivar planes en pesos colombianos (COP)", sCell),
         P("Dinero real (hasta completar la revisión legal)", sCell)],
        [P("Cuotas fijas (ej. 3) o suscripción sin fin; frecuencia en meses o días", sCell),
         P("Pagos automáticos a negocios por transferencia programada", sCell)],
        [P("Link compartible y página explicativa para el cliente final", sCell),
         P("Formulario de tarjeta dentro de la página de Lotus (segunda versión)", sCell)],
        [P("Cobro con tarjeta en la página segura de Mercado Pago", sCell),
         P("Cuotas de valores distintos, periodos de prueba, prorrateos", sCell)],
        [P("Registro de cada cuota con su desglose y neto", sCell),
         P("Dólares (USD), facturación electrónica DIAN, retenciones", sCell)],
        [P("Saldo del negocio y panel interno de pagos manuales", sCell),
         P("PSE, Nequi u otros medios distintos a tarjeta", sCell)],
        [P("Cuentas reales con usuario y contraseña, datos separados por negocio", sCell),
         P("API pública para desarrolladores y varios usuarios por negocio", sCell)],
    ], [W * 0.5, W * 0.5]),

    P("7 · Riesgos y cómo los manejamos", sH1),
    table([
        ["Riesgo", "Por qué importa", "Cómo lo manejamos"],
        [P("<b>Regulación (el más importante)</b>", sCell),
         P("Recibir dinero de terceros para pagárselo después probablemente encaja en la figura regulada de "
           "agregador o recaudador de pagos en Colombia.", sCell),
         P("Construir y probar sin dinero real. <b>Revisión legal y aprobación explícita antes de procesar dinero "
           "real.</b> Si la revisión lo exige, se puede cambiar a que cada negocio conecte su propia cuenta.", sCell)],
        [P("Cliente final sin cuenta de Mercado Pago", sCell),
         P("Si Mercado Pago le pide iniciar sesión, algunos clientes podrían abandonar el pago.", sCell),
         P("Es lo primero que verificaremos en pruebas. Si ocurre, Lotus crea la suscripción directamente desde su "
           "página para permitir pagar sin cuenta.", sCell)],
        [P("Dependencia de Mercado Pago", sCell),
         P("Tarifas, reglas y disponibilidad las fija un tercero.", sCell),
         P("Diseño que permite añadir otros proveedores más adelante; confirmar tarifas y condiciones antes de lanzar.", sCell)],
        [P("Pagos manuales no escalan", sCell),
         P("Con muchos negocios, transferir a mano consume tiempo y es propenso a errores.", sCell),
         P("Panel con saldos y registro de cada transferencia; automatizar tras el piloto.", sCell)],
        [P("Reembolsos y fraude", sCell),
         P("Un contracargo después de pagar al negocio deja saldo negativo.", sCell),
         P("Descuento automático del saldo y compensación con cuotas futuras; seguimiento de negocios con saldo negativo.", sCell)],
    ], [W * 0.22, W * 0.34, W * 0.44]),
]

# ---------- plan ----------
story += [
    PageBreak(),
    P("8 · Plan de trabajo", sH1),
    P("Estimaciones orientativas en días hábiles para una persona de desarrollo. Cada etapa termina con una demostración."),
    table([
        ["Etapa", "Resultado que se puede demostrar", "Duración estimada"],
        [P("<b>1 · Cuentas reales</b>", sCell),
         P("Registro e inicio de sesión reales; cada negocio ve solo sus datos desde cualquier navegador.", sCell),
         P("4–5 días", sCell)],
        [P("<b>2 · Planes y link de pago (modo de pruebas)</b>", sCell),
         P("Un negocio crea «3 cuotas de $1.000.000», comparte el link, un cliente de prueba se suscribe con una tarjeta "
           "de prueba y la cuota aparece una sola vez en el tablero del negocio correcto.", sCell),
         P("6–8 días", sCell)],
        [P("<b>3 · Saldos y pagos manuales</b>", sCell),
         P("El negocio ve su saldo con el desglose completo; el equipo de Lotus registra una transferencia y el saldo baja. "
           "Reembolsos descuentan del saldo.", sCell),
         P("3–4 días", sCell)],
        [P("<b>4 · Ajustes del tablero</b>", sCell),
         P("Gráficos que cuadran con los totales, uso cómodo en celular y textos que describen lo que existe hoy.", sCell),
         P("3–4 días", sCell)],
        [P("<b>5 · Piloto con dinero real</b>", sCell),
         P("Pocos negocios reales cobrando a clientes reales.", sCell),
         P("Solo tras la revisión legal y aprobación", sCell)],
    ], [W * 0.27, W * 0.53, W * 0.20]),

    P("9 · Decisiones tomadas", sH1),
    table([
        ["Tema", "Decisión"],
        ["Funcionalidad principal", "Planes de suscripción y cuotas con tarjeta, con link de pago explicativo."],
        ["Proveedor de cobros", "Mercado Pago, con los cobros en su página segura (Lotus no maneja tarjetas)."],
        ["Cuenta que recibe el dinero", "La cuenta de Mercado Pago de Lotus."],
        ["Pago a los negocios", "Manual, registrado en un panel interno de Lotus."],
        ["Comisión de Lotus", "Configurable por negocio; por defecto 2,99 % + $900 por cobro, más IVA del 19 %."],
        ["Reembolsos y contracargos", "Se descuenta el neto de la cuota del saldo del negocio; Lotus conserva su comisión."],
        ["Impuestos en esta versión", "Se muestra el IVA sobre la comisión de Lotus; las retenciones quedan para después."],
    ], [W * 0.3, W * 0.7]),

    KeepTogether([
        P("10 · Lo que necesitamos del equipo de negocios", sH1),
        *bullets([
            "<b>Aprobar o ajustar</b> el nuevo foco y las decisiones de la sección 9.",
            "<b>Revisión legal</b> del modelo en el que Lotus recibe el dinero y luego paga a los negocios: responsable y fecha.",
            "<b>Tarifas:</b> confirmar con Mercado Pago su comisión real para suscripciones y validar la comisión de Lotus.",
            "<b>Cuenta de Mercado Pago de Lotus:</b> quién la abre y administra (necesaria para las credenciales de prueba).",
            "<b>Operación de pagos:</b> quién hará las transferencias a los negocios y cada cuánto (por ejemplo, semanal).",
            "<b>Negocios piloto:</b> 3 a 5 negocios (freelancers u hoteles) dispuestos a probar en modo de pruebas.",
        ]),
    ]),
]

doc = SimpleDocTemplate(str(OUT), pagesize=A4, topMargin=18 * mm, bottomMargin=17 * mm,
                        leftMargin=18 * mm, rightMargin=18 * mm,
                        title="Lotus - Propuesta: suscripciones con tarjeta", author="Lotus")
doc.build(story, onFirstPage=on_page, onLaterPages=on_page)
print(OUT)
