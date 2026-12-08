import type { BlockTags } from './vocabulary'

/**
 * 分隔线类 20 个预设的标签（v2，七个维度）。依据真实样式标：细线、双线偏克制庄重；
 * 波浪、点点、针脚偏活泼温暖；卷叶、稿纸星号偏东方复古文艺；锯齿、偏置线偏锐利先锋；
 * 章节数字偏力量，罗盘、下箭头偏引导。分隔线基本不含文字，字体不写衬线、无衬线。
 * 「装饰线」只给有纹样或构图装饰的预设，纯直线用描边、直角、色块区分，避免人人都有同一个词。
 * 文章类型有取舍，不写「适合所有文章」。颜色标签由代码另算，这里不写。
 */
export const DIVIDER_BLOCK_TAGS: Record<string, BlockTags> = {
  'divider-retina-hairline': { genre: [`情感散文`, `文化人文`], topic: [], tone: [`克制`, `简约`, `沉静`], mood: [`平静`], density: `疏朗`, looks: [`大留白`, `描边`], roles: [`过渡转折`, `注释补充`] },
  'divider-editorial-bar': { genre: [`新闻资讯`, `观点评论`, `行业研究`], topic: [`金融财经`, `汽车`], tone: [`锐利`, `力量`, `专业`], mood: [`紧迫`], density: `适中`, looks: [`色块`, `直角`], roles: [`章节分隔`, `要点强调`] },
  'divider-field-notes': { genre: [`教程指南`, `生活方式`, `复盘总结`], topic: [`旅行`, `家居生活`], tone: [`温暖`, `清新`, `文艺`], mood: [`好奇`, `平静`], density: `适中`, looks: [`手绘`, `纸感`], roles: [`清单罗列`, `注释补充`] },
  'divider-rain-dots': { genre: [`生活方式`, `教育成长`, `情感散文`], topic: [`母婴亲子`], tone: [`活泼`, `清新`, `可爱`], mood: [`欢快`], density: `紧凑`, looks: [`圆角`, `图标化`], roles: [`过渡转折`] },
  'divider-ceremony-double': { genre: [`品牌故事`, `文化人文`, `职场商业`], topic: [`金融财经`, `地产建筑`], tone: [`庄重`, `克制`, `精致`], mood: [`庄严`], density: `适中`, looks: [`装饰线`, `描边`], roles: [`章节分隔`, `小结收束`] },
  'divider-fading-horizon': { genre: [`职场商业`, `行业研究`, `复盘总结`], topic: [`科技互联网`, `电商零售`], tone: [`理性`, `专业`, `简约`], mood: [`平静`], density: `紧凑`, looks: [`直角`, `描边`], roles: [`章节分隔`] },
  'divider-oriental-flourish': { genre: [`文化人文`, `品牌故事`, `读书影评`], topic: [`人文历史`, `艺术设计`], tone: [`东方`, `复古`, `文艺`, `国潮`], mood: [`感伤`], density: `疏朗`, looks: [`装饰线`, `图标化`, `描边`], roles: [`小结收束`, `过渡转折`] },
  'divider-three-breaths': { genre: [`情感散文`, `生活方式`], topic: [`医疗健康`], tone: [`沉静`, `治愈`, `柔美`], mood: [`平静`], density: `疏朗`, looks: [`圆角`, `大留白`, `图标化`], roles: [`过渡转折`, `小结收束`] },
  'divider-diamond-axis': { genre: [`技术方案`, `行业研究`], topic: [`人工智能`, `科技互联网`], tone: [`专业`, `科技感`, `理性`, `精致`], mood: [`好奇`], density: `适中`, looks: [`装饰线`, `描边`, `图标化`], roles: [`章节分隔`] },
  'divider-manuscript-stars': { genre: [`读书影评`, `情感散文`], topic: [`影视娱乐`], tone: [`文艺`, `怀旧`, `简约`], mood: [`感伤`], density: `疏朗`, looks: [`大留白`, `纸感`], roles: [`过渡转折`, `开篇`] },
  'divider-tidal-wave': { genre: [`生活方式`, `活动营销`, `节日节令`], topic: [`旅行`, `美食探店`], tone: [`清新`, `柔美`, `活泼`], mood: [`欢快`, `平静`], density: `适中`, looks: [`装饰线`, `手绘`], roles: [`过渡转折`, `开篇`] },
  'divider-cut-zigzag': { genre: [`活动营销`, `新闻资讯`, `榜单清单`], topic: [`体育赛事`, `游戏电竞`], tone: [`锐利`, `先锋`, `热烈`], mood: [`紧迫`, `激昂`], density: `紧凑`, looks: [`装饰线`, `直角`], roles: [`要点强调`, `章节分隔`] },
  'divider-chapter-index': { genre: [`教程指南`, `榜单清单`, `复盘总结`], topic: [`教育培训`, `职场成长`], tone: [`力量`, `专业`, `先锋`], mood: [`好奇`], density: `疏朗`, looks: [`大字号`, `装饰线`], roles: [`章节分隔`, `步骤流程`] },
  'divider-compass-mark': { genre: [`生活方式`, `教程指南`, `品牌故事`], topic: [`旅行`, `汽车`], tone: [`沉静`, `精致`, `理性`], mood: [`好奇`], density: `适中`, looks: [`图标化`, `描边`, `圆角`], roles: [`开篇`, `步骤流程`] },
  'divider-caption-bridge': { genre: [`新闻资讯`, `观点评论`, `品牌故事`], topic: [`影视娱乐`, `公益社会`], tone: [`克制`, `文艺`, `精致`], mood: [`平静`], density: `适中`, looks: [`圆角`, `描边`], roles: [`注释补充`, `过渡转折`] },
  'divider-spectrum-band': { genre: [`活动营销`, `产品发布`, `生活方式`], topic: [`时尚美妆`, `电商零售`], tone: [`活泼`, `热烈`, `柔美`], mood: [`欢快`, `激昂`], density: `疏朗`, looks: [`圆角`, `阴影`, `色块`], roles: [`开篇`, `要点强调`] },
  'divider-ornament-ribbon': { genre: [`品牌故事`, `节日节令`, `文化人文`], topic: [`时尚美妆`, `地产建筑`], tone: [`复古`, `庄重`, `精致`], mood: [`庄严`, `温馨`], density: `疏朗`, looks: [`装饰线`, `图标化`], roles: [`开篇`, `小结收束`] },
  'divider-downward-guide': { genre: [`教程指南`, `技术方案`, `产品发布`], topic: [`科技互联网`, `游戏电竞`], tone: [`科技感`, `先锋`, `理性`], mood: [`好奇`], density: `紧凑`, looks: [`图标化`, `大留白`], roles: [`步骤流程`, `过渡转折`] },
  'divider-offset-balance': { genre: [`品牌故事`, `职场商业`, `产品发布`], topic: [`艺术设计`, `电商零售`], tone: [`先锋`, `简约`, `力量`], mood: [`激昂`], density: `适中`, looks: [`色块`, `大留白`], roles: [`章节分隔`, `对比观点`] },
  'divider-tailor-stitch': { genre: [`生活方式`, `教育成长`, `情感散文`], topic: [`家居生活`, `母婴亲子`], tone: [`温暖`, `可爱`, `怀旧`], mood: [`温馨`], density: `紧凑`, looks: [`装饰线`, `手绘`, `纸感`], roles: [`小结收束`, `清单罗列`] },
}
