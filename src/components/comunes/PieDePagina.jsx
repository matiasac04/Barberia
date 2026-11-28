// Pie de página compartido: el año se calcula solo.
function PieDePagina() {
  // className="simple-footer": estilo compartido por CSS global.
  return <footer className="simple-footer"><p>© {new Date().getFullYear()} Barberia · Qué cortecito</p></footer>
}
export default PieDePagina
