> Documento original de requerimientos del grupo (10/12/2026). Las decisiones tomadas después, los cambios (por ejemplo el portafolio de acciones como Fase 5) y los puntos pendientes están en [ARQUITECTURA.md](ARQUITECTURA.md), que manda sobre este documento cuando difieren.

# PROYECTO: TRADELAB — PRIVATE FUTURES TRADING JOURNAL

## 1. TU ROL

Actuá como un equipo senior compuesto por:

- Software Architect.
- Senior Full-Stack Developer.
- UI/UX Designer especializado en plataformas financieras.
- Quantitative Trading Analyst.
- Database Engineer.
- QA Engineer.

Tu objetivo es diseñar y desarrollar una aplicación web profesional llamada provisionalmente **TRADELAB**.

No quiero una landing page, una demo visual ni un dashboard estático. Quiero un software funcional, con base de datos real, autenticación, cálculos financieros correctos, gráficos interactivos y funcionalidades utilizables.

La plataforma será de uso privado para un grupo de entre 5 y 10 traders que operan principalmente futuros.

La referencia funcional es TradeZella, pero quiero una solución propia, personalizable y que podamos ampliar con el tiempo.

No copies su identidad visual. Diseñá una identidad propia.

---

# 2. OBJETIVO GENERAL

Construir un Trading Journal colaborativo que permita:

1. Registrar todas nuestras operaciones.
2. Importar operaciones desde archivos CSV.
3. Analizar individualmente el rendimiento de cada trader.
4. Consultar las estadísticas globales del grupo.
5. Comparar estrategias y setups.
6. Realizar backtesting y estudiar resultados históricos.
7. Analizar errores operativos y psicológicos.
8. Compartir operaciones y comentarios.
9. Utilizar inteligencia artificial para detectar patrones y oportunidades de mejora.

Todos los usuarios podrán visualizar las operaciones y estadísticas de los demás.

Cada operación debe identificar claramente quién la realizó.

La aplicación debe ser multiusuario desde su arquitectura inicial.

---

# 3. TECNOLOGÍAS

Utilizá preferentemente:

- Next.js.
- TypeScript.
- React.
- Tailwind CSS.
- Supabase.
- PostgreSQL.
- Supabase Auth.
- Supabase Storage.
- Recharts para visualizaciones.
- Vercel para deployment.

Utilizá una arquitectura modular, código limpio y componentes reutilizables.

La base de datos debe ser persistente. No guardar los datos principales exclusivamente en localStorage.

Implementá Row Level Security (RLS), autenticación segura y permisos apropiados.

No almacenar claves API privadas en el frontend.

Si alguna integración requiere servicios externos, prepará la arquitectura para incorporarlos posteriormente.

---

# 4. DISEÑO Y EXPERIENCIA DE USUARIO

Quiero una interfaz moderna, profesional y minimalista.

Inspiración visual:
- TradeZella.
- TradingView.
- Linear.
- Plataformas profesionales de análisis financiero.

Características:

- Dark mode como diseño principal.
- Fondo negro, gris oscuro y superficies diferenciadas.
- Verde para resultados positivos.
- Rojo para resultados negativos.
- Tipografía moderna y legible.
- Gráficos claros.
- Tablas profesionales.
- Navegación lateral.
- Animaciones sutiles.
- Responsive para computadora, tablet y móvil.

No quiero una interfaz sobrecargada.

Priorizar información importante, legibilidad y velocidad.

Nombre provisional: TRADELAB.

Crear un logotipo tipográfico sencillo y una identidad visual consistente.

---

# 5. AUTENTICACIÓN Y USUARIOS

Implementar un sistema de login y registro.

Cada usuario tendrá:

- Nombre.
- Username.
- Email.
- Foto de perfil.
- Fecha de incorporación.
- Zona horaria.
- Preferencias de visualización.
- Moneda de referencia.

Roles:

ADMIN:
- Administrar usuarios.
- Invitar usuarios.
- Eliminar o desactivar usuarios.
- Gestionar instrumentos.
- Gestionar estrategias.
- Administrar configuraciones.
- Consultar todas las estadísticas.

