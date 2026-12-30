import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'

import { useAuth } from '@/auth/AuthProvider'
import { Field } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, ApiError } from '@/lib/api'

function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-3xl font-semibold">{title}</h1>
      {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
      <div className="mt-8 sky-card p-6">{children}</div>
    </div>
  )
}

function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null
}

const loginSchema = z.object({ email: z.email('E-mail inválido'), password: z.string().min(1, 'Informe a senha') })

export function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [error, setError] = useState('')
  const { register, handleSubmit, formState } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) })

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    setError('')
    try {
      const user = await login(values.email, values.password)
      navigate(safeNext(params.get('next')) ?? (user.is_panel_user ? '/admin' : '/cliente'), { replace: true })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível entrar.')
    }
  }

  return (
    <AuthCard title="Entrar" subtitle="Acesse sua área de cliente ou o painel SKY TECH.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="E-mail" error={formState.errors.email?.message} htmlFor="l-email">
          <Input id="l-email" type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field label="Senha" error={formState.errors.password?.message} htmlFor="l-pass">
          <Input id="l-pass" type="password" autoComplete="current-password" {...register('password')} />
        </Field>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Entrando…' : 'Entrar'}
        </Button>
        <div className="flex justify-between text-sm">
          <Link to="/recuperar-senha" className="text-gold hover:underline">Esqueci minha senha</Link>
          <Link to="/cadastro" className="text-gold hover:underline">Criar conta</Link>
        </div>
      </form>
    </AuthCard>
  )
}

const registerSchema = z
  .object({
    full_name: z.string().trim().min(3, 'Informe seu nome completo'),
    email: z.email('E-mail inválido'),
    document: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    password: z.string().min(8, 'Mínimo de 8 caracteres'),
    confirm: z.string(),
    accept: z.literal(true, { error: 'Aceite os termos para continuar' }),
  })
  .refine((d) => d.password === d.confirm, { path: ['confirm'], message: 'As senhas não coincidem' })

export function Register() {
  const { register: signup } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const { register, handleSubmit, formState } = useForm<z.input<typeof registerSchema>>({ resolver: zodResolver(registerSchema) })

  const onSubmit = async (values: z.input<typeof registerSchema>) => {
    setError('')
    try {
      await signup({ full_name: values.full_name, email: values.email, password: values.password, document: values.document, phone: values.phone })
      navigate('/cliente', { replace: true })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível criar a conta.')
    }
  }

  return (
    <AuthCard title="Criar conta" subtitle="Use o mesmo e-mail cadastrado pela SKY TECH para ver suas cobranças.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Nome completo" error={formState.errors.full_name?.message} htmlFor="r-name">
          <Input id="r-name" autoComplete="name" {...register('full_name')} />
        </Field>
        <Field label="E-mail" error={formState.errors.email?.message} htmlFor="r-email">
          <Input id="r-email" type="email" autoComplete="email" {...register('email')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="CPF/CNPJ" htmlFor="r-doc">
            <Input id="r-doc" inputMode="numeric" {...register('document')} />
          </Field>
          <Field label="Telefone" htmlFor="r-phone">
            <Input id="r-phone" type="tel" autoComplete="tel" {...register('phone')} />
          </Field>
        </div>
        <Field label="Senha" error={formState.errors.password?.message} htmlFor="r-pass">
          <Input id="r-pass" type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirmar senha" error={formState.errors.confirm?.message} htmlFor="r-confirm">
          <Input id="r-confirm" type="password" autoComplete="new-password" {...register('confirm')} />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 size-4 accent-gold" {...register('accept')} />
          <span>
            Li e aceito os <Link to="/termos" className="text-gold hover:underline">termos de uso</Link> e a{' '}
            <Link to="/privacidade" className="text-gold hover:underline">política de privacidade</Link>.
          </span>
        </label>
        {formState.errors.accept && <p className="text-xs text-destructive">{formState.errors.accept.message}</p>}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Criando…' : 'Criar conta'}
        </Button>
        <p className="text-center text-sm">
          Já tem conta? <Link to="/entrar" className="text-gold hover:underline">Entrar</Link>
        </p>
      </form>
    </AuthCard>
  )
}

export function ForgotPassword() {
  const [done, setDone] = useState(false)
  const { register, handleSubmit, formState } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.email('E-mail inválido') })) })
  return (
    <AuthCard title="Recuperar senha" subtitle="Enviaremos um link de redefinição para o seu e-mail.">
      {done ? (
        <p role="status" className="text-sm">Se o e-mail estiver cadastrado, você receberá as instruções em instantes.</p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit(async (v) => {
            await api('/api/auth/password-reset/', { method: 'POST', auth: false, body: v }).catch(() => undefined)
            setDone(true)
          })}
        >
          <Field label="E-mail" error={formState.errors.email?.message} htmlFor="f-email">
            <Input id="f-email" type="email" autoComplete="email" {...register('email')} />
          </Field>
          <Button type="submit" className="w-full" disabled={formState.isSubmitting}>Enviar link</Button>
        </form>
      )}
    </AuthCard>
  )
}

const resetSchema = z
  .object({ password: z.string().min(8, 'Mínimo de 8 caracteres'), confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ['confirm'], message: 'As senhas não coincidem' })

export function ResetPassword() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const { register, handleSubmit, formState } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) })
  return (
    <AuthCard title="Nova senha">
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          setError('')
          try {
            await api('/api/auth/password-reset/confirm/', {
              method: 'POST',
              auth: false,
              body: { uid: params.get('uid'), token: params.get('token'), password: v.password },
            })
            navigate('/entrar', { replace: true })
          } catch (e) {
            setError(e instanceof ApiError ? e.message : 'Não foi possível redefinir.')
          }
        })}
      >
        <Field label="Nova senha" error={formState.errors.password?.message} htmlFor="n-pass">
          <Input id="n-pass" type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirmar senha" error={formState.errors.confirm?.message} htmlFor="n-confirm">
          <Input id="n-confirm" type="password" autoComplete="new-password" {...register('confirm')} />
        </Field>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>Salvar nova senha</Button>
      </form>
    </AuthCard>
  )
}
