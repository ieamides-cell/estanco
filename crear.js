// Herramienta nativa del ensayo. Una previsión creada aquí no necesita filas del Motor.
import {fecha,instante,entero,exige,ref,clave,canon} from './validacion.js';
import {huellaCompleta,firmaJSON} from './integridad.js';
import {sumarDias} from './dinero.js';
import {dato,festivo} from './mano.js';
import {seriesDe} from './jornada.js';
import {generarHipotesis,planesDe} from './hipotesis.js';
const codificar=datos=>new TextEncoder().encode(JSON.stringify(datos));
const deSemana=n=>Array(7).fill(entero(n));
const dentro=(x,a,b)=>a<=x&&x<=b;
export async function propuestaLocal({lecturas,d,v,local,metodo,normal,poco,desde,hasta,hecha}){
 fecha(desde);fecha(hasta);instante(hecha);ref(local);
 exige(hecha.slice(0,10)<=desde&&desde<=hasta&&hasta<=sumarDias(desde,89),'El intervalo de la previsión no es válido');
 const tienda=local==='tienda',canal=tienda?'tienda':'maquina';
 exige(tienda||d.huchas?.some(h=>h.maquina===local&&!h.junto),'No se encuentra el establecimiento en el corte');
 const planes=planesDe(lecturas),propias=[...planes.activas.values()].filter(p=>clave(p.local)===clave(local));
 const series=new Set(propias.filter(p=>dentro(p.dia,desde,hasta)).map(p=>p.serie));
 exige(series.size<=1,'Se solapan varios planes. Revisa la versión de cada jornada');
 const serie=[...series][0]??('LOCAL-'+clave(local));
 const ant=planes.historial.findLast(x=>x.serie===serie),version=(ant?.version??0)+1;
 const cerrados=tienda?[...(d.ajustes.cerrado??[])]:[];
 const datos={local,canal,cerrados},dias=[];
 for(let dia=desde;dia<=hasta;dia=sumarDias(dia,1)){
    const fiesta=v.get('fiesta|'+dia);
    exige(!tienda||!fiesta||fiesta.distintos.length===1,'Hay dos calendarios para el mismo día');
    const especial=dato(v,'prev|'+local+'|'+dia);
    if(especial?.cerrado===true) dias.push({local,dia,cerrado:true,factor:0,motivo:'Cierre del establecimiento'});
    else if(tienda&&dato(v,'fiesta|'+dia)?.abre) dias.push({local,dia,cerrado:false,factor:10000,motivo:'Apertura especial'});
    else if(tienda&&festivo(dia,v))dias.push({local,dia,cerrado:true,factor:0,motivo:'Festivo del calendario'});
 }
 if(metodo==='patron'){
   exige(entero(poco)<=entero(normal,1),'Comprueba los dos escenarios de venta');
   Object.assign(datos,{semana:deSemana(normal),semanaPoco:deSemana(poco)});
 }else{
   exige(metodo==='comparables','Elige la regla de previsión');
   const {series}=seriesDe(lecturas,d,v);
   const perdidas=lecturas.filter(l=>l.tipo==='perdidas'&&l.datos.veces>0);
   datos.muestras=[...(series.get(local)??[])].filter(([f,n])=>Number.isSafeInteger(n)&&n>=0&&f>=sumarDias(hecha.slice(0,10),-56)&&f<hecha.slice(0,10)&&
     (tienda||!perdidas.some(l=>dentro(f,l.datos.desde,l.datos.hasta))))
      .map(([dia,importe])=>({dia,importe,completa:true,comparable:true,rotura:false}));
   exige(datos.muestras.length>=4,'Faltan jornadas completas y comparables para este establecimiento');
 }
 const versionCalendario=(await firmaJSON({dias,cerrados,fuentes:lecturas.filter(l=>l.tipo==='calendario').map(l=>l.origen??l.id).sort()})).slice(0,12);
 const regla={serie,version,hecha,metodo,desde,hasta,calendario:{dias,version:versionCalendario},locales:[datos]};
 const generada=generarHipotesis(regla);
 if(propias.length){
   const fondo=xs=>xs.map(({dia,normal,poco,cerrado,calendario,metodo})=>[dia,normal,poco,cerrado,calendario,metodo]).sort();
   exige(canon(fondo(propias.filter(f=>dentro(f.dia,desde,hasta))))!==canon(fondo(generada.filas)),'Es la misma hipótesis. No se ha creado una versión repetida');
 }
 const ficha={formato:'estanco-hipotesis-1',registros:[regla],generadas:[generada]};
 const origen=await huellaCompleta(codificar(ficha)),id=origen.slice(0,32);
 const propuesta={tipo:'hipotesis',id,origen,clave:'hipotesis|'+id,cuando:hecha,leido:new Date().toISOString(),datos:ficha,localR15:true};
 planesDe([...lecturas,propuesta]);
 return propuesta;
}
// Si la versión se creó en la pantalla, se incluye como ficha del índice también al
// respaldar los originales desde la mesa. La entrada de origen nunca se modifica.
export async function conPropuestas(archivos,lecturas){
 const hay=new Set(archivos.map(x=>x.huella)),salida=[...archivos];
 const rutas=new Set(archivos.map(x=>x.ruta.toLowerCase()));
 for(const l of lecturas.filter(l=>l.tipo==='hipotesis'&&l.localR15)){
   if(hay.has(l.origen))continue;
   const bytes=codificar(l.datos);
   exige(await huellaCompleta(bytes)===l.origen,'Una previsión guardada cambió de contenido');
   const n='plan-'+l.id+'.json',f=l.cuando.slice(0,7)+'/'+n,ruta='DIARIO/'+f;
   exige(!rutas.has(ruta.toLowerCase()),'La ruta de la hipótesis ya está ocupada');
   const indice=[l.origen,f,n,'hipotesis',l.cuando,l.cuando];
   salida.push({ruta,huella:l.origen,indice,lee:async()=>new File([bytes],n)});
   hay.add(l.origen);rutas.add(ruta.toLowerCase());
 }
 return salida;
}
