# TRADELAB

Journal privado de trading de futuros del grupo. Next.js 16 + Supabase, publicado en Netlify.

- Requerimientos originales: [`docs/REQUERIMIENTOS.md`](docs/REQUERIMIENTOS.md)
- Diseño, esquema y decisiones: [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md)
- Reglas para trabajar en el código (también las lee Claude Code): [`CLAUDE.md`](CLAUDE.md)

## Puesta en marcha (una sola vez)

### 1. Base de datos (Supabase)

1. En el proyecto de Supabase, abrí **SQL Editor → New query**, pegá todo el contenido de
   [`supabase/setup/instalar.sql`](supabase/setup/instalar.sql) y tocá **Run**. Tiene que terminar
   sin errores. Si la base ya tiene fases aplicadas, pegá solo los `fase-*.sql` que falten
   (la lista está en `docs/PROGRESO.md`).
2. En otra query, definí quién es el primer administrador (tu email) y ejecutala:

   ```sql
   insert into public.invitations (email, role) values ('tu-email@ejemplo.com', 'admin');
   ```

   Si ya te habías registrado antes de este paso, usá esto en su lugar:

   ```sql
   update public.profiles set role = 'admin', status = 'active' where email = 'tu-email@ejemplo.com';
   ```

3. **Authentication → URL Configuration**
   - *Site URL*: la dirección de Netlify (por ejemplo `https://tradelab-grupo.netlify.app`).
   - *Redirect URLs*: agregá `https://tradelab-grupo.netlify.app/**` y `http://localhost:3000/**`.
4. **Authentication → Email Templates** (recomendado, para que los enlaces funcionen aunque se
   abran en otro dispositivo):
   - *Confirm signup*: cambiá el enlace por
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/`
   - *Reset password*: cambiá el enlace por
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
5. **Project Settings → API Keys**: vas a necesitar la *Project URL*, la *publishable key* y la
   *secret key* para el paso siguiente. La secret key no se comparte con nadie.

### 2. Publicación (Netlify)

1. **Add new project → Import an existing project → GitHub** y elegí el repo `tradelab`.
   La configuración de build sale sola de `netlify.toml`.
2. En **Site configuration → Environment variables** cargá:

   | Variable | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL de Supabase |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key |
   | `SUPABASE_SECRET_KEY` | secret key (marcala como secreta) |
   | `NEXT_PUBLIC_SITE_URL` | la URL de Netlify, sin barra final |

3. Volvé a desplegar (**Deploys → Trigger deploy**) para que tome las variables.

### 3. Primer ingreso y prueba de la Fase 1

1. Entrá a la web, **Crear cuenta** con el email del paso 1.2 y confirmalo desde el email:
   quedás como admin.
2. Otra persona del grupo se registra desde su computadora o celular. Le aparece
   "Falta la aprobación".
3. Vos la aprobás en **Configuración → Usuarios**. Al volver a entrar, los dos se ven en
   **Miembros** y ven las cuentas de trading del otro: misma base, distintos dispositivos.

## Desarrollo local

```bash
cp .env.example .env.local   # completar con los datos de Supabase
npm install
npm run dev                  # http://localhost:3000
npm run check                # tipos + lint + tests (incluye PostgreSQL embebido)
```

Si cambiás el esquema: nueva migración en `supabase/migrations/`, `npm run test:db`,
`npm run db:bundle`, y aplicar en Supabase solo la migración nueva.
