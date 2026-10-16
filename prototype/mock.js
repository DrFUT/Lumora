/* MyCinema 首页视觉原型 · Mock 数据
 * 纯静态原型，不依赖构建工具。所有数据均为假数据。
 * 图片：优先使用 picsum 在线随机图；离线时自动回退到本地程序化生成的影片质感底图。
 */

/* 一级导航不写死在文件顶部：它由 CHANNELS（配置驱动）派生，见文件末尾。
   加频道 = 加一条 Channel 数据，导航自动出现。 */

const WORKS = [
  {
    id: 'w01', title: '沙丘', original: 'Dune', year: 2021, kind: 'movie',
    rating: 8.0, runtime: 155, genres: ['科幻', '冒险'], quality: '4K HDR',
    tagline: '恐惧是思维的杀手',
    overview: '少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。',
    palette: ['#2b1a0c', '#c98b3e', '#7a4a1c'], hero: true,
  },
  {
    id: 'w02', title: '银翼杀手 2049', original: 'Blade Runner 2049', year: 2017, kind: 'movie',
    rating: 8.3, runtime: 164, genres: ['科幻', '悬疑'], quality: '4K HDR',
    tagline: '所有答案都埋在雨里',
    overview: '复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。',
    palette: ['#160e14', '#e0762f', '#4a2b6b'], hero: true,
  },
  {
    id: 'w03', title: '星际穿越', original: 'Interstellar', year: 2014, kind: 'movie',
    rating: 9.4, runtime: 169, genres: ['科幻', '剧情'], quality: '1080p',
    tagline: '不要温和地走进那个良夜',
    overview: '为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。',
    palette: ['#080e18', '#5f7fbf', '#c9d6ea'], hero: true,
  },
  {
    id: 'w04', title: '瞬息全宇宙', original: 'Everything Everywhere All at Once', year: 2022, kind: 'movie',
    rating: 8.2, runtime: 139, genres: ['奇幻', '喜剧'], quality: '1080p',
    tagline: '每一个选择都是一个宇宙',
    overview: '一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。',
    palette: ['#120818', '#e0459a', '#3fbfae'], hero: true,
  },
  {
    id: 'w05', title: '花样年华', original: 'In the Mood for Love', year: 2000, kind: 'movie',
    rating: 8.7, runtime: 98, genres: ['爱情', '剧情'], quality: '1080p',
    tagline: '如果我多一张船票',
    overview: '两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。',
    palette: ['#180c0e', '#b8394f', '#d8b06a'], hero: true, favorite: true,
  },
  {
    id: 'w06', title: '奥本海默', original: 'Oppenheimer', year: 2023, kind: 'movie',
    rating: 8.6, runtime: 181, genres: ['传记', '历史'], quality: '4K',
    tagline: '我成了死神',
    overview: '一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。',
    palette: ['#100e12', '#c9a24a', '#8c3b2a'], favorite: true,
    progress: { pos: 62 * 60, dur: 181 * 60 },
  },
  {
    id: 'w07', title: '疯狂的麦克斯：狂暴之路', original: 'Mad Max: Fury Road', year: 2015, kind: 'movie',
    rating: 8.7, runtime: 120, genres: ['动作', '科幻'], quality: '1080p',
    tagline: '谁杀死了世界',
    overview: '一场横穿荒原的两小时追逃，几乎没有喘息。',
    palette: ['#210e06', '#e2622a', '#4d6f8a'], favorite: true,
  },
  {
    id: 'w08', title: '寄生虫', original: 'Parasite', year: 2019, kind: 'movie',
    rating: 8.8, runtime: 132, genres: ['剧情', '惊悚'], quality: '1080p',
    tagline: '有钱所以善良',
    overview: '一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。',
    palette: ['#0c100c', '#7d8a63', '#c9c2a8'], favorite: true,
  },
  {
    id: 'w09', title: '千与千寻', original: 'Spirited Away', year: 2001, kind: 'movie',
    rating: 9.4, runtime: 125, genres: ['动画', '奇幻'], quality: '1080p',
    tagline: '名字被夺走就回不去了',
    overview: '少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。',
    palette: ['#0a1416', '#4fa8a0', '#e2b45c'], hero: true, favorite: true,
  },
  {
    id: 'w10', title: '教父', original: 'The Godfather', year: 1972, kind: 'movie',
    rating: 9.3, runtime: 175, genres: ['犯罪', '剧情'], quality: '1080p',
    tagline: '我会给他一个无法拒绝的条件',
    overview: '一个家族的权力交接，也是一个儿子彻底告别自己的过程。',
    palette: ['#0c0908', '#8a6a3a', '#3a2a1a'], favorite: true,
  },
  {
    id: 'w11', title: '黑暗骑士', original: 'The Dark Knight', year: 2008, kind: 'movie',
    rating: 9.2, runtime: 152, genres: ['动作', '犯罪'], quality: '1080p',
    tagline: '为什么这么严肃',
    overview: '一个不讲规则的对手，逼问这座城市到底值不值得被拯救。',
    palette: ['#080b0e', '#4a5a6a', '#8a9aa8'], hero: true,
    progress: { pos: 40 * 60, dur: 152 * 60 },
  },
  {
    id: 'w12', title: '布达佩斯大饭店', original: 'The Grand Budapest Hotel', year: 2014, kind: 'movie',
    rating: 8.9, runtime: 99, genres: ['喜剧', '剧情'], quality: '1080p',
    tagline: '文明的微光',
    overview: '一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。',
    palette: ['#221020', '#e08a9a', '#f0c98a'], hero: true,
  },
  {
    id: 'w13', title: '爱乐之城', original: 'La La Land', year: 2016, kind: 'movie',
    rating: 8.4, runtime: 128, genres: ['音乐', '爱情'], quality: '1080p',
    tagline: '致那些做梦的人',
    overview: '两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。',
    palette: ['#0a0e28', '#5a6ad0', '#e0a0b8'], hero: true,
  },
  {
    id: 'w14', title: '流浪地球 2', original: 'The Wandering Earth II', year: 2023, kind: 'movie',
    rating: 8.3, runtime: 173, genres: ['科幻', '灾难'], quality: '4K',
    tagline: '没有人的文明毫无意义',
    overview: '在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。',
    palette: ['#080e14', '#3a7f9a', '#c25a3a'],
  },
  {
    id: 'w15', title: '让子弹飞', original: 'Let the Bullets Fly', year: 2010, kind: 'movie',
    rating: 9.0, runtime: 132, genres: ['喜剧', '动作'], quality: '1080p',
    tagline: '霸气侧漏',
    overview: '土匪冒充县长进城，遇上了一个更会演戏的恶霸。',
    palette: ['#160c08', '#b03a2a', '#d8b06a'],
  },
  {
    id: 'w16', title: '卧虎藏龙', original: 'Crouching Tiger, Hidden Dragon', year: 2000, kind: 'movie',
    rating: 8.3, runtime: 120, genres: ['武侠', '剧情'], quality: '1080p',
    tagline: '把手握紧，里面什么都没有',
    overview: '一把青冥剑牵出两代人的压抑与江湖的规矩。',
    palette: ['#0a100c', '#5f8a5a', '#c9d6b8'],
  },
  {
    id: 'w17', title: '蜘蛛侠：平行宇宙', original: 'Spider-Man: Into the Spider-Verse', year: 2018, kind: 'movie',
    rating: 8.7, runtime: 117, genres: ['动画', '动作'], quality: '4K HDR',
    tagline: '谁都能戴上面具',
    overview: '六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。',
    palette: ['#170b22', '#e02f6a', '#3fd0e0'], hero: true, favorite: true,
  },
  {
    id: 'w18', title: '盗梦空间', original: 'Inception', year: 2010, kind: 'movie',
    rating: 9.4, runtime: 148, genres: ['科幻', '悬疑'], quality: '4K HDR',
    tagline: '梦是唯一真实的',
    overview: '一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。',
    palette: ['#0a0e14', '#5a7a9a', '#c25a2a'], favorite: true,
  },
  {
    id: 'w19', title: '敦刻尔克', original: 'Dunkirk', year: 2017, kind: 'movie',
    rating: 8.4, runtime: 106, genres: ['战争', '剧情'], quality: '1080p',
    tagline: '活下去就是胜利',
    overview: '四十万人被困在海滩上，三条时间线在同一个下午收拢。',
    palette: ['#0e1216', '#6a8aa0', '#c9b06a'],
  },

  {
    id: 's01', title: '漫长的季节', original: 'The Long Season', year: 2023, kind: 'series',
    rating: 9.4, runtime: 60, genres: ['悬疑', '剧情'], quality: '4K',
    tagline: '打个响指吧',
    overview: '东北小城的三位老人，用二十年追回一个被时间掩盖的真相。',
    palette: ['#100c08', '#8a7a4a', '#c98b3e'],
    progress: { pos: 42 * 60, dur: 60 * 60, episode: '第 3 集' },
  },
  {
    id: 's02', title: '三体', original: 'Three-Body', year: 2023, kind: 'series',
    rating: 8.5, runtime: 45, genres: ['科幻', '悬疑'], quality: '4K',
    tagline: '不要回答',
    overview: '一个来自四光年外的信号，把人类的科学推到了悬崖边。',
    palette: ['#060a10', '#2f5f8a', '#9ac9e0'],
    progress: { pos: 12 * 60, dur: 45 * 60, episode: '第 7 集' },
  },
  {
    id: 's03', title: '权力的游戏', original: 'Game of Thrones', year: 2011, kind: 'series',
    rating: 9.5, runtime: 57, genres: ['奇幻', '剧情'], quality: '1080p',
    tagline: '凛冬将至',
    overview: '维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。',
    palette: ['#0b0f13', '#5a6a7a', '#b08a5a'],
    progress: { pos: 30 * 60, dur: 57 * 60, episode: 'S04E02' },
  },
  {
    id: 's04', title: '绝命毒师', original: 'Breaking Bad', year: 2008, kind: 'series',
    rating: 9.6, runtime: 47, genres: ['犯罪', '剧情'], quality: '1080p',
    tagline: '我不是在赚钱，我是在建造',
    overview: '一个高中化学老师被诊断绝症后，做出了第一个错误的选择。',
    palette: ['#161006', '#c9a83a', '#5a5a2a'], favorite: true,
  },
  {
    id: 's05', title: '黑镜', original: 'Black Mirror', year: 2011, kind: 'series',
    rating: 9.0, runtime: 60, genres: ['科幻', '惊悚'], quality: '1080p',
    tagline: '每一集都是一面镜子',
    overview: '关于技术如何放大人性的短篇合集，几乎每一集都让人不适。',
    palette: ['#080c10', '#3a6a9a', '#e04a5a'],
  },

  {
    id: 'd01', title: '地球脉动', original: 'Planet Earth', year: 2006, kind: 'documentary',
    rating: 9.7, runtime: 55, genres: ['自然'], quality: '1080p',
    tagline: '眼睛从未到达的地方',
    overview: '十一年拍摄，只为记录这颗星球上最偏远的角落。',
    palette: ['#08100c', '#4a8a5a', '#c9d6a8'],
    progress: { pos: 20 * 60, dur: 55 * 60, episode: '第 2 集 · 山脉' },
  },
  {
    id: 'd02', title: '我的章鱼老师', original: 'My Octopus Teacher', year: 2020, kind: 'documentary',
    rating: 8.8, runtime: 85, genres: ['自然', '纪录'], quality: '4K',
    tagline: '一年，一只章鱼',
    overview: '一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。',
    palette: ['#061014', '#2a7a8a', '#9ad6d0'], favorite: true,
  },
  {
    id: 'd03', title: '徒手攀岩', original: 'Free Solo', year: 2018, kind: 'documentary',
    rating: 8.7, runtime: 100, genres: ['运动', '纪录'], quality: '1080p',
    tagline: '一次失手就是终点',
    overview: '无保护独攀酋长岩，全程只有一个人的意志。',
    palette: ['#100c06', '#a87a3a', '#d8c9a8'],
  },

  {
    id: 'v01', title: '十三邀', original: 'Thirteen Invitations', year: 2016, kind: 'variety',
    rating: 9.1, runtime: 60, genres: ['访谈'], quality: '1080p',
    tagline: '许知远式的不合时宜',
    overview: '带着偏见出发，等待被某个受访者击碎。',
    palette: ['#100c10', '#7a5a8a', '#d8c2b8'],
    progress: { pos: 35 * 60, dur: 60 * 60, episode: '第 7 季 第 2 期' },
  },
  {
    id: 'v02', title: '圆桌派', original: 'Round Table', year: 2016, kind: 'variety',
    rating: 9.0, runtime: 70, genres: ['访谈'], quality: '1080p',
    tagline: '四个人，一张桌',
    overview: '窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。',
    palette: ['#0e0c08', '#8a6a4a', '#d8c9a8'], favorite: true,
  },

  {
    id: 'a01', title: '新世纪福音战士', original: 'Neon Genesis Evangelion', year: 1995, kind: 'anime',
    rating: 9.3, runtime: 24, genres: ['动画', '科幻'], quality: '1080p',
    tagline: '不能逃避',
    overview: '少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。',
    palette: ['#0a0e14', '#5a7a9a', '#c9d6ea'], favorite: true,
  },
  {
    id: 'a02', title: '攻壳机动队 STAND ALONE COMPLEX', original: 'Ghost in the Shell: SAC', year: 2002, kind: 'anime',
    rating: 9.0, runtime: 24, genres: ['动画', '科幻'], quality: '1080p',
    tagline: '网络无限宽广',
    overview: '在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。',
    palette: ['#080c10', '#3a6a8a', '#9ac9e0'],
    progress: { pos: 18 * 60, dur: 24 * 60, episode: '第 9 集' },
  },
  {
    id: 'a03', title: '千年女优', original: 'Millennium Actress', year: 2001, kind: 'anime',
    rating: 8.8, runtime: 87, genres: ['动画', '剧情'], quality: '1080p',
    tagline: '我一直在追着他',
    overview: '一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。',
    palette: ['#140c0c', '#b83a3a', '#d8b06a'], hero: true,
  },

  {
    id: 'o01', title: '冰岛环岛 · 2024', original: 'Iceland Roadtrip', year: 2024, kind: 'other',
    rating: null, runtime: 42, genres: ['个人影像'], quality: '4K',
    tagline: '十天，两千公里',
    overview: '自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。',
    palette: ['#0c1014', '#5a7a8a', '#c9d6d8'],
    progress: { pos: 8 * 60, dur: 42 * 60 },
  },
  {
    id: 'o02', title: '家庭录像 2024', original: 'Home Videos 2024', year: 2024, kind: 'other',
    rating: null, runtime: 96, genres: ['家庭'], quality: '1080p',
    tagline: '一年的碎片',
    overview: '手机随手拍的片段，年底拼成的一卷家庭年记。',
    palette: ['#12100c', '#8a6a5a', '#d8c9b8'], favorite: true,
  },
];

