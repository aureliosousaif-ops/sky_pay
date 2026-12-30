import { describe, expect, it } from 'vitest'

import { normalizeMoney } from '@/pages/admin/Invoices'

describe('normalizeMoney', () => {
  it('aceita vírgula e milhar no formato brasileiro', () => {
    expect(normalizeMoney('1,00')).toBe('1.00')
    expect(normalizeMoney('1.500,50')).toBe('1500.50')
    expect(normalizeMoney('R$ 150,00')).toBe('150.00')
  })
  it('mantém o formato com ponto', () => {
    expect(normalizeMoney('1500.00')).toBe('1500.00')
  })
})
