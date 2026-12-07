-- Migration 092 (NORQVA-0164): CPF desta compra guardado no PEDIDO, cifrado, e não no cadastro do cliente.
-- Motivo: o checkout público não pode mais alterar o cadastro de um e-mail que já existe. O CPF de quem compra
-- de novo viaja no pedido (protegido pelo checkout token) e é apagado assim que a cobrança é criada.
-- Só aditiva: duas colunas novas, vazias, sem mexer em dados existentes.

ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_cpf_cnpj_encrypted TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_cpf_cnpj_key_version INTEGER;
