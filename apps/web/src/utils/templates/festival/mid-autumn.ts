import type { BuiltinTemplate } from '../types'

export const midAutumn: BuiltinTemplate = {
  id: `festival-mid-autumn`,
  name: `中秋`,
  group: `festival`,
  tags: [`中秋`, `团圆`, `礼盒`, `家书`],
  themeId: `xuan`,
  summary: `家书式中秋问候、团圆活动或礼盒、放假安排与祝福`,
  parts: [
    `# 【品牌/单位】中秋家书`,
    `> 【一句话：月圆之夜，想对你说的话】`,
    { block: `heading-literary-bracket`, state: { title: `见字如晤`, subtitle: `写在中秋之前` } },
    `【称呼】：\n\n见字如晤。中秋将近，月亮又要圆了。\n\n【用一两句话回望过去一年，只写真实的事，不编造数据】。\n\n这封信不长，只想说：【一句心里话】。`,
    { block: `quote-vertical-punctuation`, state: { quote: `【一句关于团圆的话，或一位用户授权引用的真实留言】`, author: `【署名】`, source: `【出处，如：来自一位老顾客】` } },
    { block: `heading-literary-bracket`, state: { title: `团圆活动与礼盒`, subtitle: `【活动起止日期】` } },
    `**活动一：【名称】**\n【规则与权益】\n\n**礼盒一：【礼盒名称】**\n【内含什么、规格、价格，以及适合送给谁】\n\n**礼盒二：【礼盒名称】**\n【内含什么、规格、价格，以及适合送给谁】`,
    `下单截止与发货时间：【截止时间与发货安排】。商品信息以【购买页面】为准。`,
    { block: `heading-literary-bracket`, state: { title: `放假安排`, subtitle: `请提前安排` } },
    { block: `card-event-calendar`, state: { title: `中秋放假与营业`, label: `节日安排`, meta: `【放假起止日期】 · 【恢复营业日期】`, body: `调休上班：【调休日期】\n线上服务：【节日期间的服务安排】\n线下门店：【节日期间的营业情况】\n紧急联系：【联系方式】` } },
    `放假与调休以【政府部门公布的通知】为准。\n\n【结尾祝福：一两句话，愿读者团圆平安】`,
    { block: `interactive-signal-follow`, state: { accountName: `【品牌/单位】`, subtitle: `愿您月圆人团圆` } },
  ],
}
