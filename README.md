# esgilaapp — Sistema administrativo ESGILA (RR.HH. y nómina multiempresa)

Stack: React + TypeScript + Tailwind (Vite) y Supabase. Decisiones fijas en `docs/ARQUITECTURA.md`.

## Contenido de este repositorio

| Ruta | Qué es | Estado |
|---|---|---|
| `docs/ARQUITECTURA.md` | Decisiones técnicas y mapa de módulos | Original |
| `supabase/migrations/0001…0005` | Esquema, permisos, RLS, Head Coach, calendarios de pago | Probadas en orden sobre Postgres 16 limpio |
| `supabase/seed/` | Carga inicial (ESGILA CAR y Viñedos) y calendario quincenal | Probadas; se pueden repetir sin duplicar |
| `packages/domain/src` | Cálculo de nómina, efectivo y calendarios de pago en enteros (centavos/minutos) | 29 pruebas pasan |
| `packages/domain/src/pay-calendar.ts` | Etapa 5: espejo de `app.effective_schedule`, periodos y regla de fin de semana | 18 de las 29 pruebas |
| `apps/web/` | App web: acceso, empleados, salarios, empresas, calendarios y usuarios | `tsc` y `vite build` sin errores |

`apps/web/.env.local` **no** se sube nunca (está en `.gitignore`).

## Correr la app web

```
cd apps/web
cp .env.example .env.local     # pon la URL y la anon key de Supabase
npm install
npm run dev                    # http://localhost:5173
```

Requiere haber aplicado las migraciones 0001–0005 y los seeds. Para producción, `npm run build` genera `apps/web/dist/` (sitio estático; en el hosting hay que redirigir todas las rutas a `index.html`).

En Supabase → Authentication → URL Configuration, agrega la URL de la app para que funcionen la confirmación de correo y la recuperación de contraseña.

### Pantallas

| Ruta | Archivo | Quién la ve |
|---|---|---|
| `/` | `components/Dashboard.tsx` | cualquier usuario activo |
| `/mi-expediente` | `components/Employees.tsx` (`MyRecord`) | empleado vinculado a un expediente |
| `/empleados` | `components/Employees.tsx` | `employees.view`; tarifa por hora solo con `salary.view` / `salary.edit` |
| `/empresas` | `modules/companies/Companies.tsx` | `companies.*`; departamentos y grupos con `companies.configure` |
| `/calendarios` | `modules/companies/PaySchedules.tsx` | `pay_schedules.view` / `configure` |
| `/usuarios` | `components/Users.tsx` | `users.view`; cambiar perfil solo el director |

La interfaz solo **oculta**; quien niega es la base de datos (RLS). `lib/auth.tsx` trae un espejo de `app.has_perm` para no mostrar botones que fallarían. Los permisos individuales todavía se otorgan desde el SQL Editor.

## Probar el dominio

```
cd packages/domain/src
node --experimental-strip-types --test domain.test.ts pay-calendar.test.ts
```

## Migraciones

Se aplican en orden, cada una una sola vez (SQL Editor de Supabase). 0003 y 0004 se aplicaron a mano en Supabase; aquí quedan registradas para que el repositorio coincida con la base de datos.
