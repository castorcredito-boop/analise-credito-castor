-- =====================================================================
-- Painel (abas Dashboard, CNPJs e Informações comerciais)
-- Pode rodar mais de uma vez sem duplicar nada.
-- Não mexe nas tabelas do Kanban (pedidos, checklist, vendedores...).
-- =====================================================================

-- ---------- DASHBOARD ----------

create table if not exists public.unidades (
  codigo integer primary key,
  nome text not null,
  saldo_inicial_bloqueados integer not null default 0
);

insert into public.unidades (codigo, nome, saldo_inicial_bloqueados) values
  (10, 'Ourinhos', 24),
  (20, 'Sul', 4),
  (30, 'Minas', 7),
  (9,  'Nordeste', 4)
on conflict (codigo) do nothing;

create table if not exists public.lancamentos_dashboard (
  id bigint generated always as identity primary key,
  data date not null,
  quantidade integer not null check (quantidade > 0),
  unidade integer not null references public.unidades(codigo),
  tipo text not null check (tipo in ('Entradas', 'Liberados', 'Cancelados')),
  -- mês/ano em que o lançamento conta na média mensal (normalmente o da data;
  -- a planilha às vezes joga um cancelamento do último dia para o mês seguinte)
  mes integer check (mes between 1 and 12),
  ano integer,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);

-- Se mes/ano vierem vazios, usa o mês/ano da data
create or replace function public.lancamentos_dashboard_mes_padrao()
returns trigger language plpgsql as $$
begin
  new.mes := coalesce(new.mes, extract(month from new.data)::integer);
  new.ano := coalesce(new.ano, extract(year from new.data)::integer);
  return new;
end $$;

drop trigger if exists lancamentos_dashboard_mes_padrao on public.lancamentos_dashboard;
create trigger lancamentos_dashboard_mes_padrao
  before insert or update on public.lancamentos_dashboard
  for each row execute function public.lancamentos_dashboard_mes_padrao();

create index if not exists lancamentos_dashboard_mes_ano_idx
  on public.lancamentos_dashboard (ano, mes);
create index if not exists lancamentos_dashboard_data_idx
  on public.lancamentos_dashboard (data);
create index if not exists lancamentos_dashboard_unidade_tipo_idx
  on public.lancamentos_dashboard (unidade, tipo);

create table if not exists public.feriados (
  data date primary key,
  descricao text not null
);

insert into public.feriados (data, descricao) values
  ('2026-01-01', 'Ano Novo'),
  ('2026-02-16', 'Carnaval'),
  ('2026-02-17', 'Carnaval'),
  ('2026-04-03', 'Sexta-feira Santa'),
  ('2026-04-20', 'Emendar Tiradentes'),
  ('2026-04-21', 'Tiradentes'),
  ('2026-05-01', 'Dia do trabalhador'),
  ('2026-06-04', 'Corpus Christi'),
  ('2026-06-05', 'Emendar Corpus Christi'),
  ('2026-08-06', 'Senhor Bom Jesus'),
  ('2026-09-07', 'Independência do Brasil'),
  ('2026-10-12', 'Nossa Senhora Aparecida'),
  ('2026-11-02', 'Finados'),
  ('2026-11-20', 'Consciência Negra'),
  ('2026-12-25', 'Natal')
on conflict (data) do nothing;

-- Quadro "Pedidos por dia": movimento do dia + bloqueados (saldo acumulado, sem filtro de data)
create or replace function public.dashboard_dia(p_data date)
returns table (
  unidade integer, nome text,
  entradas bigint, liberados bigint, cancelados bigint, bloqueados bigint
)
language sql stable security invoker set search_path = public
as $$
  select
    u.codigo, u.nome,
    coalesce(sum(l.quantidade) filter (where l.data = p_data and l.tipo = 'Entradas'), 0),
    coalesce(sum(l.quantidade) filter (where l.data = p_data and l.tipo = 'Liberados'), 0),
    coalesce(sum(l.quantidade) filter (where l.data = p_data and l.tipo = 'Cancelados'), 0),
    u.saldo_inicial_bloqueados
      + coalesce(sum(case when l.tipo = 'Entradas' then l.quantidade else -l.quantidade end), 0)
  from public.unidades u
  left join public.lancamentos_dashboard l on l.unidade = u.codigo
  group by u.codigo, u.nome, u.saldo_inicial_bloqueados
  order by array_position(array[10, 20, 30, 9], u.codigo);
$$;

