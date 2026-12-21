import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { ClientFilters, ClientDetail, ClientRow } from '@/lib/myClients';
const options = { staleTime: 5*60*1000, gcTime:10*60*1000, refetchOnWindowFocus:false };
export const clientArgs = (f: ClientFilters) => ({p_start:f.start,p_end:f.end,p_filial_ids:f.filialIds,p_seller:f.seller});
export function useMyClients(f:ClientFilters, search:string, page:number, enabled:boolean) {
 const {user}=useAuth();
 return useQuery({queryKey:['my-clients',user?.id,f,search,page],enabled:enabled&&!!user,...options,queryFn:async()=>{const {data,error}=await supabase.rpc('get_my_clients',{...clientArgs(f),p_search:search||null,p_limit:50,p_offset:page*50});if(error)throw error;return data as unknown as {rows:ClientRow[];total:number};}});
}
export function useMyClientDetail(key:string|null,f:ClientFilters) {
 const {user}=useAuth();
 return useQuery({queryKey:['my-client-detail',user?.id,key,f],enabled:!!key&&!!user,...options,queryFn:async()=>{const {data,error}=await supabase.rpc('get_my_client_detail',{...clientArgs(f),p_key:key!});if(error)throw error;return data as unknown as ClientDetail;}});
}
export function useMyClientSellers(filialIds:string[]|null,enabled:boolean) {
 const {user}=useAuth();
 return useQuery({queryKey:['my-client-sellers',user?.id,filialIds],enabled:enabled&&!!user,...options,queryFn:async()=>{const {data,error}=await supabase.rpc('get_my_clients_sellers',{p_filial_ids:filialIds});if(error)throw error;return data as unknown as {id:string;name:string;active:boolean}[];}});
}
