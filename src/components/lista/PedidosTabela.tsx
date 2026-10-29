/** Pedidos em aberto importados do sistema interno (copiar e colar a tabela). */
export type TipoPendencia = "blu" | "cielo" | "motivo20" | "prazo" | "outros";

export interface Pendencia {
  empresa: string;
  codigo: string;
  cliente: string;
  pedido: string;
  emissao: Date | null;
  motivo: string;
  pagamento: string;
  vendedor: string;
  valor: string;
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Mapeamento exato das colunas conforme a estrutura do painel Castor */
const CAMPOS: [keyof Pendencia, RegExp][] = [
  ["empresa", /^emp$/],
  ["pedido", /^pedido$|^ped$/],
  ["motivo", /^mot(ivo)?$/],
  ["pagamento", /cond\s*pgto|pagamento|condicao/],
  ["codigo", /^cliente$|^cod$/],
  ["cliente", /nome\s*cliente|razao|cliente/],
  ["vendedor", /^vendedor$/],
  ["emissao", /^data$|^dt$/],
  ["valor", /^valor$/],
];

export function parseData(s: string): Date | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  const ano = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return new Date(ano, Number(m[2]!) - 1, Number(m[1]!));
}

/** Lê o texto copiado da tabela do painel com separação por colunas estruturadas. */
export function parseColado(texto: string): Pendencia[] {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];
  
  const sep = linhas[0]!.includes("\t") ? "\t" : ";";
  const cab = linhas[0]!.split(sep).map(norm);
  const idx: Partial<Record<keyof Pendencia, number>> = {};
  
  for (const [campo, re] of CAMPOS) {
    const i = cab.findIndex((h) => re.test(h) && idx[campo] === undefined);
    if (i >= 0) idx[campo] = i;
  }

  // Fallbacks de segurança para garantir a leitura correta se os cabeçalhos variarem
  if (idx.empresa === undefined) idx.empresa = 0;
  if (idx.pedido === undefined) idx.pedido = 1;
  if (idx.motivo === undefined) idx.motivo = 2;
  if (idx.pagamento === undefined) idx.pagamento = 3;
  if (idx.codigo === undefined) idx.codigo = 4;
  if (idx.cliente === undefined) idx.cliente = 5;
  if (idx.valor === undefined) idx.valor = 7;
  if (idx.vendedor === undefined) idx.vendedor = 8;
  if (idx.emissao === undefined) idx.emissao = 9;

  const marca = cab.indexOf("marca");

  return linhas.slice(1).map((l) => {
    const c = l.split(sep);
    const g = (k: keyof Pendencia) => (idx[k] !== undefined ? (c[idx[k]!] ?? "").trim() : "");
    
    // Limpeza extra para isolar apenas a data DD/MM/YYYY caso venha com horários ou lixo
    const emissaoBruta = g("emissao");
    const matchData = emissaoBruta.match(/(\d{2}\/\d{2}\/\d{4})/);
    const emissaoStr = matchData ? matchData[1]! : emissaoBruta;

    return {
      empresa: g("empresa"), 
      codigo: g("codigo"), 
      cliente: g("cliente"), 
      pedido: g("pedido"),
      emissao: parseData(emissaoStr), 
      motivo: g("motivo"), 
      pagamento: [g("pagamento"), marca >= 0 ? (c[marca] ?? "").trim() : ""].filter(Boolean).join(" "),
      vendedor: g("vendedor"), 
      valor: g("valor"),
    };
  }).filter((p) => p.pedido || p.codigo);
}

/** Classifica o tipo de pendência identificando o motivo 20 com segurança. */
export function tipoDe(p: Pendencia): TipoPendencia {
  const motivoLimpo = p.motivo.replace(/\D/g, "");
  if (motivoLimpo === "20" || p.motivo === "20") return "motivo20";

  const textoAnalise = norm(`${p.pedido} ${p.pagamento}`);

  if (textoAnalise.includes("blu")) return "blu";
  if (textoAnalise.includes("cielo") || textoAnalise.includes("tef")) return "cielo";

  if (
    textoAnalise.includes("ordem de p") || 
    textoAnalise.includes("ordem de pagamento") || 
    textoAnalise.includes("sem debito") || 
    textoAnalise.includes("sem débito")
  ) {
    return "outros";
  }
  
  if (/\d/.test(textoAnalise)) {
    return "prazo";
  }

  return "outros";
}

