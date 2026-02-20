import express from 'express';

const app = express();
const port = Number(process.env.PORT || 4100);

const customers = {
  '12345678901': {
    customerId: '9f410923-a3f4-4fb5-8cc1-35f08fbc4ac1',
    cpf: '12345678901',
    fullName: 'Maria Silva',
    segment: 'GOLD',
    lifetimeValue: 15200.3,
    products: [
      {
        productId: '86c1b6f6-5944-4244-b40b-ea956c226604',
        productName: 'Internet Fibra 600MB',
        status: 'ACTIVE',
        contractDate: '2024-03-10',
        monthlyValue: 149.9,
        journeyStage: 'ADOPTION',
        lifecycleStage: 'GROWTH'
      }
    ]
  },
  '98765432100': {
    customerId: 'd607da4a-73e0-47cc-b573-280f0b3501f7',
    cpf: '98765432100',
    fullName: 'Joao Pereira',
    segment: 'SILVER',
    lifetimeValue: 6200,
    products: [
      {
        productId: 'c3b8f8aa-a450-4d84-b8c4-40f770a1b4f7',
        productName: 'Plano Movel 40GB',
        status: 'ACTIVE',
        contractDate: '2023-08-05',
        monthlyValue: 89.9,
        journeyStage: 'EXPANSION',
        lifecycleStage: 'MATURE'
      }
    ]
  }
};

const ticketsByCpf = {
  '12345678901': [
    {
      ticketId: 'TK-1001',
      status: 'OPEN',
      priority: 'HIGH',
      openedAt: '2026-02-17T14:00:00Z',
      description: 'Instabilidade no sinal durante horario comercial.'
    },
    {
      ticketId: 'TK-1002',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      openedAt: '2026-02-10T11:30:00Z',
      description: 'Baixa velocidade em horario de pico.'
    }
  ],
  '98765432100': [
    {
      ticketId: 'TK-2001',
      status: 'RESOLVED',
      priority: 'LOW',
      openedAt: '2026-02-01T10:00:00Z',
      description: 'Duvida sobre franquia de dados.'
    }
  ]
};

const billingByCpf = {
  '12345678901': [
    {
      invoiceId: 'INV-9001',
      amount: 149.9,
      dueDate: '2026-02-10',
      paidDate: '2026-02-15',
      status: 'PAID_LATE',
      delayDays: 5
    },
    {
      invoiceId: 'INV-9000',
      amount: 149.9,
      dueDate: '2026-01-10',
      paidDate: '2026-01-10',
      status: 'PAID_ON_TIME',
      delayDays: 0
    }
  ],
  '98765432100': [
    {
      invoiceId: 'INV-9101',
      amount: 89.9,
      dueDate: '2026-02-05',
      paidDate: '2026-02-04',
      status: 'PAID_ON_TIME',
      delayDays: 0
    }
  ]
};

const offersByCpf = {
  '12345678901': [
    {
      offerId: 'OFF-3001',
      name: 'Upgrade para 1GB + Streaming',
      score: 0.81,
      category: 'UPSELL'
    }
  ],
  '98765432100': [
    {
      offerId: 'OFF-3101',
      name: 'Pacote familia com 2 linhas extras',
      score: 0.63,
      category: 'CROSS_SELL'
    }
  ]
};

const analyticsByCpf = {
  '12345678901': [
    {
      eventId: 'EV-501',
      type: 'APP_LOGIN',
      timestamp: '2026-02-18T13:20:00Z',
      metadata: { channel: 'APP' }
    },
    {
      eventId: 'EV-502',
      type: 'NEGATIVE_FEEDBACK',
      timestamp: '2026-02-17T15:00:00Z',
      metadata: { sentiment: 'NEGATIVE' }
    }
  ],
  '98765432100': [
    {
      eventId: 'EV-601',
      type: 'PURCHASE',
      timestamp: '2026-02-14T09:00:00Z',
      metadata: { value: 89.9 }
    }
  ]
};

function maybeCustomer(cpf) {
  return customers[cpf] || null;
}

app.get('/health', (_, res) => {
  res.json({ status: 'ok', service: 'ops-mock' });
});

app.get('/crm/customers/:cpf', (req, res) => {
  const customer = maybeCustomer(req.params.cpf);
  if (!customer) return res.status(404).json({ message: 'Customer not found in CRM mock' });
  return res.json(customer);
});

app.get('/ticketing/customers/:cpf/tickets', (req, res) => {
  const customer = maybeCustomer(req.params.cpf);
  if (!customer) return res.status(404).json({ message: 'Customer not found in Ticketing mock' });
  return res.json({ cpf: req.params.cpf, tickets: ticketsByCpf[req.params.cpf] || [] });
});

app.get('/billing/customers/:cpf/invoices', (req, res) => {
  const customer = maybeCustomer(req.params.cpf);
  if (!customer) return res.status(404).json({ message: 'Customer not found in Billing mock' });
  return res.json({ cpf: req.params.cpf, invoices: billingByCpf[req.params.cpf] || [] });
});

app.get('/sales/customers/:cpf/offers', (req, res) => {
  const customer = maybeCustomer(req.params.cpf);
  if (!customer) return res.status(404).json({ message: 'Customer not found in Sales mock' });
  return res.json({ cpf: req.params.cpf, offers: offersByCpf[req.params.cpf] || [] });
});

app.get('/analytics/customers/:cpf/events', (req, res) => {
  const customer = maybeCustomer(req.params.cpf);
  if (!customer) return res.status(404).json({ message: 'Customer not found in Analytics mock' });
  return res.json({ cpf: req.params.cpf, events: analyticsByCpf[req.params.cpf] || [] });
});

app.listen(port, () => {
  console.log(`Buddy Ops Mock listening on port ${port}`);
});
