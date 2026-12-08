import type { BuiltinTemplate, TemplateGroup } from './types'
import { doubleEleven } from './festival/double-eleven'
import { dragonBoat } from './festival/dragon-boat'
import { laborDay } from './festival/labor-day'
import { midAutumn } from './festival/mid-autumn'
import { nationalDay } from './festival/national-day'
import { springFestival } from './festival/spring-festival'
import { valentine } from './festival/valentine'
import { womensDay } from './festival/womens-day'
import { beauty } from './industry/beauty'
import { ecommerce } from './industry/ecommerce'
import { education } from './industry/education'
import { health } from './industry/health'
import { hiring } from './industry/hiring'
import { realEstate } from './industry/real-estate'
import { restaurant } from './industry/restaurant'
import { techProduct } from './industry/tech-product'

export const builtinTemplates: BuiltinTemplate[] = [
  restaurant,
  education,
  realEstate,
  ecommerce,
  beauty,
  health,
  hiring,
  techProduct,
  springFestival,
  valentine,
  womensDay,
  laborDay,
  dragonBoat,
  midAutumn,
  nationalDay,
  doubleEleven,
]

export function templatesByGroup(group: TemplateGroup) {
  return builtinTemplates.filter(item => item.group === group)
}

/** 在一个分组里按名称、摘要、标签搜；关键词为空返回整组 */
export function filterTemplates(group: TemplateGroup, query: string) {
  const keyword = query.trim().toLowerCase()
  return templatesByGroup(group).filter((item) => {
    if (!keyword)
      return true
    return [item.name, item.summary, ...item.tags].some(text => text.toLowerCase().includes(keyword))
  })
}

export function getBuiltinTemplate(id: string) {
  return builtinTemplates.find(item => item.id === id)
}
