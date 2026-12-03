# Qué cortecito — turnero de barbería

Aplicación web full-stack para reservar turnos de barbería. Un **cliente** se registra o entra con Google, elige profesional, servicio, día y horario, y reserva; un **administrador** gestiona profesionales, servicios, horarios, bloqueos y la agenda completa.

Es una SPA de React + Vite con API REST en Express y base de datos SQL Server. Todo el código y los textos de la interfaz están en español rioplatense.

---

## 1. Requisitos

| Herramienta | Versión | Para qué |
|---|---|---|
| Node.js | `^20.19.0` o `>=22.12.0` | requisito de Vite 8 |
| npm | el que venga con Node | instalar dependencias |
| SQL Server accesible | el proyecto usa Somee (nube) | persistencia de datos |
| Cuenta de Google Cloud | solo para el botón "Continuar con Google" | Client ID de GIS |

No se necesita TypeScript, ORM ni base local: las queries son SQL directo con parámetros (`mssql`).

---

## 2. Arrancar en local

El repo es la raíz del frontend; el backend vive en `server/`. Se necesitan **dos terminales**.

```powershell
# Terminal 1 — frontend (http://localhost:5173)
npm install
npm run dev

# Terminal 2 — backend (http://localhost:3000)
cd server
npm install
npm start
```

El backend se conecta solo a la base: al arrancar hace un "ping" y reintenta si la conexión cae. Para verificar que todo está vivo:

```powershell
curl.exe http://localhost:3000/servicios   # debe devolver JSON con los servicios
```

### Variables de entorno

