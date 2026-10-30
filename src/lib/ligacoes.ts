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
 * (ligação comprovada pela Receita); "ligacoes" = empresas unidas só por indícios
 * (sobrenome, nome parecido, endereço, telefone ou e-mail).
 */
export interface GrupoVeredito {
  tipo: "economico" | "ligacoes";
  empresas: string[];
  motivos: string[];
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

const NAO_SOBRENOME = new Set([
  "DA",
  "DE",
  "DO",
  "DAS",
  "DOS",
  "E",
  "DI",
  "DEL",
  "VAN",
  "VON",
  "FILHO",
  "FILHA",
  "JUNIOR",
  "JR",
  "NETO",
  "NETA",
  "SOBRINHO",
  "SEGUNDO",
  "TERCEIRO",
]);
/** Sobrenomes muito comuns: só contam como parentesco se forem o último sobrenome dos dois. */
const SOBRENOMES_COMUNS = new Set([
  "SILVA",
  "SANTOS",
  "OLIVEIRA",
  "SOUZA",
  "SOUSA",
  "LIMA",
  "PEREIRA",
  "FERREIRA",
  "COSTA",
  "RODRIGUES",
  "ALVES",
  "NASCIMENTO",
  "GOMES",
  "RIBEIRO",
  "MARTINS",
  "CARVALHO",
  "ARAUJO",
  "MELO",
  "BARBOSA",
  "ROCHA",
  "DIAS",
  "TEIXEIRA",
  "FERNANDES",
  "MOREIRA",
  "CARDOSO",
]);
const PJ_NOME =
  /\b(LTDA|S A|SA|EIRELI|ME|EPP|HOLDING|PARTICIPACOES|EMPREENDIMENTOS|COMERCIO|INVESTIMENTOS|AGROPECUARIA|FUNDO|ASSOCIACAO|COOPERATIVA)\b/;

/** Sobrenomes de uma pessoa (sem o primeiro nome, partículas e Filho/Júnior). O último vem por último. */
export function sobrenomes(nome: string) {
  const n = normalizarTexto(nome);
  if (!n || PJ_NOME.test(n)) return [];
  return n
    .split(" ")
    .slice(1)
    .filter((p) => p.length > 1 && !NAO_SOBRENOME.has(p));
}

/** Sobrenomes que indicam possível parentesco entre duas pessoas. */
export function sobrenomesEmComum(a: string, b: string) {
  const sa = sobrenomes(a),
    sb = sobrenomes(b);
  if (!sa.length || !sb.length) return [];
  const ultimoIgual = sa[sa.length - 1] === sb[sb.length - 1] ? sa[sa.length - 1]! : "";
  const comuns = sa.filter(
    (p) => sb.includes(p) && (p === ultimoIgual || !SOBRENOMES_COMUNS.has(p)),
  );
  return [...new Set(comuns)];
}

const PROVEDORES = new Set([
  "GMAIL.COM",
  "HOTMAIL.COM",
  "OUTLOOK.COM",
  "LIVE.COM",
  "MSN.COM",
  "YAHOO.COM",
  "YAHOO.COM.BR",
  "BOL.COM.BR",
  "UOL.COM.BR",
  "TERRA.COM.BR",
  "ICLOUD.COM",
  "IG.COM.BR",
  "GLOBO.COM",
  "HOTMAIL.COM.BR",
  "OUTLOOK.COM.BR",
  "GLOBOMAIL.COM",
  "ME.COM",
]);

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

type Aresta = {
  tipo: TipoLigacao;
  de: string;
  para: string;
  rotulo: string;
  estilo: "grossa" | "normal" | "tracejada" | "pontilhada";
};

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
  const ligar = (a: Aresta) => {
    arestas.push(a);
    ligadas.add(a.de);
    ligadas.add(a.para);
  };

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
      [...g.vinculos].map(([c, q]) => `${nome(porCnpj.get(c)!)} como ${q}`),
    );
    const id = `S${sociosComuns.length}`;
    sociosComuns.push({ id, nome: g.nome, vinculos: g.vinculos });
    for (const c of g.vinculos.keys()) ligadas.add(c);
  }

  // 2. Empresa da lista que é sócia de outra (pelo CNPJ do sócio ou pela razão social igual)
  for (const b of empresas)
    for (const s of b.socios) {
      const a = empresaDaLista(s);
      if (!a || a.cnpj === b.cnpj) continue;
      add("empresa_socia", `${nome(a)} é sócia de ${nome(b)} (${s.qualificacao || "Sócia"})`);
      ligar({
        tipo: "empresa_socia",
        de: a.cnpj,
        para: b.cnpj,
        rotulo: "Empresa sócia",
        estilo: "grossa",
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
        ligar({
          tipo: "matriz_filial",
          de: matriz.cnpj,
          para: f.cnpj,
          rotulo: "Matriz e filial",
          estilo: "grossa",
        });
      }
  }

  // Pares de empresas para as ligações média e fraca
  for (let i = 0; i < empresas.length; i++)
    for (let j = i + 1; j < empresas.length; j++) {
      const a = empresas[i]!,
        b = empresas[j]!;

      // 4. Parentesco: sobrenomes em comum entre sócios pessoa física diferentes
      const parentes: string[] = [];
      const sobs = new Set<string>();
      for (const sa of a.socios)
        for (const sb of b.socios) {
          if (cnpjDoSocio(sa) || cnpjDoSocio(sb) || chaveSocio(sa) === chaveSocio(sb)) continue;
          const comuns = sobrenomesEmComum(sa.nome, sb.nome);
          if (!comuns.length) continue;
          comuns.forEach((c) => sobs.add(c));
          parentes.push(`${sa.nome} e ${sb.nome} (${comuns.join(", ")})`);
        }
      if (parentes.length) {
        add("parentesco", `${nome(a)} × ${nome(b)}: ${parentes.join("; ")}`);
        ligar({
          tipo: "parentesco",
          de: a.cnpj,
          para: b.cnpj,
          rotulo: `Parentesco: ${[...sobs].join(", ")}`,
          estilo: "normal",
        });
      }

      // 5. Razão social, nome fantasia e e-mail parecidos
      const parecidos: string[] = [];
      let melhor = { nota: 0, x: "", y: "" };
      for (const x of [a.razao_social, a.nome_fantasia].filter(Boolean))
        for (const y of [b.razao_social, b.nome_fantasia].filter(Boolean)) {
          const nota = similaridadeNomes(x, y);
          if (nota > melhor.nota) melhor = { nota, x, y };
        }
      const mesmaRaiz = a.cnpj.slice(0, 8) === b.cnpj.slice(0, 8);
      if (melhor.nota >= LIMITE_SIMILARIDADE && !mesmaRaiz)
        parecidos.push(`"${melhor.x}" e "${melhor.y}" ${Math.round(melhor.nota * 100)}% parecidos`);
      const email = a.email && b.email ? emailsParecidos(a.email, b.email) : "";
      if (email) parecidos.push(`e-mail: ${email}`);
      if (parecidos.length) {
        add("nomes", `${nome(a)} × ${nome(b)}: ${parecidos.join("; ")}`);
        ligar({
          tipo: "nomes",
          de: a.cnpj,
          para: b.cnpj,
          rotulo:
            melhor.nota >= LIMITE_SIMILARIDADE && !mesmaRaiz ? "Nome parecido" : "E-mail parecido",
          estilo: "normal",
        });
      }

      // 6. Endereço em comum (mesmo número) ou mesma rua na mesma cidade
      const ka = chaveEndereco(a);
      if (ka && ka === chaveEndereco(b)) {
        add(
          "endereco",
          `${nome(a)} e ${nome(b)}: ${a.logradouro}, ${a.numero} - ${a.cidade}/${a.uf}`,
        );
        ligar({
          tipo: "endereco",
          de: a.cnpj,
          para: b.cnpj,
          rotulo: "Mesmo endereço",
          estilo: "tracejada",
        });
      } else if (chaveRua(a) && chaveRua(a) === chaveRua(b)) {
        add(
          "endereco",
          `${nome(a)} e ${nome(b)}: mesma rua (${a.logradouro} - ${a.cidade}/${a.uf}), números ${a.numero || "s/n"} e ${b.numero || "s/n"}`,
        );
        ligar({
          tipo: "endereco",
          de: a.cnpj,
          para: b.cnpj,
          rotulo: "Mesma rua",
          estilo: "tracejada",
        });
      }

      // 7. Telefone ou e-mail iguais
      const tels = chavesTelefone(a).filter((t) => chavesTelefone(b).includes(t));
      const mesmoEmail =
        a.email && a.email.toLowerCase() === b.email.toLowerCase() ? a.email.toLowerCase() : "";
      if (tels.length || mesmoEmail) {
        ligar({
          tipo: "contato",
          de: a.cnpj,
          para: b.cnpj,
          rotulo:
            tels.length && mesmoEmail ? "Telefone e e-mail" : tels.length ? "Telefone" : "E-mail",
          estilo: "pontilhada",
        });
      }
    }

  // 7. Telefone ou e-mail em comum: um item por telefone/e-mail, com todas as empresas que o usam.
  const contatos = new Map<string, Set<string>>();
  for (const e of empresas) {
    const chaves = [
      ...chavesTelefone(e).map((t) => `Telefone ${t}`),
      ...(e.email ? [`E-mail ${e.email.toLowerCase()}`] : []),
    ];
    for (const k of new Set(chaves)) contatos.set(k, (contatos.get(k) ?? new Set()).add(e.cnpj));
  }
  for (const [k, cnpjs] of contatos)
    if (cnpjs.size > 1)
      add(
        "contato",
        `${k} consta em comum para:`,
        [...cnpjs].map((c) => nome(porCnpj.get(c)!)),
      );

  const topicos = TOPICOS.map((t) => ({ ...t, itens: itens.get(t.tipo)! }));
  const semLigacao = empresas
    .filter((e) => !ligadas.has(e.cnpj))
    .map((e) => ({ cnpj: formatarCnpj(e.cnpj), razao_social: e.razao_social }));
  return {
    mermaid: montarMermaid(empresas, sociosComuns, arestas),
    topicos,
    veredito: montarVeredito(empresas, sociosComuns, arestas, nome),
    semLigacao,
  };
}

