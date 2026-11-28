CREATE DATABASE TurnosBarberia;

USE TurnosBarberia;


CREATE TABLE Profesional (
    idProfesional INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(100),
    apellido VARCHAR(100),
    email VARCHAR(150) UNIQUE,
    telefono VARCHAR(20),
    activo BIT DEFAULT 1,
    -- Defensa en profundidad: la API ya valida esto, pero si algún script o
    -- herramienta externa escribe directo, la base tampoco acepta basura.
    -- No se agrega CHECK de teléfono porque hay filas históricas con dígitos
    -- inválidos (verificadas el 2026-11-28); agregarlo rompería esos datos.
    CONSTRAINT CK_Profesional_Nombre CHECK (nombre IS NOT NULL AND LEN(LTRIM(RTRIM(nombre))) BETWEEN 1 AND 100),
    CONSTRAINT CK_Profesional_Apellido CHECK (apellido IS NULL OR LEN(apellido) <= 100),
    CONSTRAINT CK_Profesional_Email CHECK (email IS NULL OR (LEN(email) BETWEEN 3 AND 150 AND email LIKE '%@%.%')),
    CONSTRAINT CK_Profesional_Activo CHECK (activo IN (0, 1))
);

CREATE TABLE Cliente (
    idCliente INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(100),
    apellido VARCHAR(100),
    email VARCHAR(150) UNIQUE,
    telefono VARCHAR(20),
    password VARCHAR(255),
    -- Recuperación de contraseña: se guarda el SHA-256 (64 caracteres hex) del
    -- token que viaja en el link del mail, NUNCA el token en claro. tokenExpira
    -- define la ventana de validez (1 hora). Ambos quedan en NULL cuando no hay
    -- un pedido de recuperación pendiente o después de usarlo.
    tokenRecuperacion VARCHAR(64) NULL,
    tokenExpira DATETIME NULL,
    CONSTRAINT CK_Cliente_Nombre CHECK (nombre IS NOT NULL AND LEN(LTRIM(RTRIM(nombre))) BETWEEN 1 AND 100),
    CONSTRAINT CK_Cliente_Apellido CHECK (apellido IS NULL OR LEN(apellido) <= 100),
    CONSTRAINT CK_Cliente_Email CHECK (email IS NOT NULL AND LEN(email) BETWEEN 3 AND 150 AND email LIKE '%@%.%'),
    CONSTRAINT CK_Cliente_Token CHECK (tokenRecuperacion IS NULL OR (LEN(tokenRecuperacion) = 64 AND tokenRecuperacion NOT LIKE '%[^0-9a-f]%'))
);

CREATE TABLE Administrador (
    idAdmin INT IDENTITY(1,1) PRIMARY KEY,
    usuario VARCHAR(50) UNIQUE,
    password VARCHAR(255),
    nombre VARCHAR(100),
    apellido VARCHAR(100),
    email VARCHAR(150),
    CONSTRAINT CK_Admin_Usuario CHECK (usuario IS NOT NULL AND LEN(LTRIM(RTRIM(usuario))) BETWEEN 1 AND 50),
    CONSTRAINT CK_Admin_Nombre CHECK (nombre IS NULL OR LEN(nombre) <= 100),
    CONSTRAINT CK_Admin_Apellido CHECK (apellido IS NULL OR LEN(apellido) <= 100),
    CONSTRAINT CK_Admin_Email CHECK (email IS NULL OR (LEN(email) BETWEEN 3 AND 150 AND email LIKE '%@%.%'))
);

CREATE TABLE Servicio (
    idServicio INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(100),
    precio DECIMAL(10, 2),
    duracion_minutos INT,
    CONSTRAINT CK_Servicio_Nombre CHECK (nombre IS NOT NULL AND LEN(LTRIM(RTRIM(nombre))) BETWEEN 1 AND 100),
    -- DECIMAL(10,2) admite hasta 99999999.99; por encima SQL redondea o falla.
    CONSTRAINT CK_Servicio_Precio CHECK (precio IS NOT NULL AND precio BETWEEN 0 AND 99999999.99),
    CONSTRAINT CK_Servicio_Duracion CHECK (duracion_minutos BETWEEN 1 AND 480)
);