MEMBER:
- Registrar operaciones.
- Editar sus propias operaciones.
- Importar sus propios archivos.
- Consultar todas las operaciones del grupo.
- Comentar y reaccionar.
- Consultar estadísticas individuales y grupales.

La aplicación será compartida: todos los miembros podrán visualizar las operaciones de los demás.

Las modificaciones de operaciones ajenas estarán restringidas al administrador.

Preparar invitaciones privadas para incorporar nuevos miembros.

---

# 6. MÓDULO DASHBOARD

Crear un dashboard principal con información actualizada automáticamente.

Mostrar:

MÉTRICAS GENERALES:
- Total Net P&L.
- Gross P&L.
- Win Rate.
- Total Trades.
- Winning Trades.
- Losing Trades.
- Break-even Trades.
- Profit Factor.
- Average Win.
- Average Loss.
- Average R.
- Expectancy.
- Maximum Drawdown.
- Best Trade.
- Worst Trade.

GRÁFICOS:

1. Equity Curve.
2. P&L diario.
3. P&L semanal.
4. P&L mensual.
5. Distribución de ganancias y pérdidas.
6. Calendario de rendimiento.
7. Comparación de rendimiento entre traders.

FILTROS:

- Hoy.
- Últimos 7 días.
- Últimos 30 días.
- Mes actual.
- Mes anterior.
- Año actual.
- Rango personalizado.
- Usuario.
- Instrumento.
- Estrategia.

Todas las estadísticas deben actualizarse cuando se agreguen, editen o eliminen operaciones.

Incluir una sección de actividad reciente.

No mostrar datos ficticios como si fueran datos reales.

---

# 7. TRADE JOURNAL

Este es uno de los módulos más importantes.

Crear una tabla profesional con todas las operaciones del grupo.

Columnas:

- Fecha.
- Usuario.
- Instrumento.
- Dirección.
- Estrategia.
- Sesión.
- Hora de entrada.
- Hora de salida.
- Cantidad de contratos.
- Precio promedio de entrada.
- Precio promedio de salida.
- Stop Loss.
- Take Profit.
- Gross P&L.
- Comisiones.
- Net P&L.
- Resultado en R.
- Duración.
- Resultado: Win / Loss / BE.

Permitir ordenar, filtrar y buscar.

Al hacer clic sobre una operación, abrir una ficha completa.

## Registro manual

Crear un formulario para agregar operaciones.

Campos:

INFORMACIÓN GENERAL:
- Instrumento.
- Fecha.
- Hora.
- Long / Short.
- Estrategia.
- Setup.
- Sesión de trading.
- Timeframe.
- Trader responsable.

DATOS DE LA OPERACIÓN:
- Precio de entrada.
- Precio de salida.
- Cantidad de contratos.
- Stop Loss.
- Take Profit.
- Comisiones.
- Slippage.
- Riesgo inicial en USD.
- Resultado.

PERFORMANCE:
- Resultado bruto.
- Resultado neto.
- Puntos obtenidos.
- Ticks obtenidos.
- R múltiple.
- Duración.

PSICOLOGÍA:
- Estado emocional antes de operar.
- Estado emocional durante la operación.
- Estado emocional posterior.
- Nivel de confianza.
- ¿Respeté mi plan?
- ¿Moví el Stop Loss?
- ¿Cerré anticipadamente?
- ¿Entré por FOMO?
- ¿Hice revenge trading?

REVIEW:
- Motivo de entrada.
- Justificación del setup.
- Motivo de salida.
- Errores cometidos.
- Lecciones aprendidas.
- Comentarios personales.

Permitir adjuntar capturas de TradingView.

## Operaciones parciales

MUY IMPORTANTE:

El sistema debe admitir múltiples ejecuciones dentro de una misma operación.

Ejemplo:

NQ LONG:
- Primera entrada: 1 contrato a 21.000.
- Segunda entrada: 1 contrato a 21.010.
- Primera salida: 1 contrato a 21.050.
- Segunda salida: 1 contrato a 21.070.