const ALBUMS = [
  {
    id: 'a01', title: '雨夜观影清单', desc: '适合下雨天重看的六部', works: ['w02', 'w05', 'w16', 's01', 'w08', 'w13'],
    palette: ['#0e1218', '#4a6a8a', '#9ab0c9'], pinned: true,
  },
  {
    id: 'a02', title: '诺兰的迷宫', desc: '时间线总是被折叠', works: ['w03', 'w06', 'w11'],
    palette: ['#100e12', '#6a5a8a', '#c9a24a'], pinned: true,
  },
  {
    id: 'a03', title: '华语黄金年代', desc: '千禧年前后的华语片', works: ['w05', 'w15', 'w16'],
    palette: ['#180c0e', '#b8394f', '#d8b06a'],
  },
  {
    id: 'a04', title: '一个人看也不闷', desc: '慢节奏，但不沉闷', works: ['d02', 'w09', 'w12', 'd01'],
    palette: ['#0a1416', '#4fa8a0', '#e2b45c'],
  },
  {
    id: 'a05', title: '重看一百遍', desc: '台词都能背下来的那些', works: ['w08', 'w10', 's04', 'w01'],
    palette: ['#0c100c', '#7d8a63', '#c9c2a8'],
  },
];

/* JARVIS 推荐位：给每条推荐一句"为什么"，让推荐像有人在做，而不是算法排行榜 */
const JARVIS_PICKS = [
  { id: 'w04', reason: '你反复重看这部片的剪辑节奏' },
  { id: 'w16', reason: '雨、走廊、慢镜——和《花样年华》同一组关键词' },
  { id: 'w07', reason: '你说过想看"不喘气的动作片"' },
  { id: 'd02', reason: '自然类你只给过高分' },
  { id: 'w13', reason: '音乐片在你的库里是空白' },
  { id: 'w12', reason: '对称构图 + 荒诞幽默' },
  { id: 's01', reason: '上周你连看了三集' },
  { id: 'w09', reason: '动画长片你只标记了这一部' },
];

/* ---------------------------------------------------------------
 * 元数据模型（Metadata）—— 先抽象，不落库
 *
 * 这一轮**不往 work 数据加任何字段**。地区 / 标签 / 人物 / 制片 / 奖项
 * 全部等 TMDB 接入时统一填充；现在只定义"形状"与唯一读取器 metadataOf()。
 * 好处：任何按元数据维度的筛选 / 合集都走 metadataOf()，
 *      等字段真正填上，查询与 UI 一行都不用改（也不为 demo 给数据库打补丁）。
 * ------------------------------------------------------------- */
const METADATA_KEYS = ['genres', 'countries', 'tags', 'people', 'studios', 'awards'];

function metadataOf(w) {
  return {
    genres: w.genres || [],        // 目前唯一有数据的维度
    countries: w.countries || [],  // 待 TMDB 填充
    tags: w.tags || [],            // 待 TMDB 填充
    people: w.people || [],        // 待 TMDB 填充
    studios: w.studios || [],      // 待 TMDB 填充
    awards: w.awards || [],        // 待 TMDB 填充
  };
}

/* ---------------------------------------------------------------
 * Collection 模型（v2）—— 能被用户创建的分类单元
 *
 *   id / name / subtitle   身份与文案
 *   cover                  封面来源（缺省 'collage'：用前 4 部海报拼贴）
 *   type                   语义类型：list 片单 | director 导演作品集 | quality 画质合集
 *                                    theme 主题合集 | awards 获奖片单 | ai AI 合集
 *   source                 创建方式：manual 手动 | rule 规则自动 | ai AI 推荐
 *   filter / sort          规则与排序（决定 items）
 *   items                  手动模式下的显式 id 列表（有 items 时优先于 filter）
 *   layout                 展示形态：rail 横向海报 | grid 小网格 | featured 入口大卡片
 *                                    shelf 专题展览（大海报 + 关联作品 + 简介）
 *                                    continue 继续观看（播放入口，带进度 / 集数 / 剩余）
 *   visible                是否在频道大厅出现（用户可隐藏）
 *
 * layout='featured' 的合集会在频道大厅聚成一条「精选合集」用大卡片展示——
 * 因为有些合集根本不是普通电影列表（导演专题 / 画质合集 / AI 主题合集）。
 * ------------------------------------------------------------- */

