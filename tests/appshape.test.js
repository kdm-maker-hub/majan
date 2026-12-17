// 実行: npm run test:app（アプリがサンプルデータ・3人戦・ごみ箱操作で書き込む実データがルールを通るか）
// index.html が実際に作るデータ形状が firestore.rules(v2.8) を通るかをエミュレータで検証（受信・読み込み時の正規化後の形も含む）
const fs=require('fs');
const {JSDOM}=require('jsdom');
const {initializeTestEnvironment,assertSucceeds}=require('@firebase/rules-unit-testing');
const ROOM='AbCdEfGhJkMnPqRs2345';
(async()=>{
  const html=fs.readFileSync('index.html','utf8').replace(/<script[^>]+src=[^>]+><\/script>/g,'');
  const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost/',pretendToBeVisual:true});
  const w=dom.window; w.confirm=()=>true; w.alert=()=>{}; w.scrollTo=()=>{}; w.scrollBy=()=>{};
  await new Promise(r=>setTimeout(r,300));
  const S=w.eval('state');
  await w.eval('generateSampleData()');
  // 3人麻雀の半荘をアプリの計算関数で作る
  const ids=S.members.slice(0,3).map(m=>m.id);
  const p3=[{finalScore:52000,yakitori:false},{finalScore:38000,yakitori:false},{finalScore:15000,yakitori:true}];
  const res=w.eval('computeSettlement')(p3,w.eval('engineSettings')(3,[],50));
  const g3={id:'g3p',type:'game',date:'2026-09-20',playerCount:3,createdAt:Date.now(),tobi:[],yenPerPoint:50,
    rules:w.eval('currentRules')(3),recordedBy:null,yakuman:[],
    results:ids.map((id,i)=>({memberId:id,name:'x',finalScore:p3[i].finalScore,yakitori:p3[i].yakitori,rank:res[i].rank,uma:res[i].uma,oka:res[i].oka,tobi:res[i].tobi,yaki:res[i].yaki,finalPts:res[i].finalPts,money:res[i].money}))};
  const games=JSON.parse(JSON.stringify(S.games)).concat([JSON.parse(JSON.stringify(g3))]);
  const chips=JSON.parse(JSON.stringify(S.chips)), members=JSON.parse(JSON.stringify(S.members));
  const env=await initializeTestEnvironment({projectId:'demo-mj',firestore:{rules:fs.readFileSync('firestore.rules','utf8'),host:'127.0.0.1',port:8080}});
  const db=env.authenticatedContext('u1').firestore(); const room=db.collection('rooms').doc(ROOM);
  let pass=0,fail=[];
  const t=async(name,p)=>{ try{ await assertSucceeds(p); pass++; }catch(e){ fail.push(name+': '+(e.message||'').split('\n')[0].slice(0,160)); } };
  await t('settings',room.set({settings:JSON.parse(JSON.stringify(S.settings))},{merge:true}));
  for(const m of members) await t('member '+m.name,room.collection('members').doc(m.id).set(m));
  for(const g of games) await t('game '+g.id+' '+g.date,room.collection('games').doc(g.id).set(g));
  for(const c of chips) await t('chip '+c.date+' n='+c.entries.length,room.collection('chips').doc(c.id).set(c));
  // 読み込み（バックアップ復元）・受信時の正規化後の形もルールを通るか（v2.7.1）
  const N=n=>w.eval(n);
  for(const g of games.slice(0,10)) await t('normalized game '+g.id,room.collection('games').doc(g.id).set(JSON.parse(JSON.stringify(N('normalizeGame')(g)))));
  for(const c of chips.slice(0,5)) await t('normalized chip '+c.id,room.collection('chips').doc(c.id).set(JSON.parse(JSON.stringify(N('normalizeChip')(c)))));
  for(const m of members.slice(0,3)) await t('normalized member '+m.id,room.collection('members').doc(m.id).set(JSON.parse(JSON.stringify(N('normalizeMember')(m)))));
  await t('normalized settings',room.set({settings:JSON.parse(JSON.stringify(N('normalizeSettings')(S.settings)))},{merge:true}));
  const soft={deleted:true,deletedAt:Date.now(),deletedBy:null};
  await t('softDel game',room.collection('games').doc(games[0].id).set(soft,{merge:true}));
  await t('restore game',room.collection('games').doc(games[0].id).set({deleted:false},{merge:true}));
  await t('softDel chip',room.collection('chips').doc(chips[0].id).set(soft,{merge:true}));
  await t('softDel member',room.collection('members').doc(members[0].id).set(soft,{merge:true}));
  console.log(`members=${members.length} games=${games.length} chips=${chips.length} maxEntries=${Math.max(...chips.map(c=>c.entries.length))} settingsKeys=${Object.keys(S.settings).length}`);
  console.log(`pass ${pass} / fail ${fail.length}`); fail.slice(0,10).forEach(f=>console.log('FAIL',f));
  await env.cleanup(); process.exit(fail.length?1:0);
})().catch(e=>{console.error(e);process.exit(2);});
