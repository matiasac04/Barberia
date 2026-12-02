import { useState } from 'react'; // trae el hook para el estado de los filtros
import FiltrosTurnos from './FiltrosTurnos';

function Turnos({ profesionales, formularioTurno, etiquetasEstado, clasesEstado, opcionesEstado, turnos, onCambioFormularioTurno, onGuardarTurno, onBorrarTurno, onEmpezarEdicionTurno, servicios, turnoSeleccionado }) { // panel de edición de turnos: recibe listas, formulario y handlers
  const [filtroProfesional, setFiltroProfesional] = useState('todos'); // filtro por profesional, 'todos' por defecto
  const [filtroEstado, setFiltroEstado] = useState('todos'); // filtro por estado, 'todos' por defecto
  const [filtroFecha, setFiltroFecha] = useState(''); // filtro por fecha, vacío por defecto
  const turnosFiltrados = turnos.filter((b) => // aplica los filtros a la lista de turnos
    (filtroProfesional === 'todos' || String(b.idProfesional) === String(filtroProfesional)) && // coincide con el profesional elegido
    (filtroEstado === 'todos' || b.estado === filtroEstado) && // coincide con el estado elegido
    (!filtroFecha || b.fecha === filtroFecha) // coincide con la fecha elegida
  );
  return ( // devuelve el panel
    <article className="simple-card admin-panel">{/* tarjeta contenedora */}
      <h2>Editar turnos</h2>{/* BUSCAR TEXTO: título · titulo */}
      <p className="admin-note">Elegí un turno de la lista para cargarlo en el formulario y editarlo.</p>{/* BUSCAR TEXTO: explicación del panel · explicacion del panel · Elegi un turno de la lista para cargarlo en el formulario y editarlo. */}
      <FiltrosTurnos profesionales={profesionales} etiquetasEstado={etiquetasEstado} filtroProfesional={filtroProfesional} setFiltroProfesional={setFiltroProfesional} filtroEstado={filtroEstado} setFiltroEstado={setFiltroEstado} filtroFecha={filtroFecha} setFiltroFecha={setFiltroFecha} />{/* barra de filtros */}
      <div className="admin-divider"><span>Editar turno</span></div>{/* BUSCAR TEXTO: separador de sección · separador de seccion */}
      {turnoSeleccionado ? ( // si hay un turno elegido, muestra el formulario
        <form className="admin-form admin-booking-form" onSubmit={onGuardarTurno}>{/* al enviar, guarda el turno */}
          <div className="admin-inline-grid">{/* nombre y celular en la misma fila */}
            <input type="text" placeholder="Nombre del cliente" maxLength={100} value={formularioTurno.nombreCliente} onChange={(e) => onCambioFormularioTurno((p) => ({ ...p, nombreCliente: e.target.value }))} />{/* BUSCAR TEXTO: campo Nombre del cliente */}
            <input // celular: se cargan sólo números
              type="tel" // tipo teléfono
              inputMode="numeric" // teclado numérico
              pattern="[0-9]*" // acepta sólo dígitos
              maxLength={20} // hasta 20 caracteres
              placeholder="Celular (solo números)" // texto guía
              value={formularioTurno.telefonoCliente} // valor del formulario
              onChange={(e) => onCambioFormularioTurno((p) => ({ ...p, telefonoCliente: e.target.value.replace(/\D/g, '') }))} // saca lo que no sea número
            />
          </div>
          <div className="admin-inline-grid">{/* profesional y servicio en la misma fila */}
            <select value={formularioTurno.idProfesional} onChange={(e) => onCambioFormularioTurno((p) => ({ ...p, idProfesional: e.target.value }))}>{/* elige profesional */}
              {profesionales.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}{/* opción por profesional */}
            </select>
            <select value={formularioTurno.idServicio} onChange={(e) => onCambioFormularioTurno((p) => ({ ...p, idServicio: e.target.value }))}>{/* elige servicio */}
              {servicios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}{/* opción por servicio */}
            </select>
          </div>
          <div className="admin-inline-grid">{/* fecha y hora en la misma fila */}
            <input type="date" value={formularioTurno.fecha} onChange={(e) => onCambioFormularioTurno((p) => ({ ...p, fecha: e.target.value }))} />{/* fecha del turno */}
            <input type="time" value={formularioTurno.hora} onChange={(e) => onCambioFormularioTurno((p) => ({ ...p, hora: e.target.value }))} />{/* hora del turno */}
          </div>
          <div className="admin-inline-grid">{/* estado y botón de guardado */}
            <select value={formularioTurno.estado} onChange={(e) => onCambioFormularioTurno((p) => ({ ...p, estado: e.target.value }))}>{/* elige estado */}
              {opcionesEstado.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}{/* opción por estado */}
            </select>
            <button className="simple-submit" type="submit">Guardar turno</button>{/* BUSCAR BOTON: guarda los cambios · boton guardar turno */}
          </div>
        </form>
      ) : <p className="admin-note">No hay turnos para editar.</p>}{/* BUSCAR TEXTO: si no hay turnos, avisa */}
      <div className="admin-list">{/* lista de turnos filtrados */}
        {turnosFiltrados.map((b) => ( // recorre los turnos filtrados
          <div key={b.id} className="admin-row admin-booking-row">{/* fila del turno */}
            <div>{/* datos del turno */}
              <strong>{b.nombreCliente}</strong>{/* nombre del cliente */}
              <span>{b.nombreProfesional} · {b.nombreServicio} · {b.fecha} · {b.hora} · Tel: {b.telefonoCliente}</span>{/* profesional, servicio, fecha y hora */}
              <span className={`booking-status ${clasesEstado[b.estado] ?? 'status-cancelled'}`}>{etiquetasEstado[b.estado] ?? b.estado}</span>{/* estado con su clase y etiqueta */}
            </div>
            <div className="admin-row-actions">{/* botones de la fila */}
              <button type="button" className="auth-submit tertiary" onClick={() => onEmpezarEdicionTurno(b)}>Editar</button>{/* BUSCAR BOTON: carga el turno en el formulario · boton editar */}
              <button type="button" className="booking-cancel" onClick={() => onBorrarTurno(b.id)}>Eliminar</button>{/* BUSCAR BOTON: pide borrar el turno · boton eliminar */}
            </div>
          </div>
        ))}
        {turnosFiltrados.length === 0 ? <p className="admin-empty">No hay turnos que coincidan con los filtros.</p> : null}{/* BUSCAR TEXTO: aviso si no hay resultados */}
      </div>
    </article>
  );
}
export default Turnos; // exporta el componente para usarlo en Admin
