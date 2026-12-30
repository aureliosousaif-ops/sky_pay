import type { ReactNode } from 'react'

function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-1 [&_p]:mt-3 [&_p]:text-muted-foreground [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="text-sm">Última atualização: {updated}</p>
      {children}
      <p className="mt-12 border-t border-border pt-6 text-xs">
        Este texto é um modelo base e deve ser revisado pela assessoria jurídica da SKY TECH antes da publicação em produção.
      </p>
    </article>
  )
}

export function Terms() {
  return (
    <LegalPage title="Termos de uso" updated="29/12/2026">
      <h2>1. Objeto</h2>
      <p>A SKY TECH PAY é a plataforma da SKY TECH destinada exclusivamente ao recebimento de pagamentos dos serviços por ela comercializados.</p>
      <h2>2. Cobranças</h2>
      <p>Cada cobrança possui link individual. Valores, descontos, vencimento e parcelamento são definidos pela SKY TECH e não podem ser alterados pelo pagador.</p>
      <h2>3. Pagamentos</h2>
      <p>Os pagamentos são processados pelo Mercado Pago. A confirmação ocorre somente após notificação e consulta à API oficial do Mercado Pago.</p>
      <ul>
        <li>PIX: confirmação após compensação informada pelo Mercado Pago.</li>
        <li>Cartão de crédito: sujeito à aprovação do emissor; parcelamento conforme a cobrança.</li>
        <li>Assinaturas no cartão são renovadas automaticamente até o cancelamento; assinaturas via PIX geram uma nova cobrança a cada ciclo.</li>
      </ul>
      <h2>4. Cancelamentos e estornos</h2>
      <p>Solicitações de cancelamento podem ser feitas na área do cliente e são analisadas conforme as condições comerciais de cada serviço. Estornos seguem os prazos do Mercado Pago e do emissor do cartão.</p>
      <h2>5. Conta do cliente</h2>
      <p>O cliente é responsável pela guarda de sua senha. Cada cliente acessa exclusivamente os próprios dados.</p>
    </LegalPage>
  )
}

export function Privacy() {
  return (
    <LegalPage title="Política de privacidade" updated="29/12/2026">
      <h2>Dados coletados</h2>
      <ul>
        <li>Identificação e contato: nome, e-mail, telefone, CPF/CNPJ e endereço informados no cadastro.</li>
        <li>Dados financeiros: histórico de cobranças, pagamentos, assinaturas e estornos.</li>
        <li>Dados técnicos: endereço IP e registros de acesso para segurança e auditoria.</li>
      </ul>
      <h2>Dados de cartão</h2>
      <p>Os dados do cartão são digitados no formulário do Mercado Pago e convertidos em token. A SKY TECH não armazena número, validade ou código de segurança do cartão.</p>
      <h2>Finalidade</h2>
      <p>Processar pagamentos, emitir comprovantes, enviar avisos de cobrança e cumprir obrigações legais, nos termos da LGPD (Lei 13.709/2018).</p>
      <h2>Compartilhamento</h2>
      <p>Compartilhamos apenas o necessário com o Mercado Pago para processar pagamentos e com provedores de e-mail para notificações.</p>
      <h2>Seus direitos</h2>
      <p>Você pode solicitar acesso, correção ou exclusão dos seus dados pelo canal de suporte, respeitados os prazos legais de guarda de registros financeiros.</p>
    </LegalPage>
  )
}
