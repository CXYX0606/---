/* campus.js —— 校园区域配置 + 课表/推荐状态（前后端同一套区域编码）
 * 区域数据以后端 GET /api/campus/areas 为准；离线时使用本文件内置的完整兜底配置。
 * 课表、接单状态、常用区域、推荐结果全部来自服务端，保证多设备一致。
 */
window.Campus = (function(){
  var DEFAULT_GROUPS = [
    { id:'dorm', name:'宿舍区', areas:(function(){ var a=[]; for(var i=1;i<=14;i++){ a.push({code:'C'+i,name:'C'+i+'栋'}); } return a; })() },
    { id:'teach', name:'教学楼区', areas:(function(){ var a=[]; for(var i=1;i<=9;i++){ a.push({code:'A'+i,name:'A'+i+'教学楼'}); } return a; })() },
    { id:'canteen', name:'食堂区', areas:[{code:'CT-E',name:'东区食堂'},{code:'CT-W',name:'西区食堂'}] },
    { id:'sports', name:'运动场区', areas:[{code:'SP-E',name:'东区运动场'},{code:'SP-W',name:'西区运动场'}] },
    { id:'gate', name:'校门口', areas:[{code:'GATE-MAIN',name:'正门'},{code:'GATE-SOUTH',name:'南门'},{code:'GATE-NORTH',name:'北门'},{code:'GATE-EAST',name:'东门'}] }
  ];
  var DEFAULT_ADJACENT = [['dorm','canteen'],['dorm','sports'],['dorm','gate'],['teach','canteen'],['teach','gate'],['canteen','sports']];
  var DEFAULT_PERIOD_TIMES = [
    {period:1,start:'08:30',end:'09:10'},{period:2,start:'09:15',end:'09:55'},
    {period:3,start:'10:15',end:'10:55'},{period:4,start:'11:00',end:'11:40'},
    {period:5,start:'14:00',end:'14:40'},{period:6,start:'14:45',end:'15:25'},
    {period:7,start:'15:40',end:'16:20'},{period:8,start:'16:25',end:'17:05'},
    {period:9,start:'17:15',end:'17:55'},{period:10,start:'17:55',end:'18:35'},
    {period:11,start:'19:10',end:'19:50'},{period:12,start:'20:00',end:'20:40'}
  ];

  var cfg = { groups:DEFAULT_GROUPS, adjacentGroupPairs:DEFAULT_ADJACENT, periodTimes:DEFAULT_PERIOD_TIMES, version:'1.0' };
  var areaGroup = {}, areaNameMap = {}, groupNameMap = {}, adjacentSet = {};

  function rebuild(){
    areaGroup = {}; areaNameMap = {}; groupNameMap = {}; adjacentSet = {};
    (cfg.groups||[]).forEach(function(g){
      groupNameMap[g.id] = g.name;
      (g.areas||[]).forEach(function(a){ areaGroup[a.code]=g.id; areaNameMap[a.code]=a.name; });
    });
    (cfg.adjacentPairGroups || cfg.adjacentGroupPairs || []).forEach(function(pair){
      adjacentSet[pair[0]+'|'+pair[1]] = 1; adjacentSet[pair[1]+'|'+pair[0]] = 1;
    });
  }
  rebuild();

  var state = {
    settings:null, courses:[], currentWeek:null, nowClass:null, decision:null, recommendations:[],
    loaded:false, loading:null, areasLoaded:false
  };

  function online(){ return !!(window.API && API.isOnline && API.isOnline()); }
  function groups(){ return cfg.groups || DEFAULT_GROUPS; }
  function groupName(id){ return groupNameMap[id] || id; }
  function groupOf(code){ return areaGroup[code] || ''; }
  function areaName(code){ return areaNameMap[code] || ''; }
  function shortArea(code){ return areaName(code) || code || '未设置'; }
  function areasOf(groupId){
    var g = (cfg.groups||[]).filter(function(x){ return x.id===groupId; })[0];
    return g ? (g.areas||[]) : [];
  }
  function distance(a,b){
    if(!a || !b) return 2;
    if(a===b) return 0;
    var ga = areaGroup[a], gb = areaGroup[b];
    if(!ga || !gb) return 2;
    if(ga===gb) return 1;
    return adjacentSet[ga+'|'+gb] ? 1 : 2;
  }
  function distanceLabel(a,b){
    var d = distance(a,b);
    return d===0 ? '同区域' : d===1 ? '相邻区域' : '跨区域';
  }

  /* 下拉选项 HTML：一级大区 / 二级具体区域 */
  function groupOptionsHtml(selected){
    return groups().map(function(g){
      return '<option value="'+g.id+'"'+(g.id===selected?' selected':'')+'>'+U.esc(g.name)+'</option>';
    }).join('');
  }
  function areaOptionsHtml(groupId, selected, placeholder){
    var list = areasOf(groupId);
    var html = placeholder ? '<option value="">'+U.esc(placeholder)+'</option>' : '';
    html += list.map(function(a){
      return '<option value="'+a.code+'"'+(a.code===selected?' selected':'')+'>'+U.esc(a.name)+'</option>';
    }).join('');
    return html;
  }
  /* 一维下拉（带 optgroup），用于课程教学楼选择 */
  function areaSelectHtml(id, selected, placeholder){
    var html = '<select id="'+id+'">'+(placeholder?'<option value="">'+U.esc(placeholder)+'</option>':'');
    groups().forEach(function(g){
      html += '<optgroup label="'+U.esc(g.name)+'">';
      (g.areas||[]).forEach(function(a){
        html += '<option value="'+a.code+'"'+(a.code===selected?' selected':'')+'>'+U.esc(a.name)+'</option>';
      });
      html += '</optgroup>';
    });
    html += '</select>';
    return html;
  }

  function applyAreas(remote){
    if(!remote || !Array.isArray(remote.groups) || !remote.groups.length) return;
    var valid = remote.groups.every(function(g){
      return g && g.id && g.name && Array.isArray(g.areas) && g.areas.length>0
        && g.areas.every(function(a){ return a && a.code && a.name; });
    });
    if(!valid) return;
    cfg = {
      groups: remote.groups,
      adjacentGroupPairs: Array.isArray(remote.adjacentGroupPairs) ? remote.adjacentGroupPairs : DEFAULT_ADJACENT,
      periodTimes: Array.isArray(remote.periodTimes) && remote.periodTimes.length ? remote.periodTimes : DEFAULT_PERIOD_TIMES,
      version: remote.version || '1.0'
    };
    rebuild();
    state.areasLoaded = true;
  }

  function refreshAreas(){
    if(!online() || !API.campusAreas) return Promise.resolve(cfg);
    return API.campusAreas().then(function(remote){ applyAreas(remote); return cfg; })
      .catch(function(){ return cfg; });
  }

  function applyBundle(data){
    if(!data) return state;
    if(data.settings) state.settings = data.settings;
    if(Array.isArray(data.courses)) state.courses = data.courses;
    if(data.currentWeek !== undefined) state.currentWeek = data.currentWeek;
    if(data.nowClass !== undefined) state.nowClass = data.nowClass;
    if(data.decision !== undefined) state.decision = data.decision;
    if(Array.isArray(data.recommendations)) state.recommendations = data.recommendations;
    state.loaded = true;
    return state;
  }

  /* 拉取课表 bundle；force=true 时强制刷新（多设备同步） */
  function ensureSchedule(force){
    if(!online() || !API.campusSchedule) return Promise.resolve(state);
    if(state.loaded && !force) return Promise.resolve(state);
    if(state.loading) return state.loading;
    state.loading = API.campusSchedule().then(function(data){
      applyBundle(data);
      state.loading = null;
      return state;
    }).catch(function(err){
      state.loading = null;
      throw err;
    });
    return state.loading;
  }

  function saveSettings(patch){
    if(!online() || !API.campusSaveSchedule) return Promise.reject(new Error('需要联网才能保存课表设置'));
    return API.campusSaveSchedule(patch).then(function(data){ applyBundle(data); return data; });
  }

  function refreshRecommendations(){
    if(!online() || !API.campusRecommendations) return Promise.resolve(state);
    return API.campusRecommendations().then(function(data){
      if(data && data.nowClass !== undefined) state.nowClass = data.nowClass;
      if(data && data.decision !== undefined) state.decision = data.decision;
      if(data && Array.isArray(data.recommendations)) state.recommendations = data.recommendations;
      return state;
    });
  }

  function homeArea(){
    return (state.settings && state.settings.homeArea) || '';
  }
  function acceptMode(){
    return (state.settings && state.settings.acceptMode) || 'auto';
  }
  function currentWeek(){
    return state.currentWeek == null ? null : Number(state.currentWeek);
  }
  function nowClass(){ return state.nowClass || null; }
  function periodTimes(){
    return (cfg.periodTimes && cfg.periodTimes.length) ? cfg.periodTimes : DEFAULT_PERIOD_TIMES;
  }
  function periodTimesText(){
    return periodTimes().map(function(p){ return p.period+' '+p.start+'-'+p.end; }).join(' · ');
  }
  function settings(){ return state.settings || { semesterStart:null, acceptMode:'auto', homeArea:'', timetableImageUrl:'' }; }

  function pad2(n){ return String(n).padStart(2,'0'); }
  function fmtCountdown(deadline){
    if(!deadline) return '无截止时间';
    var diff = Number(deadline) - Date.now();
    if(diff <= 0) return '已截止';
    var total = Math.floor(diff/1000);
    var days = Math.floor(total/86400);
    if(days > 0) return days+'天'+Math.floor((total%86400)/3600)+'小时';
    var h = Math.floor(total/3600), m = Math.floor((total%3600)/60), s = total%60;
    if(h > 0) return h+':'+pad2(m)+':'+pad2(s);
    return pad2(m)+':'+pad2(s);
  }

  /* 全局倒计时：所有带 class="js-cd" data-dl 的元素每秒刷新 */
  var _timer = null;
  function tickCountdowns(){
    var nodes = document.querySelectorAll('.js-cd[data-dl]');
    for(var i=0;i<nodes.length;i++){
      var dl = Number(nodes[i].getAttribute('data-dl')) || 0;
      var text = fmtCountdown(dl);
      if(nodes[i].textContent !== text) nodes[i].textContent = text;
      if(text === '已截止') nodes[i].classList.add('cd-over');
    }
  }
  function ensureCountdown(){
    tickCountdowns();
    if(_timer) return;
    _timer = setInterval(function(){
      tickCountdowns();
      /* 委托列表推荐区每 60 秒刷新一次，保持与其它设备一致 */
      if(_timerTick++ % 60 === 0 && window.CommPage && CommPage._refreshReco) CommPage._refreshReco();
    }, 1000);
  }
  var _timerTick = 0;

  return {
    groups:groups, groupName:groupName, groupOf:groupOf, areasOf:areasOf,
    areaName:areaName, shortArea:shortArea, distance:distance, distanceLabel:distanceLabel,
    groupOptionsHtml:groupOptionsHtml, areaOptionsHtml:areaOptionsHtml, areaSelectHtml:areaSelectHtml,
    refreshAreas:refreshAreas, applyAreas:applyAreas,
    ensureSchedule:ensureSchedule, saveSettings:saveSettings, refreshRecommendations:refreshRecommendations,
    applyBundle:applyBundle, state:state, settings:settings, homeArea:homeArea, acceptMode:acceptMode,
    currentWeek:currentWeek, nowClass:nowClass, periodTimes:periodTimes, periodTimesText:periodTimesText,
    recommendations:function(){ return state.recommendations||[]; },
    decision:function(){ return state.decision||null; },
    fmtCountdown:fmtCountdown, ensureCountdown:ensureCountdown, tickCountdowns:tickCountdowns
  };
})();