const COLLECTIONS = [
  /* ---- 电影 ---- */
  /* 继续观看不是普通片单：它本质是**播放入口**（进度 / 集数 / 剩余时间），
     所以有自己的 continue 形态，不参与等价海报轨道。 */
  { id: 'c_m_continue', name: '继续观看', subtitle: '从上次停下的地方接着看',
    type: 'list', source: 'rule', layout: 'continue', visible: true,
    filter: { kind: 'movie', progress: true } },
  { id: 'c_m_recent', name: '最近添加', subtitle: '刚入库的片子',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'movie' }, sort: 'added' },
  { id: 'c_m_scifi', name: '科幻电影', subtitle: '关于时间、空间与机器',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'movie', genres: ['科幻'] } },
  { id: 'c_m_comedy', name: '喜剧电影', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'movie', genres: ['喜剧'] } },
  { id: 'c_m_top', name: '高分电影', subtitle: '评分 8.4 以上，用网格摊开',
    type: 'list', source: 'rule', layout: 'grid', visible: true,
    filter: { kind: 'movie', ratingMin: 8.4 }, sort: 'rating' },
  { id: 'c_m_oscar', name: '奥斯卡获奖', subtitle: '手动收藏的获奖片单',
    type: 'awards', source: 'manual', layout: 'rail', visible: true,
    items: ['w06', 'w08', 'w10', 'w13'] },
  { id: 'c_m_fav', name: '我的收藏', subtitle: '你亲手标记的',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'movie', favorite: true } },
  { id: 'c_m_ai', name: 'JARVIS 推荐', subtitle: '看了你最近标记的作品',
    type: 'ai', source: 'ai', layout: 'rail', visible: true,
    items: ['w04', 'w07', 'w13', 'w12', 'w17'] },

  /* ---- 电影 · 专题展览（shelf：大海报 + 关联作品 + 简介，比 featured 更像"展览空间"） ---- */
  { id: 'c_m_feat_director', name: '诺兰作品集', subtitle: '时间线总是被折叠',
    type: 'director', source: 'manual', layout: 'shelf', visible: true,
    items: ['w03', 'w18', 'w19', 'w06', 'w11'] },

  /* ---- 电影 · 精选合集（featured：**入口**大卡片，不是普通海报列表） ---- */
  { id: 'c_m_feat_4k', name: '我的 4K 收藏', subtitle: '4K HDR / Dolby Vision',
    type: 'quality', source: 'rule', layout: 'featured', visible: true,
    filter: { quality: '4K HDR' } },
  { id: 'c_m_feat_rain', name: '雨夜观影', subtitle: '适合下雨天重看的电影',
    type: 'theme', source: 'ai', layout: 'featured', visible: true,
    items: ['w02', 'w05', 'w16', 's01', 'w08', 'w13'] },

  /* ---- 剧集 ---- */
  /* 正在追 = 剧集频道的「继续观看」：同样是播放入口，走 continue 形态 */
  { id: 'c_s_watching', name: '正在追', subtitle: '还没追完的',
    type: 'list', source: 'rule', layout: 'continue', visible: true,
    filter: { kind: 'series', progress: true } },
  { id: 'c_s_top', name: '高分剧集', subtitle: '评分 9.0 以上',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'series', ratingMin: 9.0 }, sort: 'rating' },
  { id: 'c_s_cn', name: '国产剧', subtitle: '',
    type: 'list', source: 'manual', layout: 'rail', visible: true, items: ['s01', 's02'] },
  { id: 'c_s_us', name: '美剧', subtitle: '',
    type: 'list', source: 'manual', layout: 'rail', visible: true, items: ['s03', 's04', 's05'] },
  { id: 'c_s_fav', name: '我的收藏', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'series', favorite: true } },

  /* ---- 纪录片 ---- */
  { id: 'c_d_nature', name: '自然纪录片', subtitle: '这颗星球最偏远的角落',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'documentary', genres: ['自然'] } },
  { id: 'c_d_science', name: '科学纪录片', subtitle: '',
    type: 'list', source: 'manual', layout: 'rail', visible: true, items: ['d03', 'd02'] },
  { id: 'c_d_fav', name: '我的收藏', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'documentary', favorite: true } },

  /* ---- 综艺 ---- */
  { id: 'c_v_hot', name: '热门综艺', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'variety' }, sort: 'rating' },
  { id: 'c_v_fav', name: '我的收藏', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'variety', favorite: true } },

  /* ---- 动漫 ---- */
  { id: 'c_a_continue', name: '继续观看', subtitle: '从上次停下的地方接着看',
    type: 'list', source: 'rule', layout: 'continue', visible: true,
    filter: { kind: 'anime', progress: true } },
  { id: 'c_a_top', name: '高分动漫', subtitle: '评分 8.8 以上',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'anime', ratingMin: 8.8 }, sort: 'rating' },
  { id: 'c_a_scifi', name: '科幻动漫', subtitle: '机械、意识与未来',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'anime', genres: ['科幻'] } },
  { id: 'c_a_fav', name: '我的收藏', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'anime', favorite: true } },

  /* ---- 其他（个人影像）---- */
  { id: 'c_o_recent', name: '最近添加', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'other' }, sort: 'added' },
  { id: 'c_o_fav', name: '我的收藏', subtitle: '',
    type: 'list', source: 'rule', layout: 'rail', visible: true,
    filter: { kind: 'other', favorite: true } },

];

/* ---------------------------------------------------------------
 * Section 模型（ADR-0005）—— 频道内的展示分组
 *
 *   Channel → Section → Collection → Work
 *
 * Section **只负责页面布局组织**：有名字、有顺序、可隐藏、可自定义。
 * 它**不持有任何作品**，不拥有 Hero / scope / 筛选器，也不是子频道或分类页。
 *
 *   id / name     标识与栏目名
 *   channel       所属频道 id（Section 归属频道，不跨频道复用）
 *   kind          'system' 默认栏目（不可删除、不可重命名，可隐藏/排序）
 *                 | 'custom' 用户自建（可创建/重命名/删除/排序）
 *   order         段内排序权重
 *   visible       是否在大厅渲染（隐藏后只在管理面板可见）
 *
 * 挂载方向：**由 Collection 持 `section`**（与 DB `collection.section_id` 同方向），
 * 频道与栏目的关系**不另存一份 `sections[]`** —— 由 SECTIONS 按 `channel` 派生，
 * 避免"两处都要加、一处忘了就不同步"。
 * ------------------------------------------------------------- */

const SECTIONS = [
  /* 电影：4 段 */
  { id: 's_m_watch',    channel: 'movie',       name: '继续观看',     kind: 'system', order: 1, visible: true },
  { id: 's_m_featured', channel: 'movie',       name: '精选',         kind: 'system', order: 2, visible: true },
  { id: 's_m_browse',   channel: 'movie',       name: '按类型浏览',   kind: 'system', order: 3, visible: true },
  { id: 's_m_mine',     channel: 'movie',       name: '我的电影',     kind: 'system', order: 4, visible: true },
  /* 剧集：3 段 */
  { id: 's_s_watch',    channel: 'series',      name: '继续追',       kind: 'system', order: 1, visible: true },
  { id: 's_s_browse',   channel: 'series',      name: '浏览',         kind: 'system', order: 2, visible: true },
  { id: 's_s_mine',     channel: 'series',      name: '我的剧集',     kind: 'system', order: 3, visible: true },
  /* 纪录片：2 段 */
  { id: 's_d_browse',   channel: 'documentary', name: '浏览',         kind: 'system', order: 1, visible: true },
  { id: 's_d_mine',     channel: 'documentary', name: '我的',         kind: 'system', order: 2, visible: true },
  /* 动漫：3 段 */
  { id: 's_a_watch',    channel: 'anime',       name: '继续观看',     kind: 'system', order: 1, visible: true },
  { id: 's_a_browse',   channel: 'anime',       name: '浏览',         kind: 'system', order: 2, visible: true },
  { id: 's_a_mine',     channel: 'anime',       name: '我的动漫',     kind: 'system', order: 3, visible: true },
  /* 综艺 / 其他：各 1 段（合集太少，不为了用新功能而造段落） */
  { id: 's_v_browse',   channel: 'variety',     name: '浏览',         kind: 'system', order: 1, visible: true },
  { id: 's_o_browse',   channel: 'other',       name: '浏览',         kind: 'system', order: 1, visible: true },
];

/* ★ 既有合集的一次性归类（SECTION_MODEL.md §7.2 映射表）
 * 这是**数据迁移**，不是模板：只影响现有 27 条合集，新建频道仍然默认为空（Q-n）。
 * 迁移终态要求**未归类条数 = 0**；未归类区只是运行时兜底。 */
const COLLECTION_SECTION = {
  c_m_continue: 's_m_watch', c_m_recent: 's_m_watch',
  c_m_feat_director: 's_m_featured', c_m_feat_4k: 's_m_featured', c_m_feat_rain: 's_m_featured',
  c_m_scifi: 's_m_browse', c_m_comedy: 's_m_browse', c_m_top: 's_m_browse',
  c_m_oscar: 's_m_mine', c_m_fav: 's_m_mine', c_m_ai: 's_m_mine',
  c_s_watching: 's_s_watch',
  c_s_top: 's_s_browse', c_s_cn: 's_s_browse', c_s_us: 's_s_browse',
  c_s_fav: 's_s_mine',
  c_d_nature: 's_d_browse', c_d_science: 's_d_browse',
  c_d_fav: 's_d_mine',
  c_a_continue: 's_a_watch',
  c_a_top: 's_a_browse', c_a_scifi: 's_a_browse',
  c_a_fav: 's_a_mine',
  c_v_hot: 's_v_browse', c_v_fav: 's_v_browse',
  c_o_recent: 's_o_browse', c_o_fav: 's_o_browse',
};
COLLECTIONS.forEach((c) => { if (!c.section) c.section = COLLECTION_SECTION[c.id] || null; });