Calcular correctamente:
- Precio promedio ponderado.
- Cantidad total.
- P&L de cada ejecución.
- P&L total.
- Comisiones.
- Resultado neto.
- R múltiple.

No asumir que una operación tiene solamente una entrada y una salida.

Permitir editar ejecuciones y recalcular el resultado completo.

---

# 8. INSTRUMENTOS Y CÁLCULOS DE FUTUROS

Crear una base de datos de instrumentos configurable.

Incluir inicialmente:

- ES.
- MES.
- NQ.
- MNQ.
- YM.
- MYM.
- RTY.
- M2K.
- CL.
- GC.

Cada instrumento debe tener:
- Nombre.
- Símbolo.
- Exchange.
- Tamaño del contrato.
- Tick size.
- Tick value.
- Multiplicador.
- Moneda.
- Comisión configurable.

No asumir que todos los brokers cobran las mismas comisiones.

Los valores de los instrumentos deben ser editables por el administrador.

Implementar correctamente las fórmulas de futuros.

Para una operación LONG:

Gross P&L = (Precio de salida - Precio de entrada) × Multiplicador × Contratos.

Para SHORT:

Gross P&L = (Precio de entrada - Precio de salida) × Multiplicador × Contratos.

Net P&L = Gross P&L - Comisiones - Otros costos aplicables.

Para operaciones parciales, calcular cada ejecución individualmente.

Calcular:
- Puntos.
- Ticks.
- Riesgo monetario.
- R múltiple.
- Expectancy.
- Profit Factor.
- Win Rate.
- Drawdown.

Utilizar precisión decimal adecuada y evitar errores de redondeo.

No utilizar floats sin control para cálculos financieros.

Distinguir correctamente entre:
- P&L realizado.
- P&L no realizado, si se incorpora en el futuro.
- Balance.
- Equity.

El sistema debe contemplar que cada trader puede operar con un capital y tamaño de cuenta diferente.

No confundir el P&L con el retorno porcentual sobre el capital.

---

# 9. IMPORTACIÓN CSV

Implementar importación de operaciones desde CSV.

El proceso debe incluir:

1. Seleccionar archivo.
2. Detectar encabezados.
3. Mostrar vista previa.
4. Permitir mapear columnas.
5. Identificar instrumento.
6. Validar precios y cantidades.
7. Validar fechas y horarios.
8. Detectar duplicados.
9. Mostrar errores.
10. Confirmar importación.

Crear una arquitectura de adaptadores para futuros formatos de brokers y plataformas.

No asumir un formato CSV universal.

Mantener un historial de importaciones.

Permitir revertir una importación sin borrar operaciones cargadas manualmente.

Evitar duplicados utilizando identificadores externos cuando existan y mecanismos de detección alternativos cuando no existan.

Preparar soporte futuro para APIs de brokers y plataformas de ejecución.

Las integraciones futuras deben comenzar con permisos de solo lectura.

---

# 10. ANALYTICS AVANZADOS

Crear un módulo dedicado a estudiar el rendimiento.

## Análisis por instrumento

Comparar:
- NQ.
- MNQ.
- ES.
- MES.
- Otros instrumentos.

Mostrar P&L, Win Rate, Expectancy, Profit Factor y Drawdown por instrumento.

## Análisis por estrategia

Permitir crear estrategias personalizadas.

Ejemplos:

- ICT.
- SMC.
- FVG.
- IFVG.
- Liquidity Sweep.
- Breakout.
- Momentum.
- Reversal.
- Otras estrategias personalizadas.

Para cada estrategia mostrar:
- Total de operaciones.
- Win Rate.
- Net P&L.
- Average R.
- Expectancy.
- Profit Factor.
- Drawdown.
- Mejor operación.
- Peor operación.

## Análisis por horario

Identificar:
- London Session.
- New York AM.
- New York PM.
- Asia.
- Horarios personalizados.

Mostrar qué horarios generan mejores resultados.