/* ---------- Veredito ---------- */

const MOTIVO_INDICIO: Partial<Record<TipoLigacao, string>> = {
  parentesco: "sobrenome em comum entre sócios",
  nomes: "nome ou e-mail parecido",
  endereco: "endereço em comum",
  contato: "telefone ou e-mail em comum",
};

/** Agrupa as empresas ligadas entre si (direta ou indiretamente). */
function agrupar(cnpjs: string[], pares: [string, string][]) {
  const pai = new Map(cnpjs.map((c) => [c, c]));
  const raiz = (c: string): string => (pai.get(c) === c ? c : raiz(pai.get(c)!));
  for (const [a, b] of pares) pai.set(raiz(a), raiz(b));
  const grupos = new Map<string, string[]>();
  for (const c of cnpjs) grupos.set(raiz(c), [...(grupos.get(raiz(c)) ?? []), c]);
  return [...grupos.values()];
}

/**
 * Grupo econômico: empresas unidas por mesma raiz, sócio em comum ou empresa sócia.
 * Grupo por ligações: empresas unidas só por indícios, ou que juntam grupos econômicos diferentes.
 */
export function montarVeredito(
  empresas: Empresa[],
  sociosComuns: { nome: string; vinculos: Map<string, string> }[],
  arestas: Aresta[],
  nome: (e: Empresa) => string,
): GrupoVeredito[] {
  const cnpjs = empresas.map((e) => e.cnpj);
  const porCnpj = new Map(empresas.map((e) => [e.cnpj, e]));
  const fortes: [string, string, string][] = [];
  for (const s of sociosComuns) {
    const [primeira, ...outras] = [...s.vinculos.keys()];
    for (const c of outras) fortes.push([primeira!, c, `sócio em comum: ${s.nome}`]);
  }
  for (const a of arestas)
    if (a.tipo === "matriz_filial")
      fortes.push([a.de, a.para, "mesma raiz de CNPJ (matriz e filial)"]);
    else if (a.tipo === "empresa_socia")
      fortes.push([a.de, a.para, "empresa da lista é sócia de outra"]);
  const fracas = arestas.filter((a) => MOTIVO_INDICIO[a.tipo]);

  const economicos = agrupar(
    cnpjs,
    fortes.map(([a, b]) => [a, b]),
  ).filter((g) => g.length > 1);
  const grupoDe = new Map(economicos.flatMap((g, i) => g.map((c) => [c, i])));
  const motivosEntre = (g: string[], lista: [string, string, string][]) => [
    ...new Set(lista.filter(([a]) => g.includes(a)).map(([, , m]) => m)),
  ];

  const veredito: GrupoVeredito[] = economicos.map((g) => ({
    tipo: "economico",
    empresas: g.map((c) => nome(porCnpj.get(c)!)),
    motivos: motivosEntre(g, fortes),
  }));

  // Indícios que ligam empresas de fora de um mesmo grupo econômico.
  const entreGrupos = fracas.filter((a) => {
    const ga = grupoDe.get(a.de),
      gb = grupoDe.get(a.para);
    return ga === undefined || ga !== gb;
  });
  for (const g of agrupar(cnpjs, [
    ...fortes.map(([a, b]) => [a, b] as [string, string]),
    ...entreGrupos.map((a) => [a.de, a.para] as [string, string]),
  ])) {
    const indicios = entreGrupos.filter((a) => g.includes(a.de));
    if (!indicios.length) continue;
    veredito.push({
      tipo: "ligacoes",
      empresas: g.map((c) => nome(porCnpj.get(c)!)),
      motivos: [...new Set(indicios.map((a) => MOTIVO_INDICIO[a.tipo]!))],
    });
  }
  return veredito;
}

