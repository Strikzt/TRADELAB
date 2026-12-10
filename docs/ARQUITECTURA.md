# TRADELAB: arquitectura y diseño

Documento vivo. Se actualiza al cerrar cada fase.

## 1. Arquitectura técnica

```
Navegador ──► Netlify (Next.js 16, App Router)
               │  proxy.ts ........ refresca la sesión y protege rutas
               │  Server Components  leen datos con la sesión del usuario
               │  Server Actions ... validan (zod) y escriben
               ▼
             Supabase
               ├─ Auth ........... email + contraseña, confirmación por email
               ├─ PostgreSQL ..... datos + RLS + triggers de cálculo
               └─ Storage ........ avatares (público) y capturas (privado)
```

Principios:

- **La base de datos es la fuente de verdad.** RLS decide quién lee y escribe; la app
  solo decide a dónde redirigir. Aunque alguien llamara a la API de Supabase directamente
  con su sesión, no podría tocar datos ajenos.
- **Los cálculos financieros viven en la base**: los campos de resumen de una
  operación se derivan de sus ejecuciones con `numeric` de PostgreSQL (precisión exacta).
  La app tiene un espejo en TypeScript con `decimal.js` para la vista previa del formulario,
  y los dos se prueban contra los mismos casos.
- **La clave secreta de Supabase solo existe en el servidor** (`SUPABASE_SECRET_KEY`), y
  se usa únicamente para lo que RLS no puede hacer (borrar un usuario de Auth).
- **Sin datos inventados.** Los datos de referencia (instrumentos, sesiones, estrategias
  sugeridas) son configuración editable, no operaciones de ejemplo.

## 2. Estructura de carpetas

```
src/
  app/
    (auth)/            login, registro, recuperar, restablecer, pendiente + actions.ts
    (app)/             todo lo que requiere sesión (layout con barra lateral)
      page.tsx         Inicio
      grupo/           Miembros
      journal/         tabla con filtros, nueva, [id] (ficha), [id]/editar + actions.ts
      configuracion/   perfil, cuentas (+ comisiones), instrumentos (admin edita), usuarios (admin)
    auth/confirm/      destino de los enlaces de email
  components/
    ui/                botones, campos, diálogos de confirmación, paneles
    shell/             barra lateral, pestañas, usuario actual
    settings/          formularios de configuración
    journal/           formulario de operación, filtros, capturas
    auth/              formularios de acceso
  lib/
    journal/engine.ts  espejo TS del motor de cálculo (decimal.js)
    journal/           catálogos, carga de una operación, etiquetas y formatos
    supabase/          clientes (servidor, navegador, admin) y proxy de sesión
    auth/session.ts    getCurrentProfile / requireMember / requireAdmin
    types/database.ts  tipos de las tablas
    validation/        esquemas zod compartidos
    format.ts, time.ts presentación y zonas horarias
  proxy.ts
supabase/
  migrations/          SQL versionado (fuente de verdad del esquema)
  setup/fase-N.sql     las migraciones de cada fase en un archivo, para pegar en Supabase
  tests/               shim de Supabase para los tests locales
tests/
  fixtures/            casos de cálculo compartidos por el motor SQL y el espejo TS
  db/                  tests de permisos, triggers y motor sobre PostgreSQL 17 real
  unit/                tests de utilidades y del espejo TS
```

## 3. Esquema de base de datos

Tablas creadas en la Fase 1 (`supabase/migrations`):

| Tabla | Qué guarda |
|---|---|
| `profiles` | Perfil 1:1 con `auth.users`: nombre, usuario, rol, estado, zona horaria, preferencias |
| `invitations` | Emails pre-aprobados por un admin (entran activos al confirmar el email) |
| `trading_accounts` | Cuentas de cada trader: tipo, broker, plataforma, saldo inicial |
| `account_commissions` | Comisión por lado de una cuenta para un instrumento (sobrescribe la default) |
| `account_transactions` | Depósitos, retiros, payouts, fees y ajustes de cada cuenta |
| `instruments` | Especificaciones de contratos; `tick_value` es columna generada |
| `strategies`, `setups` | Catálogo compartido |
| `trading_sessions` | Asia, Londres, NY AM, NY PM… definidas en hora de Nueva York |
| `tags` | Condiciones de setup (MSS, FVG…), errores y etiquetas generales |
| `trades` | Una operación: cuenta, instrumento, dirección, plan y campos derivados |
| `executions` | Cada fill (compra/venta) de una operación |
| `trade_reviews` | Psicología y review 1:1 con la operación |
| `trade_tags` | Etiquetas de cada operación |
| `trade_images` | Capturas (archivo en Storage) |
| `imports`, `import_rows` | Historial de importaciones CSV y sus filas |

