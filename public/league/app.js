'use strict';
{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS='league-night-v2',clone=o=>JSON.parse(JSON.stringify(o)),inClaude=!!(window.claude&&claude.use);
const pl=(n,w)=>n+' '+w+(n===1?'':'s'),sgn=n=>(n>0?'+':'')+n;

/* ===================== state, undo, saving ===================== */
let S={v:2,players:[],leagues:[]},M={};/* M: what the shared database last held, as path -> hash */
let ui={lid:null,tab:'night',nid:null,by:'units',tv:false};
try{const o=JSON.parse(localStorage.getItem(LS));if(o&&o.S&&o.S.v===2){S=o.S;M=o.M||{}}Object.assign(ui,JSON.parse(localStorage.getItem(LS+'-ui'))||{})}catch(e){}
let cur=JSON.stringify(S),hist=[],lsBad=false;
function keep(){try{localStorage.setItem(LS,JSON.stringify({S,M}));lsBad=false}catch(e){lsBad=true}}
function keepUi(){try{localStorage.setItem(LS+'-ui',JSON.stringify(ui))}catch(e){}}
/* n.e = when anything but a score last changed on a night (who is in, who plays whom), so a sub on one phone survives a score saved on another */
const lineupOf=n=>canon(Object.assign({},n,{e:0,m:n.m.map(m=>Object.assign({},m,{g:0,ff:0,t:0}))}));
/* n.x = scored games somebody removed on purpose. Any other score that is missing after a merge was lost to a redraw and is put back. */
function stampNights(before){const was={},had={};before.leagues.forEach(L=>L.nights.forEach(n=>{was[n.id]=lineupOf(n);had[n.id]=n.m.filter(E.played).map(m=>m.id)}));S.leagues.forEach(L=>L.nights.forEach(n=>{if(n.id in was&&was[n.id]!==lineupOf(n))n.e=Date.now();
  const now=new Set(n.m.map(m=>m.id)),cutm=(had[n.id]||[]).filter(i=>!now.has(i)),x=(n.x||[]).filter(i=>!now.has(i)).concat(cutm);if(x.length)n.x=[...new Set(x)].slice(-200);else delete n.x}))}
function save(msg,noUndo){let n=JSON.stringify(S);if(n!==cur){stampNights(JSON.parse(cur));n=JSON.stringify(S);hist.push(cur);if(hist.length>60)hist.shift();cur=n;keep();schedulePush()}render();if(msg)toast(msg,!noUndo)}
function goTo(j,msg){const now={};S.leagues.forEach(L=>L.nights.forEach(n=>n.m.forEach(m=>{now[m.id]=JSON.stringify([m.g,m.ff])})));
  const prev=S;S=JSON.parse(j);stampNights(prev);S.leagues.forEach(L=>L.nights.forEach(n=>n.m.forEach(m=>{if(m.id in now&&now[m.id]!==JSON.stringify([m.g,m.ff]))m.t=Date.now()})));cur=JSON.stringify(S);keep();schedulePush();closeDlg();if(!lg()){ui.lid=null;ui.tv=false}render();toast(msg)}
function undo(){if(!hist.length)return toast('Nothing to undo.');goTo(hist.pop(),'Undone.')}
/* Restore points: a full copy kept on this device just before anything drastic. */
const RP=LS+'-restore',points=()=>{try{return JSON.parse(localStorage.getItem(RP))||[]}catch(e){return[]}};
function point(label){if(!S.leagues.length)return;let a=points().concat({t:Date.now(),label,S:JSON.stringify(S)}).slice(-6);while(a.length){try{localStorage.setItem(RP,JSON.stringify(a));return}catch(e){a.shift()}}}
let tt;function toast(t,un){const el=$('#toast');el.innerHTML='<span></span>'+(un&&hist.length?'<button data-a="undo">Undo</button>':'');el.firstChild.textContent=t;el.hidden=false;clearTimeout(tt);tt=setTimeout(()=>{el.hidden=true},un?6000:4200)}

/* ===================== sync: one record per league, per night, and one for the player list ===================== */
let U=null,reqs=[],DB=null,DL=null,mode=inClaude?'wait':'org',ready=false,boards=null,syncErr='',got={},pushT=null,pushing=false,flying={},pendingRender=false,slow=false;
const canon=o=>Array.isArray(o)?'['+o.map(x=>canon(x===undefined?null:x)).join()+']':o&&typeof o==='object'?'{'+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(o[k])).join()+'}':JSON.stringify(o);
const hash=o=>{const s=canon(o);let a=5381,b=52711;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=(a*33^c)>>>0;b=(b*31+c)>>>0}return a.toString(36)+b.toString(36)};
function flatten(){
  const o={'org/players':{list:S.players.filter(p=>!p.demo)}};if(!o['org/players'].list.length)delete o['org/players'];
  S.leagues.forEach(L=>{if(L.demo)return;const{nights,...r}=L;o['leagues/'+L.id]=r;nights.forEach(n=>{o['nights/'+n.id]=Object.assign({lid:L.id},n)})});return o;
}
function putLocal(path,body){
  const[c,id]=path.split('/');
  if(c==='org'){const demo=S.players.filter(p=>p.demo);S.players=(body?clone(body.list||[]):[]).concat(demo);return}
  if(c==='leagues'){const i=S.leagues.findIndex(l=>l.id===id);if(!body){if(i>=0)S.leagues.splice(i,1);return}
    const L=Object.assign(clone(E.DEF),clone(body),{nights:i>=0?S.leagues[i].nights:[]});if(i>=0)S.leagues[i]=L;else S.leagues.push(L);return}
  S.leagues.forEach(L=>{L.nights=L.nights.filter(n=>n.id!==id)});if(!body)return;
  const{lid,...n}=clone(body),L=S.leagues.find(l=>l.id===lid);if(L){L.nights.push(n);L.nights.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0)}
}
/* Two phones on one night: every game keeps whichever score was entered last, so simultaneous saves never erase each other. */
function mergeNight(base,other){
  if((other.e||0)>(base.e||0))[base,other]=[clone(other),base];
  const by={};other.m.forEach(m=>{by[m.id]=m});
  base.m.forEach(m=>{const o=by[m.id];if(!o||(o.t||0)<=(m.t||0))return;m.g=o.g;m.t=o.t;if(o.ff)m.ff=o.ff;else delete m.ff});
  /* a score entered on the old line-up after it was redrawn elsewhere still counts */
  const ids=new Set(base.m.map(m=>m.id).concat(base.x||[],other.x||[]));
  other.m.filter(o=>!ids.has(o.id)&&E.played(o)).forEach(o=>{const ps=o.a.concat(o.b);base.m=base.m.filter(m=>m.r!==o.r||E.played(m)||!m.a.concat(m.b).some(x=>ps.includes(x))).concat(o)});return base;
}
function applyRemote(){
  const mine=flatten();let touched=false;
  ['leagues','nights','org'].forEach(c=>{
    const R=got[c]||{};
    Object.keys(R).forEach(p=>{const h=hash(R[p]);if(M[p]===h||(flying[p]&&flying[p]===h))return;
      const L=mine[p];if(L&&hash(L)===h){M[p]=h;return}
      const dirty=L&&M[p]&&hash(L)!==M[p];M[p]=h;
      if(L&&c==='nights')putLocal(p,dirty?mergeNight(clone(L),R[p]):mergeNight(clone(R[p]),L));else if(dirty)return;else putLocal(p,R[p]);
      touched=true});
    Object.keys(M).filter(p=>p.startsWith(c+'/')&&!(p in R)&&!flying[p]).forEach(p=>{const L=mine[p],clean=L&&hash(L)===M[p];delete M[p];if(clean){putLocal(p,null);touched=true}});
  });
  if(touched){cur=JSON.stringify(S);hist=[]}
  keep();if(touched)softRender();
}
function softRender(){const a=document.activeElement;if(mode!=='board'&&a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&$('#view').contains(a)){pendingRender=true;return}render()}
function schedulePush(){if(!DB||mode!=='org')return;clearTimeout(pushT);pushT=setTimeout(push,900)}
async function push(){
  if(!ready||pushing)return;pushing=true;let again=false;
  try{
    const want=flatten();S.leagues.forEach(L=>{if(!L.demo)want['board/'+L.id]=boardData(L)});
    for(const p of Object.keys(want)){const h=hash(want[p]);if(M[p]===h)continue;flying[p]=h;await DB.doc(p).set(JSON.parse(canon(want[p])));M[p]=h;delete flying[p];again=true}
    for(const p of Object.keys(M))if(!(p in want)){flying[p]='x';await DB.doc(p).delete();delete M[p];delete flying[p];again=true}
    syncErr='';
  }catch(e){flying={};syncErr=e&&e.code==='quota_exceeded'?'Storage is full. Delete an old league.':'Could not save online yet. Your work is kept on this device and will retry.';if(e&&e.code!=='quota_exceeded')setTimeout(schedulePush,15000)}
  pushing=false;keep();status();if(again)schedulePush();
}
function statusText(){
  if(!inClaude)return lsBad?'This browser is blocking storage. Download a backup before you close the page.':'Saved in this browser. Download a backup now and then.';
  if(mode!=='org')return'';if(!DB)return'Saved on this device only. Sign in to Claude to sync.';
  return syncErr||(!ready?'Checking for changes from your other devices…':'Saved and synced to your account.');
}
function status(){const e=$('#stat');if(e)e.textContent=statusText()}
async function connect(){
  if(!inClaude)return;
  const t=setTimeout(()=>{slow=true;if(mode==='wait')render()},8000);
  claude.use('downloads').then(d=>{DL=d}).catch(()=>{});
  let u=null,edit=false;try{u=U=await claude.use('user');edit=u?!!(await u.canEdit()):false}catch(e){}
  try{DB=await claude.use('db')}catch(e){}
  clearTimeout(t);
  if(edit||mode==='org'||(!u&&S.leagues.length)){mode='org';if(!DB){render();return}
    render();const seen={};
    ['leagues','nights','org'].forEach(c=>DB.collection(c).onSnapshot(s=>{if(s.metadata.fromCache||s.docs.some(d=>d.metadata&&d.metadata.hasPendingWrites))return;
      got[c]={};s.docs.forEach(d=>{got[c][c+'/'+d.id]=d.data()});seen[c]=1;
      if(seen.leagues&&seen.nights&&seen.org){const first=!ready;ready=true;applyRemote();status();if(first)render();schedulePush()}
    },()=>{syncErr='The connection to your saved leagues dropped. Reload to reconnect.';status()}));
    DB.collection('checkins').onSnapshot(s=>{reqs=s.docs.map(d=>Object.assign({},d.data(),{id:d.id})).filter(x=>typeof x.name==='string'&&x.name.trim());softRender()},()=>{});
    return}
  mode='board';if(!DB){boards=[];render();return}render();
  DB.collection('board').onSnapshot(s=>{boards=s.docs.map(d=>Object.assign({id:d.id},d.data()));softRender()},()=>{boards=boards||[];render()});
}

/* ===================== lookups ===================== */
const P=id=>S.players.find(p=>p.id===id),nm=id=>(P(id)||{}).name||'Removed player';
const lg=()=>S.leagues.find(l=>l.id===ui.lid),fixed=L=>L.partners==='fixed',tri=L=>E.side(L)===3;
/* 'Ann & Bob', or 'Ann, Bob & Cat' */
const duo=a=>a.length<3?a.join(' & '):a.slice(0,-1).join(', ')+' & '+a[a.length-1];
const uName=(L,id)=>{if(!fixed(L))return nm(id);const t=E.teamOf(L,id);return t?t.name||duo(E.mates(t).map(nm)):P(id)?nm(id):'Removed team'};
const night=L=>L.nights.find(n=>n.id===ui.nid)||E.currentNight(L);
const short=n=>{const w=n.trim().split(/\s+/);return w.length>1&&n.length>15?w[0]+' '+w[w.length-1][0]+'.':n};
const norm=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
/* Same DUPR ID is the same person. The same name with a different DUPR ID is somebody else. */
function addPerson(o){
  const d=(o.dupr||'').toUpperCase(),n=norm(o.name);
  let p=(d&&S.players.find(x=>(x.dupr||'').toUpperCase()===d))||S.players.find(x=>norm(x.name)===n&&!(d&&x.dupr));
  if(p){if(d&&!p.dupr)p.dupr=d;if(o.rating)p.rating=+o.rating;if(o.ext&&!p.ext)p.ext=o.ext;return p}
  p={id:E.uid('p'),name:String(o.name).trim().slice(0,60),dupr:d,ext:o.ext||'',rating:+o.rating||null};S.players.push(p);return p;
}
function join(L,pid,sub){let m=E.member(L,pid);if(m){delete m.gone;return m}m={p:pid};if(sub)m.sub=true;L.members.push(m);return m}
const score=m=>m.ff?'Forfeit':m.g.map(g=>g.join('–')).join(', ');

/* ===================== files and clipboard ===================== */
async function saveFile(name,text){
  if(inClaude&&!DL)try{DL=await claude.use('downloads')}catch(e){}
  if(DL){try{await DL.save({filename:name,data:text});return true}catch(e){if(e&&e.code==='declined'){toast('Not saved.');return false}}}
  else if(!inClaude){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return true}
  showText('Copy this into a file named '+name,text);return false;
}
async function copy(text,msg){try{await navigator.clipboard.writeText(text);toast(msg||'Copied.')}catch(e){showText('Copy this text',text)}}
function showText(t,text){dlg(`<h2>${esc(t)}</h2><textarea id="outText" readonly style="min-height:240px;margin:14px 0">${esc(text)}</textarea><button data-a="close">Close</button>`);$('#outText').select()}
function dlg(h){const d=$('#dlg');d.innerHTML=h;if(!d.open)d.showModal();d.scrollTop=0}
function closeDlg(){const d=$('#dlg');if(d.open)d.close()}

/* ===================== shared pieces ===================== */
const seg=(name,opts,val)=>`<div class="seg">${opts.map(([v,l])=>`<button type="button" data-a="seg" data-k="${name}" data-v="${v}" class="${String(val)===String(v)?'on':''}" aria-pressed="${String(val)===String(v)}">${l}</button>`).join('')}</div>`;
const fs=(l,h,c)=>`<fieldset class="${c||''}"><legend>${l}</legend>${h}</fieldset>`;
const holdText=t=>{const s=Math.ceil((t-Date.now())/1000);return s>0?'Injury timeout '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):'Injury timeout is over'};
const mmss=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
/* c = {run,end,left}. A running clock counts down in place; app-wide it beeps once when it reaches zero. */
const clk=(c,cls)=>`<b class="tmr ${cls||''} ${c.run?'':c.left?'off':'zero'}" ${c.run?`data-end="${+c.end}"`:''}>${mmss(c.run?Math.max(0,Math.ceil((c.end-Date.now())/1000)):+c.left||0)}</b>`;
let AC=null,wake=null;const rung=new Set();
function sound(){try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();AC.resume()}catch(e){}if(navigator.wakeLock&&!wake)navigator.wakeLock.request('screen').then(w=>{wake=w;w.addEventListener('release',()=>{wake=null})}).catch(()=>{})}
function beep(k){if(!AC)return;for(let i=0;i<k;i++){const o=AC.createOscillator(),g=AC.createGain();o.connect(g);g.connect(AC.destination);o.frequency.value=740;g.gain.value=.25;o.start(AC.currentTime+i*.4);o.stop(AC.currentTime+i*.4+.26)}}
function tick(){const now=Date.now();let hit=false;$$('[data-end]').forEach(e=>{const end=+e.dataset.end,left=Math.max(0,Math.ceil((end-now)/1000));e.textContent=mmss(left);
    if(!left&&!e.classList.contains('zero')){e.classList.add('zero');if(!rung.has(end)){rung.add(end);if(now-end<8000){beep(4);hit=true}}}});if(hit)softRender()}
setInterval(tick,300);
setInterval(()=>$$('[data-hold]').forEach(e=>{e.textContent=holdText(+e.dataset.hold)}),1000);
/* A game drawn as a court: each player stands in a service box, the scores sit in the kitchen. */
function courtHTML(o){
  const g=o.sc||['',''],t=o.tag||'button',half=s=>o[s].map((x,i)=>`<span class="${s}${i+1} ${i===o[s].length-1?'l2':''} ${o.w===s?'won':''}">${esc(short(x))}</span>`).join('');
  return `<${t} class="ct ${o.live?'live':''}" ${o.attr||''}><div class="ch">${esc(o.title)}<span>${esc(o.sub||'')}${o.clk?' '+clk(o.clk):''}</span></div><div class="cf ${o.a.length>2?'t3':''}">
  ${half('a')}<span class="k ka">${esc(g[0])}</span><span class="k kb">${esc(g[1])}</span>${half('b')}</div>${o.hold?`<em class="hold" data-hold="${+o.hold}">${holdText(o.hold)}</em>`:''}${o.foot?`<em>${esc(o.foot)}</em>`:''}</${t}>`;
}
/* rows: {rank,name,sub,wl,d,pts,mv,form,id,dim} */
function table(rows,ptLabel,tap){
  const mv=n=>n>0?`<span class="up" title="Up ${n}">▲${n}</span>`:n<0?`<span class="dn" title="Down ${-n}">▼${-n}</span>`:'';
  return `<div class="tb"><div class="tr hd"><span></span><span>Name</span><span>Won–lost</span><span>+/−</span><span>${ptLabel}</span></div>${rows.map(r=>`<div class="tr ${r.rank===1&&r.lead?'t1':''} ${r.dim?'dim':''}"><span><span class="rk">${r.rank||'–'}</span> ${mv(r.mv)}</span><span>${tap?`<button class="nm" data-a="who" data-id="${esc(r.id)}">${esc(r.name)}</button>`:`<b>${esc(r.name)}</b>`}${r.form&&r.form.length||r.sub?`<br><span class="s m">${r.form&&r.form.length?`<span class="fm" role="img" aria-label="Last games: ${r.form.join(' ')}">${r.form.map(f=>`<i class="${f==='W'?'W':''}"></i>`).join('')}</span> `:''}${esc(r.sub||'')}</span>`:''}</span><span>${esc(r.wl)}</span><span>${esc(r.d)}</span><span class="pt">${esc(r.pts)}</span></div>`).join('')}</div>`;
}
const ptsOf=(L,r)=>L.rank==='race'?String(r.pts):L.rank==='pct'?Math.round(r.pct*100)+'%':String(+r.pts.toFixed(1));
function seasonRows(L,by){const mv=E.movers(L,by),teams=fixed(L)&&by!=='players';
  return E.standings(L,by).filter(r=>r.g||(!r.gone&&!r.sub)).map(r=>({id:r.id,rank:r.g?r.rank:0,lead:r.g>0,name:teams?uName(L,r.id):nm(r.id),wl:r.w+'–'+r.l+(r.t?'–'+r.t:''),d:sgn(r.d),pts:ptsOf(L,r),mv:mv[r.id]||0,form:r.form,
    sub:[r.sub?'sub, not ranked':'',r.gone?'left':'',r.low&&r.g?'few games so far':'',r.hit?'reached '+(+L.raceTo||50):''].filter(Boolean).join(', '),dim:!r.rank||r.gone||!r.g}))}
