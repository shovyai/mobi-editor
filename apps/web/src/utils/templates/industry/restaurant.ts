import type { BuiltinTemplate } from '../types'

export const restaurant: BuiltinTemplate = {
  id: `industry-restaurant`,
  name: `餐饮探店`,
  group: `industry`,
  tags: [`餐饮`, `探店`, `美食`],
  themeId: `candy`,
  summary: `一家店的完整探店稿：亮点、必点、环境、到店信息`,
  parts: [
    `# 【店名】探店：【一句话亮点】`,
    `> 【一句话钩子：这家店凭什么值得专程去一趟？】`,
    { block: `heading-magazine-kicker`, state: { title: `先说结论`, subtitle: `去不去，看这三点`, number: `01` } },
    `【店名】开在【街区/商圈】，主打【菜系或招牌品类】。人均约【金额】元，适合【聚餐/约会/一个人吃】。`,
    { block: `card-key-points`, state: { title: `三句话看完`, body: `【亮点一】；【亮点二】；【亮点三】。`, detail: `` } },
    { block: `heading-magazine-kicker`, state: { title: `必点清单`, subtitle: `按推荐程度排序`, number: `02` } },
    `**【菜品一】**：【口味、做法、分量的真实感受】。\n\n**【菜品二】**：【口味、做法、分量的真实感受】。\n\n**【菜品三】**：【口味、做法、分量的真实感受】。`,
    { block: `divider-caption-bridge`, state: { title: `吃饱之后`, subtitle: `再看看环境和服务` } },
    `环境：【装修风格、座位、噪音、是否适合拍照】。\n\n服务：【上菜速度、服务态度、是否需要排队】。`,
    { block: `quote-paper-card`, state: { quote: `【一句最能代表这家店的食客评价或你的感受】`, author: `【署名】`, source: `探店记录` } },
    { block: `card-event-calendar`, state: { title: `到店信息`, label: `到店必看`, meta: `【营业时间】`, body: `地址：【详细地址】\n电话：【预订电话】\n交通：【地铁/公交/停车】` } },
    { block: `interactive-signal-follow`, state: { accountName: `【公众号名称】`, subtitle: `喜欢这类探店，欢迎关注。下期继续吃：【预告】` } },
  ],
}
