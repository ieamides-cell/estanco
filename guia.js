// «¿Cómo se hace?»: una guía corta para quien no conoce la aplicación. Cada respuesta lleva a su sitio.
import { el } from './apuntar.js';
import { ir } from './portada.js';

const $ = (id) => document.getElementById(id);
export const GUIA = [
  ['Apuntar la caja al cerrar un turno', ['Elige el turno.', 'Escribe el efectivo, o toca «Contar billetes, monedas o montones» y pon cuántos hay de cada uno.', 'Mira que ponga quién lo apunta y guarda. Si hay diferencia con el cierre, te la dice.'], ['caja', 'Apuntar la caja']],
  ['Subir el ticket de una compra', ['Haz la foto y mira que se lea bien.', 'Di con qué se pagó y toca «Subir a Drive».', 'También puedes hacerle la foto con el móvil, tocar «Compartir» y elegir Estanco.'], ['ticket', 'Subir un ticket']],
  ['Contar el dinero y ver si está todo', ['Di qué cajas están dentro de lo que cuentas.', 'La aplicación te dice cuánto se supone que hay en cada sitio.', 'Escribe cuánto hay de verdad. Si falta o sobra, lo dice, y también cuánto hay que pedir para la saca.', 'Para pasarlo al chat que lleva las cuentas, abre «Cuánto tiene que haber y dónde» y toca «Copiar el último arqueo».'], ['arqueo', 'Hacer un arqueo']],
  ['Recoger el dinero de una máquina', ['Di de cuál, cuánto has cogido y si queda algo dentro.', 'Cuando metas el archivo de recaudaciones, vale lo del archivo y no se cuenta dos veces.'], ['mueve', 'Apuntarlo']],
  ['Llevar dinero del estanco a casa, o al revés', ['Di de dónde sale, a dónde va, cuánto y cuándo.', 'El total no cambia: solo cambia de sitio.'], ['mueve', 'Apuntarlo']],
  ['Me han hecho un Bizum que no es de una venta', ['Busca «Bizum recibidos» en «Poner datos a mano».', 'Toca «No es una venta» en el que sea. Así no se quita de la caja.', 'Si no dices nada, cuenta como una venta.'], ['bizum', 'Ver los Bizum']],
  ['El día que se paga la saca', ['Antes de pagar, haz un arqueo. En «Con qué billetes pagar la saca» te dice cuáles dar.', 'Paga la saca.', 'Después haz el corte cero: el dinero que queda, las máquinas y el tabaco. Desde ahí empieza la cuenta de la siguiente.', 'Para el tabaco, mete el listado de productos de la noche de antes. El de esa mañana no vale: Strator ya le ha sumado la saca que llega.', 'También se puede pasar al chat que lleva las cuentas con «Copiar el último arqueo».'], ['corte', 'Hacer el corte cero']],
  ['Meter los archivos que descargas', ['Descárgalos como siempre.', 'En el escritorio del ordenador, toca «Recoger lo de hoy». Dice cuántos ha guardado.', 'Aquí, toca «Actualizar». En «Ventas, banco y facturas de Logista» salen las ventas repartidas y los movimientos.'], ['inicio', 'Ir a Inicio']],
  ['Ver los números de hoy', ['Toca «Actualizar», en Inicio. Lee los números de la carpeta y lo que se haya apuntado en los demás aparatos.', 'En el ordenador puede preguntar si deja ver la carpeta: di que sí.', 'En el móvil salen cuando ya se ha hecho en el ordenador.'], ['inicio', 'Ir a Inicio']],
  ['Saber con tiempo si vas a llegar a la saca', ['Cuando ya se sabe la próxima saca, la aplicación mira cada día si llegas con las ventas previstas.', 'Si no llegas, sale un aviso en «Plan para llegar»: cuánto faltará, qué día y qué gana la cuenta si recoges las máquinas más tarde.', 'Si no sale nada, llegas aunque se venda poco. Con la cuenta incompleta no puede avisar.'], ['inicio', 'Ir a Inicio']],
  ['Ver qué productos dejan más dinero', ['En Strator, saca «Ventas por producto, familia y proveedor». Puede ser de un día o de un mes entero.', 'Mételo donde se meten los archivos, en «Más».', 'Salen los 20 primeros, por mes o por día.'], ['deja', 'Verlo']],
  ['Ver qué queda en las máquinas', ['Abre «Qué queda en las máquinas». Sale cada una, con sus productos y cuántos paquetes hay.', 'Es de cuando se bajó el listado de esa máquina. Lo vendido después no está quitado.'], ['maquinas', 'Ver las máquinas']],
  ['Ver en qué se ha ido el dinero', ['Abre «Gastos del estanco y de casa» y elige el mes.', 'Lo que pone «sin apuntar» ha salido del banco o de la caja y todavía nadie ha dicho qué es. No está sumado en los gastos.'], ['gastos', 'Ver los gastos']],
  ['Poner la aplicación en otro móvil', ['Aquí, en «Conexión con los demás aparatos», toca «Añadir otro aparato». Sale un código.', 'Con el otro móvil, léelo con la cámara y abre lo que salga.', 'Toca «Conectar con Google» y entra en la cuenta donde se guardan las cajas, no en la del dueño del móvil.', 'Pon la contraseña de la aplicación y di de quién es ese móvil.', 'En el menú del navegador, toca «Instalar» o «Añadir a la pantalla de inicio».'], ['conexion', 'Ir a la conexión']],
  ['Me he equivocado al apuntar algo', ['Busca lo que apuntaste en «Poner datos a mano» y toca «Corregir».', 'Si es la caja de un turno, apúntala otra vez: te pregunta cuál vale.', 'Lo de antes no se borra, así que no se pierde nada.'], ['mano', 'Ver lo apuntado']],
  ['Ver qué han apuntado los demás', ['Abre «Lo último apuntado». Dice quién ha apuntado qué, cuándo y desde qué aparato.', 'Lo que todavía no has visto sale con la palabra «Nuevo».'], null],
  ['Ver las sacas en el calendario del teléfono', ['Hazlo en el ordenador: desde el móvil, Google no deja.', 'En «Próximos días», toca «Llevar a Google Calendar» y sigue los pasos.', 'Solo lleva los días de las sacas y las fiestas. Ningún importe.'], ['agenda', 'Ver los próximos días']],
  ['Hay clientes delante', ['En Inicio, toca «Tapar cifras». Para verlas otra vez, toca «Ver cifras».'], ['inicio', 'Ir a Inicio']],
  ['No hay internet', ['Se puede apuntar igual. Se queda guardado en este aparato y se manda a los demás cuando vuelva.', 'Los tickets también: suben a Drive solos en cuanto haya conexión.'], null],
  ['Pone que hay una actualización pendiente', ['Guarda lo que tengas a medias.', 'Toca «Actualizar». Se bloquea unos segundos, se cierra y se abre sola.', 'Pon tu contraseña y sigue. Lo apuntado sigue ahí.'], null],
  ['He cerrado a medio contar', ['Abre otra vez con tu contraseña. Lo que estabas contando sigue ahí un día entero.'], null],
];
$('filasGuia').replaceChildren(...GUIA.map(([que, pasos, a]) => {
  const d = el('details'), ol = el(pasos.length > 1 ? 'ol' : 'div'); ol.append(...pasos.map((p) => el(pasos.length > 1 ? 'li' : 'p', '', p))); d.append(el('summary', '', que), ol);
  if (a) { const b = el('button', 'corto', a[1]); b.type = 'button'; b.addEventListener('click', () => { if (!ir(a[0])) b.textContent = 'Todavía no hay nada que enseñar ahí'; }); d.append(b); }
  return d;
}));
