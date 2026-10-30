import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { gerarXlsx, letraColuna } from "./planilha";
import {
  COLUNAS_PLANILHA,
  FILTROS_VAZIOS,
  aplicarFiltros,
  buscarPedidos,
  confereBusca,
  linhaPlanilha,
  ordenar,
} from "./pedidos-lista";
import type { Pedido } from "@/types";

const pedido = (x: Partial<Pedido>): Pedido => ({
  id: "1",
  empresa: "10",
  numero_pedido: "100",
  tipo: "Novo",
  valor: 1000,
  vendedor_id: "v1",
  cidade: "São Paulo",
  estado: "SP",
  responsavel: "Maiara",
  status_pipeline: "triagem",
  motivo_recusa: null,
  historico_contraproposta: null,
  created_at: "2026-10-01T12:00:00Z",
  updated_at: "2026-10-02T12:00:00Z",
  data_entrada_setor: "2026-10-01",
  status_desde: "2026-10-01T12:00:00Z",
  prioridade: "normal",
  razao_social: "Agropecuária Ação Ltda",
  cnpj: "11.222.333/0001-81",
  codigo_cliente: "555",
  observacao: null,
  vendedor: { id: "v1", nome: "João Silva", email: "j@x.com" },
  checklist: [],
  ...x,
});

const a = pedido({});
const b = pedido({
  id: "2",
  numero_pedido: "20",
  valor: 50,
  estado: "MG",
  prioridade: "urgente",
  status_pipeline: "liberado",
  created_at: "2026-09-10T12:00:00Z",
});
const c = pedido({
  id: "3",
  numero_pedido: "3",
  valor: 700,
  tipo: "Renovação",
  razao_social: "Beta & Cia <teste>",
});

describe("lista de pedidos", () => {
  it("pesquisa sem acento por cliente, cidade, CNPJ e vendedor", () => {
    expect(confereBusca(a, "acao")).toBe(true);
    expect(confereBusca(a, "sao paulo")).toBe(true);
    expect(confereBusca(a, "11222333")).toBe(true);
    expect(confereBusca(a, "joão")).toBe(true);
    expect(confereBusca(a, "xyz")).toBe(false);
  });

  it("filtra por status, UF, operação e período", () => {
    const todos = [a, b, c];
    expect(aplicarFiltros(todos, { ...FILTROS_VAZIOS, status: "liberado" })).toEqual([b]);
    expect(aplicarFiltros(todos, { ...FILTROS_VAZIOS, uf: "SP" })).toEqual([a, c]);
    expect(aplicarFiltros(todos, { ...FILTROS_VAZIOS, tipo: "Renovação" })).toEqual([c]);
    expect(
      aplicarFiltros(todos, { ...FILTROS_VAZIOS, de: "2026-09-01", ate: "2026-09-30" }),
    ).toEqual([b]);
  });

  it("ordena número do pedido como número e prioridade pela gravidade", () => {
    expect(
      ordenar([a, b, c], { chave: "numero_pedido", asc: true }).map((p) => p.numero_pedido),
    ).toEqual(["3", "20", "100"]);
    expect(ordenar([a, b, c], { chave: "valor", asc: false }).map((p) => p.id)).toEqual([
      "1",
      "3",
      "2",
    ]);
    expect(ordenar([a, b, c], { chave: "prioridade", asc: false })[0]).toBe(b);
  });
});

describe("planilha", () => {
  it("nomeia colunas como o Excel", () => {
    expect([0, 25, 26, 27, 701].map(letraColuna)).toEqual(["A", "Z", "AA", "AB", "ZZ"]);
  });

  it("gera um zip .xlsx com as partes obrigatórias", () => {
    const bytes = gerarXlsx("Pedidos", COLUNAS_PLANILHA, [a, b, c].map(linhaPlanilha));
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const texto = new TextDecoder().decode(bytes);
    expect(texto).toContain("xl/worksheets/sheet1.xml");
    expect(texto).toContain("Beta &amp; Cia &lt;teste&gt;");
    if (process.env["XLSX_SAIDA"]) writeFileSync(process.env["XLSX_SAIDA"], bytes);
  });

  it("busca exata pelo nº do pedido mostra só aquele pedido", () => {
    const lista = [
      pedido({ id: "a", numero_pedido: "123" }),
      pedido({ id: "b", numero_pedido: "1234" }),
      pedido({ id: "c", numero_pedido: "9", cnpj: "55.666.777/0001-00" }),
    ];
    expect(buscarPedidos(lista, "123").map((p) => p.id)).toEqual(["a"]);
    expect(buscarPedidos(lista, "12").map((p) => p.id)).toEqual(["a", "b"]);
    expect(buscarPedidos(lista, "55666777000100").map((p) => p.id)).toEqual(["c"]);
    expect(buscarPedidos(lista, "").length).toBe(3);
  });
});
