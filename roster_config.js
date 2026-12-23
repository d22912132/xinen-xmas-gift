'use strict';

// 昕恩科技 115年度 聖誕交換禮物派對 — 名單與神秘盲盒情報設定檔
// 如需調整駐點／外點名單，直接修改下方 DEFAULT_OFFSITE_ROSTER 即可，所有新開房間與模擬局會自動同步。

const GIFT_WEIGHT_OPTIONS = [
  { id: 'light', label: '🪶 輕巧隨身', desc: '手掌／口袋大小' },
  { id: 'medium', label: '📦 中等紮實', desc: '書本／禮盒手感' },
  { id: 'heavy', label: '🏋️ 沉甸甸有份量', desc: '拿起來很有感' },
  { id: 'soft', label: '🧸 軟綿綿好捏', desc: '織品／療癒觸感' },
  { id: 'tall', label: '📏 細長造型', desc: '杯瓶／條狀包裝' }
];

const GIFT_SCENE_OPTIONS = [
  { id: 'office', label: '💻 上班救星', desc: '辦公桌／電腦旁' },
  { id: 'home', label: '🏠 居家耍廢', desc: '下班放鬆／睡前' },
  { id: 'foodie', label: '☕ 吃貨享受', desc: '飲品／零食／美食' },
  { id: 'travel', label: '✈️ 外出通勤', desc: '隨身／車上／旅行' },
  { id: 'warm', label: '❄️ 冬季保暖', desc: '寒流／冷氣房必備' },
  { id: 'vibe', label: '✨ 儀式感生活', desc: '香氛／擺設／質感' }
];

const GIFT_CLUE_PRESETS = [
  '每天起床都會用到',
  '寒流來你會感謝我',
  '放辦公桌被隔壁羨慕',
  '加班到九點最需要它',
  '實用派絕不積灰塵',
  '下班耍廢必備神隊友',
  '男女抽到都不踩雷',
  '打開直接幸福感爆棚',
  '出門旅遊帶著超方便',
  '讓生活質感瞬間升級'
];

const GIFT_HINT_PRESETS = GIFT_CLUE_PRESETS;

const DEFAULT_OFFSITE_ROSTER = [
  { name: '智傑(傑哥)', weight: '🏋️ 沉甸甸有份量', scene: '💻 上班救星', hint: '實用派天花板，放桌上超有存在感' },
  { name: '憶珍', weight: '🪶 輕巧隨身', scene: '✨ 儀式感生活', hint: '打開直接幸福感爆棚，男女都不踩雷' },
  { name: 'TOM哥', weight: '📦 中等紮實', scene: '🏠 居家耍廢', hint: '下班回家放鬆最需要這一位神隊友' },
  { name: '二姊', weight: '🧸 軟綿綿好捏', scene: '❄️ 冬季保暖', hint: '今年冬天寒流來襲你一定會感謝我' }
];

const DEMO_ONSITE_NAMES = [
  '阿明',
  '小美',
  '凱文',
  '琪琪',
  '大雄',
  '佩佩',
  '阿豪',
  '安安',
  '志明',
  '雅婷',
  '冠宇',
  '欣怡',
  '家豪',
  '怡君'
];

const DEMO_BOT_DOSSIERS = [
  { weight: '📦 中等紮實', scene: '💻 上班救星', hint: '放辦公桌被隔壁羨慕' },
  { weight: '🪶 輕巧隨身', scene: '✨ 儀式感生活', hint: '讓生活質感瞬間升級' },
  { weight: '🏋️ 沉甸甸有份量', scene: '☕ 吃貨享受', hint: '打開直接幸福感爆棚' },
  { weight: '🧸 軟綿綿好捏', scene: '❄️ 冬季保暖', hint: '寒流來你會感謝我' },
  { weight: '📏 細長造型', scene: '✈️ 外出通勤', hint: '出門旅遊帶著超方便' },
  { weight: '📦 中等紮實', scene: '🏠 居家耍廢', hint: '下班耍廢必備神隊友' },
  { weight: '🪶 輕巧隨身', scene: '💻 上班救星', hint: '加班到九點最需要它' },
  { weight: '🏋️ 沉甸甸有份量', scene: '🏠 居家耍廢', hint: '實用派絕不積灰塵' },
  { weight: '📏 細長造型', scene: '☕ 吃貨享受', hint: '每天起床都會用到' },
  { weight: '🧸 軟綿綿好捏', scene: '✨ 儀式感生活', hint: '男女抽到都不踩雷' },
  { weight: '📦 中等紮實', scene: '✈️ 外出通勤', hint: '出門旅遊帶著超方便' },
  { weight: '🪶 輕巧隨身', scene: '❄️ 冬季保暖', hint: '寒流來你會感謝我' },
  { weight: '🏋️ 沉甸甸有份量', scene: '💻 上班救星', hint: '實用派絕不積灰塵' },
  { weight: '📏 細長造型', scene: '✨ 儀式感生活', hint: '讓生活質感瞬間升級' }
];

module.exports = {
  DEFAULT_OFFSITE_ROSTER,
  DEMO_ONSITE_NAMES,
  DEMO_BOT_DOSSIERS,
  GIFT_WEIGHT_OPTIONS,
  GIFT_SCENE_OPTIONS,
  GIFT_CLUE_PRESETS,
  GIFT_HINT_PRESETS
};