CREATE TABLE HorarioLaboral (
    idHorario INT IDENTITY(1,1) PRIMARY KEY,
    idProfesional INT REFERENCES Profesional(idProfesional),
    diaSemana INT,
    horaEntrada TIME(0),
    horaSalida TIME(0),
    CONSTRAINT CK_Horario_Dia CHECK (diaSemana BETWEEN 0 AND 6),
    CONSTRAINT CK_Horario_Rango CHECK (horaEntrada IS NOT NULL AND horaSalida IS NOT NULL AND horaEntrada < horaSalida)
);

-- Turno.horaFin es una columna calculada: se deriva de la hora de inicio + la
-- duración real, así que nunca puede quedar desincronizada con el servicio.
-- OJO con el estado: los valores que usa la app son 'Confirmado' (default),
-- 'Completado', 'NoSePresento' y 'Cancelado'. 'Cancelado' NO borra la fila:
-- libera el horario y deja el turno en el historial.
CREATE TABLE Turno (
    idTurno INT IDENTITY(1,1) PRIMARY KEY,
    idProfesional INT REFERENCES Profesional(idProfesional),
    idCliente INT REFERENCES Cliente(idCliente),
    idServicio INT REFERENCES Servicio(idServicio),
    fecha DATE,
    horaInicio TIME(0),
    duracionReal INT,
    horaFin AS DATEADD(minute, duracionReal, horaInicio),
    precioTotal DECIMAL(10, 2),
    telefono VARCHAR(20),
    estado VARCHAR(20) DEFAULT 'Confirmado',
    CONSTRAINT CK_Turno_Estado CHECK (estado IN ('Confirmado', 'Completado', 'NoSePresento', 'Cancelado')),
    CONSTRAINT CK_Turno_Duracion CHECK (duracionReal BETWEEN 1 AND 480),
    CONSTRAINT CK_Turno_Precio CHECK (precioTotal IS NOT NULL AND precioTotal >= 0),
    -- Igual que en Profesional/Cliente: hay turnos históricos con teléfono
    -- inválido, así que la integridad del teléfono se deja en la API.
    CONSTRAINT CK_Turno_Fecha CHECK (fecha IS NOT NULL)
);

-- BloqueoHorario: bloqueo puntual del admin. hora = NULL significa "día
-- completo bloqueado" (ver bloqueosDeLaFecha en el frontend).
CREATE TABLE BloqueoHorario (
    idBloqueo      INT IDENTITY(1,1) PRIMARY KEY,
    idProfesional  INT REFERENCES Profesional(idProfesional),
    fecha          DATE,
    hora           VARCHAR(5),
    CONSTRAINT CK_Bloqueo_Fecha CHECK (fecha IS NOT NULL),
    CONSTRAINT CK_Bloqueo_Hora CHECK (
        hora IS NULL OR
        (LEN(hora) = 5 AND hora LIKE '[0-2][0-9]:[0-5][0-9]' AND LEFT(hora, 2) <= '23')
    )
);

-- ── Índices recomendados ──────────────────────────────
-- El backend valida la ocupación de un horario y recién después inserta, dentro
-- de una transacción SERIALIZABLE, así que la doble reserva ya está cubierta a
-- nivel aplicación. Este índice la cubre TAMBIÉN a nivel base (defensa en
-- profundidad) y además acelera las consultas de disponibilidad, que son las
-- que más pegan a la base.
--
-- Antes de crearlo, revisá que no haya turnos duplicados (si los hay, el
-- CREATE falla y hay que resolverlos antes):
--   SELECT idProfesional, fecha, horaInicio, COUNT(*) AS n
--   FROM Turno WHERE estado <> 'Cancelado'
--   GROUP BY idProfesional, fecha, horaInicio HAVING COUNT(*) > 1;
--
-- CREATE UNIQUE INDEX UX_Turno_Slot ON Turno (idProfesional, fecha, horaInicio)
--   WHERE estado <> 'Cancelado';
-- CREATE INDEX IX_Turno_Cliente ON Turno (idCliente, fecha);
-- CREATE INDEX IX_HorarioProfesional ON HorarioLaboral (idProfesional, diaSemana);
-- CREATE INDEX IX_BloqueoProfesional ON BloqueoHorario (idProfesional, fecha);