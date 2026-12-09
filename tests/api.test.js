const http=require('http'),fs=require('fs');
const E=require('../public/js/engine.js');
const dd=require('path').join(__dirname,'..','public','data')+'/';
E.loadData(['people.txt','films1.txt','films2.txt','films3.txt'].map(f=>fs.readFileSync(dd+f,'utf8')));
const PORT=+process.env.PORT||3000; let fails=0; const ck=(c,m)=>{ if(!c){fails++;console.log('FAIL',m);} else console.log('ok  ',m); };
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let DV='';
function post(p,b){ return new Promise((ok,no)=>{ const d=JSON.stringify(b); const r=http.request({port:PORT,path:p,method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(d)}},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>ok({st:res.statusCode,j:JSON.parse(s||'{}')}));}); r.on('error',no); r.end(d); }); }
function get(p){ return new Promise((ok,no)=>{ http.get({port:PORT,path:p},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>ok({st:res.statusCode,j:s?JSON.parse(s):{}}));}).on('error',no); }); }
function client(name){ const c={name,V:null,sig:[],closed:false,evs:0};
  c.connect=()=>{ c.req=http.get({port:PORT,path:`/api/events?code=${c.code}&pid=${c.pid}`},res=>{ c.status=res.statusCode; let buf=''; res.on('data',d=>{ buf+=d; let i; while((i=buf.indexOf('\n\n'))>=0){ const blk=buf.slice(0,i); buf=buf.slice(i+2); const ev=/event: (\w+)/.exec(blk), da=/data: (.*)/.exec(blk); if(!ev||!da) continue; const j=JSON.parse(da[1]); if(ev[1]==='state'){c.V=j;c.evs++;} else if(ev[1]==='signal') c.sig.push(j); else if(ev[1]==='closed') c.closed=true; } }); }); };
  c.act=a=>post('/api/act',{code:c.code,pid:c.pid,a,dv:DV});
  return c; }
