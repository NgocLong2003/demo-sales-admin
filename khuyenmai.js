/* Khuyến mại — cây 3 cấp (Chương trình → Phạm vi → Điều kiện).
   master.html gọi KhuyenMai.mount(container). Tự lưu theo từng thao tác qua API. */
(function(){
const $=(s,r)=>(r||document).querySelector(s);
const api={
  get:p=>fetch(p).then(r=>r.json()),
  post:(p,b)=>fetch(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json()),
};
function toast(m){let t=$('#toast');if(t){t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),2400);}}
function onErr(e){console.error(e);toast('Lỗi: '+((e&&e.message)||e));}
const esc=s=>(s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const fd=d=>{if(!d)return'';const p=String(d).split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:d;};

// ══════════ ICONS ══════════
const I={
  down:'<svg class="km-ico" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>',
  right:'<svg class="km-ico" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>',
  plus:'<svg class="km-ico" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>',
  x:'<svg class="km-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>',
  ok:'<svg class="km-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"/></svg>',
  del:'<svg class="km-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>',
  pen:'<svg class="km-ico" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.85 0 114 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
  chev:'<svg class="km-ico" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>',
};

// ══════════ REFS (master data) ══════════
let ORGS=[],ORGMAP={},DIVS=[],DIVMAP={},DIV_ORG={};
let MG=[],MA=[],CG1=[],CG2=[],CU=[];

async function loadRefs(){
  const g=async t=>{try{return await api.get('/api/master/'+t)}catch(e){return []}};
  const [or,di,ma,cu,nsp,nk1,nk2]=await Promise.all(
    ['orgs','divisions','materials','customers','nhom_sp','nhom_kh1','nhom_kh2'].map(g));
  ORGS=or.map(r=>[r.ma,r.ten]);ORGMAP={};or.forEach(r=>ORGMAP[r.ma]=r.ten);
  DIVS=di.map(r=>[r.ma,r.ten]);DIVMAP={};DIV_ORG={};di.forEach(r=>{DIVMAP[r.ma]=r.ten;DIV_ORG[r.ma]=r.org||'';});
  MG=nsp.map(r=>({id:r.ma,n:r.ten}));
  MA=ma.map(r=>({id:r.ma,n:r.ten,g:r.nhom_sp||'KHAC'}));
  CG1=nk1.map(r=>({id:r.ma,n:r.ten}));
  CG2=nk2.map(r=>({id:r.ma,n:r.ten,g1:r.nhom1||''}));
  CU=cu.map(r=>({id:r.ma,n:r.ten,g2:r.nhom_kh2||''}));
}
const divsForOrg=org=>org?DIVS.filter(d=>{const o=DIV_ORG[d[0]];return !o||o===org;}):DIVS;
const firstDiv=org=>{const d=divsForOrg(org);return d.length?d[0][0]:'';};   // ngành hàng đầu tiên hợp lệ của tổ chức

// ══════════ STATE ══════════
let S={data:[],col:{},adding:null,editing:null,form:{},
  pk:{sp:{open:false,q1:'',q2:''},kh:{open:false,q1:'',q2:'',q3:''}}};
const isO=id=>!!S.col[id];

// ══════════ LABELS ══════════
function spLabel(ids){
  if(!ids||!ids.length)return'Chọn SP';
  if(MA.length&&ids.length===MA.length)return'Tất cả SP';
  const gs=[...new Set(ids.map(id=>(MA.find(m=>m.id===id)||{}).g))];
  if(gs.length===1){const gn=(MG.find(g=>g.id===gs[0])||{}).n;if(gn&&ids.length===MA.filter(m=>m.g===gs[0]).length)return gn;}
  if(ids.length<=2)return ids.map(id=>(MA.find(m=>m.id===id)||{}).n||id).join(', ');
  return ids.length+' sản phẩm';
}
function khLabel(ids){
  if(!ids||!ids.length)return'Tất cả KH';
  if(CU.length&&ids.length===CU.length)return'Tất cả KH';
  const g2s=[...new Set(ids.map(id=>(CU.find(c=>c.id===id)||{}).g2))];
  if(g2s.length===1){if(ids.length===CU.filter(c=>c.g2===g2s[0]).length)return(CG2.find(g=>g.id===g2s[0])||{}).n||g2s[0];}
  const g1s=[...new Set(g2s.map(g2=>(CG2.find(g=>g.id===g2)||{}).g1))];
  if(g1s.length===1&&g1s[0]){const g2ids=CG2.filter(g=>g.g1===g1s[0]).map(g=>g.id);if(ids.length===CU.filter(c=>g2ids.includes(c.g2)).length)return(CG1.find(g=>g.id===g1s[0])||{}).n||g1s[0];}
  if(ids.length<=2)return ids.map(id=>(CU.find(c=>c.id===id)||{}).n||id).join(', ');
  return ids.length+' khách hàng';
}
const STM={active:{l:"Đang áp dụng",c:"#1a9a5a"},draft:{l:"Nháp",c:"#999"},expired:{l:"Hết hạn",c:"#c07b00"}};

// ══════════ INDENT ══════════
function indent(depth,isLast,pL){
  let h='';
  for(let i=0;i<depth;i++){
    const cur=i===depth-1,skipV=i<depth-1&&pL[i],bot=cur&&isLast?'50%':'0';
    h+='<span class="km-ind-s" style="width:22px">';
    if(!skipV)h+='<span class="km-ind-v" style="bottom:'+bot+'"></span>';
    if(cur)h+='<span class="km-ind-h"></span>';
    h+='</span>';
  }
  return h;
}

// ══════════ PICKERS ══════════
function spGrpState(gid,sel){const kids=MA.filter(m=>m.g===gid).map(m=>m.id);const c=kids.filter(k=>sel.has(k)).length;return c===0?'none':c===kids.length?'all':'partial';}
function renderSPPicker(selected){
  const sel=new Set(selected);const pk=S.pk.sp;
  const q1=pk.q1.toLowerCase(),q2=pk.q2.toLowerCase();
  let h='<div style="position:relative;display:inline-flex">';
  h+='<button class="km-pick-btn'+(pk.open?' active':'')+'" onclick="KM.tgPk(\'sp\')">'+esc(spLabel(selected))+' '+I.chev+'</button>';
  if(pk.open){
    h+='<div class="km-pop-backdrop" onclick="KM.closePk(\'sp\')"></div><div class="km-pop km-pop-sp">';
    h+='<div class="km-pop-tools"><span class="km-pop-cnt">'+sel.size+' SP đã chọn</span><span style="flex:1"></span>'
      +'<button class="km-pop-btn" onclick="KM.spAll()">Chọn tất cả</button>'
      +'<button class="km-pop-btn" onclick="KM.spNone()">Bỏ tất cả</button></div>';
    h+='<div class="km-pop-cols">';
    h+='<div class="km-pop-col"><div class="km-pop-col-hdr">Nhóm SP</div><div class="km-pop-col-search"><input class="km-pop-search" placeholder="Tìm nhóm..." value="'+esc(pk.q1)+'" oninput="KM.q(\'sp\',\'q1\',this.value)"></div><div class="km-pop-col-list">';
    MG.filter(g=>g.n.toLowerCase().includes(q1)).sort((a,b)=>(spGrpState(b.id,sel)!=='none'?1:0)-(spGrpState(a.id,sel)!=='none'?1:0)).forEach(g=>{const st=spGrpState(g.id,sel);
      h+='<div class="km-pop-item'+(st!=='none'?' sel':'')+'" onclick="KM.toggleSPGrp(\''+g.id+'\')"><input type="checkbox"'+(st==='all'?' checked':'')+(st==='partial'?' data-ind="1"':'')+'><label>'+esc(g.n)+'</label></div>';});
    h+='</div></div>';
    h+='<div class="km-pop-col"><div class="km-pop-col-hdr">Sản phẩm</div><div class="km-pop-col-search"><input class="km-pop-search" placeholder="Tìm SP..." value="'+esc(pk.q2)+'" oninput="KM.q(\'sp\',\'q2\',this.value)"></div><div class="km-pop-col-list">';
    MA.filter(m=>m.n.toLowerCase().includes(q2)||m.id.toLowerCase().includes(q2)).sort((a,b)=>(sel.has(b.id)?1:0)-(sel.has(a.id)?1:0)).slice(0,300).forEach(m=>{
      h+='<div class="km-pop-item'+(sel.has(m.id)?' sel':'')+'" onclick="KM.toggleSPItem(\''+m.id+'\')"><input type="checkbox"'+(sel.has(m.id)?' checked':'')+'><label>'+esc(m.id)+' — '+esc(m.n)+'</label></div>';});
    h+='</div></div></div></div>';
  }
  h+='</div>';return h;
}
function renderKHPicker(selected){
  const sel=new Set(selected);const pk=S.pk.kh;   // mặc định: rỗng = không tick gì; tick tới đâu chọn tới đó
  const q1=pk.q1.toLowerCase(),q2=pk.q2.toLowerCase(),q3=pk.q3.toLowerCase();
  const g1St=g1id=>{const kids=CU.filter(c=>CG2.filter(g=>g.g1===g1id).map(g=>g.id).includes(c.g2)).map(c=>c.id);const c=kids.filter(k=>sel.has(k)).length;return c===0?'none':c===kids.length?'all':'partial';};
  const g2St=g2id=>{const kids=CU.filter(c=>c.g2===g2id).map(c=>c.id);const c=kids.filter(k=>sel.has(k)).length;return c===0?'none':c===kids.length?'all':'partial';};
  const chk=id=>sel.has(id);
  let h='<div style="position:relative;display:inline-flex">';
  h+='<button class="km-pick-btn'+(pk.open?' active':'')+'" onclick="KM.tgPk(\'kh\')">'+esc(khLabel(selected))+' '+I.chev+'</button>';
  if(pk.open){
    h+='<div class="km-pop-backdrop" onclick="KM.closePk(\'kh\')"></div><div class="km-pop km-pop-kh">';
    h+='<div class="km-pop-tools"><span class="km-pop-cnt">'+sel.size+' KH đã chọn</span><span style="flex:1"></span>'
      +'<button class="km-pop-btn" onclick="KM.khAll()">Chọn tất cả</button>'
      +'<button class="km-pop-btn" onclick="KM.khNone()">Bỏ tất cả</button></div>';
    h+='<div class="km-pop-cols">';
    h+='<div class="km-pop-col"><div class="km-pop-col-hdr">Nhóm KH 1</div><div class="km-pop-col-search"><input class="km-pop-search" placeholder="Tìm..." value="'+esc(pk.q1)+'" oninput="KM.q(\'kh\',\'q1\',this.value)"></div><div class="km-pop-col-list">';
    CG1.filter(g=>g.n.toLowerCase().includes(q1)).sort((a,b)=>(g1St(b.id)!=='none'?1:0)-(g1St(a.id)!=='none'?1:0)).forEach(g=>{const st=g1St(g.id);
      h+='<div class="km-pop-item'+(st!=='none'?' sel':'')+'" onclick="KM.toggleKHG1(\''+g.id+'\')"><input type="checkbox"'+(st==='all'?' checked':'')+(st==='partial'?' data-ind="1"':'')+'><label>'+esc(g.n)+'</label></div>';});
    h+='</div></div>';
    h+='<div class="km-pop-col"><div class="km-pop-col-hdr">Nhóm KH 2</div><div class="km-pop-col-search"><input class="km-pop-search" placeholder="Tìm..." value="'+esc(pk.q2)+'" oninput="KM.q(\'kh\',\'q2\',this.value)"></div><div class="km-pop-col-list">';
    CG2.filter(g=>g.n.toLowerCase().includes(q2)).sort((a,b)=>(g2St(b.id)!=='none'?1:0)-(g2St(a.id)!=='none'?1:0)).forEach(g=>{const st=g2St(g.id);
      h+='<div class="km-pop-item'+(st!=='none'?' sel':'')+'" onclick="KM.toggleKHG2(\''+g.id+'\')"><input type="checkbox"'+(st==='all'?' checked':'')+(st==='partial'?' data-ind="1"':'')+'><label>'+esc(g.n)+'</label></div>';});
    h+='</div></div>';
    h+='<div class="km-pop-col"><div class="km-pop-col-hdr">Khách hàng</div><div class="km-pop-col-search"><input class="km-pop-search" placeholder="Tìm KH..." value="'+esc(pk.q3)+'" oninput="KM.q(\'kh\',\'q3\',this.value)"></div><div class="km-pop-col-list">';
    CU.filter(c=>c.n.toLowerCase().includes(q3)||c.id.toLowerCase().includes(q3)).sort((a,b)=>(chk(b.id)?1:0)-(chk(a.id)?1:0)).forEach(c=>{
      h+='<div class="km-pop-item'+(chk(c.id)?' sel':'')+'" onclick="KM.toggleKHItem(\''+c.id+'\')"><input type="checkbox"'+(chk(c.id)?' checked':'')+'><label>'+esc(c.id)+' — '+esc(c.n)+'</label></div>';});
    h+='</div></div></div></div>';
  }
  h+='</div>';return h;
}

// ══════════ FORM RENDERERS ══════════
function orgOpts(val){return ORGS.map(([c,n])=>'<option value="'+esc(c)+'"'+(c===val?' selected':'')+'>'+esc(c)+' — '+esc(n)+'</option>').join('');}
function divOpts(val,org){return divsForOrg(org).map(([c,n])=>'<option value="'+esc(c)+'"'+(c===val?' selected':'')+'>'+esc(c)+' — '+esc(n)+'</option>').join('');}

function renderCTForm(initId){
  const f=S.form;
  let h='<div class="km-ct-form">';
  h+='<div class="km-ct-form-row">';
  h+='<div class="km-ct-field" style="width:130px"><label>Mã CT</label><input value="'+esc(f.ma_ct)+'" placeholder="KM-2026-..." oninput="KM.f(\'ma_ct\',this.value)"></div>';
  h+='<div class="km-ct-field km-grow"><label>Tên chương trình</label><input value="'+esc(f.ten)+'" placeholder="Nhập tên chương trình..." oninput="KM.f(\'ten\',this.value)"></div>';
  h+='</div>';
  h+='<div class="km-ct-form-row">';
  h+='<div class="km-ct-field"><label>Tổ chức bán hàng</label><select onchange="KM.setOrg(this.value)">'+orgOpts(f.org)+'</select></div>';
  h+='<div class="km-ct-field"><label>Ngành hàng</label><select onchange="KM.f(\'div\',this.value)">'+divOpts(f.div,f.org)+'</select></div>';
  h+='<div class="km-ct-field"><label>Bắt đầu</label><input type="date" value="'+esc(f.ngay_bd||'')+'" oninput="KM.f(\'ngay_bd\',this.value)"></div>';
  h+='<span style="color:#bbb;padding-top:18px">→</span>';
  h+='<div class="km-ct-field"><label>Kết thúc</label><input type="date" value="'+esc(f.ngay_kt||'')+'" oninput="KM.f(\'ngay_kt\',this.value)"></div>';
  h+='<div class="km-ct-field"><label>Trạng thái</label><select onchange="KM.f(\'status\',this.value)"><option value="draft"'+(f.status==='draft'?' selected':'')+'>Nháp</option><option value="active"'+(f.status==='active'?' selected':'')+'>Đang áp dụng</option><option value="expired"'+(f.status==='expired'?' selected':'')+'>Hết hạn</option></select></div>';
  const ok=f.ten&&f.ma_ct&&f.ngay_bd&&f.ngay_kt;
  h+='<div class="km-form-actions">';
  h+='<button class="km-ob" style="opacity:'+(ok?1:.3)+'" onclick="KM.submitCT(\''+esc(initId||'')+'\')">'+I.ok+'</button>';
  h+='<button class="km-xb" onclick="KM.cancel()">'+I.x+'</button>';
  h+='</div></div></div>';
  return h;
}
function renderPVForm(ctId,initId){
  const f=S.form;
  let h='<div class="km-ff" style="margin-left:4px;overflow:visible">';
  h+='<span class="km-pv-dot"></span>';
  h+=renderSPPicker(f.scopeIds||[]);
  h+='<span class="km-pv-arrow">→</span>';
  h+=renderKHPicker(f.targetIds||[]);
  const ok=(f.scopeIds||[]).length>0;
  h+='<button class="km-ob" style="opacity:'+(ok?1:.3)+'" onclick="KM.submitPV(\''+ctId+'\',\''+(initId||'')+'\')">'+I.ok+'</button>';
  h+='<button class="km-xb" onclick="KM.cancel()">'+I.x+'</button>';
  h+='</div>';return h;
}
function renderDKForm(ctId,pvId,initId){
  const f=S.form;
  let h='<div class="km-ff" style="margin-left:4px">';
  h+='<span class="km-ff-label">Từ</span>';
  h+='<input type="number" value="'+(f.nguong||'')+'" min="1" placeholder="SL" oninput="KM.f(\'nguong\',this.value)">';
  h+='<span class="km-ff-label">tặng</span>';
  h+='<select onchange="KM.f(\'unit\',this.value)" style="height:28px"><option value="pct"'+(f.unit==='pct'?' selected':'')+'>%</option><option value="qty"'+(f.unit==='qty'?' selected':'')+'>SL</option></select>';
  h+='<input type="number" value="'+(f.val||'')+'" min="1" placeholder="GT" oninput="KM.f(\'val\',this.value)">';
  const ok=f.nguong&&f.val&&+f.nguong>0&&+f.val>0;
  h+='<button class="km-ob" style="opacity:'+(ok?1:.3)+'" onclick="KM.submitDK(\''+ctId+'\',\''+pvId+'\',\''+(initId||'')+'\')">'+I.ok+'</button>';
  h+='<button class="km-xb" onclick="KM.cancel()">'+I.x+'</button>';
  h+='</div>';return h;
}

// ══════════ RENDER ══════════
function render(){
  const d=S.data;let h='';
  const isA=(lv,...ids)=>S.adding&&S.adding.lv===lv&&ids.every((v,i)=>S.adding['p'+i]===v);
  const isE=id=>S.editing===id;

  if(isA('ct')){
    h+='<div class="km-row" style="min-height:44px;border-bottom:1px solid #eee"><span class="km-pd"></span><span class="km-sp"></span>'+renderCTForm(null)+'</div>';
  }

  d.forEach(ct=>{
    const st=STM[ct.status]||STM.draft;
    h+='<div class="km-row km-row-ct"><span class="km-pd"></span>';
    h+='<button class="km-tg" onclick="KM.tog(\''+ct.ct_id+'\')">'+(isO(ct.ct_id)?I.down:I.right)+'</button>';
    if(isE(ct.ct_id)){h+=renderCTForm(ct.ct_id);}
    else{
      h+='<div class="km-ct-main"><div class="km-ct-line1"><span class="km-ct-code">'+esc(ct.ma_ct)+'</span><span class="km-ct-name">'+esc(ct.ten)+'</span></div>';
      h+='<div class="km-ct-line2">'+fd(ct.ngay_bd)+' → '+fd(ct.ngay_kt)+'</div></div>';
      h+='<span class="km-cr">';
      h+='<span class="km-col-org" title="'+esc(ORGMAP[ct.org]||ct.org)+'">'+esc(ORGMAP[ct.org]||ct.org||'')+'</span>';
      h+='<span class="km-col-div" title="'+esc(DIVMAP[ct.div]||ct.div)+'">'+esc(DIVMAP[ct.div]||ct.div||'')+'</span>';
      h+='<span class="km-st" style="color:'+st.c+'"><span class="km-st-dot" style="background:'+st.c+'"></span>'+st.l+'</span>';
      h+='<button class="km-ib km-ib-e km-ha" onclick="KM.editCT(\''+ct.ct_id+'\')">'+I.pen+'</button>';
      h+='<button class="km-ib km-ib-d km-ha" onclick="KM.delCT(\''+ct.ct_id+'\')">'+I.del+'</button>';
      h+='</span>';
    }
    h+='</div>';
    if(!isO(ct.ct_id))return;

    const noPV=ct.phamvi.length===0;
    h+='<div class="km-row km-row-pv" style="overflow:visible"><span class="km-pd"></span>'+indent(1,noPV,[false])+'<span class="km-sp"></span>';
    if(isA('pv',ct.ct_id)){h+=renderPVForm(ct.ct_id,null);}
    else{h+='<button class="km-ab" style="margin-left:4px" onclick="KM.startAdd(\'pv\',\''+ct.ct_id+'\')">'+I.plus+' phạm vi</button>';}
    h+='</div>';

    ct.phamvi.forEach((pv,pvi)=>{
      const hasDK=pv.dieukien.length>0,isLastPV=pvi===ct.phamvi.length-1;
      h+='<div class="km-row km-row-pv" style="'+(isE(pv.pv_id)?'overflow:visible':'')+'"><span class="km-pd"></span>'+indent(1,isLastPV,[false]);
      if(isE(pv.pv_id)){h+='<span class="km-sp"></span>'+renderPVForm(ct.ct_id,pv.pv_id);}
      else{
        if(hasDK)h+='<button class="km-tg" onclick="KM.tog(\''+pv.pv_id+'\')">'+(isO(pv.pv_id)?I.down:I.right)+'</button>';
        else h+='<span class="km-sp"></span>';
        h+='<span class="km-pv-label"><span class="km-pv-dot"></span><span class="km-pv-sp">'+esc(spLabel(pv.scopeIds))+'</span><span class="km-pv-arrow">→</span><span class="km-pv-kh">'+esc(khLabel(pv.targetIds))+'</span></span>';
        h+='<span class="km-cr">';
        if(hasDK&&!isO(pv.pv_id))h+='<span style="font-size:11px;color:#bbb">'+pv.dieukien.length+' điều kiện</span>';
        h+='<button class="km-ib km-ib-e km-ha" onclick="KM.editPV(\''+ct.ct_id+'\',\''+pv.pv_id+'\')">'+I.pen+'</button>';
        h+='<button class="km-ib km-ib-d km-ha" onclick="KM.delPV(\''+pv.pv_id+'\')">'+I.del+'</button>';
        h+='</span>';
      }
      h+='</div>';

      if(hasDK&&isO(pv.pv_id)){
        pv.dieukien.forEach(dk=>{
          h+='<div class="km-row km-row-dk"><span class="km-pd"></span>'+indent(2,false,[isLastPV,false])+'<span class="km-sp"></span>';
          if(isE(dk.dk_id)){h+=renderDKForm(ct.ct_id,pv.pv_id,dk.dk_id);}
          else{
            h+='<span class="km-dk-pills"><span class="km-dk-thresh">≥ '+dk.nguong+'</span><span class="km-dk-val">'+(dk.unit==='pct'?dk.val+'%':'+'+dk.val)+'</span></span>';
            h+='<span class="km-cr"><button class="km-ib km-ib-e km-ha" onclick="KM.editDK(\''+dk.dk_id+'\')">'+I.pen+'</button><button class="km-ib km-ib-d km-ha" onclick="KM.delDK(\''+dk.dk_id+'\')">'+I.del+'</button></span>';
          }
          h+='</div>';
        });
      }
      if(!hasDK||isO(pv.pv_id)){
        h+='<div class="km-row km-row-dk"><span class="km-pd"></span>'+indent(2,true,[isLastPV,false])+'<span class="km-sp"></span>';
        if(isA('dk',ct.ct_id,pv.pv_id)){h+=renderDKForm(ct.ct_id,pv.pv_id,null);}
        else{h+='<button class="km-ab" style="margin-left:4px" onclick="KM.startAdd(\'dk\',\''+ct.ct_id+'\',\''+pv.pv_id+'\')">'+I.plus+' điều kiện</button>';}
        h+='</div>';
      }
    });
  });

  const tree=$('#km-tree');if(tree){tree.innerHTML=h;tree.querySelectorAll('input[data-ind]').forEach(i=>i.indeterminate=true);   // nhóm chọn 1 phần → ô tick lửng
    tree.querySelectorAll('.km-pop').forEach(pop=>{   // popover position:fixed → đặt dưới nút, luôn nổi trên cùng, không bị card che
      const btn=pop.parentElement&&pop.parentElement.querySelector('.km-pick-btn');if(!btn)return;
      const r=btn.getBoundingClientRect();
      pop.style.left=Math.max(8,Math.min(r.left,window.innerWidth-pop.offsetWidth-8))+'px';
      pop.style.top=(r.bottom+5)+'px';
    });
  }
  const totalPV=d.reduce((a,p)=>a+p.phamvi.length,0);
  const tb=$('#km-toolbar');if(tb)tb.innerHTML='<button class="km-tb-add" onclick="KM.startAdd(\'ct\')">'+I.plus+' Thêm chương trình</button><span style="margin-left:auto;font-size:12px;color:#999">'+d.length+' chương trình · '+totalPV+' phạm vi</span>';
}

async function loadTree(){
  try{const r=await api.get('/api/khuyen-mai');S.data=r.programs||[];render();}catch(e){onErr(e);}
}

// ══════════ HANDLERS (KM namespace cho inline onclick) ══════════
function find(ctId){return S.data.find(c=>c.ct_id===ctId);}
function findPV(ctId,pvId){const c=find(ctId);return c&&c.phamvi.find(p=>p.pv_id===pvId);}
function findDK(dkId){for(const c of S.data)for(const p of c.phamvi){const d=p.dieukien.find(x=>x.dk_id===dkId);if(d)return d;}return null;}
function resetPk(){S.pk={sp:{open:false,q1:'',q2:''},kh:{open:false,q1:'',q2:'',q3:''}};}

// Cập nhật độ mờ nút tick "OK" của form đang mở mà KHÔNG render lại (giữ con trỏ đang gõ)
function refreshFormOk(){
  const btn=document.querySelector('#km-tree .km-ob');if(!btn)return;
  const f=S.form;let ok;
  if('scopeIds' in f)ok=(f.scopeIds||[]).length>0;                                  // form Phạm vi
  else if(('nguong' in f)||('unit' in f))ok=f.nguong&&f.val&&+f.nguong>0&&+f.val>0;  // form Điều kiện
  else ok=f.ten&&f.ma_ct&&f.ngay_bd&&f.ngay_kt;                                      // form Chương trình
  btn.style.opacity=ok?1:.3;
}
const KM={
  tog(id){S.col[id]=!S.col[id];render();},
  f(field,val){S.form[field]=val;refreshFormOk();},   // gõ xong → nút tick sáng lại ngay khi đủ điều kiện
  setOrg(val){S.form.org=val;const cur=S.form.div;if(!cur||(DIV_ORG[cur]&&DIV_ORG[cur]!==val))S.form.div=firstDiv(val);render();},
  q(kind,field,val){S.pk[kind][field]=val;render();},
  tgPk(kind){S.pk[kind].open=!S.pk[kind].open;render();},
  closePk(kind){S.pk[kind].open=false;render();},
  startAdd(lv,p0,p1){S.adding={lv,p0,p1};S.editing=null;const o0=(ORGS[0]||[''])[0];S.form=lv==='ct'?{status:'draft',org:o0,div:firstDiv(o0)}:{};resetPk();render();},
  cancel(){S.adding=null;S.editing=null;render();},
  editCT(ctId){const c=find(ctId);if(!c)return;S.editing=ctId;S.adding=null;const org=c.org||(ORGS[0]||[''])[0];S.form={ma_ct:c.ma_ct,ten:c.ten,org:org,div:c.div||firstDiv(org),status:c.status,ngay_bd:c.ngay_bd,ngay_kt:c.ngay_kt};resetPk();render();},
  editPV(ctId,pvId){const p=findPV(ctId,pvId);if(!p)return;S.editing=pvId;S.adding=null;S.form={scopeIds:[...p.scopeIds],targetIds:[...p.targetIds]};resetPk();render();},
  editDK(dkId){const d=findDK(dkId);if(!d)return;S.editing=dkId;S.adding=null;S.form={nguong:d.nguong,val:d.val,unit:d.unit};resetPk();render();},
  spAll(){S.form.scopeIds=MA.map(m=>m.id);render();},
  spNone(){S.form.scopeIds=[];render();},
  toggleSPGrp(gid){const sel=new Set(S.form.scopeIds||[]);const kids=MA.filter(m=>m.g===gid).map(m=>m.id);const allIn=kids.every(k=>sel.has(k));kids.forEach(k=>allIn?sel.delete(k):sel.add(k));S.form.scopeIds=[...sel];render();},
  toggleSPItem(id){const sel=new Set(S.form.scopeIds||[]);sel.has(id)?sel.delete(id):sel.add(id);S.form.scopeIds=[...sel];render();},
  khAll(){S.form.targetIds=CU.map(c=>c.id);render();},
  khNone(){S.form.targetIds=[];render();},
  toggleKHG1(g1id){const sel=new Set(S.form.targetIds||[]);const kids=CU.filter(c=>CG2.filter(g=>g.g1===g1id).map(g=>g.id).includes(c.g2)).map(c=>c.id);const allIn=kids.every(k=>sel.has(k));kids.forEach(k=>allIn?sel.delete(k):sel.add(k));S.form.targetIds=[...sel];render();},
  toggleKHG2(g2id){const sel=new Set(S.form.targetIds||[]);const kids=CU.filter(c=>c.g2===g2id).map(c=>c.id);const allIn=kids.every(k=>sel.has(k));kids.forEach(k=>allIn?sel.delete(k):sel.add(k));S.form.targetIds=[...sel];render();},
  toggleKHItem(id){const sel=new Set(S.form.targetIds||[]);sel.has(id)?sel.delete(id):sel.add(id);S.form.targetIds=[...sel];render();},
  async submitCT(initId){
    const f=S.form;if(!f.ten||!f.ma_ct||!f.ngay_bd||!f.ngay_kt)return;
    const body={ma_ct:f.ma_ct,ten:f.ten,org:f.org||(ORGS[0]||[''])[0],div:f.div||'',status:f.status||'draft',ngay_bd:f.ngay_bd,ngay_kt:f.ngay_kt};
    try{if(initId)await api.post('/api/khuyen-mai/ct/sua',{ct_id:initId,...body});else await api.post('/api/khuyen-mai/ct/them',body);
      S.adding=null;S.editing=null;await loadTree();toast('Đã lưu chương trình');}catch(e){onErr(e);}
  },
  async submitPV(ctId,initId){
    const f=S.form;if(!(f.scopeIds||[]).length)return;
    const body={scopeIds:[...(f.scopeIds||[])],targetIds:[...(f.targetIds||[])]};
    try{if(initId)await api.post('/api/khuyen-mai/pv/sua',{pv_id:initId,...body});else await api.post('/api/khuyen-mai/pv/them',{ct_id:ctId,...body});
      S.adding=null;S.editing=null;await loadTree();}catch(e){onErr(e);}
  },
  async submitDK(ctId,pvId,initId){
    const f=S.form;if(!f.nguong||!f.val||+f.nguong<=0||+f.val<=0)return;
    const body={nguong:+f.nguong,val:+f.val,unit:f.unit||'pct'};
    try{if(initId)await api.post('/api/khuyen-mai/dk/sua',{dk_id:initId,...body});else await api.post('/api/khuyen-mai/dk/them',{pv_id:pvId,...body});
      S.adding=null;S.editing=null;await loadTree();}catch(e){onErr(e);}
  },
  async delCT(ctId){const c=find(ctId);if(!c)return;if(!confirm('Xóa chương trình "'+(c.ma_ct||c.ten)+'" và toàn bộ phạm vi/điều kiện?'))return;try{await api.post('/api/khuyen-mai/ct/xoa',{ct_id:ctId});await loadTree();}catch(e){onErr(e);}},
  async delPV(pvId){if(!confirm('Xóa phạm vi này và các điều kiện bên trong?'))return;try{await api.post('/api/khuyen-mai/pv/xoa',{pv_id:pvId});await loadTree();}catch(e){onErr(e);}},
  async delDK(dkId){try{await api.post('/api/khuyen-mai/dk/xoa',{dk_id:dkId});await loadTree();}catch(e){onErr(e);}},
};
window.KM=KM;

// ══════════ CSS (scoped #km-wrap) ══════════
function injectCSS(){
  if($('#km-css'))return;
  const css=document.createElement('style');css.id='km-css';css.textContent=`
#km-wrap{font-size:13px;color:#2a2a2a}
#km-wrap .km-toolbar{height:40px;border-bottom:1px solid #e8e8e8;display:flex;align-items:center;padding:0 16px;gap:12px;background:#fafafa}
#km-wrap .km-row{display:flex;align-items:center;min-height:32px;padding-right:16px;font-size:13px;white-space:nowrap}
#km-wrap .km-row:hover{background:#f7f8fa}
#km-wrap .km-row .km-ha{opacity:0;transition:opacity .12s}
#km-wrap .km-row:hover .km-ha{opacity:1}
#km-wrap .km-row-ct{min-height:52px;background:#f8f9fa;border-top:1px solid #eee;padding:2px 0}
#km-wrap .km-row-ct:hover{background:#f2f4f6}
#km-wrap .km-ct-main{display:flex;flex-direction:column;gap:1px;overflow:hidden;margin-left:4px;flex:1;min-width:0}
#km-wrap .km-ct-line1{display:flex;align-items:baseline;gap:8px;font-size:13.5px;font-weight:700}
#km-wrap .km-ct-code{color:#0d7377}
#km-wrap .km-ct-name{color:#333;overflow:hidden;text-overflow:ellipsis}
#km-wrap .km-ct-line2{font-size:11.5px;color:#999}
#km-wrap .km-row-pv{min-height:36px}
#km-wrap .km-pv-label{display:flex;align-items:center;gap:6px;margin-left:4px}
#km-wrap .km-pv-dot{width:5px;height:5px;border-radius:99px;background:#0d7377;flex-shrink:0}
#km-wrap .km-pv-sp{font-weight:600;color:#333}
#km-wrap .km-pv-arrow{color:#ccc;font-size:12px}
#km-wrap .km-pv-kh{color:#666}
#km-wrap .km-row-dk{min-height:30px;font-size:12px;color:#777}
#km-wrap .km-dk-pills{display:flex;align-items:center;gap:6px;margin-left:4px}
#km-wrap .km-dk-thresh{color:#888;font-size:11.5px}
#km-wrap .km-dk-val{font-weight:700;color:#0d7377;font-size:12px}
#km-wrap .km-cr{margin-left:auto;display:flex;align-items:center;gap:10px;color:#aaa;font-size:11.5px;flex-shrink:0}
#km-wrap .km-col-org{display:inline-block;width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;color:#888}
#km-wrap .km-col-div{display:inline-block;width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;color:#888}
#km-wrap .km-st{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;min-width:92px}
#km-wrap .km-st-dot{width:6px;height:6px;border-radius:99px}
#km-wrap .km-tg{width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;color:#bbb;border:none;background:none;padding:0;border-radius:4px;flex-shrink:0}
#km-wrap .km-tg:hover{background:#e4e4e4;color:#666}
#km-wrap .km-ib{width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:none;background:none;cursor:pointer;border-radius:4px;padding:0}
#km-wrap .km-ib-d{color:#ccc}#km-wrap .km-ib-d:hover{background:#fee;color:#e55}
#km-wrap .km-ib-e{color:#ccc}#km-wrap .km-ib-e:hover{background:#e8f4fe;color:#2889d6}
#km-wrap .km-ab{display:inline-flex;align-items:center;gap:3px;height:26px;padding:0 10px;border:1px dashed #d5d5d5;border-radius:4px;background:none;color:#bbb;font-size:11px;cursor:pointer;font-family:inherit}
#km-wrap .km-ab:hover{border-color:#0d7377;color:#0d7377}
#km-wrap .km-ob,#km-wrap .km-xb{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;padding:0}
#km-wrap .km-ob{color:#1a9a5a;border-color:#c3e6cb}#km-wrap .km-ob:hover{background:#edf7ed}
#km-wrap .km-xb{color:#e55;border-color:#f5c6cb}#km-wrap .km-xb:hover{background:#fef2f2}
#km-wrap .km-ct-form{background:#f4f5f7;border:1px solid #e4e4e4;border-radius:6px;padding:10px 14px;margin:4px 0 4px 4px;display:flex;flex-direction:column;gap:8px;white-space:normal;flex:1}
#km-wrap .km-ct-form-row{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap}
#km-wrap .km-ct-field{display:flex;flex-direction:column;gap:2px}
#km-wrap .km-ct-field label{font-size:10px;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:.3px}
#km-wrap .km-ct-field input,#km-wrap .km-ct-field select{font-family:inherit;font-size:12px;padding:4px 8px;height:30px;border:1px solid #ddd;border-radius:4px;outline:none;background:#fff;color:#333}
#km-wrap .km-ct-field input:focus,#km-wrap .km-ct-field select:focus{border-color:#0d7377;box-shadow:0 0 0 2px #0d737718}
#km-wrap .km-grow{flex:1;min-width:160px}#km-wrap .km-grow input{width:100%}
#km-wrap .km-form-actions{display:flex;align-items:center;gap:6px;padding-bottom:2px}
#km-wrap .km-ff{display:flex;align-items:center;gap:6px;min-height:32px;font-size:12px;flex-wrap:wrap;position:relative}
#km-wrap .km-ff input,#km-wrap .km-ff select{font-family:inherit;font-size:12px;padding:3px 8px;height:28px;border:1px solid #ddd;border-radius:4px;outline:none;background:#fff;color:#333}
#km-wrap .km-ff input:focus,#km-wrap .km-ff select:focus{border-color:#0d7377;box-shadow:0 0 0 2px #0d737718}
#km-wrap .km-ff input[type=number]{width:5em}
#km-wrap .km-ff-label{color:#999;font-size:11px;font-weight:600}
#km-wrap .km-pick-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-family:inherit;font-size:12px;color:#333;white-space:nowrap}
#km-wrap .km-pick-btn:hover{border-color:#0d7377}
#km-wrap .km-pick-btn.active{border-color:#0d7377;box-shadow:0 0 0 2px #0d737722}
#km-wrap .km-pop{position:fixed;z-index:9999;background:#fff;border:1px solid #ddd;border-radius:6px;box-shadow:0 8px 24px #0003;display:flex;font-size:12px;max-height:300px}
#km-wrap .km-pop-col{min-width:150px;max-width:230px;padding:6px 0;border-right:1px solid #eee;display:flex;flex-direction:column;overflow:hidden}
#km-wrap .km-pop-col:last-child{border-right:none}
#km-wrap .km-pop-col-hdr{padding:2px 10px 4px;font-size:10px;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:.5px;flex-shrink:0}
#km-wrap .km-pop-col-search{padding:0 6px 4px;flex-shrink:0}
#km-wrap .km-pop-col-list{flex:1;min-height:0;overflow-y:auto}
#km-wrap .km-pop-item{display:flex;align-items:center;gap:6px;padding:4px 10px;cursor:pointer;white-space:nowrap}
#km-wrap .km-pop-item:hover{background:#f5f5f5}
#km-wrap .km-pop-item.sel{background:#f0faf9}
#km-wrap .km-pop-item label{cursor:pointer;user-select:none}
#km-wrap .km-pop-item input[type=checkbox]{margin:0;cursor:pointer;accent-color:#0d7377}
#km-wrap .km-pop-search{width:100%;padding:4px 6px;border:1px solid #e4e4e4;border-radius:3px;font-size:11px;font-family:inherit;outline:none}
#km-wrap .km-pop-search:focus{border-color:#0d7377}
#km-wrap .km-pop-backdrop{position:fixed;top:0;left:0;right:0;bottom:0;z-index:998}
#km-wrap .km-pop-kh,#km-wrap .km-pop-sp{flex-direction:column;max-height:346px}
#km-wrap .km-pop-sp .km-pop-col{max-height:304px}
#km-wrap .km-pop-tools{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid #eee}
#km-wrap .km-pop-cnt{font-size:11px;color:#888;font-weight:600}
#km-wrap .km-pop-btn{height:24px;padding:0 10px;border:1px solid #ddd;border-radius:4px;background:#fff;font-size:11px;font-family:inherit;cursor:pointer;color:#0d7377;font-weight:600}
#km-wrap .km-pop-btn:hover{background:#f0faf9;border-color:#0d7377}
#km-wrap .km-pop-cols{display:flex;min-height:0;overflow:hidden}
#km-wrap .km-pop-kh .km-pop-col{max-height:304px}
#km-wrap .km-ind-s{display:inline-block;align-self:stretch;position:relative;flex-shrink:0}
#km-wrap .km-ind-v{position:absolute;left:9px;top:0;width:1px;background:#e4e4e4}
#km-wrap .km-ind-h{position:absolute;left:9px;top:50%;width:9px;height:1px;background:#e4e4e4}
#km-wrap .km-sp{width:22px;flex-shrink:0;display:inline-block}
#km-wrap .km-pd{width:12px;flex-shrink:0;display:inline-block}
#km-wrap svg.km-ico{display:inline-block;vertical-align:middle}
#km-wrap .km-tb-add{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 12px;border:1px solid #0d737744;border-radius:4px;background:#fff;cursor:pointer;font-family:inherit;font-size:12px;color:#0d7377;font-weight:600}
#km-wrap .km-tb-add:hover{background:#f0faf9;border-color:#0d7377}
`;
  document.head.appendChild(css);
}

function buildSkeleton(container){
  container.innerHTML='<div id="km-wrap"><div class="card" style="overflow:hidden"><div class="km-toolbar" id="km-toolbar"></div><div id="km-tree"></div></div></div>';
}

window.KhuyenMai={
  async mount(container){
    injectCSS();
    buildSkeleton(container);
    await loadRefs();
    await loadTree();
  },
  reload:loadTree,
};
})();