/* ---------------------------------------------------------------
 * Channel 模型（v3）—— 配置驱动，一级导航由数据派生
 *
 *   id / name        标识与导航名
 *   kind             'system' 默认频道 | 'custom' 用户自建频道
 *   scope            频道"全部作品"的范围（完整库不带合集作用域时用它）
 *   hero             小 Hero 轮播的作品 id
 *   collections      本频道挂载的 Collection id
 *   moreLabel        底部「查看全部」文案
 *   order            导航与管理列表中的排序权重
 *   visible          是否出现在导航与大厅
 *   allLabel         完整库的标题（"所有电影"）；缺省为 "所有" + name
 *   theme            影院气氛主题：neutral | deep-space | warm | nature
 *                    **不是皮肤** —— 只影响环境灯颜色与 Hero 氛围的色相/饱和，
 *                    不换 UI、不改布局、不动字体
 *   atmosphere       空间氛围微调：{ lead } —— lead 指定哪个 Collection 开场（推荐顺序）
 *
 * 默认一级频道：首页（视图）+ 电影 / 剧集 / 纪录片 / 动漫 / 综艺 / 其他。
 * 用户自建频道只作为自定义空间，不污染默认导航。
 * ------------------------------------------------------------- */

const CHANNELS = [
  { id: 'movie', name: '电影', kind: 'system', order: 1, visible: true,
    theme: 'neutral', atmosphere: { lead: null }, allLabel: '所有电影',
    scope: { kind: 'movie' }, moreLabel: '查看全部电影',
    hero: ['w01', 'w02', 'w03', 'w13', 'w17'],
    collections: [
      'c_m_continue', 'c_m_recent',
      'c_m_feat_director', 'c_m_feat_4k', 'c_m_feat_rain',
      'c_m_scifi', 'c_m_comedy', 'c_m_top', 'c_m_oscar', 'c_m_fav', 'c_m_ai',
    ] },

  { id: 'series', name: '剧集', kind: 'system', order: 2, visible: true,
    theme: 'neutral', atmosphere: { lead: null }, allLabel: '所有剧集',
    scope: { kind: 'series' }, moreLabel: '查看全部剧集',
    hero: ['s01', 's02', 's03'],
    collections: ['c_s_watching', 'c_s_top', 'c_s_cn', 'c_s_us', 'c_s_fav'] },

  { id: 'documentary', name: '纪录片', kind: 'system', order: 3, visible: true,
    theme: 'nature', atmosphere: { lead: null }, allLabel: '所有纪录片',
    scope: { kind: 'documentary' }, moreLabel: '查看全部纪录片',
    hero: ['d01', 'd02', 'd03'],
    collections: ['c_d_nature', 'c_d_science', 'c_d_fav'] },

  { id: 'anime', name: '动漫', kind: 'system', order: 4, visible: true,
    theme: 'deep-space', atmosphere: { lead: null }, allLabel: '所有动漫',
    scope: { kind: 'anime' }, moreLabel: '查看全部动漫',
    hero: ['a03', 'a01', 'a02'],
    collections: ['c_a_continue', 'c_a_top', 'c_a_scifi', 'c_a_fav'] },

  { id: 'variety', name: '综艺', kind: 'system', order: 5, visible: true,
    theme: 'warm', atmosphere: { lead: null }, allLabel: '所有综艺',
    scope: { kind: 'variety' }, moreLabel: '查看全部综艺',
    hero: ['v01', 'v02'],
    collections: ['c_v_hot', 'c_v_fav'] },

  { id: 'other', name: '其他', kind: 'system', order: 6, visible: true,
    theme: 'neutral', atmosphere: { lead: null }, allLabel: '所有作品',
    scope: { kind: 'other' }, moreLabel: '查看全部',
    hero: ['o01', 'o02'],
    collections: ['c_o_recent', 'c_o_fav'] },
];

