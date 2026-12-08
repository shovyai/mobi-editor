import type { BuiltinTemplate } from '../types'

export const laborDay: BuiltinTemplate = {
  id: `festival-labor-day`,
  name: `五一`,
  group: `festival`,
  tags: [`五一`, `劳动节`, `放假安排`, `出行`],
  themeId: `sequence`,
  summary: `五一假期指南：放假与营业安排、出行或活动建议、节日优惠、安全提示`,
  parts: [
    `# 【品牌/单位】五一假期指南`,
    `> 【一句话钩子：五一怎么过，这篇一次说清】`,
    { block: `heading-swiss-index`, state: { title: `放假安排`, subtitle: `请提前安排好行程`, number: `01` } },
    { block: `card-event-calendar`, state: { title: `五一放假与营业`, label: `假期安排`, meta: `【放假起止日期】 · 【恢复上班或营业日期】`, body: `调休上班：【调休日期】\n线上服务：【假期期间的服务安排】\n线下门店：【假期期间的营业情况】\n紧急联系：【联系方式】` } },
    `放假与调休以【政府部门公布的通知】为准，安排行程前请再核对一次。`,
    { block: `heading-swiss-index`, state: { title: `出行与活动建议`, subtitle: `按人群挑一种过法`, number: `02` } },
    `**一家人**：【建议的去处或活动，以及选它的理由】。\n\n**和朋友**：【建议的去处或活动，以及选它的理由】。\n\n**一个人**：【建议的去处或活动，以及选它的理由】。`,
    { block: `list-flow-stations`, state: { item1: `【第一站或第一天】`, item1Desc: `【地点、交通、预计花费】`, item2: `【第二站或第二天】`, item2Desc: `【地点、交通、预计花费】`, item3: `【第三站或第三天】`, item3Desc: `【地点、交通、预计花费】`, item4: `【返程或收尾】`, item4Desc: `【时间与注意事项】`, item5: ``, item5Desc: ``, item6: ``, item6Desc: `` } },
    { block: `heading-swiss-index`, state: { title: `节日优惠`, subtitle: `【活动起止日期】`, number: `03` } },
    `**优惠一：【名称】**\n【规则与权益，写清适用范围】\n\n**优惠二：【名称】**\n【规则与权益，写清适用范围】\n\n活动的最终解释以【活动页面或门店公示】为准。`,
    { block: `heading-swiss-index`, state: { title: `安全提示`, subtitle: `玩得开心，更要平安到家`, number: `04` } },
    `- 出发前：【检查事项，如天气、路况、证件、预约】\n- 途中：【注意事项，如行李、饮食、行程分享】\n- 返程前：【提醒事项，如错峰、预留时间】`,
    { block: `interactive-signal-follow`, state: { accountName: `【品牌/单位】`, subtitle: `祝您假期愉快，平安出行` } },
  ],
}