/** Calcula dias em aberto considerando a diferença entre a data atual e a data de emissão */
export function diasEmAberto(emissao: Date | null, hoje = new Date()): number | null {
  if (!emissao) return null;
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const e = new Date(emissao.getFullYear(), emissao.getMonth(), emissao.getDate());
  return Math.max(0, Math.round((h.getTime() - e.getTime()) / 86_400_000));
}

export const DIAS_CANCELAMENTO = 10;

export const fmtData = (d: Date) =>
  d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export function dataCancelamento(emissao: Date | null): string {
  if (!emissao) return "-";
  const d = new Date(emissao);
  d.setDate(d.getDate() + DIAS_CANCELAMENTO);
  return fmtData(d);
}

export function montarEmail(p: Pendencia, nomeVendedor: string, hoje = new Date()) {
  const h = hoje.getHours();
  const saud = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const primeiro = nomeVendedor.split(" ")[0] ?? "";
  const linhaCli = `Código: ${p.codigo} - Cliente: ${p.cliente}`;
  const assunto = `COD: ${p.codigo} - CLIENTE: ${p.cliente}`;
  const tipo = tipoDe(p);
  const textos: Record<TipoPendencia, string[]> = {
    blu: [
      "O pedido abaixo está pendente por falta de aprovação na BLU. Pedimos a gentileza de orientar o cliente a aprovar o pedido antes da data limite para evitar o cancelamento.",
      "", linhaCli, `PEDIDO: ${p.pedido}`, `Data de cancelamento: ${dataCancelamento(p.emissao)}`, "",
      "Observação: Os pedidos são liberados automaticamente após a aprovação do cliente no portal BLU, agendamentos de pagamento (aprovar o pedido sem saldo) não libera o pedido, nem evita o cancelamento. Caso o pedido seja cancelado, não será possível reenviá-lo, sendo necessário refazê-lo.",
    ],
    cielo: [
      "O pedido abaixo está pendente por falta de crédito na Cielo. Pedimos a gentileza de orientar o cliente a inserir crédito na maquineta antes da data limite para evitar o cancelamento.",
      "", linhaCli, `PEDIDO: ${p.pedido}`, `Data de cancelamento: ${dataCancelamento(p.emissao)}`, "",
      "Observação: Lembrando que os pedidos são liberados de forma automática mediante ao saldo disponível (valores já processados pela Cielo e repassados à Castor). Caso o pedido seja cancelado é necessário refazê-lo",
    ],
    motivo20: [
      "O Cliente relacionado abaixo está com título(s) em atraso no financeiro, caso ele não quite a(s) pendência(s) antes da data limite de cancelamento o pedido será cancelado. Caso tenha o(s) comprovante(s) por favor nos enviar para evitarmos o cancelamento do pedido.",
      "", linhaCli, `PEDIDO: ${p.pedido}`, `Data de cancelamento: ${dataCancelamento(p.emissao)}`, "",
      "Observação: Caso o pedido seja cancelado é necessário refazê-lo",
    ],
    prazo: [
      "Segue o pedido abaixo, que está em análise e dentro do prazo.",
      "", linhaCli, `PEDIDO: ${p.pedido}`,
    ],
    outros: [
      "Segue o pedido abaixo para acompanhamento.",
      "", linhaCli, `PEDIDO: ${p.pedido}`,
    ],
  };
  const corpo = [`${saud}${primeiro ? `, ${primeiro}` : ""}`, "", ...textos[tipo] || textos.prazo, "", "Atenciosamente."].join("\n");
  return { assunto, corpo };
}

export const BOOKMARKLET = "javascript:" + encodeURIComponent(`(function(){var t=[].slice.call(document.querySelectorAll('table')).sort(function(a,b){return b.rows.length-a.rows.length})[0];if(!t||t.rows.length<2){alert('A tabela ainda não carregou.');return}var L=[].map.call(t.rows,function(r){return [].map.call(r.cells,function(c){return c.innerText.replace(/\\s+/g,' ').trim()}).join('\\t')}).filter(function(l){return l.replace(/\\t/g,'').trim()});var x=L.join('\\n');var a=document.createElement('textarea');a.value=x;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();alert((L.length-1)+' pedidos copiados!')})()`);

/** Componentes exportados para atender às importações do sistema */
export function FiltrosLista() {
  return null;
}

export function PedidosTabela() {
  return null;
}
