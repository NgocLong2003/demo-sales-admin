/* Phân công — trình sửa CÂY phân cấp chức vụ theo (Kỳ × Tổ chức × Ngành).
   Tách riêng; master.html gọi PhanCong.mount(container). Tự lưu theo từng thao tác. */
(function(){
'use strict';
const $=(s,r)=>(r||document).querySelector(s);
const api={
  get:p=>fetch(p).then(r=>r.json()),
  post:(p,b)=>fetch(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)})
    .then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j;})
};
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function toast(m){let t=$('#toast');if(t){t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),2400);}}
function onErr(e){console.error(e);toast('Lỗi: '+((e&&e.message)||e));}

const S={ky:'',org:'',nganh:'',rows:[],prev_ky:null,emps:[],empMap:{}};
let root=null;

function injectCSS(){
  if($('#pc-css'))return;
  const css=document.createElement('style');css.id='pc-css';css.textContent=`
  .pc-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .pc-toolbar select{height:32px;border:1px solid var(--b);border-radius:var(--rs);padding:0 8px;font-size:13px;font-family:inherit;background:var(--bg);color:var(--t1)}
  .pc-tbl{width:100%;border-collapse:collapse}
  .pc-tbl thead th{background:var(--sub);font-size:10px;font-weight:600;color:var(--t2);padding:7px 10px;text-align:left;border-bottom:1px solid var(--b);white-space:nowrap}
  .pc-tbl tbody td{padding:4px 10px;border-bottom:1px solid #f1f3f4;vertical-align:middle}
  .pc-tbl tbody tr:hover{background:#f6f8fa}
  .pc-name{display:flex;align-items:center;gap:6px}
  .pc-tw{color:var(--t3);font-size:12px;font-family:monospace;white-space:pre}
  .pc-nm{cursor:text;padding:2px 6px;border-radius:4px;font-weight:500}
  .pc-nm:hover{background:var(--hov)}
  .pc-person{cursor:pointer;padding:2px 8px;border-radius:var(--rs);border:1px dashed var(--au-b);background:var(--au-bg);font-size:12px;display:inline-flex;gap:6px;align-items:center}
  .pc-person.has{border-style:solid;border-color:var(--b);background:var(--bg)}
  .pc-person .pc-ma{font-weight:600;color:var(--acc)}
  .pc-codes{cursor:text;min-height:24px;display:flex;flex-wrap:wrap;gap:3px;align-items:center}
  .pc-chip{background:var(--abg);color:var(--acc);border-radius:10px;padding:1px 8px;font-size:11px;font-weight:600}
  .pc-codes .ph{color:var(--t3);font-size:12px}
  .pc-act{display:flex;gap:2px;justify-content:flex-end}
  .pc-ie{height:28px;padding:0 8px;border:1px solid var(--bf);border-radius:4px;font-size:13px;font-family:inherit;box-shadow:0 0 0 2px var(--abg);outline:none}
  .pc-pop{position:fixed;background:var(--bg);border:1px solid var(--b);border-radius:var(--rs);box-shadow:0 8px 24px rgba(0,0,0,.18);z-index:3000;padding:6px;min-width:240px}
  .pc-pop input.search{width:100%;height:32px;padding:0 8px;border:1px solid var(--b);border-radius:4px;font-size:13px;font-family:inherit;margin-bottom:6px;outline:none}
  .pc-pop .list{max-height:240px;overflow-y:auto}
  .pc-pop .it{padding:6px 8px;border-radius:4px;cursor:pointer;font-size:13px;display:flex;gap:8px}
  .pc-pop .it:hover,.pc-pop .it.on{background:var(--abg)}
  .pc-pop .it .c{font-weight:600;color:var(--acc)}
  .pc-pop .it.clear{color:var(--red)}
  .pc-empty{padding:30px;text-align:center;color:var(--t3);font-size:13px}`;
  document.head.appendChild(css);
}

