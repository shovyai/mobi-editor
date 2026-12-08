export const legalEnabled = import.meta.env.VITE_LEGAL_ENABLED === `true`

/** Public identity values only. Never put credentials in VITE_* variables. */
export const legal = {
  icp: (import.meta.env.VITE_ICP_NUMBER || ``).trim(),
  publicSecurity: (import.meta.env.VITE_PUBLIC_SECURITY_NUMBER || ``).trim(),
  publicSecurityCode: (import.meta.env.VITE_PUBLIC_SECURITY_CODE || ``).trim(),
  operator: (import.meta.env.VITE_LEGAL_OPERATOR || ``).trim(),
  email: (import.meta.env.VITE_LEGAL_EMAIL || ``).trim(),
  updated: `2026-09-30`,
}
export const legalReady = Boolean(legal.icp && legal.operator && /^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/u.test(legal.email))
export const publicSecurityUrl = /^\d{20}$/u.test(legal.publicSecurityCode)
  ? `https://beian.mps.gov.cn/#/query/webSearch?code=${legal.publicSecurityCode}`
  : ``
