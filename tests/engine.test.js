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
      if(r>0.8 && pl.length){ const before=S.pl[pi].hand.length; ck(E.act(S,pi,{t:'hint',k:2}),'clue'); ck(S.hl===2&&S.pl[pi].hand.length===before&&S.ha&&S.ha.c>=0,'clue draws nothing'); const v=E.view(S,pi); ck(v.ha&&v.ha.f===-1&&v.ha.c===S.ha.c&&S.pl[pi].hand.includes(v.ha.c)&&E.shared(v.ha.c,S.face).length>0,'clue hides the film but says which card it is for'); ck(E.act(S,pi,{t:'hint',k:2})===false,'clue once'); if(Math.random()<0.5){ ck(E.act(S,pi,{t:'hint',k:3}),'film name'); ck(E.view(S,pi).ha.f>=0&&S.hl===3,'film name shown'); } }
      const cur=E.playableOf(S,pi);
      if(cur.length && Math.random()<0.9){ const c=(S.ha&&S.ha.c>=0)?S.ha:{c:cur[0].c,f:cur[0].f[0]}; ck(E.act(S,pi,{t:'claim',c:c.c,f:c.f}),'claim'); }
      else if(Math.random()<0.5 && S.pl[pi].hand.length){ // wrong claim
        const c=S.pl[pi].hand[0]; const f=Math.floor(Math.random()*D.films.length); E.act(S,pi,{t:'claim',c,f}); }
      else E.act(S,pi,{t:'nomatch'});
    } else if(S.ph==='review'){
      const r=Math.random();
      if(S.cl.k==='ok'){ if(r<0.2){ const o=(S.cl.p+1)%np; E.act(S,o,{t:'challenge'}); } else { const cp=S.cl.p; for(let i=0;i<np;i++) if(i!==cp) E.act(S,i,{t:'ack'}); if(S.ph==='review') E.act(S,-1,{t:'timeout'}); } }
      else { if(r<0.3) E.act(S,S.cl.p,{t:'dispute'}); else E.act(S,r<0.6?S.cl.p:-1,r<0.6?{t:'next'}:{t:'timeout'}); }
    } else if(S.ph==='check'){
      const r=Math.random(); if(r<0.4) E.act(S,-1,{t:'webres',id:S.cl.id,r:{st:'yes',pg:'X (film)',url:'https://en.wikipedia.org/wiki/X_(film)',a:1,b:1}}); else if(r<0.8) E.act(S,-1,{t:'webres',id:S.cl.id,r:{st:'no',a:1,b:0}}); else E.act(S,-1,{t:'timeout'});
      ck(S.ph!=='check','check phase always ends');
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
// hints: 5 / 2 / -3 points, a clue is a third person from the film, skip draws 1 for nothing
function force(T){ for(const f of D.films){ if(f.m.length>=3){ const a=f.m[0],b=f.m[1],pi=T.tn; T.face=a; T.pl.forEach(p=>{p.hand=p.hand.filter(x=>x!==a&&x!==b);}); T.draw=T.draw.filter(x=>x!==a&&x!==b); T.pl[pi].hand.unshift(b); return {a,b,f}; } } }
for(const k of [0,1,2,3]){ const T=E.newState('H'+k,'online'); E.addPlayer(T,'A','a'); E.addPlayer(T,'B','b'); E.act(T,0,{t:'start'}); const pi=T.tn, F=force(T);
  for(let h=1;h<=k;h++) ck(E.act(T,pi,{t:'hint',k:h}),'hint '+h+' accepted');
  if(k>=2){ const v=E.view(T,pi); ck(v.ha.x>=0&&F.f.m.includes(v.ha.x)&&v.ha.x!==F.a&&v.ha.x!==F.b,'clue is a third person from the film'); ck(v.ha.c>=0&&T.pl[pi].hand.includes(v.ha.c)&&E.shared(v.ha.c,T.face).length>0&&D.films[T.ha.f].set.has(v.ha.c)&&D.films[T.ha.f].set.has(v.ha.x),'clue names the card of your hand it is for, and its star is in that same film'); ck((v.ha.f>=0)===(k===3),'film name only after hint 3'); ck(!E.view(T,1-pi).ha,'other players see no hint'); }
  E.act(T,pi,{t:'claim',c:F.b,f:F.f.i}); E.act(T,1-pi,{t:'ack'}); ck(T.pl[pi].pts===E.PTS[k]&&T.ph==='turn','tier '+k+' scores '+E.PTS[k]+' (got '+T.pl[pi].pts+')'); }
ck(E.PTS.join()==='10,5,2,-3','points table is 10, 5, 2, -3');
{ const T=E.newState('HS','online'); E.addPlayer(T,'A','a'); E.addPlayer(T,'B','b'); E.act(T,0,{t:'start'}); const pi=T.tn, n=T.pl[pi].hand.length, pts=T.pl[pi].pts; E.act(T,pi,{t:'nomatch'}); ck(T.pl[pi].hand.length===n+1&&T.pl[pi].pts===pts,'skip: draw 1, no points'); }
{ const T=E.newState('HN','online'); E.addPlayer(T,'A','a'); E.addPlayer(T,'B','b'); E.act(T,0,{t:'start'}); const pi=T.tn; T.pl[pi].hand=T.pl[pi].hand.filter(c=>!E.shared(c,T.face).length); ck(E.act(T,pi,{t:'hint',k:2})&&E.view(T,pi).ha.none===1&&T.hl===0,'nothing to play: hints say so and cost nothing'); ck(!E.act(T,pi,{t:'hint',k:3}),'and give nothing more'); }
{ const T=E.newState('HV','online'); E.addPlayer(T,'A','a'); E.addPlayer(T,'B','b'); ck(E.view(T,0).vs===1,'video window starts medium'); ck(!E.act(T,1,{t:'vsize',n:2}),'only the table creator sets the video size'); ck(E.act(T,0,{t:'vsize',n:2})&&E.view(T,1).vs===2,'creator sets it, everyone sees it'); ck(!E.act(T,0,{t:'vsize',n:9}),'bad size refused'); }
// Wikipedia check before a verdict
function table(){ const T=E.newState('WC','online'); E.addPlayer(T,'A','a'); E.addPlayer(T,'B','b'); E.act(T,0,{t:'start'}); return T; }
function wrongFilm(T,card){ return D.films.find(f=>!f.set.has(card)||!f.set.has(T.face)).i; }
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0], hand0=T.pl[pi].hand.length, f=wrongFilm(T,card); let asked=null; E.hooks.check=(S,cl)=>{asked=cl.id;};
  ck(E.act(T,pi,{t:'claim',c:card,f}),'wrong claim accepted'); ck(T.ph==='check'&&asked===T.cl.id,'wrong claim waits for the web check'); ck(T.pl[pi].hand.length===hand0,'nothing drawn while checking');
  ck(!E.act(T,pi,{t:'webres',id:T.cl.id,r:{st:'yes'}}),'a player cannot send the web result'); ck(!E.act(T,-1,{t:'webres',id:T.cl.id+5,r:{st:'yes'}}),'a result for another claim is ignored'); ck(T.ph==='check','still checking');
  const V=E.view(T,1); ck(V.ph==='check'&&V.cl.k==='bad'&&V.cl.drew.length===0&&V.dl>=0,'everyone sees the check');
  ck(E.act(T,-1,{t:'webres',id:T.cl.id,r:{st:'no',pg:'Some film',url:'https://evil.example/x',a:1,b:0}}),'web says no'); ck(T.ph==='review'&&T.cl.k==='bad'&&T.cl.drew.length===1&&T.pl[pi].hand.length===hand0+1,'no: wrong verdict, draws 1'); ck(T.cl.web.url==='','a link that is not Wikipedia is dropped'); ck(T.cl.web.im===''&&T.cl.web.src==='wiki','no IMDb link and the Wikipedia source by default'); ck(E.view(T,1).cl.web.st==='no','result is shown to the table');
  ck(E.act(T,pi,{t:'dispute'}),'dispute still possible after a web no'); }
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0], f=wrongFilm(T,card); let logged=0; E.hooks.check=()=>{}; E.hooks.webok=()=>{logged++;};
  E.act(T,pi,{t:'claim',c:card,f}); const id=T.cl.id; ck(E.act(T,-1,{t:'webres',id,r:{st:'yes',pg:'Eega (film)',url:'https://en.wikipedia.org/wiki/Eega_(film)',a:1,b:1}}),'web says yes');
  ck(T.ph==='review'&&T.cl.k==='ok'&&T.cl.wk===1&&T.cl.drew.length===0&&logged===1,'yes: the play counts, no card drawn'); ck(E.view(T,1).cl.web.url.startsWith('https://en.wikipedia.org/wiki/'),'link kept');
  const o=1-pi; E.act(T,o,{t:'ack'}); ck(T.ph==='turn'&&T.pl[pi].pts===10&&T.face===card,'accepted: scored and card on the table'); E.hooks.webok=null; }
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0], f=wrongFilm(T,card); E.act(T,pi,{t:'claim',c:card,f}); ck(E.act(T,-1,{t:'timeout'}),'timeout while checking'); ck(T.ph==='review'&&T.cl.k==='bad'&&T.cl.web.st==='unk','timeout falls back to the film list'); }
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0]; E.act(T,pi,{t:'claim',c:card,f:-1,q:'  Some <b>film</b>\n name '}); ck(T.ph==='check'&&T.cl.k==='unl'&&T.cl.q==='Some bfilm/b name','unlisted film with a typed name is looked up (markup removed)');
  E.act(T,-1,{t:'webres',id:T.cl.id,r:{st:'no'}}); ck(T.ph==='vote'&&T.vt.k==='unl','web could not confirm: the table votes'); }
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0]; E.act(T,pi,{t:'claim',c:card,f:-1,q:'Unknown Film'}); E.act(T,-1,{t:'webres',id:T.cl.id,r:{st:'yes',pg:'Unknown Film',url:'https://en.wikipedia.org/wiki/Unknown_Film',a:1,b:1}});
  ck(T.ph==='review'&&T.cl.k==='ok'&&T.cl.f===-1,'unlisted film confirmed on the web is accepted'); E.act(T,1-pi,{t:'ack'}); ck(T.ph==='turn'&&T.lf===-1,'accepted without a song'); }
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0]; E.act(T,pi,{t:'claim',c:card,f:-1}); ck(T.ph==='vote','unlisted with no name goes straight to the table'); }
{ const L=E.newState('LOCAL','local'); E.addPlayer(L,'A',''); E.addPlayer(L,'B',''); E.deal(L); const card=L.pl[L.tn].hand[0], f=wrongFilm(L,card); E.hooks.check=()=>{};
  E.act(L,L.tn,{t:'claim',c:card,f}); ck(L.ph==='check','same-phone game also checks'); E.act(L,-1,{t:'webres',id:L.cl.id,r:{st:'yes',a:1,b:1}}); ck(L.ph==='review'&&L.cl.k==='ok','same-phone: yes is accepted'); E.act(L,L.tn,{t:'next'}); ck(L.ph==='turn','same-phone: next player'); }
