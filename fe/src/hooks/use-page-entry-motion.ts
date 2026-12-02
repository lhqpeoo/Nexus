import { useEffect,useRef } from 'react';

const easing='cubic-bezier(0.22, 1, 0.36, 1)';
const overlaySelector='dialog, [role="dialog"], [class~="fixed"][class~="inset-0"]';

export function usePageEntryMotion(routeKey:string) {
  const rootRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const root=rootRef.current;
    if(!root||typeof root.animate!=='function'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const animations=new Set<Animation>(),slots=new Set<string>(),dialogs=new WeakSet<Element>();
    const images=new WeakSet<HTMLImageElement>(),imageCleanups=new Set<()=>void>();
    let entering=true,frame=0;

    function play(element:HTMLElement,delay=0,kind:'entry'|'fade'|'dialog'='entry') {
      const from:Keyframe=kind==='fade'?{opacity:0}:kind==='dialog'?{opacity:0,transform:'translateY(6px) scale(0.98)'}:{opacity:0,transform:'translateY(6px)'};
      const to:Keyframe=kind==='fade'?{opacity:1}:{opacity:1,transform:'none'};
      const animation=element.animate([from,to],{duration:kind==='dialog'?260:440,delay,easing,fill:'backwards'});
      animations.add(animation);
      animation.onfinish=()=>animations.delete(animation);
    }
    function once(element:HTMLElement,key:string,delay:number,kind:'entry'|'fade'='entry') {
      if(slots.has(key)||element.closest(overlaySelector)||element.matches('[role="alert"], [role="status"], .animate-pulse')||element.querySelector('.animate-pulse'))return;
      slots.add(key);play(element,delay,kind);
    }
    function revealImages() {
      root!.querySelectorAll<HTMLImageElement>('img').forEach((image,index)=>{
        if(index>=12||images.has(image)||image.closest(overlaySelector))return;
        images.add(image);
        if(image.complete){if(image.naturalWidth>0)play(image,0,'fade');return;}
        const cleanup=()=>{image.removeEventListener('load',onLoad);image.removeEventListener('error',cleanup);imageCleanups.delete(cleanup);};
        const onLoad=()=>{cleanup();if(entering&&image.isConnected)play(image,0,'fade');};
        image.addEventListener('load',onLoad,{once:true});image.addEventListener('error',cleanup,{once:true});imageCleanups.add(cleanup);
      });
    }
    function revealPage() {
      const page=root!.firstElementChild;if(!page)return;
      Array.from(page.children).forEach((child,index)=>{
        if(!(child instanceof HTMLElement)||child.matches(overlaySelector))return;
        const delay=Math.min(index*65,195);
        if(child.classList.contains('grid')){
          Array.from(child.children).slice(0,6).forEach((card,cardIndex)=>{if(card instanceof HTMLElement)once(card,`block-${index}-card-${cardIndex}`,Math.min(delay+cardIndex*45,210));});
        }else once(child,`block-${index}`,delay,child.querySelector('table')?'fade':'entry');
      });
      root!.querySelectorAll('tbody').forEach((body,index)=>{
        if(body.closest(overlaySelector)||slots.has(`rows-${index}`)||!body.children.length)return;
        slots.add(`rows-${index}`);
        Array.from(body.children).slice(0,5).forEach((row,i)=>{if(row instanceof HTMLElement)play(row,Math.min(110+i*35,250));});
      });
      revealImages();
    }
    function revealDialogs() {
      root!.querySelectorAll<HTMLElement>(overlaySelector).forEach(overlay=>{
        if(overlay instanceof HTMLDialogElement&&!overlay.open){dialogs.delete(overlay);return;}
        const panel=overlay.matches('dialog, [role="dialog"]')?overlay:overlay.firstElementChild;
        if(!(panel instanceof HTMLElement)||dialogs.has(panel))return;
        dialogs.add(panel);
        if(panel!==overlay)play(overlay,0,'fade');
        play(panel,0,'dialog');
      });
    }
    function scan(){frame=0;if(entering)revealPage();revealDialogs();}
    function schedule(){if(!frame)frame=window.requestAnimationFrame(scan);}
    const observer=new MutationObserver(schedule);
    observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
    schedule();
    // Allow the first API response to arrive; later refreshes keep their content steady.
    const timeout=window.setTimeout(()=>{entering=false;for(const cleanup of imageCleanups)cleanup();},10000);
    return()=>{
      entering=false;observer.disconnect();window.cancelAnimationFrame(frame);window.clearTimeout(timeout);
      for(const cleanup of imageCleanups)cleanup();
      for(const animation of animations)animation.cancel();
    };
  },[routeKey]);
  return rootRef;
}