Tablas previstas para fases siguientes: `portfolios`, `portfolio_holdings`,
`portfolio_lots`, `broker_connections`, `price_quotes` (F5, ver sección 10);
`comments`, `reactions` (F6); `backtests`, `backtest_trades`, `backtest_conditions`
(F7, separadas de las reales); `ai_reports` (F8). `daily_stats` no se crea al principio:
ver decisión D6.

### Relaciones

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1"
  PROFILES ||--o{ TRADING_ACCOUNTS : tiene
  TRADING_ACCOUNTS ||--o{ ACCOUNT_COMMISSIONS : "comisión por instrumento"
  TRADING_ACCOUNTS ||--o{ ACCOUNT_TRANSACTIONS : movimientos
  INSTRUMENTS ||--o{ ACCOUNT_COMMISSIONS : ""
  PROFILES ||--o{ TRADES : "opera"
  TRADING_ACCOUNTS ||--o{ TRADES : "en"
  INSTRUMENTS ||--o{ TRADES : "sobre"
  STRATEGIES ||--o{ SETUPS : ""
  STRATEGIES ||--o{ TRADES : ""
  SETUPS ||--o{ TRADES : ""
  TRADING_SESSIONS ||--o{ TRADES : ""
  TRADES ||--|{ EXECUTIONS : "1..N fills"
  TRADES ||--o| TRADE_REVIEWS : "1:1"
  TRADES ||--o{ TRADE_TAGS : ""
  TAGS ||--o{ TRADE_TAGS : ""
  TRADES ||--o{ TRADE_IMAGES : ""
  IMPORTS ||--o{ IMPORT_ROWS : ""
  IMPORTS ||--o{ TRADES : "origen"
  IMPORTS ||--o{ EXECUTIONS : "origen"
```

Reglas de integridad que impone la base (no la app):

- Una operación siempre pertenece al dueño de la cuenta (trigger `validate_trade_owner`).
- El dueño de una cuenta no se puede cambiar.
- Las ejecuciones copian la cuenta de su operación (para deduplicar fills por cuenta).
- No se puede borrar un usuario ni una cuenta que tenga operaciones (`on delete restrict`):
  se desactiva o se archiva.
- Siempre queda al menos un admin activo.
- Un miembro no puede cambiar su rol, su estado ni su email.
- El mismo archivo CSV no se importa dos veces en la misma cuenta (hash SHA-256).
- Un fill con ID externo no se carga dos veces en la misma cuenta.
- Los campos derivados de `trades` (P&L, promedios, R, día de trading, duración…) solo los
  escribe `recalculate_trade`, disparado por triggers sobre `executions`, `trades` e
  `instruments`. `authenticated` tiene permiso de columna solo sobre los campos que carga.
- Las ejecuciones de una operación forman una secuencia válida (trigger diferido, se
  verifica al final de la transacción): no se da vuelta la posición ni se sigue operando
  después de volver a cero.
- `executions.commission_source` (`fill` | `account` | `instrument`) dice de dónde salió
  la comisión. Si se carga vacía, un trigger la completa con la tarifa vigente.

### Funciones invocables (RPC)

| Función | Qué hace |
|---|---|
| `save_trade(p jsonb)` | Crea o edita una operación completa (ejecuciones, review, etiquetas) en una transacción. `security invoker`: rigen las políticas RLS |
| `reapply_commissions(p_account_id)` | Vuelve a calcular las comisiones automáticas de una cuenta con la tarifa actual |

### Permisos (RLS)

| | Pendiente / desactivado | Miembro activo | Admin activo |
|---|---|---|---|
| Ver datos del grupo | Solo su propio perfil | Todo | Todo |
| Crear/editar lo propio | No | Sí | Sí |
| Editar lo de otros | No | No | Sí |
| Instrumentos y sesiones | No | Leer | Leer y escribir |
| Usuarios e invitaciones | No | No | Sí |

## 4. Reglas de cálculo (implementadas en `recalculate_trade` y `src/lib/journal/engine.ts`)

- **Operación** = de posición plana a posición plana, en una cuenta y un instrumento.
  Una ejecución no puede dar vuelta la posición (de long a short): en carga manual se
  rechaza; en importación se parte en dos operaciones.
- **P&L bruto** = Σ(ventas × precio) − Σ(compras × precio), × multiplicador. Para un long
  equivale a (salida − entrada) × multiplicador × contratos; para un short, al revés.
- **Precio promedio** ponderado por cantidad, separado para entradas y salidas.
- **P&L por ejecución**: cada salida se compara contra el precio promedio de entrada
  vigente (método de costo promedio). El total no depende del método.
- **Comisiones**: por lado y por contrato. Prioridad: la del fill (si vino del broker) →
  la de la cuenta para ese instrumento → la default del instrumento.
- **P&L neto** = bruto − comisiones − fees.
- **Slippage**: se registra como dato, pero no se resta: los precios de ejecución ya lo
  incluyen. Restarlo lo contaría dos veces.
- **Riesgo inicial** = el monto cargado a mano, o |entrada promedio − stop| × multiplicador ×
  posición máxima.
  **R múltiple** = P&L neto ÷ riesgo inicial. Sin stop ni riesgo, R queda vacío (no se inventa).
- **Resultado**: win si neto > 0, loss si < 0, breakeven si = 0 (umbral configurable más adelante).
- **Día de trading**: el de CME (cierra 17:00 y reabre 18:00 hora de NY). Una operación
  cerrada a las 19:00 de NY cuenta para el día siguiente, igual que en los estados del broker.
- **Balance** = saldo inicial + P&L neto realizado + depósitos − retiros. **Equity** = balance
  + P&L no realizado (cuando haya posiciones abiertas). El retorno % es siempre por cuenta.

## 5. Decisiones tomadas

| # | Decisión | Por qué |
|---|---|---|
| D1 | Varias cuentas por trader | Cuenta propia + evaluaciones de prop firms es lo común; balance, % y drawdown dependen de la cuenta |
| D2 | Registro abierto + aprobación del admin, con emails pre-aprobables | Lo eligió el grupo; nadie ve datos hasta estar aprobado |
| D3 | Netlify | Lo eligió el grupo (ya lo usan); soporta Next.js 16 sin configuración |
| D4 | Solo USD en la v1 | Todos los futuros cargados cotizan en USD; otras monedas requieren tipos de cambio |
| D5 | Horas en UTC; sesiones en hora de Nueva York | El horario de verano de EE.UU. corre las sesiones una hora respecto de Montevideo |
| D6 | Estadísticas calculadas en el momento (vistas/funciones SQL), sin `daily_stats` | Con 5–10 traders sobra rendimiento y se evita que queden desincronizadas al editar |
| D7 | `tick_value` generado = tick × multiplicador | No puede quedar inconsistente |
| D8 | Comisión default 0 en todos los instrumentos | Cada broker cobra distinto; la app avisa hasta que se configure |
| D9 | Booleanos de psicología admiten "sin responder" | "No respondió" no es lo mismo que "no" en el análisis |
| D10 | El primer admin se define pre-aprobando su email por SQL | Evita que el primero que se registre en un sitio público quede como admin |
| D11 | Portafolio de acciones y cripto como Fase 5, después del dashboard | Lo eligió el grupo; reutiliza los gráficos de la Fase 4 |
| D12 | En el portafolio, el grupo ve solo porcentajes | Lo eligió el grupo; los montos y cantidades son solo del dueño |
| D13 | Modo "solo composición": se carga qué activos y en qué % sin cantidades | Pedido del grupo; la base nunca guarda montos en ese modo |
| D14 | La comisión de cada fill es una foto de la tarifa al cargarlo; se reaplica a pedido | Cambiar la tarifa no debe reescribir el historial sin querer; el botón "aplicar también a las ya cargadas" lo hace explícito |
| D15 | Cambiar tick o multiplicador de un instrumento recalcula todas sus operaciones | Son especificaciones del contrato, no tarifas: un valor mal cargado se corrige en todo el historial. La pantalla avisa cuántas operaciones toca |
| D16 | El riesgo calculado usa la posición máxima | Con entradas escalonadas, el riesgo real es el de la posición más grande |
| D17 | Se permiten operaciones abiertas | Se puede cargar la entrada y completar la salida después; no tienen resultado ni R hasta cerrar |
| D18 | Breakeven = neto exactamente 0 (por ahora) | Umbral configurable pendiente con el grupo (sección 6) |
| D19 | Fills a la misma hora: primero las entradas | Evita falsos "la posición dio vuelta" con fills del mismo segundo |
| D20 | Estrategias, setups y etiquetas se crean desde el formulario de operación | No obliga a salir del formulario a mitad de una carga |

## 6. Pendiente de confirmar con el grupo

1. **Plataformas y brokers reales** (Tradovate, NinjaTrader, Rithmic, TopstepX…): hace falta
   un CSV exportado de cada una para la Fase 3.
2. **Fórmula de "consistencia"** para el leaderboard (propuesta: % de días positivos y
   desvío del P&L diario, con mínimo de 20 días operados).
3. **Umbral de breakeven**: hoy es exactamente 0 (D18). ¿O ± un monto chico (ej. ±US$ 5)?
4. **Sesiones**: los horarios sembrados cubren el día completo; ajustarlos si el grupo usa
   kill zones distintas.
5. **Proveedor de IA** para la Fase 8 (Anthropic u OpenAI): tiene costo por uso.
6. **Portafolio**: conexión vía SnapTrade (una integración para IB, eToro y Binance) o
   integraciones directas con cada uno (ver sección 10). Y el proveedor de precios.

## 7. Plan de desarrollo

| Fase | Contenido | Verificación |
|---|---|---|
| 1 Fundación | Proyecto, esquema, RLS, auth, roles, perfil, cuentas, navegación | Tests de permisos; varios usuarios desde distintos dispositivos |
| 2 Journal | Ejecuciones parciales, motor de cálculo, tabla, ficha, capturas, edición de instrumentos y comisiones | Tests de P&L long/short, parciales, comisiones, ticks, R |
| 3 Importaciones | Adaptadores CSV, mapeo, validación, duplicados, reversión | Archivos reales de cada broker |
| 4 Dashboard y analytics | Métricas, equity curve, calendario, filtros, comparaciones | Tests de win rate, PF, expectancy, drawdown |
| 5 Portafolio | Acciones y cripto: carga manual o modo composición, precios, rendimiento en %, conexión de solo lectura con IB, eToro y Binance | Tests de rendimiento ponderado y de privacidad (nadie ve montos ajenos) |
| 6 Comunidad | Feed, comentarios, reacciones, leaderboard con muestra mínima | |
| 7 Backtesting | Tablas separadas, condiciones, comparación | |
| 8 Analista IA | Funciones de consulta seguras, chat, reportes | Respuestas con N, período y limitaciones |
| 9 Publicación | Revisión de seguridad, pruebas completas | |

## 8. Dependencias

| Paquete | Para qué |
|---|---|
| `next` 16, `react` 19 | Framework |
| `@supabase/supabase-js`, `@supabase/ssr` | Base de datos, auth y storage con sesión en cookies |
| `zod` | Validación de formularios en el servidor |
| `tailwindcss` 4 | Estilos |
| `@fontsource-variable/archivo` | Tipografía (incluida en el sitio, sin Google Fonts) |
| `lucide-react`, `sonner`, `clsx` | Íconos, avisos, clases |
| `vitest`, `embedded-postgres`, `pg` | Tests (PostgreSQL 17 real, local) |
| Fase 2: `decimal.js` · Fase 3: `papaparse` · Fase 4: `recharts` · Fase 5: SDK de SnapTrade (si se elige) | |

## 9. Riesgos técnicos

- **Límite de emails de Supabase**: el SMTP incluido envía pocos emails por hora. Alcanza
  para 10 personas; si molesta, configurar un SMTP propio (Resend, por ejemplo).
- **Plan gratuito de Supabase**: se pausa tras una semana sin uso y admite dos proyectos
  activos. Con uso diario no se pausa.
- **Formatos de CSV**: cada plataforma exporta distinto (fills vs. operaciones, zonas
  horarias, símbolos con vencimiento como `NQH7`). Sin archivos reales no se puede cerrar.
- **Next.js 16 con Cache Components** es reciente: toda lectura de sesión va dentro de
  `<Suspense>`; si algo falla en Netlify, se puede desactivar `cacheComponents`.

## 10. Portafolio de acciones y cripto (Fase 5)

Módulo aparte del journal de futuros: acá no hay operaciones de entrada y salida, sino
tenencias que suben o bajan de valor (P&L **no realizado**).

### Tres formas de cargar un portafolio

| Modo | Qué guarda la base | Para quién |
|---|---|---|
| **Solo composición** | Activos y su peso en % (ej. 40 % NVDA, 30 % SPY, 30 % BTC). Ningún monto ni cantidad. | Quien no quiere que existan montos en ningún lado |
| **Manual** | Compras y ventas con cantidad y precio | Cualquier broker, sin conectar nada |
| **Conectado** | Posiciones sincronizadas del broker o exchange, de solo lectura | IB, eToro, Binance |

En modo composición, el rendimiento se calcula como si se hubieran invertido 100 unidades
con esos pesos en la fecha de carga (comprar y mantener): los pesos van cambiando solos
con los precios. Un cambio de composición abre un tramo nuevo.

### Privacidad (decisión D12)

- Lo que ve el grupo: composición en %, rendimiento del día, del mes y desde el inicio en %,
  y el aporte de cada activo al rendimiento.
- Lo que ve solo el dueño: cantidades, precios de compra, montos y conexiones.
- Se implementa separando tablas: las de cantidades y montos tienen RLS solo-dueño
  (ni los admins las leen); el grupo lee una vista con porcentajes.

### Conexiones (siempre solo lectura)

| Origen | Opción directa | Vía SnapTrade |
|---|---|---|
| Interactive Brokers | Flex Web Service: token + reporte configurado en Client Portal. Datos que se actualizan pocas veces por día. | Soportado, solo lectura |
| eToro | API pública: el usuario genera su clave en Settings → Trading | Soportado, solo lectura |
| Binance | API key con permiso solo de lectura | Listado como soportado |

- **SnapTrade**: una sola integración para los tres, el usuario autoriza desde su cuenta
  (OAuth) y no hay que guardar sus claves. Contra: un tercero más, aprobación por broker y
  costo por usuario conectado según el plan.
- **Directo**: gratis y sin intermediario, pero son tres integraciones y hay que guardar las
  claves de cada usuario cifradas (Supabase Vault), solo accesibles desde el servidor.

### Precios

Cotizaciones desde un proveedor de datos con clave en el servidor (Finnhub o Twelve Data,
plan gratuito), guardadas en `price_quotes` y refrescadas cada pocos minutos en horario de
mercado: todos los usuarios leen del caché, no del proveedor. Cripto: precios públicos de
Binance (sin clave).

### Tablas previstas

- `portfolios` (dueño, nombre, modo, fecha de inicio)
- `portfolio_holdings` (activo, peso % o cantidad, costo) — solo dueño
- `portfolio_lots` (compras y ventas en modo manual) — solo dueño
- `broker_connections` (origen, estado, última sincronización; credenciales en Vault) — solo dueño
- `price_quotes` (símbolo, precio, cierre anterior, fuente, fecha) — lectura del grupo
- vista `portfolio_performance` con porcentajes — lectura del grupo
