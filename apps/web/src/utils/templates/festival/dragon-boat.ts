import type { BuiltinTemplate } from '../types'

export const dragonBoat: BuiltinTemplate = {
  id: `festival-dragon-boat`,
  name: `端午`,
  group: `festival`,
  tags: [`端午`, `粽子`, `放假通知`, `节日祝福`],
  themeId: `porcelain`,
  summary: `端午问候、放假与营业安排、应季活动或产品、结尾祝福`,
  parts: [
    `# 【品牌/单位】祝您端午安康`,
    `> 端午将至，粽香渐浓。【一句端午祝福】`,
    { block: `heading-ink-underline`, state: { title: `节日问候`, subtitle: `【落款】` } },
    `【称呼】：\n\n端午是中国的传统节日，吃粽子是许多家庭的习惯。\n\n节日里，【品牌/单位】想对一直陪伴我们的您，说声谢谢。【用一两句话说说过去这段时间，只写真实的事】。`,
    { block: `heading-ink-underline`, state: { title: `放假安排`, subtitle: `请提前安排` } },
    { block: `card-event-calendar`, state: { title: `端午放假与营业`, label: `节日安排`, meta: `【放假起止日期】 · 【恢复营业日期】`, body: `调休上班：【调休日期】\n线上服务：【节日期间的服务安排】\n线下门店：【节日期间的营业情况】\n紧急联系：【联系方式】` } },
    `放假与调休以【政府部门公布的通知】为准。`,
    { block: `heading-ink-underline`, state: { title: `应季活动与好物`, subtitle: `【活动起止日期】` } },
    `**【产品或活动一】**：【亮点、规格、价格与活动规则】。\n\n**【产品或活动二】**：【亮点、规格、价格与活动规则】。\n\n**【产品或活动三】**：【亮点、规格、价格与活动规则】。`,
    { block: `card-folded-note`, state: { title: `下单与发货小贴士`, label: `温馨提示`, body: `【提示内容，如：下单截止时间、发货安排、食品类商品的保存方式以包装标注为准】`, meta: `【补充信息，如：客服时间】` } },
    `【结尾祝福：一两句话】\n\n【落款】`,
    { block: `interactive-signal-follow`, state: { accountName: `【品牌/单位】`, subtitle: `祝您端午安康，平安顺遂` } },
  ],
}