Permitir agrupar por hora de entrada.

## Análisis por día

Comparar:
- Lunes.
- Martes.
- Miércoles.
- Jueves.
- Viernes.

## Análisis por timeframe

Comparar operaciones según:
- 1m.
- 5m.
- 15m.
- 30m.
- 1h.
- 4h.
- Otros.

## Análisis de riesgo

Mostrar:
- Riesgo promedio.
- Riesgo máximo.
- Drawdown.
- Pérdidas consecutivas.
- Ganancias consecutivas.
- Riesgo acumulado por sesión.
- Riesgo por operación.

## Análisis psicológico

Estudiar la relación entre emociones y resultados.

Ejemplos:
- Resultados cuando el trader opera tranquilo.
- Resultados cuando opera con ansiedad.
- Operaciones impulsivas.
- Revenge trading.
- Operaciones fuera del plan.
- Operaciones tomadas por FOMO.

Permitir filtrar cada análisis por usuario y fecha.

---

# 11. TRADING CALENDAR

Crear un calendario visual mensual.

Cada día debe mostrar el P&L neto.

Verde para días positivos.
Rojo para días negativos.
Gris para días sin operaciones.

Al seleccionar un día, mostrar:
- Total de operaciones.
- Ganancias.
- Pérdidas.
- Net P&L.
- Win Rate.
- Lista de operaciones.

Permitir cambiar entre vista diaria, semanal y mensual.

---

# 12. COMMUNITY Y LEADERBOARD

Crear un espacio compartido para el grupo.

## Community Feed

Mostrar las últimas operaciones de los miembros.

Cada publicación debe incluir:
- Foto y nombre del trader.
- Instrumento.
- Long / Short.
- Estrategia.
- Resultado.
- Capturas.
- Justificación.
- Comentarios.

Permitir:
- Comentar.
- Reaccionar.
- Compartir operaciones.
- Filtrar por usuario.
- Filtrar por estrategia.
- Consultar operaciones históricas.

## Leaderboard

Crear rankings configurables:

- Mayor Net P&L.
- Mayor Win Rate.
- Mayor Profit Factor.
- Mejor Expectancy.
- Mayor consistencia.
- Menor Drawdown.
- Mayor cantidad de operaciones.

IMPORTANTE:

No premiar exclusivamente al trader que más dinero gana.

Crear también un ranking de consistencia y disciplina.

Permitir filtrar rankings por semana, mes y año.

Mostrar el número de operaciones junto a cada estadística.

No presentar como concluyente el rendimiento de usuarios con muestras insuficientes.

---

# 13. BACKTESTING

Crear un módulo independiente del trading real.

IMPORTANTE: Nunca mezclar operaciones de backtesting con operaciones reales.

Cada backtest debe tener:

- Nombre de estrategia.
- Descripción.
- Instrumento.
- Timeframe.
- Período analizado.
- Reglas de entrada.
- Reglas de salida.
- Stop Loss.
- Take Profit.
- Riesgo por operación.
- Cantidad de operaciones.

Permitir cargar operaciones manualmente e importar CSV.

## Estadísticas de backtesting

- Total trades.
- Win Rate.
- Profit Factor.
- Net P&L.
- Average Win.
- Average Loss.
- Expectancy.
- Average R.
- Maximum Drawdown.
- Consecutive Wins.
- Consecutive Losses.
- Equity Curve.

## Análisis de setups

Permitir agregar condiciones específicas:

Ejemplo de estrategia ICT:

- Liquidity Sweep.
- MSS.
- FVG.
- IFVG.
- Premium / Discount.
- HTF Bias.
- PDH / PDL.
- EQH / EQL.
- Asia High / Low.
- NY Session.

Poder etiquetar si cada condición estuvo presente en la operación.

Después comparar los resultados:

- Operaciones con MSS + FVG.
- Operaciones con IFVG.
- Operaciones con toma de liquidez.
- Operaciones con HTF Bias alineado.
- Operaciones sin confirmación.

El objetivo es identificar qué condiciones realmente mejoran los resultados históricos.

