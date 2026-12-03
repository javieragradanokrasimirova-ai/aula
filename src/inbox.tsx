// Bandeja rápida de clase: capturar en segundos dudas, fechas o avisos desde el móvil
// diferenciando siempre entre «Por confirmar» y «Confirmado» para copiar a estudio.
import {useEffect,useMemo,useState} from 'react';
import {AlertCircle,Check,ChevronDown,ChevronLeft,Copy,Inbox,Plus,Trash2} from 'lucide-react';
import {usePlan} from './plan';
import type {InboxKind,InboxNote} from './types';

const KIND_LABEL:Record<InboxKind,string>={duda:'Duda',fecha:'Fecha',aviso:'Aviso'};
const KINDS:InboxKind[]=['duda','fecha','aviso'];

type Props={
  notes:InboxNote[];
  filter:string;
  onSave:(b:{subject:string;kind:InboxKind;text:string;confirmed:boolean})=>Promise<void>;
  onMark:(id:string,patch:{confirmed?:boolean;done?:boolean})=>Promise<void>;
  onDelete:(id:string)=>Promise<void>;
  toast:(t:string)=>void;
};

export default function InboxCard({notes,filter,onSave,onMark,onDelete,toast}:Props){
  const plan=usePlan();
  const [text,setText]=useState(''),[kind,setKind]=useState<InboxKind>('duda'),[subject,setSubject]=useState(filter),[confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[showDone,setShowDone]=useState(false),[showAll,setShowAll]=useState(false);

  useEffect(()=>{setSubject(filter)},[filter]);

  const pool=useMemo(()=>filter?notes.filter(n=>!n.subject||n.subject===filter):notes,[notes,filter]);
  const pending=useMemo(()=>pool.filter(n=>!n.done),[pool]);
  const done=useMemo(()=>pool.filter(n=>!!n.done),[pool]);
  const shown=showDone?done:(showAll?pending:pending.slice(0,4));

  async function submit(e:React.FormEvent){
    e.preventDefault();
    const clean=text.trim();
    if(!clean)return;
    setBusy(true);setError('');
    try{
      await onSave({subject,kind,text:clean,confirmed});
      setText('');
      setConfirmed(false);
    }catch(err){setError((err as Error).message)}finally{setBusy(false)}
  }

  async function safeMark(id:string,patch:{confirmed?:boolean;done?:boolean}){
    setError('');
    try{await onMark(id,patch)}catch(err){setError((err as Error).message)}
  }

  async function safeDelete(id:string){
    setError('');
    try{await onDelete(id)}catch(err){setError((err as Error).message)}
  }

  async function copyPending(){
    if(!pending.length)return;
    const line=(n:InboxNote)=>`- [${n.subject?plan.short(n.subject):'General'} · ${KIND_LABEL[n.kind]}] ${n.text}`;
    const ok=pending.filter(n=>n.confirmed);
    const maybe=pending.filter(n=>!n.confirmed);
    const parts:string[]=['# Bandeja rápida de Aula'];
    if(ok.length){parts.push('', '## Confirmado', ...ok.map(line))}
    if(maybe.length){parts.push('', '## Por confirmar', ...maybe.map(line))}
    const md=parts.join('\n');
    try{
      if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(md)}
      else{
        const ta=document.createElement('textarea');
        ta.value=md;ta.style.position='fixed';ta.style.opacity='0';
        document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();
      }
      toast('Pendientes copiados en Markdown.');
    }catch{setError('No se pudo copiar al portapapeles.')}
  }

  return <section className="inbox-card" aria-label="Bandeja rápida de clase">
    <header className="inbox-head">
      <div className="inbox-title">
        <span className="inbox-icon"><Inbox size={18}/></span>
        <div>
          <h2>Bandeja rápida <span>{pending.length}</span></h2>
          <small>Apunta dudas, avisos o fechas en segundos desde clase.</small>
        </div>
      </div>
      <div className="inbox-head-actions">
        <button type="button" className="ghost inbox-copy" disabled={!pending.length} onClick={copyPending}><Copy size={14}/>Copiar pendientes</button>
      </div>
    </header>

    <form className="inbox-compose" onSubmit={submit}>
      <div className="inbox-input-row">
        <input value={text} maxLength={500} placeholder="Ej. Python 09/12: entra POO · Preguntar criterio suspenso…" aria-label="Nueva nota rápida" onChange={e=>setText(e.target.value)}/>
        <button className="primary" type="submit" disabled={busy||!text.trim()}><Plus size={16}/>Apuntar</button>
      </div>
      <div className="inbox-controls">
        <select aria-label="Asignatura de la nota" value={subject} onChange={e=>setSubject(e.target.value)}>
          <option value="">General</option>
          {plan.subjects.map(s=><option key={s.id} value={s.id}>{s.short}</option>)}
        </select>
        <div className="pills inbox-kinds" role="radiogroup" aria-label="Tipo de apunte">
          {KINDS.map(k=><button key={k} type="button" role="radio" aria-checked={kind===k} className={kind===k?'active':''} onClick={()=>{setKind(k);if(k==='fecha'||k==='duda')setConfirmed(false)}}>{KIND_LABEL[k]}</button>)}
        </div>
        <button type="button" className={'inbox-state-btn'+(confirmed?' ok':' pending')} aria-pressed={confirmed} onClick={()=>setConfirmed(v=>!v)}>
          {confirmed?'Confirmado':'Por confirmar'}
        </button>
      </div>
    </form>

    {error&&<div className="error inbox-error" role="alert"><AlertCircle size={16}/><span>{error}</span></div>}

    {shown.length>0?<ul className="inbox-list">
      {shown.map(n=><li key={n.id} className={'inbox-row'+(n.done?' done':'')}>
        <button type="button" className="mini-check" role="checkbox" aria-checked={!!n.done} aria-label={(n.done?'Marcar pendiente: ':'Marcar resuelta: ')+n.text} onClick={()=>safeMark(n.id,{done:!n.done})}><Check size={13}/></button>
        <div className="inbox-body">
          <p>{n.text}</p>
          <div className="inbox-meta">
            {n.subject&&<span className="todo-subject"><i style={{background:plan.color(n.subject)??'#d5ddd1'}}/>{plan.short(n.subject)}</span>}
            <span className={'inbox-badge k-'+n.kind}>{KIND_LABEL[n.kind]}</span>
            <button type="button" className={'inbox-confirm'+(n.confirmed?' ok':' pending')} title="Cambiar entre confirmado y por confirmar" onClick={()=>safeMark(n.id,{confirmed:!n.confirmed})}>
              {n.confirmed?'Confirmado':'Por confirmar'}
            </button>
          </div>
        </div>
        <button type="button" className="iconbtn danger" aria-label={'Eliminar nota: '+n.text} onClick={()=>safeDelete(n.id)}><Trash2 size={15}/></button>
      </li>)}
    </ul>:<p className="inbox-empty">{showDone?'No hay notas resueltas todavía.':(filter?`Sin apuntes rápidos pendientes en ${plan.short(filter)}.`:'Todo al día: no tienes dudas ni avisos pendientes.')}</p>}

    {(!showDone&&pending.length>4||done.length>0)&&<div className="inbox-foot">
      {!showDone&&pending.length>4&&<button type="button" className="inbox-more" onClick={()=>setShowAll(v=>!v)}>{showAll?'Ver menos':`Ver ${pending.length-4} más`}<ChevronDown size={14} className={showAll?'flip':''}/></button>}
      {done.length>0&&<button type="button" className="inbox-more" onClick={()=>{setShowDone(v=>!v);setShowAll(false)}}>{showDone?<><ChevronLeft size={14}/>Volver a pendientes ({pending.length})</>:<>Ver resueltas ({done.length})<ChevronDown size={14}/></>}</button>}
    </div>}
  </section>;
}