E.hooks.check=null;
// the player chooses which playable card the clue is about, and the clue names the film's lead
{ const T=table(), pi=T.tn; const a=D.people.findIndex(p=>p.films.length>=8); T.face=a;
  const fa=D.people[a].films, b=D.films[fa[0]].m.find(i=>i!==a), c=D.films[fa[fa.length-1]].m.find(i=>i!==a&&i!==b), dud=D.people.findIndex((p,i)=>i!==a&&i!==b&&i!==c&&!E.shared(i,a).length);
  T.pl.forEach(p=>{p.hand=p.hand.filter(x=>x!==a&&x!==b&&x!==c&&x!==dud);}); T.draw=T.draw.filter(x=>x!==a&&x!==b&&x!==c&&x!==dud); T.pl[pi].hand.unshift(dud,b,c);
  ck(!E.act(T,pi,{t:'hint',k:2,c:dud}),'a clue for a card that cannot play is refused'); ck(T.hl===0&&!T.ha,'and nothing was used up');
  ck(E.act(T,pi,{t:'hint',k:2,c}),'clue for the card the player picked'); ck(T.ha.c===c&&E.view(T,pi).ha.c===c,'the clue is about that card, and the player is told which');
  const ff=D.films[T.ha.f], lead=ff.m.map((i,r)=>({i,r})).find(x=>x.i!==c&&x.i!==a&&x.r<5&&'HE'.includes(D.people[x.i].role));
  if(lead) ck(T.ha.x===lead.i,'the clue is the first-billed hero or heroine who is not in play'); else ck(T.ha.x!==c&&T.ha.x!==a,'clue is a third person');
  ck(E.act(T,pi,{t:'hint',k:3}),'the film name follows, for the same card'); ck(T.ha.c===c,'still about the same card'); }
