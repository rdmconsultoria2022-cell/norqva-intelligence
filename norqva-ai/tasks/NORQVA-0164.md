# NORQVA-0164 (Fase 01-A): dados pessoais de compradores não podem ser lidos nem alterados por quem só sabe o e-mail

**Branch:** `ai/NORQVA-0164-dados-clientes` (a partir da `main` 60bbf09)
**Executor:** Claude · **Revisão:** testes locais (Postgres 16 isolado) + CI + revisão independente · **Merge:** NÃO (aguarda aprovação de publicação)
**Autorização:** Ricardo, 06/12/2026 23h08 ("NORQVA Intelligence 2.0 — Fase 01-A", autorização restrita) · **Risco:** MÉDIO (checkout)
**Ponto de restauração:** branch `backup/pre-fase-01a` = 60bbf09 (main implantada em 10/11/2026)

## Causa (NR-01 da Fase 00)

`POST /api/customers` é público (checkout) e fazia upsert pelo e-mail: `ON CONFLICT (email) DO UPDATE SET name, phone, cpf`
e `RETURNING name, email, phone`. Quem soubesse o e-mail de um comprador recebia o telefone dele e trocava nome,
telefone e CPF. Além disso, "equipe" era decidido pela simples presença de um cabeçalho (`x-user-role`, `authorization`),
o que dispensava o CPF.

## Correção

- Rota: `optionalStaffSession(['ADMIN','OPERATIONS'])` valida a credencial no backend; ausente, inválida ou sem perfil = visitante.
- Visitante (checkout e atendente): e-mail novo cria o cadastro; e-mail existente **não altera nada**; resposta sempre `201 {id}`.
  Campos enviados e ignorados ficam na auditoria (`CUSTOMER_PUBLIC_UPDATE_IGNORED`), só os nomes dos campos.
- Equipe autenticada: cria/corrige como antes, com auditoria (`CUSTOMER_PROFILE_UPDATED`/`CUSTOMER_CREATED_STAFF`, quem e quais campos).
- CPF da compra no pedido (`orders.checkout_cpf_cnpj_encrypted`, migration 092, só aditiva), enviado pelo checkout e pelo
  atendente; a cobrança usa: CPF do pedido > CPF enviado na cobrança (o do cadastro só em pedido de demonstração). Apagado do pedido assim que a cobrança existe.
  Nunca aparece na resposta do pedido.
- Logs de erro do cadastro sem dados pessoais (só o código do erro).

## Cobrança de quem usa um e-mail já cadastrado (revisões 2 e 3)

- Em pedido real, só o CPF DESTA compra (no pedido ou na cobrança) prova quem compra; sem ele, 400.
- O cliente do Asaas ligado ao cadastro só é reaproveitado se o CPF dele no Asaas for o mesmo (`getCustomerCpfCnpj`).
  Senão: cliente do Asaas só desta compra (`order:<id>`, nome/telefone digitados agora, sem e-mails do Asaas,
  idempotente) e nenhum vínculo é gravado ou trocado. Busca por e-mail ignora clientes `order:*`.
- NORQVA-0163 (refazer cliente apagado) só para o dono comprovado.
- Varredura apaga CPF, nome e telefone digitados em pedido com mais de 48 h.
- Teste G19 (sprint3_0) passou a filtrar o próprio log e ordenar (dependia da ordem física da tabela).

## Riscos aceitos

- Quem souber o e-mail E o CPF de um comprador passa na conferência e veria o nome dele na página do cartão do Asaas.
- Se o Asaas responder 404 para cliente apagado, o vínculo de quem já comprou não é refeito (cada compra cria um cliente só do pedido); confirmar no sandbox.
- E-mail novo pré-cadastrado por terceiro: o cadastro fica com o nome/telefone de quem cadastrou primeiro (não revela nada; a cobrança usa o CPF de quem compra).
- Telefone novo de quem compra de novo não atualiza o cadastro (lembrete "Pagamentos não concluídos" usa o antigo).

## Fora do escopo (Fase 01-A)

CAPI, agregações financeiras, webhooks, Experiment Guard, campanhas, Fábrica. Achados novos documentados no relatório.

## Testes

`tests/norqva_0164_customer_privacy.test.ts` (23) + suíte completa do backend (154 arquivos) + frontend (111 arquivos).
