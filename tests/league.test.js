'use strict';
/* Run: node --test tests/*.test.js */
const test=require('node:test'),A=require('node:assert/strict'),E=require('../public/league/engine.js');
const mkP=n=>Array.from({length:n},(_,i)=>({id:'p'+i,name:'Player '+String.fromCharCode(65+i%26)+(i>25?'x':''),dupr:'AB'+(100+i),rating:4-i*.05}));
const league=(n,o)=>{const ps=mkP(n);return{ps,L:E.newLeague(Object.assign({start:'2027-01-05',count:6,members:ps.map(p=>({p:p.id}))},o))}};
const teams=ps=>Array.from({length:ps.length/2},(_,i)=>({id:'t'+i,a:ps[2*i].id,b:ps[2*i+1].id}));
const score=(n,f)=>n.m.forEach((m,i)=>{if(!E.played(m))m.g=[f?f(m,i):[11,i%9]]});
const games=(L,n)=>{const c={};E.units(L,n).forEach(u=>{c[u]=0});n.m.forEach(m=>(L.partners==='fixed'?[m.ta,m.tb]:m.a.concat(m.b)).forEach(u=>c[u]++));return Object.values(c)};
const noClash=n=>E.roundsOf(n).forEach(r=>{const x=n.m.filter(m=>m.r===r).flatMap(m=>m.a.concat(m.b));A.equal(new Set(x).size,x.length)});

