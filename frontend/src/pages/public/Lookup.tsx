import { zodResolver } from '@hookform/resolvers/zod'
import { Search } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { z } from 'zod'

import { Field } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, ApiError } from '@/lib/api'

const schema = z.object({
  number: z.string().trim().min(3, 'Informe o número da cobrança'),
  identifier: z.string().trim().min(5, 'Informe o CPF/CNPJ ou e-mail'),
})
type Form = z.infer<typeof schema>

export function LookupForm({ compact }: { compact?: boolean }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) })

  const onSubmit = async (values: Form) => {
    setError('')
    const isEmail = values.identifier.includes('@')
    try {
      const res = await api<{ token: string }>('/api/public/invoices/lookup/', {
        method: 'POST',
        auth: false,
        body: { number: values.number.toUpperCase(), ...(isEmail ? { email: values.identifier } : { document: values.identifier }) },
      })
      navigate(`/pagar/${res.token}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível consultar agora.')
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Field label="Número da cobrança" error={formState.errors.number?.message} htmlFor="lookup-number">
        <Input id="lookup-number" placeholder="STP-000000" autoComplete="off" {...register('number')} aria-invalid={!!formState.errors.number} />
      </Field>
      <Field label="CPF/CNPJ ou e-mail do titular" error={formState.errors.identifier?.message} htmlFor="lookup-id">
        <Input id="lookup-id" autoComplete="off" {...register('identifier')} aria-invalid={!!formState.errors.identifier} />
      </Field>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" size={compact ? 'default' : 'lg'} disabled={formState.isSubmitting}>
        <Search /> {formState.isSubmitting ? 'Consultando…' : 'Consultar cobrança'}
      </Button>
    </form>
  )
}

export default function Lookup() {
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-3xl font-semibold">Consultar cobrança</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Use o número que aparece na mensagem da cobrança. Por segurança, confirmamos com o documento ou e-mail do titular.
      </p>
      <div className="mt-8 sky-card p-6">
        <LookupForm />
      </div>
    </div>
  )
}
