/**
 * Ligações entre empresas (aba CNPJs): consulta cada CNPJ, padroniza os dados e compara as empresas,
 * da ligação mais forte para a mais fraca. Também monta o fluxograma em Mermaid.
 * Usado pela rota POST /api/ligacoes (src/routes/api/ligacoes.ts). Sem cache: as consultas são esporádicas.
 */
import {
  chaveEndereco,
  chaveRua,
  cnpjValido,
  deBrasilApi,
  deCnpja,
  formatarCnpj,
  limparCnpj,
  normalizarTexto,
  nucleoNome,
  similaridadeNomes,
  LIMITE_SIMILARIDADE,
  type Empresa,
} from "@/lib/cnpj";

export const MAX_CNPJS = 20;

export type Forca = "forte" | "media" | "fraca";
export type TipoLigacao =
  "socio" | "empresa_socia" | "matriz_filial" | "parentesco" | "nomes" | "endereco" | "contato";

export interface Topico {
  tipo: TipoLigacao;
  titulo: string;
  forca: Forca;
  itens: ItemTopico[];
}

/** Uma ocorrência do tópico. empresas: lista abaixo do texto (uma empresa por linha). */
export interface ItemTopico {
  texto: string;
  empresas?: string[];
}

/**
 * Veredito final: "economico" = mesma raiz de CNPJ, sócio em comum ou empresa sócia de outra
 * (ligação comprovada pela Receita); "ligacoes" = empresas unidas por indícios que, somados,
 * passam da nota mínima (endereço, nome, parentesco...); "fracos" = empresas que só têm
 * indícios fracos (ex.: mesmo contador, sobrenome comum). alertas: empresas baixadas/inaptas.
 */
export interface GrupoVeredito {
  tipo: "economico" | "ligacoes" | "fracos";
  empresas: string[];
  motivos: string[];
  alertas?: string[];
}

export interface ResultadoLigacoes {
  mermaid: string;
  topicos: Topico[];
  veredito: GrupoVeredito[];
  semLigacao: { cnpj: string; razao_social: string }[];
  naoConsultados: { cnpj: string; motivo: string }[];
  empresas: Empresa[];
}

export const TOPICOS: { tipo: TipoLigacao; titulo: string; forca: Forca }[] = [
  { tipo: "socio", titulo: "Sócios em comum", forca: "forte" },
  { tipo: "empresa_socia", titulo: "Empresa da lista sócia de outra", forca: "forte" },
  { tipo: "matriz_filial", titulo: "Matriz e filial", forca: "forte" },
  { tipo: "parentesco", titulo: "Possível parentesco entre sócios", forca: "media" },
  { tipo: "nomes", titulo: "Nomes ou e-mails parecidos", forca: "media" },
  { tipo: "endereco", titulo: "Endereço em comum", forca: "media" },
  { tipo: "contato", titulo: "Telefone ou e-mail em comum", forca: "fraca" },
];

/* ---------- Consulta ---------- */

async function baixar(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "analise-credito-castor" },
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/**
 * BrasilAPI (gratuita, sem chave), Minha Receita se ela falhar, e CNPJá aberta (gratuita, sem
 * chave, 5 por minuto). Sem e-mail, busca o e-mail (e o telefone, se faltar) na CNPJá.
 * Normalmente 2 consultas por CNPJ (limite de 50 subrequisições do Worker); o que faltar a
 * tela completa pelo navegador.
 */
