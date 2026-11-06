import { describe, it, expect } from "vitest";
import { parseColado, tipoDe, diasEmAberto, dataCancelamento, acharVendedor, nomeCurto, montarEmail } from "./pendencias";
const txt = "Emp\tCod\tCliente\tPedido\tEmissão\tMotivo\tCondição\tVendedor\n09\t182130\tRICARDO\t698418\t24/10/26\t\tCARTAO BLU\tAna\n10\t1\tX\t2\t20/10/26\t20\tCARTAO BLU\tAna\n10\t3\tY\t4\t20/10/26\t\tCIELO\tAna";
describe("pendencias", () => {
  const r = parseColado(txt) as [any, any, any];
  it("motivo 20 vence BLU", () => expect(tipoDe(r[1])).toBe("motivo20"));
  it("BLU e CIELO", () => { expect(tipoDe(r[0])).toBe("blu"); expect(tipoDe(r[2])).toBe("cielo"); });
  it("dias desde a emissão", () => expect(diasEmAberto(r[0].emissao, new Date(2026, 9, 27))).toBe(3));
  it("cancelamento = emissão + 10 dias", () => expect(dataCancelamento(r[0].emissao)).toBe("03/11/26"));
  it("painel Castor: Cliente é código, Nome Cliente é razão social, Marca é ignorada", () => {
    const [x] = parseColado("#\tEmp\tPedido\tMot\tCond Pgto\tCliente\tNome Cliente\tMarca\tValor\tVendedor\tData\n6\t09\t5038\t0\tORDEM DE PAGAMENTO\t484395\tFABIO\tBLU\tR$ 1\tWELL\t22/10/2026 -") as [any];
    expect(x.codigo).toBe("484395"); expect(x.cliente).toBe("FABIO");
    expect(x.pagamento).toBe("ORDEM DE PAGAMENTO"); expect(tipoDe(x)).toBe("outros");
    expect(x.emissao?.getDate()).toBe(22);
  });
  it("texto colado sem formatação: Cond Pgto quebrada, Marca ignorada e 'Liberar no Logix' descartado", () => {
    const cab = "#\tEmp\tPedido\tMot\tCond Pgto\tCliente\tNome Cliente\tMarca\tValor\tVendedor\tData\tInfo\tApr\tRep\tCan";
    const t = [
      "Aprovação de Cadastros", "Home", "Cond Pgto...", cab,
      "4\t09\t5069\t0\tORDEM DE P", "AGAMENTO",
      "475536\tMARCANTI LT\tBLU\tR$ 706,72\tWELLINGTON\t28/10/2026 -\t\t\t\t",
      "6\t09\t5117\t0\tCARTAO BLU", "",
      "179716\tMUNDO DOS COLCHOES\tBLU\tR$ 1.520,69\tWELLINGTON\t05/11/2026 -\t", "Liberar no Logix",
      "10\t10\t695926\t31\tCARTAO SPL", "IT CIELO FRANQUEADO",
      "453622\tSOS MOVEIS LTDA\tFRANQUEADA\tR$ 35,60\tADEMILSON\t14/10/2026 - 16:34:35\t\t\t\t",
      "13\t10\t695478\t57\t30/60 - 2%", "FINANC",
      "165697\tA E COLCHOES\tE7/OP.\tR$ 3.402,44\tROGERIO\t12/10/2026 -\t\t\t\t",
      "198\t10\t701188\t0\t20 DIAS 0,", "5% FINANCEIRO",
      "3204\tCOFESA\t\tR$ 5.547,12\tCARLOS\t05/11/2026 -\t\t\t\t",
      "5\t09\t5108\t0\t30/60/90/1", "20/150/180 DIAS",
      "481776\tFARIA LIMA\t\tR$ 18.368,73\tERINALDO\t04/11/2026 -\t\t\t\t",
    ].join("\r\n");
    const r = parseColado(t) as any[];
    expect(r.map((p) => p.pedido)).toEqual(["5069", "5117", "695926", "695478", "701188", "5108"]);
    expect(r.map((p) => p.pagamento)).toEqual([
      "ORDEM DE PAGAMENTO", "CARTAO BLU", "CARTAO SPLIT CIELO FRANQUEADO",
      "30/60 - 2% FINANC", "20 DIAS 0,5% FINANCEIRO", "30/60/90/120/150/180 DIAS",
    ]);
    expect(r.map((p) => tipoDe(p))).toEqual(["outros", "blu", "cielo", "prazo", "prazo", "prazo"]);
    expect(r[0].codigo).toBe("475536"); expect(r[0].cliente).toBe("MARCANTI LT"); expect(r[0].vendedor).toBe("WELLINGTON");
    expect(r[2].motivo).toBe("31"); expect(r[2].emissao?.getDate()).toBe(14);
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
