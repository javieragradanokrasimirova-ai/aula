// Modal «Paquete de estudio»: selecciona las clases de una asignatura (o examen),
// excluye por defecto archivos marcados como «Solución» y opcionalmente los audios pesados.
import {useMemo,useState} from 'react';
import {Check,Download,Package,X} from 'lucide-react';
import {Modal} from './modal';
import {usePlan} from './plan';
import {dateLabel} from './lesson-bits';
import {bytes,kindOf,plural,type Item,type Lesson} from './types';

type Props={
  subject:string;
  title:string;
  lessons:Lesson[];
  files:Item[];
  onClose:()=>void;
  onDownload:(ls:Lesson[],fs:Item[],label:string,size:number)=>void;
};

export default function StudyPackModal({subject,title,lessons,files,onClose,onDownload}:Props){
  const plan=usePlan();
  const subjectLessons=useMemo(()=>lessons.filter(l=>l.subject===subject).sort((a,b)=>b.date.localeCompare(a.date)),[lessons,subject]);
  const byLesson=useMemo(()=>{
    const m=new Map<string,Item[]>();
    for(const f of files){const a=m.get(f.lesson);if(a)a.push(f);else m.set(f.lesson,[f])}
    return m;
  },[files]);

  const hasNonAudio=useMemo(()=>subjectLessons.some(l=>(byLesson.get(l.id)??[]).some(f=>kindOf(f)!=='audio')),[subjectLessons,byLesson]);
  const [picked,setPicked]=useState<Set<string>>(()=>new Set(subjectLessons.slice(0,5).map(l=>l.id)));
  const [excludeSolutions,setExcludeSolutions]=useState(true);
  const [includeAudio,setIncludeAudio]=useState(!hasNonAudio);

  const toggleLesson=(id:string)=>setPicked(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);return next});
  const pickRecent=()=>setPicked(new Set(subjectLessons.slice(0,5).map(l=>l.id)));
  const pickAll=()=>setPicked(new Set(subjectLessons.map(l=>l.id)));
  const pickNone=()=>setPicked(new Set());

  const stats=useMemo(()=>{
    const selectedLessons=subjectLessons.filter(l=>picked.has(l.id));
    const selectedFiles:Item[]=[];
    let excludedSolutions=0,excludedAudio=0,excludedAudioBytes=0,totalAudioBytes=0,totalAudioCount=0;
    for(const l of selectedLessons){
      for(const f of byLesson.get(l.id)??[]){
        const isSol=f.role==='solucion';
        const isAudio=kindOf(f)==='audio';
        if(isAudio){totalAudioCount++;totalAudioBytes+=f.size}
        if(excludeSolutions&&isSol){excludedSolutions++;continue}
        if(!includeAudio&&isAudio){excludedAudio++;excludedAudioBytes+=f.size;continue}
        selectedFiles.push(f);
      }
    }
    const totalBytes=selectedFiles.reduce((s,f)=>s+f.size,0);
    return {selectedLessons,selectedFiles,excludedSolutions,excludedAudio,excludedAudioBytes,totalAudioBytes,totalAudioCount,totalBytes};
  },[subjectLessons,byLesson,picked,excludeSolutions,includeAudio]);

  return <Modal label={title} className="pack-modal" onClose={onClose}>{close=><>
    <div className="modal-head">
      <div>
        <span className="eyebrow"><Package size={13}/>PAQUETE DE ESTUDIO · {plan.short(subject)}</span>
        <h2>{title}</h2>
      </div>
      <button type="button" className="iconbtn" aria-label="Cerrar" onClick={close}><X size={20}/></button>
    </div>

    <div className="pack-options">
      <label className="set-switch">
        <input type="checkbox" checked={excludeSolutions} onChange={e=>setExcludeSolutions(e.target.checked)}/>
        <span className="set-switch-ui"/>
        <span>
          <b>Excluir archivos marcados como «Solución»</b>
          <small>Así el tutor no te destripa lo que quieres practicar por tu cuenta.</small>
        </span>
      </label>
      <label className="set-switch">
        <input type="checkbox" checked={includeAudio} onChange={e=>setIncludeAudio(e.target.checked)}/>
        <span className="set-switch-ui"/>
        <span>
          <b>Incluir grabaciones de audio</b>
          <small>{stats.totalAudioCount?`${plural(stats.totalAudioCount,'audio','audios')} en la selección (${bytes(stats.totalAudioBytes)}). Desactívalo para bajar solo fotos, enunciados y PDFs.`:'No hay audios en las clases seleccionadas.'}</small>
        </span>
      </label>
    </div>

    <div className="pack-toolbar">
      <span>Clases incluidas ({stats.selectedLessons.length}/{subjectLessons.length})</span>
      <div>
        <button type="button" className="ghost" onClick={pickRecent}>Últimas 5</button>
        <button type="button" className="ghost" onClick={pickAll}>Todas</button>
        <button type="button" className="ghost" onClick={pickNone}>Ninguna</button>
      </div>
    </div>

    {subjectLessons.length?<ul className="pack-list">
      {subjectLessons.map(l=>{
        const all=byLesson.get(l.id)??[];
        const sols=all.filter(f=>f.role==='solucion').length;
        const inc=all.filter(f=>(!excludeSolutions||f.role!=='solucion')&&(includeAudio||kindOf(f)!=='audio'));
        const on=picked.has(l.id);
        return <li key={l.id}>
          <button type="button" className={'pack-row'+(on?' on':'')} aria-pressed={on} onClick={()=>toggleLesson(l.id)}>
            <span className="pack-check">{on&&<Check size={13}/>}</span>
            <span className="pack-row-body">
              <b>{l.title}</b>
              <small>{dateLabel(l.date)}{l.topic&&` · ${l.topic}`} · {plural(inc.length,'archivo','archivos')} ({bytes(inc.reduce((s,f)=>s+f.size,0))}){excludeSolutions&&sols>0?` · ${plural(sols,'solución excluida','soluciones excluidas')}`:''}</small>
            </span>
          </button>
        </li>;
      })}
    </ul>:<p className="inbox-empty">Todavía no hay clases guardadas en {plan.short(subject)}.</p>}

    <div className="pack-summary">
      <b>{plural(stats.selectedFiles.length,'archivo listo','archivos listos')} · {bytes(stats.totalBytes)}</b>
      {(stats.excludedSolutions>0||stats.excludedAudio>0)&&<small>
        Excluidos: {[stats.excludedSolutions?plural(stats.excludedSolutions,'solución','soluciones'):'',stats.excludedAudio?`${plural(stats.excludedAudio,'audio','audios')} (${bytes(stats.excludedAudioBytes)})`:''].filter(Boolean).join(' · ')}.
      </small>}
    </div>

    <div className="form-footer">
      <button type="button" className="ghost" onClick={close}>Cancelar</button>
      <button type="button" className="primary" disabled={!stats.selectedFiles.length} onClick={()=>{
        const packLabel=`Paquete ${plan.short(subject)} - ${title}`.slice(0,80);
        onDownload(stats.selectedLessons,stats.selectedFiles,packLabel,stats.totalBytes);
        close();
      }}><Download size={16}/>Descargar paquete (.zip)</button>
    </div>
  </>}</Modal>;
}
