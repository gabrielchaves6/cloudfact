import { createHash } from 'node:crypto';
import { CATALOG_STYLE, CATALOG_UI } from './catalog-ui.js';
/** The catalog is static. Only the authenticated response gets the current account's menu. */
const style = `<style>
#cf-profile{position:relative;flex:none;margin-left:4px}
#cf-profile summary{list-style:none;cursor:pointer;display:grid;place-items:center;width:38px;height:38px;border-radius:50%;user-select:none}
#cf-profile summary::-webkit-details-marker{display:none}
#cf-profile summary span{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--ink);color:var(--surface);font-size:14px;font-weight:500}
#cf-profile summary:hover,#cf-profile[open] summary{box-shadow:inset 0 0 0 1px #777771}
#cf-profile :is(summary,a,button):focus-visible{outline:2px solid var(--ink);outline-offset:2px}
#cf-profile .cf-menu{position:absolute;z-index:1;right:0;top:calc(100% + 8px);width:min(252px,calc(100vw - 32px));max-height:calc(100dvh - 80px);overflow:auto;background:#191919;border:1px solid #343434;border-radius:13px;padding:6px;box-shadow:0 12px 36px #0008,0 2px 6px #0004}
#cf-profile bdi{display:block;overflow-wrap:anywhere;font-size:13px;color:#bdbdb7;padding:9px 6px 12px;margin:0 5px 5px;border-bottom:1px solid #303030}
#cf-profile form{margin:0}
#cf-profile :is(a,button){display:flex;align-items:center;gap:11px;width:100%;min-height:42px;border:0;border-radius:8px;padding:8px 11px;font:inherit;font-size:14px;text-decoration:none;color:var(--ink);background:none;cursor:pointer}
#cf-profile svg{color:#acaca7}
#cf-profile :is(a,button):is(:hover,:focus-visible){background:#2b2b2b}
#cf-profile :is(a,button):is(:hover,:focus-visible) svg{color:inherit}
@media(max-width:780px){header .slogan{display:none}}
@media(max-width:600px){header{padding:14px 16px;gap:10px}header #q{width:clamp(130px,100vw - 300px,240px);font-size:16px}}
@media(max-width:450px){
  header{display:grid;grid-template-columns:minmax(0,1fr) auto}
  header .tools{display:contents}
  header #q{grid-area:2/1/3/-1;width:100%;min-width:0}
  #cf-profile{margin:0}
  #cf-profile :is(a,button){min-height:46px}
}
</style>`;

const passkeys = `<a href="/.cloudfact/passkeys">
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 13a6 6 0 1 0-3-3L3 18v3h4v-3h3v-3h2z"/><circle cx="17" cy="7" r="1"/>
  </svg>Passkeys
</a>`;

const menu = `<details id="cf-profile">
  <summary aria-label="Account menu"><span aria-hidden="true">{{initial}}</span></summary>
  <div class="cf-menu">
    <bdi dir="ltr">{{email}}</bdi>
    {{passkeys}}
    <form action="/.cloudfact/logout" method="post">
      <button type="submit">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M9 12h12m-5-5 5 5-5 5"/>
        </svg>Sign out
      </button>
    </form>
  </div>
</details>
<script>
(() => {
  const profile = document.getElementById('cf-profile');
  function dismiss(event) {
    if (profile.open && !profile.contains(event.target)) profile.open = false;
  }
  document.addEventListener('click', dismiss);
  document.addEventListener('focusin', dismiss);
  document.addEventListener('keydown', event => {
    if (profile.open && event.key === 'Escape') {
      profile.open = false;
      profile.querySelector('summary').focus();
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
})();
</script>`;

// Track UI changes independently of the signed-in user and the deployment inventory.
export const CATALOG_VERSION = createHash('sha256')
  .update(style + menu + CATALOG_STYLE + CATALOG_UI)
  .digest('hex')
  .slice(0, 12);

export const PROFILE_JS = String.raw`
function withProfile(response, email, hasPasskeys) {
  const slots = {
    initial: escapeHtml(email.charAt(0).toUpperCase()),
    email: escapeHtml(email),
    passkeys: hasPasskeys ? ${JSON.stringify(passkeys)} : ''
  };
  const html = ${JSON.stringify(menu)}.replace(/\{\{(\w+)\}\}/g, (_, key) => slots[key]);
  response.headers.set('cache-control', 'private, no-store');
  response.headers.delete('etag');
  response.headers.delete('last-modified');
  return new HTMLRewriter()
    .on('head', {element(el) { el.append(${JSON.stringify(style + CATALOG_STYLE)}, {html:true}); }})
    .on('header .slogan',{element(el){ el.remove(); }})
    .on('body',{element(el){
      el.setAttribute('data-cf-version','${CATALOG_VERSION}');
      el.append(${JSON.stringify(CATALOG_UI)}, {html:true});
    }})
    .on('header .tools', {element(el) { el.append(html, {html:true}); }})
    .transform(response);
}
`;