test('dates: weekly, biweekly, twice a week, holidays, DST and year ends',()=>{
  A.deepEqual(E.makeDates('2026-12-22','weekly',3),['2026-12-22','2026-12-29','2027-01-05']);
  A.deepEqual(E.makeDates('2027-03-02','biweekly',3),['2027-03-02','2027-03-16','2027-03-30']);
  A.deepEqual(E.makeDates('2027-01-05','twice',5,2),['2027-01-05','2027-01-07','2027-01-12','2027-01-14','2027-01-19']);
  A.deepEqual(E.makeDates('2026-12-15','weekly',3,0,['2026-12-22']),['2026-12-15','2026-12-29','2027-01-05']);
  A.equal(E.cadenceText({cadence:'biweekly',start:'2027-01-05'}),'Every other Tuesday');
});
test('push back slides unplayed nights only; redate keeps played ones',()=>{
  const{L,ps}=league(8,{cadence:'biweekly',count:4});E.build(L,L.nights[0],ps);score(L.nights[0]);L.nights[0].status='done';
  A.equal(E.pushBack(L,L.nights[0].id),false);A.equal(E.pushBack(L,L.nights[1].id),true);
  A.deepEqual(L.nights.map(n=>n.date),['2027-01-05','2027-02-02','2027-02-16','2027-03-02']);
  L.cadence='weekly';E.redate(L);A.deepEqual(L.nights.map(n=>n.date),['2027-01-05','2027-01-12','2027-01-19','2027-01-26']);
});
test('mixer: 8 players, 7 rounds, everyone partners everyone at most twice and games are equal',()=>{
  const{L,ps}=league(8,{courts:2,rounds:7}),n=L.nights[0];A.equal(E.build(L,n,ps).n,14);noClash(n);
  A.deepEqual(new Set(games(L,n)),new Set([7]));const c={};n.m.forEach(m=>[m.a,m.b].forEach(t=>{const k=E.K(...t);c[k]=(c[k]||0)+1}));A.ok(Math.max(...Object.values(c))<=2);
});
test('mixer: every size from 4 to 40 is fair to one game and never double-books',()=>{
  for(let s=4;s<=40;s++){const{L,ps}=league(s,{courts:4,rounds:6}),n=L.nights[0];E.build(L,n,ps);noClash(n);const g=games(L,n);A.ok(Math.max(...g)-Math.min(...g)<=1,s+' players: '+g);n.m.forEach(m=>A.ok(m.ct<=4))}
});
test('mixer: second night avoids first night partners',()=>{
  const{L,ps}=league(16,{courts:4,rounds:5});const[a,b]=L.nights;E.build(L,a,ps);score(a);E.build(L,b,ps);
  const s=new Set(a.m.flatMap(m=>[E.K(...m.a),E.K(...m.b)])),rep=b.m.flatMap(m=>[E.K(...m.a),E.K(...m.b)]).filter(k=>s.has(k)).length;A.ok(rep<=2,'repeats '+rep);
});
test('rebuild after someone leaves keeps scored games',()=>{
  const{L,ps}=league(9,{courts:2,rounds:6}),n=L.nights[0];E.build(L,n,ps);n.m.filter(m=>m.r<=2).forEach(m=>{m.g=[[11,4]]});const old=JSON.stringify(n.m.filter(m=>m.r<=2));
  n.in.p3=false;E.build(L,n,ps,{from:3});A.equal(JSON.stringify(n.m.filter(m=>m.r<=2)),old);A.equal(Math.max(...E.roundsOf(n)),6);
  A.ok(n.m.filter(m=>m.r>2).every(m=>!m.a.concat(m.b).includes('p3')));
});
test('fixed teams: a season of biweekly nights covers every opponent before a rematch',()=>{
  const ps=mkP(16),L=E.newLeague({start:'2027-01-05',cadence:'biweekly',count:7,partners:'fixed',rounds:1,courts:4,members:ps.map(p=>({p:p.id})),teams:teams(ps)});
  L.nights.forEach(n=>{E.build(L,n,ps);score(n)});const s=new Set(L.nights.flatMap(n=>n.m.map(m=>E.K(m.ta,m.tb))));A.equal(s.size,28);
});
test('fixed teams: sub keeps the team record; missing partner sits the team out',()=>{
  const ps=mkP(9),L=E.newLeague({start:'2027-01-05',partners:'fixed',rounds:3,members:ps.map((p,i)=>({p:p.id,sub:i===8||undefined})),teams:teams(ps.slice(0,8))}),n=L.nights[0];
  n.in.p0=false;A.equal(E.units(L,n).length,3);n.subs.t0={p0:'p8'};A.equal(E.units(L,n).length,4);E.build(L,n,ps);score(n);
  A.equal(E.standings(L).find(r=>r.id==='t0').g,3);A.equal(E.standings(L,'players').find(r=>r.id==='p0').g,0);A.equal(E.standings(L,'players').find(r=>r.id==='p8').rank,0);
});
test('ladder: groups of 4 and 5 rotate every partner; movement and absences',()=>{
  const{L,ps}=league(13,{style:'ladder',rounds:3,courts:3,move:1}),[a,b]=L.nights;E.build(L,a,ps);noClash(a);
  A.deepEqual(a.courts.map(c=>c.length),[4,4,5]);A.deepEqual(a.courts[0],['p0','p1','p2','p3']);
  a.courts.forEach((c,i)=>{const k=a.m.filter(m=>m.grp===i+1).flatMap(m=>[E.K(...m.a),E.K(...m.b)]);A.equal(new Set(k).size,6)});
  const f=league(5,{style:'ladder',rounds:5,courts:1}),fn=f.L.nights[0];E.build(f.L,fn,f.ps);A.equal(new Set(fn.m.flatMap(m=>[E.K(...m.a),E.K(...m.b)])).size,10);A.deepEqual(games(f.L,fn),[4,4,4,4,4]);
  const s=p=>(13-+p.slice(1))**2;/* no two pairs tie */a.m.forEach(m=>{const x=s(m.a[0])+s(m.a[1]),y=s(m.b[0])+s(m.b[1]);m.g=[x>=y?[11,5]:[5,11]]});
  const mv=E.moved(L,a);A.equal(mv.flat().length,13);A.equal(new Set(mv.flat()).size,13);A.deepEqual(mv.map(c=>c.length),[4,4,5]);
  A.ok(mv[0].includes('p4'));A.ok(mv[1].includes('p3'));A.ok(mv[1].includes('p8'));A.ok(mv[2].includes('p7'));
  b.in.p0=false;E.build(L,b,ps);A.ok(!b.courts.flat().includes('p0'));A.equal(E.ladderOrder(L,L.nights[2],{}).length,13);
});
test('ladder: rebuild folds a short court and re-pool by results works',()=>{
  const{L,ps}=league(8,{style:'ladder',rounds:4,courts:2}),n=L.nights[0];E.build(L,n,ps);n.m.filter(m=>m.r===1).forEach(m=>{m.g=[[11,3]]});
  n.in.p7=false;E.build(L,n,ps,{from:2});noClash(n);A.ok(n.m.filter(m=>m.r>1).every(m=>!m.a.concat(m.b).includes('p7')));
  const x=league(8,{rounds:3,courts:2});E.build(x.L,x.L.nights[0],x.ps);score(x.L.nights[0]);const r=E.build(x.L,x.L.nights[0],x.ps,{style:'ladder',regroup:true,add:true,rounds:3,from:4});A.equal(r.n,6);noClash(x.L.nights[0]);
});
test('points, dropped nights, forfeits, trend',()=>{
  const{L}=league(4,{drop:1,count:3}),m=(a,b,g,ff)=>({id:E.uid('m'),r:1,ct:1,a,b,g:g?[g]:[],ff});
  L.nights[0].m=[m(['p0','p1'],['p2','p3'],[11,2])];L.nights[1].m=[m(['p0','p1'],['p2','p3'],[3,11])];L.nights[2].m=[m(['p0','p2'],['p1','p3'],null,'a')];
  const s=E.standings(L),g=i=>s.find(r=>r.id===i);A.equal(g('p0').pts,4);A.equal(g('p0').dropped.length,1);A.equal(g('p3').pts,3);A.equal(g('p0').pf,14);
  A.equal(E.nightRows(L.nights[2]).length,0);A.ok('p2' in E.movers(L));
});
test('floor shows one game per court and flags waiting players',()=>{
  const{L,ps}=league(8,{courts:2,rounds:3}),n=L.nights[0];E.build(L,n,ps);A.deepEqual(E.floor(L,n).map(f=>[f.ct,f.m.r,f.wait]),[[1,1,0],[2,1,0]]);
  n.m.find(m=>m.r===1&&m.ct===1).g=[[11,1]];const f=E.floor(L,n);A.equal(f[0].m.r,2);A.equal(f[0].wait,2);
});
test('swap within a round and with someone sitting',()=>{
  const{L,ps}=league(9,{courts:2,rounds:2}),n=L.nights[0];E.build(L,n,ps);const[a,b]=n.m.filter(m=>m.r===1),x=a.a[0],y=b.b[1],s=E.sitting(L,n,1)[0];
  A.equal(E.swap(L,n,1,a.id+'|a|0',b.id+'|b|1'),'');A.equal(a.a[0],y);A.equal(b.b[1],x);A.equal(E.swap(L,n,1,'sit|'+s,a.id+'|a|0'),'');A.equal(a.a[0],s);noClash(n);
  A.notEqual(E.swap(L,n,1,a.id+'|a|0',n.m.find(m=>m.r===2).id+'|a|0'),'');
});
test('finals: byes only in round one; changing a result clears what depended on it',()=>{
  const F={teams:[1,2,3,4,5,6].map(i=>({p:['a'+i,'b'+i]})),sc:{}};let b=E.bracket(F);A.equal(b[0].filter(x=>x.bye).length,2);A.ok(b[1].every(x=>!x.win));
  E.setFinal(F,'0-1',[[11,3]]);E.setFinal(F,'0-3',[[11,3]]);E.setFinal(F,'1-0',[[11,3]]);A.equal(E.bracket(F)[2][0].win,null);E.setFinal(F,'1-1',[[11,3]]);E.setFinal(F,'2-0',[[11,3]]);A.equal(E.bracket(F)[2][0].win.seed,1);
  E.setFinal(F,'1-0',[[3,11]]);A.equal(F.sc['2-0'],undefined);
});
test('DUPR CSV matches the import header and keeps commas quoted',()=>{
  const{L,ps}=league(4,{location:'Houston, TX',bo:3}),n=L.nights[0];n.m=[{id:'m',r:1,ct:1,a:['p0','p1'],b:['p2','p3'],g:[[11,3],[9,11],[11,8]]}];
  const c=E.toCSV(L,E.nightRows(n),ps).split('\n');A.equal(c[0],'matchType,event,date,playerA1,playerA1DuprId,playerA1ExternalId,playerA2,playerA2DuprId,playerA2ExternalId,playerB1,playerB1DuprId,playerB1ExternalId,playerB2,playerB2DuprId,playerB2ExternalId,teamAGame1,teamBGame1,teamAGame2,teamBGame2,teamAGame3,teamBGame3,teamAGame4,teamBGame4,teamAGame5,teamBGame5,location,scoreType');
  A.match(c[1],/^D,New league,2027-01-05,Player A,AB100,,.*,11,3,9,11,11,8,,,,,"Houston, TX",SIDEOUT$/);A.equal(E.parseMatches(c.join('\n'))[0].g.length,3);
});
test('people: plain lists, CSV, registration page, name matching',()=>{
  A.deepEqual(E.parsePeople('1. Anna Lee 3.52\nSam Ortiz, AB12CD, 3.1\nJosé Núñez'),[{name:'Anna Lee',dupr:'',rating:3.52},{name:'Sam Ortiz',dupr:'AB12CD',rating:3.1},{name:'José Núñez',dupr:'',rating:null}]);
  A.equal(E.parsePeople('name,dupr\nJo Park,XX11YY')[0].dupr,'XX11YY');
  const r=E.parsePeople('Lee, Anna\nAge: 40\nDUPR: AB12CD\nDUPR ID: AB12CD D: 3.512\n\nPark, Jo\nAge: 30\nWithdrawn - x');A.equal(r[0].name,'Anna Lee');A.equal(r[0].rating,3.512);A.equal(r[1].out,true);
  const l=[{name:'Anna Lee'},{name:'Anna Mills'},{name:'Sam Ortiz'}];A.equal(E.findPerson(l,'Anna M.'),l[1]);A.equal(E.findPerson(l,'anna'),null);A.equal(E.findPerson(l,'Ortiz, Sam'),l[2]);
});
test('old Event Runner backup, next season and calendar file',()=>{
  const o={v:1,event:{name:'Old',date:'2026-12-12'},players:mkP(4).map(p=>({...p,active:true})),teams:[{id:'x',a:'p0',b:'p1',keys:['p0|p1']},{id:'y',a:'p2',b:'p3',keys:['p2|p3']}],matches:[{id:'m',stage:'pp',round:1,a:['p0','p1'],b:['p2','p3'],games:[[11,6]]}],bracket:null};
  const L=E.fromEventRunner(o,p=>p);A.equal(L.nights[0].m.length,1);A.equal(E.standings(L)[0].w,1);
  const{L:S,ps}=league(8,{name:'Tuesday 1'});E.build(S,S.nights[0],ps);score(S.nights[0]);const N=E.nextSeason(S,'2027-03-02',ps);A.equal(N.name,'Tuesday 2');A.equal(N.nights.length,6);A.equal(N.seed.length,8);A.ok(!E.held(N.nights[0]));
  A.equal(E.ics(S).match(/BEGIN:VEVENT/g).length,6);A.match(E.ics(S),/DTSTART:20270105T183000/);
});