No asumir que una estrategia es rentable por un porcentaje alto de aciertos.

Distinguir backtesting manual, backtesting automatizado y operaciones reales.

Preparar la arquitectura para integrar en el futuro un motor de backtesting con datos históricos de mercado.

No simular que existe un motor de backtesting automatizado si todavía no está implementado.

---

# 14. AI TRADING ANALYST

Crear un módulo de inteligencia artificial que pueda analizar el historial de operaciones.

Debe tener una interfaz tipo chat.

La IA debe poder consultar los datos reales de la base de datos mediante funciones seguras y consultas estructuradas.

No enviar indiscriminadamente toda la base de datos al modelo.

## Preguntas que debe responder

- ¿Cuál es mi estrategia más rentable?
- ¿En qué instrumento tengo mejores resultados?
- ¿Qué horario me resulta más rentable?
- ¿Cuál es mi Win Rate?
- ¿Cuál es mi Expectancy?
- ¿Cuál es mi peor error recurrente?
- ¿Qué condiciones mejoran mi rendimiento?
- ¿Cómo cambia mi resultado cuando opero después de una pérdida?
- ¿Cuál es mi mayor Drawdown?
- ¿Qué setups debería estudiar más?
- ¿Quién tiene mayor consistencia en el grupo?

## Detección de patrones

Buscar:
- Horarios problemáticos.
- Estrategias poco rentables.
- Instrumentos con malos resultados.
- Exceso de operaciones.
- Revenge trading.
- Riesgo excesivo.
- Diferencias entre backtesting y trading real.

## Reportes automáticos

Crear:
- Resumen diario.
- Resumen semanal.
- Resumen mensual.
- Informe individual.
- Informe grupal.

La IA debe fundamentar cada conclusión en datos observados.

Debe mostrar:
- Cantidad de operaciones analizadas.
- Período.
- Métricas relevantes.
- Limitaciones estadísticas.

No inventar datos.

No afirmar que una condición causa mejores resultados si solamente existe una correlación.

No dar señales automáticas de compra o venta ni presentar probabilidades de éxito sin una validación estadística apropiada.

La IA será un analista del rendimiento, no un asesor financiero.

---

# 15. ESTRUCTURA DE BASE DE DATOS

Diseñar un esquema relacional en PostgreSQL.

Tablas principales:

- profiles.
- trades.
- executions.
- instruments.
- strategies.
- tags.
- trade_tags.
- trade_reviews.
- trade_images.
- imports.
- import_rows.
- backtest_strategies.
- backtest_trades.
- comments.
- reactions.
- daily_stats.
- ai_reports.

Definir correctamente:
- Primary Keys.
- Foreign Keys.
- Índices.
- Constraints.
- Relaciones.
- Fechas.
- Campos numéricos.
- Estados.

Cada trade debe estar asociado a un usuario.

Cada ejecución debe estar asociada a un trade.

Las operaciones reales y simuladas deben permanecer separadas.

Las imágenes deben almacenarse en Supabase Storage.

Implementar RLS para proteger las modificaciones de registros.

Como el grupo tendrá visibilidad compartida, todos los miembros autenticados podrán leer las operaciones del grupo, pero solamente el propietario o un administrador podrá modificarlas.

---

# 16. CONFIGURACIONES

Crear una sección Settings para administrar:

- Perfil.
- Zona horaria.
- Moneda.
- Instrumentos.
- Comisiones.
- Estrategias.
- Sesiones.
- Preferencias visuales.
- Usuarios.
- Permisos.

La zona horaria debe ser configurable y los horarios deben almacenarse de manera consistente para evitar errores en estadísticas de sesiones.

---

# 17. REQUISITOS DE CALIDAD

La aplicación debe cumplir:

