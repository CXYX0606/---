/* pages/schedule.js —— 我的课表：开学周 / 接单状态 / 文件导入 / 手动录入 / 课表图片 / 顺路推荐 */
window.SchedulePage = (function(){
  const me = ()=>S.Auth.current();
  const DAYS = ['周一','周二','周三','周四','周五','周六','周日'];
  const MODE_TEXT = { auto:'自动（跟随课表）', available:'我现在有空', dnd:'今天别打扰' };
  let _loading = false, _error = '';

  function schedule(){
    const u = me(); if(!u) return AuthPage.login();
    if(!Campus.state.loaded && !_loading && !_error) _load();
    return `${Components.navbar('我的课表',{back:'/mine'})}
      <div class="page">
        ${_error?`<div class="notice-bar">${U.esc(_error)} <a onclick="SchedulePage._retry()">重试</a></div>`:''}
        ${Campus.state.loaded?_body():Components.loadingState('正在加载课表…')}
      </div>`;
  }

  function _body(){
    const s = Campus.settings(), courses = Campus.state.courses||[], week = Campus.currentWeek(), dec = Campus.decision();
    const recs = Campus.recommendations();
    const mode = s.acceptMode||'auto';
    return `
      <div class="card card-pad">
        <div class="between"><b>当前进度</b><span class="tag">${week==null?'未设置开学日期':'第 '+week+' 周'}</span></div>
        <div class="muted mt8">接单状态：${U.esc(MODE_TEXT[mode]||mode)}</div>
        ${dec&&dec.message?`<div class="muted" style="margin-top:4px">系统判断：${U.esc(dec.message)}</div>`:''}
      </div>

      <div class="card card-pad">
        <b>接单状态（三选一）</b>
        <div class="sched-modes mt8">
          ${['auto','available','dnd'].map(m=>`<button class="sched-mode ${mode===m?'active':''}" onclick="SchedulePage._setMode('${m}')">${U.esc(MODE_TEXT[m])}</button>`).join('')}
        </div>
        <p class="muted" style="font-size:11px;margin:8px 0 0">自动：上课不推单，下课前 10 分钟推荐顺路委托；我现在有空：随时推荐可接委托；今天别打扰：停止推荐与提醒。</p>
      </div>

      <div class="card card-pad">
        <b>开学日期与常用区域</b>
        <div class="field mt8"><label>开学起始日期（用于自动计算第几周）</label><input id="sc_start" type="date" value="${s.semesterStart||''}"></div>
        <div class="field"><label>我的常用区域（委托列表同区域优先）</label>${Campus.areaSelectHtml('sc_home',s.homeArea,'未设置')}</div>
        <button class="btn btn-block" onclick="SchedulePage._saveBase()">保存设置</button>
      </div>

      <div class="card card-pad">
        <div class="between"><b>顺路推荐</b><span class="muted">服务端按课表实时计算</span></div>
        ${recs.length?recs.map(c=>{
          const target=dec&&dec.course?dec.course.locationArea:Campus.homeArea();
          return `<div class="reco-item" onclick="Router.go('/commission/${U.esc(c.id)}')">
          <div class="grow"><b class="ellipsis">${c.urgent?'<span class="tag tag-red">急单</span>':''}${U.esc(c.title)}</b>
            <div class="muted">${U.esc(c.reason||'')}${target?' · '+U.esc(Campus.distanceLabel(c.dropoffArea,target)):''}</div></div>
          <span class="comm-price" style="margin:0">${U.money(c.price)}</span>
        </div>`;}).join(''):`<div class="muted mt8">${U.esc(dec&&dec.message?dec.message:'当前没有符合课表推荐条件的委托')}</div>`}
      </div>

      <div class="card card-pad">
        <b>课表图片（留存展示）</b>
        ${s.timetableImageUrl?`<div class="mt8"><img src="${U.safeImg(s.timetableImageUrl)}" alt="课表图片" style="width:100%;border-radius:12px"></div>
          <button class="btn btn-sm btn-line mt8" onclick="SchedulePage._removeImage()">删除图片</button>`:`<p class="muted mt8">上传课表截图仅用于留存展示，暂不做自动识别。</p>`}
        <button class="btn btn-line btn-sm mt8" onclick="SchedulePage._uploadImage()">${s.timetableImageUrl?'更换图片':'上传课表图片'}</button>
      </div>

      <div class="card card-pad">
        <b>文件导入（CSV / ICS）</b>
        <p class="muted mt8" style="font-size:11px">CSV 表头：课程名称,星期,开始时间,结束时间,上课地点,起始周,结束周；ICS 读取 SUMMARY / DTSTART / DTEND / LOCATION。导入会替换同格式上一次导入的课程，手动录入不受影响。</p>
        <input type="file" accept=".csv,.ics,text/csv,text/calendar" onchange="SchedulePage._importFile(this)" style="margin-top:8px">
        <div id="sc_import_msg" class="muted" style="font-size:11px;margin-top:6px"></div>
      </div>

      <div class="card card-pad">
        <b>手动录入课程</b>
        <div class="field mt8"><label>课程名称</label><input id="sc_name" placeholder="如 高等数学"></div>
        <div class="field"><label>星期</label><select id="sc_weekday">${DAYS.map((d,i)=>`<option value="${i+1}">${d}</option>`).join('')}</select></div>
        <div class="row gap8">
          <div class="field grow"><label>开始时间</label><input id="sc_start_time" type="time" value="08:00"></div>
          <div class="field grow"><label>结束时间</label><input id="sc_end_time" type="time" value="09:35"></div>
        </div>
        <div class="field"><label>上课地点（教学楼区域）</label>${Campus.areaSelectHtml('sc_area','','请选择区域')}</div>
        <div class="field"><label>教室 / 备注</label><input id="sc_detail" placeholder="如 A3-201"></div>
        <div class="row gap8">
          <div class="field grow"><label>起始周</label><input id="sc_sw" type="number" min="1" max="30" value="1"></div>
          <div class="field grow"><label>结束周</label><input id="sc_ew" type="number" min="1" max="30" value="16"></div>
        </div>
        <button class="btn btn-block" onclick="SchedulePage._addCourse()">添加课程</button>
      </div>

      <div class="card card-pad">
        <b>我的课程（${courses.length}）</b>
        ${courses.length?DAYS.map((d,i)=>{
          const list=courses.filter(c=>Number(c.weekday)===i+1);
          if(!list.length) return '';
          return `<div class="sched-day"><div class="sched-day-title">${d}</div>${list.map(c=>`
            <div class="row between sched-course">
              <div class="grow"><b>${U.esc(c.name)}</b>
                <div class="muted">${U.esc(String(c.startTime||'').slice(0,5))}-${U.esc(String(c.endTime||'').slice(0,5))} · ${U.esc(Campus.shortArea(c.locationArea))}${c.locationDetail?' '+U.esc(c.locationDetail):''} · 第 ${c.startWeek}-${c.endWeek} 周</div></div>
              <button class="btn btn-sm btn-line" onclick="SchedulePage._delCourse('${U.esc(c.id)}')">删除</button>
            </div>`).join('')}</div>`;
        }).join(''):'<div class="muted mt8">还没有课程，可手动录入或导入 CSV/ICS。</div>'}
      </div>`;
  }

  async function _load(force){
    if(_loading) return;
    _loading=true;
    if(!window.API || !API.isOnline()){
      _loading=false; _error='当前为离线/降级模式，课表需要联网后使用'; Router.render(); return;
    }
    _error='';
    try{ await Campus.ensureSchedule(!!force); }
    catch(e){ _error=(e&&e.message)||'课表加载失败'; }
    _loading=false; Router.render();
  }
  function _retry(){ _load(true); }

  async function _saveBase(){
    const start=document.getElementById('sc_start').value;
    const home=document.getElementById('sc_home').value;
    try{
      await Campus.saveSettings({semesterStart:start||null, homeArea:home||''});
      U.toastSuccess('设置已保存');
    }catch(e){ U.toastError((e&&e.message)||'保存失败，请检查网络'); }
    Router.render();
  }

  async function _setMode(mode){
    try{ await Campus.saveSettings({acceptMode:mode}); U.toastSuccess('接单状态已更新：'+MODE_TEXT[mode]); }
    catch(e){ U.toastError((e&&e.message)||'保存失败，请检查网络'); }
    Router.render();
  }

  async function _addCourse(){
    const payload={
      name:(document.getElementById('sc_name').value||'').trim(),
      weekday:Number(document.getElementById('sc_weekday').value),
      startTime:document.getElementById('sc_start_time').value,
      endTime:document.getElementById('sc_end_time').value,
      locationArea:document.getElementById('sc_area').value,
      locationDetail:(document.getElementById('sc_detail').value||'').trim(),
      startWeek:Number(document.getElementById('sc_sw').value),
      endWeek:Number(document.getElementById('sc_ew').value)
    };
    if(!payload.name){ U.toastError('请填写课程名称'); return; }
    if(!payload.locationArea){ U.toastError('请选择上课教学楼区域'); return; }
    if(!payload.startTime||!payload.endTime){ U.toastError('请选择上课时间'); return; }
    try{
      await API.campusAddCourse(payload);
      U.toastSuccess('课程已添加');
      await _load(true);
    }catch(e){ U.toastError((e&&e.message)||'添加失败'); }
  }

  function _delCourse(id){
    U.confirm('确认删除这门课程？', async function(){
      try{ await API.campusDeleteCourse(id); U.toastSuccess('已删除'); await _load(true); }
      catch(e){ U.toastError((e&&e.message)||'删除失败'); }
    });
  }

  function _importFile(input){
    const file=input.files&&input.files[0];
    if(!file) return;
    const ext=(file.name.split('.').pop()||'').toLowerCase();
    if(ext!=='csv'&&ext!=='ics'){ U.toastError('仅支持 CSV / ICS 文件'); input.value=''; return; }
    const msg=document.getElementById('sc_import_msg');
    if(msg) msg.textContent='正在导入…';
    const reader=new FileReader();
    reader.onload=async function(){
      try{
        const data=await API.campusImportSchedule(ext, String(reader.result||''));
        U.toastSuccess('已导入 '+data.imported+' 门课程'+(data.skipped?('，跳过 '+data.skipped+' 行'):''));
        if(msg) msg.textContent='导入完成：'+data.imported+' 门'+(data.skipped?('，跳过 '+data.skipped+' 行'):'');
        Campus.applyBundle(data);
        Router.render();
      }catch(e){
        if(msg) msg.textContent='';
        U.toastError((e&&e.message)||'导入失败，请检查文件格式');
      }
    };
    reader.onerror=function(){ U.toastError('文件读取失败'); };
    reader.readAsText(file,'utf-8');
    input.value='';
  }

  function _uploadImage(){
    U.pickImage(function(data){
      U.loading('保存课表图片…');
      Campus.saveSettings({timetableImageUrl:data}).then(function(){
        U.removeLoading(); U.toastSuccess('课表图片已保存'); Router.render();
      }).catch(function(e){
        U.removeLoading(); U.toastError((e&&e.message)||'保存失败，请检查网络');
      });
    });
  }
  function _removeImage(){
    U.confirm('确认删除课表图片？', function(){
      Campus.saveSettings({timetableImageUrl:''}).then(function(){
        U.toastSuccess('已删除'); Router.render();
      }).catch(function(e){ U.toastError((e&&e.message)||'删除失败'); });
    });
  }

  return { schedule, _load, _retry, _saveBase, _setMode, _addCourse, _delCourse, _importFile, _uploadImage, _removeImage };
})();