test('sitting: never twice in a row while at least half can play, including after rebuilds and added rounds',()=>{
  const check=(L,n,tag)=>{const rs=E.roundsOf(n);rs.slice(1).forEach((r,i)=>{const was=new Set(E.sitting(L,n,rs[i]));A.deepEqual(E.sitting(L,n,r).filter(u=>was.has(u)),[],tag+' round '+r)})};
  for(const style of ['mix','ladder'])for(let s=4;s<=32;s++){const c=Math.max(1,Math.ceil(s/8)),{L,ps}=league(s,{style,courts:style==='ladder'?8:c,rounds:7}),n=L.nights[0],tag=style+' '+s;
    E.build(L,n,ps);check(L,n,tag);n.m.filter(m=>m.r<=3).forEach(m=>{m.g=[[11,5]]});E.build(L,n,ps,{from:4});check(L,n,tag+' rebuilt');
    score(n);E.build(L,n,ps,{from:Math.max(...E.roundsOf(n))+1,add:true,rounds:2,style:'mix'});if(style==='mix'){check(L,n,tag+' added');const g=games(L,n);A.ok(Math.max(...g)-Math.min(...g)<=1,tag+' '+g)}}
  for(let t=5;t<=16;t++){const ps=mkP(t*2),L=E.newLeague({start:'2027-01-05',partners:'fixed',rounds:6,courts:Math.ceil(t/4),members:ps.map(p=>({p:p.id})),teams:teams(ps)}),n=L.nights[0];E.build(L,n,ps);check(L,n,'teams '+t)}
});