export async function consultarEmpresa(cnpj: string): Promise<Empresa | null> {
  const brasil =
    (await baixar(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`)) ??
    (await baixar(`https://minhareceita.org/${cnpj}`));
  const cnpja =
    brasil && deBrasilApi(brasil).email
      ? null
      : await baixar(`https://open.cnpja.com/office/${cnpj}`);
  if (!brasil) return cnpja ? deCnpja(cnpja) : null;
  const e = deBrasilApi(brasil);
  if (!cnpja) return e;
  const extra = deCnpja(cnpja);
  return { ...e, email: e.email || extra.email, telefone: e.telefone || extra.telefone };
}

/** Recebe os CNPJs digitados, consulta (3 de cada vez) e devolve as ligações. */
export async function analisarCnpjs(
  entrada: string[],
  consultar: (cnpj: string) => Promise<Empresa | null> = consultarEmpresa,
): Promise<ResultadoLigacoes> {
  const cnpjs = [...new Set(entrada.map(limparCnpj).filter(Boolean))].slice(0, MAX_CNPJS);
  const naoConsultados: ResultadoLigacoes["naoConsultados"] = [];
  const validos = cnpjs.filter((c) => {
    if (cnpjValido(c)) return true;
    naoConsultados.push({ cnpj: formatarCnpj(c), motivo: "CNPJ inválido" });
    return false;
  });

  const achadas = new Map<string, Empresa>();
  let proximo = 0;
  async function trabalhar() {
    while (proximo < validos.length) {
      const c = validos[proximo++]!;
      const e = await consultar(c).catch(() => null);
      if (e) achadas.set(c, { ...e, cnpj: limparCnpj(e.cnpj) || c });
      else
        naoConsultados.push({
          cnpj: formatarCnpj(c),
          motivo: "Não encontrado ou serviço fora do ar",
        });
    }
  }
  await Promise.all([trabalhar(), trabalhar(), trabalhar()]);

  const empresas = validos.flatMap((c) => (achadas.has(c) ? [achadas.get(c)!] : []));
  return { ...compararEmpresas(empresas), naoConsultados, empresas };
}

/* ---------- Comparação ---------- */

const digitos = (v: string | undefined) => (v ?? "").replace(/\D/g, "");

/** Sócio pessoa jurídica: documento com 14 dígitos (CNPJ completo). */
const cnpjDoSocio = (s: { documento?: string }) => {
  const d = digitos(s.documento);
  return d.length === 14 ? d : "";
};

/** Os 6 dígitos do meio do CPF, que a Receita divulga ("***123456**"). */
export function cpfParcial(documento: string | undefined) {
  const d = digitos(documento);
  if (d.length === 6) return d;
  if (d.length === 11) return d.slice(3, 9);
  return "";
}

/** Chave do sócio: nome + CPF parcial (evita juntar homônimos) ou o CNPJ, se for empresa. */
export function chaveSocio(s: { nome: string; documento?: string }) {
  const cnpj = cnpjDoSocio(s);
  if (cnpj) return `PJ:${cnpj}`;
  return `${normalizarTexto(s.nome)}|${cpfParcial(s.documento)}`;
}

const lista = (s: string) => new Set(s.split(" "));

const NAO_SOBRENOME = lista(
  "DA DE DO DAS DOS E DI DEL VAN VON FILHO FILHA JUNIOR JR NETO NETA SOBRINHO SEGUNDO TERCEIRO",
);
/** Prenomes que aparecem como segundo nome ("ANA FLAVIA", "SERGIO AUGUSTO"): não são sobrenome. */
const PRENOMES = lista(
  "ANA MARIA JOSE JOAO PEDRO PAULO PAULA CARLOS LUIZ LUIS LUIZA LUISA ANTONIO ANTONIA AUGUSTO " +
    "AUGUSTA FLAVIA FLAVIO CLARA LUCIA HELENA CRISTINA APARECIDA EDUARDO EDUARDA HENRIQUE " +
    "FRANCISCO FRANCISCA MIGUEL RAFAEL RAFAELA GABRIEL GABRIELA FELIPE VITOR VICTOR FERNANDO " +
    "FERNANDA ROBERTO ROBERTA RICARDO MARCOS ALBERTO CESAR CAROLINA BEATRIZ JULIA JULIANA " +
    "LUCAS MATEUS MATHEUS GUSTAVO ALEXANDRE TERESA TEREZA REGINA ROSA",
);
/** Sobrenomes muito comuns: sozinhos são indício fraco; só contam se forem o último dos dois. */
const SOBRENOMES_COMUNS = lista(
  "SILVA SANTOS OLIVEIRA SOUZA SOUSA LIMA PEREIRA FERREIRA COSTA RODRIGUES ALVES NASCIMENTO " +
    "GOMES RIBEIRO MARTINS CARVALHO ARAUJO MELO BARBOSA ROCHA DIAS TEIXEIRA FERNANDES MOREIRA " +
    "CARDOSO MENDES NUNES VIEIRA LOPES SOARES MACHADO FREITAS CASTRO CAMPOS MOURA PINTO CORREIA " +
    "CORREA RAMOS MONTEIRO MIRANDA REIS JESUS ANDRADE BATISTA XAVIER PIRES SANTANA GONCALVES " +
    "FARIAS FARIA ALMEIDA",
);
const PJ_NOME =
  /\b(LTDA|S A|SA|EIRELI|ME|EPP|HOLDING|PARTICIPACOES|EMPREENDIMENTOS|COMERCIO|INVESTIMENTOS|AGROPECUARIA|FUNDO|ASSOCIACAO|COOPERATIVA)\b/;

/** Sobrenomes de uma pessoa (sem o primeiro nome, prenomes, partículas e Filho/Júnior). */
export function sobrenomes(nome: string) {
  const n = normalizarTexto(nome);
  if (!n || PJ_NOME.test(n)) return [];
  return n
    .split(" ")
    .slice(1)
    .filter((p) => p.length > 1 && !NAO_SOBRENOME.has(p) && !PRENOMES.has(p));
}

/**
 * Sobrenomes que indicam possível parentesco. Dois ou mais iguais contam sempre; um só conta se
 * for pouco comum ou se for o último sobrenome dos dois.
 */
export function sobrenomesEmComum(a: string, b: string) {
  const sa = sobrenomes(a),
    sb = sobrenomes(b);
  if (!sa.length || !sb.length) return [];
  const comuns = [...new Set(sa.filter((p) => sb.includes(p)))];
  if (comuns.length >= 2) return comuns;
  const ultimoIgual = sa[sa.length - 1] === sb[sb.length - 1] ? sa[sa.length - 1]! : "";
  return comuns.filter((p) => p === ultimoIgual || !SOBRENOMES_COMUNS.has(p));
}

/** Parentesco forte: 2+ sobrenomes iguais ou um sobrenome pouco comum (não SILVA, RODRIGUES...). */
export const parentescoForte = (comuns: string[]) =>
  comuns.length >= 2 || (comuns.length === 1 && !SOBRENOMES_COMUNS.has(comuns[0]!));

const PROVEDORES = lista(
  "GMAIL.COM HOTMAIL.COM OUTLOOK.COM LIVE.COM MSN.COM YAHOO.COM YAHOO.COM.BR BOL.COM.BR " +
    "UOL.COM.BR TERRA.COM.BR ICLOUD.COM IG.COM.BR GLOBO.COM HOTMAIL.COM.BR OUTLOOK.COM.BR " +
    "GLOBOMAIL.COM ME.COM",
);

/** Ligação entre dois e-mails diferentes: mesmo domínio próprio ou parte antes do @ parecida. */
export function emailsParecidos(a: string, b: string) {
  const [ua = "", da = ""] = a.toUpperCase().split("@");
  const [ub = "", db = ""] = b.toUpperCase().split("@");
  if (!ua || !ub || a.toUpperCase() === b.toUpperCase()) return "";
  if (da && da === db && !PROVEDORES.has(da)) return `mesmo domínio @${da.toLowerCase()}`;
  const la = ua.replace(/[^A-Z0-9]/g, ""),
    lb = ub.replace(/[^A-Z0-9]/g, "");
  if (la.length >= 5 && lb.length >= 5 && similaridadeNomes(la, lb) >= 0.8)
    return `${a.toLowerCase()} e ${b.toLowerCase()}`;
  return "";
}

const chavesTelefone = (e: Empresa) =>
  e.telefone
    .split("/")
    .map((t) => t.replace(/\D/g, ""))
    .filter((t) => t.length >= 8);

/** E-mail com cara de escritório de contabilidade. */
const EMAIL_CONTADOR = /CONTAB|CONTADOR|CONSTITU|ESCRITORIO|ASSESSORIA|LEGALIZA|ABERTURA|FISCAL/i;
/** Telefone/e-mail usado por tantos grupos diferentes que provavelmente é do contador. */
export const MIN_GRUPOS_CONTADOR = 4;
/** Diferença máxima de número para "mesma rua" contar (lojas vizinhas). */
export const VIZINHANCA = 100;
/** Nota mínima (soma dos indícios) para juntar empresas num "grupo por ligações". */
export const NOTA_GRUPO = 2;

const inativa = (e: Empresa) => !!e.situacao && e.situacao.toUpperCase() !== "ATIVA";
const numeroDe = (e: Empresa) => (/^\d+$/.test(e.numero.trim()) ? Number(e.numero.trim()) : NaN);

/**
 * Ligação entre duas empresas. peso: 3 = indício forte (mesmo endereço, nome de sócio no nome
 * da outra empresa), 2 = médio (parentesco forte, nome igual), 1 = fraco.
 * motivo: texto curto usado no veredito.
 */
type Aresta = {
  tipo: TipoLigacao;
  de: string;
  para: string;
  rotulo: string;
  peso: number;
  motivo: string;
};

/** Telefone ou e-mail de provável contador: vira um nó próprio no fluxograma. */
type Contador = { rotulo: string; cnpjs: string[] };

/** Agrupa as empresas ligadas entre si (direta ou indiretamente). */
function agrupar(cnpjs: string[], pares: [string, string][]) {
  const pai = new Map(cnpjs.map((c) => [c, c]));
  const raiz = (c: string): string => (pai.get(c) === c ? c : raiz(pai.get(c)!));
  for (const [a, b] of pares) pai.set(raiz(a), raiz(b));
  const grupos = new Map<string, string[]>();
  for (const c of cnpjs) grupos.set(raiz(c), [...(grupos.get(raiz(c)) ?? []), c]);
  return [...grupos.values()];
}

/** Compara as empresas já consultadas. Puro: não faz consultas (fácil de testar). */
export function compararEmpresas(
  empresas: Empresa[],
): Omit<ResultadoLigacoes, "naoConsultados" | "empresas"> {
  const itens = new Map<TipoLigacao, ItemTopico[]>(TOPICOS.map((t) => [t.tipo, []]));
  const add = (t: TipoLigacao, texto: string, lista?: string[]) =>
    itens.get(t)!.push(lista ? { texto, empresas: lista } : { texto });
  const arestas: Aresta[] = [];
  const ligadas = new Set<string>();
  const nome = (e: Empresa) => `${e.razao_social || "Sem razão social"} (${formatarCnpj(e.cnpj)})`;
  const porCnpj = new Map(empresas.map((e) => [e.cnpj, e]));
  const nomeDe = (c: string) => nome(porCnpj.get(c)!);
  const ligar = (a: Aresta) => {
    arestas.push(a);
    ligadas.add(a.de);
    ligadas.add(a.para);
  };
  /** Fortes: [empresa, empresa, motivo] que formam o grupo econômico. */
  const fortes: [string, string, string][] = [];

  // 1. Sócios em comum (nome + CPF parcial)
  const socios = new Map<string, { nome: string; doc: string; vinculos: Map<string, string> }>();
  for (const e of empresas)
    for (const s of e.socios) {
      if (!s.nome) continue;
      const k = chaveSocio(s);
      const g = socios.get(k) ?? {
        nome: s.nome,
        doc: cpfParcial(s.documento),
        vinculos: new Map(),
      };
      if (!g.vinculos.has(e.cnpj)) g.vinculos.set(e.cnpj, s.qualificacao || "Sócio");
      socios.set(k, g);
    }
  const porRazao = new Map(empresas.map((e) => [normalizarTexto(e.razao_social), e]));
  const empresaDaLista = (s: { nome: string; documento?: string }) =>
    porCnpj.get(cnpjDoSocio(s)) ??
    (s.nome.trim() ? porRazao.get(normalizarTexto(s.nome)) : undefined);
  const sociosComuns: { id: string; nome: string; vinculos: Map<string, string> }[] = [];
  for (const [k, g] of socios) {
    // Sócio que é uma das empresas da lista entra no tópico 2, não aqui.
    if (
      g.vinculos.size < 2 ||
      empresaDaLista({ nome: g.nome, documento: k.startsWith("PJ:") ? k.slice(3) : "" })
    )
      continue;
    const doc = k.startsWith("PJ:")
      ? `CNPJ ${formatarCnpj(k.slice(3))}`
      : g.doc
        ? `CPF ***.${g.doc.slice(0, 3)}.${g.doc.slice(3)}-**`
        : "sem CPF informado";
    add(
      "socio",
      `${g.nome} (${doc}) - consta nas empresas:`,
      [...g.vinculos].map(([c, q]) => `${nomeDe(c)} como ${q}`),
    );
    const id = `S${sociosComuns.length}`;
    sociosComuns.push({ id, nome: g.nome, vinculos: g.vinculos });
    const [primeira, ...outras] = [...g.vinculos.keys()];
    for (const c of outras) fortes.push([primeira!, c, `sócio em comum: ${g.nome}`]);
    for (const c of g.vinculos.keys()) ligadas.add(c);
  }

  // 2. Empresa da lista que é sócia de outra (pelo CNPJ do sócio ou pela razão social igual)
  for (const b of empresas)
    for (const s of b.socios) {
      const a = empresaDaLista(s);
      if (!a || a.cnpj === b.cnpj) continue;
      add("empresa_socia", `${nome(a)} é sócia de ${nome(b)} (${s.qualificacao || "Sócia"})`);
      fortes.push([a.cnpj, b.cnpj, "empresa da lista é sócia de outra"]);
      ligar({
        tipo: "empresa_socia",
        de: a.cnpj,
        para: b.cnpj,
        rotulo: "Empresa sócia",
        peso: 3,
        motivo: "empresa sócia",
      });
    }

  // 3. Matriz e filial: mesma raiz (8 primeiros dígitos)
  const raizes = new Map<string, Empresa[]>();
  for (const e of empresas)
    raizes.set(e.cnpj.slice(0, 8), [...(raizes.get(e.cnpj.slice(0, 8)) ?? []), e]);
  for (const grupo of raizes.values()) {
    if (grupo.length < 2) continue;
    const matriz = grupo.find((e) => e.cnpj.slice(8, 12) === "0001") ?? grupo[0]!;
    for (const f of grupo)
      if (f !== matriz) {
        add("matriz_filial", `${nome(matriz)} e ${nome(f)}`);
        fortes.push([matriz.cnpj, f.cnpj, "mesma raiz de CNPJ (matriz e filial)"]);
        ligadas.add(matriz.cnpj);
        ligadas.add(f.cnpj);
      }
  }

  // Grupo econômico de cada empresa: indícios dentro do mesmo grupo não acrescentam nada.
  const cnpjs = empresas.map((e) => e.cnpj);
  const unidades = agrupar(
    cnpjs,
    fortes.map(([a, b]) => [a, b]),
  );
  const unidadeDe = new Map(unidades.flatMap((g, i) => g.map((c) => [c, i])));
  const mesmoGrupo = (a: string, b: string) => unidadeDe.get(a) === unidadeDe.get(b);

  // Telefones e e-mails: os usados por muitos grupos (ou com cara de contabilidade) são do contador.
  const contatos = new Map<string, Set<string>>();
  for (const e of empresas) {
    const chaves = [
      ...chavesTelefone(e).map((t) => `Telefone ${t}`),
      ...(e.email ? [`E-mail ${e.email.toLowerCase()}`] : []),
    ];
    for (const k of new Set(chaves)) contatos.set(k, (contatos.get(k) ?? new Set()).add(e.cnpj));
  }
  const ehContador = (k: string, cs: Set<string>) =>
    new Set([...cs].map((c) => unidadeDe.get(c))).size >= MIN_GRUPOS_CONTADOR ||
    (k.startsWith("E-mail") && EMAIL_CONTADOR.test(k));
  const doContador = new Set(
    [...contatos].filter(([k, cs]) => cs.size > 1 && ehContador(k, cs)).map(([k]) => k),
  );

  // Parentesco e nomes: um item por par de pessoas/nomes (não repete para cada filial).
  const parentescos = new Map<string, { texto: string; empresas: Set<string> }>();
  const nomesItens = new Map<string, { texto: string; empresas: Set<string> }>();
  const juntar = (
    m: Map<string, { texto: string; empresas: Set<string> }>,
    k: string,
    texto: string,
    ...cs: string[]
  ) => {
    const it = m.get(k) ?? { texto, empresas: new Set<string>() };
    cs.forEach((c) => it.empresas.add(c));
    m.set(k, it);
  };

  for (let i = 0; i < empresas.length; i++)
    for (let j = i + 1; j < empresas.length; j++) {
      const a = empresas[i]!,
        b = empresas[j]!;
      const outroGrupo = !mesmoGrupo(a.cnpj, b.cnpj);

      // 4. Parentesco: sobrenomes em comum entre sócios pessoa física diferentes
      if (outroGrupo) {
        const sobs = new Set<string>();
        let forte = false;
        for (const sa of a.socios)
          for (const sb of b.socios) {
            if (cnpjDoSocio(sa) || cnpjDoSocio(sb) || chaveSocio(sa) === chaveSocio(sb)) continue;
            const comuns = sobrenomesEmComum(sa.nome, sb.nome);
            if (!comuns.length) continue;
            const f = parentescoForte(comuns);
            forte ||= f;
            comuns.forEach((c) => sobs.add(c));
            const [x, y] = [sa.nome, sb.nome].sort();
            juntar(
              parentescos,
              `${chaveSocio(sa)}#${chaveSocio(sb)}`.split("#").sort().join("#"),
              `${x} e ${y} (${comuns.join(", ")})${f ? "" : " - sobrenome muito comum, indício fraco"}`,
              a.cnpj,
              b.cnpj,
            );
          }
        if (sobs.size)
          ligar({
            tipo: "parentesco",
            de: a.cnpj,
            para: b.cnpj,
            rotulo: `${forte ? "Parentesco" : "Sobrenome comum"}: ${[...sobs].join(", ")}`,
            peso: forte ? 2 : 1,
            motivo: `${forte ? "parentesco" : "sobrenome comum"} (${[...sobs].join(", ")})`,
          });
      }

      // 5. Nome da empresa igual ao de um sócio da outra, nomes e e-mails parecidos
      if (outroGrupo) {
        let peso = 0;
        const rotulos = new Set<string>();
        for (const [x, y] of [
          [a, b],
          [b, a],
        ] as const)
          for (const n of new Set([x.razao_social, x.nome_fantasia].filter(Boolean))) {
            const nucleo = nucleoNome(n);
            if (nucleo.split(" ").length < 2) continue;
            const s = y.socios.find(
              (s) => !cnpjDoSocio(s) && `${normalizarTexto(s.nome)} `.startsWith(`${nucleo} `),
            );
            if (!s) continue;
            juntar(
              nomesItens,
              `socio#${nucleo}#${chaveSocio(s)}`,
              `Nome "${n}" igual ao do sócio ${s.nome}`,
              x.cnpj,
              y.cnpj,
            );
            peso = 3;
            rotulos.add("Nome de sócio");
          }
        let melhor = { nota: 0, x: "", y: "" };
        for (const x of [a.razao_social, a.nome_fantasia].filter(Boolean))
          for (const y of [b.razao_social, b.nome_fantasia].filter(Boolean)) {
            const nota = similaridadeNomes(x, y);
            if (nota > melhor.nota) melhor = { nota, x, y };
          }
        if (melhor.nota >= LIMITE_SIMILARIDADE) {
          const [x, y] = [melhor.x, melhor.y].sort();
          juntar(
            nomesItens,
            `nome#${nucleoNome(x!)}#${nucleoNome(y!)}`,
            `"${x}" e "${y}" ${Math.round(melhor.nota * 100)}% parecidos`,
            a.cnpj,
            b.cnpj,
          );
          peso = Math.max(peso, melhor.nota >= 0.9 ? 2 : 1);
          rotulos.add(melhor.nota >= 0.9 ? "Mesmo nome" : "Nome parecido");
        }
        const email = a.email && b.email ? emailsParecidos(a.email, b.email) : "";
        if (email) {
          juntar(nomesItens, `email#${email}`, `e-mail: ${email}`, a.cnpj, b.cnpj);
          peso = Math.max(peso, 1);
          rotulos.add("E-mail parecido");
        }
        if (peso)
          ligar({
            tipo: "nomes",
            de: a.cnpj,
            para: b.cnpj,
            rotulo: [...rotulos].join(" + "),
            peso,
            motivo: [...rotulos].join(", ").toLowerCase(),
          });
      }

      // 6. Mesmo endereço, ou mesma rua com números próximos (lojas vizinhas)
      const ka = chaveEndereco(a);
      if (ka && ka === chaveEndereco(b)) {
        const sucessao = inativa(a) !== inativa(b);
        const [velha, nova] = inativa(a) ? [a, b] : [b, a];
        add(
          "endereco",
          `${nome(a)} e ${nome(b)}: ${a.logradouro}, ${a.numero} - ${a.cidade}/${a.uf}` +
            (sucessao
              ? `. ${velha.razao_social} está ${velha.situacao} e ${nova.razao_social} ativa no mesmo local: possível sucessão`
              : ""),
        );
        if (outroGrupo)
          ligar({
            tipo: "endereco",
            de: a.cnpj,
            para: b.cnpj,
            rotulo: sucessao ? "Mesmo endereço (possível sucessão)" : "Mesmo endereço",
            peso: 3,
            motivo: sucessao ? "mesmo endereço, possível sucessão" : "mesmo endereço",
          });
      } else if (
        chaveRua(a) &&
        chaveRua(a) === chaveRua(b) &&
        Math.abs(numeroDe(a) - numeroDe(b)) <= VIZINHANCA
      ) {
        add(
          "endereco",
          `${nome(a)} e ${nome(b)}: vizinhas na mesma rua (${a.logradouro} - ${a.cidade}/${a.uf}), números ${a.numero} e ${b.numero}`,
        );
        if (outroGrupo)
          ligar({
            tipo: "endereco",
            de: a.cnpj,
            para: b.cnpj,
            rotulo: "Vizinhas",
            peso: 1,
            motivo: "vizinhas na mesma rua",
          });
      }

      // 7. Telefone ou e-mail iguais (sem os do contador, que viram um nó próprio)
      const tels = chavesTelefone(a).filter(
        (t) => chavesTelefone(b).includes(t) && !doContador.has(`Telefone ${t}`),
      );
      const mesmoEmail =
        a.email &&
        a.email.toLowerCase() === b.email.toLowerCase() &&
        !doContador.has(`E-mail ${a.email.toLowerCase()}`);
      if (outroGrupo && (tels.length || mesmoEmail))
        ligar({
          tipo: "contato",
          de: a.cnpj,
          para: b.cnpj,
          rotulo:
            tels.length && mesmoEmail ? "Telefone e e-mail" : tels.length ? "Telefone" : "E-mail",
          peso: 1,
          motivo: "mesmo telefone ou e-mail",
        });
    }

  for (const it of parentescos.values()) add("parentesco", it.texto, [...it.empresas].map(nomeDe));
  for (const it of nomesItens.values()) add("nomes", it.texto, [...it.empresas].map(nomeDe));

  // 7. Telefone ou e-mail em comum: um item por telefone/e-mail, com todas as empresas que o usam.
  const contadores: Contador[] = [];
  for (const [k, cs] of contatos)
    if (cs.size > 1) {
      const contador = doContador.has(k);
      add(
        "contato",
        `${k} consta em comum para${contador ? ` ${cs.size} empresas (provável contato do contador, indício fraco)` : ""}:`,
        [...cs].map(nomeDe),
      );
      if (contador) {
        const igual = contadores.find((c) => c.cnpjs.join() === [...cs].join());
        if (igual) igual.rotulo += `<br/>${k}`;
        else contadores.push({ rotulo: k, cnpjs: [...cs] });
        cs.forEach((c) => ligadas.add(c));
      }
    }

  const topicos = TOPICOS.map((t) => ({ ...t, itens: itens.get(t.tipo)! }));
  const semLigacao = empresas
    .filter((e) => !ligadas.has(e.cnpj))
    .map((e) => ({ cnpj: formatarCnpj(e.cnpj), razao_social: e.razao_social }));
  return {
    mermaid: montarMermaid(empresas, sociosComuns, arestas, contadores),
    topicos,
    veredito: montarVeredito(empresas, unidades, fortes, arestas, contadores, nome),
    semLigacao,
  };
}

/* ---------- Veredito ---------- */

/**
 * Grupo econômico: empresas unidas por mesma raiz, sócio em comum ou empresa sócia.
 * Grupo por ligações: grupos/empresas cuja nota de indícios (o maior peso de cada tipo, somados)
 * chega a NOTA_GRUPO. Indícios fracos: empresas soltas que só têm indícios abaixo da nota.
 */
export function montarVeredito(
  empresas: Empresa[],
  unidades: string[][],
  fortes: [string, string, string][],
  arestas: Aresta[],
  contadores: Contador[],
  nome: (e: Empresa) => string,
): GrupoVeredito[] {
  const porCnpj = new Map(empresas.map((e) => [e.cnpj, e]));
  const unidadeDe = new Map(unidades.flatMap((g, i) => g.map((c) => [c, i])));
  const alertas = (g: string[]) =>
    g
      .map((c) => porCnpj.get(c)!)
      .filter(inativa)
      .map((e) => `${nome(e)} está ${e.situacao}`);
  const apelido = (u: number) => porCnpj.get(unidades[u]![0]!)!.razao_social || "Sem razão social";

  const veredito: GrupoVeredito[] = [];
  for (const g of unidades)
    if (g.length > 1)
      veredito.push({
        tipo: "economico",
        empresas: g.map((c) => nome(porCnpj.get(c)!)),
        motivos: [...new Set(fortes.filter(([a]) => g.includes(a)).map(([, , m]) => m))],
        alertas: alertas(g),
      });

  // Nota entre dois grupos: o maior peso de cada tipo de indício, somados.
  const notas = new Map<string, { u: [number, number]; porTipo: Map<TipoLigacao, Aresta> }>();
  for (const a of arestas) {
    const ua = unidadeDe.get(a.de)!,
      ub = unidadeDe.get(a.para)!;
    if (ua === ub) continue;
    const u: [number, number] = ua < ub ? [ua, ub] : [ub, ua];
    const n = notas.get(u.join()) ?? { u, porTipo: new Map() };
    if ((n.porTipo.get(a.tipo)?.peso ?? 0) < a.peso) n.porTipo.set(a.tipo, a);
    notas.set(u.join(), n);
  }
  const nota = (n: { porTipo: Map<TipoLigacao, Aresta> }) =>
    [...n.porTipo.values()].reduce((s, a) => s + a.peso, 0);
  const motivosDe = (n: { porTipo: Map<TipoLigacao, Aresta> }) =>
    [...n.porTipo.values()].sort((x, y) => y.peso - x.peso).map((a) => a.motivo);
  const fortesPares = [...notas.values()].filter((n) => nota(n) >= NOTA_GRUPO);

  const indices = unidades.map((_, i) => String(i));
  const emGrupo = new Set<number>();
  for (const g of agrupar(
    indices,
    fortesPares.map((n) => [String(n.u[0]), String(n.u[1])]),
  )) {
    if (g.length < 2) continue;
    const us = g.map(Number);
    us.forEach((u) => emGrupo.add(u));
    const cs = us.flatMap((u) => unidades[u]!);
    veredito.push({
      tipo: "ligacoes",
      empresas: cs.map((c) => nome(porCnpj.get(c)!)),
      motivos: fortesPares
        .filter((n) => us.includes(n.u[0]))
        .map((n) => `${apelido(n.u[0])} × ${apelido(n.u[1])}: ${motivosDe(n).join(", ")}`),
      alertas: alertas(cs),
    });
  }

  // Empresas soltas que só têm indícios fracos (ou só o contador em comum).
  const fracos = new Map<number, Set<string>>();
  const anotar = (u: number, m: string) => {
    if (emGrupo.has(u) || unidades[u]!.length > 1) return;
    fracos.set(u, (fracos.get(u) ?? new Set()).add(m));
  };
  for (const n of notas.values())
    if (nota(n) < NOTA_GRUPO)
      for (const m of motivosDe(n)) {
        anotar(n.u[0], m);
        anotar(n.u[1], m);
      }
  for (const c of contadores)
    for (const cnpj of c.cnpjs) anotar(unidadeDe.get(cnpj)!, "mesmo contador (telefone ou e-mail)");
  if (fracos.size) {
    const cs = [...fracos.keys()].flatMap((u) => unidades[u]!);
    veredito.push({
      tipo: "fracos",
      empresas: cs.map((c) => nome(porCnpj.get(c)!)),
      motivos: [...new Set([...fracos.values()].flatMap((s) => [...s]))],
      alertas: alertas(cs),
    });
  }
  return veredito;
}

/* ---------- Fluxograma (Mermaid) ---------- */

/** Texto seguro dentro de aspas no Mermaid. */
const rotulo = (s: string) =>
  s.replace(/"/g, "'").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();

const ESTILO_GROSSA = "stroke-width:3px";
/** Linha entre empresas conforme o peso do indício mais forte entre elas. */
const ESTILO_PESO = (peso: number) =>
  peso >= 3
    ? "stroke-width:2.5px,stroke:#b45309"
    : peso === 2
      ? "stroke-width:1.5px"
      : "stroke-width:1px,stroke:#94a3b8,stroke-dasharray:6 4";
const ESTILO_CONTADOR = "stroke-width:1px,stroke:#cbd5e1,stroke-dasharray:2 3";

/**
 * Uma caixa por raiz de CNPJ (matriz e filiais juntas), uma linha por par de caixas com todos os
 * motivos no rótulo, e o telefone/e-mail do contador como nó próprio (em vez de ligar todas com
 * todas).
 */
export function montarMermaid(
  empresas: Empresa[],
  sociosComuns: { id: string; nome: string; vinculos: Map<string, string> }[],
  arestas: Aresta[],
  contadores: Contador[] = [],
) {
  const raizes = [...new Set(empresas.map((e) => e.cnpj.slice(0, 8)))];
  const id = (cnpj: string) => `E${raizes.indexOf(cnpj.slice(0, 8))}`;
  const linhas = [
    "flowchart LR",
    "  classDef empresa fill:#ffffff,stroke:#334155,stroke-width:1px,color:#0f172a",
    "  classDef inativa fill:#fef2f2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d",
    "  classDef socio fill:#fef9c3,stroke:#a16207,stroke-width:1px,color:#422006",
    "  classDef contador fill:#f1f5f9,stroke:#94a3b8,stroke-width:1px,color:#475569",
  ];
  for (const r of raizes) {
    const grupo = empresas
      .filter((e) => e.cnpj.startsWith(r))
      .sort((x, y) => x.cnpj.localeCompare(y.cnpj));
    const cnpjs = grupo.map(
      (e) => `${formatarCnpj(e.cnpj)}${inativa(e) ? ` ${rotulo(e.situacao)}` : ""}`,
    );
    const texto = [rotulo(grupo[0]!.razao_social || "Sem razão social"), ...cnpjs].join("<br/>");
    linhas.push(`  ${id(r)}["${texto}"]:::${grupo.every(inativa) ? "inativa" : "empresa"}`);
  }
  for (const s of sociosComuns) linhas.push(`  ${s.id}(("${rotulo(s.nome)}")):::socio`);
  contadores.forEach((c, i) =>
    linhas.push(
      `  C${i}(["${c.rotulo
        .split("<br/>")
        // "@" colado vira link no Mermaid e quebra o texto.
        .map((r) => rotulo(r).replace("@", " @ "))
        .join("<br/>")}<br/>provável contador"]):::contador`,
    ),
  );

  const estilos: string[] = [];
  let n = 0;
  for (const s of sociosComuns) {
    const cargos = new Map<string, string>();
    for (const [cnpj, cargo] of s.vinculos) if (!cargos.has(id(cnpj))) cargos.set(id(cnpj), cargo);
    for (const [no, cargo] of cargos) {
      linhas.push(`  ${s.id} ==>|"${rotulo(cargo)}"| ${no}`);
      estilos.push(`  linkStyle ${n++} ${ESTILO_GROSSA}`);
    }
  }
  // Uma linha por par de caixas, juntando os motivos.
  const pares = new Map<string, { de: string; para: string; rotulos: Set<string>; peso: number }>();
  for (const a of arestas) {
    const [x, y] = [id(a.de), id(a.para)].sort();
    if (x === y) continue;
    if (a.tipo === "empresa_socia") {
      linhas.push(`  ${id(a.de)} ==>|"Empresa sócia"| ${id(a.para)}`);
      estilos.push(`  linkStyle ${n++} ${ESTILO_GROSSA}`);
      continue;
    }
    const p = pares.get(`${x}-${y}`) ?? { de: x!, para: y!, rotulos: new Set(), peso: 0 };
    p.rotulos.add(a.rotulo);
    p.peso = Math.max(p.peso, a.peso);
    pares.set(`${x}-${y}`, p);
  }
  for (const p of pares.values()) {
    linhas.push(`  ${p.de} ---|"${rotulo([...p.rotulos].join(" + "))}"| ${p.para}`);
    estilos.push(`  linkStyle ${n++} ${ESTILO_PESO(p.peso)}`);
  }
  contadores.forEach((c, i) => {
    for (const no of new Set(c.cnpjs.map(id))) {
      linhas.push(`  C${i} -.- ${no}`);
      estilos.push(`  linkStyle ${n++} ${ESTILO_CONTADOR}`);
    }
  });
  return [...linhas, ...estilos].join("\n");
}