/* ---------- Fluxograma (Mermaid) ---------- */

/** Texto seguro dentro de aspas no Mermaid. */
const rotulo = (s: string) =>
  s.replace(/"/g, "'").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();

const ESTILOS: Record<Aresta["estilo"], string> = {
  grossa: "stroke-width:3px",
  normal: "stroke-width:1.5px",
  tracejada: "stroke-width:1.5px,stroke-dasharray:8 4",
  pontilhada: "stroke-width:1.5px,stroke-dasharray:2 3",
};

export function montarMermaid(
  empresas: Empresa[],
  sociosComuns: { id: string; nome: string; vinculos: Map<string, string> }[],
  arestas: Aresta[],
) {
  const id = new Map(empresas.map((e, i) => [e.cnpj, `E${i}`]));
  const linhas = [
    "flowchart LR",
    "  classDef empresa fill:#ffffff,stroke:#334155,stroke-width:1px,color:#0f172a",
    "  classDef inativa fill:#fef2f2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d",
    "  classDef socio fill:#fef9c3,stroke:#a16207,stroke-width:1px,color:#422006",
  ];
  for (const e of empresas) {
    const inativa = e.situacao && e.situacao.toUpperCase() !== "ATIVA";
    const texto = `${rotulo(e.razao_social || "Sem razão social")}<br/>${formatarCnpj(e.cnpj)}${inativa ? `<br/>${rotulo(e.situacao)}` : ""}`;
    linhas.push(`  ${id.get(e.cnpj)}["${texto}"]:::${inativa ? "inativa" : "empresa"}`);
  }
  for (const s of sociosComuns) linhas.push(`  ${s.id}(("${rotulo(s.nome)}")):::socio`);

  const estilos: string[] = [];
  let n = 0;
  for (const s of sociosComuns)
    for (const [cnpj, cargo] of s.vinculos) {
      linhas.push(`  ${s.id} ==>|"${rotulo(cargo)}"| ${id.get(cnpj)}`);
      estilos.push(`  linkStyle ${n++} ${ESTILOS.grossa}`);
    }
  for (const a of arestas) {
    const seta = a.estilo === "grossa" ? "==>" : "-->";
    linhas.push(`  ${id.get(a.de)} ${seta}|"${rotulo(a.rotulo)}"| ${id.get(a.para)}`);
    estilos.push(`  linkStyle ${n++} ${ESTILOS[a.estilo]}`);
  }
  return [...linhas, ...estilos].join("\n");
}