function buildSkeleton(container){
  container.innerHTML=`
  <div class="card">
    <div class="card-head">
      <div class="pc-toolbar">
        <span class="card-title" style="margin-right:4px">Phân công</span>
        <select id="pc-ky"></select><select id="pc-org"></select><select id="pc-nganh"></select>
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-g" id="pc-copy">Sao chép kỳ trước</button>
        <button class="btn btn-l" id="pc-addroot">+ Thêm gốc</button>
      </div>
    </div>
    <div style="padding:0;overflow-x:auto">
      <table class="pc-tbl">
        <thead><tr><th>Chức vụ</th><th>Nhân viên</th><th>Khách hàng (mã)</th><th style="width:90px"></th></tr></thead>
        <tbody id="pc-tb"></tbody>
      </table>
    </div>
    <div class="hint"><b>＋</b> thêm cấp dưới · click <b>tên</b>/<b>nhân viên</b>/<b>mã</b> để sửa · <b>⇄</b> đổi cha · <b>×</b> xoá nhánh · tự lưu</div>
  </div>`;
  $('#pc-ky',container).onchange=e=>{S.ky=e.target.value;loadTree();};
  $('#pc-org',container).onchange=e=>{S.org=e.target.value;loadTree();};
  $('#pc-nganh',container).onchange=e=>{S.nganh=e.target.value;loadTree();};
  $('#pc-addroot',container).onclick=addRoot;
  $('#pc-copy',container).onclick=copyPrev;
}

function fillSelect(sel,items,valKey,labelFn,cur){
  sel.innerHTML=items.map(it=>'<option value="'+esc(it[valKey])+'">'+esc(labelFn(it))+'</option>').join('');
  if(cur)sel.value=cur;
}

async function loadRefs(){
  const [ky,orgs,divs,emps]=await Promise.all([
    api.get('/api/master/ky_bao_cao'),api.get('/api/master/orgs'),
    api.get('/api/master/divisions'),api.get('/api/master/employees')]);
  S.emps=emps.map(e=>({ma:e.ma,ten:e.ten}));S.empMap={};S.emps.forEach(e=>S.empMap[e.ma]=e.ten);
  fillSelect($('#pc-ky'),ky,'ma_kbc',r=>r.ten_kbc||r.ma_kbc);
  fillSelect($('#pc-org'),orgs,'ma',r=>r.ma+' — '+r.ten);
  fillSelect($('#pc-nganh'),divs,'ma',r=>r.ma+' — '+r.ten);
  S.ky=$('#pc-ky').value;S.org=$('#pc-org').value;S.nganh=$('#pc-nganh').value;
}

async function loadTree(){
  closePop();
  if(!S.ky||!S.org||!S.nganh){$('#pc-tb').innerHTML='';return;}
  try{
    const d=await api.get('/api/phan-cong?ky='+encodeURIComponent(S.ky)+'&org='+encodeURIComponent(S.org)+'&nganh='+encodeURIComponent(S.nganh));
    S.rows=d.rows;S.prev_ky=d.prev_ky;render();
  }catch(e){onErr(e);}
}

function ordered(){
  const byp={};S.rows.forEach(r=>{(byp[r.parent_id||'']=byp[r.parent_id||'']||[]).push(r);});
  Object.values(byp).forEach(a=>a.sort((x,y)=>x.thu_tu-y.thu_tu||x.ten_chuc_vu.localeCompare(y.ten_chuc_vu)));
  const out=[];(function walk(pid,depth){(byp[pid||'']||[]).forEach(r=>{r._depth=depth;out.push(r);walk(r.node_id,depth+1);});})('',0);
  return out;
}

