# Inicio de sesión con Google — guía rápida

El botón **"Continuar con Google"** hace OAuth real con Google Identity Services (GIS). El `GOOGLE_CLIENT_ID` **ya está configurado en local** (mismo valor en `.env` y `server/.env`) y funciona. Esta guía sirve para entender el flujo y para cargarlo en otro entorno (otra máquina o Vercel).

> El Client ID **no es un secreto** (viaja al navegador a propósito). El **Client secret no se usa en ningún lado**. Lo único privado sigue siendo `JWT_SECRET`, las credenciales de la BD y Gmail.

---

## 1. Cómo funciona (para estudiarlo)

```
[ Login ] → BotonGoogle.jsx → script oficial de Google → elegís tu cuenta
          → Google devuelve un "credential" (ID token firmado por Google)
          → src/App.jsx: ingresarConGoogle(credential)
          → src/servicios/api.js: loginConGoogle() → POST /auth/google
          → server/rutas/rutasSesion.js:
                verifyIdToken(credential, audience=GOOGLE_CLIENT_ID)
                → busca o crea un Cliente por email
                → firma un JWT NUESTRO (role: "client", 1 hora)
          → App.jsx guarda ese JWT en localStorage
          → de ahí en adelante, TODO es igual al login con contraseña
```

Puntos clave:

- El token de Google **sirve una sola vez**: confirma quién sos y se descarta. La sesión de la app es **nuestro JWT**, por eso no hubo que tocar turnos, admin ni permisos.
- El backend **verifica** firma, vencimiento, emisor y `audience`. Un token modificado en el navegador no sirve.
- Solo se aceptan cuentas con `email_verified: true`.
- Si el mail ya está en `Cliente`, se usa esa cuenta (no se duplica). Si no, se crea con nombre/apellido de Google, teléfono vacío y una contraseña aleatoria imposible de adivinar. El whatsapp se completa en el formulario del turnero al reservar.
- **No se agregó ninguna columna a la BD**: la tabla `Cliente` ya tiene `email` único.
- Limitación conocida: si la persona cambia el mail de su cuenta de Google, aparecerá como otro cliente (no guardamos el `sub` de Google).

### Archivos tocados

| Archivo | Qué hace |
|---|---|
| `src/components/ingreso/BotonGoogle.jsx` (nuevo) | Carga GIS, pinta el botón oficial y entrega el `credential`. |
| `src/components/ingreso/IniciarSesion.jsx` | Usa el componente nuevo en vez del botón mock. |
| `src/App.jsx` | `ingresarConGoogle(credential)` guarda el JWT devuelto. |
| `src/servicios/api.js` | `loginConGoogle()` → `POST /auth/google`. |
| `server/rutas/rutasSesion.js` | Verifica el token de Google, busca/crea el cliente, firma el JWT. |
| `server/index.js` | Suma `/auth/google` al rate limit de autenticación. |
| `.env` y `server/.env` | Variables con el mismo Client ID (no se commitean). |

---

## 2. Conseguir el Client ID (Google Cloud Console)

1. Entrá a <https://console.cloud.google.com/> y **creá un proyecto** (ej. `barberia-turnos`).
2. **APIs y servicios → Biblioteca → buscá "Google Identity Services"** (o "Google Sign-In") y habilitala. En proyectos nuevos normalmente ya está disponible sin habilitar nada.
3. **Pantalla de consentimiento de OAuth**: elegí *Externo* y completá:
   - Nombre de la app: `Qué cortecito`
   - Correo de asistencia: tu mail
   - Dominios autorizados: `vercel.app` (y `localhost` si te lo pide). Lo que GIS exige de verdad son los **Orígenes JavaScript autorizados** del paso 5.
   - Mientras el proyecto esté *En prueba*, agregá tu mail en **Usuarios de prueba**. Si no, Google no te deja entrar con tu cuenta.
