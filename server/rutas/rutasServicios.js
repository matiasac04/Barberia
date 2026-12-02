const router = require("express").Router();

const { sql, getPool } = require("../conexion");
const { jwtMiddleware, requireAdmin } = require("../autenticacion");
const { errorId } = require("../validaciones");

const PRECIO_MAX = 99999999.99;  // tope de precio: decimal(10,2)
const parsearPrecio = (valor) => {  // acepta número o texto con punto y hasta 2 decimales
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : NaN;  // si es número, lo devuelve solo si es finito
  if (typeof valor !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(valor.trim())) return NaN;  // solo dígitos, con punto y hasta 2 decimales
  return Number(valor.trim());
};
const parsearEntero = (valor) => {  // acepta un número entero o un texto de solo dígitos
  if (typeof valor === "number") return Number.isSafeInteger(valor) ? valor : NaN;  // si es número, lo devuelve solo si es entero seguro
  if (typeof valor !== "string" || !/^\d+$/.test(valor.trim())) return NaN;  // solo dígitos
  return Number(valor.trim());
};
const errorServicio = ({ nombre, precio, duracion_minutos }, { parcial = false } = {}) => {  // valida los campos; con parcial=true solo revisa los que vienen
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
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()
      .query("SELECT idServicio, nombre, precio, duracion_minutos FROM Servicio ORDER BY idServicio");  // ejecuta la consulta que busca los datos
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener servicios." });  // responde devuelve 500 porque falló la operación
  }
});

router.post("/servicios", jwtMiddleware, requireAdmin, async (req, res) => {
  const { nombre, precio, duracion_minutos } = req.body;
  if (!nombre || precio == null || duracion_minutos == null) {
    return res.status(400).json({ error: "Nombre, precio y duración son obligatorios." });  // devuelve devuelve 400 con el error de validación
  }
  const errServicio = errorServicio({ nombre, precio, duracion_minutos });  // valida y guarda el error en errServicio
  if (errServicio) return res.status(400).json({ error: errServicio });
  const precioFinal = parsearPrecio(precio);
  const duracionFinal = parsearEntero(duracion_minutos);
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()
      .input("nombre", sql.VarChar, String(nombre).trim())  // pasa el valor como parámetro nombre, sin espacios de más
      .input("precio", sql.Decimal(10, 2), precioFinal)  // pasa el valor como parámetro precio
      .input("duracion", sql.Int, duracionFinal)  // pasa el valor como parámetro duracion

      .query(`
        INSERT INTO Servicio (nombre, precio, duracion_minutos)
        OUTPUT INSERTED.idServicio
        VALUES (@nombre, @precio, @duracion)
      `);
    res.status(201).json({ mensaje: "Servicio creado.", idServicio: result.recordset[0].idServicio });  // responde devuelve 201 con el resultado creado
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al crear servicio." });  // responde devuelve 500 porque falló la operación
  }
});

router.patch("/servicios/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const { nombre, precio, duracion_minutos } = req.body;
  if (nombre === undefined && precio === undefined && duracion_minutos === undefined) {
    return res.status(400).json({ error: "No hay campos para actualizar." });  // devuelve devuelve 400 con el error de validación
  }
  const errId = errorId(req.params.id);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });
  const errServicio = errorServicio({ nombre, precio, duracion_minutos }, { parcial: true });  // valida y guarda el error en errServicio
  if (errServicio) return res.status(400).json({ error: errServicio });
  const precioFinal = parsearPrecio(precio);
  const duracionFinal = parsearEntero(duracion_minutos);
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const set = [];  // guarda las columnas que se van a actualizar
    const reqPatch = db.request().input("id", sql.Int, req.params.id);  // toma reqPatch de los parámetros de la URL
    // Cada if suma al SET solo el campo que vino en el body; los ausentes quedan como estaban
    if (nombre !== undefined) { set.push("nombre = @nombre"); reqPatch.input("nombre", sql.VarChar, String(nombre).trim()); }  // columna y valor de nombre
    if (precio !== undefined) { set.push("precio = @precio"); reqPatch.input("precio", sql.Decimal(10, 2), precioFinal); }  // columna y valor de precio
    if (duracion_minutos !== undefined) { set.push("duracion_minutos = @duracion"); reqPatch.input("duracion", sql.Int, duracionFinal); }  // columna y valor de duración
    const result = await reqPatch.query(`UPDATE Servicio SET ${set.join(", ")} WHERE idServicio = @id`);  // espera a que termine la operación indicada
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Servicio no encontrado." });  // si no actualizó nada, el id no existe
    res.json({ mensaje: "Servicio actualizado." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al actualizar servicio." });  // responde devuelve 500 porque falló la operación
  }
});

router.delete("/servicios/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()
      .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
      .query("DELETE FROM Servicio WHERE idServicio = @id");  // ejecuta la consulta que borra el registro
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Servicio no encontrado." });  // si no borró nada, devuelve 404
    res.json({ mensaje: "Servicio eliminado." });
  } catch (error) {
    if (error?.number === 547) {  // si es error de clave foránea, hay turnos que lo usan
      return res.status(409).json({ error: "No se puede eliminar el servicio: hay turnos cargados con él." });  // devuelve devuelve 409 por conflicto
    }
    console.error(error);
    res.status(500).json({ error: "Error al eliminar servicio." });  // responde devuelve 500 porque falló la operación
  }
});

module.exports = router;  // exporta el enrutador con las rutas