// who was in the film is shown after every answer, right or wrong
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0], f=wrongFilm(T,card); E.hooks.check=()=>{}; E.act(T,pi,{t:'claim',c:card,f});
  ck(E.act(T,-1,{t:'webres',id:T.cl.id,r:{st:'no',pg:'X',a:0,b:0,cast:[3,4]}}),'web says no'); const v=E.view(T,pi);
  ck(JSON.stringify(v.cl.cast)===JSON.stringify(D.films[f].m.slice(0,14)),'a listed film shows its own cast, lead first'); }
{ const T=table(), pi=T.tn, card=T.pl[pi].hand[0]; E.hooks.check=()=>{}; E.act(T,pi,{t:'claim',c:card,f:-1,q:'Dalapathi'});
  ck(E.act(T,-1,{t:'webres',id:T.cl.id,r:{st:'no',pg:'Thalapathi',url:'https://en.wikipedia.org/wiki/Thalapathi',a:0,b:0,cast:[5,6,9999,-1,'x',6.5]}}),'unlisted film, web answers');
  ck(JSON.stringify(E.view(T,pi).cl.cast)==='[5,6]','the article cast is kept, cleaned of anything that is not a card'); }
E.hooks.check=null;
// Telugu release names: a film line may carry them in a fifth column, shown beside the title and found by search. The deck has no Tamil films any more
// (the site is Telugu cinema only), so this is checked on a tiny deck of its own, loaded last.
{ const {titleKeys}=require('../tools/titlekey.js');
  ck(E.filmShow(D.films.find(f=>f.t==='Pokiri'))==='Pokiri (2006)','a Telugu film shows no extra name');
  ck(D.films.every(f=>f.tel.every(t=>f.alt.includes(t)||titleKeys(t).some(k=>titleKeys(f.t).includes(k)))),'every Telugu name is an alternate name (or spells the title another way), so search finds it');
  E.loadData(['00|A|H\n01|B|H\n','Theri|2016|0001|Policeodu|Policeodu\nKaithi|2019|0001|Khaidi|Khaidi\n','','']);
  const th=E.D.films[0];
  ck(th.t==='Theri'&&th.tel.join()==='Policeodu'&&th.alt.includes('Policeodu'),'a fifth column is read as the Telugu names and is also an alternate name'); ck(E.D.films[1].tel[0]==='Khaidi','second film too');
  ck(E.filmShow(th)==='Theri (2016) · Telugu: Policeodu','filmShow puts the Telugu name beside the title: '+E.filmShow(th)); }
{ globalThis.__imdbBlock = 0; /* the IMDb link and the source of a web answer: only an IMDb search link passes, anything else is dropped */
  const T=table(), pi=T.tn, card=T.pl[pi].hand[0], f=wrongFilm(T,card); E.hooks.check=()=>{}; E.hooks.webok=()=>{};
  E.act(T,pi,{t:'claim',c:card,f:-1,q:'Mersal'});
  if(T.ph==='check'){ globalThis.__imdbBlock++; E.act(T,-1,{t:'webres',id:T.cl.id,r:{st:'yes',pg:'Mersal (2017)',src:'list',im:'https://www.imdb.com/find/?s=tt&q=Mersal%202017',a:1,b:1}});
    ck(T.cl.web.im==='https://www.imdb.com/find/?s=tt&q=Mersal%202017'&&T.cl.web.src==='list'&&T.cl.ok,'an IMDb search link and the list source are kept'); ck(/film list/.test(T.note),'the note says who confirmed it: '+T.note); }
  const T2=table(), p2=T2.tn, c2=T2.pl[p2].hand[0]; E.act(T2,p2,{t:'claim',c:c2,f:-1,q:'Mersal'});
  if(T2.ph==='check'){ globalThis.__imdbBlock++; E.act(T2,-1,{t:'webres',id:T2.cl.id,r:{st:'no',im:'https://evil.example/find/?s=tt&q=x',src:'other',a:0,b:0}}); ck(T2.cl.web.im===''&&T2.cl.web.src==='wiki','a link that is not an IMDb search is dropped, and an unknown source is Wikipedia'); } }
if(globalThis.__imdbBlock!==2){fails++;console.log('FAIL the IMDb link tests did not run: '+globalThis.__imdbBlock);}
console.log(fails?'FAILURES '+fails:'ENGINE OK');
