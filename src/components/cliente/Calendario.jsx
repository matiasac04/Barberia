// Calendario mensual: selector de fecha para reservar.
import { useState } from 'react';
const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
// aIsoLocal: convierte Date a 'YYYY-MM-DD' sin problemas de TZ (usa componentes locales)
const aIsoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Componente controlado: getFreeCount y totalSlots vienen del padre.
function Calendario({ getFreeCount, maxDate, minDate, onSelectDate, selectedDate, totalSlots }) {
  // ── Estado y cálculo del mes visible ──────────────
  // vista arranca en el mes de selectedDate.
  const [vista, setVista] = useState(() => { const a = new Date(`${selectedDate}T00:00:00`); return new Date(a.getFullYear(), a.getMonth(), 1); });
  // monthStart / monthEnd limitan la navegación de meses.
  const monthStart = new Date(vista.getFullYear(), vista.getMonth(), 1);
  // leadingBlanks alinea Lun=0 (getDay() devuelve Dom=0).
  const leadingBlanks = (monthStart.getDay() + 6) % 7;
  const daysInMonth = new Date(vista.getFullYear(), vista.getMonth() + 1, 0).getDate();
  const monthEnd = new Date(vista.getFullYear(), vista.getMonth() + 1, 0);
  // min / max: límites duros del rango de reserva.
  const min = new Date(`${minDate}T00:00:00`);
  const max = new Date(`${maxDate}T00:00:00`);
  // hoyIso: string 'YYYY-MM-DD' de hoy, para marcar la celda de "hoy".
  const hoyIso = aIsoLocal(new Date());
  // cambiarMes: navega al mes anterior/siguiente (o/-1).
  const cambiarMes = (o) => setVista(new Date(vista.getFullYear(), vista.getMonth() + o, 1));
  // dayCells = celdas vacías + días del mes.
  const dayCells = [
    ...Array.from({ length: leadingBlanks }, (_, i) => ({ day: null, key: `b-${i}` })),
    ...Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, key: `d-${i + 1}` })),
  ];
  // ── Render del calendario ─────────────────────────
  return (
    <div className="calendar-shell">
      {/* Flechas deshabilitadas fuera del rango. */}
      <div className="calendar-head">
        <button type="button" className="calendar-nav" aria-label="Mes anterior" disabled={monthStart <= min} onClick={() => cambiarMes(-1)}>‹</button>
        <strong>{MESES[vista.getMonth()]} {vista.getFullYear()}</strong>
        <button type="button" className="calendar-nav" aria-label="Mes siguiente" disabled={monthEnd >= max} onClick={() => cambiarMes(1)}>›</button>
      </div>
      {/* Fila de nombres de días (Lun a Dom). */}
      <div className="calendar-weekdays">{DIAS_SEMANA.map((w) => <span key={w}>{w}</span>)}</div>
      <div className="calendar-grid">
        {dayCells.map(({ day, key }) => {
          // Celda vacía del principio del mes (para alinear columnas).
          if (day === null) return <span key={key} className="calendar-day empty" />;
          const date = new Date(vista.getFullYear(), vista.getMonth(), day);
          const dateIso = aIsoLocal(date);
          // inRange: dentro de [minDate, maxDate].
          const inRange = date >= min && date <= max;
          // freeCount solo se consulta si está en rango.
          const freeCount = inRange ? getFreeCount(dateIso) : null;
          // isClosed: freeCount === null significa domingo/lunes (cerrado).
          const isClosed = freeCount === null;
          const isSelected = dateIso === selectedDate;
          const isToday = dateIso === hoyIso;
          // label: Libre / N libres / Lleno / Cerrado.
          const label = !inRange ? '' : isClosed ? 'Cerrado' : freeCount === 0 ? 'Lleno' : freeCount === totalSlots ? 'Libre' : `${freeCount} libres`;
          // cls: clases CSS según el estado del día.
          const cls = ['calendar-day'];
          if (!inRange) cls.push('off');
          if (isClosed) cls.push('closed');
          if (freeCount === 0) cls.push('full');
          if (isToday) cls.push('today');
          if (isSelected) cls.push('selected');
          return (
            // disabled fuera de rango; el click solo avisa si está en rango.
            <button key={key} type="button" className={cls.join(' ')} disabled={!inRange} aria-pressed={isSelected} onClick={() => { if (inRange) onSelectDate(dateIso); }}>
              <span className="calendar-daynum">{day}</span><small>{label}</small>
            </button>
          );
        })}
      </div>
      {/* Leyenda de colores para que el cliente entienda los estados. */}
      <div className="calendar-legend">
        <span><i className="lg-free" />Libre</span>
        <span><i className="lg-partial" />Parcial</span>
        <span><i className="lg-full" />Lleno</span>
        <span><i className="lg-closed" />Cerrado</span>
      </div>
    </div>
  );
}
export default Calendario;