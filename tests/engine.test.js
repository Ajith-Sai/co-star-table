const fs=require('fs');const E=require('../public/js/engine.js');
const dd=require('path').join(__dirname,'..','public','data')+'/';
E.loadData(['people.txt','films1.txt','films2.txt','films3.txt'].map(f=>fs.readFileSync(dd+f,'utf8')));
const {D}=E; console.log('people',D.people.length,'films',D.films.length);
let fails=0; const ck=(c,m)=>{ if(!c){fails++;console.log('FAIL',m);} };
const total=D.people.length;
function conserve(S,tag){ let n=S.draw.length+S.disc.length+(S.face>=0?1:0); S.pl.forEach(p=>n+=p.hand.length); ck(n===total,tag+' conservation '+n); }
// random playout
for (let g=0; g<60; g++) {
  const np=2+Math.floor(Math.random()*5); const S=E.newState('TEST','online');
  for(let i=0;i<np;i++) E.addPlayer(S,'P'+i,'pid'+i);
  ck(E.act(S,0,{t:'start'}),'start'); conserve(S,'deal');
  let steps=0;
  while(S.ph!=='over' && steps++<4000){
    S.rev++;
    if(S.ph==='turn'){
      const pi=S.tn, pl=E.playableOf(S,pi), r=Math.random();
      if(r<0.15) E.act(S,pi,{t:'hint',k:1});
      if(r>0.8 && pl.length){ const before=S.pl[pi].hand.length; E.act(S,pi,{t:'hint',k:2}); ck(S.hd.length===2&&S.pl[pi].hand.length===before+2,'hint2 draws 2'); ck(E.act(S,pi,{t:'hint',k:2})===false,'hint2 once'); }
      const cur=E.playableOf(S,pi);
      if(cur.length && Math.random()<0.9){ const c=(S.ha&&S.ha.c>=0)?S.ha:{c:cur[0].c,f:cur[0].f[0]}; ck(E.act(S,pi,{t:'claim',c:c.c,f:c.f}),'claim'); }
      else if(Math.random()<0.5 && S.pl[pi].hand.length){ // wrong claim
        const c=S.pl[pi].hand[0]; const f=Math.floor(Math.random()*D.films.length); E.act(S,pi,{t:'claim',c,f}); }
      else E.act(S,pi,{t:'nomatch'});
    } else if(S.ph==='review'){
      const r=Math.random();
      if(S.cl.k==='ok'){ if(r<0.2){ const o=(S.cl.p+1)%np; E.act(S,o,{t:'challenge'}); } else { const cp=S.cl.p; for(let i=0;i<np;i++) if(i!==cp) E.act(S,i,{t:'ack'}); if(S.ph==='review') E.act(S,-1,{t:'timeout'}); } }
      else { if(r<0.3) E.act(S,S.cl.p,{t:'dispute'}); else E.act(S,r<0.6?S.cl.p:-1,r<0.6?{t:'next'}:{t:'timeout'}); }
    } else if(S.ph==='vote'){
      for(let i=0;i<np;i++) E.act(S,i,{t:'vote',v:Math.random()<0.5?'y':'n'}); if(S.ph==='vote') E.act(S,-1,{t:'timeout'});
    }
    conserve(S,'step'); if(fails>5) break;
  }
  ck(S.ph==='over' || steps>=4000,'ended'); 
  if(S.ph==='over'){ ck(S.w>=0 && S.pl[S.w].hand.length===0,'winner empty'); ck(E.act(S,0,{t:'again'}),'again'); conserve(S,'again'); }
}
// view privacy
const S=E.newState('X','online'); E.addPlayer(S,'A','a'); E.addPlayer(S,'B','b'); E.act(S,0,{t:'start'});
const v0=E.view(S,0), v1=E.view(S,1);
ck(v0.players[0].hand&&!v0.players[1].hand,'view hides others'); ck(v1.players[1].hand&&!v1.players[0].hand,'view hides others 2');
ck(!JSON.stringify(v0).includes('pid'),'no pid in view');
// non-host cannot start / again
const S2=E.newState('Y','online'); E.addPlayer(S2,'A','a'); E.addPlayer(S2,'B','b'); ck(!E.act(S2,1,{t:'start'}),'non-host start'); ck(E.act(S2,0,{t:'start'}),'host start');
// host failover: seat0 offline -> seat1 is host
S2.ph='over'; S2.pl[0].on=0; ck(E.hostSeat(S2)===1,'hostSeat failover');
// no-playable hint2 no penalty
const S3=E.newState('Z','online'); E.addPlayer(S3,'A','a'); E.addPlayer(S3,'B','b'); E.act(S3,0,{t:'start'});
S3.pl[S3.tn].hand=[]; const n0=S3.pl[S3.tn].hand.length; E.act(S3,S3.tn,{t:'hint',k:2}); ck(S3.ha&&S3.ha.c===-1&&S3.pl[S3.tn].hand.length===0,'no playable: no penalty');
// song events: correct claim emits once; accept doesn't re-emit
const S4=E.newState('W','online'); E.addPlayer(S4,'A','a'); E.addPlayer(S4,'B','b'); E.act(S4,0,{t:'start'});
// force a playable pair
let found=false; for(const f of D.films){ if(f.m.length>=2){ const a=f.m[0],b=f.m[1]; S4.face=a; S4.pl[S4.tn].hand=[b, ...S4.pl[S4.tn].hand.filter(x=>x!==b&&x!==a)]; S4.draw=S4.draw.filter(x=>x!==a&&x!==b); S4.pl[1-S4.tn].hand=S4.pl[1-S4.tn].hand.filter(x=>x!==a&&x!==b); S4.film=f.i; found=true; ck(E.act(S4,S4.tn,{t:'claim',c:b,f:f.i}),'claim ok'); break; } }
ck(S4.ev&&S4.ev.id===1&&S4.ev.f>=0,'song emitted at claim'); E.act(S4,1-S4.tn===S4.cl.p?S4.tn:1-S4.cl.p,{t:'ack'}); ck(S4.ev.id===1,'no re-emit on accept');
console.log(fails?'FAILURES '+fails:'ENGINE OK');
