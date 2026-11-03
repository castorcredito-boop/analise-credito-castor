import { describe, expect, it } from "vitest";
import { deBrasilApi, formatarEntradaCnpjs, mascaraCnpj, type Empresa } from "./cnpj";
import {
  analisarCnpjs,
  chaveSocio,
  compararEmpresas,
  emailsParecidos,
  sobrenomesEmComum,
} from "./ligacoes";

const base: Empresa = deBrasilApi({});
const emp = (x: Partial<Empresa>): Empresa => ({ ...base, situacao: "ATIVA", ...x });

const a = emp({
  cnpj: "11222333000181",
  razao_social: "ALFA MOVEIS LTDA",
  logradouro: "RUA DAS FLORES",
  numero: "10",
  cidade: "UBA",
  uf: "MG",
  telefone: "(32) 35321000",
  email: "contato@alfamoveis.com.br",
  socios: [
    { nome: "JOAO PEDRO MAGALHAES", qualificacao: "Sócio-Administrador", documento: "***123456**" },
  ],
});
const filial = emp({
  cnpj: "11222333000262",
  razao_social: "ALFA MOVEIS LTDA",
  cidade: "MURIAE",
  uf: "MG",
});
const b = emp({
  cnpj: "44555666000181",
  razao_social: "BETA ESTOFADOS LTDA",
  logradouro: "R. das Flores",
  numero: "10",
  cidade: "Ubá",
  uf: "MG",
  telefone: "(32) 35321000",
  socios: [
    { nome: "JOAO PEDRO MAGALHAES", qualificacao: "Sócio", documento: "***123456**" },
    {
      nome: "ALFA MOVEIS LTDA",
      qualificacao: "Sócio Pessoa Jurídica",
      documento: "11222333000181",
    },
  ],
});
const c = emp({
  cnpj: "77888999000181",
  razao_social: "GAMA COLCHOES LTDA",
  socios: [
    // homônimo: mesmo nome, CPF diferente → não é sócio em comum
    { nome: "JOAO PEDRO MAGALHAES", qualificacao: "Sócio", documento: "***999999**" },
    { nome: "MARIA CLARA FONTOURA", qualificacao: "Sócia", documento: "***111111**" },
  ],
});
const d = emp({
  cnpj: "12345678000195",
  razao_social: "DELTA TECIDOS LTDA",
  socios: [{ nome: "PAULO FONTOURA", qualificacao: "Sócio", documento: "***222222**" }],
});
const solta = emp({
  cnpj: "98765432000198",
  razao_social: "OMEGA LTDA",
  cidade: "RECIFE",
  uf: "PE",
});

