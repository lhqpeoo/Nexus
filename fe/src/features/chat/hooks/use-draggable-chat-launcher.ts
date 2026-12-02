import { useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type MouseEvent,type PointerEvent } from 'react';
import { clampChatPosition, positionChatPanel } from '../utils/chat-floating-position';

interface Position {x:number;y:number}
interface Drag {pointerId:number;start:Position;origin:Position;moved:boolean}
interface PanelDrag extends Drag { launcherOrigin: Position }

const viewportSize = () => ({ width: window.innerWidth, height: window.innerHeight });

export function useDraggableChatLauncher(enabled:boolean,onOpen:()=>void) {
  const buttonRef=useRef<HTMLButtonElement>(null),drag=useRef<Drag|null>(null),suppressClick=useRef(false);
  const [position,setPosition]=useState<Position|null>(null),[dragging,setDragging]=useState(false);
  const panelRef=useRef<HTMLElement>(null),launcherSize=useRef({width:96,height:44});
  const [panelPosition,setPanelPosition]=useState<Position|null>(null);
  const manualPanelPosition = useRef<Position | null>(null);
  const panelDrag = useRef<PanelDrag | null>(null);
  const [panelDragging, setPanelDragging] = useState(false);
  function clamp(point:Position,button:HTMLElement):Position {
    const {width,height}=button.getBoundingClientRect();
    launcherSize.current={width,height};
    return clampChatPosition(point, launcherSize.current, viewportSize(), 8);
  }
  useEffect(()=>{
    if(!enabled){drag.current=null;setDragging(false);return;}
    const button=buttonRef.current;if(!button)return;
    const constrain=()=>setPosition(previous=>{
      if(!previous)return previous;
      const next=clamp(previous,button);return next.x===previous.x&&next.y===previous.y?previous:next;
    });
    constrain();window.addEventListener('resize',constrain);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(constrain);observer?.observe(button);
    return()=>{window.removeEventListener('resize',constrain);observer?.disconnect();drag.current=null;};
  },[enabled]);

  useLayoutEffect(()=>{
    const panel=panelRef.current;
    if (enabled || !panel) {
      panelDrag.current = null;
      setPanelDragging(false);
      setPanelPosition(null);
      return;
    }
    const place=()=>{
      const bounds = panel.getBoundingClientRect();
      const viewport = viewportSize();
      const next = manualPanelPosition.current
        ? clampChatPosition(manualPanelPosition.current, bounds, viewport)
        : position && positionChatPanel(position, launcherSize.current, bounds, viewport);
      if (!next) return;
      setPanelPosition(previous=>previous?.x===next.x&&previous.y===next.y?previous:next);
    };
    place();window.addEventListener('resize',place);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(place);observer?.observe(panel);
    return()=>{window.removeEventListener('resize',place);observer?.disconnect();};
  },[enabled,position]);

  function onPointerDown(event:PointerEvent<HTMLButtonElement>) {
    if(!event.isPrimary||event.button!==0||drag.current)return;
    const rect=event.currentTarget.getBoundingClientRect();
    suppressClick.current=false;
    drag.current={pointerId:event.pointerId,start:{x:event.clientX,y:event.clientY},origin:{x:rect.left,y:rect.top},moved:false};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event:PointerEvent<HTMLButtonElement>) {
    const current=drag.current;if(!current||current.pointerId!==event.pointerId)return;
    const dx=event.clientX-current.start.x,dy=event.clientY-current.start.y;
    if(!current.moved&&Math.hypot(dx,dy)<5)return;
    current.moved=true;suppressClick.current=true;setDragging(true);
    manualPanelPosition.current = null;
    event.preventDefault();
    setPosition(clamp({x:current.origin.x+dx,y:current.origin.y+dy},event.currentTarget));
  }
  function finish(event:PointerEvent<HTMLButtonElement>) {
    const current=drag.current;if(!current||current.pointerId!==event.pointerId)return;
    suppressClick.current=current.moved;drag.current=null;setDragging(false);
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function onClick(event:MouseEvent<HTMLButtonElement>) {
    if(suppressClick.current&&event.detail!==0){suppressClick.current=false;event.preventDefault();event.stopPropagation();return;}
    suppressClick.current=false;onOpen();
  }

  function startPanelDrag(event: PointerEvent<HTMLElement>) {
    const panel = panelRef.current;
    if (!panel || !event.isPrimary || event.button !== 0 || panelDrag.current) return;
    if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [role="button"]')) return;

    const bounds = panel.getBoundingClientRect();
    const viewport = viewportSize();
    panelDrag.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: { x: bounds.left, y: bounds.top },
      launcherOrigin: position ?? {
        x: viewport.width - launcherSize.current.width - 20,
        y: viewport.height - launcherSize.current.height - 16,
      },
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePanel(event: PointerEvent<HTMLElement>) {
    const current = panelDrag.current;
    const panel = panelRef.current;
    if (!panel || !current || current.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.start.x;
    const dy = event.clientY - current.start.y;
    if (!current.moved && Math.hypot(dx, dy) < 5) return;

    current.moved = true;
    setPanelDragging(true);
    event.preventDefault();
    const next = clampChatPosition({ x: current.origin.x + dx, y: current.origin.y + dy }, panel.getBoundingClientRect(), viewportSize());
    manualPanelPosition.current = next;
    setPanelPosition(next);
  }

  function finishPanelDrag(event: PointerEvent<HTMLElement>) {
    const current = panelDrag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    panelDrag.current = null;
    setPanelDragging(false);
    const end = manualPanelPosition.current;
    if (current.moved && end) {
      setPosition(clampChatPosition({
        x: current.launcherOrigin.x + end.x - current.origin.x,
        y: current.launcherOrigin.y + end.y - current.origin.y,
      }, launcherSize.current, viewportSize(), 8));
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const style:CSSProperties|undefined=position?{left:position.x,top:position.y,right:'auto',bottom:'auto'}:undefined;
  const panelStyle:CSSProperties|undefined=panelPosition?{left:panelPosition.x,top:panelPosition.y,right:'auto',bottom:'auto'}:undefined;
  return {
    style, panelRef, panelStyle, dragging, panelDragging,
    buttonProps:{ref:buttonRef,onPointerDown,onPointerMove,onPointerUp:finish,onPointerCancel:finish,onLostPointerCapture:finish,onClick},
    panelHandleProps: {
      onPointerDown: startPanelDrag, onPointerMove: movePanel, onPointerUp: finishPanelDrag,
      onPointerCancel: finishPanelDrag, onLostPointerCapture: finishPanelDrag,
    },
  };
}
