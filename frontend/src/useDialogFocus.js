import {useEffect,useRef} from 'react';

// Accessible modal dialog behaviour (WCAG 2.4.3 / 2.1.2): focus moves to the element marked
// data-autofocus, Tab stays inside the dialog, Escape closes it, and focus returns to the opener.
export function useDialogFocus(dialogRef,onClose){
 const closeRef=useRef(onClose);
 closeRef.current=onClose;
 useEffect(()=>{
  const opener=document.activeElement;
  dialogRef.current?.querySelector('[data-autofocus]')?.focus();
  const onKey=event=>{
   if(event.key==='Escape'){closeRef.current();return}
   if(event.key!=='Tab'||!dialogRef.current)return;
   const items=[...dialogRef.current.querySelectorAll('button:not([disabled]),a[href]')];
   if(!items.length)return;
   const first=items[0],last=items[items.length-1];
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);if(opener instanceof HTMLElement&&opener.isConnected)opener.focus()};
 },[dialogRef]);
}
