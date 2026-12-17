// 計算エンジン・ヘルパの単体テスト（エミュレータ・Java 不要。Node と jsdom だけで動く）
// 実行: npm run test:calc
const fs=require('fs');
const path=require('path');
const {JSDOM}=require('jsdom');

let pass=0,fail=0;
function t(name,fn){ try{ fn(); pass++; console.log('ok  ',name); }catch(e){ fail++; console.log('FAIL',name,'-',e.message); } }
function eq(a,b,msg){ const A=JSON.stringify(a),B=JSON.stringify(b); if(A!==B) throw new Error((msg?msg+': ':'')+'expected '+B+' but got '+A); }
function ok(v,msg){ if(!v) throw new Error(msg||'expected truthy'); }
const sum=a=>Math.round(a.reduce((x,y)=>x+y,0)*100)/100;

(async()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8').replace(/<script[^>]+src=[^>]+><\/script>/g,'');
  const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost/',pretendToBeVisual:true});
  const w=dom.window; w.confirm=()=>true; w.alert=()=>{}; w.prompt=()=>null; w.scrollTo=()=>{}; w.scrollBy=()=>{};
  await new Promise(r=>setTimeout(r,300));
  const E=s=>w.eval(s);
  const calc=E('computeSettlement');
  const S4={startPts:25000,returnPts:30000,uma:[20,10,-10,-20],yenPerPoint:50,tobiBonus:10,yakitoriPenalty:30,moneyRound:1,tobi:[]};
  const S3={startPts:35000,returnPts:40000,uma:[15,0,-15],yenPerPoint:50,tobiBonus:10,yakitoriPenalty:30,moneyRound:1,tobi:[]};
  const P=(scores,yaki)=>scores.map((s,i)=>({finalScore:s,yakitori:!!(yaki&&yaki[i])}));

  // --- 精算（CLAUDE.md の計算仕様） ---
  t('4人：素点＋ウマ＋オカ',()=>{
    const r=calc(P([45000,30000,15000,10000]),S4);
    eq(r.map(x=>x.rank),[1,2,3,4]); eq(r.map(x=>x.finalPts),[55,10,-25,-40]); eq(r.map(x=>x.money),[2750,500,-1250,-2000]);
  });
  t('4人：席順に関係なく点数順に着順',()=>{
    const r=calc(P([15000,45000,10000,30000]),S4);
    eq(r.map(x=>x.rank),[3,1,4,2]); eq(r.map(x=>x.finalPts),[-25,55,-40,10]);
  });
  t('同点は席順（東南西北）が上を上位',()=>{
    const r=calc(P([20000,30000,30000,20000]),S4);
    eq(r.map(x=>x.rank),[3,1,2,4]);
  });
  t('飛び：飛んだ人→飛ばした人へ飛び賞、マイナス点のまま計算',()=>{
    const r=calc(P([50000,35000,20000,-5000]),{...S4,tobi:[{busted:3,buster:0}]});
    eq(r.map(x=>x.tobi),[10,0,0,-10]); eq(r.map(x=>x.finalPts),[70,15,-20,-65]); eq(sum(r.map(x=>x.finalPts)),0);
  });
  t('飛び：同じ人を指す・未指定は無視',()=>{
    const r=calc(P([50000,35000,20000,-5000]),{...S4,tobi:[{busted:3,buster:3},{busted:3,buster:null}]});
    eq(r.map(x=>x.tobi),[0,0,0,0]);
  });
  t('焼き鳥：1人→他3人で山分け',()=>{
    const r=calc(P([45000,30000,15000,10000],[0,0,0,1]),S4);
    eq(r.map(x=>x.yaki),[10,10,10,-30]); eq(sum(r.map(x=>x.finalPts)),0);
  });
  t('焼き鳥：割り切れない端数はトップで調整',()=>{
    const r=calc(P([45000,30000,15000,10000],[0,0,0,1]),{...S4,yakitoriPenalty:10});
    eq(r.map(x=>x.yaki),[3.4,3.3,3.3,-10]); eq(sum(r.map(x=>x.yaki)),0);
  });
  t('焼き鳥：全員焼き鳥なら移動なし',()=>{
    const r=calc(P([45000,30000,15000,10000],[1,1,1,1]),S4);
    eq(r.map(x=>x.yaki),[0,0,0,0]);
  });
  t('金額の端数丸め（100円）：差額はトップで調整し合計0',()=>{
    const r=calc(P([45300,30200,14800,9700]),{...S4,moneyRound:100});
    ok(r.every(x=>x.money%100===0),'100円単位'); eq(sum(r.map(x=>x.money)),0);
  });
  t('3人：35000/40000・ウマ[15,0,-15]・オカ15',()=>{
    const r=calc(P([52000,38000,15000]),S3);
    eq(r.map(x=>x.finalPts),[42,-2,-40]); eq(r.map(x=>x.oka),[15,0,0]);
  });
  t('ゼロサム：ランダム1000半荘で常にポイント・金額とも合計0',()=>{
    let seed=7; const rnd=(a,b)=>{ seed=(seed*1103515245+12345)%2147483648; return a+seed%(b-a+1); };
    for(let k=0;k<1000;k++){
      const n=k%2?4:3, S=n===4?S4:S3, sc=new Array(n).fill(S.startPts);
      for(let i=0;i<n-1;i++){ const d=rnd(-300,300)*100; sc[i]+=d; sc[n-1]-=d; }
      const pl=sc.map(s=>({finalScore:s,yakitori:rnd(0,9)===0}));
      const bi=sc.findIndex(s=>s<0); const tobi=bi>=0?[{busted:bi,buster:(bi+1)%n}]:[];
      const r=calc(pl,{...S,tobi,moneyRound:[1,10,100][k%3],yenPerPoint:[30,50,100][k%3]});
      if(Math.abs(sum(r.map(x=>x.finalPts)))>=0.01) throw new Error('pts sum '+sum(r.map(x=>x.finalPts))+' at '+k);
      if(sum(r.map(x=>x.money))!==0) throw new Error('money sum at '+k);
    }
  });

  // --- 当日の精算（誰が誰に払う） ---
  t('精算：支払い総額＝受け取り総額',()=>{
    const tr=E('settleTransfers')({a:3000,b:-1000,c:-2500,d:500});
    eq(sum(tr.map(x=>x.amt)),3500); ok(tr.every(x=>x.amt>0));
  });

  // --- 日付（端末のローカル日付。深夜は前日扱い） ---
  t('日付：ローカル時刻で作る（UTCにずれない）',()=>{
    const f=E('localDateStr');
    eq(f(new w.Date(2026,0,5,12,0)),'2026-01-05');
    eq(f(new w.Date(2026,11,31,23,59)),'2026-12-31');
  });
  t('日付：既定日は朝6時より前なら前日（深夜の対局を同じ日にまとめる）',()=>{
    const f=E('defaultPlayDate');
    eq(f(new w.Date(2026,2,1,2,30)),'2026-02-28');
    eq(f(new w.Date(2026,2,1,6,0)),'2026-03-01');
    eq(f(new w.Date(2026,2,1,21,0)),'2026-03-01');
  });

  // --- 受信データの正規化（壊れた・悪意あるデータを画面に流さない） ---
  t('正規化：数値項目は数値に、未知の項目は落とす',()=>{
    const g=E('normalizeGame')({id:'g1',type:'game',date:'2026-01-02',playerCount:4,createdAt:5,hack:1,
      results:[{memberId:'a',name:'A',finalScore:'<img>',rank:'1"',finalPts:10,money:500,evil:1}]});
    eq(g.hack,undefined); eq(g.results[0].evil,undefined); eq(g.results[0].finalScore,0); eq(g.results[0].rank,1);
  });
  t('正規化：IDに記号を含むデータは捨てる',()=>{
    eq(E('normalizeMember')({id:"x');alert(1)//",name:'x'}),null);
    ok(E('normalizeMember')({id:'abc-123_DEF',name:'x'}));
  });
  t('正規化：チップの項目も整形',()=>{
    const c=E('normalizeChip')({id:'c1',type:'chip',date:'2026-01-02',createdAt:1,yenPerChip:'100',entries:[{memberId:'a',name:'A',chips:'3',money:300,x:1}]});
    eq(c.entries[0],{memberId:'a',name:'A',chips:3,money:300}); eq(c.yenPerChip,100);
  });

  // --- 入力フォームの振る舞い ---
  const st=E('state');
  st.members.push({id:'m1',name:'アキラ',active:true},{id:'m2',name:'ボブ',active:true},{id:'m3',name:'カズ',active:true},{id:'m4',name:'ダイ',active:false});
  t('休止中のメンバーを含む半荘も、編集時にメンバーが外れない',()=>{
    st.games.push({id:'gx',type:'game',date:'2026-01-02',playerCount:4,createdAt:1,tobi:[],yenPerPoint:50,rules:E('currentRules')(4),yakuman:[],
      results:[['m1',45000],['m2',30000],['m3',15000],['m4',10000]].map(([id,s],i)=>({memberId:id,name:'x',finalScore:s,yakitori:false,rank:i+1,uma:0,oka:0,tobi:0,yaki:0,finalPts:0,money:0}))});
    E("loadGameToInput('gx')");
    eq([0,1,2,3].map(i=>w.document.getElementById('seat-m-'+i).value),['m1','m2','m3','m4']);
    ok(!w.document.getElementById('saveBtn').disabled,'保存できる');
    E('cancelEdit()');
  });
  t('大物手：席から外れた人の大物手は席の人に付け替わる',()=>{
    const d=w.document; d.getElementById('seat-m-0').value='m1'; d.getElementById('seat-m-1').value='m2';
    E('onSeatMemberChange()'); E('addYaku()'); E("yakuList[0].memberId='m3'"); E('renderYaku()');
    eq(E('yakuList[0].memberId'),'m1');
    E('cancelEdit()');
  });
  t('前回のメンバーを席に入れる',()=>{
    E('fillLastMembers()');
    eq([0,1,2,3].map(i=>w.document.getElementById('seat-m-'+i).value),['m1','m2','m3','m4']);
    E('cancelEdit()');
  });

  t('保存ボタンが押せない理由を表示する',()=>{
    E('cancelEdit()'); const h=w.document.getElementById('saveHint').textContent;
    ok(/メンバーを選んでください（あと4席）/.test(h),h);
    const d=w.document; ['m1','m2','m3'].forEach((id,i)=>d.getElementById('seat-m-'+i).value=id); E('onSeatMemberChange()');
    ok(/あと1席/.test(d.getElementById('saveHint').textContent));
  });
  t('メンバー名：空・13文字以上・重複はエラー',()=>{
    const f=E('memberNameError');
    ok(f('')); ok(f('あ'.repeat(13))); ok(f('ボブ')); eq(f('ボブ','m2'),''); eq(f('ゲン'),'');
  });
  t('設定：未知の項目は残し、壊れたウマは既定値に戻す',()=>{
    const s=E('normalizeSettings')({showMoney:false,uma4:'x',startPts:'30000'});
    eq(s.showMoney,false); eq(s.uma4,[20,10,-10,-20]); eq(s.startPts,30000);
  });
  t('設定：3人の基準点を空欄で保存すると既定値（35000/40000）',()=>{
    E('fillSettingsForm()'); const d=w.document; d.getElementById('set-start3').value=''; d.getElementById('set-return3').value='';
    E('saveSettingsFromForm()'); eq(E('currentRules(3)').startPts,35000); eq(E('currentRules(3)').returnPts,40000);
    d.getElementById('set-start3').value='30000'; d.getElementById('set-return3').value='';
    E('saveSettingsFromForm()'); eq(E('currentRules(3)').startPts,30000); eq(E('currentRules(3)').returnPts,30000);
    d.getElementById('set-start3').value='35000'; d.getElementById('set-return3').value='40000'; E('saveSettingsFromForm()');
  });
  t('テンキー表示中でも、普通の入力欄へのキー入力は横取りしない',()=>{
    E('cancelEdit()'); E('openPad(0)');
    const rate=w.document.getElementById('gameRate');
    rate.dispatchEvent(new w.KeyboardEvent('keydown',{key:'5',bubbles:true}));
    eq(w.document.getElementById('seat-s-0').value,'');
    w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'5',bubbles:true}));
    eq(w.document.getElementById('seat-s-0').value,'500');
    E('closePad()'); E('cancelEdit()');
  });
  t('日をまたいで再表示したら、自動で入れた日付だけ更新',()=>{
    const d=w.document; E("autoDate='2000-01-01'"); d.getElementById('gameDate').value='2000-01-01'; d.getElementById('chipDate').value='1999-12-31';
    E('refreshAutoDate()');
    eq(d.getElementById('gameDate').value,E('defaultPlayDate()')); eq(d.getElementById('chipDate').value,'1999-12-31');
  });
  t('CSV：BOM付き・1行1人・数式に見える名前は無害化・カンマはクォート',()=>{
    st.members.push({id:'m5',name:'=SUM(A1)',active:true},{id:'m6',name:'a,b',active:true});
    st.games.push({id:'gc',type:'game',date:'2026-01-03',playerCount:3,createdAt:9,tobi:[{busted:2,buster:0}],yenPerPoint:50,yakuman:[],
      results:[{memberId:'m5',name:'x',finalScore:52000,yakitori:false,rank:1,finalPts:-12.5,money:-625},{memberId:'m6',name:'x',finalScore:38000,yakitori:true,rank:2,finalPts:0,money:0},{memberId:'m1',name:'x',finalScore:-1000,yakitori:false,rank:3,finalPts:12.5,money:625}]});
    const csv=E('buildCSV()'); const lines=csv.split('\r\n');
    ok(csv.charCodeAt(0)===0xfeff,'BOM');
    const row=lines.find(l=>l.includes('SUM')); ok(row.includes("'=SUM(A1)"),row); ok(row.includes(',-12.5,-625,'),'負の数値はそのまま');
    ok(lines.some(l=>l.includes('"a,b"')),'クォート'); ok(lines.some(l=>l.includes('飛んだ'))&&lines.some(l=>l.includes('飛ばした')));
  });
  t('設定：ウマの合計が0でなければ保存しない',()=>{
    E('fillSettingsForm()'); const d=w.document; const before=JSON.stringify(E('state.settings.uma4'));
    d.getElementById('uma4-0').value='30'; E('saveSettingsFromForm()');
    eq(JSON.stringify(E('state.settings.uma4')),before); E('fillSettingsForm()');
  });
  t('持ち点合計がずれた半荘は、共有中は保存しない',()=>{
    E('cancelEdit()'); E('refreshSeatMembers()'); const d=w.document; ['m1','m2','m3','m6'].forEach((id,i)=>d.getElementById('seat-m-'+i).value=id); E('onSeatMemberChange()');
    [40000,30000,20000,9000].forEach((v,i)=>E(`setSeatScore(${i},'${v}')`));
    const n=E('state.games.length'); let alerted=0; w.alert=()=>{alerted++;};
    E("mode='cloud'"); E('saveGame()'); E("mode='local'");
    eq(E('state.games.length'),n); eq(alerted,1); w.alert=()=>{}; E('cancelEdit()');
  });
  t('履歴：20日ずつ表示し「さらに表示」で続きを出す',()=>{
    for(let i=0;i<25;i++) st.chips.push({id:'hc'+i,type:'chip',date:'2025-01-'+String(i+1).padStart(2,'0'),createdAt:i,yenPerChip:100,entries:[{memberId:'m1',name:'x',chips:0,money:0}]});
    E('renderHistory()'); const L=()=>w.document.querySelectorAll('#historyList .daycard').length;
    const total=E('new Set([...state.games.map(g=>g.date),...state.chips.map(c=>c.date)]).size');
    eq(L(),20); ok(/さらに表示（残り/.test(w.document.getElementById('historyList').textContent));
    E('historyLimit+=HISTORY_PAGE; renderHistory()'); eq(L(),Math.min(40,total));
  });
  t('チップ欄はiPhoneでマイナスを打てるキーボードにする（inputmode=numericにしない）',()=>{
    E("setInputMode('chip')"); E("addChipParticipant('m1')"); const el=w.document.querySelector('#chipGrid input[type=number]'); ok(el,'チップ欄あり'); eq(el.getAttribute('inputmode'),null); E("setInputMode('game')");
  });
  t('Firebase設定の貼り付け：JS形式・中身だけ・JSONを読み取り、コードは実行しない',()=>{
    const f=E('parseConfigText');
    const js='// コメント\nconst firebaseConfig = {\n  apiKey: "AIza-x_y",\n  authDomain: \'demo.firebaseapp.com\',\n  databaseURL: "https://demo.example.com",\n  projectId: "demo-mj",\n  appId: "1:23:web:ab",\n};';
    eq(f(js),{apiKey:'AIza-x_y',authDomain:'demo.firebaseapp.com',databaseURL:'https://demo.example.com',projectId:'demo-mj',appId:'1:23:web:ab'});
    eq(f('apiKey: "k",\n projectId: "p",').projectId,'p');
    eq(f('{"projectId":"p2"}').projectId,'p2');
    w.__pwned=0; eq(f('{projectId: (window.__pwned=1)}'),null); eq(w.__pwned,0);
    eq(f('ぜんぜん違う文字'),null);
  });
  console.log(`\npass ${pass} / fail ${fail}`); process.exit(fail?1:0);
})().catch(e=>{ console.error(e); process.exit(2); });