function render(){
  const tb=$('#pc-tb');
  const list=ordered();
  if(!list.length){tb.innerHTML='<tr><td colspan="4"><div class="pc-empty">Chưa có dữ liệu. Bấm <b>+ Thêm gốc</b>'+(S.prev_ky?' hoặc <b>Sao chép kỳ trước</b>':'')+'.</div></td></tr>';return;}
  tb.innerHTML='';
  list.forEach(r=>{
    const tr=document.createElement('tr');tr.dataset.id=r.node_id;
    // chức vụ
    const tdName=document.createElement('td');
    const wrap=document.createElement('div');wrap.className='pc-name';
    const indent=document.createElement('span');indent.className='pc-tw';
    indent.textContent=r._depth?('  '.repeat(r._depth-1)+'└ '):'';
    const nm=document.createElement('span');nm.className='pc-nm';nm.textContent=r.ten_chuc_vu;
    nm.onclick=()=>editText(nm,'ten',r.ten_chuc_vu,v=>save(r.node_id,'ten',v));
    const add=document.createElement('button');add.className='btn-x';add.title='Thêm cấp dưới';add.textContent='＋';
    add.onclick=()=>addChild(r.node_id);
    wrap.append(indent,nm,add);tdName.appendChild(wrap);tr.appendChild(tdName);
    // nhân viên
    const tdP=document.createElement('td');
    const per=document.createElement('span');per.className='pc-person'+(r.ma_nv?' has':'');
    per.innerHTML=r.ma_nv?('<span class="pc-ma">'+esc(r.ma_nv)+'</span> '+esc(r.nguoi_ten||'')):'<span class="ph">— gán người —</span>';
    per.onclick=()=>openPerson(per,r);tdP.appendChild(per);tr.appendChild(tdP);
    // mã NVKD
    const tdC=document.createElement('td');
    const codes=document.createElement('div');codes.className='pc-codes';
    codes.innerHTML=(r.ma_kh&&r.ma_kh.length)?r.ma_kh.map(c=>'<span class="pc-chip">'+esc(c)+'</span>').join(''):'<span class="ph">— khách hàng —</span>';
    codes.onclick=()=>editText(codes,'codes',(r.ma_kh||[]).join(', '),v=>saveCodes(r.node_id,v));
    tdC.appendChild(codes);tr.appendChild(tdC);
    // actions
    const tdA=document.createElement('td');const act=document.createElement('div');act.className='pc-act';
    const mv=document.createElement('button');mv.className='btn-x';mv.title='Đổi cha';mv.textContent='⇄';mv.onclick=()=>openMove(mv,r);
    const del=document.createElement('button');del.className='btn-x';del.title='Xoá nhánh';del.textContent='×';del.onclick=()=>delNode(r);
    act.append(mv,del);tdA.appendChild(act);tr.appendChild(tdA);
    tb.appendChild(tr);
  });
}

/* sửa inline (chức vụ / mã) */
function editText(cell,kind,cur,done){
  closePop();
  const inp=document.createElement('input');inp.className='pc-ie';inp.value=cur;
  inp.style.width=Math.max(120,cell.offsetWidth)+'px';
  const old=cell.style.display;cell.style.display='none';
  cell.parentNode.insertBefore(inp,cell);inp.focus();inp.select();
  let fin=false;
  const finish=(ok)=>{if(fin)return;fin=true;inp.remove();cell.style.display=old;if(ok)done(inp.value);};
  inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();finish(true);}else if(e.key==='Escape'){finish(false);}};
  inp.onblur=()=>finish(true);
}
async function save(node,field,value){try{await api.post('/api/phan-cong/sua',{ky:S.ky,org:S.org,nganh:S.nganh,node_id:node,field:field,value:value});await loadTree();}catch(e){onErr(e);}}
async function saveCodes(node,text){const list=text.split(/[,\s]+/).filter(Boolean);try{await api.post('/api/phan-cong/ma-kh',{ky:S.ky,org:S.org,nganh:S.nganh,node_id:node,codes:list});await loadTree();}catch(e){onErr(e);}}

async function addRoot(){try{const r=await api.post('/api/phan-cong/them',{ky:S.ky,org:S.org,nganh:S.nganh});await loadTree();focusName(r.node_id);}catch(e){onErr(e);}}
async function addChild(parent){try{const r=await api.post('/api/phan-cong/them',{ky:S.ky,org:S.org,nganh:S.nganh,parent:parent});await loadTree();focusName(r.node_id);}catch(e){onErr(e);}}
function focusName(id){const tr=$('#pc-tb tr[data-id="'+id+'"]');if(tr){const nm=$('.pc-nm',tr);if(nm)nm.click();}}
async function delNode(r){if(!confirm('Xoá "'+r.ten_chuc_vu+'" và toàn bộ cấp dưới?'))return;try{await api.post('/api/phan-cong/xoa',{ky:S.ky,org:S.org,nganh:S.nganh,node_id:r.node_id});await loadTree();}catch(e){onErr(e);}}
async function copyPrev(){if(!S.prev_ky){toast('Không có kỳ trước');return;}if(!confirm('Sao chép phân công từ kỳ '+S.prev_ky+' sang '+S.ky+'? (ghi đè dữ liệu kỳ này)'))return;try{await api.post('/api/phan-cong/sao-chep',{src:S.prev_ky,dest:S.ky,org:S.org,nganh:S.nganh});await loadTree();toast('Đã sao chép từ '+S.prev_ky);}catch(e){onErr(e);}}