-- Dias úteis (seg a sex, sem feriados) do dia 1 do mês até o fim do mês ou até hoje
create or replace function public.dias_uteis_mes(p_mes integer, p_ano integer)
returns integer
language sql stable security invoker set search_path = public
as $$
  select count(*)::integer
  from generate_series(
    make_date(p_ano, p_mes, 1),
    least(
      (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date,
      (now() at time zone 'America/Sao_Paulo')::date
    ),
    interval '1 day'
  ) as d(dia)
  where extract(isodow from d.dia) < 6
    and not exists (select 1 from public.feriados f where f.data = d.dia::date);
$$;

-- Quadro "Média mensal" e gráficos de rosca
create or replace function public.dashboard_mes(p_mes integer, p_ano integer)
returns table (
  unidade integer, nome text,
  entradas bigint, liberados bigint, cancelados bigint,
  dias_uteis integer, media numeric
)
language sql stable security invoker set search_path = public
as $$
  with dias as (select public.dias_uteis_mes(p_mes, p_ano) as n)
  select
    u.codigo, u.nome,
    coalesce(sum(l.quantidade) filter (where l.tipo = 'Entradas'), 0),
    coalesce(sum(l.quantidade) filter (where l.tipo = 'Liberados'), 0),
    coalesce(sum(l.quantidade) filter (where l.tipo = 'Cancelados'), 0),
    dias.n,
    case when dias.n > 0
      then round(coalesce(sum(l.quantidade) filter (where l.tipo = 'Entradas'), 0)::numeric / dias.n, 1)
      else 0 end
  from public.unidades u
  cross join dias
  left join public.lancamentos_dashboard l
    on l.unidade = u.codigo
   and l.mes = p_mes
   and l.ano = p_ano
  group by u.codigo, u.nome, dias.n
  order by array_position(array[10, 20, 30, 9], u.codigo);
$$;

-- ---------- CNPJs E INFORMAÇÕES COMERCIAIS ----------

create table if not exists public.cnpj_consultas (
  cnpj text primary key check (cnpj ~ '^[0-9]{14}$'),
  dados jsonb not null,
  consultado_em timestamptz not null default now(),
  consultado_por uuid default auth.uid()
);

create table if not exists public.fornecedores (
  id bigint generated always as identity primary key,
  nome text not null,
  email text not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.configuracoes (
  chave text primary key,
  valor text not null
);

insert into public.configuracoes (chave, valor) values
  ('email_assunto', 'Solicitação de informações comerciais - {razao_social}'),
  ('email_corpo',
'Prezados, boa tarde.

Solicitamos, por gentileza, as informações comerciais do cliente abaixo:

Razão social: {razao_social}
CNPJ: {cnpj}
Cidade/UF: {cidade}/{uf}

Cliente desde, data e valor da maior compra, data e valor da última compra, limite de crédito, forma de pagamento, pontualidade e valores em aberto.

Desde já agradecemos.

Atenciosamente,
{usuario} - Castor')
on conflict (chave) do nothing;

create table if not exists public.solicitacoes_comerciais (
  id bigint generated always as identity primary key,
  cnpj text not null,
  razao_social text not null,
  cidade text,
  uf text,
  fornecedores text[] not null default '{}',
  usuario uuid default auth.uid(),
  criado_em timestamptz not null default now()
);

-- ---------- REGRAS DE ACESSO (RLS) ----------
-- Qualquer usuário logado lê e grava. Quem não está logado não vê nada.
-- Limitar ações de administrador no banco depende de como o app marca o admin;
-- por enquanto essa trava fica na tela.

alter table public.unidades                enable row level security;
alter table public.lancamentos_dashboard   enable row level security;
alter table public.feriados                enable row level security;
alter table public.cnpj_consultas          enable row level security;
alter table public.fornecedores            enable row level security;
alter table public.configuracoes           enable row level security;
alter table public.solicitacoes_comerciais enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'unidades', 'lancamentos_dashboard', 'feriados', 'cnpj_consultas',
    'fornecedores', 'configuracoes', 'solicitacoes_comerciais'
  ] loop
    execute format('drop policy if exists "logados_tudo" on public.%I', t);
    execute format(
      'create policy "logados_tudo" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

grant select, insert, update, delete on
  public.unidades, public.lancamentos_dashboard, public.feriados, public.cnpj_consultas,
  public.fornecedores, public.configuracoes, public.solicitacoes_comerciais
to authenticated;

grant execute on function
  public.dashboard_dia(date), public.dias_uteis_mes(integer, integer), public.dashboard_mes(integer, integer)
to authenticated;
