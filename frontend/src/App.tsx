import {
  BarChart3, Building2, CreditCard, FileText, LayoutDashboard, LifeBuoy, PlugZap, Receipt, Repeat, ScrollText, Settings as SettingsIcon,
  ShieldCheck, Undo2, User, Users as UsersIcon, Wallet, XCircle,
} from 'lucide-react'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'

import { RequireCustomer, RequirePanel, RequirePerm } from '@/auth/guards'
import { FullPageLoader } from '@/components/states'
import { AppShell, type NavItem } from '@/layouts/AppShell'
import { PublicLayout } from '@/layouts/PublicLayout'
import Checkout from '@/pages/public/Checkout'
import Home from '@/pages/public/Home'
import Lookup from '@/pages/public/Lookup'
import PaymentResult from '@/pages/public/PaymentResult'

const Contact = lazy(() => import('@/pages/public/Contact'))
const Auth = { Login: lazy(() => import('@/pages/public/Auth').then((m) => ({ default: m.Login }))), Register: lazy(() => import('@/pages/public/Auth').then((m) => ({ default: m.Register }))), Forgot: lazy(() => import('@/pages/public/Auth').then((m) => ({ default: m.ForgotPassword }))), Reset: lazy(() => import('@/pages/public/Auth').then((m) => ({ default: m.ResetPassword }))) }
const Terms = lazy(() => import('@/pages/public/Legal').then((m) => ({ default: m.Terms })))
const Privacy = lazy(() => import('@/pages/public/Legal').then((m) => ({ default: m.Privacy })))

const customer = (name: string) => lazy(() => import('@/pages/customer/CustomerPages').then((m) => ({ default: (m as unknown as Record<string, React.ComponentType>)[name] })))
const C = {
  Dashboard: customer('CustomerDashboard'),
  Invoices: customer('CustomerInvoices'),
  Payments: customer('CustomerPayments'),
  Services: customer('CustomerServices'),
  Subscriptions: customer('CustomerSubscriptions'),
  Cancellations: customer('CustomerCancellations'),
  Profile: customer('CustomerProfile'),
}

const A = {
  Dashboard: lazy(() => import('@/pages/admin/Dashboard')),
  Customers: lazy(() => import('@/pages/admin/Customers')),
  Services: lazy(() => import('@/pages/admin/Services')),
  Invoices: lazy(() => import('@/pages/admin/Invoices')),
  Payments: lazy(() => import('@/pages/admin/Payments')),
  Refunds: lazy(() => import('@/pages/admin/Payments').then((m) => ({ default: m.Refunds }))),
  Subscriptions: lazy(() => import('@/pages/admin/Subscriptions')),
  Faturas: lazy(() => import('@/pages/admin/Subscriptions').then((m) => ({ default: m.SubscriptionInvoices }))),
  Reports: lazy(() => import('@/pages/admin/Reports')),
  Integration: lazy(() => import('@/pages/admin/Integration')),
  Settings: lazy(() => import('@/pages/admin/Settings')),
  Users: lazy(() => import('@/pages/admin/Users')),
  Audit: lazy(() => import('@/pages/admin/Audit')),
  Support: lazy(() => import('@/pages/admin/Support')),
}

