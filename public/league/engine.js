'use strict';
/* League engine: dates, night generators, ladder movement, standings, finals, DUPR CSV, importers.
   No DOM in here, so tests/league.test.js can run it in Node. A "unit" is a player id (rotating
   partners) or a team id (fixed partners). */
const E=(()=>{
const uid=p=>p+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-4);
const K=(a,b)=>a<b?a+'|'+b:b+'|'+a;
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

/* ---------- dates: plain YYYY-MM-DD strings, always the local calendar day ---------- */
const pad=n=>String(n).padStart(2,'0');
const isoOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>isoOf(new Date());
const isISO=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!isNaN(Date.parse(s+'T00:00:00Z'));
const addDays=(iso,n)=>new Date(Date.parse(iso+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
const dow=iso=>new Date(iso+'T00:00:00Z').getUTCDay();
const fmt=(iso,o)=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-US',Object.assign({timeZone:'UTC',weekday:'short',month:'short',day:'numeric'},o));
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const CADENCE={weekly:'Every week',biweekly:'Every 2 weeks',twice:'Twice a week',once:'One day'};
/* The date that follows `dates` on this cadence. `gap` = days from the first weekday to the second (twice a week). */
function nextDate(cadence,gap,dates){
  const n=dates.length,last=dates[n-1];
  if(cadence==='twice')return n>1?addDays(dates[n-2],7):addDays(last,clamp(gap||2,1,6));
  return addDays(last,cadence==='biweekly'?14:cadence==='once'?1:7);
}
function makeDates(start,cadence,count,gap,skip){
  const all=[start],bad=new Set(skip||[]);let guard=0;
  while(all.filter(d=>!bad.has(d)).length<count&&guard++<400)all.push(nextDate(cadence,gap,all));
  return all.filter(d=>!bad.has(d)).slice(0,count);
}
function cadenceText(L){
  const d=isISO(L.start)?L.start:null,a=d&&DAYS[dow(d)];
  const t=!d?CADENCE[L.cadence]:L.cadence==='weekly'?'Every '+a:L.cadence==='biweekly'?'Every other '+a:L.cadence==='twice'?a+'s and '+DAYS[dow(addDays(d,clamp(L.gap||2,1,6)))]+'s':fmt(d,{weekday:'long',month:'long'});
  return side(L)===3?'3v3, '+t.replace(/^Every/,'every'):t;
}
const timeText=t=>{const m=/^(\d{1,2}):(\d{2})$/.exec(t||'');if(!m)return '';const h=+m[1];return (h%12||12)+(m[2]==='00'?'':':'+m[2])+(h<12?' AM':' PM')};

/* ---------- league and night records ---------- */
const DEF={name:'New league',cadence:'weekly',gap:2,start:'',time:'18:30',mins:120,location:'',courts:4,size:2,partners:'rotate',style:'mix',rounds:7,poolSize:4,move:1,
  playTo:11,winBy:2,bo:1,scoreType:'SIDEOUT',duprName:'',rank:'pts',raceTo:50,end:'score',rmin:10,hc:false,zone:'off',zoneMix:2,zoneCts:1,link:'',ci:false,pw:2,pl:1,pa:0,drop:0,seed:[],members:[],teams:[],finals:null,nights:[]};
const newNight=date=>({id:uid('n'),date,status:'open',in:{},subs:{},m:[],courts:null,note:'',dupr:''});
function newLeague(o){
  const L=Object.assign(JSON.parse(JSON.stringify(DEF)),{id:uid('l')},o);
  if(!isISO(L.start))L.start=today();
  L.nights=makeDates(L.start,L.cadence,L.cadence==='once'?1:clamp(o.count||8,1,60),L.gap,o.skip).map(newNight);
  delete L.count;delete L.skip;return L;
}
const played=m=>!!m.ff||!!(m.g&&m.g.length);
const held=n=>n.status!=='off'&&n.m.some(played);
const isOver=n=>n.status!=='open';
/* The night to open: tonight if there is one, else the oldest unfinished night with games in it, else the next one coming. */
function currentNight(L,day){
  day=day||today();const ns=L.nights;
  return ns.find(n=>n.date===day&&n.status!=='off')||ns.find(n=>n.status==='open'&&n.m.length)||ns.find(n=>n.status==='open'&&n.date>=day)||ns.find(n=>n.status==='open')||ns[ns.length-1]||null;
}
/* Holiday or rain-out: this night and every later unplayed night slide one slot. */
function pushBack(L,id){
  const i=L.nights.findIndex(n=>n.id===id);if(i<0)return false;
  const idx=[];for(let j=i;j<L.nights.length;j++)if(L.nights[j].status==='open'&&!L.nights[j].m.some(played))idx.push(j);
  if(!idx.length||idx[0]!==i)return false;
  const ds=idx.map(j=>L.nights[j].date),before=L.nights.slice(0,i).map(n=>n.date);
  ds.push(nextDate(L.cadence,L.gap,before.concat(ds)));
  idx.forEach((j,k)=>{L.nights[j].date=ds[k+1]});return true;
}
/* After the rhythm or start date changes: re-date nights that have not been played. */
function redate(L){
  const lock=L.nights.filter(n=>n.status!=='open'||n.m.some(played)),free=L.nights.filter(n=>!lock.includes(n));
  const ds=lock.map(n=>n.date).sort();
  free.forEach((n,i)=>{n.date=ds.length?nextDate(L.cadence,L.gap,ds):L.start;ds.push(n.date)});
  L.nights.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}
function addNight(L){const ds=L.nights.map(n=>n.date).sort();const n=newNight(ds.length?nextDate(L.cadence,L.gap,ds):L.start);L.nights.push(n);return n}
const nightNo=(L,n)=>L.nights.filter(x=>x.status!=='off').indexOf(n)+1;

/* ---------- who is here ---------- */
const member=(L,p)=>L.members.find(m=>m.p===p);
const isIn=(L,n,p)=>{const m=member(L,p);if(!m||m.gone)return false;return p in n.in?!!n.in[p]:!m.sub};
const teamOf=(L,id)=>L.teams.find(t=>t.id===id);
/* Players on a team. In 3v3 a team has a third player `c`: two play at a time and the third rotates in, so every game is doubles. */
const side=L=>+L.size===3&&L.partners==='fixed'?3:2;
const mates=t=>[t.a,t.b,t.c].filter(Boolean);
/* n teams of k from people sorted best first, spread so the teams come out even */
const spread=(ids,k,n)=>Array.from({length:n},(_,i)=>k===3?[ids[i],ids[2*n-1-i],ids[2*n+i]]:[ids[i],ids[2*n-1-i]]);
/* Who a team has tonight, with substitutes applied. */
function avail(L,n,t){const s=(n.subs||{})[t.id]||{};return[...new Set(mates(t).map(p=>s[p]||(isIn(L,n,p)?p:null)).filter(Boolean))]}
/* The same, or null if the team can't play. Two is enough, so a team of three plays on when one is missing. */
const lineup=(L,n,t)=>{const l=avail(L,n,t);return l.length>1?l:null};
const units=(L,n)=>L.partners==='fixed'?L.teams.filter(t=>!t.gone&&lineup(L,n,t)).map(t=>t.id):L.members.filter(m=>isIn(L,n,m.p)).map(m=>m.p);
const ratingMap=(L,players)=>{const r={};players.forEach(p=>{r[p.id]=+p.rating||0});
  L.teams.forEach(t=>{const v=mates(t).map(x=>r[x]).filter(Boolean);r[t.id]=v.length?v.reduce((x,y)=>x+y,0)/v.length:0});return r};

/* ---------- history: how often people have already met ---------- */
function meetings(L,skipId){
  const pc={},oc={},add=(o,k)=>{o[k]=(o[k]||0)+1};
  L.nights.forEach(n=>{if(n.id===skipId||n.status==='off')return;n.m.forEach(m=>{if(!played(m))return;count(L,m,pc,oc,add)})});
  return{pc,oc};
}
function count(L,m,pc,oc,add){
  if(L.partners==='fixed'){if(m.ta&&m.tb)add(oc,K(m.ta,m.tb));return}
  [m.a,m.b].forEach(x=>x.forEach((p,i)=>x.slice(i+1).forEach(q=>add(pc,K(p,q)))));m.a.forEach(x=>m.b.forEach(y=>add(oc,K(x,y))));
}
/* ---------- generator: fewest repeat partners and opponents, sit-outs shared evenly ----------
   Plans several whole nights and keeps the best one. Repeats tonight cost far more than repeats from earlier nights.
   Whoever sat last round plays next, then whoever has the fewest games, so nobody sits twice in a row unless more people sit than play.
   `pre` = {pc,oc,gp,sat} already locked in tonight; sat = who sat the round before this plan starts. */
function planMix(ids,rounds,courts,size,hist,rating,pre,tries){
  const N=ids.length,mc=Math.min(courts,Math.floor(N/size));if(mc<1||rounds<1)return[];
  pre=pre||{pc:{},oc:{},gp:{}};
  const at=(o,i,j)=>(o&&o[K(ids[i],ids[j])])||0,k=mc*size,fixed=size===2,h=size/2;/* size = 2 teams, or 4 or 6 players; h = players on a side */
  const P0=new Float64Array(N*N),O0=new Float64Array(N*N);
  for(let i=0;i<N;i++)for(let j=0;j<N;j++)if(i!==j){P0[i*N+j]=60*at(pre.pc,i,j)+14*at(hist.pc,i,j);O0[i*N+j]=(fixed?60:12)*at(pre.oc,i,j)+(fixed?14:3)*at(hist.oc,i,j)}
  const R=ids.map(i=>rating[i]||0),known=R.filter(Boolean),avg=known.length?known.reduce((a,b)=>a+b,0)/known.length:0;R.forEach((r,i)=>{if(!r)R[i]=avg});
  let best=null,bestC=Infinity;tries=tries||(N>28?6:14);
  for(let t=0;t<tries;t++){
    const P=P0.slice(),O=O0.slice(),gp=ids.map(i=>pre.gp[i]||0),out=[];let total=0,sat=new Set(ids.map((_,i)=>i).filter(i=>pre.sat&&pre.sat.has(ids[i])));
    const mcost=fixed?(s,i)=>O[s[i]*N+s[i+1]]+Math.abs(R[s[i]]-R[s[i+1]])*.5
      :(s,i)=>{let c=0,d=0;for(let x=0;x<size;x++){const p=s[i+x]*N;d+=x<h?R[s[i+x]]:-R[s[i+x]];for(let y=x+1;y<size;y++)c+=(x<h)===(y<h)?P[p+s[i+y]]:O[p+s[i+y]]}return c+Math.abs(d)*3};
    for(let r=0;r<rounds;r++){
      const order=shuffle(ids.map((_,i)=>i)).sort((x,y)=>(sat.has(y)?1:0)-(sat.has(x)?1:0)||gp[x]-gp[y]),play=order.slice(0,k);
      sat=new Set(order.slice(k));
      let rb=null,rc=Infinity;
      const climb=s=>{
        const c=[];let sum=0;for(let i=0;i<k;i+=size)sum+=c[i/size]=mcost(s,i);
        for(let it=0;it<k*45&&sum>0;it++){
          const x=Math.floor(Math.random()*k),y=Math.floor(Math.random()*k);if(x===y)continue;
          const gx=Math.floor(x/size),gy=Math.floor(y/size);[s[x],s[y]]=[s[y],s[x]];
          const nx=mcost(s,gx*size),ny=gx===gy?0:mcost(s,gy*size),d=nx+ny-c[gx]-(gx===gy?0:c[gy]);
          if(d<=0){c[gx]=nx;if(gx!==gy)c[gy]=ny;sum+=d}else[s[x],s[y]]=[s[y],s[x]];
        }
        if(sum<rc){rc=sum;rb=s.slice()}
      };
      for(let q=0;q<4;q++)climb(shuffle(play));
      if(fixed){/* circle-method rounds always hold a repeat-free answer when one exists for this group */
        circle(play.slice().sort((x,y)=>x-y)).forEach(rd=>{if(rd.length*2!==k)return;const s=rd.flat();let c=0;for(let i=0;i<k;i+=2)c+=mcost(s,i);if(c<rc-1e-9){rc=c;rb=s}})}
      total+=rc;
      const ms=[];
      for(let i=0;i<k;i+=size){const g=rb.slice(i,i+size);ms.push(g.map(x=>ids[x]));g.forEach(x=>gp[x]++);
        const bump=(M,x,y,v)=>{M[x*N+y]+=v;M[y*N+x]+=v};
        if(fixed)bump(O,g[0],g[1],60);else for(let x=0;x<size;x++)for(let y=x+1;y<size;y++)(x<h)===(y<h)?bump(P,g[x],g[y],60):bump(O,g[x],g[y],12)}
      out.push(ms);
    }
    const mx=Math.max(...gp),mn=Math.min(...gp);total+=(mx-mn>1?500*(mx-mn-1):0);
    if(total<bestC){bestC=total;best=out}
  }
  return best;
}
/* Circle method: everyone meets everyone once. Returns rounds of pairs. */
function circle(ids){
  const a=ids.slice();if(a.length%2)a.push(null);const n=a.length,out=[];
  for(let r=0;r<n-1;r++){const ps=[];for(let i=0;i<n/2;i++){const x=a[i],y=a[n-1-i];if(x!==null&&y!==null)ps.push([x,y])}out.push(ps);a.splice(1,0,a.pop())}
  return out;
}
/* ---------- ladder: groups by rank, winners move up, others move down ---------- */
function groupSizes(n,fixed,L){
  if(fixed){const s=clamp(+L.poolSize||4,3,8),g=Math.max(1,Math.min(Math.round(n/s),Math.floor(n/3)));return split(n,g)}
  return split(n,Math.max(1,Math.floor(n/(2*side(L)))));
}
const split=(n,g)=>{const b=Math.floor(n/g),x=n%g;return Array.from({length:g},(_,i)=>b+(i>=g-x?1:0))};
const cut=(list,sizes)=>{let p=0;return sizes.map(s=>list.slice(p,p+=s))};
const matchUnits=(L,m)=>L.partners==='fixed'?[[m.ta],[m.tb]]:[m.a,m.b];
/* Rank a group on one night: win rate, then point difference per game, then points. */
function rankGroup(L,n,ids){
  const T=tally(L,[n]),v=id=>T[id]||{g:0,w:0,pf:0,pa:0};
  return ids.slice().sort((x,y)=>{const a=v(x),b=v(y),p=o=>o.g?(o.w+(o.t||0)/2)/o.g:-1,d=o=>o.g?(o.pf-o.pa)/o.g:-99;return p(b)-p(a)||d(b)-d(a)||b.pf-a.pf||ids.indexOf(x)-ids.indexOf(y)});
}
/* New court groups after a ladder night: the top `move` of each court swap with the bottom `move` of the court above. */
function moved(L,n){
  const cs=n.courts.map(c=>rankGroup(L,n,c)),k=cs.slice(1).map((c,i)=>Math.min(clamp(+L.move||1,1,3),Math.floor(c.length/2),Math.floor(cs[i].length/2)));
  return cs.map((c,i)=>{const up=i?k[i-1]:0,dn=i<k.length?k[i]:0;
    return [].concat(up?cs[i-1].slice(-up):[],c.slice(up,c.length-dn),dn?cs[i+1].slice(0,dn):[])});
}
/* The ladder order before night `n`. Anyone who misses a night keeps their place. */
function ladderOrder(L,n,rating){
  const all=L.partners==='fixed'?L.teams.filter(t=>!t.gone).map(t=>t.id):L.members.filter(m=>!m.gone).map(m=>m.p);
  const base=all.slice().sort((x,y)=>{const a=L.seed.indexOf(x),b=L.seed.indexOf(y);return a>=0&&b>=0?a-b:a>=0?-1:b>=0?1:(rating[y]||0)-(rating[x]||0)});
  let ord=base;
  for(const x of L.nights){
    if(n&&x.id===n.id)break;
    if(x.status==='off'||!x.courts||!held(x))continue;
    const seq=moved(L,x).flat().filter(id=>ord.includes(id)),set=new Set(seq);let i=0;
    ord=ord.map(id=>set.has(id)?seq[i++]:id);
  }
  return ord;
}
/* Every group plays every round, so no court goes idle. `off` = rounds already played, `sat` = who sat last round. */
function groupRounds(L,g,rounds,rating,hist,sat,off){
  sat=sat||new Set();off=off||0;
  if(L.partners==='fixed'){const c=circle(g);return Array.from({length:rounds},(_,i)=>c[(i+off)%c.length])}
  if(g.length===4){const[a,b,c,d]=g,s=[[a,d,b,c],[a,c,b,d],[a,b,c,d]];return Array.from({length:rounds},(_,i)=>[s[(i+off)%3]])}
  if(g.length===5){const base=[4,2,0,3,1],at=Math.max(0,base.map((_,i)=>base[(i+off)%5]).findIndex(s=>!sat.has(g[s])))+off;
    return Array.from({length:rounds},(_,i)=>{const s=base[(i+at)%5];return[[1,4,2,3].map(d=>g[(s+d)%5])]})}
  return planMix(g,rounds,1,4,hist,rating,{pc:{},oc:{},gp:{},sat},8);
}

/* ---------- rivalry and knockout nights: fixed teams, one round at a time, drawn from the results so far ---------- */
const DYN=['rival','single','double'];
const losses=(n,id)=>n.m.filter(m=>played(m)&&(m.ta===id||m.tb===id)&&result(m).w&&m['t'+result(m).w]!==id).length;
const knock=n=>n.dy==='single'?1:n.dy==='double'?2:0;
/* Teams still in a knockout. */
const alive=(L,n)=>units(L,n).filter(i=>!knock(n)||losses(n,i)<knock(n));
const champ=(L,n)=>{if(!knock(n)||!n.m.length||!n.m.every(played))return null;const a=alive(L,n);return a.length===1?a[0]:null};
/* Whoever sat last round plays, then whoever has played least. Then: rivalry pairs similar records without rematches,
   double knockout keeps unbeaten teams apart from teams with a loss where it can. */
function pairUp(L,n,ids,keep,courts,style){
  const rec={},met={},max=style==='single'?1:style==='double'?2:99,lastR=Math.max(0,...keep.map(m=>m.r));ids.forEach(i=>{rec[i]={g:0,w:0,l:0,on:0}});
  keep.filter(played).forEach(m=>{const w=result(m).w;met[K(m.ta,m.tb)]=(met[K(m.ta,m.tb)]||0)+1;['a','b'].forEach(s=>{const o=rec[m['t'+s]];if(!o)return;o.g++;if(w===s)o.w++;else if(w)o.l++;if(m.r===lastR)o.on=1})});
  let q=shuffle(ids.filter(i=>rec[i].l<max)).sort((x,y)=>rec[x].on-rec[y].on||rec[x].g-rec[y].g);q=q.slice(0,Math.min(courts,Math.floor(q.length/2))*2);
  const cost=(x,y)=>12*(met[K(x,y)]||0)+(style==='rival'?8*Math.abs(rec[x].w-rec[y].w):100*Math.abs(rec[x].l-rec[y].l));let best=[],bc=Infinity;
  for(let t=0;t<120&&bc>0;t++){const a=shuffle(q),ps=[];let c=0;while(a.length){const x=a.shift();let j=0;a.forEach((y,i)=>{if(cost(x,y)<cost(x,a[j]))j=i});const y=a.splice(j,1)[0];c+=cost(x,y);ps.push([x,y])}if(c<bc){bc=c;best=ps}}
  return best;
}
/* Once a round is fully scored: is there another one to draw? */
const canDraw=(L,n)=>!!n.dy&&n.status==='open'&&n.m.length>0&&n.m.every(played)&&(knock(n)?alive(L,n).length>1:Math.max(...n.m.map(m=>m.r))<(+L.rounds||1));
const drawNext=(L,n,players)=>canDraw(L,n)?build(L,n,players,{from:Math.max(...n.m.map(m=>m.r))+1,add:true,rounds:1,style:n.dy}):null;

/* ---------- courts for new players ---------- */
const zoneOn=L=>L.partners!=='fixed'&&(L.zone==='sep'||L.zone==='mix');
/* Splits who is here into new and experienced, or null if either group can't fill a court. */
function zones(L,n,courts){
  if(!zoneOn(L)||courts<2)return null;const ids=units(L,n),nu=ids.filter(i=>(member(L,i)||{}).nu),old=ids.filter(i=>!nu.includes(i));
  if(nu.length<4||old.length<4)return null;return{nu,old,c:clamp(Math.min(+L.zoneCts||1,Math.floor(nu.length/4)),1,courts-1)};
}

/* ---------- head starts: some games begin 3-0 or 6-0, shared so everyone is ahead about as often as behind ---------- */
function heads(L,n,fresh){
  if(!fresh.length)return;const C={},N={},at=p=>C[p]||(C[p]=[0,0,0]),V=(+L.playTo||11)<10?[-3,0,3]:[-6,-3,0,3,6];
  const put=(m,v,d)=>['a','b'].forEach(s=>m[s].forEach(p=>{const x=s==='a'?v:-v;at(p)[x<0?0:x?2:1]+=d;N[p]=(N[p]||0)+x*d}));
  const val=m=>m.h?m.h[0]-m.h[1]:0;n.m.forEach(m=>put(m,val(m),1));
  const T={};Object.keys(C).forEach(p=>{T[p]=C[p][0]+C[p][1]+C[p][2]});
  const cost=m=>m.a.concat(m.b).reduce((t,p)=>{const c=C[p],a=Math.floor((T[p]+1)/3),z=T[p]-2*a;return t+20*((c[0]-a)**2+(c[1]-z)**2+(c[2]-a)**2)+N[p]**2},0);
  const v=fresh.map(()=>0),steps=Math.max(4000,fresh.length*250);
  for(let k=0;k<steps;k++){const i=Math.floor(Math.random()*fresh.length),m=fresh[i],o=v[i],x=V[Math.floor(Math.random()*V.length)];if(x===o)continue;
    const was=cost(m);put(m,o,-1);put(m,x,1);const d=cost(m)-was;if(d<=0||Math.random()<Math.exp(-d/(.01+40*(1-k/steps)**2)))v[i]=x;else{put(m,x,-1);put(m,o,1)}}
  fresh.forEach((m,i)=>{m.h=[Math.max(0,v[i]),Math.max(0,-v[i])]});
}

/* ---------- round clock. n.ck = {r, end} running or {r, left} paused. A court on an injury timeout keeps its own m.ck. ---------- */
const curRound=n=>{const r=n.m.filter(m=>!played(m)).map(m=>m.r);return r.length?Math.min(...r):0};
const secs=(c,now)=>c.end?Math.max(0,Math.ceil((c.end-now)/1000)):c.left;
function clock(L,n,now){const r=curRound(n),c=n.ck&&n.ck.r===r?n.ck:null;return{r,run:!!(c&&c.end),end:c&&c.end||0,left:c?secs(c,now):(+L.rmin||10)*60,on:!!c}}
/* The clock for one court, or null when its round isn't the one being timed. */
function courtClock(L,n,m,now){const c=clock(L,n,now);if(played(m)||m.r!==c.r||!c.on)return null;return m.ck?{run:!!m.ck.end,end:m.ck.end||0,left:secs(m.ck,now),own:true}:c}
function setClock(L,n,cmd,now){
  const c=clock(L,n,now),own=n.m.filter(m=>m.ck&&!played(m));if(!c.r)return;
  if(cmd==='start'){n.ck={r:c.r,end:now+(c.left||(+L.rmin||10)*60)*1000};own.forEach(m=>{if(!m.hold&&!m.ck.end)m.ck={end:now+m.ck.left*1000}})}
  if(cmd==='pause'){n.ck={r:c.r,left:c.left};own.forEach(m=>{m.ck={left:secs(m.ck,now)}})}
  if(cmd==='add')n.ck=c.run&&c.left?{r:c.r,end:c.end+6e4}:c.run?{r:c.r,end:now+6e4}:{r:c.r,left:c.left+60};
  if(cmd==='reset'){delete n.ck;own.forEach(m=>{delete m.ck})}
}
/* Stops or restarts one court while the others play on. */
function holdCourt(L,n,m,on,now){const c=courtClock(L,n,m,now);if(L.end!=='timed'||!c)return;if(on)m.ck={left:c.left};else if(m.ck)m.ck=clock(L,n,now).run?{end:now+c.left*1000}:{left:c.left}}

/* How evenly the night is shared: games, sit-outs, sitting twice running, head starts, repeat partners. */
function audit(L,n){
  const rs=roundsOf(n),T={},pc={};units(L,n).forEach(u=>{T[u]={id:u,g:0,sat:0,twice:0,up:0,dn:0,last:false}});
  rs.forEach(r=>{const ms=n.m.filter(m=>m.r===r),on=new Set(ms.flatMap(m=>matchUnits(L,m).flat()));
    Object.values(T).forEach(t=>{if(knock(n)&&!on.has(t.id)&&n.m.filter(m=>m.r<r&&played(m)&&(m.ta===t.id||m.tb===t.id)&&result(m).w&&m['t'+result(m).w]!==t.id).length>=knock(n))return;
      if(on.has(t.id)){t.g++;t.last=false}else{t.sat++;if(t.last)t.twice++;t.last=true}});
    ms.forEach(m=>{matchUnits(L,m).forEach((us,i)=>us.forEach(u=>{if(T[u]&&m.h){if(m.h[i]>m.h[1-i])T[u].up++;if(m.h[i]<m.h[1-i])T[u].dn++}}));if(L.partners!=='fixed')[m.a,m.b].forEach(x=>{const k=K(x[0],x[1]);pc[k]=(pc[k]||0)+1})})});
  return{rows:Object.values(T).sort((a,b)=>b.g-a.g),repeats:Object.values(pc).reduce((t,v)=>t+v-1,0)};
}

/* ---------- build a night ---------- */
function mk(L,n,r,ct,u,grp){
  const o={id:uid('m'),r,ct,a:[],b:[],g:[]};if(grp)o.grp=grp;
  if(L.partners==='fixed'){o.ta=u[0];o.tb=u[1];o.a=lineup(L,n,teamOf(L,u[0]));o.b=lineup(L,n,teamOf(L,u[1]))}else{const h=u.length/2;o.a=u.slice(0,h);o.b=u.slice(h)}
  return o;
}
/* Builds rounds from `from` on. Earlier rounds, and anything already scored, are never touched.
   opt.style overrides the league style; opt.rounds is how many rounds to build. Returns {n} or {err}. */
function build(L,n,players,opt){
  opt=opt||{};const style=opt.style||L.style,fixed=L.partners==='fixed',size=fixed?2:2*side(L),ids=units(L,n),rating=ratingMap(L,players);
  if(ids.length<size)return{err:fixed?'Need at least 2 full teams checked in.':'Need at least '+size+' players checked in.'};
  const from=opt.from||1,keep=n.m.filter(m=>m.r<from||played(m)),hist=meetings(L,n.id);
  const start=Math.max(from,...keep.map(m=>m.r+1)),total=clamp(opt.rounds||L.rounds,1,30),R=opt.add?total:Math.max(1,total-(start-1)),courts=clamp(+L.courts||1,1,40);
  const last=keep.filter(m=>m.r===start-1).flatMap(m=>matchUnits(L,m).flat()),sat=new Set(last.length?ids.filter(i=>!last.includes(i)):[]);
  let ms=[],groups=null,mixed='';
  if(DYN.includes(style)&&fixed){
    const ps=pairUp(L,n,ids,keep,courts,style);if(!ps.length)return{err:'There is nobody left to pair up.'};
    ps.forEach((u,c)=>ms.push(mk(L,n,start,c+1,u)));n.dy=style;
  }else if(style==='ladder'){
    let gs;
    if(opt.regroup)gs=cut(tonightOrder(L,n).filter(i=>ids.includes(i)).concat(ids.filter(i=>!n.m.some(m=>played(m)&&matchUnits(L,m).flat().includes(i)))),groupSizes(ids.length,fixed,L));
    else if(keep.length&&n.courts){/* late arrivals join the smallest court, a court left too small folds into its neighbour */
      gs=n.courts.map(c=>c.filter(i=>ids.includes(i)));const seen=new Set(gs.flat());
      ids.filter(i=>!seen.has(i)).forEach(i=>gs.reduce((x,y)=>y.length<x.length?y:x).push(i));
      const min=size;for(let i=gs.length-1;i>=0&&gs.length>1;i--)if(gs[i].length<min){const g=gs.splice(i,1)[0],j=Math.max(0,i-1);gs[j]=gs[j].concat(g)}
      if(!fixed)gs=gs.flatMap(g=>g.length>=2*size?cut(g,split(g.length,Math.floor(g.length/size))):[g]);
    }else{const o=ladderOrder(L,n,rating).filter(i=>ids.includes(i));gs=cut(o,groupSizes(o.length,fixed,L))}
    groups=gs;
    const rs=gs.map(g=>groupRounds(L,g,R,rating,hist,sat,start-1)),len=Math.max(...rs.map(r=>r.length));
    for(let r=0;r<len;r++){let slot=0;gs.forEach((g,gi)=>{(rs[gi][r]||[]).forEach(u=>{ms.push(mk(L,n,start+r,fixed?slot%courts+1:gi%courts+1,u,gi+1));slot++})})}
  }else{
    const plan=(list,rounds,cts,off,at,z)=>{
      const pc={},oc={},gp={},add=(o,k)=>{o[k]=(o[k]||0)+1},done=keep.concat(ms);
      done.forEach(m=>{count(L,m,pc,oc,add);matchUnits(L,m).flat().forEach(i=>add(gp,i))});
      const now=list.map(i=>gp[i]||0),lo=Math.min(...now.filter(x=>x>0),Infinity);
      if(lo<Infinity)list.forEach(i=>{if(!gp[i])gp[i]=lo});/* a late arrival starts level instead of playing every round to catch up */
      const before=done.filter(m=>m.r===at-1).flatMap(m=>matchUnits(L,m).flat()),sat=new Set(before.length?list.filter(i=>!before.includes(i)):[]);
      planMix(list,rounds,cts,size,hist,rating,{pc,oc,gp,sat}).forEach((rd,r)=>rd.forEach((u,c)=>{const m=mk(L,n,at+r,off+c+1,u);if(z)m.z=z;ms.push(m)}));
    };
    const z=zones(L,n,courts);
    if(!z){plan(ids,R,courts,0,start);if(zoneOn(L))mixed='Not enough new or experienced players to split the courts, so everyone is mixed.'}
    else{const a=L.zone==='mix'?clamp((+L.zoneMix||0)-(start-1),0,R):0;if(a)plan(ids,a,courts,0,start);
      if(R>a){plan(z.nu,R-a,z.c,0,start+a,'n');plan(z.old,R-a,courts-z.c,z.c,start+a,'e')}}
  }
  n.m=keep.concat(ms);
  if(style==='ladder'){if(!opt.regroup)n.courts=groups}else if(!keep.length)n.courts=null;
  if(opt.regroup)n.courts=null;/* re-pooled nights rank on the whole night, not on courts */
  if(side(L)===3)seat(L,n);
  if(L.hc)heads(L,n,ms);
  n.plan=Math.max(0,...n.m.map(m=>m.r));
  return{n:ms.length,start,mixed,short:style==='ladder'&&!fixed&&groups.some(g=>g.length>5)};
}
const roundsOf=n=>[...new Set(n.m.map(m=>m.r))].sort((a,b)=>a-b);
const sitting=(L,n,r)=>{const on=new Set(n.m.filter(m=>m.r===r).flatMap(m=>matchUnits(L,m).flat()));return units(L,n).filter(i=>!on.has(i)&&!(knock(n)&&n.m.filter(m=>m.r<r&&played(m)&&(m.ta===i||m.tb===i)&&result(m).w&&m['t'+result(m).w]!==i).length>=knock(n)))};
/* What each court should be playing now, and who still has to finish somewhere else first. */
function floor(L,n){
  const left=n.m.filter(m=>!played(m)).sort((a,b)=>a.r-b.r||a.ct-b.ct),by={};
  left.forEach(m=>(by[m.ct]=by[m.ct]||[]).push(m));
  return Object.keys(by).map(Number).sort((a,b)=>a-b).map(ct=>{
    const m=by[ct][0],ps=m.a.concat(m.b);
    const wait=left.find(x=>x!==m&&x.r<m.r&&x.ct!==ct&&x.a.concat(x.b).some(p=>ps.includes(p)));
    return{ct,m,next:by[ct][1]||null,wait:wait?wait.ct:0};
  });
}
/* Swap two units in unscored games of one round, or with someone sitting out. key = "matchId|side|pos" or "sit|unitId". */
function swap(L,n,r,k1,k2){
  if(k1===k2)return'same';if(k1.startsWith('sit|')){const t=k1;k1=k2;k2=t}
  if(k1.startsWith('sit|'))return'Pick someone who is in a game.';
  const loc=k=>{const[id,s,p]=k.split('|'),m=n.m.find(x=>x.id===id);return{m,s,p:+p}},fixed=L.partners==='fixed';
  const get=l=>fixed?l.m['t'+l.s]:l.m[l.s][l.p],set=(l,u)=>{if(fixed){l.m['t'+l.s]=u;l.m[l.s]=lineup(L,n,teamOf(L,u))||l.m[l.s]}else l.m[l.s][l.p]=u};
  const reseat=(...ls)=>{if(side(L)===3){ls.forEach(l=>{delete l.m.pk});seat(L,n)}};
  const A=loc(k1);if(!A.m||played(A.m))return'That game already has a score.';
  if(k2.startsWith('sit|')){const u=k2.slice(4);if(!sitting(L,n,A.m.r).includes(u))return'They are already playing that round.';set(A,u);reseat(A);return''}
  const B=loc(k2);if(!B.m||played(B.m))return'That game already has a score.';
  if(A.m.r!==B.m.r)return'Swap people within the same round.';
  const x=get(A),y=get(B);set(A,y);set(B,x);reseat(A,B);return'';
}
/* 3v3: choose which two play each game. Whoever has played most tonight sits, then whoever sat longest ago.
   Scored games, games on court and pairs picked by hand (m.pk) stay, unless someone in them has left. */
function seat(L,n){
  let c=0;const live=liveRound(L,n),by={},T0=tally(L,L.nights.filter(x=>x!==n),'players'),sg=p=>(T0[p]||{}).g||0;
  n.m.slice().sort((a,b)=>a.r-b.r).forEach(m=>['a','b'].forEach(s=>{
    const T=teamOf(L,m['t'+s]);if(!T)return;const h=by[T.id]||(by[T.id]={g:{},s:{}}),av=avail(L,n,T),g=p=>h.g[p]||0;
    const ok=m[s].length===2&&m[s].every(p=>av.includes(p));
    if(!(played(m)||m.lock||(ok&&(m.r<=live||(m.pk||'').includes(s))))&&av.length>1){
      const o=av.slice().sort((x,y)=>g(y)-g(x)||(h.s[x]||0)-(h.s[y]||0)||sg(y)-sg(x)||av.indexOf(y)-av.indexOf(x)),stay=m[s].length===2&&m.r<=live?m[s].filter(p=>av.includes(p)):[];
      let out=av.length>2?o[0]:null;if(stay.length===1&&out===stay[0])out=o[1];/* mid-game, the healthy partner stays on */
      const pr=av.filter(p=>p!==out);if(pr.join()!==m[s].join()){m[s]=pr;c++}
    }
    m[s].forEach(p=>{h.g[p]=g(p)+1});av.forEach(p=>{if(!m[s].includes(p))h.s[p]=m.r});
  }));return c;
}
/* The team member who sits out game m on side s, or null. */
const sitter=(L,n,m,s)=>{const T=side(L)===3&&teamOf(L,m['t'+s]);return T&&m[s].length===2?avail(L,n,T).find(p=>!m[s].includes(p))||null:null};
/* Next choice of who sits, by hand. Later games even out again. */
function sitNext(L,n,id,s){
  const m=n.m.find(x=>x.id===id);if(!m||played(m)||!sitter(L,n,m,s))return false;
  const av=avail(L,n,teamOf(L,m['t'+s])),nx=av[(av.indexOf(sitter(L,n,m,s))+1)%av.length];
  m[s]=av.filter(p=>p!==nx);m.pk=(m.pk||'').replace(s,'')+s;seat(L,n);return true;
}
/* A substitute changes only games that have no score yet. */
function relineup(L,n){let c=0;if(L.partners!=='fixed')return 0;if(side(L)===3)return seat(L,n);n.m.forEach(m=>{if(played(m)||m.lock)return;[['a','ta'],['b','tb']].forEach(([s,t])=>{const T=teamOf(L,m[t]),l=T&&lineup(L,n,T);if(l&&l.join()!==m[s].join()){m[s]=l;c++}})});return c}

/* ---------- people coming and going mid-night ---------- */
const people=m=>m.a.concat(m.b);
const onCourt=(L,n)=>floor(L,n).filter(f=>!f.wait).map(f=>f.m);
/* The last round that has a game on a court right now. Everything after it can still be rebuilt. */
const liveRound=(L,n)=>Math.max(0,...onCourt(L,n).map(m=>m.r));
const gamesOf=(L,n)=>{const g={};n.m.forEach(m=>people(m).forEach(p=>{g[p]=(g[p]||0)+1}));return g};
/* Who could step into game m for p: in 3v3 the teammate who is sitting, then people sitting this round (fewest games first), then members who are out. */
function canSub(L,n,m,p){
  const busy=new Set(n.m.filter(x=>x.r===m.r).concat(onCourt(L,n)).flatMap(people)),fixed=L.partners==='fixed',g=gamesOf(L,n);
  const roster=new Set(fixed?L.teams.filter(t=>!t.gone).flatMap(mates):[]);
  const used=new Set(fixed?Object.values(n.subs||{}).flatMap(o=>Object.values(o)):[]);
  const s=m.a.includes(p)?'a':m.b.includes(p)?'b':'',mate=s&&sitter(L,n,m,s),own=mate&&!busy.has(mate)?[{p:mate,here:true,mate:true,g:g[mate]||0}]:[];
  return own.concat(L.members.filter(x=>!x.gone&&!busy.has(x.p)&&!roster.has(x.p)&&!used.has(x.p)).map(x=>({p:x.p,here:isIn(L,n,x.p),g:g[x.p]||0})).sort((a,b)=>b.here-a.here||a.g-b.g));
}
/* Bring the games in line with who is here. Scored games and games on court stay; later rounds are rebuilt.
   Returns {n: games rebuilt, stuck: games still holding someone who left}. */
function refresh(L,n,players){
  const live=liveRound(L,n),fixed=L.partners==='fixed';let c=relineup(L,n);
  if(!fixed)n.m.filter(m=>!played(m)&&m.r<=live).forEach(m=>['a','b'].forEach(s=>m[s].forEach((p,i)=>{
    if(isIn(L,n,p)||m.lock)return;const c=canSub(L,n,m).find(x=>x.here);if(c){m[s][i]=c.p;(m.sb=m.sb||[]).push([p,c.p])}})));
  const plan=Math.max(n.plan||0,...n.m.map(m=>m.r)),later=new Set(n.m.filter(m=>m.r>live).flatMap(m=>matchUnits(L,m).flat())),now=units(L,n);
  const same=fixed&&later.size===now.length&&now.every(u=>later.has(u));/* same teams, new faces: the draw stands */
  if(live&&live<plan&&!same){const b=build(L,n,players,{from:live+1,rounds:plan,style:n.dy||(n.courts?'ladder':'mix')});if(b.err)n.m=n.m.filter(m=>played(m)||m.r<=live);else c=b.n}
  return{n:c,live,stuck:strays(L,n)};
}
/* Unscored games that still list someone who is out. */
const strays=(L,n)=>n.m.filter(m=>!played(m)&&!m.lock&&people(m).some(p=>!isIn(L,n,p)));
/* p comes out of game id and q goes in, for the rest of the night or for this game only. */
function subIn(L,n,players,id,p,q,rest){
  const m=n.m.find(x=>x.id===id);if(!m||played(m))return{err:'That game already has a score.'};
  const s=m.a.includes(p)?'a':m.b.includes(p)?'b':'';if(!s)return{err:'That player is not in this game.'};
  const c=canSub(L,n,m,p).find(x=>x.p===q);if(!c)return{err:'That player is already on a court or on a team.'};
  if(L.partners==='fixed'){
    if(!rest){m[s][m[s].indexOf(p)]=q;m.lock=true;relineup(L,n)}
    else if(c.mate){const o=(n.subs||{})[m['t'+s]]||{};Object.keys(o).forEach(k=>{if(o[k]===p)delete o[k]});n.in[p]=false;m[s][m[s].indexOf(p)]=q}
    else{const t=teamOf(L,m['t'+s]),o=(n.subs=n.subs||{})[t.id]=n.subs[t.id]||{},slot=mates(t).includes(p)?p:Object.keys(o).find(k=>o[k]===p)||p;
      n.in[slot]=false;n.in[p]=false;o[slot]=q;n.in[q]=true;m[s][m[s].indexOf(p)]=q;delete m.lock}
  }else{
    m[s][m[s].indexOf(p)]=q;
    if(rest){n.in[p]=false;n.in[q]=true;if(n.courts&&!n.courts.flat().includes(q))n.courts=n.courts.map(c=>c.map(x=>x===p?q:x))}
    else m.lock=true;
  }
  (m.sb=m.sb||[]).push([p,q]);delete m.hold;
  return rest?refresh(L,n,players):{n:0,stuck:[]};
}

/* ---------- results ---------- */
function result(m){
  if(m.ff)return{w:m.ff,pa:0,pb:0};
  let ga=0,gb=0,pa=0,pb=0;m.g.forEach(([a,b])=>{pa+=a;pb+=b;if(a>b)ga++;else if(b>a)gb++});
  return{w:ga>gb?'a':gb>ga?'b':pa>pb?'a':pb>pa?'b':'',pa,pb,ga,gb};
}
/* Points a side won itself, without its head start. */
const earned=(m,s)=>{const i=s==='a'?0:1;return m.g.reduce((t,g)=>t+g[i]-(m.h?m.h[i]:0),0)};
const zero=()=>({g:0,w:0,l:0,t:0,pf:0,pa:0,pts:0});
/* Totals over some nights. by='players' forces individuals; otherwise units (teams in a fixed league). */
function tally(L,nights,by){
  const T={},teams=L.partners==='fixed'&&by!=='players';
  nights.forEach(n=>{if(n.status==='off')return;n.m.forEach(m=>{if(!played(m))return;const r=result(m);
    ['a','b'].forEach(s=>(teams?[m['t'+s]]:m[s]).forEach(id=>{if(!id)return;const o=T[id]||(T[id]=zero());o.g++;
      const f=s==='a'?r.pa:r.pb,a=s==='a'?r.pb:r.pa;const k=s==='a'?0:1,hs=m.h?m.g.length:0;o.pf+=f-(hs&&m.h[k]*hs);o.pa+=a-(hs&&m.h[1-k]*hs);if(r.w===s){o.w++;o.pts+=+L.pw||0}else if(r.w){o.l++;if(!m.ff)o.pts+=+L.pl||0}else{o.t++;o.pts+=((+L.pw||0)+(+L.pl||0))/2}}))})});
  return T;
}
/* Season table. League points can ignore each person's worst or missed nights (L.drop). */
function standings(L,by,upto){
  const ns=L.nights.filter(held),use=upto===undefined?ns:ns.slice(0,upto),teams=L.partners==='fixed'&&by!=='players';
  const ids=teams?L.teams.map(t=>t.id):L.members.map(m=>m.p),rows={};
  ids.forEach(id=>{rows[id]=Object.assign(zero(),{id,nights:0,by:[],form:[]})});
  use.forEach(n=>{const T=tally(L,[n],by);Object.keys(T).forEach(id=>{const r=rows[id]||(rows[id]=Object.assign(zero(),{id,nights:0,by:[],form:[],ghost:true})),t=T[id];
      ['g','w','l','t','pf','pa'].forEach(k=>{r[k]+=t[k]});r.nights++;r.by.push({n:n.id,pts:t.pts+(+L.pa||0),w:t.w,l:t.l,pf:t.pf,d:t.pf-t.pa})});
    n.m.filter(played).forEach(m=>{const w=result(m).w;['a','b'].forEach(s=>(teams?[m['t'+s]]:m[s]).forEach(id=>{if(rows[id]){rows[id].form.push(w===s?'W':w?'L':'T');(rows[id].sc=rows[id].sc||[]).push(earned(m,s))}}))})});
  const keep=Math.max(1,use.length-(+L.drop||0)),max=Math.max(0,...Object.values(rows).map(r=>r.g));
  const out=Object.values(rows).map(r=>{
    const b=r.by.slice().sort((x,y)=>y.pts-x.pts);r.pts=b.slice(0,keep).reduce((t,x)=>t+x.pts,0);r.dropped=b.slice(keep).map(x=>x.n);
    r.d=r.pf-r.pa;r.pct=r.g?(r.w+r.t/2)/r.g:0;r.form=r.form.slice(-5);
    const mem=teams?teamOf(L,r.id):member(L,r.id);r.sub=!teams&&!!(mem&&mem.sub);r.gone=!mem||!!mem.gone;
    r.low=L.rank==='pct'&&r.g<max/3;return r});
  /* Race: compare everyone over the same number of games, so extra games are not an advantage. */
  if(L.rank==='race'){const c=out.filter(r=>r.g&&!r.sub&&!r.ghost&&!r.gone).map(r=>r.g),k=c.length?Math.min(...c):0;out.forEach(r=>{r.k=k;r.pts=(r.sc||[]).slice(0,k).reduce((t,x)=>t+x,0);r.hit=k>0&&r.pts>=(+L.raceTo||50);r.dropped=[]})}
  const rk=r=>(r.sub||r.ghost?4:0)+(r.g?0:2)+(r.low?1:0),pd=r=>r.g?r.d/r.g:0;
  out.sort((a,b)=>rk(a)-rk(b)||(L.rank==='pct'?b.pct-a.pct||b.w-a.w:b.pts-a.pts||b.pct-a.pct)||pd(b)-pd(a)||b.pf-a.pf);
  let i=0;out.forEach(r=>{r.rank=r.sub||r.ghost?0:++i});return out;
}
/* Places gained since the night before the latest one. */
function movers(L,by){const c=L.nights.filter(held).length;if(c<2)return{};const was={},o={};standings(L,by,c-1).forEach(r=>{if(r.g)was[r.id]=r.rank});
  standings(L,by).forEach(r=>{if(r.rank&&was[r.id])o[r.id]=was[r.id]-r.rank});return o}
/* Ladder nights rank by win rate, since courts can play different numbers of games. Mixers rank by points. */
const tonightOrder=(L,n)=>{const T=tally(L,[n]),o=rankGroup(L,n,Object.keys(T));
  if(n.dy==='single'||n.dy==='double'){const last=i=>Math.max(...n.m.filter(m=>played(m)&&(m.ta===i||m.tb===i)).map(m=>m.r)),c=n.win||champ(L,n);return o.sort((a,b)=>(b===c)-(a===c)||last(b)-last(a)||T[b].w-T[a].w)}
  return n.courts?o:o.sort((a,b)=>L.rank==='race'?T[b].pf-T[a].pf:T[b].pts-T[a].pts)};

/* ---------- finals bracket ---------- */
const pow2=n=>{let p=2;while(p<n)p*=2;return p};
const seedOrder=size=>{let a=[1];while(a.length<size){const l=a.length*2+1;a=a.flatMap(x=>[x,l-x])}return a};
function makeFinals(L,size){
  const ok=standings(L).filter(r=>r.rank&&!r.gone),fixed=L.partners==='fixed';let teams;
  if(fixed)teams=ok.slice(0,size).map(r=>{const t=teamOf(L,r.id);const n=L.nights.filter(held).slice(-1)[0];return{t:t.id,p:(n&&lineup(L,n,t))||mates(t)}});/* a sub who finished the last night stays in */
  else{const k=side(L),c=Math.min(size,Math.floor(ok.length/k));teams=spread(ok.map(r=>r.id),k,c).map(p=>({p}))}
  if(teams.length<2)return null;
  const last=L.nights.filter(n=>n.status!=='off').slice(-1)[0];
  return{teams,sc:{},date:last?(L.cadence==='once'?last.date:nextDate(L.cadence,L.gap,L.nights.map(n=>n.date).sort())):today(),dupr:''};
}
function bracket(F){
  if(!F||F.teams.length<2)return[];
  const size=pow2(F.teams.length),ord=seedOrder(size),out=[],H={};let prev=null;
  /* 3v3: which two of the team play this game. F.sit holds a choice made by hand. */
  const on=(t,key,s)=>{if(!t)return t;if(t.p.length<3)return Object.assign({},t,{on:t.p});
    const h=H[t.seed]||(H[t.seed]={g:{},s:{}}),pick=((F.sit||{})[key]||{})[s],o=t.p.slice().sort((x,y)=>(h.g[y]||0)-(h.g[x]||0)||(h.s[x]||0)-(h.s[y]||0)||t.p.indexOf(y)-t.p.indexOf(x));
    const x=t.p.includes(pick)?pick:o[0];return Object.assign({},t,{on:t.p.filter(p=>p!==x),off:x})};
  const seen=(t,r)=>{if(!t||t.p.length<3)return;const h=H[t.seed]||(H[t.seed]={g:{},s:{}});t.p.forEach(p=>{if((t.on||t.p).includes(p))h.g[p]=(h.g[p]||0)+1;else h.s[p]=r+1})};
  for(let cnt=size/2,r=0;cnt>=1;cnt/=2,r++){
    const row=[];for(let i=0;i<cnt;i++){
      const T=s=>F.teams[s-1]?Object.assign({seed:s},F.teams[s-1]):null;
      const a=r?prev[2*i].win:T(ord[2*i]),b=r?prev[2*i+1].win:T(ord[2*i+1]),g=F.sc[r+'-'+i]||[];
      const bye=!r&&(!a||!b);let win=null,w='';/* a bye exists only in round one; later an empty side is still being played for */
      if(bye)win=a||b;else if(a&&b&&g.length){w=result({g}).w;win=w==='a'?a:w==='b'?b:null}
      const k=r+'-'+i,lu=g.length&&F.lu&&F.lu[k],as=(t,s)=>!t?t:lu?Object.assign({},t,{p:lu[s],on:lu[s+'o']||lu[s]}):bye?t:on(t,k,s);/* who actually played it, if a sub came in later */
      const A=as(a,'a'),B=as(b,'b');if(g.length){seen(A,r);seen(B,r)}
      row.push({r,i,a:A,b:B,g,win,w,bye});
    }
    out.push(row);prev=row;
  }
  return out;
}
/* Saving a result clears any later round that was built on a different winner. */
function setFinal(F,key,g){
  const[r,i]=key.split('-').map(Number),x0=bracket(F)[r][i],was=(x0.win||{}).seed;F.lu=F.lu||{};
  if(g&&g.length){F.sc[key]=g;F.lu[key]={a:x0.a.p,b:x0.b.p,ao:x0.a.on,bo:x0.b.on}}else{delete F.sc[key];delete F.lu[key]}
  if((bracket(F)[r][i].win||{}).seed!==was){let x=i;for(let q=r+1;bracket(F)[q];q++){x=Math.floor(x/2);delete F.sc[q+'-'+x];delete F.lu[q+'-'+x]}}
}
/* Next choice of who sits a bracket game. */
function finalSit(F,key,s){const[r,i]=key.split('-').map(Number),x=bracket(F)[r][i],t=x[s];if(!t||!t.off||x.g.length)return false;F.sit=F.sit||{};(F.sit[key]=F.sit[key]||{})[s]=t.p[(t.p.indexOf(t.off)+1)%3];return true}
/* In the bracket a sub joins the team from here on. Games already scored keep who played them. */
function finalSub(F,seed,p,q){const t=F.teams[seed-1];if(!t||!t.p.includes(p))return false;
  if(q!==p&&t.p.includes(q)&&t.p.length===3){t.p=t.p.filter(x=>x!==p);return true}/* the third player steps in and the team plays on with two */
  if(F.teams.some(x=>x.p.includes(q)))return false;t.p=t.p.map(x=>x===p?q:x);return true}
const roundName=(r,total)=>['Final','Semifinals','Quarterfinals'][total-r-1]||'Round of '+Math.pow(2,total-r);

/* ---------- DUPR: singles and doubles only ---------- */
const COLS=['matchType','event','date'].concat(...['A1','A2','B1','B2'].map(s=>['player'+s,'player'+s+'DuprId','player'+s+'ExternalId']),...[1,2,3,4,5].map(n=>['teamAGame'+n,'teamBGame'+n]),['location','scoreType']);
const cell=v=>{v=String(v==null?'':v);return/[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
const nightRows=n=>n.m.filter(m=>played(m)&&!m.ff&&!m.nd&&!(m.h&&(m.h[0]||m.h[1]))&&m.a.length===2).map(m=>({a:m.a,b:m.b,g:m.g,date:n.date}));
const finalRows=F=>bracket(F).flat().filter(x=>x.a&&x.b&&x.g.length&&x.a.on.length===2&&x.b.on.length===2).map(x=>({a:x.a.on,b:x.b.on,g:x.g,date:F.date}));
function toCSV(L,rows,players){
  const by={};players.forEach(p=>{by[p.id]=p});
  return[COLS.join(',')].concat(rows.map(r=>{
    const o={matchType:'D',event:L.duprName||L.name,date:r.date,location:L.location,scoreType:L.scoreType};
    [['A1',r.a[0]],['A2',r.a[1]],['B1',r.b[0]],['B2',r.b[1]]].forEach(([s,id])=>{const p=by[id]||{};o['player'+s]=p.name;o['player'+s+'DuprId']=p.dupr;o['player'+s+'ExternalId']=p.ext});
    r.g.forEach((g,i)=>{o['teamAGame'+(i+1)]=g[0];o['teamBGame'+(i+1)]=g[1]});
    return COLS.map(c=>cell(o[c])).join(',')})).join('\n')+'\n';
}
/* A short print of the scores, so a night changed after export can be flagged. */
const stamp=rows=>{let h=5381;for(const c of JSON.stringify(rows.map(r=>[r.a,r.b,r.g,r.date])))h=(h*33^c.charCodeAt(0))>>>0;return h.toString(36)};
function checkScore(L,g){const hi=Math.max(...g),lo=Math.min(...g);if(hi===lo)return'tied '+g.join('-');if(L.end==='timed'||L.end==='first')return'';if(hi<L.playTo)return'nobody reached '+L.playTo+' ('+g.join('-')+')';if(hi-lo<L.winBy)return'won by less than '+L.winBy+' ('+g.join('-')+')';if(hi>L.playTo&&hi-lo>L.winBy)return'ran past '+L.playTo+' ('+g.join('-')+')';return''}

/* ---------- importers ---------- */
function parseCSV(text){
  const rows=[];let row=[],f='',q=false;text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===','){row.push(f);f=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(f);f='';rows.push(row);row=[]}else f+=c}
  if(f!==''||row.length){row.push(f);rows.push(row)}
  return rows.filter(r=>r.some(x=>x.trim()));
}
const NAME="\\p{L}[\\p{L}'\u2019.\\- ]*";
function parseRegistration(text){/* PickleballBrackets registration page, copied as text */
  const L=text.split(/\r?\n/).map(l=>l.trim()),re=new RegExp('^('+NAME+'),\\s*('+NAME+')$','u'),ix=[];
  L.forEach((l,i)=>{if(!re.test(l))return;let j=i+1;while(j<L.length&&!L[j])j++;if(/^Age:/i.test(L[j]||''))ix.push(i)});
  return ix.map((s,k)=>{const b=L.slice(s,ix[k+1]||L.length).join('\n'),m=re.exec(L[s]),get=r=>(r.exec(b)||[])[1]||'';
    return{name:m[2].trim()+' '+m[1].trim(),dupr:get(/DUPR:\s*([A-Z0-9]{4,8})\b/),rating:+get(/DUPR\s+ID:\s*[A-Z0-9]+\s+D:\s*(\d+\.\d+)/)||null,out:/Withdrawn\s*-/i.test(b)}});
}
function parseTeamsPage(text){/* PickleballBrackets teams page: name, skill, age, gender, city on their own lines */
  const L=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean),out=[],re=new RegExp('^'+NAME+'$','u');
  for(let i=0;i<L.length;i++)if(re.test(L[i])&&/^\d(\.\d+)?$/.test(L[i+1]||'')){out.push({name:L[i],dupr:'',rating:+L[i+1]});i+=4}
  return out;
}
function parsePeople(text){/* anything else: one person per line, optional rating and DUPR ID in any order */
  text=String(text||'');const reg=parseRegistration(text);if(reg.length)return reg;const tp=parseTeamsPage(text);if(tp.length)return tp;
  const rows=parseCSV(text.replace(/\t/g,',')),h=(rows[0]||[]).map(x=>x.trim().toLowerCase()),iN=h.indexOf('name');
  if(iN>=0){const c=(...a)=>h.findIndex(x=>a.includes(x)),iD=c('dupr','duprid','dupr id','dupr_id'),iR=c('rating','dupr rating'),iE=c('ext','externalid','external id');
    return rows.slice(1).map(r=>({name:(r[iN]||'').trim(),dupr:(r[iD]||'').trim(),rating:+r[iR]||null,ext:(r[iE]||'').trim()})).filter(p=>p.name)}
  const bad=/^(teams?|players?|skill|age|gender|city\/state|m|f|--)$/i;
  return rows.map(r=>{let name='',dupr='',rating=null;r.map(x=>x.trim()).filter(Boolean).forEach(x=>{
      if(!name){const m=/^(?:\d+[.)]\s*)?(.*?)\s*\(?(\d\.\d{1,3})\)?$/.exec(x);if(m&&m[1]){name=m[1];rating=+m[2]}else name=x.replace(/^\d+[.)]\s*/,'')}
      else if(/^\d(\.\d+)?$/.test(x))rating=+x;else if(/^(?=.*\d)[A-Z0-9]{5,8}$/i.test(x))dupr=x.toUpperCase()});
    return{name,dupr,rating}}).filter(p=>/\p{L}{2}/u.test(p.name)&&p.name.length<60&&!bad.test(p.name));
}
function parseMatches(text){/* a DUPR import CSV */
  const rows=parseCSV(text),h=rows[0].map(x=>x.trim().toLowerCase()),g=(r,n)=>{const i=h.indexOf(n.toLowerCase());return i<0?'':(r[i]||'').trim()};
  return rows.slice(1).map(r=>{const games=[];for(let n=1;n<=5;n++){const a=g(r,'teamAGame'+n),b=g(r,'teamBGame'+n);if(a!==''&&b!==''&&!isNaN(+a)&&!isNaN(+b))games.push([+a,+b])}
    return{event:g(r,'event'),date:g(r,'date'),location:g(r,'location'),scoreType:g(r,'scoreType'),g:games,ps:['A1','A2','B1','B2'].map(s=>({name:g(r,'player'+s),dupr:g(r,'player'+s+'DuprId'),ext:g(r,'player'+s+'ExternalId')}))}}).filter(m=>m.g.length&&m.ps.every(p=>p.name));
}
/* Find a person by DUPR ID, full name, or a first name / "First L." that matches exactly one person. */
function findPerson(list,name,dupr){
  if(dupr){const p=list.find(p=>p.dupr&&p.dupr.toUpperCase()===String(dupr).toUpperCase());if(p)return p}
  let n=String(name||'').trim();if(n.includes(',')){const[l,f]=n.split(',');n=(f.trim()+' '+l.trim()).trim()}
  const norm=s=>s.toLowerCase().replace(/[.'\u2019]/g,'').replace(/\s+/g,' ').trim(),q=norm(n);if(!q)return null;
  const ex=list.find(p=>norm(p.name)===q);if(ex)return ex;
  const t=q.split(' '),c=list.filter(p=>{const w=norm(p.name).split(' ');return t.every((x,i)=>i===0?w[0]===x:w.slice(1).some(z=>z===x||(x.length===1&&z[0]===x)))});
  return c.length===1?c[0]:null;
}
/* A backup from Event Runner versions 1 to 3 becomes a finished one-day event. */
function fromEventRunner(o,addPerson){
  const map={};o.players.forEach(p=>{map[p.id]=addPerson(p).id});const ev=o.event||{},ok=i=>map[i];
  const L=newLeague({name:ev.name||'Imported event',cadence:'once',start:isISO(ev.date)?ev.date:today(),location:ev.location||'',scoreType:ev.scoreType||'SIDEOUT',duprName:ev.matchEvent||'',courts:+ev.courts||2,partners:Array.isArray(o.teams)?'fixed':'rotate'});
  L.members=o.players.map(p=>({p:map[p.id],gone:p.active===false||undefined}));const tm={};
  (o.teams||[]).forEach(t=>{if(!ok(t.a)||!ok(t.b))return;const x={id:uid('t'),a:map[t.a],b:map[t.b]};L.teams.push(x);(t.keys||[]).concat(K(t.a,t.b)).forEach(k=>{tm[k]=x.id})});
  const n=L.nights[0],ord={r1:0,pp:1,sc:2,xg:3,rp:4,x:5};let r=0,last=null;
  o.matches.filter(m=>m.a.concat(m.b).every(ok)).sort((a,b)=>(ord[a.stage]||0)-(ord[b.stage]||0)||(a.round||0)-(b.round||0)).forEach(m=>{
    const k=m.stage+'-'+(m.round||0),busy=new Set(n.m.filter(x=>x.r===r).flatMap(x=>x.a.concat(x.b)));
    if(k!==last||m.a.concat(m.b).some(i=>busy.has(map[i])))r++;last=k;
    const x={id:uid('m'),r,ct:n.m.filter(y=>y.r===r).length%L.courts+1,a:m.a.map(ok),b:m.b.map(ok),g:m.games||[]};
    if(L.partners==='fixed'){x.ta=tm[K(m.a[0],m.a[1])];x.tb=tm[K(m.b[0],m.b[1])];if(!x.ta||!x.tb)return}n.m.push(x)});
  const B=o.bracket;if(B&&B.teams&&B.teams.length>1&&B.teams.flat().every(ok)){L.finals={teams:B.teams.map(t=>({p:t.map(ok)})),sc:{},date:L.start,dupr:''};Object.keys(B.scores||{}).forEach(k=>{L.finals.sc[k]=[B.scores[k]]})}
  if(n.date<today()&&n.m.length&&n.m.every(played))n.status='done';
  return L;
}
/* An event from a Court Control backup becomes a one-day event. person(cc) turns a Court Control player into ours. */
function fromCourtControl(e,person){
  const num=(v,lo,hi,d)=>Number.isFinite(+v)?clamp(Math.round(+v),lo,hi):d,arr=v=>Array.isArray(v)?v:[],f=e.format,team=['draft','single','double','rivalry','teams'].includes(f),when=new Date(e.createdAt),g=e.grouping||{};
  if(!Array.isArray(e.players)||!Array.isArray(e.rounds))throw Error('not an event');
  const L=newLeague({name:String(e.title||'Imported event').slice(0,80),cadence:'once',start:isNaN(when)?today():isoOf(when),courts:clamp(arr(e.courts).length||1,1,40),rounds:num(e.roundCount,1,30,7),rmin:num(e.minutes,1,120,10),
    end:e.mode==='timed'?'timed':e.mode==='first'?'first':'score',playTo:num(e.target,1,100,11),partners:team?'fixed':'rotate',size:f==='draft'?3:2,style:f==='rivalry'?'rival':f==='single'||f==='double'?f:'mix',hc:f==='unlucky',rank:f==='race'?'race':'pts',raceTo:num(e.raceTarget,10,1000,50),
    zone:g.mode==='separate'?'sep':g.mode==='transition'?'mix':'off',zoneMix:num(g.mixedRounds,0,30,2),zoneCts:Math.max(1,arr(g.newCourts).length)});
  const n=L.nights[0],map={},tm={};
  e.players.forEach(p=>{const id=map['$'+p.id]=person(p).id;if(member(L,id))return;const m={p:id};if(p.isNew)m.nu=true;if(p.removed)m.gone=true;L.members.push(m);if(!p.checkedIn)n.in[id]=false});
  if(team)e.players.forEach(p=>{if(!p.team)return;const k='$'+p.team,t=tm[k]||(tm[k]={id:uid('t'),name:String(p.team).slice(0,40)}),s=!t.a?'a':!t.b?'b':L.size===3&&!t.c?'c':'';if(s)t[s]=map['$'+p.id]});
  L.teams=Object.values(tm).filter(t=>t.b);
  e.rounds.forEach(r=>arr(r.matches).forEach(m=>{
    if(m.status==='void')return;const ps=x=>arr(x).map(i=>map['$'+i]).filter(Boolean),a=ps(m.a),b=ps(m.b);if(new Set(a.concat(b)).size!==4||a.length!==2)return;
    const o={id:uid('m'),r:num(r.number,1,60,1),ct:num(m.court,1,40,1),a,b,g:[]},ha=num(m.ha,0,9,0),hb=num(m.hb,0,9,0);if(L.hc)o.h=[ha,hb];if(m.zone)o.z=m.zone==='new'?'n':'e';
    if(team){o.ta=(tm['$'+m.ta]||{}).id;o.tb=(tm['$'+m.tb]||{}).id;if(!teamOf(L,o.ta)||!teamOf(L,o.tb))return}
    const sb=arr(m.substitutions).map(x=>[map['$'+x.out],map['$'+x.in]]).filter(x=>x[0]&&x[1]);if(sb.length)o.sb=sb;
    if(m.status==='final'){if(/^Forfeit/.test(m.reason||'')||(m.winner&&m.sa===m.sb))o.ff=m.winner==='b'?'b':'a';else o.g=[[num(m.sa,0,999,0),num(m.sb,0,999,0)]]}
    n.m.push(o)}));
  if(DYN.includes(L.style)&&n.m.length)n.dy=L.style;n.plan=Math.max(0,...n.m.map(m=>m.r));
  if(e.status==='complete'){n.m=n.m.filter(played);n.win=champ(L,n)||undefined;n.status='done'}
  return L;
}
/* ---------- QR code: bytes, medium error correction, up to 213 characters. Returns rows of 0 and 1, or null if too long. ---------- */
function qr(text){
  const data=[...new TextEncoder().encode(text)],EC=[0,10,16,26,18,24,16,18,22,22,26],BL=[0,1,1,1,2,2,4,4,4,5,5];
  const raw=v=>{let x=(16*v+128)*v+64;if(v>1){const a=Math.floor(v/7)+2;x-=(25*a-10)*a-55;if(v>6)x-=36}return x>>3};
  let v=1;while(v<11&&raw(v)-EC[v]*BL[v]<data.length+(v>9?3:2))v++;if(v>10)return null;
  const cap=raw(v)-EC[v]*BL[v],bits=[],put=(x,k)=>{for(let i=k-1;i>=0;i--)bits.push(x>>i&1)};
  put(4,4);put(data.length,v>9?16:8);data.forEach(b=>put(b,8));put(0,Math.min(4,cap*8-bits.length));while(bits.length%8)bits.push(0);
  const cw=[];for(let i=0;i<bits.length;i+=8)cw.push(parseInt(bits.slice(i,i+8).join(''),2));for(let p=236;cw.length<cap;p^=253)cw.push(p);
  const mul=(x,y)=>{let z=0;for(let i=7;i>=0;i--){z=z<<1^(z>>7)*285;z^=(y>>i&1)*x}return z},e=EC[v],gen=Array(e).fill(0);gen[e-1]=1;let root=1;
  for(let i=0;i<e;i++){for(let j=0;j<e;j++){gen[j]=mul(gen[j],root);if(j+1<e)gen[j]^=gen[j+1]}root=mul(root,2)}
  const nb=BL[v],tot=raw(v),short=nb-tot%nb,len=Math.floor(tot/nb),blocks=[];
  for(let i=0,k=0;i<nb;i++){const d=cw.slice(k,k+=len-e+(i<short?0:1)),rem=Array(e).fill(0);d.forEach(b=>{const f=b^rem.shift();rem.push(0);gen.forEach((c,j)=>{rem[j]^=mul(c,f)})});blocks.push({d,rem})}
  const all=[];for(let i=0;i<=len-e;i++)blocks.forEach(b=>{if(i<b.d.length)all.push(b.d[i])});for(let i=0;i<e;i++)blocks.forEach(b=>all.push(b.rem[i]));
  const N=17+4*v,M=Array.from({length:N},()=>Array(N).fill(0)),F=Array.from({length:N},()=>Array(N).fill(false)),set=(x,y,d)=>{if(x>=0&&y>=0&&x<N&&y<N){M[y][x]=d?1:0;F[y][x]=true}};
  for(let i=0;i<N;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  [[3,3],[N-4,3],[3,N-4]].forEach(([x,y])=>{for(let i=-4;i<5;i++)for(let j=-4;j<5;j++){const d=Math.max(Math.abs(i),Math.abs(j));set(x+j,y+i,d!==2&&d!==4)}});
  if(v>1){const a=Math.floor(v/7)+2,st=Math.floor((v*8+a*3+5)/(a*4-4))*2,ps=[6];for(let p=N-7;ps.length<a;p-=st)ps.splice(1,0,p);
    ps.forEach((x,i)=>ps.forEach((y,j)=>{if((!i&&!j)||(!i&&j===a-1)||(i===a-1&&!j))return;for(let p=-2;p<3;p++)for(let q=-2;q<3;q++)set(x+q,y+p,Math.max(Math.abs(p),Math.abs(q))!==1)}))}
  const fmtBits=mask=>{let d=mask,rem=d;for(let i=0;i<10;i++)rem=rem<<1^(rem>>9)*1335;const b=(d<<10|rem)^21522,t=i=>b>>i&1;
    for(let i=0;i<6;i++)set(8,i,t(i));set(8,7,t(6));set(8,8,t(7));set(7,8,t(8));for(let i=9;i<15;i++)set(14-i,8,t(i));
    for(let i=0;i<8;i++)set(N-1-i,8,t(i));for(let i=8;i<15;i++)set(8,N-15+i,t(i));set(8,N-8,1)};fmtBits(0);
  if(v>6){let rem=v;for(let i=0;i<12;i++)rem=rem<<1^(rem>>11)*7973;const b=v<<12|rem;for(let i=0;i<18;i++){const a=N-11+i%3,c=Math.floor(i/3);set(a,c,b>>i&1);set(c,a,b>>i&1)}}
  let k=0;for(let x=N-1;x>0;x-=2){if(x===6)x=5;for(let q=0;q<N;q++)for(let j=0;j<2;j++){const X=x-j,Y=(x+1&2)?q:N-1-q;if(!F[Y][X]&&k<all.length*8){M[Y][X]=all[k>>3]>>(7-(k&7))&1;k++}}}
  const mk=[(x,y)=>(x+y)%2,(x,y)=>y%2,x=>x%3,(x,y)=>(x+y)%3,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2,(x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2];
  const flip=m=>{for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(!F[y][x]&&!mk[m](x,y))M[y][x]^=1};
  const bad=()=>{let c=0,dark=0;const line=a=>{let run=1;for(let i=1;i<=N;i++){if(i<N&&a[i]===a[i-1])run++;else{if(run>4)c+=run-2;run=1}}const t=a.join('');for(let i=0;i+11<=N;i++){const w=t.slice(i,i+11);if(w==='10111010000'||w==='00001011101')c+=40}};
    for(let y=0;y<N;y++){line(M[y]);line(M.map(q=>q[y]));for(let x=0;x<N;x++){dark+=M[y][x];if(x&&y&&M[y][x]===M[y][x-1]&&M[y][x]===M[y-1][x]&&M[y][x]===M[y-1][x-1])c+=3}}return c+Math.floor(Math.abs(dark*20-N*N*10)/(N*N))*10};
  let bm=0,bc=Infinity;for(let m=0;m<8;m++){flip(m);fmtBits(m);const c=bad();if(c<bc){bc=c;bm=m}flip(m)}flip(bm);fmtBits(bm);return M;
}
/* Next season: same people and rules, fresh nights, ladder seeded by this season's order. */
function nextSeason(L,start,players){
  const c=JSON.parse(JSON.stringify(L)),order=L.style==='ladder'?ladderOrder(L,null,ratingMap(L,players)):standings(L).filter(r=>r.rank).map(r=>r.id);
  const m=/^(.*?)(\d+)$/.exec(L.name);delete c.id;
  return newLeague(Object.assign(c,{name:m?m[1]+(+m[2]+1):L.name+' 2',start,count:L.nights.filter(n=>n.status!=='off').length,seed:order,finals:null,members:c.members.filter(x=>!x.gone),teams:c.teams.filter(t=>!t.gone)}));
}
function ics(L){
  const e=s=>String(s).replace(/([\\;,])/g,'\\$1').replace(/\n/g,'\\n'),t=/^(\d{1,2}):(\d{2})$/.exec(L.time||'')||[0,18,0];
  const z=(d,min)=>{const x=addDays(d,Math.floor(min/1440));min%=1440;return x.replace(/-/g,'')+'T'+pad(Math.floor(min/60))+pad(min%60)+'00'},s=+t[1]*60+ +t[2];
  return['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//League night//EN'].concat(...L.nights.filter(n=>n.status!=='off').map(n=>['BEGIN:VEVENT','UID:'+n.id+'@league-night','DTSTAMP:'+today().replace(/-/g,'')+'T000000Z','DTSTART:'+z(n.date,s),'DTEND:'+z(n.date,s+(+L.mins||120)),'SUMMARY:'+e(L.name+' (night '+nightNo(L,n)+')'),'LOCATION:'+e(L.location),'END:VEVENT']),['END:VCALENDAR','']).join('\r\n');
}
return{DYN,knock,losses,alive,champ,canDraw,drawNext,zoneOn,zones,clock,courtClock,setClock,holdCourt,curRound,audit,fromCourtControl,qr,uid,K,shuffle,clamp,today,isISO,addDays,dow,fmt,DAYS,CADENCE,nextDate,makeDates,cadenceText,timeText,DEF,newNight,newLeague,played,held,isOver,currentNight,pushBack,redate,addNight,nightNo,member,isIn,teamOf,side,mates,spread,finalSub,finalSit,avail,seat,sitter,sitNext,lineup,units,ratingMap,meetings,planMix,circle,groupSizes,rankGroup,moved,ladderOrder,groupRounds,build,roundsOf,sitting,floor,swap,liveRound,canSub,refresh,strays,subIn,relineup,result,tally,standings,movers,tonightOrder,makeFinals,bracket,setFinal,roundName,COLS,nightRows,finalRows,toCSV,stamp,checkScore,parseCSV,parsePeople,parseMatches,findPerson,fromEventRunner,nextSeason,ics};
})();
if(typeof module!=='undefined')module.exports=E;
