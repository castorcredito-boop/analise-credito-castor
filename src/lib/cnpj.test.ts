import { describe, expect, it } from "vitest";
import {
  chaveEndereco,
  cnpjValido,
  deBrasilApi,
  empresaNova,
  encontrarCoincidencias,
  formatarCnpj,
  similaridadeNomes,
  sobrenome,
  type Empresa,
} from "./cnpj";
import { montarMailto, preencherModelo } from "./informacoes-comerciais";

const base: Empresa = deBrasilApi({});

const lc: Empresa = {
  ...base,
  cnpj: "67949557000144",
  razao_social: "LC MAGALHAES LTDA",
  logradouro: "RUA JOSE HOMEM DA COSTA",
  numero: "475",
  cidade: "UBA",
  uf: "MG",
  telefone: "(32) 35324172",
  email: "contabil@pliniocontabilidade.com.br",
  socios: [{ nome: "LUCAS CRUZ MAGALHAES", qualificacao: "Sócio-Administrador" }],
};
const encantare: Empresa = {
  ...base,
  cnpj: "43664799000123",
  razao_social: "ENCANTARE ESTOFADOS LTDA",
  logradouro: "R. José Homem da Costa",
  numero: "475",
  cidade: "Ubá",
  uf: "MG",
  telefone: "(32) 35321671",
  email: "rodriguesdorigueto@yahoo.com.br",
  socios: [{ nome: "EDEIR PACHECO DA COSTA", qualificacao: "Sócio-Administrador" }],
};

describe("CNPJ", () => {
  it("valida dígitos verificadores", () => {
    expect(cnpjValido("67.949.557/0001-44")).toBe(true);
    expect(cnpjValido("43664799000123")).toBe(true);
    expect(cnpjValido("67.949.557/0001-45")).toBe(false);
    expect(cnpjValido("11111111111111")).toBe(false);
    expect(cnpjValido("123")).toBe(false);
  });

  it("formata", () => {
    expect(formatarCnpj("67949557000144")).toBe("67.949.557/0001-44");
  });

  it("acha o mesmo endereço mesmo com abreviação e acento diferentes", () => {
    expect(chaveEndereco(lc)).toBe(chaveEndereco(encantare));
    const c = encontrarCoincidencias([lc, encantare]);
    expect(c).toHaveLength(1);
    expect(c[0]?.campo).toBe("endereco");
    expect(c[0]?.cnpjs.sort()).toEqual(["43664799000123", "67949557000144"]);
  });

  it("acha sócio e telefone em comum", () => {
    const outra = {
      ...encantare,
      logradouro: "AV BRASIL",
      telefone: "(32) 3532-4172",
      socios: lc.socios,
    };
    const campos = encontrarCoincidencias([lc, outra])
      .map((c) => c.campo)
      .sort();
    expect(campos).toEqual(["socio", "telefone"]);
  });

  it("acha mesma rua e cidade com número diferente", () => {
    const vizinha = { ...encantare, numero: "1200" };
    const c = encontrarCoincidencias([lc, vizinha]);
    expect(c.map((x) => x.campo)).toEqual(["rua"]);
  });

  it("marca possível grupo familiar pelo sobrenome dos sócios", () => {
    expect(sobrenome("João da Silva Filho")).toBe("SILVA");
    expect(sobrenome("XYZ PARTICIPACOES LTDA")).toBe("");
    const irma = {
      ...encantare,
      logradouro: "AV BRASIL",
      socios: [{ nome: "MARIA SOUZA MAGALHAES", qualificacao: "Sócia" }],
    };
    const c = encontrarCoincidencias([lc, irma]);
    expect(c.map((x) => x.campo)).toEqual(["familia"]);
    expect(c[0]?.valor).toContain("MAGALHAES");
  });

  it("compara razão social e nome fantasia", () => {
    expect(
      similaridadeNomes("AGROPECUARIA BOA VISTA LTDA", "BOA VISTA AGROPECUARIA EIRELI"),
    ).toBeGreaterThanOrEqual(0.7);
    expect(similaridadeNomes("LC MAGALHAES LTDA", "ENCANTARE ESTOFADOS LTDA")).toBeLessThan(0.7);
    const a = { ...lc, logradouro: "RUA A", razao_social: "CASA DO ADUBO RIBEIRO LTDA" };
    const b = {
      ...encantare,
      logradouro: "RUA B",
      razao_social: "J R COMERCIO LTDA",
      nome_fantasia: "CASA DO ADUBO RIBEIRO",
    };
    const c = encontrarCoincidencias([a, b]);
    expect(c.map((x) => x.campo)).toEqual(["nome"]);
  });

  it("marca empresa com menos de 1 ano", () => {
    const hoje = new Date("2026-10-22");
    expect(empresaNova({ ...lc, fundacao: "2026-07-10" }, hoje)).toBe(true);
    expect(empresaNova({ ...lc, fundacao: "2021-09-27" }, hoje)).toBe(false);
  });

  it("converte resposta da BrasilAPI", () => {
    const e = deBrasilApi({
      cnpj: "67949557000144",
      razao_social: "LC MAGALHAES LTDA",
      descricao_tipo_de_logradouro: "RUA",
      logradouro: "JOSE HOMEM DA COSTA",
      numero: "475",
      municipio: "UBA",
      uf: "MG",
      cep: "36502404",
      ddd_telefone_1: "3235324172",
      opcao_pelo_simples: true,
      opcao_pelo_mei: false,
      qsa: [{ nome_socio: "LUCAS CRUZ MAGALHAES", qualificacao_socio: "Sócio-Administrador" }],
      cnaes_secundarios: [{ codigo: 0, descricao: "" }],
    });
    expect(e.logradouro).toBe("RUA JOSE HOMEM DA COSTA");
    expect(e.cep).toBe("36502-404");
    expect(e.telefone).toBe("(32) 35324172");
    expect(e.cnaes_secundarios).toEqual([]);
    expect(e.socios[0]?.nome).toBe("LUCAS CRUZ MAGALHAES");
  });
});

describe("Informações comerciais", () => {
  it("preenche o modelo e monta o mailto com cópia oculta", () => {
    const corpo = preencherModelo("Cliente: {razao_social}\n{cidade}/{uf} {outro}", {
      razao_social: "LC MAGALHAES LTDA",
      cnpj: "67.949.557/0001-44",
      cidade: "UBA",
      uf: "MG",
      usuario: "Ana",
    });
    expect(corpo).toBe("Cliente: LC MAGALHAES LTDA\nUBA/MG {outro}");
    const link = montarMailto(["a@x.com", "b@y.com"], "Assunto", corpo);
    expect(link.startsWith("mailto:?bcc=a%40x.com,b%40y.com&subject=Assunto&body=")).toBe(true);
    expect(link).toContain("%0D%0A");
  });
});
