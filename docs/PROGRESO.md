# TRADELAB: progreso

Checklist por fase. Se actualiza al terminar cada tarea. Diseño y decisiones en
[`ARQUITECTURA.md`](ARQUITECTURA.md).

## Base de datos en producción (Supabase)

Archivos de `supabase/setup/` y si ya se aplicaron en el proyecto de Supabase:

- [x] `fase-1.sql`
- [x] `fase-2.sql`
- [ ] `fase-2b-sesiones.sql` (sesiones editables)

`instalar.sql` tiene todo junto: es solo para un proyecto nuevo y vacío.

## Puesta en marcha

- [x] Base instalada y primer admin pre-aprobado
- [x] Código en GitHub (`main`) e importado en Netlify (`tradelab-3ose.netlify.app`)
- [ ] Variables de entorno en Netlify + nuevo deploy
- [ ] Supabase Auth: Site URL, Redirect URLs y plantillas de email
- [ ] Primer registro como admin y segundo usuario desde otro dispositivo (checkpoint Fase 1)

## Fase 1: fundación ✅

- [x] Next.js 16 + Tailwind 4 + Supabase, `proxy.ts` con redirecciones
- [x] Migraciones de las tablas de Fases 1–3 con triggers, RLS, storage y datos de referencia
- [x] Acceso: ingresar, crear cuenta, recuperar, contraseña nueva, pendiente / desactivado
- [x] Layout con barra lateral, Inicio, Miembros
- [x] Configuración: perfil (foto 512 px WebP), cuentas, instrumentos y sesiones, usuarios (admin)
- [x] Tests db y unit
- [ ] Checkpoint con el grupo (ver Puesta en marcha)

## Fase 2: journal ✅ (falta confirmar pendientes)

- [x] Motor de cálculo en SQL (`recalculate_trade`) + espejo TS (`src/lib/journal/engine.ts`)
      con los mismos fixtures (`tests/fixtures/trade-cases.ts`), incluido el caso NQ del documento
- [x] `save_trade` transaccional (trade + ejecuciones + review + etiquetas)
- [x] Tabla del grupo: columnas completas, orden, filtros, búsqueda, paginación
- [x] Formulario: general, ejecuciones con vista previa en vivo, plan y riesgo, psicología,
      review, etiquetas (con alta en el momento)
- [x] Ficha: P&L por ejecución, review, etiquetas, capturas (pegar / arrastrar / subir)
- [x] Admin: edición de instrumentos (avisa cuántas operaciones recalcula)
- [x] Comisiones por cuenta, con reaplicación opcional a lo ya cargado
- [x] Sesiones editables por el admin; las operaciones con sesión automática se reasignan
- [x] Tests: long, short, parciales, comisiones, ticks, R, vuelta de posición, precisión, RLS
- [ ] Confirmar con el grupo: umbral de breakeven y horarios de las sesiones / kill zones

## Fase 3: importaciones

- [ ] Pedir un CSV real de cada plataforma que use el grupo
- [ ] Asistente: archivo → encabezados → vista previa → mapeo → instrumento → validación → duplicados → confirmar
- [ ] Adaptadores (genérico + uno por plataforma real); agrupar fills de plano a plano
- [ ] Historial y reversión de importaciones

## Fase 4: dashboard y analytics

- [ ] Métricas, gráficos, filtros, calendario, analytics por dimensión y psicología
- [ ] Tests de win rate, profit factor, expectancy, drawdown y rachas

## Fase 5: portafolio de acciones y cripto

- [ ] Decidir conexión (SnapTrade o directa) y proveedor de precios
- [ ] Modos composición / manual / conectado; el grupo ve solo porcentajes

## Fase 6: comunidad

- [ ] Feed, comentarios, reacciones, leaderboard (definir fórmula de consistencia)

## Fase 7: backtesting

- [ ] Backtests separados del real, condiciones y comparación

## Fase 8: analista IA

- [ ] Elegir proveedor; chat con funciones seguras; reportes

## Fase 9: publicación

- [ ] Auditoría de seguridad, pruebas de punta a punta, documentación final
