const router = require("express").Router();

// `sql` (tipos) y `getPool()` (conexión compartida a SQL Server).
const { sql, getPool } = require("../conexion");
const { jwtMiddleware } = require("../autenticacion");
// errorId convierte el :idCliente de la URL en un 400 claro si no es entero.
const { errorId } = require("../validaciones");

// ── Turnos del cliente ────────────────────────────────
// GET /clientes/:idCliente/turnos — lista los turnos del cliente logueado.
router.get("/clientes/:idCliente/turnos", jwtMiddleware, async (req, res) => {
  const errId = errorId(req.params.idCliente);
  if (errId) return res.status(400).json({ error: errId });
  try {
    // OJO: anti-IDOR; Number() en ambos lados (JWT number vs URL string).
    if (Number(req.user.idCliente) !== Number(req.params.idCliente)) {
      return res.status(403).json({ error: "No tenés permiso para ver los turnos de otro cliente." });
    }
    const db = await getPool();
    // El WHERE usa SÍ o SÍ el id del cliente validado arriba: a la base nunca
    // llega otro idCliente que el del token (el de la URL ya coincidió).
    const result = await db.request()
      .input("idCliente", sql.Int, req.params.idCliente)
      .query(`
        SELECT t.idTurno, CONVERT(varchar(10), t.fecha, 23) AS fecha, CONVERT(varchar(5), t.horaInicio, 108) AS horaInicio, CONVERT(varchar(5), t.horaFin, 108) AS horaFin, t.duracionReal, t.estado, t.precioTotal, t.idProfesional, t.idServicio,
               p.nombre + ' ' + p.apellido AS profesional,
               s.nombre AS servicio
        FROM Turno t
        JOIN Profesional p ON t.idProfesional = p.idProfesional
        JOIN Servicio s ON t.idServicio = s.idServicio
        WHERE t.idCliente = @idCliente
        ORDER BY t.fecha DESC
      `);
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener turnos." });
  }
});

// El router se monta sin prefijo en index.js; el path completo de este
// endpoint es /clientes/:idCliente/turnos.
module.exports = router;