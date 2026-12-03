// Preferencia local para mostrar u ocultar las herramientas personales de estudio.
// Por defecto quedan ocultas para otros usuarios; se activan con ?estudio=1 o si tu copia ya tiene datos de estudio.
import {readPref,writePref} from './prefs';
import type {Settings} from './settings';
import type {InboxNote,Item} from './types';

export const STUDY_PREF_KEY='aula-estudio';
export type StudyPref='1'|'0'|null;

export function parseStudyQuery(search:string):StudyPref{
  const v=new URLSearchParams(search).get('estudio')?.toLowerCase();
  if(v==='1'||v==='true')return '1';
  if(v==='0'||v==='false')return '0';
  return null;
}

export function stripStudyQuery(url:string):string{
  const u=new URL(url,'https://aula.local');
  u.searchParams.delete('estudio');
  return u.pathname+u.search+u.hash;
}

export function isStudyModeEnabled(pref:string|null|undefined,doc:{inbox:InboxNote[];files:Item[];settings:Settings}):boolean{
  if(pref==='1')return true;
  if(pref==='0')return false;
  return doc.inbox.length>0||doc.files.some(f=>!!f.role)||doc.settings.pomodoroMinutes!==undefined;
}

export function readStudyPref():StudyPref{
  const p=readPref(STUDY_PREF_KEY);
  return p==='1'||p==='0'?p:null;
}

export function setStudyPref(value:StudyPref):void{
  writePref(STUDY_PREF_KEY,value);
}

export function consumeStudyQuery():StudyPref{
  if(typeof window==='undefined')return null;
  const q=parseStudyQuery(window.location.search);
  if(q){
    setStudyPref(q);
    try{window.history.replaceState(null,'',stripStudyQuery(window.location.href))}catch{}
    return q;
  }
  return readStudyPref();
}