/* 一级导航 = 首页 + 所有 visible 的频道，按 order 排序。加频道不用动导航代码。 */
function visibleChannels() {
  return CHANNELS.filter((c) => c.visible !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
}
function navItems() {
  return [{ key: 'home', label: '首页' }].concat(
    visibleChannels().map((c) => ({ key: c.id, label: c.name }))
  );
}

/* ---- Section 派生（ADR-0005 §7.3）----
   原型侧不另存 channel.sections[]，统一从 SECTIONS 按 channel 派生，单一数据源。
   Step 4 接真实数据时，这三个函数换成 IPC 查询即可，调用方一行不改。 */

function sectionsOfChannel(ch) {
  if (!ch) return [];
  return SECTIONS.filter((s) => s.channel === ch.id)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
}
/* 可见栏目 + 段内合集（按 ch.collections 的顺序），隐藏的栏目不进大厅 */
function sectionGroups(ch) {
  const cols = (ch.collections || [])
    .map((id) => COLLECTIONS.find((c) => c.id === id))
    .filter(Boolean);
  return sectionsOfChannel(ch)
    .filter((s) => s.visible !== false)
    .map((s) => ({ section: s, collections: cols.filter((c) => c.section === s.id) }));
}
/* 未归类：属于该频道但没有栏目的合集。管理面板可见，大厅不渲染（D-013） */
function uncategorizedOf(ch) {
  return (ch.collections || [])
    .map((id) => COLLECTIONS.find((c) => c.id === id))
    .filter((c) => c && !c.section);
}

function matchFilter(w, f) {
  if (!f) return true;
  if (f.kind && w.kind !== f.kind) return false;
  if (f.quality && w.quality !== f.quality) return false;
  if (f.yearFrom && (w.year || 0) < f.yearFrom) return false;
  if (f.yearTo && (w.year || 0) > f.yearTo) return false;
  if (f.favorite && !w.favorite) return false;
  if (f.progress && !w.progress) return false;
  if (typeof f.ratingMin === 'number' && (w.rating || 0) < f.ratingMin) return false;
  /* 元数据维度统一走 metadataOf()：现在大多是空数组（不参与过滤），
     等 TMDB 把 countries / tags / people / studios / awards 填上，这里自动生效。 */
  const md = metadataOf(w);
  for (let i = 0; i < METADATA_KEYS.length; i++) {
    const k = METADATA_KEYS[i];
    const want = f[k];
    if (want && want.length && !want.some((v) => md[k].indexOf(v) >= 0)) return false;
  }
  return true;
}

function sortWorks(list, sort) {
  const out = list.slice();
  switch (sort) {
    case 'rating': return out.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    case 'year': return out.sort((a, b) => (b.year || 0) - (a.year || 0));
    case 'yearAsc': return out.sort((a, b) => (a.year || 0) - (b.year || 0));
    case 'title': return out.sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh'));
    case 'added': return out.reverse(); // 原型用录入顺序倒序代表"最近添加"
    default: return out;
  }
}

function collectionItems(c) {
  const list = (c.items && c.items.length)
    ? c.items.map((id) => WORKS.find((w) => w.id === id)).filter(Boolean)
    : WORKS.filter((w) => matchFilter(w, c.filter));
  return sortWorks(list, c.sort);
}

/* 画面主体位置标注。
 * 原型阶段是人工标注的假数据；真实实现里应由 Rust 侧对 Backdrop 做一次轻量显著性分析
 * （降采样 → 边缘/肤色/亮度权重 → 求质心）得出，写入 asset 表，而不是写死在作品上。
 *   subject = 'right'  → 主体在右 → 文字走黄金左侧
 *   subject = 'center' → 主体居中 → 文字走居中展映
 *   subject = 'left'   → 主体在左 → 只能走居中（右侧模式未实现）
 */
const SUBJECT_HINT = {
  w01: 'center', w02: 'right', w03: 'center', w04: 'left', w05: 'right',
  w06: 'right', w07: 'center', w08: 'left', w09: 'center', w10: 'right',
  w11: 'right', w12: 'center', w13: 'left', w14: 'center', w15: 'right',
  w16: 'center', w17: 'center', w18: 'right', w19: 'center',
  s01: 'right', s02: 'center', s03: 'left', s04: 'right',
  s05: 'center', d01: 'center', d02: 'right', d03: 'left',
  v01: 'right', v02: 'center', o01: 'center', o02: 'left',
};

const KIND_LABEL = {
  movie: '电影', series: '剧集', documentary: '纪录片', variety: '综艺', anime: '动漫', other: '其他',
};

/* ---------------------------------------------------------------
 * 媒体文件技术信息（Media File）—— 档案室 hover 的"技术信息"维度
 *
 * 真实架构里这不属于 work：同一部作品可以有多个版本（4K HDR 一份、1080p 一份），
 * 所以它归独立的「媒体文件」实体（分辨率 / HDR / 音轨 / 体积 / 文件名）。
 * 原型阶段只给部分作品示例数据；没有数据的作品，hover 面板自动省略对应行。
 * 解析一律走 mediaInfoOf()，不直接读 w.xxx —— 等真实文件表接上，调用方不用改。
 * ------------------------------------------------------------- */
const MEDIA_INFO_KEYS = ['resolution', 'hdr', 'audio', 'size', 'file'];

const MEDIA_FILES = {
  w01: { resolution: '4K', hdr: '杜比视界', audio: 'Dolby Atmos 7.1.4', size: '68.4 GB', file: 'Dune.2021.2160p.DV.Atmos.mkv' },
  w02: { resolution: '4K', hdr: 'HDR10', audio: 'DTS-HD MA 5.1', size: '54.2 GB', file: 'Blade.Runner.2049.2017.2160p.HDR.mkv' },
  w03: { resolution: '1080p', hdr: '', audio: 'DTS-HD MA 5.1', size: '18.7 GB', file: 'Interstellar.2014.1080p.BluRay.mkv' },
  w06: { resolution: '4K', hdr: 'HDR10', audio: 'DTS-HD MA 5.1', size: '72.1 GB', file: 'Oppenheimer.2023.2160p.HDR.mkv' },
  w17: { resolution: '4K', hdr: '杜比视界', audio: 'Dolby Atmos 7.1', size: '41.6 GB', file: 'Spider-Verse.2018.2160p.DV.mkv' },
  w18: { resolution: '4K', hdr: 'HDR10', audio: 'DTS-HD MA 5.1', size: '46.8 GB', file: 'Inception.2010.2160p.HDR.mkv' },
  s01: { resolution: '4K', hdr: 'HDR10', audio: 'AAC 2.0', size: '96.3 GB', file: 'The.Long.Season.S01.2160p.HDR/' },
};

/* 没有文件记录时，退回到 work 上已有的画质字段（至少能给出分辨率 / HDR 档位） */
function mediaInfoOf(w) {
  const m = MEDIA_FILES[w.id] || {};
  const q = String(w.quality || '');
  return {
    resolution: m.resolution || (q === '1080p' ? '1080p' : (q ? '4K' : '')),
    hdr: m.hdr || (q.indexOf('HDR') >= 0 ? 'HDR10' : ''),
    audio: m.audio || '',
    size: m.size || '',
    file: m.file || '',
  };
}

/* 影院状态摘要（设置浮层顶部的读数条）
 * 原型阶段：只有「媒体库」是真实读数（由 WORKS 派生），其余是尚未接入的占位。
 * Phase 2 起这些值由 Rust Core 经 IPC 推送（数据源连接态 / 刮削进度 / 播放器探测 / 上次同步时间），
 * 前端只负责显示，不自己编造状态。 */
const SYSTEM_STATUS = {
  sources: { value: '3 个数据源', note: '未连接', state: 'warn' },
  tmdb: { value: '未配置', note: '', state: 'warn' },
  player: { value: 'PotPlayer', note: '待接入', state: 'warn' },
  lastSync: null, // null = 尚未同步
};

/* ---------------------------------------------------------------
 * 程序化底图生成（离线回退用）
 * 用确定性随机 + 柔光色块 + 暗角 + 颗粒，做出"影片质感"的抽象底图
 * ------------------------------------------------------------- */

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/* ---- 环境灯取色：从画面像素里真实采样，而不是读写死的调色板 ----
 * 流程：降采样网格采样 → 按明度分桶（暗部/中间调）→ 按饱和度挑主辅强调色
 *      → 各自拉到目标明度（暗光/中调/强调），保证"照亮房间"而不是炫光
 */

function clamp255(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function tuneL(rgb, target) {
  const [r, g, b] = rgb;
  const cur = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (cur < 0.015) return rgb.slice();
  const k = Math.min(6, target / cur);
  return [clamp255(r * k), clamp255(g * k), clamp255(b * k)];
}

function toHex(rgb) {
  return '#' + rgb.map((v) => clamp255(v).toString(16).padStart(2, '0')).join('');
}

/* ---- 电影优先保护层（视觉冻结前的边界调整） ----
 * 采样色**绝不直接进 ambient**。中间必须经过：
 *   去饱和 → 压到目标明度 → 明度封顶
 * 目标：环境灯只"感知"颜色，不被用户直接注意到。
 * 判定：关闭影片画面只看环境层，应像影院墙面反光，而不是 RGB 氛围灯。 */

/* 去饱和：把每个通道朝自身灰度拉 */
function desat(rgb, amount) {
  const [r, g, b] = rgb;
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  return [r + (l - r) * amount, g + (l - g) * amount, b + (l - b) * amount];
}

/* 明度封顶：防止亮色海报把整个空间照泛白 */
function capLum(rgb, maxL) {
  const cur = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  if (cur <= maxL || cur < 0.01) return rgb.slice();
  const k = maxL / cur;
  return [rgb[0] * k, rgb[1] * k, rgb[2] * k];
}

const AMB_DESAT = 0.52;   // 去饱和强度（规格区间 40%–60%）
const AMB_TARGET = { base: 0.10, mid: 0.22, accent: 0.30, alt: 0.26 };
const AMB_CAP = 1.15;     // 明度上限 = 目标 × 1.15

/* 环境色管线：原始色 → 去饱和 → 压到目标明度 → 封顶 */
function toAmbient(rgb, target) {
  return toHex(capLum(tuneL(desat(rgb, AMB_DESAT), target), target * AMB_CAP));
}

function samplePalette(ctx, w, h) {
  const data = ctx.getImageData(0, 0, w, h).data;
  const step = Math.max(1, Math.round(Math.min(w, h) / 28));

  let dk = [0, 0, 0], dn = 0, md = [0, 0, 0], mn = 0;
  let best = null, bs = -1, alt = null, as = -1;
  let sum = 0, cnt = 0;

  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const mx = Math.max(r, g, b), mnc = Math.min(r, g, b);
      const l = (mx + mnc) / 510;
      const denom = (mx + mnc) > 255 ? (510 - mx - mnc) : (mx + mnc);
      const s = denom > 0 ? (mx - mnc) / denom : 0;

      sum += l; cnt++;

      if (l < 0.24) { dk[0] += r; dk[1] += g; dk[2] += b; dn++; }
      else if (l < 0.66) { md[0] += r; md[1] += g; md[2] += b; mn++; }

      const score = s * (0.35 + Math.min(l, 0.7));
      if (l > 0.14 && score > bs) { as = bs; alt = best; bs = score; best = [r, g, b]; }
      else if (l > 0.14 && score > as) { as = score; alt = [r, g, b]; }
    }
  }

  const base = dn ? [dk[0] / dn, dk[1] / dn, dk[2] / dn] : [12, 12, 14];
  const mid = mn ? [md[0] / mn, md[1] / mn, md[2] / mn] : base;
  const accent = best || mid;
  const accent2 = alt || accent;

  /* 整体平均明度：用于判断"画面本身很亮时环境灯要降级"，避免亮底上环境光失控 */
  const lum = cnt ? sum / cnt : 0.12;

  return {
    base: toAmbient(base, AMB_TARGET.base),
    mid: toAmbient(mid, AMB_TARGET.mid),
    accent: toAmbient(accent, AMB_TARGET.accent),
    alt: toAmbient(accent2, AMB_TARGET.alt),
    lum,
  };
}

const EXTRACTED = new Map();

function generateArtwork(seed, palette, w, h, outW, outH) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(hashStr(seed + w + 'x' + h));

  ctx.fillStyle = palette[0];
  ctx.fillRect(0, 0, w, h);

  const diag = Math.max(w, h);
  for (let i = 0; i < 7; i++) {
    const cx = rnd() * w;
    const cy = rnd() * h;
    const r = (0.25 + rnd() * 0.75) * diag;
    const color = palette[1 + (i % (palette.length - 1))];
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rgba(color, 0.16 + rnd() * 0.34));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  for (let i = 0; i < 2; i++) {
    const angle = (rnd() - 0.5) * 1.1;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(angle);
    const bw = diag * (0.15 + rnd() * 0.3);
    const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    g.addColorStop(0, rgba(palette[palette.length - 1], 0));
    g.addColorStop(0.5, rgba(palette[palette.length - 1], 0.13 + rnd() * 0.12));
    g.addColorStop(1, rgba(palette[palette.length - 1], 0));
    ctx.fillStyle = g;
    ctx.fillRect(-bw / 2, -diag, bw, diag * 2);
    ctx.restore();
  }

  const vg = ctx.createRadialGradient(w / 2, h * 0.44, diag * 0.16, w / 2, h * 0.5, diag * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);

  const grainCount = Math.round((w * h) / 900);
  for (let i = 0; i < grainCount; i++) {
    const x = rnd() * w, y = rnd() * h;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 1, 1);
  }

  EXTRACTED.set(seed, samplePalette(ctx, w, h));

  /* 目标输出尺寸可以与作画尺寸不同：作画始终按 w×h（保证随机种子与构图不变），
     再整体缩到 outW×outH。缩小只是少几行像素，构图/取色/裁剪一模一样。 */
  if (outW && outH && (outW !== w || outH !== h)) {
    const dst = document.createElement('canvas');
    dst.width = outW; dst.height = outH;
    dst.getContext('2d').drawImage(canvas, 0, 0, outW, outH);
    return dst.toDataURL('image/jpeg', 0.84);
  }
  return canvas.toDataURL('image/jpeg', 0.84);
}

/* ---------------------------------------------------------------
 * 图片地址解析
 * ------------------------------------------------------------- */

const _cache = new Map();

/* ---------------------------------------------------------------
 * 图片加载优先级系统
 *
 * 三档用途 × 三种策略。全部保持原始宽高比 —— 换尺寸只换像素数，不换裁剪区域
 * （实测：同 seed 同比例、不同尺寸 = 同一张照片；换比例才会换裁剪）。
 *
 *  - `gen`  作画/原始尺寸（离线程序化底图按它播种，保证构图不变）
 *  - `out`  真正下载/输出的尺寸
 *  - `prio` fetchpriority：hero=high（抢在一切之前）→ poster=auto（视口内即来）
 *           → thumb=low（绝不和上面两档抢连接）
 *  - `load` loading：Hero 必须立刻到（eager）；其余交给浏览器按视口调度
 *
 * 为什么 far 可以喂低分辨率：它下游是 blur(38–64px)，模糊半径远大于像素尺度，
 * 缩小后的上采样痕迹会被整个吃进模糊里 —— 但省下的是实打实的解码内存
 * （1600×900 ≈ 5.8MB/张 → 800×450 ≈ 1.4MB/张，10 层就是 ~43MB）。
 * ------------------------------------------------------------- */
