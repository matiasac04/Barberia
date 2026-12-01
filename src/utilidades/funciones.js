
const formateadorFecha = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }) // formateador de fechas en espa?ol

export const fechaAIso = (value) => { // convierte una fecha a ISO (YYYY-MM-DD)
  const d = value instanceof Date ? value : new Date(`${String(value).trim().split('T')[0]}T00:00:00`) // acepta un Date o un texto
  if (Number.isNaN(d.getTime())) return '' // si no es v?lida, devuelve vac?o
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` // arma el a?o, mes y d?a con dos d?gitos
} // cierra la funci?n

export const esDiaCerrado = (weekday) => weekday === 0 || weekday === 1 // domingo y lunes est?n cerrados

export const formatoFecha = (date) => { // devuelve el d?a y la fecha para mostrar
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return { label: '—', date: 'sin fecha' } // si no es una Date v?lida, devuelve guiones
  const [weekday, day, month] = formateadorFecha.format(date).split(' ') // separa d?a de semana, n?mero y mes
  return { label: weekday.replace(/[.,]/g, ''), date: `${day} ${month}` } // limpia los puntos y devuelve etiqueta + fecha
} // cierra la funci?n

export const patronDelDia = (date) => { // devuelve el patr?n del d?a (mar, mie, etc.)
  const weekday = date.getDay() // toma el n?mero de d?a de la semana
  if (esDiaCerrado(weekday)) return null // si est? cerrado, no hay patr?n
  const mapping = { 2: 'mar', 3: 'mie', 4: 'jue', 5: 'vie', 6: 'sab' } // mapa de n?mero de d?a a patr?n
  return mapping[weekday] ?? null // devuelve el patr?n o null
} // cierra la funci?n

export const datosDelDia = (fechaIso) => { // devuelve los datos del d?a de una fecha ISO
  const iso = fechaAIso(fechaIso) // normaliza la fecha
  if (!iso) return { idDia: 'dom', etiquetaDia: '—', fechaDia: 'sin fecha' } // si no es v?lida, valores por defecto
  const d = new Date(`${iso}T00:00:00`) // la convierte a Date
  const pat = patronDelDia(d) // calcula el patr?n del d?a
  const lbl = formatoFecha(d) // calcula la etiqueta para mostrar
  return { idDia: pat ?? 'dom', etiquetaDia: lbl.label, fechaDia: lbl.date } // devuelve todo junto
} // cierra la funci?n

const MINUTOS_POR_SLOT = 30 // cada turno ocupa 30 minutos
export const DIAS_ATENCION = [2, 3, 4, 5, 6] // d?as h?biles de atenci?n
const patronADia = { mar: 2, mie: 3, jue: 4, vie: 5, sab: 6 } // mapa de patr?n a n?mero de d?a JS

export const horaAMinutos = (time) => { // convierte "HH:MM" a minutos
  if (typeof time !== 'string') return NaN // si no es texto, no es v?lido
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time.trim()) // valida el formato con una expresi?n regular
  if (!m) return NaN // si no coincide, no es v?lido
  const h = Number(m[1]) // toma las horas
  const min = Number(m[2]) // toma los minutos
  if (h > 23 || min > 59) return NaN // valida que est?n en rango
  return h * 60 + min // devuelve los minutos totales
} // cierra la funci?n
export const minutosAHora = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}` // convierte minutos a "HH:MM"

const generarHorariosDelRango = (start, end) => { // genera los horarios entre dos horas
  const slots = [] // lista de horarios
  const s = horaAMinutos(start) // inicio en minutos
  const e = horaAMinutos(end) // fin en minutos
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return slots // si algo est? mal, devuelve la lista vac?a
  for (let m = s; m <= e; m += MINUTOS_POR_SLOT) slots.push(minutosAHora(m)) // de 30 en 30 minutos hasta el final
  return slots // devuelve la lista
} // cierra la funci?n

export const horariosDeLaSemana = (horarioLaboral, idProfesional, patronDia, horariosRespaldo) => { // horarios del d?a seg?n la base o el respaldo
  const diaJS = patronADia[patronDia] // n?mero de d?a en JS
  const rows = (Array.isArray(horarioLaboral) ? horarioLaboral : []).filter((r) => // filtra las filas del profesional y del d?a
    String(r.idProfesional) === String(idProfesional) && Number(r.diaSemana) === diaJS && // compara profesional y d?a
    r.horaEntrada != null && r.horaSalida != null // y que tengan hora de entrada y salida
  ) // cierra el filtro
  if (rows.length === 0) return Array.isArray(horariosRespaldo) ? [...horariosRespaldo] : [] // si no hay filas, usa los horarios fijos
  const ranges = rows.map((r) => ({ start: r.horaEntrada, end: r.horaSalida })) // arma los rangos entrada/salida
  return [...new Set(ranges.flatMap((r) => generarHorariosDelRango(r.start, r.end)))].sort() // genera, quita repetidos y ordena
} // cierra la funci?n

const fechaHoraDelTurno = (booking) => { // arma la fecha y hora de un turno
  if (!booking?.fecha || !booking?.hora) return null // sin fecha o sin hora, no hay fecha

  let dateStr = String(booking.fecha).trim() // toma la fecha sin la hora
  if (dateStr.includes('T')) dateStr = dateStr.split('T')[0] // si trae ISO, se queda con la fecha

  let timeStr = String(booking.hora).trim() // toma la hora
  if (timeStr.includes('T')) timeStr = timeStr.split('T')[1] // si trae ISO, se queda con la hora
  timeStr = timeStr.replace('Z', '').slice(0, 8) // saca la Z y los segundos

  const timeParts = timeStr.split(':') // separa horas, minutos y segundos
  if (timeParts.length >= 2) { // si hay al menos hora y minutos...
    const hh = timeParts[0].padStart(2, '0') // hora con dos d?gitos
    const mm = timeParts[1].padStart(2, '0') // minutos con dos d?gitos
    const ss = (timeParts[2] || '00').padStart(2, '0') // segundos con dos d?gitos (o 00)
    timeStr = `${hh}:${mm}:${ss}` // arma "HH:MM:SS"
  } // cierra el if

  const dt = new Date(`${dateStr}T${timeStr}`) // crea el Date con fecha y hora
  return Number.isNaN(dt.getTime()) ? null : dt // si no es v?lido, devuelve null
} // cierra la funci?n

export const sePuedeCancelar = (booking) => { // se puede cancelar con m?s de 24 horas
  const dt = fechaHoraDelTurno(booking) // calcula la fecha del turno
  if (!dt) return false   // sin fecha v?lida, no se puede
  return (dt.getTime() - Date.now()) / 36e5 > 24 // compara con ahora y pide m?s de 24 horas
} // cierra la funci?n

export const estadoDelTurno = (estado, fechaIso, hora) => { // define el estado del turno
  const e = String(estado ?? '') // normaliza el estado que vino
  if (e === 'Cancelado') return 'Cancelado' // cancelado se mantiene
  if (e === 'Completado') return 'Completado' // completado se mantiene
  if (e === 'NoSePresento') return 'NoSePresento' // no se present? se mantiene
  const dateStr = String(fechaIso ?? '').split('T')[0] // fecha sin la hora
  const yaPaso = dateStr && hora ? new Date(`${dateStr}T${hora}:00`) < new Date() : false // si la fecha/hora ya pas?...
  return yaPaso ? 'Expirado' : 'Confirmado' // devuelve Expirado o Confirmado
} // cierra la funci?n

export const formatoCuentaRegresiva = (booking) => { // texto de la cuenta regresiva
  const dt = fechaHoraDelTurno(booking) // calcula la fecha del turno
  if (!dt) return '' // sin fecha v?lida, no hay texto
  const diff = dt.getTime() - Date.now() // diferencia contra ahora
  if (diff <= 0) return 'Ya pasó' // si ya pas?, dice "Ya pas?"
  const totalMin = Math.floor(diff / 6e4) // minutos totales que faltan
  const days = Math.floor(totalMin / 1440) // d?as
  const hours = Math.floor((totalMin % 1440) / 60) // horas dentro del d?a
  const minutes = totalMin % 60 // minutos dentro de la hora
  const t = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}` // hora del turno para mostrar
  if (days > 0) return `En ${days} día${days === 1 ? '' : 's'} a las ${t}` // si faltan d?as, lo dice
  if (hours > 0) return `Hoy a las ${t} · faltan ${hours} h` // si es hoy, dice la hora y cu?nto falta
  return `En ${Math.max(minutes, 1)} min` // si no, dice los minutos
} // cierra la funci?n

const filasDeBloqueo = (bloqueosPorFecha, idProfesional, fecha) => { // filtra los bloqueos del profesional y la fecha
  if (!Array.isArray(bloqueosPorFecha)) return [] // si no hay lista, devuelve vac?o
  const dateStr = String(fecha).trim().split('T')[0] // fecha sin la hora
  return bloqueosPorFecha.filter((b) => String(b.idProfesional) === String(idProfesional) && String(b.fecha).trim().split('T')[0] === dateStr) // compara profesional y fecha
} // cierra la funci?n

export const bloqueosDeLaFecha = (bloqueosPorFecha, idProfesional, fecha, horariosFijos) => { // horarios bloqueados de una fecha
  const rows = filasDeBloqueo(bloqueosPorFecha, idProfesional, fecha) // toma las filas del d?a
  if (rows.some((r) => r.hora === null || r.hora === undefined || r.hora === '')) return Array.isArray(horariosFijos) ? horariosFijos : [] // si hay un bloqueo sin hora, bloquea el d?a entero
  return rows.map((r) => { // si no, convierte cada hora bloqueada
    const crudo = String(r.hora ?? '').trim().split('T').pop()?.replace('Z', '').replace(/\.\d+$/, '') ?? '' // saca la fecha, la Z y los segundos
    const min = horaAMinutos(crudo) // la pasa a minutos
    return Number.isFinite(min) ? minutosAHora(min) : null // devuelve HH:MM o null
  }).filter(Boolean) // quita los valores nulos
} // cierra la funci?n

export const horariosPasados = (fecha, horarios, ahora = new Date()) => { // horarios de hoy que ya pasaron
  const dateStr = String(fecha).trim().split('T')[0] // fecha sin la hora
  if (dateStr !== fechaAIso(ahora)) return [] // si no es hoy, no hay horarios pasados
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes() // minutos actuales
  return (Array.isArray(horarios) ? horarios : []).filter((s) => horaAMinutos(s) <= minAhora) // filtra los horarios que ya pasaron
} // cierra la funci?n

export const horariosLibresDelDia = (turnosOcupados, idProfesional, fecha, horariosFijos, bloqueosPorFecha, horarioLaboral, duracionMinutos = MINUTOS_POR_SLOT) => { // calcula los horarios libres del d?a
  const pat = patronDelDia(new Date(`${fecha}T00:00:00`)) // patr?n del d?a
  if (!pat) return [] // si es domingo o lunes, no hay horarios
  const daySlots = horariosDeLaSemana(horarioLaboral, idProfesional, pat, horariosFijos) // horarios seg?n la base o el respaldo
  const dateRows = filasDeBloqueo(bloqueosPorFecha, idProfesional, fecha) // bloqueos del d?a
  if (dateRows.some((r) => r.hora === null || r.hora === undefined || r.hora === '')) return [] // si el d?a est? cerrado, no hay libres
  const dateKey = String(fecha).trim().split('T')[0] // fecha sin la hora
  const blocked = new Set([...(turnosOcupados[idProfesional]?.[dateKey] ?? []), ...dateRows.map((r) => r.hora), ...horariosPasados(fecha, daySlots)]) // junta ocupados, bloqueos y horarios pasados
  const duracion = Number(duracionMinutos) > 0 ? Number(duracionMinutos) : MINUTOS_POR_SLOT // duraci?n del servicio (m?nimo 30 minutos)
  return daySlots.filter((s) => { // filtra los horarios del d?a...
    if (blocked.has(s)) return false // si est? bloqueado, lo descarta
    if (duracion > MINUTOS_POR_SLOT) { // si el servicio dura m?s de 30 minutos...
      const inicio = horaAMinutos(s) // minutos de inicio del horario
      for (let m = inicio; m < inicio + duracion; m += MINUTOS_POR_SLOT) { // revisa cada bloque de 30 minutos
        if (blocked.has(minutosAHora(m))) return false // si alguno est? ocupado, descarta el horario
      } // cierra el for
    } // cierra el if
    return true // devuelve el horario libre
  }) // cierra el filtro
} // cierra la funci?n