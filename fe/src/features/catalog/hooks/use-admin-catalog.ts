import { useEffect,useRef,useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { catalogError } from '../services/admin-catalog-service';
export function useCatalogPermissions(){
  const {session}=useAuth();
  return (permission:string)=>Boolean(session?.user.roles.includes('ADMIN')&&session.user.permissions?.includes(permission));
}
export function useAdminCatalog<T>(load:(signal:AbortSignal)=>Promise<T>,dependencies:unknown[]){
  const [data,setData]=useState<T|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0);
  const loader=useRef(load);loader.current=load;
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');
    loader.current(controller.signal).then(result=>{if(!controller.signal.aborted)setData(result);}).catch(e=>{if(!controller.signal.aborted)setError(catalogError(e));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[...dependencies,version]);
  return {data,loading,error,refresh:()=>setVersion(v=>v+1)};
}
export function useCatalogSearch(value:string){
  const [query,setQuery]=useState(value);
  useEffect(()=>{const timer=setTimeout(()=>setQuery(value),350);return()=>clearTimeout(timer);},[value]);return query;
}
