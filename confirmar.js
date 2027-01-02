// Publicación exclusivamente en memoria, después de la confirmación de IndexedDB.
import {cerrarCaja} from './cofre.js';
import {guardarCorte} from './almacen.js';
export function confirmarLecturas({propuestas,...resto}){
    return confirmarCambios({...resto,cambios:{lecturas:propuestas}});
}
export async function confirmarCambios({c,s,vigente,validar,cambios,indice}){
    if(!vigente())throw new Error('Las lecturas han cambiado desde el inicio');
    const vez=c.vez+1,guardado=new Date().toISOString();
    const caja=await cerrarCaja(s.maestra,s.llave,s.aparato,{...c,...cambios,vez,guardado});
    if(!vigente())throw new Error('La sesión ha cambiado durante la carga');
    if(validar)await validar();
    if(!vigente())throw new Error('Cambió la sesión antes de guardar');
    await guardarCorte(caja,indice);
    if(!vigente())return false;
    Object.assign(c,cambios);
    if(c.vez<vez){c.vez=vez;c.guardado=guardado;}
    else c.vez++; // otro guardado ya espera su turno
    return true;
}
