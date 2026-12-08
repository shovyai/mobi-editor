import type { BlockTags } from './vocabulary'

/**
 * 引用类 20 个预设的标签（v2，七个维度）。依据真实样式标：问答带人物访谈，书摘带读书影评，
 * 印章、竖排偏东方复古国潮，大字海报偏热烈锐利，雾色色块偏柔美治愈，细框、双线偏克制庄重。
 * 视觉特征只写样式里确实有的：描边、直角、圆角、色块、阴影、纸感、手绘、大字号、大留白、装饰线、图标化。
 * 引用块没有指定字体，字体随主题走，所以不写衬线、无衬线（只有斜体余韵例外，斜体按文学排印归为衬线气质）。
 * 话题只给真正偏向某类内容的预设，其余留空。颜色标签由代码另算，这里不写。
 */
export const QUOTE_BLOCK_TAGS: Record<string, BlockTags> = {
  'quote-opening-mark': { genre: [`观点评论`, `文化人文`], topic: [`人文历史`, `公益社会`], tone: [`庄重`, `力量`, `文艺`], mood: [`庄严`, `激昂`], density: `疏朗`, looks: [`大字号`, `装饰线`], roles: [`开篇`, `金句`] },
  'quote-editorial-rail': { genre: [`行业研究`, `新闻资讯`, `职场商业`], topic: [`金融财经`, `科技互联网`], tone: [`专业`, `克制`, `理性`], mood: [`平静`], density: `适中`, looks: [`直角`, `装饰线`], roles: [`引用佐证`, `注释补充`] },
  'quote-paper-card': { genre: [`情感散文`, `生活方式`], topic: [`家居生活`, `母婴亲子`], tone: [`温暖`, `柔美`, `怀旧`], mood: [`温馨`], density: `适中`, looks: [`纸感`, `圆角`, `阴影`, `描边`], roles: [`金句`] },
  'quote-center-statement': { genre: [`观点评论`, `品牌故事`], topic: [`艺术设计`], tone: [`沉静`, `简约`, `克制`], mood: [`平静`], density: `疏朗`, looks: [`大留白`, `大字号`], roles: [`金句`, `小结收束`] },
  'quote-dialogue-bubble': { genre: [`人物访谈`, `教育成长`, `生活方式`], topic: [`教育培训`, `母婴亲子`], tone: [`活泼`, `可爱`, `温暖`], mood: [`欢快`, `温馨`], density: `适中`, looks: [`圆角`, `色块`, `阴影`], roles: [`引用佐证`, `人物署名`] },
  'quote-interview-exchange': { genre: [`人物访谈`, `新闻资讯`, `职场商业`], topic: [`职场成长`, `科技互联网`], tone: [`专业`, `理性`, `沉静`], mood: [`好奇`], density: `紧凑`, looks: [`装饰线`, `图标化`, `描边`], roles: [`人物署名`, `引用佐证`] },
  'quote-margin-note': { genre: [`读书影评`, `教育成长`, `复盘总结`], topic: [`教育培训`, `职场成长`], tone: [`活泼`, `温暖`, `怀旧`], mood: [`欢快`, `好奇`], density: `紧凑`, looks: [`纸感`, `手绘`, `阴影`, `直角`], roles: [`注释补充`, `要点强调`] },
  'quote-book-excerpt': { genre: [`读书影评`, `文化人文`], topic: [`人文历史`], tone: [`文艺`, `沉静`, `怀旧`], mood: [`平静`, `感伤`], density: `紧凑`, looks: [`纸感`, `描边`, `直角`], roles: [`引用佐证`, `注释补充`] },
  'quote-type-poster': { genre: [`活动营销`, `产品发布`, `新闻资讯`], topic: [`体育赛事`, `游戏电竞`, `汽车`], tone: [`热烈`, `锐利`, `先锋`, `力量`], mood: [`激昂`, `紧迫`], density: `疏朗`, looks: [`色块`, `大字号`, `阴影`, `直角`], roles: [`金句`, `要点强调`] },
  'quote-double-embrace': { genre: [`观点评论`, `教育成长`, `情感散文`], topic: [], tone: [`庄重`, `精致`, `浪漫`], mood: [`庄严`], density: `疏朗`, looks: [`大字号`, `大留白`], roles: [`金句`, `开篇`] },
  'quote-literary-italic': { genre: [`情感散文`, `读书影评`, `文化人文`], topic: [`旅行`, `艺术设计`], tone: [`文艺`, `沉静`, `柔美`, `浪漫`], mood: [`感伤`, `平静`], density: `疏朗`, looks: [`大留白`, `衬线`], roles: [`过渡转折`, `小结收束`] },
  'quote-author-signature': { genre: [`人物访谈`, `品牌故事`, `职场商业`], topic: [`影视娱乐`, `汽车`], tone: [`沉静`, `庄重`, `精致`], mood: [`庄严`], density: `适中`, looks: [`圆角`, `色块`, `装饰线`], roles: [`人物署名`, `小结收束`] },
  'quote-source-ledger': { genre: [`行业研究`, `新闻资讯`, `技术方案`], topic: [`金融财经`, `人工智能`, `医疗健康`], tone: [`克制`, `专业`, `科技感`, `理性`], mood: [`平静`], density: `紧凑`, looks: [`描边`, `圆角`], roles: [`引用佐证`, `注释补充`] },
  'quote-hanging-glyph': { genre: [`观点评论`, `品牌故事`, `文化人文`], topic: [`时尚美妆`, `艺术设计`], tone: [`精致`, `锐利`, `文艺`], mood: [`好奇`], density: `适中`, looks: [`大字号`, `装饰线`], roles: [`金句`, `要点强调`] },
  'quote-color-wash': { genre: [`情感散文`, `生活方式`, `教育成长`], topic: [`医疗健康`, `旅行`], tone: [`柔美`, `治愈`, `清新`, `温暖`], mood: [`平静`, `温馨`], density: `适中`, looks: [`色块`, `圆角`], roles: [`要点强调`, `小结收束`] },
  'quote-hairline-frame': { genre: [`观点评论`, `行业研究`], topic: [`金融财经`, `地产建筑`], tone: [`克制`, `庄重`, `精致`, `理性`], mood: [`庄严`], density: `疏朗`, looks: [`描边`, `直角`, `装饰线`], roles: [`引用佐证`, `小结收束`] },
  'quote-ceremony-rules': { genre: [`文化人文`, `节日节令`, `品牌故事`], topic: [`公益社会`, `人文历史`], tone: [`庄重`, `复古`, `沉静`], mood: [`庄严`, `感伤`], density: `疏朗`, looks: [`装饰线`, `直角`], roles: [`开篇`, `小结收束`] },
  'quote-vertical-punctuation': { genre: [`文化人文`, `读书影评`], topic: [`人文历史`, `艺术设计`], tone: [`东方`, `复古`, `文艺`, `国潮`], mood: [`感伤`], density: `紧凑`, looks: [`描边`, `纸感`, `装饰线`], roles: [`金句`, `注释补充`] },
  'quote-seal-imprint': { genre: [`文化人文`, `节日节令`, `读书影评`], topic: [`人文历史`, `旅行`], tone: [`东方`, `国潮`, `庄重`, `怀旧`], mood: [`庄严`, `感伤`], density: `适中`, looks: [`描边`, `纸感`, `图标化`], roles: [`金句`, `人物署名`] },
  'quote-text-commentary': { genre: [`观点评论`, `行业研究`, `复盘总结`], topic: [`人工智能`, `科技互联网`], tone: [`专业`, `理性`, `锐利`], mood: [`好奇`], density: `紧凑`, looks: [`描边`, `色块`, `直角`], roles: [`对比观点`, `注释补充`] },
}
