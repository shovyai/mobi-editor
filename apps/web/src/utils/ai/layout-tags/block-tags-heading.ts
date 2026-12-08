import type { BlockTags } from './vocabulary'

/**
 * 21 个标题板块的标签（v2，7 个维度，每个不少于 10 个手写标签）。
 * 视觉特征按渲染代码标：通栏色块、描边加硬投影、圆角胶囊、竖线与细线、大号数字、手绘下划线都以真实样式为准；
 * 标题板块没有任何衬线字体设置，所以不标衬线，无衬线只给以字形为主角的板块（大数字、大标题、素字）。
 * 气质：描边、撞色、大字偏先锋锐利，竖线、索引偏克制专业，手写、括注偏文艺温暖，印章、纵向题签偏东方国潮。
 * 话题只在板块真正偏向某类内容时才写，文章类型宁少勿滥。
 */
export const HEADING_BLOCK_TAGS: Record<string, BlockTags> = {
  'heading-signal-banner': { genre: [`产品发布`, `活动营销`, `新闻资讯`], topic: [`电商零售`, `体育赛事`], tone: [`锐利`, `热烈`, `力量`], mood: [`激昂`, `紧迫`], density: `适中`, looks: [`色块`, `阴影`, `直角`], roles: [`开篇`, `要点强调`] },
  'heading-editorial-rail': { genre: [`行业研究`, `职场商业`, `新闻资讯`], topic: [`金融财经`, `科技互联网`], tone: [`克制`, `专业`, `理性`], mood: [`平静`], density: `紧凑`, looks: [`装饰线`, `直角`], roles: [`章节分隔`] },
  'heading-ceremony-rules': { genre: [`文化人文`, `品牌故事`], topic: [`艺术设计`, `人文历史`], tone: [`庄重`, `克制`, `精致`], mood: [`庄严`], density: `疏朗`, looks: [`装饰线`, `大留白`], roles: [`开篇`, `小结收束`] },
  'heading-center-horizon': { genre: [`情感散文`, `生活方式`], topic: [`旅行`, `家居生活`], tone: [`沉静`, `柔美`, `清新`], mood: [`平静`], density: `疏朗`, looks: [`装饰线`, `大留白`], roles: [`章节分隔`, `过渡转折`] },
  'heading-number-seal': { genre: [`教程指南`, `教育成长`], topic: [`教育培训`, `职场成长`], tone: [`温暖`, `专业`, `复古`], mood: [`好奇`, `温馨`], density: `适中`, looks: [`圆角`, `色块`], roles: [`步骤流程`, `章节分隔`] },
  'heading-swiss-index': { genre: [`技术方案`, `复盘总结`, `行业研究`], topic: [`科技互联网`, `艺术设计`], tone: [`克制`, `锐利`, `理性`], mood: [`紧迫`], density: `紧凑`, looks: [`大字号`, `无衬线`, `装饰线`], roles: [`步骤流程`, `章节分隔`] },
  'heading-magazine-kicker': { genre: [`人物访谈`, `品牌故事`, `生活方式`], topic: [`时尚美妆`, `艺术设计`, `影视娱乐`], tone: [`精致`, `文艺`, `庄重`], mood: [`好奇`, `平静`], density: `适中`, looks: [`无衬线`, `大留白`], roles: [`开篇`, `人物署名`] },
  'heading-literary-bracket': { genre: [`读书影评`, `文化人文`], topic: [`人文历史`, `艺术设计`], tone: [`东方`, `文艺`, `沉静`, `怀旧`], mood: [`平静`, `感伤`], density: `疏朗`, looks: [`大留白`, `大字号`], roles: [`过渡转折`] },
  'heading-cut-corner': { genre: [`活动营销`, `观点评论`], topic: [`游戏电竞`, `体育赛事`, `科技互联网`], tone: [`先锋`, `锐利`, `力量`], mood: [`激昂`, `紧迫`], density: `适中`, looks: [`描边`, `阴影`, `直角`], roles: [`要点强调`, `过渡转折`] },
  'heading-soft-capsule': { genre: [`生活方式`, `教育成长`], topic: [`母婴亲子`, `美食探店`, `时尚美妆`], tone: [`活泼`, `可爱`, `温暖`, `清新`], mood: [`欢快`, `温馨`], density: `疏朗`, looks: [`圆角`, `色块`], roles: [`章节分隔`, `过渡转折`] },
  'heading-ink-underline': { genre: [`情感散文`, `读书影评`, `生活方式`], topic: [`旅行`, `人文历史`], tone: [`温暖`, `文艺`, `怀旧`], mood: [`温馨`, `感伤`], density: `疏朗`, looks: [`手绘`, `装饰线`], roles: [`开篇`] },
  'heading-marker-stroke': { genre: [`教程指南`, `复盘总结`, `教育成长`], topic: [`教育培训`, `职场成长`, `科技互联网`], tone: [`活泼`, `专业`, `清新`], mood: [`好奇`, `欢快`], density: `紧凑`, looks: [`色块`, `手绘`], roles: [`要点强调`, `注释补充`] },
  'heading-quoted-statement': { genre: [`观点评论`, `人物访谈`], topic: [`影视娱乐`, `艺术设计`, `公益社会`], tone: [`文艺`, `锐利`, `精致`], mood: [`激昂`, `好奇`], density: `疏朗`, looks: [`大字号`, `大留白`], roles: [`金句`, `开篇`] },
  'heading-geometry-dots': { genre: [`技术方案`, `行业研究`], topic: [`人工智能`, `金融财经`, `地产建筑`], tone: [`科技感`, `专业`, `理性`], mood: [`好奇`, `平静`], density: `紧凑`, looks: [`图标化`, `色块`], roles: [`要点强调`] },
  'heading-dawn-gradient': { genre: [`产品发布`, `品牌故事`], topic: [`时尚美妆`, `电商零售`], tone: [`柔美`, `精致`, `浪漫`], mood: [`欢快`, `温馨`], density: `适中`, looks: [`圆角`, `色块`, `阴影`], roles: [`开篇`, `要点强调`] },
  'heading-hollow-frame': { genre: [`新闻资讯`, `文化人文`], topic: [`影视娱乐`, `人文历史`], tone: [`复古`, `先锋`, `怀旧`], mood: [`激昂`, `庄严`], density: `适中`, looks: [`描边`, `阴影`, `直角`], roles: [`小结收束`, `要点强调`] },
  'heading-duotone-split': { genre: [`榜单清单`, `活动营销`], topic: [`电商零售`, `美食探店`], tone: [`活泼`, `先锋`, `热烈`], mood: [`欢快`, `紧迫`], density: `紧凑`, looks: [`色块`, `直角`], roles: [`章节分隔`, `步骤流程`] },
  'heading-vertical-mark': { genre: [`文化人文`, `节日节令`], topic: [`人文历史`, `艺术设计`], tone: [`东方`, `国潮`, `庄重`, `复古`], mood: [`庄严`], density: `适中`, looks: [`色块`, `直角`], roles: [`章节分隔`, `人物署名`] },
  'heading-pure-type': { genre: [`情感散文`, `观点评论`, `品牌故事`], topic: [`家居生活`, `艺术设计`], tone: [`克制`, `沉静`, `简约`, `治愈`], mood: [`平静`], density: `疏朗`, looks: [`大留白`, `无衬线`], roles: [`小结收束`] },
  'heading-product-hero': { genre: [`产品发布`, `新闻资讯`], topic: [`科技互联网`, `汽车`, `人工智能`], tone: [`简约`, `科技感`, `锐利`], mood: [`激昂`, `好奇`], density: `疏朗`, looks: [`大字号`, `无衬线`, `大留白`], roles: [`开篇`, `金句`] },
  'heading-compass-prefix': { genre: [`教程指南`, `生活方式`], topic: [`旅行`, `医疗健康`], tone: [`沉静`, `专业`, `清新`], mood: [`好奇`, `平静`], density: `适中`, looks: [`图标化`, `装饰线`, `圆角`], roles: [`章节分隔`, `注释补充`] },
}
