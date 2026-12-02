import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';

export function userMenuPosition(anchor:{right:number;top:number;bottom:number},menu:{width:number;height:number},viewport:{width:number;height:number}) {
  const gap=6,margin=8;
  const below=anchor.bottom+gap;
  const top=below+menu.height<=viewport.height-margin?below:anchor.top-gap-menu.height;
  return {left:Math.max(margin,Math.min(anchor.right-menu.width,viewport.width-menu.width-margin)),top:Math.max(margin,Math.min(top,viewport.height-menu.height-margin))};
}

export interface AdminUserActionMenuProps {
  anchor:HTMLElement|null;
  children:ReactNode;
  onEnter:()=>void;
  onLeave:()=>void;
  onClose:()=>void;
}
export function AdminUserActionMenu({anchor,children,onEnter,onLeave,onClose}:AdminUserActionMenuProps) {
  const ref=useRef<HTMLDivElement>(null),close=useRef(onClose);close.current=onClose;
  const [position,setPosition]=useState<{left:number;top:number}|null>(null);
  useLayoutEffect(()=>{
    const menu=ref.current;if(!anchor||!menu)return;
    const place=()=>{
      if(!anchor.isConnected){close.current();return;}
      const next=userMenuPosition(anchor.getBoundingClientRect(),menu.getBoundingClientRect(),{width:window.innerWidth,height:window.innerHeight});
      setPosition(previous=>previous?.left===next.left&&previous.top===next.top?previous:next);
    };
    const scroll=(event:Event)=>{if(event.target instanceof Node&&menu.contains(event.target))return;close.current();};
    place();window.addEventListener('resize',place);window.addEventListener('scroll',scroll,true);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(place);observer?.observe(menu);
    return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',scroll,true);observer?.disconnect();};
  },[anchor]);
  if(typeof document==='undefined')return null;
  return createPortal(<div ref={ref} role="menu" data-user-action-menu aria-label="Thao tác người dùng"
    onPointerEnter={event=>{if(event.pointerType==='mouse')onEnter();}}
    onPointerLeave={event=>{if(event.pointerType==='mouse'&&!event.currentTarget.querySelector(':focus-visible'))onLeave();}}
    onFocusCapture={onEnter} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))onLeave();}}
    style={position??{left:0,top:0}}
    className={`fixed z-[90] w-52 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white py-1.5 text-left text-xs shadow-xl shadow-slate-900/10 ${position?'visible':'invisible'}`}>
    {children}
  </div>,document.body);
}
