Rueda de la Fortuna

Aplicación web para hacer sorteos con una ruleta giratoria. Escribes la lista de participantes, giras la rueda y la app elige al ganador al azar.

## Cómo usarla

No necesita instalación ni conexi¨®n a internet: abre **`index.html`** con doble clic en cualquier navegador moderno (Chrome, Edge, Firefox, Safari).

Si prefieres servirla por HTTP, cualquier servidor est¨¢tico sirve, por ejemplo:

```powershell
# desde la carpeta Sorteos
python -m http.server 8000
# luego abre http://localhost:8000
```

## Funciones

- **Ruleta animada** dibujada en `<canvas>`, con un segmento de color por participante.
- **Panel compacto con acorde¨®n**: la lista de participantes se despliega o colapsa desde la cabecera Participantes para no recargar la interfaz. Se recuerda el estado y se abre sola si la lista se queda vacía.
- **Gestión de participantes**: agregar uno a uno (Enter o botón `+`), importar varios de golpe (uno por línea o separados por comas), quitar individualmente, mezclar el orden y vaciar la lista.
- **Sorteo justo**: el ganador se elige con `Math.random()` y la rueda se detiene exactamente en su segmento, con una pequeña variación dentro del mismo.
- **Varios ganadores por sorteo** (Ganadores por sorteo, de 1 a 20 y nunca más que participantes): defines los puestos y se sortean **en orden invertido**, del último puesto al 1.er puesto. Por ejemplo, con 3 ganadores la primera girada entrega el 3.er puesto, la segunda el 2.do y la última el 1.er puesto (campeón).
  - El botón principal indica el puesto que toca a continuación (Girar 3.ero, Girar 2.do.)
  - Tras cada giro, el ganador **sale de la rueda** para no repetirse durante el sorteo. Al terminar, la lista se restaura tal cual estaba (salvo que tengas activado Quitar al ganador de la lista).
  - Si cierras el modal antes de terminar, el sorteo queda **en curso**: se bloquea la edición de la lista y aparece la barra Sorteo en curso 1 de 3 siguiente: 2.con el botón **Reiniciar**, que devuelve los ganadores parciales a la lista y descarta sus resultados del historial. El sorteo en curso se conserva al recargar la página.
  - Al completar todos los puestos, el modal muestra el podio (del 1.er al último puesto) y el botón Nuevo sorteo.
  - Con 1 ganador el comportamiento es el de siempre: modal con Girar otra vez.
- **Ganador**: aparece un modal con confeti, fanfarria y el nombre del ganador; en sorteos de varios puestos indica el puesto obtenido y cuál es el siguiente.
- **Historial de ganadores** con el puesto (en sorteos de varios puestos) y la hora del sorteo.
- **Quitar al ganador de la lista** (opcional) para hacer sorteos sucesivos sin repetir; con varios ganadores se aplica a todos los que hayan quedado fuera.
- **Sonido** de tic durante el giro y fanfarria al ganar (se puede silenciar).
- **Atajos**: `Espacio` para girar, `Esc` para cerrar el modal, `Enter` para agregar el nombre escrito.
- **Persistencia**: participantes, historial, opciones, cantidad de ganadores y el sorteo en curso se guardan en `localStorage`.
- **Diseño adaptable** a escritorio y móvil, con soporte para `prefers-reduced-motion`.
- Límite de 60 participantes, nombres de hasta 40 caracteres; los duplicados (sin distinguir mayúsculas) se omiten.

## Estructura

| Archivo | Contenido |
| --- | --- |
| `index.html` | Estructura de la página (rueda, panel, modal, confeti). |
| `styles.css` | Estilos, tema oscuro, animaciones y diseño responsive. |
| `app.js` | Lógica: estado, dibujo de la ruleta, giro, sonido, confeti y eventos. |

## Nota

La primera vez que se abre, la app carga unos nombres de ejemplo para que puedas probar la rueda de inmediato; usa Vaciar o elim¨ªnalos para empezar tu propio sorteo.
