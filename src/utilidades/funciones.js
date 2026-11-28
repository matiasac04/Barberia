// Utilidades puras de fechas/horarios: las usan App y los componentes.
// Convención: 'YYYY-MM-DD' con T00:00:00 para anclar medianoche local.

// ── Formato de fechas e ISO ───────────────────────────
// Etiquetas cortas en es-AR: "sáb, 24 oct." (se limpia el punto).
const formateadorFecha = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })

// fechaAIso: normaliza a 'YYYY-MM-DD'; inválida → ''.
export const fechaAIso = (value) => {
  // La T00:00:00 ancla medianoche local (sin ella, UTC-3 corrige el día).
  const d = value instanceof Date ? value : new Date(`${String(value).trim().split('T')[0]}T00:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// esDiaCerrado: domingo (0) y lunes (1).
export const esDiaCerrado = (weekday) => weekday === 0 || weekday === 1

// formatoFecha: { label: 'sáb', date: '24 oct' }.
// Una fecha inválida tiraba RangeError y dejaba la pantalla en blanco.
export const formatoFecha = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return { label: '—', date: 'sin fecha' }
  const [weekday, day, month] = formateadorFecha.format(date).split(' ')
  // es-AR devuelve "sáb," con coma; sin este replace quedaba "sáb, · 28 nov".
  return { label: weekday.replace(/[.,]/g, ''), date: `${day} ${month}` }
}

// patronDelDia: mar..sab o null si cierra; une con HorarioLaboral.
export const patronDelDia = (date) => {
  const weekday = date.getDay()
  if (esDiaCerrado(weekday)) return null
  const mapping = { 2: 'mar', 3: 'mie', 4: 'jue', 5: 'vie', 6: 'sab' }
  return mapping[weekday] ?? null
}

// datosDelDia: idDia/etiquetaDia/fechaDia para las tarjetas.
// fechaAIso ya normaliza; si vino vacía o basura, devuelve un texto seguro.
export const datosDelDia = (fechaIso) => {
  const iso = fechaAIso(fechaIso)
  if (!iso) return { idDia: 'dom', etiquetaDia: '—', fechaDia: 'sin fecha' }
  const d = new Date(`${iso}T00:00:00`)
  const pat = patronDelDia(d)
  const lbl = formatoFecha(d)
  return { idDia: pat ?? 'dom', etiquetaDia: lbl.label, fechaDia: lbl.date }
}

// ── Horarios laborales ────────────────────────────────
// MINUTOS_POR_SLOT: cada turno dura 30 minutos (el paso entre horarios).
const MINUTOS_POR_SLOT = 30
// DIAS_ATENCION: 2=martes … 6=sábado, a la forma de getDay().
export const DIAS_ATENCION = [2, 3, 4, 5, 6]
// Traduce el nombre corto del día (lun/mar/...) al número que usa la DB.
const patronADia = { mar: 2, mie: 3, jue: 4, vie: 5, sab: 6 }

// horaAMinutos: '09:30' → 570; inválida → NaN (antes daba 0).
export const horaAMinutos = (time) => {
  if (typeof time !== 'string') return NaN
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time.trim())
  if (!m) return NaN
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return NaN
  return h * 60 + min
}
// minutosAHora(570) -> '09:30' (la vuelta a texto). Siempre con 2 dígitos.
export const minutosAHora = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

// generarHorariosDelRango: slots de 30' entre dos horas; inválido → [].
const generarHorariosDelRango = (start, end) => {
  const slots = []
  const s = horaAMinutos(start)
  const e = horaAMinutos(end)
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return slots
  // El <= incluye la hora de cierre como último slot.
  for (let m = s; m <= e; m += MINUTOS_POR_SLOT) slots.push(minutosAHora(m))
  return slots
}

// horariosDeLaSemana: filas de la DB; si no hay, usa horariosRespaldo.
export const horariosDeLaSemana = (horarioLaboral, idProfesional, patronDia, horariosRespaldo) => {
  const diaJS = patronADia[patronDia]
  // Id como texto, día como número: 2 === '2' daría false.
  const rows = (Array.isArray(horarioLaboral) ? horarioLaboral : []).filter((r) =>
    String(r.idProfesional) === String(idProfesional) && Number(r.diaSemana) === diaJS &&
    r.horaEntrada != null && r.horaSalida != null
  )
  if (rows.length === 0) return Array.isArray(horariosRespaldo) ? [...horariosRespaldo] : []
  const ranges = rows.map((r) => ({ start: r.horaEntrada, end: r.horaSalida }))
  return [...new Set(ranges.flatMap((r) => generarHorariosDelRango(r.start, r.end)))].sort()
}

// ── Parseo de turnos y estado ─────────────────────────
// fechaHoraDelTurno: normaliza fecha/hora sucias a Date, o null.
const fechaHoraDelTurno = (booking) => {
  if (!booking?.fecha || !booking?.hora) return null

  let dateStr = String(booking.fecha).trim()
  if (dateStr.includes('T')) dateStr = dateStr.split('T')[0]

  let timeStr = String(booking.hora).trim()
  if (timeStr.includes('T')) timeStr = timeStr.split('T')[1]
  timeStr = timeStr.replace('Z', '').slice(0, 8)

  const timeParts = timeStr.split(':')
  if (timeParts.length >= 2) {
    const hh = timeParts[0].padStart(2, '0')
    const mm = timeParts[1].padStart(2, '0')
    const ss = (timeParts[2] || '00').padStart(2, '0')
    timeStr = `${hh}:${mm}:${ss}`
  }

  const dt = new Date(`${dateStr}T${timeStr}`)
  return Number.isNaN(dt.getTime()) ? null : dt
}

// sePuedeCancelar: solo con >24 h (36e5 ms = 1 hora); el backend lo repite.
export const sePuedeCancelar = (booking) => {
  const dt = fechaHoraDelTurno(booking)
  if (!dt) return false  // sin fecha/hora parseable no se arriesga: se prohíbe cancelar
  // '>' estricto: con exactamente 24 h ya no alcanza.
  return (dt.getTime() - Date.now()) / 36e5 > 24
}

// estadoDelTurno: respeta la DB; Confirmado pasado → Expirado.
export const estadoDelTurno = (estado, fechaIso, hora) => {
  const e = String(estado ?? '')
  if (e === 'Cancelado') return 'Cancelado'
  if (e === 'Completado') return 'Completado'
  if (e === 'NoSePresento') return 'NoSePresento'
  const dateStr = String(fechaIso ?? '').split('T')[0]
  const yaPaso = dateStr && hora ? new Date(`${dateStr}T${hora}:00`) < new Date() : false
  return yaPaso ? 'Expirado' : 'Confirmado'
}

// formatoCuentaRegresiva: "En 2 días…", "Hoy…", "En 25 min", "Ya pasó".
export const formatoCuentaRegresiva = (booking) => {
  const dt = fechaHoraDelTurno(booking)
  if (!dt) return ''
  const diff = dt.getTime() - Date.now()
  if (diff <= 0) return 'Ya pasó'
  const totalMin = Math.floor(diff / 6e4)
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const minutes = totalMin % 60
  const t = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
  if (days > 0) return `En ${days} día${days === 1 ? '' : 's'} a las ${t}`
  if (hours > 0) return `Hoy a las ${t} · faltan ${hours} h`
  return `En ${Math.max(minutes, 1)} min`
}

// ── Bloqueos de fecha y disponibilidad ────────────────
// filasDeBloqueo: bloqueos de un profesional para una fecha puntual.
const filasDeBloqueo = (bloqueosPorFecha, idProfesional, fecha) => {
  if (!Array.isArray(bloqueosPorFecha)) return []
  const dateStr = String(fecha).trim().split('T')[0]
  return bloqueosPorFecha.filter((b) => String(b.idProfesional) === String(idProfesional) && String(b.fecha).trim().split('T')[0] === dateStr)
}

// bloqueosDeLaFecha: hora vacía = día completo → devuelve todos los slots.
// La hora se normaliza a 'HH:MM' por si el backend manda segundos o ISO.
export const bloqueosDeLaFecha = (bloqueosPorFecha, idProfesional, fecha, horariosFijos) => {
  const rows = filasDeBloqueo(bloqueosPorFecha, idProfesional, fecha)
  if (rows.some((r) => r.hora === null || r.hora === undefined || r.hora === '')) return Array.isArray(horariosFijos) ? horariosFijos : []
  return rows.map((r) => {
    const crudo = String(r.hora ?? '').trim().split('T').pop()?.replace('Z', '').replace(/\.\d+$/, '') ?? ''
    const min = horaAMinutos(crudo)
    return Number.isFinite(min) ? minutosAHora(min) : null
  }).filter(Boolean)
}

// horariosPasados: solo aplica a hoy; el back también rechaza con 400.
export const horariosPasados = (fecha, horarios, ahora = new Date()) => {
  const dateStr = String(fecha).trim().split('T')[0]
  if (dateStr !== fechaAIso(ahora)) return []
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes()
  // El <= descarta el slot que arranca justo ahora.
  return (Array.isArray(horarios) ? horarios : []).filter((s) => horaAMinutos(s) <= minAhora)
}

// horariosLibresDelDia: laboral − ocupados − bloqueos − pasados de hoy.
export const horariosLibresDelDia = (turnosOcupados, idProfesional, fecha, horariosFijos, bloqueosPorFecha, horarioLaboral, duracionMinutos = MINUTOS_POR_SLOT) => {
  const pat = patronDelDia(new Date(`${fecha}T00:00:00`))
  if (!pat) return []
  const daySlots = horariosDeLaSemana(horarioLaboral, idProfesional, pat, horariosFijos)
  const dateRows = filasDeBloqueo(bloqueosPorFecha, idProfesional, fecha)
  if (dateRows.some((r) => r.hora === null || r.hora === undefined || r.hora === '')) return []
  const dateKey = String(fecha).trim().split('T')[0]
  const blocked = new Set([...(turnosOcupados[idProfesional]?.[dateKey] ?? []), ...dateRows.map((r) => r.hora), ...horariosPasados(fecha, daySlots)])
  const duracion = Number(duracionMinutos) > 0 ? Number(duracionMinutos) : MINUTOS_POR_SLOT
  return daySlots.filter((s) => {
    if (blocked.has(s)) return false
    // Si duración > 30', se descartan inicios que pisan slots ocupados.
    if (duracion > MINUTOS_POR_SLOT) {
      const inicio = horaAMinutos(s)
      for (let m = inicio; m < inicio + duracion; m += MINUTOS_POR_SLOT) {
        if (blocked.has(minutosAHora(m))) return false
      }
    }
    return true
  })
}