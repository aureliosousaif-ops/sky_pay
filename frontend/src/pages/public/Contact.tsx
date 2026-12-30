import { zodResolver } from '@hookform/resolvers/zod'
import { AtSign, Camera, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { Field } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api, ApiError } from '@/lib/api'
import { onlyDigits } from '@/lib/format'
import { usePublicConfig } from '@/lib/queries'

const schema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome'),
  email: z.email('E-mail inválido'),
  phone: z.string().trim().max(30).optional(),
  subject: z.string().trim().min(3, 'Informe o assunto'),
  invoice_number: z.string().trim().max(20).optional(),
  message: z.string().trim().min(10, 'Descreva com pelo menos 10 caracteres').max(4000),
})
type Form = z.infer<typeof schema>

export default function Contact() {
  const { data: config } = usePublicConfig()
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const { register, handleSubmit, formState, reset } = useForm<Form>({ resolver: zodResolver(schema) })

  const onSubmit = async (values: Form) => {
    setError('')
    try {
      await api('/api/public/contact/', { method: 'POST', auth: false, body: values })
      setSent(true)
      reset()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível enviar.')
    }
  }

  const whatsapp = config?.support_whatsapp ? onlyDigits(config.support_whatsapp) : ''

  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-16 md:grid-cols-[1fr_1.3fr]">
      <div>
        <h1 className="text-3xl font-semibold">Contato e suporte</h1>
        <p className="mt-3 text-muted-foreground">Dúvidas sobre uma cobrança, pagamento ou assinatura? Fale com a equipe SKY TECH.</p>
        <ul className="mt-8 space-y-4 text-sm">
          {whatsapp && (
            <li>
              <a className="inline-flex items-center gap-3 hover:text-gold" href={`https://wa.me/55${whatsapp}`} target="_blank" rel="noreferrer noopener">
                <MessageCircle className="size-5 text-gold" /> WhatsApp {config?.support_whatsapp}
              </a>
            </li>
          )}
          {config?.support_email && (
            <li>
              <a className="inline-flex items-center gap-3 hover:text-gold" href={`mailto:${config.support_email}`}>
                <AtSign className="size-5 text-gold" /> {config.support_email}
              </a>
            </li>
          )}
          {config?.instagram && (
            <li className="inline-flex items-center gap-3">
              <Camera className="size-5 text-gold" /> {config.instagram}
            </li>
          )}
        </ul>
      </div>
      <div className="sky-card p-6">
        {sent ? (
          <div role="status">
            <h2 className="text-xl font-semibold">Mensagem enviada</h2>
            <p className="mt-2 text-sm text-muted-foreground">Recebemos seu contato e retornaremos em breve.</p>
            <Button className="mt-6" variant="outline" onClick={() => setSent(false)}>
              Enviar outra mensagem
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" error={formState.errors.name?.message} htmlFor="c-name">
                <Input id="c-name" autoComplete="name" {...register('name')} />
              </Field>
              <Field label="E-mail" error={formState.errors.email?.message} htmlFor="c-email">
                <Input id="c-email" type="email" autoComplete="email" {...register('email')} />
              </Field>
              <Field label="Telefone (opcional)" htmlFor="c-phone">
                <Input id="c-phone" type="tel" autoComplete="tel" {...register('phone')} />
              </Field>
              <Field label="Nº da cobrança (opcional)" htmlFor="c-inv">
                <Input id="c-inv" {...register('invoice_number')} />
              </Field>
            </div>
            <Field label="Assunto" error={formState.errors.subject?.message} htmlFor="c-subject">
              <Input id="c-subject" {...register('subject')} />
            </Field>
            <Field label="Mensagem" error={formState.errors.message?.message} htmlFor="c-msg">
              <Textarea id="c-msg" rows={5} {...register('message')} />
            </Field>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <Button type="submit" disabled={formState.isSubmitting}>
              {formState.isSubmitting ? 'Enviando…' : 'Enviar mensagem'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