const CUSTOMER_NAV: NavItem[] = [
  { to: '/cliente', label: 'Início', icon: LayoutDashboard, end: true },
  { to: '/cliente/cobrancas', label: 'Cobranças', icon: FileText },
  { to: '/cliente/pagamentos', label: 'Pagamentos', icon: Receipt },
  { to: '/cliente/servicos', label: 'Serviços contratados', icon: Building2 },
  { to: '/cliente/assinaturas', label: 'Assinaturas', icon: Repeat },
  { to: '/cliente/cancelamentos', label: 'Cancelamentos', icon: XCircle },
  { to: '/cliente/perfil', label: 'Dados pessoais', icon: User },
]

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view', end: true, group: 'Operação' },
  { to: '/admin/clientes', label: 'Clientes', icon: UsersIcon, perm: 'customers.view', group: 'Operação' },
  { to: '/admin/servicos', label: 'Serviços', icon: Building2, perm: 'invoices.view', group: 'Operação' },
  { to: '/admin/cobrancas', label: 'Cobranças', icon: FileText, perm: 'invoices.view', group: 'Operação' },
  { to: '/admin/pagamentos', label: 'Pagamentos', icon: CreditCard, perm: 'payments.view', group: 'Financeiro' },
  { to: '/admin/assinaturas', label: 'Assinaturas', icon: Repeat, perm: 'invoices.view', group: 'Financeiro' },
  { to: '/admin/faturas', label: 'Faturas', icon: Wallet, perm: 'invoices.view', group: 'Financeiro' },
  { to: '/admin/estornos', label: 'Estornos', icon: Undo2, perm: 'payments.view', group: 'Financeiro' },
  { to: '/admin/relatorios', label: 'Relatórios', icon: BarChart3, perm: 'reports.view', group: 'Financeiro' },
  { to: '/admin/atendimento', label: 'Atendimento', icon: LifeBuoy, perm: 'support.manage', group: 'Sistema' },
  { to: '/admin/mercado-pago', label: 'Mercado Pago', icon: PlugZap, perm: 'integration.manage', group: 'Sistema' },
  { to: '/admin/configuracoes', label: 'Configurações', icon: SettingsIcon, perm: 'settings.manage', group: 'Sistema' },
  { to: '/admin/usuarios', label: 'Usuários e permissões', icon: ShieldCheck, perm: 'users.manage', group: 'Sistema' },
  { to: '/admin/auditoria', label: 'Auditoria', icon: ScrollText, perm: 'audit.view', group: 'Sistema' },
]

const guard = (perm: string, Page: React.ComponentType) => (
  <RequirePerm perm={perm}>
    <Page />
  </RequirePerm>
)

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<FullPageLoader />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="consultar" element={<Lookup />} />
            <Route path="pagar/:token" element={<Checkout />} />
            <Route path="pagamento/aprovado" element={<PaymentResult kind="aprovado" />} />
            <Route path="pagamento/pendente" element={<PaymentResult kind="pendente" />} />
            <Route path="pagamento/recusado" element={<PaymentResult kind="recusado" />} />
            <Route path="suporte" element={<Contact />} />
            <Route path="termos" element={<Terms />} />
            <Route path="privacidade" element={<Privacy />} />
            <Route path="entrar" element={<Auth.Login />} />
            <Route path="cadastro" element={<Auth.Register />} />
            <Route path="recuperar-senha" element={<Auth.Forgot />} />
            <Route path="redefinir-senha" element={<Auth.Reset />} />
          </Route>

          <Route element={<RequireCustomer />}>
            <Route path="cliente" element={<AppShell items={CUSTOMER_NAV} areaLabel="Área do cliente" />}>
              <Route index element={<C.Dashboard />} />
              <Route path="cobrancas" element={<C.Invoices />} />
              <Route path="pagamentos" element={<C.Payments />} />
              <Route path="servicos" element={<C.Services />} />
              <Route path="assinaturas" element={<C.Subscriptions />} />
              <Route path="cancelamentos" element={<C.Cancellations />} />
              <Route path="perfil" element={<C.Profile />} />
            </Route>
          </Route>

          <Route element={<RequirePanel />}>
            <Route path="admin" element={<AppShell items={ADMIN_NAV} areaLabel="Painel SKY TECH" />}>
              <Route index element={guard('dashboard.view', A.Dashboard)} />
              <Route path="clientes" element={guard('customers.view', A.Customers)} />
              <Route path="servicos" element={guard('invoices.view', A.Services)} />
              <Route path="cobrancas" element={guard('invoices.view', A.Invoices)} />
              <Route path="pagamentos" element={guard('payments.view', A.Payments)} />
              <Route path="assinaturas" element={guard('invoices.view', A.Subscriptions)} />
              <Route path="faturas" element={guard('invoices.view', A.Faturas)} />
              <Route path="estornos" element={guard('payments.view', A.Refunds)} />
              <Route path="relatorios" element={guard('reports.view', A.Reports)} />
              <Route path="atendimento" element={guard('support.manage', A.Support)} />
              <Route path="mercado-pago" element={guard('integration.manage', A.Integration)} />
              <Route path="configuracoes" element={guard('settings.manage', A.Settings)} />
              <Route path="usuarios" element={guard('users.manage', A.Users)} />
              <Route path="auditoria" element={guard('audit.view', A.Audit)} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
