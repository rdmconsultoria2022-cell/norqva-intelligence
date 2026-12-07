// NORQVA-0164 (Fase 01-A): conhecer o e-mail de um comprador não dá acesso aos dados dele nem permite alterá-los.
// Dados 100% fictícios; Asaas sempre simulado.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { Pool } from 'pg';
import crypto from 'crypto';
import app from '../index';
import { initializeDB } from '../db/db';
import { runMigrations } from '../db/migrations';
import { signSupabaseToken } from '../utils/token';
import { encryptData, decryptData, generateHmacHash } from '../utils/crypto';
import { AsaasPaymentProvider } from '../utils/payment';
import { resetAllRateLimits } from '../middleware/rateLimiter';
import { clearTestEmails, emailService } from '../services/emailService';

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'default_32_byte_key_for_testing_123';
process.env.CPF_CNPJ_HASH_SECRET = process.env.CPF_CNPJ_HASH_SECRET || 'test_hash_secret_0164';
process.env.ASAAS_API_KEY = process.env.ASAAS_API_KEY || 'MOCK';
process.env.ASAAS_WEBHOOK_AUTH_TOKEN = 'test_webhook_secret_token_0164';

// CPFs fictícios válidos (dígito verificador correto)
const CPF_VITIMA = '52998224725';
const CPF_ATACANTE = '11144477735';
const CPF_RECORRENTE = '39053344705';

