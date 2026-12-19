/* ai.js —— AI 助手：后端 DeepSeek 大模型代理 + 知识库答疑 + 规则引擎 + 委托筛选 + 快捷指令
 * 安全约定：DeepSeek 的 base/密钥只存在于 txc-backend 的服务端环境变量
 * （DEEPSEEK_API_BASE / DEEPSEEK_API_KEY / DEEPSEEK_MODEL / DEEPSEEK_TIMEOUT_MS），前端不保存任何密钥；
 * 浏览器统一调用自家后端 POST /api/ai/chat（见 js/api.js 的 aiChat）。
 * 后端未配置时返回 AI_NOT_CONFIGURED，这里给出「AI 助手暂未配置」提示并降级本地知识库，不白屏。
 */
window.AI = (function(){
  const CONFIG = {
    historyLimit: 10,
    maxQuestionLength: 2000
  };
  // null=尚未查询后端；true/false=后端是否已配置 DeepSeek
  let _configured = null;
  function isConfigured(){ return _configured === true; }
  async function checkStatus(){
    if(!window.API || !API.aiStatus) return false;
    try{
      const r = await API.aiStatus();
      _configured = !!(r && r.configured);
    }catch(e){
      _configured = false;
    }
    return _configured;
  }

  /* 调用自家后端，由后端代理 DeepSeek 大模型；history 只带最近若干轮对话 */
  async function remoteChat(text, history){
    if(!window.API || !API.aiChat) throw { code:'NOT_IMPLEMENTED', message:'后端接口未接入' };
    const msgs = (history||[])
      .filter(m=>!m._typing && m.text && (m.role==='user'||m.role==='bot'))
      .map(m=>({role: m.role==='bot'?'assistant':'user', content:String(m.text)}));
    // 传入的 history 已包含本次提问，避免重复
    const last = msgs[msgs.length-1];
    if(last && last.role==='user' && last.content===text) msgs.pop();
    return API.aiChat({ question:text, history:msgs.slice(-CONFIG.historyLimit) });
  }

  function knowledge(q){
    const kb = Store.all('aiKnowledge');
    let best=null, bestScore=0;
    for(const k of kb){
      let score=0;
      for(const kw of k.q){ if(q.includes(kw)) score+=3; else if(kw.includes(q)||q.includes(kw.slice(0,2))) score+=1; }
      if(score>bestScore){ bestScore=score; best=k; }
    }
    return bestScore>0?best:null;
  }

  /* 自然语言解析委托需求 */
  function parseNeed(text){
    const need={};
    const cats = S.Comm.CATS;
    // 分类
    if(/快递|取件|菜鸟/.test(text)) need.category='代取快递';
    else if(/买|代购|带饭|带饭|午饭|早饭|晚饭|奶茶/.test(text)) need.category='代买代购';
    else if(/辅导|讲|教|陪练|作业/.test(text)) need.category='学习辅导';
    else if(/资料|笔记|真题|分享/.test(text)) need.category='资料分享';
    else if(/跑腿|送|取|拿|带/.test(text)) need.category='跑腿办事';
    // 预算
    const m = text.match(/(\d+)\s*[块元]/);
    if(m) need.budget=Number(m[1]);
    // 时间
    if(/今天|今天下午|今晚/.test(text)) need.day=0;
    else if(/明天/.test(text)) need.day=1;
    else if(/后天/.test(text)) need.day=2;
    if(/上午|早上/.test(text)) need.slot='上午';
    else if(/下午/.test(text)) need.slot='下午';
    else if(/晚上|晚|夜/.test(text)) need.slot='晚上';
    // 地点
    const lm = text.match(/(菜鸟驿站[AB]区|食堂|图书馆|教学楼[AB]|操场|校门口|宿舍|线上)/);
    if(lm) need.location=lm[1];
    return need;
  }

  /* 智能筛选委托：打分匹配 Top3~5 */
  function recommendCommissions(text){
    const need = parseNeed(text);
    let list = S.Comm.list({status:'待接单'});
    const scored = list.map(c=>{
      let score=0; const reasons=[];
      if(need.category && c.category===need.category){ score+=40; reasons.push('分类匹配「'+c.category+'」'); }
      else if(need.category){ score+=5; }
      if(need.budget!=null){ if(c.price<=need.budget){ score+=25; reasons.push('价格 ¥'+c.price+' ≤ 预算 ¥'+need.budget); } else { score-=10; } }
      if(need.location && c.location && c.location.includes(need.location)){ score+=20; reasons.push('地点匹配「'+need.location+'」'); }
      // 关键词匹配
      const kws = text.replace(/[，。、的我想找人帮忙在以内块元今天明天后天上午下午晚上夜]/g,' ').split(/\s+/).filter(k=>k.length>=2);
      kws.forEach(k=>{ if(c.title.includes(k)||c.desc.includes(k)){ score+=8; } });
      // 时间接近度
      if(need.day!=null){ const daysLeft=Math.ceil((c.deadline-Date.now())/86400000); if(daysLeft>=need.day) score+=5; }
      score += Math.max(0, 10 - (Date.now()-c.createdAt)/86400000); // 越新分越高
      return { comm:c, score, reasons };
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,5);
    return { need, results:scored };
  }

  /* 反向推荐：用户能提供什么服务 → 推荐适合接的单 */
  function recommendForMe(text, userId){
    const need = parseNeed(text);
    let list = S.Comm.list({status:'待接单'}).filter(c=>c.publisherId!==userId);
    const scored = list.map(c=>{ let score=0;
      if(need.category && c.category===need.category) score+=30;
      if(need.budget!=null && c.price>=need.budget) score+=15;
      const kws=text.split(/\s+/).filter(k=>k.length>=2); kws.forEach(k=>{ if(c.title.includes(k)||c.desc.includes(k)) score+=6; });
      return {comm:c,score}; }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,5);
    return scored;
  }

  /* 生成帖子文案 */
  function genPostText(topic){ return `【${topic}】\n大家好，想和大家聊聊${topic}这件事。\n个人经验/看法：\n1. 先明确目标，分阶段推进；\n2. 多参考前辈经验，少走弯路；\n3. 坚持复盘，及时调整。\n欢迎大家在评论区补充交流，一起进步～\n#${topic} #校园帮`; }
  /* 生成委托描述 */
  function genCommissionDesc(text){ const need=parseNeed(text);
    let s='帮'+(need.category||'忙');
    if(need.location) s+='，地点：'+need.location;
    if(need.day!=null) s+='，时间：'+(['今天','明天','后天'][need.day])+(need.slot||'');
    if(need.budget!=null) s+='，预算'+need.budget+'元以内';
    s+='。具体可详谈，谢谢～';
    return s; }
  /* 生成闲置文案 */
  function genGoodsText(name){ return `出【${name}】，校内面交，有意私聊。物品自用，成色良好，价格可小刀。`; }

  /* 主对话入口：返回 {text, cards:[{type,id}], action?} */
  function chat(text, userId){
    const t = text.trim();
    // 快捷指令
    if(t.startsWith('/')){
      const cmd = t.split(/\s+/)[0]; const arg = t.slice(cmd.length).trim();
      if(cmd==='/找委托'){ const r=recommendCommissions(arg||'帮我取快递'); return { text:'为你筛选到以下委托：', cards:r.results.map(x=>({type:'commission',id:x.comm.id,reason:x.reasons.join('；')})) }; }
      if(cmd==='/答疑'){ const k=knowledge(arg||''); return { text: k?k.a:'未找到相关问答，试试「选课」「四六级」「图书馆」等关键词。' }; }
      if(cmd==='/写帖子文案'){ return { text: genPostText(arg||'学习经验'), action:{type:'toPost',content:genPostText(arg||'学习经验')} }; }
      if(cmd==='/生成委托描述'){ return { text: genCommissionDesc(arg||'找人取快递'), action:{type:'toCommission',desc:genCommissionDesc(arg||'找人取快递')} }; }
      if(cmd==='/写闲置文案'){ return { text: genGoodsText(arg||'物品'), action:{type:'toGoods',desc:genGoodsText(arg||'物品')} }; }
      return { text:'未知指令。支持：/找委托 /答疑 /写帖子文案 /生成委托描述 /写闲置文案' };
    }
    // 委托筛选意图
    if(/找|推荐|筛选|想找|需要|帮忙|预算|取快递|代买|辅导|跑腿/.test(t) && /委托|单|帮|找|预算|取|买|辅导|跑腿/.test(t)){
      const r = recommendCommissions(t);
      if(r.results.length){ return { text:'根据你的需求（'+describeNeed(r.need)+'）推荐以下委托：', cards:r.results.map(x=>({type:'commission',id:x.comm.id,reason:x.reasons.join('；')})) }; }
    }
    // 反向推荐
    if(/我能|我会|可以提供|想接/.test(t)){ const r=recommendForMe(t,userId);
      if(r.length) return { text:'根据你能提供的服务，推荐以下适合你接的单：', cards:r.map(x=>({type:'commission',id:x.comm.id})) };
      return { text:'暂未找到匹配的委托，可以去「委托」页发布一个试试。' }; }
    // 知识库答疑
    const k = knowledge(t);
    if(k) return { text:k.a };
    // 兜底
    return { text:'我是校园帮助手。你可以问我选课、四六级、图书馆、考研、报修等问题；或用一句话描述需求（如"我周五下午想找人取快递，预算10块以内"），我帮你筛出匹配的委托；也支持 /找委托 /答疑 /写帖子文案 /生成委托描述 /写闲置文案 等指令。' };
  }

  function describeNeed(n){ const p=[]; if(n.category)p.push('分类:'+n.category); if(n.budget!=null)p.push('预算¥'+n.budget); if(n.location)p.push('地点:'+n.location); return p.join('，')||'综合'; }

  /* 把后端/网络错误翻译成能指明原因的提示，避免“AI 调用失败”这类无信息兜底 */
  function aiErrorText(e){
    const code = e && e.code;
    const msg = (e && e.message) || '';
    const status = e && e.status;
    if(code === 'AI_NOT_CONFIGURED') return 'AI 助手暂未配置（服务端还没有配置 DeepSeek 密钥）';
    if(code === 'AI_BALANCE_INSUFFICIENT' || status === 402) return 'DeepSeek 账户余额不足，请到开放平台充值';
    if(code === 'AI_PARSE_FAILED') return msg || 'AI 没能整理成草稿，请把地点、时间、金额说得更具体一些';
    if(code === 'RATE_LIMITED' || status === 429) return msg || 'AI 调用有点频繁，请稍后再试';
    if(code === 'UNAUTHORIZED') return '登录状态已失效，请重新登录后再使用 AI 助手';
    if(status === 504 || /超时/.test(msg)) return 'AI 助手响应超时，请稍后重试或把问题描述得更简短';
    if(code === 'NETWORK_ERROR') return 'AI 助手连接失败：'+(msg||'网络异常')+'，请检查网络后重试';
    if(msg) return 'AI 调用失败：'+msg;
    return 'AI 调用失败（未知原因），请稍后再试';
  }

  /* 异步主对话入口：快捷指令/委托筛选走本地，普通问答走后端 DeepSeek 代理，失败降级本地知识库 */
  async function chatAsync(text, userId, history){
    const t = text.trim();
    // 快捷指令、反向推荐仍走本地（保留 cards/action 功能）
    if(t.startsWith('/')) return chat(text, userId);
    if(/我能|我会|可以提供|想接/.test(t)) return chat(text, userId);
    // 委托筛选意图：本地有推荐卡片就走本地，否则也问后端模型
    if(/找|推荐|筛选|想找|需要|帮忙|预算|取快递|代买|辅导|跑腿/.test(t) && /委托|单|帮|找|预算|取|买|辅导|跑腿/.test(t)){
      const local = chat(text, userId);
      if(local.cards && local.cards.length) return local;
    }
    // 普通对话 → 自家后端（由后端代理 DeepSeek 大模型）
    const local = chat(text, userId);
    try{
      const r = await remoteChat(t, history);
      const answer = r && (r.answer || r.text);
      if(answer) return { text: answer };
      return { text:'AI 助手暂时没有返回内容，先用本地知识库回答：\n\n'+local.text, cards:local.cards, action:local.action };
    }catch(e){
      const reason = aiErrorText(e);
      if(e && e.code === 'UNAUTHORIZED') return { text:reason };
      return { text:reason+'，先用校园知识库回答：\n\n'+local.text, cards:local.cards, action:local.action };
    }
  }

  return { chat, chatAsync, isConfigured, checkStatus, knowledge, recommendCommissions, recommendForMe, parseNeed, genPostText, genCommissionDesc, genGoodsText, aiErrorText, CONFIG };
})();