# LOTUS — Design System & Guía Astryx

> Flujo híbrido acordado: tú generas base en Astryx, yo integro lógica. Si Astryx no está disponible, yo construyo directo (estado actual).

## Tokens (blanco principal + morado secundario)
- **Colores:** fondo principal blanco `#FFFFFF`, morado secundario `#7C3AED`, morado oscuro `#5B21B6` / `#4C1D95`, tint morado claro `#F5F3FF` / `#EDE9FE`, tinta `#1E1B2E`, amber `#FFB020`, rose `#F04452`.
- **Radius:** 12px cards, 8px inputs, full pills.
- **Tipo:** Inter, 28px/800 KPIs, 14px/700 títulos cards, 13px tablas, 12px captions.
- **Sombras:** `shadow-sm` cards, `shadow-2xl` hero mock.

## Layout dashboard
`Sidebar 240px navy` (logo ◈ + negocio + nav: Resumen/Pagos/Links/Clientes/Payouts/Ajustes + badge "Modo simulado" + logout) + `Main` (topbar: saludo + buscador + toggle Día/Semana/Mes/Año; grid 4 KPIs; área 2/3 + donut 1/3; barras; tabla).

## Componentes
- **KPI card:** label gris 12px, valor 20px/800, sub 12px gris.
- **Chart card:** título 14px/700 + badge mint; altura 256px área, 176px donut, 176px barras.
- **Tabla:** header uppercase 11px slate, estados con pills (aprobada mint, pendiente amber, reembolso violeta, fallida roja), monto derecha bold.
- **Auth:** card blanca centrada, inputs `border-slate-200 focus:border-emerald + ring`, errores en `bg-red-50`.

## Prompt listo para Astryx
```
Fintech minimalista estilo Stripe+Linear. Fondo #F7F8FA, sidebar #0A1628, acento #00C389.
Landing hero navy con mock dashboard blanco. Login dividido (izq navy con stats, der card).
Dashboard: 4 KPI cards, AreaChart volumen, Pie métodos, Bar recibidas vs enviadas, tabla con pills de estado.
Todo en español es-CO, moneda COP sin decimales. Responsive: sidebar oculta en móvil.
```

## Accesibilidad mínima
- Contraste texto navy/blanco ≥4.5:1, foco visible emerald, labels en todos los inputs, botones ≥44px en móvil.
