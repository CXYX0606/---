/* ai.js —— AI 助手：知识库答疑 + 规则引擎 + 委托筛选 + 快捷指令 */
window.AI = (function(){
  // 配置位：填入 Key 后接入华为云盘古大模型；未填时降级为本地规则引擎
  const CONFIG = { apiBase: '', apiKey: '' };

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
    return { text:'我是校园帮 AI 助手（演示版）。你可以问我选课、四六级、图书馆、考研等问题；或用自然语言描述需求（如"我周五下午想找人取快递，预算10块以内"）帮你筛选委托；也支持快捷指令 /找委托 /答疑 /写帖子文案 /生成委托描述 /写闲置文案。' };
  }

  function describeNeed(n){ const p=[]; if(n.category)p.push('分类:'+n.category); if(n.budget!=null)p.push('预算¥'+n.budget); if(n.location)p.push('地点:'+n.location); return p.join('，')||'综合'; }

  return { chat, knowledge, recommendCommissions, recommendForMe, parseNeed, genPostText, genCommissionDesc, genGoodsText, CONFIG };
})();