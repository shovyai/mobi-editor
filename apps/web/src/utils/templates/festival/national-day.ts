import type { BuiltinTemplate } from '../types'

export const nationalDay: BuiltinTemplate = {
  id: `festival-national-day`,
  name: `国庆`,
  group: `festival`,
  tags: [`国庆`, `放假安排`, `营业通知`, `出行`],
  themeId: `pop`,
  summary: `国庆致敬语、放假与营业安排、国庆活动、出行提示`,
  parts: [
    `# 【品牌/单位】国庆节快乐`,
    `> 【一句国庆祝福】`,
    { block: `heading-signal-banner`, state: { title: `致敬语`, subtitle: `【品牌/单位】敬上` } },
    `【称呼】：\n\n国庆佳节，【品牌/单位】向祖国致以节日的祝福，也向每一位在各自岗位上认真生活的人致意。\n\n【用一两句话说说品牌与这座城市、这个行业的关系，只写真实的事，不编造数据和成就】。`,
    { block: `heading-signal-banner`, state: { title: `放假与营业安排`, subtitle: `请提前安排` } },
    { block: `card-event-calendar`, state: { title: `国庆放假与营业`, label: `假期安排`, meta: `【放假起止日期】 · 【恢复营业日期】`, body: `调休上班：【调休日期】\n线上服务：【假期期间的服务安排】\n线下门店：【假期期间的营业情况】\n紧急联系：【联系方式】` } },
    `放假与调休以【政府部门公布的通知】为准。`,
    { block: `heading-signal-banner`, state: { title: `国庆活动`, subtitle: `【活动起止日期】` } },
    `**活动一：【名称】**\n【规则与权益】\n\n**活动二：【名称】**\n【规则与权益】\n\n**活动三：【名称】**\n【规则与权益】\n\n活动的最终解释以【活动页面或门店公示】为准。`,
    { block: `heading-signal-banner`, state: { title: `出行提示`, subtitle: `先看这几条` } },
    { block: `list-priority-stars`, state: { item1: `【提示一】`, item1Desc: `【说明，如：热门目的地建议提前预约】`, item2: `【提示二】`, item2Desc: `【说明，如：错峰出行与返程时间】`, item3: `【提示三】`, item3Desc: `【说明，如：证件与随身物品】`, item4: ``, item4Desc: ``, item5: ``, item5Desc: ``, item6: ``, item6Desc: `` } },
    `【结尾祝福：一两句话】`,
    { block: `interactive-signal-follow`, state: { accountName: `【品牌/单位】`, subtitle: `祝您假期愉快，平安出行` } },
  ],
}
