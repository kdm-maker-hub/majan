// Firestore セキュリティルールの自動テスト（Firebaseエミュレータで実行）
// 実行: firebase emulators:exec --only firestore --project demo-mj "node rules.test.js"
const fs=require('fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const ROOM='AbCdEfGhJkMnPqRs2345';
const game=(o={})=>({id:'g1',type:'game',date:'2026-09-18',playerCount:4,createdAt:1,tobi:[],yenPerPoint:50,
  rules:{n:4,startPts:25000,returnPts:30000,uma:[20,10,-10,-20],tobiBonus:10,yakitoriPenalty:30,moneyRound:1},recordedBy:null,yakuman:[],
  results:[{memberId:'A',finalPts:55.3},{memberId:'B',finalPts:10.1},{memberId:'C',finalPts:-24.9},{memberId:'D',finalPts:-40.5}],...o});
const chip=(o={})=>({id:'c1',type:'chip',date:'2026-09-18',createdAt:1,yenPerChip:100,entries:[{memberId:'A',chips:3,money:300}],...o});
let pass=0,fail=0;
async function t(name,fn){ try{ await fn(); pass++; console.log('ok  ',name); }catch(e){ fail++; console.log('FAIL',name,'-',e.message); } }
(async()=>{
  const env=await initializeTestEnvironment({projectId:'demo-mj',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
  const me=env.authenticatedContext('u1').firestore(), anon=env.unauthenticatedContext().firestore();
  const room=db=>db.collection('rooms').doc(ROOM);
  // --- アクセス制御 ---
  await t('ログイン済み：半荘を保存できる',()=>assertSucceeds(room(me).collection('games').doc('g1').set(game())));
  await t('未ログイン：読めない',()=>assertFails(room(anon).collection('games').get()));
  await t('未ログイン：書けない',()=>assertFails(room(anon).collection('games').doc('g2').set(game({id:'g2'}))));
  await t('部屋一覧は取得できない',()=>assertFails(me.collection('rooms').get()));
  await t('短い部屋キー(main)は拒否',()=>assertFails(me.collection('rooms').doc('main').collection('games').doc('g1').set(game())));
  await t('短い部屋キーでは読めない',()=>assertFails(me.collection('rooms').doc('main').collection('games').get()));
  await t('ログイン済み：読める',()=>assertSucceeds(room(me).collection('games').get()));
  // --- 削除 ---
  await t('物理削除は拒否',()=>assertFails(room(me).collection('games').doc('g1').delete()));
  await t('論理削除できる',()=>assertSucceeds(room(me).collection('games').doc('g1').set({deleted:true,deletedAt:2,deletedBy:'A'},{merge:true})));
  await t('復元できる',()=>assertSucceeds(room(me).collection('games').doc('g1').set({deleted:false},{merge:true})));
  await t('部屋ドキュメントの削除は拒否',()=>assertFails(room(me).delete()));
  // --- データ形式 ---
  await t('合計が0でない半荘は拒否',()=>assertFails(room(me).collection('games').doc('g3').set(game({id:'g3',results:[{memberId:'A',finalPts:50},{memberId:'B',finalPts:10},{memberId:'C',finalPts:-20},{memberId:'D',finalPts:-30}]}))));
  await t('3人麻雀の半荘は保存できる',()=>assertSucceeds(room(me).collection('games').doc('g4').set(game({id:'g4',playerCount:3,results:[{memberId:'A',finalPts:40},{memberId:'B',finalPts:-5},{memberId:'C',finalPts:-35}]}))));
  await t('人数と結果数の不一致は拒否',()=>assertFails(room(me).collection('games').doc('g5').set(game({id:'g5',playerCount:3}))));
  await t('日付形式の不正は拒否',()=>assertFails(room(me).collection('games').doc('g6').set(game({id:'g6',date:'9/18'}))));
  await t('IDとドキュメント名の不一致は拒否',()=>assertFails(room(me).collection('games').doc('g7').set(game({id:'x'}))));
  await t('想定外の項目は拒否',()=>assertFails(room(me).collection('games').doc('g8').set(game({id:'g8',hack:true}))));
  await t('レート異常値は拒否',()=>assertFails(room(me).collection('games').doc('g9').set(game({id:'g9',yenPerPoint:999999}))));
  await t('チップ：保存できる',()=>assertSucceeds(room(me).collection('chips').doc('c1').set(chip())));
  await t('チップ：空は拒否',()=>assertFails(room(me).collection('chips').doc('c2').set(chip({id:'c2',entries:[]}))));
  await t('メンバー：保存できる',()=>assertSucceeds(room(me).collection('members').doc('A').set({id:'A',name:'アキラ',active:true})));
  await t('メンバー：名前31文字以上は拒否',()=>assertFails(room(me).collection('members').doc('B').set({id:'B',name:'x'.repeat(31),active:true})));
  await t('メンバー：論理削除できる',()=>assertSucceeds(room(me).collection('members').doc('A').set({deleted:true,deletedAt:3,deletedBy:null},{merge:true})));
  await t('設定：保存できる',()=>assertSucceeds(room(me).set({settings:{startPts:25000,uma4:[20,10,-10,-20]}},{merge:true})));
  await t('設定：settings以外の項目は拒否',()=>assertFails(room(me).set({evil:1},{merge:true})));
  // --- 要素検証（v2.8 追加）---
  const R=(o3={})=>[{memberId:'A',finalPts:55.3},{memberId:'B',finalPts:10.1},{memberId:'C',finalPts:-24.9},{memberId:'D',finalPts:-40.5,...o3}];
  const ents=n=>Array.from({length:n},(_,i)=>({memberId:'m'+i,name:'x',chips:1,money:100}));
  const G=room(me).collection('games'), C=room(me).collection('chips');
  await t('results：全項目入りは保存できる',()=>assertSucceeds(G.doc('r0').set(game({id:'r0',results:R({name:'ダイ',finalScore:-15500,yakitori:false,rank:4,uma:-20,oka:0,tobi:false,yaki:false,money:-2025})}))));
  await t('results：memberId欠落は拒否',()=>assertFails(G.doc('r1').set(game({id:'r1',results:[...R().slice(0,3),{finalPts:-40.5}]}))));
  await t('results：finalPtsが文字列は拒否',()=>assertFails(G.doc('r2').set(game({id:'r2',results:[{memberId:'A',finalPts:'40'},{memberId:'B',finalPts:-5},{memberId:'C',finalPts:-35}],playerCount:3}))));
  await t('results：未知の項目は拒否',()=>assertFails(G.doc('r3').set(game({id:'r3',results:R({hack:1})}))));
  await t('results：memberIdが数値は拒否',()=>assertFails(G.doc('r4').set(game({id:'r4',results:R({memberId:4})}))));
  await t('results：moneyが文字列は拒否',()=>assertFails(G.doc('r5').set(game({id:'r5',results:R({money:'100'})}))));
  await t('entries：16件は保存できる',()=>assertSucceeds(C.doc('e0').set(chip({id:'e0',entries:ents(16)}))));
  await t('entries：17件は拒否',()=>assertFails(C.doc('e1').set(chip({id:'e1',entries:ents(17)}))));
  await t('entries：未知の項目は拒否',()=>assertFails(C.doc('e2').set(chip({id:'e2',entries:[{memberId:'A',chips:1,money:100,hack:1}]}))));
  await t('entries：memberId欠落は拒否',()=>assertFails(C.doc('e3').set(chip({id:'e3',entries:[{chips:1,money:100}]}))));
  await t('entries：chipsが文字列は拒否',()=>assertFails(C.doc('e4').set(chip({id:'e4',entries:[{memberId:'A',chips:'3',money:300}]}))));
  await t('entries：末尾(16件目)の不正も拒否',()=>assertFails(C.doc('e5').set(chip({id:'e5',entries:[...ents(15),{memberId:'z',hack:1}]}))));
  await t('rules：未知の項目は拒否',()=>assertFails(G.doc('q1').set(game({id:'q1',rules:{n:4,startPts:25000,hack:1}}))));
  await t('rules：型不正(startPtsが文字列)は拒否',()=>assertFails(G.doc('q2').set(game({id:'q2',rules:{startPts:'25000'}}))));
  await t('rules：umaの要素が文字列は拒否',()=>assertFails(G.doc('q3').set(game({id:'q3',rules:{uma:[20,10,'-10',-20]}}))));
  await t('rules：nが5は拒否',()=>assertFails(G.doc('q4').set(game({id:'q4',rules:{n:5}}))));
  await env.cleanup();
  console.log(`\npass ${pass} / fail ${fail}`); process.exit(fail?1:0);
})();
