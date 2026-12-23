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
  a.courts.forEach((c,i)=>{const k=a.m.filter(m=>m.grp===i+1).flatMap(m=>[E.K(...m.a),E.K(...m.b)]);A.equal(new Set(k).size,c.length===4?6:10)});
  const s=p=>13-+p.slice(1);a.m.forEach(m=>{const x=s(m.a[0])+s(m.a[1]),y=s(m.b[0])+s(m.b[1]);m.g=[x>=y?[11,5]:[5,11]]});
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
