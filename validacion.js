// Todos los importes son céntimos enteros y las fechas se conservan en hora civil.
import { errorCorte } from './integridad.js';
export function exige(si,m){if(!si)errorCorte(m)}
export function fecha(f){
 exige(typeof f==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(f)&&Number.isFinite(Date.parse(f+'T00:00Z'))&&new Date(f+'T00:00Z').toISOString().slice(0,10)===f,'Fecha de operación o documento no válida');
 return f;
}
export function instante(t){
 exige(typeof t==='string'&&/T([01]\d|2[0-3]):[0-5]\d$/.test(t)&&t.length===16,'Hora de versión incorrecta');
 fecha(t.slice(0,10));return t;
}
export function entero(n,min=0){
 exige(Number.isSafeInteger(n)&&n>=min,'Importe, cantidad o contador incorrecto');return n;
}
export function sumar(...valores){return valores.reduce((a,b)=>entero(a+entero(b,Number.MIN_SAFE_INTEGER),Number.MIN_SAFE_INTEGER),0)}
export function ref(s){
 exige(typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=100&&!/[|\x00-\x1f]/.test(s),'Falta una referencia válida');return s;
}
export const clave=s=>ref(s).normalize('NFC').replace(/\s+/g,' ').toUpperCase();
export function listaDe(xs){
 exige(Array.isArray(xs)&&xs.length>0&&xs.length<=10000,'Lista vacía, excesiva o incompleta');return xs;
}
export function canon(v){
 if(Array.isArray(v))return '['+v.map(canon).join(',')+']';
 if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';
 return JSON.stringify(v);
}
export function unico(m,k,x,mensaje){
 if(m.has(k)){exige(canon(m.get(k))===canon(x),mensaje);return false}
 m.set(k,x);return true;
}