const IMG_TIERS = {
  heroFar:  { gen: [1600, 900], out: [800, 450],   prio: 'high', load: 'eager' },
  heroNear: { gen: [1600, 900], out: [1600, 900],  prio: 'high', load: 'eager' },
  /* 频道大厅的 16:9 银幕：清晰图，但显示只有 ~533px 宽（放大 1.10 倍后 ~586） */
  chan:     { gen: [1600, 900], out: [1280, 720],  prio: 'high', load: 'eager' },
  poster:   { gen: [400, 600],  out: [400, 600],   prio: 'auto', load: 'lazy'  },
  thumb:    { gen: [400, 600],  out: [320, 480],   prio: 'low',  load: 'lazy'  },
  still:    { gen: [480, 270],  out: [480, 270],   prio: 'auto', load: 'lazy'  },
};

function tierOf(key) { return IMG_TIERS[key] || IMG_TIERS.poster; }

/* 供渲染层直接取属性：<img ... ${imgAttrs('poster')}> */
function imgAttrs(key) {
  const t = tierOf(key);
  return `loading="${t.load}" decoding="async" fetchpriority="${t.prio}"`;
}

function picUrl(seed, w, h, palette, tier) {
  const o = tier ? tier.out : [w, h];
  const rw = o[0], rh = o[1];
  const key = `${seed}:${rw}x${rh}`;
  if (_cache.has(key)) return _cache.get(key);
  let url;
  if (USE_PHOTOS) {
    url = `https://picsum.photos/seed/${encodeURIComponent(seed)}/${rw}/${rh}`;
  } else {
    /* 按 gen（canonical）作画，按 out 输出 —— 构图与原来一致 */
    url = generateArtwork(seed, palette, w, h, rw, rh);
  }
  _cache.set(key, url);
  return url;
}

/* ---------------------------------------------------------------
 * URL 解析器（兼容层）
 *
 * 现在**唯一的取图入口是 `window.Artwork.getArtwork()`**（见 artwork.js）。
 * 下面这三个函数只是给遗留调用点留的薄壳：把旧的"档位名"映射成新的"槽位名"，
 * 再委托给资源层。新代码不要再直接调它们。
 * ------------------------------------------------------------- */
const TIER_SLOT = {
  poster: 'rail', thumb: 'thumb', heroFar: 'heroFar',
  heroNear: 'heroNear', chan: 'chan', still: 'still',
};

function artUrl(work, type, tier, w, h, legacySeed) {
  if (window.Artwork) return window.Artwork.url(work, type, TIER_SLOT[tier] || 'rail');
  /* Artwork 未加载时的最后兜底（不应发生：artwork.js 在 app.js 之前） */
  return picUrl(legacySeed, w, h, work.palette, tierOf(tier));
}

function posterUrl(work, tier) {
  return artUrl(work, 'poster', tier || 'poster', 400, 600, work.id + '-poster');
}

function backdropUrl(work, tier) {
  return artUrl(work, 'backdrop', tier || 'heroNear', 1600, 900, work.id + '-backdrop');
}

function stillUrl(work, tier) {
  return artUrl(work, 'still', tier || 'still', 480, 270, work.id + '-still');
}

/* 在线图片可用性探测：超时或失败则回退到程序化底图 */
let USE_PHOTOS = false;

function probePhotos() {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => { USE_PHOTOS = false; resolve(); }, 2600);
    img.onload = () => { clearTimeout(timer); USE_PHOTOS = true; resolve(); };
    img.onerror = () => { clearTimeout(timer); USE_PHOTOS = false; resolve(); };
    img.src = 'https://picsum.photos/seed/myc-probe/80/80';
  });
}

/* ===============================================================
 * P9 Step 4 · S1 —— 真实数据兼容层
 *
 * 目标：**mock 出口保持原签名，内部优先读 `window.UI_DATA`**
 * （`tools/ui_bridge.mjs` 在构建期由 `service/adapter.ts` 生成，见 `prototype/data/ui.js`）。
 *
 * 三条裁决（不可推翻）：
 *   B11  `MOCK.WORKS` 指向真实数据 —— 它是**兼容壳**，不是新数据源；
 *        mock 数据容器一个都不删，写路径语义一行不改。
 *   B12  `Palette` 对象**只能存在于 adapter/L5 内部**；本层负责把
 *        `{base,mid,accent,alt,lum}` 折成 `string[]`，
 *        让 `app.js` / `artwork.js` 永远只看到 `string[]`。
 *   Q3   只补真实断裂点，不做大规模防御式改造。
 *
 * 管理面板 / Jarvis / 视觉原语（generateArtwork · IMG_TIERS · 图片探测）
 * 一律**继续走 mock** —— 本轮只读真实数据，不进写路径（Q5 / Q6）。
 *
 * `UI_DATA` 缺失（桥没生成 / 直接打开旧页面）时，全部退回原有 mock 行为。
 * ============================================================= */

/* ★ 别用 `const UI_DATA`：classic script 的顶层 const 会进入全局词法环境，
     把 `window.UI_DATA` 这个属性**遮蔽掉**（TDZ 直接抛错）。命名必须错开。 */
const UIDATA = (typeof window !== 'undefined' && window.UI_DATA) || null;

/* ---- B12：`Palette` 对象 → `string[]` ----
   `artwork.js` 直接按 `palette[0]` / `palette[1 + i % (len - 1)]` / `palette[len - 1]` 取色，
   `paletteFor()` 也按 `p[0..2]` 读 —— 形状必须是数组，否则整屏取色全崩。 */
function paletteArrayOf(w) {
  const p = w && w.palette;
  if (Array.isArray(p)) return p;
  if (p && typeof p === 'object') {
    const base = p.base || '#101014';
    const mid = p.mid || base;
    const accent = p.accent || mid;
    return [base, mid, accent, p.alt || accent];
  }
  /* 无 provider 时的稳定回退：与 L5 `artworkPaletteOf()` 同算法（FNV-1a → HSL）。
     同一个 id 恒得同一组颜色 —— 刷新后 Hero 不会换脸。 */
  const h = hashStr(String((w && w.id) || ''));
  const hue = h % 360;
  return [hslHex(hue, 0.42, 0.13), hslHex((hue + 28) % 360, 0.52, 0.42), hslHex((hue + 190) % 360, 0.38, 0.62)];
}

/* HSL → #rrggbb（只给上面的回退路径用） */
function hslHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = l - c / 2;
  const t = (v) => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0');
  return '#' + t(r) + t(g) + t(b);
}

/* ★ 归一化缓存：按 id 记忆，保证 `WORKS[i]` 与 `getWork(id)` 拿到**同一个对象**。
   否则同一部作品会有两份，`dataset` 比对 / hover 态 / 缓存键全部失效。
   ★ R-2：**按来源分区** —— mock 基线（`palette` 为 `Palette` 对象）与真实数据
   （`palette` 无 provider）**各用一张表、互不顶替**；同表内仍按 id 记忆
   ⇒ 「按 id 记忆 ⇒ identity 稳定」的语义**不变**，只消除跨命名空间的缓存复用。
   背景：`WORKS[i]`/`getWork(id)` 的 id 空间与真实库**完全重叠**（都是 `movie:1…N`），
   若共用一张表，加载期预灌的 mock 条目会把同号真实作品顶回 mock（KI-T3-WORK-NORM-001）。 */
const WORK_NORM = new Map();        /* 基线桶：`Palette` 对象来源（mock / UI 原型条目） */
const WORK_NORM_REAL = new Map();   /* ★ R-2 真实桶：`palette` 无 provider 的真实扫描产物 */

/* ★ R-2：来源分桶判据 —— `palette` 为 `Palette` 对象 ⇒ 基线桶；否则（`null` / 缺失）⇒ 真实桶。
   ⚠ 已归一化的 `string[]` 在 `normWork` 最前面短路，**不会**走到这里。 */
function normBucket(w) {
  const p = w && w.palette;
  return (p && typeof p === 'object' && !Array.isArray(p)) ? WORK_NORM : WORK_NORM_REAL;
}

function normWork(w) {
  if (!w || Array.isArray(w.palette)) return w;   /* 已是 UI contract（已归一化） */
  const bucket = normBucket(w);                   /* ★ R-2：按来源选桶，不跨来源复用 */
  const hit = bucket.get(w.id);
  if (hit) return hit;
  const out = Object.assign({}, w, { palette: paletteArrayOf(w) });
  bucket.set(w.id, out);
  return out;
}
function normWorks(list) { return (list || []).map(normWork); }
function normColl(c) { return c ? Object.assign({}, c, { items: normWorks(c.items) }) : c; }

/* B11：`MOCK.WORKS` = 真实作品表（只读视图）。
   原 `WORKS` 容器**保留不动** —— Jarvis 示例、SUBJECT_HINT 回连都要用它。 */
const WORKS_VIEW = UIDATA ? normWorks(UIDATA.allWorks) : WORKS;

/* 专辑：真实数据里 `works` 是 UiWork[]，这里折回 id[] ——
   `albumCard()` 走 `MOCK.getWork(id)`，旧契约必须是 id 数组。 */
const ALBUMS_VIEW = UIDATA
  ? UIDATA.albums.map((a) => Object.assign({}, a, { works: a.works.map((w) => w.id) }))
  : ALBUMS;

