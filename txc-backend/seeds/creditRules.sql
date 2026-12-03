-- seeds/creditRules.sql —— 17 信用规则种子（幂等 upsert）

insert into credit_rules (code, name, deduct, delta, enabled, scene, description) values
  ('TRADE_CANCEL',      '交易过程中无故取消交易',       5,  -5,  true, '委托', '交易过程中无故取消交易'),
  ('REPORT_VERIFIED',   '论坛打广告/辱骂他人，经举报并核实', 10, -10, true, '论坛', '经举报并核实'),
  ('ORDER_TIMEOUT',     '接单后超时未完成',             8,  -8,  true, '委托', '进入进行中后超过约定时长未交付'),
  ('NO_REVIEW',         '交易完成长期未评价',           2,  -2,  true, '委托', '订单完成后 7 日内未评价对方'),
  ('FAKE_GOODS',        '发布虚假/欺诈闲置商品',        12, -12, true, '闲置', '商品被举报核实为虚假或欺诈'),
  ('REFUND_FRAUD',      '恶意申请退款',                 6,  -6,  true, '闲置', '多次无正当理由申请退款'),
  ('REAL_NAME_FAKE',    '实名认证信息造假',             15, -15, true, '实名', '实名审核发现证件造假，驳回并扣分'),
  ('GOOD_REVIEW',       '交易获得好评（≥4星）',         0,  +1,  true, '委托', '每次好评自动 +1，上限 100'),
  ('ORDER_DONE',        '按时完成委托订单',             0,  +2,  true, '委托', '订单正常进入已完成状态'),
  ('CONTINUOUS_GOOD',   '连续 3 次好评守信奖励',        0,  +3,  true, '委托', '累计连续 3 次好评触发一次额外奖励'),
  ('POST_FEATURED',     '优质帖子被加精',               0,  +3,  true, '论坛', '帖子被管理员加精，鼓励优质内容'),
  ('POST_DELETED',      '帖子被管理员删除',             3,  -3,  true, '论坛', '帖子因违规/低质被管理员删除'),
  ('AD_SPAM',           '频繁发布广告',                 8,  -8,  true, '论坛', '多次发布广告帖，经核实扣分'),
  ('GOODS_SHIPPED',     '闲置按时发货',                 0,  +1,  true, '闲置', '闲置商品按时发货并完成交易'),
  ('PRICE_FRAUD',       '闲置恶意抬价/虚假标价',        4,  -4,  true, '闲置', '商品价格异常或恶意抬价，经核实扣分'),
  ('BUYER_NO_CONFIRM',  '买家收货后长期不确认',         2,  -2,  true, '闲置', '闲置成交后超过 7 日未确认收货'),
  ('APPEAL_SUCCESS',    '申诉成功恢复信用',             0,  +5,  true, '申诉', '用户申诉经管理员核实通过，恢复信用')
on conflict (code) do update set
  name = excluded.name,
  deduct = excluded.deduct,
  delta = excluded.delta,
  enabled = excluded.enabled,
  scene = excluded.scene,
  description = excluded.description;