import { db } from "@/lib/db";

/** Dados de uma empresa no formato usado pelas abas CNPJs e Informações comerciais. */
export interface Empresa {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string;
  situacao: string;
  data_situacao: string | null;
  fundacao: string | null;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
  telefone: string;
  email: string;
  capital_social: number | null;
  simples: boolean | null;
  mei: boolean | null;
  natureza_juridica: string;
  porte: string;
  cnae_principal: string;
  cnaes_secundarios: string[];
  socios: { nome: string; qualificacao: string }[];
  fonte: "BrasilAPI" | "CNPJá";
}

const CACHE_DIAS = 7;

export const limparCnpj = (v: string) => v.replace(/\D/g, "");

export function formatarCnpj(v: string) {
  const d = limparCnpj(v);
  if (d.length !== 14) return v;
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

/** Confere os dois dígitos verificadores do CNPJ. */
export function cnpjValido(v: string) {
  const d = limparCnpj(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digito = (base: string) => {
    let soma = 0;
    let peso = base.length - 7;
    for (const c of base) {
      soma += Number(c) * peso--;
      if (peso < 2) peso = 9;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = digito(d.slice(0, 12));
  const d2 = digito(d.slice(0, 12) + d1);
  return d.endsWith(`${d1}${d2}`);
}

const texto = (v: unknown) => (v == null ? "" : String(v).trim());

function telefoneBrasilApi(v: unknown) {
  const d = texto(v).replace(/\D/g, "");
  if (d.length < 10) return d;
  return `(${d.slice(0, 2)}) ${d.slice(2)}`;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function deBrasilApi(r: any): Empresa {
  const tipo = texto(r.descricao_tipo_de_logradouro);
  const logradouro = texto(r.logradouro);
  return {
    cnpj: limparCnpj(texto(r.cnpj)),
    razao_social: texto(r.razao_social),
    nome_fantasia: texto(r.nome_fantasia),
    situacao: texto(r.descricao_situacao_cadastral),
    data_situacao: r.data_situacao_cadastral || null,
    fundacao: r.data_inicio_atividade || null,
    logradouro:
      tipo && !logradouro.toUpperCase().startsWith(tipo.toUpperCase())
        ? `${tipo} ${logradouro}`
        : logradouro,
    numero: texto(r.numero),
    complemento: texto(r.complemento),
    bairro: texto(r.bairro),
    cidade: texto(r.municipio),
    uf: texto(r.uf),
    cep: texto(r.cep).replace(/^(\d{5})(\d{3})$/, "$1-$2"),
    telefone: [r.ddd_telefone_1, r.ddd_telefone_2]
      .map(telefoneBrasilApi)
      .filter(Boolean)
      .join(" / "),
    email: texto(r.email).toLowerCase(),
    capital_social: r.capital_social == null ? null : Number(r.capital_social),
    simples: r.opcao_pelo_simples ?? null,
    mei: r.opcao_pelo_mei ?? null,
    natureza_juridica: texto(r.natureza_juridica),
    porte: texto(r.porte),
    cnae_principal: r.cnae_fiscal ? `${r.cnae_fiscal}: ${texto(r.cnae_fiscal_descricao)}` : "",
    cnaes_secundarios: (r.cnaes_secundarios ?? [])
      .filter((c: any) => c?.codigo)
      .map((c: any) => `${c.codigo}: ${texto(c.descricao)}`),
    socios: (r.qsa ?? []).map((s: any) => ({
      nome: texto(s.nome_socio),
      qualificacao: texto(s.qualificacao_socio),
    })),
    fonte: "BrasilAPI",
  };
}

export function deCnpja(r: any): Empresa {
  const a = r.address ?? {};
  const c = r.company ?? {};
  return {
    cnpj: limparCnpj(texto(r.taxId)),
    razao_social: texto(c.name),
    nome_fantasia: texto(r.alias),
    situacao: texto(r.status?.text),
    data_situacao: r.statusDate || null,
    fundacao: r.founded || null,
    logradouro: texto(a.street),
    numero: texto(a.number),
    complemento: texto(a.details),
    bairro: texto(a.district),
    cidade: texto(a.city),
    uf: texto(a.state),
    cep: texto(a.zip).replace(/^(\d{5})(\d{3})$/, "$1-$2"),
    telefone: (r.phones ?? []).map((p: any) => `(${p.area}) ${p.number}`).join(" / "),
    email: texto(r.emails?.[0]?.address).toLowerCase(),
    capital_social: c.equity == null ? null : Number(c.equity),
    simples: c.simples?.optant ?? null,
    mei: c.simei?.optant ?? null,
    natureza_juridica: texto(c.nature?.text),
    porte: texto(c.size?.text),
    cnae_principal: r.mainActivity ? `${r.mainActivity.id}: ${texto(r.mainActivity.text)}` : "",
    cnaes_secundarios: (r.sideActivities ?? []).map((s: any) => `${s.id}: ${texto(s.text)}`),
    socios: (c.members ?? []).map((m: any) => ({
      nome: texto(m.person?.name),
      qualificacao: texto(m.role?.text),
    })),
    fonte: "CNPJá",
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function baixar(url: string): Promise<unknown | null> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
      if (res.status === 404) return null;
    } catch {
      // rede instável: tenta de novo
    }
    if (tentativa === 0) await esperar(5000);
  }
  return null;
}

/**
 * Busca a empresa: usa o que já está salvo em cnpj_consultas se tiver menos de 7 dias;
 * senão consulta a BrasilAPI (e a CNPJá, se a BrasilAPI falhar) e salva.
 * Devolve null quando o CNPJ não é encontrado em nenhuma das duas.
 */
export async function buscarCnpj(cnpj: string, ignorarCache = false): Promise<Empresa | null> {
  const d = limparCnpj(cnpj);
  if (!ignorarCache) {
    const { data } = await db
      .from("cnpj_consultas")
      .select("dados, consultado_em")
      .eq("cnpj", d)
      .maybeSingle();
    if (data && Date.now() - new Date(data.consultado_em).getTime() < CACHE_DIAS * 864e5) {
      return data.dados as Empresa;
    }
  }

  let empresa: Empresa | null = null;
  const brasil = await baixar(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
  if (brasil) empresa = deBrasilApi(brasil);
  else {
    const cnpja = await baixar(`https://open.cnpja.com/office/${d}`);
    if (cnpja) empresa = deCnpja(cnpja);
  }
  if (!empresa) return null;

  await db
    .from("cnpj_consultas")
    .upsert({ cnpj: d, dados: empresa, consultado_em: new Date().toISOString() });
  return empresa;
}

/* ---------- Comparação entre empresas ---------- */

const ABREVIACOES: Record<string, string> = {
  R: "RUA",
  AV: "AVENIDA",
  ROD: "RODOVIA",
  TV: "TRAVESSA",
  TRAV: "TRAVESSA",
  AL: "ALAMEDA",
  PC: "PRACA",
  PCA: "PRACA",
  EST: "ESTRADA",
  ESTR: "ESTRADA",
  VL: "VILA",
  LGO: "LARGO",
  DR: "DOUTOR",
  PROF: "PROFESSOR",
  STA: "SANTA",
  STO: "SANTO",
  SR: "SENHOR",
};

/** Maiúsculas, sem acentos e pontuação, com abreviações comuns por extenso. */
export function normalizarTexto(v: string) {
  return v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => ABREVIACOES[p] ?? p)
    .join(" ");
}

export function chaveEndereco(e: Empresa) {
  if (!e.logradouro || !e.cidade) return "";
  const numero = e.numero.replace(/\D/g, "") || normalizarTexto(e.numero);
  return `${normalizarTexto(e.logradouro)}|${numero}|${normalizarTexto(e.cidade)}|${e.uf.toUpperCase()}`;
}

const chavesTelefone = (e: Empresa) =>
  e.telefone
    .split("/")
    .map((t) => t.replace(/\D/g, ""))
    .filter((t) => t.length >= 8);

export type CampoComparado = "endereco" | "telefone" | "email" | "socio";

export const NOME_CAMPO: Record<CampoComparado, string> = {
  endereco: "Mesmo endereço",
  telefone: "Mesmo telefone",
  email: "Mesmo e-mail",
  socio: "Mesmo sócio",
};

export interface Coincidencia {
  campo: CampoComparado;
  valor: string;
  cnpjs: string[];
}

/** Lista o que se repete entre CNPJs diferentes: endereço, telefone, e-mail e sócios. */
export function encontrarCoincidencias(empresas: Empresa[]): Coincidencia[] {
  const grupos = new Map<string, { campo: CampoComparado; valor: string; cnpjs: Set<string> }>();
  const add = (campo: CampoComparado, chave: string, valor: string, cnpj: string) => {
    if (!chave) return;
    const k = `${campo}:${chave}`;
    const g = grupos.get(k) ?? { campo, valor, cnpjs: new Set<string>() };
    g.cnpjs.add(cnpj);
    grupos.set(k, g);
  };

  for (const e of empresas) {
    const endereco = [e.logradouro, e.numero].filter(Boolean).join(", ") + ` - ${e.cidade}/${e.uf}`;
    add("endereco", chaveEndereco(e), endereco, e.cnpj);
    for (const t of chavesTelefone(e)) add("telefone", t, t, e.cnpj);
    if (e.email) add("email", e.email.toLowerCase(), e.email.toLowerCase(), e.cnpj);
    for (const s of e.socios) add("socio", normalizarTexto(s.nome), s.nome, e.cnpj);
  }

  return [...grupos.values()]
    .filter((g) => g.cnpjs.size > 1)
    .map((g) => ({ campo: g.campo, valor: g.valor, cnpjs: [...g.cnpjs] }));
}

/** Empresa aberta há menos de 1 ano. */
export function empresaNova(e: Empresa, hoje = new Date()) {
  if (!e.fundacao) return false;
  const umAnoAtras = new Date(hoje);
  umAnoAtras.setFullYear(hoje.getFullYear() - 1);
  return new Date(e.fundacao) > umAnoAtras;
}
