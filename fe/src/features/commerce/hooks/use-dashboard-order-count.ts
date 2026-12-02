import { useEffect,useRef,useState } from 'react';

export function useDashboardOrderCount(total:number) {
  const target=useRef(total);
  target.current=total;
  const [count,setCount]=useState(0),[finished,setFinished]=useState(false);

  useEffect(()=>{
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){setFinished(true);return;}
    let frame:number,start:number|undefined;
    const tick=(now:number)=>{
      start??=now;
      const progress=Math.min((now-start)/1400,1);
      setCount(Math.round(target.current*(1-Math.pow(1-progress,3))));
      if(progress<1){frame=window.requestAnimationFrame(tick);return;}
      setFinished(true);
    };
    frame=window.requestAnimationFrame(tick);
    return()=>window.cancelAnimationFrame(frame);
  },[]);

  return finished?total:count;
}
