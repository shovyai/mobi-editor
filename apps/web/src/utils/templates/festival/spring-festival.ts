import type { BuiltinTemplate } from '../types'

export const springFestival: BuiltinTemplate = {
  id: `festival-spring-festival`,
  name: `春节`,
  group: `festival`,
  tags: [`春节`, `新年`, `祝福`, `放假通知`],
  themeId: `vermilion`,
  summary: `新春致辞、放假与营业安排、新春活动、年度回顾`,
  parts: [
    `# 【品牌/单位】给您拜年`,
    `> 【一句新春祝福】`,
    { block: `heading-number-seal`, state: { title: `新春致辞`, subtitle: `【落款】`, number: `福` } },
    `【称呼】：\n\n辞旧迎新之际，【品牌/单位】向一直陪伴我们的您，道一声新春快乐。过去一年，【用一两句话回顾】；新的一年，我们会【承诺或期望】。`,
    { block: `divider-caption-bridge`, state: { title: `放假与营业安排`, subtitle: `请提前安排` } },
    { block: `card-event-calendar`, state: { title: `春节安排`, label: `节日安排`, meta: `【放假起止日期】 · 【恢复营业日期】`, body: `线上服务：【春节期间如何服务】\n线下门店：【春节期间营业情况】\n紧急联系：【联系方式】` } },
    { block: `heading-number-seal`, state: { title: `新春活动`, subtitle: `限时【活动周期】`, number: `礼` } },
    `**活动一：【名称】**\n【规则与权益】\n\n**活动二：【名称】**\n【规则与权益】\n\n**活动三：【名称】**\n【规则与权益】`,
    { block: `quote-paper-card`, state: { quote: `【一句年度回顾或新年寄语】`, author: `【署名】`, source: `新春寄语` } },
    { block: `interactive-signal-follow`, state: { accountName: `【品牌/单位】`, subtitle: `愿您新岁安康，万事胜意。【品牌/单位】敬上` } },
  ],
}