1. Todos los botones deben funcionar.
2. Todos los formularios deben validar datos.
3. No debe haber páginas vacías.
4. No debe haber gráficos ficticios.
5. Las estadísticas deben calcularse correctamente.
6. Los filtros deben funcionar.
7. Las operaciones deben persistir en Supabase.
8. Los datos deben mantenerse después de cerrar sesión.
9. Los usuarios deben poder ingresar desde diferentes computadoras.
10. La interfaz debe ser responsive.
11. Deben existir estados de carga y mensajes de error.
12. Debe existir confirmación antes de eliminar operaciones.
13. Las importaciones deben poder revertirse.
14. Los cálculos financieros deben tener pruebas automatizadas.
15. Los datos de demostración deben estar claramente identificados.

Crear tests unitarios para:
- P&L Long.
- P&L Short.
- Operaciones parciales.
- Comisiones.
- Ticks.
- R múltiple.
- Win Rate.
- Profit Factor.
- Expectancy.
- Drawdown.

No considerar terminado un módulo solamente porque se ve correctamente.

---

# 18. METODOLOGÍA DE DESARROLLO

No intentes desarrollar todo de golpe.

Trabajá en fases.

## FASE 1 — FUNDACIÓN

- Crear proyecto.
- Configurar Next.js.
- Configurar Supabase.
- Diseñar esquema SQL.
- Crear autenticación.
- Implementar usuarios y roles.
- Crear diseño general.
- Implementar navegación.

Primero verificar que varios usuarios puedan acceder desde diferentes dispositivos y consultar la misma base de datos.

## FASE 2 — JOURNAL

- Crear operaciones manuales.
- Crear ejecuciones parciales.
- Crear instrumentos.
- Implementar cálculos.
- Crear tabla de operaciones.
- Crear detalle de operación.
- Crear carga de imágenes.

Verificar todos los cálculos con tests.

## FASE 3 — IMPORTACIONES

- Implementar CSV.
- Crear mapeo de columnas.
- Validar archivos.
- Detectar duplicados.
- Implementar reversión.

## FASE 4 — DASHBOARD Y ANALYTICS

- Dashboard.
- Equity Curve.
- Calendario.
- Estadísticas.
- Comparaciones.
- Filtros avanzados.

## FASE 5 — COMMUNITY

- Feed.
- Comentarios.
- Reacciones.
- Leaderboard.
- Comparaciones entre traders.

## FASE 6 — BACKTESTING

- Crear estrategias.
- Registrar operaciones simuladas.
- Estadísticas independientes.
- Comparación de condiciones y setups.

## FASE 7 — AI ANALYST

- Integrar modelo de IA.
- Crear funciones de consulta.
- Analizar estadísticas.
- Generar reportes.
- Implementar chat.

## FASE 8 — DEPLOYMENT

- Configurar Vercel.
- Configurar variables de entorno.
- Revisar seguridad.
- Verificar permisos.
- Realizar pruebas completas.
- Publicar aplicación.

---

# 19. INSTRUCCIONES FINALES

Quiero que seas crítico con las decisiones técnicas.

Si detectás una manera mejor de resolver una funcionalidad, proponela antes de implementarla.

No simplifiques cálculos importantes.

No inventes integraciones.

No uses datos ficticios para aparentar que el sistema funciona.

No sacrifiques la arquitectura por terminar rápidamente.

Priorizá la confiabilidad de la información, la experiencia de usuario y la escalabilidad.

El proyecto debe ser desarrollado como una aplicación real que utilizaremos diariamente.

**PRIMER PASO:**

Antes de escribir código, analizá todos los requerimientos.

Entregame:

1. Arquitectura técnica propuesta.
2. Estructura de carpetas.
3. Esquema de base de datos.
4. Relaciones entre tablas.
5. Plan de desarrollo.
6. Dependencias necesarias.
7. Riesgos técnicos y decisiones que requieren confirmación.

Identificá cualquier contradicción o información faltante.

Una vez validado el diseño, comenzá a desarrollar la FASE 1.

No te limites a dar instrucciones: implementá efectivamente el software, verificá cada fase y mantené un registro de lo que está terminado y lo que falta.

Quiero que el resultado final sea un Trading Journal profesional, funcional y listo para utilizar con mi grupo de traders.