import type { BuiltinTemplate } from '../types'

export const doubleEleven: BuiltinTemplate = {
  id: `festival-double-eleven`,
  name: `双十一`,
  group: `festival`,
  tags: [`双十一`, `大促`, `满减`, `爆款`],
  themeId: `cyber`,
  summary: `双十一大促指南：活动时间轴、爆款清单、满减规则、售后与发货说明`,
  parts: [
    `# 【品牌/单位】双十一购物指南`,
    `> 【一句话钩子：这次大促，最值得看的是什么？】`,
    { block: `heading-cut-corner`, state: { title: `活动时间轴`, subtitle: `【活动总周期】` } },
    { block: `list-time-spine`, state: { item1: `【阶段一名称】`, item1Desc: `【日期与时间，参与方式】`, item2: `【阶段二名称】`, item2Desc: `【日期与时间，参与方式】`, item3: `【阶段三名称】`, item3Desc: `【日期与时间，参与方式】`, item4: `【阶段四名称】`, item4Desc: `【日期与时间，参与方式】`, item5: ``, item5Desc: ``, item6: ``, item6Desc: `` } },
    `各阶段的具体时间以【活动页面】公示为准，建议提前加入【购物车或收藏夹】。`,
    { block: `heading-cut-corner`, state: { title: `爆款清单`, subtitle: `按推荐程度排序` } },
    { block: `card-spec-sheet`, state: { title: `【品牌/单位】爆款`, subtitle: `【活动周期】`, item1Label: `爆款一`, item1Value: `【商品名称 · 活动价】`, item2Label: `爆款二`, item2Value: `【商品名称 · 活动价】`, item3Label: `爆款三`, item3Value: `【商品名称 · 活动价】`, item4Label: `爆款四`, item4Value: `【商品名称 · 活动价】`, item5Label: `爆款五`, item5Value: `【商品名称 · 活动价】`, item6Label: `爆款六`, item6Value: `【商品名称 · 活动价】`, item7Label: ``, item7Value: ``, item8Label: ``, item8Value: ``, note: `价格与库存以商品详情页实时显示为准。` } },
    `**【爆款一】**：【一句话推荐理由，写使用场景，少用形容词】。\n\n**【爆款二】**：【一句话推荐理由】。\n\n**【爆款三】**：【一句话推荐理由】。`,
    { block: `heading-cut-corner`, state: { title: `满减规则`, subtitle: `下单前先看清` } },
    { block: `data-price-matrix`, state: { label: `优惠规则 · 以活动页面为准`, corner: `项目`, colA: `【优惠类型一】`, colB: `【优惠类型二】`, row1Label: `优惠力度`, row1AValue: `【满减或折扣】`, row1ANote: `【说明】`, row1BValue: `【满减或折扣】`, row1BNote: `【说明】`, row2Label: `活动时间`, row2AValue: `【起止日期】`, row2ANote: `【说明】`, row2BValue: `【起止日期】`, row2BNote: `【说明】`, row3Label: `叠加规则`, row3AValue: `【能否叠加】`, row3ANote: `【说明】`, row3BValue: `【能否叠加】`, row3BNote: `【说明】`, row4Label: `适用商品`, row4AValue: `【适用范围】`, row4ANote: `【说明】`, row4BValue: `【适用范围】`, row4BNote: `【说明】` } },
    { block: `heading-cut-corner`, state: { title: `售后与发货`, subtitle: `买之前先了解` } },
    `**发货时间**：【下单后多久发货，大促期间是否有延迟】。\n\n**配送范围**：【可配送地区与快递方式】。\n\n**退换货**：【退换货条件与时限，以购买页面公示为准】。\n\n**客服**：【客服渠道与服务时间】。`,
  ],
}
