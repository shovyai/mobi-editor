import type { BuiltinTemplate } from '../types'

export const valentine: BuiltinTemplate = {
  id: `festival-valentine`,
  name: `情人节`,
  group: `festival`,
  tags: [`情人节`, `礼物`, `告白`, `限时优惠`],
  themeId: `bloom`,
  summary: `写给读者的一封情人节来信：礼物或活动推荐、限时优惠、结尾寄语`,
  parts: [
    `# 【品牌/单位】写给你的情人节来信`,
    `> 【一句话钩子：这封信想对读者说什么？】`,
    { block: `heading-dawn-gradient`, state: { title: `见字如面`, subtitle: `写在情人节之前` } },
    `【称呼】：\n\n展信佳。情人节快到了，【品牌/单位】想借这个机会，认真写下几句话。\n\n【用一两句话说说爱与陪伴在日常里的样子，只写真实的观察，不编造数据和故事】。\n\n这个情人节，我们想陪你一起，把没说出口的心意说出来。`,
    { block: `card-quoted-voice`, state: { body: `【一句最想对读者说的话，或一位用户授权引用的真实留言】`, subtitle: `【署名】`, meta: `【身份或场景，如：一位老顾客】` } },
    { block: `heading-dawn-gradient`, state: { title: `心意清单`, subtitle: `礼物与活动推荐` } },
    `**推荐一：【礼物或活动名称】**\n适合【什么样的 TA】。【亮点与使用场景】，价格【价格区间】。\n\n**推荐二：【礼物或活动名称】**\n适合【什么样的 TA】。【亮点与使用场景】，价格【价格区间】。\n\n**推荐三：【礼物或活动名称】**\n适合【什么样的 TA】。【亮点与使用场景】，价格【价格区间】。`,
    { block: `heading-dawn-gradient`, state: { title: `限时优惠`, subtitle: `【活动起止日期】` } },
    `**优惠内容**：【优惠规则，如满减、赠品、第二件优惠，写清适用范围与限制】。\n\n**参与方式**：【领取、预订或到店出示的方式】。\n\n活动的最终解释以【活动页面或门店公示】为准。`,
    `【结尾寄语：一两句话，愿每一份心意都有回音】\n\n【落款】`,
    { block: `interactive-heartbeat-like`, state: { title: `如果这封信让你想起了谁`, subtitle: `点个赞，把这份心意留在这里`, buttonText: `` } },
  ],
}
