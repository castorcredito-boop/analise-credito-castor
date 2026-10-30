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
    expect(lig!.motivos).toEqual(["sobrenome em comum entre sócios"]);
  });

  it("lista as empresas sem ligação e monta o Mermaid", () => {
    expect(r.semLigacao.map((e) => e.razao_social)).toEqual(["OMEGA LTDA"]);
    expect(r.mermaid).toMatch(/^flowchart LR/);
    expect(r.mermaid).toContain('S0(("JOAO PEDRO MAGALHAES")):::socio');
    expect(r.mermaid).toContain('S0 ==>|"Sócio-Administrador"| E0');
    expect(r.mermaid).toContain("stroke-dasharray:8 4");
    expect(r.mermaid).toContain("stroke-dasharray:2 3");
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
