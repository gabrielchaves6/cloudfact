// Runs only after the catalog worker has verified the session, origin and control header.
export const CATALOG_ACTIONS = String.raw`
function catalogLink(name,link,privateWorker){
  if(!['on','stopped','unknown','unavailable'].includes(link?.state))return {state:'unknown'};
  const result={state:link.state};
  if(privateWorker && typeof link.expiresAt==='string' && Number.isFinite(Date.parse(link.expiresAt))){
    result.expiresAt=link.expiresAt;
    if(Date.parse(link.expiresAt)>Date.now() && typeof link.href==='string'){
      const u=new URL(link.href);
      if(u.protocol==='https:' && u.hostname.split('.')[0]===name && u.hostname.endsWith('.workers.dev') &&
        u.href===u.origin+'/'+u.hash && /^#key=[a-zA-Z0-9_-]+$/.test(u.hash))result.href=u.href;
    }
  }
  return result;
}
async function catalogAction(request,env,url,targets) {
  const names = new Set([...targets.workers,...Object.keys(targets.tunnels),...(targets.manager?.names || [])]);
  const write = request.method === 'POST';
  if (!write && request.method !== 'GET') return answer(405,{error:'method'});
  const isIcon=url.pathname==='/.cloudfact/icon';
  const max=isIcon?32768:2048;
  let data;
  if (write) {
    if (request.headers.get('origin')!==url.origin || request.headers.get('content-type')?.split(';')[0]!=='application/json')
      return answer(403,{error:'forbidden'});
    if (Number(request.headers.get('content-length'))>max) return answer(413,{error:'too_large'});
    try {
      const raw=await request.text();
      if (raw.length>max) return answer(413,{error:'too_large'});
      data=JSON.parse(raw);
    } catch {return answer(400,{error:'bad_request'});}
  }
  if(url.pathname==='/.cloudfact/archive'){
    if(!env.STORE) return answer(503,{error:'unavailable'});
    const store=env.STORE.get(env.STORE.idFromName('catalog-archive-v1'));
    if(!write){
      const response=await store.fetch('https://archive/items?prefix=archive:');
      if(!response.ok) return answer(503,{error:'unavailable'});
      const {items}=await response.json();
      return answer(200,{archivable:[...names],archived:items.map(row=>row.k.slice(8)).filter(name=>names.has(name))});
    }
    if(typeof data?.name!=='string'||typeof data?.archived!=='boolean')return answer(400,{error:'bad_request'});
    if(!names.has(data.name))return answer(404,{error:'unknown'});
    const result=await store.fetch('https://archive/items?k='+encodeURIComponent('archive:'+data.name),
      data.archived ? {method:'PUT',body:JSON.stringify({v:true})} : {method:'DELETE'});
    if(!result.ok)return answer(503,{error:'unavailable'});
    return answer(200,{name:data.name,archived:data.archived});
  }
  if(!targets.manager?.url) return answer(404,{error:'no_manager'});
  if(url.pathname==='/.cloudfact/renew'){
    if(!write)return answer(405,{error:'method'});
    const {name,expiresAt}=data||{};
    if(typeof name!=='string'||!targets.workers.includes(name)||!targets.manager.names?.includes(name))return answer(404,{error:'unknown'});
    if(typeof expiresAt!=='string'||!(Date.parse(expiresAt)<=Date.now()))return answer(400,{error:'bad_request'});
    try{
      const saved=await manageCatalog(targets.manager,'/renew',{name,expiresAt});
      const link=catalogLink(name,saved.link,true);
      if(saved.name!==name||!link.href)throw Error();
      return answer(200,{name,link});
    } catch {return answer(409,{error:'renew_failed',message:'Não foi possível confirmar a renovação. Atualize o status antes de tentar de novo.'});}
  }
  if(isIcon){
    if(!write)return answer(405,{error:'method'});
    if(typeof data?.name!=='string'||!targets.manager.names?.includes(data.name))return answer(404,{error:'unknown'});
    if(data.icon!==null&&(typeof data.icon!=='string'||!/^data:image\/png;base64,[a-zA-Z0-9+/]+={0,2}$/.test(data.icon)))return answer(400,{error:'bad_request'});
    try{
      const applied=targets.workers.includes(data.name);
      const saved=await manageCatalog(targets.manager,'/icon',{name:data.name,icon:data.icon,worker:applied});
      if(saved.name!==data.name||saved.applied!==applied)throw Error();
      return answer(200,{name:saved.name,applied});
    } catch {return answer(502,{error:'unavailable',message:'Não foi possível atualizar o favicon. Confira a conexão da VM e tente de novo.'});}
  }
  if(write && data?.id!==null && (typeof data?.id!=='string'||data.id.length>240))return answer(400,{error:'bad_request'});
  try {
    const inventory=await manageCatalog(targets.manager,'/machines',write?{id:data.id}:undefined);
    if(!Array.isArray(inventory.machines))return answer(503,{error:'unavailable'});
    const machines=inventory.machines.map(m=>({
      id:m.id,kind:m.kind,label:m.label,connected:m.connected===true,apps:m.apps.filter(name=>names.has(name)),
      permissions:m.kind==='vm'?['publish','projects','remove']:['forward']
    }));
    const icons=Object.fromEntries(Object.entries(inventory.icons||{}).filter(([k])=>names.has(k)||k.startsWith('project:')));
    const selected=Object.fromEntries(Object.entries(inventory.selected||{}).filter(([k])=>names.has(k)));
    return answer(200,{machines,icons,selected,workers:targets.workers,editable:targets.manager.names||[],preferred:inventory.preferred,checkedAt:inventory.checkedAt});
  } catch {return answer(503,{error:'unavailable'});}
}
`;
