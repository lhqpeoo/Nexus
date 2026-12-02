import { useCallback,useEffect,useRef,useState } from 'react';
import { subscribeAdminRealtime,type AdminWsStatus } from '../../../services/admin.service';
import { adminDashboardService } from '../services/admin-dashboard-service';
import type { AdminDashboardData,DashboardRange } from '../types/admin-dashboard-types';
export function useAdminDashboard() {
  const [range,setRange]=useState<DashboardRange>('30days'),[data,setData]=useState<AdminDashboardData|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[status,setStatus]=useState<AdminWsStatus>('DISCONNECTED');
  const [revision,setRevision]=useState(0),[notice,setNotice]=useState('');
  const fetching=useRef(false),queued=useRef(false);
  const refresh=useCallback(()=>{if(fetching.current){queued.current=true;return;}setRevision(value=>value+1);},[]);
  useEffect(()=>{
    const controller=new AbortController();fetching.current=true;setLoading(true);setError('');
    void adminDashboardService.get(range,controller.signal).then(value=>{if(!controller.signal.aborted){setData(value);setNotice('');}})
      .catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'Không tải được Tổng quan.');})
      .finally(()=>{if(!controller.signal.aborted){fetching.current=false;setLoading(false);if(queued.current){queued.current=false;setRevision(value=>value+1);}}});
    return()=>{controller.abort();fetching.current=false;queued.current=false;};
  },[range,revision]);
  useEffect(()=>subscribeAdminRealtime(['dashboard','orders','auctions','users','event_logs'],summary=>{setNotice(summary);refresh();},setStatus),[refresh]);
  useEffect(()=>{
    if(status==='CONNECTED')return;
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')refresh();},60000);
    return()=>window.clearInterval(timer);
  },[status,refresh]);
  return {range,setRange:(value:DashboardRange)=>{setData(null);setRange(value);},data,loading,error,status,refresh,notice};
}
