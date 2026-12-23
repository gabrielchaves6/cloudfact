import { PAGE_HEAD, MARK } from '../tunnel/gate.js';

// Use the platform's JSON converters to keep encoded credentials out of app code and browser storage.
const browser = String.raw`
async function keyAction(action, body = {}) {
  const res = await fetch('/.cloudfact/keys/' + action, {
    method:'POST', credentials:'same-origin', cache:'no-store',
    headers:{'content-type':'application/json','x-cloudfact-keys':'1'}, body:JSON.stringify(body)
  });
  if (!res.ok) throw new Error(res.status === 401 ? 'session' : 'failed');
  return res.json();
}
function canUseKeys() {
  return !!window.PublicKeyCredential?.parseCreationOptionsFromJSON && !!window.PublicKeyCredential?.parseRequestOptionsFromJSON;
}
`;

export const PASSKEY_LOGIN =
  browser +
  String.raw`
if (passkey) {
  if (!canUseKeys()) { passkey.hidden = true; $("#keyDivider").hidden = true; }
  passkey.addEventListener("click", async () => {
    if (passkey.disabled) return;
    passkey.disabled = true;
    $("#msg").textContent = ""; $("#err").textContent = "";
    try {
      const {options} = await keyAction('login');
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);
      const credential = await navigator.credentials.get({publicKey});
      const data = await keyAction('authenticate', { credential:credential.toJSON(), next, remember:$("#remember").checked });
      pending.clear();
      location.replace(data.next);
    } catch (error) {
      $("#err").textContent = error.name === 'NotAllowedError' ? say.cancelled : say.keyError;
    } finally { passkey.disabled = false; }
  });
}
`;

const manage =
  browser +
  String.raw`
const $ = (s) => document.querySelector(s);
const t = JSON.parse($("#labels").textContent);
function notify(message, failure=false) {
  $("#status").textContent=message;
  $("#status").classList.toggle("error",failure);
}
function failed(error){
  if(error.message === 'session'){ location.reload(); return; }
  notify(error.name==='NotAllowedError'?t.cancelled:error.name==='InvalidStateError'?t.existing:t.failure,true);
}
async function showKeys(){
  const {keys}=await keyAction("list");
  const list=$("#keys");
  list.replaceChildren();
  for(const key of keys){
    const row=document.createElement('li');
    const name=document.createElement('strong');
    name.textContent=key.label;
    const time=document.createElement('small');
    time.textContent=(key.used ? t.last : t.created) + ' ' + new Date(key.used || key.created).toLocaleDateString(document.documentElement.lang);
    const action=document.createElement('button');
    action.className="remove";
    action.type="button";
    action.textContent=t.remove;
    action.setAttribute('aria-label',t.remove+' '+key.label);
    action.addEventListener('click', async () => {
      if(!confirm(t.confirm+' '+key.label+'?'))return;
      action.disabled=true;
      try {
        await keyAction('remove',{ref:key.ref});
        notify(t.removed);
        await showKeys();
      }catch(error){failed(error);action.disabled=false}
    });
    row.append(name,time,action);
    list.append(row);
  }
  list.hidden=!keys.length;
}
const form=$("#register");
if(form){
  const add=$("#add");
  if(!canUseKeys()){add.disabled=true;notify(t.browser,true)}
  form.addEventListener("submit",async (event)=>{
    event.preventDefault();
    const label=$("#name").value.trim() || t.defaultName;
    add.disabled=true;
    notify(t.wait);
    try{
      const data=await keyAction('register');
      if(data.full){notify(t.full,true);return}
      const publicKey=PublicKeyCredential.parseCreationOptionsFromJSON(data.options);
      const credential=await navigator.credentials.create({publicKey});
      await keyAction('save',{credential:credential.toJSON(),label});
      form.reset();
      notify(t.done);
      await showKeys();
    }catch(error){failed(error)}
    finally{add.disabled=false}
  });
  showKeys().catch(failed);
}
`;

const markup = `${PAGE_HEAD.replace('lang="en"', 'lang="{{lang}}"')}<style>
*{box-sizing:border-box}
.box{width:min(100%,26rem);min-width:0;padding:2rem 1.5rem}
h1{font-size:24px;margin:.65rem 0 .25rem}
p{font-size:14px;line-height:1.55;color:#aaa9a4}
label{display:block;text-align:left;font-size:14px;color:#ccc;margin:1.45rem 0 .4rem}
input,button,.action{display:block;width:100%;font:inherit;border-radius:10px;padding:.7rem .85rem;border:0}
button,.action{cursor:pointer;color:#141413;background:#f4f4f1;font-weight:500;margin-top:.75rem;text-decoration:none}
button:disabled{opacity:.6;cursor:default}
input{background:#161615;border:1px solid #383837;color:inherit}
#keys{padding:0;margin:1.4rem 0 1rem}
li{display:grid;text-align:left;align-items:center;grid-template-columns:minmax(0,1fr) auto;gap:.15rem 1rem;border-bottom:1px solid #2c2c2a;padding:.9rem 0}
strong{overflow-wrap:anywhere;font-size:15px;font-weight:500}
small{font-size:13px;color:#aaa9a4}
.remove{background:transparent;color:#ff998e;border:1px solid #54342f;padding:.4rem .65rem;grid-area:1/2/3;font-size:13px;margin:0}
#status:not(:empty){margin-top:.85rem;color:#81d9ad}
#status.error:not(:empty){color:#ff998e}
.back{display:inline-block;padding:.45rem;color:#d6d6d1;font-size:14px;margin-top:1.05rem;text-decoration:none}
a:hover{text-decoration:underline} [hidden]{display:none!important}
</style><body><main class="box">
<img src="${MARK}" alt="Cloudfact"><h1>Passkeys</h1>
<p>{{description}}</p>
{{content}}
<p id="status" role="status" aria-live="polite"></p>
<a class="back" href="/">← {{back}} {{site}}</a>
</main><script type="application/json" id="labels">{{labels}}</script><script>${manage}</script></body></html>`;