/* =============================================================
 * ★ S-4-B（授权 §21.11.4 · `B-7`）：**频道 / 合集派生视图**
 *
 * 出口唯一数据源。分流规则 = 「**展示读真实化**（`E-1`）＋ **管理写保持 mock**
 * 运行态语义（`E-2`/`W-3`）」，落到**字段级**：
 *
 *  · **展示域字段**（`id`/`name`/`kind`/`theme`/`allLabel`/`moreLabel`/`visible`/`order`）
 *    取自真实快照 —— `UIDATA.managementChannels`（**全量**，含隐藏）为清单，
 *    单条以 `UIDATA.channelById[id]` 为基底（§21.11.4「`channel(id)` 读 `channelById`」）。
 *  · **管理域辅助字段**（`collections`）按 id 从原 mock `CHANNELS` **继承** ——
 *    栏目管理面板 `sectionCandidates()` 用 `ch.collections` 的 id 去查
 *    `MOCK.collection(id)`，而 `MOCK.SECTIONS` 依 `X-1` 处置 (a) **保持 mock**
 *    ⇒ 两侧 id 空间必须同为 mock，否则「可加入合集」候选列表错乱（触 `E-2`/`W-3`）。
 *    ★ 该字段**只被管理域消费**，展示域（`channelData`）不读它。
 *
 * ★★ 接线陷阱（§21.11.4 ＋ 本轮取证 `X-3`）：`channels()` 的**原语义 = 全量**
 *   （含 `visible:false`），而 `UI_DATA.channels`（=`A.visibleChannels`）与
 *   `UI_DATA.channelById`（由 `visibleChannels` 构造，`ui_bridge.mjs:325`）
 *   **都只含可见频道** ⇒ 清单必须取 `managementChannels`，⛔ 否则语义收窄。
 *
 * ★ `visible` 归一化为**布尔**（真实来源是 `1/0`）；`order` 由 `sortOrder` 补齐
 *   （`app.js` 的 `reorderChannels()` 写的是 `.order`）。
 * ★★ 身份恒定（`S4B-7`）：本数组与其中每个频道对象**只建一次**，出口始终返回
 *   同一引用（`R-2` 中 `WORKS`/`ALBUMS` 同型）。★ 对象是**副本** ⇒ 管理面板的
 *   原地改只落在副本上，`window.UI_DATA` 原始对象**不被污染**（`S4B-8`/`M-2`）。
 * ============================================================= */
const MOCK_CHANNEL_BY_ID = new Map(CHANNELS.map((c) => [c.id, c]));

function normChannelView(c) {
  const base = (UIDATA.channelById && UIDATA.channelById[c.id]) || c;
  const mock = MOCK_CHANNEL_BY_ID.get(c.id);
  const vis = base.visible;
  return Object.assign({}, base, {
    visible: (vis !== false && vis !== 0),
    order: (base.sortOrder != null) ? base.sortOrder : ((base.order != null) ? base.order : 0),
    collections: (mock && Array.isArray(mock.collections)) ? mock.collections.slice() : [],
  });
}

const CHANNELS_VIEW = UIDATA
  ? (UIDATA.managementChannels || []).map(normChannelView)
  : CHANNELS;

/* ★★ 查表**必须**用 `CHANNELS_VIEW.find()`，⛔ **不可**用 `Map` 索引 ——
   `Map` 建一次就不随 `splice()` 更新 ⇒ `deleteChannel()` 删掉频道后
   `MOCK.channel(id)` 仍会返回**已删除**的对象，偏离改前语义（`W-3`）。
   改前实现即 `CHANNELS.find(...)`，此处保持同法。 */

/* `visibleChannels()` 的派生版：**与今日同法**（滤隐藏 ＋ 按 `order` 升序），
   只把数据源换成派生视图。⇒ `reorderChannels()` 写的 `order` 即刻生效（`E-2`）；
   ⛔ 若直读 `UIDATA.channels`（另一份副本），重排后管理器列表不会更新 ⇒ 行为退化。 */
