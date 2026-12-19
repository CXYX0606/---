/* demo-data.mjs —— 「校园帮」演示数据定义与公共工具
 * 说明：
 *   1. 所有演示记录都带 legacy_id = demo-20261219-*（前端不展示，便于数据库侧识别）；
 *   2. 主键使用确定性 UUID（由 slug 计算），种子脚本可重复执行，清理脚本无需额外的远端清单；
 *   3. 只通过线上后端公开接口写数据，不直连数据库、不改表结构。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const API_BASE = (process.env.CAMPUSHUB_API_BASE
  || "https://campushub-backend-363011-11-1555753050.sh.run.tcloudbase.com/api").replace(/\/+$/, "");
export const MARK = "demo-20261219";
export const STATE_PATH = resolve(HERE, ".demo-seed-state.json");
export const PDF_PATH = resolve(HERE, "fixtures/timetable-2026-2027-1.pdf");

/** 由 slug 生成稳定 UUID（sha1 变体，版本 5 形态），脚本之间无需共享随机数 */
export function demoUuid(slug) {
  const h = createHash("sha1").update(`campushub:${MARK}:${slug}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const hex = h.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const legacy = (kind, key) => `${MARK}-${kind}-${key}`;
const HOUR = 3600 * 1000;

function ago(days = 0, hour = 10, minute = 0) {
  const d = new Date(Date.now() - days * 24 * HOUR);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}
function after(hours = 0) {
  return new Date(Date.now() + hours * HOUR).toISOString();
}

export const ACCOUNTS = [
  { sid: "20210001", name: "张明" },
  { sid: "20210002", name: "李婷" },
  { sid: "20210003", name: "王浩" },
  { sid: "20210004", name: "陈静" },
  { sid: "20210005", name: "刘洋" },
  { sid: "20210006", name: "赵雪" },
  { sid: "20210007", name: "孙强" },
  {
    sid: "20210008", name: "林晓", register: true,
    className: "人工智能2102", phone: "13700008808", college: "col1",
  },
];
export const PASSWORD = "123456";

/* ============================== 论坛帖子 ============================== */
export const POSTS = [
  {
    key: "p1", author: "20210001", college: "col1", tags: ["学习", "实测"], images: ["images/posts/study.jpg"],
    title: "期末周自习室实测：晚上十点还有座的八个地方",
    daysAgo: 6, hour: 21, minute: 12,
    content: "连续一周把学校能自习的地方跑了一遍，按晚上十点还有没有座给你排个序。\n\n一、图书馆四楼靠窗：九点后开始空，插座多，缺点是暖气有点足。\n二、A3 教学楼二层连廊：几乎没人，适合背书，十点半熄灯。\n三、A6 一楼自习区：座位新，但十点准时清场。\n四、东区食堂三楼：晚饭后最安静，缺点是只有靠墙有插座。\n五、C2 宿舍楼下自习室：十一点还有人，适合小组讨论，别太吵。\n六、西区运动场看台下的长桌：天气好时很舒服，风大就别去。\n七、学院楼 302 的公共研讨间：要提前在系统里约，四人起。\n八、正门旁 24 小时自习舱：位置少，凌晨反而好抢。\n\n最后提醒一句：占座别放贵重物品，保安十一点会巡楼。需要我整理成表格的，评论区说一声。",
  },
  {
    key: "p2", author: "20210001", college: "col1", tags: ["求助"], images: [],
    title: "求助：宿舍校园网一直跳认证页面，有人遇到过吗",
    daysAgo: 2, hour: 9, minute: 40,
    content: "从昨晚开始，宿舍 Wi-Fi 连上就自动跳认证页，输完学号密码又回到登录页，循环三次。手机和电脑都一样，隔壁宿舍正常。已经试过忘记网络重连、换 DNS、重启路由，都没用。报修电话一直占线，有没有同学知道是片区问题还是账号问题？",
  },
  {
    key: "p3", author: "20210001", college: "col1", tags: ["活动"], images: ["images/posts/lecture.jpg"], isNotice: true,
    title: "人工智能学院期末复习讲座安排",
    daysAgo: 4, hour: 16, minute: 0,
    content: "学院将在下周三晚七点在报告厅安排期末复习讲座，覆盖机器学习、数据结构两门重点课。主讲老师会现场梳理考点并留半小时答疑，座位先到先得。需要讲义的同學请提前在班级群接龙。",
  },
  {
    key: "p4", author: "20210003", college: "col2", tags: ["四六级", "经验"], images: [],
    title: "四六级听力提分：我用了三周的精听计划",
    daysAgo: 5, hour: 20, minute: 18,
    content: "去年六级听力只有 140 分，这学期按下面的计划练了三周，最近两套真题稳定在 190 左右。\n\n第 1 周：每天一篇短对话，先盲听一遍做题，再逐句听写，最后对原文跟读三遍。\n第 2 周：换成讲座篇章，重点记信号词，比如 however、therefore、research shows。\n第 3 周：整套计时，做完只精听错题对应的段落。\n\n两个小建议：别用倍速糊弄自己；通勤时间泛听真题原文就够了，不用另找材料。",
  },
  {
    key: "p5", author: "20210003", college: "col2", tags: ["求助", "资料"], images: [],
    title: "求一份公共管理案例分析模板",
    daysAgo: 1, hour: 19, minute: 5,
    content: "下周要交 3000 字案例分析，第一次写完全没有结构。想求一份学长学姐用过的模板，重点想知道利益相关方和方案比较这两块怎么写。可以用我的经济学笔记交换，也可以请一杯咖啡。",
  },
  {
    key: "p6", author: "20210005", college: "col3", tags: ["实验", "分享"], images: [],
    title: "车联网实验报告写作顺序分享",
    daysAgo: 7, hour: 14, minute: 30,
    content: "这学期做了三次车联网实验，报告被退回两次后终于摸清顺序：先写实验目的和拓扑，再放数据，最后才写分析。很多人一上来就贴截图，老师根本看不出你想证明什么。\n\n另外，时延数据一定要写清采样次数和单位，丢包率最好画成随距离变化的曲线。附上我用的报告目录，需要的同学评论区留言。",
  },
  {
    key: "p7", author: "20210001", college: "col3", tags: ["活动"], images: [], isNotice: true,
    title: "智能网联技术沙龙：C-V2X 外场测试",
    daysAgo: 8, hour: 10, minute: 0,
    content: "本周四下午三点在 A6-302 举办技术沙龙，主题是 C-V2X 外场测试与路侧单元部署。现场会带一套测试设备演示，限 30 人，扫描班级群里的报名表登记。",
  },
  {
    key: "p8", author: "20210004", college: "col4", tags: ["食堂", "测评"], images: ["images/posts/canteen.jpg"],
    title: "食堂二楼麻辣香锅窗口实测",
    daysAgo: 3, hour: 12, minute: 25,
    content: "新开的麻辣香锅窗口今天去试了。自选称重，人均 12 元左右，米饭免费加。味道偏重，微辣对不吃辣的人也够辣。排队大概十分钟，十二点以后反而快一些。\n\n推荐组合：藕片、土豆、午餐肉加一份宽粉，出锅前让师傅少放点油。相比一楼套餐，性价比更高，但蔬菜种类少了点。",
  },
  {
    key: "p9", author: "20210004", college: "col4", tags: ["求助", "学习"], images: [],
    title: "食品营养学能量计算题求助",
    daysAgo: 2, hour: 21, minute: 50,
    content: "这道题算出来和答案差 80 千卡：已知蛋白质 20g、脂肪 15g、碳水 60g，问总能量并判断供能比。我按 4/9/4 算的，蛋白质供能比总是对不上。是不是还要考虑膳食纤维？求一个详细步骤。",
  },
  {
    key: "p10", author: "20210001", college: "col4", tags: ["活动"], images: [], isNotice: true,
    title: "食品健康学院实验室开放日报名",
    daysAgo: 9, hour: 9, minute: 30,
    content: "实验室开放日定在本周六上午，参观理化检测与微生物两个实验室，并现场做一次农残快检。请穿实验服、长发扎起，名额 40 人，报满即止。",
  },
  {
    key: "p11", author: "20210002", college: "col5", tags: ["复盘", "电商"], images: [],
    title: "校园文创店三个月做到月销八百单的复盘",
    daysAgo: 6, hour: 22, minute: 10,
    content: "帮朋友的校园文创店做了一学期运营，从第一个月 90 单到第三个月 800 单，复盘三个关键动作。\n\n第一，开学季做宿舍楼地推，扫码进群送贴纸，转化率比线上投放高得多。\n第二，把 SKU 从 40 个砍到 12 个，主推三款帆布包，库存和拍照成本都降了。\n第三，社群每周三固定发上新预告，复购集中在老客。\n\n最大的坑是物流：校园配送看起来简单，实际丢件和代收点排队会吃掉利润。现在我们改成宿舍楼下自提，投诉少了一半。",
  },
  {
    key: "p12", author: "20210001", college: "col5", tags: ["活动"], images: [], isNotice: true,
    title: "数字商贸创新创业大赛报名开始",
    daysAgo: 10, hour: 11, minute: 0,
    content: "大赛设校园服务、内容电商、数据分析三个赛道。初赛提交商业计划书，决赛现场路演，一等奖 2000 元并推荐参加省赛。报名截止本月底，组队人数 3-5 人。",
  },
  {
    key: "p13", author: "20210006", college: "col6", tags: ["求助", "设计"], images: ["images/posts/poster.jpg"],
    title: "音乐节海报改了四版，想听听大家的意见",
    daysAgo: 4, hour: 23, minute: 5,
    content: "校园音乐节海报做到第四版了，主视觉是紫绿撞色，想表达年轻和夜晚的感觉。现在的问题是自己看有点花，但老师又说要有冲突感。\n\n想请大家重点看两点：标题和日期的层级够不够清楚；右下角的赞助商 logo 会不会抢主体。欢迎直接说，不用客气。",
  },
  {
    key: "p14", author: "20210006", college: "col6", tags: ["实习", "分享"], images: [],
    title: "新媒体运营实习三个月，我踩过的五个坑",
    daysAgo: 12, hour: 20, minute: 40,
    content: "在一家本地生活公司做新媒体实习，分享几个新人最容易踩的坑：\n\n1. 选题比拍摄重要，同一个校园题材换个提问式标题，播放量能差五倍。\n2. 不要临时找图，平时就按场景建素材库。\n3. 发布前一定检查错别字和日期，改稿成本比想象中高。\n4. 数据复盘只看完播和转化，不要被点赞数骗。\n5. 和商家确认需求要留文字记录，口头承诺最容易扯皮。",
  },
  {
    key: "p15", author: "20210007", college: "col7", tags: ["学习", "BIM"], images: [],
    title: "BIM 入门先建轴网还是先定标高",
    daysAgo: 11, hour: 15, minute: 20,
    content: "刚开始学 Revit，老师让先定项目基点和标高，再建轴网。但看网上的教程很多是先画轴网。两种顺序都试了一遍，先标高后轴网确实不容易错层，尤其是多层建筑。\n\n另外提醒一句：Revit 版本尽量和课程一致，不然打开同学的文件会提示版本不兼容。",
  },
  {
    key: "p16", author: "20210004", college: "col8", tags: ["实习", "复盘"], images: [],
    title: "产线实习三个月，我记住的两个词：节拍和瓶颈",
    daysAgo: 13, hour: 19, minute: 45,
    content: "在汽车零部件工厂的装配线实习了三个月，最大的体会是：工位再快，瓶颈工位不改善，整线产量也上不去。师傅让我每天记录每个工位的实际节拍，一周后问题一目了然。\n\n第二个体会是数据要及时。MES 报工如果拖到下班补，异常原因全是猜的。后来我们改成每两小时核对一次，停线时间少了将近两成。\n\n给准备去实习的同学一个建议：先弄懂流程，再谈优化，别急着提意见。",
  },
  {
    key: "p17", author: "20210004", college: "col8", tags: ["求助", "制图"], images: [],
    title: "机械制图剖视图总被退回，问题出在哪",
    daysAgo: 1, hour: 22, minute: 15,
    content: "这周作业是支架的三视图加一个剖视图，画了两遍都被退回，说剖面线方向不对。我查了教材，剖面线应该是 45 度细实线，但不确定剖切位置要不要标字母。有没有同学能帮我看一眼，可以请奶茶。",
  },
  {
    key: "p18", author: "20210008", college: "col1", tags: ["新生", "校园卡"], images: [],
    title: "新生答疑：校园卡圈存和补办流程",
    daysAgo: 1, hour: 10, minute: 20,
    content: "刚入学时校园卡不会圈存，跑了两趟才发现食堂一楼和宿舍楼下的机器都能操作：把卡放上去，选「银行卡转账」，输入金额和密码就行。\n\n如果卡丢了，先在校园卡小程序挂失，再去行政楼 A1 一楼补办，带身份证，工本费 15 元，当场能拿到新卡。补办后原卡余额会在第二天转到新卡。\n\n希望可以帮到同样迷糊的新同学。",
  },
];

export const COMMENTS = [
  { key: "c1", post: "p1", author: "20210002", content: "这个实测太有用了，图书馆四楼确实九点后好找座。", daysAgo: 6, hour: 21, minute: 40 },
  { key: "c2", post: "p1", author: "20210003", parent: "c1", content: "补充一个：A3 连廊冬天有点冷，记得带外套。", daysAgo: 6, hour: 22, minute: 2 },
  { key: "c3", post: "p1", author: "20210005", content: "求表格！特别是插座位置那一列。", daysAgo: 5, hour: 8, minute: 30 },
  { key: "c4", post: "p1", author: "20210004", content: "24 小时自习舱凌晨真的能抢到吗，我每次去都满。", daysAgo: 5, hour: 12, minute: 10 },
  { key: "c5", post: "p2", author: "20210005", content: "可能是片区认证服务器的问题，我们楼昨晚也这样，今早恢复了。", daysAgo: 2, hour: 10, minute: 5 },
  { key: "c6", post: "p2", author: "20210003", content: "先打网络中心电话报楼栋，他们能远程重置端口。", daysAgo: 2, hour: 10, minute: 22 },
  { key: "c7", post: "p4", author: "20210002", content: "精听真的有用，我坚持两周也提了 20 分。", daysAgo: 4, hour: 21, minute: 0 },
  { key: "c8", post: "p4", author: "20210006", content: "请问听写用哪本材料？真题还是模拟题？", daysAgo: 4, hour: 21, minute: 30 },
  { key: "c9", post: "p8", author: "20210002", content: "微辣确实辣，建议第一次点不辣。", daysAgo: 3, hour: 12, minute: 50 },
  { key: "c10", post: "p8", author: "20210003", content: "十二点半去基本不用排队，亲测。", daysAgo: 3, hour: 13, minute: 15 },
  { key: "c11", post: "p11", author: "20210003", content: "砍 SKU 这段很有启发，我们社团也准备这么做。", daysAgo: 5, hour: 9, minute: 0 },
  { key: "c12", post: "p11", author: "20210005", content: "宿舍楼下自提会不会有丢件风险？", daysAgo: 5, hour: 9, minute: 30 },
  { key: "c13", post: "p13", author: "20210002", content: "标题再大一号，日期可以压到左下角，现在有点抢。", daysAgo: 4, hour: 23, minute: 20 },
  { key: "c14", post: "p13", author: "20210006", parent: "c13", content: "收到，我试试把日期挪到左下。", daysAgo: 4, hour: 23, minute: 35 },
  { key: "c15", post: "p16", author: "20210002", content: "节拍那段写得很实在，实习最怕只看热闹。", daysAgo: 12, hour: 20, minute: 10 },
  { key: "c16", post: "p16", author: "20210003", content: "MES 报工不及时真的会误导后面分析。", daysAgo: 12, hour: 20, minute: 40 },
  { key: "c17", post: "p17", author: "20210005", content: "剖切位置要标，剖面线方向跟主视图轮廓成 45 度，别画反。", daysAgo: 1, hour: 22, minute: 40 },
  { key: "c18", post: "p1", author: "20210008", content: "补充一个：C2 楼下自习室十一点后还有座，但插座只有靠墙那一排。", daysAgo: 5, hour: 23, minute: 10 },
];

export const LIKES = [
  { key: "l1", user: "20210002", type: "post", target: "p1" },
  { key: "l2", user: "20210003", type: "post", target: "p1" },
  { key: "l3", user: "20210004", type: "post", target: "p1" },
  { key: "l4", user: "20210005", type: "post", target: "p1" },
  { key: "l5", user: "20210002", type: "post", target: "p4" },
  { key: "l6", user: "20210005", type: "post", target: "p4" },
  { key: "l7", user: "20210001", type: "post", target: "p8" },
  { key: "l8", user: "20210002", type: "post", target: "p8" },
  { key: "l9", user: "20210003", type: "post", target: "p11" },
  { key: "l10", user: "20210002", type: "post", target: "p13" },
  { key: "l11", user: "20210002", type: "post", target: "p16" },
  { key: "l12", user: "20210003", type: "post", target: "p16" },
  { key: "l13", user: "20210002", type: "comment", target: "c1" },
  { key: "l14", user: "20210005", type: "comment", target: "c13" },
  { key: "l15", user: "20210008", type: "post", target: "p4" },
];

export const COLLECTIONS = [
  { key: "col1", user: "20210002", type: "post", target: "p1" },
  { key: "col2", user: "20210004", type: "post", target: "p1" },
  { key: "col3", user: "20210003", type: "post", target: "p11" },
  { key: "col4", user: "20210005", type: "commission", target: "c1" },
  { key: "col5", user: "20210006", type: "goods", target: "g1" },
];

export const FOLLOWS = [
  { key: "f1", follower: "20210002", followee: "20210001" },
  { key: "f2", follower: "20210003", followee: "20210001" },
  { key: "f3", follower: "20210004", followee: "20210002" },
  { key: "f4", follower: "20210005", followee: "20210002" },
  { key: "f5", follower: "20210006", followee: "20210003" },
  { key: "f6", follower: "20210007", followee: "20210001" },
  { key: "f7", follower: "20210001", followee: "20210002" },
  { key: "f8", follower: "20210008", followee: "20210002" },
];

/* ============================== 委托 ============================== */
function timeline(statuses, startDaysAgo) {
  return statuses.map((status, i) => ({
    status,
    ts: Date.parse(ago(startDaysAgo - i * 0.2, 10, 0)),
  }));
}

export const COMMISSIONS = [
  {
    key: "c1", publisher: "20210002", title: "帮取一个顺丰快递（C1 到 A3）", category: "代取快递",
    price: 8, daysAgo: 1, deadline: after(10), location: "C1栋 3号门 → A3教学楼",
    pickupArea: "C1", pickupDetail: "C1栋 3号门快递架", dropoffArea: "A3", dropoffDetail: "A3教学楼一层大厅",
    status: "待接单", urgent: false,
    description: "快递在 C1 栋 3 号门快递架，取件码已放在订单留言里。送到 A3 一楼大厅即可，路上注意别压到盒子。",
  },
  {
    key: "c2", publisher: "20210003", title: "急！东门取一份文件送到 C5，半小时内", category: "代取快递",
    price: 15, daysAgo: 0, deadline: after(2), location: "东门 → C5栋",
    pickupArea: "GATE-EAST", pickupDetail: "东门保安亭旁快递柜", dropoffArea: "C5", dropoffDetail: "C5栋 1楼门厅",
    status: "待接单", urgent: true,
    description: "文件袋在東门保安亭旁边的快递柜，取件码 6688。下午三点前必须送到 C5，着急用，能接的同学直接抢单。",
  },
  {
    key: "c3", publisher: "20210005", title: "高数（上）期末串讲两小时", category: "学习辅导",
    price: 120, daysAgo: 2, deadline: after(72), location: "A2教学楼 自习区",
    pickupArea: "A2", pickupDetail: "A2教学楼 二层自习区", dropoffArea: "A2", dropoffDetail: "A2教学楼 二层自习区",
    status: "待接单", urgent: false,
    description: "想找高数（上）基础扎实的同学串一遍重点：极限、微分中值定理、定积分应用。最好能带两道典型题，周末下午时间可商量。",
  },
  {
    key: "c4", publisher: "20210006", title: "代买西区食堂二楼麻辣香锅（微辣）", category: "代买代购",
    price: 12, daysAgo: 0, deadline: after(5), location: "西区食堂 → C8栋",
    pickupArea: "CT-W", pickupDetail: "西区食堂二楼 3号窗口", dropoffArea: "C8", dropoffDetail: "C8栋 502",
    status: "待接单", urgent: false,
    description: "藕片、土豆、午餐肉、宽粉，微辣少油，米饭一份。到 C8 楼下打电话，我下来拿，餐费另付。",
  },
  {
    key: "c5", publisher: "20210002", title: "帮打印装订课程报告（A1 到 C3）", category: "跑腿办事",
    price: 20, daysAgo: 3, deadline: after(24), location: "A1教学楼 → C3栋",
    pickupArea: "A1", pickupDetail: "A1教学楼 一层打印店", dropoffArea: "C3", dropoffDetail: "C3栋 门口",
    status: "已接单", acceptedBy: "20210005", urgent: false,
    description: "文件已发到打印店，A4 双面，封面彩色，装订成册后送到 C3。共 28 页，费用我先付过了。",
  },
  {
    key: "c6", publisher: "20210006", title: "整理一份线性代数错题清单", category: "学习辅导",
    price: 60, daysAgo: 4, deadline: after(48), location: "A2教学楼",
    pickupArea: "A2", pickupDetail: "A2教学楼 三层", dropoffArea: "A2", dropoffDetail: "A2教学楼 三层",
    status: "进行中", acceptedBy: "20210003", urgent: false,
    description: "把老师发的三套模拟卷里的错题按章节整理成清单，标注考点和易错步骤。电子版即可，周五前给我。",
  },
  {
    key: "c7", publisher: "20210005", title: "周三下午帮还图书馆的书", category: "跑腿办事",
    price: 10, daysAgo: 2, deadline: after(6), location: "A3教学楼 图书馆",
    pickupArea: "A3", pickupDetail: "A3教学楼 图书馆门口", dropoffArea: "A3", dropoffDetail: "A3教学楼 图书馆还书处",
    status: "待验收", acceptedBy: "20210002", urgent: false,
    description: "三本书在宿舍楼下，周三下午两点前帮我带到图书馆还书处，扫码还书后拍个回执给我。",
  },
  {
    key: "c8", publisher: "20210002", title: "搬运两箱矿泉水到 C6 五楼", category: "跑腿办事",
    price: 30, daysAgo: 9, deadline: ago(2, 18, 0), location: "东区食堂 → C6栋",
    pickupArea: "CT-E", pickupDetail: "东区食堂门口小卖部", dropoffArea: "C6", dropoffDetail: "C6栋 五楼 502",
    status: "已完成", acceptedBy: "20210005", urgent: false,
    description: "两箱矿泉水，从东区食堂小卖部搬到 C6 五楼。有电梯，但楼门口有几级台阶，最好带个小推车。",
  },
  {
    key: "c9", publisher: "20210002", title: "帮忙代取中通快递（C2 到 A3）", category: "代取快递",
    price: 8, daysAgo: 5, deadline: after(24), location: "C2栋 → A3教学楼",
    pickupArea: "C2", pickupDetail: "C2栋 快递柜", dropoffArea: "A3", dropoffDetail: "A3教学楼 一层",
    status: "已取消", acceptedBy: "20210005", urgent: false, cancelReason: "个人原因", cancelPenalized: true,
    description: "中通快递在 C2 快递柜，取件码已发。原本想麻烦送到 A3，临时改主意自己去取，已和接单同学说明。",
  },
  {
    key: "c10", publisher: "20210003", title: "求一份大学物理实验报告参考格式", category: "资料分享",
    price: 25, daysAgo: 12, deadline: ago(3, 18, 0), location: "A2教学楼",
    pickupArea: "A2", pickupDetail: "A2教学楼", dropoffArea: "A2", dropoffDetail: "A2教学楼",
    status: "已过期", urgent: false,
    description: "大学物理实验报告不知道格式，想要一份写过的参考，重点看数据处理和误差分析部分。",
  },
];

export const BIDS = [
  { key: "b1", commission: "c1", user: "20210005", quote: 8, status: "待选", note: "我在 C1，十分钟能到。", daysAgo: 0, hour: 18 },
  { key: "b2", commission: "c1", user: "20210006", quote: 10, status: "待选", note: "顺路，可以帮带。", daysAgo: 0, hour: 19 },
  { key: "b3", commission: "c3", user: "20210003", quote: 100, status: "待选", note: "高数上期末 95，可以带两套典型题。", daysAgo: 1, hour: 20 },
  { key: "b4", commission: "c3", user: "20210002", quote: 110, status: "待选", note: "周末下午有空，可以分两次讲。", daysAgo: 1, hour: 21 },
  { key: "b5", commission: "c5", user: "20210005", quote: 20, status: "选中", note: "打印店我熟，半小时能送到。", daysAgo: 2, hour: 15 },
  { key: "b6", commission: "c5", user: "20210006", quote: 18, status: "未选中", note: "下午有课，只能五点后送。", daysAgo: 2, hour: 16 },
  { key: "b7", commission: "c6", user: "20210003", quote: 60, status: "选中", note: "线代刚考完，错题可以按章节整理。", daysAgo: 4, hour: 11 },
  { key: "b8", commission: "c7", user: "20210002", quote: 10, status: "选中", note: "周三下午正好去图书馆。", daysAgo: 2, hour: 9 },
  { key: "b9", commission: "c8", user: "20210005", quote: 30, status: "选中", note: "有小推车，可以搬。", daysAgo: 9, hour: 12 },
  { key: "b10", commission: "c9", user: "20210005", quote: 8, status: "未选中", note: "已经接单，后因发布人取消。", daysAgo: 4, hour: 18 },
];

export const COMMISSION_REVIEWS = [
  { key: "cr1", commission: "c8", from: "20210002", to: "20210005", score: 5, content: "搬得很快，还帮我把箱子拆了，沟通也清楚。", daysAgo: 2, hour: 19 },
  { key: "cr2", commission: "c8", from: "20210005", to: "20210002", score: 5, content: "发布人很爽快，地址和时间都写得很明白。", daysAgo: 2, hour: 20 },
];

/* ============================== 闲置 ============================== */
export const GOODS = [
  {
    key: "g1", seller: "20210002", title: "iPad 2020 128G 深空灰", category: "数码电子", quality: "九成新",
    price: 1200, origin: 3299, locationArea: "C2", locationDetail: "C2栋 302", contact: "微信同手机号",
    images: ["images/goods/g1.jpg"], daysAgo: 3, hour: 20,
    description: "自用 iPad 2020，128G，深空灰。屏幕无划痕，电池健康 88%，一直带壳贴膜。配原装充电器和保护壳，C2 可当面验机。",
  },
  {
    key: "g2", seller: "20210003", title: "考研数学复习全书（数学一）", category: "图书教材", quality: "八成新",
    price: 45, origin: 89, locationArea: "A3", locationDetail: "A3教学楼 自习室储物柜", contact: "站内留言",
    images: ["images/goods/g2.jpg"], daysAgo: 5, hour: 18,
    description: "李永乐复习全书数学一，2025 版。前两章有少量铅笔笔记，后面基本全新。考研换了数二，低价出。",
  },
  {
    key: "g3", seller: "20210006", title: "尤尼克斯羽毛球拍两支", category: "运动户外", quality: "九成新",
    price: 120, origin: 360, locationArea: "SP-E", locationDetail: "东区运动场看台下", contact: "微信同手机号",
    images: ["images/goods/g3.jpg"], daysAgo: 4, hour: 17,
    description: "两支尤尼克斯入门拍，4U 重量，送拍套和三个球。毕业不打了，东区运动场可试拍。",
  },
  {
    key: "g4", seller: "20210005", title: "捷安特通勤自行车", category: "生活用品", quality: "八成新",
    price: 260, origin: 899, locationArea: "C7", locationDetail: "C7栋 车棚", contact: "微信同手机号",
    images: ["images/goods/g4.jpg"], daysAgo: 6, hour: 16,
    description: "捷安特通勤车，24 速，刹车和变速都正常。上个月刚换过外胎，车锁一起送。C7 车棚看车。",
  },
  {
    key: "g5", seller: "20210002", title: "机械键盘 87 键 茶轴", category: "数码电子", quality: "九成新",
    price: 150, origin: 399, locationArea: "C1", locationDetail: "C1栋 3号门", contact: "站内留言",
    images: ["images/goods/g5.jpg"], daysAgo: 8, hour: 21,
    description: "87 键茶轴机械键盘，键帽无打油，灯效正常。换了静音轴所以出掉，C1 可试手感。",
  },
  {
    key: "g6", seller: "20210004", title: "护眼台灯（三档色温）", category: "生活用品", quality: "九成新",
    price: 35, origin: 129, locationArea: "C9", locationDetail: "C9栋 一楼大厅", contact: "站内留言",
    images: ["images/goods/g6.jpg"], daysAgo: 2, hour: 19,
    description: "三档色温护眼台灯，USB 供电，宿舍书桌用刚好。搬家闲置，C9 楼下自取。",
  },
  {
    key: "g7", seller: "20210006", title: "瑜伽垫 183×61cm", category: "运动户外", quality: "九成新",
    price: 40, origin: 99, locationArea: "SP-W", locationDetail: "西区运动场入口", contact: "微信同手机号",
    images: ["images/goods/g7.jpg"], daysAgo: 7, hour: 15,
    description: "迪卡侬瑜伽垫，8mm 加厚，附收纳带。只用了半个学期，西区运动场可当面看。",
  },
  {
    key: "g8", seller: "20210006", title: "护肤套装（全新未拆）", category: "美妆个护", quality: "全新",
    price: 90, origin: 268, locationArea: "C4", locationDetail: "C4栋 门口", contact: "站内留言",
    images: ["images/goods/g8.jpg"], daysAgo: 1, hour: 20,
    description: "生日收到的护肤套装，全新未拆封，保质期到 2028 年。用不上所以转，C4 可当面验货。",
  },
  {
    key: "g9", seller: "20210003", title: "迷你电饭煲 1.2L", category: "生活用品", quality: "八成新",
    price: 80, origin: 199, locationArea: "CT-E", locationDetail: "东区食堂门口", contact: "站内留言",
    images: ["images/goods/g9.jpg"], daysAgo: 5, hour: 12,
    description: "1.2L 迷你电饭煲，煮饭和煮粥都正常，内胆无涂层脱落。宿舍限电前买的，现在用不上了。",
  },
  {
    key: "g10", seller: "20210002", title: "大学英语四级真题（2020-2024）", category: "图书教材", quality: "九成新",
    price: 20, origin: 59, locationArea: "A1", locationDetail: "A1教学楼 大厅", contact: "站内留言",
    images: ["images/goods/g10.jpg"], daysAgo: 4, hour: 10,
    description: "四级真题 2020-2024 共 20 套，做过前五套，答案完整。A1 大厅自取，可送到附近教学楼。",
  },
  {
    key: "g11", seller: "20210004", title: "多肉植物两盆带陶盆", category: "其他闲置", quality: "九成新",
    price: 15, origin: 45, locationArea: "C8", locationDetail: "C8栋 门口", contact: "站内留言",
    images: ["images/goods/g11.jpg"], daysAgo: 3, hour: 11,
    description: "两盆多肉带陶盆，状态很好，放在阳台养的。毕业带不走，C8 门口自取。",
  },
];

export const WANTS = [
  { key: "w1", goods: "g3", user: "20210002", note: "两支都带拍套吗？想今晚 C7 看货。", daysAgo: 1, hour: 19 },
  { key: "w2", goods: "g3", user: "20210003", note: "单买一支可以吗？", daysAgo: 1, hour: 20 },
  { key: "w3", goods: "g6", user: "20210005", note: "台灯能调亮度吗？", daysAgo: 1, hour: 21 },
  { key: "w4", goods: "g10", user: "20210004", note: "真题是哪几年的？答案全吗？", daysAgo: 2, hour: 9 },
];

/** 出价/还价线程；4/5/7 会继续走到接受、面交、互评 */
export const OFFER_THREADS = [
  { goods: "g1", buyer: "20210003", amount: 1000, message: "同学，边框有磕碰吗？1000 我今天 C2 自取。", counter: { amount: 1100, message: "1000 有点低，1100 我把保护壳也一起给你。" } },
  { goods: "g2", buyer: "20210004", amount: 35, message: "教材里面笔记多吗？35 今晚 A3 拿。" },
  { goods: "g8", buyer: "20210002", amount: 70, message: "70 可以吗？可以的话现在就来拿。", reject: true },
  { goods: "g10", buyer: "20210005", amount: 18, message: "18 卖吗？我只要最近三年的。" },
  { goods: "g4", buyer: "20210002", amount: 240, message: "240 今晚 C7 面交可以吗？", accept: true },
  {
    goods: "g5", buyer: "20210003", amount: 150, message: "键盘手感不错，150 我要了。", accept: true, complete: true,
    reviews: [
      { from: "buyer", rating: "好评", content: "键盘和描述一致，卖家人也很好，交易顺利。" },
      { from: "seller", rating: "好评", content: "买家很爽快，按时到 C1 面交。" },
    ],
  },
  {
    goods: "g7", buyer: "20210005", amount: 38, message: "38 可以，明早西区运动场见。", accept: true, complete: true,
    reviews: [
      { from: "buyer", rating: "好评", content: "垫子很干净，卖家提前到了。" },
      { from: "seller", rating: "中评", content: "交易完成，买家迟到了一会儿。" },
    ],
  },
];

/* 系统通知（互动/交易类通知由接口真实触发，这里补三类中的“系统”） */
export const SYSTEM_NOTIFICATIONS = [
  { key: "n1", user: "20210002", content: "【演示】你预约的图书馆研讨间已确认：周五 19:00-21:00，A3-208。", daysAgo: 1, hour: 9, isRead: false },
  { key: "n2", user: "20210003", content: "【演示】校园卡余额低于 20 元，可在食堂圈存机充值。", daysAgo: 2, hour: 8, isRead: false },
  { key: "n3", user: "20210004", content: "【演示】你报名的迎新志愿服务已排班，请周五 18:30 到体育馆集合。", daysAgo: 1, hour: 18, isRead: true },
];

export const CREDIT_ADJUSTMENTS = [
  { user: "20210004", delta: 2, reason: "【演示】志愿服务时长认定加分" },
  { user: "20210007", delta: 1, reason: "【演示】按时归还借用图书" },
];

/* ============================== id 计算 ============================== */
export const ids = {
  posts: Object.fromEntries(POSTS.map((p) => [p.key, demoUuid(`post:${p.key}`)])),
  comments: Object.fromEntries(COMMENTS.map((c) => [c.key, demoUuid(`comment:${c.key}`)])),
  likes: Object.fromEntries(LIKES.map((l) => [l.key, demoUuid(`like:${l.key}`)])),
  collections: Object.fromEntries(COLLECTIONS.map((c) => [c.key, demoUuid(`collection:${c.key}`)])),
  follows: Object.fromEntries(FOLLOWS.map((f) => [f.key, demoUuid(`follow:${f.key}`)])),
  commissions: Object.fromEntries(COMMISSIONS.map((c) => [c.key, demoUuid(`commission:${c.key}`)])),
  bids: Object.fromEntries(BIDS.map((b) => [b.key, demoUuid(`bid:${b.key}`)])),
  goods: Object.fromEntries(GOODS.map((g) => [g.key, demoUuid(`goods:${g.key}`)])),
  wants: Object.fromEntries(WANTS.map((w) => [w.key, demoUuid(`want:${w.key}`)])),
  reviews: Object.fromEntries(COMMISSION_REVIEWS.map((r) => [r.key, demoUuid(`review:${r.key}`)])),
  notifications: Object.fromEntries(SYSTEM_NOTIFICATIONS.map((n) => [n.key, demoUuid(`notification:${n.key}`)])),
};

export const ALL_DEMO_IDS = Object.values(ids).flatMap((group) => Object.values(group));

export function legacyId(kind, key) {
  return legacy(kind, key);
}

export { ago, after };

/* ============================== HTTP 工具 ============================== */
export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
    this.code = body && body.code ? body.code : "";
  }
}

export class Api {
  constructor(base = API_BASE) {
    this.base = base.replace(/\/+$/, "");
    this.tokens = new Map();
    this.users = new Map();
  }

  async request(method, path, { token, body, query, timeoutMs = 20000 } = {}) {
    let url = this.base + path;
    if (query && Object.keys(query).length) {
      const qs = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) qs.set(k, String(v));
      });
      url += `?${qs.toString()}`;
    }
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* 非 JSON 响应 */ }
    if (!res.ok) {
      const msg = (json && (json.message || json.code)) || text.slice(0, 200) || `HTTP ${res.status}`;
      throw new ApiError(`${method} ${path} -> ${res.status} ${msg}`, res.status, json);
    }
    return json;
  }

  async login(sid, password = PASSWORD) {
    const data = await this.request("POST", "/auth/login", { body: { sid, password }, timeoutMs: 30000 });
    const payload = data && data.data ? data.data : data;
    if (!payload || !payload.accessToken) throw new ApiError(`登录失败：${sid}`, 0, data);
    this.tokens.set(sid, payload.accessToken);
    this.users.set(sid, payload.user);
    return payload;
  }

  tokenOf(sid) {
    const token = this.tokens.get(sid);
    if (!token) throw new Error(`账号 ${sid} 尚未登录`);
    return token;
  }

  async list(table, query = {}, sid = "20210001") {
    const data = await this.request("GET", `/${table}`, { token: this.tokenOf(sid), query });
    return data && Array.isArray(data.data) ? data.data : [];
  }

  async create(table, body, sid = "20210001") {
    const data = await this.request("POST", `/${table}`, { token: this.tokenOf(sid), body });
    return data && data.data ? data.data : data;
  }

  async update(table, id, patch, sid = "20210001") {
    const data = await this.request("PATCH", `/${table}`, { token: this.tokenOf(sid), query: { id: `eq.${id}` }, body: patch });
    return data && data.data ? data.data : data;
  }

  async remove(table, id, sid = "20210001") {
    const data = await this.request("DELETE", `/${table}`, { token: this.tokenOf(sid), query: { id: `eq.${id}` } });
    return data && data.data ? data.data : data;
  }

  async removeQuiet(table, id, sid = "20210001") {
    try {
      await this.remove(table, id, sid);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return false;
      throw err;
    }
  }

  async post(path, body, sid = "20210001") {
    const data = await this.request("POST", path, { token: this.tokenOf(sid), body });
    return data && data.data !== undefined ? data.data : data;
  }

  async get(path, sid = "20210001", query) {
    const data = await this.request("GET", path, { token: this.tokenOf(sid), query });
    return data && data.data !== undefined ? data.data : data;
  }

  async patch(path, body, sid = "20210001") {
    const data = await this.request("PATCH", path, { token: this.tokenOf(sid), body });
    return data && data.data !== undefined ? data.data : data;
  }
}

export function readState() {
  try {
    if (!existsSync(STATE_PATH)) return null;
    return JSON.parse(readFileSync(STATE_PATH, "utf8"));
  } catch {
    return null;
  }
}

export function writeState(state) {
  mkdirSync(dirname(STATE_PATH), { recursive: true });
  writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

/* 把后端返回的 camelCase / snake_case 都兼容为 camelCase 读取 */
export function field(row, camel) {
  if (!row) return undefined;
  if (row[camel] !== undefined) return row[camel];
  const snake = camel.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  return row[snake];
}
