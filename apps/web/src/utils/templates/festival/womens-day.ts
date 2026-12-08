import type { BuiltinTemplate } from '../types'

export const womensDay: BuiltinTemplate = {
  id: `festival-womens-day`,
  name: `三八妇女节`,
  group: `festival`,
  tags: [`三八`, `妇女节`, `女性关怀`, `专属福利`],
  themeId: `candy`,
  summary: `三八节致敬语、女性故事或员工关怀、专属福利与结尾寄语`,
  parts: [
    `# 【品牌/单位】致每一位她：三八妇女节快乐`,
    `> 【一句话致敬，如：她们在各自的领域里，一直都很了不起】`,
    { block: `heading-soft-capsule`, state: { title: `致敬语`, subtitle: `写给每一位她` } },
    `【称呼】：\n\n在这个属于她们的节日，【品牌/单位】想认真说一声：谢谢，也辛苦了。\n\n【用一两句话说说你对身边女性的真实观察，不编造数据】。\n\n愿每一位她，都能【祝愿，如：被看见、被尊重、被温柔以待】。`,
    { block: `heading-soft-capsule`, state: { title: `她的故事`, subtitle: `【故事主角，或员工关怀的对象】` } },
    `【故事或关怀内容：她是谁、做了什么、你们想对她说的话。引用个人故事前请取得本人同意，涉及的数据须真实可查】。\n\n【可补充一段：品牌或单位为女性员工或女性用户做了哪些具体的事】。`,
    { block: `quote-paper-card`, state: { quote: `【她的一句话，或一句对她的评价】`, author: `【署名】`, source: `【出处，如：员工访谈】` } },
    { block: `heading-soft-capsule`, state: { title: `专属福利`, subtitle: `【活动起止日期】` } },
    { block: `card-soft-callout`, state: { title: `领取须知`, body: `福利内容：【福利名称与规则】\n适用对象：【适用人群】\n领取方式：【线上或到店的领取步骤】\n以【活动页面或门店公示】为准。` } },
    `**福利一：【名称】**\n【规则与权益】\n\n**福利二：【名称】**\n【规则与权益】`,
    { block: `interactive-appreciation-note`, state: { title: `谢谢你，一直这么好`, subtitle: `【结尾寄语：一两句话】\n【落款】` } },
  ],
}