Los archivos `.env` están ignorados por Git y este repo no incluye plantillas `.env.example`. Creá los archivos indicados abajo con tus propios valores; no los subas al repo. El script de Somee también contiene una cuenta de demostración: no la uses fuera de una demo sin cambiarla (ver [Base de datos](#8-base-de-datos)).

`.env` (frontend, en la raíz del repo):

```dotenv
VITE_API_URL=http://localhost:3000
VITE_GOOGLE_CLIENT_ID=<el-mismo-client-id>.apps.googleusercontent.com
```

`server/.env` (backend):

```dotenv
PORT=3000
usuario_bd=<usuario-de-sql-server>
psw_bd=<contraseña-de-sql-server>
servidor_bd=<servidor>.mssql.somee.com
nombre_bd=<nombre-de-la-base>
JWT_SECRET=<frase-larga-y-aleatoria>
GOOGLE_CLIENT_ID=<el-mismo-client-id>.apps.googleusercontent.com
FRONTEND_URL=http://localhost:5173
GMAIL_USER=<mail-de-gmail>
GMAIL_APP_PASS=<contraseña-de-aplicación-de-gmail>
```

**El `GOOGLE_CLIENT_ID` debe ser el mismo en los dos archivos.** Si falta, el botón sigue visible pero avisa que Google no está configurado: nunca simula un ingreso. El *Client secret* de Google no se usa ni se guarda.

En Vercel se cargan las mismas variables en cada proyecto (front: `VITE_*`; back: el resto). Las `VITE_*` se inyectan en el build, así que cambiarlas exige un redeploy. La guía local de Google Cloud está fuera de este repositorio y no se distribuye con él.

---

## 3. Verificación rápida (sin tests automatizados)

El proyecto no tiene suite de tests; la verificación es de build, sintaxis y endpoints.

```powershell
# En la raíz
npm run lint        # oxlint
npm run build       # genera dist/

# En server/
node --check index.js
node --check conexion.js
node --check autenticacion.js
node --check validaciones.js
node --check mailer.js
node --check rutas/rutasTurnos.js
node --check rutas/rutasSesion.js
node --check rutas/rutasServicios.js
node --check rutas/rutasProfesionales.js
node --check rutas/rutasClientes.js
```

Chequeos de API que no modifican datos:

| Pedido | Resultado esperado |
|---|---|
| `GET /servicios` | `200` con el catálogo |
| `GET /profesionales` sin token | `401` |
| `GET /turnos` sin token | `401` |
| `GET /ruta-inexistente` | `404` |
| `POST /registro` con mail inválido | `400` con mensaje |
| `POST /auth/google` sin `credential` | `400` |
| `POST /registro` con JSON roto | `400` con `"El JSON del pedido no es válido."` |
| `POST /registro` con body mayor a 100 kB | `413` con `"El pedido es demasiado grande."` |
| `POST /servicios` sin `Content-Type: application/json` | `400` (body ausente), nunca `500` |

---

## 4. Cómo demostrarlo (guion sugerido)

1. **Carga inicial**: abrir `http://localhost:5173`. Si la base tarda, aparece el estado de carga; si falla algo, el aviso tiene botón **Reintentar**.
2. **Ingreso con Google** (lo más llamativo): botón "Continuar con Google" → elegir cuenta → el back verifica el ID token y devuelve el JWT propio de la app.
3. **Alta con contraseña**: registro con el campo "WhatsApp (solo números)"; o ingreso con una cuenta existente. Mostrar que un teléfono con letras se rechaza con `400`.
4. **Reservar**: elegir profesional, servicio, fecha y horario. Mostrar que domingo/lunes no están disponibles, que los horarios pasados de hoy no se pueden tomar y que la ventana es de hoy a hoy + 30 días.
5. **Confirmación**: se guarda el turno en SQL Server, se libera el slot en el calendario y se envía mail de confirmación.
6. **Mis turnos**: ver el turno, cancelar con más de 24 h de antelación (si tiene menos, el botón no permite y explica por qué), y reprogramar.
7. **Panel admin**: iniciar con una cuenta de administrador y recorrer Resumen → Profesionales → Servicios → Horarios → Turnos → Agenda. La pestaña activa vive en el hash de la URL (`#admin/resumen`), así que el botón atrás del navegador funciona.
8. **Defensas**: mostrar un ID inválido (`1e2`), un precio fuera de rango o un mail de más de 150 caracteres: la API responde `400`, nunca `500`.

> Para la recuperación de contraseña, el link del mail se arma con `FRONTEND_URL`. Cargá la URL del front que estés usando en la demo; si no, se usa `http://localhost:5173`.

---

## 5. Arquitectura

```
Navegador (React 19 + Vite)
  └─ src/App.jsx ── estado global, pantallas, handlers
       ├─ src/components/… ── UI (cliente, ingreso, admin, comunes)
       ├─ src/utilidades/funciones.js ── fechas, horarios, disponibilidad
       └─ src/servicios/api.js ── fetch con JWT → HTTP JSON
            ↓
Express (server/index.js)
  ├─ helmet + cors + rate limit + express.json()
  ├─ server/autenticacion.js ── JWT propio (1 h) y middleware de admin
  ├─ server/validaciones.js ── validación de entrada compartida
  ├─ server/rutas/*.js ── sesión, clientes, turnos, profesionales, servicios
  └─ server/conexion.js ── pool único a SQL Server
            ↓
SQL Server (BD en Somee)
```

El front **no usa Redux ni Context**: el estado vive en `App.jsx` y baja por props. El rol (`client` / `admin`) del JWT decide qué pantalla se muestra.

---

## 6. Estructura de archivos

```text
mi-barberia/
├─ index.html              # único HTML: <div id="root"> y el script de main.jsx
├─ vite.config.js          # plugin de React
├─ src/
│  ├─ main.jsx             # createRoot + StrictMode
│  ├─ App.jsx              # cerebro de la app
│  ├─ App.css / index.css  # estilos
│  ├─ datos/semilla.js     # horarios fijos de respaldo
│  ├─ servicios/api.js     # capa HTTP
│  ├─ utilidades/funciones.js
│  └─ components/
│     ├─ comunes/      Cabecera, PieDePagina, WhatsApp
│     ├─ ingreso/      IniciarSesion, BotonGoogle
│     ├─ cliente/      Inicio, Calendario, MisTurnos
│     └─ admin/        Admin, Resumen, Profesionales, Servicios, Horarios, Turnos, Agenda, FiltrosTurnos
├─ server/
│  ├─ index.js, conexion.js, autenticacion.js, validaciones.js, mailer.js
│  └─ rutas/            rutasSesion, rutasClientes, rutasTurnos, rutasProfesionales, rutasServicios
├─ BD/                   TurnosBarberia.sql y turnosbarberia.somee.sql
├─ AGENTS.md             # convenciones y reglas del repo
└─ RESUMEN.md            # resumen técnico
```

---

## 7. API REST

| Método | Ruta | Auth | Qué hace |
|---|---|---|---|
| `POST` | `/registro` | no | Alta de cliente |
| `POST` | `/login` | Basic Auth | Login con usuario/email y contraseña |
| `POST` | `/auth/google` | ID token de Google | Verifica el token y devuelve JWT propio |
| `GET` | `/verificar` | JWT | Comprueba que el token siga vigente |
| `POST` | `/recuperar` | no | Envía link de recuperación |
| `POST` | `/restablecer` | token del mail | Cambia la contraseña |
| `GET` | `/clientes/:id/turnos` | JWT | Turnos propios |
| `GET` | `/turnos/disponibles` | JWT | Horarios ocupados de un profesional/fecha |
| `GET` | `/turnos/ocupados` | JWT | Ocupados en un rango (calendario) |
| `GET` | `/turnos` | admin | Toda la agenda |
| `POST` | `/turnos` | JWT | Reservar (transacción `SERIALIZABLE`) |
| `PATCH` | `/turnos/:id/cancelar` | JWT | Baja lógica: libera el horario |
| `PATCH` | `/turnos/:id` | JWT/admin | Editar turno |
| `DELETE` | `/turnos/:id` | admin | Borrado físico |
| `GET`/`POST`/`PATCH`/`DELETE` | `/profesionales` | JWT/admin | CRUD de profesionales |
| `PUT` | `/profesionales/:id/horarios` | admin | Reemplaza el horario semanal |
| `POST` | `/profesionales/:id/bloqueos` | admin | Bloqueos por fecha/hora |
| `GET`/`POST`/`PATCH`/`DELETE` | `/servicios` | JWT/admin | CRUD de servicios |
| `GET` | `/bloqueos`, `/horarios` | JWT | Agenda interna |

Los errores siempre son JSON con `{ "error": "..." }` y un status coherente (`400`, `401`, `403`, `404`, `409`, `413`, `429`, `500`).

---

## 8. Base de datos

Los scripts en `BD/` crean el esquema: `Cliente`, `Administrador`, `Profesional`, `Servicio`, `HorarioLaboral`, `Turno`, `BloqueoHorario`.

- `Cliente.email` es **único**: por eso el login con Google no necesitó columnas nuevas.
- `Turno.horaFin` es una columna calculada: `horaInicio + duracionReal`, así que nunca se desincroniza del servicio.
- `Turno.estado`: `Confirmado` (default), `Completado`, `NoSePresento`, `Cancelado`. Cancelar **no borra** la fila, libera el horario.
- Los scripts incluyen `CHECK` de longitud, estado, precio, duración y teléfono. La API también valida el teléfono. El proyecto no ejecutó `ALTER TABLE` en la base en vivo, así que no se puede asumir que esas restricciones estén aplicadas allí; revisá los datos históricos antes de agregarlas.
- Los índices recomendados al final del script vienen comentados: conviene revisar duplicados antes de crear el índice único de slot.
- `turnosbarberia.somee.sql` siembra una cuenta de administrador **de demostración** con contraseña provisoria en texto plano; el backend la convierte a hash en el primer login. Cambiá la contraseña antes de usar la app fuera de la demo.

---

## 9. Reglas de negocio

- Domingo y lunes cerrados.
- Ventana de reservas: desde hoy hasta hoy + 30 días.
- Atención de 09:00 a 12:00 y de 15:00 a 17:00 (sin turnos al mediodía); si no hay `HorarioLaboral` cargado, se usan los horarios de `semilla.js`.
- Disponibilidad = horario del profesional − turnos ocupados − bloqueos − horarios ya pasados de hoy.
- Cancelar o reprogramar requiere **más de 24 h** de antelación **para el cliente**; el administrador puede hacerlo sin ese límite para corregir la agenda. La UI del cliente oculta el botón cuando no se cumple el plazo.
- Anti doble-reserva: la ocupación se chequea y el `INSERT` se hace dentro de una transacción `SERIALIZABLE`.
- Las reglas principales se validan en el front y en el back. Hay excepciones conocidas en la API que se detallan abajo; no tomes la interfaz como única defensa.
- Los IDs (`1e2`, `0x10` son inválidos), fechas, horas, emails, teléfonos, precios y duraciones se validan antes de tocar la base.

### Limitaciones funcionales conocidas

- Los servicios aceptan duraciones de 1 a 480 minutos, pero la reserva exige que la hora de fin coincida con la grilla de 30 minutos. Duraciones como 45 minutos pueden ser rechazadas aunque el horario alcance.
- El backend comprueba el bloqueo de la hora de inicio, no todos los bloques que abarca un servicio largo. La interfaz los filtra, pero la API debe reforzar esa comprobación.
- En la edición de turnos, la regla de 24 horas se aplica cuando cambia la fecha o la hora; cambios de servicio o profesional enviados directamente a la API no siguen el mismo control.
- Si falla una consulta de disponibilidad que no sea un `401`, la interfaz puede conservar datos anteriores. La reserva se valida de nuevo en el backend, pero la lista de horarios podría estar desactualizada.

---

## 10. Seguridad y decisiones interesantes

- **JWT propio** de 1 hora, firmado con `JWT_SECRET`; el ID token de Google se usa una sola vez y se descarta.
- **Google real**: `google-auth-library` verifica firma, vencimiento, emisor y `audience`; solo se aceptan mails verificados. El cliente nuevo se crea con contraseña aleatoria hasheada.
- **bcryptjs** para contraseñas, con migración automática de contraseñas viejas en texto plano.
- **helmet**, **CORS** con orígenes permitidos (`localhost` y `*.vercel.app`, configurables con `CORS_ORIGINS`) y **rate limiting**: 300 pedidos/15 min global y 20/15 min en autenticación.
- **Zona horaria**: Vercel corre en UTC, pero la barbería es Argentina (UTC−3, sin DST). Las fechas y horas se convierten con `CONVERT(..., 23)` y `CONVERT(varchar(5), ..., 108)` en SQL para que no se corra un día.
- **Pool de conexiones** con ping periódico: la base en Somee tarda en conectar y corta conexiones inactivas; una promesa compartida evita que seis pedidos paralelos abran seis conexiones.
- **Carga inicial** con `Promise.allSettled`: si un pedido falla, los demás igual cargan, y hay botón de reintento. "Mis turnos" se refresca sola cada 20 s y al volver a la pestaña.
- Los mensajes de error del servidor nunca filtran SQL ni datos de infraestructura.

---

## 11. Deploy

Dos proyectos en Vercel (plan Hobby) conectados al mismo repo:

- **Frontend**: raíz del repo, build `vite build`, output `dist/`. Variables `VITE_API_URL` y `VITE_GOOGLE_CLIENT_ID` en Production y Preview.
- **Backend**: root directory `server`, entry `index.js`. Variables de BD, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `FRONTEND_URL` y Gmail en el dashboard.

Cada push a `main` despliega ambos. El repo es público a propósito (plan Hobby). Verificación: `GET https://<api>.vercel.app/servicios` devuelve JSON.

---

## 12. Material de estudio

Hay material de estudio adicional en una carpeta local externa, que no forma parte de este repositorio ni está disponible para otros clones. La documentación mantenida en el repo está en los archivos enlazados abajo.

Dentro del repo, para profundizar: [`RESUMEN.md`](RESUMEN.md) y [`AGENTS.md`](AGENTS.md).

---

## 13. Solución de problemas

| Síntoma | Causa probable |
|---|---|
| La app no carga datos | Backend apagado o `VITE_API_URL` mal cargado (reiniciá Vite). |
| `401` al entrar | Token vencido (1 h) o `JWT_SECRET` distinto entre arranques. |
| `429` | Rate limit: 300/15 min global o 20/15 min en auth. |
| El botón de Google avisa que falta configuración (o la consola muestra `GSI_LOGGER: origin not allowed`) | Falta `VITE_GOOGLE_CLIENT_ID` o `http://localhost:5173` no está en **Orígenes JavaScript autorizados** del Client ID en Google Cloud. Confirmá que es **el mismo Client ID** que usa la app, que el cliente es de tipo **Aplicación web** y que el origen no tiene barra final ni `/*`. |
| `503` en `/auth/google` | Falta `GOOGLE_CLIENT_ID` en `server/.env`. |
| El mail de recuperación no llega | Revisá `GMAIL_USER`, `GMAIL_APP_PASS` y la carpeta de spam. |
| Un horario aparece ocupado y no hay turno | Puede ser un bloqueo del admin (`hora = NULL` significa día completo). |
| Fechas corridas un día | Revisá que las consultas usen los `CONVERT` de zona horaria. |

---

**En una frase**: turnero full-stack con React + Express + SQL Server, auth JWT con roles, login real de Google, reglas de negocio validadas en cliente y servidor, y deploy gratuito en Vercel.
