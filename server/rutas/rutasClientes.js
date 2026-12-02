const router = require("express").Router();

const { sql, getPool } = require("../conexion");
const { jwtMiddleware } = require("../autenticacion");
const { errorId } = require("../validaciones");

router.get("/clientes/:idCliente/turnos", jwtMiddleware, async (req, res) => {
  const errId = errorId(req.params.idCliente); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });
  try {
    if (Number(req.user.idCliente) !== Number(req.params.idCliente)) {
      return res.status(403).json({ error: "No tenés permiso para ver los turnos de otro cliente." }); // devuelve devuelve 403 porque no tiene permiso
    }
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request()
      .input("idCliente", sql.Int, req.params.idCliente) // pasa el valor como parámetro idCliente
      // ejecuta la consulta SQL que busca los datos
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
    res.status(500).json({ error: "Error al obtener turnos." }); // responde devuelve 500 porque falló la operación
  }
});

module.exports = router; // exporta el enrutador con las rutas