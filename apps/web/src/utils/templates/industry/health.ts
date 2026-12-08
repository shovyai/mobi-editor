import type { BuiltinTemplate } from '../types'

export const health: BuiltinTemplate = {
  id: `industry-health`,
  name: `健康医疗`,
  group: `industry`,
  tags: [`健康`, `医疗`, `科普`, `就医`],
  themeId: `minimalist`,
  summary: `一篇健康科普稿：常见误区、正确做法、就医信号，文末附免责声明`,
  parts: [
    `# 【健康话题】：关于【某个症状或问题】，先弄清这几件事`,
    `> 【一句话说明本文要解答的问题】。本文仅作健康科普，不能替代医生的诊断和治疗。`,
    { block: `heading-pure-type`, state: { title: `常见误区`, subtitle: `先把说法弄准确`, number: `01` } },
    `**误区一：【常见说法】**。【用通俗的话说明为什么这种说法不够准确，并标注依据来源，如诊疗指南或权威机构科普】。\n\n**误区二：【常见说法】**。【说明与来源】。\n\n**误区三：【常见说法】**。【说明与来源】。`,
    { block: `heading-pure-type`, state: { title: `正确做法`, subtitle: `日常可以这样留意`, number: `02` } },
    { block: `card-calm-tip`, state: { label: ``, title: `先记住这三点`, body: `【要点一】；【要点二】；【要点三】。以上为一般性建议，具体请遵医嘱。` } },
    `【对要点一展开说明：做法、频率和注意事项，内容须来自指南或权威科普，并标注来源】。\n\n【对要点二展开说明】。\n\n每个人的身体情况不同，具体方案请向医生咨询。`,
    { block: `heading-pure-type`, state: { title: `什么情况要就医`, subtitle: `出现这些信号，不要拖`, number: `03` } },
    { block: `card-alert-stripe`, state: { title: `请及时就医的信号`, body: `【信号一，如症状持续多久没有缓解】；【信号二，如症状明显加重】；【信号三，如伴随的其他不适】。如出现【紧急情况，须与话题相关并以权威资料为准】，请立即拨打当地急救电话或前往急诊。`, meta: `` } },
    `就诊时可以向医生说明：【症状出现的时间与变化】、【正在使用的药物】、【既往病史与过敏史】。`,
    { block: `interactive-calm-notice`, state: { title: `免责声明`, subtitle: `本文仅作健康科普，不能替代医生的诊断和治疗，也不构成个体化的诊疗建议。如有不适，请及时到正规医疗机构就诊。【参考资料与审核人：如实注明所参考的指南、文献或审核医生】`, contact: `` } },
  ],
}