function visibleChannelsView() {
  return CHANNELS_VIEW
    .filter((c) => c.visible !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
}

/* ★ S-4-B（`B-7`）：**合集派生视图** —— `MOCK.COLLECTIONS` 的出口视图。
   来源 = 真实快照中出现的全部合集（`channelData[*].collections` ∪ `collectionItemsById`），
   按 id 去重；`items` 统一走 `normWorks` 归一化（`B12`）。
   ⚠ `MOCK.collection(id)` **不在** §21.11.4 改动面内 ⇒ 保持读原 mock `COLLECTIONS`
     （`X-1` 处置 (a) 的管理域 id 空间一致性要求，见上）。本视图**无消费点**。 */
const COLLECTIONS_VIEW = UIDATA ? (() => {
  const byId = new Map();
  const cd = UIDATA.channelData || {};
  Object.keys(cd).forEach((k) => {
    (cd[k].collections || []).forEach((c) => { if (c && c.id && !byId.has(c.id)) byId.set(c.id, c); });
  });
  const cb = UIDATA.collectionItemsById || {};
  Object.keys(cb).forEach((id) => { if (!byId.has(id)) byId.set(id, cb[id]); });
  return Array.from(byId.values()).map((c) => Object.assign({}, c, { items: normWorks(c.items) }));
})() : COLLECTIONS;

/* 技术信息：字节数 → 体积串，档位缩写 → 展示串（旧 contract 就是"能直接显示"） */
const RES_LABEL = { sd: 'SD', hd: '720p', fhd: '1080p', uhd: '4K', '4k': '4K', '8k': '8K', '1080p': '1080p', '720p': '720p' };
const HDR_LABEL = { hdr10: 'HDR10', hdr10plus: 'HDR10+', hlg: 'HLG', dv: '杜比视界', dolby_vision: '杜比视界' };

function fmtBytes(n) {
  if (!n) return '';
  const gb = n / 1073741824;
  return gb >= 1 ? gb.toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB';
}
function mediaInfoView(w) {
  const m = UIDATA ? UIDATA.mediaInfoById[w.id] : null;
  if (!m) return { resolution: '', hdr: '', audio: '', size: '', file: '' };
  return {
    resolution: RES_LABEL[m.resolution] || (m.resolution ? String(m.resolution).toUpperCase() : ''),
    hdr: HDR_LABEL[m.hdr] || (m.hdr ? String(m.hdr).toUpperCase() : ''),
    audio: m.audio || '',
    size: fmtBytes(m.size),
    file: m.file || '',
  };
}

/* 主体构图：真实数据里没有 subject 字段（要等 Rust 侧做显著性分析）。
   S1 期间用**片名**回连 mock 的 SUBJECT_HINT，避免 11 张 Hero 全部退化成 center。
   等真数据补上 subject，删掉这张回连表即可。 */
const SUBJECT_BY_TITLE = (() => {
  const m = new Map();
  WORKS.forEach((w) => { const s = SUBJECT_HINT[w.id]; if (s) m.set(w.title, s); });
  return m;
})();

function subjectOfWork(w) {
  return SUBJECT_HINT[w.id] || SUBJECT_BY_TITLE.get(w.title) || 'center';
}

window.MOCK = {
  /* ---- 真实数据优先；桥不存在时退回 mock（下面每个出口各自处理） ---- */
  navItems: () => {
    if (!UIDATA) return navItems();
    const base = Array.isArray(UIDATA.navItems) ? UIDATA.navItems.slice() : [{ key: 'home', label: '首页' }];
    const seen = new Set(base.map((item) => item.key));
    visibleChannelsView().forEach((c) => { if (!seen.has(c.id)) base.push({ key: c.id, label: c.name }); });
    return base;
  },
  /* B11：作品表只读视图（palette 已按 B12 折成 string[]） */
  /* ★ R-2（`R2-8` 子项 B · 快照 4 键 getter 化 · 用户签认**同批**）：
     改为**惰性 getter**。★ 返回值身份恒定（每次返回**同一个** `WORKS_VIEW` / `ALBUMS_VIEW`
     数组）—— 消费点对「数组常量」的瞬时读语义**不变**，⛔ 不得每次新造数组。 */
  get WORKS() { return WORKS_VIEW; },
  get ALBUMS() { return ALBUMS_VIEW; },
  get KIND_LABEL() { return UIDATA ? UIDATA.KIND_LABEL : KIND_LABEL; },
  get SYSTEM_STATUS() { return UIDATA ? UIDATA.SYSTEM_STATUS : SYSTEM_STATUS; },
  MEDIA_INFO_KEYS, MEDIA_FILES,
  posterUrl, backdropUrl, stillUrl, probePhotos,
  IMG_TIERS, imgAttrs,
  /* ---- 供 ArtworkService（artwork.js）调用的原语 ---- */
  generateArtwork,          /* 程序化底图：按 gen 尺寸作画、按 out 输出 */
  photosEnabled: () => USE_PHOTOS,   /* 在线图源是否可用 */
  /* 图片加载失败时的兜底：直接用离线那套程序化底图。
     CSS 背景图失败就是永久空白，<img> 可以换一个源重试。 */
  fallbackUrl: (seed, w, h, palette) => generateArtwork(seed, palette, w, h),
  /* 真实数据优先；查不到（比如 Jarvis 还在用 mock 作品）时退回原 mock 容器 ——
     避免 `getWork()` 返回 null 后调用方直接读 `.title` 抛错（Q3 真实断裂点）。 */
  getWork: (id) => (UIDATA
    /* ★ R-2：**真实桶优先**。真实 id 与 mock 基线**同号**（`movie:1…7`），若先查基线桶
       就会被顶回 mock（`KI-T3-WORK-NORM-001`）。真实桶由 `heroWorks`/`continueWorks`/
       `channelData`/`scopeWorks`/`collectionItems` 在归一化时写入 ⇒ `getWork(id)` 与
       网格渲染所用的**是同一对象** ⇒ `app.js:1230` 的活引用写（`w.favorite`）成立。 */
    ? (WORK_NORM_REAL.get(id) || normWork(UIDATA.workById[id]) || WORK_NORM.get(id) || WORKS.find((w) => w.id === id) || null)
    : WORKS.find((w) => w.id === id) || null),
  heroWorks: () => (UIDATA ? normWorks(UIDATA.heroWorks) : WORKS.filter((w) => w.hero)),
  continueWorks: () => (UIDATA ? normWorks(UIDATA.continueWorks) : WORKS.filter((w) => w.progress)),
  homeWorks: () => (UIDATA ? normWorks(UIDATA.homeWorks) : []),
  favoriteWorks: () => WORKS_VIEW.filter((w) => w.favorite),
  recentWorks: () => WORKS_VIEW.filter((w) => w.year >= 2022).slice(0, 10),
  topWorks: () => WORKS_VIEW.filter((w) => w.rating).sort((a, b) => b.rating - a.rating).slice(0, 10),
  byKind: (kind) => (UIDATA ? normWorks(UIDATA.allWorks.filter((w) => w.kind === kind)) : WORKS.filter((w) => w.kind === kind)),

  /* ---- 频道大厅 / 完整库 ---- */
  /* ★ S-4-B（§21.11.4 · `B-8`）：`COLLECTIONS` / `CHANNELS` 由**直接引用**改为
     **惰性 getter**，返回派生视图（`R-2` 中 `WORKS`/`ALBUMS` 同型手法）。
     ★ getter ⇒ 每次返回**同一个**数组引用 ⇒ 身份恒定（`S4B-7`）；
       且管理面板的原地改（`splice`/`push`/改字段）只落在**副本**上（`S4B-8`）。
     ⛔ `SECTIONS` 仍为**静态常量** —— `X-1` 处置 (a)：管理域全量载体，`UI_DATA` 只有
        「可见且非空」栏目 ⇒ 隐藏/空栏目不可恢复，接了就丢（触 `W-3`）。 */
  get COLLECTIONS() { return COLLECTIONS_VIEW; },
  get CHANNELS() { return CHANNELS_VIEW; },
  METADATA_KEYS, SECTIONS,
  metadataOf,
  mediaInfoOf: (w) => (UIDATA ? mediaInfoView(w) : mediaInfoOf(w)),
  /* 零消费出口；★ 映 `managementChannels`（**全量**）而非 `UI_DATA.channels`（仅可见）。 */
  channels: () => (UIDATA ? CHANNELS_VIEW : CHANNELS),
  /* ★ 由派生视图过滤可见 ⇒ 与 `UIDATA.channels` 同内容，但重排改动可见（`E-2`）。 */
  visibleChannels: () => (UIDATA ? visibleChannelsView() : visibleChannels()),
  /* ★ 基底 = `channelById[id]`（§21.11.4），但**清单取 `managementChannels`**（`X-3`：
     `channelById` 只含可见频道）⇒ 隐藏频道同样可解析；★ 返回派生对象 ⇒
     `renameChannel()` 的原地写落在副本上；★ 查表走 `find`（见上方 ★★）。 */
  channel: (id) => (UIDATA
    ? (CHANNELS_VIEW.find((c) => c.id === id) || null)
    : (CHANNELS.find((c) => c.id === id) || null)),
  /* ⚠ **不在** §21.11.4 改动面内 ⇒ 保持读原 mock `COLLECTIONS`（管理域 id 空间一致）。 */
  collection: (id) => COLLECTIONS.find((c) => c.id === id) || null,
  /* ---- Section 派生（只读；改写在 app.js 的栏目管理里，与频道管理同一手法）----
     ⚠ `X-1` 处置 (a)：本组**保持现状** —— 大厅展示侧已由 `channelData` 承担（已接），
        管理域须见隐藏/空栏目 ⇒ 不可改接 `UI_DATA`。 */
  sectionsOfChannel, sectionGroups, uncategorizedOf,
  section: (id) => SECTIONS.find((s) => s.id === id) || null,
  /* 某合集当前所属的**频道**（用于"不能跨频道移动合集"的校验） */
  channelOfCollection: (cid) => (UIDATA ? CHANNELS_VIEW : CHANNELS)
    .find((c) => (c.collections || []).indexOf(cid) >= 0) || null,
  channelData: (key) => {
    /* S1：大厅是**只读**视图，直接用 L5 产物。
       ChannelData 七字段（id/name/theme/moreLabel/heroItems/sections/collections）
       正好覆盖 app.js 的全部读取点；只补一层 palette 归一化（B12）。 */
    if (UIDATA) {
      const cd = UIDATA.channelData[key];
      /* 管理面板创建的自定义频道先存在原型内存中，真实快照尚未刷新时
         继续走下面的 mock 派生逻辑，避免新频道被 UI_DATA 的旧快照吞掉。 */
      if (!cd) {
        /* fall through to the in-memory channel model */
      } else {
      return Object.assign({}, cd, {
        heroItems: normWorks(cd.heroItems),
        collections: cd.collections.map(normColl),
        sections: cd.sections.map((g) => ({ section: g.section, collections: g.collections.map(normColl) })),
      });
      }
    }
    const ch = (UIDATA ? CHANNELS_VIEW : CHANNELS).find((c) => c.id === key);
    if (!ch) return null;
    /* 合集解析：滤掉隐藏 → 解析条目 → 丢掉空合集（原型里没内容就不占位） */
    const resolve = (list) => list
      .filter((c) => c && c.visible !== false)
      .map((c) => Object.assign({}, c, { items: collectionItems(c) }))
      .filter((c) => c.items.length > 0);
    const collections = resolve(
      ch.collections.map((id) => COLLECTIONS.find((c) => c.id === id)).filter(Boolean)
    );
    /* Section 分组（ADR-0005 §6.1）：可见栏目 + 段内已解析的合集。
       空栏目**整段不渲染**（含标题，§6.3）；未归类内容不进大厅（D-013）。 */
    const sections = sectionGroups(ch)
      .map((g) => ({ section: g.section, collections: resolve(g.collections) }))
      .filter((g) => g.collections.length > 0);
    const mediaKind = ch.scope && ch.scope.kind ? ch.scope.kind : ch.id;
    return {
      id: ch.id, key: ch.id, name: ch.name, label: ch.name,
      kind: mediaKind,
      createdBy: ch.kind === 'custom' ? 'user' : 'system',
      theme: ch.theme || 'neutral',
      atmosphere: ch.atmosphere || {},
      allLabel: ch.allLabel || ('所有' + ch.name),
      moreLabel: ch.moreLabel || ('查看全部' + ch.name),
      scope: ch.scope || { kind: mediaKind },
      heroItems: ch.hero.map((id) => WORKS.find((w) => w.id === id)).filter(Boolean),
      collections,
      sections,        /* ★ ADR-0005：大厅按栏目分组渲染；为空则退化为扁平平铺 */
      /* featured 仍保留大卡片形态，但聚合范围改为**段内**（§7.4）；
         其余按 layout 分派 rail / grid */
      featured: collections.filter((c) => c.layout === 'featured'),
      body: collections.filter((c) => c.layout !== 'featured'),
    };
  },
  /* 频道"全部作品"范围：完整库不带合集作用域时用它 */
  scopeWorks: (key) => {
    if (UIDATA && UIDATA.scopeWorks[key]) return normWorks(UIDATA.scopeWorks[key]);
    const ch = (UIDATA ? CHANNELS_VIEW : CHANNELS).find((c) => c.id === key);
    if (!ch) return [];
    return WORKS.filter((w) => matchFilter(w, ch.scope || { kind: ch.id }));
  },
  collectionItems: (id) => {
    if (UIDATA) {
      const c = UIDATA.collectionItemsById[id];
      return c ? Object.assign({}, c, { items: normWorks(c.items) }) : null;
    }
    const c = COLLECTIONS.find((x) => x.id === id);
    return c ? Object.assign({}, c, { items: collectionItems(c) }) : null;
  },
  genresOf: (list) => Array.from(new Set(list.flatMap((w) => w.genres || []))),
  subjectOf: subjectOfWork,
  /* 文字永远落在主体的对侧：主体在右→文字左偏，主体在左→文字右偏，主体居中→居中 */
  layoutFor: (w) => {
    const s = subjectOfWork(w);
    if (s === 'right') return 'left';
    if (s === 'left') return 'right';
    return 'center';
  },
  /* 优先用从画面像素里采出来的色；远程图拿不到像素时回退到作品声明的调色板。
     两条路径都经过 toAmbient（去饱和 + 压明度 + 封顶）——保护层不因取色来源而绕过。 */
  paletteFor: (w) => EXTRACTED.get(w.id + '-backdrop') || (() => {
    const p = w.palette;
    const baseRgb = hexToRgb(p[0]);
    return {
      base: toAmbient(baseRgb, AMB_TARGET.base),
      mid: toAmbient(hexToRgb(p[1]), AMB_TARGET.mid),
      accent: toAmbient(hexToRgb(p[2] || p[1]), AMB_TARGET.accent),
      alt: toAmbient(hexToRgb(p[1]), AMB_TARGET.alt),
      lum: (0.299 * baseRgb[0] + 0.587 * baseRgb[1] + 0.114 * baseRgb[2]) / 255,
    };
  })(),
  jarvisPicks: () => JARVIS_PICKS.map((p) => ({ work: WORKS.find((w) => w.id === p.id), reason: p.reason })).filter((p) => p.work),
  jarvisLine: () => '看了你最近标记的作品，这八部应该对得上你的口味',
};
