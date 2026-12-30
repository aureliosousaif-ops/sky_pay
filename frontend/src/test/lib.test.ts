import { afterEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError, flattenErrors, qs, setAccessToken } from '@/lib/api'
import { formatDate, formatMoney, onlyDigits } from '@/lib/format'

describe('format', () => {
  it('formata dinheiro a partir de string decimal sem aritmética', () => {
    expect(formatMoney('1234.50').replace(/\s/g, ' ')).toBe('R$ 1.234,50')
    expect(formatMoney(null)).toBe('—')
    expect(formatMoney('abc')).toBe('—')
  })
  it('formata datas ISO sem fuso', () => {
    expect(formatDate('2026-03-01')).toBe('01/03/2026')
    expect(formatDate(null)).toBe('—')
  })
  it('extrai dígitos', () => expect(onlyDigits('123.456.789-09')).toBe('12345678909'))
})

describe('api helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setAccessToken(null)
  })

  it('qs ignora vazios', () => {
    expect(qs({ page: 1, status: '', search: undefined, ok: true })).toBe('?page=1&ok=true')
    expect(qs({})).toBe('')
  })

  it('flattenErrors achata erros do DRF', () => {
    const r = flattenErrors({ email: ['Inválido'], card: { token: ['Obrigatório'] } })
    expect(r.message).toBe('email: Inválido')
    expect(r.fields?.['card.token']).toEqual(['Obrigatório'])
    expect(flattenErrors({ detail: 'Sem permissão.' }).message).toBe('Sem permissão.')
  })

  it('envia Bearer e lança ApiError com código', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'Já paga.', code: 'already_paid' }), { status: 409 }))
    vi.stubGlobal('fetch', fetchMock)
    setAccessToken('abc')
    const err = (await api('/api/admin/invoices/').catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(409)
    expect(err.code).toBe('already_paid')
    const headers = fetchMock.mock.calls[0][1].headers as Headers
    expect(headers.get('Authorization')).toBe('Bearer abc')
  })

  it('renova a sessão uma vez em 401 e repete a chamada', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access: 'novo' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: 1 }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    setAccessToken('velho')
    await expect(api('/api/me/dashboard/')).resolves.toEqual({ ok: 1 })
    expect(fetchMock.mock.calls[1][0]).toContain('/api/auth/refresh/')
    expect((fetchMock.mock.calls[2][1].headers as Headers).get('Authorization')).toBe('Bearer novo')
  })
})
