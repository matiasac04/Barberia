const router = require("express").Router();

// `sql` aporta los tipos para parametrizar cada .input() y `getPool()` entrega
// la conexión compartida a SQL Server.
const { sql, getPool } = require("../conexion");
const { jwtMiddleware, requireAdmin } = require("../autenticacion");
// errorId valida el :id de la URL antes de pasarlo a sql.Int.
const { errorId } = require("../validaciones");

const PRECIO_MAX = 99999999.99;
const parsearPrecio = (valor) => {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : NaN;
  if (typeof valor !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(valor.trim())) return NaN;
  return Number(valor.trim());
};
const parsearEntero = (valor) => {
  if (typeof valor === "number") return Number.isSafeInteger(valor) ? valor : NaN;
  if (typeof valor !== "string" || !/^\d+$/.test(valor.trim())) return NaN;
  return Number(valor.trim());
};
const errorServicio = ({ nombre, precio, duracion_minutos }, { parcial = false } = {}) => {
  if (!parcial || nombre !== undefined) {
    const n = String(nombre ?? "").trim();
    if (!n) return "El nombre del servicio es obligatorio.";
    if (n.length > 100) return "El nombre no puede superar los 100 caracteres.";
  }
  if (!parcial || precio !== undefined) {
    const p = parsearPrecio(precio);
    if (!Number.isFinite(p) || p < 0 || p > PRECIO_MAX) {
      return `El precio debe ser un número entre 0 y ${PRECIO_MAX}.`;
    }
  }
  if (!parcial || duracion_minutos !== undefined) {
    const d = parsearEntero(duracion_minutos);
    if (!Number.isFinite(d) || d < 1 || d > 480) {
      return "La duración debe ser un número entero de minutos entre 1 y 480.";
    }
  }
  return null;
};

router.get("/servicios", async (req, res) => {
  try {
    const db = await getPool();
    const result = await db.request()
      .query("SELECT idServicio, nombre, precio, duracion_minutos FROM Servicio ORDER BY idServicio");
    // result.recordset es el array de filas: se manda tal cual (sin envoltorio)
    // y el frontend lo consume directo como lista.
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener servicios." });
  }
});

// POST /servicios — crea uno nuevo (solo admin).
router.post("/servicios", jwtMiddleware, requireAdmin, async (req, res) => {
  const { nombre, precio, duracion_minutos } = req.body;
  // OJO: precio 0 es válido, por eso se compara con == null.
  if (!nombre || precio == null || duracion_minutos == null) {
    return res.status(400).json({ error: "Nombre, precio y duración son obligatorios." });
  }
  const errServicio = errorServicio({ nombre, precio, duracion_minutos });
  if (errServicio) return res.status(400).json({ error: errServicio });
  const precioFinal = parsearPrecio(precio);
  const duracionFinal = parsearEntero(duracion_minutos);
  try {
    const db = await getPool();
    const result = await db.request()
      .input("nombre", sql.VarChar, nombre)
      .input("precio", sql.Decimal(10, 2), precioFinal)
      .input("duracion", sql.Int, duracionFinal)
      .query(`
        INSERT INTO Servicio (nombre, precio, duracion_minutos)
        OUTPUT INSERTED.idServicio
        VALUES (@nombre, @precio, @duracion)
      `);
    res.status(201).json({ mensaje: "Servicio creado.", idServicio: result.recordset[0].idServicio });
  } catch (error) {
    // Único logueo del error real; al cliente le llega solo el mensaje genérico
    // para no filtrar datos internos de la base.
    console.error(error);
    res.status(500).json({ error: "Error al crear servicio." });
  }
});

// PATCH /servicios/:id — actualización parcial (solo admin).
router.patch("/servicios/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const { nombre, precio, duracion_minutos } = req.body;
  // Si no viene NADA, no hay nada que hacer → 400 (evita un UPDATE vacío).
  if (nombre === undefined && precio === undefined && duracion_minutos === undefined) {
    return res.status(400).json({ error: "No hay campos para actualizar." });
  }
  const errId = errorId(req.params.id);
  if (errId) return res.status(400).json({ error: errId });
  const errServicio = errorServicio({ nombre, precio, duracion_minutos }, { parcial: true });
  if (errServicio) return res.status(400).json({ error: errServicio });
  const precioFinal = parsearPrecio(precio);
  const duracionFinal = parsearEntero(duracion_minutos);
  try {
    const db = await getPool();
    const set = [];
    // OJO: un solo request parametrizado; el SET lleva solo columnas hardcodeadas.
    const reqPatch = db.request().input("id", sql.Int, req.params.id);
    if (nombre !== undefined) { set.push("nombre = @nombre"); reqPatch.input("nombre", sql.VarChar, nombre); }
    if (precio !== undefined) { set.push("precio = @precio"); reqPatch.input("precio", sql.Decimal(10, 2), precioFinal); }
    if (duracion_minutos !== undefined) { set.push("duracion_minutos = @duracion"); reqPatch.input("duracion", sql.Int, duracionFinal); }
    await reqPatch.query(`UPDATE Servicio SET ${set.join(", ")} WHERE idServicio = @id`);
    res.json({ mensaje: "Servicio actualizado." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al actualizar servicio." });
  }
});

// DELETE /servicios/:id — borrado físico (solo admin).
router.delete("/servicios/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);
  if (errId) return res.status(400).json({ error: errId });
  try {
    const db = await getPool();
    // Borrado físico real (DELETE), con WHERE por id: si el id no existe, la
    // query no borra nada y no falla.
    const result = await db.request()
      .input("id", sql.Int, req.params.id)
      .query("DELETE FROM Servicio WHERE idServicio = @id");
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Servicio no encontrado." });
    res.json({ mensaje: "Servicio eliminado." });
  } catch (error) {
    // OJO: 547 = FK: el servicio tiene turnos → 409 en vez de 500.
    if (error?.number === 547) {
      return res.status(409).json({ error: "No se puede eliminar el servicio: hay turnos cargados con él." });
    }
    console.error(error);
    res.status(500).json({ error: "Error al eliminar servicio." });
  }
});

// El router se monta en index.js sin prefijo: los paths "/servicios" de acá
// son las rutas reales de la API.
module.exports = router;