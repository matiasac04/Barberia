const router = require("express").Router(); // crea el enrutador de Express

const { sql, getPool } = require("../conexion"); // importa sql y getPool desde ../conexion
const { jwtMiddleware } = require("../autenticacion"); // importa jwtMiddleware desde ../autenticacion
const { errorId } = require("../validaciones"); // importa errorId desde ../validaciones

router.get("/clientes/:idCliente/turnos", jwtMiddleware, async (req, res) => { // define la ruta GET /clientes/:idCliente/turnos (con token)
  const errId = errorId(req.params.idCliente); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  try { // intenta ejecutar este bloque
    if (Number(req.user.idCliente) !== Number(req.params.idCliente)) { // si se cumple la condición, entra al bloque
      return res.status(403).json({ error: "No tenés permiso para ver los turnos de otro cliente." }); // devuelve devuelve 403 porque no tiene permiso
    } // cierra el bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      .input("idCliente", sql.Int, req.params.idCliente) // pasa el valor como parámetro idCliente
      // ejecuta la consulta SQL que busca los datos
      .query(`
        SELECT t.idTurno, CONVERT(varchar(10), t.fecha, 23) AS fecha, CONVERT(varchar(5), t.horaInicio, 108) AS horaInicio, CONVERT(varchar(5), t.horaFin, 108) AS horaFin, t.duracionReal, t.estado, t.precioTotal, t.idProfesional, t.idServicio, -- trae los datos de cada turno del cliente
               p.nombre + ' ' + p.apellido AS profesional, -- arma el nombre del profesional
               s.nombre AS servicio -- trae el nombre del servicio
        FROM Turno t -- lee de la tabla Turno
        JOIN Profesional p ON t.idProfesional = p.idProfesional -- junta el profesional de cada turno
        JOIN Servicio s ON t.idServicio = s.idServicio -- junta el servicio de cada turno
        WHERE t.idCliente = @idCliente -- filtra por el cliente pedido
        ORDER BY t.fecha DESC -- ordena de más reciente a más viejo
      `); // cierra la consulta SQL
    res.json(result.recordset); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al obtener turnos." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

module.exports = router; // exporta el enrutador con las rutas