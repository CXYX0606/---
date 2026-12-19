// scripts/selfTest/v12_goods_trade.js —— 闲置交易闭环自测（出价还价 / 面交双向确认 / 完成后互评）
// 覆盖：重复出价拦截、越权确认拦截、单方确认不完成、双方确认完成、重复确认幂等、互评一次、未完成不可评、信用流水。
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

let pass = 0;
let fail = 0;

function assert(cond, name, extra) {
  if (cond) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    console.log(`  ✗ ${name}${extra ? ` :: ${JSON.stringify(extra)}` : ''}`);
  }
}

async function auth(sid, phone) {
  const password = 'test123456';
  try {
    await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid, name: `闭环${sid}`, password, class: '测试班', phone }),
    });
  } catch {}
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid, password }),
  });
  const body = await res.json();
  if (!res.ok || !body.data) throw new Error(`登录失败 ${sid}: ${res.status} ${JSON.stringify(body)}`);
  return { token: body.data.accessToken, id: body.data.user.id };
}

async function call(path, token, method = 'GET', body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, data: json && json.data };
}

async function main() {
  const seller = await auth('20260008', '13800000008');
  const buyer = await auth('20260009', '13800000009');
  const outsider = await auth('20260010', '13800000010');

  const created = await call('/goods', seller.token, 'POST', {
    title: '闭环测试闲置', description: '九成新，用于交易闭环自测', price: 100,
    category: '教材', quality: '九成新', location: '校内面交',
  });
  assert(created.status === 201, '发布测试闲置', created);
  const goodsId = created.data && created.data.id;

  const offer = await call(`/goods/${goodsId}/offers`, buyer.token, 'POST', { amount: 80, message: '80 可以吗' });
  assert(offer.status === 201 && offer.data.status === '待回应', '买家出价成功', offer);
  const offerId = offer.data && offer.data.id;

  const dup = await call(`/goods/${goodsId}/offers`, buyer.token, 'POST', { amount: 70 });
  assert(dup.status === 409, '同一买家重复有效出价被拦截', dup);

  const selfAccept = await call(`/goods/offers/${offerId}/accept`, buyer.token, 'POST', {});
  assert(selfAccept.status === 409, '买家不能接受自己的出价', selfAccept);

  const counter = await call(`/goods/offers/${offerId}/counter`, seller.token, 'POST', { amount: 90, message: '90 成交' });
  assert(counter.status === 200 && counter.data.status === '待回应' && counter.data.fromRole === 'seller', '卖家反报价成功', counter);
  const counterId = counter.data && counter.data.id;

  const accepted = await call(`/goods/offers/${counterId}/accept`, buyer.token, 'POST', {});
  assert(accepted.status === 200 && accepted.data.trade && accepted.data.trade.status === '待面交', '买家接受还价并生成面交单', accepted);
  const tradeId = accepted.data && accepted.data.trade && accepted.data.trade.id;
  assert(accepted.data && accepted.data.trade && Number(accepted.data.trade.amount) === 90, '成交金额取接受的还价', accepted.data && accepted.data.trade);

  const before = await call(`/goods/${goodsId}/negotiation`, seller.token);
  assert(before.status === 200 && before.data.offers.length === 2, '双方可查询完整还价记录', before);
  assert(before.data.trade && before.data.trade.buyerConfirmed === false && before.data.trade.sellerConfirmed === false, '初始双方均未确认', before.data.trade);

  const outsiderConfirm = await call(`/goods/trades/${tradeId}/confirm`, outsider.token, 'POST', {});
  assert(outsiderConfirm.status === 403, '非交易双方不能确认（防越权）', outsiderConfirm);

  const buyerConfirm = await call(`/goods/trades/${tradeId}/confirm`, buyer.token, 'POST', {});
  assert(buyerConfirm.status === 200 && buyerConfirm.data.completed === false, '单方确认不会完成交易', buyerConfirm);

  const mid = await call(`/goods/${goodsId}/negotiation`, seller.token);
  assert(mid.data.trade.buyerConfirmed === true && mid.data.trade.sellerConfirmed === false, '可查询谁已确认/谁未确认', mid.data.trade);

  const earlyReview = await call(`/goods/trades/${tradeId}/review`, buyer.token, 'POST', { rating: '好评', content: '太早了' });
  assert(earlyReview.status === 409, '未完成交易不能评价', earlyReview);

  const sellerConfirm = await call(`/goods/trades/${tradeId}/confirm`, seller.token, 'POST', {});
  assert(sellerConfirm.status === 200 && sellerConfirm.data.completed === true, '双方确认后交易完成', sellerConfirm);

  const repeatConfirm = await call(`/goods/trades/${tradeId}/confirm`, seller.token, 'POST', {});
  assert(repeatConfirm.status === 200 && repeatConfirm.data.confirmChanged === false, '重复确认幂等，不重复结算', repeatConfirm);

  const review = await call(`/goods/trades/${tradeId}/review`, buyer.token, 'POST', { rating: '好评', content: '面交顺利' });
  assert(review.status === 201 && review.data.credit && review.data.credit.ruleCode === 'GOOD_REVIEW', '好评写入信用加分', review);

  const dupReview = await call(`/goods/trades/${tradeId}/review`, buyer.token, 'POST', { rating: '差评', content: '重复评价' });
  assert(dupReview.status === 409, '同一交易每人只能评价一次', dupReview);

  const outsiderReview = await call(`/goods/trades/${tradeId}/review`, outsider.token, 'POST', { rating: '差评' });
  assert(outsiderReview.status === 403, '非交易双方不能评价（防越权）', outsiderReview);

  const badReview = await call(`/goods/trades/${tradeId}/review`, seller.token, 'POST', { rating: '差评', content: '沟通一般' });
  assert(badReview.status === 201 && badReview.data.credit && badReview.data.credit.ruleCode === 'BAD_REVIEW', '差评写入信用扣分', badReview);

  const logs = await call(`/credit_logs?user_id=eq.${buyer.id}&order=ts.desc&limit=20`, buyer.token);
  const hasBad = Array.isArray(logs.data) && logs.data.some((l) => l.ruleCode === 'BAD_REVIEW');
  assert(hasBad, '差评产生 credit_logs 流水', logs);

  const buyerCredit = await call(`/profiles?id=eq.${buyer.id}&select=credit`, buyer.token);
  const sellerCredit = await call(`/profiles?id=eq.${seller.id}&select=credit`, seller.token);
  assert(Array.isArray(buyerCredit.data) && Array.isArray(sellerCredit.data), '信用分可从服务端读取', { buyerCredit, sellerCredit });

  console.log(`\nV-12 结果：通过 ${pass}，失败 ${fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.log('✗ V-12 异常:', err.message);
  process.exit(1);
});