const inOnce=n=>E.roundsOf(n).forEach(r=>{const x=n.m.filter(m=>m.r===r).flatMap(m=>m.a.concat(m.b));A.equal(new Set(x).size,x.length,'round '+r)});
test('injury: the sub finishes the game, later rounds rebuild, other courts are untouched',()=>{
  for(const style of ['mix','ladder'])for(let s=5;s<=20;s++){const{L,ps}=league(s,{style,courts:Math.ceil(s/8)+(style==='ladder'?3:0),rounds:6}),n=L.nights[0];E.build(L,n,ps);
    n.m.filter(m=>m.r===1).forEach(m=>{m.g=[[11,6]]});const live=E.liveRound(L,n),m=E.floor(L,n)[0].m,p=m.a[1],scored=JSON.stringify(n.m.filter(E.played)),others=JSON.stringify(n.m.filter(x=>x.r===live&&x!==m&&!E.played(x)&&!x.a.concat(x.b).includes(p)));
    const c=E.canSub(L,n,m)[0];if(!c)continue;const x=E.subIn(L,n,ps,m.id,p,c.p,true);A.equal(x.err,undefined);inOnce(n);A.equal(m.a[1],c.p);A.equal(m.id,n.m.find(y=>y.id===m.id).id);
    A.equal(JSON.stringify(n.m.filter(E.played)),scored);A.equal(JSON.stringify(n.m.filter(x=>x.r===live&&x!==m&&!E.played(x))),others,style+s);
    A.equal(x.stuck.length,0);A.ok(n.m.filter(y=>!E.played(y)).every(y=>!y.a.concat(y.b).includes(p)));A.ok(Math.max(...E.roundsOf(n))<=6)}
});
test('injury: walk-on, this game only, fixed team sub, and a sub who is replaced again',()=>{
  const{L,ps}=league(8,{courts:2,rounds:5}),n=L.nights[0];ps.push({id:'w1',name:'Walk On'},{id:'w2',name:'Two'});L.members.push({p:'w1',sub:true},{p:'w2',sub:true});E.build(L,n,ps);
  const m=n.m[0],later=JSON.stringify(n.m.slice(2)),p=m.b[0];A.deepEqual(E.canSub(L,n,m).map(x=>x.p),['w1','w2']);
  E.subIn(L,n,ps,m.id,p,'w1',false);A.equal(m.b[0],'w1');A.equal(JSON.stringify(n.m.slice(2)),later);A.equal(E.strays(L,n).length,0);A.ok(E.subIn(L,n,ps,m.id,'w1',n.m[1].a[0],true).err);
  const q=mkP(8).concat({id:'s1',name:'S1'},{id:'s2',name:'S2'}),F=E.newLeague({start:'2027-01-05',partners:'fixed',rounds:3,courts:2,members:q.map((x,i)=>({p:x.id,sub:i>7||undefined})),teams:teams(q.slice(0,8))}),k=F.nights[0];E.build(F,k,q);
  const g=k.m.find(x=>x.r===1&&(x.ta==='t0'||x.tb==='t0'));E.subIn(F,k,q,g.id,'p0','s1',true);A.equal(k.m.filter(x=>x.a.concat(x.b).includes('s1')).length,3);E.subIn(F,k,q,g.id,'s1','s2',true);A.equal(k.m.filter(x=>x.a.concat(x.b).includes('s2')).length,3);A.equal(E.strays(F,k).length,0);inOnce(k);
});
test('leaving, arriving, and games kept out of DUPR',()=>{
  const{L,ps}=league(12,{courts:2,rounds:6}),n=L.nights[0];E.build(L,n,ps);const p=n.m[0].a[0];n.in[p]=false;A.ok(E.strays(L,n).length);const x=E.refresh(L,n,ps);A.equal(x.stuck.length,0);inOnce(n);
  n.in[p]=true;E.refresh(L,n,ps);A.ok(n.m.some(m=>m.r>1&&m.a.concat(m.b).includes(p)));A.equal(Math.max(...E.roundsOf(n)),6);score(n);n.m[0].nd=true;A.equal(E.nightRows(n).length,n.m.length-1);
});