export const PASSKEY_JS = String.raw`
const KEYS_PAGE='/.cloudfact/passkeys';
const KEYS_API='/.cloudfact/keys/';
const KEY_TICKET='__Host-cloudfact_challenge';
const keyEnabled=env=>env.CLOUDFACT_PASSKEYS==='1' && !!env.CLOUDFACT_KEYS;
const management=${JSON.stringify(markup)};
const keyLabels={
 en:{description:'Use a fingerprint, face scan or device PIN to log in to Cloudfact apps. Email codes stay available.',
 stale:'Please verify your identity again before changing your passkeys.', verify:'Verify your identity',back:'Back to',
 label:'Passkey name (optional)',defaultName:'My passkey',add:'Register passkey',remove:'Remove',confirm:'Remove this passkey from Cloudfact',removed:'Passkey removed.',
 last:'Last used',created:'Added',wait:'Follow the instructions on your device.',done:'Passkey registered. You can use it next time you log in.',
 browser:'Update your browser to register a passkey.',existing:'This passkey is already registered.',cancelled:'Passkey registration cancelled.',
 full:'Remove an old passkey before adding another.',failure:'Could not update your passkeys. Reload this page and try again.'},
 pt:{description:'Use a digital, o rosto ou o PIN do dispositivo para entrar nos apps do Cloudfact. Você ainda pode usar o código por e-mail.',
 stale:'Confirme sua identidade novamente antes de alterar suas passkeys.',verify:'Confirmar identidade',back:'Voltar para',
 label:'Nome da passkey (opcional)',defaultName:'Minha passkey',add:'Cadastrar passkey',remove:'Remover',confirm:'Remover esta passkey do Cloudfact',removed:'Passkey removida.',
 last:'Último uso',created:'Criada em',wait:'Siga as instruções do seu dispositivo.',done:'Passkey cadastrada. Use-a no próximo login.',
 browser:'Atualize seu navegador para cadastrar uma passkey.',existing:'Esta passkey já foi cadastrada.',cancelled:'Cadastro da passkey cancelado.',
 full:'Remova uma passkey antiga antes de adicionar outra.',failure:'Não foi possível atualizar suas passkeys. Recarregue a página e tente novamente.'},
};
function recent(session) {
  const age = Date.now()/1000 - session?.authAt;
  return !!session?.sid && age >= 0 && age < 900;
}
function keyPage(request, url, session, env) {
  const lang=langOf(request), t=keyLabels[lang];
  const fresh=recent(session);
  const content=fresh ?
    '<ul id="keys" hidden></ul><form id="register"><label for="name">'+t.label+'</label><input id="name" placeholder="'+t.defaultName+'" autocomplete="off" maxlength="64"><button id="add" type="submit">'+t.add+'</button></form>' :
    '<a class="action" href="/.cloudfact/passkeys/confirm">'+t.verify+'</a>';
  const data={lang,content,site:escapeHtml(siteOf(url,env)),back:t.back,description:fresh?t.description:t.stale,labels:JSON.stringify(t)};
  return reply(200,management.replace(/\{\{(\w+)\}\}/g,(_,k)=>data[k]),LOGIN_HEADERS);
}
async function keyRoute(request,env,url){
  if(!keyEnabled(env))return reply(404,null);
  const action=url.pathname.slice(KEYS_API.length);
  const login=action==='login'||action==='authenticate';
  if(!['login','authenticate','list','register','save','remove'].includes(action))return reply(404,null);
  if(request.method!=='POST')return reply(405,null,{allow:'POST'});
  if(request.headers.get('origin')!==url.origin || request.headers.get('x-cloudfact-keys')!=='1' ||
     (request.headers.get('content-type')||'').split(';')[0]!=='application/json')return reply(403,null);
  const session=login?null:await readSession(request,env);
  if(!login && !recent(session))return reply(401,null);
  if(!env.CLOUDFACT_SESSION_SECRET)return reply(503,null);
  if(await limited(env,request,'key-'+action))return reply(429,null);
  if(Number(request.headers.get('content-length'))>32768)return reply(413,null);
  try{
    const raw=await request.text();
    if(raw.length>32768)return reply(413,null);
    const input=JSON.parse(raw);
    const start=action==='login'||action==='register';
    const ticket=start?crypto.randomUUID():cookieNamed(request,KEY_TICKET);
    const body={origin:url.origin, action,ticket,owner:session?.e??null,session:session?.sid??null,
      credential:input.credential,ref:input.ref,label:input.label};
    const stub=env.CLOUDFACT_KEYS.get(env.CLOUDFACT_KEYS.idFromName('cloudfact'));
    const res=await stub.fetch('https://keys/',{method:'POST',body:JSON.stringify(body)});
    if(!res.ok)return reply(403,null);
    const result=await res.json();
    if(start && result.options)return jsonReply(200,{options:result.options},{
      'set-cookie':KEY_TICKET+'='+ticket+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=120'
    });
    if(action==='authenticate'){
      if(!allowedEmails(env).includes(result.email))return reply(403,null);
      return jsonReply(200,{next:safeNext(input.next)},{'set-cookie':await freshSession(request,env,url,result.email,input.remember!==false)});
    }
    if(action==='list')return jsonReply(200,{keys:result.keys});
    if(result.full)return jsonReply(200,{full:true});
    if(result.ok)return jsonReply(200,{ok:true});
    return reply(403,null);
  }catch{return reply(400,null)}
}
`;
