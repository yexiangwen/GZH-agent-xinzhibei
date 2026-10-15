import { useEffect,useRef } from 'react';
import { X,SpinnerGap,Image as ImageIcon,FileText } from '@phosphor-icons/react';
export function IconButton({label,children,...props}){return <button type="button" className="icon-button" aria-label={label} title={label} {...props}>{children}</button>;}
export function Busy({text='处理中…'}){return <span className="busy"><SpinnerGap className="spin" size={20}/>{text}</span>;}
export function Toggle({checked,onChange,label}){return <label className="toggle-label"><span>{label}</span><input type="checkbox" role="switch" checked={checked} onChange={e=>onChange(e.target.checked)}/><span className="switch-track" aria-hidden="true"/></label>;}
export function AssetIcon({asset,size=23}){return asset.kind==='image'?<ImageIcon size={size}/>:<FileText size={size}/>;}
export function Modal({title,children,onClose,wide=false,className=''}){
 const ref=useRef(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{const previous=document.activeElement;const el=ref.current;el?.focus();const listener=e=>{
  if(e.key==='Escape')close.current();
  if(e.key==='Tab'){const items=el.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]');const first=items[0],last=items[items.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===el)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}
 };document.addEventListener('keydown',listener);return()=>{document.removeEventListener('keydown',listener);previous?.focus();};},[]);
 return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className={`modal ${wide?'wide':''} ${className}`} ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><IconButton label="关闭" onClick={onClose}><X size={22}/></IconButton></header><div className="modal-body">{children}</div></section></div>;
}