/* popover gán người */
let pop=null;
function closePop(){if(pop){pop.remove();pop=null;document.removeEventListener('mousedown',outside,true);}}
function outside(e){if(pop&&!pop.contains(e.target))closePop();}
function openPop(anchor,html){closePop();pop=document.createElement('div');pop.className='pc-pop';pop.innerHTML=html;document.body.appendChild(pop);const r=anchor.getBoundingClientRect();pop.style.top=(r.bottom+4)+'px';pop.style.left=Math.min(r.left,window.innerWidth-pop.offsetWidth-8)+'px';setTimeout(()=>document.addEventListener('mousedown',outside,true),0);return pop;}

function openPerson(anchor,r){
  const p=openPop(anchor,'<input class="search" placeholder="Tìm mã / tên nhân viên...">'+
    '<div class="list"></div>');
  const inp=$('.search',p),list=$('.list',p);
  function draw(q){
    q=(q||'').toLowerCase();
    const items=S.emps.filter(e=>!q||e.ma.toLowerCase().includes(q)||e.ten.toLowerCase().includes(q)).slice(0,50);
    let h=r.ma_nv?'<div class="it clear" data-clear="1">✕ Bỏ gán</div>':'';
    h+=items.map(e=>'<div class="it" data-ma="'+esc(e.ma)+'"><span class="c">'+esc(e.ma)+'</span><span>'+esc(e.ten)+'</span></div>').join('')||'<div class="it" style="color:var(--t3)">Không có</div>';
    list.innerHTML=h;
    list.querySelectorAll('.it[data-ma]').forEach(el=>el.onclick=()=>{closePop();save(r.node_id,'ma_nv',el.dataset.ma);});
    const clr=$('.it[data-clear]',list);if(clr)clr.onclick=()=>{closePop();save(r.node_id,'ma_nv',null);};
  }
  inp.oninput=()=>draw(inp.value);draw('');inp.focus();
}

function openMove(anchor,r){
  const block=new Set();(function desc(id){block.add(id);S.rows.forEach(x=>{if(x.parent_id===id)desc(x.node_id);});})(r.node_id);
  const cands=ordered().filter(x=>!block.has(x.node_id));
  let h='<div style="font-size:11px;color:var(--t3);padding:2px 6px 6px">Chuyển "'+esc(r.ten_chuc_vu)+'" về dưới:</div>';
  h+='<div class="list"><div class="it" data-t="">⬆ Đưa lên gốc</div>'+
     cands.map(x=>'<div class="it" data-t="'+esc(x.node_id)+'">'+('　'.repeat(x._depth))+esc(x.ten_chuc_vu)+'</div>').join('')+'</div>'+
     '<label style="display:flex;gap:6px;align-items:center;font-size:12px;padding:6px;color:var(--t2)"><input type="checkbox" id="pc-merge"> Gộp (đưa cấp dưới lên, xoá ghế này)</label>';
  const p=openPop(anchor,h);
  p.querySelectorAll('.it').forEach(el=>el.onclick=async()=>{
    const merge=$('#pc-merge',p).checked;closePop();
    try{await api.post('/api/phan-cong/chuyen',{ky:S.ky,org:S.org,nganh:S.nganh,node_id:r.node_id,target:el.dataset.t||null,merge:merge});await loadTree();}catch(e){onErr(e);}
  });
}

window.PhanCong={
  async mount(container){
    injectCSS();
    if(root!==container){buildSkeleton(container);root=container;await loadRefs();}
    await loadTree();
  },
  reload:loadTree
};
})();