const trio=(t,o)=>{const ps=mkP(t*3).concat({id:'s1',name:'S1'},{id:'s2',name:'S2'});
  return{ps,L:E.newLeague(Object.assign({start:'2027-01-05',cadence:'once',size:3,partners:'fixed',rounds:6,courts:Math.floor(t/2),members:ps.map((p,i)=>({p:p.id,sub:i>=t*3||undefined})),teams:Array.from({length:t},(_,i)=>({id:'t'+i,a:'p'+3*i,b:'p'+(3*i+1),c:'p'+(3*i+2)}))},o))}};
const own=(L,m,s)=>E.avail(L,L.nights.find(n=>n.m.includes(m)),E.teamOf(L,m['t'+s]));
test('3v3: two on court, third rotates, even games, nobody sits twice running unless the whole team is off',()=>{
  for(const style of ['mix','ladder'])for(const t of [2,4,5,6,8,11]){const{L,ps}=trio(t,{style,courts:style==='ladder'?8:Math.floor(t/2)}),n=L.nights[0];A.equal(E.build(L,n,ps).err,undefined);noClash(n);
    const check=()=>L.teams.forEach(T=>{const c={},ms=n.m.filter(m=>m.ta===T.id||m.tb===T.id).sort((a,b)=>a.r-b.r).map(m=>m.ta===T.id?[m,'a']:[m,'b']);let was=null;
      ms.forEach(([m,s])=>{A.equal(m[s].length,2);const x=E.mates(T).find(p=>!m[s].includes(p));A.notEqual(x,was);was=x;m[s].forEach(p=>{c[p]=(c[p]||0)+1})});const v=E.mates(T).map(p=>c[p]||0);A.ok(Math.max(...v)-Math.min(...v)<=1,style+t+' '+v)});
    check();n.m.filter(m=>m.r<=2).forEach(m=>{m.g=[[11,4]]});const kept=JSON.stringify(n.m.filter(E.played));E.build(L,n,ps,{from:3});check();A.equal(JSON.stringify(n.m.filter(E.played)),kept);
    score(n);const rows=E.nightRows(n);A.equal(rows.length,n.m.length);A.ok(!/undefined/.test(E.toCSV(L,rows,ps)))}
});
test('3v3: injury with teammate, outside sub, one game only, missing players, choosing who sits',()=>{
  const{L,ps}=trio(6),n=L.nights[0];E.build(L,n,ps);const m=n.m[0],T=E.teamOf(L,m.ta),p=m.a[0],mate=m.a[1],third=E.sitter(L,n,m,'a'),draw=n.m.map(x=>x.ta+x.tb).join(),other=JSON.stringify(n.m[1]);
  const c=E.canSub(L,n,m,p);A.equal(c[0].p,third);A.ok(c[0].mate);A.ok(!E.canSub(L,n,m,p).slice(1).some(x=>x.p[0]==='p'));
  A.equal(E.subIn(L,n,ps,m.id,p,third,true).stuck.length,0);A.deepEqual(m.a.slice().sort(),[mate,third].sort());A.equal(n.m.map(x=>x.ta+x.tb).join(),draw,'draw stands');A.equal(JSON.stringify(n.m[1]),other);
  A.ok(n.m.every(x=>!x.a.concat(x.b).includes(p)));A.equal(n.m.filter(x=>x.a.concat(x.b).includes(third)).length,6);
  A.equal(E.subIn(L,n,ps,m.id,mate,'s1',true).err,undefined);A.ok(m.a.includes('s1')&&m.a.includes(third));A.ok(n.m.every(x=>!x.a.concat(x.b).includes(mate)));
  n.in[third]=false;A.equal(E.lineup(L,n,T),null);A.ok(E.strays(L,n).length>0);
  const q=trio(4),k=q.L.nights[0];E.build(q.L,k,q.ps);const g=k.m[0],out=g.b[1],in3=E.sitter(q.L,k,g,'b');E.subIn(q.L,k,q.ps,g.id,out,in3,false);A.ok(g.b.includes(in3));A.ok(k.m.some(x=>x.r>1&&x.a.concat(x.b).includes(out)));A.ok(E.isIn(q.L,k,out));
  const h=k.m.find(x=>x.r===3),was=E.sitter(q.L,k,h,'a');A.ok(E.sitNext(q.L,k,h.id,'a'));const now=E.sitter(q.L,k,h,'a');A.notEqual(now,was);E.relineup(q.L,k);A.equal(E.sitter(q.L,k,h,'a'),now,'hand pick holds');noClash(k);
  const w=k.m.filter(x=>x.r===5);if(w.length>1){A.equal(E.swap(q.L,k,0,w[0].id+'|a',w[1].id+'|a'),'');w.forEach(x=>['a','b'].forEach(s=>{A.equal(x[s].length,2);A.ok(x[s].every(z=>own(q.L,x,s).includes(z)))}))}
});
test('3v3 bracket: rotation, choosing who sits, a sub, and playing on with two',()=>{
  const{L,ps}=trio(4),n=L.nights[0];E.build(L,n,ps);score(n,m=>m.ta<m.tb?[11,5]:[5,11]);const F=L.finals=E.makeFinals(L,4);A.equal(F.teams[0].p.length,3);
  let x=E.bracket(F)[0][0];A.equal(x.a.on.length,2);const off=x.a.off;A.ok(E.finalSit(F,'0-0','a'));A.notEqual(E.bracket(F)[0][0].a.off,off);const on=E.bracket(F)[0][0].a.on;
  E.setFinal(F,'0-0',[[11,4]]);E.setFinal(F,'0-1',[[11,4]]);let y=E.bracket(F)[1][0];A.ok(on.includes(y.a.off),'rested player comes in');A.deepEqual(E.finalRows(F)[0].a,on);
  A.equal(E.finalSub(F,1,on[0],F.teams[1].p[0]),false);A.ok(E.finalSub(F,1,on[0],'s2'));A.deepEqual(E.bracket(F)[0][0].a.on,on);A.ok(E.bracket(F)[1][0].a.p.includes('s2'));
  A.ok(E.finalSub(F,1,'s2',on[1]));y=E.bracket(F)[1][0];A.equal(y.a.on.length,2);A.ok(!y.a.on.includes('s2'));E.setFinal(F,'1-0',[[11,9]]);A.equal(E.finalRows(F).length,3);A.ok(E.finalRows(F).every(r=>r.a.length===2&&r.b.length===2));
  A.equal(E.cadenceText({start:'2027-01-05',cadence:'biweekly',size:3,partners:'fixed'}),'3v3, every other Tuesday');A.equal(E.nextSeason(L,'2027-05-04',ps).size,3);
});