4. **Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**.
5. En **Orígenes JavaScript autorizados** agregá, uno por línea:
   ```
   http://localhost:5173
   https://<tu-proyecto-front>.vercel.app
   ```
   En **URI de redireccionamiento autorizados** podés poner los mismos con barra final (`http://localhost:5173/` y `https://<...>.vercel.app/`). El botón de GIS no los usa, pero Google suele pedir al menos uno al crear el cliente.
6. Copiá el **ID de cliente** (termina en `.apps.googleusercontent.com`). Ese es el `GOOGLE_CLIENT_ID`.

> Si el front corre en otro puerto (5174, por ejemplo), agregalo también a orígenes autorizados.

---

## 3. Configurarlo en local

Archivos (en esta máquina ya están completos; si clonás el repo, cargá tu propio ID):

```dotenv
# mi-barberia/.env  (frontend)
VITE_API_URL=http://localhost:3000
VITE_GOOGLE_CLIENT_ID=<tu-id>.apps.googleusercontent.com

# mi-barberia/server/.env  (backend)
GOOGLE_CLIENT_ID=<tu-id>.apps.googleusercontent.com
```

**El mismo ID en los dos archivos.** Después reiniciá tanto Vite (`npm run dev`) como el backend (`cd server; npm start`). Vite solo lee las variables `VITE_*` al arrancar.

Si falta el ID, el botón sigue visible pero al tocarlo avisa que Google no está configurado: no simula una sesión falsa.

---

## 4. Configurarlo en Vercel (cuando hagas el deploy)

- **Proyecto frontend** → Settings → Environment Variables:
  `VITE_GOOGLE_CLIENT_ID` = el ID (marcar **Production** y **Preview**).
- **Proyecto backend** (root `server`) → Environment Variables:
  `GOOGLE_CLIENT_ID` = el mismo ID.
- Hacé un **Redeploy** (o un push a `main`): las variables `VITE_*` se inyectan en el build, así que cambiarlas después exige rebuild.

---

## 5. Problemas comunes

| Síntoma | Causa / solución |
|---|---|
| El botón no aparece y dice "Google no está disponible" | Falta `VITE_GOOGLE_CLIENT_ID`, se bloqueó el script de Google o el origen no está autorizado. Mirá la consola del navegador. |
| `GSI_LOGGER: The given origin is not allowed for the given client ID` y `403` en `/gsi/button` | Google rechaza el botón antes de mostrarlo. Confirmá que editaste **el mismo Client ID** que usa la app (el de `VITE_GOOGLE_CLIENT_ID`), que es de tipo **Aplicación web**, y que el origen es exactamente `http://localhost:5173` en **Orígenes JavaScript autorizados** (sin barra final, sin `/*` y sin `127.0.0.1`). Guardá y esperá un par de minutos antes de recargar. |
| `Error 400: redirect_uri_mismatch` o `invalid_client` | El dominio desde el que abrís la app no está en **Orígenes JavaScript autorizados**; este proyecto usa el botón de GIS, no URIs de redirección. |
| El backend responde `503: El acceso con Google no está configurado` | Falta `GOOGLE_CLIENT_ID` en el servidor (local `.env` o Vercel). |
| `401: No se pudo verificar tu cuenta de Google` | El ID del front y del back no coinciden, o el token venció. Verificá los dos valores. |
| `Google no confirmó el mail de la cuenta` | La cuenta de Google tiene el mail sin verificar. |
| `429: Demasiados intentos` | Rate limit de 20/autenticación cada 15 min por IP. |
| Entrás, pero no podés reservar | El cliente nuevo tiene teléfono vacío: completá el whatsapp en el formulario del turnero. |
| Sesión cerrada al rato | El JWT dura 1 hora, igual que el login con contraseña: volvé a entrar. |
| Google Cloud no deja iniciar sesión en el navegador integrado de OpenCode ("no es seguro") | Entrá a Google Cloud desde tu navegador habitual; los navegadores integrados en herramientas pueden ser bloqueados por Google. |