describe("ligações entre empresas", () => {
  const r = compararEmpresas([a, filial, b, c, d, solta]);
  const itens = (tipo: string) =>
    r.topicos
      .find((t) => t.tipo === tipo)!
      .itens.map((i) => [i.texto, ...(i.empresas ?? [])].join("\n"));

  it("sócio em comum usa nome + CPF parcial (homônimo fica de fora)", () => {
    expect(itens("socio")).toHaveLength(1);
    expect(itens("socio")[0]).toContain(
      "JOAO PEDRO MAGALHAES (CPF ***.123.456-**) - consta nas empresas:",
    );
    expect(itens("socio")[0]).not.toContain("GAMA");
    expect(chaveSocio({ nome: "José", documento: "***123456**" })).toBe("JOSE|123456");
  });

  it("empresa da lista sócia de outra e matriz/filial", () => {
    expect(itens("empresa_socia")[0]).toMatch(
      /^ALFA MOVEIS LTDA \(11\.222\.333\/0001-81\) é sócia de BETA/,
    );
    expect(itens("matriz_filial")).toHaveLength(1);
  });

  it("parentesco pelo sobrenome, endereço e telefone", () => {
    expect(itens("parentesco").join()).toContain("FONTOURA");
    expect(itens("endereco")[0]).toContain("ALFA");
    const [tel] = r.topicos.find((t) => t.tipo === "contato")!.itens;
    expect(tel!.texto).toBe("Telefone 3235321000 consta em comum para:");
    expect(tel!.empresas).toHaveLength(2);
  });

  it("veredito separa grupo econômico de grupo por ligações", () => {
    const [eco, lig, ...resto] = r.veredito;
    expect(resto).toHaveLength(0);
    expect(eco!.tipo).toBe("economico");
    expect(eco!.empresas.join()).toMatch(/ALFA.*ALFA.*BETA/);
    expect(eco!.motivos).toContain("sócio em comum: JOAO PEDRO MAGALHAES");
    expect(eco!.motivos).toContain("mesma raiz de CNPJ (matriz e filial)");
    expect(lig!.tipo).toBe("ligacoes");
    expect(lig!.empresas.join()).toMatch(/GAMA.*DELTA/);
    expect(lig!.motivos).toContain(
      "GAMA COLCHOES LTDA × DELTA TECIDOS LTDA: parentesco (FONTOURA)",
    );
  });

  it("lista as empresas sem ligação e monta o Mermaid", () => {
    expect(r.semLigacao.map((e) => e.razao_social)).toEqual(["OMEGA LTDA"]);
    expect(r.mermaid).toMatch(/^flowchart LR/);
    expect(r.mermaid).toContain('S0(("JOAO PEDRO MAGALHAES")):::socio');
    expect(r.mermaid).toContain('S0 ==>|"Sócio-Administrador"| E0');
    // Matriz e filial na mesma caixa; indícios sem seta.
    expect(r.mermaid).toContain(
      'E0["ALFA MOVEIS LTDA<br/>11.222.333/0001-81<br/>11.222.333/0002-62"]',
    );
    expect(r.mermaid).toContain('E2 ---|"Parentesco: FONTOURA"| E3');
  });

  it("sobrenomes comuns só contam se forem o último", () => {
    expect(sobrenomesEmComum("ANA SILVA FONTOURA", "JOSE SILVA PRADO")).toEqual([]);
    expect(sobrenomesEmComum("ANA PRADO SILVA", "JOSE SILVA")).toEqual(["SILVA"]);
    expect(emailsParecidos("a@castor.ind.br", "b@castor.ind.br")).toContain("castor.ind.br");
    expect(emailsParecidos("a@gmail.com", "b@gmail.com")).toBe("");
  });

  it("CNPJ inválido ou não encontrado vai para não consultados", async () => {
    const res = await analisarCnpjs(
      ["11.222.333/0001-81", "11.111.111/1111-11", "44555666000181"],
      async (x) => (x === "11222333000181" ? a : null),
    );
    expect(res.empresas).toHaveLength(1);
    expect(res.naoConsultados.map((n) => n.motivo).sort()).toEqual([
      "CNPJ inválido",
      "Não encontrado ou serviço fora do ar",
    ]);
  });

  it("pontua os CNPJs digitados", () => {
    expect(mascaraCnpj("11222333000181")).toBe("11.222.333/0001-81");
    expect(mascaraCnpj("112223")).toBe("11.222.3");
    expect(formatarEntradaCnpjs("11222333000181, 44555666000181")).toBe(
      "11.222.333/0001-81\n44.555.666/0001-81",
    );
  });
});

