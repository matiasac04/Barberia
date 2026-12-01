const router = require("express").Router(); // crea el enrutador de Express

const { sql, getPool } = require("../conexion"); // importa sql y getPool desde ../conexion
const { jwtMiddleware, requireAdmin } = require("../autenticacion"); // importa jwtMiddleware y requireAdmin desde ../autenticacion
const { errorId } = require("../validaciones"); // importa errorId desde ../validaciones

const PRECIO_MAX = 99999999.99; // define PRECIO_MAX
const parsearPrecio = (valor) => { // define la función parsearPrecio
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : NaN; // si se cumple la condición, entra al bloque
  if (typeof valor !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(valor.trim())) return NaN; // si se cumple la condición, devuelve el valor indicado
  return Number(valor.trim()); // devuelve el valor indicado
}; // cierra la función
const parsearEntero = (valor) => { // define la función parsearEntero
  if (typeof valor === "number") return Number.isSafeInteger(valor) ? valor : NaN; // si se cumple la condición, entra al bloque
  if (typeof valor !== "string" || !/^\d+$/.test(valor.trim())) return NaN; // si se cumple la condición, devuelve el valor indicado
  return Number(valor.trim()); // devuelve el valor indicado
}; // cierra la función
const errorServicio = ({ nombre, precio, duracion_minutos }, { parcial = false } = {}) => { // define la función errorServicio
  if (!parcial || nombre !== undefined) { // si se cumple la condición, entra al bloque
    const n = String(nombre ?? "").trim(); // convierte el valor a texto en n
    if (!n) return "El nombre del servicio es obligatorio."; // si se cumple la condición, entra al bloque
    if (n.length > 100) return "El nombre no puede superar los 100 caracteres."; // si se cumple la condición, entra al bloque
  } // cierra el bloque
  if (!parcial || precio !== undefined) { // si se cumple la condición, entra al bloque
    const p = parsearPrecio(precio); // define p
    if (!Number.isFinite(p) || p < 0 || p > PRECIO_MAX) { // si se cumple la condición, entra al bloque
      return `El precio debe ser un número entre 0 y ${PRECIO_MAX}.`; // devuelve el valor indicado
    } // cierra el bloque
  } // cierra el bloque
  if (!parcial || duracion_minutos !== undefined) { // si se cumple la condición, entra al bloque
    const d = parsearEntero(duracion_minutos); // define d
    if (!Number.isFinite(d) || d < 1 || d > 480) { // si se cumple la condición, entra al bloque
      return "La duración debe ser un número entero de minutos entre 1 y 480."; // devuelve el valor indicado
    } // cierra el bloque
  } // cierra el bloque
  return null; // devuelve el valor indicado
}; // cierra la función

router.get("/servicios", async (req, res) => { // define la ruta GET /servicios
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      .query("SELECT idServicio, nombre, precio, duracion_minutos FROM Servicio ORDER BY idServicio"); // ejecuta la consulta que busca los datos
    res.json(result.recordset); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al obtener servicios." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.post("/servicios", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta POST /servicios (solo admin)
  const { nombre, precio, duracion_minutos } = req.body; // toma los campos indicados del cuerpo
  if (!nombre || precio == null || duracion_minutos == null) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "Nombre, precio y duración son obligatorios." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  const errServicio = errorServicio({ nombre, precio, duracion_minutos }); // valida y guarda el error en errServicio
  if (errServicio) return res.status(400).json({ error: errServicio }); // si se cumple, devuelve 400 con el error de validación
  const precioFinal = parsearPrecio(precio); // define precioFinal
  const duracionFinal = parsearEntero(duracion_minutos); // define duracionFinal
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      .input("nombre", sql.VarChar, nombre) // pasa el valor como parámetro nombre
      .input("precio", sql.Decimal(10, 2), precioFinal) // pasa el valor como parámetro precio
      .input("duracion", sql.Int, duracionFinal) // pasa el valor como parámetro duracion
      // ejecuta la consulta SQL que inserta el registro
      .query(`
        INSERT INTO Servicio (nombre, precio, duracion_minutos) -- inserta el servicio nuevo
        OUTPUT INSERTED.idServicio -- devuelve el id del servicio creado
        VALUES (@nombre, @precio, @duracion) -- carga los datos del servicio
      `); // cierra la consulta SQL
    res.status(201).json({ mensaje: "Servicio creado.", idServicio: result.recordset[0].idServicio }); // responde devuelve 201 con el resultado creado
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al crear servicio." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.patch("/servicios/:id", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta PATCH /servicios/:id (solo admin)
  const { nombre, precio, duracion_minutos } = req.body; // toma los campos indicados del cuerpo
  if (nombre === undefined && precio === undefined && duracion_minutos === undefined) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "No hay campos para actualizar." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  const errId = errorId(req.params.id); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  const errServicio = errorServicio({ nombre, precio, duracion_minutos }, { parcial: true }); // valida y guarda el error en errServicio
  if (errServicio) return res.status(400).json({ error: errServicio }); // si se cumple, devuelve 400 con el error de validación
  const precioFinal = parsearPrecio(precio); // define precioFinal
  const duracionFinal = parsearEntero(duracion_minutos); // define duracionFinal
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const set = []; // define set
    const reqPatch = db.request().input("id", sql.Int, req.params.id); // toma reqPatch de los parámetros de la URL
    if (nombre !== undefined) { set.push("nombre = @nombre"); reqPatch.input("nombre", sql.VarChar, nombre); } // si se cumple la condición, entra al bloque
    if (precio !== undefined) { set.push("precio = @precio"); reqPatch.input("precio", sql.Decimal(10, 2), precioFinal); } // si se cumple la condición, entra al bloque
    if (duracion_minutos !== undefined) { set.push("duracion_minutos = @duracion"); reqPatch.input("duracion", sql.Int, duracionFinal); } // si se cumple la condición, entra al bloque
    await reqPatch.query(`UPDATE Servicio SET ${set.join(", ")} WHERE idServicio = @id`); // espera a que termine la operación indicada
    res.json({ mensaje: "Servicio actualizado." }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al actualizar servicio." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.delete("/servicios/:id", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta DELETE /servicios/:id (solo admin)
  const errId = errorId(req.params.id); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
      .query("DELETE FROM Servicio WHERE idServicio = @id"); // ejecuta la consulta que borra el registro
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Servicio no encontrado." }); // si no borró nada, devuelve 404
    res.json({ mensaje: "Servicio eliminado." }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    if (error?.number === 547) { // si es error de clave foránea, hay turnos que lo usan
      return res.status(409).json({ error: "No se puede eliminar el servicio: hay turnos cargados con él." }); // devuelve devuelve 409 por conflicto
    } // cierra el bloque
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al eliminar servicio." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

module.exports = router; // exporta el enrutador con las rutas