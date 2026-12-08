// 标签词表：各维度封闭，模型输出和标签数据都只能用这里的词。
// 改词表要同步改标签数据，数据测试会拦住词表外的词。

// 文体：这篇文章是什么类型的稿子
export const GENRES = [
  `观点评论`,
  `人物访谈`,
  `产品发布`,
  `行业研究`,
  `教程指南`,
  `技术方案`,
  `情感散文`,
  `文化人文`,
  `读书影评`,
  `生活方式`,
  `节日节令`,
  `活动营销`,
  `品牌故事`,
  `新闻资讯`,
  `榜单清单`,
  `复盘总结`,
  `教育成长`,
  `职场商业`,
] as const

// 话题：讲的是哪个行业或题材（文体相同、话题不同，排版调性也不同）
export const TOPICS = [
  `科技互联网`,
  `人工智能`,
  `金融财经`,
  `教育培训`,
  `医疗健康`,
  `美食探店`,
  `旅行`,
  `母婴亲子`,
  `汽车`,
  `时尚美妆`,
  `体育赛事`,
  `游戏电竞`,
  `家居生活`,
  `艺术设计`,
  `影视娱乐`,
  `公益社会`,
  `人文历史`,
  `职场成长`,
  `电商零售`,
  `地产建筑`,
] as const

export const TONES = [
  `克制`,
  `庄重`,
  `温暖`,
  `活泼`,
  `锐利`,
  `文艺`,
  `专业`,
  `先锋`,
  `复古`,
  `东方`,
  `科技感`,
  `柔美`,
  `沉静`,
  `热烈`,
  `简约`,
  `精致`,
  `可爱`,
  `浪漫`,
  `清新`,
  `怀旧`,
  `国潮`,
  `治愈`,
  `理性`,
  `力量`,
] as const

// 情绪：读完文章想让读者处于什么状态
export const MOODS = [
  `平静`,
  `激昂`,
  `温馨`,
  `紧迫`,
  `欢快`,
  `庄严`,
  `感伤`,
  `好奇`,
] as const

export const DENSITIES = [`疏朗`, `适中`, `紧凑`] as const

// 视觉特征：主题和板块的外观特点，用来判断板块与主题是否同一路数
export const LOOKS = [
  `衬线`,
  `无衬线`,
  `圆角`,
  `直角`,
  `描边`,
  `色块`,
  `渐变`,
  `阴影`,
  `大留白`,
  `装饰线`,
  `网格`,
  `纸感`,
  `手绘`,
  `终端`,
  `大字号`,
  `图标化`,
] as const

// 版面作用只用于板块
export const ROLES = [
  `开篇`,
  `章节分隔`,
  `要点强调`,
  `金句`,
  `引用佐证`,
  `清单罗列`,
  `步骤流程`,
  `对比观点`,
  `小结收束`,
  `过渡转折`,
  `注释补充`,
  `人物署名`,
] as const

// 颜色标签由代码从色值推出，不手写；这里只放词表，推导在 color.ts
export const WARMTHS = [`暖`, `冷`, `中性色`] as const
export const LIGHTNESSES = [`浅色`, `深色`, `中间调`] as const
export const VIVIDNESSES = [`鲜明`, `柔和`, `灰调`] as const
export const SCHEMES = [`浅色`, `深色`] as const

export type Genre = typeof GENRES[number]
export type Topic = typeof TOPICS[number]
export type Tone = typeof TONES[number]
export type Mood = typeof MOODS[number]
export type Density = typeof DENSITIES[number]
export type Look = typeof LOOKS[number]
export type Role = typeof ROLES[number]
export type Warmth = typeof WARMTHS[number]
export type Lightness = typeof LIGHTNESSES[number]
export type Vividness = typeof VIVIDNESSES[number]
export type Scheme = typeof SCHEMES[number]
export type LayoutTag = Genre | Topic | Tone | Mood | Density | Look | Role

// 文章画像：第一次请求的产物。冷暖、鲜明度、明暗偏好缺省表示文章没有明确倾向
export interface LayoutProfile {
  genre: Genre[]
  topic: Topic[]
  tone: Tone[]
  mood: Mood[]
  density: Density
  warmth?: Warmth
  vividness?: Vividness
  scheme?: Scheme
}

// 主题与板块共用的手写标签数据形状；topic、mood 可以为空数组（通用板块不绑定话题）
export interface ItemTags {
  genre: Genre[]
  topic: Topic[]
  tone: Tone[]
  mood: Mood[]
  density: Density
  looks: Look[]
  roles?: Role[]
}

// 深色底主题要显式标记，不靠颜色推断
export interface ThemeTags extends ItemTags {
  dark?: boolean
}

export type BlockTags = ItemTags & { roles: Role[] }

// 把手写的各维度拍平，方便统计出现次数和做集合比较
export function allTags(tags: ItemTags): LayoutTag[] {
  return [...tags.genre, ...tags.topic, ...tags.tone, ...tags.mood, tags.density, ...tags.looks, ...(tags.roles ?? [])]
}

export function isGenre(value: unknown): value is Genre {
  return (GENRES as readonly unknown[]).includes(value)
}

export function isTopic(value: unknown): value is Topic {
  return (TOPICS as readonly unknown[]).includes(value)
}

export function isTone(value: unknown): value is Tone {
  return (TONES as readonly unknown[]).includes(value)
}

export function isMood(value: unknown): value is Mood {
  return (MOODS as readonly unknown[]).includes(value)
}

export function isDensity(value: unknown): value is Density {
  return (DENSITIES as readonly unknown[]).includes(value)
}

export function isWarmth(value: unknown): value is Warmth {
  return (WARMTHS as readonly unknown[]).includes(value)
}

export function isVividness(value: unknown): value is Vividness {
  return (VIVIDNESSES as readonly unknown[]).includes(value)
}

export function isScheme(value: unknown): value is Scheme {
  return (SCHEMES as readonly unknown[]).includes(value)
}