/* ---------- features brought over from Court Control ---------- */
const pairs=(t,o)=>{const ps=mkP(t*2);return{ps,L:E.newLeague(Object.assign({start:'2027-01-05',cadence:'once',partners:'fixed',courts:4,rounds:5,members:ps.map(p=>({p:p.id})),teams:teams(ps)},o))}};
const finishRound=(n,f)=>n.m.filter(m=>!E.played(m)).forEach(m=>{m.g=[f?f(m):Math.random()<.5?[11,6]:[6,11]]});
test('knockout and double knockout end with one team, and losers never come back',()=>{
  for(const [style,max] of [['single',1],['double',2]])for(const t of [2,3,5,8,11])for(const courts of [1,2,6]){const{L,ps}=pairs(t,{style,courts}),n=L.nights[0];A.equal(E.build(L,n,ps).err,undefined);let k=0;
    for(;;){const out=L.teams.map(x=>x.id).filter(i=>E.losses(n,i)>=max),r=Math.max(...n.m.map(m=>m.r));n.m.filter(m=>m.r===r).forEach(m=>{A.ok(!out.includes(m.ta)&&!out.includes(m.tb));A.notEqual(m.ta,m.tb)});noClash(n);A.equal(E.champ(L,n),null);finishRound(n);if(!E.canDraw(L,n))break;A.equal(E.drawNext(L,n,ps).err,undefined);A.ok(++k<60)}
    const w=E.champ(L,n);A.ok(w);A.equal(E.tonightOrder(L,n)[0],w);A.equal(E.losses(n,w)<max,true);const g=n.m.length;A.ok(max===1?g===t-1:g===2*t-2||g===2*t-1,style+t+' '+g)}
});
test('rivalry: draws from records, no early rematch, stops after the last round, nobody sits twice running',()=>{
  const{L,ps}=pairs(9,{style:'rival',courts:4,rounds:6}),n=L.nights[0];E.build(L,n,ps);while(finishRound(n),E.canDraw(L,n))E.drawNext(L,n,ps);
  A.equal(E.roundsOf(n).length,6);A.ok(E.audit(L,n).rows.every(x=>x.twice===0));const c={};n.m.filter(m=>m.r<=4).forEach(m=>{const k=E.K(m.ta,m.tb);c[k]=(c[k]||0)+1});A.ok(Object.values(c).every(v=>v===1));A.equal(E.champ(L,n),null);
});
test('head starts are shared evenly, do not count as points, and stay out of DUPR',()=>{
  for(const N of [12,16,18]){const{L,ps}=league(N,{courts:3,rounds:9,hc:true}),n=L.nights[0];E.build(L,n,ps);A.ok(n.m.some(m=>m.h[0]||m.h[1]));A.ok(n.m.every(m=>[0,3,6].includes(m.h[0])&&[0,3,6].includes(m.h[1])&&!(m.h[0]&&m.h[1])));
    E.audit(L,n).rows.forEach(x=>A.ok(Math.abs(x.up-x.dn)<=2,N+' '+x.up+'/'+x.dn))}
  const{L,ps}=league(4,{courts:1,rounds:1,hc:true}),n=L.nights[0];E.build(L,n,ps);const m=n.m[0];m.h=[3,0];m.g=[[11,9]];const T=E.tally(L,[n]);A.equal(T[m.a[0]].pf,8);A.equal(T[m.b[0]].pa,8);A.equal(T[m.a[0]].w,1);A.equal(E.nightRows(n).length,0);m.h=[0,0];A.equal(E.nightRows(n).length,1);
});
test('race compares the same number of games, and a tie is half a win',()=>{
  const{L,ps}=league(5,{courts:1,rounds:4,rank:'race',raceTo:20}),n=L.nights[0];E.build(L,n,ps);n.m.forEach(m=>{m.g=[[11,7]]});const st=E.standings(L),k=Math.min(...st.map(r=>r.g));A.ok(st.every(r=>r.k===k&&r.pts<=11*k));A.ok(st[0].pts>=st[1].pts);A.equal(st[0].hit,st[0].pts>=20);
  const q=league(4,{courts:1,rounds:1}),x=q.L.nights[0];E.build(q.L,x,q.ps);x.m[0].g=[[8,8]];const s=E.standings(q.L);A.ok(s.every(r=>r.t===1&&r.pct===.5&&r.pts===1.5));
});
test('new players keep to their own courts, after mixed rounds if asked',()=>{
  const{L,ps}=league(17,{courts:4,rounds:6,zone:'mix',zoneMix:2,zoneCts:2}),n=L.nights[0];L.members.forEach((m,i)=>{if(i<7)m.nu=true});E.build(L,n,ps);noClash(n);
  const nu=p=>E.member(L,p).nu;n.m.filter(m=>m.r>2).forEach(m=>{const v=m.a.concat(m.b).map(p=>!!nu(p));A.ok(v.every(x=>x===v[0]));A.equal(m.z,v[0]?'n':'e');A.equal(m.ct<=1,v[0])});A.ok(n.m.filter(m=>m.r<=2).every(m=>!m.z));A.equal(E.roundsOf(n).length,6);
  L.members.forEach((m,i)=>{if(i>1)delete m.nu});n.m=[];A.ok(E.build(L,n,ps).mixed);
});
test('round clock: pause all, one court held for an injury, extra minute, next round starts fresh',()=>{
  const{L,ps}=league(8,{courts:2,rounds:3,end:'timed',rmin:10}),n=L.nights[0];E.build(L,n,ps);const T=1e12,[a,b]=n.m;A.equal(E.clock(L,n,T).left,600);A.equal(E.courtClock(L,n,a,T),null);
  E.setClock(L,n,'start',T);A.equal(E.clock(L,n,T+60e3).left,540);a.hold=1;E.holdCourt(L,n,a,true,T+60e3);A.equal(E.courtClock(L,n,a,T+200e3).left,540);A.equal(E.courtClock(L,n,b,T+200e3).left,400);
  E.setClock(L,n,'pause',T+200e3);E.setClock(L,n,'start',T+300e3);A.equal(E.courtClock(L,n,a,T+310e3).left,540,'held court stays held');delete a.hold;E.holdCourt(L,n,a,false,T+310e3);A.equal(E.courtClock(L,n,a,T+320e3).left,530);A.equal(E.clock(L,n,T+320e3).left,380);
  E.setClock(L,n,'add',T+320e3);A.equal(E.clock(L,n,T+320e3).left,440);A.equal(E.clock(L,n,T+9e6).left,0);a.g=[[7,6]];b.g=[[5,5]];const c=E.clock(L,n,T+9e6);A.equal(c.r,2);A.equal(c.left,600);A.equal(c.run,false);
});
test('Court Control backups open with scores, subs, teams, forfeits and voids',()=>{
  const P=i=>({id:'x'+i,name:'P '+i,rating:3.5,team:'T'+Math.floor(i/3),from:1,to:60,checkedIn:i!==11,arrivedAt:'',note:'secret',isNew:i<4}),m=(i,o)=>Object.assign({id:'r1c'+i,court:i,a:['x0','x1'],b:['x3','x4'],ta:'T0',tb:'T1',ha:0,hb:0,sa:11,sb:7,status:'final'},o);
  const ev=(format,ms,o)=>Object.assign({id:'e',title:'<b>Thu</b>',format,courts:[1,2],roundCount:9,minutes:12,mode:'timed',target:11,raceTarget:75,players:Array.from({length:12},(_,i)=>P(i)),rounds:[{number:1,matches:ms,byes:[]}],current:1,status:'live',createdAt:'2026-12-10T18:00:00Z',timer:{}},o),open=e=>{const ps={};return E.fromCourtControl(e,p=>ps[p.id]=ps[p.id]||{id:'my'+p.id})};
  let L=open(ev('unlucky',[m(1,{ha:3,sa:11,substitutions:[{out:'x9',in:'x0'}]}),m(2,{a:['x5','x6'],b:['x7','x8'],status:'void'})])),n=L.nights[0];A.equal(n.m.length,1);A.deepEqual(n.m[0].h,[3,0]);A.deepEqual(n.m[0].sb,[['myx9','myx0']]);A.equal(L.end,'timed');A.equal(L.rmin,12);A.ok(L.hc);A.ok(L.members[0].nu);A.equal(E.isIn(L,n,'myx11'),false);A.ok(!JSON.stringify(L).includes('secret'));
  L=open(ev('draft',[m(1),m(2,{a:['x6','x7'],b:['x9','x10'],ta:'T2',tb:'T3',winner:'b',reason:'Forfeit: hurt'})]));n=L.nights[0];A.equal(E.side(L),3);A.equal(L.teams.length,4);A.equal(n.m[1].ff,'b');A.equal(E.standings(L).filter(r=>r.g).length,4);
  L=open(ev('race',[m(1)]));A.equal(L.rank,'race');A.equal(L.raceTo,75);
  const two=ev('single',[m(1)],{status:'complete',players:[0,1,3,4].map(P)});L=open(two);A.equal(L.style,'single');A.equal(L.nights[0].status,'done');A.throws(()=>open({title:'x'}));
});
test('a QR code has the right size and fixed patterns, and refuses text that is too long',()=>{
  const q=E.qr('https://claude.ai/artifact/abcdefghijk');A.equal(q.length,29);A.ok(q.every(r=>r.length===29));A.equal(q[0].slice(0,7).join(''),'1111111');A.equal(q[21][8],1);A.equal(E.qr('x'.repeat(213)).length,57);A.equal(E.qr('x'.repeat(214)),null);
});
