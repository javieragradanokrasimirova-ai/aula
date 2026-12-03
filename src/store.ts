// El almacén de Aula: guarda y lee aula.json y tus archivos a través de un «adaptador»
// (modo demo en el navegador, o tu Google Drive). La interfaz le habla igual que antes hablaba
// con el servidor de Sites: con acciones como {action:'save', ...}.
import {createContext,useContext} from 'react';
import * as D from './doc';
import type {AulaDoc} from './doc';
import {validFileRole,type FileRole,type InboxKind,type InboxNote,type Item} from './types';
import type {Settings} from './settings';
import type {CalEvent,Kind} from './ics';
import {fetchMoodle} from './moodle';

export type User={name:string;email?:string;picture?:string};
export type UploadOptions={onProgress:(loaded:number)=>void;signal:AbortSignal;resume?:{get:()=>unknown;set:(v:unknown)=>void}};
export interface Adapter{
  kind:'demo'|'drive';
  user:User;
  // Lo último guardado (null si aún no hay nada) y guardar una versión nueva.
  read():Promise<AulaDoc|null>;
  write(doc:AulaDoc):Promise<void>;
  // Archivos: subir (devuelve su id), borrar y leer (este último solo hace falta sin service worker).
  upload(file:Blob,meta:{name:string;type:string},o:UploadOptions):Promise<string>;
  remove(id:string):Promise<void>;
  // Opcional: cambiar también el nombre del archivo guardado (así en Drive se ve igual que en Aula).
  rename?(id:string,name:string):Promise<void>;
  blob(id:string):Promise<Blob>;
  signOut():Promise<void>;
}

// Lo que la interfaz puede pedir al almacén (y lo que recibe). Los datos se vuelven a validar en doc.ts.
type LessonFields={subject:string;title:string;date:string;topic:string;notes:string};
export type ArchiveAction={action:'save';id?:string}&LessonFields|{action:'renameFile';id:string;name:string}|{action:'tagFile';id:string;role:FileRole}|{action:'deleteFile';id:string}|{action:'deleteLesson';id:string};
export type InboxAction={action:'save';id?:string;subject:string;kind:InboxKind;text:string;confirmed:boolean}|{action:'mark';id:string;confirmed?:boolean;done?:boolean}|{action:'delete';id:string};
export type EventFields={title:string;description:string;start:string;allDay:boolean;kind:Kind;subject:string;priority:number};
export type CalendarAction={action:'import';ics:string}|{action:'link';url:string}|{action:'sync'}|{action:'unlink'}|{action:'save';id?:string}&EventFields
  |{action:'mark';id:string;priority?:number;done?:boolean}|{action:'delete';id:string};
// feed: cuándo importaste por última vez el calendario de Moodle (null si nunca) y si se actualiza solo.
export type CalendarState={events:CalEvent[];feed:{importedAt:string;auto:boolean}|null};
// imported: eventos traídos de Moodle (importar, conectar y sincronizar). «mark» solo responde ok.
export type CalendarResult=Partial<CalendarState>&{imported?:number;ok?:true};
export type SettingsAction={action:'save';settings:Settings}|{action:'moveLessons';from:string;to:string};

export class Store{
  doc:AulaDoc=D.emptyDoc();private chain:Promise<unknown>=Promise.resolve();
  constructor(public adapter:Adapter){}
  async load(){this.doc=(await this.adapter.read())??D.emptyDoc();return this.doc}
  // Los cambios van de uno en uno: se lee lo último (por si lo cambiaste en otro dispositivo),
  // se aplica el cambio y se guarda.
  private mutate<T>(fn:(d:AulaDoc)=>{doc:AulaDoc}&T):Promise<T>{
    const run=this.chain.then(async()=>{const latest=(await this.adapter.read())??this.doc;const r=fn(latest);await this.adapter.write(r.doc);this.doc=r.doc;return r});
    this.chain=run.catch(()=>{});return run;
  }
  get data(){return {lessons:this.doc.lessons,files:this.doc.files,inbox:this.doc.inbox}}

  // ---------- Clases y archivos (antes /api/archive) ----------
  async archive(b:ArchiveAction&{action:'save'}):Promise<{id:string}>;
  async archive(b:ArchiveAction):Promise<{ok:true}>;
  async archive(b:ArchiveAction):Promise<{id:string}|{ok:true}>{
    switch(b.action){
      case 'save':return {id:(await this.mutate(d=>D.saveLesson(d,b))).id};
      case 'renameFile':{const name=String(b.name??'');await this.mutate(d=>({doc:D.renameFile(d,b.id,name)}));await this.adapter.rename?.(b.id,name.trim()).catch(()=>{});return {ok:true}}
      case 'tagFile':await this.mutate(d=>({doc:D.tagFile(d,b.id,b.role)}));return {ok:true};
      case 'deleteFile':{const {item}=await this.mutate(d=>D.deleteFile(d,b.id));await this.adapter.remove(item.id).catch(()=>{});return {ok:true}}
      case 'deleteLesson':{const {removed}=await this.mutate(d=>D.deleteLesson(d,b.id));await Promise.all(removed.map(f=>this.adapter.remove(f.id).catch(()=>{})));return {ok:true}}
    }
    throw new D.UserError('Operación no válida.');
  }

