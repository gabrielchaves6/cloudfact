import { MARK } from '../tunnel/gate.js';

// Inline styles, a CID mark and a text alternative keep the OTP usable without remote resources.
export const MAIL_HTML = `<!doctype html>
<html lang="{{lang}}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><title>{{subject}}</title></head>
<body style="margin:0;padding:0;background:#0d0d0d;color:#f4f4f1">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preview}}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#0d0d0d">
<tr><td align="center" style="padding:36px 16px 40px">
<!--[if mso]><table role="presentation" width="476"><tr><td><![endif]-->
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="max-width:476px;font-family:Arial,Helvetica,sans-serif">
<tr><td style="padding:0 4px 26px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td><img width="32" height="32" src="cid:cloudfact-mark" alt="" style="display:block;border:0"></td>
<td style="padding-left:10px;font:600 23px/32px Arial,Helvetica,sans-serif;letter-spacing:-1px;color:#f4f4f1">Cloudfact</td>
</tr></table></td></tr>
<tr><td bgcolor="#171716" style="padding:28px 24px 26px;border:1px solid #333331;border-radius:18px">
<h1 style="margin:0;color:#f4f4f1;font-size:24px;line-height:30px;letter-spacing:-.7px">{{title}}</h1>
<p style="margin:12px 0 22px;color:#c7c7c3;font-size:15px;line-height:23px">{{intro}} <strong style="color:#f4f4f1">{{site}}</strong>.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" dir="ltr" bgcolor="#f4f4f1" style="border-radius:12px;padding:16px 0 16px 6px;font:700 32px/42px 'Courier New',monospace;color:#101010;letter-spacing:6px;white-space:nowrap;-webkit-user-select:all;user-select:all">{{code}}</td></tr>
</table>
<p style="margin:18px 0 0;font-size:14px;line-height:21px;color:#c7c7c3">{{valid}}</p>
</td></tr>
<tr><td style="padding:22px 4px 0;color:#aaa9a4;font-size:13px;line-height:20px">{{security}}</td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;

export const MAIL_JS = String.raw`
const MAIL_HTML=${JSON.stringify(MAIL_HTML)};
const MAIL_MARK=${JSON.stringify(MARK.split(',')[1])};
function loginMessage(lang,host,code) {
  const slug=host.split('.')[0];
  const site=/^cloudfacts?$/i.test(slug)?'Cloudfact':slug.split('-').map(p=>p.charAt(0).toUpperCase()+p.slice(1)).join(' ');
  const minutes=CODE_TTL/60;
  const content=lang==='pt'?{
    lang:'pt-BR',site,code,
    subject:'Código de acesso · '+site,
    title:'Seu código de acesso',
    intro:'Volte à aba em que pediu o código e digite os seis números para entrar em',
    valid:'Este código vale por '+minutes+' minutos e só pode ser usado uma vez.',
    security:'Não compartilhe este código com ninguém. Se você não tentou entrar, ignore este e-mail.'
  }:{
    lang:'en',site,code,
    subject:'Sign-in code · '+site,
    title:'Your sign-in code',
    intro:'Return to the tab where you requested this code and enter the six digits to sign in to',
    valid:'This code expires in '+minutes+' minutes and can only be used once.',
    security:'Never share this code. If you didn’t try to sign in, you can ignore this email.'
  };
  const text=['Cloudfact',content.intro+' '+site+'.',code,content.valid,content.security].join('\n\n');
  const html=MAIL_HTML.replace(/\{\{(\w+)\}\}/g,(_,k)=>escapeHtml(k==='preview'?content.subject+'. '+content.valid:content[k]));
  return {subject:content.subject,text,html,attachments:[{filename:'cloudfact.png',content:MAIL_MARK,content_id:'cloudfact-mark',content_type:'image/png'}]};
}
`;

// Only an explicit Cloudflare service binding can invoke this named entry point. It is not an HTTP relay.
export const MAIL_RPC = String.raw`
import { WorkerEntrypoint } from 'cloudflare:workers';
export class CloudfactMailer extends WorkerEntrypoint {
  async sendLogin(origin,lang,address,code,id) {
    const env=this.env;
    if(!env.RESEND_API_KEY || !(env.CLOUDFACT_MAIL_CLIENTS||'').split(',').includes(origin) ||
      !allowedEmails(env).includes(address) || !['pt','en'].includes(lang) ||
      typeof code!=='string' || !/^\d{6}$/.test(code) || typeof id!=='string' || !/^[A-Za-z0-9_-]{32}$/.test(id))return false;
    return sendCode(env,lang,new URL(origin),address,code,id);
  }
}
`;