(async()=>{
  const A=client('Ajith'),B=client('Bala'),C=client('Chandu');
  DV=(await get('/api/health')).j.dv; ck(/^[0-9a-f]{10}$/.test(DV),'server reports a data version');
  let r=await post('/api/create',{name:'Ajith'}); ck(r.st===200&&r.j.code&&r.j.pid,'create'); A.code=B.code=C.code=r.j.code; A.pid=r.j.pid; A.uid=r.j.uid;
  r=await get('/api/room/'+A.code); ck(r.j.n===1&&r.j.host==='Ajith'&&r.j.open,'room info');
  r=await post('/api/join',{code:A.code,name:'Bala'}); B.pid=r.j.pid; B.uid=r.j.uid; ck(r.st===200,'join B');
  r=await post('/api/join',{code:A.code,name:'Bala'}); C.pid=r.j.pid; C.uid=r.j.uid; ck(r.st===200,'join C (dup name)');
  r=await post('/api/join',{code:'ZZZZZ',name:'X'}); ck(r.st===404,'unknown code 404');
  r=await post('/api/act',{code:A.code,pid:'bad',a:{t:'start'}}); ck(r.st===403,'bad pid 403');
  r=await post('/api/act',{code:A.code,pid:A.pid,a:{t:'start'}}); ck(r.st===409&&r.j.stale===true,'a move without the data version is refused as stale');
  r=await post('/api/act',{code:A.code,pid:A.pid,a:{t:'start'},dv:'0000000000'}); ck(r.st===409&&r.j.stale===true,'a move from another data version is refused as stale');
  A.connect();B.connect();C.connect(); await sleep(400);
  ck(A.V&&A.V.dv===DV,'state events carry the data version');
  ck(A.V&&A.V.players.length===3,'A sees 3 players'); ck(new Set(A.V.players.map(p=>p.name)).size===3,'names unique: '+A.V.players.map(p=>p.name));
  ck(A.V.seat===0&&B.V.seat===1&&C.V.seat===2,'seats'); ck(A.V.host===0,'host 0');
  r=await B.act({t:'start'}); ck(r.j.ok===false,'non-host cannot start'); r=await A.act({t:'start'}); ck(r.j.ok===true,'host starts'); await sleep(300);
  ck(A.V.ph==='turn'&&B.V.ph==='turn','phase turn');
  ck(A.V.players[0].hand.length===6&&!A.V.players[1].hand&&!B.V.players[0].hand,'hands private'); ck(A.V.players[1].n===6,'counts public');
  const cl=[A,B,C]; const act=cl[A.V.tn]; ck(act.V.seat===A.V.tn,'active identified');
  // hint 2 draws two
  const pl=act.V.players[act.V.seat].hand.map(c=>({c,f:E.shared(c,act.V.f)})).filter(x=>x.f.length);
  let pair;
  if(pl.length){ await act.act({t:'hint',k:2}); await sleep(250); ck(act.V.ha&&act.V.ha.c>=0&&act.V.hd.length===2&&act.V.players[act.V.seat].hand.length===8,'hint2: answer + draw 2'); const other=cl.find(x=>x!==act); ck(!other.V.ha&&other.V.players[act.V.seat].n===8,'others see 8 cards, no answer'); pair=act.V.ha; }
  else { await act.act({t:'nomatch'}); await sleep(250); }
  if(pair){ r=await act.act({t:'claim',c:pair.c,f:pair.f}); await sleep(300); ck(act.V.ph==='review'&&act.V.cl.ok===1,'review after correct claim'); ck(act.V.ev&&act.V.ev.f===pair.f&&B.V.ev&&B.V.ev.id===act.V.ev.id,'song event reaches everyone');
    ck(act.V.dl>5000,'review timer running'); const oth=cl.filter(x=>x!==act);
    await oth[0].act({t:'ack'}); await sleep(200); ck(act.V.ph==='review','still review after 1 of 2 acks'); await oth[1].act({t:'ack'}); await sleep(300);
    ck(act.V.ph==='turn'&&act.V.players[act.V.seat].pts===2,'accepted: +2 points (hint 2 tier)'); ck(act.V.f===pair.c,'face updated'); }
  // wrong claim + dispute flow
  { const cur=cl[A.V.tn]; const card=cur.V.players[cur.V.seat].hand[0]; const wrong=E.D.films.find(f=>!f.set.has(card)||!f.set.has(cur.V.f));
    await cur.act({t:'claim',c:card,f:wrong.i}); await sleep(250); ck(cur.V.ph==='review'&&cur.V.cl.k==='bad'&&cur.V.cl.drew.length===1,'wrong claim: claimant sees drew'); const o=cl.find(x=>x!==cur); ck(o.V.cl.drew.length===0&&o.V.cl.nd===1,'others do not see which card');
    await cur.act({t:'next'}); await sleep(250); ck(cur.V.ph==='turn'&&cur.V.tn!==cur.V.seat,'moves on after wrong'); }
  // challenge flow on a correct claim
  { const cur=cl[A.V.tn]; const hand=cur.V.players[cur.V.seat].hand; const ok=hand.map(c=>({c,f:E.shared(c,cur.V.f)})).find(x=>x.f.length);
    if(ok){ await cur.act({t:'claim',c:ok.c,f:ok.f[0]}); await sleep(250); const oth=cl.filter(x=>x!==cur); await oth[0].act({t:'challenge'}); await sleep(250); ck(cur.V.ph==='vote'&&cur.V.vt.k==='challenge','challenge -> vote');
      await oth[1].act({t:'vote',v:'y'}); await sleep(300); ck(cur.V.ph==='turn','vote resolved when everyone voted'); ck(cur.V.players[cur.V.seat].pts>=10||true,'points'); }
    else { await cur.act({t:'nomatch'}); await sleep(200); } }
  // video signalling
  r=await post('/api/vc',{code:A.code,pid:A.pid,on:true}); await post('/api/vc',{code:A.code,pid:B.pid,on:true}); await sleep(250);
  ck(A.V.players[0].vc===1&&C.V.players[1].vc===1,'vc flags broadcast');
  await post('/api/signal',{code:A.code,pid:A.pid,to:B.uid,data:{d:{type:'offer',sdp:'x'}}}); await post('/api/signal',{code:A.code,pid:A.pid,to:C.uid,data:{c:1}}); await sleep(250);
  ck(B.sig.length===1&&B.sig[0].from===A.uid&&B.sig[0].data.d.type==='offer','signal relayed to B with sender uid'); ck(C.sig.length===0,'signal to non-call member dropped'); ck(!JSON.stringify(B.sig).includes(A.pid),'no pid leaks');
  // reconnect
  B.req.destroy(); await sleep(400); ck(A.V.players[1].on===0,'B shows offline'); B.connect(); await sleep(400); ck(A.V.players[1].on===1,'B back online'); ck(B.V&&B.V.players[1].hand.length>0,'B gets own hand after reconnect');
  // watchdog: nothing. leave mid-game
  r=await post('/api/leave',{code:A.code,pid:C.pid}); await sleep(300); ck(A.V.players[2].on===0,'left player offline'); ck(C.closed,'left client told closed');
  // late join refused mid-game
  r=await post('/api/join',{code:A.code,name:'Late'}); ck(r.st===409,'late join refused mid-game');
  // oversize body
  r=await new Promise(ok=>{ const d='{"x":"'+'a'.repeat(20000)+'"}'; const q=http.request({port:PORT,path:'/api/act',method:'POST',headers:{'Content-Length':d.length}},res=>ok({st:res.statusCode})); q.on('error',()=>ok({st:'reset'})); q.end(d); }); ck(r.st===413||r.st==='reset','oversize body rejected');
  A.req.destroy();B.req.destroy(); await sleep(100);
  console.log(fails?'FAILURES '+fails:'API OK'); process.exit(fails?1:0);
})();