  // ---------- Bandeja rápida de clase ----------
  async inbox(b:InboxAction):Promise<InboxNote[]>{
    switch(b.action){
      case 'save':await this.mutate(d=>D.saveInboxNote(d,b));return this.doc.inbox;
      case 'mark':await this.mutate(d=>({doc:D.markInboxNote(d,b)}));return this.doc.inbox;
      case 'delete':await this.mutate(d=>({doc:D.deleteInboxNote(d,b.id)}));return this.doc.inbox;
    }
    throw new D.UserError('Operación no válida.');
  }
  // Sube un archivo a una clase. Si la clase se borra mientras tanto, el archivo subido se quita.
  async upload(file:File,lesson:string,type:string,o:UploadOptions,role?:FileRole):Promise<Item>{
    if(!this.doc.lessons.some(l=>l.id===lesson))throw new D.UserError('Clase no encontrada.');
    const id=await this.adapter.upload(file,{name:file.name,type},o);
    const cleanRole=validFileRole(role);
    const item:Item={id,lesson,name:file.name,type,size:file.size,...(cleanRole?{role:cleanRole}:{})};
    try{await this.mutate(d=>({doc:D.addFile(d,item)}))}catch(e){await this.adapter.remove(id).catch(()=>{});throw e}
    return item;
  }

  // ---------- Calendario (antes /api/calendar) ----------
  calendarState():CalendarState{const m=this.doc.moodle;return {events:this.doc.events,feed:m.importedAt?{importedAt:m.importedAt,auto:!!m.url}:null}}
  async calendar(b:CalendarAction):Promise<CalendarResult>{
    switch(b.action){
      case 'import':{const {count}=await this.mutate(d=>D.importICS(d,String(b.ics??'')));return {...this.calendarState(),imported:count}}
      // Conectar el enlace de Moodle: se descarga ya (si falla, no se guarda) y queda para las próximas veces.
      case 'link':{const url=D.moodleURL(b.url),ics=await fetchMoodle(url);
        const {count}=await this.mutate(d=>{const r=D.importICS(d,ics);return {doc:D.setMoodleURL(r.doc,url),count:r.count}});return {...this.calendarState(),imported:count}}
      case 'sync':{const url=this.doc.moodle.url;if(!url)throw new D.UserError('No hay ningún enlace de Moodle conectado.');
        const ics=await fetchMoodle(url);const {count}=await this.mutate(d=>D.importICS(d,ics));return {...this.calendarState(),imported:count}}
      case 'unlink':await this.mutate(d=>({doc:D.setMoodleURL(d,null)}));return this.calendarState();
      case 'save':await this.mutate(d=>({doc:D.saveEvent(d,b)}));return this.calendarState();
      case 'mark':await this.mutate(d=>({doc:D.markEvent(d,b)}));return {ok:true};
      case 'delete':await this.mutate(d=>({doc:D.deleteEvent(d,b.id)}));return this.calendarState();
    }
    throw new D.UserError('Operación no válida.');
  }

  // ---------- Ajustes (antes /api/settings) ----------
  async settings(b:SettingsAction&{action:'save'}):Promise<{settings:Settings;remapped:number}>;
  async settings(b:SettingsAction&{action:'moveLessons'}):Promise<{ok:true;moved:number}>;
  async settings(b:SettingsAction):Promise<{settings:Settings;remapped:number}|{ok:true;moved:number}>{
    if(b.action==='save'){const r=await this.mutate(d=>D.saveSettings(d,b.settings));return {settings:this.doc.settings,remapped:r.remapped}}
    if(b.action==='moveLessons'){const r=await this.mutate(d=>D.moveLessons(d,String(b.from??''),String(b.to??'')));return {ok:true,moved:r.moved}}
    throw new D.UserError('Operación no válida.');
  }
  // Reemplaza todo (lo usa la importación desde Sites, antes de subir los archivos).
  async replace(fn:(d:AulaDoc)=>AulaDoc){return this.mutate(d=>({doc:fn(d)}))}
}

export const StoreContext=createContext<Store|null>(null);
export function useStore(){const s=useContext(StoreContext);if(!s)throw Error('Falta el almacén de Aula.');return s}
