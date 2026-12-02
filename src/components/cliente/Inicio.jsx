import { useEffect, useState } from 'react'; // Trae el efecto y el estado
import Calendario from './Calendario'; // Calendario de fechas
import PieDePagina from '../comunes/PieDePagina'; // Pie de página
import Cabecera from '../comunes/Cabecera'; // Encabezado
import { horariosLibresDelDia, horariosDeLaSemana, patronDelDia } from '../../utilidades/funciones'; // Funciones de disponibilidad
const iniciales = (name) => name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase(); // Saca las iniciales del nombre
const esDiaCerrado = (ds) => !patronDelDia(new Date(`${ds}T00:00:00`)); // Dice si el día está cerrado
const leerPasoDesdeHash = () => { // Lee el paso desde la URL
  const m = window.location.hash.match(/^#paso-(\d)$/); // Busca el número en el hash
  const n = m ? Number(m[1]) : 1; // Lo convierte en número o usa 1
  return n >= 1 && n <= 5 ? n : 1; // Solo acepta pasos del 1 al 5
};
function BarraPasos({ onPrev, onNext }) { // Botones para volver o avanzar
  return ( // Devuelve la barra de botones
    // Contenedor de la barra
    <div className="step-nav">
      {onPrev && <button type="button" className="step-nav-btn prev" onClick={onPrev}>Volver</button>} {/* BUSCAR BOTON: Botón volver · Boton volver · boton volver */}
      {onNext && <button type="button" className="step-nav-btn next" onClick={onNext}>Siguiente</button>} {/* BUSCAR BOTON: Botón siguiente · Boton siguiente · boton siguiente */}
    </div>
  )
}
function Inicio({ horariosLibres, profesionales, profesionalActual, servicioActual, diaActual, currentUser, nombreCliente, telefonoCliente, bloqueosPorFecha, diaCalendarMax, diaCalendarMin, horariosDelDia, aviso, registrarTurno, cargandoDisponibilidad, proximosTurnos, cantidadOcupados, onCerrarSesion, onVerMisTurnos, horarioLaboral, profesionalSeleccionado, fechaSeleccionada, servicioSeleccionado, horaSeleccionada, horaEstaOcupada, servicios, setNombreCliente, setTelefonoCliente, setProfesionalSeleccionado, setFechaSeleccionada, setServicioSeleccionado, setHoraSeleccionada, enviando, horariosFijos, turnosOcupados, horariosNoDisponibles }) { // Pantalla de reserva del cliente
  const [pasoActual, setPasoActual] = useState(leerPasoDesdeHash); // Paso del formulario en el que estamos
  const [infoVisible, setInfoVisible] = useState(false); // Muestra u oculta la ayuda
  useEffect(() => { // Sincroniza el paso con la URL
    const inicial = leerPasoDesdeHash(); // Paso que viene en la URL
    try { history.replaceState({ paso: inicial }, '', `#paso-${inicial}`); } catch {} // Lo deja en la URL sin recargar
    const onPop = () => setPasoActual(leerPasoDesdeHash()); // Al volver en el historial
    window.addEventListener('popstate', onPop); // Escucha los cambios de historial
    return () => window.removeEventListener('popstate', onPop); // Quita el escucha al salir
  }, []); // Se ejecuta una vez
  const irAlPaso = (n) => { // Cambia al paso indicado
    if (n === pasoActual) return; // Si ya está ahí, no hace nada
    setPasoActual(n); // Actualiza el paso
    try { history.pushState({ paso: n }, '', `#paso-${n}`); } catch {} // Guarda el paso en la URL
  };
  if (!profesionalActual || !servicioActual) return null; // No muestra nada si falta profesional o servicio
  const diaCerrado = diaActual.id === 'dom'; // Domingo es día cerrado
  const duracionSeleccionada = Number(servicioActual?.durationMinutes) > 0 ? Number(servicioActual.durationMinutes) : 30; // Duración del servicio o 30 por defecto
  const cantidadLibres = (bid) => (diaCerrado ? 0 : horariosLibresDelDia(turnosOcupados, bid, fechaSeleccionada, horariosFijos, bloqueosPorFecha, horarioLaboral, duracionSeleccionada).length); // Horarios libres de un profesional
  return ( // Devuelve la pantalla
    // Contenedor principal
    <main className="simple-page">
      <Cabecera /> {/* Encabezado */}
      {/* Barra superior */}
      <section className="simple-card client-topbar">
        <div><h2>Turnero del cliente</h2><p>Reservá en pocos pasos y gestioná tus turnos cuando quieras.{currentUser ? ` Sesión activa: ${currentUser.email}.` : ''}</p></div> {/* BUSCAR TEXTO: Texto y usuario activo */}
        <button type="button" className="client-logout" onClick={onCerrarSesion}>{/* BUSCAR BOTON: Cerrar sesión · Cerrar sesion · boton cerrar sesion */}Cerrar sesión</button>
        <button type="button" className="client-secondary-action" onClick={onVerMisTurnos}>Ver mis turnos</button> {/* BUSCAR BOTON: Va a mis turnos · boton ver mis turnos */}
      </section>
      {/* Columnas de la pantalla */}
      <section className="simple-layout">
        {/* Columna de ayuda */}
        <article className="simple-card">
          {/* Encabezado de la ayuda */}
          <div className="info-head">
            <h2>Cómo funciona</h2> {/* BUSCAR TEXTO: Título · Titulo · Como funciona */}
            <button type="button" className="info-toggle" aria-expanded={infoVisible} onClick={() => setInfoVisible((v) => !v)}>{infoVisible ? 'Ver menos' : 'Ver más'}</button> {/* Abre o cierra la ayuda */}
          </div>
          {/* Cuerpo que se puede ocultar */}
          <div className={`info-body${infoVisible ? ' open' : ''}`}>
            {/* Lista de pasos */}
            <div className="step-list">
              <div><strong>1.</strong><span>Elegí el servicio.</span></div> {/* BUSCAR TEXTO: Paso 1 · Elegi el servicio. */}
              <div><strong>2.</strong><span>Elegí el día.</span></div> {/* BUSCAR TEXTO: Paso 2 · Elegi el dia. */}
              <div><strong>3.</strong><span>Elegí tu barbero.</span></div> {/* BUSCAR TEXTO: Paso 3 · Elegi tu barbero. */}
              <div><strong>4.</strong><span>Tocá un horario libre.</span></div> {/* BUSCAR TEXTO: Paso 4 · Toca un horario libre. */}
              <div><strong>5.</strong><span>Completá tus datos y confirmá.</span></div> {/* BUSCAR TEXTO: Paso 5 · Completa tus datos y confirma. */}
            </div>
            <p className="calendar-hint">Abrimos de martes a sábado. Domingos y lunes no trabajamos. Podés reservar con hasta 30 días de anticipación.</p> {/* BUSCAR TEXTO: Días de atención · Dias de atencion · Abrimos de martes a sabado. Domingos y lunes no trabajamos. Podes reservar con hasta 30 dias de anticipacion. */}
            {/* Datos del local */}
            <div className="simple-summary-box">
              <h3>El local</h3> {/* BUSCAR TEXTO: Título · Titulo */}
              <p><a href="https://www.google.com/maps/search/?api=1&query=Av.+Pellegrini+1234+Rosario+Santa+Fe" target="_blank" rel="noopener noreferrer">Av. Pellegrini 1234 · Rosario, Santa Fe</a></p> {/* BUSCAR TEXTO: Dirección con link · Direccion con link */}
              <p>WhatsApp: 341 227-2301</p> {/* BUSCAR TEXTO: Teléfono · Telefono */}
              <p>De martes a sábado.</p> {/* BUSCAR TEXTO: Horarios · De martes a sabado. */}
              <p><a className="local-link" href="https://instagram.com/barberia" target="_blank" rel="noopener noreferrer">Instagram: @barberia</a></p> {/* BUSCAR TEXTO: Instagram */}
              <iframe className="local-map" src="https://maps.google.com/maps?q=Av.%20Pellegrini%201234%2C%20Rosario%2C%20Santa%20Fe&z=15&output=embed" title="Mapa de la barbería" loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade" /> {/* Mapa del local */}
            </div>
            {/* Último turno confirmado */}
            <div className="simple-summary-box">
              <h3>Último turno confirmado</h3> {/* BUSCAR TEXTO: Título · Titulo · Ultimo turno confirmado */}
              {proximosTurnos[0] ? <p>{proximosTurnos[0].nombreCliente} con {proximosTurnos[0].nombreProfesional} el {proximosTurnos[0].etiquetaDia} a las {proximosTurnos[0].hora}.</p> : <p>Aún no hay reservas confirmadas.</p>} {/* BUSCAR TEXTO: Muestra el turno o el aviso · Aun no hay reservas confirmadas. */}
            </div>
          </div>
        </article>
        {/* Columna de la reserva */}
        <article className="simple-card">
          {/* Encabezado de la reserva */}
          <div className="simple-section-head">
            <h2>Reservar turno</h2> {/* BUSCAR TEXTO: Título · Titulo */}
            <span>{horariosLibres.length === 0 ? 'Sin horarios libres' : `${horariosLibres.length} horarios libres`}</span> {/* Cupos disponibles */}
          </div>
          {/* Barra de progreso */}
          <div className="step-progress" aria-hidden="true">
            <span className="step-progress-label">Paso {pasoActual} de 5</span> {/* Paso actual */}
            <span className="step-progress-bar"><i style={{ width: `${(pasoActual / 5) * 100}%` }} /></span> {/* Ancho de la barra */}
          </div>
          {/* Paso 1: servicio */}
          <div className={`simple-group step-panel${pasoActual === 1 ? ' is-active' : ''}`} data-step="1">
            <div className="step-label"><span className="step-badge">1</span><label>Elegí el servicio</label></div> {/* BUSCAR TEXTO: Etiqueta del paso · Elegi el servicio */}
            {/* Servicios disponibles */}
            <div className="chip-grid service-grid">
              {servicios.map((s) => (
                // Botón de cada servicio
                <button key={s.id} type="button" aria-pressed={servicioSeleccionado === s.id} className={`simple-chip ${servicioSeleccionado === s.id ? 'selected' : ''}`} onClick={() => setServicioSeleccionado(s.id)}>
                  <span>{s.name}{s.durationMinutes ? ` · ${s.durationMinutes} min` : ''}</span> {/* Nombre y duración */}
                  <strong>${s.price.toLocaleString('es-AR')}</strong> {/* Precio */}
                </button>
              ))}
            </div>
            <BarraPasos onNext={() => irAlPaso(2)} /> {/* Va al paso 2 */}
          </div>
          {/* Paso 2: día */}
          <div className={`simple-group step-panel${pasoActual === 2 ? ' is-active' : ''}`} data-step="2">
            <div className="step-label"><span className="step-badge">2</span><label>Elegí el día</label></div> {/* BUSCAR TEXTO: Etiqueta del paso · Elegi el dia */}
            <Calendario selectedDate={fechaSeleccionada} onSelectDate={setFechaSeleccionada} minDate={diaCalendarMin} maxDate={diaCalendarMax} totalSlots={horariosDelDia.length} getFreeCount={(ds) => (esDiaCerrado(ds) ? null : horariosLibresDelDia(turnosOcupados, profesionalSeleccionado, ds, horariosFijos, bloqueosPorFecha, horarioLaboral, duracionSeleccionada).length)} getTotalSlots={(ds) => { const p = patronDelDia(new Date(`${ds}T00:00:00`)); return p ? horariosDeLaSemana(horarioLaboral, profesionalSeleccionado, p, horariosFijos).length : 0; }} /> {/* Calendario con cupos */}
            <p className="calendar-hint">Cada día muestra cuántos horarios quedan libres. Los domingos y lunes están cerrados.</p> {/* BUSCAR TEXTO: Aclaración · Aclaracion · Cada dia muestra cuantos horarios quedan libres. Los domingos y lunes estan cerrados. */}
            <BarraPasos onPrev={() => irAlPaso(1)} onNext={() => irAlPaso(3)} /> {/* Va a los pasos 1 y 3 */}
          </div>
          {/* Paso 3: barbero */}
          <div className={`simple-group step-panel${pasoActual === 3 ? ' is-active' : ''}`} data-step="3">
            <div className="step-label"><span className="step-badge">3</span><label>Elegí el barbero</label></div> {/* BUSCAR TEXTO: Etiqueta del paso · Elegi el barbero */}
            {/* Profesionales disponibles */}
            <div className="chip-grid">
              {profesionales.map((b) => (
                // Botón de cada profesional
                <button key={b.id} type="button" aria-pressed={profesionalSeleccionado === b.id} className={`simple-chip barber-chip ${profesionalSeleccionado === b.id ? 'selected' : ''}`} onClick={() => setProfesionalSeleccionado(b.id)}>
                  <span className="avatar">{iniciales(b.name)}</span> {/* Iniciales */}
                  <span className="barber-chip-text"><strong>{b.name}</strong><small>{diaCerrado ? 'Cerrado hoy' : `${cantidadLibres(b.id)} horarios libres`}</small></span> {/* Nombre y cupos */}
                </button>
              ))}
            </div>
            <BarraPasos onPrev={() => irAlPaso(2)} onNext={() => irAlPaso(4)} /> {/* Va a los pasos 2 y 4 */}
          </div>
          {/* Paso 4: horario */}
          <div className={`simple-group step-panel${pasoActual === 4 ? ' is-active' : ''}`} data-step="4">
            <div className="step-label"><span className="step-badge">4</span><label>Elegí el horario</label></div> {/* BUSCAR TEXTO: Etiqueta del paso · Elegi el horario */}
            {diaCerrado ? (
              // Día cerrado
              <p className="slots-empty">{/* BUSCAR TEXTO: Domingos y lunes estamos cerrados. Elegí un día de martes a sábado para reservar. · Domingos y lunes estamos cerrados. Elegi un dia de martes a sabado para reservar. */}Domingos y lunes estamos cerrados. Elegí un día de martes a sábado para reservar.</p> // Aviso de cerrado
            ) : horariosLibres.length === 0 ? (
              // Sin cupos
              <p className="slots-empty">No quedan horarios libres para {profesionalActual.name} ese día. Probá otra fecha o cambiá de profesional.</p> // Aviso sin cupos
            ) : (
              // Hay cupos
              <>
                {/* Horarios del día */}
                <div className="chip-grid hours-grid">
                  {horariosDelDia.map((slot) => {
                    const taken = horariosNoDisponibles.includes(slot); // El horario ya está ocupado
                    return <button key={slot} type="button" aria-pressed={horaSeleccionada === slot} className={`simple-chip ${horaSeleccionada === slot ? 'selected' : ''} ${taken ? 'occupied' : ''}`} disabled={taken || cargandoDisponibilidad} onClick={() => setHoraSeleccionada(slot)}>{slot}</button>; // Botón del horario
                  })}
                </div>
                {cargandoDisponibilidad ? <p className="hours-hint">Cargando disponibilidad...</p> : <p className="hours-hint">Los horarios tachados ya están ocupados para {profesionalActual.name} ese día.</p>} {/* BUSCAR TEXTO: Estado de la carga */}
              </>
            )}
            <BarraPasos onPrev={() => irAlPaso(3)} onNext={() => irAlPaso(5)} /> {/* Va a los pasos 3 y 5 */}
          </div>
          {/* Paso 5: datos y confirmación */}
          <div className={`simple-group step-panel${pasoActual === 5 ? ' is-active' : ''}`} data-step="5">
            <div className="step-label"><span className="step-badge">5</span><label>Completá tus datos y confirmá</label></div> {/* BUSCAR TEXTO: Etiqueta del paso · Completa tus datos y confirma */}
            {/* Formulario de datos */}
            <form className="simple-form" onSubmit={registrarTurno}>
              <input type="text" placeholder="Nombre y apellido" value={nombreCliente} onChange={(e) => setNombreCliente(e.target.value)} /> {/* BUSCAR TEXTO: campo Nombre y apellido */}
              {/* Celular: solo números */}
              <input
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={20}
                placeholder="Celular (solo números)"
                value={telefonoCliente}
                onChange={(e) => setTelefonoCliente(e.target.value.replace(/\D/g, ''))}
              />
              <button className="simple-submit" type="submit" disabled={enviando}>{enviando ? 'Confirmando...' : 'Confirmar turno'}</button> {/* Confirma el turno */}
            </form>
            <BarraPasos onPrev={() => irAlPaso(4)} /> {/* Va al paso 4 */}
          </div>
          <div className={`simple-feedback ${aviso.type}`}>{aviso.message}</div> {/* Aviso al cliente */}
        </article>
        {/* Resumen del turno */}
        <article className="simple-card">
          {/* Encabezado del resumen */}
          <div className="simple-section-head">
            <h2>Resumen de tu turno</h2> {/* BUSCAR TEXTO: Título · Titulo */}
            <span>{!horaSeleccionada ? 'Sin elegir' : horaEstaOcupada ? 'Ocupado' : 'Disponible'}</span> {/* Estado del horario */}
          </div>
          {/* Detalles elegidos */}
          <ul className="simple-summary-list">
            <li><strong>Barbero:</strong><span>{profesionalActual.name}</span></li> {/* BUSCAR TEXTO: Barbero */}
            <li><strong>Fecha:</strong><span>{diaActual.label} · {diaActual.date}</span></li> {/* BUSCAR TEXTO: Fecha */}
            <li><strong>Horario:</strong><span>{horaSeleccionada || 'Sin seleccionar'}</span></li> {/* BUSCAR TEXTO: Horario */}
            <li><strong>Servicio:</strong><span>{servicioActual.name}{servicioActual.durationMinutes ? ` · ${servicioActual.durationMinutes} min` : ''} · ${servicioActual.price.toLocaleString('es-AR')}</span></li> {/* BUSCAR TEXTO: Servicio */}
            <li className="summary-total"><strong>Total:</strong><span>${servicioActual.price.toLocaleString('es-AR')}</span></li> {/* BUSCAR TEXTO: Total */}
          </ul>
          {/* Próximos turnos */}
          <div className="simple-summary-box">
            <h3>Tus próximos turnos</h3> {/* BUSCAR TEXTO: Título · Titulo · Tus proximos turnos */}
            {proximosTurnos.length > 0 ? (
              // Si hay turnos
              <div className="recent-list">
                {proximosTurnos.map((b) => <div key={b.id}><strong>{b.nombreCliente}</strong><span>{b.nombreProfesional} · {b.nombreServicio} · {b.etiquetaDia} {b.hora}</span></div>)} {/* Cada turno */}
              </div>
            ) : <p>No tenés turnos próximos todavía.</p>} {/* BUSCAR TEXTO: Si no hay turnos · No tenes turnos proximos todavia. */}
          </div>
          {/* Estadísticas */}
          <div className="stats-row">
            <div><strong>{proximosTurnos.length}</strong><span>Próximos</span></div> {/* BUSCAR TEXTO: Cantidad de próximos · Cantidad de proximos */}
            <div><strong>{cantidadOcupados}</strong><span>Horas ocupadas del día</span></div> {/* BUSCAR TEXTO: Horas ocupadas · Horas ocupadas del dia */}
          </div>
        </article>
      </section>
      <PieDePagina /> {/* Pie de página */}
    </main>
  );
}
export default Inicio; // Exporta el componente