/* Caso real (03/11/2026): colchoarias da Av. Silviano Brandão com o mesmo contador. */
describe("grupo grande com contador em comum", () => {
  const tel = "(31) 33141850";
  const contab = "constituicaodeempresas@hotmail.com";
  const socio = (nome: string, doc: string) => ({
    nome,
    qualificacao: "Sócio-Administrador",
    documento: doc,
  });
  const loja = (
    cnpj: string,
    razao: string,
    numero: string,
    s: ReturnType<typeof socio>[],
    x: Partial<Empresa> = {},
  ) =>
    emp({
      cnpj,
      razao_social: razao,
      logradouro: "AVENIDA SILVIANO BRANDAO",
      numero,
      cidade: "BELO HORIZONTE",
      uf: "MG",
      telefone: tel,
      email: contab,
      socios: s,
      ...x,
    });
  const mario = socio("MARIO RODRIGUES JUNIOR", "***286406**");
  const anaFlavia = socio("ANA FLAVIA SOUZA RODRIGUES", "***112946**");
  const anaPaula = socio("ANA PAULA SOUZA RODRIGUES", "***000001**");
  const empresas = [
    loja("04384888000164", "ANA FLAVIA COLCHOES LTDA", "2222", [mario], {
      situacao: "INAPTA",
      logradouro: "AVENIDA DOM PEDRO II",
      telefone: "(31) 33751211",
    }),
    loja("04384888000245", "ANA FLAVIA COLCHOES LTDA", "1307", [mario], {
      situacao: "INAPTA",
      telefone: "",
      email: "",
    }),
    loja("04838326000143", "DREAM'S COLCHOES LTDA", "2278", [anaPaula, mario], {
      nome_fantasia: "ANA FLAVIA COLCHOES",
      situacao: "BAIXADA",
    }),
    loja("16690350000167", "FIRENZE COLCHOES LTDA", "621", [anaFlavia], {
      logradouro: "RUA PARA DE MINAS",
    }),
    loja("16690350000248", "FIRENZE COLCHOES LTDA", "921", [anaFlavia]),
    loja(
      "34431597000140",
      "BLUE COLCHOES LTDA",
      "2399",
      [socio("ALOISIO JOSE BATISTA", "***1**")],
      {
        situacao: "BAIXADA",
      },
    ),
    loja("41010548000108", "MARIA CLARA COLCHOES LTDA", "1307", [
      socio("RAFAEL PEIXOTO CERQUEIRA", "***2**"),
    ]),
    loja(
      "42641881000170",
      "RC COLCHOES LTDA",
      "1521",
      [socio("SERGIO AUGUSTO RODRIGUES SEGUNDO", "***3**")],
      { logradouro: "AVENIDA DOM JOAO VI", nome_fantasia: "FEIRAO DOS COLCHOES" },
    ),
    loja("43660345000184", "FERREIRA COLCHOES LTDA", "2282", [
      socio("HENRIQUE GONZAGA FERREIRA LAGE", "***4**"),
    ]),
    loja("59888593000117", "HF COLCHOES LTDA", "2231", [
      socio("MARCIA GONZAGA QUEIROZ LAGE", "***5**"),
    ]),
  ];
  const r = compararEmpresas(empresas);
  const textos = (tipo: string) =>
    r.topicos.find((t) => t.tipo === tipo)!.itens.map((i) => i.texto);

  it("telefone e e-mail do contador viram um nó, não ligam todas com todas", () => {
    expect(r.mermaid).toContain("provável contador");
    expect(r.mermaid).not.toMatch(/---\|"[^"]*Telefone/);
    expect(textos("contato").join()).toContain("provável contato do contador");
  });

  it("parentesco: SOUZA RODRIGUES é forte, RODRIGUES sozinho é fraco, sem repetir por filial", () => {
    const p = textos("parentesco");
    expect(p).toContain(
      "ANA FLAVIA SOUZA RODRIGUES e ANA PAULA SOUZA RODRIGUES (SOUZA, RODRIGUES)",
    );
    expect(p.filter((t) => t.startsWith("ANA FLAVIA SOUZA RODRIGUES e MARIO"))).toHaveLength(1);
    expect(p.find((t) => t.includes("SERGIO"))).toContain("indício fraco");
    expect(p.join()).toContain("GONZAGA, LAGE");
    expect(p.join()).not.toContain("BATISTA");
  });

  it("nome parecido ignora a palavra COLCHOES e acha o nome da sócia", () => {
    const n = textos("nomes").join("\n");
    expect(n).not.toContain("BLUE");
    expect(n).not.toContain("FEIRAO");
    expect(n).toContain(
      'Nome "ANA FLAVIA COLCHOES LTDA" igual ao do sócio ANA FLAVIA SOUZA RODRIGUES',
    );
  });

  it("mesmo endereço com empresa inapta indica sucessão; mesma rua só se vizinhas", () => {
    const e = textos("endereco").join("\n");
    expect(e).toMatch(/ANA FLAVIA COLCHOES LTDA está INAPTA.*possível sucessão/);
    expect(e).toContain("vizinhas na mesma rua");
    expect(e).not.toMatch(/números 921 e 2399/);
  });

  it("veredito não junta tudo: o contador sozinho fica em indícios fracos", () => {
    const lig = r.veredito.filter((g) => g.tipo === "ligacoes");
    const todas = lig.flatMap((g) => g.empresas).join();
    expect(todas).toContain("FIRENZE");
    expect(todas).toContain("MARIA CLARA");
    expect(todas).not.toContain("RC COLCHOES");
    const fracos = r.veredito.find((g) => g.tipo === "fracos")!;
    expect(fracos.empresas.join()).toContain("RC COLCHOES");
    expect(fracos.motivos).toContain("mesmo contador (telefone ou e-mail)");
    const eco = r.veredito.find((g) => g.tipo === "economico")!;
    expect(eco.alertas!.join()).toContain("INAPTA");
  });
});