describe.sequential('NORQVA-0164 — dados pessoais de compradores', () => {
  let pool: Pool;
  let adminToken: string;
  let creativeToken: string;
  const tag = crypto.randomUUID().slice(0, 6).toUpperCase();
  const productId = crypto.randomUUID();
  const offerId = crypto.randomUUID();
  const assetId = crypto.randomUUID();
  const emails: string[] = [];
  const spies: any[] = [];
  const savedAuthMode = process.env.AUTH_MODE;
  const savedNodeEnv = process.env.NODE_ENV;

  const mail = (who: string) => {
    const e = `${who}.0164.${tag.toLowerCase()}@example.com`;
    emails.push(e);
    return e;
  };

  beforeAll(async () => {
    pool = initializeDB();
    await runMigrations(pool);
    const mk = async (email: string, role: string) => {
      const r = await pool.query(
        `INSERT INTO users (id, auth_user_id, email, name, role, status)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, 'ACTIVE')
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, status = 'ACTIVE'
         RETURNING auth_user_id, email`,
        [crypto.randomUUID(), email, `Equipe ${role}`, role]
      );
      return signSupabaseToken({ sub: r.rows[0].auth_user_id, email: r.rows[0].email, role });
    };
    adminToken = await mk('admin.norqva0164@norqva.test', 'ADMIN');
    creativeToken = await mk('creative.norqva0164@norqva.test', 'CREATIVE');

    await pool.query(
      `INSERT INTO products (id, human_id, name, category, description, status, is_demo) VALUES ($1, $2, 'Livro 0164', 'Receitas', 'Fixture', 'PLANEJADO', false)`,
      [productId, `PRD-${tag}`]
    );
    await pool.query(
      `INSERT INTO offers (id, human_id, name, product_id, price, status, description, is_demo, card_enabled, card_max_installments, card_total_price)
       VALUES ($1, $2, 'Oferta 0164', $3, 29.90, 'ATIVA', 'Fixture', false, true, 1, 29.90)`,
      [offerId, `OFF-${tag}`, productId]
    );
    await pool.query(
      `INSERT INTO digital_assets (id, name, storage_provider, storage_bucket, storage_path, is_demo) VALUES ($1, 'livro-0164.pdf', 'SUPABASE', 'digital-products', 'books/0164.pdf', false)`,
      [assetId]
    );
    await pool.query('INSERT INTO offer_digital_assets (offer_id, asset_id) VALUES ($1, $2)', [offerId, assetId]);
  });

  afterAll(async () => {
    process.env.AUTH_MODE = savedAuthMode;
    process.env.NODE_ENV = savedNodeEnv;
    if (!pool) return;
    const q = (sql: string, p: any[]) => pool.query(sql, p).catch(() => {});
    const custs = (await pool.query('SELECT id FROM customers WHERE email = ANY($1)', [emails])).rows.map((r: any) => r.id);
    const ords = (await pool.query('SELECT id FROM orders WHERE customer_id = ANY($1::uuid[])', [custs])).rows.map((r: any) => r.id);
    await q('DELETE FROM order_deliveries WHERE order_id = ANY($1::uuid[])', [ords]);
    await q('DELETE FROM payment_webhook_events WHERE payment_id IN (SELECT id FROM payments WHERE order_id = ANY($1::uuid[]))', [ords]);
    await q('DELETE FROM capi_events WHERE order_id = ANY($1::uuid[])', [ords]);
    const pays = (await pool.query('SELECT id FROM payments WHERE order_id = ANY($1::uuid[])', [ords])).rows.map((r: any) => r.id);
    await q('DELETE FROM commercial_funnel_events WHERE event_id = ANY($1)', [[
      ...ords.map((o: string) => `paid_${o}`),
      ...pays.flatMap((p: string) => [`pix_gen_${p}`, `card_gen_${p}`, `pix_exp_${p}`])
    ]]);
    await q('DELETE FROM payments WHERE order_id = ANY($1::uuid[])', [ords]);
    await q('DELETE FROM order_access_emails WHERE order_id = ANY($1::uuid[])', [ords]);
    await q('DELETE FROM order_items WHERE order_id = ANY($1::uuid[])', [ords]);
    await q('DELETE FROM orders WHERE id = ANY($1::uuid[])', [ords]);
    await q('DELETE FROM payment_provider_customers WHERE customer_id = ANY($1::uuid[])', [custs]);
    await q('DELETE FROM customers WHERE id = ANY($1::uuid[])', [custs]);
    await q('DELETE FROM offer_digital_assets WHERE offer_id = $1', [[offerId]].flat());
    await q('DELETE FROM offers WHERE id = $1', [offerId]);
    await q('DELETE FROM digital_assets WHERE id = $1', [assetId]);
    await q('DELETE FROM products WHERE id = $1', [productId]);
  });

  beforeEach(() => {
    resetAllRateLimits();
    clearTestEmails();
    (emailService as any).setProvider(null);
    process.env.AUTH_MODE = 'real';
    process.env.NODE_ENV = 'test';
  });
  afterEach(() => {
    while (spies.length) spies.pop().mockRestore();
  });

  const publicCustomer = (body: any, headers: Record<string, string> = {}) => {
    let r = request(app).post('/api/customers');
    for (const [k, v] of Object.entries(headers)) r = r.set(k, v);
    return r.send(body);
  };
  const customerRow = async (email: string) =>
    (await pool.query('SELECT id, name, phone, cpf_cnpj_encrypted FROM customers WHERE email = $1 AND is_demo = FALSE', [email])).rows[0];

  async function seedVictim(email: string) {
    const enc = encryptData(CPF_VITIMA, process.env.ENCRYPTION_KEY!).encryptedText;
    await pool.query(
      `INSERT INTO customers (id, name, email, phone, is_demo, cpf_cnpj_encrypted, cpf_cnpj_hash) VALUES ($1, 'Vitória Exemplo', $2, '31911112222', false, $3, $4)`,
      [crypto.randomUUID(), email, enc, generateHmacHash(CPF_VITIMA, process.env.CPF_CNPJ_HASH_SECRET!)]
    );
    return customerRow(email);
  }

  // ---------------------------------------------------------------------------------------------
  // Consulta e alteração indevidas
  // ---------------------------------------------------------------------------------------------

  it('e-mail de outra pessoa: a resposta não traz nome, telefone, e-mail nem CPF', async () => {
    const email = mail('vitima1');
    await seedVictim(email);
    const r = await publicCustomer({ name: 'Atacante Qualquer', email, cpf_cnpj: CPF_ATACANTE, is_demo: false });
    expect(r.status).toBe(201);
    expect(Object.keys(r.body)).toEqual(['id']);
    const raw = JSON.stringify(r.body);
    expect(raw).not.toContain('31911112222');
    expect(raw).not.toContain('Vitória');
    expect(raw).not.toContain(email);
  });

  it('e-mail de outra pessoa: nome, telefone e CPF do cadastro continuam iguais', async () => {
    const email = mail('vitima2');
    const before = await seedVictim(email);
    const r = await publicCustomer({ name: 'Atacante Qualquer', email, phone: '21999990000', cpf_cnpj: CPF_ATACANTE, is_demo: false });
    expect(r.status).toBe(201);
    const after = await customerRow(email);
    expect(after.name).toBe('Vitória Exemplo');
    expect(after.phone).toBe('31911112222');
    expect(after.cpf_cnpj_encrypted).toBe(before.cpf_cnpj_encrypted);
    expect(decryptData(after.cpf_cnpj_encrypted, process.env.ENCRYPTION_KEY!, 1)).toBe(CPF_VITIMA);
  });

  it('a tentativa fica registrada na auditoria sem nenhum dado pessoal', async () => {
    const email = mail('vitima3');
    const v = await seedVictim(email);
    await publicCustomer({ name: 'Atacante Qualquer', email, phone: '21999990000', cpf_cnpj: CPF_ATACANTE, is_demo: false });
    const logs = await pool.query(
      `SELECT event_type, description, previous_value, new_value FROM audit_logs WHERE event_type = 'CUSTOMER_PUBLIC_UPDATE_IGNORED' AND new_value = $1`,
      [v.id]
    );
    expect(logs.rows.length).toBe(1);
    const txt = JSON.stringify(logs.rows[0]);
    expect(txt).toContain('nome');
    expect(txt).toContain('telefone');
    expect(txt).toContain('cpf');
    for (const pii of ['Atacante', '21999990000', CPF_ATACANTE, email, 'Vitória', '31911112222']) expect(txt).not.toContain(pii);
  });

  it('não revela se o cadastro existe: mesmo status e mesmo formato para e-mail novo e e-mail existente', async () => {
    const existing = mail('vitima4');
    await seedVictim(existing);
    const a = await publicCustomer({ name: 'Pessoa Nova', email: mail('novo4'), cpf_cnpj: CPF_ATACANTE, is_demo: false });
    const b = await publicCustomer({ name: 'Pessoa Nova', email: existing, cpf_cnpj: CPF_ATACANTE, is_demo: false });
    expect(a.status).toBe(b.status);
    expect(Object.keys(a.body)).toEqual(Object.keys(b.body));
  });

  it('cabeçalhos simulados (x-user-role) não dão poder de alterar: viram visitante', async () => {
    const email = mail('vitima5');
    await seedVictim(email);
    const r = await publicCustomer(
      { name: 'Atacante Qualquer', email, phone: '21999990000', cpf_cnpj: CPF_ATACANTE, is_demo: false },
      { 'x-user-role': 'ADMIN', 'x-user-id': crypto.randomUUID() }
    );
    expect(r.status).toBe(201);
    expect(Object.keys(r.body)).toEqual(['id']);
    expect((await customerRow(email)).name).toBe('Vitória Exemplo');
  });

  it('token inválido ou de perfil sem permissão também vira visitante (sem alterar e sem quebrar o checkout)', async () => {
    const email = mail('vitima6');
    await seedVictim(email);
    const bad = await publicCustomer({ name: 'Atacante Qualquer', email, cpf_cnpj: CPF_ATACANTE, is_demo: false }, { Authorization: 'Bearer token-falso' });
    expect(bad.status).toBe(201);
    process.env.AUTH_MODE = 'demo'; // token válido, mas de perfil sem permissão (CREATIVE)
    const weak = await publicCustomer({ name: 'Atacante Qualquer', email, cpf_cnpj: CPF_ATACANTE, is_demo: false }, { Authorization: `Bearer ${creativeToken}` });
    expect(weak.status).toBe(201);
    expect(Object.keys(weak.body)).toEqual(['id']);
    expect((await customerRow(email)).name).toBe('Vitória Exemplo');
  });

  it('sem CPF, o visitante continua recusado mesmo mandando cabeçalho de equipe', async () => {
    const r = await publicCustomer({ name: 'Sem Cpf Silva', email: mail('semcpf'), is_demo: false }, { 'x-user-role': 'ADMIN' });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Informe um CPF válido para continuar.');
  });

  // ---------------------------------------------------------------------------------------------
  // Alteração legítima (equipe autenticada) com rastreabilidade
  // ---------------------------------------------------------------------------------------------

  it('administrador autenticado corrige o cadastro e fica registrado quem mudou o quê (sem os valores)', async () => {
    const email = mail('correcao');
    const v = await seedVictim(email);
    // token de teste (HS256) só é aceito fora do modo real; a validação continua no backend
    process.env.AUTH_MODE = 'demo';
    const r = await publicCustomer({ name: 'Vitória Exemplo Souza', email, phone: '31933334444', is_demo: false }, { Authorization: `Bearer ${adminToken}` });
    expect(r.status).toBe(200);
    expect(r.body.name).toBe('Vitória Exemplo Souza');
    const after = await customerRow(email);
    expect(after.name).toBe('Vitória Exemplo Souza');
    expect(after.phone).toBe('31933334444');
    const log = await pool.query(`SELECT user_id, description FROM audit_logs WHERE event_type = 'CUSTOMER_PROFILE_UPDATED' AND new_value = $1`, [v.id]);
    expect(log.rows.length).toBe(1);
    expect(log.rows[0].user_id).toBeTruthy();
    expect(log.rows[0].description).toContain('nome');
    expect(log.rows[0].description).toContain('telefone');
    expect(log.rows[0].description).not.toContain('31933334444');
    expect(log.rows[0].description).not.toContain('Souza');
  });

  it('isolamento: a correção de um cliente não toca em outro, e demo e real seguem separados', async () => {
    const e1 = mail('iso1');
    const e2 = mail('iso2');
    await seedVictim(e1);
    await seedVictim(e2);
    process.env.AUTH_MODE = 'demo';
    await publicCustomer({ name: 'Outro Nome Teste', email: e1, is_demo: false }, { Authorization: `Bearer ${adminToken}` });
    expect((await customerRow(e1)).name).toBe('Outro Nome Teste');
    expect((await customerRow(e2)).name).toBe('Vitória Exemplo');
    process.env.AUTH_MODE = 'real';
    const demo = await publicCustomer({ name: 'Demo Pessoa', email: e2, is_demo: true });
    expect(demo.status).toBe(201);
    expect(demo.body.id).not.toBe((await customerRow(e2)).id);
  });

  // ---------------------------------------------------------------------------------------------
  // Checkout: cliente novo, cliente recorrente, Pix, cartão e entrega
  // ---------------------------------------------------------------------------------------------

  function asaasMocks(opts: { mapped?: string | null; providerCpf?: string | null; lookupStatus?: number } = {}) {
    const createCustomer = vi.spyOn(AsaasPaymentProvider.prototype, 'createCustomer').mockResolvedValue('cus_0164_novo');
    const createPix = vi.spyOn(AsaasPaymentProvider.prototype, 'createPixPayment').mockImplementation(async () => ({
      providerPaymentId: `pay_0164_${crypto.randomUUID().slice(0, 8)}`,
      pixCopyPaste: '000201pix0164',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      status: 'PENDING'
    }) as any);
    const createCard = vi.spyOn(AsaasPaymentProvider.prototype, 'createCardPayment').mockImplementation(async () => ({
      providerPaymentId: `pay_0164_card_${crypto.randomUUID().slice(0, 8)}`,
      installmentId: null,
      invoiceUrl: 'https://sandbox.asaas.com/i/0164',
      dueDate: '2026-12-10',
      status: 'PENDING'
    }) as any);
    spies.push(
      createCustomer,
      createPix,
      createCard,
      vi.spyOn(AsaasPaymentProvider.prototype, 'searchPaymentByExternalReference').mockResolvedValue(null),
      vi.spyOn(AsaasPaymentProvider.prototype, 'searchCardPaymentByExternalReference').mockResolvedValue(null),
      vi.spyOn(AsaasPaymentProvider.prototype, 'searchCustomerByExternalReference').mockImplementation(async (ref: string) =>
        String(ref).startsWith('order:') ? null : (opts.mapped ?? null)
      ),
      vi.spyOn(AsaasPaymentProvider.prototype, 'searchCustomerByEmail').mockResolvedValue((opts as any).byEmail || [])
    );
    const lookup = vi.spyOn(AsaasPaymentProvider.prototype, 'getCustomerCpfCnpj').mockImplementation(async () => {
      if (opts.lookupStatus) {
        const e: any = new Error(`Asaas API error status ${opts.lookupStatus}`);
        e.statusCode = opts.lookupStatus;
        throw e;
      }
      return opts.providerCpf === undefined ? CPF_RECORRENTE : opts.providerCpf;
    });
    spies.push(lookup);
    return { createCustomer, createPix, createCard, lookup };
  }

  async function checkout(email: string, name: string, cpf: string) {
    const c = await publicCustomer({ name, email, phone: '11988887777', cpf_cnpj: cpf, is_demo: false });
    expect(c.status).toBe(201);
    const o = await request(app)
      .post('/api/checkout')
      .send({ offer_id: offerId, customer_id: c.body.id, cpf_cnpj: cpf, buyer_name: name, buyer_phone: '11988887777', quantity: 1, idempotency_key: crypto.randomUUID() });
    expect(o.status).toBe(201);
    return { customerId: c.body.id as string, orderId: o.body.id as string, token: o.body.checkout_token as string, orderBody: o.body };
  }
  const pay = (o: { orderId: string; token: string }, method: 'pix' | 'card') =>
    request(app).post(`/api/checkout/orders/${o.orderId}/${method}`).set('x-checkout-token', o.token).send({ idempotency_key: crypto.randomUUID() });

  it('cliente novo: cadastro, pedido e Pix funcionam como antes', async () => {
    const { createCustomer, createPix } = asaasMocks();
    const email = mail('novo');
    const o = await checkout(email, 'Nova Compradora', CPF_RECORRENTE);
    const r = await pay(o, 'pix');
    expect(r.status).toBe(201);
    expect(r.body.pix_copy_paste).toBe('000201pix0164');
    expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nova Compradora', cpfCnpj: CPF_RECORRENTE }));
    expect(createPix).toHaveBeenCalledTimes(1);
    const row = await customerRow(email);
    expect(row.name).toBe('Nova Compradora');
    expect(row.cpf_cnpj_encrypted).toBeNull(); // CPF apagado depois da cobrança (como antes)
    const map = await pool.query('SELECT provider_customer_id FROM payment_provider_customers WHERE customer_id = $1', [row.id]);
    expect(map.rows.map((r: any) => r.provider_customer_id)).toEqual(['cus_0164_novo']);
  });

  it('a resposta do pedido nunca traz o CPF (nem cifrado)', async () => {
    const o = await checkout(mail('semvazar'), 'Pedido Sem Cpf', CPF_RECORRENTE);
    expect(Object.keys(o.orderBody).some(k => k.includes('cpf'))).toBe(false);
  });

  it('CPF inválido no pedido é recusado com a mensagem de sempre', async () => {
    const c = await publicCustomer({ name: 'Cpf Ruim Silva', email: mail('cpfruim'), cpf_cnpj: CPF_RECORRENTE, is_demo: false });
    const o = await request(app)
      .post('/api/checkout')
      .send({ offer_id: offerId, customer_id: c.body.id, cpf_cnpj: '123.456.789-00', quantity: 1, idempotency_key: crypto.randomUUID() });
    expect(o.status).toBe(400);
    expect(o.body.error).toBe('Informe um CPF válido para continuar.');
  });

  it('cliente recorrente sem cadastro no Asaas: compra com o CPF e o nome do pedido, sem mudar o cadastro e sem vincular, e os dados saem do pedido', async () => {
    const { createCustomer, createPix } = asaasMocks({ mapped: null });
    const email = mail('recorrente');
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Recorrente Antiga', $2, '31955556666', false)`, [crypto.randomUUID(), email]);
    const o = await checkout(email, 'Recorrente Antiga', CPF_RECORRENTE);
    const stored = await pool.query('SELECT checkout_cpf_cnpj_encrypted FROM orders WHERE id = $1', [o.orderId]);
    expect(stored.rows[0].checkout_cpf_cnpj_encrypted).toBeTruthy();
    expect(stored.rows[0].checkout_cpf_cnpj_encrypted).not.toContain(CPF_RECORRENTE);
    const r = await pay(o, 'pix');
    expect(r.status).toBe(201);
    expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({ name: 'Recorrente Antiga', phone: '11988887777', cpfCnpj: CPF_RECORRENTE, externalReference: `order:${o.orderId}` }));
    expect(createPix).toHaveBeenCalledTimes(1);
    const after = await pool.query('SELECT checkout_cpf_cnpj_encrypted, checkout_customer_name, checkout_customer_phone FROM orders WHERE id = $1', [o.orderId]);
    expect(after.rows[0]).toEqual({ checkout_cpf_cnpj_encrypted: null, checkout_customer_name: null, checkout_customer_phone: null });
    const row = await customerRow(email);
    expect(row.name).toBe('Recorrente Antiga');
    expect(row.phone).toBe('31955556666');
    expect(row.cpf_cnpj_encrypted).toBeNull();
    const map = await pool.query('SELECT 1 FROM payment_provider_customers WHERE customer_id = $1', [row.id]);
    expect(map.rows.length).toBe(0);
  });

  it('cliente recorrente já ligado ao Asaas: compra no Pix sem criar outro cliente', async () => {
    const { createCustomer, createPix } = asaasMocks({ mapped: 'cus_0164_antigo' });
    const email = mail('recorrente2');
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Cliente Fiel', $2, '31977778888', false)`, [crypto.randomUUID(), email]);
    const o = await checkout(email, 'Cliente Fiel', CPF_RECORRENTE);
    const r = await pay(o, 'pix');
    expect(r.status).toBe(201);
    expect(createCustomer).not.toHaveBeenCalled();
    expect(createPix).toHaveBeenCalledWith(expect.objectContaining({ providerCustomerId: 'cus_0164_antigo' }));
  });

  it('o CPF do pedido de um terceiro não muda a compra da vítima (cada pedido usa o seu)', async () => {
    const { createCustomer } = asaasMocks({ mapped: null });
    const email = mail('vitima7');
    createCustomer.mockClear();
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Vitória Exemplo', $2, '31911112222', false)`, [crypto.randomUUID(), email]);
    // atacante cria um pedido com o e-mail da vítima e o CPF dele, mas não paga
    await checkout(email, 'Atacante Qualquer', CPF_ATACANTE);
    // a vítima compra com o CPF dela
    const mine = await checkout(email, 'Vitória Exemplo', CPF_VITIMA);
    const r = await pay(mine, 'pix');
    expect(r.status).toBe(201);
    expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({ cpfCnpj: CPF_VITIMA, name: 'Vitória Exemplo' }));
    expect((await customerRow(email)).name).toBe('Vitória Exemplo');
  });

  it('cartão continua funcionando para cliente recorrente', async () => {
    const { createCard } = asaasMocks({ mapped: 'cus_0164_cartao' });
    const email = mail('cartao');
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Cliente Cartao', $2, '31966667777', false)`, [crypto.randomUUID(), email]);
    const o = await checkout(email, 'Cliente Cartao', CPF_RECORRENTE);
    const r = await pay(o, 'card');
    expect(r.status).toBe(201);
    expect(r.body.invoice_url).toBe('https://sandbox.asaas.com/i/0164');
    expect(createCard).toHaveBeenCalledWith(expect.objectContaining({ providerCustomerId: 'cus_0164_cartao' }));
  });

  it('entrega digital: pagamento confirmado libera o PDF do pedido do cliente recorrente', async () => {
    const { createPix } = asaasMocks({ mapped: 'cus_0164_entrega' });
    const email = mail('entrega');
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Cliente Entrega', $2, '31944445555', false)`, [crypto.randomUUID(), email]);
    const o = await checkout(email, 'Cliente Entrega', CPF_RECORRENTE);
    const p = await pay(o, 'pix');
    expect(p.status).toBe(201);
    const providerId = (await createPix.mock.results[0].value).providerPaymentId;
    const localPaymentId = (await pool.query('SELECT id FROM payments WHERE order_id = $1', [o.orderId])).rows[0].id;
    spies.push(vi.spyOn(AsaasPaymentProvider.prototype, 'getPayment').mockResolvedValue({ status: 'RECEIVED', amount: 29.9, netAmount: 28.91 } as any));
    const hook = await request(app)
      .post('/api/webhooks/asaas')
      .set('asaas-access-token', 'test_webhook_secret_token_0164')
      .send({ event: 'PAYMENT_RECEIVED', payment: { id: providerId, externalReference: localPaymentId } });
    expect(hook.status).toBe(200);
    const ord = await pool.query('SELECT status FROM orders WHERE id = $1', [o.orderId]);
    expect(ord.rows[0].status).toBe('PAID');
    const d = await pool.query("SELECT asset_id FROM order_deliveries WHERE order_id = $1 AND status = 'ACTIVE'", [o.orderId]);
    expect(d.rows.map((x: any) => x.asset_id)).toEqual([assetId]);
  });

  it('e-mail de outra pessoa já ligada ao Asaas: a cobrança NÃO usa o cliente dela (nada dela aparece na página de pagamento)', async () => {
    const { createCustomer, createCard, lookup } = asaasMocks({ mapped: 'cus_0164_vitima', providerCpf: CPF_VITIMA });
    const email = mail('vitima8');
    const vid = crypto.randomUUID();
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Vitória Exemplo', $2, '31911112222', false)`, [vid, email]);
    await pool.query(`INSERT INTO payment_provider_customers (customer_id, provider, provider_customer_id, provider_environment, is_demo) VALUES ($1, 'ASAAS', 'cus_0164_vitima', 'SANDBOX', false)`, [vid]);
    const o = await checkout(email, 'Atacante Qualquer', CPF_ATACANTE);
    const r = await pay(o, 'card');
    expect(r.status).toBe(201);
    expect(lookup).toHaveBeenCalledWith('cus_0164_vitima');
    expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({ name: 'Atacante Qualquer', cpfCnpj: CPF_ATACANTE, externalReference: `order:${o.orderId}`, notificationDisabled: true }));
    expect(createCard).toHaveBeenCalledWith(expect.objectContaining({ providerCustomerId: 'cus_0164_novo' }));
    const map = await pool.query('SELECT provider_customer_id FROM payment_provider_customers WHERE customer_id = $1', [vid]);
    expect(map.rows.map((x: any) => x.provider_customer_id)).toEqual(['cus_0164_vitima']);
    expect((await customerRow(email)).name).toBe('Vitória Exemplo');
  });

  it('pedido real sem CPF nenhum não é cobrado (não dá para provar quem compra)', async () => {
    asaasMocks({ mapped: 'cus_0164_x' });
    const email = mail('semcpf2');
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Sem Cpf Antigo', $2, '31900001111', false)`, [crypto.randomUUID(), email]);
    const cid = (await customerRow(email)).id;
    const o = await request(app).post('/api/checkout').send({ offer_id: offerId, customer_id: cid, quantity: 1, idempotency_key: crypto.randomUUID() });
    expect(o.status).toBe(201);
    const r = await pay({ orderId: o.body.id, token: o.body.checkout_token }, 'pix');
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toMatch(/CPF/);
  });

  it('cliente antigo apagado no Asaas: a consulta dá 404 e a compra segue com cliente só desta compra (NORQVA-0163 preservada)', async () => {
    const { createCustomer, createPix } = asaasMocks({ mapped: 'cus_0164_apagado', lookupStatus: 404 });
    const email = mail('apagado');
    await pool.query(`INSERT INTO customers (id, name, email, phone, is_demo) VALUES ($1, 'Cliente Apagado', $2, '31922223333', false)`, [crypto.randomUUID(), email]);
    const o = await checkout(email, 'Cliente Apagado', CPF_RECORRENTE);
    const r = await pay(o, 'pix');
    expect(r.status).toBe(201);
    expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({ externalReference: `order:${o.orderId}` }));
    expect(createPix).toHaveBeenCalledWith(expect.objectContaining({ providerCustomerId: 'cus_0164_novo' }));
  });

  it('LGPD: CPF, nome e telefone de pedido abandonado saem do pedido na varredura depois de 48 h', async () => {
    const o = await checkout(mail('abandono'), 'Pedido Abandonado', CPF_RECORRENTE);
    await pool.query(`UPDATE orders SET created_at = NOW() - INTERVAL '3 days' WHERE id = $1`, [o.orderId]);
    const { runPaymentSweep } = await import('../services/paymentSweepService');
    await runPaymentSweep(pool, { reconcile: async () => null, retryWebhookEvent: async () => null } as any);
    const row = (await pool.query('SELECT checkout_cpf_cnpj_encrypted, checkout_customer_name, checkout_customer_phone FROM orders WHERE id = $1', [o.orderId])).rows[0];
    expect(row).toEqual({ checkout_cpf_cnpj_encrypted: null, checkout_customer_name: null, checkout_customer_phone: null });
  });

  it('bypass fechado: pedido e cobrança SEM CPF não usam o CPF guardado no cadastro da vítima como prova', async () => {
    const { createCustomer, createCard } = asaasMocks({ mapped: null });
    const email = mail('vitima9');
    const v = await seedVictim(email); // cadastro com CPF e hash guardados (ex.: checkout abandonado)
    const c = await publicCustomer({ name: 'Atacante Qualquer', email, cpf_cnpj: CPF_ATACANTE, is_demo: false });
    const o = await request(app).post('/api/checkout').send({ offer_id: offerId, customer_id: c.body.id, quantity: 1, idempotency_key: crypto.randomUUID() });
    expect(o.status).toBe(201);
    const r = await pay({ orderId: o.body.id, token: o.body.checkout_token }, 'card');
    expect(r.status).toBe(400);
    expect(createCustomer).not.toHaveBeenCalled();
    expect(createCard).not.toHaveBeenCalled();
    // o CPF guardado da vítima continua lá, intacto
    expect((await customerRow(email)).cpf_cnpj_encrypted).toBe(v.cpf_cnpj_encrypted);
  });

  it('cliente "só de um pedido" achado pelo e-mail não vira o cliente do cadastro, e a cobrança de outra pessoa não apaga o CPF guardado da vítima', async () => {
    const opts: any = { mapped: null, providerCpf: CPF_VITIMA, byEmail: [{ id: 'cus_0164_scoped_antigo', cpfCnpj: CPF_ATACANTE, name: 'Atacante', externalReference: 'order:qualquer' }] };
    const { createCustomer, createPix } = asaasMocks(opts);
    const email = mail('vitima10');
    const v = await seedVictim(email);
    // a vítima paga com o CPF dela: o cliente "só de um pedido" do atacante é ignorado
    const mine = await checkout(email, 'Vitória Exemplo', CPF_VITIMA);
    const r = await pay(mine, 'pix');
    expect(r.status).toBe(201);
    expect(createPix).not.toHaveBeenCalledWith(expect.objectContaining({ providerCustomerId: 'cus_0164_scoped_antigo' }));
    expect(createCustomer).toHaveBeenCalledWith(expect.objectContaining({ externalReference: v.id, cpfCnpj: CPF_VITIMA }));
    // e um atacante pagando com outro CPF não apaga nada do cadastro
    const email2 = mail('vitima11');
    const v2 = await seedVictim(email2);
    const atk = await checkout(email2, 'Atacante Qualquer', CPF_ATACANTE);
    expect((await pay(atk, 'pix')).status).toBe(201);
    expect((await customerRow(email2)).cpf_cnpj_encrypted).toBe(v2.cpf_cnpj_encrypted);
  });
});