function nightTable(L,n){const T=E.tally(L,[n]);return E.tonightOrder(L,n).map((id,i)=>{const t=T[id];return{id,rank:i+1,lead:n.status==='done',name:uName(L,id),wl:t.w+'–'+t.l,d:sgn(t.pf-t.pa),pts:L.rank==='race'?String(t.pf):String(+(t.pts+(+L.pa||0)).toFixed(1))}})}
function moves(L,n){if(!n.courts||n.courts.length<2)return null;const was={},up=[],dn=[];n.courts.forEach((c,i)=>c.forEach(x=>{was[x]=i}));E.moved(L,n).forEach((c,i)=>c.forEach(x=>{if(was[x]>i)up.push([x,i+1]);if(was[x]<i)dn.push([x,i+1])}));return{up,dn}}
const nextOf=(L,n)=>L.nights.find(x=>x.status==='open'&&x.date>n.date);
const whenText=(L,n)=>E.fmt(n.date,{weekday:'long',month:'long'})+(L.time?', '+E.timeText(L.time):'');

/* ===================== live board, for phones and the TV ===================== */
function boardData(L){
  const n=E.currentNight(L),now=Date.now(),cc=c=>c&&c.on!==false?{run:c.run,end:c.end,left:c.run?0:c.left}:null,open=!!n&&n.status==='open',timed=open&&L.end==='timed'&&n.m.length,g=m=>({ct:m.ct,r:m.r,h:m.h&&(m.h[0]||m.h[1])?m.h:undefined,a:m.a.map(nm),b:m.b.map(nm),s:E.played(m)?score(m):'',w:E.played(m)?E.result(m).w:''}),nx=L.nights.find(x=>x.status==='open'&&!x.m.length&&x.date>=E.today());
  return clone({lid:L.id,nid:open?n.id:'',ci:!!L.ci&&open,link:/^https:\/\//.test(L.link||'')?L.link:'',ck:timed?cc(E.clock(L,n,now)):null,champ:n&&n.m.length&&(n.win||E.champ(L,n))?uName(L,n.win||E.champ(L,n)):'',name:L.name,when:E.cadenceText(L)+(L.time?', '+E.timeText(L.time):''),loc:L.location||'',pt:L.rank==='pct'?'Win %':'Points',at:L.at||0,
    rows:seasonRows(L).map(({id,...r})=>r),night:n?{no:E.nightNo(L,n),date:n.date,done:n.status==='done'}:null,
    now:n&&n.status==='open'?E.floor(L,n).map(f=>Object.assign(g(f.m),{wait:f.wait,ck:timed&&f.m.ck?cc(E.courtClock(L,n,f.m,now)):undefined})):[],games:n?n.m.map(g):[],next:nx?nx.date:'',dates:L.nights.filter(x=>x.status==='open').map(x=>x.date)});
}
function qrSvg(t){const q=E.qr(t);if(!q)return'';const N=q.length+8;return `<svg viewBox="0 0 ${N} ${N}" role="img" aria-label="QR code for the live scores" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${N}v${N}H0z"/><path fill="#000" d="${q.map((w,y)=>w.map((c,x)=>c?`M${x+4} ${y+4}h1v1h-1z`:'').join('')).join('')}"/></svg>`}
function boardHTML(d){
  const q=norm(ui.me),mine=q?(d.games||[]).filter(m=>!m.s&&m.a.concat(m.b).some(x=>norm(x).includes(q))):[],row=q?(d.rows||[]).find(r=>norm(r.name).includes(q)):null;
  const vs=m=>esc(duo(m.a))+' <span class="m">vs</span> '+esc(duo(m.b)),rec=(d.games||[]).filter(m=>m.s).slice(-8).reverse();
  return `${ui.tv?'':`<label for="me" style="max-width:420px;margin-bottom:18px">Find yourself<input id="me" value="${esc(ui.me||'')}" placeholder="Type your name" autocomplete="off"></label>
  ${d.ci&&mode==='board'?`<div class="note row"><span class="x">${ui.here===d.nid?'<b>Sent.</b> The organizer will put you in.':'<b>Here to play?</b> Type your name above, then check in.'}</span>${ui.here===d.nid?'':`<button class="go" data-a="here" data-id="${esc(d.id)}">I'm here</button>`}</div>`:''}
  ${q?`<div class="note">${row?`<b>${esc(row.name)}</b>: ${row.rank?'number '+esc(row.rank)+', ':''}${esc(row.wl)}, ${esc(row.pts)} ${d.pt==='Points'?'points':'wins'}.`:'Nobody by that name in the standings.'}${mine.length?` Next: round ${esc(mine[0].r)} on court ${esc(mine[0].ct)}, ${vs(mine[0])}.`:''}</div>`:''}`}
  ${d.champ?`<div class="champ">Champions<b>${esc(d.champ)}</b></div>`:''}${d.ck?`<div class="clkbar">${clk(d.ck,'big')}<span>${d.ck.run?'Round clock':'Clock paused'}</span></div>`:''}
  ${d.now&&d.now.length?`<div class="courts">${d.now.map(m=>courtHTML({tag:'div',title:'Court '+m.ct,sub:'Round '+m.r,a:m.a,b:m.b,clk:m.ck,sc:m.h,foot:m.wait?'Waiting for court '+m.wait:m.h?'Starts '+m.h.join('–'):''})).join('')}</div>`:d.next?`<div class="note"><b>Next night:</b> ${esc(E.fmt(d.next,{weekday:'long',month:'long'}))}${d.loc?', '+esc(d.loc):''}</div>`:''}
  <div class="two"><section><h2>Standings</h2>${table(d.rows||[],d.pt)}</section>
  <div>${rec.length?`<section><h2>Latest results</h2>${rec.map(m=>`<div class="li"><span class="x">${vs(m)}</span><b>${esc(m.s)}</b></div>`).join('')}</section>`:''}
  ${ui.tv&&d.link?`<section class="qr">${qrSvg(d.link)}<p><b>Follow on your phone</b><br>Scan for your next court and the standings.</p></section>`:''}
  ${!ui.tv&&d.dates&&d.dates.length?`<section><h2>Coming up</h2><p>${d.dates.slice(0,8).map(x=>esc(E.fmt(x))).join('<br>')}</p></section>`:''}</div></div>`;
}

/* ===================== views ===================== */
const calPic=ds=>`<span class="cal" aria-hidden="true">${Array.from({length:28},(_,i)=>`<i class="${ds.includes(i)?'d':''}"></i>`).join('')}</span>`;
/* One ring for each league, one dot for each night: solid when it's finished, circled when it's next. */
function dial(ls){
  const at=(a,r)=>[200+r*Math.sin(a),200-r*Math.cos(a)].map(x=>x.toFixed(1)),rings=ls.length?ls:[null,null,null],ticks=Array.from({length:60},(_,i)=>{const a=i*Math.PI/30,[x,y]=at(a,190),[u,v]=at(a,i%5?185:178);return `M${x} ${y}L${u} ${v}`}).join('');
  return `<svg viewBox="0 0 400 400" ${ls.length?`role="img" aria-label="${ls.length===1?'1 league':ls.length+' leagues'}, one dot for each night"`:'aria-hidden="true"'}><g fill="none" stroke="#546a7b"><circle cx="200" cy="200" r="190"/><path d="${ticks}"/><path stroke-opacity=".45" d="M200 10V390M10 200H390"/></g><path class="swp" d="M200 200V22A178 178 0 0 1 276 39z" fill="#f5a623" fill-opacity=".2"/>
  <g fill="#1d3346" stroke="#b9c7cf" stroke-width="2"><path d="M172 139h56v122h-56z"/><path fill="none" d="M172 181h56M172 219h56M200 139v42M200 219v42"/><path stroke="#f5a623" stroke-width="3" d="M166 200h68"/></g>
  ${rings.map((L,i)=>{const R=164-i*24,ns=L?L.nights.filter(x=>x.status!=='off'):[],nx=ns.findIndex(x=>x.status==='open');return `<circle cx="200" cy="200" r="${R}" fill="none" stroke="#546a7b" stroke-width="1.5"/>`+ns.map((n,k)=>{const[x,y]=at((k+.5)*2*Math.PI/ns.length,R);return n.status==='done'?`<circle cx="${x}" cy="${y}" r="7" fill="#f5a623"/>`:k===nx?`<circle cx="${x}" cy="${y}" r="9" fill="#111a22" stroke="#f5a623" stroke-width="3"/>`:`<circle cx="${x}" cy="${y}" r="5" fill="#8399a8"/>`}).join('')}).join('')}</svg>`}
function hero(){
  const up=S.leagues.map(L=>({L,n:L.nights.find(x=>x.status==='open')})).filter(x=>x.n).sort((a,b)=>a.n.date<b.n.date?-1:a.n.date>b.n.date?1:0),f=up[0],ls=up.map(x=>x.L).concat(S.leagues.filter(L=>!up.some(x=>x.L===L))).slice(0,4);
  const day=n=>n.date===E.today()?'Tonight':E.fmt(n.date);
  return `<div class="hero"><div class="dial">${dial(ls)}${ls.length?'<p class="s m">Each ring is a league and each dot is a night. Amber dots are finished.</p>':''}</div><div class="side">${f?`<button class="plate" data-a="open" data-id="${f.L.id}"><span>${f.n.date<E.today()?'Still open':'Next up'}</span><b>${esc(day(f.n))}</b><span>${esc(f.L.name)}${f.L.time?', '+E.timeText(f.L.time):''}</span><i></i></button>${up.length>1?`<div class="li">${up.slice(1,4).map(({L,n})=>`<button data-a="open" data-id="${L.id}"><span>${esc(L.name)}</span><span class="m">${esc(day(n))}</span></button>`).join('')}</div>`:''}`:S.leagues.length?'<div class="plate"><b>All finished</b><span>Start the next one below.</span><i></i></div>':'<button class="plate" data-a="demo"><b>Try it with a demo</b><span>Sample leagues with made-up players. Remove them any time.</span><i></i></button>'}</div></div>`}
function vHome(){const pts=points();
  const pick=[['weekly','Weekly league','Same night every week',[2,9,16,23]],['biweekly','Biweekly league','Every other week',[2,16]],['twice','Twice a week','Two nights, one table',[2,4,9,11,16,18,23,25]],['trio','3v3 league','Teams of three, two on court',[2,9,16,23]]];
  const cards=S.leagues.slice().sort((a,b)=>(b.at||0)-(a.at||0)).map(L=>{const n=E.currentNight(L),top=E.standings(L)[0],act=L.nights.filter(x=>x.status!=='off');
    return `<button class="lg" data-a="open" data-id="${L.id}"><b>${esc(L.name)}</b><span>${esc(E.cadenceText(L))}${L.time?', '+E.timeText(L.time):''}</span><span class="bar" role="img" aria-label="${act.filter(x=>x.status==='done').length} of ${act.length} nights finished">${act.map(x=>`<i class="${x.status==='done'?'d':''}"></i>`).join('')}</span><span>${n&&n.status==='open'?(n.date===E.today()?'Tonight: night ':n.date<E.today()?'Still open: night ':'Next: night ')+E.nightNo(L,n)+', '+E.fmt(n.date):'Season finished'}</span>${top&&top.g?`<span>Leading: ${esc(uName(L,top.id))}</span>`:''}</button>`}).join('');
  return `${S.leagues.some(l=>l.demo)?demoNote():''}${hero()}${cards?`<div class="lgs">${cards}</div><section><h2>Start a league</h2>`:'<section style="margin-top:0"><h2>Start a league</h2>'}<div class="start">${pick.map(([k,a,b,d])=>`<button data-a="new" data-k="${k}">${calPic(d)}<b>${a}</b><span>${b}</span></button>`).join('')}</div></section>
  <section><h2>Pick a game</h2><p class="m" style="margin-bottom:12px">Each one can be a single day or a weekly or biweekly league. You choose on the next screen.</p><div class="start games">${GAMES.map(([k,a,b])=>`<button data-a="new" data-k="${k}"><b>${a}</b><span>${b}</span></button>`).join('')}</div></section>
  <section><div class="row">${S.leagues.length&&!S.leagues.some(l=>l.demo)?'<button data-a="demo">Try it with a demo</button>':''}<label class="btn" style="color:inherit">Open a backup or old event file<input type="file" id="fOpen" accept=".json,.csv,.txt" hidden></label>${S.leagues.length?'<button data-a="backup">Download backup</button>':''}</div><p class="s m" style="margin-top:8px">Opens Court Control backups, Event Runner backups from versions 1, 2 and 3, DUPR match CSVs, and backups from this page.</p>${pts.length?`<details><summary>Go back to an earlier version</summary><p class="s m">Saved on this device just before a big change. Going back replaces everything with that copy.</p>${pts.map((p,i)=>`<div class="li"><span class="x"><b>${esc(p.label)}</b><br><span class="s m">${esc(new Date(p.t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}</span></span><button data-a="rp" data-id="${+p.t}" data-c="Replace everything?">Go back</button></div>`).reverse().join('')}</details>`:''}</section>`;
}
const demoNote=()=>`<div class="note row"><span class="x">These are demo leagues with made-up players and scores.</span><button data-a="undemo">Remove the demo</button></div>`;

let nw=null;/* new-league form */
/* Every game on offer: key, name, what it is, and what it sets on the new-event form. */
const GAMES=[['once','Pre-Mapped Doubles','New partners every round, all planned before the first serve.',{}],
  ['unlucky','Unlucky','Like Pre-Mapped, but some games start 3–0 or 6–0.',{hc:true}],
  ['race','Race To','Every point counts. First to 50, 75 or 100.',{race:true},'Race To Points'],
  ['trio1','3v3 Team Draft','Teams of three. Two play, one rests, then a bracket.',{partners:'fixed',size:3,rounds:5},'3v3 Tournament'],
  ['ko1','Fallout, single','Lose once and you are out.',{partners:'fixed',style:'single'},'Single Fallout'],
  ['ko','Fallout, double','Lose twice and you are out.',{partners:'fixed',style:'double'},'Double Fallout'],
  ['rival','Rivalry Night','Fixed teams. Winners meet winners each round.',{partners:'fixed',style:'rival'}],
  ['teams','Pre-Mapped Teams','Keep your partner and change opponents.',{partners:'fixed'}],
  ['timed','Timed Social','New partners each round, on a clock.',{end:'timed'}],
  ['ladder','Ladder courts','Winners move up a court, last place moves down.',{style:'ladder'},'Ladder']];
function newForm(k){const game=GAMES.find(g=>g[0]===k);const t=k.startsWith('trio');if(game)k='once';else if(t)k='weekly';nw={end:'score',rmin:10,hc:false,race:false,raceTo:50,zone:'off',name:'',size:t?3:2,cadence:k,gap:2,start:E.today(),time:k==='once'?'09:00':'18:30',count:k==='biweekly'?6:8,location:(S.leagues[S.leagues.length-1]||{}).location||'',link:(S.leagues.filter(l=>l.link).pop()||{}).link||'',courts:4,partners:t?'fixed':'rotate',style:'mix',rounds:t?5:7,people:'',skip:[]};if(game)Object.assign(nw,game[3],{game:game[4]||game[1].replace(',','')});ui.view='new';render()}
function vNew(){
  const o=nw,all=o.cadence==='once'?[]:E.makeDates(o.start,o.cadence,o.count,o.gap,o.skip),show=[...new Set(all.concat(o.skip))].sort(),d=E.dow(o.start),tl=o.partners==='fixed'?teamLines(o.people):null,n=tl&&tl.length?tl.length:E.parsePeople(o.people).filter(p=>!p.out).length;
  return `<div class="two"><div class="form">
  ${fs('How often',seg('nw.cadence',Object.entries(E.CADENCE),o.cadence),'full')}
  <label class="full">Name<input id="nw-name" data-nw="name" value="${esc(o.name)}" placeholder="${newName(o)}"></label>
  <label>${o.cadence==='once'?'Date':'First night'}<input type="date" id="nw-start" data-nw="start" value="${o.start}"></label>
  ${o.cadence==='twice'?`<label>Second night<select id="nw-gap" data-nw="gap">${[1,2,3,4,5,6].map(g=>`<option value="${g}" ${g===+o.gap?'selected':''}>${E.DAYS[(d+g)%7]}</option>`).join('')}</select></label>`:''}
  ${o.cadence==='once'?'':`<label>Nights<input type="number" id="nw-count" data-nw="count" min="1" max="60" value="${o.count}"></label>`}
  <label>Start time<input type="time" id="nw-time" data-nw="time" value="${o.time}"></label><label>Courts<input type="number" id="nw-courts" data-nw="courts" min="1" max="40" value="${o.courts}"></label><label class="full">Location<input id="nw-location" data-nw="location" value="${esc(o.location)}" placeholder="City, ST"></label>
  ${fs('Partners',seg('nw.teams',[['rotate','Rotate each game'],['2','Teams of two'],['3','Teams of three']],o.partners==='fixed'?E.side(o):'rotate')+(tri(o)?'<p class="s m" style="margin-top:7px">Two play at a time and the third rotates in every game. Every game is doubles, so it can go to DUPR.</p>':''),'full')}
  ${fs('Format',seg('nw.style',styles(o),o.style)+`<p class="s m" style="margin-top:7px">${styleText(o)}</p>`,'full')}
  ${fs('A round ends',seg('nw.end',ENDS,o.end)+(o.end==='score'?'':`<p class="s m" style="margin-top:7px">${endText[o.end]}</p>`),'full')}${o.end==='timed'?`<label>Minutes a round<input type="number" id="nw-rmin" data-nw="rmin" min="1" max="60" value="${o.rmin}"></label>`:''}
  ${fs('Extras',`<div style="display:grid;gap:4px"><label class="ck"><input type="checkbox" id="nw-hc" data-nw="hc" ${o.hc?'checked':''}> Unlucky: some games begin 3–0 or 6–0</label><label class="ck"><input type="checkbox" id="nw-race" data-nw="race" ${o.race?'checked':''}> Race To: rank people by points scored</label>${o.partners==='fixed'?'':`<label class="ck"><input type="checkbox" id="nw-zone" data-nw="zone" ${o.zone!=='off'?'checked':''}> Give new players their own court</label>`}</div>`,'full')}${o.race?`<label>Race to<select id="nw-raceTo" data-nw="raceTo">${[50,75,100].map(x=>`<option ${x===+o.raceTo?'selected':''}>${x}</option>`).join('')}</select></label>`:''}
  <label class="full">${o.partners==='fixed'?'Teams or players':'Players'}${n?' ('+(tl&&tl.length?pl(n,'team'):n)+' found)':''}<textarea id="nw-people" data-nw="people" placeholder="${o.partners==='fixed'?'Teams, one per line. A team name is optional.&#10;'+(tri(o)?'Dinkers: Anna Lee / Sam Ortiz / Kim Vu':'Dinkers: Anna Lee / Sam Ortiz')+'&#10;&#10;Or players, one per line:':'One per line. Rating and DUPR ID are optional.'}&#10;Anna Lee, 3.5, AB12CD&#10;&#10;Or paste a PickleballBrackets registration list.">${esc(o.people)}</textarea></label>
  <div class="full row"><button class="pri" data-a="create">${o.cadence==='once'?'Create event':'Create league'}</button><button class="lite" data-a="home">Cancel</button></div></div>
  ${o.cadence==='once'?'<div></div>':`<div class="box"><h3>${all.length} nights, ending ${E.fmt(all[all.length-1],{weekday:undefined,year:'numeric'})}</h3><p class="s m" style="margin:6px 0 12px">Tap a date you can't play, such as a holiday. The season gets one more night at the end.</p><div class="dates">${show.map(x=>`<button data-a="skip" data-d="${x}" class="${o.skip.includes(x)?'no':''}" aria-pressed="${o.skip.includes(x)}">${E.fmt(x)}</button>`).join('')}</div></div>`}</div>`;
}
const newName=o=>o.game?(o.cadence==='once'?o.game:E.DAYS[E.dow(o.start)]+' '+o.game.replace(' Tournament','')+' League'):o.cadence==='once'&&tri(o)?'3v3 Tournament':E.DAYS[E.dow(o.start)]+' '+(tri(o)?'3v3 ':'')+(o.style==='ladder'?'Ladder':tri(o)?'':'Night')+(tri(o)&&o.style!=='ladder'?'':' ')+'League';
const styles=o=>[['mix','Mixer'],['ladder','Ladder courts']].concat(fixed(o)?[['rival','Rivalry'],['single','Fallout, single'],['double','Fallout, double']]:[]);
const ENDS=[['score','At the score'],['timed','On a clock'],['first','First court done']],endText={timed:'All courts start and stop together. Enter the score as it stands when time runs out. Ties count as half a win.',first:'When one court finishes, everyone stops and enters the score as it stands. Ties count as half a win.'};
const styleText=o=>o.style==='rival'?'Each round is drawn from the results so far: teams with similar records meet, without rematches where possible.':o.style==='single'?'Lose once and you are out. Each round is drawn when the last one finishes.':o.style==='double'?'Lose twice and you are out. An unbeaten finalist has to be beaten twice.':o.style==='ladder'?(o.partners==='fixed'?'Teams play a round robin in small pools. Top teams move up a pool for the next night, bottom teams move down.':'Four or five to a court, everyone partners everyone. Winners move up a court for the next night, last place moves down.'):(o.partners==='fixed'?'Each team meets the opponents it has played least, all season long.':'New partners and opponents every round, with as few repeats as possible across the whole season.');

function strip(L){const c=night(L),t=E.today();return L.nights.length<2?'':`<div class="strip" id="strip">${L.nights.map(n=>`<button data-a="night" data-id="${n.id}" class="${n===c?'on':''} ${n.status==='off'?'off':''} ${n.date===t?'tn':''}" ${n===c?'aria-current="true"':''}><b>${E.fmt(n.date,{weekday:undefined})}</b><small>${n.status==='off'?'Off':n.date===t?'Tonight':n.status==='done'?'Final':'Night '+E.nightNo(L,n)}</small></button>`).join('')}</div>`}
function vNight(L){
  const n=night(L);if(!n)return'<p>No nights yet. Add one on the Schedule tab.</p>';
  if(n.status==='off')return`<h2>${E.fmt(n.date,{weekday:'long',month:'long'})} is off</h2><p style="margin:10px 0 16px">Nothing is played this night and it doesn't count in the standings.</p><button data-a="nstat" data-v="open">Bring it back</button>`;
  const title=`<h2>${L.cadence==='once'?esc(E.fmt(n.date,{weekday:'long',month:'long'})):'Night '+E.nightNo(L,n)+', '+E.fmt(n.date,{weekday:'long',month:'long'})}</h2>`;
  if(!n.m.length)return title+checkIn(L,n);
  const fl=E.floor(L,n),left=n.m.filter(m=>!E.played(m)).length,rs=E.roundsOf(n),tab=nightTable(L,n),win=n.win||E.champ(L,n),cr=E.curRound(n),stopped=L.end==='first'&&n.status==='open'&&n.m.find(m=>m.r===cr&&E.played(m)&&!m.ff);
  return `<div class="row noprint" style="margin-bottom:16px"><div class="x" style="flex-basis:260px">${title}<p class="m">${left?pl(n.m.length-left,'game')+' in, '+left+' to go':'All '+n.m.length+' games are in'}</p></div>${n.status==='done'?'<button data-a="nstat" data-v="open">Reopen</button>':`<button data-a="people">Add or remove players</button><button class="${left?'':'go'}" data-a="finish" ${left&&n.m.some(E.played)?`data-c="Finish with ${left} unplayed?"`:''} ${n.m.some(E.played)?'':'disabled'}>Finish night</button>`}</div>
  ${reqNote(L,n)}${n.status==='open'?clockBar(L,n):''}${strayNote(L,n)}${win?`<div class="champ">Champions<b>${esc(uName(L,win))}</b></div>`:''}${E.canDraw(L,n)?`<div class="note row"><span class="x"><b>Round ${Math.max(...rs)} is done.</b></span><button class="go" data-a="draw">Draw round ${Math.max(...rs)+1}</button></div>`:''}${stopped?`<div class="note" role="status"><b>Court ${stopped.ct} finished, so all courts stop.</b> Enter the other scores as they stand.</div>`:''}${n.status==='done'?recapHTML(L,n):E.canDraw(L,n)?'':fl.length?`<div class="courts noprint">${fl.map(f=>'<div>'+courtHTML({live:!f.wait,hold:f.m.hold,attr:`data-a="score" data-id="${f.m.id}"`,title:'Court '+f.ct,sub:'Round '+f.m.r+(f.m.grp?', '+(fixed(L)?'pool ':'ladder court ')+f.m.grp:'')+(f.m.z==='n'?', new players':''),clk:L.end==='timed'&&f.m.ck?E.courtClock(L,n,f.m,Date.now()):null,sc:f.m.h&&(f.m.h[0]||f.m.h[1])?f.m.h:null,a:f.m.a.map(nm),b:f.m.b.map(nm),foot:f.wait?'Waiting for court '+f.wait:(f.m.h&&(f.m.h[0]||f.m.h[1])?'Starts '+f.m.h.join('–')+'. ':'')+'Enter score'})+`<button class="sb" data-a="inj" data-id="${f.m.id}">Injury or sub</button></div>`).join('')}</div>`:`<div class="note"><b>Every game has a score.</b> Finish the night to lock in standings${n.courts&&n.courts.length>1?' and court moves':''}, or add more games below.</div>`}
  <div class="two"><section><h2>Games</h2>${n.status==='open'?`<p class="s m noprint" style="margin-bottom:12px">Tap two ${fixed(L)?'teams':'names'} in the same round to swap them.${tri(L)?' Tap who sits to change it.':''}</p>`:''}<div class="rds">${rs.map(r=>roundHTML(L,n,r)).join('')}</div></section>
  <div><section><h2>${n.date===E.today()?'Tonight':'This night'}</h2>${tab.length?table(tab,'Points',true):'<p class="m">Results show here after the first score.</p>'}</section>${n.status==='open'?`<section class="noprint"><h2>Change the night</h2>${changeHTML(L,n)}</section>`:''}</div></div>`;
}
/* Players who tapped I'm here on their phone. The organizer decides. */
const reqsFor=(L,n)=>reqs.filter(x=>x.lid===L.id&&x.nid===n.id);
function reqNote(L,n){const a=n.status==='open'?reqsFor(L,n):[];return a.length?`<div class="note noprint"><b>Checking in</b>${a.map(x=>{const p=E.findPerson(S.players.filter(y=>E.member(L,y.id)),x.name);return `<div class="li"><span class="x">${esc(String(x.name).slice(0,60))}${p?p.name!==x.name?' <span class="m">('+esc(p.name)+')</span>':'':' <span class="m">(new, joins as a sub)</span>'}</span><button class="go" data-a="reqok" data-id="${esc(x.id)}">Put in</button><button class="lite" data-a="reqno" data-id="${esc(x.id)}">Ignore</button></div>`}).join('')}</div>`:''}
function clockBar(L,n){
  if(L.end!=='timed')return'';const c=E.clock(L,n,Date.now());if(!c.r)return'';const zero=c.on&&(c.run?c.end<=Date.now():!c.left);
  return `<div class="clkbar noprint">${clk(c,'big')}<span class="x">${zero?'<b>Time.</b> Finish the rally, then enter every score.':'Round '+c.r+(c.run?'':c.on?', paused':', ready')}</span><div class="row">${zero?'':`<button class="${c.run?'':'go'}" data-a="clk" data-v="${c.run?'pause':'start'}">${c.run?'Pause all':c.on?'Resume':'Start the clock'}</button>`}${c.on?'<button data-a="clk" data-v="add">Add a minute</button><button data-a="clk" data-v="reset">Reset</button>':'<button data-a="snd">Test the sound</button>'}</div></div>`;
}
function strayNote(L,n){
  if(n.status!=='open')return'';const x=E.strays(L,n);if(!x.length)return'';
  const who=[...new Set(x.flatMap(m=>m.a.concat(m.b)).filter(p=>!E.isIn(L,n,p)))];
  const live=E.liveRound(L,n),fix=x.some(m=>m.r>live||(!fixed(L)&&E.canSub(L,n,m).some(c=>c.here))),m=x[0];
  if(!fix)return `<div class="note row noprint"><span class="x"><b>${esc(nm(m.a.concat(m.b).find(p=>!E.isIn(L,n,p))))}</b> is out, and nobody checked in is free to take that spot on court ${m.ct}.</span><button class="go" data-a="inj" data-id="${m.id}" data-p="${m.a.concat(m.b).find(p=>!E.isIn(L,n,p))}">Find a sub</button></div>`;
  return `<div class="note row noprint"><span class="x"><b>${who.map(p=>esc(nm(p))).join(', ')}</b> ${who.length>1?'are':'is'} out but still in ${pl(x.length,'game')}.</span><button class="go" data-a="refresh">Update the games</button></div>`;
}
const hs=m=>!!m.h&&!!(m.h[0]||m.h[1]);
function roundHTML(L,n,r){
  const ms=n.m.filter(m=>m.r===r).sort((a,b)=>a.ct-b.ct),sit=E.sitting(L,n,r),f=fixed(L),pk=k=>ui.pick===k?'pk':'';
  const side=(m,s,w)=>{const done=E.played(m)||n.status!=='open',T=tri(L)&&E.teamOf(L,m['t'+s]),st=T&&!done?E.sitter(L,n,m,s):null;return `<div class="tm ${w===s?'win':''}">${T&&T.name?`<span class="s m">${esc(T.name)}</span>`:''}${f?(done?`<span class="nm">${esc(duo(m[s].map(nm)))}</span>`:`<button class="nm ${pk(m.id+'|'+s)}" data-a="pick" data-k="${m.id}|${s}">${esc(duo(m[s].map(nm)))}</button>`):m[s].map((x,i)=>done?`<span class="nm">${esc(nm(x))}</span>`:`<button class="nm ${pk(m.id+'|'+s+'|'+i)}" data-a="pick" data-k="${m.id}|${s}|${i}">${esc(nm(x))}</button>`).join('<span class="m">&amp;</span>')}${st?`<button class="nm s m" data-a="sit" data-id="${m.id}" data-v="${s}" aria-label="${esc(nm(st))} sits this game. Change who sits">${esc(short(nm(st)))} sits</button>`:''}</div>`};
  return `<div><h3>Round ${r}</h3>${ms.map(m=>{const w=E.played(m)?E.result(m).w:'';return `<div class="gm">${side(m,'a',w)}<button class="sc" data-a="score" data-id="${m.id}" aria-label="Score, court ${m.ct}, round ${r}">${E.played(m)?esc(score(m)):'Court '+m.ct}</button>${side(m,'b',w)}${m.sb||m.nd||hs(m)?`<span class="s m" style="grid-column:1/-1">${(hs(m)?['Starts '+m.h.join('–')]:[]).concat((m.sb||[]).map(([p,q])=>esc(nm(q))+' in for '+esc(nm(p))).concat(m.nd?['not sent to DUPR']:[])).join(', ')}</span>`:''}</div>`}).join('')}${sit.length?`<p class="s m" style="margin-top:4px">Sitting: ${sit.map(u=>n.status==='open'?`<button class="nm ${pk('sit|'+u)}" data-a="pick" data-k="sit|${u}">${esc(uName(L,u))}</button>`:esc(uName(L,u))).join(', ')}</p>`:''}</div>`;
}
function fit(L,n){
  const u=E.units(L,n).length,sz=fixed(L)?2:2*E.side(L);if(u<sz)return fixed(L)?'Check in at least 2 full teams.':'Check in at least '+sz+' players.';
  if(E.knock({dy:L.style}))return pl(u,'team')+', '+(L.style==='single'?pl(u-1,'game'):(2*u-2)+' or '+(2*u-1)+' games')+' in all. Round 1 is drawn now, and each later round when the last one finishes.';
  const z=E.zones(L,n,+L.courts||1),zt=E.zoneOn(L)?z?' New players ('+z.nu.length+') get '+pl(z.c,'court')+(L.zone==='mix'?' from round '+(+L.zoneMix+1):'')+'. Sitting is shared inside each group.':' New players share all courts tonight. Splitting needs 2 courts and at least 4 people in each group.':'';if(z)return pl(u,'player')+' on '+pl(Math.min(+L.courts,z.c+Math.floor(z.old.length/4)),'court')+'.'+zt;
  const c=Math.min(+L.courts,Math.floor(u/sz)),sit=u-c*sz,what=fixed(L)?'team':'player';
  if(L.style==='ladder'){const g=E.groupSizes(u,fixed(L),L);return pl(g.length,fixed(L)?'pool':'ladder court')+' of '+[...new Set(g)].join(' and ')+' '+what+'s.'+(g.length>+L.courts&&!fixed(L)?' That is more than your '+pl(+L.courts,'court')+', so some courts take turns.':'')}
  return pl(c,'court')+' in use, '+(sit?pl(sit,what)+' sitting each round':tri(L)?'every team plays':'nobody sits')+', about '+Math.round(c*sz*L.rounds/u*10)/10+' games each.'+(sit>c*sz?' More sit than play, so some will sit twice in a row. Add a court if you can.':tri(L)?' In each team, players take turns sitting one game.'+(sit?' After a whole team sits, one of its players sits again. An even number of teams with a court for each pair of teams avoids that.':' Nobody sits twice in a row.'):sit?' Nobody sits twice in a row.':'')+zt+(L.style==='rival'?' Each round is drawn from the results of the last.':'');
}
function peopleHTML(L,n){
  const by=(a,b)=>nm(a.p).localeCompare(nm(b.p)),act=L.members.filter(m=>!m.gone),btn=m=>{const i=E.isIn(L,n,m.p);return `<button class="${i?'in':''}" aria-pressed="${i}" data-a="rsvp" data-id="${m.p}"><span>${esc(nm(m.p))}</span><span class="s">${i?'In':'Out'}</span></button>`};
  const reg=act.filter(m=>!m.sub).sort(by),sub=act.filter(m=>m.sub).sort(by);
  const need=fixed(L)?L.teams.filter(t=>!t.gone).map(t=>[t,E.mates(t).filter(p=>!E.isIn(L,n,p))]).filter(x=>x[1].length):[];
  const used=new Set(L.teams.filter(t=>!t.gone).flatMap(E.mates));
  return `<div class="ppl">${reg.map(btn).join('')}</div>${sub.length?`<h3 style="margin:18px 0 8px">Subs</h3><div class="ppl">${sub.map(btn).join('')}</div>`:''}
  ${need.length?`<h3 style="margin:18px 0 4px">Teams missing someone</h3>${need.map(([t,o])=>o.map(p=>{const v=((n.subs||{})[t.id]||{})[p]||'';return `<div class="li"><span class="x"><b>${esc(uName(L,t.id))}</b><br><span class="s m">${v?'Substitute in for '+esc(nm(p)):esc(nm(p))+' is out. '+(E.lineup(L,n,t)?'The other two play every game unless someone fills in.':'The team sits out unless someone fills in.')}</span></span><select data-sub="${t.id}|${p}" id="sub-${t.id}-${p}" aria-label="Substitute for ${esc(nm(p))}"><option value="">No substitute</option>${act.filter(m=>!used.has(m.p)||m.p===v).map(m=>`<option value="${m.p}" ${m.p===v?'selected':''}>${esc(nm(m.p))}</option>`).join('')}</select></div>`}).join('')).join('')}`:''}
  <form class="row" data-f="walkin" style="margin-top:14px"><input id="walk" class="x" placeholder="Add a ${fixed(L)?'substitute':'walk-in'} by name" aria-label="Add someone by name" autocomplete="off"><button>Add as sub</button></form>`;
}
function checkIn(L,n){
  if(!L.members.some(m=>!m.gone))return `<div class="box" style="margin-top:14px"><h3>Add your players first</h3><p style="margin:8px 0 14px">Paste a list, or type names one at a time.</p><button class="pri" data-a="tab" data-t="players">Go to players</button></div>`;
  if(fixed(L)&&!L.teams.some(t=>!t.gone))return `<div class="box" style="margin-top:14px"><h3>Make your teams first</h3><p style="margin:8px 0 14px">${tri(L)?'Group':'Pair'} players by hand, by rating, or paste teams.</p><button class="pri" data-a="tab" data-t="players">Go to teams</button></div>`;
  const u=E.units(L,n).length;
  return `<div style="margin-top:16px">${reqNote(L,n)}</div><div class="two"><div><h3 style="margin-bottom:10px">Who's in? ${u} ${fixed(L)?'teams':'players'} ready</h3>${peopleHTML(L,n)}</div>
  <div class="box"><h3 style="margin-bottom:12px">Set up the night</h3><div class="form">${fs('Format',seg('L.style',styles(L),L.style),'full')}<label>Courts<input type="number" id="ci-c" data-l="courts" min="1" max="40" value="${L.courts}"></label>${E.knock({dy:L.style})?'':`<label>Rounds<input type="number" id="ci-r" data-l="rounds" min="1" max="30" value="${L.rounds}"></label>`}${L.end==='timed'?`<label>Minutes a round<input type="number" id="ci-m" data-l="rmin" min="1" max="60" value="${L.rmin}"></label>`:''}</div>
  <p style="margin:14px 0">${fit(L,n)}</p><button class="go" style="width:100%;min-height:54px;font-size:18px" data-a="build">Build the night</button>
  ${tri(L)?'':`<details style="margin-top:10px"><summary>Add results you already have</summary>${importHTML()}</details>`}</div></div>`;
}
const importHTML=()=>`<div class="row"><label class="btn" style="color:inherit;font-size:16px;font-weight:600">DUPR match CSV<input type="file" id="fRes" accept=".csv,text/csv" hidden></label>${inClaude?'<label class="btn" style="color:inherit;font-size:16px;font-weight:600">Read a screenshot<input type="file" id="fShot" accept="image/*" multiple hidden></label>':''}</div><p class="s m" style="margin-top:6px">Games go into this night. New names join as players.</p>`;
function changeHTML(L,n){
  const last=Math.max(...E.roundsOf(n)),free=E.roundsOf(n).find(r=>n.m.filter(m=>m.r>=r).every(m=>!E.played(m)));
  return `<details><summary>Rebuild from a round you pick</summary><p class="s m" style="margin-bottom:10px">Scored games never change.</p><div class="row"><label>Rebuild from<select id="rbFrom">${(free?E.roundsOf(n).filter(r=>r>=free):[]).map(r=>`<option value="${r}" ${r===E.liveRound(L,n)+1?'selected':''}>Round ${r}</option>`).join('')||`<option value="${last+1}">Round ${last+1}</option>`}</select></label><button data-a="rebuild" style="align-self:end">Rebuild</button></div></details>
  <details><summary>Add more games</summary><div class="form">${n.dy?'':'<label>Rounds<input type="number" id="addN" min="1" max="15" value="1"></label>'}${n.dy?'':'<button data-a="more" data-v="mix">Mixer rounds</button><button data-a="more" data-v="pool">Re-pool by results</button>'}<button data-a="addgame" class="full">Pick one game by hand</button></div>${n.dy?'':`<p class="s m" style="margin-top:8px">Re-pool groups the top together, the middle together, and so on, using tonight's results.</p>`}</details>
  <details><summary>Is it fair?</summary>${auditHTML(L,n)}</details>
  ${tri(L)?'':`<details><summary>Add results you already have</summary>${importHTML()}</details>`}
  <div class="row" style="margin-top:8px">${inClaude?'':'<button data-a="print">Print the sheet</button>'}<button data-a="clear" class="bad" data-c="${n.m.some(E.played)?'Erase all scores?':'Clear the games?'}">Start this night over</button></div>`;
}
function auditHTML(L,n){
  const a=E.audit(L,n),h=n.m.some(hs),tw=a.rows.filter(x=>x.twice),g=a.rows.map(x=>x.g);if(!g.length)return'<p>Nobody is checked in.</p>';
  return `<p class="s">${E.knock(n)?'':Math.min(...g)===Math.max(...g)?'Everyone plays '+pl(g[0],'game')+'. ':'People play '+Math.min(...g)+' to '+Math.max(...g)+' games. '}${tw.length?'Sitting twice in a row: '+tw.map(x=>esc(uName(L,x.id))).join(', ')+'.':'Nobody sits twice in a row.'}${fixed(L)?'':' '+(a.repeats?pl(a.repeats,'repeat partnership')+'.':'No repeat partners.')}</p>
  <div class="scroll"><table class="aud"><thead><tr><th>Name</th><th>Plays</th><th>Sits</th>${h?'<th>Ahead</th><th>Behind</th>':''}</tr></thead><tbody>${a.rows.map(x=>`<tr><td>${esc(uName(L,x.id))}</td><td>${x.g}</td><td>${x.sat}</td>${h?`<td>${x.up}</td><td>${x.dn}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
}
function recapText(L,n){
  const T=nightTable(L,n),mv=moves(L,n),nx=nextOf(L,n),st=seasonRows(L).filter(r=>r.rank).slice(0,5),nmz=a=>a.map(([x])=>uName(L,x)).join(', ');
  return [`${L.name}${L.cadence==='once'?'':', night '+E.nightNo(L,n)} (${E.fmt(n.date)})`,...(n.win?['','Champions: '+uName(L,n.win)]:[]),'',...T.slice(0,L.cadence==='once'?99:5).map(r=>`${r.rank}. ${r.name}  ${r.wl}, ${r.d}`),
    ...(mv&&L.cadence!=='once'?['','Moving up: '+(nmz(mv.up)||'nobody'),'Moving down: '+(nmz(mv.dn)||'nobody')]:[]),...(L.cadence==='once'?[]:['','Season so far',...st.map(r=>`${r.rank}. ${r.name}  ${r.pts}${L.rank==='pct'?'':' pts'} (${r.wl})`)]),...(nx?['',`Next night: ${whenText(L,nx)}${L.location?', '+L.location:''}`]:[])].join('\n');
}
function recapHTML(L,n){return `<div class="two noprint"><div class="box"><h3 style="margin-bottom:10px">Send this to your group</h3><pre>${esc(recapText(L,n))}</pre></div><div class="form"><button class="pri full" data-a="recap">Copy the recap</button><button class="full" data-a="dupr1" data-id="${n.id}">Save the DUPR file</button>${nextOf(L,n)?`<button class="full" data-a="night" data-id="${nextOf(L,n).id}">Go to ${E.fmt(nextOf(L,n).date)}</button>`:n.win?'':'<button class="full" data-a="tab" data-t="finals">Set up finals</button>'}${L.cadence==='once'?'<button class="full" data-a="season">Run this event again</button>':''}</div></div>`}

function vTable(L){
  const f=fixed(L),by=f&&ui.by==='players'?'players':undefined,rows=seasonRows(L,by),k=L.nights.filter(E.held).length,o=L.style==='ladder'&&L.cadence!=='once'&&k?E.ladderOrder(L,null,E.ratingMap(L,S.players)):null;
  if(!rows.length)return'<p>Add players and the standings start here.</p>';
  return `<div class="two"><div><div class="row" style="margin-bottom:12px"><h2 class="x">After ${pl(k,'night')}</h2>${f?seg('ui.by',[['units','Teams'],['players','Players']],ui.by):''}<button data-a="copytable">Copy</button></div>${table(rows,L.rank==='pct'?'Win %':'Points',true)}
  <p class="s m" style="margin-top:12px">${L.rank==='race'?`Points scored in each person's first ${pl((E.standings(L,by)[0]||{}).k||0,'game')}, which is as many as everyone has finished. First to ${+L.raceTo||50}. Head starts don't count.`:L.rank==='pct'?'Ranked by win rate, then point difference per game. People with few games rank below the rest.':`A win is worth ${L.pw}, a loss ${L.pl}${+L.pa?', showing up '+L.pa:''}. ${+L.drop?`Everyone's worst or missed ${pl(+L.drop,'night')} don't count. `:''}Ties go to win rate, then point difference per game.`} Arrows compare with the night before.</p></div>
  <div>${o?`<section style="margin-top:0"><h2>Ladder for next night</h2>${E.groupSizes(o.length,f,L).reduce((a,s)=>{a.push(o.slice(a.p,a.p+=s));return a},Object.assign([],{p:0})).map((g,i)=>`<div class="li"><b style="flex:0 0 76px">${f?'Pool':'Court'} ${i+1}</b><span class="x">${g.map(x=>esc(uName(L,x))).join(', ')}</span></div>`).join('')}<p class="s m">If everyone shows up. People who miss a night keep their place.</p></section>`:''}${heat(L)}</div></div>`;
}
function heat(L){
  const f=fixed(L),ids=(f?L.teams.filter(t=>!t.gone).map(t=>t.id):L.members.filter(m=>!m.gone&&!m.sub).map(m=>m.p)).slice(0,32),{pc,oc}=E.meetings(L);if(ids.length<4||!Object.keys(oc).length)return'';
  const C=f||ui.heat==='opp'?oc:pc,mx=Math.max(1,...Object.values(C));
  return `<section><h2>${f?'Who has met whom':ui.heat==='opp'?'Who has faced whom':'Who has partnered whom'}</h2>${f?'':seg('ui.heat',[['part','Partners'],['opp','Opponents']],ui.heat||'part')}<div class="scroll" style="margin-top:10px"><table class="heat"><thead><tr><th></th>${ids.map((_,i)=>`<th>${i+1}</th>`).join('')}</tr></thead><tbody>${ids.map((a,i)=>`<tr><th>${i+1} ${esc(f?uName(L,a):short(nm(a)))}</th>${ids.map(b=>{const c=C[E.K(a,b)]||0;return a===b?'<td></td>':`<td style="background:${c?`color-mix(in srgb,var(--heat) ${35+65*c/mx}%,var(--soft));color:#fff`:'var(--soft)'}">${c||''}</td>`}).join('')}</tr>`).join('')}</tbody></table></div></section>`;
}
function vPlayers(L){
  const act=L.members.filter(m=>!m.gone).sort((a,b)=>(a.sub?1:0)-(b.sub?1:0)||nm(a.p).localeCompare(nm(b.p))),gone=L.members.filter(m=>m.gone),f=fixed(L),teams=L.teams.filter(t=>!t.gone),used=new Set(teams.flatMap(E.mates)),free=act.filter(m=>!m.sub&&!used.has(m.p)),R=E.ratingMap(L,S.players),opt=free.map(m=>`<option value="${m.p}">${esc(nm(m.p))}</option>`).join('');
  const known=S.players.filter(p=>!E.member(L,p.id)&&!!p.demo===!!L.demo);
  return `${f?`<h2>${pl(teams.length,'team')}</h2><div style="margin:10px 0 18px">${teams.map(t=>`<div class="li"><span class="x"><b>${esc(uName(L,t.id))}</b> <span class="m">${R[t.id]?R[t.id].toFixed(2):''}</span>${t.name?`<br><span class="s m">${esc(duo(E.mates(t).map(nm)))}</span>`:''}</span><button data-a="who" data-id="${t.id}">Details</button><button class="lite bad" data-a="tdel" data-id="${t.id}" data-c="Split them up?">Split up</button></div>`).join('')||'<p class="m">No teams yet.</p>'}</div>
  ${free.length?`<div class="box" style="margin-bottom:30px"><h3>${pl(free.length,'player')} without a ${tri(L)?'team':'partner'}</h3><p class="m" style="margin:4px 0 12px">${free.map(m=>esc(nm(m.p))).join(', ')}</p><div class="form">${['pA','pB','pC'].slice(0,E.side(L)).map((k,i)=>`<label>${tri(L)?'Player':'Partner'} ${i+1}<select id="${k}"><option value="">Choose</option>${opt}</select></label>`).join('')}<label>Team name (optional)<input id="pN" maxlength="40" autocomplete="off"></label><button data-a="pair" style="align-self:end">Make team</button></div><div class="row" style="margin-top:14px"><button data-a="autopair" data-v="bal">${tri(L)?'Make even teams':'Pair strongest with weakest'}</button><button data-a="autopair" data-v="sim">${tri(L)?'Group similar ratings':'Pair similar ratings'}</button><button data-a="autopair" data-v="list">${tri(L)?'Group':'Pair'} in list order</button></div></div>`:''}`:''}
  <div class="two"><div><h2>${pl(act.filter(m=>!m.sub).length,'regular')}, ${pl(act.filter(m=>m.sub).length,'sub')}</h2><div style="margin-top:10px">${act.map(m=>{const p=P(m.p)||{};return `<div class="li"><span class="x"><button class="nm" style="font-weight:600;font-size:17px" data-a="who" data-id="${m.p}">${esc(nm(m.p))}</button><br><span class="s m">${p.rating?(+p.rating).toFixed(2)+', ':''}${p.dupr?'DUPR '+esc(p.dupr):'<span class="bad">no DUPR ID</span>'}</span></span>${E.zoneOn(L)?`<button data-a="mnew" data-id="${m.p}" aria-pressed="${!!m.nu}">${m.nu?'New player':'Experienced'}</button>`:''}<button data-a="mrole" data-id="${m.p}">${m.sub?'Sub':'Regular'}</button><button data-a="edit" data-id="${m.p}">Edit</button></div>`}).join('')||'<p class="m">Nobody yet. Paste a list to begin.</p>'}</div>
  ${gone.length?`<details><summary>${pl(gone.length,'player')} left the league</summary>${gone.map(m=>`<div class="li"><span class="x">${esc(nm(m.p))}</span><button data-a="mback" data-id="${m.p}">Bring back</button></div>`).join('')}</details>`:''}</div>
  <div class="box"><h3>Add players</h3><textarea id="paste" style="margin:10px 0" aria-label="Players to add" placeholder="${f?'Teams, one per line:&#10;'+(tri(L)?'Dinkers: Anna Lee / Sam Ortiz / Kim Vu':'Anna Lee / Sam Ortiz')+'&#10;&#10;Or players, one per line:':'One per line:'}&#10;Anna Lee, 3.5, AB12CD&#10;&#10;Or paste a PickleballBrackets registration list."></textarea><div class="row"><button class="pri" data-a="addmany">Add</button><button data-a="addmany" data-v="sub">Add as subs</button><label class="btn" style="color:inherit;font-size:16px;font-weight:600">From a file<input type="file" id="fPeople" accept=".csv,.txt" hidden></label></div>
  ${known.length?`<label style="margin-top:18px">Someone from another league<select id="known" data-known><option value="">Choose</option>${known.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`:''}</div></div>`;
}
function vDates(L){
  return `<div class="row"><h2 class="x">${esc(E.cadenceText(L))}${L.time?', '+E.timeText(L.time):''}</h2><button data-a="copydates">Copy the dates</button><button data-a="ics">Calendar file</button></div><div style="margin:14px 0">${L.nights.map(n=>{const go=n.m.some(E.played);return `<div class="li"><b style="flex:0 0 74px">${n.status==='off'?'Off':'Night '+E.nightNo(L,n)}</b><span class="x"><input type="date" id="d-${n.id}" data-date="${n.id}" value="${n.date}" aria-label="Date of this night"> <span class="m">${E.fmt(n.date,{month:undefined,day:undefined,weekday:'long'})}</span></span>${n.status==='off'?`<button data-a="nstat2" data-id="${n.id}" data-v="open">Bring back</button><button class="lite bad" data-a="ndel" data-id="${n.id}" data-c="Delete it?">Delete</button>`:n.status==='done'?'<span class="good">Finished</span>':go?'<span>In progress</span>':`<button data-a="push" data-id="${n.id}">Skip and push back</button><button class="lite" data-a="nstat2" data-id="${n.id}" data-v="off">Cancel night</button>`}<button data-a="night" data-id="${n.id}">Open</button></div>`}).join('')}</div>
  <button data-a="addnight">Add a night at the end</button><p class="s m" style="margin-top:12px">Skip and push back moves this night and every later one to the next league date, so the season keeps its length. Cancel night drops it.</p>`;
}
function vFinals(L){
  const F=L.finals,n=E.standings(L).filter(r=>r.rank&&r.g&&!r.gone).length,cap=fixed(L)?n:Math.floor(n/E.side(L)),sizes=[2,3,4,6,8,12,16].filter(x=>x<=cap);
  if(!F)return `<h2>Finals</h2><p style="margin:10px 0 16px;max-width:64ch">${fixed(L)?'The top teams in the standings are seeded into a bracket.':'The top players are paired up, first with last, second with second last, then seeded into a bracket.'}</p>${sizes.length?`<div class="row"><label>Teams in the bracket<select id="fSize">${sizes.map(x=>`<option ${x===Math.min(4,sizes[sizes.length-1])?'selected':''}>${x}</option>`).join('')}</select></label><button class="pri" data-a="mkfinals" style="align-self:end">Build the bracket</button></div>`:'<p class="m">Play some games first. The standings decide the seeds.</p>'}`;
  const v=E.bracket(F),fin=v[v.length-1][0],t=x=>{const T=x.t&&E.teamOf(L,x.t);return(T&&T.name?esc(T.name)+': ':'')+esc(duo(x.p.map(nm)))},gs=(x,i)=>x.g.map(g=>g[i]).join(' ');
  const line=(x,s,i)=>{const T=x[s];return `<span class="${x.w===s?'w':''}">${T?`<span style="padding:0;display:inline">${T.seed}. ${t(T)}</span><b>${esc(gs(x,i))}</b>`:x.bye?'Bye':'To be decided'}</span>`};
  return `${fin.win?`<div class="champ">Champions<b>${t(fin.win)}</b></div>`:''}<div class="row" style="margin-bottom:16px"><h2 class="x">Finals</h2><label>Date<input type="date" id="fDate" data-fdate value="${F.date}"></label><button class="bad" data-a="rmfinals" data-c="Clear the bracket?" style="align-self:end">Clear the bracket</button></div>
  <div class="bk">${v.map((rd,r)=>`<div><h3>${E.roundName(r,v.length)}</h3>${rd.map(x=>`<button class="bm" ${x.a&&x.b?`data-a="fscore" data-id="${r}-${x.i}"`:'disabled'}>${line(x,'a',0)}${line(x,'b',1)}</button>`).join('')}</div>`).join('')}</div>`;
}
const dupState=(L,n,rows)=>!n.dupr?'<span>Not saved yet</span>':n.dupr.split('|')[1]===E.stamp(rows)?`<span class="good">Saved ${esc(E.fmt(n.dupr.split('|')[0]))}</span>`:'<span class="bad">Changed since you saved it</span>';
function duprSets(L){const o=L.nights.filter(n=>n.status!=='off').map(n=>({k:n.id,o:n,t:L.cadence==='once'?'Event':'Night '+E.nightNo(L,n),date:n.date,rows:E.nightRows(n)}));if(L.finals)o.push({k:'finals',o:L.finals,t:'Finals',date:L.finals.date,rows:E.finalRows(L.finals)});return o.filter(x=>x.rows.length)}
function vDupr(L){
  const sets=duprSets(L);if(!sets.length)return'<h2>DUPR</h2><p style="margin-top:10px">Played games show up here, ready to import.</p>';
  const ids=[...new Set(sets.flatMap(s=>s.rows.flatMap(r=>r.a.concat(r.b))))],miss=ids.filter(i=>!(P(i)||{}).dupr),odd=sets.flatMap(s=>s.rows.flatMap(r=>r.g.map(g=>[s,r,E.checkScore(L,g)]).filter(x=>x[2]))),unsent=sets.filter(s=>!s.o.dupr||s.o.dupr.split('|')[1]!==E.stamp(s.rows));
  return `<div class="row"><h2 class="x">${pl(sets.reduce((t,s)=>t+s.rows.length,0),'match').replace('matchs','matches')} for DUPR</h2>${unsent.length?`<button class="pri" data-a="duprall">Save ${unsent.length===sets.length?'everything':'what is new'}</button>`:''}</div>
  <div style="margin:14px 0">${sets.map(s=>`<div class="li"><span class="x"><b>${s.t}, ${E.fmt(s.date)}</b><br><span class="s">${pl(s.rows.length,'game')}. ${dupState(L,s.o,s.rows)}</span></span><button data-a="dupr1" data-id="${s.k}">Save file</button><button class="lite" data-a="duprcopy" data-id="${s.k}">Copy</button></div>`).join('')}</div>
  ${miss.length?`<section><h2>${pl(miss.length,'player')} missing a DUPR ID</h2><p class="m">DUPR can't match these people without one.</p>${miss.map(i=>`<div class="li"><span class="x">${esc(nm(i))}</span><input data-dupr="${i}" id="du-${i}" placeholder="DUPR ID" aria-label="DUPR ID for ${esc(nm(i))}" style="width:140px"></div>`).join('')}</section>`:''}
  ${odd.length?`<section><h2>Scores worth checking</h2>${odd.slice(0,12).map(([s,r,w])=>`<div class="li"><span class="x">${s.t}: ${r.a.concat(r.b).map(x=>esc(nm(x))).join(', ')}</span><span class="bad">${esc(w)}</span></div>`).join('')}</section>`:''}
  <section><div class="form"><label>Event name shown in DUPR<input id="dn" data-l="duprName" value="${esc(L.duprName)}" placeholder="${esc(L.name)}"></label><label>Most matches per file<input type="number" min="1" id="dmax" data-l="perFile" value="${L.perFile||''}" placeholder="No limit"></label></div><p class="s m" style="margin-top:8px">Forfeits, unplayed games and games you kept out of DUPR are not in the file. Set a limit if DUPR refuses a big file.</p></section>`;
}
function vRules(L){
  const num=(k,l,a)=>`<label>${l}<input type="number" id="r-${k}" data-l="${k}" value="${L[k]===undefined?E.DEF[k]:L[k]}" ${a||'min="0"'}></label>`,once=L.cadence==='once';
  return `<div class="two"><div><h2>League</h2><div class="form" style="margin:12px 0 30px"><label class="full">Name<input id="r-name" data-l="name" value="${esc(L.name)}"></label>${fs('How often',seg('L.cadence',Object.entries(E.CADENCE),L.cadence),'full')}
  <label>First night<input type="date" id="r-start" data-l="start" value="${L.start}"></label>${L.cadence==='twice'?`<label>Second night<select id="r-gap" data-l="gap">${[1,2,3,4,5,6].map(g=>`<option value="${g}" ${g===+L.gap?'selected':''}>${E.DAYS[(E.dow(L.start)+g)%7]}</option>`).join('')}</select></label>`:''}<label>Start time<input type="time" id="r-time" data-l="time" value="${L.time}"></label>${num('mins','Minutes','min="15" step="15"')}<label class="full">Location<input id="r-loc" data-l="location" value="${esc(L.location)}" placeholder="City, ST"></label><p class="s m full">Changing how often or the first night re-dates only nights that haven't been played.</p></div>
  <h2>Play</h2><div class="form" style="margin:12px 0 30px">${fs('Partners',tri(L)?'<p>Teams of three. Two play at a time and the third rotates in.</p>':L.nights.some(E.held)?`<p>${fixed(L)?'Fixed teams':'Rotate each game'}. This is locked once games are played.</p>`:seg('L.partners',[['rotate','Rotate each game'],['fixed','Fixed teams']],L.partners),'full')}${fs('Format',seg('L.style',styles(L),L.style)+`<p class="s m" style="margin-top:7px">${styleText(L)}</p>`,'full')}${num('courts','Courts','min="1" max="40"')}${num('rounds','Rounds a night','min="1" max="30"')}${L.style==='ladder'?num('move',fixed(L)?'Teams that move':'Players that move','min="1" max="3"')+(fixed(L)?num('poolSize','Teams in a pool','min="3" max="8"'):''):''}
  ${fs('A round ends',seg('L.end',ENDS,L.end||'score')+(endText[L.end]?`<p class="s m" style="margin-top:7px">${endText[L.end]}</p>`:''),'full')}${L.end==='timed'?num('rmin','Minutes a round','min="1" max="60"'):''}
  <label class="ck full"><input type="checkbox" id="r-hc" data-l="hc" ${L.hc?'checked':''}> Unlucky: some games begin 3–0 or 6–0, shared evenly</label>${L.hc?'<p class="s m full">Games with a head start stay out of the DUPR file. Level games still go.</p>':''}
  ${fixed(L)?'':fs('New players',seg('L.zone',[['off','Mix with everyone'],['sep','Own courts'],['mix','Mix first, then own courts']],L.zone||'off')+(E.zoneOn(L)?'<p class="s m" style="margin-top:7px">Mark who is new on the Players tab.</p>':''),'full')}${E.zoneOn(L)?num('zoneCts','Courts for new players','min="1" max="20"')+(L.zone==='mix'?num('zoneMix','Mixed rounds first','min="1" max="20"'):''):''}</div>
  <h2>Scoring</h2><div class="form" style="margin:12px 0">${num('playTo','Games to','min="1"')}${num('winBy','Win by','min="1" max="2"')}${fs('Match',seg('L.bo',[[1,'One game'],[3,'Best of 3']],L.bo))}${fs('Type',seg('L.scoreType',[['SIDEOUT','Side-out'],['RALLY','Rally']],L.scoreType))}${fs('Rank the season by',seg('L.rank',[['pts','League points'],['pct','Win rate'],['race','Race to points']],L.rank),'full')}${L.rank==='pts'?num('pw','Points for a win')+num('pl','Points for a loss')+num('pa','Points for showing up')+num('drop','Nights to drop'):''}${L.rank==='race'?num('raceTo','Race to','min="10" max="1000"'):''}</div>${L.rank==='pts'&&!once?'<p class="s m">Dropping a night or two keeps people who travel in the race.</p>':''}</div>
  <div><h2>Players follow along</h2><p style="margin:10px 0 12px">${inClaude?'Share this page with view access from its Share menu. Players who are signed in to Claude see live courts, results and standings, and can\'t change anything. DUPR IDs and ratings stay with you.':'The TV screen works here. The live phone board needs the version of this page that runs in Claude.'}</p>${inClaude?`<label style="margin-bottom:12px">Link to this page, for the QR code on the TV<input id="r-link" data-l="link" value="${esc(L.link||'')}" placeholder="https://claude.ai/…" inputmode="url"></label><label class="ck" style="margin-bottom:6px"><input type="checkbox" id="r-ci" data-l="ci" ${L.ci?'checked':''}> Let players check in from their phones</label><p class="s m" style="margin-bottom:14px">Check-in needs contributor access. People with view access can only watch. You approve each person.</p>`:''}<button data-a="tv">Open the TV screen</button>
  ${once?'<section><h2>Run it again</h2><p style="margin:10px 0 12px">Same players and rules, today\'s date, no scores.</p><button data-a="season">Run this event again</button></section>':'<section><h2>Next season</h2><p style="margin:10px 0 12px">Same players and rules, new dates, everyone starts from where they finished.</p><button data-a="season">Start the next season</button></section>'}
  <section><h2>Backup</h2><p id="stat" style="margin:10px 0 12px">${esc(statusText())}</p><div class="row"><button data-a="backup">Download backup</button><button class="bad" data-a="dellg" data-c="Delete ${esc(L.name)}?">Delete this ${once?'event':'league'}</button></div></section></div></div>`;
}

/* ===================== dialogs ===================== */
let sd=null;/* score entry: {kind,id,bo,g,w} */
function scoreDlg(){
  const L=lg(),names=sd.names,t=+L.playTo,by=+L.winBy,i=sd.g.length,low=Array.from({length:Math.max(1,t-by+1)},(_,x)=>x),ot=by>1?[0,1,2,3,4].map(x=>[t+1+x,t-1+x]):[];
  const w=sd.w!==null&&sd.w!==undefined;
  if(sd.free){dlg(`<div class="row"><h2 class="x">Score as it stands</h2><button class="lite" data-a="close">Close</button></div>${sd.h?`<p class="m" style="margin-top:6px">Include the head start: this game began ${sd.h.join('–')}.</p>`:''}
  <form data-f="score" class="form" style="margin:16px 0">${['a','b'].map((s,i)=>`<label>${names[s].map(esc).join(' &amp; ')}<input type="number" class="bigin" id="${i?'sB':'sA'}" min="${sd.h?sd.h[i]:0}" max="99" inputmode="numeric" value="${sd.old?sd.old[i]:''}"></label>`).join('')}<button class="go full" style="min-height:54px">Save score</button></form>
  <div class="row">${sd.had?'<button data-a="sclear">Clear the score</button>':''}<button data-a="nd">${sd.nd?'Send to DUPR':'Keep out of DUPR'}</button><button class="lite bad" data-a="sdel" data-c="Remove this game?">Remove game</button></div>`);$('#sA').focus();return}
  dlg(`<div class="row"><h2 class="x">${sd.bo>1?'Game '+(i+1)+': who won?':'Who won?'}</h2><button class="lite" data-a="close">Close</button></div>${sd.h?`<p class="m" style="margin-top:6px">This game began ${sd.h.join('–')}. Enter the full score.</p>`:''}${sd.g.length?`<p style="margin-top:6px">So far: ${sd.g.map(g=>g.join('–')).join(', ')}</p>`:''}
  <div class="wh">${['a','b'].map(s=>`<button data-a="sw" data-v="${s}" class="${sd.w===s?'on':''}" aria-pressed="${sd.w===s}">${names[s].map(esc).join('<br>')}</button>`).join('')}</div>
  ${sd.off&&(sd.off.a||sd.off.b)?`<div class="row" style="margin-bottom:14px">${['a','b'].map(s=>sd.off[s]?`<button data-a="fsit" data-v="${s}">${esc(nm(sd.off[s]))} sits, change</button>`:'').join('')}</div>`:''}${w?`<p style="margin-bottom:8px;font-weight:600">Final score</p><div class="ch10">${low.slice().reverse().filter(x=>!sd.h||x>=sd.h[sd.w==='a'?1:0]).map(x=>`<button data-a="sl" data-v="${t}-${x}">${t}–${x}</button>`).join('')}${ot.map(o=>`<button data-a="sl" data-v="${o.join('-')}">${o.join('–')}</button>`).join('')}</div>`:''}
  <form data-f="score" class="row" style="margin-top:16px"><label class="x">${esc(names.a.map(x=>x.split(' ')[0]).join(', '))}<input type="number" id="sA" min="0" max="99" inputmode="numeric"></label><label class="x">${esc(names.b.map(x=>x.split(' ')[0]).join(', '))}<input type="number" id="sB" min="0" max="99" inputmode="numeric"></label><button style="align-self:end">Save typed score</button></form>
  <div class="row" style="margin-top:14px">${sd.had||sd.g.length?'<button data-a="sclear">Clear the score</button>':''}${sd.kind==='m'&&w?`<button data-a="sff">Win by forfeit</button>`:''}${sd.kind==='f'?'<button data-a="fsub">Injury or sub</button>':''}${sd.kind==='m'?`<button data-a="nd">${sd.nd?'Send to DUPR':'Keep out of DUPR'}</button>`:''}${sd.kind==='m'?'<button class="lite bad" data-a="sdel" data-c="Remove this game?">Remove game</button>':''}</div>`);
}
function openScore(kind,id){
  const L=lg();if(kind==='m'){const n=night(L),m=n.m.find(x=>x.id===id),free=L.end==='timed'||(L.end==='first'&&n.m.some(x=>x!==m&&x.r===m.r&&x.g.length));sd={kind,id,free,ko:!!E.knock(n),h:hs(m)?m.h:null,old:m.g[0],bo:free?1:+L.bo,g:[],w:null,had:E.played(m),nd:m.nd,names:{a:m.a.map(nm),b:m.b.map(nm)}}}
  else{const[r,i]=id.split('-').map(Number),x=E.bracket(L.finals)[r][i];sd={kind,id,bo:+L.bo,g:[],w:null,had:x.g.length>0,names:{a:x.a.on.map(nm),b:x.b.on.map(nm)},off:x.g.length?null:{a:x.a.off,b:x.b.off}}}
  scoreDlg();
}
function commit(g,ff){
  const L=lg();closeDlg();
  if(sd.kind==='f'){E.setFinal(L.finals,sd.id,g);save(g.length?'Score saved.':'Score cleared.');return}
  setScore(L,sd.id,g,ff);
}
/* On rivalry and knockout nights the next round hangs off this one, so a changed winner redraws it, or is refused once that round has scores. */
function setScore(L,id,g,ff,msg){
  const n=night(L),m=n.m.find(x=>x.id===id),win=()=>E.played(m)?E.result(m).w||'t':'',was=win(),o=[m.g,m.ff],later=n.m.filter(x=>x.r>m.r);m.g=g;if(ff)m.ff=ff;else delete m.ff;
  if(n.dy&&later.length&&win()!==was){if(later.some(E.played)){m.g=o[0];if(o[1])m.ff=o[1];else delete m.ff;return toast('Round '+(m.r+1)+' was drawn from this result. Clear the later scores first.')}n.m=n.m.filter(x=>x.r<=m.r)}
  m.t=Date.now();if(m.ck)delete m.ck;const d=E.drawNext(L,n,S.players);save((msg||(g.length||ff?'Score saved.':'Score cleared.'))+(d&&d.n?' Round '+d.start+' is drawn.':''));
}
function oneGame(a,b){
  if(a===b&&!(sd.free&&!sd.ko))return toast(sd.ko?'A Fallout game needs a winner. Play one more rally.':'A game can\'t end in a tie.');if(sd.h&&(a<sd.h[0]||b<sd.h[1]))return toast('The score can\'t be below the head start of '+sd.h.join('–')+'.');sd.g.push([a,b]);
  const w=sd.g.filter(g=>g[0]>g[1]).length,l=sd.g.length-w;if(sd.bo===1||w>1||l>1)return commit(sd.g);sd.w=null;scoreDlg();
}
let ij=null;/* injury or sub: {id,p,rest,nd} */
function injDlg(){
  const L=lg(),n=night(L),m=n.m.find(x=>x.id===ij.id);if(!m)return closeDlg();const p=ij.p,f=fixed(L);
  const head=(t)=>`<div class="row"><h2 class="x">${t}</h2><button class="lite" data-a="close">Close</button></div>`;
  if(!p)return dlg(`${head('Court '+m.ct+': who is coming out?')}<div class="wh">${m.a.concat(m.b).map(x=>`<button data-a="iout" data-id="${x}">${esc(nm(x))}</button>`).join('')}</div>
    <div class="row">${m.hold?'<button data-a="ihold" data-v="0">End the timeout</button>':'<button data-a="ihold" data-v="15">Start a 15 minute injury timeout</button>'}</div>`);
  const c=E.canSub(L,n,m,p),mate=c.filter(x=>x.mate),here=c.filter(x=>x.here&&!x.mate),off=c.filter(x=>!x.here&&x.p!==p),b=x=>`<button data-a="iin" data-id="${x.p}"><span>${esc(nm(x.p))}</span><span class="s">${pl(x.g,'game')}</span></button>`,s=m.a.includes(p)?'b':'a';
  dlg(`${head('Who is in for '+esc(nm(p))+'?')}<div class="form" style="margin:12px 0">${fs('For how long',seg('ij.rest',[[1,'Rest of the night'],[0,'This game only']],ij.rest),'full')}<label class="ck full"><input type="checkbox" id="ijnd" data-ij ${ij.nd?'checked':''}> Game has started, so keep it out of DUPR</label></div>
  ${mate.length?`<h3 style="margin:14px 0 8px">Their teammate</h3><div class="ppl big">${mate.map(b).join('')}</div>`:''}${here.length?`<h3 style="margin:14px 0 8px">Sitting now</h3><div class="ppl big">${here.map(b).join('')}</div>`:''}${off.length?`<h3 style="margin:14px 0 8px">${here.length?'Not checked in':'Available'}</h3><div class="ppl">${off.map(b).join('')}</div>`:''}
  <form data-f="isub" class="row" style="margin-top:14px"><input id="ijn" class="x" placeholder="Someone new, by name" aria-label="Someone new, by name" autocomplete="off"><button>Put in</button></form>
  <div class="row" style="margin-top:14px"><button data-a="iff" data-v="${s}" data-c="Give the other side the win?">Nobody can, end it as a forfeit</button><button class="lite" data-a="iout" data-id="">Back</button></div>`);
}
function fsubDlg(){
  const L=lg(),F=L.finals,head=t=>`<div class="row"><h2 class="x">${t}</h2><button class="lite" data-a="close">Close</button></div>`;
  if(!ij.p)return dlg(`${head('Who is coming out?')}<div class="wh">${ij.f.flatMap(s=>F.teams[s-1].p.map(x=>`<button data-a="fout" data-id="${x}" data-v="${s}">${esc(nm(x))}</button>`)).join('')}</div>`);
  const on=new Set(F.teams.flatMap(t=>t.p)),tm=F.teams[ij.seed-1].p,c=L.members.filter(m=>!m.gone&&!on.has(m.p)),two=tm.length===3?tm.filter(x=>x!==ij.p):[];
  dlg(`${head('Who is in for '+esc(nm(ij.p))+'?')}<p class="m" style="margin:6px 0 14px">This holds for the rest of the bracket.</p>${two.length?`<button class="go" style="width:100%;min-height:54px;margin-bottom:12px" data-a="fin" data-id="${two[0]}">${esc(two.map(nm).join(' and '))} play on</button>`:''}<div class="ppl big">${c.map(m=>`<button data-a="fin" data-id="${m.p}">${esc(nm(m.p))}</button>`).join('')}</div>
  <form data-f="isub" class="row" style="margin-top:14px"><input id="ijn" class="x" placeholder="Someone new, by name" aria-label="Someone new, by name" autocomplete="off"><button>Put in</button></form><div class="row" style="margin-top:14px"><button class="lite" data-a="fout" data-id="">Back</button></div>`);
}
function doFsub(q){const p=ij.p,F=lg().finals,own=F.teams[ij.seed-1].p.includes(q);if(!E.finalSub(lg().finals,ij.seed,p,q))return toast(nm(q)+' is already on a team in the bracket.');closeDlg();save(own?nm(p)+' is out. '+F.teams[ij.seed-1].p.map(nm).join(' and ')+' play on.':nm(q)+' is in for '+nm(p)+'.')}
function doSub(q){
  const L=lg(),n=night(L),p=ij.p,m=n.m.find(x=>x.id===ij.id),was=!!m.nd,x=E.subIn(L,n,S.players,ij.id,p,q,!!+ij.rest);if(x.err){toast(x.err);return}
  if(ij.nd)m.nd=true;else if(!was)delete m.nd;E.holdCourt(L,n,m,false,Date.now());closeDlg();save(nm(q)+' is in for '+nm(p)+'.'+(x.n?' Later rounds updated.':''));
}
function peopleDlg(){const L=lg(),n=night(L),live=E.liveRound(L,n),pn=Math.max(n.plan||0,...E.roundsOf(n));dlg(`<div data-people><div class="row"><h2 class="x">Add or remove players</h2><button class="lite" data-a="close">Close</button></div><p class="m" style="margin:6px 0 14px">Tap a name to flip it, then update. ${live<pn?`Games on court finish as they are, and rounds ${live+1} to ${pn} are redrawn.`:'This is the last round, so only games missing someone change.'}</p>${peopleHTML(L,n)}<button class="go" style="width:100%;min-height:54px;margin-top:16px" data-a="refresh">Update the games</button></div>`)}
function career(id){
  const a=S.leagues.map(L=>{const t=E.tally(L,L.nights,'players')[id];return t&&{L,t}}).filter(Boolean);if(a.length<2)return'';
  const s=k=>a.reduce((x,y)=>x+y.t[k],0);return `<section><h3>Every league</h3><p class="m">${pl(s('g'),'game')}, ${s('w')} won, ${s('l')} lost, ${sgn(s('pf')-s('pa'))} points.</p>${a.map(({L,t})=>`<div class="li"><span class="x">${esc(L.name)}</span><span>${t.w}–${t.l}, ${sgn(t.pf-t.pa)}</span></div>`).join('')}</section>`;
}
function whoDlg(id){
  const L=lg(),team=fixed(L)&&E.teamOf(L,id),by=team?undefined:'players',st=E.standings(L,by),r=st.find(x=>x.id===id),p=P(id)||{},teams=!!team;
  const V={};L.nights.filter(E.held).forEach(n=>n.m.filter(E.played).forEach(m=>{const w=E.result(m).w;['a','b'].forEach(s=>{const o=s==='a'?'b':'a';if(teams?m['t'+s]!==id:!m[s].includes(id))return;
    const add=(k,x)=>{const v=V[k+x]||(V[k+x]={k,x,w:0,l:0});w===s?v.w++:w&&v.l++};if(teams)add('o',m['t'+o]);else{m[s].filter(x=>x!==id).forEach(x=>add('p',x));m[o].forEach(x=>add('o',x))}})}));
  const list=(k,t)=>{const a=Object.values(V).filter(v=>v.k===k).sort((x,y)=>(y.w+y.l)-(x.w+x.l)||y.w-x.w);return a.length?`<section><h3>${t}</h3>${a.map(v=>`<div class="li"><span class="x">${esc(teams?uName(L,v.x):nm(v.x))}</span><b>${v.w}–${v.l}</b></div>`).join('')}</section>`:''};
  dlg(`<div class="row"><h2 class="x">${esc(teams?uName(L,id):nm(id))}</h2><button class="lite" data-a="close">Close</button></div><p class="m">${teams?'':[p.rating?'Rating '+(+p.rating).toFixed(2):'',p.dupr?'DUPR '+esc(p.dupr):''].filter(Boolean).join(', ')}</p>
  ${r&&r.g?`<p style="margin-top:10px">${r.rank?'Number '+r.rank+'. ':''}${r.w} won, ${r.l} lost, ${sgn(r.d)} points across ${pl(r.nights,'night')}.</p><section><h3>Night by night</h3>${r.by.map(b=>{const n=L.nights.find(x=>x.id===b.n);return `<div class="li"><span class="x">${E.fmt(n.date)}${r.dropped.includes(b.n)?' <span class="m">(dropped)</span>':''}</span><span>${b.w}–${b.l}, ${sgn(b.d)}</span><b style="min-width:52px;text-align:right">${L.rank==='race'?b.pf:+b.pts.toFixed(1)} pts</b></div>`}).join('')}</section>${list('p','With each partner')}${list('o','Against')}`:'<p style="margin-top:10px">No games yet.</p>'}${teams?'':career(id)}`);
}
function editDlg(id){const p=P(id);dlg(`<form data-f="edit" data-id="${id}"><h2>Edit player</h2><div class="form" style="margin:14px 0"><label class="full">Name<input id="e-n" required value="${esc(p.name)}"></label><label>DUPR ID<input id="e-d" value="${esc(p.dupr)}"></label><label>Rating<input id="e-r" type="number" step="0.001" min="1" max="8" value="${p.rating||''}"></label></div><div class="row"><button class="pri">Save</button><button type="button" data-a="close">Cancel</button><span class="x"></span><button type="button" class="lite bad" data-a="mgone" data-id="${id}" data-c="Remove from league?">Remove from league</button></div></form>`)}
function gameDlg(){const L=lg(),f=fixed(L),u=f?L.teams.filter(t=>!t.gone).map(t=>[t.id,uName(L,t.id)]):L.members.filter(m=>!m.gone).map(m=>[m.p,nm(m.p)]).sort((a,b)=>a[1].localeCompare(b[1])),s=(i,l)=>`<label>${l}<select id="ag${i}"><option value="">Choose</option>${u.map(x=>`<option value="${x[0]}">${esc(x[1])}</option>`).join('')}</select></label>`;
  dlg(`<form data-f="game"><h2>Add a game</h2><div class="form" style="margin:14px 0">${f?s(0,'Team A')+s(1,'Team B'):['A','B'].flatMap((x,j)=>Array.from({length:E.side(L)},(_,i)=>s(j*E.side(L)+i,'Side '+x+', player '+(i+1)))).join('')}<label>Court<input type="number" id="agc" min="1" value="1"></label></div><div class="row"><button class="pri">Add game</button><button type="button" data-a="close">Cancel</button></div></form>`)}

/* ===================== imports ===================== */
/* 'Dinkers: Ann / Bob / Cat', one team per line. Empty unless every line is a team. */
function teamLines(text){
  const ls=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),cut=/\s*(?:\/|&|\+|\band\b)\s*/i;
  const out=ls.map(l=>{const m=/^([^:\/]{1,40}):\s*(.+)$/.exec(l);return{name:m?m[1].trim():'',ps:(m?m[2]:l).split(cut).filter(Boolean)}});
  return out.length&&out.every(t=>t.ps.length>1)&&!ls.some(l=>/,.*,/.test(l)&&!cut.test(l))?out:[];
}
function addMany(L,text,sub){
  const k=E.side(L),T=fixed(L)&&!sub?teamLines(text):[];let n=0;
  if(T.length){let t=0;const bad=[];T.forEach(({name,ps})=>{const o=ps.map(q=>E.parsePeople(q)[0]);if(o.length!==k||o.some(x=>!x))return bad.push(ps.join(' / '));const x=o.map(addPerson);if(new Set(x).size<k)return bad.push(ps.join(' / '));x.forEach(q=>join(L,q.id));if(mkTeam(L,x.map(q=>q.id),name))t++;else bad.push(ps.join(' / '))});
    return pl(t,'team')+' added.'+(bad.length?' Skipped '+bad.join('; ')+'. Each team needs '+k+' players who aren\'t on another team.':'')}
  const ps=E.parsePeople(text),out=ps.filter(p=>p.out).length;ps.filter(p=>!p.out).forEach(p=>{const had=L.members.length;join(L,addPerson(p).id,sub);if(L.members.length>had)n++});
  return ps.length?pl(n,sub?'sub':'player')+' added'+(out?', '+out+' withdrawn skipped':'')+'.':'I couldn\'t find any names in that.';
}
function mkTeam(L,ps,name){
  const key=a=>a.slice().sort().join('|');if(L.teams.some(t=>!t.gone&&E.mates(t).some(x=>ps.includes(x))))return false;name=String(name||'').trim().slice(0,40);
  let t=L.teams.find(x=>x.gone&&key(E.mates(x))===key(ps));if(t)delete t.gone;else{t={id:E.uid('t'),a:ps[0],b:ps[1]};if(ps[2])t.c=ps[2];L.teams.push(t)}if(name)t.name=name;return true;
}
/* games: [{ps:[4 people],g}] into one night, skipping exact repeats */
function addResults(L,n,games,loose){
  const sig=(a,b,g)=>E.K(E.K(...a)+':'+g.map(x=>x[0]),E.K(...b)+':'+g.map(x=>x[1])),have=new Set(n.m.filter(m=>m.g.length).map(m=>sig(m.a,m.b,m.g)));let k=0,dup=0;
  games.forEach(o=>{const ids=o.ps.map(p=>((loose&&E.findPerson(S.players.filter(x=>E.member(L,x.id)),p.name))||addPerson(p)).id);if(new Set(ids).size<4)return;const a=ids.slice(0,2),b=ids.slice(2);
    if(o.g.length&&have.has(sig(a,b,o.g))){dup++;return}ids.forEach(i=>{join(L,i);n.in[i]=true});
    let r=1;while(n.m.some(m=>m.r===r&&m.a.concat(m.b).some(i=>ids.includes(i))))r++;const m={id:E.uid('m'),r,ct:n.m.filter(x=>x.r===r).length+1,a,b,g:o.g};
    if(fixed(L))[['ta',a],['tb',b]].forEach(([s,q])=>{let t=L.teams.find(x=>E.K(x.a,x.b)===E.K(...q));if(!t){t={id:E.uid('t'),a:q[0],b:q[1]};if(L.teams.some(x=>!x.gone&&[x.a,x.b].some(y=>q.includes(y))))t.gone=true;L.teams.push(t)}m[s]=t.id});
    n.m.push(m);if(o.g.length)have.add(sig(a,b,o.g));k++});
  return pl(k,'game')+' added'+(dup?', '+dup+' already here':'')+'.';
}
async function openFile(file){
  const t=await file.text();
  try{
    if(/^\s*\{/.test(t)){const o=JSON.parse(t);
      if(o.v===2&&Array.isArray(o.leagues)){point('Before opening a backup');const have=new Set(S.leagues.map(l=>l.id));let k=0;o.players.forEach(p=>{if(!P(p.id))S.players.push(p)});o.leagues.forEach(l=>{if(have.has(l.id))S.leagues=S.leagues.filter(x=>x.id!==l.id);S.leagues.push(l);k++});return save(pl(k,'league')+' restored from the backup.')}
      const cc=o.app==='court-control'?o.events:Array.isArray(o.rounds)&&o.timer&&Array.isArray(o.players)?[o]:null;
      if(Array.isArray(cc)){const map={},taken=new Set(),person=p=>{const k='$'+p.id;if(map[k])return map[k];const nm0=String(p.name||'Player').slice(0,60),r=+p.rating===3.5?null:+p.rating||null;let x=addPerson({name:nm0,rating:r});if(taken.has(x.id)){x={id:E.uid('p'),name:nm0,dupr:'',ext:'',rating:r};S.players.push(x)}taken.add(x.id);return map[k]=x};
        point('Before opening a Court Control backup');let k=0,bad=0;const old=new Set(S.leagues.map(l=>l.cc).filter(Boolean));let dup=0;
        cc.slice(0,200).filter(e=>e&&!e.deleted&&!e.demo).forEach(e=>{if(old.has(String(e.id)))return dup++;const pn=S.players.length;try{const L=E.fromCourtControl(e,person);L.cc=String(e.id);L.at=Date.parse(e.createdAt)||Date.now();S.leagues.push(L);k++}catch(x){S.players.length=pn;bad++}});
        if(!k&&!dup)throw 0;ui.lid=null;return save(pl(k,'Court Control event')+' opened.'+(dup?' '+dup+' already here.':'')+(bad?' '+bad+' could not be read.':''))}
      if(o.v===1&&Array.isArray(o.matches)&&Array.isArray(o.players)){const L=E.fromEventRunner(o,addPerson);L.at=Date.now();S.leagues.push(L);go(L.id);return save('Event Runner backup opened.')}
      throw 0}
    const ms=/playera1/i.test(t.slice(0,400))?E.parseMatches(t):[];if(!ms.length)throw 0;
    const ds=[...new Set(ms.map(m=>E.isISO(m.date)?m.date:E.today()))].sort(),L=E.newLeague({name:ms[0].event||'Imported event',cadence:'once',start:ds[0],location:ms[0].location,scoreType:ms[0].scoreType==='RALLY'?'RALLY':'SIDEOUT',duprName:ms[0].event,at:Date.now()});
    L.nights=ds.map(E.newNight);if(ds.length>1)L.cadence='weekly';ds.forEach((d,i)=>{addResults(L,L.nights[i],ms.filter(m=>(E.isISO(m.date)?m.date:E.today())===d));if(d<E.today())L.nights[i].status='done'});S.leagues.push(L);go(L.id);save(pl(ms.length,'game')+' opened.');
  }catch(e){toast('That file isn\'t a backup I know or a DUPR match CSV.')}
}
async function readShot(files){
  let ask=null;try{ask=await claude.use('sample');const l=ask&&await ask.limits();if(!l||!l.images)ask=null}catch(e){ask=null}
  if(!ask)return toast('Reading screenshots isn\'t available here.');toast('Reading the screenshot…');
  try{
    const r=await ask('Read these screenshots from a pickleball event. Reply with one JSON object only: {"matches":[{"a":["First Last","First Last"],"b":["First Last","First Last"],"scoreA":11,"scoreB":3}]}. Write names as "First Last". Use null scores for games without one. Leave out anything you cannot read. Never invent names or scores.',{images:files,modelTier:'default',cache:false});
    const j=JSON.parse(r.text.slice(r.text.indexOf('{'),r.text.lastIndexOf('}')+1)),ok=(j.matches||[]).filter(m=>m&&[m.a,m.b].every(x=>Array.isArray(x)&&x.length===2&&x.every(y=>typeof y==='string'&&y.trim())));
    if(!ok.length)return toast('I couldn\'t find doubles games in that image.');
    shot=ok.map(m=>({ps:m.a.concat(m.b).map(name=>({name})),g:m.scoreA==null||m.scoreB==null||isNaN(+m.scoreA)||isNaN(+m.scoreB)?[]:[[+m.scoreA,+m.scoreB]]}));const L=lg(),kn=S.players.filter(x=>E.member(L,x.id));
    const w=p=>{const f=E.findPerson(kn,p.name);return f?esc(f.name):'<b>'+esc(p.name)+'</b>'};
    dlg(`<h2>Found ${pl(shot.length,'game')}</h2><p class="m" style="margin:6px 0 10px">Check them first. Names in bold are new to this league.</p>${shot.map(m=>`<div class="li"><span class="x">${w(m.ps[0])} &amp; ${w(m.ps[1])} vs ${w(m.ps[2])} &amp; ${w(m.ps[3])}</span><b>${m.g.length?m.g[0].join('–'):'No score'}</b></div>`).join('')}<div class="row" style="margin-top:14px"><button class="pri" data-a="shotok">Add these games</button><button data-a="close">Discard</button></div>`);
  }catch(e){toast(e&&e.code==='rate_limited'?'Too many requests. Try again in a minute.':'I couldn\'t read that screenshot.')}
}
let shot=null;

/* ===================== demo ===================== */
function demo(){
  const F='Avery Blake Casey Devon Ellis Frankie Gray Harper Indigo Jordan Kendall Logan Morgan Noel Oakley Parker Quinn Reese Skyler Tatum'.split(' '),X='Abbott Bishop Calder Dalton Easton Fielding Garner Holloway Irving Jennings Keller Lowell Mercer Nolan Osborn Pierce Quimby Rowland Sutter Thatcher'.split(' ');
  const ps=F.map((f,i)=>({id:E.uid('p'),name:f+' '+X[i],dupr:'DEMO'+(10+i),ext:'',rating:+(4.3-i*.085).toFixed(2),demo:true}));S.players.push(...ps);
  const mk=(o,list,done)=>{const step=o.cadence==='weekly'?7:14,L=E.newLeague(Object.assign({start:E.addDays(E.today(),-step*done),count:8,location:'Demo City, TX',demo:true,at:Date.now()+done},o));L.members=list.map(p=>({p:p.id}));if(o.size===3)E.spread(list.map(p=>p.id),3,6).forEach((t,i)=>L.teams.push({id:E.uid('t'),a:t[0],b:t[1],c:t[2],name:['Dinkers','Net Gains','Kitchen Crew','Lob Stars','Drop Shots','Paddle Up'][i]}));else if(o.partners==='fixed')for(let i=0;i<16;i+=2)L.teams.push({id:E.uid('t'),a:list[i].id,b:list[15-i].id});if(o.size!==3)L.teams=L.teams.filter((t,i,a)=>a.findIndex(z=>E.K(z.a,z.b)===E.K(t.a,t.b))===i);
    const R=E.ratingMap(L,ps),fill=m=>{const s=x=>x.reduce((t,i)=>t+R[i],0),p=1/(1+Math.exp(-(s(m.a)-s(m.b))*1.6)),lo=Math.min(9,Math.floor(Math.random()*8)+2);m.g=[Math.random()<p?[11,lo]:[lo,11]]};
    L.nights.forEach((n,i)=>{if(i>done)return;if(i<done&&i%2)n.in[list[(i*5)%list.length].id]=false;E.build(L,n,ps);n.m.forEach(m=>{if(i<done||m.r<=2||(m.r===3&&m.ct===1))fill(m)});if(i<done)n.status='done'});S.leagues.push(L)};
  mk({name:'Demo Weekly Ladder',cadence:'weekly',style:'ladder',courts:4,rounds:6,drop:1},ps.slice(0,18),4);
  mk({name:'Demo Biweekly Teams',cadence:'biweekly',partners:'fixed',courts:4,rounds:4},ps.slice(0,16),3);
  mk({name:'Demo 3v3 League',cadence:'weekly',partners:'fixed',size:3,courts:2,rounds:5},ps.slice(0,18),2);
  save('Demo leagues added.');
}

/* ===================== render ===================== */
const TABS=[['night','Night'],['table','Standings'],['players','Players'],['dates','Schedule'],['finals','Finals'],['dupr','DUPR'],['rules','Settings']];
function go(id){ui.lid=id;ui.tab='night';ui.nid=null;ui.pick=null;ui.view=null}
function render(){
  pendingRender=false;keepUi();$('#hd').className=mode==='board'||mode==='wait'||ui.view==='new'||lg()?'':'home';document.body.classList.toggle('tv',!!ui.tv);
  const hd=$('#hd'),v=$('#view'),L=lg(),a=document.activeElement,fid=a&&a.id&&v.contains(a)?a.id:null,fv=fid?a.value:'';let s0=null,s1=null;if(fid)try{s0=a.selectionStart;s1=a.selectionEnd}catch(e){}
  const H=(t,s,x,n)=>`<div class="wrap"><div class="top"><div>${x||''}<h1>${esc(t)}</h1>${s?`<p>${esc(s)}</p>`:''}</div>${n||''}</div>`;
  if(mode==='wait'&&!slow&&!S.leagues.length){hd.innerHTML=H('League night','')+'<div style="height:16px"></div></div>';v.innerHTML='<p class="m">Opening your leagues…</p>';return}
  if(mode==='board'||(mode==='wait'&&slow&&!S.leagues.length)){
    const bs=(boards||[]).slice().sort((x,y)=>(y.at||0)-(x.at||0)),d=bs.find(b=>b.id===ui.bid)||bs[0];
    hd.innerHTML=H(d?d.name:'League night',d?d.when+(d.loc?', '+d.loc:''):'')+(bs.length>1?`<nav>${bs.map(b=>`<button data-a="bopen" data-id="${esc(b.id)}" aria-selected="${b===d}">${esc(b.name)}</button>`).join('')}</nav>`:'<div style="height:16px"></div>')+'</div>';
    v.innerHTML=d?boardHTML(d):`<p>${boards?'No league has been posted here yet. This page updates by itself.':'This is taking a while. Check that you are signed in to Claude.'}</p>${boards?'':'<p style="margin-top:14px"><button data-a="organizer">I run the league, open the tools</button></p>'}`;
  }else if(ui.view==='new'&&nw){hd.innerHTML=H(nw.cadence==='once'?'New event':'New league','','<button class="back" data-a="home">All leagues</button>')+'<div style="height:16px"></div></div>';v.innerHTML=vNew()}
  else if(!L){hd.innerHTML=H('League night','Weekly, biweekly or one day. Check in, play, done.','',hist.length?'<button class="hb" data-a="undo">Undo</button>':'')+'<div style="height:18px"></div></div>';v.innerHTML=vHome()}
  else if(ui.tv){hd.innerHTML=H(L.name,E.cadenceText(L),'',`<div class="row">${L.end==='timed'?'<button class="hb" data-a="snd">Sound on</button>':''}<button class="hb" data-a="full">Full screen</button><button class="hb" data-a="tv">Close</button></div>`)+'<div style="height:16px"></div></div>';v.innerHTML=boardHTML(boardData(L))}
  else{
    const hn=ui.tab!=='night'&&L.end==='timed'&&night(L),hc=hn&&hn.status==='open'?E.clock(L,hn,Date.now()):null,st=$('#strip'),sx=st?st.scrollLeft:-1,nx=($('#hd nav')||{}).scrollLeft||0;
    hd.innerHTML=H(L.name,E.cadenceText(L)+(L.time?', '+E.timeText(L.time):'')+(L.location?', '+L.location:''),'<button class="back" data-a="home">All leagues</button>',`<div class="row">${hc&&hc.run?`<button class="hb" data-a="tab" data-t="night">${clk(hc)}</button>`:''}<button class="hb" data-a="undo" ${hist.length?'':'disabled'}>Undo</button><button class="hb" data-a="tv">TV screen</button></div>`)+(ui.tab==='night'?strip(L):'')+`<nav>${TABS.filter(t=>t[0]!=='dates'||L.cadence!=='once'||L.nights.length>1).map(t=>`<button data-a="tab" data-t="${t[0]}" aria-selected="${ui.tab===t[0]}">${t[0]==='players'&&fixed(L)?'Teams':t[1]}</button>`).join('')}</nav></div>`;
    $('#hd nav').scrollLeft=nx;const s2=$('#strip');if(s2){if(sx>=0)s2.scrollLeft=sx;const on=s2.querySelector('.on');if(on&&(sx<0||ui.jump))s2.scrollLeft=on.offsetLeft-s2.offsetLeft-60;ui.jump=false}
    const open=$$('#view details').map(d=>d.open);
    v.innerHTML=(L.demo?demoNote():'')+({night:vNight,table:vTable,players:vPlayers,dates:vDates,finals:vFinals,dupr:vDupr,rules:vRules}[ui.tab]||vNight)(L);
    if(render.key===ui.tab+ui.nid)$$('#view details').forEach((d,i)=>{d.open=!!open[i]});render.key=ui.tab+ui.nid;
  }
  if(fid){const f=document.getElementById(fid);if(f){if(/INPUT|TEXTAREA/.test(f.tagName)&&f.value!==fv&&f.type!=='file')f.value=fv;f.focus({preventScroll:true});if(s0!==null)f.setSelectionRange(s0,s1);else if(f.type==='number')f.select()}}
}
const top0=()=>window.scrollTo(0,0);

const rePeople=()=>{if($('#dlg').open&&$('[data-people]'))peopleDlg()};
/* ===================== actions ===================== */
const setLeague=(L,k,v)=>{
  if(['courts','rounds','mins','playTo','winBy','bo','pw','pl','pa','drop','move','poolSize','gap','perFile','rmin','raceTo','zoneMix','zoneCts'].includes(k))v=v===''?(k==='perFile'?'':E.DEF[k]):Math.max(['pw','pl','pa','drop'].includes(k)?0:1,+v||0);
  if(k==='start'&&!E.isISO(v))return;if(k==='name'&&!String(v).trim())return;if(k==='link'){v=String(v).trim();if(v&&!/^https:\/\/\S+$/.test(v))return toast('Paste the full link, starting with https://')}L[k]=v;if(k==='partners'&&v!=='fixed'&&E.DYN.includes(L.style))L.style='mix';if(['cadence','start','gap'].includes(k))E.redate(L);
};
const A={
  clk(b){const L=lg(),n=night(L);sound();E.setClock(L,n,b.dataset.v,Date.now());save()},snd(){sound();beep(2);toast('That is the end-of-round sound. Turn the volume up if you missed it.')},
  draw(){const L=lg(),r=E.drawNext(L,night(L),S.players);if(!r||r.err)return toast(r?r.err:'Nothing to draw.');save('Round '+r.start+' is drawn.');top0()},
  rp(b){const p=points().find(x=>x.t===+b.dataset.id);if(!p)return toast('That copy is gone.');point('Before going back');ui.lid=null;hist.push(cur);goTo(p.S,'Went back to: '+p.label.toLowerCase()+'.')},
  mnew(b){const m=E.member(lg(),b.dataset.id);if(m.nu)delete m.nu;else m.nu=true;save()},
  async here(b){const d=(boards||[]).find(x=>x.id===b.dataset.id),q=norm(ui.me);if(!d)return;if(q.length<2)return toast('Type your name first.');const m=(d.rows||[]).filter(r=>norm(r.name)===q||norm(r.name).startsWith(q+' '));
    b.disabled=true;try{const id=await U.id();await DB.doc('checkins/'+id).set({lid:d.lid,nid:d.nid,name:(m.length===1?m[0].name:String(ui.me).trim()).slice(0,60),at:Date.now()});ui.here=d.nid;render()}catch(e){b.disabled=false;toast('Check-in didn\'t go through. Tell the organizer you are here.')}},
  async reqok(b){const L=lg(),n=night(L),x=reqs.find(y=>y.id===b.dataset.id),o=x&&E.parsePeople(String(x.name).replace(/[,\t\n]/g,' '))[0];if(!o)return A.reqno(b);
    const p=E.findPerson(S.players.filter(y=>E.member(L,y.id)),o.name)||addPerson({name:o.name});join(L,p.id,true);n.in[p.id]=true;reqs=reqs.filter(y=>y!==x);let r={n:0};if(n.m.length)r=E.refresh(L,n,S.players);save(p.name+' is in.'+(r.n?' Later rounds updated.':''));try{await DB.doc('checkins/'+x.id).delete()}catch(e){}},
  async reqno(b){const id=b.dataset.id;reqs=reqs.filter(y=>y.id!==id);render();try{await DB.doc('checkins/'+id).delete()}catch(e){}},
  undo,close:closeDlg,home(){ui.lid=null;ui.view=null;ui.tv=false;render();top0()},open(b){go(b.dataset.id);render();top0()},
  tab(b){ui.tab=b.dataset.t;ui.pick=null;render();top0()},night(b){ui.nid=b.dataset.id;ui.tab='night';ui.pick=null;ui.jump=true;render();top0()},
  new(b){newForm(b.dataset.k);top0()},demo,undemo(){S.leagues=S.leagues.filter(l=>!l.demo);S.players=S.players.filter(p=>!p.demo);if(!lg())ui.lid=null;save('Demo removed.')},
  skip(b){const d=b.dataset.d;nw.skip=nw.skip.includes(d)?nw.skip.filter(x=>x!==d):nw.skip.concat(d);render()},
  create(){const o=nw,{people,race,game,...r}=o;if(race)r.rank='race';if(fixed(o))r.zone='off';r.name=r.name.trim()||newName(o);r.size=E.side(o);r.at=Date.now();
    if(o.skip.length&&o.cadence!=='once')r.start=E.makeDates(o.start,o.cadence,1,o.gap,o.skip)[0];const L=E.newLeague(r);S.leagues.push(L);const msg=people.trim()?addMany(L,people):'';nw=null;go(L.id);save(L.name+' is ready. '+msg);top0()},
  seg(b){const[o,k]=b.dataset.k.split('.'),v=b.dataset.v;if(o==='ui'){ui[k]=v;render()}else if(o==='ij'){ij.rest=+v;injDlg()}else if(o==='nw'){if(k==='teams'){nw.partners=v==='rotate'?v:'fixed';if(v==='rotate'&&E.DYN.includes(nw.style))nw.style='mix';nw.size=v==='3'?3:2}else nw[k]=v;if(k==='cadence')nw.count=v==='biweekly'?6:v==='twice'?12:8;render()}else{setLeague(lg(),k,v);save()}},
  rsvp(b){const L=lg(),n=night(L),id=b.dataset.id;n.in[id]=!E.isIn(L,n,id);E.relineup(L,n);save();rePeople()},
  people:peopleDlg,refresh(){const L=lg(),n=night(L),x=E.refresh(L,n,S.players);closeDlg();save(x.stuck.length?'Updated, but '+pl(x.stuck.length,'game')+' on court still needs a sub. Tap Find a sub.':x.n?'Rounds after '+x.live+' redrawn. Games on court stay.':'Games are up to date.')},
  inj(b){const m=night(lg()).m.find(x=>x.id===b.dataset.id);ij={id:m.id,p:b.dataset.p||null,rest:1,nd:!!m.hold||!!m.nd};injDlg()},iout(b){ij.p=b.dataset.id||null;injDlg()},iin(b){doSub(b.dataset.id)},iff(b){const L=lg(),n=night(L),dy=!!n.dy;closeDlg();if(+ij.rest&&dy)n.in[ij.p]=false;if(dy)return setScore(L,ij.id,[],b.dataset.v,'Forfeit saved.');const m=n.m.find(x=>x.id===ij.id);m.g=[];m.ff=b.dataset.v;m.t=Date.now();delete m.ck;let x={n:0};if(+ij.rest){n.in[ij.p]=false;x=E.refresh(L,n,S.players)}save('Forfeit saved.'+(x.n?' '+nm(ij.p)+' is out of the later rounds.':''))},
  ihold(b){const L=lg(),n=night(L),m=n.m.find(x=>x.id===ij.id),v=+b.dataset.v;E.holdCourt(L,n,m,!!v,Date.now());if(v)m.hold=Date.now()+v*6e4;else delete m.hold;closeDlg();save(v?'Timeout started.':'Timeout ended.')},nd(){const m=night(lg()).m.find(x=>x.id===sd.id);if(m.nd)delete m.nd;else m.nd=true;closeDlg();save(m.nd?'Kept out of DUPR.':'Goes to DUPR.')},
  build(){const L=lg(),n=night(L),r=E.build(L,n,S.players);if(r.err)return toast(r.err);save(pl(r.n,'game')+' ready.'+(r.short?' Some courts have more than 5 people, so more of them sit.':'')+(r.mixed?' '+r.mixed:''));top0()},
  rebuild(){const L=lg(),n=night(L);point('Before rebuilding rounds');const r=E.build(L,n,S.players,{from:+$('#rbFrom').value,rounds:Math.max(+L.rounds,n.plan||0),style:n.dy||undefined});if(r.err)return toast(r.err);save('Rebuilt from round '+r.start+'.')},
  more(b){const L=lg(),n=night(L),p=b.dataset.v==='pool',N=+$('#addN').value||1;if(p&&!n.m.some(E.played))return toast('Enter some scores first.');const r=E.build(L,n,S.players,{from:Math.max(...E.roundsOf(n))+1,add:true,rounds:N,style:p?'ladder':'mix',regroup:p});if(r.err)return toast(r.err);save(pl(r.n,'game')+' added.')},
  addgame:gameDlg,sit(b){const L=lg();if(E.sitNext(L,night(L),b.dataset.id,b.dataset.v))save('Changed who sits. Later games even out.')},fsit(b){if(E.finalSit(lg().finals,sd.id,b.dataset.v)){save();openScore('f',sd.id)}},print(){window.print()},clear(){const n=night(lg());point('Before starting a night over');n.m=[];delete n.dy;delete n.win;delete n.ck;n.courts=null;n.status='open';save('Night cleared.')},
  pick(b){const L=lg(),n=night(L),k=b.dataset.k;if(!ui.pick){ui.pick=k;render();return toast('Now tap who to swap with.')}const e=E.swap(L,n,0,ui.pick,k);ui.pick=null;if(e){render();if(e!=='same')toast(e)}else save('Swapped.')},
  score(b){openScore('m',b.dataset.id)},fscore(b){openScore('f',b.dataset.id)},
  sw(b){sd.w=b.dataset.v;scoreDlg()},sl(b){const[h,l]=b.dataset.v.split('-').map(Number);sd.w==='a'?oneGame(h,l):oneGame(l,h)},sclear(){commit([])},sff(){commit([],sd.w)},sdel(){const n=night(lg()),m0=n.m.find(m=>m.id===sd.id);if(n.dy&&n.m.some(m=>m.r>m0.r))return toast('Later rounds were drawn from this game. Clear them first.');point('Before removing a game');n.m=n.m.filter(m=>m.id!==sd.id);closeDlg();save('Game removed.')},
  finish(){const L=lg(),n=night(L);n.m=n.m.filter(E.played);const w=E.champ(L,n);if(w)n.win=w;delete n.ck;n.status='done';ui.nid=n.id;save('Night finished.');top0()},
  nstat(b){const n=night(lg());ui.nid=n.id;n.status=b.dataset.v;delete n.win;save()},nstat2(b){lg().nights.find(n=>n.id===b.dataset.id).status=b.dataset.v;save()},
  push(b){const L=lg();E.pushBack(L,b.dataset.id)?save('Pushed back.'):toast('That night already has scores.')},ndel(b){const L=lg();L.nights=L.nights.filter(n=>n.id!==b.dataset.id);save('Night deleted.')},addnight(){E.addNight(lg());save('Night added.')},
  recap(){copy(recapText(lg(),night(lg())),'Recap copied. Paste it in your group chat.')},
  copytable(){const L=lg();copy(L.name+'\n'+seasonRows(L,ui.by==='players'?'players':undefined).filter(r=>r.rank).map(r=>`${r.rank}. ${r.name}  ${r.pts}${L.rank==='pct'?'':' pts'} (${r.wl}, ${r.d})`).join('\n'),'Standings copied.')},
  copydates(){const L=lg();copy(L.name+'\n'+E.cadenceText(L)+(L.time?', '+E.timeText(L.time):'')+(L.location?', '+L.location:'')+'\n\n'+L.nights.map(n=>E.fmt(n.date)+(n.status==='off'?': no play':'')).join('\n'),'Dates copied.')},
  async ics(){const L=lg();if(await saveFile(L.name.replace(/[^\w -]/g,'')+'.ics',E.ics(L)))toast('Calendar file saved.')},
  who(b){whoDlg(b.dataset.id)},edit(b){editDlg(b.dataset.id)},
  mrole(b){const m=E.member(lg(),b.dataset.id);if(m.sub)delete m.sub;else m.sub=true;save()},mback(b){delete E.member(lg(),b.dataset.id).gone;save()},
  mgone(b){const L=lg(),id=b.dataset.id,used=L.nights.some(n=>n.m.some(m=>m.a.concat(m.b).includes(id)));if(used)E.member(L,id).gone=true;else L.members=L.members.filter(m=>m.p!==id);L.teams.forEach(t=>{if(E.mates(t).includes(id))t.gone=true});closeDlg();save('Removed. Their results stay.')},
  addmany(b){const t=$('#paste').value;if(!t.trim())return toast('Paste or type some names first.');const m=addMany(lg(),t,b.dataset.v==='sub');$('#paste').value='';document.activeElement.blur();save(m)},
  pair(){const L=lg(),v=['pA','pB','pC'].slice(0,E.side(L)).map(k=>$('#'+k).value);if(v.some(x=>!x)||new Set(v).size<v.length)return toast('Pick '+(tri(L)?'three':'two')+' different players.');mkTeam(L,v,$('#pN').value);save('Team made.')},
  autopair(b){const L=lg(),k=E.side(L),used=new Set(L.teams.filter(t=>!t.gone).flatMap(E.mates)),v=b.dataset.v;let f=L.members.filter(m=>!m.gone&&!m.sub&&!used.has(m.p)).map(m=>m.p);if(v!=='list')f.sort((x,y)=>(P(y).rating||0)-(P(x).rating||0));
    const c=Math.floor(f.length/k),ts=v==='bal'?E.spread(f,k,c):Array.from({length:c},(_,i)=>f.slice(i*k,i*k+k)),left=f.slice(c*k);let n=0;ts.forEach(t=>{if(mkTeam(L,t))n++});save(pl(n,'team')+' made.'+(left.length?' Not on a team yet: '+left.map(nm).join(', ')+'.':''))},
  fsub(){const[r,i]=sd.id.split('-').map(Number),x=E.bracket(lg().finals)[r][i];if(x.g.length)return toast('That game already has a score. Clear it first.');ij={f:[x.a.seed,x.b.seed],p:null};fsubDlg()},fout(b){ij.p=b.dataset.id||null;ij.seed=+b.dataset.v;fsubDlg()},fin(b){doFsub(b.dataset.id)},
  tdel(b){point('Before splitting up a team');const L=lg(),t=E.teamOf(L,b.dataset.id);if(L.nights.some(n=>n.m.some(m=>m.ta===t.id||m.tb===t.id)))t.gone=true;else L.teams=L.teams.filter(x=>x!==t);save('Team split up.')},
  mkfinals(){const L=lg(),F=E.makeFinals(L,+$('#fSize').value);if(!F)return toast('Not enough players with results.');L.finals=F;save('Bracket built.')},rmfinals(){point('Before clearing the bracket');lg().finals=null;save('Bracket cleared.')},
  dupr1(b){const L=lg(),s=duprSets(L).filter(x=>x.k===b.dataset.id);if(!s.length)return toast('No scored games to save.');saveDupr(L,s)},
  duprall(){const L=lg();saveDupr(L,duprSets(L).filter(s=>!s.o.dupr||s.o.dupr.split('|')[1]!==E.stamp(s.rows)))},
  duprcopy(b){const L=lg(),s=duprSets(L).find(x=>x.k===b.dataset.id);copy(E.toCSV(L,s.rows,S.players),'CSV copied.')},
  async backup(){if(await saveFile('league night backup '+E.today()+'.json',JSON.stringify(S)))toast('Backup saved.')},
  dellg(){const id=ui.lid;point('Before deleting '+lg().name);S.leagues=S.leagues.filter(l=>l.id!==id);ui.lid=null;save('League deleted.');top0()},
  season(){const L=lg(),once=L.cadence==='once',N=E.nextSeason(L,once?E.today():E.nextDate(L.cadence,L.gap,L.nights.map(n=>n.date).sort()),S.players);N.at=Date.now();S.leagues.push(N);go(N.id);ui.tab=once?'night':'dates';delete N.cc;save(N.name+(once?' is ready. Check people in.':' created. Check the dates.'));top0()},
  tv(){ui.tv=!ui.tv;if(!ui.tv&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});render();top0()},full(){const p=document.documentElement.requestFullscreen;if(p)p.call(document.documentElement).catch(()=>toast('Full screen is blocked here.'));else toast('Full screen is not available here.')},
  shotok(){const L=lg(),n=night(L);closeDlg();save(addResults(L,n,shot,true));shot=null},bopen(b){ui.bid=b.dataset.id;render()},organizer(){mode='org';render();if(DB)connect()}
};
async function saveDupr(L,sets){
  const rows=sets.flatMap(s=>s.rows),k=+L.perFile||rows.length,parts=Math.ceil(rows.length/k),nm0=(L.name+' DUPR '+(sets.length===1?sets[0].date:E.today())).replace(/[^\w -]/g,'');
  for(let i=0;i<parts;i++)if(!await saveFile(nm0+(parts>1?' part '+(i+1)+' of '+parts:'')+'.csv',E.toCSV(L,rows.slice(i*k,(i+1)*k),S.players)))return;
  sets.forEach(s=>{const o=s.k==='finals'?L.finals:L.nights.find(n=>n.id===s.k);if(o)o.dupr=E.today()+'|'+E.stamp(s.rows)});save(pl(parts,'file')+' saved. Upload to DUPR next.',true);
}
document.addEventListener('click',e=>{
  if(e.target===$('#dlg'))return closeDlg();
  const b=e.target.closest('[data-a]');if(!b||b.disabled)return;
  if(b.dataset.c&&!b.dataset.sure){const t=b.innerHTML;b.dataset.sure=1;b.textContent=b.dataset.c;setTimeout(()=>{if(b.isConnected){delete b.dataset.sure;b.innerHTML=t}},4000);return}
  const f=A[b.dataset.a];if(f)f(b);
});
document.addEventListener('submit',e=>{
  e.preventDefault();const f=e.target,k=f.dataset.f,L=lg();
  if(k==='walkin'){const v=$('#walk').value.trim();if(!v)return;const o=E.parsePeople(v)[0];if(!o)return toast('Type a full name.');const n=night(L),p=E.findPerson(S.players.filter(x=>E.member(L,x.id)),o.name)||addPerson(o);join(L,p.id,true);n.in[p.id]=true;$('#walk').value='';save(p.name+' is in.');rePeople()}
  if(k==='isub'){const o=E.parsePeople($('#ijn').value)[0];if(!o)return toast('Type a full name.');const p=E.findPerson(S.players.filter(x=>E.member(L,x.id)),o.name)||addPerson(o);join(L,p.id,true);ij.f?doFsub(p.id):doSub(p.id)}
  if(k==='score'){const a=$('#sA').value,b=$('#sB').value;if(a===''||b==='')return toast('Enter both scores.');oneGame(+a,+b)}
  if(k==='edit'){const p=P(f.dataset.id),d=$('#e-d').value.trim().toUpperCase(),o=d&&S.players.find(x=>x!==p&&x.dupr===d);if(o)return toast(o.name+' already has that DUPR ID.');p.name=$('#e-n').value.trim()||p.name;p.dupr=d;p.rating=+$('#e-r').value||null;closeDlg();save('Player saved.')}
  if(k==='game'){const n=night(L),v=Array.from({length:fixed(L)?2:2*E.side(L)},(_,i)=>i).map(i=>$('#ag'+i).value);if(v.some(x=>!x)||new Set(v).size<v.length)return toast('Pick '+(fixed(L)?'two different teams.':'four different players.'));
    const T=i=>E.teamOf(L,v[i]),line=t=>E.lineup(L,n,t)||E.mates(t),h=v.length/2,a=fixed(L)?line(T(0)):v.slice(0,h),b=fixed(L)?line(T(1)):v.slice(h);let r=1;while(n.m.some(m=>m.r===r&&(E.played(m)||m.a.concat(m.b).some(x=>a.concat(b).includes(x)))))r++;
    const m={id:E.uid('m'),r,ct:+$('#agc').value||1,a,b,g:[]};if(fixed(L)){m.ta=v[0];m.tb=v[1]}n.m.push(m);if(tri(L))E.seat(L,n);closeDlg();save('Game added to round '+r+'.')}
});
document.addEventListener('change',e=>{
  const t=e.target,d=t.dataset,L=lg(),file=t.files&&t.files[0];
  if(d.nw){nw[d.nw]=t.type==='checkbox'?(d.nw==='zone'?t.checked?'sep':'off':t.checked):t.type==='number'?E.clamp(+t.value||1,1,60):t.value;if(d.nw==='start'&&!E.isISO(t.value))nw.start=E.today();if(d.nw!=='people'&&d.nw!=='name')nw.skip=['start','count','gap'].includes(d.nw)&&d.nw!=='count'?[]:nw.skip;setTimeout(render)}
  else if(d.l){setLeague(L,d.l,t.type==='checkbox'?t.checked:t.value);setTimeout(save)}
  else if(d.sub){const n=night(L),[tid,p]=d.sub.split('|');n.subs=n.subs||{};const s=n.subs[tid]=n.subs[tid]||{};if(t.value){s[p]=t.value;n.in[t.value]=true}else delete s[p];const k=E.relineup(L,n);save(t.value?nm(t.value)+' is in for '+nm(p)+'.'+(k?' '+pl(k,'game')+' updated.':''):'');rePeople()}
  else if('ij' in d)ij.nd=t.checked;
  else if(d.date){const n=L.nights.find(x=>x.id===d.date);if(E.isISO(t.value)){n.date=t.value;L.nights.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);save('Date moved.')}}
  else if('fdate' in d){if(E.isISO(t.value)){L.finals.date=t.value;save()}}
  else if(d.dupr){const v=t.value.trim().toUpperCase(),o=S.players.find(x=>x.dupr&&x.dupr===v);if(o)return toast(o.name+' already has that DUPR ID.');P(d.dupr).dupr=v;setTimeout(save)}
  else if('known' in d){if(t.value){join(L,t.value);save(nm(t.value)+' added.')}}
  else if(t.id==='fOpen'&&file)openFile(file);
  else if(t.id==='fPeople'&&file)file.text().then(x=>save(addMany(L,x)));
  else if(t.id==='fRes'&&file)file.text().then(x=>{const ms=/playera1/i.test(x.slice(0,400))?E.parseMatches(x):[];if(!ms.length)return toast('That isn\'t a DUPR match CSV.');save(addResults(L,night(L),ms))});
  else if(t.id==='fShot'&&file)readShot([...t.files]);
  if(t.type==='file')t.value='';
});
document.addEventListener('input',e=>{const t=e.target;if(t.id==='me'){ui.me=t.value;render()}else if(t.dataset.nw==='people'||t.dataset.nw==='name')nw[t.dataset.nw]=t.value});
document.addEventListener('focusout',()=>{if(pendingRender)setTimeout(()=>{if(pendingRender)softRender()},50)});
/* If the page is republished while open, put the organizer back where they were. */
const hot=inClaude&&claude.hot;
const boot=d=>{if(d&&d.ui)Object.assign(ui,d.ui);if(d&&d.nw)nw=d.nw;if(ui.view==='new'&&!nw)ui.view=null;ui.pick=null;render();if(d&&d.text)Object.keys(d.text).forEach(k=>{const f=document.getElementById(k);if(f)f.value=d.text[k]});connect()};
if(hot&&hot.snapshot)hot.snapshot(()=>({ui,nw,text:Object.fromEntries(['paste','walk'].map(i=>[i,($('#'+i)||{}).value]).filter(x=>x[1]))}));
if(hot&&hot.ready)hot.ready(boot);else boot(hot&&hot.data);
}
