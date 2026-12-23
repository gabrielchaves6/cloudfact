// Only the sign-in page talks to the other origin. The source's cookie never leaves its host.
// A short-lived, single-use grant is bound to both origins and to the verifier in a target-only cookie.
export const SSO_BROWSER = String.raw`
async function resumeSession(){
  const peers = say.peers ? say.peers.split(',') : [];
  if (!peers.length) return false;
  let timeout;
  async function send(url,body) {
    const res=await fetch(url,{method:'POST',mode:'cors',redirect:'error',credentials:'include',cache:'no-store',
      headers:{'content-type':'application/json','x-cloudfact-sso':'1'},body:JSON.stringify(body),signal:timeout});
    if(!res.ok || res.status===204) return null;
    return res.json();
  }
  $("#msg").textContent=say.checking;
  try {
    timeout=AbortSignal.timeout(6500);
    const {challenge,next:active}=await send('/.cloudfact/sso/start',{next});
    if(active) { pending.clear(); location.replace(active); return true; }
    for (const peer of peers) {
      const offered=await send(peer+'/.cloudfact/sso/offer',{challenge}).catch(()=>null);
      if (!offered?.ticket) continue;
      const done=await send('/.cloudfact/sso/accept',{peer,ticket:offered.ticket,next});
      if(done?.next){
        pending.clear();
        location.replace(done.next);
        return true;
      }
    }
  } catch {}
  return false;
}
`;

export const SSO_JS = String.raw`
const SSO_PATH='/.cloudfact/sso/';
const SSO_COOKIE='__Host-cloudfact_verifier';
// The sign-in page only learns about providers. A client can request a grant
// from its catalog, but cannot issue grants to the catalog or another client.
function ssoPeers(env,url,offer=false){
  if(!keyEnabled(env)) return [];
  const extra=offer ? env.CLOUDFACT_SSO_CLIENTS : env.CLOUDFACT_SSO_SOURCES;
  const origins=[env.CLOUDFACT_SSO_PEERS,extra].filter(Boolean).join(',');
  return origins.split(',').filter(peer=>{
    try {
      const p=new URL(peer);
      return p.protocol==='https:' && p.origin===peer && p.origin!==url.origin;
    }catch{return false}
  });
}
async function ssoRegistry(env,origin,action,values) {
  const ns=env.CLOUDFACT_KEYS;
  const response=await ns.get(ns.idFromName('cloudfact')).fetch('https://keys/',{
    method:'POST', body:JSON.stringify({origin,action,...values})
  });
  if(!response.ok) return null;
  return response.json();
}
async function ssoRoute(request,env,url){
  const action=url.pathname.slice(SSO_PATH.length);
  const offer=action==='offer';
  const peers=ssoPeers(env,url,offer);
  if(!peers.length || !['start','offer','accept'].includes(action))return reply(404,null);
  const from=request.headers.get('origin');
  if(offer ? !peers.includes(from) : from!==url.origin)return reply(403,null);
  const headers=offer ? {
    'access-control-allow-origin':from,'access-control-allow-credentials':'true','vary':'Origin',
    'access-control-allow-methods':'POST','access-control-allow-headers':'content-type, x-cloudfact-sso',
    'access-control-max-age':'300'
  }:{};
  if(offer && request.method==='OPTIONS')return reply(204,null,headers);
  if(request.method!=='POST'||request.headers.get('x-cloudfact-sso')!=='1'||
    request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(403,null);
  if(Number(request.headers.get('content-length'))>4096)return reply(413,null);
  try {
    const body=await request.text();
    if(body.length>4096)return reply(413,null);
    const input=JSON.parse(body);
    const session=await readSession(request,env);
    if(offer) {
      if(!session?.sid || !/^[a-f0-9]{64}$/.test(input.challenge))return reply(204,null,headers);
      if(await limited(env,request,'sso-offer'))return reply(429,null,headers);
      const grant=await ssoRegistry(env,url.origin,'sso-issue',{session,peer:from,challenge:input.challenge});
      return grant?.ticket ? jsonReply(200,{ticket:grant.ticket},headers) : reply(204,null,headers);
    }
    // Never silently replace a signed-in account.
    if(session)return jsonReply(200,{next:safeNext(input.next)});
    if(action==='start') {
      const verifier=newRequest();
      return jsonReply(200,{challenge:await sha256(verifier)},{
        'set-cookie':SSO_COOKIE+'='+verifier+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=60'
      });
    }
    const verifier=cookieNamed(request,SSO_COOKIE);
    if(!verifier || !peers.includes(input.peer) || typeof input.ticket!=='string')return reply(403,null);
    if(await limited(env,request,'sso-accept'))return reply(429,null);
    const grant=await ssoRegistry(env,url.origin,'sso-redeem',{ticket:input.ticket,peer:input.peer,challenge:await sha256(verifier)});
    const claims=grant?.session;
    if(!claims || !allowedEmails(env).includes(claims.e) || !env.CLOUDFACT_SESSION_SECRET)return reply(403,null);
    return jsonReply(200,{next:safeNext(input.next)},{
      'set-cookie':await sessionCookie(env,claims.e,claims.r===1,claims,true)
    });
  }catch{return reply(400,null,headers)}
}
`;
