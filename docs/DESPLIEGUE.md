# Cómo ponerlo en marcha (≈ 30 minutos)

Todo es gratis y sin tarjeta. Necesitas Node.js 20+ y Git instalados.

## 1 · Supabase (la base de datos)
1. Entra en supabase.com con tu cuenta de GitHub → **New project**. Región: *West EU (Paris)* o la más cercana. Guarda la contraseña de la base de datos.
2. Cuando esté listo: botón **Connect** (arriba) → pestaña **Transaction pooler** → copia la URI (puerto **6543**). Sustituye `[YOUR-PASSWORD]` por tu contraseña.

## 2 · En tu ordenador
```bash
cd glow-beauty-crm
npm install
cp .env.example .env.local        # en Windows: copy .env.example .env.local
```
Abre `.env.local` y pega la URI en `DATABASE_URL=`. Luego:
```bash
npm test                # 19 tests, todos en verde
npm run db:setup        # crea las tablas, carga los CSV, resuelve identidades, guarda segmentos y evalúa
npm run dev             # http://localhost:3000
```
Al final de `db:setup` deberías ver **458 live contacts**, **0 false merges** y los 6 segmentos con 12 / 32 / 4 / 34 / 23 / 66 personas. En Supabase → Table Editor puedes ver las filas.

(Alternativa a `db:schema`: pegar `supabase/schema.sql` en el **SQL Editor** de Supabase y darle a Run.)

## 3 · GitHub
Crea un repositorio **público** vacío en github.com y:
```bash
git init
git add .
git commit -m "Glow Beauty CRM"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/glow-beauty-crm.git
git push -u origin main
```
Comprueba que **`.env.local` NO aparece** en GitHub (está en `.gitignore`).
A partir de aquí, cada cambio que hagas: commit pequeño con un mensaje claro. El historial cuenta para la nota.

## 4 · Vercel (la URL pública)
1. vercel.com → **Add New → Project** → importa el repositorio.
2. Antes de desplegar, en **Environment Variables** añade `DATABASE_URL` con la misma URI del paso 1.
3. **Deploy**. Si añadiste la variable después, ve a Deployments → ⋯ → **Redeploy** (Vercel no lee tu `.env.local`).
4. Pon la URL en la primera línea del `README.md`.

## 5 · Antes de entregar
- Abre la URL en una ventana privada **en el móvil** y recorre las 6 pantallas.
- `/contacts/155` debe redirigir a `#26` (el id fusionado sigue funcionando).
- En `/segments`, crea un segmento, guárdalo, reábrelo y descarga el CSV: el número de filas coincide con el de pantalla.
- Reescribe `docs/ai-log.md` con tus palabras y añade lo que tú hayas cambiado.
- Graba el vídeo siguiendo `docs/video-script.md`, explicando la regla de identidad sin mirar el código.

## Si algo falla
| Ves | Casi siempre es |
|---|---|
| En local funciona, en Vercel error 500 | Falta `DATABASE_URL` en Vercel, o no has hecho Redeploy |
| `password authentication failed` | La contraseña en la URI está mal o tiene caracteres especiales sin codificar (`@` → `%40`, `#` → `%23`) |
| `ENOTFOUND` / timeout | Has copiado la URI "Direct connection" en lugar de "Transaction pooler" (puerto 6543) |
| Quieres empezar de cero | `npm run db:setup` otra vez: recrea todo y da los mismos números |
