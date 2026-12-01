import { useState } from 'react'; // Trae el estado local
const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']; // Nombres de los días
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']; // Nombres de los meses
const aIsoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; // Fecha en formato año-mes-día
function Calendario({ getFreeCount, maxDate, minDate, onSelectDate, selectedDate, totalSlots }) { // Muestra los días y sus cupos
  const [vista, setVista] = useState(() => { const a = new Date(`${selectedDate}T00:00:00`); return new Date(a.getFullYear(), a.getMonth(), 1); }); // Mes que se está viendo
  const monthStart = new Date(vista.getFullYear(), vista.getMonth(), 1); // Primer día del mes
  const leadingBlanks = (monthStart.getDay() + 6) % 7; // Casillas vacías antes del día 1
  const daysInMonth = new Date(vista.getFullYear(), vista.getMonth() + 1, 0).getDate(); // Cantidad de días del mes
  const monthEnd = new Date(vista.getFullYear(), vista.getMonth() + 1, 0); // Último día del mes
  const min = new Date(`${minDate}T00:00:00`); // Fecha mínima permitida
  const max = new Date(`${maxDate}T00:00:00`); // Fecha máxima permitida
  const hoyIso = aIsoLocal(new Date()); // Hoy en formato ISO
  const cambiarMes = (o) => setVista(new Date(vista.getFullYear(), vista.getMonth() + o, 1)); // Cambia de mes
  const dayCells = [ // Arma las celdas del mes
    ...Array.from({ length: leadingBlanks }, (_, i) => ({ day: null, key: `b-${i}` })), // Celdas vacías al principio
    ...Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, key: `d-${i + 1}` })), // Celdas con los días
  ]; // Cierra dayCells
  return ( // Devuelve el calendario
    // Contenedor del calendario
    <div className="calendar-shell">
      {/* Encabezado con los botones de mes */}
      <div className="calendar-head">
        <button type="button" className="calendar-nav" aria-label="Mes anterior" disabled={monthStart <= min} onClick={() => cambiarMes(-1)}>‹</button> {/* Va al mes anterior */}
        <strong>{MESES[vista.getMonth()]} {vista.getFullYear()}</strong> {/* Mes y año */}
        <button type="button" className="calendar-nav" aria-label="Mes siguiente" disabled={monthEnd >= max} onClick={() => cambiarMes(1)}>›</button> {/* Va al mes siguiente */}
      </div> {/* Cierra el encabezado */}
      <div className="calendar-weekdays">{DIAS_SEMANA.map((w) => <span key={w}>{w}</span>)}</div> {/* Días de la semana */}
      {/* Grilla de días */}
      <div className="calendar-grid">
        {dayCells.map(({ day, key }) => { // Recorre cada celda
          if (day === null) return <span key={key} className="calendar-day empty" />; // Celda vacía
          const date = new Date(vista.getFullYear(), vista.getMonth(), day); // Fecha de la celda
          const dateIso = aIsoLocal(date); // Fecha en texto
          const inRange = date >= min && date <= max; // Está dentro del rango permitido
          const freeCount = inRange ? getFreeCount(dateIso) : null; // Cupos libres de ese día
          const isClosed = freeCount === null; // Día cerrado
          const isSelected = dateIso === selectedDate; // Día elegido
          const isToday = dateIso === hoyIso; // Es hoy
          const label = !inRange ? '' : isClosed ? 'Cerrado' : freeCount === 0 ? 'Lleno' : freeCount === totalSlots ? 'Libre' : `${freeCount} libres`; // Texto del día
          const cls = ['calendar-day']; // Clases bases del día
          if (!inRange) cls.push('off'); // Fuera de rango
          if (isClosed) cls.push('closed'); // Cerrado
          if (freeCount === 0) cls.push('full'); // Sin cupos
          if (isToday) cls.push('today'); // Hoy
          if (isSelected) cls.push('selected'); // Elegido
          return ( // Devuelve el botón del día
            // Botón con el número y su estado
            <button key={key} type="button" className={cls.join(' ')} disabled={!inRange} aria-pressed={isSelected} onClick={() => { if (inRange) onSelectDate(dateIso); }}>
              <span className="calendar-daynum">{day}</span><small>{label}</small> {/* Número y estado */}
            </button> // Cierra el botón
          ); // Cierra el return
        })} {/* Cierra la grilla */}
      </div> {/* Cierra la grilla */}
      {/* Leyenda de colores */}
      <div className="calendar-legend">
        <span><i className="lg-free" />Libre</span> {/* Día libre */}
        <span><i className="lg-partial" />Parcial</span> {/* Cupos parciales */}
        <span><i className="lg-full" />Lleno</span> {/* Sin cupos */}
        <span><i className="lg-closed" />Cerrado</span> {/* Día cerrado */}
      </div> {/* Cierra la leyenda */}
    </div> // Cierra el calendario
  ); // Cierra el return
} // Cierra el componente
export default Calendario; // Exporta el componente
