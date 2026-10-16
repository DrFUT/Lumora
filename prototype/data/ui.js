/* ★ 自动生成，请勿手改 —— 由 `tools/ui_bridge.mjs` 产出。
 * 改数据请改 `prototype/mock.js` 或 DB，然后重跑：
 *   node --experimental-strip-types --experimental-sqlite tools/ui_bridge.mjs
 *
 * ★ 为什么是 .js 不是 .json：prototype 是 file:// 环境，fetch('x.json') 会被 origin null 拦掉。
 */
window.UI_DATA = {
  "meta": {
    "generatedAt": "2026-10-11T08:51:29.899Z",
    "source": "tools/ui_bridge.mjs · prototype/mock.js → in-memory DB → service/adapter.ts",
    "contract": "P9 Step 4 · L5 UI Contract",
    "note": "构建期快照。改了 mock.js 或 DB 后需重跑本脚本。"
  },
  "KIND_LABEL": {
    "movie": "电影",
    "series": "剧集",
    "documentary": "纪录片",
    "anime": "动漫",
    "variety": "综艺",
    "homevideo": "家庭影像",
    "other": "其他"
  },
  "SYSTEM_STATUS": {
    "sources": {
      "value": "3 个数据源",
      "note": "未连接",
      "state": "warn"
    },
    "tmdb": {
      "value": "未配置",
      "note": "",
      "state": "warn"
    },
    "player": {
      "value": "PotPlayer",
      "note": "待接入",
      "state": "warn"
    },
    "lastSync": null
  },
  "navItems": [
    {
      "key": "home",
      "label": "首页"
    },
    {
      "key": "movie",
      "label": "电影"
    },
    {
      "key": "series",
      "label": "剧集"
    },
    {
      "key": "documentary",
      "label": "纪录片"
    },
    {
      "key": "anime",
      "label": "动漫"
    },
    {
      "key": "variety",
      "label": "综艺"
    },
    {
      "key": "other",
      "label": "其他"
    }
  ],
  "channels": [
    {
      "id": "movie",
      "name": "电影",
      "kind": "system",
      "allLabel": "所有电影",
      "theme": "neutral",
      "moreLabel": "查看全部电影",
      "visible": 1,
      "sortOrder": 1
    },
    {
      "id": "series",
      "name": "剧集",
      "kind": "system",
      "allLabel": "所有剧集",
      "theme": "neutral",
      "moreLabel": "查看全部剧集",
      "visible": 1,
      "sortOrder": 2
    },
    {
      "id": "documentary",
      "name": "纪录片",
      "kind": "system",
      "allLabel": "所有纪录片",
      "theme": "nature",
      "moreLabel": "查看全部纪录片",
      "visible": 1,
      "sortOrder": 3
    },
    {
      "id": "anime",
      "name": "动漫",
      "kind": "system",
      "allLabel": "所有动漫",
      "theme": "deep-space",
      "moreLabel": "查看全部动漫",
      "visible": 1,
      "sortOrder": 4
    },
    {
      "id": "variety",
      "name": "综艺",
      "kind": "system",
      "allLabel": "所有综艺",
      "theme": "warm",
      "moreLabel": "查看全部综艺",
      "visible": 1,
      "sortOrder": 5
    },
    {
      "id": "other",
      "name": "其他",
      "kind": "system",
      "allLabel": "所有作品",
      "theme": "neutral",
      "moreLabel": "查看全部",
      "visible": 1,
      "sortOrder": 6
    }
  ],
  "managementChannels": [
    {
      "id": "movie",
      "name": "电影",
      "kind": "system",
      "allLabel": "所有电影",
      "theme": "neutral",
      "moreLabel": "查看全部电影",
      "visible": 1,
      "sortOrder": 1
    },
    {
      "id": "series",
      "name": "剧集",
      "kind": "system",
      "allLabel": "所有剧集",
      "theme": "neutral",
      "moreLabel": "查看全部剧集",
      "visible": 1,
      "sortOrder": 2
    },
    {
      "id": "documentary",
      "name": "纪录片",
      "kind": "system",
      "allLabel": "所有纪录片",
      "theme": "nature",
      "moreLabel": "查看全部纪录片",
      "visible": 1,
      "sortOrder": 3
    },
    {
      "id": "anime",
      "name": "动漫",
      "kind": "system",
      "allLabel": "所有动漫",
      "theme": "deep-space",
      "moreLabel": "查看全部动漫",
      "visible": 1,
      "sortOrder": 4
    },
    {
      "id": "variety",
      "name": "综艺",
      "kind": "system",
      "allLabel": "所有综艺",
      "theme": "warm",
      "moreLabel": "查看全部综艺",
      "visible": 1,
      "sortOrder": 5
    },
    {
      "id": "other",
      "name": "其他",
      "kind": "system",
      "allLabel": "所有作品",
      "theme": "neutral",
      "moreLabel": "查看全部",
      "visible": 1,
      "sortOrder": 6
    }
  ],
  "channelById": {
    "movie": {
      "id": "movie",
      "name": "电影",
      "kind": "system",
      "allLabel": "所有电影",
      "theme": "neutral",
      "moreLabel": "查看全部电影",
      "visible": 1,
      "sortOrder": 1
    },
    "series": {
      "id": "series",
      "name": "剧集",
      "kind": "system",
      "allLabel": "所有剧集",
      "theme": "neutral",
      "moreLabel": "查看全部剧集",
      "visible": 1,
      "sortOrder": 2
    },
    "documentary": {
      "id": "documentary",
      "name": "纪录片",
      "kind": "system",
      "allLabel": "所有纪录片",
      "theme": "nature",
      "moreLabel": "查看全部纪录片",
      "visible": 1,
      "sortOrder": 3
    },
    "anime": {
      "id": "anime",
      "name": "动漫",
      "kind": "system",
      "allLabel": "所有动漫",
      "theme": "deep-space",
      "moreLabel": "查看全部动漫",
      "visible": 1,
      "sortOrder": 4
    },
    "variety": {
      "id": "variety",
      "name": "综艺",
      "kind": "system",
      "allLabel": "所有综艺",
      "theme": "warm",
      "moreLabel": "查看全部综艺",
      "visible": 1,
      "sortOrder": 5
    },
    "other": {
      "id": "other",
      "name": "其他",
      "kind": "system",
      "allLabel": "所有作品",
      "theme": "neutral",
      "moreLabel": "查看全部",
      "visible": 1,
      "sortOrder": 6
    }
  },
  "heroWorks": [
    {
      "id": "movie:1",
      "title": "沙丘",
      "original": "Dune",
      "year": 2021,
      "kind": "movie",
      "rating": 8,
      "runtime": 155,
      "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
      "tagline": "恐惧是思维的杀手",
      "genres": [
        "冒险",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#2b1a0c",
        "mid": "#c98b3e",
        "accent": "#7a4a1c",
        "alt": "#7a4a1c",
        "lum": 0.5
      }
    },
    {
      "id": "movie:2",
      "title": "银翼杀手 2049",
      "original": "Blade Runner 2049",
      "year": 2017,
      "kind": "movie",
      "rating": 8.3,
      "runtime": 164,
      "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
      "tagline": "所有答案都埋在雨里",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#160e14",
        "mid": "#e0762f",
        "accent": "#4a2b6b",
        "alt": "#4a2b6b",
        "lum": 0.9
      }
    },
    {
      "id": "movie:3",
      "title": "星际穿越",
      "original": "Interstellar",
      "year": 2014,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 169,
      "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
      "tagline": "不要温和地走进那个良夜",
      "genres": [
        "剧情",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#080e18",
        "mid": "#5f7fbf",
        "accent": "#c9d6ea",
        "alt": "#c9d6ea",
        "lum": 0.5
      }
    },
    {
      "id": "movie:4",
      "title": "瞬息全宇宙",
      "original": "Everything Everywhere All at Once",
      "year": 2022,
      "kind": "movie",
      "rating": 8.2,
      "runtime": 139,
      "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
      "tagline": "每一个选择都是一个宇宙",
      "genres": [
        "喜剧",
        "奇幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#120818",
        "mid": "#e0459a",
        "accent": "#3fbfae",
        "alt": "#3fbfae",
        "lum": 0.1
      }
    },
    {
      "id": "movie:5",
      "title": "花样年华",
      "original": "In the Mood for Love",
      "year": 2000,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 98,
      "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
      "tagline": "如果我多一张船票",
      "genres": [
        "剧情",
        "爱情"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#180c0e",
        "mid": "#b8394f",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.9
      }
    },
    {
      "id": "movie:9",
      "title": "千与千寻",
      "original": "Spirited Away",
      "year": 2001,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 125,
      "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
      "tagline": "名字被夺走就回不去了",
      "genres": [
        "动画",
        "奇幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a1416",
        "mid": "#4fa8a0",
        "accent": "#e2b45c",
        "alt": "#e2b45c",
        "lum": 0.5
      }
    },
    {
      "id": "movie:11",
      "title": "黑暗骑士",
      "original": "The Dark Knight",
      "year": 2008,
      "kind": "movie",
      "rating": 9.2,
      "runtime": 152,
      "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
      "tagline": "为什么这么严肃",
      "genres": [
        "动作",
        "犯罪"
      ],
      "favorite": false,
      "progress": {
        "pos": 2400,
        "dur": 9120
      },
      "quality": "1080p",
      "palette": {
        "base": "#080b0e",
        "mid": "#4a5a6a",
        "accent": "#8a9aa8",
        "alt": "#8a9aa8",
        "lum": 0.9
      }
    },
    {
      "id": "movie:12",
      "title": "布达佩斯大饭店",
      "original": "The Grand Budapest Hotel",
      "year": 2014,
      "kind": "movie",
      "rating": 8.9,
      "runtime": 99,
      "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
      "tagline": "文明的微光",
      "genres": [
        "剧情",
        "喜剧"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#221020",
        "mid": "#e08a9a",
        "accent": "#f0c98a",
        "alt": "#f0c98a",
        "lum": 0.5
      }
    },
    {
      "id": "movie:13",
      "title": "爱乐之城",
      "original": "La La Land",
      "year": 2016,
      "kind": "movie",
      "rating": 8.4,
      "runtime": 128,
      "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
      "tagline": "致那些做梦的人",
      "genres": [
        "爱情",
        "音乐"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a0e28",
        "mid": "#5a6ad0",
        "accent": "#e0a0b8",
        "alt": "#e0a0b8",
        "lum": 0.1
      }
    },
    {
      "id": "movie:17",
      "title": "蜘蛛侠：平行宇宙",
      "original": "Spider-Man: Into the Spider-Verse",
      "year": 2018,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 117,
      "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
      "tagline": "谁都能戴上面具",
      "genres": [
        "动作",
        "动画"
      ],
      "favorite": true,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#170b22",
        "mid": "#e02f6a",
        "accent": "#3fd0e0",
        "alt": "#3fd0e0",
        "lum": 0.5
      }
    },
    {
      "id": "anime:32",
      "title": "千年女优",
      "original": "Millennium Actress",
      "year": 2001,
      "kind": "anime",
      "rating": 8.8,
      "runtime": 87,
      "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
      "tagline": "我一直在追着他",
      "genres": [
        "剧情",
        "动画"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#140c0c",
        "mid": "#b83a3a",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.5
      }
    }
  ],
  "continueWorks": [
    {
      "id": "movie:6",
      "title": "奥本海默",
      "original": "Oppenheimer",
      "year": 2023,
      "kind": "movie",
      "rating": 8.6,
      "runtime": 181,
      "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
      "tagline": "我成了死神",
      "genres": [
        "传记",
        "历史"
      ],
      "favorite": true,
      "progress": {
        "pos": 3720,
        "dur": 10860
      },
      "quality": "4K",
      "palette": {
        "base": "#100e12",
        "mid": "#c9a24a",
        "accent": "#8c3b2a",
        "alt": "#8c3b2a",
        "lum": 0.9
      }
    },
    {
      "id": "movie:11",
      "title": "黑暗骑士",
      "original": "The Dark Knight",
      "year": 2008,
      "kind": "movie",
      "rating": 9.2,
      "runtime": 152,
      "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
      "tagline": "为什么这么严肃",
      "genres": [
        "动作",
        "犯罪"
      ],
      "favorite": false,
      "progress": {
        "pos": 2400,
        "dur": 9120
      },
      "quality": "1080p",
      "palette": {
        "base": "#080b0e",
        "mid": "#4a5a6a",
        "accent": "#8a9aa8",
        "alt": "#8a9aa8",
        "lum": 0.9
      }
    },
    {
      "id": "series:20",
      "title": "漫长的季节",
      "original": "The Long Season",
      "year": 2023,
      "kind": "series",
      "rating": 9.4,
      "runtime": 60,
      "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
      "tagline": "打个响指吧",
      "genres": [
        "剧情",
        "悬疑"
      ],
      "favorite": false,
      "progress": {
        "pos": 2520,
        "dur": 3600
      },
      "quality": "4K",
      "palette": {
        "base": "#100c08",
        "mid": "#8a7a4a",
        "accent": "#c98b3e",
        "alt": "#c98b3e",
        "lum": 0.9
      }
    },
    {
      "id": "series:21",
      "title": "三体",
      "original": "Three-Body",
      "year": 2023,
      "kind": "series",
      "rating": 8.5,
      "runtime": 45,
      "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
      "tagline": "不要回答",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 720,
        "dur": 2700
      },
      "quality": "4K",
      "palette": {
        "base": "#060a10",
        "mid": "#2f5f8a",
        "accent": "#9ac9e0",
        "alt": "#9ac9e0",
        "lum": 0.5
      }
    },
    {
      "id": "series:22",
      "title": "权力的游戏",
      "original": "Game of Thrones",
      "year": 2011,
      "kind": "series",
      "rating": 9.5,
      "runtime": 57,
      "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
      "tagline": "凛冬将至",
      "genres": [
        "剧情",
        "奇幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 1800,
        "dur": 3420
      },
      "quality": "1080p",
      "palette": {
        "base": "#0b0f13",
        "mid": "#5a6a7a",
        "accent": "#b08a5a",
        "alt": "#b08a5a",
        "lum": 0.1
      }
    },
    {
      "id": "documentary:25",
      "title": "地球脉动",
      "original": "Planet Earth",
      "year": 2006,
      "kind": "documentary",
      "rating": 9.7,
      "runtime": 55,
      "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
      "tagline": "眼睛从未到达的地方",
      "genres": [
        "自然"
      ],
      "favorite": false,
      "progress": {
        "pos": 1200,
        "dur": 3300
      },
      "quality": "1080p",
      "palette": {
        "base": "#08100c",
        "mid": "#4a8a5a",
        "accent": "#c9d6a8",
        "alt": "#c9d6a8",
        "lum": 0.5
      }
    },
    {
      "id": "variety:28",
      "title": "十三邀",
      "original": "Thirteen Invitations",
      "year": 2016,
      "kind": "variety",
      "rating": 9.1,
      "runtime": 60,
      "overview": "带着偏见出发，等待被某个受访者击碎。",
      "tagline": "许知远式的不合时宜",
      "genres": [
        "访谈"
      ],
      "favorite": false,
      "progress": {
        "pos": 2100,
        "dur": 3600
      },
      "quality": "1080p",
      "palette": {
        "base": "#100c10",
        "mid": "#7a5a8a",
        "accent": "#d8c2b8",
        "alt": "#d8c2b8",
        "lum": 0.9
      }
    },
    {
      "id": "anime:31",
      "title": "攻壳机动队 STAND ALONE COMPLEX",
      "original": "Ghost in the Shell: SAC",
      "year": 2002,
      "kind": "anime",
      "rating": 9,
      "runtime": 24,
      "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
      "tagline": "网络无限宽广",
      "genres": [
        "动画",
        "科幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 1080,
        "dur": 1440
      },
      "quality": "1080p",
      "palette": {
        "base": "#080c10",
        "mid": "#3a6a8a",
        "accent": "#9ac9e0",
        "alt": "#9ac9e0",
        "lum": 0.5
      }
    },
    {
      "id": "other:33",
      "title": "冰岛环岛 · 2024",
      "original": "Iceland Roadtrip",
      "year": 2024,
      "kind": "other",
      "rating": null,
      "runtime": 42,
      "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
      "tagline": "十天，两千公里",
      "genres": [
        "个人影像"
      ],
      "favorite": false,
      "progress": {
        "pos": 480,
        "dur": 2520
      },
      "quality": "4K",
      "palette": {
        "base": "#0c1014",
        "mid": "#5a7a8a",
        "accent": "#c9d6d8",
        "alt": "#c9d6d8",
        "lum": 0.5
      }
    }
  ],
  "albums": [
    {
      "id": "album:28",
      "title": "雨夜观影清单",
      "pinned": true,
      "works": [
        {
          "id": "movie:2",
          "title": "银翼杀手 2049",
          "original": "Blade Runner 2049",
          "year": 2017,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 164,
          "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
          "tagline": "所有答案都埋在雨里",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#160e14",
            "mid": "#e0762f",
            "accent": "#4a2b6b",
            "alt": "#4a2b6b",
            "lum": 0.9
          }
        },
        {
          "id": "movie:5",
          "title": "花样年华",
          "original": "In the Mood for Love",
          "year": 2000,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 98,
          "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
          "tagline": "如果我多一张船票",
          "genres": [
            "剧情",
            "爱情"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#180c0e",
            "mid": "#b8394f",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:16",
          "title": "卧虎藏龙",
          "original": "Crouching Tiger, Hidden Dragon",
          "year": 2000,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 120,
          "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
          "tagline": "把手握紧，里面什么都没有",
          "genres": [
            "剧情",
            "武侠"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a100c",
            "mid": "#5f8a5a",
            "accent": "#c9d6b8",
            "alt": "#c9d6b8",
            "lum": 0.5
          }
        },
        {
          "id": "series:20",
          "title": "漫长的季节",
          "original": "The Long Season",
          "year": 2023,
          "kind": "series",
          "rating": 9.4,
          "runtime": 60,
          "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
          "tagline": "打个响指吧",
          "genres": [
            "剧情",
            "悬疑"
          ],
          "favorite": false,
          "progress": {
            "pos": 2520,
            "dur": 3600
          },
          "quality": "4K",
          "palette": {
            "base": "#100c08",
            "mid": "#8a7a4a",
            "accent": "#c98b3e",
            "alt": "#c98b3e",
            "lum": 0.9
          }
        },
        {
          "id": "movie:8",
          "title": "寄生虫",
          "original": "Parasite",
          "year": 2019,
          "kind": "movie",
          "rating": 8.8,
          "runtime": 132,
          "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
          "tagline": "有钱所以善良",
          "genres": [
            "剧情",
            "惊悚"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c100c",
            "mid": "#7d8a63",
            "accent": "#c9c2a8",
            "alt": "#c9c2a8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:13",
          "title": "爱乐之城",
          "original": "La La Land",
          "year": 2016,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 128,
          "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
          "tagline": "致那些做梦的人",
          "genres": [
            "爱情",
            "音乐"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e28",
            "mid": "#5a6ad0",
            "accent": "#e0a0b8",
            "alt": "#e0a0b8",
            "lum": 0.1
          }
        }
      ]
    },
    {
      "id": "album:29",
      "title": "诺兰的迷宫",
      "pinned": true,
      "works": [
        {
          "id": "movie:3",
          "title": "星际穿越",
          "original": "Interstellar",
          "year": 2014,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 169,
          "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
          "tagline": "不要温和地走进那个良夜",
          "genres": [
            "剧情",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080e18",
            "mid": "#5f7fbf",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "movie:6",
          "title": "奥本海默",
          "original": "Oppenheimer",
          "year": 2023,
          "kind": "movie",
          "rating": 8.6,
          "runtime": 181,
          "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
          "tagline": "我成了死神",
          "genres": [
            "传记",
            "历史"
          ],
          "favorite": true,
          "progress": {
            "pos": 3720,
            "dur": 10860
          },
          "quality": "4K",
          "palette": {
            "base": "#100e12",
            "mid": "#c9a24a",
            "accent": "#8c3b2a",
            "alt": "#8c3b2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:11",
          "title": "黑暗骑士",
          "original": "The Dark Knight",
          "year": 2008,
          "kind": "movie",
          "rating": 9.2,
          "runtime": 152,
          "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
          "tagline": "为什么这么严肃",
          "genres": [
            "动作",
            "犯罪"
          ],
          "favorite": false,
          "progress": {
            "pos": 2400,
            "dur": 9120
          },
          "quality": "1080p",
          "palette": {
            "base": "#080b0e",
            "mid": "#4a5a6a",
            "accent": "#8a9aa8",
            "alt": "#8a9aa8",
            "lum": 0.9
          }
        }
      ]
    },
    {
      "id": "album:30",
      "title": "华语黄金年代",
      "pinned": false,
      "works": [
        {
          "id": "movie:5",
          "title": "花样年华",
          "original": "In the Mood for Love",
          "year": 2000,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 98,
          "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
          "tagline": "如果我多一张船票",
          "genres": [
            "剧情",
            "爱情"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#180c0e",
            "mid": "#b8394f",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:15",
          "title": "让子弹飞",
          "original": "Let the Bullets Fly",
          "year": 2010,
          "kind": "movie",
          "rating": 9,
          "runtime": 132,
          "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
          "tagline": "霸气侧漏",
          "genres": [
            "动作",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#160c08",
            "mid": "#b03a2a",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:16",
          "title": "卧虎藏龙",
          "original": "Crouching Tiger, Hidden Dragon",
          "year": 2000,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 120,
          "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
          "tagline": "把手握紧，里面什么都没有",
          "genres": [
            "剧情",
            "武侠"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a100c",
            "mid": "#5f8a5a",
            "accent": "#c9d6b8",
            "alt": "#c9d6b8",
            "lum": 0.5
          }
        }
      ]
    },
    {
      "id": "album:31",
      "title": "一个人看也不闷",
      "pinned": false,
      "works": [
        {
          "id": "documentary:26",
          "title": "我的章鱼老师",
          "original": "My Octopus Teacher",
          "year": 2020,
          "kind": "documentary",
          "rating": 8.8,
          "runtime": 85,
          "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
          "tagline": "一年，一只章鱼",
          "genres": [
            "纪录",
            "自然"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K",
          "palette": {
            "base": "#061014",
            "mid": "#2a7a8a",
            "accent": "#9ad6d0",
            "alt": "#9ad6d0",
            "lum": 0.9
          }
        },
        {
          "id": "movie:9",
          "title": "千与千寻",
          "original": "Spirited Away",
          "year": 2001,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 125,
          "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
          "tagline": "名字被夺走就回不去了",
          "genres": [
            "动画",
            "奇幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a1416",
            "mid": "#4fa8a0",
            "accent": "#e2b45c",
            "alt": "#e2b45c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:12",
          "title": "布达佩斯大饭店",
          "original": "The Grand Budapest Hotel",
          "year": 2014,
          "kind": "movie",
          "rating": 8.9,
          "runtime": 99,
          "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
          "tagline": "文明的微光",
          "genres": [
            "剧情",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#221020",
            "mid": "#e08a9a",
            "accent": "#f0c98a",
            "alt": "#f0c98a",
            "lum": 0.5
          }
        },
        {
          "id": "documentary:25",
          "title": "地球脉动",
          "original": "Planet Earth",
          "year": 2006,
          "kind": "documentary",
          "rating": 9.7,
          "runtime": 55,
          "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
          "tagline": "眼睛从未到达的地方",
          "genres": [
            "自然"
          ],
          "favorite": false,
          "progress": {
            "pos": 1200,
            "dur": 3300
          },
          "quality": "1080p",
          "palette": {
            "base": "#08100c",
            "mid": "#4a8a5a",
            "accent": "#c9d6a8",
            "alt": "#c9d6a8",
            "lum": 0.5
          }
        }
      ]
    },
    {
      "id": "album:32",
      "title": "重看一百遍",
      "pinned": false,
      "works": [
        {
          "id": "movie:8",
          "title": "寄生虫",
          "original": "Parasite",
          "year": 2019,
          "kind": "movie",
          "rating": 8.8,
          "runtime": 132,
          "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
          "tagline": "有钱所以善良",
          "genres": [
            "剧情",
            "惊悚"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c100c",
            "mid": "#7d8a63",
            "accent": "#c9c2a8",
            "alt": "#c9c2a8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:10",
          "title": "教父",
          "original": "The Godfather",
          "year": 1972,
          "kind": "movie",
          "rating": 9.3,
          "runtime": 175,
          "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
          "tagline": "我会给他一个无法拒绝的条件",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c0908",
            "mid": "#8a6a3a",
            "accent": "#3a2a1a",
            "alt": "#3a2a1a",
            "lum": 0.9
          }
        },
        {
          "id": "series:23",
          "title": "绝命毒师",
          "original": "Breaking Bad",
          "year": 2008,
          "kind": "series",
          "rating": 9.6,
          "runtime": 47,
          "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
          "tagline": "我不是在赚钱，我是在建造",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#161006",
            "mid": "#c9a83a",
            "accent": "#5a5a2a",
            "alt": "#5a5a2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:1",
          "title": "沙丘",
          "original": "Dune",
          "year": 2021,
          "kind": "movie",
          "rating": 8,
          "runtime": 155,
          "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
          "tagline": "恐惧是思维的杀手",
          "genres": [
            "冒险",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#2b1a0c",
            "mid": "#c98b3e",
            "accent": "#7a4a1c",
            "alt": "#7a4a1c",
            "lum": 0.5
          }
        }
      ]
    }
  ],
  "allWorks": [
    {
      "id": "movie:1",
      "title": "沙丘",
      "original": "Dune",
      "year": 2021,
      "kind": "movie",
      "rating": 8,
      "runtime": 155,
      "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
      "tagline": "恐惧是思维的杀手",
      "genres": [
        "冒险",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#2b1a0c",
        "mid": "#c98b3e",
        "accent": "#7a4a1c",
        "alt": "#7a4a1c",
        "lum": 0.5
      }
    },
    {
      "id": "movie:2",
      "title": "银翼杀手 2049",
      "original": "Blade Runner 2049",
      "year": 2017,
      "kind": "movie",
      "rating": 8.3,
      "runtime": 164,
      "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
      "tagline": "所有答案都埋在雨里",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#160e14",
        "mid": "#e0762f",
        "accent": "#4a2b6b",
        "alt": "#4a2b6b",
        "lum": 0.9
      }
    },
    {
      "id": "movie:3",
      "title": "星际穿越",
      "original": "Interstellar",
      "year": 2014,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 169,
      "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
      "tagline": "不要温和地走进那个良夜",
      "genres": [
        "剧情",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#080e18",
        "mid": "#5f7fbf",
        "accent": "#c9d6ea",
        "alt": "#c9d6ea",
        "lum": 0.5
      }
    },
    {
      "id": "movie:4",
      "title": "瞬息全宇宙",
      "original": "Everything Everywhere All at Once",
      "year": 2022,
      "kind": "movie",
      "rating": 8.2,
      "runtime": 139,
      "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
      "tagline": "每一个选择都是一个宇宙",
      "genres": [
        "喜剧",
        "奇幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#120818",
        "mid": "#e0459a",
        "accent": "#3fbfae",
        "alt": "#3fbfae",
        "lum": 0.1
      }
    },
    {
      "id": "movie:5",
      "title": "花样年华",
      "original": "In the Mood for Love",
      "year": 2000,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 98,
      "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
      "tagline": "如果我多一张船票",
      "genres": [
        "剧情",
        "爱情"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#180c0e",
        "mid": "#b8394f",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.9
      }
    },
    {
      "id": "movie:6",
      "title": "奥本海默",
      "original": "Oppenheimer",
      "year": 2023,
      "kind": "movie",
      "rating": 8.6,
      "runtime": 181,
      "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
      "tagline": "我成了死神",
      "genres": [
        "传记",
        "历史"
      ],
      "favorite": true,
      "progress": {
        "pos": 3720,
        "dur": 10860
      },
      "quality": "4K",
      "palette": {
        "base": "#100e12",
        "mid": "#c9a24a",
        "accent": "#8c3b2a",
        "alt": "#8c3b2a",
        "lum": 0.9
      }
    },
    {
      "id": "movie:7",
      "title": "疯狂的麦克斯：狂暴之路",
      "original": "Mad Max: Fury Road",
      "year": 2015,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 120,
      "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
      "tagline": "谁杀死了世界",
      "genres": [
        "动作",
        "科幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#210e06",
        "mid": "#e2622a",
        "accent": "#4d6f8a",
        "alt": "#4d6f8a",
        "lum": 0.5
      }
    },
    {
      "id": "movie:8",
      "title": "寄生虫",
      "original": "Parasite",
      "year": 2019,
      "kind": "movie",
      "rating": 8.8,
      "runtime": 132,
      "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
      "tagline": "有钱所以善良",
      "genres": [
        "剧情",
        "惊悚"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0c100c",
        "mid": "#7d8a63",
        "accent": "#c9c2a8",
        "alt": "#c9c2a8",
        "lum": 0.1
      }
    },
    {
      "id": "movie:9",
      "title": "千与千寻",
      "original": "Spirited Away",
      "year": 2001,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 125,
      "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
      "tagline": "名字被夺走就回不去了",
      "genres": [
        "动画",
        "奇幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a1416",
        "mid": "#4fa8a0",
        "accent": "#e2b45c",
        "alt": "#e2b45c",
        "lum": 0.5
      }
    },
    {
      "id": "movie:10",
      "title": "教父",
      "original": "The Godfather",
      "year": 1972,
      "kind": "movie",
      "rating": 9.3,
      "runtime": 175,
      "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
      "tagline": "我会给他一个无法拒绝的条件",
      "genres": [
        "剧情",
        "犯罪"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0c0908",
        "mid": "#8a6a3a",
        "accent": "#3a2a1a",
        "alt": "#3a2a1a",
        "lum": 0.9
      }
    },
    {
      "id": "movie:11",
      "title": "黑暗骑士",
      "original": "The Dark Knight",
      "year": 2008,
      "kind": "movie",
      "rating": 9.2,
      "runtime": 152,
      "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
      "tagline": "为什么这么严肃",
      "genres": [
        "动作",
        "犯罪"
      ],
      "favorite": false,
      "progress": {
        "pos": 2400,
        "dur": 9120
      },
      "quality": "1080p",
      "palette": {
        "base": "#080b0e",
        "mid": "#4a5a6a",
        "accent": "#8a9aa8",
        "alt": "#8a9aa8",
        "lum": 0.9
      }
    },
    {
      "id": "movie:12",
      "title": "布达佩斯大饭店",
      "original": "The Grand Budapest Hotel",
      "year": 2014,
      "kind": "movie",
      "rating": 8.9,
      "runtime": 99,
      "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
      "tagline": "文明的微光",
      "genres": [
        "剧情",
        "喜剧"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#221020",
        "mid": "#e08a9a",
        "accent": "#f0c98a",
        "alt": "#f0c98a",
        "lum": 0.5
      }
    },
    {
      "id": "movie:13",
      "title": "爱乐之城",
      "original": "La La Land",
      "year": 2016,
      "kind": "movie",
      "rating": 8.4,
      "runtime": 128,
      "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
      "tagline": "致那些做梦的人",
      "genres": [
        "爱情",
        "音乐"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a0e28",
        "mid": "#5a6ad0",
        "accent": "#e0a0b8",
        "alt": "#e0a0b8",
        "lum": 0.1
      }
    },
    {
      "id": "movie:14",
      "title": "流浪地球 2",
      "original": "The Wandering Earth II",
      "year": 2023,
      "kind": "movie",
      "rating": 8.3,
      "runtime": 173,
      "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
      "tagline": "没有人的文明毫无意义",
      "genres": [
        "灾难",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K",
      "palette": {
        "base": "#080e14",
        "mid": "#3a7f9a",
        "accent": "#c25a3a",
        "alt": "#c25a3a",
        "lum": 0.5
      }
    },
    {
      "id": "movie:15",
      "title": "让子弹飞",
      "original": "Let the Bullets Fly",
      "year": 2010,
      "kind": "movie",
      "rating": 9,
      "runtime": 132,
      "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
      "tagline": "霸气侧漏",
      "genres": [
        "动作",
        "喜剧"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#160c08",
        "mid": "#b03a2a",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.9
      }
    },
    {
      "id": "movie:16",
      "title": "卧虎藏龙",
      "original": "Crouching Tiger, Hidden Dragon",
      "year": 2000,
      "kind": "movie",
      "rating": 8.3,
      "runtime": 120,
      "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
      "tagline": "把手握紧，里面什么都没有",
      "genres": [
        "剧情",
        "武侠"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a100c",
        "mid": "#5f8a5a",
        "accent": "#c9d6b8",
        "alt": "#c9d6b8",
        "lum": 0.5
      }
    },
    {
      "id": "movie:17",
      "title": "蜘蛛侠：平行宇宙",
      "original": "Spider-Man: Into the Spider-Verse",
      "year": 2018,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 117,
      "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
      "tagline": "谁都能戴上面具",
      "genres": [
        "动作",
        "动画"
      ],
      "favorite": true,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#170b22",
        "mid": "#e02f6a",
        "accent": "#3fd0e0",
        "alt": "#3fd0e0",
        "lum": 0.5
      }
    },
    {
      "id": "movie:18",
      "title": "盗梦空间",
      "original": "Inception",
      "year": 2010,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 148,
      "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
      "tagline": "梦是唯一真实的",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#0a0e14",
        "mid": "#5a7a9a",
        "accent": "#c25a2a",
        "alt": "#c25a2a",
        "lum": 0.9
      }
    },
    {
      "id": "movie:19",
      "title": "敦刻尔克",
      "original": "Dunkirk",
      "year": 2017,
      "kind": "movie",
      "rating": 8.4,
      "runtime": 106,
      "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
      "tagline": "活下去就是胜利",
      "genres": [
        "剧情",
        "战争"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0e1216",
        "mid": "#6a8aa0",
        "accent": "#c9b06a",
        "alt": "#c9b06a",
        "lum": 0.5
      }
    },
    {
      "id": "series:20",
      "title": "漫长的季节",
      "original": "The Long Season",
      "year": 2023,
      "kind": "series",
      "rating": 9.4,
      "runtime": 60,
      "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
      "tagline": "打个响指吧",
      "genres": [
        "剧情",
        "悬疑"
      ],
      "favorite": false,
      "progress": {
        "pos": 2520,
        "dur": 3600
      },
      "quality": "4K",
      "palette": {
        "base": "#100c08",
        "mid": "#8a7a4a",
        "accent": "#c98b3e",
        "alt": "#c98b3e",
        "lum": 0.9
      }
    },
    {
      "id": "series:21",
      "title": "三体",
      "original": "Three-Body",
      "year": 2023,
      "kind": "series",
      "rating": 8.5,
      "runtime": 45,
      "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
      "tagline": "不要回答",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 720,
        "dur": 2700
      },
      "quality": "4K",
      "palette": {
        "base": "#060a10",
        "mid": "#2f5f8a",
        "accent": "#9ac9e0",
        "alt": "#9ac9e0",
        "lum": 0.5
      }
    },
    {
      "id": "series:22",
      "title": "权力的游戏",
      "original": "Game of Thrones",
      "year": 2011,
      "kind": "series",
      "rating": 9.5,
      "runtime": 57,
      "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
      "tagline": "凛冬将至",
      "genres": [
        "剧情",
        "奇幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 1800,
        "dur": 3420
      },
      "quality": "1080p",
      "palette": {
        "base": "#0b0f13",
        "mid": "#5a6a7a",
        "accent": "#b08a5a",
        "alt": "#b08a5a",
        "lum": 0.1
      }
    },
    {
      "id": "series:23",
      "title": "绝命毒师",
      "original": "Breaking Bad",
      "year": 2008,
      "kind": "series",
      "rating": 9.6,
      "runtime": 47,
      "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
      "tagline": "我不是在赚钱，我是在建造",
      "genres": [
        "剧情",
        "犯罪"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#161006",
        "mid": "#c9a83a",
        "accent": "#5a5a2a",
        "alt": "#5a5a2a",
        "lum": 0.9
      }
    },
    {
      "id": "series:24",
      "title": "黑镜",
      "original": "Black Mirror",
      "year": 2011,
      "kind": "series",
      "rating": 9,
      "runtime": 60,
      "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
      "tagline": "每一集都是一面镜子",
      "genres": [
        "惊悚",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#080c10",
        "mid": "#3a6a9a",
        "accent": "#e04a5a",
        "alt": "#e04a5a",
        "lum": 0.5
      }
    },
    {
      "id": "documentary:25",
      "title": "地球脉动",
      "original": "Planet Earth",
      "year": 2006,
      "kind": "documentary",
      "rating": 9.7,
      "runtime": 55,
      "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
      "tagline": "眼睛从未到达的地方",
      "genres": [
        "自然"
      ],
      "favorite": false,
      "progress": {
        "pos": 1200,
        "dur": 3300
      },
      "quality": "1080p",
      "palette": {
        "base": "#08100c",
        "mid": "#4a8a5a",
        "accent": "#c9d6a8",
        "alt": "#c9d6a8",
        "lum": 0.5
      }
    },
    {
      "id": "documentary:26",
      "title": "我的章鱼老师",
      "original": "My Octopus Teacher",
      "year": 2020,
      "kind": "documentary",
      "rating": 8.8,
      "runtime": 85,
      "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
      "tagline": "一年，一只章鱼",
      "genres": [
        "纪录",
        "自然"
      ],
      "favorite": true,
      "progress": null,
      "quality": "4K",
      "palette": {
        "base": "#061014",
        "mid": "#2a7a8a",
        "accent": "#9ad6d0",
        "alt": "#9ad6d0",
        "lum": 0.9
      }
    },
    {
      "id": "documentary:27",
      "title": "徒手攀岩",
      "original": "Free Solo",
      "year": 2018,
      "kind": "documentary",
      "rating": 8.7,
      "runtime": 100,
      "overview": "无保护独攀酋长岩，全程只有一个人的意志。",
      "tagline": "一次失手就是终点",
      "genres": [
        "纪录",
        "运动"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#100c06",
        "mid": "#a87a3a",
        "accent": "#d8c9a8",
        "alt": "#d8c9a8",
        "lum": 0.1
      }
    },
    {
      "id": "variety:28",
      "title": "十三邀",
      "original": "Thirteen Invitations",
      "year": 2016,
      "kind": "variety",
      "rating": 9.1,
      "runtime": 60,
      "overview": "带着偏见出发，等待被某个受访者击碎。",
      "tagline": "许知远式的不合时宜",
      "genres": [
        "访谈"
      ],
      "favorite": false,
      "progress": {
        "pos": 2100,
        "dur": 3600
      },
      "quality": "1080p",
      "palette": {
        "base": "#100c10",
        "mid": "#7a5a8a",
        "accent": "#d8c2b8",
        "alt": "#d8c2b8",
        "lum": 0.9
      }
    },
    {
      "id": "variety:29",
      "title": "圆桌派",
      "original": "Round Table",
      "year": 2016,
      "kind": "variety",
      "rating": 9,
      "runtime": 70,
      "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
      "tagline": "四个人，一张桌",
      "genres": [
        "访谈"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0e0c08",
        "mid": "#8a6a4a",
        "accent": "#d8c9a8",
        "alt": "#d8c9a8",
        "lum": 0.5
      }
    },
    {
      "id": "anime:30",
      "title": "新世纪福音战士",
      "original": "Neon Genesis Evangelion",
      "year": 1995,
      "kind": "anime",
      "rating": 9.3,
      "runtime": 24,
      "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
      "tagline": "不能逃避",
      "genres": [
        "动画",
        "科幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a0e14",
        "mid": "#5a7a9a",
        "accent": "#c9d6ea",
        "alt": "#c9d6ea",
        "lum": 0.5
      }
    },
    {
      "id": "anime:31",
      "title": "攻壳机动队 STAND ALONE COMPLEX",
      "original": "Ghost in the Shell: SAC",
      "year": 2002,
      "kind": "anime",
      "rating": 9,
      "runtime": 24,
      "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
      "tagline": "网络无限宽广",
      "genres": [
        "动画",
        "科幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 1080,
        "dur": 1440
      },
      "quality": "1080p",
      "palette": {
        "base": "#080c10",
        "mid": "#3a6a8a",
        "accent": "#9ac9e0",
        "alt": "#9ac9e0",
        "lum": 0.5
      }
    },
    {
      "id": "anime:32",
      "title": "千年女优",
      "original": "Millennium Actress",
      "year": 2001,
      "kind": "anime",
      "rating": 8.8,
      "runtime": 87,
      "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
      "tagline": "我一直在追着他",
      "genres": [
        "剧情",
        "动画"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#140c0c",
        "mid": "#b83a3a",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.5
      }
    },
    {
      "id": "other:33",
      "title": "冰岛环岛 · 2024",
      "original": "Iceland Roadtrip",
      "year": 2024,
      "kind": "other",
      "rating": null,
      "runtime": 42,
      "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
      "tagline": "十天，两千公里",
      "genres": [
        "个人影像"
      ],
      "favorite": false,
      "progress": {
        "pos": 480,
        "dur": 2520
      },
      "quality": "4K",
      "palette": {
        "base": "#0c1014",
        "mid": "#5a7a8a",
        "accent": "#c9d6d8",
        "alt": "#c9d6d8",
        "lum": 0.5
      }
    },
    {
      "id": "other:34",
      "title": "家庭录像 2024",
      "original": "Home Videos 2024",
      "year": 2024,
      "kind": "other",
      "rating": null,
      "runtime": 96,
      "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
      "tagline": "一年的碎片",
      "genres": [
        "家庭"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#12100c",
        "mid": "#8a6a5a",
        "accent": "#d8c9b8",
        "alt": "#d8c9b8",
        "lum": 0.1
      }
    }
  ],
  "firstWork": {
    "id": "movie:1",
    "title": "沙丘",
    "original": "Dune",
    "year": 2021,
    "kind": "movie",
    "rating": 8,
    "runtime": 155,
    "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
    "tagline": "恐惧是思维的杀手",
    "genres": [
      "冒险",
      "科幻"
    ],
    "favorite": false,
    "progress": null,
    "quality": "4K HDR",
    "palette": {
      "base": "#2b1a0c",
      "mid": "#c98b3e",
      "accent": "#7a4a1c",
      "alt": "#7a4a1c",
      "lum": 0.5
    }
  },
  "channelData": {
    "movie": {
      "id": "movie",
      "name": "电影",
      "theme": "neutral",
      "moreLabel": "查看全部电影",
      "heroItems": [
        {
          "id": "movie:1",
          "title": "沙丘",
          "original": "Dune",
          "year": 2021,
          "kind": "movie",
          "rating": 8,
          "runtime": 155,
          "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
          "tagline": "恐惧是思维的杀手",
          "genres": [
            "冒险",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#2b1a0c",
            "mid": "#c98b3e",
            "accent": "#7a4a1c",
            "alt": "#7a4a1c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:2",
          "title": "银翼杀手 2049",
          "original": "Blade Runner 2049",
          "year": 2017,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 164,
          "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
          "tagline": "所有答案都埋在雨里",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#160e14",
            "mid": "#e0762f",
            "accent": "#4a2b6b",
            "alt": "#4a2b6b",
            "lum": 0.9
          }
        },
        {
          "id": "movie:3",
          "title": "星际穿越",
          "original": "Interstellar",
          "year": 2014,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 169,
          "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
          "tagline": "不要温和地走进那个良夜",
          "genres": [
            "剧情",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080e18",
            "mid": "#5f7fbf",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "movie:13",
          "title": "爱乐之城",
          "original": "La La Land",
          "year": 2016,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 128,
          "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
          "tagline": "致那些做梦的人",
          "genres": [
            "爱情",
            "音乐"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e28",
            "mid": "#5a6ad0",
            "accent": "#e0a0b8",
            "alt": "#e0a0b8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:17",
          "title": "蜘蛛侠：平行宇宙",
          "original": "Spider-Man: Into the Spider-Verse",
          "year": 2018,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 117,
          "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
          "tagline": "谁都能戴上面具",
          "genres": [
            "动作",
            "动画"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#170b22",
            "mid": "#e02f6a",
            "accent": "#3fd0e0",
            "alt": "#3fd0e0",
            "lum": 0.5
          }
        }
      ],
      "sections": [
        {
          "section": {
            "id": "section:1",
            "name": "继续观看",
            "kind": "system",
            "visible": 1,
            "channel": "movie"
          },
          "collections": [
            {
              "id": "collection:1",
              "name": "继续观看",
              "subtitle": "从上次停下的地方接着看",
              "type": "list",
              "source": "rule",
              "layout": "continue",
              "section": "section:1",
              "items": [
                {
                  "id": "movie:6",
                  "title": "奥本海默",
                  "original": "Oppenheimer",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.6,
                  "runtime": 181,
                  "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
                  "tagline": "我成了死神",
                  "genres": [
                    "传记",
                    "历史"
                  ],
                  "favorite": true,
                  "progress": {
                    "pos": 3720,
                    "dur": 10860
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100e12",
                    "mid": "#c9a24a",
                    "accent": "#8c3b2a",
                    "alt": "#8c3b2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:11",
                  "title": "黑暗骑士",
                  "original": "The Dark Knight",
                  "year": 2008,
                  "kind": "movie",
                  "rating": 9.2,
                  "runtime": 152,
                  "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
                  "tagline": "为什么这么严肃",
                  "genres": [
                    "动作",
                    "犯罪"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2400,
                    "dur": 9120
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#080b0e",
                    "mid": "#4a5a6a",
                    "accent": "#8a9aa8",
                    "alt": "#8a9aa8",
                    "lum": 0.9
                  }
                }
              ]
            },
            {
              "id": "collection:2",
              "name": "最近添加",
              "subtitle": "刚入库的片子",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:1",
              "items": [
                {
                  "id": "movie:1",
                  "title": "沙丘",
                  "original": "Dune",
                  "year": 2021,
                  "kind": "movie",
                  "rating": 8,
                  "runtime": 155,
                  "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
                  "tagline": "恐惧是思维的杀手",
                  "genres": [
                    "冒险",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#2b1a0c",
                    "mid": "#c98b3e",
                    "accent": "#7a4a1c",
                    "alt": "#7a4a1c",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:2",
                  "title": "银翼杀手 2049",
                  "original": "Blade Runner 2049",
                  "year": 2017,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 164,
                  "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
                  "tagline": "所有答案都埋在雨里",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#160e14",
                    "mid": "#e0762f",
                    "accent": "#4a2b6b",
                    "alt": "#4a2b6b",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:3",
                  "title": "星际穿越",
                  "original": "Interstellar",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 169,
                  "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
                  "tagline": "不要温和地走进那个良夜",
                  "genres": [
                    "剧情",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#080e18",
                    "mid": "#5f7fbf",
                    "accent": "#c9d6ea",
                    "alt": "#c9d6ea",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:4",
                  "title": "瞬息全宇宙",
                  "original": "Everything Everywhere All at Once",
                  "year": 2022,
                  "kind": "movie",
                  "rating": 8.2,
                  "runtime": 139,
                  "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
                  "tagline": "每一个选择都是一个宇宙",
                  "genres": [
                    "喜剧",
                    "奇幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#120818",
                    "mid": "#e0459a",
                    "accent": "#3fbfae",
                    "alt": "#3fbfae",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:5",
                  "title": "花样年华",
                  "original": "In the Mood for Love",
                  "year": 2000,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 98,
                  "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
                  "tagline": "如果我多一张船票",
                  "genres": [
                    "剧情",
                    "爱情"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#180c0e",
                    "mid": "#b8394f",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:6",
                  "title": "奥本海默",
                  "original": "Oppenheimer",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.6,
                  "runtime": 181,
                  "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
                  "tagline": "我成了死神",
                  "genres": [
                    "传记",
                    "历史"
                  ],
                  "favorite": true,
                  "progress": {
                    "pos": 3720,
                    "dur": 10860
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100e12",
                    "mid": "#c9a24a",
                    "accent": "#8c3b2a",
                    "alt": "#8c3b2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:7",
                  "title": "疯狂的麦克斯：狂暴之路",
                  "original": "Mad Max: Fury Road",
                  "year": 2015,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 120,
                  "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
                  "tagline": "谁杀死了世界",
                  "genres": [
                    "动作",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#210e06",
                    "mid": "#e2622a",
                    "accent": "#4d6f8a",
                    "alt": "#4d6f8a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:8",
                  "title": "寄生虫",
                  "original": "Parasite",
                  "year": 2019,
                  "kind": "movie",
                  "rating": 8.8,
                  "runtime": 132,
                  "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
                  "tagline": "有钱所以善良",
                  "genres": [
                    "剧情",
                    "惊悚"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c100c",
                    "mid": "#7d8a63",
                    "accent": "#c9c2a8",
                    "alt": "#c9c2a8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:9",
                  "title": "千与千寻",
                  "original": "Spirited Away",
                  "year": 2001,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 125,
                  "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
                  "tagline": "名字被夺走就回不去了",
                  "genres": [
                    "动画",
                    "奇幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a1416",
                    "mid": "#4fa8a0",
                    "accent": "#e2b45c",
                    "alt": "#e2b45c",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:10",
                  "title": "教父",
                  "original": "The Godfather",
                  "year": 1972,
                  "kind": "movie",
                  "rating": 9.3,
                  "runtime": 175,
                  "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
                  "tagline": "我会给他一个无法拒绝的条件",
                  "genres": [
                    "剧情",
                    "犯罪"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c0908",
                    "mid": "#8a6a3a",
                    "accent": "#3a2a1a",
                    "alt": "#3a2a1a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:11",
                  "title": "黑暗骑士",
                  "original": "The Dark Knight",
                  "year": 2008,
                  "kind": "movie",
                  "rating": 9.2,
                  "runtime": 152,
                  "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
                  "tagline": "为什么这么严肃",
                  "genres": [
                    "动作",
                    "犯罪"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2400,
                    "dur": 9120
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#080b0e",
                    "mid": "#4a5a6a",
                    "accent": "#8a9aa8",
                    "alt": "#8a9aa8",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:12",
                  "title": "布达佩斯大饭店",
                  "original": "The Grand Budapest Hotel",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 8.9,
                  "runtime": 99,
                  "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
                  "tagline": "文明的微光",
                  "genres": [
                    "剧情",
                    "喜剧"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#221020",
                    "mid": "#e08a9a",
                    "accent": "#f0c98a",
                    "alt": "#f0c98a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:13",
                  "title": "爱乐之城",
                  "original": "La La Land",
                  "year": 2016,
                  "kind": "movie",
                  "rating": 8.4,
                  "runtime": 128,
                  "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
                  "tagline": "致那些做梦的人",
                  "genres": [
                    "爱情",
                    "音乐"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a0e28",
                    "mid": "#5a6ad0",
                    "accent": "#e0a0b8",
                    "alt": "#e0a0b8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:14",
                  "title": "流浪地球 2",
                  "original": "The Wandering Earth II",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 173,
                  "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
                  "tagline": "没有人的文明毫无意义",
                  "genres": [
                    "灾难",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K",
                  "palette": {
                    "base": "#080e14",
                    "mid": "#3a7f9a",
                    "accent": "#c25a3a",
                    "alt": "#c25a3a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:15",
                  "title": "让子弹飞",
                  "original": "Let the Bullets Fly",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9,
                  "runtime": 132,
                  "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
                  "tagline": "霸气侧漏",
                  "genres": [
                    "动作",
                    "喜剧"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#160c08",
                    "mid": "#b03a2a",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:16",
                  "title": "卧虎藏龙",
                  "original": "Crouching Tiger, Hidden Dragon",
                  "year": 2000,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 120,
                  "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
                  "tagline": "把手握紧，里面什么都没有",
                  "genres": [
                    "剧情",
                    "武侠"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a100c",
                    "mid": "#5f8a5a",
                    "accent": "#c9d6b8",
                    "alt": "#c9d6b8",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:17",
                  "title": "蜘蛛侠：平行宇宙",
                  "original": "Spider-Man: Into the Spider-Verse",
                  "year": 2018,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 117,
                  "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
                  "tagline": "谁都能戴上面具",
                  "genres": [
                    "动作",
                    "动画"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#170b22",
                    "mid": "#e02f6a",
                    "accent": "#3fd0e0",
                    "alt": "#3fd0e0",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:18",
                  "title": "盗梦空间",
                  "original": "Inception",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 148,
                  "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
                  "tagline": "梦是唯一真实的",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c25a2a",
                    "alt": "#c25a2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:19",
                  "title": "敦刻尔克",
                  "original": "Dunkirk",
                  "year": 2017,
                  "kind": "movie",
                  "rating": 8.4,
                  "runtime": 106,
                  "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
                  "tagline": "活下去就是胜利",
                  "genres": [
                    "剧情",
                    "战争"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0e1216",
                    "mid": "#6a8aa0",
                    "accent": "#c9b06a",
                    "alt": "#c9b06a",
                    "lum": 0.5
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:2",
            "name": "精选",
            "kind": "system",
            "visible": 1,
            "channel": "movie"
          },
          "collections": [
            {
              "id": "collection:9",
              "name": "诺兰作品集",
              "subtitle": "时间线总是被折叠",
              "type": "director",
              "source": "manual",
              "layout": "shelf",
              "section": "section:2",
              "items": [
                {
                  "id": "movie:3",
                  "title": "星际穿越",
                  "original": "Interstellar",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 169,
                  "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
                  "tagline": "不要温和地走进那个良夜",
                  "genres": [
                    "剧情",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#080e18",
                    "mid": "#5f7fbf",
                    "accent": "#c9d6ea",
                    "alt": "#c9d6ea",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:18",
                  "title": "盗梦空间",
                  "original": "Inception",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 148,
                  "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
                  "tagline": "梦是唯一真实的",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c25a2a",
                    "alt": "#c25a2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:19",
                  "title": "敦刻尔克",
                  "original": "Dunkirk",
                  "year": 2017,
                  "kind": "movie",
                  "rating": 8.4,
                  "runtime": 106,
                  "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
                  "tagline": "活下去就是胜利",
                  "genres": [
                    "剧情",
                    "战争"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0e1216",
                    "mid": "#6a8aa0",
                    "accent": "#c9b06a",
                    "alt": "#c9b06a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:6",
                  "title": "奥本海默",
                  "original": "Oppenheimer",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.6,
                  "runtime": 181,
                  "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
                  "tagline": "我成了死神",
                  "genres": [
                    "传记",
                    "历史"
                  ],
                  "favorite": true,
                  "progress": {
                    "pos": 3720,
                    "dur": 10860
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100e12",
                    "mid": "#c9a24a",
                    "accent": "#8c3b2a",
                    "alt": "#8c3b2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:11",
                  "title": "黑暗骑士",
                  "original": "The Dark Knight",
                  "year": 2008,
                  "kind": "movie",
                  "rating": 9.2,
                  "runtime": 152,
                  "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
                  "tagline": "为什么这么严肃",
                  "genres": [
                    "动作",
                    "犯罪"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2400,
                    "dur": 9120
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#080b0e",
                    "mid": "#4a5a6a",
                    "accent": "#8a9aa8",
                    "alt": "#8a9aa8",
                    "lum": 0.9
                  }
                }
              ]
            },
            {
              "id": "collection:10",
              "name": "我的 4K 收藏",
              "subtitle": "4K HDR / Dolby Vision",
              "type": "quality",
              "source": "rule",
              "layout": "featured",
              "section": "section:2",
              "items": [
                {
                  "id": "movie:1",
                  "title": "沙丘",
                  "original": "Dune",
                  "year": 2021,
                  "kind": "movie",
                  "rating": 8,
                  "runtime": 155,
                  "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
                  "tagline": "恐惧是思维的杀手",
                  "genres": [
                    "冒险",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#2b1a0c",
                    "mid": "#c98b3e",
                    "accent": "#7a4a1c",
                    "alt": "#7a4a1c",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:2",
                  "title": "银翼杀手 2049",
                  "original": "Blade Runner 2049",
                  "year": 2017,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 164,
                  "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
                  "tagline": "所有答案都埋在雨里",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#160e14",
                    "mid": "#e0762f",
                    "accent": "#4a2b6b",
                    "alt": "#4a2b6b",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:17",
                  "title": "蜘蛛侠：平行宇宙",
                  "original": "Spider-Man: Into the Spider-Verse",
                  "year": 2018,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 117,
                  "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
                  "tagline": "谁都能戴上面具",
                  "genres": [
                    "动作",
                    "动画"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#170b22",
                    "mid": "#e02f6a",
                    "accent": "#3fd0e0",
                    "alt": "#3fd0e0",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:18",
                  "title": "盗梦空间",
                  "original": "Inception",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 148,
                  "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
                  "tagline": "梦是唯一真实的",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c25a2a",
                    "alt": "#c25a2a",
                    "lum": 0.9
                  }
                }
              ]
            },
            {
              "id": "collection:11",
              "name": "雨夜观影",
              "subtitle": "适合下雨天重看的电影",
              "type": "theme",
              "source": "ai",
              "layout": "featured",
              "section": "section:2",
              "items": [
                {
                  "id": "movie:2",
                  "title": "银翼杀手 2049",
                  "original": "Blade Runner 2049",
                  "year": 2017,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 164,
                  "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
                  "tagline": "所有答案都埋在雨里",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#160e14",
                    "mid": "#e0762f",
                    "accent": "#4a2b6b",
                    "alt": "#4a2b6b",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:5",
                  "title": "花样年华",
                  "original": "In the Mood for Love",
                  "year": 2000,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 98,
                  "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
                  "tagline": "如果我多一张船票",
                  "genres": [
                    "剧情",
                    "爱情"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#180c0e",
                    "mid": "#b8394f",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:16",
                  "title": "卧虎藏龙",
                  "original": "Crouching Tiger, Hidden Dragon",
                  "year": 2000,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 120,
                  "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
                  "tagline": "把手握紧，里面什么都没有",
                  "genres": [
                    "剧情",
                    "武侠"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a100c",
                    "mid": "#5f8a5a",
                    "accent": "#c9d6b8",
                    "alt": "#c9d6b8",
                    "lum": 0.5
                  }
                },
                {
                  "id": "series:20",
                  "title": "漫长的季节",
                  "original": "The Long Season",
                  "year": 2023,
                  "kind": "series",
                  "rating": 9.4,
                  "runtime": 60,
                  "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
                  "tagline": "打个响指吧",
                  "genres": [
                    "剧情",
                    "悬疑"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2520,
                    "dur": 3600
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100c08",
                    "mid": "#8a7a4a",
                    "accent": "#c98b3e",
                    "alt": "#c98b3e",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:8",
                  "title": "寄生虫",
                  "original": "Parasite",
                  "year": 2019,
                  "kind": "movie",
                  "rating": 8.8,
                  "runtime": 132,
                  "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
                  "tagline": "有钱所以善良",
                  "genres": [
                    "剧情",
                    "惊悚"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c100c",
                    "mid": "#7d8a63",
                    "accent": "#c9c2a8",
                    "alt": "#c9c2a8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:13",
                  "title": "爱乐之城",
                  "original": "La La Land",
                  "year": 2016,
                  "kind": "movie",
                  "rating": 8.4,
                  "runtime": 128,
                  "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
                  "tagline": "致那些做梦的人",
                  "genres": [
                    "爱情",
                    "音乐"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a0e28",
                    "mid": "#5a6ad0",
                    "accent": "#e0a0b8",
                    "alt": "#e0a0b8",
                    "lum": 0.1
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:3",
            "name": "按类型浏览",
            "kind": "system",
            "visible": 1,
            "channel": "movie"
          },
          "collections": [
            {
              "id": "collection:3",
              "name": "科幻电影",
              "subtitle": "关于时间、空间与机器",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:3",
              "items": [
                {
                  "id": "movie:1",
                  "title": "沙丘",
                  "original": "Dune",
                  "year": 2021,
                  "kind": "movie",
                  "rating": 8,
                  "runtime": 155,
                  "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
                  "tagline": "恐惧是思维的杀手",
                  "genres": [
                    "冒险",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#2b1a0c",
                    "mid": "#c98b3e",
                    "accent": "#7a4a1c",
                    "alt": "#7a4a1c",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:2",
                  "title": "银翼杀手 2049",
                  "original": "Blade Runner 2049",
                  "year": 2017,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 164,
                  "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
                  "tagline": "所有答案都埋在雨里",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#160e14",
                    "mid": "#e0762f",
                    "accent": "#4a2b6b",
                    "alt": "#4a2b6b",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:3",
                  "title": "星际穿越",
                  "original": "Interstellar",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 169,
                  "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
                  "tagline": "不要温和地走进那个良夜",
                  "genres": [
                    "剧情",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#080e18",
                    "mid": "#5f7fbf",
                    "accent": "#c9d6ea",
                    "alt": "#c9d6ea",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:7",
                  "title": "疯狂的麦克斯：狂暴之路",
                  "original": "Mad Max: Fury Road",
                  "year": 2015,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 120,
                  "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
                  "tagline": "谁杀死了世界",
                  "genres": [
                    "动作",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#210e06",
                    "mid": "#e2622a",
                    "accent": "#4d6f8a",
                    "alt": "#4d6f8a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:14",
                  "title": "流浪地球 2",
                  "original": "The Wandering Earth II",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.3,
                  "runtime": 173,
                  "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
                  "tagline": "没有人的文明毫无意义",
                  "genres": [
                    "灾难",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "4K",
                  "palette": {
                    "base": "#080e14",
                    "mid": "#3a7f9a",
                    "accent": "#c25a3a",
                    "alt": "#c25a3a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:18",
                  "title": "盗梦空间",
                  "original": "Inception",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 148,
                  "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
                  "tagline": "梦是唯一真实的",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c25a2a",
                    "alt": "#c25a2a",
                    "lum": 0.9
                  }
                }
              ]
            },
            {
              "id": "collection:4",
              "name": "喜剧电影",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:3",
              "items": [
                {
                  "id": "movie:4",
                  "title": "瞬息全宇宙",
                  "original": "Everything Everywhere All at Once",
                  "year": 2022,
                  "kind": "movie",
                  "rating": 8.2,
                  "runtime": 139,
                  "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
                  "tagline": "每一个选择都是一个宇宙",
                  "genres": [
                    "喜剧",
                    "奇幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#120818",
                    "mid": "#e0459a",
                    "accent": "#3fbfae",
                    "alt": "#3fbfae",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:12",
                  "title": "布达佩斯大饭店",
                  "original": "The Grand Budapest Hotel",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 8.9,
                  "runtime": 99,
                  "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
                  "tagline": "文明的微光",
                  "genres": [
                    "剧情",
                    "喜剧"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#221020",
                    "mid": "#e08a9a",
                    "accent": "#f0c98a",
                    "alt": "#f0c98a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:15",
                  "title": "让子弹飞",
                  "original": "Let the Bullets Fly",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9,
                  "runtime": 132,
                  "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
                  "tagline": "霸气侧漏",
                  "genres": [
                    "动作",
                    "喜剧"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#160c08",
                    "mid": "#b03a2a",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.9
                  }
                }
              ]
            },
            {
              "id": "collection:5",
              "name": "高分电影",
              "subtitle": "评分 8.4 以上，用网格摊开",
              "type": "list",
              "source": "rule",
              "layout": "grid",
              "section": "section:3",
              "items": [
                {
                  "id": "movie:3",
                  "title": "星际穿越",
                  "original": "Interstellar",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 169,
                  "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
                  "tagline": "不要温和地走进那个良夜",
                  "genres": [
                    "剧情",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#080e18",
                    "mid": "#5f7fbf",
                    "accent": "#c9d6ea",
                    "alt": "#c9d6ea",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:5",
                  "title": "花样年华",
                  "original": "In the Mood for Love",
                  "year": 2000,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 98,
                  "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
                  "tagline": "如果我多一张船票",
                  "genres": [
                    "剧情",
                    "爱情"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#180c0e",
                    "mid": "#b8394f",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:6",
                  "title": "奥本海默",
                  "original": "Oppenheimer",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.6,
                  "runtime": 181,
                  "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
                  "tagline": "我成了死神",
                  "genres": [
                    "传记",
                    "历史"
                  ],
                  "favorite": true,
                  "progress": {
                    "pos": 3720,
                    "dur": 10860
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100e12",
                    "mid": "#c9a24a",
                    "accent": "#8c3b2a",
                    "alt": "#8c3b2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:7",
                  "title": "疯狂的麦克斯：狂暴之路",
                  "original": "Mad Max: Fury Road",
                  "year": 2015,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 120,
                  "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
                  "tagline": "谁杀死了世界",
                  "genres": [
                    "动作",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#210e06",
                    "mid": "#e2622a",
                    "accent": "#4d6f8a",
                    "alt": "#4d6f8a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:8",
                  "title": "寄生虫",
                  "original": "Parasite",
                  "year": 2019,
                  "kind": "movie",
                  "rating": 8.8,
                  "runtime": 132,
                  "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
                  "tagline": "有钱所以善良",
                  "genres": [
                    "剧情",
                    "惊悚"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c100c",
                    "mid": "#7d8a63",
                    "accent": "#c9c2a8",
                    "alt": "#c9c2a8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:9",
                  "title": "千与千寻",
                  "original": "Spirited Away",
                  "year": 2001,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 125,
                  "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
                  "tagline": "名字被夺走就回不去了",
                  "genres": [
                    "动画",
                    "奇幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a1416",
                    "mid": "#4fa8a0",
                    "accent": "#e2b45c",
                    "alt": "#e2b45c",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:10",
                  "title": "教父",
                  "original": "The Godfather",
                  "year": 1972,
                  "kind": "movie",
                  "rating": 9.3,
                  "runtime": 175,
                  "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
                  "tagline": "我会给他一个无法拒绝的条件",
                  "genres": [
                    "剧情",
                    "犯罪"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c0908",
                    "mid": "#8a6a3a",
                    "accent": "#3a2a1a",
                    "alt": "#3a2a1a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:11",
                  "title": "黑暗骑士",
                  "original": "The Dark Knight",
                  "year": 2008,
                  "kind": "movie",
                  "rating": 9.2,
                  "runtime": 152,
                  "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
                  "tagline": "为什么这么严肃",
                  "genres": [
                    "动作",
                    "犯罪"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2400,
                    "dur": 9120
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#080b0e",
                    "mid": "#4a5a6a",
                    "accent": "#8a9aa8",
                    "alt": "#8a9aa8",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:12",
                  "title": "布达佩斯大饭店",
                  "original": "The Grand Budapest Hotel",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 8.9,
                  "runtime": 99,
                  "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
                  "tagline": "文明的微光",
                  "genres": [
                    "剧情",
                    "喜剧"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#221020",
                    "mid": "#e08a9a",
                    "accent": "#f0c98a",
                    "alt": "#f0c98a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:15",
                  "title": "让子弹飞",
                  "original": "Let the Bullets Fly",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9,
                  "runtime": 132,
                  "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
                  "tagline": "霸气侧漏",
                  "genres": [
                    "动作",
                    "喜剧"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#160c08",
                    "mid": "#b03a2a",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:17",
                  "title": "蜘蛛侠：平行宇宙",
                  "original": "Spider-Man: Into the Spider-Verse",
                  "year": 2018,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 117,
                  "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
                  "tagline": "谁都能戴上面具",
                  "genres": [
                    "动作",
                    "动画"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#170b22",
                    "mid": "#e02f6a",
                    "accent": "#3fd0e0",
                    "alt": "#3fd0e0",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:18",
                  "title": "盗梦空间",
                  "original": "Inception",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 148,
                  "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
                  "tagline": "梦是唯一真实的",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c25a2a",
                    "alt": "#c25a2a",
                    "lum": 0.9
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:4",
            "name": "我的电影",
            "kind": "system",
            "visible": 1,
            "channel": "movie"
          },
          "collections": [
            {
              "id": "collection:6",
              "name": "奥斯卡获奖",
              "subtitle": "手动收藏的获奖片单",
              "type": "awards",
              "source": "manual",
              "layout": "rail",
              "section": "section:4",
              "items": [
                {
                  "id": "movie:6",
                  "title": "奥本海默",
                  "original": "Oppenheimer",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.6,
                  "runtime": 181,
                  "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
                  "tagline": "我成了死神",
                  "genres": [
                    "传记",
                    "历史"
                  ],
                  "favorite": true,
                  "progress": {
                    "pos": 3720,
                    "dur": 10860
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100e12",
                    "mid": "#c9a24a",
                    "accent": "#8c3b2a",
                    "alt": "#8c3b2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:8",
                  "title": "寄生虫",
                  "original": "Parasite",
                  "year": 2019,
                  "kind": "movie",
                  "rating": 8.8,
                  "runtime": 132,
                  "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
                  "tagline": "有钱所以善良",
                  "genres": [
                    "剧情",
                    "惊悚"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c100c",
                    "mid": "#7d8a63",
                    "accent": "#c9c2a8",
                    "alt": "#c9c2a8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:10",
                  "title": "教父",
                  "original": "The Godfather",
                  "year": 1972,
                  "kind": "movie",
                  "rating": 9.3,
                  "runtime": 175,
                  "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
                  "tagline": "我会给他一个无法拒绝的条件",
                  "genres": [
                    "剧情",
                    "犯罪"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c0908",
                    "mid": "#8a6a3a",
                    "accent": "#3a2a1a",
                    "alt": "#3a2a1a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:13",
                  "title": "爱乐之城",
                  "original": "La La Land",
                  "year": 2016,
                  "kind": "movie",
                  "rating": 8.4,
                  "runtime": 128,
                  "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
                  "tagline": "致那些做梦的人",
                  "genres": [
                    "爱情",
                    "音乐"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a0e28",
                    "mid": "#5a6ad0",
                    "accent": "#e0a0b8",
                    "alt": "#e0a0b8",
                    "lum": 0.1
                  }
                }
              ]
            },
            {
              "id": "collection:7",
              "name": "我的收藏",
              "subtitle": "你亲手标记的",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:4",
              "items": [
                {
                  "id": "movie:5",
                  "title": "花样年华",
                  "original": "In the Mood for Love",
                  "year": 2000,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 98,
                  "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
                  "tagline": "如果我多一张船票",
                  "genres": [
                    "剧情",
                    "爱情"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#180c0e",
                    "mid": "#b8394f",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:6",
                  "title": "奥本海默",
                  "original": "Oppenheimer",
                  "year": 2023,
                  "kind": "movie",
                  "rating": 8.6,
                  "runtime": 181,
                  "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
                  "tagline": "我成了死神",
                  "genres": [
                    "传记",
                    "历史"
                  ],
                  "favorite": true,
                  "progress": {
                    "pos": 3720,
                    "dur": 10860
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100e12",
                    "mid": "#c9a24a",
                    "accent": "#8c3b2a",
                    "alt": "#8c3b2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:7",
                  "title": "疯狂的麦克斯：狂暴之路",
                  "original": "Mad Max: Fury Road",
                  "year": 2015,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 120,
                  "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
                  "tagline": "谁杀死了世界",
                  "genres": [
                    "动作",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#210e06",
                    "mid": "#e2622a",
                    "accent": "#4d6f8a",
                    "alt": "#4d6f8a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:8",
                  "title": "寄生虫",
                  "original": "Parasite",
                  "year": 2019,
                  "kind": "movie",
                  "rating": 8.8,
                  "runtime": 132,
                  "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
                  "tagline": "有钱所以善良",
                  "genres": [
                    "剧情",
                    "惊悚"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c100c",
                    "mid": "#7d8a63",
                    "accent": "#c9c2a8",
                    "alt": "#c9c2a8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:9",
                  "title": "千与千寻",
                  "original": "Spirited Away",
                  "year": 2001,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 125,
                  "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
                  "tagline": "名字被夺走就回不去了",
                  "genres": [
                    "动画",
                    "奇幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a1416",
                    "mid": "#4fa8a0",
                    "accent": "#e2b45c",
                    "alt": "#e2b45c",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:10",
                  "title": "教父",
                  "original": "The Godfather",
                  "year": 1972,
                  "kind": "movie",
                  "rating": 9.3,
                  "runtime": 175,
                  "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
                  "tagline": "我会给他一个无法拒绝的条件",
                  "genres": [
                    "剧情",
                    "犯罪"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0c0908",
                    "mid": "#8a6a3a",
                    "accent": "#3a2a1a",
                    "alt": "#3a2a1a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "movie:17",
                  "title": "蜘蛛侠：平行宇宙",
                  "original": "Spider-Man: Into the Spider-Verse",
                  "year": 2018,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 117,
                  "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
                  "tagline": "谁都能戴上面具",
                  "genres": [
                    "动作",
                    "动画"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#170b22",
                    "mid": "#e02f6a",
                    "accent": "#3fd0e0",
                    "alt": "#3fd0e0",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:18",
                  "title": "盗梦空间",
                  "original": "Inception",
                  "year": 2010,
                  "kind": "movie",
                  "rating": 9.4,
                  "runtime": 148,
                  "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
                  "tagline": "梦是唯一真实的",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c25a2a",
                    "alt": "#c25a2a",
                    "lum": 0.9
                  }
                }
              ]
            },
            {
              "id": "collection:8",
              "name": "JARVIS 推荐",
              "subtitle": "看了你最近标记的作品",
              "type": "ai",
              "source": "ai",
              "layout": "rail",
              "section": "section:4",
              "items": [
                {
                  "id": "movie:4",
                  "title": "瞬息全宇宙",
                  "original": "Everything Everywhere All at Once",
                  "year": 2022,
                  "kind": "movie",
                  "rating": 8.2,
                  "runtime": 139,
                  "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
                  "tagline": "每一个选择都是一个宇宙",
                  "genres": [
                    "喜剧",
                    "奇幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#120818",
                    "mid": "#e0459a",
                    "accent": "#3fbfae",
                    "alt": "#3fbfae",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:7",
                  "title": "疯狂的麦克斯：狂暴之路",
                  "original": "Mad Max: Fury Road",
                  "year": 2015,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 120,
                  "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
                  "tagline": "谁杀死了世界",
                  "genres": [
                    "动作",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#210e06",
                    "mid": "#e2622a",
                    "accent": "#4d6f8a",
                    "alt": "#4d6f8a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:13",
                  "title": "爱乐之城",
                  "original": "La La Land",
                  "year": 2016,
                  "kind": "movie",
                  "rating": 8.4,
                  "runtime": 128,
                  "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
                  "tagline": "致那些做梦的人",
                  "genres": [
                    "爱情",
                    "音乐"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a0e28",
                    "mid": "#5a6ad0",
                    "accent": "#e0a0b8",
                    "alt": "#e0a0b8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "movie:12",
                  "title": "布达佩斯大饭店",
                  "original": "The Grand Budapest Hotel",
                  "year": 2014,
                  "kind": "movie",
                  "rating": 8.9,
                  "runtime": 99,
                  "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
                  "tagline": "文明的微光",
                  "genres": [
                    "剧情",
                    "喜剧"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#221020",
                    "mid": "#e08a9a",
                    "accent": "#f0c98a",
                    "alt": "#f0c98a",
                    "lum": 0.5
                  }
                },
                {
                  "id": "movie:17",
                  "title": "蜘蛛侠：平行宇宙",
                  "original": "Spider-Man: Into the Spider-Verse",
                  "year": 2018,
                  "kind": "movie",
                  "rating": 8.7,
                  "runtime": 117,
                  "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
                  "tagline": "谁都能戴上面具",
                  "genres": [
                    "动作",
                    "动画"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K HDR",
                  "palette": {
                    "base": "#170b22",
                    "mid": "#e02f6a",
                    "accent": "#3fd0e0",
                    "alt": "#3fd0e0",
                    "lum": 0.5
                  }
                }
              ]
            }
          ]
        }
      ],
      "collections": [
        {
          "id": "collection:1",
          "name": "继续观看",
          "subtitle": "从上次停下的地方接着看",
          "type": "list",
          "source": "rule",
          "layout": "continue",
          "section": "section:1",
          "items": [
            {
              "id": "movie:6",
              "title": "奥本海默",
              "original": "Oppenheimer",
              "year": 2023,
              "kind": "movie",
              "rating": 8.6,
              "runtime": 181,
              "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
              "tagline": "我成了死神",
              "genres": [
                "传记",
                "历史"
              ],
              "favorite": true,
              "progress": {
                "pos": 3720,
                "dur": 10860
              },
              "quality": "4K",
              "palette": {
                "base": "#100e12",
                "mid": "#c9a24a",
                "accent": "#8c3b2a",
                "alt": "#8c3b2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:11",
              "title": "黑暗骑士",
              "original": "The Dark Knight",
              "year": 2008,
              "kind": "movie",
              "rating": 9.2,
              "runtime": 152,
              "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
              "tagline": "为什么这么严肃",
              "genres": [
                "动作",
                "犯罪"
              ],
              "favorite": false,
              "progress": {
                "pos": 2400,
                "dur": 9120
              },
              "quality": "1080p",
              "palette": {
                "base": "#080b0e",
                "mid": "#4a5a6a",
                "accent": "#8a9aa8",
                "alt": "#8a9aa8",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:2",
          "name": "最近添加",
          "subtitle": "刚入库的片子",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:1",
          "items": [
            {
              "id": "movie:1",
              "title": "沙丘",
              "original": "Dune",
              "year": 2021,
              "kind": "movie",
              "rating": 8,
              "runtime": 155,
              "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
              "tagline": "恐惧是思维的杀手",
              "genres": [
                "冒险",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#2b1a0c",
                "mid": "#c98b3e",
                "accent": "#7a4a1c",
                "alt": "#7a4a1c",
                "lum": 0.5
              }
            },
            {
              "id": "movie:2",
              "title": "银翼杀手 2049",
              "original": "Blade Runner 2049",
              "year": 2017,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 164,
              "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
              "tagline": "所有答案都埋在雨里",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#160e14",
                "mid": "#e0762f",
                "accent": "#4a2b6b",
                "alt": "#4a2b6b",
                "lum": 0.9
              }
            },
            {
              "id": "movie:3",
              "title": "星际穿越",
              "original": "Interstellar",
              "year": 2014,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 169,
              "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
              "tagline": "不要温和地走进那个良夜",
              "genres": [
                "剧情",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#080e18",
                "mid": "#5f7fbf",
                "accent": "#c9d6ea",
                "alt": "#c9d6ea",
                "lum": 0.5
              }
            },
            {
              "id": "movie:4",
              "title": "瞬息全宇宙",
              "original": "Everything Everywhere All at Once",
              "year": 2022,
              "kind": "movie",
              "rating": 8.2,
              "runtime": 139,
              "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
              "tagline": "每一个选择都是一个宇宙",
              "genres": [
                "喜剧",
                "奇幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#120818",
                "mid": "#e0459a",
                "accent": "#3fbfae",
                "alt": "#3fbfae",
                "lum": 0.1
              }
            },
            {
              "id": "movie:5",
              "title": "花样年华",
              "original": "In the Mood for Love",
              "year": 2000,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 98,
              "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
              "tagline": "如果我多一张船票",
              "genres": [
                "剧情",
                "爱情"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#180c0e",
                "mid": "#b8394f",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:6",
              "title": "奥本海默",
              "original": "Oppenheimer",
              "year": 2023,
              "kind": "movie",
              "rating": 8.6,
              "runtime": 181,
              "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
              "tagline": "我成了死神",
              "genres": [
                "传记",
                "历史"
              ],
              "favorite": true,
              "progress": {
                "pos": 3720,
                "dur": 10860
              },
              "quality": "4K",
              "palette": {
                "base": "#100e12",
                "mid": "#c9a24a",
                "accent": "#8c3b2a",
                "alt": "#8c3b2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:7",
              "title": "疯狂的麦克斯：狂暴之路",
              "original": "Mad Max: Fury Road",
              "year": 2015,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 120,
              "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
              "tagline": "谁杀死了世界",
              "genres": [
                "动作",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#210e06",
                "mid": "#e2622a",
                "accent": "#4d6f8a",
                "alt": "#4d6f8a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:8",
              "title": "寄生虫",
              "original": "Parasite",
              "year": 2019,
              "kind": "movie",
              "rating": 8.8,
              "runtime": 132,
              "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
              "tagline": "有钱所以善良",
              "genres": [
                "剧情",
                "惊悚"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c100c",
                "mid": "#7d8a63",
                "accent": "#c9c2a8",
                "alt": "#c9c2a8",
                "lum": 0.1
              }
            },
            {
              "id": "movie:9",
              "title": "千与千寻",
              "original": "Spirited Away",
              "year": 2001,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 125,
              "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
              "tagline": "名字被夺走就回不去了",
              "genres": [
                "动画",
                "奇幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a1416",
                "mid": "#4fa8a0",
                "accent": "#e2b45c",
                "alt": "#e2b45c",
                "lum": 0.5
              }
            },
            {
              "id": "movie:10",
              "title": "教父",
              "original": "The Godfather",
              "year": 1972,
              "kind": "movie",
              "rating": 9.3,
              "runtime": 175,
              "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
              "tagline": "我会给他一个无法拒绝的条件",
              "genres": [
                "剧情",
                "犯罪"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c0908",
                "mid": "#8a6a3a",
                "accent": "#3a2a1a",
                "alt": "#3a2a1a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:11",
              "title": "黑暗骑士",
              "original": "The Dark Knight",
              "year": 2008,
              "kind": "movie",
              "rating": 9.2,
              "runtime": 152,
              "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
              "tagline": "为什么这么严肃",
              "genres": [
                "动作",
                "犯罪"
              ],
              "favorite": false,
              "progress": {
                "pos": 2400,
                "dur": 9120
              },
              "quality": "1080p",
              "palette": {
                "base": "#080b0e",
                "mid": "#4a5a6a",
                "accent": "#8a9aa8",
                "alt": "#8a9aa8",
                "lum": 0.9
              }
            },
            {
              "id": "movie:12",
              "title": "布达佩斯大饭店",
              "original": "The Grand Budapest Hotel",
              "year": 2014,
              "kind": "movie",
              "rating": 8.9,
              "runtime": 99,
              "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
              "tagline": "文明的微光",
              "genres": [
                "剧情",
                "喜剧"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#221020",
                "mid": "#e08a9a",
                "accent": "#f0c98a",
                "alt": "#f0c98a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:13",
              "title": "爱乐之城",
              "original": "La La Land",
              "year": 2016,
              "kind": "movie",
              "rating": 8.4,
              "runtime": 128,
              "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
              "tagline": "致那些做梦的人",
              "genres": [
                "爱情",
                "音乐"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a0e28",
                "mid": "#5a6ad0",
                "accent": "#e0a0b8",
                "alt": "#e0a0b8",
                "lum": 0.1
              }
            },
            {
              "id": "movie:14",
              "title": "流浪地球 2",
              "original": "The Wandering Earth II",
              "year": 2023,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 173,
              "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
              "tagline": "没有人的文明毫无意义",
              "genres": [
                "灾难",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K",
              "palette": {
                "base": "#080e14",
                "mid": "#3a7f9a",
                "accent": "#c25a3a",
                "alt": "#c25a3a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:15",
              "title": "让子弹飞",
              "original": "Let the Bullets Fly",
              "year": 2010,
              "kind": "movie",
              "rating": 9,
              "runtime": 132,
              "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
              "tagline": "霸气侧漏",
              "genres": [
                "动作",
                "喜剧"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#160c08",
                "mid": "#b03a2a",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:16",
              "title": "卧虎藏龙",
              "original": "Crouching Tiger, Hidden Dragon",
              "year": 2000,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 120,
              "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
              "tagline": "把手握紧，里面什么都没有",
              "genres": [
                "剧情",
                "武侠"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a100c",
                "mid": "#5f8a5a",
                "accent": "#c9d6b8",
                "alt": "#c9d6b8",
                "lum": 0.5
              }
            },
            {
              "id": "movie:17",
              "title": "蜘蛛侠：平行宇宙",
              "original": "Spider-Man: Into the Spider-Verse",
              "year": 2018,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 117,
              "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
              "tagline": "谁都能戴上面具",
              "genres": [
                "动作",
                "动画"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#170b22",
                "mid": "#e02f6a",
                "accent": "#3fd0e0",
                "alt": "#3fd0e0",
                "lum": 0.5
              }
            },
            {
              "id": "movie:18",
              "title": "盗梦空间",
              "original": "Inception",
              "year": 2010,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 148,
              "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
              "tagline": "梦是唯一真实的",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c25a2a",
                "alt": "#c25a2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:19",
              "title": "敦刻尔克",
              "original": "Dunkirk",
              "year": 2017,
              "kind": "movie",
              "rating": 8.4,
              "runtime": 106,
              "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
              "tagline": "活下去就是胜利",
              "genres": [
                "剧情",
                "战争"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0e1216",
                "mid": "#6a8aa0",
                "accent": "#c9b06a",
                "alt": "#c9b06a",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:3",
          "name": "科幻电影",
          "subtitle": "关于时间、空间与机器",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:3",
          "items": [
            {
              "id": "movie:1",
              "title": "沙丘",
              "original": "Dune",
              "year": 2021,
              "kind": "movie",
              "rating": 8,
              "runtime": 155,
              "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
              "tagline": "恐惧是思维的杀手",
              "genres": [
                "冒险",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#2b1a0c",
                "mid": "#c98b3e",
                "accent": "#7a4a1c",
                "alt": "#7a4a1c",
                "lum": 0.5
              }
            },
            {
              "id": "movie:2",
              "title": "银翼杀手 2049",
              "original": "Blade Runner 2049",
              "year": 2017,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 164,
              "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
              "tagline": "所有答案都埋在雨里",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#160e14",
                "mid": "#e0762f",
                "accent": "#4a2b6b",
                "alt": "#4a2b6b",
                "lum": 0.9
              }
            },
            {
              "id": "movie:3",
              "title": "星际穿越",
              "original": "Interstellar",
              "year": 2014,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 169,
              "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
              "tagline": "不要温和地走进那个良夜",
              "genres": [
                "剧情",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#080e18",
                "mid": "#5f7fbf",
                "accent": "#c9d6ea",
                "alt": "#c9d6ea",
                "lum": 0.5
              }
            },
            {
              "id": "movie:7",
              "title": "疯狂的麦克斯：狂暴之路",
              "original": "Mad Max: Fury Road",
              "year": 2015,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 120,
              "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
              "tagline": "谁杀死了世界",
              "genres": [
                "动作",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#210e06",
                "mid": "#e2622a",
                "accent": "#4d6f8a",
                "alt": "#4d6f8a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:14",
              "title": "流浪地球 2",
              "original": "The Wandering Earth II",
              "year": 2023,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 173,
              "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
              "tagline": "没有人的文明毫无意义",
              "genres": [
                "灾难",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K",
              "palette": {
                "base": "#080e14",
                "mid": "#3a7f9a",
                "accent": "#c25a3a",
                "alt": "#c25a3a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:18",
              "title": "盗梦空间",
              "original": "Inception",
              "year": 2010,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 148,
              "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
              "tagline": "梦是唯一真实的",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c25a2a",
                "alt": "#c25a2a",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:4",
          "name": "喜剧电影",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:3",
          "items": [
            {
              "id": "movie:4",
              "title": "瞬息全宇宙",
              "original": "Everything Everywhere All at Once",
              "year": 2022,
              "kind": "movie",
              "rating": 8.2,
              "runtime": 139,
              "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
              "tagline": "每一个选择都是一个宇宙",
              "genres": [
                "喜剧",
                "奇幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#120818",
                "mid": "#e0459a",
                "accent": "#3fbfae",
                "alt": "#3fbfae",
                "lum": 0.1
              }
            },
            {
              "id": "movie:12",
              "title": "布达佩斯大饭店",
              "original": "The Grand Budapest Hotel",
              "year": 2014,
              "kind": "movie",
              "rating": 8.9,
              "runtime": 99,
              "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
              "tagline": "文明的微光",
              "genres": [
                "剧情",
                "喜剧"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#221020",
                "mid": "#e08a9a",
                "accent": "#f0c98a",
                "alt": "#f0c98a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:15",
              "title": "让子弹飞",
              "original": "Let the Bullets Fly",
              "year": 2010,
              "kind": "movie",
              "rating": 9,
              "runtime": 132,
              "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
              "tagline": "霸气侧漏",
              "genres": [
                "动作",
                "喜剧"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#160c08",
                "mid": "#b03a2a",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:5",
          "name": "高分电影",
          "subtitle": "评分 8.4 以上，用网格摊开",
          "type": "list",
          "source": "rule",
          "layout": "grid",
          "section": "section:3",
          "items": [
            {
              "id": "movie:3",
              "title": "星际穿越",
              "original": "Interstellar",
              "year": 2014,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 169,
              "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
              "tagline": "不要温和地走进那个良夜",
              "genres": [
                "剧情",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#080e18",
                "mid": "#5f7fbf",
                "accent": "#c9d6ea",
                "alt": "#c9d6ea",
                "lum": 0.5
              }
            },
            {
              "id": "movie:5",
              "title": "花样年华",
              "original": "In the Mood for Love",
              "year": 2000,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 98,
              "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
              "tagline": "如果我多一张船票",
              "genres": [
                "剧情",
                "爱情"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#180c0e",
                "mid": "#b8394f",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:6",
              "title": "奥本海默",
              "original": "Oppenheimer",
              "year": 2023,
              "kind": "movie",
              "rating": 8.6,
              "runtime": 181,
              "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
              "tagline": "我成了死神",
              "genres": [
                "传记",
                "历史"
              ],
              "favorite": true,
              "progress": {
                "pos": 3720,
                "dur": 10860
              },
              "quality": "4K",
              "palette": {
                "base": "#100e12",
                "mid": "#c9a24a",
                "accent": "#8c3b2a",
                "alt": "#8c3b2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:7",
              "title": "疯狂的麦克斯：狂暴之路",
              "original": "Mad Max: Fury Road",
              "year": 2015,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 120,
              "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
              "tagline": "谁杀死了世界",
              "genres": [
                "动作",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#210e06",
                "mid": "#e2622a",
                "accent": "#4d6f8a",
                "alt": "#4d6f8a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:8",
              "title": "寄生虫",
              "original": "Parasite",
              "year": 2019,
              "kind": "movie",
              "rating": 8.8,
              "runtime": 132,
              "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
              "tagline": "有钱所以善良",
              "genres": [
                "剧情",
                "惊悚"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c100c",
                "mid": "#7d8a63",
                "accent": "#c9c2a8",
                "alt": "#c9c2a8",
                "lum": 0.1
              }
            },
            {
              "id": "movie:9",
              "title": "千与千寻",
              "original": "Spirited Away",
              "year": 2001,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 125,
              "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
              "tagline": "名字被夺走就回不去了",
              "genres": [
                "动画",
                "奇幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a1416",
                "mid": "#4fa8a0",
                "accent": "#e2b45c",
                "alt": "#e2b45c",
                "lum": 0.5
              }
            },
            {
              "id": "movie:10",
              "title": "教父",
              "original": "The Godfather",
              "year": 1972,
              "kind": "movie",
              "rating": 9.3,
              "runtime": 175,
              "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
              "tagline": "我会给他一个无法拒绝的条件",
              "genres": [
                "剧情",
                "犯罪"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c0908",
                "mid": "#8a6a3a",
                "accent": "#3a2a1a",
                "alt": "#3a2a1a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:11",
              "title": "黑暗骑士",
              "original": "The Dark Knight",
              "year": 2008,
              "kind": "movie",
              "rating": 9.2,
              "runtime": 152,
              "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
              "tagline": "为什么这么严肃",
              "genres": [
                "动作",
                "犯罪"
              ],
              "favorite": false,
              "progress": {
                "pos": 2400,
                "dur": 9120
              },
              "quality": "1080p",
              "palette": {
                "base": "#080b0e",
                "mid": "#4a5a6a",
                "accent": "#8a9aa8",
                "alt": "#8a9aa8",
                "lum": 0.9
              }
            },
            {
              "id": "movie:12",
              "title": "布达佩斯大饭店",
              "original": "The Grand Budapest Hotel",
              "year": 2014,
              "kind": "movie",
              "rating": 8.9,
              "runtime": 99,
              "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
              "tagline": "文明的微光",
              "genres": [
                "剧情",
                "喜剧"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#221020",
                "mid": "#e08a9a",
                "accent": "#f0c98a",
                "alt": "#f0c98a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:15",
              "title": "让子弹飞",
              "original": "Let the Bullets Fly",
              "year": 2010,
              "kind": "movie",
              "rating": 9,
              "runtime": 132,
              "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
              "tagline": "霸气侧漏",
              "genres": [
                "动作",
                "喜剧"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#160c08",
                "mid": "#b03a2a",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:17",
              "title": "蜘蛛侠：平行宇宙",
              "original": "Spider-Man: Into the Spider-Verse",
              "year": 2018,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 117,
              "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
              "tagline": "谁都能戴上面具",
              "genres": [
                "动作",
                "动画"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#170b22",
                "mid": "#e02f6a",
                "accent": "#3fd0e0",
                "alt": "#3fd0e0",
                "lum": 0.5
              }
            },
            {
              "id": "movie:18",
              "title": "盗梦空间",
              "original": "Inception",
              "year": 2010,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 148,
              "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
              "tagline": "梦是唯一真实的",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c25a2a",
                "alt": "#c25a2a",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:6",
          "name": "奥斯卡获奖",
          "subtitle": "手动收藏的获奖片单",
          "type": "awards",
          "source": "manual",
          "layout": "rail",
          "section": "section:4",
          "items": [
            {
              "id": "movie:6",
              "title": "奥本海默",
              "original": "Oppenheimer",
              "year": 2023,
              "kind": "movie",
              "rating": 8.6,
              "runtime": 181,
              "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
              "tagline": "我成了死神",
              "genres": [
                "传记",
                "历史"
              ],
              "favorite": true,
              "progress": {
                "pos": 3720,
                "dur": 10860
              },
              "quality": "4K",
              "palette": {
                "base": "#100e12",
                "mid": "#c9a24a",
                "accent": "#8c3b2a",
                "alt": "#8c3b2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:8",
              "title": "寄生虫",
              "original": "Parasite",
              "year": 2019,
              "kind": "movie",
              "rating": 8.8,
              "runtime": 132,
              "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
              "tagline": "有钱所以善良",
              "genres": [
                "剧情",
                "惊悚"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c100c",
                "mid": "#7d8a63",
                "accent": "#c9c2a8",
                "alt": "#c9c2a8",
                "lum": 0.1
              }
            },
            {
              "id": "movie:10",
              "title": "教父",
              "original": "The Godfather",
              "year": 1972,
              "kind": "movie",
              "rating": 9.3,
              "runtime": 175,
              "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
              "tagline": "我会给他一个无法拒绝的条件",
              "genres": [
                "剧情",
                "犯罪"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c0908",
                "mid": "#8a6a3a",
                "accent": "#3a2a1a",
                "alt": "#3a2a1a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:13",
              "title": "爱乐之城",
              "original": "La La Land",
              "year": 2016,
              "kind": "movie",
              "rating": 8.4,
              "runtime": 128,
              "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
              "tagline": "致那些做梦的人",
              "genres": [
                "爱情",
                "音乐"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a0e28",
                "mid": "#5a6ad0",
                "accent": "#e0a0b8",
                "alt": "#e0a0b8",
                "lum": 0.1
              }
            }
          ]
        },
        {
          "id": "collection:7",
          "name": "我的收藏",
          "subtitle": "你亲手标记的",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:4",
          "items": [
            {
              "id": "movie:5",
              "title": "花样年华",
              "original": "In the Mood for Love",
              "year": 2000,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 98,
              "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
              "tagline": "如果我多一张船票",
              "genres": [
                "剧情",
                "爱情"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#180c0e",
                "mid": "#b8394f",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:6",
              "title": "奥本海默",
              "original": "Oppenheimer",
              "year": 2023,
              "kind": "movie",
              "rating": 8.6,
              "runtime": 181,
              "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
              "tagline": "我成了死神",
              "genres": [
                "传记",
                "历史"
              ],
              "favorite": true,
              "progress": {
                "pos": 3720,
                "dur": 10860
              },
              "quality": "4K",
              "palette": {
                "base": "#100e12",
                "mid": "#c9a24a",
                "accent": "#8c3b2a",
                "alt": "#8c3b2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:7",
              "title": "疯狂的麦克斯：狂暴之路",
              "original": "Mad Max: Fury Road",
              "year": 2015,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 120,
              "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
              "tagline": "谁杀死了世界",
              "genres": [
                "动作",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#210e06",
                "mid": "#e2622a",
                "accent": "#4d6f8a",
                "alt": "#4d6f8a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:8",
              "title": "寄生虫",
              "original": "Parasite",
              "year": 2019,
              "kind": "movie",
              "rating": 8.8,
              "runtime": 132,
              "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
              "tagline": "有钱所以善良",
              "genres": [
                "剧情",
                "惊悚"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c100c",
                "mid": "#7d8a63",
                "accent": "#c9c2a8",
                "alt": "#c9c2a8",
                "lum": 0.1
              }
            },
            {
              "id": "movie:9",
              "title": "千与千寻",
              "original": "Spirited Away",
              "year": 2001,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 125,
              "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
              "tagline": "名字被夺走就回不去了",
              "genres": [
                "动画",
                "奇幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a1416",
                "mid": "#4fa8a0",
                "accent": "#e2b45c",
                "alt": "#e2b45c",
                "lum": 0.5
              }
            },
            {
              "id": "movie:10",
              "title": "教父",
              "original": "The Godfather",
              "year": 1972,
              "kind": "movie",
              "rating": 9.3,
              "runtime": 175,
              "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
              "tagline": "我会给他一个无法拒绝的条件",
              "genres": [
                "剧情",
                "犯罪"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c0908",
                "mid": "#8a6a3a",
                "accent": "#3a2a1a",
                "alt": "#3a2a1a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:17",
              "title": "蜘蛛侠：平行宇宙",
              "original": "Spider-Man: Into the Spider-Verse",
              "year": 2018,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 117,
              "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
              "tagline": "谁都能戴上面具",
              "genres": [
                "动作",
                "动画"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#170b22",
                "mid": "#e02f6a",
                "accent": "#3fd0e0",
                "alt": "#3fd0e0",
                "lum": 0.5
              }
            },
            {
              "id": "movie:18",
              "title": "盗梦空间",
              "original": "Inception",
              "year": 2010,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 148,
              "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
              "tagline": "梦是唯一真实的",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c25a2a",
                "alt": "#c25a2a",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:8",
          "name": "JARVIS 推荐",
          "subtitle": "看了你最近标记的作品",
          "type": "ai",
          "source": "ai",
          "layout": "rail",
          "section": "section:4",
          "items": [
            {
              "id": "movie:4",
              "title": "瞬息全宇宙",
              "original": "Everything Everywhere All at Once",
              "year": 2022,
              "kind": "movie",
              "rating": 8.2,
              "runtime": 139,
              "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
              "tagline": "每一个选择都是一个宇宙",
              "genres": [
                "喜剧",
                "奇幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#120818",
                "mid": "#e0459a",
                "accent": "#3fbfae",
                "alt": "#3fbfae",
                "lum": 0.1
              }
            },
            {
              "id": "movie:7",
              "title": "疯狂的麦克斯：狂暴之路",
              "original": "Mad Max: Fury Road",
              "year": 2015,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 120,
              "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
              "tagline": "谁杀死了世界",
              "genres": [
                "动作",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#210e06",
                "mid": "#e2622a",
                "accent": "#4d6f8a",
                "alt": "#4d6f8a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:13",
              "title": "爱乐之城",
              "original": "La La Land",
              "year": 2016,
              "kind": "movie",
              "rating": 8.4,
              "runtime": 128,
              "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
              "tagline": "致那些做梦的人",
              "genres": [
                "爱情",
                "音乐"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a0e28",
                "mid": "#5a6ad0",
                "accent": "#e0a0b8",
                "alt": "#e0a0b8",
                "lum": 0.1
              }
            },
            {
              "id": "movie:12",
              "title": "布达佩斯大饭店",
              "original": "The Grand Budapest Hotel",
              "year": 2014,
              "kind": "movie",
              "rating": 8.9,
              "runtime": 99,
              "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
              "tagline": "文明的微光",
              "genres": [
                "剧情",
                "喜剧"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#221020",
                "mid": "#e08a9a",
                "accent": "#f0c98a",
                "alt": "#f0c98a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:17",
              "title": "蜘蛛侠：平行宇宙",
              "original": "Spider-Man: Into the Spider-Verse",
              "year": 2018,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 117,
              "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
              "tagline": "谁都能戴上面具",
              "genres": [
                "动作",
                "动画"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#170b22",
                "mid": "#e02f6a",
                "accent": "#3fd0e0",
                "alt": "#3fd0e0",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:9",
          "name": "诺兰作品集",
          "subtitle": "时间线总是被折叠",
          "type": "director",
          "source": "manual",
          "layout": "shelf",
          "section": "section:2",
          "items": [
            {
              "id": "movie:3",
              "title": "星际穿越",
              "original": "Interstellar",
              "year": 2014,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 169,
              "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
              "tagline": "不要温和地走进那个良夜",
              "genres": [
                "剧情",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#080e18",
                "mid": "#5f7fbf",
                "accent": "#c9d6ea",
                "alt": "#c9d6ea",
                "lum": 0.5
              }
            },
            {
              "id": "movie:18",
              "title": "盗梦空间",
              "original": "Inception",
              "year": 2010,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 148,
              "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
              "tagline": "梦是唯一真实的",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c25a2a",
                "alt": "#c25a2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:19",
              "title": "敦刻尔克",
              "original": "Dunkirk",
              "year": 2017,
              "kind": "movie",
              "rating": 8.4,
              "runtime": 106,
              "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
              "tagline": "活下去就是胜利",
              "genres": [
                "剧情",
                "战争"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0e1216",
                "mid": "#6a8aa0",
                "accent": "#c9b06a",
                "alt": "#c9b06a",
                "lum": 0.5
              }
            },
            {
              "id": "movie:6",
              "title": "奥本海默",
              "original": "Oppenheimer",
              "year": 2023,
              "kind": "movie",
              "rating": 8.6,
              "runtime": 181,
              "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
              "tagline": "我成了死神",
              "genres": [
                "传记",
                "历史"
              ],
              "favorite": true,
              "progress": {
                "pos": 3720,
                "dur": 10860
              },
              "quality": "4K",
              "palette": {
                "base": "#100e12",
                "mid": "#c9a24a",
                "accent": "#8c3b2a",
                "alt": "#8c3b2a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:11",
              "title": "黑暗骑士",
              "original": "The Dark Knight",
              "year": 2008,
              "kind": "movie",
              "rating": 9.2,
              "runtime": 152,
              "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
              "tagline": "为什么这么严肃",
              "genres": [
                "动作",
                "犯罪"
              ],
              "favorite": false,
              "progress": {
                "pos": 2400,
                "dur": 9120
              },
              "quality": "1080p",
              "palette": {
                "base": "#080b0e",
                "mid": "#4a5a6a",
                "accent": "#8a9aa8",
                "alt": "#8a9aa8",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:10",
          "name": "我的 4K 收藏",
          "subtitle": "4K HDR / Dolby Vision",
          "type": "quality",
          "source": "rule",
          "layout": "featured",
          "section": "section:2",
          "items": [
            {
              "id": "movie:1",
              "title": "沙丘",
              "original": "Dune",
              "year": 2021,
              "kind": "movie",
              "rating": 8,
              "runtime": 155,
              "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
              "tagline": "恐惧是思维的杀手",
              "genres": [
                "冒险",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#2b1a0c",
                "mid": "#c98b3e",
                "accent": "#7a4a1c",
                "alt": "#7a4a1c",
                "lum": 0.5
              }
            },
            {
              "id": "movie:2",
              "title": "银翼杀手 2049",
              "original": "Blade Runner 2049",
              "year": 2017,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 164,
              "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
              "tagline": "所有答案都埋在雨里",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#160e14",
                "mid": "#e0762f",
                "accent": "#4a2b6b",
                "alt": "#4a2b6b",
                "lum": 0.9
              }
            },
            {
              "id": "movie:17",
              "title": "蜘蛛侠：平行宇宙",
              "original": "Spider-Man: Into the Spider-Verse",
              "year": 2018,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 117,
              "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
              "tagline": "谁都能戴上面具",
              "genres": [
                "动作",
                "动画"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#170b22",
                "mid": "#e02f6a",
                "accent": "#3fd0e0",
                "alt": "#3fd0e0",
                "lum": 0.5
              }
            },
            {
              "id": "movie:18",
              "title": "盗梦空间",
              "original": "Inception",
              "year": 2010,
              "kind": "movie",
              "rating": 9.4,
              "runtime": 148,
              "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
              "tagline": "梦是唯一真实的",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c25a2a",
                "alt": "#c25a2a",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:11",
          "name": "雨夜观影",
          "subtitle": "适合下雨天重看的电影",
          "type": "theme",
          "source": "ai",
          "layout": "featured",
          "section": "section:2",
          "items": [
            {
              "id": "movie:2",
              "title": "银翼杀手 2049",
              "original": "Blade Runner 2049",
              "year": 2017,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 164,
              "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
              "tagline": "所有答案都埋在雨里",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "4K HDR",
              "palette": {
                "base": "#160e14",
                "mid": "#e0762f",
                "accent": "#4a2b6b",
                "alt": "#4a2b6b",
                "lum": 0.9
              }
            },
            {
              "id": "movie:5",
              "title": "花样年华",
              "original": "In the Mood for Love",
              "year": 2000,
              "kind": "movie",
              "rating": 8.7,
              "runtime": 98,
              "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
              "tagline": "如果我多一张船票",
              "genres": [
                "剧情",
                "爱情"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#180c0e",
                "mid": "#b8394f",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.9
              }
            },
            {
              "id": "movie:16",
              "title": "卧虎藏龙",
              "original": "Crouching Tiger, Hidden Dragon",
              "year": 2000,
              "kind": "movie",
              "rating": 8.3,
              "runtime": 120,
              "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
              "tagline": "把手握紧，里面什么都没有",
              "genres": [
                "剧情",
                "武侠"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a100c",
                "mid": "#5f8a5a",
                "accent": "#c9d6b8",
                "alt": "#c9d6b8",
                "lum": 0.5
              }
            },
            {
              "id": "series:20",
              "title": "漫长的季节",
              "original": "The Long Season",
              "year": 2023,
              "kind": "series",
              "rating": 9.4,
              "runtime": 60,
              "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
              "tagline": "打个响指吧",
              "genres": [
                "剧情",
                "悬疑"
              ],
              "favorite": false,
              "progress": {
                "pos": 2520,
                "dur": 3600
              },
              "quality": "4K",
              "palette": {
                "base": "#100c08",
                "mid": "#8a7a4a",
                "accent": "#c98b3e",
                "alt": "#c98b3e",
                "lum": 0.9
              }
            },
            {
              "id": "movie:8",
              "title": "寄生虫",
              "original": "Parasite",
              "year": 2019,
              "kind": "movie",
              "rating": 8.8,
              "runtime": 132,
              "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
              "tagline": "有钱所以善良",
              "genres": [
                "剧情",
                "惊悚"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0c100c",
                "mid": "#7d8a63",
                "accent": "#c9c2a8",
                "alt": "#c9c2a8",
                "lum": 0.1
              }
            },
            {
              "id": "movie:13",
              "title": "爱乐之城",
              "original": "La La Land",
              "year": 2016,
              "kind": "movie",
              "rating": 8.4,
              "runtime": 128,
              "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
              "tagline": "致那些做梦的人",
              "genres": [
                "爱情",
                "音乐"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a0e28",
                "mid": "#5a6ad0",
                "accent": "#e0a0b8",
                "alt": "#e0a0b8",
                "lum": 0.1
              }
            }
          ]
        }
      ]
    },
    "series": {
      "id": "series",
      "name": "剧集",
      "theme": "neutral",
      "moreLabel": "查看全部剧集",
      "heroItems": [
        {
          "id": "series:20",
          "title": "漫长的季节",
          "original": "The Long Season",
          "year": 2023,
          "kind": "series",
          "rating": 9.4,
          "runtime": 60,
          "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
          "tagline": "打个响指吧",
          "genres": [
            "剧情",
            "悬疑"
          ],
          "favorite": false,
          "progress": {
            "pos": 2520,
            "dur": 3600
          },
          "quality": "4K",
          "palette": {
            "base": "#100c08",
            "mid": "#8a7a4a",
            "accent": "#c98b3e",
            "alt": "#c98b3e",
            "lum": 0.9
          }
        },
        {
          "id": "series:21",
          "title": "三体",
          "original": "Three-Body",
          "year": 2023,
          "kind": "series",
          "rating": 8.5,
          "runtime": 45,
          "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
          "tagline": "不要回答",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 720,
            "dur": 2700
          },
          "quality": "4K",
          "palette": {
            "base": "#060a10",
            "mid": "#2f5f8a",
            "accent": "#9ac9e0",
            "alt": "#9ac9e0",
            "lum": 0.5
          }
        },
        {
          "id": "series:22",
          "title": "权力的游戏",
          "original": "Game of Thrones",
          "year": 2011,
          "kind": "series",
          "rating": 9.5,
          "runtime": 57,
          "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
          "tagline": "凛冬将至",
          "genres": [
            "剧情",
            "奇幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1800,
            "dur": 3420
          },
          "quality": "1080p",
          "palette": {
            "base": "#0b0f13",
            "mid": "#5a6a7a",
            "accent": "#b08a5a",
            "alt": "#b08a5a",
            "lum": 0.1
          }
        }
      ],
      "sections": [
        {
          "section": {
            "id": "section:5",
            "name": "继续追",
            "kind": "system",
            "visible": 1,
            "channel": "series"
          },
          "collections": [
            {
              "id": "collection:12",
              "name": "正在追",
              "subtitle": "还没追完的",
              "type": "list",
              "source": "rule",
              "layout": "continue",
              "section": "section:5",
              "items": [
                {
                  "id": "series:20",
                  "title": "漫长的季节",
                  "original": "The Long Season",
                  "year": 2023,
                  "kind": "series",
                  "rating": 9.4,
                  "runtime": 60,
                  "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
                  "tagline": "打个响指吧",
                  "genres": [
                    "剧情",
                    "悬疑"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2520,
                    "dur": 3600
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100c08",
                    "mid": "#8a7a4a",
                    "accent": "#c98b3e",
                    "alt": "#c98b3e",
                    "lum": 0.9
                  }
                },
                {
                  "id": "series:21",
                  "title": "三体",
                  "original": "Three-Body",
                  "year": 2023,
                  "kind": "series",
                  "rating": 8.5,
                  "runtime": 45,
                  "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
                  "tagline": "不要回答",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 720,
                    "dur": 2700
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#060a10",
                    "mid": "#2f5f8a",
                    "accent": "#9ac9e0",
                    "alt": "#9ac9e0",
                    "lum": 0.5
                  }
                },
                {
                  "id": "series:22",
                  "title": "权力的游戏",
                  "original": "Game of Thrones",
                  "year": 2011,
                  "kind": "series",
                  "rating": 9.5,
                  "runtime": 57,
                  "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
                  "tagline": "凛冬将至",
                  "genres": [
                    "剧情",
                    "奇幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 1800,
                    "dur": 3420
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#0b0f13",
                    "mid": "#5a6a7a",
                    "accent": "#b08a5a",
                    "alt": "#b08a5a",
                    "lum": 0.1
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:6",
            "name": "浏览",
            "kind": "system",
            "visible": 1,
            "channel": "series"
          },
          "collections": [
            {
              "id": "collection:13",
              "name": "高分剧集",
              "subtitle": "评分 9.0 以上",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:6",
              "items": [
                {
                  "id": "series:20",
                  "title": "漫长的季节",
                  "original": "The Long Season",
                  "year": 2023,
                  "kind": "series",
                  "rating": 9.4,
                  "runtime": 60,
                  "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
                  "tagline": "打个响指吧",
                  "genres": [
                    "剧情",
                    "悬疑"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2520,
                    "dur": 3600
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100c08",
                    "mid": "#8a7a4a",
                    "accent": "#c98b3e",
                    "alt": "#c98b3e",
                    "lum": 0.9
                  }
                },
                {
                  "id": "series:22",
                  "title": "权力的游戏",
                  "original": "Game of Thrones",
                  "year": 2011,
                  "kind": "series",
                  "rating": 9.5,
                  "runtime": 57,
                  "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
                  "tagline": "凛冬将至",
                  "genres": [
                    "剧情",
                    "奇幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 1800,
                    "dur": 3420
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#0b0f13",
                    "mid": "#5a6a7a",
                    "accent": "#b08a5a",
                    "alt": "#b08a5a",
                    "lum": 0.1
                  }
                },
                {
                  "id": "series:23",
                  "title": "绝命毒师",
                  "original": "Breaking Bad",
                  "year": 2008,
                  "kind": "series",
                  "rating": 9.6,
                  "runtime": 47,
                  "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
                  "tagline": "我不是在赚钱，我是在建造",
                  "genres": [
                    "剧情",
                    "犯罪"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#161006",
                    "mid": "#c9a83a",
                    "accent": "#5a5a2a",
                    "alt": "#5a5a2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "series:24",
                  "title": "黑镜",
                  "original": "Black Mirror",
                  "year": 2011,
                  "kind": "series",
                  "rating": 9,
                  "runtime": 60,
                  "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
                  "tagline": "每一集都是一面镜子",
                  "genres": [
                    "惊悚",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#080c10",
                    "mid": "#3a6a9a",
                    "accent": "#e04a5a",
                    "alt": "#e04a5a",
                    "lum": 0.5
                  }
                }
              ]
            },
            {
              "id": "collection:14",
              "name": "国产剧",
              "subtitle": "",
              "type": "list",
              "source": "manual",
              "layout": "rail",
              "section": "section:6",
              "items": [
                {
                  "id": "series:20",
                  "title": "漫长的季节",
                  "original": "The Long Season",
                  "year": 2023,
                  "kind": "series",
                  "rating": 9.4,
                  "runtime": 60,
                  "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
                  "tagline": "打个响指吧",
                  "genres": [
                    "剧情",
                    "悬疑"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2520,
                    "dur": 3600
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#100c08",
                    "mid": "#8a7a4a",
                    "accent": "#c98b3e",
                    "alt": "#c98b3e",
                    "lum": 0.9
                  }
                },
                {
                  "id": "series:21",
                  "title": "三体",
                  "original": "Three-Body",
                  "year": 2023,
                  "kind": "series",
                  "rating": 8.5,
                  "runtime": 45,
                  "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
                  "tagline": "不要回答",
                  "genres": [
                    "悬疑",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 720,
                    "dur": 2700
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#060a10",
                    "mid": "#2f5f8a",
                    "accent": "#9ac9e0",
                    "alt": "#9ac9e0",
                    "lum": 0.5
                  }
                }
              ]
            },
            {
              "id": "collection:15",
              "name": "美剧",
              "subtitle": "",
              "type": "list",
              "source": "manual",
              "layout": "rail",
              "section": "section:6",
              "items": [
                {
                  "id": "series:22",
                  "title": "权力的游戏",
                  "original": "Game of Thrones",
                  "year": 2011,
                  "kind": "series",
                  "rating": 9.5,
                  "runtime": 57,
                  "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
                  "tagline": "凛冬将至",
                  "genres": [
                    "剧情",
                    "奇幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 1800,
                    "dur": 3420
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#0b0f13",
                    "mid": "#5a6a7a",
                    "accent": "#b08a5a",
                    "alt": "#b08a5a",
                    "lum": 0.1
                  }
                },
                {
                  "id": "series:23",
                  "title": "绝命毒师",
                  "original": "Breaking Bad",
                  "year": 2008,
                  "kind": "series",
                  "rating": 9.6,
                  "runtime": 47,
                  "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
                  "tagline": "我不是在赚钱，我是在建造",
                  "genres": [
                    "剧情",
                    "犯罪"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#161006",
                    "mid": "#c9a83a",
                    "accent": "#5a5a2a",
                    "alt": "#5a5a2a",
                    "lum": 0.9
                  }
                },
                {
                  "id": "series:24",
                  "title": "黑镜",
                  "original": "Black Mirror",
                  "year": 2011,
                  "kind": "series",
                  "rating": 9,
                  "runtime": 60,
                  "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
                  "tagline": "每一集都是一面镜子",
                  "genres": [
                    "惊悚",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#080c10",
                    "mid": "#3a6a9a",
                    "accent": "#e04a5a",
                    "alt": "#e04a5a",
                    "lum": 0.5
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:7",
            "name": "我的剧集",
            "kind": "system",
            "visible": 1,
            "channel": "series"
          },
          "collections": [
            {
              "id": "collection:16",
              "name": "我的收藏",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:7",
              "items": [
                {
                  "id": "series:23",
                  "title": "绝命毒师",
                  "original": "Breaking Bad",
                  "year": 2008,
                  "kind": "series",
                  "rating": 9.6,
                  "runtime": 47,
                  "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
                  "tagline": "我不是在赚钱，我是在建造",
                  "genres": [
                    "剧情",
                    "犯罪"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#161006",
                    "mid": "#c9a83a",
                    "accent": "#5a5a2a",
                    "alt": "#5a5a2a",
                    "lum": 0.9
                  }
                }
              ]
            }
          ]
        }
      ],
      "collections": [
        {
          "id": "collection:12",
          "name": "正在追",
          "subtitle": "还没追完的",
          "type": "list",
          "source": "rule",
          "layout": "continue",
          "section": "section:5",
          "items": [
            {
              "id": "series:20",
              "title": "漫长的季节",
              "original": "The Long Season",
              "year": 2023,
              "kind": "series",
              "rating": 9.4,
              "runtime": 60,
              "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
              "tagline": "打个响指吧",
              "genres": [
                "剧情",
                "悬疑"
              ],
              "favorite": false,
              "progress": {
                "pos": 2520,
                "dur": 3600
              },
              "quality": "4K",
              "palette": {
                "base": "#100c08",
                "mid": "#8a7a4a",
                "accent": "#c98b3e",
                "alt": "#c98b3e",
                "lum": 0.9
              }
            },
            {
              "id": "series:21",
              "title": "三体",
              "original": "Three-Body",
              "year": 2023,
              "kind": "series",
              "rating": 8.5,
              "runtime": 45,
              "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
              "tagline": "不要回答",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 720,
                "dur": 2700
              },
              "quality": "4K",
              "palette": {
                "base": "#060a10",
                "mid": "#2f5f8a",
                "accent": "#9ac9e0",
                "alt": "#9ac9e0",
                "lum": 0.5
              }
            },
            {
              "id": "series:22",
              "title": "权力的游戏",
              "original": "Game of Thrones",
              "year": 2011,
              "kind": "series",
              "rating": 9.5,
              "runtime": 57,
              "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
              "tagline": "凛冬将至",
              "genres": [
                "剧情",
                "奇幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 1800,
                "dur": 3420
              },
              "quality": "1080p",
              "palette": {
                "base": "#0b0f13",
                "mid": "#5a6a7a",
                "accent": "#b08a5a",
                "alt": "#b08a5a",
                "lum": 0.1
              }
            }
          ]
        },
        {
          "id": "collection:13",
          "name": "高分剧集",
          "subtitle": "评分 9.0 以上",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:6",
          "items": [
            {
              "id": "series:20",
              "title": "漫长的季节",
              "original": "The Long Season",
              "year": 2023,
              "kind": "series",
              "rating": 9.4,
              "runtime": 60,
              "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
              "tagline": "打个响指吧",
              "genres": [
                "剧情",
                "悬疑"
              ],
              "favorite": false,
              "progress": {
                "pos": 2520,
                "dur": 3600
              },
              "quality": "4K",
              "palette": {
                "base": "#100c08",
                "mid": "#8a7a4a",
                "accent": "#c98b3e",
                "alt": "#c98b3e",
                "lum": 0.9
              }
            },
            {
              "id": "series:22",
              "title": "权力的游戏",
              "original": "Game of Thrones",
              "year": 2011,
              "kind": "series",
              "rating": 9.5,
              "runtime": 57,
              "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
              "tagline": "凛冬将至",
              "genres": [
                "剧情",
                "奇幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 1800,
                "dur": 3420
              },
              "quality": "1080p",
              "palette": {
                "base": "#0b0f13",
                "mid": "#5a6a7a",
                "accent": "#b08a5a",
                "alt": "#b08a5a",
                "lum": 0.1
              }
            },
            {
              "id": "series:23",
              "title": "绝命毒师",
              "original": "Breaking Bad",
              "year": 2008,
              "kind": "series",
              "rating": 9.6,
              "runtime": 47,
              "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
              "tagline": "我不是在赚钱，我是在建造",
              "genres": [
                "剧情",
                "犯罪"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#161006",
                "mid": "#c9a83a",
                "accent": "#5a5a2a",
                "alt": "#5a5a2a",
                "lum": 0.9
              }
            },
            {
              "id": "series:24",
              "title": "黑镜",
              "original": "Black Mirror",
              "year": 2011,
              "kind": "series",
              "rating": 9,
              "runtime": 60,
              "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
              "tagline": "每一集都是一面镜子",
              "genres": [
                "惊悚",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#080c10",
                "mid": "#3a6a9a",
                "accent": "#e04a5a",
                "alt": "#e04a5a",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:14",
          "name": "国产剧",
          "subtitle": "",
          "type": "list",
          "source": "manual",
          "layout": "rail",
          "section": "section:6",
          "items": [
            {
              "id": "series:20",
              "title": "漫长的季节",
              "original": "The Long Season",
              "year": 2023,
              "kind": "series",
              "rating": 9.4,
              "runtime": 60,
              "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
              "tagline": "打个响指吧",
              "genres": [
                "剧情",
                "悬疑"
              ],
              "favorite": false,
              "progress": {
                "pos": 2520,
                "dur": 3600
              },
              "quality": "4K",
              "palette": {
                "base": "#100c08",
                "mid": "#8a7a4a",
                "accent": "#c98b3e",
                "alt": "#c98b3e",
                "lum": 0.9
              }
            },
            {
              "id": "series:21",
              "title": "三体",
              "original": "Three-Body",
              "year": 2023,
              "kind": "series",
              "rating": 8.5,
              "runtime": 45,
              "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
              "tagline": "不要回答",
              "genres": [
                "悬疑",
                "科幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 720,
                "dur": 2700
              },
              "quality": "4K",
              "palette": {
                "base": "#060a10",
                "mid": "#2f5f8a",
                "accent": "#9ac9e0",
                "alt": "#9ac9e0",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:15",
          "name": "美剧",
          "subtitle": "",
          "type": "list",
          "source": "manual",
          "layout": "rail",
          "section": "section:6",
          "items": [
            {
              "id": "series:22",
              "title": "权力的游戏",
              "original": "Game of Thrones",
              "year": 2011,
              "kind": "series",
              "rating": 9.5,
              "runtime": 57,
              "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
              "tagline": "凛冬将至",
              "genres": [
                "剧情",
                "奇幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 1800,
                "dur": 3420
              },
              "quality": "1080p",
              "palette": {
                "base": "#0b0f13",
                "mid": "#5a6a7a",
                "accent": "#b08a5a",
                "alt": "#b08a5a",
                "lum": 0.1
              }
            },
            {
              "id": "series:23",
              "title": "绝命毒师",
              "original": "Breaking Bad",
              "year": 2008,
              "kind": "series",
              "rating": 9.6,
              "runtime": 47,
              "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
              "tagline": "我不是在赚钱，我是在建造",
              "genres": [
                "剧情",
                "犯罪"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#161006",
                "mid": "#c9a83a",
                "accent": "#5a5a2a",
                "alt": "#5a5a2a",
                "lum": 0.9
              }
            },
            {
              "id": "series:24",
              "title": "黑镜",
              "original": "Black Mirror",
              "year": 2011,
              "kind": "series",
              "rating": 9,
              "runtime": 60,
              "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
              "tagline": "每一集都是一面镜子",
              "genres": [
                "惊悚",
                "科幻"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#080c10",
                "mid": "#3a6a9a",
                "accent": "#e04a5a",
                "alt": "#e04a5a",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:16",
          "name": "我的收藏",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:7",
          "items": [
            {
              "id": "series:23",
              "title": "绝命毒师",
              "original": "Breaking Bad",
              "year": 2008,
              "kind": "series",
              "rating": 9.6,
              "runtime": 47,
              "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
              "tagline": "我不是在赚钱，我是在建造",
              "genres": [
                "剧情",
                "犯罪"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#161006",
                "mid": "#c9a83a",
                "accent": "#5a5a2a",
                "alt": "#5a5a2a",
                "lum": 0.9
              }
            }
          ]
        }
      ]
    },
    "documentary": {
      "id": "documentary",
      "name": "纪录片",
      "theme": "nature",
      "moreLabel": "查看全部纪录片",
      "heroItems": [
        {
          "id": "documentary:25",
          "title": "地球脉动",
          "original": "Planet Earth",
          "year": 2006,
          "kind": "documentary",
          "rating": 9.7,
          "runtime": 55,
          "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
          "tagline": "眼睛从未到达的地方",
          "genres": [
            "自然"
          ],
          "favorite": false,
          "progress": {
            "pos": 1200,
            "dur": 3300
          },
          "quality": "1080p",
          "palette": {
            "base": "#08100c",
            "mid": "#4a8a5a",
            "accent": "#c9d6a8",
            "alt": "#c9d6a8",
            "lum": 0.5
          }
        },
        {
          "id": "documentary:26",
          "title": "我的章鱼老师",
          "original": "My Octopus Teacher",
          "year": 2020,
          "kind": "documentary",
          "rating": 8.8,
          "runtime": 85,
          "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
          "tagline": "一年，一只章鱼",
          "genres": [
            "纪录",
            "自然"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K",
          "palette": {
            "base": "#061014",
            "mid": "#2a7a8a",
            "accent": "#9ad6d0",
            "alt": "#9ad6d0",
            "lum": 0.9
          }
        },
        {
          "id": "documentary:27",
          "title": "徒手攀岩",
          "original": "Free Solo",
          "year": 2018,
          "kind": "documentary",
          "rating": 8.7,
          "runtime": 100,
          "overview": "无保护独攀酋长岩，全程只有一个人的意志。",
          "tagline": "一次失手就是终点",
          "genres": [
            "纪录",
            "运动"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#100c06",
            "mid": "#a87a3a",
            "accent": "#d8c9a8",
            "alt": "#d8c9a8",
            "lum": 0.1
          }
        }
      ],
      "sections": [
        {
          "section": {
            "id": "section:8",
            "name": "浏览",
            "kind": "system",
            "visible": 1,
            "channel": "documentary"
          },
          "collections": [
            {
              "id": "collection:17",
              "name": "自然纪录片",
              "subtitle": "这颗星球最偏远的角落",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:8",
              "items": [
                {
                  "id": "documentary:25",
                  "title": "地球脉动",
                  "original": "Planet Earth",
                  "year": 2006,
                  "kind": "documentary",
                  "rating": 9.7,
                  "runtime": 55,
                  "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
                  "tagline": "眼睛从未到达的地方",
                  "genres": [
                    "自然"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 1200,
                    "dur": 3300
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#08100c",
                    "mid": "#4a8a5a",
                    "accent": "#c9d6a8",
                    "alt": "#c9d6a8",
                    "lum": 0.5
                  }
                },
                {
                  "id": "documentary:26",
                  "title": "我的章鱼老师",
                  "original": "My Octopus Teacher",
                  "year": 2020,
                  "kind": "documentary",
                  "rating": 8.8,
                  "runtime": 85,
                  "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
                  "tagline": "一年，一只章鱼",
                  "genres": [
                    "纪录",
                    "自然"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K",
                  "palette": {
                    "base": "#061014",
                    "mid": "#2a7a8a",
                    "accent": "#9ad6d0",
                    "alt": "#9ad6d0",
                    "lum": 0.9
                  }
                }
              ]
            },
            {
              "id": "collection:18",
              "name": "科学纪录片",
              "subtitle": "",
              "type": "list",
              "source": "manual",
              "layout": "rail",
              "section": "section:8",
              "items": [
                {
                  "id": "documentary:27",
                  "title": "徒手攀岩",
                  "original": "Free Solo",
                  "year": 2018,
                  "kind": "documentary",
                  "rating": 8.7,
                  "runtime": 100,
                  "overview": "无保护独攀酋长岩，全程只有一个人的意志。",
                  "tagline": "一次失手就是终点",
                  "genres": [
                    "纪录",
                    "运动"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#100c06",
                    "mid": "#a87a3a",
                    "accent": "#d8c9a8",
                    "alt": "#d8c9a8",
                    "lum": 0.1
                  }
                },
                {
                  "id": "documentary:26",
                  "title": "我的章鱼老师",
                  "original": "My Octopus Teacher",
                  "year": 2020,
                  "kind": "documentary",
                  "rating": 8.8,
                  "runtime": 85,
                  "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
                  "tagline": "一年，一只章鱼",
                  "genres": [
                    "纪录",
                    "自然"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K",
                  "palette": {
                    "base": "#061014",
                    "mid": "#2a7a8a",
                    "accent": "#9ad6d0",
                    "alt": "#9ad6d0",
                    "lum": 0.9
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:9",
            "name": "我的",
            "kind": "system",
            "visible": 1,
            "channel": "documentary"
          },
          "collections": [
            {
              "id": "collection:19",
              "name": "我的收藏",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:9",
              "items": [
                {
                  "id": "documentary:26",
                  "title": "我的章鱼老师",
                  "original": "My Octopus Teacher",
                  "year": 2020,
                  "kind": "documentary",
                  "rating": 8.8,
                  "runtime": 85,
                  "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
                  "tagline": "一年，一只章鱼",
                  "genres": [
                    "纪录",
                    "自然"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "4K",
                  "palette": {
                    "base": "#061014",
                    "mid": "#2a7a8a",
                    "accent": "#9ad6d0",
                    "alt": "#9ad6d0",
                    "lum": 0.9
                  }
                }
              ]
            }
          ]
        }
      ],
      "collections": [
        {
          "id": "collection:17",
          "name": "自然纪录片",
          "subtitle": "这颗星球最偏远的角落",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:8",
          "items": [
            {
              "id": "documentary:25",
              "title": "地球脉动",
              "original": "Planet Earth",
              "year": 2006,
              "kind": "documentary",
              "rating": 9.7,
              "runtime": 55,
              "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
              "tagline": "眼睛从未到达的地方",
              "genres": [
                "自然"
              ],
              "favorite": false,
              "progress": {
                "pos": 1200,
                "dur": 3300
              },
              "quality": "1080p",
              "palette": {
                "base": "#08100c",
                "mid": "#4a8a5a",
                "accent": "#c9d6a8",
                "alt": "#c9d6a8",
                "lum": 0.5
              }
            },
            {
              "id": "documentary:26",
              "title": "我的章鱼老师",
              "original": "My Octopus Teacher",
              "year": 2020,
              "kind": "documentary",
              "rating": 8.8,
              "runtime": 85,
              "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
              "tagline": "一年，一只章鱼",
              "genres": [
                "纪录",
                "自然"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K",
              "palette": {
                "base": "#061014",
                "mid": "#2a7a8a",
                "accent": "#9ad6d0",
                "alt": "#9ad6d0",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:18",
          "name": "科学纪录片",
          "subtitle": "",
          "type": "list",
          "source": "manual",
          "layout": "rail",
          "section": "section:8",
          "items": [
            {
              "id": "documentary:27",
              "title": "徒手攀岩",
              "original": "Free Solo",
              "year": 2018,
              "kind": "documentary",
              "rating": 8.7,
              "runtime": 100,
              "overview": "无保护独攀酋长岩，全程只有一个人的意志。",
              "tagline": "一次失手就是终点",
              "genres": [
                "纪录",
                "运动"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#100c06",
                "mid": "#a87a3a",
                "accent": "#d8c9a8",
                "alt": "#d8c9a8",
                "lum": 0.1
              }
            },
            {
              "id": "documentary:26",
              "title": "我的章鱼老师",
              "original": "My Octopus Teacher",
              "year": 2020,
              "kind": "documentary",
              "rating": 8.8,
              "runtime": 85,
              "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
              "tagline": "一年，一只章鱼",
              "genres": [
                "纪录",
                "自然"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K",
              "palette": {
                "base": "#061014",
                "mid": "#2a7a8a",
                "accent": "#9ad6d0",
                "alt": "#9ad6d0",
                "lum": 0.9
              }
            }
          ]
        },
        {
          "id": "collection:19",
          "name": "我的收藏",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:9",
          "items": [
            {
              "id": "documentary:26",
              "title": "我的章鱼老师",
              "original": "My Octopus Teacher",
              "year": 2020,
              "kind": "documentary",
              "rating": 8.8,
              "runtime": 85,
              "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
              "tagline": "一年，一只章鱼",
              "genres": [
                "纪录",
                "自然"
              ],
              "favorite": true,
              "progress": null,
              "quality": "4K",
              "palette": {
                "base": "#061014",
                "mid": "#2a7a8a",
                "accent": "#9ad6d0",
                "alt": "#9ad6d0",
                "lum": 0.9
              }
            }
          ]
        }
      ]
    },
    "anime": {
      "id": "anime",
      "name": "动漫",
      "theme": "deep-space",
      "moreLabel": "查看全部动漫",
      "heroItems": [
        {
          "id": "anime:32",
          "title": "千年女优",
          "original": "Millennium Actress",
          "year": 2001,
          "kind": "anime",
          "rating": 8.8,
          "runtime": 87,
          "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
          "tagline": "我一直在追着他",
          "genres": [
            "剧情",
            "动画"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#140c0c",
            "mid": "#b83a3a",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.5
          }
        },
        {
          "id": "anime:30",
          "title": "新世纪福音战士",
          "original": "Neon Genesis Evangelion",
          "year": 1995,
          "kind": "anime",
          "rating": 9.3,
          "runtime": 24,
          "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
          "tagline": "不能逃避",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "anime:31",
          "title": "攻壳机动队 STAND ALONE COMPLEX",
          "original": "Ghost in the Shell: SAC",
          "year": 2002,
          "kind": "anime",
          "rating": 9,
          "runtime": 24,
          "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
          "tagline": "网络无限宽广",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1080,
            "dur": 1440
          },
          "quality": "1080p",
          "palette": {
            "base": "#080c10",
            "mid": "#3a6a8a",
            "accent": "#9ac9e0",
            "alt": "#9ac9e0",
            "lum": 0.5
          }
        }
      ],
      "sections": [
        {
          "section": {
            "id": "section:10",
            "name": "继续观看",
            "kind": "system",
            "visible": 1,
            "channel": "anime"
          },
          "collections": [
            {
              "id": "collection:22",
              "name": "继续观看",
              "subtitle": "从上次停下的地方接着看",
              "type": "list",
              "source": "rule",
              "layout": "continue",
              "section": "section:10",
              "items": [
                {
                  "id": "anime:31",
                  "title": "攻壳机动队 STAND ALONE COMPLEX",
                  "original": "Ghost in the Shell: SAC",
                  "year": 2002,
                  "kind": "anime",
                  "rating": 9,
                  "runtime": 24,
                  "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
                  "tagline": "网络无限宽广",
                  "genres": [
                    "动画",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 1080,
                    "dur": 1440
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#080c10",
                    "mid": "#3a6a8a",
                    "accent": "#9ac9e0",
                    "alt": "#9ac9e0",
                    "lum": 0.5
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:11",
            "name": "浏览",
            "kind": "system",
            "visible": 1,
            "channel": "anime"
          },
          "collections": [
            {
              "id": "collection:23",
              "name": "高分动漫",
              "subtitle": "评分 8.8 以上",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:11",
              "items": [
                {
                  "id": "anime:30",
                  "title": "新世纪福音战士",
                  "original": "Neon Genesis Evangelion",
                  "year": 1995,
                  "kind": "anime",
                  "rating": 9.3,
                  "runtime": 24,
                  "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
                  "tagline": "不能逃避",
                  "genres": [
                    "动画",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c9d6ea",
                    "alt": "#c9d6ea",
                    "lum": 0.5
                  }
                },
                {
                  "id": "anime:31",
                  "title": "攻壳机动队 STAND ALONE COMPLEX",
                  "original": "Ghost in the Shell: SAC",
                  "year": 2002,
                  "kind": "anime",
                  "rating": 9,
                  "runtime": 24,
                  "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
                  "tagline": "网络无限宽广",
                  "genres": [
                    "动画",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 1080,
                    "dur": 1440
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#080c10",
                    "mid": "#3a6a8a",
                    "accent": "#9ac9e0",
                    "alt": "#9ac9e0",
                    "lum": 0.5
                  }
                },
                {
                  "id": "anime:32",
                  "title": "千年女优",
                  "original": "Millennium Actress",
                  "year": 2001,
                  "kind": "anime",
                  "rating": 8.8,
                  "runtime": 87,
                  "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
                  "tagline": "我一直在追着他",
                  "genres": [
                    "剧情",
                    "动画"
                  ],
                  "favorite": false,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#140c0c",
                    "mid": "#b83a3a",
                    "accent": "#d8b06a",
                    "alt": "#d8b06a",
                    "lum": 0.5
                  }
                }
              ]
            },
            {
              "id": "collection:24",
              "name": "科幻动漫",
              "subtitle": "机械、意识与未来",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:11",
              "items": [
                {
                  "id": "anime:30",
                  "title": "新世纪福音战士",
                  "original": "Neon Genesis Evangelion",
                  "year": 1995,
                  "kind": "anime",
                  "rating": 9.3,
                  "runtime": 24,
                  "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
                  "tagline": "不能逃避",
                  "genres": [
                    "动画",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c9d6ea",
                    "alt": "#c9d6ea",
                    "lum": 0.5
                  }
                },
                {
                  "id": "anime:31",
                  "title": "攻壳机动队 STAND ALONE COMPLEX",
                  "original": "Ghost in the Shell: SAC",
                  "year": 2002,
                  "kind": "anime",
                  "rating": 9,
                  "runtime": 24,
                  "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
                  "tagline": "网络无限宽广",
                  "genres": [
                    "动画",
                    "科幻"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 1080,
                    "dur": 1440
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#080c10",
                    "mid": "#3a6a8a",
                    "accent": "#9ac9e0",
                    "alt": "#9ac9e0",
                    "lum": 0.5
                  }
                }
              ]
            }
          ]
        },
        {
          "section": {
            "id": "section:12",
            "name": "我的动漫",
            "kind": "system",
            "visible": 1,
            "channel": "anime"
          },
          "collections": [
            {
              "id": "collection:25",
              "name": "我的收藏",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:12",
              "items": [
                {
                  "id": "anime:30",
                  "title": "新世纪福音战士",
                  "original": "Neon Genesis Evangelion",
                  "year": 1995,
                  "kind": "anime",
                  "rating": 9.3,
                  "runtime": 24,
                  "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
                  "tagline": "不能逃避",
                  "genres": [
                    "动画",
                    "科幻"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0a0e14",
                    "mid": "#5a7a9a",
                    "accent": "#c9d6ea",
                    "alt": "#c9d6ea",
                    "lum": 0.5
                  }
                }
              ]
            }
          ]
        }
      ],
      "collections": [
        {
          "id": "collection:22",
          "name": "继续观看",
          "subtitle": "从上次停下的地方接着看",
          "type": "list",
          "source": "rule",
          "layout": "continue",
          "section": "section:10",
          "items": [
            {
              "id": "anime:31",
              "title": "攻壳机动队 STAND ALONE COMPLEX",
              "original": "Ghost in the Shell: SAC",
              "year": 2002,
              "kind": "anime",
              "rating": 9,
              "runtime": 24,
              "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
              "tagline": "网络无限宽广",
              "genres": [
                "动画",
                "科幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 1080,
                "dur": 1440
              },
              "quality": "1080p",
              "palette": {
                "base": "#080c10",
                "mid": "#3a6a8a",
                "accent": "#9ac9e0",
                "alt": "#9ac9e0",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:23",
          "name": "高分动漫",
          "subtitle": "评分 8.8 以上",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:11",
          "items": [
            {
              "id": "anime:30",
              "title": "新世纪福音战士",
              "original": "Neon Genesis Evangelion",
              "year": 1995,
              "kind": "anime",
              "rating": 9.3,
              "runtime": 24,
              "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
              "tagline": "不能逃避",
              "genres": [
                "动画",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c9d6ea",
                "alt": "#c9d6ea",
                "lum": 0.5
              }
            },
            {
              "id": "anime:31",
              "title": "攻壳机动队 STAND ALONE COMPLEX",
              "original": "Ghost in the Shell: SAC",
              "year": 2002,
              "kind": "anime",
              "rating": 9,
              "runtime": 24,
              "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
              "tagline": "网络无限宽广",
              "genres": [
                "动画",
                "科幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 1080,
                "dur": 1440
              },
              "quality": "1080p",
              "palette": {
                "base": "#080c10",
                "mid": "#3a6a8a",
                "accent": "#9ac9e0",
                "alt": "#9ac9e0",
                "lum": 0.5
              }
            },
            {
              "id": "anime:32",
              "title": "千年女优",
              "original": "Millennium Actress",
              "year": 2001,
              "kind": "anime",
              "rating": 8.8,
              "runtime": 87,
              "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
              "tagline": "我一直在追着他",
              "genres": [
                "剧情",
                "动画"
              ],
              "favorite": false,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#140c0c",
                "mid": "#b83a3a",
                "accent": "#d8b06a",
                "alt": "#d8b06a",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:24",
          "name": "科幻动漫",
          "subtitle": "机械、意识与未来",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:11",
          "items": [
            {
              "id": "anime:30",
              "title": "新世纪福音战士",
              "original": "Neon Genesis Evangelion",
              "year": 1995,
              "kind": "anime",
              "rating": 9.3,
              "runtime": 24,
              "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
              "tagline": "不能逃避",
              "genres": [
                "动画",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c9d6ea",
                "alt": "#c9d6ea",
                "lum": 0.5
              }
            },
            {
              "id": "anime:31",
              "title": "攻壳机动队 STAND ALONE COMPLEX",
              "original": "Ghost in the Shell: SAC",
              "year": 2002,
              "kind": "anime",
              "rating": 9,
              "runtime": 24,
              "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
              "tagline": "网络无限宽广",
              "genres": [
                "动画",
                "科幻"
              ],
              "favorite": false,
              "progress": {
                "pos": 1080,
                "dur": 1440
              },
              "quality": "1080p",
              "palette": {
                "base": "#080c10",
                "mid": "#3a6a8a",
                "accent": "#9ac9e0",
                "alt": "#9ac9e0",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:25",
          "name": "我的收藏",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:12",
          "items": [
            {
              "id": "anime:30",
              "title": "新世纪福音战士",
              "original": "Neon Genesis Evangelion",
              "year": 1995,
              "kind": "anime",
              "rating": 9.3,
              "runtime": 24,
              "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
              "tagline": "不能逃避",
              "genres": [
                "动画",
                "科幻"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0a0e14",
                "mid": "#5a7a9a",
                "accent": "#c9d6ea",
                "alt": "#c9d6ea",
                "lum": 0.5
              }
            }
          ]
        }
      ]
    },
    "variety": {
      "id": "variety",
      "name": "综艺",
      "theme": "warm",
      "moreLabel": "查看全部综艺",
      "heroItems": [
        {
          "id": "variety:28",
          "title": "十三邀",
          "original": "Thirteen Invitations",
          "year": 2016,
          "kind": "variety",
          "rating": 9.1,
          "runtime": 60,
          "overview": "带着偏见出发，等待被某个受访者击碎。",
          "tagline": "许知远式的不合时宜",
          "genres": [
            "访谈"
          ],
          "favorite": false,
          "progress": {
            "pos": 2100,
            "dur": 3600
          },
          "quality": "1080p",
          "palette": {
            "base": "#100c10",
            "mid": "#7a5a8a",
            "accent": "#d8c2b8",
            "alt": "#d8c2b8",
            "lum": 0.9
          }
        },
        {
          "id": "variety:29",
          "title": "圆桌派",
          "original": "Round Table",
          "year": 2016,
          "kind": "variety",
          "rating": 9,
          "runtime": 70,
          "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
          "tagline": "四个人，一张桌",
          "genres": [
            "访谈"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0e0c08",
            "mid": "#8a6a4a",
            "accent": "#d8c9a8",
            "alt": "#d8c9a8",
            "lum": 0.5
          }
        }
      ],
      "sections": [
        {
          "section": {
            "id": "section:13",
            "name": "浏览",
            "kind": "system",
            "visible": 1,
            "channel": "variety"
          },
          "collections": [
            {
              "id": "collection:20",
              "name": "热门综艺",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:13",
              "items": [
                {
                  "id": "variety:28",
                  "title": "十三邀",
                  "original": "Thirteen Invitations",
                  "year": 2016,
                  "kind": "variety",
                  "rating": 9.1,
                  "runtime": 60,
                  "overview": "带着偏见出发，等待被某个受访者击碎。",
                  "tagline": "许知远式的不合时宜",
                  "genres": [
                    "访谈"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 2100,
                    "dur": 3600
                  },
                  "quality": "1080p",
                  "palette": {
                    "base": "#100c10",
                    "mid": "#7a5a8a",
                    "accent": "#d8c2b8",
                    "alt": "#d8c2b8",
                    "lum": 0.9
                  }
                },
                {
                  "id": "variety:29",
                  "title": "圆桌派",
                  "original": "Round Table",
                  "year": 2016,
                  "kind": "variety",
                  "rating": 9,
                  "runtime": 70,
                  "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
                  "tagline": "四个人，一张桌",
                  "genres": [
                    "访谈"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0e0c08",
                    "mid": "#8a6a4a",
                    "accent": "#d8c9a8",
                    "alt": "#d8c9a8",
                    "lum": 0.5
                  }
                }
              ]
            },
            {
              "id": "collection:21",
              "name": "我的收藏",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:13",
              "items": [
                {
                  "id": "variety:29",
                  "title": "圆桌派",
                  "original": "Round Table",
                  "year": 2016,
                  "kind": "variety",
                  "rating": 9,
                  "runtime": 70,
                  "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
                  "tagline": "四个人，一张桌",
                  "genres": [
                    "访谈"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#0e0c08",
                    "mid": "#8a6a4a",
                    "accent": "#d8c9a8",
                    "alt": "#d8c9a8",
                    "lum": 0.5
                  }
                }
              ]
            }
          ]
        }
      ],
      "collections": [
        {
          "id": "collection:20",
          "name": "热门综艺",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:13",
          "items": [
            {
              "id": "variety:28",
              "title": "十三邀",
              "original": "Thirteen Invitations",
              "year": 2016,
              "kind": "variety",
              "rating": 9.1,
              "runtime": 60,
              "overview": "带着偏见出发，等待被某个受访者击碎。",
              "tagline": "许知远式的不合时宜",
              "genres": [
                "访谈"
              ],
              "favorite": false,
              "progress": {
                "pos": 2100,
                "dur": 3600
              },
              "quality": "1080p",
              "palette": {
                "base": "#100c10",
                "mid": "#7a5a8a",
                "accent": "#d8c2b8",
                "alt": "#d8c2b8",
                "lum": 0.9
              }
            },
            {
              "id": "variety:29",
              "title": "圆桌派",
              "original": "Round Table",
              "year": 2016,
              "kind": "variety",
              "rating": 9,
              "runtime": 70,
              "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
              "tagline": "四个人，一张桌",
              "genres": [
                "访谈"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0e0c08",
                "mid": "#8a6a4a",
                "accent": "#d8c9a8",
                "alt": "#d8c9a8",
                "lum": 0.5
              }
            }
          ]
        },
        {
          "id": "collection:21",
          "name": "我的收藏",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:13",
          "items": [
            {
              "id": "variety:29",
              "title": "圆桌派",
              "original": "Round Table",
              "year": 2016,
              "kind": "variety",
              "rating": 9,
              "runtime": 70,
              "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
              "tagline": "四个人，一张桌",
              "genres": [
                "访谈"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#0e0c08",
                "mid": "#8a6a4a",
                "accent": "#d8c9a8",
                "alt": "#d8c9a8",
                "lum": 0.5
              }
            }
          ]
        }
      ]
    },
    "other": {
      "id": "other",
      "name": "其他",
      "theme": "neutral",
      "moreLabel": "查看全部",
      "heroItems": [
        {
          "id": "other:33",
          "title": "冰岛环岛 · 2024",
          "original": "Iceland Roadtrip",
          "year": 2024,
          "kind": "other",
          "rating": null,
          "runtime": 42,
          "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
          "tagline": "十天，两千公里",
          "genres": [
            "个人影像"
          ],
          "favorite": false,
          "progress": {
            "pos": 480,
            "dur": 2520
          },
          "quality": "4K",
          "palette": {
            "base": "#0c1014",
            "mid": "#5a7a8a",
            "accent": "#c9d6d8",
            "alt": "#c9d6d8",
            "lum": 0.5
          }
        },
        {
          "id": "other:34",
          "title": "家庭录像 2024",
          "original": "Home Videos 2024",
          "year": 2024,
          "kind": "other",
          "rating": null,
          "runtime": 96,
          "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
          "tagline": "一年的碎片",
          "genres": [
            "家庭"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#12100c",
            "mid": "#8a6a5a",
            "accent": "#d8c9b8",
            "alt": "#d8c9b8",
            "lum": 0.1
          }
        }
      ],
      "sections": [
        {
          "section": {
            "id": "section:14",
            "name": "浏览",
            "kind": "system",
            "visible": 1,
            "channel": "other"
          },
          "collections": [
            {
              "id": "collection:26",
              "name": "最近添加",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:14",
              "items": [
                {
                  "id": "other:33",
                  "title": "冰岛环岛 · 2024",
                  "original": "Iceland Roadtrip",
                  "year": 2024,
                  "kind": "other",
                  "rating": null,
                  "runtime": 42,
                  "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
                  "tagline": "十天，两千公里",
                  "genres": [
                    "个人影像"
                  ],
                  "favorite": false,
                  "progress": {
                    "pos": 480,
                    "dur": 2520
                  },
                  "quality": "4K",
                  "palette": {
                    "base": "#0c1014",
                    "mid": "#5a7a8a",
                    "accent": "#c9d6d8",
                    "alt": "#c9d6d8",
                    "lum": 0.5
                  }
                },
                {
                  "id": "other:34",
                  "title": "家庭录像 2024",
                  "original": "Home Videos 2024",
                  "year": 2024,
                  "kind": "other",
                  "rating": null,
                  "runtime": 96,
                  "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
                  "tagline": "一年的碎片",
                  "genres": [
                    "家庭"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#12100c",
                    "mid": "#8a6a5a",
                    "accent": "#d8c9b8",
                    "alt": "#d8c9b8",
                    "lum": 0.1
                  }
                }
              ]
            },
            {
              "id": "collection:27",
              "name": "我的收藏",
              "subtitle": "",
              "type": "list",
              "source": "rule",
              "layout": "rail",
              "section": "section:14",
              "items": [
                {
                  "id": "other:34",
                  "title": "家庭录像 2024",
                  "original": "Home Videos 2024",
                  "year": 2024,
                  "kind": "other",
                  "rating": null,
                  "runtime": 96,
                  "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
                  "tagline": "一年的碎片",
                  "genres": [
                    "家庭"
                  ],
                  "favorite": true,
                  "progress": null,
                  "quality": "1080p",
                  "palette": {
                    "base": "#12100c",
                    "mid": "#8a6a5a",
                    "accent": "#d8c9b8",
                    "alt": "#d8c9b8",
                    "lum": 0.1
                  }
                }
              ]
            }
          ]
        }
      ],
      "collections": [
        {
          "id": "collection:26",
          "name": "最近添加",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:14",
          "items": [
            {
              "id": "other:33",
              "title": "冰岛环岛 · 2024",
              "original": "Iceland Roadtrip",
              "year": 2024,
              "kind": "other",
              "rating": null,
              "runtime": 42,
              "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
              "tagline": "十天，两千公里",
              "genres": [
                "个人影像"
              ],
              "favorite": false,
              "progress": {
                "pos": 480,
                "dur": 2520
              },
              "quality": "4K",
              "palette": {
                "base": "#0c1014",
                "mid": "#5a7a8a",
                "accent": "#c9d6d8",
                "alt": "#c9d6d8",
                "lum": 0.5
              }
            },
            {
              "id": "other:34",
              "title": "家庭录像 2024",
              "original": "Home Videos 2024",
              "year": 2024,
              "kind": "other",
              "rating": null,
              "runtime": 96,
              "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
              "tagline": "一年的碎片",
              "genres": [
                "家庭"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#12100c",
                "mid": "#8a6a5a",
                "accent": "#d8c9b8",
                "alt": "#d8c9b8",
                "lum": 0.1
              }
            }
          ]
        },
        {
          "id": "collection:27",
          "name": "我的收藏",
          "subtitle": "",
          "type": "list",
          "source": "rule",
          "layout": "rail",
          "section": "section:14",
          "items": [
            {
              "id": "other:34",
              "title": "家庭录像 2024",
              "original": "Home Videos 2024",
              "year": 2024,
              "kind": "other",
              "rating": null,
              "runtime": 96,
              "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
              "tagline": "一年的碎片",
              "genres": [
                "家庭"
              ],
              "favorite": true,
              "progress": null,
              "quality": "1080p",
              "palette": {
                "base": "#12100c",
                "mid": "#8a6a5a",
                "accent": "#d8c9b8",
                "alt": "#d8c9b8",
                "lum": 0.1
              }
            }
          ]
        }
      ]
    }
  },
  "scopeWorks": {
    "movie": [
      {
        "id": "movie:1",
        "title": "沙丘",
        "original": "Dune",
        "year": 2021,
        "kind": "movie",
        "rating": 8,
        "runtime": 155,
        "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
        "tagline": "恐惧是思维的杀手",
        "genres": [
          "冒险",
          "科幻"
        ],
        "favorite": false,
        "progress": null,
        "quality": "4K HDR",
        "palette": {
          "base": "#2b1a0c",
          "mid": "#c98b3e",
          "accent": "#7a4a1c",
          "alt": "#7a4a1c",
          "lum": 0.5
        }
      },
      {
        "id": "movie:2",
        "title": "银翼杀手 2049",
        "original": "Blade Runner 2049",
        "year": 2017,
        "kind": "movie",
        "rating": 8.3,
        "runtime": 164,
        "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
        "tagline": "所有答案都埋在雨里",
        "genres": [
          "悬疑",
          "科幻"
        ],
        "favorite": false,
        "progress": null,
        "quality": "4K HDR",
        "palette": {
          "base": "#160e14",
          "mid": "#e0762f",
          "accent": "#4a2b6b",
          "alt": "#4a2b6b",
          "lum": 0.9
        }
      },
      {
        "id": "movie:3",
        "title": "星际穿越",
        "original": "Interstellar",
        "year": 2014,
        "kind": "movie",
        "rating": 9.4,
        "runtime": 169,
        "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
        "tagline": "不要温和地走进那个良夜",
        "genres": [
          "剧情",
          "科幻"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#080e18",
          "mid": "#5f7fbf",
          "accent": "#c9d6ea",
          "alt": "#c9d6ea",
          "lum": 0.5
        }
      },
      {
        "id": "movie:4",
        "title": "瞬息全宇宙",
        "original": "Everything Everywhere All at Once",
        "year": 2022,
        "kind": "movie",
        "rating": 8.2,
        "runtime": 139,
        "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
        "tagline": "每一个选择都是一个宇宙",
        "genres": [
          "喜剧",
          "奇幻"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#120818",
          "mid": "#e0459a",
          "accent": "#3fbfae",
          "alt": "#3fbfae",
          "lum": 0.1
        }
      },
      {
        "id": "movie:5",
        "title": "花样年华",
        "original": "In the Mood for Love",
        "year": 2000,
        "kind": "movie",
        "rating": 8.7,
        "runtime": 98,
        "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
        "tagline": "如果我多一张船票",
        "genres": [
          "剧情",
          "爱情"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#180c0e",
          "mid": "#b8394f",
          "accent": "#d8b06a",
          "alt": "#d8b06a",
          "lum": 0.9
        }
      },
      {
        "id": "movie:6",
        "title": "奥本海默",
        "original": "Oppenheimer",
        "year": 2023,
        "kind": "movie",
        "rating": 8.6,
        "runtime": 181,
        "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
        "tagline": "我成了死神",
        "genres": [
          "传记",
          "历史"
        ],
        "favorite": true,
        "progress": {
          "pos": 3720,
          "dur": 10860
        },
        "quality": "4K",
        "palette": {
          "base": "#100e12",
          "mid": "#c9a24a",
          "accent": "#8c3b2a",
          "alt": "#8c3b2a",
          "lum": 0.9
        }
      },
      {
        "id": "movie:7",
        "title": "疯狂的麦克斯：狂暴之路",
        "original": "Mad Max: Fury Road",
        "year": 2015,
        "kind": "movie",
        "rating": 8.7,
        "runtime": 120,
        "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
        "tagline": "谁杀死了世界",
        "genres": [
          "动作",
          "科幻"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#210e06",
          "mid": "#e2622a",
          "accent": "#4d6f8a",
          "alt": "#4d6f8a",
          "lum": 0.5
        }
      },
      {
        "id": "movie:8",
        "title": "寄生虫",
        "original": "Parasite",
        "year": 2019,
        "kind": "movie",
        "rating": 8.8,
        "runtime": 132,
        "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
        "tagline": "有钱所以善良",
        "genres": [
          "剧情",
          "惊悚"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0c100c",
          "mid": "#7d8a63",
          "accent": "#c9c2a8",
          "alt": "#c9c2a8",
          "lum": 0.1
        }
      },
      {
        "id": "movie:9",
        "title": "千与千寻",
        "original": "Spirited Away",
        "year": 2001,
        "kind": "movie",
        "rating": 9.4,
        "runtime": 125,
        "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
        "tagline": "名字被夺走就回不去了",
        "genres": [
          "动画",
          "奇幻"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0a1416",
          "mid": "#4fa8a0",
          "accent": "#e2b45c",
          "alt": "#e2b45c",
          "lum": 0.5
        }
      },
      {
        "id": "movie:10",
        "title": "教父",
        "original": "The Godfather",
        "year": 1972,
        "kind": "movie",
        "rating": 9.3,
        "runtime": 175,
        "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
        "tagline": "我会给他一个无法拒绝的条件",
        "genres": [
          "剧情",
          "犯罪"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0c0908",
          "mid": "#8a6a3a",
          "accent": "#3a2a1a",
          "alt": "#3a2a1a",
          "lum": 0.9
        }
      },
      {
        "id": "movie:11",
        "title": "黑暗骑士",
        "original": "The Dark Knight",
        "year": 2008,
        "kind": "movie",
        "rating": 9.2,
        "runtime": 152,
        "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
        "tagline": "为什么这么严肃",
        "genres": [
          "动作",
          "犯罪"
        ],
        "favorite": false,
        "progress": {
          "pos": 2400,
          "dur": 9120
        },
        "quality": "1080p",
        "palette": {
          "base": "#080b0e",
          "mid": "#4a5a6a",
          "accent": "#8a9aa8",
          "alt": "#8a9aa8",
          "lum": 0.9
        }
      },
      {
        "id": "movie:12",
        "title": "布达佩斯大饭店",
        "original": "The Grand Budapest Hotel",
        "year": 2014,
        "kind": "movie",
        "rating": 8.9,
        "runtime": 99,
        "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
        "tagline": "文明的微光",
        "genres": [
          "剧情",
          "喜剧"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#221020",
          "mid": "#e08a9a",
          "accent": "#f0c98a",
          "alt": "#f0c98a",
          "lum": 0.5
        }
      },
      {
        "id": "movie:13",
        "title": "爱乐之城",
        "original": "La La Land",
        "year": 2016,
        "kind": "movie",
        "rating": 8.4,
        "runtime": 128,
        "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
        "tagline": "致那些做梦的人",
        "genres": [
          "爱情",
          "音乐"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0a0e28",
          "mid": "#5a6ad0",
          "accent": "#e0a0b8",
          "alt": "#e0a0b8",
          "lum": 0.1
        }
      },
      {
        "id": "movie:14",
        "title": "流浪地球 2",
        "original": "The Wandering Earth II",
        "year": 2023,
        "kind": "movie",
        "rating": 8.3,
        "runtime": 173,
        "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
        "tagline": "没有人的文明毫无意义",
        "genres": [
          "灾难",
          "科幻"
        ],
        "favorite": false,
        "progress": null,
        "quality": "4K",
        "palette": {
          "base": "#080e14",
          "mid": "#3a7f9a",
          "accent": "#c25a3a",
          "alt": "#c25a3a",
          "lum": 0.5
        }
      },
      {
        "id": "movie:15",
        "title": "让子弹飞",
        "original": "Let the Bullets Fly",
        "year": 2010,
        "kind": "movie",
        "rating": 9,
        "runtime": 132,
        "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
        "tagline": "霸气侧漏",
        "genres": [
          "动作",
          "喜剧"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#160c08",
          "mid": "#b03a2a",
          "accent": "#d8b06a",
          "alt": "#d8b06a",
          "lum": 0.9
        }
      },
      {
        "id": "movie:16",
        "title": "卧虎藏龙",
        "original": "Crouching Tiger, Hidden Dragon",
        "year": 2000,
        "kind": "movie",
        "rating": 8.3,
        "runtime": 120,
        "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
        "tagline": "把手握紧，里面什么都没有",
        "genres": [
          "剧情",
          "武侠"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0a100c",
          "mid": "#5f8a5a",
          "accent": "#c9d6b8",
          "alt": "#c9d6b8",
          "lum": 0.5
        }
      },
      {
        "id": "movie:17",
        "title": "蜘蛛侠：平行宇宙",
        "original": "Spider-Man: Into the Spider-Verse",
        "year": 2018,
        "kind": "movie",
        "rating": 8.7,
        "runtime": 117,
        "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
        "tagline": "谁都能戴上面具",
        "genres": [
          "动作",
          "动画"
        ],
        "favorite": true,
        "progress": null,
        "quality": "4K HDR",
        "palette": {
          "base": "#170b22",
          "mid": "#e02f6a",
          "accent": "#3fd0e0",
          "alt": "#3fd0e0",
          "lum": 0.5
        }
      },
      {
        "id": "movie:18",
        "title": "盗梦空间",
        "original": "Inception",
        "year": 2010,
        "kind": "movie",
        "rating": 9.4,
        "runtime": 148,
        "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
        "tagline": "梦是唯一真实的",
        "genres": [
          "悬疑",
          "科幻"
        ],
        "favorite": true,
        "progress": null,
        "quality": "4K HDR",
        "palette": {
          "base": "#0a0e14",
          "mid": "#5a7a9a",
          "accent": "#c25a2a",
          "alt": "#c25a2a",
          "lum": 0.9
        }
      },
      {
        "id": "movie:19",
        "title": "敦刻尔克",
        "original": "Dunkirk",
        "year": 2017,
        "kind": "movie",
        "rating": 8.4,
        "runtime": 106,
        "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
        "tagline": "活下去就是胜利",
        "genres": [
          "剧情",
          "战争"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0e1216",
          "mid": "#6a8aa0",
          "accent": "#c9b06a",
          "alt": "#c9b06a",
          "lum": 0.5
        }
      }
    ],
    "series": [
      {
        "id": "series:20",
        "title": "漫长的季节",
        "original": "The Long Season",
        "year": 2023,
        "kind": "series",
        "rating": 9.4,
        "runtime": 60,
        "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
        "tagline": "打个响指吧",
        "genres": [
          "剧情",
          "悬疑"
        ],
        "favorite": false,
        "progress": {
          "pos": 2520,
          "dur": 3600
        },
        "quality": "4K",
        "palette": {
          "base": "#100c08",
          "mid": "#8a7a4a",
          "accent": "#c98b3e",
          "alt": "#c98b3e",
          "lum": 0.9
        }
      },
      {
        "id": "series:21",
        "title": "三体",
        "original": "Three-Body",
        "year": 2023,
        "kind": "series",
        "rating": 8.5,
        "runtime": 45,
        "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
        "tagline": "不要回答",
        "genres": [
          "悬疑",
          "科幻"
        ],
        "favorite": false,
        "progress": {
          "pos": 720,
          "dur": 2700
        },
        "quality": "4K",
        "palette": {
          "base": "#060a10",
          "mid": "#2f5f8a",
          "accent": "#9ac9e0",
          "alt": "#9ac9e0",
          "lum": 0.5
        }
      },
      {
        "id": "series:22",
        "title": "权力的游戏",
        "original": "Game of Thrones",
        "year": 2011,
        "kind": "series",
        "rating": 9.5,
        "runtime": 57,
        "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
        "tagline": "凛冬将至",
        "genres": [
          "剧情",
          "奇幻"
        ],
        "favorite": false,
        "progress": {
          "pos": 1800,
          "dur": 3420
        },
        "quality": "1080p",
        "palette": {
          "base": "#0b0f13",
          "mid": "#5a6a7a",
          "accent": "#b08a5a",
          "alt": "#b08a5a",
          "lum": 0.1
        }
      },
      {
        "id": "series:23",
        "title": "绝命毒师",
        "original": "Breaking Bad",
        "year": 2008,
        "kind": "series",
        "rating": 9.6,
        "runtime": 47,
        "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
        "tagline": "我不是在赚钱，我是在建造",
        "genres": [
          "剧情",
          "犯罪"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#161006",
          "mid": "#c9a83a",
          "accent": "#5a5a2a",
          "alt": "#5a5a2a",
          "lum": 0.9
        }
      },
      {
        "id": "series:24",
        "title": "黑镜",
        "original": "Black Mirror",
        "year": 2011,
        "kind": "series",
        "rating": 9,
        "runtime": 60,
        "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
        "tagline": "每一集都是一面镜子",
        "genres": [
          "惊悚",
          "科幻"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#080c10",
          "mid": "#3a6a9a",
          "accent": "#e04a5a",
          "alt": "#e04a5a",
          "lum": 0.5
        }
      }
    ],
    "documentary": [
      {
        "id": "documentary:25",
        "title": "地球脉动",
        "original": "Planet Earth",
        "year": 2006,
        "kind": "documentary",
        "rating": 9.7,
        "runtime": 55,
        "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
        "tagline": "眼睛从未到达的地方",
        "genres": [
          "自然"
        ],
        "favorite": false,
        "progress": {
          "pos": 1200,
          "dur": 3300
        },
        "quality": "1080p",
        "palette": {
          "base": "#08100c",
          "mid": "#4a8a5a",
          "accent": "#c9d6a8",
          "alt": "#c9d6a8",
          "lum": 0.5
        }
      },
      {
        "id": "documentary:26",
        "title": "我的章鱼老师",
        "original": "My Octopus Teacher",
        "year": 2020,
        "kind": "documentary",
        "rating": 8.8,
        "runtime": 85,
        "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
        "tagline": "一年，一只章鱼",
        "genres": [
          "纪录",
          "自然"
        ],
        "favorite": true,
        "progress": null,
        "quality": "4K",
        "palette": {
          "base": "#061014",
          "mid": "#2a7a8a",
          "accent": "#9ad6d0",
          "alt": "#9ad6d0",
          "lum": 0.9
        }
      },
      {
        "id": "documentary:27",
        "title": "徒手攀岩",
        "original": "Free Solo",
        "year": 2018,
        "kind": "documentary",
        "rating": 8.7,
        "runtime": 100,
        "overview": "无保护独攀酋长岩，全程只有一个人的意志。",
        "tagline": "一次失手就是终点",
        "genres": [
          "纪录",
          "运动"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#100c06",
          "mid": "#a87a3a",
          "accent": "#d8c9a8",
          "alt": "#d8c9a8",
          "lum": 0.1
        }
      }
    ],
    "anime": [
      {
        "id": "anime:30",
        "title": "新世纪福音战士",
        "original": "Neon Genesis Evangelion",
        "year": 1995,
        "kind": "anime",
        "rating": 9.3,
        "runtime": 24,
        "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
        "tagline": "不能逃避",
        "genres": [
          "动画",
          "科幻"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0a0e14",
          "mid": "#5a7a9a",
          "accent": "#c9d6ea",
          "alt": "#c9d6ea",
          "lum": 0.5
        }
      },
      {
        "id": "anime:31",
        "title": "攻壳机动队 STAND ALONE COMPLEX",
        "original": "Ghost in the Shell: SAC",
        "year": 2002,
        "kind": "anime",
        "rating": 9,
        "runtime": 24,
        "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
        "tagline": "网络无限宽广",
        "genres": [
          "动画",
          "科幻"
        ],
        "favorite": false,
        "progress": {
          "pos": 1080,
          "dur": 1440
        },
        "quality": "1080p",
        "palette": {
          "base": "#080c10",
          "mid": "#3a6a8a",
          "accent": "#9ac9e0",
          "alt": "#9ac9e0",
          "lum": 0.5
        }
      },
      {
        "id": "anime:32",
        "title": "千年女优",
        "original": "Millennium Actress",
        "year": 2001,
        "kind": "anime",
        "rating": 8.8,
        "runtime": 87,
        "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
        "tagline": "我一直在追着他",
        "genres": [
          "剧情",
          "动画"
        ],
        "favorite": false,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#140c0c",
          "mid": "#b83a3a",
          "accent": "#d8b06a",
          "alt": "#d8b06a",
          "lum": 0.5
        }
      }
    ],
    "variety": [
      {
        "id": "variety:28",
        "title": "十三邀",
        "original": "Thirteen Invitations",
        "year": 2016,
        "kind": "variety",
        "rating": 9.1,
        "runtime": 60,
        "overview": "带着偏见出发，等待被某个受访者击碎。",
        "tagline": "许知远式的不合时宜",
        "genres": [
          "访谈"
        ],
        "favorite": false,
        "progress": {
          "pos": 2100,
          "dur": 3600
        },
        "quality": "1080p",
        "palette": {
          "base": "#100c10",
          "mid": "#7a5a8a",
          "accent": "#d8c2b8",
          "alt": "#d8c2b8",
          "lum": 0.9
        }
      },
      {
        "id": "variety:29",
        "title": "圆桌派",
        "original": "Round Table",
        "year": 2016,
        "kind": "variety",
        "rating": 9,
        "runtime": 70,
        "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
        "tagline": "四个人，一张桌",
        "genres": [
          "访谈"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#0e0c08",
          "mid": "#8a6a4a",
          "accent": "#d8c9a8",
          "alt": "#d8c9a8",
          "lum": 0.5
        }
      }
    ],
    "other": [
      {
        "id": "other:33",
        "title": "冰岛环岛 · 2024",
        "original": "Iceland Roadtrip",
        "year": 2024,
        "kind": "other",
        "rating": null,
        "runtime": 42,
        "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
        "tagline": "十天，两千公里",
        "genres": [
          "个人影像"
        ],
        "favorite": false,
        "progress": {
          "pos": 480,
          "dur": 2520
        },
        "quality": "4K",
        "palette": {
          "base": "#0c1014",
          "mid": "#5a7a8a",
          "accent": "#c9d6d8",
          "alt": "#c9d6d8",
          "lum": 0.5
        }
      },
      {
        "id": "other:34",
        "title": "家庭录像 2024",
        "original": "Home Videos 2024",
        "year": 2024,
        "kind": "other",
        "rating": null,
        "runtime": 96,
        "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
        "tagline": "一年的碎片",
        "genres": [
          "家庭"
        ],
        "favorite": true,
        "progress": null,
        "quality": "1080p",
        "palette": {
          "base": "#12100c",
          "mid": "#8a6a5a",
          "accent": "#d8c9b8",
          "alt": "#d8c9b8",
          "lum": 0.1
        }
      }
    ]
  },
  "libraryStats": {
    "total": 34,
    "byKind": {
      "anime": 3,
      "documentary": 3,
      "movie": 19,
      "other": 2,
      "series": 5,
      "variety": 2
    }
  },
  "workById": {
    "movie:1": {
      "id": "movie:1",
      "title": "沙丘",
      "original": "Dune",
      "year": 2021,
      "kind": "movie",
      "rating": 8,
      "runtime": 155,
      "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
      "tagline": "恐惧是思维的杀手",
      "genres": [
        "冒险",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#2b1a0c",
        "mid": "#c98b3e",
        "accent": "#7a4a1c",
        "alt": "#7a4a1c",
        "lum": 0.5
      }
    },
    "movie:2": {
      "id": "movie:2",
      "title": "银翼杀手 2049",
      "original": "Blade Runner 2049",
      "year": 2017,
      "kind": "movie",
      "rating": 8.3,
      "runtime": 164,
      "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
      "tagline": "所有答案都埋在雨里",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#160e14",
        "mid": "#e0762f",
        "accent": "#4a2b6b",
        "alt": "#4a2b6b",
        "lum": 0.9
      }
    },
    "movie:3": {
      "id": "movie:3",
      "title": "星际穿越",
      "original": "Interstellar",
      "year": 2014,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 169,
      "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
      "tagline": "不要温和地走进那个良夜",
      "genres": [
        "剧情",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#080e18",
        "mid": "#5f7fbf",
        "accent": "#c9d6ea",
        "alt": "#c9d6ea",
        "lum": 0.5
      }
    },
    "movie:4": {
      "id": "movie:4",
      "title": "瞬息全宇宙",
      "original": "Everything Everywhere All at Once",
      "year": 2022,
      "kind": "movie",
      "rating": 8.2,
      "runtime": 139,
      "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
      "tagline": "每一个选择都是一个宇宙",
      "genres": [
        "喜剧",
        "奇幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#120818",
        "mid": "#e0459a",
        "accent": "#3fbfae",
        "alt": "#3fbfae",
        "lum": 0.1
      }
    },
    "movie:5": {
      "id": "movie:5",
      "title": "花样年华",
      "original": "In the Mood for Love",
      "year": 2000,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 98,
      "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
      "tagline": "如果我多一张船票",
      "genres": [
        "剧情",
        "爱情"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#180c0e",
        "mid": "#b8394f",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.9
      }
    },
    "movie:6": {
      "id": "movie:6",
      "title": "奥本海默",
      "original": "Oppenheimer",
      "year": 2023,
      "kind": "movie",
      "rating": 8.6,
      "runtime": 181,
      "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
      "tagline": "我成了死神",
      "genres": [
        "传记",
        "历史"
      ],
      "favorite": true,
      "progress": {
        "pos": 3720,
        "dur": 10860
      },
      "quality": "4K",
      "palette": {
        "base": "#100e12",
        "mid": "#c9a24a",
        "accent": "#8c3b2a",
        "alt": "#8c3b2a",
        "lum": 0.9
      }
    },
    "movie:7": {
      "id": "movie:7",
      "title": "疯狂的麦克斯：狂暴之路",
      "original": "Mad Max: Fury Road",
      "year": 2015,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 120,
      "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
      "tagline": "谁杀死了世界",
      "genres": [
        "动作",
        "科幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#210e06",
        "mid": "#e2622a",
        "accent": "#4d6f8a",
        "alt": "#4d6f8a",
        "lum": 0.5
      }
    },
    "movie:8": {
      "id": "movie:8",
      "title": "寄生虫",
      "original": "Parasite",
      "year": 2019,
      "kind": "movie",
      "rating": 8.8,
      "runtime": 132,
      "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
      "tagline": "有钱所以善良",
      "genres": [
        "剧情",
        "惊悚"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0c100c",
        "mid": "#7d8a63",
        "accent": "#c9c2a8",
        "alt": "#c9c2a8",
        "lum": 0.1
      }
    },
    "movie:9": {
      "id": "movie:9",
      "title": "千与千寻",
      "original": "Spirited Away",
      "year": 2001,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 125,
      "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
      "tagline": "名字被夺走就回不去了",
      "genres": [
        "动画",
        "奇幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a1416",
        "mid": "#4fa8a0",
        "accent": "#e2b45c",
        "alt": "#e2b45c",
        "lum": 0.5
      }
    },
    "movie:10": {
      "id": "movie:10",
      "title": "教父",
      "original": "The Godfather",
      "year": 1972,
      "kind": "movie",
      "rating": 9.3,
      "runtime": 175,
      "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
      "tagline": "我会给他一个无法拒绝的条件",
      "genres": [
        "剧情",
        "犯罪"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0c0908",
        "mid": "#8a6a3a",
        "accent": "#3a2a1a",
        "alt": "#3a2a1a",
        "lum": 0.9
      }
    },
    "movie:11": {
      "id": "movie:11",
      "title": "黑暗骑士",
      "original": "The Dark Knight",
      "year": 2008,
      "kind": "movie",
      "rating": 9.2,
      "runtime": 152,
      "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
      "tagline": "为什么这么严肃",
      "genres": [
        "动作",
        "犯罪"
      ],
      "favorite": false,
      "progress": {
        "pos": 2400,
        "dur": 9120
      },
      "quality": "1080p",
      "palette": {
        "base": "#080b0e",
        "mid": "#4a5a6a",
        "accent": "#8a9aa8",
        "alt": "#8a9aa8",
        "lum": 0.9
      }
    },
    "movie:12": {
      "id": "movie:12",
      "title": "布达佩斯大饭店",
      "original": "The Grand Budapest Hotel",
      "year": 2014,
      "kind": "movie",
      "rating": 8.9,
      "runtime": 99,
      "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
      "tagline": "文明的微光",
      "genres": [
        "剧情",
        "喜剧"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#221020",
        "mid": "#e08a9a",
        "accent": "#f0c98a",
        "alt": "#f0c98a",
        "lum": 0.5
      }
    },
    "movie:13": {
      "id": "movie:13",
      "title": "爱乐之城",
      "original": "La La Land",
      "year": 2016,
      "kind": "movie",
      "rating": 8.4,
      "runtime": 128,
      "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
      "tagline": "致那些做梦的人",
      "genres": [
        "爱情",
        "音乐"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a0e28",
        "mid": "#5a6ad0",
        "accent": "#e0a0b8",
        "alt": "#e0a0b8",
        "lum": 0.1
      }
    },
    "movie:14": {
      "id": "movie:14",
      "title": "流浪地球 2",
      "original": "The Wandering Earth II",
      "year": 2023,
      "kind": "movie",
      "rating": 8.3,
      "runtime": 173,
      "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
      "tagline": "没有人的文明毫无意义",
      "genres": [
        "灾难",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "4K",
      "palette": {
        "base": "#080e14",
        "mid": "#3a7f9a",
        "accent": "#c25a3a",
        "alt": "#c25a3a",
        "lum": 0.5
      }
    },
    "movie:15": {
      "id": "movie:15",
      "title": "让子弹飞",
      "original": "Let the Bullets Fly",
      "year": 2010,
      "kind": "movie",
      "rating": 9,
      "runtime": 132,
      "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
      "tagline": "霸气侧漏",
      "genres": [
        "动作",
        "喜剧"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#160c08",
        "mid": "#b03a2a",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.9
      }
    },
    "movie:16": {
      "id": "movie:16",
      "title": "卧虎藏龙",
      "original": "Crouching Tiger, Hidden Dragon",
      "year": 2000,
      "kind": "movie",
      "rating": 8.3,
      "runtime": 120,
      "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
      "tagline": "把手握紧，里面什么都没有",
      "genres": [
        "剧情",
        "武侠"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a100c",
        "mid": "#5f8a5a",
        "accent": "#c9d6b8",
        "alt": "#c9d6b8",
        "lum": 0.5
      }
    },
    "movie:17": {
      "id": "movie:17",
      "title": "蜘蛛侠：平行宇宙",
      "original": "Spider-Man: Into the Spider-Verse",
      "year": 2018,
      "kind": "movie",
      "rating": 8.7,
      "runtime": 117,
      "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
      "tagline": "谁都能戴上面具",
      "genres": [
        "动作",
        "动画"
      ],
      "favorite": true,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#170b22",
        "mid": "#e02f6a",
        "accent": "#3fd0e0",
        "alt": "#3fd0e0",
        "lum": 0.5
      }
    },
    "movie:18": {
      "id": "movie:18",
      "title": "盗梦空间",
      "original": "Inception",
      "year": 2010,
      "kind": "movie",
      "rating": 9.4,
      "runtime": 148,
      "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
      "tagline": "梦是唯一真实的",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "4K HDR",
      "palette": {
        "base": "#0a0e14",
        "mid": "#5a7a9a",
        "accent": "#c25a2a",
        "alt": "#c25a2a",
        "lum": 0.9
      }
    },
    "movie:19": {
      "id": "movie:19",
      "title": "敦刻尔克",
      "original": "Dunkirk",
      "year": 2017,
      "kind": "movie",
      "rating": 8.4,
      "runtime": 106,
      "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
      "tagline": "活下去就是胜利",
      "genres": [
        "剧情",
        "战争"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0e1216",
        "mid": "#6a8aa0",
        "accent": "#c9b06a",
        "alt": "#c9b06a",
        "lum": 0.5
      }
    },
    "series:20": {
      "id": "series:20",
      "title": "漫长的季节",
      "original": "The Long Season",
      "year": 2023,
      "kind": "series",
      "rating": 9.4,
      "runtime": 60,
      "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
      "tagline": "打个响指吧",
      "genres": [
        "剧情",
        "悬疑"
      ],
      "favorite": false,
      "progress": {
        "pos": 2520,
        "dur": 3600
      },
      "quality": "4K",
      "palette": {
        "base": "#100c08",
        "mid": "#8a7a4a",
        "accent": "#c98b3e",
        "alt": "#c98b3e",
        "lum": 0.9
      }
    },
    "series:21": {
      "id": "series:21",
      "title": "三体",
      "original": "Three-Body",
      "year": 2023,
      "kind": "series",
      "rating": 8.5,
      "runtime": 45,
      "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
      "tagline": "不要回答",
      "genres": [
        "悬疑",
        "科幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 720,
        "dur": 2700
      },
      "quality": "4K",
      "palette": {
        "base": "#060a10",
        "mid": "#2f5f8a",
        "accent": "#9ac9e0",
        "alt": "#9ac9e0",
        "lum": 0.5
      }
    },
    "series:22": {
      "id": "series:22",
      "title": "权力的游戏",
      "original": "Game of Thrones",
      "year": 2011,
      "kind": "series",
      "rating": 9.5,
      "runtime": 57,
      "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
      "tagline": "凛冬将至",
      "genres": [
        "剧情",
        "奇幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 1800,
        "dur": 3420
      },
      "quality": "1080p",
      "palette": {
        "base": "#0b0f13",
        "mid": "#5a6a7a",
        "accent": "#b08a5a",
        "alt": "#b08a5a",
        "lum": 0.1
      }
    },
    "series:23": {
      "id": "series:23",
      "title": "绝命毒师",
      "original": "Breaking Bad",
      "year": 2008,
      "kind": "series",
      "rating": 9.6,
      "runtime": 47,
      "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
      "tagline": "我不是在赚钱，我是在建造",
      "genres": [
        "剧情",
        "犯罪"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#161006",
        "mid": "#c9a83a",
        "accent": "#5a5a2a",
        "alt": "#5a5a2a",
        "lum": 0.9
      }
    },
    "series:24": {
      "id": "series:24",
      "title": "黑镜",
      "original": "Black Mirror",
      "year": 2011,
      "kind": "series",
      "rating": 9,
      "runtime": 60,
      "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
      "tagline": "每一集都是一面镜子",
      "genres": [
        "惊悚",
        "科幻"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#080c10",
        "mid": "#3a6a9a",
        "accent": "#e04a5a",
        "alt": "#e04a5a",
        "lum": 0.5
      }
    },
    "documentary:25": {
      "id": "documentary:25",
      "title": "地球脉动",
      "original": "Planet Earth",
      "year": 2006,
      "kind": "documentary",
      "rating": 9.7,
      "runtime": 55,
      "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
      "tagline": "眼睛从未到达的地方",
      "genres": [
        "自然"
      ],
      "favorite": false,
      "progress": {
        "pos": 1200,
        "dur": 3300
      },
      "quality": "1080p",
      "palette": {
        "base": "#08100c",
        "mid": "#4a8a5a",
        "accent": "#c9d6a8",
        "alt": "#c9d6a8",
        "lum": 0.5
      }
    },
    "documentary:26": {
      "id": "documentary:26",
      "title": "我的章鱼老师",
      "original": "My Octopus Teacher",
      "year": 2020,
      "kind": "documentary",
      "rating": 8.8,
      "runtime": 85,
      "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
      "tagline": "一年，一只章鱼",
      "genres": [
        "纪录",
        "自然"
      ],
      "favorite": true,
      "progress": null,
      "quality": "4K",
      "palette": {
        "base": "#061014",
        "mid": "#2a7a8a",
        "accent": "#9ad6d0",
        "alt": "#9ad6d0",
        "lum": 0.9
      }
    },
    "documentary:27": {
      "id": "documentary:27",
      "title": "徒手攀岩",
      "original": "Free Solo",
      "year": 2018,
      "kind": "documentary",
      "rating": 8.7,
      "runtime": 100,
      "overview": "无保护独攀酋长岩，全程只有一个人的意志。",
      "tagline": "一次失手就是终点",
      "genres": [
        "纪录",
        "运动"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#100c06",
        "mid": "#a87a3a",
        "accent": "#d8c9a8",
        "alt": "#d8c9a8",
        "lum": 0.1
      }
    },
    "variety:28": {
      "id": "variety:28",
      "title": "十三邀",
      "original": "Thirteen Invitations",
      "year": 2016,
      "kind": "variety",
      "rating": 9.1,
      "runtime": 60,
      "overview": "带着偏见出发，等待被某个受访者击碎。",
      "tagline": "许知远式的不合时宜",
      "genres": [
        "访谈"
      ],
      "favorite": false,
      "progress": {
        "pos": 2100,
        "dur": 3600
      },
      "quality": "1080p",
      "palette": {
        "base": "#100c10",
        "mid": "#7a5a8a",
        "accent": "#d8c2b8",
        "alt": "#d8c2b8",
        "lum": 0.9
      }
    },
    "variety:29": {
      "id": "variety:29",
      "title": "圆桌派",
      "original": "Round Table",
      "year": 2016,
      "kind": "variety",
      "rating": 9,
      "runtime": 70,
      "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
      "tagline": "四个人，一张桌",
      "genres": [
        "访谈"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0e0c08",
        "mid": "#8a6a4a",
        "accent": "#d8c9a8",
        "alt": "#d8c9a8",
        "lum": 0.5
      }
    },
    "anime:30": {
      "id": "anime:30",
      "title": "新世纪福音战士",
      "original": "Neon Genesis Evangelion",
      "year": 1995,
      "kind": "anime",
      "rating": 9.3,
      "runtime": 24,
      "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
      "tagline": "不能逃避",
      "genres": [
        "动画",
        "科幻"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#0a0e14",
        "mid": "#5a7a9a",
        "accent": "#c9d6ea",
        "alt": "#c9d6ea",
        "lum": 0.5
      }
    },
    "anime:31": {
      "id": "anime:31",
      "title": "攻壳机动队 STAND ALONE COMPLEX",
      "original": "Ghost in the Shell: SAC",
      "year": 2002,
      "kind": "anime",
      "rating": 9,
      "runtime": 24,
      "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
      "tagline": "网络无限宽广",
      "genres": [
        "动画",
        "科幻"
      ],
      "favorite": false,
      "progress": {
        "pos": 1080,
        "dur": 1440
      },
      "quality": "1080p",
      "palette": {
        "base": "#080c10",
        "mid": "#3a6a8a",
        "accent": "#9ac9e0",
        "alt": "#9ac9e0",
        "lum": 0.5
      }
    },
    "anime:32": {
      "id": "anime:32",
      "title": "千年女优",
      "original": "Millennium Actress",
      "year": 2001,
      "kind": "anime",
      "rating": 8.8,
      "runtime": 87,
      "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
      "tagline": "我一直在追着他",
      "genres": [
        "剧情",
        "动画"
      ],
      "favorite": false,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#140c0c",
        "mid": "#b83a3a",
        "accent": "#d8b06a",
        "alt": "#d8b06a",
        "lum": 0.5
      }
    },
    "other:33": {
      "id": "other:33",
      "title": "冰岛环岛 · 2024",
      "original": "Iceland Roadtrip",
      "year": 2024,
      "kind": "other",
      "rating": null,
      "runtime": 42,
      "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
      "tagline": "十天，两千公里",
      "genres": [
        "个人影像"
      ],
      "favorite": false,
      "progress": {
        "pos": 480,
        "dur": 2520
      },
      "quality": "4K",
      "palette": {
        "base": "#0c1014",
        "mid": "#5a7a8a",
        "accent": "#c9d6d8",
        "alt": "#c9d6d8",
        "lum": 0.5
      }
    },
    "other:34": {
      "id": "other:34",
      "title": "家庭录像 2024",
      "original": "Home Videos 2024",
      "year": 2024,
      "kind": "other",
      "rating": null,
      "runtime": 96,
      "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
      "tagline": "一年的碎片",
      "genres": [
        "家庭"
      ],
      "favorite": true,
      "progress": null,
      "quality": "1080p",
      "palette": {
        "base": "#12100c",
        "mid": "#8a6a5a",
        "accent": "#d8c9b8",
        "alt": "#d8c9b8",
        "lum": 0.1
      }
    }
  },
  "collectionItemsById": {
    "collection:1": {
      "id": "collection:1",
      "name": "继续观看",
      "subtitle": "从上次停下的地方接着看",
      "type": "list",
      "source": "rule",
      "layout": "continue",
      "section": "section:1",
      "items": [
        {
          "id": "movie:6",
          "title": "奥本海默",
          "original": "Oppenheimer",
          "year": 2023,
          "kind": "movie",
          "rating": 8.6,
          "runtime": 181,
          "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
          "tagline": "我成了死神",
          "genres": [
            "传记",
            "历史"
          ],
          "favorite": true,
          "progress": {
            "pos": 3720,
            "dur": 10860
          },
          "quality": "4K",
          "palette": {
            "base": "#100e12",
            "mid": "#c9a24a",
            "accent": "#8c3b2a",
            "alt": "#8c3b2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:11",
          "title": "黑暗骑士",
          "original": "The Dark Knight",
          "year": 2008,
          "kind": "movie",
          "rating": 9.2,
          "runtime": 152,
          "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
          "tagline": "为什么这么严肃",
          "genres": [
            "动作",
            "犯罪"
          ],
          "favorite": false,
          "progress": {
            "pos": 2400,
            "dur": 9120
          },
          "quality": "1080p",
          "palette": {
            "base": "#080b0e",
            "mid": "#4a5a6a",
            "accent": "#8a9aa8",
            "alt": "#8a9aa8",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:2": {
      "id": "collection:2",
      "name": "最近添加",
      "subtitle": "刚入库的片子",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:1",
      "items": [
        {
          "id": "movie:1",
          "title": "沙丘",
          "original": "Dune",
          "year": 2021,
          "kind": "movie",
          "rating": 8,
          "runtime": 155,
          "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
          "tagline": "恐惧是思维的杀手",
          "genres": [
            "冒险",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#2b1a0c",
            "mid": "#c98b3e",
            "accent": "#7a4a1c",
            "alt": "#7a4a1c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:2",
          "title": "银翼杀手 2049",
          "original": "Blade Runner 2049",
          "year": 2017,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 164,
          "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
          "tagline": "所有答案都埋在雨里",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#160e14",
            "mid": "#e0762f",
            "accent": "#4a2b6b",
            "alt": "#4a2b6b",
            "lum": 0.9
          }
        },
        {
          "id": "movie:3",
          "title": "星际穿越",
          "original": "Interstellar",
          "year": 2014,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 169,
          "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
          "tagline": "不要温和地走进那个良夜",
          "genres": [
            "剧情",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080e18",
            "mid": "#5f7fbf",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "movie:4",
          "title": "瞬息全宇宙",
          "original": "Everything Everywhere All at Once",
          "year": 2022,
          "kind": "movie",
          "rating": 8.2,
          "runtime": 139,
          "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
          "tagline": "每一个选择都是一个宇宙",
          "genres": [
            "喜剧",
            "奇幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#120818",
            "mid": "#e0459a",
            "accent": "#3fbfae",
            "alt": "#3fbfae",
            "lum": 0.1
          }
        },
        {
          "id": "movie:5",
          "title": "花样年华",
          "original": "In the Mood for Love",
          "year": 2000,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 98,
          "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
          "tagline": "如果我多一张船票",
          "genres": [
            "剧情",
            "爱情"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#180c0e",
            "mid": "#b8394f",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:6",
          "title": "奥本海默",
          "original": "Oppenheimer",
          "year": 2023,
          "kind": "movie",
          "rating": 8.6,
          "runtime": 181,
          "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
          "tagline": "我成了死神",
          "genres": [
            "传记",
            "历史"
          ],
          "favorite": true,
          "progress": {
            "pos": 3720,
            "dur": 10860
          },
          "quality": "4K",
          "palette": {
            "base": "#100e12",
            "mid": "#c9a24a",
            "accent": "#8c3b2a",
            "alt": "#8c3b2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:7",
          "title": "疯狂的麦克斯：狂暴之路",
          "original": "Mad Max: Fury Road",
          "year": 2015,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 120,
          "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
          "tagline": "谁杀死了世界",
          "genres": [
            "动作",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#210e06",
            "mid": "#e2622a",
            "accent": "#4d6f8a",
            "alt": "#4d6f8a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:8",
          "title": "寄生虫",
          "original": "Parasite",
          "year": 2019,
          "kind": "movie",
          "rating": 8.8,
          "runtime": 132,
          "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
          "tagline": "有钱所以善良",
          "genres": [
            "剧情",
            "惊悚"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c100c",
            "mid": "#7d8a63",
            "accent": "#c9c2a8",
            "alt": "#c9c2a8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:9",
          "title": "千与千寻",
          "original": "Spirited Away",
          "year": 2001,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 125,
          "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
          "tagline": "名字被夺走就回不去了",
          "genres": [
            "动画",
            "奇幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a1416",
            "mid": "#4fa8a0",
            "accent": "#e2b45c",
            "alt": "#e2b45c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:10",
          "title": "教父",
          "original": "The Godfather",
          "year": 1972,
          "kind": "movie",
          "rating": 9.3,
          "runtime": 175,
          "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
          "tagline": "我会给他一个无法拒绝的条件",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c0908",
            "mid": "#8a6a3a",
            "accent": "#3a2a1a",
            "alt": "#3a2a1a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:11",
          "title": "黑暗骑士",
          "original": "The Dark Knight",
          "year": 2008,
          "kind": "movie",
          "rating": 9.2,
          "runtime": 152,
          "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
          "tagline": "为什么这么严肃",
          "genres": [
            "动作",
            "犯罪"
          ],
          "favorite": false,
          "progress": {
            "pos": 2400,
            "dur": 9120
          },
          "quality": "1080p",
          "palette": {
            "base": "#080b0e",
            "mid": "#4a5a6a",
            "accent": "#8a9aa8",
            "alt": "#8a9aa8",
            "lum": 0.9
          }
        },
        {
          "id": "movie:12",
          "title": "布达佩斯大饭店",
          "original": "The Grand Budapest Hotel",
          "year": 2014,
          "kind": "movie",
          "rating": 8.9,
          "runtime": 99,
          "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
          "tagline": "文明的微光",
          "genres": [
            "剧情",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#221020",
            "mid": "#e08a9a",
            "accent": "#f0c98a",
            "alt": "#f0c98a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:13",
          "title": "爱乐之城",
          "original": "La La Land",
          "year": 2016,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 128,
          "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
          "tagline": "致那些做梦的人",
          "genres": [
            "爱情",
            "音乐"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e28",
            "mid": "#5a6ad0",
            "accent": "#e0a0b8",
            "alt": "#e0a0b8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:14",
          "title": "流浪地球 2",
          "original": "The Wandering Earth II",
          "year": 2023,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 173,
          "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
          "tagline": "没有人的文明毫无意义",
          "genres": [
            "灾难",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K",
          "palette": {
            "base": "#080e14",
            "mid": "#3a7f9a",
            "accent": "#c25a3a",
            "alt": "#c25a3a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:15",
          "title": "让子弹飞",
          "original": "Let the Bullets Fly",
          "year": 2010,
          "kind": "movie",
          "rating": 9,
          "runtime": 132,
          "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
          "tagline": "霸气侧漏",
          "genres": [
            "动作",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#160c08",
            "mid": "#b03a2a",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:16",
          "title": "卧虎藏龙",
          "original": "Crouching Tiger, Hidden Dragon",
          "year": 2000,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 120,
          "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
          "tagline": "把手握紧，里面什么都没有",
          "genres": [
            "剧情",
            "武侠"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a100c",
            "mid": "#5f8a5a",
            "accent": "#c9d6b8",
            "alt": "#c9d6b8",
            "lum": 0.5
          }
        },
        {
          "id": "movie:17",
          "title": "蜘蛛侠：平行宇宙",
          "original": "Spider-Man: Into the Spider-Verse",
          "year": 2018,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 117,
          "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
          "tagline": "谁都能戴上面具",
          "genres": [
            "动作",
            "动画"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#170b22",
            "mid": "#e02f6a",
            "accent": "#3fd0e0",
            "alt": "#3fd0e0",
            "lum": 0.5
          }
        },
        {
          "id": "movie:18",
          "title": "盗梦空间",
          "original": "Inception",
          "year": 2010,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 148,
          "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
          "tagline": "梦是唯一真实的",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c25a2a",
            "alt": "#c25a2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:19",
          "title": "敦刻尔克",
          "original": "Dunkirk",
          "year": 2017,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 106,
          "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
          "tagline": "活下去就是胜利",
          "genres": [
            "剧情",
            "战争"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0e1216",
            "mid": "#6a8aa0",
            "accent": "#c9b06a",
            "alt": "#c9b06a",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:3": {
      "id": "collection:3",
      "name": "科幻电影",
      "subtitle": "关于时间、空间与机器",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:3",
      "items": [
        {
          "id": "movie:1",
          "title": "沙丘",
          "original": "Dune",
          "year": 2021,
          "kind": "movie",
          "rating": 8,
          "runtime": 155,
          "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
          "tagline": "恐惧是思维的杀手",
          "genres": [
            "冒险",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#2b1a0c",
            "mid": "#c98b3e",
            "accent": "#7a4a1c",
            "alt": "#7a4a1c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:2",
          "title": "银翼杀手 2049",
          "original": "Blade Runner 2049",
          "year": 2017,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 164,
          "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
          "tagline": "所有答案都埋在雨里",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#160e14",
            "mid": "#e0762f",
            "accent": "#4a2b6b",
            "alt": "#4a2b6b",
            "lum": 0.9
          }
        },
        {
          "id": "movie:3",
          "title": "星际穿越",
          "original": "Interstellar",
          "year": 2014,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 169,
          "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
          "tagline": "不要温和地走进那个良夜",
          "genres": [
            "剧情",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080e18",
            "mid": "#5f7fbf",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "movie:7",
          "title": "疯狂的麦克斯：狂暴之路",
          "original": "Mad Max: Fury Road",
          "year": 2015,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 120,
          "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
          "tagline": "谁杀死了世界",
          "genres": [
            "动作",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#210e06",
            "mid": "#e2622a",
            "accent": "#4d6f8a",
            "alt": "#4d6f8a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:14",
          "title": "流浪地球 2",
          "original": "The Wandering Earth II",
          "year": 2023,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 173,
          "overview": "在太阳危机面前，人类把整颗地球推离轨道，代价是一代人。",
          "tagline": "没有人的文明毫无意义",
          "genres": [
            "灾难",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K",
          "palette": {
            "base": "#080e14",
            "mid": "#3a7f9a",
            "accent": "#c25a3a",
            "alt": "#c25a3a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:18",
          "title": "盗梦空间",
          "original": "Inception",
          "year": 2010,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 148,
          "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
          "tagline": "梦是唯一真实的",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c25a2a",
            "alt": "#c25a2a",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:4": {
      "id": "collection:4",
      "name": "喜剧电影",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:3",
      "items": [
        {
          "id": "movie:4",
          "title": "瞬息全宇宙",
          "original": "Everything Everywhere All at Once",
          "year": 2022,
          "kind": "movie",
          "rating": 8.2,
          "runtime": 139,
          "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
          "tagline": "每一个选择都是一个宇宙",
          "genres": [
            "喜剧",
            "奇幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#120818",
            "mid": "#e0459a",
            "accent": "#3fbfae",
            "alt": "#3fbfae",
            "lum": 0.1
          }
        },
        {
          "id": "movie:12",
          "title": "布达佩斯大饭店",
          "original": "The Grand Budapest Hotel",
          "year": 2014,
          "kind": "movie",
          "rating": 8.9,
          "runtime": 99,
          "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
          "tagline": "文明的微光",
          "genres": [
            "剧情",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#221020",
            "mid": "#e08a9a",
            "accent": "#f0c98a",
            "alt": "#f0c98a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:15",
          "title": "让子弹飞",
          "original": "Let the Bullets Fly",
          "year": 2010,
          "kind": "movie",
          "rating": 9,
          "runtime": 132,
          "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
          "tagline": "霸气侧漏",
          "genres": [
            "动作",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#160c08",
            "mid": "#b03a2a",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:5": {
      "id": "collection:5",
      "name": "高分电影",
      "subtitle": "评分 8.4 以上，用网格摊开",
      "type": "list",
      "source": "rule",
      "layout": "grid",
      "section": "section:3",
      "items": [
        {
          "id": "movie:3",
          "title": "星际穿越",
          "original": "Interstellar",
          "year": 2014,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 169,
          "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
          "tagline": "不要温和地走进那个良夜",
          "genres": [
            "剧情",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080e18",
            "mid": "#5f7fbf",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "movie:5",
          "title": "花样年华",
          "original": "In the Mood for Love",
          "year": 2000,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 98,
          "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
          "tagline": "如果我多一张船票",
          "genres": [
            "剧情",
            "爱情"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#180c0e",
            "mid": "#b8394f",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:6",
          "title": "奥本海默",
          "original": "Oppenheimer",
          "year": 2023,
          "kind": "movie",
          "rating": 8.6,
          "runtime": 181,
          "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
          "tagline": "我成了死神",
          "genres": [
            "传记",
            "历史"
          ],
          "favorite": true,
          "progress": {
            "pos": 3720,
            "dur": 10860
          },
          "quality": "4K",
          "palette": {
            "base": "#100e12",
            "mid": "#c9a24a",
            "accent": "#8c3b2a",
            "alt": "#8c3b2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:7",
          "title": "疯狂的麦克斯：狂暴之路",
          "original": "Mad Max: Fury Road",
          "year": 2015,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 120,
          "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
          "tagline": "谁杀死了世界",
          "genres": [
            "动作",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#210e06",
            "mid": "#e2622a",
            "accent": "#4d6f8a",
            "alt": "#4d6f8a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:8",
          "title": "寄生虫",
          "original": "Parasite",
          "year": 2019,
          "kind": "movie",
          "rating": 8.8,
          "runtime": 132,
          "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
          "tagline": "有钱所以善良",
          "genres": [
            "剧情",
            "惊悚"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c100c",
            "mid": "#7d8a63",
            "accent": "#c9c2a8",
            "alt": "#c9c2a8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:9",
          "title": "千与千寻",
          "original": "Spirited Away",
          "year": 2001,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 125,
          "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
          "tagline": "名字被夺走就回不去了",
          "genres": [
            "动画",
            "奇幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a1416",
            "mid": "#4fa8a0",
            "accent": "#e2b45c",
            "alt": "#e2b45c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:10",
          "title": "教父",
          "original": "The Godfather",
          "year": 1972,
          "kind": "movie",
          "rating": 9.3,
          "runtime": 175,
          "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
          "tagline": "我会给他一个无法拒绝的条件",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c0908",
            "mid": "#8a6a3a",
            "accent": "#3a2a1a",
            "alt": "#3a2a1a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:11",
          "title": "黑暗骑士",
          "original": "The Dark Knight",
          "year": 2008,
          "kind": "movie",
          "rating": 9.2,
          "runtime": 152,
          "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
          "tagline": "为什么这么严肃",
          "genres": [
            "动作",
            "犯罪"
          ],
          "favorite": false,
          "progress": {
            "pos": 2400,
            "dur": 9120
          },
          "quality": "1080p",
          "palette": {
            "base": "#080b0e",
            "mid": "#4a5a6a",
            "accent": "#8a9aa8",
            "alt": "#8a9aa8",
            "lum": 0.9
          }
        },
        {
          "id": "movie:12",
          "title": "布达佩斯大饭店",
          "original": "The Grand Budapest Hotel",
          "year": 2014,
          "kind": "movie",
          "rating": 8.9,
          "runtime": 99,
          "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
          "tagline": "文明的微光",
          "genres": [
            "剧情",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#221020",
            "mid": "#e08a9a",
            "accent": "#f0c98a",
            "alt": "#f0c98a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:15",
          "title": "让子弹飞",
          "original": "Let the Bullets Fly",
          "year": 2010,
          "kind": "movie",
          "rating": 9,
          "runtime": 132,
          "overview": "土匪冒充县长进城，遇上了一个更会演戏的恶霸。",
          "tagline": "霸气侧漏",
          "genres": [
            "动作",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#160c08",
            "mid": "#b03a2a",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:17",
          "title": "蜘蛛侠：平行宇宙",
          "original": "Spider-Man: Into the Spider-Verse",
          "year": 2018,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 117,
          "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
          "tagline": "谁都能戴上面具",
          "genres": [
            "动作",
            "动画"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#170b22",
            "mid": "#e02f6a",
            "accent": "#3fd0e0",
            "alt": "#3fd0e0",
            "lum": 0.5
          }
        },
        {
          "id": "movie:18",
          "title": "盗梦空间",
          "original": "Inception",
          "year": 2010,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 148,
          "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
          "tagline": "梦是唯一真实的",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c25a2a",
            "alt": "#c25a2a",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:6": {
      "id": "collection:6",
      "name": "奥斯卡获奖",
      "subtitle": "手动收藏的获奖片单",
      "type": "awards",
      "source": "manual",
      "layout": "rail",
      "section": "section:4",
      "items": [
        {
          "id": "movie:6",
          "title": "奥本海默",
          "original": "Oppenheimer",
          "year": 2023,
          "kind": "movie",
          "rating": 8.6,
          "runtime": 181,
          "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
          "tagline": "我成了死神",
          "genres": [
            "传记",
            "历史"
          ],
          "favorite": true,
          "progress": {
            "pos": 3720,
            "dur": 10860
          },
          "quality": "4K",
          "palette": {
            "base": "#100e12",
            "mid": "#c9a24a",
            "accent": "#8c3b2a",
            "alt": "#8c3b2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:8",
          "title": "寄生虫",
          "original": "Parasite",
          "year": 2019,
          "kind": "movie",
          "rating": 8.8,
          "runtime": 132,
          "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
          "tagline": "有钱所以善良",
          "genres": [
            "剧情",
            "惊悚"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c100c",
            "mid": "#7d8a63",
            "accent": "#c9c2a8",
            "alt": "#c9c2a8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:10",
          "title": "教父",
          "original": "The Godfather",
          "year": 1972,
          "kind": "movie",
          "rating": 9.3,
          "runtime": 175,
          "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
          "tagline": "我会给他一个无法拒绝的条件",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c0908",
            "mid": "#8a6a3a",
            "accent": "#3a2a1a",
            "alt": "#3a2a1a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:13",
          "title": "爱乐之城",
          "original": "La La Land",
          "year": 2016,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 128,
          "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
          "tagline": "致那些做梦的人",
          "genres": [
            "爱情",
            "音乐"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e28",
            "mid": "#5a6ad0",
            "accent": "#e0a0b8",
            "alt": "#e0a0b8",
            "lum": 0.1
          }
        }
      ]
    },
    "collection:7": {
      "id": "collection:7",
      "name": "我的收藏",
      "subtitle": "你亲手标记的",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:4",
      "items": [
        {
          "id": "movie:5",
          "title": "花样年华",
          "original": "In the Mood for Love",
          "year": 2000,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 98,
          "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
          "tagline": "如果我多一张船票",
          "genres": [
            "剧情",
            "爱情"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#180c0e",
            "mid": "#b8394f",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:6",
          "title": "奥本海默",
          "original": "Oppenheimer",
          "year": 2023,
          "kind": "movie",
          "rating": 8.6,
          "runtime": 181,
          "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
          "tagline": "我成了死神",
          "genres": [
            "传记",
            "历史"
          ],
          "favorite": true,
          "progress": {
            "pos": 3720,
            "dur": 10860
          },
          "quality": "4K",
          "palette": {
            "base": "#100e12",
            "mid": "#c9a24a",
            "accent": "#8c3b2a",
            "alt": "#8c3b2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:7",
          "title": "疯狂的麦克斯：狂暴之路",
          "original": "Mad Max: Fury Road",
          "year": 2015,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 120,
          "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
          "tagline": "谁杀死了世界",
          "genres": [
            "动作",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#210e06",
            "mid": "#e2622a",
            "accent": "#4d6f8a",
            "alt": "#4d6f8a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:8",
          "title": "寄生虫",
          "original": "Parasite",
          "year": 2019,
          "kind": "movie",
          "rating": 8.8,
          "runtime": 132,
          "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
          "tagline": "有钱所以善良",
          "genres": [
            "剧情",
            "惊悚"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c100c",
            "mid": "#7d8a63",
            "accent": "#c9c2a8",
            "alt": "#c9c2a8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:9",
          "title": "千与千寻",
          "original": "Spirited Away",
          "year": 2001,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 125,
          "overview": "少女千寻误入神灵的澡堂，用劳动与名字换回回家的路。",
          "tagline": "名字被夺走就回不去了",
          "genres": [
            "动画",
            "奇幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a1416",
            "mid": "#4fa8a0",
            "accent": "#e2b45c",
            "alt": "#e2b45c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:10",
          "title": "教父",
          "original": "The Godfather",
          "year": 1972,
          "kind": "movie",
          "rating": 9.3,
          "runtime": 175,
          "overview": "一个家族的权力交接，也是一个儿子彻底告别自己的过程。",
          "tagline": "我会给他一个无法拒绝的条件",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c0908",
            "mid": "#8a6a3a",
            "accent": "#3a2a1a",
            "alt": "#3a2a1a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:17",
          "title": "蜘蛛侠：平行宇宙",
          "original": "Spider-Man: Into the Spider-Verse",
          "year": 2018,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 117,
          "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
          "tagline": "谁都能戴上面具",
          "genres": [
            "动作",
            "动画"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#170b22",
            "mid": "#e02f6a",
            "accent": "#3fd0e0",
            "alt": "#3fd0e0",
            "lum": 0.5
          }
        },
        {
          "id": "movie:18",
          "title": "盗梦空间",
          "original": "Inception",
          "year": 2010,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 148,
          "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
          "tagline": "梦是唯一真实的",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c25a2a",
            "alt": "#c25a2a",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:8": {
      "id": "collection:8",
      "name": "JARVIS 推荐",
      "subtitle": "看了你最近标记的作品",
      "type": "ai",
      "source": "ai",
      "layout": "rail",
      "section": "section:4",
      "items": [
        {
          "id": "movie:4",
          "title": "瞬息全宇宙",
          "original": "Everything Everywhere All at Once",
          "year": 2022,
          "kind": "movie",
          "rating": 8.2,
          "runtime": 139,
          "overview": "一位疲于奔命的洗衣店老板娘，被迫在无数个自己之间拯救世界。",
          "tagline": "每一个选择都是一个宇宙",
          "genres": [
            "喜剧",
            "奇幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#120818",
            "mid": "#e0459a",
            "accent": "#3fbfae",
            "alt": "#3fbfae",
            "lum": 0.1
          }
        },
        {
          "id": "movie:7",
          "title": "疯狂的麦克斯：狂暴之路",
          "original": "Mad Max: Fury Road",
          "year": 2015,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 120,
          "overview": "一场横穿荒原的两小时追逃，几乎没有喘息。",
          "tagline": "谁杀死了世界",
          "genres": [
            "动作",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#210e06",
            "mid": "#e2622a",
            "accent": "#4d6f8a",
            "alt": "#4d6f8a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:12",
          "title": "布达佩斯大饭店",
          "original": "The Grand Budapest Hotel",
          "year": 2014,
          "kind": "movie",
          "rating": 8.9,
          "runtime": 99,
          "overview": "一位礼宾司与他的门童，在一场遗产谋杀案里守护最后的体面。",
          "tagline": "文明的微光",
          "genres": [
            "剧情",
            "喜剧"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#221020",
            "mid": "#e08a9a",
            "accent": "#f0c98a",
            "alt": "#f0c98a",
            "lum": 0.5
          }
        },
        {
          "id": "movie:13",
          "title": "爱乐之城",
          "original": "La La Land",
          "year": 2016,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 128,
          "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
          "tagline": "致那些做梦的人",
          "genres": [
            "爱情",
            "音乐"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e28",
            "mid": "#5a6ad0",
            "accent": "#e0a0b8",
            "alt": "#e0a0b8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:17",
          "title": "蜘蛛侠：平行宇宙",
          "original": "Spider-Man: Into the Spider-Verse",
          "year": 2018,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 117,
          "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
          "tagline": "谁都能戴上面具",
          "genres": [
            "动作",
            "动画"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#170b22",
            "mid": "#e02f6a",
            "accent": "#3fd0e0",
            "alt": "#3fd0e0",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:9": {
      "id": "collection:9",
      "name": "诺兰作品集",
      "subtitle": "时间线总是被折叠",
      "type": "director",
      "source": "manual",
      "layout": "shelf",
      "section": "section:2",
      "items": [
        {
          "id": "movie:3",
          "title": "星际穿越",
          "original": "Interstellar",
          "year": 2014,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 169,
          "overview": "为寻找人类新家园，一支队伍穿越虫洞，代价是与女儿相隔的時間本身。",
          "tagline": "不要温和地走进那个良夜",
          "genres": [
            "剧情",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080e18",
            "mid": "#5f7fbf",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "movie:6",
          "title": "奥本海默",
          "original": "Oppenheimer",
          "year": 2023,
          "kind": "movie",
          "rating": 8.6,
          "runtime": 181,
          "overview": "一个物理学家在沙漠中点燃了新时代，也把自己交给了审判。",
          "tagline": "我成了死神",
          "genres": [
            "传记",
            "历史"
          ],
          "favorite": true,
          "progress": {
            "pos": 3720,
            "dur": 10860
          },
          "quality": "4K",
          "palette": {
            "base": "#100e12",
            "mid": "#c9a24a",
            "accent": "#8c3b2a",
            "alt": "#8c3b2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:11",
          "title": "黑暗骑士",
          "original": "The Dark Knight",
          "year": 2008,
          "kind": "movie",
          "rating": 9.2,
          "runtime": 152,
          "overview": "一个不讲规则的对手，逼问这座城市到底值不值得被拯救。",
          "tagline": "为什么这么严肃",
          "genres": [
            "动作",
            "犯罪"
          ],
          "favorite": false,
          "progress": {
            "pos": 2400,
            "dur": 9120
          },
          "quality": "1080p",
          "palette": {
            "base": "#080b0e",
            "mid": "#4a5a6a",
            "accent": "#8a9aa8",
            "alt": "#8a9aa8",
            "lum": 0.9
          }
        },
        {
          "id": "movie:18",
          "title": "盗梦空间",
          "original": "Inception",
          "year": 2010,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 148,
          "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
          "tagline": "梦是唯一真实的",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c25a2a",
            "alt": "#c25a2a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:19",
          "title": "敦刻尔克",
          "original": "Dunkirk",
          "year": 2017,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 106,
          "overview": "四十万人被困在海滩上，三条时间线在同一个下午收拢。",
          "tagline": "活下去就是胜利",
          "genres": [
            "剧情",
            "战争"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0e1216",
            "mid": "#6a8aa0",
            "accent": "#c9b06a",
            "alt": "#c9b06a",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:10": {
      "id": "collection:10",
      "name": "我的 4K 收藏",
      "subtitle": "4K HDR / Dolby Vision",
      "type": "quality",
      "source": "rule",
      "layout": "featured",
      "section": "section:2",
      "items": [
        {
          "id": "movie:1",
          "title": "沙丘",
          "original": "Dune",
          "year": 2021,
          "kind": "movie",
          "rating": 8,
          "runtime": 155,
          "overview": "少年保罗被卷入一场围绕香料星球的权力漩涡，命运把他推向沙漠深处。",
          "tagline": "恐惧是思维的杀手",
          "genres": [
            "冒险",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#2b1a0c",
            "mid": "#c98b3e",
            "accent": "#7a4a1c",
            "alt": "#7a4a1c",
            "lum": 0.5
          }
        },
        {
          "id": "movie:2",
          "title": "银翼杀手 2049",
          "original": "Blade Runner 2049",
          "year": 2017,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 164,
          "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
          "tagline": "所有答案都埋在雨里",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#160e14",
            "mid": "#e0762f",
            "accent": "#4a2b6b",
            "alt": "#4a2b6b",
            "lum": 0.9
          }
        },
        {
          "id": "movie:17",
          "title": "蜘蛛侠：平行宇宙",
          "original": "Spider-Man: Into the Spider-Verse",
          "year": 2018,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 117,
          "overview": "六个宇宙的蜘蛛侠被卷到一起，一个少年必须先相信自己是那个英雄。",
          "tagline": "谁都能戴上面具",
          "genres": [
            "动作",
            "动画"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#170b22",
            "mid": "#e02f6a",
            "accent": "#3fd0e0",
            "alt": "#3fd0e0",
            "lum": 0.5
          }
        },
        {
          "id": "movie:18",
          "title": "盗梦空间",
          "original": "Inception",
          "year": 2010,
          "kind": "movie",
          "rating": 9.4,
          "runtime": 148,
          "overview": "一支团队潜入他人梦境窃取秘密，最后一次任务却是往梦里种下一个念头。",
          "tagline": "梦是唯一真实的",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c25a2a",
            "alt": "#c25a2a",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:11": {
      "id": "collection:11",
      "name": "雨夜观影",
      "subtitle": "适合下雨天重看的电影",
      "type": "theme",
      "source": "ai",
      "layout": "featured",
      "section": "section:2",
      "items": [
        {
          "id": "movie:2",
          "title": "银翼杀手 2049",
          "original": "Blade Runner 2049",
          "year": 2017,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 164,
          "overview": "复制人警探 K 追查一桩被掩埋三十年的秘密，线索指向一个不该存在的孩子。",
          "tagline": "所有答案都埋在雨里",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "4K HDR",
          "palette": {
            "base": "#160e14",
            "mid": "#e0762f",
            "accent": "#4a2b6b",
            "alt": "#4a2b6b",
            "lum": 0.9
          }
        },
        {
          "id": "movie:5",
          "title": "花样年华",
          "original": "In the Mood for Love",
          "year": 2000,
          "kind": "movie",
          "rating": 8.7,
          "runtime": 98,
          "overview": "两个被各自伴侣背叛的邻居，在狭窄的楼道里反复排练一场从未发生的告白。",
          "tagline": "如果我多一张船票",
          "genres": [
            "剧情",
            "爱情"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#180c0e",
            "mid": "#b8394f",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.9
          }
        },
        {
          "id": "movie:8",
          "title": "寄生虫",
          "original": "Parasite",
          "year": 2019,
          "kind": "movie",
          "rating": 8.8,
          "runtime": 132,
          "overview": "一家人以精巧的谎言渗入豪宅，直到地下室的秘密浮出水面。",
          "tagline": "有钱所以善良",
          "genres": [
            "剧情",
            "惊悚"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0c100c",
            "mid": "#7d8a63",
            "accent": "#c9c2a8",
            "alt": "#c9c2a8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:13",
          "title": "爱乐之城",
          "original": "La La Land",
          "year": 2016,
          "kind": "movie",
          "rating": 8.4,
          "runtime": 128,
          "overview": "两个在洛杉矶挣扎的年轻人，在梦想与彼此之间做了一次选择。",
          "tagline": "致那些做梦的人",
          "genres": [
            "爱情",
            "音乐"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e28",
            "mid": "#5a6ad0",
            "accent": "#e0a0b8",
            "alt": "#e0a0b8",
            "lum": 0.1
          }
        },
        {
          "id": "movie:16",
          "title": "卧虎藏龙",
          "original": "Crouching Tiger, Hidden Dragon",
          "year": 2000,
          "kind": "movie",
          "rating": 8.3,
          "runtime": 120,
          "overview": "一把青冥剑牵出两代人的压抑与江湖的规矩。",
          "tagline": "把手握紧，里面什么都没有",
          "genres": [
            "剧情",
            "武侠"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a100c",
            "mid": "#5f8a5a",
            "accent": "#c9d6b8",
            "alt": "#c9d6b8",
            "lum": 0.5
          }
        },
        {
          "id": "series:20",
          "title": "漫长的季节",
          "original": "The Long Season",
          "year": 2023,
          "kind": "series",
          "rating": 9.4,
          "runtime": 60,
          "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
          "tagline": "打个响指吧",
          "genres": [
            "剧情",
            "悬疑"
          ],
          "favorite": false,
          "progress": {
            "pos": 2520,
            "dur": 3600
          },
          "quality": "4K",
          "palette": {
            "base": "#100c08",
            "mid": "#8a7a4a",
            "accent": "#c98b3e",
            "alt": "#c98b3e",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:12": {
      "id": "collection:12",
      "name": "正在追",
      "subtitle": "还没追完的",
      "type": "list",
      "source": "rule",
      "layout": "continue",
      "section": "section:5",
      "items": [
        {
          "id": "series:20",
          "title": "漫长的季节",
          "original": "The Long Season",
          "year": 2023,
          "kind": "series",
          "rating": 9.4,
          "runtime": 60,
          "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
          "tagline": "打个响指吧",
          "genres": [
            "剧情",
            "悬疑"
          ],
          "favorite": false,
          "progress": {
            "pos": 2520,
            "dur": 3600
          },
          "quality": "4K",
          "palette": {
            "base": "#100c08",
            "mid": "#8a7a4a",
            "accent": "#c98b3e",
            "alt": "#c98b3e",
            "lum": 0.9
          }
        },
        {
          "id": "series:21",
          "title": "三体",
          "original": "Three-Body",
          "year": 2023,
          "kind": "series",
          "rating": 8.5,
          "runtime": 45,
          "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
          "tagline": "不要回答",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 720,
            "dur": 2700
          },
          "quality": "4K",
          "palette": {
            "base": "#060a10",
            "mid": "#2f5f8a",
            "accent": "#9ac9e0",
            "alt": "#9ac9e0",
            "lum": 0.5
          }
        },
        {
          "id": "series:22",
          "title": "权力的游戏",
          "original": "Game of Thrones",
          "year": 2011,
          "kind": "series",
          "rating": 9.5,
          "runtime": 57,
          "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
          "tagline": "凛冬将至",
          "genres": [
            "剧情",
            "奇幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1800,
            "dur": 3420
          },
          "quality": "1080p",
          "palette": {
            "base": "#0b0f13",
            "mid": "#5a6a7a",
            "accent": "#b08a5a",
            "alt": "#b08a5a",
            "lum": 0.1
          }
        }
      ]
    },
    "collection:13": {
      "id": "collection:13",
      "name": "高分剧集",
      "subtitle": "评分 9.0 以上",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:6",
      "items": [
        {
          "id": "series:20",
          "title": "漫长的季节",
          "original": "The Long Season",
          "year": 2023,
          "kind": "series",
          "rating": 9.4,
          "runtime": 60,
          "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
          "tagline": "打个响指吧",
          "genres": [
            "剧情",
            "悬疑"
          ],
          "favorite": false,
          "progress": {
            "pos": 2520,
            "dur": 3600
          },
          "quality": "4K",
          "palette": {
            "base": "#100c08",
            "mid": "#8a7a4a",
            "accent": "#c98b3e",
            "alt": "#c98b3e",
            "lum": 0.9
          }
        },
        {
          "id": "series:22",
          "title": "权力的游戏",
          "original": "Game of Thrones",
          "year": 2011,
          "kind": "series",
          "rating": 9.5,
          "runtime": 57,
          "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
          "tagline": "凛冬将至",
          "genres": [
            "剧情",
            "奇幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1800,
            "dur": 3420
          },
          "quality": "1080p",
          "palette": {
            "base": "#0b0f13",
            "mid": "#5a6a7a",
            "accent": "#b08a5a",
            "alt": "#b08a5a",
            "lum": 0.1
          }
        },
        {
          "id": "series:23",
          "title": "绝命毒师",
          "original": "Breaking Bad",
          "year": 2008,
          "kind": "series",
          "rating": 9.6,
          "runtime": 47,
          "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
          "tagline": "我不是在赚钱，我是在建造",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#161006",
            "mid": "#c9a83a",
            "accent": "#5a5a2a",
            "alt": "#5a5a2a",
            "lum": 0.9
          }
        },
        {
          "id": "series:24",
          "title": "黑镜",
          "original": "Black Mirror",
          "year": 2011,
          "kind": "series",
          "rating": 9,
          "runtime": 60,
          "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
          "tagline": "每一集都是一面镜子",
          "genres": [
            "惊悚",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080c10",
            "mid": "#3a6a9a",
            "accent": "#e04a5a",
            "alt": "#e04a5a",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:14": {
      "id": "collection:14",
      "name": "国产剧",
      "subtitle": "",
      "type": "list",
      "source": "manual",
      "layout": "rail",
      "section": "section:6",
      "items": [
        {
          "id": "series:20",
          "title": "漫长的季节",
          "original": "The Long Season",
          "year": 2023,
          "kind": "series",
          "rating": 9.4,
          "runtime": 60,
          "overview": "东北小城的三位老人，用二十年追回一个被时间掩盖的真相。",
          "tagline": "打个响指吧",
          "genres": [
            "剧情",
            "悬疑"
          ],
          "favorite": false,
          "progress": {
            "pos": 2520,
            "dur": 3600
          },
          "quality": "4K",
          "palette": {
            "base": "#100c08",
            "mid": "#8a7a4a",
            "accent": "#c98b3e",
            "alt": "#c98b3e",
            "lum": 0.9
          }
        },
        {
          "id": "series:21",
          "title": "三体",
          "original": "Three-Body",
          "year": 2023,
          "kind": "series",
          "rating": 8.5,
          "runtime": 45,
          "overview": "一个来自四光年外的信号，把人类的科学推到了悬崖边。",
          "tagline": "不要回答",
          "genres": [
            "悬疑",
            "科幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 720,
            "dur": 2700
          },
          "quality": "4K",
          "palette": {
            "base": "#060a10",
            "mid": "#2f5f8a",
            "accent": "#9ac9e0",
            "alt": "#9ac9e0",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:15": {
      "id": "collection:15",
      "name": "美剧",
      "subtitle": "",
      "type": "list",
      "source": "manual",
      "layout": "rail",
      "section": "section:6",
      "items": [
        {
          "id": "series:22",
          "title": "权力的游戏",
          "original": "Game of Thrones",
          "year": 2011,
          "kind": "series",
          "rating": 9.5,
          "runtime": 57,
          "overview": "维斯特洛的贵族们争夺铁王座，而真正的威胁在长城以北。",
          "tagline": "凛冬将至",
          "genres": [
            "剧情",
            "奇幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1800,
            "dur": 3420
          },
          "quality": "1080p",
          "palette": {
            "base": "#0b0f13",
            "mid": "#5a6a7a",
            "accent": "#b08a5a",
            "alt": "#b08a5a",
            "lum": 0.1
          }
        },
        {
          "id": "series:23",
          "title": "绝命毒师",
          "original": "Breaking Bad",
          "year": 2008,
          "kind": "series",
          "rating": 9.6,
          "runtime": 47,
          "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
          "tagline": "我不是在赚钱，我是在建造",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#161006",
            "mid": "#c9a83a",
            "accent": "#5a5a2a",
            "alt": "#5a5a2a",
            "lum": 0.9
          }
        },
        {
          "id": "series:24",
          "title": "黑镜",
          "original": "Black Mirror",
          "year": 2011,
          "kind": "series",
          "rating": 9,
          "runtime": 60,
          "overview": "关于技术如何放大人性的短篇合集，几乎每一集都让人不适。",
          "tagline": "每一集都是一面镜子",
          "genres": [
            "惊悚",
            "科幻"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#080c10",
            "mid": "#3a6a9a",
            "accent": "#e04a5a",
            "alt": "#e04a5a",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:16": {
      "id": "collection:16",
      "name": "我的收藏",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:7",
      "items": [
        {
          "id": "series:23",
          "title": "绝命毒师",
          "original": "Breaking Bad",
          "year": 2008,
          "kind": "series",
          "rating": 9.6,
          "runtime": 47,
          "overview": "一个高中化学老师被诊断绝症后，做出了第一个错误的选择。",
          "tagline": "我不是在赚钱，我是在建造",
          "genres": [
            "剧情",
            "犯罪"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#161006",
            "mid": "#c9a83a",
            "accent": "#5a5a2a",
            "alt": "#5a5a2a",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:17": {
      "id": "collection:17",
      "name": "自然纪录片",
      "subtitle": "这颗星球最偏远的角落",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:8",
      "items": [
        {
          "id": "documentary:25",
          "title": "地球脉动",
          "original": "Planet Earth",
          "year": 2006,
          "kind": "documentary",
          "rating": 9.7,
          "runtime": 55,
          "overview": "十一年拍摄，只为记录这颗星球上最偏远的角落。",
          "tagline": "眼睛从未到达的地方",
          "genres": [
            "自然"
          ],
          "favorite": false,
          "progress": {
            "pos": 1200,
            "dur": 3300
          },
          "quality": "1080p",
          "palette": {
            "base": "#08100c",
            "mid": "#4a8a5a",
            "accent": "#c9d6a8",
            "alt": "#c9d6a8",
            "lum": 0.5
          }
        },
        {
          "id": "documentary:26",
          "title": "我的章鱼老师",
          "original": "My Octopus Teacher",
          "year": 2020,
          "kind": "documentary",
          "rating": 8.8,
          "runtime": 85,
          "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
          "tagline": "一年，一只章鱼",
          "genres": [
            "纪录",
            "自然"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K",
          "palette": {
            "base": "#061014",
            "mid": "#2a7a8a",
            "accent": "#9ad6d0",
            "alt": "#9ad6d0",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:18": {
      "id": "collection:18",
      "name": "科学纪录片",
      "subtitle": "",
      "type": "list",
      "source": "manual",
      "layout": "rail",
      "section": "section:8",
      "items": [
        {
          "id": "documentary:26",
          "title": "我的章鱼老师",
          "original": "My Octopus Teacher",
          "year": 2020,
          "kind": "documentary",
          "rating": 8.8,
          "runtime": 85,
          "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
          "tagline": "一年，一只章鱼",
          "genres": [
            "纪录",
            "自然"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K",
          "palette": {
            "base": "#061014",
            "mid": "#2a7a8a",
            "accent": "#9ad6d0",
            "alt": "#9ad6d0",
            "lum": 0.9
          }
        },
        {
          "id": "documentary:27",
          "title": "徒手攀岩",
          "original": "Free Solo",
          "year": 2018,
          "kind": "documentary",
          "rating": 8.7,
          "runtime": 100,
          "overview": "无保护独攀酋长岩，全程只有一个人的意志。",
          "tagline": "一次失手就是终点",
          "genres": [
            "纪录",
            "运动"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#100c06",
            "mid": "#a87a3a",
            "accent": "#d8c9a8",
            "alt": "#d8c9a8",
            "lum": 0.1
          }
        }
      ]
    },
    "collection:19": {
      "id": "collection:19",
      "name": "我的收藏",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:9",
      "items": [
        {
          "id": "documentary:26",
          "title": "我的章鱼老师",
          "original": "My Octopus Teacher",
          "year": 2020,
          "kind": "documentary",
          "rating": 8.8,
          "runtime": 85,
          "overview": "一个男人每天潜入南非海藻林，与一只章鱼建立了奇怪的友谊。",
          "tagline": "一年，一只章鱼",
          "genres": [
            "纪录",
            "自然"
          ],
          "favorite": true,
          "progress": null,
          "quality": "4K",
          "palette": {
            "base": "#061014",
            "mid": "#2a7a8a",
            "accent": "#9ad6d0",
            "alt": "#9ad6d0",
            "lum": 0.9
          }
        }
      ]
    },
    "collection:22": {
      "id": "collection:22",
      "name": "继续观看",
      "subtitle": "从上次停下的地方接着看",
      "type": "list",
      "source": "rule",
      "layout": "continue",
      "section": "section:10",
      "items": [
        {
          "id": "anime:31",
          "title": "攻壳机动队 STAND ALONE COMPLEX",
          "original": "Ghost in the Shell: SAC",
          "year": 2002,
          "kind": "anime",
          "rating": 9,
          "runtime": 24,
          "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
          "tagline": "网络无限宽广",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1080,
            "dur": 1440
          },
          "quality": "1080p",
          "palette": {
            "base": "#080c10",
            "mid": "#3a6a8a",
            "accent": "#9ac9e0",
            "alt": "#9ac9e0",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:23": {
      "id": "collection:23",
      "name": "高分动漫",
      "subtitle": "评分 8.8 以上",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:11",
      "items": [
        {
          "id": "anime:30",
          "title": "新世纪福音战士",
          "original": "Neon Genesis Evangelion",
          "year": 1995,
          "kind": "anime",
          "rating": 9.3,
          "runtime": 24,
          "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
          "tagline": "不能逃避",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "anime:31",
          "title": "攻壳机动队 STAND ALONE COMPLEX",
          "original": "Ghost in the Shell: SAC",
          "year": 2002,
          "kind": "anime",
          "rating": 9,
          "runtime": 24,
          "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
          "tagline": "网络无限宽广",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1080,
            "dur": 1440
          },
          "quality": "1080p",
          "palette": {
            "base": "#080c10",
            "mid": "#3a6a8a",
            "accent": "#9ac9e0",
            "alt": "#9ac9e0",
            "lum": 0.5
          }
        },
        {
          "id": "anime:32",
          "title": "千年女优",
          "original": "Millennium Actress",
          "year": 2001,
          "kind": "anime",
          "rating": 8.8,
          "runtime": 87,
          "overview": "一位隐居的女演员在接受纪录片采访时，现实与回忆逐渐交织。",
          "tagline": "我一直在追着他",
          "genres": [
            "剧情",
            "动画"
          ],
          "favorite": false,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#140c0c",
            "mid": "#b83a3a",
            "accent": "#d8b06a",
            "alt": "#d8b06a",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:24": {
      "id": "collection:24",
      "name": "科幻动漫",
      "subtitle": "机械、意识与未来",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:11",
      "items": [
        {
          "id": "anime:30",
          "title": "新世纪福音战士",
          "original": "Neon Genesis Evangelion",
          "year": 1995,
          "kind": "anime",
          "rating": 9.3,
          "runtime": 24,
          "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
          "tagline": "不能逃避",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        },
        {
          "id": "anime:31",
          "title": "攻壳机动队 STAND ALONE COMPLEX",
          "original": "Ghost in the Shell: SAC",
          "year": 2002,
          "kind": "anime",
          "rating": 9,
          "runtime": 24,
          "overview": "在全身义体化的近未来，公安九课追踪一名被称为“笑脸男”的黑客。",
          "tagline": "网络无限宽广",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": false,
          "progress": {
            "pos": 1080,
            "dur": 1440
          },
          "quality": "1080p",
          "palette": {
            "base": "#080c10",
            "mid": "#3a6a8a",
            "accent": "#9ac9e0",
            "alt": "#9ac9e0",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:25": {
      "id": "collection:25",
      "name": "我的收藏",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:12",
      "items": [
        {
          "id": "anime:30",
          "title": "新世纪福音战士",
          "original": "Neon Genesis Evangelion",
          "year": 1995,
          "kind": "anime",
          "rating": 9.3,
          "runtime": 24,
          "overview": "少年们驾驶巨型机甲，迎战被称为“使徒”的未知生命。",
          "tagline": "不能逃避",
          "genres": [
            "动画",
            "科幻"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0a0e14",
            "mid": "#5a7a9a",
            "accent": "#c9d6ea",
            "alt": "#c9d6ea",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:20": {
      "id": "collection:20",
      "name": "热门综艺",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:13",
      "items": [
        {
          "id": "variety:28",
          "title": "十三邀",
          "original": "Thirteen Invitations",
          "year": 2016,
          "kind": "variety",
          "rating": 9.1,
          "runtime": 60,
          "overview": "带着偏见出发，等待被某个受访者击碎。",
          "tagline": "许知远式的不合时宜",
          "genres": [
            "访谈"
          ],
          "favorite": false,
          "progress": {
            "pos": 2100,
            "dur": 3600
          },
          "quality": "1080p",
          "palette": {
            "base": "#100c10",
            "mid": "#7a5a8a",
            "accent": "#d8c2b8",
            "alt": "#d8c2b8",
            "lum": 0.9
          }
        },
        {
          "id": "variety:29",
          "title": "圆桌派",
          "original": "Round Table",
          "year": 2016,
          "kind": "variety",
          "rating": 9,
          "runtime": 70,
          "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
          "tagline": "四个人，一张桌",
          "genres": [
            "访谈"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0e0c08",
            "mid": "#8a6a4a",
            "accent": "#d8c9a8",
            "alt": "#d8c9a8",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:21": {
      "id": "collection:21",
      "name": "我的收藏",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:13",
      "items": [
        {
          "id": "variety:29",
          "title": "圆桌派",
          "original": "Round Table",
          "year": 2016,
          "kind": "variety",
          "rating": 9,
          "runtime": 70,
          "overview": "窦文涛与三位嘉宾围坐聊天，话题从江湖到生死。",
          "tagline": "四个人，一张桌",
          "genres": [
            "访谈"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#0e0c08",
            "mid": "#8a6a4a",
            "accent": "#d8c9a8",
            "alt": "#d8c9a8",
            "lum": 0.5
          }
        }
      ]
    },
    "collection:26": {
      "id": "collection:26",
      "name": "最近添加",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:14",
      "items": [
        {
          "id": "other:33",
          "title": "冰岛环岛 · 2024",
          "original": "Iceland Roadtrip",
          "year": 2024,
          "kind": "other",
          "rating": null,
          "runtime": 42,
          "overview": "自驾环岛时拍下的素材，剪成了一部没有剧本的公路片。",
          "tagline": "十天，两千公里",
          "genres": [
            "个人影像"
          ],
          "favorite": false,
          "progress": {
            "pos": 480,
            "dur": 2520
          },
          "quality": "4K",
          "palette": {
            "base": "#0c1014",
            "mid": "#5a7a8a",
            "accent": "#c9d6d8",
            "alt": "#c9d6d8",
            "lum": 0.5
          }
        },
        {
          "id": "other:34",
          "title": "家庭录像 2024",
          "original": "Home Videos 2024",
          "year": 2024,
          "kind": "other",
          "rating": null,
          "runtime": 96,
          "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
          "tagline": "一年的碎片",
          "genres": [
            "家庭"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#12100c",
            "mid": "#8a6a5a",
            "accent": "#d8c9b8",
            "alt": "#d8c9b8",
            "lum": 0.1
          }
        }
      ]
    },
    "collection:27": {
      "id": "collection:27",
      "name": "我的收藏",
      "subtitle": "",
      "type": "list",
      "source": "rule",
      "layout": "rail",
      "section": "section:14",
      "items": [
        {
          "id": "other:34",
          "title": "家庭录像 2024",
          "original": "Home Videos 2024",
          "year": 2024,
          "kind": "other",
          "rating": null,
          "runtime": 96,
          "overview": "手机随手拍的片段，年底拼成的一卷家庭年记。",
          "tagline": "一年的碎片",
          "genres": [
            "家庭"
          ],
          "favorite": true,
          "progress": null,
          "quality": "1080p",
          "palette": {
            "base": "#12100c",
            "mid": "#8a6a5a",
            "accent": "#d8c9b8",
            "alt": "#d8c9b8",
            "lum": 0.1
          }
        }
      ]
    }
  },
  "mediaInfoById": {
    "movie:1": {
      "resolution": "4k",
      "hdr": "hdr10",
      "audio": "6ch",
      "size": 8000000000,
      "file": "w01.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:2": {
      "resolution": "4k",
      "hdr": "hdr10",
      "audio": "6ch",
      "size": 8137000000,
      "file": "w02.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:3": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 8274000000,
      "file": "w03.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:4": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 8411000000,
      "file": "w04.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:5": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 8548000000,
      "file": "w05.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:6": {
      "resolution": "4k",
      "hdr": null,
      "audio": "6ch",
      "size": 8685000000,
      "file": "w06.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:7": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 8822000000,
      "file": "w07.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:8": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 8959000000,
      "file": "w08.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:9": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 9096000000,
      "file": "w09.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:10": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 9233000000,
      "file": "w10.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:11": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 9370000000,
      "file": "w11.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:12": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 9507000000,
      "file": "w12.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:13": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 9644000000,
      "file": "w13.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:14": {
      "resolution": "4k",
      "hdr": null,
      "audio": "6ch",
      "size": 9781000000,
      "file": "w14.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:15": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 9918000000,
      "file": "w15.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:16": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 10055000000,
      "file": "w16.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:17": {
      "resolution": "4k",
      "hdr": "hdr10",
      "audio": "6ch",
      "size": 10192000000,
      "file": "w17.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:18": {
      "resolution": "4k",
      "hdr": "hdr10",
      "audio": "6ch",
      "size": 10329000000,
      "file": "w18.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "movie:19": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 10466000000,
      "file": "w19.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "series:20": {
      "resolution": "4k",
      "hdr": null,
      "audio": "6ch",
      "size": 10603000000,
      "file": "s01.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "series:21": {
      "resolution": "4k",
      "hdr": null,
      "audio": "6ch",
      "size": 10740000000,
      "file": "s02.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "series:22": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 10877000000,
      "file": "s03.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "series:23": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 11014000000,
      "file": "s04.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "series:24": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 11151000000,
      "file": "s05.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "documentary:25": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 11288000000,
      "file": "d01.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "documentary:26": {
      "resolution": "4k",
      "hdr": null,
      "audio": "6ch",
      "size": 11425000000,
      "file": "d02.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "documentary:27": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 11562000000,
      "file": "d03.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "variety:28": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 11699000000,
      "file": "v01.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "variety:29": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 11836000000,
      "file": "v02.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "anime:30": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 11973000000,
      "file": "a01.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "anime:31": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 12110000000,
      "file": "a02.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "anime:32": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 12247000000,
      "file": "a03.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "other:33": {
      "resolution": "4k",
      "hdr": null,
      "audio": "6ch",
      "size": 12384000000,
      "file": "o01.mkv",
      "videoCodec": null,
      "subtitles": null
    },
    "other:34": {
      "resolution": "1080p",
      "hdr": null,
      "audio": "6ch",
      "size": 12521000000,
      "file": "o02.mkv",
      "videoCodec": null,
      "subtitles": null
    }
  }
};
