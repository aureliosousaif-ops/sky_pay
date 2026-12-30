import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LookupForm } from '@/pages/public/Lookup'

function renderForm() {
  return render(
    <MemoryRouter initialEntries={['/consultar']}>
      <Routes>
        <Route path="/consultar" element={<LookupForm />} />
        <Route path="/pagar/:token" element={<p>checkout aberto</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('consulta de cobrança', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('valida campos antes de chamar a API', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderForm()
    await userEvent.click(screen.getByRole('button', { name: /consultar/i }))
    expect(await screen.findByText('Informe o número da cobrança')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('envia número + documento e abre o checkout pelo token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ token: 'tok123' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    renderForm()
    await userEvent.type(screen.getByLabelText(/número/i), 'stp-000001')
    await userEvent.type(screen.getByLabelText(/cpf|e-mail/i), '12345678909')
    await userEvent.click(screen.getByRole('button', { name: /consultar/i }))
    expect(await screen.findByText('checkout aberto')).toBeInTheDocument()
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body).toEqual({ number: 'STP-000001', document: '12345678909' })
  })

  it('mostra erro da API sem navegar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'Cobrança não encontrada.' }), { status: 404 })))
    renderForm()
    await userEvent.type(screen.getByLabelText(/número/i), 'STP-9')
    await userEvent.type(screen.getByLabelText(/cpf|e-mail/i), 'a@b.com')
    await userEvent.click(screen.getByRole('button', { name: /consultar/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cobrança não encontrada.')
  })
})
