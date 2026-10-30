import { describe, it, expect } from "vitest";
import { parseColado, tipoDe, diasEmAberto, dataCancelamento, acharVendedor, nomeCurto, montarEmail } from "./pendencias";
const txt = "Emp\tCod\tCliente\tPedido\tEmissão\tMotivo\tCondição\tVendedor\n09\t182130\tRICARDO\t698418\t24/10/26\t\tCARTAO BLU\tAna\n10\t1\tX\t2\t20/10/26\t20\tCARTAO BLU\tAna\n10\t3\tY\t4\t20/10/26\t\tCIELO\tAna";
describe("pendencias", () => {
  const r = parseColado(txt) as [any, any, any];
  it("motivo 20 vence BLU", () => expect(tipoDe(r[1])).toBe("motivo20"));
  it("BLU e CIELO", () => { expect(tipoDe(r[0])).toBe("blu"); expect(tipoDe(r[2])).toBe("cielo"); });
  it("dias desde a emissão", () => expect(diasEmAberto(r[0].emissao, new Date(2026, 9, 27))).toBe(3));
  it("cancelamento = emissão + 10 dias", () => expect(dataCancelamento(r[0].emissao)).toBe("03/11/26"));
  it("painel Castor: Cliente é código, Nome Cliente é razão social, Marca BLU", () => {
    const [x] = parseColado("#\tEmp\tPedido\tMot\tCond Pgto\tCliente\tNome Cliente\tMarca\tValor\tVendedor\tData\n6\t09\t5038\t0\tORDEM DE P\t484395\tFABIO\tBLU\tR$ 1\tWELL\t22/10/2026 -") as [any];
    expect(x.codigo).toBe("484395"); expect(x.cliente).toBe("FABIO"); expect(tipoDe(x)).toBe("blu");
    expect(x.emissao?.getDate()).toBe(22);
  });
  it("acha o vendedor pelo nome completo e usa o nome curto no e-mail", () => {
    const vs = [
      { nome: "Eleandro", nome_completo: "Eleandro José da Silva", email: "eleandro@x.com" },
      { nome: "Ana", nome_completo: "Ana Paula Souza", email: "ana@x.com" },
    ];
    expect(acharVendedor("ELEANDRO JOSE DA SILVA", vs)?.email).toBe("eleandro@x.com");
    expect(acharVendedor("ELEANDRO JOSE DA S", vs)?.email).toBe("eleandro@x.com");
    expect(acharVendedor("Ana", vs)?.email).toBe("ana@x.com");
    expect(acharVendedor("MARCOS", vs)).toBeUndefined();
    expect(nomeCurto("ELEANDRO JOSE DA SILVA", vs[0])).toBe("Eleandro");
    expect(nomeCurto("MARCOS LIMA")).toBe("Marcos");
    const [x] = parseColado(txt) as [any];
    expect(montarEmail(x, "Eleandro", new Date(2026, 9, 27, 9)).corpo).toMatch(/^Bom dia, Eleandro/);
  });
});
