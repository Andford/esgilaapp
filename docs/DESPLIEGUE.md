# Despliegue en esgila.loperstack.com (Hostinger)

La app web es un sitio estático (HTML + JS). No necesita Node ni PHP en el servidor:
se compila en GitHub Actions y se sube por FTP. La base de datos y el login viven en Supabase.

## 1. Subdominio en hPanel (una sola vez)

1. hPanel → **Dominios → Subdominios** → crear `esgila` en `loperstack.com`.
2. Deja la carpeta que propone (normalmente `public_html/esgila`) y anótala.
3. hPanel → **Seguridad → SSL**: confirma que `esgila.loperstack.com` tenga certificado (suele activarse solo en minutos).

## 2. Cuenta FTP (una sola vez)

hPanel → **Archivos → Cuentas FTP**. Puedes usar la principal o crear una limitada a la carpeta del subdominio (recomendado).
Anota: servidor/host FTP, usuario y contraseña.

`FTP_SERVER_DIR` es la ruta **vista desde esa cuenta FTP**, terminada en `/`:
- cuenta limitada a la carpeta del subdominio → `./`
- cuenta principal → `public_html/esgila/` (o `domains/loperstack.com/public_html/esgila/`, según cómo veas las carpetas al entrar por FTP)

## 3. Secretos en GitHub

Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secreto | Valor |
|---|---|
| `VITE_SUPABASE_URL` | URL del proyecto Supabase (Project Settings → API) |
| `VITE_SUPABASE_ANON_KEY` | anon key **pública** (nunca la `service_role`) |
| `FTP_SERVER` | host FTP de Hostinger |
| `FTP_USERNAME` | usuario FTP |
| `FTP_PASSWORD` | contraseña FTP |
| `FTP_SERVER_DIR` | carpeta destino, p. ej. `public_html/esgila/` |

## 4. Supabase (una sola vez)

Authentication → **URL Configuration**:
- Site URL: `https://esgila.loperstack.com`
- Redirect URLs: `https://esgila.loperstack.com/**`

Sin esto, los correos de confirmación y de recuperar contraseña mandan a `localhost`.

## 5. Desplegar

Cada `git push` a `main` corre las pruebas, compila y sube. También se puede lanzar a mano desde
**Actions → Probar y desplegar → Run workflow**. Si una prueba falla, no se sube nada.

## Alternativa sin GitHub Actions

```
cd apps/web
cp .env.example .env.local   # llenar URL y anon key
npm ci && npm run build
```
Sube el **contenido** de `apps/web/dist/` (incluido el `.htaccess` oculto) a `public_html/esgila/` con el Administrador de archivos de hPanel.
